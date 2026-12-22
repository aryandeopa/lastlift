import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NoColorSpace, Object3D, PlaneGeometry, RepeatWrapping, Shape, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Light, TRAVEL } from '../config';
import { eachMesh } from './load';
import { tarnish } from './wear';

const { floorHeight, doorway, gate } = TRAVEL;

function box(w: number, h: number, d: number, x: number, y: number, z: number, material: MeshStandardMaterial | MeshBasicMaterial) {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Fuses a pile of shapes that share a paint, so a whole gate leaf costs one draw. */
function cast(shapes: BufferGeometry[], material: MeshStandardMaterial, dress = (g: BufferGeometry) => g) {
  const mesh = new Mesh(dress(mergeGeometries(shapes.map((g) => {
    const plain = g.index ? g.toNonIndexed() : g;
    plain.deleteAttribute('uv');
    return plain;
  }))), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * One leaf of the lift's gate, in place of the modelled door: open brass scrollwork after the lifts of the old
 * ocean liners, kept to a few chunky curves. A narrow side panel, a door with a plume above, bars in the middle
 * and a heart below, and half of a big arch over both. Whoever is waiting can be seen through it.
 * One bar is bent, as it has had long use.
 */
export function openGate(door: Object3D, side: -1 | 1) {
  let brass: MeshStandardMaterial | undefined;
  eachMesh(door, (mesh, material) => {
    if (material.name.startsWith('G_C99A48')) brass = material;
    mesh.visible = false;
  });
  if (!brass) throw new Error('Lift.glb door has no panel to replace');
  const { width, height, z, post, lintel, bars, r } = gate;
  const metal: BufferGeometry[] = [];

  // Everything is drawn for the right leaf and mirrored for the left.
  type Spot = [number, number];
  const block = (x0: number, x1: number, y0: number, y1: number, deep: number) =>
    metal.push(new BoxGeometry(x1 - x0, y1 - y0, deep).translate((side * (x0 + x1)) / 2, (y0 + y1) / 2, z));
  const wire = (points: Spot[], thick = r, smoothness = 2) => {
    const line = new CatmullRomCurve3(points.map(([x, y]) => new Vector3(side * x, y, z)), false, 'centripetal');
    metal.push(new TubeGeometry(line, (points.length - 1) * smoothness, thick, 5));
  };
  const knob = (x: number, y: number, size: number) => metal.push(new SphereGeometry(size, 8, 6).scale(1, 1, 0.7).translate(side * x, y, z));
  /** A stem that curls up into a scroll. `from` is the angle where it joins the curl, `way` which way it winds. */
  const scroll = (stem: Spot[], cx: number, cy: number, size: number, from: number, way: 1 | -1, thick = r) => {
    const curl = Array.from({ length: 10 }, (_, i): Spot => {
      const a = from + way * (i / 9) * Math.PI * 2.4, d = size * (1 - (i / 9) * 0.72);
      return [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
    });
    wire([...stem, ...curl], thick);
    knob(cx, cy, size * 0.3);
  };

  // The frame.
  const right = width - 0.06, foot = 0.17;
  block(right, width, 0.01, height, 0.08);
  block(0.004, 0.05, 0.01, lintel, 0.07);
  block(post, post + 0.045, 0.01, lintel, 0.08);
  block(0.004, right, 0.01, foot, 0.06);
  block(0, right, lintel - 0.03, lintel + 0.03, 0.09);

  // The arch over the top, with solid brass in the corner outside it.
  const rise = height - 0.05 - lintel, arch = Array.from({ length: 11 }, (_, i): Spot => {
    const a = (i / 10) * (Math.PI / 2);
    return [Math.cos(a) * right, lintel + Math.sin(a) * rise];
  });
  wire(arch, r * 2, 1);
  metal.push(new ExtrudeGeometry(new Shape([...arch, [0, height] as Spot, [right, height] as Spot].map(([x, y]) => new Vector2(side * x, y))), { depth: 0.04, bevelEnabled: false }).translate(0, 0, z - 0.02));
  // A shell in the middle of it, and a wave of two scrolls running out from there.
  for (const a of [0.42, 0.8, 1.18]) wire([[0, lintel], [Math.cos(a) * 0.27, lintel + Math.sin(a) * 0.27]], r * 0.9, 1);
  wire([[0, lintel], [0, height - 0.06]], r * 0.9, 1);
  wire(Array.from({ length: 6 }, (_, i): Spot => { const a = (i / 5) * (Math.PI / 2); return [Math.cos(a) * 0.29, lintel + Math.sin(a) * 0.29]; }));
  scroll([[0.12, height - 0.12], [0.3, lintel + 0.41]], 0.46, lintel + 0.23, 0.16, 1.9, -1);
  scroll([[0.5, lintel + 0.03], [0.62, lintel + 0.08]], 0.74, lintel + 0.17, 0.1, -2.2, 1);

  // The side panel: scrolls turning one way and then the other, up a single stem.
  const mid = (post + 0.045 + right) / 2, reach = (right - post - 0.045) / 2 - 0.022, tall = (lintel - 0.05 - foot) / 4;
  for (let i = 0; i < 4; i++) {
    const way = i % 2 ? 1 : -1, y = foot + tall * (i + 0.5);
    scroll([[mid - way * reach * 0.7, y - tall * 0.62], [mid - way * reach * 0.95, y - tall * 0.25]], mid, y, reach * 0.95, way > 0 ? Math.PI : 0, way > 0 ? -1 : 1);
  }

  // The door: a plume at the top, a heart at the bottom, and straight bars between.
  const left = 0.05, c = (left + post) / 2, w = (post - left) / 2, [low, high] = bars.span;
  for (const out of [-1, 1] as const) {
    const turn = (a: number) => (out > 0 ? a : Math.PI - a), way = (out > 0 ? -1 : 1) as 1 | -1;
    scroll([[c, high - 0.02], [c + out * w * 0.12, high + 0.14]], c + out * w * 0.5, high + 0.2, w * 0.42, turn(2.6), way);
    scroll([[c, foot], [c + out * w * 0.7, foot + 0.2], [c + out * w * 0.93, foot + 0.42]], c + out * w * 0.48, low - 0.17, w * 0.42, turn(0), -way as 1 | -1);
    scroll([[c + out * w * 0.95, foot]], c + out * w * 0.68, foot + 0.13, w * 0.24, turn(-0.4), -way as 1 | -1, r * 0.9);
  }
  wire([[c, foot + 0.02], [c, low]], r, 1);
  block(left, post, low - 0.014, low + 0.014, 0.035);
  block(left, post, high - 0.014, high + 0.014, 0.035);
  for (let i = 1; i <= bars.count; i++) {
    const x = left + (i / (bars.count + 1)) * (post - left), bent = side < 0 && i === 1 ? 0.04 : 0;
    wire([[x, low], [x - bent, (low + high) / 2], [x, high]], r, bent ? 3 : 1);
  }
  // A pull handle where the two doors meet.
  metal.push(new CylinderGeometry(0.016, 0.016, 0.42, 6).translate(side * 0.028, 1.02, z + 0.075));
  for (const y of [0.85, 1.19]) metal.push(new BoxGeometry(0.02, 0.02, 0.07).translate(side * 0.028, y, z + 0.05));

  const old = brass.clone();
  old.vertexColors = true;
  const spots = side > 0 ? [[0.9, 2.5, 0.4], [0.3, 0.08, 0.2]] : [[-0.95, 0.5, 0.35], [-0.4, 2.1, 0.22]];
  door.add(cast(metal, old, (g) => tarnish(g, spots as [number, number, number][])));
}

/** The stretch of wall between one floor's lobby and the next, seen through the gate on the way down. */
export class Shaft {
  readonly group = new Group();
  private band = new Group();
  private lamp = new MeshBasicMaterial();
  private shade = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
  private curtain = new Mesh(new PlaneGeometry(2.6, 3), this.shade);

  constructor(brass: MeshStandardMaterial) {
    const tall = floorHeight - doorway, W = 2.6, z = TRAVEL.wallZ;
    const brick = new MeshStandardMaterial({ map: bricks(), roughness: 0.85 });
    // Measured from the floor above, downwards.
    this.band.add(box(W, tall, 0.12, 0, -tall / 2, z, brick));
    this.band.add(box(W, 0.13, 0.17, 0, -0.065, z, brass));
    this.band.add(box(W, 0.13, 0.17, 0, -tall + 0.065, z, brass));
    for (const x of [-0.5, 0.5]) this.band.add(box(0.5, 0.09, 0.05, x, -tall / 2, z + 0.08, this.lamp));
    for (const x of [-1.02, 0, 1.02]) this.band.add(box(0.07, tall, 0.15, x, -tall / 2, z, brass));
    this.curtain.position.set(0, 1.4, -0.09);
    this.group.add(this.band, this.curtain);
    this.rest();
  }

  rest() {
    this.band.visible = this.curtain.visible = false;
  }

  showAll() {
    this.band.visible = this.curtain.visible = true;
  }

  /** `fallen` is how many metres the lift has dropped below the floor it left. */
  pass(fallen: number, light: Light) {
    this.curtain.visible = false;
    this.band.visible = true;
    this.band.position.y = fallen;
    this.lamp.color.set(TRAVEL.lamp[light]);
  }

  /** For calm mode: the view goes dark and comes back, and nothing slides. */
  cover(amount: number) {
    this.band.visible = false;
    this.curtain.visible = amount > 0;
    this.shade.opacity = amount;
  }
}

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  // The graphics card has its own copy by now, so the drawing can go.
  texture.onUpdate = () => { c.width = c.height = 1; texture.onUpdate = null; };
  return texture;
}

function bricks() {
  return canvas(512, 384, (g) => {
    g.fillStyle = '#2c1712';
    g.fillRect(0, 0, 512, 384);
    const h = 32, w = 73.14;
    for (let row = 0; row < 12; row++) {
      for (let i = -1; i < 8; i++) {
        g.fillStyle = ['#8a4a35', '#7a3f2d', '#96543c'][(row * 5 + i * 3 + 6) % 3];
        g.fillRect(i * w + (row % 2) * (w / 2) + 3, row * h + 3, w - 6, h - 6);
      }
    }
  });
}

/** The lift's floor: midnight marble inlaid with brass fans, round an ivory star, a little chipped. */
export function marble(): { group: Group; stone: Mesh; material: MeshStandardMaterial } {
  const { half, near, far, length, star, night, vein, ivory, wine, gold, chip, under, chips, cracks, px } = TRAVEL.floor;
  const W = Math.round(half * 2 * px), H = Math.round(length * px);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Paints the same drawing twice: once in colour, once as how metallic and rough each part is. */
  const draw = (paints: Record<'night' | 'ivory' | 'wine' | 'gold' | 'chip' | 'under', string>, veins: boolean, size = 1) => canvas(W * size, H * size, (g) => {
    g.scale(px * size, px * size);
    g.translate(half, 0);
    g.fillStyle = paints.night;
    g.fillRect(-half, 0, half * 2, length);
    const smoky = (count: number, colour: string, reach: number) => {
      if (!veins) return;
      g.strokeStyle = colour;
      for (let i = 0; i < count; i++) {
        let x = (rand() * 2 - 1) * half, y = rand() * length, a = rand() * 6.28;
        g.globalAlpha = 0.05 + rand() * 0.2;
        g.lineWidth = 0.002 + rand() * 0.008;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 10; k++) { a += (rand() - 0.5) * 1.2; x += Math.cos(a) * reach; y += Math.sin(a) * reach; g.lineTo(x, y); }
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    smoky(130, vein, 0.11);
    const arc = (x: number, y: number, r: number, from = 0, to = Math.PI * 2) => { g.beginPath(); g.arc(x, y, r, from, to); };

    // Rows of fans, each row tucked behind the one in front.
    g.strokeStyle = paints.gold;
    const R = 0.37;
    for (let row = 0, y = -R * 0.2; y < length + R; row++, y += R / 2) {
      for (let x = -half - (row % 2 ? R : 0); x <= half + R; x += R * 2) {
        g.save();
        arc(x, y + R, R, Math.PI, 0);
        g.clip();
        g.fillStyle = paints.night;
        g.globalAlpha = veins ? 0.82 : 1;
        g.fillRect(x - R, y, R * 2, R);
        g.globalAlpha = 1;
        for (const [r, w] of [[0.985, 0.012], [0.72, 0.005], [0.46, 0.005], [0.2, 0.007]]) { g.lineWidth = w; arc(x, y + R, R * r, Math.PI, 0); g.stroke(); }
        g.restore();
      }
    }

    // The star, in a wine-red ring. Not quite straight any more.
    const [sx, sy] = star.at, S = star.r;
    const disc = (r: number, fill: string) => { g.fillStyle = fill; arc(sx, sy, r); g.fill(); };
    disc(S, paints.gold); disc(S - 0.022, paints.wine); disc(S * 0.8, paints.gold); disc(S * 0.8 - 0.016, paints.ivory); disc(S * 0.72, paints.gold); disc(S * 0.72 - 0.01, paints.night);
    g.fillStyle = paints.gold;
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; arc(sx + Math.cos(a) * S * 0.892, sy + Math.sin(a) * S * 0.892, 0.017); g.fill(); }
    for (const [points, long, deep, turn] of [[8, 0.5, 0.22, 0.5], [8, 0.68, 0.26, 0]]) for (let i = 0; i < points; i++) {
      const a = ((i + turn) / points) * Math.PI * 2 + 0.07, b = Math.PI / points;
      const at = (r: number, w: number) => [sx + Math.cos(w) * S * r, sy + Math.sin(w) * S * r] as const;
      // Each point is half light and half dark, like a cut stone.
      for (const [flip, fill] of [[1, paints.ivory], [-1, turn ? paints.gold : paints.wine]] as const) {
        g.fillStyle = fill;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(...at(long, a)); g.lineTo(...at(deep, a + b * flip)); g.closePath(); g.fill();
        g.lineWidth = 0.004; g.stroke();
      }
    }
    disc(S * 0.085, paints.gold); disc(S * 0.055, paints.wine);

    // A border of ivory and wine between brass lines, along the doorway and both walls.
    for (const [from, to, fill] of [[0, 0.2, paints.wine], [0.055, 0.145, paints.ivory]] as const) {
      g.fillStyle = fill;
      g.fillRect(-half + from, 0, to - from, length); g.fillRect(half - to, 0, to - from, length); g.fillRect(-half + from, from + 0.02, half * 2 - from * 2, to - from);
    }
    g.fillStyle = paints.gold;
    for (const d of [0.05, 0.14, 0.2]) { g.fillRect(-half + d, 0, 0.012, length); g.fillRect(half - d - 0.012, 0, 0.012, length); g.fillRect(-half + d, d + 0.02, half * 2 - d * 2, 0.012); }

    // A few chips and two cracks. Clean and chunky, like a cartoon.
    const chip = (x: number, y: number, r: number, turn: number) => {
      const corners = [1, 0.72, 1.08, 0.8, 1.02, 0.66, 0.94];
      for (const [grow, fill] of [[1, paints.chip], [0.74, paints.under]] as const) {
        g.fillStyle = fill;
        g.beginPath();
        corners.forEach((c, i) => { const a = turn + (i / corners.length) * Math.PI * 2; g.lineTo(x + Math.cos(a) * r * c * grow, y + Math.sin(a) * r * c * grow * 0.8); });
        g.fill();
      }
    };
    for (const c of chips) chip(...c);
    g.strokeStyle = paints.chip;
    g.lineJoin = 'miter';
    for (const line of cracks) for (let i = 1; i < line.length; i++) {
      g.lineWidth = 0.02 * (1 - (i - 1) / line.length);
      g.beginPath(); g.moveTo(...line[i - 1]); g.lineTo(...line[i]); g.stroke();
    }
  });
  const colour = draw({ night, ivory, wine, gold, chip, under }, true);
  // Green is roughness and blue is metal, the way glTF packs them.
  const finish = draw({ night: 'rgb(0,60,0)', ivory: 'rgb(0,74,0)', wine: 'rgb(0,62,0)', gold: 'rgb(0,66,235)', chip: 'rgb(0,230,0)', under: 'rgb(0,230,0)' }, false, 0.5);
  finish.colorSpace = NoColorSpace;
  const material = new MeshStandardMaterial({ map: colour, metalnessMap: finish, roughnessMap: finish, metalness: 1, roughness: 1 });
  const group = new Group();
  const lay = (from: number, to: number, m: MeshStandardMaterial) => {
    const mesh = new Mesh(new PlaneGeometry(half * 2, to - from), m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0, (from + to) / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const stone = lay(near, near + length, material);
  // Behind the camera nobody sees the pattern, only its colour in reflections.
  lay(near + length, far, new MeshStandardMaterial({ color: night, roughness: 0.3 }));
  return { group, stone, material };
}
