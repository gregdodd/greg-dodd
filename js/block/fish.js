// What is different about the block: its size and shape, the fish in it, and the fishing.
// Nothing is drawn here. One unit is about a metre, and the surface is at y = 0.

import { between, clamp, wrap } from '../common.js';
import { Cast, LEADER, LURE, NOSE_AT } from '../fishing.js';

const { PI, abs, atan2, cos, exp, floor, hypot, max, min, sign, sin, sqrt } = Math;

// --- The block: x and z run along the two cut sides that face you ---

// A tall screen gets a narrower, deeper block, so that it fills the page.
export const TALL = globalThis.matchMedia?.('(max-aspect-ratio: 4/5)').matches ?? false;
export const W = TALL ? 2.7 : 3.75; // from the middle to the cut side at +x
export const D = TALL ? 3 : 3.4; // and to the one at +z
export const BASE = TALL ? -7.3 : -4.6; // the underside of the model
export const HOME = TALL ? { x: -0.72, z: -1.4 } : { x: -1.4, z: -1.45 }; // where the boat stays
export const IOR = 1.33; // how much slower light is in water

// How you may look at it: how far round and how high you can go, so that two cut sides always
// show; how far away your eye is, and how high the point it turns about.
export const TURN = { least: 0.2, most: 1.12, home: 0.36 };
export const TILT = { least: 0.24, most: 0.66, home: TALL ? 0.4 : 0.36 };
export const FAR = 27;
export const MIDDLE = BASE * 0.42;

const DEEPEST = BASE + 0.45;
const STEPS = 3;

/** The lake bed: a basin at the front that rises to the back in three broad, rounded steps. */
export function bed(x, z) {
	const u = x / W - 0.45;
	const v = z / D - 0.75;
	const far = sqrt(u * u + v * v * 1.15 + u * v * 0.5) + sin(x * 0.7 - z * 0.45 + 0.6) * 0.1;
	const up = max(0, min(STEPS - 0.001, (far - 0.35) * 1.75));
	const step = floor(up);
	const t = max(0, min(1, (up - step) / 0.85));
	return DEEPEST + ((step + t * t * (3 - 2 * t)) * (-0.95 - DEEPEST)) / STEPS;
}

