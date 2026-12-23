import { describe, expect, it } from 'vitest';
import { RIDES, WALK } from '../src/config';
import { seeded } from '../src/game/random';
import { makeRide, redeal } from '../src/game/schedule';
import { atLevel, checked, describe as summary, DEV, levelOf, NORMAL, planFor, withoutDev, type Setup } from '../src/game/setup';
import { Shift } from '../src/game/state';

const using = (over: Partial<Setup>): Setup => ({ ...NORMAL, ...over });
const rides = (ride: number, over: Partial<Setup>, n = 200) => Array.from({ length: n }, (_, i) => makeRide(ride, seeded(i * 31 + ride), using(over)));
const changes = (list: ReturnType<typeof rides>) => { const t = list.flatMap((r) => r.slice(1)); return t.filter((x) => x.switched).length / t.length; };

describe('difficulty', () => {
  it('leaves the ordinary game exactly as it was', () => {
    for (const ride of [1, 2, 3, 6, 9]) expect(makeRide(ride, seeded(7), atLevel('normal'))).toEqual(makeRide(ride, seeded(7)));
    RIDES.forEach((r, i) => expect(planFor(i + 1, NORMAL)).toMatchObject(r));
  });
  it('shows more than two emotions from the first ride', () => {
    expect(new Set(rides(1, {}).flat().map((t) => t.guest.mood)).size).toBe(2);
    expect(new Set(rides(1, { moreMoods: true }).flat().map((t) => t.guest.mood)).size).toBe(5);
  });
  it('makes guests run, in every ride, but never past the shortest walk', () => {
    for (const ride of [1, 3, 5, 9, 30]) {
      const usual = planFor(ride, NORMAL).walkTime, running = planFor(ride, using({ run: true })).walkTime;
      expect(running).toBe(Math.max(WALK.minimum, usual / 2));
    }
    expect(planFor(1, atLevel('easy')).walkTime).toBeGreaterThan(planFor(1, NORMAL).walkTime);
  });
  it('changes the light more often in every ride, and still has turns where it stays', () => {
    for (const ride of [1, 3, 6]) {
      const fast = changes(rides(ride, { fastSwitch: true }));
      expect(fast).toBeGreaterThan(changes(rides(ride, {})) + 0.1);
      expect(fast).toBeLessThan(0.9);
    }
  });
  it('knows which level is chosen, and calls anything else custom', () => {
    for (const l of ['easy', 'normal', 'hard'] as const) expect(levelOf(atLevel(l))).toBe(l);
    expect(levelOf(using({ run: true }))).toBe('custom');
    expect(levelOf(using({ lives: 5 }))).toBe('custom');
  });
  it('keeps a level when dev mode is turned off, and drops everything else', () => {
    for (const l of ['easy', 'normal', 'hard'] as const) expect(withoutDev(atLevel(l))).toEqual(atLevel(l));
    expect(withoutDev({ ...atLevel('hard'), lives: 5 })).toEqual(NORMAL);
  });
});

