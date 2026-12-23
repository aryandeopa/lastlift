import {
  BackSide, BoxGeometry, Color, CubeCamera, DepthTexture, DirectionalLight, FrontSide, Group, HalfFloatType, LessEqualCompare, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  PMREMGenerator, PointLight, RedFormat, Scene, Side, SpotLight, Texture, UnsignedShortType, Vector3, WebGLCubeRenderTarget, WebGLRenderer, WebGLRenderTarget, type Light as Light3,
} from 'three';
import { FINISH, Light, LIGHTS, RENDER } from '../config';

type RGB = readonly [number, number, number];
/** Slightly pink, so it sits in a red room. */
const PLAIN = new Color().setRGB(1, 0.72, 0.66);
const RED = new Color().setRGB(1, 0.05, 0.03);
interface Lamp { readonly color: RGB; readonly intensity: number }
const linear = (c: RGB) => new Color().setRGB(c[0], c[1], c[2]);

/** three.js never makes these pictures smaller than 256 a side. Ours can be: the room is simple and the brass is not a mirror. */
function reflections(renderer: WebGLRenderer) {
  const gen = new PMREMGenerator(renderer), inner = gen as unknown as { _setSize?: unknown; _cubeSize: number };
  if (typeof inner._setSize !== 'function') throw new Error('three.js reflection maker moved');
  inner._setSize = () => { inner._cubeSize = RENDER.surroundings; };
  return gen;
}

/** One rig for both palettes: changing the light only changes numbers, never recompiles shaders. */
export class LightRig {
  readonly group = new Group();
  readonly sun = new DirectionalLight();
  private window = new SpotLight(0xffffff, 1, 14, 1.2, 1, 2);
  private lobby = new SpotLight(0xffffff, 1, 9, 1.35, 1, 2);
  private sconces = [-2.6, 2.6].map((x) => {
    const p = new PointLight(0xffffff, 1, 5, 2);
    p.position.set(x, 2.15, -4.5);
    return p;
  });
  private front = new SpotLight(0xffffff, 1, 12, 1.1, 1, 2);
  private ceiling = new SpotLight(0xffffff, 1, 6, 1.35, 1, 2);
  private guestFace = new SpotLight(0xffffff, 1, 8, 0.5, 1, 2);
  readonly env: Record<Light, Texture>;
  private painted: WebGLRenderTarget[] = [];

