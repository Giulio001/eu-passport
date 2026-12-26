package main

import (
	"archive/zip"
	"bytes"
	"database/sql"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"io"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf16"
)

// L'import deve leggere anche i file imperfetti che circolano davvero.
func TestFileImperfetti(t *testing.T) {
	base := string(xmlDi("TD01", "UTF-8", "à"))
	u := []byte{0xff, 0xfe}
	for _, c := range utf16.Encode([]rune(strings.Replace(base, "UTF-8", "UTF-16", 1))) {
		u = binary.LittleEndian.AppendUint16(u, c)
	}
	for nome, b := range map[string][]byte{
		"BOM":                          append([]byte("\xef\xbb\xbf"), base...),
		"UTF-16":                       u,
		"spazi iniziali":               []byte("\r\n  " + base),
		"dichiara UTF-8 ma è Windows":  []byte(strings.Replace(base, "à", "\xe0", 1)),
		"carattere vietato":            []byte(strings.Replace(base, "Guanti", "\x02Guanti", 1)),
		"virgola decimale":             []byte(strings.ReplaceAll(strings.ReplaceAll(base, "100.10", "100,10"), "22.00", "22,00")),
		"senza dichiarazione iniziale": []byte(base[strings.Index(base, "?>")+2:]),
		"foglio di stile":              []byte(strings.Replace(base, "?>", "?><?xml-stylesheet type=\"text/xsl\" href=\"x.xsl\"?>", 1)),
	} {
		dati, err := contenutoFattura(b)
		if err != nil {
			t.Errorf("%s: %v", nome, err)
			continue
		}
		f, err := leggiFattura(dati)
		if err != nil {
			t.Errorf("%s: %v", nome, err)
			continue
		}
		if d := f.Documenti[0]; d.Totale != 17412 || f.Cedente.Etichetta() != "Forniture Città Srl" || d.Righe[0].Descrizione != "Guanti monouso" || d.Aliquote[0] != (Aliquota{22, "", "", 10010, 2202}) {
			t.Errorf("%s: %+v %+v", nome, f.Cedente, d)
		}
	}
	if daWindows([]byte("\x80 \x92")) != "€ ’" {
		t.Error("windows-1252")
	}
}

func TestDatiAggiuntivi(t *testing.T) {
	x := strings.NewReplacer("<Numero>15/A</Numero>", `<Numero>15/A</Numero><DatiRitenuta><TipoRitenuta>RT01</TipoRitenuta><ImportoRitenuta>20.00</ImportoRitenuta></DatiRitenuta><DatiRitenuta><TipoRitenuta>RT04</TipoRitenuta><ImportoRitenuta>5.00</ImportoRitenuta></DatiRitenuta>`,
		"</DatiBeniServizi>", `</DatiBeniServizi><DatiPagamento><DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento><DataScadenzaPagamento>2026-04-30</DataScadenzaPagamento></DettaglioPagamento><DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento><DataScadenzaPagamento>2026-03-31</DataScadenzaPagamento></DettaglioPagamento></DatiPagamento>`).Replace(string(xmlDi("TD01", "UTF-8", "à")))
	f, err := leggiFattura([]byte(x))
	if err != nil {
		t.Fatal(err)
	}
	if d := f.Documenti[0]; d.Ritenuta != 2000 || d.Scadenza != "2026-03-31" || d.Modalita != "MP05" {
		t.Errorf("%+v", d)
	}
}

const xmlSemplice = `<?xml version="1.0"?><p:FatturaElettronicaSemplificata versione="FSM10" xmlns:p="x"><FatturaElettronicaHeader><CedentePrestatore><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>01234567897</IdCodice></IdFiscaleIVA><Denominazione>Bar Uno</Denominazione></CedentePrestatore><CessionarioCommittente><IdentificativiFiscali><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>12345678903</IdCodice></IdFiscaleIVA></IdentificativiFiscali></CessionarioCommittente></FatturaElettronicaHeader><FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>TD07</TipoDocumento><Data>2026-02-11</Data><Numero>9</Numero></DatiGeneraliDocumento></DatiGenerali><DatiBeniServizi><Descrizione>Pranzo</Descrizione><Importo>110.00</Importo><DatiIVA>%IVA%</DatiIVA></DatiBeniServizi></FatturaElettronicaBody></p:FatturaElettronicaSemplificata>`

