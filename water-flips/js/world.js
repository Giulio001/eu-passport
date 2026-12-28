// Mondo condiviso fra fisica (CPU) e grafica (GPU): onde, fondale, percorso, rampe.
export const G = 9.81, SIZE = 1600, HALF = SIZE / 2, N = 512, PERIOD = 300, Q = 0.9;
const TAU = Math.PI * 2;

// direzione (gradi), lunghezza (m), ampiezza (m)
export const WAVES = [
  [18, 64, 0.95], [-14, 43, 0.60], [47, 29, 0.42], [-38, 19, 0.26], [72, 13, 0.16], [4, 8.5, 0.095], [-66, 5.5, 0.055],
].map(([deg, L, A]) => {
  const k = TAU / L, a = deg * Math.PI / 180;
  // pulsazione arrotondata: tutte le onde si ripetono esattamente ogni PERIOD secondi
  const w = Math.round(Math.sqrt(G * k) * PERIOD / TAU) * TAU / PERIOD;
  return { dx: Math.cos(a), dz: Math.sin(a), k, w, A, L };
});

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const lerp = (a, b, t) => a + (b - a) * t;

export function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), fx), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx), fy);
}
export function fbm(x, y, o = 4) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5; } return s; }

// ---------- percorso: Catmull-Rom chiusa, ricampionata a passo costante ----------
const CP = [[-120, 300], [60, 320], [230, 270], [310, 130], [250, 0], [330, -140], [240, -290], [60, -300], [-40, -180], [-150, -110], [-290, -190], [-400, -60], [-340, 110], [-260, 215]].map(p => [p[0] * .88, p[1] * .88]);
export const COURSE = (() => {
  const raw = [], n = CP.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [0, 1, 2, 3].map(j => CP[(i + j) % n]);
    for (let s = 0; s < 40; s++) {
      const t = s / 40, t2 = t * t, t3 = t2 * t;
      raw.push([0, 1].map(m => .5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t2 + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t3)));
    }
  }
  let len = 0; const cum = [0];
  for (let i = 0; i < raw.length; i++) { const q = raw[(i + 1) % raw.length]; len += Math.hypot(q[0] - raw[i][0], q[1] - raw[i][1]); cum.push(len); }
  const M = Math.round(len / 4), pts = []; let j = 0;
  for (let i = 0; i < M; i++) {
    const d = i / M * len; while (cum[j + 1] < d) j++;
    const f = (d - cum[j]) / (cum[j + 1] - cum[j]), p = raw[j], q = raw[(j + 1) % raw.length];
    pts.push({ x: lerp(p[0], q[0], f), z: lerp(p[1], q[1], f) });
  }
  pts.forEach((p, i) => { const a = pts[(i + M - 1) % M], b = pts[(i + 1) % M], l = Math.hypot(b.x - a.x, b.z - a.z); p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l; });
  return { pts, len, step: len / M };
})();
export function coursePoint(d) {
  const { pts, len } = COURSE, u = (((d % len) + len) % len) / len * pts.length, i = Math.floor(u) % pts.length, f = u - Math.floor(u);
  const a = pts[i], b = pts[(i + 1) % pts.length];
  return { x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f), tx: a.tx, tz: a.tz };
}
export const GATE_N = 16, GATE_W = 13;
export const GATES = Array.from({ length: GATE_N }, (_, i) => { const p = coursePoint(i * COURSE.len / GATE_N); return { ...p, yaw: Math.atan2(p.tx, p.tz) }; });

// ---------- rampe galleggianti ----------
export const RAMP = { len: 17, w: 9, y0: -1.5, h: 3.7 };
export const RAMPS = [[.095, 5], [.285, -4], [.47, 4], [.66, 0], [.845, -4]].map(([f, off]) => {
  const p = coursePoint(f * COURSE.len); return { x: p.x + p.tz * off, z: p.z - p.tx * off, tx: p.tx, tz: p.tz };
}).concat([[-20, 215, 1, 0], [-250, 60, 0, 1], [120, -160, -.7, .714]].map(([x, z, tx, tz]) => ({ x, z, tx, tz })));
// altezza della superficie della rampa in coordinate locali (u lungo la rampa 0..1)
export const rampY = u => RAMP.y0 + (RAMP.h - RAMP.y0) * (.62 * u + .38 * u * u);
export function rampAt(x, z) {
  for (const r of RAMPS) {
    const dx = x - r.x, dz = z - r.z, a = dx * r.tx + dz * r.tz, s = dx * r.tz - dz * r.tx;
    if (Math.abs(a) < RAMP.len / 2 && Math.abs(s) < RAMP.w / 2) { const u = a / RAMP.len + .5; return { r, u, s, y: rampY(u), slope: (RAMP.h - RAMP.y0) * (.62 + .76 * u) / RAMP.len }; }
  }
  return null;
}

