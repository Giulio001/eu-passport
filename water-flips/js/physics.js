// Fisica della moto d'acqua: corpo rigido a 120 Hz, 5 punti di galleggiamento sullo scafo.
import { Vector3 as V3, Quaternion } from 'three';
import { sampleWater, rampAt, groundAt, PILLARS, HALF } from './world.js';

export const DT = 1 / 120;
const PROBES = [[0, -.28, 1.3], [.5, -.25, .35], [-.5, -.25, .35], [.48, -.25, -1.15], [-.48, -.25, -1.15]].map(p => new V3(...p));
const g = 10.4, K = 9.4, up = new V3(), fwd = new V3(), left = new V3(), r = new V3(), pv = new V3(), n = new V3(), F = new V3(), T = new V3(), tgt = new V3(), tmp = new V3(), dq = new Quaternion(), W = {};
const cl = (v, a, b) => v < a ? a : v > b ? b : v;

export class Ski {
  constructor() {
    this.pos = new V3(); this.vel = new V3(); this.q = new Quaternion(); this.w = new V3();
    this.pp = new V3(); this.pq = new Quaternion(); this.n = new V3(0, 1, 0);
    this.in = { steer: 0, thr: 0, brake: 0, jump: false, boost: false, pitch: 0 };
    this.power = 1; this.turbo = .5; this.ev = []; this.place(0, 0, 0, 0);
  }
  place(x, z, yaw, t) {
    sampleWater(x, z, t, W); this.pos.set(x, W.h + .1, z); this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    this.q.setFromAxisAngle(tmp.set(0, 1, 0), yaw); this.pp.copy(this.pos); this.pq.copy(this.q);
    this.air = 0; this.wet = 1; this.charge = 0; this.crash = 0; this.steer = 0; this.rev = 0; this.boosting = false; this.fx = this.fz = this.fy = 0; this.popped = false; this.trick = false; this.peak = 0;
  }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get yaw() { fwd.set(0, 0, 1).applyQuaternion(this.q); return Math.atan2(fwd.x, fwd.z); }

