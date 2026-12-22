import { ShaderChunk } from 'three';

/**
 * The storyboard was rendered with AgX plus Blender's "Medium High Contrast"
 * look. three.js only ships plain AgX, which comes out flatter, so the custom
 * tone mapping slot is AgX with a contrast and saturation step added.
 */
export function installToneMapping() {
  const slot = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (!ShaderChunk.tonemapping_pars_fragment.includes(slot)) throw new Error('three.js tone mapping slot moved');
  ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(slot, /* glsl */ `
    vec3 CustomToneMapping( vec3 color ) {
      vec3 c = pow( max( AgXToneMapping( color ), 0.0 ), vec3( 1.0 / 2.2 ) );
      c = pow( c, vec3( 1.38 ) ) * 1.12;
      float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = max( mix( vec3( l ), c, 1.45 ), 0.0 );
      return clamp( pow( c, vec3( 2.2 ) ), 0.0, 1.0 );
    }`);
}
