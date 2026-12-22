import {
  AmbientLight, BackSide, BufferAttribute, Color, DirectionalLight, Fog, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PointLight, Scene, SphereGeometry, Texture, WebGLRenderer,
} from 'three';
import { COLORS, MOTION, RENDER, TITLE } from '../config';
import type { Mood } from '../game/rules';
import { Body, STILL } from './body';
import type { Finish } from './finish';
import { useTwins } from './far';
import { LightRig } from './lights';
import { eachMesh, Models, spawn } from './load';
import { DuskSky, makeStreet, paintTown } from './street';

/** The cutaway hotel at golden hour. The sign on its roof is the title. */
export class TitleView {
  private scene = new Scene();
  private camera = new PerspectiveCamera(TITLE.camera.fov, 1, 1, 400);

  private dusk = new DuskSky();

  private sun: DirectionalLight;
  private asleep = false;
  private people: { body: Body; waves: boolean }[] = [];

  constructor(private renderer: WebGLRenderer, private finish: Finish, models: Models, reflections: Texture) {
    this.scene.environment = reflections;
    this.scene.fog = new Fog(TITLE.haze.colour, TITLE.haze.near, TITLE.haze.far);
    const hotel = models.Hotel;
    for (const [name, x, y, z, turn, hoodie] of TITLE.guests) {
      const guest = spawn(models, name, hoodie ?? COLORS.hoodies[0]);
      useTwins(guest);
      guest.position.set(x, y, z);
      guest.rotation.y = turn;
      this.scene.add(guest);
      this.people.push({ body: new Body(guest, name.split('_').pop() as Mood, this.people.length * 0.37), waves: /^(Human|Mutant).*happy$/.test(name) });
    }
    eachMesh(hotel, (mesh) => { mesh.castShadow = mesh.receiveShadow = true; });
    paintTown(hotel);
    this.scene.add(hotel, sky(), makeStreet(), this.dusk.group);
    this.scene.add(new AmbientLight(new Color().setRGB(0.62, 0.4, 0.68), 0.9));
    const sun = new DirectionalLight(new Color().setRGB(1, 0.42, 0.12), 5.5);
    sun.position.set(-22, 13, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(RENDER.shadowMap, RENDER.shadowMap);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -20, near: 1, far: 90 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.05;
    // People only sway on the spot, so one shadow drawing is enough.
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
    LightRig.leanShadow(sun);
    this.sun = sun;
    this.renderer.shadowMap.needsUpdate = true;
    const front = new DirectionalLight(new Color().setRGB(1, 0.7, 0.45), 1.3);
    front.position.set(6, 9, 27);
    this.scene.add(sun, front);
    for (let floor = 0; floor < 5; floor++) for (const x of [-3.2, 3.2]) {
      const lamp = new PointLight(new Color().setRGB(1, 0.6, 0.28), 5, 4.2, 2);
      lamp.position.set(x, 2.0 + floor * 2.3, 0.4);
      this.scene.add(lamp);
    }
  }

  warmUp() {
    this.render(0, true);
  }

  /** Lets go of the shadow picture during a ride. It is drawn again on the way back. */
  sleep() {
    if (this.asleep) return;
    this.asleep = true;
    this.sun.shadow.map?.dispose();
  }

  render(now: number, still: boolean, push = 0) {
    if (this.asleep) {
      this.asleep = false;
      this.sun.shadow.needsUpdate = this.renderer.shadowMap.needsUpdate = true;
    }
    const c = this.renderer.domElement, aspect = c.clientWidth / Math.max(1, c.clientHeight);
    const { pos, look, fov } = TITLE.camera, { sway, rise, seconds } = MOTION.titleDrift;
    const turn = still ? 0 : (now / 1000 / seconds) * Math.PI * 2;
    const { close } = TITLE, near = (a: number, b: number) => a + (b - a) * push;
    this.camera.position.set(near(pos[0] + Math.sin(turn) * sway, close.pos[0]), near(pos[1] + Math.sin(turn * 0.7) * rise, close.pos[1]), near(pos[2], close.pos[2]));
    this.camera.lookAt(near(look[0], close.look[0]), near(look[1], close.look[1]), near(look[2], close.look[2]));
    const half = Math.max(Math.tan((fov * Math.PI) / 360), TITLE.halfWidth / aspect);
    this.camera.fov = (Math.atan(half) * 360) / Math.PI;
    this.camera.aspect = aspect;
    // Slides back to the middle as the story moves in.
    const { wide, tall } = TITLE.shift, off = 1 - push;
    this.camera.setViewOffset(1000 * aspect, 1000, aspect > 1 ? -wide * 1000 * aspect * off : 0, aspect > 1 ? 0 : tall * 1000 * off, 1000 * aspect, 1000);
    if (!still) this.dusk.drift(now / 1000);
    this.camera.updateProjectionMatrix();
    // Now and then someone in a good mood throws their arms up at the window.
    if (!still || !now) this.people.forEach(({ body, waves }, i) => {
      const t = ((now / 1000 + i * 2.3) % 14) - 11;
      const up = waves && t > 0 ? Math.min(1, t * 3, (3 - t) * 3) : 0;
      body.pose(now, { ...STILL, cheer: up * up * (3 - 2 * up) });
    });
    this.renderer.toneMappingExposure = 1;
    // Everything here is far off, so traced shade would cost a lot and hardly show.
    const traced = this.finish.bounce.enabled;
    this.finish.bounce.enabled = false;
    this.finish.render(this.scene, this.camera);
    this.finish.bounce.enabled = traced;
  }
}

function sky() {
  const dome = new SphereGeometry(180, 24, 48);
  const at = dome.getAttribute('position');
  const stops = TITLE.sky.map((c) => new Color(c));
  const colours = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const up = Math.min(0.999, Math.max(0, at.getY(i) / 180 / 0.42)) * (stops.length - 1);
    const k = Math.floor(up);
    stops[k].clone().lerp(stops[k + 1], up - k).toArray(colours, i * 3);
  }
  dome.setAttribute('color', new BufferAttribute(colours, 3));
  return new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: BackSide, toneMapped: false, fog: false }));
}
