/** Every tunable number. Positions are three.js coordinates: Y up, metres. */
import type { Mood } from './game/rules';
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
  halfWidth: 0.232,
  /** Moves the picture over, as a share of the screen, to leave room for the buttons: right when wide, up when tall. */
  shift: { wide: 0.13, tall: 0.1 },
  /** Where the camera drifts to as the story begins. */
  close: { pos: [3.4, 7.6, 13.5] as Vec3, look: [0, 7.3, 0] as Vec3 },
  /** Who is at home: model, x, y, z, turn and hoodie. From the staged cover scene. */
  guests: [
    ['Human_man_happy', -2.05, 0.08, 0.35, 0.25], ['Human_man_happy', 2.05, 6.98, 0.35, -0.25], ['Human_man_sad', 2.05, 4.68, 0.35, -0.25],
    ['Human_woman_happy', -2.05, 4.68, 0.35, 0.25], ['Human_woman_sad', -2.05, 2.38, 0.35, 0.25], ['Human_woman_sad', 2.05, 9.28, 0.35, -0.25],
    ['Mutant_happy', 2.05, 0.08, 0.35, -0.25, '#6A45B5'], ['Mutant_happy', -2.05, 6.98, 0.35, 0.25, '#D9791E'],
    ['Mutant_sad', 2.05, 2.38, 0.35, -0.25, '#D9791E'], ['Mutant_sad', -2.05, 9.28, 0.35, 0.25, '#6A45B5'],
    ['Human_woman_sad', -0.42, 7.08, 0.1, 0.25], ['Operator_happy', 0.38, 7.08, 0.2, -0.15],
  ] as [CharacterModel | 'Operator_happy', number, number, number, number, string?][],
  /** Evening haze between the camera and the skyline. */
  haze: { colour: '#d0607a', near: 30, far: 130 },
  /** From the horizon up. */
  sky: ['#FFDf9A', '#FF9C52', '#DB5470', '#7B3580', '#35205F', '#24174A'],
  dusk: {
    /** New colours for the skyline, its windows and the ground, by the start of the material's name. */
    paint: { G_E0964A: '#7a3f7c', G_D37F3C: '#5f3274', G_EDAA5E: '#93496f', G_A84E1E: '#43235a', G_FFD58A: '#ffc268', G_C98A4A: '#5c3558', G_3F8A4C: '#2f7f5c' },
    /** x, y, z, size and colour. */
    clouds: [[-50, 21, -72, 4.4, '#e8705f'], [33, 27, -74, 4.6, '#b8487a'], [-60, 9, -78, 3.6, '#ffa766'], [38, 13, -78, 4, '#f28160'], [-22, 36, -80, 3.4, '#7a3a8c']] as [number, number, number, number, string][],
    stars: 90,
  },
  street: { wide: 45, walk: [1.5, 5.0], road: [5.22, 15.8], lamps: [[-2.4, 2.1], [2.4, 2.1]] as [number, number][] },
};

export const PLACE = {
  passenger: { pos: [-0.98, 0, 1.15] as Vec3, rotY: 0.42 },
  /** The furthest start. Small screens start closer, see minFacePx. */
  guestStart: [0.18, 0, -2.6] as Vec3,
  nearestStartZ: -0.85,
  minFacePx: 80,
  /** Chin to crown, without hair. */
  headHeight: 0.64,
  faceForward: 0.3,
  guestEnd: [0.18, 0, -0.15] as Vec3,
  /** Closing doors would cut through a guest nearer than this, so they step back. */
  behindDoorsZ: -0.5,
  /** Where someone who was just let in stands for one floor. */
  rider: { pos: [0.5, 0, 0.95] as Vec3, rotY: -0.12 },
  /** The earlier passenger waits here for the next floor, back to us, then walks out and off to the left. Never in front of the guest. */
  nextOff: { pos: [-0.95, 0, 0.42] as Vec3, rotY: Math.PI - 0.3 },
  leaveVia: [-0.35, 0, -0.1] as Vec3,
  leaveTo: [-2.3, 0, -1.6] as Vec3,
  cheerFront: [[-0.5, 0, -0.6], [0.62, 0, -0.6]] as Vec3[],
  cheerBack: [[0.06, 0, -1.5], [-1.05, 0, -1.9], [1.2, 0, -1.9]] as Vec3[],
  /** Squaring up: how far each stands from the middle, how near the camera, and how far they turn to each other. */
  fight: { x: 0.6, portraitX: 0.52, z: 1.05, turn: 0.74 },
  /** Caught in the gate: where, how thin, and how far apart the leaves are held. */
  caught: { pos: [0, 0, -0.02] as Vec3, thin: 0.3, gap: 0.12, out: [0.1, 0, -0.95] as Vec3 },
  /** Where someone shut out holds on to the gate. */
  clinging: [0.02, 0, -0.3] as Vec3,
  /** How far apart they hold the leaves of the gate. */
  heldOpen: 0.4,
  buttonTravel: 0.035,
  characterScale: 1.04,
  doorOpenX: 1.0,
};

