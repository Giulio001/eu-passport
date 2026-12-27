'use strict';
// ---------- Prospetti per la dichiarazione IVA annuale e per quella dei redditi ----------
// Righi letti dai modelli ufficiali del 2026 (anno d'imposta 2025): ogni anno la numerazione può cambiare.
const ANNO_RIGHI = 2025, inEuro = n => F.tondo(n / 100), leggiDati = (c, a, k) => { try { return JSON.parse(daSegnare(c.id, a, k) || '{}'); } catch { return {}; } };
const notaRighi = a => `Righi dei modelli ${ANNO_RIGHI + 1}, anno d’imposta ${ANNO_RIGHI}.${+a === ANNO_RIGHI ? '' : ` Per il ${a} controlla che la numerazione sia rimasta uguale.`} Importi arrotondati all’euro, come nel modello.`;
const ALIQUOTE_VE = { 4: 'VE20', 5: 'VE21', 10: 'VE22', 22: 'VE23' }, ALIQUOTE_VF = { 2: 'VF1', 4: 'VF2', 5: 'VF3', 6.4: 'VF4', 7: 'VF5', 7.3: 'VF6', 7.5: 'VF7', 8.3: 'VF8', 8.5: 'VF9', 8.8: 'VF10', 10: 'VF11', 12.3: 'VF12', 22: 'VF13' };
const VENDITE_ZERO = { 'N2.1': 've34', 'N3.1': 've30_2', 'N3.2': 've30_3', 'N3.3': 've30_4', 'N3.4': 've30_5', 'N3.5': 've31', 'N3.6': 've32', N4: 've33', 'N6.1': 've35_2', 'N6.2': 've35_3', 'N6.3': 've35_4', 'N6.4': 've35_5', 'N6.5': 've35_6', 'N6.6': 've35_7', 'N6.7': 've35_8', 'N6.8': 've35_9' };
const REVERSE = { TD16: 'vj_int', TD17: 'vj3', TD18: 'vj9', TD19: 'vj3' };
// Aliquota di un importo già arrotondato: si cerca quella che ridà la stessa imposta.
const aliquotaDi = (imp, iva) => [22, 10, 4, 5].find(q => Math.abs(imp * q / 100 - iva) <= 1) ?? Math.round(iva / imp * 100);
// La fattura originale in inversione contabile e la sua integrazione sono la stessa operazione: l'imponibile conta una volta.
const integrata = f => /^TD(01|02|03|06|24|25)$/.test(f.tipo) && (X.aliquote.get(f.id) || []).some(q => /^N6/.test(q.natura_iva)) && di('fatture', f.cliente_id).some(x => x.tipo === 'TD16' && !x.annullata && x.controparte_codice === f.controparte_codice && Math.abs(x.imponibile - C.somma((X.aliquote.get(f.id) || []).filter(q => /^N6/.test(q.natura_iva)), q => q.imponibile)) <= 1);
function annualeIVA(c, a) {
  const L = calcolaLiquidazione(c, a), m = leggiDati(c, a, 'quadro-iva'), k = {}, piu = (n, v) => { k[n] = (k[n] || 0) + v; }, ve = {}, vf = {}, note = [], nel = f => !f.annullata && f.registrata.startsWith(a), fa = di('fatture', c.id).filter(nel);
  const vendi = (q, imp, iva, finale) => { const e = ve[q] ??= { i: 0, t: 0 }; e.i += imp; e.t += iva; piu('ve_iva', iva); piu(finale ? 'vt_fin' : 'vt_piva', imp); piu(finale ? 'vt_fin_iva' : 'vt_piva_iva', iva); }, strane = new Set();
  for (const f of fa.filter(f => f.verso === 'emessa')) {
    const finale = !/^\d{11}$/.test((f.controparte_codice || '').replace(/^IT/i, ''));
    for (const q of X.aliquote.get(f.id) || []) {
      if (/^N(1|2\.2)$/.test(q.natura_iva)) continue; if (f.tipo === 'TD26') piu('ve40', q.imponibile);
      if (q.esigibilita === 'S') piu('ve38', q.imponibile); else if (q.aliquota > 0) vendi(q.aliquota, q.imponibile, q.imposta, finale);
      else { const r = VENDITE_ZERO[q.natura_iva] || (/^N3/.test(q.natura_iva) ? 've32' : /^N6/.test(q.natura_iva) ? 've35_x' : 've_x'); piu(r, q.imponibile); if (/_x$/.test(r)) strane.add(q.natura_iva || 'senza natura'); }
    }
  }
  for (const s of di('sanitarie', c.id).filter(s => s.data.startsWith(a))) { if (s.esente) piu('ve33', s.esente); if (s.imponibile) vendi(aliquotaDi(s.imponibile, s.iva), s.imponibile, s.iva, true); }
  for (const x of corrispettivi(c, a)) vendi(aliquotaDi(x.importo - x.iva, x.iva), x.importo - x.iva, x.iva, true);
  const G = n => k[n] || 0, somma = (...v) => v.reduce((t, n) => t + G(n), 0);
  k.ve24 = C.somma(Object.values(ve), e => e.i); k.ve30 = somma('ve30_2', 've30_3', 've30_4', 've30_5'); k.ve35 = somma('ve35_2', 've35_3', 've35_4', 've35_5', 've35_6', 've35_7', 've35_8', 've35_9', 've35_x');
  k.ve50 = somma('ve24', 've30', 've31', 've32', 've33', 've34', 've35', 've38', 've_x') - G('ve40');
  // Solo operazioni esenti, esenti accanto a imponibili (pro-rata) oppure esenti occasionali.
  const modo = !G('ve33') ? 'no' : k.ve50 === G('ve33') ? 'esenti' : m.esenti || (c.dentista ? 'prorata' : 'occasionali'), pro = modo === 'prorata';
  k.vf34 = k.ve50 > 0 ? Math.min(100, Math.max(0, Math.ceil((k.ve50 - G('ve33')) / k.ve50 * 100 - .5 - 1e-9))) : 0;
  const senza = ivaIndetraibile(c) && !pro;
  // Con il pro-rata il codice “indetraibile” proposto in automatico non vale: conta solo quello cambiato a mano.
  for (const f of fa.filter(f => f.verso === 'ricevuta')) {
    const al = X.aliquote.get(f.id) || [], v = associate(f), dd = x => F.IVA[pro && (!x.scelto || x.scelto === x.auto) ? F.codiceIVA(x.r, f.regime_fornitore, x.natura, true) : x.codice].d, lorda = C.somma(v, x => x.r.importo * x.r.aliquota), det = !pro ? ivaDetraibile(f) : lorda ? F.tondo(f.iva * C.somma(v, x => x.r.importo * x.r.aliquota * dd(x) / 100) / lorda) : 0;
    piu('vf27', det); if (REVERSE[f.tipo]) { const r = REVERSE[f.tipo]; piu(r, f.imponibile); piu(r + '_iva', f.iva); if (f.tipo === 'TD18') { piu('vf28_1', f.imponibile); piu('vf28_2', f.iva); } } if (f.tipo === 'TD28') piu('vf28_5', f.imponibile);
    const doppia = integrata(f);
    for (const q of al) {
      if (q.natura_iva === 'N1' || /^N6/.test(q.natura_iva) && doppia) continue; const agev = /^RF(02|19)$/.test(f.regime_fornitore) && !q.aliquota; if (q.natura_iva === 'N2.2' && !/^RF(02|19|21)$/.test(f.regime_fornitore)) continue;
      const mie = v.filter(x => x.r.aliquota === q.aliquota && (q.aliquota || x.r.natura_iva === q.natura_iva)), t = C.somma(mie, x => x.r.importo), parti = mie.length && t ? mie.map(x => ({ n: q.imponibile * x.r.importo / t, d: dd(x), nat: x.natura })) : [{ n: q.imponibile, d: f.iva ? det / f.iva * 100 : 0, nat: '' }];
      for (const p of parti) {
        if (q.aliquota > 0) { const si = p.n * p.d / 100; if (si) vf[q.aliquota] = (vf[q.aliquota] || 0) + si; piu(senza ? 'vf22' : 'vf21', p.n - si); }
        else { piu(agev ? 'vf19' : /^N4/.test(q.natura_iva) ? 'vf18_2' : 'vf18_1', p.n); if (agev && f.regime_fornitore === 'RF19') piu('vf19_2', p.n); }
        piu(/^(beni|piccoli_beni)$/.test(p.nat) ? 'vf29_1' : /^(affitto|affitto_misto|noleggio_auto)$/.test(p.nat) ? 'vf29_2' : /^(materiali|merci|laboratorio)$/.test(p.nat) ? 'vf29_3' : 'vf29_4', p.n);
      }
    }
  }
  k.vf_imp = C.somma(Object.values(vf), n => n); k.vf25 = k.vf_imp + somma('vf18_1', 'vf18_2', 'vf19', 'vf21', 'vf22'); k.vf27 ??= 0;
  k.vf37 = pro ? F.tondo(k.vf27 * k.vf34 / 100) : k.vf27; k.vf71 = k.vf37 + (m.rettifica || 0); k.vj19 = somma('vj_int_iva', 'vj3_iva', 'vj9_iva');
  k.vl1 = G('ve_iva') + k.vj19; k.vl2 = k.vf71; const d = k.vl1 - k.vl2; k.vl3 = Math.max(d, 0); k.vl4 = Math.max(-d, 0); k.vl8 = L.cred; k.vl9 = m.vl9 || 0; k.vl25 = k.vl8 - k.vl9; k.vl22 = m.vl22 || 0;
  // I trimestrali versano il quarto trimestre con la dichiarazione: non è IVA periodica.
  const trim = c.periodo_iva === 'trimestrale', per = c.periodo_iva ? L.v.filter(p => !trim || p.i < 3) : []; k.vl23 = C.somma(per, p => p.interessi); k.vl30_2 = C.somma(per, p => Math.max(p.saldo, 0)) + L.acconto;
  const mancano = per.filter(p => p.saldo > 0 && !daSegnare(c.id, a, 'iva-' + p.i)); k.vl30_3 = m.versato ?? k.vl30_2 - C.somma(mancano, p => p.saldo); k.vl30 = Math.max(k.vl30_2, k.vl30_3);
  const s = k.vl3 + k.vl22 + k.vl23 - k.vl4 - k.vl25; k.vl32 = Math.max(s - k.vl30, 0); k.vl33 = s - k.vl30 < 0 ? Math.max(k.vl30_3 - s, 0) : 0; k.vl36 = trim ? Math.round(k.vl32 / 100) : 0; k.vl38 = k.vl32 + k.vl36;
  if (strane.size) note.push(`Vendite con natura IVA ${[...strane].join(', ')}: il rigo va scelto a mano. Sono comunque nel volume d’affari.`);
  for (const q of Object.keys(ve)) if (!ALIQUOTE_VE[q]) note.push(`Vendite con aliquota ${pct(q)}: non c’è un rigo per questa aliquota, controlla i documenti.`);
  for (const q of Object.keys(vf)) if (!ALIQUOTE_VF[q]) note.push(`Acquisti con aliquota ${pct(q)}: non c’è un rigo per questa aliquota, controlla i documenti.`);
  if (modo === 'esenti') note.push('Ci sono solo operazioni esenti: di norma la dichiarazione IVA annuale non va presentata. Fa eccezione, per esempio, chi ha integrazioni di fatture estere o in inversione contabile.');
  if (pro) note.push(`Ci sono operazioni esenti e imponibili: l’IVA sugli acquisti è detratta al ${k.vf34}% (pro-rata). Le liquidazioni del programma non lo applicano: se quelle imponibili sono occasionali o hai scelto la dispensa per le operazioni esenti, cambialo in “Completa i dati”.`);
  if (modo === 'occasionali') note.push(`Ci sono operazioni esenti per ${euro(G('ve33'))}, trattate come occasionali o accessorie. Se fanno parte dell’attività serve il pro-rata: cambialo in “Completa i dati”.`);
  if (m.versato == null && mancano.length) note.push(`${mancano.map(p => nomePeriodo(c, p.i)).join(', ')}: IVA non segnata come versata. In VL30 campo 3 non è compresa.`);
  if (fa.some(f => f.tipo === 'TD16')) note.push('Per le inversioni contabili interne scegli il rigo tra VJ6 e VJ17 in base all’operazione: per pulizie e impianti è VJ16.');
  if (fa.some(f => f.verso === 'ricevuta' && !integrata(f) && (X.aliquote.get(f.id) || []).some(q => /^N6/.test(q.natura_iva)))) note.push('Ci sono fatture in inversione contabile senza integrazione: manca la loro IVA in VJ e in VF.');
  if (G('ve30_3') || G('vf28_1')) note.push('Ci sono operazioni intracomunitarie: controlla anche gli elenchi Intrastat.');
  const daAss = fa.filter(daAssociare).length; if (daAss) note.push(`${daAss === 1 ? 'Una fattura ha' : daAss + ' fatture hanno'} righe da associare: la detrazione è provvisoria.`);
  for (const [re, t] of [[/differita/, 'con IVA a esigibilità differita: l’IVA è contata alla registrazione'], [/termine per detrarre/, 'oltre il termine per detrarre l’IVA'], [/nessuna fattura/, '']]) { const v = L.avvisi.filter(x => re.test(x)); if (v.length < 3 || !t) note.push(...v); else note.push(`${v.length} fatture ${t}. L’elenco è in Registri IVA.`); }
  if (a === oggi().slice(0, 4)) note.unshift(`Il ${a} non è finito: il prospetto usa solo i dati registrati finora.`);
  return { k, ve, vf, modo, trim, note, m, L };
}
// Righe del prospetto: [quadro, rigo, descrizione, imponibile, imposta, è un totale]. I totali si rifanno sugli importi arrotondati, come nel modello.
function righeIVA(c, a, A = annualeIVA(c, a)) {
  const { k, ve, vf } = A, e = n => inEuro(k[n] || 0), v = [], r = (q, g, t, i, x, tot) => { if (tot || i || x) v.push([q, g, t, i, x, tot]); };
  let i = 0, t = 0; for (const q of Object.keys(ve).sort((x, y) => x - y)) { const n = inEuro(ve[q].i), x = F.tondo(n * q / 100); i += n; t += x; r('VE', ALIQUOTE_VE[q] || 'VE', `Operazioni imponibili al ${pct(q)}`, n, x); }
  const ve26 = e('ve_iva'); r('VE', 'VE24', 'Totale imponibile e imposta', i, t, 1); r('VE', 'VE25', 'Variazioni e arrotondamenti d’imposta', null, ve26 - t); r('VE', 'VE26', 'Totale IVA sulle operazioni imponibili', null, ve26, 1);
  let vol = i; const altra = (g, t, n) => { const x = e(n); vol += x; r('VE', g, t, x, null); };
  altra('VE30', 'Esportazioni e altre operazioni non imponibili', 've30'); for (const [n, t] of [[2, 'di cui esportazioni'], [3, 'di cui cessioni intracomunitarie'], [4, 'di cui cessioni verso San Marino'], [5, 'di cui operazioni assimilate']]) r('VE', `VE30 c. ${n}`, t, e('ve30_' + n), null);
  altra('VE31', 'Non imponibili con dichiarazione di intento', 've31'); altra('VE32', 'Altre operazioni non imponibili', 've32'); altra('VE33', 'Operazioni esenti', 've33'); altra('VE34', 'Operazioni non soggette per territorialità', 've34'); altra('VE35', 'Operazioni in inversione contabile', 've35');
  for (const [n, t] of [[2, 'di cui rottami'], [3, 'di cui oro e argento'], [4, 'di cui subappalto edile'], [5, 'di cui fabbricati'], [6, 'di cui telefoni cellulari'], [7, 'di cui prodotti elettronici'], [8, 'di cui pulizie, impianti e completamento di edifici'], [9, 'di cui settore energetico']]) r('VE', `VE35 c. ${n}`, t, e('ve35_' + n), null);
  altra('VE38', 'Operazioni con scissione dei pagamenti', 've38'); altra('VE', 'Altre operazioni, rigo da scegliere', 've_x'); r('VE', 'VE40', 'Meno: cessioni di beni ammortizzabili', e('ve40'), null); vol -= e('ve40'); r('VE', 'VE50', 'Volume d’affari', vol, null, 1);
  if (k.vj19 || k.vj3 || k.vj9 || k.vj_int) { r('VJ', 'VJ3', 'Acquisti da soggetti non residenti', e('vj3'), e('vj3_iva')); r('VJ', 'VJ6–VJ17', 'Inversione contabile interna, secondo il tipo', e('vj_int'), e('vj_int_iva')); r('VJ', 'VJ9', 'Acquisti intracomunitari di beni', e('vj9'), e('vj9_iva')); }
  const vj19 = e('vj3_iva') + e('vj_int_iva') + e('vj9_iva'); if (vj19) r('VJ', 'VJ19', 'Totale imposta', null, vj19, 1);
  let ai = 0, at = 0; for (const q of Object.keys(vf).sort((x, y) => x - y)) { const n = inEuro(vf[q]), x = F.tondo(n * q / 100); ai += n; at += x; r('VF', ALIQUOTE_VF[q] || 'VF', `Acquisti con IVA detraibile al ${pct(q)}`, n, x); }
  for (const [g, t, n] of [['VF18 c. 1', 'Acquisti non imponibili o non soggetti', 'vf18_1'], ['VF18 c. 2', 'Acquisti esenti', 'vf18_2'], ['VF19 c. 1', 'Acquisti da forfettari e regimi agevolati', 'vf19']]) { ai += e(n); r('VF', g, t, e(n), null); }
  r('VF', 'VF19 c. 2', 'di cui da forfettari', e('vf19_2'), null); for (const [g, t, n] of [['VF21', 'Acquisti con detrazione esclusa o ridotta', 'vf21'], ['VF22', 'Acquisti senza detrazione, per operazioni esenti', 'vf22']]) { ai += e(n); r('VF', g, t, e(n), null); }
  const vf27 = e('vf27'); r('VF', 'VF25', 'Totale acquisti e imposta', ai, at, 1); r('VF', 'VF26', 'Variazioni e arrotondamenti d’imposta', null, vf27 - at); r('VF', 'VF27', 'Totale IVA sugli acquisti', null, vf27, 1);
  r('VF', 'VF28 c. 1–2', 'Acquisti intracomunitari', e('vf28_1'), e('vf28_2')); r('VF', 'VF28 c. 5', 'Acquisti da San Marino con IVA', e('vf28_5'), null);
  const p1 = e('vf29_1'), p2 = e('vf29_2'), p3 = e('vf29_3'); r('VF', 'VF29 c. 1', 'di VF25: beni ammortizzabili', p1, null); r('VF', 'VF29 c. 2', 'di VF25: beni in affitto, noleggio o leasing', p2, null); r('VF', 'VF29 c. 3', 'di VF25: merci e materiali', p3, null); r('VF', 'VF29 c. 4', 'di VF25: altri acquisti', ai - p1 - p2 - p3, null);
  const vf37 = A.modo === 'prorata' ? F.tondo(vf27 * k.vf34 / 100) : vf27; if (A.modo === 'prorata') { r('VF', 'VF34 c. 9', 'Percentuale di detrazione (pro-rata)', null, `${k.vf34}%`, 1); r('VF', 'VF37', 'IVA ammessa in detrazione', null, vf37, 1); }
  const rett = inEuro(A.m.rettifica || 0); r('VF', 'VF70', 'Rettifiche della detrazione', null, rett); const vl2 = vf37 + rett; r('VF', 'VF71', 'IVA ammessa in detrazione', null, vl2, 1);
  const vl1 = ve26 + vj19, d = vl1 - vl2; r('VL', 'VL1', 'IVA a debito', null, vl1, 1); r('VL', 'VL2', 'IVA detraibile', null, vl2, 1); r('VL', d >= 0 ? 'VL3' : 'VL4', d >= 0 ? 'Imposta dovuta' : 'Imposta a credito', null, Math.abs(d), 1);
  r('VL', 'VL8 c. 1', 'Credito dell’anno prima', null, e('vl8')); r('VL', 'VL9', 'Credito usato in F24', null, e('vl9')); r('VL', 'VL22', 'Credito dei primi tre trimestri usato in F24', null, e('vl22')); r('VL', 'VL23', 'Interessi delle liquidazioni trimestrali', null, e('vl23')); const vl25 = e('vl8') - e('vl9'); r('VL', 'VL25', 'Eccedenza di credito dell’anno prima', null, vl25);
  r('VL', 'VL30 c. 1', 'Ammontare IVA periodica', null, e('vl30')); r('VL', 'VL30 c. 2', 'IVA periodica dovuta, con l’acconto', null, e('vl30_2')); r('VL', 'VL30 c. 3', 'IVA periodica versata', null, e('vl30_3'));
  const s = d + e('vl22') + e('vl23') - vl25, f = s - e('vl30'); if (f > 0) { const int = A.trim ? F.tondo(f / 100) : 0; r('VL', 'VL32', 'IVA a debito', null, f, 1); r('VL', 'VL36', 'Interessi in sede di dichiarazione', null, int); r('VL', 'VL38', 'Totale IVA dovuta, da riportare in VX1', null, f + int, 1); } else { const cr = f < 0 ? Math.max(e('vl30_3') - s, 0) : 0; r('VL', 'VL33', 'IVA a credito', null, cr, 1); r('VL', 'VL39', 'Totale IVA a credito, da riportare in VX2', null, cr, 1); }
  if (i) { r('VT', 'VT1 c. 3–4', 'Operazioni verso consumatori finali', e('vt_fin'), e('vt_fin_iva')); r('VT', 'VT1 c. 5–6', 'Operazioni verso partite IVA', i - e('vt_fin'), ve26 - e('vt_fin_iva')); } return v;
}
const QUADRI = { VE: 'Quadro VE: vendite', VJ: 'Quadro VJ: inversione contabile', VF: 'Quadro VF: acquisti e detrazione', VL: 'Quadro VL: risultato dell’anno', VT: 'Quadro VT: a chi hai venduto' }, interi = n => n == null ? '' : typeof n === 'string' ? n : n.toLocaleString('it-IT', { useGrouping: 'always' });
const avvisoNote = v => v.length ? `<div class="avviso" style="margin:14px 0"><b>Da controllare</b><br>${v.map(esc).join('<br>')}</div>` : '';
conti.quadroiva = function (c, a) {
  if (c.regime === 'forfettario') return blocco('Dichiarazione IVA', '<p>Chi è nel regime forfettario non presenta la dichiarazione IVA annuale.</p>');
  const A = annualeIVA(c, a), v = righeIVA(c, a, A), q = [...new Set(v.map(x => x[0]))];
  return blocco(`Dati per la dichiarazione IVA ${a}`, `<p class="solo-stampa">${esc(c.nome)}</p><p class="tenue">${notaRighi(a)} È un prospetto di lavoro: la dichiarazione si compila e si invia con il tuo programma fiscale.</p>${avvisoNote(A.note)}`
    + q.map(k => `<h3>${QUADRI[k]}</h3>${tabella(['Rigo', 'Descrizione', '>Imponibile', '>Imposta'], v.filter(x => x[0] === k).map(([, g, t, i, x, tot]) => `<tr${tot ? ' class="tot"' : ''}><td class="data">${g}</td><td>${esc(t)}</td><td class="num">${interi(i)}</td><td class="num">${interi(x)}</td></tr>`))}`).join(''),
    bt('datiIVA', 'Completa i dati', `${c.id}|${a}`) + bt('xlsProspetto', 'Excel', `quadroiva|${c.id}|${a}`) + '<button data-az="stampa">Stampa</button>');
};
fogli.quadroiva = (c, a) => c.regime === 'forfettario' ? [] : [['Quadro', 'Rigo', 'Descrizione', 'Imponibile', 'Imposta'], ...righeIVA(c, a).map(([q, g, t, i, x]) => [q, g, t, i == null ? '' : E(i * 100), x == null ? '' : typeof x === 'string' ? x : E(x * 100)])];
function formDatiIVA(k) {
  const [id, a] = k.split('|'), c = cl(+id), A = annualeIVA(c, a);
  modulo({ titolo: `Completa i dati IVA ${a}`, intro: 'Sono le informazioni che il programma non può ricavare dai registri. Lascia vuoto quello che non serve.', valori: { ...A.m, esenti: A.m.esenti || '' }, campi: [
    ...(A.k.ve33 && A.modo !== 'esenti' ? [{ k: 'esenti', l: 'Operazioni esenti insieme a quelle con IVA', t: 'select', largo: true, opt: [['', `Automatico: ${c.dentista ? 'pro-rata' : 'esenti occasionali'}`], ['prorata', 'Fanno parte dell’attività: uso il pro-rata'], ['occasionali', c.dentista ? 'Una delle due è occasionale: nessun pro-rata' : 'Sono occasionali o accessorie: nessun pro-rata']] }] : []),
    { k: 'vl9', l: 'Credito dell’anno prima usato in F24', t: 'euro', aiuto: 'Rigo VL9' }, { k: 'vl22', l: 'Credito dei primi tre trimestri usato in F24', t: 'euro', aiuto: 'Rigo VL22' },
    { k: 'versato', l: 'IVA periodica versata', t: 'euro', aiuto: `Rigo VL30 campo 3. Vuoto: ${euro(A.k.vl30_2 - C.somma(A.L.v.filter(p => (!A.trim || p.i < 3) && p.saldo > 0 && !daSegnare(c.id, a, 'iva-' + p.i)), p => p.saldo))}, dai versamenti segnati` }, { k: 'rettifica', l: 'Rettifiche della detrazione', t: 'euro', aiuto: 'Rigo VF70, con il segno meno se riducono la detrazione' }],
    async salva(v) { if (v.vl9 > A.k.vl8) throw Error('Il credito usato in F24 supera quello dell’anno prima.'); if ([v.vl9, v.vl22, v.versato].some(n => n < 0)) throw Error('Questi importi non possono essere negativi.'); const x = Object.fromEntries(Object.entries(v).filter(([, n]) => n != null && n !== '')); await api('POST', 'parametro', { cliente_id: c.id, anno: a, chiave: 'quadro-iva', valore: Object.keys(x).length ? JSON.stringify(x) : '' }); await ricarica('Dati salvati'); } });
}

