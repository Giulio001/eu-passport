package main

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type fatturaScritta struct {
	ID          int64  `json:"id"`
	ClienteID   int64  `json:"cliente_id"`
	Verso       string `json:"verso"`
	Tipo        string `json:"tipo"`
	Numero      string `json:"numero"`
	Data        string `json:"data"`
	Registrata  string `json:"registrata"`
	Controparte string `json:"controparte"`
	Codice      string `json:"controparte_codice"`
	Regime      string `json:"regime_fornitore"`
	Scadenza    string `json:"scadenza"`
	Modalita    string `json:"modalita"`
	Ritenuta    int64  `json:"ritenuta"`
	Totale      int64  `json:"totale"`
	Righe       []struct {
		ID          int64   `json:"id"`
		Descrizione string  `json:"descrizione"`
		Importo     int64   `json:"importo"`
		Aliquota    float64 `json:"aliquota"`
		NaturaIVA   string  `json:"natura_iva"`
	} `json:"righe"`
	Aliquote []struct {
		Aliquota    float64 `json:"aliquota"`
		NaturaIVA   string  `json:"natura_iva"`
		Esigibilita string  `json:"esigibilita"`
		Imponibile  int64   `json:"imponibile"`
		Imposta     int64   `json:"imposta"`
	} `json:"aliquote"`
}

func (f *fatturaScritta) controlla() error {
	for _, s := range []*string{&f.Numero, &f.Controparte, &f.Tipo} {
		*s = strings.TrimSpace(*s)
	}
	f.Codice = norm(f.Codice)
	switch {
	case f.Verso != "emessa" && f.Verso != "ricevuta", !strings.HasPrefix(f.Tipo, "TD"):
		return errors.New("tipo di fattura non valido")
	case f.Numero == "" || f.Controparte == "":
		return errors.New("indica numero della fattura e nome del fornitore o cliente")
	case !dataValida(f.Data) || !dataValida(f.Registrata) || f.Scadenza != "" && !dataValida(f.Scadenza):
		return errors.New("controlla le date")
	case f.Data > f.Registrata:
		return errors.New("la data della fattura è successiva alla data di registrazione")
	case len(f.Righe) == 0 || len(f.Aliquote) == 0:
		return errors.New("serve almeno una riga con importo")
	}
	const max = int64(1e13)
	limite := func(n int64) bool { return n > -max && n < max }
	aliquota := func(q float64) bool { return q >= 0 && q <= 100 }
	ok := limite(f.Totale) && limite(f.Ritenuta)
	segno := int64(1)
	if f.Tipo == "TD04" || f.Tipo == "TD08" { // a video le note di credito sono in positivo
		segno = -1
	}
	f.Totale, f.Ritenuta = segno*f.Totale, segno*f.Ritenuta
	for i := range f.Righe {
		r := &f.Righe[i]
		r.Descrizione = strings.Join(strings.Fields(r.Descrizione), " ")
		if r.Descrizione == "" {
			return errors.New("scrivi la descrizione di ogni riga")
		}
		ok = ok && limite(r.Importo) && aliquota(r.Aliquota)
		r.Importo *= segno
	}
	for i := range f.Aliquote {
		q := &f.Aliquote[i]
		ok = ok && limite(q.Imponibile) && limite(q.Imposta) && aliquota(q.Aliquota)
		q.Imponibile, q.Imposta = segno*q.Imponibile, segno*q.Imposta
	}
	if !ok {
		return errors.New("un importo o un'aliquota non è valido")
	}
	return nil
}

func chiaveFattura(verso, cedente, tipo, numero, data string) string {
	return strings.Join([]string{verso, cedente, tipo, numero, data}, "|")
}

