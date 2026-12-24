// Everything that lives in the lake. How it all works: README.md and NOTES.md.

import { between, clamp, random, wrap } from '../common.js';
import { NOSE_AT, STRIKING } from '../fishing.js';

const { PI, abs, atan2, cos, max, min, sin, sqrt } = Math;

// --- The kinds: the README says what each word means ---

const ALONE = { shares: [1], room: 0, apart: 0, match: 0, together: 0, trail: 1, flap: 0, alarm: 0, lift: 0, smooth: 30 };
const SHOAL = { shares: [1], apart: 15, match: 3.6, flap: 0, clear: 0, push: 0, alarm: 0, pattern: 0, smooth: 0, fork: 0.1, fins: [] };

export const KINDS = [
	{
		...ALONE, name: 'ray', most: 1, few: 1, needs: 180, size: [2.1, 2.1], pace: 0.75, veer: 0.3, margin: 1.5,
		stray: 0.05, grip: 1.6, depth: [0.85, 0.95],
		beat: [0.9, 1.5], sway: 0.05, flap: 0.2, clear: 1.2, push: 5, bite: 0, weight: 0, pattern: 3,
		fork: 0,
		nimble: 0.9, shy: 0, notice: 0, party: 0, close: 0, bold: 0,
		outline: [[0, 0.01], [0.04, 0.1], [0.12, 0.23], [0.21, 0.35], [0.28, 0.4], [0.34, 0.36], [0.42, 0.22], [0.48, 0.1], [0.53, 0.035], [0.62, 0.014], [0.8, 0.01], [1, 0.003]],
		fins: [[0.45, 0.1, 0.56, 0.085, 0.5, 0.02]],
	},
	{
		...ALONE, name: 'pike', stalks: true, most: 1, few: 1, needs: 180, size: [2.5, 2.5], pace: 0.32, veer: 0.5, margin: 2,
		stray: 0.1, grip: 2, depth: [0.35, 0.45],
		beat: [1, 3.4], sway: 0.06, clear: 2.3, push: 11, alarm: 0.25, bite: 7, weight: 0.9, pattern: 4,
		fork: 0.05,
		nimble: 1.5, shy: 0.2, notice: 8, party: 1, close: 2.4, bold: 0.5,
		outline: [[0, 0.003], [0.025, 0.016], [0.07, 0.021], [0.13, 0.026], [0.2, 0.042], [0.34, 0.052], [0.55, 0.05], [0.72, 0.038], [0.84, 0.02], [0.9, 0.018], [1, 0.062]],
		fins: [[0.24, 0.035, 0.3, 0.03, 0.335, 0.085], [0.55, 0.04, 0.6, 0.035, 0.625, 0.075], [0.73, 0.02, 0.83, 0.015, 0.83, 0.065]],
	},
	{
		...ALONE, name: 'koi', most: 3, few: 1, needs: 180, crowd: 0.003, shares: [0.34, 0.33, 0.33], size: [1.3, 1.65], pace: 0.6, veer: 0.6, margin: 2.5,
		stray: 0.2, grip: 2.2, depth: [0, 0.1],
		beat: [1.6, 4.2], sway: 0.1, clear: 0.9, push: 7, bite: 5.5, weight: 0.7, pattern: 2,
		fork: 0.16,
		nimble: 1.7, shy: 0, notice: 9, party: 2, close: 0.75, bold: 0.3,
		outline: [[0, 0.004], [0.02, 0.042], [0.07, 0.074], [0.16, 0.1], [0.3, 0.108], [0.46, 0.088], [0.6, 0.054], [0.69, 0.03], [0.77, 0.042], [0.88, 0.092], [1, 0.125]],
		fins: [[0.2, 0.09, 0.3, 0.1, 0.37, 0.215], [0.2, 0.09, 0.28, 0.21, 0.37, 0.215], [0.5, 0.07, 0.56, 0.06, 0.62, 0.13]],
	},
	{
		...ALONE, name: 'perch', most: 15, few: 6, crowd: 0.015, shares: [0.54, 0.46], size: [0.74, 0.98], pace: 1.05, veer: 0.8, margin: 3,
		room: 0.95, apart: 7, match: 1.6, together: 0.5, trail: 7, stray: 0.35, grip: 5, depth: [0.05, 0.25],
		beat: [3, 4.4], sway: 0.075, clear: 0.75, push: 6, bite: 4.2, weight: 0.28, lift: 0.1, pattern: 1,
		smooth: 18, fork: 0.07,
		nimble: 4, shy: 0.45, notice: 7.5, party: 4, close: 0.7, bold: 0.55,
		outline: [[0, 0.012], [0.06, 0.06], [0.16, 0.108], [0.32, 0.13], [0.5, 0.108], [0.66, 0.066], [0.79, 0.032], [0.86, 0.034], [1, 0.108]],
		fins: [[0.26, 0.11, 0.34, 0.11, 0.4, 0.2], [0.56, 0.08, 0.63, 0.065, 0.67, 0.13]],
	},
	{
		...SHOAL, name: 'ember', most: 200, few: 60, crowd: 0.2, needs: 300, size: [0.19, 0.28], pace: 1.75, veer: 1.1, margin: 3.5,
		room: 0.3, together: 0.7, trail: 6, stray: 0.9, grip: 12, depth: [0, 0.5],
		beat: [7, 5], sway: 0.08, bite: 1.4, weight: 0.03, lift: 0.42, nimble: 8, shy: 1.5, notice: 4, party: 2, close: 1, bold: 0.12,
		outline: [[0, 0.02], [0.1, 0.1], [0.28, 0.15], [0.5, 0.11], [0.74, 0.03], [1, 0.13]],
	},
	{
		...SHOAL, name: 'silver', most: 1900, few: 60, crowd: 1.8, shares: [0.4, 0.25, 0.2, 0.15], layers: [[0, 0.6], [0.3, 1], [0, 0.7], [0.4, 1]], size: [0.3, 0.44], pace: 1.55, veer: 0.75, margin: 3.6,
		room: 0.45, together: 0.35, trail: 30, stray: 0.75, grip: 9, depth: [0, 1],
		beat: [5, 4.6], sway: 0.075, bite: 3, weight: 0.12, lift: 0.5, nimble: 6, shy: 1, notice: 6, party: 6, close: 1.15, bold: 0.2,
		outline: [[0, 0.01], [0.07, 0.07], [0.2, 0.12], [0.36, 0.125], [0.54, 0.085], [0.72, 0.04], [0.83, 0.022], [1, 0.12]],
	},
];

