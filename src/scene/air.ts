import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DataTexture, LinearFilter, Points, RepeatWrapping, ShaderMaterial, Vector2, Vector3, WebGLRenderer } from 'three';
import { AIR } from '../config';

/** Soft cloudy noise that tiles, used to give haze its wisps. */
export function wisps(size = 128): DataTexture {
  const data = new Uint8Array(size * size * 4), sum = new Float32Array(size * size);
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [cells, weight] of [[4, 0.5], [8, 0.28], [16, 0.15], [32, 0.07]]) {
    const grid = Array.from({ length: cells * cells }, rand);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v);
      const s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
      const at = (p: number, q: number) => grid[((j + q) % cells) * cells + ((i + p) % cells)];
      sum[y * size + x] += weight * ((at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b);
    }
  }
  sum.forEach((v, i) => data.fill(Math.max(0, Math.min(255, (v - 0.22) * 455)), i * 4, i * 4 + 4));
  const t = new DataTexture(data, size, size);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Specks of dust that drift through the light. They all move in the vertex shader, so they cost next to nothing. */
export class Dust {
  readonly points: Points;
  private material: ShaderMaterial;

  constructor() {
    const { count, box } = AIR.dust, home = new Float32Array(count * 3), kind = new Float32Array(count);
    let seed = 23;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      home.set([box.x[0] + rand() * (box.x[1] - box.x[0]), rand() * box.tall, box.z[0] + rand() * (box.z[1] - box.z[0])], i * 3);
      kind[i] = rand();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(home, 3));
    g.setAttribute('kind', new BufferAttribute(kind, 1));
    this.material = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      uniforms: { time: { value: 0 }, tint: { value: new Color() }, big: { value: 1 }, risen: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float kind;
        uniform float time, big, risen;
        varying float glow;
        void main() {
          vec3 p = position;
          float t = time * ( 0.5 + kind ), turn = kind * 40.0;
          p.x += sin( t * 0.31 + turn ) * 0.22;
          p.z += cos( t * 0.23 + turn * 1.7 ) * 0.2;
          // Dust in the lobby is left behind when the lift goes down. Dust in the lift comes along.
          p.y = mod( p.y + t * 0.035 + sin( t * 0.4 + turn ) * 0.06 + step( p.z, 0.0 ) * risen, ${AIR.dust.box.tall.toFixed(2)} );
          vec4 seen = modelViewMatrix * vec4( p, 1.0 );
          gl_Position = projectionMatrix * seen;
          float size = big * projectionMatrix[ 1 ][ 1 ] * mix( ${AIR.dust.size[0]}, ${AIR.dust.size[1]}, kind * kind ) / - seen.z;
          gl_PointSize = max( size, 1.5 );
          // Too small to draw at full size, so dimmer instead. Fades at the floor, the ceiling and right by the camera.
          glow = min( 1.0, size / 1.5 ) * ( 0.35 + 0.65 * pow( 0.5 + 0.5 * sin( t * 0.9 + turn * 3.0 ), 2.0 ) )
            * smoothstep( 0.0, 0.3, p.y ) * smoothstep( ${AIR.dust.box.tall.toFixed(2)}, 2.4, p.y ) * smoothstep( 1.0, 2.4, - seen.z );
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        varying float glow;
        void main() {
          float d = length( gl_PointCoord - 0.5 ) * 2.0;
          gl_FragColor = vec4( tint * glow * pow( max( 0.0, 1.0 - d ), 1.6 ), 1.0 );
        }`,
    });
    this.points = new Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  update(renderer: WebGLRenderer, seconds: number, night: number, risen: number) {
    const u = this.material.uniforms, { day, night: dark } = AIR.dust;
    u.time.value = seconds;
    u.risen.value = risen;
    u.big.value = renderer.getDrawingBufferSize(size2).y / 2;
    (u.tint.value as Color).setRGB(...day).lerp(cool.setRGB(...dark), night);
  }
}
const size2 = new Vector2(), cool = new Color();

/** What the haze looks like right now, somewhere between day and night. */
export class Air {
  readonly warm = new Vector3();
  thick = 0;
  /** How much of it lies along the floor. */
  low = 0;
  seconds = 0;

  set(night: number, seconds: number) {
    const { day, night: dark } = AIR;
    const mix = (a: number, b: number) => a + (b - a) * night;
    this.warm.set(mix(day.colour[0], dark.colour[0]), mix(day.colour[1], dark.colour[1]), mix(day.colour[2], dark.colour[2]));
    this.thick = mix(day.thick, dark.thick);
    this.low = mix(day.low, dark.low);
    this.seconds = seconds;
  }
}
