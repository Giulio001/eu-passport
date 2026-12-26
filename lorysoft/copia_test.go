package main

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestSuperate(t *testing.T) {
	var nomi []string
	for d := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC); d.Before(time.Date(2026, 12, 27, 0, 0, 0, 0, time.UTC)); d = d.AddDate(0, 0, 1) {
		nomi = append(nomi, "LorySoft "+d.Format("2006-01-02")+".zip")
	}
	altri := []string{"foto.zip", "LorySoft.zip", "LorySoft 2025-01-01 copia mia.zip", "LorySoft 2025-01-01 120000 prima del ripristino.zip"}
	via := superate(append(altri, nomi...))
	for _, n := range altri {
		if slices.Contains(via, n) {
			t.Error("eliminato un file non suo: ", n)
		}
	}
	var resta []string
	for _, n := range nomi {
		if !slices.Contains(via, n) {
			resta = append(resta, n[9:19])
		}
	}
	// Ultimo giorno di ogni mese da dicembre 2025 a novembre 2026, più gli ultimi 14 giorni.
	if len(resta) != 26 || resta[0] != "2025-12-31" || resta[2] != "2026-02-28" || resta[12] != "2026-12-13" || resta[25] != "2026-12-26" {
		t.Error(len(resta), resta)
	}
	if v := superate(nomi[:10]); len(v) != 0 {
		t.Error("poche copie: non va eliminato niente", v)
	}
}

func TestQuandoCopiare(t *testing.T) {
	ora := time.Date(2026, 12, 26, 15, 0, 0, 0, time.Local)
	for i, x := range []struct {
		s statoCopia
		v bool
	}{
		{statoCopia{}, true}, {statoCopia{Ultima: ora.Add(-59 * time.Minute)}, false}, {statoCopia{Ultima: ora.Add(-61 * time.Minute)}, true},
		{statoCopia{Ultima: ora.AddDate(0, 0, -1)}, true}, {statoCopia{Ultima: ora.Add(-2 * time.Hour), Durata: 600}, false},
		{statoCopia{Errore: "x", Provata: ora.Add(-4 * time.Minute)}, false}, {statoCopia{Errore: "x", Provata: ora.Add(-6 * time.Minute)}, true},
	} {
		if x.s.tocca(ora) != x.v {
			t.Error("caso", i)
		}
	}
}

