// Ravvedimento e stima delle imposte: calcoli puri, importi in centesimi interi. Aliquote e importi annuali sono in fisco.js.
const Tasse = (() => {
  const nodo = typeof module !== 'undefined', F = nodo ? require('./fisco.js') : Fisco, C = nodo ? require('./calcoli.js') : Calcoli;
  const giorniTra = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), E = (k, a, r) => Math.round(F.regola(k, a, r) * 100), T = Math.round;

  // ---------- Ravvedimento ----------
  // cod: tributo, s: codice della sanzione, i: codice degli interessi (vuoto = si sommano al tributo), t: dichiarazione da cui dipende la riduzione.
  const TRIBUTI = {
    rit: { n: 'Ritenute di professionisti e fornitori', cod: '1040', s: '8948', t: '770', mese: 1 }, dip: { n: 'Ritenute sugli stipendi', cod: '1001', s: '8947', t: '770', mese: 1 },
    ivam: { n: 'IVA mensile', cod: '6001', s: '8904', i: '1991', t: 'IVA' }, ivat: { n: 'IVA trimestrale', cod: '6031', s: '8904', i: '1991', t: 'IVA' }, ivas: { n: 'IVA, saldo annuale', cod: '6099', s: '8904', i: '1991', t: 'IVA' }, ivaa: { n: 'IVA, acconto di dicembre', cod: '6013', s: '8904', i: '1991', t: 'IVA' },
    irpef: { n: 'IRPEF, saldo', cod: '4001', s: '8901', i: '1989', t: 'Redditi', giu: 1 }, irpef1: { n: 'IRPEF, primo acconto', cod: '4033', s: '8901', i: '1989', t: 'Redditi', giu: 1 }, irpef2: { n: 'IRPEF, secondo acconto', cod: '4034', s: '8901', i: '1989', t: 'Redditi' },
    addr: { n: 'Addizionale regionale', cod: '3801', s: '8902', i: '1994', t: 'Redditi', giu: 1 }, addc: { n: 'Addizionale comunale, saldo', cod: '3844', s: '8926', i: '1998', t: 'Redditi', giu: 1 },
    forf: { n: 'Imposta sostitutiva forfettari, saldo', cod: '1792', s: '8944', i: '1944', t: 'Redditi', giu: 1 }, forf1: { n: 'Imposta sostitutiva forfettari, primo acconto', cod: '1790', s: '8944', i: '1944', t: 'Redditi', giu: 1 }, forf2: { n: 'Imposta sostitutiva forfettari, secondo acconto', cod: '1791', s: '8944', i: '1944', t: 'Redditi' },
    ires: { n: 'IRES, saldo', cod: '2003', s: '8918', i: '1990', t: 'Redditi', giu: 1 }, ires1: { n: 'IRES, primo acconto', cod: '2001', s: '8918', i: '1990', t: 'Redditi', giu: 1 }, ires2: { n: 'IRES, secondo acconto', cod: '2002', s: '8918', i: '1990', t: 'Redditi' },
    irap: { n: 'IRAP, saldo', cod: '3800', s: '8907', i: '1993', t: 'IRAP', giu: 1 }, irap1: { n: 'IRAP, primo acconto', cod: '3812', s: '8907', i: '1993', t: 'IRAP', giu: 1 }, irap2: { n: 'IRAP, secondo acconto', cod: '3813', s: '8907', i: '1993', t: 'IRAP' },
    imu: { n: 'IMU', cod: '3918', s: '', t: '' }
  };
  const DAL = '2024-09-01';
  // Fine del periodo con riduzione a un ottavo: la dichiarazione dell'anno della violazione, oppure un anno.
  const termine = (k, scadenza) => { const t = TRIBUTI[k].t, a = +scadenza.slice(0, 4) + 1; return !t ? C.lavorativo(C.piuMesi(scadenza, 12)) : C.lavorativo(t === 'IVA' ? `${a}-04-30` : `${a}-10-31`); };
  function interessi(importo, da, a, regole) {
    const v = []; let i = da;
    // Il primo giorno di interessi è quello dopo: dal 31 dicembre si passa al tasso dell'anno nuovo.
    while (i < a) { const y = i.endsWith('-12-31') ? String(+i.slice(0, 4) + 1) : i.slice(0, 4), f = a.slice(0, 4) === y ? a : `${y}-12-31`, g = giorniTra(i, f), tasso = F.regola('tasso_legale', y, regole); v.push({ anno: y, giorni: g, tasso, importo: T(importo * tasso * g / 36500) }); i = f; }
    return v;
  }
  function ravvedimento({ k, importo, scadenza, pagamento, regole = {} }) {
    const giorni = giorniTra(scadenza, pagamento), fine = termine(k, scadenza);
    if (scadenza < DAL) return { vecchio: true, giorni }; if (giorni <= 0) return { giorni, puntuale: true };
    // Fino a 90 giorni la sanzione si dimezza; fino a 14 vale un quindicesimo per ogni giorno.
    const p = F.regola('sanzione_versamento', scadenza.slice(0, 4), regole), [perc, nome] = giorni <= 14 ? [p / 2 / 15 * giorni / 10, 'a un decimo, con un quindicesimo per ogni giorno (entro 14 giorni)'] : giorni <= 30 ? [p / 20, 'a un decimo (entro 30 giorni)'] : giorni <= 90 ? [p / 18, 'a un nono (entro 90 giorni)'] : pagamento <= fine ? [p / 8, 'a un ottavo (oltre 90 giorni)'] : [p / 7, 'a un settimo (oltre il termine della dichiarazione)'];
    const int = interessi(importo, scadenza, pagamento, regole), sanzione = T(importo * perc / 100), totInt = C.somma(int, x => x.importo);
    // Saldo e primo acconto di giugno: entro 30 giorni basta la maggiorazione, senza ravvedimento.
    const luglio = TRIBUTI[k].giu && /-(06-30|07-0[12])$/.test(scadenza) && giorni <= 30;
    return { giorni, fine, perc, nome, sanzione, int, interessi: totInt, totale: importo + sanzione + totInt, luglio: luglio ? T(importo * .004) : 0 };
  }
  // Righe del modello F24. rif: mese o rata, anno: anno di riferimento.
  function righeF24(k, importo, r, { cod, rif = '', anno }) {
    const t = TRIBUTI[k], sez = k === 'imu' ? 'IMU e altri tributi locali' : /^(irap|add)/.test(k) ? (k === 'addc' ? 'IMU e altri tributi locali' : 'Regioni') : 'Erario', c = cod || t.cod;
    if (!t.s) return [{ sez, cod: c, rif: 'Casella Ravv.', anno, importo: r.totale, n: `${t.n}, con sanzione e interessi` }];
    return [{ sez, cod: c, rif, anno, importo: importo + (t.i ? 0 : r.interessi), n: t.n + (t.i ? '' : ', con interessi') }, ...(t.i && r.interessi ? [{ sez, cod: t.i, rif: '', anno, importo: r.interessi, n: 'Interessi' }] : []), ...(r.sanzione ? [{ sez, cod: t.s, rif: t.mese ? rif : '', anno, importo: r.sanzione, n: 'Sanzione ridotta' }] : [])];
  }

  // Codice, periodo e anno di riferimento proposti a partire dalla scadenza mancata.
  function riferimenti(k, scadenza) {
    const a = +scadenza.slice(0, 4), m = +scadenza.slice(5, 7), pm = m === 1 ? 12 : m - 1, pa = m === 1 ? a - 1 : a, due = n => String(n).padStart(2, '0'), cod = TRIBUTI[k].cod;
    if (TRIBUTI[k].mese) return { cod, rif: '00' + due(pm), anno: String(pa) };
    if (k === 'ivam') return { cod: '60' + due(pm), rif: '', anno: String(pa) };
    if (k === 'ivat') return { cod: m <= 6 ? '6031' : m <= 9 ? '6032' : '6033', rif: '', anno: String(a) };
    if (/^(addr|irap)/.test(k)) return { cod, rif: 'Codice regione', anno: String(/1|2/.test(k) ? a : a - 1) };
    if (k === 'addc') return { cod, rif: 'Codice comune', anno: String(a - 1) };
    if (k === 'ivas' || /^(irpef|forf|ires)$/.test(k)) return { cod, rif: '0101', anno: String(a - 1) };
    return { cod, rif: TRIBUTI[k].giu ? '0101' : '', anno: String(a) };
  }

  // ---------- Stima ----------
  function irpef(imponibile, anno, regole) {
    const b = [[E('irpef_s1', anno, regole), 'irpef_1'], [E('irpef_s2', anno, regole), 'irpef_2'], [Infinity, 'irpef_3']]; let da = 0, t = 0;
    for (const [a, k] of b) { if (imponibile > da) t += (Math.min(imponibile, a) - da) * F.regola(k, anno, regole) / 100; da = Math.max(da, a); }
    return T(t);
  }
  // Detrazione per lavoro autonomo e impresa minore, in base al reddito complessivo.
  function detrazione(reddito) {
    // 500 + 765 × (28.000 − reddito) / 22.500 e 500 × (50.000 − reddito) / 22.000, scritte in centesimi per non perdere arrotondamenti.
    const x = Math.max(0, reddito), d = x <= 550000 ? 126500 : x <= 2800000 ? 50000 + (2800000 - x) * 34 / 1000 : x <= 5000000 ? (5000000 - x) / 44 : 0;
    return T(d) + (x > 1100000 && x <= 1700000 ? 5000 : 0);
  }
  const CASSE = { '': 'Nessuna o da indicare', enpam: 'ENPAM Quota B, aliquota intera', enpam_meta: 'ENPAM Quota B, aliquota ridotta a metà', enpam_2: 'ENPAM Quota B, aliquota 2%', gs: 'INPS gestione separata', art: 'INPS artigiani', com: 'INPS commercianti', altra: 'Altra cassa: importo a mano' };
  // Contributi che maturano sul reddito dell'anno. fissi: minimo già dovuto a rate durante l'anno.
  function contributi(cassa, reddito, anno, regole, { rid35 = false, mano = 0 } = {}) {
    const r = Math.max(0, reddito), pc = k => F.regola(k, anno, regole) / 100, e = k => E(k, anno, regole);
    if (cassa === 'altra') return { totale: mano, fissi: 0, saldo: mano };
    if (/^enpam/.test(cassa)) { const base = Math.max(0, r - e('enpam_coperto')), q = cassa === 'enpam' ? pc('enpam_b') : cassa === 'enpam_meta' ? pc('enpam_b') / 2 : .02, tetto = e('enpam_tetto'), s = T(Math.min(base, tetto) * q + Math.max(0, base - tetto) * .01); return { totale: s, fissi: 0, saldo: s }; }
    if (cassa === 'gs') { const s = T(Math.min(r, e('inps_massimale')) * pc('gs_aliquota')); return { totale: s, fissi: 0, saldo: s }; }
    if (cassa === 'art' || cassa === 'com') {
      const q = pc(cassa + '_aliquota'), min = e('inps_minimale'), so = e('inps_soglia'), max = e('inps_massimale'), k = rid35 ? .65 : 1;
      const fissi = T(min * q * k) + 744, oltre = T((Math.max(0, Math.min(r, so) - min) * q + Math.max(0, Math.min(r, max) - so) * (q + .01)) * k); return { totale: fissi + oltre, fissi, saldo: oltre };
    }
    return { totale: 0, fissi: 0, saldo: 0 };
  }
  // Acconti dell'anno dopo. min: imposta fino a cui non si pagano; se la prima rata non supera 103 euro si versa tutto a novembre.
  function acconti(imposta, meta, min = 5165) { if (imposta <= min) return { prima: 0, seconda: 0 }; const p = T(imposta * (meta ? .5 : .4)); return p <= 10300 ? { prima: 0, seconda: imposta } : { prima: p, seconda: imposta - p }; }
  function deduzioneIrap(base, capitali) { const i = [18075991, 18083991, 18091991, 18099991].findIndex(x => base <= x); return i < 0 ? 0 : (capitali ? [8000, 6000, 4000, 2000] : [13000, 9750, 6500, 3250])[i] * 100; }

  // d: { tipo: 'persona' | 'forfettario' | 'societa_persone' | 'societa_capitali', anno, reddito, incassi, versati (contributi pagati nell'anno), ritenute, ... scelte del cliente }
  function stima(d) {
    const { tipo, anno, regole = {} } = d, n = k => d[k] || 0, righe = [], voce = (t, i, x = {}) => { righe.push({ t, i, ...x }); return i; }, out = { righe, imposte: [], scad: [] };
    const meta = d.meta !== false, dopo = +anno + 1, imposta = (k, t, dovuta, subite, versati, min) => { const netta = dovuta - subite, a = acconti(Math.max(0, netta), meta, min), x = { k, t, dovuta, subite, versati, saldo: netta - versati, ...a }; out.imposte.push(x); return x; };
    let contr = { totale: 0, fissi: 0, saldo: 0 };
    if (tipo === 'forfettario') {
      const lordo = T(n('incassi') * (d.coefficiente ?? 78) / 100); voce('Incassi dell’anno', n('incassi')); voce(`Reddito con coefficiente ${String(d.coefficiente ?? 78).replace('.', ',')}%`, lordo);
      contr = contributi(d.cassa, lordo, anno, regole, d); voce('Contributi pagati nell’anno', -n('versati')); const imp = Math.max(0, lordo - n('versati')), k = d.nuovo ? 'forf_nuovi' : 'forf_imposta'; voce('Reddito imponibile', imp, { tot: 1 }); out.reddito = lordo;
      imposta('forf', `Imposta sostitutiva ${String(F.regola(k, anno, regole)).replace('.', ',')}%`, T(imp * F.regola(k, anno, regole) / 100), n('ritenute'), n('acconti'));
    } else if (tipo === 'persona') {
      const att = d.perdite ? n('reddito') : Math.max(0, n('reddito')); voce('Reddito dell’attività', att); if (n('altri')) voce('Altri redditi', n('altri')); contr = contributi(d.cassa, att, anno, regole, d);
      const comp = att + n('altri'); voce('Contributi pagati nell’anno', -n('versati')); if (n('oneri')) voce('Altri oneri deducibili', -n('oneri')); const imp = Math.max(0, comp - n('versati') - n('oneri')); voce('Reddito imponibile', imp, { tot: 1 }); out.reddito = att;
      const lorda = irpef(imp, anno, regole), det = d.nodetr || att <= 0 ? 0 : detrazione(comp); voce('IRPEF lorda', lorda); if (det) voce('Detrazione per lavoro autonomo', -det); if (n('detrazioni')) voce('Altre detrazioni', -n('detrazioni')); const netta = Math.max(0, lorda - det - n('detrazioni')); voce('IRPEF netta', netta, { tot: 1 });
      imposta('irpef', 'IRPEF', netta, n('ritenute'), n('acconti'));
      const reg = netta ? T(imp * n('regionale') / 100) : 0, com = netta ? T(imp * n('comunale') / 100) : 0; out.imposte.push({ k: 'add', t: 'Addizionali regionale e comunale', dovuta: reg + com, subite: 0, versati: n('accomunale'), saldo: reg + com - n('accomunale'), prima: T(com * .3), seconda: 0 });
    } else {
      const cap = tipo === 'societa_capitali', rie = n('reddito') + n('riprese') + n('variazioni'); voce('Risultato prima delle imposte', n('reddito')); if (n('riprese')) voce('Costi non deducibili trovati dal programma', n('riprese')); if (n('variazioni')) voce('Altre variazioni fiscali', n('variazioni')); voce(cap ? 'Reddito imponibile' : 'Reddito da dividere tra i soci', rie, { tot: 1 }); out.reddito = rie;
      if (cap) imposta('ires', `IRES ${String(F.regola('ires', anno, regole)).replace('.', ',')}%`, T(Math.max(0, rie) * F.regola('ires', anno, regole) / 100), n('ritenute'), n('acconti'), 2066);
      if (!d.noirap) { const l = rie + n('interessi') + n('irapvar'), b = Math.max(0, l - deduzioneIrap(l, cap)); voce('Base IRAP, dopo la deduzione forfettaria', b); imposta('irap', `IRAP ${String(F.regola('irap', anno, regole)).replace('.', ',')}%`, T(b * F.regola('irap', anno, regole) / 100), 0, n('accirap'), cap ? 2066 : 5165); }
    }
    out.contributi = contr; const s = f => C.somma(out.imposte, f), cs = contr.saldo - n('acccontr'); out.saldoContr = cs;
    out.dovuto = s(x => x.dovuta) + contr.totale; out.manca = s(x => x.saldo) + cs; out.versato = s(x => x.subite + x.versati) + n('acccontr');
    // Calendario dell'anno dopo: saldi, primi acconti e seconde rate. I contributi fissi seguono le loro rate.
    const giu = C.lavorativo(`${dopo}-06-30`), nov = C.lavorativo(`${dopo}-11-30`), add = (data, t, i) => { if (i) out.scad.push({ data, t, i }); };
    for (const x of out.imposte) { add(giu, `${x.t}: saldo ${anno}`, x.saldo); add(giu, `${x.t}: primo acconto ${dopo}`, x.prima); add(nov, `${x.t}: ${x.prima ? 'secondo' : 'unico'} acconto ${dopo}`, x.seconda); }
    if (/^enpam/.test(d.cassa || '')) add(`${dopo}-10-31`, `ENPAM Quota B ${anno}`, cs); else if (contr.saldo || cs) {
      add(giu, `Contributi: saldo ${anno}`, cs); if (d.cassa === 'gs') { const a = T(contr.saldo * .4); add(giu, `Contributi: primo acconto ${dopo}`, a); add(nov, `Contributi: secondo acconto ${dopo}`, a); } else if (d.cassa !== 'altra') { const a = T(contr.saldo / 2); add(giu, `Contributi: primo acconto ${dopo}`, a); add(nov, `Contributi: secondo acconto ${dopo}`, contr.saldo - a); }
    }
    out.scad.sort((x, y) => x.data < y.data ? -1 : x.data > y.data ? 1 : 0); return out;
  }
  // Proiezione a fine anno: entrate e costi crescono in proporzione ai giorni, gli ammortamenti sono già annuali.
  const proietta = (n, anno, oggi) => oggi.slice(0, 4) !== String(anno) ? n : T(n * 365 / Math.max(1, giorniTra(`${anno}-01-01`, oggi) + 1));
  return { TRIBUTI, CASSE, giorniTra, termine, interessi, ravvedimento, righeF24, riferimenti, irpef, detrazione, contributi, acconti, deduzioneIrap, stima, proietta };
})();
if (typeof module !== 'undefined') module.exports = Tasse;