  constructor(private renderer: WebGLRenderer, private scene: Scene) {
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(RENDER.shadowMap, RENDER.shadowMap);
    // Just wide enough for the lift and the lobby, so no detail is spent on what is never seen.
    // The near plane sits just outside the lobby window, which keeps the skyline from blocking the sun.
    Object.assign(this.sun.shadow.camera, { left: -3.7, right: 5, top: 4.6, bottom: -3.9, near: 0.1, far: 18 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 1.5;
    LightRig.leanShadow(this.sun);

    this.window.position.set(0, 2.0, -8.7);
    this.window.target.position.set(0, 0.3, 0);
    this.lobby.position.set(0, 3.4, -4);
    this.lobby.target.position.set(0, 0, -4);
    this.front.position.set(-0.2, 2.5, 3.6);
    this.front.target.position.set(-0.65, 1.1, 0.6);
    this.ceiling.position.set(0, 2.85, 1.3);
    this.ceiling.target.position.set(0, 0, 1.3);
    this.guestFace.position.set(0.5, 2.3, 1.6);
    this.guestFace.target.position.set(0.18, 1.35, -1.4);

    for (const l of [this.sun, this.window, this.lobby, this.front, this.ceiling, this.guestFace]) this.group.add(l, l.target);
    this.group.add(...this.sconces);
    this.env = { day: this.makeEnv('day'), night: this.makeEnv('night') };
    scene.add(this.group);
  }

  /** 0 is day, 1 is night. Reflections cannot be mixed, so they swap at the halfway point, where they are dimmed out. */
  blend(t: number, dim = 0, red = 0) {
    const { day, night } = LIGHTS;
    const mix = (a: number, b: number) => a + (b - a) * t;
    const lamp = (l: Light3, a: Lamp, b: Lamp) => {
      l.color.copy(linear(a.color)).lerp(linear(b.color), t);
      l.intensity = mix(a.intensity, b.intensity);
    };
    lamp(this.sun, day.sun, night.sun);
    lamp(this.window, day.window, night.window);
    lamp(this.lobby, day.lobby, night.lobby);
    lamp(this.front, day.front, night.front);
    lamp(this.ceiling, day.ceiling, night.ceiling);
    lamp(this.guestFace, day.guestFace, night.guestFace);
    for (const s of this.sconces) lamp(s, day.sconce, night.sconce);
    this.sun.position.fromArray(day.sun.dir).lerp(new Vector3().fromArray(night.sun.dir), t).multiplyScalar(-11.5);
    this.scene.environment = this.env[t < 0.5 ? 'day' : 'night'];
    this.scene.environmentIntensity = Math.abs(2 * t - 1) * (t < 0.5 ? day : night).env.intensity;
    if (red) {
      // Red all round, but some plain light from the front, so green still looks green and a face can be read.
      for (const l of [this.ceiling, this.window]) l.color.lerp(RED, red);
      this.guestFace.color.lerp(PLAIN, red * 0.7);
      this.guestFace.intensity *= 1 + red * 1.6;
      this.front.color.lerp(PLAIN, red * 0.8);
      this.sun.intensity *= 1 - red * 0.8;
      this.scene.environmentIntensity *= 1 - red * 0.45;
    }
    this.renderer.toneMappingExposure = mix(day.exposure, night.exposure) * (1 - dim);
  }

  /** Shadows only need depth, so the colour half of their picture is as small as it can be. */
  static leanShadow(light: DirectionalLight) {
    const { x, y } = light.shadow.mapSize, map = new WebGLRenderTarget(x, y, { format: RedFormat, generateMipmaps: false });
    const depth = (map.depthTexture = new DepthTexture(x, y, UnsignedShortType));
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    light.shadow.map = map;
    light.shadow.camera.updateProjectionMatrix();
  }

  /** Swaps the painted reflections for real pictures of the empty lift and lobby. */
  photograph(dress: (light: Light) => void, lobby: Record<Light, MeshStandardMaterial[]>) {
    const target = new WebGLCubeRenderTarget(RENDER.surroundings, { type: HalfFloatType });
    const camera = new CubeCamera(0.05, 60, target);
    const gen = reflections(this.renderer);
    const shoot = (from: readonly number[]) => {
      camera.position.fromArray(from);
      camera.update(this.renderer, this.scene);
      return gen.fromCubemap(target.texture);
    };
    const taken = (['day', 'night'] as const).map((light) => {
      dress(light);
      let around: WebGLRenderTarget | undefined;
      // Lit by a picture of itself, the lobby gets the soft bounced light of the concept art. Twice, for a second bounce.
      for (let bounce = 0; bounce < 2; bounce++) {
        const first = around;
        around = shoot(FINISH.lobbyCentre);
        for (const m of lobby[light]) { m.envMap = around.texture; m.envMapIntensity = FINISH.bounce[light]; m.needsUpdate = true; }
        first?.dispose();
      }
      return shoot(FINISH.room.centre);
    });
    for (const painted of this.painted.splice(0)) painted.dispose();
    this.env.day = taken[0].texture;
    this.env.night = taken[1].texture;
    gen.dispose();
    target.dispose();
  }

  /** A tiny painted room, so brass and polished floors have something to reflect. */
  private makeEnv(light: Light): Texture {
    const E = LIGHTS[light].env;
    const room = new Scene();
    const flat = (c: RGB, side: Side = FrontSide) => new MeshBasicMaterial({ color: linear(c), side });
    const wall = flat(E.room, BackSide);
    room.add(new Mesh(new BoxGeometry(8, 4, 12), [wall, wall, wall, flat(E.floor, BackSide), wall, wall]));
    const panel = (w: number, h: number, c: RGB, x: number, y: number, z: number, rx = 0) => {
      const m = new Mesh(new PlaneGeometry(w, h), flat(c));
      m.position.set(x, y, z);
      m.rotation.x = rx;
      room.add(m);
    };
    for (const x of [-1.6, 0, 1.6]) panel(1.4, 2, E.window, x, 0.4, -5.9);
    panel(1.4, 1.4, E.lamp, 0, 1.95, 1.5, Math.PI / 2);
    const gen = reflections(this.renderer);
    const made = gen.fromScene(room, 0.02);
    gen.dispose();
    this.painted.push(made);
    return made.texture;
  }
}
