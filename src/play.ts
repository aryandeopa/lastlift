import type { Sound } from './audio/sound';
import { IDLE_TURNS, LESSON_RIDES, LESSONS, Light, MOTION, PLACE, ROW, REASONS, TIMING, TRAVEL } from './config';
import { TIMING_VERSION, type InputType, type TurnResult } from './data/record';
import { between, Rng } from './game/random';
import type { Answer } from './game/rules';
import type { Character, CharacterModel } from './game/schedule';
import { describe, levelOf } from './game/setup';
import type { Outcome, Shift } from './game/state';
import { Actor, enrage } from './scene/actor';
import type { Stage } from './scene/stage';

type Phase =
  | 'boarding' | 'opening' | 'walk'
  | 'letIn' | 'shut' | 'mistake' | 'closing' | 'riding' | 'won' | 'over';

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const nightness = (light: Light) => (light === 'night' ? 1 : 0);
const cheerful = (c: Character): CharacterModel =>
  c.kind === 'mutant' ? 'Mutant_happy' : c.model.includes('_man_') ? 'Human_man_happy' : 'Human_woman_happy';
const looking = (c: Character, mood: 'scared' | 'sad') => c.model.replace(/_[a-z]+$/, `_${mood}`) as CharacterModel;
/** What went wrong decides what is shown: a row in the lift, a guest shut out, or a guest caught in the gate. */
type Blunder = 'row' | 'shutOut' | 'tooSlow';

export interface PlayEvents {
  /** The screen fades out so the ride can start again, then back in. */
  blackout(on: boolean): void;
  /** Lives, score or streak changed. */
  answered(outcome: Outcome): void;
  lesson(line: string | null): void;
  /** A warning about what just went wrong. */
  warn(line: string | null): void;
  /** The camera is close on a row, so nothing should cover it. */
  closeUp(on: boolean): void;
  /** The lift started or stopped moving. */
  moving(on: boolean): void;
  /** Saved for the player's own device. */
  record(turn: TurnResult): void;
  /** Several turns in a row without a press. The play has already paused itself. */
  idle(): void;
  won(): void;
  over(): void;
}

/**
 * Runs one ride on the stage: which step of the turn it is, and what moves
 * during it. All times inside are game time, which stands still while paused.
 */
export class Play {
  phase: Phase = 'boarding';
  /**
   * Set on the frame the gate starts to open. The guest is put behind it and the buttons go live on that same frame,
   * and every reaction time counts from here. Until then the guest is not drawn at all, so neither is their shadow or reflection.
   */
  guestShownAt = 0;
  paused = false;
  private pausedAt = 0;
  /** Real time spent paused, taken off every clock reading. */
  private skipped = 0;
  private since = 0;
  private lasts = 0;
  private lastFrame = 0;
  private worstFrame = 0;
  private cueFrom = 0;
  private seenFrom = 0;
  private gateFrom = 0;
  private gateWas = 0;
  private shutsFrom = 0;
  private leaverGone = Infinity;
  private idleTurns = 0;
  private afterMistake = false;
  private afterPause = false;
  private passenger!: Actor;
  /** Made while the doors are shut, and not drawn until they open. */
  private guest?: Actor;
  /** Just let in. Takes over as the lift sets off, and the earlier passenger waits by the gate to get off. */
  private rider?: Actor;
  private leaver?: Actor;
  /** When the one getting off is clear of the gate, so it can shut. */
  private clearAt = -Infinity;
  /** Shut out on the floor before, and carried up out of sight with it. */
  private leftBehind?: Actor;
  private landedAt = -Infinity;
  private crowd: Actor[] = [];
  private rideFrom: Light = 'day';
  private blunder: Blunder = 'shutOut';
  /** Steps of the blunder's little scene that have already happened. */
  private shown = 0;
  private pressed?: { which: Answer; at: number };

  constructor(
    private stage: Stage, readonly shift: Shift, private rng: Rng,
    private sound: Sound, private settings: { readonly calm: boolean; readonly taught: boolean }, private events: PlayEvents,
  ) {
    this.board(performance.now());
  }

  get ride() { return this.shift.ride; }
  get setup() { return this.shift.setup; }
  get finished() { return this.phase === 'won' || this.phase === 'over'; }

