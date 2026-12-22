import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, Group, Mesh, MeshStandardMaterial, NormalBlending, Object3D,
  PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROW } from '../config';
import { eachMesh } from './load';

const glsl = (n: number) => n.toFixed(3);

/** The red glare on the gate and the sparks that fly when two guests turn on each other. */
export class Row {
  readonly group = new Group();
  private glare: ShaderMaterial;
  private sparks: ShaderMaterial;

  constructor() {
    const { at, count, reach, life, long, thick } = ROW.sparks;
    this.glare = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending,
      uniforms: { much: { value: 0 } },
      vertexShader: 'varying vec2 p; void main() { p = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: /* glsl */ `
        varying vec2 p;
        uniform float much;
        void main() {
          float d = length( ( p - vec2( 0.0, 0.12 ) ) * vec2( 1.0, 0.8 ) );
          vec3 c = mix( vec3( 0.95, 0.17, 0.09 ), vec3( 0.3, 0.01, 0.006 ), smoothstep( 0.0, 0.6, d ) );
          c = mix( c, vec3( 0.07, 0.002, 0.002 ), smoothstep( 0.5, 1.25, d ) );
          gl_FragColor = vec4( c, much * 0.93 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const wall = new Mesh(new PlaneGeometry(2.3, 2.75), this.glare);
    wall.position.set(0, 1.375, ROW.glareZ);

    // Each spark is one small flat dash that flies straight out from between them.
    const corner = new Float32Array(count * 12), way = new Float32Array(count * 12), kind = new Float32Array(count * 4), order: number[] = [];
    let seed = 41;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      const turn = ((i + rand() * 0.8) / count) * Math.PI * 2, far = 0.45 + rand() * 0.55, near = (rand() - 0.3) * 0.5, k = rand();
      for (let c = 0; c < 4; c++) {
        corner.set([c & 1 ? 1 : -1, c & 2 ? 1 : -1, 0], (i * 4 + c) * 3);
        way.set([Math.cos(turn) * far, Math.sin(turn) * far, near], (i * 4 + c) * 3);
        kind[i * 4 + c] = k;
      }
      order.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(corner, 3));
    g.setAttribute('way', new BufferAttribute(way, 3));
    g.setAttribute('kind', new BufferAttribute(kind, 1));
    g.setIndex(order);
    this.sparks = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, side: 2,
      uniforms: { much: { value: 0 }, time: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 way;
        attribute float kind;
        uniform float time, much;
        varying float glow;
        void main() {
          // Each one flies again and again, out of step with the others.
          float t = time / ${glsl(life)} - kind, age = fract( t );
          float out1 = 1.0 - ( 1.0 - age ) * ( 1.0 - age );
          vec2 along = normalize( way.xy ), across = vec2( - along.y, along.x );
          float fat = smoothstep( 0.0, 0.12, age ) * ( 1.0 - smoothstep( 0.7, 1.0, age ) );
          vec3 p = vec3( way.xy * ( 0.08 + out1 * ${glsl(reach)} ), way.z * out1 );
          p.xy += along * position.x * ${glsl(long)} * ( 0.6 + kind * 0.7 ) + across * position.y * ${glsl(thick)} * fat;
          p.y -= age * age * 0.07;
          glow = step( 0.0, t ) * fat * much;
          gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 );
        }`,
      fragmentShader: 'varying float glow; void main() { if ( glow < 0.01 ) discard; gl_FragColor = vec4( vec3( 1.9, 1.5, 0.95 ) * glow, 1.0 ); }',
    });
    const burst = new Mesh(g, this.sparks);
    burst.position.set(...at);
    burst.frustumCulled = false;
    burst.renderOrder = 6;
    this.group.add(wall, burst);
    this.group.visible = false;
  }

  /** `much` runs from 0 to 1. `seconds` counts from the moment they turn. */
  set(much: number, seconds: number) {
    this.group.visible = much > 0;
    this.glare.uniforms.much.value = this.sparks.uniforms.much.value = much;
    this.sparks.uniforms.time.value = seconds;
  }
}

let fist: BufferGeometry | undefined;
/** A chunky cartoon fist for an arm that hangs straight down: four curled fingers and a thumb across them. */
function fistShape(): BufferGeometry {
  if (fist) return fist;
  const parts: BufferGeometry[] = [new SphereGeometry(0.074, 24, 18).scale(0.86, 0.95, 1.02)];
  for (let i = 0; i < 4; i++) {
    parts.push(new CapsuleGeometry(0.0205, 0.05, 6, 12).rotateZ(Math.PI / 2).translate(-0.022, -0.052 + Math.abs(i - 1.4) * 0.005, 0.049 - i * 0.033));
  }
  parts.push(new CapsuleGeometry(0.021, 0.05, 6, 12).rotateX(0.5).translate(-0.056, -0.012, 0.046));
  return (fist = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p))));
}

/** Gives someone fists, closed by `set`. The open hands shrink away inside them. */
export function clench(root: Object3D): (closed: number) => void {
  let skin: MeshStandardMaterial | undefined;
  eachMesh(root, (_, m) => { if (!skin && m.name.endsWith('_r45_m0')) skin = m; });
  if (!skin) throw new Error('A character has no skin');
  const pairs = (['L', 'R'] as const).map((s) => {
    const hand = root.getObjectByName(`hand${s}`)!, mesh = new Mesh(fistShape(), skin), out = s === 'L' ? 1 : -1;
    const along = hand.position.clone().normalize();
    mesh.position.copy(hand.position).addScaledVector(along, 0.035);
    mesh.quaternion.setFromUnitVectors(DOWN, along);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    hand.parent!.add(mesh);
    return { hand, mesh, out };
  });
  return (closed) => {
    for (const { hand, mesh, out } of pairs) {
      hand.scale.setScalar(Math.max(0.02, 1 - closed * 1.4));
      const size = Math.max(0.001, closed) * ROW.fist;
      mesh.visible = closed > 0;
      mesh.scale.set(size * out, size, size);
    }
  };
}
const DOWN = new Vector3(0, -1, 0);