// ---------- isole e fondale ----------
export const ISLANDS = [
  [55, 45, 112, 62], [-190, 12, 84, 40], [425, -20, 118, 75], [70, -415, 125, 58], [-430, -290, 115, 70], [-440, 265, 125, 50],
  [170, 430, 125, 66], [440, 320, 105, 44], [440, -370, 130, 88], [-125, -262, 62, 26], [-150, 440, 80, 30],
].map(([x, z, r, h]) => ({ x, z, r, h }));
const SWELL = [[270, -120, 130, .6], [60, 290, 150, .45], [-330, 0, 130, .5], [150, -270, 100, .35]];
export const terrain = new Float32Array(N * N), swell = new Float32Array(N * N);
(() => {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) / N * SIZE - HALF, z = (j + .5) / N * SIZE - HALF;
    let h = -24 + 5 * fbm(x * .01, z * .01);
    for (const s of ISLANDS) {
      const d = Math.hypot(x - s.x, z - s.z); if (d > s.r * 2.2) continue;
      const e = 1 - d / s.r + (fbm(x * .017 + s.x, z * .017 + s.z) - .47) * .75;
      let y;
      if (e > 0) {
        const m = smooth(.1, .75, e), ridge = 1 - Math.abs(2 * fbm(x * .022, z * .022 + 40, 5) - .95) * 1.7;
        y = Math.min(e * 14, 1.9) + m * s.h * clamp(.35 + .65 * ridge, .15, 1.1);
      } else y = e > -.45 ? e * 9 : -4.05 + (e + .45) * 42;
      h = Math.max(h, y);
    }
    let dc = 1e9; const P = COURSE.pts;
    for (let q = 0; q < P.length; q += 2) { const a = P[q].x - x, b = P[q].z - z, dd = a * a + b * b; if (dd < dc) dc = dd; }
    dc = Math.sqrt(dc);
    if (dc < 70) h = Math.min(h, lerp(-9, 60, Math.pow(smooth(18, 75, dc), 1.6)));
    for (const r of RAMPS) { const d = Math.hypot(x - r.x, z - r.z); if (d < 60) h = Math.min(h, lerp(-8, 50, smooth(28, 60, d))); }
    terrain[j * N + i] = h;
    let w = .84; for (const [sx, sz, sr, a] of SWELL) w += a * Math.exp(-((x - sx) ** 2 + (z - sz) ** 2) / (sr * sr));
    swell[j * N + i] = Math.min(w, 1.42);
  }
})();
function bil(arr, x, z) {
  const u = clamp((x + HALF) / SIZE * N - .5, 0, N - 1.001), v = clamp((z + HALF) / SIZE * N - .5, 0, N - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, o = j * N + i;
  return (arr[o] * (1 - f) + arr[o + 1] * f) * (1 - g) + (arr[o + N] * (1 - f) + arr[o + N + 1] * f) * g;
}
export const groundAt = (x, z) => bil(terrain, x, z);
export const attenAt = (x, z) => lerp(.1, 1, smooth(1, 8, -bil(terrain, x, z))) * bil(swell, x, z);

// Superficie dell'acqua in (x,z): inverte lo spostamento orizzontale di Gerstner con poche iterazioni.
export function sampleWater(x, z, t, o) {
  const att = attenAt(x, z); let rx = x, rz = z;
  for (let it = 0; it < 3; it++) {
    let ox = 0, oz = 0;
    for (const w of WAVES) { const c = Q * w.A * att * Math.cos(w.k * (w.dx * rx + w.dz * rz) - w.w * t); ox += w.dx * c; oz += w.dz * c; }
    rx = x - ox; rz = z - oz;
  }
  let h = 0, nx = 0, ny = 1, nz = 0, vx = 0, vy = 0, vz = 0;
  for (const w of WAVES) {
    const f = w.k * (w.dx * rx + w.dz * rz) - w.w * t, s = Math.sin(f), c = Math.cos(f), A = w.A * att, ka = w.k * A;
    h += A * s; nx -= w.dx * ka * c; nz -= w.dz * ka * c; ny -= Q * ka * s;
    vy -= w.w * A * c; vx += Q * A * w.w * w.dx * s; vz += Q * A * w.w * w.dz * s;
  }
  const l = 1 / Math.hypot(nx, ny, nz);
  o.h = h; o.nx = nx * l; o.ny = ny * l; o.nz = nz * l; o.vx = vx; o.vy = vy; o.vz = vz; return o;
}

// arco di roccia sul percorso + faro: ostacoli circolari
const ap = coursePoint(.56 * COURSE.len);
export const ARCH = { x: ap.x, z: ap.z, tx: ap.tx, tz: ap.tz, R: 21 };
export const PILLARS = [1, -1].map(s => ({ x: ARCH.x + ARCH.tz * ARCH.R * s, z: ARCH.z - ARCH.tx * ARCH.R * s, r: 7.5 }));
