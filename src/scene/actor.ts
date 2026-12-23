import { Group, MathUtils } from 'three';
import { BODY, PLACE, Vec3 } from '../config';
import type { Mood } from '../game/rules';
import type { Character, CharacterModel } from '../game/schedule';
import { Body } from './body';
import type { Stage } from './stage';

const smooth = (t: number) => t * t * (3 - 2 * t);
const constant = (t: number) => t;

interface Move { from: Vec3; via?: Vec3; to: Vec3; turnFrom: number; turnTo: number; start: number; ms: number; ease: (t: number) => number }

let made = 0;
/** One character on stage, and whatever walk they are in the middle of. */
export class Actor {
  readonly root: Group;
  private body: Body;
  private move?: Move;
  private hop?: { offset: number; from: number };
  private walked = 0;
  private stride = 0.3;
  private running = false;
  private heading: [number, number] = [0, 1];
  /** Eases into and out of the walk, so feet settle instead of snapping. */
  private walking = 0;
  private lastFrame = 0;
  private braced = 0;
  private angryFrom = Infinity;
  private gripped = 0;
  private gazing = 0;

  constructor(private stage: Stage, readonly character: Character, at: Vec3, turn: number, model = character.model) {
    this.root = stage.addCharacter(model, character.hoodie);
    this.body = new Body(this.root, model.split('_').pop() as Mood, (made++ * 0.37) % 1);
    this.stand(at, turn);
  }

  stand(at: Vec3, turn: number) {
    this.move = undefined;
    this.root.position.set(...at);
    this.root.rotation.set(0, turn, 0);
  }

  walk(to: Vec3, turnTo: number, start: number, ms: number, opts: { via?: Vec3; steady?: boolean; run?: boolean } = {}) {
    const p = this.root.position, { via } = opts;
    this.running = !!opts.run;
    this.move = {
      from: [p.x, 0, p.z], to, via, start, ms,
      turnFrom: this.root.rotation.y, turnTo, ease: opts.steady ? constant : smooth,
    };
    const far = via
      ? Math.hypot(via[0] - p.x, via[2] - p.z) + Math.hypot(to[0] - via[0], to[2] - via[2])
      : Math.hypot(to[0] - p.x, to[2] - p.z);
    const { from, perSpeed, most } = BODY.step;
    this.stride = Math.min(most, from + (far / (ms / 1000)) * perSpeed);
  }

  /** Stops where they are. */
  halt() {
    const { x, z } = this.root.position;
    this.stand([x, 0, z], this.root.rotation.y);
  }

  /** Jumps for joy from a given moment on. */
  cheer(offset: number, from: number) {
    this.hop = { offset, from };
  }

  /** Leans in, fists up. */
  quarrel(from: number) {
    this.angryFrom = from;
    this.body.makeFists(this.root);
  }

  /** Takes hold of the gate, `held` 0 to 1, and looks down after the lift, `gaze` 0 to 1. */
  cling(held: number, gaze: number) {
    if (held && !this.gripped) this.body.makeFists(this.root);
    this.gripped = held;
    this.gazing = gaze;
  }

  /** Cartoon squeeze: below 1 is thinner and taller, above 1 wider and shorter. */
  squeeze(wide: number) {
    const s = PLACE.characterScale;
    this.root.scale.set(s * wide, s * (1 + (1 - wide) * 0.38), s * (1 + (1 - wide) * 0.2));
  }

  /** Lets the knees give as the lift slows down. Metres. */
  brace(by: number) {
    this.braced = by;
  }

  update(now: number) {
    const r = this.root, { x, z } = r.position;
    const passed = this.lastFrame ? MathUtils.clamp(now - this.lastFrame, 0, 100) : 0;
    this.lastFrame = now;
    const m = this.move, going = !!m && now >= m.start;
    if (m && going) {
      const t = Math.min(1, (now - m.start) / m.ms), e = m.ease(t);
      const at = (i: 0 | 2) => m.via
        ? (1 - e) ** 2 * m.from[i] + 2 * e * (1 - e) * m.via[i] + e * e * m.to[i]
        : m.from[i] + (m.to[i] - m.from[i]) * e;
      if (t === 1) this.stand(m.to, m.turnTo);
      else {
        r.position.set(at(0), 0, at(2));
        r.rotation.y = m.turnFrom + (m.turnTo - m.turnFrom) * Math.min(1, e * 2);
      }
      const dx = r.position.x - x, dz = r.position.z - z, far = Math.hypot(dx, dz);
      if (far > 1e-5) {
        this.walked += far / PLACE.characterScale;
        // Which way that is for the feet, seen from the body.
        const s = Math.sin(r.rotation.y), c = Math.cos(r.rotation.y);
        this.heading = [(dx * c - dz * s) / far, (dx * s + dz * c) / far];
      }
    }
    this.walking = MathUtils.clamp(this.walking + (going ? passed : -passed) / BODY.startStop, 0, 1);

    let cheer = 0, crouch = 0;
    if (this.hop && now > this.hop.from) {
      const up = Math.abs(Math.sin((now - this.hop.from) / 190 + this.hop.offset * 1.7));
      const begun = Math.min(1, (now - this.hop.from) / 250);
      r.position.y = up * BODY.hop * begun;
      cheer = smooth(begun);
      crouch = (1 - Math.min(1, up * 3)) * 0.045 * begun;
    }
    this.body.pose(now, {
      walked: this.walked, stride: this.stride, heading: this.heading, walking: smooth(this.walking), run: this.running ? 1 : 0,
      brace: this.braced + crouch, cheer, quarrel: smooth(MathUtils.clamp((now - this.angryFrom) / 260, 0, 1)), grip: this.gripped, gaze: this.gazing,
    });
  }

  remove() {
    this.stage.removeCharacter(this.root);
  }
}

/** Swaps someone for their furious self on the spot, who squares up to whoever is opposite. */
export function enrage(stage: Stage, actor: Actor, to: Vec3, turn: number, now: number): Actor {
  const { x, z } = actor.root.position, { character } = actor;
  const mad = new Actor(stage, character, [x, 0, z], actor.root.rotation.y, character.model.replace(/_[a-z]+$/, '_angry') as CharacterModel);
  mad.walk(to, turn, now, 300);
  mad.quarrel(now);
  actor.remove();
  return mad;
}
