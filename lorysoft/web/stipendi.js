// ---------- Stipendi: i totali del mese diventano scritture, debiti e tributi per l'F24 ----------
const S = Paghe, meseAnno = k => `${MESI[+k.slice(5) - 1]} ${k.slice(0, 4)}`, maiusc = t => t.replace(/^./, x => x.toUpperCase());
let memPaghe = { dati: null, mesi: {}, abb: {} };
const memoriaPaghe = () => memPaghe.dati === D ? memPaghe : memPaghe = { dati: D, mesi: {}, abb: {} };
const pagheDi = c => memoriaPaghe().mesi[c.id] ??= D.parametri.filter(p => p.cliente_id === c.id && /^paga-\d\d$/.test(p.chiave)).map(p => ({ ...JSON.parse(p.valore), k: `${p.anno}-${p.chiave.slice(5)}` })).sort((x, y) => x.k < y.k ? -1 : 1);
const abbinaPaghe = c => memoriaPaghe().abb[c.id] ??= S.abbina(pagheDi(c), di('movimenti', c.id));
// Costo del personale per il riepilogo: serve solo se c'è almeno un mese inserito.
const costoPaghe = c => pagheDi(c).length ? a => S.costo(a, pagheDi(c), di('movimenti', c.id), professionista(c)) : null;
const TRIB_PAGHE = { irpef: 'dip', inps: 'inps', bonus: 'cdip' };
// Tributi ancora da versare, riuniti per scadenza dell'F24.
function f24Paghe(c) {
  const g = {}; for (const d of abbinaPaghe(c).debiti) if (d.entro && d.resta) (g[d.entro] ??= []).push(d);
  return Object.entries(g).sort((x, y) => x[0] < y[0] ? -1 : 1).map(([entro, v]) => ({ entro, v, saldo: C.somma(v, d => d.segno * d.resta) }));
}
const righeF24Paghe = f => f.v.map(d => ({ k: TRIB_PAGHE[d.t], n: d.resta, nota: `${meseAnno(d.rif)}, entro il ${dt(f.entro)}`, entro: f.entro }));
const rifPaghe = d => d.t === 'inps' ? `INPS, periodo ${d.rif.slice(5)}/${d.rif.slice(0, 4)}` : `${d.t === 'bonus' ? 'Credito: codice 1701 e simili' : 'Erario: codice 1001 e simili'}, mese 00${d.rif.slice(5)}, anno ${d.rif.slice(0, 4)}`;
// Uno stesso mese registrato anche con una scrittura a mano conterebbe due volte.
const doppiPaghe = (c, a) => pagheDi(c).filter(r => r.k.startsWith(a) && di('scritture', c.id).some(s => s.tipo !== 'apertura' && s.data.startsWith(r.k) && /"(p\.dipendenti|p\.inps|c\.sociali)"/.test(s.righe)));

