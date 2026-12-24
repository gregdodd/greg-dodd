// The block: all the drawing, in plain WebGL2.

import { COVER, Ripples as Waves, Shader, Target, layout, linear, smooth } from '../common.js';
import { FLOAT, FORE, LURE, PARTS, ROD, TIP } from '../fishing.js';
import { BOW, CORNER, HALF, PAINTS, PART, STERN, build, half, rim, tree } from '../shapes.js';
import { BASE, D, IOR, KINDS, W, bed } from './fish.js';

const { PI, cos, hypot, max, min, sin } = Math;
const [RIM, WOOD, BENCH, , , , , BOOTS, , , SKIN, CORK, STEEL, RED] = PAINTS.keys();
const { BOAT, FOREARM_R, FOREARM_L, HANDLE, BOB, BAIT } = PART;

const f = (n) => n.toFixed(4);
export const SUN = [-0.5, 1.5, 0.42].map((v, _, all) => v / Math.hypot(...all));

// --- What every shader shares ---

export const FRAME = `
layout(std140) uniform Frame {
	mat4 camera;
	mat4 bySun;    // the same block, as the sun sees it
	vec4 eye;      // where you are; time
	vec4 haze;     // the colour of a lot of water, near the surface
	vec4 gloom;    // and near the bottom
	vec4 dim;      // how much of red, green and blue a unit of water takes away
	vec4 page;     // the page behind; how many pixels high the picture is
} u;
const vec3 SUN = vec3(${SUN.map(f).join()});
const vec3 HALF = vec3(${f(W)}, ${f(-BASE)}, ${f(D)});
const float IOR = ${f(IOR)};
vec2 onWater(vec2 p) { return p / HALF.xz * 0.5 + 0.5; } // where to look in the pictures of the surface
`;

/**
 * Light bends where it leaves the water, so nothing in there is seen where it really is. For
 * each corner of everything under water, find the one point on the surface, or on a cut side,
 * where its light bends just enough to reach your eye (Snell's law). Draw the corner there.
 */
const OPTICS = `
uniform int through; // 0: straight. 1: the surface. 2, 3: the cut sides at +x and +z. 4: what the sun sees
uniform sampler2D waves; // height, slope along x, slope along z
out float wet; // how much water the light has come through
vec4 place(vec3 p) {
	wet = 0.0;
	if (through == 0) return u.camera * vec4(p, 1);
	if (through == 4) return u.bySun * vec4(p, 1);
	vec3 out_ = through == 1 ? vec3(0, 1, 0) : through == 2 ? vec3(1, 0, 0) : vec3(0, 0, 1);
	float level = through == 1 ? 0.0 : through == 2 ? HALF.x : HALF.z;
	float a = max(dot(u.eye.xyz, out_) - level, 0.01);  // from the eye to the surface, straight
	float b = max(level - dot(p, out_), 0.0);           // and from there to the point
	vec3 foot = u.eye.xyz - out_ * a;
	vec3 along = p + out_ * b - foot;
	float d = length(along);
	// Guess how far sideways the light goes under water, work out from that the angle it comes
	// out at, and from that a better guess. A few rounds are enough (see tools/check.mjs).
	float x = d * a / (a + b / IOR);
	for (int i = 0; i < 5; i++) {
		float s = x / sqrt(x * x + a * a);
		x = max(d - b * s / sqrt(IOR * IOR - s * s), 0.0);
	}
	vec3 at = foot + along * (x / max(d, 1e-5));
	wet = distance(at, p);
	float far = distance(at, u.eye.xyz) + wet * IOR;
	// Ripples tilt the surface, and push what is below a little to one side.
	if (through == 1) {
		vec2 tilt = textureLod(waves, onWater(at.xz), 0.0).yz;
		at.xz += tilt * min(1.0, 0.2 / (length(tilt) + 1e-4)) * b * 0.22; // but never so far that it tears
	}
	vec4 q = u.camera * vec4(at, 1);
	q.z = q.w * clamp((far - length(u.eye.xyz) + 12.0) / 26.0 * 2.0 - 1.0, -1.0, 1.0);
	return q;
}
`;

const LOOK = `
in float wet;
uniform sampler2D dapple;
uniform sampler2DShadow shade;
const float PI = 3.14159265;
/** Water hides things little by little, red first, and it is darker further down. */
vec3 murk(vec3 c, float y, float clear) {
	if (wet <= 0.0) return c;
	return mix(mix(u.haze.rgb, u.gloom.rgb, smoothstep(0.2, HALF.y, -y)), c, exp(-wet * u.dim.rgb * clear));
}
vec3 murk(vec3 c, float y) { return murk(c, y, 1.0); }
/** The sun at a place: shadows, softer with \`blur\`, and under water the light the waves have gathered. */
float sunAt(vec3 p, float blur) {
	vec4 q = u.bySun * vec4(p, 1);
	vec3 s = q.xyz * 0.5 + 0.5;
	// Look at a ring of places round it, turned differently for each pixel, so that it blurs.
	float turn = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) * 6.283, sum = 0.0;
	float n = blur > 0.005 ? 16.0 : 6.0;
	for (float i = 0.5; i < n; i++) {
		float a = i * 2.39996 + turn;
		sum += texture(shade, vec3(s.xy + vec2(cos(a), sin(a)) * sqrt(i / n) * blur, s.z - 0.0016));
	}
	return sum / n;
}
float dapples(vec3 p) {
	if (p.y > -0.02) return 1.0;
	vec3 down = refract(-SUN, vec3(0, 1, 0), 1.0 / IOR);
	float gathered = texture(dapple, onWater(p.xz + down.xz / down.y * -p.y)).r;
	gathered = min(gathered, 1.0) + 0.5 * (1.0 - exp(-max(gathered - 1.0, 0.0) * 1.4)); // so a splash does not write all over the bed
	return mix(1.0, gathered, smoothstep(0.5, 3.0, -p.y) * 0.4) * exp(p.y * 0.09);
}
vec4 screen(vec3 c) { return vec4(mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1); }
`;

