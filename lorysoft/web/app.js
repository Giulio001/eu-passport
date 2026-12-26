const C = Calcoli;
let D = {}, vista = { p: 'oggi' };
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const TIPI = [['privato', 'Privato (persona fisica)'], ['ditta', 'Ditta individuale o professionista'], ['societa_persone', 'Società di persone o studio associato'], ['societa_capitali', 'Società di capitali (SRL, STP…)']];
const RISCHI = [['', 'Da valutare'], ['esente', 'Non richiesta (solo dichiarazioni fiscali)'], ['non', 'Rischio non significativo'], ['poco', 'Rischio poco significativo'], ['abbastanza', 'Rischio abbastanza significativo'], ['molto', 'Rischio molto significativo']];
const STATI = ['Da iniziare', 'Mancano documenti', 'In lavorazione', 'Pronta', 'Inviata', 'Conclusa'];
const METODI = ['Bonifico', 'Carta o POS', 'Assegno', 'Addebito diretto', 'Contanti'];
const PRATICHE = {
  '730': ['Documento e codice fiscale (anche dei familiari)', 'Delega per la dichiarazione precompilata', 'Certificazione Unica', 'Dichiarazione dell’anno precedente', 'Spese sanitarie', 'Interessi del mutuo', 'Contratti di affitto', 'Spese per scuola e università', 'Assicurazioni e previdenza complementare', 'Spese per ristrutturazioni e risparmio energetico'],
  'Redditi persone fisiche': ['Documento e codice fiscale', 'Certificazioni Uniche', 'Dichiarazione dell’anno precedente', 'F24 pagati nell’anno', 'Contributi previdenziali versati', 'Spese detraibili e deducibili', 'Contratti di affitto', 'Conti e investimenti all’estero'],
  'Contabilità studio dentistico': ['Elenco fatture ai pazienti', 'Fatture dei fornitori in XML', 'Estratti conto bancari', 'Riepilogo incassi POS', 'Buste paga e F24', 'Fatture dei collaboratori', 'Acquisti di attrezzature', 'Ricevuta di invio alla Tessera Sanitaria'],
  'IMU': ['Visure catastali', 'Contratti di affitto o comodato', 'Atti di acquisto o vendita dell’anno', 'Aliquote del Comune'],
  'Dichiarazione IVA': ['Registri IVA', 'Liquidazioni periodiche inviate', 'F24 IVA pagati'],
  'Bilancio': ['Bilancio di verifica', 'Estratti conto al 31 dicembre', 'Inventario di magazzino', 'Elenco crediti e debiti', 'Verbale di approvazione'],
  'Altra pratica': []
};
const cl = id => D.clienti.find(c => c.id === id) || { nome: '—' };
const di = (t, id) => D[t].filter(x => x.cliente_id === id);
const attivi = () => D.clienti.filter(c => !c.archiviato).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
const optClienti = attuale => [['', 'Scegli il cliente…'], ...D.clienti.filter(c => !c.archiviato || c.id === attuale).sort((a, b) => a.nome.localeCompare(b.nome, 'it')).map(c => [c.id, c.nome])];
const nomeCliente = id => `<button class="link" data-az="cliente" data-id="${id}">${esc(cl(id).nome)}</button>`;
const bt = (az, testo, id = '', cls = '') => `<button class="${cls}" data-az="${az}" data-id="${esc(id)}">${esc(testo)}</button>`;
const etichetta = (lista, v) => (lista.find(x => x[0] === v) || [, v])[1];
// Il professionista e l'impresa hanno percentuali e limiti diversi.
const professionista = c => c.tipo !== 'societa_capitali' && (!!c.dentista || c.attivita === 'professionista');
const regole = () => JSON.parse(D.impostazioni.regole || '{}');
const ctx = c => ({ prof: professionista(c), regole: regole() });
const conti_ = () => JSON.parse(D.impostazioni.conti || '{}');
const nomeVoce = k => (conti_()[k] ? conti_()[k] + ' ' : '') + (F.NATURE[k]?.n || k), pct = n => String(n).replace('.', ',') + '%';
const ivaIndetraibile = c => c.dentista || c.regime === 'forfettario';

// Indici per fattura: con migliaia di documenti le ricerche ripetute sarebbero lente.
const X = { righe: new Map(), aliquote: new Map(), pagato: new Map(), ass: new Map() };
async function carica() {
  D = await api('GET', 'tutto'); applicaVoci(); applicaBanche(); applicaNomi();
  for (const k of ['righe', 'aliquote']) { X[k] = new Map(); for (const r of D[k]) X[k].has(r.fattura_id) ? X[k].get(r.fattura_id).push(r) : X[k].set(r.fattura_id, [r]); }
  X.ass = new Map(); X.pagato = new Map(); for (const m of D.movimenti) if (m.fattura_id) X.pagato.set(m.fattura_id, (X.pagato.get(m.fattura_id) || 0) + m.importo);
}
async function ricarica(msg) { await carica(); if (finestra().open) finestra().close(); disegna(); if (msg) messaggio(msg); }
async function vai(p, altro = {}) { vista = { p, ...altro }; disegna(); window.scrollTo(0, 0); $('#pagina').focus({ preventScroll: true }); }

// ---------- Conformità ----------
function mancanze(c) {
  const m = [], i = D.impostazioni;
  if (c.archiviato) return m;
  if (!c.rischio) m.push('Antiriciclaggio: rischio da valutare');
  else if (c.rischio !== 'esente') {
    if (!c.verifica_data) m.push('Antiriciclaggio: verifica del cliente da fare');
    else if (C.piuMesi(c.verifica_data, +i['mesi_' + c.rischio]) < oggi()) m.push('Antiriciclaggio: verifica da rinnovare');
    if (c.documento_scadenza && c.documento_scadenza < oggi()) m.push('Documento di identità scaduto');
    if (c.pep && c.rischio !== 'molto') m.push('Persona politicamente esposta: serve la verifica rafforzata');
  }
  if (!c.mandato_data) m.push('Mandato con preventivo scritto da firmare');
  if (!c.privacy_data) m.push('Informativa privacy da consegnare');
  return m;
}

// ---------- Pagine ----------
function disegna() {
  const tardi = D.scadenze.filter(s => !s.fatta && s.data < oggi() && !cl(s.cliente_id).archiviato).length;
  const voci = [['oggi', 'Oggi'], ['clienti', 'Clienti'], ['scadenze', 'Scadenze', tardi], ['pratiche', 'Pratiche'], ['contabilita', 'Contabilità'], ['report', 'KPI e report'], ['compensi', 'I miei compensi'], ['impostazioni', 'Impostazioni']];
  // Il ridisegno sostituisce i pulsanti: il fuoco torna su quello usato, così si continua da tastiera.
  const q = document.activeElement?.closest?.('#pagina [data-az], #menu [data-az]')?.dataset, sel = q && `[data-az="${CSS.escape(q.az)}"][data-id="${CSS.escape(q.id || '')}"]`;
  const m = $('#menu'); m.hidden = false;
  m.innerHTML = `<strong><img src="icona.svg" alt="" width="34" height="34">${esc(D.impostazioni.studio_nome || 'LorySoft')}</strong><button data-az="cerca" title="Ctrl+K">Cerca</button>` + voci.map(([k, t, n]) => `<a href="#" data-az="vai" data-id="${k}" ${vista.p === k || (vista.p === 'cliente' && k === 'clienti') ? 'aria-current="page"' : ''}>${t}${n ? `<b aria-label="${n} in ritardo">${n}</b>` : ''}</a>`).join('')
    + `<button class="fondo" data-az="blocca">Blocca</button><button data-az="esci">Chiudi programma</button>`;
  $('#pagina').innerHTML = pagine[vista.p](); filtriPagina();
  if (sel) ($(sel) || $('#pagina')).focus({ preventScroll: true });
}
const testa = (t, az = '', sotto = '') => `<div class="testa"><div><div class="con-info"><h1>${esc(t)}</h1>${info(vista.p)}</div>${sotto ? `<span class="tenue">${esc(sotto)}</span>` : ''}</div><div class="azioni">${az}</div></div>`;
const blocco = (t, corpo, az = '') => `<section class="blocco"><div class="testa"><h2>${esc(t)}</h2><div class="azioni">${az}</div></div>${corpo}</section>`;

