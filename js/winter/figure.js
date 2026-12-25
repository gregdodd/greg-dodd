// The angler in winter clothes: what they look like, how they sit, walk and drill.
//
// Everything faces +x, y is up, and the numbers are metres. Nothing here is a recorded
// movement. A foot stays where it was put until the body has gone on far enough, then it swings
// to where the body will be; knees and elbows follow from the lengths of the bones.

import { clamp, layout, rgb, wrap } from '../common.js';
import { CORNER, Mesh } from '../mesh.js';
import { Paint, VIEW } from './view.js';

const { PI, atan2, cos, exp, hypot, max, min, sin, sqrt } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const soft = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// The same colours as in summer, from css/site.css, and a few that only winter needs.
const PAINTS = ['jacket', 'trousers', 'boots', 'hat', 'band', 'fleece', 'skin', 'mitten', 'scarf', 'wood', 'cork', 'steel', 'auger'];
const [JACKET, TROUSERS, BOOTS, HAT, BAND, FLEECE, SKIN, MITTEN, SCARF, WOOD, CORK, STEEL, BLADE] = PAINTS.keys();
const [TORSO, HEAD, ARM_R, FOREARM_R, ARM_L, FOREARM_L, THIGH_R, SHIN_R, THIGH_L, SHIN_L, STOOL, HANDLE, AUGER] = Array(13).keys();
const PARTS = 13;
const UPPER = 0.31, FORE = 0.33, THIGH = 0.38, SHIN = 0.4;
export const REACH = 0.88; // from the stool to the hole
export const DRILL = 0.52; // from their feet to the hole, while drilling it
const LONG = 1.12; // the auger
const GRASP = 0.62; // where along it they carry it
const CRANKED = 0.14; // how far out the handle goes round