describe('dev mode', () => {
  it('has one control for each setting', () => {
    const keys = DEV.flatMap((g) => g.controls).map((c) => c.key);
    expect([...keys].sort()).toEqual(Object.keys(NORMAL).sort());
  });
  it('names every control in a few words and explains it', () => {
    for (const c of DEV.flatMap((g) => g.controls)) {
      expect(c.label.length, c.label).toBeLessThanOrEqual(20);
      expect(c.note, c.label).toMatch(/^[A-Z0-9].+\.$/);
    }
  });
  it('can always deal a ride, at both ends of every control', () => {
    for (const c of DEV.flatMap((g) => g.controls)) {
      const ends = c.kind === 'slider' ? [c.min, c.max] : c.kind === 'toggle' ? [true, false] : c.kind === 'choice' ? c.options.map(([v]) => v) : [['happy', 'scared']];
      for (const v of ends) for (const floors of [4, 40]) {
        const setup = { ...NORMAL, floors, [c.key]: v } as Setup, turns = makeRide(1, seeded(3), setup);
        expect(turns).toHaveLength(setup.floors!);
        expect(redeal(1, turns, 2, seeded(4), setup)).toHaveLength(setup.floors!);
      }
    }
  });
  it('sets the light', () => {
    expect(rides(3, { lights: 'night' }, 5).flat().every((t) => t.light === 'night' && !t.switched)).toBe(true);
    expect(changes(rides(3, { switchChance: 100 }, 20))).toBe(1);
    expect(changes(rides(3, { switchChance: 0, longestSpell: 20, floors: 4 }, 5))).toBe(0);
  });
  it('can deal only guests the two rules disagree on, with both answers in every ride', () => {
    for (const r of rides(3, { clashOnly: true }, 50)) {
      for (const t of r) expect(t.passenger.mood === t.guest.mood).toBe(t.passenger.kind !== t.guest.kind);
      expect(new Set(r.map((t) => t.answer)).size).toBe(2);
    }
  });
  it('sets lives, keeps them, and can carry on after a mistake', () => {
    const wrong = (s: Shift) => s.answer(null, 0);
    const three = new Shift(1, seeded(1), using({ lives: 5 }));
    wrong(three);
    expect([three.lives, three.mostLives]).toEqual([4, 5]);
    const endless = new Shift(1, seeded(1), using({ endless: true, carryOn: true }));
    const { turns } = endless.ride;
    for (let i = 0; i < 20; i++) { wrong(endless); endless.ride.restart(); }
    expect(endless.lives).toBe(3);
    // Goes on to the last floor, which still has to be answered right.
    expect([endless.ride.index, endless.ride.turns.length]).toEqual([turns.length - 1, turns.length]);
    endless.answer(endless.ride.turn.answer, 500);
    expect(endless.ride.atGround).toBe(true);
  });
  it('never ends in infinite mode, and stays balanced across every join', () => {
    const shift = new Shift(3, seeded(9), using({ infinite: true })), { ride } = shift;
    const first = ride.turns.length;
    for (let i = 0; i < 400; i++) {
      if (i % 7 === 3) { shift.answer(null, 0); ride.restart(); } else shift.answer(ride.turn.answer, 500);
      expect(ride.index).toBe(i + 1);
      expect(ride.atGround || shift.over).toBe(false);
    }
    const { turns } = ride;
    expect(turns.length).toBeGreaterThan(first * 10);
    let same = 0, spell = 0;
    turns.forEach((t, i) => {
      const last = turns[i - 1];
      expect(t.floor).toBe(i + 1);
      if (!last) return;
      expect(t.passenger).toBe(last.answer === 'letIn' ? last.guest : last.passenger);
      expect(t.switched).toBe(t.light !== last.light);
      same = t.answer === last.answer ? same + 1 : 0;
      spell = t.switched ? 0 : spell + 1;
      expect(same).toBeLessThan(4);
      expect(spell).toBeLessThanOrEqual(5);
    });
    expect(turns.filter((t) => t.answer === 'letIn').length / turns.length).toBeCloseTo(0.5, 1);
    expect(withoutDev(using({ infinite: true }))).toEqual(NORMAL);
  });
  it('throws out saved settings that make no sense', () => {
    for (const bad of [null, 'x', [], { lives: 'many', moods: ['happy'], lights: 'dusk', run: 1, walkTime: NaN }]) expect(checked(bad)).toEqual(NORMAL);
    expect(checked({ lives: 99, walkTime: 1, moods: ['scared', 'happy', 'bored'] })).toMatchObject({ lives: 5, walkTime: 700, moods: ['happy', 'scared'] });
    expect(checked(JSON.parse(JSON.stringify(atLevel('hard'))))).toEqual(atLevel('hard'));
  });
  it('writes down only what differs from normal', () => {
    expect(summary(NORMAL)).toBe('');
    expect(summary(using({ run: true, lives: 5, moods: ['happy', 'angry'] }))).toBe('run=true;moods=happy+angry;lives=5');
  });
});
