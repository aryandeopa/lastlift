import { describe, expect, it } from 'vitest';
import { COLORS, rideConfig } from '../src/config';
import { seeded } from '../src/game/random';
import { correctAnswer } from '../src/game/rules';
import { makeRide, redeal, Turn } from '../src/game/schedule';

const RIDES = 1000;
const generate = (ride: number) => Array.from({ length: RIDES }, (_, seed) => makeRide(ride, seeded(seed * 7919 + ride)));
const share = (list: Turn[], test: (t: Turn) => boolean) => list.filter(test).length / list.length;
const sameMood = (t: Turn) => t.passenger.mood === t.guest.mood;
const sameKind = (t: Turn) => t.passenger.kind === t.guest.kind;
const longest = (flags: boolean[]) => flags.join('').split('false').reduce((m, s) => Math.max(m, s.length / 4), 0);

describe.each([1, 2, 3, 4, 5, 6, 9])(`ride %i, ${RIDES} generated rides`, (ride) => {
  const rides = generate(ride);
  const turns = rides.flat();

  it('has the right number of floors', () => {
    const lengths = new Set(rides.map((r) => r.length));
    const want = ride <= 2 ? [6] : [12, 13, 14, 15, 16, 17, 18];
    expect([...lengths].sort((a, b) => a - b)).toEqual(want);
  });

  it('uses each of the four combinations equally in every ride, give or take one', () => {
    for (const r of rides) {
      const counts = [0, 0, 0, 0];
      for (const t of r) counts[(sameMood(t) ? 2 : 0) + (sameKind(t) ? 1 : 0)]++;
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  it('makes half the answers Let in, so always pressing Shut never works', () => {
    expect(share(turns, (t) => t.answer === 'letIn')).toBeCloseTo(0.5, 1);
    for (const r of rides) {
      expect(r.some((t) => t.answer === 'letIn')).toBe(true);
      expect(r.some((t) => t.answer === 'shut')).toBe(true);
    }
  });

  it('has the two rules disagree on about half the turns', () => {
    expect(share(turns, (t) => sameMood(t) !== sameKind(t))).toBeCloseTo(0.5, 1);
  });

  it('never repeats an answer more than 4 times', () => {
    for (const r of rides) {
      expect(longest(r.map((t) => t.answer === 'letIn'))).toBeLessThanOrEqual(4);
      expect(longest(r.map((t) => t.answer === 'shut'))).toBeLessThanOrEqual(4);
    }
  });

  it('stores the correct answer and hands the lift over after each Let in', () => {
    for (const r of rides) r.forEach((t, i) => {
      expect(t.floor).toBe(i + 1);
      expect(t.answer).toBe(correctAnswer(t.light, t.passenger, t.guest));
      if (i) expect(t.passenger).toBe(r[i - 1].answer === 'letIn' ? r[i - 1].guest : r[i - 1].passenger);
    });
  });

  it('mixes men and women evenly within each mood', () => {
    for (const mood of rideConfig(ride).moods) {
      const humans = turns.filter((t) => t.guest.kind === 'human' && t.guest.mood === mood);
      expect(share(humans, (t) => t.guest.model.includes('_man_'))).toBeCloseTo(0.5, 1);
    }
  });

  it('brings in one new emotion each ride from ride 4, and shows every one it has', () => {
    const want = ['happy', 'sad', 'angry', 'sleepy', 'scared'].slice(0, Math.min(5, Math.max(2, ride - 1)));
    expect([...new Set(turns.map((t) => t.guest.mood))].sort()).toEqual([...want].sort());
    for (const mood of want) expect(share(turns, (t) => t.guest.mood === mood)).toBeCloseTo(1 / want.length, 1);
  });

  it('gives hoodie colours that say nothing about mood', () => {
    for (const mood of ['happy', 'sad']) {
      const mutants = turns.filter((t) => t.guest.kind === 'mutant' && t.guest.mood === mood);
      for (const hoodie of COLORS.hoodies) expect(share(mutants, (t) => t.guest.hoodie === hoodie)).toBeCloseTo(0.25, 1);
    }
  });
});

describe('day and night', () => {
  it('marks a switch exactly when the light changes, never on the first floor', () => {
    for (const r of generate(4)) r.forEach((t, i) => expect(t.switched).toBe(i > 0 && t.light !== r[i - 1].light));
  });
  const changes = (r: Turn[]) => r.filter((t) => t.switched).length;
  it.each([1, 2, 3, 6])('ride %i has at least two floors of each', (ride) => {
    for (const r of generate(ride)) for (const light of ['day', 'night']) expect(r.filter((t) => t.light === light).length).toBeGreaterThanOrEqual(2);
  });
  it('changes once or twice in ride 1, twice in ride 2, and more often in every ride after', () => {
    for (const r of generate(1)) expect([1, 2]).toContain(changes(r));
    for (const r of generate(2)) expect(changes(r)).toBe(2);
    const rates = [1, 2, 3, 4, 5, 6].map((n) => { const all = generate(n); return all.reduce((sum, r) => sum + changes(r) / (r.length - 1), 0) / all.length; });
    rates.slice(1).forEach((rate, i) => expect(rate).toBeGreaterThan(rates[i]));
  });
  it.each([[3, 0.45], [4, 0.5], [5, 0.55], [6, 0.6]])('ride %i switches on about the configured share of floors', (ride, chance) => {
    const later = generate(ride).flatMap((r) => r.slice(1));
    const rate = share(later, (t) => t.switched);
    expect(rate).toBeGreaterThan(chance - 0.02);
    // Slightly above, because a switch is forced after 5 floors without one.
    expect(rate).toBeLessThan(chance + 0.06);
  });
  it.each([3, 4, 5, 6])('ride %i never goes more than 5 turns without a switch', (ride) => {
    for (const r of generate(ride)) expect(longest(r.slice(1).map((t) => !t.switched))).toBeLessThanOrEqual(5);
  });
});

it('gives the same ride for the same seed', () => {
  expect(makeRide(4, seeded(12))).toEqual(makeRide(4, seeded(12)));
  expect(makeRide(4, seeded(12))).not.toEqual(makeRide(4, seeded(13)));
});

describe('dealing the rest of a ride again after a pause', () => {
  it('keeps the past, the lights, the length and the mix of combinations', () => {
    const mix = (r: Turn[]) => r.map((t) => `${sameMood(t)}${sameKind(t)}`).sort();
    for (let seed = 0; seed < 300; seed++) {
      const rng = seeded(seed), before = makeRide(4, rng), at = seed % before.length;
      const after = redeal(4, before, at, rng);
      expect(after.slice(0, at)).toEqual(before.slice(0, at));
      expect(after.map((t) => [t.floor, t.light, t.switched])).toEqual(before.map((t) => [t.floor, t.light, t.switched]));
      expect(after[at].passenger).toBe(before[at].passenger);
      expect(mix(after)).toEqual(mix(before));
      after.forEach((t, i) => {
        expect(t.answer).toBe(correctAnswer(t.light, t.passenger, t.guest));
        if (i) expect(t.passenger).toBe(after[i - 1].answer === 'letIn' ? after[i - 1].guest : after[i - 1].passenger);
      });
    }
  });
});