  /** `realAt` must come from the input event, on the same clock as performance.now(). */
  press(which: Answer, realAt: number, input: InputType) {
    const at = realAt - this.skipped;
    if (this.paused || this.phase !== 'walk' || at < this.guestShownAt) return;
    this.pressed = { which, at };
    this.idleTurns = 0;
    // A press that lands after the guest reached the door is too late, even if that frame has not been drawn.
    if (at <= this.since + this.lasts) this.finish(which, at, input);
    else this.finish(null, at, 'none');
  }

  /** Stops everything where it is. A guest already on the way is thrown away, so nobody can pause to think. */
  pause(realNow: number) {
    if (this.paused || this.finished) return;
    this.paused = true;
    this.pausedAt = realNow;
    this.sound.riding(false);
  }

  resume(realNow: number) {
    if (!this.paused) return;
    this.paused = false;
    this.skipped += realNow - this.pausedAt;
    this.lastFrame = 0;
    this.discardTurn(this.pausedAt - (this.skipped - (realNow - this.pausedAt)));
    if (this.phase === 'riding' || (this.phase === 'mistake' && this.blunder === 'shutOut' && this.shown >= 2)) this.sound.riding(true);
  }

  update(realNow: number) {
    if (this.paused) return;
    let now = realNow - this.skipped;
    const gap = this.lastFrame ? now - this.lastFrame : 0;
    if (gap > TIMING.stalledFrame) {
      // The tab was asleep without telling us. Treat it as a pause.
      this.skipped += gap;
      now -= gap;
      this.discardTurn(now);
    } else if (this.phase === 'walk') this.worstFrame = Math.max(this.worstFrame, gap);
    this.lastFrame = now;

    const t = (now - this.since) / this.lasts;
    const s = this.stage;
    switch (this.phase) {
      case 'boarding':
        if (t >= 1) this.openDoors(now);
        break;
      case 'opening':
        if (t >= 1) { this.enter('won', now, Infinity); this.events.won(); }
        break;
      case 'walk':
        if (t >= 1) this.finish(null, now, 'none');
        break;
      case 'letIn':
        if (t >= 1) { this.enter('closing', now, TIMING.doorsClose); this.sound.doors(false); }
        break;
      case 'shut':
        s.setDoors(this.gateWas * (1 - smooth(((now - this.shutsFrom) / TIMING.result) * 1.6)));
        if (t >= 1) this.startRiding(now);
        break;
      case 'closing':
        s.setDoors(this.gateWas * (1 - smooth(t)));
        if (t >= 1) this.startRiding(now);
        break;
      case 'riding': {
        this.descend(now, clamp(t));
        if (t >= 1) {
          s.arrive(this.nextLight());
          s.blendLight(nightness(this.nextLight()));
          this.sound.riding(false);
          this.sound.land();
          this.landedAt = now;
          this.events.moving(false);
          this.openDoors(now);
        }
        break;
      }
      case 'mistake':
        this.showMistake(now);
        break;
    }

    // The gate keeps opening whatever the guest and the player are up to.
    if (['opening', 'walk', 'letIn', 'won'].includes(this.phase)) {
      s.setDoors(smooth((now - this.gateFrom) / this.setup.gateOpen));
    }
    if (this.leaver && this.phase !== 'riding' && now >= this.leaverGone) { this.leaver.remove(); this.leaver = undefined; }
    for (const which of ['letIn', 'shut'] as const) {
      s.setButton(which, this.pressed?.which === which ? 1 - smooth((now - this.pressed.at) / 260) : 0);
    }
    if (this.phase !== 'riding' && !(this.phase === 'mistake' && this.blunder === 'shutOut')) this.settle(now);
    for (const a of this.everyone()) a.update(now);
  }

  dispose() {
    this.clearStage();
    this.stage.setShake(0);
    this.stage.setBob(0);
    this.stage.setAlarm(0, 0);
    this.stage.setRow(0);
    this.events.closeUp(false);
    this.events.moving(false);
    this.sound.riding(false);
    this.events.lesson(null);
    this.events.warn(null);
  }