func TestSemplificata(t *testing.T) {
	for _, iva := range []string{"<Aliquota>10.00</Aliquota>", "<Imposta>10.00</Imposta>"} {
		f, err := leggiFattura([]byte(strings.Replace(xmlSemplice, "%IVA%", iva, 1)))
		if err != nil {
			t.Fatal(err)
		}
		if d := f.Documenti[0]; d.Imponibile != 10000 || d.IVA != 1000 || d.Totale != 11000 || d.Righe[0].Aliquota != 10 || f.Cessionario.Codice() != "12345678903" {
			t.Errorf("%s: %+v", iva, d)
		}
	}
}

func fileZip(t *testing.T, voci ...any) []byte {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for i := 0; i < len(voci); i += 2 {
		w, err := z.Create(voci[i].(string))
		if err != nil {
			t.Fatal(err)
		}
		w.Write(voci[i+1].([]byte))
	}
	z.Close()
	return b.Bytes()
}

func TestOriginaliEAllegati(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Verdi","piva":"12345678903"}`)
	pdf := base64.StdEncoding.EncodeToString([]byte("%PDF-1.4 prova"))
	x := []byte(strings.Replace(string(xmlDi("TD01", "UTF-8", "à")), "</FatturaElettronicaBody>", `<Allegati><NomeAttachment>..\copia</NomeAttachment><FormatoAttachment>PDF</FormatoAttachment><Attachment>`+pdf+`</Attachment></Allegati><Allegati><NomeAttachment>x.html</NomeAttachment><Attachment>PGI+</Attachment></Allegati></FatturaElettronicaBody>`, 1))
	semplice := []byte(strings.Replace(xmlSemplice, "%IVA%", "<Aliquota>10</Aliquota>", 1))
	dentro := fileZip(t, "b.xml", semplice)
	z := fileZip(t, "cartella/a.xml", x, "cartella/a_metadato.xml", []byte("<x/>"), "IT01234567897_00001_RC_001.xml", []byte("<x/>"), "altro.zip", dentro, "leggimi.txt", []byte("ciao"))
	if _, b := p.file("/api/importa", "due.zip", fileZip(t, "1.xml", x, "2.xml", x), "prova", "1"); strings.Count(string(b), `"stato":"nuova"`) != 1 || !strings.Contains(string(b), "altro file") {
		t.Errorf("doppione nell'anteprima: %s", b)
	}
	c, b := p.file("/api/importa", "tutto.zip", z, "registrata", "2026-03-01")
	var es []esito
	if json.Unmarshal(b, &es); c != 200 || len(es) != 2 || es[0].Stato != "nuova" || es[1].Stato != "nuova" {
		t.Fatalf("%d %s", c, b)
	}
	if b := p.ok("GET", "/api/originale/1", ""); !bytes.Equal(b, x) {
		t.Error("il file originale non è identico")
	}
	if b := p.ok("GET", "/api/dettagli/1", ""); !strings.Contains(string(b), `"copia.pdf"`) {
		t.Errorf("%s", b)
	}
	for n, v := range map[string]string{"0": "inline; filename=copia.pdf", "1": "attachment; filename=x.html"} {
		r := p.get("/api/allegato/1/" + n)
		if g := r.Header.Get("Content-Disposition"); g != v {
			t.Errorf("allegato %s: %q", n, g)
		}
		r.Body.Close()
	}
	for _, u := range []string{"/api/originali/1?anno=2026", "/api/cliente/1/dati"} {
		b := p.ok("GET", u, "")
		z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
		if err != nil {
			t.Fatalf("%s: %v", u, err)
		}
		n := 0
		for _, f := range z.File {
			if strings.HasPrefix(f.Name, "fatture/acquisti-2026/0000") {
				n++
			}
		}
		if n != 2 {
			t.Errorf("%s: %d fatture nello ZIP", u, n)
		}
	}
}

