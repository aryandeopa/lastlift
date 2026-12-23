import '@fontsource/caesar-dressing/latin.css';
import '@fontsource/galindo/latin.css';
import { Sound } from './audio/sound';
import { TIMING } from './config';
import { saveTurn } from './data/store';
import { seeded } from './game/random';
import { atLevel, describe, withoutDev, type Setup } from './game/setup';
import { Shift } from './game/state';
import type { TurnResult } from './data/record';
import { Play } from './play';
import { loadModels } from './scene/load';
import { Stage } from './scene/stage';
import { Story } from './story';
import { TitleView } from './scene/title';
import { listen } from './ui/input';
import { drawHud, drawOver, drawWon, el, lesson, show, showHud, warn, type Panel } from './ui/screens';
import { drawResults } from './ui/results';
import { loadSettings, saveSettings } from './ui/settings';
import { drawDev, drawDifficulty, levelName } from './ui/setup';

const loading = el('loading');
const line = loading.querySelector('i')!;
const models = await loadModels((f) => { line.style.transform = `scaleX(${f})`; });
const stage = new Stage(el<HTMLCanvasElement>('stage'), models);
await Promise.all([document.fonts.load('20px Galindo'), document.fonts.load('20px "Caesar Dressing"')]);
stage.warmUp();
const title = new TitleView(stage.renderer, stage.finish, models, stage.dayReflections);
title.warmUp();

// For testing: ?ride=4 starts at that ride and ?seed=5 deals the same guests every time.
const query = new URLSearchParams(location.search);
const askedRide = Math.max(0, Math.floor(Number(query.get('ride')) || 0));
let rng = seeded(query.has('seed') ? Number(query.get('seed')) : crypto.getRandomValues(new Uint32Array(1))[0]);

const session = crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const research = query.get('research') === '1';
const settings = loadSettings();
const sound = new Sound(settings.muted);
let play: Play | null = null;
let story: Story | null = null;

const blackout = (on: boolean) => el('blackout').classList.toggle('on', on);
/** Brass doors slide across between screens. In calm mode it is a plain fade. */
const screenDoors = (shut: boolean) => el('doors').classList.toggle('on', shut);
/** Changes what is on screen while it is dark. Ignores a second request until the first is done. */
let changing = false;
async function behindBlackout(change: () => void) {
  if (changing) return;
  changing = true;
  screenDoors(true);
  await new Promise((done) => setTimeout(done, TIMING.screenFade));
  change();
  screenDoors(false);
  changing = false;
}

/** A fresh shift with the settings as they are now. Later changes wait for the next one. */
function newShift(ride = askedRide || settings.setup.startRide) {
  const setup: Setup = { ...settings.setup };
  if (setup.seed) rng = seeded(setup.seed);
  return new Shift(ride, rng, setup);
}

let lastTurn: TurnResult | null = null;
function startRide(shift: Shift) {
  play?.dispose();
  endStory();
  stage.setMenu(false);
  title.sleep();
  show(null);
  showHud(true);
  drawHud(shift);
  lastTurn = null;
  document.body.classList.toggle('no-score', !shift.setup.showScore);
  play = new Play(stage, shift, rng, sound, settings, {
    blackout,
    lesson,
    warn,
    closeUp: (on) => document.body.classList.toggle('row', on),
    moving: (on) => el('hud').classList.toggle('moving', on),
    record: (turn) => {
      lastTurn = turn;
      const saved = { session, recordedAt: new Date().toISOString(), ...turn, screenWidth: innerWidth, screenHeight: innerHeight };
      // A browser that refuses storage should not stop the game.
      saveTurn(saved).catch((error: unknown) => console.warn('This turn was not saved', error));
    },
    answered: (outcome) => drawHud(shift, outcome),
    idle: () => openPause('Still there?'),
    won: () => { showHud(false); drawWon(shift); show('won'); },
    over: () => { showHud(false); drawOver(shift); show('over'); sound.over(); },
  });
  if (import.meta.env.DEV) Object.assign(window, { stage, play, sound });
}

