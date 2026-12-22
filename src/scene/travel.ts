import {
  BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry,
  RepeatWrapping, SRGBColorSpace,
} from 'three';
import { Light, TRAVEL } from '../config';
import { eachMesh } from './load';

const { floorHeight, doorway, gate } = TRAVEL;

function box(w: number, h: number, d: number, x: number, y: number, z: number, material: MeshStandardMaterial | MeshBasicMaterial) {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Swaps a solid door for a frame with an open top half behind the brass bars,
 * so the floors can be seen going past. `side` is -1 for the left door.
 */
export function openGate(door: Object3D, side: -1 | 1) {
  let brass: MeshStandardMaterial | undefined;
  eachMesh(door, (mesh, material) => {
    if (!material.name.startsWith('G_C99A48')) return;
    brass = material;
    mesh.visible = false;
  });
  if (!brass) throw new Error('Lift.glb door has no panel to open up');
  const { width, height, stile, sill, head, thick, z } = gate;
  const mid = (side * width) / 2;
  const part = (w: number, from: number, to: number, x: number) => door.add(box(w, to - from, thick, x, (from + to) / 2, z, brass!));
  part(width, 0.01, sill, mid);
  part(width, head, height, mid);
  part(stile, sill, head, side * (stile / 2));
  part(stile, sill, head, side * (width - stile / 2));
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

/** The lift's floor: polished green and oxblood marble with brass between the slabs. */
export function marble(brass: MeshStandardMaterial): { group: Group; stone: Mesh; material: MeshStandardMaterial } {
  const { half, near, far, border, slab, stone, vein, other, otherVein } = TRAVEL.floor;
  const S = 1024, h = S / 2;
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const slabs = canvas(S, S, (g) => {
    for (const [cx, cy, base, line] of [[0, 0, stone, vein], [1, 0, other, otherVein], [0, 1, other, otherVein], [1, 1, stone, vein]] as const) {
      g.save();
      g.beginPath();
      g.rect(cx * h, cy * h, h, h);
      g.clip();
      g.fillStyle = base;
      g.fillRect(cx * h, cy * h, h, h);
      g.strokeStyle = line;
      for (let i = 0; i < 26; i++) {
        let x = (cx + rand()) * h, y = (cy + rand()) * h, a = rand() * 6.28;
        g.globalAlpha = 0.08 + rand() * 0.3;
        g.lineWidth = 0.6 + rand() * 3;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 9; k++) { a += (rand() - 0.5) * 1.3; x += Math.cos(a) * 42; y += Math.sin(a) * 42; g.lineTo(x, y); }
        g.stroke();
      }
      g.restore();
    }
    // Brass strips, and a small brass diamond where four slabs meet.
    g.fillStyle = '#e0ad4c';
    for (const p of [0, h, S]) { g.fillRect(p - 4, 0, 8, S); g.fillRect(0, p - 4, S, 8); }
    for (const x of [0, h, S]) for (const y of [0, h, S]) {
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-30, -30, 60, 60); g.restore();
    }
  });
  const long = far - near;
  slabs.repeat.set((half * 2) / (slab * 2), long / (slab * 2));
  slabs.offset.x = 0.5 - slabs.repeat.x / 2;
  const group = new Group();
  const lay = (w: number, l: number, x: number, z: number, y: number, m: MeshStandardMaterial) => {
    const mesh = new Mesh(new PlaneGeometry(w, l), m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const material = new MeshStandardMaterial({ map: slabs, roughness: 0.3 });
  const top = lay(half * 2, long, 0, (near + far) / 2, 0, material);
  const inset = half - 0.14;
  for (const x of [-inset, inset]) lay(border, long, x, (near + far) / 2, 0.002, brass);
  lay(inset * 2 + border, border, 0, 0.16, 0.002, brass);
  return { group, stone: top, material };
}
