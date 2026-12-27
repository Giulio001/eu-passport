// ---------- Spiegazioni delle schermate ----------
// t: titolo, s: a cosa serve in una riga, c: che cosa si può fare, n: a che cosa stare attenti.
const AIUTO = {
  oggi: { t: 'Oggi', s: 'Mostra che cosa c’è da fare adesso, per tutti i clienti.', c: ['Vedere le scadenze in ritardo e quelle vicine', 'Riprendere le pratiche aperte', 'Vedere quali contabilità sono da completare', 'Controllare i documenti che mancano ai clienti'], n: 'È il punto da cui iniziare la giornata: ogni riga porta alla schermata giusta.' },
  clienti: { t: 'Clienti', s: 'L’elenco delle persone, ditte e società che segui.', c: ['Aggiungere un cliente a mano o importare un elenco', 'Aprire la scheda con dati, documenti, scadenze e pratiche', 'Archiviare chi non segui più, senza perdere i dati'], n: 'Per importare le fatture XML la partita IVA del cliente deve essere giusta: è così che il programma riconosce di chi è la fattura.' },
  cliente: { t: 'Scheda del cliente', s: 'Raccoglie tutto quello che riguarda un cliente.', c: ['Controllare dati, regime e periodicità IVA', 'Caricare documenti', 'Vedere scadenze e pratiche', 'Tenere sotto controllo antiriciclaggio, mandato e privacy'], n: 'Regime e tipo di attività cambiano i calcoli: percentuali deducibili, IVA e liquidazioni.' },
  scadenze: { t: 'Scadenze', s: 'Il calendario degli adempimenti di tutti i clienti.', c: ['Creare in una volta le scadenze dell’anno', 'Vederle in elenco o nel calendario del mese', 'Fare clic su un giorno del calendario per aggiungerne una', 'Segnare ciò che è stato fatto'], n: 'Se un termine viene prorogato, registra la proroga nelle Impostazioni: le scadenze aperte si aggiornano.' },
  pratiche: { t: 'Pratiche', s: 'I lavori in corso, con i documenti da raccogliere.', c: ['Aprire una pratica, per esempio un 730', 'Spuntare i documenti ricevuti', 'Seguire lo stato fino all’invio'], n: '' },
  contabilita: { t: 'Contabilità', s: 'Tutta la contabilità di un cliente, divisa in schede.', c: ['1. Importa le fatture XML', '2. Associa le righe a un costo', '3. Registra i pagamenti o importa l’estratto conto', '4. Controlla registri IVA, saldi e bilancio', '5. Esporta in Excel'], n: 'Scegli prima il cliente e l’anno in alto: valgono per tutte le schede.' },
  riepilogo: { t: 'Riepilogo', s: 'Il risultato dell’anno e ciò che resta da sistemare.', c: ['Vedere entrate, uscite e parte deducibile di ogni costo', 'Seguire l’elenco “Da fare”', 'Leggere i controlli automatici: numeri mancanti, doppioni, contanti oltre il limite'], n: 'Conta per data di pagamento. Per chi è in contabilità ordinaria il risultato giusto è nella scheda Bilancio.' },
  pazienti: { t: 'Pazienti', s: 'Le fatture dello studio dentistico ai pazienti.', c: ['Inserire le fatture o importarle da Excel', 'Segnare quando sono pagate', 'Segnare quelle inviate alla Tessera Sanitaria'], n: 'Non scrivere diagnosi o cure. Gli incassi inseriti qui sono già contati: non ripeterli in Prima nota.' },
  fatture: { t: 'Fatture', s: 'Le fatture elettroniche ricevute ed emesse, con il numero di protocollo.', c: ['Importare file XML, P7M e ZIP', 'Associare le righe a un costo', 'Registrare uno o più pagamenti', 'Leggere, stampare o correggere una fattura'], n: 'Le fatture già presenti vengono riconosciute e non si registrano due volte.' },
  prima: { t: 'Prima nota', s: 'L’elenco di tutti i soldi entrati e usciti.', c: ['Aggiungere entrate e uscite senza fattura', 'Confermare le spese ricorrenti, come affitto e rate', 'Registrare un F24', 'Importare l’estratto conto della banca'], n: 'Il pagamento di una fattura si registra dalla fattura o dall’estratto conto, così il saldo del fornitore torna.' },
  registri: { t: 'Registri IVA', s: 'I registri degli acquisti e delle vendite e le liquidazioni IVA.', c: ['Vedere e stampare i registri per mese o trimestre', 'Controllare l’IVA da versare o a credito', 'Segnare i versamenti fatti'], n: 'Conta la data di registrazione. Per uno studio dentistico con sole cure esenti la liquidazione non serve.' },
  quadroiva: { t: 'Dichiarazione IVA', s: 'I numeri dell’anno, già divisi per rigo della dichiarazione IVA.', c: ['Copiare gli importi nel tuo programma fiscale', 'Completare i dati che nei registri non ci sono, come i crediti usati in F24', 'Stampare o esportare in Excel'], n: 'Il programma non compila né invia la dichiarazione. La numerazione dei righi può cambiare ogni anno.' },
  quadrored: { t: 'Dichiarazione redditi', s: 'Compensi e costi dell’anno, divisi per rigo del quadro RE o LM.', c: ['Copiare gli importi nel tuo programma fiscale', 'Spostare un costo su un altro rigo', 'Aggiungere plusvalenze, perdite e altri dati'], n: 'Usa gli stessi conti del Riepilogo: prima controlla che pagamenti e costi siano completi.' },
  ricorrenti: { t: 'Spese ricorrenti', s: 'Le spese che si ripetono: il programma le prepara, tu le confermi.', c: ['Aggiungere affitti, canoni e rate, anche con una data di fine', 'Lasciare vuoto l’importo se cambia ogni volta', 'Confermare, cambiare o saltare ogni pagamento'], n: 'Se per quella spesa ricevi una fattura elettronica, registra il pagamento dalla fattura: altrimenti il costo entra due volte.' },
  partite: { t: 'Saldi', s: 'Quanto resta da pagare ai fornitori e da incassare dai clienti.', c: ['Vedere il saldo di ogni nome', 'Aprire la scheda con fatture e pagamenti', 'Trovare i pagamenti in ritardo'], n: 'Se un saldo non torna, di solito manca un pagamento o è stato registrato senza collegarlo alla fattura.' },
  ritenute: { t: 'Ritenute', s: 'Le ritenute d’acconto trattenute ai professionisti e da versare con F24.', c: ['Vedere quanto versare mese per mese', 'Segnare i versamenti', 'Avere il riepilogo per la Certificazione Unica'], n: 'La ritenuta nasce quando registri il pagamento della fattura, non quando la importi.' },
  paghe: { t: 'Stipendi', s: 'I totali delle buste paga: registrazioni, netti da pagare e F24.', c: ['Inserire i totali del mese dal riepilogo del consulente del lavoro', 'Vedere quanto pagare ai dipendenti e con l’F24', 'Registrare i pagamenti, anche in più volte'], n: 'Il programma non elabora le buste paga: parte dai totali già pronti. I codici precisi dell’F24 sono sul prospetto del consulente.' },
  beni: { t: 'Beni strumentali', s: 'Le attrezzature che si deducono in più anni.', c: ['Aggiungere un bene con il suo costo', 'Vedere la quota di ogni anno e quanto resta', 'Segnare la vendita o la dismissione'], n: 'Il pagamento va registrato con la voce “Acquisto di beni da ammortizzare”, altrimenti il costo conta due volte.' },
  doppia: { t: 'Partita doppia', s: 'Il libro giornale in dare e avere, creato da solo dai dati inseriti.', c: ['Leggere giornale, mastrini e verifica dei saldi', 'Aggiungere scritture di fine anno, come ratei e rimanenze', 'Personalizzare il piano dei conti'], n: 'Non devi scrivere le registrazioni di fatture e pagamenti: servono scritture a mano solo per ciò che non nasce da lì.' },
  bilancio: { t: 'Bilancio', s: 'Stato patrimoniale e conto economico dell’anno.', c: ['Seguire i controlli prima della chiusura', 'Confrontare con l’anno prima', 'Chiudere l’esercizio ed esportare in Excel'], n: 'È un prospetto di lavoro: imposte, ratei e rettifiche di fine anno vanno decisi da te.' },
  report: { t: 'KPI e report', s: 'I numeri importanti in grafici: incassi, costi, crediti e debiti.', c: ['Scegliere cliente, anno e periodo', 'Fare clic su un grafico per vedere le registrazioni', 'Confrontare con l’anno prima e tra clienti', 'Vedere chi deve pagare e da quanto tempo', 'Stampare o esportare in Excel'], n: 'Usa solo i dati già registrati: se mancano pagamenti, anche i grafici sono incompleti.' },
  compensi: { t: 'I miei compensi', s: 'Le tue parcelle ai clienti e quelle ancora da incassare.', c: ['Calcolare cassa, IVA, bollo e ritenuta', 'Segnare gli incassi'], n: 'Non emette la fattura elettronica: quella si fa con il tuo servizio di fatturazione.' },
  impostazioni: { t: 'Impostazioni', s: 'I dati del tuo studio e le regole usate nei calcoli.', c: ['Aggiungere voci di costo tue', 'Cambiare nome e codice di costi e conti', 'Aggiornare percentuali e limiti se cambia la legge', 'Registrare le proroghe', 'Attivare la copia di sicurezza', 'Azzerare l’archivio, con la password'], n: 'Una regola aggiornata vale dall’anno che indichi: gli anni prima non cambiano.' },
  banche: { t: 'Cassa, banche e POS', s: 'I conti su cui passa il denaro del cliente.', c: ['Aggiungere più conti bancari', 'Aggiungere un conto POS per gli incassi con carta in attesa di accredito', 'Registrare un giroconto o un accredito POS con le commissioni', 'Vedere il saldo di ogni conto'], n: 'Gli incassi con carta vanno sul conto POS; quando la banca li accredita usa “Accredito POS” e il conto si chiude. Le commissioni diventano un costo.' },
  protocolli: { t: 'Protocolli', s: 'Decide il numero e l’ordine di registrazione delle fatture.', c: ['Automatica: ogni fattura prende il numero dopo l’ultimo', 'Manuale: il numero lo assegni tu, quando vuoi', 'Spuntare le fatture nell’ordine voluto e numerarle in un colpo', 'Cambiare la data di registrazione'], n: 'Se hai già stampato il registro, non cambiare i numeri: quelli stampati non corrisponderebbero più.' },
  imposte: { t: 'Imposte', s: 'Stima quanto mettere da parte per imposte e contributi, e calcola il ravvedimento.', c: ['Vedere imposte e contributi stimati dell’anno', 'Sapere quanto manca e quando si paga', 'Riportare gli importi nelle scadenze', 'Calcolare sanzione e interessi di un versamento in ritardo'], n: 'È una stima per organizzarsi, non la dichiarazione. Controlla prima i “Dati per la stima”.' },
  chiusura: { t: 'Chiusura', s: 'Una lista di controlli per chiudere bene ogni mese e l’anno.', c: ['Vedere che cosa è già a posto', 'Andare subito a sistemare ciò che manca', 'Spuntare i controlli che fai tu', 'Chiudere il mese e sapere se dopo cambia qualcosa'], n: 'Chiudere un mese non blocca le modifiche: se i dati cambiano, il mese viene segnalato.' },
  ravvedimento: { t: 'Ravvedimento', s: 'Calcola quanto pagare per un versamento fatto in ritardo.', c: ['Avere sanzione ridotta e interessi giorno per giorno', 'Leggere i codici da scrivere sull’F24', 'Registrare il pagamento in prima nota'], n: 'Non si usa per i contributi INPS ed ENPAM. Se è già arrivata una comunicazione dall’Agenzia delle Entrate, le riduzioni possono essere diverse o non spettare.' },
  associa: { t: 'Associa le righe', s: 'Dice al programma che tipo di costo è ogni riga della fattura.', c: ['Scrivere una parola e premere Invio per scegliere il costo', 'Dare la stessa voce a più righe insieme', 'Farla ricordare per le prossime fatture del fornitore'], n: 'Dal costo dipendono la parte deducibile e l’IVA detraibile.' },
  banca: { t: 'Estratto conto', s: 'Trasforma i movimenti della banca in registrazioni.', c: ['Confermare gli abbinamenti con le fatture', 'Indicare che cosa sono gli altri movimenti', 'Saltare quelli già registrati'], n: 'Niente viene salvato finché non premi Registra.' },
  f24: { t: 'Registra F24', s: 'Registra il pagamento di un F24, un tributo per riga.', c: ['Confermare ritenute e IVA già proposte', 'Aggiungere contributi, imposte e crediti usati'], n: 'Il programma non invia l’F24: registra quello che hai già pagato.' },
  esporta: { t: 'Esporta', s: 'Crea i file da conservare o da mandare ad altri.', c: ['Scegliere i fogli da mettere in Excel', 'Esportare registri, prima nota, bilancio e fatture'], n: 'Per una copia completa dei dati usa invece la Copia di sicurezza nelle Impostazioni.' }
};
let nInfo = 0;
function info(k, breve) {
  const a = AIUTO[k]; if (!a) return ''; const id = `aiuto-${++nInfo}`;
  return `<span class="spiega"><button type="button" class="info" popovertarget="${id}" aria-label="A cosa serve: ${esc(a.t)}" title="A cosa serve">i</button>${breve ? `<span>${esc(a.s)}</span>` : ''}</span><div popover id="${id}" class="aiuto" role="dialog" aria-label="${esc(a.t)}"><h3>${esc(a.t)}</h3><p>${esc(a.s)}</p><h4>Che cosa puoi fare</h4><ul>${a.c.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${a.n ? `<p class="avviso">${esc(a.n)}</p>` : ''}<div class="piede"><button type="button" popovertarget="${id}" popovertargetaction="hide">Ho capito</button></div></div>`;
}
const titoloInfo = (t, k) => `<div class="con-info"><h2>${esc(t)}</h2>${info(k)}</div>`;