function build() {
	const m = new Mesh();
	// A padded jacket: stitched across, so it bulges between the seams.
	const line = [[0, -0.02], [0.17, -0.02], [0.205, 0.03]];
	for (let k = 0; k < 6; k++) {
		const y = 0.04 + k * 0.078, r = [0.2, 0.198, 0.202, 0.212, 0.214, 0.196][k];
		line.push([r - 0.013, y], [r + 0.006, y + 0.022], [r + 0.008, y + 0.048], [r - 0.004, y + 0.07]);
	}
	line.push([0.15, 0.53], [0.09, 0.565], [0, 0.57]);
	m.turned(line, 40, JACKET, TORSO, (x, y, z) => {
		const wide = y > 0.22 ? 1.36 : 1.2;
		return [x * 0.86 - 0.01, y, z * wide];
	}, ([x, y, z]) => {
		const seam = ((y - 0.04) / 0.078) % 1;
		return (y > 0.04 && y < 0.5 && (seam < 0.12 || seam > 0.93) ? 0.8 : 1) * (Math.abs(z) < 0.012 && x > 0.05 ? 0.66 : 1);
	});
	for (const [r, thick, x, y, tone] of [[0.098, 0.045, 0.005, 0.565, 0.94], [0.1, 0.034, 0.012, 0.605, 1.04]])
		m.turned(Array.from({ length: 9 }, (_, i) => [r + thick * cos((i / 8) * PI * 2), thick * sin((i / 8) * PI * 2)]), 24, SCARF, TORSO, (a, h, b) => [x + a, y + h, b], tone);
	// One end of the scarf, over the shoulder.
	m.sheet([[-0.045, 0.56, -0.06], [-0.13, 0.545, -0.085], [-0.2, 0.47, -0.1], [-0.232, 0.36, -0.11], [-0.24, 0.24, -0.115]].map(([x, y, z], i) => [-1, -0.4, 0.4, 1].map((t) => [x - (1 - t * t) * 0.012, y + (1 - t * t) * 0.012, z + t * (0.043 + i * 0.002)])), SCARF, TORSO, { round: false, tone: ([, y]) => (((y * 22) % 1) + 1) % 1 > 0.72 ? 0.8 : 1 });

	// Head and woolly hat: knitted ribs that draw in at the top, a turned-up edge, a bobble.
	m.ball(0.105, [0.02, 0.02, 0], SKIN, HEAD, [1.04, 1.1, 0.92]);
	m.ball(0.022, [0.132, 0.0, 0], SKIN, HEAD, [1, 0.9, 0.8], 1.05);
	const ribs = 22;
	m.turned([[0.13, 0.045], [0.139, 0.08], [0.136, 0.12], [0.121, 0.165], [0.092, 0.2], [0.05, 0.22], [0, 0.226]], ribs * 4, HAT, HEAD, (x, y, z) => {
		const a = atan2(z, x);
		const rib = 1 + 0.032 * cos(a * ribs);
		return [x * rib * 1.05 + 0.004 - max(0, y - 0.12) * 0.22, y, z * rib * 0.98];
	}, ([x, , z]) => 0.95 + 0.07 * cos(atan2(z, x) * ribs));
	m.turned([[0.128, 0.02], [0.15, 0.018], [0.16, 0.04], [0.157, 0.072], [0.145, 0.088], [0.13, 0.086]], ribs * 4, BAND, HEAD, (x, y, z) => {
		const rib = 1 + 0.022 * cos(atan2(z, x) * ribs);
		return [x * rib * 1.05 + 0.004, y, z * rib * 0.98];
	}, ([x, , z]) => 0.91 + 0.11 * cos(atan2(z, x) * ribs));
	m.turned(Array.from({ length: 10 }, (_, i) => [0.056 * sin((i / 9) * PI), 0.056 * cos((i / 9) * PI)]), 26, FLEECE, HEAD, (x, y, z) => {
		const f = 1 + 0.12 * sin(x * 210 + y * 90) * cos(z * 190 - y * 70);
		return [x * f - 0.022, 0.262 + y * f, z * f];
	}, ([x, y, z]) => 0.95 + 0.12 * sin(x * 260 + z * 170 + y * 120));

	for (const [upper, fore, side] of [[ARM_R, FOREARM_R, 1], [ARM_L, FOREARM_L, -1]]) {
		const puff = ([, y]) => (((y * 13) % 1) + 1) % 1 < 0.16 ? 0.82 : 1;
		m.turned([[0, -0.085], [0.06, -0.068], [0.09, -0.01], [0.082, 0.03], [0.091, 0.07], [0.08, 0.115], [0.087, 0.15], [0.076, 0.195], [0.081, 0.235], [0.072, UPPER], [0.045, UPPER + 0.055], [0, UPPER + 0.066]], 18, JACKET, upper, undefined, puff);
		m.turned([[0, -0.066], [0.046, -0.055], [0.074, 0], [0.067, 0.04], [0.074, 0.08], [0.062, 0.125], [0.067, 0.165], [0.057, 0.215], [0.06, 0.24], [0.052, 0.255]], 18, JACKET, fore, undefined, puff);
		m.turned([[0.046, 0.235], [0.056, 0.243], [0.057, 0.275], [0.046, 0.285]], 16, FLEECE, fore, undefined, 0.92);
		m.ball(0.058, [0, FORE, 0], MITTEN, fore, [0.86, 1.2, 0.8]);
		m.limb([0.03, FORE - 0.035, -0.01 * side], [0.055, FORE + 0.02, -0.014 * side], 0.02, MITTEN, fore, 1.05);
	}
	for (const [thigh, shin] of [[THIGH_R, SHIN_R], [THIGH_L, SHIN_L]]) {
		m.turned([[0, -0.09], [0.075, -0.07], [0.104, 0], [0.1, 0.12], [0.09, 0.25], [0.084, THIGH], [0.052, THIGH + 0.06], [0, THIGH + 0.07]], 18, TROUSERS, thigh, undefined, ([x, y, z]) => 1 - 0.13 * max(0, sin(y * 34 + z * 12)) ** 2);
		m.turned([[0, -0.07], [0.052, -0.058], [0.083, 0], [0.079, 0.1], [0.068, 0.2]], 16, TROUSERS, shin);
		m.turned([[0.075, 0.175], [0.09, 0.18], [0.09, 0.205], [0.076, 0.215]], 16, FLEECE, shin, undefined, 0.92); // the lining
		m.turned([[0.07, 0.2], [0.078, 0.21], [0.074, 0.3], [0.066, SHIN]], 16, BOOTS, shin);
		m.ball(0.072, [0.062, SHIN - 0.005, 0], BOOTS, shin, [1.85, 0.8, 1]);
	}
	// A three-legged stool: a round seat of three boards.
	for (const [k, tone] of [[-1, 0.92], [0, 1.05], [1, 0.97]]) {
		const a0 = k * 0.115 - 0.055, a1 = k * 0.115 + 0.055;
		const pts = [];
		for (let i = 0; i <= 6; i++) { const z = mix(a0, a1, i / 6); pts.push([sqrt(max(0, 0.185 ** 2 - z * z)), z]); }
		for (let i = 6; i >= 0; i--) { const z = mix(a0, a1, i / 6); pts.push([-sqrt(max(0, 0.185 ** 2 - z * z)), z]); }
		m.board(pts, 0, 0.035, WOOD, STOOL, tone);
	}
	for (let k = 0; k < 3; k++) { const a = (k / 3) * PI * 2 + 0.5; m.limb([cos(a) * 0.1, -0.03, sin(a) * 0.1], [cos(a) * 0.2, -0.33, sin(a) * 0.2], 0.018, WOOD, STOOL, 0.75); }
	// The handle of a short ice rod. Its y runs along the rod.
	for (let i = 0; i < 6; i++) m.turned([[0.017, i * 0.03], [0.021, i * 0.03 + 0.006], [0.021, i * 0.03 + 0.025], [0.017, i * 0.03 + 0.03]], 12, CORK, HANDLE, undefined, i % 2 ? 0.92 : 1.04);
	m.turned([[0, -0.052], [0.05, -0.052], [0.052, -0.04], [0.03, -0.034], [0.03, 0.034], [0.052, 0.04], [0.05, 0.052], [0, 0.052]], 18, STEEL, HANDLE, (x, y, z) => [x - 0.052, z + 0.19, y]);
	// The auger. Its y runs up from the point: a spiral blade, a crank to turn, a knob to lean on.
	m.limb([0, 0, 0], [0, 0.78, 0], 0.02, STEEL, AUGER);
	const spiral = (r, lift) => Array.from({ length: 73 }, (_, i) => { const a = (i / 72) * PI * 7, w = r * min(1, 0.35 + i / 14); return [cos(a) * w, 0.02 + (i / 72) * 0.6 + lift, sin(a) * w]; });
	m.sheet([spiral(0.02, 0), spiral(0.15, 0.004), spiral(0.182, 0)], BLADE, AUGER, { round: false, tone: ([x, , z]) => 1.04 - 0.36 * soft(0.5 + 1.2 * cos(atan2(z, x))) }); // so that it can be seen to turn
	m.sheet([spiral(0.182, 0.002), spiral(0.188, -0.03)], BLADE, AUGER, { round: false, tone: 0.72 });
	m.limb([0, 0.77, 0], [CRANKED, 0.79, 0], 0.017, STEEL, AUGER);
	m.limb([CRANKED, 0.78, 0], [CRANKED, 0.95, 0], 0.027, WOOD, AUGER, 1.05);
	m.limb([CRANKED, 0.95, 0], [0, 0.97, 0], 0.017, STEEL, AUGER);
	m.limb([0, 0.96, 0], [0, 1.08, 0], 0.017, STEEL, AUGER);
	m.ball(0.06, [0, LONG - 0.03, 0], WOOD, AUGER, [1, 0.62, 1], 0.95);
	return { numbers: new Float32Array(m.numbers), count: m.numbers.length / CORNER };
}

