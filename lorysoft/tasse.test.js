const { test } = require('node:test'), a = require('node:assert/strict'), T = require('./web/tasse.js'), F = require('./web/fisco.js');
const R = (k, importo, scadenza, pagamento, regole) => T.ravvedimento({ k, importo, scadenza, pagamento, regole });
test('ravvedimento: esempi pubblicati', () => {
  // 3.600 euro di ritenute con 75 giorni di ritardo nel 2026: sanzione 50,00 e interessi 11,84.
  const r = R('dip', 360000, '2026-02-16', '2026-05-02'); a.deepEqual([r.giorni, r.sanzione, r.interessi, r.totale], [75, 5000, 1184, 366184]);
  // 10.000 euro dal 16/12/2026 al 20/01/2027: 15 giorni all'1,6% e 20 al 3,4%, in tutto 25,21.
  const q = R('ivam', 1000000, '2026-12-16', '2027-01-20'); a.deepEqual(q.int.map(x => [x.anno, x.giorni, x.tasso, x.importo]), [['2026', 15, 1.6, 658], ['2027', 20, 3.4, 1863]]); a.equal(q.interessi, 2521);
  a.deepEqual(R('irpef', 10000000, '2026-06-30', '2027-06-30').int.map(x => x.importo), [80658, 168603]);
});
test('interessi dal 31 dicembre', () => a.deepEqual(R('irpef2', 1000000, '2026-12-31', '2027-01-02').int.map(x => [x.anno, x.giorni]), [['2027', 2]]));
test('ravvedimento: fasce', () => {
  const s = (g, k = 'rit') => { const d = new Date(Date.UTC(2026, 2, 16 + g)).toISOString().slice(0, 10); return R(k, 1000000, '2026-03-16', d).sanzione; };
  a.deepEqual([1, 14, 15, 30, 31, 90, 91].map(g => s(g)), [833, 11667, 12500, 12500, 13889, 13889, 31250]);
  a.equal(R('rit', 1000000, '2026-03-16', '2027-11-02').sanzione, 31250); a.equal(R('rit', 1000000, '2026-03-16', '2027-11-03').sanzione, 35714); // 31/10/2027 è domenica, 1/11 è festa
  a.equal(R('ivam', 1000000, '2026-03-16', '2027-04-30').sanzione, 31250); a.equal(R('ivam', 1000000, '2026-03-16', '2027-05-03').sanzione, 35714);
  a.equal(R('imu', 1000000, '2026-06-16', '2027-06-16').sanzione, 31250); a.equal(R('imu', 1000000, '2026-06-16', '2027-06-17').sanzione, 35714);
  a.ok(R('rit', 1000, '2026-03-16', '2026-03-16').puntuale); a.ok(R('rit', 1000, '2026-03-16', '2026-03-01').puntuale); a.ok(R('rit', 1000, '2024-08-20', '2026-03-01').vecchio);
  a.equal(R('irpef', 1000000, '2026-06-30', '2026-07-30').luglio, 4000); a.equal(R('irpef', 1000000, '2026-06-30', '2026-07-31').luglio, 0); a.equal(R('irpef2', 1000000, '2026-11-30', '2026-12-10').luglio, 0);
  a.equal(R('rit', 1000000, '2026-03-16', '2026-04-20', { 2026: { sanzione_versamento: 30 } }).sanzione, 16667);
});
test('ravvedimento: righe F24', () => {
  const r = R('rit', 360000, '2026-02-16', '2026-05-02'), v = T.righeF24('rit', 360000, r, { rif: '01', anno: '2026' }); a.deepEqual(v.map(x => [x.cod, x.rif, x.importo]), [['1040', '01', 361184], ['8948', '01', 5000]]);
  const i = R('ivam', 360000, '2026-02-16', '2026-05-02'), w = T.righeF24('ivam', 360000, i, { anno: '2026', cod: '6001' }); a.deepEqual(w.map(x => [x.cod, x.importo]), [['6001', 360000], ['1991', 1184], ['8904', 5000]]);
  for (const [k] of Object.entries(T.TRIBUTI)) { const q = R(k, 123457, '2025-06-16', '2026-01-10'), z = T.righeF24(k, 123457, q, { anno: '2025' }); a.equal(z.reduce((t, x) => t + x.importo, 0), q.totale, k); }
});
test('valori diversi per anno', () => { a.equal(F.regola('irpef_2', 2025), 35); a.equal(F.regola('irpef_2', 2026), 33); a.equal(F.regola('irpef_2', 2028, { 2027: { irpef_2: 30 } }), 30); a.equal(F.regola('tasso_legale', 2026), 1.6); a.equal(F.regola('tasso_legale', 2030), 3.4); });
test('IRPEF', () => {
  a.equal(T.irpef(2800000, 2026), 644000); a.equal(T.irpef(4500000, 2026), 1205000); a.equal(T.irpef(5000000, 2026), 1370000); a.equal(T.irpef(6000000, 2026), 1800000); a.equal(T.irpef(0, 2026), 0);
  a.equal(T.irpef(5500000, 2027, { 2027: { irpef_s2: 55000 } }), 1535000);
  a.deepEqual([5000, 5500, 28000, 39000, 50000, 60000].map(x => T.detrazione(x * 100)), [126500, 126500, 50000, 25000, 0, 0]); a.equal(T.detrazione(1500000), 99200);
});
test('contributi', () => {
  a.equal(T.contributi('art', 0, 2026).totale, 452136); a.equal(T.contributi('com', 0, 2026).totale, 461164);
  a.equal(T.contributi('gs', 4000000, 2026).totale, 1042800); a.equal(T.contributi('gs', 20000000, 2026).totale, Math.round(12229500 * .2607));
  a.equal(T.contributi('enpam', 6005928, 2026).totale, 975000); a.equal(T.contributi('enpam', 900000, 2026).totale, 0); a.equal(T.contributi('enpam', 17005928, 2026).totale, 2935000);
  a.equal(T.contributi('art', 6622400, 2026).saldo, Math.round((5622400 - 1880800) * .24 + 1000000 * .25)); a.equal(T.contributi('altra', 1, 2026, {}, { mano: 777 }).totale, 777);
});
test('acconti', () => { a.deepEqual(T.acconti(5165, true), { prima: 0, seconda: 0 }); a.deepEqual(T.acconti(20600, true), { prima: 0, seconda: 20600 }); a.deepEqual(T.acconti(100001, true), { prima: 50001, seconda: 50000 }); a.deepEqual(T.acconti(25750, false), { prima: 0, seconda: 25750 }); a.deepEqual(T.acconti(100000, false), { prima: 40000, seconda: 60000 }); });
test('stima di un dentista', () => {
  const s = T.stima({ tipo: 'persona', anno: 2026, reddito: 6005928, cassa: 'enpam', versati: 1005928, regionale: 1.23, comunale: .8, acconti: 1000000 });
  a.equal(s.contributi.totale, 975000); a.equal(s.imposte[0].dovuta, 1370000); a.equal(s.imposte[1].dovuta, 61500 + 40000); a.equal(s.manca, 370000 + 101500 + 975000);
  a.deepEqual(s.scad.map(x => [x.data, x.i]), [['2027-06-30', 370000], ['2027-06-30', 685000], ['2027-06-30', 101500], ['2027-06-30', 12000], ['2027-10-31', 975000], ['2027-11-30', 685000]]);
});
test('stima di forfettari e società', () => {
  const f = T.stima({ tipo: 'forfettario', anno: 2026, incassi: 5000000, coefficiente: 78, versati: 900000, cassa: 'gs' }); a.equal(f.imposte[0].dovuta, 450000); a.equal(f.contributi.totale, 1016730);
  a.equal(T.stima({ tipo: 'forfettario', anno: 2026, incassi: 5000000, nuovo: true, versati: 0 }).imposte[0].dovuta, 195000);
  const c = T.stima({ tipo: 'societa_capitali', anno: 2026, reddito: 10000000, riprese: 100000, interessi: 50000 }); a.equal(c.imposte[0].dovuta, 2424000); a.equal(c.imposte[1].dovuta, Math.round((10150000 - 800000) * .039));
  a.equal(T.stima({ tipo: 'societa_capitali', anno: 2026, reddito: -500000 }).dovuto, 0); a.equal(T.stima({ tipo: 'societa_persone', anno: 2026, reddito: 5000000 }).imposte.length, 1);
});
test('stima: la somma delle scadenze torna sempre', () => {
  let s = 7; const r = n => (s = (s * 48271) % 2147483647) % n;
  for (let i = 0; i < 5000; i++) {
    const d = { tipo: ['persona', 'forfettario', 'societa_persone', 'societa_capitali'][r(4)], anno: 2025 + r(3), reddito: r(30000000) - 3000000, incassi: r(10000000), cassa: Object.keys(T.CASSE)[r(8)], mano: r(500000), versati: r(2000000), acconti: r(1000000), ritenute: r(500000), regionale: 1.23, comunale: r(90) / 100, meta: !r(2), altri: r(2000000), oneri: r(300000), rid35: !r(3), perdite: !r(2) }, x = T.stima(d);
    for (const q of x.imposte) { a.ok(Number.isInteger(q.dovuta) && q.dovuta >= 0); if (q.k !== 'add') a.ok(q.prima + q.seconda === 0 || q.prima + q.seconda === q.dovuta - q.subite); }
    const saldi = x.scad.filter(y => /saldo|Quota B/.test(y.t)).reduce((t, y) => t + y.i, 0); a.equal(saldi, x.manca, JSON.stringify(d)); a.equal(x.dovuto - x.versato, x.manca + x.contributi.fissi, JSON.stringify(d));
  }
});
test('proiezione', () => { a.equal(T.proietta(100, 2025, '2026-03-01'), 100); a.equal(T.proietta(10000, 2026, '2026-12-31'), 10000); a.equal(T.proietta(9000, 2026, '2026-03-31'), 36500); });
test('riferimenti F24', () => { const r = (k, d) => Object.values(T.riferimenti(k, d)).join(' '); a.deepEqual([r('rit', '2027-01-18'), r('ivam', '2026-08-20'), r('ivam', '2027-01-18'), r('ivat', '2026-08-20'), r('ivat', '2026-11-16'), r('irpef', '2026-06-30'), r('irpef1', '2026-06-30'), r('irpef2', '2026-11-30'), r('ivas', '2026-03-16')], ['1040 0012 2026', '6007  2026', '6012  2026', '6032  2026', '6033  2026', '4001 0101 2025', '4033 0101 2026', '4034  2026', '6099 0101 2025']); });
