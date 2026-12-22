import '@fontsource/caesar-dressing/latin.css';
import '@fontsource/galindo/latin.css';
import { Sound } from './audio/sound';
import { TIMING } from './config';
import { saveTurn } from './data/store';
import { seeded } from './game/random';
import { Shift } from './game/state';
import { Play } from './play';
import { loadModels } from './scene/load';
import { Stage } from './scene/stage';
import { Story } from './story';
import { TitleView } from './scene/title';
import { listen } from './ui/input';
import { drawHud, drawOver, drawWon, el, lesson, show, showHud, warn } from './ui/screens';
import { drawResults } from './ui/results';
import { loadSettings, saveSettings } from './ui/settings';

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
const firstRide = Math.max(1, Math.floor(Number(query.get('ride')) || 1));
const rng = seeded(query.has('seed') ? Number(query.get('seed')) : crypto.getRandomValues(new Uint32Array(1))[0]);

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

function startRide(shift: Shift) {
  play?.dispose();
  endStory();
  stage.setMenu(false);
  title.sleep();
  show(null);
  showHud(true);
  drawHud(shift);
  play = new Play(stage, shift, rng, sound, settings, {
    blackout,
    lesson,
    warn,
    closeUp: (on) => document.body.classList.toggle('row', on),
    moving: (on) => el('hud').classList.toggle('moving', on),
    record: (turn) => {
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
    done: () => { settings.taught = true; void behindBlackout(() => startRide(new Shift(firstRide, rng))); },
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
  show('pause');
  sound.sleep();
}

function closePause() {
  show(null);
  sound.wake();
  if (story) story.paused = false;
  else play?.resume(performance.now());
}

function applySettings() {
  saveSettings(settings);
  document.body.classList.toggle('calm', settings.calm);
  stage.calm = settings.calm;
  sound.setMuted(settings.muted);
  el('mute-button').setAttribute('aria-pressed', String(!settings.muted));
  el<HTMLInputElement>('set-sound').checked = !settings.muted;
  el<HTMLInputElement>('set-calm').checked = settings.calm;
}

const click = (id: string, act: () => void) => el(id).addEventListener('click', () => { sound.tap(); act(); });
el('start').addEventListener('click', () => {
  sound.start();
  // Whoever asks for a certain ride is testing, and has no need of the story.
  if (settings.knowsStory || query.has('ride')) void behindBlackout(() => startRide(new Shift(firstRide, rng)));
  else startStory();
});
el('replay').addEventListener('click', () => { sound.start(); startStory(); });
click('skip', () => void behindBlackout(() => startRide(new Shift(firstRide, rng))));
stage.renderer.domElement.addEventListener('click', () => story?.next());
click('next', () => void behindBlackout(() => { const { shift } = play!; shift.nextRide(); startRide(shift); }));
click('again', () => void behindBlackout(() => { const { shift } = play!; shift.tryAgain(); startRide(shift); }));
click('over-quit', () => void behindBlackout(toTitle));
click('quit', () => { sound.wake(); void behindBlackout(toTitle); });
click('pause-button', () => openPause());
click('resume', closePause);
let settingsFrom: 'pause' | 'title' = 'pause';
const openSettings = (from: typeof settingsFrom) => { settingsFrom = from; show('settings'); };
click('open-settings', () => openSettings('pause'));
click('title-settings', () => openSettings('title'));
click('close-settings', () => show(settingsFrom));
click('mute-button', () => { settings.muted = !settings.muted; applySettings(); });
el('set-sound').addEventListener('change', (e) => { settings.muted = !(e.target as HTMLInputElement).checked; applySettings(); });
el('set-calm').addEventListener('change', (e) => { settings.calm = (e.target as HTMLInputElement).checked; applySettings(); });

for (const button of document.querySelectorAll<HTMLElement>('[data-open-results]')) {
  button.hidden = !research;
  button.addEventListener('click', async () => {
    const back = play ? 'over' : 'title';
    await drawResults(session, () => show(back));
    show('results');
  });
}

listen(stage, (which, at, input) => (story ? story.press(which) : play?.press(which, at, input)), () => (story ? !story.paused : !!play && !play.paused && !play.finished));
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat || changing) return;
  if (!el('settings').hidden) show(settingsFrom);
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
stage.renderer.setAnimationLoop((now) => {
  if (story) story.update(now);
  else if (play) { play.update(now); stage.render(now); } else { stage.menuFrame(now); title.render(now, settings.calm); }
});
loading.classList.add('done');
screenDoors(false);