/** The tale and the guided tries. Seen or skipped, it does not come up by itself again. */
function startStory() {
  show(null);
  el('story').hidden = false;
  story = new Story(stage, title, sound, settings, {
    say: (text, tone) => {
      const tale = el('tale');
      tale.textContent = text ?? '';
      tale.className = tone === 'hotel' ? 'story low' : tone;
      tale.hidden = !text;
    },
    ask: (on, hint) => {
      el('controls').hidden = !on;
      for (const b of document.querySelectorAll<HTMLElement>('[data-answer]')) b.classList.toggle('hint', b.dataset.answer === hint);
    },
    blackout,
    done: () => { settings.taught = true; void behindBlackout(() => startRide(newShift())); },
  });
  if (import.meta.env.DEV) Object.assign(window, { story, stage });
}

function endStory() {
  if (!story) return;
  story.dispose();
  story = null;
  blackout(false);
  el('story').hidden = true;
  settings.knowsStory = true;
  saveSettings(settings);
}

function toTitle() {
  play?.dispose();
  play = null;
  endStory();
  el('replay').hidden = !settings.knowsStory;
  stage.setMenu(true);
  showHud(false);
  sound.ambience(null);
  show('title');
}

function openPause(heading = 'Paused') {
  if (story) story.paused = true;
  else if (!play || play.finished) return;
  else play.pause(performance.now());
  el('pause-title').textContent = heading;
  el('resume').textContent = 'Keep going';
  show('pause');
  sound.sleep();
}

/** Dev controls were used while a shift was paused. */
const setupChanged = () => !!play && !story && describe(play.setup) !== describe(settings.setup);

function closePause() {
  if (setupChanged()) {
    const { setup, ride } = play!;
    sound.wake();
    // Stay on the same ride, unless another one was just asked for.
    return void behindBlackout(() => startRide(newShift(setup.startRide === settings.setup.startRide ? ride.number : settings.setup.startRide)));
  }
  show(null);
  sound.wake();
  if (story) story.paused = false;
  else play?.resume(performance.now());
}

function applySettings() {
  saveSettings(settings);
  document.body.classList.toggle('calm', settings.calm);
  sound.setMuted(settings.muted);
  el('mute-button').setAttribute('aria-pressed', String(!settings.muted));
  el<HTMLInputElement>('set-sound').checked = !settings.muted;
  el<HTMLInputElement>('set-calm').checked = settings.calm;
  el<HTMLInputElement>('set-dev').checked = settings.dev;
  for (const node of document.querySelectorAll<HTMLElement>('.dev-only')) node.hidden = !settings.dev;
  for (const node of document.querySelectorAll<HTMLElement>('.research-only')) node.hidden = !research && !settings.dev;
  el('level-name').textContent = levelName(settings.setup);
  el('resume').textContent = setupChanged() ? 'Start with new settings' : 'Keep going';
}