const ROWS = { camera: 4, bySun: 4, eye: 1, haze: 1, gloom: 1, dim: 1, page: 1 };

export class Frame {
	constructor(gl) {
		this.gl = gl;
		let from = 0;
		this.numbers = new Float32Array(Object.values(ROWS).reduce((a, b) => a + b) * 4);
		for (const name in ROWS) this[name] = this.numbers.subarray(from, (from += ROWS[name] * 4));
		gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer());
		gl.bufferData(gl.UNIFORM_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);
	}

	colour(css) {
		for (const name of ['haze', 'gloom', 'page']) this[name].set(linear(css(name)));
		this.dim.set(css('dim').split(' ').map(Number));
	}

	send() { this.gl.bufferSubData(this.gl.UNIFORM_BUFFER, 0, this.numbers); }
}

// --- The ripples ---

export class Ripples extends Waves {
	constructor(gl) {
		super(gl, 'vec4(answer.z, away * answer.x, 0)'); // how high it is, and how it slopes
		// A breath of wind: a few long waves, going roughly the same way, each at its own speed.
		this.swell = new Shader(gl, COVER, `${FRAME}
			in vec2 uv; out vec4 wave;
			void main() {
				vec2 p = (uv * 2.0 - 1.0) * HALF.xz;
				wave = vec4(0);
				for (float i = 0.0; i < 8.0; i++) {
					float k = 1.3 * pow(1.27, i), a = 0.7 + sin(i * 2.4 + 0.5) * 1.5;
					vec2 way = vec2(cos(a), sin(a)) * k;
					float at = dot(way, p) - sqrt(9.8 * k) * 0.42 * u.eye.w + i * 1.9;
					float high = 0.0105 * pow(k, -0.72);
					wave.xyz += high * vec3(sin(at), cos(at) * way);
				}
			}`);
		this.shaders.push(this.swell);
	}

	show() {
		this.water ??= new Target(this.gl, 400, 328, this.gl.RGBA16F, this.gl.MIRRORED_REPEAT);
		this.water.show(0);
	}

	rest() {
		this.water?.remove();
		this.water = null;
	}

	draw(time) {
		this.water.open();
		this.swell.use();
		this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
		this.add(this.gather(time), W, D);
	}
}

// --- The water: the surface, the two cut sides, the light on the bottom, the shadow on the page ---

const N = 72; // squares across a side
const MESH = [150, 124]; // and across the sheet of light
const SHADOW = 14; // half the size of the picture of the shadow, in units

