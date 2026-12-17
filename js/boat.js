// Draws the boat, the angler and the tackle. These are real solid shapes with real light on
// them: the sun, the sky, the colour of the water from below, and their own shadows.

import { PARTS } from './angler.js';
import { FRAME, Shader, Target, linear, rgb } from './gl.js';
import { CORNER } from './mesh.js';
import { PAINTS, build } from './shapes.js';
import { FLOAT, LURE, TIP } from './tackle.js';

const SHADOW = 1024;
const ROD = 8; // points on the rod that are drawn, from the tip to the cork
const FINE = 3; // curves drawn between two points of the line or the rod
const STRAND = 6; // numbers for each corner of those: place, half its width, how far along, side

const CORNERS = `
layout(location = 0) in vec3 at; layout(location = 1) in vec3 normal; layout(location = 2) in vec3 kind; // paint, part, tone
uniform mat4 parts[${PARTS}];`;

// The sun only has to shade the boat and whoever is in it: shadows on the water are drawn by
// the water. So the sun sees a small square around the boat, along fixed directions.
const SUN = `
const vec3 SUN = normalize(vec3(-7, 18, -9));
const vec3 EAST = normalize(cross(vec3(0, 0, -1), SUN)), NORTH = cross(SUN, EAST);
vec3 bySun(vec3 p) {
  p -= vec3(u.boat.x, 0, u.boat.y);
  return vec3(dot(p, EAST) / 2.5, dot(p, NORTH) / 2.5, -dot(p, SUN) / 4.0);
}`;

