// Drawing the lake itself: the water with the fish in it, then the ice, then the snow on top.

import { COVER, Target } from '../common.js';
import { drawIce } from './ice.js';
import { BLOCK } from './snow.js';
import { Paint, VIEW, seeded, texture } from './view.js';

const [SNOW, ICE, BELOW, SHADE, LIGHT, GRAIN] = [0, 1, 2, 3, 4, 5];
export const SLOTS = { snow: SNOW, ice: ICE, below: BELOW, shade: SHADE, light: LIGHT, grain: GRAIN };
export const HOLES = 6;

export class Surface {
	constructor(gl) {
		this.gl = gl;
		this.deep = new Paint(gl, COVER, `${VIEW}
			uniform sampler2D light, grain; uniform vec2 lightSize; uniform float time;
			out vec4 colour;
			void main() {
				vec2 p = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
				vec2 q = under(p, 230.0);
				// Light comes in where the snow is gone, and leans away from the sun on its way down.
				float lit = 0.0;
				for (int i = 0; i < 4; i++) lit += texture(light, (under(p, 40.0 + float(i) * 55.0) + SUN * float(i) * 16.0) / lightSize).r * 0.25;
				float bed = texture(grain, q / 900.0).r * 0.6 + texture(grain, q / 310.0 + 0.3).g * 0.4;
				vec3 c = mix(vec3(0.175, 0.235, 0.268), vec3(0.368, 0.474, 0.512), lit);
				c *= 0.84 + bed * 0.32;
				// Slow bands of light through the water.
				float band = texture(grain, vec2(dot(q, vec2(0.66, -0.75)) / 420.0 + time * 0.004, dot(q, vec2(0.75, 0.66)) / 3000.0)).g;
				c += vec3(0.10, 0.115, 0.10) * smoothstep(0.5, 0.9, band) * lit;
				colour = vec4(c, 1.0);
			}`);
		this.top = new Paint(gl, COVER, `${VIEW}
			uniform sampler2D snow, ice, below, shade, light, grain;
			uniform vec2 snowSize, lightSize; uniform vec2 snowStep; uniform float time;
			uniform vec2 middle; uniform float winter; // how far the lake has frozen, and where that ends
			uniform vec4 holes[${HOLES}]; // x, y, radius, how much of it is open water
			uniform vec4 stir[${HOLES}];  // when it was last touched, and how hard
			out vec4 colour;

			float deep(vec2 p) { return texture(snow, p / snowSize).r; }
			vec3 grit(vec2 p) { return texture(grain, p).rgb; }

			/** Clear ice with everything that is frozen into it. */
			vec3 frozen(vec2 p, float speck) {
				// The ice is not quite flat underneath, so what is below it bends.
				vec2 wave = vec2(grit(p / 1500.0).r, grit(p / 1500.0 + 0.4).r) * 12.0 - 6.0 + vec2(grit(p / 620.0 + 0.2).r, grit(p / 620.0 + 0.7).r) * 3.0 - 1.5;
				vec3 c = texture(below, vec2(p.x + wave.x, size.y - p.y - wave.y) / size).rgb;
				float lit = texture(light, p / lightSize).r;
				float milk = texture(ice, under(p, 26.0) / size).b;
				float fine = grit(p / 70.0).r * 0.5 + grit(p / 23.0).g * 0.5;
				c = mix(c, vec3(0.62, 0.72, 0.74), clamp(milk * (0.35 + fine * 0.8), 0.0, 0.55));

				// Cracks: the same line at many depths makes a sheet that hangs down into the ice.
				const int CUTS = 9;
				float wall = 0.0;
				for (int i = CUTS - 1; i >= 0; i--) {
					float d = (float(i) + speck) / float(CUTS);
					float r = texture(ice, under(p, 2.0 + d * 54.0) / size).r;
					wall = max(wall * 0.99, r * (1.0 - d * 0.82) * (0.62 + 0.55 * grit(under(p, d * 54.0) / 37.0 + d).b));
				}
				c = mix(c, vec3(0.80, 0.88, 0.89), wall * 0.50);

				// Bubbles, stacked: gas that rose, stopped, and was frozen in, night after night.
				for (int i = 4; i >= 0; i--) {
					float d = 6.0 + float(i) * 11.0;
					float cone = texture(ice, under(p, d) / size).g;
					float from = 0.10 + fract(float(i) * 0.618) * 0.34;
					float disc = smoothstep(from, from + 0.16, cone);
					float rim = disc * (1.0 - smoothstep(from + 0.10, from + 0.42, cone));
					vec3 white = mix(vec3(0.90, 0.94, 0.94), vec3(0.50, 0.64, 0.67), float(i) / 5.0);
					c = mix(c, white, disc * (0.15 + rim * 0.46) * (1.0 - float(i) * 0.09));
				}
				// The crack where it reaches the top, sharp, with a bright edge toward the sun.
				float line = texture(ice, p / size).r;
				float beside = texture(ice, (p + SUN * 1.6) / size).r;
				c = mix(c, vec3(0.93, 0.96, 0.96), smoothstep(0.12, 0.7, line) * 0.72);
				c *= 1.0 - max(0.0, beside - line) * 0.22;
				// Scratches, and a pale sky in it.
				float scratch = grit(vec2(dot(p, vec2(0.86, 0.5)) / 900.0, dot(p, vec2(-0.5, 0.86)) / 34.0)).b;
				c += 0.04 * smoothstep(0.72, 0.95, scratch) * grit(p / 500.0).r * 1.6;
				vec2 u = p / size;
				c = mix(c, vec3(0.80, 0.86, 0.88), 0.10 + 0.13 * smoothstep(1.3, 0.1, u.x + u.y) + 0.05 * (grit(p / 400.0).g - 0.5));
				return c;
			}

			void main() {
				vec2 p = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
				vec4 g1 = texture(grain, p / 97.0), g2 = texture(grain, p / 256.0 * 1.31);
				float speck = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
				float gritty = g2.a * 0.65 + g1.a * 0.35;

				float h = deep(p);
				// Which way the snow slopes, over two distances so that both crumbs and drifts show.
				vec2 e = snowStep;
				vec2 lean1 = vec2(deep(p + vec2(e.x, 0)) - deep(p - vec2(e.x, 0)), deep(p + vec2(0, e.y)) - deep(p - vec2(0, e.y))) / (2.0 * e.x);
				vec2 e3 = e * 4.0;
				vec2 lean2 = vec2(deep(p + vec2(e3.x, 0)) - deep(p - vec2(e3.x, 0)), deep(p + vec2(0, e3.y)) - deep(p - vec2(0, e3.y))) / (2.0 * e3.x);
				vec2 slope = lean1 * 0.62 + lean2 * 0.7;

				// Walk toward the low sun and see whether any snow stands in the way.
				float sunny = 1.0, t = 2.0;
				vec2 sun = normalize(SUN);
				for (int i = 0; i < 9; i++) {
					float over = deep(p + sun * (t + speck * 1.5)) - (h + t * LOW * 0.72);
					sunny = min(sunny, 1.0 - smoothstep(-0.4, 1.6 + t * 0.06, over));
					t *= 1.42;
				}
				// The shadows of the person and the rod.
				vec2 s = vec2(p.x, size.y - p.y) / size;
				vec2 b = 2.6 / size;
				float cast_ = (texture(shade, s).r * 2.0 + texture(shade, s + b * vec2(1, 0.4)).r + texture(shade, s + b * vec2(-0.4, 1)).r + texture(shade, s - b * vec2(1, 0.4)).r + texture(shade, s - b * vec2(-0.4, 1)).r) / 6.0 * here;

				// --- Snow ---
				float flat_ = LOW / sqrt(1.0 + LOW * LOW);
				float faces = (LOW - dot(slope, sun)) / sqrt(1.0 + dot(slope, slope)) / sqrt(1.0 + LOW * LOW);
				float direct = clamp(faces / flat_, 0.0, 1.9) * sunny * (1.0 - cast_ * 0.86);
				float hollow = clamp((texture(snow, (p + e * vec2(9, 0)) / snowSize).r + texture(snow, (p - e * vec2(9, 0)) / snowSize).r + texture(snow, (p + e * vec2(0, 9)) / snowSize).r + texture(snow, (p - e * vec2(0, 9)) / snowSize).r) * 0.25 - h, 0.0, 9.0);
				vec3 sky = vec3(0.685, 0.745, 0.790) * (1.0 - hollow * 0.018);
				vec3 white = sky + vec3(0.222, 0.180, 0.142) * min(direct, 1.0) + vec3(0.085, 0.080, 0.068) * smoothstep(1.0, 1.7, direct);
				white += (gritty - 0.5) * 0.030 * (0.5 + direct * 0.5);
				// A few crystals catch the sun, and different ones as the eye moves.
				float gem = texture(grain, p / 256.0 * 0.77 + lean * 0.05).a * texture(grain, p / 256.0 * 0.91 + 0.37 - lean * 0.03).a;
				white += smoothstep(0.80, 0.93, gem) * 0.34 * sunny * (1.0 - cast_);

				// How much snow it takes to hide the ice: a dusting is only a scatter of grains.
				float cover = smoothstep(0.0, 0.8, h - gritty * 1.5 - g1.r * 0.35);
				vec3 c = white;
				if (cover < 0.995) {
					vec3 i = frozen(p, speck);
					float dim = 1.0 - (1.0 - sunny) * 0.24 - cast_ * 0.30;
					i *= dim;
					// Snow rests on the ice, so there is a thin dark line where it begins.
					i *= 1.0 - 0.16 * smoothstep(0.5, 7.0, max(deep(p + sun * 4.0), deep(p + sun * 8.0) * 0.8));
					c = mix(i, white, cover);
				}

				// --- Holes ---
				for (int k = 0; k < ${HOLES}; k++) {
					float r = holes[k].z;
					if (r < 0.5) continue;
					vec2 d = p - holes[k].xy;
					float far = length(d);
					if (far > r * 2.0) continue;
					float angle = atan(d.y, d.x);
					float edge = r * (1.0 + 0.022 * sin(angle * 5.0 + holes[k].x) + 0.016 * sin(angle * 11.0 + holes[k].y));
					float inside = smoothstep(0.9, -0.9, far - edge);
					float open = holes[k].w;
					if (inside > 0.0) {
						float age = time - stir[k].x;
						float ring = sin(far * 0.62 - age * 13.0) * exp(-age * 1.5) * stir[k].y;
						ring += 0.18 * sin(far * 0.34 + angle * 2.0 - time * 1.7);
						vec2 tilt = d / max(far, 1.0) * ring;
						// Look down through the hole. Where the eye meets the side of it, that is ice.
						vec2 down = ((p - size * 0.5) / EYE + lean) * 58.0;
						float qa = max(dot(down, down), 1e-4), qb = dot(d, down), qc = far * far - edge * edge;
						float wall = (-qb + sqrt(max(0.0, qb * qb - qa * qc))) / qa;
						vec3 w = texture(below, vec2(p.x + tilt.x * 5.0, size.y - p.y - tilt.y * 5.0) / size).rgb * 0.80;
						w = mix(mix(vec3(0.64, 0.77, 0.79), vec3(0.27, 0.42, 0.46), clamp(wall, 0.0, 1.0)), w, smoothstep(0.94, 1.06, wall));
						// The sides also darken the rim that is toward the sun.
						float lip = smoothstep(edge * 0.55, edge, far + dot(d, sun) * 0.35);
						w *= 1.0 - 0.42 * lip;
						w += vec3(0.75, 0.82, 0.84) * smoothstep(0.35, 1.0, dot(tilt, -sun)) * 0.42;
						w += vec3(0.8, 0.86, 0.88) * smoothstep(r * 0.42, 0.0, length(d - sun * r * -0.42)) * 0.10;
						// It skins over again in time.
						vec3 skin = mix(c, vec3(0.70, 0.79, 0.81), 0.32 + 0.3 * smoothstep(edge * 0.7, edge, far));
						w = mix(w, skin, open > 0.98 ? 0.0 : clamp(1.0 - open + (1.0 - open) * (far / edge), 0.0, 1.0) * 0.9);
						c = mix(c, w, inside);
					}
					// A wet, bright edge.
					float rim = smoothstep(1.7, 0.2, abs(far - edge - 0.7));
					c = mix(c, vec3(0.93, 0.96, 0.96) * (0.90 + 0.10 * dot(d / max(far, 1.0), -sun)), rim * 0.62 * (0.35 + 0.65 * open));
				}
				// --- Winter coming, or going ---
				// It closes in from the edges. First a dusting that thickens, then the ice shows through.
				float cold = 1.0;
				if (winter < 1.0) {
					vec2 away = (p - middle) / max(middle, size - middle);
					float when = 0.60 * (1.0 - min(length(away) * 0.8, 1.0)) + (grit(p / 900.0).r - 0.5) * 0.34 + (grit(p / 260.0).g - 0.5) * 0.16 + (gritty - 0.5) * 0.13;
					float since = winter * 1.55 - 0.34 - when;
					cold = smoothstep(0.0, 0.05, since);
					c = mix(white, c, smoothstep(0.07, 0.26, since));
				}
				colour = vec4(c, 1.0) * cold;
			}`);
		this.shaders = [this.deep, this.top];
		this.noise();
	}