export class Water {
	constructor(gl) {
		this.gl = gl;
		// A side of the block, as a sheet that follows the waves. No numbers are stored for it.
		const sheet = `${FRAME}${OPTICS}
			uniform int side; // 1: the surface. 2, 3: the cut sides at +x and +z
			out vec3 spot;
			void main() {
				int cell = gl_VertexID / 6, k = gl_VertexID % 6;
				vec2 corner = vec2(k == 1 || k == 3 || k == 4, k == 2 || k == 4 || k == 5);
				vec2 g = side == 1 ? (vec2(cell % ${N}, cell / ${N}) + corner) / ${N}.0 : vec2((float(cell) + corner.x) / ${N}.0, corner.y);
				vec2 p = side == 1 ? g * 2.0 - 1.0 : side == 2 ? vec2(1, g.x * 2.0 - 1.0) : vec2(g.x * 2.0 - 1.0, 1);
				p *= HALF.xz;
				float high = textureLod(waves, onWater(p), 0.0).x;
				spot = vec3(p.x, side == 1 ? high : mix(-HALF.y, high, g.y), p.y);
				gl_Position = u.camera * vec4(spot, 1);
				wet = 0.0;
			}`;
		// What is behind everything in there: light from the page, coming in through the far sides.
		this.behind = new Shader(gl, sheet, `${FRAME}${LOOK}
			in vec3 spot; out vec4 colour;
			uniform int side;
			void main() {
				vec3 n = side == 1 ? vec3(0, 1, 0) : side == 2 ? vec3(1, 0, 0) : vec3(0, 0, 1);
				vec3 ray = refract(normalize(spot - u.eye.xyz), n, 1.0 / IOR);
				vec3 to = (sign(ray) * HALF - spot) / ray;
				if (ray.y > 0.0) to.y = -spot.y / ray.y;
				float far = min(to.x, min(to.y, to.z)), y = spot.y + ray.y * far;
				vec3 body = mix(u.haze.rgb, u.gloom.rgb, smoothstep(0.2, HALF.y, -(spot.y + y) * 0.5));
				colour = screen(mix(body, u.page.rgb * 0.94, exp(-far * u.dim.rgb * 1.25)));
			}`);
		// And what lies on top: a little of the sky, the slopes of the ripples, and the edges.
		this.skin = new Shader(gl, sheet, `${FRAME}${LOOK}
			in vec3 spot; out vec4 colour;
			uniform int side;
			uniform sampler2D waves;
			void main() {
				vec3 view = normalize(u.eye.xyz - spot);
				vec4 wave = texture(waves, onWater(spot.xz));
				vec3 n = side == 1 ? normalize(vec3(-wave.y, 1, -wave.z)) : side == 2 ? vec3(1, 0, 0) : vec3(0, 0, 1);
				float graze = pow(1.0 - max(dot(n, view), 0.0), 5.0), sky = 0.02 + 0.98 * graze;
				float white = 0.0, dark = 0.0;
				if (side == 1) {
					white = sky * 0.62;
					float lit = dot(vec2(-wave.y, -wave.z), normalize(SUN.xz));
					white += max(lit, 0.0) * 0.95;
					dark += max(-lit, 0.0) * 0.8;
					dark += (1.0 - sunAt(spot, 0.004)) * 0.2;
					vec2 in_ = HALF.xz - abs(spot.xz);
					float edge = min(in_.x, in_.y), w = fwidth(edge);
					white += 0.5 * (1.0 - smoothstep(0.018, 0.018 + w * 1.2, edge));
				} else {
					white = sky * 0.5 + 0.02;
					dark = side == 2 ? 0.075 : 0.0; // the side away from the sun
					float down = wave.x - spot.y, w = fwidth(down);
					white += 0.6 * (1.0 - smoothstep(0.02, 0.02 + w * 1.2, down));
					dark += 0.16 * smoothstep(0.02, 0.05, down) * (1.0 - smoothstep(0.05, 0.16, down));
					float corner = side == 2 ? HALF.z - spot.z : HALF.x - spot.x;
					white += 0.42 * (1.0 - smoothstep(0.012, 0.012 + fwidth(corner) * 1.2, corner));
				}
				white = clamp(white, 0.0, 0.85);
				dark = clamp(dark, 0.0, 0.6);
				colour = vec4(vec3(0.97, 0.985, 0.98) * white + vec3(0.13, 0.22, 0.25) * dark * (1.0 - white), 1.0 - (1.0 - white) * (1.0 - dark));
			}`);

		// A sheet of light goes down through the waves, and each small square of it is bent to
		// somewhere else. Where a square gets smaller its light gets brighter, by as much.
		this.gather = new Shader(gl, `${FRAME}
			uniform sampler2D waves; out vec2 from, to;
			void main() {
				int cell = gl_VertexID / 6, k = gl_VertexID % 6;
				vec2 corner = vec2(k == 1 || k == 3 || k == 4, k == 2 || k == 4 || k == 5);
				vec2 g = (vec2(cell % ${MESH[0]}, cell / ${MESH[0]}) + corner) / vec2(${MESH[0]}, ${MESH[1]}) * 2.3 - 1.15;
				from = g * HALF.xz;
				vec2 lean = textureLod(waves, onWater(from), 0.0).yz;
				lean *= 0.8 * min(1.0, 0.07 / (length(lean) + 1e-4)); // the steep middle of a splash only scatters
				vec3 still = refract(-SUN, vec3(0, 1, 0), 1.0 / IOR), bent = refract(-SUN, normalize(vec3(-lean.x, 1, -lean.y)), 1.0 / IOR);
				to = from + (bent.xz / -bent.y - still.xz / -still.y) * 3.1;
				gl_Position = vec4(to / HALF.xz, 0, 1);
			}`, `
			in vec2 from, to; out vec4 light;
			void main() {
				float before = abs(determinant(mat2(dFdx(from), dFdy(from)))), after = abs(determinant(mat2(dFdx(to), dFdy(to))));
				light = vec4(min(before / max(after, 1e-7), 2.4), 0, 0, 1);
			}`);

		// The shadow on the page never changes, so work it out once: for each point, ask 256 rays
		// toward a wide soft sun, and 256 all over the sky, whether the block is in the way.
		this.block = new Shader(gl, COVER, `${FRAME}
			in vec2 uv; out vec4 blocked;
			float hit(vec3 from, vec3 way) {
				vec3 low = vec3(-HALF.x, 0.0, -HALF.z), high = vec3(HALF.x, HALF.y, HALF.z);
				vec3 a = (low - from) / way, b = (high - from) / way, near = min(a, b), far = max(a, b);
				float enter = max(near.x, max(near.y, near.z)), leave = min(far.x, min(far.y, far.z));
				return leave > max(enter, 0.0) ? min(1.0, (leave - max(enter, 0.0)) / 1.5) : 0.0;
			}
			void main() {
				vec3 p = vec3((uv.x * 2.0 - 1.0) * ${SHADOW}.0, 0.001, (uv.y * 2.0 - 1.0) * ${SHADOW}.0);
				vec3 a = normalize(cross(SUN, vec3(0, 0, 1))), b = cross(SUN, a);
				vec2 sum = vec2(0);
				for (float i = 0.5; i < 256.0; i++) {
					float turn = i * 2.39996323, r = sqrt(i / 256.0);
					vec2 disc = vec2(cos(turn), sin(turn)) * r;
					sum += vec2(hit(p, normalize(SUN + (a * disc.x + b * disc.y) * 0.3)), hit(p, normalize(vec3(disc.x, sqrt(1.0 - r * r) + 1e-3, disc.y))));
				}
				blocked = vec4(sum / 256.0, 0, 1);
			}`);
		this.floor = new Shader(gl, `${FRAME}
			out vec2 uv;
			void main() {
				uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
				vec2 p = (uv * 2.0 - 1.0) * ${SHADOW}.0;
				gl_Position = u.camera * vec4(p.x, ${BASE.toFixed(3)}, p.y, 1);
			}`, `${FRAME}
			in vec2 uv; out vec4 colour; uniform sampler2D ground;
			uniform vec3 tint;
			void main() {
				vec2 b = texture(ground, uv).rg, rim = min(uv, 1.0 - uv);
				// Some light gets through the water, and leaves the shadow a little blue green.
				float dark = (b.x * 0.27 + b.y * 0.42) * smoothstep(0.0, 0.16, min(rim.x, rim.y));
				dark += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // no bands
				colour = vec4(tint * dark, dark);
			}`);
		this.shaders = [this.behind, this.skin, this.gather, this.block, this.floor];
		this.empty = gl.createVertexArray();
	}

