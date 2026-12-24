// The lake from above: all the drawing, in plain WebGL2.

import { COVER, Shader, Target, Ripples as Waves, linear, rgb, smooth } from '../common.js';
import { FLOAT, LURE, PARTS, TIP } from '../fishing.js';
import { CORNER, PAINTS, build } from '../shapes.js';
import { KINDS } from './fish.js';

const { floor, max, min, sqrt } = Math;

// --- What every shader shares ---

const ROWS = ['view', 'boat', 'bob', 'look', 'stop1', 'stop2', 'stop3', 'stop4', 'stop5', 'light', 'shade', 'flash', 'catch', 'deep', 'blush'];

const FRAME = `
layout(std140) uniform Frame {
	vec4 view; // half the size of the water; time; size of a grain
	vec4 boat;     // x, z, angle
	vec4 bob; // the float: x, z, height
	vec4 look; // strength of shadows, grain, giant
	vec4 stops[5]; // the water, shallow to deep
	vec4 light, shade;
	vec4 flash, caught, deep, blush;
} u;

uniform sampler2D ripples;

vec2 toUV(vec2 p) { return vec2(p.x, -p.y) / u.view.xy * 0.5 + 0.5; }
vec4 onScreen(vec2 p) { return vec4(p.x / u.view.x, -p.y / u.view.y, 0, 1); }
vec4 fromAbove(vec3 p) {
	float w = 1.0 - p.y / 40.0;
	return vec4(p.x / u.view.x, -p.z / u.view.y, p.y * -0.18 * w, w);
}
`;

/** Water colours are mixed in OKLab, where halfway between two of them also looks halfway. */
function oklab(hex) {
	const [r, g, b] = linear(hex);
	const [l, m, s] = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]].map((k) => Math.cbrt(k[0] * r + k[1] * g + k[2] * b));
	return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export class Frame {
	constructor(gl) {
		this.gl = gl;
		this.numbers = new Float32Array(ROWS.length * 4);
		for (const [i, row] of ROWS.entries()) this[row] = this.numbers.subarray(i * 4, i * 4 + 4);
		gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer());
		gl.bufferData(gl.UNIFORM_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);
	}

	colour(css) {
		for (const n of [1, 2, 3, 4, 5]) this[`stop${n}`].set(oklab(css(`water-${n}`)));
		this.blush.set(oklab(css('blush')));
		this.deep.set(rgb(css('deep')));
		for (const name of ['light', 'shade', 'flash', 'catch']) this[name].set(rgb(css(name)));
		this.light[3] = css('glint');
		this.shade[3] = css('trough');
		this.look.set([css('shadow'), css('grain'), css('giant')]);
	}

	send() {
		this.gl.bufferSubData(this.gl.UNIFORM_BUFFER, 0, this.numbers);
	}
}