// ---------- Voci di costo create dall'utente ----------
// Si aggiungono alle nature del programma. La chiave non contiene punti perché le regole per anno la usano come prefisso.
const mieVoci = () => JSON.parse(D.impostazioni.voci || '{}');
function applicaVoci() {
  for (const k of Object.keys(F.NATURE)) if (F.NATURE[k].mia) { delete F.NATURE[k]; delete P.NATURA[k]; }
  for (const [k, v] of Object.entries(mieVoci())) { F.NATURE[k] = { n: v.n, p: v.p, i: v.i, iva: v.iva, mia: true }; P.NATURA[k] = v.e; }
}
const usata = k => D.movimenti.some(m => m.categoria === k) || D.righe.some(r => r.natura === k) || D.mappature.some(m => m.natura === k) || (D.scritture || []).some(s => s.righe.includes(`"${k}"`));
const bloccoVoci = () => blocco('Voci di costo', `<p>Il programma ha già le voci più comuni, con le loro regole fiscali. Se te ne serve una in più, creala qui: la troverai ovunque si sceglie un costo.</p>` + tabella(['Voce', '>Professionisti', '>Imprese', '>IVA detraibile', 'Bilancio', ''], Object.entries(mieVoci()).map(([k, v]) => `<tr><td>${esc(v.n)}</td><td class="num">${pct(v.p)}</td><td class="num">${pct(v.i)}</td><td class="num">${pct(v.iva)}</td><td>${esc(P.CONTO_EC[v.e])}</td><td class="fine">${bt('voce', 'Modifica', k, 'piccolo')}</td></tr>`), 'Non hai ancora aggiunto voci.'), bt('voce', 'Aggiungi una voce'));
// fatto: riceve la chiave della voce appena creata sopra un'altra finestra, che resta com'è.
function formVoce(k, nome, fatto) {
  const o = mieVoci(), x = o[k], salva = async (m, t, q) => { const voci = JSON.stringify(m); await api('POST', 'impostazioni', { voci }); if (!fatto) return ricarica(t); D.impostazioni.voci = voci; applicaVoci(); $('#sopra').close(); fatto(q); messaggio(t); };
  modulo({ sopra: !!fatto, titolo: x ? 'Modifica voce di costo' : 'Aggiungi una voce di costo', valori: x ? { ...x, iva: String(x.iva) } : { n: nome, p: 100, i: 100, iva: '100', e: 'E.B7' }, intro: 'Indica quanto è deducibile: il programma userà queste percentuali nei calcoli.', campi: [
    { k: 'n', l: 'Nome', req: true, largo: true }, { k: 'p', l: 'Deducibile per i professionisti (%)', t: 'num', req: true }, { k: 'i', l: 'Deducibile per le imprese (%)', t: 'num', req: true },
    { k: 'iva', l: 'IVA detraibile', t: 'select', opt: [['100', '100%'], ['50', '50%'], ['40', '40%'], ['0', 'Indetraibile']], aiuto: 'Solo per i clienti che detraggono l’IVA' }, { k: 'e', l: 'Dove va nel bilancio', t: 'select', opt: ['E.B6', 'E.B7', 'E.B8', 'E.B9', 'E.B14', 'E.C17'].map(e => [e, P.CONTO_EC[e]]) }],
    cambia: (v, nota) => nota('p', x && usata(k) && (C.numero(v.p) !== x.p || C.numero(v.i) !== x.i) ? 'Cambia anche gli anni passati. Se la percentuale cambia da un certo anno, usa invece “Aggiorna una regola”.' : ''),
    async salva(v) {
      if ([v.p, v.i].some(n => !(n >= 0 && n <= 100))) throw Error('Le percentuali devono essere tra 0 e 100.');
      if (Object.entries(F.NATURE).some(([q, y]) => q !== k && y.n.toLowerCase() === v.n.toLowerCase())) throw Error('Esiste già una voce con questo nome.');
      let q = k; if (!q) { let i = 1; while (o['voce' + i]) i++; q = 'voce' + i; }
      await salva({ ...o, [q]: { ...v, iva: +v.iva } }, x ? 'Voce salvata' : 'Voce aggiunta', q);
    },
    elimina: x && (() => { if (usata(k)) return $('.errore', finestra()).hidden = false, $('.errore', finestra()).textContent = 'Questa voce è già usata in qualche registrazione: puoi cambiarle nome, non eliminarla.'; const { [k]: _, ...r } = o; conferma('Eliminare la voce?', `“${x.n}” non comparirà più tra i costi.`, 'Elimina', () => salva(r, 'Voce eliminata')); }) });
}
// Crea una voce mentre se ne cerca una: poi la aggiunge a tutti i menu dei costi aperti e la sceglie.
function creaVoce(nome, sel, fatto) {
  formVoce('', nome[0].toUpperCase() + nome.slice(1), k => {
    for (const s of finestra().querySelectorAll('select')) { const o = [...s.options].find(o => /^(n:)?pulizie(\||$)/.test(o.value)); if (o) o.after(new Option(F.NATURE[k].n, o.value.replace('pulizie', k))); }
    sel.value = [...sel.options].find(o => o.value.replace(/^n:|\|.*$/g, '') === k).value; fatto();
  });
}

