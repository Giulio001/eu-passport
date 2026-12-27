// ---------- Cassa, banche e POS ----------
// Il primo conto creato è il principale: raccoglie anche i movimenti senza indicazione. Gli altri hanno chiave p.b<numero>.
const contiDi = c => { const v = di('banche', c.id), p = v.find(b => b.principale); return [{ id: 0, k: 'p.banca', n: p?.nome || 'Banca', tipo: 'banca', x: p }, ...v.filter(b => !b.principale).map(b => ({ id: b.id, k: 'p.b' + b.id, n: b.nome, tipo: b.tipo, x: b }))]; };
// I conti di un cliente non devono comparire negli elenchi degli altri.
const suo = k => !P.PIANO[k].cliente || P.PIANO[k].cliente === vista.id;
function applicaBanche() {
  for (const k of Object.keys(P.PIANO)) if (P.PIANO[k].cliente) delete P.PIANO[k];
  for (const b of D.banche) if (!b.principale) P.PIANO['p.b' + b.id] = { n: b.nome, d: b.tipo === 'pos' ? 'A.C2' : 'A.C4', a: 'P.D', cliente: b.cliente_id };
}
Object.defineProperty(P.PIANO['p.banca'], 'n', { enumerable: true, get: () => D.banche?.find(b => b.principale && b.cliente_id === vista.id)?.nome || 'Banca' });
// Gli incassi con carta passano dal conto POS, se c'è; tutto il resto dal principale.
const bancaPredef = (c, metodo, entrata) => entrata && metodo === 'Carta o POS' && contiDi(c).find(b => b.tipo === 'pos')?.id || 0;
// Il conto si sceglie sempre, anche quando ce n'è uno solo: l'ultima voce permette di aggiungerne un altro al volo.
const vociBanca = c => [...contiDi(c).map(b => [b.id, b.n]), ['+|' + c.id, '+ Aggiungi un conto bancario…']];
const campoBanca = c => [{ k: 'banca', l: 'Conto bancario', t: 'select', opt: vociBanca(c), se: q => q.metodo !== 'Contanti' }];
function seguiMetodo(c, entrata, v, f, k) { if (f.elements.banca && k === 'metodo') f.elements.banca.value = v.banca = String(bancaPredef(c, v.metodo, entrata)); }
const sceltaBanca = (c, id, entrata) => `<div><label for="${id}">Conto bancario</label><select id="${id}">${entrata && contiDi(c).some(b => b.tipo === 'pos') ? '<option value="">Automatico: carta sul POS, resto in banca</option>' : ''}${vociBanca(c).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select></div>`;
{
  const nuovo = v => /^\+\|\d+$/.test(v), segna = e => { if (e.target.tagName === 'SELECT' && !nuovo(e.target.value)) e.target.dataset.prima = e.target.value; };
  const scelta = e => {
    const s = e.target; if (s.tagName !== 'SELECT' || !nuovo(s.value)) return segna(e); e.stopPropagation(); const id = s.value.slice(2); s.value = s.dataset.prima ?? s.options[0].value;
    formConto(id + '||banca', k => { const o = [...s.options]; const x = contiDi(cl(+id)).find(b => b.k === k), gia = o.find(y => y.value === String(x.id)); if (gia) gia.textContent = x.n; else o.find(y => nuovo(y.value)).before(new Option(x.n, x.id)); s.value = String(x.id); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); s.focus(); });
  };
  document.addEventListener('focusin', segna, true); document.addEventListener('input', scelta, true); document.addEventListener('change', scelta, true);
}
const bancaScelta = (c, sel, metodo, entrata) => metodo === 'Contanti' ? 0 : !sel || sel.value === '' ? bancaPredef(c, metodo, entrata) : +sel.value;
const notaBanca = (c, m) => contiDi(c).length > 1 && m.metodo !== 'Contanti' ? `<br><small>${esc(contiDi(c).find(b => b.id === m.banca)?.n || '')}</small>` : '';
const eConto = k => /^p\.(cassa|banca|b\d+)$/.test(k);
const giroconto = m => { if (!eConto(m.conto)) return ''; const [da, a] = m.verso === 'uscita' ? [P.liquidita(m), m.conto] : [m.conto, P.liquidita(m)]; return `Giroconto da ${nomeConto(da)} a ${nomeConto(a)}`; };
const filtroBanche = (c, k) => { const v = contiDi(c); return v.length < 2 ? '' : `<div class="azioni filtri" style="margin-bottom:12px"><label>Conto <select data-filtro="pb"><option value="">Tutti</option>${[['p.cassa', 'Cassa contanti'], ...v.map(b => [b.k, b.n])].map(([x, n]) => `<option value="${x}" ${x === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>`; };
function bloccoBanche(c, a) {
  const v = contiDi(c), g = giornaleDi(c), s = P.saldi(g, a), neg = P.cassaNegativa(g, a), r = [['p.cassa', 'Cassa contanti', 'Contanti'], ...v.map(b => [b.k, b.n, b.tipo === 'pos' ? 'POS, in attesa di accredito' : 'Conto bancario', b.x?.iban])];
  return blocco('Cassa, banche e POS', info('banche', true) + tabella(['Conto', 'Tipo', `>Saldo ${a === oggi().slice(0, 4) ? 'attuale' : `a fine ${a}`}`, ''], r.map(([k, n, t, i]) => `<tr><td>${esc(n)}${i ? `<br><small>${esc(i)}</small>` : ''}</td><td>${t}</td><td class="num"><b>${euro(s[k] || 0)}</b></td><td class="fine">${bt('mastro', 'Movimenti', k, 'piccolo')}</td></tr>`)) + (!di('scritture', c.id).some(x => x.tipo === 'apertura') ? `<p class="tenue">I saldi partono da zero. Se i conti avevano già del denaro, inserisci i ${bt('saldiIniziali', 'saldi iniziali', c.id, 'link')}.</p>` : '') + (neg ? `<div class="avviso"><b>La cassa contanti va sotto zero dal ${dt(neg.data)}.</b> Non è possibile: di solito manca il saldo iniziale, un incasso o un prelievo dalla banca.</div>` : ''),
    bt('banche', 'Gestisci conti', c.id) + bt('giroconto', 'Giroconto', c.id) + (v.some(b => b.tipo === 'pos') ? bt('accreditoPOS', 'Accredito POS', c.id, 'primo') : ''));
}
function formBanche(id) {
  const c = cl(+id), v = contiDi(c);
  apriFinestra(`<div class="dentro">${titoloInfo('Conti bancari e POS', 'banche')}<p>${esc(c.nome)}. ${v[0].x ? 'Il conto principale raccoglie i pagamenti quando non ne scegli un altro.' : 'Il primo conto bancario che aggiungi diventa il principale: i movimenti già registrati restano lì.'}</p>${tabella(['Conto', 'Tipo', 'IBAN', ''], v.filter(b => b.x).map(b => `<tr><td>${esc(b.n)}</td><td>${b.tipo === 'pos' ? 'POS, in attesa di accredito' : 'Conto bancario'}${b.k === 'p.banca' ? ' <span class="tag v">Principale</span>' : ''}</td><td>${esc(b.x.iban || '—')}</td><td class="fine">${bt('banca_', 'Modifica', `${c.id}|${b.x.id}`, 'piccolo')}</td></tr>`), 'Non hai ancora aggiunto conti: il programma ne usa uno solo, chiamato “Banca”.')}<div class="piede"><button data-chiudi>Chiudi</button>${bt('banca_', 'Aggiungi conto POS', c.id + '||pos')}${bt('banca_', 'Aggiungi conto bancario', c.id + '||banca', 'primo')}</div></div>`);
}
const ibanValido = s => { if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s) || s.startsWith('IT') && s.length !== 27) return false; let r = 0; for (const x of s.slice(4) + s.slice(0, 4)) for (const n of String(parseInt(x, 36))) r = (r * 10 + +n) % 97; return r === 1; };
// fatto: riceve la chiave del conto appena creato sopra un'altra finestra, che resta com'è.
function formConto(k, fatto) {
  const [id, b, tipo] = k.split('|'), c = cl(+id), x = D.banche.find(y => y.id === +b), t = x?.tipo || tipo, pos = t === 'pos', torna = async m => { await carica(); disegna(); formBanche(c.id); messaggio(m); };
  modulo({ sopra: !!fatto, titolo: x ? 'Modifica conto' : pos ? 'Aggiungi conto POS' : 'Aggiungi conto bancario', intro: pos ? `Raccoglie gli incassi con carta finché la banca non li accredita.${x ? '' : ' Vale per gli incassi che registri da ora: quelli già inseriti restano in banca.'}` : '', valori: x || { nome: pos ? 'Transato POS' : '' },
    campi: [{ k: 'nome', l: 'Nome', req: true, largo: true, aiuto: pos ? 'Per esempio “Transato POS Intesa”' : 'Per esempio “Intesa Sanpaolo c/c 1234”' }, ...(pos ? [] : [{ k: 'iban', l: 'IBAN', largo: true }])],
    async salva(v) {
      v.iban = (v.iban || '').replace(/\s/g, '').toUpperCase(); if (v.iban && !ibanValido(v.iban)) throw Error('L’IBAN non è corretto: ricontrolla lettere e numeri.');
      if (contiDi(c).some(y => y.x && y.x !== x && y.n.toLowerCase() === v.nome.toLowerCase())) throw Error('Esiste già un conto con questo nome.');
      const primo = !pos && !contiDi(c)[0].x; await api(x ? 'PUT' : 'POST', 'dati/banche' + (x ? '/' + x.id : ''), { ...v, cliente_id: c.id, tipo: t, principale: x ? !!x.principale : primo });
      if (fatto) { await carica(); disegna(); $('#sopra').close(); fatto(primo ? 'p.banca' : contiDi(c).at(-1).k); return messaggio('Conto aggiunto'); } await torna(x ? 'Conto salvato' : 'Conto aggiunto');
    },
    elimina: x && (() => conferma('Eliminare il conto?', `“${x.nome}” non comparirà più.`, 'Elimina', async () => { await api('DELETE', 'dati/banche/' + x.id); await torna('Conto eliminato'); })) });
}
// Un giroconto è un solo movimento: esce da un conto ed entra nell'altro. Non è né costo né ricavo.
const movGiro = (c, da, a, data, importo, descrizione) => { const v = contiDi(c), id = k => v.find(b => b.k === k)?.id || 0, base = { cliente_id: c.id, data, descrizione, importo, iva: 0, metodo: 'Bonifico', fattura_id: null, deducibile: null }; return da === 'p.cassa' ? { ...base, verso: 'entrata', categoria: F.PERSONALI, banca: id(a), conto: da } : { ...base, verso: 'uscita', categoria: 'personali', banca: id(da), conto: a }; };
function formGiroconto(id) {
  const c = cl(+id), v = [['p.cassa', 'Cassa contanti'], ...contiDi(c).map(b => [b.k, b.n])];
  modulo({ titolo: 'Giroconto', intro: 'Sposta denaro tra due conti: prelievi, versamenti di contanti e trasferimenti. Non è un costo né un ricavo.', bottone: 'Registra', valori: { data: oggi(), da: v[1][0], a: v[2]?.[0] || 'p.cassa' },
    campi: [{ k: 'da', l: 'Da', t: 'select', opt: v }, { k: 'a', l: 'A', t: 'select', opt: v }, { k: 'data', l: 'Data', t: 'date', req: true }, { k: 'importo', l: 'Importo in euro', t: 'euro', req: true }, { k: 'descrizione', l: 'Descrizione', largo: true }],
    async salva(q) { if (q.da === q.a) throw Error('Scegli due conti diversi.'); if (!(q.importo > 0)) throw Error('L’importo deve essere maggiore di zero.'); await api('POST', 'pagamento', [movGiro(c, q.da, q.a, q.data, q.importo, q.descrizione || `Giroconto da ${nomeConto(q.da)} a ${nomeConto(q.a)}`)]); await ricarica('Giroconto registrato'); } });
}
function formAccredito(id) {
  const c = cl(+id), v = contiDi(c), pos = v.filter(b => b.tipo === 'pos'), bn = v.filter(b => b.tipo === 'banca'), g = giornaleDi(c), saldo = (k, d) => C.somma(g.filter(x => x.data <= d), x => C.somma(x.righe.filter(r => r[0] === k), r => r[1]));
  modulo({ titolo: 'Accredito POS', intro: 'Registra quanto è arrivato in banca e le commissioni trattenute. Se la banca addebita le commissioni a parte, lasciale a zero.', bottone: 'Registra', valori: { data: oggi(), pos: pos[0].k, banca: bn[0].k },
    campi: [...(pos.length > 1 ? [{ k: 'pos', l: 'Conto POS', t: 'select', opt: pos.map(b => [b.k, b.n]) }] : []), { k: 'banca', l: 'Accreditato su', t: 'select', opt: bn.map(b => [b.k, b.n]) }, { k: 'data', l: 'Data dell’accredito', t: 'date', req: true }, { k: 'importo', l: 'Arrivato in banca, in euro', t: 'euro', zero: true }, { k: 'comm', l: 'Commissioni trattenute, in euro', t: 'euro', zero: true }],
    cambia(q, nota) { const k = q.pos || pos[0].k, s = saldo(k, q.data || oggi()), n = (C.euroInCent(q.importo) || 0) + (C.euroInCent(q.comm) || 0); nota('importo', `Sul conto POS in attesa: ${euro(s)}.`); nota('comm', n ? n > s ? `Attenzione: superi di ${euro(n - s)} gli incassi con carta registrati.` : n === s ? 'Il conto POS si chiude a zero.' : `Restano in attesa ${euro(s - n)}.` : ''); },
    async salva(q) {
      const k = q.pos || pos[0].k, p = pos.find(b => b.k === k); if (q.importo < 0 || q.comm < 0) throw Error('Gli importi non possono essere negativi.'); if (!q.importo && !q.comm) throw Error('Scrivi almeno un importo.');
      await api('POST', 'pagamento', [...(q.importo ? [movGiro(c, k, q.banca, q.data, q.importo, `Accredito ${p.n}`)] : []), ...(q.comm ? [{ cliente_id: c.id, data: q.data, verso: 'uscita', descrizione: `Commissioni ${p.n}`, categoria: 'banca', importo: q.comm, iva: 0, metodo: 'Addebito diretto', banca: p.id, conto: '', fattura_id: null, deducibile: null }] : [])]); await ricarica('Accredito registrato');
    } });
}
// I conti sono di ogni cliente: dalle Impostazioni si vedono e si aggiungono per tutti.
const bloccoConti = () => blocco('Conti bancari e POS', '<p>Censisci i conti di ogni cliente, quanti ne servono. Poi li scegli quando registri un pagamento o un incasso.</p>' + tabella(['Cliente', 'Conti', ''], D.clienti.filter(c => c.tipo !== 'privato' && !c.archiviato).sort((a, b) => a.nome.localeCompare(b.nome, 'it')).map(c => `<tr><td>${esc(c.nome)}</td><td>${contiDi(c).filter(b => b.x).map(b => esc(b.n)).join(', ') || '<span class="tenue">Nessuno inserito</span>'}</td><td class="fine">${bt('banche', 'Gestisci', c.id, 'piccolo')}</td></tr>`), 'Aggiungi prima un cliente con partita IVA.'));
Object.assign(azioni, { banche: id => formBanche(id), banca_: k => formConto(k), giroconto: id => formGiroconto(id), accreditoPOS: id => formAccredito(id) });