// ---------- Redditi: quadro RE dei professionisti, quadro LM dei forfettari ----------
const RIGHI_RE = { RE7: 'Ammortamenti e beni fino a 516,46 €', RE8: 'Leasing di beni mobili', RE9: 'Noleggi e affitto di beni mobili', RE10: 'Spese per gli immobili', RE10A: 'Beni immateriali', RE11: 'Dipendenti e assimilati', RE12: 'Compensi a terzi per l’attività', RE13: 'Interessi passivi', RE14: 'Consumi: telefono ed energia', RE15: 'Alberghi e ristoranti', RE16: 'Rappresentanza', RE17: 'Convegni e corsi', RE19: 'Altre spese documentate' };
const RIGO_COSTO = { piccoli_beni: 'RE7', noleggio_auto: 'RE9', affitto: 'RE10', affitto_misto: 'RE10', utenze_miste: 'RE10', utenze: 'RE14', telefono: 'RE14', personale: 'RE11', collaboratori: 'RE12', laboratorio: 'RE12', interessi: 'RE13', vitto: 'RE15', rappresentanza: 'RE16', formazione: 'RE17' };
const rigoDi = (scelti, k) => RIGHI_RE[scelti[k]] ? scelti[k] : RIGO_COSTO[k] || 'RE19';
function annualeRE(c, a) {
  const r = C.riepilogo(a, di('sanitarie', c.id), di('movimenti', c.id), di('cespiti', c.id), ctx(c)), m = leggiDati(c, a, 'quadro-re'), scelti = leggiDati(c, '0000', 'righi-re'), k = {}, note = [], voci = [];
  const altri = C.somma(di('movimenti', c.id).filter(x => x.verso === 'entrata' && !x.fattura_id && x.data.startsWith(a) && x.categoria !== F.PERSONALI && !F.NATURE[x.categoria]?.fuori && /rimbors|altre entrate|contribut|risarc/i.test(x.categoria)), x => x.importo - x.iva);
  k.RE2 = r.pazienti + r.altre - altri; k.RE3 = altri; k.RE4 = m.re4 || 0; k.RE5 = m.re5 || 0; k.RE6 = k.RE2 + k.RE3 + k.RE4 + k.RE5;
  for (const [n, v] of Object.entries(r.voci)) { const g = rigoDi(scelti, n); k[g] = (k[g] || 0) + v.deducibile; voci.push({ n, g, speso: v.speso, ded: v.deducibile }); for (const x of v.avvisi) note.push(`${nomeNatura(n)}: ${x}`); }
  k.RE7 = (k.RE7 || 0) + r.ammortamenti; k.RE18 = m.re18 || 0; k.RE20 = C.somma([...Object.keys(RIGHI_RE), 'RE18'], g => k[g] || 0); k.RE21 = k.RE6 - k.RE20; k.RE23 = k.RE21; k.RE24 = Math.min(m.re24 || 0, Math.max(k.RE23, 0)); k.RE25 = k.RE23 - k.RE24;
  k.RE26 = m.re26 ?? risultatoStima(c, a, sceltaStima(c, a)).ritenute; const con = r.escluse.contributi;
  if (r.voci.imu?.deducibile) note.push(`IMU dell’immobile strumentale: ${euro(r.voci.imu.deducibile)} vanno scritti anche in RE19 colonna 3.`);
  if (r.voci.noleggio_auto) note.push('Noleggio o leasing auto: se è un leasing sposta la voce in RE8 e controlla il limite sul costo dell’auto.');
  if (r.voci.utenze) note.push('Utenze: le istruzioni mettono l’energia elettrica in RE14 e il riscaldamento in RE10. Se servono divisi, usa due voci di costo.');
  if (r.voci.formazione) note.push('Corsi e convegni: alberghi e pasti vanno in RE17 colonna 1, ridotti al 75%. Controlla che non siano entrati per intero.');
  if (a === oggi().slice(0, 4)) note.unshift(`Il ${a} non è finito: il prospetto usa solo i dati registrati finora.`);
  return { k, note, voci, m, r, contributi: con ? Math.max(0, con.uscite - con.entrate) : 0 };
}
function righeRE(c, a, R = annualeRE(c, a)) {
  const e = g => inEuro(R.k[g] || 0), v = [], r = (g, t, n, tot) => { if (tot || n) v.push([g, t, n, tot]); };
  r('RE2 c. 2', 'Compensi dell’attività', e('RE2'), 1); r('RE3', 'Altre somme ricevute', e('RE3')); r('RE4', 'Plusvalenze', e('RE4')); r('RE5 c. 2', 'Compensi non annotati, anche per gli ISA', e('RE5')); const t6 = e('RE2') + e('RE3') + e('RE4') + e('RE5'); r('RE6', 'Totale compensi', t6, 1);
  const COL = { RE7: ' c. 2', RE8: ' c. 2', RE11: ' c. 3', RE16: ' c. 3', RE17: ' c. 4', RE19: ' c. 4' }; let t20 = 0; for (const [g, t] of Object.entries(RIGHI_RE)) { if (g === 'RE19') { t20 += e('RE18'); r('RE18', 'Minusvalenze', e('RE18')); } t20 += e(g); r(g + (COL[g] || ''), t, e(g)); }
  const d = t6 - t20, p = Math.min(e('RE24'), Math.max(d, 0)); r('RE20', 'Totale spese', t20, 1); r('RE21 c. 5', 'Differenza', d, 1); r('RE23', d < 0 ? 'Perdita dell’attività' : 'Reddito dell’attività', d, 1); r('RE24', 'Perdite degli anni prima', p); r('RE25', 'Reddito o perdita da riportare in RN', d - p, 1); r('RE26', 'Ritenute d’acconto subite', e('RE26'), 1); return v;
}
function righeLM(c, a) {
  const r = C.riepilogo(a, di('sanitarie', c.id), di('movimenti', c.id), [], ctx(c)), s = sceltaStima(c, a), con = r.escluse.contributi, inc = inEuro(r.pazienti + r.altre), lordo = F.tondo(inc * (s.coefficiente || 0) / 100), ver = inEuro(s.versati ?? (con ? Math.max(0, con.uscite - con.entrate) : 0)), ded = Math.min(ver, Math.max(lordo, 0)), al = F.regola(s.nuovo ? 'forf_nuovi' : 'forf_imposta', a, regole());
  return [['LM22 c. 2', 'Coefficiente di redditività', `${pct(s.coefficiente || 0)}`], ['LM22 c. 3', 'Incassi dell’anno', inc], ['LM34 c. 3', 'Reddito lordo', lordo, 1], ['LM35 c. 1', 'Contributi previdenziali versati', ver], ['LM35 c. 2', 'Contributi dedotti', ded], ['LM36', 'Reddito netto', lordo - ded, 1], ['LM38', 'Reddito soggetto a imposta, senza perdite precedenti', lordo - ded, 1], ['LM39', `Imposta sostitutiva al ${pct(al)}`, F.tondo((lordo - ded) * al / 100), 1], ...(ver > ded ? [['LM49', 'Contributi in eccesso, da dedurre dagli altri redditi', ver - ded]] : [])];
}
const tipoRedditi = c => c.regime === 'forfettario' && c.tipo !== 'societa_capitali' ? 'LM' : professionista(c) && c.regime !== 'ordinaria' ? 'RE' : '';
conti.quadrored = function (c, a) {
  const tipo = tipoRedditi(c), soci = c.tipo === 'societa_persone', righe = v => tabella(['Rigo', 'Descrizione', '>Importo'], v.map(([g, t, n, tot]) => `<tr${tot ? ' class="tot"' : ''}><td class="data">${g}</td><td>${esc(t)}</td><td class="num">${interi(n)}</td></tr>`));
  if (!tipo) return blocco('Dichiarazione dei redditi', `<p>Questo prospetto è per i professionisti e per i forfettari. Per ${c.regime === 'ordinaria' ? 'chi è in contabilità ordinaria' : 'le imprese'} si parte dal ${c.regime === 'ordinaria' || c.tipo === 'societa_capitali' ? 'bilancio' : 'riepilogo'} e dalla stima delle imposte.</p>${c.regime === 'ordinaria' || c.tipo === 'societa_capitali' ? bt('scheda', 'Apri il bilancio', 'bilancio') : bt('scheda', 'Apri il riepilogo', 'riepilogo')}${bt('scheda', 'Apri le imposte', 'imposte')}`);
  const intro = `<p class="solo-stampa">${esc(c.nome)}</p><p class="tenue">${notaRighi(a)} È un prospetto di lavoro: la dichiarazione si compila e si invia con il tuo programma fiscale.</p>`, az = bt('xlsProspetto', 'Excel', `quadrored|${c.id}|${a}`) + '<button data-az="stampa">Stampa</button>';
  if (tipo === 'LM') { const s = sceltaStima(c, a), n = []; if (a === oggi().slice(0, 4)) n.push(`Il ${a} non è finito: il prospetto usa solo i dati registrati finora.`); if (!s.coefficiente) n.push('Manca il coefficiente di redditività: indicalo in Imposte, “Dati per la stima”.'); return blocco(`Dati per il quadro LM, anno ${a}`, intro + avvisoNote(n) + righe(righeLM(c, a)), bt('datiStima', 'Dati per la stima', `${c.id}|${a}`) + az); }
  const R = annualeRE(c, a), nd = C.somma(R.voci, x => x.speso - x.ded); if (soci) R.note.unshift('Società e studi associati usano un altro modello: controlla la numerazione dei righi. Il reddito va poi diviso tra i soci.');
  return blocco(`Dati per il quadro RE, anno ${a}`, intro + avvisoNote(R.note) + righe(righeRE(c, a, R)) + (R.contributi ? `<p>Contributi previdenziali pagati: <b>${euro(R.contributi)}</b>. Non entrano nel quadro RE: si deducono dal reddito complessivo, nel quadro RP.</p>` : ''), bt('datiRE', 'Completa i dati', `${c.id}|${a}`) + az)
    + blocco('Da dove vengono i costi', '<p class="tenue">Il rigo è proposto dalla natura del costo. Puoi cambiarlo: la scelta vale per questo cliente anche negli anni dopo.</p>' + tabella(['Voce', '>Speso', '>Deducibile', 'Rigo'], [...R.voci.sort((x, y) => y.ded - x.ded).map(x => `<tr><td>${esc(nomeVoce(x.n))}</td><td class="num">${euro(x.speso)}</td><td class="num">${euro(x.ded)}</td><td><select data-rigo="${esc(x.n)}" data-cliente="${c.id}" class="non-stampa" aria-label="Rigo per ${esc(nomeNatura(x.n))}">${Object.keys(RIGHI_RE).map(g => `<option ${g === x.g ? 'selected' : ''}>${g}</option>`).join('')}</select><span class="solo-stampa">${x.g}</span></td></tr>`), ...(R.r.ammortamenti ? [`<tr><td>Ammortamenti dei beni strumentali</td><td class="num"></td><td class="num">${euro(R.r.ammortamenti)}</td><td>RE7</td></tr>`] : []), `<tr class="tot"><td>Totale</td><td class="num">${euro(C.somma(R.voci, x => x.speso))}</td><td class="num">${euro(C.somma(R.voci, x => x.ded) + R.r.ammortamenti)}</td><td></td></tr>`], 'Nessun costo registrato nell’anno.') + (nd > 0 ? `<p class="tenue">Costi non dedotti: ${euro(nd)}.</p>` : ''));
};
fogli.quadrored = (c, a) => { const t = tipoRedditi(c); return t ? [['Rigo', 'Descrizione', 'Importo'], ...(t === 'LM' ? righeLM(c, a) : righeRE(c, a)).map(([g, d, n]) => [g, d, typeof n === 'string' ? n : E(n * 100)])] : []; };
function formDatiRE(k) {
  const [id, a] = k.split('|'), c = cl(+id), m = leggiDati(c, a, 'quadro-re');
  modulo({ titolo: `Completa i dati del quadro RE ${a}`, intro: 'Sono gli importi che il programma non può ricavare dalle registrazioni. Lascia vuoto quello che non serve.', valori: m, campi: [{ k: 're4', l: 'Plusvalenze', t: 'euro', aiuto: 'Rigo RE4: vendita di beni strumentali sopra il loro valore residuo' }, { k: 're18', l: 'Minusvalenze', t: 'euro', aiuto: 'Rigo RE18' }, { k: 're5', l: 'Compensi non annotati', t: 'euro', aiuto: 'Rigo RE5, anche per migliorare gli ISA' }, { k: 're24', l: 'Perdite degli anni prima', t: 'euro', aiuto: 'Rigo RE24, usate fino al reddito dell’anno' }, { k: 're26', l: 'Ritenute subite', t: 'euro', aiuto: 'Vuoto: le leggo dalle fatture incassate' }],
    async salva(v) { if (Object.values(v).some(n => n < 0)) throw Error('Scrivi importi senza il segno meno.'); const x = Object.fromEntries(Object.entries(v).filter(([, n]) => n != null)); await api('POST', 'parametro', { cliente_id: c.id, anno: a, chiave: 'quadro-re', valore: Object.keys(x).length ? JSON.stringify(x) : '' }); await ricarica('Dati salvati'); } });
}
document.addEventListener('change', async e => {
  const n = e.target.dataset?.rigo; if (!n) return; const c = cl(+e.target.dataset.cliente), v = leggiDati(c, '0000', 'righi-re'); if (e.target.value === (RIGO_COSTO[n] || 'RE19')) delete v[n]; else v[n] = e.target.value;
  try { await api('POST', 'parametro', { cliente_id: c.id, anno: '0000', chiave: 'righi-re', valore: Object.keys(v).length ? JSON.stringify(v) : '' }); await ricarica('Rigo cambiato'); $(`[data-rigo="${CSS.escape(n)}"]`)?.focus(); } catch (x) { messaggio(x.message, 1); disegna(); }
});
Object.assign(azioni, { datiIVA: formDatiIVA, datiRE: formDatiRE, xlsProspetto: k => { const [f, id, a] = k.split('|'), c = cl(+id), n = f === 'quadroiva' ? 'Dichiarazione IVA' : 'Dichiarazione redditi'; return scaricaExcel(`${n} ${c.nome} ${a}`, [[n, fogli[f](c, a)]]); } });
