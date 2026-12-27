// ---------- Filtri sopra le tabelle ----------
// Ogni elenco riceve da solo ricerca, periodo, menu delle colonne con pochi valori e totali di ciò che resta visibile.
const TRI = ['1° trimestre', '2° trimestre', '3° trimestre', '4° trimestre'];
// Periodi presenti nelle date: trimestri, mesi e la scelta di due date precise.
function periodi(date) {
  const v = [...new Set(date.filter(Boolean).map(d => d.slice(0, 7)))].sort(), piu = new Set(v.map(m => m.slice(0, 4))).size > 1, t = [...new Set(v.map(m => `${m.slice(0, 4)}-T${Math.ceil(+m.slice(5) / 3)}`))], a = y => piu ? ' ' + y : '';
  return [['', 'Tutto'], ...(t.length > 1 ? t.map(k => [k, TRI[k[6] - 1] + a(k.slice(0, 4))]) : []), ...v.map(m => [m, MESI[+m.slice(5) - 1].replace(/^./, x => x.toUpperCase()) + a(m.slice(0, 4))]), ['date', 'Tra due date…']];
}
const nelPeriodo = (d, p, da = '', al = '') => !p || (p === 'date' ? (!da || d >= da) && (!al || !!d && d <= al) : p[5] === 'T' ? d.slice(0, 4) === p.slice(0, 4) && Math.ceil(+d.slice(5, 7) / 3) === +p[6] : d.startsWith(p));
const scelte = (v, ora) => v.map(([k, t]) => `<option value="${esc(k)}" ${k === ora ? 'selected' : ''}>${esc(t)}</option>`).join('');
// Stessi comandi per gli elenchi lunghi, che si filtrano prima di disegnarli. n: prefisso dei valori in "vista".
function campoPeriodo(n, date) {
  const o = periodi(date), p = o.some(x => x[0] === vista[n]) ? vista[n] : ''; if (o.length < 4 && !p) return { html: '', dentro: () => true };
  const g = (k, t) => `<label>${t} <input type="date" data-filtro="${n + k}" value="${esc(vista[n + k] || '')}" min="1900-01-01" max="2199-12-31"></label>`;
  return { attivo: !!p, html: `<label>Periodo <select data-filtro="${n}">${scelte(o, p)}</select></label>${p === 'date' ? g('da', 'Dal') + g('al', 'Al') : ''}`, dentro: d => nelPeriodo(d, p, vista[n + 'da'], vista[n + 'al']) };
}
const COL_MENU = new Set(['Cliente', 'Fornitore', 'Categoria', 'Metodo', 'Tipo', 'Aliquota', 'Pagamento', 'Tessera Sanitaria', 'Incasso', 'Stato', 'Voce di bilancio', 'Da completare']);
const COL_TOTALI = new Set(['Entrata', 'Uscita', 'Totale', 'Importo', 'Imponibile', 'Imposta', 'Dare', 'Avere', 'Onorario', 'Da ricevere', 'Costo', 'Totale pagato', 'Ritenute']);
const COL_DATA = new Set(['Data', 'Entro il', 'Acquisto']), SENZA_DATA = { Pagamento: 'Pagata', Incasso: 'Incassato' };
const NO_FILTRI = /^(Prevista il|Periodo|Rigo|Aliquota o natura|N\.\||Protocollo\||Conto\|Tipo|Nome\||Mese|Voce\||Data\|Documento\|Fattura)/;
let statoFiltri = { dove: '', t: {} };
// Il valore di una cella è la sua prima riga, senza la data: "03/02/2026 · Contanti" vale "Contanti".
function valoreCella(td, nome) {
  let t = ''; for (const n of td.childNodes) { if (n.nodeName === 'BR') break; t += n.textContent; }
  t = t.trim(); const s = t.replace(/^\d\d\/\d\d\/\d{4}( · )?/, ''); return s !== t && !s ? SENZA_DATA[nome] || '' : /^\d+ punt/.test(s) ? 'Con punti aperti' : s;
}
const cent = s => { const n = C.euroInCent(s.split('€')[0].replace(/[^\d,.\-−]/g, '').replace('−', '-')); return Number.isFinite(n) ? n : 0; };
const isoDa = s => (m => m ? `${m[3]}-${m[2]}-${m[1]}` : '')(s.match(/(\d\d)\/(\d\d)\/(\d{4})/));
function filtraTabella(tab, st, senzaCerca) {
  const nomi = [...tab.tHead.rows[0].cells].map(x => x.textContent), tutte = [...tab.tBodies[0].rows], righe = tutte.filter(r => !r.classList.contains('tot'));
  if (righe.length < 2) return; let prima = null;
  // Le righe che continuano una registrazione hanno le prime celle vuote: valgono quelle della riga sopra.
  const v = righe.map(r => { const c = [...r.cells], segue = nomi[0] === 'Prot.' && prima && !c[0].textContent.trim(), e = { r, c: c.map((x, i) => segue && !x.textContent.trim() ? prima.c[i] : x) }; prima = e; e.t = e.c.map(x => x.textContent).join(' ').toLowerCase(); return e; });
  const iD = nomi.findIndex(n => COL_DATA.has(n)); if (iD >= 0) v.forEach(e => { e.d = isoDa(e.c[iD].textContent); });
  const menu = nomi.map((n, i) => [n, i]).filter(([n]) => COL_MENU.has(n)).map(([n, i]) => { v.forEach(e => { (e.v ??= {})[n] = valoreCella(e.c[i], n); }); return [n, [...new Set(v.map(e => e.v[n]))].sort((a, b) => a.localeCompare(b, 'it', { numeric: true }))]; }).filter(x => x[1].length > 1 && x[1].length <= 300);
  const per = iD >= 0 ? periodi(v.map(e => e.d)) : [], tot = nomi.map((n, i) => [n, i]).filter(([n]) => COL_TOTALI.has(n)); if (per.length < 4) per.length = 0; st.m ??= {};
  const b = document.createElement('div'); b.className = 'filtri auto';
  b.innerHTML = (senzaCerca ? '' : `<label>Cerca <input type="search" data-ft="q" value="${esc(st.q || '')}" placeholder="Nome, importo…"></label>`)
    + (per.length ? `<label>Periodo <select data-ft="p">${scelte(per, st.p || '')}</select></label><label>Dal <input type="date" data-ft="da" value="${st.da || ''}" min="1900-01-01" max="2199-12-31"></label><label>Al <input type="date" data-ft="al" value="${st.al || ''}" min="1900-01-01" max="2199-12-31"></label>` : '')
    + menu.map(([n, o]) => `<label>${esc(n)} <select data-fm="${esc(n)}">${scelte([['*', 'Tutti'], ...o.map(x => [x, x || 'Non indicato'])], st.m[n] ?? '*')}</select></label>`).join('') + '<button type="button" class="piccolo" data-fz hidden>Togli filtri</button><small role="status"></small>';
  if (!b.querySelector('label')) return;
  // Un filtro che la pagina ha già, come il conto in prima nota, va nella stessa barra.
  const gia = !senzaCerca && tab.closest('section')?.querySelector('.azioni.filtri'); if (gia) { b.prepend(...gia.children); gia.remove(); }
  const stampa = document.createElement('p'); stampa.className = 'solo-stampa'; const box = tab.closest('.tab'), vuoto = document.createElement('p'); vuoto.className = 'tenue'; vuoto.textContent = 'Nessuna riga corrisponde ai filtri.'; box.before(b, stampa); box.after(vuoto);
  const applica = () => {
    const q = (st.q || '').trim().toLowerCase(), m = menu.filter(([n]) => (st.m[n] ?? '*') !== '*'), attivo = !!(q || st.p || m.length); let n = 0; const s = tot.map(() => 0);
    if (per.length) for (const k of ['da', 'al']) b.querySelector(`[data-ft="${k}"]`).parentElement.hidden = st.p !== 'date';
    for (const e of v) { const si = (!q || e.t.includes(q)) && (!per.length || nelPeriodo(e.d, st.p, st.da, st.al)) && m.every(([k]) => e.v[k] === st.m[k]); e.r.hidden = !si; if (si) { n++; tot.forEach(([, i], j) => { s[j] += cent(e.c[i].textContent); }); } }
    tutte.forEach(r => { if (r.classList.contains('tot')) r.hidden = attivo; }); box.hidden = !n; vuoto.hidden = n > 0; b.querySelector('[data-fz]').hidden = !attivo;
    const testo = attivo ? `${n} di ${v.length}${n ? tot.map(([k], j) => s[j] ? ` · ${k} ${euro(s[j])}` : '').join('') : ''}` : ''; b.querySelector('small').textContent = testo;
    stampa.textContent = attivo ? `Elenco filtrato: ${[q && `“${st.q.trim()}”`, st.p && (st.p === 'date' ? `dal ${dt(st.da || '') || 'inizio'} al ${dt(st.al || '') || 'fine'}` : per.find(x => x[0] === st.p)?.[1]), ...m.map(([k]) => `${k}: ${st.m[k] || 'non indicato'}`)].filter(Boolean).join(', ')}. ${testo}` : ''; stampa.hidden = !attivo;
  };
  // Un valore che non c'è più, per esempio dopo una modifica, non deve nascondere tutto.
  for (const [n, o] of menu) if (st.m[n] != null && !o.includes(st.m[n])) delete st.m[n]; if (st.p && !per.some(x => x[0] === st.p)) st.p = '';
  b.addEventListener('input', e => { const { ft, fm } = e.target.dataset; if (!ft && fm == null) return; e.stopPropagation(); if (ft) st[ft] = e.target.value; else if (fm != null) st.m[fm] = e.target.value; applica(); });
  b.querySelector('[data-fz]').onclick = () => { for (const k of Object.keys(st)) delete st[k]; st.m = {}; b.querySelectorAll('input').forEach(x => { x.value = ''; }); b.querySelectorAll('select:not([data-filtro])').forEach(x => { x.selectedIndex = 0; }); applica(); b.querySelector('input,select').focus(); };
  applica(); return applica;
}
function filtriPagina() {
  if (['oggi', 'impostazioni', 'report', 'cliente'].includes(vista.p) || vista.p === 'contabilita' && ['riepilogo', 'bilancio', 'imposte', 'chiusura', 'paghe', 'quadroiva', 'quadrored'].includes(vista.s)) return;
  const dove = [vista.p, ...(vista.p === 'contabilita' ? [vista.id, vista.s, vista.anno, vista.pd, vista.ct, vista.pk, vista.reg, vista.per] : [])].join('|'); if (statoFiltri.dove !== dove) statoFiltri = { dove, t: {} };
  document.querySelectorAll('#pagina .tab > table').forEach(t => { const k = [...t.tHead.rows[0].cells].map(x => x.textContent).join('|'); if (!NO_FILTRI.test(k)) filtraTabella(t, statoFiltri.t[k] ??= {}, !!t.closest('section')?.querySelector('input[type=search]')); });
}
Object.assign(azioni, { togliFiltri: k => { for (const x of k.split(' ')) { delete vista[x]; delete vista[x + 'da']; delete vista[x + 'al']; } disegna(); } });
