// ---------- Imposte: stima dell'anno e ravvedimento ----------
const TIPO_STIMA = c => c.regime === 'forfettario' && c.tipo !== 'societa_capitali' ? 'forfettario' : c.tipo === 'ditta' ? 'persona' : c.tipo;
const cassaPredef = c => c.tipo !== 'ditta' ? '' : c.dentista ? 'enpam' : c.inps_fissi ? 'com' : professionista(c) ? 'gs' : '';
// Le scelte stabili si riprendono dall'anno prima; gli importi no.
const STABILI = ['cassa', 'regionale', 'comunale', 'meta', 'nodetr', 'coefficiente', 'rid35', 'noirap'];
function sceltaStima(c, a) {
  const mia = daSegnare(c.id, a, 'stima'), x = mia ? JSON.parse(mia) : {}, prec = mia ? null : D.parametri.filter(p => p.cliente_id === c.id && p.chiave === 'stima' && p.anno < a).sort((p, q) => p.anno < q.anno ? 1 : -1)[0], p = prec ? JSON.parse(prec.valore) : {};
  return { salvata: !!mia, base: 'auto', cassa: cassaPredef(c), regionale: 1.23, comunale: .8, meta: true, coefficiente: professionista(c) ? 78 : 0, ...Object.fromEntries(STABILI.filter(k => p[k] !== undefined).map(k => [k, p[k]])), ...x };
}
// Risultato da cui parte la stima: per competenza chi è in contabilità ordinaria, per cassa gli altri.
function risultatoStima(c, a, s) {
  const r = C.riepilogo(a, di('sanitarie', c.id), di('movimenti', c.id), di('cespiti', c.id), ctx(c)), corrente = a === oggi().slice(0, 4), gg = Tasse.giorniTra(`${a}-01-01`, oggi()) + 1, pr = corrente && s.base === 'auto' && gg >= 60, P_ = n => pr ? Tasse.proietta(n, a, oggi()) : n;
  const out = { incassi: P_(r.pazienti + r.altre), incassiOra: r.pazienti + r.altre, riprese: 0, interessi: P_(r.voci.interessi?.speso || 0), competenza: false, proiezione: pr, presto: corrente && s.base === 'auto' && gg < 60 };
  if (c.tipo === 'societa_capitali' || c.regime === 'ordinaria') {
    const g = giornaleDi(c), b = P.bilancio(g, a, pianoMio()), amm = C.somma(g.filter(x => x.tipo === 'ammortamento' && x.data.startsWith(a)), x => C.somma(x.righe.filter(q => q[0] === 'c.ammort'), q => q[1])), beni = di('cespiti', c.id), tutto = C.somma(beni, q => C.quota(q, +a).quota), x = ctx(c);
    out.competenza = true; out.ora = b.risultato + b.imposte; out.reddito = P_(out.ora + amm) - (corrente ? tutto : amm); out.incassi = P_(b.valore); out.incassiOra = b.valore;
    // Parte non deducibile dei costi in bilancio, con le stesse regole usate per cassa.
    for (const [v, el] of Object.entries(b.conti)) if (v.startsWith('E.B')) for (const [k, n] of el) if (F.NATURE[k] && !F.NATURE[k].fuori) { const pc = F.NATURE[k].valuta ? 0 : F.percentuale(k, a, x), t = F.tetto(k, b.valore, a, x), d = F.tondo(n * pc / 100); out.riprese += n - (t ? Math.min(d, t.massimo) : d); if (k === 'interessi') out.interessi = P_(n); }
    out.riprese = P_(out.riprese) + tutto - C.somma(beni, q => C.quotaDeducibile(q, +a, x));
  } else { out.ora = r.risultato; out.reddito = P_(r.risultato + r.ammortamenti) - r.ammortamenti; }
  if (s.base === 'mano') { if (TIPO_STIMA(c) === 'forfettario') out.incassi = s.mano_reddito || 0; else { out.reddito = s.mano_reddito || 0; out.riprese = 0; } }
  const con = r.escluse.contributi; out.versati = con ? Math.max(0, con.uscite - con.entrate) : 0;
  const pag = {}; for (const m of di('movimenti', c.id)) if (m.fattura_id && m.data.startsWith(a)) pag[m.fattura_id] = (pag[m.fattura_id] || 0) + m.importo;
  out.ritenute = C.somma(di('fatture', c.id).filter(f => f.verso === 'emessa' && f.ritenuta && f.totale && pag[f.id]), f => F.tondo(f.ritenuta * pag[f.id] / f.totale)); return out;
}
function calcolaStima(c, a) {
  const s = sceltaStima(c, a), r = risultatoStima(c, a, s), x = Tasse.stima({ ...s, tipo: TIPO_STIMA(c), anno: +a, regole: regole(), reddito: r.reddito, incassi: r.incassi, riprese: r.riprese, interessi: r.interessi, versati: s.versati ?? r.versati, ritenute: s.ritenute ?? r.ritenute, perdite: professionista(c), mano: s.contr_mano || 0 });
  return { s, r, x };
}
// Importi annuali di INPS ed ENPAM non ancora pubblicati per l'anno richiesto.
function daAggiornare(cassa, a) {
  const g = regole(), k = /^enpam/.test(cassa) ? ['enpam_b', 'enpam_coperto', 'enpam_tetto'] : cassa === 'gs' ? ['gs_aliquota', 'inps_massimale'] : cassa === 'art' || cassa === 'com' ? [cassa + '_aliquota', 'inps_minimale', 'inps_soglia', 'inps_massimale'] : [];
  return k.filter(x => F.LIMITI[x].agg < +a && !Object.entries(g).some(([y, r]) => +y > F.LIMITI[x].agg && +y <= +a && r[x] !== undefined)).length > 0;
}
conti.imposte = function (c, a) {
  const { s, r, x } = calcolaStima(c, a), tipo = TIPO_STIMA(c), dopo = +a + 1, riga = q => `<tr class="${q.tot ? 'tot' : ''}"><td>${esc(q.t)}</td><td class="num">${euro(q.i || 0)}</td></tr>`, quota = r.incassi > 0 ? x.dovuto / r.incassi * 100 : 0, note = [];
  if (!s.salvata) note.push('Non hai ancora confermato i dati di questo cliente: controlla cassa di previdenza, addizionali e acconti già versati.');
  if (r.proiezione) note.push(`L’anno non è finito: entrate e costi fino a oggi sono proiettati al 31 dicembre. Finora il risultato è ${euro(tipo === 'forfettario' ? r.incassiOra : r.ora)}.`);
  if (r.presto) note.push('L’anno è appena iniziato: la stima usa solo i dati registrati finora. Per un valore più utile scrivi tu il reddito previsto.');
  if (s.base === 'mano') note.push('Il reddito di partenza è quello scritto da te.');
  if (tipo === 'persona' && !s.cassa || tipo === 'forfettario' && !s.cassa) note.push('Non è indicata la cassa di previdenza: i contributi non sono calcolati.');
  if (tipo === 'forfettario' && !s.coefficiente) note.push('Indica il coefficiente di redditività: senza, l’imposta risulta zero.');
  if (tipo === 'societa_persone') note.push('Le società di persone non pagano l’imposta sul reddito: la pagano i soci, ognuno sulla propria quota.');
  if (tipo !== 'forfettario' && r.riprese) note.push('I costi non deducibili sono trovati dalla natura dei conti: controlla le altre variazioni fiscali.');
  if (daAggiornare(s.cassa, a)) note.push(`Per il ${a} uso ancora gli importi della cassa del 2026: aggiornali in Impostazioni quando vengono pubblicati.`);
  if (+a === 2027 && tipo === 'persona' && !Object.values(regole()).some(g => g.irpef_s2 !== undefined)) note.push('Per il 2027 la manovra può portare il secondo scaglione IRPEF a 55.000 €. Se la legge lo conferma, aggiornalo in Impostazioni.');
  if (x.contributi.fissi) note.push(`Nei contributi ci sono ${euro(x.contributi.fissi)} di quota fissa, che si paga in quattro rate e non è compresa in “Ancora da mettere da parte”.`);
  let h = blocco(`Stima delle imposte ${a}`, `<p class="solo-stampa">${esc(c.nome)}</p><dl class="dati"><div><dt>Ancora da mettere da parte</dt><dd><b>${euro(Math.max(0, x.manca))}</b>${x.manca < 0 ? `<br><small>A credito: ${euro(-x.manca)}</small>` : ''}</dd></div><div><dt>Imposte e contributi dell’anno</dt><dd>${euro(x.dovuto)}</dd></div><div><dt>Già versato o trattenuto</dt><dd>${euro(x.versato)}</dd></div>${quota ? `<div><dt>${r.competenza ? 'Su 100 € di ricavi' : 'Su 100 € incassati'}</dt><dd>${euro(Math.round(quota * 100))}</dd></div>` : ''}</dl>`
    + (note.length ? `<div class="avviso" style="margin-top:14px">${note.map(esc).join('<br>')}</div>` : '')
    + '<h3>Imposte e contributi</h3>' + tabella(['Voce', '>Dovuto', '>Già versato o trattenuto', '>Resta'], [...x.imposte.map(q => `<tr><td>${esc(q.t)}</td><td class="num">${euro(q.dovuta)}</td><td class="num">${euro(q.subite + q.versati)}</td><td class="num"><b>${euro(q.saldo)}</b></td></tr>`), ...(tipo === 'societa_capitali' || tipo === 'societa_persone' ? [] : [`<tr><td>${esc(s.cassa ? Tasse.CASSE[s.cassa].replace(': importo a mano', '') : 'Contributi')}</td><td class="num">${euro(x.contributi.totale)}</td><td class="num">${euro(s.acccontr || 0)}</td><td class="num"><b>${euro(x.saldoContr)}</b></td></tr>`]), `<tr class="tot"><td>Totale</td><td class="num">${euro(x.dovuto)}</td><td class="num">${euro(x.versato)}</td><td class="num">${euro(x.manca)}</td></tr>`])
    + `<details style="margin-top:14px"><summary>Come si arriva al risultato</summary>${tabella(['Voce', '>Importo'], x.righe.map(riga))}</details>`
    + '<p class="tenue">Stima per organizzarsi, da verificare con la dichiarazione. Le aliquote si aggiornano in Impostazioni.</p>', bt('datiStima', 'Dati per la stima', `${c.id}|${a}`, s.salvata ? '' : 'primo') + '<button data-az="stampa">Stampa</button>');
  if (x.scad.length) { const giorni = [...new Set(x.scad.map(q => q.data))];
    h += blocco(`Quando si paga, nel ${dopo}`, tabella(['Entro il', 'Che cosa', '>Importo'], giorni.flatMap(d => { const v = x.scad.filter(q => q.data === d); return [...v.map((q, i) => `<tr><td class="data">${i ? '' : dt(d)}</td><td>${esc(q.t)}</td><td class="num">${euro(q.i)}</td></tr>`), `<tr class="tot"><td></td><td>Totale al ${dt(d)}</td><td class="num">${euro(C.somma(v, q => q.i))}</td></tr>`]; })) + `<p class="tenue">Gli acconti ${dopo} sono calcolati con il metodo storico, sull’imposta ${a}. Se nel ${dopo} prevedi un reddito più basso puoi versare meno. Termini ordinari: eventuali proroghe non sono comprese.</p>`, bt('stimaScad', 'Riporta nelle scadenze', `${c.id}|${a}`)); }
  if (s.storico) { const im = x.imposte[0], st = Tasse.acconti(s.storico, s.meta !== false, tipo === 'societa_capitali' ? 2066 : 5165), pv = Tasse.acconti(Math.max(0, im.dovuta - im.subite), s.meta !== false, tipo === 'societa_capitali' ? 2066 : 5165), t = v => v.prima + v.seconda;
    h += blocco(`Acconti ${a}: quale metodo conviene`, tabella(['Metodo', '>Giugno', '>Novembre', '>Totale'], [['Storico, sull’imposta dell’anno prima', st], ['Previsionale, su questa stima', pv]].map(([n, v]) => `<tr><td>${n}</td><td class="num">${euro(v.prima)}</td><td class="num">${euro(v.seconda)}</td><td class="num"><b>${euro(t(v))}</b></td></tr>`)) + `<p>${t(pv) < t(st) ? `Con il previsionale versi ${euro(t(st) - t(pv))} in meno. Se poi l’imposta risulta più alta, sulla differenza si pagano sanzione e interessi.` : 'Conviene il metodo storico: non versi di più e non rischi sanzioni.'}</p>`); }
  const rit = inRitardo(c); h += blocco('Ravvedimento', `<p>Un versamento è in ritardo? Il programma calcola sanzione ridotta e interessi e ti dà i codici per l’F24.</p>${rit.length ? `<ul class="lista">${rit.map((v, i) => `<li><span>${esc(v.t)}, scadeva il ${dt(v.scadenza)}${v.importo ? `: <b>${euro(v.importo)}</b>` : ''}</span>${bt('ravvLista', 'Calcola', `${c.id}|${i}`, 'piccolo')}</li>`).join('')}</ul>` : '<p class="tenue">Non trovo ritenute, IVA o imposte in ritardo tra i dati registrati.</p>'}`, bt('ravv', 'Calcola un ravvedimento', c.id, rit.length ? '' : 'primo'));
  return h;
};
function formStima(c, a) {
  const s = sceltaStima(c, a), r = risultatoStima(c, a, s), tipo = TIPO_STIMA(c), forf = tipo === 'forfettario', pers = tipo === 'persona', soc = /^societa/.test(tipo), corrente = a === oggi().slice(0, 4), arti = v => v.cassa === 'art' || v.cassa === 'com';
  modulo({ titolo: `Dati per la stima ${a}`, intro: `${c.nome}. Bastano pochi dati: gli importi che non conosci puoi lasciarli vuoti.`, valori: { ...s, ...Object.fromEntries(['regionale', 'comunale', 'coefficiente'].map(k => [k, String(s[k] ?? 0).replace('.', ',')])) }, campi: [
    { k: 'base', l: forf ? 'Incassi da usare' : 'Reddito da usare', t: 'select', largo: true, opt: [['auto', corrente ? 'Proiezione a fine anno dai dati registrati' : 'Dai dati registrati'], ...(corrente ? [['oggi', 'Solo i dati registrati finora']] : []), ['mano', 'Lo scrivo io']] },
    { k: 'mano_reddito', l: forf ? 'Incassi previsti' : soc ? 'Risultato previsto, prima delle imposte' : 'Reddito previsto dell’attività', t: 'euro', se: v => v.base === 'mano' },
    ...(forf ? [{ k: 'coefficiente', l: 'Coefficiente di redditività, %', t: 'num', aiuto: 'Dentisti e professionisti: 78' }, { k: 'nuovo', l: 'Attività nuova, nei primi cinque anni', t: 'check', aiuto: 'Imposta ridotta al 5%, se ci sono i requisiti' }] : []),
    ...(soc ? [{ k: 'variazioni', l: 'Altre variazioni fiscali', t: 'euro', aiuto: 'Con il segno meno se riducono il reddito' }] : []),
    ...(soc ? [{ k: 'noirap', l: 'Non calcolare l’IRAP', t: 'check' }, { k: 'irapvar', l: 'Costi non deducibili per l’IRAP', t: 'euro', se: v => !v.noirap, aiuto: 'Per esempio il personale a tempo determinato o gli amministratori' }] : []),
    ...(pers || forf ? [{ k: 't1', l: 'Contributi previdenziali', t: 'titolo' }, { k: 'cassa', l: 'Cassa di previdenza', t: 'select', opt: Object.entries(Tasse.CASSE) }, { k: 'contr_mano', l: 'Contributi dell’anno', t: 'euro', se: v => v.cassa === 'altra' }, ...(forf ? [{ k: 'rid35', l: 'Riduzione del 35% richiesta all’INPS', t: 'check', se: arti }] : []),
      { k: 'versati', l: 'Contributi pagati nell’anno', t: 'euro', aiuto: `Vuoto: uso la prima nota, ${euro(r.versati)}` }, { k: 'acccontr', l: `Acconti di contributi ${a} già versati`, t: 'euro', se: v => v.cassa === 'gs' || arti(v) }] : []),
    ...(pers ? [{ k: 't2', l: 'IRPEF', t: 'titolo' }, { k: 'altri', l: 'Altri redditi', t: 'euro', aiuto: 'Affitti, stipendi, pensione' }, { k: 'oneri', l: 'Altri oneri deducibili', t: 'euro' }, { k: 'detrazioni', l: 'Altre detrazioni', t: 'euro', aiuto: 'Familiari, spese mediche, ristrutturazioni' }, { k: 'nodetr', l: 'Non applicare la detrazione per lavoro autonomo', t: 'check', aiuto: 'Se usa quella per lavoro dipendente o pensione' }, { k: 'regionale', l: 'Addizionale regionale, %', t: 'num', aiuto: 'Aliquota media della tua Regione' }, { k: 'comunale', l: 'Addizionale comunale, %', t: 'num' }] : []),
    { k: 't3', l: 'Già versato e trattenuto', t: 'titolo' }, ...(tipo === 'societa_persone' ? [] : [{ k: 'ritenute', l: 'Ritenute subite', t: 'euro', aiuto: `Vuoto: uso le fatture incassate, ${euro(r.ritenute)}` }, { k: 'acconti', l: `Acconti ${tipo === 'societa_capitali' ? 'IRES' : forf ? 'dell’imposta sostitutiva' : 'IRPEF'} ${a} versati`, t: 'euro' }]), ...(pers ? [{ k: 'accomunale', l: 'Acconto addizionale comunale versato', t: 'euro' }] : []), ...(soc ? [{ k: 'accirap', l: `Acconti IRAP ${a} versati`, t: 'euro', se: v => !v.noirap }] : []),
    ...(tipo === 'societa_persone' ? [] : [{ k: 'storico', l: `Imposta ${a - 1}, dopo le ritenute`, t: 'euro', aiuto: 'Serve a confrontare i due metodi per gli acconti' }]), { k: 'meta', l: 'Acconti in due rate uguali', t: 'check', aiuto: 'Vale per i forfettari e le attività con gli indici ISA, come gli studi dentistici. Senza la spunta: 40% e 60%' }
  ],
  async salva(v) {
    if (v.base === 'mano' && v.mano_reddito == null) throw Error('Scrivi il reddito previsto.'); for (const [k, n] of [['coefficiente', 'Coefficiente'], ['regionale', 'Addizionale regionale'], ['comunale', 'Addizionale comunale']]) if (v[k] !== undefined && !(v[k] >= 0 && v[k] <= 100)) throw Error(`${n}: scrivi una percentuale tra 0 e 100.`);
    for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && n < 0 && !['variazioni', 'mano_reddito', 'irapvar'].includes(k)) throw Error('Gli importi non possono essere negativi.');
    await api('POST', 'parametro', { cliente_id: c.id, anno: a, chiave: 'stima', valore: JSON.stringify(Object.fromEntries(Object.entries(v).filter(([, n]) => n !== null && n !== undefined))) }); await ricarica('Stima aggiornata');
  } });
}
// Gli importi stimati vanno nelle scadenze già create per l'anno dopo.
async function stimaScadenze(c, a) {
  const { x } = calcolaStima(c, a), y = +a + 1, per = { saldo: '-06-30', acconto2: '-11-30', enpamb: '-10-31' }; let n = 0;
  for (const [k, g] of Object.entries(per)) { const d = C.lavorativo(y + g), i = C.somma(x.scad.filter(q => q.data === d || q.data === y + g), q => q.i), s = D.scadenze.find(q => q.cliente_id === c.id && q.chiave === `${y}-${k}` && !q.fatta); if (s && i > 0) { await api('PUT', 'dati/scadenze/' + s.id, { importo: i }); n++; } }
  if (!n) throw Error(`Non trovo scadenze aperte del ${y} per questo cliente. Creale prima dalla pagina Scadenze, con “Crea le scadenze dell’anno”.`); await ricarica(n === 1 ? 'Una scadenza aggiornata' : `${n} scadenze aggiornate`);
}
fogli.imposte = (c, a) => { const { x } = calcolaStima(c, a); return [['Voce', 'Importo', 'Entro il'], ...x.righe.map(q => [q.t, E(q.i || 0), '']), ...x.imposte.map(q => [`${q.t}: dovuto`, E(q.dovuta), '']), ['Contributi: dovuto', E(x.contributi.totale), ''], ['Già versato o trattenuto', E(x.versato), ''], ['Ancora da mettere da parte', E(x.manca), ''], ...x.scad.map(q => [q.t, E(q.i), G(q.data)])]; };

