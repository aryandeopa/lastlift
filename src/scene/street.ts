import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, PlaneGeometry, Points, PointsMaterial, Shape, ShapeGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TITLE } from '../config';
import { eachMesh } from './load';

const { street, dusk } = TITLE;

/** Repaints the skyline and the ground for dusk, so the hotel and its sign stand out against them. */
export function paintTown(hotel: Object3D) {
  eachMesh(hotel, (mesh, material) => {
    const colour = dusk.paint[material.name.slice(0, 8) as keyof typeof dusk.paint];
    if (!colour || (material.name.startsWith('G_FFD58A') && !material.name.includes('e160'))) return;
    const own = material.clone();
    own.color.set(colour);
    if (material.name.startsWith('G_FFD58A')) { own.emissive.set(colour); own.emissiveIntensity = 1.6; }
    mesh.material = own;
  });
}

/** What the old hotel stands on: a pavement, a cobbled road, a carpet out to the kerb and light under the lamps. */
export function makeStreet(): Group {
  const group = new Group(), TOP = -0.1;
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const parts: BufferGeometry[] = [];
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const box = (x0: number, x1: number, y1: number, z0: number, z1: number, colour: string, turn = 0) => {
    const g = new BoxGeometry(x1 - x0, 0.2, z1 - z0).rotateY(turn).translate((x0 + x1) / 2, TOP + y1 - 0.1, (z0 + z1) / 2);
    const c = new Color(colour), n = g.attributes.position.count, all = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) all.set([c.r, c.g, c.b], i * 3);
    parts.push(g.setAttribute('color', new BufferAttribute(all, 3)));
  };
  const { walk, road, wide } = street;
  // Paving slabs, no two quite the same, with a couple missing.
  for (let x = -wide; x < wide; x += 1.5) for (let row = 0; row < 3; row++) {
    const z = walk[0] + row * ((walk[1] - walk[0]) / 3), shade = rand();
    if (shade > 0.965) continue;
    box(x + 0.03, x + 1.47, 0.035 + shade * 0.025, z + 0.03, z + (walk[1] - walk[0]) / 3 - 0.03, shade < 0.33 ? '#8d5f78' : shade < 0.7 ? '#7f5470' : '#9a6b80');
  }
  box(-wide, wide, 0.09, walk[1], walk[1] + 0.22, '#c08a86');
  box(-wide, wide, 0.012, road[0], road[1], '#38213f');
  for (let x = -wide; x < wide; x += 3.4) box(x, x + 1.7, 0.024, 8.1, 8.28, '#e9bd7a', (rand() - 0.5) * 0.02);
  // The carpet, a little off straight.
  box(-1.0, 1.0, 0.075, 2.6, walk[1] + 0.1, '#e0a94a', 0.02);
  box(-0.86, 0.86, 0.085, 2.6, walk[1] + 0.12, '#b01c26', 0.02);
  const ground = new Mesh(mergeGeometries(parts.map((p) => p.toNonIndexed())), paint);
  ground.receiveShadow = true;
  group.add(ground);

  const glow = softDisc();
  for (const [x, z] of street.lamps) {
    const pool = new Mesh(new PlaneGeometry(4.2, 3.4), new MeshBasicMaterial({ map: glow, color: '#ff9d4a', transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, fog: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, TOP + 0.11, z + 0.2);
    group.add(pool);
  }
  return group;
}

/** Fat paper clouds that drift, and the first stars. */
export class DuskSky {
  readonly group = new Group();
  private clouds: { mesh: Mesh; home: number; pace: number }[] = [];

  constructor() {
    dusk.clouds.forEach(([x, y, z, size, tint], i) => {
      const puffs = [[-1.6, 0, 0.6], [-0.75, 0, 1.15], [0.3, 0, 1.55], [1.2, 0, 1.0], [1.85, 0, 0.5]];
      const g = mergeGeometries([
        ...puffs.map(([px, py, r]) => new ShapeGeometry(new Shape().absarc(px * (i % 2 ? -1 : 1), py, r, 0, Math.PI, false), 18)),
      ].map((p) => p.toNonIndexed()));
      const mesh = new Mesh(g, new MeshBasicMaterial({ color: tint, fog: false, toneMapped: false }));
      mesh.position.set(x, y, z);
      mesh.scale.set(size, size * 0.8, 1);
      this.group.add(mesh);
      this.clouds.push({ mesh, home: x, pace: 0.05 + (i % 3) * 0.02 });
    });
    const spots = new Float32Array(dusk.stars * 3);
    let seed = 19;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < dusk.stars; i++) {
      const round = (rand() - 0.5) * 2.4, up = 0.26 + rand() * 0.5;
      spots.set([Math.sin(round) * 170 * Math.cos(up), Math.sin(up) * 170, -Math.cos(round) * 170 * Math.cos(up)], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(spots, 3));
    this.group.add(new Points(g, new PointsMaterial({ color: '#ffe9c4', size: 0.75, map: softDisc(), transparent: true, depthWrite: false, fog: false, toneMapped: false })));
  }

  drift(seconds: number) {
    for (const { mesh, home, pace } of this.clouds) mesh.position.x = home + Math.sin(seconds * pace) * 3;
  }
}

function softDisc() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!, fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.35, 'rgba(255,255,255,.5)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}
