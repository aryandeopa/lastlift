import { multiplier, type Outcome, type Shift } from '../game/state';

export const el = <T extends HTMLElement = HTMLElement>(id: string) => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`The page has no #${id}`);
  return found as T;
};

/** A hotel key tag with a heart on it. */
const TAG = '<svg viewBox="0 0 24 34" aria-hidden="true" class="CLASS"><path class="fob" d="M12 1.5L19.5 8v18L12 32.5 4.5 26V8z"/><circle class="hole" cx="12" cy="7.6" r="1.7"/><path class="heart" d="M12 24.6c-3.8-2.9-5.6-4.9-5.6-7.2 0-1.7 1.3-3 2.9-3 1.1 0 2.1.6 2.7 1.5.6-.9 1.6-1.5 2.7-1.5 1.6 0 2.9 1.3 2.9 3 0 2.3-1.8 4.3-5.6 7.2z"/></svg>';
const STAR = 'M12 2.8l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.3l-5.8 3.3 1.3-6.5L2.7 9.6l6.5-.8z';
/** Full and empty differ in shape as well as colour: filled against outlined. */
const marks = (path: string, full: number, of: number) => Array.from({ length: of }, (_, i) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" class="${i < full ? 'full' : 'empty'}"><path d="${path}"/></svg>`).join('');

export type Panel = 'title' | 'pause' | 'settings' | 'difficulty' | 'dev' | 'won' | 'over' | 'results';
const PANELS: Panel[] = ['title', 'pause', 'settings', 'difficulty', 'dev', 'won', 'over', 'results'];

export function show(panel: Panel | null) {
  for (const p of PANELS) el(p).hidden = p !== panel;
  if (panel) el(panel).scrollTop = 0;
  if (panel) el(panel).querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  else (document.activeElement as HTMLElement | null)?.blur();
}

export function showHud(on: boolean) {
  el('hud').hidden = el('controls').hidden = !on;
}

export function drawHud(shift: Shift, outcome?: Outcome) {
  const hearts = el('hearts');
  hearts.innerHTML = Array.from({ length: shift.mostLives }, (_, i) => TAG.replace('CLASS', i < shift.lives ? 'full' : 'empty')).join('');
  hearts.setAttribute('aria-label', `${shift.lives} of ${shift.mostLives} lives`);
  hearts.classList.toggle('many', shift.mostLives > 3);
  el('score').textContent = shift.score.toLocaleString('en');
  const times = multiplier(shift.streak);
  el('streak').textContent = shift.streak < 2 ? '' : `${shift.streak} in a row${times > 1 ? ` ×${times}` : ''}`;
  if (!outcome) return;
  if (outcome.correct) replay(el('gain'), `+${outcome.points}`);
  if (outcome.lifeGained || !outcome.correct) replay(hearts);
}

/** Runs an element's CSS animation again from the start. */
function replay(node: HTMLElement, text?: string) {
  if (text !== undefined) node.textContent = text;
  node.getAnimations().forEach((a) => { a.cancel(); a.play(); });
  node.classList.add('go');
}

export function lesson(line: string | null) {
  const node = el('lesson');
  node.textContent = line ?? '';
  node.hidden = !line;
}

export function warn(line: string | null) {
  const node = el('warning');
  node.textContent = line ?? '';
  node.hidden = !line;
}

export function drawWon(shift: Shift) {
  const { stars } = shift.ride;
  el('stars').innerHTML = marks(STAR, stars, 3);
  el('stars').setAttribute('aria-label', `${stars} of 3 stars`);
  el('won-score').textContent = `${shift.score.toLocaleString('en')} points`;
}

export function drawOver(shift: Shift) {
  el('over-score').textContent = `${shift.score.toLocaleString('en')} points`;
}
