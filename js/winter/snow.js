// The snow: a grid of how deep it lies, and what a brush does to it.
//
// Nothing is painted out. A stroke pushes snow along and to the sides, and what is taken from
// one square is put down in another, so it piles up in front of the brush and along the edges.
// Where a pile is steeper than snow can stand, it slides. There is no drawing here, so
// tools/check.mjs can run it on its own.

import { clamp } from '../common.js';

const { ceil, cos, exp, floor, max, min, round, sin, sqrt } = Math;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const STEEP = 0.78; // the steepest slope that stays put
const WIND = [7, 5]; // where drifting snow comes from: this far up and to the left, in squares
const BLOCK = 8; // squares to one square of the rough map of where the ice is clear
const PACK = 0.955; // pushed snow packs down a little with each push

// Chance, written down once: looking it up is much quicker than working it out.
const TABLE = Float32Array.from({ length: 4096 }, (_, i) => { const v = sin(i * 127.1 + 74.7) * 43758.5453; return (v - floor(v)) * 2 - 1; });

/** Smooth noise, about -1 to 1. */
export function noise(x, y, seed = 0) {
	const i = floor(x), j = floor(y);
	const u = x - i, v = y - j;
	const p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v);
	const o = i + j * 641 + seed * 1597;
	return (TABLE[o & 4095] * (1 - p) + TABLE[(o + 1) & 4095] * p) * (1 - q) + (TABLE[(o + 641) & 4095] * (1 - p) + TABLE[(o + 642) & 4095] * p) * q;
}

export class Snow {
	constructor(width, height) {
		this.cell = max(2, sqrt((width * height) / 480000));
		const cols = (this.cols = ceil(width / this.cell) + 1);
		const rows = (this.rows = ceil(height / this.cell) + 1);
		this.deep = new Float32Array(cols * rows);
		this.rest = new Float32Array(cols * rows); // what it drifts back to
		this.lump = new Float32Array(cols * rows); // snow is not even: it comes away and lands in clumps
		this.free = new Float32Array(cols * rows); // 1 where it may move, 0 under words
		this.across = ceil(cols / BLOCK);
		this.down = ceil(rows / BLOCK);
		this.clear = new Float32Array(this.across * this.down);
		this.held = new Float32Array(130 * 130); // snow in the air while it is being moved
		this.changed = []; // boxes that the graphics card has not seen yet
		this.loose = null; // where it may still be sliding
		this.row = 0;
		this.lost = 0; // packed down, melted, or pushed off the edge: kept so that the sums can be checked
		let n = 7;
		this.chance = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
	}

	/** The first snow. In pieces, because it is a lot of work: go on until there are no more.
	 * words: boxes [left, top, right, bottom] that the brush must leave alone. */
	*fall(words = []) {
		const { cell, cols, rows } = this;
		for (let j = 0, o = 0; j < rows; j++) {
			if (j % 16 === 0) yield;
			for (let i = 0; i < cols; i++, o++) {
				const x = i * cell, y = j * cell;
				let free = 1, calm = 1;
				for (const [l, t, r, b] of words) {
					const dx = max(l - x, 0, x - r), dy = max(t - y, 0, y - b);
					const d = sqrt(dx * dx + dy * dy);
					free = min(free, ease(14, 50, d + noise(x / 34, y / 34, 4) * 9));
					calm = min(calm, ease(0, 230, d));
				}
				// Long low drifts, and the small ridges that wind leaves across them.
				const a = x * 0.8 + y * 0.6, b = y * 0.8 - x * 0.6;
				const drift = noise(a / 260, b / 170, 1) * 2.3 + noise(a / 90, b / 60, 2) * 0.8;
				const ridge = noise(a / 30, b / 120, 3) * 0.4;
				this.free[o] = free;
				this.deep[o] = this.rest[o] = max(2.6, 5 + (drift + ridge) * (0.25 + calm * 0.75) * 0.8);
				this.lump[o] = noise(i / 5.5, j / 5.5, 6) * 0.55 + noise(i / 2.3, j / 2.3, 7) * 0.35 + noise(i / 13, j / 13, 8) * 0.4;
			}
		}
		this.mark(0, 0, cols, rows);
	}