/** Milliseconds, unless noted. */
export const TIMING = {
  doorsOpen: 400,
  /** After a Let in, the two in the lift change places as it sets off. Over before the shortest ride is. */
  swap: 600,
  /** Then the earlier one gets off as the gate opens: when they set off, for how long, and when they are clear of the gate. */
  leave: { after: 140, walk: 620, clear: 460 },
  result: 400,
  stepIn: 550,
  doorsClose: 260,
  /** The light turns halfway, so this also sets how long it is in view before anyone can be answered. */
  ride: [900, 1500] as const,
  lightFade: 600,
  /** Long enough for two soft dips of the lights. */
  mistake: 800,
  /** The wrong guest let in: how long they glare at each other once the gate has shut. */
  row: 2100,
  /** No answer in time: into the gate, squeezed, popped out, gate shut. */
  squish: { into: 170, shutBy: 430, popAt: 1250, outBy: 1650, lasts: 2300 },
  /** The right guest shut out: they run to the gate and hold on, then the lift leaves without them. */
  shutOut: { reach: 620, leaves: 1500, lasts: 2850 },
  /** Any mistake, when the scenes are turned off in dev mode. */
  shortMistake: 900,
  mistakeFade: 350,
  /** A moment with the doors shut before a ride's first floor. */
  settle: 500,
  /** The same, when there is a line to read first. */
  readLine: 1900,
  screenFade: 300,
  /** The least time a button on the page looks pressed, so a quick tap is still seen. */
  buttonDown: 160,
  /** A press stamped longer ago than this has a faulty stamp, and counts from when it arrived. */
  oldestPress: 150,
  /** A gap this long between frames means the tab slept, so the turn is dealt again. */
  stalledFrame: 1000,
};

export const MOTION = {
  shake: 0.035,
  /** Two dips over TIMING.mistake is 2.5 a second. The safety limit is 3. */
  dips: 2,
  dipDepth: 0.5,
  titleDrift: { sway: 1.1, rise: 0.35, seconds: 24 },
};

/** Two guests turning on each other: a tilted close-up, a red glare and sparks. */
export const ROW = {
  /** Where the camera looks, half of what it must fit in, and its tilt in radians. */
  shot: { look: [0, 1.36, 1.05] as Vec3, halfWidth: 1.02, halfHeight: 0.84, tilt: 0.12, ms: 300 },
  shake: 0.045,
  red: 1,
  glareZ: 0.02,
  fist: 1.12,
  sparks: { at: [0, 1.36, 1.2] as Vec3, count: 46, reach: 0.85, life: 0.7, long: 0.034, thick: 0.0075 },
};

