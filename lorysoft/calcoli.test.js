const { test } = require('node:test'), a = require('node:assert/strict'), C = require('./web/calcoli.js');
const imp = { studio_regime: 'ordinario', cassa: '4', iva: '22', ritenuta: '20', bollo_importo: '2', bollo_soglia: '77,47' };
test('importi', () => { for (const [s, v] of [['1.250,00', 125000], ['1250.5', 125050], ['1.250', 125000], ['0,1', 10], ['-3', -300], ['', null], ['1.234.567,89', 123456789]]) a.equal(C.euroInCent(s), v, s); for (const s of ['abc', '1,234', '1.25.00', '1e5']) a.ok(Number.isNaN(C.euroInCent(s)), s); });
test('parcella', () => { const p = C.parcella(100000, true, imp); a.deepEqual(p, { onorario: 100000, cassa: 4000, iva: 22880, bollo: 0, ritenuta: 20000 }); a.equal(C.netto(p), 106880); a.equal(C.netto(C.parcella(100000, true, { ...imp, studio_regime: 'forfettario' })), 104200); });
test('codici', () => { a.ok(C.pivaValida('12345678903')); a.ok(!C.pivaValida('12345678901')); a.ok(C.cfValido('RSSMRA85T10A562S')); a.ok(!C.cfValido('RSSMRA85T10A562A')); });
test('ammortamento', () => { const b = { data: '2025-06-01', costo: 100000, aliquota: 40, primo_ridotto: 1 }; a.deepEqual([2024, 2025, 2026, 2027, 2028].map(y => C.quota(b, y).quota), [0, 20000, 40000, 40000, 0]); a.equal(C.quota({ ...b, dismesso: '2025-12-01' }, 2026).quota, 0); });
const F = require('./web/fisco.js'), prof = { prof: true, regole: {} }, impresa = { prof: false, regole: {} };
const usc = (categoria, importo, x = {}) => ({ data: '2027-03-01', verso: 'uscita', categoria, importo, iva: 0, deducibile: null, metodo: 'Bonifico', ...x });
const inc = n => [{ data: '2026-12-30', incassata: '2027-01-02', esente: n, imponibile: 0, bollo: 200 }];
test('riepilogo per cassa', () => {
  const s = [...inc(10000), { data: '2027-02-02', incassata: '', esente: 99900, imponibile: 0, bollo: 0 }];
  const m = [usc('telefono', 1000), usc('contributi', 5000), { ...usc('Altre', 1220), verso: 'entrata', iva: 220 }];
  const r = C.riepilogo('2027', s, m, [], prof); a.equal(r.risultato, 10000 + 1000 - 800); a.equal(r.bolli, 200); a.equal(r.escluse.contributi.uscite, 5000);
});
test('deducibilità per natura', () => {
  const d = (k, x, c = prof) => F.deducibilita(usc(k, 100, x), c).pct;
  a.deepEqual([d('materiali'), d('telefono'), d('carburante'), d('vitto'), d('sanzioni'), d('affitto_misto')], [100, 80, 20, 75, 0, 50]);
  a.deepEqual([d('vitto', { metodo: 'Contanti' }), d('vitto', { metodo: '' }), d('carburante', { metodo: 'Contanti' }), d('materiali', { metodo: 'Contanti' })], [0, 0, 0, 100]);
  a.equal(d('vitto', { metodo: 'Contanti', data: '2025-06-17' }), 75); a.equal(d('altro'), 0); a.equal(d('altro', { deducibile: 60 }), 60); a.equal(d('sconosciuta'), 0);
});
test('limiti annui', () => {
  const v = (k, n, c) => C.riepilogo('2027', inc(10000000), [usc(k, n)], [], c).voci[k].deducibile; // compensi 100.000 €
  a.equal(v('vitto', 400000, prof), 200000); a.equal(v('vitto', 400000, impresa), 300000);
  a.equal(v('rappresentanza', 400000, prof), 100000); a.equal(v('rappresentanza', 400000, impresa), 150000);
  a.equal(v('formazione', 1200000, prof), 1000000); a.equal(v('formazione', 1200000, impresa), 1200000);
  a.equal(F.tetto('rappresentanza', 6e9, 2027, impresa).massimo, 15000000 + 24000000 + 4000000);
});
test('regole modificate da un certo anno', () => { const c = { prof: true, regole: { 2028: { 'telefono.p': 70, formazione_limite: 5000 } } }; a.equal(F.percentuale('telefono', 2027, c), 80); a.equal(F.percentuale('telefono', '2029', c), 70); a.equal(F.tetto('formazione', 0, 2028, c).massimo, 500000); });
test('ammortamento auto', () => a.equal(C.quotaDeducibile({ natura: 'auto', data: '2027-01-01', costo: 4000000, aliquota: 25 }, 2027, prof), Math.round(Math.round(1807599 * .25) * .2)));
test('riconoscimento dalla fattura', () => {
  const k = (descrizione, controparte = 'X') => F.riconosci({ descrizione, controparte }, [])?.k;
  a.deepEqual([k('Corona in zirconio, protesi mobile'), k('Fornitura energia elettrica 320 kWh'), k('Gasolio autotrazione'), k('Guanti monouso e compositi'), k('Canone fibra e traffico dati'), k('Voce generica')], ['laboratorio', 'utenze', 'carburante', 'materiali', 'telefono', undefined]);
  a.equal(F.riconosci({ descrizione: 'gasolio', controparte: 'Rossi' }, [{ controparte: 'Rossi', categoria: 'pulizie' }]).k, 'pulizie');
});
test('pro-rata e date', () => { a.equal(C.proRata('2027', [{ data: '2027-01-01', imponibile: 55, esente: 945 }]), 5); a.equal(C.piuMesi('2027-01-31', 1), '2027-02-28'); a.equal(C.dataISO('5/1/2027'), '2027-01-05'); a.equal(C.dataISO('31/02/2027'), null); });
test('CSV', () => a.deepEqual(C.csv('\uFEFFa;b\r\n"x;1";"y ""z"""\r\n;\r\n'), [['a', 'b'], ['x;1', 'y "z"']]));

