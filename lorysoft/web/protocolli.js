// ---------- Protocolli: automatici o decisi da chi tiene la contabilità ----------
const protManuale = id => (D.parametri.find(p => p.cliente_id === +id && p.anno === '0000' && p.chiave === 'protocollo_manuale')?.valore ?? D.impostazioni.protocollo_manuale) === '1';
const serieDi = (id, verso, anno) => di('fatture', +id).filter(f => f.verso === verso && f.registrata.startsWith(anno));
// Controlla una numerazione: v è un elenco di { p: numero o vuoto, r: data di registrazione }.
function esameNumeri(v) {
  const n = v.filter(x => x.p).sort((a, b) => a.p - b.p), visti = new Set(), doppi = new Set(), buchi = []; let ordine = 0;
  n.forEach((x, i) => { if (visti.has(x.p)) doppi.add(x.p); visti.add(x.p); if (i && x.r < n[i - 1].r) ordine++; });
  if (n.length) for (let i = n[0].p; i < n.at(-1).p && buchi.length < 1000; i++) if (!visti.has(i)) buchi.push(i);
  return { doppi: [...doppi], buchi, ordine, senza: v.length - n.length };
}
// Nuovi numeri dopo aver dato il numero p alla fattura id. Se è già usato: scambia, oppure sposta le altre.
// Spostando in avanti, quelle in mezzo tornano indietro di uno; altrimenti le successive avanzano fino al primo numero libero.
function nuoviNumeri(serie, id, p, come) {
  const m = new Map(serie.map(f => [f.id, f.protocollo || 0])), prima = m.get(id), chi = n => [...m].find(([k, v]) => v === n && k !== id)?.[0]; let altro = p && chi(p); m.set(id, p);
  if (altro && come === 'scambia') m.set(altro, prima);
  else if (altro && prima && prima < p) { for (const [k, v] of m) if (k !== id && v > prima && v <= p) m.set(k, v - 1); }
  else for (let n = p; altro; ) { const dopo = [...m].find(([k, v]) => v === n + 1 && k !== altro)?.[0]; m.set(altro, ++n); altro = dopo; }
  return m;
}
const mandaNumeri = (cid, verso, anno, numeri, manuale) => api('POST', 'protocolli', { cliente_id: +cid, verso, anno, manuale, numeri });

function formProtocollo(id) {
  const f = D.fatture.find(x => x.id === +id), anno = f.registrata.slice(0, 4), serie = serieDi(f.cliente_id, f.verso, anno), man = protManuale(f.cliente_id), usato = n => serie.find(x => x.id !== f.id && x.protocollo === +n);
  modulo({ titolo: `Protocollo della fattura ${f.numero}`, intro: `${f.controparte}, ${dt(f.data)}. ${REGISTRO[f.verso]} ${anno}. Se hai già stampato il registro, non cambiare il numero.`, valori: { p: f.protocollo || Math.max(0, ...serie.map(x => x.protocollo || 0)) + 1, r: f.registrata, come: 'scambia' },
    campi: [{ k: 'p', l: 'Numero di protocollo', t: 'num', req: !man, aiuto: man ? 'Lascia vuoto per decidere dopo' : '' }, { k: 'r', l: 'Data di registrazione', t: 'date', req: true, aiuto: 'Decide il periodo IVA' },
      { k: 'come', l: 'Questo numero è già usato', t: 'select', largo: true, se: v => !!usato(v.p), opt: [['scambia', f.protocollo ? 'Scambia i due numeri' : 'Prendi il numero: l’altra resta senza'], ['sposta', 'Inserisci qui e sposta le altre']] }],
    cambia: (v, nota) => { const u = usato(v.p); nota('come', u ? `Ora il ${u.protocollo} è della fattura ${u.numero} di ${u.controparte}.` : ''); },
    async salva(v) {
      if (v.p && !(Number.isInteger(v.p) && v.p > 0)) throw Error('Scrivi un numero intero maggiore di zero.');
      const m = nuoviNumeri(serie, f.id, v.p || 0, v.come);
      await mandaNumeri(f.cliente_id, f.verso, anno, serie.filter(x => x.id === f.id || m.get(x.id) !== (x.protocollo || 0)).map(x => ({ id: x.id, protocollo: m.get(x.id), registrata: x.id === f.id ? v.r : x.registrata }))); await ricarica('Protocollo aggiornato');
    } });
}

