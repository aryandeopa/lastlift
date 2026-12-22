import type { Group } from 'three';
import { MOTION, PLACE, Vec3 } from '../config';
import type { Character } from '../game/schedule';
import type { Stage } from './stage';

const smooth = (t: number) => t * t * (3 - 2 * t);
const constant = (t: number) => t;

interface Move { from: Vec3; via?: Vec3; to: Vec3; turnFrom: number; turnTo: number; start: number; ms: number; ease: (t: number) => number }

/** One character on stage, and whatever walk they are in the middle of. */
export class Actor {
  readonly root: Group;
  private move?: Move;
  private hop?: { offset: number; from: number };

  constructor(private stage: Stage, readonly character: Character, at: Vec3, turn: number, model = character.model) {
    this.root = stage.addCharacter(model, character.hoodie);
    this.stand(at, turn);
  }

  stand(at: Vec3, turn: number) {
    this.move = undefined;
    this.root.position.set(...at);
    this.root.rotation.set(0, turn, 0);
  }

  walk(to: Vec3, turnTo: number, start: number, ms: number, opts: { via?: Vec3; steady?: boolean } = {}) {
    const p = this.root.position;
    this.move = {
      from: [p.x, 0, p.z], to, via: opts.via, start, ms,
      turnFrom: this.root.rotation.y, turnTo, ease: opts.steady ? constant : smooth,
    };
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

  /** Stretches or squashes them a touch as the lift speeds up or slows down. */
  stretch(by: number) {
    this.root.scale.y = PLACE.characterScale * (1 + by);
  }

  update(now: number) {
    const r = this.root;
    if (this.hop && now > this.hop.from) r.position.y = Math.abs(Math.sin((now - this.hop.from) / 190 + this.hop.offset * 1.7)) * 0.13;
    const m = this.move;
    if (!m || now < m.start) return;
    const t = Math.min(1, (now - m.start) / m.ms);
    const e = m.ease(t);
    const at = (i: 0 | 2) => m.via
      ? (1 - e) ** 2 * m.from[i] + 2 * e * (1 - e) * m.via[i] + e * e * m.to[i]
      : m.from[i] + (m.to[i] - m.from[i]) * e;
    if (t === 1) return this.stand(m.to, m.turnTo);
    const step = ((now - m.start) / 1000) * MOTION.stepsPerSecond * Math.PI;
    r.position.set(at(0), Math.abs(Math.sin(step)) * MOTION.bob, at(2));
    r.rotation.set(0, m.turnFrom + (m.turnTo - m.turnFrom) * Math.min(1, e * 2), Math.sin(step) * MOTION.sway);
  }

  remove() {
    this.stage.removeCharacter(this.root);
  }
}
