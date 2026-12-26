// Apertura: il nome si alza dalla riga del totale, la doppia riga lo chiude,
// poi il fondo verde si restringe fino a diventare l'icona della pagina.
(() => {
  const tela = document.getElementById('apertura'), lettere = ['M13.7 150V9.1H43.2V127.2H118.8V150Z',
    'M237.4 95.8Q237.4 122.1 222.8 137.1Q208.2 152 182.4 152Q157.1 152 142.7 137Q128.3 122 128.3 95.8Q128.3 69.7 142.7 54.7Q157.1 39.8 183 39.8Q209.5 39.8 223.5 54.2Q237.4 68.7 237.4 95.8ZM208 95.8Q208 76.5 201.7 67.8Q195.4 59.1 183.4 59.1Q157.8 59.1 157.8 95.8Q157.8 113.9 164.1 123.4Q170.3 132.8 182.1 132.8Q208 132.8 208 95.8Z',
    'M256.1 150V67.2Q256.1 58.3 255.9 52.3Q255.6 46.4 255.3 41.8H282.1Q282.4 43.6 282.9 52.7Q283.4 61.9 283.4 64.9H283.8Q287.9 53.5 291.1 48.8Q294.3 44.2 298.7 41.9Q303.1 39.7 309.7 39.7Q315.1 39.7 318.4 41.2V64.7Q311.6 63.2 306.4 63.2Q295.9 63.2 290.1 71.7Q284.2 80.2 284.2 96.9V150Z',
    'M346.2 192.5Q336.1 192.5 328.5 191.2V171.2Q333.8 172 338.2 172Q344.2 172 348.2 170.1Q352.1 168.2 355.2 163.8Q358.4 159.4 362.3 148.9L319.5 41.8H349.2L366.2 92.5Q370.2 103.4 376.3 125.9L378.8 116.4L385.3 92.9L401.3 41.8H430.7L387.9 155.7Q379.3 176.5 370.1 184.5Q360.8 192.5 346.2 192.5Z',
    'M556.8 109.4Q556.8 130.1 541.5 141.1Q526.1 152 496.4 152Q469.3 152 453.9 142.4Q438.5 132.8 434.1 113.3L462.6 108.6Q465.5 119.8 473.9 124.8Q482.3 129.9 497.2 129.9Q528.1 129.9 528.1 111.1Q528.1 105.1 524.5 101.2Q521 97.3 514.5 94.7Q508.1 92.1 489.8 88.4Q474 84.7 467.8 82.5Q461.6 80.2 456.6 77.2Q451.6 74.1 448.1 69.8Q444.6 65.5 442.7 59.7Q440.7 53.9 440.7 46.4Q440.7 27.3 455.1 17.1Q469.4 7 496.8 7Q523 7 536.2 15.2Q549.3 23.4 553.1 42.3L524.5 46.2Q522.3 37.1 515.6 32.5Q508.8 27.9 496.2 27.9Q469.4 27.9 469.4 44.7Q469.4 50.2 472.2 53.7Q475.1 57.2 480.7 59.6Q486.3 62.1 503.4 65.8Q523.7 70.1 532.5 73.8Q541.2 77.4 546.3 82.2Q551.4 87.1 554.1 93.8Q556.8 100.6 556.8 109.4Z',
    'M678.3 95.8Q678.3 122.1 663.7 137.1Q649.1 152 623.3 152Q598 152 583.6 137Q569.2 122 569.2 95.8Q569.2 69.7 583.6 54.7Q598 39.8 623.9 39.8Q650.4 39.8 664.4 54.2Q678.3 68.7 678.3 95.8ZM648.9 95.8Q648.9 76.5 642.6 67.8Q636.3 59.1 624.3 59.1Q598.7 59.1 598.7 95.8Q598.7 113.9 605 123.4Q611.2 132.8 623 132.8Q648.9 132.8 648.9 95.8Z',
    'M730 60.8V150H702V60.8H686.2V41.8H702V30.5Q702 15.8 709.8 8.7Q717.6 1.6 733.5 1.6Q741.4 1.6 751.3 3.2V21.3Q747.2 20.4 743.1 20.4Q735.9 20.4 733 23.2Q730 26.1 730 33.3V41.8H751.3V60.8Z',
    'M789.3 151.8Q776.9 151.8 770.2 145.1Q763.5 138.3 763.5 124.6V60.8H749.8V41.8H764.9L773.7 16.4H791.3V41.8H811.8V60.8H791.3V117Q791.3 124.9 794.3 128.7Q797.3 132.4 803.6 132.4Q806.9 132.4 813 131V148.4Q802.6 151.8 789.3 151.8Z'];
  let vista = false;
  try { vista = !!sessionStorage.getItem('apertura'); sessionStorage.setItem('apertura', '1'); } catch { /* memoria del browser non disponibile */ }
  if (vista || document.hidden || !tela.animate) { tela.remove(); return; }
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches, aspetta = ms => new Promise(r => setTimeout(r, ms));
  tela.innerHTML = `<div class="nome"><div class="lettere">${lettere.map(d => `<svg viewBox="0 0 816 196"><path d="${d}"/></svg>`).join('')}</div><i></i><i></i></div>`;
  const nome = tela.firstChild, molle = 'cubic-bezier(.16,1,.3,1)';
  if (!calmo) {
    nome.querySelectorAll('svg').forEach((s, i) => s.animate({ transform: ['translateY(102%)', 'none'] }, { duration: 900, delay: 120 + i * 48, easing: molle, fill: 'backwards' }));
    nome.querySelectorAll('i').forEach((r, i) => r.animate({ transform: ['scaleX(0)', 'none'] }, { duration: 760, delay: 640 + i * 110, easing: 'cubic-bezier(.65,0,.2,1)', fill: 'backwards' }));
  }
  // Un tasto o un clic salta l'attesa; i tasti arrivano comunque alla password.
  const salta = new Promise(r => { addEventListener('keydown', r, { once: true }); tela.addEventListener('pointerdown', r, { once: true }); });
  const icona = () => document.querySelector('#pagina .logo, #menu:not([hidden]) img');
  const pronta = async () => { for (let i = 0; i < 400 && !document.getElementById('pagina').childElementCount; i++) await aspetta(25); };
  (async () => {
    await Promise.all([pronta(), Promise.race([aspetta(calmo ? 700 : 1900), salta])]);
    const img = icona(), q = img && img.getBoundingClientRect();
    if (calmo || !q || !q.width) { await tela.animate({ opacity: [1, 0] }, { duration: 200, fill: 'forwards' }).finished; return; }
    const segno = img.cloneNode();
    segno.removeAttribute('class'); segno.style.cssText = `position:absolute;margin:0;left:${q.left}px;top:${q.top}px;width:${q.width}px;height:${q.height}px`;
    tela.append(segno); await segno.decode().catch(() => {});
    const durata = 820, L = tela.clientWidth, H = tela.clientHeight;
    nome.animate({ opacity: [1, 0], transform: ['none', 'scale(.94)'] }, { duration: 220, easing: 'ease-out', fill: 'forwards' });
    // "LS" parte grande al centro e segue il riquadro fino al suo posto.
    const grande = Math.min(220, L * .4), corsa = { duration: durata, easing: 'cubic-bezier(.7,0,.15,1)', fill: 'both' };
    segno.animate({ opacity: [0, 1] }, { duration: 240, delay: 130, fill: 'both' });
    segno.animate({ transform: [`translate(${L / 2 - q.left - q.width / 2}px,${H / 2 - q.top - q.height / 2}px) scale(${grande / q.width})`, 'none'] }, corsa);
    await tela.animate({ clipPath: ['inset(0px 0px 0px 0px round 0px)', `inset(${q.top}px ${L - q.right}px ${H - q.bottom}px ${q.left}px round ${q.width * 52 / 256}px)`] }, corsa).finished;
  })().catch(() => {}).finally(() => tela.remove());
})();
