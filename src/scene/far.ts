import { BufferGeometry, Mesh, Object3D, Sphere, Vector3, type SkinnedMesh } from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { FAR } from '../config';
import { eachMesh } from './load';

/** Every shape with a simpler twin for when it is far off, blurred or only casting a shadow. */
const twins = new WeakMap<BufferGeometry, BufferGeometry>();

/** Works out the twins. They share the full shape's corners, so all they add is a short list of triangles. */
export async function makeTwins(roots: Object3D[]) {
  await MeshoptSimplifier.ready;
  const at = new Vector3();
  for (const root of roots) eachMesh(root, ({ geometry }) => {
    const { index, attributes: { position } } = geometry;
    if (!index || index.count < FAR.least * 3 || twins.has(geometry)) return;
    const spots = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) at.fromBufferAttribute(position, i).toArray(spots, i * 3);
    const [short] = MeshoptSimplifier.simplify(new Uint32Array(index.array), spots, 3, Math.floor((index.count * FAR.share) / 3) * 3, FAR.error);
    const twin = new BufferGeometry();
    for (const [name, a] of Object.entries(geometry.attributes)) twin.setAttribute(name, a);
    twin.setIndex([...short]);
    twin.boundingSphere = geometry.boundingSphere;
    twin.boundingBox = geometry.boundingBox;
    twins.set(geometry, twin);
  });
}

/** Swaps to the simple shapes for good. */
export function useTwins(root: Object3D) {
  eachMesh(root, (mesh) => { mesh.geometry = twins.get(mesh.geometry) ?? mesh.geometry; });
}

/** Draws something with the simple shapes, then puts the full ones back. */
export function withTwins(meshes: Iterable<Mesh>, draw: () => void) {
  const full: [Mesh, BufferGeometry][] = [];
  for (const mesh of meshes) {
    const twin = twins.get(mesh.geometry);
    if (!twin) continue;
    full.push([mesh, mesh.geometry]);
    mesh.geometry = twin;
  }
  draw();
  for (const [mesh, geometry] of full) mesh.geometry = geometry;
}

/** Room for a person in any pose, so someone out of view is not drawn at all. */
export function skipUnseen(mesh: Mesh) {
  (mesh as SkinnedMesh).boundingSphere = new Sphere(new Vector3(0, 1, 0), FAR.personReach);
  mesh.frustumCulled = true;
}

/** Empties the parts of a lobby that can never be seen through the lift's doorway from any place the camera goes. */
export function emptyUnseen(lobby: Object3D) {
  const { doorway, spread } = FAR.lobby, at = new Vector3();
  lobby.updateMatrixWorld(true);
  // Gathered first, because some of them leave.
  const all: Mesh[] = [];
  eachMesh(lobby, (mesh) => all.push(mesh));
  for (const mesh of all) {
    const { geometry } = mesh, { index } = geometry;
    // Walls and frames out of view still shape the sunlight that falls in.
    if (!index || mesh.castShadow) continue;
    const side = Array.from({ length: geometry.attributes.position.count }, (_, i) => {
      at.fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(mesh.matrixWorld);
      const edge = doorway + spread * Math.max(0, -at.z);
      return at.x > edge ? 1 : at.x < -edge ? -1 : 0;
    });
    const kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (!side[a] || side[a] !== side[b] || side[a] !== side[c]) kept.push(a, b, c);
    }
    if (kept.length === index.count) continue;
    if (!kept.length) { mesh.removeFromParent(); geometry.dispose(); continue; }
    const less = new BufferGeometry();
    for (const [name, a] of Object.entries(geometry.attributes)) less.setAttribute(name, a);
    less.setIndex(kept);
    mesh.geometry = less;
  }
}