conti.paghe = function (c, a) {
  const v = pagheDi(c).filter(r => r.k.startsWith(a)).map(r => S.calcola(r)), q = abbinaPaghe(c).debiti, nuovo = bt('nuovaPaga', 'Inserisci un mese', `${c.id}|${a}`, 'primo');
  if (!pagheDi(c).length) return blocco('Stipendi', '<p>Prendi il riepilogo delle buste paga del consulente del lavoro e scrivi i totali del mese. Il programma prepara le registrazioni, dice quanto pagare ai dipendenti e che cosa mettere nell’F24.</p>', nuovo);
  const stato = k => { const x = q.filter(d => d.k === k && d.resta); return !x.length ? '<span class="tag v">Pagato</span>' : x.some(d => d.entro && d.entro < oggi() && d.segno > 0) ? '<span class="tag r">F24 scaduto</span>' : '<span class="tag a">Da pagare</span>'; }, T = f => euro(C.somma(v, f));
  const dop = doppiPaghe(c, a), fa = f24Paghe(c), altri = q.filter(d => d.resta && !d.entro), li = (t, s, b) => `<li><span>${t}${s ? `<br><small>${s}</small>` : ''}</span>${b}</li>`;
  const pagare = [...altri.map(d => ({ data: S.fineMese(d.k), h: li(`${d.t === 'netto' ? 'Stipendi' : 'Trattenute e fondi pensione'} di ${esc(meseAnno(d.k))}: <b>${euro(d.resta)}</b>`, d.resta < d.n ? `Già pagati ${euro(d.n - d.resta)}` : d.t === 'netto' ? 'Netto in busta ai dipendenti' : 'Da versare a sindacati, finanziarie o fondi', bt('pagaNetto', 'Registra pagamento', `${c.id}|${d.k}|${d.t}`, 'piccolo')) })),
    ...fa.map(f => ({ data: f.entro, h: li(`F24 entro il ${dt(f.entro)}: <b>${euro(f.saldo)}</b>${f.entro < oggi() ? ' <span class="tag r">Scaduto</span>' : ''}`, f.v.map(d => `${esc(rifPaghe(d))}: ${euro(d.segno * d.resta)}`).join('<br>'), bt('f24Paghe', 'Registra F24', `${c.id}|${f.entro}`, 'piccolo')) }))].sort((x, y) => x.data < y.data ? -1 : 1);
  const ord = c.tipo === 'societa_capitali' || c.regime === 'ordinaria', forf = c.regime === 'forfettario' && c.tipo !== 'societa_capitali';
  return (dop.length ? `<p class="avviso">${dop.map(r => maiusc(meseAnno(r.k))).join(', ')}: gli stipendi risultano anche in una scrittura a mano. Eliminala da Partita doppia, altrimenti contano due volte.</p>` : '')
    + blocco('Da pagare', pagare.length ? `<ul class="lista">${pagare.map(x => x.h).join('')}</ul>` : '<p class="tenue">Niente da pagare per i mesi inseriti.</p>')
    + blocco(`Stipendi ${a}`, (v.length ? `<dl class="dati"><div><dt>Costo totale</dt><dd><b>${T(x => x.costo)}</b></dd></div><div><dt>Netto ai dipendenti</dt><dd>${T(x => x.netto)}</dd></div><div><dt>Contributi</dt><dd>${T(x => x.contributi)}</dd></div><div><dt>TFR maturato</dt><dd>${T(x => x.tfr)}</dd></div></dl><br>` : '')
      + tabella(['Mese', '>Lordo', '>Netto', '>Contributi', '>Ritenute', '>TFR', '>Costo', 'Stato', ''], v.length ? [...v.map(x => `<tr><td>${maiusc(MESI[+x.k.slice(5) - 1])}</td><td class="num">${euro(x.lordo)}</td><td class="num">${euro(x.netto)}</td><td class="num">${euro(x.contributi)}</td><td class="num">${euro(x.irpef)}</td><td class="num">${euro(x.tfr)}</td><td class="num"><b>${euro(x.costo)}</b></td><td>${stato(x.k)}</td><td class="fine">${bt('apriPaga', 'Apri', `${c.id}|${x.k}`, 'piccolo')}</td></tr>`), `<tr class="tot"><td>Totale</td><td class="num">${T(x => x.lordo)}</td><td class="num">${T(x => x.netto)}</td><td class="num">${T(x => x.contributi)}</td><td class="num">${T(x => x.irpef)}</td><td class="num">${T(x => x.tfr)}</td><td class="num">${T(x => x.costo)}</td><td></td><td></td></tr>`] : [], `Nessun mese inserito nel ${a}.`)
      + `<p class="tenue">${forf ? 'In regime forfettario gli stipendi non riducono il reddito: servono per controllo.' : ord ? 'In contabilità ordinaria conta il mese lavorato: trovi le registrazioni in Partita doppia.' : professionista(c) ? 'Per un professionista gli stipendi si deducono quando sono pagati, il TFR quando matura: il Riepilogo ne tiene conto.' : 'Per un’impresa in semplificata gli stipendi si deducono nel mese lavorato, anche se pagati dopo: il Riepilogo ne tiene conto.'} L’INAIL si registra con “Registra F24” quando la paghi.</p>`, (v.length ? '<button data-az="stampa">Stampa</button>' : '') + nuovo);
};

