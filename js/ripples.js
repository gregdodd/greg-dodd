// Ripples, worked out from how water really behaves.
//
// Long waves are driven by gravity and short ones by surface tension, so they travel at
// different speeds. For a wave that turns k radians in a metre:
//
//     w = sqrt(g k + (tension / density) k^3)     (how fast it bobs up and down)
//
// So a splash spreads into many thin rings and leaves calm water in the middle. The graphics
// card adds up all the lengths once and keeps the answers in a table (see README).

import { COVER, Shader, Target, nextFrame } from './gl.js';

const REACH = 7; // how far from a splash the table goes, in world units
const LIFE = 2.8; // and for how long, in seconds
const WIDE = 768; // places in the table
const TALL = 512; // moments
const MOST = 192; // touches at once
const EACH = 4;

export class Ripples {
  constructor(gl) {
    this.gl = gl;
    this.sum = new Shader(gl, COVER, `
      in vec2 uv; out vec4 answer;
      const float WAVES = 160.0, SHORTEST = 78.0; // how many lengths to add up, and the largest k
      const float PI = 3.14159265;
      /** Bessel functions J0 and J1: what a wave spreading out in a circle looks like from its centre. */
      vec2 bessel(float x) {
        if (x < 3.0) {
          float y = x * x / 4.0;
          return vec2(1.0 - y * (1.0 - y / 4.0 * (1.0 - y / 9.0 * (1.0 - y / 16.0 * (1.0 - y / 25.0)))),
                      x / 2.0 * (1.0 - y / 2.0 * (1.0 - y / 6.0 * (1.0 - y / 12.0 * (1.0 - y / 20.0)))));
        }
        float a = x - PI / 4.0 - 0.125 / x, b = x - 3.0 * PI / 4.0 + 0.375 / x;
        return sqrt(2.0 / (PI * x)) * vec2(cos(a), sin(b + PI / 2.0));
      }
      void main() {
        float r = uv.x * ${REACH}.0, t = uv.y * ${LIFE};
        vec2 total = vec2(0);
        for (float i = 0.5; i < WAVES; i++) {
          float k = i / WAVES * SHORTEST;
          // One world unit is 10 cm of water, and time runs at 0.7 of its real speed.
          float w = 0.7 * sqrt(98.1 * k + 0.073 * k * k * k);
          // The float is round and small, so it makes few waves much shorter than itself. The
          // shortest also die first.
          float size = exp(-k * k * 0.0008) * exp(-k * k * 0.00042 * t) * k * cos(w * t);
          total += size * bessel(k * r) * vec2(k * k, -k);
        }
        total *= SHORTEST / WAVES * 0.00202 * (1.0 - smoothstep(0.45, 1.0, uv.y));
        answer = vec4(total.y, total.x / 40.0, 0, 1); // how it slopes, and how it gathers light
      }`);

    this.spread = new Shader(gl, `
      layout(location = 0) in vec4 touch; // x, z, age, strength
      uniform vec2 halfSize; out vec2 from; flat out vec2 now;
      void main() {
        vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
        from = corner * min(0.4 + touch.z * 2.4, ${REACH}.0); // no wave has got further than this
        now = touch.zw;
        vec2 p = touch.xy + from;
        gl_Position = vec4(p.x / halfSize.x, -p.y / halfSize.y, 0, 1);
      }`, `
      in vec2 from; flat in vec2 now; out vec4 wave;
      uniform sampler2D table;
      void main() {
        float r = length(from);
        vec2 answer = texture(table, vec2(r / ${REACH}.0, now.x / ${LIFE})).rg * now.y;
        wave = vec4(from / max(r, 1e-3) * answer.x, answer.y, 0);
      }`);
    this.shaders = [this.sum, this.spread];

    // x, z, when it happened, how hard, and how long it lasts
    this.touches = new Float64Array(MOST * 5);
    this.next = 0;
    this.numbers = new Float32Array(MOST * EACH);
    this.buffer = gl.createBuffer();
    this.array = gl.createVertexArray();
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, EACH, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
    this.calm = false;
  }

  /** Fill in the table, a strip at a time so as not to hold up the page. */
  async prepare() {
    const { gl } = this;
    this.table = new Target(gl, WIDE, TALL, gl.RG16F);
    for (let row = 0; row < TALL; row += 64) {
      this.table.open();
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, row, WIDE, 64);
      this.sum.use();
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      await nextFrame();
    }
    this.table.show(2);
  }

  /** width and height: how many pixels to draw the ripples with. */
  resize(halfW, halfH, width, height) {
    this.halfW = halfW;
    this.halfH = halfH;
    if (this.water?.width === width && this.water.height === height) return;
    this.water?.remove();
    this.water = new Target(this.gl, width, height, this.gl.RGBA16F);
    this.water.show(0);
  }

  clear() {
    this.touches.fill(0);
  }

  /** Something touches the water at a point, at some time. A whole float landing has strength 1. */
  touch(x, z, when, strength, life = LIFE) {
    const { touches, next } = this;
    touches[next * 5] = x;
    touches[next * 5 + 1] = z;
    touches[next * 5 + 2] = when;
    touches[next * 5 + 3] = strength;
    touches[next * 5 + 4] = life;
    this.next = (next + 1) % MOST;
  }

  draw(time) {
    const { gl, touches, numbers } = this;
    let count = 0;
    for (let i = 0; i < MOST * 5; i += 5) {
      const age = time - touches[i + 2];
      const left = 1 - age / touches[i + 4];
      if (age <= 0 || !(left > 0)) continue;
      numbers[count * EACH] = touches[i];
      numbers[count * EACH + 1] = touches[i + 1];
      numbers[count * EACH + 2] = age;
      numbers[count * EACH + 3] = touches[i + 3] * Math.min(1, left * 2.5);
      count++;
    }
    if (!count && this.calm) return;
    this.calm = !count;
    this.water.open();
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, numbers, 0, count * EACH);
    gl.uniform2f(this.spread.use().halfSize, this.halfW, this.halfH);
    gl.bindVertexArray(this.array);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