export const [RAY, PIKE, KOI, PERCH, EMBER, SILVER] = KINDS.keys();

// --- The schools ---

const SIGHT = 1.15; // how far a fish can see
const TIGHT = 0.3;
const GAP = 0.5;
const FEEL = 0.55;
const TRAIL = 64;

const length = (x, z) => sqrt(x * x + z * z);

export class Flock {
	constructor(square = SIGHT) {
		this.square = square;
		const total = KINDS.reduce((n, kind) => n + kind.most, 0);
		this.total = total;
		this.first = KINDS.map((_, k) => KINDS.slice(0, k).reduce((n, kind) => n + kind.most, 0));
		this.kinds = KINDS;
		this.live = KINDS.map((kind) => kind.most);
		this.wanted = [...this.live];

		const floats = (names) => names.split(' ').forEach((name) => { this[name] = new Float32Array(total); });
		floats('x z vx vz ax az nudgeX nudgeZ heading phase turn glow fear');
		floats('since escape stroke breath goX goZ wishX wishZ');
		floats('wasX wasZ wasHeading wasPhase');
		floats('size pace depth tone lag drift');
		floats('up'); // 0 in the deep, 1 where it swims
		this.since.fill(9);
		this.breath.fill(1);
		this.up.fill(1);
		this.beating = new Uint8Array(total);
		this.guest = new Uint8Array(total);
		this.kind = new Uint8Array(total);
		this.group = new Uint8Array(total);
		this.cell = new Uint16Array(total);
		this.order = new Uint16Array(total);

		this.clock = 0;
		this.turns = 0;
		this.caught = -1; // steered by its hook
		this.boat = { x: 0, z: 0, angle: 0 };
		this.giant = { active: false, x: 0, z: 0, heading: 0, half: 4.5, reach: 3.1 };
		this.words = new Float32Array(8); // x0, z0, x1, z1, twice
		this.pike = { mood: 'lurk', wait: between(5, 9), heading: 0 };
		this.out = { x: 0, z: 0 };
		this.worryX = this.worryZ = this.meetX = this.meetZ = 0;

		this.groups = [];
		KINDS.forEach((kind, k) => {
			const start = this.groups.length;
			for (const share of kind.shares) {
				const long = kind.trail > 1 ? Math.round(kind.trail * sqrt(share) * 1.5) : 0;
				this.groups.push({ kind: k, long, head: 0, x: 0, z: 0, heading: 0, veer: 0, whim: 0, flee: 0, mate: null, side: 1, until: between(14, 30), trailX: new Float32Array(TRAIL), trailZ: new Float32Array(TRAIL) });
			}
			for (let n = 0; n < kind.most; n++) {
				const i = this.first[k] + n;
				let roll = kind.most < 4 ? (n + 0.5) / kind.most : (n * 0.61803) % 1;
				let g = 0;
				while (g < kind.shares.length - 1 && roll > kind.shares[g]) roll -= kind.shares[g++];
				this.kind[i] = k;
				this.group[i] = start + g;
				this.size[i] = between(...kind.size) * (k === SILVER && random() < 0.04 ? 1.4 : 1);
				this.pace[i] = kind.pace * between(0.9, 1.12);
				this.depth[i] = between(...(kind.layers?.[g] ?? kind.depth));
				this.tone[i] = random();
				this.lag[i] = random();
				this.phase[i] = this.drift[i] = between(0, 9);
			}
		});
		this.main = this.groups.find((g) => g.kind === SILVER);
	}

