'use strict';
// Lavoro di tutti i giorni: estratto conto, F24 con più tributi, schede di fornitori e clienti.
const daSegnare = (id, a, k) => D.parametri.find(p => p.cliente_id === id && p.anno === a && p.chiave === k)?.valore;
// Parte della ritenuta ancora da trattenere: il bonifico è più basso di questa somma.
function ritenutaResidua(f) { const p = X.pagato.get(f.id) || 0; return f.ritenuta && f.totale ? f.ritenuta - Math.round(f.ritenuta * p / f.totale) : 0; }

// ---------- Estratto conto ----------
async function righeFile(file) {
  if (/\.xls[xm]$/i.test(file.name)) return inviaFile('foglio', [file]);
  const b = new Uint8Array(await file.slice(0, 600).arrayBuffer()), inizio = String.fromCharCode(...b);
  if (b[0] === 0xD0 && b[1] === 0xCF) throw Error('Questo è un vecchio file Excel (.xls): aprilo e salvalo come .xlsx o CSV.');
  if (inizio.startsWith('PK')) return inviaFile('foglio', [file]);
  // Alcune banche danno il nome .xls a una pagina HTML.
  if (/^\s*<|<table/i.test(inizio)) return [...new DOMParser().parseFromString(await file.text(), 'text/html').querySelectorAll('tr')].map(r => [...r.cells].map(x => x.textContent.trim()));
  return leggiCSV(file);
}
function apriBanca(c, celle, nome) {
  const col = Banca.colonne(celle); if (!col) return scegliColonne(c, celle, nome);
  const r = Banca.leggi(celle, col); if (!r.righe.length || r.senzaSegno) return scegliColonne(c, celle, nome, r.righe.length ? 'Nel file tutti gli importi sembrano entrate. Se le uscite hanno una colonna o un segno a parte, indicalo qui.' : 'Non riesco a leggere le date o gli importi. Controlla le colonne.');
  if (r.righe.length > 3000) throw Error('Il file ha più di 3.000 movimenti: esporta dalla banca un periodo più breve.'); formBanca(c, r, nome);
}
// Se il formato non è riconosciuto, le colonne si scelgono guardando le prime righe del file.
function scegliColonne(c, celle, nome, perche) {
  const n = Math.max(0, ...celle.slice(0, 200).map(r => r.length)); if (n < 2 || celle.length < 2) throw Error('Nel file non ci sono colonne leggibili. Usa il file CSV o Excel dei movimenti, non il PDF.');
  const piena = celle.findIndex(r => r.filter(x => String(x).trim()).length >= Math.min(3, n)), col = [...Array(n).keys()].map(k => [String(k), `Colonna ${k + 1}: ${String(celle[Math.max(piena, 0)][k] ?? '').slice(0, 30) || 'vuota'}`]), nessuna = [['', 'Nessuna'], ...col];
  modulo({ titolo: 'Colonne dell’estratto conto', intro: `${perche || 'Non riconosco questo formato.'} Indica che cosa contiene ogni colonna.`, bottone: 'Continua', valori: {}, campi: [{ k: 'data', l: 'Data del movimento', t: 'select', opt: [['', 'Scegli…'], ...col], req: true }, { k: 'descr', l: 'Descrizione', t: 'select', opt: nessuna },
    { k: 'importo', l: 'Importo con il segno', t: 'select', opt: nessuna, aiuto: 'Se entrate e uscite sono in un’unica colonna' }, { k: 'segno', l: 'Segno (D/A)', t: 'select', opt: nessuna, se: v => v.importo !== '' }, { k: 'dare', l: 'Uscite', t: 'select', opt: nessuna, se: v => v.importo === '' }, { k: 'avere', l: 'Entrate', t: 'select', opt: nessuna, se: v => v.importo === '' }],
    async salva(q) { const i = k => q[k] === '' ? -1 : +q[k]; if (i('importo') < 0 && (i('dare') < 0 || i('avere') < 0)) throw Error('Scegli la colonna dell’importo, oppure le due colonne di uscite ed entrate.');
      const r = Banca.leggi(celle, { riga: -1, data: i('data'), descr: i('descr') < 0 ? [] : [i('descr')], importo: i('importo'), dare: i('dare'), avere: i('avere'), segno: i('importo') < 0 ? -1 : i('segno'), divisa: -1 }); if (!r.righe.length) throw Error('Con queste colonne non trovo movimenti: controlla la data e l’importo.');
      r.scarti = r.scarti.filter(x => x > piena + 1); formBanca(c, r, nome); } });
}
const sceltaDi = m => `n:${m.categoria}|${m.conto || ''}`, VERSA = `n:${F.PERSONALI}|p.cassa`;
// k: conto dell'estratto. Contano solo i suoi movimenti; un giroconto registrato dall'altro conto qui ha il segno opposto.
function contestoBanca(c, k = 'p.banca') {
  const g = {}, altri = contiDi(c).filter(b => b.k !== k);
  for (const x of di('movimenti', c.id)) { const mio = P.liquidita(x) === k, m = mio ? x : { ...x, verso: x.verso === 'entrata' ? 'uscita' : 'entrata' }; if (!mio && x.conto !== k) continue; const q = `${m.fattura_id || 'm' + m.id}|${m.data}`, e = g[q] ??= { data: m.data, importo: 0, f: m.fattura_id, gruppo: /^F24 del /.test(m.descrizione) ? 'F24' : '' }; e.importo += (m.verso === 'entrata' ? 1 : -1) * m.importo; }
  const per = new Map(di('fatture', c.id).map(f => [f.id, f]));
  // In banca si vede l'importo già al netto della ritenuta.
  const reg = Object.values(g).map(e => { const f = per.get(e.f); return { data: e.data, gruppo: f ? f.verso + (f.controparte_codice || f.controparte) : e.gruppo, importo: f?.ritenuta && f.totale ? e.importo - Math.round(f.ritenuta * e.importo / f.totale) : e.importo }; });
  const tot = s => s.esente + s.imponibile + s.iva + s.bollo, san = di('sanitarie', c.id);
  return { fatture: di('fatture', c.id).filter(f => !f.annullata && residuo(f)).map(f => ({ id: f.id, entrata: f.verso === 'emessa', nome: f.controparte, numero: f.numero, data: f.data, netto: residuo(f) - ritenutaResidua(f) })),
    pazienti: san.filter(s => !s.incassata).map(s => ({ id: s.id, nome: s.paziente || '', numero: s.numero, data: s.data, netto: tot(s) })),
    registrati: [...reg, ...san.filter(s => s.incassata && P.liquidita(s) === k).map(s => ({ data: s.incassata, importo: tot(s), gruppo: s.paziente && 'paziente ' + s.paziente }))],
    passati: di('movimenti', c.id).filter(m => !m.fattura_id && m.conto !== k).sort(perData).map(m => ({ descr: m.descrizione, entrata: m.verso === 'entrata', scelta: sceltaDi(m) })), pos: (b => b && `n:${F.PERSONALI}|${b.k}`)(altri.find(b => b.tipo === 'pos')), giro: (v => v.length === 1 && [`n:${F.PERSONALI}|${v[0].k}`, `n:personali|${v[0].k}`])(altri.filter(b => b.tipo === 'banca')), dentista: !!c.dentista, natura: d => F.riconosci({ descrizione: d, controparte: '' }, [])?.k };
}
// L'ultimo estratto conto resta in memoria fino alla chiusura del programma: si può sospendere, associare le fatture e riprendere.
let estratto = null;
function formBanca(c, dati, nome, banca) {
  const suoi = contiDi(c).filter(b => b.tipo === 'banca'), scelto = suoi.length < 2 ? suoi[0] : suoi.find(b => b.id === banca);
  const { righe, scarti } = dati; estratto = { id: c.id, dati, nome, banca };
  const x = contestoBanca(c, scelto?.k), v = Banca.abbina(righe, x).map(r => ({ ...r, scelta: r.scelta === 'v' ? VERSA : r.scelta })), perF = new Map(D.fatture.map(f => [f.id, f])), perS = new Map(D.sanitarie.map(s => [s.id, s]));
  const doc = k => { const [t, ids] = [k[0], k.slice(2).split(',').map(Number)]; return ids.map(i => t === 'f' ? perF.get(i) : perS.get(i)); }, nomeDoc = d => `${d.controparte ? 'Fattura' : 'Paziente, fattura'} ${d.numero} ${d.controparte || d.paziente || ''}`;
  const bloccata = k => k[0] === 'f' && doc(k).some(f => daAssociare(f));
  const altri = contiDi(c).filter(b => b.k !== scelto?.k), opzioni = r => {
    const e = r.importo > 0, tot = Math.abs(r.importo), vicine = [...x.fatture.filter(f => f.entrata === e === (f.netto >= 0)).map(f => [`f:${f.id}`, `${euro(Math.abs(f.netto))} · ${f.nome}, fatt. ${f.numero}`, f]), ...(e ? x.pazienti.map(f => [`p:${f.id}`, `${euro(f.netto)} · Paziente ${f.nome}, fatt. ${f.numero}`, f]) : [])].sort((a, b) => Math.abs(Math.abs(a[2].netto) - tot) - Math.abs(Math.abs(b[2].netto) - tot)).slice(0, 25);
    if (r.scelta[1] === ':' && 'fp'.includes(r.scelta[0]) && !vicine.some(o => o[0] === r.scelta)) vicine.unshift([r.scelta, doc(r.scelta).length > 1 ? `${doc(r.scelta).length} documenti: ${doc(r.scelta).map(d => d.numero).join(', ')} · ${doc(r.scelta)[0].controparte || doc(r.scelta)[0].paziente}` : nomeDoc(doc(r.scelta)[0])]);
    const voci = e ? [[VERSA, 'Versamento di contanti'], [`n:${F.PERSONALI}|p.mutui`, 'Prestito ricevuto'], ...altri.map(b => [`n:${F.PERSONALI}|${b.k}`, b.tipo === 'pos' ? `Accredito da ${b.n}` : `Giroconto da ${b.n}`]), ...catEntrata().map(k => [`n:${k}|`, k])] : [['n:personali|p.cassa', 'Prelievo di contanti'], ...altri.map(b => [`n:personali|${b.k}`, `Giroconto verso ${b.n}`]), ['n:personali|p.mutui', 'Rata di un prestito, parte capitale'], ['n:personale|p.dipendenti', 'Stipendi netti ai dipendenti'], ...catUscita(c).map(([k, t]) => [`n:${k}|`, t])];
    if (r.scelta.startsWith('n:') && !voci.some(o => o[0] === r.scelta)) { const [k, q] = r.scelta.slice(2).split('|'); voci.unshift([r.scelta, nomeVoce(k) + (q ? `, ${nomeConto(q)}` : '')]); }
    const o = ([k, t]) => `<option value="${esc(k)}" ${k === r.scelta ? 'selected' : ''}>${esc(t)}</option>`;
    return `<option value="">Da decidere</option><option value="no" ${r.scelta === 'no' ? 'selected' : ''}>Non registrare</option>${vicine.length ? `<optgroup label="Fatture aperte">${vicine.map(o).join('')}</optgroup>` : ''}<optgroup label="${e ? 'Altre entrate' : 'Altre uscite'}">${voci.map(o).join('')}</optgroup>`;
  };
  const stato = r => r.scelta === '' ? '<span class="tag a">Da decidere</span>' : bloccata(r.scelta) ? '<span class="tag a">Associa prima le righe della fattura</span>' : r.gia && r.scelta === 'no' ? '<span class="tag">Già registrato</span>' : r.scelta === 'no' ? '<span class="tag">Non si registra</span>' : r.mano ? '<span class="tag v">Scelto da te</span>' : r.certa ? '<span class="tag v">Abbinato</span>' : '<span class="tag a">Controlla</span>';
  let filtro = '';
  const w = apriFinestra(`<div class="dentro">${titoloInfo('Estratto conto', 'banca')}<p>${esc(c.nome)}, ${esc(nome)}. ${v.length === 1 ? 'Un movimento' : v.length + ' movimenti'} dal ${dt(v.map(r => r.data).sort()[0])} al ${dt(v.map(r => r.data).sort().at(-1))}. Controlla gli abbinamenti e correggi quelli sbagliati: niente viene salvato finché non confermi.</p>${scarti.length ? `<p class="avviso">Righe del file non lette, da controllare: ${scarti.slice(0, 20).join(', ')}${scarti.length > 20 ? '…' : ''}.</p>` : ''}
    ${suoi.length > 1 ? `<div class="${scelto ? '' : 'avviso'}" style="margin-bottom:12px"><label for="bk">Di quale conto è questo estratto?</label><select id="bk"><option value="">Scegli…</option>${suoi.map(b => `<option value="${b.id}" ${b === scelto ? 'selected' : ''}>${esc(b.n)}</option>`).join('')}</select></div>` : ''}<div class="azioni filtri" style="margin-bottom:10px"><label>Mostra <select id="bf"><option value="">Tutti</option><option value="dec">Da decidere o controllare</option><option value="reg">Da registrare</option></select></label> <small id="bconta" role="status"></small></div><div id="bass"></div><div id="br"></div><div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Annulla</button><button class="primo" id="bsi">Registra</button></div></div>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
  const attivi = () => v.filter(r => r.scelta && r.scelta !== 'no' && !bloccata(r.scelta)), dubbio = r => r.scelta === '' || bloccata(r.scelta) || !r.certa && !r.mano && r.scelta !== 'no';
  const conta = () => { const n = attivi().length, d = v.filter(dubbio).length; $('#bconta', w).textContent = `${n} da registrare, ${d} da decidere o controllare`; $('#bsi', w).textContent = n === 1 ? 'Registra un movimento' : `Registra ${n} movimenti`; $('#bsi', w).disabled = !n || !scelto; const as = v.filter(r => bloccata(r.scelta)).length; $('#bass', w).innerHTML = as ? `<p class="avviso">${as === 1 ? 'Un movimento riguarda una fattura' : as + ' movimenti riguardano fatture'} con righe da associare a un costo. ${n ? 'Puoi registrare prima gli altri, oppure ' : 'Puoi '}associarle adesso: poi premi “Riprendi estratto conto”. <button type="button" class="piccolo" data-az="associaTutte" data-id="${c.id}">Associa ora</button></p>` : ''; };
  const dis = () => { $('#br', w).innerHTML = tabella(['Data', 'Descrizione', '>Importo', 'Che cos’è', 'Situazione'], v.map((r, i) => [r, i]).filter(([r]) => !filtro || (filtro === 'dec' ? dubbio(r) : attivi().includes(r))).map(([r, i]) => `<tr><td class="data">${dt(r.data)}</td><td>${esc(r.descr.slice(0, 160))}${r.perche ? `<br><small>${esc(r.perche[0].toUpperCase() + r.perche.slice(1))}</small>` : ''}</td><td class="num">${euro(r.importo)}</td><td><select data-b="${i}" aria-label="Che cos’è: ${esc(r.descr.slice(0, 60))}" style="max-width:290px">${opzioni(r)}</select></td><td data-s="${i}">${stato(r)}</td></tr>`), 'Nessun movimento da mostrare.'); w.querySelectorAll('#br select').forEach(s => cercabile(s, (q, voci) => { const m = new Map(voci.map(o => [o[0].replace(/^n:([^|]*)\|.*/, '$1') + '\n' + o[1], o])); return F.cercaVoci(q, [...m].map(([k, o]) => [k.split('\n')[0], o[1], o])).map(x => x[2] || x); }, () => { const i = [...w.querySelectorAll('#br select')].find(x => dubbio(v[x.dataset.b])); (i ? i.nextElementSibling : $('#bsi', w)).focus(); })); conta(); };
  if ($('#bk', w)) $('#bk', w).onchange = e => formBanca(c, dati, nome, e.target.value === '' ? undefined : +e.target.value);
  dis(); $('#bf', w).onchange = e => { filtro = e.target.value; dis(); };
  $('#br', w).addEventListener('change', e => {
    const i = e.target.dataset.b; if (i == null) return; const r = v[i], k = e.target.value, m = $('.errore', w); m.hidden = true;
    const doppio = 'fp'.includes(k[0]) && k[1] === ':' && v.find(y => y !== r && y.scelta[0] === k[0] && y.scelta[1] === ':' && y.scelta.slice(2).split(',').some(d => k.slice(2).split(',').includes(d)));
    if (doppio) { m.textContent = `Questo documento è già abbinato al movimento del ${dt(doppio.data)}. Se è un secondo acconto, registra prima il primo e poi importa di nuovo il file.`; m.hidden = false; e.target.value = r.scelta; e.target.dispatchEvent(new Event('aggiorna')); return; }
    r.scelta = k; r.mano = true; $(`[data-s="${i}"]`, w).innerHTML = stato(r); conta();
  });
  $('#bsi', w).onclick = async e => {
    const m = $('.errore', w), b = e.target; m.hidden = true; b.disabled = true;
    try {
      const mov = [], paz = [];
      for (const r of attivi()) {
        const e = r.importo > 0, tot = Math.abs(r.importo), base = { cliente_id: c.id, data: r.data, metodo: Banca.metodo(r.descr), banca: scelto.id, deducibile: null };
        if (r.scelta[0] === 'n') { const [k, q] = r.scelta.slice(2).split('|'); mov.push({ ...base, verso: e ? 'entrata' : 'uscita', descrizione: r.descr.slice(0, 300), categoria: k, conto: q || '', importo: tot, iva: 0, fattura_id: null }); continue; }
        const d = doc(r.scelta); if (r.scelta[0] === 'p') { const s = C.somma(d, y => y.esente + y.imponibile + y.iva + y.bollo); if (s !== tot) throw Error(`Movimento del ${dt(r.data)}: l’importo è diverso dalla fattura al paziente. Registralo dalla scheda Pazienti.`); d.forEach(y => paz.push([y.id, { incassata: r.data, metodo: base.metodo, banca: scelto.id }])); continue; }
        for (const f of d) {
          // Con un solo documento il pagamento può essere parziale; con più documenti sono tutti saldati.
          const res = residuo(f), rit = ritenutaResidua(f), netto = res - rit, segno = res < 0 ? -1 : 1; let lordo = res;
          if (d.length === 1 && segno * tot !== netto) { if (tot > Math.abs(res)) throw Error(`Movimento del ${dt(r.data)}: ${euro(tot)} supera quanto resta della fattura ${f.numero} (${euro(res)}).`); lordo = segno * tot === res ? res : rit ? Math.round(segno * tot * res / netto) : segno * tot; }
          mov.push(...vociPagamento(c, f, lordo).map(p => ({ ...base, ...p })));
        }
      }
      if (mov.length) await api('POST', 'pagamento', mov); for (const [id, q] of paz) await api('PUT', 'dati/sanitarie/' + id, q);
      const n = attivi().length; if (!v.some(dubbio)) estratto = null; await ricarica(n === 1 ? 'Un movimento registrato' : `${n} movimenti registrati`);
    } catch (y) { m.textContent = y.message; m.hidden = false; b.disabled = false; }
  };
}

// ---------- F24 ----------
const TRIBUTI = {
  rit: ['Ritenute di professionisti e fornitori (1040)', 'imposte', 'p.erario_rit'], iva: ['IVA', 'imposte', 'p.erario_iva'], imp: ['IRPEF, IRES, IRAP e addizionali', 'imposte', 'p.erario_imp'],
  dip: ['Ritenute sugli stipendi (1001 e simili)', 'personale', 'p.erario_rit'], inps: ['Contributi dei dipendenti', 'personale', 'p.inps'], inail: ['INAIL', 'personale', 'c.sociali'], tit: ['Contributi del titolare (INPS)', 'contributi', ''],
  imu: ['IMU', 'imu', ''], cam: ['Diritto camerale e altri tributi', 'tributi', ''], sanz: ['Sanzioni e interessi', 'sanzioni', ''],
  cdip: ['Bonus in busta usati in compensazione (1701 e simili)', 'personale', 'p.erario_rit', -1], civa: ['Credito IVA usato in compensazione', 'imposte', 'p.erario_iva', -1], cimp: ['Altri crediti d’imposta in compensazione', 'imposte', 'p.erario_imp', -1]
};
// Ritenute e IVA in scadenza attorno a oggi e non ancora segnate come versate.
function propostaF24(c) {
  const da = fra(-20), al = fra(25), v = [], anno = +oggi().slice(0, 4), vicino = d => d >= da && d <= al; for (const f of f24Paghe(c)) if (vicino(f.entro)) v.push(...righeF24Paghe(f));
  for (const a of [String(anno - 1), String(anno)]) {
    const g = {}; for (const r of C.ritenute(a, di('fatture', c.id), di('movimenti', c.id))) g[r.periodo] = (g[r.periodo] || 0) + r.ritenuta;
    for (const [m, n] of Object.entries(g)) if (n > 0 && vicino(C.versamento(m)) && !daSegnare(c.id, a, 'ritenute-' + m.slice(5))) v.push({ k: 'rit', n, nota: `${MESI[+m.slice(5) - 1]} ${m.slice(0, 4)}, entro il ${dt(C.versamento(m))}`, entro: C.versamento(m), segna: [a, 'ritenute-' + m.slice(5)] });
    if (c.periodo_iva && c.regime !== 'forfettario') for (const p of calcolaLiquidazione(c, a).v) if (p.saldo > 0 && vicino(p.entro) && !daSegnare(c.id, a, 'iva-' + p.i)) v.push({ k: 'iva', n: p.saldo, nota: `${nomePeriodo(c, p.i)} ${a}, entro il ${dt(p.entro)}`, entro: p.entro, segna: [a, 'iva-' + p.i] });
  }
  return v;
}
function formF24(c, pronte) {
  const v = pronte || propostaF24(c), primo = v.map(x => x.entro).filter(d => d >= oggi()).sort()[0]; if (!v.length) v.push({ k: '', n: 0 });
  const w = apriFinestra(`<form novalidate>${titoloInfo('Registra F24', 'f24')}<p>${esc(c.nome)}. Una riga per ogni tributo, come sul modello. ${v[0].nota ? 'Ho già inserito i tributi in scadenza: confrontali con l’F24 e togli ciò che non c’è.' : 'I crediti usati in compensazione si sottraggono da soli.'}</p><div class="campi">${campo({ k: 'data', l: 'Data del pagamento', t: 'date', req: true }, primo || oggi())}${campo({ k: 'metodo', l: 'Pagato con', t: 'select', opt: METODI }, 'Addebito diretto')}${campoBanca(c, 'banca').map(x => campo(x, 0)).join('')}</div><div id="fr" style="margin-top:16px"></div><button type="button" class="piccolo" id="piu" style="margin-top:10px">Aggiungi tributo</button><div class="errore" role="alert" hidden></div><div class="piede"><button type="button" data-chiudi>Annulla</button><button class="primo">Salva</button></div></form>`);
  const form = $('form', w), ko = t => { const e = $('.errore', w); e.textContent = t; e.hidden = !t; }, segno = x => TRIBUTI[x.k]?.[3] || 1, tot = () => { $('#ftot', w).textContent = euro(C.somma(v, x => segno(x) * (x.n || 0))); };
  const dis = () => { $('#fr', w).innerHTML = tabella(['Tributo', '>Importo', ''], [...v.map((x, i) => `<tr><td><select data-i="${i}" data-q="k" aria-label="Tributo, riga ${i + 1}"><option value="">Scegli…</option>${Object.entries(TRIBUTI).map(([k, t]) => `<option value="${k}" ${k === x.k ? 'selected' : ''}>${esc(t[0])}</option>`).join('')}</select>${x.nota ? `<br><small>${esc(x.nota)}</small>` : ''}</td><td class="num"><input data-i="${i}" data-q="n" inputmode="decimal" autocomplete="off" aria-label="Importo, riga ${i + 1}" value="${x.n ? perCampo(x.n) : ''}" style="width:130px;text-align:right"></td><td class="fine"><button type="button" class="piccolo pericolo" data-via="${i}" aria-label="Togli riga ${i + 1}">Togli</button></td></tr>`), '<tr class="tot"><td>Saldo dell’F24</td><td class="num" id="ftot"></td><td></td></tr>']); tot(); };
  dis(); $('#piu', w).onclick = () => { v.push({ k: '', n: 0 }); dis(); $(`[data-i="${v.length - 1}"]`, w).focus(); };
  form.addEventListener('input', e => { const { i, q } = e.target.dataset; if (i == null) return; ko(''); if (q === 'k') { v[i].k = e.target.value; delete v[i].segna; delete v[i].nota; } else v[i].n = C.euroInCent(e.target.value); tot(); });
  $('#fr', w).addEventListener('click', e => { const b = e.target.closest('[data-via]'); if (b) { v.splice(+b.dataset.via, 1); dis(); } });
  form.addEventListener('submit', async e => {
    e.preventDefault(); ko(''); const b = $('.primo', form), d = form.elements.data.value;
    try {
      if (!d) throw Error('Indica la data del pagamento.'); const m = v.findIndex(x => Number.isNaN(x.n) || x.n < 0 || (x.n && !x.k)); if (m >= 0) throw Error(v[m].n > 0 ? `Scegli il tributo della riga ${m + 1}.` : `Riga ${m + 1}: scrivi un importo come 1.250,00. Per i crediti scegli “in compensazione”.`);
      const r = v.filter(x => x.n), s = C.somma(r, x => segno(x) * x.n); if (!r.length) throw Error('Scrivi almeno un tributo.'); if (s < 0) throw Error('I crediti superano i debiti: il saldo di un F24 non può essere negativo.');
      b.disabled = true; await api('POST', 'pagamento', r.map(x => ({ cliente_id: c.id, data: d, verso: 'uscita', descrizione: `F24 del ${dt(d)}: ${TRIBUTI[x.k][0]}`, categoria: TRIBUTI[x.k][1], conto: TRIBUTI[x.k][2], importo: segno(x) * x.n, iva: 0, metodo: form.elements.metodo.value, banca: form.elements.metodo.value === 'Contanti' ? 0 : +form.elements.banca.value || 0, fattura_id: null, deducibile: null })));
      for (const x of r) if (x.segna) await api('POST', 'parametro', { cliente_id: c.id, anno: x.segna[0], chiave: x.segna[1], valore: d }); await ricarica('F24 registrato');
    } catch (y) { ko(y.message); } finally { b.disabled = false; }
  });
}

// ---------- Schede di fornitori e clienti ----------
function partite(c) {
  const g = new Map();
  for (const f of di('fatture', c.id)) { if (f.annullata) continue; const k = `${f.verso}|${f.controparte_codice || f.controparte}`, e = g.get(k) || { k, verso: f.verso, nome: f.controparte, codice: f.controparte_codice, fatture: [], saldo: 0, scaduto: 0 }; e.fatture.push(f); const r = residuo(f); e.saldo += r; if (f.scadenza && f.scadenza < oggi()) e.scaduto += r; g.set(k, e); }
  return [...g.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
}
function schedaPartita(c, e) {
  const ids = new Set(e.fatture.map(f => f.id)), pag = {}; for (const m of di('movimenti', c.id)) if (ids.has(m.fattura_id)) { const k = m.fattura_id + '|' + m.data; (pag[k] ??= { data: m.data, f: m.fattura_id, n: 0 }).n += m.importo; }
  const num = new Map(e.fatture.map(f => [f.id, f.numero])); let s = 0;
  return [...e.fatture.map(f => ({ data: f.data, o: 0, t: `${/TD0[48]/.test(f.tipo) ? 'Nota di credito' : 'Fattura'} ${f.numero}`, piu: dovuto(f), meno: 0, id: f.id })), ...Object.values(pag).map(p => ({ data: p.data, o: 1, t: `${e.verso === 'emessa' ? 'Incasso' : 'Pagamento'} fattura ${num.get(p.f)}`, piu: 0, meno: p.n }))].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.o - b.o).map(r => ({ ...r, saldo: s += r.piu - r.meno }));
}
conti.partite = function (c, a) {
  const v = partite(c), e = v.find(x => x.k === vista.pk), q = (vista.pq || '').toLowerCase(), solo = vista.pa !== 'tutti';
  if (e) { const r = schedaPartita(c, e); return blocco(e.nome, `<p class="solo-stampa">${esc(c.nome)}</p><p class="tenue">${e.verso === 'emessa' ? 'Cliente' : 'Fornitore'}, ${esc(e.codice || 'codice non indicato')}. Saldo: <b>${euro(e.saldo)}</b>${e.scaduto > 0 ? `, di cui scaduto ${euro(e.scaduto)}` : ''}.</p>` + tabella(['Data', 'Documento', '>Fattura', `>${e.verso === 'emessa' ? 'Incassato' : 'Pagato'}`, '>Saldo'], r.map(x => `<tr><td class="data">${dt(x.data)}</td><td>${x.id ? bt('vedi', x.t, x.id, 'link') : esc(x.t)}</td><td class="num">${x.piu ? euro(x.piu) : ''}</td><td class="num">${x.meno ? euro(x.meno) : ''}</td><td class="num">${euro(x.saldo)}</td></tr>`)), bt('partita', 'Torna all’elenco') + '<button data-az="stampa">Stampa</button>'); }
  const vis = v.filter(x => (!solo || x.saldo) && (!q || (x.nome + ' ' + x.codice).toLowerCase().includes(q))), sez = (verso, t) => { const w = vis.filter(x => x.verso === verso); return w.length || verso === 'ricevuta' ? blocco(t, tabella(['Nome', '>Documenti', '>Totale', '>Saldo aperto', '>Scaduto'], w.length ? [...w.map(x => `<tr><td>${bt('partita', x.nome, x.k, 'link')}<br><small>${esc(x.codice)}</small></td><td class="num">${x.fatture.length}</td><td class="num">${euro(C.somma(x.fatture, dovuto))}</td><td class="num"><b>${euro(x.saldo)}</b></td><td class="num">${x.scaduto > 0 ? `<span class="tag r">${euro(x.scaduto)}</span>` : ''}</td></tr>`), `<tr class="tot"><td>Totale</td><td class="num">${C.somma(w, x => x.fatture.length)}</td><td class="num">${euro(C.somma(w, x => C.somma(x.fatture, dovuto)))}</td><td class="num">${euro(C.somma(w, x => x.saldo))}</td><td class="num">${euro(C.somma(w, x => Math.max(x.scaduto, 0)))}</td></tr>`] : [], solo ? 'Nessun saldo aperto.' : 'Nessun nome da mostrare.'), w.length ? '<button data-az="stampa">Stampa</button>' : '') : ''; };
  return `<div class="azioni filtri" style="margin-bottom:16px"><label>Mostra <select data-filtro="pa"><option value="aperti">Con saldo aperto</option><option value="tutti" ${solo ? '' : 'selected'}>Tutti</option></select></label><label>Cerca <input type="search" data-filtro="pq" value="${esc(vista.pq || '')}" placeholder="Nome o partita IVA"></label></div>` + sez('ricevuta', 'Debiti verso fornitori') + sez('emessa', 'Crediti verso clienti') + '<p class="tenue">Comprende tutti gli anni.</p>';
};
// ---------- Controlli ----------
// Numeri mancanti in una serie come 1/A, 2/A, 4/A. L'anno dentro al numero non conta.
function buchi(numeri, anno) {
  const g = {}; for (const x of numeri) { const t = x.replace(anno, '').replace(new RegExp(`([/-])${anno.slice(2)}$`), '$1'), m = t.match(/\d+/); if (m) (g[t.replace(m[0], '#').toUpperCase()] ??= new Set()).add(+m[0]); }
  return Object.entries(g).flatMap(([k, s]) => { const v = [...s], a = Math.min(...v), b = Math.max(...v), r = []; if (v.length < 3 || b - a > v.length * 3) return []; for (let i = a; i < b; i++) if (!s.has(i)) r.push(k.replace('#', i)); return r; });
}
function controlli(c, a) {
  const v = [], elenco = (x, n = 5) => x.slice(0, n).join(', ') + (x.length > n ? ` e altri ${x.length - n}` : ''), fa = di('fatture', c.id), nel = d => d.startsWith(a), mo = di('movimenti', c.id), b = (s, t = 'Vedi') => bt('scheda', t, s, 'piccolo');
  for (const [nomi, s, t] of [[fa.filter(f => f.verso === 'emessa' && nel(f.data) && !C.INTEGRAZIONE.test(f.tipo)).map(f => f.numero), 'fatture', 'fatture emesse'], [di('sanitarie', c.id).filter(x => nel(x.data)).map(x => x.numero), 'pazienti', 'fatture ai pazienti']]) { const x = buchi(nomi, a); if (x.length) v.push([`Numeri mancanti nelle ${t}: ${elenco(x)}`, b(s)]); }
  for (const [verso, t] of [['ricevuta', 'acquisti'], ['emessa', 'vendite']]) { const e = esameNumeri(fa.filter(f => f.verso === verso && nel(f.registrata)).map(f => ({ p: f.protocollo, r: f.registrata }))); if (e.buchi.length) v.push([`Protocolli mancanti nel registro ${t}: ${elenco(e.buchi)}`, bt('protocolli', 'Vedi', `${c.id}|${verso}|${a}`, 'piccolo')]); if (e.senza) v.push([`Registro ${t}: ${e.senza === 1 ? 'una fattura' : e.senza + ' fatture'} senza protocollo`, bt('protocolli', 'Assegna', `${c.id}|${verso}|${a}`, 'piccolo')]); }
  if (contiDi(c).some(b => b.tipo === 'pos')) { const s = P.saldi(giornaleDi(c), a); for (const b of contiDi(c)) if (b.tipo === 'pos' && s[b.k] < 0) v.push([`${b.n} è sotto zero di ${euro(-s[b.k])}: gli accrediti superano gli incassi con carta registrati`, bt('mastro', 'Vedi', b.k, 'piccolo')]); }
  const lim = F.regola('contanti_limite', a, regole()) * 100, per = new Map(fa.map(f => [f.id, f])), g = {};
  // Il limite vale sull'intera operazione: i pagamenti in contanti della stessa fattura si sommano.
  for (const m of mo) if (m.metodo === 'Contanti' && nel(m.data) && !/^p\.(cassa|banca|b\d+)$/.test(m.conto)) { const k = m.fattura_id || 'm' + m.id, e = g[k] ??= { n: 0, t: per.get(m.fattura_id)?.numero ? `fattura ${per.get(m.fattura_id).numero}` : m.descrizione }; e.n += m.importo; }
  for (const s of di('sanitarie', c.id)) if (s.incassata && nel(s.incassata) && s.metodo === 'Contanti') g['s' + s.id] = { n: s.esente + s.imponibile + s.iva + s.bollo, t: `paziente, fattura ${s.numero}` };
  const oltre = Object.values(g).filter(e => Math.abs(e.n) >= lim); if (oltre.length) v.push([`Contanti da ${euro(lim)} in su, non ammessi tra soggetti diversi: ${elenco(oltre.map(e => `${e.t} (${euro(e.n)})`), 3)}`, b('prima')]);
  const d = {}; for (const m of mo) if (nel(m.data) && !m.fattura_id) (d[[m.data, m.verso, m.importo, m.descrizione.toLowerCase()].join('|')] ??= []).push(m); const dop = Object.values(d).filter(x => x.length > 1); if (dop.length) v.push([`Movimenti forse registrati due volte: ${elenco(dop.map(x => `${x[0].descrizione}, ${euro(x[0].importo)}`), 3)}`, b('prima')]);
  const fd = {}; for (const f of fa) if (!f.annullata && nel(f.data)) (fd[[f.verso, f.controparte_codice || f.controparte, f.numero.replace(/\W/g, '').toUpperCase(), f.data, f.tipo].join('|')] ??= []).push(f); const fdop = Object.values(fd).filter(x => x.length > 1); if (fdop.length) v.push([`Fatture forse registrate due volte: ${elenco(fdop.map(x => `${x[0].numero} ${x[0].controparte}`), 3)}`, b('fatture')]);
  const tr = fa.filter(f => !f.annullata && nel(f.registrata) && residuo(f) * (Math.sign(dovuto(f)) || 1) < 0); if (tr.length) v.push([`Pagato o incassato più del dovuto: ${elenco(tr.map(f => `fattura ${f.numero} ${f.controparte}`), 3)}`, b('partite')]);
  const ann = fa.filter(f => f.annullata && nel(f.registrata) && X.pagato.get(f.id)); if (ann.length) v.push([`Pagamenti collegati a fatture annullate: ${elenco(ann.map(f => f.numero))}. Eliminali o collegali a un’altra registrazione`, b('prima')]);
  if (c.regime === 'forfettario') {
    const r = C.riepilogo(a, di('sanitarie', c.id), mo, [], ctx(c)), inc = r.pazienti + r.altre, L = k => Math.round(F.regola(k, a, regole()) * 100), l = L('forf_limite'), u = L('forf_uscita');
    if (inc > u) v.push([`Forfettario: incassi ${euro(inc)}, oltre ${euro(u)}. Il regime cessa già da quest’anno e si applica l’IVA`, b('prima')]);
    else if (inc > l) v.push([`Forfettario: incassi ${euro(inc)}, oltre ${euro(l)}. Dall’anno dopo si passa al regime ordinario`, b('prima')]);
    else if (inc > l * .9) v.push([`Forfettario: incassi ${euro(inc)}, vicini al limite di ${euro(l)}`, b('prima')]);
  }
  const pri = fa.filter(f => !f.annullata && nel(f.registrata) && f.registrata < f.data); if (pri.length) v.push([`Fatture registrate prima della loro data: ${elenco(pri.map(f => f.numero))}`, b('fatture')]);
  return v;
}
const bloccoControlli = (c, a) => { const v = controlli(c, a); return v.length ? `<div class="non-stampa">${blocco('Controlli automatici', `<ul class="lista">${v.map(([t, x]) => `<li><span>${esc(t)}</span>${x}</li>`).join('')}</ul>`)}</div>` : ''; };

// ---------- Ricerca ----------
function trova(q) {
  const t = q.toLowerCase().trim(), n = C.euroInCent(q), imp = n && !Number.isNaN(n) && /[,.]|^\d{3,}$/.test(q) ? n : null, ok = s => s.toLowerCase().includes(t), nome = new Map(D.clienti.map(c => [c.id, c.nome])); if (t.length < 2) return [];
  return [...D.clienti.filter(c => ok(`${c.nome} ${c.cf} ${c.piva}`)).map(c => ['Cliente', c.nome, c.archiviato ? 'Archiviato' : '', 'cliente', c.id]),
    ...D.fatture.filter(f => ok(`${f.controparte} ${f.numero} ${f.controparte_codice}`) || f.totale === imp).sort(perDataInv).map(f => ['Fattura', `${f.numero} ${f.controparte}`, `${dt(f.data)}, ${euro(f.totale)}, ${nome.get(f.cliente_id)}`, 'vedi', f.id]),
    ...D.sanitarie.filter(s => ok(`${s.paziente} ${s.numero}`)).sort(perDataInv).map(s => ['Paziente', `${s.numero} ${s.paziente}`, `${dt(s.data)}, ${nome.get(s.cliente_id)}`, 'trovaIn', `${s.cliente_id}|pazienti|${s.data.slice(0, 4)}`]),
    ...D.movimenti.filter(m => ok(m.descrizione) || m.importo === imp).sort(perDataInv).map(m => ['Movimento', m.descrizione, `${dt(m.data)}, ${euro(m.verso === 'uscita' ? -m.importo : m.importo)}, ${nome.get(m.cliente_id)}`, 'movimento', m.id]),
    ...D.scadenze.filter(s => !s.fatta && ok(s.titolo)).sort(perData).map(s => ['Scadenza', s.titolo, `${dt(s.data)}, ${nome.get(s.cliente_id)}`, 'vai', 'scadenze'])];
}
function formCerca() {
  const w = apriFinestra('<div class="dentro"><h2>Cerca</h2><label for="cq">Cliente, fornitore, numero di fattura o importo</label><input id="cq" type="search" autocomplete="off" autofocus><div id="cr" style="margin-top:14px" aria-live="polite"></div><div class="piede"><button data-chiudi>Chiudi</button></div></div>'), i = $('#cq', w); i.focus();
  i.addEventListener('input', e => { e.stopPropagation(); const v = trova(i.value), M = 40; $('#cr', w).innerHTML = i.value.trim().length < 2 ? '' : v.length ? `<ul class="lista">${v.slice(0, M).map(([t, n, d, az, id]) => `<li><span><small>${t}</small><br>${bt(az, n, id, 'link')}${d ? `<br><small>${esc(d)}</small>` : ''}</span></li>`).join('')}</ul>${v.length > M ? `<p class="tenue">Altri ${v.length - M} risultati: scrivi qualche lettera in più.</p>` : ''}` : '<p class="tenue">Nessun risultato.</p>'; });
  i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#cr button', w)?.click(); } });
}
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && D.clienti && !finestra().open && !$('#blocco').open) { e.preventDefault(); formCerca(); } });
fogli.partite = c => [['Tipo', 'Nome', 'P. IVA o C.F.', 'Documenti', 'Totale', 'Saldo aperto', 'Scaduto'], ...partite(c).map(x => [x.verso === 'emessa' ? 'Cliente' : 'Fornitore', x.nome, x.codice, x.fatture.length, E(C.somma(x.fatture, dovuto)), E(x.saldo), E(Math.max(x.scaduto, 0))])];
Object.assign(azioni, {
  cerca: () => formCerca(), trovaIn: k => { const [c, s, a] = k.split('|'); if (finestra().open) finestra().close(); vai('contabilita', { id: +c, s, anno: a }); },
  partita: k => { vista.pk = k || ''; disegna(); scrollTo(0, 0); }, f24: id => formF24(cl(+id)),
  riprendiBanca: id => formBanca(cl(+id), estratto.dati, estratto.nome, estratto.banca),
  banca: id => scegliFile('.csv,.txt,.xlsx,.xlsm,.xls', async f => { const c = cl(+id), r = await righeFile(f[0]); await apriBanca(c, r, f[0].name); }),
  iva15: k => { const [id, a, si] = k.split('|'); conferma(si ? 'Togliere la detrazione anticipata?' : 'Attivare la detrazione anticipata?', si ? `L’IVA degli acquisti del ${a} tornerà a contare solo per data di registrazione.` : `Le fatture del ${a} registrate entro il 15 del mese dopo (per i trimestrali, entro il 15 del secondo mese dopo il trimestre) saranno detratte nel periodo dell’operazione. Il numero e la data nel registro non cambiano. Non vale tra un anno e l’altro. Se hai già versato qualche periodo, controlla gli importi.`, si ? 'Togli' : 'Attiva', async () => { await api('POST', 'parametro', { cliente_id: +id, anno: a, chiave: 'iva_15', valore: si ? '' : '1' }); await ricarica(si ? 'Detrazione per data di registrazione' : 'Detrazione anticipata attiva'); }); },
  accontoIva: k => { const [id, a, p] = k.split('|'), ora = +daSegnare(+id, a, 'acconto_iva') || 0; modulo({ titolo: `Acconto IVA di dicembre ${a}`, intro: +p ? `Con il metodo storico, l’88% dell’ultimo versamento del ${a - 1}: ${euro(+p)}. Puoi versare meno con il metodo previsionale.` : 'Non risulta un versamento dell’anno prima su cui calcolare l’acconto. Se l’hai versato, scrivi l’importo.', valori: { v: ora || +p }, campi: [{ k: 'v', l: 'Acconto versato in euro', t: 'euro', zero: true, largo: true, aiuto: 'Si versa entro il 27 dicembre e si toglie dall’ultima liquidazione. Il pagamento si registra con “Registra F24”' }], async salva(q) { if (q.v < 0) throw Error('L’acconto non può essere negativo.'); await api('POST', 'parametro', { cliente_id: +id, anno: a, chiave: 'acconto_iva', valore: q.v ? String(q.v) : '' }); await ricarica('Salvato'); } }); },
  ivaVersata: k => { const [id, a, i, d] = k.split('|'); modulo({ titolo: 'Versamento IVA', intro: 'Lascia vuota la data per segnarla di nuovo come da versare.', valori: { data: d || oggi() }, campi: [{ k: 'data', l: 'Versata il', t: 'date' }], async salva(v) { await api('POST', 'parametro', { cliente_id: +id, anno: a, chiave: 'iva-' + i, valore: v.data }); await ricarica('Salvato'); } }); },
  oltreAnno: k => { const [id, a, cr, de] = k.split('|'); modulo({ titolo: `Importi oltre il ${+a + 1}`, intro: 'Indica quanto, tra crediti e debiti in bilancio, si paga o si incassa dopo la fine dell’anno prossimo. Per esempio le rate più lontane di un mutuo.', valori: { cr: +daSegnare(+id, a, 'oltre-crediti') || 0, de: +daSegnare(+id, a, 'oltre-debiti') || 0 }, campi: [{ k: 'cr', l: 'Crediti oltre l’anno', t: 'euro', zero: true, aiuto: `Totale crediti: ${euro(+cr)}` }, { k: 'de', l: 'Debiti oltre l’anno', t: 'euro', zero: true, aiuto: `Totale debiti: ${euro(+de)}` }], async salva(q) { if (q.cr < 0 || q.de < 0 || q.cr > Math.max(+cr, 0) || q.de > Math.max(+de, 0)) throw Error('L’importo non può superare il totale in bilancio.'); for (const [n, x] of [['crediti', q.cr], ['debiti', q.de]]) await api('POST', 'parametro', { cliente_id: +id, anno: a, chiave: 'oltre-' + n, valore: x ? String(x) : '' }); await ricarica('Salvato'); } }); }
});