  private enter(phase: Phase, now: number, lasts: number) {
    this.phase = phase;
    this.since = now;
    this.lasts = lasts;
    this.gateWas = this.stage.doors;
    this.shutsFrom = Math.max(now, this.clearAt);
  }

  private everyone() {
    return new Set([this.passenger, this.guest, this.rider, this.leaver, this.leftBehind, ...this.crowd].filter((a) => a !== undefined));
  }

  private clearStage() {
    for (const a of this.everyone()) a.remove();
    this.guest = this.rider = this.leaver = this.leftBehind = undefined;
    this.crowd = [];
    this.clearAt = -Infinity;
  }

  /** First floor of a ride: new passenger, doors shut, light already right. */
  private board(now: number) {
    this.clearStage();
    this.passenger = new Actor(this.stage, this.ride.turn.passenger, this.stage.passengerSpot, PLACE.passenger.rotY);
    this.prepareGuest();
    this.landedAt = -Infinity;
    this.cueFrom = now;
    this.stage.arrive(this.ride.turn.light);
    this.stage.blendLight(nightness(this.ride.turn.light));
    this.sound.ambience(this.ride.turn.light);
    this.stage.setDoors(0);
    // Only for those who skipped the guided tries. Everyone else goes straight into the game.
    this.enter('boarding', now, this.teach() ? TIMING.readLine : TIMING.settle);
  }

  /** Shows the rule for the floor ahead, if this player still needs it. */
  private teach() {
    const { tips } = this.setup, wanted = tips === 'always' || (tips === 'first' && !this.settings.taught && this.ride.number <= LESSON_RIDES);
    const needed = wanted && !this.ride.atGround;
    this.events.lesson(needed ? LESSONS[this.nextLight()] : null);
    return needed;
  }

  private nextLight(): Light {
    return this.ride.atGround ? 'day' : this.ride.turn.light;
  }

  private prepareGuest() {
    this.guest?.remove();
    const [x, y] = PLACE.guestEnd;
    this.guest = new Actor(this.stage, this.ride.turn.guest, [x, y, this.stage.guestStartZ], 0);
    // Hidden until the gate opens, whatever can be seen of the lobby past its solid middle.
    this.guest.root.visible = false;
    // Their place depends on the screen's shape, which may have changed since they took it.
    this.passenger.stand(this.stage.passengerSpot, PLACE.passenger.rotY);
  }

  /** The gate parts and the guest behind it sets off. If someone was let in on the last floor, the earlier passenger walks out now. */
  private openDoors(now: number) {
    this.gateFrom = now;
    this.sound.ding();
    this.sound.doors(true);
    if (this.ride.atGround) {
      this.enter('opening', now, this.setup.gateOpen);
      return this.gather(now);
    }
    this.passenger.stand(this.stage.passengerSpot, PLACE.passenger.rotY);
    if (this.leaver) {
      const { after, walk, clear } = TIMING.leave;
      this.leaver.walk(PLACE.leaveTo, Math.PI + 0.7, now + after, walk, { via: PLACE.leaveVia });
      this.clearAt = now + clear;
      this.leaverGone = now + after + walk;
    }
    this.sendGuest(now);
  }

  /** Whoever was just let in takes the passenger's place, and the earlier one goes to stand by the gate. Out of the guest's way before it opens. */
  private swapPlaces(now: number) {
    if (!this.rider) return;
    this.leaver = this.passenger;
    this.passenger = this.rider;
    this.rider = undefined;
    this.leaver.walk(PLACE.nextOff.pos, PLACE.nextOff.rotY, now, TIMING.swap * 0.8);
    this.passenger.walk(this.stage.passengerSpot, PLACE.passenger.rotY, now + TIMING.swap * 0.2, TIMING.swap * 0.8);
  }

  /** The guest sets off, and can be answered from this frame on. */
  private sendGuest(now: number) {
    const guest = this.guest!, [x, y, endZ] = PLACE.guestEnd;
    // The screen may have turned since this guest was made.
    guest.stand([x, y, this.stage.guestStartZ], 0);
    guest.walk([x, y, endZ], 0, now, this.ride.walkTime, { steady: true, run: this.setup.run && this.setup.walkTime === null });
    guest.root.visible = true;
    this.seenFrom = this.guestShownAt = now;
    this.worstFrame = 0;
    this.enter('walk', now, this.ride.walkTime);
  }