		/** halfW and halfH: half the size of the water they may use, around (midX, midZ). */
	resize(halfW, halfH, share = 1, midX = 0, midZ = 0) {
		KINDS.forEach((kind, k) => {
			const area = halfW * halfH * 4;
			const fits = area < (kind.needs ?? 0) ? 0 : kind.crowd ? clamp(area * kind.crowd, kind.few, kind.most) : kind.few;
			this.wanted[k] = Math.round(k >= EMBER ? fits * share : fits);
		});
		Object.assign(this, { halfW, halfH, midX, midZ });
		this.cols = max(1, Math.ceil((halfW * 2 + 8) / this.square));
		this.rows = max(1, Math.ceil((halfH * 2 + 8) / this.square));
		this.starts = new Uint16Array(this.cols * this.rows + 2);
	}

	/** How far over an edge, or into the words, and which way is out. */
	wall(x, z, pad) {
		const { words, out } = this;
		const dx = x - this.midX;
		const dz = z - this.midZ;
		out.x = min(0, this.halfW - pad - dx) - min(0, this.halfW - pad + dx);
		out.z = min(0, this.halfH - pad - dz) - min(0, this.halfH - pad + dz);
		for (let r = 0; r < words.length; r += 4) {
			const left = x - words[r] + pad;
			const up = z - words[r + 1] + pad;
			const right = words[r + 2] + pad - x;
			const down = words[r + 3] + pad - z;
			if (left < 0 || up < 0 || right < 0 || down < 0) continue;
			if (min(left, right) < min(up, down)) out.x += x > this.midX && words[r] > this.midX ? -left : right;
			else out.z += words[r + 1] > this.midZ ? -up : down;
		}
		return out;
	}

	scatter() {
		for (let k = 0; k < KINDS.length; k++) this.live[k] = this.wanted[k];
		for (const g of this.groups) {
			for (let tries = 0; tries < 60; tries++) {
				g.x = this.midX + between(-0.8, 0.8) * this.halfW;
				g.z = this.midZ + between(-0.8, 0.8) * this.halfH;
				const crowded = this.groups.some((o) => o !== g && o.kind >= EMBER && length(o.x - g.x, o.z - g.z) < 6);
				if (!crowded && length(g.x - this.boat.x, g.z - this.boat.z) > 5) break;
			}
			g.heading = atan2(this.midZ - g.z, this.midX - g.x) + between(-1, 1);
			for (let n = 0; n < (g.long + 2) * 10; n++) this.lead(g, 1 / 20);
		}
		for (let i = 0; i < this.total; i++) this.join(i);
	}

	join(i) {
		const g = this.groups[this.group[i]];
		const back = (this.lag[i] * g.long) | 0;
		const a = (g.head - back) & (TRAIL - 1);
		const b = (a - 1) & (TRAIL - 1);
		const heading = g.long ? atan2(g.trailZ[a] - g.trailZ[b], g.trailX[a] - g.trailX[b]) : g.heading;
		const side = g.long ? between(-1.8, 1.8) : 0;
		this.x[i] = this.wasX[i] = (g.long ? g.trailX[a] : g.x) - sin(heading) * side;
		this.z[i] = this.wasZ[i] = (g.long ? g.trailZ[a] : g.z) + cos(heading) * side;
		this.heading[i] = this.wasHeading[i] = heading;
		this.vx[i] = cos(heading) * this.pace[i];
		this.vz[i] = sin(heading) * this.pace[i];
	}

	/** New ones rise from the deep, and spare ones sink. */
	recruit(k, dt) {
		const { live, wanted, up } = this;
		for (let n = 0; n < 12 && live[k] < wanted[k]; n++) {
			const i = this.first[k] + live[k]++;
			this.join(i);
			this.fear[i] = this.glow[i] = up[i] = 0;
		}
		const first = this.first[k];
		for (let i = first, last = i + live[k]; i < last; i++)
			up[i] = i < first + wanted[k] ? min(1, up[i] + dt * 0.9) : up[i] - dt * 0.9;
		while (live[k] > wanted[k] && up[first + live[k] - 1] <= 0 && this.caught !== first + live[k] - 1) live[k]--;
	}

	sink() {
		for (let i = 0; i < this.total; i++) this.up[i] = -0.1 * length(this.x[i] - this.boat.x, this.z[i] - this.boat.z);
	}