  step(t) {
    const { pos, vel, q, w, in: I } = this, dt = DT;
    this.pp.copy(pos); this.pq.copy(q);
    up.set(0, 1, 0).applyQuaternion(q); fwd.set(0, 0, 1).applyQuaternion(q); left.set(1, 0, 0).applyQuaternion(q);
    const alive = this.crash <= 0;
    const thr = alive ? I.thr : 0, brk = alive ? I.brake : 0;
    this.steer += ((alive ? I.steer : 0) - this.steer) * Math.min(1, dt * 9);
    F.set(0, -g, 0); T.set(0, 0, 0); tgt.set(0, 0, 0);
    let wet = 0, onRamp = false, hit = 0, nz = 0;

    for (let i = 0; i < 5; i++) {
      r.copy(PROBES[i]).applyQuaternion(q); const x = pos.x + r.x, y = pos.y + r.y, z = pos.z + r.z;
      pv.crossVectors(w, r).add(vel);
      const ra = rampAt(x, z);
      if (ra && y < ra.y + .02) {
        const pen = ra.y - y;
        if (pen < 1.1) { // superficie solida e scivolosa
          onRamp = true; const l = 1 / Math.hypot(1, ra.slope); n.set(-ra.r.tx * ra.slope * l, l, -ra.r.tz * ra.slope * l);
          const vn = pv.dot(n), f = Math.max(0, pen * 70 - vn * (vn < 0 ? 9 : 1.2));
          F.addScaledVector(n, f); T.add(tmp.crossVectors(r, n).multiplyScalar(f * .25)); tgt.add(n); wet += .2; nz++; continue;
        } else if (ra.u > .35) { // fianco o retro: muro
          const side = ra.r.tz * Math.sign(ra.s), sz = -ra.r.tx * Math.sign(ra.s), back = vel.x * ra.r.tx + vel.z * ra.r.tz < 0 && ra.u > .85;
          const ax = back ? ra.r.tx : side, az = back ? ra.r.tz : sz, vn = vel.x * ax + vel.z * az;
          if (vn < 0) { vel.x -= 1.4 * vn * ax; vel.z -= 1.4 * vn * az; hit = Math.max(hit, -vn); }
          pos.x += ax * .05; pos.z += az * .05;
        }
      }
      sampleWater(x, z, t, W); const d = W.h - y; n.set(W.nx, W.ny, W.nz); tgt.add(n);
      if (d <= 0) continue;
      const s = Math.min(d / .25, 1); wet += .2 * s; if (i > 2) nz++;
      const vn = (pv.x - W.vx) * n.x + (pv.y - W.vy) * n.y + (pv.z - W.vz) * n.z;
      // smorzamento asimmetrico: l'acqua spinge in su lo scafo ma non lo trattiene, quindi si decolla dalle creste
      let f = Math.min(d, 1) * K - vn * s * (vn < 0 ? 2.1 : .75);
      f = cl(f, -6, 42); n.x *= .45; n.z *= .45; n.normalize();
      F.addScaledVector(n, f); T.add(tmp.crossVectors(r, n).multiplyScalar(f * .3));
      if (vn < -4) hit = Math.max(hit, -vn * .5);
    }
    wet = Math.min(1, wet); this.wet = wet; this.onRamp = onRamp; tgt.normalize(); this.n.lerp(tgt, .12).normalize();

    // spinta, resistenza, tenuta laterale
    const vf = vel.dot(fwd), vl = vel.dot(left), sp = Math.abs(vf);
    this.boosting = alive && I.boost && this.turbo > 0 && thr > .1 && !this.lock;
    if (this.boosting) this.turbo = Math.max(0, this.turbo - dt * .3);
    if (nz > 0 && !this.lock) {
      const grip = onRamp ? .5 : 1;
      let a = thr * 13.4 * this.power * (this.boosting ? 1.62 : 1) - brk * (vf > 1 ? 11 : vf > -5 ? 5 : 0);
      tmp.copy(fwd); tmp.y *= onRamp ? 1 : .35; F.addScaledVector(tmp, a * Math.min(1, wet * 2.2));
      F.addScaledVector(fwd, -(vf * .1 + vf * sp * .0128) * wet * grip);
      F.addScaledVector(left, -vl * 3.3 * wet * grip);
      const sf = cl(sp / 7, 0, 1), rate = -this.steer * (vf < -1 ? -1 : 1) * (1.55 - .42 * cl(sp / 30, 0, 1)) * Math.max(sf, thr * .55) * (.55 + .45 * thr);
      const wy = w.dot(up); T.addScaledVector(up, (rate - wy) * 7 * wet);
      const lean = this.steer * cl(sp / 16, 0, 1) * .5, pit = thr * .13 * (1 - cl(sp / 30, 0, 1) * .6) + (this.charge > 0 ? .1 : 0);
      tgt.copy(this.n).addScaledVector(left, -lean).addScaledVector(fwd, -pit).normalize();
    }
    const airborne = wet < .04;
    if (airborne) {
      if (this.air === 0) {
        this.fx = this.fy = this.fz = 0; this.peak = 0; this.takeoff = t; this.ev.push({ k: 'up' });
        if (this.charge > .25 && !this.popped) { vel.y += 3.4 * this.charge; this.popped = true; this.charge = 0; }
      }
      this.air += dt; this.peak = Math.max(this.peak, pos.y);
      this.trick = alive && I.jump && this.air > .08 && (Math.abs(I.pitch) > .3 || Math.abs(I.steer) > .3);
      const wx = w.dot(left), wz = w.dot(fwd), wy = w.dot(up); this.fx += wx * dt; this.fz += wz * dt; this.fy += wy * dt;
      if (this.trick) {
        const flip = Math.abs(I.pitch) > .3 && Math.abs(I.pitch) >= Math.abs(I.steer) * .7;
        T.addScaledVector(left, ((flip ? I.pitch * 7 : 0) - wx) * 9).addScaledVector(fwd, ((flip ? 0 : I.steer * 8) - wz) * 9).addScaledVector(up, -wy * 3);
      } else if (alive) { // assetto automatico: muso lungo la traiettoria
        const pitch = cl(vel.y / Math.max(8, sp), -.45, .4) + I.pitch * -.25;
        tgt.set(0, 1, 0).addScaledVector(fwd, -pitch).addScaledVector(left, -this.steer * .3).normalize();
        T.add(tmp.crossVectors(up, tgt).multiplyScalar(up.y < 0 ? 26 : 15)).addScaledVector(left, -wx * 5).addScaledVector(fwd, -wz * 5).addScaledVector(up, (-this.steer * .9 - wy) * 2);
      }
    } else {
      if (this.air > .22) this.land(up.dot(this.n), hit);
      this.air = 0; this.trick = false;
      const ks = 46 * (.3 + .7 * wet), kd = 9;
      T.add(tmp.crossVectors(up, tgt).multiplyScalar(ks)).addScaledVector(left, -w.dot(left) * kd).addScaledVector(fwd, -w.dot(fwd) * kd);
      if (up.y < -.9) T.addScaledVector(fwd, 14);
      if (I.jump && alive && !this.lock) { this.charge = Math.min(1, this.charge + dt * 2.6); this.popped = false; }
      else if (this.charge > 0) { if (!this.popped) { vel.y += 2.6 + 4.2 * this.charge; this.ev.push({ k: 'hop' }); } this.popped = true; this.charge = 0; }
    }
    if (this.crash > 0) this.crash -= dt;

    if (this.lock) { vel.x += (this.lock.x - pos.x) * dt * 14 - vel.x * dt * 6; vel.z += (this.lock.z - pos.z) * dt * 14 - vel.z * dt * 6; T.y += (Math.sin(this.lock.yaw - Math.atan2(fwd.x, fwd.z))) * 12 - w.y * 6; }
    vel.addScaledVector(F, dt); w.addScaledVector(T, dt); w.clampLength(0, 11);
    pos.addScaledVector(vel, dt);
    const wl = w.length(); if (wl > 1e-5) q.premultiply(dq.setFromAxisAngle(tmp.copy(w).divideScalar(wl), wl * dt)).normalize();

    // riva
    const gh = groundAt(pos.x, pos.z);
    if (gh > pos.y - .75 && gh > -1.6) {
      let gx = groundAt(pos.x + 3, pos.z) - groundAt(pos.x - 3, pos.z), gz = groundAt(pos.x, pos.z + 3) - groundAt(pos.x, pos.z - 3); const l = Math.hypot(gx, gz) || 1; gx /= -l; gz /= -l;
      const vn = vel.x * gx + vel.z * gz; if (vn < 0) { vel.x -= 1.35 * vn * gx; vel.z -= 1.35 * vn * gz; hit = Math.max(hit, -vn); if (vn < -6) this.ev.push({ k: 'bump', f: -vn }); }
      vel.x += gx * dt * 14; vel.z += gz * dt * 14; pos.y = Math.max(pos.y, gh + .2); if (vel.y < 0 && gh > -.5) vel.y = 0;
      vel.x *= 1 - dt * 1.5; vel.z *= 1 - dt * 1.5;
    }
    for (const p of PILLARS) this.pushOut(p.x, p.z, p.r + 1, .4);
    const edge = HALF - 130; for (const a of ['x', 'z']) if (Math.abs(pos[a]) > edge) vel[a] -= Math.sign(pos[a]) * (Math.abs(pos[a]) - edge) * dt * 1.2;
    if (hit > 3.2 && !airborne) this.ev.push({ k: 'splash', f: hit });
  }
  pushOut(x, z, rad, bounce) {
    const dx = this.pos.x - x, dz = this.pos.z - z, d = Math.hypot(dx, dz); if (d > rad || d < 1e-3) return false;
    const nx = dx / d, nz = dz / d, vn = this.vel.x * nx + this.vel.z * nz; this.pos.x += nx * (rad - d); this.pos.z += nz * (rad - d);
    if (vn < 0) { this.vel.x -= (1 + bounce) * vn * nx; this.vel.z -= (1 + bounce) * vn * nz; if (vn < -3) this.ev.push({ k: 'bump', f: -vn }); } return true;
  }
  land(align, hit) {
    const TAU = Math.PI * 2, turns = v => Math.floor(Math.abs(v) / TAU + .22), fl = turns(this.fx), ro = turns(this.fz);
    if (align < 0) { this.crash = 1.5; this.vel.multiplyScalar(.4); this.ev.push({ k: 'crash' }); return; }
    const pts = Math.round((fl * 500 + ro * 400) * (fl + ro > 1 ? 1.5 : 1) + (this.air > .9 ? this.air * 100 : 0));
    if (pts) this.turbo = Math.min(1, this.turbo + pts / 1100);
    this.ev.push({ k: 'land', air: this.air, fl, ro, back: this.fx < 0, pts, f: Math.max(hit, Math.abs(this.vel.y) * .6) });
  }
}

// Pilota automatico per gli avversari
export function drive(ski, course, prog, skill, t, gap) {
  const I = ski.in, look = 14 + ski.speed * .75, c = course(prog + look), off = Math.sin(prog * .012 + skill * 40) * 5;
  const tx = c.x + c.tz * off, tz = c.z - c.tx * off, want = Math.atan2(tx - ski.pos.x, tz - ski.pos.z);
  let d = want - ski.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  I.steer = cl(-d * 2.4, -1, 1); I.thr = Math.abs(d) > .9 ? .5 : 1; I.brake = 0; I.pitch = 0;
  ski.power = .8 + skill * .2 + cl(gap / 400, -.13, .1);
  I.jump = ski.air > .35 && ski.air < .95 && ski.vel.y > 1.5 && skill > .5; if (I.jump) I.pitch = -1;
  I.boost = ski.turbo > .6 || (ski.boosting && ski.turbo > .05 && Math.abs(d) < .3);
}
