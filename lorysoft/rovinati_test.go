package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"math/rand"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

var (
	valoreXML = regexp.MustCompile(`>([^<>]*)</`)
	strani    = []string{"", " ", "0", "-0", "-1.00", "1e9", "NaN", "Inf", "999999999999999999999.99", "1.005", "1,50", "1.234,56", "0.001", "2026-02-30", "0000-00-00", "2026-13-01", "9999-12-31", "2026-01-01+01:00", "N2.2", "N6.9", "TD01", "TD99", "TD04", "IT",
		"&lt;script&gt;alert(1)&lt;/script&gt;", "&#0;", "'; DROP TABLE fatture;--", "../../x", "=1+1", "\u202e", "😀", "&amp;", "<![CDATA[<b>]]>", "<a><b/></a>", "\x00", "\xff"}
)

// rovina cambia da 1 a 4 punti di un file valido: valori, etichette, pezzi doppi, tolti o troncati.
func rovina(r *rand.Rand, b []byte) []byte {
	for n := 1 + r.Intn(4); n > 0 && len(b) > 20; n-- {
		i, j := r.Intn(len(b)), r.Intn(len(b))
		if i > j {
			i, j = j, i
		}
		switch r.Intn(9) {
		case 0, 1, 2, 3, 4:
			if v := valoreXML.FindAllSubmatchIndex(b, -1); len(v) > 0 {
				x := v[r.Intn(len(v))]
				s := strani[r.Intn(len(strani))]
				if r.Intn(8) == 0 {
					s = strings.Repeat("A", r.Intn(200000))
				}
				b = append(append(append([]byte{}, b[:x[2]]...), s...), b[x[3]:]...)
			}
		case 5: // un elemento ripetuto
			if v := regexp.MustCompile(`<(DettaglioLinee|DatiRiepilogo|FatturaElettronicaBody|DatiPagamento|row|c)[ >]`).FindAllSubmatchIndex(b, -1); len(v) > 0 {
				x := v[r.Intn(len(v))]
				if f := bytes.Index(b[x[0]:], []byte("</"+string(b[x[2]:x[3]])+">")); f > 0 {
					f += x[0] + x[3] - x[2] + 3
					b = append(append(append([]byte{}, b[:f]...), b[x[0]:f]...), b[f:]...)
				}
			}
		case 6:
			b = append(append([]byte{}, b[:i]...), b[min(j, i+200):]...)
		case 7:
			b = append([]byte{}, b...)
			b[i] = byte(r.Intn(256))
		case 8:
			b = append([]byte{}, b[:j]...)
		}
	}
	return b
}

// giri: pochi nella prova normale, molti con PROVE_LUNGHE=secondi.
func giri(t *testing.T, fai func(r *rand.Rand, n int64)) {
	fine, seme := time.Now().Add(time.Second), int64(1)
	if s, err := strconv.Atoi(os.Getenv("PROVE_LUNGHE")); err == nil {
		fine, seme = time.Now().Add(time.Duration(s)*time.Second), time.Now().UnixNano()
	}
	n, inizio := int64(0), seme
	for ; time.Now().Before(fine); n++ {
		da := time.Now()
		fai(rand.New(rand.NewSource(seme+n)), seme+n)
		if d := time.Since(da); d > 5*time.Second {
			t.Errorf("seme %d: %v per un solo file", seme+n, d)
		}
	}
	t.Logf("%d file rovinati, dal seme %d", n, inizio)
}

