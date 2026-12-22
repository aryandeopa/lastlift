import type { InputType } from '../data/record';
import type { Answer } from '../game/rules';
import type { Stage } from '../scene/stage';

const KEYS: Record<string, Answer> = { ArrowLeft: 'letIn', KeyA: 'letIn', ArrowRight: 'shut', KeyD: 'shut' };
const pointer = (e: PointerEvent): InputType => (e.pointerType === 'touch' || e.pointerType === 'pen' ? e.pointerType : 'mouse');

/** Buttons on the page, buttons in the lift, and keys all report the same way. */
export function listen(stage: Stage, press: (which: Answer, at: number, input: InputType) => void, playing: () => boolean) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-answer]')) {
    const which = button.dataset.answer as Answer;
    button.addEventListener('pointerdown', (e) => { if (e.isPrimary && e.button === 0) press(which, e.timeStamp, pointer(e)); });
    // Enter or Space on a focused button arrives as a click with no pointer.
    button.addEventListener('click', (e) => { if (e.detail === 0) press(which, e.timeStamp, 'keyboard'); });
  }
  const canvas = stage.renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    if (!playing() || !e.isPrimary || e.button !== 0) return;
    const which = stage.buttonAt(e.clientX, e.clientY);
    if (which) press(which, e.timeStamp, pointer(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') canvas.style.cursor = playing() && stage.buttonAt(e.clientX, e.clientY) ? 'pointer' : '';
  });
  addEventListener('keydown', (e) => {
    const which = KEYS[e.code];
    if (!which || !playing() || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    press(which, e.timeStamp, 'keyboard');
  });
}
