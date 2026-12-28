import test from 'node:test'; import assert from 'node:assert';
import { Ski, drive, DT } from '../js/physics.js';
import { sampleWater, coursePoint, COURSE, GATES, RAMPS, groundAt } from '../js/world.js';
const run = (s, sec, t0, f) => { let t = t0; for (let i = 0; i < sec / DT; i++) { t += DT; f?.(t, i); s.step(t); } return t; };
const G0 = GATES[0];

test('galleggia fermo senza affondare né esplodere', () => {
  const s = new Ski(); s.place(G0.x, G0.z, G0.yaw, 0); const W = {}; let max = 0;
  run(s, 60, 0, t => { sampleWater(s.pos.x, s.pos.z, t, W); if (t > 3) max = Math.max(max, Math.abs(s.pos.y - W.h)); });
  assert(max < 1.2, 'scarto ' + max); assert(s.speed < 5);
});
test('le onde si ripetono ogni 300 s', () => { const a = sampleWater(10, 20, 5, {}).h, b = sampleWater(10, 20, 305, {}).h; assert(Math.abs(a - b) < 1e-6); });
test('il percorso è navigabile', () => { for (let d = 0; d < COURSE.len; d += 5) { const p = coursePoint(d); assert(groundAt(p.x, p.z) < -5); } });
test('il bot completa un giro e salta', () => {
  const s = new Ski(); s.place(G0.x, G0.z, G0.yaw, 0); let prog = 0, t = 0, air = 0, vmax = 0, jumps = 0, tricks = 0, crash = 0, bump = 0;
  while (prog < COURSE.len && t < 240) {
    for (let k = -2; k < 9; k++) { const p = coursePoint(prog + k); if ((s.pos.x - p.x) * p.tx + (s.pos.z - p.z) * p.tz > 0 && k > 0) { prog += 1; break; } }
    drive(s, coursePoint, prog, .7, t, 0); t += DT; s.step(t); air = Math.max(air, s.air); vmax = Math.max(vmax, s.speed);
    for (const e of s.ev) { if (e.k === 'land') { if (e.air > .6) jumps++; if (e.fl || e.ro) tricks++; } if (e.k === 'crash') crash++; if (e.k === 'bump') bump++; } s.ev.length = 0;
    assert(Number.isFinite(s.pos.x + s.q.w));
  }
  console.log({ t: t.toFixed(1), len: COURSE.len | 0, vmax: vmax.toFixed(1), air: air.toFixed(2), jumps, tricks, crash, bump }); assert(t < 150);
});
for (const [name, set, key] of [['backflip', { pitch: -1 }, 'fl'], ['avvitamento', { steer: 1 }, 'ro']]) test('rampa + ' + name, () => {
  let ok = 0, crash = 0; const airs = [];
  for (let k = 0; k < 16; k++) { const s = new Ski(), r = RAMPS[k % 5], t0 = k * 3.7; s.place(r.x - r.tx * 70, r.z - r.tz * 70, Math.atan2(r.tx, r.tz), t0); s.vel.set(r.tx * 24, 0, r.tz * 24); let done = false, go = false;
    run(s, 6, t0, () => { const I = s.in; I.thr = 1; if (s.air > 0 && s.vel.y > 5) go = true; const tr = go && s.air > .1 && Math.abs(key === 'fl' ? s.fx : s.fz) < 5.2; I.jump = tr; I.pitch = tr ? set.pitch || 0 : 0; I.steer = tr ? set.steer || 0 : 0;
      for (const e of s.ev) { if (e.k === 'land' && e.air > .8) { airs.push(+e.air.toFixed(2)); if (e[key] && !done) { ok++; done = true; } } if (e.k === 'crash' && !done) { crash++; done = true; } } s.ev.length = 0; }); }
  console.log(name, { ok, crash, airs: airs.join(' ') }); assert(ok >= 9);
});
