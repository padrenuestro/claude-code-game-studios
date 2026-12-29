// Owns the renderer: loads assets, follows the fight with the camera, and turns game events into light, shake and slow motion.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Match } from '../game/match';
import { ROSTER, type FighterId, type GameEvent, type MoveId } from '../game/types';
import { FighterView, type CharacterMaps } from './fighterView';
import { Fx } from './fx';
import { Post } from './post';
import { Stage } from './stage';
import kaelGlb from '../../assets/models/char_kael.glb?url'; import taroGlb from '../../assets/models/char_taro.glb?url'; import setGlb from '../../assets/models/env_terrace.glb?url';
const TEX = import.meta.glob('../../assets/textures/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (n: string): string => TEX[`../../assets/textures/${n}.webp`]!;

export type Quality = 'low' | 'medium' | 'high';
interface Tier { scale: number; samples: number; bloom: number; taps: number; reflect: number }
const TIERS: Record<Quality, Tier> = { low: { scale: .62, samples: 0, bloom: 6, taps: 3, reflect: 512 }, medium: { scale: .82, samples: 2, bloom: 5, taps: 5, reflect: 768 }, high: { scale: 1, samples: 4, bloom: 4, taps: 7, reflect: 1280 } };
/** Longest side of the drawing buffer, so a tablet or a 3x phone does not melt. */
const MAX_WIDTH: Record<Quality, number> = { low: 1100, medium: 1600, high: 2200 };

async function bytes(u: string): Promise<ArrayBuffer> { if (u.startsWith('data:')) { const b = atob(u.slice(u.indexOf(',') + 1)), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; } return (await fetch(u)).arrayBuffer(); }

export type CameraMode = 'fight' | 'menu' | 'intro' | 'victory';

export class View {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(30, 2, .1, 700); private post!: Post; stage!: Stage; fighters: FighterView[] = []; private fx!: Fx;
  private readonly models = new Map<FighterId, THREE.Object3D>(); private readonly maps = new Map<FighterId, CharacterMaps>(); private noise!: THREE.Texture; private quality: Quality;
  mode: CameraMode = 'menu'; private readonly eye = new THREE.Vector3(0, 1.5, 6.4); private readonly look = new THREE.Vector3(0, 1.3, 0); private shake = 0; private time = 0; private flash = 0; private speed = 0; private ult = 0; private ultWho = 0; private hitWho = -1; private hitAmp = 0; private punch = 0; private modeT = 0; private victor = 0; reducedMotion = false; private round = 1;

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality; this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); this.renderer.autoClear = false; this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.setClearColor(0x05040c, 1);
  }

  /** Loads everything the fight needs. */
  async load(progress: (f: number) => void): Promise<void> {
    const T = TIERS[this.quality], tl = new THREE.TextureLoader(), gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); let done = 0; const total = 21, tick = <X>(x: X): X => { progress(++done / total); return x; };
    const tex = async (n: string, srgb: boolean, flip = true): Promise<THREE.Texture> => { const t = await tl.loadAsync(url(n)); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flip; t.anisotropy = 4; return tick(t); }, glb = async (u: string): Promise<THREE.Object3D> => tick((await gl.parseAsync(await bytes(u), '')).scene);
    const [sky, moon, mist, blossom, petal, noise, floorColor, floorNr, far, mid, near, set, kael, taro, ...ch] = await Promise.all([tex('env_sky', true), tex('env_moon', true), tex('env_mist', false), tex('env_blossom', true, false), tex('env_petal', true), tex('env_noise', false), tex('env_floor_color', true), tex('env_floor_nr', false), tex('env_layer_far', true), tex('env_layer_mid', true), tex('env_layer_near', true), glb(setGlb), glb(kaelGlb), glb(taroGlb), ...(['kael', 'taro'] as const).flatMap(c => [tex(`char_${c}_color`, true, false), tex(`char_${c}_normal`, false, false), tex(`char_${c}_orm`, false, false)])]);
    this.noise = noise; this.models.set('kael', kael); this.models.set('taro', taro); this.maps.set('kael', { color: ch[0]!, normal: ch[1]!, orm: ch[2]! }); this.maps.set('taro', { color: ch[3]!, normal: ch[4]!, orm: ch[5]! });
    this.stage = new Stage(set, { sky, moon, mist, blossom, petal, noise, floorColor, floorNr, far, mid, near }, T.taps, T.reflect); this.scene.add(this.stage.group); this.lights(); this.post = new Post(this.renderer, T.samples, T.bloom); this.resize();
  }
  private lights(): void {
    const s = this.scene, dir = (c: number, i: number, x: number, y: number, z: number): void => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); s.add(l); };
    s.add(new THREE.HemisphereLight(0x7f86e8, 0x3a2030, .85)); dir(0xfff0e4, 2.0, -2.2, 4.2, 5.5); dir(0x8fa4ff, .8, 4, 2, 4); dir(0xffc9b0, 2.6, .4, 3.2, -6);
    for (const x of [-1.9, 1.9]) { const p = new THREE.PointLight(0xff9440, 4.2, 5, 1.6); p.position.set(x, 1.3, -1.9); s.add(p); }
    const env = new THREE.Scene(), box = (c: number, i: number, w: number, h: number, x: number, y: number, z: number): void => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    env.background = new THREE.Color(0x2a2150); box(0xffe2b8, 9, 4, 4, 0, 4, -8); box(0xffa050, 6, 1, 2, -7, .5, -3); box(0xffa050, 6, 1, 2, 7, .5, -3); box(0xb9b4ff, 2.2, 8, 4, 0, 7, 6); box(0x15101f, 1, 20, 20, 0, -5, 0); const g = new THREE.PMREMGenerator(this.renderer); s.environment = g.fromScene(env, .04).texture; s.environmentIntensity = .75; g.dispose();
  }

  /** Builds views for a new match. */
  setMatch(m: Match): void {
    for (const f of this.fighters) { this.scene.remove(f.group, f.blade.group, f.blade.trail, f.blade.light); free(f.blade.group); free(f.blade.trail); f.material.dispose(); } if (this.fx) { this.scene.remove(this.fx.group); free(this.fx.group); }
    this.fighters = m.fighters.map((f, i) => {
      const src = this.models.get(f.id)!, model = i === 1 && m.fighters[0].id === f.id ? cloneSkinned(src) : src; toRest(model); const v = new FighterView(f, model, this.maps.get(f.id)!, this.noise); if (i === 1 && m.fighters[0].id === f.id) v.material.color.set(f.id === 'kael' ? 0xffb0a0 : 0xd0b0ff); this.scene.add(v.group, v.blade.group, v.blade.trail, v.blade.light); return v;
    });
    const col = m.fighters.map(f => new THREE.Color(ROSTER[f.id].color)) as [THREE.Color, THREE.Color], deep = m.fighters.map(f => new THREE.Color(ROSTER[f.id].color_deep)) as [THREE.Color, THREE.Color]; this.fx = new Fx(this.noise, col, deep); this.scene.add(this.fx.group); this.stage.bindBlades(this.fighters.map(f => f.blade.light));
  }

  setMode(m: CameraMode): void { this.mode = m; this.modeT = 0; }
  /** Lowers or raises the drawing resolution while playing; 1 is the tier's own size. */
  setResolution(f: number): void { if (Math.abs(f - this.factor) < .01) return; this.factor = f; this.resize(); }
  get resolution(): number { return this.factor; } private factor = 1;
  resize(): void { const T = TIERS[this.quality], w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, dpr = Math.min(devicePixelRatio || 1, 3) * T.scale, k = Math.min(dpr, MAX_WIDTH[this.quality] / w) * this.factor; this.renderer.setPixelRatio(1); this.renderer.setSize(Math.round(w * k), Math.round(h * k), false); this.camera.aspect = w / h; this.camera.fov = 2 * Math.atan(HALF_FOV * Math.max(1, 1.25 / (w / h))) * 180 / Math.PI; this.camera.updateProjectionMatrix(); this.post?.resize(Math.round(w * k), Math.round(h * k)); }

  /** One simulation frame happened, with these events. */
  tick(m: Match, ev: GameEvent[]): void {
    const frozen = m.hitstop > 0; for (const f of this.fighters) f.tick(this.stage.gust.value, frozen); if (!frozen) this.hitAmp = 0;
    for (const e of ev) {
      const c = 'who' in e ? this.fx['colors'][e.who] : null;
      switch (e.type) {
        case 'round': this.round = e.n; if (this.mode !== 'menu') this.setMode('intro'); for (const f of this.fighters) f.reset(); break;
        case 'fight': if (this.mode !== 'menu') this.setMode('fight'); break;
        case 'hit': { const heavy = e.damage > 70, d = m.fighters[e.who === 0 ? 1 : 0], v = this.fighters[e.who === 0 ? 1 : 0]!; const dir = m.fighters[e.who].facing; this.fx.sparks(e.x, e.y, dir, heavy ? 30 : 16, c!, heavy ? 6.5 : 4.6); this.fx.embers(e.x, e.y, heavy ? 14 : 7, c!, .4); this.fx.ring(e.x, e.y, heavy ? 1.5 : 1.0, c!, true, heavy ? .26 : .18); if (heavy) this.fx.slash(e.x, e.y, 2.3, SLASH[e.move] ?? .5 * dir, c!, .24); v.flash(heavy ? .55 : .40); v.kick(e.move === 'low' ? -.5 : heavy ? 1.5 : 1); this.addShake(heavy ? .075 : .028); this.hitWho = d.side; this.hitAmp = heavy ? .035 : .02; this.punch = heavy ? 1 : .35; if (e.move === 'ultimate') { this.flash = .045; this.addShake(.14); this.fx.slash(e.x, e.y + .1, 6.5, e.who === 0 && m.fighters[0].id === 'kael' || m.fighters[e.who].id === 'kael' ? .06 : -.9 * dir, c!, .5); this.fx.sparks(e.x, e.y, dir, 60, c!, 9); this.fx.embers(e.x, e.y, 40, c!, 1.2, 2); } if (d.state === 'ko') { this.addShake(.12); this.flash = Math.max(this.flash, .05); } break; }
        case 'block': this.fx.sparks(e.x, e.y + .1, -m.fighters[e.who].facing, 14, c!, 4.2); this.fx.ring(e.x, e.y + .1, .8, c!, true, .16); this.fighters[e.who]!.kick(.45); if (e.move !== 'wave') this.fighters[e.who === 0 ? 1 : 0]!.bounced(); this.addShake(.016); break;
        case 'parry': this.fx.sparks(e.x, e.y + .15, m.fighters[e.who].facing, 34, c!, 7); this.fx.ring(e.x, e.y + .15, 1.7, c!, true, .26); this.fx.slash(e.x, e.y + .15, 2.2, .9 * m.fighters[e.who].facing, c!, .30); this.fighters[e.who]!.flash(.55, 0xfff0c0); this.fighters[e.who]!.parried(); this.flash = .018; this.addShake(.05); this.punch = .8; break;
        case 'crush': this.fx.ring(e.x, e.y, 1.6, 0xffc070, false, .35); this.addShake(.05); break;
        case 'wave': this.fx.ring(e.x + m.fighters[e.who].facing * .6, e.y, 1.3, c!, false, .3); this.addShake(.02); break;
        case 'waveEnd': this.fx.sparks(e.x, e.y, 1, 8, c!, 3); this.fx.embers(e.x, e.y, 10, c!, .8); break;
        case 'jump': this.fx.dust(e.x, 5); this.stage.ripple(e.x); break; case 'land': this.fx.dust(e.x, 8); this.fx.spray(e.x, 8); this.stage.ripple(e.x); break;
        case 'fall': this.fx.dust(e.x, 14); this.fx.spray(e.x, 18); this.stage.ripple(e.x); this.addShake(.05); break;
        case 'dash': this.fx.dust(e.x, 7, -m.fighters[e.who].vx * 14); this.fx.spray(e.x, 6); this.stage.ripple(e.x); break; case 'step': this.fx.spray(e.x, 2); this.stage.ripple(e.x); break;
        case 'ultimate': this.ult = 1; this.ultWho = e.who; this.fx.ring(m.fighters[e.who].x, 1.3, 2.6, c!, false, .5); break;
        case 'roundEnd': this.victor = Math.max(0, e.winner); break;
        default: break;
      }
    }
    const u = m.fighters[this.ultWho]!; if (this.ult > 0 && u.state === 'attack' && u.move === 'ultimate' && u.frame < u.span(u.data!.startup) - 4) { const p = this.fighters[this.ultWho]!.blade; this.fx.gather(p.light.position.x, p.light.position.y, this.fx['colors'][this.ultWho as 0 | 1]); }
    if (m.phase === 'roundEnd' && m.phaseFrame === 72 && m.winner >= 0) this.setMode('victory');
  }
  private addShake(a: number): void { this.shake = Math.min(.2, Math.max(this.shake, a) + a * .25) * (this.reducedMotion ? .25 : 1); }

  /** Draws one display frame; alpha is the way from the last simulation frame to the next. */
  render(m: Match, dt: number, alpha: number): void { this.advance(m, dt, alpha); this.draw(); }
  /** Moves everything on screen without drawing. */
  advance(m: Match, dt: number, alpha: number): void {
    this.time += dt; this.modeT += dt; const now = this.time, frozen = m.hitstop > 0, [a, b] = m.fighters; const u = m.fighters[this.ultWho]!, ulting = u.state === 'attack' && u.move === 'ultimate', lead = ulting ? u.span(u.data!.startup) - u.frame : 0, charge = lead > 0; this.ult += ((ulting ? 1 : 0) - this.ult) * Math.min(1, dt * (ulting ? 12 : 4)); this.stage.dim.value = 1 - .85 * (charge ? this.ult : this.ult * .55);
    this.moveCamera(m, dt, lead > 9); this.fighters.forEach((f, i) => { const sh = frozen && this.hitWho === i ? Math.sin(now * 95) * this.hitAmp : 0; f.render(dt, now, frozen ? 0 : alpha, i === 0 ? b : a, sh, this.camera, this.round > 1); });
    this.stage.setBladeIntensity(...(this.fighters.map(f => f.blade.on * f.blade.power * 1.15) as [number, number])); this.fighters.forEach((f, i) => { f.contacts.forEach((p, j) => this.stage.setContact(i * 3 + j, p, j < 2 ? .25 : .50, j < 2 ? .92 : .62)); });
    this.stage.update(dt, this.camera); this.fx.update(dt, m.waves, alpha); this.flash *= Math.exp(-Math.max(dt, 1 / 90) * 14); this.speed += ((ulting && !charge ? 1 : 0) - this.speed) * Math.min(1, dt * 12); const p = this.post.uni; p.uFlash!.value = this.reducedMotion ? this.flash * .25 : this.flash; p.uTime!.value = now; p.uSpeed!.value = this.speed; p.uDesat!.value = this.ult * .18; p.uVig!.value = .42 + this.ult * .3;
  }
  /** Draws the frame that advance prepared. */
  draw(): void {
    this.scene.updateMatrixWorld(); this.stage.renderReflection(this.renderer, this.scene, this.camera, []); this.post.render(this.scene, this.camera);
  }

  private moveCamera(m: Match, dt: number, charge: boolean): void {
    const [a, b] = m.fighters, mid = (a.x + b.x) / 2, gap = Math.abs(a.x - b.x), hi = Math.max(a.y, b.y), asp = this.camera.aspect, eye = tA, look = tB; let ease = 5.5;
    const need = (gap / 2 + 1.15) / (HALF_FOV * Math.max(asp, 1.25)), dist = Math.max(5.80, Math.min(8.6, need)) + hi * .75; const lim = 3.3;
    const cx = Math.max(-lim, Math.min(lim, mid)); eye.set(cx, 1.62 + hi * .40 + (dist - 5.5) * .05, dist); look.set(cx, 1.03 + hi * .52 + (dist - 5.5) * .05, 0);
    if (this.mode === 'menu') { const t = this.time * .11; const wide = Math.min(1, Math.max(0, (asp - 1.3) / .6)), z = 7.7, off = -2 * z * HALF_FOV * Math.max(asp, 1.25) * (.075 + .1 * wide); eye.set(off + Math.sin(t) * .4, 1.35 + Math.sin(t * .7) * .1, z); look.set(off + Math.sin(t) * .1, 1.75 - .22 * wide, 0); ease = 2; }
    else if (this.mode === 'intro') { if (this.round === 1) { const t = this.modeT, k = t < 1.15 ? 0 : t < 2.05 ? 1 : 2; if (k < 2) { const f = m.fighters[k === 0 ? 0 : 1], s = f.facing, z = t - (k ? 1.15 : 0); const tall = f.id === 'taro' ? 1 : 0; eye.set(f.x + s * (1.05 - z * .25), 1.28 + z * .10 + tall * .08, 2.55 - z * .12 + tall * .55); look.set(f.x - s * .10, 1.30 + tall * .10, 0); if (this.modeT < .05 || (k === 1 && z < dt * 1.5)) ease = 999; else ease = 9; } else ease = 5; } }
    else if (this.mode === 'victory') { const w = m.fighters[this.victor]!, s = w.facing, t = Math.min(1, this.modeT / 2.6); eye.set(w.x + s * (1.05 - .35 * t), 1.18 + t * .12, 3.35 - t * .35); look.set(w.x + s * .18, 1.22 + (w.id === 'taro' ? .02 : .04), 0); ease = 3.2; }
    if (charge) { const u = m.fighters[this.ultWho]!; eye.set(u.x + u.facing * 1.0, 1.15, 3.5); look.set(u.x + u.facing * .35, 1.42, 0); ease = 11; } else if (m.fighters[this.ultWho]!.move === 'ultimate') ease = 16;
    const k = 1 - Math.exp(-dt * ease); this.eye.lerp(eye, k); this.look.lerp(look, k); this.punch *= Math.exp(-dt * 9); this.shake *= Math.exp(-dt * 10); const c = this.camera, q = this.shake, t = this.time; c.position.copy(this.eye); c.position.z -= this.punch * .22; c.position.x += Math.sin(t * 61) * q; c.position.y += Math.sin(t * 73 + 1) * q * .8; tC.copy(this.look); tC.x += Math.sin(t * 57 + 2) * q * .5; c.lookAt(tC); c.updateMatrixWorld();
  }
  /** Snaps the camera, for the first frame and for tests. */
  cut(): void { this.modeT = 0; this.eye.set(0, 1.4, 6); this.look.set(0, 1.3, 0); }
}
/** Half the camera's height of view at one metre; narrow windows widen it so both fighters stay in the picture. */
const HALF_FOV = Math.tan(15 * Math.PI / 180);
/** Angle of the light left by a heavy blow. */
const SLASH: Partial<Record<MoveId, number>> = { heavy: 1.35, light3: 1.1, lunge: 0, air: 1.2, palm: 0 };
const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3();

/** Gives back the graphics memory of what a match built for itself; the loaded models stay. */
function free(o: THREE.Object3D): void { o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
/** Remembers a model's rest pose the first time and puts it back after that: a rig measures the model it is given. */
function toRest(m: THREE.Object3D): void { m.removeFromParent(); m.traverse(o => { const r = o.userData.rest as { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 } | undefined; if (r) { o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s); } else o.userData.rest = { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }; }); }
function cloneSkinned(src: THREE.Object3D): THREE.Object3D {
  toRest(src); const c = src.clone(true), a: THREE.Object3D[] = [], b: THREE.Object3D[] = []; src.traverse(o => a.push(o)); c.traverse(o => b.push(o));
  a.forEach((o, i) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) { const d = b[i] as THREE.SkinnedMesh; d.bind(new THREE.Skeleton(s.skeleton.bones.map(k => b[a.indexOf(k)] as THREE.Bone), s.skeleton.boneInverses.map(q => q.clone())), s.bindMatrix); } }); return c;
}