  private finish(given: Answer | null, at: number, input: InputType | 'none') {
    if (given === null && ++this.idleTurns >= IDLE_TURNS && this.setup.idleCheck) {
      // Nobody seems to be playing, so this turn is dropped instead of costing another life.
      this.idleTurns = 0;
      this.pause(at + this.skipped);
      return this.events.idle();
    }
    const guest = this.guest!, turn = this.ride.turn;
    const mixed = turn.passenger.kind !== turn.guest.kind;
    const ms = at - this.guestShownAt;
    const earlier = this.ride.turns[this.ride.index - 1];
    const record: Omit<TurnResult, 'correct'> = {
      ride: this.ride.number, floor: turn.floor, light: turn.light, switched: turn.switched,
      switchDirection: !turn.switched ? '' : turn.light === 'night' ? 'day-to-night' : 'night-to-day',
      passengerMood: turn.passenger.mood, passengerKind: turn.passenger.kind,
      guestMood: turn.guest.mood, guestKind: turn.guest.kind, guestModel: turn.guest.model,
      hoodie: turn.guest.kind === 'mutant' ? turn.guest.hoodie : '',
      correctAnswer: turn.answer, playerAnswer: given ?? 'none',
      reactionTime: given ? ms : null, walkTime: this.ride.walkTime, cueTime: this.guestShownAt - this.cueFrom, previewTime: this.guestShownAt - this.seenFrom, timingVersion: TIMING_VERSION,
      passengerChanged: earlier?.answer === 'letIn',
      rulesAgree: (turn.passenger.mood === turn.guest.mood) === !mixed,
      afterMistake: this.afterMistake, afterPause: this.afterPause, worstFrame: this.worstFrame, input,
      difficulty: levelOf(this.setup), setup: describe(this.setup),
    };
    const outcome = this.shift.answer(given, ms);
    this.events.record({ ...record, correct: outcome.correct });
    this.events.answered(outcome);
    this.afterMistake = !outcome.correct;
    this.afterPause = false;

    guest.halt();
    if (!outcome.correct) {
      this.blunder = given === 'letIn' ? 'row' : given === 'shut' ? 'shutOut' : 'tooSlow';
      this.shown = 0;
      if (this.setup.shortMistakes) return this.enter('mistake', at, TIMING.shortMistake + TIMING.mistakeFade);
      const scene = {
        row: TIMING.stepIn + TIMING.doorsClose + TIMING.row, shutOut: TIMING.shutOut.lasts, tooSlow: TIMING.squish.lasts,
      }[this.blunder];
      if (this.blunder === 'row') guest.walk(PLACE.rider.pos, PLACE.rider.rotY, at, TIMING.stepIn);
      return this.enter('mistake', at, scene + TIMING.mistakeFade);
    }
    if (outcome.lifeGained) this.sound.bonus();
    if (given === 'letIn') {
      guest.walk(PLACE.rider.pos, PLACE.rider.rotY, at, TIMING.stepIn);
      this.rider = guest;
      this.guest = undefined;
      this.sound.chime();
      return this.enter('letIn', at, TIMING.result);
    }
    const { x, z } = guest.root.position;
    if (z > PLACE.behindDoorsZ) guest.walk([x, 0, PLACE.behindDoorsZ], 0, at, 140);
    this.sound.thud();
    // A very quick press waits for whoever is still stepping out of the gate.
    this.enter('shut', at, TIMING.result + Math.max(0, this.clearAt - at));
  }

  /** Says which rule was broken. Only the rule that counts in this light is ever mentioned. */
  private reason() {
    const { light, passenger, guest } = this.ride.turn, day = light === 'day';
    if (this.blunder === 'tooSlow') return REASONS.tooSlow;
    if (this.blunder === 'row') return day ? REASONS.clash(passenger.mood, guest.mood) : REASONS.feud;
    return day ? REASONS.sameMood(guest.mood) : REASONS.sameKind(guest.kind);
  }

