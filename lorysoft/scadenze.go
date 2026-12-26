package main

import (
	"fmt"
	"sort"
	"time"
)

// Proposta è una scadenza calcolata, da confermare prima di essere salvata.
type Proposta struct {
	ClienteID int64  `json:"cliente_id"`
	Chiave    string `json:"chiave"`
	Titolo    string `json:"titolo"`
	Data      string `json:"data"`
}

type Cliente struct {
	ID                                   int64
	Tipo, Regime, Dichiarazione, Periodo string
	IMU, Sostituto, INPSFissi, Dentista  bool
}

func giorno(a int, m time.Month, g int) time.Time { return time.Date(a, m, g, 0, 0, 0, 0, time.UTC) }

// pasqua usa l'algoritmo gregoriano anonimo.
func pasqua(a int) time.Time {
	b, c := a/100, a%100
	h := (19*(a%19) + b - b/4 - (b-(b+8)/25+1)/3 + 15) % 30
	l := (32 + 2*(b%4) + 2*(c/4) - h - c%4) % 7
	m := (a%19 + 11*h + 22*l) / 451
	n := h + l - 7*m + 114
	return giorno(a, time.Month(n/31), n%31+1)
}

func festivo(d time.Time) bool {
	if d.Weekday() == time.Saturday || d.Weekday() == time.Sunday {
		return true
	}
	switch d.Format("01-02") {
	case "01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26":
		return true
	case "10-04": // San Francesco, festa nazionale dal 2026
		return d.Year() >= 2026
	}
	return d.Equal(pasqua(d.Year()).AddDate(0, 0, 1))
}

// lavorativo sposta sabati e festivi al primo giorno lavorativo successivo.
func lavorativo(d time.Time) time.Time {
	for festivo(d) {
		d = d.AddDate(0, 0, 1)
	}
	return d
}

