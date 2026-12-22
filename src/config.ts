/** Every tunable number. Positions are three.js coordinates: Y up, metres. */
import type { CharacterModel } from './game/schedule';

export type Light = 'day' | 'night';
export type Vec3 = [number, number, number];

export const CAMERA = {
  /** At or above this width/height ratio the landscape framing is used. */
  portraitBelowAspect: 1,
  landscape: { pos: [0.32, 1.5, 4.5] as Vec3, look: [0, 1.42, 0] as Vec3, fov: 35, aspect: 16 / 9 },
  /**
   * Further back and narrower than the tested shot (z 5.6, 62 degrees), which
   * drew the guest's face about 45 px tall on a phone. It has to be 80.
   */
  portrait: { pos: [0.15, 1.75, 8.5] as Vec3, look: [0.155, 1.4, 0] as Vec3, halfWidth: 0.172, passengerX: -0.72 },
};

export const TITLE = {
  /** Tested at look y 7 and 37 degrees. Slightly wider and lower here, to leave room for the button. */
  camera: { pos: [6.5, 8.2, 27] as Vec3, look: [-0.5, 6.1, 0] as Vec3, fov: 41 },
  /** Half the width that must stay in view, as a fraction of distance. Keeps the whole sign on a phone. */
  halfWidth: 0.27,
  /** Who is at home: model, x, y, z, turn and hoodie. From the staged cover scene. */
  guests: [
    ['Human_man_happy', -2.05, 0.08, 0.35, 0.25], ['Human_man_happy', 2.05, 6.98, 0.35, -0.25], ['Human_man_sad', 2.05, 4.68, 0.35, -0.25],
    ['Human_woman_happy', -2.05, 4.68, 0.35, 0.25], ['Human_woman_sad', -2.05, 2.38, 0.35, 0.25], ['Human_woman_sad', 2.05, 9.28, 0.35, -0.25],
    ['Mutant_happy', 2.05, 0.08, 0.35, -0.25, '#6A45B5'], ['Mutant_happy', -2.05, 6.98, 0.35, 0.25, '#D9791E'],
    ['Mutant_sad', 2.05, 2.38, 0.35, -0.25, '#D9791E'], ['Mutant_sad', -2.05, 9.28, 0.35, 0.25, '#6A45B5'],
    ['Human_woman_sad', -0.42, 7.08, 0.1, 0.25], ['Operator_happy', 0.38, 7.08, 0.2, -0.15],
  ] as [CharacterModel | 'Operator_happy', number, number, number, number, string?][],
  /** From the horizon up. */
  sky: ['#FFE3A6', '#FFC463', '#F08A3C', '#D9622E'],
};

export const PLACE = {
  passenger: { pos: [-0.98, 0, 1.15] as Vec3, rotY: 0.42 },
  /** The furthest start. Small screens start closer, see minFacePx. */
  guestStart: [0.18, 0, -2.6] as Vec3,
  nearestStartZ: -0.85,
  minFacePx: 80,
  /** Chin to crown, without hair or horns. */
  headHeight: 0.64,
  faceForward: 0.3,
  guestEnd: [0.18, 0, -0.15] as Vec3,
  /** Closing doors would cut through a guest nearer than this, so they step back. */
  behindDoorsZ: -0.5,
  /** Where someone who was just let in stands for one floor. */
  rider: { pos: [0.5, 0, 0.95] as Vec3, rotY: -0.12 },
  /** The earlier passenger walks out through the doorway and off to the left. */
  leaveVia: [0.05, 0, -0.1] as Vec3,
  leaveTo: [-2.3, 0, -1.6] as Vec3,
  cheerFront: [[-0.5, 0, -0.6], [0.62, 0, -0.6]] as Vec3[],
  cheerBack: [[0.06, 0, -1.5], [-1.05, 0, -1.9], [1.2, 0, -1.9]] as Vec3[],
  fight: { left: [-0.62, 0, 1.05] as Vec3, right: [0.62, 0, 1.05] as Vec3, turn: 0.95 },
  buttonTravel: 0.035,
  characterScale: 1.04,
  doorOpenX: 1.0,
};

