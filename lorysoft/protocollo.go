package main

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
)

// Ogni serie di protocolli è data da cliente, registro (emessa = vendite, ricevuta = acquisti)
// e anno di registrazione. I numeri sono progressivi e senza buchi.
const serie = "cliente_id=? AND verso=? AND substr(registrata,1,4)=? AND protocollo IS NOT NULL"

// manuale dice se il numero di protocollo lo decide chi tiene la contabilità: vale la scelta del cliente, altrimenti quella generale.
const manuale = `coalesce((SELECT valore FROM parametri WHERE cliente_id=f.cliente_id AND anno='0000' AND chiave='protocollo_manuale'),
	(SELECT valore FROM impostazioni WHERE chiave='protocollo_manuale'),'0')='1'`

func (a *App) protocolloManuale(cliente any) (si bool, err error) {
	err = a.db.QueryRow("SELECT "+manuale+" FROM (SELECT ? AS cliente_id) f", cliente).Scan(&si)
	return
}

// protocolla numera le fatture appena importate, in ordine di data della fattura.
func (a *App) protocolla() error {
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	r, err := tx.Query("SELECT id,cliente_id,verso,substr(registrata,1,4) FROM fatture f WHERE protocollo IS NULL AND NOT (" + manuale + ") ORDER BY registrata,data,id")
	if err != nil {
		return err
	}
	type riga struct {
		id, cliente int64
		verso, anno string
	}
	var v []riga
	for r.Next() {
		var x riga
		if err := r.Scan(&x.id, &x.cliente, &x.verso, &x.anno); err != nil {
			r.Close()
			return err
		}
		v = append(v, x)
	}
	r.Close()
	if err := r.Err(); err != nil {
		return err
	}
	for _, x := range v {
		if _, err := tx.Exec(`UPDATE fatture SET protocollo=(SELECT coalesce(
			(SELECT max(protocollo)+1 FROM fatture WHERE `+serie+`),
			(SELECT iniziale FROM protocolli WHERE cliente_id=? AND verso=? AND anno=?), 1)) WHERE id=?`,
			x.cliente, x.verso, x.anno, x.cliente, x.verso, x.anno, x.id); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// numerazione imposta il primo protocollo di una serie e, se serve, rinumera quelli già assegnati.
func (a *App) numerazione(r *http.Request) error {
	var in struct {
		ClienteID int64 `json:"cliente_id"`
		Verso     string
		Anno      string
		Iniziale  int64
	}
	if err := leggi(r, &in); err != nil {
		return err
	}
	if (in.Verso != "emessa" && in.Verso != "ricevuta") || len(in.Anno) != 4 || in.Iniziale < 1 || in.Iniziale > 1e9 {
		return errUtente{errors.New("il primo numero deve essere un intero maggiore di zero")}
	}
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("INSERT INTO protocolli VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET iniziale=excluded.iniziale", in.ClienteID, in.Verso, in.Anno, in.Iniziale); err != nil {
		return spiega(err)
	}
	var primo int64
	if err := tx.QueryRow("SELECT coalesce(min(protocollo),0) FROM fatture WHERE "+serie, in.ClienteID, in.Verso, in.Anno).Scan(&primo); err != nil {
		return err
	}
	if primo > 0 {
		if _, err := tx.Exec("UPDATE fatture SET protocollo=protocollo+? WHERE "+serie, in.Iniziale-primo, in.ClienteID, in.Verso, in.Anno); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// assegnaProtocolli applica i numeri e le date di registrazione scelti a mano per un registro e un anno.
// Zero vuol dire senza numero: con la numerazione automatica lo assegna il programma.
func (a *App) assegnaProtocolli(r *http.Request) error {
	var in struct {
		ClienteID int64 `json:"cliente_id"`
		Verso     string
		Anno      string
		Manuale   *bool
		Numeri    []struct {
			ID         int64
			Protocollo int64
			Registrata string
		}
	}
	if err := leggi(r, &in); err != nil {
		return err
	}
	if (in.Verso != "emessa" && in.Verso != "ricevuta") || len(in.Anno) != 4 {
		return errUtente{errors.New("registro non valido")}
	}
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if in.Manuale != nil {
		v := "0"
		if *in.Manuale {
			v = "1"
		}
		if _, err := tx.Exec("INSERT INTO parametri(cliente_id,anno,chiave,valore) VALUES(?,'0000','protocollo_manuale',?) ON CONFLICT(cliente_id,anno,chiave) DO UPDATE SET valore=excluded.valore", in.ClienteID, v); err != nil {
			return spiega(err)
		}
	}
	for _, x := range in.Numeri {
		if x.Protocollo < 0 || x.Protocollo > 1e9 {
			return errUtente{errors.New("il protocollo deve essere un numero intero maggiore di zero")}
		}
		var numero, data string
		if err := tx.QueryRow("SELECT numero,data FROM fatture WHERE id=? AND cliente_id=? AND verso=? AND substr(registrata,1,4)=?", x.ID, in.ClienteID, in.Verso, in.Anno).Scan(&numero, &data); err != nil {
			return errUtente{errors.New("una fattura è cambiata nel frattempo: riapri la finestra")}
		}
		if !dataValida(x.Registrata) || x.Registrata[:4] != in.Anno {
			return errUtente{fmt.Errorf("fattura %s: la data di registrazione deve essere del %s", numero, in.Anno)}
		}
		if x.Registrata < data {
			return errUtente{fmt.Errorf("fattura %s: la registrazione non può venire prima della data della fattura", numero)}
		}
		if _, err := tx.Exec("UPDATE fatture SET protocollo=nullif(?,0),registrata=? WHERE id=?", x.Protocollo, x.Registrata, x.ID); err != nil {
			return err
		}
	}
	var n int64
	var chi string
	err = tx.QueryRow("SELECT protocollo,group_concat(numero||' '||controparte,', ') FROM fatture WHERE "+serie+" GROUP BY protocollo HAVING count(*)>1 ORDER BY protocollo LIMIT 1", in.ClienteID, in.Verso, in.Anno).Scan(&n, &chi)
	if err == nil {
		return errUtente{fmt.Errorf("il protocollo %d è usato da più fatture: %s", n, chi)}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return a.protocolla()
}

// togliFattura elimina la fattura se è l'ultima della serie; altrimenti la annulla,
// conservando il numero di protocollo, perché la sequenza non abbia buchi.
func (a *App) togliFattura(id string) (string, error) {
	tx, err := a.db.Begin()
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	var ultima bool
	if err := tx.QueryRow(`SELECT NOT EXISTS(SELECT 1 FROM fatture g WHERE g.cliente_id=f.cliente_id AND g.verso=f.verso
		AND substr(g.registrata,1,4)=substr(f.registrata,1,4) AND g.protocollo>f.protocollo) FROM fatture f WHERE id=?`, id).Scan(&ultima); err != nil {
		return "", errUtente{errors.New("questa fattura non esiste più")}
	}
	if ultima {
		if _, err := tx.Exec("DELETE FROM fatture WHERE id=?", id); err != nil {
			return "", err
		}
		return "eliminata", tx.Commit()
	}
	if _, err := tx.Exec("UPDATE movimenti SET fattura_id=NULL WHERE fattura_id=?", id); err != nil {
		return "", err
	}
	// La chiave cambia per permettere di importare di nuovo lo stesso file.
	if _, err := tx.Exec("UPDATE fatture SET annullata=1,imponibile=0,iva=0,totale=0,ritenuta=0,chiave=chiave||'|annullata|'||id WHERE id=? AND annullata=0", id); err != nil {
		return "", err
	}
	for _, t := range []string{"aliquote", "originali"} {
		if _, err := tx.Exec("DELETE FROM "+t+" WHERE fattura_id=?", id); err != nil {
			return "", err
		}
	}
	return "annullata", tx.Commit()
}

// controllaRegistrazione impedisce date che romperebbero l'ordine cronologico del registro.
func (a *App) controllaRegistrazione(cliente any, verso, data string, docs []Documento) error {
	manuale, err := a.protocolloManuale(cliente)
	if err != nil {
		return err
	}
	var ultima string
	if err := a.db.QueryRow("SELECT coalesce(max(registrata),'') FROM fatture WHERE cliente_id=? AND verso=? AND substr(registrata,1,4)=?", cliente, verso, data[:4]).Scan(&ultima); err != nil {
		return err
	}
	if ultima > data && !manuale {
		return errUtente{fmt.Errorf("ci sono già fatture registrate dopo questa data (ultima: %s/%s/%s)", ultima[8:], ultima[5:7], ultima[:4])}
	}
	for _, d := range docs {
		if d.Data > data {
			return errUtente{errors.New("la data della fattura è successiva alla data di registrazione")}
		}
	}
	return nil
}