	prepare() {
		const { gl } = this;
		const ground = new Target(gl, 256, 256, gl.RGBA8);
		ground.open();
		gl.bindVertexArray(this.empty);
		this.block.use();
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		ground.show(4);
	}

	show() {
		this.light ??= new Target(this.gl, 640, 526, this.gl.RGBA16F, this.gl.MIRRORED_REPEAT);
		this.light.show(1);
	}

	rest() {
		this.light?.remove();
		this.light = null;
	}

	colour(css) { this.tint = linear(css('ground')).map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }

	drawLight() {
		const { gl } = this;
		this.light.open();
		gl.clearColor(0, 0, 0, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.clearColor(0, 0, 0, 0);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		this.gather.use();
		gl.bindVertexArray(this.empty);
		gl.drawArrays(gl.TRIANGLES, 0, MESH[0] * MESH[1] * 6);
		gl.disable(gl.BLEND);
	}

	drawFloor() {
		const { gl } = this;
		gl.uniform3fv(this.floor.use().tint, this.tint);
		gl.bindVertexArray(this.empty);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}

	/** One side of the block. first: what is behind it all; otherwise what lies on top. */
	draw(side, first) {
		const { gl } = this;
		const at = this[first ? 'behind' : 'skin'].use();
		gl.uniform1i(at.side, side);
		gl.bindVertexArray(this.empty);
		gl.drawArrays(gl.TRIANGLES, 0, (side === 1 ? N * N : N) * 6);
	}
}

// --- The lake bed: one solid piece, carved in a few broad steps and sawn through at the front ---

const SQUARES = 72; // each way
const SIZE = 6; // place, and the way it faces

function carve() {
	const inside = [];
	const outside = [];
	const put = (list, corners, order) => { for (const c of order) list.push(...corners[c]); };
	const across = (i) => (i / SQUARES) * 2 - 1;
	const point = (i, j) => {
		const [x, z, e] = [across(i) * W, across(j) * D, 0.03];
		const n = [bed(x - e, z) - bed(x + e, z), 2 * e, bed(x, z - e) - bed(x, z + e)];
		const l = Math.hypot(...n);
		return [x, bed(x, z), z, ...n.map((v) => v / l)];
	};
	const points = Array.from({ length: (SQUARES + 1) ** 2 }, (_, k) => point(k % (SQUARES + 1), Math.floor(k / (SQUARES + 1))));
	for (let j = 0; j < SQUARES; j++)
		for (let i = 0; i < SQUARES; i++) {
			const k = j * (SQUARES + 1) + i;
			put(inside, [points[k], points[k + 1], points[k + SQUARES + 1], points[k + SQUARES + 2]], [0, 1, 2, 1, 3, 2]);
		}
	// The two sawn sides, from the underside up to the bed.
	for (let i = 0; i < SQUARES; i++)
		for (const [n, at] of [[[0, 0, 1], (t) => [across(t) * W, D]], [[1, 0, 0], (t) => [W, across(t) * D]]]) {
			const [a, b] = [at(i), at(i + 1)];
			put(outside, [[a[0], BASE, a[1], ...n], [b[0], BASE, b[1], ...n], [b[0], bed(...b), b[1], ...n], [a[0], bed(...a), a[1], ...n]], [0, 1, 2, 0, 2, 3]);
		}
	return { numbers: new Float32Array([...inside, ...outside]), inside: inside.length / SIZE, outside: outside.length / SIZE };
}

export class Bed {
	constructor(gl) {
		this.gl = gl;
		this.plaster = new Shader(gl, `${FRAME}${OPTICS}
			layout(location = 0) in vec3 at; layout(location = 1) in vec3 normal;
			out vec3 spot, lean;
			void main() { spot = at; lean = normal; gl_Position = place(at); }`, `${FRAME}${LOOK}
			in vec3 spot, lean; out vec4 colour;
			uniform vec3 paint; uniform int through;
			void main() {
				vec3 n = normalize(lean);
				float light;
				if (through == 0) light = 0.64 + max(dot(n, SUN), 0.0) * 0.72; // a sawn side
				else light = 0.58 + 0.1 * n.y + max(dot(n, SUN), 0.0) * mix(0.6, 1.0, sunAt(spot, 0.02)) * dapples(spot) * 0.42;
				colour = screen(murk(paint * light, spot.y));
			}`);
		this.shaders = [this.plaster];
		Object.assign(this, carve());
		this.array = gl.createVertexArray();
		gl.bindVertexArray(this.array);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, this.numbers, gl.STATIC_DRAW);
		layout(gl, SIZE, [[0, 3, 0], [1, 3, 3]]);
		this.numbers = null;
	}

