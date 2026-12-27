'use strict';
// ---------- Scadenze a calendario ----------
// Il modo scelto resta anche dopo aver chiuso il programma.
const memLocale = { leggi: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, scrivi(k, v) { try { localStorage.setItem(k, v); } catch { /* senza memoria vale la vista a elenco */ } } };
let modoScad = memLocale.leggi('scadenze');
const GIORNI = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
const ultimoDel = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
// Settimane del mese, dal lunedì: null sono i giorni degli altri mesi.
function settimane(m) {
  const n = ultimoDel(m), vuoti = (new Date(m + '-01T00:00:00Z').getUTCDay() + 6) % 7, v = [...Array(vuoti).fill(null), ...Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)];
  while (v.length % 7) v.push(null); return Array.from({ length: v.length / 7 }, (_, i) => v.slice(i * 7, i * 7 + 7));
}
const scadViste = d => D.scadenze.filter(s => s.data.startsWith(d) && (vista.fatte || !s.fatta) && !cl(s.cliente_id).archiviato && (!vista.q || (s.titolo + cl(s.cliente_id).nome).toLowerCase().includes(vista.q.toLowerCase()))).sort(perData);
const statoScad = s => s.fatta ? ['fatta', 'fatta'] : s.data < oggi() ? ['tardi', 'in ritardo'] : ['', 'da fare'];
function calendario() {
  const m = vista.m, v = scadViste(m), MAX = 3, g = {}; for (const s of v) (g[s.data] ??= []).push(s);
  const voce = s => { const [k, t] = statoScad(s), n = cl(s.cliente_id).nome, tt = `${s.titolo}, ${n}${s.importo ? `, ${euro(s.importo)}` : ''}: ${t}`; return `<button class="voce ${k}" data-az="scadenza" data-id="${s.id}" title="${esc(tt)}" aria-label="${esc(tt)}"><b>${esc(s.titolo)}</b><span>${esc(n)}</span></button>`; };
  const cella = d => { if (!d) return '<td class="fuori"></td>'; const x = g[d] || [], festa = C.lavorativo(d) !== d, n = +d.slice(8), nome = `${n} ${MESI[+d.slice(5, 7) - 1]}`, vis = x.length > MAX ? x.slice(0, MAX - 1) : x;
    return `<td class="${[festa && 'festa', d === oggi() && 'oggi', !x.length && 'libero'].filter(Boolean).join(' ')}"${d === oggi() ? ' aria-current="date"' : ''}><button class="num-g" data-az="scadIl" data-id="${d}" aria-label="Aggiungi una scadenza il ${nome}" title="Aggiungi una scadenza">${n}</button>${vis.map(voce).join('')}${x.length > vis.length ? bt('scadGiorno', `Altre ${x.length - vis.length}`, d, 'link altre') : ''}</td>`; };
  const aperte = v.filter(s => !s.fatta), tardi = aperte.filter(s => s.data < oggi()).length, imp = C.somma(aperte, s => s.importo || 0);
  return `<p class="tenue" role="status">${aperte.length ? `${aperte.length === 1 ? 'Una scadenza aperta' : aperte.length + ' scadenze aperte'}${tardi ? `, ${tardi} in ritardo` : ''}${imp ? `, importi per ${euro(imp)}` : ''}.` : `Nessuna scadenza aperta a ${MESI[+m.slice(5) - 1]} ${m.slice(0, 4)}.`}</p>`
    + `<table class="cal"><caption class="nascosto">Scadenze di ${MESI[+m.slice(5) - 1]} ${m.slice(0, 4)}</caption><thead><tr>${GIORNI.map(x => `<th scope="col"><abbr title="${x}">${x.slice(0, 3)}</abbr></th>`).join('')}</tr></thead><tbody>${settimane(m).map(w => `<tr>${w.map(cella).join('')}</tr>`).join('')}</tbody></table>`;
}
pagine.scadenze = function () {
  vista.anno ??= oggi().slice(0, 4); const cal = modoScad === 'mese';
  if (cal && (vista.m || '').slice(0, 4) !== String(vista.anno)) vista.m = `${vista.anno}-${String(vista.anno) === oggi().slice(0, 4) ? oggi().slice(5, 7) : '01'}`;
  const m = vista.m, modi = `<div class="azioni modi" role="group" aria-label="Come vedere le scadenze">${[['', 'Elenco'], ['mese', 'Calendario']].map(([k, t]) => `<button data-az="scadModo" data-id="${k}" aria-pressed="${modoScad === k}">${t}</button>`).join('')}</div>`;
  const quando = cal ? `<div class="azioni cambiames">${`<button data-az="scadMese" data-id="-1" aria-label="Mese prima">‹</button>`}<h2 aria-live="polite">${maiusc(MESI[+m.slice(5) - 1])} ${m.slice(0, 4)}</h2><button data-az="scadMese" data-id="1" aria-label="Mese dopo">›</button>${m === oggi().slice(0, 7) ? '' : bt('scadMese', 'Torna a oggi', '0')}</div>` : sceltaAnno(anni(D.scadenze.map(s => s.data)));
  return testa('Scadenze', (D.scadenze.length ? bt('xlsScadenze', 'Esporta in Excel') : '') + bt('nuovaScadenza', 'Aggiungi') + bt('proponi', 'Crea le scadenze dell’anno', '', 'primo'))
    + `<section class="blocco"><div class="testa filtri"><div class="azioni">${modi}${quando}<label>Cerca <input type="search" data-filtro="q" value="${esc(vista.q)}" placeholder="IMU, 730, cliente…"></label></div><label class="spunta"><input type="checkbox" data-filtro="fatte" ${vista.fatte ? 'checked' : ''}> Mostra anche quelle fatte</label></div>${cal ? calendario() : tabScadenze(scadViste(String(vista.anno)), true, `Nessuna scadenza aperta nel ${vista.anno}.`)}</section>`;
};
Object.assign(azioni, {
  scadModo: k => { modoScad = k; memLocale.scrivi('scadenze', k); delete vista.m; disegna(); },
  scadMese: n => { vista.m = +n ? C.piuMesi(vista.m + '-01', +n).slice(0, 7) : oggi().slice(0, 7); vista.anno = vista.m.slice(0, 4); disegna(); },
  scadIl: d => formScadenza(null, '', d),
  scadGiorno: d => { const w = apriFinestra(`<div class="dentro"><h2>Scadenze del ${dt(d)}</h2>${tabScadenze(scadViste(d), true, 'Nessuna scadenza.')}<div class="piede">${bt('scadIl', 'Aggiungi', d)}<button class="primo" data-chiudi>Chiudi</button></div></div>`); w.classList.add('larga'); w.addEventListener('close', () => w.classList.remove('larga'), { once: true }); }
});
