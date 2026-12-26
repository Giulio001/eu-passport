package main

import (
	"bytes"
	"encoding/xml"
	"strings"
)

// Dati della fattura mostrati a richiesta. Si rileggono dal file originale: non servono ai calcoli.
type dettagli struct {
	Sede     string          `json:"sede"`
	Corpi    []corpoDettagli `json:"corpi"`
	Allegati []allegato      `json:"allegati"`
}

type corpoDettagli struct {
	Numero         string   `xml:"DatiGenerali>DatiGeneraliDocumento>Numero" json:"numero"`
	Data           string   `xml:"DatiGenerali>DatiGeneraliDocumento>Data" json:"data"`
	Causali        []string `xml:"DatiGenerali>DatiGeneraliDocumento>Causale" json:"causali"`
	Bollo          string   `xml:"DatiGenerali>DatiGeneraliDocumento>DatiBollo>ImportoBollo" json:"bollo"`
	Arrotondamento string   `xml:"DatiGenerali>DatiGeneraliDocumento>Arrotondamento" json:"arrotondamento"`
	Ritenute       []struct {
		Tipo     string `xml:"TipoRitenuta" json:"tipo"`
		Importo  string `xml:"ImportoRitenuta" json:"importo"`
		Aliquota string `xml:"AliquotaRitenuta" json:"aliquota"`
		Causale  string `xml:"CausalePagamento" json:"causale"`
	} `xml:"DatiGenerali>DatiGeneraliDocumento>DatiRitenuta" json:"ritenute"`
	Casse []struct {
		Tipo     string `xml:"TipoCassa" json:"tipo"`
		Aliquota string `xml:"AlCassa" json:"aliquota"`
		Importo  string `xml:"ImportoContributoCassa" json:"importo"`
	} `xml:"DatiGenerali>DatiGeneraliDocumento>DatiCassaPrevidenziale" json:"casse"`
	Sconti []struct {
		Tipo        string `xml:"Tipo" json:"tipo"`
		Percentuale string `xml:"Percentuale" json:"percentuale"`
		Importo     string `xml:"Importo" json:"importo"`
	} `xml:"DatiGenerali>DatiGeneraliDocumento>ScontoMaggiorazione" json:"sconti"`
	Ordini    []riferimento `xml:"DatiGenerali>DatiOrdineAcquisto" json:"ordini"`
	Collegate []riferimento `xml:"DatiGenerali>DatiFattureCollegate" json:"collegate"`
	DDT       []struct {
		Numero string `xml:"NumeroDDT" json:"numero"`
		Data   string `xml:"DataDDT" json:"data"`
	} `xml:"DatiGenerali>DatiDDT" json:"ddt"`
	Righe []struct {
		Descrizione string `xml:"Descrizione" json:"descrizione"`
		Quantita    string `xml:"Quantita" json:"quantita"`
		Unita       string `xml:"UnitaMisura" json:"unita"`
		Prezzo      string `xml:"PrezzoUnitario" json:"prezzo"`
		Totale      string `xml:"PrezzoTotale" json:"totale"`
		Inizio      string `xml:"DataInizioPeriodo" json:"inizio"`
		Fine        string `xml:"DataFinePeriodo" json:"fine"`
	} `xml:"DatiBeniServizi>DettaglioLinee" json:"righe"`
	Rate []struct {
		Modalita string `xml:"ModalitaPagamento" json:"modalita"`
		Scadenza string `xml:"DataScadenzaPagamento" json:"scadenza"`
		Importo  string `xml:"ImportoPagamento" json:"importo"`
		IBAN     string `xml:"IBAN" json:"iban"`
		Banca    string `xml:"IstitutoFinanziario" json:"banca"`
	} `xml:"DatiPagamento>DettaglioPagamento" json:"rate"`
	Allegati []allegato `xml:"Allegati" json:"-"`
}

type riferimento struct {
	Numero string `xml:"IdDocumento" json:"numero"`
	Data   string `xml:"Data" json:"data"`
	CIG    string `xml:"CodiceCIG" json:"cig"`
}

func leggiDettagli(dati []byte) (*dettagli, error) {
	dati, err := contenutoFattura(dati)
	if err != nil {
		return nil, err
	}
	var x struct {
		Sede struct {
			Indirizzo string `xml:"Indirizzo"`
			Civico    string `xml:"NumeroCivico"`
			CAP       string `xml:"CAP"`
			Comune    string `xml:"Comune"`
			Provincia string `xml:"Provincia"`
		} `xml:"FatturaElettronicaHeader>CedentePrestatore>Sede"`
		Corpi []corpoDettagli `xml:"FatturaElettronicaBody"`
	}
	dec := xml.NewDecoder(bytes.NewReader(pulisciXML(dati)))
	dec.CharsetReader = giaUTF8
	if err := dec.Decode(&x); err != nil {
		return nil, err
	}
	s := x.Sede
	d := &dettagli{Sede: strings.Join(strings.Fields(strings.Join([]string{s.Indirizzo, s.Civico, s.CAP, s.Comune, s.Provincia}, " ")), " "), Corpi: x.Corpi, Allegati: []allegato{}}
	for _, c := range x.Corpi {
		for _, e := range c.Allegati {
			d.Allegati = append(d.Allegati, e.pulito())
		}
	}
	return d, nil
}
