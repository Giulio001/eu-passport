package main

import (
	"errors"
	"log"
	"os"
	"path/filepath"
	"time"
)

// restano sono le tabelle che l'azzeramento non tocca: password, impostazioni, regole, nomi dei conti e proroghe.
var restano = map[string]bool{"impostazioni": true, "proroghe": true}

type esitoAzzera struct {
	Copia   string `json:"copia"`   // nome della copia messa da parte nella cartella dei dati
	Rimasti int    `json:"rimasti"` // documenti che Windows non ha lasciato cancellare
}

// azzera cancella i dati dell'archivio, solo dopo averne messo da parte una copia completa e riletta.
func (a *App) azzera() (*esitoAzzera, error) {
	a.lavoro.Lock()
	defer a.lavoro.Unlock()
	var n int
	if err := a.db.QueryRow("SELECT count(*) FROM clienti").Scan(&n); err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errUtente{errors.New("l'archivio è già vuoto")}
	}
	ora, fino := time.Now(), a.modifiche.Load()
	nome := "LorySoft " + ora.Format("2006-01-02 150405") + " prima del reset.zip"
	prova := filepath.Join(a.dir, copiaInCorso)
	defer os.Remove(prova)
	err := a.preparaZip(prova)
	if err == nil && a.modifiche.Load() == fino {
		err = os.Rename(prova, filepath.Join(a.dir, nome))
	}
	if err != nil {
		log.Print("azzera: ", err)
		return nil, errUtente{errors.New("non riesco a fare la copia di sicurezza, quindi non ho cancellato niente: controlla lo spazio sul disco")}
	}
	if a.modifiche.Load() != fino {
		return nil, errUtente{errors.New("i dati sono cambiati durante la copia, quindi non ho cancellato niente: riprova")}
	}
	doc := filepath.Join(a.dir, "documenti")
	file, err := os.ReadDir(doc)
	if err != nil {
		return nil, err
	}
	if err := a.svuota(); err != nil {
		return nil, err
	}
	e := &esitoAzzera{Copia: nome}
	for _, f := range file {
		if err := os.RemoveAll(filepath.Join(doc, f.Name())); err != nil {
			log.Print("azzera: ", err)
			e.Rimasti++
		}
	}
	// La copia automatica di oggi contiene ancora i dati: la prossima non deve sostituirla.
	s := a.leggiCopia()
	s.Prima = "reset"
	if err := a.scriviCopia(s); err != nil {
		log.Print("copia.json: ", err)
	}
	if _, err := a.db.Exec("VACUUM"); err != nil { // toglie i dati cancellati anche dal file
		log.Print("azzera: ", err)
	}
	return e, nil
}

func (a *App) svuota() error {
	tab, err := a.righe("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
	if err != nil {
		return err
	}
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, t := range tab {
		if n := t["name"].(string); !restano[n] {
			if _, err := tx.Exec(`DELETE FROM "` + n + `"`); err != nil {
				return err
			}
		}
	}
	// La data dell'ultima copia scaricata riguarda i dati appena tolti.
	if _, err := tx.Exec("DELETE FROM impostazioni WHERE chiave='ultima_copia'"); err != nil {
		return err
	}
	return tx.Commit()
}
