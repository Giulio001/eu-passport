// Moto d'acqua e pilota, interamente procedurali.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const COLORS = [['Corallo', 0xff4a30], ['Sole', 0xffc814], ['Laguna', 0x00b8b0], ['Viola', 0x7a3cff], ['Lime', 0x86d816], ['Rosa', 0xff4fa3], ['Blu', 0x1466ff], ['Notte', 0x20262e]];

// superficie ottenuta collegando sezioni trasversali (specchiate su x)
function loft(stations, prof) {
  const pos = [], idx = [], uv = []; let P = 0;
  stations.forEach((s, i) => { const r = prof(s), full = [...r.map(p => [-p[0], p[1]]).reverse(), ...r.slice(r[0][0] === 0 ? 1 : 0)]; P = full.length; full.forEach((p, j) => { pos.push(p[0], p[1], s.z); uv.push(j / (P - 1), i / (stations.length - 1)); }); });
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < P - 1; j++) { const a = i * P + j, b = a + P; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const curve = (keys, z) => { let i = 0; while (i < keys.length - 2 && z > keys[i + 1][0]) i++; const [a, b] = [keys[i], keys[i + 1]], t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0]))), u = t * t * (3 - 2 * t); return a[1] + (b[1] - a[1]) * u; };
const st = (z0, z1, n, f) => Array.from({ length: n + 1 }, (_, i) => { const z = z0 + (z1 - z0) * i / n; return { z, ...f(z) }; });
const WID = [[-1.5, .5], [-.4, .6], [.6, .54], [1.25, .3], [1.75, .03]], KEEL = [[-1.5, -.24], [.5, -.3], [1.2, -.16], [1.75, .22]];
const HULL = loft(st(-1.5, 1.75, 22, z => ({ w: curve(WID, z), k: curve(KEEL, z), g: curve([[-1.5, .12], [.6, .16], [1.75, .36]], z) })), s => [[0, s.k], [s.w * .55, s.k + .09], [s.w * .93, s.k + .2], [s.w, s.g - .06], [s.w * 1.05, s.g]]);
const RAIL = loft(st(-1.52, 1.7, 22, z => ({ w: curve(WID, z) * 1.05, g: curve([[-1.5, .12], [.6, .16], [1.75, .36]], z) })), s => [[s.w, s.g - .035], [s.w + .035, s.g], [s.w, s.g + .035]]);
const DECK = loft(st(-1.5, 1.75, 26, z => ({ w: curve(WID, z) * 1.04, g: curve([[-1.5, .12], [.6, .16], [1.75, .36]], z), h: curve([[-1.5, .2], [-1.2, .34], [-.2, .36], [.28, .5], [.62, .66], [1.1, .56], [1.75, .37]], z), t: curve([[-1.5, .4], [-1.1, .24], [0, .2], [.5, .26], [1.2, .2], [1.75, .015]], z) })), s => [[0, s.h], [s.t * .7, s.h - .015], [s.t, s.h - .08], [s.t + (s.w - s.t) * .25, Math.max(s.g + .02, s.h - .27)], [s.w, s.g]]);
const SEAT = loft(st(-1.18, .3, 16, z => ({ w: curve([[-1.18, .1], [-.95, .2], [-.3, .19], [.3, .11]], z), h: curve([[-1.18, .4], [-1, .58], [-.62, .6], [-.35, .52], [.3, .6]], z) })), s => [[0, s.h], [s.w * .7, s.h - .02], [s.w, s.h - .09], [s.w * 1.12, .24]]);
const SCREEN = loft(st(.42, .86, 8, z => ({ w: curve([[.42, .2], [.86, .15]], z), h: curve([[.42, .99], [.62, .82], [.86, .62]], z) })), s => [[0, s.h], [s.w * .7, s.h - .03], [s.w, s.h - .13]]);
const STRIPE = loft(st(-1.3, 1.25, 20, z => ({ w: curve(WID, z) * 1.0 + .012, g: curve([[-1.5, .12], [.6, .16], [1.75, .36]], z), k: curve([[-1.3, .02], [.2, .09], [1.25, .12]], z) })), s => [[s.w, s.g - .06], [s.w - .004, s.g - .06 - s.k]]);
{ // la striscia ha due lati separati: elimina i triangoli che attraversano lo scafo
  const i = STRIPE.index.array, p = STRIPE.attributes.position, k = []; for (let a = 0; a < i.length; a += 3) if (Math.sign(p.getX(i[a])) === Math.sign(p.getX(i[a + 1])) && Math.sign(p.getX(i[a])) === Math.sign(p.getX(i[a + 2]))) k.push(i[a], i[a + 1], i[a + 2]); STRIPE.setIndex(k);
  const i2 = RAIL.index.array, p2 = RAIL.attributes.position, k2 = []; for (let a = 0; a < i2.length; a += 3) if (Math.sign(p2.getX(i2[a])) === Math.sign(p2.getX(i2[a + 1])) && Math.sign(p2.getX(i2[a])) === Math.sign(p2.getX(i2[a + 2]))) k2.push(i2[a], i2[a + 1], i2[a + 2]); RAIL.setIndex(k2);
}
const M = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .35, metalness: 0, side: THREE.DoubleSide, ...o });
const white = M(0xf4f6f5, { roughness: .22 }), dark = M(0x171b20, { roughness: .6 }), rub = M(0x0c0e10, { roughness: .8 }), glass = M(0x0b2a33, { roughness: .05, metalness: .5, transparent: true, opacity: .72 }), visor = M(0x101820, { roughness: .08, metalness: .6 }), skin = M(0xc98a63, { roughness: .6 }), chrome = M(0xd0d5d8, { roughness: .2, metalness: 1 });
const CAP = new THREE.CapsuleGeometry(1, 1, 5, 10), SPH = new THREE.SphereGeometry(1, 18, 14), DOME = new THREE.SphereGeometry(1, 20, 10, 0, 7, 0, 1.45), CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const Y = V(0, 1, 0), d = V(), m1 = V(), m2 = V();