export class Figure {
	/** scale: pixels to a metre. */
	constructor(x, y, heading, scale) {
		Object.assign(this, { x, y, heading, scale });
		this.parts = new Float32Array(PARTS * 16);
		for (let i = 0; i < PARTS; i++) this.parts[i * 16 + 15] = 1;
		this.sit = 1; // 1 on the stool, 0 on their feet
		this.lift = 0; // of the rod
		this.pull = 0; // from a fish
		this.clock = 0;
		this.pace = 0;
		this.look = 0;
		this.sway = 0;
		this.path = [];
		this.feet = [1, -1].map((side) => ({ side, x: 0, y: 0, h: 0, up: 0, t: 1, fx: 0, fy: 0, a: heading }));
		this.stool = { x, y, a: heading };
		this.load = 0; // 1 with the stool in the left hand, 0 with it on the ice
		this.upright = 0; // the auger: 1 over a hole
		this.lying = 1; // 1 put down; otherwise carried
		this.spin = 0;
		this.hole = { x: 0, y: 0, deep: 0 }; // where the auger is, or was, and how far in
		this.tip = [0, 0, 0];
		this.butt = [0, 0, 0];
		this.plant();
		this.putDown();
		this.pose();
	}

	/** The auger goes on the ice, on their right. */
	putDown(x = this.x, y = this.y) {
		const a = this.heading - 0.35;
		this.laid = [...this.footAt(1, -0.02, x, y, undefined, 0.6), a];
	}