/** How the characters' skeletons move. Lengths in metres, angles in radians. */
export const BODY = {
  /** Arms of someone holding the gate apart. */
  grip: { up: -1.15, aside: 0.62, elbow: -0.55 },
  /** Step length at a crawl, how much longer it gets per metre a second, and the longest. Feet never slide. */
  step: { from: 0.15, perSpeed: 0.27, most: 0.8 },
  /** Someone in a hurry: bent elbows pumping, leaning in, feet picked up. Hands stay below the mouth, so the mood is as easy to read. */
  run: { swing: 0.6, elbow: 1.2, lean: 0.12, lift: 0.07 },
  /** How far a planted foot trails before it has to lift. */
  reach: 0.25,
  lift: 0.05,
  /** How much wider than the model the feet stand. */
  stance: 0.012,
  /** How far out the arms were modelled, and how far they stand off the body at rest. */
  spread: Math.PI / 4,
  clear: 0.36,
  startStop: 170,
  blinkEvery: 3.4,
  hop: 0.13,
  /** Posture says the same as the face, and never says which kind someone is. */
  manner: {
    happy: { lean: -0.03, nod: -0.02, tilt: 0.05, swing: 1.25, stamp: 1.25, crouch: 0, arm: 0, elbowsOut: 0.1, bend: 0.3, shiver: 0 },
    sad: { lean: 0.07, nod: 0.05, tilt: 0.02, swing: 0.55, stamp: 0.7, crouch: 0.004, arm: -0.05, elbowsOut: 0.02, bend: 0.1, shiver: 0 },
    calm: { lean: 0, nod: 0, tilt: 0, swing: 0.9, stamp: 1, crouch: 0, arm: 0, elbowsOut: 0.04, bend: 0.15, shiver: 0 },
    scared: { lean: -0.05, nod: 0.01, tilt: 0.015, swing: 0.5, stamp: 0.8, crouch: 0.022, arm: -0.35, elbowsOut: -0.02, bend: 1.5, shiver: 0.03 },
    angry: { lean: 0.09, nod: 0.02, tilt: 0.01, swing: 0.9, stamp: 1.5, crouch: 0.008, arm: 0.12, elbowsOut: 0.14, bend: 0.85, shiver: 0 },
  },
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
  /** Each leaf of brass: the post between door and side panel, where the arch starts, and how thick the bars are. */
  gate: { width: 1, height: 2.63, z: -0.02, post: 0.66, lintel: 1.98, r: 0.0165 },
  lamp: { day: '#FFC46B', night: '#8FA8FF' },
  /** The camera floats up as the lift drops away, then sinks as it lands. */
  lift: 0.05,
  land: 0.06,
  landTime: 420,
  rattle: 0.004,
  /** How far knees give as it slows down. */
  brace: 0.035,
  floor: { half: 1.85, near: 0, far: 9, length: 5.2, star: { at: [0.1, 1.55], r: 0.86 }, night: '#0d1a33', vein: '#7d93c4', ivory: '#eadfc6', wine: '#5a0f1a', gold: '#d9a441', px: 320,
    /** Chips as x, z, size and turn. Cracks as lists of points. */
    chip: '#070c18', under: '#8d8577',
    chips: [[0.98, 1.98, 0.13, 0.4], [-1.05, 2.75, 0.17, 1.3], [0.62, 3.5, 0.11, 2.2], [1.5, 0.75, 0.09, 0.9]] as [number, number, number, number][],
    cracks: [[[-1.05, 2.75], [-0.78, 2.6], [-0.7, 2.74], [-0.42, 2.52], [-0.34, 2.6]], [[1.85, 2.9], [1.5, 2.82], [1.42, 2.98], [1.1, 2.86]]] as [number, number][][] },
};

/** The opening tale and its guided tries. Milliseconds. */
export const STORY = {
  read: { start: 1500, perWord: 320 },
  pushIn: 9000,
  walk: 2200,
  ride: 1300,
  nightfall: 3600,
  fight: 1900,
};

/** Why a turn went wrong, in a few words. */
export const REASONS = {
  tooSlow: 'Too slow! Press before they reach the gate.',
  clash: (a: string, b: string) => `One ${a}, one ${b}. In the day, moods must match!`,
  feud: 'One human, one mutant. At night, they fight!',
  sameMood: (mood: string) => `Both were ${mood}. In the day, let them in!`,
  sameKind: (kind: string) => `Both were ${kind}s. At night, let them in!`,
};

/** The rule for the light on each floor. Only shown if dev mode asks for it. */
export const LESSONS: Record<Light, string> = {
  day: 'Day: let in the same mood.',
  night: 'Night: humans with humans, mutants with mutants.',
};

/** Presses faster than this many milliseconds are taps, not answers. Only used in the research figures. */
export const SUMMARY = {
  fastestRealAnswer: 200,
  /** Rides before this one are slow and short to learn on, and used to have one light each, so they stay out of the switch cost. */
  switchCostFromRide: 3,
};

/** Turns in a row without a press before the game asks if anyone is there. */
export const IDLE_TURNS = 3;

