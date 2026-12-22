import { Color, Group, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { COLORS, GUESTS } from '../config';
import type { CharacterModel } from '../game/schedule';

const EVERYDAY = [
  'Human_man_happy', 'Human_man_sad', 'Human_man_angry',
  'Human_woman_happy', 'Human_woman_sad', 'Human_woman_angry',
  'Mutant_happy', 'Mutant_sad', 'Mutant_angry',
] as const satisfies readonly CharacterModel[];
export const CHARACTER_MODELS: readonly CharacterModel[] = GUESTS.useSlightlySad ? [...EVERYDAY, 'Mutant_slightly_sad'] : EVERYDAY;
export const MODEL_NAMES = ['Hotel', 'Lift', 'Lobby_day', 'Lobby_night', 'Operator_happy', ...CHARACTER_MODELS] as const;
export type ModelName = (typeof MODEL_NAMES)[number];
export type Models = Record<ModelName, Group>;

export async function loadModels(onProgress: (fraction: number) => void): Promise<Models> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  const entries = await Promise.all(
    MODEL_NAMES.map(async (name) => {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
      onProgress(++done / MODEL_NAMES.length);
      return [name, gltf.scene] as const;
    }),
  );
  const models = Object.fromEntries(entries) as Models;
  fixShutButton(models.Lift);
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
  const root = models[name].clone(true);
  const trim = new Color(hoodie).multiplyScalar(0.8);
  const cloned = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  eachMesh(root, (mesh, material) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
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

/** Frees the materials that were made for this one character. */
export function retire(root: Object3D) {
  eachMesh(root, (_, material) => {
    if (material.name.startsWith('G_Hoodie')) material.dispose();
  });
}