	colour(css) { this.paint = linear(css('plaster')); }

	draw(through) {
		const { gl } = this;
		const at = this.plaster.use();
		gl.uniform1i(at.through, through);
		gl.uniform3fv(at.paint, this.paint);
		gl.bindVertexArray(this.array);
		if (through) gl.drawArrays(gl.TRIANGLES, 0, this.inside);
		else gl.drawArrays(gl.TRIANGLES, this.inside, this.outside);
	}
}

// --- The fish ---

const RINGS = 13;
const AROUND = 9;
const POINT = 8; // place, the way it faces, how far along, whether it is a fin
const EACH = 10; // place, size, heading, pitch, beat, stroke, bend, tone

/** One fish of length 1, nose at +x. */
function shape({ back, belly, wide, fins, tail }) {
	const numbers = [];
	const put = (p, n, fin) => numbers.push(...p, ...n, 0.5 - p[0], fin);
	const [top, low, out] = [back, belly, wide].map((line) => smooth(line, RINGS));
	const ring = (r, a) => {
		const [c, s] = [Math.cos(a), Math.sin(a)];
		const high = s > 0 ? top[r][1] : low[r][1];
		const p = [0.5 - top[r][0], s * high, c * out[r][1]];
		const n = [0, s / Math.max(high, 0.004), c / Math.max(out[r][1], 0.004)];
		const l = Math.hypot(...n);
		return [p, n.map((v) => v / l)];
	};
	for (let r = 0; r < RINGS; r++)
		for (let k = 0; k < AROUND; k++) {
			const [a, b] = [k, k + 1].map((v) => (v / AROUND) * Math.PI * 2 + Math.PI / 2);
			const [p, q, s, t] = [ring(r, a), ring(r, b), ring(r + 1, a), ring(r + 1, b)];
			for (const [at, n] of [p, q, s, q, t, s]) put(at, n, 0);
		}
	const flat = (...points) => { for (const [x, y] of points) put([0.5 - x, y, 0], [0, 0, 1], 1); };
	for (const [a, b, c, d, e, f] of fins) flat([a, b], [c, d], [e, f]);
	const root = back.at(-1);
	for (const side of [1, -1]) {
		flat([root[0] - 0.02, 0], [root[0] - 0.02, side * root[1]], [1 - tail[1], 0]);
		flat([root[0] - 0.02, side * root[1]], [0.965, side * tail[0] * 0.82], [1 - tail[1], 0]);
		flat([0.965, side * tail[0] * 0.82], [1, side * tail[0]], [1 - tail[1], 0]);
	}
	return numbers;
}

