// The energy blades. Each is a forged spine carrying a sheet of light, never a glowing rod:
//   Kael, "Hilal": a curved moon-steel katana spine with an azure cutting edge and a crescent guard.
//   Taro, "Yeşim": a broad leaf-bellied dao of layered jade light with a gold rib and ring pommel.
// Budget: about 700 triangles and 5 draw calls a blade, plus the trail.
import * as THREE from 'three';
import type { FighterId } from '../game/types';

const V = THREE.Vector3;
/** Outline of a blade at t (0 guard, 1 tip): spine and edge offsets, metres; edge is negative y. */
interface Profile { len: number; curve: (t: number) => number; spine: (t: number) => number; edge: (t: number) => number; thick: number }
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const PROFILE: Record<FighterId, Profile> = {
  kael: { len: 1, curve: t => .075 * t * t, spine: t => .017 * (1 - smooth(.90, 1, t)), edge: t => -.036 * (1 - smooth(.86, 1.0, t) * 1.0) - .004, thick: .008 },
  taro: { len: 1, curve: t => .035 * t * t, spine: t => .020 * (1 - smooth(.86, 1, t)) + .012 * smooth(.5, .8, t) * (1 - smooth(.8, .98, t)), edge: t => -(.036 + .050 * smooth(.1, .70, t)) * (1 - smooth(.72, 1, t) ** 1.4) - .002, thick: .011 },
};

const energyVert = `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 p=modelViewMatrix*vec4(position,1.); vV=-p.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*p; }`;
// uv.x along the blade, uv.y 0 at the spine .. 1 at the cutting edge
const energyFrag = `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform vec3 uCol,uDeep; uniform float uTime,uOn,uPow,uKind; uniform sampler2D uNoise;
void main(){ float e=vUv.y; vec3 n1=texture2D(uNoise,vec2(vUv.x*1.3-uTime*.55,e*.35+uTime*.05)).rgb; vec3 n2=texture2D(uNoise,vec2(vUv.x*2.7-uTime*1.1,e*.6)).rgb;
 float edge=ss(.62,1.,e+.10*(n2.r-.5)); float body=.35+.65*n1.g; float veins=mix(ss(.10,.0,abs(fract(vUv.x*9.+e*2.2-uTime*.7)-.5)-.36),ss(.07,.0,abs(fract(e*3.+n1.r*.6)-.5)),uKind);
 vec3 c=mix(uDeep*1.1,uCol*1.5,body*.6+.4*e)+uCol*veins*.9+mix(uCol,vec3(1.),.72)*edge*3.4; float fr=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.); c+=uCol*fr*.8;
 float diss=n2.g*.35+vUv.x*.9; float a=ss(diss-.06,diss,uOn*1.35); c+=uCol*4.*ss(.10,.0,abs(diss-uOn*1.35))*step(uOn,.99); if(a<.05) discard; gl_FragColor=vec4(c*uPow,a); }`;