// --- The kinds of fish ---
//
// Sizes are in units (the boat is 3.3 long) and speeds in units a second.
//
//   back, belly, wide   the outline: how far above and below the middle, and to each side,
//             as a part of its length, at places from nose (0) to tail (1)
//   fins      triangles standing up along the middle, as [along, up] pairs
//   tail      how far its two points reach up and down, and how deep the fork is
//   many      how many there are
//   shape     the school: how long, how wide and how tall
//   room      how close another can come before it is too close
//   apart, match   how strongly it keeps away from its neighbours, and goes the way they go
//   pace      its usual speed
//   deep      how far down it swims: 0 is the surface, 1 the bottom; `round` where on its lap it starts
//   nimble    how fast it can turn, in radians a second
//   beat      how fast the tail works: idling, and for each unit of speed
//   shy       how near a splash has to be to startle it
//   notice    how far away a lure catches its eye, and `party` how many come at once
//   close     how near to the lure they stay while they make up their minds
//   bold      how soon they bite, once they are looking
//   bite      how hard it pulls on a hook, and `weight` how heavy it is there
export const KINDS = [
	{
		name: 'perch', many: 3, shape: [2.4, 0.5, 0.5], size: [1.05, 1.2], pace: 0.62, deep: 0.44, round: 3.6, room: 1.1, apart: 1.6, match: 0.3,
		nimble: 2.8, beat: [2.4, 4], shy: 0.5, notice: 9, party: 3, close: 0.75, bold: 0.5, bite: 4, weight: 0.28,
		back: [[0, 0], [0.06, 0.045], [0.15, 0.09], [0.28, 0.14], [0.42, 0.142], [0.58, 0.104], [0.74, 0.056], [0.88, 0.036]],
		belly: [[0, 0.01], [0.06, 0.04], [0.15, 0.076], [0.28, 0.112], [0.42, 0.118], [0.58, 0.09], [0.74, 0.048], [0.88, 0.036]],
		wide: [[0, 0.012], [0.06, 0.04], [0.15, 0.064], [0.28, 0.078], [0.42, 0.074], [0.58, 0.054], [0.74, 0.028], [0.88, 0.01]],
		fins: [[0.24, 0.12, 0.52, 0.11, 0.32, 0.235], [0.32, 0.235, 0.52, 0.11, 0.5, 0.17], [0.56, 0.1, 0.72, 0.055, 0.66, 0.165], [0.34, -0.11, 0.42, -0.11, 0.46, -0.19], [0.6, -0.08, 0.7, -0.05, 0.71, -0.15]],
		tail: [0.125, 0.06],
	},
	{
		name: 'silver', many: 26, shape: [2.9, 0.75, 1.15], size: [0.5, 0.6], pace: 0.72, deep: 0.56, round: 0.65, room: 0.4, apart: 2.2, match: 0.5,
		nimble: 4, beat: [3.4, 6], shy: 1.1, notice: 0, party: 0, close: 0, bold: 0, bite: 0, weight: 0,
		back: [[0, 0], [0.07, 0.04], [0.2, 0.082], [0.36, 0.1], [0.54, 0.08], [0.72, 0.045], [0.88, 0.024]],
		belly: [[0, 0.008], [0.07, 0.045], [0.2, 0.092], [0.36, 0.112], [0.54, 0.086], [0.72, 0.042], [0.88, 0.024]],
		wide: [[0, 0.01], [0.07, 0.034], [0.2, 0.052], [0.36, 0.058], [0.54, 0.044], [0.72, 0.022], [0.88, 0.007]],
		fins: [[0.4, 0.09, 0.54, 0.08, 0.52, 0.175], [0.56, -0.08, 0.7, -0.045, 0.68, -0.13]],
		tail: [0.125, 0.09],
	},
];

// --- The school ---
const TOP = -0.3; // the nearest a fish comes to the surface

/** A point on the lap: twice round the basin before it is quite the same again. */
function lap(a, deep, out) {
	const x = W * 0.08 + cos(a) * W * 0.6;
	const z = D * 0.14 + sin(a) * D * 0.5;
	const floor = bed(x, z);
	out[0] = x;
	out[1] = min(-0.9, max(floor + 0.75, bed(W * 0.45, D * 0.7) * deep + sin(a * 1.5) * 0.35));
	out[2] = z;
	return out;
}
const ROUND = (W + D) * 0.55; // about how long the lap is, for each radian

