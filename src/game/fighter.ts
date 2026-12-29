// One fighter's state machine at 60 Hz. Pure logic; positions in metres, +x to the right.
//
// Transitions:
//   idle/walk/crouch -> jump | dash | backdash | attack | block
//   attack -> attack (cancel window after contact) | idle ; dash -> attack(lunge) | idle ; jump -> attack(air) | land ; attack(air) -> land -> idle
//   any vulnerable state -> hitstun | blockstun | crushed | knockdown | ko ; attack -> stagger (was parried)
//   knockdown -> getup -> idle ; hitstun/blockstun/crushed/stagger -> idle
import { MOVES, ROSTER, RULES, NO_INPUT, type FighterId, type GameEvent, type Input, type Move, type MoveId, type State, type Stats } from './types';

type Button = 'attack' | 'palm' | 'dash' | 'up';

/** A fighter in the simulation. The match owns two of these. */
export class Fighter {
  readonly stats: Stats;
  x = 0; y = 0; vy = 0; vx = 0; facing: 1 | -1 = 1;
  health: number; energy = RULES.energy_start; state: State = 'idle'; frame = 0;
  move: MoveId | null = null; stun = 0; hitDone = false; contact = false; invulnerable = 0;
  /** Hits landed by this fighter without the other recovering. */
  combo = 0; walkDir = 0; airDir = 0; parryTimer = 0; parryCooldown = 0; lastHurt: 'high' | 'low' | 'heavy' = 'high'; stunTotal = 1;
  private buffer: Record<Button, number> = { attack: 0, palm: 0, dash: 0, up: 0 };
  private prev: Input = NO_INPUT; private held = 0; private stepAcc = 0; /** frames the current landing takes */ landing = 0;

  constructor(readonly id: FighterId, readonly side: 0 | 1, private readonly emit: (e: GameEvent) => void) {
    this.stats = ROSTER[id]; this.health = this.stats.health;
  }

  /** Puts the fighter back at its mark; energy carries over between rounds. */
  reset(x: number): void {
    this.x = x; this.y = this.vx = this.vy = 0; this.facing = this.side === 0 ? 1 : -1; this.health = this.stats.health;
    this.set('intro'); this.combo = 0; this.invulnerable = 0; this.move = null; this.parryTimer = this.parryCooldown = 0; this.clearBuffer();
  }
  clearBuffer(): void { this.buffer = { attack: 0, palm: 0, dash: 0, up: 0 }; this.held = 0; }
  set(s: State): void { this.state = s; this.frame = 0; if (s !== 'attack') this.move = null; }
  get data(): Move | null { return this.move ? MOVES[this.move] : null; }
  /** Frame counts stretched by the fighter's speed. */
  span(n: number): number { return Math.round(n / this.stats.speed_scale); }
  get grounded(): boolean { return this.y <= 0; }
  get free(): boolean { return this.state === 'idle' || this.state === 'walk' || this.state === 'crouch' || this.state === 'block'; }
  get isActive(): boolean {
    const m = this.data; if (!m || this.state !== 'attack') return false;
    const s = this.span(m.startup); return this.frame > s && this.frame <= s + m.active;
  }
  /** Low profile: high swings pass over. */
  get low(): boolean { return this.state === 'crouch' || (this.state === 'attack' && this.move === 'low'); }
  get segments(): number { return Math.floor(this.energy / RULES.energy_segment); }
  gain(e: number): void { this.energy = Math.min(RULES.energy_max, this.energy + e); }

  /** Reads this frame's input into the buffer. Called every frame, also during hitstop. */
  read(i: Input): void {
    for (const k of ['attack', 'palm', 'dash', 'up'] as const) {
      if (i[k] && !this.prev[k]) this.buffer[k] = RULES.input_buffer; else if (this.buffer[k] > 0) this.buffer[k]--;
    }
    this.held = i.attack ? this.held + 1 : 0;
    if (i.block && !this.prev.block && this.parryCooldown === 0 && this.free) { this.parryTimer = RULES.parry_window; this.parryCooldown = RULES.parry_cooldown + RULES.parry_window; }
    this.prev = i;
  }
  private take(b: Button): boolean { if (this.buffer[b] > 0) { this.buffer[b] = 0; return true; } return false; }