export const GUESTS = {
  maxSameAnswer: 4,
  maxTurnsWithoutSwitch: 5,
  /** Every ride has at least this many floors by day, and as many by night. */
  leastOfEachLight: 2,
};

export interface RideConfig {
  floors: readonly [number, number];
  /** How likely the light is to change from one floor to the next. */
  switchChance: number;
  /** Fewest and most changes in the ride, where it matters. */
  switches?: readonly [number, number];
  walkTime: number;
  /** Faces in this ride. New ones join as the rides go on. */
  moods: readonly Mood[];
}

export const RIDES: RideConfig[] = [
  // Day and night change more often from one ride to the next.
  { floors: [6, 6], switchChance: 0.25, switches: [1, 2], walkTime: 3000, moods: ['happy', 'sad'] },
  { floors: [6, 6], switchChance: 0.4, switches: [2, 2], walkTime: 3000, moods: ['happy', 'sad'] },
  { floors: [12, 18], switchChance: 0.45, walkTime: 2000, moods: ['happy', 'sad'] },
  { floors: [12, 18], switchChance: 0.5, walkTime: 1900, moods: ['happy', 'sad', 'angry'] },
  { floors: [12, 18], switchChance: 0.55, walkTime: 1750, moods: ['happy', 'sad', 'angry', 'calm'] },
  { floors: [12, 18], switchChance: 0.6, walkTime: 1750, moods: ['happy', 'sad', 'angry', 'calm', 'scared'] },
];
/** The Difficulty screen. Dev mode can change much more, see src/game/setup.ts. */
export const DIFFICULTY = {
  levels: {
    easy: { walkPercent: 140 },
    normal: {},
    hard: { moreMoods: true, run: true, fastSwitch: true },
  },
  /** Share of the usual walk time when guests run. */
  run: 0.5,
  fastSwitch: { chance: 0.75, longestSpell: 2 },
};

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
 * The gate hides most of the lobby, so the lift's own lamps say which it is: golden by day, turned down to moonlight blue by night.
 * `bulb` is the glowing ring in the lift's ceiling.
 */
export const LIGHTS = {
  // Day is bright and golden, night is dim and blue, so the two differ in brightness as well as colour.
  day: {
    exposure: 1.25,
    bulb: [1, 0.74, 0.36],
    sun: { color: [1, 0.62, 0.24], intensity: 11, dir: [-0.138, -0.368, 0.92] },
    window: { color: [1, 0.62, 0.22], intensity: 42 },
    lobby: { color: [1, 0.82, 0.5], intensity: 12 },
    sconce: { color: [1, 0.55, 0.2], intensity: 0.56 },
    front: { color: [1, 0.8, 0.52], intensity: 14 },
    ceiling: { color: [1, 0.78, 0.44], intensity: 22 },
    guestFace: { color: [1, 0.85, 0.64], intensity: 16 },
    env: { room: [0.13, 0.06, 0.018], floor: [0.07, 0.02, 0.006], window: [2.2, 1.05, 0.28], lamp: [4, 2.6, 1.3], intensity: 1.15 },
  },
  night: {
    exposure: 1.12,
    bulb: [0.1, 0.3, 1],
    sun: { color: [0.2, 0.36, 1], intensity: 3.2, dir: [-0.135, -0.414, 0.9] },
    window: { color: [0.1, 0.24, 1], intensity: 60 },
    lobby: { color: [0.13, 0.24, 1], intensity: 11 },
    sconce: { color: [0.25, 0.4, 1], intensity: 0.8 },
    front: { color: [0.6, 0.72, 1], intensity: 15 },
    ceiling: { color: [0.1, 0.27, 1], intensity: 17 },
    guestFace: { color: [0.82, 0.88, 1], intensity: 13 },
    env: { room: [0.02, 0.028, 0.07], floor: [0.012, 0.016, 0.04], window: [0.15, 0.34, 1.3], lamp: [0.5, 1.4, 4], intensity: 1 },
  },
} as const;

/**
 * What night does to things that stay red or gold even in blue light. The lift's paints are multiplied by these numbers.
 * `lamps` turns down the lobby's warm bulbs. The moon is a thin crescent, so it cannot be mistaken for the sun by shape either.
 */