	/** Smooth noise at three sizes, and a fourth channel that is different at every grain. */
	noise() {
		const { gl } = this;
		const N = 256, data = new Uint8Array(N * N * 4), roll = seeded(5);
		for (let k = 0; k < 3; k++) {
			const sum = new Float32Array(N * N);
			[[8 << k, 0.6], [16 << k, 0.28], [32 << k, 0.12]].forEach(([n, share]) => {
				const grid = Float32Array.from({ length: n * n }, roll);
				for (let y = 0; y < N; y++)
					for (let x = 0; x < N; x++) {
						const u = (x / N) * n, v = (y / N) * n, i = u | 0, j = v | 0;
						const a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), i1 = (i + 1) % n, j1 = (j + 1) % n;
						sum[y * N + x] += share * ((grid[j * n + i] * (1 - p) + grid[j * n + i1] * p) * (1 - q) + (grid[j1 * n + i] * (1 - p) + grid[j1 * n + i1] * p) * q);
					}
			});
			for (let o = 0; o < N * N; o++) data[o * 4 + k] = Math.max(0, Math.min(255, (sum[o] - 0.5) * 380 + 128));
		}
		for (let o = 0; o < N * N; o++) data[o * 4 + 3] = roll() * 255;
		texture(gl, GRAIN, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
		gl.generateMipmap(gl.TEXTURE_2D);
	}

