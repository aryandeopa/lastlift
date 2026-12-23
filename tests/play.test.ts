import { describe, expect, it, vi } from 'vitest';
import { TIMING, WALK } from '../src/config';
import type { TurnResult } from '../src/data/record';
import { seeded } from '../src/game/random';
import { NORMAL, type Setup } from '../src/game/setup';
import { Shift } from '../src/game/state';
import type { Sound } from '../src/audio/sound';
import type { Stage } from '../src/scene/stage';
import type { TitleView } from '../src/scene/title';

/** Stands in for a character: only where they are and whether they are drawn. */
vi.mock('../src/scene/actor', () => {
  class Actor {
    root: { visible: boolean; position: { x: number; y: number; z: number }; rotation: { y: number } };
    constructor(stage: { cast: Set<unknown> }, readonly character: unknown, [x, y, z]: number[]) {
      this.root = { visible: true, position: { x, y, z }, rotation: { y: 0 } };
      stage.cast.add(this);
      this.remove = () => stage.cast.delete(this);
    }
    remove: () => void;
    stand([x, y, z]: number[]) { Object.assign(this.root.position, { x, y, z }); }
    walk() {} halt() {} cheer() {} cling() {} squeeze() {} brace() {} update() {}
  }
  return { Actor, enrage: (_: unknown, actor: unknown) => actor };
});
const { Play } = await import('../src/play');
const { Story } = await import('../src/story');

const quiet = <T>() => new Proxy({}, { get: () => () => undefined }) as T;

function fakeStage() {
  const stage = {
    cast: new Set<{ character: unknown; root: { visible: boolean } }>(),
    doors: 0, light: 0, guestStartZ: -2.6, passengerSpot: [-0.98, 0, 1.15], rowSpots: [[-0.6, 0, 1], [0.6, 0, 1]],
    setDoors(open: number) { stage.doors = open; },
    blendLight(t: number) { stage.light = t; },
    descend: (t: number) => ({ old: t < 0.5, up: 0 }),
    fadeAcross: (t: number) => ({ old: t < 0.5, up: 0 }),
  };
  return new Proxy(stage, { get: (s, key) => (key in s ? s[key as keyof typeof s] : () => undefined) });
}

/** A ride with a clock of its own. Checks on every frame that nobody can see a guest too early. */
function game(ride = 3, calm = false, over: Partial<Setup> = {}) {
  let now = performance.now() + 100;
  const stage = fakeStage(), turns: TurnResult[] = [];
  const lessons: (string | null)[] = [];
  const events = new Proxy({ record: (t: TurnResult) => { turns.push(t); }, lesson: (line: string | null) => { lessons.push(line); } }, { get: (e, key) => (key in e ? e[key as 'record'] : () => undefined) });
  const play = new Play(stage as unknown as Stage, new Shift(ride, seeded(5), { ...NORMAL, ...over }), seeded(5), quiet<Sound>(), { calm }, events as never);
  let waited = 0, shown = 0;
  const frame = () => {
    now += 16;
    const before = play.phase, open = stage.doors;
    play.update(now);
    const guest = [...stage.cast].find((a) => !play.ride.atGround && a.character === play.ride.turn.guest);
    if (['boarding', 'riding'].includes(play.phase)) { waited++; expect(guest?.root.visible).toBe(false); }
    if (play.phase === 'walk' && before !== 'walk') {
      shown++;
      // Put behind the gate on the very frame the clock starts, while it is still shut.
      expect(guest?.root.visible).toBe(true);
      expect(open).toBe(0);
      expect(stage.doors).toBeLessThan(0.02);
      expect(play.guestShownAt).toBeCloseTo(now - pausedFor, 5);
    }
  };
  let pausedFor = 0;
  const until = (done: () => boolean) => { for (let i = 0; !done(); i++) { if (i > 5000) throw new Error(`Stuck in ${play.phase}`); frame(); } };
  const toWalk = () => until(() => play.phase === 'walk');
  const answer = (which = play.ride.turn.answer, after = 500) => {
    const from = now;
    until(() => now - from >= after);
    play.press(which, now, 'keyboard');
  };
  return {
    play, stage, turns, lessons, frame, until, toWalk, answer,
    get now() { return now; }, get counts() { return { waited, shown }; },
    pause(ms: number) { play.pause(now); now += ms; pausedFor += ms; play.resume(now); },
  };
}

describe('when a guest can be seen', () => {
  it.each([['normally', false], ['in calm mode', true]])('is never before the clock starts, on any floor, %s', (_, calm) => {
    const g = game(3, calm);
    while (!g.play.ride.atGround) { g.toWalk(); g.answer(); }
    const { waited, shown } = g.counts;
    expect(shown).toBe(g.turns.length);
    expect(waited).toBeGreaterThan(shown * 30);
  });
  it('is the same with and without a let-in on the floor before: no preview', () => {
    const g = game();
    while (!g.play.ride.atGround) { g.toWalk(); g.answer(); }
    for (const changed of [true, false]) {
      const some = g.turns.filter((t) => t.passengerChanged === changed);
      expect(some.length).toBeGreaterThan(1);
      for (const t of some) expect([t.previewTime, t.timingVersion]).toEqual([0, 2]);
    }
  });
  it('is not before the clock after a mistake or a pause', () => {
    const g = game();
    g.toWalk();
    g.answer(g.play.ride.turn.answer === 'letIn' ? 'shut' : 'letIn');
    expect(g.play.phase).toBe('mistake');
    g.until(() => g.play.phase === 'boarding');
    g.toWalk();
    const seen = g.play.ride.turn.guest;
    g.pause(3000);
    expect(g.play.phase).toBe('boarding');
    expect(g.play.ride.turn.guest).not.toBe(seen);
    g.toWalk();
    g.answer();
    expect(g.turns.map((t) => [t.previewTime, t.afterPause])).toEqual([[0, false], [0, true]]);
  });
});

