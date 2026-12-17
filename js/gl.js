// The few helpers that plain WebGL2 needs: shaders, textures to draw into, and a curve.

/** Compiles in the background. Wait for `ready` before drawing with it. */
export class Shader {
  constructor(gl, vertex, fragment) {
    this.gl = gl;
    this.program = gl.createProgram();
    this.parts = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const part = gl.createShader(type);
      gl.shaderSource(part, `#version 300 es\nprecision highp float;\nprecision highp int;\n${source}`);
      gl.compileShader(part);
      gl.attachShader(this.program, part);
      return part;
    });
    gl.linkProgram(this.program);
  }

  /** Look up where each uniform lives, and point each texture at its own slot. */
  finish(slots) {
    const { gl, program } = this;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return;
      throw new Error(this.parts.map((part) => gl.getShaderInfoLog(part)).join('\n') || gl.getProgramInfoLog(program));
    }
    this.parts.forEach((part) => gl.deleteShader(part));
    this.at = {};
    gl.useProgram(program);
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(program, i).name.replace('[0]', '');
      this.at[name] = gl.getUniformLocation(program, name);
      if (name in slots) gl.uniform1i(this.at[name], slots[name]);
    }
    const block = gl.getUniformBlockIndex(program, 'Frame');
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
  }

  use() {
    this.gl.useProgram(this.program);
    return this.at;
  }
}

/** Asking about a shader too early makes the page wait for it, so ask only whether it is done. */
export async function ready(gl, shaders, slots) {
  const done = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
  while (done && !gl.isContextLost() && !shaders.every((s) => gl.getProgramParameter(s.program, done))) await nextFrame();
  shaders.forEach((s) => s.finish(slots));
}

export const nextFrame = () => new Promise((done) => { requestAnimationFrame(done); });

/** A texture that can be drawn into. */
export class Target {
  constructor(gl, width, height, format) {
    Object.assign(this, { gl, width, height });
    this.texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7); // a slot nothing else uses
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const depth = format === gl.DEPTH_COMPONENT24;
    if (depth) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, depth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('This graphics card cannot draw the lake.');
    if (!depth) gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Send the drawing that follows here. */
  open() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.frame);
    this.gl.viewport(0, 0, this.width, this.height);
  }

  show(slot) {
    this.gl.activeTexture(this.gl.TEXTURE0 + slot);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
  }

  remove() {
    this.gl.deleteTexture(this.texture);
    this.gl.deleteFramebuffer(this.frame);
  }
}

/** One triangle that covers the whole picture. Needs no vertices of its own. */
export const COVER = `
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** A smooth line through some [x, y] points (Catmull-Rom), as count + 1 new points. */
export function smooth(points, count) {
  const last = points.length - 1;
  return Array.from({ length: count + 1 }, (_, n) => {
    const at = (n / count) * last;
    const i = Math.min(Math.floor(at), last - 1);
    const t = at - i;
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(last, i + 2)]];
    return [0, 1].map((k) => b[k] + (t / 2) * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))));
  });
}

// --- What every shader shares ---
// What each needs to know about this moment: how big the water is, where the boat
// and the float are, and all the colours. It is sent to the graphics card once a frame, as
// one block, instead of separately to each shader.

const ROWS = ['view', 'boat', 'bob', 'look', 'stop1', 'stop2', 'stop3', 'stop4', 'stop5', 'blush', 'light', 'shade', 'flash', 'catch'];

/** Positions are in world units, with x to the right, z down the screen and y toward the eye. */
export const FRAME = `
layout(std140) uniform Frame {
  vec4 view;     // half the width and height of the water; time; size of a grain
  vec4 boat;     // x, z, angle
  vec4 bob;      // the float: x, z, height above the water
  vec4 look;     // how strong the shadows and the grain are; opacity of the giant
  vec4 stops[5]; // the water, shallow to deep, in OKLab
  vec4 blush;
  vec4 light, shade; // the last number: how strong the light lines are, and the shade beside a ripple
  vec4 flash, caught;
} u;

uniform sampler2D ripples; // see ripples.js: slope across, slope down, focus

vec2 toUV(vec2 p) { return vec2(p.x, -p.y) / u.view.xy * 0.5 + 0.5; }
vec4 onScreen(vec2 p) { return vec4(p.x / u.view.x, -p.y / u.view.y, 0, 1); }
/** With a little perspective: higher things are nearer the eye, so larger. */
vec4 fromAbove(vec3 p) {
  float w = 1.0 - p.y / 40.0;
  return vec4(p.x / u.view.x, -p.z / u.view.y, p.y * -0.18 * w, w);
}
`;

// Colours are written in CSS as #rrggbb.
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const linear = (hex) => rgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

/** Mixing in OKLab keeps the colours between two stops clean instead of grey. */
function oklab(hex) {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export class Frame {
  constructor(gl) {
    this.gl = gl;
    this.numbers = new Float32Array(ROWS.length * 4);
    for (const [i, row] of ROWS.entries()) this[row] = this.numbers.subarray(i * 4, i * 4 + 4);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer());
    gl.bufferData(gl.UNIFORM_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);
  }

  /** css looks up one of the custom properties in site.css. */
  colour(css) {
    for (const n of [1, 2, 3, 4, 5]) this[`stop${n}`].set(oklab(css(`water-${n}`)));
    this.blush.set(oklab(css('blush')));
    for (const name of ['light', 'shade', 'flash', 'catch']) this[name].set(rgb(css(name)));
    this.light[3] = css('glint');
    this.shade[3] = css('trough');
    this.look.set([css('shadow'), css('grain'), css('giant')]);
  }

  send() {
    this.gl.bufferSubData(this.gl.UNIFORM_BUFFER, 0, this.numbers);
  }
}
