// Entry point: page layout, loading screen, then the App.
import './ui/style.css';
import { App } from './app';
import { install, manual, params, seedFrom } from './hook';
import { loadSettings } from './ui/settings';
import { setLang, t } from './ui/strings';

const root = document.querySelector<HTMLElement>('#app')!, canvas = document.querySelector<HTMLCanvasElement>('#game')!, settings = loadSettings();
const wantLang = params.get('lang'); if (wantLang === 'tr' || wantLang === 'en') settings.lang = wantLang; const wantQ = params.get('q'); if (wantQ === 'low' || wantQ === 'medium' || wantQ === 'high') settings.quality = wantQ;
setLang(settings.lang); document.title = t('title');

/** The game is always wide. On a phone held upright the whole page is turned a quarter instead of asking for anything. */
let turned = false;
function layout(): void { const w = innerWidth, h = innerHeight; turned = h > w * 1.05 && matchMedia('(pointer: coarse)').matches; const W = turned ? h : w, H = turned ? w : h; root.classList.toggle('turned', turned); const s = document.documentElement.style; s.setProperty('--W', `${W}px`); s.setProperty('--H', `${H}px`); s.setProperty('--u', `${Math.min(H, W / 1.72) / 100}px`); }
layout();

const loader = document.createElement('div'); loader.className = 'loader'; loader.innerHTML = '<div class="moon" style="--f:0"></div><p></p><button class="btn main"></button>'; root.append(loader);
const say = loader.querySelector('p')!, moon = loader.querySelector<HTMLElement>('.moon')!, retry = loader.querySelector('button')!; say.textContent = t('loading'); retry.textContent = t('retry'); retry.onclick = () => location.reload();
const fail = (k: 'load_failed' | 'no_webgl', e: unknown): void => { console.error(e); loader.classList.add('failed'); say.textContent = t(k); };

let app: App | null = null; try { app = new App(root, canvas, settings, () => turned, seedFrom(Date.now() & 0xffffff)); } catch (e) { fail('no_webgl', e); }
if (app) {
  const a = app; const relayout = (): void => { layout(); a.view.resize(); }; addEventListener('resize', relayout); addEventListener('orientationchange', () => setTimeout(relayout, 250));
  a.view.load(f => moon.style.setProperty('--f', String(f))).then(() => { a.ready(); loader.classList.add('gone'); setTimeout(() => loader.remove(), 700); install(a.hook()); if (!manual) a.run(); }).catch((e: unknown) => fail('load_failed', e));
}
