import { COLUMNS, toCsv } from '../data/csv';
import type { TurnRecord } from '../data/record';
import { allTurns, deleteTurns } from '../data/store';
import { summarise, type SwitchCost } from '../data/summary';
import { DEV } from '../game/setup';
import { el } from './screens';

const NAMES: Record<(typeof COLUMNS)[number], string> = {
  session: 'Session', recordedAt: 'Time', ride: 'Ride', floor: 'Floor', light: 'Light', switched: 'Light changed', switchDirection: 'Change',
  passengerMood: 'Passenger mood', passengerKind: 'Passenger kind', guestMood: 'Guest mood', guestKind: 'Guest kind', guestModel: 'Guest model', hoodie: 'Hoodie',
  correctAnswer: 'Right answer', playerAnswer: 'Player answer', correct: 'Correct', reactionTime: 'Reaction time (ms)', walkTime: 'Walk time (ms)',
  cueTime: 'Light shown before gate (ms)', previewTime: 'Guest seen early (ms)', timingVersion: 'Timing version', passengerChanged: 'New passenger', rulesAgree: 'Rules agree',
  afterMistake: 'After mistake', afterPause: 'After pause', worstFrame: 'Slowest frame (ms)', difficulty: 'Difficulty', setup: 'Settings changed', input: 'Input',
  screenWidth: 'Screen width', screenHeight: 'Screen height',
};
const WORDS: Record<string, string> = { letIn: 'Let in', shut: 'Shut', none: 'No answer', 'day-to-night': 'Day to night', 'night-to-day': 'Night to day' };
const LABELS = new Map<string, string>(DEV.flatMap((g) => g.controls).map((c) => [c.key, c.label]));
const ROWS = 100;

const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "run=true;lives=5" as "Running: on, Lives: 5". */
const settingsText = (setup: string) => setup.split(';').filter(Boolean).map((part) => {
  const [key, value] = part.split('=');
  return `${LABELS.get(key) ?? key}: ${{ true: 'on', false: 'off' }[value] ?? value.replaceAll('+', ' + ')}`;
}).join(', ');
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'No date');
const ms = (n: number | null) => (n === null ? 'Not enough' : `${Math.round(n)} ms`);
const percent = (n: number | null) => (n === null ? 'Not enough' : `${(n * 100).toFixed(1)}%`);
const cost = (c: SwitchCost) => `${ms(c.ms)}<small>${c.switchTurns} switch, ${c.repeatTurns} repeat</small>`;

