import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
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
 * One leaf of the lift's gate, in place of the modelled door: grand hotel brass, kept to a few chunky shapes.
 * The middle is a solid door, so nobody can see who is waiting until it opens. Its star and fans match the lift's
 * floor and split down the middle as the leaves part. The sunburst arch above and the narrow sides stay open,
 * so the floors can be seen going past.
 */
export function brassGate(door: Object3D, side: -1 | 1) {
  let brass: MeshStandardMaterial | undefined;
  eachMesh(door, (mesh, material) => {
    if (material.name.startsWith('G_C99A48')) brass = material;
    mesh.visible = false;
  });
  if (!brass) throw new Error('Lift.glb door has no panel to replace');
  const { width, height, z, post, lintel, r } = gate;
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
  // The frame.
  const right = width - 0.06, foot = 0.17;
  block(right, width, 0.01, height, 0.08);
  block(0.004, 0.05, 0.01, lintel, 0.07);
  block(post, post + 0.045, 0.01, lintel, 0.08);
  block(0.004, right, 0.01, foot, 0.06);
  block(0, right, lintel - 0.03, lintel + 0.03, 0.09);

  // The arch over the top, with solid brass in the corner outside it.
  const rise = height - 0.05 - lintel, quarter = Math.PI / 2;
  const bow = (size: number, steps = 10) => Array.from({ length: steps + 1 }, (_, i): Spot => {
    const a = (i / steps) * quarter;
    return [Math.cos(a) * right * size, lintel + Math.sin(a) * rise * size];
  });
  const arch = bow(1), flat = (points: Spot[], deep: number, at = z) => new ExtrudeGeometry(new Shape(points.map(([x, y]) => new Vector2(side * x, y))), { depth: deep, bevelEnabled: false }).translate(0, 0, at);
  wire(arch, r * 2, 1);
  wire(bow(0.86), r, 1);
  metal.push(flat([...arch, [0, height], [right, height]], 0.04, z - 0.02));
  // A sunburst inside it, rising from half a sun.
  metal.push(flat([[0, lintel], ...bow(0.34, 6)], 0.05, z - 0.02));
  for (let i = 0; i <= 5; i++) {
    const a = quarter * (1 - i / 5.6), at = (size: number): Spot => [Math.cos(a) * right * size, lintel + Math.sin(a) * rise * size];
    wire([at(0.3), at(0.86)], r * (i % 2 ? 0.75 : 1.15), 1);
    if (i) knob(...at(0.93), 0.024);
  }

  // The side: two straight bars with three diamonds threaded between them.
  const from = post + 0.045, mid = (from + right) / 2, reach = (right - from) / 2;
  for (const x of [mid - reach * 0.62, mid + reach * 0.62]) wire([[x, foot], [x, lintel]], r * 0.8, 1);
  for (const y of [0.52, 1.075, 1.63]) {
    metal.push(flat([[mid - reach * 0.62, y], [mid, y + 0.15], [mid + reach * 0.62, y], [mid, y - 0.15]], 0.03, z - 0.015));
    knob(mid, y, 0.034);
  }

  // The door is a solid plate of darker brass, and everything on it stands proud in bright brass.
  const back = new BoxGeometry(post, lintel - 0.02, 0.014).translate((side * post) / 2, lintel / 2, z - 0.03);
  const face = z - 0.024, sun = 1.2, big = 0.37;
  const rib = (x0: number, y0: number, x1: number, y1: number, thick: number, deep = 0.026) =>
    metal.push(new BoxGeometry(Math.hypot(x1 - x0, y1 - y0), thick, deep).rotateZ(Math.atan2(y1 - y0, side * (x1 - x0))).translate((side * (x0 + x1)) / 2, (y0 + y1) / 2, face + deep / 2));
  /** Part of a flat ring around a spot on the seam, between two angles. */
  const ring = (y: number, inner: number, outer: number, a0: number, a1: number, deep: number, steps = 10) => {
    const edge = (size: number) => Array.from({ length: steps + 1 }, (_, i): Spot => { const a = a0 + (i / steps) * (a1 - a0); return [Math.cos(a) * size, y + Math.sin(a) * size]; });
    metal.push(flat([...edge(outer), ...edge(inner).reverse()], deep, face));
  };
  // A stepped border.
  for (const [d, thick] of [[0.055, 0.02], [0.095, 0.01]]) {
    rib(post - d, 0.5 + d, post - d, lintel - 0.03 - d, thick);
    rib(0, lintel - 0.03 - d, post - d, lintel - 0.03 - d, thick);
    rib(0, 0.5 + d, post - d, 0.5 + d, thick);
  }
  // The star of the lift's floor in a ring, with rays running out to the border.
  ring(sun, big - 0.035, big, -quarter, quarter, 0.04, 16);
  ring(sun, big - 0.075, big - 0.06, -quarter, quarter, 0.024, 16);
  const point = (a: number, size: number): Spot => [Math.max(0, Math.cos(a) * size), sun + Math.sin(a) * size];
  metal.push(flat(Array.from({ length: 9 }, (_, i) => point(-quarter + (i / 8) * Math.PI, i % 2 ? 0.1 : 0.27)), 0.034, face));
  for (let i = 0; i <= 10; i++) {
    const a = -quarter + (i / 10) * Math.PI, c = Math.cos(a), t = Math.sin(a);
    const far = Math.min(c > 0.01 ? (post - 0.12) / c : 9, (t > 0 ? lintel - 0.15 - sun : sun - 0.62) / Math.max(0.01, Math.abs(t)));
    if (far > big + 0.05) rib(...point(a, big + 0.015), ...point(a, far), i % 2 ? 0.012 : 0.022);
  }
  // Below it, a kick plate with the floor's fans.
  rib(0, 0.485, post, 0.485, 0.03, 0.04);
  for (const x of [0, 0.33, 0.66]) for (const size of [0.3, 0.2, 0.09]) {
    const a0 = x === 0.66 ? quarter : 0, a1 = x === 0 ? quarter : Math.PI;
    const edge = (d: number) => Array.from({ length: 10 }, (_, i): Spot => { const a = a0 + (i / 9) * (a1 - a0); return [x + Math.cos(a) * d * 0.54, foot + Math.sin(a) * d]; });
    metal.push(flat([...edge(size), ...edge(size - 0.022).reverse()], 0.024, face));
  }
  // A pull handle on each door.
  metal.push(new CylinderGeometry(0.017, 0.017, 0.46, 6).translate(side * 0.47, sun, z + 0.06));
  for (const y of [-0.19, 0.19]) metal.push(new BoxGeometry(0.024, 0.024, 0.08).translate(side * 0.47, sun + y, z + 0.02));

  const plate = brass.clone();
  plate.color.multiplyScalar(0.4);
  plate.side = DoubleSide;
  door.add(cast([back], plate));

  const old = brass.clone();
  old.vertexColors = true;
  old.side = DoubleSide;
  // Polished a little less, so the pattern catches the lamp and stands out from the plate.
  old.metalness *= 0.72;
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
export function marble(): { group: Group; stone: Mesh; material: MeshStandardMaterial; behind: MeshStandardMaterial } {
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
  const behind = new MeshStandardMaterial({ color: night, roughness: 0.3 });
  lay(near + length, far, behind);
  return { group, stone, material, behind };
}
