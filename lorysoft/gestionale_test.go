package main

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const xmlProva = `<?xml version="1.0" encoding="%ENC%"?><p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2"><FatturaElettronicaHeader>
<CedentePrestatore><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>01234567897</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>Forniture Citt%A% Srl</Denominazione></Anagrafica></DatiAnagrafici></CedentePrestatore>
<CessionarioCommittente><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>12345678903</IdCodice></IdFiscaleIVA><Anagrafica><Nome>Anna</Nome><Cognome>Verdi</Cognome></Anagrafica></DatiAnagrafici></CessionarioCommittente></FatturaElettronicaHeader>
<FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>%TIPO%</TipoDocumento><Data>2026-02-10</Data><Numero>15/A</Numero></DatiGeneraliDocumento></DatiGenerali><DatiBeniServizi><DettaglioLinee><Descrizione>Guanti  monouso</Descrizione><PrezzoTotale>100.10</PrezzoTotale><AliquotaIVA>22.00</AliquotaIVA></DettaglioLinee><DettaglioLinee><Descrizione>Compositi lotto 12</Descrizione><PrezzoTotale>50.00</PrezzoTotale><AliquotaIVA>4.00</AliquotaIVA></DettaglioLinee>
<DatiRiepilogo><ImponibileImporto>100.10</ImponibileImporto><Imposta>22.02</Imposta></DatiRiepilogo><DatiRiepilogo><ImponibileImporto>50.00</ImponibileImporto><Imposta>2.00</Imposta></DatiRiepilogo></DatiBeniServizi></FatturaElettronicaBody></p:FatturaElettronica>`

func xmlDi(tipo, enc, a string) []byte {
	return []byte(strings.NewReplacer("%TIPO%", tipo, "%ENC%", enc, "%A%", a).Replace(xmlProva))
}

func TestScadenze(t *testing.T) {
	trova := func(c Cliente, anno int, k string) string {
		for _, p := range proponi(c, anno) {
			if strings.HasSuffix(p.Chiave, "-"+k) {
				return p.Data
			}
		}
		return ""
	}
	d := Cliente{Tipo: "ditta", Dentista: true, Sostituto: true, Periodo: "mensile", Regime: "semplificata"}
	p := Cliente{Tipo: "privato", Dichiarazione: "redditi", IMU: true}
	for _, x := range []struct {
		c    Cliente
		anno int
		k, v string
	}{
		{d, 2027, "sts", "2027-02-01"}, {d, 2027, "770", "2027-11-02"}, {d, 2027, "lipe4", "2027-03-01"},
		{d, 2027, "cu", "2027-03-16"}, {d, 2027, "iva-08", "2027-08-20"}, {d, 2027, "ivaacc", "2027-12-27"},
		{d, 2027, "irap", ""}, {d, 2027, "enpamd", "2027-07-31"},
		{p, 2027, "redditi", "2027-11-02"}, {p, 2027, "imu1", "2027-06-16"}, {p, 2027, "saldo", "2027-06-30"}, {p, 2027, "sts", ""},
	} {
		if g := trova(x.c, x.anno, x.k); g != x.v {
			t.Errorf("%s %d: %q invece di %q", x.k, x.anno, g, x.v)
		}
	}
	for a, v := range map[int]string{2026: "2026-04-05", 2027: "2027-03-28", 2028: "2028-04-16"} {
		if g := pasqua(a).Format("2006-01-02"); g != v {
			t.Errorf("Pasqua %d: %s", a, g)
		}
	}
	f := Cliente{Tipo: "ditta", Regime: "forfettario", Periodo: "mensile"}
	if trova(f, 2027, "ivadich") != "" {
		t.Error("il forfettario non ha adempimenti IVA")
	}
}

func TestFattura(t *testing.T) {
	for _, enc := range []struct{ nome, a string }{{"UTF-8", "à"}, {"windows-1252", "\xe0"}} {
		f, err := leggiFattura(xmlDi("TD01", enc.nome, enc.a))
		if err != nil {
			t.Fatal(err)
		}
		d := f.Documenti[0]
		if d.Imponibile != 15010 || d.IVA != 2402 || d.Totale != 17412 || len(d.Righe) != 2 || d.Righe[0] != (Riga{"Guanti monouso", "", 10010, 22}) || f.Cedente.Etichetta() != "Forniture Città Srl" {
			t.Errorf("%+v %+v", d, f.Cedente)
		}
	}
	if f, _ := leggiFattura(xmlDi("TD04", "UTF-8", "à")); f.Documenti[0].Totale != -17412 || f.Documenti[0].Righe[1].Importo != -5000 {
		t.Error("la nota di credito deve essere negativa")
	}
	for _, s := range []string{"", "<html/>", "<FatturaElettronica", "<FatturaElettronica versione='FPR12'/>"} {
		if _, err := leggiFattura([]byte(s)); err == nil {
			t.Errorf("accettato %q", s)
		}
	}
	for s, v := range map[string]int64{"0.005": 1, "-1.50": -150, "1.005": 101, "10": 1000} {
		if g, _ := centesimi(s); g != v {
			t.Errorf("%s: %d", s, g)
		}
	}
}

