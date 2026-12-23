import { describe, expect, it } from 'vitest';
import { COLUMNS, toCsv } from '../src/data/csv';
import { withVersion, type TurnRecord } from '../src/data/record';
import { summarise } from '../src/data/summary';

const turn = (over: Partial<TurnRecord>): TurnRecord => ({
  session: 's', recordedAt: '2026-01-01T00:00:00.000Z', ride: 4, floor: 5, light: 'day', switched: false, switchDirection: '',
  passengerMood: 'sad', passengerKind: 'human', guestMood: 'sad', guestKind: 'mutant', guestModel: 'Mutant_sad', hoodie: '#6A45B5',
  correctAnswer: 'letIn', playerAnswer: 'letIn', correct: true, reactionTime: 700, walkTime: 1900, cueTime: 900, previewTime: 0, timingVersion: 2,
  passengerChanged: false, rulesAgree: false, afterMistake: false, afterPause: false, worstFrame: 17, difficulty: 'normal', setup: '', input: 'touch',
  screenWidth: 390, screenHeight: 844, ...over,
});
const night = { light: 'night' as const }, sw = { switched: true };

describe('research figures', () => {
  it('works out accuracy, median time and switch cost, overall and each way', () => {
    const s = summarise([
      turn({ reactionTime: 600 }), turn({ reactionTime: 700 }), turn({ reactionTime: 800 }),
      turn({ ...night, reactionTime: 640 }), turn({ ...night, reactionTime: 660 }),
      turn({ ...sw, reactionTime: 900 }), turn({ ...sw, reactionTime: 1000 }),
      turn({ ...night, ...sw, reactionTime: 1050 }),
      turn({ correct: false, playerAnswer: 'shut', reactionTime: 5000 }),
      turn({ correct: false, playerAnswer: 'none', reactionTime: null }),
    ]);
    expect(s.used).toBe(10);
    expect(s.accuracy).toBeCloseTo(0.8);
    expect(s.medianTime).toBe(750); // 600 640 660 700 | 800 900 1000 1050
    expect(s.overall).toEqual({ ms: 1000 - 660, switchTurns: 3, repeatTurns: 5 });
    expect(s.dayToNight.ms).toBe(1050 - 650);
    expect(s.nightToDay.ms).toBe(950 - 700);
  });
  it('leaves out first floors, turns after a mistake or pause, and presses under 200 ms', () => {
    const s = summarise([
      turn({}), turn({ floor: 1 }), turn({ afterMistake: true }), turn({ afterPause: true }),
      turn({ reactionTime: 199 }), turn({ reactionTime: 200 }),
    ]);
    expect([s.recorded, s.used]).toEqual([6, 2]);
  });
  it('keeps the two learning rides out of switch cost but not out of accuracy', () => {
    const s = summarise([turn({ ride: 1, reactionTime: 300 }), turn({ ...sw, reactionTime: 900 }), turn({ reactionTime: 700 })]);
    expect(s.used).toBe(3);
    expect(s.overall).toEqual({ ms: 200, switchTurns: 1, repeatTurns: 1 });
  });
  it('leaves turns timed the old way out of the times, says how many, and counts turns without a version as old', () => {
    const { timingVersion: _, ...unmarked } = turn({ reactionTime: 9000 });
    const s = summarise([
      turn({ reactionTime: 700 }), turn({ ...sw, reactionTime: 900 }),
      turn({ timingVersion: 1, reactionTime: 5000 }), turn({ ...sw, timingVersion: 1, reactionTime: 5000 }), unmarked as TurnRecord,
    ]);
    expect([s.recorded, s.used, s.oldTiming]).toEqual([5, 5, 3]);
    expect(s.medianTime).toBe(800);
    expect(s.overall).toEqual({ ms: 200, switchTurns: 1, repeatTurns: 1 });
    expect(withVersion(unmarked as TurnRecord).timingVersion).toBe(1);
  });
  it('says nothing when there is nothing to compare', () => {
    const s = summarise([]);
    expect([s.accuracy, s.medianTime, s.overall.ms]).toEqual([null, null, null]);
  });
});

describe('CSV', () => {
  it('has one header, one line a turn, and an empty time for no press', () => {
    const lines = toCsv([turn({}), turn({ playerAnswer: 'none', reactionTime: null })]).trimEnd().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0].split(',')).toEqual([...COLUMNS]);
    expect(lines[2].split(',')[COLUMNS.indexOf('reactionTime')]).toBe('');
  });
  it('says how each turn was timed', () => {
    const lines = toCsv([turn({}), turn({ timingVersion: 1 })]).trimEnd().split('\r\n').map((l) => l.split(',')[COLUMNS.indexOf('timingVersion')]);
    expect(lines).toEqual(['timingVersion', '2', '1']);
  });
  it('quotes awkward text', () => {
    expect(toCsv([turn({ session: 'a,"b"' })])).toContain('"a,""b"""');
  });
});
