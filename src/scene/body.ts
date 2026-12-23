import { Bone, Group, MathUtils, Object3D, Quaternion, Vector3 } from 'three';
import { BODY } from '../config';
import type { Mood } from '../game/rules';
import { clench } from './row';

const { lerp, clamp } = MathUtils;
const smooth = (t: number) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const SIDES = ['L', 'R'] as const;
type Side = (typeof SIDES)[number];

/** What the body is doing on this frame. */
export interface Motion {
  /** Metres walked so far, the length of one step, and which way they are going in their own frame. */
  walked: number;
  stride: number;
  heading: readonly [x: number, z: number];
  /** 0 is standing, 1 is walking. */
  walking: number;
  /** 0 to 1: how much of that is a run. */
  run: number;
  /** Knees bent under extra weight, in metres. */
  brace: number;
  /** 0 to 1: arms up and cheering, and arms out and quarrelling. */
  cheer: number;
  quarrel: number;
  /** 0 to 1: holding on to the gate, and looking down at what is leaving. */
  grip: number;
  gaze: number;
}
export const STILL: Motion = { walked: 0, stride: 0.3, heading: [0, 1], walking: 0, run: 0, brace: 0, cheer: 0, quarrel: 0, grip: 0, gaze: 0 };

const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), turn = new Quaternion();

/** Moves one character's skeleton. Nothing here depends on earlier frames, so the same moment always looks the same. */
export class Body {
  private bone = {} as Record<'hips' | 'chest' | 'head' | `${'eye' | 'arm' | 'elbow' | 'hand' | 'thigh' | 'shin' | 'foot'}${Side}`, Object3D>;
  private rest: { hips: number; leg: number };
  /** Closes the hands, for someone who may need to. */
  private fists?: (closed: number) => void;
  private manner: (typeof BODY.manner)[Mood];

  constructor(root: Group, mood: Mood, private offset: number) {
    root.traverse((o) => { if ((o as Bone).isBone) (this.bone as Record<string, Object3D>)[o.name] = o; });
    const b = this.bone;
    if (!b.hips || !b.footR) throw new Error('A character has no skeleton. Run npm run models again.');
    for (const s of SIDES) b[`thigh${s}`].rotation.order  = 'ZYX';
    this.rest = { hips: b.hips.position.y, leg: -b.shinL.position.y };
    this.manner = BODY.manner[mood];
    this.pose(0, STILL);
  }

  makeFists(root: Object3D) { this.fists = clench(root); }

