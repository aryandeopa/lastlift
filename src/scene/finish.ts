import {
  LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, Object3D, PerspectiveCamera, Plane, RGBFormat, Scene,
  ShaderChunk, UnsignedInt101111Type, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FINISH } from '../config';
import { Bodies, BouncePass, TRACE_GLSL, TRACE_LIGHT } from './trace';

/** Draws a scene with light blooming off the lamps, then tone maps it. Shared by the ride and the title. */
export class Finish {
  private composer: EffectComposer;
  private pass = new RenderPass(new Scene(), new PerspectiveCamera());
  readonly bounce = new BouncePass();
  private bloom = new UnrealBloomPass(new Vector2(256, 256), FINISH.bloom.strength, FINISH.bloom.radius, FINISH.bloom.threshold);

  constructor(renderer: WebGLRenderer) {
    // One tiny hot glint on brass would otherwise flare across the whole screen.
    const bright = this.bloom.materialHighPassFilter;
    const read = 'vec4 texel = clamp( texture2D( tDiffuse, vUv ), 0.0, 65504.0 ); // clamp to the half float range to prevent NaN, negative and infinite values from propagating';
    if (!bright.fragmentShader.includes(read)) throw new Error('three.js bloom shader moved');
    bright.fragmentShader = bright.fragmentShader.replace(read, `${read}\n texel.rgb = min( texel.rgb, vec3( ${FINISH.bloom.most.toFixed(1)} ) );`);
    // Three packed floats take half the memory of four half floats, and nothing here needs alpha.
    const target = new WebGLRenderTarget(4, 4, { format: RGBFormat, type: UnsignedInt101111Type, samples: devicePixelRatio >= 1.5 ? FINISH.samples.sharp : FINISH.samples.plain, depthTexture: BouncePass.depth() });
    this.composer = new EffectComposer(renderer, target);
    // Only the scene itself has edges to smooth. The pass after it writes a finished picture.
    this.composer.renderTarget1.samples = 0;
    this.composer.renderTarget1.depthTexture = null;
    this.composer.renderTarget1.depthBuffer = false;
    this.composer.addPass(this.pass);
    this.composer.addPass(this.bounce);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number, ratio: number) {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    // Bloom is a blur, so a quarter of the size looks the same and costs far less.
    this.bloom.setSize((w * ratio) / 2, (h * ratio) / 2);
  }

  setBloom(on: boolean) { this.bloom.enabled = on; }
  setBounce(on: boolean) { this.bounce.enabled = on; }

  render(scene: Scene, camera: PerspectiveCamera) {
    this.pass.scene = scene;
    this.pass.camera = this.bounce.camera = camera;
    this.composer.writeBuffer = this.composer.renderTarget1;
    this.composer.readBuffer = this.composer.renderTarget2;
    this.composer.render();
  }
}

/**
 * The polished floors. The lift and the lobby share one level, so a single
 * upside-down drawing of the scene gives both their reflections.
 */
export class Mirror {
  private target = new WebGLRenderTarget(4, 4, {
    format: RGBFormat, type: UnsignedInt101111Type, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, samples: 0,
  });
  private camera = new PerspectiveCamera();
  private matrix = new Matrix4();
  private floors: Object3D[] = [];
  private on = true;

  constructor(private renderer: WebGLRenderer) {}