export class Fish {
	constructor(gl, shoal) {
		this.gl = gl;
		this.shoal = shoal;
		this.shader = new Shader(gl, `${FRAME}${OPTICS}
			layout(location = 0) in vec3 at; layout(location = 1) in vec3 normal; layout(location = 2) in vec2 more; // along, fin
			layout(location = 3) in vec4 where_; layout(location = 4) in vec4 how; layout(location = 5) in vec2 own;
			out vec3 spot, lean, skin; out vec2 about;
			void main() {
				float s = more.x, wave = how.z - s * 4.6, stroke = how.w;
				// The body swings more toward the tail, and curves into a turn.
				float swing = (0.012 + 0.085 * s * s) * stroke, turn = own.x * 0.16 * (s - 0.35) * (s - 0.35);
				vec3 p = at;
				p.z += sin(wave) * swing + turn;
				float tilt = (cos(wave) * -4.6 * swing + sin(wave) * 0.17 * s * stroke + own.x * 0.32 * (s - 0.35));
				vec3 n = normalize(vec3(normal.x + tilt * normal.z, normal.y, normal.z));
				float ch = cos(how.x), sh = sin(how.x), cp = cos(how.y), sp = sin(how.y);
				mat3 pose = mat3(vec3(ch * cp, sp, sh * cp), vec3(-ch * sp, cp, -sh * sp), vec3(-sh, 0, ch));
				skin = at; about = vec2(more.y, own.y);
				lean = pose * n;
				spot = where_.xyz + pose * p * where_.w;
				gl_Position = place(spot);
			}`, `${FRAME}${LOOK}
			in vec3 spot, lean, skin; in vec2 about; out vec4 colour;
			uniform vec3 back, side, belly, fin; uniform float bars; uniform int through;
			void main() {
				if (through == 4) return;
				vec3 n = normalize(lean);
				float up = skin.y * 9.0, x = 0.5 - skin.x;
				// Dark above and pale below, like nearly every fish.
				vec3 c = mix(mix(belly, side, smoothstep(-0.85, -0.05, up)), back, smoothstep(0.05, 0.75, up));
				if (bars > 0.5) { // a perch: dark bars
					float bar = smoothstep(0.1, 0.55, sin(x * 43.0 + 0.6 + skin.y * 3.0)) * smoothstep(-0.75, 0.1, up) * smoothstep(0.17, 0.26, x) * (1.0 - smoothstep(0.78, 0.86, x));
					c = mix(c, back * 0.55, bar * 0.8);
				}
				float seen = length(vec2(x - 0.1, skin.y - 0.014)) - 0.021;
				c = mix(c, vec3(0.012), (1.0 - smoothstep(0.0, 0.006, seen)) * step(about.x, 0.5));
				if (about.x > 0.5) { c = fin; n.y = abs(n.y) + 0.4; n = normalize(n); }
				float light = max(dot(n, SUN) * 0.75 + 0.25, 0.0) * mix(0.55, 1.0, sunAt(spot + n * 0.03, 0.003)) * dapples(spot) * 0.72 + 0.4 + 0.16 * n.y;
				colour = screen(murk(c * about.y * light, spot.y));
			}`);
		this.shaders = [this.shader];
		this.numbers = new Float32Array(shoal.count * EACH);
		this.buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);
		this.kinds = KINDS.map((kind, k) => {
			const array = gl.createVertexArray();
			const corners = new Float32Array(shape(kind));
			gl.bindVertexArray(array);
			gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
			gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
			layout(gl, POINT, [[0, 3, 0], [1, 3, 3], [2, 2, 6]]);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
			const from = shoal.first[k] * EACH;
			layout(gl, EACH, [[3, 4, from], [4, 4, from + 4], [5, 2, from + 8]], 1);
			return { array, corners: corners.length / POINT };
		});
		gl.bindVertexArray(null);
	}

	colour(css) {
		this.paints = KINDS.map(({ name }) => ['back', 'side', 'belly', 'fin'].map((part) => linear(css(`${name}-${part}`))));
	}

	/** Where they all are, a part of the way between two steps. */
	set(blend) {
		const { gl, shoal: s, numbers } = this;
		const mix = (a, b) => a + (b - a) * blend;
		for (let i = 0, o = 0; i < s.count; i++, o += EACH) {
			numbers[o] = mix(s.wasX[i], s.x[i]);
			numbers[o + 1] = mix(s.wasY[i], s.y[i]);
			numbers[o + 2] = mix(s.wasZ[i], s.z[i]);
			numbers[o + 3] = s.size[i];
			numbers[o + 4] = mix(s.wasHeading[i], s.heading[i]);
			numbers[o + 5] = mix(s.wasPitch[i], s.pitch[i]);
			numbers[o + 6] = mix(s.wasPhase[i], s.phase[i]);
			numbers[o + 7] = s.stroke[i];
			numbers[o + 8] = s.bend[i];
			numbers[o + 9] = s.tone[i];
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, numbers);
	}

	draw(through) {
		const { gl, shoal } = this;
		const at = this.shader.use();
		gl.uniform1i(at.through, through);
		this.kinds.forEach(({ array, corners }, k) => {
			const [back, side, belly, fin] = this.paints[k];
			gl.uniform3fv(at.back, back);
			gl.uniform3fv(at.side, side);
			gl.uniform3fv(at.belly, belly);
			gl.uniform3fv(at.fin, fin);
			gl.uniform1f(at.bars, KINDS[k].name === 'perch' ? 1 : 0);
			gl.bindVertexArray(array);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, corners, KINDS[k].many);
		});
	}
}

// --- What cannot be seen of the boat and the angler from above ---

/** A point on the outside of the hull. t: 0 at the rim, 1 at the keel. */
function shell(x, side, t, proud) {
	const keel = -0.19 + 0.2 * max(0, x / BOW) ** 3 + 0.05 * max(0, x / STERN) ** 2;
	return [x, rim(x) - 0.01 - (rim(x) - 0.01 - keel) * t, side * max(0.004, (half(x) + 0.012) * (1 - t ** 2.6) ** 0.8 + proud * (1 - t ** 4))];
}


