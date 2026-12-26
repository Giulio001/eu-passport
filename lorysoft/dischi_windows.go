package main

import (
	"syscall"
	"unsafe"
)

// dischi elenca le unità collegate, prima quelle rimovibili.
func dischi() []luogo {
	k := syscall.NewLazyDLL("kernel32.dll")
	k.NewProc("SetErrorMode").Call(1) // niente finestre di errore per lettori vuoti
	n, _, _ := k.NewProc("GetLogicalDrives").Call()
	var via, fissi []luogo
	for i := 0; i < 26; i++ {
		if n&(1<<i) == 0 {
			continue
		}
		r := string(rune('A'+i)) + `:\`
		p, err := syscall.UTF16PtrFromString(r)
		if err != nil {
			continue
		}
		t, _, _ := k.NewProc("GetDriveTypeW").Call(uintptr(unsafe.Pointer(p)))
		var b [261]uint16
		if ok, _, _ := k.NewProc("GetVolumeInformationW").Call(uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(&b[0])), uintptr(len(b)), 0, 0, 0, 0, 0); ok == 0 {
			continue // nessun disco inserito
		}
		x := luogo{Nome: r[:2], Percorso: r}
		if e := syscall.UTF16ToString(b[:]); e != "" {
			x.Nome = e + " (" + r[:2] + ")"
		}
		switch t {
		case 2:
			x.Nota = "Chiavetta o disco esterno"
			via = append(via, x)
		case 4:
			x.Nota = "Disco di rete"
			via = append(via, x)
		case 3:
			x.Nota = "Disco"
			fissi = append(fissi, x)
		}
	}
	return append(via, fissi...)
}