func TestCopiaAutomatica(t *testing.T) {
	dir, fuori := t.TempDir(), t.TempDir()
	p, a := nuova(t, dir)
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Prima"}`)
	p.file("/api/carica", "nota.pdf", []byte("%PDF contenuto"), "cliente_id", "1")
	oggi := "LorySoft " + time.Now().Format("2006-01-02") + ".zip"
	c := filepath.Join(fuori, cartellaCopie)
	js := func(s string) string { return fmt.Sprintf(`{"dir":%q}`, s) }

	if a.daCopiare() {
		t.Error("senza cartella non si copia")
	}
	for _, x := range []string{dir, filepath.Join(dir, "documenti"), filepath.Join(fuori, "manca"), "relativa"} {
		if n, _ := p.json("POST", "/api/copia", js(x)); n != 400 {
			t.Error("cartella accettata: ", x)
		}
	}
	p.ok("POST", "/api/copia", js(fuori))
	if err := controllaZip(filepath.Join(c, oggi), 1); err != nil {
		t.Fatal(err)
	}
	if a.daCopiare() {
		t.Error("niente di nuovo, ma vuole copiare")
	}
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Seconda"}`)
	if !a.daCopiare() {
		t.Error("modifica non vista")
	}
	os.WriteFile(filepath.Join(c, "tesi.zip"), []byte("mia"), 0o600)
	if b := p.ok("POST", "/api/esci", `{}`); !strings.Contains(string(b), `"copia":"ok"`) || a.daCopiare() {
		t.Error("copia alla chiusura: ", string(b))
	}

	// Chiavetta staccata: errore chiaro, nessuna cartella creata, poi si riprende.
	os.Rename(c, c+"-via")
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Terza"}`)
	if n, b := p.json("POST", "/api/copia/ora", `{}`); n != 400 || !strings.Contains(string(b), "non si trova") {
		t.Error(n, string(b))
	}
	if _, err := os.Stat(c); err == nil {
		t.Error("ha creato la cartella sul disco sbagliato")
	}
	if b := p.ok("GET", "/api/tutto", ""); !strings.Contains(string(b), "non si trova") {
		t.Error("l'errore non arriva all'interfaccia")
	}
	if b := p.ok("POST", "/api/esci", `{}`); !strings.Contains(string(b), "errore_copia") {
		t.Error("la chiusura tace l'errore: ", string(b))
	}
	os.Rename(c+"-via", c)
	p.ok("POST", "/api/copia/ora", `{}`)
	copia, _ := os.ReadFile(filepath.Join(c, oggi))
	if v, _ := filepath.Glob(filepath.Join(c, "*")); len(v) != 2 {
		t.Error("file rimasti: ", v)
	}
	if v, _ := filepath.Glob(filepath.Join(dir, "copia-*")); len(v) != 0 {
		t.Error("cartelle temporanee rimaste: ", v)
	}

	// Ripristino: tornano i dati della copia, la scelta resta e la copia di oggi si conserva a parte.
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Quarta"}`)
	if n, b := p.file("/api/ripristina", "x.zip", copia); n != 200 {
		t.Fatal(string(b))
	}
	p.ok("POST", "/api/esci", `{}`)
	p.srv.Close()
	a.db.Close()
	b, err := apri(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer b.db.Close()
	var n int
	b.db.QueryRow("SELECT count(*) FROM clienti").Scan(&n)
	if n != 3 || b.leggiCopia().Dir != c || !b.daCopiare() {
		t.Error("dopo il ripristino: ", n, b.leggiCopia(), b.daCopiare())
	}
	if err := b.eseguiCopia(); err != nil {
		t.Fatal(err)
	}
	if v, _ := filepath.Glob(filepath.Join(c, "*prima del ripristino.zip")); len(v) != 1 {
		t.Error("copia precedente persa")
	}
	if s, _ := os.ReadFile(filepath.Join(c, "tesi.zip")); string(s) != "mia" {
		t.Error("ha toccato un file non suo")
	}
	if err := b.scegliCopia(""); err != nil || b.daCopiare() || b.eseguiCopia() == nil {
		t.Error("non si disattiva")
	}
}

func TestCartelle(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	d := t.TempDir()
	os.Mkdir(filepath.Join(d, "Mia è"), 0o700)
	os.Mkdir(filepath.Join(d, ".nascosta"), 0o700)
	os.WriteFile(filepath.Join(d, "file.txt"), nil, 0o600)
	b := string(p.ok("GET", "/api/cartelle?dir="+d, ""))
	if !strings.Contains(b, "Mia è") || strings.Contains(b, "nascosta") || strings.Contains(b, "file.txt") {
		t.Error(b)
	}
	if n, _ := p.json("GET", "/api/cartelle?dir="+d+"/manca", ""); n != 400 {
		t.Error("cartella inesistente")
	}
	p.ok("GET", "/api/cartelle", "")
}

func TestAzzera(t *testing.T) {
	dir, fuori := t.TempDir(), t.TempDir()
	p, a := nuova(t, dir)
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	if s, _ := p.json("POST", "/api/azzera", `{"password":"una frase lunga"}`); s == 200 {
		t.Error("archivio già vuoto: deve dirlo")
	}
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Prima"}`)
	p.ok("POST", "/api/dati/movimenti", `{"cliente_id":1,"data":"2026-01-02","verso":"uscita","descrizione":"x","categoria":"affitto","importo":100}`)
	p.ok("POST", "/api/dati/scadenze", `{"cliente_id":1,"titolo":"x","data":"2026-01-02"}`)
	p.ok("POST", "/api/parametro", `{"cliente_id":1,"anno":"2026","chiave":"credito","valore":"5"}`)
	p.ok("POST", "/api/impostazioni", `{"studio_nome":"Studio X"}`)
	p.ok("POST", "/api/proroga", `{"chiave":"c-1","titolo":"P","data":"2026-08-20"}`)
	if err := os.WriteFile(filepath.Join(dir, "documenti", "doc-1.pdf"), []byte("ciao"), 0o600); err != nil {
		t.Fatal(err)
	}
	p.ok("POST", "/api/copia", fmt.Sprintf(`{"dir":%q}`, fuori))
	conta := func(tab string) (n int) {
		if err := a.db.QueryRow("SELECT count(*) FROM " + tab).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return
	}
	for _, pw := range []string{`{"password":"sbagliata1"}`, `{}`} {
		if s, _ := p.json("POST", "/api/azzera", pw); s == 200 || conta("clienti") != 1 || conta("movimenti") != 1 {
			t.Fatal("senza password giusta non si cancella niente")
		}
	}
	p.ok("POST", "/api/azzera", `{"password":"una frase lunga"}`)
	for _, tab := range []string{"clienti", "movimenti", "scadenze", "parametri", "fatture", "righe"} {
		if conta(tab) != 0 {
			t.Error("resta qualcosa in", tab)
		}
	}
	if f, _ := os.ReadDir(filepath.Join(dir, "documenti")); len(f) != 0 {
		t.Error("documenti rimasti")
	}
	if i, err := a.impostazioni(); err != nil || i["studio_nome"] != "Studio X" || conta("proroghe") != 1 {
		t.Error("le impostazioni devono restare", i, err)
	}
	z, _ := filepath.Glob(filepath.Join(dir, "LorySoft * prima del reset.zip"))
	if len(z) != 1 || controllaZip(z[0], 1) != nil {
		t.Fatal("manca la copia di prima", z)
	}
	// La copia automatica di oggi, con i dati di prima, resta accanto a quella nuova.
	p.ok("POST", "/api/copia/ora", "")
	p.ok("POST", "/api/copia/ora", "")
	v, _ := os.ReadDir(filepath.Join(fuori, cartellaCopie))
	if len(v) != 2 || !strings.HasSuffix(v[0].Name(), "prima del reset.zip") {
		t.Error("copie automatiche", v)
	}
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Dopo"}`)
}