// ---------- Copia di un movimento, anche ripetuta ogni mese ----------
// Chi paga l'ultimo del mese paga sempre a fine mese: 31 gennaio, 28 febbraio, 31 marzo.
const mese = (d, i) => { const m = C.piuMesi(d.slice(0, 8) + '01', i), fine = x => new Date(Date.UTC(+x.slice(0, 4), +x.slice(5, 7), 0)).getUTCDate(), g = +d.slice(8) === fine(d) ? 31 : +d.slice(8); return m.slice(0, 8) + String(Math.min(g, fine(m))).padStart(2, '0'); };
function formCopia(id) {
  const { id: _, ...m } = D.movimenti.find(x => x.id === +id), pross = mese(m.data, 1), date = v => { const n = C.numero(v.volte); return v.data && Number.isInteger(n) && n > 0 && n <= 60 ? [...Array(n).keys()].map(i => mese(v.data, i)) : []; };
  modulo({ titolo: 'Copia movimento', intro: `${m.descrizione}, ${euro(m.importo)}. Categoria, metodo e IVA restano uguali.`, bottone: 'Registra', valori: { data: pross > oggi() ? oggi() : pross, volte: 1, descrizione: m.descrizione, importo: m.importo },
    campi: [{ k: 'descrizione', l: 'Descrizione', req: true, largo: true }, { k: 'data', l: 'Data', t: 'date', req: true }, { k: 'importo', l: 'Importo in euro', t: 'euro', req: true }, { k: 'volte', l: 'Per quanti mesi di seguito', t: 'num', req: true, largo: true, aiuto: 'Scrivi 1 per una sola copia, 12 per un anno di affitto' }],
    cambia(v, nota) { const d = date(v); nota('volte', d.length > 1 ? `${d.length} movimenti, dal ${dt(d[0])} al ${dt(d.at(-1))}.` : ''); },
    async salva(v) {
      const d = date(v); if (!d.length) throw Error('Il numero di mesi deve essere tra 1 e 60.'); if (!v.importo) throw Error('Indica l’importo.');
      if (d.at(-1) > oggi()) throw Error(`L’ultima data sarebbe il ${dt(d.at(-1))}: in prima nota vanno solo i pagamenti già avvenuti. Riduci i mesi.`);
      const iva = m.importo ? Math.round(m.iva * v.importo / m.importo) : 0; await api('POST', 'pagamento', d.map(data => ({ ...m, data, descrizione: v.descrizione, importo: v.importo, iva }))); await ricarica(d.length === 1 ? 'Movimento registrato' : `${d.length} movimenti registrati`);
    } });
}