	remember() {
		this.wasX.set(this.x);
		this.wasZ.set(this.z);
		this.wasHeading.set(this.heading);
		this.wasPhase.set(this.phase);
	}

	step(dt) {
		this.clock += dt;
		this.turns ^= 1;
		for (let k = 0; k < KINDS.length; k++) this.recruit(k, dt);
		for (let g = 0; g < this.groups.length; g++) this.lead(this.groups[g], dt);
		this.sort();
		for (let k = 0; k < KINDS.length; k++) this.think(k, dt);
		this.keepClear();
		this.hunt(dt);
		for (let k = 0; k < KINDS.length; k++) this.move(k, dt);
	}

	// --- Leaders ---

	lead(g, dt) {
		const kind = KINDS[g.kind];
		if ((g.whim -= dt) < 0) {
			g.whim = between(1.5, 4.5);
			g.veer = between(-kind.veer, kind.veer);
		}
		const look = 1 + kind.pace;
		const edge = min(kind.margin, this.halfW * 0.36, this.halfH * 0.36);
		const wall = this.wall(g.x + cos(g.heading) * look, g.z + sin(g.heading) * look, edge);
		let ax = wall.x * 1.2;
		let az = wall.z * 1.2;
		const bx = g.x - this.boat.x;
		const bz = g.z - this.boat.z;
		const bd = length(bx, bz) || 1;
		const berth = min(5, min(this.halfW, this.halfH) * 0.6);
		const pull = max(0, berth - bd) * 0.6 - (g === this.main ? clamp(bd - berth - 1.5, 0, 4) * 0.22 : 0);
		ax += (bx / bd) * pull;
		az += (bz / bd) * pull;
		for (let n = 0; n < this.groups.length; n++) {
			const o = this.groups[n];
			if (o === g || o === g.mate || o.mate === g || (g.kind === SILVER && o.kind === SILVER && g.until < 0 && o.until < 0)) continue;
			const dx = g.x - o.x;
			const dz = g.z - o.z;
			const d = length(dx, dz);
			if (d > 0 && d < 5.5) {
				ax += (dx / d) * (5.5 - d) * 0.3;
				az += (dz / d) * (5.5 - d) * 0.3;
			}
		}
		if (g.long) {
			let cx = 0, cz = 0;
			for (let k = PIKE + 2; k < KINDS.length; k++) {
				if (k === g.kind) continue;
				for (let i = this.first[k], last = i + this.live[k]; i < last; i += 3) {
					const dx = g.x + cos(g.heading) * 1.5 - this.x[i];
					const dz = g.z + sin(g.heading) * 1.5 - this.z[i];
					const d2 = dx * dx + dz * dz;
					if (d2 > 16) continue;
					const d = sqrt(d2) + 0.1;
					cx += (dx / d) * (1 - d / 4.1);
					cz += (dz / d) * (1 - d / 4.1);
				}
			}
			const crowd = length(cx, cz);
			if (crowd > 0.1) {
				ax += (cx / crowd) * min(2.2, crowd * 0.25);
				az += (cz / crowd) * min(2.2, crowd * 0.25);
			}
		}
		let pace = kind.pace * 0.94;
		if (g.kind === SILVER) pace *= this.meet(g, dt);
		ax += this.meetX;
		az += this.meetZ;
		if (g.flee > 0) {
			g.flee -= dt;
			const d = length(g.x - this.worryX, g.z - this.worryZ) || 1;
			ax += ((g.x - this.worryX) / d) * 1.5;
			az += ((g.z - this.worryZ) / d) * 1.5;
			pace *= 1.5;
		}
		let steer = g.veer;
		const push = length(ax, az);
		if (push > 0.02) steer = clamp(wrap(atan2(az, ax) - g.heading) * 1.6, -1, 1) * (0.9 + min(1.6, push));
		g.heading += steer * min(1, 0.35 + kind.pace * 0.5) * dt;
		g.x += cos(g.heading) * pace * dt;
		g.z += sin(g.heading) * pace * dt;
		if (length(g.x - g.trailX[g.head], g.z - g.trailZ[g.head]) >= GAP) {
			g.head = (g.head + 1) & (TRAIL - 1);
			g.trailX[g.head] = g.x;
			g.trailZ[g.head] = g.z;
		}
	}

