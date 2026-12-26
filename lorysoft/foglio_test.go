package main

import (
	"encoding/json"
	"testing"
)

func TestFoglio(t *testing.T) {
	z := fileZip(t, "xl/sharedStrings.xml", []byte(`<sst><si><t>Data</t></si><si><r><t>Imp</t></r><r><t>orto</t></r></si></sst>`),
		"xl/worksheets/sheet1.xml", []byte(`<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row><c r="A2"><v>46086</v></c><c r="B2" t="inlineStr"><is><t>x</t></is></c><c r="C2"><v>-12.5</v></c><c r="D2" t="s"><v>99</v></c></row></sheetData></worksheet>`),
		"xl/worksheets/sheet2.xml", []byte(`<worksheet><sheetData/></worksheet>`))
	v, err := leggiFoglio(z)
	b, _ := json.Marshal(v)
	if err != nil || string(b) != `[["Data","","Importo"],[46086,"x",-12.5,""]]` {
		t.Errorf("%s %v", b, err)
	}
	for _, x := range [][]byte{nil, []byte("ciao"), {0xD0, 0xCF, 0x11, 0xE0}, fileZip(t, "a.txt", []byte("x")), fileZip(t, "xl/worksheets/sheet1.xml", []byte("<rotto"))} {
		if _, err := leggiFoglio(x); err == nil {
			t.Errorf("accettato %q", x)
		}
	}
	if s := colonnaXlsx("AB12"); s != 27 {
		t.Error(s)
	}
}

func FuzzFoglio(f *testing.F) {
	f.Add([]byte(`<worksheet><sheetData><row><c r="A1"><v>1</v></c><c r="ZZZ1" t="s"><v>-1</v></c></row></sheetData></worksheet>`), []byte(`<sst><si><t>a</t></si></sst>`))
	f.Fuzz(func(t *testing.T, foglio, testi []byte) {
		leggiFoglio(foglio)
		leggiFoglio(fileZip(t, "xl/worksheets/sheet1.xml", foglio, "xl/sharedStrings.xml", testi))
	})
}