// ---------- Ravvedimento ----------
const F24DI = k => /^iva/.test(k) ? 'iva' : ['rit', 'dip', 'imu'].includes(k) ? k : 'imp';
// Il tributo di una scadenza creata dal programma; quelle scritte a mano non si riconoscono.
function ravvDi(s) {
  const c = cl(s.cliente_id), k = (s.chiave || '').slice(5), t = c.regime === 'forfettario' ? 'forf' : c.tipo === 'societa_capitali' ? 'ires' : c.tipo === 'societa_persone' ? 'irap' : 'irpef';
  return k === 'saldo' ? t : k === 'acconto2' ? t + '2' : /^imu\d/.test(k) ? 'imu' : /^rit-/.test(k) ? 'rit' : /^iva-/.test(k) ? 'ivam' : /^ivat\d/.test(k) ? 'ivat' : k === 'ivasaldo' ? 'ivas' : k === 'ivaacc' ? 'ivaa' : '';
}
// Ritenute e IVA mai segnate come versate, più le scadenze di imposte ancora aperte.
function inRitardo(c) {
  const anno = +oggi().slice(0, 4), v = [];
  for (const a of [String(anno - 1), String(anno)]) {
    const min = Math.round(F.regola('versamento_minimo', a, regole()) * 100), piccolo = n => n <= min && oggi() <= `${a}-12-16`, g = {}; for (const r of C.ritenute(a, di('fatture', c.id), di('movimenti', c.id))) g[r.periodo] = (g[r.periodo] || 0) + r.ritenuta;
    for (const [m, n] of Object.entries(g)) { const e = C.versamento(m); if (n > 0 && e < oggi() && !piccolo(n) && !daSegnare(c.id, a, 'ritenute-' + m.slice(5))) v.push({ k: 'rit', t: `Ritenute di ${MESI[+m.slice(5) - 1]} ${a}`, importo: n, scadenza: e, segna: [a, 'ritenute-' + m.slice(5)] }); }
    if (c.periodo_iva && c.regime !== 'forfettario') for (const p of calcolaLiquidazione(c, a).v) if (p.saldo > 0 && p.entro < oggi() && !piccolo(p.saldo) && !daSegnare(c.id, a, 'iva-' + p.i)) v.push({ k: c.periodo_iva === 'mensile' ? 'ivam' : p.i === 3 ? 'ivas' : 'ivat', t: `IVA ${nomePeriodo(c, p.i)} ${a}`, importo: p.saldo, scadenza: p.entro, segna: [a, 'iva-' + p.i] });
  }
  for (const f of f24Paghe(c)) if (f.entro < oggi() && f.entro >= `${anno - 1}-01-01`) { const n = C.somma(f.v.filter(d => d.t !== 'inps'), d => d.segno * d.resta), d = f.v.find(x => x.t === 'irpef'); if (d && n > 0) v.push({ k: 'dip', t: `Ritenute sugli stipendi, ${meseAnno(d.rif)}`, importo: n, scadenza: f.entro }); }
  for (const s of di('scadenze', c.id)) if (!s.fatta && s.data < oggi() && /-(saldo|acconto2|imu\d)$/.test(s.chiave || '')) v.push({ k: ravvDi(s), t: s.titolo, importo: s.importo || 0, scadenza: s.data, scad: s.id });
  return v.sort((x, y) => x.scadenza < y.scadenza ? -1 : 1);
}
function formRavv(c, pre = {}) {
  const contab = c.tipo !== 'privato', w = apriFinestra(`<form novalidate>${titoloInfo('Ravvedimento', 'ravvedimento')}<p>${esc(c.nome)}. Indica che cosa non è stato versato e quando paghi.</p><div class="campi">${[
    { k: 'k', l: 'Che cosa non è stato versato', t: 'select', largo: true, req: true, opt: [['', 'Scegli…'], ...Object.entries(Tasse.TRIBUTI).map(([k, t]) => [k, t.n])] }, { k: 'importo', l: 'Importo non versato', t: 'euro', req: true }, { k: 'scadenza', l: 'Scadeva il', t: 'date', req: true }, { k: 'pagamento', l: 'Paghi il', t: 'date', req: true }, { k: 'cod', l: 'Codice tributo', t: 'text', req: true }].map(x => campo(x, { pagamento: oggi(), ...pre }[x.k])).join('')}</div><div id="ravv" aria-live="polite" style="margin-top:18px"></div>
    ${contab ? `<h3>Per registrare il pagamento</h3><div class="campi">${campo({ k: 'metodo', l: 'Pagato con', t: 'select', opt: METODI }, 'Addebito diretto')}${campoBanca(c).map(x => campo(x, 0)).join('')}</div>` : ''}<div class="errore" role="alert" hidden></div><div class="piede"><button type="button" data-chiudi>Annulla</button><button type="button" id="rxls">Scarica in Excel</button>${contab ? '<button class="primo">Registra il pagamento</button>' : ''}</div></form>`);
  const f = $('form', w), e = f.elements, ko = t => { const x = $('.errore', w); x.textContent = t; x.hidden = !t; }; let codMio = false;
  cercabile(e.k, (q, v) => { const t = q.toLowerCase().trim(); return v.filter(x => x[1].toLowerCase().includes(t)); });
  const leggi = () => { const k = e.k.value, importo = C.euroInCent(e.importo.value), scadenza = e.scadenza.value, pagamento = e.pagamento.value; if (!k || !(importo > 0) || !scadenza || !pagamento) return null; const r = Tasse.ravvedimento({ k, importo, scadenza, pagamento, regole: regole() }), rf = Tasse.riferimenti(k, scadenza); return { k, importo, scadenza, pagamento, r, righe: r.totale ? Tasse.righeF24(k, importo, r, { ...rf, cod: e.cod.value.trim() || rf.cod }) : [] }; };
  const agg = n => {
    if (n === 'cod') codMio = !!e.cod.value.trim(); if (!codMio && e.k.value && e.scadenza.value) e.cod.value = Tasse.riferimenti(e.k.value, e.scadenza.value).cod;
    const x = leggi(), box = $('#ravv', w), giusta = e.scadenza.value && C.lavorativo(e.scadenza.value); ko('');
    if (!x) { box.innerHTML = '<p class="tenue">Compila i campi: il calcolo compare qui.</p>'; return; }
    if (x.r.vecchio) { box.innerHTML = '<p class="avviso">Per le scadenze prima del 1° settembre 2024 valgono sanzioni diverse, che il programma non calcola.</p>'; return; }
    if (x.r.puntuale) { box.innerHTML = '<p class="avviso">Il pagamento non è in ritardo: non servono sanzioni né interessi.</p>'; return; }
    const p = n => n.toLocaleString('it-IT', { maximumFractionDigits: 3 }) + '%';
    box.innerHTML = `<dl class="dati"><div><dt>Totale da versare</dt><dd><b>${euro(x.r.totale)}</b></dd></div><div><dt>Giorni di ritardo</dt><dd>${x.r.giorni}</dd></div><div><dt>Sanzione, ${p(x.r.perc)}</dt><dd>${euro(x.r.sanzione)}</dd></div><div><dt>Interessi</dt><dd>${euro(x.r.interessi)}</dd></div></dl>`
      + (giusta !== e.scadenza.value ? `<p class="avviso">Il ${dt(e.scadenza.value)} è festivo o cade nel fine settimana: di norma il termine passa al ${dt(giusta)}.</p>` : '') + (x.r.luglio ? `<p class="avviso">Per saldo e primo acconto, entro 30 giorni basta la maggiorazione dello 0,40%: ${euro(x.importo + x.r.luglio)} in tutto, senza ravvedimento.</p>` : '')
      + '<h3>Da scrivere sull’F24</h3>' + tabella(['Sezione', 'Codice', 'Riferimento', 'Anno', '>Importo'], [...x.righe.map(q => `<tr><td>${esc(q.sez)}<br><small>${esc(q.n)}</small></td><td><b>${esc(q.cod)}</b></td><td>${esc(q.rif)}</td><td>${esc(q.anno)}</td><td class="num">${euro(q.importo)}</td></tr>`), `<tr class="tot"><td colspan="4">Totale</td><td class="num">${euro(x.r.totale)}</td></tr>`])
      + `<p class="tenue">Riduzione ${esc(x.r.nome)}. ${x.r.int.map(i => `${i.giorni} giorni del ${i.anno} al ${p(i.tasso)}: ${euro(i.importo)}`).join('; ')}. ${x.r.giorni <= 90 || x.pagamento <= x.r.fine ? `La riduzione a un ottavo vale fino al ${dt(x.r.fine)}.` : ''} Controlla codice e anno prima di pagare.</p>`;
  };
  f.addEventListener('input', ev => agg(ev.target.name)); agg(); if (pre.k) e.importo.focus();
  if (contab) e.metodo.addEventListener('change', () => { const o = { metodo: e.metodo.value }; seguiMetodo(c, false, o, f, 'metodo'); $('[data-campo="banca"]', f).hidden = o.metodo === 'Contanti'; });
  const pronto = () => { const x = leggi(); if (!x) throw Error('Scegli il tributo e scrivi importo e date.'); if (!x.r.totale) throw Error(x.r.vecchio ? 'Per questa scadenza il calcolo non è disponibile.' : 'Il pagamento non è in ritardo.'); return x; };
  $('#rxls', w).onclick = async () => { try { const x = pronto(); await scaricaExcel(`Ravvedimento ${c.nome}`, [['Ravvedimento', [['Sezione', 'Codice', 'Riferimento', 'Anno', 'Importo', 'Descrizione'], ...x.righe.map(q => [q.sez, q.cod, q.rif, q.anno, E(q.importo), q.n]), ['', '', '', 'Totale', E(x.r.totale), `Scadenza ${dt(x.scadenza)}, pagamento ${dt(x.pagamento)}`]]]]); } catch (y) { ko(y.message); } };
  f.addEventListener('submit', async ev => {
    ev.preventDefault(); if (!contab) return; const b = $('.primo', f); b.disabled = true;
    try {
      const x = pronto(), t = TRIBUTI[F24DI(x.k)], base = { cliente_id: c.id, data: x.pagamento, verso: 'uscita', iva: 0, metodo: e.metodo.value, banca: bancaScelta(c, e.banca, e.metodo.value, false), fattura_id: null, deducibile: null }, extra = x.r.sanzione + x.r.interessi;
      await api('POST', 'pagamento', [{ ...base, descrizione: `F24 del ${dt(x.pagamento)}: ${Tasse.TRIBUTI[x.k].n}, in ritardo`, categoria: t[1], conto: t[2], importo: x.importo }, ...(extra ? [{ ...base, descrizione: `F24 del ${dt(x.pagamento)}: sanzione e interessi di ravvedimento`, categoria: 'sanzioni', conto: '', importo: extra }] : [])]);
      if (pre.segna && x.importo >= pre.importo) await api('POST', 'parametro', { cliente_id: c.id, anno: pre.segna[0], chiave: pre.segna[1], valore: x.pagamento }); if (pre.scad && x.importo >= (pre.importo || 0)) await api('PUT', 'dati/scadenze/' + pre.scad, { fatta: true });
      await ricarica('Ravvedimento registrato');
    } catch (y) { ko(y.message); } finally { b.disabled = false; }
  });
}
Object.assign(azioni, {
  datiStima: k => { const [id, a] = k.split('|'); formStima(cl(+id), a); }, stimaScad: async k => { const [id, a] = k.split('|'); await stimaScadenze(cl(+id), a); },
  ravv: id => formRavv(cl(+id)), ravvLista: k => { const [id, i] = k.split('|'), c = cl(+id); formRavv(c, inRitardo(c)[+i]); },
  ravvScad: id => { const s = D.scadenze.find(x => x.id === +id), c = cl(s.cliente_id); formRavv(c, { k: ravvDi(s), importo: s.importo, scadenza: s.data, scad: s.id }); },
  ravvRit: k => { const [id, m] = k.split('|'), c = cl(+id); formRavv(c, inRitardo(c).find(x => x.k === 'rit' && x.segna.join('|') === `${m.slice(0, 4)}|ritenute-${m.slice(5)}`) || { k: 'rit', scadenza: C.versamento(m), importo: C.somma(C.ritenute(m.slice(0, 4), di('fatture', c.id), di('movimenti', c.id)).filter(x => x.periodo === m), x => x.ritenuta), segna: [m.slice(0, 4), 'ritenute-' + m.slice(5)] }); }
});