test('righe: prima il fornitore, poi le proposte', () => {
  const f = { cliente_id: 1, controparte: 'Bianchi', controparte_codice: '1', regime_fornitore: 'RF19', totale: 60200, iva: 0 };
  const riga = (id, descrizione, importo, aliquota = 0, natura_iva = 'N2.2') => ({ id, descrizione, chiave: descrizione.toLowerCase(), importo, aliquota, natura_iva, natura: '', codice_iva: '' });
  const righe = [riga(1, 'Prestazione igiene', 50000), riga(2, 'prestazione sbiancamento click', 7600), riga(3, 'rivalsa INPS', 2400), riga(4, 'imposta di bollo', 200)];
  let v = F.associazioni(f, righe, [], false); a.deepEqual(v.map(x => [x.natura, x.codice, x.fonte]), Array(4).fill(['collaboratori', 'forfettario', '']));
  const m = (descrizione, natura, codice_iva = '') => ({ cliente_id: 1, fornitore: '1', descrizione, natura, codice_iva });
  v = F.associazioni(f, righe, [m('', 'materiali', 'fuori'), m('rivalsa inps', 'altro')], false); a.deepEqual(v.map(x => x.natura), ['materiali', 'materiali', 'altro', 'materiali']); a.equal(v[0].codice, 'fuori'); a.equal(v[2].fonte, 'Fornitore e descrizione');
  a.ok(F.associazioni(f, righe, [{ ...m('', 'materiali'), cliente_id: 2 }], false).every(x => !x.fonte));
});
test('pagamento diviso tra nature, anche parziale', () => {
  const f = { totale: 24400, iva: 4400 }, r = (importo, natura, codice) => ({ r: { importo, aliquota: 22 }, natura, codice });
  const v = [r(15000, 'materiali', 'detraibile'), r(5000, 'carburante', 'detr40')];
  a.deepEqual(F.dividi(f, v, 24400).map(e => [e.natura, e.importo, e.iva]), [['materiali', 18300, 3300], ['carburante', 6100, 440]]);
  for (const p of [1, 777, 10001]) a.equal(F.dividi(f, v, p).reduce((t, e) => t + e.importo, 0), p);
  // Acconti successivi: ognuno in proporzione, e alla fine ogni voce e l'IVA tornano al centesimo.
  const w = [r(1500001, 'materiali', 'detraibile'), r(700003, 'attrezzature', 'detraibile'), r(299996, 'carburante', 'detr40')], g = { totale: 3050000, iva: 550000 }, fine = F.dividi(g, w, g.totale);
  for (const rate of [[1000000, 1000001, 1049999], [333333, 333333, 333333, 2050001], Array(100).fill(30500), [3049999, 1]]) {
    const t = {}; let prima = 0; for (const p of rate) { const d = F.dividi(g, w, p, prima); a.equal(d.reduce((s, e) => s + e.importo, 0), p); for (const e of d) { const q = fine.find(z => z.natura === e.natura); if (p > 1) a.ok(Math.abs(e.importo - q.importo * p / g.totale) < 3); (t[e.natura] ??= [0, 0])[0] += e.importo; t[e.natura][1] += e.iva; } prima += p; }
    if (rate.at(-1) > 1) for (const e of fine) a.deepEqual(t[e.natura], [e.importo, e.iva]);
  }
  // Il contributo cassa fuori dalle righe viene ripartito sul totale.
  a.equal(F.dividi({ totale: 12688, iva: 2288 }, [r(10000, 'collaboratori', 'detraibile')], 12688)[0].iva, 2288);
});
test('versamenti: giorni festivi e agosto', () => { a.equal(C.versamento('2027-01'), '2027-02-16'); a.equal(C.versamento('2027-07'), '2027-08-20'); a.equal(C.versamento('2026-12'), '2027-01-18'); a.equal(C.lavorativo('2027-03-28'), '2027-03-30'); a.equal(C.lavorativo('2026-10-04'), '2026-10-05'); });
test('ritenute per data di pagamento', () => {
  const f = [{ id: 1, verso: 'ricevuta', ritenuta: 20000, totale: 122000 }], m = (id, data, importo) => ({ id, fattura_id: 1, data, importo });
  const v = C.ritenute('2027', f, [m(3, '2027-02-20', 40667), m(1, '2026-12-30', 40667), m(2, '2027-02-10', 40666)]);
  a.equal(v.length, 1); a.equal(v[0].periodo, '2027-02'); a.equal(v[0].ritenuta + C.ritenute('2026', f, [m(1, '2026-12-30', 40667)])[0].ritenuta, 20000);
});
test('liquidazione IVA', () => {
  const x = (data, imposta) => ({ data, imposta }), t = C.liquidazione('2027', 'trimestrale', [x('2027-01-10', 5000), x('2027-05-10', 1000), x('2026-05-10', 9)], [x('2027-02-01', 3000), x('2027-06-30', 11000), x('2027-12-31', 100)], 500);
  a.deepEqual(t.map(p => p.saldo), [-2500, 7575, 0, 100]); a.equal(t[1].interessi, 75); a.equal(t[3].interessi, 0); a.deepEqual(t.map(p => p.entro), ['2027-05-17', '2027-08-20', '2027-11-16', '2028-03-16']);
  const m = C.liquidazione('2027', 'mensile', [], [x('2027-12-31', 100)], 0); a.equal(m[11].saldo, 100); a.equal(m[11].entro, '2028-01-17'); a.equal(m[6].entro, '2027-08-20');
});

