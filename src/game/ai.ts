// The computer opponent: sees the foe with a reaction delay, weighs range, and plays the same buttons a person has.
import type { Fighter } from './fighter';
import type { Match } from './match';
import { AI_LEVELS, NO_INPUT, RULES, type AiLevel, type Difficulty, type Input } from './types';

/** Small seedable random source, so a match can be replayed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type Plan = 'approach' | 'retreat' | 'hold' | 'string' | 'heavy' | 'low' | 'palm' | 'wave' | 'ultimate' | 'jump' | 'lunge' | 'guard' | 'rise' | 'parry' | 'evade';

export class Ai {
  private plan: Plan = 'hold'; private t = 0; private seen: string[] = []; private decided = ''; private presses = 0; /** how often the foe has used each move lately */ private readonly habit = new Map<string, number>(); private noted = ''; private wasGuarding = false; private wasHurt = false; /** this string is a punish: press at once */ private answer = false; private readonly lv: AiLevel;
  constructor(readonly difficulty: Difficulty, private readonly rnd: () => number) { this.lv = AI_LEVELS[difficulty]; }

  /** The buttons for this frame. me must be one of the match's fighters. */
  think(match: Match, me: Fighter, foe: Fighter): Input {
    if (match.phase !== 'fight') { this.plan = 'hold'; this.t = 20; this.seen = []; return NO_INPUT; }
    const d = Math.abs(foe.x - me.x), now = foe.state === 'attack' ? `a:${foe.move}` : foe.state; this.seen.push(now); if (this.seen.length > this.lv.reaction) this.seen.shift();
    const view = this.seen[0] ?? 'idle', threat = view.startsWith('a:') && foe.state === 'attack' && d < 2.5 + (view === 'a:ultimate' ? 1.6 : 0), incoming = match.waves.some(w => w.who !== me.side && Math.abs(w.x - me.x) < 1.9);
    this.watch(foe, view); const leaping = (view === 'jump' || view === 'a:air') && !foe.grounded && d < 2.5;
    const key = leaping ? 'jump' : threat ? `${foe.move}` : incoming ? 'wave' : ''; if (key && key !== this.decided && me.free) { this.decided = key; this.defend(key, d, foe.state !== 'attack' || foe.frame < foe.span(foe.data!.startup)); } else if (!key) this.decided = '';
    // a guarded blow leaves the striker open: answer it
    const guarding = me.state === 'blockstun'; if (this.wasGuarding && !guarding && me.free && (foe.state === 'land' || (foe.state === 'attack' && foe.frame > foe.span(foe.data!.startup) + foe.data!.active)) && d < 2 && this.rnd() < this.lv.punish * (this.flowing(foe) ? .2 : 1)) { const ducking = foe.move === 'low'; this.go(ducking ? 'low' : 'string', 26); this.answer = !ducking; this.decided = key; } else if (this.wasGuarding && !guarding && me.free && this.flowing(foe) && this.rnd() < this.lv.block) { this.go('guard', 16); this.decided = key; } this.wasGuarding = guarding;
    // just been cut: cover up before anything else
    const hurt = me.state === 'hitstun'; if (this.wasHurt && !hurt && me.free && this.rnd() < this.lv.block) { this.go('guard', 22 + this.rnd() * 14); this.decided = key; } this.wasHurt = hurt;
    if (!key && me.free && ['stagger', 'crushed'].includes(view) && this.plan !== 'string' && this.rnd() < this.lv.punish) this.go(d < 1.8 ? (this.rnd() < .5 ? 'heavy' : 'string') : 'lunge', 40);
    if (--this.t <= 0) this.decide(match, me, foe, d);
    return this.act(me, foe, d);
  }
  /** True while the foe's string can still run on, so answering now would meet the next cut. */
  private flowing(foe: Fighter): boolean { return foe.state === 'attack' && (foe.move === 'light1' || foe.move === 'light2') && foe.frame < foe.span(foe.data!.startup) + foe.data!.active + 8; }
  private go(p: Plan, t: number): void { this.plan = p; this.t = t; this.presses = 0; this.answer = false; }

  private watch(foe: Fighter, view: string): void {
    const s = foe.state === 'attack' ? `${foe.move}` : foe.state === 'jump' ? 'jump' : ''; if (s && s !== this.noted) { for (const [k, v] of this.habit) this.habit.set(k, v * .82); this.habit.set(s, (this.habit.get(s) ?? 0) + 1); } this.noted = s; void view;
  }

  /** How sure it is that another quick cut is coming, 0 to .8. */
  private expect(): number { let n = 0; for (const [k, v] of this.habit) if (k !== 'palm' && k !== 'wave') n = Math.max(n, v); return Math.min(.8, Math.max(0, n - 1.2) * this.lv.adapt * 2.2); }

  private defend(move: string, d: number, early: boolean): void {
    const known = Math.min(.5, Math.max(0, (this.habit.get(move) ?? 0) - 1) * this.lv.adapt), r = this.rnd();
    if (move === 'jump') { if (this.rnd() < this.lv.anti_air + known) { const q = this.rnd(); this.go(q < .34 ? 'rise' : q < .80 ? 'guard' : 'evade', 30); } return; }
    if (move === 'palm') { if (r < this.lv.block) this.go(this.rnd() < .5 ? 'string' : 'evade', 24); return; }
    if (r < this.lv.parry && early) this.go('parry', 16); else if (r < this.lv.parry + this.lv.block + known) this.go(d > 1.7 && this.rnd() < .3 ? 'evade' : 'guard', 26 + this.rnd() * 14); else if (move === 'wave' && this.rnd() < .5) this.go('jump', 30);
  }

  private decide(match: Match, me: Fighter, foe: Fighter, d: number): void {
    const L = this.lv, r = this.rnd(); if (r < L.mistakes) return this.go('hold', 12 + this.rnd() * 16);
    if (['knockdown', 'getup'].includes(foe.state)) return this.go(d < 1.4 ? 'retreat' : 'hold', 16);
    if (me.energy >= RULES.energy_max && d < 2.8 && this.rnd() < L.special * .6) return this.go('ultimate', 30);
    // the same few buttons over and over: wait behind the blade, then answer
    if (d < 2.3 && this.rnd() < this.expect()) return this.go('guard', 26 + this.rnd() * 16);
    const go = this.rnd() < L.aggression;
    if (d > 2.9) { if (me.segments >= 1 && me.segments < 4 && this.rnd() < L.special * .6) return this.go('wave', 34); return this.go(go ? (this.rnd() < .3 ? 'lunge' : 'approach') : this.rnd() < .5 ? 'hold' : 'approach', 14 + this.rnd() * 22); }
    if (d > 1.75) { if (!go) return this.go(this.rnd() < .35 ? 'retreat' : 'hold', 10 + this.rnd() * 18); const q = this.rnd(); return this.go(q < .46 ? 'approach' : q < .70 ? 'heavy' : q < .90 ? 'lunge' : 'jump', 14 + this.rnd() * 12); }
    if (!go) return this.go(this.rnd() < .45 ? 'guard' : 'retreat', 14 + this.rnd() * 16);
    const q = this.rnd(), guarding = this.seen[0] === 'block' || this.seen[0] === 'blockstun'; if (guarding && q < .60) return this.go(d < 1.45 ? 'palm' : 'approach', 24); if ((this.seen[0] === 'crouch' || this.seen[0] === 'a:low') && q < .75) return this.go(q < .45 ? 'low' : 'heavy', 34);   // quick cuts pass over a crouching foe
    return this.go(q < .48 ? 'string' : q < .64 ? 'low' : q < .84 ? 'heavy' : 'palm', 34);
  }

  private act(me: Fighter, foe: Fighter, d: number): Input {
    const to = Math.sign(foe.x - me.x) || 1, i: Input = { ...NO_INPUT }, tap = this.t % 9 < 3;
    switch (this.plan) {
      case 'approach': i.x = to; if (d < 1.4) this.t = 0; break;
      case 'retreat': i.x = -to; if (Math.abs(me.x) > RULES.stage_half_width - .5 && Math.sign(me.x) === -to) this.t = 0; break;
      case 'string': if (me.state === 'attack' && !me.contact && this.presses > 0) break; if (this.presses === 0 && me.free && this.answer) { i.attack = this.t % 2 === 0; if (i.attack) { this.presses++; this.answer = false; } break; } if (tap && this.rnd() < .25 + this.lv.combo) { i.attack = true; this.presses++; } break;
      case 'heavy': if (d > 1.9) i.x = to; else i.attack = this.t % 20 < 14 && (me.free || me.move === 'light1'); break;
      case 'low': i.down = true; i.attack = (tap || this.t > 23) && me.free; break;
      case 'palm': if (d > 1.25) i.x = to; else i.palm = tap && me.free; break;
      case 'wave': i.down = true; i.palm = tap && me.free && me.segments >= 1; break;
      case 'ultimate': i.palm = tap && me.free && me.energy >= RULES.energy_max; break;
      case 'jump': if (me.free) { i.up = tap; i.x = to; } else if (me.state === 'jump' && me.vy < .02 && d < 1.7) i.attack = tap; break;
      case 'lunge': if (me.free) { i.dash = tap; i.x = to; } else if (me.state === 'dash') i.attack = d < 2.3 && tap; break;
      case 'evade': if (me.free) { i.dash = tap; i.x = -to; } break;
      case 'guard': i.block = true; break;
      case 'rise': if (me.free && foe.y < 1.05 && foe.vy < .03) i.attack = tap || this.t % 2 === 0; if (foe.grounded) this.t = 0; break;   // cut a leaping foe on the way down
      case 'parry': i.block = foe.state !== 'attack' || foe.span(foe.data!.startup) - foe.frame < RULES.parry_window; break;
      default: break;
    }
    return i;
  }
}