describe('the buttons', () => {
  it('ignore presses while the lift moves and the gate is shut, and go live as it opens', () => {
    const g = game();
    const mash = () => { g.play.press('letIn', g.now, 'keyboard'); g.play.press('shut', g.now, 'keyboard'); };
    for (const floor of [1, 2, 3]) {
      while ((g.frame(), g.play.phase !== 'walk')) mash();
      // A press made before the guest appeared, but handled after.
      g.play.press('letIn', g.play.guestShownAt - 1, 'keyboard');
      expect(g.turns).toHaveLength(floor - 1);
      g.answer(undefined, 16);
      expect(g.turns).toHaveLength(floor);
      expect(g.turns[floor - 1].reactionTime).toBeCloseTo(16, 5);
    }
  });
  it('keep the gate open for someone getting off, however quick the press', () => {
    const g = game();
    g.until(() => g.play.phase === 'walk' && g.play.ride.index > 0 && g.play.ride.turns[g.play.ride.index - 1].answer === 'letIn' && g.play.ride.turn.answer === 'shut' || (g.play.phase === 'walk' && (g.answer(), false)));
    const from = g.now;
    g.answer('shut', 100);
    const opened = g.stage.doors;
    g.until(() => g.now - from >= TIMING.leave.clear - 16);
    expect(g.stage.doors).toBeGreaterThanOrEqual(opened);
    g.until(() => g.play.phase === 'riding');
    expect(g.stage.doors).toBe(0);
  });
  it('leave no gap in the timings: people swap places within the shortest ride, and get off within the shortest walk', () => {
    expect(TIMING.swap).toBeLessThan(TIMING.ride[0]);
    expect(TIMING.leave.after + TIMING.leave.walk).toBeLessThanOrEqual(WALK.minimum);
  });
});

describe('dev mode', () => {
  it('writes the settings used into every turn', () => {
    const g = game(3, false, { run: true, lives: 5 });
    g.toWalk();
    g.answer();
    expect(g.turns[0]).toMatchObject({ difficulty: 'custom', setup: 'run=true;lives=5', walkTime: 1000 });
    const usual = game();
    usual.toWalk();
    usual.answer();
    expect(usual.turns[0]).toMatchObject({ difficulty: 'normal', setup: '' });
  });
  it.each([['short', true], ['full', false]])('carries on from the next floor after %s mistake scenes, still hiding each guest', (_, shortMistakes) => {
    const g = game(3, false, { carryOn: true, endless: true, shortMistakes });
    for (let floor = 1; floor <= 4; floor++) {
      g.toWalk();
      expect(g.play.ride.turn.floor).toBe(floor);
      const from = g.now;
      g.answer(g.play.ride.turn.answer === 'letIn' ? 'shut' : 'letIn');
      g.until(() => g.play.phase === 'boarding');
      if (shortMistakes) expect(g.now - from).toBeLessThan(2000);
    }
    expect(g.turns.map((t) => t.correct)).toEqual([false, false, false, false]);
    expect(g.play.shift.lives).toBe(3);
  });
  it('shows the rule only when asked to', () => {
    for (const [tips, some] of [['never', false], ['always', true]] as const) {
      const g = game(1, false, { tips });
      g.toWalk();
      g.answer();
      g.toWalk();
      expect(g.lessons.some(Boolean)).toBe(some);
    }
  });
  it('never stops to ask, if told not to', () => {
    const g = game(3, false, { idleCheck: false, endless: true, carryOn: true });
    for (let i = 0; i < 5; i++) { g.toWalk(); g.until(() => g.play.phase !== 'walk'); }
    expect(g.play.paused).toBe(false);
    expect(g.turns).toHaveLength(5);
  });
  it('times the gate and the ride as asked', () => {
    const g = game(3, false, { rideTime: 2000, gateOpen: 600 });
    g.toWalk();
    g.answer(undefined, 700);
    g.until(() => g.play.phase === 'riding');
    const from = g.now;
    g.until(() => g.play.phase === 'walk');
    expect(Math.abs(g.now - from - 2000)).toBeLessThan(40);
    g.until(() => g.now - g.play.guestShownAt >= 400);
    expect(g.stage.doors).toBeLessThan(0.9);
  });
});

describe('the story', () => {
  it('hides each guest until the gate opens, and has the buttons ready then', async () => {
    const stage = fakeStage();
    let asking = false, tries = 0, done = false, now = 1000;
    const story = new Story(stage as unknown as Stage, quiet<TitleView>(), quiet<Sound>(), { calm: false }, {
      say: () => undefined, blackout: () => undefined, done: () => { done = true; },
      ask: (on) => { asking = on; if (on) tries++; },
    });
    for (let i = 0; !done && i < 20000; i++) {
      story.next();
      const open = stage.doors, hidden = [...stage.cast].filter((a) => !a.root.visible);
      story.update((now += 50));
      for (let k = 0; k < 12; k++) await Promise.resolve();
      const shown = hidden.filter((a) => stage.cast.has(a) && a.root.visible);
      if (shown.length) { expect(shown).toHaveLength(1); expect(open).toBe(0); }
      if (stage.doors === 0 && open === 0 && !shown.length && !asking) for (const a of hidden) expect(a.root.visible).toBe(false);
      if (asking) { expect([...stage.cast].every((a) => a.root.visible)).toBe(true); story.press('letIn'); story.press('shut'); }
    }
    expect(done).toBe(true);
    expect(tries).toBeGreaterThanOrEqual(4);
  });
});
