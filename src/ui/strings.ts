// Player-facing text. Every string lives in assets/data/ui_strings.json, Turkish first.
import json from '../../assets/data/ui_strings.json';
export type Lang = 'tr' | 'en'; export type Key = keyof typeof json.tr;
let lang: Lang = 'tr';
export function setLang(l: Lang): void { lang = l; document.documentElement.lang = l; }
export function getLang(): Lang { return lang; }
/** The text for a key, with {name} parts filled in. */
export function t(k: Key, v: Record<string, string | number> = {}): string { return json[lang][k].replace(/\{(\w+)\}/g, (_, n: string) => String(v[n] ?? '')); }
