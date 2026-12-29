// All sound is synthesised here: no samples, no files. Blades ring like struck bronze bowls and glass, drums are
// tuned noise and falling sines, the music is a plucked string (Karplus-Strong) over drums in the hirajoshi scale.
import type { FighterId, MoveId } from '../game/types';

/** Bowl partials: ratios measured on struck bronze bowls, far from a harmonic series. */
const BOWL = [1, 2.71, 5.15, 8.43], GLASS = [1, 2.32, 4.25, 6.63, 9.38];
const VOICE: Record<FighterId, { hz: number; wood: number }> = { kael: { hz: 392, wood: 1.25 }, taro: { hz: 220, wood: .8 } };
const SCALE = [0, 2, 3, 7, 8];                    // hirajoshi
const note = (deg: number, root = 146.83): number => root * 2 ** ((SCALE[((deg % 5) + 5) % 5]! + 12 * Math.floor(deg / 5)) / 12);
/** Koto line for 8 bars of 8 eighths; null is a rest. */
const RIFF_FIGHT = [0, null, 5, 4, null, 3, 5, null, 0, null, 5, 7, null, 6, 5, 3, 1, null, 6, 5, null, 4, 6, null, 1, null, 6, 8, 7, null, 5, 4, 0, null, 5, 4, null, 3, 5, null, 0, null, 7, 8, null, 10, 8, 7, 3, null, 8, 7, null, 6, 5, null, 4, null, 3, 1, 0, null, null, null];
const RIFF_CALM = [5, null, null, null, 7, null, 8, null, 6, null, null, null, 5, null, null, null, 3, null, null, null, 5, null, 4, null, 1, null, null, null, 0, null, null, null, 5, null, null, null, 8, null, 10, null, 9, null, null, 8, 7, null, null, null, 6, null, 5, null, 3, null, null, null, 0, null, null, null, null, null, null, null];

export class Sound {
  private ctx: AudioContext | null = null; private fx!: GainNode; private mus!: GainNode; private duck!: GainNode; private rev!: ConvolverNode; private noise!: AudioBuffer; private readonly plucks = new Map<number, AudioBuffer>(); private hum: { g: GainNode; o: OscillatorNode[]; f: BiquadFilterNode }[] = [];
  private vFx = .8; private vMus = .55; private step = 0; private nextT = 0; private timer = 0; private mode: 'calm' | 'fight' | 'off' = 'off'; private wanted: 'calm' | 'fight' | 'off' = 'off'; private tense = 0; private rngS = 7;

  /** Must be called from a tap or key press; browsers keep sound off until then. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume(); return; } const C = window.GAME_AUDIO ?? (window.AudioContext ? new AudioContext({ latencyHint: 'interactive' }) : null); if (!C) return; this.ctx = C;
    const lim = C.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; lim.attack.value = .003; lim.release.value = .16; const wall = C.createDynamicsCompressor(), out = C.createGain(); wall.threshold.value = -4; wall.knee.value = 0; wall.ratio.value = 20; wall.attack.value = .001; wall.release.value = .08; out.gain.value = .66; lim.connect(wall).connect(out).connect(C.destination); this.fx = C.createGain(); this.mus = C.createGain(); this.fx.connect(lim); this.duck = C.createGain(); this.mus.connect(this.duck).connect(lim);
    const n = C.sampleRate * 2; this.noise = C.createBuffer(1, n, C.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = this.rnd() * 2 - 1;
    const ir = C.createBuffer(2, C.sampleRate * 1.9, C.sampleRate); for (const c of [0, 1]) { const x = ir.getChannelData(c); let lp = 0; for (let i = 0; i < x.length; i++) { const k = i / x.length; lp += ((this.rnd() * 2 - 1) - lp) * (.55 - .45 * k); x[i] = lp * (1 - k) ** 3.2; } } this.rev = C.createConvolver(); this.rev.buffer = ir; const rg = C.createGain(); rg.gain.value = .42; this.rev.connect(rg).connect(lim);
    this.ambient(); this.levels(this.vFx, this.vMus); this.music(this.wanted); this.timer = window.setInterval(() => this.schedule(), 60); void C.resume();
  }
  private rnd(): number { this.rngS = (this.rngS * 16807) % 2147483647; return this.rngS / 2147483647; }
  levels(fx: number, mus: number): void { this.vFx = fx; this.vMus = mus; if (this.ctx) { this.fx.gain.setTargetAtTime(fx * .9, this.ctx.currentTime, .03); this.mus.gain.setTargetAtTime(mus * .8, this.ctx.currentTime, .05); } }
  /** Silences everything while the page is hidden. */
  suspend(off: boolean): void { if (!this.ctx) return; if (off) void this.ctx.suspend(); else void this.ctx.resume(); }