type prova struct {
	t      *testing.T
	srv    *httptest.Server
	cookie *http.Cookie
}

func (p *prova) invia(metodo, url, tipo string, corpo io.Reader) (int, []byte) {
	r, _ := http.NewRequest(metodo, p.srv.URL+url, corpo)
	r.Header.Set("X-Gestionale", "1")
	r.Header.Set("Content-Type", tipo)
	if p.cookie != nil {
		r.AddCookie(p.cookie)
	}
	x, err := http.DefaultClient.Do(r)
	if err != nil {
		p.t.Fatal(err)
	}
	defer x.Body.Close()
	for _, c := range x.Cookies() {
		p.cookie = c
	}
	b, _ := io.ReadAll(x.Body)
	return x.StatusCode, b
}
func (p *prova) json(metodo, url, corpo string) (int, []byte) {
	return p.invia(metodo, url, "application/json", strings.NewReader(corpo))
}
func (p *prova) ok(metodo, url, corpo string) []byte {
	p.t.Helper()
	c, b := p.json(metodo, url, corpo)
	if c != 200 {
		p.t.Fatalf("%s %s: %d %s", metodo, url, c, b)
	}
	return b
}
func (p *prova) file(url, nome string, dati []byte, campi ...string) (int, []byte) {
	var b bytes.Buffer
	m := multipart.NewWriter(&b)
	for i := 0; i < len(campi); i += 2 {
		m.WriteField(campi[i], campi[i+1])
	}
	w, _ := m.CreateFormFile("file", nome)
	w.Write(dati)
	m.Close()
	return p.invia("POST", url, m.FormDataContentType(), &b)
}
func nuova(t *testing.T, dir string) (*prova, *App) {
	a, err := apri(dir)
	if err != nil {
		t.Fatal(err)
	}
	s := httptest.NewServer(a.rotte())
	return &prova{t: t, srv: s}, a
}

