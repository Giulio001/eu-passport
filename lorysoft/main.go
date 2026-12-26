// LorySoft: programma locale con interfaccia nel browser.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
)

const primaPorta = 47831

func cartellaDati() string {
	if d := os.Getenv("LOCALAPPDATA"); d != "" {
		return filepath.Join(d, "LorySoft")
	}
	d, err := os.UserConfigDir()
	if err != nil {
		d = "."
	}
	return filepath.Join(d, "LorySoft")
}

// mostra apre un indirizzo o una cartella con il programma predefinito.
func mostra(cosa string) error {
	var c *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		c = exec.Command("rundll32", "url.dll,FileProtocolHandler", cosa)
	case "darwin":
		c = exec.Command("open", cosa)
	default:
		c = exec.Command("xdg-open", cosa)
	}
	if err := c.Start(); err != nil {
		return err
	}
	go c.Wait()
	return nil
}

func giaAperto(url string) bool {
	c := http.Client{Timeout: time.Second}
	r, err := c.Get(url + "/api/ping")
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 100))
	return string(b) == nomeApp
}

func avvia(dir string, browser bool) error {
	var l net.Listener
	var url string
	for p := primaPorta; p < primaPorta+10; p++ {
		url = fmt.Sprintf("http://127.0.0.1:%d", p)
		var err error
		if l, err = net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p)); err == nil {
			break
		}
		if giaAperto(url) {
			if browser {
				return mostra(url)
			}
			return errors.New("il programma è già aperto")
		}
	}
	if l == nil {
		return errors.New("nessuna porta locale disponibile")
	}
	// Il programma risponde subito, anche se l'archivio è lento ad aprirsi: un secondo clic non deve avviarne un altro.
	var h http.Handler
	pronto := make(chan struct{})
	s := &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/ping" {
			io.WriteString(w, nomeApp)
			return
		}
		<-pronto
		h.ServeHTTP(w, r)
	})}
	fine := make(chan error, 1)
	go func() { fine <- s.Serve(l) }()
	a, err := apri(dir)
	if err != nil {
		return err
	}
	defer a.db.Close()
	if err := a.copiaGiornaliera(); err != nil {
		log.Print("copia giornaliera: ", err)
	}
	stop := make(chan struct{})
	defer close(stop)
	go a.copieAutomatiche(stop)
	h = a.rotte()
	close(pronto)
	log.Print("aperto su ", url)
	if browser {
		if err := mostra(url); err != nil {
			log.Print(err)
		}
	}
	select {
	case err := <-fine:
		return err
	case <-a.esci:
		ctx, basta := context.WithTimeout(context.Background(), 5*time.Second)
		defer basta()
		return s.Shutdown(ctx)
	}
}

func main() {
	dir := flag.String("dati", cartellaDati(), "cartella dei dati")
	muto := flag.Bool("senza-browser", false, "non aprire il browser")
	flag.Parse()
	if err := os.MkdirAll(*dir, 0o700); err != nil {
		avviso(err.Error())
		os.Exit(1)
	}
	if f, err := os.OpenFile(filepath.Join(*dir, "lorysoft.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		log.SetOutput(f)
		defer f.Close()
	}
	if err := avvia(*dir, !*muto); err != nil {
		log.Print(err)
		avviso(err.Error())
		os.Exit(1)
	}
}
