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
        v.speso += n; v.deducibile += Math.round(n * d.pct / 100); if (d.avviso) v.avvisi.add(d.avviso);
      }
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
  function trimestriIVA(anno, fatture) {
    const t = [1, 2, 3, 4].map(n => ({ n, vendite: 0, acquisti: 0 })); let escluse = 0;
    for (const f of fatture) if (f.data.startsWith(anno + '-')) {
      if (/^TD(16|17|18|19|28)$/.test(f.tipo)) { escluse++; continue; }
      t[Math.floor((+f.data.slice(5, 7) - 1) / 3)][f.verso === 'emessa' ? 'vendite' : 'acquisti'] += f.iva;
    }
    return { t, escluse };
  }
  // Aggiunge mesi senza scavalcare la fine del mese (31/01 + 1 = 28/02).
  function piuMesi(d, n) {
    const [a, m, g] = d.split('-').map(Number), u = new Date(Date.UTC(a, m - 1 + n + 1, 0));
    return new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), Math.min(g, u.getUTCDate()))).toISOString().slice(0, 10);
  }
  function csv(testo) {
    testo = testo.replace(/^\uFEFF/, '');
    const prima = testo.split(/\r?\n/)[0], sep = [';', '\t', ','].sort((a, b) => prima.split(b).length - prima.split(a).length)[0];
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
  return { somma, euroInCent, numero, pivaValida, cfValido, parcella, netto, quota, quotaDeducibile, riepilogo, proRata, trimestriIVA, piuMesi, csv, dataISO };
})();
if (typeof module !== 'undefined') module.exports = Calcoli;
