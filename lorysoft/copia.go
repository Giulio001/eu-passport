package main

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Copia di sicurezza automatica: una al giorno, aggiornata mentre si lavora e alla chiusura del programma.
// Scelta ed esito stanno in copia.json, non nell'archivio: un ripristino non deve spegnere le copie.
const (
	cartellaCopie = "Copie LorySoft"
	copiaInCorso  = "LorySoft in corso.tmp"
	copieGiorni   = 14 // le ultime giornaliere
	copieMesi     = 12 // più l'ultima di ogni mese precedente
)

type statoCopia struct {
	Dir     string    `json:"dir"`
	Prima   string    `json:"prima,omitempty"` // "ripristino" o "reset": la copia di oggi va tenuta da parte
	Ultima  time.Time `json:"ultima"`
	Dim     int64     `json:"dim"`
	Errore  string    `json:"errore"`
	Provata time.Time `json:"provata"`
	Durata  float64   `json:"durata"` // secondi
}

type copie struct {
	lavoro    sync.Mutex // una copia alla volta
	statoMu   sync.Mutex
	stato     statoCopia
	modifiche atomic.Int64 // richieste che hanno cambiato i dati
	copiate   atomic.Int64
	subito    bool // dopo un ripristino o un reset la prima copia non aspetta
}

func (a *App) fileCopia() string { return filepath.Join(a.dir, "copia.json") }

func (a *App) leggiCopia() statoCopia {
	a.statoMu.Lock()
	defer a.statoMu.Unlock()
	return a.stato
}

func (a *App) scriviCopia(s statoCopia) error {
	a.statoMu.Lock()
	defer a.statoMu.Unlock()
	a.stato = s
	b, err := json.Marshal(s)
	if err != nil {
		return err
	}
	tmp := a.fileCopia() + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, a.fileCopia())
}

// iniziaCopie rilegge la scelta. scritto è l'ultima modifica dell'archivio prima di questo avvio.
func (a *App) iniziaCopie(scritto time.Time, ripristino bool) {
	if b, err := os.ReadFile(a.fileCopia()); err == nil {
		if err := json.Unmarshal(b, &a.stato); err != nil {
			log.Print("copia.json: ", err)
			a.stato = statoCopia{}
		}
	}
	if ripristino {
		a.stato.Prima = "ripristino"
		if err := a.scriviCopia(a.stato); err != nil {
			log.Print("copia.json: ", err)
		}
	}
	a.subito = a.stato.Prima != ""
	if s := a.stato; s.Dir != "" && (a.subito || scritto.After(s.Ultima) || s.Ultima.Format("2006-01-02") != time.Now().Format("2006-01-02")) {
		a.modifiche.Add(1)
	}
}

var nomeCopia = regexp.MustCompile(`^LorySoft (\d{4}-\d{2})-\d{2}\.zip$`)

// superate indica le copie da eliminare. Considera solo i nomi creati dal programma.
func superate(nomi []string) []string {
	var v []string
	for _, n := range nomi {
		if nomeCopia.MatchString(n) {
			v = append(v, n)
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(v)))
	var via []string
	mesi := map[string]bool{}
	for i, n := range v {
		m := nomeCopia.FindStringSubmatch(n)[1]
		if !mesi[m] && len(mesi) <= copieMesi { // la più recente di ogni mese
			mesi[m] = true
			continue
		}
		if i >= copieGiorni {
			via = append(via, n)
		}
	}
	return via
}

