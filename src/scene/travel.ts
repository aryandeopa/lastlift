import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NoColorSpace, Object3D, OctahedronGeometry, PlaneGeometry, RepeatWrapping, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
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
 * Swaps a solid door for one leaf of a grand old gate. Closed, the two leaves meet
 * in a ring that frames whoever is waiting, under a crown and over a rising sun.
 * It has had a few knocks since: a bent bar, a slipped crown, beads gone missing.
 * `side` is -1 for the left leaf.
 */
export function openGate(door: Object3D, side: -1 | 1) {
  let brass: MeshStandardMaterial | undefined;
  eachMesh(door, (mesh, material) => {
    if (material.name.startsWith('G_C99A48')) brass = material;
    mesh.visible = false;
  });
  if (!brass) throw new Error('Lift.glb door has no panel to open up');
  const { width, height, stile, sill, z, ring, bar, enamel } = gate;
  const metal: BufferGeometry[] = [], glaze: BufferGeometry[] = [];
  const slab = (list: BufferGeometry[], x0: number, x1: number, y0: number, y1: number, deep: number, at = 0) =>
    list.push(new BoxGeometry(x1 - x0, y1 - y0, deep).translate((side * (x0 + x1)) / 2, (y0 + y1) / 2, z + at));
  /** A round bar between two points. */
  const rod = (x0: number, y0: number, x1: number, y1: number, r: number, at = 0) => {
    const dx = side * (x1 - x0), dy = y1 - y0;
    metal.push(new CylinderGeometry(r, r, Math.hypot(dx, dy), 10).rotateZ(-Math.atan2(dx, dy)).translate((side * (x0 + x1)) / 2, (y0 + y1) / 2, z + at));
  };
  const bead = (x: number, y: number, r: number, tall = 1) => metal.push(new SphereGeometry(r, 12, 8).scale(1, tall, 0.8).translate(side * x, y, z));
  const hoop = (x: number, y: number, r: number, thick: number, from: number, sweep: number) =>
    metal.push(new TorusGeometry(r, thick, 10, Math.ceil(r * 40 + 14), sweep).rotateZ(from).scale(side, 1, 1).translate(side * x, y, z));

  // The frame. Between the leaves the upright breaks for the ring.
  slab(metal, width - stile, width, 0.01, height, 0.06);
  for (const [from, to] of [[0.01, 0.07], [sill, sill + 0.05], [height - 0.07, height]]) slab(metal, 0, width, from, to, 0.06);
  slab(metal, 0, 0.022, sill, ring.y - ring.r, 0.05);
  slab(metal, 0, 0.022, ring.y + ring.r + 0.36, height, 0.05);

  // The ring, two thin hoops with beads between them.
  hoop(0, ring.y, ring.r, 0.02, -Math.PI / 2, Math.PI);
  hoop(0, ring.y, ring.r + 0.075, 0.01, -Math.PI / 2, Math.PI);
  for (let i = 0; i < 9; i++) {
    if (side > 0 ? i === 6 || i === 7 : i === 2) continue;
    const a = -Math.PI / 2 + ((i + 0.5) / 9) * Math.PI;
    bead(Math.cos(a) * (ring.r + 0.042), ring.y + Math.sin(a) * (ring.r + 0.042), 0.017);
  }

  // The ring is filled in, so nobody can tell who is waiting until the leaves part.
  const plate = (outline: [number, number][]) => glaze.push(new ExtrudeGeometry(
    new Shape(outline.map(([x, y]) => new Vector2(side * x, y))), { depth: 0.012, bevelEnabled: false }).translate(0, 0, z - 0.012));
  const R = ring.r + 0.075, arc = Array.from({ length: 25 }, (_, i): [number, number] => {
    const a = -Math.PI / 2 + (i / 24) * Math.PI;
    return [Math.cos(a) * R, ring.y + Math.sin(a) * R];
  });
  plate(arc);
  // A shield behind the crown, for horns, and a skirt under the ring, for coats.
  plate([[0, ring.y], [0.5, ring.y], [0.5, ring.y + 0.62], [0.42, ring.y + 0.8], [0.24, ring.y + 0.86], [0.12, ring.y + 0.94], [0, ring.y + 1]]);
  plate([[0, sill], [width - stile, sill], [width - stile, sill + 0.13], [0.62, sill + 0.24], [0.52, ring.y - 0.3], [0, ring.y - 0.3]]);
  // A sunburst of brass petals. One has dropped off.
  hoop(0, ring.y, 0.4, 0.008, -Math.PI / 2, Math.PI);
  hoop(0, ring.y, 0.15, 0.014, -Math.PI / 2, Math.PI);
  metal.push(new SphereGeometry(0.12, 24, 12, side > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI).scale(1, 1, 0.3).translate(0, ring.y, z));
  for (let i = 0; i < 9; i++) {
    if (side > 0 && i === 2) continue;
    const long = i % 2 ? 0.375 : 0.515, wide = i % 2 ? 0.03 : 0.046;
    const petal = new Shape([[-0.012, 0.18], [0.012, 0.18], [wide, long - 0.07], [0, long], [-wide, long - 0.07]].map(([x, y]) => new Vector2(x, y)));
    const a = ((i + 0.5) / 9) * Math.PI;
    metal.push(new ExtrudeGeometry(petal, { depth: 0.01, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 2 })
      .rotateZ(-side * a).translate(0, ring.y, z + 0.004));
  }

  // Slim uprights that stop where the ring begins, each with a spear tip and a collar.
  const outer = ring.r + 0.085;
  for (let k = 1; k <= bar.count; k++) {
    const x = (k / (bar.count + 1)) * (width - stile), half = x < outer ? Math.sqrt(outer ** 2 - x * x) : 0;
    const runs = half > 0.04 ? [[sill + 0.05, ring.y - half], [ring.y + half, height - 0.07]] : [[sill + 0.05, height - 0.07]];
    for (const [from, to] of runs) {
      if (to - from < 0.05) continue;
      if (side > 0 ? k === bar.count : k === 2 && from < 1) {
        // Someone leaned on this one.
        const by = side > 0 ? 0.075 : 0.05, mid = from + (to - from) * 0.55;
        const bend = new CatmullRomCurve3([[x, from], [x, mid - 0.32], [x - by, mid], [x, mid + 0.32], [x, to]]
          .filter(([, y]) => y >= from && y <= to).map(([px, y]) => new Vector3(side * px, y, z)));
        metal.push(new TubeGeometry(bend, 24, bar.r, 10));
        continue;
      }
      rod(x, from, x, to, bar.r);
      if (to - from > 0.3) bead(x, (from + to) / 2, 0.02, 1.7);
    }
  }
  // Scrolls in the corners the ring leaves empty.
  for (const [y, up] of [[sill + 0.17, 1], [height - 0.19, -1]]) {
    hoop(0.8, y, 0.095, 0.011, up > 0 ? -2.6 : -1.1, 4.6);
    hoop(0.8, y, 0.045, 0.01, up > 0 ? 0.4 : 1.6, 4.4);
    bead(0.8, y, 0.018);
  }

  // Half a crown, over the ring.
  const crown = new Shape([[0, 0], [0.19, 0], [0.245, 0.17], [0.15, 0.1], [0.085, 0.205], [0.03, 0.1], [0, 0.25]].map(([x, y]) => new Vector2(x * side, y)));
  // The right half has slipped, and lost the ball off its tip.
  const slip = side > 0 ? -0.17 : 0.03, drop = ring.y + ring.r + (side > 0 ? 0.105 : 0.1);
  metal.push(new ExtrudeGeometry(crown, { depth: 0.022, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).rotateZ(slip).translate(0, drop, z - 0.011));
  for (const [x, y] of side > 0 ? [[0.085, 0.222]] : [[0.245, 0.185], [0.085, 0.222], [0, 0.268]]) {
    const c = Math.cos(slip), s = Math.sin(slip), px = side * x;
    bead(side * (px * c - y * s), drop + px * s + y * c, 0.02);
  }

  // Below the sill, a sun rises over oxblood enamel.
  slab(glaze, 0.012, width - stile, 0.07, sill, 0.028);
  hoop(0, 0.09, 0.13, 0.016, 0, Math.PI / 2);
  hoop(0, 0.09, 0.52, 0.009, 0, Math.PI / 2);
  for (let i = 0; i <= 8; i++) {
    // One ray has dropped off.
    if (side > 0 && i === 5) continue;
    const a = (i / 8) * (Math.PI / 2), long = i % 2 ? 0.44 : 0.52;
    rod(Math.cos(a) * 0.14, 0.09 + Math.sin(a) * 0.14, Math.cos(a) * long, 0.09 + Math.sin(a) * long, i % 2 ? 0.006 : 0.01, 0.014);
  }
  slab(metal, 0.62, width - stile - 0.05, 0.12, 0.135, 0.04);
  slab(metal, 0.62, width - stile - 0.05, sill - 0.065, sill - 0.05, 0.04);
  slab(metal, 0.62, 0.635, 0.12, sill - 0.05, 0.04);
  slab(metal, width - stile - 0.065, width - stile - 0.05, 0.12, sill - 0.05, 0.04);
  metal.push(new OctahedronGeometry(0.07).scale(0.8, 1.5, 0.3).translate(side * 0.775, (sill + 0.07) / 2, z + 0.02));

  const old = brass.clone();
  old.vertexColors = true;
  const spots = side > 0 ? [[0.9, 2.6, 0.5], [0.05, 0.1, 0.35], [0.62, 1.3, 0.22]] : [[-0.95, 0.65, 0.45], [-0.35, 2.05, 0.28]];
  door.add(cast(metal, old, (g) => tarnish(g, spots as [number, number, number][])), cast(glaze, new MeshStandardMaterial({ color: enamel, roughness: 0.16 })));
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
  const draw = (paints: Record<'night' | 'ivory' | 'wine' | 'gold' | 'chip' | 'under', string>, veins: boolean) => canvas(W, H, (g) => {
    g.scale(px, px);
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
  const finish = draw({ night: 'rgb(0,60,0)', ivory: 'rgb(0,74,0)', wine: 'rgb(0,62,0)', gold: 'rgb(0,66,235)', chip: 'rgb(0,230,0)', under: 'rgb(0,230,0)' }, false);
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
