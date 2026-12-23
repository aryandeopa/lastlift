import { DIFFICULTY, GUESTS, IDLE_TURNS, LIVES, rideConfig, TIMING, WALK, type Light, type RideConfig } from '../config';
import type { Mood } from './rules';

export const MOODS: readonly Mood[] = ['happy', 'sad', 'angry', 'sleepy', 'scared'];

/** Everything a tester can change about a shift. `null` leaves a number to the ride, as in the ordinary game. */
export interface Setup {
  // On the Difficulty screen
  walkPercent: number;
  moreMoods: boolean;
  run: boolean;
  fastSwitch: boolean;
  // Only in dev mode
  startRide: number;
  floors: number | null;
  seed: number;
  walkTime: number | null;
  fastestWalk: number;
  lessPerStreak: number;
  moreAfterMistake: number;
  lights: 'mixed' | Light;
  switchChance: number | null;
  longestSpell: number | null;
  lightFade: number;
  moods: Mood[] | null;
  clashOnly: boolean;
  maxSameAnswer: number;
  rideTime: number | null;
  gateOpen: number;
  lives: number;
  endless: boolean;
  regain: number;
  carryOn: boolean;
  shortMistakes: boolean;
  idleCheck: boolean;
  tips: 'first' | 'always' | 'never';
  showScore: boolean;
  readout: boolean;
}

/** The ordinary game. */
export const NORMAL: Readonly<Setup> = {
  walkPercent: 100, moreMoods: false, run: false, fastSwitch: false,
  startRide: 1, floors: null, seed: 0,
  walkTime: null, fastestWalk: WALK.minimum, lessPerStreak: WALK.lessPerStreak, moreAfterMistake: WALK.moreAfterMistake,
  lights: 'mixed', switchChance: null, longestSpell: null, lightFade: TIMING.lightFade,
  moods: null, clashOnly: false, maxSameAnswer: GUESTS.maxSameAnswer,
  rideTime: null, gateOpen: TIMING.doorsOpen,
  lives: LIVES.start, endless: false, regain: LIVES.streakToRegain, carryOn: false, shortMistakes: false, idleCheck: IDLE_TURNS > 0,
  tips: 'first', showScore: true, readout: false,
};

type Of<T> = { [K in keyof Setup]: Setup[K] extends T ? K : never }[keyof Setup];
interface Slider { kind: 'slider'; key: Of<number | null>; label: string; min: number; max: number; step: number; unit?: string; note?: string }
interface Toggle { kind: 'toggle'; key: Of<boolean>; label: string; note?: string }
interface Choice { kind: 'choice'; key: 'lights' | 'tips'; label: string; options: readonly (readonly [string, string])[]; note?: string }
interface Moods { kind: 'moods'; key: 'moods'; label: string; note?: string }
export type Control = Slider | Toggle | Choice | Moods;

/** The Difficulty screen's own switches. */
export const TOGGLES: Toggle[] = [
  { kind: 'toggle', key: 'moreMoods', label: 'More than two emotions', note: 'All five from the first ride' },
  { kind: 'toggle', key: 'run', label: 'Guests run to the gate', note: 'Half the time to answer' },
  { kind: 'toggle', key: 'fastSwitch', label: 'Faster day and night', note: 'The light changes on most floors' },
];

/** The dev mode screen. The limits also check whatever was saved. */
export const DEV: { title: string; controls: Control[] }[] = [
  { title: 'Guests and speed', controls: [
    { kind: 'slider', key: 'walkPercent', label: 'Walk time, compared with normal', min: 40, max: 250, step: 5, unit: '%', note: 'Higher is slower' },
    { kind: 'slider', key: 'walkTime', label: 'Fixed walk time', min: 700, max: 6000, step: 50, unit: ' ms', note: 'Replaces the ride’s own time, running and the percentage' },
    { kind: 'slider', key: 'fastestWalk', label: 'Shortest walk time allowed', min: 700, max: 3000, step: 50, unit: ' ms' },
    { kind: 'slider', key: 'lessPerStreak', label: `Faster after every ${WALK.streakToSpeedUp} right in a row`, min: 0, max: 300, step: 10, unit: ' ms' },
    { kind: 'slider', key: 'moreAfterMistake', label: 'Slower after a mistake', min: 0, max: 500, step: 10, unit: ' ms' },
    { kind: 'moods', key: 'moods', label: 'Emotions', note: 'At least two' },
    { kind: 'toggle', key: 'clashOnly', label: 'Only guests the two rules disagree on', note: 'Day and night always need different answers' },
    { kind: 'slider', key: 'maxSameAnswer', label: 'Most of the same answer in a row', min: 2, max: 10, step: 1 },
  ] },
  { title: 'Day and night', controls: [
    { kind: 'choice', key: 'lights', label: 'Light', options: [['mixed', 'Both'], ['day', 'Day only'], ['night', 'Night only']] },
    { kind: 'slider', key: 'switchChance', label: 'Chance the light changes each floor', min: 0, max: 100, step: 5, unit: '%' },
    { kind: 'slider', key: 'longestSpell', label: 'Most floors before it must change', min: 1, max: 20, step: 1, note: 'Counted after the floor where it last changed' },
    { kind: 'slider', key: 'lightFade', label: 'How long the change takes', min: 200, max: 1500, step: 50, unit: ' ms' },
  ] },
  { title: 'Lift', controls: [
    { kind: 'slider', key: 'startRide', label: 'Start at ride', min: 1, max: 12, step: 1 },
    { kind: 'slider', key: 'floors', label: 'Floors in a ride', min: 4, max: 40, step: 1 },
    { kind: 'slider', key: 'rideTime', label: 'Time between floors', min: 700, max: 4000, step: 50, unit: ' ms', note: 'The light changes halfway' },
    { kind: 'slider', key: 'gateOpen', label: 'Time the gate takes to open', min: 200, max: 600, step: 20, unit: ' ms', note: 'Changes how soon the face shows, so also the reaction times' },
    { kind: 'slider', key: 'seed', label: 'Repeat the same guests', min: 0, max: 50, step: 1, note: '0 is random. Any other number always deals the same guests' },
  ] },
  { title: 'Lives and mistakes', controls: [
    { kind: 'slider', key: 'lives', label: 'Lives', min: 1, max: 5, step: 1 },
    { kind: 'toggle', key: 'endless', label: 'Never lose a life' },
    { kind: 'slider', key: 'regain', label: 'Right in a row to win a life back', min: 3, max: 30, step: 1 },
    { kind: 'toggle', key: 'carryOn', label: 'Carry on after a mistake', note: 'Goes to the next floor and does not restart the ride' },
    { kind: 'toggle', key: 'shortMistakes', label: 'Short mistake scenes' },
    { kind: 'toggle', key: 'idleCheck', label: `Ask “Still there?” after ${IDLE_TURNS} missed turns` },
  ] },
  { title: 'On screen', controls: [
    { kind: 'choice', key: 'tips', label: 'Rule reminders', options: [['first', 'New players'], ['always', 'Always'], ['never', 'Never']] },
    { kind: 'toggle', key: 'showScore', label: 'Show score and streak' },
    { kind: 'toggle', key: 'readout', label: 'Show live test numbers', note: 'Ride, floor, light, walk time and last reaction time' },
  ] },
];

