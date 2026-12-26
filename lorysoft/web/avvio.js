// Ultimo file caricato: tutte le pagine sono già definite.
(async () => { try { const s = await api('GET', 'stato'); s.accesso ? await ricarica() : mostraAccesso(s.configurato); } catch (x) { chiuso('Non riesco ad aprire i dati', esc(x.message)); } })();
