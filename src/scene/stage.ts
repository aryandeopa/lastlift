import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CustomToneMapping, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, Shape, ShapeGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { CAMERA, COLORS, DUSK, FINISH, Light, LIGHTS, PLACE, QUALITY, ROW, TRAVEL, Vec3 } from '../config';
import type { Answer } from '../game/rules';
import { Finish, lacquer, Mirror } from './finish';
import { LightRig } from './lights';
import { eachMesh, EVERYONE, ModelName, Models, retire, spawn } from './load';
import { installToneMapping } from './tonemap';
import { Haze } from './air';
import { clench, Row } from './row';
import { Bodies, lampLight } from './trace';
import { emptyUnseen, withTwins } from './far';
import { marble, brassGate, Shaft } from './travel';
import { liftWear, lobbyWear } from './wear';

/**
 * Puts a node inside an empty parent, so it can be moved without touching its
 * own transform. Compressed models keep their scale and offset there.
 */
function movable(root: Object3D, name: string): Object3D {
  const node = root.getObjectByName(name);
  if (!node?.parent) throw new Error(`Lift.glb has no ${name} node`);
  const handle = new Group();
  node.parent.add(handle);
  handle.add(node);
  return handle;
}

const SHADOW_CASTERS = ['G_D9A15B', 'G_5D6CA6', 'G_6E3C20', 'G_3A3158', 'G_D9A441', 'G_A3202C', 'G_4B2A66'];

