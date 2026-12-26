// Pagina "KPI e report": indicatori e grafici calcolati dai dati del programma.
const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const BLU = '#2a78d6', ARANCIO = '#eb6834';
const breve = c => { const e = c / 100; return Math.abs(e) >= 10000 ? (e / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' mila' : e.toLocaleString('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' }); };

// Riquadro con numero e confronto con lo stesso periodo dell'anno prima. bene: +1 se crescere è positivo, -1 se è negativo.
function kpi(nome, valore, ora, prima, bene, nota = '') {
  const d = prima > 0 ? Math.round((ora - prima) / prima * 1000) / 10 : null;
  return `<div class="kpi"><span>${esc(nome)}</span><strong>${esc(valore)}</strong>${d == null ? '' : `<small class="${d === 0 ? '' : d * bene > 0 ? 'su' : 'giu'}">${d > 0 ? '▲ +' : d < 0 ? '▼ ' : ''}${d.toLocaleString('it-IT')}% sullo stesso periodo dell’anno prima</small>`}${nota ? `<small>${esc(nota)}</small>` : ''}</div>`;
}
function scalaMassima(m) { if (m <= 0) return 100; const p = 10 ** Math.floor(Math.log10(m / 4)); return [1, 2, 2.5, 5, 10].map(k => k * p * 4).find(x => x >= m); }
function colonne(titolo, serie) {
  const L = 760, A = 280, sx = 66, giu = 28, su = 12, h = A - giu - su, max = scalaMassima(Math.max(...serie.flatMap(s => s.v))), passo = (L - sx) / 12, w = serie.length > 1 ? 18 : 24;
  const y = v => su + h - Math.max(0, v) / max * h;
  const barra = (x, v, c) => { const t = y(v), alt = su + h - t, r = Math.min(4, alt); return v > 0 ? `<path fill="${c}" d="M${x} ${su + h}V${t + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${su + h}z"/>` : ''; };
  const griglia = [0, 1, 2, 3, 4].map(i => { const v = max * i / 4; return `<line x1="${sx}" x2="${L}" y1="${y(v)}" y2="${y(v)}" stroke="${i ? '#e3e8e6' : '#9aa8a5'}"/><text x="${sx - 8}" y="${y(v) + 5}" text-anchor="end">${breve(v)}</text>`; }).join('');
  const bande = MESI.map((m, i) => { const x0 = sx + i * passo, largo = serie.length * w + (serie.length - 1) * 2, x = x0 + (passo - largo) / 2, testo = `${m}\n` + serie.map(s => `${s.n}: ${euro(s.v[i])}`).join('\n');
    return `<g class="banda" tabindex="0" role="img" aria-label="${esc(testo.replace(/\n/g, ', '))}" data-suggerimento="${esc(testo)}"><rect x="${x0}" y="${su}" width="${passo}" height="${h + giu}" fill="transparent"/>${serie.map((s, j) => barra(x + j * (w + 2), s.v[i], s.c)).join('')}<text x="${x0 + passo / 2}" y="${A - 8}" text-anchor="middle">${m}</text></g>`; }).join('');
  return `<figure><div class="grafico"><svg viewBox="0 0 ${L} ${A}" role="group" aria-label="${esc(titolo)}">${griglia}${bande}</svg></div>${serie.length > 1 ? `<figcaption>${serie.map(s => `<span><i style="background:${s.c}"></i>${esc(s.n)}</span>`).join('')}</figcaption>` : ''}</figure>
    <details><summary>Mostra i dati in tabella</summary>${tabella(['Mese', ...serie.map(s => '>' + s.n)], MESI.map((m, i) => `<tr><td>${m}</td>${serie.map(s => `<td class="num">${euro(s.v[i])}</td>`).join('')}</tr>`))}</details>`;
}
function barre(voci, formato = euro) {
  const max = Math.max(...voci.map(v => v.v), 1);
  return `<div class="barre">${voci.map(v => `<div tabindex="0" data-suggerimento="${esc(v.t || `${v.n}\n${formato(v.v)}`)}"><span>${esc(v.n)}</span><div><i style="width:${Math.max(0, v.v) / max * 100}%"></i></div><b>${esc(formato(v.v))}</b></div>`).join('')}</div>`;
}
const perMese = (v, data, val) => { const m = Array(12).fill(0); v.forEach(x => { m[+x[data].slice(5, 7) - 1] += val(x); }); return m; };
const costoAttivita = m => m.verso === 'uscita' && !F.NATURE[m.categoria]?.fuori;
const entrataAttivita = m => m.verso === 'entrata' && m.categoria !== F.PERSONALI;

