package main

import (
	"archive/zip"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// predefinite sono le impostazioni iniziali, tutte modificabili dall'interfaccia.
var predefinite = map[string]string{
	"studio_nome": "", "studio_regime": "ordinario", "cassa": "4", "iva": "22", "ritenuta": "20",
	"bollo_importo": "2", "bollo_soglia": "77,47",
	"mesi_non": "36", "mesi_poco": "36", "mesi_abbastanza": "24", "mesi_molto": "6",
	"giorni_preavviso": "30", "minuti_blocco": "30", "anni_conservazione": "10",
	"conti": "{}", "piano": "{}", "regole": "{}", "voci": "{}", "nomi": "{}", "protocollo_manuale": "0",
	"categorie_entrata": "Prestazioni professionali\nVendite\nRimborsi\nAltre entrate",
}

type sessioni struct {
	mu     sync.Mutex
	aperte map[string]time.Time
}

func (a *App) impostazioni() (map[string]string, error) {
	out := map[string]string{}
	for k, v := range predefinite {
		out[k] = v
	}
	r, err := a.righe("SELECT chiave,valore FROM impostazioni")
	for _, x := range r {
		if k := x["chiave"].(string); k != "password" {
			out[k] = x["valore"].(string)
		}
	}
	return out, err
}

func (a *App) imposta(k, v string) error {
	_, err := a.db.Exec("INSERT INTO impostazioni VALUES(?,?) ON CONFLICT(chiave) DO UPDATE SET valore=excluded.valore", k, v)
	return err
}

func (a *App) password() (string, error) {
	var h string
	err := a.db.QueryRow("SELECT valore FROM impostazioni WHERE chiave='password'").Scan(&h)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return h, err
}

func impronta(pw string, sale []byte) (string, error) {
	k, err := pbkdf2.Key(sha256.New, pw, sale, 600_000, 32)
	return hex.EncodeToString(sale) + ":" + hex.EncodeToString(k), err
}

func corrisponde(pw, h string) bool {
	s, _, _ := strings.Cut(h, ":")
	sale, err := hex.DecodeString(s)
	if err != nil {
		return false
	}
	n, err := impronta(pw, sale)
	return err == nil && subtle.ConstantTimeCompare([]byte(n), []byte(h)) == 1
}

func (a *App) nuovaPassword(pw string) error {
	if len([]rune(pw)) < 10 {
		return errUtente{errors.New("la password deve avere almeno 10 caratteri")}
	}
	sale := make([]byte, 16)
	rand.Read(sale)
	h, err := impronta(pw, sale)
	if err != nil {
		return err
	}
	return a.imposta("password", h)
}

func (a *App) autenticato(r *http.Request) bool {
	c, err := r.Cookie("sessione")
	if err != nil {
		return false
	}
	minuti := 30
	if imp, err := a.impostazioni(); err == nil {
		if n, err := strconv.Atoi(imp["minuti_blocco"]); err == nil && n > 0 {
			minuti = n
		}
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	t, ok := a.aperte[c.Value]
	if !ok || time.Since(t) > time.Duration(minuti)*time.Minute {
		delete(a.aperte, c.Value)
		return false
	}
	a.aperte[c.Value] = time.Now()
	return true
}

func (a *App) apriSessione(w http.ResponseWriter) {
	t := rand.Text()
	a.mu.Lock()
	a.aperte = map[string]time.Time{t: time.Now()} // un solo utente: il nuovo accesso chiude gli altri
	a.mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: "sessione", Value: t, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
}

func (a *App) conAccesso(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		libera := !strings.HasPrefix(r.URL.Path, "/api/")
		switch r.URL.Path {
		case "/api/ping", "/api/stato", "/api/accesso", "/api/esci":
			libera = true
		}
		if !libera && !a.autenticato(r) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			io.WriteString(w, `{"errore":"Accesso scaduto: inserisci di nuovo la password."}`)
			return
		}
		h.ServeHTTP(w, r)
	})
}

