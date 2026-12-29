// Shows one simulated fighter: picks and blends clips, solves the rig, steps cloth, moves the blade.
import * as THREE from 'three';
import type { Fighter } from '../game/fighter';
import { ROSTER, RULES, type MoveId } from '../game/types';
import { Blade } from './blade';
import { MOVES_CLIPS, OFFSET, POSE_SIZE, sample, STATE_CLIPS, type StateClip } from './poses';
import { Rig, type World } from './rig';

export interface CharacterMaps { color: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture }

export class FighterView {
  readonly group = new THREE.Group(); readonly rig: Rig; readonly blade: Blade; readonly material: THREE.MeshStandardMaterial;
  /** World positions of both feet and the hips, for contact shadows. */
  readonly contacts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private key = ''; private readonly target = new Float32Array(POSE_SIZE); private readonly offset = new Float32Array(POSE_SIZE); private readonly last = new Float32Array(POSE_SIZE); private fadeT = 1; private fadeLen = 1; private walkPhase = 0; private readonly world: World = { x: 0, y: 0, facing: 1 }; private time = 0; private flashV = 0; private prevX = 0; private prevY = 0; private winLit = 1; private readonly uni = { uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 1, 1) }, uRim: { value: new THREE.Color(1.0, .78, .86) }, uRimPow: { value: 1 }, uLining: { value: new THREE.Color() } }; private parryT = 9; private kickV = 0; private kickX = 0; private readonly feet: Foot[] = [foot(), foot()]; private still = 0; private started = false;

  constructor(readonly sim: Fighter, model: THREE.Object3D, maps: CharacterMaps, noise: THREE.Texture) {
    const st = ROSTER[sim.id]; this.rig = new Rig(model, st.scale, sim.id === 'taro'); this.blade = new Blade(sim.id, st.blade_length, st.color, st.color_deep, noise);
    const m = this.material = new THREE.MeshStandardMaterial({ map: maps.color, normalMap: maps.normal, roughnessMap: maps.orm, metalnessMap: maps.orm, aoMap: maps.orm, aoMapIntensity: .8, metalness: 1, roughness: 1, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.1, 1.1) });
    m.onBeforeCompile = s => {      // moonlit rim from behind, and the white-hot flash of a hit
      Object.assign(s.uniforms, this.uni); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFlash,uRimPow; uniform vec3 uFlashCol,uRim,uLining;').replace('#include <map_fragment>', '#include <map_fragment>\nif(!gl_FrontFacing) diffuseColor.rgb=uLining*(.5+diffuseColor.g);').replace('#include <opaque_fragment>', `{ vec3 nn=normalize(normal), vv=normalize(vViewPosition); float f=pow(1.-clamp(dot(nn,vv),0.,1.),2.6); float up=smoothstep(-.35,.9,nn.y+.25*abs(nn.x)); outgoingLight+=uRim*f*up*uRimPow*(gl_FrontFacing?1.:.15)*(.13+diffuseColor.rgb*1.25); outgoingLight=mix(outgoingLight,outgoingLight*1.5+uFlashCol*(.10+2.4*f),uFlash); outgoingLight=min(outgoingLight,vec3(9.)); }\n#include <opaque_fragment>`);
    };
    this.uni.uLining.value.set(sim.id === 'kael' ? 0x1a35d8 : 0x8a4a12); model.traverse(o => { const k = o as THREE.SkinnedMesh; if (k.isSkinnedMesh) { k.material = m; k.frustumCulled = false; } }); this.group.add(model);
  }
  flash(v: number, col = 0xffffff): void { this.flashV = v; this.uni.uFlashCol.value.set(col); }
  /** A blow lands: head and chest snap away from it, then swing back. */
  kick(v: number): void { this.kickV += v * 9; }
  parried(): void { this.parryT = 0; }
  /** This fighter's cut met a guard: the blade springs back instead of passing through. */
  bounced(): void { this.bounceAt = this.sim.frame; this.bounceMove = this.sim.move; }
  private bounceAt = -1; private bounceMove: string | null = null;

  /** Which clip, at what time, with what blend-in. */
  private choose(alpha: number, roundWin: boolean): { key: string; blend: number } {
    const s = this.sim, id = s.id, C = STATE_CLIPS[id], f = s.frame + alpha, out = this.target; const st = (c: StateClip, t: number, blend: number, extra = ''): { key: string; blend: number } => { sample(id, C[c], t, out); return { key: c + extra, blend }; };
    if (this.parryT < .32 && (s.state === 'idle' || s.state === 'walk' || s.state === 'block')) return st('parry', this.parryT / .32, 3);
    switch (s.state) {
      case 'attack': {
        const m = s.data!, a = s.span(m.startup), b = a + m.active, r = s.span(m.recovery), t = f <= a ? f / a : f <= b ? 1 + (f - a) / m.active : 2 + (f - b) / r;
        if (s.move && this.bounceMove === s.move && this.bounceAt >= 0 && s.move !== 'palm' && s.move !== 'air') {
          const g = f - this.bounceAt; if (g < 0) this.bounceAt = -1; else if (g < BOUNCE) { const u = g / BOUNCE, at = Math.min(1.25, 1 + (this.bounceAt - a) / m.active); sample(id, MOVES_CLIPS[id][s.move], at - (at - .74) * (1 - (1 - u) * (1 - u)), out); return { key: 'a:' + s.move, blend: 3 }; } else { sample(id, MOVES_CLIPS[id][s.move], Math.max(2.45, t), out); return { key: 'b:' + s.move, blend: 11 }; }
        }
        sample(id, MOVES_CLIPS[id][s.move!], t, out); return { key: 'a:' + s.move, blend: s.move === 'heavy' || s.move === 'ultimate' ? 8 : 4 };
      }
      case 'walk': return this.walk(alpha);
      case 'crouch': return st('crouch', 0, 7); case 'land': return st('crouch', 0, 3, 'land');
      case 'block': return st('block', 0, 5);
      case 'blockstun': return st('blockhit', f / s.stunTotal, 2, String(s.stunTotal + s.health));
      case 'dash': return st('dash', f / RULES.dash.frames, 3); case 'backdash': return st('backdash', f / RULES.dash.back_frames, 3);
      case 'hitstun': return st(s.lastHurt === 'heavy' ? 'hitHeavy' : s.lastHurt === 'low' ? 'hitLow' : 'hitHigh', f / s.stunTotal, 1, String(s.health));
      case 'crushed': return st('crushed', f / s.stunTotal, 2); case 'stagger': return st('stagger', f / s.stunTotal, 6);
      case 'jump': if (s.grounded) return st('crouch', 0, 3, 'load'); return st('jump', THREE.MathUtils.clamp(1 - (s.vy + RULES.jump_velocity) / (2 * RULES.jump_velocity), 0, 1), 4);
      case 'knockdown': return st(s.lastHurt === 'low' ? 'fallLow' : s.lastHurt === 'heavy' ? 'fallHeavy' : 'fallBack', Math.min(1, f / 30), 2); case 'getup': return st('getup', f / RULES.getup_frames, 3); case 'ko': return st('ko', Math.min(1, f / 40), 2);
      case 'win': return st('win', Math.min(1, f / 90), 14); case 'intro': return st('intro', roundWin ? 1 : Math.min(1, f / 125), 1);
      default: if (id === 'taro' && s.state === 'idle' && s.frame > 55) { const r = st('crane', 0, 20), w = Math.sin(this.time * 1.5); out[OFFSET.p + 1]! += w * .004; out[OFFSET.lf + 2]! += w * .012; out[OFFSET.o + 1]! += Math.sin(this.time * 1.5 - .6) * .012; out[OFFSET.g + 1]! += w * .008; return r; }
        sample(id, IDLE, 0, out); { const w = Math.sin(this.time * 1.7); out[OFFSET.p + 1]! += w * .006; out[OFFSET.b + 1]! += Math.sin(this.time * 1.7 - .9) * 2.2; out[OFFSET.g + 1]! += w * .006; out[OFFSET.o + 1]! += Math.sin(this.time * 1.7 - .5) * .010; out[OFFSET.c + 1]! += w * .8; } return { key: 'idle', blend: 10 };
    }
  }
  private walk(alpha: number): { key: string; blend: number } {
    // sliding kendo steps: the front foot leads, the rear follows, hips stay level
    const s = this.sim, dir = s.walkDir || 1, out = this.target; sample(s.id, IDLE, 0, out); const ph = this.walkPhase, stride = STRIDE, cyc = (p: number): [number, number] => { const q = ((p % 1) + 1) % 1, sw = SWING; return q < sw ? [-stride + 2 * stride * smooth(q / sw), Math.sin(Math.PI * q / sw) * .07] : [stride - 2 * stride * (q - sw) / (1 - sw), 0]; };
    const [a, la] = cyc(ph), [b, lb] = cyc(ph + .5); out[OFFSET.lf]! *= .5; out[OFFSET.rf]! *= .5; out[OFFSET.lf]! += a * dir; out[OFFSET.lf + 2]! += la; out[OFFSET.lf + 4]! += la * 160; out[OFFSET.rf]! += b * dir; out[OFFSET.rf + 2]! += lb; out[OFFSET.rf + 4]! += lb * 260; out[OFFSET.lf + 4]! += Math.max(0, -out[OFFSET.lf]!) * 60; out[OFFSET.rf + 4]! += Math.max(0, -out[OFFSET.rf]! - .1) * 60; out[OFFSET.p + 1]! += .022 + .018 * Math.cos(ph * 4 * Math.PI); out[OFFSET.pr + 1]! += dir * 5; out[OFFSET.c + 1]! += dir * 5; out[OFFSET.pr]! += Math.sin(ph * 2 * Math.PI) * 9; out[OFFSET.pr + 2]! += Math.cos(ph * 2 * Math.PI) * 3; out[OFFSET.c]! -= Math.sin(ph * 2 * Math.PI) * 6; out[OFFSET.g + 1]! += Math.sin(ph * 4 * Math.PI + .8) * .012; out[OFFSET.b + 1]! += Math.sin(ph * 4 * Math.PI) * 1.5; void alpha; return { key: 'walk' + dir, blend: 7 };
  }

  /** One simulation frame passed: advance cloth and phases. */
  tick(wind: number, frozen: boolean): void {
    if (!frozen) { const v = Math.abs(this.sim.x - this.prevX); if (this.sim.state === 'walk') this.walkPhase += v / (CYCLE * this.rig.leg); } this.prevX = this.sim.x; this.prevY = this.sim.y;
    if (!frozen || this.time % .05 < .02) this.rig.stepCloth(this.world, -this.sim.facing * .040 + wind * .012);
  }

  /** Draws the state between two simulation frames. */
  render(dt: number, now: number, alpha: number, foe: Fighter, shake: number, camera: THREE.Camera, roundWin: boolean): void {
    this.time += dt; this.parryT += dt; const s = this.sim, w = this.world; if (w.facing !== s.facing && this.started) this.blade.clearTrail(); this.started = true; w.facing = s.facing; w.x = s.x + shake; w.y = s.y; const pick = this.choose(alpha, roundWin);
    if (pick.key !== this.key) { if (this.key) { for (let i = 0; i < POSE_SIZE; i++) this.offset[i] = this.last[i]! - this.target[i]!; this.fadeT = 0; this.fadeLen = pick.blend / 60; } this.key = pick.key; }
    this.fadeT += dt; const k = Math.min(1, this.fadeT / this.fadeLen), e = 1 - k * k * (3 - 2 * k), p = this.rig.pose; for (let i = 0; i < POSE_SIZE; i++) p[i] = this.last[i] = this.target[i]! + this.offset[i]! * e;
    this.plant(p, dt, s.state);
    this.kickV += (-this.kickX * 420 - this.kickV * 22) * Math.min(dt, 1 / 40); this.kickX += this.kickV * Math.min(dt, 1 / 40); if (s.state !== 'knockdown' && s.state !== 'ko') { const q = this.kickX * 60; p[OFFSET.c + 1]! -= q; p[OFFSET.h + 1]! -= q * .8; p[OFFSET.p]! -= this.kickX * .22; p[OFFSET.g]! -= this.kickX * .18; p[OFFSET.b + 1]! += q * .9; }
    const dist = Math.max(.6, Math.abs(foe.x - s.x)), look = THREE.MathUtils.clamp(Math.atan2(foe.y - s.y, dist) * 57 * .6, -30, 30), open = s.state === 'attack' && s.move === 'palm' ? 0 : s.id === 'taro' ? .12 : .45;
    this.rig.solve(look, open, 1, Math.sin(this.time * 1.7)); this.group.position.set(w.x, w.y, 0); this.group.scale.set(w.facing, 1, 1); this.rig.apply(w, alpha);
    const g = tA.copy(this.rig.grip); g.x = w.x + g.x * w.facing; g.y += w.y; const d = tB.copy(this.rig.bladeDir); d.x *= w.facing; const swinging = s.state === 'attack' && s.move !== 'palm', at = swinging ? s.frame - s.span(s.data!.startup) : -99, cut = at > -4 && at <= Math.max(4, s.data!.active) + 2; this.blade.trailOn += ((cut ? 1 : 0) - this.blade.trailOn) * Math.min(1, dt * (cut ? 40 : 14));
    const lit = s.state === 'intro' && !roundWin ? smooth((s.frame + alpha - 38) / 34) : 1; this.winLit += ((s.state === 'win' && s.frame > 45 && s.id === 'kael' ? .0 : 1) - this.winLit) * Math.min(1, dt * 3); this.blade.on = Math.min(lit, this.winLit); const m = s.data, hot = s.move === 'ultimate' ? 2.2 : m && m.weight === 'heavy' && swinging ? 1.45 : 1.0; this.blade.power += (hot - this.blade.power) * Math.min(1, dt * 14); this.blade.update(g, d, this.rig.scale, now, dt, w.facing, camera);
    for (const [i, n] of ['foot_l', 'foot_r', 'pelvis'].entries()) { const c = this.contacts[i]!.copy(this.rig.at(n)); c.x = w.x + c.x * w.facing; c.y += w.y; }
    this.flashV *= Math.exp(-dt * 16); this.uni.uFlash.value = this.flashV; this.uni.uRimPow.value = 1 + (s.move === 'ultimate' ? 1.5 : 0);
  }
  /** Keeps a foot that carries weight where it stands; when the body has moved on, the foot takes a short step after it. */
  private plant(p: Float32Array, dt: number, state: string): void {
    const free = !PLANTED.has(state) || !this.sim.grounded, w = this.world, L = this.rig.leg, hip = p[OFFSET.p]!; this.still = state === 'idle' || state === 'block' || state === 'crouch' ? this.still + dt : 0;
    this.feet.forEach((f, i) => {
      const o = i === 0 ? OFFSET.lf : OFFSET.rf, raw = w.x + w.facing * p[o]! * L, up = p[o + 2]!;
      if (free || f.x === null || f.facing !== w.facing) { f.x = raw; f.t = 1; f.facing = w.facing; return; }
      if (up > .02 && f.t >= 1) { f.x += (raw - f.x) * Math.min(1, dt * 26); p[o] = (f.x - w.x) * w.facing / L; return; }   // the clip itself lifts this foot
      const off = Math.abs(raw - f.x) / L, reach = Math.abs((f.x - w.x) * w.facing / L - hip), other = this.feet[1 - i]!;
      if (f.t >= 1 && (off > .17 || reach > .60 || (this.still > .10 && off > .035 && other.t >= 1))) { f.t = 0; f.from = f.x; f.len = off > .30 ? .10 : .13; f.h = Math.min(.075, .02 + off * .18); }
      if (f.t < 1) { f.t = Math.min(1, f.t + dt / f.len); f.x = f.from + (raw - f.from) * smooth(f.t); const h = Math.sin(Math.PI * f.t) * f.h; p[o + 2]! += h; p[o + 4]! += h * 220; }
      p[o] = (f.x - w.x) * w.facing / L;
    });
  }
  /** World position of a bone, for effects. */
  point(bone: string, out: THREE.Vector3): THREE.Vector3 { out.copy(this.rig.at(bone)); out.x = this.world.x + out.x * this.world.facing; out.y += this.world.y; return out; }
  reset(): void { this.rig.resetCloth(); for (const f of this.feet) f.x = null; this.kickX = this.kickV = 0; this.blade.clearTrail(); this.key = ''; this.prevX = this.sim.x; void this.prevY; }
}
interface Foot { /** world position while planted */ x: number | null; facing: number; from: number; t: number; len: number; h: number }
const foot = (): Foot => ({ x: null, facing: 0, from: 0, t: 1, len: .12, h: .04 });
/** Frames a blocked cut takes to spring back. */
const BOUNCE = 9;
const PLANTED = new Set(['idle', 'crouch', 'block', 'blockstun', 'attack', 'hitstun', 'crushed', 'stagger', 'land']);
/** Walk: half a stride, the share of a cycle a foot is in the air, and the ground one cycle covers without sliding (leg lengths). */
const STRIDE = .25, SWING = .42, CYCLE = 2 * STRIDE / (1 - SWING);
const IDLE = { keys: [[0, {}]] as [number, object][] }, tA = new THREE.Vector3(), tB = new THREE.Vector3();
const smooth = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
export type { MoveId };
