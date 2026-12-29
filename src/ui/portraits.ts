// Portraits are photographs of the game's own models (tools/art/portraits.mjs).
import kael from '../../assets/textures/ui_portrait_kael.webp?url'; import taro from '../../assets/textures/ui_portrait_taro.webp?url';
import type { FighterId } from '../game/types';
export const PORTRAIT: Record<FighterId, string> = { kael, taro };
