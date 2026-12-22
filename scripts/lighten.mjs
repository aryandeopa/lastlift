// Takes corners out of scenery that is only ever seen from a distance. The roof sign keeps every one of its own.
import { dequantize, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

/** How far a surface may move, in metres. About half a pixel from where the camera stands. */
const MOVES = { 'Hotel.glb': 0.008, 'Lobby_day.glb': 0.003, 'Lobby_night.glb': 0.003 };
/** Leaves, trunks and pots: round, small and far away. Everything else has edges or lights that would show. */
const ROUND = /^G_(2F7A45|3F8A4C|5A2C17_r80|B7652E|6E2B19)/;

export const isScenery = (name) => name in MOVES;

export async function lighten(doc, name) {
  await MeshoptSimplifier.ready;
  await doc.transform(dequantize(), weld());
  const all = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
  const triangles = (p) => p.getIndices().getCount() / 3, total = () => all.reduce((n, p) => n + triangles(p), 0), before = total();
  for (const p of all) {
    const paint = p.getMaterial()?.getName() ?? '', was = triangles(p);
    if (!ROUND.test(paint) || was < 500) continue;
    const at = p.getAttribute('POSITION'), lo = at.getMin([]), hi = at.getMax([]), size = Math.max(...lo.map((v, i) => hi[i] - v));
    simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.12, error: MOVES[name] / size });
    console.log(`    ${paint} ${was} -> ${triangles(p)}`);
  }
  console.log(`  ${name}: ${before} -> ${total()} triangles`);
}
