package main

import (
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"math"
	"math/big"
	"strconv"
	"strings"
)

type Parte struct {
	PIVA    string `xml:"DatiAnagrafici>IdFiscaleIVA>IdCodice"`
	CF      string `xml:"DatiAnagrafici>CodiceFiscale"`
	Regime  string `xml:"DatiAnagrafici>RegimeFiscale"`
	Azienda string `xml:"DatiAnagrafici>Anagrafica>Denominazione"`
	Nome    string `xml:"DatiAnagrafici>Anagrafica>Nome"`
	Cognome string `xml:"DatiAnagrafici>Anagrafica>Cognome"`
}

func (p Parte) Etichetta() string {
	if p.Azienda != "" {
		return strings.TrimSpace(p.Azienda)
	}
	return strings.TrimSpace(p.Cognome + " " + p.Nome)
}

func (p Parte) Codice() string {
	if p.PIVA != "" {
		return norm(p.PIVA)
	}
	return norm(p.CF)
}

type xmlFattura struct {
	XMLName  xml.Name
	Versione string `xml:"versione,attr"`
	Cedente  Parte  `xml:"FatturaElettronicaHeader>CedentePrestatore"`
	Cliente  Parte  `xml:"FatturaElettronicaHeader>CessionarioCommittente"`
	Corpi    []struct {
		Tipo   string `xml:"DatiGenerali>DatiGeneraliDocumento>TipoDocumento"`
		Data   string `xml:"DatiGenerali>DatiGeneraliDocumento>Data"`
		Numero string `xml:"DatiGenerali>DatiGeneraliDocumento>Numero"`
		Totale string `xml:"DatiGenerali>DatiGeneraliDocumento>ImportoTotaleDocumento"`
		Righe  []struct {
			Descrizione string `xml:"Descrizione"`
			Importo     string `xml:"PrezzoTotale"`
			Aliquota    string `xml:"AliquotaIVA"`
			Natura      string `xml:"Natura"`
		} `xml:"DatiBeniServizi>DettaglioLinee"`
		Ritenute []struct {
			Tipo    string `xml:"TipoRitenuta"`
			Importo string `xml:"ImportoRitenuta"`
		} `xml:"DatiGenerali>DatiGeneraliDocumento>DatiRitenuta"`
		Pagamenti []struct {
			Modalita string `xml:"ModalitaPagamento"`
			Scadenza string `xml:"DataScadenzaPagamento"`
		} `xml:"DatiPagamento>DettaglioPagamento"`
		Riepilogo []struct {
			Aliquota    string `xml:"AliquotaIVA"`
			Natura      string `xml:"Natura"`
			Esigibilita string `xml:"EsigibilitaIVA"`
			Imponibile  string `xml:"ImponibileImporto"`
			Imposta     string `xml:"Imposta"`
		} `xml:"DatiBeniServizi>DatiRiepilogo"`
	} `xml:"FatturaElettronicaBody"`
}

type Riga struct {
	Descrizione, NaturaIVA string
	Importo                int64
	Aliquota               float64
}

type Aliquota struct {
	Aliquota               float64
	NaturaIVA, Esigibilita string
	Imponibile, Imposta    int64
}

type Documento struct {
	Tipo, Data, Numero      string
	Ritenuta                int64 // solo ritenute d'acconto (RT01, RT02), non contributi
	Scadenza, Modalita      string
	Righe                   []Riga
	Aliquote                []Aliquota
	Imponibile, IVA, Totale int64
	Avviso                  string // incongruenza da far controllare
}

type Fattura struct {
	Cedente, Cessionario Parte
	Documenti            []Documento
}

func norm(s string) string { return strings.ToUpper(strings.Join(strings.Fields(s), "")) }

// centesimi converte un importo decimale XML senza passare dai float.
func centesimi(s string) (int64, error) {
	s = strings.TrimSpace(s)
	if !strings.Contains(s, ".") { // qualche programma scrive la virgola al posto del punto
		s = strings.Replace(s, ",", ".", 1)
	}
	r, ok := new(big.Rat).SetString(s)
	if !ok || strings.ContainsAny(s, "/eE") {
		return 0, fmt.Errorf("importo non valido: %q", s)
	}
	segno := int64(1)
	if r.Sign() < 0 {
		segno = -1
		r.Neg(r)
	}
	r.Mul(r, big.NewRat(100, 1)).Add(r, big.NewRat(1, 2))
	q := new(big.Int).Quo(r.Num(), r.Denom())
	if !q.IsInt64() || q.Int64() > 1e15 {
		return 0, errors.New("importo troppo grande")
	}
	return segno * q.Int64(), nil
}