	resize(width, height, ratio, snow, through) {
		const { gl } = this;
		Object.assign(this, { width, height, ratio });
		const fine = ratio > 1.3 ? 0.75 : 1;
		this.belowRatio = ratio * fine;
		this.rest();
		this.below = new Target(gl, Math.round(width * this.belowRatio), Math.round(height * this.belowRatio), gl.RGBA8);
		this.below.show(BELOW);
		this.shadeRatio = Math.min(1, ratio * 0.6);
		this.shade = new Target(gl, Math.round(width * this.shadeRatio), Math.round(height * this.shadeRatio), gl.R8);
		this.shade.show(SHADE);
		this.iceTexture = texture(gl, ICE, undefined, gl.LINEAR_MIPMAP_LINEAR);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, drawIce(width, height, through));
		gl.generateMipmap(gl.TEXTURE_2D);
		this.snowTexture = texture(gl, SNOW);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, snow.cols, snow.rows);
		this.lightTexture = texture(gl, LIGHT);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, snow.across, snow.down);
		this.bytes = new Uint8Array(snow.across * snow.down);
		snow.changed.length = 0;
		snow.mark(0, 0, snow.cols, snow.rows);
		this.sizes = {
			snowSize: [snow.cols * snow.cell, snow.rows * snow.cell], snowStep: [snow.cell, snow.cell],
			lightSize: [snow.across * snow.cell * BLOCK, snow.down * snow.cell * BLOCK],
		};
	}

	/** Give back all the large pictures. */
	rest() {
		this.below?.remove();
		this.shade?.remove();
		for (const name of ['iceTexture', 'snowTexture', 'lightTexture']) this.gl.deleteTexture(this[name]);
		this.below = this.shade = this.iceTexture = this.snowTexture = this.lightTexture = null;
	}

	/** Send only the snow that has changed. */
	load(snow) {
		const { gl } = this;
		if (!snow.changed.length) return;
		gl.activeTexture(gl.TEXTURE0 + SNOW);
		gl.bindTexture(gl.TEXTURE_2D, this.snowTexture);
		gl.pixelStorei(gl.UNPACK_ROW_LENGTH, snow.cols);
		// Boxes that overlap are sent as one.
		const boxes = [];
		for (const b of snow.changed) {
			const with_ = boxes.find((a) => b[0] <= a[2] && b[2] >= a[0] && b[1] <= a[3] && b[3] >= a[1] && (b[2] - b[0]) * 3 > a[2] - a[0] && (a[2] - a[0]) * 3 > b[2] - b[0]);
			if (with_) with_.splice(0, 4, Math.min(with_[0], b[0]), Math.min(with_[1], b[1]), Math.max(with_[2], b[2]), Math.max(with_[3], b[3]));
			else boxes.push([...b]);
		}
		for (const box of boxes) {
			const [i0, j0, i1, j1] = box;
			gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, i0);
			gl.pixelStorei(gl.UNPACK_SKIP_ROWS, j0);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, i0, j0, i1 - i0, j1 - j0, gl.RED, gl.FLOAT, snow.deep);
			snow.survey(box);
		}
		for (const name of ['UNPACK_ROW_LENGTH', 'UNPACK_SKIP_PIXELS', 'UNPACK_SKIP_ROWS']) gl.pixelStorei(gl[name], 0);
		snow.changed.length = 0;
		// The light under the ice is soft, so blur it.
		const { across, down, clear } = snow, { bytes } = this;
		for (let b = 0; b < down; b++)
			for (let a = 0; a < across; a++) {
				const l = Math.max(0, a - 1), r = Math.min(across - 1, a + 1), t = Math.max(0, b - 1) * across, u = Math.min(down - 1, b + 1) * across, o = b * across;
				bytes[o + a] = (clear[o + a] * 0.34 + (clear[o + l] + clear[o + r] + clear[t + a] + clear[u + a]) * 0.165) * 255;
			}
		gl.activeTexture(gl.TEXTURE0 + LIGHT);
		gl.bindTexture(gl.TEXTURE_2D, this.lightTexture);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, across, down, gl.RED, gl.UNSIGNED_BYTE, bytes);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
	}
}

