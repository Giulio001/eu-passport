// Prove con dati casuali: controlla le regole che devono valere sempre, qualunque sia il contenuto dell'archivio.
const { test } = require('node:test'), a = require('node:assert/strict'), fs = require('fs'), vm = require('vm');
const elem = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'open' ? false : elem(), set: () => true, apply: () => elem() });
let CTX;
function programma() {
  const x = CTX = vm.createContext({ console, Intl, Date, Math, JSON, CSS: { escape: s => s }, document: { querySelector: elem, addEventListener() {}, createElement: elem, activeElement: null, body: elem() }, addEventListener() {}, setTimeout() {}, setInterval() {}, scrollTo() {}, performance, URL, Blob, FormData });
  for (const f of ['base', 'fisco', 'calcoli', 'tasse', 'paghe', 'app', 'report', 'esporta', 'correggi', 'partita', 'doppia', 'banca', 'lavoro', 'aiuto', 'protocolli', 'banche', 'nomi', 'filtri', 'imposte', 'mese', 'stipendi', 'copia', 'calendario', 'ricorrenti', 'prospetti']) vm.runInContext(fs.readFileSync(`${__dirname}/web/${f}.js`, 'utf8'), x, { filename: f });
  vm.runInContext(`globalThis.G = { S, pagine, datiReport, periodoRep, PERIODI, totRep: tot, mostraRep: v => { Object.assign(vista, v); const h = pagine.report(); return [h, dettagliRep]; }, pagheDi, abbinaPaghe, f24Paghe, costoPaghe, propostaF24, P, F, C, conti, calcolaStima, vociMese, vociAnno, inRitardo, improntaMese, Tasse, giornaleDi, nuoviNumeri, esameNumeri, lipe, fogli, contiDi, bancaPredef, movGiro, contestoBanca, Banca, accetta: k => { vista.id = k; }, anticipabile, mese, residuo, dovuto, calcolaLiquidazione, dividiPagamento, associate, conti, partiteDi: partite, schedaDi(c, k) { vista.pk = k; const h = conti.partite(c, '2025'); vista.pk = ''; return h; }, buchi, controlli, trova, async metti(d) { D = d; api = async () => d; await carica(); } }`, x); return x.G;
}

