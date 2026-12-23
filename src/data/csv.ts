import type { TurnRecord } from './record';

export const COLUMNS = [
  'session', 'recordedAt', 'ride', 'floor', 'light', 'switched', 'switchDirection',
  'passengerMood', 'passengerKind', 'guestMood', 'guestKind', 'guestModel', 'hoodie',
  'correctAnswer', 'playerAnswer', 'correct', 'reactionTime', 'walkTime', 'cueTime', 'previewTime', 'timingVersion',
  'passengerChanged', 'rulesAgree', 'afterMistake', 'afterPause', 'worstFrame', 'difficulty', 'setup', 'input', 'screenWidth', 'screenHeight',
] as const satisfies readonly (keyof TurnRecord)[];

// Fails to compile if a new field is added to the record but not to the export.
type Missing = Exclude<keyof TurnRecord, (typeof COLUMNS)[number]>;
const complete: [Missing] extends [never] ? true : never = true;
void complete;

const cell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'number' ? String(Math.round(value * 10) / 10) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function toCsv(turns: TurnRecord[]): string {
  return [COLUMNS.join(','), ...turns.map((t) => COLUMNS.map((c) => cell(t[c])).join(','))].join('\r\n') + '\r\n';
}
