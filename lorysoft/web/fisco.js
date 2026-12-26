// Regole fiscali dei costi: una sola tabella per percentuali, limiti e condizioni.
// Verificate a dicembre 2026. Dal 2027 il nuovo TUIR (D.Lgs. 117/2026) rinumera gli articoli:
// per questo qui non ci sono riferimenti di articolo. Le variazioni future si registrano nelle Impostazioni.
const Fisco = (() => {
  // p: % professionisti, i: % imprese, iva: % di IVA detraibile per chi la detrae (100 se assente),
  // trac: data da cui serve il pagamento tracciabile (tracI se per le imprese è diversa), estero: all'estero il contante è ammesso, fuori: non entra nel reddito dell'attività,
  // valuta: non si può decidere dalla sola natura.
  const NATURE = {
    materiali: { n: 'Materiale sanitario conto acquisti', alias: 'Materiali e farmaci', p: 100, i: 100, chi: /compositi?|anestetic|impiant[io] dental|guant|mascherin|sterilizz|disinfett|materiale (dentale|odonto|sanitario)|fres[ea]|alginat|silicon|farmac|monouso|dental/i },
    laboratorio: { n: 'Laboratorio odontotecnico', p: 100, i: 100, chi: /odontotecn|protesi|coron[ae]|allineator|manufatt|dispositiv[oi] (medic[oi] )?su misura|bite/i },
    merci: { n: 'Merci e materie prime', p: 100, i: 100 },
    personale: { n: 'Stipendi e contributi dei dipendenti', p: 100, i: 100 },
    collaboratori: { n: 'Collaboratori, consulenti e professionisti', p: 100, i: 100, chi: /consulenz|prestazion[ei] (professional|odonto|igienist)|onorar|collaborazion|elaborazione paghe|igienista|prestazion[ei] (di )?(igiene|sbianc)/i },
    familiari: { n: 'Compensi al coniuge, ai figli minori o ai genitori', p: 0, i: 0, nota: 'Il lavoro del coniuge, dei figli minori o inabili e degli ascendenti non è deducibile. Per le società di capitali valuta il caso.' },
    affitto: { n: 'Affitto e condominio dello studio o della sede', p: 100, i: 100, chi: /canone (di )?locazione|affitto|condomini/i },
    affitto_misto: { n: 'Affitto di casa usata anche per lavoro', p: 50, i: 50, iva: 0, nota: 'Vale se non hai un altro immobile nello stesso comune usato solo per lavoro.' },
    utenze: { n: 'Luce, acqua, gas dello studio o della sede', p: 100, i: 100, chi: /energia elettrica|\bluce\b|gas naturale|fornitura (di )?gas|servizio idrico|acquedotto|\bkwh\b|\bsmc\b/i },
    utenze_miste: { n: 'Luce, acqua, gas di casa usata anche per lavoro', p: 50, i: 50, iva: 0 },
    telefono: { n: 'Telefono e internet', p: 80, i: 80, chi: /telefon|smartphone|\bfibra\b|\binternet\b|traffico (voce|dati)|ricaric|\bsim\b/i },
    manutenzioni: { n: 'Riparazioni e assistenza', p: 100, i: 100, chi: /manutenzion|riparazion|assistenza tecnica|taratura|verifica periodica/i, nota: 'I lavori straordinari su immobili si deducono in più anni: in quel caso registra il costo tra i beni.' },
    assicurazioni: { n: 'Assicurazione professionale e dello studio', p: 100, i: 100, chi: /polizza|assicuraz|responsabilit[àa] civile/i },
    rifiuti: { n: 'Smaltimento rifiuti sanitari e TARI', p: 100, i: 100, chi: /rifiut|smaltiment/i },
    formazione: { n: 'Corsi, congressi ed ECM', p: 100, i: 100, chi: /\bcorso\b|congress|convegno|\becm\b|formazion|master|webinar/i, nota: 'Comprende viaggio e soggiorno collegati al corso.' },
    ordine: { n: 'Iscrizione all’Ordine e associazioni di categoria', p: 100, i: 100, chi: /quota (associativa|di iscrizione)|ordine dei medici/i },
    software: { n: 'Software e abbonamenti', p: 100, i: 100, chi: /software|licenza|abbonament|cloud|hosting|gestionale/i },
    piccoli_beni: { n: 'Attrezzature fino a 516,46 €', p: 100, i: 100, bene: true },
    cancelleria: { n: 'Cancelleria e materiale d’ufficio', p: 100, i: 100, chi: /cancelleria|toner|cartucc|\bcarta a4\b|stampat/i },
    pulizie: { n: 'Pulizie', p: 100, i: 100, chi: /pulizi/i },
    auto: { n: 'Auto: bollo, assicurazione, riparazioni', p: 20, i: 20, iva: 40, chi: /autovettur|pneumatic|tagliando|autofficin|carrozzer|\btarga\b/i, nota: 'Una sola auto per professionista. Per agenti di commercio e auto date ai dipendenti le percentuali sono diverse.' },
    carburante: { n: 'Carburante e ricariche dell’auto', p: 20, i: 20, iva: 40, trac: '2018-07-01', chi: /carburant|benzin|gasolio|\bdiesel\b|rifornimento|ricarica (auto|elettric)/i },
    noleggio_auto: { n: 'Noleggio o leasing auto', p: 20, i: 20, iva: 40, chi: /noleggio (auto|a lungo termine|veicol)|leasing auto/i, nota: 'Controlla il massimale annuo del canone: il programma non lo applica.' },
    vitto: { n: 'Ristoranti e alberghi', p: 75, i: 75, trac: '2025-06-18', estero: true, chi: /ristorant|\bpranzo\b|\bcena\b|pasti|hotel|albergo|pernottament|soggiorno|\bbar\b/i, nota: 'Se è un pranzo offerto a clienti usa “Omaggi e rappresentanza”. Per le trasferte dei dipendenti le regole sono diverse.' },
    taxi: { n: 'Taxi e noleggio con conducente', p: 100, i: 100, trac: '2025-06-18', estero: true, chi: /\btaxi\b|\bncc\b/i },
    viaggi: { n: 'Treni, aerei e altri viaggi', p: 100, i: 100, chi: /bigliett|treno|\bvolo\b|trenitalia|\bitalo\b/i },
    trasporti: { n: 'Trasporto, spedizioni e corrieri', p: 100, i: 100, chi: /(?<!document[oi] di )trasport|spedizion|corrier|affrancatur|raccomandat|recapito|\bdhl\b|\bbrt\b|bartolini|\bfedex\b|\bgls\b|\btnt\b|\bsda\b/i, nota: 'Il trasporto aggiunto a un acquisto segue il costo del bene: usa questa voce per corrieri e spedizioni a parte.' },
    rappresentanza: { n: 'Omaggi e rappresentanza', p: 100, i: 100, iva: 0, trac: '2025-06-18', tracI: '2025-01-01', nota: 'Omaggi fino a 50 € l’uno: l’IVA è detraibile, scegli il codice IVA a mano. Per le imprese il costo di questi omaggi è deducibile per intero.', chi: /omaggi|cesti natalizi|strenna|\bregal[oi]\b/i },
    pubblicita: { n: 'Pubblicità e sito web', p: 100, i: 100, chi: /pubblicit|inserzion|google ads|sito web|volantin|insegna|campagna|social/i },
    banca: { n: 'Spese bancarie e commissioni POS', p: 100, i: 100, chi: /commission|canone pos|tenuta conto|spese bancarie/i },
    interessi: { n: 'Interessi su finanziamenti dell’attività', p: 100, i: 100, nota: 'Per le società di capitali vale anche il limite legato al risultato operativo: verificalo.' },
    imu: { n: 'IMU dell’immobile strumentale', p: 100, i: 100 },
    tributi: { n: 'Bolli, diritti camerali e altri tributi deducibili', p: 100, i: 100, chi: /diritto (annuale|camerale)|marca da bollo/i },
    sanzioni: { n: 'Multe, sanzioni e interessi di ravvedimento', p: 0, i: 0, iva: 0 },
    vestiti: { n: 'Abbigliamento comune e spese personali', p: 0, i: 0, iva: 0, nota: 'Camici e divise da lavoro vanno invece tra i materiali.' },
    altro: { n: 'Altro, da valutare', p: 0, i: 0, valuta: true, nota: 'Finché non indichi una percentuale, il costo non viene dedotto.' },
    beni: { n: 'Acquisto di beni da ammortizzare', fuori: true, nota: 'Il costo si deduce negli anni: aggiungi il bene in “Beni strumentali”.' },
    contributi: { n: 'Contributi previdenziali del titolare (ENPAM, INPS)', fuori: true, nota: 'Si deducono nella dichiarazione dal reddito complessivo, non qui.' },
    imposte: { n: 'IRPEF, IRES, IVA e ritenute versate', fuori: true },
    personali: { n: 'Prelievi personali e rate di capitale dei prestiti', fuori: true }
  };
  // Codici IVA degli acquisti. d: % detraibile.
  const IVA = {
    detraibile: { n: 'IVA detraibile', d: 100 }, detr50: { n: 'IVA detraibile al 50%', d: 50 }, detr40: { n: 'IVA detraibile al 40%', d: 40 }, indetraibile: { n: 'IVA indetraibile', d: 0 },
    forfettario: { n: 'Fornitore forfettario, senza IVA', d: 0 }, esente: { n: 'Esente', d: 0 }, fuori: { n: 'Esclusa o fuori campo', d: 0 }, nonimp: { n: 'Non imponibile', d: 0 }, margine: { n: 'Regime del margine', d: 0 }, inversione: { n: 'Inversione contabile (reverse charge)', d: 0 }
  };
  // Codice IVA ricavato dalla fattura quando non è stato scelto a mano.
  function codiceIVA(riga, regimeFornitore, natura, detrae) {
    if (riga.aliquota > 0) { const d = detrae ? NATURE[natura]?.iva ?? 100 : 0; return d === 100 ? 'detraibile' : d === 50 ? 'detr50' : d === 40 ? 'detr40' : 'indetraibile'; }
    if (/^RF(19|21)$/.test(regimeFornitore) && !/^N[346]/.test(riga.natura_iva)) return 'forfettario';
    return { N3: 'nonimp', N4: 'esente', N5: 'margine', N6: 'inversione' }[riga.natura_iva.slice(0, 2)] || 'fuori';
  }
  // Rivalsa, bollo, trasporto e simili seguono la voce principale della fattura.
  const ACCESSORIE = /rivalsa|bollo|trasport|spedizion|imballo|spese (di )?incasso|contributo (integrativo|conai|raee)|arrotondament|sconto/i;
  // Per ogni riga: natura, codice IVA e provenienza. fonte vuota = da confermare.
  function associazioni(fattura, righe, mappature, detrae) {
    const mie = mappature.filter(m => m.cliente_id === fattura.cliente_id && m.fornitore && m.fornitore === fattura.controparte_codice), tutto = mie.find(m => !m.descrizione);
    const v = righe.map(r => {
      const m = r.natura ? { natura: r.natura, codice_iva: r.codice_iva, fonte: 'Solo questa fattura' } : (x => x && { ...x, fonte: x.descrizione ? 'Fornitore e descrizione' : 'Fornitore' })(mie.find(m => m.descrizione && m.descrizione === r.chiave) || tutto);
      return { r, natura: m?.natura || '', scelto: m?.codice_iva || '', fonte: m?.fonte || '' };
    });
    const proposta = x => riconosci({ descrizione: x.r.descrizione, controparte: fattura.controparte }, [])?.k || '';
    // Nella fattura di un corriere tutto è trasporto, anche il supplemento carburante.
    if (NATURE.trasporti.chi.test(fattura.controparte)) v.filter(x => !x.natura).forEach(x => { x.natura = 'trasporti'; });
    v.filter(x => !x.natura && !ACCESSORIE.test(x.r.descrizione)).forEach(x => { x.natura = proposta(x); });
    const princ = [...v].filter(x => x.natura).sort((a, b) => Math.abs(b.r.importo) - Math.abs(a.r.importo))[0];
    v.filter(x => !x.natura && ACCESSORIE.test(x.r.descrizione)).forEach(x => { x.natura = princ?.natura || proposta(x); });
    v.forEach(x => { x.auto = codiceIVA(x.r, fattura.regime_fornitore, x.natura, detrae); x.codice = x.scelto || x.auto; });
    return v;
  }
  // Arrotonda allo stesso modo importi positivi e negativi: una nota di credito annulla la fattura al centesimo.
  // Il milionesimo in più corregge i mezzi centesimi che il computer rappresenta appena sotto.
  const tondo = n => n < 0 ? -Math.round(1e-6 - n) : Math.round(n + 1e-6);
  // Divide un pagamento tra le nature di costo; la somma coincide sempre con l'importo pagato.
  // prima: quanto era già pagato. Ogni acconto è la differenza tra due totali progressivi, così alla fine non avanza neanche un centesimo.
  function dividi(fattura, ass, pagato, prima = 0) {
    const intero = parti(fattura, ass, pagato); if (!prima) return intero.filter(e => e.importo);
    const gia = new Map(parti(fattura, ass, prima).map(e => [e.natura, e])), v = parti(fattura, ass, prima + pagato).map(e => { const y = gia.get(e.natura); return { ...e, importo: e.importo - y.importo, iva: e.iva - y.iva }; });
    return (v.some(e => e.importo * pagato < 0 || Math.abs(e.iva) > Math.abs(e.importo)) ? intero : v).filter(e => e.importo);
  }
  function parti(fattura, ass, pagato) {
    const iva = x => x.r.importo * x.r.aliquota / 100, sommaIva = ass.reduce((t, x) => t + iva(x), 0), sommaLordo = ass.reduce((t, x) => t + x.r.importo + iva(x), 0), g = {};
    for (const x of ass) { const e = g[x.natura] ??= { natura: x.natura, lordo: 0, iva: 0 }; e.lordo += x.r.importo + iva(x); e.iva += iva(x) * IVA[x.codice].d / 100; }
    const out = Object.values(g), quota = fattura.totale ? pagato / fattura.totale : 0;
    out.forEach(e => { e.importo = tondo(sommaLordo ? pagato * e.lordo / sommaLordo : 0); e.iva = tondo(sommaIva ? e.iva * fattura.iva / sommaIva * quota : 0); });
    out.sort((a, b) => Math.abs(b.lordo) - Math.abs(a.lordo));
    out[0].importo += pagato - out.reduce((t, e) => t + e.importo, 0);
    return out;
  }
  // Cerca una voce per nome o per le parole che la fanno riconoscere: "corriere" trova il trasporto.
  const semplice = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function cercaVoci(q, voci) {
    const p = semplice(q).split(/[^a-z0-9]+/).filter(Boolean), nome = [], altre = []; if (!p.length) return voci;
    for (const v of voci) { const t = semplice(`${v[1]} ${NATURE[v[0]]?.alias || ''} ${NATURE[v[0]]?.o || ''}`), chi = NATURE[v[0]]?.chi;
      if (p.every(x => t.includes(x))) nome.push(v); else if (chi && (chi.test(q) || p.every(x => x.length > 2 && semplice(chi.source).includes(x)))) altre.push(v); }
    return [...nome, ...altre];
  }
  const PERSONALI = 'Versamenti personali e finanziamenti ricevuti';
  // Limiti in percentuale o in euro, modificabili per anno come le percentuali.
  const LIMITI = {
    forf_limite: { n: 'Forfettario: incassi oltre cui si esce dall’anno dopo, in euro', v: 85000 },
    forf_uscita: { n: 'Forfettario: incassi oltre cui si esce subito, in euro', v: 100000 },
    versamento_minimo: { n: 'IVA e ritenute: importo fino a cui si può rinviare il versamento, in euro', v: 100 },
    contanti_limite: { n: 'Contanti: importo da cui sono vietati, in euro', v: 5000 },
    vitto_limite: { n: 'Ristoranti e alberghi, professionisti: % dei compensi', v: 2 },
    rappresentanza_limite: { n: 'Rappresentanza, professionisti: % dei compensi', v: 1 },
    formazione_limite: { n: 'Formazione, professionisti: euro all’anno', v: 10000 },
    auto_massimale: { n: 'Costo massimo dell’auto: euro', v: 18075.99 },
    bene_soglia: { n: 'Bene deducibile subito fino a: euro', v: 516.46 },
    // anni: valori diversi per legge, ognuno dal suo anno in poi. pc: percentuale. agg: ultimo anno per cui l'importo è stato pubblicato.
    tasso_legale: { n: 'Interessi legali: % all’anno', v: .8, pc: 1, anni: { 2020: .05, 2021: .01, 2022: 1.25, 2023: 5, 2024: 2.5, 2025: 2, 2026: 1.6, 2027: 3.4 }, agg: 2027 },
    sanzione_versamento: { n: 'Versamento omesso: sanzione piena, %', v: 25, pc: 1 },
    irpef_1: { n: 'IRPEF, primo scaglione: %', v: 23, pc: 1 }, irpef_s1: { n: 'IRPEF, primo scaglione fino a: euro', v: 28000 },
    irpef_2: { n: 'IRPEF, secondo scaglione: %', v: 35, pc: 1, anni: { 2026: 33 } }, irpef_s2: { n: 'IRPEF, secondo scaglione fino a: euro', v: 50000 },
    irpef_3: { n: 'IRPEF, terzo scaglione: %', v: 43, pc: 1 },
    ires: { n: 'IRES: %', v: 24, pc: 1 }, irap: { n: 'IRAP: %', v: 3.9, pc: 1 },
    forf_imposta: { n: 'Forfettario: imposta sostitutiva, %', v: 15, pc: 1 }, forf_nuovi: { n: 'Forfettario, primi cinque anni: imposta, %', v: 5, pc: 1 },
    enpam_b: { n: 'ENPAM Quota B: aliquota intera, %', v: 19.5, pc: 1, agg: 2026 }, enpam_tetto: { n: 'ENPAM Quota B: reddito fino a cui vale l’aliquota, in euro', v: 150000, agg: 2026 },
    enpam_coperto: { n: 'ENPAM: reddito già coperto dalla Quota A, in euro', v: 10059.28, agg: 2026 },
    gs_aliquota: { n: 'INPS gestione separata: %', v: 26.07, pc: 1, agg: 2026 }, inps_massimale: { n: 'INPS: reddito massimo, in euro', v: 120607, anni: { 2026: 122295 }, agg: 2026 },
    art_aliquota: { n: 'INPS artigiani: %', v: 24, pc: 1, agg: 2026 }, com_aliquota: { n: 'INPS commercianti: %', v: 24.48, pc: 1, agg: 2026 },
    inps_minimale: { n: 'INPS artigiani e commercianti: reddito minimo, in euro', v: 18555, anni: { 2026: 18808 }, agg: 2026 }, inps_soglia: { n: 'INPS artigiani e commercianti: reddito oltre cui si paga l’1% in più, in euro', v: 55448, anni: { 2026: 56224 }, agg: 2026 }
  };
  // Coefficienti del D.M. 31/12/1988, servizi sanitari (gruppo XXI) e voci comuni d'ufficio.
  const BENI = {
    specifica: { n: 'Attrezzatura sanitaria specifica (riunito, radiografico, autoclave)', a: 12.5 },
    generica: { n: 'Attrezzatura generica e strumentario', a: 25 }, arredi: { n: 'Arredamento', a: 10 },
    ufficio: { n: 'Mobili e macchine ordinarie d’ufficio', a: 12 }, elettronica: { n: 'Computer e macchine elettroniche', a: 20 },
    auto: { n: 'Automobile', a: 25 }, altro: { n: 'Altro bene (aliquota da indicare)', a: null }
  };
  // Le modifiche registrate valgono dal loro anno in poi: gli anni passati non cambiano.
  function regola(k, anno, regole = {}) {
    let v;
    for (const a of Object.keys(regole).sort()) if (+a <= +anno && regole[a][k] !== undefined) v = regole[a][k];
    if (v !== undefined) return v;
    if (LIMITI[k]) { let b = LIMITI[k].v; for (const [a, n] of Object.entries(LIMITI[k].anni || {})) if (+a <= +anno) b = n; return b; }
    const [n, chi] = k.split('.');
    return NATURE[n]?.[chi];
  }
  const percentuale = (nat, anno, ctx) => regola(`${nat}.${ctx.prof ? 'p' : 'i'}`, anno, ctx.regole) ?? 0;
  function deducibilita(m, ctx) {
    const nat = NATURE[m.categoria];
    if (nat?.fuori) return { pct: 0, fuori: true, avviso: nat.nota };
    if (m.deducibile != null) return { pct: m.deducibile, avviso: 'Percentuale indicata a mano' };
    if (!nat) return { pct: 0, avviso: 'Natura del costo da indicare' };
    if (nat.valuta) return { pct: 0, avviso: 'Costo da valutare: indica la percentuale' };
    const dal = !ctx.prof && nat.tracI || nat.trac;
    if (dal && m.data >= dal) {
      if (m.metodo === 'Contanti') return { pct: 0, avviso: 'Pagato in contanti: non deducibile' + (nat.estero ? ' (all’estero invece sì: indica tu la percentuale)' : '') };
      if (!m.metodo) return { pct: 0, avviso: 'Indica come è stato pagato: serve un pagamento tracciabile' };
    }
    return { pct: percentuale(m.categoria, m.data.slice(0, 4), ctx) };
  }
  // Limite annuo in centesimi. I compensi sono quelli incassati nell'anno.
  function tetto(k, compensi, anno, ctx) {
    const base = Math.max(0, compensi), r = x => regola(x, anno, ctx.regole), it = n => n.toLocaleString('it-IT');
    if (k === 'rappresentanza' && !ctx.prof) {
      const M = 1e9; // 10 milioni di euro in centesimi
      return { massimo: Math.round(Math.min(base, M) * .015 + Math.min(Math.max(base - M, 0), 4 * M) * .006 + Math.max(base - 5 * M, 0) * .004), testo: '1,5% dei ricavi fino a 10 milioni, poi 0,6% e 0,4%' };
    }
    if (!ctx.prof) return null;
    if (k === 'vitto' || k === 'rappresentanza') { const l = r(k + '_limite'); return { massimo: Math.round(base * l / 100), testo: `${it(l)}% dei compensi incassati` }; }
    if (k === 'formazione') { const l = r('formazione_limite'); return { massimo: Math.round(l * 100), testo: `${it(l)} € all’anno` }; }
    return null;
  }
  // Prima le scelte già fatte per lo stesso fornitore, poi le parole della fattura.
  function riconosci(fattura, precedenti) {
    const prima = precedenti.filter(p => p.controparte === fattura.controparte && NATURE[p.categoria]).at(-1);
    if (prima) return { k: prima.categoria, perche: 'come l’ultima fattura di questo fornitore' };
    let meglio = null, punti = 0;
    for (const [k, n] of Object.entries(NATURE)) if (n.chi) {
      const g = new RegExp(n.chi.source, 'gi'), p = ((fattura.descrizione || '').match(g) || []).length * 2 + ((fattura.controparte || '').match(g) || []).length;
      if (p > punti) { punti = p; meglio = k; }
    }
    return meglio && { k: meglio, perche: 'dalle parole nella fattura' };
  }
  return { tondo, IVA, associazioni, dividi, codiceIVA, NATURE, PERSONALI, LIMITI, BENI, regola, percentuale, cercaVoci, deducibilita, tetto, riconosci };
})();
if (typeof module !== 'undefined') module.exports = Fisco;
