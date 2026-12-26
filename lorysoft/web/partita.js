// Partita doppia: le scritture si ricavano dai dati già registrati; a mano restano assestamenti, paghe e imposte.
// Importi in centesimi con segno: positivo = dare, negativo = avere. Ogni scrittura somma a zero.
const Partita = (() => {
  const C = typeof module !== 'undefined' ? require('./calcoli.js') : Calcoli, Pg = typeof module !== 'undefined' ? require('./paghe.js') : Paghe;
  // Voci degli schemi di bilancio (forma abbreviata). segno -1: voci che nascono in avere.
  const ATTIVO = { 'A.A': 'A) Crediti verso soci per versamenti ancora dovuti', 'A.B1': 'B.I Immobilizzazioni immateriali', 'A.B2': 'B.II Immobilizzazioni materiali', 'A.B3': 'B.III Immobilizzazioni finanziarie', 'A.C1': 'C.I Rimanenze', 'A.C2': 'C.II Crediti', 'A.C3': 'C.III Attività finanziarie non immobilizzate', 'A.C4': 'C.IV Disponibilità liquide', 'A.D': 'D) Ratei e risconti attivi' };
  const PASSIVO = { 'P.A1': 'A.I Capitale', 'P.A4': 'A.IV Riserva legale', 'P.A6': 'A.VI Altre riserve e conto del titolare', 'P.A8': 'A.VIII Utili (perdite) portati a nuovo', 'P.A9': 'A.IX Utile (perdita) dell’esercizio', 'P.B': 'B) Fondi per rischi e oneri', 'P.C': 'C) Trattamento di fine rapporto', 'P.D': 'D) Debiti', 'P.E': 'E) Ratei e risconti passivi' };
  const CONTO_EC = { 'E.A1': 'A.1 Ricavi delle vendite e delle prestazioni', 'E.A5': 'A.5 Altri ricavi e proventi', 'E.B6': 'B.6 Materie prime, di consumo e merci', 'E.B7': 'B.7 Servizi', 'E.B8': 'B.8 Godimento di beni di terzi', 'E.B9': 'B.9 Personale', 'E.B10': 'B.10 Ammortamenti e svalutazioni', 'E.B11': 'B.11 Variazioni delle rimanenze', 'E.B12': 'B.12 Accantonamenti per rischi', 'E.B13': 'B.13 Altri accantonamenti', 'E.B14': 'B.14 Oneri diversi di gestione', 'E.C15': 'C.15 Proventi da partecipazioni', 'E.C16': 'C.16 Altri proventi finanziari', 'E.C17': 'C.17 Interessi e altri oneri finanziari', 'E.D': 'D) Rettifiche di valore di attività finanziarie', 'E.20': '20 Imposte sul reddito dell’esercizio' };
  const NATURA = {};
  for (const [k, v] of Object.entries({ 'E.B6': 'materiali merci cancelleria piccoli_beni carburante', 'E.B7': 'laboratorio collaboratori familiari utenze utenze_miste telefono manutenzioni assicurazioni rifiuti formazione software pulizie auto vitto taxi viaggi trasporti rappresentanza pubblicita banca', 'E.B8': 'affitto affitto_misto noleggio_auto', 'E.B9': 'personale', 'E.B14': 'ordine imu tributi sanzioni vestiti altro', 'E.C17': 'interessi' })) v.split(' ').forEach(n => { NATURA[n] = k; });
  // d: voce se il saldo è in dare, a: voce se è in avere (uguale a d quando rettifica la stessa voce).
  const PIANO = {
    'p.cassa': { n: 'Cassa contanti', d: 'A.C4', a: 'P.D' }, 'p.banca': { n: 'Banca', d: 'A.C4', a: 'P.D' },
    'p.clienti': { n: 'Crediti verso clienti', d: 'A.C2', a: 'P.D' }, 'p.pazienti': { n: 'Crediti verso pazienti', d: 'A.C2', a: 'P.D' }, 'p.fatt_emettere': { n: 'Fatture da emettere', d: 'A.C2', a: 'P.D' },
    'p.fornitori': { n: 'Debiti verso fornitori', d: 'A.C2', a: 'P.D' }, 'p.fatt_ricevere': { n: 'Fatture da ricevere', d: 'A.C2', a: 'P.D' },
    'p.iva_credito': { n: 'IVA a credito', d: 'A.C2', a: 'P.D' }, 'p.iva_debito': { n: 'IVA a debito', d: 'A.C2', a: 'P.D' }, 'p.erario_iva': { n: 'Erario c/IVA', d: 'A.C2', a: 'P.D' },
    'p.erario_rit': { n: 'Erario c/ritenute da versare', d: 'A.C2', a: 'P.D' }, 'p.rit_subite': { n: 'Erario c/ritenute subite', d: 'A.C2', a: 'P.D' }, 'p.erario_imp': { n: 'Erario c/imposte sul reddito', d: 'A.C2', a: 'P.D' },
    'p.inps': { n: 'Enti previdenziali', d: 'A.C2', a: 'P.D' }, 'p.dipendenti': { n: 'Dipendenti c/retribuzioni', d: 'A.C2', a: 'P.D' },
    'p.mutui': { n: 'Mutui e finanziamenti', d: 'A.C2', a: 'P.D' }, 'p.soci_fin': { n: 'Soci c/finanziamenti', d: 'A.C2', a: 'P.D' }, 'p.soci_div': { n: 'Soci c/utili da pagare', d: 'A.C2', a: 'P.D' },
    'p.vari': { n: 'Crediti e debiti diversi', d: 'A.C2', a: 'P.D' }, 'p.sospesi': { n: 'Da attribuire', d: 'A.C2', a: 'P.D' },
    'p.soci_vers': { n: 'Soci c/versamenti dovuti', d: 'A.A', a: 'A.A' }, 'p.immateriali': { n: 'Immobilizzazioni immateriali', d: 'A.B1', a: 'A.B1' }, 'p.fondo_imm': { n: 'Fondo ammortamento immateriali', d: 'A.B1', a: 'A.B1' },
    'p.immobili': { n: 'Terreni e fabbricati', d: 'A.B2', a: 'A.B2' }, 'p.beni': { n: 'Beni strumentali', d: 'A.B2', a: 'A.B2' }, 'p.fondo': { n: 'Fondo ammortamento beni strumentali', d: 'A.B2', a: 'A.B2' },
    'p.cauzioni': { n: 'Depositi cauzionali', d: 'A.B3', a: 'A.B3' }, 'p.partecipazioni': { n: 'Partecipazioni e titoli durevoli', d: 'A.B3', a: 'A.B3' }, 'p.rimanenze': { n: 'Rimanenze', d: 'A.C1', a: 'A.C1' }, 'p.titoli': { n: 'Titoli a breve', d: 'A.C3', a: 'A.C3' }, 'p.ratei_a': { n: 'Ratei e risconti attivi', d: 'A.D', a: 'A.D' },
    'p.capitale': { n: 'Capitale', d: 'P.A1', a: 'P.A1' }, 'p.legale': { n: 'Riserva legale', d: 'P.A4', a: 'P.A4' }, 'p.riserve': { n: 'Altre riserve', d: 'P.A6', a: 'P.A6' }, 'p.titolare': { n: 'Titolare c/prelievi e versamenti', d: 'P.A6', a: 'P.A6' }, 'p.nuovo': { n: 'Utili e perdite portati a nuovo', d: 'P.A8', a: 'P.A8' },
    'p.rischi': { n: 'Fondi rischi e oneri', d: 'P.B', a: 'P.B' }, 'p.tfr': { n: 'Fondo TFR', d: 'P.C', a: 'P.C' }, 'p.ratei_p': { n: 'Ratei e risconti passivi', d: 'P.E', a: 'P.E' },
    'r.ricavi': { n: 'Ricavi per vendite e prestazioni', e: 'E.A1' }, 'r.sanitari': { n: 'Ricavi per prestazioni ai pazienti', e: 'E.A1' }, 'r.altri': { n: 'Altri ricavi', e: 'E.A5' }, 'r.bolli': { n: 'Bolli addebitati ai pazienti', e: 'E.A5' }, 'r.plus': { n: 'Plusvalenze', e: 'E.A5' }, 'r.partecipazioni': { n: 'Proventi da partecipazioni', e: 'E.C15' }, 'r.interessi': { n: 'Interessi attivi', e: 'E.C16' },
    'c.sociali': { n: 'Contributi sui dipendenti', e: 'E.B9' }, 'c.tfr': { n: 'Accantonamento TFR', e: 'E.B9' }, 'c.ammort': { n: 'Ammortamenti', e: 'E.B10' }, 'c.svalut': { n: 'Svalutazione dei crediti', e: 'E.B10' }, 'c.rimanenze': { n: 'Variazione delle rimanenze', e: 'E.B11' }, 'c.rischi': { n: 'Accantonamenti per rischi', e: 'E.B12' }, 'c.minus': { n: 'Minusvalenze', e: 'E.B14' }, 'c.imposte': { n: 'Imposte sul reddito dell’esercizio', e: 'E.20' }
  };
  const economico = k => !k.startsWith('p.') && !(k.startsWith('x.') && k[2] === 'p');
  // Voce di bilancio di un conto. I conti aggiunti dall'utente portano la voce con sé.
  function voce(k, saldo, extra = {}) {
    const p = PIANO[k] || extra[k]; if (p?.e) return p.e;
    if (p) return saldo >= 0 ? p.d : p.a;
    return NATURA[k] || 'E.B14';
  }
  // Destinazione contabile di una natura di costo.
  function contoDi(natura) { return !natura ? 'p.sospesi' : natura === 'beni' ? 'p.beni' : natura === 'contributi' ? 'p.titolare' : natura === 'imposte' || natura === 'personali' ? 'p.sospesi' : natura; }
  // Conto su cui passa il denaro: contanti in cassa, il resto sulla banca indicata (0 = principale).
  const liquidita = m => m.metodo === 'Contanti' ? 'p.cassa' : m.banca ? 'p.b' + m.banca : 'p.banca';
  // Divide il costo tra le nature in proporzione; i centesimi residui vanno alla voce maggiore.
  function ripartisci(costo, pesi) {
    const g = {}; for (const p of pesi) g[p.conto] = (g[p.conto] || 0) + p.peso;
    const v = Object.entries(g).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])), tot = C.somma(v, x => x[1]); if (!v.length) return [['p.sospesi', costo]];
    const o = v.map(([k, n]) => [k, tot ? C.tondo(costo * n / tot) : 0]); o[0][1] += costo - C.somma(o, x => x[1]); return o;
  }
  // d: { inizio, oggi, fatture, movimenti, sanitarie, cespiti, scritture, chiusure, acquisto(f), vendita(f), liquidazioni(anno) }
  // acquisto(f) -> { dovuto, ivaDebito, ivaCredito, pesi }; vendita(f) -> { dovuto, ivaDebito }
  function giornale(d, fine) {
    const out = [], nel = x => x && x.slice(0, 4) >= d.inizio && x.slice(0, 4) <= fine && !d.chiusure[x.slice(0, 4)];
    const add = (data, descr, tipo, righe, rif) => {
      if (!nel(data)) return; const g = new Map(); for (const [k, n] of righe) if (n) g.set(k, (g.get(k) || 0) + n);
      const r = [...g].filter(x => x[1]).sort((a, b) => (a[1] < 0) - (b[1] < 0)); if (r.length) out.push({ data, descr, tipo, righe: r, ...rif });
    };
    for (const f of d.fatture) {
      if (f.annullata) continue; const nome = `${/TD0[48]/.test(f.tipo) ? 'Nota di credito' : 'Fattura'} ${f.numero} ${f.controparte}`, rif = { fattura: f.id };
      if (f.verso === 'emessa') { const v = d.vendita(f); add(f.registrata, nome, 'vendita', [['p.clienti', v.dovuto], ['p.iva_debito', -v.ivaDebito], ['r.ricavi', v.ivaDebito - v.dovuto]], rif); }
      else { const a = d.acquisto(f), costo = a.dovuto + a.ivaDebito - a.ivaCredito; add(f.registrata, nome, 'acquisto', [...ripartisci(costo, a.pesi), ['p.iva_credito', a.ivaCredito], ['p.iva_debito', -a.ivaDebito], ['p.fornitori', -a.dovuto]], rif); }
    }
    // Se gli stipendi sono registrati con una scrittura, il pagamento chiude il debito e non è un secondo costo.
    const paghe = d.scritture.some(s => s.righe.includes('"p.dipendenti"') || s.righe.includes('"p.inps"'));
    // I mesi inseriti in Stipendi creano le scritture; i pagamenti chiudono quei debiti, il resto è un costo del giorno.
    const mesi = (d.paghe || []).filter(r => r.k.slice(0, 4) >= d.inizio), abb = mesi.length && !paghe ? Pg.abbina(mesi, d.movimenti).quote : null;
    for (const r of mesi) for (const [t, v] of Pg.scritture(r)) add(Pg.fineMese(r.k), `${t}, ${r.k.slice(5)}/${r.k.slice(0, 4)}`, 'stipendi', v, { paga: r.k });
    const per = new Map(d.fatture.map(f => [f.id, f])), pagato = {}, usata = {};
    for (const m of [...d.movimenti].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id)) {
      const f = per.get(m.fattura_id), e = m.verso === 'entrata', s = e ? 1 : -1, denaro = liquidita(m), rif = { movimento: m.id };
      if (f) {
        pagato[f.id] = (pagato[f.id] || 0) + m.importo; const fin = f.totale ? C.tondo(f.ritenuta * pagato[f.id] / f.totale) : 0, rit = fin - (usata[f.id] || 0); usata[f.id] = fin;
        add(m.data, m.descrizione, e ? 'incasso' : 'pagamento', [[denaro, s * (m.importo - rit)], [e ? 'p.rit_subite' : 'p.erario_rit', s * rit], [e ? 'p.clienti' : 'p.fornitori', -s * m.importo]], rif); continue;
      }
      const q = abb?.get(m.id);
      if (q) { add(m.data, m.descrizione, 'pagamento', [[denaro, -m.importo], [q.conto, q.chiuso], ['personale', q.avanza]], rif); continue; }
      const netto = m.importo - m.iva, k = !e && m.categoria === 'personale' ? (!paghe ? 'personale' : m.conto || 'p.dipendenti') : m.conto || (e ? (m.categoria === d.personali ? 'p.sospesi' : /prestazion|vendit/i.test(m.categoria) ? 'r.ricavi' : 'r.altri') : contoDi(m.categoria));
      add(m.data, m.descrizione, e ? 'incasso' : 'pagamento', [[denaro, s * m.importo], [e ? 'p.iva_debito' : 'p.iva_credito', -s * m.iva], [k, -s * netto]], { ...rif, sospeso: k === 'p.sospesi' });
    }
    for (const s of d.sanitarie) {
      const t = s.esente + s.imponibile + s.iva + s.bollo;
      add(s.data, `Fattura ${s.numero} a paziente`, 'vendita', [['p.pazienti', t], ['r.sanitari', -s.esente - s.imponibile], ['p.iva_debito', -s.iva], ['r.bolli', -s.bollo]], { sanitaria: s.id });
      if (s.incassata) add(s.incassata, `Incasso fattura ${s.numero} a paziente`, 'incasso', [[liquidita(s), t], ['p.pazienti', -t]], { sanitaria: s.id });
    }
    for (let a = +d.inizio; a <= +fine; a++) {
      if (d.chiusure[a]) continue;
      // Gli ammortamenti compaiono a esercizio finito, o alla data in cui il bene esce.
      for (const b of d.cespiti) {
        const q = C.quota(b, a), via = b.dismesso?.startsWith(String(a)), data = via ? b.dismesso : `${a}-12-31`; if (+b.data.slice(0, 4) > a) continue;
        if (via || data <= d.oggi) add(data, `Ammortamento ${b.descrizione}`, 'ammortamento', [['c.ammort', q.quota], ['p.fondo', -q.quota]], { bene: b.id });
        if (via) add(data, `Uscita del bene ${b.descrizione}`, 'dismissione', [['p.fondo', q.fondo], ['c.minus', q.residuo], ['p.beni', -b.costo]], { bene: b.id });
      }
      for (const p of d.liquidazioni(String(a))) if (p.fine <= d.oggi) add(p.fine, `Liquidazione IVA ${p.nome}`, 'iva', [['p.iva_debito', p.debito], ['p.iva_credito', -p.credito], ['interessi', p.interessi], ['p.erario_iva', p.credito - p.debito - p.interessi]]);
    }
    for (const s of d.scritture) {
      const r = JSON.parse(s.righe); add(s.data, s.descrizione, s.tipo, r, { scrittura: s.id });
      if (s.storno) add(`${+s.data.slice(0, 4) + 1}-01-01`, `Storno: ${s.descrizione}`, 'storno', r.map(([k, n]) => [k, -n]), { scrittura: s.id });
    }
    for (const [a, v] of Object.entries(d.chiusure)) if (a >= d.inizio && a <= fine) out.push(...v);
    const ord = { apertura: 0, storno: 1 }, ult = { ammortamento: 1, manuale: 0, stipendi: 0, iva: 2 };
    const chiave = x => x.data + (ord[x.tipo] ?? 5) + (ult[x.tipo] ?? 0);
    out.sort((x, y) => { const a = chiave(x), b = chiave(y); return a < b ? -1 : a > b ? 1 : 0; });
    const n = {}; return out.map(x => { const a = x.data.slice(0, 4); return { ...x, n: n[a] = (n[a] || 0) + 1 }; });
  }
  // Saldi a fine anno: patrimoniali cumulati, economici del solo anno. I risultati precedenti confluiscono negli utili a nuovo.
  function saldi(g, anno) {
    const s = {}; for (const x of g) { const a = x.data.slice(0, 4); if (a > anno) continue; for (const [k, n] of x.righe) { const c = economico(k) && a < anno ? 'p.nuovo' : k; s[c] = (s[c] || 0) + n; } }
    return s;
  }
  function bilancio(g, anno, extra) {
    const s = saldi(g, anno), voci = {}, conti = {}; let ris = 0;
    for (const [k, n] of Object.entries(s)) { if (!n) continue; const v = voce(k, n, extra), seg = v.startsWith('A.') || (v.startsWith('E.') && !/^E\.(A|C15|C16)/.test(v)) ? 1 : -1; voci[v] = (voci[v] || 0) + seg * n; (conti[v] ??= []).push([k, seg * n]); if (v.startsWith('E.')) ris -= n; }
    if (ris) voci['P.A9'] = (voci['P.A9'] || 0) + ris;
    const t = p => C.somma(Object.entries(voci).filter(x => p.test(x[0])), x => x[1]);
    return { voci, conti, risultato: ris, attivo: t(/^A\./), passivo: t(/^P\./), valore: t(/^E\.A/), costi: t(/^E\.B/), finanza: t(/^E\.C1[56]/) - t(/^E\.C17/), rettifiche: -t(/^E\.D/), imposte: t(/^E\.20/) };
  }
  // Il saldo di cassa non può mai essere negativo: restituisce il primo giorno in cui lo è.
  function cassaNegativa(g, anno) { let t = 0; const giorni = {}; for (const x of g) for (const [k, n] of x.righe) if (k === 'p.cassa') giorni[x.data] = (giorni[x.data] || 0) + n; for (const d of Object.keys(giorni).sort()) { t += giorni[d]; if (t < 0 && d.startsWith(anno)) return { data: d, saldo: t }; } return null; }
  return { ATTIVO, PASSIVO, CONTO_EC, PIANO, NATURA, economico, voce, contoDi, liquidita, giornale, saldi, bilancio, cassaNegativa };
})();
if (typeof module !== 'undefined') module.exports = Partita;
