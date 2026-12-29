// Joins touch, keyboard and gamepad into one Input per frame.
import { ICON } from './icons';
import { NO_INPUT, type Input } from '../game/types';
import { t, type Key } from './strings';

type Act = 'attack' | 'palm' | 'block' | 'dash';
const KEYS: Record<string, keyof Input | 'left' | 'right'> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', KeyJ: 'attack', KeyK: 'palm', KeyL: 'block', Space: 'dash' };

export class Controls {
  readonly el = document.createElement('div'); private readonly held = new Set<string>(); private readonly tapped = new Set<string>(); private stick = { x: 0, y: 0 }; private stickId = -1; private origin = { x: 0, y: 0 }; private radius = 60;
  private readonly base: HTMLElement; private readonly knob: HTMLElement; private readonly btn = {} as Record<Act, HTMLElement>; private readonly pointers = new Map<number, Act>(); private palmMode = '';

  /** rotated: true while the page is turned a quarter for a phone held upright. */
  constructor(private readonly rotated: () => boolean) {
    const e = this.el; e.className = 'controls'; e.innerHTML = `<div class="stick-zone"></div><div class="stick"><i class="a u">${ICON.up}</i><i class="a r">${ICON.up}</i><i class="a d">${ICON.up}</i><i class="a l">${ICON.up}</i><b></b></div><div class="pad">${(['attack', 'palm', 'block', 'dash'] as const).map(a => `<button class="act ${a}" data-a="${a}" tabindex="-1">${ICON[a]}</button>`).join('')}</div>`;
    this.base = e.querySelector('.stick')!; this.knob = e.querySelector('.stick b')!; for (const b of e.querySelectorAll<HTMLElement>('.act')) this.btn[b.dataset.a as Act] = b; this.label();
    const zone = e.querySelector<HTMLElement>('.stick-zone')!, pad = e.querySelector<HTMLElement>('.pad')!;
    zone.addEventListener('pointerdown', ev => { if (this.stickId >= 0) return; this.stickId = ev.pointerId; zone.setPointerCapture(ev.pointerId); const r = this.base.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; this.radius = r.width * .36; const far = Math.hypot(ev.clientX - cx, ev.clientY - cy) > r.width * .62; this.origin = far ? { x: ev.clientX, y: ev.clientY } : { x: cx, y: cy }; if (far) { const p = this.local(ev.clientX - cx, ev.clientY - cy); this.base.style.translate = `${p.x}px ${p.y}px`; } this.base.classList.add('on'); this.moveStick(ev); });
    zone.addEventListener('pointermove', ev => { if (ev.pointerId === this.stickId) this.moveStick(ev); }); const up = (ev: PointerEvent): void => { if (ev.pointerId !== this.stickId) return; this.stickId = -1; this.stick = { x: 0, y: 0 }; this.knob.style.translate = ''; this.base.style.translate = ''; this.base.classList.remove('on'); }; zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
    // a thumb may land between buttons or slide to the next one: the nearest button wins
    pad.addEventListener('pointerdown', ev => { pad.setPointerCapture(ev.pointerId); this.press(ev, true); ev.preventDefault(); }); pad.addEventListener('pointermove', ev => { if (this.pointers.has(ev.pointerId)) this.press(ev, false); }); const off = (ev: PointerEvent): void => { const a = this.pointers.get(ev.pointerId); if (!a) return; this.pointers.delete(ev.pointerId); this.release(a); }; pad.addEventListener('pointerup', off); pad.addEventListener('pointercancel', off); pad.addEventListener('lostpointercapture', off);
    addEventListener('keydown', ev => { if (!KEYS[ev.code]) return; if (!ev.repeat) this.set(ev.code, true); if (ev.code === 'Space' || ev.code.startsWith('Arrow')) { if (this.el.classList.contains('live')) ev.preventDefault(); } }); addEventListener('keyup', ev => this.set(ev.code, false)); addEventListener('blur', () => this.clear()); e.addEventListener('contextmenu', ev => ev.preventDefault());
  }
  label(): void { for (const a of Object.keys(this.btn) as Act[]) this.btn[a].setAttribute('aria-label', t(a as Key)); }
  /** Screen offset to page offset. */
  private local(dx: number, dy: number): { x: number; y: number } { return this.rotated() ? { x: dy, y: -dx } : { x: dx, y: dy }; }
  private moveStick(ev: PointerEvent): void { const p = this.local(ev.clientX - this.origin.x, ev.clientY - this.origin.y), L = Math.hypot(p.x, p.y), k = L > this.radius ? this.radius / L : 1; this.knob.style.translate = `${p.x * k}px ${p.y * k}px`; const n = Math.min(1, L / this.radius); this.stick = n < .24 ? { x: 0, y: 0 } : { x: p.x / L * n, y: p.y / L * n }; }
  private press(ev: PointerEvent, first: boolean): void {
    let best: Act | null = null, bd = 1e9; for (const a of Object.keys(this.btn) as Act[]) { const r = this.btn[a].getBoundingClientRect(), d = Math.hypot(ev.clientX - r.left - r.width / 2, ev.clientY - r.top - r.height / 2) / r.width; if (d < bd) { bd = d; best = a; } }
    const old = this.pointers.get(ev.pointerId); if (!best || bd > (first ? .95 : .62) || best === old) return; if (old) this.release(old); this.pointers.set(ev.pointerId, best); this.held.add('t:' + best); this.tapped.add(best); this.btn[best].classList.add('on');
  }
  private release(a: Act): void { if ([...this.pointers.values()].includes(a)) return; this.held.delete('t:' + a); this.btn[a].classList.remove('on'); }
  set(code: string, on: boolean): void { if (on) { this.held.add(code); const k = KEYS[code]; if (k) this.tapped.add(k as string); } else this.held.delete(code); }
  clear(): void { this.held.clear(); this.tapped.clear(); this.pointers.clear(); this.stick = { x: 0, y: 0 }; this.stickId = -1; this.knob.style.translate = this.base.style.translate = ''; for (const b of Object.values(this.btn)) b.classList.remove('on'); }

