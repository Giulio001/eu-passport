//go:build !windows

package main

import (
	"fmt"
	"os"
)

func avviso(s string) { fmt.Fprintln(os.Stderr, "Il programma non può avviarsi:", s) }
