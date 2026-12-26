// Strumenti comuni: chiamate al programma, moduli, messaggi.
const $ = (s, d = document) => d.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const euro = c => c == null ? '' : (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const perCampo = c => c == null || c === '' ? '' : (c / 100).toFixed(2).replace('.', ',');
const dt = s => s ? s.split('-').reverse().join('/') : '';
const oggi = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const fra = n => { const d = new Date(oggi() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function api(metodo, url, corpo) {
  const o = { method: metodo, headers: { 'X-Gestionale': '1' } };
  if (corpo instanceof FormData) o.body = corpo;
  else if (corpo !== undefined) { o.body = JSON.stringify(corpo); o.headers['Content-Type'] = 'application/json'; }
  let r;
  try { r = await fetch('/api/' + url, o); } catch { throw Error('Il programma è chiuso. Riaprilo con un doppio clic.'); }
  const v = await r.json().catch(() => ({ errore: 'Risposta non valida' }));
  if (r.status === 401 && url !== 'accesso') { if (D.clienti) { bloccaSchermo(); throw Error('Il programma si era bloccato: quello che hai scritto è ancora qui. Premi di nuovo il pulsante.'); } mostraAccesso(true); }
  if (!r.ok) throw Error(v.errore);
  if (metodo !== 'GET' && !/^(accesso|blocca|esci|foglio|excel)/.test(url)) canale?.postMessage('cambiato');
  return v;
}
// annulla: funzione che ripristina quanto appena eliminato.
function messaggio(t, ko, annulla) {
  const d = document.createElement('div'); d.textContent = t; if (ko) d.className = 'ko';
  if (annulla) { const b = document.createElement('button'); b.type = 'button'; b.className = 'annulla'; b.textContent = 'Annulla'; b.onclick = async () => { d.remove(); try { await annulla(); } catch (x) { messaggio(x.message, 1); } }; d.append(b); }
  $('#messaggi').replaceChildren(d); setTimeout(() => d.remove(), annulla ? 12000 : ko ? 9000 : 4000);
}
const finestra = () => $('#finestra');
// Se in una finestra è stato scritto qualcosa, prima di chiuderla si chiede conferma.
let scritto = false;
function chiudiFinestra() {
  const f = finestra(); if (!scritto) return f.close(); if ($('.perdi', f)) return $('.perdi button', f).focus();
  const d = document.createElement('div'); d.className = 'perdi'; d.setAttribute('role', 'alert');
  d.innerHTML = '<span>Ci sono dati non salvati.</span><button type="button" class="piccolo">Continua a modificare</button><button type="button" class="piccolo pericolo">Chiudi senza salvare</button>';
  const [a, b] = d.querySelectorAll('button'), prima = document.activeElement; a.onclick = () => { d.remove(); prima?.isConnected && prima.focus(); }; b.onclick = () => f.close();
  f.append(d); a.focus();
}
function apriFinestra(html) { const f = finestra(); scritto = false; f.innerHTML = html; if (!f.open) f.showModal(); f.scrollTop = 0; return f; }

function campo(c, v) {
  const id = 'c-' + c.k, val = c.t === 'euro' ? perCampo(v) : v ?? '', com = `id="${id}" name="${c.k}" ${c.req ? 'required' : ''}`;
  const aiuto = c.aiuto ? `<small>${esc(c.aiuto)}</small>` : '';
  if (c.t === 'titolo') return `<h3 data-campo="${c.k}">${esc(c.l)}</h3>`;
  if (c.t === 'check') return `<div class="largo" data-campo="${c.k}"><label class="spunta"><input type="checkbox" ${com} ${v ? 'checked' : ''}><span>${esc(c.l)}${aiuto}</span></label></div>`;
  let x;
  if (c.t === 'select') {
    const opt = c.opt.map(o => Array.isArray(o) ? o : [o, o]);
    if (val !== '' && !opt.some(o => String(o[0]) === String(val))) opt.push([val, val]);
    x = `<select ${com}>${opt.map(([a, b]) => `<option value="${esc(a)}" ${String(a) === String(val) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
  } else if (c.t === 'area') x = `<textarea ${com} rows="${c.righe || 3}">${esc(val)}</textarea>`;
  else x = `<input ${com} type="${c.t === 'date' ? 'date' : c.t === 'password' ? 'password' : 'text'}" ${c.t === 'date' ? 'min="1900-01-01" max="2199-12-31"' : ''} ${c.t === 'euro' || c.t === 'num' ? 'inputmode="decimal"' : ''} value="${esc(val)}" autocomplete="off">`;
  return `<div data-campo="${c.k}" ${c.largo || c.t === 'area' ? 'class="largo"' : ''}><label for="${id}">${esc(c.l)}${c.req ? '' : c.t === 'select' ? '' : ' <span class="tenue" style="font-weight:400">(facoltativo)</span>'}</label>${x}${aiuto}<small data-nota></small></div>`;
}
function leggiCampi(f, campi) {
  const o = {};
  for (const c of campi) {
    if (c.t === 'titolo') continue;
    const i = f.elements[c.k];
    if (c.t === 'check') o[c.k] = i.checked;
    else if (c.t === 'euro') { o[c.k] = Calcoli.euroInCent(i.value); if (Number.isNaN(o[c.k])) throw Error(`${c.l}: scrivi un importo come 1.250,00`); if (o[c.k] == null && c.zero) o[c.k] = 0; }
    else if (c.t === 'num') { o[c.k] = Calcoli.numero(i.value || 0); if (Number.isNaN(o[c.k])) throw Error(`${c.l}: scrivi un numero`); }
    else o[c.k] = i.value.trim();
  }
  return o;
}
// modulo apre una finestra con i campi indicati. `se` nasconde i campi non pertinenti; `cambia` aggiorna note e valori.
function modulo({ titolo, intro, campi, valori = {}, bottone = 'Salva', salva, elimina, cambia }) {
  const f = apriFinestra(`<form novalidate><h2>${esc(titolo)}</h2>${intro ? `<p>${esc(intro)}</p>` : ''}<div class="campi">${campi.map(c => campo(c, valori[c.k] ?? c.def)).join('')}</div>
    <div class="errore" role="alert" hidden></div><div class="piede">${elimina ? '<button type="button" class="pericolo" data-elimina>Elimina</button>' : ''}<button type="button" data-chiudi>Annulla</button><button class="primo">${esc(bottone)}</button></div></form>`);
  const form = $('form', f), err = $('.errore', f), ko = e => { err.textContent = e.message || e; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); };
  const grezzi = () => Object.fromEntries(campi.filter(c => c.t !== 'titolo').map(c => [c.k, c.t === 'check' ? form.elements[c.k].checked : form.elements[c.k].value]));
  const nota = (k, t) => { $(`[data-campo="${k}"] [data-nota]`, form).textContent = t || ''; };
  const agg = k => { const v = grezzi(); for (const c of campi) if (c.se) $(`[data-campo="${c.k}"]`, form).hidden = !c.se(v); cambia?.(v, nota, form, k); };
  form.addEventListener('input', e => agg(e.target.name)); agg();
  form.addEventListener('submit', async e => {
    e.preventDefault(); err.hidden = true; const b = $('.primo', form);
    for (const c of campi) if (c.req && !$(`[data-campo="${c.k}"]`, form).hidden && !form.elements[c.k].value.trim()) { form.elements[c.k].focus(); return ko(form.elements[c.k].validity.badInput ? `${c.l}: data non valida` : `Compila il campo "${c.l}".`); }
    const rotto = [...form.elements].find(x => x.type === 'date' && !x.validity.valid && (x.value || x.validity.badInput)); if (rotto) { rotto.focus(); return ko('Controlla la data indicata.'); }
    b.disabled = true;
    try { await salva(leggiCampi(form, campi)); } catch (x) { ko(x); } finally { b.disabled = false; }
  });
  if (elimina) $('[data-elimina]', f).onclick = () => elimina();
  $('input:not([type=checkbox]),select', form)?.focus();
}
// Trasforma un menu lungo in un campo dove si scrive per cercare. Il menu resta nascosto e conserva il valore.
let nMenu = 0;
function cercabile(sel, trova, scelto) {
  const voci = [...sel.options].map(o => [o.value, o.textContent]), i = document.createElement('input'), l = document.createElement('div'), id = 'menu-' + ++nMenu; let v = [], n = -1;
  Object.assign(i, { type: 'text', autocomplete: 'off', placeholder: 'Scrivi per cercare…' }); Object.assign(l, { id, className: 'menu-voci', popover: 'manual' });
  for (const [k, x] of Object.entries({ role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id, 'aria-autocomplete': 'list' })) i.setAttribute(k, x);
  l.setAttribute('role', 'listbox'); const nome = sel.getAttribute('aria-label') || sel.labels[0]?.textContent || 'Voci'; i.setAttribute('aria-label', nome); l.setAttribute('aria-label', nome);
  sel.hidden = true; sel.after(i); sel.closest('dialog').append(l);
  const mostra = () => { i.value = sel.value ? sel.selectedOptions[0].textContent : ''; i.title = i.value; }, aperto = () => l.matches(':popover-open');
  const posiziona = () => { const r = i.getBoundingClientRect(), sotto = innerHeight - r.bottom - 10, su = sotto < 200 && r.top > sotto, w = Math.min(Math.max(r.width, 330), innerWidth - 16);
    Object.assign(l.style, { width: w + 'px', left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px', maxHeight: Math.min(320, su ? r.top - 10 : sotto) + 'px', top: su ? 'auto' : r.bottom + 4 + 'px', bottom: su ? innerHeight - r.top + 4 + 'px' : 'auto' }); };
  const scorre = e => { if (e.target !== l) posiziona(); };
  const chiudi = () => { document.removeEventListener('scroll', scorre, true); if (aperto()) l.hidePopover(); i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); };
  const evidenzia = x => { n = x; [...l.children].forEach((e, k) => e.setAttribute('aria-selected', k === n)); const e = v.length && l.children[n]; if (e) { i.setAttribute('aria-activedescendant', e.id); e.scrollIntoView({ block: 'nearest' }); } else i.removeAttribute('aria-activedescendant'); };
  const apri = q => {
    v = trova(q, voci.filter(x => x[0])); l.innerHTML = v.length ? v.map((x, k) => `<div role="option" id="${id}-${k}" data-k="${k}">${esc(x[1])}</div>`).join('') : '<div role="option" aria-disabled="true" class="tenue">Nessuna voce trovata</div>';
    if (!aperto()) { l.showPopover(); document.addEventListener('scroll', scorre, true); } posiziona();
    i.setAttribute('aria-expanded', 'true'); evidenzia(q ? (v.length ? 0 : -1) : v.findIndex(x => x[0] === sel.value));
  };
  const scegli = (k, tasto) => { sel.value = v[k][0]; chiudi(); sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); if (tasto) scelto?.(i); };
  sel.addEventListener('change', mostra); mostra();
  i.addEventListener('focus', () => i.select()); i.addEventListener('click', () => { if (!aperto()) apri(''); });
  i.addEventListener('input', e => { e.stopPropagation(); apri(i.value); });
  i.addEventListener('blur', () => { chiudi(); mostra(); });
  i.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!aperto()) return apri(''); if (v.length) evidenzia((n + (e.key === 'ArrowDown' ? 1 : n < 0 ? 0 : -1) + v.length) % v.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (aperto() && n >= 0) scegli(n, true); }
    else if (e.key === 'Escape' && aperto()) { e.preventDefault(); e.stopPropagation(); chiudi(); mostra(); i.select(); }
  });
  l.addEventListener('pointerdown', e => e.preventDefault()); l.addEventListener('click', e => { const o = e.target.closest('[data-k]'); if (o) scegli(+o.dataset.k); });
  return i;
}
function conferma(titolo, testo, bottone, fai) {
  const f = apriFinestra(`<div class="dentro"><h2>${esc(titolo)}</h2><p>${esc(testo)}</p><div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi autofocus>Annulla</button><button class="pericolo" id="si">${esc(bottone)}</button></div></div>`);
  $('#si').onclick = async e => { e.target.disabled = true; try { await fai(); } catch (x) { const r = $('.errore', f); r.textContent = x.message; r.hidden = false; e.target.disabled = false; } };
}
function scegliFile(accetta, fai) {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = accetta;
  i.onchange = () => i.files.length && fai([...i.files]); i.click();
}
function scaricaCSV(nome, righe) {
  // L'apostrofo impedisce a Excel di eseguire come formula un testo che inizia con = + - @
  const cella = v => { v = String(v ?? ''); if (/^[=+@\t\r]|^-(?![\d.,]+$)/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + righe.map(r => r.map(cella).join(';')).join('\r\n')], { type: 'text/csv' }));
  a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const tabella = (teste, righe, vuoto) => righe.length ? `<div class="tab"><table><thead><tr>${teste.map((t, i) => { if (!t) return `<th scope="col"><span class="nascosto">${i ? 'Azioni' : 'Scelta'}</span></th>`; const n = t[0] === '>'; return `<th scope="col" ${n ? 'class="num"' : ''}>${esc(n ? t.slice(1) : t)}</th>`; }).join('')}</tr></thead><tbody>${righe.join('')}</tbody></table></div>` : `<p class="tenue">${esc(vuoto)}</p>`;