  /** Music steps back for a moment so a big blow is heard. */
  private dip(depth: number, hold: number): void { const g = this.duck.gain, t = this.ctx!.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, .012); g.setTargetAtTime(1, t + hold, .22); }

  // building blocks
  private env(g: number, a: number, d: number, at: number, pan = 0, wet = .25, out: AudioNode = this.fx): GainNode { const C = this.ctx!, e = C.createGain(); e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(g, at + a); e.gain.exponentialRampToValueAtTime(.0001, at + a + d); const p = C.createStereoPanner(); p.pan.value = Math.max(-.8, Math.min(.8, pan)); e.connect(p).connect(out); if (wet > 0) { const w = C.createGain(); w.gain.value = wet * (out === this.fx ? this.vFx : this.vMus); p.connect(w).connect(this.rev); } return e; }
  private tone(f0: number, f1: number, g: number, a: number, d: number, pan = 0, type: OscillatorType = 'sine', at = this.ctx!.currentTime, wet = .25, out?: AudioNode): void { const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, at); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + a + d * .7); o.connect(this.env(g, a, d, at, pan, wet, out)); o.start(at); o.stop(at + a + d + .05); }
  private hiss(f0: number, f1: number, q: number, g: number, a: number, d: number, pan = 0, type: BiquadFilterType = 'bandpass', at = this.ctx!.currentTime, wet = .2, out?: AudioNode): void { const C = this.ctx!, s = C.createBufferSource(), f = C.createBiquadFilter(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + a + d); s.connect(f).connect(this.env(g, a, d, at, pan, wet, out)); s.start(at, this.rnd() * 1.5); s.stop(at + a + d + .05); }
  private ring(hz: number, part: number[], g: number, d: number, pan = 0, at = this.ctx!.currentTime, wet = .4): void { part.forEach((r, i) => { this.tone(hz * r, hz * r, g / (1 + i * .9), .002, d / (1 + i * .55), pan, 'sine', at, wet); this.tone(hz * r * 1.004, hz * r * 1.004, g * .5 / (1 + i), .002, d / (1 + i * .6), pan, 'sine', at, wet); }); }
  private drum(hz: number, g: number, d: number, at = this.ctx!.currentTime, out?: AudioNode, wet = .3): void { this.tone(hz * 1.9, hz, g, .002, d, 0, 'sine', at, wet, out); this.tone(hz * 2.9, hz * 1.6, g * .35, .001, d * .4, 0, 'triangle', at, wet, out); this.hiss(900, 240, .8, g * .5, .001, .06, 0, 'lowpass', at, wet, out); }

  private ambient(): void {      // far waterfalls and night air
    const C = this.ctx!, mk = (f: number, q: number, g: number, lfo: number): void => { const s = C.createBufferSource(), b = C.createBiquadFilter(), e = C.createGain(), l = C.createOscillator(), lg = C.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; e.gain.value = g; l.frequency.value = lfo; lg.gain.value = g * .45; l.connect(lg).connect(e.gain); s.connect(b).connect(e).connect(this.fx); s.start(); l.start(); }; mk(420, .5, .018, .07); mk(1500, .7, .006, .11);
    for (const id of ['kael', 'taro'] as const) { const g = C.createGain(), f = C.createBiquadFilter(), v = VOICE[id]; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 900; const o = [1, 1.006, 2.71].map((r, i) => { const x = C.createOscillator(), m = C.createGain(); x.frequency.value = v.hz * .5 * r; m.gain.value = [.5, .5, .14][i]!; x.connect(m).connect(f); x.start(); return x; }); f.connect(g).connect(this.fx); this.hum.push({ g, o, f }); }
  }
  /** The bowl note under each blade: soft at rest, singing as it moves. speed in m/s. */
  blades(ids: [FighterId, FighterId], on: [number, number], speed: [number, number]): void {
    if (!this.ctx) return; const t = this.ctx.currentTime; ids.forEach((id, i) => { const h = this.hum[i]!, k = Math.min(1, speed[i]! / 16), b = VOICE[id].hz * .5 * (1 + .22 * k); h.g.gain.setTargetAtTime(on[i]! * (.010 + .055 * k), t, .04); h.f.frequency.setTargetAtTime(500 + 2600 * k, t, .04); [1, 1.006, 2.71].forEach((r, j) => h.o[j]!.frequency.setTargetAtTime(b * r, t, .05)); });
  }

  swing(id: FighterId, m: MoveId, pan: number): void {
    if (!this.ctx) return; const v = VOICE[id], at = this.ctx.currentTime, heavy = m === 'heavy' || m === 'ultimate' || m === 'light3', dl = heavy ? .16 : m === 'palm' ? .05 : .07;
    this.hiss((heavy ? 420 : 700) * v.wood, (heavy ? 1500 : 2600) * v.wood, 1.4, heavy ? 1.15 : .80, .05, heavy ? .24 : .15, pan, 'bandpass', at + dl, .15); if (m !== 'palm') this.tone(v.hz * 2.71, v.hz * 3.3, .085, .04, .22, pan, 'sine', at + dl, .5);
  }
  hit(id: FighterId, heavy: boolean, pan: number): void { if (!this.ctx) return; const v = VOICE[id]; if (heavy) this.dip(.5, .16); this.drum(heavy ? 62 : 84, heavy ? .80 : .58, heavy ? .30 : .16); this.tone(heavy ? 210 : 260, heavy ? 110 : 150, heavy ? .30 : .2, .001, .09, pan, 'triangle'); this.hiss(3200, 500, .9, heavy ? .55 : .36, .001, heavy ? .16 : .09, pan, 'bandpass'); this.ring(v.hz * (heavy ? 1.5 : 2) * (1 + this.rnd() * .06), GLASS, heavy ? .10 : .065, heavy ? .7 : .35, pan); }
  block(id: FighterId, pan: number): void { if (!this.ctx) return; const f = VOICE[id].hz * (2.6 + this.rnd() * .3); this.ring(f, GLASS, .11, .32, pan); this.hiss(5200, 2600, 1.2, .24, .001, .06, pan); this.drum(120, .32, .08); }
  parry(id: FighterId, pan: number): void { if (!this.ctx) return; this.dip(.4, .35); this.ring(VOICE[id].hz * 3, BOWL, .20, 1.7, pan, undefined, .8); this.hiss(7000, 3000, 1.5, .36, .001, .10, pan); this.drum(90, .5, .16); }
  crush(pan: number): void { if (!this.ctx) return; this.drum(60, .8, .25); this.hiss(1800, 260, .7, .5, .001, .24, pan, 'lowpass'); }
  wave(id: FighterId, pan: number): void { if (!this.ctx) return; const h = VOICE[id].hz; this.tone(h, h * 2.4, .14, .05, .5, pan, 'triangle', undefined, .6); this.hiss(500, 3600, 1.1, .34, .05, .45, pan); this.ring(h * 2, BOWL, .07, .9, pan); }
  jump(pan: number): void { if (this.ctx) this.hiss(400, 1100, .9, .12, .03, .14, pan); }
  land(pan: number, hard = false): void { if (!this.ctx) return; this.drum(hard ? 58 : 84, hard ? .6 : .24, hard ? .2 : .08); this.hiss(2600, 900, .6, hard ? .22 : .10, .004, hard ? .3 : .16, pan, 'highpass'); }
  dash(pan: number): void { if (this.ctx) { this.hiss(500, 2400, .8, .55, .03, .16, pan); this.hiss(3000, 1500, .5, .15, .01, .2, pan, 'highpass'); } }
  foot(pan: number): void { if (this.ctx) this.hiss(1900 + this.rnd() * 700, 1000, 1.1, .14, .003, .07, pan); }
  /** Cloth torn by air, drums rolling up, a bowl swelling: 0.9 s before the cut. */
  ultimate(id: FighterId): void { if (!this.ctx) return; const at = this.ctx.currentTime, h = VOICE[id].hz; for (let i = 0; i < 14; i++) this.drum(66 + i * 1.5, .10 + i * .035, .16, at + .84 * (1 - (1 - i / 14) ** 1.6)); this.tone(h * .5, h * 2, .16, .8, .25, 0, 'triangle', at, .8); this.hiss(200, 5200, 1.2, .26, .8, .15, 0, 'bandpass', at, .6); }
  ultimateHit(id: FighterId): void { if (!this.ctx) return; this.dip(.3, .6); this.drum(48, .8, .9); this.tone(180, 60, .35, .002, .3, 0, 'triangle'); this.hiss(6000, 120, .5, .5, .001, .8, 0, 'lowpass', undefined, .8); this.ring(VOICE[id].hz * 2, BOWL, .22, 2.6, 0, undefined, 1); }
  empty(): void { if (this.ctx) { this.drum(150, .16, .05); this.tone(180, 140, .06, .005, .1); } }
  gong(big = false): void { if (!this.ctx) return; this.ring(big ? 92 : 138, [1, 1.51, 2.27, 3.02, 4.16], big ? .30 : .16, big ? 3.6 : 1.8, 0, undefined, .7); this.drum(big ? 46 : 70, big ? .9 : .45, .4); }
  tick(): void { if (this.ctx) this.ring(660, GLASS, .05, .18); }
  click(): void { if (this.ctx) { this.tone(880, 620, .07, .001, .05, 0, 'triangle'); this.drum(190, .16, .05); } }
  result(won: boolean): void { if (!this.ctx) return; const at = this.ctx.currentTime; (won ? [0, 3, 5, 8, 10] : [5, 3, 1, 0]).forEach((d, i) => this.pluck(note(d), .55, at + i * (won ? .13 : .26), 0)); this.gong(won); }

  // music
  private pluckBuffer(hz: number): AudioBuffer { const key = Math.round(hz * 10), hit = this.plucks.get(key); if (hit) return hit; const C = this.ctx!, sr = C.sampleRate, len = Math.floor(sr * 1.7), b = C.createBuffer(1, len, sr), x = b.getChannelData(0), P = sr / hz, N = Math.floor(P - .5), fr = P - .5 - N, r = new Float32Array(N + 1); let lp = 0; for (let i = 0; i <= N; i++) { lp += ((this.rnd() * 2 - 1) - lp) * .62; r[i] = lp; } let j = 0, prev = 0; const damp = .9965 - Math.min(.004, hz / 220000); for (let i = 0; i < len; i++) { const a = r[j]!, k = (j + 1) % (N + 1), y = a * (1 - fr) + r[k]! * fr, v = (y + prev) * .5 * damp; prev = y; r[j] = v; x[i] = y * Math.min(1, (len - i) / 2000); j = k; } this.plucks.set(key, b); return b; }
  private pluck(hz: number, g: number, at: number, pan: number): void { const C = this.ctx!, s = C.createBufferSource(), f = C.createBiquadFilter(), e = C.createGain(), p = C.createStereoPanner(), w = C.createGain(); s.buffer = this.pluckBuffer(hz); f.type = 'peaking'; f.frequency.value = 1900; f.gain.value = 5; e.gain.value = g; p.pan.value = pan; w.gain.value = .35 * this.vMus; s.connect(f).connect(e).connect(p).connect(this.mus); p.connect(w).connect(this.rev); s.start(at); }
  private flute(hz: number, len: number, at: number): void { const C = this.ctx!, o = C.createOscillator(), v = C.createOscillator(), vg = C.createGain(), e = this.env(.10, .22, len, at, -.25, .7, this.mus); o.type = 'triangle'; o.frequency.setValueAtTime(hz * .965, at); o.frequency.exponentialRampToValueAtTime(hz, at + .16); v.frequency.value = 5.1; vg.gain.setValueAtTime(0, at); vg.gain.linearRampToValueAtTime(hz * .012, at + len * .6); v.connect(vg).connect(o.frequency); o.connect(e); o.start(at); v.start(at); o.stop(at + len + .4); v.stop(at + len + .4); this.hiss(hz * 2, hz * 2, 6, .05, .2, len * .8, -.25, 'bandpass', at, .5, this.mus); }
  music(m: 'calm' | 'fight' | 'off'): void { this.wanted = m; if (!this.ctx || m === this.mode) return; this.mode = m; this.step = 0; this.nextT = this.ctx.currentTime + .12; }
  /** 0 calm .. 1 somebody is nearly down: adds drums. */
  tension(v: number): void { this.tense = v; }
  private schedule(): void {
    const C = this.ctx!; if (this.mode === 'off' || C.state !== 'running') return; if (this.nextT < C.currentTime) this.nextT = C.currentTime + .05; const fight = this.mode === 'fight', beat = fight ? 60 / 128 / 2 : 60 / 66 / 2;
    while (this.nextT < C.currentTime + .22) {
      const s = this.step, at = this.nextT, i = s % 64, bar = Math.floor(s / 8), riff = fight ? RIFF_FIGHT : RIFF_CALM, n = riff[i], hum = (this.rnd() - .5) * .012; if (n !== null && n !== undefined && !(fight && bar % 16 < 2 && s < 16)) { this.pluck(note(n), fight ? .30 : .36, at + Math.max(0, hum), (i % 5 - 2) * .1); if (!fight && i % 8 === 0) this.pluck(note(n - 5), .22, at, .15); if (fight && i % 16 === 0) this.pluck(note(n - 5), .34, at, 0); }
      if (fight) { const p = i % 16, soft = .55 + .45 * this.tense; if (p === 0 || p === 6 || p === 10) this.drum(p === 0 ? 50 : 58, p === 0 ? .62 : .40, .30, at, this.mus, .25); if (p === 3 || p === 13 || p === 14) this.drum(96, .20 * soft, .10, at, this.mus, .2); if (i % 2 === 1) this.hiss(7000, 5200, 2.2, .035 + .03 * this.tense, .001, .035, .3, 'bandpass', at, .1, this.mus); if (this.tense > .5 && i % 4 !== 0) this.drum(118, .13, .06, at, this.mus, .15); if (i >= 60) this.drum(70 + (i - 60) * 7, .32, .12, at, this.mus, .2); if (bar % 16 >= 8 && i % 32 === 0) { this.flute(note(10), beat * 9, at); this.flute(note(8), beat * 6, at + beat * 12); this.flute(note(7), beat * 9, at + beat * 20); } }
      else { if (i % 32 === 0) this.drum(44, .34, .9, at, this.mus, .6); if (i % 64 === 16) { this.flute(note(10), beat * 7, at); this.flute(note(8), beat * 5, at + beat * 9); } }
      this.step++; this.nextT += beat;
    }
  }
}
