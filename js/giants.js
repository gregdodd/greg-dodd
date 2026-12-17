// Something very large, far below, on its way somewhere else. One of three comes past about
// once a minute: a sturgeon, a catfish or a great ray.

import { between, random } from './chance.js';
import { FRAME, Shader } from './gl.js';

// half and reach: how long and how wide a berth the small fish give it.
const SORTS = [
  { name: 'sturgeon', length: 10, half: 4.5, reach: 3.1, pace: 1.75, beat: 1.15 },
  { name: 'catfish', length: 9, half: 3.8, reach: 3.1, pace: 1.35, beat: 1.4 },
  { name: 'great ray', length: 9.5, half: 1.6, reach: 4.9, pace: 1.6, beat: 1.25 },
];

export class Giant {
  constructor() {
    Object.assign(this, { active: false, x: 0, z: 0, heading: 0, wasX: 0, wasZ: 0, wasHeading: 0, turn: 0, clock: 0, next: between(9, 16), sort: -1 });
    this.be(Math.floor(random() * SORTS.length));
  }

  be(sort) {
    this.sort = sort;
    Object.assign(this, SORTS[sort]);
  }

  /** Set off from an edge, past the boat on the side where the fish are, and never straight under it. */
  rise(halfW, halfH, boat, near) {
    // Never the same one twice running.
    this.be((this.sort + 1 + Math.floor(random() * (SORTS.length - 1))) % SORTS.length);
    const out = this.length * 0.62;
    const side = random() < 0.5 ? -1 : 1;
    let tx = near.x * 0.6;
    let tz = near.z * 0.6;
    const dx = tx - boat.x;
    const dz = tz - boat.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d < 5) {
      tx = boat.x + (dx / d) * 5;
      tz = boat.z + (dz / d) * 5;
    }
    const tall = halfH > halfW;
    this.x = this.wasX = tall ? between(-0.5, 0.5) * halfW : side * (halfW + out);
    this.z = this.wasZ = tall ? side * (halfH + out) : Math.max(-halfH, Math.min(halfH, tz + between(-0.5, 0.5) * halfH));
    this.heading = this.wasHeading = Math.atan2(tz - this.z, tx - this.x);
    this.veer = between(-0.012, 0.012);
    this.clock = 0;
    this.active = true;
  }

  step(dt, halfW, halfH, boat, near) {
    if (!this.active) {
      if ((this.next -= dt) < 0) this.rise(halfW, halfH, boat, near);
      return;
    }
    this.wasX = this.x;
    this.wasZ = this.z;
    this.wasHeading = this.heading;
    this.clock += dt;
    this.turn = this.veer + Math.sin(this.clock * 0.35) * 0.035;
    this.heading += this.turn * dt;
    const speed = this.pace * (1 + Math.sin(this.clock * this.beat) * 0.1);
    this.x += Math.cos(this.heading) * speed * dt;
    this.z += Math.sin(this.heading) * speed * dt;
    const gone = this.length * 0.65;
    if (this.clock > 6 && (Math.abs(this.x) > halfW + gone || Math.abs(this.z) > halfH + gone)) {
      this.active = false;
      this.next = between(6, 55); // plus the half minute it takes to cross
    }
  }
}

