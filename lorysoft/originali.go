package main

import (
	"archive/zip"
	"bytes"
	"compress/gzip"
	"database/sql"
	"encoding/base64"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

func comprimi(b []byte) ([]byte, error) {
	var o bytes.Buffer
	z := gzip.NewWriter(&o)
	if _, err := z.Write(b); err != nil {
		return nil, err
	}
	err := z.Close()
	return o.Bytes(), err
}

func espandi(b []byte) ([]byte, error) {
	z, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	return io.ReadAll(z)
}

// contenutoFattura riconosce il file dal contenuto e non dal nome: capitano p7m salvati come .xml e viceversa.
func contenutoFattura(dati []byte) ([]byte, error) {
	if inizio := bytes.TrimLeft(dati, "\xef\xbb\xbf \t\r\n"); bytes.HasPrefix(inizio, []byte("<")) {
		return dati, nil
	}
	if len(dati) > 1 && (dati[0] == 0xff && dati[1] == 0xfe || dati[0] == 0xfe && dati[1] == 0xff) {
		return dati, nil
	}
	if len(bytes.TrimSpace(dati)) == 0 {
		return nil, errors.New("il file è vuoto")
	}
	return contenutoP7M(dati)
}

// pulisciXML porta il testo in UTF-8 e toglie i caratteri che XML vieta: alcuni gestionali li scrivono lo stesso.
func pulisciXML(b []byte) []byte {
	if len(b) > 1 && (b[0] == 0xff && b[1] == 0xfe || b[0] == 0xfe && b[1] == 0xff) {
		grande := b[0] == 0xfe
		u := make([]uint16, 0, len(b)/2)
		for i := 2; i+1 < len(b); i += 2 {
			if grande {
				u = append(u, uint16(b[i])<<8|uint16(b[i+1]))
			} else {
				u = append(u, uint16(b[i+1])<<8|uint16(b[i]))
			}
		}
		b = []byte(string(utf16.Decode(u)))
	}
	b = bytes.TrimLeft(bytes.TrimPrefix(b, []byte("\xef\xbb\xbf")), " \t\r\n")
	// Un file che si dichiara UTF-8 ma non lo è, è quasi sempre scritto con la codifica di Windows.
	if !utf8.Valid(b) {
		b = []byte(daWindows(b))
	}
	return bytes.Map(func(r rune) rune {
		if r < 0x20 && r != '\t' && r != '\n' && r != '\r' || r == 0xfffe || r == 0xffff {
			return -1
		}
		return r
	}, b)
}

var alto1252 = []rune("€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ")

func daWindows(b []byte) string {
	o := make([]rune, len(b))
	for i, c := range b {
		if o[i] = rune(c); c >= 0x80 && c < 0xa0 {
			o[i] = alto1252[c-0x80]
		}
	}
	return string(o)
}

// originale restituisce il file della fattura così come era stato importato.
func (a *App) originale(id string) (nome string, dati []byte, err error) {
	var b []byte
	if err = a.db.QueryRow("SELECT nome,dati FROM originali WHERE fattura_id=?", id).Scan(&nome, &b); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			return "", nil, err
		}
		return "", nil, errUtente{errors.New("il file originale di questa fattura non è disponibile")}
	}
	dati, err = espandi(b)
	return
}

type allegato struct {
	Nome    string `xml:"NomeAttachment" json:"nome"`
	Formato string `xml:"FormatoAttachment" json:"-"`
	Dati    string `xml:"Attachment" json:"-"`
}

func (a *App) allegati(id string) ([]allegato, error) {
	_, dati, err := a.originale(id)
	if errors.As(err, &errUtente{}) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if dati, err = contenutoFattura(dati); err != nil {
		return nil, err
	}
	var x struct {
		Corpi []struct {
			Allegati []allegato `xml:"Allegati"`
		} `xml:"FatturaElettronicaBody"`
	}
	dec := xml.NewDecoder(bytes.NewReader(pulisciXML(dati)))
	dec.CharsetReader = giaUTF8
	if err := dec.Decode(&x); err != nil {
		return nil, err
	}
	out := []allegato{}
	for _, c := range x.Corpi {
		for _, e := range c.Allegati {
			e.Nome = filepath.Base(strings.ReplaceAll(strings.TrimSpace(e.Nome), `\`, "/"))
			if f := strings.ToLower(strings.TrimSpace(e.Formato)); filepath.Ext(e.Nome) == "" && f != "" && len(f) < 6 {
				e.Nome += "." + f
			}
			out = append(out, e)
		}
	}
	return out, nil
}

func (a *App) scaricaAllegato(w http.ResponseWriter, r *http.Request) {
	v, err := a.allegati(r.PathValue("id"))
	n, e := strconv.Atoi(r.PathValue("n"))
	if err != nil || e != nil || n < 0 || n >= len(v) {
		http.NotFound(w, r)
		return
	}
	b, err := base64.StdEncoding.DecodeString(strings.Join(strings.Fields(v[n].Dati), ""))
	if err != nil {
		http.Error(w, "Allegato danneggiato", http.StatusUnprocessableEntity)
		return
	}
	// Si apre nel browser solo un vero PDF: gli allegati arrivano da terzi.
	modo, tipo := "attachment", "application/octet-stream"
	if bytes.HasPrefix(b, []byte("%PDF-")) {
		modo, tipo = "inline", "application/pdf"
	}
	w.Header().Set("Content-Type", tipo)
	w.Header().Set("Content-Disposition", mime.FormatMediaType(modo, map[string]string{"filename": v[n].Nome}))
	w.Write(b)
}

func (a *App) scaricaOriginale(w http.ResponseWriter, r *http.Request) {
	nome, dati, err := a.originale(r.PathValue("id"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": nome}))
	w.Write(dati)
}

// aggiungiOriginali mette nello ZIP i file delle fatture di un cliente (anno vuoto = tutti).
func (a *App) aggiungiOriginali(z *zip.Writer, cliente, anno string) (int, error) {
	v, err := a.righe(`SELECT f.id,f.verso,f.protocollo,f.registrata FROM fatture f JOIN originali o ON o.fattura_id=f.id
		WHERE f.cliente_id=? AND f.annullata=0 AND (?='' OR substr(f.registrata,1,4)=?) ORDER BY f.verso,f.registrata,f.protocollo`, cliente, anno, anno)
	if err != nil {
		return 0, err
	}
	for _, f := range v {
		nome, dati, err := a.originale(fmt.Sprint(f["id"]))
		if err != nil {
			return 0, err
		}
		registro := map[any]string{"emessa": "vendite", "ricevuta": "acquisti"}[f["verso"]]
		w, err := z.Create(fmt.Sprintf("fatture/%s-%s/%05d-%s", registro, f["registrata"].(string)[:4], f["protocollo"], nome))
		if err == nil {
			_, err = w.Write(dati)
		}
		if err != nil {
			return 0, err
		}
	}
	return len(v), nil
}

func (a *App) scaricaOriginali(w http.ResponseWriter, r *http.Request) {
	tmp, err := os.CreateTemp("", "fatture-*.zip")
	if err != nil {
		scrivi(w, nil, err)
		return
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	z := zip.NewWriter(tmp)
	if _, err = a.aggiungiOriginali(z, r.PathValue("id"), r.FormValue("anno")); err == nil {
		err = z.Close()
	}
	if err != nil {
		scrivi(w, nil, err)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="fatture-xml.zip"`)
	http.ServeFile(w, r, tmp.Name())
}

func giaUTF8(_ string, r io.Reader) (io.Reader, error) { return r, nil }
