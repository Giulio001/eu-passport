'use strict';
// Schermate della partita doppia e del bilancio. Le regole contabili sono in partita.js.
const P = Partita, pianoMio = () => JSON.parse(D.impostazioni.piano || '{}');
const nomeConto = k => (conti_()[k] ? conti_()[k] + ' ' : '') + (P.PIANO[k]?.n || pianoMio()[k]?.n || F.NATURE[k]?.n || k);
const contiTutti = () => [['Patrimonio', Object.keys(P.PIANO).filter(k => k.startsWith('p.'))], ['Ricavi', Object.keys(P.PIANO).filter(k => k.startsWith('r.'))], ['Costi', [...Object.keys(P.NATURA), ...Object.keys(P.PIANO).filter(k => k.startsWith('c.'))]], ['Aggiunti da te', Object.keys(pianoMio())]].filter(x => x[1].length);
const sceltaConto = (attr, val, vuoto = 'Scegli…') => `<select ${attr}><option value="">${vuoto}</option>${contiTutti().map(([g, v]) => `<optgroup label="${g}">${v.map(k => `<option value="${esc(k)}" ${k === val ? 'selected' : ''}>${esc(nomeConto(k))}</option>`).join('')}</optgroup>`).join('')}</select>`;
const costoVoce = v => v.startsWith('E.') && !/^E\.(A|C15|C16)/.test(v), nomeVoceBil = v => P.ATTIVO[v] || P.PASSIVO[v] || P.CONTO_EC[v];
const chiusi = c => D.chiusure.filter(x => x.cliente_id === c.id).map(x => x.anno).sort();
function annoInizio(c) {
  const p = D.parametri.find(x => x.cliente_id === c.id && x.chiave === 'pd_inizio')?.valore; if (p) return p;
  return [...di('fatture', c.id).map(f => f.registrata), ...di('movimenti', c.id).map(m => m.data), ...di('sanitarie', c.id).map(s => s.data), ...di('scritture', c.id).map(s => s.data)].map(d => d.slice(0, 4)).sort()[0] || oggi().slice(0, 4);
}
// Il calcolo si ripete solo quando cambiano i dati.
let memoria = { dati: null, v: {} };
function datiPartita(c, senzaChiusure) {
  const inizio = annoInizio(c);
  return { inizio, oggi: oggi(), fatture: di('fatture', c.id), movimenti: di('movimenti', c.id), sanitarie: di('sanitarie', c.id), cespiti: di('cespiti', c.id), scritture: di('scritture', c.id), personali: F.PERSONALI,
    chiusure: senzaChiusure ? {} : Object.fromEntries(D.chiusure.filter(x => x.cliente_id === c.id).map(x => [x.anno, JSON.parse(x.giornale)])),
    acquisto: f => ({ dovuto: dovuto(f), ivaDebito: C.INTEGRAZIONE.test(f.tipo) ? f.iva : 0, ivaCredito: ivaDetraibile(f), pesi: associate(f).map(x => ({ conto: P.contoDi(x.natura), peso: x.r.importo * (1 + x.r.aliquota / 100 * (1 - F.IVA[x.codice].d / 100)) })) }),
    vendita: f => { const s = C.somma((X.aliquote.get(f.id) || []).filter(q => q.esigibilita === 'S'), q => q.imposta); return { dovuto: dovuto(f), ivaDebito: f.iva - s }; },
    liquidazioni: a => !c.periodo_iva || c.regime === 'forfettario' ? [] : calcolaLiquidazione(c, a).v.map(p => { const m = c.periodo_iva === 'mensile' ? p.i + 1 : p.i * 3 + 3; return { ...p, nome: `${nomePeriodo(c, p.i)} ${a}`, fine: new Date(Date.UTC(+a, m, 0)).toISOString().slice(0, 10) }; }) };
}
function giornaleDi(c) {
  if (memoria.dati !== D) memoria = { dati: D, v: {} };
  return memoria.v[c.id] ??= P.giornale(datiPartita(c), String(+oggi().slice(0, 4) + 1));
}
const segnala = (t, b = '') => `<li><span>${esc(t)}</span>${b}</li>`;
// Controlli prima del bilancio. Ognuno dice cosa manca e porta al punto in cui sistemarlo.
function controlliBilancio(c, a) {
  const g = giornaleDi(c), s = P.saldi(g, a), v = [], ass = di('fatture', c.id).filter(f => f.registrata.startsWith(a) && daAssociare(f)).length, sosp = g.filter(x => x.sospeso && x.data.startsWith(a)), neg = P.cassaNegativa(g, a);
  if (ass) v.push(segnala(`${ass === 1 ? 'Una fattura ha' : ass + ' fatture hanno'} righe da associare a un costo`, bt('associaTutte', 'Associa ora', c.id, 'piccolo')));
  if (sosp.length) v.push(segnala(`${sosp.length === 1 ? 'Un movimento è' : sosp.length + ' movimenti sono'} senza conto preciso, come F24, rate di prestiti o prelievi`, bt('sospesi', 'Attribuisci', c.id, 'piccolo')));
  if (!ass && !sosp.length && s['p.sospesi']) v.push(segnala(`Restano ${euro(s['p.sospesi'])} nel conto Da attribuire`, bt('mastro', 'Vedi conto', 'p.sospesi', 'piccolo')));
  if (neg) v.push(segnala(`Cassa negativa il ${dt(neg.data)}: ${euro(neg.saldo)}. Manca il saldo iniziale, un incasso o un prelievo dalla banca`, bt('mastro', 'Vedi cassa', 'p.cassa', 'piccolo')));
  if (!g.some(x => x.tipo === 'apertura') && +annoInizio(c) >= +a) v.push(segnala('Saldi iniziali non inseriti. Se l’attività esisteva già, servono per cassa, banca, crediti e debiti', bt('saldiIniziali', 'Inserisci', c.id, 'piccolo')));
  const beni = C.somma(di('cespiti', c.id).filter(b => b.data.slice(0, 4) <= a && !(b.dismesso && b.dismesso.slice(0, 4) <= a)), b => b.costo);
  if ((s['p.beni'] || 0) !== beni) v.push(segnala(`Il conto Beni strumentali è ${euro(s['p.beni'] || 0)}, ma i beni registrati valgono ${euro(beni)}. Controlla che ogni bene abbia la fattura o il saldo iniziale`, bt('scheda', 'Vedi beni', 'beni', 'piccolo')));
  const fatte = new Set(di('scritture', c.id).map(x => x.descrizione)), tardi = di('fatture', c.id).filter(f => f.verso === 'ricevuta' && !f.annullata && f.data.startsWith(a) && f.registrata.slice(0, 4) > a && !fatte.has(titoloRicevere(f)));
  if (tardi.length) v.push(segnala(`${tardi.length === 1 ? 'Una fattura è datata' : tardi.length + ' fatture sono datate'} ${a} ma registrat${tardi.length === 1 ? 'a' : 'e'} dopo: il costo può essere di competenza del ${a}`, bt('daRicevere', 'Aggiungi il costo', `${c.id}|${a}`, 'piccolo')));
  if (chiusi(c).includes(a)) { const ora = P.giornale(datiPartita(c, true), a).filter(x => x.data.startsWith(a)), imp = v => JSON.stringify(v.map(x => [x.data, x.righe])); if (imp(ora) !== imp(g.filter(x => x.data.startsWith(a)))) v.push(segnala(`I dati del ${a} sono cambiati dopo la chiusura. Il bilancio mostra quelli chiusi: per aggiornarlo riapri l’esercizio`)); }
  const b = P.bilancio(g, a, pianoMio());
  if (/^societa/.test(c.tipo) && b.risultato > 0 && !b.imposte && a < oggi().slice(0, 4)) v.push(segnala('Mancano le imposte dell’esercizio (IRES o IRAP)', bt('nuovaScrittura', 'Aggiungi', `${c.id}|imposte`, 'piccolo')));
  return v;
}
const titoloRicevere = f => `Fattura da ricevere ${f.numero} ${f.controparte}`;

