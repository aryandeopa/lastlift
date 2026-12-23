import { SUMMARY } from '../config';
import { median } from '../game/state';
import { TIMING_VERSION, withVersion, type TurnRecord } from './record';

export interface SwitchCost {
  /** Median correct time on switch turns minus median correct time on repeat turns. Null without both. */
  ms: number | null;
  switchTurns: number;
  repeatTurns: number;
}

export interface Summary {
  recorded: number;
  used: number;
  /** Turns timed the old way, which count for accuracy but not for reaction time or switch cost. */
  oldTiming: number;
  accuracy: number | null;
  medianTime: number | null;
  overall: SwitchCost;
  dayToNight: SwitchCost;
  nightToDay: SwitchCost;
}

/** Leaves out the first turn of a ride, turns after a mistake or a pause, and presses too fast to be answers. */
export function usable(t: TurnRecord): boolean {
  return t.floor > 1 && !t.afterMistake && !t.afterPause && (t.reactionTime === null || t.reactionTime >= SUMMARY.fastestRealAnswer);
}

export function summarise(all: TurnRecord[]): Summary {
  const turns = all.map(withVersion), current = (t: TurnRecord) => t.timingVersion === TIMING_VERSION;
  const used = turns.filter(usable);
  const right = used.filter((t) => current(t) && t.correct && t.reactionTime !== null);
  const mixed = right.filter((t) => t.ride >= SUMMARY.switchCostFromRide);
  const cost = (test: (t: TurnRecord) => boolean): SwitchCost => {
    const times = (switched: boolean) => mixed.filter((t) => t.switched === switched && test(t)).map((t) => t.reactionTime!);
    const switches = times(true), repeats = times(false);
    return {
      ms: switches.length && repeats.length ? median(switches) - median(repeats) : null,
      switchTurns: switches.length, repeatTurns: repeats.length,
    };
  };
  return {
    recorded: turns.length,
    used: used.length,
    oldTiming: turns.filter((t) => !current(t)).length,
    accuracy: used.length ? used.filter((t) => t.correct).length / used.length : null,
    medianTime: right.length ? median(right.map((t) => t.reactionTime!)) : null,
    overall: cost(() => true),
    // Each direction is compared with repeats in the light it switches to, so only the switch differs.
    dayToNight: cost((t) => t.light === 'night'),
    nightToDay: cost((t) => t.light === 'day'),
  };
}
