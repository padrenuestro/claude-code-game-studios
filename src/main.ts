import { Match } from './game/match';
import { NO_INPUT } from './game/types';
import { View } from './render/view';
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
canvas.style.cssText = 'width:100vw;height:100vh';
const v = new View(canvas, (new URLSearchParams(location.search).get('q') as 'high') ?? 'high');
void v.load(() => undefined).then(() => {
  const m = new Match('kael', 'taro', true); v.setMatch(m); v.cut();
  Object.assign(window, { m, v, NO: NO_INPUT, go(n: number, a = {}, b = {}) { for (let i = 0; i < n; i++) { v.tick(m, m.step({ ...NO_INPUT, ...a }, { ...NO_INPUT, ...b })); (v as unknown as { advance(m: Match, dt: number): void }).advance?.(m, 1 / 60); } v.render(m, 1 / 60, 0); }, ready: true });
}).catch(e => { console.error(e); (window as unknown as Record<string, unknown>).fail = String(e?.stack ?? e); });