// --- Lines and specks: the rod, the line, and loose snow in the air ---

export class Strokes {
	constructor(gl) {
		this.gl = gl;
		const vertex = (shadow) => `${VIEW}
			layout(location = 0) in vec3 at; layout(location = 1) in vec4 paint; out vec4 tint;
			void main() { tint = paint; vec2 p = at.xy; float up = at.z;
				${shadow ? 'gl_Position = place(p - normalize(SUN) * up / LOW, 0.0);' : 'gl_Position = place(seen(p, -up), -max(up, 0.0) * 0.005);'} }`;
		const fragment = `${VIEW}in vec4 tint; out vec4 colour; void main() { colour = vec4(tint.rgb, tint.a * here); }`;
		this.look = new Paint(gl, vertex(false), fragment);
		this.shade = new Paint(gl, vertex(true), fragment);
		this.dots = new Paint(gl, `${VIEW}
			layout(location = 0) in vec3 at; layout(location = 1) in vec4 paint; out float strong;
			void main() { strong = paint.a; gl_Position = place(seen(at.xy, -at.z), -0.45); gl_PointSize = paint.x * ratio * (1.0 + at.z / 400.0); }`,
			`${VIEW} in float strong; out vec4 colour; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; colour = vec4(0.96, 0.975, 0.985, strong * here * smoothstep(1.0, 0.25, d)); }`);
		this.shaders = [this.look, this.shade, this.dots];
		this.numbers = new Float32Array(7 * 6000);
		this.n = 0;
		this.buffer = gl.createBuffer();
		this.array = gl.createVertexArray();
		gl.bindVertexArray(this.array);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
		gl.bindVertexArray(null);
	}

