// The fish: how they swim, and what they do about a lure. Places are in pixels, as everywhere.
//
// Smelt keep together by three rules about their neighbours (Craig Reynolds' "boids"): keep a
// little apart, match their heading, stay with them. Char go about alone, from one place to
// another, and like the places where light comes through. There is no drawing in this half.

import { clamp, wrap } from '../common.js';
import { Paint, VIEW, seeded } from './view.js';

const { PI, atan2, cos, exp, max, min, sin, sqrt } = Math;
const SMELT = 0, CHAR = 1;
export const LURE_DEEP = 104;

export class Shoal {
	constructor(width, height, home, snow) {
		Object.assign(this, { width, height, snow });
		const roll = (this.roll = seeded(12));
		const area = (width * height) / 1.3e6;
		const chars = Math.round(clamp(11 * area, 7, 18));
		const smelt = Math.round(clamp(48 * area, 24, 80));
		this.fish = [];
		this.schools = [0, 1].map((k) => ({ x: home.x + (k ? -200 : 190), y: home.y + (k ? 260 : -150), tx: home.x, ty: home.y, wait: 6 + k * 5 }));
		for (let i = 0; i < chars; i++) {
			const f = { kind: CHAR, x: roll() * width, y: roll() * height, size: 74 + roll() * 34, depth: 80 + roll() * 90, heading: roll() * PI * 2, wait: 3 + roll() * 9, tone: roll(), bold: roll(), mood: 'roam', t: 0 };
			this.send(f);
			this.fish.push(f);
		}
		// Someone is just passing under the clear place when the page opens.
		Object.assign(this.fish[0], { x: home.x - 118, y: home.y + 24, heading: -0.25, tx: home.x + 210, ty: home.y - 50, size: 104, depth: 74, wait: 9 });
		Object.assign(this.fish[1], { x: home.x + 125, y: home.y + 66, heading: 2.9, tx: home.x - 220, ty: home.y + 40, size: 84, depth: 112, wait: 9 });
		for (let i = 0; i < smelt; i++) {
			const s = this.schools[i % 5 < 3 ? 0 : 1];
			this.fish.push({ kind: SMELT, school: s, x: s.x + (roll() - 0.5) * 230, y: s.y + (roll() - 0.5) * 130, size: 29 + roll() * 11, depth: 92 + roll() * 52, heading: 2.4 + roll(), tone: roll(), bold: roll(), mood: 'roam', t: 0 });
		}
		for (const f of this.fish) Object.assign(f, { pace: 30, phase: roll() * 6, curl: 0, stroke: 0.4, lit: 0.5, base: f.depth, fright: 0 });
		this.lure = null; // { x, y, deep }
		this.hooked = null;
		this.nudge = 0; // set when the lure is touched
		this.patience = 5;
	}

	/** Choose somewhere to go: usually somewhere bright. */
	send(f) {
		const { roll, width, height, snow } = this;
		let best = -1;
		for (let k = 0; k < 16; k++) {
			const x = 30 + roll() * (width - 60), y = 30 + roll() * (height - 60);
			const like = snow.light(x, y) * 1.5 + roll();
			if (like > best) { best = like; f.tx = x; f.ty = y; }
		}
		f.wait = 5 + roll() * 9;
	}

	/** Ice has just been cleared here, and the nearest two that are free come to see. */
	opened(x, y) {
		const off = (f) => Math.hypot(f.x - x, f.y - y);
		const near = this.fish.filter((f) => f.kind === CHAR && f.mood === 'roam' && !(f.called > 0) && off(f) < 760).sort((a, b) => off(a) - off(b));
		for (const f of near.slice(0, 2)) { f.tx = x + (x - f.x) * 0.3; f.ty = y + (y - f.y) * 0.3; f.wait = 7; f.called = 5; }
		for (const s of this.schools) if (Math.hypot(s.x - x, s.y - y) < 520) { s.tx = x; s.ty = y; s.wait = 7; }
	}

