import { DIFFICULTY, GUESTS, IDLE_TURNS, LIVES, rideConfig, TIMING, WALK, type Light, type RideConfig } from '../config';
import type { Mood } from './rules';

export const MOODS: readonly Mood[] = ['happy', 'sad', 'angry', 'sleepy', 'scared'];

/** Everything a tester can change about a shift. `null` leaves a number to the ride, as in the ordinary game. */
export interface Setup {
  // Set by the difficulty levels
  walkPercent: number;
  moreMoods: boolean;
  run: boolean;
  fastSwitch: boolean;
  // Everything else
  infinite: boolean;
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
  infinite: false, startRide: 1, floors: null, seed: 0,
  walkTime: null, fastestWalk: WALK.minimum, lessPerStreak: WALK.lessPerStreak, moreAfterMistake: WALK.moreAfterMistake,
  lights: 'mixed', switchChance: null, longestSpell: null, lightFade: TIMING.lightFade,
  moods: null, clashOnly: false, maxSameAnswer: GUESTS.maxSameAnswer,
  rideTime: null, gateOpen: TIMING.doorsOpen,
  lives: LIVES.start, endless: false, regain: LIVES.streakToRegain, carryOn: false, shortMistakes: false, idleCheck: IDLE_TURNS > 0,
  tips: 'first', showScore: true, readout: false,
};

type Of<T> = { [K in keyof Setup]: Setup[K] extends T ? K : never }[keyof Setup];
interface Slider { kind: 'slider'; key: Of<number | null>; label: string; min: number; max: number; step: number; unit?: string; note: string }
interface Toggle { kind: 'toggle'; key: Of<boolean>; label: string; note: string }
interface Choice { kind: 'choice'; key: 'lights' | 'tips'; label: string; options: readonly (readonly [string, string])[]; note: string }
interface Moods { kind: 'moods'; key: 'moods'; label: string; note: string }
export type Control = Slider | Toggle | Choice | Moods;