	begin() { this.n = 0; }

	corner(x, y, z, c) {
		const o = this.n * 7;
		if (o + 7 > this.numbers.length) return;
		this.numbers.set([x, y, z], o);
		this.numbers.set(c, o + 3);
		this.n++;
	}

	/** points: [x, y, height]. wide: at the start and at the end. */
	line(points, wide, paint) {
		const last = points.length - 1;
		const edge = points.map((p, i) => {
			const a = points[Math.max(0, i - 1)], b = points[Math.min(last, i + 1)];
			const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
			const w = (wide[0] + (wide[1] - wide[0]) * (i / last)) / 2;
			return [(-dy / l) * w, (dx / l) * w];
		});
		for (let i = 0; i < last; i++) {
			const [a, b, e, f] = [points[i], points[i + 1], edge[i], edge[i + 1]];
			this.corner(a[0] - e[0], a[1] - e[1], a[2], paint); this.corner(a[0] + e[0], a[1] + e[1], a[2], paint); this.corner(b[0] - f[0], b[1] - f[1], b[2], paint);
			this.corner(a[0] + e[0], a[1] + e[1], a[2], paint); this.corner(b[0] + f[0], b[1] + f[1], b[2], paint); this.corner(b[0] - f[0], b[1] - f[1], b[2], paint);
		}
	}

	draw(view, how, first = 0, count = this.n - first) {
		if (count <= 0) return;
		const { gl } = this;
		gl.bindVertexArray(this.array);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.numbers.subarray(0, this.n * 7));
		this[how].use(view);
		gl.drawArrays(how === 'dots' ? gl.POINTS : gl.TRIANGLES, first, count);
		gl.bindVertexArray(null);
	}
}
