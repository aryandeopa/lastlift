// Turns the exported GLBs into the small ones the game downloads.
// Usage: npm run models -- "<folder with the original .glb files>"
import { mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const from = process.argv[2];
const to = 'public/models';
if (!from) throw new Error('Say which folder holds the original .glb files');
await mkdir(to, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// Not used by the game, so not worth anyone's download.
const SKIP = new Set(['Lift_shaft.glb', 'Mutant_slightly_sad.glb']);
let before = 0, after = 0;
for (const name of (await readdir(from)).filter((f) => f.endsWith('.glb') && !SKIP.has(f))) {
  const doc = await io.read(join(from, name));
  await doc.transform(dedup(), weld(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10 }));
  await io.write(join(to, name), doc);
  const a = (await stat(join(from, name))).size, b = (await stat(join(to, name))).size;
  before += a; after += b;
  console.log(name.padEnd(26), `${(a / 1024).toFixed(0)} KB -> ${(b / 1024).toFixed(0)} KB`);
}
console.log(`Total ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