	startle(x, y, reach) {
		for (const f of this.fish) {
			const dx = f.x - x, dy = f.y - y, d = sqrt(dx * dx + dy * dy);
			if (d < reach && f.mood !== 'hooked') { f.fright = max(f.fright, 1 - d / reach); f.away = atan2(dy, dx); }
		}
	}

	step(dt) {
		const { fish, lure, roll, snow } = this;
		for (const s of this.schools) {
			if ((s.wait -= dt) < 0 || (s.x - s.tx) ** 2 + (s.y - s.ty) ** 2 < 900) this.send(s);
			const a = lure && lure.deep > 60 && Math.hypot(lure.x - s.x, lure.y - s.y) < 360 && s === this.schools[0];
			// One school hangs about near the lure, going round it.
			const t = (this.clock = (this.clock ?? 0) + dt) * 0.13;
			const tx = a ? lure.x + cos(t) * 118 : s.tx, ty = a ? lure.y + sin(t) * 92 : s.ty;
			const d = Math.hypot(tx - s.x, ty - s.y) || 1;
			s.x += ((tx - s.x) / d) * min(d, 34 * dt);
			s.y += ((ty - s.y) / d) * min(d, 34 * dt);
		}
		if (this.hooked) this.fight(this.hooked, dt);
		else this.patience -= lure && lure.deep > 80 ? dt : 0;

		let guests = 0;
		for (const f of fish) if (f.mood === 'look') guests++;
		for (const f of fish) {
			if (f === this.hooked) continue;
			f.t += dt;
			f.called = max(0, (f.called ?? 0) - dt);
			let want = f.heading, pace = f.kind === CHAR ? 34 + f.tone * 12 : 38, turn = 1.7;
			let deep = f.base;
			if (f.kind === SMELT) {
				let ax = 0, ay = 0, hx = 0, hy = 0, cx = 0, cy = 0, n = 0;
				for (const g of fish) {
					if (g === f || g.school !== f.school && g.kind === SMELT) continue;
					const dx = g.x - f.x, dy = g.y - f.y, d2 = dx * dx + dy * dy;
					const room = g.kind === CHAR ? 60 : 32;
					if (d2 < room * room) { const d = sqrt(d2) + 0.1; ax -= (dx / d) * (1 - d / room) * 2.4; ay -= (dy / d) * (1 - d / room) * 2.4; }
					if (g.kind === SMELT && d2 < 6400) { hx += cos(g.heading); hy += sin(g.heading); cx += dx; cy += dy; n++; }
				}
				const s = f.school, sx = s.x - f.x, sy = s.y - f.y, sd = sqrt(sx * sx + sy * sy) + 1;
				const pull = min(1.6, sd / 70);
				const vx = ax + (n ? (hx / n) * 0.8 + (cx / n) * 0.008 : 0) + (sx / sd) * pull;
				const vy = ay + (n ? (hy / n) * 0.8 + (cy / n) * 0.008 : 0) + (sy / sd) * pull;
				want = atan2(vy, vx);
				pace = 24 + min(46, sd * 0.32);
				turn = 2.9;
			} else if (f.mood === 'roam') {
				if ((f.wait -= dt) < 0 || (f.x - f.tx) ** 2 + (f.y - f.ty) ** 2 < 700) this.send(f);
				want = atan2(f.ty - f.y, f.tx - f.x) + sin(f.t * 0.7 + f.tone * 9) * 0.35;
				if (f.called > 0) pace = 60 + min(90, Math.hypot(f.tx - f.x, f.ty - f.y) * 0.35);
				if (lure && lure.deep > 60 && (guests < 2 || guests < 3 && f.bold > 0.5) && (f.shy ?? 0) <= 0 && Math.hypot(lure.x - f.x, lure.y - f.y) < 620) { f.mood = 'look'; f.t = 0; f.near = 58 + f.bold * 26; guests++; }
				f.shy = (f.shy ?? 0) - dt;
			} else if (f.mood === 'look') {
				if (!lure) { f.mood = 'roam'; this.send(f); continue; }
				const dx = lure.x - f.x, dy = lure.y - f.y, d = sqrt(dx * dx + dy * dy) - f.size * 0.42;
				deep = lure.deep + 5 + f.tone * 6;
				want = atan2(dy, dx);
				turn = 2.6;
				f.near -= dt * (4 + f.bold * 6);
				const gap = d - max(3, f.near);
				pace = clamp(gap * 0.7, -14, 72);
				// Keep off each other: come at it from different sides.
				for (const g of fish) if (g !== f && g.mood === 'look') {
					const ox = g.x - f.x, oy = g.y - f.y, o = sqrt(ox * ox + oy * oy);
					if (o < 74) { const side = -sin(want) * ox + cos(want) * oy > 0 ? -1 : 1; f.x += -sin(want) * side * (74 - o) * 0.35 * dt; f.y += cos(want) * side * (74 - o) * 0.35 * dt; }
				}
				if (d < 7) { // a nudge with the nose, then back off and think about it
					this.nudge = 1;
					this.nudgeFrom = want;
					if (this.patience < 0 && !this.hooked) { this.hook(f); continue; }
					f.near = 22 + roll() * 46;
					f.pace = -26;
					f.stroke = 1;
					if (f.t > 26) { f.mood = 'roam'; f.shy = 14; this.send(f); }
				}
			}
			if (f.fright > 0) {
				f.fright -= dt * 1.1;
				want = f.away;
				pace = 60 + f.fright * 230;
				turn = 7;
			}
			const off = wrap(want - f.heading);
			const rate = clamp(off * turn, -turn, turn);
			f.heading += rate * dt;
			f.curl += (rate - f.curl) * (1 - exp(-6 * dt));
			// Swim in short bursts, with a glide after each.
			const burst = f.kind === CHAR && f.fright <= 0 ? 0.72 + 0.5 * max(0, sin(f.t * 1.25 + f.tone * 20)) : 1;
			f.pace += (pace * burst - f.pace) * (1 - exp(-(f.fright > 0 ? 9 : 1.9) * dt));
			f.stroke += (clamp(Math.abs(f.pace) / 85, 0.12, 1.2) - f.stroke) * (1 - exp(-4 * dt));
			f.depth += (deep - f.depth) * (1 - exp(-0.9 * dt));
			this.swim(f, dt);
		}
	}