test('trasporto: corrieri a parte, accessorio insieme all’acquisto', () => {
  const as = (controparte, ...d) => F.associazioni({ cliente_id: 1, controparte, controparte_codice: '1' }, d.map(([descrizione, importo], id) => ({ id, descrizione, chiave: descrizione, importo, aliquota: 22, natura_iva: '', natura: '', codice_iva: '' })), [], true).map(x => x.natura);
  a.deepEqual(as('DHL Express', ['Spedizione Milano', 1000], ['Supplemento carburante', 90]), ['trasporti', 'trasporti']);
  a.deepEqual(as('Dental Srl', ['Guanti monouso', 5000], ['Spese di trasporto', 800]), ['materiali', 'materiali']);
  a.deepEqual(as('Autotrasporti Rossi', ['Trasporto merce', 5000]), ['trasporti']); a.deepEqual(as('Rossi', ['Documento di trasporto 12', 0]), ['']);
  a.equal(F.percentuale('trasporti', '2026', prof), 100);
});
test('ricerca delle voci di costo', () => {
  const voci = Object.entries(F.NATURE).map(([k, n]) => [k, n.n]), c = q => F.cercaVoci(q, voci).map(x => x[0]);
  a.equal(c('trasporto')[0], 'trasporti'); a.equal(c('corr')[0], 'trasporti'); a.equal(c('PUBBLICITA')[0], 'pubblicita'); a.equal(c('guanti')[0], 'materiali'); a.equal(c('luce acqua').length, 2); a.equal(c('').length, voci.length); a.equal(c('zzz').length, 0); a.equal(c('(').length, voci.length);
});

test('norme verificate a dicembre 2026', () => {
  const d = (categoria, data, metodo, x) => F.deducibilita({ categoria, data, metodo, deducibile: null }, x).pct;
  a.deepEqual([d('rappresentanza', '2025-03-01', 'Contanti', prof), d('rappresentanza', '2025-03-01', 'Contanti', { prof: false }), d('rappresentanza', '2024-12-31', 'Contanti', { prof: false }), d('rappresentanza', '2025-06-18', 'Contanti', prof)], [100, 0, 100, 0]);
  a.match(F.deducibilita({ categoria: 'vitto', data: '2026-01-01', metodo: 'Contanti', deducibile: null }, prof).avviso, /estero/);
  for (const r of ['RF19', 'RF21']) a.equal(F.codiceIVA({ aliquota: 0, natura_iva: 'N2.2' }, r, 'altro', true), 'forfettario');
  { const N = F.NATURE; N.prova50 = { n: 'x', p: 100, i: 100, iva: 50 }; a.equal(F.codiceIVA({ aliquota: 22, natura_iva: '' }, '', 'prova50', true), 'detr50'); delete N.prova50; }
});
