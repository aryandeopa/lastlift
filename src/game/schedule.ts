import { COLORS, GUESTS, Light, rideConfig, type RideConfig } from '../config';
import { pick, Rng, shuffled, wholeBetween } from './random';
import { Answer, correctAnswer, Face, Kind, Mood } from './rules';

/** Which body, then which face. */
export type CharacterModel = `Human_${'man' | 'woman'}_${Mood}` | `Mutant_${Mood}`;
export interface Character extends Face { model: CharacterModel; hoodie: string }
export interface Turn {
  floor: number;
  light: Light;
  /** True when the light differs from the turn before. */
  switched: boolean;
  passenger: Character;
  guest: Character;
  answer: Answer;
}

type Combo = { sameMood: boolean; sameKind: boolean };
const COMBOS: Combo[] = [
  { sameMood: true, sameKind: true }, { sameMood: true, sameKind: false },
  { sameMood: false, sameKind: true }, { sameMood: false, sameKind: false },
];

/**
 * The whole ride, worked out up front. Passengers only change after a correct
 * Let in, and a mistake restarts the ride, so the order never depends on play.
 */
export function makeRide(ride: number, rng: Rng): Turn[] {
  const cfg = rideConfig(ride);
  const floors = wholeBetween(rng, cfg.floors);
  const lights = makeLights(floors, cfg, rng);
  const combos = makeCombos(lights, rng);
  const cast = casting(cfg.moods, rng);
  return deal([], cast.first(), lights, combos, cast);
}

/**
 * New guests from floor `index` on, for when a turn is thrown away. The lights
 * and the mix of combinations stay as they were, so the ride is still balanced,
 * but pausing to study a guest gains nothing.
 */
export function redeal(ride: number, turns: Turn[], index: number, rng: Rng): Turn[] {
  const lights = turns.map((t) => t.light);
  const past = turns.slice(0, index);
  const left = turns.slice(index).map((t): Combo => ({
    sameMood: t.passenger.mood === t.guest.mood, sameKind: t.passenger.kind === t.guest.kind,
  }));
  const before = past.map((t) => t.answer === 'letIn');
  return deal(past, turns[index].passenger, lights, order(left, lights.slice(index), before, rng), casting(rideConfig(ride).moods, rng));
}

function deal(past: Turn[], first: Character, lights: Light[], combos: Combo[], cast: ReturnType<typeof casting>): Turn[] {
  let passenger = first;
  const fresh = lights.slice(past.length).map((light, n) => {
    const i = past.length + n;
    const guest = cast.guest(passenger, combos[n]);
    const answer = correctAnswer(light, passenger, guest);
    const turn: Turn = {
      floor: i + 1, light, switched: i > 0 && light !== lights[i - 1], passenger, guest, answer,
    };
    if (answer === 'letIn') passenger = guest;
    return turn;
  });
  return [...past, ...fresh];
}

/** Tries until the ride has some of both lights, and as many changes as it should. */
function makeLights(floors: number, { switchChance, switches: [fewest, most] = [1, floors] }: RideConfig, rng: Rng): Light[] {
  for (;;) {
    const out = someLights(floors, switchChance, rng), nights = out.filter((l) => l === 'night').length;
    const changes = out.filter((l, i) => i && l !== out[i - 1]).length;
    if (Math.min(nights, floors - nights) >= GUESTS.leastOfEachLight && changes >= fewest && changes <= most) return out;
  }
}

function someLights(floors: number, chance: number, rng: Rng): Light[] {
  const out: Light[] = [pick(rng, ['day', 'night'] as const)];
  let repeats = 0;
  while (out.length < floors) {
    const last = out[out.length - 1];
    const change = repeats >= GUESTS.maxTurnsWithoutSwitch || rng() < chance;
    repeats = change ? 0 : repeats + 1;
    out.push(change ? (last === 'day' ? 'night' : 'day') : last);
  }
  return out;
}

/** Equal numbers of each combination, in an order without long runs of one answer. */
function makeCombos(lights: Light[], rng: Rng): Combo[] {
  const extras = shuffled(rng, COMBOS);
  const deck = lights.map((_, i) => {
    const whole = Math.floor(lights.length / COMBOS.length) * COMBOS.length;
    return i < whole ? COMBOS[i % COMBOS.length] : extras[i - whole];
  });
  return order(deck, lights, [], rng);
}

/** Shuffles until no answer repeats too often. `before` is the answers already given in this ride. */
function order(deck: Combo[], lights: Light[], before: boolean[], rng: Rng): Combo[] {
  let best = deck, bestRun = Infinity;
  for (let attempt = 0; attempt < 1000; attempt++) {
    const tried = shuffled(rng, deck);
    const run = longestRun([...before, ...tried.map((c, i) => (lights[i] === 'day' ? c.sameMood : c.sameKind))]);
    if (run <= GUESTS.maxSameAnswer) return tried;
    if (run < bestRun) { best = tried; bestRun = run; }
  }
  // Only possible near the end of a ride that is dealt again, when few guests are left to reorder.
  return best;
}

function longestRun(list: boolean[]): number {
  let best = 0, run = 0;
  list.forEach((v, i) => { run = i && v === list[i - 1] ? run + 1 : 1; best = Math.max(best, run); });
  return best;
}

function casting(moods: readonly Mood[], rng: Rng) {
  // Men and women come from a two-card deck per mood, so neither can run ahead.
  const decks = new Map<Mood, ('man' | 'woman')[]>();
  const make = (kind: Kind, mood: Mood, notHoodie?: string): Character => {
    const hoodie = pick(rng, COLORS.hoodies.filter((h) => h !== notHoodie));
    if (kind === 'mutant') return { kind, mood, model: `Mutant_${mood}`, hoodie };
    if (!decks.get(mood)?.length) decks.set(mood, shuffled(rng, ['man', 'woman'] as const));
    return { kind, mood, model: `Human_${decks.get(mood)!.pop()!}_${mood}`, hoodie };
  };
  return {
    first: () => make(pick(rng, ['human', 'mutant'] as const), pick(rng, moods)),
    guest: (p: Character, c: Combo) => make(
      c.sameKind ? p.kind : p.kind === 'human' ? 'mutant' : 'human',
      c.sameMood ? p.mood : pick(rng, moods.filter((m) => m !== p.mood)),
      p.hoodie,
    ),
  };
}
