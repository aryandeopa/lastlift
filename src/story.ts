import type { Sound } from './audio/sound';
import { COLORS, Light, MOTION, PLACE, ROW, STORY, TIMING, TRAVEL } from './config';
import { correctAnswer, type Answer, type Kind, type Mood } from './game/rules';
import type { Character, CharacterModel } from './game/schedule';
import { Actor, enrage } from './scene/actor';
import type { Stage } from './scene/stage';
import type { TitleView } from './scene/title';

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const nightness = (light: Light) => (light === 'night' ? 1 : 0);

function person(body: 'Human_man' | 'Human_woman' | 'Mutant', mood: Mood, hoodie: string = COLORS.hoodies[0]): Character {
  const kind: Kind = body === 'Mutant' ? 'mutant' : 'human';
  return { kind, mood, model: `${body}_${mood}` as CharacterModel, hoodie };
}

export interface StoryEvents {
  /** A line to read, or null to clear it. `tone` is 'hotel' or 'story' for the tale, depending on the view behind it, and 'try' for something to do. */
  say(line: string | null, tone: 'hotel' | 'story' | 'try'): void;
  /** Shows the two answer buttons. `hint` is the one to point at after a wrong press. */
  ask(on: boolean, hint?: Answer): void;
  blackout(on: boolean): void;
  done(): void;
}

/**
 * The opening: who lives here, what the job is, and one slow try at each rule.
 * Nothing here is timed, scored or saved. It is one long script that waits on
 * its own clock, so pausing is just not calling `update`.
 */
export class Story {
  private now = 0;
  private lastReal = 0;
  private over = false;
  private waiting: { at: number; done: () => void }[] = [];
  /** Runs every frame until it says it is finished. */
  private moving = new Set<(now: number) => void>();
  private skipLine?: () => void;
  private answer?: (which: Answer) => void;
  private inHotel = true;
  private push = 0;
  private actors = new Set<Actor>();
  private passenger!: Actor;
  /** Just let in. */
  private rider?: Actor;
  /** Getting off at the next floor. */
  private leaver?: Actor;
  /** Ends once the gate is open and anyone getting off is clear of it. */
  private opened: Promise<unknown> = Promise.resolve();
  private light: Light = 'day';
  paused = false;

  constructor(
    private stage: Stage, private title: TitleView, private sound: Sound,
    private settings: { readonly calm: boolean }, private events: StoryEvents,
  ) {
    void this.tell();
  }

  /** A press on Let in or Shut. Ignored unless the story is asking. */
  press(which: Answer) {
    if (!this.paused) this.answer?.(which);
  }

  /** A tap anywhere else moves on from the line being read. */
  next() {
    if (!this.paused) this.skipLine?.();
  }

  update(real: number) {
    const gap = this.lastReal ? Math.min(100, real - this.lastReal) : 0;
    this.lastReal = real;
    if (!this.paused && !this.over) {
      this.now += gap;
      for (const w of this.waiting.filter((w) => w.at <= this.now)) {
        this.waiting.splice(this.waiting.indexOf(w), 1);
        w.done();
      }
      for (const m of [...this.moving]) m(this.now);
      for (const a of this.actors) a.update(this.now);
    }
    if (this.inHotel) { this.stage.menuFrame(real); this.title.render(real, this.settings.calm, this.push); } else this.stage.render(real);
  }

  dispose() {
    this.over = true;
    this.waiting = [];
    this.moving.clear();
    for (const a of this.actors) a.remove();
    this.actors.clear();
    this.events.say(null, 'story');
    this.events.ask(false);
    this.stage.setAlarm(0, 0);
    this.stage.setRow(0);
    this.stage.setShake(0);
    this.stage.setBob(0);
    this.sound.riding(false);
  }

  // The script. After `dispose` none of these waits ever ends, so the rest never runs.