  start(m: MoveId): boolean {
    const d = MOVES[m];
    if (d.cost && this.energy < d.cost) { this.emit({ type: 'noEnergy', who: this.side }); return false; }
    if (d.cost) this.energy -= d.cost;
    this.set('attack'); this.move = m; this.hitDone = this.contact = false; this.emit({ type: 'swing', who: this.side, move: m });
    if (m === 'ultimate') { this.emit({ type: 'ultimate', who: this.side }); this.invulnerable = this.span(d.startup) + 4; }
    return true;
  }

  /** One frame of movement and decisions. foe is only read. */
  step(foe: Fighter): void {
    const i = this.prev; this.frame++;
    if (this.invulnerable > 0) this.invulnerable--; if (this.parryTimer > 0) this.parryTimer--; if (this.parryCooldown > 0) this.parryCooldown--;
    const fwd = i.x * this.facing;
    if (this.free) {
      this.facing = foe.x >= this.x ? 1 : -1; this.vx = 0;
      if (this.palmPress(i) || this.attackPress(i, fwd, Math.abs(foe.x - this.x))) { /* started a move */ }
      else if (this.take('dash')) { const back = fwd < -0.3; this.set(back ? 'backdash' : 'dash'); this.emit({ type: 'dash', who: this.side, x: this.x }); }
      else if (this.take('up')) { this.set('jump'); this.airDir = Math.abs(i.x) > .3 ? Math.sign(i.x) : 0; }
      else if (i.block) { if (this.state !== 'block') this.set('block'); }
      else if (i.down) { if (this.state !== 'crouch') this.set('crouch'); }
      else if (Math.abs(i.x) > .25) {
        if (this.state !== 'walk' || this.walkDir !== Math.sign(fwd)) { this.set('walk'); this.walkDir = Math.sign(fwd); }
        const v = fwd > 0 ? this.stats.walk_forward : this.stats.walk_back; this.vx = Math.sign(i.x) * v * Math.min(1, Math.abs(i.x) * 1.15); this.stepAcc += Math.abs(this.vx);
        if (this.stepAcc > .62) { this.stepAcc = 0; this.emit({ type: 'step', who: this.side, x: this.x }); }
      } else if (this.state !== 'idle') this.set('idle');
    } else this.stepBusy(i, fwd);
    this.x += this.vx;
    if (!this.grounded || this.vy > 0) { this.y += this.vy; this.vy -= RULES.gravity; if (this.y <= 0) this.landed(); }
  }

  private palmPress(i: Input): boolean {
    if (!this.take('palm')) return false;
    if (this.energy >= RULES.energy_max) return this.start('ultimate');
    return this.start(i.down ? 'wave' : 'palm');
  }
  private attackPress(i: Input, fwd: number, dist: number): boolean {
    if (!this.take('attack')) return false;
    return this.start(i.down ? 'low' : fwd > .55 && dist > RULES.lunge_distance ? 'lunge' : 'light1');
  }