/** Everything saved on this device. Only reachable from Dev controls. */
export async function drawResults(close: () => void) {
  const page = el('results');
  let turns: TurnRecord[] = [], failed = false;
  try { turns = await allTurns(); } catch { failed = true; }
  // Newest session first, numbered in the order they were played.
  const groups = new Map<string, TurnRecord[]>();
  for (const t of turns) {
    const list = groups.get(t.session);
    if (list) list.push(t);
    else groups.set(t.session, [t]);
  }
  const sessions = [...groups].map(([id, list], i) => ({ id, list, name: `Session ${i + 1}` })).reverse();
  const nameOf = new Map(sessions.map((s) => [s.id, s.name]));
  const kinds = [...new Set(turns.map((t) => t.setup))].sort();
  const kindName = (setup: string) => {
    const level = turns.find((t) => t.setup === setup)!.difficulty;
    return level === 'custom' ? settingsText(setup) : capital(level);
  };
  let session = '', kind = -1, limit = ROWS;

  const cell = (t: TurnRecord, c: (typeof COLUMNS)[number]) => {
    const v = t[c];
    if (c === 'session') return nameOf.get(t.session)!;
    if (c === 'recordedAt') return when(t.recordedAt);
    if (c === 'setup') return safe(settingsText(t.setup)) || 'None';
    if (v === null || v === undefined || v === '') return '–';
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (typeof v === 'number') return String(Math.round(v));
    return safe(WORDS[v] ?? (c === 'hoodie' || c === 'guestModel' ? v.replaceAll('_', ' ') : capital(v)));
  };

  const draw = () => {
    const match = (t: TurnRecord) => kind < 0 || t.setup === kinds[kind];
    const shown = sessions.filter((s) => !session || s.id === session).map((s) => ({ ...s, list: s.list.filter(match) })).filter((s) => s.list.length);
    const picked = turns.filter((t) => (!session || t.session === session) && match(t)), latest = [...picked].reverse();
    const sum = (name: string, date: string, list: TurnRecord[]) => {
      const s = summarise(list);
      return `<tr><th scope="row">${name}<small>${date}</small></th><td>${s.recorded}</td><td>${s.used}</td><td>${percent(s.accuracy)}</td><td>${ms(s.medianTime)}</td>
        <td>${cost(s.overall)}</td><td>${cost(s.dayToNight)}</td><td>${cost(s.nightToDay)}</td><td>${s.oldTiming}</td></tr>`;
    };
    page.innerHTML = `
      <header><h2>Results</h2><button type="button" class="quiet" id="close-results" data-first>Close</button></header>
      ${failed ? '<p>This browser is not letting the game store results. Private windows often block it.</p>' : ''}
      ${turns.length || failed ? '' : '<p>No turns saved yet. Play a ride and they will show up here.</p>'}
      ${turns.length ? `<div class="picks">
        <label class="pick">Session<select id="which"><option value="">All sessions</option>${sessions.map((s) => `<option value="${safe(s.id)}">${s.name}, ${when(s.list[0].recordedAt)}</option>`).join('')}</select></label>
        <label class="pick">Settings used<select id="kind"><option value="-1">All settings</option>${kinds.map((k, i) => `<option value="${i}">${safe(kindName(k))}</option>`).join('')}</select></label>
      </div>
      <div class="actions">
        <button type="button" class="plain" id="export" ${picked.length ? '' : 'disabled'}>Download CSV</button>
        <button type="button" class="quiet" id="wipe">Delete all results</button>
      </div>
      <h3>Sessions</h3>
      <div class="sheet" tabindex="0" role="region" aria-label="Sessions"><table>
        <thead><tr>${['Session', 'Turns', 'Turns used', 'Accuracy', 'Median reaction time', 'Switch cost', 'Switch cost, day to night', 'Switch cost, night to day', 'Old turns not timed'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
        <tbody>${shown.length > 1 ? sum('All together', `${shown.length} sessions`, picked) : ''}${shown.map((s) => sum(s.name, when(s.list[0].recordedAt), s.list)).join('')}</tbody>
      </table></div>
      <p class="note">These figures leave out the first turn of a ride, turns after a mistake or pause, and times under 200 ms. Switch cost uses ride 3 onwards. Reaction time and switch cost also leave out old turns, from when guests could be seen before the clock started. Turns played with different settings should not be averaged together. This is an untested training idea, and these figures say nothing about any condition.</p>
      <h3>Every turn</h3>
      <p class="note">Showing the latest ${Math.min(limit, latest.length)} of ${latest.length}. The download has all of them.</p>
      <div class="sheet tall" tabindex="0" role="region" aria-label="Every turn"><table>
        <thead><tr>${COLUMNS.map((c) => `<th scope="col">${NAMES[c]}</th>`).join('')}</tr></thead>
        <tbody>${latest.slice(0, limit).map((t) => `<tr>${COLUMNS.map((c, i) => (i ? `<td>${cell(t, c)}</td>` : `<th scope="row">${cell(t, c)}</th>`)).join('')}</tr>`).join('')}</tbody>
      </table></div>
      ${latest.length > limit ? `<button type="button" class="quiet" id="more">Show ${Math.min(ROWS, latest.length - limit)} more</button>` : ''}` : ''}`;
    el('close-results').onclick = close;
    if (!turns.length) return;
    const which = el<HTMLSelectElement>('which'), kindBox = el<HTMLSelectElement>('kind');
    which.value = session;
    kindBox.value = String(kind);
    which.onchange = () => { session = which.value; limit = ROWS; draw(); el('which').focus(); };
    kindBox.onchange = () => { kind = Number(kindBox.value); limit = ROWS; draw(); el('kind').focus(); };
    el('export').onclick = () => download(toCsv(picked));
    const more = document.getElementById('more');
    if (more) more.onclick = () => {
      const { scrollTop } = page, sheet = page.querySelector('.tall')!, at = [sheet.scrollLeft, sheet.scrollTop];
      limit += ROWS;
      draw();
      page.scrollTop = scrollTop;
      page.querySelector('.tall')!.scrollTo(at[0], at[1]);
    };
    el('wipe').onclick = () => {
      // Deleting cannot be undone, so it takes a second press.
      const button = el('wipe');
      if (button.dataset.sure) return void deleteTurns().then(() => drawResults(close));
      button.dataset.sure = '1';
      button.textContent = 'Press again to delete';
    };
  };
  draw();
}

function download(csv: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  link.download = `last-lift-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