  pose(now: number, m: Motion) {
    const b = this.bone, { manner, offset } = this, t = now / 1000 + offset * 7.3, w = m.walking, hurry = m.run * w;
    // Two steps make a cycle. Feet stay down for `duty` of it, less when running.
    const cycle = m.walked / (2 * m.stride) + 0.3 + offset;
    const duty = clamp(BODY.reach / m.stride, 0.38, 0.62);
    // Lowest with both feet down when walking, highest in the air when running.
    const beat = Math.cos((cycle - duty / 2 + 0.25) * 4 * Math.PI) * clamp((duty - 0.5) * 12, -1, 1), swing = Math.cos((cycle - 0.05) * 2 * Math.PI);
    const reach = duty * m.stride;
    const sink = 2 * this.rest.leg - Math.sqrt((2 * this.rest.leg) ** 2 - Math.min(reach, 0.4) ** 2);
    const breath = Math.sin(t * 1.9), shift = Math.sin(t * 0.55) * (1 - w);

    const drop = w * sink * (0.75 + 0.35 * beat) + m.brace + manner.crouch + 0.003 + m.quarrel * 0.03;
    const across = shift * 0.012 - w * swing * 0.014;
    b.hips.position.set(across, this.rest.hips - drop, 0);
    b.hips.rotation.set(0, -w * swing * 0.07, 0);

    const lean = manner.lean + w * (0.03 + m.stride * 0.09) + hurry * BODY.run.lean + m.quarrel * 0.16 + m.brace * 0.8;
    b.chest.rotation.set(lean + breath * 0.012 - m.cheer * 0.1, w * swing * (0.13 + manner.swing * 0.06), shift * 0.02 + w * swing * 0.025);
    // Sobbing, with the forehead almost on the bars.
    if (m.grip) b.chest.rotation.x += m.grip * (0.1 + 0.035 * Math.sin(t * 11) * (0.5 + 0.5 * Math.sin(t * 2.3)));
    // The head stays level while the body works, so the face is easy to read.
    const glance = Math.sin(t * 0.37) * Math.sin(t * 0.83);
    b.head.rotation.set(manner.nod - lean * 0.85 + breath * 0.008 - w * beat * 0.02, -w * swing * 0.09 + glance * 0.1 * (1 - w), manner.tilt * Math.sin(t * 0.6) - shift * 0.015 + w * swing * 0.03);

    b.head.rotation.x += m.gaze * 0.42 - m.grip * 0.06;
    b.head.rotation.z += m.grip * 0.09 * Math.sin(t * 2.7);

    for (const s of SIDES) {
      const out = s === 'L' ? 1 : -1, p = (((cycle + (s === 'L' ? 0 : 0.5)) % 1) + 1) % 1;
      const down = p < duty, air = (p - duty) / (1 - duty);
      const along = (down ? lerp(reach, -reach, p / duty) : lerp(-reach, reach, smooth(air))) * w;
      const lift = down ? 0 : Math.sin(Math.PI * Math.min(1, air * 1.08)) * ((BODY.lift + m.stride * 0.08) * manner.stamp + hurry * BODY.run.lift) * w;
      // Heel first, then flat, then off the toes.
      const roll = w * reach * 2.2 * (down ? 0.6 * smooth((p / duty - 0.6) / 0.4) - 0.4 * (1 - smooth(p / duty / 0.22)) : lerp(0.6, -0.4, smooth(air)));
      this.leg(s, m.heading[0] * along - across + out * BODY.stance * (1 - w), lift + Math.max(0, roll) * 0.1, m.heading[1] * along, roll * m.heading[1]);

      const arm = out * swing * w * lerp(manner.swing * Math.min(0.5, 0.25 + m.stride * 0.55), BODY.run.swing, hurry) * (m.heading[1] < 0 ? -1 : 1);
      const wave = Math.sin(t * 15 + out) * 0.16, jab = Math.sin(t * 19 + out * 1.4) * 0.1;
      const shiver = manner.shiver * Math.sin(t * 47 + out);
      const bend = lerp(manner.bend + w * Math.min(0.4, 0.1 + m.stride * 0.5) - Math.min(0, arm) * 0.35, BODY.run.elbow, hurry);
      this.limb(`arm${s}`, out,
        lerp(lerp(arm - lean * 0.6 + manner.arm + breath * 0.012 + shiver, -0.35, m.cheer), -0.62 + jab, m.quarrel),
        lerp(lerp(BODY.clear + manner.elbowsOut + breath * 0.008 + m.brace * 1.5, 2.2 + wave, m.cheer), 0.42, m.quarrel));
      this.limb(`elbow${s}`, out, -lerp(lerp(bend, 0.35, m.cheer), 1.5 - jab, m.quarrel), lerp(lerp(-BODY.clear * 1.15, 0, m.cheer), -0.5, m.quarrel));
      this.limb(`hand${s}`, out, -0.1 - bend * 0.12, -0.05);
    }

    if (m.grip) for (const s of SIDES) {
      const out = s === 'L' ? 1 : -1, { up, aside, elbow } = BODY.grip;
      this.limb(`arm${s}`, out, lerp(-0.2, up, m.grip), lerp(BODY.clear, aside, m.grip));
      this.limb(`elbow${s}`, out, lerp(-0.3, elbow, m.grip), -0.12 * m.grip);
    }
    this.fists?.(Math.max(m.quarrel, m.grip));
    const blink = w || m.quarrel ? 1 : 1 - 0.92 * Math.max(0, 1 - Math.abs(((t + offset * 3) % BODY.blinkEvery) - 0.09) / 0.09);
    b.eyeL.scale.y = b.eyeR.scale.y = blink;
  }

  /**
   * Turns part of an arm: `forward` swings it, `aside` lifts it from the body.
   * The arms were modelled held out, so the turn happens in the frame of an arm hanging down.
   */
  private limb(name: `${'arm' | 'elbow' | 'hand'}${Side}`, out: number, forward: number, aside: number) {
    const q = this.bone[name].quaternion, spread = BODY.spread * out;
    q.setFromAxisAngle(Z, aside * out).multiply(turn.setFromAxisAngle(X, forward));
    // The shoulder brings the arm down to the side. Everything after it already hangs from there.
    if (!name.startsWith('arm')) q.premultiply(turn.setFromAxisAngle(Z, spread));
    q.multiply(turn.setFromAxisAngle(Z, -spread));
  }

  /** Bends one leg so its foot lands on a point, given from where the foot rests when standing. */
  private leg(s: Side, x: number, y: number, z: number, roll: number) {
    const { hips, leg } = this.rest, b = this.bone;
    const down = 2 * leg - (hips - b.hips.position.y) - y;
    const long = Math.min(2 * leg * 0.9995, Math.hypot(x, down, z));
    const knee = Math.acos(long / (2 * leg)), aim = Math.atan2(z, Math.hypot(down, x)), side = Math.atan2(x, down);
    b[`thigh${s}`].rotation.set(-aim - knee, 0, side);
    b[`shin${s}`].rotation.x = 2 * knee;
    b[`foot${s}`].rotation.set(roll + aim - knee, 0, -side);
  }
}