  /** Runs a step of the scene the first time its moment comes. */
  private once(step: number, act: () => void) {
    if (this.shown >= step) return;
    this.shown = step;
    act();
  }

  private showMistake(now: number) {
    const ms = now - this.since, scene = this.lasts - TIMING.mistakeFade;
    if (ms <= scene) {
      if (this.setup.shortMistakes) this.showBriefly(now);
      else if (this.blunder === 'row') this.showRow(now, ms);
      else if (this.blunder === 'tooSlow') this.showSquish(now, ms);
      else this.showShutOut(now, ms);
      return;
    }
    this.stage.setShake(0);
    this.stage.setBob(0);
    this.sound.riding(false);
    if (this.shift.over) {
      this.enter('over', now, Infinity);
      this.events.warn(null);
      return this.events.over();
    }
    this.events.blackout(true);
    if (ms < this.lasts) return;
    this.stage.setAlarm(0, 0);
    this.stage.setRow(0);
    this.events.closeUp(false);
    this.events.moving(false);
    this.events.warn(null);
    this.ride.restart();
    this.board(now);
    this.events.blackout(false);
  }

  /** Shakes the view, with two smooth dips of the lights. Never a hard flash, and never more than two. */
  private rattle(now: number, ms: number, lasts: number, red: number, by = MOTION.shake) {
    if (this.settings.calm) return this.stage.setAlarm(0, red);
    this.stage.setShake(Math.sin(now / 28) * by * (1 - clamp(ms / lasts)));
    this.stage.setAlarm(MOTION.dipDepth * Math.sin(Math.PI * MOTION.dips * clamp(ms / TIMING.mistake)) ** 2, red);
  }

  /** Dev mode, for getting through many turns: the gate shuts and a line says why. */
  private showBriefly(now: number) {
    this.once(1, () => {
      const { x, z } = this.guest!.root.position;
      if (z > PLACE.behindDoorsZ) this.guest!.walk([x, 0, PLACE.behindDoorsZ], 0, now, 140);
      this.sound.doors(false);
      this.sound.thud();
      this.events.warn(this.reason());
    });
    this.stage.setDoors(this.gateWas * (1 - smooth((now - this.shutsFrom) / TIMING.doorsClose)));
  }

  /** The wrong guest: in they come, the gate shuts behind them, and then they see each other. */
  private showRow(now: number, ms: number) {
    const s = this.stage, { stepIn, doorsClose, row } = TIMING;
    if (ms < stepIn) {
      s.setDoors(smooth((now - this.gateFrom) / this.setup.gateOpen));
      this.gateWas = s.doors;
      return;
    }
    this.once(1, () => this.sound.doors(false));
    s.setDoors(this.gateWas * (1 - smooth((ms - stepIn) / doorsClose)));
    const since = ms - stepIn - doorsClose;
    if (since < 0) return;
    this.once(2, () => {
      const { turn } = PLACE.fight, [left, right] = s.rowSpots;
      this.events.closeUp(true);
      this.events.warn(this.reason());
      this.passenger = enrage(s, this.passenger, left, turn, now);
      this.guest = enrage(s, this.guest!, right, -turn, now);
      this.sound.shake();
    });
    const near = smooth(since / ROW.shot.ms);
    s.setRow(near, this.settings.calm ? 0.55 : since / 1000, this.settings.calm ? 0 : near);
    this.rattle(now, since, row, ROW.red * near, ROW.shake);
  }

