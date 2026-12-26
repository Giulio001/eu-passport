package main

import (
	"syscall"
	"unsafe"
)

// avviso mostra una finestra: su Windows il programma non ha console.
func avviso(s string) {
	t, _ := syscall.UTF16PtrFromString("LorySoft")
	m, err := syscall.UTF16PtrFromString("Il programma non può avviarsi: " + s)
	if err != nil {
		return
	}
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10)
}