	swim(f, dt) {
		f.x += cos(f.heading) * f.pace * dt;
		f.y += sin(f.heading) * f.pace * dt;
		f.phase -= (2.2 + Math.abs(f.pace) * (f.kind === CHAR ? 0.105 : 0.19)) * dt;
		f.lit += (this.snow.light(f.x, f.y) - f.lit) * (1 - exp(-3 * dt));
	}

	hook(f) {
		this.hooked = f;
		f.mood = 'hooked';
		f.t = 0;
		f.swing = this.roll() < 0.5 ? -1 : 1;
		this.lasts = 3.2 + this.roll() * 1.4;
	}

	/** On the hook: it runs in arcs under the hole, then throws the hook and is gone. */
	fight(f, dt) {
		const { lure } = this;
		f.t += dt;
		if (!lure || f.t > this.lasts) { this.release(); return; }
		const home = lure.home;
		const dx = f.x - home.x, dy = f.y - home.y, d = sqrt(dx * dx + dy * dy) || 1;
		if (Math.sin(f.t * 2.3) * f.swing > 0.985) f.swing *= -1;
		const round = atan2(dy, dx) + f.swing * (PI / 2 + clamp((d - 74) * 0.03, -0.9, 1.1));
		const rate = clamp(wrap(round - f.heading) * 5, -5, 5);
		f.heading += rate * dt;
		f.curl += (rate - f.curl) * (1 - exp(-8 * dt));
		f.pace += (165 + sin(f.t * 7) * 45 - f.pace) * (1 - exp(-6 * dt));
		f.stroke = 1.25;
		f.depth += (82 - f.depth) * (1 - exp(-1.5 * dt));
		this.swim(f, dt);
	}

