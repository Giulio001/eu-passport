#!/bin/sh
# Crea build/LorySoft.exe e lo ZIP da consegnare.
# L'icona è già pronta in icona_windows_amd64.syso. Per cambiarla, dalla cartella icona:
#   llvm-rc /FO l.res lorysoft.rc && llvm-cvtres /machine:x64 /out:../icona_windows_amd64.syso l.res
set -eu
cd "$(dirname "$0")"
mkdir -p build
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui" -o build/LorySoft.exe .
cp README.md build/LEGGIMI.txt
cd build && rm -f LorySoft.zip && python3 -m zipfile -c LorySoft.zip LorySoft.exe LEGGIMI.txt
