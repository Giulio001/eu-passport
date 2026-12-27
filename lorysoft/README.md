# LorySoft

Gestionale per un commercialista che lavora da solo: clienti, scadenze, pratiche, contabilità (con funzioni per studi dentistici), KPI e compensi. È un unico file `LorySoft.exe` per Windows 10 o successivo. Non richiede installazione o connessione; i dati restano sul computer.

## Primo avvio

1. Fai doppio clic su `LorySoft.exe`. L'interfaccia si apre nel browser. Il file non ha una firma digitale: se Windows mostra un avviso, scegli **Ulteriori informazioni → Esegui comunque**, solo se l'hai ricevuto da una fonte sicura.
2. Crea la password e annotala: non può essere recuperata.
3. In **Impostazioni** controlla regime, cassa, IVA e regole dei costi.
4. Aggiungi il cliente e premi **Crea le scadenze dell'anno**.
5. In **Contabilità** importa le fatture: `.xml`, `.xml.p7m` o uno `.zip`. Prima della conferma vedi quali sono nuove e quali già presenti.

Con **Cerca** (o Ctrl+K) trovi clienti, fornitori, fatture e importi.

Se resti fermo per un po' il programma si blocca: inserisci la password e riprendi da dove eri, senza perdere quello che stavi scrivendo.

Per chiudere usa **Chiudi programma**: chiudere la scheda del browser non basta.

## Che cosa calcola

- **Righe delle fatture**: ogni riga ha una natura del costo e un codice IVA. La prima volta il programma li propone e tu confermi; poi li ricorda per il fornitore. Il pagamento si divide da solo tra le nature.
- **Protocolli**: progressivi per cliente, anno di registrazione e registro (acquisti o vendite), in ordine di data. In **Contabilità → Fatture → Numerazione protocolli** indichi il numero di partenza. Eliminando una fattura che non è l'ultima, il suo numero resta come annullato.
- **Correzioni a mano**: apri una fattura dal suo numero e premi **Correggi**. Il file importato resta conservato: **Torna all'originale** annulla le correzioni. Con **Aggiungi a mano** registri fatture di carta o estere.
- **Estratto conto**: in **Prima nota → Importa estratto conto** leggi il file `.csv` o `.xlsx` della banca. Il programma abbina i movimenti alle fatture per importo, nome e numero, riconosce quelli già registrati e ricorda le tue scelte. Se non riconosce il formato, ti chiede quali sono le colonne. Niente viene salvato prima della conferma.
- **Controlli automatici**: nel Riepilogo trovi numeri di fattura mancanti, contanti oltre il limite, possibili doppioni e pagamenti superiori al dovuto. Il limite dei contanti si aggiorna in Impostazioni.
- **F24**: **Prima nota → Registra F24** divide il pagamento tra i tributi e propone ritenute e IVA in scadenza.
- **Saldi**: quanto resta da pagare a ogni fornitore e da incassare da ogni cliente, con la scheda dei movimenti.
- **Registri e liquidazione IVA**: per data di registrazione, con incassi senza fattura, acconto di dicembre e credito dell'anno prima. Da verificare prima dell'F24: non considera pro-rata e IVA per cassa.
- **Stipendi**: scrivi i totali del mese dal riepilogo delle buste paga (lordo, contributi, ritenute, netto, TFR). Il programma controlla che il netto torni, crea le registrazioni, dice quanto pagare ai dipendenti e che cosa mettere nell'F24. La scheda compare se nei dati del cliente c'è “Ha dipendenti…”. Non elabora le buste paga. Per i professionisti il costo conta quando è pagato e il TFR quando matura; per le imprese conta il mese lavorato.
- **Ritenute**: lette dalle fatture e calcolate alla data del pagamento, con la scadenza dell'F24 e i totali per la Certificazione Unica.
- **Costi**: dalla natura derivano percentuale deducibile, limite annuo e obbligo di pagamento tracciabile. Le regole sono in `web/fisco.js`, verificate a dicembre 2026; le modifiche di legge si registrano in Impostazioni con l'anno da cui valgono.
- **Scadenze**: termini ordinari in `scadenze.go`, spostati se cadono di sabato o in un festivo. Le proroghe si registrano in Impostazioni.
- **Risultato annuale**: per data di pagamento, con ammortamenti. È un prospetto da verificare.
- **Conti bancari e POS**: in **Impostazioni → Conti bancari e POS** (o in **Prima nota → Gestisci conti**) censisci i conti di ogni cliente. In ogni pagamento o incasso scegli il conto; da lì puoi anche aggiungerne uno. Gli incassi con carta vanno sul conto POS: con **Accredito POS** passano in banca e le commissioni diventano un costo. **Giroconto** sposta denaro tra due conti senza creare costi o ricavi.
- **Pagamenti in più volte**: ogni acconto si divide tra i costi in proporzione alle righe associate; dopo l'ultimo i totali tornano al centesimo.
- **Nomi e codici**: in **Impostazioni → Nomi e codici dei conti** cambi il nome di qualsiasi costo o conto. In **Voci di costo** ne crei di nuovi, con le loro percentuali; puoi farlo anche mentre cerchi un costo.
- **Protocolli automatici o manuali**: in **Fatture → Protocolli** decidi numero e ordine di registrazione, per una fattura o per tutto il registro.
- **LIPE**: in **Registri IVA** trovi i righi del quadro VP pronti da riportare. La detrazione anticipata si attiva per anno.
- **Filtri**: sopra gli elenchi trovi ricerca, periodo e menu per categoria, metodo, fornitore o stato. Accanto leggi quante righe restano e il loro totale. La stampa segue i filtri; Excel contiene sempre tutto l'anno.
- **Aiuto**: il pulsante "i" spiega a cosa serve ogni schermata.
- **Stima delle imposte**: in **Contabilità → Imposte** vedi quanto mettere da parte per IRPEF, addizionali, imposta sostitutiva, IRES, IRAP e contributi (ENPAM Quota B, INPS), e quando si paga. Durante l'anno il risultato è proiettato al 31 dicembre. In **Dati per la stima** indichi cassa, altri redditi e acconti versati; **Riporta nelle scadenze** scrive gli importi nelle scadenze dell'anno dopo. È una stima, non la dichiarazione: non considera concordato preventivo, crediti d'imposta e addizionali a scaglioni.
- **Ravvedimento**: per ritenute, IVA, imposte e IMU in ritardo calcola sanzione ridotta e interessi giorno per giorno e indica i codici dell'F24. Vale per le scadenze dal 1° settembre 2024; non si usa per i contributi. Si apre anche dalle scadenze e dalle ritenute in ritardo.
- **Spese ricorrenti**: in **Prima nota → Spese ricorrenti** scrivi una volta affitti, canoni e rate. A ogni scadenza li confermi, li cambi o li salti.
- **Calendario**: in **Scadenze → Calendario** vedi il mese intero. Fai clic su un giorno per aggiungere una scadenza.
- **Prospetti per le dichiarazioni**: **IVA e ritenute → Dichiarazione IVA** e **Bilancio e imposte → Dichiarazione redditi** (quadro RE o LM) danno gli importi per rigo, secondo i modelli 2026. Servono per compilare la dichiarazione: il programma non la crea e non la invia.
- **Chiusura guidata**: in **Contabilità → Chiusura** ogni mese e l'anno hanno un elenco di controlli, in parte automatici e in parte da spuntare. Chiudere un mese non blocca i dati: se dopo cambiano, il mese viene segnalato.
- **Partita doppia**: in **Contabilità → Partita doppia** le scritture di fatture, incassi, pagamenti, IVA e ammortamenti nascono dai dati già registrati. A mano restano assestamenti e imposte, con modelli già pronti. Chi ha già un'attività inserisce prima i **Saldi iniziali**.
- **Bilancio**: stato patrimoniale e conto economico in forma abbreviata, con l'anno precedente e l'elenco di ciò che manca. Gli importi oltre l'anno si indicano a mano. **Chiudi l'esercizio** conserva giornale e bilancio come sono: le modifiche successive ai dati non li cambiano. Le regole contabili sono in `web/partita.js`.