func TestProgramma(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Dati è ok")
	p, a := nuova(t, dir)
	if c, _ := p.json("GET", "/api/tutto", ""); c != 401 {
		t.Fatal("dati accessibili senza password:", c)
	}
	if c, _ := p.json("POST", "/api/accesso", `{"password":"corta"}`); c != 400 {
		t.Fatal("password corta accettata")
	}
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	if b := p.ok("GET", "/api/tutto", ""); bytes.Contains(b, []byte(`"password"`)) {
		t.Fatal("l'impronta della password è esposta")
	}
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Studio Verdi","piva":"123 45678903","dentista":true,"regime":"semplificata"}`)
	if c, _ := p.json("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":" "}`); c != 400 {
		t.Error("nome vuoto accettato")
	}

	// Il controllo preliminare riconosce la fattura ma non salva nulla.
	for range 2 {
		if _, b := p.file("/api/importa", "a.xml", xmlDi("TD01", "UTF-8", "à"), "prova", "1"); !bytes.Contains(b, []byte(`"stato":"nuova"`)) || !bytes.Contains(b, []byte("15/A")) {
			t.Fatalf("%s", b)
		}
	}
	if _, b := p.file("/api/importa", "a.xml", xmlDi("TD01", "UTF-8", "à"), "scelti", `["altro.xml"]`); strings.TrimSpace(string(b)) != "[]" {
		t.Fatalf("importato un file non scelto: %s", b)
	}
	// Importazione: singolo file, doppione, ZIP con metadati, cliente sconosciuto.
	if _, b := p.file("/api/importa", "a.xml", xmlDi("TD01", "UTF-8", "à")); !bytes.Contains(b, []byte(`"stato":"nuova"`)) {
		t.Fatalf("%s", b)
	}
	var zb bytes.Buffer
	z := zip.NewWriter(&zb)
	for n, d := range map[string][]byte{"a.xml": xmlDi("TD01", "UTF-8", "à"), "a_metaDato.xml": []byte("<x/>"), "b.xml": bytes.ReplaceAll(xmlDi("TD01", "UTF-8", "à"), []byte("12345678903"), []byte("99999999999"))} {
		w, _ := z.Create(n)
		w.Write(d)
	}
	z.Close()
	_, b := p.file("/api/importa", "tutte.zip", zb.Bytes())
	var es []esito
	json.Unmarshal(b, &es)
	if len(es) != 2 || !bytes.Contains(b, []byte("già importata")) || !bytes.Contains(b, []byte("nessun cliente corrisponde")) {
		t.Fatalf("%s", b)
	}

	// Proposte e proroga.
	prop := p.ok("GET", "/api/proposte?anno=2027&cliente=1", "")
	p.ok("POST", "/api/proposte", string(prop))
	if s := strings.TrimSpace(string(p.ok("GET", "/api/proposte?anno=2027&cliente=1", ""))); s != "[]" {
		t.Error("proposte ripetute:", s)
	}
	p.ok("POST", "/api/proroga", `{"chiave":"2027-saldo","titolo":"Saldo","data":"2027-07-21"}`)
	var d string
	a.db.QueryRow("SELECT data FROM scadenze WHERE chiave='2027-saldo'").Scan(&d)
	if d != "2027-07-21" {
		t.Error("proroga non applicata:", d)
	}

	// Tessera Sanitaria: vale l'anno di pagamento e si rispettano le opposizioni.
	p.ok("POST", "/api/pazienti", `[{"cliente_id":1,"numero":"1","data":"2026-12-30","esente":10000,"incassata":"2027-01-05"},{"cliente_id":1,"numero":"2","data":"2027-01-10","esente":10000,"incassata":"2027-01-10","opposizione":true},{"cliente_id":1,"numero":"3","data":"2027-01-11","esente":10000}]`)
	if s := strings.TrimSpace(string(p.ok("POST", "/api/sts", `{"cliente_id":1,"anno":"2027","data":"2028-01-20"}`))); s != "1" {
		t.Error("segnate", s)
	}
	if c, _ := p.json("POST", "/api/dati/sanitarie", `{"cliente_id":1,"numero":"3","data":"2027-01-11","esente":10000}`); c != 400 {
		t.Error("doppione accettato")
	}

	// Documenti: HTML mai aperto nel browser.
	p.file("/api/carica", "../../cattivo.html", []byte("<script>"), "cliente_id", "1")
	r, _ := http.NewRequest("GET", p.srv.URL+"/api/documento/1", nil)
	r.AddCookie(p.cookie)
	x, _ := http.DefaultClient.Do(r)
	if !strings.HasPrefix(x.Header.Get("Content-Disposition"), "attachment") {
		t.Error("documento HTML aperto nel browser")
	}
	if c, b := p.json("GET", "/api/cliente/1/dati", ""); c != 200 || !bytes.HasPrefix(b, []byte("PK")) {
		t.Error("esportazione cliente", c)
	}

	// Backup, modifica, ripristino.
	_, copia := p.json("GET", "/api/backup", "")
	p.ok("DELETE", "/api/dati/clienti/1", "")
	if f, _ := os.ReadDir(filepath.Join(dir, "documenti")); len(f) != 0 {
		t.Error("documenti del cliente non eliminati")
	}
	if c, _ := p.file("/api/ripristina", "x.zip", []byte("no")); c != 400 {
		t.Error("backup non valido accettato")
	}
	if c, b := p.file("/api/ripristina", "x.zip", copia); c != 200 {
		t.Fatalf("%s", b)
	}
	p.srv.Close()
	a.db.Close()
	p, a = nuova(t, dir)
	defer a.db.Close()
	defer p.srv.Close()
	if c, _ := p.json("POST", "/api/accesso", `{"password":"sbagliata!!"}`); c != 400 {
		t.Error("password sbagliata accettata")
	}
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	if !bytes.Contains(p.ok("GET", "/api/tutto", ""), []byte("Studio Verdi")) {
		t.Error("ripristino non riuscito")
	}
	if f, _ := os.ReadDir(filepath.Join(dir, "documenti")); len(f) != 1 {
		t.Error("documenti non ripristinati")
	}
	if err := a.copiaGiornaliera(); err != nil {
		t.Error(err)
	}
}

func TestRichiesteEsterne(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	r, _ := http.NewRequest("GET", p.srv.URL+"/api/stato", nil)
	r.Host = "sito-esterno.example:80"
	x, _ := http.DefaultClient.Do(r)
	y, _ := http.Post(p.srv.URL+"/api/esci", "text/plain", nil)
	if x.StatusCode != 403 || y.StatusCode != 403 {
		t.Error("richiesta esterna accettata", x.StatusCode, y.StatusCode)
	}
}

func tlv(tag byte, v ...[]byte) []byte {
	b := bytes.Join(v, nil)
	return append([]byte{tag, 0x84, byte(len(b) >> 24), byte(len(b) >> 16), byte(len(b) >> 8), byte(len(b))}, b...)
}
func indef(tag byte, v ...[]byte) []byte {
	return append(append([]byte{tag, 0x80}, bytes.Join(v, nil)...), 0, 0)
}

func TestP7M(t *testing.T) {
	x := xmlDi("TD01", "UTF-8", "à")
	oid, ver := []byte{6, 1, 42}, []byte{2, 1, 1}
	busta := func(f func(byte, ...[]byte) []byte, ottetti []byte) []byte {
		return f(0x30, oid, f(0xa0, f(0x30, ver, tlv(0x31), f(0x30, oid, f(0xa0, ottetti)))))
	}
	der := busta(tlv, tlv(4, x))
	for nome, b := range map[string][]byte{
		"der": der, "blocchi": busta(indef, indef(0x24, tlv(4, x[:500]), tlv(4, x[500:]))),
		"doppia firma": busta(tlv, tlv(4, der)), "base64": []byte(base64.StdEncoding.EncodeToString(der)), "xml non firmato": x,
	} {
		g, err := contenutoP7M(b)
		if err != nil || !bytes.Equal(g, x) {
			t.Errorf("%s: %v", nome, err)
		}
	}
	for i := range 200 { // file tronchi: errore, mai un blocco del programma
		if _, err := contenutoP7M(der[:i]); err == nil {
			t.Errorf("accettata una busta di %d byte", i)
		}
	}
}

func FuzzP7M(f *testing.F) {
	f.Add([]byte{0x30, 0x80, 0, 0})
	f.Fuzz(func(t *testing.T, b []byte) { contenutoP7M(b) })
}

func TestProtocolli(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Verdi","piva":"12345678903"}`)
	fatt := func(num, data string) []byte {
		x := bytes.Replace(xmlDi("TD01", "UTF-8", "à"), []byte("15/A"), []byte(num), 1)
		return bytes.Replace(x, []byte("2026-02-10"), []byte(data), 1)
	}
	importa := func(registrata string, f ...[]byte) string {
		var zb bytes.Buffer
		z := zip.NewWriter(&zb)
		for i, d := range f {
			w, _ := z.Create(string(rune('a'+i)) + ".xml")
			w.Write(d)
		}
		z.Close()
		_, b := p.file("/api/importa", "f.zip", zb.Bytes(), "registrata", registrata)
		return string(b)
	}
	stato := func() string {
		r, err := a.righe("SELECT numero,protocollo,annullata FROM fatture ORDER BY registrata,protocollo")
		if err != nil {
			t.Fatal(err)
		}
		var v []string
		for _, x := range r {
			s := fmt.Sprint(x["numero"], "=", x["protocollo"])
			if x["annullata"] == int64(1) {
				s += "x"
			}
			v = append(v, s)
		}
		return strings.Join(v, " ")
	}
	uguale := func(v string) {
		t.Helper()
		if g := stato(); g != v {
			t.Errorf("protocolli %q invece di %q", g, v)
		}
	}
	// L'ordine è quello delle date, non quello dei file.
	importa("2026-03-31", fatt("B", "2026-03-10"), fatt("A", "2026-03-01"))
	uguale("A=1 B=2")
	p.ok("POST", "/api/numerazione", `{"cliente_id":1,"verso":"ricevuta","anno":"2026","iniziale":120}`)
	uguale("A=120 B=121")
	importa("2026-04-30", fatt("C", "2026-04-01"))
	uguale("A=120 B=121 C=122")
	if b := importa("2026-04-01", fatt("D", "2026-03-02")); !strings.Contains(b, "registrate dopo questa data (ultima: 30/04/2026)") {
		t.Error(b)
	}
	if b := importa("2026-05-01", fatt("D", "2026-06-02")); !strings.Contains(b, "successiva alla data di registrazione") {
		t.Error(b)
	}
	// L'ultima si elimina e libera il numero; una intermedia resta come annullata e si può reimportare.
	p.ok("DELETE", "/api/dati/fatture/3", "")
	p.ok("DELETE", "/api/dati/fatture/2", "")
	uguale("A=120x B=121")
	importa("2026-05-31", fatt("A", "2026-03-01"))
	uguale("A=120x B=121 A=122")
	// L'anno nuovo riparte da 1.
	importa("2027-01-15", fatt("E", "2026-12-28"))
	uguale("A=120x B=121 A=122 E=1")

	// Numeri e date decisi a mano: tutto insieme oppure niente.
	manda := func(manuale, numeri string) (int, string) {
		c, b := p.json("POST", "/api/protocolli", `{"cliente_id":1,"verso":"ricevuta","anno":"2026","manuale":`+manuale+`,"numeri":[`+numeri+`]}`)
		return c, string(b)
	}
	x := func(id, n int, data string) string {
		return fmt.Sprintf(`{"id":%d,"protocollo":%d,"registrata":"%s"}`, id, n, data)
	}
	if c, b := manda("null", x(1, 5, "2026-03-31")+","+x(3, 4, "2026-04-02")); c != 200 {
		t.Error(b)
	}
	uguale("B=5 A=120x A=4 E=1")
	for corpo, atteso := range map[string]string{
		x(1, 4, "2026-03-31"):                               "il protocollo 4 è usato da più fatture",
		x(1, 9, "2026-03-31") + "," + x(3, 9, "2026-04-02"): "il protocollo 9 è usato da più fatture",
		x(1, -1, "2026-03-31"):                              "maggiore di zero",
		x(1, 9, "2027-01-01"):                               "deve essere del 2026",
		x(1, 9, "2026-03-09"):                               "prima della data della fattura",
		x(1, 9, "2026-02-31"):                               "deve essere del 2026",
		x(4, 9, "2026-03-31"):                               "cambiata nel frattempo",
		x(99, 9, "2026-03-31"):                              "cambiata nel frattempo",
	} {
		if c, b := manda("null", corpo); c != 400 || !strings.Contains(b, atteso) {
			t.Errorf("%s: %d %s", corpo, c, b)
		}
	}
	uguale("B=5 A=120x A=4 E=1")

	// Numerazione manuale: le nuove restano senza numero, in qualunque ordine di data, anche dopo un riavvio.
	if c, b := manda("true", ""); c != 200 {
		t.Error(b)
	}
	importa("2026-04-01", fatt("F", "2026-03-20"))
	uguale("B=5 A=120x F=<nil> A=4 E=1")
	if err := a.protocolla(); err != nil {
		t.Error(err)
	}
	uguale("B=5 A=120x F=<nil> A=4 E=1")
	if _, b := p.json("GET", "/api/originali/1", ""); !bytes.Contains(b, []byte("senza-numero-5-")) || !bytes.Contains(b, []byte("/00005-")) {
		t.Error("nomi dei file originali")
	}
	if c, b := manda("null", x(5, 6, "2026-05-20")); c != 200 {
		t.Error(b)
	}
	uguale("B=5 A=120x A=4 F=6 E=1")
	manda("null", x(5, 0, "2026-04-01"))
	uguale("B=5 A=120x F=<nil> A=4 E=1")
	// Tornando all'automatica riceve il numero dopo l'ultimo.
	manda("false", "")
	uguale("B=5 A=120x F=121 A=4 E=1")

	// La scelta generale vale per chi non ne ha una propria.
	p.ok("POST", "/api/impostazioni", `{"protocollo_manuale":"1"}`)
	importa("2026-06-01", fatt("G", "2026-03-20"))
	p.ok("DELETE", "/api/dati/fatture/6", "")
	if _, err := a.db.Exec("DELETE FROM parametri"); err != nil {
		t.Fatal(err)
	}
	importa("2026-06-01", fatt("H", "2026-03-20"))
	uguale("B=5 A=120x F=121 A=4 H=<nil> E=1")
	p.ok("POST", "/api/impostazioni", `{"protocollo_manuale":"0"}`)
	uguale("B=5 A=120x F=121 A=4 H=122 E=1")
	if c, _ := p.json("POST", "/api/impostazioni", `{"protocollo_manuale":"2"}`); c != 400 {
		t.Error("scelta non valida accettata")
	}
}