  /** `strength.value` can be turned down when a floor is not level with the lift. */
  polish(floor: Object3D, material: MeshStandardMaterial, strength: { value: number }, bodies?: Bodies) {
    this.floors.push(floor);
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { mirrorMap: { value: this.target.texture }, mirrorMatrix: { value: this.matrix }, mirrorStrength: strength }, bodies?.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 mirrorMatrix;\nvarying vec4 vMirror;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMirror = mirrorMatrix * modelMatrix * vec4( transformed, 1.0 );');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D mirrorMap;\nuniform float mirrorStrength;\nvarying vec4 vMirror;')
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${bodies ? TRACE_GLSL : ''}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${bodies ? TRACE_LIGHT : ''}`)
        .replace('#include <opaque_fragment>', /* glsl */ `
          vec2 mirrorUv = vMirror.xy / vMirror.w;
          vec2 spread = vec2( ${FINISH.floor.blur.toFixed(4)} );
          vec3 seen = textureLod( mirrorMap, mirrorUv, 1.0 ).rgb * 0.4
            + ( textureLod( mirrorMap, mirrorUv + spread, 2.0 ).rgb + textureLod( mirrorMap, mirrorUv - spread, 2.0 ).rgb
            + textureLod( mirrorMap, mirrorUv + spread * vec2( 1.0, -1.0 ), 2.0 ).rgb + textureLod( mirrorMap, mirrorUv + spread * vec2( -1.0, 1.0 ), 2.0 ).rgb ) * 0.15;
          float edge = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), ${FINISH.floor.falloff.toFixed(1)} );
          outgoingLight += min( seen, vec3( ${FINISH.floor.brightest.toFixed(1)} ) ) * mix( ${FINISH.floor.facing.toFixed(3)}, ${FINISH.floor.grazing.toFixed(3)}, edge ) * mirrorStrength * ( 1.0 - smoothstep( 0.45, 0.85, roughnessFactor ) );
          #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => (bodies ? 'polished traced' : 'polished');
    material.needsUpdate = true;
  }

  setSize(w: number, h: number) { this.target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))); }
  setOn(on: boolean) { this.on = on; }

  render(scene: Scene, from: PerspectiveCamera) {
    if (!this.on) return;
    const c = this.camera, up = new Vector3(0, 1, 0), at = new Vector3();
    from.updateMatrixWorld();
    from.getWorldDirection(at).add(from.position);
    up.applyQuaternion(from.quaternion);
    c.position.copy(from.position).setY(-from.position.y);
    c.up.set(up.x, -up.y, up.z).negate();
    c.lookAt(at.x, -at.y, at.z);
    c.updateMatrixWorld();
    c.projectionMatrix.copy(from.projectionMatrix);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);

    // Tilt the near plane onto the floor, so nothing under it is drawn.
    const plane = new Plane(new Vector3(0, 1, 0), -0.003).applyMatrix4(c.matrixWorldInverse);
    const clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = c.projectionMatrix.elements;
    const q = new Vector4((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    m[2] = clip.x; m[6] = clip.y; m[10] = clip.z + 1; m[14] = clip.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const shown = this.floors.map((f) => f.visible);
    for (const f of this.floors) f.visible = false;
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    this.renderer.render(scene, c);
    this.renderer.setRenderTarget(null);
    this.floors.forEach((f, i) => { f.visible = shown[i]; });
  }
}

/**
 * Lacquer for the lift's walls. Reflections normally act as if the room were
 * infinitely far away. This bends them to the size of the lift, so the button
 * panel and doorway show up on the side walls where they should.
 */
export function lacquer(material: MeshStandardMaterial, roughness: number, bodies: Bodies, light: { value: Vector3 }) {
  const line = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );';
  const chunk = ShaderChunk.envmap_physical_pars_fragment;
  if (!chunk.includes(line)) throw new Error('three.js reflection code moved');
  const v = (a: readonly number[]) => `vec3( ${a.map((n) => n.toFixed(3)).join(', ')} )`;
  const { min, max, centre } = FINISH.room;
  material.roughness = roughness;
  const [r, g, b] = FINISH.wood;
  material.color.setRGB(material.color.r * r, material.color.g * g, material.color.b * b);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, bodies.uniforms, { bodyLight: light });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${TRACE_LIGHT}`)
      .replace('#include <envmap_physical_pars_fragment>', `${TRACE_GLSL}\nuniform vec3 bodyLight;\n` + chunk.replace(line, /* glsl */ `${line}
      vec3 here = worldSpot( vViewPosition );
      vec4 someone = bodySeen( here, reflectVec, roughness, bodyLight );
      vec3 far = max( ( ${v(max)} - here ) / reflectVec, ( ${v(min)} - here ) / reflectVec );
      reflectVec = normalize( here + reflectVec * max( 0.0, min( min( far.x, far.y ), far.z ) ) - ${v(centre)} );`)
      .replace('return envMapColor.rgb * envMapIntensity;', `return mix( envMapColor.rgb * envMapIntensity, someone.rgb, someone.a ) * ${FINISH.sheen.toFixed(1)};`));
  };
  material.customProgramCacheKey = () => 'lacquer';
  material.needsUpdate = true;
}
