// The computer opponent: sees the foe with a reaction delay, weighs range, and plays the same buttons a person has.
import type { Fighter } from './fighter';
import type { Match } from './match';
import { AI_LEVELS, NO_INPUT, RULES, type AiLevel, type Difficulty, type Input } from './types';

/** Small seedable random source, so a match can be replayed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type Plan = 'approach' | 'retreat' | 'hold' | 'string' | 'heavy' | 'low' | 'palm' | 'wave' | 'ultimate' | 'jump' | 'lunge' | 'guard' | 'parry' | 'evade';

export class Ai {
  private plan: Plan = 'hold'; private t = 0; private seen: string[] = []; private decided = ''; private presses = 0; private readonly lv: AiLevel;
  constructor(readonly difficulty: Difficulty, private readonly rnd: () => number) { this.lv = AI_LEVELS[difficulty]; }

  /** The buttons for this frame. me must be one of the match's fighters. */
  think(match: Match, me: Fighter, foe: Fighter): Input {
    if (match.phase !== 'fight') { this.plan = 'hold'; this.t = 20; this.seen = []; return NO_INPUT; }
    const d = Math.abs(foe.x - me.x), now = foe.state === 'attack' ? `a:${foe.move}` : foe.state; this.seen.push(now); if (this.seen.length > this.lv.reaction) this.seen.shift();
    const view = this.seen[0] ?? 'idle', threat = view.startsWith('a:') && foe.state === 'attack' && d < 2.5 + (view === 'a:ultimate' ? 1.6 : 0), incoming = match.waves.some(w => w.who !== me.side && Math.abs(w.x - me.x) < 1.9);
    const key = threat ? `${foe.move}` : incoming ? 'wave' : ''; if (key && key !== this.decided && me.free) { this.decided = key; this.defend(key, d); } else if (!key) this.decided = '';
    if (!key && me.free && ['stagger', 'crushed'].includes(view) && this.plan !== 'string' && this.rnd() < this.lv.punish) this.go(d < 1.8 ? (this.rnd() < .5 ? 'heavy' : 'string') : 'lunge', 40);
    if (--this.t <= 0) this.decide(match, me, foe, d);
    return this.act(me, foe, d);
  }
  private go(p: Plan, t: number): void { this.plan = p; this.t = t; this.presses = 0; }

  private defend(move: string, d: number): void {
    const r = this.rnd();
    if (move === 'palm') { if (r < this.lv.block) this.go(this.rnd() < .5 ? 'string' : 'evade', 24); return; }
    if (r < this.lv.parry) this.go('parry', 16); else if (r < this.lv.parry + this.lv.block) this.go(d > 1.7 && this.rnd() < .3 ? 'evade' : 'guard', 26 + this.rnd() * 14); else if (move === 'wave' && this.rnd() < .5) this.go('jump', 30);
  }

  private decide(match: Match, me: Fighter, foe: Fighter, d: number): void {
    const L = this.lv, r = this.rnd(); if (r < L.mistakes) return this.go('hold', 14 + this.rnd() * 26);
    if (['knockdown', 'getup'].includes(foe.state)) return this.go(d < 1.3 ? 'retreat' : 'hold', 16);
    if (me.energy >= RULES.energy_max && d < 2.8 && this.rnd() < L.special * .6) return this.go('ultimate', 30);
    const go = this.rnd() < L.aggression;
    if (d > 2.9) { if (me.segments >= 1 && me.segments < 4 && this.rnd() < L.special * .4) return this.go('wave', 34); return this.go(go ? (this.rnd() < .3 ? 'lunge' : 'approach') : this.rnd() < .5 ? 'hold' : 'approach', 14 + this.rnd() * 22); }
    if (d > 1.75) { if (!go) return this.go(this.rnd() < .35 ? 'retreat' : 'hold', 10 + this.rnd() * 18); const q = this.rnd(); return this.go(q < .55 ? 'approach' : q < .72 ? 'heavy' : q < .88 ? 'lunge' : 'jump', 14 + this.rnd() * 12); }
    if (!go) return this.go(this.rnd() < .45 ? 'guard' : 'retreat', 14 + this.rnd() * 16);
    const q = this.rnd(), guarding = this.seen[0] === 'block' || this.seen[0] === 'blockstun'; if (guarding && q < .60) return this.go(d < 1.2 ? 'palm' : 'approach', 24); return this.go(q < .58 ? 'string' : q < .74 ? 'low' : q < .86 ? 'heavy' : 'palm', 34);
  }

  private act(me: Fighter, foe: Fighter, d: number): Input {
    const to = Math.sign(foe.x - me.x) || 1, i: Input = { ...NO_INPUT }, tap = this.t % 9 < 3;
    switch (this.plan) {
      case 'approach': i.x = to; if (d < 1.35) this.t = 0; break;
      case 'retreat': i.x = -to; if (Math.abs(me.x) > RULES.stage_half_width - .5 && Math.sign(me.x) === -to) this.t = 0; break;
      case 'string': if (me.state === 'attack' && !me.contact && this.presses > 0) break; if (tap && this.rnd() < .25 + this.lv.combo) { i.attack = true; this.presses++; } break;
      case 'heavy': if (d > 1.9) i.x = to; else i.attack = this.t % 20 < 14 && (me.free || me.move === 'light1'); break;
      case 'low': i.down = true; i.attack = tap && me.free; break;
      case 'palm': if (d > 1.05) i.x = to; else i.palm = tap && me.free; break;
      case 'wave': i.down = true; i.palm = tap && me.free && me.segments >= 1; break;
      case 'ultimate': i.palm = tap && me.free && me.energy >= RULES.energy_max; break;
      case 'jump': if (me.free) { i.up = tap; i.x = to; } else if (me.state === 'jump' && me.vy < .02 && d < 1.7) i.attack = tap; break;
      case 'lunge': if (me.free) { i.dash = tap; i.x = to; } else if (me.state === 'dash') i.attack = d < 2.3 && tap; break;
      case 'evade': if (me.free) { i.dash = tap; i.x = -to; } break;
      case 'guard': i.block = true; break;
      case 'parry': i.block = this.t < 13; break;
      default: break;
    }
    return i;
  }
}