func TestExcel(t *testing.T) {
	b, err := excel([]foglio{{"Dati/2026", [][]any{{"Nome", "Importo"}, {"=1+1 <&\x01", map[string]any{"e": float64(-12345)}}, {map[string]any{"d": "2027-01-01"}, 2.5}}}, {"Dati/2026", nil}})
	if err != nil {
		t.Fatal(err)
	}
	z, _ := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	f, err := z.Open("xl/worksheets/sheet1.xml")
	if err != nil {
		t.Fatal(err)
	}
	s, _ := io.ReadAll(f)
	for _, v := range []string{"<v>-123.45</v>", "<v>46388</v>", "<v>2.5</v>", "=1+1 &lt;&amp;"} {
		if !strings.Contains(string(s), v) {
			t.Errorf("manca %s in %s", v, s)
		}
	}
	if colonna(25) != "Z" || colonna(26) != "AA" || colonna(701) != "ZZ" || colonna(702) != "AAA" {
		t.Error("nomi delle colonne")
	}
}

// Un archivio della prima versione deve aprirsi senza perdere nulla.
func TestAggiornamento(t *testing.T) {
	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "x.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	v1 := strings.Replace(schema, "\n ritenuta INTEGER NOT NULL DEFAULT 0, scadenza TEXT NOT NULL DEFAULT '', modalita TEXT NOT NULL DEFAULT '', corretta TEXT NOT NULL DEFAULT '',", "", 1)
	v1 = strings.Replace(v1, ", conto TEXT NOT NULL DEFAULT ''", "", 1)
	v1 = strings.ReplaceAll(v1, " banca INTEGER NOT NULL DEFAULT 0,", "")
	v1 = strings.ReplaceAll(v1, ", banca INTEGER NOT NULL DEFAULT 0", "")
	if v1 == schema {
		t.Fatal("schema cambiato: aggiornare il test")
	}
	if _, err := db.Exec(v1 + `DROP TABLE aliquote; DROP TABLE parametri; DROP TABLE originali; DROP TABLE scritture; DROP TABLE chiusure; DROP TABLE banche; PRAGMA user_version=1;
		INSERT INTO clienti(id,tipo,nome) VALUES(1,'ditta','V');
		INSERT INTO fatture(id,cliente_id,chiave,verso,tipo,numero,data,controparte,imponibile,iva,totale,registrata) VALUES(1,1,'k','ricevuta','TD01','1','2026-01-01','F',10000,2200,12200,'2026-01-02');
		INSERT INTO righe(fattura_id,chiave,descrizione,importo,aliquota,natura_iva) VALUES(1,'a','a',10000,22,'');`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := aggiorna(db); err != nil {
			t.Fatal(err)
		}
	}
	var n, imposta, rit, v int
	if err := db.QueryRow("SELECT count(*),sum(imposta),(SELECT ritenuta FROM fatture) FROM aliquote").Scan(&n, &imposta, &rit); err != nil || n != 1 || imposta != 2200 || rit != 0 {
		t.Error(n, imposta, rit, err)
	}
	if db.QueryRow("PRAGMA user_version").Scan(&v); v != versioneDati {
		t.Error(v)
	}
	if _, err := db.Exec("INSERT INTO banche(cliente_id,nome,tipo) VALUES(1,'B','banca'); INSERT INTO movimenti(cliente_id,data,verso,descrizione,categoria,importo,banca) VALUES(1,'2026-01-01','uscita','x','banca',1,1); UPDATE sanitarie SET banca=1"); err != nil {
		t.Error(err)
	}
	db.Exec("PRAGMA user_version=99")
	if aggiorna(db) == nil {
		t.Error("aperto un archivio più recente")
	}
}

