// The fight display: portraits, health, rounds, clock, energy, and the big calls in the middle.
import { ROSTER, RULES, type FighterId } from '../game/types';
import type { Match } from '../game/match';
import { ICON } from './icons';
import { PORTRAIT } from './portraits';
import { t } from './strings';

export class Hud {
  readonly el = document.createElement('div'); onPause = (): void => undefined; private readonly fill: HTMLElement[]; private readonly lag: HTMLElement[]; private readonly pips: HTMLElement[]; private readonly energy: HTMLElement[]; private readonly timer: HTMLElement; private readonly call: HTMLElement; private readonly combo: HTMLElement[]; private readonly note: HTMLElement[]; private readonly lagV = [1, 1]; private readonly lagWait = [0, 0]; private cache: string[] = []; private callT = 0; private readonly comboT = [0, 0]; private readonly noteT = [0, 0]; private readonly side: HTMLElement[];

  constructor() {
    const side = (s: string): string => `<div class="side ${s}"><div class="portrait"><i></i><img alt=""></div><div class="info"><div class="name"></div><div class="pips"><i></i><i></i></div></div><div class="bar"><div class="track"><div class="lag"></div><div class="fill"></div></div></div></div>`;
    const en = (s: string): string => `<div class="energy ${s}"><div class="seg">${'<i><b></b></i>'.repeat(4)}</div></div>`, fb = (s: string): string => `<div class="feedback ${s}"><div class="combo"></div><div class="note"></div></div>`;
    this.el.className = 'hud'; this.el.innerHTML = `${side('left')}<div class="clock"><div class="hex"><span></span></div><button class="pause-btn"><i>${ICON.pause}</i></button></div>${side('right')}<div class="meters">${en('left')}<div class="gem"></div>${en('right')}</div>${fb('left')}${fb('right')}<div class="call" role="status"></div>`;
    const q = (s: string): HTMLElement[] => [...this.el.querySelectorAll<HTMLElement>(s)]; this.side = q('.side'); this.fill = q('.fill'); this.lag = q('.lag'); this.pips = q('.pips i'); this.energy = q('.seg b'); this.timer = q('.hex span')[0]!; this.call = q('.call')[0]!; this.combo = q('.combo'); this.note = q('.note'); q('.pause-btn')[0]!.addEventListener('click', () => this.onPause());
  }
  setup(ids: [FighterId, FighterId], training: boolean): void {
    ids.forEach((id, i) => { const s = this.side[i]!; s.style.setProperty('--c', ROSTER[id].color); s.style.setProperty('--d', ROSTER[id].color_deep); s.dataset.id = id; s.querySelector('.name')!.textContent = t(id); s.querySelector('img')!.src = PORTRAIT[id]; for (const m of this.el.querySelectorAll<HTMLElement>(`.energy.${i ? 'right' : 'left'}, .feedback.${i ? 'right' : 'left'}`)) { m.style.setProperty('--c', ROSTER[id].color); m.style.setProperty('--d', ROSTER[id].color_deep); } });
    this.el.classList.toggle('training', training); this.lagV[0] = this.lagV[1] = 1; this.cache = []; this.el.querySelector('.pause-btn')!.setAttribute('aria-label', t('pause')); this.combo.forEach(c => c.classList.remove('show')); this.note.forEach(c => c.classList.remove('show')); this.call.className = 'call';
  }
  relabel(ids: [FighterId, FighterId]): void { ids.forEach((id, i) => { this.side[i]!.querySelector('.name')!.textContent = t(id); }); }
  private put(i: number, v: string, f: (v: string) => void): void { if (this.cache[i] !== v) { this.cache[i] = v; f(v); } }

  update(m: Match, dt: number): void {
    m.fighters.forEach((f, i) => {
      const h = f.health / f.stats.health; this.put(i, h.toFixed(4), v => { this.fill[i]!.style.scale = `${v} 1`; this.lagWait[i] = .45; this.side[i]!.classList.toggle('low', h < .25); }); this.lagWait[i]! -= dt; if (h > this.lagV[i]!) this.lagV[i] = h; else if (this.lagWait[i]! <= 0) this.lagV[i] = Math.max(h, this.lagV[i]! - dt * .55); this.put(2 + i, this.lagV[i]!.toFixed(3), v => { this.lag[i]!.style.scale = `${v} 1`; });
      for (let k = 0; k < 4; k++) { const e = Math.max(0, Math.min(1, (f.energy - k * RULES.energy_segment) / RULES.energy_segment)); this.put(10 + i * 4 + k, e.toFixed(2), v => { const b = this.energy[i * 4 + k]!; b.style.scale = `${v} 1`; b.parentElement!.classList.toggle('full', e >= 1); }); } this.put(30 + i, String(f.energy >= RULES.energy_max), v => this.el.querySelectorAll('.energy')[i]!.classList.toggle('max', v === 'true'));
      for (let k = 0; k < 2; k++) this.put(20 + i * 2 + k, String(m.wins[i]! > k), v => this.pips[i * 2 + k]!.classList.toggle('won', v === 'true'));
      if (this.comboT[i]! > 0 && (this.comboT[i]! -= dt) <= 0) this.combo[i]!.classList.remove('show'); if (this.noteT[i]! > 0 && (this.noteT[i]! -= dt) <= 0) this.note[i]!.classList.remove('show');
    });
    this.put(8, m.training ? '∞' : String(m.seconds), v => { this.timer.textContent = v; this.timer.classList.toggle('hurry', !m.training && m.seconds <= 10); }); if (this.callT > 0 && (this.callT -= dt) <= 0) this.call.classList.remove('show');
  }
  private pop(e: HTMLElement): void { e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
  /** A large word in the middle of the screen. */
  shout(text: string, secs: number, kind = '', sub = ''): void { this.call.className = `call ${kind}`; this.call.innerHTML = `<span></span>${sub ? '<small></small>' : ''}`; this.call.querySelector('span')!.textContent = text; if (sub) this.call.querySelector('small')!.textContent = sub; this.pop(this.call); this.callT = secs; }
  showCombo(side: 0 | 1, n: number): void { if (n < 2) return; const e = this.combo[side]!; e.innerHTML = `<b>${n}</b> <span></span>`; e.querySelector('span')!.textContent = t('combo'); this.pop(e); this.comboT[side] = 1.3; }
  say(side: 0 | 1, text: string): void { const e = this.note[side]!; e.textContent = text; this.pop(e); this.noteT[side] = 1.1; }
  bump(side: 0 | 1): void { const p = this.side[side]!; p.classList.remove('hurt'); void p.offsetWidth; p.classList.add('hurt'); }
}