	/** Two silver schools join for a while, and part. */
	meet(g, dt) {
		this.meetX = this.meetZ = 0;
		g.until -= dt;
		if (g.mate) {
			const o = g.mate;
			if (g.until < 0) {
				this.divide(g, o);
				return 1;
			}
			const x = o.x - sin(o.heading) * 1.7 * g.side - g.x;
			const z = o.z + cos(o.heading) * 1.7 * g.side - g.z;
			const ahead = x * cos(o.heading) + z * sin(o.heading);
			this.meetX = x * 0.6 + cos(o.heading) * 1.2;
			this.meetZ = z * 0.6 + sin(o.heading) * 1.2;
			return clamp(1 + ahead * 0.35, 0.6, 1.5);
		}
		if (g.until > 0) return 1;
		for (let n = 0; n < this.groups.length; n++) {
			const o = this.groups[n];
			if (o === g || o.kind !== SILVER || o.mate || o.until > 0 || o.led) continue;
			const dx = o.x - g.x;
			const dz = o.z - g.z;
			const d = length(dx, dz);
			if (d > 9) continue;
			this.meetX = (dx / d) * 0.7;
			this.meetZ = (dz / d) * 0.7;
			if (d < 3.4) {
				g.mate = o;
				o.led = g;
				g.side = sin(o.heading) * dx - cos(o.heading) * dz > 0 ? 1 : -1;
				g.until = between(9, 18);
			}
			break;
		}
		return 1;
	}

	divide(g, o) {
		const a = this.groups.indexOf(g);
		const b = this.groups.indexOf(o);
		const c = cos(o.heading);
		const s = sin(o.heading);
		const across = (i) => ((this.z[i] - o.z) * c - (this.x[i] - o.x) * s) * g.side;
		const members = [];
		let mine = 0;
		for (let i = this.first[SILVER], last = i + this.live[SILVER]; i < last; i++) {
			if (this.group[i] === a) mine++;
			if (this.group[i] === a || this.group[i] === b) members.push(i);
		}
		members.sort((i, j) => across(j) - across(i));
		members.forEach((i, n) => this.enlist(i, n < mine ? a : b));
		g.mate = o.led = null;
		g.until = between(10, 22);
		o.until = between(10, 22);
		g.heading += 0.8 * g.side;
		o.heading -= 0.5 * g.side;
	}

	enlist(i, n) {
		this.group[i] = n;
		const g = this.groups[n];
		let least = Infinity;
		for (let back = 0; back < g.long; back++) {
			const at = (g.head - back) & (TRAIL - 1);
			const d = (g.trailX[at] - this.x[i]) ** 2 + (g.trailZ[at] - this.z[i]) ** 2;
			if (d < least) {
				least = d;
				this.lag[i] = (back + 0.5) / g.long;
			}
		}
	}

	// --- The grid ---

	column(x) { return clamp(((x - this.midX + this.halfW + 4) / this.square) | 0, 0, this.cols - 1); }
	row(z) { return clamp(((z - this.midZ + this.halfH + 4) / this.square) | 0, 0, this.rows - 1); }

	/** A counting sort: square c holds order[starts[c]] up to order[starts[c + 1]]. */
	sort() {
		const { starts, cell, order, x, z } = this;
		starts.fill(0);
		let n = 0;
		for (let k = 0; k < KINDS.length; k++)
			for (let i = this.first[k], end = i + this.live[k]; i < end; i++) {
				starts[(cell[i] = this.column(x[i]) + this.row(z[i]) * this.cols)]++;
				n++;
			}
		for (let c = 0, sum = 0; c < starts.length; c++) starts[c] = sum += starts[c];
		for (let k = KINDS.length - 1; k >= 0; k--)
			for (let i = this.first[k] + this.live[k] - 1; i >= this.first[k]; i--) order[--starts[cell[i]]] = i;
		this.sorted = n;
	}

	// --- The rules ---

