'use strict';
// Stipendi: calcoli puri, importi in centesimi interi. Un mese contiene i totali del riepilogo paghe:
// { k: '2026-06', lordo, ctd (contributi trattenuti), irpef, netto, cta (contributi dell'azienda), tfr, bonus, rimb, tratt, fondo, liq, dopo }
const Paghe = (() => {
  const nodo = typeof module !== 'undefined', C = nodo ? require('./calcoli.js') : Calcoli;
  const VOCI = ['lordo', 'ctd', 'irpef', 'cta', 'tfr', 'bonus', 'rimb', 'tratt', 'fondo', 'liq'], ARROTONDA = 500, due = n => String(n).padStart(2, '0');
  const seguente = k => { const [a, m] = k.split('-').map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${due(m + 1)}`; };
  const fineMese = k => { const [a, m] = k.split('-').map(Number); return `${k}-${new Date(Date.UTC(a, m, 0)).getUTCDate()}`; };
  const pieno = r => ({ ...Object.fromEntries(VOCI.map(v => [v, r[v] || 0])), netto: r.netto ?? null, dopo: !!r.dopo, k: r.k });
  // Netto che risulta dagli altri importi; la differenza con quello scritto è l'arrotondamento in busta.
  const atteso = r => (x => x.lordo + x.rimb + x.liq + x.bonus - x.ctd - x.irpef - x.tratt)(pieno(r));
  function calcola(r) {
    const x = pieno(r), att = atteso(x), netto = x.netto ?? att, arr = netto - att;
    return { ...x, netto, arr, contributi: x.ctd + x.cta, lavoro: x.lordo + x.rimb + arr + x.cta, costo: x.lordo + x.rimb + arr + x.cta + x.tfr };
  }
  function errore(r) {
    const x = calcola(r), e = n => (n / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
    if (VOCI.some(v => x[v] < 0) || x.netto < 0 && r.netto != null) return 'Scrivi importi senza il segno meno.';
    if (!(x.lordo + x.liq > 0)) return 'Scrivi le retribuzioni lorde.';
    if (atteso(x) < 0) return `Le trattenute superano il lordo di ${e(-atteso(x))}: ricontrolla gli importi.`;
    if (Math.abs(x.arr) > ARROTONDA) return `Il netto non torna: dagli altri importi risulta ${e(atteso(x))}, ${e(Math.abs(x.arr))} in ${x.arr > 0 ? 'meno' : 'più'}. Controlla trattenute, rimborsi e bonus.`;
    if (x.fondo > x.tfr) return 'La parte del TFR per il fondo pensione non può superare il TFR maturato.';
    return '';
  }
  // Scritture del mese: retribuzioni, contributi dell'azienda, TFR.
  function scritture(r) {
    const x = calcola(r);
    return [['Retribuzioni', [['personale', x.lordo + x.rimb + x.arr], ['p.tfr', x.liq], ['p.erario_rit', x.bonus], ['p.dipendenti', -x.netto], ['p.inps', -x.ctd], ['p.erario_rit', -x.irpef], ['p.vari', -x.tratt]]],
      ['Contributi a carico dell’azienda', [['c.sociali', x.cta], ['p.inps', -x.cta]]], ['TFR maturato', [['c.tfr', x.tfr], ['p.tfr', x.fondo - x.tfr], ['p.vari', -x.fondo]]]].filter(s => s[1].some(q => q[1]));
  }
  // Che cosa resta da pagare dopo ogni mese. I contributi seguono il mese lavorato, le ritenute quello in cui si paga lo stipendio.
  // dal: prima data in cui un pagamento può riferirsi a questo debito; prima di allora riguarda i mesi precedenti.
  function debiti(r) {
    const x = calcola(r), rif = x.dopo ? seguente(x.k) : x.k;
    return [{ t: 'netto', conto: 'p.dipendenti', n: x.netto, dal: x.k + '-01' }, { t: 'inps', conto: 'p.inps', n: x.contributi, dal: x.k + '-23', rif: x.k, entro: C.versamento(x.k) }, { t: 'irpef', conto: 'p.erario_rit', n: x.irpef, dal: rif + '-23', rif, entro: C.versamento(rif) },
      { t: 'bonus', conto: 'p.erario_rit', n: x.bonus, segno: -1, dal: rif + '-23', rif, entro: C.versamento(rif) }, { t: 'altri', conto: 'p.vari', n: x.tratt + x.fondo, dal: x.k + '-01' }].filter(d => d.n > 0).map(d => ({ segno: 1, ...d, k: x.k, resta: d.n }));
  }
  const CONTI = new Set(['p.dipendenti', 'p.inps', 'p.erario_rit', 'p.vari']), diPaghe = m => m.categoria === 'personale' && m.verso === 'uscita' && !m.fattura_id;
  // Abbina i pagamenti del personale ai debiti, dal più vecchio. Quello che avanza riguarda mesi non inseriti: resta un costo del giorno.
  function abbina(mesi, movimenti) {
    const v = [...mesi].sort((a, b) => a.k < b.k ? -1 : 1).flatMap(debiti), quote = new Map();
    for (const m of movimenti.filter(diPaghe).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id)) {
      const conto = m.conto || 'p.dipendenti'; if (!CONTI.has(conto)) { quote.set(m.id, { conto, chiuso: m.importo, avanza: 0 }); continue; }
      const s = m.importo < 0 ? -1 : 1; let n = Math.abs(m.importo);
      for (const d of v) { if (!n) break; if (d.conto !== conto || d.segno !== s || !d.resta || m.data < d.dal) continue; const q = Math.min(n, d.resta); d.resta -= q; n -= q; }
      quote.set(m.id, { conto, chiuso: m.importo - s * n, avanza: n && s * n });
    }
    return { debiti: v, quote };
  }
  // Costo del personale di un anno; correzione: quanto aggiungere ai soli pagamenti. Professionisti: quanto pagato, più il TFR maturato. Imprese: i mesi lavorati, più i pagamenti che riguardano mesi non inseriti.
  function costo(anno, mesi, movimenti, prof) {
    const nel = d => d.slice(0, 4) === String(anno), q = abbina(mesi, movimenti).quote, y = mesi.filter(r => nel(r.k)).map(calcola), mo = movimenti.filter(m => diPaghe(m) && nel(m.data)), tfrPagato = C.somma(mo, m => m.conto === 'p.tfr' ? m.importo : 0);
    const tfr = C.somma(y, x => prof ? x.tfr - x.fondo : x.tfr);
    const cassa = C.somma(mo, m => m.importo - m.iva), speso = prof ? cassa - tfrPagato - C.somma(y, x => x.liq) + tfr : C.somma(y, x => x.lavoro) + tfr + C.somma(mo, m => q.get(m.id).avanza + (CONTI.has(q.get(m.id).conto) || m.conto === 'p.tfr' ? 0 : m.importo));
    return { tfr, speso, correzione: speso - cassa };
  }
  return { VOCI, calcola, atteso, errore, scritture, debiti, abbina, costo, seguente, fineMese, diPaghe };
})();
if (typeof module !== 'undefined') module.exports = Paghe;