	get total() { let sum = 0; for (const v of this.deep) sum += v; return sum; }

	at(x, y) {
		const i = clamp(round(x / this.cell), 0, this.cols - 1), j = clamp(round(y / this.cell), 0, this.rows - 1);
		return this.deep[j * this.cols + i];
	}

	mark(i0, j0, i1, j1) {
		i0 = clamp(floor(i0), 0, this.cols); j0 = clamp(floor(j0), 0, this.rows);
		i1 = clamp(ceil(i1), 0, this.cols); j1 = clamp(ceil(j1), 0, this.rows);
		if (i1 > i0 && j1 > j0) this.changed.push([i0, j0, i1, j1]);
	}

	loosen(i0, j0, i1, j1) {
		const l = this.loose;
		this.loose = l ? [min(l[0], i0), min(l[1], j0), max(l[2], i1), max(l[3], j1), 26] : [i0, j0, i1, j1, 26];
	}

	put(i, j, amount) {
		i = round(i); j = round(j);
		if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) { this.lost += amount; return; }
		const o = j * this.cols + i;
		const stays = amount * this.free[o] * clamp(0.86 + this.lump[o] * 0.75, 0.1, 1.5);
		this.deep[o] += stays;
		this.lost += amount - stays;
	}

	/**
	 * Lift what is in a circle, then put each square's worth down somewhere else.
	 * keep(q, i, j): how much to leave there. where(i, j, q): where the rest goes, from the middle.
	 */
	shift(x, y, r, keep, where) {
		const { cell, cols, rows, deep, free, held } = this;
		const ci = x / cell, cj = y / cell, n = min(64, r / cell);
		const i0 = max(0, ceil(ci - n)), i1 = min(cols - 1, floor(ci + n));
		const j0 = max(0, ceil(cj - n)), j1 = min(rows - 1, floor(cj + n));
		if (i1 < i0 || j1 < j0) return;
		const wide = i1 - i0 + 1;
		for (let j = j0; j <= j1; j++)
			for (let i = i0; i <= i1; i++) {
				const o = j * cols + i, h = (j - j0) * wide + i - i0;
				const di = i - ci, dj = j - cj;
				const q = sqrt(di * di + dj * dj) / n;
				const take = q < 1 ? max(0, deep[o] - keep(q + this.lump[o] * 0.13 * q, di, dj, deep[o])) * free[o] : 0;
				held[h] = take;
				deep[o] -= take;
			}
		for (let j = j0; j <= j1; j++)
			for (let i = i0; i <= i1; i++) {
				const amount = held[(j - j0) * wide + i - i0];
				if (amount < 1e-4) continue;
				const [di, dj] = where(i - ci, j - cj, n);
				this.lost += amount * (1 - PACK);
				this.put(ci + di, cj + dj, amount * PACK);
			}
		const pad = 9;
		this.mark(i0 - pad, j0 - pad, i1 + pad, j1 + pad);
		this.loosen(i0 - pad, j0 - pad, i1 + pad, j1 + pad);
	}

	/** One stroke of the brush, from one point to the next. */
	brush(x0, y0, x1, y1, r) {
		const dx = x1 - x0, dy = y1 - y0;
		const far = sqrt(dx * dx + dy * dy);
		if (far < 0.5) return;
		const steps = ceil(far / (r * 0.2));
		const ux = dx / far, uy = dy / far;
		const pace = far / steps / this.cell;
		for (let s = 1; s <= steps; s++) {
			const x = x0 + (dx * s) / steps, y = y0 + (dy * s) / steps;
			// Bristles are uneven, so a first pass leaves thin lines of snow. A second gets most of them.
			const keep = (q, i, j, h) => {
				const v = i * -uy + j * ux;
				const line = max(0, noise(v * 0.75, 3.7, 9) - 0.12) * 1.9 + max(0, noise(v * 0.23, 8.1, 5)) * 0.35;
				const lift = 1 - ease(0.76, 0.98, q);
				return h - max(0, h - line) * lift * 0.85;
			};
			const where = (i, j) => {
				const v = i * -uy + j * ux;
				const out = pace * (0.42 + this.chance() * 0.75) * (v < 0 ? -1 : 1);
				const on = pace * (0.75 + this.chance() * 0.55);
				return [i + ux * on - uy * out, j + uy * on + ux * out];
			};
			this.shift(x, y, r, keep, where);
		}
	}

	/** Push it outward from a point, as the shavings are when a hole is cut. */
	spread(x, y, r) {
		this.shift(x, y, r, (q, i, j, h) => h * ease(0.86, 1, q), (i, j, n) => {
			const d = sqrt(i * i + j * j) || 1;
			const to = (n * (0.97 + this.chance() * 0.22)) / d;
			return [i * to, j * to];
		});
	}

	/** Ice shavings, heaped round a new hole. */
	shavings(x, y, r, amount, many = 240) {
		for (let k = 0; k < many; k++) {
			const a = this.chance() * 6.2832;
			const far = r * (1.12 + (this.chance() + this.chance()) * 0.36 * (1 + 0.45 * sin(a * 2 + x)));
			this.put((x + cos(a) * far) / this.cell, (y + sin(a) * far) / this.cell, amount * (0.4 + this.chance()));
		}
		const n = (r * 2.4) / this.cell;
		this.mark(x / this.cell - n, y / this.cell - n, x / this.cell + n, y / this.cell + n);
		this.loosen(x / this.cell - n, y / this.cell - n, x / this.cell + n, y / this.cell + n);
	}

	/** A boot: snow is pressed down, and a little comes up round the edge. */
	press(x, y, heading, long, wide) {
		const { cell, cols, rows, deep, free } = this;
		const c = cos(heading), s = sin(heading), n = ceil((long * 1.6) / cell);
		const ci = round(x / cell), cj = round(y / cell);
		for (let j = max(0, cj - n); j <= min(rows - 1, cj + n); j++)
			for (let i = max(0, ci - n); i <= min(cols - 1, ci + n); i++) {
				const dx = i * cell - x, dy = j * cell - y;
				const a = (dx * c + dy * s) / long;
				const waist = wide * (1 - 0.22 * exp(-((a + 0.15) ** 2) * 18)) * (a < -0.2 ? 0.86 : 1);
				const b = (dy * c - dx * s) / waist;
				const q = (Math.abs(a) ** 2.7 + Math.abs(b) ** 2.7) ** 0.37;
				const o = j * cols + i;
				if (free[o] < 0.5 || deep[o] < 0.4) continue;
				const down = 1 - ease(0.8, 1.05, q);
				const tread = 0.35 * (sin(a * 19) > 0.3 ? 1 : 0);
				const before = deep[o];
				deep[o] += (min(deep[o], 1.9 + tread) - deep[o]) * down;
				deep[o] += 0.9 * ease(0.95, 1.12, q) * (1 - ease(1.12, 1.5, q));
				this.lost += before - deep[o];
			}
		this.mark(ci - n, cj - n, ci + n + 1, cj + n + 1);
	}

	/** Let steep places slide, wherever snow has just been moved. */
	settle() {
		const l = this.loose;
		if (!l) return;
		const { cols, rows, deep, free } = this;
		const i0 = clamp(floor(l[0]), 1, cols - 2), j0 = clamp(floor(l[1]), 1, rows - 2);
		const i1 = clamp(ceil(l[2]), 1, cols - 2), j1 = clamp(ceil(l[3]), 1, rows - 2);
		const most = STEEP * this.cell;
		const beside = [1, cols, -1, -cols, cols + 1, cols - 1, -cols - 1, -cols + 1];
		for (let j = j0; j <= j1; j++)
			for (let i = i0; i <= i1; i++) {
				const o = j * cols + i;
				if (deep[o] < most || free[o] === 0) continue;
				for (let k = 0; k < 8; k++) {
					const p = o + beside[k];
					const over = (deep[o] - deep[p] - (k < 4 ? most : most * 1.414)) * 0.15;
					if (over > 0) { const goes = over * min(free[o], free[p]); deep[o] -= goes; deep[p] += goes; }
				}
			}
		this.mark(i0 - 1, j0 - 1, i1 + 2, j1 + 2);
		if (--l[4] <= 0) this.loose = null;
	}

	/** Snow drifts back, a strip at a time, from the side the wind is on. */
	drift(dt, all = false) {
		const { cols, rows, deep, rest } = this;
		const strip = all ? rows : ceil(rows / 45);
		const passed = (dt * rows) / strip;
		const j0 = this.row, j1 = min(rows, j0 + strip);
		let touched = false;
		for (let j = j0; j < j1; j++)
			for (let i = 0; i < cols; i++) {
				const o = j * cols + i;
				const short = rest[o] - deep[o];
				if (short > 0.004) {
					const from = max(0, j - WIND[1]) * cols + max(0, i - WIND[0]);
					const rate = 0.009 + 0.075 * min(1, deep[from] / 5) ** 2;
					deep[o] += min(short, passed * rate);
					touched = true;
				} else if (short < -0.004) {
					deep[o] += short * min(1, passed * 0.02);
					touched = true;
				}
			}
		if (touched) this.mark(0, j0, cols, j1);
		this.row = j1 >= rows ? 0 : j1;
	}

	/** Keep holes empty: snow pushed into one melts. */
	melt(x, y, r) {
		const { cell, cols, rows, deep } = this;
		const n = ceil(r / cell), ci = round(x / cell), cj = round(y / cell);
		for (let j = max(0, cj - n); j <= min(rows - 1, cj + n); j++)
			for (let i = max(0, ci - n); i <= min(cols - 1, ci + n); i++)
				if ((i * cell - x) ** 2 + (j * cell - y) ** 2 < r * r) { this.lost += deep[j * cols + i]; deep[j * cols + i] = 0; }
		this.mark(ci - n, cj - n, ci + n + 1, cj + n + 1);
	}

	/** Sweep a place clean and flatten the heaps round it, for how the lake looks on arrival. */
	tidy(x, y, wide, tall, angle, most) {
		const { cell, cols, rows, deep, lump } = this;
		const c = cos(angle), s = sin(angle);
		for (let j = 0, o = 0; j < rows; j++)
			for (let i = 0; i < cols; i++, o++) {
				const dx = i * cell - x, dy = j * cell - y;
				const q = sqrt(((dx * c + dy * s) / wide) ** 2 + ((dy * c - dx * s) / tall) ** 2) + lump[o] * 0.05;
				const now = min(deep[o], most + lump[o] * 3, q < 1 ? max(0, lump[o] - 0.5) * 2 : 99);
				this.lost += deep[o] - now;
				deep[o] = now;
			}
	}

	/** Make this the way it lies when nobody has touched it. */
	keepAs() {
		for (let o = 0; o < this.deep.length; o++) if (this.deep[o] < 2.5) this.rest[o] = min(this.rest[o], this.deep[o]);
	}

	/** Bring the rough map of clear ice up to date, for one box of squares. */
	survey([i0, j0, i1, j1]) {
		const { across, down, cols, rows, deep, clear } = this;
		for (let b = floor(j0 / BLOCK); b < min(down, ceil(j1 / BLOCK)); b++)
			for (let a = floor(i0 / BLOCK); a < min(across, ceil(i1 / BLOCK)); a++) {
				let sum = 0, count = 0;
				for (let j = b * BLOCK; j < min(rows, (b + 1) * BLOCK); j += 2)
					for (let i = a * BLOCK; i < min(cols, (a + 1) * BLOCK); i += 2) { sum += 1 - min(1, deep[j * cols + i] / 2.4); count++; }
				clear[b * across + a] = count ? sum / count : 0;
			}
	}

	/** Is the ice clear here? From 0 to 1, roughly. */
	light(x, y) {
		const size = this.cell * BLOCK;
		const a = floor(x / size), b = floor(y / size);
		return a < 0 || b < 0 || a >= this.across || b >= this.down ? 0 : this.clear[b * this.across + a];
	}
}

export { BLOCK };