function rigaScadenza(s, conCliente = true) {
  const tardi = !s.fatta && s.data < oggi(), presto = !s.fatta && !tardi && s.data <= fra(7);
  return `<tr class="${s.fatta ? 'fatta' : ''}"><td><input type="checkbox" data-cambia="fatta" data-id="${s.id}" ${s.fatta ? 'checked' : ''} aria-label="Fatta: ${esc(s.titolo)}"></td>
    <td class="data">${dt(s.data)} ${tardi ? '<span class="tag r">In ritardo</span>' : presto ? '<span class="tag a">Entro 7 giorni</span>' : ''}</td><td><span class="tit">${esc(s.titolo)}</span>${s.note ? `<br><small>${esc(s.note)}</small>` : ''}</td>
    ${conCliente ? `<td>${nomeCliente(s.cliente_id)}</td>` : ''}<td class="num">${euro(s.importo)}</td><td class="fine">${tardi && ravvDi(s) ? bt('ravvScad', 'Ravvedimento', s.id, 'piccolo') : ''}${bt('scadenza', 'Modifica', s.id, 'piccolo')}</td></tr>`;
}
const tabScadenze = (v, conC, vuoto) => tabella(['Fatta', 'Entro il', 'Cosa', ...(conC ? ['Cliente'] : []), '>Importo', ''], v.map(s => rigaScadenza(s, conC)), vuoto);
function rigaPratica(p, conC = true) {
  const k = D.checklist.filter(x => x.pratica_id === p.id), n = k.filter(x => x.ricevuto).length;
  return `<tr><td>${bt('pratica', `${p.tipo} ${p.anno}`, p.id, 'link')}</td>${conC ? `<td>${nomeCliente(p.cliente_id)}</td>` : ''}<td><span class="tag ${p.stato === 'Mancano documenti' ? 'a' : /Inviata|Conclusa/.test(p.stato) ? 'v' : ''}">${esc(p.stato)}</span></td><td>${k.length ? `${n} di ${k.length} ricevuti` : '—'}</td></tr>`;
}
const tabPratiche = (v, conC, vuoto) => tabella(['Pratica', ...(conC ? ['Cliente'] : []), 'Stato', 'Documenti'], v.map(p => rigaPratica(p, conC)), vuoto);
const perData = (a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id, perDataInv = (a, b) => perData(b, a);
const anni = (...liste) => { const y = +oggi().slice(0, 4), s = new Set([y + 1, y, y - 1]); liste.flat().forEach(d => d && s.add(+d.slice(0, 4))); return [...s].sort((a, b) => b - a); };
const sceltaAnno = lista => `<label>Anno <select data-filtro="anno">${lista.map(a => `<option ${+vista.anno === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>`;

const pagine = {
  oggi() {
    if (!D.clienti.length) return testa('Benvenuto') + blocco('Per iniziare', `<ol class="passi"><li><b>Controlla le impostazioni</b>: nome dello studio, regime fiscale, percentuali. ${bt('vai', 'Apri le impostazioni', 'impostazioni', 'link')}</li><li><b>Inserisci il primo cliente</b>, per esempio lo studio dentistico.</li><li><b>Crea le scadenze dell’anno</b>: il programma le propone in base al tipo di cliente e tu le confermi.</li><li><b>Importa le fatture XML</b> dalla pagina Contabilità.</li></ol>${bt('nuovoCliente', 'Aggiungi il primo cliente', '', 'primo')}`);
    const g = +D.impostazioni.giorni_preavviso, att = x => !cl(x.cliente_id).archiviato;
    const sc = D.scadenze.filter(s => !s.fatta && s.data <= fra(g) && att(s)).sort(perData), pr = D.pratiche.filter(p => !/Inviata|Conclusa/.test(p.stato) && att(p));
    const con = attivi().filter(c => c.tipo !== 'privato' && di('fatture', c.id).length).map(c => [c, passi(c, oggi().slice(0, 4))]).filter(x => x[1].length), co = D.compensi.filter(c => !c.incassato), man = attivi().map(c => [c, mancanze(c)]).filter(x => x[1].length);
    return testa('Oggi', bt('nuovaScadenza', 'Nuova scadenza') + bt('importaXML', 'Importa fatture XML', '', 'primo'), new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
      + promemoriaCopia()
      + blocco(`Scadenze: in ritardo e nei prossimi ${g} giorni`, tabScadenze(sc, true, 'Nessuna scadenza in arrivo.'), D.scadenze.length ? '' : bt('proponi', 'Crea le scadenze dell’anno', '', 'primo'))
      + blocco('Pratiche aperte', tabPratiche(pr, true, 'Nessuna pratica aperta.'), bt('nuovaPratica', 'Nuova pratica'))
      + (con.length ? blocco('Contabilità da completare', tabella(['Cliente', 'Da fare', ''], con.map(([c, p]) => `<tr><td>${nomeCliente(c.id)}</td><td>${p.map(x => esc(x[0])).join('<br>')}</td><td class="fine">${bt('apriConti', 'Apri', c.id, 'piccolo')}</td></tr>`))) : '')
      + (man.length ? blocco('Adempimenti verso i clienti da completare', tabella(['Cliente', 'Cosa manca'], man.map(([c, m]) => `<tr><td>${nomeCliente(c.id)}</td><td>${m.map(esc).join('<br>')}</td></tr>`))) : '')
      + (co.length ? blocco('Compensi da incassare', `<p><b>${euro(C.somma(co, C.netto))}</b> da ${co.length === 1 ? 'un compenso' : co.length + ' compensi'}.</p>${bt('vai', 'Apri i compensi', 'compensi')}`) : '');
  },
  clienti() {
    const q = (vista.q || '').toLowerCase(), v = D.clienti.filter(c => !!c.archiviato === !!vista.arch && [c.nome, c.cf, c.piva].join(' ').toLowerCase().includes(q)).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
    const pross = c => di('scadenze', c.id).filter(s => !s.fatta).sort(perData)[0];
    return testa('Clienti', bt('modelloClienti', 'Modello Excel (CSV)') + bt('importaClienti', 'Importa elenco') + (D.clienti.length ? bt('xlsClienti', 'Esporta in Excel') : '') + bt('nuovoCliente', 'Nuovo cliente', '', 'primo')) + `<section class="blocco"><div class="testa filtri"><label>Cerca <input type="search" data-filtro="q" value="${esc(vista.q)}" placeholder="Nome, codice fiscale, P. IVA"></label><label class="spunta"><input type="checkbox" data-filtro="arch" ${vista.arch ? 'checked' : ''}> Mostra gli archiviati</label></div>`
      + tabella(['Cliente', 'Tipo', 'Prossima scadenza', 'Da completare'], v.map(c => { const p = pross(c), m = mancanze(c).length; return `<tr><td>${nomeCliente(c.id)}</td><td>${esc(c.dentista ? 'Studio dentistico' : etichetta(TIPI, c.tipo))}</td><td>${p ? `${dt(p.data)} · ${esc(p.titolo)}` : '—'}</td><td>${m ? `<span class="tag a">${m} ${m === 1 ? 'punto' : 'punti'}</span>` : '<span class="tag v">In regola</span>'}</td></tr>`; }), q ? 'Nessun cliente trovato.' : vista.arch ? 'Nessun cliente archiviato.' : 'Non ci sono ancora clienti.') + '</section>';
  },
  cliente() {
    const c = D.clienti.find(x => x.id === vista.id); if (!c) return pagine.clienti();
    const m = mancanze(c), s = di('scadenze', c.id).sort(perData), doc = di('documenti', c.id), fineCons = c.fine_incarico && C.piuMesi(c.fine_incarico, 12 * +D.impostazioni.anni_conservazione);
    const dato = (t, v) => v ? `<div><dt>${esc(t)}</dt><dd>${esc(v)}</dd></div>` : '';
    return testa(c.nome, (c.tipo !== 'privato' ? bt('apriConti', 'Apri contabilità', c.id) : '') + bt('modificaCliente', 'Modifica dati', c.id, 'primo'), (c.dentista ? 'Studio dentistico · ' : '') + etichetta(TIPI, c.tipo) + (c.archiviato ? ' · Archiviato' : ''))
      + (m.length ? `<div class="avviso"><b>Da completare</b><br>${m.map(esc).join('<br>')}</div>` : '')
      + blocco('Dati', `<dl class="dati">${dato('Codice fiscale', c.cf)}${dato('Partita IVA', c.piva)}${dato('Email', c.email)}${dato('Telefono', c.telefono)}${dato('Indirizzo', c.indirizzo)}${dato('Antiriciclaggio', etichetta(RISCHI, c.rischio))}${dato('Ultima verifica', dt(c.verifica_data))}${dato('Mandato firmato', dt(c.mandato_data))}${dato('Privacy consegnata', dt(c.privacy_data))}${dato('Fine incarico', dt(c.fine_incarico))}${dato('Conservare almeno fino al', dt(fineCons || ''))}${dato('Note', c.note)}</dl>`)
      + blocco('Scadenze', tabScadenze(s.filter(x => !x.fatta || vista.tutte), false, 'Nessuna scadenza aperta.') + (s.some(x => x.fatta) ? bt('mostraFatte', vista.tutte ? 'Nascondi quelle fatte' : 'Mostra anche quelle fatte', '', 'link') : ''), bt('nuovaScadenza', 'Aggiungi', c.id) + bt('proponi', 'Crea le scadenze dell’anno', c.id))
      + blocco('Pratiche', tabPratiche(di('pratiche', c.id), false, 'Nessuna pratica.'), bt('nuovaPratica', 'Nuova pratica', c.id))
      + blocco('Documenti', tabella(['Nome', 'Caricato il', ''], doc.map(d => `<tr><td><a href="/api/documento/${d.id}" target="_blank" rel="noopener">${esc(d.nome)}</a></td><td class="data">${dt(d.data)}</td><td class="fine">${bt('eliminaDoc', 'Elimina', d.id, 'piccolo pericolo')}</td></tr>`), 'Nessun documento caricato.'), bt('carica', 'Carica documenti', c.id))
      + blocco('Privacy e chiusura del rapporto', `<p>Se il cliente chiede una copia dei propri dati, scaricali qui. Quando il rapporto finisce, archivia il cliente: i documenti vanno conservati, quindi non eliminarlo prima del termine.</p><div class="azioni"><a class="bottone" href="/api/cliente/${c.id}/dati">Scarica i dati del cliente</a>${c.archiviato ? bt('riattiva', 'Riattiva cliente', c.id) : bt('archivia', 'Archivia cliente', c.id)}${bt('eliminaCliente', 'Elimina definitivamente', c.id, 'pericolo')}</div>`);
  },
  scadenze() {
    vista.anno ??= oggi().slice(0, 4);
    const v = D.scadenze.filter(s => s.data.startsWith(vista.anno) && (vista.fatte || !s.fatta) && !cl(s.cliente_id).archiviato && (!vista.q || (s.titolo + cl(s.cliente_id).nome).toLowerCase().includes(vista.q.toLowerCase()))).sort(perData);
    return testa('Scadenze', (D.scadenze.length ? bt('xlsScadenze', 'Esporta in Excel') : '') + bt('nuovaScadenza', 'Aggiungi') + bt('proponi', 'Crea le scadenze dell’anno', '', 'primo')) + `<section class="blocco"><div class="testa filtri"><div class="azioni">${sceltaAnno(anni(D.scadenze.map(s => s.data)))}<label>Cerca <input type="search" data-filtro="q" value="${esc(vista.q)}" placeholder="IMU, 730, cliente…"></label></div><label class="spunta"><input type="checkbox" data-filtro="fatte" ${vista.fatte ? 'checked' : ''}> Mostra anche quelle fatte</label></div>${tabScadenze(v, true, `Nessuna scadenza aperta nel ${vista.anno}.`)}</section>`;
  },
  pratiche() {
    const v = D.pratiche.filter(p => (vista.stato ? p.stato === vista.stato : p.stato !== 'Conclusa') && !cl(p.cliente_id).archiviato).sort((a, b) => b.anno - a.anno || b.id - a.id);
    return testa('Pratiche', bt('nuovaPratica', 'Nuova pratica', '', 'primo')) + `<section class="blocco"><div class="testa filtri"><label>Stato <select data-filtro="stato"><option value="">Tutte quelle non concluse</option>${STATI.map(s => `<option ${vista.stato === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>${tabPratiche(v, true, 'Nessuna pratica da mostrare.')}</section>`;
  },
  contabilita() {
    const lista = attivi().filter(c => c.tipo !== 'privato'); vista.anno ??= oggi().slice(0, 4);
    const c = D.clienti.find(x => x.id === +vista.id) || lista.find(x => x.dentista) || lista[0];
    if (!c) return testa('Contabilità') + blocco('Serve un cliente con partita IVA', `<p>Aggiungi lo studio dentistico, una ditta o una società. Poi potrai importare le fatture XML.</p>${bt('nuovoCliente', 'Nuovo cliente', '', 'primo')}`);
    vista.id = c.id;
    const sch = [['riepilogo', 'Riepilogo'], ...(c.dentista ? [['pazienti', 'Pazienti']] : []), ['fatture', 'Fatture'], ['prima', 'Prima nota'], ['registri', 'Registri IVA'], ['partite', 'Saldi'], ['ritenute', 'Ritenute'], ['beni', 'Beni'], ['doppia', 'Partita doppia'], ['bilancio', 'Bilancio'], ['imposte', 'Imposte'], ['chiusura', 'Chiusura']];
    if (!sch.some(s => s[0] === vista.s)) vista.s = 'riepilogo';
    return testa('Contabilità', bt('esporta', 'Esporta', c.id) + bt('importaXML', 'Importa fatture XML', '', 'primo'))
      + `<div class="azioni filtri" style="margin-bottom:16px"><label>Cliente <select data-filtro="id">${[...lista, ...(lista.includes(c) ? [] : [c])].map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>${sceltaAnno(anni(['fatture', 'movimenti', 'sanitarie'].flatMap(t => di(t, c.id).map(x => x.data))))}</div>
      <div class="schede" role="tablist">${sch.map(([k, t]) => `<button role="tab" aria-selected="${vista.s === k}" tabindex="${vista.s === k ? 0 : -1}" data-az="scheda" data-id="${k}">${t}</button>`).join('')}</div>${info(vista.s, true)}` + conti[vista.s](c, String(vista.anno));
  },
  compensi() {
    const v = [...D.compensi].sort(perDataInv), y = oggi().slice(0, 4), inc = v.filter(c => c.incassato.startsWith(y));
    return testa('I miei compensi', (D.compensi.length ? bt('xlsCompensi', 'Esporta in Excel') : '') + bt('nuovoCompenso', 'Nuovo compenso', '', 'primo'))
      + blocco('Situazione', `<dl class="dati"><div><dt>Da incassare</dt><dd><b>${euro(C.somma(v.filter(c => !c.incassato), C.netto))}</b></dd></div><div><dt>Incassato nel ${y}</dt><dd><b>${euro(C.somma(inc, C.netto))}</b></dd></div><div><dt>Onorari incassati nel ${y}</dt><dd>${euro(C.somma(inc, c => c.onorario))}</dd></div><div><dt>Ritenute subite nel ${y}</dt><dd>${euro(C.somma(inc, c => c.ritenuta))}</dd></div></dl>`)
      + blocco('Elenco', '<p class="tenue">Questo è un promemoria degli incassi. La fattura elettronica va emessa con il tuo servizio di fatturazione.</p>' + tabella(['Data', 'Cliente', 'Descrizione', '>Onorario', '>Cassa', '>IVA e bollo', '>Ritenuta', '>Da ricevere', 'Incasso', ''], v.map(c => `<tr><td class="data">${dt(c.data)}</td><td>${nomeCliente(c.cliente_id)}</td><td>${esc(c.descrizione)}</td><td class="num">${euro(c.onorario)}</td><td class="num">${euro(c.cassa)}</td><td class="num">${euro(c.iva + c.bollo)}</td><td class="num">${euro(-c.ritenuta || 0)}</td><td class="num"><b>${euro(C.netto(c))}</b></td><td>${c.incassato ? `<span class="tag v">${dt(c.incassato)}</span>` : '<span class="tag a">Da incassare</span>'}</td><td class="fine">${bt('compenso', 'Modifica', c.id, 'piccolo')}</td></tr>`), 'Nessun compenso registrato.'));
  },
  impostazioni() {
    const i = D.impostazioni;
    return testa('Impostazioni')
      + blocco('Studio e parcella', `<dl class="dati"><div><dt>Nome dello studio</dt><dd>${esc(i.studio_nome || '—')}</dd></div><div><dt>Regime</dt><dd>${esc(i.studio_regime)}</dd></div><div><dt>Cassa previdenza</dt><dd>${esc(i.cassa)}%</dd></div><div><dt>IVA</dt><dd>${esc(i.iva)}%</dd></div><div><dt>Ritenuta d’acconto</dt><dd>${esc(i.ritenuta)}%</dd></div></dl>`, bt('impStudio', 'Modifica'))
      + blocco('Protocolli delle fatture', `<p>${i.protocollo_manuale === '1' ? '<b>Manuale.</b> Le fatture importate restano senza numero finché non lo assegni tu, nell’ordine che vuoi.' : '<b>Automatica.</b> Ogni fattura prende il numero dopo l’ultimo, in ordine di data.'}</p><p class="tenue">Puoi scegliere diversamente per un singolo cliente, da Contabilità, Fatture, “Protocolli”.</p>`, bt('impProtocollo', 'Modifica'))
      + blocco('Antiriciclaggio e conservazione', `<p>Ogni quanto rinnovare la verifica del cliente, in base al rischio. Controlla i valori con le Regole tecniche del Consiglio nazionale in vigore.</p><dl class="dati">${[['non', 'Non significativo'], ['poco', 'Poco significativo'], ['abbastanza', 'Abbastanza significativo'], ['molto', 'Molto significativo']].map(([k, t]) => `<div><dt>${t}</dt><dd>ogni ${esc(i['mesi_' + k])} mesi</dd></div>`).join('')}<div><dt>Conservazione documenti</dt><dd>${esc(i.anni_conservazione)} anni dalla fine dell’incarico</dd></div></dl>`, bt('impNorme', 'Modifica'))
      + blocco('Proroghe delle scadenze', `<p>Se una legge o un decreto sposta un termine, registra qui la nuova data: aggiorna le scadenze ancora aperte e quelle che creerai.</p>` + tabella(['Scadenza', 'Nuova data', ''], D.proroghe.map(p => `<tr><td>${esc(p.titolo)}</td><td class="data">${dt(p.data)}</td><td class="fine">${bt('eliminaProroga', 'Togli', p.id, 'piccolo')}</td></tr>`), 'Nessuna proroga registrata.'), bt('proroga', 'Registra una proroga'))
      + blocco('Deducibilità dei costi', regoleCosti(), bt('modificaRegola', 'Aggiorna una regola'))
      + bloccoVoci()
      + bloccoConti()
      + blocco('Nomi e codici dei conti', `<p>Cambia il nome di qualsiasi costo o conto e scrivi i codici del tuo piano dei conti. I calcoli e i movimenti già registrati restano uguali.</p>${(n => n ? `<p class="tenue">${n}</p>` : '')([[Object.keys(JSON.parse(i.nomi || '{}')).length, 'rinominati'], [Object.keys(conti_()).length, 'con codice']].filter(x => x[0]).map(x => x.join(' ')).join(', '))}`, bt('impConti', 'Modifica'))
      + blocco('Categorie delle entrate', '<p>Sono le voci che trovi in prima nota.</p>', bt('impCategorie', 'Modifica'))
      + blocco('Accesso e avvisi', `<p>Blocco automatico dopo ${esc(i.minuti_blocco)} minuti senza uso. Avvisi per le scadenze dei prossimi ${esc(i.giorni_preavviso)} giorni.</p>`, bt('impAccesso', 'Modifica') + bt('cambiaPassword', 'Cambia password'))
      + blocco('Copia di sicurezza', `<p>Scarica spesso una copia e tienila fuori da questo computer, per esempio su una chiavetta cifrata. Contiene tutti i dati e i documenti e <b>non è protetta da password</b>.</p><p class="tenue">I dati sono in: ${esc(D.cartella)}</p>`, `<a class="bottone primo" href="/api/backup">Scarica copia</a>${bt('ripristina', 'Ripristina una copia')}${bt('cartella', 'Apri cartella dati')}`);
  }
};

// Le copie giornaliere stanno sullo stesso computer: se si rompe il disco serve quella scaricata.
function promemoriaCopia() {
  const u = D.impostazioni.ultima_copia, n = u ? Math.round((new Date(oggi()) - new Date(u)) / 864e5) : null; if (!D.fatture.length && !D.movimenti.length && !D.sanitarie.length || n !== null && n < 15) return '';
  return `<p class="avviso">${n === null ? 'Non hai ancora scaricato una copia di sicurezza.' : `L’ultima copia di sicurezza è di ${n} giorni fa.`} Se il computer si rompe, i dati si recuperano solo da lì. <a href="/api/backup">Scarica copia</a> e tienila su una chiavetta o un altro disco.</p>`;
}
function regoleCosti() {
  const y = oggi().slice(0, 4), g = regole(), v = (k, c) => pct(F.regola(`${k}.${c}`, y, g));
  const cond = (k, n) => [n.trac && 'serve un pagamento tracciabile', k === 'vitto' && `professionisti: massimo ${pct(F.regola('vitto_limite', y, g))} dei compensi`, k === 'rappresentanza' && `professionisti: massimo ${pct(F.regola('rappresentanza_limite', y, g))} dei compensi; imprese: 1,5% dei ricavi`, k === 'formazione' && `professionisti: massimo ${F.regola('formazione_limite', y, g).toLocaleString('it-IT')} € all’anno`].filter(Boolean).join('; ');
  const el = Object.entries(F.NATURE).filter(([, n]) => !n.fuori && !n.valuta), diversi = el.filter(([k, n]) => F.regola(k + '.p', y, g) < 100 || F.regola(k + '.i', y, g) < 100 || cond(k, n));
  const mod = Object.entries(g).flatMap(([a, r]) => Object.entries(r).map(([k, n]) => `<li><span>Dal ${esc(a)}: ${esc(nomeRegola(k))} = ${String(n).replace('.', ',')}</span>${bt('togliRegola', 'Togli', a + '|' + k, 'piccolo')}</li>`));
  return `<p>Il programma applica queste regole in base alla natura del costo. Le altre voci sono deducibili al 100% se riguardano l’attività. Regole verificate a dicembre 2026: se la legge cambia, registra la modifica dall’anno in cui vale.</p>${tabella(['Natura del costo', '>Professionisti', '>Imprese', 'Condizioni'], diversi.map(([k, n]) => `<tr><td>${esc(n.n)}</td><td class="num">${v(k, 'p')}</td><td class="num">${v(k, 'i')}</td><td>${esc(cond(k, n)) || '—'}</td></tr>`))}${mod.length ? `<h3>Modifiche registrate</h3><ul class="lista">${mod.join('')}</ul>` : ''}`;
}
const nomeRegola = k => F.LIMITI[k]?.n || `${nomeVoce(k.split('.')[0])}, ${k.endsWith('.p') ? 'professionisti' : 'imprese'}: %`;
const NONESCLUSA = 'Contributi del titolare, imposte, prelievi e acquisti da ammortizzare sono fuori dal risultato.';
const conti = {
  riepilogo(c, a) {
    const r = C.riepilogo(a, di('sanitarie', c.id), di('movimenti', c.id), di('cespiti', c.id), ctx(c)), riga = (t, n, cls = '') => `<tr class="${cls}"><td>${esc(t)}</td><td class="num">${euro(n)}</td></tr>`;
    let h = daFare(c, a) + bloccoControlli(c, a);
    if (c.regime === 'forfettario') h += `<p class="avviso">Questo cliente è in regime forfettario: il reddito si calcola con il coefficiente di redditività sugli incassi. Le spese qui sotto servono solo per controllo.</p>`;
    h += blocco(`Entrate e uscite ${a} (per data di pagamento)`, `<div class="tab"><table><tbody>${c.dentista ? riga('Incassi dai pazienti', r.pazienti) : ''}${riga(c.dentista ? 'Altre entrate' : 'Entrate', r.altre)}${riga('Totale entrate', r.pazienti + r.altre, 'tot')}${Object.entries(r.voci).sort((x, y) => y[1].deducibile - x[1].deducibile).map(([k, v]) => `<tr><td>${esc(nomeVoce(k))}${v.speso !== v.deducibile ? `<br><small>Spesi ${euro(v.speso)}, deducibili ${euro(v.deducibile)}</small>` : ''}${[...v.avvisi].map(x => `<br><span class="tag a">${esc(x)}</span>`).join('')}</td><td class="num">${euro(-v.deducibile || 0)}</td></tr>`).join('')}${riga('Ammortamento deducibile dei beni strumentali', -r.ammortamenti || 0)}${riga('Risultato stimato', r.risultato, 'tot')}</tbody></table></div>
      <p class="tenue">Prospetto di lavoro da verificare prima della dichiarazione. ${c.tipo === 'societa_capitali' || c.regime === 'ordinaria' ? '<b>In contabilità ordinaria conta la competenza: usa la scheda Bilancio.</b> ' : ''}${NONESCLUSA}${r.bolli ? ` Bolli addebitati ai pazienti: ${euro(r.bolli)}, non inclusi.` : ''}</p>${Object.keys(r.escluse).length ? '<h3>Movimenti esclusi dal risultato</h3>' + tabella(['Voce', '>Entrate', '>Uscite'], Object.entries(r.escluse).map(([k, v]) => `<tr><td>${esc(nomeVoce(k))}</td><td class="num">${euro(v.entrate)}</td><td class="num">${euro(v.uscite)}</td></tr>`)) : ''}`, '<button data-az="stampa">Stampa</button>');
    if (c.dentista) {
      const s = di('sanitarie', c.id), da = s.filter(x => x.incassata.startsWith(a) && !x.inviata_sts && !x.opposizione), inv = s.filter(x => x.incassata.startsWith(a) && x.inviata_sts), opp = s.filter(x => x.incassata.startsWith(a) && x.opposizione);
      h += blocco(`Tessera Sanitaria: spese pagate nel ${a}`, `<dl class="dati"><div><dt>Da inviare</dt><dd><b>${da.length}</b></dd></div><div><dt>Già inviate</dt><dd>${inv.length}</dd></div><div><dt>Escluse per opposizione del paziente</dt><dd>${opp.length}</dd></div></dl><p class="tenue">L’invio si fa dal sito Sistema TS o dal software dello studio. Qui registri che è stato fatto. Il termine è tra le scadenze del cliente.</p>`, da.length ? bt('segnaSTS', 'Segna come inviate', c.id) : '');
      const imp = C.somma(s.filter(x => x.data.startsWith(a)), x => x.imponibile);
      h += blocco('IVA dello studio dentistico', imp ? `<p>Nel ${a} ci sono ${euro(imp)} di prestazioni con IVA (per esempio estetiche). Percentuale di detraibilità calcolata: <b>${C.proRata(a, s)}%</b>. Verifica il pro-rata e gli obblighi di liquidazione e dichiarazione IVA.</p>` : `<p>Nel ${a} risultano solo prestazioni di cura esenti: l’IVA sugli acquisti resta un costo e i pagamenti sono registrati IVA compresa.</p>`);
    }
    return h;
  },
  registri(c, a) {
    const reg = vista.reg || 'ricevuta', per = vista.per || '', nel = d => d.startsWith(a) && (!per || (per[0] === 'T' ? Math.ceil(+d.slice(5, 7) / 3) === +per[1] : d.slice(5, 7) === per));
    const tot = {}, somma = q => { const k = q.aliquota ? pct(q.aliquota) : q.natura_iva || '0%', e = tot[k] ??= { i: 0, t: 0 }; e.i += q.imponibile; e.t += q.imposta; };
    const righe = vociRegistro(c, reg, nel).flatMap(v => v.aliquote.map((q, i) => { if (!v.annullata) somma(q); return `<tr>${i ? '<td></td><td></td><td></td><td></td>' : `<td class="data"><b>${esc(v.prot)}</b></td><td class="data">${dt(v.registrata)}</td><td>${esc(v.numero)}<br><small>${dt(v.data)}</small></td><td>${esc(v.nome)}<br><small>${esc(v.codice)}${v.annullata ? ' · Annullata' : ''}</small></td>`}<td>${v.annullata ? '' : q.aliquota ? pct(q.aliquota) : esc(q.natura_iva || '0%')}${q.esigibilita === 'S' ? '<br><small>Scissione pagamenti</small>' : q.esigibilita === 'D' ? '<br><small>IVA differita</small>' : ''}</td><td class="num">${euro(q.imponibile)}</td><td class="num">${euro(q.imposta)}</td></tr>`; }));
    const opz = [['', 'Tutto l’anno'], ...[1, 2, 3, 4].map(n => ['T' + n, n + '° trimestre']), ...MESI.map((m, i) => [String(i + 1).padStart(2, '0'), m[0].toUpperCase() + m.slice(1)])], nomePer = opz.find(o => o[0] === per)[1].toLowerCase();
    let h = `<div class="azioni filtri" style="margin-bottom:16px"><label>Registro <select data-filtro="reg"><option value="ricevuta" ${reg === 'ricevuta' ? 'selected' : ''}>Acquisti</option><option value="emessa" ${reg === 'emessa' ? 'selected' : ''}>Vendite</option></select></label><label>Periodo <select data-filtro="per">${opz.map(([k, t]) => `<option value="${k}" ${k === per ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>`
      + blocco(`Registro IVA ${REGISTRO[reg].toLowerCase()} ${a}, ${nomePer}`, `<p class="solo-stampa">${esc(c.nome)} · P. IVA ${esc(c.piva)} · C.F. ${esc(c.cf)}</p>` + tabella(['Prot.', 'Registrata', 'Documento', reg === 'emessa' ? 'Cliente' : 'Fornitore', 'Aliquota', '>Imponibile', '>Imposta'], righe, 'Nessuna registrazione nel periodo.')
        + (righe.length ? '<h3>Totali per aliquota</h3>' + tabella(['Aliquota o natura', '>Imponibile', '>Imposta'], [...Object.entries(tot).sort().map(([k, e]) => `<tr><td>${esc(k)}</td><td class="num">${euro(e.i)}</td><td class="num">${euro(e.t)}</td></tr>`), `<tr class="tot"><td>Totale</td><td class="num">${euro(C.somma(Object.values(tot), e => e.i))}</td><td class="num">${euro(C.somma(Object.values(tot), e => e.t))}</td></tr>`]) : ''), righe.length ? '<button data-az="stampa">Stampa registro</button>' : '');
    const cor = reg === 'emessa' ? corrispettivi(c, a).filter(m => nel(m.data)).sort(perData) : [];
    if (cor.length) h += blocco('Incassi senza fattura (corrispettivi)', tabella(['Data', 'Descrizione', '>Imponibile', '>Imposta', '>Totale'], [...cor.map(m => `<tr><td class="data">${dt(m.data)}</td><td>${esc(m.descrizione)}</td><td class="num">${euro(m.importo - m.iva)}</td><td class="num">${euro(m.iva)}</td><td class="num">${euro(m.importo)}</td></tr>`), `<tr class="tot"><td></td><td>Totale</td><td class="num">${euro(C.somma(cor, m => m.importo - m.iva))}</td><td class="num">${euro(C.somma(cor, m => m.iva))}</td><td class="num">${euro(C.somma(cor, m => m.importo))}</td></tr>`]));
    if (!c.periodo_iva || c.regime === 'forfettario') return h + blocco('Liquidazione IVA', `<p>Per questo cliente non sono previste liquidazioni IVA. Se cambia, scegli “Mensile” o “Trimestrale” nei dati del cliente.</p>`);
    const L = calcolaLiquidazione(c, a);
    return h + blocco(`Liquidazione IVA ${a}, ${c.periodo_iva}`, tabella(['Periodo', '>IVA vendite', '>IVA detraibile', '>Credito precedente', '>Interessi 1%', '>Da versare o a credito', 'Entro il'], L.v.map(p => `<tr><td>${nomePeriodo(c, p.i)}</td><td class="num">${euro(p.debito)}</td><td class="num">${euro(p.credito)}</td><td class="num">${euro(p.riporto)}</td><td class="num">${euro(p.interessi)}</td><td class="num"><b>${euro(Math.abs(p.saldo))}</b>${p.acconto ? `<br><small>tolto l’acconto di ${euro(p.acconto)}</small>` : ''}${p.saldo < 0 ? '<br><small>a credito</small>' : ''}</td><td class="data">${p.saldo > 0 ? `${dt(p.entro)}<br>${(d => bt('ivaVersata', d ? `Versata il ${dt(d)}` : 'Segna versata', `${c.id}|${a}|${p.i}|${d || ''}`, 'link leggero'))(daSegnare(c.id, a, 'iva-' + p.i))}${p.saldo <= 10000 && p.i < L.v.length - 1 && !daSegnare(c.id, a, 'iva-' + p.i) ? '<br><small>Fino a 100 € puoi versarla con il periodo dopo</small>' : ''}` : '—'}</td></tr>`))
      + (L.avvisi.length ? `<div class="avviso" style="margin-top:14px"><b>Da controllare</b><br>${L.avvisi.map(esc).join('<br>')}</div>` : '') + '<p class="tenue">Calcolo per data di registrazione, da verificare prima dell’F24. Non considera pro-rata e IVA per cassa.</p>', (L.anticipabili || L.anticipa ? bt('iva15', L.anticipa ? 'Detrazione anticipata: attiva' : 'Detrazione anticipata', `${c.id}|${a}|${L.anticipa ? 1 : ''}`) : '') + bt('accontoIva', L.acconto ? 'Acconto di dicembre' : L.storico ? `Acconto di dicembre: ${euro(L.storico)}` : 'Acconto di dicembre', `${c.id}|${a}|${L.storico}`) + bt('creditoIva', 'Credito dell’anno prima', c.id)) + bloccoLipe(c, a, L);
  },
  ritenute(c, a) {
    const v = C.ritenute(a, di('fatture', c.id), di('movimenti', c.id)), mesi = [...new Set(v.map(x => x.periodo))], par = k => D.parametri.find(p => p.cliente_id === c.id && p.anno === a && p.chiave === k)?.valore, forn = {};
    for (const x of v) { const e = forn[x.fattura.controparte_codice || x.fattura.controparte] ??= { n: x.fattura.controparte, c: x.fattura.controparte_codice, p: 0, r: 0 }; e.p += x.pagato; e.r += x.ritenuta; }
    return blocco(`Ritenute d’acconto pagate nel ${a}`, '<p class="tenue">Lette dalle fatture XML quando registri il pagamento. Si versano con F24 entro il 16 del mese dopo, di norma con codice tributo 1040. Fino a ' + euro(Math.round(F.regola('versamento_minimo', a, regole()) * 100)) + ' puoi sommarle al versamento dopo, ma non oltre il 16 dicembre; quelle di dicembre si versano entro il 16 gennaio. Le ritenute sugli stipendi restano nel programma paghe.</p>' + tabella(['Mese di pagamento', 'Fornitori', '>Da versare', 'Entro il', 'Versamento', ''], mesi.map(m => { const x = v.filter(e => e.periodo === m), fatto = par('ritenute-' + m.slice(5)), entro = C.versamento(m); return `<tr><td>${MESI[+m.slice(5) - 1]} ${a}</td><td>${x.map(e => `${esc(e.fattura.controparte)}, fatt. ${esc(e.fattura.numero)}: ${euro(e.ritenuta)}`).join('<br>')}</td><td class="num"><b>${euro(C.somma(x, e => e.ritenuta))}</b></td><td class="data">${dt(entro)}</td><td>${fatto ? `<span class="tag v">Versate il ${dt(fatto)}</span>` : `<span class="tag ${entro < oggi() ? 'r' : 'a'}">${entro < oggi() ? 'In ritardo' : 'Da versare'}</span>`}</td><td class="fine">${!fatto && entro < oggi() ? bt('ravvRit', 'Ravvedimento', `${c.id}|${m}`, 'piccolo') : ''}${bt('ritenutaVersata', fatto ? 'Modifica' : 'Segna versate', `${c.id}|${m}|${fatto || ''}`, 'piccolo')}</td></tr>`; }), `Nessuna ritenuta nel ${a}.`))
      + (v.length ? blocco(`Riepilogo per la Certificazione Unica, compensi ${a}`, tabella(['Fornitore', 'P. IVA o codice fiscale', '>Totale pagato', '>Ritenute'], Object.values(forn).sort((x, y) => x.n.localeCompare(y.n, 'it')).map(e => `<tr><td>${esc(e.n)}</td><td>${esc(e.c)}</td><td class="num">${euro(e.p)}</td><td class="num">${euro(e.r)}</td></tr>`)) + '<p class="tenue">Il totale pagato comprende IVA, cassa e rimborsi: per la Certificazione Unica separa il compenso lordo dalle somme non soggette.</p>') : '');
  },
  pazienti(c, a) {
    const v = di('sanitarie', c.id).filter(x => x.data.startsWith(a) || x.incassata.startsWith(a)).sort(perDataInv), tot = x => x.esente + x.imponibile + x.iva + x.bollo;
    return blocco('Fatture ai pazienti', `<p class="tenue">Le fatture per cure a persone fisiche non passano dal Sistema di Interscambio: inseriscile qui o importale da Excel. Non scrivere diagnosi o cure.</p>` + tabella(['Numero', 'Data', 'Paziente', '>Totale', 'Pagamento', 'Tessera Sanitaria', ''], v.map(x => `<tr><td>${esc(x.numero)}</td><td class="data">${dt(x.data)}</td><td>${esc(x.paziente || '—')}</td><td class="num">${euro(tot(x))}</td><td>${x.incassata ? `${dt(x.incassata)}${x.metodo ? ' · ' + esc(x.metodo) : ''}${notaBanca(c, x)}` : '<span class="tag a">Da incassare</span>'}</td><td>${x.opposizione ? '<span class="tag">Opposizione</span>' : x.inviata_sts ? `<span class="tag v">Inviata</span>` : x.incassata ? '<span class="tag a">Da inviare</span>' : '—'}</td><td class="fine">${bt('sanitaria', 'Modifica', x.id, 'piccolo')}</td></tr>`), `Nessuna fattura ai pazienti nel ${a}.`), (di('sanitarie', c.id).some(x => !x.incassata) ? bt('incassaPazienti', 'Registra più incassi', c.id) : '') + bt('modelloCSV', 'Scarica modello Excel (CSV)') + bt('importaCSV', 'Importa da CSV', c.id) + bt('nuovaSanitaria', 'Aggiungi', c.id, 'primo'));
  },
  fatture(c, a) {
    const v = di('fatture', c.id).filter(x => x.data.startsWith(a) || x.registrata.startsWith(a)).sort((x, y) => x.registrata.slice(0, 4) === y.registrata.slice(0, 4) && x.verso === y.verso ? ordProt(y) - ordProt(x) : perDataInv(x, y));
    const q = (vista.fq || '').toLowerCase(), m = vista.fm || '', prove = { pagare: f => f.verso === 'ricevuta' && !f.annullata && residuo(f), scadute: f => f.verso === 'ricevuta' && !f.annullata && residuo(f) && f.scadenza && f.scadenza < oggi(), incassare: f => f.verso === 'emessa' && !f.annullata && residuo(f), associare: daAssociare, protocollo: f => !f.protocollo }, pr = campoPeriodo('fp', v.map(f => f.data)), chi = [...new Set(v.map(f => f.controparte))].sort((x, y) => x.localeCompare(y, 'it')), ff = chi.includes(vista.ff) ? vista.ff : '', fv = vista.fv || '';
    const tutte = v.length, visti = v.filter(f => (!prove[m] || prove[m](f)) && pr.dentro(f.data) && (!ff || f.controparte === ff) && (!fv || f.verso === fv) && (!q || `${f.controparte} ${f.numero} ${f.protocollo ?? ''} ${(f.totale / 100).toFixed(2).replace('.', ',')}`.toLowerCase().includes(q))), MAX = 200;
    const cerca = tutte ? `<div class="filtri auto"><label>Cerca <input type="search" data-filtro="fq" value="${esc(vista.fq || '')}" placeholder="Fornitore, numero, importo…"></label><label>Mostra <select data-filtro="fm">${[['', 'Tutte'], ['associare', 'Da associare'], ...(di('fatture', c.id).some(f => !f.protocollo) ? [['protocollo', 'Senza protocollo']] : []), ['pagare', 'Da pagare'], ['scadute', 'Pagamento scaduto'], ['incassare', 'Da incassare']].map(([k, t]) => `<option value="${k}" ${k === m ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${v.some(f => f.verso === 'emessa') && v.some(f => f.verso === 'ricevuta') || fv ? `<label>Tipo <select data-filtro="fv">${scelte([['', 'Tutte'], ['ricevuta', 'Ricevute'], ['emessa', 'Emesse']], fv)}</select></label>` : ''}${chi.length > 1 ? `<label>Fornitore o cliente <select data-filtro="ff">${scelte([['', 'Tutti'], ...chi.map(x => [x, x])], ff)}</select></label>` : ''}${pr.html}${q || m || ff || fv || pr.attivo ? bt('togliFiltri', 'Togli filtri', 'fq fm ff fv fp', 'piccolo') : ''}<small role="status">${visti.length === tutte ? `${tutte} fatture` : `${visti.length} di ${tutte} fatture${visti.length ? ['ricevuta', 'emessa'].map(z => [z, visti.filter(f => f.verso === z && !f.annullata)]).filter(z => z[1].length).map(z => ` · ${z[0] === 'emessa' ? 'Emesse' : 'Ricevute'} ${euro(C.somma(z[1], f => f.totale))}`).join('') : ''}`}${visti.length > MAX ? `, mostrate le prime ${MAX}: usa la ricerca per restringere` : ''}</small></div>` : '';
    return blocco('Fatture elettroniche', cerca + tabella(['Protocollo', 'Fattura', 'Fornitore o cliente', '>Totale', 'Situazione', ''], visti.slice(0, MAX).map(f => { const res = residuo(f); return `<tr><td class="data">${f.protocollo ? bt('protocollo', `${f.protocollo}/${f.registrata.slice(0, 4)}`, f.id, 'link') : bt('protocollo', 'Assegna', f.id, 'piccolo primo')}<br><small>${REGISTRO[f.verso]}, ${dt(f.registrata)}</small></td><td>${bt('vedi', f.numero, f.id, 'link')}<br><small>${dt(f.data)}</small></td><td>${esc(f.controparte)}<br><small>${f.verso === 'emessa' ? 'Emessa' : 'Ricevuta'}${/TD0[48]/.test(f.tipo) ? ' · Nota di credito' : ''}</small></td><td class="num">${euro(f.totale)}<br><small>di cui IVA ${euro(f.iva)}</small></td><td>${f.annullata ? '<span class="tag">Annullata</span>' : res === 0 ? '<span class="tag v">Saldata</span>' : `<span class="tag a">Restano ${euro(res)}</span>${f.scadenza ? `<br><small>${f.scadenza < oggi() ? 'Scaduta il' : 'Scade il'} ${dt(f.scadenza)}</small>` : ''}`}${f.corretta ? '<br><small>Inserita o corretta a mano</small>' : ''}${daAssociare(f) ? '<br><span class="tag a">Righe da associare</span>' : ''}</td><td class="fine">${f.verso === 'ricevuta' && !f.annullata ? bt('associa', 'Righe', f.id, 'piccolo') : ''} ${res && !f.annullata ? bt('paga', f.verso === 'emessa' ? 'Incasso' : 'Pagamento', f.id, 'piccolo') : ''} ${f.annullata ? '' : bt('eliminaFattura', 'Elimina', f.id, 'piccolo pericolo')}</td></tr>`; }), tutte ? 'Nessuna fattura corrisponde ai filtri.' : `Nessuna fattura nel ${a}. Usa “Importa fatture XML”: puoi scegliere più file o uno ZIP.`), (tutte ? bt('pagaTante', 'Registra più pagamenti', c.id + '|ricevuta') : '') + (di('fatture', c.id).some(f => prove.incassare(f)) ? bt('pagaTante', 'Registra più incassi', c.id + '|emessa') : '') + bt('aManoFattura', 'Aggiungi a mano', c.id) + bt('mappature', 'Fornitori associati', c.id) + bt('protocolli', 'Protocolli', c.id));
  },
  prima(c, a) {
    const pb = vista.pb || '', v = di('movimenti', c.id).filter(x => x.data.startsWith(a) && (!pb || P.liquidita(x) === pb || x.conto === pb)).sort(perDataInv);
    return bloccoBanche(c, a) + blocco('Prima nota', (c.dentista ? '<p class="tenue">Gli incassi dalle fatture ai pazienti sono già contati: non inserirli di nuovo qui.</p>' : '') + filtroBanche(c, pb) + tabella(['Data', 'Descrizione', 'Categoria', 'Metodo', '>Entrata', '>Uscita', ''], v.map(m => `<tr><td class="data">${dt(m.data)}</td><td>${esc(m.descrizione)}</td><td>${esc(giroconto(m) || nomeVoce(m.categoria))}${m.verso === 'uscita' && !giroconto(m) ? (d => `<br><small>${d.fuori ? 'Fuori dal reddito dell’attività' : `Deducibile ${pct(d.pct)}`}${d.avviso && !d.fuori ? ' · ' + esc(d.avviso) : ''}</small>`)(F.deducibilita(m, ctx(c))) : ''}</td><td>${esc(m.metodo)}${notaBanca(c, m)}</td><td class="num">${m.verso === 'entrata' ? euro(m.importo) : ''}</td><td class="num">${m.verso === 'uscita' ? euro(m.importo) : ''}</td><td class="fine">${m.fattura_id ? '' : bt('copia', 'Copia', m.id, 'piccolo') + ' '}${bt('movimento', 'Modifica', m.id, 'piccolo')}</td></tr>`), `Nessun movimento nel ${a}.`), bt('nuovaEntrata', 'Aggiungi entrata', c.id) + bt('nuovaUscita', 'Aggiungi uscita', c.id) + bt('f24', 'Registra F24', c.id) + (estratto?.id === c.id ? bt('riprendiBanca', 'Riprendi estratto conto', c.id) : '') + bt('banca', 'Importa estratto conto', c.id, 'primo'));
  },
  beni(c, a) {
    return blocco('Beni strumentali', '<p class="tenue">Attrezzature che si ammortizzano in più anni, come riuniti, radiografici e autoclavi. L’aliquota è proposta dalla tabella ministeriale in base al tipo di bene.</p>' + tabella(['Bene', 'Acquisto', '>Costo', '>Aliquota', `>Quota ${a}`, '>Deducibile', '>Residuo', ''], di('cespiti', c.id).sort(perData).map(b => { const q = C.quota(b, +a), dopo = +b.data.slice(0, 4) > +a; return `<tr><td>${esc(b.descrizione)}${b.dismesso ? `<br><small>Dismesso il ${dt(b.dismesso)}</small>` : ''}</td><td class="data">${dt(b.data)}</td><td class="num">${euro(b.costo)}</td><td class="num">${String(b.aliquota).replace('.', ',')}%</td><td class="num">${dopo ? '—' : euro(q.quota)}</td><td class="num">${dopo ? '—' : euro(C.quotaDeducibile(b, +a, ctx(c)))}</td><td class="num">${euro(q.residuo)}</td><td class="fine">${bt('bene', 'Modifica', b.id, 'piccolo')}</td></tr>`; }), 'Nessun bene registrato.'), bt('nuovoBene', 'Aggiungi bene', c.id, 'primo'));
  }
};
// Quanto si paga davvero: con la scissione dei pagamenti il cliente non versa l'IVA; con l'inversione contabile l'IVA non va al fornitore.
const dovuto = f => f.verso === 'emessa' ? f.totale - C.somma((X.aliquote.get(f.id) || []).filter(q => q.esigibilita === 'S'), q => q.imposta) : f.tipo === 'TD16' ? 0 : C.INTEGRAZIONE.test(f.tipo) ? f.totale - f.iva : f.totale;
// Con la numerazione manuale una fattura può essere ancora senza numero: nei registri va in fondo.
const ordProt = f => f.protocollo ?? 1e9 + f.id, prot = f => f.protocollo ?? 'da assegnare';
const residuo = f => dovuto(f) - (X.pagato.get(f.id) || 0);
const catUscita = c => Object.entries(F.NATURE).filter(([k]) => c.dentista || k !== 'laboratorio').map(([k]) => [k, nomeVoce(k)]), catEntrata = () => [...D.impostazioni.categorie_entrata.split('\n').filter(Boolean), F.PERSONALI];

function ivaDetraibile(f) { const v = associate(f), lorda = C.somma(v, x => x.r.importo * x.r.aliquota / 100), detr = C.somma(v, x => x.r.importo * x.r.aliquota / 100 * F.IVA[x.codice].d / 100); return lorda ? F.tondo(f.iva * detr / lorda) : 0; }
// Nell'inversione contabile al fornitore si paga il solo imponibile.
const dividiPagamento = (f, v, imp, prima = X.pagato.get(f.id) || 0) => C.INTEGRAZIONE.test(f.tipo) ? F.dividi({ ...f, iva: 0, totale: f.totale - f.iva }, v.map(x => ({ ...x, r: { ...x.r, aliquota: 0 } })), imp, prima) : F.dividi(f, v, imp, prima);
// IVA di un incasso, anche a rate: differenza tra due totali progressivi, così l'ultima rata chiude al centesimo.
const ivaIncasso = (f, imp, prima = X.pagato.get(f.id) || 0) => Math.round(f.iva * (prima + imp) / f.totale) - Math.round(f.iva * prima / f.totale);
const corrispettivi = (c, a) => di('movimenti', c.id).filter(m => m.verso === 'entrata' && !m.fattura_id && m.iva && m.data.startsWith(a));
// IVA a debito e detraibile di un cliente, con gli elementi che il programma non può decidere da solo.
// Fattura del periodo prima, ricevuta e registrata nello stesso anno entro il 15 del mese dopo (per i trimestrali, del secondo mese dopo il trimestre):
// la legge permette di detrarla nel periodo dell'operazione.
function anticipabile(c, f) {
  const m = +f.data.slice(5, 7), r = f.registrata; if (f.data.slice(0, 4) !== r.slice(0, 4) || C.INTEGRAZIONE.test(f.tipo)) return false;
  const n = +r.slice(5, 7), g = +r.slice(8); if (c.periodo_iva === 'mensile') return n === m + 1 && g <= 15;
  const fine = Math.ceil(m / 3) * 3; return n === fine + 1 || n === fine + 2 && g <= 15;
}
function calcolaLiquidazione(c, a) {
  const acq = [], ven = [], avv = new Set(), anticipa = !!daSegnare(c.id, a, 'iva_15'), ant = { n: 0, i: 0 }, ap = { n: 0, i: 0 }, nel = f => f.registrata.startsWith(a) && !f.annullata; let daAss = 0;
  for (const f of di('fatture', c.id).filter(nel)) {
    const al = X.aliquote.get(f.id) || [];
    if (al.some(q => q.esigibilita === 'D')) avv.add(`Fattura ${f.numero} di ${f.controparte}: IVA a esigibilità differita, inserita alla registrazione.`);
    // base: imponibile per i prospetti, senza le somme fuori campo IVA (i fornitori forfettari contano).
    const base = C.somma(al.filter(q => !/^N(1|2\.2)$/.test(q.natura_iva) || f.verso === 'ricevuta' && q.natura_iva !== 'N1' && /^RF(02|19|21)$/.test(f.regime_fornitore)), q => q.imponibile);
    if (f.verso === 'emessa') { ven.push({ data: f.registrata, base, imposta: C.somma(al.filter(q => q.esigibilita !== 'S'), q => q.imposta) }); continue; }
    const v = associate(f);
    const prima = anticipabile(c, f), det = ivaDetraibile(f), y = +f.data.slice(0, 4), scarto = +a - y; acq.push({ data: prima && anticipa ? f.data : f.registrata, base, imposta: det }); if (prima) { ant.n++; ant.i += det; }
    if (det && scarto > (y >= 2026 ? 2 : 1)) avv.add(`Fattura ${f.numero} di ${f.controparte} del ${dt(f.data)}: il termine per detrarre l’IVA potrebbe essere scaduto.`);
    else if (det && scarto === 1) { ap.n++; ap.i += det; }
    if (C.INTEGRAZIONE.test(f.tipo)) ven.push({ data: f.registrata, imposta: f.iva });
    else if (al.some(q => /^N6/.test(q.natura_iva))) avv.add(`Fattura ${f.numero} di ${f.controparte}: inversione contabile da integrare con l’IVA.`);
    if (v.some(x => !x.fonte)) daAss++;
  }
  di('sanitarie', c.id).filter(s => s.data.startsWith(a)).forEach(s => ven.push({ data: s.data, base: s.esente + s.imponibile, imposta: s.iva }));
  // Incassi con IVA e senza fattura: corrispettivi. Per gli acquisti la detrazione richiede invece la fattura.
  corrispettivi(c, a).forEach(m => ven.push({ data: m.data, base: m.importo - m.iva, imposta: m.iva }));
  const senza = di('movimenti', c.id).filter(m => m.verso === 'uscita' && !m.fattura_id && m.iva && m.data.startsWith(a)).length;
  if (senza) avv.add(`${senza === 1 ? 'Un’uscita ha' : senza + ' uscite hanno'} IVA detraibile ma nessuna fattura: non è conteggiata. Registra la fattura con “Aggiungi a mano”.`);
  if (ant.i && !anticipa) avv.add(`${ant.n === 1 ? 'Una fattura registrata' : ant.n + ' fatture registrate'} entro il termine di legge: puoi detrarre ${euro(ant.i)} già nel periodo dell’operazione. Usa “Detrazione anticipata”.`);
  if (ap.i) avv.add(`${ap.n === 1 ? 'Una fattura è' : ap.n + ' fatture sono'} del ${a - 1} ma registrate nel ${a}: l’IVA (${euro(ap.i)}) è detratta nel ${a}, che è la scelta prudente.`);
  if (daAss) avv.add(`${daAss} fatture hanno righe da associare: la loro IVA detraibile è provvisoria.`);
  // Il credito dell'anno prima si riporta da solo, se non è stato scritto a mano.
  const scritto = daSegnare(c.id, a, 'credito_iva'), prec = String(a - 1), ultima = [...di('fatture', c.id), ...di('sanitarie', c.id).map(s => ({ registrata: s.data }))].some(f => f.registrata < a) ? calcolaLiquidazione(c, prec).v.at(-1) : null;
  const cred = scritto != null ? +scritto : Math.max(-(ultima?.saldo || 0), 0), acconto = +(daSegnare(c.id, a, 'acconto_iva') || 0), storico = Math.round(Math.max((ultima?.saldo || 0) + (ultima?.acconto || 0), 0) * .88);
  if (scritto == null && cred) avv.add(`Credito di ${euro(cred)} riportato dal ${prec}. Se ne hai chiesto il rimborso o l’hai compensato, correggilo con “Credito dell’anno prima”.`);
  const v = C.liquidazione(a, c.periodo_iva, acq, ven, cred, acconto), min = Math.round(F.regola('versamento_minimo', a, regole()) * 100), pic = v.slice(0, -1).filter(p => p.saldo > 0 && p.saldo <= min);
  if (pic.length) avv.add(`${pic.map(p => `${nomePeriodo(c, p.i)}: ${euro(p.saldo)}`).join(', ')}. Fino a ${euro(min)} puoi rinviare il versamento e sommarlo a quello dopo, ma non oltre il 16 dicembre.`);
  return { v, acq, ven, anticipa, anticipabili: ant.n, avvisi: [...avv], storico: storico >= 10329 ? storico : 0, acconto, cred };
}
// Prossimi passi della contabilità, in ordine di lavoro.
function passi(c, a) {
  const fa = di('fatture', c.id).filter(f => !f.annullata), ass = fa.filter(daAssociare), pag = fa.filter(f => residuo(f) && f.verso === 'ricevuta'), scad = pag.filter(f => f.scadenza && f.scadenza < oggi()), p = [];
  if (!fa.length) p.push(['Importa le prime fatture dei fornitori', bt('importaXML', 'Importa', '', 'piccolo')]);
  if (ass.length) p.push([`${ass.length === 1 ? 'Una fattura ha' : ass.length + ' fatture hanno'} righe da associare a un costo`, bt('associaTutte', 'Associa ora', c.id, 'piccolo primo')]);
  const np = di('fatture', c.id).filter(f => !f.protocollo); if (np.length) p.push([`${np.length === 1 ? 'Una fattura' : np.length + ' fatture'} senza numero di protocollo`, bt('protocolli', 'Assegna', `${c.id}|${np[0].verso}|${np[0].registrata.slice(0, 4)}`, 'piccolo')]);
  if (pag.length) p.push([`${pag.length === 1 ? 'Una fattura fornitore' : pag.length + ' fatture fornitori'} senza pagamento registrato${scad.length ? `, ${scad.length} già scadut${scad.length === 1 ? 'a' : 'e'}` : ''}`, bt('daPagare', 'Vedi', '', 'piccolo')]);
  const rit = [...new Set([String(a - 1), a].flatMap(y => C.ritenute(y, fa, di('movimenti', c.id)).map(x => x.periodo)))].filter(m => !D.parametri.some(q => q.cliente_id === c.id && q.anno === m.slice(0, 4) && q.chiave === 'ritenute-' + m.slice(5)));
  if (rit.length) p.push([`Ritenute da versare: ${rit.map(m => `${MESI[+m.slice(5) - 1]} ${m.slice(0, 4)} (entro il ${dt(C.versamento(m))})`).join(', ')}`, bt('scheda', 'Vedi', 'ritenute', 'piccolo')]);
  const val = di('movimenti', c.id).filter(m => m.verso === 'uscita' && m.data.startsWith(a) && /valutare|Indica come|da indicare/.test(F.deducibilita(m, ctx(c)).avviso || '')).length;
  if (val) p.push([`${val === 1 ? 'Un costo' : val + ' costi'} senza le informazioni per dedurlo`, bt('scheda', 'Vedi', 'prima', 'piccolo')]);
  return p;
}
const daFare = (c, a) => { const p = passi(c, a); return p.length ? blocco('Da fare', `<ul class="lista">${p.map(([t, b]) => `<li><span>${esc(t)}</span>${b}</li>`).join('')}</ul>`) : ''; };

// ---------- Moduli ----------
// Gli elementi senza file né parti collegate si possono recuperare subito dopo l'eliminazione.
const RECUPERA = ['movimenti', 'scadenze', 'sanitarie', 'cespiti'];
const elimina = (tab, id, cosa, dopo) => conferma('Eliminare?', RECUPERA.includes(tab) ? `${cosa} sarà eliminato. Subito dopo potrai annullare.` : `${cosa} sarà eliminato e non si potrà recuperare.`, 'Elimina', async () => {
  const x = RECUPERA.includes(tab) && D[tab].find(y => y.id === +id); await api('DELETE', `dati/${tab}/${id}`); dopo?.(); await ricarica();
  messaggio('Eliminato', 0, x && (async () => { const { id: _, ...v } = x; await api('POST', 'dati/' + tab, v); await ricarica('Ripristinato'); }));
});
function moduloDati(tab, x, titolo, campi, extra = {}) {
  modulo({ titolo, campi, valori: x || extra.valori, cambia: extra.cambia, intro: extra.intro, elimina: x && (() => elimina(tab, x.id, titolo.replace(/^Modifica /, 'Questo elemento: '))),
    salva: async v => { Object.assign(v, extra.fissi); if ('cliente_id' in v) v.cliente_id = +v.cliente_id; extra.prepara?.(v); await api(x ? 'PUT' : 'POST', `dati/${tab}` + (x ? '/' + x.id : ''), v); await ricarica('Salvato'); } });
}
function formCliente(c) {
  const pro = v => v.tipo !== 'privato', dent = v => pro(v) && v.dentista;
  modulo({ titolo: c ? 'Modifica cliente' : 'Nuovo cliente', valori: c || {}, bottone: c ? 'Salva' : 'Aggiungi cliente', campi: [
    { k: 'tipo', l: 'Tipo di cliente', t: 'select', opt: TIPI, def: 'privato', largo: true },
    { k: 'nome', l: 'Nome e cognome o denominazione', req: true, largo: true },
    { k: 'cf', l: 'Codice fiscale' }, { k: 'piva', l: 'Partita IVA', se: pro, aiuto: 'Serve per riconoscere le fatture XML' },
    { k: 'email', l: 'Email' }, { k: 'telefono', l: 'Telefono' }, { k: 'indirizzo', l: 'Indirizzo', largo: true },
    { k: 't1', t: 'titolo', l: 'Situazione fiscale' },
    { k: 'dentista', l: 'È uno studio dentistico', t: 'check', se: pro, aiuto: 'Aggiunge fatture ai pazienti, Tessera Sanitaria ed ENPAM; l’IVA sugli acquisti è trattata come costo' },
    { k: 'attivita', l: 'Tipo di attività', t: 'select', opt: [['professionista', 'Professionista o studio associato'], ['impresa', 'Impresa']], def: 'professionista', se: v => (v.tipo === 'ditta' || v.tipo === 'societa_persone') && !v.dentista, aiuto: 'Cambia le percentuali e i limiti di deducibilità' },
    { k: 'dichiarazione', l: 'Dichiarazione dei redditi', t: 'select', opt: [['730', '730'], ['redditi', 'Redditi persone fisiche'], ['', 'Nessuna']], def: '730', se: v => !pro(v) },
    { k: 'regime', l: 'Regime contabile', t: 'select', opt: [['semplificata', 'Semplificata o professionista'], ['ordinaria', 'Ordinaria'], ['forfettario', 'Forfettario']], def: 'semplificata', se: pro },
    { k: 'periodo_iva', l: 'Liquidazione IVA', t: 'select', opt: [['', 'Nessuna (solo operazioni esenti)'], ['mensile', 'Mensile'], ['trimestrale', 'Trimestrale']], def: '', se: v => pro(v) && v.regime !== 'forfettario' },
    { k: 'imu', l: 'Paga l’IMU', t: 'check' }, { k: 'sostituto', l: 'Ha dipendenti o paga compensi con ritenuta', t: 'check', se: pro, aiuto: 'Aggiunge F24 ritenute, Certificazione Unica e 770' },
    { k: 'inps_fissi', l: 'Versa i contributi fissi INPS artigiani o commercianti', t: 'check', se: v => pro(v) && !v.dentista },
    { k: 't2', t: 'titolo', l: 'Antiriciclaggio, mandato e privacy' },
    { k: 'rischio', l: 'Verifica antiriciclaggio', t: 'select', opt: RISCHI, def: '', largo: true, aiuto: 'Valuta il rischio secondo le Regole tecniche. Non è richiesta se redigi e trasmetti soltanto dichiarazioni fiscali.' },
    ...[{ k: 'verifica_data', l: 'Data dell’ultima verifica', t: 'date' }, { k: 'documento_scadenza', l: 'Scadenza documento di identità', t: 'date' }, { k: 'titolare', l: 'Titolare effettivo', aiuto: 'Chi possiede o controlla l’attività', largo: true }, { k: 'pep', l: 'Persona politicamente esposta', t: 'check' }].map(x => ({ ...x, se: v => v.rischio && v.rischio !== 'esente' })),
    { k: 'mandato_data', l: 'Mandato con preventivo firmato il', t: 'date' }, { k: 'privacy_data', l: 'Informativa privacy consegnata il', t: 'date' },
    { k: 'fine_incarico', l: 'Fine dell’incarico', t: 'date' }, { k: 'note', l: 'Note', t: 'area' }],
    cambia(v, nota) { const n = s => s.replace(/\s/g, '').toUpperCase(); nota('cf', n(v.cf) && !C.cfValido(n(v.cf)) ? '⚠ Il codice fiscale non sembra corretto' : ''); nota('piva', n(v.piva) && !C.pivaValida(n(v.piva)) ? '⚠ La partita IVA non sembra corretta' : ''); },
    async salva(v) {
      if (v.tipo === 'privato') Object.assign(v, { dentista: false, sostituto: false, inps_fissi: false, periodo_iva: '', regime: '', piva: '' }); else v.dichiarazione = '';
      if (v.tipo === 'societa_capitali') v.attivita = 'impresa'; else if (v.dentista) v.attivita = 'professionista';
      if (v.dentista) v.inps_fissi = false; if (v.regime === 'forfettario') v.periodo_iva = '';
      const p = v.piva.replace(/\s/g, ''), doppio = p && D.clienti.find(x => x.piva === p && x.id !== c?.id); if (doppio) throw Error(`Questa partita IVA è già di ${doppio.nome}.`);
      const id = await api(c ? 'PUT' : 'POST', 'dati/clienti' + (c ? '/' + c.id : ''), v); vista = { p: 'cliente', id }; await ricarica(c ? 'Salvato' : 'Cliente aggiunto');
    } });
}
const formScadenza = (x, id) => moduloDati('scadenze', x, x ? 'Modifica scadenza' : 'Nuova scadenza', [{ k: 'cliente_id', l: 'Cliente', t: 'select', opt: optClienti(x?.cliente_id), req: true, largo: true }, { k: 'titolo', l: 'Cosa va fatto', req: true, largo: true }, { k: 'data', l: 'Entro il', t: 'date', req: true }, { k: 'importo', l: 'Importo in euro', t: 'euro' }, { k: 'note', l: 'Note', t: 'area' }], { valori: { cliente_id: id || '' } });
// Modalità di pagamento del tracciato XML.
const MODALITA = { MP01: 'Contanti', MP02: 'Assegno', MP03: 'Assegno', MP05: 'Bonifico', MP08: 'Carta o POS', MP12: 'Addebito diretto', MP16: 'Addebito diretto', MP17: 'Addebito diretto', MP19: 'Addebito diretto', MP20: 'Addebito diretto', MP21: 'Addebito diretto' };
const associate = f => { if (!X.ass.has(f.id)) X.ass.set(f.id, F.associazioni(f, X.righe.get(f.id) || [], D.mappature, !ivaIndetraibile(cl(f.cliente_id)))); return X.ass.get(f.id); };
const daAssociare = f => f.verso === 'ricevuta' && !f.annullata ? associate(f).filter(x => !x.fonte).length : 0;
// Associa ogni riga a natura del costo e codice IVA, ricordando la scelta per il fornitore.
// poi: 'paga' apre il pagamento, 'altre' passa alla fattura successiva.
function formAssocia(id, poi) {
  const f = D.fatture.find(x => x.id === id), c = cl(f.cliente_id), v = associate(f), detrae = !ivaIndetraibile(c), nat = catUscita(c);
  const sel = (n, i, opt, val) => `<select data-${n}="${i}" aria-label="${n === 'nat' ? 'Natura del costo' : 'Codice IVA'}, riga ${i + 1}">${opt.map(([k, t]) => `<option value="${esc(k)}" ${k === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const opzIva = x => [['', `Automatico: ${F.IVA[x.auto].n}`], ...Object.entries(F.IVA).map(([k, i]) => [k, i.n])];
  const w = apriFinestra(`<div class="dentro">${titoloInfo('Associa le righe', 'associa')}<p><b>${esc(f.controparte)}</b>, fattura ${esc(f.numero)} del ${dt(f.data)}, protocollo ${prot(f)}. Controlla le proposte e conferma. Per il costo scrivi una parola, per esempio “corriere”, e premi Invio.</p>
    ${v.length > 1 ? `<div class="campi" style="margin-bottom:14px">${v.length > 5 ? `<div><label for="cercariga">Cerca tra le ${v.length} righe</label><input id="cercariga" type="search" autocomplete="off" placeholder="Parola o importo…"><small id="nrighe" role="status"></small></div>` : ''}<div><label for="tutte" id="ltutte">Stessa natura per tutte le righe</label><select id="tutte"><option value="">Lascia le scelte qui sotto</option>${nat.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></div></div>` : ''}
    ${tabella(['Descrizione', '>Importo', 'IVA', 'Natura del costo', 'Codice IVA'], v.map((x, i) => `<tr><td>${esc(x.r.descrizione)}<br><small>${x.fonte ? 'Associata: ' + x.fonte.toLowerCase() : 'Da confermare'}</small></td><td class="num">${euro(x.r.importo)}</td><td class="data">${x.r.aliquota ? pct(x.r.aliquota) : esc(x.r.natura_iva || '0%')}</td><td>${sel('nat', i, [['', 'Scegli…'], ...nat], x.natura)}</td><td>${sel('iva', i, opzIva(x), x.scelto)}</td></tr>`))}
    <fieldset style="border:0;padding:0;margin:18px 0 0"><legend style="font-weight:600;padding:0">Ricorda la scelta</legend>${[['fornitore', 'Per tutte le fatture di questo fornitore'], ['descrizione', 'Per questo fornitore, solo con queste descrizioni'], ['una', 'Solo per questa fattura']].map(([k, t]) => `<label style="font-weight:400;display:flex;gap:10px;padding:5px 0"><input type="radio" name="ricorda" value="${k}" style="width:20px;min-height:0;height:20px;margin:2px 0">${t}</label>`).join('')}</fieldset>
    <div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Annulla</button><button class="primo" id="asi">Conferma</button></div></div>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
  const scelte = () => v.map((x, i) => ({ id: x.r.id, natura: $(`[data-nat="${i}"]`, w).value, codice_iva: $(`[data-iva="${i}"]`, w).value })), radio = k => $(`[name=ricorda][value=${k}]`, w);
  // Una regola per tutto il fornitore ha senso solo se le righe hanno la stessa scelta.
  const agg = () => { const s = scelte(), pari = s.every(x => x.natura === s[0].natura && x.codice_iva === s[0].codice_iva); radio('fornitore').disabled = !pari || !f.controparte_codice; radio('descrizione').disabled = !f.controparte_codice; const ora = $('[name=ricorda]:checked', w); if (!ora || ora.disabled) radio(!f.controparte_codice ? 'una' : pari ? 'fornitore' : 'descrizione').checked = true; };
  w.querySelectorAll('[data-nat]').forEach((e, i) => e.addEventListener('change', () => { v[i].auto = F.codiceIVA(v[i].r, f.regime_fornitore, e.value, detrae); $(`[data-iva="${i}"] option`, w).textContent = `Automatico: ${F.IVA[v[i].auto].n}`; agg(); }));
  w.querySelectorAll('[data-iva]').forEach(e => e.addEventListener('change', agg));
  const vista_ = x => !x.closest('tr').hidden;
  if ($('#tutte')) $('#tutte').onchange = e => e.target.value && w.querySelectorAll('[data-nat]').forEach(x => { if (vista_(x)) { x.value = e.target.value; x.dispatchEvent(new Event('change')); } });
  if ($('#cercariga')) $('#cercariga').oninput = e => {
    e.stopPropagation(); const q = e.target.value.trim().toLowerCase(), imp = C.euroInCent(q); let n = 0;
    w.querySelectorAll('[data-nat]').forEach((x, i) => { const si = !q || q.split(/\s+/).every(p => v[i].r.descrizione.toLowerCase().includes(p)) || imp && v[i].r.importo === imp; x.closest('tr').hidden = !si; n += si ? 1 : 0; });
    $('#nrighe').textContent = q ? `${n} ${n === 1 ? 'riga trovata' : 'righe trovate'}. Le altre restano come sono.` : ''; $('#ltutte').textContent = q ? 'Stessa natura per le righe trovate' : 'Stessa natura per tutte le righe'; $('#tutte').value = ''; $('#tutte').dispatchEvent(new Event('change'));
  };
  // Con Invio si passa alla prossima riga senza costo; quando sono tutte complete, a Conferma.
  w.querySelectorAll('[data-nat],#tutte').forEach(s => cercabile(s, F.cercaVoci, () => { const r = [...w.querySelectorAll('[data-nat]')].find(x => !x.value && vista_(x)); (r ? r.nextElementSibling : $('#asi')).focus(); }));
  agg();
  $('#asi').onclick = async e => { e.target.disabled = true; try { await api('POST', 'associa', { fattura_id: id, ricorda: $('[name=ricorda]:checked', w).value, righe: scelte() }); await ricarica('Righe associate'); if (poi === 'paga') formPagamento(id); else if (poi === 'altre') azioni.associaTutte(c.id); } catch (x) { const m = $('.errore', w); m.textContent = x.message; m.hidden = false; e.target.disabled = false; } };
}
function formPagamento(id) {
  const f = D.fatture.find(x => x.id === id), c = cl(f.cliente_id), v = associate(f), res = residuo(f);
  if (v.some(x => !x.fonte)) return formAssocia(id, 'paga');
  const x = ctx(c), detrae = !ivaIndetraibile(c);
  modulo({ titolo: 'Registra pagamento', intro: `${f.controparte}, fattura ${f.numero} del ${dt(f.data)}. ${res !== dovuto(f) ? `Già pagati ${euro(dovuto(f) - res)} su ${euro(dovuto(f))}. ` : ''}Puoi pagarla tutta o solo in parte: l’importo si divide da solo tra i costi, in proporzione alle righe associate.`, valori: { importo: res, metodo: MODALITA[f.modalita] || 'Bonifico' },
    campi: [{ k: 'data', l: 'Data del pagamento', t: 'date', req: true }, { k: 'metodo', l: 'Pagato con', t: 'select', opt: [['', 'Non indicato'], ...METODI] }, ...campoBanca(c), { k: 'importo', l: 'Importo pagato in euro', t: 'euro', req: true, largo: true, aiuto: f.ritenuta ? 'Lascia l’importo pieno: la ritenuta è già calcolata qui sotto' : 'Se c’è una ritenuta d’acconto, indica l’importo prima della ritenuta' }],
    cambia(q, nota) {
      const imp = C.euroInCent(q.importo); if (!imp) return nota('importo', '');
      const rit = f.ritenuta ? Math.round(f.ritenuta * imp / f.totale) : 0;
      nota('importo', (rit ? `Al fornitore: ${euro(imp - rit)}. Ritenuta da versare con F24: ${euro(rit)}${q.data ? `, entro il ${dt(C.versamento(q.data.slice(0, 7)))}` : ''}.\n` : '') + dividiPagamento(f, v, imp).map(p => { const d = F.deducibilita({ categoria: p.natura, data: q.data || oggi(), metodo: q.metodo }, x), t = F.tetto(p.natura, 0, (q.data || oggi()).slice(0, 4), x); return `${nomeVoce(p.natura)}: ${euro(p.importo)}, ${d.fuori ? 'fuori dal reddito' : `deducibile ${pct(d.pct)}`}${detrae && p.iva ? `, IVA detraibile ${euro(p.iva)}` : ''}${d.avviso && !d.fuori ? ` (${d.avviso.toLowerCase()})` : ''}${t ? ` (limite annuo: ${t.testo})` : ''}`; }).join('\n'));
    },
    async salva(q) { if (!q.importo) throw Error('Indica l’importo pagato.'); await api('POST', 'pagamento', dividiPagamento(f, v, q.importo).map(p => ({ cliente_id: c.id, fattura_id: id, verso: 'uscita', data: q.data, metodo: q.metodo, banca: q.metodo === 'Contanti' ? 0 : +q.banca || 0, descrizione: `Fattura ${f.numero} ${f.controparte}`, categoria: p.natura, importo: p.importo, iva: p.iva, deducibile: null }))); await ricarica('Pagamento registrato'); } });
}
function formMovimento(x, c, verso, fatt) {
  const e = verso === 'entrata', res = fatt && residuo(fatt), detrae = !ivaIndetraibile(c), soglia = a => F.regola('bene_soglia', a, regole());
  // Con una fattura si registra qui solo l'incasso: i pagamenti ai fornitori passano da formPagamento.
  const quotaIva = imp => !fatt?.totale || !detrae || dovuto(fatt) !== fatt.totale ? 0 : ivaIncasso(fatt, imp);
  moduloDati('movimenti', x, x ? 'Modifica movimento' : fatt ? (e ? 'Registra incasso' : 'Registra pagamento') : e ? 'Nuova entrata' : 'Nuova uscita', [
    { k: 'descrizione', l: 'Descrizione', req: true, largo: true },
    { k: 'categoria', l: e ? 'Categoria' : 'Natura del costo', t: 'select', opt: [['', 'Scegli…'], ...(e ? catEntrata() : catUscita(c))], req: true, largo: true },
    ...(fatt || x?.fattura_id ? [] : [{ k: 'conto', l: 'Conto per la partita doppia', t: 'select', largo: true, opt: [['', 'Automatico'], ...contiTutti().flatMap(y => y[1]).map(k => [k, nomeConto(k)])], aiuto: 'Per F24, rate di prestiti e prelievi indica il conto preciso. Negli altri casi lascia “Automatico”.', se: v => v.conto || ['imposte', 'personali', 'contributi', F.PERSONALI].includes(v.categoria) }]),
    { k: 'data', l: e ? 'Data dell’incasso' : 'Data del pagamento', t: 'date', req: true }, { k: 'metodo', l: e ? 'Incassato con' : 'Pagato con', t: 'select', opt: [['', 'Non indicato'], ...METODI] }, ...campoBanca(c),
    { k: 'importo', l: 'Importo totale in euro', t: 'euro', req: true, aiuto: e ? '' : 'Se c’è una ritenuta d’acconto, indica l’importo prima della ritenuta' },
    { k: 'iva', l: e ? 'Di cui IVA' : 'Di cui IVA detraibile', t: 'euro', zero: true, aiuto: detrae ? 'Non conta come costo o ricavo' : 'Zero: per questo cliente l’IVA è un costo' },
    ...(e ? [] : [{ k: 'amano', l: 'Uso una percentuale di deducibilità diversa', t: 'check', aiuto: 'Solo per casi particolari: di norma la calcola il programma' }, { k: 'deducibile', l: 'Parte deducibile (%)', t: 'num', req: true, se: v => v.amano }])],
    { valori: { data: fatt ? '' : oggi(), iva: quotaIva(res), ...(fatt ? { descrizione: `Fattura ${fatt.numero} ${fatt.controparte}`, importo: res } : {}) }, fissi: { cliente_id: c.id, verso, fattura_id: x ? x.fattura_id : fatt?.id ?? null },
      cambia(v, nota, f, k) {
        seguiMetodo(c, e, v, f, k);
        if (fatt && k === 'importo') f.elements.iva.value = perCampo(quotaIva(C.euroInCent(v.importo) || 0));
        if (e) return;
        if (!k && x?.deducibile != null) { f.elements.amano.checked = v.amano = true; $('[data-campo="deducibile"]', f).hidden = false; }
        const n = F.NATURE[v.categoria], imp = C.euroInCent(v.importo) || 0, costo = imp - (C.euroInCent(f.elements.iva.value) || 0); if (!n) return nota('categoria', '');
        const q = v.amano ? C.numero(v.deducibile || 0) : 0; nota('deducibile', q >= 0 && q <= 100 ? '' : 'Scrivi un numero tra 0 e 100.'); if (!(q >= 0 && q <= 100)) return nota('categoria', '');
        const d = F.deducibilita({ ...v, data: v.data || oggi(), deducibile: v.amano ? q : null }, ctx(c)), t = F.tetto(v.categoria, 0, (v.data || oggi()).slice(0, 4), ctx(c));
        const r = [d.fuori ? 'Non entra tra i costi dell’attività.' : `Deducibile ${pct(d.pct)}${costo ? ': ' + euro(Math.round(costo * d.pct / 100)) : ''}.`];
        if (d.avviso && !d.fuori) r.push(d.avviso + '.'); if (t) r.push(`Limite annuo: ${t.testo}.`); if (n.nota) r.push(n.nota);
        if (n.bene && costo > Math.round(soglia((v.data || oggi()).slice(0, 4)) * 100)) r.push('⚠ Supera la soglia: va ammortizzato. Scegli “' + F.NATURE.beni.n + '”.');
        nota('categoria', r.join(' '));
      },
      prepara(v) {
        v.banca = v.metodo === 'Contanti' ? 0 : +v.banca || 0; if (v.conto && v.conto === P.liquidita(v)) throw Error('Il conto e la contropartita sono uguali: scegline uno diverso.');
        if (Math.abs(v.iva) > Math.abs(v.importo)) throw Error('L’IVA non può superare l’importo totale.');
        if (F.NATURE[v.categoria]?.bene && v.importo - v.iva > Math.round(soglia(v.data.slice(0, 4)) * 100)) throw Error('Questo bene supera la soglia per la deduzione immediata: scegli “' + F.NATURE.beni.n + '”.');
        if (e || !v.amano) v.deducibile = null; delete v.amano;
      } });
}
const formSanitaria = (x, c) => moduloDati('sanitarie', x, x ? 'Modifica fattura al paziente' : 'Nuova fattura al paziente', [
  { k: 'numero', l: 'Numero fattura', req: true }, { k: 'data', l: 'Data fattura', t: 'date', req: true }, { k: 'paziente', l: 'Paziente', largo: true, aiuto: 'Bastano iniziali o codice interno. Non scrivere informazioni sulla salute.' },
  { k: 'esente', l: 'Importo delle cure (esente IVA)', t: 'euro', zero: true }, { k: 'imponibile', l: 'Prestazioni estetiche (con IVA)', t: 'euro', zero: true }, { k: 'iva', l: 'IVA', t: 'euro', zero: true, se: v => C.euroInCent(v.imponibile) > 0 }, { k: 'bollo', l: 'Marca da bollo addebitata', t: 'euro', zero: true },
  { k: 'incassata', l: 'Pagata il', t: 'date', aiuto: 'Lascia vuoto se non è ancora pagata' }, { k: 'metodo', l: 'Metodo', t: 'select', opt: [['', 'Non indicato'], ...METODI] }, ...campoBanca(c),
  { k: 'opposizione', l: 'Il paziente si oppone all’invio alla Tessera Sanitaria', t: 'check' }, { k: 'inviata_sts', l: 'Inviata alla Tessera Sanitaria il', t: 'date' }],
  { valori: { data: oggi() }, fissi: { cliente_id: c.id }, prepara(v) { v.banca = v.metodo === 'Contanti' ? 0 : +v.banca || 0; if (!v.imponibile) v.iva = 0; if (v.esente + v.imponibile <= 0) throw Error('Indica l’importo della prestazione.'); },
    cambia(v, nota, f, k) {
      seguiMetodo(c, true, v, f, k);
      if (k === 'imponibile') f.elements.iva.value = perCampo(Math.round((C.euroInCent(v.imponibile) || 0) * .22));
      const e = C.euroInCent(v.esente); nota('bollo', e > C.euroInCent(D.impostazioni.bollo_soglia) && !C.euroInCent(v.bollo) ? `Sopra ${D.impostazioni.bollo_soglia} € serve la marca da ${D.impostazioni.bollo_importo} €. Indicala solo se addebitata al paziente.` : '');
      nota('metodo', v.metodo === 'Contanti' ? 'In contanti il paziente di norma non può detrarre la spesa' : '');
    } });
const formBene = (x, c) => moduloDati('cespiti', x, x ? 'Modifica bene' : 'Nuovo bene strumentale', [{ k: 'descrizione', l: 'Descrizione', req: true, largo: true }, { k: 'natura', l: 'Tipo di bene', t: 'select', opt: [['', 'Scegli…'], ...Object.entries(F.BENI).map(([k, b]) => [k, b.n])], req: true, largo: true }, { k: 'data', l: 'Data di acquisto', t: 'date', req: true }, { k: 'costo', l: 'Costo in euro', t: 'euro', req: true, aiuto: ivaIndetraibile(c) ? 'IVA compresa' : 'IVA esclusa, se detraibile' }, { k: 'aliquota', l: 'Aliquota annua (%)', t: 'num', req: true, aiuto: 'Proposta in base al tipo di bene' }, { k: 'dismesso', l: 'Venduto o dismesso il', t: 'date' }, { k: 'primo_ridotto', l: 'Quota dimezzata il primo anno', t: 'check', aiuto: 'È la regola per le imprese, non per i professionisti' }],
  { valori: { primo_ridotto: !professionista(c) }, fissi: { cliente_id: c.id }, intro: x ? '' : 'Quando registri il pagamento in prima nota, usa la natura “' + F.NATURE.beni.n + '”.',
    cambia(v, nota, f, k) {
      if (k === 'natura') { const a = F.BENI[v.natura]?.a; f.elements.aliquota.value = a == null ? '' : String(a).replace('.', ','); }
      const y = (v.data || oggi()).slice(0, 4), co = C.euroInCent(v.costo);
      nota('costo', co && co <= Math.round(F.regola('bene_soglia', y, regole()) * 100) ? 'Entro la soglia: puoi dedurlo subito in prima nota come “' + F.NATURE.piccoli_beni.n + '”.' : '');
      nota('natura', v.natura === 'auto' ? `Deducibile ${pct(F.percentuale('auto', y, ctx(c)))} su un costo massimo di ${euro(Math.round(F.regola('auto_massimale', y, regole()) * 100))}.` : c.dentista ? '' : 'I coefficienti proposti sono quelli dei servizi sanitari: per altre attività verifica la tabella ministeriale.');
    },
    prepara(v) { if (v.costo <= 0) throw Error('Il costo deve essere maggiore di zero.'); if (!(v.aliquota > 0 && v.aliquota <= 100)) throw Error('L’aliquota deve essere tra 0 e 100.'); if (v.dismesso && v.dismesso < v.data) throw Error('La dismissione non può precedere l’acquisto.'); } });
function formCompenso(x) {
  const rit = id => { const c = cl(+id); return !!c.tipo && c.tipo !== 'privato' && c.regime !== 'forfettario'; };
  moduloDati('compensi', x, x ? 'Modifica compenso' : 'Nuovo compenso', [{ k: 'cliente_id', l: 'Cliente', t: 'select', opt: optClienti(x?.cliente_id), req: true, largo: true }, { k: 'descrizione', l: 'Prestazione', req: true, largo: true }, { k: 'data', l: 'Data', t: 'date', req: true }, { k: 'onorario', l: 'Onorario in euro', t: 'euro', req: true }, { k: 'conRitenuta', l: 'Il cliente applica la ritenuta d’acconto', t: 'check' }, { k: 'incassato', l: 'Incassato il', t: 'date', largo: true }],
    { valori: { data: oggi() }, cambia(v, nota, f, k) {
      if (k === 'cliente_id') f.elements.conRitenuta.checked = v.conRitenuta = rit(v.cliente_id); else if (!k && x) f.elements.conRitenuta.checked = v.conRitenuta = x.ritenuta > 0;
      const o = C.euroInCent(v.onorario), p = o && C.parcella(o, v.conRitenuta, D.impostazioni);
      nota('onorario', p ? `Cassa ${euro(p.cassa)} · IVA ${euro(p.iva)}${p.bollo ? ' · Bollo ' + euro(p.bollo) : ''}${p.ritenuta ? ' · Ritenuta −' + euro(p.ritenuta) : ''} · Da ricevere ${euro(C.netto(p))}` : '');
    }, prepara(v) {
      if (v.onorario <= 0) throw Error('L’onorario deve essere maggiore di zero.');
      // Una parcella già salvata mantiene le percentuali di allora, se importo e ritenuta non cambiano.
      if (!x || x.onorario !== v.onorario || (x.ritenuta > 0) !== v.conRitenuta) Object.assign(v, C.parcella(v.onorario, v.conRitenuta, D.impostazioni)); delete v.conRitenuta;
    } });
}
function formPratica(id) {
  modulo({ titolo: 'Nuova pratica', bottone: 'Crea pratica', intro: 'Il programma prepara l’elenco dei documenti da chiedere. Potrai modificarlo.', valori: { cliente_id: id || '', tipo: cl(+id).dentista ? 'Contabilità studio dentistico' : '730', anno: +oggi().slice(0, 4) - 1 }, campi: [{ k: 'cliente_id', l: 'Cliente', t: 'select', opt: optClienti(), req: true, largo: true }, { k: 'tipo', l: 'Pratica', t: 'select', opt: Object.keys(PRATICHE) }, { k: 'anno', l: 'Anno di riferimento', t: 'num', req: true }],
    cambia(v, nota, f, k) { if (k === 'cliente_id') { const c = cl(+v.cliente_id); f.elements.tipo.value = c.dentista ? 'Contabilità studio dentistico' : c.tipo === 'societa_capitali' ? 'Bilancio' : c.dichiarazione === '730' ? '730' : c.tipo === 'societa_persone' ? 'Altra pratica' : 'Redditi persone fisiche'; } },
    async salva(v) { const n = await api('POST', 'pratica', { ...v, cliente_id: +v.cliente_id, voci: PRATICHE[v.tipo] || [] }); await ricarica(); apriPratica(n); } });
}
function apriPratica(id) {
  const p = D.pratiche.find(x => x.id === id), k = D.checklist.filter(x => x.pratica_id === id), f = apriFinestra(`<div class="dentro"><h2>${esc(p.tipo)} ${p.anno}</h2><p>${esc(cl(p.cliente_id).nome)}</p>
    <div class="campi"><div><label for="pstato">Stato</label><select id="pstato">${STATI.map(s => `<option ${s === p.stato ? 'selected' : ''}>${s}</option>`).join('')}</select></div><div><label for="pore">Ore lavorate</label><input id="pore" inputmode="decimal" value="${String(p.ore).replace('.', ',')}"></div><div class="largo"><label for="pnote">Note</label><textarea id="pnote" rows="2">${esc(p.note)}</textarea></div></div>
    <h3>Documenti ricevuti</h3><ul class="lista">${k.map(x => `<li><label><input type="checkbox" data-voce="${x.id}" ${x.ricevuto ? 'checked' : ''}>${esc(x.testo)}</label><button class="piccolo" data-togli="${x.id}" aria-label="Togli ${esc(x.testo)}">Togli</button></li>`).join('')}</ul>
    <form class="azioni" style="padding:12px 0 0"><input style="flex:1;width:auto" aria-label="Altro documento da chiedere" placeholder="Altro documento da chiedere"><button>Aggiungi</button></form>
    <div class="errore" role="alert" hidden></div><div class="piede"><button class="pericolo" id="pdel">Elimina pratica</button>${k.some(x => !x.ricevuto) ? '<button id="pcopia">Copia richiesta documenti</button>' : ''}<button class="primo" id="pok">Salva e chiudi</button></div></div>`);
  const prova = g => async e => { e?.preventDefault?.(); try { await g(e); } catch (x) { const r = $('.errore', f); r.textContent = x.message; r.hidden = false; } };
  const salva = async () => { const ore = C.numero($('#pore').value || 0); if (!(ore >= 0)) throw Error('Ore lavorate: scrivi un numero.'); await api('PUT', 'dati/pratiche/' + id, { stato: $('#pstato').value, ore, note: $('#pnote').value }); };
  const rifai = async () => { await salva(); await carica(); disegna(); apriPratica(id); };
  f.querySelectorAll('[data-voce]').forEach(b => b.onchange = prova(() => api('PUT', 'dati/checklist/' + b.dataset.voce, { ricevuto: b.checked })));
  f.querySelectorAll('[data-togli]').forEach(b => b.onclick = prova(async () => { await api('DELETE', 'dati/checklist/' + b.dataset.togli); await rifai(); }));
  $('form', f).onsubmit = prova(async () => { const t = $('form input', f).value.trim(); if (t) { await api('POST', 'dati/checklist', { pratica_id: id, testo: t }); await rifai(); } });
  $('#pok').onclick = prova(async () => { await salva(); await ricarica('Pratica salvata'); });
  $('#pdel').onclick = () => elimina('pratiche', id, 'La pratica con il suo elenco');
  if ($('#pcopia')) $('#pcopia').onclick = prova(async () => { const m = [...f.querySelectorAll('[data-voce]')].filter(b => !b.checked).map(b => '- ' + b.parentElement.textContent.trim()); await navigator.clipboard.writeText(`Buongiorno,\nper la pratica ${p.tipo} ${p.anno} mi servono ancora questi documenti:\n${m.join('\n')}\n\nGrazie.`); messaggio('Testo copiato: incollalo in una email.'); });
}
async function formProposte(id, anno = +oggi().slice(0, 4) + (oggi().slice(5, 7) >= '11' ? 1 : 0)) {
  const v = await api('GET', `proposte?anno=${anno}&cliente=${id}`), y = +oggi().slice(0, 4);
  const f = apriFinestra(`<div class="dentro"><h2>Crea le scadenze dell’anno</h2><p>${id ? esc(cl(+id).nome) : 'Tutti i clienti attivi'}. Togli la spunta a quelle che non servono. Le date che cadono di sabato o in un giorno festivo sono già spostate.</p><div class="filtri azioni"><label>Anno <select id="panno">${[y - 1, y, y + 1].map(a => `<option ${a === anno ? 'selected' : ''}>${a}</option>`).join('')}</select></label></div>
    ${tabella(['', 'Entro il', 'Cosa', ...(id ? [] : ['Cliente'])], v.map((p, i) => `<tr><td><input type="checkbox" data-n="${i}" ${p.data >= oggi() ? 'checked' : ''} aria-label="${esc(p.titolo)}"></td><td class="data">${dt(p.data)}</td><td>${esc(p.titolo)}</td>${id ? '' : `<td>${esc(cl(p.cliente_id).nome)}</td>`}</tr>`), 'Nessuna scadenza nuova da proporre per quest’anno.')}
    <p class="tenue" style="margin-top:14px">Sono i termini ordinari. Controlla proroghe e casi particolari sul sito dell’Agenzia delle Entrate.</p><div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Annulla</button>${v.length ? '<button class="primo" id="psi">Aggiungi le selezionate</button>' : ''}</div></div>`);
  $('#panno').onchange = e => formProposte(id, +e.target.value).catch(x => messaggio(x.message, 1));
  if ($('#psi')) $('#psi').onclick = async e => { e.target.disabled = true; try { const n = await api('POST', 'proposte', [...f.querySelectorAll('[data-n]:checked')].map(b => v[b.dataset.n])); await ricarica(`${n} scadenze aggiunte`); } catch (x) { const r = $('.errore', f); r.textContent = x.message; r.hidden = false; e.target.disabled = false; } };
}
const inviaFile = (url, file, extra = {}) => { const b = new FormData(); Object.entries(extra).forEach(([k, v]) => b.append(k, v)); file.forEach(f => b.append('file', f)); return api('POST', url, b); };
async function importaXML(file) {
  messaggio('Lettura dei file…'); const r = await inviaFile('importa', file, { prova: 1 });
  const gruppo = { nuova: 0, errore: 1, presente: 2 }, conta = s => r.filter(x => x.stato === s).length, n = conta('nuova');
  const segno = { nuova: '<span class="tag v">Nuova</span>', presente: '<span class="tag">Già presente</span>', errore: '<span class="tag r">Non importabile</span>' };
  const f = apriFinestra(`<div class="dentro"><h2>Controlla le fatture</h2><p><b>${n}</b> nuove, <b>${conta('presente')}</b> già presenti, <b>${conta('errore')}</b> non importabili.${n ? ' Togli la spunta a quelle che non vuoi importare.' : ''}</p>
    ${tabella([...(n ? ['Importa'] : []), 'Stato', 'Data', 'Numero', 'Fornitore o cliente', '>Totale', 'File'], [...r].sort((a, b) => gruppo[a.stato] - gruppo[b.stato]).map(x => `<tr>${n ? `<td>${x.stato === 'nuova' ? `<input type="checkbox" checked data-file="${esc(x.file)}" aria-label="Importa ${esc(x.numero)}">` : ''}</td>` : ''}<td>${segno[x.stato]}</td><td class="data">${dt(x.data)}</td><td>${esc(x.numero)}</td><td>${esc(x.controparte)}${x.cliente ? `<br><small>${x.verso === 'emessa' ? 'Emessa da' : 'Ricevuta da'} ${esc(x.cliente)}</small>` : ''}${x.avviso ? `<br><span class="tag a">Controlla: ${esc(x.avviso)}</span>` : ''}${x.stato === 'errore' || /altro file/.test(x.testo) ? `<br><small>${esc(x.testo)}</small>` : ''}</td><td class="num">${x.numero ? euro(x.totale) : ''}</td><td><small style="overflow-wrap:anywhere">${esc(x.file)}</small></td></tr>`), 'Non ci sono fatture in questi file.')}
    ${n ? `<div class="filtri" style="margin-top:16px"><label>Data di registrazione <input type="date" id="dreg" value="${oggi()}"></label> <small>I numeri di protocollo sono assegnati in automatico, in ordine di data della fattura, salvo per i clienti con numerazione manuale. Questa data decide il periodo della liquidazione IVA: se recuperi più mesi, importa un mese alla volta.</small></div>` : ''}<div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>${n ? 'Annulla' : 'Chiudi'}</button>${n ? `<button class="primo" id="impsi">Importa ${n} ${n === 1 ? 'fattura' : 'fatture'}</button>` : ''}</div></div>`);
  f.classList.add('larga'); f.addEventListener('close', () => f.classList.remove('larga'), { once: true });
  if (!n) return; const b = $('#impsi', f), scelti = () => [...f.querySelectorAll('[data-file]:checked')].map(x => x.dataset.file);
  f.querySelectorAll('[data-file]').forEach(x => x.onchange = () => { const k = scelti().length; b.disabled = !k; b.textContent = `Importa ${k} ${k === 1 ? 'fattura' : 'fatture'}`; });
  b.onclick = async () => { b.disabled = true; try {
    if (!$('#dreg', f).value) throw Error('Indica la data di registrazione.');
    const prima = new Set(D.fatture.map(x => x.id)), e = await inviaFile('importa', file, { scelti: JSON.stringify(scelti()), registrata: $('#dreg', f).value }), male = e.filter(x => x.stato === 'errore');
    await carica(); disegna(); const nuove = D.fatture.filter(x => !prima.has(x.id)), serie = {};
    nuove.forEach(x => (serie[`${x.cliente_id}|${x.verso}|${x.registrata.slice(0, 4)}`] ??= []).push(x.protocollo));
    apriFinestra(`<div class="dentro"><h2>${nuove.length} ${nuove.length === 1 ? 'fattura registrata' : 'fatture registrate'}</h2>${tabella(['Cliente', 'Registro', 'Protocolli assegnati'], Object.entries(serie).map(([k, p]) => { const [c, v, a] = k.split('|'), i = Math.min(...p), j = Math.max(...p), senza = p.filter(x => !x).length; return `<tr><td>${esc(cl(+c).nome)}</td><td>${REGISTRO[v]} ${a}</td><td>${senza ? bt('protocolli', `Assegna ${senza === 1 ? 'il numero' : `i ${senza} numeri`}`, `${c}|${v}|${a}`, 'piccolo primo') : `<b>${i === j ? i : `da ${i} a ${j}`}</b>`}</td></tr>`; }), 'Nessuna nuova registrazione.')}${male.length ? `<div class="errore"><b>Non registrate</b><br>${male.map(x => `${esc(x.numero || x.file)}: ${esc(x.testo)}`).join('<br>')}</div>` : ''}<div class="piede"><button class="primo" data-chiudi>Chiudi</button></div></div>`);
  } catch (x) { const m = $('.errore', f); m.textContent = x.message; m.hidden = false; b.disabled = false; } };
}
const COLCLI = ['tipo', 'nome', 'codice_fiscale', 'partita_iva', 'email', 'telefono', 'indirizzo', 'dichiarazione'];
async function leggiCSV(file) { const b = await file.arrayBuffer(); try { return C.csv(new TextDecoder('utf-8', { fatal: true }).decode(b)); } catch { return C.csv(new TextDecoder('windows-1252').decode(b)); } }
async function importaClienti(file) {
  const [h = [], ...r] = await leggiCSV(file), t = h.map(x => x.trim().toLowerCase().replace(/ /g, '_')); if (!t.includes('nome')) throw Error('Nel file manca la colonna “nome”. Scarica il modello e copia lì i dati.');
  const nuovi = [], cod = new Set(D.clienti.flatMap(c => [c.cf, c.piva]).filter(Boolean)); let doppi = 0, dubbi = 0;
  r.forEach((x, i) => {
    const g = k => (x[t.indexOf(k)] || '').trim(), n = s => s.replace(/\s/g, '').toUpperCase(), piva = n(g('partita_iva')), cf = n(g('codice_fiscale')), tipo = g('tipo').toLowerCase().replace(/ /g, '_') || (piva ? 'ditta' : 'privato');
    if (!g('nome')) throw Error(`Riga ${i + 2}: manca il nome. Nessun cliente è stato importato.`);
    if (!TIPI.some(k => k[0] === tipo)) throw Error(`Riga ${i + 2}: tipo “${g('tipo')}” non valido. Usa privato, ditta, societa_persone o societa_capitali.`);
    if ([cf, piva].some(k => k && cod.has(k))) { doppi++; return; } [cf, piva].forEach(k => k && cod.add(k)); if ((cf && !C.cfValido(cf)) || (piva && !C.pivaValida(piva))) dubbi++;
    const d = g('dichiarazione').toLowerCase(), pri = tipo === 'privato';
    nuovi.push({ tipo, nome: g('nome'), cf, piva, email: g('email'), telefono: g('telefono'), indirizzo: g('indirizzo'), dichiarazione: !pri ? '' : d.startsWith('redditi') ? 'redditi' : d === 'nessuna' ? '' : '730', regime: pri ? '' : tipo === 'societa_capitali' ? 'ordinaria' : 'semplificata', attivita: pri ? '' : tipo === 'societa_capitali' ? 'impresa' : 'professionista' });
  });
  if (nuovi.length) await api('POST', 'clienti', nuovi);
  await ricarica(`${nuovi.length === 1 ? 'Un cliente importato' : nuovi.length + ' clienti importati'}${doppi ? `, ${doppi} già presenti` : ''}${dubbi ? `. ${dubbi} con codice da controllare` : ''}`);
}
const REGISTRO = { emessa: 'Vendite', ricevuta: 'Acquisti' };
const COL = ['numero', 'data', 'paziente', 'importo_esente', 'imponibile', 'iva', 'bollo', 'data_pagamento', 'metodo', 'opposizione'];
async function importaCSV(id, file) {
  const buf = await file.arrayBuffer(); let testo; try { testo = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { testo = new TextDecoder('windows-1252').decode(buf); }
  const [h = [], ...r] = C.csv(testo), t = h.map(x => x.trim().toLowerCase().replace(/ /g, '_')), manca = COL.slice(0, 4).filter(c => c !== 'paziente' && !t.includes(c));
  if (manca.length) throw Error(`Nel file mancano le colonne: ${manca.join(', ')}. Scarica il modello e copia lì i dati.`);
  const righe = r.map((x, i) => {
    const g = k => (x[t.indexOf(k)] || '').trim(), err = m => { throw Error(`Riga ${i + 2}: ${m}. Nessuna fattura è stata importata.`); };
    const e = k => { const n = C.euroInCent(g(k)); return Number.isNaN(n) ? err(`importo non valido in ${k}`) : n ?? 0; }, d = (k, req) => !g(k) && !req ? '' : C.dataISO(g(k)) || err(`data non valida in ${k}`);
    const o = { cliente_id: id, numero: g('numero') || err('manca il numero'), data: d('data', 1), paziente: g('paziente'), esente: e('importo_esente'), imponibile: e('imponibile'), iva: e('iva'), bollo: e('bollo'), incassata: d('data_pagamento'), metodo: g('metodo'), banca: bancaPredef(cl(+id), METODI.find(m => m.toLowerCase() === g('metodo').toLowerCase()), true), opposizione: /^(s[iì]|x|1|true)$/i.test(g('opposizione')) };
    return o.esente + o.imponibile > 0 ? o : err('manca l’importo');
  });
  const n = await api('POST', 'pazienti', righe); await ricarica(`${n} fatture importate${n < righe.length ? `, ${righe.length - n} già presenti` : ''}`);
}
const formImp = (titolo, campi, intro) => modulo({ titolo, intro, valori: D.impostazioni, campi, async salva(v) { for (const k in v) v[k] = String(v[k]); await api('POST', 'impostazioni', v); await ricarica('Impostazioni salvate'); } });

// ---------- Azioni ----------
const conto = () => D.clienti.find(c => c.id === +vista.id);
const azioni = {
  vai: k => vai(k), cliente: id => { if (finestra().open) finestra().close(); vai('cliente', { id: +id }); }, scheda: k => { vista.s = k; disegna(); }, apriConti: id => vai('contabilita', { id: +id }), mostraFatte: () => { vista.tutte = !vista.tutte; disegna(); }, stampa: () => print(),
  nuovoCliente: () => formCliente(), modificaCliente: id => formCliente(cl(+id)),
  archivia: id => modulo({ titolo: 'Archivia cliente', intro: 'Il cliente non comparirà più negli elenchi. Dati e documenti restano conservati.', bottone: 'Archivia', valori: { fine_incarico: cl(+id).fine_incarico || oggi() }, campi: [{ k: 'fine_incarico', l: 'Fine dell’incarico', t: 'date', req: true }], async salva(v) { await api('PUT', 'dati/clienti/' + id, { ...v, archiviato: true }); await ricarica('Cliente archiviato'); } }),
  riattiva: async id => { await api('PUT', 'dati/clienti/' + id, { archiviato: false, fine_incarico: '' }); await ricarica('Cliente riattivato'); },
  eliminaCliente: id => { const c = cl(+id), a = D.impostazioni.anni_conservazione, lim = c.fine_incarico && C.piuMesi(c.fine_incarico, 12 * a); conferma(`Eliminare ${c.nome}?`, (lim && lim < oggi() ? '' : `Attenzione: i documenti vanno di norma conservati ${a} anni dalla fine dell’incarico${lim ? ', cioè fino al ' + dt(lim) : ''}. `) + `Saranno cancellati anche ${di('documenti', c.id).length} documenti, ${di('fatture', c.id).length + di('sanitarie', c.id).length} fatture, ${di('movimenti', c.id).length} movimenti, scadenze, pratiche e compensi. Non si può annullare.`, 'Elimina tutto', async () => { await api('DELETE', 'dati/clienti/' + id); vista = { p: 'clienti' }; await ricarica('Cliente eliminato'); }); },
  nuovaScadenza: id => formScadenza(null, id), scadenza: id => formScadenza(D.scadenze.find(x => x.id === +id)), proponi: id => formProposte(id),
  nuovaPratica: id => formPratica(id), pratica: id => apriPratica(+id),
  carica: id => scegliFile('', async f => { await inviaFile('carica', f, { cliente_id: id }); await ricarica('Documenti caricati'); }), eliminaDoc: id => elimina('documenti', id, 'Il documento'),
  importaXML: () => scegliFile('.xml,.zip,.p7m', importaXML), eliminaFattura: id => { const f = D.fatture.find(x => x.id === +id), ultima = !D.fatture.some(x => x.cliente_id === f.cliente_id && x.verso === f.verso && x.registrata.slice(0, 4) === f.registrata.slice(0, 4) && f.protocollo && x.protocollo > f.protocollo); conferma(ultima ? 'Eliminare la fattura?' : 'Annullare la fattura?', (ultima ? f.protocollo ? 'È l’ultima registrata: il suo protocollo sarà riutilizzato.' : 'Non ha ancora un numero di protocollo.' : `Il protocollo ${f.protocollo} resta nel registro come annullato, così la numerazione non ha buchi.`) + ' I pagamenti già registrati restano in prima nota.', ultima ? 'Elimina' : 'Annulla la fattura', async () => { await api('DELETE', 'dati/fatture/' + id); await ricarica(ultima ? 'Fattura eliminata' : 'Fattura annullata'); }); },
  numerazione: k => { const [id, y = String(vista.anno)] = String(k).split('|'), primo = v => { const p = di('fatture', +id).filter(f => f.verso === v && f.registrata.startsWith(y) && f.protocollo).map(f => f.protocollo); return p.length ? Math.min(...p) : D.protocolli.find(x => x.cliente_id === +id && x.verso === v && x.anno === y)?.iniziale || 1; }, ora = { ricevuta: primo('ricevuta'), emessa: primo('emessa') };
    modulo({ titolo: `Numerazione protocolli ${y}`, intro: 'Se hai già registrato fatture con un altro programma, indica da quale numero deve partire LorySoft. Le fatture già registrate qui saranno rinumerate di conseguenza: non farlo se hai già stampato il registro.', valori: ora, campi: [{ k: 'ricevuta', l: 'Primo numero, acquisti', t: 'num', req: true }, { k: 'emessa', l: 'Primo numero, vendite', t: 'num', req: true }],
      async salva(v) { for (const k in v) if (!(Number.isInteger(v[k]) && v[k] > 0)) throw Error('Scrivi un numero intero maggiore di zero.'); for (const k in v) if (v[k] !== ora[k]) await api('POST', 'numerazione', { cliente_id: +id, verso: k, anno: y, iniziale: v[k] }); await ricarica('Numerazione aggiornata'); } }); },
  paga: id => { const f = D.fatture.find(x => x.id === +id); f.verso === 'emessa' ? formMovimento(null, cl(f.cliente_id), 'entrata', f) : formPagamento(f.id); },
  associa: id => formAssocia(+id), daPagare: () => { vista.fm = 'pagare'; vista.fq = ''; azioni.scheda('fatture'); },
  associaTutte: id => { const f = di('fatture', +id).filter(daAssociare).sort((a, b) => a.registrata.localeCompare(b.registrata) || ordProt(a) - ordProt(b))[0]; f ? formAssocia(f.id, 'altre') : messaggio('Tutte le righe sono associate'); },
  ritenutaVersata: k => { const [id, m, d] = k.split('|'); modulo({ titolo: `Ritenute di ${MESI[+m.slice(5) - 1]} ${m.slice(0, 4)}`, intro: 'Lascia vuota la data per segnarle di nuovo come da versare.', valori: { data: d || oggi() }, campi: [{ k: 'data', l: 'Versate il', t: 'date' }], async salva(v) { await api('POST', 'parametro', { cliente_id: +id, anno: m.slice(0, 4), chiave: 'ritenute-' + m.slice(5), valore: v.data }); await ricarica('Salvato'); } }); },
  creditoIva: id => { const a = String(vista.anno), p = D.parametri.find(x => x.cliente_id === +id && x.anno === a && x.chiave === 'credito_iva'); modulo({ titolo: `Credito IVA a inizio ${a}`, valori: { v: p ? +p.valore : calcolaLiquidazione(cl(+id), a).cred }, campi: [{ k: 'v', l: 'Credito riportato in euro', t: 'euro', zero: true, largo: true, aiuto: 'Dalla dichiarazione IVA dell’anno prima, solo la parte in detrazione' }], async salva(q) { if (q.v < 0) throw Error('Il credito non può essere negativo.'); await api('POST', 'parametro', { cliente_id: +id, anno: a, chiave: 'credito_iva', valore: String(q.v) }); await ricarica('Salvato'); } }); },
impConti: k => formConti(k),
  modelloClienti: () => scaricaCSV('modello-clienti.csv', [COLCLI, ['privato', 'Rossi Mario', 'RSSMRA85T10A562S', '', 'mario@esempio.it', '', 'Via Roma 1, Pisa', '730'], ['ditta', 'Bianchi Anna', '', '12345678903', '', '', '', '']]),
  importaClienti: () => scegliFile('.csv', f => importaClienti(f[0])), eliminaMappa: id => conferma('Togliere l’associazione?', 'Le righe future di questo fornitore torneranno da confermare. I pagamenti già registrati non cambiano.', 'Togli', async () => { await api('DELETE', 'dati/mappature/' + id); await ricarica('Associazione tolta'); }),
  mappature: id => apriFinestra(`<div class="dentro"><h2>Fornitori associati</h2>${tabella(['Fornitore', 'Righe', 'Natura del costo', 'Codice IVA', ''], di('mappature', +id).sort((a, b) => a.nome.localeCompare(b.nome, 'it') || a.descrizione.localeCompare(b.descrizione)).map(m => `<tr><td>${esc(m.nome)}<br><small>${esc(m.fornitore)}</small></td><td>${m.descrizione ? esc(m.descrizione) : 'Tutte'}</td><td>${esc(nomeVoce(m.natura))}</td><td>${m.codice_iva ? esc(F.IVA[m.codice_iva].n) : 'Automatico'}</td><td class="fine">${bt('eliminaMappa', 'Togli', m.id, 'piccolo')}</td></tr>`), 'Nessuna associazione: si creano confermando le righe di una fattura.')}<div class="piede"><button class="primo" data-chiudi>Chiudi</button></div></div>`),
  nuovaEntrata: id => formMovimento(null, cl(+id), 'entrata'), nuovaUscita: id => formMovimento(null, cl(+id), 'uscita'), movimento: id => { const m = D.movimenti.find(x => x.id === +id); formMovimento(m, cl(m.cliente_id), m.verso); },
  nuovaSanitaria: id => formSanitaria(null, cl(+id)), sanitaria: id => { const s = D.sanitarie.find(x => x.id === +id); formSanitaria(s, cl(s.cliente_id)); }, nuovoBene: id => formBene(null, cl(+id)), bene: id => { const b = D.cespiti.find(x => x.id === +id); formBene(b, cl(b.cliente_id)); },
  modelloCSV: () => scaricaCSV('modello-fatture-pazienti.csv', [COL, ['1/2027', '15/01/2027', 'Rossi M.', '150,00', '0,00', '0,00', '2,00', '15/01/2027', 'Carta o POS', 'no']]), importaCSV: id => scegliFile('.csv', f => importaCSV(+id, f[0])),
  segnaSTS: id => modulo({ titolo: 'Segna come inviate', intro: `Conferma solo dopo aver ricevuto l’esito positivo dal Sistema TS. Riguarda le spese pagate nel ${vista.anno}, escluse quelle con opposizione.`, valori: { data: oggi() }, campi: [{ k: 'data', l: 'Data di invio', t: 'date', req: true }], async salva(v) { const n = await api('POST', 'sts', { ...v, cliente_id: +id, anno: String(vista.anno) }); await ricarica(`${n} fatture segnate come inviate`); } }),
  nuovoCompenso: () => formCompenso(), compenso: id => formCompenso(D.compensi.find(x => x.id === +id)),
  impProtocollo: () => formImp('Protocolli delle fatture', [{ k: 'protocollo_manuale', l: 'Numerazione', t: 'select', opt: [['0', 'Automatica: il numero lo dà il programma'], ['1', 'Manuale: numero e ordine li decido io']], largo: true, aiuto: 'Vale per i clienti che non hanno una scelta propria. Tornando all’automatica, le fatture ancora senza numero lo ricevono subito.' }]),
  impStudio: () => formImp('Studio e parcella', [{ k: 'studio_nome', l: 'Nome dello studio', largo: true }, { k: 'studio_regime', l: 'Regime fiscale dello studio', t: 'select', opt: [['ordinario', 'Con IVA e ritenuta'], ['forfettario', 'Forfettario']] }, { k: 'cassa', l: 'Contributo integrativo cassa (%)', req: true }, { k: 'iva', l: 'IVA (%)', req: true }, { k: 'ritenuta', l: 'Ritenuta d’acconto (%)', req: true }, { k: 'bollo_importo', l: 'Marca da bollo (€)', req: true }, { k: 'bollo_soglia', l: 'Bollo oltre (€)', req: true }]),
  impNorme: () => formImp('Antiriciclaggio e conservazione', [['mesi_non', 'Non significativo: mesi'], ['mesi_poco', 'Poco significativo: mesi'], ['mesi_abbastanza', 'Abbastanza significativo: mesi'], ['mesi_molto', 'Molto significativo: mesi'], ['anni_conservazione', 'Conservazione: anni']].map(([k, l]) => ({ k, l, req: true }))),
  impCategorie: () => formImp('Categorie', [{ k: 'categorie_entrata', l: 'Entrate, una per riga', t: 'area', righe: 5, req: true }], 'I movimenti già registrati mantengono la loro categoria.'),
  modificaRegola: () => modulo({ titolo: 'Aggiorna una regola', intro: 'La modifica vale dall’anno indicato in poi. Gli anni precedenti non cambiano.', valori: { anno: +oggi().slice(0, 4) + 1 }, campi: [{ k: 'chi', l: 'Regola', t: 'select', largo: true, req: true, opt: [['', 'Scegli…'], ...Object.keys(F.LIMITI), ...Object.entries(F.NATURE).filter(([, n]) => !n.fuori && !n.valuta).flatMap(([k]) => [k + '.p', k + '.i'])].map(k => Array.isArray(k) ? k : [k, nomeRegola(k)]) }, { k: 'anno', l: 'Dall’anno', t: 'num', req: true }, { k: 'valore', l: 'Nuovo valore', t: 'num', req: true }],
    cambia(v, nota) { const y = +v.anno >= 2020 && +v.anno <= 2100 ? v.anno : oggi().slice(0, 4); nota('chi', v.chi ? `Valore usato oggi per il ${y}: ${String(F.regola(v.chi, y, regole())).replace('.', ',')}` : ''); },
    async salva(v) { if (!(v.anno >= 2020 && v.anno <= 2100 && Number.isInteger(v.anno))) throw Error('Anno non valido.'); if (v.valore < 0 || ((v.chi.includes('.') || F.LIMITI[v.chi]?.pc) && v.valore > 100)) throw Error('Valore non valido.'); const g = regole(); (g[v.anno] ??= {})[v.chi] = v.valore; await api('POST', 'impostazioni', { regole: JSON.stringify(g) }); await ricarica('Regola aggiornata'); } }),
  togliRegola: async id => { const [a, k] = id.split('|'), g = regole(); delete g[a][k]; if (!Object.keys(g[a]).length) delete g[a]; await api('POST', 'impostazioni', { regole: JSON.stringify(g) }); await ricarica('Modifica tolta'); },
  impAccesso: () => formImp('Accesso e avvisi', [{ k: 'minuti_blocco', l: 'Blocca dopo (minuti)', req: true }, { k: 'giorni_preavviso', l: 'Avvisa prima di (giorni)', req: true }]),
  cambiaPassword: () => modulo({ titolo: 'Cambia password', campi: [{ k: 'attuale', l: 'Password attuale', t: 'password', req: true, largo: true }, { k: 'nuova', l: 'Nuova password', t: 'password', req: true, aiuto: 'Almeno 10 caratteri' }, { k: 'ripeti', l: 'Ripeti la nuova', t: 'password', req: true }], async salva(v) { if (v.nuova !== v.ripeti) throw Error('Le due password nuove sono diverse.'); await api('POST', 'password', v); finestra().close(); messaggio('Password cambiata'); } }),
  proroga: async () => { const y = +oggi().slice(0, 4), r = [...await api('GET', 'regole?anno=' + y), ...await api('GET', 'regole?anno=' + (y + 1))].filter(x => x.data >= fra(-60)); modulo({ titolo: 'Registra una proroga', intro: 'Vale per tutti i clienti con questa scadenza. Se riguarda un solo cliente, modifica invece la sua scadenza.', campi: [{ k: 'chiave', l: 'Scadenza', t: 'select', opt: [['', 'Scegli…'], ...r.map(x => [x.chiave, `${dt(x.data)} · ${x.titolo}`])], req: true, largo: true }, { k: 'data', l: 'Nuova data', t: 'date', req: true }], async salva(v) { const n = await api('POST', 'proroga', { ...v, titolo: r.find(x => x.chiave === v.chiave).titolo }); await ricarica(`Proroga salvata. Scadenze aggiornate: ${n}`); } }); },
  eliminaProroga: id => conferma('Togliere la proroga?', 'Le scadenze già spostate mantengono la data attuale. Le nuove useranno il termine ordinario.', 'Togli', async () => { await api('DELETE', 'dati/proroghe/' + id); await ricarica('Proroga tolta'); }),
  cartella: () => api('POST', 'cartella'),
  ripristina: () => scegliFile('.zip', f => conferma('Ripristinare questa copia?', 'I dati attuali saranno sostituiti e messi in una cartella separata. Poi servirà la password che usavi quando hai creato la copia. Il programma si chiuderà: riaprilo per completare.', 'Ripristina', async () => { await inviaFile('ripristina', [f[0]]); await api('POST', 'esci'); chiuso('Copia pronta', 'Riapri il programma per completare il ripristino.'); })),
  blocca: async () => { await api('POST', 'blocca'); mostraAccesso(true); }, esci: async () => { await api('POST', 'esci'); chiuso('Programma chiuso', 'Puoi chiudere questa scheda.'); }
};
function chiuso(t, s) { if (finestra().open) finestra().close(); $('#menu').hidden = true; $('#pagina').innerHTML = `<div class="accesso"><h1>${t}</h1><p>${s}</p></div>`; }
document.addEventListener('click', async e => {
  if (e.target.closest('[data-chiudi]')) return chiudiFinestra();
  const b = e.target.closest('[data-az]'); if (!b) return; e.preventDefault();
  try { await azioni[b.dataset.az](b.dataset.id); } catch (x) { messaggio(x.message, 1); }
});
finestra().addEventListener('input', () => { scritto = true; });
finestra().addEventListener('close', () => { scritto = false; });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && finestra().open && !$('.aiuto:popover-open') && !$('#sopra')) { e.preventDefault(); return chiudiFinestra(); }
  const t = e.target.closest?.('[role=tab]'); if (!t) return; const v = [...t.parentNode.children], i = v.indexOf(t), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: v.length - 1 }[e.key];
  if (n !== undefined) { e.preventDefault(); const x = v[(n + v.length) % v.length]; x.focus(); x.click(); }
});
document.addEventListener('change', async e => {
  if (e.target.dataset.cambia === 'fatta') { const s = D.scadenze.find(x => x.id === +e.target.dataset.id); try { await api('PUT', 'dati/scadenze/' + s.id, { fatta: e.target.checked }); await ricarica(e.target.checked ? 'Segnata come fatta' : 'Riaperta'); } catch (x) { messaggio(x.message, 1); e.target.checked = !e.target.checked; } }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.filtro; if (!k) return; const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value, pos = e.target.type === 'search' && e.target.selectionStart;
  vista[k] = v; disegna(); const n = $(`[data-filtro="${k}"]`); n?.focus(); if (pos !== false) n.setSelectionRange(pos, pos);
});
// Gli errori delle azioni avviate da una scelta di file non passano dal gestore dei clic.
addEventListener('unhandledrejection', e => messaggio(e.reason?.message || 'Operazione non riuscita', 1));

// ---------- Blocco automatico ----------
// Il blocco copre lo schermo ma conserva la pagina e ciò che stavi scrivendo: dopo la password riprendi da lì.
const canale = globalThis.BroadcastChannel && new BroadcastChannel('lorysoft');
let attivita = Date.now(), segnalata = 0;
async function bloccaSchermo(perInattivita) {
  const s = $('#blocco'); if (s.open || !D.clienti) return;
  s.innerHTML = '<form class="accesso"><h1>LorySoft è bloccato</h1><p>Inserisci la password per riprendere da dove eri rimasto. Quello che stavi scrivendo è ancora qui.</p><div class="blocco"><div><label for="pwb">Password</label><input id="pwb" type="password" required autocomplete="current-password"></div><div class="errore" role="alert" hidden style="margin:0"></div><button class="primo" style="justify-content:center">Riprendi</button></div></form>';
  s.showModal(); $('#pwb').focus(); if (perInattivita) api('POST', 'blocca').catch(() => {});
  $('form', s).onsubmit = async e => { e.preventDefault(); const r = $('.errore', s), b = $('button', s); b.disabled = true; r.hidden = true;
    try { await api('POST', 'accesso', { password: $('#pwb').value }); attivita = Date.now(); s.close(); s.innerHTML = ''; canale?.postMessage('sbloccato'); if (!finestra().open) await ricarica(); } catch (x) { r.textContent = x.message; r.hidden = false; b.disabled = false; } };
}
$('#blocco').addEventListener('cancel', e => e.preventDefault());
$('#blocco').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } });
for (const t of ['keydown', 'pointerdown', 'wheel']) document.addEventListener(t, () => { attivita = Date.now(); }, { capture: true, passive: true });
function controllaAttivita() {
  if (!D.clienti || $('#blocco').open) return;
  if (Date.now() - attivita > (+D.impostazioni.minuti_blocco || 30) * 6e4) return bloccaSchermo(true);
  // Chi scrive a lungo non fa richieste: si avvisa il programma che c'è ancora qualcuno.
  if (attivita > segnalata) { segnalata = Date.now(); canale?.postMessage('attivo'); api('GET', 'stato').catch(() => {}); }
}
setInterval(controllaAttivita, 20000);
// Con il computer in sospensione i timer si fermano: si controlla appena la pagina torna visibile.
document.addEventListener('visibilitychange', () => { if (!document.hidden) controllaAttivita(); });
// Due schede aperte: quella non in uso si aggiorna quando l'altra salva qualcosa.
let superata = false;
async function allinea() { if (!superata || !D.clienti || finestra().open || $('#blocco').open) return; superata = false; await carica(); disegna(); }
if (canale) canale.onmessage = e => {
  if (e.data === 'attivo') attivita = segnalata = Date.now();
  else if (e.data === 'sbloccato') { attivita = Date.now(); if ($('#blocco').open) { $('#blocco').close(); $('#blocco').innerHTML = ''; } }
  else if (e.data === 'cambiato') { superata = true; allinea().catch(() => {}); }
};
finestra().addEventListener('close', () => setTimeout(() => allinea().catch(() => {})));

function mostraAccesso(configurato) {
  D = {}; estratto = null; $('#menu').hidden = true;
  $('#pagina').innerHTML = `<form class="accesso"><img class="logo" src="icona.svg" alt="" width="64" height="64"><h1>${configurato ? 'Accedi' : 'Crea la tua password'}</h1><p>${configurato ? 'Inserisci la password per aprire il gestionale.' : 'Protegge l’accesso ai dati dei clienti. Annotala in un posto sicuro: non può essere recuperata.'}</p><div class="blocco"><div><label for="pw">Password</label><input id="pw" type="password" required autocomplete="${configurato ? 'current' : 'new'}-password">${configurato ? '' : '<small>Almeno 10 caratteri</small>'}</div>${configurato ? '' : '<div><label for="pw2">Ripeti la password</label><input id="pw2" type="password" required autocomplete="new-password"></div>'}<div class="errore" role="alert" hidden style="margin:0"></div><button class="primo" style="justify-content:center">${configurato ? 'Entra' : 'Crea e inizia'}</button></div></form>`;
  $('#pw').focus();
  $('.accesso').onsubmit = async e => { e.preventDefault(); const r = $('.accesso .errore'), b = $('.accesso button'); b.disabled = true; r.hidden = true;
    try { if ($('#pw2') && $('#pw').value !== $('#pw2').value) throw Error('Le due password sono diverse.'); await api('POST', 'accesso', { password: $('#pw').value }); await ricarica(); } catch (x) { r.textContent = x.message; r.hidden = false; b.disabled = false; } };
}