/** The floor seen through the gate during a ride. */
export interface InView { old: boolean; up: number }

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.3, 80);
  readonly renderer: WebGLRenderer;
  /** Changes with the screen, so faces stay readable on small ones. */
  guestStartZ = PLACE.guestStart[2];
  private lightAt = 0;
  private dim = 0;
  private red = 0;
  private shaking = 0;
  private buttons: Record<Answer, Object3D>;
  private ray = new Raycaster();
  readonly finish: Finish;
  private mirror: Mirror;
  private bodies = new Bodies();
  private bodyLight = { value: lampLight(0) };
  private lobbyPolish = { value: 1 };
  private liftPolish = { value: 1 };
  /** The glowing ring in the lift's ceiling. */
  private bulb!: MeshStandardMaterial;
  /** Paints that turn from their own colour to a cooler one at night. */
  private dusk: { paint: Color; day: Color; night: Color }[] = [];
  private quality = 0;
  private menu = false;
  private menuStep = 0;
  private gaps: number[] = [];
  private lastFrame = 0;
  private odd = false;
  private bob = 0;
  private roll = 0;
  private shaft: Shaft;
  private rig: LightRig;
  private haze = new Haze();
  private lampNow = new Vector3();
  private risen = 0;
  private row = new Row();
  /** How far the camera has moved in on a row, 0 to 1. */
  private close = 0;
  private people = new Map<Group, Mesh[]>();
  private doorL: Object3D;
  private doorR: Object3D;

  constructor(canvas: HTMLCanvasElement, private models: Models) {
    installToneMapping();
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }));
    // Only finished pictures reach the canvas. Edges are smoothed before that, in `Finish`.
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = CustomToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    // Each frame draws the scene twice, but its shadows only once.
    r.shadowMap.autoUpdate = false;
    this.finish = new Finish(r);
    this.mirror = new Mirror(r);
    this.scene.background = new Color(0x000000);

    const lift = models.Lift;
    for (const set of [lift, models.Lobby_day, models.Lobby_night]) {
      eachMesh(set, (mesh, material) => {
        mesh.receiveShadow = true;
        if (set !== lift && material.name.startsWith('G_Tile')) this.mirror.polish(mesh, material, this.lobbyPolish);
        // In the lobby only the walls, window frames and curtains throw a shadow anyone can see.
        mesh.castShadow = set === lift || SHADOW_CASTERS.some((c) => material.name.startsWith(c));
      });
      this.scene.add(set);
    }
    this.scene.add(liftExtension(lift), liftWear());
    for (const lobby of [models.Lobby_day, models.Lobby_night]) lobby.add(lobbyWear());
    let brass: MeshStandardMaterial | undefined;
    eachMesh(lift, (mesh, material) => {
      if (material.name.startsWith('G_Tile')) mesh.visible = false;
      if (material.name.startsWith('G_D9A441')) brass = material;
      if (material.name.startsWith('G_FFE6B5')) this.bulb = material;
      const gloss = FINISH.lacquer[material.name.slice(0, 8)];
      if (gloss) lacquer(material, gloss, this.bodies, this.bodyLight);
      const tint = DUSK.paint[material.name.slice(0, 8)];
      if (tint) this.cools(material, tint);
    });
    moonlit(models.Lobby_night);
    if (!brass || !this.bulb) throw new Error('Lift.glb has no brass or no lamp');
    const floor = marble();
    this.mirror.polish(floor.stone, floor.material, this.liftPolish, this.bodies);
    this.cools(floor.material, DUSK.floor);
    this.cools(floor.behind, DUSK.behind);
    this.scene.add(floor.group);
    this.shaft = new Shaft(brass);
    this.scene.add(this.shaft.group);
    this.doorL = movable(lift, 'DoorL');
    this.doorR = movable(lift, 'DoorR');
    brassGate(this.doorL, -1);
    brassGate(this.doorR, 1);
    for (const door of [this.doorL, this.doorR]) eachMesh(door, (_, material) => { if (material.name.startsWith('G_C99A48')) this.cools(material, DUSK.gate); });
    this.rig = new LightRig(r, this.scene);
    this.scene.add(this.haze.group, this.row.group);

    this.buttons = { letIn: movable(lift, 'Button_LetIn'), shut: movable(lift, 'Button_Shut') };

    this.setLight('day');
    this.setDoors(0);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  /** Draws every model once, so nothing compiles or uploads during a turn. */
  warmUp() {
    const cast = EVERYONE.map((name) => this.addCharacter(name, COLORS.hoodies[0]));
    for (const c of cast) { c.position.set(0, 0, 1); clench(c)(1); }
    this.row.set(1, 1);
    this.models.Lobby_day.visible = this.models.Lobby_night.visible = true;
    this.shaft.rest();
    this.setDoors(1);
    for (const c of cast) c.visible = false;
    this.renderer.shadowMap.needsUpdate = true;
const paint = (set: Object3D) => { const all = new Set<MeshStandardMaterial>(); eachMesh(set, (_, m) => all.add(m)); return [...all]; };
    // Neither the haze nor the red glare of a row belongs in the reflections.
    this.haze.group.visible = this.row.group.visible = false;
    this.rig.photograph((light) => {
      this.arrive(light);
      this.setLight(light);
      this.renderer.shadowMap.needsUpdate = true;
    }, { day: paint(this.models.Lobby_day), night: paint(this.models.Lobby_night) });
    // The reflections above have seen all of the lobbies. From now on only the doorway's view of them counts.
    for (const lobby of [this.models.Lobby_day, this.models.Lobby_night]) emptyUnseen(lobby);
    this.haze.group.visible = this.row.group.visible = true;
    for (const c of cast) c.visible = true;
    this.models.Lobby_day.visible = this.models.Lobby_night.visible = true;
    this.shaft.showAll();
    this.setDoors(1);
    this.render(performance.now());
    for (const c of cast) this.removeCharacter(c);
    this.row.set(0, 0);
    this.setDoors(0);
    this.arrive('day');
    this.setLight('day');
  }

  setLight(light: Light) {
    this.blendLight(light === 'day' ? 0 : 1);
  }

  /** Shows one lobby, `up` metres above the lift's floor. Only one is ever drawn. */
  private lobby(light: Light, up: number) {
    const { Lobby_day, Lobby_night } = this.models;
    Lobby_day.visible = light === 'day';
    Lobby_night.visible = light === 'night';
    (light === 'day' ? Lobby_day : Lobby_night).position.y = up;
    this.risen = up;
    // The mirror is level with the lift, so a passing floor must not use it.
    this.lobbyPolish.value = up === 0 ? this.liftPolish.value : 0;
  }

  /** Level with a floor. */
  arrive(light: Light) {
    this.shaft.rest();
    this.lobby(light, 0);
  }

  /** On the way down from one floor to the next. `done` runs from 0 to 1. Says which floor is in view, and how far above the lift it is. */
  descend(done: number, from: Light, to: Light): InView {
    const fallen = done * TRAVEL.floorHeight;
    const left = fallen < TRAVEL.swapAt;
    const up = left ? fallen : fallen - TRAVEL.floorHeight;
    this.lobby(left ? from : to, up);
    this.shaft.pass(fallen, left ? from : to);
    return { old: left, up };
  }

  /** The same journey for calm mode: the view dims, changes, and comes back. */
  fadeAcross(done: number, from: Light, to: Light): InView {
    this.lobby(done < 0.5 ? from : to, 0);
    this.shaft.cover(Math.max(0, Math.min(1, (0.5 - Math.abs(done - 0.5)) * 3)));
    return { old: done < 0.5, up: 0 };
  }

  /** Moves the view a little with the lift. */
  setBob(metres: number, roll = 0) {
    this.bob = metres;
    this.roll = roll;
  }

  private cools({ color }: MeshStandardMaterial, [r, g, b]: readonly [number, number, number]) {
    if (this.dusk.some((d) => d.paint === color)) return;
    this.dusk.push({ paint: color, day: color.clone(), night: new Color(color.r * r, color.g * g, color.b * b) });
  }

  /** 0 is day, 1 is night. Only numbers change, never a shader. The lobbies change in `descend`. */
  blendLight(t: number) {
    this.lightAt = t;
    this.bodyLight.value.copy(lampLight(t));
    this.bulb.emissive.setRGB(...LIGHTS.day.bulb).lerp(NIGHT_BULB, t);
    for (const { paint, day, night } of this.dusk) paint.copy(day).lerp(night, t);
    this.rig.blend(t, this.dim, this.red);
  }

  /** `dim` darkens everything, `red` turns the lift's lights red. Both 0 to 1. */
  setAlarm(dim: number, red: number) {
    if (dim === this.dim && red === this.red) return;
    this.dim = dim;
    this.red = red;
    this.rig.blend(this.lightAt, dim, red);
  }

  /** Something for brass outside the lift to reflect. */
  get dayReflections() { return this.rig.env.day; }

  get light() { return this.lightAt; }

  /** 0 is closed, 1 is fully open. */
  doors = 0;
  setDoors(open: number) {
    this.doors = open;
    this.doorL.position.x = -PLACE.doorOpenX * open;
    this.doorR.position.x = PLACE.doorOpenX * open;
  }


  setButton(which: Answer, pressed: number) {
    this.buttons[which].position.z = -PLACE.buttonTravel * pressed;
  }

  setShake(metres: number) {
    this.shaking = metres;
  }

  /** The red glare and sparks of a row, and the tilted close-up. `close` stays 0 in calm mode. */
  setRow(much: number, seconds = 0, close = 0) {
    this.row.set(much, seconds);
    this.close = close;
  }

  /** Where two people stand to have a row: the left one, then the right one. */
  get rowSpots(): [Vec3, Vec3] {
    const { x, portraitX, z } = PLACE.fight, far = this.isPortrait() ? portraitX : x;
    return [[-far, 0, z], [far, 0, z]];
  }

  addCharacter(name: ModelName, hoodie: string): Group {
    const c = spawn(this.models, name, hoodie);
    c.scale.setScalar(PLACE.characterScale);
    c.add(contactShadow());
    this.scene.add(c);
    this.bodies.add(c);
    const meshes: Mesh[] = [];
    eachMesh(c, (mesh) => meshes.push(mesh));
    this.people.set(c, meshes);
    return c;
  }

  private *crowd() { for (const meshes of this.people.values()) yield* meshes; }

  removeCharacter(c: Group) {
    this.people.delete(c);
    this.scene.remove(c);
    this.bodies.remove(c);
    retire(c);
  }

  get passengerSpot(): Vec3 {
    const [x, y, z] = PLACE.passenger.pos;
    return [this.isPortrait() ? CAMERA.portrait.passengerX : x, y, z];
  }

  /** Which 3D button, if any, is under a point on the canvas. */
  buttonAt(clientX: number, clientY: number): Answer | null {
    const box = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(
      ((clientX - box.left) / box.width) * 2 - 1,
      1 - ((clientY - box.top) / box.height) * 2,
    ), this.camera);
    for (const which of ['letIn', 'shut'] as const) {
      if (this.ray.intersectObject(this.buttons[which]).length) return which;
    }
    return null;
  }

  /**
   * Drops to a lighter picture if frames have been slow. Called only while the
   * doors are shut, so it can never disturb a turn that is being timed.
   */
  easeLoad() {
    const list = this.gaps.splice(0).sort((a, b) => a - b);
    if (list.length < QUALITY.framesToJudge || this.quality >= QUALITY.pixels.length - 1) return;
    if (list[list.length >> 1] <= QUALITY.slowFrame) return;
    this.quality++;
    this.finish.setBloom(false);
    this.finish.setBounce(false);
    this.bodies.uniforms.traceOn.value = this.quality < 2 ? 1 : 0;
    this.mirror.setOn(QUALITY.mirror[this.quality] > 0);
    if (!QUALITY.mirror[this.quality]) this.lobbyPolish.value = this.liftPolish.value = 0;
    this.resize();
  }

  render(now: number) {
    const gap = now - this.lastFrame;
    this.lastFrame = now;
    if (gap < 250) this.gaps.push(gap);
    if (this.gaps.length > 400) this.gaps.splice(0, 200);
    // On the lightest setting shadows are redrawn every other frame.
    this.odd = !this.odd;
    if (this.quality < 2 || this.odd) this.renderer.shadowMap.needsUpdate = true;
    const cam = this.camera, { x, y, z } = cam.position, facing = cam.quaternion.clone();
    if (this.close) {
      const { look, halfWidth, halfHeight, tilt } = ROW.shot, half = Math.tan((cam.fov * Math.PI) / 360), t = this.close;
      const far = Math.max(halfHeight / half, halfWidth / (half * cam.aspect));
      cam.position.lerp(CLOSE.set(look[0], look[1] + 0.08, look[2] + far), t);
      cam.lookAt(...look);
      cam.quaternion.slerpQuaternions(facing, cam.quaternion.clone(), t);
      cam.rotateZ(tilt * t);
    }
    this.camera.position.x += this.shaking;
    this.camera.position.y += this.bob;
    this.camera.rotation.z += this.roll;
    this.bodies.update();
    // The blurred reflections and the shadows, which are both drawn here, make do with simple shapes.
    withTwins(this.crowd(), () => this.mirror.render(this.scene, this.camera));
    this.haze.update(this.lightAt, this.risen, 1 - this.dim, this.lampNow.copy(this.bodyLight.value).divideScalar(FINISH.trace.gleam * 12));
    this.finish.render(this.scene, this.camera);
    cam.position.set(x, y, z);
    cam.quaternion.copy(facing);
  }

  /** The main menu is drawn sharper than a ride. */
  setMenu(on: boolean) {
    if (on === this.menu) return;
    this.menu = on;
    this.gaps.length = 0;
    this.resize();
  }

  /** Called for every frame of the menu. Steps down to a softer picture if this device is too slow for it. */
  menuFrame(now: number) {
    const gap = now - this.lastFrame;
    this.lastFrame = now;
    if (gap < 250) this.gaps.push(gap);
    if (this.gaps.length < QUALITY.framesToJudge) return;
    const list = this.gaps.splice(0).sort((a, b) => a - b);
    if (list[list.length >> 1] <= QUALITY.slowFrame || this.menuStep >= QUALITY.menuPixels.length - 1) return;
    this.menuStep++;
    this.resize();
  }

  private isPortrait() {
    const c = this.renderer.domElement;
    return c.clientWidth / c.clientHeight < CAMERA.portraitBelowAspect;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (!w || !h) return;
    const aspect = w / h;
    const portrait = this.isPortrait();
    const shot = portrait ? CAMERA.portrait : CAMERA.landscape;
    const cam = this.camera;
    cam.position.set(...shot.pos);
    cam.lookAt(...shot.look);
    cam.aspect = aspect;
    const L = CAMERA.landscape;
    // Portrait, and landscape narrower than 16:9, keep a fixed width in view so nobody is cropped.
    const half = portrait
      ? CAMERA.portrait.halfWidth / aspect
      : Math.tan((L.fov * Math.PI) / 360) * Math.max(1, L.aspect / aspect);
    cam.fov = (Math.atan(half) * 360) / Math.PI;
    cam.updateProjectionMatrix();
    // How far away a face can be and still be readable on this screen.
    const reach = (PLACE.headHeight * h) / (2 * half * PLACE.minFacePx);
    const z = shot.pos[2] - reach - PLACE.faceForward;
    this.guestStartZ = Math.min(PLACE.nearestStartZ, Math.max(PLACE.guestStart[2], z));
    const ratio = Math.min(devicePixelRatio, this.menu ? 3 : 2, Math.sqrt((this.menu ? QUALITY.menuPixels[this.menuStep] : QUALITY.pixels[this.quality]) / (w * h)));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.finish.setSize(w, h, ratio);
    const m = (QUALITY.mirror[this.quality] || 0.01) * ratio;
    this.mirror.setSize(w * m, h * m);
  }
}

