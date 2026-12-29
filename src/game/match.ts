// The match: rounds, timer, hit resolution and projectiles. Deterministic for a given input sequence.
import { Fighter } from './fighter';
import { MOVES, NO_INPUT, RULES, type FighterId, type GameEvent, type Input, type Move, type MoveId } from './types';

/** A travelling moon wave. */
export interface Wave { who: 0 | 1; x: number; y: number; dir: 1 | -1; life: number }
export type Phase = 'intro' | 'fight' | 'roundEnd' | 'matchEnd';

export class Match {
  readonly fighters: [Fighter, Fighter];
  readonly wins: [number, number] = [0, 0];
  waves: Wave[] = []; phase: Phase = 'intro'; phaseFrame = 0; round = 1; timeFrames = RULES.round_seconds * 60; hitstop = 0; frame = 0;
  winner: 0 | 1 | -1 = -1;
  private queue: GameEvent[] = [];

  /** training: endless round, health refills, no timer. */
  constructor(a: FighterId, b: FighterId, readonly training = false) {
    const emit = (e: GameEvent): void => { this.queue.push(e); };
    this.fighters = [new Fighter(a, 0, emit), new Fighter(b, 1, emit)]; this.startRound();
  }
  get seconds(): number { return Math.ceil(this.timeFrames / 60); }

  private startRound(): void {
    this.fighters[0].reset(-RULES.start_x); this.fighters[1].reset(RULES.start_x); this.waves = []; this.phase = 'intro'; this.phaseFrame = 0; this.timeFrames = RULES.round_seconds * 60; this.hitstop = 0; this.winner = -1;
    this.queue.push({ type: 'round', n: this.round });
  }

  /** Advances one 60 Hz frame and returns what happened. */
  step(a: Input, b: Input): GameEvent[] {
    this.frame++; this.phaseFrame++; const [p, q] = this.fighters, fighting = this.phase === 'fight';
    p.read(fighting ? a : NO_INPUT); q.read(fighting ? b : NO_INPUT);
    if (this.hitstop > 0) { this.hitstop--; return this.flush(); }
    if (this.phase === 'intro' && this.phaseFrame >= (this.training ? 40 : RULES.intro_frames)) { this.phase = 'fight'; this.phaseFrame = 0; p.set('idle'); q.set('idle'); this.queue.push({ type: 'fight' }); }
    p.step(q); q.step(p); this.separate();
    if (this.phase === 'fight') { this.moveWaves(); this.resolve(p, q); this.resolve(q, p); this.clock(); }
    else if (this.phase === 'roundEnd' && this.phaseFrame === 70 && this.winner >= 0) { const w = this.fighters[this.winner as 0 | 1]; if (w.state !== 'ko') { w.set('win'); w.vx = 0; } }
    else if (this.phase === 'roundEnd' && this.phaseFrame >= RULES.round_end_frames) this.nextRound();
    return this.flush();
  }
  private flush(): GameEvent[] { const q = this.queue; this.queue = []; return q; }

  private clock(): void {
    const [p, q] = this.fighters;
    if (this.training) { for (const f of this.fighters) if (f.free && this.frame % 2 === 0) { f.health = Math.min(f.stats.health, f.health + 12); f.gain(1.5); } return; }
    const s = this.seconds; this.timeFrames--; if (this.seconds !== s && this.seconds <= 10) this.queue.push({ type: 'tick', seconds: this.seconds });
    if (p.health <= 0 || q.health <= 0) this.endRound(p.health <= 0 && q.health <= 0 ? -1 : p.health <= 0 ? 1 : 0, 'ko');
    else if (this.timeFrames <= 0) { const a = p.health / p.stats.health, b = q.health / q.stats.health; this.endRound(Math.abs(a - b) < 1e-6 ? -1 : a > b ? 0 : 1, 'time'); }
  }
  private endRound(w: 0 | 1 | -1, reason: 'ko' | 'time'): void {
    this.phase = 'roundEnd'; this.phaseFrame = 0; this.winner = w; this.waves = [];
    if (w >= 0) this.wins[w as 0 | 1]++; else { this.wins[0]++; this.wins[1]++; }
    const f = w >= 0 ? this.fighters[w as 0 | 1] : null; this.queue.push({ type: 'roundEnd', winner: w, reason, perfect: !!f && f.health >= f.stats.health });
  }
  private nextRound(): void {
    const need = RULES.rounds_to_win, [a, b] = this.wins;
    if (a >= need || b >= need) {
      if (a !== b) { this.phase = 'matchEnd'; this.phaseFrame = 0; this.queue.push({ type: 'matchEnd', winner: a > b ? 0 : 1 }); return; }
      this.wins[0] = this.wins[1] = need - 1;   // double loss at match point: one deciding round
    }
    this.round++; this.startRound();
  }

  /** Keeps the two apart, inside the terrace and on one screen. */
  private separate(): void {
    const [p, q] = this.fighters, w = RULES.stage_half_width, body = RULES.body_half_width * 2, room = (f: Fighter): number => f.state === 'attack' ? f.data!.space : f.state === 'dash' ? RULES.dash_space : body, min = Math.max(body, room(p), room(q)); const L = p.x <= q.x ? p : q, R = L === p ? q : p;
    if (Math.abs(p.y - q.y) < .85 && p.state !== 'knockdown' && q.state !== 'knockdown' && p.state !== 'ko' && q.state !== 'ko') { const gap = R.x - L.x, o = gap < body ? Math.max(body - gap, Math.min(.05, min - gap)) : Math.min(.05, min - gap); if (o > 0) { L.x -= o / 2; R.x += o / 2; } }
    if (R.x - L.x > RULES.max_separation) { const o = R.x - L.x - RULES.max_separation; if (Math.abs(L.vx) > Math.abs(R.vx)) L.x += o; else R.x -= o; }
    for (const f of [L, R]) f.x = Math.max(-w, Math.min(w, f.x));
    if (Math.abs(p.y - q.y) < .85 && R.x - L.x < body && p.state !== 'knockdown' && q.state !== 'knockdown') { if (L.x <= -w) R.x = Math.max(R.x, L.x + body); else if (R.x >= w) L.x = Math.min(L.x, R.x - body); }
  }