  /** The right guest left behind: they grab the gate and hold it apart, and the lift sinks away from them in red light. */
  private showShutOut(now: number, ms: number) {
    const s = this.stage, { calm } = this.settings, { reach, leaves, lasts } = TIMING.shutOut, { light } = this.ride.turn;
    this.once(1, () => {
      const old = this.guest!, { x, z } = old.root.position;
      this.guest = new Actor(s, old.character, [x, 0, z], 0, looking(old.character, 'sad'));
      old.remove();
      const [, , near] = PLACE.clinging;
      // Close by already, they only have to straighten up.
      this.guest.walk(PLACE.clinging, 0, now, Math.max(150, Math.min(1, Math.abs(near - z) / 1.6) * reach));
      this.sound.doors(false);
      this.sound.shake();
      this.events.closeUp(true);
      this.events.warn(this.reason());
    });
    const guest = this.guest!, gone = clamp((ms - leaves) / (lasts - leaves));
    // Their hands stop the gate, so their face shows between its leaves. Once they are carried out of reach it shuts.
    const shut = smooth((now - this.shutsFrom) / TIMING.doorsClose);
    s.setDoors((this.gateWas + (PLACE.heldOpen - this.gateWas) * shut) * (1 - smooth((gone - 0.55) / 0.35)));
    this.rattle(now, ms, TIMING.mistake, smooth(ms / 350));
    guest.cling(smooth((ms - reach * 0.7) / 260) * (1 - 0.35 * smooth(gone * 2.5)), smooth(gone * 1.8));
    if (ms < leaves) return;
    this.once(2, () => {
      this.sound.passFloor();
      this.sound.riding(true);
      this.sound.despair();
      this.events.moving(true);
    });
    // Only as far as the bare wall below their floor.
    const eased = gone * gone * (2 - gone);
    if (calm) s.fadeAcross(gone * 0.5, light, light);
    else {
      guest.root.position.y = s.descend((eased * TRAVEL.swapAt * 0.98) / TRAVEL.floorHeight, light, light).up;
      s.setBob(TRAVEL.lift * Math.sin(Math.PI * gone) + TRAVEL.rattle * gone * Math.sin(ms / 23));
    }
  }

  /** Nobody chose: the gate closes on the guest, who comes out thin, surprised and perfectly fine. */
  private showSquish(now: number, ms: number) {
    const s = this.stage, { calm } = this.settings, { into, shutBy, popAt, outBy, lasts } = TIMING.squish, { pos, thin, gap, out } = PLACE.caught;
    this.once(1, () => {
      const old = this.guest!, { x, z } = old.root.position;
      this.guest = new Actor(s, old.character, [x, 0, z], 0, looking(old.character, 'scared'));
      old.remove();
      this.guest.walk(pos, 0, now, into);
      this.sound.doors(false);
      this.events.warn(REASONS.tooSlow);
    });
    const guest = this.guest!, least = calm ? 0.7 : thin, held = calm ? 0.27 : gap;
    if (ms < popAt) {
      // The leaves meet the guest's sides, and the guest gives way.
      const shut = clamp((ms - into * 0.6) / (shutBy - into * 0.6)), open = this.gateWas + (held - this.gateWas) * shut * shut;
      const wobble = calm || ms < shutBy ? 0 : Math.sin((ms - shutBy) / 42) * 0.11 * Math.exp(-(ms - shutBy) / 210);
      s.setDoors(open + wobble * 0.35);
      guest.squeeze(Math.min(1, Math.max(least, open / (held / least))) + wobble);
      if (ms >= shutBy) this.once(2, () => this.sound.squish());
      s.setShake(calm || ms < shutBy ? 0 : Math.sin(now / 28) * MOTION.shake * Math.max(0, 1 - (ms - shutBy) / 350));
      return;
    }
    this.once(3, () => { this.sound.pop(); guest.walk(out, 0, now, outBy - popAt); });
    s.setShake(0);
    const free = ms - popAt, spring = calm ? 1 - (1 - least) * (1 - smooth(free / 300)) : 1 - (1 - least) * Math.cos(free / 62) * Math.exp(-free / 130);
    guest.squeeze(spring);
    if (!calm) guest.root.position.y = Math.sin(Math.PI * clamp(free / (outBy - popAt))) * 0.22;
    // Wide enough to let them out, then shut for good.
    s.setDoors(ms < outBy ? held + (0.62 - held) * smooth(free / 130) : 0.62 * (1 - smooth((ms - outBy) / Math.min(350, lasts - outBy))));
  }

  private startRiding(now: number) {
    this.stage.setDoors(0);
    this.stage.easeLoad();
    this.leftBehind = this.guest;
    this.guest = undefined;
    if (!this.ride.atGround) { this.prepareGuest(); this.swapPlaces(now); }
    this.rideFrom = this.stage.light > 0.5 ? 'night' : 'day';
    const next = this.nextLight();
    this.teach();
    this.events.moving(true);
    this.sound.passFloor();
    if (next !== this.rideFrom) {
      this.sound.lightChange(next);
      this.sound.ambience(next);
    }
    this.sound.riding(true);
    this.enter('riding', now, this.setup.rideTime ?? between(this.rng, TIMING.ride));
    this.cueFrom = now + this.lasts / 2;
  }