func controllaZip(f string, documenti int) error {
	z, err := zip.OpenReader(f)
	if err != nil {
		return err
	}
	defer z.Close()
	if len(z.File) < documenti+1 || z.File[0].Name != "gestionale.db" {
		return errors.New("copia incompleta")
	}
	for _, e := range z.File {
		r, err := e.Open()
		if err != nil {
			return err
		}
		_, err = io.Copy(io.Discard, r) // rilegge tutto: un errore del disco si scopre ora, non al ripristino
		r.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func cartellaPronta(dir string) error {
	if i, err := os.Stat(dir); err != nil || !i.IsDir() {
		return errUtente{errors.New("la cartella delle copie non si trova: collega la chiavetta o il disco (" + dir + ")")}
	}
	return nil
}

func spiegaDisco(err error) error {
	switch m := strings.ToLower(err.Error()); {
	case errors.As(err, new(errUtente)):
		return err
	case strings.Contains(m, "no space") || strings.Contains(m, "not enough space") || strings.Contains(m, "disk full"):
		return errUtente{errors.New("non c'è abbastanza spazio nella cartella delle copie")}
	case errors.Is(err, os.ErrPermission) || strings.Contains(m, "read-only"):
		return errUtente{errors.New("non ho il permesso di scrivere nella cartella delle copie")}
	}
	log.Print("copia: ", err)
	return errUtente{errors.New("la copia non è riuscita: controlla che la chiavetta o il disco funzionino")}
}

// eseguiCopia scrive la copia di oggi. Il file precedente resta finché quello nuovo non è stato riletto.
func (a *App) eseguiCopia() error {
	a.lavoro.Lock()
	defer a.lavoro.Unlock()
	s := a.leggiCopia()
	if s.Dir == "" {
		return errUtente{errors.New("scegli prima la cartella delle copie")}
	}
	inizio, fino := time.Now(), a.modifiche.Load()
	dim, err := a.scriviZip(s.Dir, inizio, s.Prima)
	s.Provata = time.Now()
	if err != nil {
		err = spiegaDisco(err)
		s.Errore = err.Error()
	} else {
		s.Prima, s.Errore, s.Ultima, s.Dim, s.Durata = "", "", inizio, dim, time.Since(inizio).Seconds()
		a.copiate.Store(fino)
	}
	if e := a.scriviCopia(s); e != nil {
		log.Print("copia.json: ", e)
	}
	return err
}

// preparaZip scrive in dest una copia completa di dati e documenti, poi la rilegge.
func (a *App) preparaZip(dest string) error {
	tmp, err := os.MkdirTemp(a.dir, "copia-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	db, doc := filepath.Join(tmp, "gestionale.db"), filepath.Join(a.dir, "documenti")
	if _, err := a.db.Exec("VACUUM INTO ?", db); err != nil {
		return err
	}
	voci, err := os.ReadDir(doc)
	if err != nil {
		return err
	}
	if err := creaZip(dest, db, doc); err != nil {
		return err
	}
	return controllaZip(dest, len(voci))
}

func (a *App) scriviZip(dir string, ora time.Time, prima string) (int64, error) {
	if err := cartellaPronta(dir); err != nil {
		return 0, err
	}
	nome := "LorySoft " + ora.Format("2006-01-02") + ".zip"
	dest, prova := filepath.Join(dir, nome), filepath.Join(dir, copiaInCorso)
	defer os.Remove(prova)
	if err := a.preparaZip(prova); err != nil {
		return 0, err
	}
	// Dopo un ripristino o un reset la copia fatta oggi contiene i dati di prima: si conserva a parte.
	if prima != "" {
		if _, err := os.Stat(dest); err == nil {
			if err := os.Rename(dest, filepath.Join(dir, "LorySoft "+ora.Format("2006-01-02 150405")+" prima del "+prima+".zip")); err != nil {
				return 0, err
			}
		}
	}
	if err := os.Rename(prova, dest); err != nil {
		return 0, err
	}
	i, err := os.Stat(dest)
	if err != nil {
		return 0, err
	}
	if v, err := os.ReadDir(dir); err == nil {
		nomi := make([]string, 0, len(v))
		for _, x := range v {
			nomi = append(nomi, x.Name())
		}
		for _, n := range superate(nomi) {
			if err := os.Remove(filepath.Join(dir, n)); err != nil {
				log.Print("copia: ", err)
			}
		}
	}
	return i.Size(), nil
}

func (a *App) daCopiare() bool {
	return a.leggiCopia().Dir != "" && a.modifiche.Load() > a.copiate.Load()
}

// tocca dice se è il momento di una copia: subito la prima del giorno, poi ogni ora; dopo un errore ogni 5 minuti.
func (s statoCopia) tocca(ora time.Time) bool {
	if s.Errore != "" {
		return ora.Sub(s.Provata) >= 5*time.Minute
	}
	pausa := max(time.Hour, time.Duration(s.Durata*20)*time.Second)
	return s.Ultima.Format("2006-01-02") != ora.Format("2006-01-02") || ora.Sub(s.Ultima) >= pausa
}

func (a *App) copieAutomatiche(fine <-chan struct{}) {
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for subito := a.subito; ; subito = false {
		if a.daCopiare() && (subito || a.leggiCopia().tocca(time.Now())) {
			if err := a.eseguiCopia(); err != nil {
				log.Print("copia automatica: ", err)
			}
		}
		select {
		case <-fine:
			return
		case <-t.C:
		}
	}
}

// contaModifiche segna che i dati sono cambiati dopo ogni richiesta di scrittura.
func (a *App) contaModifiche(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h.ServeHTTP(w, r)
		if r.Method == "GET" || r.Method == "HEAD" {
			return
		}
		switch r.URL.Path {
		case "/api/accesso", "/api/blocca", "/api/esci", "/api/excel", "/api/foglio", "/api/cartella", "/api/copia", "/api/copia/ora", "/api/ripristina":
			return
		}
		a.modifiche.Add(1)
	})
}

type luogo struct {
	Nome     string `json:"nome"`
	Percorso string `json:"percorso"`
	Nota     string `json:"nota"`
}

// luoghi sono i punti di partenza per scegliere la cartella: dischi, documenti e cartelle in rete.
func luoghi() []luogo {
	v := dischi()
	if h, err := os.UserHomeDir(); err == nil {
		for _, x := range []luogo{{"Documenti", filepath.Join(h, "Documents"), "Su questo computer"}, {"Desktop", filepath.Join(h, "Desktop"), "Su questo computer"}, {"Cartella personale", h, "Su questo computer"}} {
			if i, err := os.Stat(x.Percorso); err == nil && i.IsDir() {
				v = append(v, x)
			}
		}
	}
	if d := os.Getenv("OneDrive"); d != "" {
		if i, err := os.Stat(d); err == nil && i.IsDir() {
			v = append(v, luogo{"OneDrive", d, "Salvata anche online"})
		}
	}
	return v
}

func cartelle(dir string) (any, error) {
	type elenco struct {
		Dir  string  `json:"dir"`
		Su   string  `json:"su"`
		Voci []luogo `json:"voci"`
	}
	if dir == "" {
		return elenco{Voci: luoghi()}, nil
	}
	dir = filepath.Clean(dir)
	v, err := os.ReadDir(dir)
	if !filepath.IsAbs(dir) || err != nil {
		return nil, errUtente{errors.New("non riesco ad aprire questa cartella")}
	}
	out := elenco{Dir: dir, Voci: []luogo{}}
	if s := filepath.Dir(dir); s != dir {
		out.Su = s
	}
	for _, x := range v {
		if n := x.Name(); x.IsDir() && !strings.HasPrefix(n, ".") && !strings.HasPrefix(n, "$") && n != "System Volume Information" && len(out.Voci) < 1000 {
			out.Voci = append(out.Voci, luogo{Nome: n, Percorso: filepath.Join(dir, n)})
		}
	}
	return out, nil
}

var inRete = regexp.MustCompile(`(?i)onedrive|google ?drive|il mio drive|my drive|dropbox|icloud`)

// scegliCopia imposta la cartella. Dentro ne crea una con nome fisso: se la lettera E: passa a un'altra chiavetta, la copia non ci finisce per errore.
func (a *App) scegliCopia(dir string) error {
	if dir == "" {
		return a.scriviCopia(statoCopia{Prima: a.leggiCopia().Prima})
	}
	dir = filepath.Clean(dir)
	if !filepath.IsAbs(dir) {
		return errUtente{errors.New("scrivi il percorso completo della cartella, per esempio E:\\")}
	}
	if i, err := os.Stat(dir); err != nil || !i.IsDir() {
		return errUtente{errors.New("questa cartella non esiste")}
	}
	if r, err := filepath.Rel(a.dir, dir); err == nil && filepath.IsLocal(r) {
		return errUtente{errors.New("questa è la cartella dei dati del programma: scegline un'altra")}
	}
	if filepath.Base(dir) != cartellaCopie {
		dir = filepath.Join(dir, cartellaCopie)
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return spiegaDisco(err)
	}
	if err := a.scriviCopia(statoCopia{Dir: dir, Prima: a.leggiCopia().Prima}); err != nil {
		return err
	}
	return a.eseguiCopia()
}

func (a *App) rotteCopia(m *http.ServeMux) {
	m.HandleFunc("GET /api/cartelle", func(w http.ResponseWriter, r *http.Request) {
		v, err := cartelle(r.FormValue("dir"))
		scrivi(w, v, err)
	})
	m.HandleFunc("POST /api/copia", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Dir string }
		err := leggi(r, &in)
		if err == nil {
			err = a.scegliCopia(strings.TrimSpace(in.Dir))
		}
		scrivi(w, a.vistaCopia(), err)
	})
	m.HandleFunc("POST /api/copia/ora", func(w http.ResponseWriter, r *http.Request) {
		err := a.eseguiCopia()
		scrivi(w, a.vistaCopia(), err)
	})
}

// vistaCopia è ciò che vede l'interfaccia.
func (a *App) vistaCopia() map[string]any {
	s := a.leggiCopia()
	out := map[string]any{"dir": s.Dir, "errore": s.Errore, "dim": s.Dim, "ultima": "", "online": inRete.MatchString(s.Dir),
		"stesso_disco": s.Dir != "" && strings.EqualFold(filepath.VolumeName(s.Dir), filepath.VolumeName(a.dir)) && !strings.HasPrefix(s.Dir, `\\`)}
	if !s.Ultima.IsZero() {
		out["ultima"] = s.Ultima.Format("2006-01-02 15:04")
	}
	return out
}
