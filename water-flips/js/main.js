import * as THREE from 'three';
import { COURSE, coursePoint, GATES, GATE_N, GATE_W, sampleWater, ISLANDS, SIZE, HALF, PERIOD, terrain, N, smooth, groundAt } from './world.js';
import { Ski, drive, DT } from './physics.js';
import { makeSky, SUN } from './sky.js';
import { Water, Wake, Mirror, U, MAXS } from './water.js';
import { makeSki, COLORS } from './models.js';
import { makeScenery, Spray } from './scenery.js';
import { Net, pack, unpack, num } from './net.js';
import { Input } from './input.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id), cl = (v, a, b) => Math.min(b, Math.max(a, v)), store = { get: k => { try { return localStorage.getItem('wf.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('wf.' + k, v); } catch {} } };
const coarse = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const lvl = new URLSearchParams(location.search).get('q') || (coarse ? 'med' : 'high');
const Q = { high: { rings: 230, segs: 200, refl: 1, wake: 384, sky: 1024, palms: 520, trees: 1500, shadow: 1, pr: 1.75, spray: 2600 }, med: { rings: 150, segs: 120, refl: 0, wake: 256, sky: 512, palms: 300, trees: 750, shadow: 1, pr: 1.6, spray: 1300 }, low: { rings: 110, segs: 90, refl: 0, wake: 192, sky: 256, palms: 160, trees: 320, shadow: 0, pr: 1, spray: 700 } }[lvl] || {};

// ---------- scena ----------
const canvas = $('gl'); let R;
try { R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { $('load').lastElementChild.textContent = 'Questo browser non supporta WebGL 2, necessario per il gioco.'; throw new Error('WebGL2'); }
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.02; R.shadowMap.enabled = !!Q.shadow; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .25, 5000); let pr = Math.min(devicePixelRatio || 1, Q.pr);
U.uSky.value = makeSky(R, scene, Q.sky); scene.fog = new THREE.FogExp2(0xa9c4d2, .00045);
const sun = new THREE.DirectionalLight(0xffd29a, 3.9); sun.castShadow = !!Q.shadow; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 5, far: 80 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe8ff, 0x2f8f8c, .3));
const water = new Water(Q), wake = new Wake(R, Q.wake), world = makeScenery(scene, Q, U.uT), spray = new Spray(Q.spray); scene.add(water.mesh, spray.m); let mirror = Q.refl ? new Mirror(640) : null;
function resize() { const w = innerWidth, h = innerHeight; R.setPixelRatio(pr); R.setSize(w, h, false); cam.aspect = w / h; spray.m.material.uniforms.uH.value = h * pr; } addEventListener('resize', resize); resize();

// ---------- stato ----------
const S = { mode: 'menu', race: null, pts: 0, gp: 0, fin: 0, laps: +(store.get('laps') || 2), color: cl(+(store.get('color') ?? 0) | 0, 0, 7), name: (store.get('name') || '').slice(0, 14), last: 0, best: 0, bestJump: 0 };
const net = new Net(), snd = new Sound(), inp = new Input(canvas, { stick: $('stick'), jump: $('tJump'), boost: $('tBoost') });
const GL = COURSE.len / GATE_N, t0 = Date.now() / 1000 - performance.now() / 1000, now = () => performance.now() / 1000 + t0, W = {}, v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), qa = new THREE.Quaternion();
const wt = t => t % PERIOD, waterH = (x, z) => sampleWater(x, z, wt(now()), W).h;
class Actor { // moto visibile: io, avversari automatici o giocatori remoti
  constructor(id, color, name, kind) { this.id = id; this.name = name; this.color = color; this.kind = kind; this.g = makeSki(color, !!Q.shadow && kind === 'me'); scene.add(this.g); this.pos = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.vel = new THREE.Vector3(); this.wet = 1; this.steer = 0; this.prog = 0; this.fin = 0; this.vis = true; if (kind !== 'me') this.tag(name); }
  tag(t) { if (this.sp) { this.g.remove(this.sp); this.sp.material.map.dispose(); this.sp.material.dispose(); } const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = '600 38px Kanit, sans-serif'; x.textAlign = 'center'; x.lineWidth = 7; x.strokeStyle = '#0b2f38bb'; x.lineJoin = 'round'; x.strokeText(t, 128, 44); x.fillStyle = '#fff'; x.fillText(t, 128, 44); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const s = this.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthWrite: false, transparent: true, sizeAttenuation: true })); s.scale.set(3.4, .85, 1); s.position.y = 2.35; this.g.add(s); }
  remove() { scene.remove(this.g); if (this.sp) { this.sp.material.map.dispose(); this.sp.material.dispose(); } this.g.dispose(); }
}
const me = new Actor('me', S.color, S.name, 'me'), ski = me.ski = new Ski(); let bots = []; const remotes = new Map();
const spawn = () => { const g = GATES[0], k = [...(net.me || 'a')].reduce((a, c) => a + c.charCodeAt(0), 0) % 5; ski.place(g.x - g.tx * (14 + k * 4) + g.tz * (k - 2) * 4, g.z - g.tz * (14 + k * 4) - g.tx * (k - 2) * 4, g.yaw, wt(now())); camInit = true; };
let camInit = true; spawn();