	footAt(side, ahead, x = this.x, y = this.y, a = this.heading, wide = 0.15) {
		const { scale } = this;
		return [x + (cos(a) * ahead - sin(a) * wide * side) * scale, y + (sin(a) * ahead + cos(a) * wide * side) * scale];
	}

	plant() {
		for (const f of this.feet) { [f.x, f.y] = this.footAt(f.side, 0.4, undefined, undefined, undefined, 0.2); f.t = 1; f.up = 0; f.a = this.heading + f.side * 0.16; }
	}

	walk(points, speed, led = false) { this.path = points; this.speed = speed; this.led = led; }

	get arrived() { return this.path.length === 0; }

	/** onStep is told about each boot as it comes down. */
	step(dt, onStep, avoid) {
		const { scale } = this;
		this.clock += dt;
		if (this.path.length && this.sit < 0.35) {
			const [tx, ty] = this.path[0];
			const dx = tx - this.x, dy = ty - this.y, d = hypot(dx, dy);
			const last = this.path.length === 1 && !this.led;
			const want = last ? min(this.speed, 40 + d * 3.2) : this.speed;
			this.pace += (want - this.pace) * (1 - exp(-7 * dt));
			const off = wrap(atan2(dy, dx) - this.heading);
			if (d > 5) this.heading += clamp(off * 9, -6, 6) * dt;
			const go = min(d, this.pace * dt) * max(0.15, cos(off));
			this.x += (dx / (d || 1)) * go;
			this.y += (dy / (d || 1)) * go;
			if (d < (last ? 1.2 : 16) && !this.led) this.path.shift();
		} else this.pace *= exp(-10 * dt);

		// Feet
		const walking = this.sit < 0.6;
		const stride = clamp(0.2 + (this.pace / scale) * 0.12, 0.24, 0.5);
		const [r, l] = this.feet;
		for (const f of this.feet) {
			const other = f === r ? l : r;
			if (f.t < 1) {
				f.t = min(1, f.t + dt / f.takes);
				const e = soft(f.t);
				[f.x, f.y] = [mix(f.fx, f.gx, e), mix(f.fy, f.gy, e)];
				f.up = sin(f.t * PI) * 0.13;
				f.a += wrap(f.ga - f.a) * (1 - exp(-14 * dt));
				if (f.t === 1) onStep?.(f.x + cos(f.a) * 0.045 * scale, f.y + sin(f.a) * 0.045 * scale, f.a);
			} else if (other.t >= 1 || other.t > 0.72) {
				const moving = this.pace > 14;
				const rest = walking ? this.footAt(f.side, 0) : this.footAt(f.side, 0.4, undefined, undefined, undefined, 0.2);
				const behind = hypot(rest[0] - f.x, rest[1] - f.y) / scale;
				if (behind > (moving ? stride * 0.55 : 0.09)) {
					f.takes = moving ? clamp((stride * scale) / this.pace * 0.75, 0.11, 0.3) : 0.24;
					f.t = 0; f.fx = f.x; f.fy = f.y;
					const ahead = moving ? stride * 0.62 + (this.pace * f.takes) / scale : 0;
					const to = moving ? this.footAt(f.side, ahead) : rest;
					avoid?.(to);
					[f.gx, f.gy] = to;
					f.ga = this.heading + (walking ? f.side * 0.06 : f.side * 0.16);
				}
			}
		}
		// The weight goes from foot to foot.
		const want = walking && this.pace > 14 ? (r.t < 1 ? -1 : l.t < 1 ? 1 : 0) * 0.035 : 0;
		this.sway += (want - this.sway) * (1 - exp(-9 * dt));
		this.pose();
	}

