import { describe, expect, it } from 'vitest';
import { Match } from '../../../src/game/match';
import { Ai, seeded } from '../../../src/game/ai';
import { MOVES, NO_INPUT, RULES, type GameEvent, type Input } from '../../../src/game/types';

const inp = (o: Partial<Input>): Input => ({ ...NO_INPUT, ...o });
function ready(gap = 1.2): Match { const m = new Match('kael', 'kael'); while (m.phase !== 'fight') m.step(NO_INPUT, NO_INPUT); m.fighters[0].x = -gap / 2; m.fighters[1].x = gap / 2; return m; }
function run(m: Match, n: number, a: (f: number) => Input, b: (f: number) => Input = () => NO_INPUT): GameEvent[] { const e: GameEvent[] = []; for (let f = 0; f < n; f++) e.push(...m.step(a(f), b(f))); return e; }
const tap = (k: Partial<Input>, at = 0) => (f: number): Input => (f === at || f === at + 1 ? inp(k) : NO_INPUT);

describe('hit resolution', () => {
  it('test_light_attack_in_range_deals_listed_damage', () => {
    const m = ready(); run(m, 40, tap({ attack: true })); expect(m.fighters[1].health).toBe(m.fighters[1].stats.health - MOVES.light1.damage);
  });
  it('test_attack_out_of_reach_misses', () => { const m = ready(4); run(m, 40, tap({ attack: true })); expect(m.fighters[1].health).toBe(m.fighters[1].stats.health); });
  it('test_held_block_takes_only_chip', () => {
    const m = ready(); run(m, 20, () => NO_INPUT, () => inp({ block: true })); const e = run(m, 40, tap({ attack: true }), () => inp({ block: true }));
    expect(e.some(x => x.type === 'block')).toBe(true); expect(m.fighters[1].health).toBe(m.fighters[1].stats.health - Math.round(MOVES.light1.damage * RULES.chip_ratio));
  });
  it('test_block_pressed_just_before_contact_parries_and_staggers_attacker', () => {
    const m = ready(), at = MOVES.light1.startup - 3; const e = run(m, 26, tap({ attack: true }), f => (f >= at ? inp({ block: true }) : NO_INPUT));
    expect(e.some(x => x.type === 'parry')).toBe(true); expect(m.fighters[0].state).toBe('stagger'); expect(m.fighters[1].health).toBe(m.fighters[1].stats.health);
  });
  it('test_palm_breaks_guard', () => { const m = ready(.9); run(m, 20, () => NO_INPUT, () => inp({ block: true })); const e = run(m, 22, tap({ palm: true }), () => inp({ block: true })); expect(e.some(x => x.type === 'crush')).toBe(true); });
  it('test_light_attack_passes_over_a_crouching_foe', () => { const m = ready(); run(m, 5, () => NO_INPUT, () => inp({ down: true })); run(m, 40, tap({ attack: true }), () => inp({ down: true })); expect(m.fighters[1].health).toBe(m.fighters[1].stats.health); });
  it('test_low_attack_knocks_down', () => { const m = ready(); run(m, 20, f => (f < 3 ? inp({ down: true, attack: f > 0 }) : NO_INPUT)); expect(m.fighters[1].state).toBe('knockdown'); });
  it('test_three_presses_make_a_three_hit_combo_with_scaling', () => {
    const m = ready(); const e = run(m, 90, f => inp({ attack: f % 15 < 2 && f < 47 })); const hits = e.filter(x => x.type === 'hit'); expect(hits.map(h => h.type === 'hit' && h.combo)).toEqual([1, 2, 3]);
    expect(hits[1]!.type === 'hit' && hits[1]!.damage).toBe(Math.round(MOVES.light2.damage * RULES.combo_scaling));
  });
  it('test_held_attack_becomes_heavy', () => { const m = ready(); const e = run(m, 50, () => inp({ attack: true })); expect(e.some(x => x.type === 'hit' && x.move === 'heavy')).toBe(true); });
});