func (a *App) rotteStudio(m *http.ServeMux) {
	var tentativi sync.Mutex
	m.HandleFunc("GET /api/stato", func(w http.ResponseWriter, r *http.Request) {
		h, err := a.password()
		scrivi(w, map[string]bool{"configurato": h != "", "accesso": a.autenticato(r)}, err)
	})
	m.HandleFunc("POST /api/accesso", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Password string }
		err := leggi(r, &in)
		if err == nil {
			tentativi.Lock() // un tentativo alla volta, con attesa dopo ogni errore
			defer tentativi.Unlock()
			var h string
			if h, err = a.password(); err == nil {
				if h == "" {
					err = a.nuovaPassword(in.Password)
				} else if !corrisponde(in.Password, h) {
					time.Sleep(time.Second)
					err = errUtente{errors.New("password non corretta")}
				}
			}
		}
		if err == nil {
			a.apriSessione(w)
		}
		scrivi(w, true, err)
	})
	m.HandleFunc("POST /api/blocca", func(w http.ResponseWriter, r *http.Request) {
		a.mu.Lock()
		a.aperte = nil
		a.mu.Unlock()
		scrivi(w, true, nil)
	})
	m.HandleFunc("POST /api/password", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Attuale, Nuova string }
		err := leggi(r, &in)
		if err == nil {
			var h string
			if h, err = a.password(); err == nil && !corrisponde(in.Attuale, h) {
				time.Sleep(time.Second)
				err = errUtente{errors.New("la password attuale non è corretta")}
			}
		}
		if err == nil {
			err = a.nuovaPassword(in.Nuova)
		}
		scrivi(w, true, err)
	})
	// Il reset chiede di nuovo la password, anche se il programma è già aperto.
	m.HandleFunc("POST /api/azzera", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Password string }
		err := leggi(r, &in)
		var e *esitoAzzera
		if err == nil {
			tentativi.Lock()
			defer tentativi.Unlock()
			var h string
			if h, err = a.password(); err == nil && !corrisponde(in.Password, h) {
				time.Sleep(time.Second)
				err = errUtente{errors.New("password non corretta: non ho cancellato niente")}
			}
		}
		if err == nil {
			e, err = a.azzera()
		}
		scrivi(w, e, err)
	})
	m.HandleFunc("POST /api/impostazioni", func(w http.ResponseWriter, r *http.Request) {
		var in map[string]string
		err := leggi(r, &in)
		for k, v := range in {
			if err == nil {
				if _, ok := predefinite[k]; !ok {
					err = errUtente{errors.New("impostazione sconosciuta")}
				} else if err = controllaImpostazione(k, strings.TrimSpace(v)); err == nil {
					err = a.imposta(k, strings.TrimSpace(v))
				}
			}
		}
		// Tornando alla numerazione automatica, le fatture ancora senza numero lo ricevono subito.
		if _, ok := in["protocollo_manuale"]; ok && err == nil {
			err = a.protocolla()
		}
		scrivi(w, true, err)
	})
	m.HandleFunc("GET /api/regole", func(w http.ResponseWriter, r *http.Request) {
		anno, err := strconv.Atoi(r.FormValue("anno"))
		if err != nil || anno < 2020 || anno > 2100 {
			scrivi(w, nil, errUtente{errors.New("anno non valido")})
			return
		}
		scrivi(w, regole(anno), nil)
	})
	m.HandleFunc("POST /api/proroga", func(w http.ResponseWriter, r *http.Request) {
		var p Proposta
		err := leggi(r, &p)
		if err == nil && (p.Chiave == "" || p.Titolo == "" || !dataValida(p.Data)) {
			err = errUtente{errors.New("scegli la scadenza e la nuova data")}
		}
		var n int64
		if err == nil {
			_, err = a.db.Exec("INSERT INTO proroghe(chiave,titolo,data) VALUES(?,?,?) ON CONFLICT(chiave) DO UPDATE SET data=excluded.data", p.Chiave, p.Titolo, p.Data)
		}
		if err == nil {
			var res sql.Result
			if res, err = a.db.Exec("UPDATE scadenze SET data=? WHERE chiave=? AND fatta=0", p.Data, p.Chiave); err == nil {
				n, _ = res.RowsAffected()
			}
		}
		scrivi(w, n, err)
	})
	m.HandleFunc("POST /api/pazienti", func(w http.ResponseWriter, r *http.Request) { v, err := a.importaPazienti(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/sts", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ClienteID int64 `json:"cliente_id"`
			Anno      string
			Data      string
		}
		err := leggi(r, &in)
		if err == nil && (!dataValida(in.Data) || len(in.Anno) != 4) {
			err = errUtente{errors.New("data non valida")}
		}
		var n int64
		if err == nil {
			var res sql.Result
			// Conta la data di pagamento della spesa, non quella della fattura.
			res, err = a.db.Exec("UPDATE sanitarie SET inviata_sts=? WHERE cliente_id=? AND substr(incassata,1,4)=? AND inviata_sts='' AND opposizione=0", in.Data, in.ClienteID, in.Anno)
			if err == nil {
				n, _ = res.RowsAffected()
			}
		}
		scrivi(w, n, err)
	})
	m.HandleFunc("GET /api/cliente/{id}/dati", a.esportaCliente)
	m.HandleFunc("POST /api/ripristina", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.preparaRipristino(r)) })
}

