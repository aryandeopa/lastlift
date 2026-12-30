import { expect, test } from 'vitest';
import { TIMING } from '../src/config';
import { pressedAt } from '../src/ui/input';

test('a believable stamp is kept, so a slow frame is not added to the time', () => {
  expect(pressedAt(5000, 5000)).toBe(5000);
  expect(pressedAt(4960, 5000)).toBe(4960);
  expect(pressedAt(5000 - TIMING.oldestPress, 5000)).toBe(5000 - TIMING.oldestPress);
});

test('a stamp from a broken clock falls back to now', () => {
  for (const stamp of [0, -95000, 4000, 5000.5, 9e11]) expect(pressedAt(stamp, 5000)).toBe(5000);
});
