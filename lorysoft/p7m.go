package main

import (
	"bytes"
	"encoding/base64"
	"errors"
)

var errP7M = errors.New("il file firmato .p7m non è leggibile o è danneggiato")

// ber è un elemento ASN.1. La libreria standard legge solo DER, mentre molte firme
// usano BER con lunghezza indefinita e contenuto spezzato in blocchi.
type ber struct {
	tag    byte
	valore []byte
	figli  []ber
}

func leggiBER(b []byte, livello int) (e ber, resto []byte, err error) {
	if len(b) < 2 || livello > 40 || b[0]&0x1f == 0x1f {
		return e, nil, errP7M
	}
	e.tag = b[0]
	n, i, indefinita := int(b[1]), 2, b[1] == 0x80
	if n > 0x80 {
		k := n & 0x7f
		if k > 4 || len(b) < 2+k {
			return e, nil, errP7M
		}
		n = 0
		for ; i < 2+k; i++ {
			n = n<<8 | int(b[i])
		}
	}
	b = b[i:]
	costruito := e.tag&0x20 != 0
	if indefinita {
		if !costruito {
			return e, nil, errP7M
		}
		for {
			if len(b) >= 2 && b[0] == 0 && b[1] == 0 {
				return e, b[2:], nil
			}
			var f ber
			if f, b, err = leggiBER(b, livello+1); err != nil {
				return e, nil, err
			}
			e.figli = append(e.figli, f)
		}
	}
	if n < 0 || n > len(b) {
		return e, nil, errP7M
	}
	e.valore, resto = b[:n], b[n:]
	if costruito {
		for d := e.valore; len(d) > 0; {
			var f ber
			if f, d, err = leggiBER(d, livello+1); err != nil {
				return e, nil, err
			}
			e.figli = append(e.figli, f)
		}
	}
	return e, resto, nil
}

func (e ber) ottetti() []byte {
	if len(e.figli) == 0 {
		return e.valore
	}
	var out []byte
	for _, f := range e.figli {
		out = append(out, f.ottetti()...)
	}
	return out
}

// contenutoP7M estrae il documento da una busta CAdES. Non verifica la firma:
// per le fatture ricevute l'ha già fatto il Sistema di Interscambio.
func contenutoP7M(b []byte) ([]byte, error) {
	for giro := 0; giro < 5; giro++ { // un file può essere firmato più volte
		b = bytes.TrimPrefix(bytes.TrimSpace(b), []byte("\xef\xbb\xbf"))
		if bytes.HasPrefix(b, []byte("<")) {
			return b, nil
		}
		if len(b) > 0 && b[0] != 0x30 { // alcune buste sono salvate in base64, anche con intestazioni PEM
			var t []byte
			for _, r := range bytes.Split(b, []byte("\n")) {
				if !bytes.HasPrefix(r, []byte("-----")) {
					t = append(t, bytes.TrimSpace(r)...)
				}
			}
			d, err := base64.StdEncoding.DecodeString(string(t))
			if err != nil {
				return nil, errP7M
			}
			b = d
		}
		// ContentInfo → [0] → SignedData → encapContentInfo → [0] → OCTET STRING
		e, _, err := leggiBER(b, 0)
		if err != nil {
			return nil, err
		}
		if len(e.figli) < 2 || len(e.figli[1].figli) < 1 || len(e.figli[1].figli[0].figli) < 3 {
			return nil, errP7M
		}
		enc := e.figli[1].figli[0].figli[2]
		if len(enc.figli) < 2 {
			return nil, errors.New("il .p7m contiene solo la firma, senza la fattura")
		}
		b = enc.figli[1].ottetti()
	}
	return nil, errP7M
}