func controllaImpostazione(k, v string) error {
	if k == "studio_nome" || strings.HasPrefix(k, "categorie_") {
		if v == "" && k != "studio_nome" {
			return errUtente{errors.New("lascia almeno una categoria")}
		}
		return nil
	}
	if k == "protocollo_manuale" {
		if v != "0" && v != "1" {
			return errUtente{errors.New("scelta non valida")}
		}
		return nil
	}
	if k == "conti" {
		var x map[string]string
		if json.Unmarshal([]byte(v), &x) != nil {
			return errUtente{errors.New("codici dei conti non validi")}
		}
		return nil
	}
	if k == "nomi" {
		var x map[string]string
		if json.Unmarshal([]byte(v), &x) != nil {
			return errUtente{errors.New("nomi dei conti non validi")}
		}
		for _, n := range x {
			if strings.TrimSpace(n) == "" || len(n) > 200 {
				return errUtente{errors.New("il nome di un conto è vuoto o troppo lungo")}
			}
		}
		return nil
	}
	if k == "piano" {
		var x map[string]map[string]string
		if json.Unmarshal([]byte(v), &x) != nil {
			return errUtente{errors.New("piano dei conti non valido")}
		}
		return nil
	}
	if k == "voci" {
		var x map[string]struct {
			N, E      string
			P, I, Iva float64
		}
		if json.Unmarshal([]byte(v), &x) != nil {
			return errUtente{errors.New("voci di costo non valide")}
		}
		for _, r := range x {
			if strings.TrimSpace(r.N) == "" || r.E == "" || min(r.P, r.I, r.Iva) < 0 || max(r.P, r.I, r.Iva) > 100 {
				return errUtente{errors.New("una voce di costo non è valida")}
			}
		}
		return nil
	}
	if k == "regole" {
		var x map[string]map[string]float64
		if json.Unmarshal([]byte(v), &x) != nil {
			return errUtente{errors.New("regole fiscali non valide")}
		}
		for _, r := range x {
			for _, n := range r {
				if n < 0 {
					return errUtente{errors.New("una regola fiscale non può essere negativa")}
				}
			}
		}
		return nil
	}
	if k == "studio_regime" {
		if v == "ordinario" || v == "forfettario" {
			return nil
		}
		return errUtente{errors.New("regime non valido")}
	}
	n, err := strconv.ParseFloat(strings.Replace(v, ",", ".", 1), 64)
	intero := strings.HasPrefix(k, "mesi_") || k == "giorni_preavviso" || k == "minuti_blocco" || k == "anni_conservazione"
	if err != nil || !(n >= 0 && n <= 1000) || (intero && (n < 1 || n != float64(int(n)))) {
		return errUtente{fmt.Errorf("numero non valido: %s", v)}
	}
	return nil
}

func (a *App) prorogate() (map[string]string, error) {
	r, err := a.righe("SELECT chiave,data FROM proroghe")
	out := map[string]string{}
	for _, x := range r {
		out[x["chiave"].(string)] = x["data"].(string)
	}
	return out, err
}

// importaPazienti salva in blocco le fatture ai pazienti lette da un CSV.
func (a *App) importaPazienti(r *http.Request) (any, error) {
	var in []map[string]any
	if err := leggi(r, &in); err != nil {
		return nil, err
	}
	tx, err := a.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	nuove := int64(0)
	for i, x := range in {
		nomi, vals, err := valori("sanitarie", x, true)
		if err != nil {
			return nil, errUtente{fmt.Errorf("riga %d: %w", i+2, err)}
		}
		res, err := tx.Exec("INSERT INTO sanitarie("+strings.Join(nomi, ",")+") VALUES("+strings.TrimSuffix(strings.Repeat("?,", len(nomi)), ",")+") ON CONFLICT DO NOTHING", vals...)
		if err != nil {
			return nil, err
		}
		n, _ := res.RowsAffected()
		nuove += n
	}
	return nuove, tx.Commit()
}