// Generatore ripetibile: lo stesso seme dà sempre gli stessi dati.
const caso = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
function archivio(seme, G) {
  const r = caso(seme), tra = (x, y) => Math.floor(x + r() * (y - x + 1)), uno = v => v[tra(0, v.length - 1)], due = n => String(n).padStart(2, '0'), giorno = a => `${a}-${due(tra(1, 12))}-${due(tra(1, 28))}`;
  const nature = Object.keys(G.F.NATURE), codici = Object.keys(G.F.IVA), c = { id: 1, nome: 'X', tipo: uno(['ditta', 'societa_capitali']), regime: uno(['ordinaria', 'semplificata', 'forfettario']), attivita: uno(['impresa', 'professionista']), dentista: uno([0, 1]), periodo_iva: uno(['', 'mensile', 'trimestrale']), piva: '1', cf: '' };
  const d = { impostazioni: { regole: '{}', conti: '{}', piano: '{}', nomi: '{}', categorie_entrata: 'Vendite' }, clienti: [c], fatture: [], righe: [], aliquote: [], movimenti: [], sanitarie: [], cespiti: [], scritture: [], chiusure: [], banche: [], parametri: [], mappature: [], scadenze: [], pratiche: [], checklist: [], parcelle: [], proroghe: [], allegati: [], documenti: [] };
  for (let i = 1; i <= 40; i++) {
    const verso = uno(['ricevuta', 'ricevuta', 'emessa']), tipo = verso === 'emessa' ? uno(['TD01', 'TD04', 'TD24']) : uno(['TD01', 'TD01', 'TD04', 'TD06', 'TD16', 'TD17', 'TD18', 'TD19']), segno = tipo === 'TD04' ? -1 : 1, g = {};
    for (let k = 0, n = tra(1, 4); k < n; k++) { const q = uno([22, 10, 4, 0]), imp = segno * tra(1, 200000), nat = r() < .85 ? uno(nature) : ''; d.righe.push({ id: d.righe.length + 1, fattura_id: i, numero: k + 1, descrizione: 'x' + k, importo: imp, aliquota: q, natura_iva: q ? '' : 'N4', natura: nat, codice_iva: nat && q ? uno(codici) : '' }); g[q] = (g[q] || 0) + imp; }
    let imp = 0, iva = 0; for (const [q, n] of Object.entries(g)) { const t = Math.round(n * q / 100); imp += n; iva += t; d.aliquote.push({ id: d.aliquote.length + 1, fattura_id: i, aliquota: +q, natura_iva: +q ? '' : 'N4', imponibile: n, imposta: t, esigibilita: verso === 'emessa' && r() < .2 ? 'S' : 'I' }); }
    const data = giorno(2025);
    d.fatture.push({ id: i, cliente_id: 1, verso, tipo, numero: String(i), controparte: 'Y' + tra(1, 5), piva: 'Z' + tra(1, 5), data, registrata: r() < .1 ? giorno(2026) : data, protocollo: i, totale: imp + iva, imponibile: imp, iva, ritenuta: verso === 'ricevuta' && tipo === 'TD06' ? Math.round(imp / 5) : 0, scadenza: '', modalita: '', annullata: r() < .05 ? 1 : 0, corretta: '' });
  }
  for (let i = 1; i <= 8; i++) d.sanitarie.push({ id: i, cliente_id: 1, numero: String(i), data: giorno(2025), esente: tra(0, 90000), imponibile: i % 2 ? 1000 : 0, iva: i % 2 ? 220 : 0, bollo: 200, incassata: r() < .7 ? giorno(2026) : '', metodo: uno(['Contanti', 'Bonifico']), paziente: '' });
  for (let i = 1; i <= 4; i++) d.cespiti.push({ id: i, cliente_id: 1, descrizione: 'b', natura: 'generica', data: giorno(tra(2023, 2025)), costo: tra(1, 900000), aliquota: uno([12.5, 20, 33.33]), primo_ridotto: tra(0, 1), dismesso: r() < .4 ? '2026-05-05' : '' });
  // Metà degli archivi ha due banche e un conto POS.
  if (seme % 2) { d.banche = [{ id: 1, cliente_id: 1, nome: 'A', tipo: 'banca', iban: '', principale: 1 }, { id: 2, cliente_id: 1, nome: 'B', tipo: 'banca', iban: '', principale: 0 }, { id: 3, cliente_id: 1, nome: 'POS', tipo: 'pos', iban: '', principale: 0 }]; d.sanitarie.forEach((s, i) => { s.banca = [0, 2, 3][i % 3]; }); }
  return { d, r, tra, giorno };
}
test('regole contabili su 300 archivi casuali', async () => {
  const G = programma();
  for (let seme = 1; seme <= 300; seme++) {
    const { d, r, tra, giorno } = archivio(seme, G), dove = 'seme ' + seme; await G.metti(d); const paga = [];
    for (const f of d.fatture) {
      if (f.annullata || !G.dovuto(f) || r() < .3) continue; // le fatture scelte sono saldate, in una o due volte
      const due = Math.abs(G.dovuto(f)) > 1 && r() < .4, tot = G.dovuto(f), primo = due ? Math.trunc(tot / 3) || tot : tot;
      for (const imp of primo === tot ? [tot] : [primo, tot - primo]) {
        const v = f.verso === 'emessa' ? [{ natura: 'Vendite', importo: imp, iva: 0 }] : G.dividiPagamento(f, G.associate(f), imp);
        a.equal(v.reduce((t, x) => t + x.importo, 0), imp, `${dove}: il pagamento della fattura ${f.id} non è diviso per intero`);
        const data = giorno(2026); for (const x of v) paga.push({ id: paga.length + 1, cliente_id: 1, fattura_id: f.id, verso: f.verso === 'emessa' ? 'entrata' : 'uscita', data, metodo: 'Bonifico', descrizione: 'p', categoria: x.natura, importo: x.importo, iva: x.iva, conto: '', deducibile: null });
      }
    }
    if (seme % 2) { paga.forEach((x, i) => { x.banca = [0, 2, 3][i % 3]; }); for (let i = 0; i < 6; i++) { const k = ['p.cassa', 'p.banca', 'p.b2', 'p.b3'], da = k[tra(0, 3)], x = k.filter(y => y !== da)[tra(0, 2)]; paga.push({ id: paga.length + 1, ...G.movGiro(d.clienti[0], da, x, giorno(2026), tra(1, 90000), 'giro') }); } }
    for (let i = 0; i < 5; i++) paga.push({ id: paga.length + 1, cliente_id: 1, fattura_id: null, verso: 'uscita', data: giorno(2025), metodo: 'Contanti', descrizione: 'l', categoria: 'imposte', importo: tra(1, 9999), iva: 0, conto: '', deducibile: null });
    for (let i = 0; i < 5; i++) paga.push({ id: paga.length + 1, cliente_id: 1, fattura_id: null, verso: 'entrata', data: giorno(2025), metodo: 'Contanti', descrizione: 'corrispettivo', categoria: 'Vendite', importo: 1220, iva: 220, conto: '', deducibile: null });
    d.movimenti = paga; await G.metti({ ...d }); const c = d.clienti[0], g = G.giornaleDi(c), s = G.P.saldi(g, '2026'), vive = d.fatture.filter(f => !f.annullata), somma = (v, k) => v.reduce((t, x) => t + k(x), 0);
    for (const x of g) { a.equal(somma(x.righe, y => y[1]), 0, `${dove}: ${x.descr} non quadra`); for (const y of x.righe) a.ok(Number.isSafeInteger(y[1]), `${dove}: importo non intero in ${x.descr}`); }
    for (const y of ['2025', '2026']) { const b = G.P.bilancio(g, y, {}); a.equal(b.attivo, b.passivo, `${dove}: bilancio ${y}`); a.equal(b.valore - b.costi + b.finanza + b.rettifiche - b.imposte, b.risultato, `${dove}: conto economico ${y}`); }
    a.equal(0 - (s['p.fornitori'] || 0), somma(vive.filter(f => f.verso === 'ricevuta'), G.residuo), `${dove}: debiti fornitori`);
    a.equal(s['p.clienti'] || 0, somma(vive.filter(f => f.verso === 'emessa'), G.residuo), `${dove}: crediti clienti`);
    a.equal(0 - (s['p.erario_rit'] || 0), somma(vive.filter(f => f.ritenuta && !G.residuo(f)), f => f.ritenuta), `${dove}: ritenute da versare`);
    a.equal(s['p.pazienti'] || 0, somma(d.sanitarie.filter(x => !x.incassata), x => x.esente + x.imponibile + x.iva + x.bollo), `${dove}: crediti pazienti`);
    if (c.periodo_iva && c.regime !== 'forfettario') { const z = G.P.saldi(g, '2025'); a.equal(z['p.iva_debito'] || 0, 0, `${dove}: IVA a debito dopo le liquidazioni`); a.equal(z['p.iva_credito'] || 0, 0, `${dove}: IVA a credito dopo le liquidazioni`); }
    G.controlli(c, '2025'); G.trova('y1');
    if (c.periodo_iva && c.regime !== 'forfettario') for (const p of G.lipe(c, '2025')) { a.equal(p.VP4 - p.VP5, p.VP6d - p.VP6c, dove); a.equal(p.VP6d - p.VP6c - p.VP8 - p.VP9 + p.VP12 - p.VP13, p.VP14d - p.VP14c, `${dove}: LIPE`); }
    for (const y of ['2025', '2026']) for (const k of Object.keys(G.conti)) if (k !== 'pazienti' || c.dentista) { const h = G.conti[k](c, y); a.ok(!/NaN|undefined|\[object/.test(h), `${dove}: scheda ${k} ${y} ${(h.match(/.{60}(NaN|undefined|\[object).{40}/) || [''])[0]}`); }
  }
});
test('numeri mancanti nelle fatture', () => {
  const b = (v, y = '2026') => [...programma().buchi(v, y)];
  a.deepEqual(b(['1/A', '2/A', '4/A', '1/B']), ['3/A']); a.deepEqual(b(['1/2026', '2/2026', '5/2026']), ['3/', '4/']); a.deepEqual(b(['2026-1', '2026-3', '2026-2']), []); a.deepEqual(b(['1/26', '2/26', '4/26']), ['3/']); a.deepEqual(b(['10', '900', '5000']), []); a.deepEqual(b(['abc', '']), []);
});
test('controlli e ricerca', async () => {
  const G = programma(), { d } = archivio(1, G), f = (id, x) => ({ ...d.fatture[0], id, tipo: 'TD01', verso: 'ricevuta', numero: String(id), controparte: 'Dental', controparte_codice: '1', data: '2026-02-01', registrata: '2026-02-02', totale: 600000, imponibile: 600000, iva: 0, ritenuta: 0, annullata: 0, ...x }), m = (id, x) => ({ id, cliente_id: 1, fattura_id: null, data: '2026-03-01', verso: 'uscita', descrizione: 'Affitto', categoria: 'affitto', metodo: 'Bonifico', importo: 1000, iva: 0, conto: '', deducibile: null, ...x });
  Object.assign(d, { sanitarie: [], cespiti: [], righe: [], aliquote: [], fatture: [f(1, {}), f(2, { numero: '1' }), f(3, { annullata: 1 }), f(4, { registrata: '2026-01-02' })], movimenti: [m(1), m(2), m(3, { fattura_id: 1, metodo: 'Contanti', importo: 250000 }), m(4, { fattura_id: 1, metodo: 'Contanti', importo: 250000 }), m(5, { fattura_id: 2, importo: 700000 }), m(6, { fattura_id: 3 })] }); await G.metti(d);
  const t = G.controlli(d.clienti[0], '2026').map(x => x[0]).join('\n'); for (const r of [/Contanti da 5.000,00.€/, /Movimenti forse registrati due volte: Affitto/, /Fatture forse registrate due volte: 1 Dental/, /più del dovuto: fattura 1/, /fatture annullate: 3/, /prima della loro data: 4/]) a.match(t, r);
  a.equal(G.controlli(d.clienti[0], '2025').length, 0); a.equal(G.trova('dental').length, 4); a.equal(G.trova('10,00').filter(x => x[0] === 'Movimento').length, 3); a.equal(G.trova('d').length, 0);
});
test('nomi con virgolette e codice HTML non rompono le schermate', async () => {
  const G = programma(), { d } = archivio(3, G), cattivo = `D'Amico & "Figli" <img src=x onerror=alert(1)> \\`, piena = x => { for (const k of Object.keys(x)) if (typeof x[k] === 'string' && /^(nome|controparte|controparte_codice|numero|descrizione|paziente|titolo|cf|piva)$/.test(k)) x[k] = cattivo + x[k]; };
  for (const t of ['clienti', 'fatture', 'righe', 'sanitarie', 'cespiti']) d[t].forEach(piena); d.movimenti = [{ id: 1, cliente_id: 1, fattura_id: null, data: '2025-03-01', verso: 'uscita', descrizione: cattivo, categoria: cattivo, metodo: cattivo, importo: 1000, iva: 0, conto: cattivo, deducibile: null }];
  await G.metti(d); const c = d.clienti[0], prova = (h, k) => { a.ok(!/<img/i.test(h), k); for (const t of h.match(/<[a-z][^<>]*>/gi) || []) a.ok(/^<[a-z][a-z0-9]*(\s+[a-z-]+(="[^"]*")?)*\s*\/?>$/i.test(t), `${k}: ${t}`); };
  for (const k of Object.keys(G.conti)) prova(G.conti[k](c, '2025'), k); const v = G.partiteDi(c); for (const x of v) prova(G.schedaDi(c, x.k), 'scheda');
});
test('IVA: detrazione anticipata, importi piccoli e limiti del forfettario', async () => {
  const G = programma(), { d } = archivio(1, G), f = (id, data, registrata, iva) => ({ ...d.fatture[0], id, tipo: 'TD01', verso: 'ricevuta', numero: String(id), controparte: 'F', controparte_codice: '1', regime_fornitore: 'RF01', data, registrata, totale: iva * 5.5454, imponibile: iva * 4.5454, iva, ritenuta: 0, annullata: 0 }), fa = [f(1, '2026-01-20', '2026-02-10', 2200), f(2, '2026-01-20', '2026-02-16', 2200), f(3, '2025-12-20', '2026-01-10', 2200)];
  Object.assign(d.clienti[0], { tipo: 'societa_capitali', regime: 'ordinaria', dentista: 0, periodo_iva: 'mensile' });
  const em = { ...f(4, '2026-01-05', '2026-01-05', 9000), verso: 'emessa' };
  Object.assign(d, { sanitarie: [], cespiti: [], movimenti: [], parametri: [], mappature: [], fatture: [...fa, em], aliquote: [...fa, em].map((x, i) => ({ id: i + 1, fattura_id: x.id, aliquota: 22, natura_iva: '', imponibile: x.imponibile, imposta: x.iva, esigibilita: '' })), righe: fa.map(x => ({ id: x.id, fattura_id: x.id, descrizione: 'x', chiave: 'x', importo: 10000, aliquota: 22, natura_iva: '', natura: 'pulizie', codice_iva: '' })) });
  await G.metti(d); const c = d.clienti[0]; let L = G.calcolaLiquidazione(c, '2026'); a.deepEqual([L.v[0].credito, L.v[1].credito], [2200, 4400]); a.match(L.avvisi.join('\n'), /Detrazione anticipata[^]*scelta prudente/); a.match(L.avvisi.join('\n'), /gennaio: 68,00.€.*16 dicembre/i);
  d.parametri = [{ cliente_id: 1, anno: '2026', chiave: 'iva_15', valore: '1' }]; await G.metti(d); L = G.calcolaLiquidazione(c, '2026'); a.deepEqual([L.v[0].credito, L.v[1].credito], [4400, 2200]);
  for (const [x, y, si] of [['2026-01-20', '2026-02-10', false], ['2026-01-20', '2026-04-20', true], ['2026-03-30', '2026-05-15', true], ['2026-03-30', '2026-05-16', false], ['2026-08-01', '2026-11-15', true], ['2026-11-01', '2027-01-10', false], ['2026-01-20', '2026-07-01', false]]) a.equal(G.anticipabile({ periodo_iva: 'trimestrale' }, f(9, x, y, 1)), si, x + ' ' + y); a.equal(G.anticipabile({ periodo_iva: 'mensile' }, fa[2]), false);
  c.regime = 'forfettario'; const inc = async n => { d.movimenti = [{ id: 1, cliente_id: 1, fattura_id: null, data: '2026-03-01', verso: 'entrata', descrizione: 'x', categoria: 'Vendite', metodo: 'Bonifico', importo: n, iva: 0, conto: '', deducibile: null }]; await G.metti(d); return G.controlli(c, '2026').map(x => x[0]).filter(x => /^Forf/.test(x)).join(); };
  a.equal(await inc(5000000), ''); a.match(await inc(8000000), /vicini/); a.match(await inc(9000000), /anno dopo/); a.match(await inc(10000001), /cessa già/);
  a.deepEqual([G.mese('2026-01-31', 1), G.mese('2026-01-31', 2), G.mese('2026-02-28', 1), G.mese('2026-01-15', 12), G.mese('2026-01-30', 1)], ['2026-02-28', '2026-03-31', '2026-03-31', '2027-01-15', '2026-02-28']);
});
test('una nota di credito annulla la fattura al centesimo', async () => {
  const G = programma(), { d } = archivio(1, G); Object.assign(d.clienti[0], { tipo: 'societa_capitali', regime: 'ordinaria', dentista: 0, periodo_iva: 'mensile' });
  for (const natura of ['auto', 'telefono', 'pulizie', 'vitto']) for (let n = 1; n < 400; n += 7) {
    const iva = Math.round(n * .22), f = (id, tipo, s) => ({ ...d.fatture[0], id, tipo, verso: 'ricevuta', regime_fornitore: 'RF01', data: '2026-02-01', registrata: '2026-02-01', totale: s * (n + iva), imponibile: s * n, iva: s * iva, ritenuta: 0, annullata: 0 }), v = [f(1, 'TD01', 1), f(2, 'TD04', -1)];
    Object.assign(d, { sanitarie: [], cespiti: [], movimenti: [], parametri: [], mappature: [], fatture: v, aliquote: v.map(x => ({ id: x.id, fattura_id: x.id, aliquota: 22, natura_iva: '', imponibile: x.imponibile, imposta: x.iva, esigibilita: '' })), righe: v.map(x => ({ id: x.id, fattura_id: x.id, descrizione: 'x', chiave: 'x', importo: x.imponibile, aliquota: 22, natura_iva: '', natura, codice_iva: '' })) });
    await G.metti(d); a.equal(G.calcolaLiquidazione(d.clienti[0], '2026').v[1].credito + 0, 0, `${natura} ${n}`);
  }
});
test('protocolli: scambio, inserimento e controllo', () => {
  const G = programma(), s = v => v.map((p, i) => ({ id: i + 1, protocollo: p })), n = (v, id, p, come) => [...G.nuoviNumeri(s(v), id, p, come).values()];
  a.deepEqual(n([1, 2, 3], 1, 3, 'scambia'), [3, 2, 1]); a.deepEqual(n([1, 2, 3, 4], 4, 2, 'sposta'), [1, 3, 4, 2]); a.deepEqual(n([1, 2, 3, 4], 1, 3, 'sposta'), [3, 1, 2, 4]);
  a.deepEqual(n([1, 2, null], 3, 1, 'sposta'), [2, 3, 1]); a.deepEqual(n([1, 2, 5, null], 4, 2, 'sposta'), [1, 3, 5, 2]); a.deepEqual(n([1, null], 2, 1, 'scambia'), [0, 1]); a.deepEqual(n([1, 2], 1, 9, 'sposta'), [9, 2]); a.deepEqual(n([1, 2], 1, 0), [0, 2]);
  const r = caso(7); for (let k = 0; k < 3000; k++) { const v = [1, 2, 3, 4, 5, 6, 7, 8].map(x => x * (1 + Math.floor(r() * 2))).filter((x, i, w) => w.indexOf(x) === i).map(x => r() < .2 ? null : x), id = 1 + Math.floor(r() * v.length), p = 1 + Math.floor(r() * 18), e = n(v, id, p, r() < .5 ? 'scambia' : 'sposta'), u = e.filter(Boolean); a.equal(e[id - 1], p); a.equal(new Set(u).size, u.length, JSON.stringify([v, id, p, e])); }
  const e = G.esameNumeri([{ p: 1, r: '2026-01-02' }, { p: 2, r: '2026-01-01' }, { p: 2, r: '2026-01-03' }, { p: 5, r: '2026-01-04' }, { p: 0, r: '2026-01-04' }]); a.deepEqual([[...e.doppi], [...e.buchi], e.ordine, e.senza], [[2], [3, 4], 1, 1]);
});

test('più banche e POS: saldi, giroconti ed estratti conto', async () => {
  const G = programma(), { d } = archivio(5, G), m = (id, x) => ({ id, cliente_id: 1, fattura_id: null, data: '2026-03-01', verso: 'entrata', descrizione: 'v', categoria: 'Vendite', metodo: 'Bonifico', importo: 1000, iva: 0, conto: '', deducibile: null, banca: 0, ...x });
  Object.assign(d.clienti[0], { tipo: 'societa_capitali', regime: 'ordinaria', attivita: 'impresa', dentista: 0, periodo_iva: '' }); Object.assign(d, { fatture: [], righe: [], aliquote: [], sanitarie: [], cespiti: [], banche: [], movimenti: [m(1, {})] });
  await G.metti(d); const c = d.clienti[0], saldi = () => G.P.saldi(G.giornaleDi(c), '2026'), prima = JSON.stringify(G.giornaleDi(c));
  a.equal(G.contiDi(c).length, 1); a.equal(G.bancaPredef(c, 'Carta o POS', true), 0);
  d.banche = [{ id: 7, cliente_id: 1, nome: 'A', tipo: 'banca', iban: '', principale: 1 }, { id: 8, cliente_id: 1, nome: 'B', tipo: 'banca', iban: '', principale: 0 }, { id: 9, cliente_id: 1, nome: 'POS', tipo: 'pos', iban: '', principale: 0 }];
  await G.metti({ ...d }); a.equal(JSON.stringify(G.giornaleDi(c)), prima, 'creare i conti non cambia il passato');
  a.deepEqual([...G.contiDi(c)].map(x => x.k), ['p.banca', 'p.b8', 'p.b9']); a.deepEqual([G.bancaPredef(c, 'Carta o POS', true), G.bancaPredef(c, 'Carta o POS', false), G.bancaPredef(c, 'Bonifico', true)], [9, 0, 0]);
  const g = (id, da, x, n, data) => ({ id, ...G.movGiro(c, da, x, data, n, 'g') });
  await G.metti({ ...d, movimenti: [m(1, {}), m(2, { metodo: 'Carta o POS', banca: 9, importo: 5000 }), g(3, 'p.b9', 'p.b8', 4900, '2026-03-03'), m(4, { verso: 'uscita', categoria: 'banca', banca: 9, importo: 100 }), g(5, 'p.banca', 'p.b8', 300, '2026-03-05'), g(6, 'p.cassa', 'p.banca', 50, '2026-03-06'), g(7, 'p.b8', 'p.cassa', 80, '2026-03-07'), m(8, { metodo: 'Contanti', importo: 70 })] });
  const s = saldi(); a.deepEqual([s['p.banca'], s['p.b8'], s['p.b9'] || 0, s['p.cassa']], [750, 5120, 0, 100]);
  a.ok(G.giornaleDi(c).every(x => x.righe.reduce((t, y) => t + y[1], 0) === 0 && !x.sospeso)); a.equal(G.P.bilancio(G.giornaleDi(c), '2026', {}).risultato, 5970);
  const riga = (data, importo, descr) => ({ data, importo, descr }), dopo = v => [...v].map(x => x.scelta);
  // Lo stesso giroconto si riconosce da entrambi gli estratti conto, con il segno giusto.
  a.deepEqual(dopo(G.Banca.abbina([riga('2026-03-05', -300, 'GIROCONTO'), riga('2026-03-06', 50, 'VERSAMENTO')], G.contestoBanca(c, 'p.banca'))), ['no', 'no']);
  a.deepEqual(dopo(G.Banca.abbina([riga('2026-03-05', 300, 'GIROCONTO'), riga('2026-03-03', 4900, 'ACCREDITO POS'), riga('2026-03-07', -80, 'PRELIEVO')], G.contestoBanca(c, 'p.b8'))), ['no', 'no', 'no']);
  a.deepEqual(dopo(G.Banca.abbina([riga('2026-04-05', 700, 'INCASSO POS NEXI'), riga('2026-04-05', -90, 'GIROCONTO SU ALTRO CONTO')], G.contestoBanca(c, 'p.banca'))), [`n:${G.F.PERSONALI}|p.b9`, 'n:personali|p.b8']);
});

test('imposte e chiusura su 300 archivi casuali', async () => {
  const G = programma();
  for (let seme = 1; seme <= 300; seme++) {
    const { d } = archivio(seme, G), dove = 'seme ' + seme, c = d.clienti[0]; await G.metti(d); G.accetta(1);
    for (const anno of ['2024', '2025', '2026', '2027']) {
      const { x } = G.calcolaStima(c, anno), som = v => v.reduce((t, i) => t + i, 0); a.ok(Number.isInteger(x.dovuto) && Number.isInteger(x.manca), dove);
      a.equal(som(x.scad.filter(q => /saldo|Quota B/.test(q.t)).map(q => q.i)), x.manca, `${dove} ${anno}: il calendario non torna con il totale`);
      for (const h of [G.conti.imposte(c, anno), G.conti.chiusura(c, anno)]) a.ok(!/NaN|undefined|\[object|Infinity/.test(h), `${dove} ${anno}: testo non valido`);
      for (const v of [...G.vociAnno(c, anno), ...G.vociMese(c, anno, '03'), ...G.vociMese(c, anno, '12')]) a.equal(typeof v.ok, 'boolean', `${dove} ${v.k}`);
    }
    for (const v of G.inRitardo(c)) { const r = G.Tasse.ravvedimento({ k: v.k, importo: v.importo, scadenza: v.scadenza, pagamento: '2027-12-30' }); a.ok(v.importo > 0 && (r.vecchio || r.totale > v.importo), dove); }
  }
});

test('stipendi su 300 archivi casuali', async () => {
  const G = programma();
  for (let seme = 1; seme <= 300; seme++) {
    const { d, r, tra, giorno } = archivio(seme, G), dove = 'seme ' + seme, c = d.clienti[0], som = (v, f) => v.reduce((t, x) => t + f(x), 0); d.movimenti = d.movimenti.filter(m => m.categoria !== 'personale'); if (seme % 5) c.sostituto = 1;
    let lav = 0, tfr = 0, tfrFondo = 0, liq = 0, pagato = 0; const id = () => d.movimenti.length + 1, mov = (data, importo, conto) => { d.movimenti.push({ id: id(), cliente_id: 1, fattura_id: null, verso: 'uscita', data, metodo: 'Bonifico', descrizione: 'paga', categoria: 'personale', importo, iva: 0, conto, deducibile: null, banca: 0 }); if (data < '2027') pagato += importo; };
    for (let m = 1; m <= 12; m++) {
      if (r() < .25) continue; const lordo = tra(50000, 900000), t = tra(0, 50000), x = { lordo, ctd: Math.floor(lordo * .09), irpef: tra(0, Math.floor(lordo * .3)), cta: tra(0, 200000), tfr: t, dopo: r() < .3 };
      if (r() < .3) Object.assign(x, { bonus: tra(0, 10000), rimb: tra(0, 5000), tratt: tra(0, 20000), fondo: tra(0, t), liq: r() < .3 ? tra(0, 300000) : 0 }); x.netto = r() < .5 ? null : G.S.atteso({ ...x, k: '2026-01' }) + tra(-500, 500);
      const k = `2026-${String(m).padStart(2, '0')}`; a.equal(G.S.errore({ ...x, k }), '', dove); d.parametri.push({ id: m, cliente_id: 1, anno: '2026', chiave: 'paga-' + k.slice(5), valore: JSON.stringify(x) });
      const y = G.S.calcola({ ...x, k }); lav += y.lavoro; tfr += t; tfrFondo += t - y.fondo; liq += y.liq; for (const [, v] of G.S.scritture({ ...x, k })) a.equal(som(v, q => q[1]), 0, dove);
      if (r() < .7) for (const q of G.S.debiti({ ...x, k })) mov(q.entro || G.S.fineMese(k), q.segno * q.n, q.conto);
    }
    await G.metti(d); G.accetta(1); const mesi = G.pagheDi(c); if (!mesi.length) continue; const q = G.abbinaPaghe(c), g = G.giornaleDi(c), s = G.P.saldi(g, '2027');
    for (const x of q.quote.values()) a.equal(x.avanza, 0, dove + ': un pagamento esatto deve chiudere il suo debito');
    for (const x of g) a.equal(som(x.righe, v => v[1]), 0, dove);
    for (const k of ['p.dipendenti', 'p.inps', 'p.vari']) a.equal(0 - (s[k] || 0), som(q.debiti.filter(x => x.conto === k), x => x.resta), `${dove} ${k}`);
    a.equal(G.S.costo('2026', mesi, d.movimenti, false).speso, lav + tfr, dove); a.equal(G.S.costo('2026', mesi, d.movimenti, true).speso, pagato - liq + tfrFondo, dove);
    // Il costo in contabilità coincide con quello per competenza.
    const e = G.P.saldi(g.filter(x => x.data < '2027' && (x.paga || x.righe.some(q => /^p\.(dipendenti|inps|erario_rit|vari)$/.test(q[0])) && x.tipo === 'pagamento')), '2026'); a.equal((e.personale || 0) + (e['c.sociali'] || 0) + (e['c.tfr'] || 0), lav + tfr, dove);
    for (const h of [G.conti.paghe(c, '2026'), G.conti.riepilogo(c, '2026'), G.conti.chiusura(c, '2026'), G.conti.imposte(c, '2026')]) a.ok(!/NaN|undefined|\[object|Infinity/.test(h), dove + ': testo non valido');
    for (const f of G.fogli.paghe(c, '2026').slice(1)) a.equal(f.length, 14); G.propostaF24(c); G.inRitardo(c);
  }
});

test('report: periodi, elenchi e grafici danno gli stessi numeri', async () => {
  const G = programma(), num = s => Math.round(parseFloat(s.replace(/[^\d,-]/g, '').replace(',', '.')) * 100);
  for (let seme = 1; seme <= 40; seme++) {
    const { d } = archivio(seme, G), dove = 'seme ' + seme; Object.assign(d, { compensi: [] }); await G.metti(d); const c = d.clienti[0];
    const somme = k => { const x = G.datiReport(c, G.periodoRep('2025', k)); return [x.E, x.K, x.acquisti, x.vendite].map(G.totRep); }, anno = somme('');
    for (const parti of [['T1', 'T2', 'T3', 'T4'], ['S1', 'S2'], [...Array(12).keys()].map(i => String(i + 1).padStart(2, '0'))]) { const v = parti.map(somme); a.deepEqual(anno.map((_, i) => v.reduce((t, x) => t + x[i], 0)), anno, dove); }
    const x = G.datiReport(c, G.periodoRep('2025', '')); a.equal(G.totRep(x.E), x.r.pazienti + x.r.altre, dove + ' incassi come nel riepilogo');
    a.equal(G.totRep(x.debiti), d.fatture.filter(f => f.verso === 'ricevuta' && !f.annullata).reduce((t, f) => t + G.residuo(f), 0), dove + ' debiti senza fatture annullate');
    for (const rs of ['andamento', 'incassi', 'costi', 'aperti']) for (const rp of ['', 'T2', '07']) {
      const [h, det] = G.mostraRep({ chi: '1', anno: '2025', rp, rs }); a.doesNotMatch(h, /NaN|undefined|\[object|Infinity/, `${dove} ${rs} ${rp}`);
      for (const m of h.matchAll(/<div tabindex="0" role="button" data-az="repDett" data-id="(\d+)".*?<b>(.*?)<\/b>/g)) a.equal(G.totRep(det[m[1]].righe), num(m[2]), `${dove} ${rs} ${rp}`);
    }
  }
});
test('prospetti annuali: quadrano con registri, liquidazioni e riepilogo su 400 archivi', async () => {
  const G = programma(); vm.runInContext('globalThis.G.annualeIVA = annualeIVA; globalThis.G.righeIVA = righeIVA; globalThis.G.annualeRE = annualeRE; globalThis.G.righeRE = righeRE; globalThis.G.righeLM = righeLM; globalThis.G.calcolaLiquidazione = calcolaLiquidazione; globalThis.G.ctx = ctx', CTX); const C = G.C, vicino = (p, q, t, m) => a.ok(Math.abs(p - q) <= t, `${m}: ${p} e ${q}`);
  let pro = 0, trim = 0, lm = 0;
  for (let seme = 1; seme <= 400; seme++) {
    const { d, r, giorno } = archivio(seme, G), dove = 'seme ' + seme, c = d.clienti[0];
    for (const f of d.fatture) { if (f.verso === 'ricevuta' && r() < .2) f.regime_fornitore = 'RF19'; if (f.verso === 'emessa') for (const q of d.aliquote.filter(q => q.fattura_id === f.id && !q.aliquota)) q.natura_iva = ['N4', 'N3.1', 'N3.2', 'N2.1', 'N6.7', 'N1', 'N2.2', 'N7'][Math.floor(r() * 8)]; }
    d.movimenti = [1, 2, 3, 4, 5, 6].map(i => ({ id: i, cliente_id: 1, fattura_id: null, verso: i % 2 ? 'uscita' : 'entrata', data: giorno(2025), metodo: 'Bonifico', descrizione: 'm', categoria: i % 2 ? Object.keys(G.F.NATURE)[Math.floor(r() * 30)] : ['Vendite', 'Altre entrate', 'Rimborsi'][Math.floor(r() * 3)], importo: Math.floor(r() * 900000) + 100, iva: i === 2 ? 0 : 0, conto: '', deducibile: null }));
    await G.metti(d);
    for (const y of ['2025', '2026']) {
      const A = G.annualeIVA(c, y), k = A.k, L = A.L, righe = G.righeIVA(c, y, A), val = g => righe.find(z => z[1] === g); if (A.modo === 'prorata') pro++;
      // Imposte: le stesse delle liquidazioni. Imponibili: gli stessi della LIPE.
      const deb = C.somma(L.v, p => p.debito), cre = C.somma(L.v, p => p.credito); a.equal(k.vl1, deb, `${dove}: IVA a debito`); if (A.modo !== 'prorata') a.equal(k.vl2, cre, `${dove}: IVA detratta`);
      const lip = G.lipe(c, y, L); vicino(k.vf25, C.somma(lip, p => p.VP3), 1, `${dove}: acquisti`); vicino(k.ve50 + (k.ve40 || 0), C.somma(lip, p => p.VP2), 1, `${dove}: vendite`);
      vicino(k.vf29_1 || 0, k.vf25 - (k.vf29_2 || 0) - (k.vf29_3 || 0) - (k.vf29_4 || 0), 1, `${dove}: ripartizione`);
      // Il risultato dell'anno è quello dell'ultima liquidazione, se tutto è versato.
      if (c.periodo_iva && c.regime !== 'forfettario' && A.modo !== 'prorata') { const s = L.v.at(-1).saldo; if (c.periodo_iva === 'trimestrale') { trim++; a.equal(k.vl32, Math.max(s, 0), `${dove}: saldo annuale`); } else a.equal(k.vl32, 0, dove); }
      for (const z of righe) for (const n of [z[3], z[4]]) a.ok(n == null || typeof n === 'string' || Number.isInteger(n), `${dove}: ${z[1]} ${n}`);
      vicino(val('VL1')[4] * 100, k.vl1, 250, dove); a.equal(val('VE24')[4] + (val('VE25')?.[4] || 0), val('VE26')[4]); a.equal(val('VF25')[4] + (val('VF26')?.[4] || 0), val('VF27')[4]);
      const R = G.annualeRE(c, y), rie = C.riepilogo(y, d.sanitarie, d.movimenti, d.cespiti, G.ctx(c)); a.equal(R.k.RE21, rie.risultato, `${dove}: quadro RE`); const rr = G.righeRE(c, y, R), w = g => rr.find(z => z[0].split(' ')[0] === g)[2]; a.equal(w('RE6') - w('RE20'), w('RE21')); vicino(w('RE21') * 100, rie.risultato, 1200, dove);
      if (c.regime === 'forfettario') { lm++; const z = G.righeLM(c, y); a.equal(z[2][2] - z[4][2], z[5][2]); }
    }
  }
  a.ok(pro > 20 && trim > 50 && lm > 100, `${pro} ${trim} ${lm}`);
});
test('dichiarazione IVA: un caso calcolato a mano', async () => {
  const G = programma(); vm.runInContext('globalThis.G.annualeIVA = annualeIVA; globalThis.G.righeIVA = righeIVA', CTX);
  const { d } = archivio(1, G), c = d.clienti[0]; Object.assign(c, { tipo: 'ditta', regime: 'semplificata', attivita: 'professionista', dentista: 1, periodo_iva: 'trimestrale' });
  Object.assign(d, { fatture: [], righe: [], aliquote: [], movimenti: [], cespiti: [], banche: [], sanitarie: [{ id: 1, cliente_id: 1, numero: '1', data: '2025-02-10', esente: 9000000, imponibile: 1000000, iva: 220000, bollo: 0, incassata: '2025-02-10', metodo: 'Bonifico', paziente: '' }] });
  const fatt = (id, natura, imp, q, x = {}) => { d.fatture.push({ id, cliente_id: 1, verso: 'ricevuta', tipo: 'TD01', numero: 'n' + id, controparte: 'Z', controparte_codice: 'z' + id, regime_fornitore: 'RF01', data: '2025-03-01', registrata: '2025-03-02', protocollo: id, totale: imp + imp * q / 100, imponibile: imp, iva: imp * q / 100, ritenuta: 0, scadenza: '', modalita: '', annullata: 0, corretta: '', ...x }); d.righe.push({ id, fattura_id: id, numero: 1, descrizione: 'r', importo: imp, aliquota: q, natura_iva: q ? '' : 'N2.2', natura, codice_iva: '' }); d.aliquote.push({ id, fattura_id: id, aliquota: q, natura_iva: q ? '' : 'N2.2', imponibile: imp, imposta: imp * q / 100, esigibilita: 'I' }); };
  fatt(1, 'materiali', 2000000, 22); fatt(2, 'carburante', 100000, 22); fatt(3, 'collaboratori', 500000, 0, { regime_fornitore: 'RF19' }); fatt(4, 'software', 100000, 22, { tipo: 'TD28' });
  // I codici salvati associando le righe sono quelli proposti a un dentista: con il pro-rata non devono azzerare la detrazione.
  for (const r of d.righe) r.codice_iva = r.aliquota ? 'indetraibile' : 'forfettario';
  await G.metti(d); const v = G.righeIVA(c, '2025'), r = g => { const x = v.find(x => x[1] === g); return x && [x[3], x[4]]; };
  // Pro-rata 10%. Il carburante ha l'IVA detraibile solo al 40%: 400 € in VF13 e 600 € in VF21.
  a.deepEqual([r('VE23'), r('VE33'), r('VE50')], [[10000, 2200], [90000, null], [100000, null]]); a.deepEqual([r('VF13'), r('VF21'), r('VF19 c. 1'), r('VF25'), r('VF27')], [[21400, 4708], [600, null], [5000, null], [27000, 4708], [null, 4708]]);
  a.deepEqual([r('VF34 c. 9'), r('VF71'), r('VL1'), r('VJ19'), r('VF28 c. 5')], [[null, '10%'], [null, 471], [null, 2200], undefined, [1000, null]]);
  // Fattura in inversione contabile e sua integrazione: una sola operazione, anche nella LIPE. IVA a debito e a credito si compensano.
  Object.assign(c, { dentista: 0 }); d.sanitarie = []; d.fatture = []; d.righe = []; d.aliquote = []; fatt(5, 'pulizie', 100000, 0, { controparte_codice: 'imp' }); fatt(6, 'pulizie', 100000, 22, { controparte_codice: 'imp', tipo: 'TD16' });
  for (const r of d.righe) r.codice_iva = ''; d.righe[0].natura_iva = d.aliquote[0].natura_iva = 'N6.7';
  await G.metti(d); const w = G.righeIVA(c, '2025'), q = g => { const x = w.find(x => x[1] === g); return x && [x[3], x[4]]; }; a.deepEqual([q('VF25'), q('VJ6–VJ17'), q('VL1'), q('VL2')], [[1000, 220], [1000, 220], [null, 220], [null, 220]]); a.equal(C(G.lipe(c, '2025', G.calcolaLiquidazione(c, '2025'))), 100000);
  function C(v) { return v.reduce((t, x) => t + x.VP3, 0); }
});
test('calendario: settimane dal lunedì e mesi completi', () => {
  const G = programma(); vm.runInContext('globalThis.G.settimane = settimane', CTX);
  for (let y = 2024; y <= 2032; y++) for (let m = 1; m <= 12; m++) { const k = `${y}-${String(m).padStart(2, '0')}`, w = G.settimane(k), g = [...w].flatMap(x => [...x]); a.ok(w.every(x => x.length === 7)); a.equal(g.filter(Boolean).length, new Date(Date.UTC(y, m, 0)).getUTCDate()); g.forEach((d, i) => { if (d) a.equal((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7, i % 7); }); a.ok(w.every(x => x.some(Boolean))); }
});
test('spese ricorrenti: date, mesi segnati e anni chiusi', async () => {
  const G = programma(); vm.runInContext('globalThis.G.dateRic = dateRic; globalThis.G.daConfermare = daConfermare; globalThis.G.oggi = oggi', CTX); const { d } = archivio(2, G), c = d.clienti[0], y = +G.oggi().slice(0, 4), p = (anno, chiave, valore) => ({ cliente_id: 1, anno, chiave, valore });
  a.deepEqual([...G.dateRic({ dal: '2025-01-31', ogni: 1 }, '2025-05-30')], ['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-30']); a.deepEqual([...G.dateRic({ dal: '2024-02-29', ogni: 12 }, '2028-12-31')], ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  const def = { descrizione: 'Affitto', categoria: 'affitto', importo: 80000, ogni: 1, dal: `${y - 1}-01-05`, al: `${y - 1}-06-30`, metodo: 'Bonifico', banca: 0 }; Object.assign(d, { movimenti: [], parametri: [p('0000', 'ric-abc', JSON.stringify(def)), p(String(y - 1), 'ric-abc-02', `${y - 1}-02-05`), p(String(y - 1), 'ric-abc-03', 'saltata')] });
  await G.metti(d); a.deepEqual([...G.daConfermare(c)].map(x => x.d.slice(5)), ['01-05', '04-05', '05-05', '06-05']);
  d.movimenti = [{ id: 1, cliente_id: 1, fattura_id: null, verso: 'uscita', data: `${y - 1}-04-20`, descrizione: 'x', categoria: 'affitto', importo: 80000, iva: 0, metodo: '', conto: '', deducibile: null }]; await G.metti(d); a.deepEqual([...G.daConfermare(c)].map(x => !!x.gia), [false, true, false, false]);
  // Il segno porta il numero del movimento: se il movimento non c'è più, il mese torna da confermare. Un dato rovinato non blocca niente.
  d.parametri.push(p(String(y - 1), 'ric-abc-05', `${y - 1}-05-05|1`), p(String(y - 1), 'ric-abc-06', `${y - 1}-06-05|99`), p('0000', 'ric-rotta', '{x')); await G.metti(d); a.deepEqual([...G.daConfermare(c)].map(x => x.d.slice(5)), ['01-05', '04-05', '06-05']);
  d.chiusure = [{ cliente_id: 1, anno: String(y - 1), giornale: '[]' }]; await G.metti(d); a.equal(G.daConfermare(c).length, 0);
});