describe('regressions', () => {
  it('test_string_stays_a_string_with_forward_held', () => {
    const m = ready(); const e = run(m, 90, f => inp({ x: 1, attack: f % 15 < 2 && f < 47 })); expect(e.flatMap(x => (x.type === 'swing' && x.who === 0 ? [x.move] : []))).toEqual(['light1', 'light2', 'light3']);
  });
  it('test_jump_loads_the_legs_before_leaving_the_floor', () => {
    const m = ready(3), p = m.fighters[0]; run(m, RULES.jump_start, tap({ up: true })); expect(p.state).toBe('jump'); expect(p.y).toBe(0); run(m, 4, () => NO_INPUT); expect(p.y).toBeGreaterThan(0);
  });
  it('test_air_attack_leaves_the_fighter_open_after_landing', () => {
    const m = ready(3), p = m.fighters[0]; let open = 0; run(m, 80, f => { if (p.state === 'land') open++; return inp({ up: f < 2, attack: f === 18 }); }); expect(open).toBeGreaterThanOrEqual(RULES.air_land_frames - 1);
  });
  it.each(['light1', 'heavy', 'low', 'lunge', 'air', 'palm'] as const)('test_swords_length_apart_after_%s', id => {
    const m = ready(1), [p, q] = m.fighters; p.start(id); let least = 9; run(m, 12 + MOVES[id].startup, () => { if (p.state === 'attack' && p.frame > MOVES[id].startup) least = Math.min(least, Math.abs(p.x - q.x)); return NO_INPUT; }); expect(least).toBeGreaterThan(.85);
  });
  it('test_repeating_one_move_does_not_beat_the_hard_rival', () => {
    const bots: Record<string, (f: number) => Partial<Input>> = { low: f => ({ x: 1, down: f % 20 < 10, attack: f % 20 === 5 }), air: f => ({ x: 1, up: f % 40 < 2, attack: f % 40 === 22 }), palm: f => ({ x: 1, palm: f % 24 === 0 }) };
    for (const [name, bot] of Object.entries(bots)) { let won = 0; for (let s = 0; s < 12; s++) { const m = new Match('kael', 'taro'), ai = new Ai('hard', seeded(s * 11 + 3)), [p, q] = m.fighters; for (let f = 0; f < 26000 && m.phase !== 'matchEnd'; f++) m.step(inp(bot(f)), ai.think(m, q, p)); if (m.wins[0] > m.wins[1]) won++; } expect(won, name).toBeLessThanOrEqual(4); }
  });
});

describe('energy', () => {
  it('test_wave_costs_one_segment_and_travels_to_the_foe', () => { const m = ready(3.4); m.fighters[0].energy = 120; const e = run(m, 70, f => inp({ down: f < 4, palm: f === 2 })); expect(e.some(x => x.type === 'hit' && x.move === 'wave')).toBe(true); expect(m.fighters[0].energy).toBeLessThan(60); });
  it('test_wave_without_energy_is_refused', () => { const m = ready(3); m.fighters[0].energy = 10; const e = run(m, 10, f => inp({ down: true, palm: f === 2 })); expect(e.some(x => x.type === 'noEnergy')).toBe(true); expect(m.waves.length).toBe(0); });
  it('test_full_meter_turns_palm_into_ultimate', () => { const m = ready(1.8); m.fighters[0].energy = RULES.energy_max; const e = run(m, 60, tap({ palm: true })); expect(e.some(x => x.type === 'hit' && x.move === 'ultimate')).toBe(true); expect(m.fighters[0].energy).toBeLessThan(RULES.energy_segment); });
});

describe('match flow', () => {
  it('test_match_ends_after_two_round_wins', () => {
    const m = new Match('kael', 'taro'); let e: GameEvent[] = []; for (let f = 0; f < 3000 && m.phase !== 'matchEnd'; f++) { if (m.phase === 'fight') m.fighters[1].health = 0; e = e.concat(m.step(NO_INPUT, NO_INPUT)); }
    expect(m.wins).toEqual([2, 0]); expect(e.filter(x => x.type === 'roundEnd').length).toBe(2);
  });
  it('test_timeout_gives_round_to_higher_health', () => { const m = ready(4); m.fighters[0].health -= 10; m.timeFrames = 2; run(m, 4, () => NO_INPUT); expect(m.winner).toBe(1); });
  it('test_fighters_never_overlap_or_leave_the_terrace', () => { const m = ready(1); run(m, 400, () => inp({ x: 1 }), () => inp({ x: 1 })); const [a, b] = m.fighters; expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(RULES.body_half_width * 2 - 1e-6); expect(Math.max(a.x, b.x)).toBeLessThanOrEqual(RULES.stage_half_width); });
  it('test_same_seed_gives_the_same_match', () => {
    const play = (): string => { const m = new Match('kael', 'taro'), a = new Ai('normal', seeded(1)), b = new Ai('normal', seeded(2)), [p, q] = m.fighters; for (let f = 0; f < 4000; f++) m.step(a.think(m, p, q), b.think(m, q, p)); return JSON.stringify([p.x, q.x, p.health, q.health, m.wins, m.round]); };
    expect(play()).toBe(play());
  });
  it('test_harder_ai_beats_easier_ai_most_of_the_time', () => {
    let hard = 0; for (let s = 0; s < 20; s++) { const m = new Match('kael', 'kael'), a = new Ai('hard', seeded(s * 7 + 1)), b = new Ai('easy', seeded(s * 7 + 2)), [p, q] = m.fighters; for (let f = 0; f < 30000 && m.phase !== 'matchEnd'; f++) m.step(a.think(m, p, q), b.think(m, q, p)); if (m.wins[0] > m.wins[1]) hard++; }
    expect(hard).toBeGreaterThanOrEqual(16);
  });
});
