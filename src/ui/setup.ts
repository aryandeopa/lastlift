import type { Mood } from '../game/rules';
import { atLevel, DEV, levelOf, MOODS, NORMAL, type Control, type Level, type Setup } from '../game/setup';
import { el } from './screens';

const LEVELS: Record<Level, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
export const levelName = (s: Setup) => ({ ...LEVELS, custom: 'Custom' })[levelOf(s)];

const chip = (value: string, text: string, on: boolean) => `<button type="button" class="chip" data-value="${value}" aria-pressed="${on}">${text}</button>`;
const words = (c: Control) => `<span class="name">${c.label}</span><small>${c.note}</small>`;

function markup(c: Control, s: Setup): string {
  if (c.kind === 'toggle') return `<label class="set switch" data-key="${c.key}">${words(c)}<input type="checkbox" role="switch" ${s[c.key] ? 'checked' : ''} /></label>`;
  if (c.kind === 'slider') {
    const v = s[c.key];
    return `<div class="set dial" data-key="${c.key}">${words(c)}<output></output>
      <input type="range" aria-label="${c.label}" min="${c.min}" max="${c.max}" step="${c.step}" value="${v ?? c.min}" />
      <button type="button" class="undo" aria-label="Reset ${c.label}">Reset</button></div>`;
  }
  const chips = c.kind === 'choice'
    ? c.options.map(([value, text]) => chip(value, text, s[c.key] === value))
    : [chip('', 'By ride', !s.moods), ...MOODS.map((m) => chip(m, m[0].toUpperCase() + m.slice(1), !!s.moods?.includes(m)))];
  return `<div class="set choice" role="group" aria-label="${c.label}" data-key="${c.key}">${words(c)}<div class="chips">${chips.join('')}</div></div>`;
}

/** Draws some controls and keeps `get()` in step with them. */
function build(box: HTMLElement, controls: Control[], get: () => Setup, changed: (s: Setup) => void) {
  box.innerHTML = controls.map((c) => markup(c, get())).join('');
  for (const c of controls) {
    const row = box.querySelector<HTMLElement>(`[data-key="${c.key}"]`)!;
    const set = (value: unknown) => changed({ ...get(), [c.key]: value });
    if (c.kind === 'toggle') row.querySelector('input')!.onchange = (e) => set((e.target as HTMLInputElement).checked);
    if (c.kind === 'slider') {
      const range = row.querySelector('input')!, undo = row.querySelector('button')!;
      const label = () => {
        const v = get()[c.key];
        row.querySelector('output')!.textContent = v === null ? 'By ride' : `${v}${c.unit ?? ''}`;
        range.classList.toggle('auto', v === null);
        range.setAttribute('aria-valuetext', row.querySelector('output')!.textContent!);
        undo.style.visibility = v === NORMAL[c.key] ? 'hidden' : '';
      };
      range.oninput = () => { set(Number(range.value)); label(); };
      undo.onclick = () => { set(NORMAL[c.key]); range.value = String(NORMAL[c.key] ?? c.min); label(); range.focus(); };
      label();
    }
    if (c.kind === 'choice' || c.kind === 'moods') {
      const chips = [...row.querySelectorAll<HTMLButtonElement>('.chip')];
      const mark = () => { for (const b of chips) b.setAttribute('aria-pressed', String(c.kind === 'choice' ? get()[c.key] === b.dataset.value : b.dataset.value ? !!get().moods?.includes(b.dataset.value as Mood) : !get().moods)); };
      for (const b of chips) b.onclick = () => {
        const value = b.dataset.value!;
        if (c.kind === 'choice') set(value);
        else if (!value) set(null);
        else {
          const now = get().moods, next = !now ? pair(value as Mood) : MOODS.filter((m) => now.includes(m) !== (m === value));
          // Two at least, or day would have no wrong answers.
          if (next.length > 1) set(next);
        }
        mark();
      };
    }
  }
}
/** The first emotion picked comes with one other. */
const pair = (mood: Mood) => MOODS.filter((m) => m === mood || m === (mood === 'happy' ? 'sad' : 'happy'));

const ABOUT: Record<Level | 'custom', string> = {
  easy: 'More time to answer each guest.',
  normal: 'Starts gently, and gets harder with every ride.',
  hard: 'Guests run, every emotion shows up, and day and night change often.',
  custom: 'Using your own dev mode settings. Picking a level replaces them.',
};

export function drawDifficulty(get: () => Setup, changed: (s: Setup) => void) {
  const levels = el('levels');
  levels.innerHTML = Object.entries(LEVELS).map(([value, text]) => chip(value, text, false)).join('');
  const buttons = [...levels.querySelectorAll<HTMLButtonElement>('button')];
  const mark = () => {
    const now = levelOf(get());
    for (const b of buttons) b.setAttribute('aria-pressed', String(now === b.dataset.value));
    el('level-about').textContent = ABOUT[now];
  };
  for (const b of buttons) b.onclick = () => { changed(atLevel(b.dataset.value as Level)); mark(); };
  mark();
}

/** One section for each group. Its heading says how many of its settings are not as normal. */
export function drawDev(get: () => Setup, changed: (s: Setup) => void) {
  el('dev-controls').replaceChildren(...DEV.map(({ title, about, controls }) => {
    const part = document.createElement('section'), rows = document.createElement('div');
    part.innerHTML = `<header><h3>${title}</h3><small>${about}</small><b></b></header>`;
    rows.className = 'sets';
    part.append(rows);
    const count = () => {
      const n = controls.filter((c) => String(get()[c.key]) !== String(NORMAL[c.key])).length;
      part.querySelector('b')!.textContent = n ? `${n} changed` : '';
    };
    build(rows, controls, get, (s) => { changed(s); count(); });
    count();
    return part;
  }));
}
