// Title, fighter choice, move list, settings, pause and result screens.
import { ROSTER, type Difficulty, type FighterId } from '../game/types';
import { PORTRAIT } from './portraits';
import type { Settings } from './settings';
import { t, type Key } from './strings';

export type Screen = 'title' | 'select' | 'moves' | 'settings' | 'pause' | 'result' | null;
export interface Result { won: boolean; hero: FighterId; hits: number; combo: number; parries: number; damage: number }
export interface MenuActions { start(hero: FighterId, d: Difficulty): void; train(): void; resume(): void; restart(): void; quit(): void; changed(s: Settings, k: keyof Settings): void; click(): void }
const MOVES: string[] = ['string', 'heavy', 'low', 'lunge', 'air', 'palm', 'block', 'parry', 'backdash', 'wave', 'ultimate'];

export class Menus {
  readonly el = document.createElement('div'); screen: Screen = null; private stack: Screen[] = []; private hero: FighterId = 'kael'; private level: Difficulty = 'normal'; private outcome: Result | null = null; private fresh = false;
  constructor(private readonly s: Settings, private readonly act: MenuActions) {
    this.el.className = 'menus';
    this.el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (b) { this.act.click(); this.go(b.dataset.do!, b.dataset.v ?? ''); } });
    this.el.addEventListener('input', e => { const r = e.target as HTMLInputElement; if (r.dataset.range) { const k = r.dataset.range as 'sound' | 'music'; this.s[k] = +r.value / 100; r.style.setProperty('--v', r.value + '%'); this.act.changed(this.s, k); } });
  }
  show(s: Screen, result?: Result): void { if (result) this.outcome = result; this.stack = []; this.fresh = true; this.open(s); }
  private open(s: Screen): void { this.screen = s; this.draw(); }
  private push(s: Screen): void { this.stack.push(this.screen); this.fresh = true; this.open(s); }
  /** Goes one screen back. False when there is nowhere to go. */
  back(): boolean { if (!this.stack.length) return false; this.fresh = true; this.open(this.stack.pop()!); return true; }

  private go(d: string, v: string): void {
    const A = this.act, S = this.s;
    switch (d) {
      case 'select': this.push('select'); break; case 'moves': this.push('moves'); break; case 'settings': this.push('settings'); break; case 'back': if (!this.back()) A.quit(); break;
      case 'hero': this.hero = v as FighterId; this.draw(); break; case 'level': this.level = v as Difficulty; this.draw(); break; case 'start': A.start(this.hero, this.level); break; case 'train': A.train(); break;
      case 'resume': A.resume(); break; case 'restart': A.restart(); break; case 'quit': A.quit(); break;
      case 'toggle': { const k = v as 'vibration' | 'shake'; S[k] = !S[k]; A.changed(S, k); this.draw(); break; }
      case 'quality': S.quality = v as Settings['quality']; A.changed(S, 'quality'); this.draw(); break; case 'lang': S.lang = v as Settings['lang']; A.changed(S, 'lang'); this.draw(); break; default: break;
    }
  }
  private draw(): void {
    const s = this.screen; const old = this.el.querySelector('.panel')?.scrollTop ?? 0; this.el.className = `menus ${s ?? 'none'}${this.fresh ? ' fresh' : ''}`; this.fresh = false; this.el.innerHTML = s ? this[s]() : ''; const p = this.el.querySelector('.panel'); if (p) p.scrollTop = old;
  }
  private btn(d: string, k: Key, cls = '', v = ''): string { return `<button class="btn ${cls}" data-do="${d}" data-v="${v}">${t(k)}</button>`; }
  private pick(d: string, cur: string, items: [string, string][], label: Key): string { return `<div class="seg-pick" role="group" aria-label="${t(label)}">${items.map(([v, n]) => `<button data-do="${d}" data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join('')}</div>`; }

  private title(): string { return `<div class="hero-title"><h1>${t('title')}</h1><p>${t('tagline')}</p></div><nav>${this.btn('select', 'play', 'main')}${this.btn('train', 'training')}${this.btn('moves', 'moves')}${this.btn('settings', 'settings')}</nav>`; }
  private select(): string {
    const lvl = (['easy', 'normal', 'hard'] as const).map(k => [k, t(k)] as [string, string]); const stat = (k: Key, v: number): string => `<dt>${t(k)}</dt><dd><i style="--n:${v}"></i></dd>`;
    const card = (id: FighterId, a: number, b: number, c: number): string => `<button class="card" data-do="hero" data-v="${id}" aria-pressed="${this.hero === id}" style="--c:${ROSTER[id].color}"><img src="${PORTRAIT[id]}" alt=""><div><h3>${t(id)}</h3><p class="role">${t(`${id}_role`)}</p><p class="line">${t(`${id}_line`)}</p><dl>${stat('speed', a)}${stat('power', b)}${stat('endurance', c)}</dl></div></button>`;
    return `<header>${this.btn('back', 'back', 'ghost')}<h2>${t('choose')}</h2></header><div class="cards">${card('kael', 5, 3, 3)}${card('taro', 3, 4, 5)}</div><footer><span>${t('difficulty')}</span>${this.pick('level', this.level, lvl, 'difficulty')}${this.btn('start', 'start', 'main')}</footer>`;
  }
  private moves(): string { return `<header>${this.btn('back', 'back', 'ghost')}<h2>${t('moves')}</h2></header><div class="panel"><ul class="moves">${MOVES.map(m => `<li><b>${t(`move_${m}` as Key)}</b><span>${t(`move_${m}_how` as Key)}</span></li>`).join('')}</ul>${matchMedia('(pointer: fine)').matches ? `<p class="keys">${t('keys')}</p>` : ''}</div>`; }
  private settings(): string {
    const S = this.s, range = (k: 'sound' | 'music'): string => `<label><span>${t(k)}</span><input type="range" min="0" max="100" value="${Math.round(S[k] * 100)}" data-range="${k}" style="--v:${Math.round(S[k] * 100)}%"></label>`, sw = (k: 'vibration' | 'shake'): string => `<div class="row"><span>${t(k)}</span><button class="switch" role="switch" aria-checked="${S[k]}" aria-label="${t(k)}" data-do="toggle" data-v="${k}"><i></i></button></div>`;
    return `<header>${this.btn('back', 'back', 'ghost')}<h2>${t('settings')}</h2></header><div class="panel set">${range('sound')}${range('music')}${sw('vibration')}${sw('shake')}<div class="row"><span>${t('language')}</span>${this.pick('lang', S.lang, [['tr', 'Türkçe'], ['en', 'English']], 'language')}</div><div class="row"><span>${t('quality')}</span>${this.pick('quality', S.quality, [['low', t('low')], ['medium', t('medium')], ['high', t('high')]], 'quality')}</div><p class="keys">${t('quality_note')}</p></div>`;
  }
  private pause(): string { return `<div class="sheet"><h2>${t('pause')}</h2>${this.btn('resume', 'resume', 'main')}${this.btn('restart', 'restart')}${this.btn('moves', 'moves')}${this.btn('settings', 'settings')}${this.btn('quit', 'quit')}</div>`; }
  private result(): string { const r = this.outcome!; const st = (k: Key, v: number): string => `<div><dd>${v}</dd><dt>${t(k)}</dt></div>`; return `<div class="sheet end ${r.won ? 'won' : 'lost'}"><h2>${t(r.won ? 'victory' : 'defeat')}</h2><p>${t(r.won ? `victory_${r.hero}` : 'defeat_line')}</p><dl>${st('stat_hits', r.hits)}${st('stat_combo', r.combo)}${st('stat_parry', r.parries)}${st('stat_damage', r.damage)}</dl>${this.btn('restart', 'rematch', 'main')}${this.btn('select', 'change_fighter')}${this.btn('quit', 'quit')}</div>`; }
}
