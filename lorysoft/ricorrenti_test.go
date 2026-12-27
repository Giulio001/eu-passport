package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"
)

func TestRicorrenti(t *testing.T) {
	p, a := nuova(t, t.TempDir())
	defer a.db.Close()
	defer p.srv.Close()
	p.ok("POST", "/api/accesso", `{"password":"una frase lunga"}`)
	p.ok("POST", "/api/dati/clienti", `{"tipo":"ditta","nome":"Studio Prova"}`)
	conta := func(q string) (n int) {
		if err := a.db.QueryRow(q).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return
	}
	voce := func(mese, imp string) string {
		return fmt.Sprintf(`{"ric":"abc","anno":"2026","mese":"%s","movimento":{"data":"2026-%s-05","verso":"uscita","descrizione":"Affitto","categoria":"affitto","importo":%s,"iva":0}}`, mese, mese, imp)
	}
	invia := func(voci ...string) (int, []byte) {
		return p.json("POST", "/api/ricorrenti", `{"cliente_id":1,"voci":[`+strings.Join(voci, ",")+`]}`)
	}
	p.ok("POST", "/api/parametro", `{"cliente_id":1,"anno":"0000","chiave":"ric-abc","valore":"{}"}`)
	p.ok("POST", "/api/parametro", `{"cliente_id":1,"anno":"0000","chiave":"ric-abcd","valore":"{}"}`)
	c, corpo := invia(voce("01", "80000"), voce("02", "80000"))
	var ids []int64
	if json.Unmarshal(corpo, &ids); c != 200 || len(ids) != 2 {
		t.Fatalf("registrazione: %d %s", c, corpo)
	}
	// Un mese già segnato o un movimento non valido fermano tutto il gruppo.
	if c, _ := invia(voce("03", "80000"), voce("02", "80000")); c != 400 {
		t.Fatal("mese doppio accettato")
	}
	if c, _ := invia(voce("03", "80000"), voce("04", `"x"`)); c != 400 {
		t.Fatal("importo non valido accettato")
	}
	if c, _ := invia(voce("13", "1")); c != 400 {
		t.Fatal("mese 13 accettato")
	}
	if m, s := conta("SELECT count(*) FROM movimenti"), conta("SELECT count(*) FROM parametri WHERE chiave LIKE 'ric-abc-%'"); m != 2 || s != 2 {
		t.Fatalf("movimenti %d, segni %d", m, s)
	}
	// Dieci conferme insieme dello stesso mese: ne passa una.
	var g sync.WaitGroup
	for range 10 {
		g.Go(func() { invia(voce("05", "80000")) })
	}
	g.Wait()
	if n := conta("SELECT count(*) FROM movimenti WHERE data='2026-05-05'"); n != 1 {
		t.Fatalf("stesso mese registrato %d volte", n)
	}
	ann := fmt.Sprintf(`{"cliente_id":1,"annulla":true,"voci":[{"ric":"abc","anno":"2026","mese":"01","id":%d}]}`, ids[0])
	p.ok("POST", "/api/ricorrenti", ann)
	if c, _ := p.json("POST", "/api/ricorrenti", ann); c != 400 {
		t.Fatal("annullata due volte")
	}
	if n := conta("SELECT count(*) FROM movimenti"); n != 2 {
		t.Fatalf("dopo l'annullo %d movimenti", n)
	}
	// Eliminato il movimento dalla prima nota, il mese si può registrare di nuovo, una volta sola.
	p.ok("DELETE", fmt.Sprintf("/api/dati/movimenti/%d", ids[1]), "")
	if c, corpo := invia(voce("02", "80000")); c != 200 {
		t.Fatalf("mese non più registrabile: %d %s", c, corpo)
	}
	if c, _ := invia(voce("02", "80000")); c != 400 {
		t.Fatal("mese registrato due volte dopo l'eliminazione")
	}
	p.ok("POST", "/api/ricorrenti", `{"cliente_id":1,"elimina":"abc"}`)
	if n, m := conta("SELECT count(*) FROM parametri WHERE chiave LIKE 'ric-%'"), conta("SELECT count(*) FROM movimenti"); n != 1 || m != 2 {
		t.Fatalf("dopo l'eliminazione %d parametri e %d movimenti", n, m)
	}
}