func leggiFattura(dati []byte) (*Fattura, error) {
	dati = pulisciXML(dati)
	dec := xml.NewDecoder(bytes.NewReader(dati))
	dec.CharsetReader = giaUTF8
	var x xmlFattura
	if err := dec.Decode(&x); err != nil {
		return nil, errors.New("il file XML non è leggibile o è danneggiato")
	}
	if x.XMLName.Local == "FatturaElettronicaSemplificata" || strings.HasPrefix(x.Versione, "FSM") {
		return leggiSemplificata(dati)
	}
	if x.XMLName.Local != "FatturaElettronica" || len(x.Corpi) == 0 {
		return nil, errors.New("non è una fattura elettronica")
	}
	f := &Fattura{Cedente: x.Cedente, Cessionario: x.Cliente}
	for _, c := range x.Corpi {
		d := Documento{Tipo: strings.TrimSpace(c.Tipo), Numero: strings.TrimSpace(c.Numero), Data: strings.TrimSpace(c.Data)}
		if len(d.Data) > 10 {
			d.Data = d.Data[:10]
		}
		if !dataValida(d.Data) || d.Numero == "" {
			return nil, errors.New("numero o data della fattura mancanti o non validi")
		}
		for _, x := range c.Righe {
			i, err := centesimi(x.Importo)
			if err != nil {
				return nil, err
			}
			q, err := percento(x.Aliquota)
			if err != nil {
				return nil, err
			}
			if i != 0 { // le righe a zero sono solo descrittive
				d.Righe = append(d.Righe, Riga{strings.Join(strings.Fields(x.Descrizione), " "), strings.TrimSpace(x.Natura), i, q})
			}
		}
		for _, r := range c.Riepilogo {
			i, err := centesimi(r.Imponibile)
			if err != nil {
				return nil, err
			}
			v, err := centesimi(r.Imposta)
			if err != nil {
				return nil, err
			}
			d.Imponibile += i
			d.IVA += v
			q, err := percento(r.Aliquota)
			if err != nil {
				return nil, err
			}
			if q == 0 && v != 0 && i != 0 { // manca l'aliquota ma c'è l'imposta
				q = math.Round(math.Abs(float64(v)/float64(i)) * 100)
			}
			d.Aliquote = append(d.Aliquote, Aliquota{q, strings.TrimSpace(r.Natura), strings.TrimSpace(r.Esigibilita), i, v})
		}
		d.Totale = d.Imponibile + d.IVA
		if strings.TrimSpace(c.Totale) != "" {
			t, err := centesimi(c.Totale)
			if err != nil {
				return nil, err
			}
			// Il totale può comprendere bollo e arrotondamento, quindi si tollera una piccola differenza.
			if diff := abs(abs(t) - abs(d.Totale)); diff > 210 {
				d.Avviso = "il totale scritto nel file non corrisponde a imponibile più IVA"
			}
			d.Totale = t
		}
		for _, r := range c.Ritenute {
			if r.Tipo == "RT01" || r.Tipo == "RT02" {
				i, err := centesimi(r.Importo)
				if err != nil {
					return nil, err
				}
				d.Ritenuta += i
			}
		}
		for _, p := range c.Pagamenti {
			s := strings.TrimSpace(p.Scadenza)
			if len(s) > 10 {
				s = s[:10]
			}
			if dataValida(s) && (d.Scadenza == "" || s < d.Scadenza) {
				d.Scadenza = s
			}
			if d.Modalita == "" {
				d.Modalita = strings.TrimSpace(p.Modalita)
			}
		}
		// Le note di credito riducono i totali, qualunque segno abbia usato chi le ha emesse.
		if d.Tipo == "TD04" || d.Tipo == "TD08" {
			d.Imponibile, d.IVA, d.Totale = -abs(d.Imponibile), -abs(d.IVA), -abs(d.Totale)
			d.Ritenuta = -abs(d.Ritenuta)
			if s := sommaAliquote(d.Aliquote); s > 0 {
				for i := range d.Aliquote {
					d.Aliquote[i].Imponibile, d.Aliquote[i].Imposta = -d.Aliquote[i].Imponibile, -d.Aliquote[i].Imposta
				}
			}
			somma := int64(0)
			for _, r := range d.Righe {
				somma += r.Importo
			}
			for i := range d.Righe {
				if somma > 0 {
					d.Righe[i].Importo = -d.Righe[i].Importo
				}
			}
		}
		if len(d.Righe) == 0 {
			d.Righe = []Riga{{"Fattura " + d.Numero, "", d.Totale, 0}}
		}
		f.Documenti = append(f.Documenti, d)
	}
	return f, nil
}

