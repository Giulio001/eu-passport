package main

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"strings"
	"time"
)

type foglio struct {
	Nome  string  `json:"nome"`
	Righe [][]any `json:"righe"`
}

// excel crea un file .xlsx. Celle: testo, numero, {"e": centesimi} per gli importi, {"d": "AAAA-MM-GG"} per le date.
// La prima riga di ogni foglio è l'intestazione. I testi non sono mai interpretati come formule.
func excel(fogli []foglio) ([]byte, error) {
	if len(fogli) == 0 {
		return nil, errUtente{errors.New("nessun dato da esportare")}
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	add := func(nome, testo string) error {
		w, err := z.Create(nome)
		if err == nil {
			_, err = w.Write([]byte(xml.Header + testo))
		}
		return err
	}
	const ns, rel = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
	const pacchetto = "http://schemas.openxmlformats.org/package/2006/"
	var tipi, elenco, legami strings.Builder
	usati := map[string]bool{}
	for i, f := range fogli {
		nome := []rune(strings.Trim(strings.NewReplacer("/", "-", `\`, "-", "?", "", "*", "", "[", "", "]", "", ":", "").Replace(f.Nome), "' "))
		if len(nome) > 31 {
			nome = nome[:31]
		}
		if len(nome) == 0 || usati[strings.ToLower(string(nome))] {
			nome = []rune(fmt.Sprint("Foglio ", i+1))
		}
		usati[strings.ToLower(string(nome))] = true
		fmt.Fprintf(&tipi, `<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`, i+1)
		fmt.Fprintf(&elenco, `<sheet name="%s" sheetId="%d" r:id="rId%d"/>`, scappa(string(nome)), i+1, i+1)
		fmt.Fprintf(&legami, `<Relationship Id="rId%d" Type="%s/worksheet" Target="worksheets/sheet%d.xml"/>`, i+1, rel, i+1)
		if err := add(fmt.Sprintf("xl/worksheets/sheet%d.xml", i+1), testoFoglio(ns, f.Righe)); err != nil {
			return nil, err
		}
	}
	for _, p := range [][2]string{
		{"[Content_Types].xml", `<Types xmlns="` + pacchetto + `content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` + tipi.String() + `</Types>`},
		{"_rels/.rels", `<Relationships xmlns="` + pacchetto + `relationships"><Relationship Id="rId1" Type="` + rel + `/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
		{"xl/workbook.xml", `<workbook xmlns="` + ns + `" xmlns:r="` + rel + `"><sheets>` + elenco.String() + `</sheets></workbook>`},
		{"xl/_rels/workbook.xml.rels", `<Relationships xmlns="` + pacchetto + `relationships">` + legami.String() + fmt.Sprintf(`<Relationship Id="rId%d" Type="%s/styles" Target="styles.xml"/>`, len(fogli)+1, rel) + `</Relationships>`},
		{"xl/styles.xml", `<styleSheet xmlns="` + ns + `"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`},
	} {
		if err := add(p[0], p[1]); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

func scappa(s string) string {
	var b bytes.Buffer
	xml.EscapeText(&b, []byte(s))
	return b.String()
}

func colonna(n int) string {
	s := ""
	for n++; n > 0; n = (n - 1) / 26 {
		s = string(rune('A'+(n-1)%26)) + s
	}
	return s
}

func testoFoglio(ns string, righe [][]any) string {
	var b, corpo strings.Builder
	var larghezze []int
	misura := func(c, n int) {
		for len(larghezze) <= c {
			larghezze = append(larghezze, 8)
		}
		larghezze[c] = max(larghezze[c], min(n+2, 60))
	}
	for r, riga := range righe {
		fmt.Fprintf(&corpo, `<row r="%d">`, r+1)
		for c, v := range riga {
			posto := colonna(c) + fmt.Sprint(r+1)
			switch x := v.(type) {
			case nil:
				continue
			case float64:
				fmt.Fprintf(&corpo, `<c r="%s"><v>%v</v></c>`, posto, x)
				continue
			case map[string]any:
				if e, ok := x["e"].(float64); ok {
					fmt.Fprintf(&corpo, `<c r="%s" s="2"><v>%.2f</v></c>`, posto, e/100)
					misura(c, 12)
				} else if s, ok := x["d"].(string); ok {
					if d, err := time.Parse("2006-01-02", s); err == nil {
						fmt.Fprintf(&corpo, `<c r="%s" s="3"><v>%d</v></c>`, posto, int(d.Sub(time.Date(1899, 12, 30, 0, 0, 0, 0, time.UTC)).Hours()/24))
						misura(c, 10)
					}
				}
				continue
			}
			s := []rune(fmt.Sprint(v))
			if len(s) == 0 {
				continue
			}
			if len(s) > 32000 { // limite di Excel: 32.767 caratteri per cella
				s = s[:32000]
			}
			stile := ""
			if r == 0 {
				stile = ` s="1"`
			}
			fmt.Fprintf(&corpo, `<c r="%s"%s t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>`, posto, stile, scappa(string(s)))
			misura(c, len(s))
		}
		corpo.WriteString("</row>")
	}
	b.WriteString(`<worksheet xmlns="` + ns + `"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`)
	if len(larghezze) > 0 {
		b.WriteString("<cols>")
		for i, l := range larghezze {
			fmt.Fprintf(&b, `<col min="%d" max="%d" width="%d" customWidth="1"/>`, i+1, i+1, l)
		}
		b.WriteString("</cols>")
	}
	b.WriteString("<sheetData>" + corpo.String() + "</sheetData>")
	if len(righe) > 1 && len(righe[0]) > 0 {
		fmt.Fprintf(&b, `<autoFilter ref="A1:%s%d"/>`, colonna(len(righe[0])-1), len(righe))
	}
	b.WriteString("</worksheet>")
	return b.String()
}

func (a *App) scaricaExcel(w http.ResponseWriter, r *http.Request) {
	var in []foglio
	err := leggi(r, &in)
	var b []byte
	if err == nil {
		b, err = excel(in)
	}
	if err != nil {
		scrivi(w, nil, err)
		return
	}
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": "lorysoft.xlsx"}))
	w.Write(b)
}
