// Acqua: maglia polare con onde di Gerstner, scie simulate sulla GPU, schiuma, trasparenza e riflessi.
import * as THREE from 'three';
import { WAVES, Q, N, SIZE, terrain, swell } from './world.js';
import { SUN } from './sky.js';

export const MAXS = 8;
const half = THREE.DataUtils.toHalfFloat;
export const U = { // uniform condivise
  uT: { value: 0 }, uW: { value: WAVES.map(w => new THREE.Vector4(w.dx * w.k, w.dz * w.k, w.w, w.A)) },
  uWL: { value: WAVES.map(w => w.L) }, uTer: { value: null }, uDet: { value: null }, uSun: { value: SUN }, uSky: { value: null },
  uWake: { value: null }, uWC: { value: new THREE.Vector3(0, 0, 96) }, uRefl: { value: null }, uRM: { value: new THREE.Matrix4() }, uRO: { value: 0 },
  uSk: { value: Array.from({ length: MAXS }, () => new THREE.Vector4(0, 0, 0, 0)) },
};
{
  const d = new Uint16Array(N * N * 2); for (let i = 0; i < N * N; i++) { d[i * 2] = half(terrain[i]); d[i * 2 + 1] = half(swell[i]); }
  const t = new THREE.DataTexture(d, N, N, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uTer.value = t;
}
// texture ripetibile: rg = normale delle increspature, b = schiuma cellulare, a = nuvole di schiuma
function detail() {
  const S = 256, H = new Float32Array(S * S), out = new Uint8Array(S * S * 4), TAU = Math.PI * 2; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const comp = []; for (let i = 0; i < 70; i++) { const m = 2 + Math.pow(rnd(), 1.5) * 26, a = (rnd() - .5) * 2.6; const kx = Math.round(Math.cos(a) * m), kz = Math.round(Math.sin(a) * m); if (kx || kz) comp.push([kx, kz, rnd() * TAU, 1 / Math.pow(Math.hypot(kx, kz), 1.15)]); }
  for (const [kx, kz, p, a] of comp) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const s = Math.sin((kx * i + kz * j) / S * TAU + p); H[j * S + i] += a * (s + .35 * s * Math.abs(s)); }
  const cells = Array.from({ length: 110 }, () => [rnd() * S, rnd() * S]), cells2 = Array.from({ length: 420 }, () => [rnd() * S, rnd() * S]);
  const wor = (C, x, y) => { let a = 1e9, b = 1e9; for (const c of C) { let dx = Math.abs(c[0] - x), dy = Math.abs(c[1] - y); if (dx > S / 2) dx = S - dx; if (dy > S / 2) dy = S - dy; const d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; } return Math.sqrt(b) - Math.sqrt(a); };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const o = j * S + i, hx = H[j * S + (i + 1) % S] - H[j * S + (i + S - 1) % S], hz = H[((j + 1) % S) * S + i] - H[((j + S - 1) % S) * S + i];
    const wx = i + H[o] * 5, wy = j + H[((j + 64) % S) * S + i] * 5, w1 = wor(cells, (wx + S) % S, (wy + S) % S), w2 = wor(cells2, (wx + S) % S, (wy + S) % S);
    const f = Math.max(0, 1 - w1 / 6) * .7 + Math.max(0, 1 - w2 / 3.2) * .5;
    out[o * 4] = 128 - hx * 190; out[o * 4 + 1] = 128 - hz * 190; out[o * 4 + 2] = Math.min(255, f * 255); out[o * 4 + 3] = Math.max(0, Math.min(255, 128 + H[o] * 60));
  }
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------- scie: equazione delle onde 2D in una finestra che segue il giocatore ----------
export class Wake {
  constructor(renderer, res) {
    this.r = renderer; this.res = res; this.size = 96; this.c = new THREE.Vector2(1e6, 0); this.acc = 0;
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(res, res, o); this.b = new THREE.WebGLRenderTarget(res, res, o);
    this.st = Array.from({ length: MAXS }, () => new THREE.Vector4()); this.st2 = Array.from({ length: MAXS }, () => new THREE.Vector4());
    this.m = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { t: { value: null }, off: { value: new THREE.Vector2() }, px: { value: 1 / res }, C: { value: new THREE.Vector3() }, S: { value: this.st }, P: { value: this.st2 } },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;uniform sampler2D t;uniform vec2 off;uniform float px;uniform vec3 C;uniform vec4 S[${MAXS}],P[${MAXS}];
      vec4 g(vec2 u){return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?vec4(0.):texture2D(t,u);}
      void main(){vec2 u=v+off;vec4 c=g(u),l=g(u-vec2(px,0)),r=g(u+vec2(px,0)),d=g(u-vec2(0,px)),q=g(u+vec2(0,px));
        float lap=(l.r+r.r+d.r+q.r)*.25-c.r;float vel=(c.g+lap*.42)*.986,h=(c.r+vel)*.994;
        float f=mix(c.b,(l.b+r.b+d.b+q.b)*.25,.06)*.9925-.0004;
        vec2 w=C.xy+(v-.5)*C.z;
        for(int i=0;i<${MAXS};i++){vec4 s=S[i],p=P[i];if(s.w<=0.&&p.z<=0.)continue;vec2 a=p.xy,b=s.xy-a,e=w-a;float k=clamp(dot(e,b)/max(dot(b,b),1e-4),0.,1.);float D=length(e-b*k)/s.z,G=exp(-D*D*2.2);
          vel-=G*s.w;f+=exp(-D*D*3.5)*p.z;}
        vec2 ed=smoothstep(0.,.06,v)*smoothstep(1.,.94,v);float E=ed.x*ed.y;
        gl_FragColor=vec4(clamp(h,-1.2,1.2)*E,clamp(vel,-.5,.5)*E,clamp(f,0.,1.4),1.);}`,
    });
    this.scene = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m); q.frustumCulled = false; this.scene.add(q); this.cam = new THREE.Camera(); this.prev = new Map();
  }
  // skis: [{id,x,z,wet,speed,turn}]
  update(dt, cx, cz, skis) {
    this.acc = Math.min(this.acc + dt, 2.5 / 60); if (this.acc < 1 / 60) return; const steps = Math.floor(this.acc * 60 + 1e-3); this.acc -= steps / 60;
    const tx = this.size / this.res, nx = Math.round(cx / tx) * tx, nz = Math.round(cz / tx) * tx;
    const old = this.r.getRenderTarget();
    for (let s = 0; s < steps; s++) {
      this.m.uniforms.off.value.set((nx - this.c.x) / this.size, (nz - this.c.y) / this.size); this.c.set(nx, nz); this.m.uniforms.C.value.set(nx, nz, this.size);
      for (let i = 0; i < MAXS; i++) {
        const k = skis[i], S = this.st[i], P = this.st2[i]; if (!k || s) { S.w = P.z = 0; continue; }
        const o = this.prev.get(k.id), far = !o || Math.hypot(o[0] - k.x, o[1] - k.z) > 8;
        P.set(far ? k.x : o[0], far ? k.z : o[1], k.wet * Math.min(.5, k.speed * .016 + k.turn * k.speed * .012), 0); S.set(k.x, k.z, .85 + k.speed * .012, k.wet * Math.min(.05, .006 + k.speed * .0016)); this.prev.set(k.id, [k.x, k.z]);
      }
      this.m.uniforms.t.value = this.a.texture; this.r.setRenderTarget(this.b); this.r.render(this.scene, this.cam); [this.a, this.b] = [this.b, this.a];
    }
    this.r.setRenderTarget(old); U.uWake.value = this.a.texture; U.uWC.value.set(nx, nz, this.size);
  }
}

const NW = WAVES.length;
const COMMON = `
uniform float uT;uniform vec4 uW[${NW}];uniform float uWL[${NW}];uniform sampler2D uTer,uWake;uniform vec3 uWC;
vec2 ter(vec2 p){return texture2D(uTer,p/${SIZE}.+.5).rg;}
float att(vec2 g){return mix(.1,1.,smoothstep(1.,8.,-g.x))*g.y;}
vec4 wake(vec2 p){vec2 u=(p-uWC.xy)/uWC.z+.5;return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?vec4(0.):texture2D(uWake,u);}`;

export class Water {
  constructor(q) {
    const R = q.rings, S = q.segs; this.S = S; this.arc = Math.PI * 1.02; const pos = new Float32Array((R + 1) * (S + 1) * 3), idx = []; let r = .5, o = 0; const ratio = Math.pow(4200 / .5, 1 / R);
    for (let i = 0; i <= R; i++) { for (let j = 0; j <= S; j++) { const a = (j / S - .5) * this.arc; pos[o++] = Math.sin(a) * r; pos[o++] = r * Math.max(ratio - 1, this.arc / S); pos[o++] = Math.cos(a) * r; } r *= ratio; }
    for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
    U.uDet.value = detail();
    const mat = this.mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uC: { value: new THREE.Vector2() }, uA: { value: new THREE.Vector2(0, 1) } }, defines: q.refl ? { REFL: 1 } : {},
      vertexShader: `${COMMON}
uniform vec2 uC,uA;varying vec2 vR;varying vec3 vP;varying float vAt,vD;
void main(){
  vec2 l=vec2(position.x*uA.y+position.z*uA.x,position.z*uA.y-position.x*uA.x),p=l+uC;float sp=position.y;vR=p;
  vec2 g=ter(p);float a=att(g);vAt=a;vec3 P=vec3(p.x,0.,p.y);
  for(int i=0;i<${NW};i++){vec4 w=uW[i];float A=w.w*a*smoothstep(.45,.2,sp/uWL[i]),f=dot(w.xy,p)-w.z*uT,k=length(w.xy);P.y+=A*sin(f);P.xz+=w.xy/k*A*${Q}*cos(f);}
  if(sp<1.2)P.y+=wake(P.xz).r*.85;
  vP=P;vec4 mv=viewMatrix*vec4(P,1.);vD=length(mv.xyz);gl_Position=projectionMatrix*mv;
}`,
      fragmentShader: `${COMMON}
uniform sampler2D uDet;uniform samplerCube uSky;uniform vec3 uSun;uniform vec4 uSk[${MAXS}];
#ifdef REFL
uniform sampler2D uRefl;uniform mat4 uRM;
#endif
varying vec2 vR;varying vec3 vP;varying float vAt,vD;
vec3 sky(vec3 d,float l){return textureLod(uSky,d,l).rgb;}
void main(){
  vec3 V=normalize(cameraPosition-vP);vec2 p=vR,w=vP.xz;
  vec3 n=vec3(0.,1.,0.);float jac=1.,ht=0.;
  for(int i=0;i<${NW};i++){vec4 q=uW[i];float f=dot(q.xy,p)-q.z*uT,s=sin(f),c=cos(f),A=q.w*vAt,ka=length(q.xy)*A,fd=smoothstep(uWL[i]*60.,uWL[i]*12.,vD);n.xz-=q.xy*A*c*fd;n.y-=${Q}*ka*s*fd;jac-=${Q}*ka*s;ht+=A*s;}
  // increspature a tre scale
  float calm=mix(.55,1.,smoothstep(.1,.7,vAt));
  vec4 d1=texture2D(uDet,w*.041+vec2(uT*.012,uT*.006)),d2=texture2D(uDet,w.yx*.113+vec2(-uT*.021,uT*.016)),d3=texture2D(uDet,w*.31+vec2(uT*.045,-uT*.03));
  float f1=1./(1.+vD*.004),f2=1./(1.+vD*.018),f3=1./(1.+vD*.06);
  vec2 dn=(d1.rg-.502)*.34*f1+(d2.gr-.502)*.42*f2+(d3.rg-.502)*.36*f3;n.xz+=dn*calm*1.25;
  vec4 wk=wake(w);float foamW=wk.b;
  {float e=uWC.z/256.;vec2 g=vec2(wake(w+vec2(e,0.)).r-wake(w-vec2(e,0.)).r,wake(w+vec2(0.,e)).r-wake(w-vec2(0.,e)).r)/(2.*e);n.xz-=g*.85;}
  n=normalize(n);if(dot(n,V)<.02)n=normalize(n+V*(.04-dot(n,V)));
  float nv=max(dot(n,V),0.),fr=.02+.98*pow(1.-nv,5.);fr*=mix(1.,.72,smoothstep(60.,900.,vD));
  // corpo dell'acqua
  float ground=ter(w).x,dep=max(vP.y-ground,0.);float path=dep*(1.+.8*(1.-nv));
  vec2 sw=w+n.xz*min(dep,3.)*.8;float ca=texture2D(uDet,sw*.075+uT*.02).b*texture2D(uDet,sw*.11-uT*.017).b;
  vec3 sand=vec3(.86,.74,.52)*(.78+.25*texture2D(uDet,w*.03).a)+vec3(1.,.95,.75)*ca*1.5*exp(-dep*.25);
  vec3 trans=exp(-path*vec3(.52,.105,.085));
  vec3 deep=mix(vec3(.002,.07,.125),vec3(.0,.24,.27),exp(-dep*.13));
  vec3 body=sand*trans*.9+deep*(1.-trans);
  vec3 L=uSun;float back=pow(max(dot(-V.xz,normalize(L.xz)),0.),2.)*.75+.25;
  float thin=smoothstep(-.2,1.7,ht)*(1.-nv*.55)+max(0.,1.-jac)*.5;
  body+=vec3(.0,.40,.34)*thin*back*.5; body*=.82+.35*max(dot(n,L),0.);
  float sh=0.;for(int i=0;i<${MAXS};i++){vec4 s=uSk[i];if(s.w>0.){vec2 q=w-s.xy+L.xz/L.y*max(s.z-vP.y,0.)*1.;sh=max(sh,s.w*exp(-dot(q,q)*.62));}}
  body*=1.-sh*.6;
  // riflessi
  vec3 R=reflect(-V,n);R.y=abs(R.y)+.015;R=normalize(R);float rough=clamp(vD*.004,0.,3.);
  vec3 rf=sky(R,rough+1.);
  #ifdef REFL
  {vec4 c=uRM*vec4(vP.x,0.,vP.z,1.);vec2 u=c.xy/c.w+n.xz*vec2(.10,.13);vec4 m=textureLod(uRefl,clamp(u,.002,.998),2.2);m=mix(m,textureLod(uRefl,clamp(u+n.zx*.03,.002,.998),3.2),.4);rf=mix(rf,m.rgb/max(m.a,.01),clamp(m.a,0.,1.)*.85);}
  #endif
  vec3 col=mix(body,rf,clamp(fr*(1.-sh*.3),0.,1.));
  // scintillio del sole
  vec3 Hh=normalize(L+V);float nh=max(dot(n,Hh),0.);float gl=pow(nh,mix(900.,260.,smoothstep(20.,400.,vD)))*7.+pow(nh,90.)*.28;
  col+=vec3(1.,.83,.58)*gl*(1.-sh);
  // schiuma: creste, riva, scie
  float tx=texture2D(uDet,w*.16+n.xz*.1).b,tx2=texture2D(uDet,w*.055+uT*.006).b,cl=texture2D(uDet,w*.021+uT*.003).a;
  float crest=smoothstep(.50,.24,jac+(1.-cl)*.22)*1.05;
  float sd=dep+(cl-.5)*1.2,shore=smoothstep(.75,.05,sd)*.75+.55*smoothstep(.45,.5,fract(sd*.45-uT*.11))*smoothstep(3.2,.6,sd);
  if(ground<-6.)shore=0.;
  float fo=max(crest,max(shore*.95,foamW*1.05)),pat=tx*.75+tx2*.5;
  float a=clamp(smoothstep(1.02-fo,1.32-fo*.55,pat+.28)*min(1.,fo*1.6)+smoothstep(.62,1.25,max(crest,foamW*1.05))*.75,0.,1.);
  a*=mix(1.,.55,smoothstep(80.,500.,vD));
  vec3 fc=vec3(.86,.93,.95)*(.62+.5*max(dot(n,L),0.))+vec3(.12,.08,.03);
  col=mix(col+vec3(.0,.10,.10)*smoothstep(.0,.8,fo)*.5,fc,a*.93);
  // foschia
  vec3 hz=sky(normalize(vec3(-V.x,.02,-V.z)),4.);col=mix(col,hz,1.-exp(-pow(vD*.00062,1.35)));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; mat.side = THREE.DoubleSide;
  }
  update(cam) {
    const e = cam.matrixWorld.elements, st = this.arc / this.S, y = Math.round(Math.atan2(-e[8], -e[10]) / st) * st;
    this.mat.uniforms.uA.value.set(Math.sin(y), Math.cos(y)); const s = .5; this.mat.uniforms.uC.value.set(cam.position.x + e[8] * 1.5, cam.position.z + e[10] * 1.5);
  }
}

// riflesso planare a bassa risoluzione (solo qualità alta)
export class Mirror {
  constructor(res) { this.rt = new THREE.WebGLRenderTarget(res, res, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 2 }); this.cam = new THREE.PerspectiveCamera(); this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), .4); U.uRefl.value = this.rt.texture; }
  render(renderer, scene, cam, hide) {
    const c = this.cam, d = cam.getWorldDirection(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    c.position.set(cam.position.x, -cam.position.y, cam.position.z); c.up.set(up.x, -up.y, up.z).negate(); c.up.set(-up.x, up.y, -up.z);
    c.lookAt(c.position.x + d.x, c.position.y - d.y, c.position.z + d.z); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse); c.updateMatrixWorld();
    U.uRM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const vis = hide.map(o => o.visible), bg = scene.background, sh = renderer.shadowMap.autoUpdate; hide.forEach(o => o.visible = false); scene.background = null; renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [this.plane]; renderer.setRenderTarget(this.rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); renderer.clippingPlanes = [];
    hide.forEach((o, i) => o.visible = vis[i]); scene.background = bg; renderer.shadowMap.autoUpdate = sh;
  }
}
