package main

import (
	"archive/zip"
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"mime/multipart"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"strconv"
	"strings"
	"time"
)

//go:embed web
var web embed.FS

const nomeApp = "lorysoft"

type errUtente struct{ error }

func scrivi(w http.ResponseWriter, v any, err error) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err != nil {
		var u errUtente
		msg, codice := "Operazione non riuscita. I dettagli sono nel file lorysoft.log.", 500
		if errors.As(err, &u) {
			msg, codice = err.Error(), 400
		} else {
			log.Print(err)
			if m := strings.ToLower(err.Error()); strings.Contains(m, "is full") || strings.Contains(m, "no space") || strings.Contains(m, "not enough space") {
				msg = "Il disco del computer è pieno: libera spazio e riprova. I dati già salvati sono al sicuro."
			}
		}
		w.WriteHeader(codice)
		v = map[string]string{"errore": msg}
	}
	json.NewEncoder(w).Encode(v)
}

func leggi(r *http.Request, v any) error {
	if err := json.NewDecoder(io.LimitReader(r.Body, 20<<20)).Decode(v); err != nil {
		return errUtente{errors.New("richiesta non valida")}
	}
	return nil
}

// protetto accetta solo richieste locali: il controllo su Host blocca il DNS rebinding,
// l'intestazione propria impedisce ad altri siti di modificare i dati.
func protetto(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil || (host != "127.0.0.1" && host != "localhost") ||
			(r.Method != "GET" && r.Method != "HEAD" && r.Header.Get("X-Gestionale") != "1") {
			http.Error(w, "Richiesta rifiutata", http.StatusForbidden)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:")
		h.ServeHTTP(w, r)
	})
}

func (a *App) rotte() http.Handler {
	m := http.NewServeMux()
	statici, _ := fs.Sub(web, "web")
	m.Handle("GET /", http.FileServerFS(statici))
	m.HandleFunc("GET /api/ping", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, nomeApp) })
	m.HandleFunc("GET /api/tutto", func(w http.ResponseWriter, r *http.Request) {
		imp, err := a.impostazioni()
		if err != nil {
			scrivi(w, nil, err)
			return
		}
		out := map[string]any{"cartella": a.dir, "impostazioni": imp, "copia": a.vistaCopia()}
		if out["protocolli"], err = a.righe("SELECT * FROM protocolli"); err != nil {
			scrivi(w, nil, err)
			return
		}
		for t := range colonne {
			v, err := a.righe("SELECT * FROM " + t + " ORDER BY id")
			if err != nil {
				scrivi(w, nil, err)
				return
			}
			out[t] = v
		}
		scrivi(w, out, nil)
	})
	m.HandleFunc("GET /api/proposte", func(w http.ResponseWriter, r *http.Request) { v, err := a.proposte(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/proposte", func(w http.ResponseWriter, r *http.Request) { v, err := a.salvaProposte(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/pratica", func(w http.ResponseWriter, r *http.Request) { v, err := a.nuovaPratica(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/importa", func(w http.ResponseWriter, r *http.Request) { v, err := a.importa(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/carica", func(w http.ResponseWriter, r *http.Request) { v, err := a.carica(r); scrivi(w, v, err) })
	m.HandleFunc("GET /api/documento/{id}", a.scarica)
	m.HandleFunc("GET /api/backup", a.backup)
	m.HandleFunc("POST /api/excel", a.scaricaExcel)
	m.HandleFunc("GET /api/dettagli/{id}", func(w http.ResponseWriter, r *http.Request) {
		v, err := a.dettagli(r.PathValue("id"))
		scrivi(w, v, err)
	})
	m.HandleFunc("GET /api/allegato/{id}/{n}", a.scaricaAllegato)
	m.HandleFunc("GET /api/originale/{id}", a.scaricaOriginale)
	m.HandleFunc("GET /api/originali/{id}", a.scaricaOriginali)
	m.HandleFunc("POST /api/cartella", func(w http.ResponseWriter, r *http.Request) {
		dir := a.dir
		if r.FormValue("copie") != "" {
			dir = a.leggiCopia().Dir
			if err := cartellaPronta(dir); err != nil {
				scrivi(w, nil, err)
				return
			}
		}
		scrivi(w, true, mostra(dir))
	})
	m.HandleFunc("POST /api/associa", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.associa(r)) })
	m.HandleFunc("POST /api/pagamento", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.blocco(r, "movimenti")) })
	m.HandleFunc("POST /api/ricorrenti", func(w http.ResponseWriter, r *http.Request) { v, err := a.ricorrenti(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/clienti", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.blocco(r, "clienti")) })
	m.HandleFunc("POST /api/parametro", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.parametro(r)) })
	m.HandleFunc("POST /api/fattura", func(w http.ResponseWriter, r *http.Request) { v, err := a.scriviFattura(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/fattura/{id}/originale", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.tornaOriginale(r.PathValue("id"))) })
	m.HandleFunc("POST /api/foglio", func(w http.ResponseWriter, r *http.Request) { v, err := a.foglio(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/scrittura", func(w http.ResponseWriter, r *http.Request) { v, err := a.scrittura(r); scrivi(w, v, err) })
	m.HandleFunc("POST /api/chiusura", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.chiusura(r)) })
	m.HandleFunc("POST /api/protocolli", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.assegnaProtocolli(r)) })
	m.HandleFunc("POST /api/numerazione", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.numerazione(r)) })
	m.HandleFunc("POST /api/esci", func(w http.ResponseWriter, r *http.Request) {
		// La copia si fa prima di rispondere: solo dopo si può staccare la chiavetta.
		esito := map[string]string{}
		if a.daCopiare() {
			if err := a.eseguiCopia(); err != nil {
				esito["errore_copia"] = err.Error()
			} else {
				esito["copia"] = "ok"
			}
		}
		scrivi(w, esito, nil)
		select {
		case a.esci <- struct{}{}:
		default:
		}
	})
	m.HandleFunc("POST /api/dati/{tab}", func(w http.ResponseWriter, r *http.Request) { v, err := a.salva(r, 0); scrivi(w, v, err) })
	m.HandleFunc("PUT /api/dati/{tab}/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if id < 1 {
			scrivi(w, nil, errUtente{errors.New("elemento non valido")})
			return
		}
		v, err := a.salva(r, id)
		scrivi(w, v, err)
	})
	m.HandleFunc("DELETE /api/dati/{tab}/{id}", func(w http.ResponseWriter, r *http.Request) { scrivi(w, true, a.elimina(r)) })
	a.rotteStudio(m)
	a.rotteCopia(m)
	return protetto(a.conAccesso(a.contaModifiche(m)))
}

