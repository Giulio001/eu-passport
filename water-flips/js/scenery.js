// Isole, vegetazione, arco di roccia, rampe, boe, faro, barche, gabbiani.
import * as THREE from 'three';
import { N, SIZE, HALF, terrain, groundAt, noise, fbm, smooth, ISLANDS, GATES, GATE_W, RAMPS, RAMP, rampY, ARCH, sampleWater, COURSE } from './world.js';
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mat = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o });
const O = new THREE.Object3D(), C = new THREE.Color();
function merge(list) { // [geometria, colore]
  const p = [], n = [], c = []; for (let [g, col] of list) { g = g.index ? g.toNonIndexed() : g; const a = g.attributes, k = new THREE.Color(col); p.push(...a.position.array); n.push(...a.normal.array); for (let i = 0; i < a.position.count; i++) c.push(k.r, k.g, k.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
const tf = (g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => { O.position.set(...p); O.rotation.set(...r); O.scale.set(...s); O.updateMatrix(); return g.applyMatrix4(O.matrix); };
function rough(g, amt, f, sc = 1) { g = g.index ? g : g; const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amt * (fbm(x * f + 5 + z * f * .7, y * f + z * f * .6 + 3) - .45) * 2 * sc; p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; }

function rockMat(all) {
  const m = mat(0xffffff, { vertexColors: true, roughness: .95, side: all ? THREE.DoubleSide : THREE.FrontSide }); // dettaglio di roccia, erba e sabbia calcolato nello shader
  m.onBeforeCompile = s => { s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=position;');
    s.fragmentShader = `varying vec3 vWp;float hh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float gr=smoothstep(.02,.12,vColor.g-vColor.r),rk=(1.-gr)*${all ? '1.' : 'smoothstep(3.,6.,vWp.y)'};float a=n3(vWp*vec3(.4,.55,.4)),b=n3(vWp*1.7),c=n3(vWp*vec3(.16,.42,.16)+a*2.5);
      vec3 rc=mix(vec3(.16,.115,.085),vec3(.50,.38,.27),c*.55+a*.45)*(.55+b*.8);diffuseColor.rgb=mix(diffuseColor.rgb,rc,rk);
      float t=n3(vWp*.16)*.6+b*.4;diffuseColor.rgb*=mix(1.,.38+t*1.0,gr);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.25,1.05,.6),gr*smoothstep(.4,.8,n3(vWp*.07+4.))*.7);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {float d=length(vViewPosition),k=1./(1.+d*.006);float e=.35;vec3 q=vWp*vec3(.7,1.1,.7);float o=n3(q)+.5*n3(q*2.7);vec3 gd=vec3(n3(q+vec3(e,0,0))+.5*n3(q*2.7+vec3(e*2.7,0,0)),n3(q+vec3(0,e,0))+.5*n3(q*2.7+vec3(0,e*2.7,0)),n3(q+vec3(0,0,e))+.5*n3(q*2.7+vec3(0,0,e*2.7)))-o;normal=normalize(normal-(viewMatrix*vec4(gd,0.)).xyz*1.5*k*(.35+rk));}`); };
  return m;
}
function land() {
  const S = 2, pos = [], col = [], idx = [], id = new Int32Array(N * N).fill(-1); let n = 0; const T = (i, j) => terrain[Math.min(N - 1, j) * N + Math.min(N - 1, i)];
  const sand = new THREE.Color(0xf0d6a0), wet = new THREE.Color(0xb99a66), gr = new THREE.Color(0x6fa032), jun = new THREE.Color(0x2c6b26), rock = new THREE.Color(0x8a7a6a), rk2 = new THREE.Color(0xb7a58d);
  const vert = (i, j) => { const o = j * N + i; if (id[o] >= 0) return id[o]; const x = (i + .5) / N * SIZE - HALF, z = (j + .5) / N * SIZE - HALF, h = T(i, j);
    const sl = Math.hypot(T(i + 1, j) - T(Math.max(0, i - 1), j), T(i, j + 1) - T(i, Math.max(0, j - 1))) / (2 * SIZE / N), k = noise(x * .06, z * .06), k2 = fbm(x * .3, z * .3, 3);
    C.copy(wet).lerp(sand, smooth(.1, .8, h)).lerp(gr, smooth(1.9, 3.6, h + k * 1.4 - .7)).lerp(jun, smooth(5, 14, h + k * 9)).lerp(rock.clone().lerp(rk2, noise(x * .05, h * .35)), smooth(.75, 1.25, sl + (k2 - .5) * .7)); C.multiplyScalar(.72 + k2 * .6);
    pos.push(x, h, z); col.push(C.r, C.g, C.b); return id[o] = n++; };
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { if (Math.max(T(i, j), T(i + 1, j), T(i, j + 1), T(i + 1, j + 1)) < -1.2) continue; const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, rockMat(0));
}
function palmGeo() {
  const parts = [], H = 6.4; const bend = y => .9 * (y / H) ** 2;
  const tr = new THREE.CylinderGeometry(.13, .24, H, 6, 7); tr.translate(0, H / 2, 0); { const p = tr.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + bend(p.getY(i))); tr.computeVertexNormals(); } parts.push([tr, 0x8d7355]);
  for (let f = 0; f < 11; f++) { const a = f / 11 * Math.PI * 2 + (f % 2) * .2, L = 2.9 + (f % 3) * .35, up = .55 - (f % 3) * .28, P = [], S = 6; const pt = (t, s) => { const w = .36 * Math.sin(Math.PI * Math.min(1, t * .93 + .07)) * s, r = L * t, y = up * r - .19 * r * r - Math.abs(s) * .13; return [Math.cos(a) * r - Math.sin(a) * w + bend(H), H + y, Math.sin(a) * r + Math.cos(a) * w]; };
    for (let i = 0; i < S; i++) for (const s of [1, -1]) { const q = [pt(i / S, 0), pt((i + 1) / S, 0), pt(i / S, s), pt((i + 1) / S, s)]; P.push(...q[0], ...q[2], ...q[1], ...q[1], ...q[2], ...q[3]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); { const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) if (nn.getY(i) < 0) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i)); } parts.push([g, f % 2 ? 0x2f6b1c : 0x4a8a26]); }
  for (let i = 0; i < 4; i++) parts.push([tf(new THREE.IcosahedronGeometry(.16, 0), [bend(H) + Math.cos(i * 1.6) * .22, H - .2, Math.sin(i * 1.6) * .22]), 0x6b4a25]);
  return merge(parts);
}
function scatter(geo, material, count, test, scale, tint) {
  const m = new THREE.InstancedMesh(geo, material, count); let n = 0, guard = 0;
  while (n < count && guard++ < count * 40) { const s = ISLANDS[Math.floor(rnd() * ISLANDS.length)], a = rnd() * 6.283, r = Math.sqrt(rnd()) * s.r * 1.25, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, h = groundAt(x, z); if (!test(h, x, z)) continue;
    const k = scale[0] + rnd() * (scale[1] - scale[0]); O.position.set(x, h - .15, z); O.rotation.set((rnd() - .5) * .2, rnd() * 6.283, (rnd() - .5) * .2); O.scale.set(k, k * (.85 + rnd() * .35), k); O.updateMatrix(); m.setMatrixAt(n, O.matrix); if (tint) m.setColorAt(n, C.setHSL(tint[0] + (rnd() - .5) * .05, tint[1], tint[2] + (rnd() - .5) * .1)); n++; }
  m.count = n; m.computeBoundingSphere(); return m;
}
const slope = (x, z) => Math.hypot(groundAt(x + 2, z) - groundAt(x - 2, z), groundAt(x, z + 2) - groundAt(x, z - 2)) / 4;

