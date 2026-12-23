import { describe, expect, it } from 'vitest';
import { rideConfig } from '../src/config';
import { seeded } from '../src/game/random';
import { median, multiplier, pointsFor, Shift, starsFor } from '../src/game/state';

const shift = (ride = 4, seed = 1) => new Shift(ride, seeded(seed));
const right = (s: Shift, ms = 800) => s.answer(s.ride.turn.answer, ms);
const wrong = (s: Shift) => s.answer(s.ride.turn.answer === 'letIn' ? 'shut' : 'letIn', 800);
/** Correct answers in a row, moving on to the next ride whenever the ground floor comes up. */
const streak = (s: Shift, n: number) => { for (let i = 0; i < n; i++) { if (s.ride.atGround) s.nextRide(); right(s); } };

describe('points', () => {
  const same = { switched: false }, changed = { switched: true };
  it('gives 10, or 15 on the first turn after the light changes', () => {
    expect(pointsFor(same, 800, [], 1)).toBe(10);
    expect(pointsFor(changed, 800, [], 1)).toBe(15);
  });
  it('adds 5 only when faster than the median so far', () => {
    expect(pointsFor(same, 699, [600, 700, 900], 1)).toBe(15);
    expect(pointsFor(same, 700, [600, 700, 900], 1)).toBe(10);
    expect(pointsFor(changed, 699, [600, 700, 900], 1)).toBe(20);
  });
  it('waits for three times before there is a median to beat', () => {
    expect(pointsFor(same, 1, [600, 700], 1)).toBe(10);
  });
  it('doubles from the 5th in a row and triples from the 10th', () => {
    expect([1, 4, 5, 9, 10, 25].map(multiplier)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(pointsFor(changed, 1, [600, 700, 900], 10)).toBe(60);
  });
  it('finds the median of odd and even lists', () => {
    expect(median([900, 600, 700])).toBe(700);
    expect(median([900, 600, 700, 800])).toBe(750);
  });
  it('adds up over a ride and is never taken away', () => {
    const s = shift(1); // Six floors, all at the same speed.
    const due = s.ride.turns.reduce((sum, t, i) => sum + (t.switched ? 15 : 10) * (i >= 4 ? 2 : 1), 0);
    for (let i = 0; i < 6; i++) right(s);
    expect(s.score).toBe(due);
    s.nextRide();
    const before = s.score;
    wrong(s);
    expect(s.score).toBe(before);
    expect(s.streak).toBe(0);
    right(s);
    expect(s.score).toBe(before + 10);
  });
});

describe('lives', () => {
  it('takes one life for a wrong button and one for no press', () => {
    const s = shift();
    expect(s.lives).toBe(3);
    expect(wrong(s).correct).toBe(false);
    expect(s.lives).toBe(2);
    expect(s.answer(null, 2000).correct).toBe(false);
    expect(s.lives).toBe(1);
    expect(s.over).toBe(false);
  });
  it('counts no press as a mistake on a guest who matched and on one who did not', () => {
    for (const answer of ['letIn', 'shut'] as const) {
      const s = shift();
      while (s.ride.turn.answer !== answer) right(s);
      expect(s.answer(null, 2000).correct).toBe(false);
      expect(s.lives).toBe(2);
    }
  });
  it('ends the shift when none are left, and then takes no more answers', () => {
    const s = shift();
    wrong(s); wrong(s); wrong(s);
    expect(s.over).toBe(true);
    expect(() => right(s)).toThrow();
  });
  it('gives one back for ten in a row, up to three', () => {
    const s = shift(3);
    streak(s, 10);
    expect(s.lives).toBe(3);
    wrong(s); wrong(s);
    expect(s.lives).toBe(1);
    streak(s, 9);
    expect(s.lives).toBe(1);
    streak(s, 1);
    expect(s.lives).toBe(2);
    streak(s, 10);
    expect(s.lives).toBe(3);
    streak(s, 10);
    expect(s.lives).toBe(3);
  });
  it('carries over a restart and into the next ride', () => {
    const s = shift();
    wrong(s);
    s.ride.restart();
    expect(s.lives).toBe(2);
    s.nextRide();
    expect(s.lives).toBe(2);
    expect(s.ride.number).toBe(5);
  });
  it('starts the same ride with three lives after Try again', () => {
    const s = shift(4);
    right(s); wrong(s); wrong(s); wrong(s);
    s.tryAgain();
    expect([s.ride.number, s.ride.index, s.lives, s.score, s.streak, s.ride.livesLost]).toEqual([4, 0, 3, 0, 0, 0]);
  });
});

describe('a ride', () => {
  it('reaches the ground floor after the last correct answer', () => {
    const s = shift();
    const floors = s.ride.turns.length;
    for (let i = 0; i < floors; i++) { expect(s.ride.atGround).toBe(false); right(s); }
    expect(s.ride.atGround).toBe(true);
  });
  it('starts from the first floor with new guests after a mistake', () => {
    const s = shift();
    right(s); right(s);
    const old = s.ride.turns;
    wrong(s);
    s.ride.restart();
    expect(s.ride.index).toBe(0);
    expect(s.ride.delivered).toEqual([]);
    expect(s.ride.turns).not.toEqual(old);
  });
  it('gives three stars, less one per life lost, and at least one', () => {
    expect([0, 1, 2, 3].map(starsFor)).toEqual([3, 2, 1, 1]);
    const s = shift();
    wrong(s);
    s.ride.restart();
    expect(s.ride.stars).toBe(2);
    s.nextRide();
    expect(s.ride.stars).toBe(3);
  });
});

describe('walk time', () => {
  it('drops 50 ms after every 3 in a row and rises 100 ms after a mistake', () => {
    const s = shift(4);
    expect(s.ride.walkTime).toBe(1900);
    right(s); right(s);
    expect(s.ride.walkTime).toBe(1900);
    right(s);
    expect(s.ride.walkTime).toBe(1850);
    wrong(s);
    expect(s.ride.walkTime).toBe(1950);
  });
  it('gets 100 ms shorter each ride after ride 6 and never goes below 900', () => {
    expect([6, 7, 8, 14, 15, 40].map((r) => rideConfig(r).walkTime)).toEqual([1750, 1650, 1550, 950, 900, 900]);
    const s = shift(40);
    right(s); right(s); right(s);
    expect(s.ride.walkTime).toBe(900);
  });
});