// Tutte le fatture di un registro: numeri e date si scrivono a mano, oppure si numerano in un colpo nell'ordine scelto.
function formProtocolli(k) {
  let [cid, verso, anno] = k.split('|'); anno ||= String(vista.anno); const c = cl(+cid); if (!verso) { const s = di('fatture', c.id).find(f => !f.protocollo && f.registrata.startsWith(anno)); verso = s?.verso || (serieDi(cid, 'ricevuta', anno).length ? 'ricevuta' : serieDi(cid, 'emessa', anno).length ? 'emessa' : 'ricevuta'); }
  const v = serieDi(cid, verso, anno).sort((x, y) => ordProt(x) - ordProt(y)), man = protManuale(cid);
  const w = apriFinestra(`<form class="dentro" novalidate>${titoloInfo(`Protocolli ${anno}`, 'protocolli')}<p>${esc(c.nome)}. Scrivi i numeri a mano, oppure spunta le fatture nell’ordine che vuoi e premi “Numera”.</p>
    <div class="campi"><div><label for="pm">Nuove fatture</label><select id="pm"><option value="0">Automatica: il numero lo dà il programma</option><option value="1" ${man ? 'selected' : ''}>Manuale: il numero lo decido io</option></select></div><div><label for="pv">Registro</label><select id="pv">${['ricevuta', 'emessa'].map(x => `<option value="${x}" ${x === verso ? 'selected' : ''}>${REGISTRO[x]} (${serieDi(cid, x, anno).length})</option>`).join('')}</select></div></div>
    ${v.length ? `<div class="azioni filtri" style="margin:14px 0 10px"><label>Ordine <select id="po"><option value="spunta">Come le ho spuntate</option><option value="registrata">Data di registrazione</option><option value="data">Data della fattura</option><option value="controparte">Fornitore o cliente</option></select></label><label>Dal numero <input type="number" id="pn" min="1" step="1" style="width:110px"></label><button type="button" id="pf">Numera</button><button type="button" id="pt">Spunta tutte</button><button type="button" id="ps">Togli i numeri</button></div>` : ''}
    ${tabella(['', 'Protocollo', 'Registrata il', 'Fattura', REGISTRO[verso] === 'Vendite' ? 'Cliente' : 'Fornitore', '>Totale'], v.map((f, i) => `<tr><td><label class="spunta"><input type="checkbox" data-s="${i}" aria-label="Scegli la fattura ${esc(f.numero)} di ${esc(f.controparte)}"><span data-o></span></label></td><td><input type="number" min="1" step="1" data-p value="${f.protocollo || ''}" aria-label="Protocollo della fattura ${esc(f.numero)}" style="width:110px"></td><td><input type="date" data-r min="${f.data > anno ? f.data : anno + '-01-01'}" max="${anno}-12-31" value="${f.registrata}" aria-label="Data di registrazione della fattura ${esc(f.numero)}"></td><td>${esc(f.numero)}${f.annullata ? ' <span class="tag">Annullata</span>' : ''}<br><small>${dt(f.data)}</small></td><td>${esc(f.controparte)}</td><td class="num">${euro(f.totale)}</td></tr>`), `Nessuna fattura nel registro ${REGISTRO[verso].toLowerCase()} del ${anno}.`)}
    <p id="pe" role="status"></p><div class="errore" role="alert" hidden></div><div class="piede"><button type="button" data-az="numerazione" data-id="${c.id}|${anno}">Primo numero dell’anno</button><button type="button" data-chiudi>Annulla</button><button class="primo">Salva</button></div></form>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
  const righe = [...w.querySelectorAll('[data-s]')].map((s, i) => { const t = s.closest('tr'); return { f: v[i], s, o: $('[data-o]', t), p: $('[data-p]', t), r: $('[data-r]', t) }; }), err = $('.errore', w); let scelte = [];
  const massimo = () => Math.max(0, ...righe.filter(x => !scelte.includes(x)).map(x => +x.p.value || 0));
  const esame = () => {
    err.hidden = true; righe.forEach(x => { x.o.textContent = scelte.includes(x) ? scelte.indexOf(x) + 1 + 'ª' : ''; });
    const e = esameNumeri(righe.map(x => ({ p: +x.p.value || 0, r: x.r.value }))), t = [], e5 = n => n.slice(0, 5).join(', ') + (n.length > 5 ? '…' : '');
    if (e.doppi.length) t.push(`<b>Numeri ripetuti: ${e5(e.doppi)}.</b>`); if (e.senza) t.push(`${e.senza === 1 ? 'Una fattura' : e.senza + ' fatture'} senza numero${$('#pm', w).value === '1' ? '' : ': al salvataggio lo riceve in automatico'}.`);
    if (e.buchi.length) t.push(`Numeri mancanti: ${e5(e.buchi)}.`); if (e.ordine) t.push('I numeri non seguono la data di registrazione: puoi salvare lo stesso.');
    if ($('#pe', w)) $('#pe', w).innerHTML = v.length ? t.join(' ') || 'La numerazione è completa e in ordine.' : ''; if ($('#pf', w)) { $('#pf', w).textContent = scelte.length ? `Numera le ${scelte.length} spuntate` : 'Numera tutte'; $('#ps', w).disabled = $('#pm', w).value !== '1'; } righe.forEach(x => x.p.setAttribute('aria-invalid', e.doppi.includes(+x.p.value)));
  };
  let primoScritto = false; const proponi = () => { if ($('#pn', w) && !primoScritto) $('#pn', w).value = scelte.length ? massimo() + 1 : Math.min(...righe.map(x => +x.p.value || Infinity), Infinity) === Infinity ? D.protocolli.find(x => x.cliente_id === c.id && x.verso === verso && x.anno === anno)?.iniziale || 1 : Math.min(...righe.map(x => +x.p.value || Infinity)); };
  const agg = () => { proponi(); esame(); };
  righe.forEach(x => { x.s.onchange = () => { scelte = x.s.checked ? [...scelte, x] : scelte.filter(y => y !== x); agg(); }; x.p.oninput = x.r.onchange = agg; });
  $('#pm', w).onchange = esame; $('#pv', w).onchange = e => { const vai = () => formProtocolli(`${cid}|${e.target.value}|${anno}`); vai(); };
  if (v.length) {
    $('#pn', w).oninput = () => { primoScritto = true; };
    $('#pt', w).onclick = () => { const si = scelte.length < righe.length; scelte = si ? [...scelte, ...righe.filter(x => !scelte.includes(x))] : []; righe.forEach(x => { x.s.checked = si; }); $('#pt', w).textContent = si ? 'Togli le spunte' : 'Spunta tutte'; agg(); };
    $('#ps', w).onclick = () => { (scelte.length ? scelte : righe).forEach(x => { x.p.value = ''; }); esame(); scritto = true; };
    $('#pf', w).onclick = () => {
      const n = +$('#pn', w).value, o = $('#po', w).value, g = scelte.length ? scelte : righe, val = x => o === 'registrata' ? x.r.value : o === 'data' ? x.f.data : x.f.controparte;
      if (!Number.isInteger(n) || n < 1) { err.textContent = 'Indica da quale numero partire.'; err.hidden = false; return $('#pn', w).focus(); }
      (o === 'spunta' ? g : [...g].sort((a, b) => val(a).localeCompare(val(b), 'it') || a.f.data.localeCompare(b.f.data) || a.f.id - b.f.id)).forEach((x, i) => { x.p.value = n + i; }); scelte = []; righe.forEach(x => { x.s.checked = false; }); $('#pt', w).textContent = 'Spunta tutte'; primoScritto = false; scritto = true; agg();
    };
  }
  agg();
  $('form', w).onsubmit = async e => {
    e.preventDefault(); const b = $('.piede .primo', w), ko = (t, x) => { err.textContent = t; err.hidden = false; (x || err).scrollIntoView({ block: 'nearest' }); x?.focus(); };
    for (const x of righe) { if (x.p.validity.badInput || x.p.value && !(Number.isInteger(+x.p.value) && +x.p.value > 0)) return ko(`Fattura ${x.f.numero}: scrivi un numero intero maggiore di zero.`, x.p); if (!x.r.value || !x.r.validity.valid) return ko(`Fattura ${x.f.numero}: la data di registrazione deve essere del ${anno} e non prima della data della fattura.`, x.r); }
    const m = $('#pm', w).value === '1', n = righe.map(x => ({ id: x.f.id, protocollo: +x.p.value || 0, registrata: x.r.value, f: x.f })).filter(x => x.protocollo !== (x.f.protocollo || 0) || x.registrata !== x.f.registrata).map(({ f, ...x }) => x);
    b.disabled = true; try { await mandaNumeri(cid, verso, anno, n, m === man ? null : m); await ricarica('Protocolli aggiornati'); } catch (x) { ko(x.message); b.disabled = false; }
  };
}
Object.assign(azioni, { protocollo: id => formProtocollo(+id), protocolli: k => formProtocolli(k) });
