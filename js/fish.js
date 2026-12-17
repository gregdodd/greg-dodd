// Drawing the fish. Every fish of a kind is the same flat outline, sent once; what differs
// from fish to fish is ten numbers, and the graphics card draws them all in one go. The
// swimming itself, the bend that runs down the body, is worked out on the card.

import { FRAME, Shader, rgb, smooth } from './gl.js';
import { KINDS } from './kinds.js';

const EACH = 10; // numbers for one fish
const BYTES = EACH * 4;

/** Triangles for one kind. Each corner is: how far along, how far out, which side, and whether it is fin. */
function outline(kind) {
  const line = kind.smooth ? smooth(kind.outline, kind.smooth) : kind.outline;
  const out = [];
  // The last point on the spine is pulled in, which makes the fork of the tail.
  const spine = (i) => line[i][0] - (i === line.length - 1 ? kind.fork : 0);
  for (const side of [1, -1]) {
    for (let i = 1; i < line.length; i++) {
      const a = [spine(i - 1), 0, 0, 0];
      const b = [line[i - 1][0], line[i - 1][1] * side, side, 0];
      const c = [spine(i), 0, 0, 0];
      const d = [line[i][0], line[i][1] * side, side, 0];
      out.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
    for (const fin of kind.fins) for (let i = 0; i < 6; i += 2) out.push(fin[i], fin[i + 1] * side, side * 0.6, 1);
  }
  return out;
}

export class Fish {
  constructor(gl, flock) {
    this.gl = gl;
    this.flock = flock;
    this.look = new Shader(gl, `${FRAME}
      layout(location = 0) in vec4 corner; // along, out, side, fin
      layout(location = 1) in vec4 place;  // x, z, heading, phase
      layout(location = 2) in vec4 body;   // size, depth, turn, glow
      layout(location = 3) in vec2 more;   // how light or dark a one it is, and how hard it is swimming
      uniform vec4 gait;                   // sway, flap, whether this is a shadow, pattern
      out vec3 at; // along, out, fin
      out float side, depth, glow, flash, tone;
      void main() {
        float s = corner.x, curl = body.z;
        // A wing raised or lowered looks narrower from above.
        float flap = gait.y * (0.5 + 0.5 * sin(place.w - s * 3.0)) * abs(corner.y) * 2.5;
        float z = corner.y * (1.0 - flap) + (sin(place.w - s * 4.4) * gait.x * (0.3 + more.y) - curl * 0.16) * s * s;
        vec2 p = vec2(0.42 - s, z) * body.x;
        float c = cos(place.z), n = sin(place.z);
        p = vec2(c * p.x - n * p.y, n * p.x + c * p.y) + place.xy;
        if (gait.z > 0.0) p += vec2(0.13, 0.19) * (1.6 - body.y);
        // The surface bends what is under it.
        p += texture(ripples, toUV(p)).xy * 0.05;
        // Which flank is toward the light, which is at the top left.
        side = corner.z * (n * 0.64 - c * 0.77) + flap * 0.9;
        flash = clamp(abs(curl) * 1.5 - 0.25, 0.0, 1.0);
        at = vec3(s, corner.yw);
        depth = body.y; glow = clamp(body.w, 0.0, 1.0); tone = more.x;
        gl_Position = onScreen(p);
      }`, `${FRAME}
      in vec3 at; in float side, depth, glow, flash, tone; out vec4 colour;
      uniform vec4 gait; uniform vec3 back, mark, fins;

      float spots(vec2 p, float size) {
        vec2 cell = floor(p), f = fract(p) - 0.5;
        vec2 off = fract(sin(vec2(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1)))) * 437.5) - 0.5;
        return 1.0 - smoothstep(size * 0.6, size, length(f - off * 0.5));
      }
      void main() {
        if (gait.z > 0.0) { colour = vec4(u.shade.rgb, u.look.x * 0.42 * (1.0 - depth * 0.6)); return; }
        float s = at.x, across = at.y, marks = 0.0;
        int pattern = int(gait.w);
        if (pattern == 1) // bars
          marks = smoothstep(-0.1, 0.45, sin(s * 37.0 + tone * 2.0)) * smoothstep(0.12, 0.2, s) * (1.0 - smoothstep(0.72, 0.82, s));
        if (pattern == 2) // patches
          marks = smoothstep(0.12, 0.22, sin(s * 17.0 + tone * 31.0) * 0.8 + sin(s * 6.0 + across * 24.0 + tone * 17.0) * 0.5) * (1.0 - smoothstep(0.72, 0.86, s));
        if (pattern == 3) // spots
          marks = spots(vec2(s, across) * 15.0, 0.29) * smoothstep(0.06, 0.12, s) * (1.0 - smoothstep(0.4, 0.48, s)) * 0.5;
        if (pattern == 4) // flecks
          marks = spots(vec2(s * 22.0, across * 46.0), 0.32) * smoothstep(0.14, 0.2, s) * (1.0 - smoothstep(0.8, 0.88, s)) * 0.5;
        vec3 c = mix(mix(back, mark, marks), fins, at.z) * (0.93 + tone * 0.14);
        float sun = clamp(side, 0.0, 1.0);
        c = mix(c, u.flash.rgb, sun * (0.16 + flash * (pattern > 0 ? 0.3 : 0.75)) * (1.0 - smoothstep(0.6, 1.0, s) * 0.6));
        // A plain fish turns gold on the hook. The others are bright enough.
        if (pattern == 0) c = mix(c, mix(u.caught.rgb, u.flash.rgb, sun * 0.5), glow);
        colour = vec4(c, mix(mix(0.9, 0.42, depth) * (1.0 - at.z * 0.3), 1.0, glow));
      }`);

    this.shaders = [this.look];

    const corners = KINDS.map(outline);
    this.sizes = corners.map((c) => c.length / 4);
    this.starts = corners.map((_, k) => this.sizes.slice(0, k).reduce((a, b) => a + b, 0));
    const shapes = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, shapes);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners.flat()), gl.STATIC_DRAW);

    this.numbers = new Float32Array(flock.total * EACH);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);

    // The fish are kept in order of kind, so each kind starts part of the way into the buffer.
    this.kinds = KINDS.map((_, k) => {
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, shapes);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      [[1, 4, 0], [2, 4, 16], [3, 2, 32]].forEach(([slot, size, from]) => {
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot, size, gl.FLOAT, false, BYTES, flock.first[k] * BYTES + from);
        gl.vertexAttribDivisor(slot, 1);
      });
      return array;
    });
    gl.bindVertexArray(null);
  }

  colour(css) {
    this.paints = KINDS.map(({ name }) => ['', '-mark', '-fins'].map((part) => new Float32Array(rgb(css(name + part) || css(name)))));
  }

  /** Where everyone is now: part of the way from the last step to this one. */
  place(blend) {
    const f = this.flock;
    const n = this.numbers;
    for (let k = 0; k < KINDS.length; k++) {
      const { lift } = KINDS[k];
      for (let i = f.first[k], last = i + f.live[k]; i < last; i++) {
        const o = i * EACH;
        const glow = f.glow[i];
        n[o] = f.wasX[i] + (f.x[i] - f.wasX[i]) * blend;
        n[o + 1] = f.wasZ[i] + (f.z[i] - f.wasZ[i]) * blend;
        n[o + 2] = f.wasHeading[i] + (f.heading[i] - f.wasHeading[i]) * blend;
        n[o + 3] = f.wasPhase[i] + (f.phase[i] - f.wasPhase[i]) * blend;
        n[o + 4] = f.size[i] + glow * lift;
        n[o + 5] = f.depth[i];
        n[o + 6] = Math.max(-5, Math.min(5, f.turn[i])); // a fish can only bend so far
        n[o + 7] = glow;
        n[o + 8] = f.tone[i];
        n[o + 9] = f.stroke[i];
      }
    }
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, n);
  }

  draw() {
    const { gl, flock } = this;
    const at = this.look.use();
    for (let shadow = 1; shadow >= 0; shadow--)
      for (let k = 0; k < KINDS.length; k++) {
        const kind = KINDS[k];
        const paint = this.paints[k];
        gl.uniform4f(at.gait, kind.sway, kind.flap, shadow, kind.pattern);
        gl.uniform3fv(at.back, paint[0]);
        gl.uniform3fv(at.mark, paint[1]);
        gl.uniform3fv(at.fins, paint[2]);
        gl.bindVertexArray(this.kinds[k]);
        gl.drawArraysInstanced(gl.TRIANGLES, this.starts[k], this.sizes[k], flock.live[k]);
      }
    gl.bindVertexArray(null);
  }
}
