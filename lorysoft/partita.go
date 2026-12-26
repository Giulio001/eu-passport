package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

// quadra controlla una scrittura: [["conto", centesimi], ...] con almeno due righe e somma zero.
func quadra(righe json.RawMessage) error {
	var v [][2]any
	if json.Unmarshal(righe, &v) != nil || len(v) < 2 {
		return errors.New("servono almeno due righe, una in dare e una in avere")
	}
	somma := int64(0)
	for _, r := range v {
		k, ok := r[0].(string)
		n, ok2 := r[1].(float64)
		if !ok || !ok2 || strings.TrimSpace(k) == "" || n == 0 || n != float64(int64(n)) || n > 1e13 || n < -1e13 {
			return errors.New("ogni riga deve avere un conto e un importo")
		}
		somma += int64(n)
	}
	if somma != 0 {
		return errors.New("dare e avere non sono uguali")
	}
	return nil
}

func (a *App) chiuso(cliente int64, anno string) (bool, error) {
	var n int
	err := a.db.QueryRow("SELECT count(*) FROM chiusure WHERE cliente_id=? AND anno>=?", cliente, anno).Scan(&n)
	return n > 0, err
}

func (a *App) scrittura(r *http.Request) (any, error) {
	var in struct {
		ID          int64           `json:"id"`
		ClienteID   int64           `json:"cliente_id"`
		Data        string          `json:"data"`
		Descrizione string          `json:"descrizione"`
		Tipo        string          `json:"tipo"`
		Storno      bool            `json:"storno"`
		Righe       json.RawMessage `json:"righe"`
	}
	if err := leggi(r, &in); err != nil {
		return nil, err
	}
	in.Descrizione = strings.TrimSpace(in.Descrizione)
	if !dataValida(in.Data) || in.Descrizione == "" || in.Tipo != "manuale" && in.Tipo != "apertura" {
		return nil, errUtente{errors.New("indica data e descrizione")}
	}
	if err := quadra(in.Righe); err != nil {
		return nil, errUtente{err}
	}
	if in.ID > 0 {
		if err := a.scritturaLibera(in.ID); err != nil {
			return nil, err
		}
	}
	if si, err := a.chiuso(in.ClienteID, in.Data[:4]); err != nil {
		return nil, err
	} else if si {
		return nil, errUtente{errors.New("l'esercizio " + in.Data[:4] + " è chiuso: riaprilo per modificarlo")}
	}
	if in.ID > 0 {
		_, err := a.db.Exec("UPDATE scritture SET data=?,descrizione=?,storno=?,righe=? WHERE id=?", in.Data, in.Descrizione, in.Storno, string(in.Righe), in.ID)
		return in.ID, err
	}
	res, err := a.db.Exec("INSERT INTO scritture(cliente_id,data,descrizione,tipo,storno,righe) VALUES(?,?,?,?,?,?)", in.ClienteID, in.Data, in.Descrizione, in.Tipo, in.Storno, string(in.Righe))
	if err != nil {
		return nil, spiega(err)
	}
	return res.LastInsertId()
}

// scritturaLibera verifica che una scrittura esista e non sia in un esercizio chiuso.
func (a *App) scritturaLibera(id any) error {
	var cliente int64
	var data string
	if err := a.db.QueryRow("SELECT cliente_id,data FROM scritture WHERE id=?", id).Scan(&cliente, &data); err != nil {
		return errUtente{errors.New("questa scrittura non esiste più")}
	}
	si, err := a.chiuso(cliente, data[:4])
	if err == nil && si {
		err = errUtente{errors.New("l'esercizio " + data[:4] + " è chiuso: riaprilo per modificarlo")}
	}
	return err
}

// chiusura conserva il giornale di un esercizio, così le modifiche successive ai dati non lo cambiano.
// Senza giornale l'esercizio viene riaperto; si riapre sempre dall'ultimo.
func (a *App) chiusura(r *http.Request) error {
	var in struct {
		ClienteID int64           `json:"cliente_id"`
		Anno      string          `json:"anno"`
		Giornale  json.RawMessage `json:"giornale"`
	}
	if err := leggi(r, &in); err != nil {
		return err
	}
	if len(in.Anno) != 4 {
		return errUtente{errors.New("anno non valido")}
	}
	if len(in.Giornale) == 0 {
		var ultimo string
		if err := a.db.QueryRow("SELECT coalesce(max(anno),'') FROM chiusure WHERE cliente_id=?", in.ClienteID).Scan(&ultimo); err != nil {
			return err
		}
		if ultimo != in.Anno {
			return errUtente{errors.New("riapri prima l'esercizio più recente")}
		}
		_, err := a.db.Exec("DELETE FROM chiusure WHERE cliente_id=? AND anno=?", in.ClienteID, in.Anno)
		return err
	}
	if si, err := a.chiuso(in.ClienteID, in.Anno); err != nil {
		return err
	} else if si {
		return errUtente{errors.New("questo esercizio è già chiuso")}
	}
	var v []struct {
		Data  string          `json:"data"`
		Righe json.RawMessage `json:"righe"`
	}
	if json.Unmarshal(in.Giornale, &v) != nil || len(v) == 0 {
		return errUtente{errors.New("non ci sono scritture da chiudere")}
	}
	for _, x := range v {
		if !strings.HasPrefix(x.Data, in.Anno+"-") {
			return errUtente{errors.New("il giornale contiene scritture di un altro anno")}
		}
		if err := quadra(x.Righe); err != nil {
			return errUtente{err}
		}
	}
	_, err := a.db.Exec("INSERT INTO chiusure(cliente_id,anno,giornale) VALUES(?,?,?)", in.ClienteID, in.Anno, string(in.Giornale))
	if err != nil {
		return spiega(err)
	}
	return nil
}

// contoLibero impedisce di eliminare un conto bancario o POS già usato: i suoi movimenti resterebbero senza conto.
func (a *App) contoLibero(id string) error {
	var usi, altri int
	var principale bool
	err := a.db.QueryRow(`SELECT principale,
		(SELECT count(*) FROM banche x WHERE x.cliente_id=b.cliente_id AND x.id<>b.id),
		(SELECT count(*) FROM movimenti m WHERE m.cliente_id=b.cliente_id AND (m.banca=b.id OR m.conto='p.b'||b.id))
		+(SELECT count(*) FROM sanitarie s WHERE s.cliente_id=b.cliente_id AND s.banca=b.id)
		+(SELECT count(*) FROM scritture s WHERE s.cliente_id=b.cliente_id AND instr(s.righe,'"p.b'||b.id||'"')>0)
		+(SELECT count(*) FROM chiusure s WHERE s.cliente_id=b.cliente_id AND instr(s.giornale,'"p.b'||b.id||'"')>0)
		FROM banche b WHERE id=?`, id).Scan(&principale, &altri, &usi)
	if err != nil {
		return errUtente{errors.New("questo conto non esiste più")}
	}
	if principale && altri > 0 {
		return errUtente{errors.New("è il conto principale: puoi cambiargli nome, oppure eliminare prima gli altri")}
	}
	if !principale && usi > 0 {
		return errUtente{errors.New("questo conto è già usato in qualche registrazione: puoi cambiargli nome, non eliminarlo")}
	}
	return nil
}