export const DUSK = {
  paint: { G_A3202C: [0.1, 2.2, 7], G_5A2C17: [0.4, 1.1, 3.6], G_8A4A24: [0.3, 0.9, 4], G_3E1D10: [0.4, 1.1, 3], G_D9A441: [0.55, 0.85, 3.2] } as Record<string, readonly [number, number, number]>,
  gate: [0.45, 0.8, 2.6],
  floor: [0.25, 0.75, 2.2],
  /** The plain floor behind the camera, which the ceiling reflects. */
  behind: [0.08, 1.2, 4],
  lamps: { G_FFD79A: 0.3, G_FFE0A8: 0.25 } as Record<string, number>,
  moon: { colour: [0.62, 0.78, 1], glow: 3.4, size: 1.1, bite: -0.3 },
} as const;

/** Lighter settings for slow devices, best first. Bloom and bounced light go on the second step, floor reflections and traced rays on the last. */
export const QUALITY = {
  /** Size of the floor's reflection next to the screen. */
  mirror: [0.5, 0.35, 0],
  /** Most pixels drawn at once. Bigger screens are drawn slightly softer rather than slower. */
  pixels: [1.7e6, 1.2e6, 0.8e6],
  /** The same for the main menu, where nothing is timed and little moves. */
  menuPixels: [2.4e6, 1.8e6, 1.4e6, 0.9e6],
  /** A median frame slower than this, in milliseconds, moves down one step. */
  slowFrame: 24,
  framesToJudge: 60,
};

/** Simpler shapes for what is far off, and nothing at all for what cannot be seen. */
export const FAR = {
  /** Shapes with fewer triangles than `least` stay as they are. The rest keep `share` of theirs, unless the outline would move by more than `error` of the shape's size. */
  least: 200,
  share: 0.12,
  error: 0.012,
  /** Metres from someone's waist to their furthest fingertip or ear, in any pose. */
  personReach: 1.5,
  /** Half the doorway, and how much wider the view gets per metre beyond it, from the nearest place the camera goes. */
  lobby: { doorway: 1.1, spread: 0.42 },
};

export const RENDER = {
  /** Pixels along one side of the sun's shadow picture. */
  shadowMap: 1024,
  /** The same for each side of the pictures of the room that shiny things reflect. */
  surroundings: 128,
};

/** Haze by day, and low mist by night. Colours are linear RGB. */
export const AIR = {
  /** Where the see-through sheets hang, in metres into the lobby. All behind where guests stand, so nobody walks through one. */
  sheets: [-3.0, -4.6, -6.2, -7.8],
  /** `thick` is how much light each sheet adds, `low` how much of it lies on the floor. */
  day: { colour: [1, 0.55, 0.22] as const, thick: 0.065, low: 0.35 },
  night: { colour: [0.3, 0.44, 1] as const, thick: 0.07, low: 0.8 },
  /** Height of the mist in metres. */
  mistTop: 0.75,
  /** The cone of light under the lift's lamp. */
  cone: 0.3,
};

/** Bloom, polish and reflections. */
export const FINISH = {
  /** Edge smoothing. Each extra sample keeps another copy of the whole picture in memory, which is the most of anything here.
   *  Sharp screens hide jagged edges, so they get by with fewer. */
  samples: { plain: 4, sharp: 2 },
  /** Only light brighter than the threshold blooms: lamps, the sun and hot glints on brass. */
  bloom: { strength: 0.045, radius: 0.35, threshold: 1.8, most: 5 },
  /**
   * Traced light. `shapes` is how many rounded limbs the lift's walls and floor send rays to.
   * `radius`, `rays`, `shade` and `bounce` are for light passed between nearby things on screen.
   */
  trace: { shapes: 18, lamp: [0, 2.9, 1.3], lampSize: 0.34, shadow: 0.72, gleam: 0.075, radius: 0.6, rays: 8, shade: 1.7, bounce: 1.3, far: 16 },
  /** Skin and coats catch the light a little more than in the export. */
  skin: 0.36,
  /** How much a floor mirrors when looked straight down on, and when seen along its length. */
  floor: { facing: 0.16, grazing: 0.95, falloff: 2.6, blur: 0.0025, brightest: 1.6 },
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
