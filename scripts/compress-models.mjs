// Turns the exported GLBs into the small ones the game downloads, and gives the characters skeletons.
// Usage: npm run models -- "<folder with the original .glb files>" "<folder build-models.py wrote>"
import { mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { isScenery, lighten } from './lighten.mjs';
import { isCharacter, rig } from './rig.mjs';

const [, , from, rebuilt] = process.argv;
const to = 'public/models';
if (!from || !rebuilt) throw new Error('Say which folders hold the original and the rebuilt .glb files');
await mkdir(to, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// The lift and lobbies come from the originals, and everything rebuilt comes from the second folder.
const glbs = async (folder) => (await readdir(folder)).filter((f) => f.endsWith('.glb')).map((name) => ({ name, folder }));
const better = await glbs(rebuilt);
const plain = (await glbs(from)).filter(({ name }) => /^(Lift|Lobby_day|Lobby_night|Hotel)\.glb$/.test(name) && !better.some((b) => b.name === name));
let before = 0, after = 0;
for (const { name, folder } of [...plain, ...better]) {
  const doc = await io.read(join(folder, name));
  if (isCharacter(name)) rig(doc);
  if (isScenery(name)) await lighten(doc, name);
  await doc.transform(dedup(), weld(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10 }));
  await io.write(join(to, name), doc);
  const a = (await stat(join(folder, name))).size, b = (await stat(join(to, name))).size;
  before += a; after += b;
  console.log(name.padEnd(26), `${(a / 1024).toFixed(0)} KB -> ${(b / 1024).toFixed(0)} KB`);
}
console.log(`Total ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
