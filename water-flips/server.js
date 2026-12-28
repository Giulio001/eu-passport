// Server autonomo: file statici + stanze WebSocket. Avvio: npm install && npm start  (porta 8080 o $PORT)
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { randomBytes } from 'node:crypto'; import { WebSocketServer } from 'ws';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const srv = http.createServer(async (q, r) => {
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; } if (p === '/') p = '/index.html';
  if (!/^\/(index\.html|style\.css|js\/[a-z]+\.js)$/.test(p)) { r.writeHead(404).end('404'); return; } // solo i file del gioco
  try { const b = await readFile(path.join(ROOT, p)); r.writeHead(200, { 'content-type': TYPES[path.extname(p)], 'cache-control': 'no-cache' }).end(b); } catch { r.writeHead(404).end('404'); }
});
const rooms = new Map(), MAX = 12, wss = new WebSocketServer({ server: srv, path: '/ws', maxPayload: 8192 });
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
wss.on('connection', ws => {
  let room = null, name = ''; const id = randomBytes(6).toString('hex'), me = { ws, p: {} }; let n = 0, t0 = Date.now(); ws.alive = true; ws.on('pong', () => ws.alive = true); ws.on('error', () => {});
  const all = m => { const s = JSON.stringify(m); for (const c of room.values()) if (c.ws.readyState === 1 && c.ws.bufferedAmount < 1e5) c.ws.send(s); };
  const merge = p => { for (const [k, v] of Object.entries(p)) { if (!/^[a-z]{1,8}$/.test(k)) continue; if (v === null) delete me.p[k]; else me.p[k] = v; } };
  ws.on('message', d => {
    if (Date.now() - t0 > 1000) { t0 = Date.now(); n = 0; } if (++n > 60) return; let m; try { m = JSON.parse(d); } catch { return; }
    if (m?.t === 'join' && !room && /^[a-z0-9][a-z0-9_.-]{0,47}$/.test(m.room)) { name = m.room; room = rooms.get(name) || new Map(); if (room.size >= MAX) { room = null; ws.close(4001, 'piena'); return; } rooms.set(name, room); if (plain(m.p)) merge(m.p); room.set(id, me); ws.send(JSON.stringify({ t: 'full', id, peers: [...room].map(([i, c]) => [i, c.p]) })); all({ t: 'p', id, p: me.p }); }
    else if (m?.t === 'p' && room && plain(m.p)) { merge(m.p); all({ t: 'p', id, p: m.p }); }
  });
  ws.on('close', () => { if (!room) return; room.delete(id); all({ t: 'left', id }); if (!room.size) rooms.delete(name); });
});
setInterval(() => { for (const c of wss.clients) { if (!c.alive) { c.terminate(); continue; } c.alive = false; c.ping(); } }, 15000);
const port = process.env.PORT || 8080; srv.listen(port, () => console.log(`Water Flips su http://localhost:${port}`));