func TestDettagli(t *testing.T) {
	x := strings.NewReplacer("<Numero>15/A</Numero>", `<Numero>15/A</Numero><DatiBollo><BolloVirtuale>SI</BolloVirtuale><ImportoBollo>2.00</ImportoBollo></DatiBollo><DatiCassaPrevidenziale><TipoCassa>TC01</TipoCassa><AlCassa>4.00</AlCassa><ImportoContributoCassa>4.00</ImportoContributoCassa></DatiCassaPrevidenziale><ImportoTotaleDocumento>150.00</ImportoTotaleDocumento><Causale>uno</Causale><Causale>due</Causale>`,
		"<Descrizione>Guanti  monouso</Descrizione>", "<Descrizione>Guanti</Descrizione><Quantita>10.00</Quantita><PrezzoUnitario>10.01</PrezzoUnitario>",
		"</DatiBeniServizi>", `</DatiBeniServizi><DatiPagamento><DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento><ImportoPagamento>75.00</ImportoPagamento><IBAN>IT60X0542811101000000123456</IBAN></DettaglioPagamento><DettaglioPagamento><ImportoPagamento>75.00</ImportoPagamento></DettaglioPagamento></DatiPagamento>`).Replace(string(xmlDi("TD01", "UTF-8", "à")))
	d, err := leggiDettagli([]byte(x))
	if err != nil {
		t.Fatal(err)
	}
	if c := d.Corpi[0]; c.Bollo != "2.00" || len(c.Causali) != 2 || c.Casse[0].Importo != "4.00" || c.Righe[0].Quantita != "10.00" || len(c.Rate) != 2 || c.Rate[0].IBAN != "IT60X0542811101000000123456" {
		t.Errorf("%+v", c)
	}
	f, err := leggiFattura([]byte(x))
	if err != nil || f.Documenti[0].Avviso == "" {
		t.Error("totale incongruente non segnalato", err)
	}
}

// Nessun contenuto deve bloccare il programma, e i totali letti devono restare coerenti.
func FuzzFattura(f *testing.F) {
	f.Add(xmlDi("TD01", "UTF-8", "à"))
	f.Add(xmlDi("TD04", "windows-1252", "\xe0"))
	f.Add([]byte(strings.Replace(xmlSemplice, "%IVA%", "<Imposta>10.00</Imposta>", 1)))
	f.Add([]byte("\xff\xfe<\x00"))
	f.Fuzz(func(t *testing.T, b []byte) {
		leggiDettagli(b)
		dati, err := contenutoFattura(b)
		if err != nil {
			return
		}
		x, err := leggiFattura(dati)
		if err != nil {
			return
		}
		for _, d := range x.Documenti {
			var i, v int64
			for _, a := range d.Aliquote {
				i, v = i+a.Imponibile, v+a.Imposta
			}
			if len(d.Righe) == 0 || !dataValida(d.Data) || (d.Tipo != "TD04" && d.Tipo != "TD08" && (i != d.Imponibile || v != d.IVA)) {
				t.Errorf("incoerente: %+v", d)
			}
		}
	})
}

func TestCorrezioni(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Verdi","piva":"12345678903"}`)
	x := xmlDi("TD01", "UTF-8", "à")
	p.file("/api/importa", "a.xml", x, "registrata", "2026-03-10")
	p.ok("POST", "/api/associa", `{"fattura_id":1,"ricorda":"una","righe":[{"id":1,"natura":"materiali","codice_iva":""},{"id":2,"natura":"laboratorio","codice_iva":""}]}`)
	corpo := func(id, tipo, numero, registrata, righe string) string {
		return `{"id":` + id + `,"cliente_id":1,"verso":"ricevuta","tipo":"` + tipo + `","numero":"` + numero + `","data":"2026-03-01","registrata":"` + registrata + `","controparte":"Nuovo nome","controparte_codice":" it123 ","totale":12200,"ritenuta":0,"righe":` + righe + `,"aliquote":[{"aliquota":22,"natura_iva":"","imponibile":10000,"imposta":2200}]}`
	}
	valgono := func(q, v string) {
		t.Helper()
		var g string
		if err := a.db.QueryRow(q).Scan(&g); err != nil || g != v {
			t.Errorf("%s: %q invece di %q (%v)", q, g, v, err)
		}
	}
	const stato = "SELECT numero||' '||imponibile||' '||iva||' '||totale||' '||(SELECT group_concat(natura||importo) FROM righe WHERE fattura_id=f.id) FROM fatture f WHERE id="
	p.ok("POST", "/api/fattura", corpo("1", "TD01", "16", "2026-03-10", `[{"id":1,"descrizione":"Guanti","importo":10000,"aliquota":22}]`))
	valgono(stato+"1", "16 10000 2200 12200 materiali10000")
	// Il file resta riconosciuto anche se il numero è stato corretto.
	if _, b := p.file("/api/importa", "a.xml", x, "prova", "1"); !strings.Contains(string(b), `"stato":"presente"`) {
		t.Errorf("%s", b)
	}
	riga := `[{"id":0,"descrizione":"Carta","importo":10000,"aliquota":22}]`
	p.ok("POST", "/api/fattura", corpo("0", "TD04", "7", "2026-03-20", riga))
	valgono(stato+"2", "7 -10000 -2200 -12200 -10000")
	valgono("SELECT protocollo FROM fatture WHERE id=2", "2")
	for nome, c := range map[string]string{
		"doppia":                      corpo("0", "TD04", "7", "2026-03-20", riga),
		"registrata prima":            corpo("0", "TD01", "8", "2026-03-15", riga),
		"protocolli fuori ordine":     corpo("1", "TD01", "16", "2026-03-25", riga),
		"altro anno":                  corpo("1", "TD01", "16", "2027-03-25", riga),
		"registrata prima della data": corpo("1", "TD01", "16", "2026-02-01", riga),
		"senza righe":                 corpo("1", "TD01", "16", "2026-03-10", "[]"),
		"riga di un'altra fattura":    corpo("1", "TD01", "16", "2026-03-10", `[{"id":3,"descrizione":"x","importo":1,"aliquota":22}]`),
	} {
		if s, b := p.json("POST", "/api/fattura", c); s != 400 {
			t.Errorf("%s: accettata %s", nome, b)
		}
	}
	valgono(stato+"1", "16 10000 2200 12200 materiali10000")
	p.ok("POST", "/api/fattura/1/originale", "")
	valgono(stato+"1", "15/A 15010 2402 17412 10010,5000")
	valgono("SELECT corretta||controparte||registrata FROM fatture WHERE id=1", "Forniture Città Srl2026-03-10")
	if s, _ := p.json("POST", "/api/fattura/2/originale", ""); s != 400 {
		t.Error("una fattura scritta a mano non ha originale")
	}
}

