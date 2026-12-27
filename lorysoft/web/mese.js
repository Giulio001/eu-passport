// ---------- Chiusura guidata del mese e dell'anno ----------
// Ogni controllo: { k, t, ok, n: spiegazione, b: pulsante }. mano: lo conferma chi tiene la contabilità; no: non serve in questo periodo.
const segnoMese = (c, a, k) => daSegnare(c.id, a, 'ch-' + k);
// Riassunto delle registrazioni del periodo: se cambia dopo la chiusura, il mese viene segnalato.
function improntaMese(c, a, m) {
  const p = `${a}-${m}`, f = di('fatture', c.id).filter(x => x.registrata.startsWith(p)), s = di('sanitarie', c.id).filter(x => x.incassata.startsWith(p) || x.data.startsWith(p)), mo = di('movimenti', c.id).filter(x => x.data.startsWith(p));
  return [f.length, C.somma(f, x => x.annullata ? 0 : x.totale), C.somma(f, x => x.iva), s.length, C.somma(s, x => x.esente + x.imponibile + x.iva + x.bollo), s.filter(x => x.incassata.startsWith(p)).length, mo.length, C.somma(mo, x => x.verso === 'entrata' ? x.importo : 0), C.somma(mo, x => x.verso === 'uscita' ? x.importo : 0), C.somma(mo, x => x.iva), ...pagheDi(c).filter(r => r.k === p).map(r => C.somma(S.VOCI, k => r[k] || 0) + (r.netto || 0))].join('|');
}
function statoMese(c, a, m) {
  const v = segnoMese(c, a, m), p = `${a}-${m}`; if (v) { const [d, i] = v.split(/;(.*)/s); return { k: i === improntaMese(c, a, m) ? 'chiuso' : 'cambiato', d }; }
  return { k: p > oggi().slice(0, 7) ? 'futuro' : p === oggi().slice(0, 7) ? 'corso' : 'aperto' };
}
const conta = (n, uno, piu) => n === 1 ? uno : `${n} ${piu}`;
function vociMese(c, a, m) {
  const p = `${a}-${m}`, nel = d => (d || '').startsWith(p), fa = di('fatture', c.id), reg = fa.filter(f => nel(f.registrata) && !f.annullata), mo = di('movimenti', c.id).filter(x => nel(x.data)), v = [], im = +m, g = giornaleDi(c);
  const add = (k, t, ok, n, b = '', x = {}) => v.push({ k, t, ok: x.mano ? !!segnoMese(c, a, `${m}-${k}`) : !!ok, n, b, ...x }), vai = (s, t = 'Apri') => bt('scheda', t, s, 'piccolo');
  const ric = reg.filter(f => f.verso === 'ricevuta').length, em = reg.length - ric, ass = reg.filter(daAssociare).length, senza = fa.filter(f => nel(f.registrata) && !f.protocollo);
  add('fatture', 'Ho importato tutte le fatture del mese', 0, `Registrate: ${ric} ricevute e ${em} emesse. Confronta con l’elenco sul sito dell’Agenzia delle Entrate.`, bt('importaXML', 'Importa', '', 'piccolo'), { mano: 1 });
  add('righe', 'Ogni riga ha il suo costo', !ass, ass ? `${conta(ass, 'Una fattura ha', 'fatture hanno')} righe da associare` : 'Tutte le fatture sono associate', ass ? bt('associaTutte', 'Associa ora', c.id, 'piccolo') : '');
  add('protocolli', 'Tutte le fatture hanno il protocollo', !senza.length, senza.length ? `${conta(senza.length, 'Una fattura è', 'fatture sono')} senza numero` : 'Numeri assegnati', senza.length ? bt('protocolli', 'Assegna', `${c.id}|${senza[0].verso}|${a}`, 'piccolo') : '');
  if (c.dentista) { const s = di('sanitarie', c.id).filter(x => nel(x.data)), da = s.filter(x => !x.incassata).length; add('pazienti', 'Ho inserito tutte le fatture ai pazienti', 0, `Inserite: ${s.length}${da ? `, ${da} ancora da incassare` : ''}.`, vai('pazienti'), { mano: 1 }); }
  for (const b of contiDi(c).filter(b => b.tipo === 'banca')) { const n = new Set(mo.filter(x => P.liquidita(x) === b.k || x.conto === b.k).map(x => x.fattura_id ? `${x.fattura_id}|${x.data}` : x.id)).size; add('banca' + b.id, `Ho controllato l’estratto conto: ${b.n}`, 0, `${conta(n, 'Un movimento registrato', 'movimenti registrati')} nel mese.`, vai('prima'), { mano: 1 }); }
  if (contiDi(c).some(b => b.tipo === 'pos')) { const n = contiDi(c).filter(b => b.tipo === 'pos').map(b => { let t = 0; for (const x of g) if (x.data.slice(0, 7) <= p) for (const [k, i] of x.righe) if (k === b.k) t += i; return `${b.n}: ${euro(t)}`; }); add('pos', 'Ho registrato gli accrediti del POS', 0, `Ancora da accreditare a fine mese: ${n.join(', ')}.`, bt('accreditoPOS', 'Accredito POS', c.id, 'piccolo'), { mano: 1 }); }
  const val = mo.filter(x => x.verso === 'uscita' && /valutare|Indica come|da indicare/.test(F.deducibilita(x, ctx(c)).avviso || '')).length, sosp = g.filter(x => x.sospeso && nel(x.data)).length, neg = P.cassaNegativa(g, p);
  add('costi', 'I costi hanno tutte le informazioni', !val, val ? `${conta(val, 'Un costo è', 'costi sono')} senza metodo di pagamento o percentuale` : 'Nessun costo da completare', val ? vai('prima', 'Completa') : '');
  if (ricorrenti(c).length) { const n = daConfermare(c).filter(x => x.d.startsWith(p)).length; add('ricorrenti', 'Le spese ricorrenti sono confermate', !n, n ? `${conta(n, 'Una spesa', 'spese')} da confermare` : 'Nessuna spesa in attesa', n ? vai('prima') : ''); }
  add('sospesi', 'Nessun movimento da attribuire', !sosp, sosp ? `${conta(sosp, 'Un movimento è', 'movimenti sono')} senza conto preciso` : 'Tutti i movimenti hanno un conto', sosp ? bt('sospesi', 'Attribuisci', c.id, 'piccolo') : '');
  add('cassa', 'La cassa non va sotto zero', !neg, neg ? `Il ${dt(neg.data)} è a ${euro(neg.saldo)}: manca un incasso, un prelievo o il saldo iniziale` : 'Contanti in ordine', neg ? bt('mastro', 'Vedi cassa', 'p.cassa', 'piccolo') : '');
  const pg = pagheDi(c).find(r => r.k === p), fp = f24Paghe(c).filter(f => f.entro === C.versamento(p));
  if (pg) { const nd = C.somma(abbinaPaghe(c).debiti.filter(d => d.k === p && d.t === 'netto'), d => d.resta); add('paghe', 'Gli stipendi del mese sono registrati', 1, `Costo ${euro(S.calcola(pg).costo)}`); add('netti', 'Gli stipendi del mese sono pagati', !nd, nd ? `Restano ${euro(nd)}` : 'Tutto pagato', nd ? vai('paghe') : '', { attesa: pg.dopo && nd }); }
  if (fp.length || pg) add('f24paghe', 'L’F24 degli stipendi è versato', !fp.length, fp.length ? `${euro(C.somma(fp, f => f.saldo))} entro il ${dt(fp[0].entro)}` : 'Versato', fp.length ? vai('paghe') : '', { attesa: C.versamento(p) >= oggi() });
  if (!pg && c.sostituto) { const n = mo.filter(x => x.categoria === 'personale').length; add('paghe', 'Ho registrato stipendi e contributi', 0, `${conta(n, 'Un movimento', 'movimenti')} del personale nel mese. Inserisci i totali in Stipendi.`, vai('paghe'), { mano: 1 }); }
  const rit = C.somma(C.ritenute(a, fa, di('movimenti', c.id)).filter(r => r.periodo === p), r => r.ritenuta), entro = C.versamento(p), rv = segnato(c, a, 'ritenute-' + m);
  if (rit) add('ritenute', 'Le ritenute del mese sono versate', rv, rv ? `${euro(rit)}, versate il ${dt(rv)}` : `${euro(rit)} entro il ${dt(entro)}`, rv ? '' : vai('ritenute'), { attesa: entro >= oggi() });
  if (c.periodo_iva && c.regime !== 'forfettario') {
    const i = c.periodo_iva === 'mensile' ? im - 1 : im % 3 ? -1 : im / 3 - 1, q = i >= 0 && calcolaLiquidazione(c, a).v[i];
    if (q) { const d = segnato(c, a, 'iva-' + i); add('iva', `L’IVA è versata: ${nomePeriodo(c, i)}`, q.saldo <= 0 || d, q.saldo > 0 ? d ? `${euro(q.saldo)}, versata il ${dt(d)}` : `${euro(q.saldo)} entro il ${dt(q.entro)}` : q.saldo ? `A credito: ${euro(-q.saldo)}` : 'Niente da versare', q.saldo > 0 && !d ? vai('registri') : '', { attesa: q.entro >= oggi() }); }
    if (!(im % 3)) add('lipe', `Ho inviato la LIPE del ${im / 3}° trimestre`, 0, im === 12 ? 'Non serve se i dati sono nella dichiarazione IVA inviata entro febbraio.' : 'I dati pronti sono in Registri IVA.', vai('registri'), { mano: 1 });
  }
  return v;
}
const segnato = (c, a, k) => daSegnare(c.id, a, k) || '';
function vociAnno(c, a) {
  const v = [], add = (k, t, ok, n, b = '', x = {}) => v.push({ k, t, ok: x.mano ? !!segnoMese(c, a, `anno-${k}`) : !!ok, n, b, ...x }), vai = (s, t = 'Apri') => bt('scheda', t, s, 'piccolo'), fa = di('fatture', c.id), mo = di('movimenti', c.id).filter(x => x.data.startsWith(a));
  const mesi = MESI.map((_, i) => statoMese(c, a, due(i + 1)).k), ch = mesi.filter(x => x === 'chiuso').length, cam = mesi.filter(x => x === 'cambiato').length; add('mesi', 'Tutti i mesi sono chiusi', ch === 12, `${ch} su 12${cam ? `, ${cam} cambiat${cam === 1 ? 'o' : 'i'} dopo la chiusura` : ''}`);
  const cn = controlli(c, a).length; add('controlli', 'I controlli automatici sono a posto', !cn, cn ? conta(cn, 'Una segnalazione', 'segnalazioni') : 'Nessuna segnalazione', cn ? vai('riepilogo') : '');
  const ap = fa.filter(f => !f.annullata && f.registrata <= `${a}-12-31` && residuo(f)).length; add('aperte', 'Ho controllato le fatture ancora aperte', 0, ap ? `${conta(ap, 'Una fattura', 'fatture')} da saldare o incassare` : 'Nessuna fattura aperta', vai('partite'), { mano: 1 });
  const bs = mo.filter(x => x.categoria === 'beni').length || fa.filter(f => f.verso === 'ricevuta' && !f.annullata && f.registrata.startsWith(a) && associate(f).some(x => x.natura === 'beni')).length, bn = di('cespiti', c.id).filter(x => x.data.startsWith(a)).length;
  add('beni', 'I beni acquistati sono tra i beni strumentali', !bs || bn, bs && !bn ? 'Ci sono acquisti di beni ma nessun bene inserito nell’anno' : `Beni inseriti nell’anno: ${bn}`, bs && !bn ? vai('beni') : '');
  if (c.dentista) { const da = di('sanitarie', c.id).filter(x => x.incassata.startsWith(a) && !x.inviata_sts && !x.opposizione).length; add('sts', 'Le spese sono inviate alla Tessera Sanitaria', !da, da ? `${conta(da, 'Una fattura', 'fatture')} da inviare` : 'Niente da inviare', da ? vai('riepilogo') : ''); }
  const mr = [...new Set(C.ritenute(a, fa, di('movimenti', c.id)).map(x => x.periodo))]; if (mr.length) { const no = mr.filter(m => !segnato(c, a, 'ritenute-' + m.slice(5))).length; add('ritenute', 'Tutte le ritenute sono versate', !no, no ? `${conta(no, 'Un mese', 'mesi')} da versare` : 'Pronte per la Certificazione Unica', no ? vai('ritenute') : ''); }
  if (c.periodo_iva && c.regime !== 'forfettario') { const no = calcolaLiquidazione(c, a).v.filter(p => p.saldo > 0 && !segnato(c, a, 'iva-' + p.i)).length; add('iva', 'Tutta l’IVA è versata', !no, no ? `${conta(no, 'Un periodo', 'periodi')} da versare` : 'Versamenti segnati', no ? vai('registri') : ''); }
  add('imposte', 'La stima delle imposte è confermata', !!segnato(c, a, 'stima'), segnato(c, a, 'stima') ? 'Dati inseriti' : 'Conferma cassa, addizionali e acconti versati', vai('imposte'));
  if (c.tipo === 'societa_capitali' || c.regime === 'ordinaria') {
    const b = P.bilancio(giornaleDi(c), a, pianoMio()), ctr = controlliBilancio(c, a).length, cs = chiusi(c).includes(a);
    add('assestamenti', 'Ho inserito rimanenze, ratei, risconti e TFR', 0, 'I modelli sono pronti in Partita doppia.', vai('doppia'), { mano: 1 }); add('bilancio', 'Il bilancio quadra e non ha segnalazioni', b.attivo === b.passivo && !ctr, ctr ? conta(ctr, 'Una segnalazione', 'segnalazioni') : 'Attivo e passivo sono uguali', ctr ? vai('bilancio') : '');
    add('esercizio', 'L’esercizio è chiuso', cs, cs ? 'Bilancio conservato' : 'Si chiude dalla scheda Bilancio, quando è tutto pronto', cs ? '' : vai('bilancio'));
  }
  add('stampe', 'Ho esportato o stampato i registri', 0, 'Conserva una copia di registri e contabilità.', bt('esporta', 'Esporta', c.id, 'piccolo'), { mano: 1 });
  const u = ultimaCopia(), gg = u ? Tasse.giorniTra(u, oggi()) : null; add('copia', 'La copia di sicurezza è recente', gg !== null && gg < 15, gg === null ? 'Mai fatta' : gg ? `Fatta ${gg === 1 ? 'ieri' : gg + ' giorni fa'}` : 'Fatta oggi', '<a class="bottone piccolo" href="/api/backup">Scarica copia</a>');
  return v;
}
const due = n => String(n).padStart(2, '0'), NOMI_STATO = { chiuso: 'Chiuso', cambiato: 'Cambiato', aperto: 'Aperto', corso: 'In corso', futuro: 'Futuro' };
conti.chiusura = function (c, a) {
  const ora = oggi().slice(0, 7), stati = MESI.map((_, i) => statoMese(c, a, due(i + 1)));
  // Si apre sul primo mese da chiudere che ha registrazioni, altrimenti sull'ultimo finito.
  const vuoto = m => /^[0|]+$/.test(improntaMese(c, a, m)), primo = stati.findIndex((s, i) => s.k === 'cambiato' || s.k === 'aperto' && !vuoto(due(i + 1))), pred = primo >= 0 ? due(primo + 1) : a < ora.slice(0, 4) ? 'anno' : due(Math.max(1, +ora.slice(5) - 1));
  const m = vista.cm && (vista.cm === 'anno' || +vista.cm >= 1 && +vista.cm <= 12) ? vista.cm : pred, anno = m === 'anno', v = anno ? vociAnno(c, a) : vociMese(c, a, m), ok = v.filter(x => x.ok).length, st = anno ? null : stati[+m - 1], nome = anno ? `Anno ${a}` : `${MESI[+m - 1].replace(/^./, x => x.toUpperCase())} ${a}`;
  const riga = x => `<li class="${x.ok ? 'fatto' : ''}">${x.mano ? `<label class="spunta"><input type="checkbox" data-mese="${c.id}|${a}|${m}|${x.k}" ${x.ok ? 'checked' : ''}><span>${esc(x.t)}<small>${esc(x.n)}</small></span></label>` : `<span><span class="tag ${x.ok ? 'v' : x.attesa ? '' : 'a'}">${x.ok ? 'A posto' : x.attesa ? 'In attesa' : 'Da fare'}</span> ${esc(x.t)}<small>${esc(x.n)}</small></span>`}${x.b || ''}</li>`;
  const futuro = st?.k === 'futuro', az = anno ? '' : futuro ? '' : st.k === 'chiuso' ? bt('riapriMese', 'Riapri il mese', `${c.id}|${a}|${m}`) : bt('chiudiMese', st.k === 'cambiato' ? 'Chiudi di nuovo' : 'Chiudi il mese', `${c.id}|${a}|${m}`, ok === v.length ? 'primo' : '');
  return `<div class="mesi" role="group" aria-label="Scegli il periodo">${stati.map((s, i) => `<button data-az="mese" data-id="${due(i + 1)}" class="${s.k}" aria-pressed="${m === due(i + 1)}"><b>${MESI[i].slice(0, 3)}</b><small>${NOMI_STATO[s.k]}</small></button>`).join('')}<button data-az="mese" data-id="anno" aria-pressed="${anno}"><b>Anno</b><small>Fine anno</small></button></div>`
    + blocco(nome, `<p class="solo-stampa">${esc(c.nome)}</p>${st?.k === 'cambiato' ? `<p class="avviso">Il mese era stato chiuso il ${dt(st.d)}, ma dopo sono cambiate delle registrazioni. Ricontrolla e chiudi di nuovo.</p>` : ''}${st?.k === 'chiuso' ? `<p><span class="tag v">Chiuso il ${dt(st.d)}</span></p>` : ''}${futuro ? '<p class="tenue">Questo mese non è ancora iniziato.</p>' : `<p><b>${ok} di ${v.length}</b> controlli a posto.</p><progress max="${v.length}" value="${ok}" aria-label="Controlli a posto">${ok} di ${v.length}</progress><ul class="lista controlli">${v.map(riga).join('')}</ul>`}${st?.k === 'corso' ? '<p class="tenue">Il mese non è finito: puoi già controllare, ma chiudilo quando hai registrato tutto.</p>' : ''}`, (futuro ? '' : '<button data-az="stampa">Stampa</button>') + az);
};
const salvaMese = (c, a, m) => api('POST', 'parametro', { cliente_id: c.id, anno: a, chiave: 'ch-' + m, valore: `${oggi()};${improntaMese(c, a, m)}` });
Object.assign(azioni, {
  mese: m => { vista.cm = m; disegna(); },
  chiudiMese: async k => {
    const [id, a, m] = k.split('|'), c = cl(+id), n = vociMese(c, a, m).filter(x => !x.ok).length, fai = async () => { await salvaMese(c, a, m); vista.cm = m; await ricarica(`Chiuso ${MESI[+m - 1]} ${a}`); };
    n ? conferma(`Chiudere ${MESI[+m - 1]} ${a}?`, `${n === 1 ? 'Un controllo non è' : n + ' controlli non sono'} ancora a posto. Puoi chiudere lo stesso e tornarci dopo.`, 'Chiudi lo stesso', fai) : await fai();
  },
  riapriMese: async k => { const [id, a, m] = k.split('|'); await api('POST', 'parametro', { cliente_id: +id, anno: a, chiave: 'ch-' + m, valore: '' }); vista.cm = m; await ricarica('Mese riaperto'); }
});
document.addEventListener('change', async e => {
  const k = e.target.dataset?.mese; if (!k) return; const [id, a, m, v] = k.split('|');
  try { await api('POST', 'parametro', { cliente_id: +id, anno: a, chiave: `ch-${m}-${v}`, valore: e.target.checked ? oggi() : '' }); vista.cm = m; await carica(); disegna(); $(`[data-mese="${k}"]`)?.focus(); } catch (x) { e.target.checked = !e.target.checked; messaggio(x.message, 1); }
});