/** The dev mode screen: a short name for each control, and what it does in plain words. The limits also check whatever was saved. */
export const DEV: { title: string; about: string; controls: Control[] }[] = [
  { title: 'Emotions', about: 'Which moods guests can have', controls: [
    { kind: 'toggle', key: 'moreMoods', label: 'All emotions', note: 'Shows all five from the first ride. Off: starts with two and adds more in later rides.' },
    { kind: 'moods', key: 'moods', label: 'Pick emotions', note: 'Uses only the ones you pick, in every ride. Needs at least two. Replaces “All emotions”.' },
  ] },
  { title: 'Guest speed', about: 'How long players have to answer', controls: [
    { kind: 'toggle', key: 'run', label: 'Running', note: 'Guests run to the gate, so there is half the time to answer.' },
    { kind: 'slider', key: 'walkPercent', label: 'Walk time', min: 40, max: 250, step: 5, unit: '%', note: 'Makes every walk longer or shorter. 200% gives twice as long to answer.' },
    { kind: 'slider', key: 'walkTime', label: 'Exact walk time', min: 700, max: 6000, step: 50, unit: ' ms', note: 'Every ride starts with this walk time. Replaces “Running” and “Walk time”.' },
    { kind: 'slider', key: 'fastestWalk', label: 'Shortest walk', min: 700, max: 3000, step: 50, unit: ' ms', note: 'Guests never reach the gate sooner than this.' },
    { kind: 'slider', key: 'lessPerStreak', label: 'Speed up', min: 0, max: 300, step: 10, unit: ' ms', note: `Time taken off the walk after every ${WALK.streakToSpeedUp} right answers in a row.` },
    { kind: 'slider', key: 'moreAfterMistake', label: 'Slow down', min: 0, max: 500, step: 10, unit: ' ms', note: 'Time added to the walk after each mistake.' },
  ] },
  { title: 'Day and night', about: 'When the rule switches', controls: [
    { kind: 'toggle', key: 'fastSwitch', label: 'Fast switching', note: 'The light changes on about three floors in four, from the first ride.' },
    { kind: 'choice', key: 'lights', label: 'Light', options: [['mixed', 'Both'], ['day', 'Day only'], ['night', 'Night only']], note: 'Pick one light to practise a single rule with no switching.' },
    { kind: 'slider', key: 'switchChance', label: 'Switch chance', min: 0, max: 100, step: 5, unit: '%', note: 'How likely the light is to change at each floor. Replaces the chance set by “Fast switching”.' },
    { kind: 'slider', key: 'longestSpell', label: 'Longest wait', min: 1, max: 20, step: 1, note: 'After this many floors in a row without a change, the light always changes.' },
    { kind: 'slider', key: 'lightFade', label: 'Fade time', min: 200, max: 1500, step: 50, unit: ' ms', note: 'How long the light takes to turn from day to night, or back.' },
  ] },
  { title: 'Answers', about: 'Which guests come to the gate', controls: [
    { kind: 'toggle', key: 'clashOnly', label: 'Rule clashes only', note: 'Every guest is one that day and night would answer differently, so the light always matters.' },
    { kind: 'slider', key: 'maxSameAnswer', label: 'Same answer limit', min: 2, max: 10, step: 1, note: 'The most times “Let in” or “Shut” can be right in a row.' },
    { kind: 'slider', key: 'seed', label: 'Guest order', min: 0, max: 50, step: 1, note: '0 deals new guests each time. Any other number repeats the same guests, to compare players fairly.' },
  ] },
  { title: 'Ride', about: 'The lift, its floors and its gate', controls: [
    { kind: 'toggle', key: 'infinite', label: 'Infinite mode', note: 'The ride never reaches the ground floor, and mistakes never end it or restart it. To stop, pause and choose “End shift”. Replaces “Floors”, “Endless lives” and “Carry on”.' },
    { kind: 'slider', key: 'startRide', label: 'First ride', min: 1, max: 12, step: 1, note: 'Which ride a shift starts on. Later rides are harder. Infinite mode stays on this ride.' },
    { kind: 'slider', key: 'floors', label: 'Floors', min: 4, max: 40, step: 1, note: 'How many guests to answer in each ride.' },
    { kind: 'slider', key: 'rideTime', label: 'Travel time', min: 700, max: 4000, step: 50, unit: ' ms', note: 'Time between floors. The light changes halfway through it.' },
    { kind: 'slider', key: 'gateOpen', label: 'Gate opening', min: 200, max: 600, step: 20, unit: ' ms', note: 'How long the gate takes to open. Slower hides the face for longer, which adds to reaction times.' },
  ] },
  { title: 'Lives and mistakes', about: 'What happens after a wrong answer', controls: [
    { kind: 'slider', key: 'lives', label: 'Lives', min: 1, max: 5, step: 1, note: 'How many a shift starts with.' },
    { kind: 'toggle', key: 'endless', label: 'Endless lives', note: 'Mistakes never cost a life, so the shift never ends early.' },
    { kind: 'slider', key: 'regain', label: 'Win a life back', min: 3, max: 30, step: 1, note: 'Right answers in a row needed to get one life back.' },
    { kind: 'toggle', key: 'carryOn', label: 'Carry on', note: 'A mistake moves on to the next floor. Off: the ride restarts from the top.' },
    { kind: 'toggle', key: 'shortMistakes', label: 'Skip mistake scenes', note: 'Shows only the reason, without the fight, squash or goodbye scene.' },
    { kind: 'toggle', key: 'idleCheck', label: 'Away check', note: `Pauses and asks “Still there?” after ${IDLE_TURNS} guests in a row with no answer.` },
  ] },
  { title: 'Screen', about: 'What players and testers can see', controls: [
    { kind: 'choice', key: 'tips', label: 'Rule reminders', options: [['first', 'New players'], ['always', 'Always'], ['never', 'Never']], note: 'Shows the day or night rule above the buttons. New players see it in their first ride if they skipped the story.' },
    { kind: 'toggle', key: 'showScore', label: 'Score', note: 'Shows points and right answers in a row.' },
    { kind: 'toggle', key: 'readout', label: 'Live numbers', note: 'Shows ride, floor, light, walk time and last reaction time while playing.' },
  ] },
];

export type Level = 'easy' | 'normal' | 'hard';
/** A level is a whole setup, so choosing one also clears any dev changes. */
export const atLevel = (level: Level): Setup => ({ ...NORMAL, ...DIFFICULTY.levels[level] });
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

/** For when dev mode is turned off: a level is kept, and anything else goes back to normal. */
export const withoutDev = (s: Setup): Setup => {
  const level = levelOf(s);
  return atLevel(level === 'custom' ? 'normal' : level);
};

/** Anything saved that no longer makes sense falls back to normal. */
export function checked(saved: unknown): Setup {
  const from = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>, out: Setup = { ...NORMAL };
  const set = (key: keyof Setup, value: unknown) => { (out as unknown as Record<string, unknown>)[key] = value; };
  for (const c of DEV.flatMap((g) => g.controls)) {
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
