import { AdditiveBlending, BufferAttribute, Color, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { AIR } from '../config';

/**
 * Haze, faked with a few still, see-through sheets hung across the lobby behind the guests. Looking further in means
 * looking through more of them, so the far end is the haziest. One more, just inside the gate, is the glow under the lamp and the haze at its feet.
 * The camera hardly moves, so nobody can tell, and it needs no pictures or passes of its own.
 */
export class Haze {
  readonly group = new Group();
  private lobby = new Group();
  private sheet = sheet(/* glsl */ `
    // Thicker towards the floor when it is mist, with soft edges and the pale stripes of sun or moon through the window.
    float thick = mix( 0.75, exp( - at.y / ${AIR.mistTop.toFixed(2)} ) * 1.9 + 0.16, low );
    float lean = at.x + at.y * 0.32;
    float beam = smoothstep( 0.1, 0.95, sin( lean * 3.1 + 0.6 ) ) * smoothstep( 2.7, 1.2, at.y );
    float puff = 0.85 + 0.15 * sin( at.x * 1.7 + layer * 2.0 ) * sin( at.y * 2.3 + at.x * 0.9 + layer );
    float a = ( thick * puff + beam * 0.55 ) * smoothstep( 4.2, 2.6, abs( at.x ) );`);
  private cone = sheet(/* glsl */ `
    float down = clamp( ( 2.85 - at.y ) / 2.85, 0.0, 1.0 ), wide = 0.3 + down * 0.75;
    float a = pow( max( 0.0, 1.0 - abs( at.x ) / wide ), 1.5 ) * pow( 1.0 - down, 1.3 )
      // And a little of the haze that has crept in along the floor.
      + exp( - at.y / 0.55 ) * 0.22 * smoothstep( 1.75, 0.9, abs( at.x ) );`);

  constructor() {
    AIR.sheets.forEach((z, i) => {
      const mesh = new Mesh(new PlaneGeometry(8.4, 3.3).translate(0, 1.65, 0), this.sheet);
      mesh.geometry.setAttribute('order', new BufferAttribute(new Float32Array(4).fill(i), 1));
      mesh.position.z = z;
      this.lobby.add(mesh);
    });
    const glow = new Mesh(new PlaneGeometry(3.5, 2.85).translate(0, 1.425, 0), this.cone);
    glow.geometry.setAttribute('order', new BufferAttribute(new Float32Array(4), 1));
    glow.position.z = 0.12;
    this.group.add(this.lobby, glow);
    for (const mesh of [...this.lobby.children, glow]) mesh.renderOrder = 4;
  }

  /** `risen` is how far above the lift the lobby is, and `lamp` the colour of the lamp right now. */
  update(night: number, risen: number, lit: number, lamp: Vector3) {
    const { day, night: dark } = AIR, u = this.sheet.uniforms;
    this.lobby.position.y = risen;
    (u.tint.value as Color).setRGB(...day.colour).multiplyScalar(day.thick).lerp(cool.setRGB(...dark.colour).multiplyScalar(dark.thick), night).multiplyScalar(lit);
    u.low.value = day.low + (dark.low - day.low) * night;
    (this.cone.uniforms.tint.value as Color).setRGB(lamp.x, lamp.y, lamp.z).multiplyScalar(AIR.cone * lit);
  }
}

function sheet(shape: string) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    uniforms: { tint: { value: new Color() }, low: { value: 0 } },
    vertexShader: 'attribute float order; varying vec2 at; varying float layer; void main() { at = position.xy; layer = order; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: /* glsl */ `
      uniform vec3 tint;
      uniform float low;
      varying vec2 at;
      varying float layer;
      void main() {${shape}
        // A little grain, so such a faint slope does not show as steps.
        float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
        gl_FragColor = vec4( max( vec3( 0.0 ), tint * a * ( 1.0 + grain * 0.12 ) ), 1.0 );
      }`,
  });
}
const cool = new Color();