	think(k, dt) {
		const kind = KINDS[k];
		const { x, z, vx, vz, ax, az, fear, since, depth, nudgeX, nudgeZ, order, starts, cell, cols, rows, giant } = this;
		const { room, apart, match, together, stray } = kind;
		const see = SIGHT * SIGHT;
		const roomy = room * room;
		const ease = min(0.3, dt * 9);
		const first = this.first[k];
		for (let i = first, last = i + this.live[k]; i < last; i++) {
			since[i] += dt;
			if (i === this.caught) continue;
			const guest = this.guest[i];
			// Half of them look round in one step and half in the next.
			if (apart && !guest && (i & 1) === this.turns) {
				ax[i] = this.wishX[i];
				az[i] = this.wishZ[i];
				continue;
			}
			const px = x[i];
			const pz = z[i];
			const hx = cos(this.heading[i]);
			const hz = sin(this.heading[i]);
			const scared = fear[i];
			let wantX = 0;
			let wantZ = 0;

			if (apart) {
				let awayX = 0, awayZ = 0, tightX = 0, tightZ = 0, sumVX = 0, sumVZ = 0, sumX = 0, sumZ = 0, seen = 0, panic = 0, from2 = -1;
				const col = cell[i] % cols;
				const row = (cell[i] / cols) | 0;
				for (let r = max(0, row - 1), r1 = min(rows - 1, row + 1); r <= r1; r++) {
					const from = starts[max(0, col - 1) + r * cols];
					const to = starts[min(cols - 1, col + 1) + r * cols + 1];
					for (let m = from; m < to; m++) {
						const j = order[m];
						const dx = px - x[j];
						const dz = pz - z[j];
						const d2 = dx * dx + dz * dz;
						if (d2 > see || j === i) continue;
						const own = j >= first && j < last;
						if (d2 < roomy || !own) {
							const d = sqrt(d2) + 1e-4;
							if (own) {
								const push = ((1 - d / room) / d) * (1.2 - min(0.7, abs(depth[i] - depth[j]) * 1.5));
								awayX += dx * push;
								awayZ += dz * push;
							} else if (j >= this.first[PIKE + 2]) {
								const push = ((1 - d / SIGHT) / d) * 1.3;
								awayX += dx * push;
								awayZ += dz * push;
							}
							if (d < TIGHT) {
								tightX += (dx / d) * (TIGHT - d);
								tightZ += (dz / d) * (TIGHT - d);
							}
						}
						if (!own) continue;
						const front = -(dx * hx + dz * hz);
						if (front < 0 && front * front > 0.6 * d2 && d2 > FEEL * FEEL) continue;
						sumVX += vx[j];
						sumVZ += vz[j];
						sumX += x[j];
						sumZ += z[j];
						seen++;
						if (since[j] > 0.04 && since[j] < 0.2 && fear[j] > panic) {
							panic = fear[j];
							from2 = j;
						}
					}
				}
				nudgeX[i] = clamp(tightX * ease, -0.05, 0.05);
				nudgeZ[i] = clamp(tightZ * ease, -0.05, 0.05);
				wantX = awayX * apart;
				wantZ = awayZ * apart;
				if (seen && !guest) {
					const gather = together * (1 - scared);
					wantX += (sumVX / seen - vx[i]) * match + (sumX / seen - px) * gather;
					wantZ += (sumVZ / seen - vz[i]) * match + (sumZ / seen - pz) * gather;
				}
				// Alarm passes from fish to fish, each a little less sure.
				if (panic > 0.22 && since[i] > 1.2) this.startle(i, panic * 0.86, this.escape[from2]);
			}

			if (guest) {
				ax[i] = wantX * 0.5 + (this.goX[i] - vx[i]) * 4;
				az[i] = wantZ * 0.5 + (this.goZ[i] - vz[i]) * 4;
				this.pace[i] = max(0.15, length(this.goX[i], this.goZ[i]));
				continue;
			}
			const g = this.groups[this.group[i]];
			const at = (g.head - ((this.lag[i] * g.long) | 0)) & (TRAIL - 1);
			const lx = (g.long ? g.trailX[at] : g.x) - px;
			const lz = (g.long ? g.trailZ[at] : g.z) - pz;
			const ld = length(lx, lz) || 1;
			const ahead = clamp(-(lx * vx[i] + lz * vz[i]) / (ld * kind.pace), 0, 1) * clamp((7 - ld) / 3, 0, 1);
			let call = clamp((ld - (g.long ? 0.9 : 0.1)) * 0.75, 0, 3.6) * (1 - scared * 0.85) * (1 - ahead * 0.92);
			if (giant.active) call *= clamp((length(px - giant.x, pz - giant.z) - 4) / 5, 0.1, 1);
			const bend = sin(this.drift[i] + this.clock * (0.5 + depth[i] * 0.5)) * stray * 0.6;
			ax[i] = this.wishX[i] = wantX + (lx / ld) * call - vz[i] * bend;
			az[i] = this.wishZ[i] = wantZ + (lz / ld) * call + vx[i] * bend;
			this.pace[i] += (kind.pace * (0.9 + 0.22 * this.tone[i]) * (1 - ahead * 0.4 + clamp((ld - 1.5) * 0.12, 0, 0.6) * (1 - ahead)) - this.pace[i]) * 0.5;
		}
	}

