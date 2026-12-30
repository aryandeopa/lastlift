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
    press(which, when(e), 'keyboard');
  });
}
