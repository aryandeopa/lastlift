import type { Sound } from './audio/sound';
import { IDLE_TURNS, LESSON_FLOORS, LESSONS, Light, MOTION, PLACE, TIMING, TRAVEL } from './config';
import type { InputType, TurnResult } from './data/record';
import { between, Rng } from './game/random';
import type { Answer } from './game/rules';
import type { Character, CharacterModel } from './game/schedule';
import type { Outcome, Shift } from './game/state';
import { Actor } from './scene/actor';
import type { Stage } from './scene/stage';

type Phase =
  | 'boarding' | 'opening' | 'handover' | 'cue' | 'walk'
  | 'letIn' | 'shut' | 'mistake' | 'closing' | 'riding' | 'won' | 'over';

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const nightness = (light: Light) => (light === 'night' ? 1 : 0);
const cheerful = (c: Character): CharacterModel =>
  c.kind === 'mutant' ? 'Mutant_happy' : c.model.includes('_man_') ? 'Human_man_happy' : 'Human_woman_happy';
const furious = (c: Character): CharacterModel =>
  c.kind === 'mutant' ? 'Mutant_angry' : c.model.includes('_man_') ? 'Human_man_angry' : 'Human_woman_angry';

export interface PlayEvents {
  /** The screen fades out so the ride can start again, then back in. */
  blackout(on: boolean): void;
  /** Lives, score or streak changed. */
  answered(outcome: Outcome): void;
  lesson(line: string | null): void;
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
  /** Set on the frame the guest is first drawn. Every reaction time counts from here. */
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
  private idleTurns = 0;
  private afterMistake = false;
  private afterPause = false;
  private passenger!: Actor;
  /** Made while the doors are shut and kept hidden until it is their turn. */
  private guest?: Actor;
  /** Let in on the floor before. Takes over once the earlier passenger is off. */
  private rider?: Actor;
  private leaver?: Actor;
  /** Shut out on the floor before, and carried up out of sight with it. */
  private leftBehind?: Actor;
  private landedAt = -Infinity;
  private crowd: Actor[] = [];
  private rideFrom: Light = 'day';
  private fighting = false;
  private pressed?: { which: Answer; at: number };

  constructor(
    private stage: Stage, readonly shift: Shift, private rng: Rng,
    private sound: Sound, private settings: { readonly calm: boolean }, private events: PlayEvents,
  ) {
    this.board(performance.now());
  }

  get ride() { return this.shift.ride; }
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
    if (this.phase === 'riding') this.sound.riding(true);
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
        s.setDoors(smooth(t));
        if (t >= 1) {
          if (this.ride.atGround) { this.enter('won', now, Infinity); this.events.won(); }
          else if (this.rider) this.enter('handover', now, TIMING.handover);
          else this.startCue(now);
        }
        break;
      case 'handover':
        if (t >= 1) { this.settleHandover(); this.startCue(now); }
        break;
      case 'cue':
        if (t >= 1) this.showGuest(now);
        break;
      case 'walk':
        if (t >= 1) this.finish(null, now, 'none');
        break;
      case 'letIn':
        if (t >= 1) { this.enter('closing', now, TIMING.doorsClose); this.sound.doors(false); }
        break;
      case 'shut':
        s.setDoors(1 - smooth(t * 1.6));
        if (t >= 1) this.startRiding(now);
        break;
      case 'closing':
        s.setDoors(1 - smooth(t));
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

