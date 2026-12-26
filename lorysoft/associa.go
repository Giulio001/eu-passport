package main

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
)

var cifre = regexp.MustCompile(`\d+`)

// chiaveRiga rende confrontabili le descrizioni che cambiano solo per numeri, date o spazi.
func chiaveRiga(s string) string {
	return cifre.ReplaceAllString(strings.ToLower(strings.Join(strings.Fields(s), " ")), "#")
}

// associa salva natura del costo e codice IVA delle righe. "fornitore" vale per tutte le righe
// future di quel fornitore, "descrizione" solo per righe uguali, "una" solo per questa fattura.
func (a *App) associa(r *http.Request) error {
	var in struct {
		FatturaID int64 `json:"fattura_id"`
		Ricorda   string
		Righe     []struct {
			ID        int64
			Natura    string
			CodiceIVA string `json:"codice_iva"`
		}
	}
	if err := leggi(r, &in); err != nil {
		return err
	}
	if len(in.Righe) == 0 || (in.Ricorda != "fornitore" && in.Ricorda != "descrizione" && in.Ricorda != "una") {
		return errUtente{errors.New("associazione non valida")}
	}
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var cliente int64
	var fornitore, nome string
	if err := tx.QueryRow("SELECT cliente_id,controparte_codice,controparte FROM fatture WHERE id=? AND verso='ricevuta'", in.FatturaID).Scan(&cliente, &fornitore, &nome); err != nil {
		return errUtente{errors.New("questa fattura non esiste più")}
	}
	if fornitore == "" && in.Ricorda != "una" {
		return errUtente{errors.New("questo fornitore non ha partita IVA o codice fiscale: scegli “solo per questa fattura”")}
	}
	for _, x := range in.Righe {
		if x.Natura == "" {
			return errUtente{errors.New("scegli la natura del costo per ogni riga")}
		}
		if in.Ricorda == "fornitore" && (x.Natura != in.Righe[0].Natura || x.CodiceIVA != in.Righe[0].CodiceIVA) {
			return errUtente{errors.New("le righe hanno scelte diverse: ricordale per descrizione")}
		}
		var chiave string
		if err := tx.QueryRow("SELECT chiave FROM righe WHERE id=? AND fattura_id=?", x.ID, in.FatturaID).Scan(&chiave); err != nil {
			return errUtente{errors.New("riga della fattura non trovata")}
		}
		natura, codice := x.Natura, x.CodiceIVA
		if in.Ricorda != "una" {
			natura, codice = "", ""
			desc := chiave
			if in.Ricorda == "fornitore" {
				desc = ""
				if _, err := tx.Exec("DELETE FROM mappature WHERE cliente_id=? AND fornitore=? AND descrizione=?", cliente, fornitore, chiave); err != nil {
					return err
				}
			}
			if _, err := tx.Exec(`INSERT INTO mappature(cliente_id,fornitore,nome,descrizione,natura,codice_iva) VALUES(?,?,?,?,?,?)
				ON CONFLICT(cliente_id,fornitore,descrizione) DO UPDATE SET natura=excluded.natura,codice_iva=excluded.codice_iva,nome=excluded.nome`,
				cliente, fornitore, nome, desc, x.Natura, x.CodiceIVA); err != nil {
				return err
			}
		}
		if _, err := tx.Exec("UPDATE righe SET natura=?,codice_iva=? WHERE id=?", natura, codice, x.ID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// pagamento registra insieme i movimenti in cui è divisa una fattura.
func (a *App) pagamento(r *http.Request) error {
	var in []map[string]any
	if err := leggi(r, &in); err != nil {
		return err
	}
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, x := range in {
		nomi, vals, err := valori("movimenti", x, true)
		if err != nil {
			return errUtente{err}
		}
		if _, err := tx.Exec("INSERT INTO movimenti("+strings.Join(nomi, ",")+") VALUES("+strings.TrimSuffix(strings.Repeat("?,", len(nomi)), ",")+")", vals...); err != nil {
			return spiega(err)
		}
	}
	return tx.Commit()
}