func percento(s string) (float64, error) {
	s = strings.Replace(strings.TrimSpace(s), ",", ".", 1)
	if s == "" {
		return 0, nil
	}
	q, err := strconv.ParseFloat(s, 64)
	if err != nil || !(q >= 0 && q <= 100) {
		return 0, errors.New("aliquota IVA non valida")
	}
	return q, nil
}

func sommaAliquote(v []Aliquota) (t int64) {
	for _, a := range v {
		t += a.Imponibile + a.Imposta
	}
	return
}

type parteSemplice struct {
	PIVA    string `xml:"IdFiscaleIVA>IdCodice"`
	CF      string `xml:"CodiceFiscale"`
	Azienda string `xml:"Denominazione"`
	Nome    string `xml:"Nome"`
	Cognome string `xml:"Cognome"`
	Regime  string `xml:"RegimeFiscale"`
}

// leggiSemplificata legge il tracciato FSM10, dove gli importi comprendono già l'IVA.
func leggiSemplificata(dati []byte) (*Fattura, error) {
	var x struct {
		Cedente parteSemplice `xml:"FatturaElettronicaHeader>CedentePrestatore"`
		Codici  parteSemplice `xml:"FatturaElettronicaHeader>CessionarioCommittente>IdentificativiFiscali"`
		Altri   parteSemplice `xml:"FatturaElettronicaHeader>CessionarioCommittente>AltriDatiIdentificativi"`
		Corpi   []struct {
			Tipo   string `xml:"DatiGenerali>DatiGeneraliDocumento>TipoDocumento"`
			Data   string `xml:"DatiGenerali>DatiGeneraliDocumento>Data"`
			Numero string `xml:"DatiGenerali>DatiGeneraliDocumento>Numero"`
			Beni   []struct {
				Descrizione string `xml:"Descrizione"`
				Importo     string `xml:"Importo"`
				Imposta     string `xml:"DatiIVA>Imposta"`
				Aliquota    string `xml:"DatiIVA>Aliquota"`
				Natura      string `xml:"Natura"`
			} `xml:"DatiBeniServizi"`
		} `xml:"FatturaElettronicaBody"`
	}
	dec := xml.NewDecoder(bytes.NewReader(dati))
	dec.CharsetReader = giaUTF8
	if err := dec.Decode(&x); err != nil || len(x.Corpi) == 0 {
		return nil, errors.New("fattura semplificata non leggibile")
	}
	f := &Fattura{Cedente: Parte{PIVA: x.Cedente.PIVA, CF: x.Cedente.CF, Regime: x.Cedente.Regime, Azienda: x.Cedente.Azienda, Nome: x.Cedente.Nome, Cognome: x.Cedente.Cognome},
		Cessionario: Parte{PIVA: x.Codici.PIVA, CF: x.Codici.CF, Azienda: x.Altri.Azienda, Nome: x.Altri.Nome, Cognome: x.Altri.Cognome}}
	for _, c := range x.Corpi {
		d := Documento{Tipo: strings.TrimSpace(c.Tipo), Numero: strings.TrimSpace(c.Numero), Data: strings.TrimSpace(c.Data)}
		if !dataValida(d.Data) || d.Numero == "" || len(c.Beni) == 0 {
			return nil, errors.New("fattura semplificata incompleta")
		}
		for _, b := range c.Beni {
			lordo, err := centesimi(b.Importo)
			if err != nil {
				return nil, err
			}
			var q float64
			var iva int64
			if strings.TrimSpace(b.Aliquota) != "" {
				if q, err = percento(b.Aliquota); err != nil {
					return nil, err
				}
				iva = int64(math.Round(float64(lordo) * q / (100 + q)))
			}
			if strings.TrimSpace(b.Imposta) != "" {
				if iva, err = centesimi(b.Imposta); err != nil {
					return nil, err
				}
				if q == 0 && lordo != iva { // è indicata solo l'imposta: si ricava l'aliquota
					q = math.Round(float64(iva) / float64(lordo-iva) * 100)
				}
			}
			if d.Tipo == "TD08" {
				lordo, iva = -abs(lordo), -abs(iva)
			}
			d.Imponibile, d.IVA, d.Totale = d.Imponibile+lordo-iva, d.IVA+iva, d.Totale+lordo
			d.Righe = append(d.Righe, Riga{strings.Join(strings.Fields(b.Descrizione), " "), strings.TrimSpace(b.Natura), lordo - iva, q})
			d.Aliquote = append(d.Aliquote, Aliquota{q, strings.TrimSpace(b.Natura), "", lordo - iva, iva})
		}
		f.Documenti = append(f.Documenti, d)
	}
	return f, nil
}

func abs(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}
