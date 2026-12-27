'use strict';
// ---------- Spese ricorrenti ----------
// Affitti, canoni e rate: il programma prepara la registrazione a ogni scadenza, la persona conferma.
// Definizione in "parametri": anno 0000, chiave ric-<id>. Ogni mese confermato o saltato è ric-<id>-MM nel suo anno,
// con valore "data|id del movimento" oppure "saltata".
const OGNI = [['1', 'Ogni mese'], ['2', 'Ogni 2 mesi'], ['3', 'Ogni 3 mesi'], ['4', 'Ogni 4 mesi'], ['6', 'Ogni 6 mesi'], ['12', 'Una volta all’anno']];
const ricorrenti = c => D.parametri.filter(p => p.cliente_id === c.id && p.anno === '0000' && /^ric-\w+$/.test(p.chiave)).flatMap(p => { try { return [{ ...JSON.parse(p.valore), id: p.chiave.slice(4) }]; } catch { return []; } }).sort((a, b) => a.descrizione.localeCompare(b.descrizione, 'it'));
const ricDi = k => { const [cid, id] = k.split('|'), c = cl(+cid); return [c, ricorrenti(c).find(r => r.id === id)]; };
const fineRic = r => r.al && r.al < oggi() ? r.al : oggi();
// Tutte le date fino a un giorno. La data parte sempre dalla prima, così il 31 torna 31 dopo febbraio.
function dateRic(r, fino = fineRic(r)) { const v = []; for (let i = 0; i < 600; i++) { const d = mese(r.dal, i * r.ogni); if (d > fino) break; v.push(d); } return v; }
const prossima = r => { for (let i = 0; i < 600; i++) { const d = mese(r.dal, i * r.ogni); if (r.al && d > r.al) return ''; if (d > oggi()) return d; } return ''; };
// Se il pagamento registrato è stato poi eliminato dalla prima nota, il mese torna da confermare.
const segnoRic = (c, r, d) => { const [v, id] = (daSegnare(c.id, d.slice(0, 4), `ric-${r.id}-${d.slice(5, 7)}`) || '').split('|'); return id && !di('movimenti', c.id).some(m => m.id === +id) ? '' : v; };
const annoChiuso = (c, a) => chiusi(c).some(x => x >= a);
// Una spesa uguale già scritta nello stesso mese, per esempio pagando una fattura.
const giaScritta = (c, r, d) => r.importo ? D.movimenti.find(m => m.cliente_id === c.id && m.verso === 'uscita' && m.categoria === r.categoria && m.importo === r.importo && m.data.slice(0, 7) === d.slice(0, 7) && !ricorrenti(c).some(q => q.id !== r.id && q.categoria === m.categoria && q.importo === m.importo)) : null;
const daConfermare = c => ricorrenti(c).flatMap(r => dateRic(r).filter(d => !segnoRic(c, r, d) && !annoChiuso(c, d.slice(0, 4))).map(d => ({ r, d, gia: giaScritta(c, r, d) }))).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.r.descrizione.localeCompare(b.r.descrizione, 'it'));
const movRic = (c, r, d, x = {}) => ({ cliente_id: c.id, fattura_id: null, verso: 'uscita', data: d, descrizione: r.descrizione, categoria: r.categoria, metodo: r.metodo, banca: r.metodo === 'Contanti' ? 0 : +r.banca || 0, conto: r.conto || '', importo: r.importo, iva: 0, deducibile: null, ...x });
// v: [{ r, d, m }]. Movimento e segno del mese si salvano insieme, così una spesa non può entrare due volte.
async function registraRic(c, v) {
  const voci = v.map(({ r, d, m }) => ({ ric: r.id, anno: d.slice(0, 4), mese: d.slice(5, 7), movimento: m || movRic(c, r, d) })), n = await api('POST', 'ricorrenti', { cliente_id: c.id, voci });
  await ricarica(); messaggio(n.length === 1 ? 'Spesa registrata' : `${n.length} spese registrate`, 0, async () => { await api('POST', 'ricorrenti', { cliente_id: c.id, annulla: true, voci: voci.map((x, i) => ({ ...x, movimento: null, id: n[i] })) }); await ricarica('Registrazione annullata'); });
}
function bloccoRicorrenti(c) {
  const v = daConfermare(c); if (!v.length) return ''; const pronte = v.filter(x => x.r.importo && !x.gia), MAX = 24;
  return `<div class="non-stampa">${blocco('Spese ricorrenti da confermare', tabella(['Prevista il', 'Spesa', '>Importo', 'Pagata con', ''], v.slice(0, MAX).map(({ r, d, gia }) => { const k = `${c.id}|${r.id}|${d}`; return `<tr><td class="data">${dt(d)}</td><td>${esc(r.descrizione)}<br><small>${esc(nomeVoce(r.categoria))}</small>${gia ? `<br><span class="tag a">Forse già registrata il ${dt(gia.data)}</span>` : ''}</td><td class="num">${r.importo ? euro(r.importo) : '<small>Da indicare</small>'}</td><td>${esc(r.metodo)}</td><td class="fine">${r.importo && !gia ? bt('ricSi', 'Conferma', k, 'piccolo primo') : ''}${bt('ricCambia', r.importo ? 'Cambia' : 'Scrivi importo', k, r.importo ? 'piccolo' : 'piccolo primo')}${bt('ricSalta', 'Salta', k, 'piccolo')}</td></tr>`; })) + (v.length > MAX ? `<p class="tenue">Altre ${v.length - MAX} compariranno dopo aver confermato queste.</p>` : ''), (pronte.length > 1 ? bt('ricTutte', `Conferma tutte (${pronte.length})`, c.id, 'primo') : '') + bt('ricElenco', 'Gestisci', c.id))}</div>`;
}
function elencoRic(id) {
  const c = cl(+id), v = ricorrenti(c), w = apriFinestra(`<div class="dentro">${titoloInfo('Spese ricorrenti', 'ricorrenti')}<p><b>${esc(c.nome)}</b>. A ogni scadenza la spesa compare in Prima nota, già pronta: tu la confermi, la cambi o la salti.</p>${tabella(['Spesa', 'Quando', '>Importo', 'Prossima', ''], v.map(r => { const p = prossima(r); return `<tr><td>${esc(r.descrizione)}<br><small>${esc(nomeVoce(r.categoria))}</small></td><td>${esc(etichetta(OGNI, String(r.ogni)))}${r.al ? `<br><small>Fino al ${dt(r.al)}</small>` : ''}</td><td class="num">${r.importo ? euro(r.importo) : '<small>Variabile</small>'}</td><td class="data">${p ? dt(p) : 'Finita'}</td><td class="fine">${bt('ricStoria', 'Mesi', `${c.id}|${r.id}`, 'piccolo')}${bt('ricModifica', 'Modifica', `${c.id}|${r.id}`, 'piccolo')}</td></tr>`; }), 'Nessuna spesa ricorrente. Aggiungi per esempio l’affitto o la rata di un’attrezzatura.')}<div class="piede"><button data-chiudi>Chiudi</button>${bt('ricNuova', 'Aggiungi', c.id, 'primo')}</div></div>`);
  w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true });
}
function formRicorrente(c, r) {
  // Un movimento già scritto a mano è il modo più rapido per partire.
  const visti = new Set(), da = r ? [] : di('movimenti', c.id).filter(m => m.verso === 'uscita' && !m.fattura_id && !giroconto(m)).sort(perDataInv).filter(m => { const k = m.descrizione.toLowerCase() + m.categoria; return !visti.has(k) && visti.add(k); }).slice(0, 60), limite = `${oggi().slice(0, 4) - 1}-01-01`;
  modulo({ titolo: r ? 'Modifica spesa ricorrente' : 'Nuova spesa ricorrente', intro: 'Per spese che si ripetono senza fattura elettronica. Se arriva la fattura XML, registra il pagamento da lì: altrimenti il costo entra due volte.', bottone: r ? 'Salva' : 'Aggiungi',
    valori: r ? { ...r, ogni: String(r.ogni) } : { dal: oggi(), ogni: '1', metodo: 'Addebito diretto', banca: String(bancaPredef(c, 'Addebito diretto', false)) }, campi: [
      ...(da.length ? [{ k: 'da', l: 'Parti da una spesa già registrata', t: 'select', largo: true, opt: [['', 'Nessuna, la scrivo io'], ...da.map(m => [m.id, `${m.descrizione}, ${euro(m.importo)}`])] }] : []),
      { k: 'descrizione', l: 'Descrizione', req: true, largo: true }, { k: 'categoria', l: 'Natura del costo', t: 'select', opt: [['', 'Scegli…'], ...catUscita(c)], req: true, largo: true },
      { k: 'conto', l: 'Conto per la partita doppia', t: 'select', largo: true, opt: [['', 'Automatico'], ...contiTutti().flatMap(y => y[1]).map(k => [k, nomeConto(k)])], aiuto: 'Per rate di prestiti e prelievi indica il conto preciso', se: v => v.conto || ['imposte', 'personali', 'contributi'].includes(v.categoria) },
      { k: 'importo', l: 'Importo in euro', t: 'euro', aiuto: 'Vuoto se cambia ogni volta: lo scrivi quando confermi' }, { k: 'ogni', l: 'Quando si ripete', t: 'select', opt: OGNI },
      { k: 'dal', l: 'Primo pagamento da registrare', t: 'date', req: true }, { k: 'al', l: 'Ultimo pagamento', t: 'date', aiuto: 'Per rate e contratti con una fine' },
      { k: 'metodo', l: 'Pagato con', t: 'select', opt: METODI }, ...campoBanca(c)],
    cambia(v, nota, f, k) {
      if (k === 'da' && v.da) { const m = D.movimenti.find(x => x.id === +v.da), pr = mese(m.data, 1), e = f.elements; for (const [n, x] of [['descrizione', m.descrizione], ['categoria', m.categoria], ['importo', perCampo(m.importo)], ['conto', m.conto || ''], ['metodo', m.metodo || 'Addebito diretto'], ['banca', String(m.banca || 0)], ['dal', pr]]) if (e[n]) { e[n].value = v[n] = x; if (e[n].hidden && e[n].nextElementSibling) e[n].dispatchEvent(new Event('change')); } $('[data-campo="conto"]', f).hidden = !(v.conto || ['imposte', 'personali', 'contributi'].includes(v.categoria)); }
      else seguiMetodo(c, false, v, f, k);
      const g = +(v.dal || '').slice(8), n = v.dal && /^\d{4}-\d\d-\d\d$/.test(v.dal) && v.dal >= limite ? dateRic({ dal: v.dal, al: v.al, ogni: +v.ogni }).length : 0;
      nota('dal', v.dal && v.dal < limite ? `Scegli una data dal ${dt(limite)} in poi.` : [g > 28 ? 'Nei mesi più corti uso l’ultimo giorno.' : '', n > 1 && !r ? `Ci sono già ${n} pagamenti da confermare.` : ''].join(' ').trim());
      const q = F.NATURE[v.categoria]; nota('categoria', v.categoria === 'interessi' || v.categoria === 'personali' ? 'La rata di un prestito ha due parti: crea una spesa per gli interessi e una per il capitale.' : q?.nota || '');
    },
    async salva(v) {
      if (v.importo != null && v.importo <= 0) throw Error('L’importo deve essere maggiore di zero. Lascialo vuoto se cambia ogni volta.');
      if (v.dal < limite) throw Error(`Il primo pagamento deve essere dal ${dt(limite)} in poi.`); if (v.al && v.al < v.dal) throw Error('L’ultimo pagamento è prima del primo.');
      const { da: _, ...x } = v; Object.assign(x, { ogni: +v.ogni, banca: v.metodo === 'Contanti' ? 0 : +v.banca || 0 }); if (v.conto && v.conto === P.liquidita(x)) throw Error('Il conto e la contropartita sono uguali: scegline uno diverso.');
      let id = r?.id; if (!id) { const usati = new Set(ricorrenti(c).map(q => q.id)); id = Date.now().toString(36); while (usati.has(id)) id += '0'; }
      await api('POST', 'parametro', { cliente_id: c.id, anno: '0000', chiave: 'ric-' + id, valore: JSON.stringify(x) }); await ricarica(r ? 'Spesa ricorrente salvata' : 'Spesa ricorrente aggiunta'); elencoRic(c.id);
    },
    elimina: r && (() => conferma('Eliminare la spesa ricorrente?', `“${r.descrizione}” non sarà più proposta. I pagamenti già registrati restano in prima nota.`, 'Elimina', async () => { await api('POST', 'ricorrenti', { cliente_id: c.id, elimina: r.id }); await ricarica('Spesa ricorrente eliminata'); })) });
}
function cambiaRic(k) {
  const [c, r] = ricDi(k), d = k.split('|')[2], ora = segnoRic(c, r, d); if (ora) return ricarica();
  modulo({ titolo: r.descrizione, intro: `Spesa prevista il ${dt(d)}. Le modifiche valgono solo per questa volta.`, bottone: 'Registra', valori: { data: d, importo: r.importo, descrizione: r.descrizione, metodo: r.metodo, banca: String(r.banca || 0) },
    campi: [{ k: 'descrizione', l: 'Descrizione', req: true, largo: true }, { k: 'data', l: 'Data del pagamento', t: 'date', req: true }, { k: 'importo', l: 'Importo in euro', t: 'euro', req: true }, { k: 'metodo', l: 'Pagato con', t: 'select', opt: METODI }, ...campoBanca(c)],
    cambia: (v, nota, f, q) => { seguiMetodo(c, false, v, f, q); nota('data', v.data > oggi() ? 'La data è nel futuro.' : ''); },
    async salva(v) { if (!(v.importo > 0)) throw Error('Indica quanto hai pagato.'); if (v.data > oggi()) throw Error('In prima nota vanno solo i pagamenti già avvenuti.'); if (annoChiuso(c, v.data.slice(0, 4))) throw Error(`L’esercizio ${v.data.slice(0, 4)} è chiuso.`); const m = movRic(c, r, v.data, { descrizione: v.descrizione, importo: v.importo, metodo: v.metodo, banca: v.metodo === 'Contanti' ? 0 : +v.banca || 0 }); await registraRic(c, [{ r, d, m }]); } });
}
const segnaRic = (c, r, d, valore) => api('POST', 'parametro', { cliente_id: c.id, anno: d.slice(0, 4), chiave: `ric-${r.id}-${d.slice(5, 7)}`, valore });
function storiaRic(k) {
  const [c, r] = ricDi(k), v = dateRic(r).reverse().slice(0, 36);
  apriFinestra(`<div class="dentro"><h2>${esc(r.descrizione)}</h2><p>I pagamenti previsti finora. “Riproponi” rimette il mese tra quelli da confermare.</p>${tabella(['Prevista il', 'Situazione', ''], v.map(d => { const s = segnoRic(c, r, d); return `<tr><td class="data">${dt(d)}</td><td>${s === 'saltata' ? 'Saltata' : s ? `<span class="tag v">Registrata il ${dt(s)}</span>` : annoChiuso(c, d.slice(0, 4)) ? 'Esercizio chiuso' : '<span class="tag a">Da confermare</span>'}</td><td class="fine">${s ? bt('ricRiproponi', 'Riproponi', `${k}|${d}`, 'piccolo') : ''}</td></tr>`; }), 'Nessun pagamento previsto fino a oggi.')}<div class="piede">${bt('ricElenco', 'Torna all’elenco', c.id)}<button class="primo" data-chiudi>Chiudi</button></div></div>`);
}
Object.assign(azioni, {
  ricElenco: elencoRic, ricNuova: id => formRicorrente(cl(+id)), ricModifica: k => formRicorrente(...ricDi(k)), ricStoria: storiaRic, ricCambia: cambiaRic,
  ricSi: k => { const [c, r] = ricDi(k); return registraRic(c, [{ r, d: k.split('|')[2] }]); },
  ricTutte: id => { const c = cl(+id), v = daConfermare(c).filter(x => x.r.importo && !x.gia); conferma('Confermare tutte le spese pronte?', `${v.length} spese, in tutto ${euro(C.somma(v, x => x.r.importo))}, saranno registrate nella data prevista. Restano fuori quelle senza importo e quelle forse già registrate.`, 'Registra', () => registraRic(c, v)); },
  ricSalta: async k => { const [c, r] = ricDi(k), d = k.split('|')[2]; await segnaRic(c, r, d, 'saltata'); await ricarica(); messaggio('Saltata per questa volta', 0, async () => { await segnaRic(c, r, d, ''); await ricarica(); }); },
  ricRiproponi: async k => { const [a, b, d] = k.split('|'), [c, r] = ricDi(k), s = segnoRic(c, r, d); const fai = async () => { await segnaRic(c, r, d, ''); await ricarica('Mese da confermare di nuovo'); storiaRic(`${a}|${b}`); }; return s === 'saltata' ? fai() : conferma('Riproporre questo mese?', `Il pagamento del ${dt(s)} resta in prima nota: se è ancora lì, eliminalo prima di confermare di nuovo.`, 'Riproponi', fai); }
});
