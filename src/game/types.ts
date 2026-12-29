// Shared types of the fight simulation. Design: design/game-brief.md. No browser or three.js in src/game.
import rulesJson from '../../assets/data/combat_rules.json';
import movesJson from '../../assets/data/combat_moves.json';
import rosterJson from '../../assets/data/fighters_roster.json';
import aiJson from '../../assets/data/ai_levels.json';

export type FighterId = 'kael' | 'taro';
export type MoveId = 'light1' | 'light2' | 'light3' | 'heavy' | 'low' | 'air' | 'lunge' | 'palm' | 'wave' | 'ultimate';
export type Difficulty = 'easy' | 'normal' | 'hard';

/** One attack's frame data, as read from combat_moves.json. */
export interface Move {
  kind: string; startup: number; active: number; recovery: number; damage: number; hitstun: number; blockstun: number;
  push: number; reach: number; space: number; step: number; weight: string; cancel: string[];
  low?: boolean; air?: boolean; knockdown?: boolean; cost?: number; projectile_speed?: number;
}
export type Rules = typeof rulesJson;
export type Stats = (typeof rosterJson)['kael'];
export type AiLevel = (typeof aiJson)['easy'];

export const RULES: Rules = rulesJson;
export const MOVES = movesJson as unknown as Record<MoveId, Move>;
export const ROSTER = rosterJson as unknown as Record<FighterId, Stats>;
export const AI_LEVELS = aiJson as unknown as Record<Difficulty, AiLevel>;

/** What a player (or the AI) asks for in one frame. x is in world direction. */
export interface Input { x: number; up: boolean; down: boolean; attack: boolean; palm: boolean; block: boolean; dash: boolean }
export const NO_INPUT: Input = { x: 0, up: false, down: false, attack: false, palm: false, block: false, dash: false };

/** Fighter states. Transitions live in fighter.ts (see the table there). */
export type State = 'idle' | 'walk' | 'crouch' | 'jump' | 'dash' | 'backdash' | 'attack' | 'block' | 'blockstun' | 'hitstun' | 'crushed' | 'stagger' | 'knockdown' | 'getup' | 'land' | 'ko' | 'win' | 'intro';

/** Things that happened in a frame; the renderer, HUD and audio listen to these. */
export type GameEvent =
  | { type: 'swing'; who: 0 | 1; move: MoveId }
  | { type: 'hit'; who: 0 | 1; move: MoveId; damage: number; combo: number; x: number; y: number; counter: boolean }
  | { type: 'block' | 'parry' | 'crush'; who: 0 | 1; move: MoveId; x: number; y: number }
  | { type: 'wave' | 'waveEnd'; who: 0 | 1; x: number; y: number }
  | { type: 'jump' | 'land' | 'dash' | 'fall' | 'step'; who: 0 | 1; x: number }
  | { type: 'ultimate'; who: 0 | 1 }
  | { type: 'noEnergy'; who: 0 | 1 }
  | { type: 'round'; n: number }
  | { type: 'fight' }
  | { type: 'roundEnd'; winner: 0 | 1 | -1; reason: 'ko' | 'time'; perfect: boolean }
  | { type: 'matchEnd'; winner: 0 | 1 }
  | { type: 'tick'; seconds: number };
