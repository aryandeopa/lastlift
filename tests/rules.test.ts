import { describe, expect, it } from 'vitest';
import { Answer, correctAnswer, Face, isCorrect } from '../src/game/rules';

const HS: Face = { kind: 'human', mood: 'sad' }, HH: Face = { kind: 'human', mood: 'happy' };
const MS: Face = { kind: 'mutant', mood: 'sad' }, MH: Face = { kind: 'mutant', mood: 'happy' };
const IN = 'letIn', NO = 'shut';

// Written out by hand from the rules, so the test does not repeat the code it checks.
const PAIRS: [Face, Face, Answer, Answer][] = [
  // passenger, guest, day, night
  [HS, HS, IN, IN], [HS, HH, NO, IN], [HS, MS, IN, NO], [HS, MH, NO, NO],
  [HH, HS, NO, IN], [HH, HH, IN, IN], [HH, MS, NO, NO], [HH, MH, IN, NO],
  [MS, HS, IN, NO], [MS, HH, NO, NO], [MS, MS, IN, IN], [MS, MH, NO, IN],
  [MH, HS, NO, NO], [MH, HH, IN, NO], [MH, MS, NO, IN], [MH, MH, IN, IN],
];
const name = (f: Face) => `${f.mood} ${f.kind}`;

describe('who can ride together', () => {
  it('covers all 16 different pairs', () => {
    expect(new Set(PAIRS.map(([p, g]) => `${name(p)}|${name(g)}`)).size).toBe(16);
  });
  for (const [passenger, guest, day, night] of PAIRS) {
    it(`${name(passenger)} with ${name(guest)}: day ${day}, night ${night}`, () => {
      expect(correctAnswer('day', passenger, guest)).toBe(day);
      expect(correctAnswer('night', passenger, guest)).toBe(night);
    });
  }
  it('treats angry as its own mood', () => {
    const angry: Face = { kind: 'human', mood: 'angry' };
    expect(correctAnswer('day', angry, { kind: 'mutant', mood: 'angry' })).toBe(IN);
    expect(correctAnswer('day', angry, HS)).toBe(NO);
    expect(correctAnswer('night', angry, HS)).toBe(IN);
  });
});

describe('judging a press', () => {
  it('accepts only the expected button', () => {
    expect(isCorrect(IN, IN)).toBe(true);
    expect(isCorrect(NO, NO)).toBe(true);
    expect(isCorrect(IN, NO)).toBe(false);
    expect(isCorrect(NO, IN)).toBe(false);
  });
  it('counts no press as a mistake whatever the answer was', () => {
    expect(isCorrect(IN, null)).toBe(false);
    expect(isCorrect(NO, null)).toBe(false);
  });
});