function outside(m) {
	const xs = HALF.map((p) => p[0]);
	for (const side of [1, -1]) {
		// The same planks, overlapping downward, from the rail to the keel.
		for (let k = 0; k < 6; k++) {
			const [t0, t1] = [k / 6, (k + 1) / 6];
			const tone = tree(k + side * 23) * 0.94;
			const lines = [[t0, 0.02], [(t0 + t1) / 2, 0.012], [t1, 0.004]].map(([t, out]) => xs.map((x) => shell(x, side, t, out)));
			m.sheet(lines, WOOD, BOAT, { round: false, tone, around: [0, 0.3, 0] });
			if (k) m.sheet([xs.map((x) => shell(x, side, t0, 0.02)), xs.map((x) => shell(x, side, t0, 0))], WOOD, BOAT, { round: false, tone: tone * 0.5, around: [0, 0.6, 0] });
		}
	}
	// The keel, and the stern below the rail.
	m.limb([STERN + 0.02, -0.15, 0], [1.2, -0.13, 0], 0.03, RIM, BOAT, 0.9);
	m.limb([1.2, -0.13, 0], [BOW - 0.01, rim(BOW) - 0.05, 0], 0.03, RIM, BOAT, 0.95);
	const back = [0, 0.2, 0.4, 0.6, 0.8, 0.95].map((t) => shell(STERN - 0.03, 1, t, 0));
	m.sheet(back.map(([x, y, z]) => [-1, -0.5, 0, 0.5, 1].map((k) => [x, y, z * k])), WOOD, BOAT, { round: false, tone: 0.95, around: [0, 0.2, 0] });

	// Two knees hold the transom to the sides.
	const w = half(STERN);
	for (const side of [1, -1]) m.board([[STERN + 0.02, side * (w - 0.02)], [STERN + 0.24, side * (half(STERN + 0.24) - 0.025)], [STERN + 0.12, side * (w - 0.06)], [STERN + 0.02, side * (w - 0.2)]], rim(STERN) - 0.004, 0.03, BENCH, BOAT, 0.95);
	for (const side of [1, -1]) {
		const a = side * 0.115;
		const put = (x) => [0.04 + x * cos(a), 0.335 + x * 0.012, side * 0.435 - x * sin(a)];
		m.limb(put(-0.2), put(-0.02), 0.026, BOOTS, BOAT, 1.4); // the leather on the oars
	}
	for (const [fore, side] of [[FOREARM_R, 1], [FOREARM_L, -1]]) {
		for (let f = 0; f < 4; f++) m.limb([0.03 - f * 0.019, FORE + 0.018, 0.034], [0.028 - f * 0.018, FORE + 0.04, -0.012], 0.0125, SKIN, fore, 0.92 + (f % 2) * 0.1);
		m.limb([0.024, FORE - 0.015, -0.03 * side], [0.052, FORE + 0.022, -0.012 * side], 0.0135, SKIN, fore, 1.05);
	}
	// The handle of the reel.
	m.limb([-0.062, 0.27, -0.05], [-0.062, 0.27, -0.08], 0.008, STEEL, HANDLE, 0.8);
	m.limb([-0.062, 0.235, -0.08], [-0.062, 0.305, -0.08], 0.009, STEEL, HANDLE);
	m.ball(0.017, [-0.062, 0.312, -0.094], CORK, HANDLE);

	// The hook under the lure.
	m.sheet([[[0, -0.15, 0], [0, -0.15, 0.002]], [[0.045, -0.21, 0], [-0.045, -0.21, 0.002]]], RED, BAIT, { round: false });
	// The float and the lure are larger than life, so that they can be seen from here.
	for (let i = 0; i < m.numbers.length; i += CORNER) {
		const size = m.numbers[i + 7] === BOB ? 1.55 : m.numbers[i + 7] === BAIT ? 2.3 : 1;
		for (let c = 0; c < 3; c++) m.numbers[i + c] *= size;
	}
}

// --- The boat, the angler and the tackle ---

const FINE = 3; // straight pieces drawn between two points of the rod or the line
const PIECE = 8; // numbers for each piece: both ends, and how thick the rod is there

export class Boat {
	constructor(gl) {
		this.gl = gl;
		this.solid = new Shader(gl, `${FRAME}${OPTICS}
			layout(location = 0) in vec3 at; layout(location = 1) in vec3 normal; layout(location = 2) in vec3 kind; // paint, part, tone
			uniform mat4 parts[${PARTS}];
			uniform vec4 paints[${PAINTS.length}];
			out vec3 lean, paint, spot, own; out float grainy, clear;
			void main() {
				mat4 part = parts[int(kind.y)];
				spot = (part * vec4(at, 1)).xyz;
				vec4 c = paints[int(kind.x)];
				lean = mat3(part) * normal;
				paint = c.rgb * kind.z;
				grainy = c.a;
				own = at;
				clear = kind.y > 11.5 ? 0.45 : 1.0; // the float and the lure show through the water more than they would
				gl_Position = place(spot);
			}`, `${FRAME}${LOOK}
			in vec3 lean, paint, spot, own; in float grainy, clear; out vec4 colour;
			uniform int through;
			uniform vec3 below; // light that comes back up off the water
			float hash(float n) { return fract(sin(n) * 43758.5453); }
			float lines(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
			void main() {
				if (through == 4) return;
				if (through > 0 && spot.y > 0.03) discard;
				vec3 n = normalize(lean);
				float sun = sunAt(spot + n * 0.012, 0.0016);
				vec3 light = mix(below * 0.75, vec3(1), n.y * 0.5 + 0.5) * 0.62 + vec3(1.0, 0.97, 0.91) * max(dot(n, SUN) * 0.9 + 0.1, 0.0) * sun * dapples(spot) * 0.66;
				vec3 c = paint;
				// The grain of the wood runs along the boat. It is faint, and goes before it could flicker.
				float across = (own.z + own.y * 0.6) * 26.0 + sin(own.x * 1.7) * 0.8;
				float grain = (lines(across) * 0.65 + lines(across * 2.7 + 9.0) * 0.35 - 0.5) * grainy;
				c *= 1.0 + grain * 0.3 * (1.0 - smoothstep(0.3, 0.9, fwidth(across)));
				colour = screen(murk(c * light, spot.y, clear));
			}`);
		// The rod and the line: short straight pieces that always face the eye. They never get
		// thinner than one pixel; they get fainter instead.
		this.strand = new Shader(gl, `${FRAME}${OPTICS}
			layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; // where each end is, and how thick
			uniform vec2 pixels; uniform float least;
			out vec3 along; out float faint;
			void main() {
				bool far = gl_VertexID > 1; float side = float(gl_VertexID & 1) * 2.0 - 1.0;
				vec4 p = place(a.xyz), q = place(b.xyz);
				vec2 way = normalize((q.xy / q.w - p.xy / p.w) * pixels + 1e-6);
				vec4 at = far ? q : p;
				float wide = (far ? b.w : a.w) * u.camera[1][1] / at.w * pixels.y * 0.5 * 2.0;
				faint = clamp(wide / least, 0.35, 1.0);
				wide = max(wide, least);
				at.xy += (vec2(-way.y, way.x) * side * wide + way * (far ? 0.4 : -0.4)) / pixels * at.w;
				along = vec3(far ? b.y : a.y, side, 0);
				gl_Position = at;
			}`, `${FRAME}${LOOK}
			in vec3 along; in float faint; out vec4 colour;
			uniform vec3 paint; uniform float round_; uniform int through;
			void main() {
				if (through > 0 && along.x > 0.02) discard;
				vec3 c = paint * (1.0 + round_ * (0.45 - along.y * along.y * 0.6 - along.y * 0.3));
				colour = vec4(screen(murk(c, along.x, 0.4)).rgb, faint);
				colour.rgb *= colour.a;
			}`);
		this.shaders = [this.solid, this.strand];

		const { numbers, count } = build(outside);
		this.corners = count;
		this.array = gl.createVertexArray();
		gl.bindVertexArray(this.array);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);
		layout(gl, CORNER, [[0, 3, 0], [1, 3, 3], [2, 3, 6]]);