const CLOSE = new Vector3();
const NIGHT_BULB = new Color().setRGB(...LIGHTS.night.bulb);
let blob: MeshBasicMaterial | undefined;
/** A soft dark patch under the feet, so nobody seems to float. */
function contactShadow() {
  if (!blob) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!, fade = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    fade.addColorStop(0, 'rgba(0,0,0,.75)');
    fade.addColorStop(0.5, 'rgba(0,0,0,.35)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
    blob = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false });
  }
  const patch = new Mesh(CONTACT, blob);
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = 0.024;
  return patch;
}
const CONTACT = new PlaneGeometry(0.95, 0.7);

/** Turns down the lobby's warm bulbs and swaps the full moon, which looks just like the sun, for a crescent. */
function moonlit(lobby: Object3D) {
  let full: Mesh | undefined;
  eachMesh(lobby, (mesh, material) => {
    material.emissiveIntensity *= DUSK.lamps[material.name.slice(0, 8)] ?? 1;
    if (material.name.startsWith('G_F1F4FF')) full = mesh;
  });
  if (!full) throw new Error('Lobby_night.glb has no moon');
  const { colour, glow, size, bite } = DUSK.moon, material = full.material as MeshStandardMaterial;
  material.emissive.setRGB(...colour);
  material.emissiveIntensity = glow;
  material.color.setRGB(0, 0, 0);
  full.geometry.computeBoundingBox();
  const box = full.geometry.boundingBox!, at = box.getCenter(new Vector3()), r = ((box.max.x - box.min.x) / 2) * size;
  // The outer edge is most of a circle. The inner edge is a wider curve between the same two tips.
  const open = 0.85, tip = new Vector2(Math.cos(open), Math.sin(open)), back = tip.x + bite, wide = Math.hypot(back - tip.x, tip.y), turn = Math.atan2(tip.y, tip.x - back);
  const shape = new Shape();
  shape.absarc(0, 0, r, open, Math.PI * 2 - open, false);
  shape.absarc(back * r, 0, wide * r, -turn, turn - Math.PI * 2, true);
  full.geometry = new ShapeGeometry(shape, 40).rotateZ(-0.45).translate(at.x, at.y, box.max.z);
}