	pose() {
		const { scale, heading: a, sit: s0, clock, pull, lift, upright: u, lying: l0, load, spin, hole } = this;
		const sit = soft(s0);
		const c = cos(a), s = sin(a);
		const [X, Z] = [this.x / scale, this.y / scale];
		const breathe = sin(clock * 1.35) * 0.005;
		const bob = (1 - sit) * (this.feet.reduce((n, f) => n + f.up, 0) * 0.2);
		const base = mix(0.7, 0.35, sit) + bob - u * (0.03 + hole.deep * 0.2);
		const round = u * min(1, hole.deep * 12); // the whole body goes a little with the crank
		// Leaning forward: to get up, over the auger, and back against a fish.
		const bow = mix(0.05, 0.1, sit) + sin(PI * clamp(s0, 0, 1)) * 0.34 - pull * 0.24 + u * (0.29 + hole.deep * 0.55) + round * 0.09 * cos(spin - a);
		const lx = bow, lz = this.sway + sin(clock * 0.45) * 0.01 + round * 0.07 * sin(spin - a);
		const world = (f, r, y) => [X + c * f - s * r, y, Z + s * f + c * r];
		const twist = (1 - sit) * this.sway * 3 + round * 0.16 * sin(spin - a);
		const tc = cos(a + twist), ts = sin(a + twist);
		const [bx, , bz] = world(0, this.sway * 0.6, 0);
		// The body leans as a whole: its own "up" tips forward.
		const up = [(c * lx - s * lz), 1 + breathe, (s * lx + c * lz)];
		this.place(TORSO, bx, base, bz, tc, -lx * 0.8, ts, up[0], up[1], up[2], -ts, 0, tc);
		const at = (h, f = 0, r = 0) => [bx + up[0] * h + tc * f - ts * r, base + h * up[1] - f * lx * 0.8, bz + up[2] * h + ts * f + tc * r];
		const h = a + twist + this.look;
		const nod = 0.2 * sit + 0.06 + u * 0.12;
		const [hx, hy, hz] = at(0.655, 0.02);
		this.place(HEAD, hx, hy, hz, cos(h), -nod, sin(h), cos(h) * nod, 1, sin(h) * nod, -sin(h), 0, cos(h));
		this.head = [hx, hy + 0.12, hz];

		// The stool: on the ice, or carried by one leg on the left.
		const st = this.stool;
		const carry = soft(load);
		const [cx, cy, cz] = at(0.0, 0.02, -0.4);
		const sx = mix(st.x / scale, cx, carry), sz = mix(st.y / scale, cz, carry), sy = mix(0.35, cy - 0.08, carry) + sin(PI * carry) * 0.12;
		const tip = carry * 1.35;
		const oc = cos(carry > 0.02 ? a : st.a), os = sin(carry > 0.02 ? a : st.a);
		this.place(STOOL, sx, sy, sz, oc, 0, os, os * sin(tip), cos(tip), -oc * sin(tip), -os * cos(tip), sin(tip), oc * cos(tip));

		// The rod: low over the hole when fishing. Otherwise it lies on the stool, and goes where that goes.
		const jig = sit * (max(0, sin(clock * 1.7)) ** 6 * 0.1 + max(0, sin(clock * 1.7 - 0.55)) ** 8 * 0.06) * (1 - pull);
		const held = soft((s0 - 0.25) / 0.6);
		const tilt = mix(0.12, 0.1 + jig * 1.8 + lift * 0.5 + pull * 0.62, held);
		const aim = a + mix(0.25, 0.02, held);
		const d = [cos(aim) * cos(tilt), sin(tilt), sin(aim) * cos(tilt)];
		const inHand = at(0.2, 0.27 - pull * 0.07, 0.03);
		const onStool = [sx - d[0] * 0.2 - oc * 0.02, sy + 0.03 + carry * 0.12, sz - d[2] * 0.2 - os * 0.02];
		const hold = inHand.map((v, k) => mix(onStool[k], v, held) + (k === 1 ? jig * 0.3 : 0));
		this.bone(HANDLE, ...hold, ...d, 0, -1, 0);
		this.butt = hold.map((v, k) => (v + d[k] * 0.18) * scale);
		this.rod = d;
		this.tip = hold.map((v, k) => (v + d[k] * 0.52) * scale);

		// The auger: carried on the right with the blade behind, over the hole, or lying on the ice.
		const l = soft(l0), v = soft(u), w = (1 - l) * (1 - v);
		const swing = this.pace / scale * 0.02;
		const grasp = at(0.0, 0.1 + sin(clock * 9) * swing, 0.34);
		const [gx, gy, la] = this.laid;
		const way = [w * c * 0.96 + l * cos(la), w * 0.28 + v + l * 0.05, w * s * 0.96 + l * sin(la)];
		const wl = hypot(...way) || 1;
		const t = way.map((n) => n / wl);
		const overHole = [hole.x / scale, GRASP - hole.deep, hole.y / scale], onIce = [gx / scale, 0.17, gy / scale];
		const mid = [0, 1, 2].map((k) => (w * grasp[k] + v * overHole[k] + l * onIce[k]) / (w + v + l) + (k === 1 ? sin(PI * l) * 0.2 : 0));
		const flat = 1 - v;
		const out = [mix(cos(spin), -s, flat), flat * 0.2, mix(sin(spin), c, flat)];
		this.bone(AUGER, ...mid.map((n, k) => n - t[k] * GRASP), ...t, ...out);
		const m = AUGER * 16, part = this.parts;
		const crank = mid.map((n, k) => n + t[k] * (0.87 - GRASP) + part[m + k] * CRANKED);
		const knob = mid.map((n, k) => n + t[k] * (LONG - 0.02 - GRASP));

		for (let i = 0; i < 2; i++) {
			const side = i ? -1 : 1;
			const from = at(0.46, 0, side * 0.225);
			const idle = at(0.02, 0.1 - side * sin(clock * 9) * swing * 3, side * 0.32);
			const toRod = hold.map((n, k) => n + d[k] * (i ? 0.15 : 0.05));
			const toAuger = i ? knob : crank;
			const toLoad = i ? [cx + c * 0.05, cy + 0.02, cz + s * 0.05] : mid;
			const [take, loaded] = [held, i ? carry : 1 - soft((l0 - 0.55) / 0.4)];
			const to = idle.map((n, k) => mix(mix(mix(n, toLoad[k], loaded), toAuger[k], v), toRod[k], take));
			if (i === 0) this.miss = 0;
			this.miss = max(this.miss, hypot(...to.map((n, k) => n - from[k])) - (UPPER + FORE));
			this.limb(ARM_R + i * 2, ...from, ...to, UPPER, FORE, -s * side * 0.8 - c * 0.4, -0.5, c * side * 0.8 - s * 0.4);
			const f = this.feet[i];
			const hip = [bx - s * side * 0.1 + c * 0.02, base + 0.09, bz + c * side * 0.1 + s * 0.02];
			this.limb(THIGH_R + i * 2, ...hip, f.x / scale, 0.07 + f.up, f.y / scale, THIGH, SHIN, c - s * side * 0.3, 0.7, s + c * side * 0.3);
		}
	}