    for (const which of ['letIn', 'shut'] as const) {
      s.setButton(which, this.pressed?.which === which ? 1 - smooth((now - this.pressed.at) / 260) : 0);
    }
    if (this.phase !== 'riding') this.settle(now);
    for (const a of this.everyone()) a.update(now);
  }

  dispose() {
    this.clearStage();
    this.stage.setShake(0);
    this.stage.setBob(0);
    this.stage.setAlarm(0, 0);
    this.events.moving(false);
    this.sound.riding(false);
    this.events.lesson(null);
  }

  private enter(phase: Phase, now: number, lasts: number) {
    this.phase = phase;
    this.since = now;
    this.lasts = lasts;
  }

  private everyone() {
    return new Set([this.passenger, this.guest, this.rider, this.leaver, this.leftBehind, ...this.crowd].filter((a) => a !== undefined));
  }

  private clearStage() {
    for (const a of this.everyone()) a.remove();
    this.guest = this.rider = this.leaver = this.leftBehind = undefined;
    this.crowd = [];
  }

  /** First floor of a ride: new passenger, doors shut, light already right. */
  private board(now: number) {
    this.clearStage();
    this.passenger = new Actor(this.stage, this.ride.turn.passenger, this.stage.passengerSpot, PLACE.passenger.rotY);
    this.prepareGuest();
    this.landedAt = -Infinity;
    this.stage.arrive(this.ride.turn.light);
    this.stage.blendLight(nightness(this.ride.turn.light));
    this.sound.ambience(this.ride.turn.light);
    this.stage.setDoors(0);
    const line = LESSONS[this.ride.number];
    this.events.lesson(line ?? null);
    this.enter('boarding', now, line ? TIMING.readLine : TIMING.settle);
  }

  private nextLight(): Light {
    return this.ride.atGround ? 'day' : this.ride.turn.light;
  }

  private prepareGuest() {
    this.guest?.remove();
    const [x, y] = PLACE.guestEnd;
    this.guest = new Actor(this.stage, this.ride.turn.guest, [x, y, this.stage.guestStartZ], 0);
    this.guest.root.visible = false;
    // Their place depends on the screen's shape, which may have changed since they took it.
    this.passenger.stand(this.stage.passengerSpot, PLACE.passenger.rotY);
  }

  /** If someone was let in on the last floor, the earlier passenger walks out now. */
  private openDoors(now: number) {
    this.enter('opening', now, TIMING.doorsOpen);
    this.cueFrom = now;
    this.sound.ding();
    this.sound.doors(true);
    if (this.ride.index >= LESSON_FLOORS) this.events.lesson(null);
    if (this.ride.atGround) return this.gather(now);
    if (!this.rider) return;
    this.leaver = this.passenger;
    this.passenger = this.rider;
    this.leaver.walk(PLACE.leaveTo, Math.PI + 0.7, now + 100, TIMING.leaveWalk, { via: PLACE.leaveVia });
    this.passenger.walk(this.stage.passengerSpot, PLACE.passenger.rotY, now + 380, 520);
  }

  private settleHandover() {
    this.leaver?.remove();
    this.leaver = this.rider = undefined;
    this.passenger.stand(this.stage.passengerSpot, PLACE.passenger.rotY);
  }

  private startCue(now: number) {
    this.enter('cue', now, between(this.rng, TIMING.cue));
  }

  private showGuest(now: number) {
    const guest = this.guest!, [x, y, endZ] = PLACE.guestEnd;
    // The screen may have turned since this guest was made.
    guest.stand([x, y, this.stage.guestStartZ], 0);
    guest.walk([x, y, endZ], 0, now, this.ride.walkTime, { steady: true });
    guest.root.visible = true;
    this.guestShownAt = now;
    this.worstFrame = 0;
    this.enter('walk', now, this.ride.walkTime);
  }

  private finish(given: Answer | null, at: number, input: InputType | 'none') {
    if (given === null && ++this.idleTurns >= IDLE_TURNS) {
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
      reactionTime: given ? ms : null, walkTime: this.ride.walkTime, cueTime: this.guestShownAt - this.cueFrom,
      passengerChanged: earlier?.answer === 'letIn',
      rulesAgree: (turn.passenger.mood === turn.guest.mood) === !mixed,
      afterMistake: this.afterMistake, afterPause: this.afterPause, worstFrame: this.worstFrame, input,
    };
    const outcome = this.shift.answer(given, ms);
    this.events.record({ ...record, correct: outcome.correct });
    this.events.answered(outcome);
    this.afterMistake = !outcome.correct;
    this.afterPause = false;

    guest.halt();
    if (!outcome.correct) {
      this.fighting = given === 'letIn' && turn.light === 'night' && mixed;
      if (this.fighting) this.startFight();
      this.sound.shake();
      return this.enter('mistake', at, TIMING.mistake + TIMING.mistakeFade);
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
    this.enter('shut', at, TIMING.result);
  }

  /** Two kinds shut in together at night: cross faces, nose to nose. Over in under a second. */
  private startFight() {
    const { left, right, turn } = PLACE.fight;
    const a = new Actor(this.stage, this.passenger.character, left, turn, furious(this.passenger.character));
    const b = new Actor(this.stage, this.guest!.character, right, -turn, furious(this.guest!.character));
    this.passenger.root.visible = this.guest!.root.visible = false;
    this.crowd = [a, b];
    this.stage.setDoors(0);
  }

  private showMistake(now: number) {
    const ms = now - this.since;
    const t = clamp(ms / TIMING.mistake);
    if (!this.settings.calm) {
      this.stage.setShake(Math.sin(now / 28) * MOTION.shake * (1 - t));
      // Smooth dips, from full light and back again, never a hard flash.
      this.stage.setAlarm(MOTION.dipDepth * Math.sin(Math.PI * MOTION.dips * t) ** 2, this.fighting ? 0.85 : 0);
    } else if (this.fighting) this.stage.setAlarm(0, 0.85);
    if (ms <= TIMING.mistake) return;
    this.stage.setShake(0);
    if (this.shift.over) {
      this.enter('over', now, Infinity);
      return this.events.over();
    }
    this.events.blackout(true);
    if (ms < TIMING.mistake + TIMING.mistakeFade) return;
    this.fighting = false;
    this.stage.setAlarm(0, 0);
    this.ride.restart();
    this.board(now);
    this.events.blackout(false);
  }

  private startRiding(now: number) {
    this.stage.setDoors(0);
    this.stage.easeLoad();
    this.leftBehind = this.guest;
    this.guest = undefined;
    if (!this.ride.atGround) this.prepareGuest();
    this.rideFrom = this.stage.light > 0.5 ? 'night' : 'day';
    const next = this.nextLight();
    this.events.moving(true);
    this.sound.passFloor();
    if (next !== this.rideFrom) {
      this.sound.lightChange(next);
      this.sound.ambience(next);
    }
    this.sound.riding(true);
    this.enter('riding', now, between(this.rng, TIMING.ride));
  }

  /** One floor down: the old lobby rises away, a stretch of shaft goes by, and the next lobby comes up from below. */
  private descend(now: number, t: number) {
    const s = this.stage, to = this.nextLight(), { calm } = this.settings;
    const risen = calm ? s.fadeAcross(t, this.rideFrom, to) : s.descend(smooth(t), this.rideFrom, to);
    if (risen === null) {
      this.leftBehind?.remove();
      this.leftBehind = undefined;
    } else if (this.leftBehind) this.leftBehind.root.position.y = risen;

    // The light turns as the wall goes past, in the middle of the ride.
    const fade = (now - this.since - this.lasts / 2) / TIMING.lightFade + 0.5;
    const from = nightness(this.rideFrom);
    s.blendLight(from + (nightness(to) - from) * smooth(fade));
    if (calm) return;

    // Light on your feet as it drops away, heavy as it slows.
    const weight = Math.sin(2 * Math.PI * t) * (t < 0.5 ? TRAVEL.lift : TRAVEL.land);
    const speed = Math.sin(Math.PI * t), ms = now - this.since;
    s.setBob(weight + speed * TRAVEL.rattle * Math.sin(ms / 23), speed * TRAVEL.rattle * 0.4 * Math.sin(ms / 61));
    for (const a of [this.passenger, this.rider]) a?.stretch(TRAVEL.stretch * Math.sin(2 * Math.PI * t));
  }

  /** A last small bounce once the lift is level. Always over before a guest can appear. */
  private settle(now: number) {
    const t = clamp((now - this.landedAt) / TRAVEL.landTime);
    const bounce = t < 1 && !this.settings.calm ? Math.sin(t * Math.PI * 2) * (1 - t) : 0;
    this.stage.setBob(-bounce * TRAVEL.land * 0.6);
    for (const a of [this.passenger, this.rider]) a?.stretch(-bounce * TRAVEL.stretch * 0.6);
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

  /** The guest who was on the way does not count. A new one comes after a fresh cue. */
  private discardTurn(now: number) {
    this.afterPause = true;
    if (this.phase === 'walk') {
      this.ride.redeal();
      this.prepareGuest();
    } else if (this.phase !== 'cue') return;
    this.cueFrom = now;
    this.startCue(now);
  }
}