		this.pieces = new Float32Array((TIP + ROD + 12) * FINE * PIECE);
		this.buffer = gl.createBuffer();
		this.strands = gl.createVertexArray();
		gl.bindVertexArray(this.strands);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, this.pieces.byteLength, gl.DYNAMIC_DRAW);
		gl.bindVertexArray(null);
	}

	colour(css) {
		const grain = { rim: 0.8, wood: 1, bench: 1, floor: 1, oar: 0.6 };
		this.paints = new Float32Array(PAINTS.flatMap((name) => [...linear(css(name)), grain[name] ?? 0]));
		this.below = linear(css('haze'));
		this.rodPaint = linear(css('rod'));
		this.linePaint = linear(css('line'));
	}

	/** Before drawing: where everything is at this moment. */
	set(rig, tackle, blend) {
		const { gl } = this;
		this.rig = rig;
		this.length = 0;
		this.rodAt = this.wind(tackle, blend, TIP + ROD - 1, TIP, 0.03, 0.014);
		this.lineAt = this.wind(tackle, blend, TIP, FLOAT, 0.008, 0.008);
		this.leaderAt = this.sink(tackle, blend);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pieces, 0, this.length * PIECE);
	}

	solids(through) {
		const { gl } = this;
		const at = this.solid.use();
		gl.uniform1i(at.through, through);
		gl.uniformMatrix4fv(at.parts, false, this.rig.parts);
		gl.uniform4fv(at.paints, this.paints);
		gl.uniform3fv(at.below, this.below);
		gl.bindVertexArray(this.array);
		gl.drawArrays(gl.TRIANGLES, 0, this.corners);
	}

	strips(through, width, height, sharp) {
		const { gl } = this;
		const at = this.strand.use();
		gl.uniform1i(at.through, through);
		gl.uniform2f(at.pixels, width / 2, height / 2);
		gl.uniform1f(at.least, 0.55 * sharp);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		if (!through) this.strip(at, this.rodPaint, this.rodAt, 1);
		if (!through) this.strip(at, this.linePaint, this.lineAt, 0);
		this.strip(at, this.linePaint, this.leaderAt, 0);
		gl.disable(gl.BLEND);
	}

	strip(at, paint, [from, count], round) {
		const { gl } = this;
		gl.uniform3fv(at.paint, paint);
		gl.uniform1f(at.round_, round);
		gl.bindVertexArray(this.strands);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		layout(gl, PIECE, [[0, 4, from * PIECE], [1, 4, from * PIECE + 4]], 1);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	}

	/** The line below the float. It trails behind the lure when that is pulled along. */
	sink({ p, was, v }, blend) {
		const at = (k) => was[k] + (p[k] - was[k]) * blend;
		const [a, b] = [FLOAT, LURE].map((i) => [at(i * 3), at(i * 3 + 1), at(i * 3 + 2)]);
		const long = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
		const lag = [v[0], v[2]].map((s) => Math.max(-0.3, Math.min(0.3, -s * 0.12 * long)));
		const spot = (t) => { const bow = 4 * t * (1 - t); return [a[0] + (b[0] - a[0]) * t + lag[0] * bow, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + lag[1] * bow]; };
		const from = this.length;
		for (let n = 0; n < 16; n++) this.pieces.set([...spot(n / 16), 0.009, ...spot((n + 1) / 16), 0.009], this.length++ * PIECE);
		return [from, 16];
	}

	/**
	 * A curve through the points of the tackle from one to another, smoothed (Catmull-Rom) so
	 * that the links cannot be told apart. The line goes TIP, count - 1, ... FLOAT; the rod the
	 * other way. Returns which pieces those are.
	 */
	wind(tackle, blend, from, to, thick, thin) {
		const { p, was, count } = tackle;
		const { pieces } = this;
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
		const end = (n, o) => {
			for (let c = 0; c < 3; c++) pieces[o + c] = mark(n, c);
			// Slack line lies on the water. Only at the float can it be pulled under.
			if (line) pieces[o + 1] = Math.max(pieces[o + 1] + 0.012, n > total - FINE ? -9 : 0.025);
			pieces[o + 3] = thick + (thin - thick) * (n / total);
		};
		for (let n = 0; n < total; n++) {
			const o = this.length++ * PIECE;
			end(n, o);
			end(n + 1, o + 4);
		}
		return [start, total];
	}
}