const haloVert = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const haloFrag = `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; uniform vec3 uCol; uniform float uOn,uPow; void main(){ float y=abs(vUv.y*2.-1.); float g=exp(-y*y*7.)*(1.-y*y)*ss(0.,.10,vUv.x)*ss(1.,.86,vUv.x); gl_FragColor=vec4(uCol*g*.42*uPow*uOn,1.); }`;
const trailVert = `attribute float aAge; attribute float aSide; varying float vA; varying float vS; void main(){ vA=aAge; vS=aSide; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const trailFrag = `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying float vA; varying float vS; uniform vec3 uCol,uDeep; uniform float uPow; uniform sampler2D uNoise; void main(){ float k=1.-clamp(vA,0.,1.), v=clamp(vS,0.,1.); float n=texture2D(uNoise,vec2(k*1.4,v*.9)).r; float lead=v*v*v; float a=k*k*ss(1.,.80,k+.0)*(.70*lead+.26*v*v*ss(.35,.75,n))*ss(0.,.35,v)+pow(k,8.)*.22*v*v; float tip=ss(.90,.97,v)*ss(1.,.975,v)*k*k; vec3 c=mix(uDeep,uCol,k*.6+.4*lead)*a*1.9+vec3(1.)*pow(k,5.)*lead*.9+uCol*tip*.8; gl_FragColor=vec4(c*uPow,1.); }`;

function strip(p: Profile, len: number, part: 'spine' | 'energy'): THREE.BufferGeometry {
  const n = 40, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = t * len, c = p.curve(t) * len, s = c + p.spine(t), e = c + p.edge(t), b = c - .006 * (1 - t);   // b: where steel ends and light begins
    const ring = part === 'spine' ? [[s, 0], [(s + b) / 2, p.thick], [b - .004, p.thick * .72], [b - .004, -p.thick * .72], [(s + b) / 2, -p.thick]] : [[b, p.thick * .62], [(b + e) / 2, p.thick * .50], [e, 0], [(b + e) / 2, -p.thick * .50], [b, -p.thick * .62]];
    ring.forEach((q, j) => { pos.push(x, q[0]!, q[1]!); uv.push(t, part === 'energy' ? [0, .5, 1, .5, 0][j]! : j / 4); });
  }
  const m = 5; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function lathe(pts: [number, number][], seg = 12): THREE.BufferGeometry { return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg).rotateZ(-Math.PI / 2); }

export class Blade {
  /** In world space, not under the fighter's mirrored group. */
  readonly group = new THREE.Group(); readonly trail: THREE.Mesh; readonly light: THREE.PointLight; readonly base = new V(); readonly tip = new V();
  private readonly uni: Record<string, THREE.IUniform>; private readonly halo: THREE.Mesh; private readonly hist: { b: THREE.Vector3; t: THREE.Vector3; time: number }[] = []; private roll = 0; private goal = 0; private readonly prevTip = new V(); private started = false;
  /** 0 = asleep, 1 = lit. */
  on = 0; power = 1; /** tip speed, m/s */ speed = 0; trailOn = 0; private static readonly N = 18; private static readonly SUB = 7;

  constructor(readonly id: FighterId, readonly length: number, color: string, deep: string, noise: THREE.Texture) {
    const p = PROFILE[id], K = id === 'kael'; this.uni = { uCol: { value: new THREE.Color(color) }, uDeep: { value: new THREE.Color(deep) }, uTime: { value: 0 }, uOn: { value: 0 }, uPow: { value: 1 }, uKind: { value: K ? 0 : 1 }, uNoise: { value: noise } };
    const steel = new THREE.MeshStandardMaterial({ color: K ? 0x232a44 : 0x8a6a2c, metalness: .95, roughness: .28 }), trim = new THREE.MeshStandardMaterial({ color: K ? 0xc9d4ee : 0xd8a83e, metalness: 1, roughness: .26 }), wrap = new THREE.MeshStandardMaterial({ color: K ? 0x1c2a78 : 0x7a1f18, roughness: .8 });
    const en = new THREE.ShaderMaterial({ vertexShader: energyVert, fragmentShader: energyFrag, uniforms: this.uni, side: THREE.DoubleSide, transparent: true });
    const add = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.group.add(o); return o; };
    add(strip(p, length, 'spine').translate(.03, 0, 0), steel); add(strip(p, length, 'energy').translate(.03, 0, 0), en);
    // hilt: the fighter's hands sit around x = 0 .. -0.2
    const h = K ? .30 : .20, x0 = .03; const hilt = lathe([[.0, 0], [.0155, 0], [.0165, h * .1], [.0148, h * .5], [.0170, h * .92], [.0150, h], [0, h]], 10).translate(-h + .015, 0, 0).scale(1, 1.18, .82); add(hilt, wrap);
    for (let i = 0; i < (K ? 9 : 6); i++) add(new THREE.TorusGeometry(.0168, .0026, 4, 10).rotateY(Math.PI / 2).rotateX(i * .5).scale(1, 1.18, .86).translate(-h + .03 + (h - .05) * i / (K ? 8.4 : 5.4), 0, 0), i % 2 ? trim : wrap);
    if (K) { const c = new THREE.Shape(); c.absarc(0, 0, .060, .75, Math.PI * 2 - .75, false); c.absarc(.026, 0, .043, Math.PI * 2 - .95, .95, true); const g = new THREE.ExtrudeGeometry(c, { depth: .010, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 1, curveSegments: 18 }).rotateY(Math.PI / 2).rotateX(-Math.PI / 2).translate(x0 - .012, -.006, 0); add(g, trim); add(lathe([[0, 0], [.021, 0], [.024, .012], [.018, .03], [0, .03]]).translate(-h - .012, 0, 0), trim); add(lathe([[0, 0], [.020, 0], [.022, .02], [.016, .05], [0, .05]]).translate(x0 - .015, 0, 0).scale(1, 1.2, .7), trim); }
    else { add(new THREE.TorusGeometry(.030, .0065, 6, 18).translate(-h - .018, 0, 0), trim); const s = new THREE.Shape(); s.moveTo(-.012, 0); s.bezierCurveTo(-.030, .03, .0, .06, .034, .066); s.bezierCurveTo(.018, .044, .022, .02, .030, 0); s.bezierCurveTo(.022, -.03, .03, -.07, .052, -.098); s.bezierCurveTo(.0, -.09, -.026, -.05, -.012, 0); add(new THREE.ExtrudeGeometry(s, { depth: .014, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 1, curveSegments: 10 }).translate(x0 - .012, 0, -.007), trim); }
    const hg = new THREE.PlaneGeometry(length * 1.20, .62, 1, 1).translate(length * .5 + .02, -.01, 0); this.halo = add(hg, new THREE.ShaderMaterial({ vertexShader: haloVert, fragmentShader: haloFrag, uniforms: this.uni, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide })); this.halo.renderOrder = 6;
    this.light = new THREE.PointLight(color, 0, 4, 1.4);
    const n = (Blade.N - 1) * Blade.SUB + 1, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aAge', new THREE.BufferAttribute(new Float32Array(n * 2).fill(1), 1).setUsage(THREE.DynamicDrawUsage)); const side = new Float32Array(n * 2), idx: number[] = []; for (let i = 0; i < n; i++) { side[i * 2 + 1] = 1; if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: trailVert, fragmentShader: trailFrag, uniforms: this.uni, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide })); this.trail.frustumCulled = false; this.trail.renderOrder = 5;
  }

  /** Places the blade: grip and direction in world space. now in seconds. */
  update(grip: THREE.Vector3, dir: THREE.Vector3, scale: number, now: number, dt: number, facing: number, camera: THREE.Camera): void {
    const L = this.length * scale; this.uni.uTime!.value = now; this.uni.uOn!.value = this.on; this.uni.uPow!.value = this.power;
    const d = tA.copy(dir).normalize(), tip = tB.copy(grip).addScaledVector(d, L), vel = tC.subVectors(tip, this.prevTip); if (!this.started) { vel.set(0, 0, 0); this.started = true; } this.prevTip.copy(tip);
    // the flat faces the camera; the cutting edge leads the motion and otherwise rests towards the foe
    const e = tD.crossVectors(d, Z); if (e.lengthSq() < 1e-4) e.set(0, -1, 0); e.normalize(); let want = e.x * facing * .7 - e.y * .5; const sp = vel.length() / Math.max(dt, 1e-3); this.speed = sp; if (sp > 11) want = e.dot(vel); if (sp > 11 || sp < 1.2) this.goal = want >= 0 ? 0 : Math.PI; this.roll += (this.goal - this.roll) * Math.min(1, dt * 34);
    e.applyAxisAngle(d, this.roll); const zz = tE.crossVectors(d, tF.copy(e).negate()); mA.makeBasis(d, tF, zz); this.group.quaternion.setFromRotationMatrix(mA); this.group.position.copy(grip); this.group.scale.setScalar(scale);
    // halo quad turns about the blade towards the camera
    tG.copy(camera.position).sub(grip); tG.addScaledVector(d, -tG.dot(d)).normalize(); const y = tH.crossVectors(tG, d); mA.makeBasis(d, y, tG); this.halo.quaternion.setFromRotationMatrix(mA).premultiply(qA.copy(this.group.quaternion).invert());
    this.base.copy(grip).addScaledVector(d, L * .52); this.tip.copy(tip); this.light.position.copy(grip).addScaledVector(d, L * .5); this.light.position.z += .75; this.light.intensity = 1.35 * this.on * this.power;
    this.record(now);
  }
  private record(now: number): void {
    const h = this.hist, life = .13; if (h.length && now - h[0]!.time < .004) { h[0]!.b.copy(this.base); h[0]!.t.copy(this.tip); } else { const e = h.length >= Blade.N ? h.pop()! : { b: new V(), t: new V(), time: 0 }; e.b.copy(this.base); e.t.copy(this.tip); e.time = now; h.unshift(e); }
    const g = this.trail.geometry, p = g.getAttribute('position') as THREE.BufferAttribute, a = g.getAttribute('aAge') as THREE.BufferAttribute, n = p.count / 2; const at = (i: number): { b: THREE.Vector3; t: THREE.Vector3; time: number } => h[Math.min(h.length - 1, Math.max(0, i))]!;
    for (let i = 0; i < n; i++) {
      const s = i / Blade.SUB, k = Math.floor(s), f = s - k, q0 = at(k - 1), q1 = at(k), q2 = at(k + 1), q3 = at(k + 2); cr(q0.b, q1.b, q2.b, q3.b, f, tA); cr(q0.t, q1.t, q2.t, q3.t, f, tB); p.setXYZ(i * 2, tA.x, tA.y, tA.z); p.setXYZ(i * 2 + 1, tB.x, tB.y, tB.z);
      const age = Math.min(1, (now - (q1.time + (q2.time - q1.time) * f)) / life), v = 1 - (1 - age) * this.trailOn * this.on; a.setX(i * 2, v); a.setX(i * 2 + 1, v);
    }
    p.needsUpdate = a.needsUpdate = true; this.trail.visible = this.trailOn > .01;
  }
  clearTrail(): void { this.hist.length = 0; this.started = false; }
}
function cr(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, o: THREE.Vector3): void { const t2 = t * t, t3 = t2 * t, w0 = -.5 * t3 + t2 - .5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + .5 * t, w3 = .5 * t3 - .5 * t2; o.set(a.x * w0 + b.x * w1 + c.x * w2 + d.x * w3, a.y * w0 + b.y * w1 + c.y * w2 + d.y * w3, a.z * w0 + b.z * w1 + c.z * w2 + d.z * w3); }
const Z = new V(0, 0, 1), tA = new V(), tB = new V(), tC = new V(), tD = new V(), tE = new V(), tF = new V(), tG = new V(), tH = new V(), mA = new THREE.Matrix4(), qA = new THREE.Quaternion();