// ---------- interfaccia ----------
let toastT = 0; function toast(a, b, ms = 1900) { const t = $('toast'); t.textContent = a; if (b) { const s = document.createElement('small'); s.textContent = b; t.append(s); } t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
function big(t) { const b = $('big'); b.textContent = t; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2).replace('.', ','); };
const radio = (box, items, cur, make, pick) => { items.forEach((it, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); make(b, it); b.onclick = () => { [...box.children].forEach(c => c.setAttribute('aria-checked', c === b)); pick(it, i); }; b.setAttribute('aria-checked', it === cur || i === cur && box.id === 'colors'); box.append(b); }); };
radio($('colors'), COLORS, S.color, (b, c) => { b.setAttribute('aria-label', c[0]); const i = document.createElement('i'); i.style.setProperty('--c', '#' + c[1].toString(16).padStart(6, '0')); b.append(i); }, (c, i) => { S.color = i; me.color = i; me.g.setColor(i); store.set('color', i); });
radio($('laps'), [1, 2, 3], S.laps, (b, n) => { b.textContent = n; }, n => { S.laps = n; store.set('laps', n); });
$('name').value = S.name; $('code').value = store.get('code') || '';
let nst = ''; const status = s => { nst = s; $('net').textContent = { ready: 'Multiplayer pronto: chi scrive la stessa stanza gioca insieme.', on: 'Collegato alla stanza.', off: 'Connessione persa, riprovo…', solo: 'Multiplayer non disponibile qui: giochi contro gli avversari automatici.' }[s]; if (S.mode !== 'menu') { if (s === 'off') toast('Connessione persa', 'Riprovo'); } }; net.onstatus = status; const netReady = net.init();
async function enter(race) {
  S.name = $('name').value.trim().slice(0, 14) || 'Pilota ' + (10 + Math.random() * 89 | 0); store.set('name', S.name); $('name').value = S.name; const code = $('code').value.toLowerCase().replace(/[^a-z0-9_.-]/g, '').replace(/^[_.-]+/, '').slice(0, 20) || 'laguna'; store.set('code', code); S.code = code;
  snd.start(); document.activeElement?.blur(); if (coarse && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  setMode('free'); if (!race) toast('Giro libero', inp.touch ? 'Cerca le rampe e le onde grandi' : 'Spazio per saltare, R per ripartire');
  const kind = await Promise.race([netReady, new Promise(r => setTimeout(r, 2500))]); let ok = false; net.set({ n: S.name, c: S.color, m: 'free', race: null, b: null }); if (kind) ok = await Promise.race([net.join(code), new Promise(r => setTimeout(r, 3500))]);
  if (S.mode !== 'free' || !race) return; if (ok) await new Promise(r => setTimeout(r, 1200)); if (S.mode !== 'free') return;
  const live = net.list.find(p => !p.me && p.p.race && p.p.m === 'race'); if (live) toast('Gara già in corso', 'Parti con la prossima', 3000); else hostRace();
}
$('form').onsubmit = e => { e.preventDefault(); enter(true); }; $('bFree').onclick = () => enter(false);
function setMode(m) { S.mode = m; document.body.classList.toggle('menu', m === 'menu'); $('hud').hidden = m === 'menu'; $('res').hidden = true; inp.active = m !== 'menu'; $('bStart').hidden = m !== 'free'; $('arrow').hidden = m !== 'race'; if (m !== 'race') { bots.forEach(b => b.remove()); bots = []; S.race = null; ski.lock = null; net.set({ m: m === 'menu' ? 'menu' : 'free', race: null, b: null, rid: null, g: null }); $('big').textContent = ''; } }
$('bExit').onclick = () => { setMode('menu'); net.leave(); for (const r of remotes.values()) r.remove(); remotes.clear(); S.pts = 0; status(net.kind ? 'ready' : 'solo'); spawn(); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
$('bStart').onclick = $('bAgain').onclick = () => { const o = running(); if (o) toast('Gara già in corso', 'Aspetta che finisca'); else hostRace(); };
$('bFree2').onclick = () => setMode('free'); $('bReset').onclick = respawn; $('bMute').onclick = () => { snd.mute(!snd.muted); $('bMute').classList.toggle('off', snd.muted); };
for (const b of document.querySelectorAll('#hud .ic,#bStart')) b.addEventListener('click', () => b.blur());
inp.onkey = c => { if (S.mode === 'menu') return; if (c === 'KeyR') respawn(); if (c === 'KeyM') $('bMute').click(); if (c === 'Escape') $('bExit').click(); };

// ---------- gara ----------
const playing = () => net.list.filter(p => !p.me && (p.p.m === 'free' || p.p.m === 'race'));
const running = () => playing().find(p => p.p.m === 'race' && p.p.rid && !p.p.g?.[1] && remotes.has(p.id) && now() - remotes.get(p.id).heard < 4);
const seen = new Set();
function hostRace() { const id = Math.random().toString(36).slice(2, 9), hum = playing().length + 1; const r = { id, at: Math.round((now() + (hum > 1 ? 6 : 4)) * 1000), laps: S.laps, bots: Math.max(0, 6 - hum) }; startRace(r, true); net.set({ race: r }); }
function grid(i) { const c = coursePoint(-(11 + Math.floor(i / 2) * 7)), s = i % 2 ? -4.2 : 4.2; return { x: c.x + c.tz * s, z: c.z - c.tx * s, yaw: Math.atan2(c.tx, c.tz) }; }
const BN = ['Nereo', 'Maree', 'Salsedine', 'Ponente', 'Medusa'];
function startRace(r, host) {
  bots.forEach(b => b.remove()); bots = []; setMode('race'); seen.add(r.id); S.race = { id: r.id, at: r.at / 1000, laps: r.laps, host, total: r.laps * GATE_N + 1, st: 'count', cd: 9 }; S.gp = 0; S.fin = 0; me.fin = 0; S.lapT = [];
  const ids = [net.me || 'me', ...playing().map(p => p.id)].sort(), i = ids.indexOf(net.me || 'me'), g = grid(i); ski.place(g.x, g.z, g.yaw, wt(now())); ski.lock = g; ski.turbo = .5; camInit = true;
  if (host) for (let b = 0; b < r.bots; b++) { const a = new Actor('b' + b, (S.color + 1 + b) % 8, BN[b], 'bot'), k = new Ski(), p = grid(ids.length + b); a.ski = k; a.skill = .25 + b * .17; k.place(p.x, p.z, p.yaw, wt(now())); k.lock = p; a.cd = -(11 + Math.floor((ids.length + b) / 2) * 7); bots.push(a); }
  net.set({ m: 'race', rid: r.id, g: [0, 0], race: host ? r : null });
}
function respawn() { if (S.mode === 'menu' || ski.lock) return; const race = S.mode === 'race'; if (race) { const c = coursePoint((S.gp - 1) * GL + 4); ski.place(c.x, c.z, Math.atan2(c.tx, c.tz), wt(now())); ski.vel.set(c.tx * 8, 0, c.tz * 8); } else { let b = GATES[0], d = 1e9; for (const g of GATES) { const e = Math.hypot(g.x - ski.pos.x, g.z - ski.pos.z); if (e < d) { d = e; b = g; } } ski.place(b.x, b.z, b.yaw, wt(now())); } camInit = true; }
function progress(p, gp) { const g = GATES[gp % GATE_N]; return gp * GL - Math.min(GL * 1.2, Math.hypot(p.x - g.x, p.z - g.z)); }
function raceTick(t) {
  const r = S.race; if (!r) return; const left = r.at - t;
  if (r.st === 'count') { const c = Math.ceil(left); if (c !== r.cd && c <= 3 && c > 0) { big(c); snd.beep(440, .2); } r.cd = c; if (left <= 0) { r.st = 'run'; ski.lock = null; bots.forEach(b => b.ski.lock = null); big('Via!'); snd.beep(880, .5); } return; }
  if (!S.fin) { const g = GATES[S.gp % GATE_N], a = v => (v.x - g.x) * g.tx + (v.z - g.z) * g.tz, lat = Math.abs((ski.pos.x - g.x) * g.tz - (ski.pos.z - g.z) * g.tx);
    if (S.pa < 0 && a(ski.pos) >= 0 && lat < GATE_W + 22 && S.pg === S.gp) { S.gp++; const lap = (S.gp - 1) / GATE_N; if (S.gp >= r.total) finish(t); else if (lap > 0 && lap % 1 === 0) { toast(r.laps - lap === 1 ? 'Ultimo giro' : 'Giro ' + (lap + 1), fmt(t - r.at - (S.lapT.at(-1) || 0))); S.lapT.push(t - r.at); snd.jingle([660, 880]); } else if (S.gp > 1) snd.beep(990, .1, .1); }
    S.pg = S.gp; const h = GATES[S.gp % GATE_N]; S.pa = (ski.pos.x - h.x) * h.tx + (ski.pos.z - h.z) * h.tz;
    const c = coursePoint(S.gp * GL - GL * .3), w = ski.vel.x * c.tx + ski.vel.z * c.tz; S.wrong = w < -6 ? (S.wrong || 0) + 1 / 60 : 0; if (S.wrong > 1.6) { toast('Direzione sbagliata', 'Segui la freccia'); S.wrong = -2; } }
  me.prog = S.fin ? r.total * GL : progress(ski.pos, S.gp);
  for (const b of bots) if (!b.fin && b.cd / GL >= r.total - 1) b.fin = t - r.at;
}
function finish(t) { $('arrow').hidden = true; S.fin = me.fin = t - S.race.at; const p = order().findIndex(o => o.me) + 1; big(p + 'º'); snd.jingle(p === 1 ? [523, 659, 784, 1047] : [523, 659, 784]); setTimeout(() => { if (S.race && S.fin) { $('res').hidden = false; $('res').firstElementChild.textContent = p === 1 ? 'Hai vinto!' : p + 'º posto'; drawRes(); } }, 1700); }
function order() { const r = S.race, l = [{ me: 1, name: S.name || 'Tu', color: S.color, prog: me.prog, fin: S.fin }, ...bots.map(b => ({ name: b.name, color: b.color, prog: b.cd + GL, fin: b.fin }))]; for (const a of remotes.values()) if (a.rid === r?.id) l.push({ name: a.name, color: a.color, prog: a.prog, fin: a.fin }); return l.sort((a, b) => (a.fin || 1e9) - (b.fin || 1e9) || b.prog - a.prog); }
const dot = c => { const i = document.createElement('i'); i.style.setProperty('--c', '#' + COLORS[c][1].toString(16).padStart(6, '0')); return i; };
function drawRes() { const o = $('res').querySelector('ol'); o.replaceChildren(...order().map((p, i) => { const l = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'), t = document.createElement('em'); t.style.fontStyle = 'normal'; if (p.me) l.className = 'me'; b.textContent = i + 1; s.textContent = p.name; t.textContent = p.fin ? fmt(p.fin) : 'in gara'; l.append(b, dot(p.color), s, t); return l; })); }

// ---------- altri giocatori ----------
function snap(a, s, ts, t) { if (!s) return; a.buf ||= []; const l = a.buf.at(-1); if (l && ts <= l.t) return; s.t = ts; a.buf.push(s); if (a.buf.length > 24) a.buf.shift(); a.heard = t; }
function interp(a, rt) { // posizione 130 ms nel passato; oltre l'ultimo dato, breve estrapolazione
  const b = a.buf; if (!b?.length) return false; let i = b.length - 1; while (i > 0 && b[i].t > rt) i--; const p = b[i], q = b[i + 1], y = s => s.f & 1 ? s.y : s.y + waterH(s.x, s.z);
  if (q && Math.hypot(q.x - p.x, q.z - p.z) < 15) { const k = cl((rt - p.t) / (q.t - p.t), 0, 1); a.pos.set(p.x + (q.x - p.x) * k, y(p) + (y(q) - y(p)) * k, p.z + (q.z - p.z) * k); a.q.fromArray(p.q).slerp(qa.fromArray(q.q), k); a.vel.fromArray(p.v); }
  else { const e = cl(rt - p.t, 0, .3); a.pos.set(p.x + p.v[0] * e, y(p) + (p.f & 1 ? p.v[1] * e - 5 * e * e : 0), p.z + p.v[2] * e); a.q.fromArray(p.q); a.vel.fromArray(p.v); }
  a.steer = p.steer; a.wet = p.f & 1 ? 0 : p.wet; a.f = p.f; return true;
}
function netTick(t) {
  const live = new Set();
  for (const p of net.list) { if (p.me) continue; const d = p.p; if (d.m !== 'free' && d.m !== 'race') continue; const col = cl(d.c | 0, 0, 7), name = String(d.n ?? 'Pilota').slice(0, 14); live.add(p.id); let a = remotes.get(p.id); if (!a) { a = new Actor(p.id, col, name, 'net'); a.off = 1e18; a.g.visible = false; remotes.set(p.id, a); if (S.mode !== 'menu') toast(name, 'è in acqua'); }
    if (a.name !== name) { a.name = name; a.tag(name); } if (a.color !== col) { a.color = col; a.g.setColor(col); }
    const ts = num(d.t, 0, 1e13) / 1000; if (ts && ts !== a.ts) { a.ts = ts; a.off = Math.min(a.off, t - ts); snap(a, unpack(d.s), ts, t); if (Array.isArray(d.b)) { d.b.slice(0, 5).forEach((b, i) => { if (!Array.isArray(b)) return; const id = p.id + '/' + i; live.add(id); let x = remotes.get(id); if (!x) { x = new Actor(id, cl(b[13] | 0, 0, 7), BN[i], 'net'); x.g.visible = false; remotes.set(id, x); } x.off = a.off; x.rid = d.rid; x.prog = num(b[14], -100, 1e5); x.fin = num(b[15], 0, 1e4); snap(x, unpack(b), ts, t); }); } }
    if (Array.isArray(d.b)) d.b.slice(0, 5).forEach((_, i) => live.add(p.id + '/' + i));
    a.rid = d.rid; a.pts = num(d.pts, 0, 1e7); if (Array.isArray(d.g)) { a.prog = num(d.g[0], -100, 1e5); a.fin = num(d.g[1], 0, 1e4); }
    const r = d.race; if (r && typeof r.id === 'string' && !seen.has(r.id) && (S.mode === 'free' || S.mode === 'race' && (S.fin || S.race?.st === 'count'))) { const at = num(r.at, 0, 1e13) / 1000 + (a.off < 1e17 ? a.off : 0); if (at > t - 1 && at < t + 12 && !(S.race?.st === 'count' && S.race.id < r.id)) { startRace({ id: r.id, at: at * 1000, laps: cl(r.laps | 0, 1, 5) }, false); toast(name + ' avvia la gara', S.race.laps + (S.race.laps > 1 ? ' giri' : ' giro')); } else if (at <= t - 1) seen.add(r.id); } }
  for (const [id, a] of remotes) if (!live.has(id)) { a.remove(); remotes.delete(id); }
  if (net.on && S.mode !== 'menu' && t - (S.sent || 0) > .05) { S.sent = t; const o = { t: Math.round(t * 1000), s: pack(ski, waterH(ski.pos.x, ski.pos.z)), pts: S.pts }; if (S.race) { o.g = [Math.round(me.prog), Math.round(S.fin * 100) / 100]; if (bots.length) o.b = bots.map(b => [...pack(b.ski, waterH(b.ski.pos.x, b.ski.pos.z)), b.color, Math.round(b.cd + GL), Math.round(b.fin * 100) / 100]); } net.set(o); }
}

// ---------- effetti ----------
let shake = 0;
function events(s, mine) {
  for (const e of s.ev) { const f = e.f || 0;
    if (e.k === 'splash' || e.k === 'land' || e.k === 'crash') { const F = e.k === 'crash' ? 9 : f, d = s.pos.distanceTo(cam.position); if (F > 2 && d < 130 && (e.k !== 'splash' || t1 - (s.ls || 0) > .3)) { s.ls = t1; spray.burst(s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.z, F); snd.splash(F * (mine ? 1 : 8 / (8 + d))); } if (mine) { shake = Math.max(shake, Math.min(.5, F * .045)); if (F > 5) { $('flash').animate?.([{ opacity: .5 }, { opacity: 0 }], 450); navigator.vibrate?.(Math.min(60, F * 6)); } } }
    if (mine && S.mode !== 'menu') { if (e.k === 'land') { const n = e.fl + e.ro; if (e.air > .5) S.bestJump = Math.max(S.bestJump, e.air); if (e.pts) { S.pts += e.pts; const x = k => ['', '', 'Doppio ', 'Triplo '][Math.min(3, k)]; toast(n ? [e.fl && x(e.fl) + (e.back ? 'backflip' : 'frontflip'), e.ro && x(e.ro) + 'avvitamento'].filter(Boolean).join(' + ').replace(/^./, c => c.toUpperCase()) : 'Gran salto', '+' + e.pts + ' · ' + e.air.toFixed(1).replace('.', ',') + ' s in aria'); if (n) snd.jingle([784, 988, 1175]); } } if (e.k === 'crash') toast('Splash!'); if (e.k === 'bump') { snd.splash(4); shake = .25; navigator.vibrate?.(40); } if (e.k === 'hop') snd.splash(2.5); } }
  s.ev.length = 0;
}
function trail(a, dt) {
  const sp = Math.hypot(a.vel.x, a.vel.z), d = a.pos.distanceTo(cam.position); if (a.wet < .05 || sp < 4 || d > 110) return; const near = d < 45 ? 1 : .4, hx = v1.set(0, 0, 1).applyQuaternion(a.q).x, hz = v1.z, n = dt * Math.min(1, sp / 24) * near * (Q.spray / 1300) * a.wet, st = a.steer;
  let k = n * 130; while (k > Math.random()) { k--; const s = Math.random() < .5 + st * .35 ? -1 : 1, out = (1.6 + Math.random() * 2.6) * (sp / 24) * (1 + Math.abs(st) * 1.1), z = .9 - Math.random() * 1.5, dr = Math.random() < .55, lx = hz * s, lz = -hx * s; spray.add(a.pos.x + hx * z + lx * .5, a.pos.y - .12, a.pos.z + hz * z + lz * .5, a.vel.x * .5 + lx * out, .9 + Math.random() * (1.8 + sp * .06 + Math.abs(st) * 1.6), a.vel.z * .5 + lz * out, dr ? .035 + Math.random() * .06 : .3 + Math.random() * .4, .35 + Math.random() * .45, dr ? .85 : .42, dr); }
  k = n * (a.boost ? 120 : 60); while (k > Math.random()) { k--; const dr = Math.random() < .4, u = Math.random(); spray.add(a.pos.x - hx * 1.7, a.pos.y - .05, a.pos.z - hz * 1.7, a.vel.x * .3 - hx * 3 + (Math.random() - .5) * 1.6, 1.8 + u * (2 + sp * .13), a.vel.z * .3 - hz * 3 + (Math.random() - .5) * 1.6, dr ? .05 + u * .06 : .4 + u * .5, .45 + u * .5, dr ? .9 : .45, dr); }
}

// ---------- telecamera ----------
const C = { yaw: 0, p: new THREE.Vector3(), y: 0, fov: 62, roll: 0 };
function camera(dt, t) {
  const p = me.pos, por = cam.aspect < 1, sp = ski.speed;
  if (S.mode === 'menu') { const a = ski.yaw + Math.sin(t * .07) * .5 + .75, d = por ? 6.6 : 6.4; cam.position.set(p.x + Math.sin(a) * d, 0, p.z + Math.cos(a) * d); cam.position.y = Math.max(waterH(cam.position.x, cam.position.z) + .9, p.y + 1.25); v1.copy(p); v1.y += por ? -1.3 : .95; if (!por) { const o = (innerHeight < 561 ? 2.9 : Math.min(2.5, cam.aspect * 1.2)); v1.x += Math.cos(a) * -o; v1.z += Math.sin(a) * o; } cam.fov = por ? 72 : 52; cam.up.set(0, 1, 0); cam.lookAt(v1); cam.updateProjectionMatrix(); camInit = true; return; }
  const want = sp > 3 ? Math.atan2(ski.vel.x, ski.vel.z) : ski.yaw, hd = sp > 3 && ski.air === 0 ? want + Math.atan2(Math.sin(ski.yaw - want), Math.cos(ski.yaw - want)) * .55 : want; if (camInit) { C.yaw = ski.yaw; C.y = p.y; }
  C.yaw += Math.atan2(Math.sin(hd - C.yaw), Math.cos(hd - C.yaw)) * (1 - Math.exp(-dt * 4.2)); C.y += (p.y - C.y) * (1 - Math.exp(-dt * (ski.air > 0 ? 7 : 5)));
  const d = (por ? 7.6 : 5.9) + sp * .035 + (ski.boosting ? .9 : 0), h = (por ? 3.3 : 2.35) + Math.min(1.4, ski.air * .8), sx = Math.sin(C.yaw), sz = Math.cos(C.yaw); C.d = camInit ? d : C.d + (d - C.d) * (1 - Math.exp(-dt * 3));
  cam.position.set(p.x - sx * C.d, C.y + h, p.z - sz * C.d); const fl = Math.max(waterH(cam.position.x, cam.position.z) + .8, groundAt(cam.position.x, cam.position.z) + 1); if (cam.position.y < fl) cam.position.y = fl;
  if (shake > .01 && !calm) { cam.position.x += (Math.random() - .5) * shake * .5; cam.position.y += (Math.random() - .5) * shake * .5; } shake *= Math.exp(-dt * 7);
  v1.set(p.x + sx * 5, C.y * .6 + p.y * .4 + .85, p.z + sz * 5); C.roll += (-ski.steer * Math.min(1, sp / 20) * .07 - C.roll) * Math.min(1, dt * 4); cam.up.set(-sz * -C.roll * -1, 1, sx * C.roll * -1); cam.lookAt(v1);
  const f = (por ? 74 : 60) + Math.min(14, sp * .4) + (ski.boosting ? 9 : 0); C.fov = camInit ? f : C.fov + (f - C.fov) * (1 - Math.exp(-dt * 3.5)); cam.fov = C.fov; cam.updateProjectionMatrix(); camInit = false;
}

// ---------- minimappa e pannelli ----------
const mc = $('map').getContext('2d'), base = document.createElement('canvas'); base.width = base.height = 300; { const c = base.getContext('2d'), s = 300 / 960, im = c.createImageData(300, 300); for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) { const wx = (x - 150) / s, wz = (y - 150) / s, h = groundAt(wx, wz), o = (y * 300 + x) * 4, ed = smooth(150, 143, Math.hypot(x - 150, y - 150)); const k = h > .3 ? [240, 226, 180, 235] : h > -4.5 ? [70, 190, 190, 190] : [11, 47, 56, 130]; im.data.set([k[0], k[1], k[2], k[3] * ed], o); } c.putImageData(im, 0, 0); c.strokeStyle = '#fff'; c.lineWidth = 5; c.lineJoin = 'round'; c.beginPath(); COURSE.pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](150 + p.x * s, 150 + p.z * s)); c.closePath(); c.stroke(); }
function minimap() { const s = 300 / 960; mc.clearRect(0, 0, 300, 300); mc.drawImage(base, 0, 0); const d = (p, c, r) => { const x = p.x * s, y = p.z * s, l = Math.hypot(x, y), k = l > 142 ? 142 / l : 1; mc.beginPath(); mc.arc(150 + x * k, 150 + y * k, r, 0, 7); mc.fillStyle = c; mc.fill(); mc.lineWidth = 3; mc.strokeStyle = '#0b2f38'; mc.stroke(); }; const hex = c => '#' + COLORS[c][1].toString(16).padStart(6, '0'); if (S.race && !S.fin) d(GATES[S.gp % GATE_N], '#fff', 7); for (const b of bots) d(b.pos, hex(b.color), 8); for (const a of remotes.values()) d(a.pos, hex(a.color), 9); mc.save(); mc.translate(150 + ski.pos.x * s, 150 + ski.pos.z * s); mc.rotate(Math.PI - ski.yaw); mc.beginPath(); mc.moveTo(0, -17); mc.lineTo(11, 12); mc.lineTo(0, 6); mc.lineTo(-11, 12); mc.closePath(); mc.fillStyle = '#ffc814'; mc.fill(); mc.stroke(); mc.restore(); }
let hudT = 0; function hud(dt, t) {
  const g = GATES[S.gp % GATE_N], a = Math.atan2(g.x - ski.pos.x, g.z - ski.pos.z) - C.yaw; if (S.race) $('arrow').style.transform = `rotate(${-a}rad)`; $('turbo').firstElementChild.style.transform = `scaleX(${ski.turbo})`; $('turbo').className = ski.boosting ? 'on' : '';
  if ((hudT += dt) < .1) return; hudT = 0; $('spd').firstElementChild.textContent = Math.round(ski.speed * 3.6); minimap(); let list;
  if (S.race) { const o = order(), i = o.findIndex(p => p.me), r = S.race; $('pos').firstElementChild.textContent = i + 1 + 'º'; $('pos').lastElementChild.textContent = '/ ' + o.length; $('info').textContent = `Giro ${cl(Math.floor((S.gp - 1) / GATE_N) + 1, 1, r.laps)} di ${r.laps}\n${fmt(S.fin || Math.max(0, t - r.at))}`; list = o.map(p => [p, '']); if (!$('res').hidden) drawRes(); }
  else { $('pos').firstElementChild.textContent = ''; $('info').textContent = `${S.pts} punti\nSalto migliore ${S.bestJump.toFixed(1).replace('.', ',')} s`; list = remotes.size ? [{ me: 1, name: S.name, color: S.color, pts: S.pts }, ...remotes.values()].sort((a, b) => b.pts - a.pts).map(p => [p, ' ' + (p.pts || 0)]) : []; }
  $('board').replaceChildren(...list.slice(0, 8).map(([p, x]) => { const l = document.createElement('li'); if (p.me) l.className = 'me'; l.append(dot(p.color), p.name + x); return l; }));
}

// ---------- ciclo principale ----------
let last = now(), acc = 0, t1 = last, slow = 0, fc = 0, ft = 0; const idle = { steer: 0, thr: 0, brake: 0, jump: false, boost: false, pitch: 0 };
function frame() {
  requestAnimationFrame(frame); const t = now(); let dt = Math.min(t - last, .25); const raw = t - last; last = t; t1 = t; if (dt <= 0) return;
  if (S.mode !== 'menu') netTick(t); raceTick(t);
  Object.assign(ski.in, S.mode === 'menu' || S.fin ? idle : inp.read(ski.air > 0 ? airAt : 0)); if (ski.air === 0) airAt = performance.now(); if (S.fin) { drive(ski, coursePoint, (me.cd ??= 0), .5, t, 0); ski.in.jump = ski.in.boost = false; }
  const lead = me.prog; for (const b of bots) if (!b.ski.lock) drive(b.ski, coursePoint, b.cd, b.skill, t, lead - (b.cd + GL));
  acc += dt; const n = Math.floor(acc / DT); acc -= n * DT; for (let i = 0; i < n; i++) { const T = wt(t - acc - (n - 1 - i) * DT); ski.step(T); for (const b of bots) b.ski.step(T); }
  if (S.fin) { me.cd = near(ski.pos, me.cd ?? 0); } else me.cd = (S.gp - 1) * GL;
  for (const b of bots) { if (!b.ski.lock) b.cd = near(b.ski.pos, b.cd); if (b.ski.speed < 2 && !b.ski.lock) { if ((b.stuck = (b.stuck || 0) + dt) > 3) { const c = coursePoint(b.cd + 5); b.ski.place(c.x, c.z, Math.atan2(c.tx, c.tz), wt(t)); b.stuck = 0; } } else b.stuck = 0; }
  // contatti fra moto
  if (S.mode !== 'menu') { const o = [...bots.map(b => b.ski.pos), ...[...remotes.values()].filter(a => a.g.visible).map(a => a.pos)]; if (!ski.lock) for (const p of o) if (Math.abs(p.y - ski.pos.y) < 1.6) ski.pushOut(p.x, p.z, 2, .3); for (const b of bots) if (!b.ski.lock) { for (const c of bots) if (c !== b) b.ski.pushOut(c.ski.pos.x, c.ski.pos.z, 2, .2); b.ski.pushOut(ski.pos.x, ski.pos.z, 2, .3); } }
  const al = acc / DT, acts = [me, ...bots, ...remotes.values()];
  for (const a of acts) {
    if (a.ski) { const s = a.ski; a.pos.lerpVectors(s.pp, s.pos, al); if (s.pp.distanceToSquared(s.pos) > 9) a.pos.copy(s.pos); a.q.copy(s.pq).slerp(s.q, al); a.vel.copy(s.vel); a.wet = s.wet; a.steer = s.steer; a.boost = s.boosting; a.cr = s.charge + (s.air > 0 && s.trick ? .8 : 0); a.airF = s.air > .1 ? 1 : 0; }
    else { a.g.visible = interp(a, t - a.off - .13) && t - a.heard < 6; a.boost = a.f & 2; a.cr = a.f & 8 ? .8 : 0; a.airF = a.f & 1; if (a.was && !(a.f & 1) && a.g.visible && a.pos.distanceTo(cam.position) < 120) { spray.burst(a.pos.x, a.pos.y, a.pos.z, a.vel.x, a.vel.z, 6); } a.was = a.f & 1; }
    a.g.position.copy(a.pos); a.g.quaternion.copy(a.q); const d = a.pos.distanceTo(cam.position); if (d < 160) a.g.pose(dt, a.steer, a.cr || 0, a.airF, Math.hypot(a.vel.x, a.vel.z)); if (a.sp) a.sp.visible = d < 140; if (a !== me ? a.g.visible : 1) trail(a, dt);
  }
  events(ski, true); for (const b of bots) events(b.ski, false);
  const T = wt(t); U.uT.value = T; camera(dt, t); spray.update(dt);
  const vis = acts.filter(a => a.g.visible).sort((a, b) => a.pos.distanceToSquared(me.pos) - b.pos.distanceToSquared(me.pos)).slice(0, MAXS);
  for (let i = 0; i < MAXS; i++) { const a = vis[i], u = U.uSk.value[i]; if (a) u.set(a.pos.x, a.pos.z, a.pos.y, .9); else u.w = 0; }
  v1.set(0, 0, 1).applyQuaternion(me.q); wake.update(dt, me.pos.x + v1.x * 14, me.pos.z + v1.z * 14, vis.map(a => { v2.set(0, 0, -1.1).applyQuaternion(a.q); return { id: a.id, x: a.pos.x + v2.x, z: a.pos.z + v2.z, wet: a.wet, speed: Math.hypot(a.vel.x, a.vel.z), turn: Math.abs(a.steer) }; }));
  world.update(t, { x: ski.pos.x, z: ski.pos.z, yaw: S.mode === 'menu' ? ski.yaw + 2.6 : ski.yaw }, S.race && !S.fin ? S.gp % GATE_N : -1); snd.update(dt, S.mode !== 'menu', ski.in.thr, ski.speed, ski.wet, ski.boosting); if (S.mode !== 'menu') hud(dt, t);
  sun.target.position.copy(me.pos); sun.position.copy(me.pos).addScaledVector(SUN, 40); cam.updateMatrixWorld(); water.update(cam);
  if (mirror) mirror.render(R, scene, cam, [water.mesh, spray.m, ...acts.map(a => a.sp).filter(Boolean)]); R.render(scene, cam);
  // risoluzione adattiva
  if (raw < .2) { ft += raw; if (++fc >= 45) { const ms = ft / fc * 1000; fc = ft = 0; if (ms > 21) { if (++slow > 1) { slow = 0; if (pr > .75) { pr = Math.max(.7, pr * .84); resize(); } else if (mirror) { mirror = null; delete water.mat.defines.REFL; water.mat.needsUpdate = true; } else if (sun.castShadow) sun.castShadow = false; } } else slow = 0; } }
}
let airAt = 0;
function near(p, d) { for (let i = 0; i < 12; i++) { const c = coursePoint(d + 1); if ((p.x - c.x) * c.tx + (p.z - c.z) * c.tz > 0) d++; else break; } return d; }
const boot = () => { frame(); requestAnimationFrame(() => $('load').classList.add('off')); }; Promise.race([document.fonts?.load('600 38px Kanit') ?? 0, new Promise(r => setTimeout(r, 1500))]).catch(() => {}).then(boot);
if (/^(localhost|127\.)/.test(location.hostname)) window.__wf = { S, ski, net, remotes, cam, me, get bots() { return bots; }, R };