func TestPartitaDoppia(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Verdi","piva":"12345678903"}`)
	s := func(id, data, righe string) string {
		return `{"id":` + id + `,"cliente_id":1,"data":"` + data + `","descrizione":"x","tipo":"manuale","righe":` + righe + `}`
	}
	const buona = `[["p.banca",100],["p.capitale",-100]]`
	p.ok("POST", "/api/scrittura", s("0", "2026-05-01", buona))
	rifiuta := func(url, corpo string) {
		t.Helper()
		if c, b := p.json("POST", url, corpo); c != 400 {
			t.Errorf("accettato %s: %s", corpo, b)
		}
	}
	for _, r := range []string{`[["p.banca",100],["p.capitale",-99]]`, `[["p.banca",0],["p.capitale",0]]`, `[["p.banca",100]]`, `[["",1],["p.cassa",-1]]`, `[["a",0.5],["b",-0.5]]`, `null`} {
		rifiuta("/api/scrittura", s("0", "2026-05-01", r))
	}
	rifiuta("/api/chiusura", `{"cliente_id":1,"anno":"2026","giornale":[{"data":"2027-01-01","righe":`+buona+`}]}`)
	p.ok("POST", "/api/chiusura", `{"cliente_id":1,"anno":"2026","giornale":[{"data":"2026-05-01","righe":`+buona+`}]}`)
	rifiuta("/api/scrittura", s("0", "2026-06-01", buona))
	rifiuta("/api/scrittura", s("1", "2027-06-01", buona))
	if c, _ := p.json("DELETE", "/api/dati/scritture/1", ""); c != 400 {
		t.Error("eliminata una scrittura di un esercizio chiuso")
	}
	if c, _ := p.json("DELETE", "/api/dati/chiusure/1", ""); c != 400 {
		t.Error("chiusura tolta senza passare dalla riapertura")
	}
	p.ok("POST", "/api/scrittura", s("0", "2027-06-01", buona))
	p.ok("POST", "/api/chiusura", `{"cliente_id":1,"anno":"2027","giornale":[{"data":"2027-06-01","righe":`+buona+`}]}`)
	rifiuta("/api/chiusura", `{"cliente_id":1,"anno":"2026"}`)
	p.ok("POST", "/api/chiusura", `{"cliente_id":1,"anno":"2027"}`)
	p.ok("POST", "/api/chiusura", `{"cliente_id":1,"anno":"2026"}`)
	p.ok("DELETE", "/api/dati/scritture/1", "")
}