export function makeScenery(scene, q, wind) {
  const G = new THREE.Group(); scene.add(G); const anim = []; const ln = land(); G.add(ln);
  const sway = (m, amp) => { m.onBeforeCompile = s => { s.uniforms.uT = wind; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat ph=instanceMatrix[3].x*.3+instanceMatrix[3].z*.2;float k=position.y*position.y*${amp};transformed.x+=k*(sin(uT*1.7+ph)+.5*sin(uT*4.3+ph*2.));transformed.z+=k*.6*sin(uT*2.1+ph);`); }; return m; };
  G.add(scatter(palmGeo(), sway(mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: .7 }), '.0035'), q.palms, (h, x, z) => h > 1.1 && h < 9 && slope(x, z) < .7, [.8, 1.5]));
  const bush = merge([[rough(new THREE.IcosahedronGeometry(1.7, 2), .35, .9), 0xffffff], [tf(rough(new THREE.IcosahedronGeometry(1.3, 2), .35, .9), [1.3, .25, .5]), 0xd8e8c8], [tf(rough(new THREE.IcosahedronGeometry(1.2, 2), .35, 1), [-.7, .7, -1]), 0xf2ffd8]]);
  G.add(scatter(bush, sway(mat(0xffffff, { vertexColors: true }), '.004'), q.trees, (h, x, z) => h > 3.6 && slope(x, z) < 1.05, [1.1, 2.9], [.27, .55, .13]));
  G.add(scatter(rough(new THREE.IcosahedronGeometry(1, 2), .5, 1.1), mat(0xffffff, { flatShading: true }), 170, (h, x, z) => h > -1 && h < 2.2, [.5, 2.6], [.08, .12, .42]));

  // arco
  { const g = new THREE.TorusGeometry(ARCH.R, 6.6, 28, 72, Math.PI); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = fbm(x * .17 + z * .11 + 4, y * .17 + z * .09, 5) - .45, cx = x / Math.hypot(x, y || .001), cy = y / Math.hypot(x, y || .001), leg = 1 - smooth(4, 16, y); x += cx * k * 9 + Math.sign(x) * leg * 1.5; y = y * .86 + cy * k * 7; z = z * (1.05 + leg * .35) + k * 6; p.setXYZ(i, x, y - 3 * (y < 1 ? 1 : 0), z); }
    g.computeVertexNormals(); const col = []; for (let i = 0; i < p.count; i++) { const y = p.getY(i), ny = g.attributes.normal.getY(i); C.set(0x9c8468).lerp(new THREE.Color(0xd9bd92), noise(p.getX(i) * .1, y * .8)).multiplyScalar(.7 + .4 * smooth(-1, 5, y)); if (ny > .45 && y > 9) C.lerp(new THREE.Color(0x4f8a2c), smooth(.45, .75, ny)); col.push(C.r, C.g, C.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, rockMat(1)); m.position.set(ARCH.x, 0, ARCH.z); m.rotation.y = Math.atan2(ARCH.tx, ARCH.tz); G.add(m); }

  // rampe
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; { const c = cv.getContext('2d'); c.fillStyle = '#fbfbf6'; c.fillRect(0, 0, 256, 512); c.fillStyle = '#ff4a30'; for (let i = -1; i < 5; i++) { const y = i * 128 + 30; c.beginPath(); c.moveTo(0, y + 90); c.lineTo(128, y); c.lineTo(256, y + 90); c.lineTo(256, y + 140); c.lineTo(128, y + 50); c.lineTo(0, y + 140); c.fill(); } c.fillStyle = '#12333a'; c.fillRect(0, 0, 14, 512); c.fillRect(242, 0, 14, 512); c.fillRect(0, 0, 256, 10); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; const rm = mat(0xffffff, { map: tex, roughness: .28, side: THREE.DoubleSide }), sm = mat(0xffc814, { roughness: .5, side: THREE.DoubleSide });
  { const top = [], uv = [], ix = [], sp = [], K = 12, w = RAMP.w / 2; for (let i = 0; i <= K; i++) { const u = i / K, z = (u - .5) * RAMP.len, y = rampY(u); top.push(-w, y, z, w, y, z); uv.push(0, u, 1, u); if (i < K) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); const u2 = (i + 1) / K, z2 = (u2 - .5) * RAMP.len, y2 = rampY(u2); for (const s of [w, -w]) sp.push(s, y, z, s, -3, z, s, y2, z2, s, y2, z2, s, -3, z, s, -3, z2); } }
    const zE = RAMP.len / 2, yE = RAMP.h; sp.push(-w, yE, zE, -w, -3, zE, w, yE, zE, w, yE, zE, -w, -3, zE, w, -3, zE);
    const a = new THREE.BufferGeometry(); a.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); a.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); a.setIndex(ix); a.computeVertexNormals(); const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); b.computeVertexNormals();
    for (const r of RAMPS) { const g = new THREE.Group(); const t = new THREE.Mesh(a, rm), s = new THREE.Mesh(b, sm); t.receiveShadow = true; g.add(t, s); g.position.set(r.x, 0, r.z); g.rotation.y = Math.atan2(r.tx, r.tz); G.add(g); } }

  // boe delle porte: gonfiabili, si accendono quando sono la prossima porta
  const bg = new THREE.LatheGeometry([[.01, 2.9], [.35, 2.75], [.62, 2.2], [.85, 1.2], [1.0, .3], [.9, -.35], [.5, -.7]].map(p => new THREE.Vector2(...p)).reverse(), 20), ring = new THREE.CylinderGeometry(.9, .985, .5, 20, 1, true); ring.translate(0, .95, 0);
  const cols = [0xff4a30, 0xffc814], gates = GATES.map((g, i) => [1, -1].map((s, k) => { const m = new THREE.Mesh(bg, mat(i ? cols[k] : 0xffffff, { roughness: .3, emissive: i ? cols[k] : 0xffffff, emissiveIntensity: 0 })); m.add(new THREE.Mesh(ring, mat(i ? 0xffffff : 0x12333a, { roughness: .3, side: THREE.DoubleSide }))); m.position.set(g.x + g.tz * GATE_W * s, 0, g.z - g.tx * GATE_W * s); G.add(m); return m; }));
  // traguardo
  { const g0 = GATES[0], c2 = document.createElement('canvas'); c2.width = 1024; c2.height = 128; const c = c2.getContext('2d'); c.fillStyle = '#ff4a30'; c.fillRect(0, 0, 1024, 128); for (let i = 0; i < 64; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#12333a'; c.fillRect(i * 16, j * 14, 16, 14); c.fillRect(i * 16, 100 + j * 14, 16, 14); } c.fillStyle = '#fff'; c.font = 'italic 900 70px Kanit, Arial Black, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('WATER FLIPS', 512, 67);
    const t = new THREE.CanvasTexture(c2); t.colorSpace = THREE.SRGBColorSpace; const w = GATE_W * 2 + 4, g = new THREE.Group(), pole = new THREE.CylinderGeometry(.35, .5, 12, 10); for (const s of [1, -1]) { const m = new THREE.Mesh(pole, mat(0xffffff, { roughness: .4 })); m.position.set(s * w / 2, 4, 0); g.add(m); } for (const s of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.4), mat(0xffffff, { map: t, roughness: .6 })); b.position.set(0, 8.4, s ? -.02 : .02); b.rotation.y = s; g.add(b); } g.position.set(g0.x, 0, g0.z); g.rotation.y = g0.yaw; G.add(g); anim.push(T => { g.position.y = Math.sin(T * .9) * .15; }); }

  // faro
  { const s = ISLANDS[2]; let b = [s.x, s.z, -9]; for (let i = 0; i < 400; i++) { const x = s.x + (rnd() - .5) * 150, z = s.z + (rnd() - .5) * 150, h = groundAt(x, z); if (h > b[2]) b = [x, z, h]; }
    const L = merge([[tf(new THREE.CylinderGeometry(3, 4.2, 9, 18), [0, 4.5, 0]), 0xffffff], [tf(new THREE.CylinderGeometry(2.45, 3, 6, 18), [0, 12, 0]), 0xff4a30], [tf(new THREE.CylinderGeometry(2, 2.45, 6, 18), [0, 18, 0]), 0xffffff], [tf(new THREE.CylinderGeometry(3, 3, .5, 18), [0, 21.2, 0]), 0x20303a], [tf(new THREE.CylinderGeometry(1.5, 1.5, 2.6, 12), [0, 22.7, 0]), 0xffe9a0], [tf(new THREE.ConeGeometry(2.3, 2.2, 18), [0, 25.1, 0]), 0xff4a30]]); const m = new THREE.Mesh(L, mat(0xffffff, { vertexColors: true, roughness: .6 })); m.position.set(b[0], b[2] - 1, b[1]); G.add(m); }

  // barche a vela
  const hull = tf(new THREE.SphereGeometry(1, 16, 10, 0, 6.3, Math.PI / 2, Math.PI / 2), [0, 1, 0], [0, 0, 0], [1.5, 1.7, 5]); const tri = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.computeVertexNormals(); return g; };
  const boat = merge([[hull, 0xfafafa], [tf(new THREE.CylinderGeometry(1, 1, .12, 16), [0, 1, 0], [0, 0, 0], [1.5, 1, 5]), 0xb98a55], [tf(new THREE.BoxGeometry(1.4, .7, 2.6), [0, 1.35, -.4]), 0xffffff], [tf(new THREE.CylinderGeometry(.07, .1, 12, 6), [0, 7, .6]), 0xdddddd], [tri([0, 2.2, .4], [0, 12.6, .5], [.5, 2.2, -4.4]), 0xfff6e4], [tri([0, 1.6, 4.7], [0, 11, .75], [.45, 2, .9]), 0xff8a5c]]), bm = mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: .5 }), W = {};
  for (const [x, z, r, v] of [[-40, 560, 120, .01], [600, 90, 60, .012], [-600, 0, 70, .011], [240, -590, 80, -.012], [-240, -60, 9, .02]]) { const m = new THREE.Mesh(boat, bm); G.add(m); anim.push(T => { const a = T * v + x; const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; sampleWater(px, pz, T % 300, W); m.position.set(px, W.h * .7 - .2, pz); m.rotation.set(W.nz * .6, -a + (v < 0 ? Math.PI : 0), -W.nx * .6 + .08); }); }

  // gabbiani
  const wing = s => tri([0, 0, .18], [0, 0, -.2], [s * 1.1, .12, -.12]), gullB = tf(new THREE.SphereGeometry(1, 8, 6), [0, 0, 0], [0, 0, 0], [.12, .1, .42]), gm = mat(0xffffff, { side: THREE.DoubleSide });
  for (let i = 0; i < 14; i++) { const g = new THREE.Group(), a = new THREE.Mesh(wing(1), gm), b = new THREE.Mesh(wing(-1), gm); g.add(new THREE.Mesh(gullB, gm), a, b); g.scale.setScalar(1.3); G.add(g); const c = ISLANDS[i % 5], R = 40 + rnd() * 70, h = 14 + rnd() * 22, v = .12 + rnd() * .1, o = rnd() * 6; anim.push(T => { const t = T * v + o; g.position.set(c.x + Math.cos(t) * R, h + Math.sin(t * 3) * 3, c.z + Math.sin(t) * R); g.rotation.set(0, -t, -.3); const f = Math.sin(T * 7 + o) * .5 * smooth(-.2, .5, Math.sin(T * .6 + o)) + .1; a.rotation.z = f; b.rotation.z = -f; }); }

  // delfini: saltano a gruppi nella laguna, vicino al percorso
  const dol = merge([[tf(new THREE.SphereGeometry(1, 14, 10), [0, 0, 0], [0, 0, 0], [.27, .3, 1.15]), 0x5f7f92], [tf(new THREE.SphereGeometry(1, 10, 8), [0, -.03, 1.15], [0, 0, 0], [.09, .08, .28]), 0x6b8b9d], [tf(new THREE.ConeGeometry(.2, .5, 4), [0, .38, -.1], [-.5, 0, 0], [.3, 1, 1]), 0x4c6b7e], [tf(new THREE.SphereGeometry(1, 8, 6), [0, 0, -1.25], [0, 0, 0], [.45, .05, .2]), 0x4c6b7e]]), dm = mat(0xffffff, { vertexColors: true, roughness: .2 }), dolphins = [];
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(dol, dm); G.add(m); dolphins.push(m); }
  anim.push((T, P) => dolphins.forEach((m, i) => { const cyc = Math.floor(T / 7), t = (T % 7) - i * .35; if (!P || t < 0 || t > 1.5) { m.visible = false; return; } if (m.cyc !== cyc) { m.cyc = cyc; const a = P.yaw + .55 * (cyc % 2 ? 1 : -1); m.o = [P.x + Math.sin(a) * 42 + i * 2.2, P.z + Math.cos(a) * 42 - i * 1.6, P.yaw + (cyc % 2 ? -.9 : .9)]; m.ok = groundAt(m.o[0], m.o[1]) < -4; } m.visible = m.ok; const v = 6.8; m.position.set(m.o[0] + Math.sin(m.o[2]) * t * v, -1 + 7.2 * t - 4.9 * t * t, m.o[1] + Math.cos(m.o[2]) * t * v); m.rotation.set(-Math.atan2(7.2 - 9.8 * t, v), m.o[2], 0, 'YXZ'); }));

  const w = {}; return { group: G, gates, land: ln, update(T, P, next) { for (const f of anim) f(T, P); gates.forEach((pr, i) => { const on = i === next, near = Math.hypot(pr[0].position.x - P.x, pr[0].position.z - P.z) < 260; if (near) for (const m of pr) { sampleWater(m.position.x, m.position.z, T % 300, w); m.position.y = w.h; m.rotation.set(w.nz * .8, 0, -w.nx * .8); m.scale.setScalar(on ? 1.15 + Math.sin(T * 6) * .07 : 1); m.material.emissiveIntensity = on ? .5 + .35 * Math.sin(T * 6) : 0; } }); } };
}

// ---------- schizzi ----------
export class Spray {
  constructor(max) {
    this.max = max; this.i = 0; this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.d = new Float32Array(max * 4); this.life = new Float32Array(max); this.ttl = new Float32Array(max); this.gr = new Float32Array(max);
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aD', new THREE.BufferAttribute(this.d, 4).setUsage(THREE.DynamicDrawUsage));
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } }, vertexShader: 'attribute vec4 aD;varying vec3 vA;uniform float uH;void main(){vec4 m=modelViewMatrix*vec4(position,1.);vA=aD.yzw;vA.x*=smoothstep(1.5,5.,-m.z);gl_Position=projectionMatrix*m;gl_PointSize=min(aD.x*uH/max(-m.z,.1),220.);if(vA.z>.5)gl_PointSize=min(gl_PointSize,uH*.011);if(aD.y<=0.||-m.z<1.2)gl_PointSize=0.;}',
      fragmentShader: `varying vec3 vA;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;float a;if(vA.z>.5){a=smoothstep(1.,.5,r);}else{float k=n(p*7.+vA.y*50.)*.6+n(p*17.+vA.y*90.)*.4;a=smoothstep(1.,.1,r+(k-.5)*1.1)*smoothstep(1.,.8,r)*(.5+k*.7);}
      vec3 c=mix(vec3(.72,.86,.9),vec3(1.05,1.0,.94),clamp(.6-p.y*1.1,0.,1.));gl_FragColor=vec4(c,a*vA.x);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
    this.m.frustumCulled = false; this.m.renderOrder = 5;
  }
  add(x, y, z, vx, vy, vz, size, ttl, alpha, drop) { const i = this.i = (this.i + 1) % this.max, a = i * 3, b = i * 4; this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.v[a] = vx; this.v[a + 1] = vy; this.v[a + 2] = vz; this.d[b] = size; this.d[b + 1] = alpha; this.d[b + 2] = Math.random(); this.d[b + 3] = drop ? 1 : 0; this.life[i] = this.ttl[i] = ttl; this.gr[i] = alpha; }
  update(dt) {
    const { p, v, d, life } = this; for (let i = 0; i < this.max; i++) { if (life[i] <= 0) continue; life[i] -= dt; const a = i * 3, b = i * 4, drop = d[b + 3] > .5, dr = 1 - dt * (drop ? .35 : 1.7); v[a] *= dr; v[a + 2] *= dr; v[a + 1] = v[a + 1] * dr - dt * (drop ? 10 : 6.5); p[a] += v[a] * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt; const k = Math.max(0, life[i] / this.ttl[i]); d[b + 1] = this.gr[i] * Math.min(1, k * 1.8) * (life[i] > 0 ? 1 : 0); if (!drop) d[b] += dt * 1.5; }
    this.g.attributes.position.needsUpdate = this.g.attributes.aD.needsUpdate = true;
  }
  burst(x, y, z, vx, vz, f) { const n = Math.min(90, 14 + f * 9); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = (.4 + Math.random()) * Math.min(9, f * .85), dr = i % 3 > 0; this.add(x + Math.cos(a) * .7, y, z + Math.sin(a) * .9, vx * .55 + Math.cos(a) * s, 1.5 + Math.random() * Math.min(9, f * 1.05), vz * .55 + Math.sin(a) * s, dr ? .05 + Math.random() * .08 : .6 + Math.random() * .9, .6 + Math.random() * .8, dr ? .9 : .6, dr); } }
}