func TestAssociazioni(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Verdi","piva":"12345678903"}`)
	p.file("/api/importa", "a.xml", xmlDi("TD01", "UTF-8", "à"), "registrata", "2026-03-01")
	conta := func(q string, v int) {
		t.Helper()
		var n int
		if err := a.db.QueryRow("SELECT count(*) FROM " + q).Scan(&n); err != nil || n != v {
			t.Errorf("%s: %d invece di %d (%v)", q, n, v, err)
		}
	}
	diverse := `[{"id":1,"natura":"materiali","codice_iva":""},{"id":2,"natura":"laboratorio","codice_iva":""}]`
	if c, _ := p.json("POST", "/api/associa", `{"fattura_id":1,"ricorda":"fornitore","righe":`+diverse+`}`); c != 400 {
		t.Error("una regola unica con scelte diverse")
	}
	p.ok("POST", "/api/associa", `{"fattura_id":1,"ricorda":"una","righe":`+diverse+`}`)
	conta("mappature", 0)
	conta("righe WHERE natura<>''", 2)
	p.ok("POST", "/api/associa", `{"fattura_id":1,"ricorda":"descrizione","righe":`+diverse+`}`)
	conta("mappature WHERE fornitore='01234567897' AND descrizione='compositi lotto #'", 1)
	conta("righe WHERE natura<>''", 0)
	p.ok("POST", "/api/associa", `{"fattura_id":1,"ricorda":"fornitore","righe":[{"id":1,"natura":"materiali","codice_iva":"indetraibile"},{"id":2,"natura":"materiali","codice_iva":"indetraibile"}]}`)
	conta("mappature", 1)
	// Il pagamento diviso si salva tutto o per niente.
	buono := `{"cliente_id":1,"fattura_id":1,"data":"2026-03-05","verso":"uscita","descrizione":"x","categoria":"materiali","importo":100}`
	if c, _ := p.json("POST", "/api/pagamento", `[`+buono+`,{"cliente_id":1}]`); c != 400 {
		t.Error("movimento incompleto accettato")
	}
	conta("movimenti", 0)
	p.ok("POST", "/api/pagamento", `[`+buono+`,`+buono+`]`)
	conta("movimenti", 2)
}

