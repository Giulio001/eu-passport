const { test } = require('node:test'), a = require('node:assert/strict'), B = require('./web/banca.js');
test('importi e date come li scrivono le banche', () => {
  for (const [s, n] of [['1.234,56', 123456], ['-12,5', -1250], ['1234.56', 123456], ['1,234.56', 123456], ['1.234', 123400], ['12.50', 1250], ['€ 10', 1000], ['+ 7,00 EUR', 700], ['(5,00)', -500], ['3,00-', -300], ['−4,10', -410], [12.34, 1234], [-0.1, -10], ['', null], [null, null]]) a.equal(B.importo(s), n, s);
  a.ok(Number.isNaN(B.importo('abc')));
  for (const [s, d] of [['05/03/2026', '2026-03-05'], ['5.3.26', '2026-03-05'], ['2026-03-05 10:11', '2026-03-05'], ['05-03-2026', '2026-03-05'], [46086, '2026-03-05'], ['31/02/2026', null], ['Saldo', null], [12, null]]) a.equal(B.data(s), d, String(s));
});
test('trova le colonne anche con intestazioni e saldi', () => {
  const x = B.leggi([['Conto', 'IT00'], ['Data valuta', 'Data operazione', 'Causale', 'Descrizione', 'Dare', 'Avere'], ['01/01/2026', '02/01/2026', 'BON', 'A Rossi', '10,00', ''], ['03/01/2026', '03/01/2026', 'ACC', 'B', '', '20,00'], ['', '', '', 'Saldo finale', '', '30,00'], ['04/01/2026', '04/01/2026', 'X', 'Y', 'boh', '']]);
  a.deepEqual(x, { righe: [{ data: '2026-01-02', descr: 'BON · A Rossi', importo: -1000 }, { data: '2026-01-03', descr: 'ACC · B', importo: 2000 }], scarti: [6], senzaSegno: false });
  a.throws(() => B.leggi([['a', 'b']]), /colonne/);
});
const f = (id, nome, netto, x = {}) => ({ id, nome, numero: String(id) + '/A', data: '2026-01-01', netto, entrata: false, ...x }), c = x => ({ fatture: [], pazienti: [], registrati: [], passati: [], dentista: false, natura: () => '', ...x }), r = (descr, importo, data = '2026-01-20') => ({ descr, importo, data });
test('abbina per nome, numero, somma, importo', () => {
  const v = B.abbina([r('BONIFICO A DENTAL FORNITURE SRL', -10000), r('Bonifico fatt 2/A', -5000), r('BON. ROSSI MARIO SALDO', -3000), r('Bonifico xyz', -777), r('Bonifico boh', -888), r('NOTA', 10000)], c({ fatture: [f(1, 'Dental Forniture Srl', 10000), f(2, 'Beta', 5000), f(3, 'Mario Rossi', 1000), f(4, 'Mario Rossi', 2000), f(5, 'Gamma', 777), f(6, 'D', 888), f(7, 'E', 888), f(8, 'Nota', -10000)] }));
  a.deepEqual(v.map(x => [x.scelta, x.certa]), [['f:1', true], ['f:2', true], ['f:3,4', true], ['f:5', false], ['', false], ['f:8', true]]);
});
test('non propone due volte la stessa fattura né movimenti già registrati', () => {
  const v = B.abbina([r('DENTAL', -100), r('DENTAL', -100), r('X', -50), r('X', -50)], c({ fatture: [f(1, 'Dental', 100)], registrati: [{ data: '2026-01-18', importo: -50 }] }));
  a.deepEqual(v.map(x => x.scelta), ['f:1', '', 'no', '']);
});
test('regole, memoria, incassi POS, fatture future', () => {
  const v = B.abbina([r('COMMISSIONI SU BONIFICO', -100), r('PRELIEVO BANCOMAT 12', -5000), r('SDD PALESTRA GENNAIO 0123', -30), r('INCASSO POS NEXI', 900), r('VERSAMENTO CONTANTI', 100), r('DELEGA F24', -70), r('Dental', -100, '2025-12-01')], c({ dentista: true, passati: [{ descr: 'SDD PALESTRA GENNAIO 0999', entrata: false, scelta: 'n:altro|' }], fatture: [f(1, 'Dental', 100), f(2, 'Zeta', 70)] }));
  a.deepEqual(v.map(x => x.scelta), ['n:banca|', 'n:personali|p.cassa', 'n:altro|', 'no', 'v', 'n:imposte|', '']);
});
test('riconosce un addebito unico registrato in più parti, senza usarlo due volte', () => {
  const reg = [{ data: '2026-01-20', importo: -100, gruppo: 'F24' }, { data: '2026-01-20', importo: -50, gruppo: 'F24' }], v = (...n) => B.abbina(n.map(x => r('ADDEBITO', x)), c({ registrati: reg })).map(x => x.scelta);
  a.deepEqual(v(-150, -100), ['no', '']); a.deepEqual(v(-100, -50, -150), ['no', 'no', '']);
});
test('formati con segno a parte, titoli in inglese, valute, mese in lettere', () => {
  const l = (...r) => B.leggi(r), i = x => x.righe.map(r => [r.data, r.importo]);
  a.deepEqual(i(l(['Data', 'Descrizione', 'Importo', 'Segno'], ['05/03/2026', 'x', '12,50', 'D'], ['05/03/2026', 'y', '1,00', 'A'])), [['2026-03-05', -1250], ['2026-03-05', 100]]);
  const rev = l(['Started Date', 'Completed Date', 'Description', 'Amount', 'Currency'], ['2026-03-04', '2026-03-05', 'x', '-1.00', 'EUR'], ['2026-03-04', '2026-03-05', 'x', '-1.00', 'USD']); a.deepEqual(i(rev), [['2026-03-05', -100]]); a.deepEqual(rev.scarti, [3]);
  a.equal(B.data('5 mar 2026'), '2026-03-05'); a.equal(B.data('05-DIC-26'), '2026-12-05'); a.equal(B.data('5 xyz 2026'), null);
  a.equal(l(['Data', 'Importo'], ...Array(6).fill(['05/03/2026', '1,00'])).senzaSegno, true);
});