// scriviFattura corregge una fattura (id > 0) o ne registra una a mano.
// La chiave di quelle importate non cambia: così il file originale resta riconosciuto come già presente.
func (a *App) scriviFattura(r *http.Request) (any, error) {
	var f fatturaScritta
	if err := leggi(r, &f); err != nil {
		return nil, err
	}
	if err := f.controlla(); err != nil {
		return nil, errUtente{err}
	}
	if f.ID == 0 {
		if err := a.controllaRegistrazione(f.ClienteID, f.Verso, f.Registrata, nil); err != nil {
			return nil, err
		}
	}
	tx, err := a.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	importata := false
	if f.ID > 0 {
		var annullata bool
		var registrata string
		var protocollo sql.NullInt64
		var libera bool
		if err := tx.QueryRow("SELECT cliente_id,verso,annullata,registrata,protocollo,EXISTS(SELECT 1 FROM originali WHERE fattura_id=f.id),"+manuale+" FROM fatture f WHERE id=?", f.ID).
			Scan(&f.ClienteID, &f.Verso, &annullata, &registrata, &protocollo, &importata, &libera); err != nil {
			return nil, errUtente{errors.New("questa fattura non esiste più")}
		}
		if annullata {
			return nil, errUtente{errors.New("una fattura annullata non si può correggere")}
		}
		if f.Registrata != registrata {
			if err := spostabile(tx, &f, registrata[:4], protocollo.Int64, libera); err != nil {
				return nil, err
			}
		}
	}
	cedente := f.Codice
	if f.Verso == "emessa" {
		if err := tx.QueryRow("SELECT CASE WHEN piva<>'' THEN piva ELSE cf END FROM clienti WHERE id=?", f.ClienteID).Scan(&cedente); err != nil {
			return nil, errUtente{errors.New("il cliente non esiste più")}
		}
	}
	chiave := chiaveFattura(f.Verso, cedente, f.Tipo, f.Numero, f.Data)
	if f.ID == 0 {
		res, err := tx.Exec("INSERT INTO fatture(cliente_id,chiave,verso,tipo,numero,data,controparte,imponibile,iva,totale,registrata) VALUES(?,?,?,?,?,?,?,0,0,0,?)",
			f.ClienteID, chiave, f.Verso, f.Tipo, f.Numero, f.Data, f.Controparte, f.Registrata)
		if err != nil {
			return nil, spiega(err)
		}
		if f.ID, err = res.LastInsertId(); err != nil {
			return nil, err
		}
	} else if !importata {
		if _, err := tx.Exec("UPDATE fatture SET chiave=? WHERE id=?", chiave, f.ID); err != nil {
			return nil, spiega(err)
		}
	}
	if err := scriviDati(tx, &f, time.Now().Format("2006-01-02")); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return f.ID, a.protocolla()
}

// spostabile controlla che la nuova data di registrazione resti tra quelle dei protocolli vicini.
func spostabile(tx *sql.Tx, f *fatturaScritta, anno string, protocollo int64, libera bool) error {
	if f.Registrata[:4] != anno {
		return errUtente{errors.New("la registrazione non può passare a un altro anno: elimina la fattura e registrala di nuovo")}
	}
	// Con la numerazione manuale l'ordine lo decide chi tiene la contabilità.
	if libera {
		return nil
	}
	var prima, dopo string
	if err := tx.QueryRow("SELECT coalesce(max(CASE WHEN protocollo<? THEN registrata END),''),coalesce(min(CASE WHEN protocollo>? THEN registrata END),'9999') FROM fatture WHERE "+serie,
		protocollo, protocollo, f.ClienteID, f.Verso, anno).Scan(&prima, &dopo); err != nil {
		return err
	}
	if f.Registrata < prima || f.Registrata > dopo {
		return errUtente{errors.New("con questa data i protocolli non sarebbero più in ordine: scegli una data tra quelle delle registrazioni vicine, oppure cambia l'ordine da “Protocolli”")}
	}
	return nil
}