  /** One floor down: the old lobby rises away, a stretch of shaft goes by, and the next lobby comes up from below. */
  private descend(now: number, t: number) {
    const s = this.stage, to = this.nextLight(), { calm } = this.settings;
    const { old, up } = calm ? s.fadeAcross(t, this.rideFrom, to) : s.descend(smooth(t), this.rideFrom, to);
    if (old) {
      if (this.leftBehind) this.leftBehind.root.position.y = up;
    } else {
      this.leftBehind?.remove();
      this.leftBehind = undefined;
    }

    // The light turns as the wall goes past, in the middle of the ride.
    const fade = (now - this.since - this.lasts / 2) / Math.min(this.setup.lightFade, this.lasts) + 0.5;
    const from = nightness(this.rideFrom);
    s.blendLight(from + (nightness(to) - from) * smooth(fade));
    if (calm) return;

    // Light on your feet as it drops away, heavy as it slows.
    const weight = Math.sin(2 * Math.PI * t) * (t < 0.5 ? TRAVEL.lift : TRAVEL.land);
    const speed = Math.sin(Math.PI * t), ms = now - this.since;
    s.setBob(weight + speed * TRAVEL.rattle * Math.sin(ms / 23), speed * TRAVEL.rattle * 0.4 * Math.sin(ms / 61));
    for (const a of [this.passenger, this.rider, this.leaver]) a?.brace(TRAVEL.brace * Math.max(0, -Math.sin(2 * Math.PI * t)));
  }

  /** A last small bounce once the lift is level, as the gate opens. */
  private settle(now: number) {
    const t = clamp((now - this.landedAt) / TRAVEL.landTime);
    const bounce = t < 1 && !this.settings.calm ? Math.sin(t * Math.PI * 2) * (1 - t) : 0;
    this.stage.setBob(-bounce * TRAVEL.land * 0.6);
    for (const a of [this.passenger, this.rider, this.leaver]) a?.brace(Math.max(0, bounce) * TRAVEL.brace * 0.8);
  }

  /** Ground floor: everyone who rode down is all smiles. Whoever is still inside walks out to join them. */
  private gather(now: number) {
    const inside = [this.passenger, this.rider].filter((a) => a !== undefined);
    const look = (c: Character) => (c.kind === 'mutant' ? c.hoodie : c.model.split('_')[1]);
    const seen = new Set(inside.map((a) => look(a.character)));
    const waiting = this.ride.delivered.filter((c) => !seen.has(look(c)) && seen.add(look(c)));

    this.crowd = inside.map((a, i) => {
      const { x, z } = a.root.position;
      const happy = new Actor(this.stage, a.character, [x, 0, z], a.root.rotation.y, cheerful(a.character));
      happy.walk(PLACE.cheerFront[i], 0, now + 250 + i * 150, 900, { via: [PLACE.cheerFront[i][0] * 0.6, 0, 0.5] });
      happy.cheer(i, now + 1300);
      a.remove();
      return happy;
    });
    this.passenger = this.crowd[0];
    this.rider = undefined;
    waiting.slice(-PLACE.cheerBack.length).forEach((c, i) => {
      const actor = new Actor(this.stage, c, PLACE.cheerBack[i], 0, cheerful(c));
      actor.cheer(i + 2, now);
      this.crowd.push(actor);
    });
    this.sound.cheer();
  }

  /** A guest who was already in view does not count. The gate shuts, and someone else is there when it opens. */
  private discardTurn(now: number) {
    this.afterPause = true;
    if (this.phase !== 'walk') return;
    this.leaver?.remove();
    this.leaver = undefined;
    this.clearAt = -Infinity;
    this.ride.redeal();
    this.prepareGuest();
    this.cueFrom = now;
    this.stage.setDoors(0);
    this.enter('boarding', now, TIMING.settle);
  }
}