// --- The water ---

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

				float c = cos(u.boat.z), s = sin(u.boat.z), high = max(u.bob.z, 0.0);
				vec2 b = p - u.boat.xy - vec2(0.2, 0.3);
				b = vec2(c * b.x - s * b.y, s * b.x + c * b.y);
				float shade = 0.85 - 0.85 * smoothstep(-0.2, 0.28, (length(b / vec2(1.72, 0.66)) - 1.0) * 0.66);
				float bob = length(p - u.bob.xy - vec2(0.2, 0.3) * high);
				shade = max(shade, (1.0 - smoothstep(0.02, 0.2 + high * 0.1, bob)) * min(high * 2.0, 0.6));
				col = mix(col, u.shade.rgb, shade * u.look.x);

				// A crest gathers the light, with a little shade beside it.
				float lit = wave.z + dot(wave.xy, vec2(0.64, 0.77)) * 0.6;
				col = mix(col, u.light.rgb, 1.0 - exp(-max(lit, 0.0) * 0.8));
				col = mix(col, u.shade.rgb, (1.0 - exp(min(lit, 0.0) * 0.8)) * u.shade.a);

				vec2 g = floor(gl_FragCoord.xy / u.view.w);
				colour = vec4(col + (hash(g) + hash(g + 71.3) - 1.0) * u.look.y, 1);
			}`);
		this.shaders = [this.slow, this.quick];
	}

	resize(width, height) {
		const { gl } = this;
		const w = Math.round(width * 0.75);
		const h = Math.round(height * 0.75);
		if (this.bed?.width === w && this.bed.height === h) return;
		this.bed?.remove();
		this.bed = new Target(gl, w, h, gl.RGBA8);
		this.bed.show(1);
	}

	rest() {
		this.bed?.remove();
		this.bed = null;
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

// --- The ripples ---

export class Ripples extends Waves {
	constructor(gl) { super(gl, 'vec4(away * answer.x, answer.y, 0)'); }

	resize(halfW, halfH, width, height) {
		this.half = [halfW, -halfH];
		if (this.water?.width === width && this.water.height === height) return;
		this.water?.remove();
		this.water = new Target(this.gl, width, height, this.gl.RGBA16F);
		this.water.show(0);
		this.calm = false;
	}

	rest() {
		this.water?.remove();
		this.water = null;
	}

	draw(time) {
		const count = this.gather(time);
		if (!count && this.calm) return;
		this.calm = !count;
		this.water.open();
		this.gl.clear(this.gl.COLOR_BUFFER_BIT);
		this.add(count, ...this.half);
	}
}

// --- The fish ---

const EACH_FISH = 11;
const BYTES = EACH_FISH * 4;

// Each corner: how far along, how far out, which side, whether it is fin.
function outline(kind) {
	const line = kind.smooth ? smooth(kind.outline, kind.smooth) : kind.outline;
	const out = [];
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

export class FishPicture {
	constructor(gl, flock) {
		this.gl = gl;
		this.flock = flock;
		this.look = new Shader(gl, `${FRAME}
			layout(location = 0) in vec4 corner; // along, out, side, fin
			layout(location = 1) in vec4 place;  // x, z, heading, phase
			layout(location = 2) in vec4 body;   // size, depth, turn, glow
			layout(location = 3) in vec3 more; // tone, stroke, how far it has risen
			uniform vec4 gait; // sway, flap, is it a shadow, pattern
			out vec3 at;
			out float side, depth, glow, flash, tone, up;
			void main() {
				float s = corner.x, curl = body.z;
				float flap = gait.y * (0.5 + 0.5 * sin(place.w - s * 3.0)) * abs(corner.y) * 2.5;
				float z = corner.y * (1.0 - flap) + (sin(place.w - s * 4.4) * gait.x * (0.3 + more.y) - curl * 0.16) * s * s;
				up = smoothstep(0.0, 1.0, more.z);
				vec2 p = vec2(0.42 - s, z) * body.x * (0.7 + 0.3 * up);
				float c = cos(place.z), n = sin(place.z);
				p = vec2(c * p.x - n * p.y, n * p.x + c * p.y) + place.xy;
				if (gait.z > 0.0) p += vec2(0.13, 0.19) * (1.6 - body.y);
				p += texture(ripples, toUV(p)).xy * 0.05;
				side = corner.z * (n * 0.64 - c * 0.77) + flap * 0.9;
				flash = clamp(abs(curl) * 1.5 - 0.25, 0.0, 1.0);
				at = vec3(s, corner.yw);
				depth = body.y; glow = clamp(body.w, 0.0, 1.0); tone = more.x;
				gl_Position = onScreen(p);
			}`, `${FRAME}
			in vec3 at; in float side, depth, glow, flash, tone, up; out vec4 colour;
			uniform vec4 gait; uniform vec3 back, mark, fins;

			float spots(vec2 p, float size) {
				vec2 cell = floor(p), f = fract(p) - 0.5;
				vec2 off = fract(sin(vec2(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1)))) * 437.5) - 0.5;
				return 1.0 - smoothstep(size * 0.6, size, length(f - off * 0.5));
			}
			void main() {
				if (gait.z > 0.0) { colour = vec4(u.shade.rgb, u.look.x * 0.42 * max(0.0, 1.0 - depth * 0.85) * up); return; }
				float s = at.x, across = at.y, marks = 0.0;
				int pattern = int(gait.w);
				if (pattern == 1)
					marks = smoothstep(-0.1, 0.45, sin(s * 37.0 + tone * 2.0)) * smoothstep(0.12, 0.2, s) * (1.0 - smoothstep(0.72, 0.82, s));
				if (pattern == 2)
					marks = smoothstep(0.12, 0.22, sin(s * 17.0 + tone * 31.0) * 0.8 + sin(s * 6.0 + across * 24.0 + tone * 17.0) * 0.5) * (1.0 - smoothstep(0.72, 0.86, s));
				if (pattern == 3)
					marks = spots(vec2(s, across) * 15.0, 0.29) * smoothstep(0.06, 0.12, s) * (1.0 - smoothstep(0.4, 0.48, s)) * 0.5;
				if (pattern == 4)
					marks = spots(vec2(s * 22.0, across * 46.0), 0.32) * smoothstep(0.14, 0.2, s) * (1.0 - smoothstep(0.8, 0.88, s)) * 0.5;
				vec3 c = mix(mix(back, mark, marks), fins, at.z) * (0.93 + tone * 0.14);
				float sun = clamp(side, 0.0, 1.0);
				c = mix(c, u.flash.rgb, sun * (0.16 + flash * (pattern > 0 ? 0.3 : 0.75)) * (1.0 - smoothstep(0.6, 1.0, s) * 0.6));
				if (pattern == 0) c = mix(c, mix(u.caught.rgb, u.flash.rgb, sun * 0.5), glow);
				// Deeper means more water in front of it.
				c = mix(c, u.deep.rgb, clamp(depth * 0.4 + (1.0 - up) * 0.5, 0.0, 0.8) * (1.0 - glow));
				colour = vec4(c, mix(mix(0.95, 0.55, min(depth, 1.0)) * (1.0 - at.z * 0.3), 1.0, glow) * up);
			}`);

		this.shaders = [this.look];

		const corners = KINDS.map(outline);
		this.sizes = corners.map((c) => c.length / 4);
		this.starts = corners.map((_, k) => this.sizes.slice(0, k).reduce((a, b) => a + b, 0));
		const shapes = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, shapes);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners.flat()), gl.STATIC_DRAW);

		this.numbers = new Float32Array(flock.total * EACH_FISH);
		this.buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);

		this.kinds = KINDS.map((_, k) => {
			const array = gl.createVertexArray();
			gl.bindVertexArray(array);
			gl.bindBuffer(gl.ARRAY_BUFFER, shapes);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
			[[1, 4, 0], [2, 4, 16], [3, 3, 32]].forEach(([slot, size, from]) => {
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

	place(blend) {
		const f = this.flock;
		const n = this.numbers;
		for (let k = 0; k < KINDS.length; k++) {
			const { lift } = KINDS[k];
			for (let i = f.first[k], last = i + f.live[k]; i < last; i++) {
				const o = i * EACH_FISH;
				const glow = f.glow[i];
				n[o] = f.wasX[i] + (f.x[i] - f.wasX[i]) * blend;
				n[o + 1] = f.wasZ[i] + (f.z[i] - f.wasZ[i]) * blend;
				n[o + 2] = f.wasHeading[i] + (f.heading[i] - f.wasHeading[i]) * blend;
				n[o + 3] = f.wasPhase[i] + (f.phase[i] - f.wasPhase[i]) * blend;
				n[o + 4] = f.size[i] + glow * lift;
				n[o + 5] = f.depth[i];
				n[o + 6] = max(-5, min(5, f.turn[i]));
				n[o + 7] = glow;
				n[o + 8] = f.tone[i];
				n[o + 9] = f.stroke[i];
				n[o + 10] = f.up[i];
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

export class GiantShadow {
	constructor(gl) {
		this.gl = gl;
		this.shader = new Shader(gl, `${FRAME}
			uniform vec4 place;
			uniform vec4 gait;
			out vec2 q;
			void main() {
				float s = float(gl_VertexID / 2) / 40.0, side = float(gl_VertexID % 2) * 2.0 - 1.0;
				bool ray = gait.z > 0.5;
				q = vec2(s, side * (ray ? 0.5 : 0.25));
				float bend = ((ray ? 0.03 : 0.085) * sin(gait.x * gait.w - s * 3.6) - gait.y) * s * s;
				vec2 p = vec2(0.45 - s, q.y + bend) * place.w;
				float c = cos(place.z), n = sin(place.z);
				p = vec2(c * p.x - n * p.y, n * p.x + c * p.y) + place.xy;
				gl_Position = onScreen(p);
			}`, `${FRAME}
			in vec2 q; out vec4 colour;
			uniform vec4 gait;

			float bar(vec2 p, vec2 a, vec2 b, float ra, float rb) {
				vec2 ab = b - a;
				float k = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
				return length(p - a - ab * k) - mix(ra, rb, k);
			}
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
			float greatRay(float s, float v, float t) {
				float span = 0.43 + 0.035 * sin(t * 1.25), y = v / span;
				float front = 0.11 + 0.2 * pow(y, 1.5) , back = 0.5 - 0.15 * sqrt(clamp(y, 0.0, 1.0)) - 0.02 * y;
				float d = max(max(front - s, s - back) * 0.75, v - span);
				d = join(d, bar(vec2(s, v), vec2(0.13, 0.05), vec2(0.05, 0.058), 0.022, 0.012), 0.02);
				return join(d, bar(vec2(s, v), vec2(0.45, 0.0), vec2(0.95, 0.0), 0.022, -0.004), 0.05);
			}

			void main() {
				float s = q.x, v = abs(q.y), t = gait.x;
				float d = gait.z < 0.5 ? sturgeon(s, v, t) : greatRay(s, v, t);
				float a = 1.0 - smoothstep(-0.06, 0.04, d);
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

// --- The boat, the angler and the tackle ---

const SHADOW = 1024;
const ROD_POINTS = 8;
const FINE = 3;
const STRAND = 6; // place, half width, how far along, side

const CORNERS = `
layout(location = 0) in vec3 at; layout(location = 1) in vec3 normal; layout(location = 2) in vec3 kind;
uniform mat4 parts[${PARTS}];`;

// The sun looks at a small square around the boat.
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
				more = vec2(c.a, p.y);
				own = at;
				seen = bySun(p) * 0.5 + 0.5;
				gl_Position = fromAbove(p);
			}`, `${FRAME}${SUN}
			in vec3 lean, paint, seen, own; in vec2 more; out vec4 colour;
			uniform highp sampler2DShadow shadows;
			uniform vec3 below;
			float hash(float n) { return fract(sin(n) * 43758.5453); }
			float lines(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
			void main() {
				vec3 n = normalize(lean);
				float sun = 0.0;
				for (int i = 0; i < 9; i++) sun += texture(shadows, vec3(seen.xy + (vec2(i % 3, i / 3) - 1.0) * 1.7 / ${SHADOW}.0, seen.z - 0.004)) / 9.0;
				vec3 light = mix(below, vec3(1), n.y * 0.5 + 0.5) * 1.7 + vec3(1.0, 0.95, 0.86) * max(dot(n, SUN), 0.0) * sun * 2.1;
				vec3 c = paint;
				float across = (own.z + own.y * 0.6) * 26.0 + sin(own.x * 1.7) * 0.8;
				float grain = (lines(across) * 0.65 + lines(across * 2.7 + 9.0) * 0.35 - 0.5) * more.x;
				c *= 1.0 + grain * 0.3 * (1.0 - smoothstep(0.3, 0.9, fwidth(across)));
				c *= light / 3.14159265;
				c = mix(c, below * 0.8, clamp(-more.y * 1.5, 0.0, 0.5));
				colour = vec4(mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1);
			}`);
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

		this.ribbon = new Float32Array((TIP + ROD_POINTS + 4) * FINE * 2 * STRAND);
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
		this.below = new Float32Array(linear(css('below')));
		this.shade = new Float32Array([...rgb(css('shade')), 0.5]);
		this.rodPaint = new Float32Array([...rgb(css('rod')), 1]);
		this.linePaint = new Float32Array([...rgb(css('line')), 0.8]);
	}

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

	draw(rig, tackle, blend, thin) {
		const { gl } = this;
		this.length = 0;
		this.rodAt = this.wind(tackle, blend, TIP + ROD_POINTS - 1, TIP, thin * 0.6, max(0.02, thin * 0.9));
		this.leaderAt = this.wind(tackle, blend, FLOAT, LURE, thin * 0.5, thin * 0.5);
		this.lineAt = this.wind(tackle, blend, TIP, FLOAT, thin * 0.55, thin * 0.55);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ribbon, 0, this.length * STRAND);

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

	/** A smooth ribbon (Catmull-Rom) through the tackle. Returns where in the buffer it is. */
	wind(tackle, blend, from, to, thin, thick) {
		const { p, was, count } = tackle;
		const { ribbon } = this;
		const line = from === TIP;
		const steps = line ? count - to : from - to;
		const spot = (n) => {
			const i = max(0, min(steps, n));
			return (line ? (i ? count - i : TIP) : from - i) * 3;
		};
		const start = this.length;
		const total = steps * FINE;
		const mark = (n, c) => {
			const i = min(steps - 1, floor(n / FINE));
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
			let ax = mark(min(total, n + 1), 0) - mark(max(0, n - 1), 0);
			let az = mark(min(total, n + 1), 2) - mark(max(0, n - 1), 2);
			const l = sqrt(ax * ax + az * az) || 1;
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
