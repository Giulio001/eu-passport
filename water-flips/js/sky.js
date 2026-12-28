// Cielo procedurale di fine pomeriggio, cotto una volta in una cubemap: serve da sfondo, da riflesso e da luce ambiente.
import * as THREE from 'three';
export const SUN = new THREE.Vector3(-.62, .36, -.7).normalize();
const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.;a*=.5;}return s;}`;
const BAKE = `${NOISE}
uniform vec3 uSun; varying vec3 vD;
void main(){
  vec3 d=normalize(vD); float y=max(d.y,0.),s=max(dot(d,uSun),0.);
  vec3 c=mix(vec3(.42,.66,.86),vec3(.035,.17,.50),pow(smoothstep(0.,.75,y),.62));
  c=mix(c,vec3(1.1,.72,.44),exp(-y*8.)*(.22+.7*pow(s,2.)));
  c+=vec3(1.,.72,.42)*(pow(s,8.)*.22+pow(s,60.)*.5+pow(s,500.)*1.5);
  // cumuli
  vec2 p=d.xz/(d.y+.13)*1.05; float n=fbm(p*1.15+3.),cov=smoothstep(.50,.70,n);
  float lit=clamp((fbm(p*1.15+3.+normalize(uSun.xz)*.16)-n)*-3.2+.62,0.,1.);
  vec3 cl=mix(vec3(.42,.50,.66),vec3(1.7,1.45,1.2),lit)+vec3(1.,.7,.4)*pow(s,6.)*.5*(1.-cov*.5);
  c=mix(c,cl,cov*smoothstep(.0,.16,d.y)*.93);
  // rilievi lontani nella foschia
  float az=atan(d.z,d.x); vec2 q=vec2(cos(az),sin(az));
  float r1=.012+.06*pow(fbm(q*3.1+11.),1.6)*smoothstep(.32,.62,fbm(q*1.3+2.)),r2=.006+.035*fbm(q*6.+4.)*smoothstep(.35,.6,fbm(q*1.7+9.));
  vec3 hz=mix(vec3(.66,.80,.88),vec3(1.,.82,.64),pow(s,3.)*.7);
  c=mix(c,mix(vec3(.36,.52,.66),hz,.45),smoothstep(r1+.002,r1-.001,d.y)); c=mix(c,mix(vec3(.24,.42,.52),hz,.3),smoothstep(r2+.0015,r2-.001,d.y));
  if(d.y<0.) c=mix(hz,vec3(.05,.22,.28),smoothstep(0.,-.25,d.y));
  gl_FragColor=vec4(c,1.);
}`;
export function makeSky(renderer, scene, size) {
  const bake = new THREE.Scene();
  bake.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uSun: { value: SUN } }, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: BAKE })));
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(.1, 50, rt); cam.update(renderer, bake);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromCubemap(rt.texture).texture; pm.dispose();
  scene.background = rt.texture; scene.environmentIntensity = .62;
  return rt.texture;
}
