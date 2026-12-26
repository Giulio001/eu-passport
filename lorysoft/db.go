package main

import (
	"database/sql"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS clienti(
 id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, nome TEXT NOT NULL, cf TEXT NOT NULL DEFAULT '', piva TEXT NOT NULL DEFAULT '',
 email TEXT NOT NULL DEFAULT '', telefono TEXT NOT NULL DEFAULT '', indirizzo TEXT NOT NULL DEFAULT '',
 dichiarazione TEXT NOT NULL DEFAULT '', regime TEXT NOT NULL DEFAULT '', periodo_iva TEXT NOT NULL DEFAULT '',
 imu INTEGER NOT NULL DEFAULT 0, sostituto INTEGER NOT NULL DEFAULT 0, inps_fissi INTEGER NOT NULL DEFAULT 0,
 note TEXT NOT NULL DEFAULT '', archiviato INTEGER NOT NULL DEFAULT 0, dentista INTEGER NOT NULL DEFAULT 0, attivita TEXT NOT NULL DEFAULT '',
 rischio TEXT NOT NULL DEFAULT '', verifica_data TEXT NOT NULL DEFAULT '', documento_scadenza TEXT NOT NULL DEFAULT '',
 titolare TEXT NOT NULL DEFAULT '', pep INTEGER NOT NULL DEFAULT 0, mandato_data TEXT NOT NULL DEFAULT '',
 privacy_data TEXT NOT NULL DEFAULT '', fine_incarico TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS scadenze(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, chiave TEXT,
 titolo TEXT NOT NULL, data TEXT NOT NULL, importo INTEGER, fatta INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
 UNIQUE(cliente_id, chiave));
CREATE TABLE IF NOT EXISTS pratiche(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE,
 tipo TEXT NOT NULL, anno INTEGER NOT NULL, stato TEXT NOT NULL, ore REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS checklist(
 id INTEGER PRIMARY KEY, pratica_id INTEGER NOT NULL REFERENCES pratiche(id) ON DELETE CASCADE,
 testo TEXT NOT NULL, ricevuto INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS documenti(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE,
 nome TEXT NOT NULL, file TEXT NOT NULL, data TEXT NOT NULL, dimensione INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fatture(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, chiave TEXT NOT NULL,
 verso TEXT NOT NULL, tipo TEXT NOT NULL, numero TEXT NOT NULL, data TEXT NOT NULL, controparte TEXT NOT NULL,
 controparte_codice TEXT NOT NULL DEFAULT '', regime_fornitore TEXT NOT NULL DEFAULT '',
 ritenuta INTEGER NOT NULL DEFAULT 0, scadenza TEXT NOT NULL DEFAULT '', modalita TEXT NOT NULL DEFAULT '', corretta TEXT NOT NULL DEFAULT '',
 imponibile INTEGER NOT NULL, iva INTEGER NOT NULL, totale INTEGER NOT NULL,
 registrata TEXT NOT NULL, protocollo INTEGER, annullata INTEGER NOT NULL DEFAULT 0, UNIQUE(cliente_id, chiave));
CREATE TABLE IF NOT EXISTS righe(
 id INTEGER PRIMARY KEY, fattura_id INTEGER NOT NULL REFERENCES fatture(id) ON DELETE CASCADE, chiave TEXT NOT NULL,
 descrizione TEXT NOT NULL, importo INTEGER NOT NULL, aliquota REAL NOT NULL, natura_iva TEXT NOT NULL,
 natura TEXT NOT NULL DEFAULT '', codice_iva TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS righe_fattura ON righe(fattura_id);
CREATE TABLE IF NOT EXISTS aliquote(
 id INTEGER PRIMARY KEY, fattura_id INTEGER NOT NULL REFERENCES fatture(id) ON DELETE CASCADE, aliquota REAL NOT NULL,
 natura_iva TEXT NOT NULL, imponibile INTEGER NOT NULL, imposta INTEGER NOT NULL, esigibilita TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS aliquote_fattura ON aliquote(fattura_id);
CREATE TABLE IF NOT EXISTS originali(
 fattura_id INTEGER PRIMARY KEY REFERENCES fatture(id) ON DELETE CASCADE, nome TEXT NOT NULL, dati BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS parametri(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, anno TEXT NOT NULL,
 chiave TEXT NOT NULL, valore TEXT NOT NULL, UNIQUE(cliente_id, anno, chiave));
CREATE TABLE IF NOT EXISTS mappature(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, fornitore TEXT NOT NULL,
 nome TEXT NOT NULL, descrizione TEXT NOT NULL, natura TEXT NOT NULL, codice_iva TEXT NOT NULL,
 UNIQUE(cliente_id, fornitore, descrizione));
CREATE TABLE IF NOT EXISTS protocolli(
 cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, verso TEXT NOT NULL, anno TEXT NOT NULL,
 iniziale INTEGER NOT NULL, PRIMARY KEY(cliente_id, verso, anno));
CREATE TABLE IF NOT EXISTS movimenti(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE,
 fattura_id INTEGER REFERENCES fatture(id) ON DELETE SET NULL,
 data TEXT NOT NULL, verso TEXT NOT NULL CHECK(verso IN ('entrata','uscita')), descrizione TEXT NOT NULL,
 categoria TEXT NOT NULL, metodo TEXT NOT NULL DEFAULT '', importo INTEGER NOT NULL, iva INTEGER NOT NULL DEFAULT 0,
 deducibile REAL CHECK(deducibile BETWEEN 0 AND 100), conto TEXT NOT NULL DEFAULT '', banca INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS banche(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, nome TEXT NOT NULL,
 tipo TEXT NOT NULL CHECK(tipo IN ('banca','pos')), iban TEXT NOT NULL DEFAULT '', principale INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS scritture(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, data TEXT NOT NULL,
 descrizione TEXT NOT NULL, tipo TEXT NOT NULL, storno INTEGER NOT NULL DEFAULT 0, righe TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chiusure(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE, anno TEXT NOT NULL,
 giornale TEXT NOT NULL, UNIQUE(cliente_id, anno));
CREATE TABLE IF NOT EXISTS sanitarie(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE,
 numero TEXT NOT NULL, data TEXT NOT NULL, paziente TEXT NOT NULL DEFAULT '', esente INTEGER NOT NULL,
 imponibile INTEGER NOT NULL DEFAULT 0, iva INTEGER NOT NULL DEFAULT 0, bollo INTEGER NOT NULL DEFAULT 0,
 incassata TEXT NOT NULL DEFAULT '', metodo TEXT NOT NULL DEFAULT '', opposizione INTEGER NOT NULL DEFAULT 0,
 inviata_sts TEXT NOT NULL DEFAULT '', banca INTEGER NOT NULL DEFAULT 0, UNIQUE(cliente_id, numero, data));
CREATE TABLE IF NOT EXISTS cespiti(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE,
 descrizione TEXT NOT NULL, data TEXT NOT NULL, costo INTEGER NOT NULL, aliquota REAL NOT NULL CHECK(aliquota>0 AND aliquota<=100),
 primo_ridotto INTEGER NOT NULL DEFAULT 0, natura TEXT NOT NULL DEFAULT '', dismesso TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS compensi(
 id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clienti(id) ON DELETE CASCADE,
 data TEXT NOT NULL, descrizione TEXT NOT NULL, onorario INTEGER NOT NULL, cassa INTEGER NOT NULL DEFAULT 0,
 iva INTEGER NOT NULL DEFAULT 0, bollo INTEGER NOT NULL DEFAULT 0, ritenuta INTEGER NOT NULL DEFAULT 0, incassato TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS proroghe(id INTEGER PRIMARY KEY, chiave TEXT NOT NULL UNIQUE, titolo TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS impostazioni(chiave TEXT PRIMARY KEY, valore TEXT NOT NULL);
`

// colonne modificabili dall'interfaccia: t testo, T testo obbligatorio, d data, D data obbligatoria,
// i intero o vuoto, N intero, I intero obbligatorio, n numero, p percentuale o vuoto, b sì/no.
var colonne = map[string]map[string]byte{
	"clienti": {"tipo": 'T', "nome": 'T', "cf": 't', "piva": 't', "email": 't', "telefono": 't', "indirizzo": 't',
		"dichiarazione": 't', "regime": 't', "periodo_iva": 't', "imu": 'b', "sostituto": 'b', "inps_fissi": 'b', "note": 't', "archiviato": 'b',
		"attivita": 't', "dentista": 'b', "rischio": 't', "verifica_data": 'd', "documento_scadenza": 'd', "titolare": 't', "pep": 'b',
		"mandato_data": 'd', "privacy_data": 'd', "fine_incarico": 'd'},
	"scadenze":  {"cliente_id": 'I', "titolo": 'T', "data": 'D', "importo": 'i', "fatta": 'b', "note": 't'},
	"pratiche":  {"cliente_id": 'I', "tipo": 'T', "anno": 'I', "stato": 'T', "ore": 'n', "note": 't'},
	"checklist": {"pratica_id": 'I', "testo": 'T', "ricevuto": 'b'},
	"movimenti": {"cliente_id": 'I', "fattura_id": 'i', "data": 'D', "verso": 'T', "descrizione": 'T', "categoria": 'T',
		"metodo": 't', "importo": 'I', "iva": 'N', "deducibile": 'p', "conto": 't', "banca": 'N'},
	"banche": {"cliente_id": 'I', "nome": 'T', "tipo": 'T', "iban": 't', "principale": 'b'},
	"sanitarie": {"cliente_id": 'I', "numero": 'T', "data": 'D', "paziente": 't', "esente": 'I', "imponibile": 'N', "iva": 'N',
		"bollo": 'N', "incassata": 'd', "metodo": 't', "opposizione": 'b', "inviata_sts": 'd', "banca": 'N'},
	"cespiti": {"cliente_id": 'I', "descrizione": 'T', "data": 'D', "costo": 'I', "aliquota": 'n', "primo_ridotto": 'b', "natura": 't', "dismesso": 'd'},
	"compensi": {"cliente_id": 'I', "data": 'D', "descrizione": 'T', "onorario": 'I', "cassa": 'N', "iva": 'N', "bollo": 'N',
		"ritenuta": 'N', "incassato": 'd'},
	"proroghe":  {},
	"aliquote":  {},
	"parametri": {},
	"scritture": {},
	"chiusure":  {},
	"righe":     {},
	"mappature": {},
	"documenti": {},
	"fatture":   {},
}

func dataValida(s string) bool { _, err := time.Parse("2006-01-02", s); return err == nil }

type App struct {
	db   *sql.DB
	dir  string
	esci chan struct{}
	sessioni
	copie
}

func apri(dir string) (*App, error) {
	_, err := os.Stat(filepath.Join(dir, "ripristino"))
	ripristino := err == nil
	if err := applicaRipristino(dir); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Join(dir, "documenti"), 0o700); err != nil {
		return nil, err
	}
	pulisci(dir)
	var scritto time.Time
	if i, err := os.Stat(filepath.Join(dir, "gestionale.db")); err == nil {
		scritto = i.ModTime()
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, "gestionale.db"))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1) // i PRAGMA valgono per connessione
	if err = aggiorna(db); err != nil {
		db.Close()
		return nil, err
	}
	a := &App{db: db, dir: dir, esci: make(chan struct{}, 1)}
	// Un'importazione interrotta lascia fatture già registrate ma senza numero di protocollo.
	if err := a.protocolla(); err != nil {
		db.Close()
		return nil, err
	}
	a.iniziaCopie(scritto, ripristino)
	return a, nil
}

// pulisci toglie i file provvisori lasciati da una copia interrotta: contengono i dati dei clienti.
func pulisci(dir string) {
	for _, m := range []string{"copia-[0-9]*", "verifica-[0-9]*", copiaInCorso} {
		v, _ := filepath.Glob(filepath.Join(dir, m))
		for _, f := range v {
			if err := os.RemoveAll(f); err != nil {
				log.Print("pulizia: ", err)
			}
		}
	}
}

const versioneDati = 5

// dallaVersione contiene le modifiche per portare un archivio esistente alla versione successiva.
var dallaVersione = map[int]string{
	1: `ALTER TABLE fatture ADD COLUMN ritenuta INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fatture ADD COLUMN scadenza TEXT NOT NULL DEFAULT '';
ALTER TABLE fatture ADD COLUMN modalita TEXT NOT NULL DEFAULT '';
INSERT INTO aliquote(fattura_id,aliquota,natura_iva,imponibile,imposta)
 SELECT fattura_id,aliquota,natura_iva,sum(importo),CAST(round(sum(importo)*aliquota/100) AS INTEGER) FROM righe
 WHERE fattura_id IN (SELECT id FROM fatture WHERE annullata=0) GROUP BY fattura_id,aliquota,natura_iva;`,
	2: `ALTER TABLE fatture ADD COLUMN corretta TEXT NOT NULL DEFAULT '';`,
	3: `ALTER TABLE movimenti ADD COLUMN conto TEXT NOT NULL DEFAULT '';`,
	4: `ALTER TABLE movimenti ADD COLUMN banca INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sanitarie ADD COLUMN banca INTEGER NOT NULL DEFAULT 0;`,
}

func aggiorna(db *sql.DB) error {
	if _, err := db.Exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000"); err != nil {
		return err
	}
	var v int
	if err := db.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		return err
	}
	if v > versioneDati {
		return errors.New("i dati sono stati creati con una versione più recente di LorySoft: usa quella")
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(schema); err != nil {
		return err
	}
	for ; v > 0 && v < versioneDati; v++ {
		if _, err := tx.Exec(dallaVersione[v]); err != nil {
			return fmt.Errorf("aggiornamento dei dati non riuscito: %w", err)
		}
	}
	if _, err := tx.Exec(fmt.Sprintf("PRAGMA user_version=%d", versioneDati)); err != nil {
		return err
	}
	return tx.Commit()
}

// copiaGiornaliera conserva le ultime 14 copie del database (non dei documenti).
func (a *App) copiaGiornaliera() error {
	dir := filepath.Join(a.dir, "copie")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	f := filepath.Join(dir, "gestionale-"+time.Now().Format("2006-01-02")+".db")
	if _, err := os.Stat(f); err == nil {
		return nil
	}
	if _, err := a.db.Exec("VACUUM INTO ?", f); err != nil {
		return err
	}
	copie, _ := filepath.Glob(filepath.Join(dir, "gestionale-????-??-??.db"))
	sort.Strings(copie)
	for len(copie) > 14 {
		os.Remove(copie[0])
		copie = copie[1:]
	}
	return nil
}

func (a *App) righe(q string, args ...any) ([]map[string]any, error) {
	r, err := a.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer r.Close()
	cols, _ := r.Columns()
	out := []map[string]any{}
	for r.Next() {
		v, p := make([]any, len(cols)), make([]any, len(cols))
		for i := range v {
			p[i] = &v[i]
		}
		if err := r.Scan(p...); err != nil {
			return nil, err
		}
		m := map[string]any{}
		for i, c := range cols {
			m[c] = v[i]
		}
		out = append(out, m)
	}
	return out, r.Err()
}

// valori controlla i campi ricevuti; con nuovo=true pretende gli obbligatori.
func valori(tab string, in map[string]any, nuovo bool) (nomi []string, vals []any, err error) {
	for c, tipo := range colonne[tab] {
		v, presente := in[c]
		obbl := tipo == 'T' || tipo == 'D' || tipo == 'I'
		if !presente {
			if nuovo && obbl {
				return nil, nil, fmt.Errorf("manca il campo %s", c)
			}
			continue
		}
		ok := true
		switch tipo {
		case 't', 'T', 'd', 'D':
			var s string
			s, ok = v.(string)
			s = strings.TrimSpace(s)
			ok = ok && (s != "" || !obbl) && (tipo == 't' || tipo == 'T' || s == "" || dataValida(s))
			if c == "cf" || c == "piva" {
				s = norm(s)
			}
			v = s
		case 'b':
			// L'archivio restituisce 0 e 1: devono poter essere salvati di nuovo.
			if _, ok = v.(bool); !ok {
				ok = v == float64(0) || v == float64(1)
			}
		default:
			var n float64
			if v == nil {
				ok = tipo == 'i' || tipo == 'p'
				break
			}
			n, ok = v.(float64)
			if ok && tipo != 'n' && tipo != 'p' {
				ok = n == float64(int64(n)) && n > -1e15 && n < 1e15
				v = int64(n)
			}
		}
		if !ok {
			return nil, nil, fmt.Errorf("valore non valido per %s", c)
		}
		nomi, vals = append(nomi, c), append(vals, v)
	}
	if len(nomi) == 0 {
		return nil, nil, fmt.Errorf("nessun dato da salvare")
	}
	return
}
