// The lake. It is drawn in two parts. The slow part, the gradient and the light wandering
// over it, is expensive but hardly changes, so it goes into a smaller picture and is only
// redrawn some of the time. The quick part lights it with the ripples, every frame.

import { COVER, FRAME, Shader, Target } from './gl.js';

const NOISE = `
vec2 hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.4 * mix(mix(dot(hash2(i), f), dot(hash2(i + vec2(1, 0)), f - vec2(1, 0)), s.x),
                   mix(dot(hash2(i + vec2(0, 1)), f - vec2(0, 1)), dot(hash2(i + 1.0), f - 1.0), s.x), s.y);
}`;

export class Water {
  constructor(gl) {
    this.gl = gl;
    this.slow = new Shader(gl, COVER, `${FRAME}${NOISE}
      in vec2 uv; out vec4 colour;

      vec3 ramp(float d) {
        vec3 c = mix(u.stops[0].rgb, u.stops[1].rgb, smoothstep(0.0, 0.27, d));
        c = mix(c, u.stops[2].rgb, smoothstep(0.2, 0.5, d));
        c = mix(c, u.stops[3].rgb, smoothstep(0.42, 0.76, d));
        return mix(c, u.stops[4].rgb, smoothstep(0.68, 1.0, d));
      }
      vec3 toSRGB(vec3 c) { // from OKLab
        vec3 lms = mat3(1, 1, 1, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.2914855480) * c;
        vec3 v = max(mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.7076147010) * (lms * lms * lms), 0.0);
        return mix(12.92 * v, 1.055 * pow(v, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v));
      }

      void main() {
        vec2 q = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0), p = q * u.view.xy;
        float t = u.view.z;

        // Depth: shallow at the top left, deep at the bottom right, with slow drifting shelves between.
        vec2 warp = vec2(noise(p * 0.07 + vec2(t * 0.021, 3.0)), noise(p * 0.07 + vec2(9.0, -t * 0.017)));
        float shelf = noise(p * 0.052 + warp * 0.9 + vec2(0.0, t * 0.012));
        float fine = noise(p * 0.15 + warp * 1.6 - vec2(t * 0.02, 0.0));
        float d = clamp(0.47 + q.x * 0.29 + q.y * 0.27 + shelf * 0.3 + fine * 0.07, 0.0, 1.0);
        float warm = noise(p * 0.06 + warp * 0.6 + vec2(20.0 - t * 0.014, 5.0));
        vec3 col = toSRGB(mix(ramp(d), u.blush.rgb, smoothstep(-0.1, 0.6, warm) * 0.75 * (1.0 - smoothstep(0.12, 0.42, d))));

        // Light through the surface: thin wandering lines, brightest where it is shallow.
        vec2 c = p * 0.42 + warp * 1.4;
        float n1 = noise(c + vec2(t * 0.07, -t * 0.05) + 0.5 * noise(c * 1.9 - t * 0.06));
        float n2 = noise(c * 1.35 + vec2(-t * 0.06, t * 0.065) + 7.0);
        float lines = pow(1.0 - min(abs(n1) * 1.7, 1.0), 9.0) + 0.65 * pow(1.0 - min(abs(n2) * 1.7, 1.0), 10.0);
        lines *= smoothstep(-0.35, 0.5, noise(p * 0.11 + vec2(t * 0.03, 40.0)));
        col = mix(col, u.light.rgb, clamp(lines * u.light.a * mix(1.0, 0.35, d), 0.0, 1.0));
        colour = vec4(col, 1);
      }`);

    this.quick = new Shader(gl, COVER, `${FRAME}
      in vec2 uv; out vec4 colour;
      uniform sampler2D bed;

      float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

      void main() {
        vec3 wave = texture(ripples, uv).xyz;
        vec2 p = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) * u.view.xy + wave.xy * 0.05;
        vec3 col = texture(bed, toUV(p)).rgb;

        // Two soft shadows, down and to the right: the boat's, and the float's while it is in the air.
        float c = cos(u.boat.z), s = sin(u.boat.z), high = max(u.bob.z, 0.0);
        vec2 b = p - u.boat.xy - vec2(0.2, 0.3);
        b = vec2(c * b.x - s * b.y, s * b.x + c * b.y);
        float shade = 0.85 - 0.85 * smoothstep(-0.2, 0.28, (length(b / vec2(1.72, 0.66)) - 1.0) * 0.66);
        float bob = length(p - u.bob.xy - vec2(0.2, 0.3) * high);
        shade = max(shade, (1.0 - smoothstep(0.02, 0.2 + high * 0.1, bob)) * min(high * 2.0, 0.6));
        col = mix(col, u.shade.rgb, shade * u.look.x);

        // A crest gathers the light into a thin bright line and leaves a little shade beside it.
        // The side of a wave that faces the sun, at the top left, is brighter too.
        float lit = wave.z + dot(wave.xy, vec2(0.64, 0.77)) * 0.6;
        col = mix(col, u.light.rgb, 1.0 - exp(-max(lit, 0.0) * 0.8));
        col = mix(col, u.shade.rgb, (1.0 - exp(min(lit, 0.0) * 0.8)) * u.shade.a);

        // Grain, which also hides the steps between one colour and the next.
        vec2 g = floor(gl_FragCoord.xy / u.view.w);
        colour = vec4(col + (hash(g) + hash(g + 71.3) - 1.0) * u.look.y, 1);
      }`);
    this.shaders = [this.slow, this.quick];
  }

  /** width and height are in CSS pixels. */
  resize(width, height) {
    const { gl } = this;
    const w = Math.round(width * 0.75);
    const h = Math.round(height * 0.75);
    if (this.bed?.width === w && this.bed.height === h) return;
    this.bed?.remove();
    this.bed = new Target(gl, w, h, gl.RGBA8);
    this.bed.show(1);
  }

  drawBed() {
    this.bed.open();
    this.slow.use();
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  draw() {
    this.quick.use();
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
}
