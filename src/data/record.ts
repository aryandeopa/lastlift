import type { Light } from '../config';
import type { Answer, Kind, Mood } from '../game/rules';

export type InputType = 'keyboard' | 'mouse' | 'touch' | 'pen';

/** 1: guests could be seen through the gate before the clock started. 2: a solid gate hides them until it does. */
export const TIMING_VERSION = 2;
/** Turns saved before there was a version count as 1. */
export const withVersion = (turn: TurnRecord): TurnRecord => ({ ...turn, timingVersion: turn.timingVersion ?? 1 });

/** One answered turn. Times are in milliseconds. */
export interface TurnRecord {
  session: string;
  /** Wall clock, ISO 8601. Only for ordering sessions, never for reaction times. */
  recordedAt: string;
  ride: number;
  floor: number;
  light: Light;
  switched: boolean;
  switchDirection: 'day-to-night' | 'night-to-day' | '';
  passengerMood: Mood;
  passengerKind: Kind;
  guestMood: Mood;
  guestKind: Kind;
  guestModel: string;
  hoodie: string;
  correctAnswer: Answer;
  playerAnswer: Answer | 'none';
  correct: boolean;
  /** Empty when there was no press. */
  reactionTime: number | null;
  walkTime: number;
  /** How reaction time was measured. See TIMING_VERSION. */
  timingVersion: number;
  /** How long the light had been day or night before the gate opened on this guest. */
  cueTime: number;
  /** How long the waiting guest could already be seen before that. Always 0 from timing version 2 on. */
  previewTime: number;
  passengerChanged: boolean;
  rulesAgree: boolean;
  afterMistake: boolean;
  /** The game was paused, or a guest was thrown away, just before this turn. */
  afterPause: boolean;
  worstFrame: number;
  input: InputType | 'none';
  screenWidth: number;
  screenHeight: number;
}

/** What the turn itself knows. The app adds the session and the screen. */
export type TurnResult = Omit<TurnRecord, 'session' | 'recordedAt' | 'screenWidth' | 'screenHeight'>;