func (a *App) salva(r *http.Request, id int64) (any, error) {
	tab := r.PathValue("tab")
	if len(colonne[tab]) == 0 {
		return nil, errUtente{errors.New("archivio non modificabile")}
	}
	var in map[string]any
	if err := leggi(r, &in); err != nil {
		return nil, err
	}
	nomi, vals, err := valori(tab, in, id == 0)
	if err != nil {
		return nil, errUtente{err}
	}
	if id == 0 {
		q := fmt.Sprintf("INSERT INTO %s(%s) VALUES(%s)", tab, strings.Join(nomi, ","), strings.TrimSuffix(strings.Repeat("?,", len(nomi)), ","))
		res, err := a.db.Exec(q, vals...)
		if err != nil {
			return nil, spiega(err)
		}
		id, err = res.LastInsertId()
		return id, err
	}
	res, err := a.db.Exec("UPDATE "+tab+" SET "+strings.Join(nomi, "=?,")+"=? WHERE id=?", append(vals, id)...)
	if err != nil {
		return nil, spiega(err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, errUtente{errors.New("questo elemento non esiste più")}
	}
	return id, nil
}

func (a *App) elimina(r *http.Request) error {
	tab, id := r.PathValue("tab"), r.PathValue("id")
	if _, ok := colonne[tab]; !ok {
		return errUtente{errors.New("archivio sconosciuto")}
	}
	switch tab {
	case "fatture":
		_, err := a.togliFattura(id)
		return err
	case "chiusure":
		return errUtente{errors.New("usa “Riapri l'esercizio”")}
	case "scritture":
		if err := a.scritturaLibera(id); err != nil {
			return err
		}
	case "banche":
		if err := a.contoLibero(id); err != nil {
			return err
		}
	}
	var file []map[string]any
	var err error
	if tab == "documenti" {
		file, err = a.righe("SELECT file FROM documenti WHERE id=?", id)
	} else if tab == "clienti" {
		file, err = a.righe("SELECT file FROM documenti WHERE cliente_id=?", id)
	}
	if err != nil {
		return err
	}
	if _, err := a.db.Exec("DELETE FROM "+tab+" WHERE id=?", id); err != nil {
		return err
	}
	for _, f := range file {
		if err := os.Remove(filepath.Join(a.dir, "documenti", f["file"].(string))); err != nil {
			log.Print(err)
		}
	}
	return nil
}

func (a *App) proposte(r *http.Request) (any, error) {
	anno, err := strconv.Atoi(r.FormValue("anno"))
	if err != nil || anno < 2020 || anno > 2100 {
		return nil, errUtente{errors.New("anno non valido")}
	}
	esistenti := map[string]bool{}
	gia, err := a.righe("SELECT cliente_id, chiave FROM scadenze WHERE chiave IS NOT NULL")
	if err != nil {
		return nil, err
	}
	for _, g := range gia {
		esistenti[fmt.Sprint(g["cliente_id"], "|", g["chiave"])] = true
	}
	prorogate, err := a.prorogate()
	if err != nil {
		return nil, err
	}
	rows, err := a.db.Query(`SELECT id,tipo,regime,dichiarazione,periodo_iva,imu,sostituto,inps_fissi,dentista FROM clienti
		WHERE archiviato=0 AND (?='' OR id=?) ORDER BY nome`, r.FormValue("cliente"), r.FormValue("cliente"))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Proposta{}
	for rows.Next() {
		var c Cliente
		if err := rows.Scan(&c.ID, &c.Tipo, &c.Regime, &c.Dichiarazione, &c.Periodo, &c.IMU, &c.Sostituto, &c.INPSFissi, &c.Dentista); err != nil {
			return nil, err
		}
		for _, p := range proponi(c, anno) {
			if !esistenti[fmt.Sprint(p.ClienteID, "|", p.Chiave)] {
				if d := prorogate[p.Chiave]; d != "" {
					p.Data = d
				}
				out = append(out, p)
			}
		}
	}
	return out, rows.Err()
}

func (a *App) salvaProposte(r *http.Request) (any, error) {
	var in []Proposta
	if err := leggi(r, &in); err != nil {
		return nil, err
	}
	tx, err := a.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	n := int64(0)
	for _, p := range in {
		if !dataValida(p.Data) || p.Titolo == "" || p.Chiave == "" {
			return nil, errUtente{errors.New("scadenza non valida")}
		}
		res, err := tx.Exec("INSERT INTO scadenze(cliente_id,chiave,titolo,data) VALUES(?,?,?,?) ON CONFLICT DO NOTHING", p.ClienteID, p.Chiave, p.Titolo, p.Data)
		if err != nil {
			return nil, err
		}
		k, _ := res.RowsAffected()
		n += k
	}
	return n, tx.Commit()
}

func (a *App) nuovaPratica(r *http.Request) (any, error) {
	var in struct {
		ClienteID int64    `json:"cliente_id"`
		Anno      int      `json:"anno"`
		Tipo      string   `json:"tipo"`
		Voci      []string `json:"voci"`
	}
	if err := leggi(r, &in); err != nil {
		return nil, err
	}
	if in.Tipo == "" || in.Anno < 1900 || in.Anno > 2200 {
		return nil, errUtente{errors.New("indica tipo e anno della pratica")}
	}
	tx, err := a.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	res, err := tx.Exec("INSERT INTO pratiche(cliente_id,tipo,anno,stato) VALUES(?,?,?,'Da iniziare')", in.ClienteID, in.Tipo, in.Anno)
	if err != nil {
		return nil, err
	}
	id, _ := res.LastInsertId()
	for _, v := range in.Voci {
		if _, err := tx.Exec("INSERT INTO checklist(pratica_id,testo) VALUES(?,?)", id, v); err != nil {
			return nil, err
		}
	}
	return id, tx.Commit()
}

type esito struct {
	File  string `json:"file"`
	Testo string `json:"testo"`
	Stato string `json:"stato"` // nuova, presente, errore
	// Dati mostrati nell'elenco prima della conferma.
	Data        string `json:"data"`
	Numero      string `json:"numero"`
	Verso       string `json:"verso"`
	Controparte string `json:"controparte"`
	Cliente     string `json:"cliente"`
	Totale      int64  `json:"totale"`
	Avviso      string `json:"avviso"`
}

var ricevutaSdI = regexp.MustCompile(`(?i)_(metadato|(rc|ns|mc|ne|mt|ec|se|dt|at)_[a-z0-9]{3})\.xml$`)

func (a *App) importa(r *http.Request) (any, error) {
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		return nil, errUtente{errors.New("file non ricevuti")}
	}
	defer r.MultipartForm.RemoveAll()
	// Con prova=1 i file vengono solo controllati. Con scelti si importano solo i nomi indicati.
	prova := r.FormValue("prova") == "1"
	var scelti map[string]bool
	if t := r.FormValue("scelti"); t != "" {
		var nomi []string
		if json.Unmarshal([]byte(t), &nomi) != nil {
			return nil, errUtente{errors.New("elenco dei file non valido")}
		}
		scelti = map[string]bool{}
		for _, n := range nomi {
			scelti[n] = true
		}
	}
	visti := map[string]bool{} // fatture già incontrate in questa anteprima
	out := []esito{}
	registrata := r.FormValue("registrata")
	if registrata == "" {
		registrata = time.Now().Format("2006-01-02")
	}
	if !dataValida(registrata) {
		return nil, errUtente{errors.New("data di registrazione non valida")}
	}
	esamina := func(nome string, dati []byte) {
		if scelti == nil || scelti[nome] {
			out = append(out, a.importaXML(nome, dati, registrata, prova, visti))
		}
	}
	var apriZip func(string, []byte, int)
	apriZip = func(archivio string, dati []byte, livello int) {
		male := func(f, t string) { out = append(out, esito{File: f, Testo: t, Stato: "errore"}) }
		z, err := zip.NewReader(bytes.NewReader(dati), int64(len(dati)))
		if err != nil {
			male(archivio, "archivio ZIP non leggibile")
			return
		}
		for _, e := range z.File {
			nome := strings.ToLower(e.Name)
			dentro := strings.HasSuffix(nome, ".zip") && livello < 2
			// I metadati e le ricevute del Sistema di Interscambio non sono fatture.
			if e.FileInfo().IsDir() || strings.HasPrefix(nome, "__macosx/") || ricevutaSdI.MatchString(nome) ||
				!(dentro || strings.HasSuffix(nome, ".xml") || strings.HasSuffix(nome, ".p7m")) {
				continue
			}
			x, err := e.Open()
			if err != nil {
				male(e.Name, "file non leggibile: lo ZIP potrebbe avere una password")
				continue
			}
			b, err := io.ReadAll(io.LimitReader(x, 50<<20))
			x.Close()
			switch {
			case err != nil:
				male(e.Name, "file danneggiato")
			case dentro:
				apriZip(e.Name, b, livello+1)
			default:
				esamina(e.Name, b)
			}
		}
	}
	for _, h := range r.MultipartForm.File["file"] {
		if h.Size > 200<<20 {
			out = append(out, esito{File: h.Filename, Testo: "file troppo grande (massimo 200 MB)", Stato: "errore"})
			continue
		}
		f, err := h.Open()
		if err != nil {
			return nil, err
		}
		dati, err := io.ReadAll(f)
		f.Close()
		if err != nil {
			return nil, err
		}
		if strings.EqualFold(filepath.Ext(h.Filename), ".zip") {
			apriZip(h.Filename, dati, 0)
		} else {
			esamina(h.Filename, dati)
		}
	}
	if !prova {
		if err := a.protocolla(); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (a *App) importaXML(nome string, dati []byte, registrata string, prova bool, visti map[string]bool) (es esito) {
	es = esito{File: nome, Stato: "errore"}
	// Un file imprevisto non deve fermare l'importazione degli altri.
	defer func() {
		if p := recover(); p != nil {
			log.Printf("importazione di %s: %v\n%s", nome, p, debug.Stack())
			es = esito{File: nome, Stato: "errore", Testo: "file non leggibile: conservalo e segnalalo"}
		}
	}()
	ko := func(s string) esito { es.Testo = s; return es }
	originale := dati
	dati, err := contenutoFattura(dati)
	if err != nil {
		return ko(err.Error())
	}
	f, err := leggiFattura(dati)
	if err != nil {
		return ko(err.Error())
	}
	d := f.Documenti[0]
	es.Data, es.Numero, es.Totale, es.Controparte = d.Data, d.Numero, d.Totale, f.Cedente.Etichetta()
	if n := len(f.Documenti) - 1; n > 0 {
		es.Numero += fmt.Sprintf(" (+%d)", n)
		for _, x := range f.Documenti[1:] {
			es.Totale += x.Totale
		}
	}
	for _, x := range f.Documenti {
		if x.Avviso != "" {
			es.Avviso = x.Avviso
		}
	}
	trova := func(p Parte) ([]map[string]any, error) {
		piva, cf := norm(p.PIVA), norm(p.CF)
		return a.righe(`SELECT id,nome FROM clienti WHERE (?<>'' AND piva=?) OR (?<>'' AND (cf=? OR piva=?))`, piva, piva, cf, cf, cf)
	}
	ced, err := trova(f.Cedente)
	if err != nil {
		log.Print(err)
		return ko("errore dell'archivio")
	}
	ces, err := trova(f.Cessionario)
	if err != nil {
		log.Print(err)
		return ko("errore dell'archivio")
	}
	if len(ced)+len(ces) == 0 {
		return ko(fmt.Sprintf("nessun cliente corrisponde a %s (%s) o %s (%s)", f.Cedente.Etichetta(), f.Cedente.Codice(), f.Cessionario.Etichetta(), f.Cessionario.Codice()))
	}
	// Nel controllo preliminare la data di registrazione può ancora cambiare: si verifica solo alla conferma.
	if !prova {
		for i, cl := range [][]map[string]any{ced, ces} {
			for _, c := range cl {
				if err := a.controllaRegistrazione(c["id"], []string{"emessa", "ricevuta"}[i], registrata, f.Documenti); err != nil {
					return ko(err.Error())
				}
			}
		}
	}
	tx, err := a.db.Begin()
	if err != nil {
		log.Print(err)
		return ko("errore dell'archivio")
	}
	defer tx.Rollback()
	var archivio []byte
	if !prova {
		if archivio, err = comprimi(originale); err != nil {
			log.Print(err)
			return ko("errore dell'archivio")
		}
	}
	nuove, doppie, ripetute := 0, 0, 0
	var nomi []string
	fatto := map[any]bool{}
	registra := func(cl []map[string]any, verso string, contro Parte) error {
		for _, c := range cl {
			if fatto[c["id"]] { // autofattura: stessa persona su entrambi i lati
				continue
			}
			fatto[c["id"]] = true
			nomi = append(nomi, fmt.Sprint(c["nome"]))
			for _, d := range f.Documenti {
				chiave := chiaveFattura(verso, f.Cedente.Codice(), d.Tipo, d.Numero, d.Data)
				if k := fmt.Sprint(c["id"], "|", chiave); prova {
					if visti[k] {
						doppie++
						ripetute++
						continue
					}
					visti[k] = true
				}
				res, err := tx.Exec(`INSERT INTO fatture(cliente_id,chiave,verso,tipo,numero,data,controparte,controparte_codice,regime_fornitore,imponibile,iva,totale,registrata,ritenuta,scadenza,modalita)
					VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`, c["id"], chiave, verso, d.Tipo, d.Numero, d.Data, contro.Etichetta(), contro.Codice(), contro.Regime, d.Imponibile, d.IVA, d.Totale, registrata, d.Ritenuta, d.Scadenza, d.Modalita)
				if err != nil {
					return err
				}
				if n, _ := res.RowsAffected(); n > 0 {
					nuove++
					id, err := res.LastInsertId()
					if err != nil {
						return err
					}
					if !prova {
						if _, err := tx.Exec("INSERT INTO originali(fattura_id,nome,dati) VALUES(?,?,?)", id, path.Base(strings.ReplaceAll(nome, `\`, "/")), archivio); err != nil {
							return err
						}
					}
					if err := inserisciVoci(tx, id, d); err != nil {
						return err
					}
				} else {
					doppie++
				}
			}
		}
		return nil
	}
	if err = registra(ced, "emessa", f.Cessionario); err == nil {
		err = registra(ces, "ricevuta", f.Cedente)
	}
	if err == nil && !prova {
		err = tx.Commit()
	}
	if err != nil {
		log.Print(err)
		return ko("errore dell'archivio")
	}
	es.Cliente, es.Verso = strings.Join(nomi, ", "), "ricevuta"
	if len(ced) > 0 {
		es.Verso, es.Controparte = "emessa", f.Cessionario.Etichetta()
	}
	es.Stato = "nuova"
	if nuove == 0 {
		es.Stato, es.Testo = "presente", "già importata per "+es.Cliente
		if ripetute > 0 {
			es.Testo = "stessa fattura in un altro file scelto adesso"
		}
		return es
	}
	t := "importata per " + strings.Join(nomi, ", ")
	if doppie > 0 {
		t += fmt.Sprintf(" (%d già presenti)", doppie)
	}
	es.Testo = t
	return es
}

func (a *App) carica(r *http.Request) (any, error) {
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		return nil, errUtente{errors.New("file non ricevuti")}
	}
	defer r.MultipartForm.RemoveAll()
	if c, err := a.righe("SELECT id FROM clienti WHERE id=?", r.FormValue("cliente_id")); err != nil || len(c) == 0 {
		return nil, errUtente{errors.New("cliente non trovato")}
	}
	for _, h := range r.MultipartForm.File["file"] {
		if err := a.salvaFile(r.FormValue("cliente_id"), h.Filename, h.Open); err != nil {
			return nil, err
		}
	}
	return true, nil
}

func (a *App) salvaFile(cliente, nome string, open func() (multipart.File, error)) error {
	src, err := open()
	if err != nil {
		return err
	}
	defer src.Close()
	ext := strings.ToLower(filepath.Ext(nome))
	if len(ext) > 10 || strings.ContainsAny(ext, `/\:*?"<>| `) {
		ext = ""
	}
	dst, err := os.CreateTemp(filepath.Join(a.dir, "documenti"), "doc-*"+ext)
	if err != nil {
		return err
	}
	n, err := io.Copy(dst, src)
	if e := dst.Close(); err == nil {
		err = e
	}
	if err == nil {
		_, err = a.db.Exec("INSERT INTO documenti(cliente_id,nome,file,data,dimensione) VALUES(?,?,?,?,?)",
			cliente, nome, filepath.Base(dst.Name()), time.Now().Format("2006-01-02"), n)
	}
	if err != nil {
		os.Remove(dst.Name())
	}
	return err
}

func (a *App) scarica(w http.ResponseWriter, r *http.Request) {
	d, err := a.righe("SELECT nome,file FROM documenti WHERE id=?", r.PathValue("id"))
	if err != nil || len(d) == 0 {
		http.NotFound(w, r)
		return
	}
	nome, file := d[0]["nome"].(string), d[0]["file"].(string)
	modo := "attachment" // solo PDF e immagini si aprono nel browser: altri formati potrebbero eseguire script
	switch filepath.Ext(file) {
	case ".pdf", ".png", ".jpg", ".jpeg":
		modo = "inline"
	}
	w.Header().Set("Content-Disposition", mime.FormatMediaType(modo, map[string]string{"filename": nome}))
	http.ServeFile(w, r, filepath.Join(a.dir, "documenti", file))
}

func (a *App) backup(w http.ResponseWriter, r *http.Request) {
	tmp, err := os.MkdirTemp("", "gestionale")
	if err != nil {
		scrivi(w, nil, err)
		return
	}
	defer os.RemoveAll(tmp)
	// Tutto lo ZIP viene preparato prima dell'invio: un errore non deve produrre una copia troncata.
	db, zf := filepath.Join(tmp, "gestionale.db"), filepath.Join(tmp, "backup.zip")
	if _, err = a.db.Exec("VACUUM INTO ?", db); err == nil {
		err = creaZip(zf, db, filepath.Join(a.dir, "documenti"))
	}
	if err != nil {
		scrivi(w, nil, err)
		return
	}
	// La data serve al promemoria nella pagina Oggi.
	if err := a.imposta("ultima_copia", time.Now().Format("2006-01-02")); err != nil {
		log.Print(err)
	}
	w.Header().Set("Content-Disposition", `attachment; filename="backup-lorysoft-`+time.Now().Format("2006-01-02")+`.zip"`)
	http.ServeFile(w, r, zf)
}

// spiega traduce i vincoli dell'archivio in messaggi comprensibili.
func spiega(err error) error {
	switch m := err.Error(); {
	case strings.Contains(m, "UNIQUE"):
		return errUtente{errors.New("esiste già un elemento con lo stesso numero e la stessa data")}
	case strings.Contains(m, "CHECK"):
		return errUtente{errors.New("una percentuale o una scelta non è valida")}
	case strings.Contains(m, "FOREIGN KEY"):
		return errUtente{errors.New("il cliente collegato non esiste più")}
	}
	return err
}

func creaZip(dest, db, documenti string) error {
	f, err := os.Create(dest)
	if err != nil {
		return err
	}
	defer f.Close()
	z := zip.NewWriter(f)
	add := func(nome, path string) error {
		s, err := os.Open(path)
		if err != nil {
			return err
		}
		defer s.Close()
		d, err := z.Create(nome)
		if err == nil {
			_, err = io.Copy(d, s)
		}
		return err
	}
	if err := add("gestionale.db", db); err != nil {
		return err
	}
	voci, err := os.ReadDir(documenti)
	if err != nil {
		return err
	}
	for _, v := range voci {
		if err := add("documenti/"+v.Name(), filepath.Join(documenti, v.Name())); err != nil {
			return err
		}
	}
	if err := z.Close(); err != nil {
		return err
	}
	return f.Close()
}