/** Each one is a soft shadow: how far a point is from the body, and so how dark it is there. */
export class GiantShadow {
  constructor(gl) {
    this.gl = gl;
    this.shader = new Shader(gl, `${FRAME}
      uniform vec4 place; // x, z, heading, length
      uniform vec4 gait;  // time, turn, which sort, speed of the beat
      out vec2 q;
      void main() {
        float s = float(gl_VertexID / 2) / 40.0, side = float(gl_VertexID % 2) * 2.0 - 1.0;
        bool ray = gait.z > 1.5;
        q = vec2(s, side * (ray ? 0.5 : 0.25)); // 0 at the nose, 1 at the tail
        float bend = ((ray ? 0.03 : 0.085) * sin(gait.x * gait.w - s * 3.6) - gait.y) * s * s;
        vec2 p = vec2(0.45 - s, q.y + bend) * place.w;
        float c = cos(place.z), n = sin(place.z);
        p = vec2(c * p.x - n * p.y, n * p.x + c * p.y) + place.xy;
        gl_Position = onScreen(p);
      }`, `${FRAME}
      in vec2 q; out vec4 colour;
      uniform vec4 gait;

      /** A rounded bar from a to b, ra thick at one end and rb at the other. */
      float bar(vec2 p, vec2 a, vec2 b, float ra, float rb) {
        vec2 ab = b - a;
        float k = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
        return length(p - a - ab * k) - mix(ra, rb, k);
      }
      /** Two shapes joined, with the corner between them filled. */
      float join(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
      }

      float sturgeon(float s, float v, float t) {
        float w = 0.074 * pow(smoothstep(-0.02, 0.3, s), 0.62) * (1.0 - smoothstep(0.26, 0.92, s) * 0.84);
        float d = max(v - w, max(0.015 - s, s - 0.95));
        d = join(d, bar(vec2(s, v), vec2(0.25, 0.045), vec2(0.345 + sin(t * 0.6) * 0.014, 0.118), 0.03, 0.017), 0.035);
        d = join(d, bar(vec2(s, v), vec2(0.63, 0.02), vec2(0.7, 0.048), 0.018, 0.01), 0.03);
        return join(d, bar(vec2(s, v), vec2(0.89, 0.0), vec2(0.972, 0.07), 0.016, 0.012), 0.04);
      }
      float catfish(float s, float v, float t) {
        // A wide flat head, whiskers, and a body that tapers all the way to a round tail.
        float w = 0.098 * pow(smoothstep(0.02, 0.14, s), 0.5) * (1.0 - smoothstep(0.16, 0.95, s) * 0.8);
        float d = max(v - w, max(0.04 - s, s - 0.95));
        d = join(d, bar(vec2(s, v), vec2(0.24, 0.07), vec2(0.315 + sin(t * 0.7) * 0.012, 0.142), 0.026, 0.02), 0.03);
        d = join(d, bar(vec2(s, v), vec2(0.93, 0.0), vec2(0.965, 0.018), 0.03, 0.026), 0.03);
        float whisker = bar(vec2(s, v), vec2(0.065, 0.06), vec2(0.1 + sin(t * 0.9) * 0.02, 0.2), 0.008, 0.002);
        return min(d, whisker + 0.012);
      }
      float greatRay(float s, float v, float t) {
        // Wings that rise and fall, so the span changes a little; two horns; a tail like a whip.
        float span = 0.43 + 0.035 * sin(t * 1.25), y = v / span;
        float front = 0.11 + 0.2 * pow(y, 1.5) , back = 0.5 - 0.15 * sqrt(clamp(y, 0.0, 1.0)) - 0.02 * y;
        float d = max(max(front - s, s - back) * 0.75, v - span);
        d = join(d, bar(vec2(s, v), vec2(0.13, 0.05), vec2(0.05, 0.058), 0.022, 0.012), 0.02);
        return join(d, bar(vec2(s, v), vec2(0.45, 0.0), vec2(0.95, 0.0), 0.022, -0.004), 0.05);
      }

      void main() {
        float s = q.x, v = abs(q.y), t = gait.x;
        float d = gait.z < 0.5 ? sturgeon(s, v, t) : gait.z < 1.5 ? catfish(s, v, t) : greatRay(s, v, t);
        // Deeper means softer.
        float a = 1.0 - smoothstep(-0.036, 0.026, d);
        colour = vec4(u.shade.rgb, a * u.look.z * mix(1.0, 0.8, smoothstep(0.3, 1.0, s)));
      }`);
    this.shaders = [this.shader];
  }

  draw(g, blend) {
    if (!g.active) return;
    const { gl } = this;
    const at = this.shader.use();
    gl.uniform4f(at.place, g.wasX + (g.x - g.wasX) * blend, g.wasZ + (g.z - g.wasZ) * blend, g.wasHeading + (g.heading - g.wasHeading) * blend, g.length);
    gl.uniform4f(at.gait, g.clock + (blend - 1) / 30, g.turn * 1.2, g.sort, g.beat);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 82);
  }
}
