// Gives a character from build-models.py its skeleton, and packs it into one
// body plus one small mesh per face. Every piece says what it is in its
// `part` extra, as "face|part|side", so weights only depend on where a corner sits.
import { joinPrimitives, weldPrimitive } from '@gltf-transform/functions';

const SPREAD = Math.PI / 4, SHOULDER = [0.2, 1.07];
/** A joint partway down an arm that is held out to the side. */
const alongArm = (d) => [SHOULDER[0] + Math.sin(SPREAD) * d, SHOULDER[1] - Math.cos(SPREAD) * d, 0];

/** Name, parent, and the joint's place in the modelled pose (x is mirrored for the right side). */
const BONES = [
  ['hips', null, [0, 0.66, 0]],
  ['chest', 'hips', [0, 0.8, 0]],
  ['head', 'chest', [0, 1.17, -0.01]],
  ...['L', 'R'].flatMap((s) => {
    const flip = ([x, y, z]) => [s === 'L' ? x : -x, y, z];
    return [
      [`eye${s}`, 'head', flip([0.105, 1.45, 0.2])],
      [`arm${s}`, 'chest', flip(alongArm(0))],
      [`elbow${s}`, `arm${s}`, flip(alongArm(0.225))],
      [`hand${s}`, `elbow${s}`, flip(alongArm(0.445))],
      [`thigh${s}`, 'hips', flip([0.097, 0.68, 0])],
      [`shin${s}`, `thigh${s}`, flip([0.099, 0.38, 0])],
      [`foot${s}`, `shin${s}`, flip([0.101, 0.08, 0])],
    ];
  }),
];
const INDEX = Object.fromEntries(BONES.map(([name], i) => [name, i]));
const step = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

/** Bones and weights for one corner. */
function hold(part, side, [x, y, z]) {
  const two = (a, b, t) => [[a, 1 - t], [b, t]];
  switch (part) {
    case 'foot': return [[`foot${side}`, 1]];
    case 'hand': return [[`hand${side}`, 1]];
    case 'eye': return [[`eye${side}`, 1]];
    case 'leg': return y > 0.5 ? two(`thigh${side}`, 'hips', step(0.62, 0.74, y) * 0.7) : two(`shin${side}`, `thigh${side}`, step(0.3, 0.46, y));
    case 'neck': return two('chest', 'head', step(1.1, 1.2, y));
    // Long hair follows the head at the top and rests on the shoulders lower down.
    case 'head': return two('chest', 'head', 0.25 + 0.75 * step(0.92, 1.22, y));
    case 'coat': {
      const s = x > 0 ? 'L' : 'R', dx = Math.abs(x) - SHOULDER[0], dy = y - SHOULDER[1];
      const along = dx * Math.sin(SPREAD) - dy * Math.cos(SPREAD), off = Math.hypot(dx * Math.cos(SPREAD) + dy * Math.sin(SPREAD), z);
      const sleeve = step(-0.03, 0.065, along) * (1 - step(0.086, 0.118, off)), fore = step(0.16, 0.29, along), torso = step(0.64, 0.96, y);
      return [['hips', (1 - sleeve) * (1 - torso)], ['chest', (1 - sleeve) * torso], [`arm${s}`, sleeve * (1 - fore)], [`elbow${s}`, sleeve * fore]];
    }
    default: return two('hips', 'chest', step(0.64, 0.96, y));
  }
}

export const isCharacter = (name) => /^(Human|Mutant|Operator)/.test(name);

export function rig(doc) {
  const root = doc.getRoot(), buffer = root.listBuffers()[0], scene = root.listScenes()[0];
  const accessor = (array, type) => doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  const groups = new Map();
  for (const node of root.listNodes()) {
    const { part: label } = node.getExtras();
    if (!label || !node.getMesh()) continue;
    const [face, part, side] = label.split('|');
    for (const p of node.getMesh().listPrimitives()) {
      const at = p.getAttribute('POSITION'), count = at.getCount(), joints = new Uint8Array(count * 4), weights = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        hold(part, side, at.getElement(i, [])).filter(([, w]) => w > 0.002).forEach(([bone, w], k) => { joints[i * 4 + k] = INDEX[bone]; weights[i * 4 + k] = w; });
        const sum = weights.subarray(i * 4, i * 4 + 4).reduce((a, b) => a + b);
        for (let k = 0; k < 4; k++) weights[i * 4 + k] /= sum;
      }
      p.setAttribute('JOINTS_0', accessor(joints, 'VEC4')).setAttribute('WEIGHTS_0', accessor(weights, 'VEC4'));
      weldPrimitive(p);
      const byLook = groups.get(face) ?? groups.set(face, new Map()).get(face), look = p.getMaterial();
      byLook.set(look, [...(byLook.get(look) ?? []), p]);
    }
    node.dispose();
  }

  const skin = doc.createSkin('skeleton'), bones = {}, inverse = new Float32Array(BONES.length * 16);
  BONES.forEach(([name, parent, place], i) => {
    const from = parent ? BONES[INDEX[parent]][2] : [0, 0, 0];
    bones[name] = doc.createNode(name).setTranslation(place.map((v, k) => v - from[k]));
    (parent ? bones[parent] : scene).addChild(bones[name]);
    skin.addJoint(bones[name]);
    inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -place[0], -place[1], -place[2], 1], i * 16);
  });
  skin.setInverseBindMatrices(accessor(inverse, 'MAT4')).setSkeleton(bones.hips);
  for (const [face, byLook] of groups) {
    const mesh = doc.createMesh(face);
    for (const list of byLook.values()) mesh.addPrimitive(list.length > 1 ? joinPrimitives(list) : list[0]);
    scene.addChild(doc.createNode(face === 'all' ? 'Body' : `Face_${face}`).setMesh(mesh).setSkin(skin));
  }
}