  private async tell() {
    const { say } = this.events;
    // One roof.
    this.sound.ambience('day');
    void this.during(STORY.pushIn, (t) => { this.push = this.settings.calm ? 0.6 : smooth(t); });
    await this.read('Welcome to the strangest hotel in town. Humans and mutants live here together!', 'hotel');
    await this.read('You run its tiny lift. On every floor, someone new wants to get in.', 'hotel');
    await this.read('But put the wrong two together, and they will fight!', 'hotel');

    // By day.
    await this.dark(() => {
      this.inHotel = false;
      this.stage.setMenu(false);
      this.set('day', person('Human_man', 'happy'));
    });
    let guest = this.lobby(person('Mutant', 'happy', COLORS.hoodies[1]));
    await this.read('By day, watch their moods. Nothing annoys a sad guest more than a happy one.');
    await this.read('Stuck in a tiny lift, they soon lose their temper. So by day, only let in the same mood.');
    await this.open(guest);
    await this.ask('Two happy faces. Same mood! Press Let in.', 'letIn', guest);
    guest = await this.ride('day', person('Mutant', 'sad'));
    await this.open(guest);
    await this.ask('One happy, one sad. That’s trouble! Press Shut.', 'shut', guest);

    // Night falls on the way down.
    say('Uh-oh. It’s getting dark, and at night the rule changes…', 'story');
    guest = await this.ride('night', person('Human_woman', 'happy'), guest);
    await this.read('Humans and mutants are old enemies. By day they forget. At night, they remember!');
    await this.open(guest);
    await this.stepIn(guest);
    await this.shutGate();
    await this.fight(guest);

    // By night.
    await this.dark(() => this.set('night', person('Mutant', 'happy', COLORS.hoodies[1])));
    guest = this.lobby(person('Mutant', 'sad'));
    await this.read('So at night, forget moods. Humans ride with humans. Mutants ride with mutants.');
    await this.open(guest);
    await this.ask('Two mutants! At night, their moods don’t matter. Press Let in.', 'letIn', guest);
    guest = await this.ride('night', person('Human_man', 'sad'));
    await this.open(guest);
    await this.ask('Both sad, but one human and one mutant. They would fight! Press Shut.', 'shut', guest);
    await this.shutGate();
    await this.read('Remember. Day: same mood. Night: humans with humans, mutants with mutants.');
    await this.read('The lift is yours! Press a button before the guest reaches the gate. Good luck!');
    this.events.done();
  }

  // What the script is made of.

  private rest(ms: number) {
    return new Promise<void>((done) => this.waiting.push({ at: this.now + ms, done }));
  }

  /** Moves something for a while. The promise ends when it does. */
  private during(ms: number, move: (t: number) => void) {
    const from = this.now;
    return new Promise<void>((done) => {
      const step = (now: number) => {
        const t = clamp((now - from) / ms);
        move(t);
        if (t >= 1) { this.moving.delete(step); done(); }
      };
      this.moving.add(step);
    });
  }

  /** Long enough to read comfortably, or until a tap. */
  private async read(line: string, tone: 'hotel' | 'story' = 'story') {
    this.events.say(line, tone);
    await Promise.race([
      this.rest(STORY.read.start + line.split(' ').length * STORY.read.perWord),
      new Promise<void>((done) => { this.skipLine = done; }),
    ]);
    this.skipLine = undefined;
  }

  private async dark(change: () => void) {
    this.events.blackout(true);
    await this.rest(TIMING.screenFade + 40);
    this.events.say(null, 'story');
    change();
    this.events.blackout(false);
    await this.rest(TIMING.screenFade);
  }

  private add(c: Character, at: [number, number, number], turn: number, model = c.model) {
    const a = new Actor(this.stage, c, at, turn, model);
    this.actors.add(a);
    return a;
  }

  private drop(a: Actor | undefined) {
    if (a && this.actors.delete(a)) a.remove();
  }

  /** An empty lift with one passenger, gate shut. */
  private set(light: Light, passenger: Character) {
    for (const a of [...this.actors]) this.drop(a);
    this.light = light;
    this.stage.setAlarm(0, 0);
    this.stage.setRow(0);
    this.stage.arrive(light);
    this.stage.blendLight(nightness(light));
    this.stage.setDoors(0);
    this.sound.ambience(light);
    this.passenger = this.add(passenger, this.stage.passengerSpot, PLACE.passenger.rotY);
  }

  /** Someone waiting outside, not drawn until the gate opens. */
  private lobby(c: Character) {
    const [x, y] = PLACE.guestEnd;
    const guest = this.add(c, [x, y, this.stage.guestStartZ], 0);
    guest.root.visible = false;
    return guest;
  }

  /** The gate opens and the guest walks up to it. An earlier passenger gets off meanwhile. */
  private async open(guest: Actor) {
    this.sound.ding();
    this.sound.doors(true);
    const off = this.leaver, { after, walk, clear } = TIMING.leave;
    this.leaver = undefined;
    this.opened = Promise.all([this.during(TIMING.doorsOpen, (t) => this.stage.setDoors(smooth(t))), off && this.rest(clear)]);
    if (off) {
      off.walk(PLACE.leaveTo, Math.PI + 0.7, this.now + after, walk, { via: PLACE.leaveVia });
      void this.rest(after + walk).then(() => this.drop(off));
    }
    guest.root.visible = true;
    guest.walk(PLACE.guestEnd, 0, this.now, STORY.walk, { steady: true });
  }