/** Milliseconds, unless noted. */
export const TIMING = {
  doorsOpen: 400,
  /** Extra time with the doors open while the earlier passenger gets off. */
  handover: 550,
  leaveWalk: 850,
  cue: [300, 800] as const,
  result: 400,
  stepIn: 550,
  doorsClose: 260,
  ride: [700, 1200] as const,
  lightFade: 600,
  /** Long enough for two soft dips of the lights. */
  mistake: 800,
  mistakeFade: 350,
  /** A moment with the doors shut before a ride's first floor. */
  settle: 500,
  /** The same, when there is a line to read first. */
  readLine: 1900,
  screenFade: 300,
  /** A gap this long between frames means the tab slept, so the turn is dealt again. */
  stalledFrame: 1000,
};

export const MOTION = {
  stepsPerSecond: 2.3,
  bob: 0.045,
  sway: 0.05,
  shake: 0.035,
  /** Two dips over TIMING.mistake is 2.5 a second. The safety limit is 3. */
  dips: 2,
  dipDepth: 0.5,
  titleDrift: { sway: 1.1, rise: 0.35, seconds: 24 },
};

/** What you see and feel while the lift goes down a floor. Metres. */
export const TRAVEL = {
  /** From one lobby's floor to the next. */
  floorHeight: 4.6,
  /** Top of the doorway. The wall between floors runs from here up to the next lobby. */
  doorway: 2.66,
  /** How far down the wall fills the gate, so the lobbies can change places unseen. */
  swapAt: 2.64,
  wallZ: -0.2,
  gate: { width: 1, height: 2.63, stile: 0.08, sill: 0.86, head: 2.48, thick: 0.06, z: -0.02 },
  lamp: { day: '#FFC46B', night: '#8FA8FF' },
  /** The camera floats up as the lift drops away, then sinks as it lands. */
  lift: 0.05,
  land: 0.06,
  landTime: 420,
  rattle: 0.004,
  /** How much people stretch and squash with it. */
  stretch: 0.03,
floor: { half: 1.85, near: 0, far: 9, border: 0.05, slab: 0.74, stone: '#10211d', vein: '#6f9c86', other: '#3a0f12', otherVein: '#a8604f' },
};

/** One short line, shown on the first floors of the first two rides. */
export const LESSONS: Partial<Record<number, string>> = {
  1: 'Day. Same mood rides together.',
  2: 'Night. Same kind rides together.',
};
export const LESSON_FLOORS = 3;

/** Presses faster than this many milliseconds are taps, not answers. Only used in the research figures. */
export const SUMMARY = { fastestRealAnswer: 200 };

/** Turns in a row without a press before the game asks if anyone is there. */
export const IDLE_TURNS = 3;

export const GUESTS = {
  maxSameAnswer: 4,
  maxTurnsWithoutSwitch: 5,
  /** Keep off: there is no subtle human face, so this one would give away the kind. */
  useSlightlySad: false,
};

export interface RideConfig {
  light: Light | 'mixed';
  floors: readonly [number, number];
  switchChance: number;
  walkTime: number;
  angry: boolean;
}

export const RIDES: RideConfig[] = [
  { light: 'day', floors: [6, 6], switchChance: 0, walkTime: 3000, angry: false },
  { light: 'night', floors: [6, 6], switchChance: 0, walkTime: 3000, angry: false },
  { light: 'mixed', floors: [12, 18], switchChance: 0.25, walkTime: 2000, angry: false },
  { light: 'mixed', floors: [12, 18], switchChance: 0.5, walkTime: 1900, angry: false },
  { light: 'mixed', floors: [12, 18], switchChance: 0.5, walkTime: 1750, angry: false },
  { light: 'mixed', floors: [12, 18], switchChance: 0.5, walkTime: 1750, angry: true },
];
/** Walk time in milliseconds. The minimum still needs testing with real players. */
export const WALK = {
  minimum: 900,
  lessPerLateRide: 100,
  streakToSpeedUp: 3,
  lessPerStreak: 50,
  moreAfterMistake: 100,
};

export const LIVES = { start: 3, most: 3, streakToRegain: 10 };

export const POINTS = {
  correct: 10,
  afterSwitch: 15,
  fast: 5,
  /** Correct answers needed in a ride before there is a median worth beating. */
  timesBeforeMedian: 3,
  /** Highest first. */
  streaks: [{ from: 10, times: 3 }, { from: 5, times: 2 }],
};

/** Winning a ride always earns at least one, even if regained lives were lost again. */
export const STARS = { most: 3, least: 1 };