export class Shoal {
	constructor() {
		this.kinds = KINDS;
		this.live = KINDS.map((kind) => kind.many);
		this.first = [];
		this.count = 0;
		for (const kind of KINDS) { this.first.push(this.count); this.count += kind.many; }
		for (const name of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'heading', 'pitch', 'turn', 'bend', 'phase', 'stroke', 'size', 'tone', 'speed', 'fear', 'since', 'burst', 'goX', 'goY', 'goZ', 'awayX', 'awayY', 'awayZ', 'behind', 'aside', 'above', 'wasX', 'wasY', 'wasZ', 'wasHeading', 'wasPitch', 'wasPhase'])
			this[name] = new Float32Array(this.count);
		this.kind = new Uint8Array(this.count);
		this.guest = new Uint8Array(this.count); // looking at the lure, and told where to go
		this.caught = -1;
		this.boat = { x: 0, z: 0, angle: 0 };
		this.along = KINDS.map((kind) => kind.round); // how far round its lap each kind is
		this.spot = [0, 0, 0];
		this.next = [0, 0, 0];
		KINDS.forEach((kind, k) => {
			const [long, wide, tall] = kind.shape;
			for (let n = 0; n < kind.many; n++) {
				const i = this.first[k] + n;
				const t = kind.many > 1 ? n / (kind.many - 1) : 0.5;
				const full = sqrt(max(0, 1 - (t * 2 - 1) ** 2)); // an ellipse, seen from any side
				const turn = n * 2.39996;
				this.kind[i] = k;
				this.behind[i] = (t - 0.5) * long;
				this.aside[i] = cos(turn) * full * wide * 0.5;
				this.above[i] = sin(turn) * full * tall * 0.5;
			}
		});
	}

	/** Its own place in the school, and where that is going. */
	place(i, k) {
		const kind = KINDS[k];
		const a = this.along[k] - this.behind[i] / ROUND;
		const [spot, next] = [lap(a, kind.deep, this.spot), lap(a + 0.05, kind.deep, this.next)];
		const [dx, dy, dz] = [next[0] - spot[0], next[1] - spot[1], next[2] - spot[2]];
		const l = hypot(dx, dy, dz) || 1;
		spot[0] += (-dz / l) * this.aside[i];
		spot[1] += this.above[i];
		spot[2] += (dx / l) * this.aside[i];
		next[0] = dx / l;
		next[1] = dy / l;
		next[2] = dz / l;
	}

	scatter() {
		for (let i = 0; i < this.count; i++) {
			const k = this.kind[i];
			const kind = KINDS[k];
			this.place(i, k);
			[this.x[i], this.y[i], this.z[i]] = this.spot;
			this.heading[i] = atan2(this.next[2], this.next[0]);
			this.size[i] = between(...kind.size);
			this.tone[i] = between(0.92, 1.08);
			this.phase[i] = between(0, 6);
			this.speed[i] = kind.pace;
			this.burst[i] = between(0, 6);
			this.since[i] = 9;
		}
		this.remember();
	}

	remember() {
		this.wasX.set(this.x);
		this.wasY.set(this.y);
		this.wasZ.set(this.z);
		this.wasHeading.set(this.heading);
		this.wasPitch.set(this.pitch);
		this.wasPhase.set(this.phase);
	}

	startle(i, fear, x, y, z) {
		if (i === this.caught || this.since[i] < 0.5 || fear < 0.12) return;
		const l = hypot(x, y, z) || 1;
		this.fear[i] = max(this.fear[i], min(1, fear));
		this.since[i] = 0;
		this.awayX[i] = x / l + between(-0.2, 0.2);
		this.awayY[i] = (y / l) * 0.5 - 0.15;
		this.awayZ[i] = z / l + between(-0.2, 0.2);
	}

	/** Something has hit the water. */
	scare(x, z, reach) { this.frighten(x, 0, z, reach * 0.9); }

	/** One has bolted, or is on the hook. */
	alarm(i) { this.frighten(this.x[i], this.y[i], this.z[i], 1); }

	frighten(x, y, z, reach) {
		for (let i = 0; i < this.count; i++) {
			const [dx, dy, dz] = [this.x[i] - x, this.y[i] - y, this.z[i] - z];
			const far = reach * KINDS[this.kind[i]].shy;
			const d = hypot(dx, dy, dz);
			if (d < far) this.startle(i, 1 - (d / far) * 0.7, dx, dy, dz);
		}
	}

	/** One on the hook: its mouth is where the lure is, and it stays inside the block. Returns how far its mouth is from its middle. */
	hang(i, p) {
		const reach = this.size[i] * NOSE_AT;
		const half = this.size[i] * 0.52;
		const [a, b] = [this.heading[i], this.pitch[i]];
		this.x[i] = clamp(p[0] - cos(a) * cos(b) * reach, half - W, W - half);
		this.z[i] = clamp(p[2] - sin(a) * cos(b) * reach, half - D, D - half);
		this.y[i] = max(bed(this.x[i], this.z[i]) + 0.2, min(-0.06, p[1] - sin(b) * reach));
		return reach;
	}

	free(i, away) {
		this.speed[i] = 1.2;
		this.since[i] = 9;
		this.startle(i, 0.75, cos(away), -0.6, sin(away));
	}

	step(dt) {
		const { x, y, z, heading, pitch, speed, fear, since, kind: kinds } = this;
		KINDS.forEach((kind, k) => { this.along[k] += (kind.pace / ROUND) * dt; });
		for (let i = 0; i < this.count; i++) {
			since[i] += dt;
			if (i === this.caught) continue;
			const k = kinds[i];
			const kind = KINDS[k];
			const [px, py, pz] = [x[i], y[i], z[i]];
			const [hx, hz] = [cos(heading[i]), sin(heading[i])];
			let [wx, wy, wz] = [0, 0, 0]; // where it wants to go
			let pace = kind.pace;

			if (this.guest[i]) {
				[wx, wy, wz] = [this.goX[i], this.goY[i], this.goZ[i]];
				pace = hypot(wx, wy, wz);
			} else {
				this.place(i, k);
				const { spot, next } = this;
				const [dx, dy, dz] = [spot[0] - px, spot[1] - py, spot[2] - pz];
				const off = hypot(dx, dy, dz);
				const pull = min(1.1, 2.2 / (off + 0.01));
				wx = next[0] + dx * pull;
				wy = next[1] + dy * pull * 1.2;
				wz = next[2] + dz * pull;
				// Behind its place it hurries, ahead of it, it waits. And it swims in slow bursts.
				pace *= clamp(1 + (dx * next[0] + dy * next[1] + dz * next[2]) * 0.8, 0.45, 1.7) + min(0.8, max(0, off - 0.7) * 0.5);
				this.burst[i] += dt * (1.2 + this.tone[i]);
				pace *= 1 + 0.12 * sin(this.burst[i]);
			}
			if (!this.guest[i] || fear[i] > 0.2) {
				let [mx, mz, n] = [0, 0, 0];
				for (let j = 0; j < this.count; j++) {
					if (j === i) continue;
					const [dx, dy, dz] = [x[j] - px, y[j] - py, z[j] - pz];
					const d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
					const room = max(kind.room, KINDS[kinds[j]].room * 0.8);
					if (d < room) {
						const push = ((1 - d / room) / d) * kind.apart;
						wx -= dx * push;
						wy -= dy * push;
						wz -= dz * push;
					}
					if (kinds[j] !== k || d > 1.3) continue;
					n++;
					mx += cos(heading[j]);
					mz += sin(heading[j]);
					// Fright comes from a neighbour a moment after it bolts, and a little less.
					if (fear[j] > 0.4 && since[j] > 0.05 && since[j] < 0.17) this.startle(i, fear[j] * 0.84, this.awayX[j] - dx * 0.4, this.awayY[j], this.awayZ[j] - dz * 0.4);
				}
				if (n) {
					wx += (mx / n) * kind.match;
					wz += (mz / n) * kind.match;
				}
			}
			fear[i] *= exp(-1.7 * dt);
			if (fear[i] > 0.05) {
				const f = min(1, fear[i] * 1.6);
				wx += (this.awayX[i] * 3 - wx) * f;
				wy += (this.awayY[i] * 3 - wy) * f;
				wz += (this.awayZ[i] * 3 - wz) * f;
				pace += (0.8 + kind.pace * 2.4) * fear[i];
			}
			// The sides, the bottom, the surface and the boat. It sees them coming, and turns.
			const half = this.size[i] * 0.5;
			const ahead = 0.15 + half + speed[i] * 0.3;
			const wall = (at, limit) => { const near = max(0, ahead - limit + abs(at)); return -sign(at) * near * (3 + near * 14); };
			wx += wall(px, W);
			wz += wall(pz, D);
			const low = max(bed(px + hx * ahead, pz + hz * ahead), bed(px, pz)) + 0.14 + half * 0.4;
			if (py < low + 0.3) wy += (low + 0.3 - py) * 9;
			// Water too shallow for its size: go downhill.
			const tight = bed(px, pz) + 0.7 + half;
			if (tight > 0) {
				const e = 0.3;
				wx -= (bed(px + e, pz) - bed(px - e, pz)) * tight * 9;
				wz -= (bed(px, pz + e) - bed(px, pz - e)) * tight * 9;
			}
			let ceiling = TOP - half * 0.3;
			const [bx, bz] = [px - this.boat.x, pz - this.boat.z];
			const [along, across] = [bx * cos(this.boat.angle) - bz * sin(this.boat.angle), bx * sin(this.boat.angle) + bz * cos(this.boat.angle)];
			if ((along / 2) ** 2 + (across / 1.05) ** 2 < 1) ceiling = -0.5 - half * 0.3;
			if (py > ceiling - 0.3) wy -= (py - ceiling + 0.3) * 8;

			// It turns as fast as it can toward there, tilts a little, and swims where it points.
			const flat = hypot(wx, wz);
			const able = kind.nimble * (1 + fear[i] * 2.4) * (this.guest[i] ? 1.3 : 1);
			const off = flat > 0.02 ? wrap(atan2(wz, wx) - heading[i]) : 0;
			const turn = clamp(off * 3.6, -able, able);
			this.turn[i] += (turn - this.turn[i]) * min(1, dt * 9);
			heading[i] += this.turn[i] * dt;
			this.bend[i] += (clamp(this.turn[i] * 0.5, -1.6, 1.6) - this.bend[i]) * min(1, dt * 8);
			pitch[i] += (clamp(atan2(wy, flat + 0.6), -0.5, 0.5) - pitch[i]) * min(1, dt * 3);
			// A sharp turn costs speed. A visitor backing off from the lure does so slowly.
			const back = this.guest[i] && wx * hx + wz * hz < 0 && abs(off) > 1.9 ? 0.25 : 1;
			const want = pace * back * (1 - 0.35 * min(1, abs(off) / 2));
			speed[i] += (want - speed[i]) * min(1, dt * (want > speed[i] ? 4 + fear[i] * 14 : 1.8));
			const cp = cos(pitch[i]);
			this.vx[i] = cos(heading[i]) * cp * speed[i];
			this.vy[i] = sin(pitch[i]) * speed[i];
			this.vz[i] = sin(heading[i]) * cp * speed[i];
			x[i] += this.vx[i] * dt;
			y[i] += this.vy[i] * dt;
			z[i] += this.vz[i] * dt;
			// And whatever happens, no part of it leaves the block or goes into the bottom.
			const [sx, sz] = [W - 0.1 - abs(cos(heading[i])) * half - half * 0.12, D - 0.1 - abs(sin(heading[i])) * half - half * 0.12];
			x[i] = clamp(x[i], -sx, sx);
			z[i] = clamp(z[i], -sz, sz);
			const [nx, nz] = [cos(heading[i]) * half, sin(heading[i]) * half];
			y[i] = clamp(y[i], max(bed(x[i], z[i]), bed(x[i] + nx, z[i] + nz), bed(x[i] - nx, z[i] - nz)) + 0.08 + half * 0.35, ceiling);
			const room = max(0, -0.06 - y[i]) / half;
			pitch[i] = clamp(pitch[i], -room, room); // nor its nose or tail into the air
			this.phase[i] += (kind.beat[0] + kind.beat[1] * speed[i]) * dt;
			const effort = clamp((want - speed[i]) * 0.8 + speed[i] / (kind.pace * 2.2) + 0.2 + abs(this.turn[i]) * 0.05, 0.25, 1.25);
			this.stroke[i] += (effort - this.stroke[i]) * min(1, dt * 7);
		}
	}
}