	release() {
		const f = this.hooked;
		if (!f) return;
		Object.assign(f, { mood: 'roam', fright: 1, away: f.heading, shy: 30 });
		this.send(f);
		this.hooked = null;
		this.patience = 11 + this.roll() * 10;
	}
}

// --- Drawing ---

const EACH = 10;
const JOINTS = 14;

export class FishArt {
	constructor(gl) {
		this.gl = gl;
		this.look = new Paint(gl, `${VIEW}
			layout(location = 0) in vec4 where; // x, y, heading, depth
			layout(location = 1) in vec4 body;  // length, phase, curl, kind
			layout(location = 2) in vec2 more;  // tone, stroke
			out vec2 at; out vec3 way; flat out float kind, tone, depth;
			out vec2 spot;
			void main() {
				float s = float(gl_VertexID / 2) / ${JOINTS}.0 * 1.04 - 0.02;
				float side = gl_VertexID % 2 == 0 ? -1.0 : 1.0;
				float out_ = side * 0.3;
				float sway = (0.02 + 0.115 * s * s) * more.y;
				float bend = sin(body.y + s * 4.6) * sway - body.z * 0.085 * s * s;
				vec2 p = vec2(0.44 - s, bend + out_) * body.x;
				float c = cos(where.z), n = sin(where.z);
				p = mat2(c, n, -n, c) * p + where.xy;
				at = vec2(s, out_); kind = body.w; tone = more.x; depth = where.w;
				way = vec3(-n, c, 0.0);
				spot = p;
				gl_Position = place(seen(p, where.w), 0.0);
			}`, `${VIEW}
			in vec2 at; in vec3 way; flat in float kind, tone, depth; in vec2 spot;
			uniform sampler2D light; uniform vec2 lightSize;
			out vec4 colour;
			float dot_(vec2 p, float r) {
				vec2 cell = floor(p), f = fract(p) - 0.5;
				vec2 off = fract(sin(vec2(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1))) + tone * 9.0) * 437.5) - 0.5;
				return 1.0 - smoothstep(r * 0.55, r, length(f - off * 0.5));
			}
			void main() {
				float s = at.x, y = at.y, a = abs(y);
				bool big = kind > 0.5;
				float soft = max(fwidth(y), 0.004) * (1.0 + depth * 0.006);
				float t = clamp(s / 0.88, 0.0, 1.0);
				float wide = (big ? 0.098 : 0.1) * 2.6 * pow(t, 0.56) * pow(1.0 - t, 0.86) + 0.011 * step(0.0, s);
				float body = smoothstep(soft, -soft, a - wide) * step(0.0, s);
				// The tail, seen nearly edge on, and forked.
				float fan = mix(0.012, big ? 0.066 : 0.07, smoothstep(0.82, 1.0, s));
				float tail = smoothstep(soft, -soft, a - fan) * smoothstep(0.8, 0.83, s) * smoothstep(0.012, -0.012, s - (0.945 + 0.055 * a / 0.066));
				// Fins: a pair behind the gills and a smaller pair further back.
				vec2 q = vec2(s - 0.255, a - 0.062);
				vec2 r = mat2(0.76, -0.65, 0.65, 0.76) * q;
				float front = smoothstep(1.1, 0.9, length(vec2((r.x - 0.078) / 0.085, r.y / 0.027)));
				q = vec2(s - 0.555, a - 0.048);
				vec2 h = mat2(0.8, -0.6, 0.6, 0.8) * q;
				float back = smoothstep(1.15, 0.85, length(vec2((h.x - 0.045) / 0.05, h.y / 0.019)));
				float fins = max(front, back) * (big ? 1.0 : 0.0);
				float all = max(max(body, tail), fins);
				if (all < 0.01) discard;

				float round_ = clamp(y / max(wide, 0.01), -1.0, 1.0);
				float gill = big ? smoothstep(0.012, 0.0, abs(s - 0.175 + round_ * round_ * 0.03)) * 0.45 : 0.0;
				float sun = clamp(-(round_ * dot(way.xy, SUN)) * -0.9 + 0.12, 0.0, 1.0) * body;
				vec3 c;
				if (big) {
					vec3 spine = mix(vec3(0.10, 0.16, 0.16), vec3(0.17, 0.21, 0.17), tone);
					vec3 flank = mix(vec3(0.80, 0.47, 0.30), vec3(0.88, 0.40, 0.22), tone);
					c = mix(spine, flank, smoothstep(0.55, 1.0, abs(round_)) * smoothstep(0.1, 0.3, s) * 0.75);
					float marks = max(dot_(vec2(s, y) * 27.0, 0.24), dot_(vec2(s, y) * 45.0 + 7.0, 0.20) * 0.6);
					c = mix(c, vec3(0.90, 0.80, 0.66), marks * smoothstep(0.16, 0.24, s) * smoothstep(0.82, 0.66, s) * 0.62);
					c = mix(c, spine * 0.62, smoothstep(0.012, 0.004, a) * smoothstep(0.4, 0.44, s) * smoothstep(0.6, 0.52, s) * 0.9);
					c *= 1.0 - gill;
					c = mix(c, vec3(0.42, 0.36, 0.26), smoothstep(0.17, 0.05, s) * 0.45);
					// Two small dark eyes.
					c = mix(c, vec3(0.05, 0.07, 0.08), smoothstep(0.014, 0.008, length(vec2(s - 0.062, a - wide * 0.72))));
					vec3 fin = vec3(0.93, 0.38, 0.18);
					fin = mix(fin, vec3(0.95, 0.93, 0.88), max(smoothstep(-0.006, -0.02, r.y) * front, smoothstep(-0.004, -0.014, h.y) * back));
					c = mix(fin, c, body);
					c = mix(c, vec3(0.80, 0.37, 0.22), tail * (1.0 - body));
				} else {
					c = mix(vec3(0.12, 0.20, 0.24), vec3(0.62, 0.72, 0.74), smoothstep(0.1, 0.9, abs(round_)) * 0.6);
					c = mix(c, vec3(0.42, 0.53, 0.55), tail * (1.0 - body));
				}
				c += vec3(0.95, 0.97, 0.92) * sun * sun * (big ? 0.24 : 0.5);
				// Less light gets down through snow, and the water between takes the colour out.
				float lit = texture(light, spot / lightSize).r;
				float far = clamp((depth - 60.0) / 190.0, 0.0, 1.0);
				c *= mix(0.42, 1.06, smoothstep(0.0, 0.75, lit));
				c = mix(c, vec3(0.29, 0.42, 0.45), 0.02 + far * 0.55);
				colour = vec4(c, all * (1.0 - far * 0.22));
			}`);
		this.numbers = new Float32Array(110 * EACH);
		this.buffer = gl.createBuffer();
		this.array = gl.createVertexArray();
		gl.bindVertexArray(this.array);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, this.numbers.byteLength, gl.DYNAMIC_DRAW);
		[[0, 4, 0], [1, 4, 16], [2, 2, 32]].forEach(([slot, n, from]) => {
			gl.enableVertexAttribArray(slot);
			gl.vertexAttribPointer(slot, n, gl.FLOAT, false, EACH * 4, from);
			gl.vertexAttribDivisor(slot, 1);
		});
		gl.bindVertexArray(null);
	}

	draw(shoal, view) {
		const { gl, numbers: n } = this;
		const list = (this.list ??= []);
		list.length = 0;
		list.push(...shoal.fish);
		list.sort((a, b) => b.depth - a.depth);
		list.forEach((f, i) => n.set([f.x, f.y, f.heading, f.depth, f.size, f.phase, clamp(f.curl, -4, 4), f.kind, f.tone, f.stroke], i * EACH));
		gl.bindVertexArray(this.array);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, n);
		this.look.use(view);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (JOINTS + 1) * 2, list.length);
		gl.bindVertexArray(null);
	}
}