// proponi elenca gli adempimenti ordinari che cadono nell'anno indicato.
// Non considera proroghe, rateizzazioni o esercizi non solari.
func proponi(c Cliente, anno int) []Proposta {
	var out []Proposta
	add := func(codice, titolo string, m time.Month, g int) {
		out = append(out, Proposta{c.ID, fmt.Sprintf("%d-%s", anno, codice), titolo,
			lavorativo(giorno(anno, m, g)).Format("2006-01-02")})
	}
	prec := anno - 1
	mesi := [...]string{"", "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"}
	mensile := func(codice, titolo string) {
		for m := time.January; m <= time.December; m++ {
			g := 16
			if m == time.August {
				g = 20
			}
			rif, a := int(m)-1, anno
			if rif == 0 {
				rif, a = 12, prec
			}
			add(fmt.Sprintf("%s-%02d", codice, m), fmt.Sprintf("%s %s %d", titolo, mesi[rif], a), m, g)
		}
	}
	dich := c.Dichiarazione
	if c.Tipo != "privato" {
		dich = "redditi"
	}
	switch dich {
	case "730":
		add("730", fmt.Sprintf("Invio 730 (redditi %d)", prec), 9, 30)
	case "redditi":
		add("saldo", fmt.Sprintf("Imposte: saldo %d e primo acconto %d", prec, anno), 6, 30)
		add("redditi", fmt.Sprintf("Invio modello Redditi (redditi %d)", prec), 10, 31)
		add("acconto2", fmt.Sprintf("Imposte: secondo acconto %d", anno), 11, 30)
	}
	if c.IMU {
		add("imu1", "IMU acconto", 6, 16)
		add("imu2", "IMU saldo", 12, 16)
	}
	if c.Tipo == "privato" {
		return out
	}
	if c.Dentista {
		add("sts", fmt.Sprintf("Tessera Sanitaria: invio spese sanitarie %d", prec), 1, 31)
		if c.Tipo == "ditta" {
			// Per i termini ENPAM lo slittamento non è garantito: si propone la data più prudente.
			for _, e := range []struct {
				k, t string
				m    time.Month
				g    int
			}{{"enpama", "ENPAM: Quota A", 4, 30}, {"enpamd", fmt.Sprintf("ENPAM: Modello D (redditi %d)", prec), 7, 31}, {"enpamb", "ENPAM: Quota B", 10, 31}} {
				out = append(out, Proposta{c.ID, fmt.Sprintf("%d-%s", anno, e.k), e.t + " (verificare il calendario ENPAM)", giorno(anno, e.m, e.g).Format("2006-01-02")})
			}
		}
	}
	if c.INPSFissi {
		add("inps4", fmt.Sprintf("INPS artigiani/commercianti: 4ª rata %d", prec), 2, 16)
		add("inps1", fmt.Sprintf("INPS artigiani/commercianti: 1ª rata %d", anno), 5, 16)
		add("inps2", fmt.Sprintf("INPS artigiani/commercianti: 2ª rata %d", anno), 8, 20)
		add("inps3", fmt.Sprintf("INPS artigiani/commercianti: 3ª rata %d", anno), 11, 16)
	}
	if c.Regime != "forfettario" && c.Periodo != "" {
		if c.Periodo == "mensile" {
			mensile("iva", "IVA mensile")
		} else {
			add("ivat1", fmt.Sprintf("IVA 1° trimestre %d", anno), 5, 16)
			add("ivat2", fmt.Sprintf("IVA 2° trimestre %d", anno), 8, 20)
			add("ivat3", fmt.Sprintf("IVA 3° trimestre %d", anno), 11, 16)
		}
		add("ivasaldo", fmt.Sprintf("IVA: saldo annuale %d", prec), 3, 16)
		// Il giorno zero di marzo è l'ultimo di febbraio.
		add("lipe4", fmt.Sprintf("LIPE 4° trimestre %d (se non compresa nella dichiarazione IVA)", prec), 3, 0)
		add("lipe1", fmt.Sprintf("LIPE 1° trimestre %d", anno), 5, 31)
		add("lipe2", fmt.Sprintf("LIPE 2° trimestre %d", anno), 9, 30)
		add("lipe3", fmt.Sprintf("LIPE 3° trimestre %d", anno), 11, 30)
		add("ivadich", fmt.Sprintf("Dichiarazione IVA annuale %d", prec), 4, 30)
		add("ivaacc", fmt.Sprintf("Acconto IVA %d", anno), 12, 27)
	}
	if c.Tipo != "ditta" { // le persone fisiche sono escluse dall'IRAP
		add("irap", fmt.Sprintf("Dichiarazione IRAP (anno %d)", prec), 10, 31)
	}
	if c.Sostituto {
		mensile("rit", "F24 ritenute")
		add("cu", fmt.Sprintf("Certificazione Unica (redditi %d): consegna e invio", prec), 3, 16)
		add("cuaut", fmt.Sprintf("Certificazione Unica (redditi %d): invio per professionisti e provvigioni", prec), 4, 30)
		add("770", fmt.Sprintf("Modello 770 (anno %d)", prec), 10, 31)
	}
	if c.Tipo == "societa_capitali" {
		add("libri", "Tassa annuale libri sociali", 3, 16)
		add("bilancio", fmt.Sprintf("Approvazione bilancio %d (termine ordinario di 120 giorni)", prec), 4, 30)
		add("deposito", fmt.Sprintf("Deposito bilancio %d (30 giorni dall'approvazione: verificare)", prec), 5, 30)
	}
	return out
}

// regole elenca, senza doppioni, tutte le scadenze conosciute per un anno.
func regole(anno int) []Proposta {
	viste := map[string]bool{}
	out := []Proposta{}
	for _, c := range []Cliente{
		{Tipo: "privato", Dichiarazione: "730", IMU: true},
		{Tipo: "ditta", Regime: "ordinaria", Periodo: "mensile", Sostituto: true, INPSFissi: true, Dentista: true},
		{Tipo: "societa_capitali", Regime: "ordinaria", Periodo: "trimestrale"},
	} {
		for _, p := range proponi(c, anno) {
			if !viste[p.Chiave] {
				viste[p.Chiave] = true
				out = append(out, p)
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Data < out[j].Data })
	return out
}