func scriviDati(tx *sql.Tx, f *fatturaScritta, corretta string) error {
	var imponibile, iva int64
	for _, q := range f.Aliquote {
		imponibile, iva = imponibile+q.Imponibile, iva+q.Imposta
	}
	if _, err := tx.Exec(`UPDATE fatture SET tipo=?,numero=?,data=?,registrata=?,controparte=?,controparte_codice=?,regime_fornitore=?,scadenza=?,modalita=?,ritenuta=?,
		imponibile=?,iva=?,totale=?,corretta=? WHERE id=?`, f.Tipo, f.Numero, f.Data, f.Registrata, f.Controparte, f.Codice, f.Regime, f.Scadenza, f.Modalita, f.Ritenuta,
		imponibile, iva, f.Totale, corretta, f.ID); err != nil {
		return spiega(err)
	}
	if _, err := tx.Exec("DELETE FROM aliquote WHERE fattura_id=?", f.ID); err != nil {
		return err
	}
	for _, q := range f.Aliquote {
		if _, err := tx.Exec("INSERT INTO aliquote(fattura_id,aliquota,natura_iva,imponibile,imposta,esigibilita) VALUES(?,?,?,?,?,?)", f.ID, q.Aliquota, q.NaturaIVA, q.Imponibile, q.Imposta, q.Esigibilita); err != nil {
			return err
		}
	}
	// Le righe che restano conservano la natura del costo già scelta.
	tenute := []any{f.ID}
	for i := range f.Righe {
		r := &f.Righe[i]
		if r.ID > 0 {
			res, err := tx.Exec("UPDATE righe SET chiave=?,descrizione=?,importo=?,aliquota=?,natura_iva=? WHERE id=? AND fattura_id=?", chiaveRiga(r.Descrizione), r.Descrizione, r.Importo, r.Aliquota, r.NaturaIVA, r.ID, f.ID)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n == 0 {
				return errUtente{errors.New("riga della fattura non trovata")}
			}
		} else {
			res, err := tx.Exec("INSERT INTO righe(fattura_id,chiave,descrizione,importo,aliquota,natura_iva) VALUES(?,?,?,?,?,?)", f.ID, chiaveRiga(r.Descrizione), r.Descrizione, r.Importo, r.Aliquota, r.NaturaIVA)
			if err != nil {
				return err
			}
			if r.ID, err = res.LastInsertId(); err != nil {
				return err
			}
		}
		tenute = append(tenute, r.ID)
	}
	_, err := tx.Exec("DELETE FROM righe WHERE fattura_id=? AND id NOT IN ("+strings.TrimSuffix(strings.Repeat("?,", len(f.Righe)), ",")+")", tenute...)
	return err
}

// tornaOriginale annulla le correzioni rileggendo il file importato. La data di registrazione non cambia.
func (a *App) tornaOriginale(id string) error {
	_, dati, err := a.originale(id)
	if err != nil {
		return err
	}
	if dati, err = contenutoFattura(dati); err != nil {
		return err
	}
	x, err := leggiFattura(dati)
	if err != nil {
		return err
	}
	f := fatturaScritta{}
	var chiave string
	if err := a.db.QueryRow("SELECT id,chiave,verso,registrata FROM fatture WHERE id=? AND annullata=0", id).Scan(&f.ID, &chiave, &f.Verso, &f.Registrata); err != nil {
		return errUtente{errors.New("questa fattura non esiste più")}
	}
	contro := x.Cedente
	if f.Verso == "emessa" {
		contro = x.Cessionario
	}
	for _, d := range x.Documenti {
		if chiaveFattura(f.Verso, x.Cedente.Codice(), d.Tipo, d.Numero, d.Data) != chiave {
			continue
		}
		f.Tipo, f.Numero, f.Data, f.Scadenza, f.Modalita, f.Ritenuta, f.Totale = d.Tipo, d.Numero, d.Data, d.Scadenza, d.Modalita, d.Ritenuta, d.Totale
		f.Controparte, f.Codice, f.Regime = contro.Etichetta(), contro.Codice(), contro.Regime
		tx, err := a.db.Begin()
		if err != nil {
			return err
		}
		defer tx.Rollback()
		if err := scriviDati(tx, &f, ""); err != nil { // toglie le voci corrette a mano
			return err
		}
		if err := inserisciVoci(tx, f.ID, d); err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE fatture SET imponibile=?,iva=? WHERE id=?", d.Imponibile, d.IVA, f.ID); err != nil {
			return err
		}
		return tx.Commit()
	}
	return fmt.Errorf("fattura %s: documento non trovato nel file originale", id)
}

// inserisciVoci salva riepilogo IVA e righe di una fattura appena letta.
func inserisciVoci(tx *sql.Tx, id int64, d Documento) error {
	for _, q := range d.Aliquote {
		if _, err := tx.Exec("INSERT INTO aliquote(fattura_id,aliquota,natura_iva,imponibile,imposta,esigibilita) VALUES(?,?,?,?,?,?)", id, q.Aliquota, q.NaturaIVA, q.Imponibile, q.Imposta, q.Esigibilita); err != nil {
			return err
		}
	}
	for _, r := range d.Righe {
		if _, err := tx.Exec("INSERT INTO righe(fattura_id,chiave,descrizione,importo,aliquota,natura_iva) VALUES(?,?,?,?,?,?)", id, chiaveRiga(r.Descrizione), r.Descrizione, r.Importo, r.Aliquota, r.NaturaIVA); err != nil {
			return err
		}
	}
	return nil
}
