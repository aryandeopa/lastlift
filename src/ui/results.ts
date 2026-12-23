import { toCsv } from '../data/csv';
import type { TurnRecord } from '../data/record';
import { allTurns, deleteTurns } from '../data/store';
import { summarise, SwitchCost } from '../data/summary';
import { el } from './screens';

const ms = (n: number | null) => (n === null ? 'Not enough turns' : `${Math.round(n)} ms`);
const cost = (c: SwitchCost) => `${ms(c.ms)}<small>${c.switchTurns} switch, ${c.repeatTurns} repeat</small>`;

/** Only reachable in dev mode, or with ?research=1 in the address. */
export async function drawResults(session: string, close: () => void) {
  const page = el('results');
  let turns: TurnRecord[] = [], failed = false;
  try { turns = await allTurns(); } catch { failed = true; }
  const mine = turns.filter((t) => t.session === session);
  let shown = mine.length ? mine : turns;

  /** Turns from different settings do not belong in one average, so they can be told apart here. */
  let used: string | null = null;
  const draw = () => {
    const kinds = [...new Set(shown.map((t) => t.setup))].sort();
    if (used !== null && !kinds.includes(used)) used = null;
    const picked = used === null ? shown : shown.filter((t) => t.setup === used);
    const s = summarise(picked);
    page.innerHTML = `
      <h2>Results</h2>
      ${failed ? '<p>This browser is not letting the game store results. Private windows often block it.</p>' : ''}
      <label class="row">Turns from
        <select id="which"><option value="mine">This session</option><option value="all">Everything on this device</option></select>
      </label>
      ${kinds.length > 1 ? `<label class="row">Settings used
        <select id="kind"><option value="-1">All of them mixed</option>${kinds.map((k, i) => `<option value="${i}">${k.replaceAll(';', ', ') || 'Normal'}</option>`).join('')}</select>
      </label>` : ''}
      <table>
        <tr><th>Turns used</th><td>${s.used}<small>of ${s.recorded} recorded</small></td></tr>
        <tr><th>Accuracy</th><td>${s.accuracy === null ? 'Not enough turns' : `${(s.accuracy * 100).toFixed(1)}%`}</td></tr>
        <tr><th>Old turns left out of the times below</th><td>${s.oldTiming}</td></tr>
        <tr><th>Median reaction time</th><td>${ms(s.medianTime)}</td></tr>
        <tr><th>Switch cost</th><td>${cost(s.overall)}</td></tr>
        <tr><th>Switch cost, day to night</th><td>${cost(s.dayToNight)}</td></tr>
        <tr><th>Switch cost, night to day</th><td>${cost(s.nightToDay)}</td></tr>
      </table>
      <p class="note">Leaves out the first turn of a ride, turns after a mistake or pause, and times under 200 ms. Switch cost uses ride 3 onwards. Reaction time and switch cost leave out old turns, from when guests could be seen before the clock started. This is an untested training idea, and these figures say nothing about any condition.</p>
      <div class="actions">
        <button type="button" class="plain" id="export" ${picked.length ? '' : 'disabled'}>Export CSV</button>
        <button type="button" class="quiet" id="wipe" ${turns.length ? '' : 'disabled'}>Delete all results</button>
        <button type="button" class="quiet" id="close-results" data-first>Close</button>
      </div>`;
    const which = el<HTMLSelectElement>('which');
    which.value = shown === mine ? 'mine' : 'all';
    which.onchange = () => { shown = which.value === 'mine' ? mine : turns; draw(); };
    el('export').onclick = () => download(toCsv(picked));
    const kind = document.querySelector<HTMLSelectElement>('#kind');
    if (kind) {
      kind.value = String(used === null ? -1 : kinds.indexOf(used));
      kind.onchange = () => { used = kinds[Number(kind.value)] ?? null; draw(); };
    }
    el('close-results').onclick = close;
    el('wipe').onclick = () => {
      // Deleting cannot be undone, so it takes a second press.
      const button = el('wipe');
      if (button.dataset.sure) return void deleteTurns().then(() => drawResults(session, close));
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
