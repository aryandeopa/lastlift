import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Shape, ShapeGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A few knocks for an old hotel. Drawn chunky, like the rest of the game:
 * nothing here is grime, and none of it sits where a face has to be read.
 */

/** A zigzag crack that tapers to a point, lying flat in x and y. `steps` are x, y and width. */
export function crackShape(steps: [number, number, number][]): Shape {
  const left: Vector2[] = [], right: Vector2[] = [];
  steps.forEach(([x, y, w], i) => {
    const [ax, ay] = steps[Math.max(0, i - 1)], [bx, by] = steps[Math.min(steps.length - 1, i + 1)];
    const long = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / long, ny = (bx - ax) / long;
    left.push(new Vector2(x + nx * w, y + ny * w));
    right.unshift(new Vector2(x - nx * w, y - ny * w));
  });
  return new Shape([...left, ...right]);
}

const dark = new MeshStandardMaterial({ color: '#2a120b', roughness: 0.95 });
const crack = (steps: [number, number, number][]) => new Mesh(new ShapeGeometry(crackShape(steps)), dark);

/** A plank with a nail at each end. */
function plank(long: number, wide: number, wood: MeshStandardMaterial, iron: MeshStandardMaterial) {
  const group = new Group();
  const board = new Mesh(new BoxGeometry(long, wide, 0.045), wood);
  board.castShadow = board.receiveShadow = true;
  const nails = [-1, 1].map((s) => new CylinderGeometry(0.022, 0.022, 0.02, 10).rotateX(Math.PI / 2).translate(s * (long / 2 - 0.08), 0.01 * s, 0.03));
  group.add(board, new Mesh(mergeGeometries(nails), iron));
  return group;
}

const place = <T extends Group | Mesh>(thing: T, x: number, y: number, z: number, tilt = 0, turn = 0) => {
  thing.position.set(x, y, z);
  thing.rotation.set(0, turn, tilt, 'YXZ');
  return thing;
};

/** Two planks over one corner of the lobby window, and a crack running down from the ceiling. */
export function lobbyWear(): Group {
  const wood = new MeshStandardMaterial({ color: '#9a6236', roughness: 0.75 }), iron = new MeshStandardMaterial({ color: '#4b4440', roughness: 0.5, metalness: 0.6 });
  const group = new Group();
  group.add(
    place(plank(1.5, 0.2, wood, iron), -1.6, 2.5, -8.72, 0.3),
    place(plank(1.35, 0.19, wood, iron), -1.52, 2.12, -8.7, -0.16),
    place(crack([[0, 0, 0.035], [0.06, -0.16, 0.03], [-0.05, -0.3, 0.026], [0.05, -0.47, 0.018], [0, -0.62, 0.001]]), 2.62, 3.46, -8.92),
  );
  return group;
}

/** Inside the lift: a cracked panel, and another mended with a plank. */
export function liftWear(): Group {
  const wood = new MeshStandardMaterial({ color: '#8a5630', roughness: 0.6 }), iron = new MeshStandardMaterial({ color: '#4b4440', roughness: 0.5, metalness: 0.6 });
  const group = new Group();
  group.add(
    place(crack([[0, 0, 0.02], [0.05, -0.1, 0.018], [-0.03, -0.19, 0.015], [0.03, -0.3, 0.01], [0.01, -0.4, 0.001]]), 1.17, 2.86, 0.03),
    place(plank(0.62, 0.13, wood, iron), -1.765, 2.2, 1.35, 0.22, Math.PI / 2),
  );
  return group;
}

/** Paints soft green tarnish into the corners of brass. `spots` are x, y and size. */
export function tarnish(g: BufferGeometry, spots: readonly (readonly [number, number, number])[]) {
  const at = g.getAttribute('position'), colours = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    let much = 0;
    for (const [x, y, r] of spots) much = Math.max(much, 1 - Math.hypot(at.getX(i) - x, at.getY(i) - y) / r);
    const t = Math.min(1, Math.max(0, much) * 1.8);
    colours.set([1 - 0.62 * t, 1 - 0.12 * t, 1 + 0.35 * t], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(colours, 3));
  return g;
}