conti.doppia = function (c, a) {
  const g = giornaleDi(c), anno = g.filter(x => x.data.startsWith(a)), w = vista.pd || 'giornale', chiusa = chiusi(c).includes(a), testaPag = `<p class="solo-stampa">${esc(c.nome)} · P. IVA ${esc(c.piva)} · C.F. ${esc(c.cf)}</p>`, stampa = '<button data-az="stampa">Stampa</button>';
  const filtro = `<div class="azioni filtri" style="margin-bottom:16px"><label>Mostra <select data-filtro="pd">${[['giornale', 'Libro giornale'], ['mastro', 'Scheda di un conto'], ['verifica', 'Situazione contabile'], ['piano', 'Piano dei conti']].map(([k, t]) => `<option value="${k}" ${k === w ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${w === 'mastro' ? `<label>Conto ${sceltaConto('data-filtro="ct"', vista.ct || 'p.banca')}</label>` : ''}${w === 'giornale' ? `<label>Cerca <input type="search" data-filtro="gq" value="${esc(vista.gq || '')}" placeholder="Descrizione, conto, importo…"></label>` : ''}</div>`;
  const nuova = chiusa ? '' : bt('saldiIniziali', 'Saldi iniziali', c.id) + bt('nuovaScrittura', 'Nuova scrittura', c.id, 'primo');
  const intro = (c.regime === 'ordinaria' ? '' : '<p class="avviso">Per questo regime la partita doppia di norma non è obbligatoria. Puoi usarla come controllo: le imposte seguono il Riepilogo.</p>') + (chiusa ? `<p class="avviso">Esercizio ${a} chiuso: le scritture non cambiano più. Puoi riaprirlo dalla scheda Bilancio.</p>` : '');
  if (w === 'mastro') {
    const k = vista.ct || 'p.banca'; let t = 0; const prima = P.economico(k) ? [] : g.filter(x => x.data.slice(0, 4) < a), r = []; prima.forEach(x => x.righe.forEach(y => { if (y[0] === k) t += y[1]; }));
    if (t) r.push(`<tr><td class="data">01/01/${a}</td><td></td><td>Saldo dall’anno prima</td><td class="num"></td><td class="num"></td><td class="num"><b>${euro(t)}</b></td></tr>`);
    let d = 0, av = 0; for (const x of anno) for (const [q, n] of x.righe) if (q === k) { t += n; n > 0 ? d += n : av -= n; r.push(`<tr><td class="data">${dt(x.data)}</td><td class="data">${x.n}</td><td>${esc(x.descr)}</td><td class="num">${n > 0 ? euro(n) : ''}</td><td class="num">${n < 0 ? euro(-n) : ''}</td><td class="num">${euro(t)}</td></tr>`); }
    if (r.length) r.push(`<tr class="tot"><td></td><td></td><td>Totale</td><td class="num">${euro(d)}</td><td class="num">${euro(av)}</td><td class="num">${euro(t)}</td></tr>`);
    return intro + filtro + blocco(`${nomeConto(k)}, ${a}`, testaPag + tabella(['Data', 'N.', 'Descrizione', '>Dare', '>Avere', '>Saldo'], r, `Nessun movimento su questo conto nel ${a}.`), r.length ? stampa : '');
  }
  if (w === 'verifica') {
    const s = Object.entries(P.saldi(g, a)).filter(x => x[1]), ord = k => { const v = P.voce(k, 1, pianoMio()); return (v[0] === 'A' ? 0 : v[0] === 'P' ? 1 : 2) + v; }, dare = C.somma(s.filter(x => x[1] > 0), x => x[1]), avere = -C.somma(s.filter(x => x[1] < 0), x => x[1]);
    return intro + filtro + blocco(`Situazione contabile al 31/12/${a}`, testaPag + tabella(['Conto', '>Dare', '>Avere'], s.length ? [...s.sort((x, y) => ord(x[0]).localeCompare(ord(y[0]))).map(([k, n]) => `<tr><td>${bt('mastro', nomeConto(k), k, 'link')}</td><td class="num">${n > 0 ? euro(n) : ''}</td><td class="num">${n < 0 ? euro(-n) : ''}</td></tr>`), `<tr class="tot"><td>Totale</td><td class="num">${euro(dare)}</td><td class="num">${euro(avere)}</td></tr>`] : [], 'Nessuna scrittura.'), stampa);
  }
  if (w === 'piano') return filtro + blocco('Piano dei conti', '<p class="tenue">I codici sono facoltativi: scrivi quelli del tuo piano dei conti. Se ti serve un conto in più, aggiungilo e scegli in quale voce di bilancio deve finire.</p>' + contiTutti().map(([n, v]) => `<h3>${n}</h3>` + tabella(['Codice', 'Conto', 'Voce di bilancio'], v.map(k => { const p = P.PIANO[k] || pianoMio()[k], x = P.voce(k, 1, pianoMio()), y = P.voce(k, -1, pianoMio()); return `<tr><td class="data">${esc(conti_()[k] || '')}</td><td>${esc(P.PIANO[k]?.n || pianoMio()[k]?.n || F.NATURE[k].n)}</td><td>${esc(nomeVoceBil(x))}${x !== y ? `<br><small>oppure ${esc(nomeVoceBil(y))}, se il saldo è in avere</small>` : ''}</td></tr>`; }))).join(''), bt('impConti', 'Modifica i codici') + bt('nuovoConto', 'Aggiungi conto', '', 'primo'));
  const q = (vista.gq || '').toLowerCase(), vis = !q ? anno : anno.filter(x => (x.descr + ' ' + x.righe.map(r => nomeConto(r[0]) + ' ' + perCampo(Math.abs(r[1]))).join(' ')).toLowerCase().includes(q)), MAX = 150, parte = vista.gtutto ? vis : vis.slice(0, MAX);
  const righe = parte.flatMap(x => x.righe.map(([k, n], i) => `<tr ${i < x.righe.length - 1 ? 'class="segue"' : ''}><td class="data">${i ? '' : `<b>${x.n}</b>`}</td><td class="data">${i ? '' : dt(x.data)}</td><td>${n < 0 ? '<span class="rientro"></span>' : ''}${bt('mastro', nomeConto(k), k, 'link leggero')}${i ? '' : `<br><small>${esc(x.descr)}</small>`}</td><td class="num">${n > 0 ? euro(n) : ''}</td><td class="num">${n < 0 ? euro(-n) : ''}</td><td class="fine">${i || !x.scrittura || x.tipo === 'storno' || chiusa ? '' : bt(x.tipo === 'apertura' ? 'saldiIniziali' : 'scrittura', 'Modifica', x.tipo === 'apertura' ? c.id : x.scrittura, 'piccolo')}</td></tr>`));
  const tot = C.somma(vis, x => C.somma(x.righe.filter(r => r[1] > 0), r => r[1])); if (righe.length) righe.push(`<tr class="tot"><td></td><td></td><td>Totale</td><td class="num">${euro(tot)}</td><td class="num">${euro(tot)}</td><td></td></tr>`);
  return intro + filtro + blocco(`Libro giornale ${a}`, testaPag + '<p class="tenue">Fatture, incassi, pagamenti, IVA e ammortamenti si registrano da soli. A mano aggiungi solo il resto, per esempio stipendi e assestamenti.</p>' + tabella(['N.', 'Data', 'Conto', '>Dare', '>Avere', ''], righe, q ? 'Nessuna scrittura corrisponde alla ricerca.' : `Nessuna scrittura nel ${a}.`) + (vis.length > parte.length ? `<p class="tenue" style="margin-top:12px">Mostrate le prime ${MAX} scritture su ${vis.length}; il totale le comprende tutte. ${bt('giornaleTutto', 'Mostra tutte')} Prima di stampare mostra tutte.</p>` : ''), stampa + nuova);
};

const righeBil = (nomi, b, p) => Object.keys(nomi).filter(k => b.voci[k] || p?.voci[k] || k === 'P.A9').map(k => `<tr><td>${esc(nomi[k])}${(b.conti[k] || []).length > 1 || (b.conti[k] || [])[0] ? `<details><summary>Dettaglio</summary>${b.conti[k].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).map(([c, n]) => `<div class="sotto">${bt('mastro', nomeConto(c), c, 'link leggero')}<span>${euro(n)}</span></div>`).join('')}</details>` : ''}</td><td class="num">${euro(b.voci[k] || 0)}</td>${p ? `<td class="num">${euro(p.voci[k] || 0)}</td>` : ''}</tr>`);
const totBil = (t, x, y) => `<tr class="tot"><td>${t}</td><td class="num">${euro(x)}</td>${y == null ? '' : `<td class="num">${euro(y)}</td>`}</tr>`;
conti.bilancio = function (c, a) {
  const g = giornaleDi(c), b = P.bilancio(g, a, pianoMio()), pa = String(a - 1), p = g.some(x => x.data.startsWith(pa)) ? P.bilancio(g, pa, pianoMio()) : null, ctr = controlliBilancio(c, a), chiusa = chiusi(c).includes(a), finito = a < oggi().slice(0, 4), t = ['Voce', `>${a}`, ...(p ? [`>${pa}`] : [])];
  if (!g.some(x => x.data.slice(0, 4) <= a)) return blocco('Bilancio', `<p>Non ci sono ancora scritture fino al ${a}. Importa le fatture oppure inserisci i saldi iniziali.</p>`, bt('saldiIniziali', 'Saldi iniziali', c.id, 'primo'));
  const dopo = x => x && x.valore - x.costi + x.finanza + x.rettifiche, E = (r) => righeBil(Object.fromEntries(Object.entries(P.CONTO_EC).filter(([k]) => r.test(k))), b, p);
  const kpi_ = `<dl class="dati"><div><dt>${b.risultato < 0 ? 'Perdita' : 'Utile'} ${finito ? '' : 'finora'}</dt><dd><b>${euro(b.risultato)}</b></dd></div><div><dt>Totale attivo</dt><dd>${euro(b.attivo)}</dd></div><div><dt>Totale passivo</dt><dd>${euro(b.passivo)}</dd></div><div><dt>Quadratura</dt><dd>${b.attivo === b.passivo ? '<span class="tag v">Attivo e passivo sono uguali</span>' : '<span class="tag r">Non quadra: controlla le scritture</span>'}</dd></div></dl>`;
  return `<p class="solo-stampa">${esc(c.nome)} · P. IVA ${esc(c.piva)} · C.F. ${esc(c.cf)} · Bilancio al 31/12/${a}${chiusa ? '' : ' (provvisorio)'}</p>`
    + blocco(`Bilancio ${a}${chiusa ? ', chiuso' : finito ? ', da chiudere' : ', provvisorio'}`, kpi_ + (finito ? '' : '<p class="tenue" style="margin-top:14px">L’anno non è finito: ammortamenti e assestamenti si aggiungono al 31 dicembre.</p>'), '<button data-az="stampa">Stampa</button>' + (chiusa ? bt('riapriEsercizio', 'Riapri l’esercizio', `${c.id}|${a}`) : finito ? bt('chiudiEsercizio', 'Chiudi l’esercizio', `${c.id}|${a}`, ctr.length ? '' : 'primo') : ''))
    + (ctr.length ? `<div class="non-stampa">${blocco('Da controllare', `<ul class="lista">${ctr.join('')}</ul>`)}</div>` : '')
    + blocco('Stato patrimoniale', '<h3>Attivo</h3>' + tabella(t, [...righeBil(P.ATTIVO, b, p), totBil('Totale attivo', b.attivo, p?.attivo)]) + '<h3>Passivo</h3>' + tabella(t, [...righeBil(P.PASSIVO, b, p), totBil('Totale passivo', b.passivo, p?.passivo)]))
    + blocco('Conto economico', tabella(t, [...E(/^E\.A/), totBil('A) Valore della produzione', b.valore, p?.valore), ...E(/^E\.B/), totBil('B) Costi della produzione', b.costi, p?.costi), totBil('Differenza (A − B)', b.valore - b.costi, p && p.valore - p.costi), ...E(/^E\.C/), ...E(/^E\.D/), totBil('Risultato prima delle imposte', dopo(b), dopo(p)), ...E(/^E\.20/), totBil('21 Utile (perdita) dell’esercizio', b.risultato, p?.risultato)]))
    + '<p class="tenue">Schema in forma abbreviata, da verificare prima dell’approvazione. Crediti e debiti non sono divisi tra entro e oltre l’anno. LorySoft non prepara la nota integrativa né il file XBRL per il deposito.</p>';
};

// Modelli delle scritture più comuni: conti già scelti, importi da scrivere.
const MODELLI = {
  stipendi: { n: 'Stipendi e contributi del mese', r: [['personale', 1], ['c.sociali', 1], ['p.dipendenti', -1], ['p.inps', -1], ['p.erario_rit', -1]], aiuto: 'In dare lo stipendio lordo e i contributi a carico dell’azienda. In avere il netto ai dipendenti, i contributi totali e le ritenute.' },
  tfr: { n: 'TFR maturato nell’anno', r: [['c.tfr', 1], ['p.tfr', -1]], fine: 1 },
  prelievo: { n: 'Prelievo di contanti dalla banca', r: [['p.cassa', 1], ['p.banca', -1]] }, versa: { n: 'Versamento di contanti in banca', r: [['p.banca', 1], ['p.cassa', -1]] },
  rimanenze: { n: 'Rimanenze finali', r: [['p.rimanenze', 1], ['c.rimanenze', -1]], fine: 1, storno: 1 },
  ricevere: { n: 'Fattura da ricevere', r: [['collaboratori', 1], ['p.fatt_ricevere', -1]], fine: 1, storno: 1 }, emettere: { n: 'Fattura da emettere', r: [['p.fatt_emettere', 1], ['r.ricavi', -1]], fine: 1, storno: 1 },
  risconto: { n: 'Risconto attivo: costo pagato che riguarda l’anno dopo', r: [['p.ratei_a', 1], ['assicurazioni', -1]], fine: 1, storno: 1 }, rateo: { n: 'Rateo passivo: costo dell’anno pagato dopo', r: [['interessi', 1], ['p.ratei_p', -1]], fine: 1, storno: 1 },
  imposte: { n: 'Imposte dell’esercizio (IRES, IRAP)', r: [['c.imposte', 1], ['p.erario_imp', -1]], fine: 1 },
  utile: { n: 'Destinazione dell’utile', r: [['p.nuovo', 1], ['p.legale', -1], ['p.riserve', -1], ['p.soci_div', -1]], aiuto: 'Con la delibera dei soci. Nelle S.r.l. e S.p.A. almeno il 5% va a riserva legale finché non raggiunge un quinto del capitale.' },
  mutuo: { n: 'Mutuo o finanziamento ricevuto', r: [['p.banca', 1], ['p.mutui', -1]] }, capitale: { n: 'Versamento del capitale', r: [['p.banca', 1], ['p.capitale', -1]] }
};
function formScrittura({ id = 0, cid, data, descrizione = '', righe, storno = 0, tipo = 'manuale', modello = '' }) {
  const c = cl(cid), ap = tipo === 'apertura', v = righe.map(([k, n]) => ({ k, d: n > 0 ? n : 0, a: n < 0 ? -n : 0 }));
  const w = apriFinestra(`<form novalidate><h2>${ap ? 'Saldi iniziali' : id ? 'Modifica scrittura' : 'Nuova scrittura'}</h2><p>${esc(c.nome)}. ${ap ? 'Copia i saldi patrimoniali dall’ultimo bilancio. La differenza va da sola sul capitale o sul conto del titolare. Metti in avere anche i fondi ammortamento.' : 'Scrivi ogni importo in dare o in avere: i due totali devono essere uguali.'}</p>
    ${ap || id ? '' : `<div style="margin-bottom:16px"><label for="mod">Tipo di scrittura</label><select id="mod"><option value="">Libera</option>${Object.entries(MODELLI).map(([k, m]) => `<option value="${k}" ${k === modello ? 'selected' : ''}>${esc(m.n)}</option>`).join('')}</select><small id="modaiuto"></small></div>`}
    <div class="campi">${campo({ k: 'data', l: ap ? 'Data di partenza' : 'Data', t: 'date', req: true, aiuto: ap ? 'Primo giorno dell’anno da cui inizi: i dati precedenti non entrano nel giornale' : '' }, data)}${ap ? '' : campo({ k: 'descrizione', l: 'Descrizione', req: true }, descrizione)}</div>
    <div id="sr" style="margin-top:16px"></div><button type="button" id="piu" class="piccolo" style="margin-top:10px">Aggiungi riga</button>
    ${ap ? '' : `<label class="spunta" style="margin-top:16px"><input type="checkbox" name="storno" ${storno ? 'checked' : ''}><span>Annulla da sola il 1° gennaio dell’anno dopo<small style="display:block;font-weight:400">Per ratei, risconti, rimanenze e fatture da ricevere o da emettere</small></span></label>`}
    <div class="errore" role="alert" hidden></div><div class="piede">${id ? '<button type="button" class="pericolo" id="via">Elimina</button>' : ''}<button type="button" data-chiudi>Annulla</button><button class="primo">Salva</button></div></form>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
  const form = $('form', w), ko = t => { const e = $('.errore', w); e.textContent = t; e.hidden = !t; if (t) e.scrollIntoView({ block: 'nearest' }); };
  const cifra = (i, q, l) => `<input data-i="${i}" data-q="${q}" inputmode="decimal" aria-label="${l}, riga ${i + 1}" value="${v[i][q] ? perCampo(v[i][q]) : ''}" style="width:130px;text-align:right" autocomplete="off">`;
  const saldo = () => { const d = C.somma(v, x => x.d || 0), a = C.somma(v, x => x.a || 0), k = d - a; $('#td', w).textContent = euro(d); $('#ta', w).textContent = euro(a); $('#df', w).innerHTML = !d && !a ? '' : k === 0 ? '<span class="tag v">Dare e avere uguali</span>' : ap ? `<span class="tag">Differenza ${euro(Math.abs(k))}: andrà a ${esc(nomeConto(/^societa/.test(c.tipo) ? 'p.capitale' : 'p.titolare'))}</span>` : `<span class="tag a">Mancano ${euro(Math.abs(k))} in ${k > 0 ? 'avere' : 'dare'}</span>`; };
  const dis = () => { $('#sr', w).innerHTML = tabella(['Conto', 'Dare', 'Avere', ''], [...v.map((x, i) => `<tr><td>${sceltaConto(`data-i="${i}" data-q="k" aria-label="Conto, riga ${i + 1}"`, x.k)}</td><td>${cifra(i, 'd', 'Dare')}</td><td>${cifra(i, 'a', 'Avere')}</td><td class="fine">${v.length > (ap ? 1 : 2) ? `<button type="button" class="piccolo pericolo" data-via="${i}" aria-label="Togli riga ${i + 1}">Togli</button>` : ''}</td></tr>`), '<tr class="tot"><td><span id="df" role="status"></span></td><td id="td" class="num" style="padding-right:22px"></td><td id="ta" class="num" style="padding-right:22px"></td><td></td></tr>']); saldo(); };
  dis();
  form.addEventListener('input', e => { const { i, q } = e.target.dataset; if (i == null) return; ko(''); if (q === 'k') { v[i].k = e.target.value; return; } const n = C.euroInCent(e.target.value); v[i][q] = n; if (n) { const o = q === 'd' ? 'a' : 'd'; if (v[i][o]) { v[i][o] = 0; $(`[data-i="${i}"][data-q="${o}"]`, w).value = ''; } } saldo(); });
  $('#piu', w).onclick = () => { v.push({ k: '', d: 0, a: 0 }); dis(); $(`[data-i="${v.length - 1}"][data-q=k]`, w).focus(); };
  $('#sr', w).addEventListener('click', e => { const b = e.target.closest('[data-via]'); if (b) { v.splice(+b.dataset.via, 1); dis(); } });
  if ($('#mod', w)) $('#mod', w).onchange = e => { const m = MODELLI[e.target.value]; $('#modaiuto', w).textContent = m?.aiuto || (m ? 'Controlla i conti proposti e scrivi gli importi.' : ''); if (!m) return; v.splice(0, v.length, ...m.r.map(([k, s]) => ({ k, d: 0, a: 0, s }))); form.elements.descrizione.value = m.n.split(':')[0]; form.elements.storno.checked = !!m.storno; if (m.fine) form.elements.data.value = `${vista.anno}-12-31`; dis(); v.forEach((x, i) => { $(`[data-i="${i}"][data-q="${x.s > 0 ? 'd' : 'a'}"]`, w).placeholder = '0,00'; }); };
  if (modello) $('#mod', w).onchange({ target: $('#mod', w) });
  if (id) $('#via', w).onclick = () => conferma('Eliminare la scrittura?', descrizione || 'Saldi iniziali', 'Elimina', async () => { await api('DELETE', 'dati/scritture/' + id); finestra().close(); await ricarica('Scrittura eliminata'); });
  form.addEventListener('submit', async e => {
    e.preventDefault(); ko(''); const b = $('.primo', form);
    try {
      if (!form.elements.data.value) { form.elements.data.focus(); throw Error('Indica la data.'); }
      if (!ap && !form.elements.descrizione.value.trim()) { form.elements.descrizione.focus(); throw Error('Scrivi una descrizione.'); }
      const m = v.findIndex(x => Number.isNaN(x.d) || Number.isNaN(x.a)); if (m >= 0) throw Error(`Riga ${m + 1}: scrivi un importo come 1.250,00.`);
      const r = v.map(x => [x.k, (x.d || 0) - (x.a || 0)]), n = r.findIndex(x => x[1] && !x[0]); if (n >= 0) throw Error(`Scegli il conto della riga ${n + 1}.`);
      const buone = r.filter(x => x[1]), diff = C.somma(buone, x => x[1]); if (ap && diff) buone.push([/^societa/.test(c.tipo) ? 'p.capitale' : 'p.titolare', -diff]);
      if (buone.length < 2) throw Error('Scrivi almeno un importo in dare e uno in avere.'); if (!ap && diff) throw Error(`Dare e avere non sono uguali: mancano ${euro(Math.abs(diff))} in ${diff > 0 ? 'avere' : 'dare'}.`);
      if (ap && buone.some(x => P.economico(x[0]))) throw Error('Nei saldi iniziali vanno solo i conti del patrimonio, non costi e ricavi.');
      b.disabled = true; const d = form.elements.data.value;
      await api('POST', 'scrittura', { id, cliente_id: cid, data: d, descrizione: ap ? 'Saldi iniziali' : form.elements.descrizione.value.trim(), tipo, storno: !ap && form.elements.storno.checked, righe: buone });
      if (ap) await api('POST', 'parametro', { cliente_id: cid, anno: '0000', chiave: 'pd_inizio', valore: d.slice(0, 4) });
      w.close(); await ricarica(ap ? 'Saldi iniziali salvati' : 'Scrittura salvata');
    } catch (x) { ko(x.message); } finally { b.disabled = false; }
  });
}
const vaiConti = (s, x = {}) => { if (finestra().open) finestra().close(); Object.assign(vista, { s, ...x }); disegna(); scrollTo(0, 0); };
Object.assign(azioni, {
  mastro: k => vaiConti('doppia', { pd: 'mastro', ct: k }), giornaleTutto: () => { vista.gtutto = 1; disegna(); },
  nuovaScrittura: k => { const [id, m = ''] = String(k).split('|'); formScrittura({ cid: +id, data: String(vista.anno) === oggi().slice(0, 4) ? oggi() : `${vista.anno}-12-31`, righe: [['', 0], ['', 0]], modello: m }); },
  scrittura: id => { const s = D.scritture.find(x => x.id === +id); formScrittura({ ...s, cid: s.cliente_id, righe: JSON.parse(s.righe) }); },
  saldiIniziali: id => { const s = di('scritture', +id).find(x => x.tipo === 'apertura'); formScrittura(s ? { ...s, cid: +id, righe: JSON.parse(s.righe) } : { cid: +id, tipo: 'apertura', data: `${annoInizio(cl(+id))}-01-01`, righe: ['p.cassa', 'p.banca', 'p.clienti', 'p.beni', 'p.fondo', 'p.fornitori', 'p.mutui'].map(k => [k, 0]) }); },
  sospesi: id => { const c = cl(+id), v = giornaleDi(c).filter(x => x.sospeso && x.data.startsWith(String(vista.anno))).map(x => D.movimenti.find(m => m.id === x.movimento)).filter(Boolean), opz = ['p.erario_iva', 'p.erario_rit', 'p.erario_imp', 'p.inps', 'p.mutui', 'p.soci_fin', 'p.titolare', 'p.capitale', 'p.vari'];
    if (!v.length) return messaggio('Tutti i movimenti hanno un conto');
    const w = apriFinestra(`<div class="dentro"><h2>Attribuisci i movimenti</h2><p>Indica che cosa hai pagato o ricevuto. Se un F24 comprende più tributi, dividi prima il movimento in Prima nota.</p>${tabella(['Data', 'Descrizione', '>Importo', 'Conto'], v.map(m => `<tr><td class="data">${dt(m.data)}</td><td>${esc(m.descrizione)}<br><small>${esc(nomeVoce(m.categoria))}</small></td><td class="num">${euro(m.importo)}</td><td><select data-m="${m.id}" aria-label="Conto per ${esc(m.descrizione)}"><option value="">Decidi dopo</option>${opz.map(k => `<option value="${k}">${esc(nomeConto(k))}</option>`).join('')}</select></td></tr>`))}<div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Annulla</button><button class="primo" id="sosi">Salva</button></div></div>`);
    w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
    $('#sosi', w).onclick = async e => { e.target.disabled = true; try { let n = 0; for (const s of w.querySelectorAll('[data-m]')) if (s.value) { await api('PUT', 'dati/movimenti/' + s.dataset.m, { conto: s.value }); n++; } w.close(); await ricarica(n === 1 ? 'Un movimento attribuito' : `${n} movimenti attribuiti`); } catch (x) { const m = $('.errore', w); m.textContent = x.message; m.hidden = false; e.target.disabled = false; } }; },
  daRicevere: k => { const [id, a] = k.split('|'), c = cl(+id), fatte = new Set(di('scritture', c.id).map(x => x.descrizione)), v = di('fatture', c.id).filter(f => f.verso === 'ricevuta' && !f.annullata && f.data.startsWith(a) && f.registrata.slice(0, 4) > a && !fatte.has(titoloRicevere(f)));
    const w = apriFinestra(`<div class="dentro"><h2>Costi di competenza del ${a}</h2><p>Per ogni fattura scelta aggiungo il costo al 31/12/${a} e lo annullo il 1° gennaio, così non conta due volte. Lascia fuori quelle che riguardano beni o servizi dell’anno dopo.</p>${tabella(['', 'Fattura', 'Fornitore', 'Registrata', '>Costo'], v.map(f => `<tr><td><input type="checkbox" checked data-r="${f.id}" aria-label="Aggiungi ${esc(f.numero)}"></td><td>${esc(f.numero)}<br><small>${dt(f.data)}</small></td><td>${esc(f.controparte)}</td><td class="data">${dt(f.registrata)}</td><td class="num">${euro(dovuto(f) - ivaDetraibile(f) + (C.INTEGRAZIONE.test(f.tipo) ? f.iva : 0))}</td></tr>`))}<div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Annulla</button><button class="primo" id="risi">Aggiungi</button></div></div>`);
    $('#risi', w).onclick = async e => { e.target.disabled = true; try { const g = giornaleDi(c); let n = 0; for (const x of w.querySelectorAll('[data-r]:checked')) { const f = v.find(y => y.id === +x.dataset.r), r = g.find(y => y.fattura === f.id).righe.filter(y => P.economico(y[0]) || y[0] === 'p.sospesi' || y[0] === 'p.beni'), t = C.somma(r, y => y[1]); if (!t) continue; await api('POST', 'scrittura', { cliente_id: c.id, data: `${a}-12-31`, descrizione: titoloRicevere(f), tipo: 'manuale', storno: true, righe: [...r, ['p.fatt_ricevere', -t]] }); n++; } w.close(); await ricarica(n === 1 ? 'Un costo aggiunto' : `${n} costi aggiunti`); } catch (x) { const m = $('.errore', w); m.textContent = x.message; m.hidden = false; e.target.disabled = false; } }; },
  chiudiEsercizio: k => { const [id, a] = k.split('|'), c = cl(+id), n = controlliBilancio(c, a).length, prima = +a > +annoInizio(c) && !chiusi(c).includes(String(a - 1)); if (prima) throw Error(`Chiudi prima l’esercizio ${a - 1}.`);
    conferma(`Chiudere l’esercizio ${a}?`, `${n ? `Ci sono ancora ${n === 1 ? 'un punto' : n + ' punti'} da controllare. ` : ''}Il giornale e il bilancio del ${a} saranno conservati come sono adesso. Se serve, potrai riaprirlo.`, 'Chiudi l’esercizio', async () => { await api('POST', 'chiusura', { cliente_id: +id, anno: a, giornale: giornaleDi(c).filter(x => x.data.startsWith(a)) }); finestra().close(); await ricarica(`Esercizio ${a} chiuso`); }); },
  riapriEsercizio: k => { const [id, a] = k.split('|'); conferma(`Riaprire l’esercizio ${a}?`, 'Il bilancio sarà ricalcolato con i dati attuali. Se era già stato approvato o depositato, conserva prima una stampa.', 'Riapri', async () => { await api('POST', 'chiusura', { cliente_id: +id, anno: a }); finestra().close(); await ricarica(`Esercizio ${a} riaperto`); }); },
  nuovoConto: () => modulo({ titolo: 'Aggiungi un conto', valori: {}, campi: [{ k: 'n', l: 'Nome del conto', req: true, largo: true }, { k: 'v', l: 'Voce di bilancio', t: 'select', req: true, largo: true, opt: [['', 'Scegli…'], ...Object.entries({ ...P.ATTIVO, ...P.PASSIVO, ...P.CONTO_EC }).filter(x => x[0] !== 'P.A9')] }, { k: 'cod', l: 'Codice' }], async salva(q) {
    const m = pianoMio(), eco = q.v.startsWith('E.'); let i = 1; while (m[`x.${eco ? 'e' : 'p'}${i}`]) i++; const k = `x.${eco ? 'e' : 'p'}${i}`; m[k] = eco ? { n: q.n, e: q.v } : { n: q.n, d: q.v, a: q.v };
    await api('POST', 'impostazioni', { piano: JSON.stringify(m), conti: JSON.stringify({ ...conti_(), ...(q.cod ? { [k]: q.cod } : {}) }) }); await ricarica('Conto aggiunto'); } })
});
Object.assign(fogli, {
  giornale: (c, a) => [['N.', 'Data', 'Descrizione', 'Codice conto', 'Conto', 'Dare', 'Avere'], ...giornaleDi(c).filter(x => x.data.startsWith(a)).flatMap(x => x.righe.map(([k, n]) => [x.n, G(x.data), x.descr, conti_()[k] || '', P.PIANO[k]?.n || pianoMio()[k]?.n || F.NATURE[k]?.n || k, n > 0 ? E(n) : '', n < 0 ? E(-n) : '']))],
  verifica: (c, a) => [['Codice conto', 'Conto', 'Voce di bilancio', 'Dare', 'Avere'], ...Object.entries(P.saldi(giornaleDi(c), a)).filter(x => x[1]).map(([k, n]) => [conti_()[k] || '', P.PIANO[k]?.n || pianoMio()[k]?.n || F.NATURE[k]?.n || k, nomeVoceBil(P.voce(k, n, pianoMio())), n > 0 ? E(n) : '', n < 0 ? E(-n) : ''])],
  bilancio(c, a) {
    const g = giornaleDi(c), b = P.bilancio(g, a, pianoMio()), p = P.bilancio(g, String(a - 1), pianoMio()), r = n => Object.entries(n).filter(([k]) => b.voci[k] || p.voci[k]).map(([k, t]) => [t, E(b.voci[k]), E(p.voci[k])]); if (!g.some(x => x.data.slice(0, 4) <= a)) return [[]];
    return [['Voce', a, String(a - 1)], ['ATTIVO'], ...r(P.ATTIVO), ['Totale attivo', E(b.attivo), E(p.attivo)], ['PASSIVO'], ...r(P.PASSIVO), ['Totale passivo', E(b.passivo), E(p.passivo)], ['CONTO ECONOMICO'], ...r(P.CONTO_EC), ['Utile (perdita) dell’esercizio', E(b.risultato), E(p.risultato)]];
  }
});
