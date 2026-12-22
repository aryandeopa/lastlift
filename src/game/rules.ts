import type { Light } from '../config';

export type Kind = 'human' | 'mutant';
export type Mood = 'happy' | 'sad' | 'angry' | 'sleepy' | 'scared';
export type Answer = 'letIn' | 'shut';
export interface Face { kind: Kind; mood: Mood }

/** By day, match their mood. By night, match their kind. */
export function correctAnswer(light: Light, passenger: Face, guest: Face): Answer {
  const match = light === 'day' ? passenger.mood === guest.mood : passenger.kind === guest.kind;
  return match ? 'letIn' : 'shut';
}

/** No press is always a mistake, even when the guest would have matched. */
export function isCorrect(expected: Answer, given: Answer | null): boolean {
  return given === expected;
}