/** Rides past the end of the table repeat the last one, a little faster each time. */
export function rideConfig(ride: number): RideConfig {
  const last = RIDES[RIDES.length - 1];
  const extra = ride - RIDES.length;
  if (extra <= 0) return RIDES[ride - 1];
  return { ...last, walkTime: Math.max(WALK.minimum, last.walkTime - extra * WALK.lessPerLateRide) };
}

export const COLORS = {
  letIn: '#1577E0',
  shut: '#E0262E',
  hoodies: ['#6A45B5', '#D9791E', '#2E7FA8', '#B8487A'],
};

/**
 * Light rig. Positions, directions and colours come from the lights in the
 * original staged Blender scenes. Colours here are linear RGB.
 */
export const LIGHTS = {
  day: {
    exposure: 1.0,
    sun: { color: [1, 0.5, 0.14], intensity: 9, dir: [-0.138, -0.368, 0.92] },
    window: { color: [1, 0.5, 0.12], intensity: 36 },
    lobby: { color: [1, 0.76, 0.4], intensity: 8 },
    sconce: { color: [1, 0.434, 0.117], intensity: 0.56 },
    front: { color: [1, 0.72, 0.42], intensity: 10 },
    ceiling: { color: [1, 0.651, 0.323], intensity: 12.7 },
    guestFace: { color: [1, 0.8, 0.56], intensity: 11 },
    env: { room: [0.13, 0.06, 0.018], floor: [0.07, 0.02, 0.006], window: [2.2, 1.05, 0.28], lamp: [4, 2.6, 1.3], intensity: 1 },
  },
  night: {
    exposure: 1.41,
    sun: { color: [0.275, 0.434, 1], intensity: 3.2, dir: [-0.135, -0.414, 0.9] },
    window: { color: [0.156, 0.292, 1], intensity: 60 },
    lobby: { color: [0.205, 0.275, 1], intensity: 11 },
    sconce: { color: [1, 0.434, 0.117], intensity: 1.1 },
    front: { color: [0.55, 0.6, 1], intensity: 9 },
    ceiling: { color: [1, 0.584, 0.254], intensity: 11 },
    guestFace: { color: [0.65, 0.75, 1], intensity: 5 },
    env: { room: [0.045, 0.032, 0.06], floor: [0.03, 0.018, 0.035], window: [0.25, 0.42, 1.3], lamp: [4, 2.6, 1.3], intensity: 1 },
  },
} as const;

/** Lighter settings for slow devices, best first. Bloom goes on the second step, floor reflections on the last. */
export const QUALITY = {
  /** Size of the floor's reflection next to the screen. */
  mirror: [0.5, 0.35, 0],
  /** Most pixels drawn at once. Bigger screens are drawn slightly softer rather than slower. */
  pixels: [1.7e6, 1.2e6, 0.8e6],
  /** A median frame slower than this, in milliseconds, moves down one step. */
  slowFrame: 24,
  framesToJudge: 60,
};

export const RENDER = {
  shadowMap: 2048,
};

/** Bloom, polish and reflections. */
export const FINISH = {
  samples: 4,
  /** Only light brighter than the threshold blooms: lamps, the sun and hot glints on brass. */
  bloom: { strength: 0.045, radius: 0.35, threshold: 1.8, most: 5 },
  /** How much a floor mirrors when looked straight down on, and when seen along its length. */
  floor: { facing: 0.1, grazing: 0.95, falloff: 3, blur: 0.004, brightest: 1.6 },
  /** The box that wall reflections are fitted to, and where they were photographed from. */
  room: { min: [-1.85, 0, 0], max: [1.85, 3, 5], centre: [0, 1.4, 1.6] },
  /** The exported wood turns red under warm light. This keeps it brown, as in the concept. */
  wood: [0.92, 1.35, 1.25],
  /** Extra strength for reflections in the lacquer. */
  sheen: 2.2,
  /** Where the lobby's own bounced light is measured, and how strongly it is used. */
  lobbyCentre: [0, 1.7, -4.2],
  bounce: { day: 1.2, night: 1.9 },
  /** Roughness of the lift's wood. */
  lacquer: { G_5A2C17: 0.16, G_8A4A24: 0.14, G_3E1D10: 0.2, G_201418: 0.12 } as Record<string, number>,
};
