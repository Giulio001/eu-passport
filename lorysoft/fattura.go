package main

import (
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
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
		Riepilogo []struct {
			Imponibile string `xml:"ImponibileImporto"`
			Imposta    string `xml:"Imposta"`
		} `xml:"DatiBeniServizi>DatiRiepilogo"`
	} `xml:"FatturaElettronicaBody"`
}

type Riga struct {
	Descrizione, NaturaIVA string
	Importo                int64
	Aliquota               float64
}

type Documento struct {
	Tipo, Data, Numero      string
	Righe                   []Riga
	Imponibile, IVA, Totale int64
}

type Fattura struct {
	Cedente, Cessionario Parte
	Documenti            []Documento
}

func norm(s string) string { return strings.ToUpper(strings.Join(strings.Fields(s), "")) }

// centesimi converte un importo decimale XML senza passare dai float.
func centesimi(s string) (int64, error) {
	s = strings.TrimSpace(s)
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
	dec := xml.NewDecoder(bytes.NewReader(dati))
	dec.CharsetReader = func(nome string, r io.Reader) (io.Reader, error) {
		switch strings.ToLower(nome) {
		case "utf-8", "us-ascii":
			return r, nil
		case "iso-8859-1", "iso-8859-15", "windows-1252", "latin1":
			b, err := io.ReadAll(r)
			if err != nil {
				return nil, err
			}
			runes := make([]rune, len(b))
			for i, c := range b {
				runes[i] = rune(c)
			}
			return strings.NewReader(string(runes)), nil
		}
		return nil, fmt.Errorf("codifica %s non supportata", nome)
	}
	var x xmlFattura
	if err := dec.Decode(&x); err != nil {
		return nil, errors.New("il file XML non è leggibile o è danneggiato")
	}
	if x.XMLName.Local == "FatturaElettronicaSemplificata" || strings.HasPrefix(x.Versione, "FSM") {
		return nil, errors.New("fattura semplificata: formato non ancora supportato")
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
			q, err := strconv.ParseFloat(strings.TrimSpace(x.Aliquota), 64)
			if err != nil || !(q >= 0 && q <= 100) {
				return nil, errors.New("aliquota IVA di una riga non valida")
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
		}
		d.Totale = d.Imponibile + d.IVA
		if strings.TrimSpace(c.Totale) != "" {
			t, err := centesimi(c.Totale)
			if err != nil {
				return nil, err
			}
			d.Totale = t
		}
		// Le note di credito riducono i totali, qualunque segno abbia usato chi le ha emesse.
		if d.Tipo == "TD04" || d.Tipo == "TD08" {
			d.Imponibile, d.IVA, d.Totale = -abs(d.Imponibile), -abs(d.IVA), -abs(d.Totale)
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

func abs(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}
