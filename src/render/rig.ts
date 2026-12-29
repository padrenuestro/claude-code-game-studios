// Turns a pose into bones: spine by blending, limbs by two-bone IK, hands wrapped around the hilt, cloth by Verlet chains.
// Works in "char space": +x towards the foe, +y up, +z towards the camera. The parent group mirrors x for the other side.
import * as THREE from 'three';
import { OFFSET, POSE_SIZE } from './poses';

const V = THREE.Vector3, Q = THREE.Quaternion; type V3 = THREE.Vector3; type Q4 = THREE.Quaternion;
const D = Math.PI / 180, X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;

interface Bone { node: THREE.Object3D; parent: number; p0: V3; q0: Q4; p: V3; q: Q4 }
interface Chain { bones: number[]; root: number; pts: V3[]; prev: V3[]; old: V3[]; rest: V3[]; /** where the cloth wants to be; coat skirts stand wider than they were modelled */ aim: V3[]; len: number[]; cfg: ChainCfg; next: number }
interface ChainCfg { stiff: number; tip: number; gravity: number; damp: number; /** share of the air's speed taken up each frame */ wind: number; flutter: number; collide: boolean }
const CFG: Record<string, ChainCfg> = {
  sk: { stiff: .11, tip: .034, gravity: .9, damp: .93, wind: .030, flutter: .0006, collide: true }, tail: { stiff: .02, tip: .002, gravity: .8, damp: .93, wind: .040, flutter: .0011, collide: true },
  ribbon: { stiff: .06, tip: .014, gravity: .70, damp: .945, wind: .052, flutter: .0015, collide: false },
  hair: { stiff: .42, tip: .22, gravity: .35, damp: .86, wind: .03, flutter: .0004, collide: false }, scarf: { stiff: .06, tip: .012, gravity: .80, damp: .945, wind: .055, flutter: .0016, collide: false }, beard: { stiff: .14, tip: .035, gravity: .9, damp: .90, wind: .012, flutter: .0002, collide: false },
};

/** Rotation taking the frame (d0, p0) onto (d1, p1); the second vector of each pair only sets the twist. */
const SIDE = new THREE.Vector3(0, 0, -1);
function frameRot(d0: V3, p0: V3, d1: V3, p1: V3, out: Q4): Q4 {
  const f = (d: V3, p: V3, m: THREE.Matrix4): THREE.Matrix4 => { const x = tA.copy(d).normalize(), z = tB.crossVectors(x, p).normalize(), y = tC.crossVectors(z, x); return m.makeBasis(x, y, z); };
  qA.setFromRotationMatrix(f(d0, p0, mA)); out.setFromRotationMatrix(f(d1, p1, mA)); return out.multiply(qA.invert());
}
const tA = new V(), tB = new V(), tC = new V(), mA = new THREE.Matrix4(), qA = new Q();

export interface World { x: number; y: number; facing: number }

export class Rig {
  readonly bones: Bone[] = []; readonly index = new Map<string, number>(); readonly pose = new Float32Array(POSE_SIZE);
  /** Hilt point between the hands, and blade direction, in char space. */
  readonly grip = new V(); readonly bladeDir = new V(1, 0, 0); readonly chestRef = new V(); /** length of one pose unit on the ground */ readonly leg: number;
  private chains: Chain[] = []; private readonly hip: number; private readonly k: number; private readonly arm: number; private readonly legL: { a: number; b: number }; private readonly armL: { a: number; b: number };
  private readonly spine: number[]; private readonly palm: Record<'l' | 'r', { axis: V3; dir: V3; nrm: V3; center: V3 }>; private readonly curls: { i: number; axis: V3; amt: number; side: 'l' | 'r' }[] = []; private readonly restChest: V3;
  private capsules: { a: V3; b: V3; r: number }[] = []; private time = 0; private settled = false;

