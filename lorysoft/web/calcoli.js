// Calcoli puri, senza accesso alla pagina: importi sempre in centesimi interi.
const F = typeof module !== 'undefined' ? require('./fisco.js') : Fisco;
const Calcoli = (() => {
  const somma = (v, f) => v.reduce((t, x) => t + f(x), 0);
  function euroInCent(s) {
    s = String(s ?? '').replace(/[\s€]/g, '');
    if (!s) return null;
    // Il punto è separatore delle migliaia solo se seguito da gruppi di tre cifre.
    if (/^-?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '');
    if (!/^-?\d+([.,]\d{1,2})?$/.test(s)) return NaN;
    const neg = s[0] === '-', [i, d = ''] = s.replace('-', '').split(/[.,]/);
    return (neg ? -1 : 1) * (Number(i) * 100 + Number(d.padEnd(2, '0')));
  }
  const numero = s => Number(String(s).replace(',', '.'));
  function pivaValida(p) {
    if (!/^\d{11}$/.test(p)) return false;
    let t = 0;
    for (let i = 0; i < 11; i++) { let n = +p[i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } t += n; }
    return t % 10 === 0;
  }
  function cfValido(c) {
    if (/^\d{11}$/.test(c)) return pivaValida(c);
    if (!/^[A-Z]{6}[\dLMNPQRSTUV]{2}[A-Z][\dLMNPQRSTUV]{2}[A-Z][\dLMNPQRSTUV]{3}[A-Z]$/.test(c)) return false;
    const disp = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
    let t = 0;
    for (let i = 0; i < 15; i++) { const n = /\d/.test(c[i]) ? +c[i] : c.charCodeAt(i) - 65; t += i % 2 ? n : disp[n]; }
    return String.fromCharCode(65 + t % 26) === c[15];
  }
  function parcella(onorario, conRitenuta, imp) {
    const pct = (v, p) => Math.round(v * numero(p) / 100), forf = imp.studio_regime === 'forfettario';
    const cassa = pct(onorario, imp.cassa), base = onorario + cassa;
    const iva = forf ? 0 : pct(base, imp.iva), ritenuta = forf || !conRitenuta ? 0 : pct(onorario, imp.ritenuta);
    const bollo = forf && base > euroInCent(imp.bollo_soglia) ? euroInCent(imp.bollo_importo) : 0;
    return { onorario, cassa, iva, bollo, ritenuta };
  }
  const netto = c => c.onorario + c.cassa + c.iva + c.bollo - c.ritenuta;
  function quota(b, anno) {
    const inizio = +b.data.slice(0, 4), fine = b.dismesso ? +b.dismesso.slice(0, 4) : 9999;
    let fatto = 0, q = 0;
    for (let a = inizio; a <= anno; a++) {
      q = a > fine ? 0 : Math.min(b.costo - fatto, Math.round(b.costo * b.aliquota / 100 * (a === inizio && b.primo_ridotto ? .5 : 1)));
      fatto += q;
    }
    return { quota: q, fondo: fatto, residuo: b.costo - fatto };
  }
  // Entrate, costi per natura e risultato di un anno. ctx: { prof, regole }.
  function riepilogo(anno, sanitarie, movimenti, cespiti, ctx) {
    const nel = d => (d || '').startsWith(anno + '-');
    const s = sanitarie.filter(x => nel(x.incassata)), m = movimenti.filter(x => nel(x.data));
    const paz = somma(s, x => x.esente + x.imponibile), voci = {}, escluse = {};
    let altre = 0;
    for (const x of m) {
      const n = x.importo - x.iva, nat = F.NATURE[x.categoria];
      if (x.categoria === F.PERSONALI || nat?.fuori) { const e = escluse[x.categoria] ??= { entrate: 0, uscite: 0 }; e[x.verso === 'entrata' ? 'entrate' : 'uscite'] += x.importo; }
      else if (x.verso === 'entrata') altre += n;
      else {
        const v = voci[x.categoria] ??= { speso: 0, deducibile: 0, avvisi: new Set() }, d = F.deducibilita(x, ctx);
        v.speso += n; v.deducibile += F.tondo(n * d.pct / 100); if (d.avviso) v.avvisi.add(d.avviso);
      }
    }
    // Con i mesi inseriti in Stipendi il costo segue le regole del personale, non solo i pagamenti.
    const pg = ctx.paghe?.(anno);
    if (pg && (pg.correzione || pg.tfr)) {
      const v = voci.personale ??= { speso: 0, deducibile: 0, avvisi: new Set() }; v.speso += pg.correzione; v.deducibile += F.tondo(pg.correzione * F.percentuale('personale', anno, ctx) / 100);
      if (pg.tfr) v.nota = `Comprende TFR maturato: ${(pg.tfr / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' })}`;
    }
    const compensi = paz + altre;
    for (const [k, v] of Object.entries(voci)) {
      const t = F.tetto(k, compensi, anno, ctx);
      if (t && v.deducibile > t.massimo) { v.deducibile = t.massimo; v.avvisi.add(`Superato il limite annuo: ${t.testo}`); }
    }
    const amm = somma(cespiti, b => quotaDeducibile(b, +anno, ctx));
    const costi = somma(Object.values(voci), v => v.deducibile);
    return { pazienti: paz, altre, voci, escluse, costi, ammortamenti: amm, bolli: somma(s, x => x.bollo), risultato: compensi - costi - amm };
  }
  // Per le auto conta solo il costo entro il massimale, e solo la percentuale ammessa.
  function quotaDeducibile(b, anno, ctx) {
    if (b.natura !== 'auto') return quota(b, anno).quota;
    const max = Math.round(F.regola('auto_massimale', anno, ctx.regole) * 100);
    return Math.round(quota({ ...b, costo: Math.min(b.costo, max) }, anno).quota * F.percentuale('auto', anno, ctx) / 100);
  }
  function proRata(anno, sanitarie) {
    const s = sanitarie.filter(x => x.data.startsWith(anno + '-')), i = somma(s, x => x.imponibile), t = i + somma(s, x => x.esente);
    return t ? Math.max(0, Math.ceil(i / t * 100 - .5)) : 0;
  }
  function lavorativo(d) {
    const x = new Date(d + 'T00:00:00Z'), iso = v => v.toISOString().slice(0, 10), a = x.getUTCFullYear();
    const b = Math.floor(a / 100), c = a % 100, h = (19 * (a % 19) + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a % 19 + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
    const pasquetta = iso(new Date(Date.UTC(a, Math.floor(n / 31) - 1, n % 31 + 2)));
    const fisse = ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-08', '12-25', '12-26', ...(a >= 2026 ? ['10-04'] : [])];
    while ([0, 6].includes(x.getUTCDay()) || fisse.includes(iso(x).slice(5)) || iso(x) === pasquetta) x.setUTCDate(x.getUTCDate() + 1);
    return iso(x);
  }
  // Il 16 del mese dopo il periodo indicato (20 in agosto).
  function versamento(periodo) { const [a, m] = periodo.split('-').map(Number), y = m === 12 ? a + 1 : a, n = m % 12 + 1; return lavorativo(`${y}-${String(n).padStart(2, '0')}-${n === 8 ? 20 : 16}`); }
  // Ritenute per data di pagamento, proporzionali alla parte di fattura pagata.
  function ritenute(anno, fatture, movimenti) {
    const f = new Map(fatture.filter(x => x.ritenuta && x.verso === 'ricevuta').map(x => [x.id, x])), g = {}, usate = {}, pagate = {};
    for (const m of [...movimenti].filter(m => f.has(m.fattura_id)).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id)) {
      const x = f.get(m.fattura_id); pagate[x.id] = (pagate[x.id] || 0) + m.importo;
      // Si calcola sul totale pagato finora: i centesimi non si perdono tra più pagamenti.
      const finora = F.tondo(x.ritenuta * pagate[x.id] / x.totale), q = finora - (usate[x.id] || 0); usate[x.id] = finora;
      if (!m.data.startsWith(anno + '-')) continue;
      const k = m.data.slice(0, 7) + '|' + x.id, e = g[k] ??= { periodo: m.data.slice(0, 7), fattura: x, pagato: 0, ritenuta: 0 }; e.pagato += m.importo; e.ritenuta += q;
    }
    return Object.values(g).filter(e => e.ritenuta).sort((a, b) => a.periodo.localeCompare(b.periodo));
  }
  // TD28 (San Marino con IVA in fattura) non c'è: l'IVA l'ha già addebitata il fornitore, quindi si registra solo tra gli acquisti.
  const INTEGRAZIONE = /^TD(16|17|18|19)$/;
  // Liquidazione per data di registrazione. acquisti: [{ f, detraibile, sospesa }], vendite: { f, imposta }.
  function liquidazione(anno, periodo, acquisti, vendite, creditoIniziale, acconto = 0) {
    const n = periodo === 'mensile' ? 12 : 4, v = Array.from({ length: n }, (_, i) => ({ i, debito: 0, credito: 0 })), pos = d => Math.floor((+d.slice(5, 7) - 1) / (12 / n));
    for (const x of vendite) if (x.data.startsWith(anno + '-')) v[pos(x.data)].debito += x.imposta;
    for (const x of acquisti) if (x.data.startsWith(anno + '-')) v[pos(x.data)].credito += x.imposta;
    let riporto = creditoIniziale;
    for (const p of v) {
      p.riporto = riporto; p.acconto = p.i === n - 1 ? acconto : 0; const saldo = p.debito - p.credito - riporto - p.acconto;
      // I trimestrali per opzione aggiungono l'1%; il quarto trimestre si chiude con la dichiarazione.
      p.interessi = periodo === 'trimestrale' && saldo > 0 && p.i < 3 ? Math.round(saldo / 100) : 0;
      p.saldo = saldo + p.interessi; riporto = saldo < 0 ? -saldo : 0;
      const mese = String((p.i + 1) * (12 / n)).padStart(2, '0');
      p.entro = periodo === 'mensile' ? versamento(`${anno}-${mese}`) : p.i === 3 ? lavorativo(`${+anno + 1}-03-16`) : p.i === 1 ? versamento(`${anno}-07`) : versamento(`${anno}-${String(+mese + 1).padStart(2, '0')}`);
    }
    return v;
  }
  // Aggiunge mesi senza scavalcare la fine del mese (31/01 + 1 = 28/02).
  function piuMesi(d, n) {
    const [a, m, g] = d.split('-').map(Number), u = new Date(Date.UTC(a, m - 1 + n + 1, 0));
    return new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), Math.min(g, u.getUTCDate()))).toISOString().slice(0, 10);
  }
  function csv(testo) {
    testo = testo.replace(/^\uFEFF/, '');
    // Le prime righe di un estratto conto possono non avere separatori: conta quello presente in almeno metà delle righe.
    const prime = testo.split(/\r?\n/).filter(x => x.trim()).slice(0, 30), sep = [';', '\t'].find(s => prime.filter(r => r.includes(s)).length * 2 >= prime.length && prime.some(r => r.includes(s))) || ',';
    const righe = [[]]; let c = '', q = false;
    for (let i = 0; i < testo.length; i++) {
      const x = testo[i];
      if (q) { if (x === '"') { if (testo[i + 1] === '"') { c += x; i++; } else q = false; } else c += x; }
      else if (x === '"') q = true;
      else if (x === sep) { righe.at(-1).push(c); c = ''; }
      else if (x === '\n') { righe.at(-1).push(c); c = ''; righe.push([]); }
      else if (x !== '\r') c += x;
    }
    righe.at(-1).push(c);
    return righe.filter(r => r.some(v => v.trim()));
  }
  function dataISO(s) {
    s = s.trim();
    const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/), iso = m ? `${m[3]}-${m[2].padStart(2, 0)}-${m[1].padStart(2, 0)}` : s;
    const d = new Date(iso + 'T00:00:00Z');
    return /^\d{4}-\d\d-\d\d$/.test(iso) && !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
  }
  return { tondo: F.tondo, somma, euroInCent, numero, pivaValida, cfValido, parcella, netto, quota, quotaDeducibile, riepilogo, proRata, lavorativo, versamento, ritenute, INTEGRAZIONE, liquidazione, piuMesi, csv, dataISO };
})();
if (typeof module !== 'undefined') module.exports = Calcoli;