  /** One guided answer. There is no clock and no penalty: a wrong press only gets a nudge. */
  private async ask(line: string, right: Answer, guest: Actor) {
    if (right !== correctAnswer(this.light, this.passenger.character, guest.character)) throw new Error('The story teaches the wrong rule');
    this.events.say(line, 'try');
    this.events.ask(true);
    await new Promise<void>((done) => {
      this.answer = (which) => {
        void this.during(260, (t) => this.stage.setButton(which, 1 - smooth(t)));
        if (which === right) return done();
        this.sound.thud();
        this.events.ask(true, right);
      };
    });
    this.answer = undefined;
    this.events.ask(false);
    this.events.say(null, 'try');
    if (right === 'letIn') { this.sound.chime(); await this.stepIn(guest); this.rider = guest; } else {
      guest.halt();
      if (guest.root.position.z > PLACE.behindDoorsZ) guest.walk([guest.root.position.x, 0, PLACE.behindDoorsZ], 0, this.now, 140);
      this.sound.thud();
    }
  }

  private async stepIn(guest: Actor) {
    guest.walk(PLACE.rider.pos, PLACE.rider.rotY, this.now, TIMING.stepIn);
    await this.rest(TIMING.stepIn);
  }

  private async shutGate() {
    await this.opened;
    this.sound.doors(false);
    const was = this.stage.doors;
    await this.during(TIMING.doorsClose, (t) => this.stage.setDoors(was * (1 - smooth(t))));
  }

  /** Down one floor, to where the next guest is standing. `behind` is whoever was shut out. */
  private async ride(to: Light, next: Character, behind?: Actor) {
    await this.shutGate();
    const from = this.light, { calm } = this.settings, guest = this.lobby(next);
    if (this.rider) {
      this.leaver = this.passenger;
      this.passenger = this.rider;
      this.rider = undefined;
      this.leaver.walk(PLACE.nextOff.pos, PLACE.nextOff.rotY, this.now, TIMING.swap * 0.8);
      this.passenger.walk(this.stage.passengerSpot, PLACE.passenger.rotY, this.now + TIMING.swap * 0.2, TIMING.swap * 0.8);
    }
    this.sound.passFloor();
    this.sound.riding(true);
    if (to !== from) { this.sound.lightChange(to); this.sound.ambience(to); }
    await this.during(to === from ? STORY.ride : STORY.nightfall, (t) => {
      const { old, up } = calm ? this.stage.fadeAcross(t, from, to) : this.stage.descend(smooth(t), from, to);
      if (!old) this.drop(behind);
      else if (behind) behind.root.position.y = up;
      this.stage.blendLight(nightness(from) + (nightness(to) - nightness(from)) * smooth((t - 0.2) / 0.6));
      if (!calm) this.stage.setBob(Math.sin(2 * Math.PI * t) * (t < 0.5 ? TRAVEL.lift : TRAVEL.land));
    });
    this.light = to;
    this.stage.setBob(0);
    this.stage.arrive(to);
    this.sound.riding(false);
    this.sound.land();
    return guest;
  }

  /** What happens if you get it wrong at night. */
  private async fight(guest: Actor) {
    const { turn } = PLACE.fight, [left, right] = this.stage.rowSpots;
    for (const [who, at, facing] of [[this.passenger, left, turn], [guest, right, -turn]] as const) {
      this.actors.delete(who);
      this.actors.add(enrage(this.stage, who, at, facing, this.now));
    }
    this.events.say('Never put them together at night!', 'story');
    this.sound.shake();
    const { calm } = this.settings;
    await this.during(STORY.fight, (t) => {
      const ms = t * STORY.fight, near = smooth(clamp(ms / ROW.shot.ms));
      this.stage.setRow(near, calm ? 0.55 : ms / 1000, calm ? 0 : near);
      if (!calm) this.stage.setShake(Math.sin(this.now / 28) * ROW.shake * (1 - t));
      // The same soft, safe dips as a mistake in the game.
      this.stage.setAlarm(calm ? 0 : MOTION.dipDepth * Math.sin(Math.PI * MOTION.dips * clamp(ms / TIMING.mistake)) ** 2, ROW.red * near);
    });
    this.stage.setShake(0);
  }
}