func (p *prova) get(url string) *http.Response {
	r, _ := http.NewRequest("GET", p.srv.URL+url, nil)
	r.AddCookie(p.cookie)
	x, err := http.DefaultClient.Do(r)
	if err != nil {
		p.t.Fatal(err)
	}
	return x
}

func TestBanche(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Verdi"}`)
	p.ok("POST", "/api/dati/banche", `{"cliente_id":1,"nome":"Banca A","tipo":"banca","principale":true}`)
	p.ok("POST", "/api/dati/banche", `{"cliente_id":1,"nome":"Banca B","tipo":"banca","iban":"X"}`)
	p.ok("POST", "/api/dati/banche", `{"cliente_id":1,"nome":"POS","tipo":"pos"}`)
	p.ok("POST", "/api/dati/banche", `{"cliente_id":1,"nome":"Libera","tipo":"banca"}`)
	p.ok("POST", "/api/pagamento", `[{"cliente_id":1,"data":"2026-01-02","verso":"uscita","descrizione":"g","categoria":"personali","importo":100,"iva":0,"banca":3,"conto":"p.banca"}]`)
	p.ok("POST", "/api/scrittura", `{"id":0,"cliente_id":1,"data":"2026-01-03","descrizione":"s","tipo":"manuale","storno":false,"righe":[["p.b2",50],["p.banca",-50]]}`)
	for _, x := range []struct{ id, vuole string }{{"1", "principale"}, {"2", "usato"}, {"3", "usato"}, {"9", "non esiste"}} {
		if s, b := p.json("DELETE", "/api/dati/banche/"+x.id, ""); s != 400 || !strings.Contains(string(b), x.vuole) {
			t.Error(x.id, s, string(b))
		}
	}
	p.ok("DELETE", "/api/dati/banche/4", "")
	if s, _ := p.json("POST", "/api/dati/banche", `{"cliente_id":1,"nome":"Y","tipo":"altro"}`); s != 400 {
		t.Error("accettato un tipo sconosciuto", s)
	}
	p.ok("DELETE", "/api/dati/clienti/1", "")
	var n int
	if a.db.QueryRow("SELECT count(*) FROM banche").Scan(&n); n != 0 {
		t.Error("conti rimasti dopo l'eliminazione del cliente", n)
	}
}