/** The lift model stops at z = 2.5. In portrait the camera sees past that, so carry the room on behind it. */
function liftExtension(lift: Object3D): Group {
  const mats = new Map<string, MeshStandardMaterial>();
  eachMesh(lift, (_, m) => mats.set(m.name, m));
  const get = (n: string) => {
    const m = mats.get(n);
    if (!m) throw new Error(`Lift.glb has no material ${n}`);
    return m;
  };
  const group = new Group();
  const NEAR = 2.5, FAR = 9, HALF = 1.85, TOP = 3.0;
  const quads = (material: MeshStandardMaterial, list: number[][], normal: number[]) => {
    const g = new BufferGeometry();
    const v: number[] = [], n: number[] = [];
    for (const [a, b, c, d, e, f, x, y, z, i, j, k] of list) {
      v.push(a, b, c, d, e, f, x, y, z, a, b, c, x, y, z, i, j, k);
      for (let q = 0; q < 6; q++) n.push(...normal);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
    const mesh = new Mesh(g, material);
    // The roof keeps the sun out of the back of the lift.
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  const wood = get('G_5A2C17_r32_m0'), dark = get('G_3E1D10_r35_m0');
  quads(wood, [[-HALF, 0, FAR, -HALF, 0, NEAR, -HALF, TOP, NEAR, -HALF, TOP, FAR]], [1, 0, 0]);
  quads(wood, [[HALF, 0, NEAR, HALF, 0, FAR, HALF, TOP, FAR, HALF, TOP, NEAR]], [-1, 0, 0]);
  quads(dark, [[-HALF, TOP, NEAR, HALF, TOP, NEAR, HALF, TOP, FAR, -HALF, TOP, FAR]], [0, -1, 0]);
  return group;
}
