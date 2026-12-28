// Multiplayer. Due trasporti con la stessa interfaccia: la stanza dal vivo di claude.ai oppure il server WebSocket di server.js.
// Ogni giocatore pubblica il proprio stato ("presence"); niente di ciò che arriva dagli altri è considerato affidabile.
export class Net {
  constructor() { this.kind = null; this.me = null; this.code = null; this.list = []; this.last = {}; this.onstatus = () => {}; }
  async init() {
    if (window.claude?.use) { try { this.room = await window.claude.use('room'); } catch { this.room = null; } if (this.room) this.kind = 'room'; }
    else if (/^https?:$/.test(location.protocol)) this.kind = 'ws';
    this.onstatus(this.kind ? 'ready' : 'solo'); return this.kind;
  }
  async join(code) {
    if (this.code === code && this.on) return true; this.leave(); this.code = code; const tok = this.tok = {};
    if (this.kind === 'room') {
      try { const r = await this.room.join(code); if (this.tok !== tok) { r.leave(); return false; } this.r = r; this.on = true; r.onConnection(c => this.onstatus(c ? 'on' : 'off'), () => { this.on = false; this.list = []; this.onstatus('solo'); }); r.onPeers(c => { this.list = c.peers.map(p => ({ id: p.peer, me: p.sameTab, p: p.presence || {} })); this.me = this.list.find(p => p.me)?.id || this.me; }, () => { this.on = false; this.list = []; }); r.presence(this.last).catch(() => {}); return true; }
      catch { this.on = false; this.onstatus('solo'); return false; }
    }
    if (this.kind === 'ws') return new Promise(res => {
      const w = this.ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws'), map = new Map(); const pub = () => { this.list = [...map].map(([id, p]) => ({ id, me: id === this.me, p })); };
      const fail = setTimeout(() => { w.close(); res(false); }, 5000);
      w.onopen = () => w.send(JSON.stringify({ t: 'join', room: code, p: this.last }));
      w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'full') { clearTimeout(fail); this.me = m.id; map.clear(); for (const [id, p] of m.peers) map.set(id, p); this.on = true; this.onstatus('on'); res(true); } else if (m.t === 'p') { const o = { ...(map.get(m.id) || {}), ...m.p }; for (const k in o) if (o[k] === null) delete o[k]; map.set(m.id, o); } else if (m.t === 'left') map.delete(m.id); pub(); };
      w.onerror = () => {}; w.onclose = () => { clearTimeout(fail); if (this.ws !== w) return; const was = this.on; this.on = false; this.list = []; this.onstatus(was ? 'off' : 'solo'); res(false); if (was) this.retry = setTimeout(() => { if (this.tok === tok) { const c = this.code; this.code = null; this.join(c); } }, 1500); };
    });
    return false;
  }
  set(patch) { for (const k in patch) if (patch[k] === null) delete this.last[k]; else this.last[k] = patch[k]; if (!this.on) return; if (this.kind === 'room') this.r.presence(patch).catch(() => {}); else if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 20000) this.ws.send(JSON.stringify({ t: 'p', p: patch })); }
  leave() { clearTimeout(this.retry); this.tok = null; this.on = false; this.list = []; this.me = null; try { this.r?.leave(); } catch {} const w = this.ws; this.r = this.ws = null; w?.close(); this.code = null; }
}
export const num = (v, a, b, d = 0) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d;
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
// stato compatto: in acqua si invia l'altezza sopra l'onda (gli orologi differiscono), in volo quella assoluta
export function pack(s, waterH) { const air = s.air > .12; return [r2(s.pos.x), r2(air ? s.pos.y : s.pos.y - waterH), r2(s.pos.z), r3(s.q.x), r3(s.q.y), r3(s.q.z), r3(s.q.w), r2(s.vel.x), r2(s.vel.y), r2(s.vel.z), r2(s.steer), r2(s.wet), (air ? 1 : 0) | (s.boosting ? 2 : 0) | (s.crash > 0 ? 4 : 0) | (s.trick ? 8 : 0)]; }
export function unpack(a) { if (!Array.isArray(a) || a.length < 13) return null; const n = (i, m) => num(a[i], -m, m); const q = [n(3, 1), n(4, 1), n(5, 1), n(6, 1)], l = Math.hypot(...q); if (l < .1) return null; return { x: n(0, 900), y: n(1, 60), z: n(2, 900), q: q.map(v => v / l), v: [n(7, 60), n(8, 60), n(9, 60)], steer: n(10, 1), wet: num(a[11], 0, 1), f: a[12] | 0 }; }
