package main

import (
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
)

var (
	idRicorrente = regexp.MustCompile(`^[a-z0-9]{1,24}$`)
	meseValido   = regexp.MustCompile(`^(0[1-9]|1[0-2])$`)
	annoValido   = regexp.MustCompile(`^[12]\d{3}$`)
)

// ricorrenti registra le spese ricorrenti confermate. Il movimento e il segno del mese entrano insieme:
// se il mese è già segnato, per esempio da un'altra finestra, non entra niente.
func (a *App) ricorrenti(r *http.Request) (any, error) {
	var in struct {
		ClienteID int64 `json:"cliente_id"`
		Elimina   string
		Annulla   bool
		Voci      []struct {
			Ric, Anno, Mese string
			Movimento       map[string]any
			ID              int64
		}
	}
	if err := leggi(r, &in); err != nil {
		return nil, err
	}
	tx, err := a.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if in.Elimina != "" {
		if !idRicorrente.MatchString(in.Elimina) {
			return nil, errUtente{errors.New("spesa ricorrente non valida")}
		}
		if _, err := tx.Exec("DELETE FROM parametri WHERE cliente_id=? AND (chiave=? OR substr(chiave,1,?)=?)", in.ClienteID, "ric-"+in.Elimina, len(in.Elimina)+5, "ric-"+in.Elimina+"-"); err != nil {
			return nil, err
		}
		return true, tx.Commit()
	}
	if len(in.Voci) == 0 {
		return nil, errUtente{errors.New("nessuna spesa da registrare")}
	}
	ids := []int64{}
	for _, v := range in.Voci {
		if !idRicorrente.MatchString(v.Ric) || !annoValido.MatchString(v.Anno) || !meseValido.MatchString(v.Mese) {
			return nil, errUtente{errors.New("spesa ricorrente non valida")}
		}
		chiave := "ric-" + v.Ric + "-" + v.Mese
		if in.Annulla {
			res, err := tx.Exec("DELETE FROM parametri WHERE cliente_id=? AND anno=? AND chiave=?", in.ClienteID, v.Anno, chiave)
			if err != nil {
				return nil, err
			}
			if n, _ := res.RowsAffected(); n == 0 {
				return nil, errUtente{errors.New("questa registrazione è già stata annullata")}
			}
			if _, err := tx.Exec("DELETE FROM movimenti WHERE id=? AND cliente_id=? AND fattura_id IS NULL", v.ID, in.ClienteID); err != nil {
				return nil, err
			}
			continue
		}
		if v.Movimento == nil {
			return nil, errUtente{errors.New("spesa ricorrente non valida")}
		}
		v.Movimento["cliente_id"] = float64(in.ClienteID)
		nomi, vals, err := valori("movimenti", v.Movimento, true)
		if err != nil {
			return nil, errUtente{err}
		}
		// Un segno il cui movimento è stato eliminato non vale più.
		if _, err := tx.Exec(`DELETE FROM parametri WHERE cliente_id=? AND anno=? AND chiave=? AND instr(valore,'|')>0
			AND CAST(substr(valore,instr(valore,'|')+1) AS INTEGER) NOT IN (SELECT id FROM movimenti WHERE cliente_id=?)`, in.ClienteID, v.Anno, chiave, in.ClienteID); err != nil {
			return nil, err
		}
		res, err := tx.Exec("INSERT INTO movimenti("+strings.Join(nomi, ",")+") VALUES("+strings.TrimSuffix(strings.Repeat("?,", len(nomi)), ",")+")", vals...)
		if err != nil {
			return nil, spiega(err)
		}
		id, err := res.LastInsertId()
		if err != nil {
			return nil, err
		}
		data, _ := v.Movimento["data"].(string)
		if _, err := tx.Exec("INSERT INTO parametri(cliente_id,anno,chiave,valore) VALUES(?,?,?,?)", in.ClienteID, v.Anno, chiave, fmt.Sprintf("%s|%d", data, id)); err != nil {
			if strings.Contains(err.Error(), "UNIQUE") {
				return nil, errUtente{errors.New("questa spesa è già stata registrata o saltata: ricarica la pagina")}
			}
			return nil, spiega(err)
		}
		ids = append(ids, id)
	}
	return ids, tx.Commit()
}