	place(part, x, y, z, ax, ay, az, bx, by, bz, cx, cy, cz) {
		this.parts.set([ax, ay, az, 0, bx, by, bz, 0, cx, cy, cz, 0, x, y, z, 1], part * 16);
	}

	/** Something long: its own y runs along (dx, dy, dz), and its x faces as nearly (px, py, pz) as it can. */
	bone(part, x, y, z, dx, dy, dz, px, py, pz) {
		const t = px * dx + py * dy + pz * dz;
		px -= dx * t; py -= dy * t; pz -= dz * t;
		const l = hypot(px, py, pz) || 1;
		px /= l; py /= l; pz /= l;
		this.place(part, x, y, z, px, py, pz, dx, dy, dz, py * dz - pz * dy, pz * dx - px * dz, px * dy - py * dx);
	}

	/** Two bones between two points. All three sides of the triangle are known, so the joint is too. */
	limb(part, x, y, z, tx, ty, tz, a, b, px, py, pz) {
		let dx = tx - x, dy = ty - y, dz = tz - z;
		const far = hypot(dx, dy, dz) || 1e-6;
		dx /= far; dy /= far; dz /= far;
		const reach = clamp(far, 0.1, (a + b) * 0.998);
		const along = (a * a - b * b + reach * reach) / (2 * reach);
		const out = sqrt(max(0, a * a - along * along));
		const t = px * dx + py * dy + pz * dz;
		px -= dx * t; py -= dy * t; pz -= dz * t;
		const l = hypot(px, py, pz) || 1;
		px /= l; py /= l; pz /= l;
		const e = [dx * along + px * out, dy * along + py * out, dz * along + pz * out];
		const f = [dx * reach - e[0], dy * reach - e[1], dz * reach - e[2]];
		this.bone(part, x, y, z, e[0] / a, e[1] / a, e[2] / a, px, py, pz);
		this.bone(part + 1, x + e[0], y + e[1], z + e[2], f[0] / b, f[1] / b, f[2] / b, px, py, pz);
	}
}

