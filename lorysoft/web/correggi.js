'use strict';
// Correzione di una fattura e registrazione a mano (fatture di carta o estere).
const NATIVA = [['', '—'], ['N1', 'N1 Escluse art. 15'], ['N2.1', 'N2.1 Non soggette (territorialità)'], ['N2.2', 'N2.2 Non soggette, altri casi e forfettari'], ['N3.1', 'N3.1 Esportazioni'], ['N3.2', 'N3.2 Cessioni intra UE'], ['N3.3', 'N3.3 San Marino'], ['N3.4', 'N3.4 Assimilate all’esportazione'], ['N3.5', 'N3.5 Dichiarazione d’intento'], ['N3.6', 'N3.6 Altre non imponibili'], ['N4', 'N4 Esente'], ['N5', 'N5 Regime del margine'], ...['N6.1 Rottami', 'N6.2 Oro e argento', 'N6.3 Subappalto edile', 'N6.4 Fabbricati', 'N6.5 Cellulari', 'N6.6 Prodotti elettronici', 'N6.7 Edilizia e pulizie', 'N6.8 Energia', 'N6.9 Altri casi'].map(t => [t.slice(0, 4), t + ' (reverse charge)']), ['N7', 'N7 IVA in altro Stato UE']];
// Aggiorna il riepilogo IVA quando cambiano le righe. Conserva la parte che non viene dalle righe, come la cassa previdenziale.
function formFattura(f, cid) {
  const c = cl(cid), segno = f && /TD0[48]/.test(f.tipo) ? -1 : 1, chiave = x => `${x.aliquota}|${x.natura_iva}`;
  const righe = f ? (X.righe.get(f.id) || []).map(r => ({ ...r, importo: r.importo * segno })) : [{ id: 0, descrizione: '', importo: 0, aliquota: 22, natura_iva: '' }];
  let al = f ? (X.aliquote.get(f.id) || []).map(q => ({ ...q, imponibile: q.imponibile * segno, imposta: q.imposta * segno })) : [];
  const dalleRighe = k => C.somma(righe.filter(r => chiave(r) === k), r => r.importo), somma = () => C.somma(al, q => q.imponibile + q.imposta);
  al.forEach(q => { q.fuori = q.imponibile - dalleRighe(chiave(q)); });
  let extra = f ? f.totale * segno - somma() : 0;
  const v = f || { verso: 'ricevuta', tipo: 'TD01', registrata: oggi() }, camp = [
    ...(f ? [] : [{ k: 'verso', l: 'Registro', t: 'select', opt: [['ricevuta', 'Acquisti: fattura ricevuta'], ['emessa', 'Vendite: fattura emessa']], largo: true }]),
    { k: 'controparte', l: 'Fornitore o cliente', req: true }, { k: 'controparte_codice', l: 'Partita IVA o codice fiscale', aiuto: 'Serve per ricordare le associazioni' },
    { k: 'tipo', l: 'Tipo', t: 'select', opt: Object.entries(TIPODOC).map(([k, t]) => [k, `${t} (${k})`]) }, { k: 'numero', l: 'Numero', req: true }, { k: 'data', l: 'Data fattura', t: 'date', req: true }, { k: 'registrata', l: 'Data di registrazione', t: 'date', req: true, aiuto: 'Decide il periodo della liquidazione IVA' },
    { k: 'scadenza', l: 'Scadenza del pagamento', t: 'date' }, { k: 'modalita', l: 'Modo di pagamento', t: 'select', opt: [['', 'Non indicato'], ...Object.entries({ ...(MODALITA[v.modalita] ? { [v.modalita]: MODALITA[v.modalita] } : {}), MP05: 'Bonifico', MP08: 'Carta o POS', MP01: 'Contanti', MP02: 'Assegno', MP19: 'Addebito diretto' })] },
    { k: 'ritenuta', l: 'Ritenuta d’acconto', t: 'euro', zero: true }, { k: 'forf', l: 'Il fornitore è in regime forfettario', t: 'check' }];
  const val = { ...v, ritenuta: (v.ritenuta || 0) * segno, forf: /^RF(19|21)$/.test(v.regime_fornitore) };
  const pagato = f && D.movimenti.some(m => m.fattura_id === f.id);
  const w = apriFinestra(`<form novalidate><h2>${f ? `Correggi la fattura ${esc(f.numero)}` : 'Registra una fattura a mano'}</h2><p>${esc(c.nome)}. ${f ? `Protocollo ${prot(f)}: qui non cambia. Se hai già stampato il registro o versato l’IVA di questo periodo, valuta se vanno rifatti.` : 'Per fatture di carta o di fornitori esteri. Il protocollo viene assegnato quando salvi.'}${/TD0[48]/.test(v.tipo) ? ' Scrivi gli importi in positivo: per le note di credito il segno lo mette il programma.' : ''}</p>${pagato ? '<p class="avviso">Questa fattura ha pagamenti registrati. Se cambi gli importi o le aliquote, controlla anche quelli in Prima nota.</p>' : ''}
    <div class="campi">${camp.map(x => campo(x, val[x.k])).join('')}</div><h3>Righe</h3><div id="rg"></div><button type="button" id="piu" class="piccolo">Aggiungi riga</button>
    <h3>Riepilogo IVA</h3><p class="tenue">Si aggiorna da solo quando cambi le righe. Puoi correggerlo se la fattura riporta importi diversi.</p><div id="ri"></div>
    <div class="campi" style="margin-top:14px">${campo({ k: 'totale', l: 'Totale fattura', t: 'euro', req: true, aiuto: 'Comprende IVA, cassa e bollo' }, f ? f.totale * segno : 0)}</div>
    <div class="errore" role="alert" hidden></div><div class="piede"><button type="button" data-chiudi>Annulla</button><button class="primo">Salva</button></div></form>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
  const form = $('form', w), tot = form.elements.totale, ko = t => { const e = $('.errore', w); e.textContent = t; e.hidden = !t; if (t) e.scrollIntoView({ block: 'nearest' }); };
  const cella = (g, i, k, x, l, stile) => `<input data-g="${g}" data-i="${i}" data-k="${k}" aria-label="${l}, riga ${i + 1}" value="${esc(x)}" ${k === 'descrizione' ? '' : 'inputmode="decimal"'} style="${stile}" autocomplete="off">`;
  const num = n => String(n).replace('.', ',');
  const nat = (r, i) => `<select data-g="r" data-i="${i}" data-k="natura_iva" aria-label="Motivo senza IVA, riga ${i + 1}" style="max-width:190px" ${r.aliquota ? 'disabled' : ''}>${[...NATIVA, ...(NATIVA.some(n => n[0] === r.natura_iva) ? [] : [[r.natura_iva, r.natura_iva]])].map(([k, t]) => `<option value="${esc(k)}" ${k === r.natura_iva ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const disRighe = () => { $('#rg', w).innerHTML = tabella(['Descrizione', 'Imponibile', 'IVA %', 'Se 0%, motivo', ''], righe.map((r, i) => `<tr><td>${cella('r', i, 'descrizione', r.descrizione, 'Descrizione', 'min-width:200px')}</td><td>${cella('r', i, 'importo', perCampo(r.importo), 'Imponibile', 'width:110px;text-align:right')}</td><td>${cella('r', i, 'aliquota', num(r.aliquota), 'Aliquota IVA', 'width:64px;text-align:right')}</td><td>${nat(r, i)}</td><td class="fine">${righe.length > 1 ? `<button type="button" class="piccolo pericolo" data-via="${i}" aria-label="Togli riga ${i + 1}">Togli</button>` : ''}</td></tr>`)); };
  const disIva = () => { $('#ri', w).innerHTML = tabella(['Aliquota o motivo', 'Imponibile', 'Imposta'], al.map((q, i) => `<tr><td>${q.aliquota ? pct(q.aliquota) : esc(q.natura_iva || '0%')}</td><td>${cella('q', i, 'imponibile', perCampo(q.imponibile), 'Imponibile del riepilogo', 'width:130px;text-align:right')}</td><td>${cella('q', i, 'imposta', perCampo(q.imposta), 'Imposta', 'width:130px;text-align:right')}</td></tr>`), 'Scrivi prima una riga.'); };
  const totale = () => { tot.value = perCampo(somma() + extra); };
  const ricalcola = () => {
    const chiavi = [...new Set([...al.filter(q => q.fuori || righe.some(r => chiave(r) === chiave(q))).map(chiave), ...righe.map(chiave)])];
    al = chiavi.map(k => {
      const q = al.find(x => chiave(x) === k) || { aliquota: +k.split('|')[0], natura_iva: k.split('|')[1], esigibilita: al[0]?.esigibilita || '', imponibile: null, imposta: 0, fuori: 0 }, i = q.fuori + dalleRighe(k);
      return i === q.imponibile ? q : { ...q, imponibile: i, imposta: Math.round(i * q.aliquota / 100) };
    });
    disIva(); totale();
  };
  disRighe(); f ? disIva() : ricalcola();
  // I calcoli seguono la digitazione: se partissero solo uscendo dal campo, il modulo si sposterebbe sotto il clic su Salva.
  const cambia = e => {
    const ultimo = e.type === 'change';
    const t = e.target, { g, i, k } = t.dataset; ko('');
    if (t === tot) { const n = C.euroInCent(tot.value); if (Number.isNaN(n)) return ultimo && ko('Totale: scrivi un importo come 1.250,00'); extra = (n || 0) - somma(); return; }
    if (!g) return;
    const o = (g === 'r' ? righe : al)[i];
    if (k === 'descrizione' || k === 'natura_iva') o[k] = t.value.trim();
    else { const n = k === 'aliquota' ? C.numero(t.value || 0) : C.euroInCent(t.value) ?? 0; if (Number.isNaN(n) || (k === 'aliquota' && (n < 0 || n > 100))) { if (!ultimo) return; t.setAttribute('aria-invalid', 'true'); return ko(k === 'aliquota' ? 'L’aliquota deve essere un numero tra 0 e 100.' : 'Scrivi un importo come 1.250,00'); } t.removeAttribute('aria-invalid'); o[k] = n; }
    if (k === 'aliquota') { const s = $(`select[data-i="${i}"]`, $('#rg', w)); s.disabled = !!o.aliquota; if (o.aliquota) { o.natura_iva = ''; s.value = ''; } }
    if (g === 'r') { if (k !== 'descrizione') ricalcola(); } else { if (k === 'imponibile') o.fuori = o.imponibile - dalleRighe(chiave(o)); totale(); }
  };
  form.addEventListener('input', cambia); form.addEventListener('change', cambia);
  $('#piu', w).onclick = () => { const u = righe[righe.length - 1]; righe.push({ id: 0, descrizione: '', importo: 0, aliquota: u.aliquota, natura_iva: u.natura_iva }); disRighe(); $(`[data-g=r][data-i="${righe.length - 1}"]`, w).focus(); };
  $('#rg', w).addEventListener('click', e => { const b = e.target.closest('[data-via]'); if (b) { righe.splice(+b.dataset.via, 1); disRighe(); ricalcola(); } });
  form.addEventListener('submit', async e => {
    e.preventDefault(); const b = $('.primo', form); ko('');
    try {
      const x = leggiCampi(form, [...camp, { k: 'totale', l: 'Totale fattura', t: 'euro', zero: true }]);
      for (const k of camp) if (k.req && !x[k.k]) { form.elements[k.k].focus(); throw Error(`Compila il campo “${k.l}”.`); }
      if ($('[aria-invalid]', form)) throw Error('Correggi gli importi segnalati.');
      const m = righe.findIndex(r => !r.descrizione); if (m >= 0) throw Error(`Scrivi la descrizione della riga ${m + 1}.`);
      const n = righe.findIndex(r => !r.aliquota && !r.natura_iva); if (n >= 0) throw Error(`Riga ${n + 1}: con aliquota 0 scegli il motivo.`);
      if (!f && !x.totale) throw Error('Scrivi l’importo della fattura.');
      const { forf, ...resto } = x; b.disabled = true;
      await api('POST', 'fattura', { ...resto, id: f?.id || 0, cliente_id: cid, verso: f ? f.verso : x.verso, regime_fornitore: forf ? (v.regime_fornitore === 'RF21' ? 'RF21' : 'RF19') : /^RF(19|21)$/.test(v.regime_fornitore) ? '' : v.regime_fornitore || '',
        righe: righe.map(r => ({ id: r.id, descrizione: r.descrizione, importo: r.importo, aliquota: r.aliquota, natura_iva: r.natura_iva })), aliquote: al.map(q => ({ aliquota: q.aliquota, natura_iva: q.natura_iva, esigibilita: q.esigibilita || '', imponibile: q.imponibile, imposta: q.imposta })) });
      w.close(); await ricarica(f ? 'Fattura corretta' : 'Fattura registrata');
    } catch (y) { ko(y.message); } finally { b.disabled = false; }
  });
}
Object.assign(azioni, {
  correggi: id => { const f = D.fatture.find(x => x.id === +id); formFattura(f, f.cliente_id); }, aManoFattura: id => formFattura(null, +id),
  tornaOriginale: id => conferma('Tornare al file originale?', 'Le correzioni fatte a mano su questa fattura saranno sostituite dai dati del file XML. Protocollo, data di registrazione e pagamenti non cambiano.', 'Torna all’originale', async () => { await api('POST', `fattura/${id}/originale`); finestra().close(); await ricarica('Ripristinati i dati del file'); })
});
