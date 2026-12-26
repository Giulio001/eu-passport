package main

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
)

const maxRigheFoglio, maxColonneFoglio = 20000, 100

// leggiFoglio restituisce le righe del foglio più lungo di un file Excel .xlsx: testi e numeri.
func leggiFoglio(dati []byte) ([][]any, error) {
	if bytes.HasPrefix(dati, []byte{0xD0, 0xCF, 0x11, 0xE0}) {
		return nil, errors.New("questo è un vecchio file Excel (.xls): aprilo e salvalo come .xlsx o CSV")
	}
	z, err := zip.NewReader(bytes.NewReader(dati), int64(len(dati)))
	if err != nil {
		return nil, errors.New("file Excel non leggibile")
	}
	var testi []string
	fogli := []*zip.File{}
	for _, f := range z.File {
		switch n := strings.ToLower(f.Name); {
		case n == "xl/sharedstrings.xml":
			var s struct {
				SI []testoXlsx `xml:"si"`
			}
			if err := xmlXlsx(f, &s); err != nil {
				return nil, err
			}
			for _, x := range s.SI {
				testi = append(testi, x.testo())
			}
		case strings.HasPrefix(n, "xl/worksheets/") && strings.HasSuffix(n, ".xml"):
			fogli = append(fogli, f)
		}
	}
	var meglio [][]any
	for _, f := range fogli {
		var s struct {
			Righe []struct {
				Celle []struct {
					R  string    `xml:"r,attr"`
					T  string    `xml:"t,attr"`
					V  string    `xml:"v"`
					IS testoXlsx `xml:"is"`
				} `xml:"c"`
			} `xml:"sheetData>row"`
		}
		if err := xmlXlsx(f, &s); err != nil {
			return nil, err
		}
		if len(s.Righe) > maxRigheFoglio {
			return nil, errors.New("il foglio ha troppe righe (massimo 20.000)")
		}
		out := [][]any{}
		for _, r := range s.Righe {
			riga := []any{}
			for _, c := range r.Celle {
				k := len(riga)
				if x := colonnaXlsx(c.R); x >= 0 {
					k = x
				}
				if k >= maxColonneFoglio {
					continue
				}
				for len(riga) <= k {
					riga = append(riga, "")
				}
				switch c.T {
				case "s":
					if i, err := strconv.Atoi(strings.TrimSpace(c.V)); err == nil && i >= 0 && i < len(testi) {
						riga[k] = testi[i]
					}
				case "inlineStr":
					riga[k] = c.IS.testo()
				case "str", "d", "b", "e":
					riga[k] = c.V
				default:
					if n, err := strconv.ParseFloat(strings.TrimSpace(c.V), 64); err == nil && n > -1e15 && n < 1e15 {
						riga[k] = n
					}
				}
			}
			out = append(out, riga)
		}
		if len(out) > len(meglio) {
			meglio = out
		}
	}
	if len(meglio) == 0 {
		return nil, errors.New("nel file Excel non ci sono righe")
	}
	return meglio, nil
}

type testoXlsx struct {
	T string `xml:"t"`
	R []struct {
		T string `xml:"t"`
	} `xml:"r"`
}

func (t testoXlsx) testo() string {
	s := t.T
	for _, r := range t.R {
		s += r.T
	}
	return s
}

func xmlXlsx(f *zip.File, v any) error {
	r, err := f.Open()
	if err != nil {
		return errors.New("file Excel non leggibile")
	}
	defer r.Close()
	const limite = 60 << 20
	b, err := io.ReadAll(io.LimitReader(r, limite+1))
	if err != nil || len(b) > limite || xml.Unmarshal(b, v) != nil {
		return errors.New("file Excel danneggiato o troppo grande")
	}
	return nil
}

// colonnaXlsx converte il riferimento di una cella, per esempio "AB12", nell'indice della colonna.
func colonnaXlsx(ref string) int {
	n := 0
	for _, c := range ref {
		if c < 'A' || c > 'Z' || n > 1000 {
			break
		}
		n = n*26 + int(c-'A') + 1
	}
	return n - 1
}

func (a *App) foglio(r *http.Request) (any, error) {
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		return nil, errUtente{errors.New("file non ricevuto")}
	}
	defer r.MultipartForm.RemoveAll()
	f, h, err := r.FormFile("file")
	if err != nil || h.Size > 30<<20 {
		return nil, errUtente{errors.New("file non ricevuto o troppo grande (massimo 30 MB)")}
	}
	defer f.Close()
	b, err := io.ReadAll(f)
	if err != nil {
		return nil, err
	}
	v, err := leggiFoglio(b)
	if err != nil {
		return nil, errUtente{err}
	}
	return v, nil
}