export class FigureArt {
	constructor(gl) {
		this.gl = gl;
		const vertex = (shadow) => `${VIEW}
			layout(location = 0) in vec3 spot;
			layout(location = 1) in vec3 facing;
			layout(location = 2) in vec3 other; // paint, part, tone
			uniform mat4 parts[${PARTS}]; uniform float scale; uniform vec3 paints[${PAINTS.length}];
			out vec3 normal, at, paint; out float part;
			void main() {
				mat4 m = parts[int(other.y + 0.5)];
				at = (m * vec4(spot, 1.0)).xyz;
				normal = mat3(m) * facing;
				paint = paints[int(other.x + 0.5)] * other.z;
				part = other.y;
				vec2 p = at.xz * scale; float up = max(at.y, 0.0) * scale;
				${shadow ? 'gl_Position = place(p - normalize(SUN) * up / LOW, 0.0);' : 'gl_Position = place(seen(p, -up), -at.y * 0.4);'}
			}`;
		this.look = new Paint(gl, vertex(false), `${VIEW}
			in vec3 normal, at, paint; in float part; uniform vec3 head; out vec4 colour;
			void main() {
				vec3 n = normalize(normal), sun = normalize(vec3(SUN.x, LOW, SUN.y));
				float lit = max(0.0, dot(n, sun));
				// The hat keeps the sun off a shoulder.
				if (part < 0.5 || part > 1.5) {
					vec3 to = head - at; float t = dot(to, sun);
					lit *= t > 0.0 ? smoothstep(0.1, 0.17, length(to - sun * t)) : 1.0;
				}
				// Light also comes from the sky, and back up off the snow.
				float sky = 0.5 + 0.5 * n.y;
				vec3 light = mix(vec3(0.50, 0.54, 0.60), vec3(0.66, 0.71, 0.77), sky) + vec3(0.66, 0.60, 0.51) * lit;
				light *= mix(0.72, 1.0, smoothstep(0.0, 0.5, at.y));
				colour = vec4(paint * light, here);
			}`);
		this.shade = new Paint(gl, vertex(true), 'out vec4 colour; void main() { colour = vec4(1.0); }');
		const { numbers, count } = build();
		this.count = count;
		this.array = gl.createVertexArray();
		gl.bindVertexArray(this.array);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);
		layout(gl, CORNER, [[0, 3, 0], [1, 3, 3], [2, 3, 6]]);
		gl.bindVertexArray(null);
	}

	/** css: gives the value of a colour by its name. */
	colour(css) { this.paints = new Float32Array(PAINTS.flatMap((name) => rgb(css(name)))); }

	draw(figure, view, shadow) {
		const { gl } = this;
		const shader = shadow ? this.shade : this.look;
		shader.use(view);
		shader.set({ parts: figure.parts, scale: figure.scale, paints: this.paints, head: figure.head });
		gl.bindVertexArray(this.array);
		gl.drawArrays(gl.TRIANGLES, 0, this.count);
		gl.bindVertexArray(null);
	}
}
