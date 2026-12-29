// Runs the game: screens, the fixed 60 Hz step, slow motion, practice lessons, and what each event looks and sounds like.
import { Sound } from './audio/audio';
import { Ai, seeded } from './game/ai';
import { Match } from './game/match';
import { MOVES, NO_INPUT, RULES, type Difficulty, type FighterId, type GameEvent, type Input } from './game/types';
import { clock, params, type GameHook } from './hook';
import { View } from './render/view';
import { Hud } from './ui/hud';
import { Controls } from './ui/input';
import { Lessons } from './ui/lessons';
import { Menus } from './ui/menus';
import { saveSettings, type Settings } from './ui/settings';
import { setLang, t } from './ui/strings';

const STEP = 1 / 60;

export class App {
  readonly view: View; readonly sound = new Sound(); private readonly hud = new Hud(); private readonly controls: Controls; private readonly menus: Menus; private readonly lessons = new Lessons(); private match!: Match; private ai: Ai | null = null; private scene: 'title' | 'fight' | 'result' = 'title'; private paused = false; private acc = 0; private last = 0; private slow = 0; private hero: FighterId = 'kael'; private level: Difficulty = 'normal'; private tally = { hits: 0, combo: 0, parries: 0, damage: 0 }; private slowMs = 0; private fastMs = 0; private readonly rnd: () => number; private endT = -1; private log: GameEvent[] = [];