export class Boat {
  constructor(gl) {
    this.gl = gl;
    this.depth = new Shader(gl, `${FRAME}${SUN}${CORNERS}
      void main() { gl_Position = vec4(bySun((parts[int(kind.y)] * vec4(at, 1)).xyz), 1); }`, 'void main() {}');
    this.solid = new Shader(gl, `${FRAME}${SUN}${CORNERS}
      uniform vec4 paints[${PAINTS.length}];
      out vec3 lean, paint, seen, own; out vec2 more;
      void main() {
        mat4 part = parts[int(kind.y)];
        vec3 p = (part * vec4(at, 1)).xyz;
        vec4 c = paints[int(kind.x)];
        lean = mat3(part) * normal;
        paint = c.rgb * kind.z;
        more = vec2(c.a, p.y); // how much grain it has, and how high it is
        own = at;
        seen = bySun(p) * 0.5 + 0.5;
        gl_Position = fromAbove(p);
      }`, `${FRAME}${SUN}
      in vec3 lean, paint, seen, own; in vec2 more; out vec4 colour;
      uniform highp sampler2DShadow shadows;
      uniform vec3 below; // light that comes back up off the water
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      float lines(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        vec3 n = normalize(lean);
        float sun = 0.0;
        for (int i = 0; i < 9; i++) sun += texture(shadows, vec3(seen.xy + (vec2(i % 3, i / 3) - 1.0) * 1.7 / ${SHADOW}.0, seen.z - 0.004)) / 9.0;
        vec3 light = mix(below, vec3(1), n.y * 0.5 + 0.5) * 1.7 + vec3(1.0, 0.95, 0.86) * max(dot(n, SUN), 0.0) * sun * 2.1;
        vec3 c = paint;
        // The grain of the wood runs along the boat. It is faint, and goes before it could flicker.
        float across = (own.z + own.y * 0.6) * 26.0 + sin(own.x * 1.7) * 0.8;
        float grain = (lines(across) * 0.65 + lines(across * 2.7 + 9.0) * 0.35 - 0.5) * more.x;
        c *= 1.0 + grain * 0.3 * (1.0 - smoothstep(0.3, 0.9, fwidth(across)));
        c *= light / 3.14159265;
        c = mix(c, below * 0.8, clamp(-more.y * 1.5, 0.0, 0.5));
        colour = vec4(mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1);
      }`);
    // The rod and the line are ribbons that always face the eye.
    this.strand = new Shader(gl, `${FRAME}
      layout(location = 0) in vec4 at; layout(location = 1) in vec2 place;
      uniform float shadow;
      out vec2 along; out float high;
      void main() {
        along = place; high = at.y;
        vec4 p = fromAbove(at.xyz);
        if (shadow > 0.0) p = onScreen(at.xz + vec2(0.2, 0.3) * max(at.y, 0.0));
        gl_Position = p;
      }`, `
      in vec2 along; in float high; out vec4 colour;
      uniform vec4 paint; uniform float shadow, round;
      void main() {
        colour = paint;
        if (shadow > 0.0) { colour.a *= shadow / (1.0 + max(high, 0.0) * 0.8); return; }
        // A rod is round: light along one side of it, with a few dark bindings where the rings are.
        colour.rgb *= 1.0 + round * (0.35 - along.y * along.y * 0.55 - along.y * 0.25);
        colour.rgb *= 1.0 - round * 0.45 * step(0.93, fract(along.x * 7.0 + 0.5));
        if (high < -0.02) colour.a *= 0.5;
      }`);
    this.shaders = [this.depth, this.solid, this.strand];

    const { numbers, count } = build();
    this.corners = count;
    this.array = gl.createVertexArray();
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);
    for (let slot = 0; slot < 3; slot++) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, CORNER * 4, slot * 12);
    }

    this.ribbon = new Float32Array((TIP + ROD + 4) * FINE * 2 * STRAND);
    this.strands = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.strands);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.ribbon.byteLength, gl.DYNAMIC_DRAW);
    [[4, 0], [2, 16]].forEach(([size, from], slot) => {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, STRAND * 4, from);
    });
    gl.bindVertexArray(null);
    this.shadows = new Target(gl, SHADOW, SHADOW, gl.DEPTH_COMPONENT24);
    this.shadows.show(3);
  }

  colour(css) {
    const grain = { rim: 0.8, wood: 1, bench: 1, floor: 1, oar: 0.6 };
    this.paints = new Float32Array(PAINTS.flatMap((name) => [...linear(css(name)), grain[name] ?? 0]));
    this.below = new Float32Array(linear(css('water-3')));
    this.shade = new Float32Array([...rgb(css('shade')), 0.5]);
    this.rodPaint = new Float32Array([...rgb(css('rod')), 1]);
    this.linePaint = new Float32Array([...rgb(css('line')), 0.8]);
  }

  /** What the sun can see. Do this before drawing anything to the screen. */
  castShadows(rig) {
    const { gl } = this;
    this.shadows.open();
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 2);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.depth.use().parts, false, rig.parts);
    gl.bindVertexArray(this.array);
    gl.drawArrays(gl.TRIANGLES, 0, this.corners);
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.DEPTH_TEST);
  }

  /** thin: the least half width that can be seen, in world units. */
  draw(rig, tackle, blend, thin) {
    const { gl } = this;
    this.length = 0;
    this.rodAt = this.wind(tackle, blend, TIP + ROD - 1, TIP, Math.max(0.007, thin * 0.6), Math.max(0.02, thin * 0.9));
    this.leaderAt = this.wind(tackle, blend, FLOAT, LURE, Math.max(0.005, thin * 0.5), Math.max(0.005, thin * 0.5));
    this.lineAt = this.wind(tackle, blend, TIP, FLOAT, Math.max(0.006, thin * 0.55), Math.max(0.006, thin * 0.55));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ribbon, 0, this.length * STRAND);

    // Shadows on the water first, so that the boat covers them.
    this.strip(1, this.shade, this.lineAt);
    this.strip(1, this.shade, this.rodAt);

    gl.enable(gl.DEPTH_TEST);
    const at = this.solid.use();
    gl.uniformMatrix4fv(at.parts, false, rig.parts);
    gl.uniform4fv(at.paints, this.paints);
    gl.uniform3fv(at.below, this.below);
    gl.bindVertexArray(this.array);
    gl.drawArrays(gl.TRIANGLES, 0, this.corners);
    this.strip(0, this.linePaint, this.leaderAt);
    this.strip(0, this.rodPaint, this.rodAt, 1);
    this.strip(0, this.linePaint, this.lineAt);
    gl.disable(gl.DEPTH_TEST);
  }

  strip(shadow, paint, [from, count], round = 0) {
    const { gl } = this;
    const at = this.strand.use();
    gl.uniform1f(at.shadow, shadow);
    gl.uniform1f(at.round, round);
    gl.uniform4fv(at.paint, paint);
    gl.bindVertexArray(this.strands);
    gl.drawArrays(gl.TRIANGLE_STRIP, from, count);
    gl.bindVertexArray(null);
  }

  /**
   * A ribbon through the points of the tackle from one to another, smoothed (Catmull-Rom) so
   * that the links cannot be told apart. The line goes TIP, count - 1, ... FLOAT; the rod the
   * other way. Returns where in the buffer it is.
   */
  wind(tackle, blend, from, to, thin, thick) {
    const { p, was, count } = tackle;
    const { ribbon } = this;
    const line = from === TIP; // points between the tip and the last one on the line are not in use
    const steps = line ? count - to : from - to;
    const spot = (n) => {
      const i = Math.max(0, Math.min(steps, n));
      return (line ? (i ? count - i : TIP) : from - i) * 3;
    };
    const start = this.length;
    const total = steps * FINE;
    const mark = (n, c) => {
      const i = Math.min(steps - 1, Math.floor(n / FINE));
      const t = n / FINE - i;
      const at = (k) => was[k + c] + (p[k + c] - was[k + c]) * blend;
      const b = at(spot(i));
      const d = at(spot(i + 1));
      const a = i ? at(spot(i - 1)) : 2 * b - d;
      const e = i + 2 <= steps ? at(spot(i + 2)) : 2 * d - b;
      return b + (t / 2) * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
    };
    for (let n = 0; n <= total; n++) {
      const x = mark(n, 0);
      const y = mark(n, 1);
      const z = mark(n, 2);
      let ax = mark(Math.min(total, n + 1), 0) - mark(Math.max(0, n - 1), 0);
      let az = mark(Math.min(total, n + 1), 2) - mark(Math.max(0, n - 1), 2);
      const l = Math.sqrt(ax * ax + az * az) || 1;
      ax /= l;
      az /= l;
      const along = n / total;
      const w = thick + (thin - thick) * along;
      for (let side = -1; side <= 1; side += 2) {
        const o = this.length++ * STRAND;
        ribbon[o] = x - az * w * side;
        ribbon[o + 1] = y;
        ribbon[o + 2] = z + ax * w * side;
        ribbon[o + 3] = w;
        ribbon[o + 4] = along;
        ribbon[o + 5] = side;
      }
    }
    return [start, this.length - start];
  }
}