// ---------- Più pagamenti insieme ----------
// Divide un pagamento o un incasso di fattura nelle righe di prima nota.
const vociPagamento = (c, f, lordo) => (f.verso === 'emessa' ? [{ natura: catEntrata().find(k => /prestazion|vendit/i.test(k)) || catEntrata()[0], importo: lordo, iva: ivaIndetraibile(c) || dovuto(f) !== f.totale || !f.totale ? 0 : ivaIncasso(f, lordo) }] : dividiPagamento(f, associate(f), lordo))
  .map(p => ({ cliente_id: c.id, fattura_id: f.id, verso: f.verso === 'emessa' ? 'entrata' : 'uscita', descrizione: `Fattura ${f.numero} ${f.controparte}`, categoria: p.natura, importo: p.importo, iva: p.iva, deducibile: null }));
function formPagamenti(k) {
  const [id, verso] = k.split('|'), c = cl(+id), em = verso === 'emessa', tutte = di('fatture', c.id).filter(f => f.verso === verso && !f.annullata && residuo(f)), v = tutte.filter(f => em || !daAssociare(f)).sort((a, b) => (a.scadenza || a.data).localeCompare(b.scadenza || b.data)), manca = tutte.length - v.length, MAX = 300, vis = v.slice(0, MAX);
  const w = apriFinestra(`<div class="dentro"><h2>${em ? 'Registra più incassi' : 'Registra più pagamenti'}</h2><p>Spunta le fatture saldate per intero e controlla la data di ognuna. Per un acconto usa il pulsante della singola fattura.</p>${manca ? `<p class="avviso">${manca === 1 ? 'Una fattura non è' : `${manca} fatture non sono`} in elenco perché le righe sono ancora da associare a un costo. ${bt('associaTutte', 'Associa ora', c.id, 'piccolo')}</p>` : ''}
    <div class="campi" style="margin-bottom:14px"><div><label for="pd">Stessa data per le fatture spuntate</label><input type="date" id="pd" min="1900-01-01" max="${oggi()}"></div><div><label for="pm">${em ? 'Incassate' : 'Pagate'} con</label><select id="pm"><option value="">Come indicato in ogni fattura</option>${METODI.map(m => `<option>${esc(m)}</option>`).join('')}</select></div>${sceltaBanca(c, 'pb', em)}</div>
    ${tabella(['', 'Fattura', em ? 'Cliente' : 'Fornitore', 'Scadenza', '>Da saldare', 'Data'], vis.map((f, i) => `<tr><td><input type="checkbox" data-p="${i}" aria-label="${esc(f.numero)} ${esc(f.controparte)}"></td><td>${esc(f.numero)}<br><small>${dt(f.data)}</small></td><td>${esc(f.controparte)}</td><td class="data">${f.scadenza ? dt(f.scadenza) : '—'}</td><td class="num">${euro(residuo(f))}</td><td><input type="date" data-d="${i}" aria-label="Data, fattura ${esc(f.numero)}" min="1900-01-01" max="${oggi()}" value="${f.scadenza && f.scadenza <= oggi() ? f.scadenza : ''}"></td></tr>`), 'Nessuna fattura da saldare.')}${v.length > MAX ? `<p class="tenue">Vedi le prime ${MAX}: le altre compariranno dopo aver registrato queste.</p>` : ''}
    <p id="ptot" role="status"></p><div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Annulla</button><button class="primo" id="psi" disabled>Registra</button></div></div>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
  const scelte = () => [...w.querySelectorAll('[data-p]:checked')].map(x => +x.dataset.p), data = i => $(`[data-d="${i}"]`, w);
  const agg = () => { const s = scelte(); $('#psi', w).disabled = !s.length; $('.errore', w).hidden = true; $('#ptot', w).textContent = s.length ? `${s.length === 1 ? 'Una fattura' : s.length + ' fatture'}, ${euro(C.somma(s, i => residuo(vis[i])))}${!em && C.somma(s, i => ritenutaResidua(vis[i])) ? `, di cui ritenute da versare ${euro(C.somma(s, i => ritenutaResidua(vis[i])))}` : ''}` : ''; };
  w.querySelectorAll('[data-p]').forEach(x => x.addEventListener('change', () => { if (x.checked && $('#pd', w).value) data(x.dataset.p).value = $('#pd', w).value; agg(); }));
  if (vis.length) filtraTabella($('table', w), {});
  $('#pd', w).addEventListener('change', e => { if (e.target.value) scelte().forEach(i => { data(i).value = e.target.value; }); });
  $('#psi', w).onclick = async e => {
    const m = $('.errore', w), s = scelte(), ko = s.find(i => !data(i).value || !data(i).validity.valid); m.hidden = true;
    if (ko != null) { m.textContent = `Controlla la data della fattura ${vis[ko].numero} di ${vis[ko].controparte}: serve il giorno in cui è stata saldata, non futuro.`; m.hidden = false; return data(ko).focus(); }
    e.target.disabled = true; try { await api('POST', 'pagamento', s.flatMap(i => vociPagamento(c, vis[i], residuo(vis[i])).map(p => ({ ...p, data: data(i).value, ...(m => ({ metodo: m, banca: bancaScelta(c, $('#pb', w), m, em) }))($('#pm', w).value || MODALITA[vis[i].modalita] || 'Bonifico') })))); await ricarica(s.length === 1 ? 'Una fattura saldata' : `${s.length} fatture saldate`); } catch (x) { m.textContent = x.message; m.hidden = false; e.target.disabled = false; }
  };
}
// ---------- Dati per la comunicazione delle liquidazioni IVA (LIPE) ----------
// Un modulo per periodo, con i righi del quadro VP. Il primo rigo di riporto è il credito dell'anno prima.
const RIGHI = [['VP2', 'Totale operazioni attive, senza IVA'], ['VP3', 'Totale operazioni passive, senza IVA'], ['VP4', 'IVA esigibile'], ['VP5', 'IVA detratta'], ['VP6d', 'IVA dovuta'], ['VP6c', 'IVA a credito'], ['VP8', 'Credito del periodo precedente'], ['VP9', 'Credito dell’anno precedente'], ['VP12', 'Interessi dovuti dai trimestrali'], ['VP13', 'Acconto dovuto'], ['VP14d', 'IVA da versare'], ['VP14c', 'IVA a credito']];
function lipe(c, a, L = calcolaLiquidazione(c, a)) {
  const n = L.v.length, pos = d => Math.floor((+d.slice(5, 7) - 1) / (12 / n)), tot = (v, i) => C.somma(v.filter(x => x.data.startsWith(a) && pos(x.data) === i), x => x.base || 0);
  return L.v.map(p => { const d = p.debito - p.credito; return { VP2: tot(L.ven, p.i), VP3: tot(L.acq, p.i), VP4: p.debito, VP5: p.credito, VP6d: Math.max(d, 0), VP6c: Math.max(-d, 0), VP8: p.i ? p.riporto : 0, VP9: p.i ? 0 : p.riporto, VP12: p.interessi, VP13: p.acconto, VP14d: Math.max(p.saldo, 0), VP14c: Math.max(-p.saldo, 0) }; });
}
const nomeRigo = k => k.replace(/[dc]$/, '');
function bloccoLipe(c, a, L) {
  const v = lipe(c, a, L), nomi = v.map((_, i) => nomePeriodo(c, i));
  return blocco(`Dati per la LIPE ${a}`, '<p class="tenue">I righi del quadro VP, pronti da riportare nel tuo programma di invio. Controlla a mano VP7 (debiti fino a 100 € rinviati), VP10 e VP11, e le operazioni particolari come lo scorporo dei corrispettivi.</p>' + tabella(['Rigo', ...nomi.map(n => '>' + n)], RIGHI.map(([k, t]) => `<tr${k.startsWith('VP14') ? ' class="tot"' : ''}><td><b>${nomeRigo(k)}</b> ${esc(t)}</td>${v.map(p => `<td class="num">${p[k] ? euro(p[k]) : '—'}</td>`).join('')}</tr>`)));
}
fogli.lipe = (c, a) => { const v = lipe(c, a); return [['Rigo', 'Descrizione', ...v.map((_, i) => nomePeriodo(c, i))], ...RIGHI.map(([k, t]) => [nomeRigo(k), t, ...v.map(p => E(p[k]))])]; };

// ---------- Incassi di più pazienti ----------
function formIncassiPazienti(id) {
  const c = cl(+id), v = di('sanitarie', c.id).filter(x => !x.incassata).sort(perData), MAX = 300, vis = v.slice(0, MAX), tot = x => x.esente + x.imponibile + x.iva + x.bollo;
  const w = apriFinestra(`<div class="dentro"><h2>Registra più incassi</h2><p>Spunta le fatture pagate nello stesso giorno e con lo stesso metodo.</p><div class="campi" style="margin-bottom:14px"><div><label for="gd">Pagate il</label><input type="date" id="gd" min="1900-01-01" max="${oggi()}" value="${oggi()}"></div><div><label for="gm">Pagate con</label><select id="gm"><option value="">Non indicato</option>${METODI.map(m => `<option>${esc(m)}</option>`).join('')}</select></div>${sceltaBanca(c, 'gb', true)}</div><label class="spunta" style="margin-bottom:8px"><input type="checkbox" id="gt"><span>Seleziona tutte quelle in elenco</span></label>
    ${tabella(['', 'Numero', 'Data', 'Paziente', '>Totale'], vis.map((x, i) => `<tr><td><input type="checkbox" data-g="${i}" aria-label="Fattura ${esc(x.numero)} ${esc(x.paziente)}"></td><td>${esc(x.numero)}</td><td class="data">${dt(x.data)}</td><td>${esc(x.paziente || '—')}</td><td class="num">${euro(tot(x))}</td></tr>`), 'Nessuna fattura da incassare.')}${v.length > MAX ? `<p class="tenue">Vedi le prime ${MAX}: le altre compariranno dopo.</p>` : ''}
    <p id="gtot" role="status"></p><div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Annulla</button><button class="primo" id="gsi" disabled>Registra</button></div></div>`);
  const righe = [...w.querySelectorAll('[data-g]')], scelte = () => righe.filter(x => x.checked).map(x => vis[x.dataset.g]);
  if (vis.length) filtraTabella($('table', w), {});
  const agg = () => { const s = scelte(); $('#gsi', w).disabled = !s.length; $('.errore', w).hidden = true; $('#gtot', w).textContent = s.length ? `${s.length === 1 ? 'Una fattura' : s.length + ' fatture'}, ${euro(C.somma(s, tot))}` : ''; };
  righe.forEach(x => x.addEventListener('change', agg)); $('#gt', w).onchange = e => { righe.forEach(x => { if (!x.closest('tr').hidden) x.checked = e.target.checked; }); agg(); };
  $('#gsi', w).onclick = async e => {
    const m = $('.errore', w), d = $('#gd', w), s = scelte(), ko = t => { m.textContent = t; m.hidden = false; };
    if (!d.value || !d.validity.valid) return ko('Indica il giorno dell’incasso, non futuro.');
    e.target.disabled = true; let n = 0; try { for (const x of s) { await api('PUT', 'dati/sanitarie/' + x.id, { incassata: d.value, metodo: $('#gm', w).value, banca: bancaScelta(c, $('#gb', w), $('#gm', w).value, true) }); n++; } await ricarica(n === 1 ? 'Un incasso registrato' : `${n} incassi registrati`); } catch (x) { ko(`${n ? `Registrati ${n} su ${s.length}. ` : ''}${x.message}`); e.target.disabled = false; }
  };
}
Object.assign(azioni, { voce: k => formVoce(k), copia: id => formCopia(id), pagaTante: k => formPagamenti(k), incassaPazienti: id => formIncassiPazienti(id) });
