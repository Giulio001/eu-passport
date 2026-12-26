// ---------- Nomi e codici dei conti ----------
// Il programma lavora sulle chiavi: cambiare un nome non tocca registrazioni e calcoli. "o" conserva il nome originale.
const vociBase = () => [...Object.entries(F.NATURE).filter(x => !x[1].mia), ...Object.entries(P.PIANO).filter(([k, x]) => k !== 'p.banca' && !x.cliente)];
function applicaNomi() { const m = JSON.parse(D.impostazioni.nomi || '{}'); for (const [k, x] of vociBase()) { x.o ??= x.n; x.n = m[k] || x.o; } }
function formConti(cerca = '') {
  const cod = conti_(), voci = mieVoci(), piano = pianoMio(), nat = Object.keys(F.NATURE), pia = Object.keys(P.PIANO).filter(suo);
  const gruppi = [['Costi', [...nat, ...pia.filter(k => k.startsWith('c.'))]], ['Ricavi', pia.filter(k => k.startsWith('r.'))], ['Patrimonio', pia.filter(k => k.startsWith('p.'))], ['Aggiunti da te', Object.keys(piano)]].filter(g => g[1].length);
  const base = new Map(vociBase()), v = gruppi.flatMap(([g, ks]) => ks.map(k => { const y = base.get(k); return { k, g, n: y?.n || voci[k]?.n || piano[k]?.n || P.PIANO[k].n, o: y?.o, fisso: !y && !voci[k] && !piano[k], c: cod[k] || '' }; }));
  const riga = (x, i) => `<tr data-r="${i}" class="alto"><td><input data-n="${i}" aria-label="Nome: ${esc(x.o || x.n)}" value="${esc(x.n)}" maxlength="80" ${x.fisso ? 'disabled' : ''} autocomplete="off"><small data-o="${i}"></small></td><td><input data-c="${i}" aria-label="Codice: ${esc(x.o || x.n)}" value="${esc(x.c)}" maxlength="30" autocomplete="off" style="width:clamp(80px,14vw,130px)"></td></tr>`;
  const w = apriFinestra(`<form novalidate><h2>Nomi e codici dei conti</h2><p>Scrivi il nome che preferisci: comparirà ovunque, anche nelle stampe e in Excel. Per tornare al nome del programma cancella il testo. I codici sono facoltativi.</p><label for="nc">Cerca</label><input type="search" id="nc" value="${esc(cerca)}" placeholder="Nome o codice…" autocomplete="off"><div id="nl" style="margin-top:14px">${gruppi.map(([g]) => `<section data-g="${esc(g)}"><h3>${g}</h3>${tabella(['Nome', 'Codice'], v.map((x, i) => x.g === g ? riga(x, i) : ''))}</section>`).join('')}</div><p id="nv" class="tenue" hidden>Nessun conto trovato.</p><div class="errore" role="alert" hidden></div><div class="piede"><button type="button" data-chiudi>Annulla</button><button class="primo">Salva</button></div></form>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
  const nota = i => { const x = v[i]; $(`[data-o="${i}"]`, w).textContent = x.fisso ? 'Il nome si cambia da Prima nota, “Gestisci conti”' : x.o && x.n !== x.o ? `Nome originale: ${x.o}` : ''; };
  const filtra = () => { const q = $('#nc', w).value.trim().toLowerCase(); let n = 0; v.forEach((x, i) => { const si = !q || `${x.n} ${x.o || ''} ${F.NATURE[x.k]?.alias || ''} ${x.c}`.toLowerCase().includes(q); $(`[data-r="${i}"]`, w).hidden = !si; n += si; }); w.querySelectorAll('[data-g]').forEach(s => { s.hidden = !s.querySelector('tr[data-r]:not([hidden])'); }); $('#nv', w).hidden = n > 0; };
  v.forEach((x, i) => nota(i)); filtra(); $('#nc', w).oninput = e => { e.stopPropagation(); filtra(); }; $('#nc', w).onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  $('#nl', w).addEventListener('input', e => { const { n, c } = e.target.dataset; $('.errore', w).hidden = true; if (n != null) { v[n].n = e.target.value.trim() || v[n].o || ''; nota(n); } else if (c != null) v[c].c = e.target.value.trim(); });
  $('#nl', w).addEventListener('focusout', e => { const n = e.target.dataset.n; if (n != null && v[n].n) e.target.value = v[n].n; });
  $('form', w).addEventListener('submit', async e => {
    e.preventDefault(); const er = $('.errore', w), b = $('.primo', w), ko = (t, i) => { er.textContent = t; er.hidden = false; $('#nc', w).value = ''; filtra(); $(`[data-n="${i}"]`, w).focus(); };
    const vuoto = v.findIndex(x => !x.n); if (vuoto >= 0) return ko('Scrivi il nome di questo conto.', vuoto);
    const visti = new Map(); for (const [i, x] of v.entries()) { const t = x.n.toLowerCase(), costo = x.g === 'Costi' ? 'c' : 'p', y = visti.get(costo + t); if (y != null && (x.n !== (base.get(x.k)?.o ?? x.n) || v[y].n !== (base.get(v[y].k)?.o ?? v[y].n))) return ko(`Il nome “${x.n}” è usato due volte: scegline uno diverso.`, x.o && x.n === x.o ? y : i); visti.set(costo + t, i); }
    const nomi = {}, conti = Object.fromEntries(Object.entries(cod).filter(x => !v.some(y => y.k === x[0])));
    for (const x of v) { if (x.c) conti[x.k] = x.c; if (voci[x.k]) voci[x.k].n = x.n; else if (piano[x.k]) piano[x.k].n = x.n; else if (x.o && x.n !== x.o) nomi[x.k] = x.n; }
    b.disabled = true; try { await api('POST', 'impostazioni', { nomi: JSON.stringify(nomi), conti: JSON.stringify(conti), voci: JSON.stringify(voci), piano: JSON.stringify(piano) }); w.close(); await ricarica('Nomi e codici salvati'); } catch (x) { er.textContent = x.message; er.hidden = false; b.disabled = false; }
  });
}
