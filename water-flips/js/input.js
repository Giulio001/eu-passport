// Tastiera, touch (levetta flottante + pulsanti, gas automatico) e gamepad.
export class Input {
  constructor(el, ui) {
    this.k = {}; this.o = { steer: 0, thr: 0, brake: 0, jump: false, boost: false, pitch: 0 }; this.touch = matchMedia('(pointer:coarse)').matches; this.sx = this.sy = 0; this.tj = this.tb = false; this.onkey = () => {}; this.fwd = 0;
    addEventListener('keydown', e => { if (/INPUT|SELECT/.test(e.target.tagName)) return; if (/^(Arrow|Space)/.test(e.code) && this.active) e.preventDefault(); if (!e.repeat) { if (/KeyW|ArrowUp/.test(e.code)) this.fwd = performance.now(); this.onkey(e.code); } this.k[e.code] = 1; });
    addEventListener('keyup', e => { this.k[e.code] = 0; }); addEventListener('blur', () => { this.k = {}; this.tj = this.tb = false; this.end(); });
    const stick = ui.stick, nub = stick.firstElementChild; this.end = () => { this.id = null; this.sx = this.sy = 0; stick.classList.remove('on'); nub.style.transform = ''; };
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || !this.active) return; this.setTouch(true); if (this.id == null && e.clientX < innerWidth * .55) { this.id = e.pointerId; this.ox = e.clientX; this.oy = e.clientY; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on'); el.setPointerCapture?.(e.pointerId); } });
    el.addEventListener('pointermove', e => { if (e.pointerId !== this.id) return; const R = 52, dx = e.clientX - this.ox, dy = e.clientY - this.oy, l = Math.hypot(dx, dy), k = l > R ? R / l : 1; this.sx = dx * k / R; this.sy = dy * k / R; nub.style.transform = `translate(${dx * k}px,${dy * k}px)`; if (l > R * 1.5) { this.ox += dx * (1 - R * 1.5 / l); this.oy += dy * (1 - R * 1.5 / l); } });
    for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, e => { if (e.pointerId === this.id) this.end(); });
    const hold = (b, key) => { b.addEventListener('pointerdown', e => { e.preventDefault(); this[key] = true; b.classList.add('on'); b.setPointerCapture?.(e.pointerId); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { this[key] = false; b.classList.remove('on'); }); b.addEventListener('contextmenu', e => e.preventDefault()); };
    hold(ui.jump, 'tj'); hold(ui.boost, 'tb'); this.setTouch(this.touch);
  }
  setTouch(v) { this.touch = v; document.body.classList.toggle('touch', v); }
  read(airSince) {
    const k = this.k, o = this.o; let st = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), up = k.KeyW || k.ArrowUp, dn = k.KeyS || k.ArrowDown;
    o.thr = up ? 1 : 0; o.brake = dn ? 1 : 0; o.jump = !!k.Space || this.tj; o.boost = !!(k.ShiftLeft || k.ShiftRight) || this.tb;
    // in volo "avanti" vale come capriola solo se premuto dopo il decollo: chi tiene il gas non si ribalta
    o.pitch = dn ? -1 : up && airSince && this.fwd > airSince ? 1 : 0;
    if (this.touch) { const dz = v => Math.abs(v) < .14 ? 0 : (v - Math.sign(v) * .14) / .86; st = st || dz(this.sx); if (this.sy > .72) { o.brake = Math.max(o.brake, 1); } else o.thr = 1; if (Math.abs(this.sy) > .35) o.pitch = o.pitch || -this.sy; if (this.sy > .35 && Math.abs(this.sy) > Math.abs(this.sx)) o.pitch = -1; }
    const gp = navigator.getGamepads?.()[0]; if (gp?.connected) { const ax = Math.abs(gp.axes[0]) > .15 ? gp.axes[0] : 0, ay = Math.abs(gp.axes[1]) > .3 ? gp.axes[1] : 0; st = st || ax; o.thr = Math.max(o.thr, gp.buttons[7]?.value || 0); o.brake = Math.max(o.brake, gp.buttons[6]?.value || 0); o.jump = o.jump || gp.buttons[0]?.pressed; o.boost = o.boost || gp.buttons[2]?.pressed; o.pitch = o.pitch || -ay; }
    // smussa la tastiera per curve progressive
    o.steer = Math.max(-1, Math.min(1, st)); return o;
  }
}
