const { test } = require('node:test'), a = require('node:assert/strict'), P = require('./web/partita.js'), F = require('./web/fisco.js');
const base = x => ({ inizio: '2026', oggi: '2027-06-30', fatture: [], movimenti: [], sanitarie: [], cespiti: [], scritture: [], chiusure: {}, personali: F.PERSONALI, liquidazioni: () => [], acquisto: f => ({ dovuto: f.totale, ivaDebito: 0, ivaCredito: f.iva, pesi: [{ conto: 'materiali', peso: 2 }, { conto: 'affitto', peso: 1 }] }), vendita: f => ({ dovuto: f.totale, ivaDebito: f.iva }), ...x });
const pari = g => g.forEach(x => a.equal(x.righe.reduce((t, r) => t + r[1], 0), 0, x.descr));
const fat = (id, verso, imp, iva, x = {}) => ({ id, verso, tipo: 'TD01', numero: String(id), controparte: 'X', registrata: '2026-03-01', data: '2026-03-01', totale: imp + iva, iva, ritenuta: 0, ...x });
const mov = (id, x) => ({ id, data: '2026-04-01', verso: 'uscita', descrizione: 'm', categoria: 'materiali', metodo: 'Bonifico', importo: 0, iva: 0, fattura_id: null, conto: '', ...x });
test('ogni natura di costo ha una destinazione', () => { for (const k of Object.keys(F.NATURE)) { const c = P.contoDi(k); a.ok(P.PIANO[c] || P.NATURA[c], k); } for (const [k, p] of Object.entries(P.PIANO)) for (const v of [p.e, p.d, p.a].filter(Boolean)) a.ok(P.ATTIVO[v] || P.PASSIVO[v] || P.CONTO_EC[v], k); });
test('ciclo completo: fatture, ritenuta, incassi, IVA, ammortamento', () => {
  const d = base({ fatture: [fat(1, 'ricevuta', 100000, 22000, { ritenuta: 20000 }), fat(2, 'emessa', 300001, 66000)], movimenti: [mov(1, { fattura_id: 1, importo: 61000 }), mov(2, { fattura_id: 1, importo: 61000, metodo: 'Contanti' }), mov(3, { fattura_id: 2, verso: 'entrata', importo: 366001 }), mov(4, { categoria: 'imposte', importo: 5000 })],
    cespiti: [{ id: 1, descrizione: 'Riunito', data: '2026-01-10', costo: 80000, aliquota: 12.5, primo_ridotto: 1 }], liquidazioni: y => y === '2026' ? [{ fine: '2026-03-31', nome: '1', debito: 66000, credito: 22000, interessi: 440 }] : [] });
  const g = P.giornale(d, '2026'), s = P.saldi(g, '2026'), b = P.bilancio(g, '2026', {}); pari(g);
  a.equal(s['p.fornitori'], 0); a.equal(s['p.clienti'], 0); a.equal(s['p.erario_rit'], -20000); a.equal(s['p.erario_iva'], -44440); a.equal(s['p.cassa'], -51000); a.equal(s['p.sospesi'], 5000);
  a.equal(s.materiali + s.affitto, 100000); a.equal(s['c.ammort'], 5000); a.equal(b.risultato, 300001 - 100000 - 5000 - 440); a.equal(b.attivo, b.passivo); a.deepEqual(P.cassaNegativa(g, '2026'), { data: '2026-04-01', saldo: -51000 });
  a.equal(b.valore - b.costi + b.finanza + b.rettifiche - b.imposte, b.risultato);
});
test('l’utile passa a nuovo e il bilancio quadra anche l’anno dopo', () => {
  const d = base({ fatture: [fat(1, 'emessa', 1000, 0), fat(2, 'emessa', 500, 0, { registrata: '2027-02-01' })], scritture: [{ id: 1, data: '2026-12-31', descrizione: 'Da ricevere', tipo: 'manuale', storno: 1, righe: '[["utenze",300],["p.fatt_ricevere",-300]]' }] });
  const g = P.giornale(d, '2027'), b = P.bilancio(g, '2027', {}); pari(g); a.equal(P.bilancio(g, '2026', {}).risultato, 700); a.equal(b.voci['P.A8'], 700); a.equal(b.risultato, 800); a.equal(b.attivo, b.passivo); a.equal(P.saldi(g, '2027')['p.fatt_ricevere'], 0); a.equal(g.find(x => x.data === '2027-01-01').n, 1);
});
test('nota di credito, bene dismesso, paziente', () => {
  const g = P.giornale(base({ fatture: [fat(1, 'ricevuta', -1000, -220, { tipo: 'TD04' })], cespiti: [{ id: 1, descrizione: 'B', data: '2026-01-01', costo: 1000, aliquota: 20, primo_ridotto: 0, dismesso: '2026-09-01' }], sanitarie: [{ id: 1, numero: '1', data: '2026-12-30', esente: 100, imponibile: 50, iva: 11, bollo: 2, incassata: '2027-01-02', metodo: 'Contanti' }] }), '2026'), s = P.saldi(g, '2026');
  pari(g); a.equal(s['p.fornitori'], 1220); a.equal(s['p.beni'], -1000); a.equal(s['p.fondo'], 0); a.equal(s['c.minus'], 800); a.equal(s['p.pazienti'], 163); a.equal(P.bilancio(g, '2026', {}).attivo, P.bilancio(g, '2026', {}).passivo);
});
test('un esercizio chiuso non cambia se cambiano i dati', () => {
  const d = base({ fatture: [fat(1, 'emessa', 1000, 0)] }), g = P.giornale(d, '2026'); d.chiusure = { 2026: g }; d.fatture[0].totale = 9999;
  a.equal(P.bilancio(P.giornale(d, '2026'), '2026', {}).risultato, 1000);
});
test('gli stipendi contano una volta sola', () => {
  const paga = [mov(1, { categoria: 'personale', importo: 700 })], busta = { id: 1, data: '2026-03-31', descrizione: 'Stipendi', tipo: 'manuale', righe: '[["personale",1000],["p.dipendenti",-700],["p.erario_rit",-300]]' };
  a.equal(P.saldi(P.giornale(base({ movimenti: paga }), '2026'), '2026').personale, 700);
  const s = P.saldi(P.giornale(base({ movimenti: paga, scritture: [busta] }), '2026'), '2026'); a.equal(s.personale, 1000); a.equal(s['p.dipendenti'], 0);
});
