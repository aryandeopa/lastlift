import { Color, Group, Mesh, MeshStandardMaterial, Object3D, SkinnedMesh } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { COLORS, FINISH } from '../config';
import type { Mood } from '../game/rules';
import type { CharacterModel } from '../game/schedule';
import { makeTwins, skipUnseen } from './far';

const PEOPLE = ['Human_man', 'Human_woman', 'Mutant', 'Operator'] as const;
export const FILES = ['Hotel', 'Lift', 'Lobby_day', 'Lobby_night', ...PEOPLE] as const;
const MOODS: readonly Mood[] = ['happy', 'sad', 'angry', 'sleepy', 'scared'];
export const EVERYONE = (['Human_man', 'Human_woman', 'Mutant'] as const).flatMap((body) => MOODS.map((mood): CharacterModel => `${body}_${mood}`));
/** A body and the face it wears. */
export type ModelName = CharacterModel | 'Operator_happy';
export type Models = Record<(typeof FILES)[number], Group>;

export async function loadModels(onProgress: (fraction: number) => void): Promise<Models> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  const entries = await Promise.all(
    FILES.map(async (name) => {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
      onProgress(++done / FILES.length);
      return [name, gltf.scene] as const;
    }),
  );
  const models = Object.fromEntries(entries) as Models;
  fixShutButton(models.Lift);
  await makeTwins(PEOPLE.map((name) => models[name]));
  return models;
}

export function eachMesh(root: Object3D, fn: (mesh: Mesh, material: MeshStandardMaterial) => void) {
  root.traverse((o) => {
    if ((o as Mesh).isMesh) fn(o as Mesh, (o as Mesh).material as MeshStandardMaterial);
  });
}

/** The exported Shut button is orange. It has to read as clearly red. */
function fixShutButton(lift: Object3D) {
  const paint = (node: string, hex: string) => {
    const root = lift.getObjectByName(node);
    if (!root) throw new Error(`Lift.glb has no ${node} node`);
    eachMesh(root, (mesh, material) => {
      const own = material.clone();
      own.color.set(hex).multiplyScalar(0.35);
      own.emissive.set(hex);
      own.emissiveIntensity = 0.7;
      mesh.material = own;
    });
  };
  paint('Button_Shut', COLORS.shut);
  paint('Button_LetIn', COLORS.letIn);
}

/** A fresh character. Mutants get their own hoodie colour, unrelated to mood. */
export function spawn(models: Models, name: ModelName, hoodie: string): Group {
  const cut = name.lastIndexOf('_'), body = name.slice(0, cut) as (typeof PEOPLE)[number], mood = name.slice(cut + 1);
  const root = clone(models[body]) as Group;
  for (const face of root.children.filter((c) => c.name.startsWith('Face_') && c.name !== `Face_${mood}`)) root.remove(face);
  const trim = new Color(hoodie).multiplyScalar(0.8);
  const cloned = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  eachMesh(root, (mesh, material) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Arms and legs move outside the box measured for the standing pose.
    skipUnseen(mesh);
    if (material.name.endsWith('_r45_m0')) material.roughness = FINISH.skin;
    if (!material.name.startsWith('G_Hoodie')) return;
    let own = cloned.get(material);
    if (!own) {
      own = material.clone();
      if (material.name.startsWith('G_HoodieTrim')) own.color.copy(trim);
      else own.color.set(hoodie);
      cloned.set(material, own);
    }
    mesh.material = own;
  });
  return root;
}

/** Frees the materials and skeleton that were made for this one character. */
export function retire(root: Object3D) {
  eachMesh(root, (mesh, material) => {
    if (material.name.startsWith('G_Hoodie')) material.dispose();
    (mesh as SkinnedMesh).skeleton?.dispose();
  });
}