// esportaCliente produce tutti i dati di una persona, per le richieste di accesso e portabilità.
func (a *App) esportaCliente(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	out := map[string]any{}
	for t := range colonne {
		q := "SELECT * FROM " + t + " WHERE cliente_id=?"
		switch t {
		case "proroghe":
			continue
		case "righe", "aliquote":
			q = "SELECT * FROM " + t + " WHERE fattura_id IN (SELECT id FROM fatture WHERE cliente_id=?)"
		case "clienti":
			q = "SELECT * FROM clienti WHERE id=?"
		case "checklist":
			q = "SELECT * FROM checklist WHERE pratica_id IN (SELECT id FROM pratiche WHERE cliente_id=?)"
		}
		v, err := a.righe(q, id)
		if err != nil {
			scrivi(w, nil, err)
			return
		}
		out[t] = v
	}
	if len(out["clienti"].([]map[string]any)) == 0 {
		http.NotFound(w, r)
		return
	}
	tmp, err := os.CreateTemp("", "cliente-*.zip")
	if err != nil {
		scrivi(w, nil, err)
		return
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	z := zip.NewWriter(tmp)
	err = func() error {
		f, err := z.Create("dati.json")
		if err != nil {
			return err
		}
		e := json.NewEncoder(f)
		e.SetIndent("", "  ")
		if err := e.Encode(out); err != nil {
			return err
		}
		if _, err := a.aggiungiOriginali(z, id, ""); err != nil {
			return err
		}
		for _, d := range out["documenti"].([]map[string]any) {
			s, err := os.Open(filepath.Join(a.dir, "documenti", d["file"].(string)))
			if err != nil {
				return err
			}
			f, err := z.Create(fmt.Sprintf("documenti/%v-%s", d["id"], filepath.Base(d["nome"].(string))))
			if err == nil {
				_, err = io.Copy(f, s)
			}
			s.Close()
			if err != nil {
				return err
			}
		}
		return z.Close()
	}()
	if err != nil {
		scrivi(w, nil, err)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="dati-cliente.zip"`)
	http.ServeFile(w, r, tmp.Name())
}

// preparaRipristino controlla la copia e la mette in attesa: sarà applicata al prossimo avvio.
func (a *App) preparaRipristino(r *http.Request) error {
	f, h, err := r.FormFile("file")
	if err != nil {
		return errUtente{errors.New("scegli il file di backup")}
	}
	defer r.MultipartForm.RemoveAll()
	defer f.Close()
	non := errUtente{errors.New("questo file non è un backup valido del gestionale")}
	z, err := zip.NewReader(f, h.Size)
	if err != nil {
		return non
	}
	tmp, err := os.MkdirTemp(a.dir, "verifica-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	if err := os.Mkdir(filepath.Join(tmp, "documenti"), 0o700); err != nil {
		return err
	}
	trovato := false
	for _, e := range z.File {
		nome, isDoc := strings.CutPrefix(e.Name, "documenti/")
		if e.Name == "gestionale.db" {
			trovato = true
		} else if !isDoc || nome == "" || !filepath.IsLocal(nome) || strings.ContainsAny(nome, `/\:`) {
			return non
		}
		s, err := e.Open()
		if err != nil {
			return non
		}
		d, err := os.Create(filepath.Join(tmp, filepath.FromSlash(e.Name)))
		if err == nil {
			_, err = io.Copy(d, s)
			if c := d.Close(); err == nil {
				err = c
			}
		}
		s.Close()
		if err != nil {
			return err
		}
	}
	if !trovato {
		return non
	}
	db, err := sql.Open("sqlite", filepath.Join(tmp, "gestionale.db"))
	if err != nil {
		return err
	}
	var esito string
	var n int
	err = db.QueryRow("PRAGMA integrity_check").Scan(&esito)
	if err == nil {
		err = db.QueryRow("SELECT count(*) FROM clienti").Scan(&n)
	}
	db.Close()
	if err != nil || esito != "ok" {
		return non
	}
	dest := filepath.Join(a.dir, "ripristino")
	if err := os.RemoveAll(dest); err != nil {
		return err
	}
	return os.Rename(tmp, dest)
}

// applicaRipristino sostituisce i dati conservando quelli precedenti in una cartella separata.
func applicaRipristino(dir string) error {
	nuovo := filepath.Join(dir, "ripristino")
	if _, err := os.Stat(nuovo); err != nil {
		return nil
	}
	vecchio := filepath.Join(dir, "prima-del-ripristino-"+time.Now().Format("20060102-150405"))
	if err := os.MkdirAll(vecchio, 0o700); err != nil {
		return err
	}
	for _, v := range []string{"documenti", "gestionale.db-journal", "gestionale.db"} {
		// Se un avvio precedente si è interrotto a metà, questa voce è già stata sostituita.
		if _, err := os.Stat(filepath.Join(nuovo, v)); err != nil && v != "gestionale.db-journal" {
			continue
		}
		if err := os.Rename(filepath.Join(dir, v), filepath.Join(vecchio, v)); err != nil && !os.IsNotExist(err) {
			return err
		}
		if v == "gestionale.db-journal" { // appartiene ai dati vecchi: non deve toccare quelli ripristinati
			continue
		}
		if err := os.Rename(filepath.Join(nuovo, v), filepath.Join(dir, v)); err != nil {
			return err
		}
	}
	return os.Remove(nuovo)
}
