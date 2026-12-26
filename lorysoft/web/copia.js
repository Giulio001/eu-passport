// ---------- Copia di sicurezza ----------
// La data più recente tra copia automatica e copia scaricata a mano.
const ultimaCopia = () => [D.impostazioni.ultima_copia || '', (D.copia?.ultima || '').slice(0, 10)].sort()[1];
const quandoCopia = u => `${dt(u.slice(0, 10))} alle ${u.slice(11)}`, pesoFile = n => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`;
function bloccoCopia() {
  const k = D.copia, avv = [];
  if (k.dir && k.errore) avv.push(`<b>L’ultima copia non è riuscita.</b> ${esc(k.errore[0].toUpperCase() + k.errore.slice(1))}. ${k.ultima ? `Quella buona più recente è del ${quandoCopia(k.ultima)}.` : ''}`);
  if (k.dir && k.online) avv.push('Questa cartella si salva anche online: controlla che il servizio sia adatto ai dati dei tuoi clienti.');
  else if (k.dir && k.stesso_disco) avv.push('La cartella è sullo stesso disco del programma: se il disco si rompe perdi anche la copia. Meglio una chiavetta o un disco esterno.');
  const auto = k.dir ? `<dl class="dati"><div><dt>Stato</dt><dd>${k.errore ? '<span class="tag r">Da controllare</span>' : '<span class="tag v">Attiva</span>'}</dd></div><div><dt>Ultima copia</dt><dd>${k.ultima ? `${quandoCopia(k.ultima)}, ${pesoFile(k.dim)}` : 'Nessuna'}</dd></div><div><dt>Cartella</dt><dd style="overflow-wrap:anywhere">${esc(k.dir)}</dd></div></dl>${avv.map(x => `<p class="avviso" style="margin-top:14px">${x}</p>`).join('')}<p class="tenue" style="margin-top:14px">Il programma fa una copia al giorno, la aggiorna mentre lavori e quando premi “Chiudi programma”. Tiene le ultime 14 e una per ogni mese dell’ultimo anno.</p>`
    : '<p>Scegli una chiavetta o un disco esterno: il programma ci salva ogni giorno una copia di tutti i dati e documenti.</p>';
  return blocco('Copia automatica', auto, (k.dir ? bt('copiaOra', 'Fai una copia adesso') + bt('scegliCopia', 'Cambia cartella') + bt('apriCopie', 'Apri cartella') + bt('fermaCopia', 'Disattiva') : bt('scegliCopia', 'Attiva', '', 'primo')))
    + blocco('Copia a mano e ripristino', `<p>Puoi scaricare una copia in ogni momento. Per tornare a una copia, automatica o scaricata, usa “Ripristina una copia” e scegli il file.</p><p>Le copie contengono tutti i dati e i documenti e <b>non sono protette da password</b>: usa una chiavetta cifrata e tienila in un posto sicuro.</p><p class="tenue" style="overflow-wrap:anywhere">I dati sono in: ${esc(D.cartella)}</p>`, `<a class="bottone" href="/api/backup">Scarica copia</a>${bt('ripristina', 'Ripristina una copia')}${bt('cartella', 'Apri cartella dati')}`)
    + blocco('Reset dell’archivio', '<p>Cancella clienti, contabilità, scadenze, pratiche, compensi e documenti. Password, impostazioni, regole e nomi dei conti restano. Serve la password.</p>', D.clienti.length ? bt('azzera', 'Azzera archivio', '', 'pericolo') : '<span class="tenue">L’archivio è vuoto</span>');
}
// Avviso nella pagina Oggi: solo quando manca una copia recente fuori dal programma.
function promemoriaCopia() {
  if (!D.fatture.length && !D.movimenti.length && !D.sanitarie.length) return '';
  const k = D.copia, u = ultimaCopia(), n = u ? Tasse.giorniTra(u, oggi()) : null, scarica = '<a href="/api/backup">Scarica copia</a>';
  if (k.dir) return k.errore && (n === null || n >= 2) ? `<p class="avviso"><b>La copia automatica è ferma.</b> ${esc(k.errore[0].toUpperCase() + k.errore.slice(1))}. ${n === null ? '' : `L’ultima è di ${n} giorni fa. `}${bt('copiaOra', 'Riprova', '', 'piccolo')}</p>` : '';
  return n !== null && n < 15 ? '' : `<p class="avviso">${n === null ? 'Non hai ancora una copia di sicurezza.' : `L’ultima copia di sicurezza è di ${n} giorni fa.`} Se il computer si rompe, i dati si recuperano solo da lì. ${bt('scegliCopia', 'Attiva la copia automatica', '', 'piccolo')} oppure ${scarica}.</p>`;
}
async function formCartella() {
  const w = apriFinestra(`<form novalidate><h2>Dove salvo le copie?</h2><p>Scegli una chiavetta, un disco esterno o una cartella di rete. Il programma ci crea una cartella “Copie LorySoft”.</p><label for="cdir">Cartella scelta</label><input id="cdir" autocomplete="off" spellcheck="false" placeholder="Scegli qui sotto oppure scrivi il percorso"><div id="cel" style="margin-top:14px"></div><div class="errore" role="alert" hidden></div><div class="piede"><button type="button" data-chiudi>Annulla</button><button class="primo">Usa questa cartella</button></div></form>`);
  const i = $('#cdir', w), er = $('.errore', w), ko = t => { er.textContent = t; er.hidden = !t; if (t) er.scrollIntoView({ block: 'nearest' }); };
  const vai = async (dir, fuoco) => {
    ko(''); let v; try { v = await api('GET', 'cartelle?dir=' + encodeURIComponent(dir)); } catch (x) { return ko(x.message); } if (!w.open || !i.isConnected) return;
    i.value = v.dir; $('#cel', w).innerHTML = `${v.dir ? `<button type="button" class="piccolo" data-dir="${esc(v.su)}">Torna indietro</button>` : ''}<ul class="lista cartelle">${v.voci.map(x => `<li><button type="button" class="link" data-dir="${esc(x.percorso)}">${esc(x.nome)}</button>${x.nota ? `<small>${esc(x.nota)}</small>` : ''}</li>`).join('')}</ul>${v.voci.length ? '' : '<p class="tenue">Qui non ci sono altre cartelle: puoi usare questa.</p>'}`;
    if (fuoco) $('#cel button', w)?.focus();
  };
  $('#cel', w).addEventListener('click', e => { const b = e.target.closest('[data-dir]'); if (b) vai(b.dataset.dir, 1); }); i.addEventListener('input', () => ko(''));
  $('form', w).addEventListener('submit', async e => {
    e.preventDefault(); ko(''); const b = $('.primo', w); if (!i.value.trim()) return ko('Scegli una cartella dall’elenco.'); b.disabled = true; b.textContent = 'Preparo la prima copia…';
    try { await api('POST', 'copia', { dir: i.value.trim() }); w.close(); await ricarica('Copia automatica attiva: la prima è pronta'); } catch (x) { ko(x.message); } finally { b.disabled = false; b.textContent = 'Usa questa cartella'; }
  });
  await vai('', 0); i.focus();
}
// La copia si fa prima di chiudere: solo dopo la conferma si può staccare la chiavetta.
async function chiudiProgramma() {
  if (D.copia?.dir) chiuso('Sto chiudendo', 'Salvo la copia di sicurezza. Non staccare la chiavetta e non spegnere il computer.');
  const r = await api('POST', 'esci'), e = r?.errore_copia;
  chiuso('Programma chiuso', e ? `<b>La copia di sicurezza non è riuscita.</b> ${esc(e[0].toUpperCase() + e.slice(1))}. I dati sul computer sono salvi: alla prossima apertura il programma riprova.` : `${r?.copia ? 'La copia di sicurezza è aggiornata. ' : ''}Puoi chiudere questa scheda.`);
}
function formAzzera() {
  const n = D.clienti.length;
  modulo({ titolo: 'Azzerare l’archivio?', bottone: 'Cancella tutti i dati', intro: `Stai per cancellare ${n === 1 ? 'l’unico cliente' : `tutti i ${n} clienti`} con fatture, movimenti, scadenze, pratiche, compensi e documenti. Le impostazioni restano. Prima il programma mette da parte una copia completa, così puoi tornare indietro.`,
    campi: [{ k: 'password', l: 'Scrivi la tua password per confermare', t: 'password', req: true, largo: true }],
    async salva(v) {
      const r = await api('POST', 'azzera', { password: v.password }); scritto = false; finestra().close(); vista = { p: 'impostazioni' }; await ricarica();
      apriFinestra(`<div class="dentro"><h2>Archivio azzerato</h2><p>I dati di prima sono in questo file, nella cartella dei dati:</p><p style="overflow-wrap:anywhere"><b>${esc(r.copia)}</b></p><p>Per tornare indietro usa “Ripristina una copia” e scegli quel file. Contiene tutti i dati senza protezione: se non ti serve più, cancellalo.</p>${r.rimasti ? `<p class="avviso">${r.rimasti === 1 ? 'Un documento era aperto e non si è cancellato' : `${r.rimasti} documenti erano aperti e non si sono cancellati`}: chiudi i programmi che li usano ed eliminali dalla cartella “documenti”.</p>` : ''}<div class="piede"><button data-az="cartella">Apri cartella dati</button><button class="primo" data-chiudi>Ho capito</button></div></div>`);
    } });
  $('.primo', finestra()).classList.add('rosso');
}
Object.assign(azioni, {
  azzera: formAzzera,
  scegliCopia: formCartella, apriCopie: () => api('POST', 'cartella?copie=1'), esci: chiudiProgramma,
  copiaOra: async () => { messaggio('Preparo la copia…'); try { await api('POST', 'copia/ora'); } catch (x) { await ricarica(); throw x; } await ricarica('Copia fatta'); },
  fermaCopia: () => conferma('Disattivare la copia automatica?', 'Le copie già fatte restano nella cartella. Da ora dovrai scaricarle tu.', 'Disattiva', async () => { await api('POST', 'copia', { dir: '' }); finestra().close(); await ricarica('Copia automatica disattivata'); })
});
