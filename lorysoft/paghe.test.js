const { test } = require('node:test'), a = require('node:assert/strict');
const P = require('./web/paghe.js'), C = require('./web/calcoli.js'), Pd = require('./web/partita.js'), T = require('./web/tasse.js');
const giu = { k: '2026-06', lordo: 200000, ctd: 18380, irpef: 25000, netto: null, cta: 58000, tfr: 13800 };
const mov = (id, data, importo, conto = '', categoria = 'personale') => ({ id, data, importo, iva: 0, conto, categoria, verso: 'uscita', fattura_id: null, metodo: 'Bonifico', descrizione: 'x', banca: 0 });
const somma = v => v.reduce((t, x) => t + x[1], 0);

test('netto, costo e scritture del mese', () => {
  const x = P.calcola(giu); a.equal(x.netto, 156620); a.equal(x.costo, 271800); a.equal(x.contributi, 76380); a.equal(P.errore(giu), '');
  const s = P.scritture(giu); a.equal(s.length, 3); for (const [, r] of s) a.equal(somma(r), 0);
  const tot = {}; for (const [, r] of s) for (const [k, n] of r) tot[k] = (tot[k] || 0) + n;
  a.deepEqual([tot.personale, tot['c.sociali'], tot['c.tfr'], tot['p.dipendenti'], tot['p.inps'], tot['p.erario_rit'], tot['p.tfr']], [200000, 58000, 13800, -156620, -76380, -25000, -13800]);
});
test('casi meno comuni: bonus, rimborsi, trattenute, fondo pensione, liquidazione, arrotondamento', () => {
  const r = { ...giu, bonus: 10000, rimb: 3000, tratt: 15000, fondo: 13800, liq: 500000, netto: 654700 }; a.equal(P.atteso(r), 654620); a.equal(P.calcola(r).arr, 80); a.equal(P.errore(r), '');
  for (const [, x] of P.scritture(r)) a.equal(somma(x), 0); const d = P.debiti(r); a.deepEqual(d.map(x => [x.t, x.n, x.segno]), [['netto', 654700, 1], ['inps', 76380, 1], ['irpef', 25000, 1], ['bonus', 10000, -1], ['altri', 28800, 1]]);
});
test('errori spiegati', () => {
  a.match(P.errore({ ...giu, netto: 150000 }), /non torna: dagli altri importi risulta 1\.566,20.*66,20.*in più/); a.match(P.errore({ ...giu, netto: 160000 }), /in meno/); a.match(P.errore({ ...giu, lordo: 0 }), /lorde/); a.match(P.errore({ ...giu, irpef: 300000 }), /superano/); a.match(P.errore({ ...giu, fondo: 13900 }), /fondo/); a.match(P.errore({ ...giu, cta: -1 }), /meno/);
  a.equal(P.errore({ ...giu, netto: 156700 }), '');
});
test('scadenze: contributi sul mese lavorato, ritenute sul mese del pagamento', () => {
  const e = r => Object.fromEntries(P.debiti(r).map(d => [d.t, d.entro])); a.deepEqual(e(giu), { netto: undefined, inps: '2026-07-16', irpef: '2026-07-16' });
  a.deepEqual(e({ ...giu, dopo: true }), { netto: undefined, inps: '2026-07-16', irpef: '2026-08-20' }); a.equal(e({ ...giu, k: '2026-12' }).inps, '2027-01-18'); a.equal(P.seguente('2026-12'), '2027-01'); a.equal(P.fineMese('2028-02'), '2028-02-29');
});
test('abbinamento dei pagamenti', () => {
  const lug = { ...giu, k: '2026-07' }, m = [mov(1, '2026-06-30', 100000), mov(2, '2026-07-05', 56620, 'p.dipendenti'), mov(3, '2026-07-16', 76380, 'p.inps'), mov(4, '2026-07-16', 25000, 'p.erario_rit')];
  const x = P.abbina([lug, giu], m), r = (k, t) => x.debiti.find(d => d.k === k && d.t === t).resta; a.equal(r('2026-06', 'netto'), 0); a.equal(r('2026-06', 'inps'), 0); a.equal(r('2026-06', 'irpef'), 0); a.equal(r('2026-07', 'netto'), 156620); a.equal(r('2026-07', 'inps'), 76380);
  // L'F24 di luglio riguarda giugno: se giugno non è inserito non chiude i debiti di luglio.
  const y = P.abbina([lug], m); a.equal(y.quote.get(3).avanza, 76380); a.equal(y.debiti.find(d => d.t === 'inps').resta, 76380); a.equal(y.quote.get(1).avanza, 100000);
  // I crediti in compensazione chiudono solo i bonus.
  const z = P.abbina([{ ...giu, bonus: 5000 }], [mov(1, '2026-07-16', 25000, 'p.erario_rit'), mov(2, '2026-07-16', -6000, 'p.erario_rit')]); a.equal(z.quote.get(1).avanza, 0); a.equal(z.quote.get(2).avanza, -1000); a.equal(z.debiti.find(d => d.t === 'bonus').resta, 0);
});
test('costo dell’anno: professionisti per cassa più TFR, imprese per competenza', () => {
  const dic = { ...giu, k: '2026-12' }, m = [mov(1, '2026-12-28', 156620), mov(2, '2027-01-18', 76380, 'p.inps'), mov(3, '2027-01-18', 25000, 'p.erario_rit'), mov(4, '2026-05-10', 40000), mov(5, '2026-05-10', 7000, '', 'affitto')], c = (a, p, r = [dic]) => P.costo(a, r, m, p);
  a.deepEqual(c('2026', true), { tfr: 13800, speso: 156620 + 40000 + 13800, correzione: 13800 }); a.deepEqual(c('2027', true), { tfr: 0, speso: 101380, correzione: 0 });
  a.deepEqual(c('2026', false), { tfr: 13800, speso: 271800 + 40000, correzione: 271800 - 156620 }); a.deepEqual(c('2027', false), { tfr: 0, speso: 0, correzione: -101380 });
  // Il TFR pagato a chi va via era già stato dedotto; quello del fondo pensione per il professionista conta quando si paga.
  a.equal(c('2026', true, [{ ...dic, liq: 9000 }]).speso, 156620 + 40000 + 13800 - 9000); a.equal(c('2026', true, [{ ...dic, fondo: 13800 }]).speso, 196620); a.equal(P.costo('2026', [dic], [mov(1, '2026-12-01', 5000, 'p.tfr'), mov(2, '2026-02-16', 3000, 'c.sociali')], false).speso, 274800);
});
test('riepilogo e giornale usano i mesi inseriti', () => {
  const m = [mov(1, '2026-06-27', 156620), mov(2, '2026-07-16', 76380, 'p.inps'), mov(3, '2026-07-16', 25000, 'p.erario_rit'), mov(4, '2026-05-27', 90000)], ctx = prof => ({ prof, regole: {}, paghe: a => P.costo(a, [giu], m, prof) });
  const r = C.riepilogo('2026', [], m, [], ctx(true)); a.equal(r.voci.personale.deducibile, 348000 + 13800); a.equal(r.risultato, -361800); a.match(r.voci.personale.nota, /138,00/);
  const s = C.riepilogo('2026', [], m, [], ctx(false)); a.equal(s.voci.personale.deducibile, 271800 + 90000); a.equal(C.riepilogo('2026', [], m, [], { prof: true, regole: {} }).voci.personale.deducibile, 348000);
  // Una fattura con natura “personale” (per esempio lavoro interinale) resta un costo a parte.
  a.equal(C.riepilogo('2026', [], [...m, { ...mov(9, '2026-08-01', 12200), iva: 2200, fattura_id: 7 }], [], ctx(true)).voci.personale.speso, 348000 + 13800 + 10000);
  const d = { inizio: '2026', oggi: '2026-12-31', fatture: [], movimenti: m, sanitarie: [], cespiti: [], scritture: [], chiusure: {}, personali: 'x', paghe: [giu], liquidazioni: () => [] }, sal = Pd.saldi(Pd.giornale(d, '2026'), '2026');
  a.equal(sal['p.dipendenti'] || 0, 0); a.equal(sal['p.inps'] || 0, 0); a.equal(sal['p.erario_rit'] || 0, 0); a.equal(sal.personale, 290000); a.equal(sal['c.sociali'], 58000); a.equal(sal['p.tfr'], -13800);
});
