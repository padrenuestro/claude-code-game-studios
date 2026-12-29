// Practice: one short task at a time, with an opponent that sets each one up.
import { NO_INPUT, RULES, type GameEvent, type Input } from '../game/types';
import type { Match } from '../game/match';
import { t, type Key } from './strings';

type Hint = 'stick' | 'attack' | 'palm' | 'block' | 'dash';
interface Lesson { key: Key; hint: Hint; /** the opponent's part */ foe: 'stand' | 'strike' | 'guard'; done: (e: GameEvent[], m: Match) => boolean; energy?: number }
const landed = (move: string) => (e: GameEvent[]): boolean => e.some(x => x.type === 'swing' && x.who === 0 && x.move === move);

export class Lessons {
  readonly el = document.createElement('div'); hint: Hint | null = null; private i = -1; private wait = 0; private walked = 0; private t = 0; private tap = 0; private readonly list: Lesson[];
  constructor() {
    this.list = [
      { key: 'train_move', hint: 'stick', foe: 'stand', done: () => this.walked > 1.6 }, { key: 'train_string', hint: 'attack', foe: 'stand', done: landed('light3') }, { key: 'train_heavy', hint: 'attack', foe: 'stand', done: (_, m) => m.fighters[0].move === 'heavy' }, { key: 'train_low', hint: 'attack', foe: 'stand', done: landed('low') }, { key: 'train_dash', hint: 'dash', foe: 'stand', done: e => e.some(x => x.type === 'dash' && x.who === 0) },
      { key: 'train_block', hint: 'block', foe: 'strike', done: e => e.some(x => (x.type === 'block' || x.type === 'parry') && x.who === 0) }, { key: 'train_parry', hint: 'block', foe: 'strike', done: e => e.some(x => x.type === 'parry' && x.who === 0) }, { key: 'train_palm', hint: 'palm', foe: 'guard', done: e => e.some(x => x.type === 'crush' && x.who === 1) },
      { key: 'train_wave', hint: 'palm', foe: 'stand', done: landed('wave'), energy: RULES.energy_segment * 2 }, { key: 'train_ultimate', hint: 'palm', foe: 'stand', done: landed('ultimate'), energy: RULES.energy_max },
    ];
    this.el.className = 'lesson'; this.el.addEventListener('click', e => { if ((e.target as HTMLElement).closest('button')) this.next(); });
  }
  start(): void { this.i = -1; this.next(); }
  stop(): void { this.el.classList.remove('show'); this.hint = null; this.i = -1; }
  private next(): void { this.i++; this.wait = 0; this.walked = 0; this.t = 0; const l = this.list[this.i]; this.hint = l?.hint ?? null; this.el.className = `lesson show${l ? '' : ' done'}`; this.el.innerHTML = `<span></span>${l ? '<button></button>' : ''}`; this.el.querySelector('span')!.textContent = l ? `${this.i + 1}/${this.list.length}  ${t(l.key)}` : t('train_done'); const b = this.el.querySelector('button'); if (b) b.textContent = t('train_skip'); }

  /** Watches the frame for the current task. */
  step(m: Match, input: Input, ev: GameEvent[]): void {
    const l = this.list[this.i]; if (m.phase !== 'fight') return; if (!l) { if (++this.t > 300) this.el.classList.remove('show'); return; } this.walked += m.fighters[0].state === 'walk' ? Math.abs(m.fighters[0].vx) : 0; if (l.energy !== undefined && m.fighters[0].state !== 'attack') m.fighters[0].energy = Math.max(m.fighters[0].energy, l.energy); if (l.energy === RULES.energy_segment * 2) m.fighters[0].energy = Math.min(m.fighters[0].energy, l.energy + 1); void input;
    if (this.wait === 0 && l.done(ev, m)) { this.wait = 70; this.el.classList.add('done'); this.hint = null; } else if (this.wait > 0 && --this.wait === 0) this.next();
  }
  /** The practice partner's buttons. */
  foe(m: Match): Input {
    const l = this.list[this.i], [p, q] = m.fighters, d = Math.abs(p.x - q.x), to = Math.sign(p.x - q.x); this.tap++; if (!l || m.phase !== 'fight') return NO_INPUT; const i: Input = { ...NO_INPUT };
    if (l.foe === 'guard') i.block = true; else if (l.foe === 'strike') { if (d > 1.45) i.x = to; else i.attack = this.tap % 100 < 2 && q.free; } return i;
  }
}
