// Player settings, kept in localStorage when the page may use it.
import type { Quality } from '../render/view';
import type { Lang } from './strings';
export interface Settings { sound: number; music: number; vibration: boolean; shake: boolean; quality: Quality; lang: Lang; trained: boolean }
const KEY = 'ay-ofkesi.settings';

/** A cautious first guess; the running game lowers its resolution further when frames come late. */
function guessQuality(): Quality { const n = navigator as Navigator & { deviceMemory?: number }, cores = n.hardwareConcurrency ?? 4, touch = matchMedia('(pointer: coarse)').matches; if (cores <= 4 && (n.deviceMemory ?? 4) <= 3) return 'low'; return touch ? 'medium' : 'high'; }
export function loadSettings(): Settings {
  const d: Settings = { sound: .8, music: .55, vibration: true, shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, quality: guessQuality(), lang: (navigator.language || 'tr').startsWith('en') ? 'en' : 'tr', trained: false };
  try { return { ...d, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }; } catch { return d; }
}
export function saveSettings(s: Settings): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: settings last for this visit */ } }