const click = (id: string, act: () => void) => el(id).addEventListener('click', () => { sound.tap(); act(); });
el('start').addEventListener('click', () => {
  sound.start();
  // Whoever asks for a certain ride is testing, and has no need of the story.
  if (settings.knowsStory || query.has('ride')) void behindBlackout(() => startRide(newShift()));
  else startStory();
});
el('replay').addEventListener('click', () => { sound.start(); startStory(); });
click('skip', () => void behindBlackout(() => startRide(newShift())));
stage.renderer.domElement.addEventListener('click', () => story?.next());
click('next', () => void behindBlackout(() => { const { shift } = play!; shift.nextRide(); startRide(shift); }));
click('again', () => void behindBlackout(() => { const { shift } = play!; shift.tryAgain(); startRide(shift); }));
click('over-quit', () => void behindBlackout(toTitle));
click('quit', () => { sound.wake(); void behindBlackout(toTitle); });
click('pause-button', () => openPause());
click('resume', closePause);
/** The panels under the one on screen, so Done and Esc go back one step. */
const under: Panel[] = [];
const openOver = (from: Panel, panel: Panel) => {
  under.push(from);
  drawPanel(panel);
  show(panel);
};
const goBack = () => { const panel = under.pop() ?? 'title'; drawPanel(panel); show(panel); };
const changeSetup = (setup: Setup) => { settings.setup = setup; applySettings(); };
function drawPanel(panel: Panel) {
  if (panel === 'difficulty') drawDifficulty(() => settings.setup, changeSetup);
  if (panel === 'dev') drawDev(() => settings.setup, changeSetup);
}
click('open-settings', () => openOver('pause', 'settings'));
click('title-settings', () => openOver('title', 'settings'));
click('open-difficulty', () => openOver('title', 'difficulty'));
for (const b of document.querySelectorAll<HTMLElement>('[data-open-dev]')) b.addEventListener('click', () => { sound.tap(); openOver(b.closest('section')!.id as Panel, 'dev'); });
for (const b of document.querySelectorAll<HTMLElement>('[data-back]')) b.addEventListener('click', () => { sound.tap(); goBack(); });
click('dev-reset', () => { changeSetup(atLevel('normal')); drawPanel('dev'); });
el('set-dev').addEventListener('change', (e) => {
  settings.dev = (e.target as HTMLInputElement).checked;
  // Nothing hidden should keep changing the game.
  if (!settings.dev) settings.setup = withoutDev(settings.setup);
  applySettings();
});
click('mute-button', () => { settings.muted = !settings.muted; applySettings(); });
el('set-sound').addEventListener('change', (e) => { settings.muted = !(e.target as HTMLInputElement).checked; applySettings(); });
el('set-calm').addEventListener('change', (e) => { settings.calm = (e.target as HTMLInputElement).checked; applySettings(); });

for (const button of document.querySelectorAll<HTMLElement>('[data-open-results]')) {
  button.addEventListener('click', async () => {
    const back = play ? 'over' : 'title';
    await drawResults(session, () => show(back));
    show('results');
  });
}

listen(stage, (which, at, input) => (story ? story.press(which) : play?.press(which, at, input)), () => (story ? !story.paused : !!play && !play.paused && !play.finished));
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat || changing) return;
  if (['settings', 'difficulty', 'dev'].some((id) => !el(id).hidden)) goBack();
  else if (!el('pause').hidden) closePause();
  else openPause();
});
addEventListener('keydown', (e) => {
  if (story && (e.code === 'Space' || e.code === 'Enter') && !(e.target instanceof HTMLButtonElement)) story.next();
});
const away = () => { if (story ? !story.paused : play && !play.paused) openPause(); };
addEventListener('blur', away);
document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });

applySettings();
toTitle();
/** What a tester wants to see while playing. Four times a second, so it costs nothing. */
const readout = el('readout');
let readAt = 0, frames = 0;
function drawReadout(now: number) {
  frames++;
  readout.hidden = !play?.setup.readout || el('hud').hidden;
  if (now - readAt < 250) return;
  const fps = Math.round((frames * 1000) / (now - readAt));
  readAt = now;
  frames = 0;
  if (readout.hidden) return;
  const { ride } = play!, last = lastTurn;
  readout.textContent = [
    `ride ${ride.number}, floor ${Math.min(ride.index + 1, ride.turns.length)} of ${ride.turns.length}`,
    `${ride.atGround ? 'ground' : ride.turn.light}, walk ${Math.round(ride.walkTime)} ms, ${fps} fps`,
    last ? `last: ${last.correct ? 'right' : 'wrong'}, ${last.reactionTime === null ? 'no press' : `${Math.round(last.reactionTime)} ms`}${last.switched ? ', light changed' : ''}` : 'last: none',
  ].join('\n');
}
stage.renderer.setAnimationLoop((now) => {
  drawReadout(now);
  if (story) story.update(now);
  else if (play) { play.update(now); stage.render(now); } else { stage.menuFrame(now); title.render(now, settings.calm); }
});
loading.classList.add('done');
screenDoors(false);