// --- The fishing ---

const EDGE = 0.55; // the last bit before the cut sides cannot be cast to
const inside = (x, z) => abs(x) <= W - EDGE && abs(z) <= D - EDGE;

/** The same fishing as from above, but there is an edge to the water, and it is deep. */
export class DeepCast extends Cast {
	constructor(shoal, water, view) {
		super(shoal, water, view, { closest: 3.1, slack: 1.06, taut: 1.02, take: 5, tug: [0.11, 0.16] }, {
			// The rod is seen from the side here, so it is held higher at rest, and thrown out to the
			// side and not over the head: that way it stays in the picture.
			wait: [0.4, 0.08, 0.34, 0.42, 0.15],
			lift: [0.32, 0.12, 0.44, 0.55, 0.8],
			back: [0.02, 0.36, 0.42, 1.55, 1.35],
			through: [0.5, 0.22, 0.42, 0.55, 1.05],
		});
		this.dive = 1;
	}

	/** If a place is too close to the boat, land just beyond the rod; if that is off the edge, turn until it is not. */
	aim(x, z) {
		const { seat } = this.angler;
		x = clamp(x, EDGE - W, W - EDGE);
		z = clamp(z, EDGE - D, D - EDGE);
		const way = atan2(z - seat.z, x - seat.x);
		const far = max(hypot(x - seat.x, z - seat.z), this.manner.closest);
		for (let turn = 0; turn < 3.2; turn += 0.06)
			for (const side of [1, -1]) {
				const a = way + turn * side;
				this.mark.x = seat.x + cos(a) * far;
				this.mark.z = seat.z + sin(a) * far;
				if (inside(this.mark.x, this.mark.z)) return a;
			}
		return way;
	}