export type Level = 'easy' | 'normal' | 'hard';
/** A level is a whole setup, so choosing one also clears any dev changes. */
export const atLevel = (level: Level): Setup => ({ ...NORMAL, ...DIFFICULTY.levels[level] });
/** Without what only dev mode can change. */
export const withoutDev = (s: Setup): Setup => {
  const { moreMoods, run, fastSwitch } = s, easy = s.walkPercent === DIFFICULTY.levels.easy.walkPercent;
  return { ...NORMAL, walkPercent: easy ? s.walkPercent : NORMAL.walkPercent, moreMoods, run, fastSwitch };
};

/** What differs from the ordinary game, such as "run=true;lives=5". Saved with every turn. Empty when nothing does. */
export function describe(s: Setup): string {
  return (Object.keys(NORMAL) as (keyof Setup)[])
    .filter((k) => String(s[k]) !== String(NORMAL[k]))
    .map((k) => `${k}=${Array.isArray(s[k]) ? (s[k] as Mood[]).join('+') : s[k]}`).join(';');
}

export function levelOf(s: Setup): Level | 'custom' {
  const now = describe(s);
  return (['easy', 'normal', 'hard'] as const).find((l) => describe(atLevel(l)) === now) ?? 'custom';
}

/** Anything saved that no longer makes sense falls back to normal. */
export function checked(saved: unknown): Setup {
  const from = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>, out: Setup = { ...NORMAL };
  const set = (key: keyof Setup, value: unknown) => { (out as unknown as Record<string, unknown>)[key] = value; };
  for (const c of [...TOGGLES, ...DEV.flatMap((g) => g.controls)]) {
    const v = from[c.key];
    if (c.kind === 'toggle' && typeof v === 'boolean') set(c.key, v);
    if (c.kind === 'slider' && typeof v === 'number' && Number.isFinite(v)) set(c.key, Math.max(c.min, Math.min(c.max, v)));
    if (c.kind === 'choice' && c.options.some(([o]) => o === v)) set(c.key, v);
    if (c.kind === 'moods' && Array.isArray(v)) {
      const known = MOODS.filter((m) => v.includes(m));
      if (known.length > 1) set(c.key, known);
    }
  }
  return out;
}

export interface Plan extends RideConfig { lights: Setup['lights']; longestSpell: number; maxSameAnswer: number; clashOnly: boolean }

/** One ride's numbers, once the setup has had its say. */
export function planFor(ride: number, s: Setup): Plan {
  const own = rideConfig(ride), { run, fastSwitch } = DIFFICULTY;
  // The first rides promise a certain number of changes, which only holds if nothing about the light was touched.
  const asUsual = s.floors === null && s.switchChance === null && s.longestSpell === null && !s.fastSwitch;
  return {
    floors: s.floors === null ? own.floors : [s.floors, s.floors],
    switchChance: s.switchChance !== null ? s.switchChance / 100 : s.fastSwitch ? fastSwitch.chance : own.switchChance,
    switches: asUsual ? own.switches : undefined,
    walkTime: Math.max(s.fastestWalk, s.walkTime ?? Math.round(own.walkTime * (s.walkPercent / 100) * (s.run ? run : 1))),
    moods: s.moods ?? (s.moreMoods ? MOODS : own.moods),
    lights: s.lights,
    longestSpell: s.longestSpell ?? (s.fastSwitch ? fastSwitch.longestSpell : GUESTS.maxTurnsWithoutSwitch),
    maxSameAnswer: s.maxSameAnswer, clashOnly: s.clashOnly,
  };
}
