import { TIMING } from '../config';
import type { InputType } from '../data/record';
import type { Answer } from '../game/rules';
import type { Stage } from '../scene/stage';

const KEYS: Record<string, Answer> = { ArrowLeft: 'letIn', KeyA: 'letIn', ArrowRight: 'shut', KeyD: 'shut' };
const pointer = (e: PointerEvent): InputType => (e.pointerType === 'touch' || e.pointerType === 'pen' ? e.pointerType : 'mouse');

/**
 * When the press really happened. The browser's own stamp is best, as it leaves out
 * any wait for a slow frame. But iPhones can stamp touches from a clock that has
 * drifted, or with another finger's time, so a stamp that cannot be right gives way to now.
 */
export const pressedAt = (stamp: number, now: number) => (stamp <= now && now - stamp <= TIMING.oldestPress ? stamp : now);
const when = (e: Event) => pressedAt(e.timeStamp, performance.now());

/** How many times each button has gone down. */
const sunk = new WeakMap<Element, number>();
/** Shows a button going down for at least a moment, however short the tap. Returns how to let it up. */
function sink(button: Element) {
  const from = performance.now(), press = (sunk.get(button) ?? 0) + 1;
  sunk.set(button, press);
  button.classList.add('pressed');
  return () => setTimeout(() => {
    // Pressed again since: the newer press lets it up.
    if (sunk.get(button) === press) button.classList.remove('pressed');
  }, Math.max(0, TIMING.buttonDown - (performance.now() - from)));
}

/** Every button on the page answers a touch at once. Phones often skip the browser's own pressed look. */
export function showPresses() {
  addEventListener('pointerdown', (e) => {
    const button = e.button === 0 && e.target instanceof Element && e.target.closest('button');
    if (!button) return;
    const up = sink(button), { pointerId } = e, ends = new AbortController();
    for (const type of ['pointerup', 'pointercancel'] as const) {
      addEventListener(type, (end) => { if (end.pointerId === pointerId) { ends.abort(); up(); } }, { signal: ends.signal });
    }
  });
}

/** Buttons on the page, buttons in the lift, and keys all report the same way. */
export function listen(stage: Stage, press: (which: Answer, at: number, input: InputType) => void, playing: () => boolean) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-answer]')) {
    const which = button.dataset.answer as Answer;
    // Any finger counts, as a thumb may already be resting on the screen.
    button.addEventListener('pointerdown', (e) => { if (e.button === 0) press(which, when(e), pointer(e)); });
    // Enter or Space on a focused button arrives as a click with no pointer.
    button.addEventListener('click', (e) => { if (e.detail === 0) press(which, when(e), 'keyboard'); });
  }
  const canvas = stage.renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    if (!playing() || e.button !== 0) return;
    const which = stage.buttonAt(e.clientX, e.clientY);
    if (which) press(which, when(e), pointer(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') canvas.style.cursor = playing() && stage.buttonAt(e.clientX, e.clientY) ? 'pointer' : '';
  });
  addEventListener('keydown', (e) => {
    const which = KEYS[e.code];
    if (!which || !playing() || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    sink(document.querySelector(`[data-answer="${which}"]`)!)();
    press(which, when(e), 'keyboard');
  });
}