  /** The buttons as they are now; a tap shorter than a frame still counts. */
  read(): Input {
    const i: Input = { ...NO_INPUT }; for (const c of this.held) { const k = KEYS[c]; if (k === 'left') i.x -= 1; else if (k === 'right') i.x += 1; else if (k) (i as unknown as Record<string, boolean>)[k] = true; } for (const a of ['attack', 'palm', 'block', 'dash'] as const) if (this.held.has('t:' + a) || this.tapped.has(a)) i[a] = true; if (this.tapped.has('up')) i.up = true; this.tapped.clear();
    const s = this.stick; if (Math.abs(s.x) > .28) i.x = s.x; if (s.y < -.58 && -s.y > Math.abs(s.x) * .75) i.up = true; if (s.y > .50 && s.y > Math.abs(s.x) * .7) i.down = true;
    for (const g of navigator.getGamepads?.() ?? []) { if (!g) continue; const x = g.axes[0] ?? 0, y = g.axes[1] ?? 0, b = (n: number): boolean => !!g.buttons[n]?.pressed; if (Math.abs(x) > .3) i.x = x; if (b(14)) i.x = -1; if (b(15)) i.x = 1; if (y < -.6 || b(12)) i.up = true; if (y > .55 || b(13)) i.down = true; if (b(2)) i.attack = true; if (b(3)) i.palm = true; if (b(5) || b(1)) i.block = true; if (b(0)) i.dash = true; }
    i.x = Math.max(-1, Math.min(1, i.x)); return i;
  }
  /** The hand button shows what it would do now. */
  setPalm(mode: 'palm' | 'wave' | 'ultimate'): void { if (mode === this.palmMode) return; this.palmMode = mode; this.btn.palm.innerHTML = ICON[mode]; this.btn.palm.classList.toggle('ready', mode === 'ultimate'); this.btn.palm.classList.toggle('special', mode === 'wave'); }
  hint(a: Act | 'stick' | null): void { for (const b of Object.values(this.btn)) b.classList.remove('hint'); this.base.classList.toggle('hint', a === 'stick'); if (a && a !== 'stick') this.btn[a].classList.add('hint'); }
}