	keepClear() {
		const { boat, giant } = this;
		this.part(boat.x, boat.z, -boat.angle, 1.3, 2.1, 18, 0, KINDS.length);
		if (giant.active) this.part(giant.x, giant.z, giant.heading, giant.half, giant.reach, 15, 0.5, KINDS.length);
		for (let k = 0; k < EMBER; k++) {
			const kind = KINDS[k];
			for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
				const strike = k === PIKE && this.pike.mood === 'strike';
				this.part(this.x[i], this.z[i], this.heading[i], this.size[i] * 0.4, strike ? 3 : kind.clear, strike ? 26 : kind.push, strike ? 1 : kind.alarm, k);
			}
		}
	}

	part(cx, cz, angle, half, reach, force, alarm, who) {
		const { x, z, ax, az, fear, order, starts, cols } = this;
		const c = cos(angle);
		const s = sin(angle);
		const far = half + reach;
		for (let row = this.row(cz - far), r1 = this.row(cz + far); row <= r1; row++) {
			const from = starts[this.column(cx - far) + row * cols];
			const to = starts[this.column(cx + far) + row * cols + 1];
			for (let m = from; m < to; m++) {
				const j = order[m];
				if (this.kind[j] === who) continue;
				const dx = x[j] - cx;
				const dz = z[j] - cz;
				const along = clamp(dx * c + dz * s, -half, half);
				const ox = dx - along * c;
				const oz = dz - along * s;
				const d = sqrt(ox * ox + oz * oz) || 1;
				if (d >= reach) continue;
				const near = 1 - d / reach;
				ax[j] += (ox / d) * near * force;
				az[j] += (oz / d) * near * force;
				if (near * alarm > fear[j]) fear[j] = near * alarm;
			}
		}
	}

	startle(i, how, way) {
		this.fear[i] = max(this.fear[i], how);
		this.since[i] = 0;
		// Nobody bolts at a wall.
		const { x, z } = this.wall(this.x[i] + cos(way) * 3, this.z[i] + sin(way) * 3, 0.8);
		this.escape[i] = atan2(z ? Math.sign(z) * abs(sin(way)) : sin(way), x ? Math.sign(x) * abs(cos(way)) : cos(way)) + between(-0.35, 0.35);
	}

	/** One on the hook: its mouth is where the lure is. Returns how far its mouth is from its middle. */
	hang(i, p) {
		const reach = (this.size[i] + this.glow[i] * KINDS[this.kind[i]].lift) * NOSE_AT;
		this.x[i] = p[0] - cos(this.heading[i]) * reach;
		this.z[i] = p[2] - sin(this.heading[i]) * reach;
		return reach;
	}

	free(i, away) {
		this.startle(i, 0.75, away);
		this.vx[i] = cos(this.heading[i]) * 1.2;
		this.vz[i] = sin(this.heading[i]) * 1.2;
	}

	scare(cx, cz, reach) {
		for (let k = 0; k < KINDS.length; k++) {
			const near = reach * KINDS[k].shy;
			if (!near) continue;
			for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
				const dx = this.x[i] - cx;
				const dz = this.z[i] - cz;
				const d = length(dx, dz);
				if (d < near && i !== this.caught) this.startle(i, 0.45 + 0.55 * (1 - d / near), atan2(dz, dx));
			}
		}
	}

	alarm(i) {
		this.worryX = this.x[i];
		this.worryZ = this.z[i];
		const g = this.groups[this.group[i]];
		if (g.long) g.flee = 3;
		for (let k = 0; k < KINDS.length; k++) {
			const near = 1.5 * min(1, KINDS[k].shy * 2);
			for (let j = this.first[k], last = j + this.live[k]; near && j < last; j++) {
				const dx = this.x[j] - this.x[i];
				const dz = this.z[j] - this.z[i];
				const d = length(dx, dz);
				if (d < near && j !== i && this.since[j] > 1.2) this.startle(j, 0.6 - d * 0.2, atan2(dz, dx));
			}
		}
	}

	// --- The pike ---

	hunt(dt) {
		const p = this.pike;
		const i = this.first[PIKE];
		if (i === this.caught || this.guest[i]) {
			p.mood = 'lurk';
			return;
		}
		if ((p.wait -= dt) > 0) {
			return;
		}
		if (p.mood === 'lurk') {
			const prey = this.nearest(SILVER, this.x[i], this.z[i]);
			const d = prey < 0 ? 99 : length(this.x[prey] - this.x[i], this.z[prey] - this.z[i]);
			p.wait = 1;
			if (d > 7) return;
			p.heading = atan2(this.z[prey] + this.vz[prey] * 0.5 - this.z[i], this.x[prey] + this.vx[prey] * 0.5 - this.x[i]);
			p.mood = 'aim';
			p.wait = 0.45;
		} else if (p.mood === 'aim') {
			p.mood = 'strike';
			p.wait = 0.5;
		} else {
			p.mood = 'lurk';
			p.wait = between(7, 15);
			const g = this.groups[this.group[i]];
			g.x = this.x[i] + cos(p.heading) * 2;
			g.z = this.z[i] + sin(p.heading) * 2;
			g.heading = p.heading;
		}
	}

	nearest(k, cx, cz) {
		let best = -1;
		let least = Infinity;
		for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
			const d = (this.x[i] - cx) ** 2 + (this.z[i] - cz) ** 2;
			if (d < least) {
				least = d;
				best = i;
			}
		}
		return best;
	}

	// --- Moving ---

	move(k, dt) {
		const kind = KINDS[k];
		const { x, z, vx, vz, ax, az, fear, heading } = this;
		for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
			if (i === this.caught) continue;
			const guest = this.guest[i];
			const striking = guest === STRIKING;
			const darting = striking || (k === PIKE && this.pike.mood === 'strike');
			const px = x[i];
			const pz = z[i];
			let fx = ax[i];
			let fz = az[i];
			const wall = this.wall(px, pz, 0.9);
			const wx = wall.x * 9;
			const wz = wall.z * 9;
			fx += wx;
			fz += wz;

			// It can only go the way it points: a push from the side turns it, one from behind hurries it.
			const scared = fear[i];
			const fresh = this.since[i] < 0.3 && scared > 0.2;
			const hx = cos(heading[i]);
			const hz = sin(heading[i]);
			let speed = length(vx[i], vz[i]);
			let turn;
			const able = kind.nimble * (fresh || darting ? 2.4 : 1 + scared * 0.5);
			if (fresh) turn = clamp(wrap(this.escape[i] - heading[i]) * 12, -able, able);
			else if (k === PIKE && this.pike.mood !== 'lurk') turn = clamp(wrap(this.pike.heading - heading[i]) * 8, -able * 2, able * 2);
			else if (striking) turn = clamp(wrap(atan2(this.goZ[i], this.goX[i]) - heading[i]) * 10, -able, able);
			else turn = clamp((fz * hx - fx * hz) / max(0.5, speed), -able, able);
			// A wall straight ahead turns it too.
			const facing = -(wx * hx + wz * hz);
			if (facing > 0) turn = clamp(turn + (wz * hx - wx * hz < 0 ? -facing : facing) / max(0.5, speed), -able, able);
			const was = this.turn[i];
			this.turn[i] = was + (turn - was) * min(1, dt * (fresh ? 22 : 10));
			heading[i] += this.turn[i] * dt;

			const { breath, beating, stroke } = this;
			const push = clamp((fx * hx + fz * hz) * 0.06, -0.45, 0.5);
			const want = darting ? (k === PIKE ? 9 : 4.5) : this.pace[i] * (1 + push + (guest ? 0 : scared * 2.1 * breath[i]));
			breath[i] = clamp(breath[i] + dt * (speed > kind.pace * 1.5 ? -0.4 : 0.2), 0.3, 1);
			// A few quick beats, then a glide.
			if (speed < want * 0.9) beating[i] = 1;
			else if (speed > want * 1.1) beating[i] = 0;
			speed = beating[i] ? min(speed + (kind.grip * 0.5 + scared * 14 + (darting ? 60 : 0)) * dt, want * 1.2) : speed * (1 - (speed > want * 1.3 ? 1.6 : 0.5) * dt);
			speed = min(speed, darting ? 9 : 7);
			stroke[i] += ((beating[i] ? 1 : 0.18) - stroke[i]) * min(1, dt * 9);

			vx[i] = cos(heading[i]) * speed;
			vz[i] = sin(heading[i]) * speed;
			x[i] = px + vx[i] * dt + this.nudgeX[i];
			z[i] = pz + vz[i] * dt + this.nudgeZ[i];
			fear[i] = max(0, scared - dt * (0.3 + scared * 0.35));
			this.phase[i] += dt * (kind.beat[0] + speed * kind.beat[1]) * (0.35 + stroke[i] * 0.75);
			this.glow[i] = max(0, this.glow[i] - dt * 1.4);
		}
	}
}