export function makeSki(ci, shadow) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const paint = M(COLORS[ci][1], { roughness: .2 }), suit = M(COLORS[ci][1], { roughness: .55 });
  const add = (geo, mat, p, s, r, par = body) => { const m = new THREE.Mesh(geo, mat); if (p) m.position.set(...p); if (s) m.scale.set(...s); if (r) m.rotation.set(...r); m.castShadow = shadow; m.receiveShadow = shadow; par.add(m); return m; };
  add(HULL, white); add(DECK, paint); add(RAIL, rub); add(STRIPE, paint); add(SEAT, dark); add(SCREEN, glass);
  add(CYL, chrome, [0, .02, -1.55], [.1, .16, .1], [Math.PI / 2, 0, 0]); add(CYL, rub, [0, .02, -1.6], [.075, .12, .075], [Math.PI / 2, 0, 0]);
  for (const s of [1, -1]) { add(SPH, rub, [.3 * s, .5, .78], [.05, .025, .14], [.2, 0, -.5 * s]); add(SPH, chrome, [.12 * s, .5, 1.36], [.07, .02, .12], [.25, 0, -.2 * s]); add(CYL, dark, [.38 * s, .2, -.35], [.11, .02, .95], [0, 0, 0]); }
  // manubrio
  const bar = new THREE.Group(); bar.position.set(0, .84, .34); body.add(bar); add(CYL, dark, [0, -.09, .06], [.045, .26, .045], [.5, 0, 0], bar); add(CYL, chrome, [0, .02, 0], [.022, .72, .022], [0, 0, Math.PI / 2], bar);
  for (const s of [1, -1]) add(CYL, rub, [.32 * s, .02, 0], [.034, .15, .034], [0, 0, Math.PI / 2], bar);
  // pilota
  const rider = new THREE.Group(); body.add(rider);
  const limb = (mat, r) => { const m = new THREE.Mesh(CAP, mat); m.castShadow = shadow; rider.add(m); m.r = r; return m; };
  const set = (m, a, b) => { d.subVectors(b, a); const l = d.length(); m.position.addVectors(a, b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(Y, d.divideScalar(l || 1)); m.scale.set(m.r, Math.max(l, .05) / (1 + 2 * m.r) * (1), m.r); m.scale.y = l / 2.2; };
  const L = [1, -1].map(s => ({ s, ua: limb(skin, .055), fa: limb(skin, .046), hand: add(SPH, rub, null, [.06, .055, .07], null, rider), th: limb(suit, .095), sh: limb(skin, .062), ft: add(SPH, rub, null, [.06, .05, .13], null, rider) }));
  const torso = add(SPH, suit, null, [.21, .33, .15], null, rider), vest = add(SPH, white, null, [.225, .2, .165], null, rider), hips = add(SPH, dark, null, [.18, .13, .16], null, rider), neck = limb(skin, .06);
  const head = new THREE.Group(); rider.add(head); add(SPH, white, [0, .02, 0], [.142, .16, .168], null, head); add(DOME, paint, [0, .035, -.008], [.152, .152, .18], [-.18, 0, 0], head); add(SPH, visor, [0, .012, .045], [.122, .062, .135], null, head); add(SPH, white, [0, -.075, .07], [.095, .06, .105], null, head);
  const hip = V(), sho = V(), hnd = V(), foot = V(), elb = V(), kne = V();
  let lean = 0, cr = 0, tk = 0, yA = 0;
  g.pose = (dt, steer, crouch, air, sp) => {
    const k = Math.min(1, dt * 9); lean += (steer - lean) * k; cr += (crouch - cr) * k; tk += (air - tk) * k; const stand = Math.min(1, sp / 22);
    bar.rotation.y = -lean * .45;
    hip.set(-lean * .17, .74 + stand * .13 - cr * .1 + tk * .1, -.5 - tk * .1); sho.set(-lean * .3, hip.y + .47 - cr * .1 - stand * .04, hip.z + .27 + stand * .1 + cr * .08);
    hips.position.copy(hip); torso.position.lerpVectors(hip, sho, .55); vest.position.lerpVectors(hip, sho, .72); d.subVectors(sho, hip).normalize(); torso.quaternion.setFromUnitVectors(Y, d); vest.quaternion.copy(torso.quaternion);
    head.position.copy(sho).add(m1.set(-lean * .03, .215, .07)); head.rotation.set(.12, -lean * .5, lean * .12); set(neck, sho, m2.copy(head.position).add(m1.set(0, -.08, -.02)));
    for (const l of L) {
      hnd.set(.33 * l.s, .03, -.01).applyAxisAngle(Y, bar.rotation.y).add(bar.position); foot.set(.38 * l.s, .25, -.28); m1.copy(sho); m1.x += .2 * l.s; m1.y -= .03;
      elb.addVectors(m1, hnd).multiplyScalar(.5); elb.x += .13 * l.s; elb.y -= .07; elb.z -= .03; set(l.ua, m1, elb); set(l.fa, elb, hnd); l.hand.position.copy(hnd);
      m2.copy(hip); m2.x += .1 * l.s; kne.addVectors(m2, foot).multiplyScalar(.5); kne.z += .3; kne.y += .1; kne.x += .06 * l.s; set(l.th, m2, kne); set(l.sh, kne, foot); l.ft.position.set(foot.x, foot.y, foot.z + .06);
    }
  };
  g.pose(1, 0, 0, 0, 0); g.setColor = c => { paint.color.setHex(COLORS[c][1]); suit.color.setHex(COLORS[c][1]); }; g.dispose = () => { paint.dispose(); suit.dispose(); }; return g;
}