func TestFattureRovinate(t *testing.T) {
	basi := [][]byte{xmlDi("TD01", "UTF-8", "à"), xmlDi("TD04", "windows-1252", "\xe0"), xmlDi("TD17", "UTF-8", "x"), []byte(strings.Replace(xmlSemplice, "%IVA%", "<Imposta>10.00</Imposta>", 1))}
	lette := 0
	giri(t, func(r *rand.Rand, seme int64) {
		b := rovina(r, basi[r.Intn(len(basi))])
		leggiDettagli(b)
		dati, err := contenutoFattura(b)
		if err != nil {
			return
		}
		x, err := leggiFattura(dati)
		if err != nil {
			return
		}
		lette++
		for _, d := range x.Documenti {
			var i, v int64
			for _, a := range d.Aliquote {
				i, v = i+a.Imponibile, v+a.Imposta
			}
			if len(d.Righe) == 0 || !dataValida(d.Data) || (d.Tipo != "TD04" && d.Tipo != "TD08" && (i != d.Imponibile || v != d.IVA)) {
				t.Errorf("seme %d, incoerente: %+v", seme, d)
			}
		}
	})
	t.Log("lette come valide: ", lette)
}

// L'archivio non deve mai restare incoerente, qualunque file arrivi.
func TestImportaRovinate(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Studio","piva":"12345678903","cf":"12345678903"}`)
	stati := map[int]int{}
	giri(t, func(r *rand.Rand, seme int64) {
		b := regexp.MustCompile(`<Numero>[^<]*</Numero>`).ReplaceAll(xmlDi([]string{"TD01", "TD04", "TD17", "TD06"}[r.Intn(4)], "UTF-8", "à"), []byte(fmt.Sprintf("<Numero>%d</Numero>", seme)))
		b = rovina(r, b)
		nome := "a.xml"
		if r.Intn(3) == 0 {
			var z bytes.Buffer
			w := zip.NewWriter(&z)
			for i := 0; i < 3; i++ {
				f, _ := w.Create(fmt.Sprintf("%d.xml", i))
				f.Write(rovina(r, b))
			}
			w.Close()
			b, nome = z.Bytes(), "a.zip"
			if r.Intn(3) == 0 {
				b[r.Intn(len(b))] ^= 0xff
			}
		}
		c, out := p.file("/api/importa", nome, b)
		stati[c]++
		if c >= 500 {
			t.Errorf("seme %d: %d %s", seme, c, out)
		}
	})
	for _, q := range []string{
		"SELECT count(*) FROM fatture WHERE id NOT IN (SELECT fattura_id FROM righe)",
		"SELECT count(*) FROM fatture WHERE annullata=0 AND protocollo IS NULL",
		"SELECT count(*) FROM (SELECT 1 FROM fatture GROUP BY cliente_id,verso,substr(registrata,1,4),protocollo HAVING count(*)>1)",
		"SELECT count(*) FROM fatture WHERE date(data) IS NOT data OR date(registrata) IS NOT registrata",
		"SELECT count(*) FROM fatture WHERE id NOT IN (SELECT fattura_id FROM originali)",
	} {
		var n int
		if err := a.db.QueryRow(q).Scan(&n); err != nil || n != 0 {
			t.Error(q, n, err)
		}
	}
	var n int
	a.db.QueryRow("SELECT count(*) FROM fatture").Scan(&n)
	t.Log("risposte", stati, "fatture entrate", n)
}

func TestExcelRovinati(t *testing.T) {
	foglio := []byte(`<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Data</t></is></c></row><row r="2"><c r="A2"><v>45000.5</v></c><c r="CV2" t="str"><v>x</v></c><c r="C2" t="b"><v>1</v></c></row></sheetData></worksheet>`)
	testi := []byte(`<sst><si><t>Numero</t></si><si><r><t>a</t></r><r><t>b</t></r></si></sst>`)
	ok := 0
	giri(t, func(r *rand.Rand, seme int64) {
		b := fileZip(t, "xl/worksheets/sheet1.xml", rovina(r, foglio), "xl/sharedStrings.xml", rovina(r, testi))
		if r.Intn(4) == 0 {
			b[r.Intn(len(b))] ^= byte(1 + r.Intn(255))
		}
		v, err := leggiFoglio(b)
		if err != nil {
			return
		}
		ok++
		for _, x := range v {
			if len(x) > maxColonneFoglio {
				t.Error(seme, len(x))
			}
		}
	})
	t.Log("fogli letti", ok)
}
