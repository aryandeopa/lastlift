import { LIVES, POINTS, rideConfig, STARS, WALK } from '../config';
import type { Rng } from './random';
import { Answer, isCorrect } from './rules';
import { Character, makeRide, redeal, Turn } from './schedule';

export function median(list: readonly number[]): number {
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** `streak` counts this answer too, so the fifth correct one in a row is the first to double. */
export function multiplier(streak: number): number {
  return POINTS.streaks.find((s) => streak >= s.from)?.times ?? 1;
}

/** `earlier` holds the player's correct times so far in this ride, without this one. */
export function pointsFor(turn: Pick<Turn, 'switched'>, ms: number, earlier: readonly number[], streak: number): number {
  const base = turn.switched ? POINTS.afterSwitch : POINTS.correct;
  const quick = earlier.length >= POINTS.timesBeforeMedian && ms < median(earlier) ? POINTS.fast : 0;
  return (base + quick) * multiplier(streak);
}

export function starsFor(livesLost: number): number {
  return Math.max(STARS.least, STARS.most - livesLost);
}

/** Where the player is in one ride. No timing and no drawing in here. */
export class Ride {
  turns: Turn[];
  index = 0;
  delivered: Character[] = [];
  livesLost = 0;
  walkTime: number;
  /** Correct reaction times. These outlast a restart, since it is still the same ride. */
  times: number[] = [];

  constructor(readonly number: number, private rng: Rng) {
    this.turns = makeRide(number, rng);
    this.walkTime = rideConfig(number).walkTime;
  }

  get turn(): Turn { return this.turns[this.index]; }
  get atGround() { return this.index >= this.turns.length; }
  get stars() { return starsFor(this.livesLost); }

  advance() {
    const { answer, passenger } = this.turn;
    if (answer === 'letIn') this.delivered.push(passenger);
    this.index++;
  }

  /** Throws the current guest away. Someone else comes instead. */
  redeal() {
    this.turns = redeal(this.number, this.turns, this.index, this.rng);
  }

  /** After a mistake: first floor again, with a new passenger and new guests. */
  restart() {
    this.turns = makeRide(this.number, this.rng);
    this.index = 0;
    this.delivered = [];
  }
}

export interface Outcome {
  correct: boolean;
  points: number;
  lifeGained: boolean;
}

/** Everything that lasts longer than a floor: lives, score, streak and which ride. */
export class Shift {
  lives = LIVES.start;
  score = 0;
  streak = 0;
  ride: Ride;

  constructor(rideNumber: number, private rng: Rng) {
    this.ride = new Ride(rideNumber, rng);
  }

  get over() { return this.lives <= 0; }

  /** `ms` is the reaction time. No press is `null` and always a mistake. */
  answer(given: Answer | null, ms: number): Outcome {
    if (this.over || this.ride.atGround) throw new Error('There is no guest to answer');
    const { ride } = this;
    if (!isCorrect(ride.turn.answer, given)) {
      this.lives--;
      this.streak = 0;
      ride.livesLost++;
      ride.walkTime += WALK.moreAfterMistake;
      return { correct: false, points: 0, lifeGained: false };
    }
    this.streak++;
    const points = pointsFor(ride.turn, ms, ride.times, this.streak);
    this.score += points;
    ride.times.push(ms);
    if (this.streak % WALK.streakToSpeedUp === 0) {
      ride.walkTime = Math.max(WALK.minimum, ride.walkTime - WALK.lessPerStreak);
    }
    const lifeGained = this.streak % LIVES.streakToRegain === 0 && this.lives < LIVES.most;
    if (lifeGained) this.lives++;
    ride.advance();
    return { correct: true, points, lifeGained };
  }

  /** Lives, score and streak carry on into the next ride. */
  nextRide() {
    this.ride = new Ride(this.ride.number + 1, this.rng);
  }

  /** After the last life: the same ride, as a fresh shift. */
  tryAgain() {
    this.lives = LIVES.start;
    this.score = 0;
    this.streak = 0;
    this.ride = new Ride(this.ride.number, this.rng);
  }
}
