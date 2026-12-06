export const PERIPHERAL_VISION_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform vec4 inputClamp;
uniform vec2 center;
uniform float innerRadius;
uniform float outerRadius;
uniform float strength;
uniform float blur;
uniform mat3 colorMatrix;
uniform float saturation;
uniform vec3 tint;
uniform float tintStrength;
uniform float exposure;

vec4 sampleClamped(vec2 offset) {
  return texture2D(uSampler, clamp(vTextureCoord + offset, inputClamp.xy, inputClamp.zw));
}

vec4 blurred(vec4 base, float amount) {
  vec2 px = inputSize.zw * blur * amount;
  vec4 sum = base;
  sum += sampleClamped(vec2(px.x, 0.0));
  sum += sampleClamped(vec2(-px.x, 0.0));
  sum += sampleClamped(vec2(0.0, px.y));
  sum += sampleClamped(vec2(0.0, -px.y));
  sum += sampleClamped(px * 0.7071);
  sum += sampleClamped(-px * 0.7071);
  sum += sampleClamped(vec2(px.x, -px.y) * 0.7071);
  sum += sampleClamped(vec2(-px.x, px.y) * 0.7071);
  return sum / 9.0;
}

vec3 perceive(vec3 rgb) {
  vec3 mapped = colorMatrix * rgb;
  float luma = dot(mapped, vec3(0.299, 0.587, 0.114));
  mapped = mix(vec3(luma), mapped, saturation);
  return mix(mapped, mapped * tint, tintStrength);
}

void main() {
  vec2 screen = vTextureCoord * inputSize.xy + outputFrame.xy;
  float t = smoothstep(innerRadius, outerRadius, distance(screen, center)) * strength;
  vec4 color = texture2D(uSampler, vTextureCoord);
  if (t > 0.001) color = blurred(color, t);
  color.rgb = perceive(color.rgb);
  float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  color.rgb = mix(color.rgb, vec3(luma), t * 0.8);
  color.rgb *= (1.0 - 0.3 * t) * exposure;
  color.rgb = min(color.rgb, vec3(color.a));
  gl_FragColor = color;
}
`;

export const IDENTITY_COLOR_MATRIX = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

export const PERIPHERAL_VISION_DEFAULT_UNIFORMS = Object.freeze({
  innerRadius: 0,
  outerRadius: 1,
  strength: 0,
  blur: 6,
  saturation: 1,
  tintStrength: 0,
  exposure: 1,
});

export function createPeripheralVisionFilter(pixi = globalThis.PIXI) {
  if (!pixi?.Filter) return null;
  return new pixi.Filter(undefined, PERIPHERAL_VISION_FRAGMENT, {
    center: new Float32Array([0, 0]),
    colorMatrix: new Float32Array(IDENTITY_COLOR_MATRIX),
    tint: new Float32Array([1, 1, 1]),
    ...PERIPHERAL_VISION_DEFAULT_UNIFORMS,
  });
}