	/** How deep to fish here: well down, but clear of the bottom. */
	depth(x, z) { return clamp(-max(bed(x, z), bed(x - 0.5, z), bed(x, z - 0.5), bed(x + 0.5, z)) - 1.2, 0.5, -BASE * 0.48); }

	/** Somewhere good: over deep water, and near the front, where the lure can be watched. */
	anywhere() {
		const { seat } = this.angler;
		for (let i = 0; i < 60; i++) {
			const [x, z] = [between(-0.15, 0.6) * W, between(0.4, 0.75) * D];
			if (hypot(x - seat.x, z - seat.z) > this.manner.closest + 0.1 && hypot(x - this.mark.x, z - this.mark.z) > 0.8) return { x, z };
		}
		return { x: W * 0.4, z: D * 0.6 };
	}

	play(dt) {
		super.play(dt);
		// The float slides up the line to let the lure sink, and is drawn down to it again to cast.
		const { tackle, phase, float, run } = this;
		const deep = min(this.depth(float.x, float.z), this.depth(tackle.p[LURE * 3], tackle.p[LURE * 3 + 2]));
		let want = LEADER;
		if (phase === 'wait') want = deep;
		else if (phase === 'fight') want += (min(tackle.leader, deep) - LEADER) * run.strength;
		else if (phase === 'back' || phase === 'swing' || phase === 'fly') want = tackle.leader;
		tackle.leader += clamp(want - tackle.leader, -(phase === 'fight' ? 1.4 : 6) * dt, 1.1 * dt);
	}

	strike(i) {
		super.strike(i);
		this.dive = clamp(-bed(this.flock.x[i], this.flock.z[i]) - 0.8, 0.3, 2);
	}

	swim(dt, strength) {
		super.swim(dt, strength);
		const { tackle: { p, v, pull }, flock, fish: i } = this;
		pull.y = clamp((-0.2 - strength * this.dive - p[1]) * 14 - v[1] * 2, -1.6, 1.6) * (0.3 + flock.kinds[flock.kind[i]].weight * 3);
		flock.bend[i] += (clamp(flock.turn[i] * 0.4, -1.5, 1.5) - flock.bend[i]) * min(1, dt * 9);
		flock.pitch[i] += (clamp(v[1] * 0.3 + (1 - strength) * 0.3, -0.5, 0.6) - flock.pitch[i]) * min(1, dt * 5);
	}
}