  private stepBusy(i: Input, fwd: number): void {
    const R = RULES;
    switch (this.state) {
      case 'jump':
        if (this.grounded) {   // the legs load for a few frames before the feet leave the floor
          if (Math.abs(i.x) > .3) this.airDir = Math.sign(i.x); if (this.frame < R.jump_start) break;
          this.vy = R.jump_velocity; this.emit({ type: 'jump', who: this.side, x: this.x });
        }
        this.vx = this.airDir * .052; if (this.take('attack')) { this.start('air'); this.vx = this.airDir * .052; } break;
      case 'dash': case 'backdash': {
        const back = this.state === 'backdash', n = back ? R.dash.back_frames : R.dash.frames, t = this.frame / n;
        this.vx = (back ? -R.dash.back_speed : R.dash.speed) * this.facing * Math.max(0, 1 - t * t); this.invulnerable = back && this.frame >= R.dash.invulnerable[0]! && this.frame <= R.dash.invulnerable[1]! ? 1 : this.invulnerable;
        if (!back && this.frame > 3 && this.take('attack')) this.start('lunge'); else if (!back && this.frame > 5 && this.buffer.palm > 0) this.palmPress(i); else if (this.frame >= n) this.set('idle'); break;
      }
      case 'attack': this.stepAttack(i); break;
      case 'hitstun': case 'blockstun': case 'crushed': case 'stagger':
        this.vx *= .86; if (--this.stun <= 0 && this.grounded) this.set('idle'); break;
      case 'knockdown': this.vx *= this.grounded ? .88 : 1; if (this.grounded && this.frame >= R.knockdown_frames) { this.set('getup'); this.invulnerable = R.getup_invulnerable; } break;
      case 'land': this.vx *= .6; if (this.frame >= this.landing) this.set('idle'); break;
      case 'getup': this.vx = 0; if (this.frame >= R.getup_frames) this.set('idle'); break;
      default: this.vx *= .88;
    }
  }

  private stepAttack(i: Input): void {
    const m = this.data!, id = this.move!, s = this.span(m.startup), end = s + m.active + this.span(m.recovery);
    if (id === 'air') return;
    // holding the button turns an opening light cut into the heavy one
    if (id === 'light1' && this.held >= RULES.heavy_hold_frames && this.frame <= s && !this.hitDone) { this.move = 'heavy'; return; }
    const from = Math.max(1, s - 5); this.vx = this.frame >= from && this.frame <= s + m.active ? m.step * this.facing * this.stats.speed_scale : this.vx * .72;
    if (this.contact && this.frame > s + 1 && this.frame <= end - 2) {
      const can = (q: MoveId): boolean => m.cancel.includes(q);
      if (this.buffer.palm > 0) {
        const want: MoveId = this.energy >= RULES.energy_max ? 'ultimate' : i.down ? 'wave' : 'palm';
        if (can(want)) { this.buffer.palm = 0; if (this.start(want)) return; }
      }
      if (this.buffer.attack > 0) {
        const want: MoveId | null = can('light2') ? 'light2' : can('light3') ? 'light3' : null;
        if (want && this.frame > s + m.active) { this.buffer.attack = 0; this.start(want); return; }
      }
    } else if (this.frame > s + m.active + 3 && this.buffer.attack > 0 && (id === 'light1' || id === 'light2')) {
      this.buffer.attack = 0; this.start(id === 'light1' ? 'light2' : 'light3'); return;   // the string also flows on a miss
    }
    if (this.frame >= end) { this.set('idle'); this.vx = 0; }
  }

  private landed(): void {
    this.y = 0; this.vy = 0; this.emit({ type: this.state === 'knockdown' || this.state === 'ko' ? 'fall' : 'land', who: this.side, x: this.x });
    if (this.state === 'jump' || (this.state === 'attack' && this.move === 'air')) { this.landing = this.state === 'attack' ? RULES.air_land_frames : RULES.land_frames; this.set('land'); this.vx = 0; }
  }

  /** Puts the fighter into a stun state for n frames, sliding away with speed push. */
  stunned(s: 'hitstun' | 'blockstun' | 'crushed' | 'stagger', n: number, push: number): void {
    this.set(s); this.stun = this.stunTotal = n; this.vx = push * this.stats.push_resist;
  }
  launch(push: number, up: number, s: 'knockdown' | 'ko' = 'knockdown'): void { this.set(s); this.vx = push * this.stats.push_resist; this.vy = up; this.y = Math.max(this.y, .001); }
}