// --- Something very large, far below ---

const SORTS = [
	{ name: 'sturgeon', length: 8, half: 3.6, reach: 2.6, pace: 1.75, beat: 1.15 },
	{ name: 'great ray', length: 7, half: 1.2, reach: 3.4, pace: 1.6, beat: 1.25 },
];

export class Giant {
	constructor() {
		Object.assign(this, { active: false, clock: 0, next: between(16, 30), sort: +(random() < 0.5) });
	}

	rise(halfW, halfH, boat, near) {
		this.sort = 1 - this.sort; // the other one, each time
		Object.assign(this, SORTS[this.sort]);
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
		this.z = this.wasZ = tall ? side * (halfH + out) : max(-halfH, min(halfH, tz + between(-0.5, 0.5) * halfH));
		this.heading = this.wasHeading = atan2(tz - this.z, tx - this.x);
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
		this.turn = this.veer + sin(this.clock * 0.35) * 0.035;
		this.heading += this.turn * dt;
		const speed = this.pace * (1 + sin(this.clock * this.beat) * 0.1);
		this.x += cos(this.heading) * speed * dt;
		this.z += sin(this.heading) * speed * dt;
		const gone = this.length * 0.65;
		if (this.clock > 6 && (abs(this.x) > halfW + gone || abs(this.z) > halfH + gone)) {
			this.active = false;
			this.next = between(6, 55);
		}
	}
}