  private resolve(a: Fighter, d: Fighter): void {
    const m = a.data, id = a.move; if (!m || !id || a.hitDone || a.state !== 'attack') return;
    if (m.kind === 'wave') { if (a.frame === a.span(m.startup) + 1) { this.waves.push({ who: a.side, x: a.x + a.facing * .7, y: 1.05, dir: a.facing, life: 110 }); a.hitDone = true; this.queue.push({ type: 'wave', who: a.side, x: a.x, y: 1.05 }); } return; }
    if (!a.isActive) return;
    const dist = (d.x - a.x) * a.facing, reach = m.reach + a.stats.reach_bonus + .25;
    if (dist < -.25 || dist > reach) return;
    if (!m.low && !m.air && m.kind === 'strike' && d.low && m.weight === 'light') return;        // ducked under
    if (m.low && d.y > .35) return; if (!m.air && d.y > 1.15) return; if (m.air && a.y - d.y > RULES.air_reach_down) return;
    this.connect(a, d, m, id, a.x + a.facing * Math.min(dist * .62 + .25, dist));
  }

  private connect(a: Fighter, d: Fighter, m: Move, id: MoveId, x: number, wave = false): void {
    if (d.invulnerable > 0 || d.state === 'knockdown' || d.state === 'getup' || d.state === 'ko') return;
    const R = RULES, dir = (a.x <= d.x ? 1 : -1) as 1 | -1, y = m.low ? .45 : 1.15 + d.y; if (!wave) { a.hitDone = true; a.contact = true; }
    const facing = d.facing === -dir, guard = facing && d.grounded && (d.state === 'block' || d.state === 'blockstun');
    if (guard && d.parryTimer > 0 && d.state === 'block' && m.kind !== 'ultimate' && m.kind !== 'guard_break') {
      d.gain(R.energy_on_parry); d.parryTimer = 0; this.hitstop = R.hitstop.parry; if (!wave) a.stunned('stagger', R.parry_stagger, -dir * .05); d.set('idle'); this.queue.push({ type: 'parry', who: d.side, move: id, x, y }); return;
    }
    if (guard && m.kind !== 'guard_break') {
      const chip = Math.min(d.health - 1, Math.round(m.damage * R.chip_ratio * a.stats.damage_scale)); if (chip > 0) d.health -= chip;
      d.stunned('blockstun', m.blockstun, dir * m.push); a.gain(m.damage * R.energy_on_block); d.gain(m.damage * R.energy_on_block); this.hitstop = R.hitstop.block; this.queue.push({ type: 'block', who: d.side, move: id, x, y }); return;
    }
    const counter = d.state === 'attack' && d.frame <= d.span(d.data!.startup), inCombo = d.state === 'hitstun' || d.state === 'crushed' || d.state === 'stagger';
    a.combo = inCombo ? a.combo + 1 : 1; const scale = Math.max(R.combo_scaling_min, R.combo_scaling ** (a.combo - 1));
    const dmg = Math.round(m.damage * scale * a.stats.damage_scale * (counter ? 1.2 : 1)); d.health = Math.max(0, d.health - dmg); a.gain(m.kind === 'ultimate' ? 0 : m.damage * R.energy_on_hit); d.gain(m.damage * R.energy_on_hurt); d.combo = 0;
    d.lastHurt = m.low ? 'low' : m.weight === 'heavy' ? 'heavy' : 'high'; const heavy = m.weight === 'heavy';
    if (guard) this.queue.push({ type: 'crush', who: d.side, move: id, x, y }); this.queue.push({ type: 'hit', who: a.side, move: id, damage: dmg, combo: a.combo, x, y, counter });
    if (d.health <= 0 && !this.training) { d.launch(dir * .075, .085, 'ko'); this.hitstop = R.hitstop.ko; return; }
    if (d.health <= 0) d.health = 1;
    if (m.knockdown || !d.grounded) d.launch(dir * (id === 'low' ? .035 : id === 'ultimate' ? .125 : .092), id === 'low' ? .055 : id === 'ultimate' ? .13 : .085);
    else d.stunned(guard ? 'crushed' : 'hitstun', m.hitstun + (counter ? 5 : 0), dir * m.push);
    this.hitstop = id === 'ultimate' ? R.hitstop.ultimate : heavy ? R.hitstop.heavy : R.hitstop.light;
  }

  private moveWaves(): void {
    const m = MOVES.wave;
    for (const w of this.waves) {
      w.x += w.dir * (m.projectile_speed ?? .1); w.life--; const a = this.fighters[w.who], d = this.fighters[w.who === 0 ? 1 : 0];
      if (Math.abs(d.x - w.x) < .42 && d.y < 1.1 && d.invulnerable === 0 && !['knockdown', 'getup', 'ko'].includes(d.state)) { this.connect(a, d, m, 'wave', w.x, true); w.life = 0; }
      if (Math.abs(w.x) > RULES.stage_half_width + 2.5) w.life = 0;
    }
    if (this.waves.length === 2 && Math.abs(this.waves[0]!.x - this.waves[1]!.x) < .4) for (const w of this.waves) w.life = 0;
    for (const w of this.waves) if (w.life <= 0) this.queue.push({ type: 'waveEnd', who: w.who, x: w.x, y: w.y }); this.waves = this.waves.filter(w => w.life > 0);
  }
}