  constructor(root: HTMLElement, canvas: HTMLCanvasElement, private readonly s: Settings, turned: () => boolean, seed: number) {
    this.view = new View(canvas, s.quality); this.view.reducedMotion = !s.shake; this.rnd = seeded(seed); this.controls = new Controls(turned);
    this.menus = new Menus(s, { start: (h, d) => this.start(h, d), train: () => this.train(), resume: () => this.pause(false), restart: () => this.start(this.hero, this.level, this.match.training), quit: () => this.toTitle(), click: () => this.sound.click(), changed: (v, k) => this.changed(v, k) });
    root.append(this.controls.el, this.hud.el, this.lessons.el, this.menus.el); this.hud.onPause = () => { this.sound.click(); this.pause(true); }; this.sound.levels(s.sound, s.music);
    const wake = (): void => { this.sound.unlock(); }; for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, wake);
    document.addEventListener('visibilitychange', () => { this.sound.suspend(document.hidden); if (document.hidden && this.scene === 'fight') this.pause(true); this.controls.clear(); });
    addEventListener('keydown', e => { if (e.code !== 'Escape' && e.code !== 'KeyP') return; if (this.scene === 'fight' && !this.paused) this.pause(true); else if (!this.menus.back() && this.paused) this.pause(false); });
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.pause(true); }); canvas.addEventListener('webglcontextrestored', () => location.reload());
  }
  /** Assets are in: show the title. */
  ready(): void { this.toTitle(); this.view.cut(); if (params.get('scene') === 'fight') this.start((params.get('hero') as FighterId) ?? 'kael', (params.get('level') as Difficulty) ?? 'normal'); }

  private changed(s: Settings, k: keyof Settings): void {
    saveSettings(s); if (k === 'sound' || k === 'music') this.sound.levels(s.sound, s.music); if (k === 'shake') this.view.reducedMotion = !s.shake; if (k === 'vibration' && s.vibration) this.buzz(30); if (k === 'lang') { setLang(s.lang); document.title = t('title'); this.controls.label(); this.hud.relabel(this.match.fighters.map(f => f.id) as [FighterId, FighterId]); } if (k === 'quality') setTimeout(() => location.reload(), 250);
  }
  private toTitle(): void { this.scene = 'title'; this.paused = false; this.setMatch(new Match('kael', 'taro', true)); this.view.setMode('menu'); this.live(false); this.menus.show('title'); this.sound.music('calm'); }
  private setMatch(m: Match): void { this.match = m; this.view.setMatch(m); this.acc = 0; this.slow = 0; this.endT = -1; this.tally = { hits: 0, combo: 0, parries: 0, damage: 0 }; this.hud.setup(m.fighters.map(f => f.id) as [FighterId, FighterId], m.training); }
  private live(on: boolean): void { this.hud.el.classList.toggle('show', on); this.controls.el.classList.toggle('live', on); if (!on) { this.lessons.stop(); this.controls.hint(null); } this.controls.clear(); }
  private start(h: FighterId, d: Difficulty, training = false): void {
    this.hero = h; this.level = d; this.scene = 'fight'; this.paused = false; this.setMatch(new Match(h, h === 'kael' ? 'taro' : 'kael', training)); this.ai = training ? null : new Ai(d, this.rnd); this.menus.show(null); this.live(true); if (training) this.lessons.start(); this.sound.music('fight'); this.sound.tension(0); this.fullscreen();
  }
  private train(): void { this.start('kael', 'easy', true); }
  /** Phones: hide the browser bars and hold the wide view, where the browser allows it. */
  private fullscreen(): void { if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement || !document.documentElement.requestFullscreen) return; const o = screen.orientation as ScreenOrientation & { lock?: (k: string) => Promise<void> }; document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => o.lock?.('landscape')).catch(() => undefined); }
  private pause(on: boolean): void { if (this.scene !== 'fight' || this.endT >= 0 || on === this.paused) return; this.paused = on; this.controls.clear(); this.controls.el.classList.toggle('live', !on); this.menus.show(on ? 'pause' : null); this.sound.music(on ? 'calm' : 'fight'); }
  private buzz(ms: number): void { if (this.s.vibration) navigator.vibrate?.(ms); }

  run(): void {
    this.last = clock.now(); const loop = (): void => { requestAnimationFrame(loop); const n = clock.now(), dt = Math.min(.1, n - this.last); this.last = n; if (document.hidden) return; this.frame(dt); this.adapt(dt); }; requestAnimationFrame(loop);
  }
  /** Keeps the frame rate by trading resolution: down after a second of late frames, up after ten good ones. */
  private adapt(dt: number): void { const ms = dt * 1000; if (ms > 70) return; if (ms > 21) { this.slowMs += ms; this.fastMs = 0; } else { this.slowMs = Math.max(0, this.slowMs - ms * .5); this.fastMs += ms; } const r = this.view.resolution; if (this.slowMs > 1000 && r > .5) { this.view.setResolution(Math.max(.5, r - .12)); this.slowMs = 0; } else if (this.fastMs > 10000 && r < 1 && r > .52) { this.view.setResolution(Math.min(1, r + .06)); this.fastMs = -20000; } }

  private frame(dt: number, draw = true): void {
    let rate = 1; if (this.slow > 0) { this.slow -= dt; rate = .28; } const playing = !(this.paused && this.scene === 'fight');
    if (playing) { this.acc += dt * rate; let n = 0; while (this.acc >= STEP && n++ < 5) { this.acc -= STEP; this.step(); } if (n >= 5) this.acc = 0; this.view.advance(this.match, dt * rate, this.acc / STEP); this.hud.update(this.match, dt * rate); const f = this.view.fighters, ids = this.match.fighters.map(x => x.id) as [FighterId, FighterId]; this.sound.blades(ids, [f[0]!.blade.on, f[1]!.blade.on], [f[0]!.blade.speed, f[1]!.blade.speed]); }
    if (this.endT > 0 && (this.endT -= dt) <= 0) this.showResult(); if (draw) this.view.draw();
  }
  private step(): void {
    const m = this.match, [p, q] = m.fighters; let a: Input = NO_INPUT, b: Input = NO_INPUT; if (this.scene === 'fight') { a = this.controls.read(); b = this.ai ? this.ai.think(m, q, p) : this.lessons.foe(m); }
    const ev = m.step(a, b); this.view.tick(m, ev); for (const e of ev) this.react(e); if (this.scene !== 'fight') return; this.controls.setPalm(p.energy >= RULES.energy_max ? 'ultimate' : a.down && p.segments >= 1 ? 'wave' : 'palm'); if (m.training) { this.lessons.step(m, a, ev); this.controls.hint(this.lessons.hint); }
    this.sound.tension(m.phase === 'fight' && !m.training && (Math.min(p.health / p.stats.health, q.health / q.stats.health) < .3 || m.seconds < 15) ? 1 : 0);
  }

  private react(e: GameEvent): void {
    const m = this.match, S = this.sound, H = this.hud, play = this.scene === 'fight', pan = 'x' in e ? e.x / 6 : 'who' in e ? m.fighters[e.who].x / 6 : 0; if (!play) return; this.log.push(e); if (this.log.length > 4000) this.log.splice(0, 2000);
    switch (e.type) {
      case 'round': S.gong(); H.shout(m.training ? t('training') : e.n >= 3 ? t('final_round') : t('round', { n: e.n }), m.training ? .6 : 1.2); break;
      case 'fight': S.gong(true); H.shout(t('fight'), .7, 'fight'); break;
      case 'swing': S.swing(m.fighters[e.who].id, e.move, pan); break;
      case 'hit': { const heavy = MOVES[e.move].weight === 'heavy', foe = e.who === 0 ? 1 : 0; if (e.move === 'ultimate') S.ultimateHit(m.fighters[e.who].id); else S.hit(m.fighters[e.who].id, heavy, pan); H.bump(foe); H.showCombo(e.who, e.combo); if (e.counter) H.say(e.who, t('counter')); this.buzz(e.who === 1 ? (heavy ? 55 : 28) : heavy ? 26 : 12); if (e.who === 0) { this.tally.hits++; this.tally.damage += e.damage; this.tally.combo = Math.max(this.tally.combo, e.combo); } break; }
      case 'block': S.block(m.fighters[e.who].id, pan); this.buzz(10); break;
      case 'parry': S.parry(m.fighters[e.who].id, pan); H.say(e.who, t('parry')); this.slow = Math.max(this.slow, .22); this.buzz(40); if (e.who === 0) this.tally.parries++; break;
      case 'crush': S.crush(pan); H.say(e.who === 0 ? 1 : 0, t('guard_break')); break;
      case 'wave': S.wave(m.fighters[e.who].id, pan); break; case 'waveEnd': S.block(m.fighters[e.who].id, pan); break;
      case 'jump': S.jump(pan); break; case 'land': S.land(pan); break; case 'fall': S.land(pan, true); break; case 'dash': S.dash(pan); break; case 'step': S.foot(pan); break;
      case 'ultimate': S.ultimate(m.fighters[e.who].id); H.shout(t('ultimate'), .8, 'fight'); break; case 'noEnergy': if (e.who === 0) { S.empty(); H.say(0, t('no_energy')); } break; case 'tick': S.tick(); break;
      case 'roundEnd': { this.slow = e.reason === 'ko' ? .85 : 0; if (e.reason === 'ko') { S.gong(true); this.buzz(90); } H.shout(t(e.winner < 0 ? 'draw' : e.reason === 'ko' ? 'ko' : 'time_up'), 2, 'ko', e.winner < 0 ? '' : e.perfect ? t('perfect') : t(e.winner === 0 ? 'round_won' : 'round_lost')); break; }
      case 'matchEnd': this.endT = .15; this.live(false); break;
    }
  }
  private showResult(): void { this.endT = -1; this.scene = 'result'; const won = this.match.wins[0] > this.match.wins[1]; this.sound.result(won); this.sound.music('calm'); this.menus.show('result', { won, hero: this.hero, ...this.tally }); }

  /** What checks drive the game with; see hook.ts. */
  hook(): GameHook & { app: App } {
    const app = this; return {
      app, get scene() { return app.menus.screen ?? app.scene; }, get events() { return app.log; },
      get state() { const m = app.match; return { phase: m.phase, frame: m.frame, round: m.round, seconds: m.seconds, wins: [...m.wins], paused: app.paused, fighters: m.fighters.map(f => ({ id: f.id, x: f.x, y: f.y, health: f.health, energy: f.energy, state: f.state, move: f.move, frame: f.frame })) }; },
      press(c) { app.controls.set(c, true); app.controls.set(c, false); }, hold(c, on) { app.controls.set(c, on); }, step(n = 1, draw = true) { for (let i = 0; i < n; i++) app.frame(STEP + 1e-6, false); if (draw) app.view.draw(); },
    };
  }
}