pagine.report = function () {
  const lista = attivi().filter(c => c.tipo !== 'privato'); vista.anno ??= oggi().slice(0, 4); vista.chi ??= String((lista.find(c => c.dentista) || lista[0])?.id || 'studio');
  const a = String(vista.anno), p = String(a - 1), taglio = a === oggi().slice(0, 4) ? oggi().slice(4) : '-12-31';
  // L'anno precedente si confronta fino allo stesso giorno, altrimenti l'anno in corso sembrerebbe sempre in calo.
  const nel = (d, y) => d && d.startsWith(y + '-') && (y === a || d.slice(4) <= taglio), c = vista.chi !== 'studio' && D.clienti.find(x => x.id === +vista.chi);
  const filtri = `<div class="azioni filtri" style="margin-bottom:16px"><label>Cosa analizzare <select data-filtro="chi"><option value="studio" ${c ? '' : 'selected'}>Il mio studio</option>${lista.map(x => `<option value="${x.id}" ${c && x.id === c.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>${sceltaAnno(anni(['fatture', 'movimenti', 'sanitarie', 'compensi', 'scadenze'].flatMap(t => D[t].map(x => x.data))))}</div>`;
  return testa('KPI e report', '<button data-az="stampa">Stampa</button>') + filtri + (c ? reportCliente(c, a, p, nel) : reportStudio(a, p, nel));
};
function reportCliente(c, a, p, nel) {
  const s = di('sanitarie', c.id), m = di('movimenti', c.id), x = ctx(c), r = C.riepilogo(a, s, m, di('cespiti', c.id), x);
  const inc = y => C.somma(s.filter(v => nel(v.incassata, y)), v => v.esente + v.imponibile) + C.somma(m.filter(v => nel(v.data, y) && entrataAttivita(v)), v => v.importo - v.iva);
  const cos = y => C.somma(m.filter(v => nel(v.data, y) && costoAttivita(v)), v => v.importo - v.iva), entrate = inc(a), costi = cos(a), nonDed = costi - r.costi;
  const aperte = s.filter(v => !v.incassata), daInc = C.somma(aperte, v => v.esente + v.imponibile + v.iva + v.bollo) + C.somma(di('fatture', c.id).filter(f => f.verso === 'emessa'), residuo), daPag = C.somma(di('fatture', c.id).filter(f => f.verso === 'ricevuta'), residuo);
  if (!entrate && !costi && !r.ammortamenti) return blocco('Ancora nessun dato', `<p>Per ${esc(c.nome)} non ci sono incassi o pagamenti nel ${a}. Registrali in Contabilità.</p>${bt('apriConti', 'Apri contabilità', c.id, 'primo')}`);
  const mesiE = perMese(s.filter(v => nel(v.incassata, a)), 'incassata', v => v.esente + v.imponibile).map((v, i) => v + perMese(m.filter(v => nel(v.data, a) && entrataAttivita(v)), 'data', v => v.importo - v.iva)[i]);
  const voci = Object.entries(r.voci).map(([k, v]) => ({ n: nomeVoce(k), v: v.speso, t: `${nomeVoce(k)}\nSpesi: ${euro(v.speso)}\nDeducibili: ${euro(v.deducibile)}` })).filter(v => v.v > 0).sort((q, w) => w.v - q.v);
  const princ = voci.length > 9 ? [...voci.slice(0, 8), { n: 'Tutte le altre voci', v: C.somma(voci.slice(8), v => v.v) }] : voci;
  const n = s.filter(v => nel(v.data, a)), media = n.length ? Math.round(C.somma(n, v => v.esente + v.imponibile) / n.length) : 0;
  const forn = Object.entries(di('fatture', c.id).filter(f => f.verso === 'ricevuta' && nel(f.data, a)).reduce((o, f) => (o[f.controparte] = (o[f.controparte] || 0) + f.totale, o), {})).map(([n, v]) => ({ n, v })).filter(x => x.v > 0).sort((q, w) => w.v - q.v).slice(0, 10);
  const annate = [...new Set([...s.map(v => v.incassata.slice(0, 4)), ...m.map(v => v.data.slice(0, 4))].filter(Boolean))].sort().reverse();
  const storico = annate.map(y => [y, C.riepilogo(y, s, m, di('cespiti', c.id), x), C.somma(m.filter(v => v.data.startsWith(y) && costoAttivita(v)), v => v.importo - v.iva)]);
  return `<div class="kpis">${kpi('Incassi', euro(entrate), entrate, inc(p), 1)}${kpi('Costi pagati', euro(costi), costi, cos(p), -1)}${kpi('Risultato stimato', euro(r.risultato), 0, 0, 1, 'Dopo costi deducibili e ammortamenti')}${kpi('Margine', r.pazienti + r.altre > 0 ? (r.risultato / (r.pazienti + r.altre) * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%' : '—', 0, 0, 1, 'Risultato stimato su incassi')}${kpi('Costi non deducibili', euro(nonDed), 0, 0, 1, costi > 0 ? `${(nonDed / costi * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 })}% dei costi pagati` : '')}${kpi('Da incassare oggi', euro(daInc), 0, 0, 1, 'Di tutti gli anni')}${kpi('Da pagare ai fornitori', euro(daPag), 0, 0, 1, 'Di tutti gli anni')}${c.dentista ? kpi('Fattura media al paziente', n.length ? euro(media) : '—', 0, 0, 1, `${n.length} fatture emesse`) : ''}</div>`
    + blocco(`Incassi e costi per mese, ${a}`, colonne('Incassi e costi per mese', [{ n: 'Incassi', v: mesiE, c: BLU }, { n: 'Costi pagati', v: perMese(m.filter(v => nel(v.data, a) && costoAttivita(v)), 'data', v => v.importo - v.iva), c: ARANCIO }]))
    + (princ.length ? blocco(`Costi per natura, ${a}`, barre(princ) + `<details><summary>Mostra i dati in tabella</summary>${tabella(['Natura', '>Speso', '>Deducibile'], Object.entries(r.voci).map(([k, v]) => `<tr><td>${esc(nomeVoce(k))}</td><td class="num">${euro(v.speso)}</td><td class="num">${euro(v.deducibile)}</td></tr>`))}</details>`) : '')
    + (forn.length ? blocco(`Principali fornitori, ${a}`, '<p class="tenue">Totale delle fatture ricevute, IVA compresa, per data della fattura.</p>' + barre(forn)) : '')
    + blocco('Confronto tra gli anni', tabella(['Anno', '>Incassi', '>Costi pagati', '>Costi deducibili', '>Ammortamenti', '>Risultato stimato', '>Margine'], storico.map(([y, z, sp]) => { const e = z.pazienti + z.altre; return `<tr><td>${y}${y === oggi().slice(0, 4) ? ' (in corso)' : ''}</td><td class="num">${euro(e)}</td><td class="num">${euro(sp)}</td><td class="num">${euro(z.costi)}</td><td class="num">${euro(z.ammortamenti)}</td><td class="num"><b>${euro(z.risultato)}</b></td><td class="num">${e > 0 ? (z.risultato / e * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%' : '—'}</td></tr>`; })));
}
function reportStudio(a, p, nel) {
  const fat = y => C.somma(D.compensi.filter(c => nel(c.data, y)), c => c.onorario), inc = y => C.somma(D.compensi.filter(c => nel(c.incassato, y)), C.netto), da = C.somma(D.compensi.filter(c => !c.incassato), C.netto);
  const sc = D.scadenze.filter(s => s.data.startsWith(a) && !cl(s.cliente_id).archiviato), fatte = sc.filter(s => s.fatta).length, tardi = sc.filter(s => !s.fatta && s.data < oggi()).length;
  const perCl = Object.entries(D.compensi.filter(c => nel(c.data, a)).reduce((o, c) => (o[c.cliente_id] = (o[c.cliente_id] || 0) + c.onorario, o), {})).map(([k, v]) => ({ n: cl(+k).nome, v })).sort((x, y) => y.v - x.v).slice(0, 10);
  const stati = STATI.map(s => ({ n: s, v: D.pratiche.filter(x => x.stato === s && !cl(x.cliente_id).archiviato).length })), intero = v => String(v);
  return `<div class="kpis">${kpi('Onorari maturati', euro(fat(a)), fat(a), fat(p), 1)}${kpi('Incassato', euro(inc(a)), inc(a), inc(p), 1)}${kpi('Da incassare oggi', euro(da), 0, 0, 1, 'Di tutti gli anni')}${kpi('Clienti attivi', String(attivi().length), 0, 0, 1)}${kpi('Scadenze completate', sc.length ? Math.round(fatte / sc.length * 100) + '%' : '—', 0, 0, 1, `${fatte} su ${sc.length} del ${a}`)}${kpi('Scadenze in ritardo', String(tardi), 0, 0, 1)}</div>`
    + blocco(`Compensi incassati per mese, ${a}`, colonne('Compensi incassati per mese', [{ n: 'Incassato', v: perMese(D.compensi.filter(c => nel(c.incassato, a)), 'incassato', C.netto), c: BLU }]))
    + (perCl.length ? blocco(`Onorari per cliente, ${a}`, barre(perCl)) : '') + (D.pratiche.length ? blocco('Pratiche per stato', barre(stati, intero)) : '');
}

// Suggerimento sui grafici, con mouse o tastiera.
{
  const t = document.createElement('div'); t.id = 'suggerimento'; t.hidden = true; document.body.append(t);
  const mostra = (e, x, y) => { const b = e.target.closest?.('[data-suggerimento]'); t.hidden = !b; if (!b) return; t.textContent = b.dataset.suggerimento; if (x == null) { const r = b.getBoundingClientRect(); x = r.x + r.width / 2; y = r.y + 20; } t.style.left = Math.min(x + 14, innerWidth - t.offsetWidth - 8) + 'px'; t.style.top = Math.min(y + 14, innerHeight - t.offsetHeight - 8) + 'px'; };
  document.addEventListener('pointermove', e => mostra(e, e.clientX, e.clientY)); document.addEventListener('focusin', e => mostra(e)); document.addEventListener('keydown', e => { if (e.key === 'Escape') t.hidden = true; });
}