  /** model: the loaded glTF scene; scale: size in the game. */
  constructor(readonly model: THREE.Object3D, readonly scale: number, private readonly big: boolean) {
    model.scale.setScalar(scale); model.rotation.y = Math.PI / 2; model.updateMatrixWorld(true);
    const nodes: THREE.Object3D[] = []; let skin: THREE.SkinnedMesh | null = null; model.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh; });
    const inSkin = new Set((skin as unknown as THREE.SkinnedMesh).skeleton.bones as THREE.Object3D[]); model.traverse(o => { if (inSkin.has(o)) nodes.push(o); });
    for (const n of nodes) { const p = new V(), q = new Q(), s = new V(); n.matrixWorld.decompose(p, q, s); this.index.set(n.name, this.bones.length); this.bones.push({ node: n, parent: nodes.indexOf(n.parent!), p0: p.clone(), q0: q.clone(), p, q }); }
    const P = (n: string): V3 => this.bones[this.i(n)]!.p0;
    this.hip = (P('thigh_l').y + P('thigh_r').y) / 2; this.leg = this.hip / .897; this.legL = { a: P('thigh_l').distanceTo(P('calf_l')), b: P('calf_l').distanceTo(P('foot_l')) }; this.armL = { a: P('upperarm_l').distanceTo(P('lowerarm_l')), b: P('lowerarm_l').distanceTo(P('hand_l')) };
    this.arm = this.armL.a + this.armL.b; this.k = this.arm / .502; this.restChest = P('upperarm_l').clone().add(P('upperarm_r')).multiplyScalar(.5); this.spine = ['spine_01', 'spine_02', 'spine_03'].map(n => this.i(n));
    this.palm = { l: this.palmOf('l'), r: this.palmOf('r') }; this.buildFingers(); this.buildChains();
  }
  i(n: string): number { const k = this.index.get(n); if (k === undefined) throw new Error(`bone ${n} missing`); return k; }
  /** Current char-space position of a bone. */
  at(n: string): V3 { return this.bones[this.i(n)]!.p; }

  private palmOf(s: 'l' | 'r'): { axis: V3; dir: V3; nrm: V3; center: V3 } {
    const P = (n: string): V3 => this.bones[this.i(`${n}_${s}`)]!.p0, h = P('hand'), axis = P('index_01').clone().sub(P('pinky_01')).normalize(), mid = P('middle_01').clone().add(P('ring_01')).multiplyScalar(.5), dir = mid.clone().sub(h).normalize();
    const nrm = new V().crossVectors(dir, axis).normalize(); if (nrm.dot(P('middle_03').clone().sub(P('middle_01'))) < 0) nrm.negate(); axis.addScaledVector(dir, -axis.dot(dir)).normalize();
    const L = mid.distanceTo(h); return { axis, dir, nrm, center: h.clone().addScaledVector(dir, L * .86).addScaledVector(nrm, L * .30) };
  }
  private buildFingers(): void {
    for (const s of ['l', 'r'] as const) {
      const pm = this.palm[s]; const ax = new V().crossVectors(pm.dir, pm.nrm).normalize();
      for (const f of FINGERS) for (const j of [1, 2, 3]) this.curls.push({ i: this.i(`${f}_0${j}_${s}`), axis: ax.clone(), amt: [58, 72, 46][j - 1]! + (f === 'pinky' ? 6 : f === 'index' ? -8 : 0), side: s });
      const th = this.bones[this.i(`thumb_02_${s}`)]!.p0.clone().sub(this.bones[this.i(`thumb_01_${s}`)]!.p0).normalize(), ta = new V().crossVectors(th, pm.nrm).normalize(); for (const j of [1, 2, 3]) this.curls.push({ i: this.i(`thumb_0${j}_${s}`), axis: ta.clone(), amt: [22, 34, 34][j - 1]!, side: s });
    }
  }
  private buildChains(): void {
    const groups = new Map<string, number[]>(); this.bones.forEach((b, i) => { const m = /^(sk\d+|tail\d+|hair[A-Z]|scarf\d+|beard)_(\d+)$/.exec(b.node.name); if (m) { const g = groups.get(m[1]!) ?? []; g[+m[2]!] = i; groups.set(m[1]!, g); } });
    for (const [name, bones] of groups) {
      const pts = bones.map(i => this.bones[i]!.p0.clone()), n = pts.length, last = pts[n - 1]!.clone().add(pts[n - 1]!.clone().sub(pts[Math.max(0, n - 2)]!)); if (n === 1) last.y -= .05; pts.push(last);
      this.chains.push({ bones, root: this.bones[bones[0]!]!.parent, pts, prev: pts.map(p => p.clone()), old: pts.map(p => p.clone()), rest: pts.map(p => p.clone()), aim: pts.map((p, i) => { const q = p.clone(), t = i / n; if (name === 'tail3' || name === 'tail4') { const lo = name === 'tail4' ? 1 : 0; q.copy(pts[0]!); q.x -= (.86 - .16 * lo) * t; q.y -= (.20 + .26 * lo) * t * t; q.z += (.10 + .16 * lo) * t; } if (name.startsWith('sk')) { q.x *= 1 + (q.x < 0 ? 1.25 : .45) * t; if (q.x < 0) q.y += .20 * t * t; q.z *= 1 + .30 * t; q.y += .05 * t * t; } if (name.startsWith('scarf')) { const lo = name.endsWith('1') ? 1 : 0; q.copy(pts[0]!); q.x -= 1.15 * t; q.y += .16 * Math.sin(Math.min(1, t * 1.6) * Math.PI) - (.10 + .30 * lo) * t * t; q.z += (.34 + .20 * lo) * Math.min(1, t * 2.2); } return q; }), len: pts.slice(1).map((p, i) => p.distanceTo(pts[i]!)), cfg: name === 'tail3' || name === 'tail4' ? CFG.ribbon! : CFG[name.replace(/[\dA-Z]+$/, '')]!, next: -1 });
    }
    const sk = this.chains.filter(c => c.bones.length && this.bones[c.bones[0]!]!.node.name.startsWith('sk')).sort((a, b) => parseInt(this.bones[a.bones[0]!]!.node.name.slice(2)) - parseInt(this.bones[b.bones[0]!]!.node.name.slice(2)));
    sk.forEach((c, i) => { if (i < sk.length - 1) c.next = this.chains.indexOf(sk[i + 1]!); });
  }

  private rot(b: number, delta: Q4): void { const o = this.bones[b]!; o.q.copy(delta).multiply(o.q0); }
  /** Places bone b's origin from its parent's transform. */
  private place(b: number): V3 { const o = this.bones[b]!, r = this.bones[o.parent]!; qB.copy(r.q0).invert(); vA.copy(o.p0).sub(r.p0).applyQuaternion(qB).applyQuaternion(r.q); return o.p.copy(r.p).add(vA); }
  private static euler(yaw: number, pitch: number, roll: number, out: Q4): Q4 { return out.setFromAxisAngle(Y, -yaw * D).multiply(qC.setFromAxisAngle(Z, -pitch * D)).multiply(qC.setFromAxisAngle(X, roll * D)); }

  /** Solves all bones for this.pose. curlL and curlR: 0 open, 1 fist. */
  solve(lookY: number, curlL: number, curlR: number, breathe: number): void {
    const a = this.pose, g = (c: keyof typeof OFFSET, i: number): number => a[OFFSET[c] + i]!, H = this.hip, k = this.k, B = this.bones, leg = H / .897;
    // pelvis and spine
    const pel = this.i('pelvis'), root = B[pel]!.parent; if (root >= 0) { B[root]!.q.copy(B[root]!.q0); B[root]!.p.copy(B[root]!.p0); }
    const dP = Rig.euler(g('pr', 0), g('pr', 1), g('pr', 2), new Q()), dC = Rig.euler(g('c', 0), g('c', 1), g('c', 2), new Q()); this.rot(pel, dP); B[pel]!.p.set(g('p', 0) * leg, H * g('p', 1) + breathe * .004, g('p', 2) * leg);
    this.spine.forEach((s, i) => { this.place(s); this.rot(s, new Q().slerpQuaternions(dP, dC, [.34, .70, 1][i]!)); });
    const ch = this.spine[2]!; this.chestRef.copy(this.restChest).sub(B[ch]!.p0).applyQuaternion(dC).add(B[ch]!.p); this.chestRef.y += breathe * .006;
    // head looks at the foe
    const nk = this.i('neck_01'), hd = this.i('head'), dH = Rig.euler(g('h', 0) + g('c', 0) * .10, g('h', 1) * -1 + lookY, 0, new Q()); if (Math.abs(g('c', 1)) > 60) dH.slerp(dC, .85);
    this.place(nk); this.rot(nk, new Q().slerpQuaternions(dC, dH, this.big ? .55 : .5)); this.place(hd); this.rot(hd, dH);
    // legs
    this.capsules = [];
    for (const s of ['l', 'r'] as const) {
      const c = s === 'l' ? 'lf' : 'rf', th = this.i(`thigh_${s}`), ca = this.i(`calf_${s}`), ft = this.i(`foot_${s}`), ba = this.i(`ball_${s}`), hip = this.place(th).clone(), ank0 = B[ft]!.p0.y, heel = g(c, 4), yaw = g(c, 3), flat = B[th]!.p0.z * .55;
      const ballDist = Math.abs(B[ba]!.p0.x - B[ft]!.p0.x), hl = Math.max(0, heel) * D, dF = Rig.euler(yaw, heel, 0, new Q());
      const tgt = new V(g(c, 0) * leg, g(c, 2) * leg + ank0 + Math.sin(hl) * ballDist, g(c, 1) * leg + flat); tgt.x += (1 - Math.cos(hl)) * ballDist * Math.cos(yaw * D); tgt.z += (1 - Math.cos(hl)) * ballDist * Math.sin(yaw * D);
      const lean = Math.abs(g('pr', 1)) > 55 ? 1 : 0, pole = new V(Math.cos(yaw * .75 * D), lean * .9 + .12, Math.sin(yaw * .75 * D)); pole.z += s === 'r' ? .18 : -.10;
      const knee = this.ik(hip, tgt, this.legL.a, this.legL.b, pole, .998), hinge = vE.crossVectors(pole, vF.copy(tgt).sub(hip)).normalize().clone();   // both bones turn about the knee's own axis, so a raised thigh never rolls over
      frameRot(vB.copy(B[ca]!.p0).sub(B[th]!.p0), SIDE, vC.copy(knee).sub(hip), hinge, qD); this.rot(th, qD); this.place(ca); frameRot(vB.copy(B[ft]!.p0).sub(B[ca]!.p0), SIDE, vC.copy(tgt).sub(knee), hinge, qD); this.rot(ca, qD); this.place(ft); this.rot(ft, dF); this.place(ba); this.rot(ba, heel > 0 ? Rig.euler(yaw, 0, 0, new Q()) : dF);
      const w = this.scale * (this.big ? 1.25 : 1); this.capsules.push({ a: hip, b: knee.clone(), r: .128 * w }, { a: knee.clone(), b: tgt.clone(), r: .105 * w });
    }
    this.capsules.push({ a: B[pel]!.p.clone(), b: B[this.spine[1]!]!.p.clone(), r: .125 * this.scale * (this.big ? 1.2 : 1) });
    // blade and arms
    const az = g('b', 0) * D, el = g('b', 1) * D; this.bladeDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)); this.grip.set(g('g', 0), g('g', 1), g('g', 2)).multiplyScalar(k).add(this.chestRef);
    const two = g('two', 0); this.armTo('r', this.grip, this.bladeDir, null, 1);
    const off = vD.set(g('o', 0), g('o', 1), g('o', 2)).multiplyScalar(k).add(this.chestRef).clone(), on = this.grip.clone().addScaledVector(this.bladeDir, -.115 * this.scale), oa = g('od', 0) * D, oe = g('od', 1) * D, dir = new V(Math.cos(oe) * Math.cos(oa), Math.sin(oe), Math.cos(oe) * Math.sin(oa));
    this.armTo('l', off.lerp(on, two), this.bladeDir, dir, two); this.fingers(curlL * (1 - two) + two, curlR);
  }

  private ik(a: V3, t: V3, l1: number, l2: number, pole: V3, max = .995): V3 {
    const d = new V().subVectors(t, a); let L = d.length(); const lim = (l1 + l2) * max; if (L > lim) { d.multiplyScalar(lim / L); t.copy(a).add(d); L = lim; } const min = Math.abs(l1 - l2) + .02; if (L < min) L = min;
    d.normalize(); const c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), s = Math.sqrt(Math.max(0, 1 - c * c)), p = pole.clone().addScaledVector(d, -pole.dot(d)); if (p.lengthSq() < 1e-6) p.copy(Y); p.normalize(); return new V().copy(a).addScaledVector(d, l1 * c).addScaledVector(p, l1 * s);
  }

  /** Reaches for a point on the hilt (w = 1) or an open palm facing the foe with fingers along open (w = 0). */
  private armTo(s: 'l' | 'r', target: V3, blade: V3, open: V3 | null, w: number): void {
    const B = this.bones, cl = this.i(`clavicle_${s}`), ua = this.i(`upperarm_${s}`), la = this.i(`lowerarm_${s}`), ha = this.i(`hand_${s}`), pm = this.palm[s], side = s === 'r' ? 1 : -1, chQ = new Q().copy(B[this.spine[2]!]!.q).multiply(qB.copy(B[this.spine[2]!]!.q0).invert());
    this.place(cl); this.rot(cl, chQ); this.place(ua); const cd = vA.copy(target).sub(B[ua]!.p); const far = THREE.MathUtils.clamp((cd.length() / this.arm - .72) / .4, 0, 1) * .22, up = THREE.MathUtils.clamp((target.y - B[ua]!.p.y) / this.arm, 0, 1) * .30;
    const cDir = vB.copy(B[ua]!.p).sub(B[cl]!.p).normalize(), want = vC.copy(cDir).addScaledVector(cd.normalize(), far).addScaledVector(Y, up).normalize(); this.rot(cl, new Q().setFromUnitVectors(cDir, want).multiply(chQ)); const sh = this.place(ua).clone();
    // hand frame: grip axis along the blade, fingers continuing the forearm
    const reach = new V().copy(target).sub(sh); reach.y += .16 * this.scale; const fd = reach.clone().addScaledVector(blade, -reach.dot(blade)); if (fd.lengthSq() < 1e-4) fd.copy(Z).multiplyScalar(-side); fd.normalize(); const axis = blade.clone().addScaledVector(fd, .22).normalize(); fd.addScaledVector(axis, -fd.dot(axis)).normalize();
    const hq = frameRot(pm.axis, pm.dir, axis, fd, new Q());
    if (open && w < 1) { const ax2 = new V(.15, 0, side * -1).applyQuaternion(chQ), od = open.clone(); ax2.crossVectors(od, vE.set(1, .1, 0)).normalize(); const n0 = pm.nrm, hq2 = frameRot(pm.dir, n0, od, vE.set(1, 0, 0).addScaledVector(od, -od.x), new Q()); hq.slerpQuaternions(hq2, hq, w); }
    const wrist = new V().copy(B[ha]!.p0).sub(pm.center).applyQuaternion(hq).add(target);
    const pole = new V(-.45, -.80, side * .55).applyQuaternion(chQ); pole.y -= .35; if (s === 'l') pole.x -= .15;
    const elbow = this.ik(sh, wrist, this.armL.a, this.armL.b, pole), hinge0 = vE.copy(B[la]!.p0).sub(B[ua]!.p0).cross(vF.copy(B[ha]!.p0).sub(B[la]!.p0)).normalize().clone(), e1 = elbow.clone().sub(sh), e2 = wrist.clone().sub(elbow), hinge1 = new V().crossVectors(e1, e2); if (hinge1.lengthSq() < 1e-8) hinge1.crossVectors(e1, pole).negate(); hinge1.normalize();
    frameRot(vB.copy(B[la]!.p0).sub(B[ua]!.p0), hinge0, e1, hinge1, qD); this.rot(ua, qD); this.place(la); const fore0 = vB.copy(B[ha]!.p0).sub(B[la]!.p0).clone(), fr = frameRot(fore0, hinge0, e2, hinge1, new Q());
    // share the wrist's twist with the forearm so the skin does not wring
    const rel = fr.clone().invert().multiply(hq), ax = fore0.normalize(), dot = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, tw = new Q(ax.x * dot, ax.y * dot, ax.z * dot, rel.w).normalize(); let ang = 2 * Math.atan2(tw.x * ax.x + tw.y * ax.y + tw.z * ax.z, tw.w); if (ang > Math.PI) ang -= 2 * Math.PI; if (ang < -Math.PI) ang += 2 * Math.PI;
    this.rot(la, fr.multiply(new Q().setFromAxisAngle(ax, ang * .55))); this.place(ha); this.rot(ha, hq);
  }
  private fingers(l: number, r: number): void { for (const c of this.curls) { const b = this.bones[c.i]!, p = this.bones[b.parent]!; this.place(c.i); qD.copy(p.q).multiply(qB.copy(p.q0).invert()); b.q.copy(qD).multiply(qB.setFromAxisAngle(c.axis, (c.side === 'l' ? l : r) * c.amt * D * (this.big ? .82 : 1))).multiply(b.q0); } }

  /** One 60 Hz step of hair, coat tails and scarves. Points live in world space so running and turning drag them. */
  stepCloth(w: World, wind: number): void {
    this.time += 1 / 60; const f = w.facing, S = this.scale, toW = (p: V3): V3 => p.set(w.x + f * p.x, p.y + w.y, p.z), caps = this.capsules.map(c => ({ a: toW(c.a.clone()), b: toW(c.b.clone()), r: c.r }));
    const snap = !this.settled; this.settled = true;
    for (const c of this.chains) {
      const r = this.bones[c.root]!, dq = qD.copy(r.q).multiply(qB.copy(r.q0).invert()), goal = c.aim.map(p => toW(new V().copy(p).sub(r.p0).applyQuaternion(dq).add(r.p))), n = c.pts.length, cf = c.cfg;
      for (let i = 0; i < n; i++) {
        c.old[i]!.copy(c.pts[i]!); const p = c.pts[i]!, q = c.prev[i]!; if (snap) { p.copy(goal[i]!); q.copy(p); continue; } if (i === 0) { q.copy(p); p.copy(goal[0]!); continue; }
        const t = i / (n - 1), vx = (p.x - q.x) * cf.damp, vy = (p.y - q.y) * cf.damp, vz = (p.z - q.z) * cf.damp, sp = Math.hypot(vx, vy, vz), lim = sp > .11 ? .11 / sp : 1; q.copy(p); const ph = this.time * 7.5 - i * 1.05 + c.bones[0]! * 1.7, gust = .75 + .25 * Math.sin(this.time * .9 + 1.3) + .2 * Math.sin(this.time * 2.7);
        p.x += vx * lim + (wind * gust - vx) * cf.wind; p.y += vy * lim - .0026 * cf.gravity * S + (Math.sin(ph) + .5 * Math.sin(ph * 1.7 + 2)) * cf.flutter; p.z += vz * lim + (Math.abs(wind) * .32 - vz) * cf.wind + Math.sin(ph * .8 + 1) * cf.flutter * .8; p.lerp(goal[i]!, THREE.MathUtils.lerp(cf.stiff, cf.tip, t));
      }
    }
    if (snap) return;
    for (let it = 0; it < 3; it++) for (const c of this.chains) {
      const n = c.pts.length;
      for (let i = 1; i < n; i++) { const p = c.pts[i]!, a = c.pts[i - 1]!; vA.subVectors(p, a); const L = vA.length() || 1; if (i === 1) p.copy(a).addScaledVector(vA, c.len[0]! / L); else { const e = (L - c.len[i - 1]!) / L; p.addScaledVector(vA, -e * .7); a.addScaledVector(vA, i > 1 ? e * .3 : 0); } }
      // cloth bends but does not fold flat on itself
      for (let i = 2; i < n; i++) { const p = c.pts[i]!, a = c.pts[i - 2]!, m = (c.len[i - 1]! + c.len[i - 2]!) * .74; vA.subVectors(p, a); const L = vA.length() || 1; if (L < m) p.addScaledVector(vA, (m - L) / L * .5); }
      if (c.next >= 0) { const o = this.chains[c.next]!; for (let i = 1; i < Math.min(n, o.pts.length); i++) { const L0 = c.rest[i]!.distanceTo(o.rest[i]!); vA.subVectors(o.pts[i]!, c.pts[i]!); const L = vA.length() || 1; const e = L > L0 * 1.35 ? (L - L0 * 1.35) / L : L < L0 * .45 ? (L - L0 * .45) / L : 0; c.pts[i]!.addScaledVector(vA, e * .25); o.pts[i]!.addScaledVector(vA, -e * .25); } }
      if (c.cfg.collide) for (let i = 1; i < n; i++) { const p = c.pts[i]!; for (const q of caps) { vB.subVectors(q.b, q.a); const t = THREE.MathUtils.clamp(vC.subVectors(p, q.a).dot(vB) / vB.lengthSq(), 0, 1); vC.copy(q.a).addScaledVector(vB, t); vA.subVectors(p, vC); const L = vA.length(), rr = q.r * 1.10; if (L < rr && L > 1e-5) p.addScaledVector(vA, (rr - L) / L * .8); } }
      for (let i = 1; i < n; i++) if (c.pts[i]!.y < .035) c.pts[i]!.y = .035;
    }
  }

  /** Writes every bone. alpha blends the last two cloth steps. */
  apply(w: World, alpha: number): void {
    const f = w.facing;
    for (const c of this.chains) {
      const r = this.bones[c.root]!, dq = new Q().copy(r.q).multiply(qB.copy(r.q0).invert()), pt = (i: number): V3 => { const p = vD.lerpVectors(c.old[i]!, c.pts[i]!, alpha).clone(); return p.set((p.x - w.x) * f, p.y - w.y, p.z); }; let a = this.place(c.bones[0]!).clone();
      c.bones.forEach((b, i) => { const n = pt(i + 1), o = this.bones[b]!, d0 = vA.copy(c.rest[i + 1]!).sub(c.rest[i]!).applyQuaternion(dq).normalize(), d1 = vB.copy(n).sub(a).normalize(); o.p.copy(a); o.q.setFromUnitVectors(d0, d1).multiply(dq).multiply(o.q0); a = a.clone().addScaledVector(d1, c.len[i]!); });
    }
    for (const b of this.bones) {
      const r = b.parent >= 0 ? this.bones[b.parent]! : null;
      if (r) { qB.copy(r.q).invert(); b.node.quaternion.copy(qB).multiply(b.q); b.node.position.copy(b.p).sub(r.p).applyQuaternion(qB).divideScalar(this.scale); }
    }
  }
  resetCloth(): void { this.settled = false; }
}
const vA = new V(), vB = new V(), vC = new V(), vD = new V(), vE = new V(), vF = new V(), qB = new Q(), qC = new Q(), qD = new Q();
