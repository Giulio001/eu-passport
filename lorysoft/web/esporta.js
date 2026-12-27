'use strict';
// Esportazioni in Excel. Ogni foglio è una tabella: la prima riga contiene i titoli.
const E = n => ({ e: n || 0 }), G = d => d ? { d } : '', si = v => v ? 'Sì' : '';
async function scaricaExcel(nome, fogli) {
  const r = await fetch('/api/excel', { method: 'POST', headers: { 'X-Gestionale': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(fogli.map(([n, righe]) => ({ nome: n, righe }))) }).catch(() => { throw Error('Il programma è chiuso. Riaprilo con un doppio clic.'); });
  if (!r.ok) throw Error((await r.json().catch(() => ({}))).errore || 'Esportazione non riuscita');
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\\/:*?"<>|]/g, '-') + '.xlsx'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  messaggio('File Excel pronto nella cartella Download');
}
const TIPODOC = { TD01: 'Fattura', TD02: 'Acconto su fattura', TD03: 'Acconto su parcella', TD04: 'Nota di credito', TD05: 'Nota di debito', TD06: 'Parcella', TD07: 'Fattura semplificata', TD08: 'Nota di credito semplificata', TD09: 'Nota di debito semplificata', TD16: 'Integrazione reverse charge interno', TD17: 'Integrazione servizi dall’estero', TD18: 'Integrazione beni intra UE', TD19: 'Integrazione beni art. 17', TD20: 'Autofattura per regolarizzazione', TD24: 'Fattura differita', TD25: 'Fattura differita', TD26: 'Cessione beni ammortizzabili', TD27: 'Autoconsumo', TD28: 'Acquisti da San Marino' };
const fattureDi = (c, a) => di('fatture', c.id).filter(f => f.registrata.startsWith(a)).sort((x, y) => x.verso.localeCompare(y.verso) || ordProt(x) - ordProt(y));
const codiceConto = k => conti_()[k] || '', nomeNatura = k => k ? F.NATURE[k]?.n || k : '';

// Una voce per aliquota, usata sia dal registro a video sia da quello in Excel.
function vociRegistro(c, reg, nel) {
  const v = di('fatture', c.id).filter(f => (f.verso === reg || (reg === 'emessa' && f.verso === 'ricevuta' && C.INTEGRAZIONE.test(f.tipo))) && nel(f.registrata)).sort((x, y) => x.verso === y.verso ? x.registrata.slice(0, 4).localeCompare(y.registrata.slice(0, 4)) || ordProt(x) - ordProt(y) : x.verso === 'emessa' ? -1 : 1);
  const paz = reg === 'emessa' ? di('sanitarie', c.id).filter(s => nel(s.data)).sort(perData) : [];
  const vuota = [{ aliquota: 0, natura_iva: '', imponibile: 0, imposta: 0 }];
  return [...v.map(f => ({ prot: f.verso === reg ? String(f.protocollo ?? '—') : 'Int. ' + (f.protocollo ?? '—'), registrata: f.registrata, numero: f.numero, data: f.data, nome: f.controparte, codice: f.controparte_codice, annullata: f.annullata, aliquote: f.annullata ? vuota : X.aliquote.get(f.id) || vuota })),
    ...paz.map(s => ({ prot: s.numero, registrata: s.data, numero: s.numero, data: s.data, nome: s.paziente || 'Paziente', codice: '', annullata: 0, aliquote: [s.esente && { aliquota: 0, natura_iva: 'N4', imponibile: s.esente, imposta: 0 }, s.imponibile && { aliquota: Math.round(s.iva / s.imponibile * 100), natura_iva: '', imponibile: s.imponibile, imposta: s.iva }].filter(Boolean) }))];
}
const fogli = {
  fatture: (c, a) => [['Registro', 'Protocollo', 'Registrata il', 'Tipo', 'Numero', 'Data', 'Fornitore o cliente', 'P. IVA o C.F.', 'Imponibile', 'IVA', 'Totale', 'Ritenuta', 'Scadenza', 'Da saldare', 'Annullata', 'A mano'],
    ...fattureDi(c, a).map(f => [REGISTRO[f.verso], f.protocollo ?? '', G(f.registrata), TIPODOC[f.tipo] || f.tipo, f.numero, G(f.data), f.controparte, f.controparte_codice, E(f.imponibile), E(f.iva), E(f.totale), E(f.ritenuta), G(f.scadenza), E(f.annullata ? 0 : residuo(f)), si(f.annullata), G(f.corretta)])],
  righe: (c, a) => [['Protocollo', 'Registrata il', 'Fornitore', 'P. IVA o C.F.', 'Fattura', 'Descrizione', 'Imponibile', 'Aliquota %', 'Natura IVA', 'Codice conto', 'Natura del costo', 'Codice IVA', 'IVA detraibile %', 'Confermata'],
    ...fattureDi(c, a).filter(f => f.verso === 'ricevuta' && !f.annullata).flatMap(f => associate(f).map(x => [f.protocollo ?? '', G(f.registrata), f.controparte, f.controparte_codice, f.numero, x.r.descrizione, E(x.r.importo), x.r.aliquota, x.r.natura_iva, codiceConto(x.natura), nomeNatura(x.natura), F.IVA[x.codice].n, F.IVA[x.codice].d, x.fonte ? 'Sì' : 'No']))],
  registro: (c, a, reg) => [['Protocollo', 'Registrata il', 'Numero', 'Data', reg === 'emessa' ? 'Cliente' : 'Fornitore', 'P. IVA o C.F.', 'Aliquota %', 'Natura IVA', 'Esigibilità', 'Imponibile', 'Imposta', 'Annullata'],
    ...vociRegistro(c, reg, d => d.startsWith(a)).flatMap(v => v.aliquote.map(q => [/^\d+$/.test(v.prot) ? +v.prot : v.prot, G(v.registrata), v.numero, G(v.data), v.nome, v.codice, q.aliquota, q.natura_iva, { I: 'Immediata', D: 'Differita', S: 'Scissione pagamenti' }[q.esigibilita] || '', E(q.imponibile), E(q.imposta), si(v.annullata)]))],
  liquidazioni: (c, a) => [['Periodo', 'IVA vendite', 'IVA detraibile', 'Credito precedente', 'Acconto', 'Interessi', 'Da versare', 'A credito', 'Entro il', 'Versata il'],
    ...calcolaLiquidazione(c, a).v.map(p => [nomePeriodo(c, p.i), E(p.debito), E(p.credito), E(p.riporto), E(p.acconto), E(p.interessi), E(Math.max(p.saldo, 0)), E(Math.max(-p.saldo, 0)), p.saldo > 0 ? G(p.entro) : '', G(daSegnare(c.id, a, 'iva-' + p.i))])],
  prima: (c, a) => [['Data', 'Descrizione', 'Codice conto', 'Categoria', 'Metodo', 'Conto', 'Entrata', 'Uscita', 'Di cui IVA', 'Deducibile %', 'Da controllare'],
    ...di('movimenti', c.id).filter(m => m.data.startsWith(a)).sort(perData).map(m => { const d = m.verso === 'uscita' ? F.deducibilita(m, ctx(c)) : null; return [G(m.data), m.descrizione, codiceConto(m.categoria), giroconto(m) || nomeNatura(m.categoria), m.metodo, nomeConto(P.liquidita(m)), m.verso === 'entrata' ? E(m.importo) : '', d ? E(m.importo) : '', E(m.iva), d && !d.fuori ? d.pct : '', d?.avviso || '']; })],
  ritenute: (c, a) => [['Mese di pagamento', 'Fornitore', 'P. IVA o C.F.', 'Fattura', 'Data fattura', 'Totale pagato', 'Ritenuta', 'Da versare entro il', 'Versata il'],
    ...C.ritenute(a, di('fatture', c.id), di('movimenti', c.id)).map(x => [`${MESI[+x.periodo.slice(5) - 1]} ${a}`, x.fattura.controparte, x.fattura.controparte_codice, x.fattura.numero, G(x.fattura.data), E(x.pagato), E(x.ritenuta), G(C.versamento(x.periodo)), G(parametro(c.id, a, 'ritenute-' + x.periodo.slice(5)))])],
  pazienti: (c, a) => [['Numero', 'Data', 'Paziente', 'Esente', 'Imponibile', 'IVA', 'Bollo', 'Incassata il', 'Metodo', 'Opposizione', 'Inviata a Tessera Sanitaria'],
    ...di('sanitarie', c.id).filter(s => s.data.startsWith(a) || s.incassata.startsWith(a)).sort(perData).map(s => [s.numero, G(s.data), s.paziente, E(s.esente), E(s.imponibile), E(s.iva), E(s.bollo), G(s.incassata), s.metodo, si(s.opposizione), G(s.inviata_sts)])],
  beni: (c, a) => [['Bene', 'Acquisto', 'Costo', 'Aliquota %', `Quota ${a}`, 'Quota deducibile', 'Residuo', 'Dismesso il'],
    ...di('cespiti', c.id).filter(b => b.data.slice(0, 4) <= a).sort(perData).map(b => { const q = C.quota(b, +a); return [b.descrizione, G(b.data), E(b.costo), b.aliquota, E(q.quota), E(C.quotaDeducibile(b, +a, ctx(c))), E(q.residuo), G(b.dismesso)]; })],
  riepilogo(c, a) {
    const r = C.riepilogo(a, di('sanitarie', c.id), di('movimenti', c.id), di('cespiti', c.id), ctx(c));
    return [['Codice conto', 'Voce', 'Speso', 'Deducibile o incassato', 'Da controllare'], ...(c.dentista ? [['', 'Incassi dai pazienti', '', E(r.pazienti), '']] : []), ['', c.dentista ? 'Altre entrate' : 'Entrate', '', E(r.altre), ''],
      ...Object.entries(r.voci).map(([k, v]) => [codiceConto(k), nomeNatura(k), E(v.speso), E(-v.deducibile), [...v.avvisi, ...(v.nota ? [v.nota] : [])].join('; ')]), ['', 'Ammortamenti', '', E(-r.ammortamenti), ''], ['', 'Risultato stimato', '', E(r.risultato), ''],
      ...Object.entries(r.escluse).map(([k, v]) => [codiceConto(k), nomeNatura(k) + ' (fuori dal risultato)', E(v.uscite), E(v.entrate), ''])];
  },
  clienti: () => [['Tipo', 'Nome', 'Codice fiscale', 'Partita IVA', 'Email', 'Telefono', 'Indirizzo', 'Dichiarazione', 'Regime', 'Liquidazione IVA', 'Archiviato'],
    ...D.clienti.map(c => [TIPI.find(t => t[0] === c.tipo)?.[1] || c.tipo, c.nome, c.cf, c.piva, c.email, c.telefono, c.indirizzo, c.dichiarazione, c.regime, c.periodo_iva, si(c.archiviato)])],
  scadenze: a => [['Data', 'Cliente', 'Scadenza', 'Importo', 'Fatta', 'Note'], ...D.scadenze.filter(s => s.data.startsWith(a)).sort(perData).map(s => [G(s.data), cl(s.cliente_id).nome, s.titolo, s.importo == null ? '' : E(s.importo), si(s.fatta), s.note])],
  compensi: () => [['Data', 'Cliente', 'Descrizione', 'Onorario', 'Cassa', 'IVA', 'Bollo', 'Ritenuta', 'Da ricevere', 'Incassato il'], ...[...D.compensi].sort(perData).map(c => [G(c.data), cl(c.cliente_id).nome, c.descrizione, E(c.onorario), E(c.cassa), E(c.iva), E(c.bollo), E(c.ritenuta), E(C.netto(c)), G(c.incassato)])]
};
const parametro = (id, a, k) => D.parametri.find(p => p.cliente_id === id && p.anno === a && p.chiave === k)?.valore || '';
const nomePeriodo = (c, i) => c.periodo_iva === 'mensile' ? MESI[i] : `${i + 1}° trimestre`;
// Fogli della contabilità di un cliente, nell'ordine in cui servono. Quelli vuoti sono esclusi.
function fogliContabilita(c, a) {
  return [['Riepilogo', fogli.riepilogo(c, a)], ['Fatture', fogli.fatture(c, a)], ['Righe e conti', fogli.righe(c, a)], ['Registro IVA acquisti', fogli.registro(c, a, 'ricevuta')], ['Registro IVA vendite', fogli.registro(c, a, 'emessa')],
    ['Corrispettivi', [['Data', 'Descrizione', 'Imponibile', 'Imposta', 'Totale'], ...corrispettivi(c, a).map(m => [G(m.data), m.descrizione, E(m.importo - m.iva), E(m.iva), E(m.importo)])]],
    ...(c.periodo_iva && c.regime !== 'forfettario' ? [['Liquidazioni IVA', fogli.liquidazioni(c, a)], ['Prospetto LIPE', fogli.lipe(c, a)]] : []), ...(c.periodo_iva && c.regime !== 'forfettario' ? [['Dichiarazione IVA', fogli.quadroiva(c, a)]] : []), ['Dichiarazione redditi', fogli.quadrored(c, a)], ['Prima nota', fogli.prima(c, a)], ['Saldi fornitori e clienti', fogli.partite(c)], ['Ritenute', fogli.ritenute(c, a)], ['Stipendi', fogli.paghe(c, a)], ['Stima imposte', fogli.imposte(c, a)], ['Fatture pazienti', fogli.pazienti(c, a)], ['Beni strumentali', fogli.beni(c, a)], ['Libro giornale', fogli.giornale(c, a)], ['Situazione contabile', fogli.verifica(c, a)], ['Bilancio', fogli.bilancio(c, a)]].filter(f => f[1].length > 1);
}
function chiediEsporta(id) {
  const c = cl(+id), a = String(vista.anno), v = fogliContabilita(c, a), x = fattureDi(c, a).filter(f => !f.annullata).length;
  const f = apriFinestra(`<div class="dentro">${titoloInfo(`Esporta la contabilità ${a}`, 'esporta')}<p><b>${esc(c.nome)}</b>. Scegli i fogli da mettere nel file Excel.</p><div>${v.map(([n, r], i) => `<label class="spunta" style="display:flex;padding:5px 0"><input type="checkbox" checked data-f="${i}"> ${esc(n)}&nbsp;<small>(${r.length - 1} ${r.length === 2 ? 'riga' : 'righe'})</small></label>`).join('')}</div>
    ${x ? `<p style="margin-top:14px"><a href="/api/originali/${c.id}?anno=${a}" download>Scarica le fatture XML originali del ${a}</a> in un unico ZIP, divise per registro e in ordine di protocollo.</p>` : ''}<div class="errore" role="alert" hidden></div><div class="piede"><button data-chiudi>Chiudi</button><button class="primo" id="exsi">Scarica Excel</button></div></div>`);
  const b = $('#exsi', f), scelti = () => v.filter((_, i) => $(`[data-f="${i}"]`, f).checked);
  f.querySelectorAll('[data-f]').forEach(e => e.onchange = () => { b.disabled = !scelti().length; });
  b.onclick = async () => { b.disabled = true; try { await scaricaExcel(`Contabilità ${c.nome} ${a}`, scelti()); f.close(); } catch (e) { const m = $('.errore', f); m.textContent = e.message; m.hidden = false; b.disabled = false; } };
}
// Fattura leggibile, con allegati e file originale.
async function vediFattura(id) {
  const f = D.fatture.find(x => x.id === +id), righe = X.righe.get(f.id) || [], al = X.aliquote.get(f.id) || [], v = f.verso === 'ricevuta' ? associate(f) : [];
  const det = await api('GET', 'dettagli/' + f.id), all = det?.allegati; // null se importata prima che i file fossero conservati
  const g = det?.corpi.find(x => x.numero.trim() === f.numero && x.data.trim().slice(0, 10) === f.data) || null, im = s => euro(Math.round(+String(s || 0).replace(',', '.') * 100)), nn = s => String(+String(s).replace(',', '.')).replace('.', ',');
  const lista = (n, v) => (v || []).length ? [[n, v.join('<br>')]] : [], quando = x => `${esc(x.numero)}${x.data ? ` del ${dt(x.data.slice(0, 10))}` : ''}`;
  const altri = g ? [...lista('Causale', g.causali?.map(esc)), ...lista('Cassa previdenziale', g.casse?.map(x => `${im(x.importo)}${x.aliquota ? ` (${nn(x.aliquota)}%)` : ''}`)), ...lista('Bollo', g.bollo ? [im(g.bollo)] : []), ...lista('Arrotondamento', +g.arrotondamento ? [im(g.arrotondamento)] : []),
    ...lista('Sconto o maggiorazione', g.sconti?.map(x => `${x.tipo === 'MG' ? 'Maggiorazione' : 'Sconto'} ${x.importo ? im(x.importo) : nn(x.percentuale) + '%'}`)), ...lista('Ritenute e contributi', g.ritenute?.map(x => `${esc(x.tipo)}: ${im(x.importo)}${x.aliquota ? ` (${nn(x.aliquota)}%)` : ''}${x.causale ? `, causale ${esc(x.causale)}` : ''}`)),
    ...lista('Documenti di trasporto', g.ddt?.map(quando)), ...lista('Ordini', g.ordini?.map(x => quando(x) + (x.cig ? `, CIG ${esc(x.cig)}` : ''))), ...lista('Fatture collegate', g.collegate?.map(quando)), ...lista('Sede del fornitore', f.verso === 'ricevuta' && det.sede ? [esc(det.sede)] : [])] : [];
  // Le righe a zero non entrano nei conti, quindi le quantità si abbinano solo alle altre.
  const qta = (g?.righe || []).filter(x => Math.round(+x.totale.replace(',', '.') * 100)), quant = i => { const x = qta.length === righe.length ? qta[i] : null; return x?.quantita ? `<br><small>${nn(x.quantita)} ${esc(x.unita)} × ${im(x.prezzo)}${x.inizio ? `, periodo ${dt(x.inizio.slice(0, 10))}–${dt(x.fine.slice(0, 10))}` : ''}</small>` : ''; };
  const iva = q => q.aliquota ? pct(q.aliquota) : esc(q.natura_iva || '0%');
  const w = apriFinestra(`<div class="dentro"><h2>${esc(TIPODOC[f.tipo] || f.tipo)} ${esc(f.numero)} del ${dt(f.data)}</h2><p>${f.verso === 'emessa' ? 'Emessa a' : 'Ricevuta da'} <b>${esc(f.controparte)}</b>, ${esc(f.controparte_codice)}. ${REGISTRO[f.verso]}, protocollo ${prot(f)}, registrata il ${dt(f.registrata)}.${f.corretta ? ` <b>${all ? 'Corretta' : 'Inserita o corretta'} a mano il ${dt(f.corretta)}.</b>` : ''}</p>
    ${tabella(['Descrizione', 'IVA', ...(v.length ? ['Natura del costo'] : []), '>Importo'], righe.map((r, i) => `<tr><td>${esc(r.descrizione)}${quant(i)}</td><td>${iva(r)}</td>${v.length ? `<td>${esc(v[i].natura ? nomeVoce(v[i].natura) : 'Da indicare')}${v[i].fonte ? '' : '<br><small>Da confermare</small>'}</td>` : ''}<td class="num">${euro(r.importo)}</td></tr>`), 'Nessuna riga.')}
    <h3>Totali</h3>${tabella(['Aliquota o natura IVA', '>Imponibile', '>Imposta'], al.map(q => `<tr><td>${iva(q)}</td><td class="num">${euro(q.imponibile)}</td><td class="num">${euro(q.imposta)}</td></tr>`), 'Riepilogo IVA non presente.')}
    <dl class="dati"><div><dt>Totale</dt><dd><b>${euro(f.totale)}</b></dd></div>${f.ritenuta ? `<div><dt>Ritenuta d’acconto</dt><dd>${euro(f.ritenuta)}</dd></div><div><dt>Netto da pagare</dt><dd><b>${euro(f.totale - f.ritenuta)}</b></dd></div>` : ''}${f.scadenza ? `<div><dt>Scadenza</dt><dd>${dt(f.scadenza)}</dd></div>` : ''}<div><dt>Ancora da saldare</dt><dd>${euro(residuo(f))}</dd></div></dl>
    ${g?.rate?.length ? `<h3>Pagamento richiesto</h3>${tabella(['Scadenza', 'Modo', 'IBAN', '>Importo'], g.rate.map(x => `<tr><td class="data">${x.scadenza ? dt(x.scadenza.slice(0, 10)) : '—'}</td><td>${esc(MODALITA[x.modalita] || x.modalita)}</td><td>${esc(x.iban)}${x.banca ? `<br><small>${esc(x.banca)}</small>` : ''}</td><td class="num">${im(x.importo)}</td></tr>`))}` : ''}
    ${altri.length ? `<h3>Altri dati</h3><dl class="dati">${altri.map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    ${all?.length ? `<h3>Allegati</h3><ul class="lista">${all.map((x, i) => `<li><a href="/api/allegato/${f.id}/${i}" target="_blank" rel="noopener">${esc(x.nome)}</a></li>`).join('')}</ul>` : ''}
    <div class="piede">${f.annullata ? '' : bt('eliminaFattura', 'Elimina', f.id, 'pericolo')}${all ? `<a class="link" href="/api/originale/${f.id}" download>Scarica file XML</a>` : ''}${all && f.corretta ? bt('tornaOriginale', 'Torna all’originale', f.id) : ''}${f.annullata ? '' : bt('correggi', 'Correggi', f.id)}<button class="primo" data-chiudi>Chiudi</button></div></div>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
}
Object.assign(azioni, {
  esporta: chiediEsporta, vedi: vediFattura,
  xlsClienti: () => scaricaExcel('Clienti', [['Clienti', fogli.clienti()]]), xlsCompensi: () => scaricaExcel('Compensi', [['Compensi', fogli.compensi()]]),
  xlsScadenze: () => scaricaExcel(`Scadenze ${vista.anno}`, [['Scadenze', fogli.scadenze(String(vista.anno))]])
});
