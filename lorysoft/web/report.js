// Pagina "KPI e report": indicatori e grafici calcolati dai dati del programma.
const BLU = '#2a78d6', ARANCIO = '#eb6834';
const breve = c => { const e = c / 100; return Math.abs(e) >= 10000 ? (e / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' mila' : e.toLocaleString('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' }); };

// Riquadro con numero e confronto con lo stesso periodo dell'anno prima. bene: +1 se crescere è positivo, -1 se è negativo.
function kpi(nome, valore, ora, prima, bene, nota = '') {
  const d = prima > 0 ? Math.round((ora - prima) / prima * 1000) / 10 : null;
  return `<div class="kpi"><span>${esc(nome)}</span><strong>${esc(valore)}</strong>${d == null ? '' : `<small class="${d === 0 ? '' : d * bene > 0 ? 'su' : 'giu'}">${d > 0 ? '▲ +' : d < 0 ? '▼ ' : ''}${d.toLocaleString('it-IT')}% sullo stesso periodo dell’anno prima</small>`}${nota ? `<small>${esc(nota)}</small>` : ''}</div>`;
}
// Tacche tonde che comprendono sempre lo zero, anche con valori negativi.
function scala(min, max, intero) {
  min = Math.min(0, min); max = Math.max(0, max); if (min === max) max = intero ? 4 : 100;
  const g = (max - min) / 4, p = 10 ** Math.floor(Math.log10(g)); let passo = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= g * .999); if (intero) passo = Math.max(1, Math.ceil(passo));
  const da = Math.floor(min / passo + 1e-9), a = Math.ceil(max / passo - 1e-9); return Array.from({ length: a - da + 1 }, (_, i) => (da + i) * passo);
}
const GRIGIO = '#7d8b88', quota = (n, t) => t > 0 ? (n / t * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%' : '—', intero = v => String(v);
// Registrazioni dietro a ogni numero: il clic su un grafico apre l'elenco.
let dettagliRep = [];
const dett = (titolo, righe) => righe.length ? dettagliRep.push({ titolo, righe }) - 1 : -1, apre = i => i >= 0 ? ` data-az="repDett" data-id="${i}"` : '';
// linee: true per l'andamento, false per le colonne. serie: { n: nome, v: valori (null = mese futuro), c: colore, d: dettagli }.
function grafico(titolo, serie, mesi, { linee = false, formato = euro } = {}) {
  if (mesi.length < 2) return '';
  const L = 760, A = 280, sx = 66, giu = 28, su = 12, h = A - giu - su, conta = formato === intero, t = scala(Math.min(...serie.flatMap(s => s.v)), Math.max(...serie.flatMap(s => s.v)), conta), min = t[0], max = t.at(-1), passo = (L - sx) / mesi.length, w = serie.length > 1 ? 18 : 24;
  const y = v => su + (max - v) / (max - min) * h, cx = i => sx + (i + .5) * passo;
  const barra = (x, v, c) => { if (!v) return ''; const z = y(0), a = y(v), r = Math.min(4, Math.abs(z - a)), s = v > 0 ? 1 : -1; return `<path fill="${c}" d="M${x} ${z}V${a + s * r}q0 ${-s * r} ${r} ${-s * r}h${w - 2 * r}q${r} 0 ${r} ${s * r}V${z}z"/>`; };
  const griglia = t.map(v => `<line x1="${sx}" x2="${L}" y1="${y(v)}" y2="${y(v)}" stroke="${Math.abs(v) > 1e-9 ? '#e3e8e6' : '#9aa8a5'}"/><text x="${sx - 8}" y="${y(v) + 5}" text-anchor="end">${conta ? v : breve(v)}</text>`).join('');
  const segni = linee ? serie.map(s => { const pt = s.v.map((v, i) => v == null ? null : [cx(i), y(v)]).filter(Boolean); return pt.length ? `<path fill="none" stroke="${s.c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" d="M${pt.map(p => p.join(' ')).join('L')}"/><circle cx="${pt.at(-1)[0]}" cy="${pt.at(-1)[1]}" r="4" fill="${s.c}" stroke="#fff" stroke-width="2"/>` : ''; }).join('') : '';
  const bande = mesi.map((k, i) => { const m = MESI[k].slice(0, 3), x0 = sx + i * passo, x = x0 + (passo - serie.length * w - (serie.length - 1) * 2) / 2, testo = `${MESI[k]}\n` + serie.filter(s => s.v[i] != null).map(s => `${s.n}: ${formato(s.v[i])}`).join('\n'), id = dett(`${titolo}: ${MESI[k]}`, serie.flatMap(s => s.d?.[i] || []));
    return `<g class="banda" tabindex="0" role="${id >= 0 ? 'button' : 'img'}" aria-label="${esc(testo.replace(/\n/g, ', '))}" data-suggerimento="${esc(testo)}"${apre(id)}><rect x="${x0}" y="${su}" width="${passo}" height="${h + giu}" fill="transparent"/>${linee ? '' : serie.map((s, j) => barra(x + j * (w + 2), s.v[i], s.c)).join('')}<text x="${cx(i)}" y="${A - 8}" text-anchor="middle">${m}</text></g>`; }).join('');
  return `<figure><div class="grafico"><svg viewBox="0 0 ${L} ${A}" role="group" aria-label="${esc(titolo)}">${griglia}${bande}<g pointer-events="none">${segni}</g></svg></div>${serie.length > 1 ? `<figcaption>${serie.map(s => `<span><i style="background:${s.c}"></i>${esc(s.n)}</span>`).join('')}</figcaption>` : ''}</figure>
    <details><summary>Mostra i dati in tabella</summary>${tabella(['Mese', ...serie.map(s => '>' + s.n)], [...mesi.map((k, i) => `<tr><td>${MESI[k]}</td>${serie.map(s => `<td class="num">${s.v[i] == null ? '—' : formato(s.v[i])}</td>`).join('')}</tr>`), ...(linee ? [] : [`<tr class="tot"><td>Totale</td>${serie.map(s => `<td class="num">${formato(C.somma(s.v, v => v))}</td>`).join('')}</tr>`])])}</details>`;
}
// voci: { n: nome, v: valore, t: suggerimento, d: registrazioni, altre: true per la somma delle voci minori }.
function barre(voci, formato = euro, titolo = '', colore = BLU) {
  const max = Math.max(...voci.map(v => v.v), 1);
  return `<div class="barre">${voci.map(v => { const id = dett((titolo ? titolo + ': ' : '') + v.n, v.d || []); return `<div tabindex="0"${id >= 0 ? ' role="button"' : ''}${apre(id)} data-suggerimento="${esc(v.t || `${v.n}\n${formato(v.v)}`)}"><span>${esc(v.n)}</span><div><i style="width:${Math.max(0, v.v) / max * 100}%;background:${v.altre ? GRIGIO : colore}"></i></div><b>${esc(formato(v.v))}</b></div>`; }).join('')}</div>`;
}
const prime = (voci, n = 10) => { voci = voci.filter(v => v.v > 0).sort((a, b) => b.v - a.v); const r = voci.slice(n); return r.length > 1 ? [...voci.slice(0, n), { n: `Altre ${r.length} voci`, v: C.somma(r, v => v.v), d: r.flatMap(v => v.d || []), altre: true }] : voci; };
const costoAttivita = m => m.verso === 'uscita' && !F.NATURE[m.categoria]?.fuori;
const entrataAttivita = m => m.verso === 'entrata' && m.categoria !== F.PERSONALI && !F.NATURE[m.categoria]?.fuori;
const somme = (v, chiave) => { const o = new Map(); for (const x of v) { const k = chiave(x), e = o.get(k) || { n: k, v: 0, d: [] }; e.v += x.v; e.d.push(x); o.set(k, e); } return [...o.values()]; };
const tot = v => C.somma(v, x => x.v);

// ---------- Periodo ----------
const PERIODI = [['', 'Tutto l’anno'], ...[1, 2, 3, 4].map(n => ['T' + n, `${n}° trimestre`]), ['S1', '1° semestre'], ['S2', '2° semestre'], ...MESI.map((m, i) => [String(i + 1).padStart(2, '0'), m])];
function periodoRep(a, k) {
  const n = +k.slice(1), mesi = !k ? [...Array(12).keys()] : k[0] === 'T' ? [0, 1, 2].map(i => (n - 1) * 3 + i) : k[0] === 'S' ? [0, 1, 2, 3, 4, 5].map(i => (n - 1) * 6 + i) : [+k - 1];
  // L'anno precedente si confronta fino allo stesso giorno, altrimenti l'anno in corso sembrerebbe sempre in calo.
  const p = String(a - 1), taglio = a === oggi().slice(0, 4) ? oggi().slice(4) : '-12-31', dentro = new Set(mesi);
  return { a, p, k, mesi, nome: k ? `${PERIODI.find(x => x[0] === k)[1]} ${a}` : a, nel: (d, y) => !!d && d.startsWith(y + '-') && dentro.has(+d.slice(5, 7) - 1) && (y === a || d.slice(4) <= taglio) };
}
const perMesi = (P, v) => P.mesi.map(m => v.filter(x => +x.data.slice(5, 7) - 1 === m));
const progressivo = (P, y, E, K) => { let s = 0; const ora = oggi(); return P.mesi.map(m => { const k = `${y}-${String(m + 1).padStart(2, '0')}`; if (k > ora.slice(0, 7)) return null; s += tot(E.filter(x => x.data.startsWith(k))) - tot(K.filter(x => x.data.startsWith(k))); return s; }); };

// ---------- Dati di un cliente ----------
// Tutti i grafici, l'elenco che si apre con il clic e l'Excel partono da qui, così i numeri coincidono sempre.
function datiReport(c, P) {
  const s = di('sanitarie', c.id), m = di('movimenti', c.id), fa = di('fatture', c.id).filter(f => !f.annullata), perId = new Map(fa.map(f => [f.id, f])), chi = x => perId.get(x.fattura_id)?.controparte || '';
  const E = [...s.filter(x => x.incassata).map(x => ({ data: x.incassata, v: x.esente + x.imponibile, t: `Fattura ${x.numero} al paziente`, chi: x.paziente || 'Paziente', metodo: x.metodo, voce: 'Pazienti' })), ...m.filter(entrataAttivita).map(x => ({ data: x.data, v: x.importo - x.iva, t: x.descrizione, chi: chi(x), metodo: x.metodo, voce: x.categoria || 'Altre entrate' }))];
  const K = m.filter(costoAttivita).map(x => ({ data: x.data, v: x.importo - x.iva, t: x.descrizione, chi: chi(x), metodo: x.metodo, k: x.categoria, voce: nomeVoce(x.categoria) || 'Senza natura' }));
  const nel = (v, y) => v.filter(x => P.nel(x.data, y)), doc = f => ({ data: f.data, v: dovuto(f), t: `${TIPODOC[f.tipo] || 'Fattura'} ${f.numero}`, chi: f.controparte || 'Senza nome', voce: '' });
  const apertoF = f => ({ data: f.data, scade: f.scadenza || f.data, v: residuo(f), t: `${TIPODOC[f.tipo] || 'Fattura'} ${f.numero}`, chi: f.controparte || 'Senza nome', voce: '' });
  const attesa = [...fa.filter(f => f.verso === 'emessa').map(apertoF), ...s.filter(x => !x.incassata).map(x => ({ data: x.data, scade: x.data, v: x.esente + x.imponibile + x.iva + x.bollo, t: `Fattura ${x.numero} al paziente`, chi: x.paziente || 'Paziente', voce: '' }))].filter(x => x.v), debiti = fa.filter(f => f.verso === 'ricevuta').map(apertoF).filter(x => x.v);
  // Giorni tra il documento e il pagamento, pesati per importo.
  const giorni = v => { v = v.filter(x => x.v > 0 && x.da && x.a >= x.da); const t = tot(v); return t ? Math.round(C.somma(v, x => (Date.parse(x.a) - Date.parse(x.da)) / 864e5 * x.v) / t) : null; };
  const pag = verso => m.filter(x => P.nel(x.data, P.a) && perId.get(x.fattura_id)?.verso === verso).map(x => ({ v: x.importo, da: perId.get(x.fattura_id).data, a: x.data }));
  return { E: nel(E, P.a), Ep: nel(E, P.p), K: nel(K, P.a), Kp: nel(K, P.p), tuttiE: E, tuttiK: K, attesa, debiti,
    ggIncasso: giorni([...pag('emessa'), ...s.filter(x => P.nel(x.incassata, P.a)).map(x => ({ v: x.esente + x.imponibile, da: x.data, a: x.incassata }))]), ggPagamento: giorni(pag('ricevuta')),
    acquisti: fa.filter(f => f.verso === 'ricevuta' && P.nel(f.data, P.a)).map(doc), vendite: fa.filter(f => f.verso === 'emessa' && P.nel(f.data, P.a)).map(doc),
    visite: s.filter(x => P.nel(x.data, P.a)), visitep: s.filter(x => P.nel(x.data, P.p)), r: C.riepilogo(P.a, s, m, di('cespiti', c.id), ctx(c)), daAss: fa.filter(f => P.nel(f.registrata, P.a) && daAssociare(f)).length };
}
const FASCE = [['Non ancora scaduto', -Infinity, 0], ['Scaduto da 1 a 30 giorni', 1, 30], ['Scaduto da 31 a 60 giorni', 31, 60], ['Scaduto da 61 a 90 giorni', 61, 90], ['Scaduto da oltre 90 giorni', 91, Infinity]];
const ritardo = x => Math.round((Date.parse(oggi()) - Date.parse(x.scade)) / 864e5);
const fasce = v => FASCE.map(([n, da, a]) => { const d = v.filter(x => x.v > 0 && ritardo(x) >= da && ritardo(x) <= a); return { n, v: tot(d), d, t: `${n}\n${euro(tot(d))}\n${d.length} ${d.length === 1 ? 'documento' : 'documenti'}` }; });
const costiPerVoce = d => { const pr = new Map(somme(d.Kp, x => x.k).map(x => [x.n, x.v])), v = somme(d.K, x => x.k).map(x => ({ k: x.n, n: x.d[0].voce, v: x.v, d: x.d, prima: pr.get(x.n) || 0 })); const ci = new Set(v.map(x => x.k)); for (const [k, x] of pr) if (!ci.has(k)) v.push({ k, n: nomeVoce(k) || 'Senza natura', v: 0, d: [], prima: x }); return v.sort((a, b) => b.v - a.v || b.prima - a.prima); };
const diff = (n, bene) => `<span class="${n * bene > 0 ? 'su' : n ? 'giu' : ''}">${n > 0 ? '+' : ''}${euro(n)}</span>`;

// Frasi scritte dal programma quando un numero merita attenzione.
function osservazioni(c, d, P) {
  const v = [], e = tot(d.E), k = tot(d.K), ep = tot(d.Ep), kp = tot(d.Kp), su = costiPerVoce(d).filter(x => x.prima > 0 && x.v - x.prima >= 30000 && x.v >= x.prima * 1.1).sort((a, b) => b.v - b.prima - a.v + a.prima)[0];
  if (d.daAss) v.push(`${d.daAss === 1 ? 'Una fattura ha' : `${d.daAss} fatture hanno`} righe da associare: finché mancano, i costi per natura non sono completi. ${bt('repAssocia', 'Vai alle fatture', c.id, 'link')}`);
  if (ep > 0 && kp > 0 && e > 0) { const m = (e - k) / e, mp = (ep - kp) / ep, x = Math.round((m - mp) * 1000) / 10; if (m < 0) v.push(`I costi pagati superano gli incassi di ${euro(k - e)}.${mp >= 0 ? ' L’anno prima era il contrario.' : ''}`); else if (Math.abs(x) >= 3) v.push(`Ogni 100 € incassati ne restano ${Math.round(m * 100)} dopo i costi pagati. ${mp < 0 ? 'L’anno prima i costi superavano gli incassi.' : `L’anno prima erano ${Math.round(mp * 100)}.`}`); }
  if (su) v.push(`Il costo cresciuto di più è <b>${esc(su.n)}</b>: ${euro(su.v - su.prima)} in più dell’anno prima (+${quota(su.v - su.prima, su.prima)}).`);
  const sc = d.attesa.filter(x => x.v > 0 && ritardo(x) > 30), sd = d.debiti.filter(x => x.v > 0 && ritardo(x) > 0); if (sc.length) v.push(`Ci sono ${euro(tot(sc))} da incassare da più di 30 giorni (${sc.length} ${sc.length === 1 ? 'documento' : 'documenti'}).`);
  if (sd.length) v.push(`Ci sono ${euro(tot(sd))} di fatture fornitori già scadute (${sd.length}).`);
  const f = somme(d.acquisti, x => x.chi).sort((a, b) => b.v - a.v)[0], ta = tot(d.acquisti); if (f && d.acquisti.length > 5 && f.v > ta * .4) v.push(`<b>${esc(f.n)}</b> pesa per il ${quota(f.v, ta)} sugli acquisti.`);
  if (P.mesi.length > 1) { const Em = perMesi(P, d.E), Km = perMesi(P, d.K), n = P.mesi.filter((_, i) => (Em[i].length || Km[i].length) && tot(Km[i]) > tot(Em[i])); if (n.length) v.push(`I costi pagati superano gli incassi in ${n.length === 1 ? 'un mese' : n.length + ' mesi'}${n.length < 5 ? ': ' + n.map(i => MESI[i]).join(', ') : ` su ${P.mesi.length}`}.`); }
  return v;
}
const SUGGERISCI = '<p class="tenue non-stampa">Fai clic su un mese o su una voce per vedere le registrazioni che compongono il numero.</p>';
const schedeRep = {
  andamento: ['Andamento', (c, d, P) => {
    const e = tot(d.E), k = tot(d.K), r = d.r, anno = !P.k, nonDed = C.somma(Object.values(r.voci), v => v.speso - v.deducibile), nota = osservazioni(c, d, P), Em = perMesi(P, d.E), Km = perMesi(P, d.K), ep = tot(d.Ep), kp = tot(d.Kp);
    const annate = [...new Set([...d.tuttiE, ...d.tuttiK].map(x => x.data.slice(0, 4)))].sort().reverse(), pr = progressivo(P, P.p, d.Ep.length || d.Kp.length ? d.tuttiE : [], d.tuttiK), haP = d.Ep.length || d.Kp.length;
    return `<div class="kpis">${kpi('Incassi', euro(e), e, ep, 1)}${kpi('Costi pagati', euro(k), k, kp, -1)}${kpi('Incassi meno costi', euro(e - k), e - k, ep - kp, 1)}${kpi('Quanto resta', quota(e - k, e), 0, 0, 1, 'Incassi meno costi, in rapporto agli incassi')}${anno ? kpi('Risultato stimato', euro(r.risultato), 0, 0, 1, 'Dopo costi deducibili e ammortamenti') + kpi('Costi non deducibili', euro(nonDed), 0, 0, 1, k > 0 ? `${quota(nonDed, k)} dei costi pagati` : '') : ''}${kpi('Da incassare oggi', euro(tot(d.attesa)), 0, 0, 1, 'Di tutti gli anni')}${kpi('Da pagare ai fornitori', euro(tot(d.debiti)), 0, 0, 1, 'Di tutti gli anni')}</div>`
      + (nota.length ? blocco('Da notare', `<ul class="lista">${nota.map(x => `<li><span>${x}</span></li>`).join('')}</ul>`) : '')
      + (P.mesi.length > 1 ? blocco(`Incassi e costi per mese, ${P.nome}`, SUGGERISCI + grafico('Incassi e costi per mese', [{ n: 'Incassi', v: Em.map(tot), c: BLU, d: Em }, { n: 'Costi pagati', v: Km.map(tot), c: ARANCIO, d: Km.map(v => v.map(x => ({ ...x, v: -x.v }))) }], P.mesi))
        + blocco(`Incassi meno costi, somma mese dopo mese, ${P.nome}`, grafico('Incassi meno costi, somma mese dopo mese', [...(haP ? [{ n: P.p, v: pr, c: GRIGIO }] : []), { n: P.a, v: progressivo(P, P.a, d.tuttiE, d.tuttiK), c: BLU }], P.mesi, { linee: true })) : '')
      + (anno ? blocco('Confronto tra gli anni', tabella(['Anno', '>Incassi', '>Costi pagati', '>Costi deducibili', '>Ammortamenti', '>Risultato stimato', '>Margine'], annate.map(y => { const z = C.riepilogo(y, di('sanitarie', c.id), di('movimenti', c.id), di('cespiti', c.id), ctx(c)), i = z.pazienti + z.altre; return `<tr><td>${y}${y === oggi().slice(0, 4) ? ' (in corso)' : ''}</td><td class="num">${euro(i)}</td><td class="num">${euro(tot(d.tuttiK.filter(x => x.data.startsWith(y))))}</td><td class="num">${euro(z.costi)}</td><td class="num">${euro(z.ammortamenti)}</td><td class="num"><b>${euro(z.risultato)}</b></td><td class="num">${quota(z.risultato, i)}</td></tr>`; }))) : '');
  }],
  incassi: ['Incassi', (c, d, P) => {
    const e = tot(d.E), Em = perMesi(P, d.E), Epm = perMesi(P, d.Ep), n = d.visite, val = v => C.somma(v, x => x.esente + x.imponibile), media = v => v.length ? Math.round(val(v) / v.length) : 0, iva = C.somma(n, x => x.imponibile), clienti = prime(somme(d.vendite, x => x.chi)), voci = prime(somme(d.E, x => x.voce));
    return `<div class="kpis">${kpi('Incassi', euro(e), e, tot(d.Ep), 1)}${kpi('Giorni medi per incassare', d.ggIncasso == null ? '—' : String(d.ggIncasso), 0, 0, 1, 'Dalla fattura all’incasso')}${c.dentista ? kpi('Fatture ai pazienti', String(n.length), n.length, d.visitep.length, 1) + kpi('Fattura media al paziente', n.length ? euro(media(n)) : '—', media(n), media(d.visitep), 1) + kpi('Pazienti diversi', String(new Set(n.map(x => x.paziente.trim().toLowerCase()).filter(Boolean)).size), 0, 0, 1, 'Con almeno una fattura') + kpi('Prestazioni con IVA', quota(iva, val(n)), 0, 0, 1, 'Sul totale fatturato ai pazienti') : ''}</div>`
      + (P.mesi.length > 1 ? blocco(`Incassi per mese, ${P.nome}`, SUGGERISCI + grafico('Incassi per mese', [...(d.Ep.length ? [{ n: P.p, v: Epm.map(tot), c: GRIGIO }] : []), { n: P.a, v: Em.map(tot), c: BLU, d: Em }], P.mesi)) : '')
      + (voci.length > 1 ? blocco(`Da dove arrivano, ${P.nome}`, barre(voci, euro, 'Incassi')) : '') + (e > 0 ? blocco(`Come pagano, ${P.nome}`, barre(prime(somme(d.E, x => x.metodo || 'Non indicato')), euro, 'Incassi')) : '')
      + (clienti.length ? blocco(`Principali clienti, ${P.nome}`, '<p class="tenue">Fatture emesse, IVA compresa, per data della fattura.</p>' + barre(clienti, euro, 'Fatture emesse')) : '');
  }],
  costi: ['Costi', (c, d, P) => {
    const k = tot(d.K), e = tot(d.E), v = costiPerVoce(d), forn = prime(somme(d.acquisti, x => x.chi)), anno = !P.k, Km = perMesi(P, d.K), Kpm = perMesi(P, d.Kp);
    return `<div class="kpis">${kpi('Costi pagati', euro(k), k, tot(d.Kp), -1)}${kpi('Costi su incassi', quota(k, e), 0, 0, 1, 'Quanto costa ogni 100 € incassati')}${kpi('Giorni medi per pagare', d.ggPagamento == null ? '—' : String(d.ggPagamento), 0, 0, 1, 'Dalla fattura al pagamento')}</div>`
      + (P.mesi.length > 1 ? blocco(`Costi pagati per mese, ${P.nome}`, SUGGERISCI + grafico('Costi pagati per mese', [...(d.Kp.length ? [{ n: P.p, v: Kpm.map(tot), c: GRIGIO }] : []), { n: P.a, v: Km.map(tot), c: ARANCIO, d: Km }], P.mesi)) : '')
      + (v.length ? blocco(`Costi per natura, ${P.nome}`, barre(prime(v), euro, 'Costi', ARANCIO) + `<h3>Peso e confronto con l’anno prima</h3>${tabella(['Natura', '>Speso', '>Sui costi', '>Sugli incassi', '>Anno prima', '>Differenza', ...(anno ? ['>Deducibile'] : [])], [...v.map(x => `<tr><td>${esc(x.n)}</td><td class="num">${euro(x.v)}</td><td class="num">${quota(x.v, k)}</td><td class="num">${quota(x.v, e)}</td><td class="num">${euro(x.prima)}</td><td class="num">${diff(x.v - x.prima, -1)}</td>${anno ? `<td class="num">${euro(d.r.voci[x.k]?.deducibile || 0)}</td>` : ''}</tr>`), `<tr class="tot"><td>Totale</td><td class="num">${euro(k)}</td><td class="num"></td><td class="num">${quota(k, e)}</td><td class="num">${euro(tot(d.Kp))}</td><td class="num">${diff(k - tot(d.Kp), -1)}</td>${anno ? `<td class="num">${euro(C.somma(v, x => d.r.voci[x.k]?.deducibile || 0))}</td>` : ''}</tr>`])}`) : '')
      + (forn.length ? blocco(`Principali fornitori, ${P.nome}`, '<p class="tenue">Fatture ricevute meno note di credito, IVA compresa, per data della fattura.</p>' + barre(forn, euro, 'Fatture ricevute', ARANCIO)) : '');
  }],
  aperti: ['Crediti e debiti', (c, d) => {
    const lato = (v, titolo, chi, vuoto) => { const pos = v.filter(x => x.v > 0), neg = v.filter(x => x.v < 0), per = somme(v, x => x.chi).map(x => ({ ...x, sc: tot(x.d.filter(y => y.v > 0 && ritardo(y) > 0)), vecchia: x.d.filter(y => y.v > 0).map(y => y.scade).sort()[0] })).sort((a, b) => b.v - a.v);
      return blocco(titolo, !v.length ? `<p>${vuoto}</p>` : barre(fasce(v), euro, titolo) + (neg.length ? `<p>Note di credito e pagamenti in più da compensare: <b>${euro(tot(neg))}</b>.</p>` : '') + `<h3>Per ${chi}</h3>${tabella([chi[0].toUpperCase() + chi.slice(1), '>Totale', '>Già scaduto', 'Scadenza più vecchia', ''], [...per.slice(0, 20).map(x => `<tr><td>${esc(x.n)}</td><td class="num"><b>${euro(x.v)}</b></td><td class="num">${euro(x.sc)}</td><td class="data">${x.vecchia ? dt(x.vecchia) : '—'}</td><td class="fine"><button class="piccolo"${apre(dett(x.n, x.d))}>Vedi</button></td></tr>`), ...(per.length > 20 ? [`<tr><td>Altri ${per.length - 20}</td><td class="num">${euro(tot(per.slice(20)))}</td><td class="num">${euro(C.somma(per.slice(20), x => x.sc))}</td><td></td><td></td></tr>`] : []), `<tr class="tot"><td>Totale</td><td class="num">${euro(tot(v))}</td><td class="num">${euro(tot(pos.filter(x => ritardo(x) > 0)))}</td><td></td><td></td></tr>`])}`); };
    return `<p class="tenue">Situazione di oggi, ${dt(oggi())}, di tutti gli anni. Se una fattura non ha scadenza vale la sua data.</p>` + lato(d.attesa, 'Da incassare', 'cliente', 'Non c’è niente da incassare.') + lato(d.debiti, 'Da pagare ai fornitori', 'fornitore', 'Non c’è niente da pagare.');
  }],
};
const schedeStudio = {
  andamento: ['Andamento', P => {
    const co = D.compensi.map(x => ({ ...x, chi: cl(x.cliente_id).nome, t: x.descrizione, voce: '' })), fat = y => co.filter(x => P.nel(x.data, y)).map(x => ({ ...x, v: x.onorario })), inc = y => co.filter(x => P.nel(x.incassato, y)).map(x => ({ ...x, data: x.incassato, v: C.netto(x) })), da = co.filter(x => !x.incassato).map(x => ({ ...x, v: C.netto(x) })), I = inc(P.a), Ip = inc(P.p), Im = perMesi(P, I), annate = [...new Set(co.flatMap(x => [x.data, x.incassato]).filter(Boolean).map(x => x.slice(0, 4)))].sort().reverse();
    if (!co.length) return blocco('Ancora nessun compenso', `<p>Registra i tuoi compensi per vedere onorari, incassi e clienti principali.</p>${bt('vai', 'Apri I miei compensi', 'compensi', 'primo')}`);
    return `<div class="kpis">${kpi('Onorari maturati', euro(tot(fat(P.a))), tot(fat(P.a)), tot(fat(P.p)), 1)}${kpi('Incassato', euro(tot(I)), tot(I), tot(Ip), 1)}${kpi('Da incassare oggi', euro(tot(da)), 0, 0, 1, 'Di tutti gli anni')}</div>`
      + (P.mesi.length > 1 ? blocco(`Compensi incassati per mese, ${P.nome}`, SUGGERISCI + grafico('Compensi incassati per mese', [...(Ip.length ? [{ n: P.p, v: perMesi(P, Ip).map(tot), c: GRIGIO }] : []), { n: P.a, v: Im.map(tot), c: BLU, d: Im }], P.mesi)) : '')
      + (fat(P.a).length ? blocco(`Onorari per cliente, ${P.nome}`, barre(prime(somme(fat(P.a), x => x.chi)), euro, 'Onorari')) : '') + (da.length ? blocco('Compensi da incassare per cliente', barre(prime(somme(da, x => x.chi)), euro, 'Da incassare')) : '')
      + (P.k ? '' : blocco('Confronto tra gli anni', tabella(['Anno', '>Onorari maturati', '>Incassato'], annate.map(y => `<tr><td>${y}${y === oggi().slice(0, 4) ? ' (in corso)' : ''}</td><td class="num">${euro(C.somma(co.filter(x => x.data.startsWith(y)), x => x.onorario))}</td><td class="num">${euro(C.somma(co.filter(x => x.incassato.startsWith(y)), C.netto))}</td></tr>`))));
  }],
  clienti: ['Confronto clienti', P => { const v = confrontoClienti(P); return blocco(`I clienti a confronto, ${P.nome}`, '<p class="tenue">Incassi e costi pagati nel periodo, senza IVA detraibile. I saldi sono quelli di oggi.</p>' + tabella(['Cliente', '>Incassi', '>Sull’anno prima', '>Costi pagati', '>Incassi meno costi', '>Da incassare', '>Da pagare', '>Da associare'], v.map(x => `<tr><td>${bt('repCliente', x.c.nome, x.c.id, 'link')}</td><td class="num">${euro(x.e)}</td><td class="num">${x.ep > 0 ? diff(x.e - x.ep, 1) : '—'}</td><td class="num">${euro(x.k)}</td><td class="num"><b>${euro(x.e - x.k)}</b></td><td class="num">${euro(x.att)}</td><td class="num">${euro(x.deb)}</td><td class="num">${x.ass || '—'}</td></tr>`), 'Nessun cliente con contabilità.')); }],
  lavoro: ['Lavoro', P => {
    const sc = D.scadenze.filter(s => P.nel(s.data, P.a) && !cl(s.cliente_id).archiviato), fatte = sc.filter(s => s.fatta), tardi = D.scadenze.filter(s => !s.fatta && s.data < oggi() && !cl(s.cliente_id).archiviato).length, m = perMesi(P, sc), pr = D.pratiche.filter(x => !cl(x.cliente_id).archiviato);
    return `<div class="kpis">${kpi('Clienti attivi', String(attivi().length), 0, 0, 1)}${kpi('Scadenze completate', quota(fatte.length, sc.length), 0, 0, 1, `${fatte.length} su ${sc.length}, ${P.nome}`)}${kpi('Scadenze in ritardo oggi', String(tardi), 0, 0, 1)}${kpi('Pratiche aperte', String(pr.filter(x => !/Inviata|Conclusa/.test(x.stato)).length), 0, 0, 1)}</div>`
      + (sc.length && P.mesi.length > 1 ? blocco(`Scadenze per mese, ${P.nome}`, grafico('Scadenze per mese', [{ n: 'Fatte', v: m.map(v => v.filter(x => x.fatta).length), c: BLU }, { n: 'Da fare', v: m.map(v => v.filter(x => !x.fatta).length), c: ARANCIO }], P.mesi, { formato: intero })) : '') + (pr.length ? blocco('Pratiche per stato', barre(STATI.map(s => ({ n: s, v: pr.filter(x => x.stato === s).length })), intero)) : '');
  }],
};
const conContabilita = () => attivi().filter(c => c.tipo !== 'privato');
const confrontoClienti = P => conContabilita().map(c => { const d = datiReport(c, P); return { c, e: tot(d.E), ep: tot(d.Ep), k: tot(d.K), att: tot(d.attesa), deb: tot(d.debiti), ass: d.daAss }; }).sort((a, b) => b.e - a.e);

function sceltaRep() {
  const lista = conContabilita(); vista.anno ??= oggi().slice(0, 4); if (vista.chi === undefined || vista.chi !== 'studio' && !lista.some(c => c.id === +vista.chi)) vista.chi = String((lista.find(c => c.dentista) || lista[0])?.id || 'studio');
  if (!PERIODI.some(x => x[0] === vista.rp)) vista.rp = '';
  const c = vista.chi !== 'studio' && lista.find(x => x.id === +vista.chi), sch = c ? schedeRep : schedeStudio; if (!sch[vista.rs]) vista.rs = 'andamento';
  return { lista, c, sch, P: periodoRep(String(vista.anno), vista.rp) };
}
pagine.report = function () {
  const { lista, c, sch, P } = sceltaRep(); dettagliRep = [];
  const filtri = `<div class="azioni filtri" style="margin-bottom:16px"><label>Cosa analizzare <select data-filtro="chi"><option value="studio" ${c ? '' : 'selected'}>Il mio studio</option>${lista.map(x => `<option value="${x.id}" ${c && x.id === c.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>${sceltaAnno(anni(['fatture', 'movimenti', 'sanitarie', 'compensi', 'scadenze'].flatMap(t => D[t].map(x => x.data))))}<label>Periodo <select data-filtro="rp">${PERIODI.map(([k, n]) => `<option value="${k}" ${k === P.k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>`;
  const schede = `<div class="schede" role="tablist">${Object.entries(sch).map(([k, [n]]) => `<button role="tab" aria-selected="${vista.rs === k}" tabindex="${vista.rs === k ? 0 : -1}" data-az="repScheda" data-id="${k}">${n}</button>`).join('')}</div>`;
  const carta = `<p class="solo-stampa"><b>${esc(c ? c.nome : D.impostazioni.studio_nome || 'Il mio studio')}</b> · ${esc(sch[vista.rs][0])} · ${esc(P.nome)} · Stampato il ${dt(oggi())}</p>`;
  return testa('KPI e report', bt('repExcel', 'Esporta in Excel') + '<button data-az="stampa">Stampa</button>') + filtri + schede + carta + (c ? reportCliente(c, P) : sch[vista.rs][1](P));
};
function reportCliente(c, P) {
  const d = datiReport(c, P);
  if (vista.rs !== 'aperti' && !d.E.length && !d.K.length && !(d.r.ammortamenti && !P.k) && !d.acquisti.length && !d.vendite.length && !d.visite.length) return blocco('Ancora nessun dato', `<p>Per ${esc(c.nome)} non ci sono incassi, pagamenti o fatture: ${esc(P.nome)}. Cambia periodo o registrali in Contabilità.</p>${bt('apriConti', 'Apri contabilità', c.id, 'primo')}`);
  return schedeRep[vista.rs][1](c, d, P);
}
function fogliReport() {
  const { c, P } = sceltaRep(), pc = (n, t) => t > 0 ? Math.round(n / t * 1000) / 10 : '';
  if (!c) return [['Clienti a confronto', [['Cliente', 'Incassi', 'Incassi anno prima', 'Costi pagati', 'Incassi meno costi', 'Da incassare', 'Da pagare', 'Fatture da associare'], ...confrontoClienti(P).map(x => [x.c.nome, E(x.e), E(x.ep), E(x.k), E(x.e - x.k), E(x.att), E(x.deb), x.ass])]],
    ['Compensi', [['Data', 'Cliente', 'Descrizione', 'Onorario', 'Da ricevere', 'Incassato il'], ...D.compensi.filter(x => P.nel(x.data, P.a) || P.nel(x.incassato, P.a)).sort(perData).map(x => [G(x.data), cl(x.cliente_id).nome, x.descrizione, E(x.onorario), E(C.netto(x)), G(x.incassato)])]]];
  const d = datiReport(c, P), e = tot(d.E), k = tot(d.K), Em = perMesi(P, d.E), Km = perMesi(P, d.K), Ep = perMesi(P, d.Ep), Kp = perMesi(P, d.Kp), aperti = v => [['Nome', 'Documento', 'Data', 'Scadenza', 'Giorni di ritardo', 'Importo'], ...[...v].sort((a, b) => a.scade.localeCompare(b.scade)).map(x => [x.chi, x.t, G(x.data), G(x.scade), Math.max(0, ritardo(x)), E(x.v)])], elenco = v => [['Data', 'Descrizione', 'Nome', 'Voce', 'Metodo', 'Importo senza IVA'], ...[...v].sort((a, b) => a.data.localeCompare(b.data)).map(x => [G(x.data), x.t, x.chi, x.voce, x.metodo, E(x.v)])];
  return [['Indicatori', [['Indicatore', P.nome, 'Stesso periodo anno prima'], ['Incassi', E(e), E(tot(d.Ep))], ['Costi pagati', E(k), E(tot(d.Kp))], ['Incassi meno costi', E(e - k), E(tot(d.Ep) - tot(d.Kp))], ...(P.k ? [] : [['Risultato stimato', E(d.r.risultato), '']]), ['Da incassare oggi', E(tot(d.attesa)), ''], ['Da pagare oggi', E(tot(d.debiti)), ''], ['Giorni medi per incassare', d.ggIncasso ?? '', ''], ['Giorni medi per pagare', d.ggPagamento ?? '', '']]],
    ['Mesi', [['Mese', 'Incassi', 'Costi pagati', 'Incassi meno costi', 'Incassi anno prima', 'Costi anno prima'], ...P.mesi.map((m, i) => [MESI[m], E(tot(Em[i])), E(tot(Km[i])), E(tot(Em[i]) - tot(Km[i])), E(tot(Ep[i])), E(tot(Kp[i]))])]],
    ['Costi per natura', [['Natura', 'Speso', '% sui costi', '% sugli incassi', 'Anno prima', 'Differenza'], ...costiPerVoce(d).map(x => [x.n, E(x.v), pc(x.v, k), pc(x.v, e), E(x.prima), E(x.v - x.prima)])]],
    ['Fornitori', [['Fornitore', 'Fatture ricevute, IVA compresa'], ...somme(d.acquisti, x => x.chi).sort((a, b) => b.v - a.v).map(x => [x.n, E(x.v)])]],
    ['Da incassare', aperti(d.attesa)], ['Da pagare', aperti(d.debiti)], ['Elenco incassi', elenco(d.E)], ['Elenco costi', elenco(d.K)]];
}
function mostraDettaglio(i) {
  const x = dettagliRep[i]; if (!x) return; const MAX = 300, v = [...x.righe].sort((a, b) => a.data.localeCompare(b.data)), voce = v.some(r => r.voce), chi = v.some(r => r.chi), sc = v.some(r => r.scade);
  apriFinestra(`<div class="dentro"><h2>${esc(x.titolo)}</h2><p>${v.length === 1 ? 'Una registrazione' : `${v.length} registrazioni`}, totale <b>${euro(tot(v))}</b>.${v.some(r => r.v < 0) && v.some(r => r.v > 0) && !sc ? ' I costi e le note di credito sono con il segno meno.' : ''}</p>${tabella(['Data', 'Descrizione', ...(chi ? ['Nome'] : []), ...(voce ? ['Voce'] : []), ...(sc ? ['Scadenza'] : []), '>Importo'], v.slice(0, MAX).map(r => `<tr><td class="data">${dt(r.data)}</td><td>${esc(r.t || '—')}</td>${chi ? `<td>${esc(r.chi || '—')}</td>` : ''}${voce ? `<td>${esc(r.voce)}</td>` : ''}${sc ? `<td class="data">${dt(r.scade)}</td>` : ''}<td class="num">${euro(r.v)}</td></tr>`))}${v.length > MAX ? `<p class="tenue">Vedi le prime ${MAX} righe. L’elenco completo è in Esporta in Excel.</p>` : ''}<div class="piede"><button class="primo" data-chiudi>Chiudi</button></div></div>`);
}
Object.assign(azioni, {
  repScheda: k => { vista.rs = k; disegna(); }, repDett: i => mostraDettaglio(+i), repCliente: id => { vista.chi = String(id); vista.rs = 'andamento'; disegna(); scrollTo(0, 0); },
  repAssocia: id => vai('contabilita', { id: +id, s: 'fatture', anno: vista.anno, fm: 'associare' }),
  repExcel: () => { const { c, P } = sceltaRep(); return scaricaExcel(`Report ${c ? c.nome : 'studio'} ${P.nome}`, fogliReport()); },
});
// I grafici rispondono anche da tastiera.
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.banda[data-az],.barre [data-az]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } });

// Suggerimento sui grafici, con mouse o tastiera.
{
  const t = document.createElement('div'); t.id = 'suggerimento'; t.hidden = true; document.body.append(t);
  const mostra = (e, x, y) => { const b = e.target.closest?.('[data-suggerimento]'); t.hidden = !b; if (!b) return; t.textContent = b.dataset.suggerimento; if (x == null) { const r = b.getBoundingClientRect(); x = r.x + r.width / 2; y = r.y + 20; } t.style.left = Math.min(x + 14, innerWidth - t.offsetWidth - 8) + 'px'; t.style.top = Math.min(y + 14, innerHeight - t.offsetHeight - 8) + 'px'; };
  document.addEventListener('pointermove', e => mostra(e, e.clientX, e.clientY)); document.addEventListener('focusin', e => mostra(e)); document.addEventListener('keydown', e => { if (e.key === 'Escape') t.hidden = true; });
}
