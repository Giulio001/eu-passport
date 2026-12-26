// Prove con dati casuali: controlla le regole che devono valere sempre, qualunque sia il contenuto dell'archivio.
const { test } = require('node:test'), a = require('node:assert/strict'), fs = require('fs'), vm = require('vm');
const elem = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'open' ? false : elem(), set: () => true, apply: () => elem() });
function programma() {
  const x = vm.createContext({ console, Intl, Date, Math, JSON, CSS: { escape: s => s }, document: { querySelector: elem, addEventListener() {}, createElement: elem, activeElement: null, body: elem() }, addEventListener() {}, setTimeout() {}, setInterval() {}, scrollTo() {}, performance, URL, Blob, FormData });
  for (const f of ['base', 'fisco', 'calcoli', 'app', 'report', 'esporta', 'correggi', 'partita', 'doppia', 'banca', 'lavoro']) vm.runInContext(fs.readFileSync(`${__dirname}/web/${f}.js`, 'utf8'), x, { filename: f });
  vm.runInContext('globalThis.G = { P, F, C, giornaleDi, residuo, dovuto, calcolaLiquidazione, dividiPagamento, associate, conti, fogli, async metti(d) { D = d; api = async () => d; await carica(); } }', x); return x.G;
}

// Generatore ripetibile: lo stesso seme dà sempre gli stessi dati.
const caso = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
function archivio(seme, G) {
  const r = caso(seme), tra = (x, y) => Math.floor(x + r() * (y - x + 1)), uno = v => v[tra(0, v.length - 1)], due = n => String(n).padStart(2, '0'), giorno = a => `${a}-${due(tra(1, 12))}-${due(tra(1, 28))}`;
  const nature = Object.keys(G.F.NATURE), codici = Object.keys(G.F.IVA), c = { id: 1, nome: 'X', tipo: uno(['ditta', 'societa_capitali']), regime: uno(['ordinaria', 'semplificata', 'forfettario']), attivita: uno(['impresa', 'professionista']), dentista: uno([0, 1]), periodo_iva: uno(['', 'mensile', 'trimestrale']), piva: '1', cf: '' };
  const d = { impostazioni: { regole: '{}', conti: '{}', piano: '{}', categorie_entrata: 'Vendite' }, clienti: [c], fatture: [], righe: [], aliquote: [], movimenti: [], sanitarie: [], cespiti: [], scritture: [], chiusure: [], parametri: [], mappature: [], scadenze: [], pratiche: [], checklist: [], parcelle: [], proroghe: [], allegati: [], documenti: [] };
  for (let i = 1; i <= 40; i++) {
    const verso = uno(['ricevuta', 'ricevuta', 'emessa']), tipo = verso === 'emessa' ? uno(['TD01', 'TD04', 'TD24']) : uno(['TD01', 'TD01', 'TD04', 'TD06', 'TD16', 'TD17', 'TD18', 'TD19']), segno = tipo === 'TD04' ? -1 : 1, g = {};
    for (let k = 0, n = tra(1, 4); k < n; k++) { const q = uno([22, 10, 4, 0]), imp = segno * tra(1, 200000), nat = r() < .85 ? uno(nature) : ''; d.righe.push({ id: d.righe.length + 1, fattura_id: i, numero: k + 1, descrizione: 'x' + k, importo: imp, aliquota: q, natura_iva: q ? '' : 'N4', natura: nat, codice_iva: nat && q ? uno(codici) : '' }); g[q] = (g[q] || 0) + imp; }
    let imp = 0, iva = 0; for (const [q, n] of Object.entries(g)) { const t = Math.round(n * q / 100); imp += n; iva += t; d.aliquote.push({ id: d.aliquote.length + 1, fattura_id: i, aliquota: +q, natura_iva: +q ? '' : 'N4', imponibile: n, imposta: t, esigibilita: verso === 'emessa' && r() < .2 ? 'S' : 'I' }); }
    const data = giorno(2025);
    d.fatture.push({ id: i, cliente_id: 1, verso, tipo, numero: String(i), controparte: 'Y' + tra(1, 5), piva: 'Z' + tra(1, 5), data, registrata: r() < .1 ? giorno(2026) : data, protocollo: i, totale: imp + iva, imponibile: imp, iva, ritenuta: verso === 'ricevuta' && tipo === 'TD06' ? Math.round(imp / 5) : 0, scadenza: '', modalita: '', annullata: r() < .05 ? 1 : 0, corretta: '' });
  }
  for (let i = 1; i <= 8; i++) d.sanitarie.push({ id: i, cliente_id: 1, numero: String(i), data: giorno(2025), esente: tra(0, 90000), imponibile: i % 2 ? 1000 : 0, iva: i % 2 ? 220 : 0, bollo: 200, incassata: r() < .7 ? giorno(2026) : '', metodo: uno(['Contanti', 'Bonifico']), paziente: '' });
  for (let i = 1; i <= 4; i++) d.cespiti.push({ id: i, cliente_id: 1, descrizione: 'b', natura: 'generica', data: giorno(tra(2023, 2025)), costo: tra(1, 900000), aliquota: uno([12.5, 20, 33.33]), primo_ridotto: tra(0, 1), dismesso: r() < .4 ? '2026-05-05' : '' });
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
    for (const y of ['2025', '2026']) for (const k of Object.keys(G.conti)) if (k !== 'pazienti' || c.dentista) { const h = G.conti[k](c, y); a.ok(!/NaN|undefined|\[object/.test(h), `${dove}: scheda ${k} ${y} ${(h.match(/.{60}(NaN|undefined|\[object).{40}/) || [''])[0]}`); }
  }
});
