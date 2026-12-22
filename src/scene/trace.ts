import {
  Color, DepthTexture, DirectionalLight, Group, HalfFloatType, Matrix4, Mesh, MeshStandardMaterial, NearestFilter, PerspectiveCamera, ShaderMaterial, Vector2,
  Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { AIR, FINISH, LIGHTS } from '../config';
import { Air, wisps } from './air';

const T = FINISH.trace, B = FINISH.beams;
const v = (a: readonly number[]) => `vec3( ${a.map((n) => n.toFixed(3)).join(', ')} )`;

/**
 * Rays for the lift's own surfaces. The people inside are described as a few
 * rounded shapes, and each wall and floor pixel sends rays to them: one for
 * its reflection and one towards the ceiling lamp for a soft shadow.
 */
export const TRACE_GLSL = /* glsl */ `
  uniform vec4 bodyA[ ${T.shapes} ];
  uniform vec4 bodyB[ ${T.shapes} ];
  uniform vec3 bodyTint[ ${T.shapes} ];
  uniform int bodyCount;
  uniform float traceOn;

  // Nearest approach of a ray to a rounded limb: x is how close, y how far along the ray.
  vec2 nearLimb( vec3 from, vec3 dir, vec3 a, vec3 b, out vec3 on ) {
    vec3 limb = b - a, w = from - a;
    float lb = dot( dir, limb ), ll = max( dot( limb, limb ), 1e-5 ), wd = dot( w, dir ), wl = dot( w, limb );
    float bottom = max( ll - lb * lb, 1e-5 );
    float s = clamp( ( wl - lb * wd ) / bottom, 0.0, 1.0 );
    float t = max( dot( a + limb * s - from, dir ), 0.0 );
    s = clamp( dot( from + dir * t - a, limb ) / ll, 0.0, 1.0 );
    t = max( dot( a + limb * s - from, dir ), 0.0 );
    on = a + limb * s;
    return vec2( length( from + dir * t - on ), t );
  }

  // How much of a round lamp can be seen from here.
  float lampSeen( vec3 here ) {
    vec3 to = ${v(T.lamp)} - here, on;
    float far = length( to ), seen = 1.0;
    to /= far;
    for ( int i = 0; i < bodyCount; i ++ ) {
      vec2 hit = nearLimb( here, to, bodyA[ i ].xyz, bodyB[ i ].xyz, on );
      float soft = ${T.lampSize.toFixed(3)} * hit.y / max( far - hit.y, 0.2 ) + 0.015;
      seen *= mix( 1.0, smoothstep( bodyA[ i ].w - soft, bodyA[ i ].w + soft, hit.x ), step( 0.02, hit.y ) );
    }
    return mix( 1.0, seen, traceOn );
  }

  // How closed in this spot is by the people next to it.
  float roomAround( vec3 here, vec3 facing ) {
    float open = 1.0;
    for ( int i = 0; i < bodyCount; i ++ ) {
      vec3 a = bodyA[ i ].xyz, limb = bodyB[ i ].xyz - a;
      vec3 to = a + limb * clamp( dot( here - a, limb ) / max( dot( limb, limb ), 1e-5 ), 0.0, 1.0 ) - here;
      float far = length( to ), r = bodyA[ i ].w;
      open *= 1.0 - saturate( dot( to / far, facing ) * 0.6 + 0.4 ) * saturate( r * r / ( far * far ) ) * 0.7;
    }
    return mix( 1.0, open, traceOn );
  }

  // Colour and cover of whoever a reflection ray meets. Farther ones are blurrier, as in real lacquer.
  vec4 bodySeen( vec3 here, vec3 dir, float rough, vec3 light ) {
    vec4 found = vec4( 0.0 );
    float nearest = 1e3;
    vec3 on;
    for ( int i = 0; i < bodyCount; i ++ ) {
      float r = bodyA[ i ].w;
      vec2 hit = nearLimb( here, dir, bodyA[ i ].xyz, bodyB[ i ].xyz, on );
      if ( hit.y < 0.02 ) continue;
      float soft = 0.012 + hit.y * rough * 0.55;
      float cover = 1.0 - smoothstep( r - soft, r + soft, hit.x );
      if ( cover < 0.004 ) continue;
      float into = sqrt( max( r * r - hit.x * hit.x, 0.0 ) );
      vec3 face = normalize( here + dir * ( hit.y - into ) - on + vec3( 0.0, 1e-4, 0.0 ) );
      vec3 lit = bodyTint[ i ] * light * ( 0.22 + 0.78 * saturate( dot( face, normalize( ${v(T.lamp)} - on ) ) ) );
      if ( hit.y < nearest ) { found = vec4( mix( found.rgb * found.a, lit, cover ), max( cover, found.a ) ); nearest = hit.y; }
      else found = vec4( mix( lit * cover, found.rgb, found.a ), max( cover, found.a ) );
    }
    return found * vec4( vec3( 1.0 ), traceOn );
  }
  vec3 worldSpot( vec3 seen ) { return ( vec4( - seen, 0.0 ) * viewMatrix ).xyz + cameraPosition; }`;

/** Goes after the lamps have been added up, on any surface with TRACE_GLSL. */
export const TRACE_LIGHT = /* glsl */ `
  {
    vec3 spot = worldSpot( vViewPosition );
    float seen = mix( 1.0, lampSeen( spot ), ${T.shadow.toFixed(2)} ), open = roomAround( spot, ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
    reflectedLight.directDiffuse *= seen * open;
    reflectedLight.directSpecular *= seen;
    reflectedLight.indirectDiffuse *= open;
  }`;

interface Limb { a: Vector3; b: Vector3; tint: Vector3; wide: number; from: string; to: string; up: number }

/** Keeps track of who is in the lift, for the rays above. */
export class Bodies {
  readonly uniforms = {
    bodyA: { value: Array.from({ length: T.shapes }, () => new Vector4()) },
    bodyB: { value: Array.from({ length: T.shapes }, () => new Vector4()) },
    bodyTint: { value: Array.from({ length: T.shapes }, () => new Vector3()) },
    bodyCount: { value: 0 },
    traceOn: { value: 1 },
  };
  private people = new Map<Group, Limb[]>();

  add(person: Group) {
    const paint = { coat: new Vector3(0.3, 0.3, 0.3), skin: new Vector3(0.6, 0.4, 0.3), legs: new Vector3(0.03, 0.03, 0.05) };
    let seen = 0;
    person.traverse((o) => {
      const m = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (!m?.name?.startsWith('G_')) return;
      const { r, g, b } = m.color;
      if (/_r80_m0$/.test(m.name)) paint.legs.set(r, g, b);
      else if (seen < 2) paint[seen++ ? 'skin' : 'coat'].set(r, g, b);
    });
    const limb = (from: string, to: string, wide: number, tint: Vector3, up = 0): Limb => ({ a: new Vector3(), b: new Vector3(), from, to, wide, tint, up });
    this.people.set(person, [
      limb('head', 'head', 0.29, paint.skin, 0.27), limb('hips', 'chest', 0.235, paint.coat, 0.1),
      limb('thighL', 'footL', 0.085, paint.legs), limb('thighR', 'footR', 0.085, paint.legs),
      limb('armL', 'handL', 0.075, paint.coat), limb('armR', 'handR', 0.075, paint.coat),
    ]);
  }

  remove(person: Group) { this.people.delete(person); }

  update() {
    const { bodyA, bodyB, bodyTint, bodyCount } = this.uniforms;
    let n = 0;
    for (const [person, limbs] of this.people) {
      if (!person.visible || person.position.z < -0.7 || n + limbs.length > T.shapes) continue;
      person.updateMatrixWorld(true);
      for (const l of limbs) {
        l.a.setFromMatrixPosition(person.getObjectByName(l.from)!.matrixWorld);
        l.b.setFromMatrixPosition(person.getObjectByName(l.to)!.matrixWorld);
        l.b.y += l.up;
        if (l.from === l.to) l.a.copy(l.b);
        bodyA.value[n].set(l.a.x, l.a.y, l.a.z, l.wide);
        bodyB.value[n].set(l.b.x, l.b.y, l.b.z, 0);
        bodyTint.value[n++].copy(l.tint);
      }
    }
    bodyCount.value = n;
  }
}

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const SPACE = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D depth;
  uniform mat4 unproject;
  // Always the middle of a depth pixel, because halfway between two gives stripes.
  vec3 place( vec2 uv ) {
    vec2 size = vec2( textureSize( depth, 0 ) );
    uv = ( floor( uv * size + 0.01 ) + 0.5 ) / size;
    vec4 p = unproject * vec4( vec3( uv, textureLod( depth, uv, 0.0 ).r ) * 2.0 - 1.0, 1.0 );
    return p.xyz / p.w;
  }`;

/**
 * Light bouncing between things on screen. From every pixel, short rays look
 * around for what is close by: it blocks some light and passes on its colour.
 */
export class BouncePass extends Pass {
  private half = [0, 1].map(() => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false }));
  private texel = new Vector2();
  private quad = new FullScreenQuad();
  camera = new PerspectiveCamera();
  /** The light whose beams show in the air, and how thick that air is. */
  sun: DirectionalLight | null = null;
  haze = 0;
  /** Colour and strength of the ceiling lamp. */
  readonly lamp = new Vector3();
  /** Haze and mist with a glow of their own. */
  readonly air = new Air();
  private shared = { depth: { value: null as unknown }, unproject: { value: new Matrix4() } };
  private look = new ShaderMaterial({
    uniforms: { ...this.shared, picture: { value: null }, project: { value: new Vector2() },
      sunMap: { value: null as unknown }, toSun: { value: new Matrix4() }, beam: { value: new Color() },
      wisp: { value: wisps() }, toWorld: { value: new Matrix4() }, glow: { value: new Vector3() }, lampGlow: { value: new Vector3() }, low: { value: 0 }, time: { value: 0 } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `${SPACE}
      uniform highp sampler2DShadow sunMap;
      uniform mat4 toSun;
      uniform vec3 beam;
      uniform sampler2D wisp;
      uniform mat4 toWorld;
      uniform vec3 glow;
      uniform vec3 lampGlow;
      uniform float low;
      uniform float time;
      // How thick the haze is at a spot: slow wisps, gathered near the floor when it is mist.
      float cloud( vec3 at ) {
        vec2 a = at.xz * ${AIR.wisp} + vec2( at.y * 0.17 + time, time * 0.6 );
        vec2 b = vec2( at.x + at.z * 0.6, at.y * 1.6 ) * ${(AIR.wisp * 1.9).toFixed(3)} + vec2( - time * 1.4, time * 0.5 );
        float puff = textureLod( wisp, a, 0.0 ).r * textureLod( wisp, b, 0.0 ).r * 2.6;
        return puff * mix( 1.0, exp( - max( at.y, 0.0 ) / ${AIR.mistTop} ) * 2.2, low );
      }
      uniform sampler2D picture;
      uniform vec2 project;
      // A surface only passes on colours it has.
      vec3 own( vec2 uv ) { vec3 c = textureLod( picture, uv, 0.0 ).rgb; return c / ( max( c.r, max( c.g, c.b ) ) + 0.08 ); }
      void main() {
        vec3 p = place( vUv );
        vec2 px = 1.0 / vec2( textureSize( depth, 0 ) );
        vec3 l = p - place( vUv - vec2( px.x, 0.0 ) ), r = place( vUv + vec2( px.x, 0.0 ) ) - p;
        vec3 d = p - place( vUv - vec2( 0.0, px.y ) ), u = place( vUv + vec2( 0.0, px.y ) ) - p;
        vec3 n = normalize( cross( abs( l.z ) < abs( r.z ) ? l : r, abs( d.z ) < abs( u.z ) ? d : u ) );
        float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        // Walk through the air towards this pixel, asking at each step whether the sun gets there.
        vec3 air = vec3( 0.0 );
        if ( beam.r + beam.b > 0.0 ) {
          vec3 stop = p * min( 1.0, ${B.reach.toFixed(1)} / length( p ) );
          float lit = 0.0, haze = 0.0, cone = 0.0;
          for ( int i = 0; i < ${B.steps}; i ++ ) {
            vec4 spot = vec4( stop * ( float( i ) + turn ) / ${B.steps}.0, 1.0 ), at = toSun * spot;
            vec3 here = ( toWorld * spot ).xyz;
            float thick = cloud( here );
            // Thinner close to the camera, so it sits round people and not over them.
            haze += thick * smoothstep( 1.5, 5.0, - spot.z );
            vec3 down = ${v(T.lamp)} - here;
            float drop = length( down );
            if ( here.z > 0.0 ) cone += smoothstep( 0.72, 0.95, down.y / drop ) / ( 0.4 + drop * drop ) * ( 0.5 + thick );
            if ( all( greaterThan( at.xyz, vec3( 0.0 ) ) ) && all( lessThan( at.xyz, vec3( 1.0 ) ) ) ) lit += texture( sunMap, at.xyz ) * ( 0.55 + thick * 0.75 );
          }
          air = ( beam * lit + glow * haze + lampGlow * cone ) * length( stop ) / ${B.steps}.0;
        }
        if ( - p.z > ${T.far.toFixed(1)} ) { gl_FragColor = vec4( air, 1.0 ); return; }
        vec2 size = project * ${T.radius.toFixed(3)} / - p.z * 0.5;
        float shut = 0.0;
        vec3 bounced = vec3( 0.0 );
        for ( int i = 0; i < ${T.rays}; i ++ ) {
          float far = ( float( i ) + turn ) / ${T.rays}.0, angle = ( float( i ) + turn ) * 2.399963;
          vec2 at = vUv + vec2( cos( angle ), sin( angle ) ) * size * ( far * far * 0.95 + 0.05 );
          if ( at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 ) continue;
          vec3 to = place( at ) - p;
          float away = length( to ) + 1e-4, up = max( 0.0, dot( n, to ) / away - 0.12 );
          float near = saturate( 1.0 - away / ${T.radius.toFixed(3)} );
          shut += up * near;
          bounced += min( textureLod( picture, at, 0.0 ).rgb, vec3( 2.5 ) ) * up * near;
        }
        gl_FragColor = vec4( bounced * ( ${(T.bounce * 3).toFixed(3)} / ${T.rays}.0 ) * own( vUv ) + air, clamp( 1.0 - shut * ${(T.shade * 3).toFixed(3)} / ${T.rays}.0, 0.0, 1.0 ) );
      }`.replaceAll('saturate(', 'saturate01(').replace('varying vec2 vUv;', 'float saturate01( float x ) { return clamp( x, 0.0, 1.0 ); }\nvarying vec2 vUv;'),
  });
  private smooth = new ShaderMaterial({
    uniforms: { ...this.shared, found: { value: null }, along: { value: new Vector2() } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `${SPACE}
      uniform sampler2D found;
      uniform vec2 along;
      void main() {
        float here = place( vUv ).z, sum = 1.0;
        vec4 all = textureLod( found, vUv, 0.0 );
        for ( int i = - 3; i <= 3; i ++ ) {
          if ( i == 0 ) continue;
          vec2 at = vUv + along * float( i );
          float w = max( 0.0, 1.0 - abs( place( at ).z - here ) * 14.0 ) * ( 1.0 - abs( float( i ) ) * 0.18 );
          all += textureLod( found, at, 0.0 ) * w;
          sum += w;
        }
        gl_FragColor = all / sum;
      }`,
  });
  private mix = new ShaderMaterial({
    uniforms: { picture: { value: null }, found: { value: null } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D picture;
      uniform sampler2D found;
      void main() {
        vec4 seen = textureLod( picture, vUv, 0.0 ), light = textureLod( found, vUv, 0.0 );
        // Lamps and the sun are not shaded.
        float bright = max( seen.r, max( seen.g, seen.b ) );
        gl_FragColor = vec4( seen.rgb * mix( light.a, 1.0, smoothstep( 1.2, 3.0, bright ) ) + light.rgb, seen.a );
      }`,
  });

  /** The depth picture the rays run through. */
  static depth() {
    const d = new DepthTexture(4, 4);
    d.minFilter = d.magFilter = NearestFilter;
    return d;
  }

  override setSize(w: number, h: number) {
    for (const t of this.half) t.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    this.texel.set(2 / w, 2 / h);
  }

  override render(renderer: WebGLRenderer, write: WebGLRenderTarget, read: WebGLRenderTarget) {
    const draw = (material: ShaderMaterial, to: WebGLRenderTarget | null) => {
      this.quad.material = material;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    };
    const [a, b] = this.half, e = this.camera.projectionMatrix.elements;
    this.shared.depth.value = read.depthTexture;
    this.shared.unproject.value.copy(this.camera.projectionMatrixInverse);
    this.look.uniforms.picture.value = read.texture;
    this.look.uniforms.project.value.set(e[0], e[5]);
    const { sunMap, toSun, beam } = this.look.uniforms, map = this.sun?.shadow.map?.depthTexture;
    beam.value.setRGB(0, 0, 0);
    if (this.sun && map && this.haze) {
      sunMap.value = map;
      toSun.value.multiplyMatrices(this.sun.shadow.matrix, this.camera.matrixWorld);
      beam.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * this.haze);
      const u = this.look.uniforms, { air } = this;
      u.toWorld.value.copy(this.camera.matrixWorld);
      u.glow.value.copy(air.warm).multiplyScalar(air.thick);
      u.lampGlow.value.copy(this.lamp).multiplyScalar(AIR.cone);
      u.low.value = air.low;
      u.time.value = air.seconds * AIR.drift;
    }
    draw(this.look, a);
    this.smooth.uniforms.found.value = a.texture;
    this.smooth.uniforms.along.value.set(this.texel.x, 0);
    draw(this.smooth, b);
    this.smooth.uniforms.found.value = b.texture;
    this.smooth.uniforms.along.value.set(0, this.texel.y);
    draw(this.smooth, a);
    this.mix.uniforms.picture.value = read.texture;
    this.mix.uniforms.found.value = a.texture;
    draw(this.mix, this.renderToScreen ? null : write);
  }
}

/** Roughly how bright someone standing under the ceiling lamp is, for their reflection. */
export const lampLight = (night: number) => {
  const { day, night: dark } = LIGHTS;
  return new Vector3(...([0, 1, 2] as const).map((i) =>
    (day.ceiling.color[i] * day.ceiling.intensity * (1 - night) + dark.ceiling.color[i] * dark.ceiling.intensity * night) * T.gleam));
};