function formPaga(c, a, k) {
  const tutti = pagheDi(c), x = k && tutti.find(r => r.k === k), presi = new Set(tutti.map(r => r.k)), liberi = MESI.map((_, i) => `${a}-${due(i + 1)}`).filter(m => !presi.has(m)); if (!x && !liberi.length) throw Error(`Tutti i mesi del ${a} sono già inseriti.`);
  const ult = tutti.filter(r => r.k.startsWith(a)).at(-1), pred = ult && liberi.find(m => m > ult.k) || liberi.find(m => m === oggi().slice(0, 7)) || liberi[0], prec = m => tutti.filter(r => r.k < m).at(-1), E_ = (k, l, y = {}) => ({ k, l, t: 'euro', zero: true, muto: true, ...y }), modello = tutti.at(-1);
  const leggiV = v => Object.fromEntries([...S.VOCI, 'netto'].map(n => [n, C.euroInCent(v[n])]).map(([n, z]) => [n, z == null ? n === 'netto' ? null : 0 : z]));
  modulo({ titolo: x ? `Stipendi di ${meseAnno(k)}` : 'Stipendi del mese', intro: `${c.nome}. Scrivi i totali di tutti i dipendenti, dal riepilogo delle buste paga. Se nel mese c’è la tredicesima, sommala.`, valori: x ? { ...x, mese: k } : { mese: pred, dopo: modello?.dopo },
    campi: [...(x ? [] : [{ k: 'mese', l: 'Mese lavorato', t: 'select', opt: liberi.map(m => [m, maiusc(meseAnno(m))]) }, ...(tutti.length ? [{ k: 'da', l: 'Parti da', t: 'select', opt: [['', 'Campi vuoti'], ['si', 'Stessi importi del mese prima']] }] : [])]),
      { k: 'h1', l: 'Dipendenti', t: 'titolo' }, E_('lordo', 'Retribuzioni lorde', { req: true }), E_('ctd', 'Contributi trattenuti ai dipendenti'), E_('irpef', 'Ritenute IRPEF e addizionali'), { k: 'netto', l: 'Netto in busta', t: 'euro' },
      { k: 'h2', l: 'A carico dell’azienda', t: 'titolo' }, E_('cta', 'Contributi dell’azienda', { aiuto: 'Solo la parte dell’azienda, senza quella trattenuta' }), E_('tfr', 'TFR maturato nel mese'),
      { k: 'altro', l: 'Ci sono altri importi', t: 'check', def: !!x && ['bonus', 'rimb', 'tratt', 'fondo', 'liq'].some(n => x[n]), aiuto: 'Bonus, rimborsi, cessione del quinto, fondo pensione, liquidazione a chi va via' },
      E_('bonus', 'Bonus anticipati in busta', { se: v => v.altro, aiuto: 'Trattamento integrativo e simili: si recuperano nell’F24' }), E_('rimb', 'Rimborsi spese in busta', { se: v => v.altro }), E_('tratt', 'Altre trattenute', { se: v => v.altro, aiuto: 'Sindacato, cessione del quinto, pignoramenti, quota del dipendente al fondo pensione' }), E_('fondo', 'TFR versato al fondo pensione', { se: v => v.altro, aiuto: 'È una parte del TFR maturato' }), E_('liq', 'TFR liquidato a chi è andato via', { se: v => v.altro, aiuto: 'Importo lordo; la ritenuta va in “Ritenute IRPEF”' }),
      { k: 'dopo', l: 'Gli stipendi si pagano il mese dopo', t: 'check', aiuto: 'Le ritenute vanno nell’F24 del mese successivo al pagamento' }],
    cambia(v, nota, f, campo) {
      if (campo === 'da' || campo === 'mese' && v.da) { const p = v.da && prec(v.mese); for (const n of [...S.VOCI, 'netto']) f.elements[n].value = p && p[n] ? perCampo(p[n]) : ''; f.elements.altro.checked = !!p && ['bonus', 'rimb', 'tratt', 'fondo', 'liq'].some(n => p[n]); if (p) f.elements.dopo.checked = !!p.dopo; nota('da', v.da ? p ? `Copiati da ${meseAnno(p.k)}: controllali` : 'Non c’è un mese precedente' : ''); for (const n of ['bonus', 'rimb', 'tratt', 'fondo', 'liq']) $(`[data-campo="${n}"]`, f).hidden = !f.elements.altro.checked; v = Object.fromEntries([...f.elements].filter(e => e.name).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value])); }
      const r = leggiV(v); if (!v.altro) for (const n of ['bonus', 'rimb', 'tratt', 'fondo', 'liq']) r[n] = 0; const buoni = !Object.values(r).some(Number.isNaN) && r.lordo + r.liq > 0, m = x ? k : v.mese; if (!buoni) { nota('netto', ''); nota('cta', ''); nota('irpef', ''); return; }
      const y = { ...r, k: m, dopo: v.dopo }, z = S.calcola(y), at = S.atteso(y), fd = S.debiti(y).filter(d => d.entro), e = [...new Set(fd.map(d => d.entro))].sort();
      nota('netto', r.netto == null ? `Risulta ${euro(at)}. Scrivi il netto in busta per controllo, oppure lascia vuoto` : z.arr ? Math.abs(z.arr) > 500 ? `Non torna: dagli altri importi risulta ${euro(at)}` : `Risulta ${euro(at)}: ${euro(Math.abs(z.arr))} di arrotondamento` : 'Torna con gli altri importi');
      nota('irpef', e.map(d => `F24 entro il ${dt(d)}: ${euro(C.somma(fd.filter(q => q.entro === d), q => q.segno * q.n))}`).join('. ')); nota('cta', `Costo del mese: ${euro(z.costo)}`);
    },
    async salva(v) {
      const m = x ? k : v.mese, r = Object.fromEntries([...S.VOCI, 'netto'].map(n => [n, v[n]])); if (!v.altro) for (const n of ['bonus', 'rimb', 'tratt', 'fondo', 'liq']) r[n] = 0; const er = S.errore({ ...r, k: m }); if (er) throw Error(er);
      await api('POST', 'parametro', { cliente_id: c.id, anno: m.slice(0, 4), chiave: 'paga-' + m.slice(5), valore: JSON.stringify({ ...r, dopo: v.dopo }) }); await ricarica(`Stipendi di ${meseAnno(m)} salvati`);
    },
    elimina: x && (() => conferma(`Eliminare gli stipendi di ${meseAnno(k)}?`, 'Si tolgono anche le registrazioni create dal mese. I pagamenti in prima nota restano.', 'Elimina', async () => { await api('POST', 'parametro', { cliente_id: c.id, anno: k.slice(0, 4), chiave: 'paga-' + k.slice(5), valore: '' }); finestra().close(); await ricarica(); messaggio('Mese eliminato', 0, () => api('POST', 'parametro', { cliente_id: c.id, anno: k.slice(0, 4), chiave: 'paga-' + k.slice(5), valore: JSON.stringify(Object.fromEntries(Object.entries(x).filter(q => q[0] !== 'k'))) }).then(() => ricarica('Mese recuperato'))); })) });
}
function formPagaNetto(c, k, t) {
  const d = abbinaPaghe(c).debiti.find(x => x.k === k && x.t === t), nome = `${t === 'netto' ? 'Stipendi' : 'Trattenute e fondi pensione'} di ${meseAnno(k)}`; if (!d?.resta) throw Error('Questo importo è già pagato.');
  modulo({ titolo: nome, intro: `${c.nome}. Restano da pagare ${euro(d.resta)}. Se paghi in più volte, scrivi solo la parte di oggi.`, bottone: 'Registra', valori: { data: oggi(), metodo: 'Bonifico', importo: d.resta },
    // Gli stipendi non si possono pagare in contanti.
    campi: [{ k: 'data', l: 'Data del pagamento', t: 'date', req: true }, { k: 'importo', l: 'Importo pagato', t: 'euro', req: true }, { k: 'metodo', l: 'Pagato con', t: 'select', opt: METODI.filter(m => m !== 'Contanti'), aiuto: t === 'netto' ? 'In contanti non è ammesso' : '' }, ...campoBanca(c)],
    cambia: (v, nota, f, q) => seguiMetodo(c, false, v, f, q),
    async salva(v) {
      if (!(v.importo > 0)) throw Error('Scrivi un importo maggiore di zero.'); if (v.importo > d.resta) throw Error(`Restano da pagare ${euro(d.resta)}.`); if (v.data < d.dal) throw Error(`La data è prima di ${meseAnno(k)}.`);
      await api('POST', 'pagamento', [{ cliente_id: c.id, data: v.data, verso: 'uscita', descrizione: nome, categoria: 'personale', conto: d.conto, importo: v.importo, iva: 0, metodo: v.metodo, banca: +v.banca || 0, fattura_id: null, deducibile: null }]); await ricarica('Pagamento registrato');
    } });
}
fogli.paghe = (c, a) => [['Mese', 'Lordo', 'Contributi dipendenti', 'Ritenute', 'Bonus', 'Rimborsi', 'Altre trattenute', 'TFR liquidato', 'Netto', 'Contributi azienda', 'TFR maturato', 'TFR a fondo pensione', 'Costo', 'Resta da pagare'],
  ...pagheDi(c).filter(r => r.k.startsWith(a)).map(r => { const x = S.calcola(r); return [maiusc(meseAnno(r.k)), E(x.lordo), E(x.ctd), E(x.irpef), E(x.bonus), E(x.rimb), E(x.tratt), E(x.liq), E(x.netto), E(x.cta), E(x.tfr), E(x.fondo), E(x.costo), E(C.somma(abbinaPaghe(c).debiti.filter(d => d.k === r.k), d => d.segno * d.resta))]; })];
Object.assign(azioni, {
  nuovaPaga: q => { const [id, a] = q.split('|'); formPaga(cl(+id), a); }, apriPaga: q => { const [id, k] = q.split('|'); formPaga(cl(+id), k.slice(0, 4), k); },
  pagaNetto: q => { const [id, k, t] = q.split('|'); formPagaNetto(cl(+id), k, t); }, f24Paghe: q => { const [id, e] = q.split('|'), c = cl(+id), f = f24Paghe(c).find(x => x.entro === e); formF24(c, righeF24Paghe(f)); }
});
