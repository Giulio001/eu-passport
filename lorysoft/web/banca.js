// Lettura di un estratto conto e abbinamento alle fatture. Importi in centesimi: positivi le entrate, negativi le uscite.
const Banca = (() => {
  const pulito = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  function importo(v) {
    if (typeof v === 'number') return Math.round(v * 100);
    let s = String(v ?? '').replace(/€|EUR|[\s\u00a0'+]/gi, '').replace(/[−–]/g, '-'); if (!s) return null;
    const neg = /^-|-$|^\(.*\)$/.test(s); s = s.replace(/[-()]/g, ''); if (!/^[\d.,]+$/.test(s)) return NaN;
    const v1 = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (v1 > p) s = s.replace(/\./g, '').replace(',', '.'); else if (p > v1 && v1 >= 0) s = s.replace(/,/g, ''); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s); return Number.isNaN(n) ? NaN : Math.round(n * 100) * (neg ? -1 : 1);
  }
  function data(v) {
    let g, m, a; const s = String(v ?? '').trim();
    // Excel conserva le date come giorni trascorsi dal 30/12/1899.
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10); }
    let x = s.match(/^(\d{4})-(\d\d)-(\d\d)/); if (x) [, a, m, g] = x; else { x = s.match(/^(\d{1,2})[\/. -]+(\d{1,2}|[a-z]{3,9}\.?)[\/. -]+(\d{4}|\d\d)(?!\d)/i); if (!x) return null; [, g, m, a] = x; const nome = 'GEN FEB MAR APR MAG GIU LUG AGO SET OTT NOV DIC'.split(' ').indexOf(pulito(m).slice(0, 3)); if (nome >= 0) m = String(nome + 1); if (a.length === 2) a = '20' + a; }
    if (/^\d$/.test(m)) m = '0' + m;
    const iso = `${a}-${m.padStart(2, '0')}-${g.padStart(2, '0')}`, d = new Date(iso + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
  }
  // Trova la riga dei titoli: prima ci possono essere intestatario, IBAN e saldi.
  function colonne(righe) {
    for (let i = 0; i < Math.min(righe.length, 40); i++) {
      const t = righe[i].map(x => typeof x === 'string' ? pulito(x) : ''), trova = r => t.findIndex(x => r.test(x)), date = t.map((x, k) => /^DATA\b|\bDATE$/.test(x) ? k : -1).filter(k => k >= 0);
      const imp = trova(/^(IMPORTO|AMOUNT|IMPORTI)/), segno = trova(/^(SEGNO|D A|DARE AVERE|D C)$/), divisa = trova(/^(DIVISA|VALUTA|CURRENCY)$/), dare = trova(/^(DARE$|DARE EUR|USCIT|ADDEBIT|IMPORTO DARE|IMPORTO ADDEB)/), avere = trova(/^(AVERE|ENTRAT|ACCREDIT|IMPORTO AVERE|IMPORTO ACCRED)/);
      if (!date.length || (imp < 0 && (dare < 0 || avere < 0))) continue;
      const dt = date.find(k => !/VALUTA|VALUE|STARTED/.test(t[k])) ?? date[0], descr = t.map((x, k) => /DESCRI|CAUSALE|REFERENCE|PARTNER NAME|DETTAGL|BENEFIC|CONTROPARTE|ORDINANTE|OPERAZIONE$|NOTE/.test(x) && !date.includes(k) ? k : -1).filter(k => k >= 0);
      return { riga: i, data: dt, descr, importo: dare >= 0 && avere >= 0 ? -1 : imp, dare, avere, segno, divisa };
    }
    return null;
  }
  function leggi(righe, col = colonne(righe)) {
    if (!col) throw Error('Non trovo le colonne della data e dell’importo. Il file deve avere una riga di titoli, per esempio: Data, Descrizione, Importo. In alternativa: Data, Descrizione, Entrate, Uscite.');
    const out = [], scarti = [];
    righe.slice(col.riga + 1).forEach((r, i) => {
      const d = data(r[col.data]), de = col.descr.map(k => String(r[k] ?? '').replace(/\s+/g, ' ').trim()).filter((x, k, v) => x && v.indexOf(x) === k).join(' · ');
      let n; if (col.importo >= 0) { n = importo(r[col.importo]); const s = col.segno >= 0 ? pulito(r[col.segno]) : ''; if (n && s) n = /^(D|DARE|ADDEBITO|USCITA)$/.test(s) ? -Math.abs(n) : /^(A|C|AVERE|ACCREDITO|ENTRATA)$/.test(s) ? Math.abs(n) : NaN; } else { const x = importo(r[col.dare]), y = importo(r[col.avere]); n = Number.isNaN(x) || Number.isNaN(y) ? NaN : x == null && y == null ? null : Math.abs(y || 0) - Math.abs(x || 0); }
      if (!d && n == null) return; // righe vuote, saldi e note in fondo
      if (!d) { if (!/SALDO|TOTAL/.test(pulito(r.join(' '))) && String(r[col.data] ?? '').trim()) scarti.push(col.riga + i + 2); return; }
      const div = col.divisa >= 0 ? pulito(r[col.divisa]) : ''; if (/^[A-Z]{3}$/.test(div) && div !== 'EUR') { scarti.push(col.riga + i + 2); return; }
      if (Number.isNaN(n)) { scarti.push(col.riga + i + 2); return; }
      if (!n || /^SALDO /.test(pulito(de))) return;
      out.push({ data: d, descr: de || 'Movimento bancario', importo: n });
    });
    // Senza segni né colonne separate le uscite sembrerebbero entrate.
    return { righe: out, scarti, senzaSegno: col.importo >= 0 && !(col.segno >= 0) && out.length > 4 && out.every(r => r.importo > 0) };
  }
  const VUOTE = new Set('SRL SPA SNC SAS SRLS SCARL STP DITTA STUDIO DOTT DOTTOR DOTTSSA ASSOCIATO ASSOCIATI SOCIETA ITALIA ITALIANA GROUP GRUPPO DELLA DELLE DEGLI SERVIZI SERVICE UNIPERSONALE'.split(' '));
  function haNome(nome, descr) { const t = pulito(nome).split(' ').filter(x => x.length > 2 && !VUOTE.has(x)), d = new Set(descr.split(' ')); if (!t.length) return false; const n = t.filter(x => d.has(x)).length; return n >= Math.max(1, Math.ceil(t.length / 2)) && t.some(x => x.length > 3 && d.has(x)); }
  const haNumero = (num, descr) => { const n = pulito(num); return n.replace(/\D/g, '').length > 0 && (' ' + descr + ' ').includes(` ${n} `) && /\b(FATT|FT|FATTURA|FATTURE|FATT N|SALDO|RIF)\b/.test(descr); };
  const giorni = (a, b) => Math.round((new Date(a) - new Date(b)) / 864e5);
  // Le parole fisse della descrizione, senza numeri e date: riconoscono lo stesso movimento di un altro mese.
  const impronta = s => pulito(s).split(' ').filter(x => /^[A-Z]{3,}$/.test(x)).slice(0, 6).join(' ');
  const REGOLE = [
    [/\bF24\b|DELEGA UNICA|\bI24\b/, 'imposte', '', 'F24: se comprende più tributi usa “Registra F24”'], [/PRELIEVO|PRELEVAMENTO/, 'personali', 'p.cassa', 'prelievo di contanti'],
    [/\bMUTUO\b|FINANZIAMENTO|\bRATA\b/, 'personali', 'p.mutui', 'rata di un prestito: gli interessi vanno separati'], [/STIPEND|EMOLUMENT|RETRIBUZION/, 'personale', 'p.dipendenti', 'stipendi'],
    [/COMMISSION|CANONE CONTO|TENUTA CONTO|SPESE CONTO|COMPETENZE|IMPOSTA DI BOLLO|SPESE E |CANONE MENSILE|COSTO BONIFICO/, 'banca', '', 'spese della banca'], [/ENPAM/, 'contributi', '', 'contributi del titolare']];
  // Un solo addebito può corrispondere a più registrazioni dello stesso giorno: più fatture di un fornitore, i tributi di un F24.
  function raggruppa(v) {
    const g = {}; for (const x of v) if (x.gruppo) (g[x.data + '|' + x.gruppo] ??= []).push(x);
    return [...v.map(x => ({ data: x.data, importo: x.importo, g: x.gruppo && x.data + '|' + x.gruppo })), ...Object.entries(g).filter(e => e[1].length > 1).map(([k, w]) => ({ data: w[0].data, importo: w.reduce((t, x) => t + x.importo, 0), g: k, somma: true }))];
  }
  // c: { fatture:[{id,entrata,nome,numero,data,netto}], pazienti:[{id,nome,numero,data,netto}], registrati:[{data,importo}], passati:[{descr,entrata,scelta}], dentista, natura(descr) }
  function abbina(righe, c) {
    const usati = new Set(), reg = raggruppa(c.registrati), out = righe.map(r => ({ ...r, scelta: '', certa: false, perche: '' })), passati = new Map(c.passati.map(p => [`${p.entrata}|${impronta(p.descr)}`, p.scelta]));
    const libere = r => [...c.fatture.map(f => ({ ...f, k: 'f' })), ...c.pazienti.map(p => ({ ...p, entrata: true, k: 'p' }))].filter(f => f.entrata === (r.importo > 0) === (f.netto >= 0) && !usati.has(f.k + f.id) && giorni(r.data, f.data) >= -7).sort((a, b) => a.data < b.data ? -1 : 1);
    const prendi = (r, v, certa, perche) => { v.forEach(f => usati.add(f.k + f.id)); Object.assign(r, { scelta: `${v[0].k}:${v.map(f => f.id).join(',')}`, certa, perche }); };
    // Prima ciò che è già in archivio, partendo dalle date più vicine.
    for (let g = 0; g <= 5; g++) for (const r of out) { if (r.scelta) continue; const i = reg.findIndex(x => x.importo === r.importo && Math.abs(giorni(x.data, r.data)) === g); if (i >= 0) { const [x] = reg.splice(i, 1); for (let k = reg.length - 1; k >= 0; k--) if (x.g && reg[k].g === x.g && (x.somma || reg[k].somma)) reg.splice(k, 1); Object.assign(r, { scelta: 'no', certa: true, gia: true, perche: 'già registrato' }); } }
    for (const r of out) {
      if (r.scelta) continue; const d = pulito(r.descr), tot = Math.abs(r.importo), v = libere(r), pari = v.filter(f => Math.abs(f.netto) === tot);
      const x = pari.find(f => haNome(f.nome, d) && haNumero(f.numero, d)) || pari.find(f => haNome(f.nome, d)) || (y => y.length === 1 && y[0])(pari.filter(f => haNumero(f.numero, d))); if (x) { prendi(r, [x], true, 'stesso importo e stesso nome o numero'); continue; }
      // Un bonifico può saldare più fatture dello stesso fornitore.
      const g = {}; v.filter(f => haNome(f.nome, d)).forEach(f => (g[f.k + pulito(f.nome)] ??= []).push(f));
      for (const w of Object.values(g)) { const t = w.slice(0, 12); let sol = null; for (let m = 1; m < 1 << t.length && !sol; m++) { if (!(m & (m - 1))) continue; let s = 0; for (let k = 0; k < t.length; k++) if (m >> k & 1) s += t[k].netto; if (Math.abs(s) === tot) sol = t.filter((_, k) => m >> k & 1); } if (sol) { prendi(r, sol, true, `${sol.length} documenti con lo stesso nome`); break; } }
    }
    for (const r of out) {
      if (r.scelta) continue; const d = pulito(r.descr), entrata = r.importo > 0, p = passati.get(`${entrata}|${impronta(r.descr)}`);
      if (c.pos && entrata && /\bPOS\b|BANCOMAT|\bNEXI\b|\bSUMUP\b|\bSATISPAY\b|\bNUMIA\b|\bWORLDLINE\b|CARTE DI CREDITO|INCASSI? CARTE/.test(d)) { Object.assign(r, { scelta: c.pos, certa: true, perche: 'accredito del POS' }); continue; }
      if (c.giro && /GIROCONTO|GIROFONDI|\bGIRO CONTO\b/.test(d)) { Object.assign(r, { scelta: c.giro[entrata ? 0 : 1], perche: 'giroconto tra i conti' }); continue; }
      if (c.dentista && entrata && /\bPOS\b|BANCOMAT|\bNEXI\b|\bSUMUP\b|CARTE DI CREDITO|INCASSI? CARTE/.test(d)) { Object.assign(r, { scelta: 'no', perche: 'incassi POS: sono già nelle fatture ai pazienti' }); continue; }
      const regola = !entrata && REGOLE.find(x => x[0].test(d)); if (entrata && /VERSAMENTO (DI )?CONTANT/.test(d)) { Object.assign(r, { scelta: 'v', certa: true, perche: 'versamento di contanti' }); continue; }
      if (regola && regola[1] !== 'imposte') { Object.assign(r, { scelta: `n:${regola[1]}|${regola[2]}`, certa: regola[1] !== 'personali' || regola[2] === 'p.cassa', perche: regola[3] }); continue; }
      const pari = libere(r).filter(f => Math.abs(f.netto) === Math.abs(r.importo)); if (pari.length === 1 && !regola) { prendi(r, pari, false, 'stesso importo, ma nome diverso: controlla'); continue; }
      if (pari.length > 1 && !regola) { r.perche = `${pari.length} documenti con questo importo: scegli tu`; continue; }
      if (p) { Object.assign(r, { scelta: p, perche: 'come l’ultima volta' }); continue; }
      if (regola) { Object.assign(r, { scelta: `n:${regola[1]}|`, perche: regola[3] }); continue; }
      const n = !entrata && c.natura(r.descr); if (n) Object.assign(r, { scelta: `n:${n}|`, perche: 'dalle parole della descrizione' });
    }
    return out;
  }
  const metodo = d => { const x = pulito(d); return /ASSEGNO/.test(x) ? 'Assegno' : /\bSDD\b|\bRID\b|ADDEBITO DIRETTO|\bF24\b|UTENZE/.test(x) ? 'Addebito diretto' : /\bPOS\b|\bCARTA\b|BANCOMAT|NEXI/.test(x) ? 'Carta o POS' : 'Bonifico'; };
  return { importo, data, colonne, leggi, abbina, haNome, impronta, metodo };
})();
if (typeof module !== 'undefined') module.exports = Banca;