## Esportare

**Contabilità → Esporta** crea un file Excel con riepilogo, fatture, righe con codici dei conti, registri IVA, liquidazioni, prima nota, saldi, ritenute, fatture ai pazienti, beni, libro giornale, situazione contabile e bilancio. Dalla stessa finestra scarichi le fatture XML originali in uno ZIP. Clienti, scadenze e compensi si esportano dalle loro pagine. I codici dei conti si inseriscono in **Impostazioni**.

## Che cosa non fa

Non invia dichiarazioni, F24, fatture o dati alla Tessera Sanitaria. Non sostituisce la conservazione digitale a norma. Non verifica la firma dei `.p7m`. Non prepara la nota integrativa né il file XBRL del bilancio.

## Dati e sicurezza

**Copia automatica**: in **Impostazioni → Copia automatica → Attiva** scegli una chiavetta, un disco esterno o una cartella di rete. Il programma fa una copia completa al giorno, la aggiorna mentre lavori e quando premi “Chiudi programma”. Tiene le ultime 14 copie e una per ogni mese dell'ultimo anno. Se la cartella non si trova lo segnala in Oggi. Le copie non sono cifrate: conserva la chiavetta in un posto sicuro. Per tornare a una copia usa **Ripristina una copia**.

**Reset**: **Impostazioni → Reset dell'archivio → Azzera archivio** cancella clienti, contabilità, scadenze, pratiche, compensi e documenti. Chiede la password. Password, impostazioni, regole, proroghe e nomi dei conti restano. Prima viene salvata una copia completa nella cartella dei dati, da usare con **Ripristina una copia** per tornare indietro.

I dati sono in `%LOCALAPPDATA%\LorySoft`. La password blocca l'accesso al programma ma **non cifra i file**: attiva BitLocker o la crittografia del dispositivo. Ogni giorno viene salvata una copia del solo database, per 14 giorni di utilizzo; la copia completa, documenti inclusi, si scarica da **Impostazioni → Copia di sicurezza** e va tenuta su un altro supporto.

## Sviluppo

Serve Go 1.25 o successivo; per i test dei calcoli, Node 20 o successivo.

```sh
go test ./... && node --test *.test.js
./compila.sh
```
