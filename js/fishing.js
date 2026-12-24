// The angler, the tackle, the cast, and what the fish make of the lure: the same in both views.
// Nothing is drawn here. One unit is about a metre, and y is up.

import { between, clamp, random, wrap } from './common.js';

const { abs, atan2, cos, exp, hypot, max, min, sin, sqrt } = Math;

// --- The rod, the line, the float and the lure ---

const SUBSTEPS = 8;
const GRAVITY = 9.8;
const MOST = 112;
export const ROD = 9; // the last two are held
const HELD = MOST + ROD - 2;
export const LURE = 0;
export const FLOAT = 1;
export const TIP = MOST;
export const GRIP = HELD;
export const BUTT = HELD + 1;
export const HANDLE = 0.5;
const LENGTH = 2.45;
const LINK = (LENGTH - HANDLE) / (ROD - 2);
export const LEADER = 0.34; // float to lure
const HANG = 0.5; // rod tip to float, ready to cast
const LURE_WEIGHT = 0.02;
const FLOAT_WEIGHT = 0.045;
const LINE_WEIGHT = 0.0004;
const FLIGHT = 0.4;

class Tackle {
	constructor() {
		const points = MOST + ROD;
		this.p = new Float64Array(points * 3);
		this.was = new Float64Array(points * 3);
		this.v = new Float64Array(points * 3);
		this.old = new Float64Array(points * 3);
		this.lightness = new Float64Array(points); // 1 / weight; 0 cannot be moved
		this.wet = new Uint8Array(points);
		for (let i = 0; i < ROD - 2; i++) this.lightness[TIP + i] = 1 / (0.004 + 0.0032 * i);
		this.lightness.fill(1 / LINE_WEIGHT, 0, MOST);
		this.leader = LEADER;
		this.count = 3;
		this.link = 0.3;
		this.top = 0.2; // the last link, which grows as line goes out
		this.flying = false;
		this.freed = 0;
		this.hold = Infinity; // the pull at which the reel slips
		this.tension = 0;
		this.load = { x: 0, y: 0, z: 0 };
		this.pull = { x: 0, y: 0, z: 0 };
		this.splash = 0;
		this.landed = [];
		this.landings = 0;
		this.order = new Uint16Array(points);
		const row = () => new Float64Array(points);
		Object.assign(this, { nx: row(), ny: row(), nz: row(), side: row(), pulled: row(), answer: row(), twist: new Float64Array(ROD * 3) });
		this.launch = new Float64Array(3);
		this.grip = new Float64Array(6);
		this.weigh(0);
		this.chain();
	}

	weigh(fish) {
		this.lightness[LURE] = 1 / (LURE_WEIGHT + fish);
		this.lightness[FLOAT] = 1 / FLOAT_WEIGHT;
	}

	chain() {
		for (let i = 0; i < this.count; i++) this.order[i] = i;
		for (let i = 0; i < ROD; i++) this.order[this.count + i] = TIP + i;
		this.links = this.count + ROD - 2;
	}

	rest(j) {
		const line = this.count - 1;
		return j === 0 ? this.leader : j < line ? this.link : j === line ? this.top : LINK;
	}

	get out() { return (this.count - 2) * this.link + this.top; }

	put(i, x, y, z) {
		const { p, was, v, old } = this;
		const k = i * 3;
		p[k] = was[k] = old[k] = x;
		p[k + 1] = was[k + 1] = old[k + 1] = y;
		p[k + 2] = was[k + 2] = old[k + 2] = z;
		v[k] = v[k + 1] = v[k + 2] = 0;
		this.wet[i] = y <= 0 ? 1 : 0;
	}

	present(x, y, z, dx, dy, dz) {
		this.hands(x, y, z, dx, dy, dz);
		this.put(BUTT, x, y, z);
		for (let i = 0; i < ROD - 1; i++) {
			const s = HANDLE + (ROD - 2 - i) * LINK;
			this.put(TIP + i, x + dx * s, y + dy * s, z + dz * s);
		}
	}

	lay(x, z, spare = 1.05) {
		const { p } = this;
		const [tx, ty, tz] = [p[TIP * 3], p[TIP * 3 + 1], p[TIP * 3 + 2]];
		const far = sqrt((x - tx) ** 2 + ty * ty + (z - tz) ** 2) * spare;
		this.cut(far);
		this.count = max(3, min(MOST, Math.floor(far / this.link) + 2));
		this.top = far - (this.count - 2) * this.link;
		for (let i = FLOAT; i < this.count; i++) {
			const t = ((i - 1) * this.link) / far;
			this.put(i, x + (tx - x) * t, ty * t * t, z + (tz - z) * t);
		}
		this.put(LURE, x, -this.leader, z);
		this.flying = false;
		this.freed = 0;
		this.chain();
	}

	cut(far) { this.link = max(0.3, (far * 1.2) / (MOST - 4)); }

	hands(x, y, z, dx, dy, dz) {
		const { grip } = this;
		grip[0] = x + dx * HANDLE;
		grip[1] = y + dy * HANDLE;
		grip[2] = z + dz * HANDLE;
		grip[3] = x;
		grip[4] = y;
		grip[5] = z;
	}

	/** The speed at which the float must leave to land there. Returns how far it is from that now. */
	aim(x, z, time) {
		const { p, v, launch } = this;
		const h = 1 / 30 / SUBSTEPS;
		const n = Math.round(time / h);
		const keep = 1 / (1 + FLIGHT * h);
		let along = 0;
		let fall = 0;
		for (let i = 0, speed = 1, drop = 0; i < n; i++) {
			speed *= keep;
			drop = (drop + GRAVITY * h) * keep;
			along += speed * h;
			fall += drop * h;
		}
		const k = FLOAT * 3;
		launch[0] = (x - p[k]) / along;
		launch[1] = (fall - p[k + 1]) / along;
		launch[2] = (z - p[k + 2]) / along;
		return sqrt((launch[0] - v[k]) ** 2 + (launch[1] - v[k + 1]) ** 2 + (launch[2] - v[k + 2]) ** 2);
	}

	release() {
		this.v.set(this.launch, FLOAT * 3);
		this.flying = true;
		this.lightness[FLOAT] = 0;
	}

	step(dt, winding = 0, spare = HANG) {
		const h = dt / SUBSTEPS;
		const { p, grip, load } = this;
		this.was.set(p);
		this.splash = 0;
		this.landings = 0;
		const held = p.slice(GRIP * 3, GRIP * 3 + 6);
		let tension = 0;
		for (let n = 1; n <= SUBSTEPS; n++) {
			const t = n / SUBSTEPS;
			this.old.set(p);
			this.drift(h);
			for (let c = 0; c < 6; c++) p[GRIP * 3 + c] = held[c] + (grip[c] - held[c]) * t;
			this.spool(h, winding, spare);
			this.twist.fill(0);
			this.pulled.fill(0);
			for (let k = 0; k < 4; k++) {
				this.holdUp();
				this.straighten(h);
				this.join();
			}
			for (let k = 0; k < 6 && this.worst > 0.0015; k++) this.join();
			this.follow();
			this.float(h);
			this.tension = max(0, -this.pulled[this.count - 1] / (h * h));
			tension += this.tension;
		}
		this.tension = tension / SUBSTEPS;
		const top = this.count - 1;
		load.x = -this.nx[top] * this.tension;
		load.y = -this.ny[top] * this.tension;
		load.z = -this.nz[top] * this.tension;
	}

	drift(h) {
		const { p, v, wet, lightness, pull, count } = this;
		const air = 1 / (1 + 2.2 * h);
		const still = 1 / (1 + 9 * h);
		for (let i = FLOAT + 1; i < count; i++) {
			const k = i * 3;
			if (wet[i]) {
				// Line on the water slides along itself, but not sideways.
				const a = (i + 1 < count ? i + 1 : TIP) * 3;
				const b = (i - 1) * 3;
				let tx = p[a] - p[b];
				let tz = p[a + 2] - p[b + 2];
				const l = sqrt(tx * tx + tz * tz) || 1;
				tx /= l;
				tz /= l;
				const along = (v[k] * tx + v[k + 2] * tz) * (1 / (1 + 1.5 * h) - still);
				v[k] = v[k] * still + tx * along;
				v[k + 2] = v[k + 2] * still + tz * along;
				v[k + 1] = min(0, v[k + 1]) - 2 * h;
			} else {
				v[k] *= air;
				v[k + 1] = (v[k + 1] - GRAVITY * h) * air;
				v[k + 2] *= air;
			}
		}
		const shaft = 1 / (1 + (this.flying ? 7 : 2) * h);
		for (let i = TIP; i < HELD; i++) {
			const k = i * 3;
			v[k] *= shaft;
			v[k + 1] = (v[k + 1] - GRAVITY * h) * shaft;
			v[k + 2] *= shaft;
		}

		let k = FLOAT * 3;
		if (this.flying) {
			const keep = 1 / (1 + FLIGHT * h);
			v[k] *= keep;
			v[k + 1] = (v[k + 1] - GRAVITY * h) * keep;
			v[k + 2] *= keep;
		} else {
			const under = min(1, max(0, 0.1 - p[k + 1]) / 0.2);
			const fast = sqrt(v[k] * v[k] + v[k + 2] * v[k + 2]);
			const slow = 1 / (1 + (2.2 + under * (4 + 5 * fast)) * h);
			v[k] *= slow;
			v[k + 1] = (v[k + 1] + (under * 34 - GRAVITY) * h) * slow;
			v[k + 2] *= slow;
		}
		k = LURE * 3;
		const w = lightness[LURE];
		const sunk = p[k + 1] < 0;
		const swift = sunk ? sqrt(v[k] * v[k] + v[k + 2] * v[k + 2]) : 0;
		const slow = 1 / (1 + (sunk ? 3.2 + swift * 2 * min(1, w * LURE_WEIGHT) : 1.2) * h);
		v[k] = (v[k] + pull.x * w * h) * slow;
		v[k + 1] = (v[k + 1] + (pull.y * w - (sunk ? 1.6 : GRAVITY)) * h) * slow;
		v[k + 2] = (v[k + 2] + pull.z * w * h) * slow;

		const { order, links } = this;
		for (let j = 0; j < links; j++) {
			const o = order[j] * 3;
			p[o] += v[o] * h;
			p[o + 1] += v[o + 1] * h;
			p[o + 2] += v[o + 2] * h;
		}
	}

	spool(h, winding, spare) {
		const { p, v, old } = this;
		const a = (this.count - 1) * 3;
		const b = TIP * 3;
		const far = sqrt((p[b] - p[a]) ** 2 + (p[b + 1] - p[a + 1]) ** 2 + (p[b + 2] - p[a + 2]) ** 2);
		if (this.flying) {
			const need = max(0, far - this.top);
			this.freed = max(need / h, this.freed * (1 - 3 * h));
			this.top += need + (this.freed * 0.05 + min(12, this.tension * 2)) * h;
		} else if (this.tension > this.hold) {
			this.top += min(6, (this.tension - this.hold) * 1.6) * h;
		} else if (winding > 0) this.top -= min(winding * h, max(0, this.out - spare));

		while (this.top > this.link * 1.45 && this.count < MOST) {
			const i = this.count++;
			const k = i * 3;
			const t = this.link / this.top;
			for (let c = 0; c < 3; c++) {
				p[k + c] = p[a + c] + (p[b + c] - p[a + c]) * t;
				v[k + c] = v[a + c] + (v[b + c] - v[a + c]) * t;
				old[k + c] = p[k + c] - v[k + c] * h;
				this.was[k + c] = this.was[a + c] + (this.was[b + c] - this.was[a + c]) * t;
			}
			this.wet[i] = 0;
			this.top -= this.link;
			this.chain();
			break;
		}
		if (this.top < this.link * 0.3 && this.count > 3) {
			this.count--;
			this.top += this.link;
			this.chain();
		}
	}

	// --- The two rules ---

	/** The rod would rather be straight, more firmly where it is thicker. */
	straighten(h) {
		const { p, lightness, twist } = this;
		for (let i = ROD - 2; i > 0; i--) {
			const m = (TIP + i) * 3;
			const a = m - 3;
			const b = m + 3;
			const stiff = 260 + 430 * i;
			const give = 1 / (stiff * h * h);
			const t = i === ROD - 2 ? LINK / HANDLE : 1;
			const wa = lightness[TIP + i - 1];
			const wm = i === ROD - 2 ? 0 : lightness[TIP + i];
			const wb = i >= ROD - 3 ? 0 : lightness[TIP + i + 1];
			const sum = wa + 4 * wm + wb + give;
			for (let c = 0; c < 3; c++) {
				const back = p[m + c] + (p[b + c] - p[m + c]) * t;
				const off = p[a + c] - 2 * p[m + c] + back;
				const fix = (-off - give * twist[i * 3 + c]) / sum;
				twist[i * 3 + c] += fix;
				p[a + c] += wa * fix;
				p[m + c] -= 2 * wm * fix;
				if (wb) p[b + c] += wb * fix;
			}
		}
	}

	/** Every link at its own length, all at once (Thomas algorithm). */
	join() {
		const { p, lightness, order, links, nx, ny, nz, side, answer, pulled } = this;
		let before = 0;
		this.worst = 0;
		for (let j = 0; j < links; j++) {
			const a = order[j];
			const b = order[j + 1];
			const x = p[b * 3] - p[a * 3];
			const y = p[b * 3 + 1] - p[a * 3 + 1];
			const z = p[b * 3 + 2] - p[a * 3 + 2];
			const l = sqrt(x * x + y * y + z * z) || 1e-6;
			nx[j] = x / l;
			ny[j] = y / l;
			nz[j] = z / l;
			const tie = j ? -lightness[a] * (nx[j] * nx[j - 1] + ny[j] * ny[j - 1] + nz[j] * nz[j - 1]) : 0;
			const off = this.rest(j) - l;
			if (abs(off) > this.worst) this.worst = abs(off);
			const own = lightness[a] + lightness[b] + 1e-4 - (j ? tie * side[j - 1] : 0);
			before = (off - (j ? tie * before : 0)) / own;
			answer[j] = before;
			if (j + 1 < links) {
				const c = order[j + 2];
				const u = p[c * 3] - p[b * 3];
				const v = p[c * 3 + 1] - p[b * 3 + 1];
				const w = p[c * 3 + 2] - p[b * 3 + 2];
				const m = sqrt(u * u + v * v + w * w) || 1e-6;
				side[j] = (-lightness[b] * (nx[j] * u + ny[j] * v + nz[j] * w)) / m / own;
			}
		}
		for (let j = links - 2; j >= 0; j--) answer[j] -= side[j] * answer[j + 1];
		for (let j = 0; j < links; j++) {
			const push = answer[j];
			pulled[j] += push;
			const a = order[j];
			const b = order[j + 1];
			const wa = lightness[a] * push;
			const wb = lightness[b] * push;
			p[a * 3] -= nx[j] * wa;
			p[a * 3 + 1] -= ny[j] * wa;
			p[a * 3 + 2] -= nz[j] * wa;
			p[b * 3] += nx[j] * wb;
			p[b * 3 + 1] += ny[j] * wb;
			p[b * 3 + 2] += nz[j] * wb;
		}
	}

	follow() {
		const { p, count } = this;
		const top = count - 1;
		if (!this.flying) {
			this.draw(top, TIP, this.top);
			for (let i = top - 1; i >= LURE; i--) this.draw(i, i + 1, this.rest(i));
			return;
		}
		this.draw(LURE, FLOAT, this.leader);
		for (let i = FLOAT + 1; i < count; i++) this.draw(i, i - 1, this.link);
		const a = top * 3;
		const b = TIP * 3;
		this.top = max(this.top, sqrt((p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2));
	}

	draw(i, to, rest) {
		const { p } = this;
		const a = i * 3;
		const b = to * 3;
		const x = p[a] - p[b];
		const y = p[a + 1] - p[b + 1];
		const z = p[a + 2] - p[b + 2];
		const k = rest / sqrt(x * x + y * y + z * z);
		if (!(k < 1)) return;
		p[a] = p[b] + x * k;
		p[a + 1] = p[b + 1] + y * k;
		p[a + 2] = p[b + 2] + z * k;
	}

	// --- Meeting the water ---

	holdUp() {
		const { p, count } = this;
		for (let i = FLOAT + 1; i < count; i++) {
			const floor = i < 4 ? min(0, p[FLOAT * 3 + 1] + 0.1) : 0;
			if (p[i * 3 + 1] < floor) p[i * 3 + 1] = floor;
		}
	}

	float(h) {
		const { p, v, old, wet, order, count } = this;
		for (let i = FLOAT + 1; i < count; i++) {
			const y = p[i * 3 + 1];
			if (y <= 0.002) {
				if (!wet[i] && v[i * 3 + 1] < -0.6) this.landed[this.landings++] = i;
				wet[i] = 1;
			} else if (y > 0.015) wet[i] = 0;
		}
		for (let j = this.links - 1; j >= 0; j--) {
			const k = order[j] * 3;
			v[k] = (p[k] - old[k]) / h;
			v[k + 1] = (p[k + 1] - old[k + 1]) / h;
			v[k + 2] = (p[k + 2] - old[k + 2]) / h;
		}
		for (let i = TIP + 1; i < HELD; i++)
			for (let c = 0; c < 3; c++) {
				const k = i * 3 + c;
				v[k] += ((v[k - 3] + v[k + 3]) / 2 - v[k]) * 0.16;
			}
		for (let i = FLOAT + 1; i < count - 1; i++)
			for (let c = 0; c < 3; c += 2) {
				const k = i * 3 + c;
				v[k] += ((p[k - 3] + p[k + 3]) / 2 - p[k]) * 1.1;
				v[k] += ((v[k - 3] + v[k + 3]) / 2 - v[k]) * 0.12;
			}
		const k = FLOAT * 3;
		if (this.flying && p[k + 1] <= 0) {
			this.splash = abs(v[k + 1]);
			this.flying = false;
			this.freed = 0;
			this.lightness[FLOAT] = 1 / FLOAT_WEIGHT;
			v[k] *= 0.05;
			v[k + 1] *= 0.35;
			v[k + 2] *= 0.05;
			v[0] *= 0.15;
			v[2] *= 0.15;
		}
	}
}

// --- The angler, and the boat under them ---

const SEAT = { x: -0.42, y: 0.3 };

// Everything that is drawn part of the way between two steps.
export const [
	CLOCK,
	BOAT_X, BOAT_Z, BOAT_ANGLE, ROLL, PITCH,
	BODY,
	HEAD, LEGS,
	LEAN, SWAY,
	CRANK,
	WINDING,
	NUMBERS,
] = Array(14).keys();

// From the shoulders: hands forward, right and up; how high the rod points; how far it leans over.
const HOLDS = {
	rest: [0.36, 0.1, 0.36, 0.36, 0.2],
	wait: [0.4, 0.08, 0.32, 0.2, 0.2],
	lift: [0.32, 0.12, 0.44, 0.85, 0.45],
	back: [-0.02, 0.3, 0.62, 1.75, 0.6],
	through: [0.5, 0.12, 0.55, 0.7, 0.36],
	fight: [0.3, 0.06, 0.42, 0.95, 0.25],
};

class Angler {
	/** view: home, where the boat stays; lies, which way; roam, how far it drifts; still. holds: other ways to hold the rod. */
	constructor(view, holds) {
		this.view = view;
		this.holds = { ...HOLDS, ...holds };
		this.now = new Float64Array(NUMBERS);
		this.was = new Float64Array(NUMBERS);
		this.boat = { x: 0, z: 0, angle: view.lies };
		this.seat = { x: 0, y: SEAT.y, z: 0 };
		this.rock = { x: 0, z: 0, turn: 0, roll: 0, pitch: 0, vx: 0, vz: 0, vTurn: 0, vRoll: 0, vPitch: 0 };
		this.hold = new Float64Array(this.holds.rest);
		this.from = new Float64Array(this.holds.rest);
		this.to = this.holds.rest;
		this.t = this.time = 1;
		this.curve = 0;
		this.face = 0.5;
		this.look = 0.5;
		this.aim = 0;
		this.wantAim = 0;
		this.spin = 0;
		this.jerk = 0;
		this.heave = 0;
		this.give = 0;
		this.glance = 0;
		this.nextGlance = 4;
		this.settled = true;
	}

	change(hold, time, curve = 0) {
		if (this.to === this.holds[hold]) return;
		this.from.set(this.hold);
		this.to = this.holds[hold];
		this.t = 0;
		this.time = time;
		this.curve = curve;
	}

	drift() {
		const { view, now, rock, boat, seat } = this;
		const clock = now[CLOCK];
		const free = view.still ? 0 : 1;
		boat.x = now[BOAT_X] = view.home.x + (sin(clock * 0.17) * view.roam + rock.x) * free;
		boat.z = now[BOAT_Z] = view.home.z + (cos(clock * 0.13) * view.roam * 0.8 + rock.z) * free;
		boat.angle = now[BOAT_ANGLE] = view.lies + (sin(clock * 0.11) * 0.12 + rock.turn) * free;
		now[ROLL] = (sin(clock * 0.8) * 0.02 + rock.roll) * free;
		now[PITCH] = (cos(clock * 0.65) * 0.012 + rock.pitch) * free;
		seat.x = boat.x + cos(boat.angle) * SEAT.x;
		seat.z = boat.z - sin(boat.angle) * SEAT.x;
	}

	settle(heading, hold) {
		this.hold.set(this.holds[hold]);
		this.to = this.holds[hold];
		this.t = this.time = 1;
		this.aim = this.wantAim = this.spin = this.jerk = this.heave = this.give = this.glance = 0;
		this.face = this.look = heading;
		for (const key in this.rock) this.rock[key] = 0;
		const { now } = this;
		now[BODY] = now[HEAD] = now[LEGS] = heading;
		now[LEAN] = now[SWAY] = 0;
		this.drift();
		this.was.set(now);
	}

	step(dt, load, winding) {
		const { now, rock, boat, hold, from } = this;
		this.was.set(now);
		now[CLOCK] += dt;

		const before = now[BODY];
		const left = wrap(this.face - before);
		this.spin += (clamp(left * 10, -8, 8) - this.spin) * (1 - exp(-16 * dt));
		now[BODY] += this.spin * dt;
		now[LEGS] += wrap(now[BODY] - now[LEGS]) * (1 - exp(-5 * dt));
		if ((this.nextGlance -= dt) < 0) {
			this.glance = this.glance ? 0 : random() < 0.5 ? -0.7 : 0.8;
			this.nextGlance = this.glance ? 1.1 : between(4, 9);
		}
		now[HEAD] += wrap(clamp(wrap(this.look + (this.settled ? this.glance : 0) - now[BODY]), -1.2, 1.2) + now[BODY] - now[HEAD]) * (1 - exp(-(this.settled && this.glance ? 5 : 11) * dt));
		this.aim += (this.wantAim - this.aim) * (1 - exp(-7 * dt));

		this.t = min(1, this.t + dt / this.time);
		const e = this.curve ? this.t ** 2.1 : this.t * this.t * (3 - 2 * this.t);
		for (let k = 0; k < 5; k++) hold[k] = from[k] + (this.to[k] - from[k]) * e;
		this.jerk *= exp(-9 * dt);
		const strain = sqrt(load.x * load.x + load.y * load.y + load.z * load.z);
		this.give += (min(1, strain * 0.05) - this.give) * (1 - exp(-8 * dt));
		const lean = this.heave - this.give * 0.12 + (hold[0] - 0.36) * 0.22;
		const leaning = lean - now[LEAN];
		now[LEAN] += leaning * (1 - exp(-9 * dt));
		now[SWAY] += ((hold[1] - 0.1) * 0.3 + sin(now[CLOCK] * 0.5) * 0.012 - now[SWAY]) * (1 - exp(-7 * dt));
		now[CRANK] += winding * 4.5 * dt;
		now[WINDING] += ((winding > 0.2 ? 1 : 0) - now[WINDING]) * (1 - exp(-12 * dt));

		// The boat, pushed by the rod and by moving weight.
		const bow = cos(boat.angle);
		const abeam = sin(boat.angle);
		const push = (leaning * 5 + (hold[3] > 1 ? -1 : 0) * this.curve * 0.6) * 2.2;
		const fx = load.x + cos(now[BODY]) * push;
		const fz = load.z + sin(now[BODY]) * push;
		const along = fx * bow - fz * abeam;
		const across = fx * abeam + fz * bow;
		const sprung = (v, away, stiff, drag, force) => v + (force - away * stiff - v * drag) * dt;
		rock.vx = sprung(rock.vx, rock.x, 1.2, 1.5, fx * 0.028);
		rock.vz = sprung(rock.vz, rock.z, 1.2, 1.5, fz * 0.028);
		rock.vTurn = sprung(rock.vTurn, rock.turn, 0.9, 1.4, -across * 0.02 - this.spin * 0.05);
		rock.vRoll = sprung(rock.vRoll, rock.roll, 16, 1.7, across * 0.07);
		rock.vPitch = sprung(rock.vPitch, rock.pitch, 22, 2.4, -along * 0.02);
		rock.x += rock.vx * dt;
		rock.z += rock.vz * dt;
		rock.turn += rock.vTurn * dt;
		rock.roll += rock.vRoll * dt;
		rock.pitch += rock.vPitch * dt;
		this.drift();
	}

	grasp(tackle, atOnce) {
		const { now, hold, seat } = this;
		const body = now[BODY];
		const c = cos(body);
		const s = sin(body);
		const forward = hold[0] + now[LEAN] - this.give * 0.05;
		const right = hold[1] + now[SWAY];
		const x = seat.x + c * forward - s * right;
		const y = seat.y + hold[2];
		const z = seat.z + s * forward + c * right;
		const lift = hold[3] + this.jerk - this.give * 0.35;
		const a = body + this.aim;
		const up = sin(lift) * cos(hold[4]);
		const over = sin(lift) * sin(hold[4]);
		const dx = cos(a) * cos(lift) - sin(a) * over;
		const dz = sin(a) * cos(lift) + cos(a) * over;
		if (atOnce) tackle.present(x - dx * 0.2, y - up * 0.2, z - dz * 0.2, dx, up, dz);
		else tackle.hands(x - dx * 0.2, y - up * 0.2, z - dz * 0.2, dx, up, dz);
	}

	bearing(x, z) { return atan2(z - this.seat.z, x - this.seat.x); }
}

// --- Arms and legs ---

export const PARTS = 14;
const [TORSO, HAT, ARMS, LEG, ROD_HANDLE, BOB, BAIT] = [1, 2, 3, 7, 11, 12, 13];
export const UPPER = 0.33;
export const FORE = 0.36;
export const THIGH = 0.36;
export const SHIN = 0.36;

export class Rig {
	constructor() {
		this.parts = new Float32Array(PARTS * 16);
		this.numbers = new Float64Array(NUMBERS);
		for (let i = 0; i < PARTS; i++) this.parts[i * 16 + 15] = 1;
		this.hand = new Float64Array(6);
	}

	set(angler, tackle, blend) {
		const { parts: m, numbers: n } = this;
		for (let i = 0; i < NUMBERS; i++) n[i] = angler.was[i] + (angler.now[i] - angler.was[i]) * blend;

		const a = cos(n[ROLL]), b = sin(n[ROLL]), c = cos(n[BOAT_ANGLE]), d = sin(n[BOAT_ANGLE]), e = cos(n[PITCH]), f = sin(n[PITCH]);
		m[0] = c * e; m[1] = a * f + b * e * d; m[2] = b * f - a * e * d;
		m[4] = -c * f; m[5] = a * e - b * f * d; m[6] = b * e + a * f * d;
		m[8] = d; m[9] = -b * c; m[10] = a * c;
		m[12] = n[BOAT_X]; m[13] = 0; m[14] = n[BOAT_Z];

		const sx = m[12] + m[0] * SEAT.x + m[4] * SEAT.y;
		const sy = m[13] + m[1] * SEAT.x + m[5] * SEAT.y;
		const sz = m[14] + m[2] * SEAT.x + m[6] * SEAT.y;
		const bc = cos(n[BODY]), bs = sin(n[BODY]);
		const tx = (bc * n[LEAN] - bs * n[SWAY]) / 0.5 + m[4] * 0.8;
		const tz = (bs * n[LEAN] + bc * n[SWAY]) / 0.5 + m[6] * 0.8;
		this.place(TORSO, sx, sy, sz, bc, 0, bs, tx, 1, tz, -bs, 0, bc);
		const hc = cos(n[HEAD]), hs = sin(n[HEAD]);
		this.place(HAT, sx + tx * 0.62 + hc * 0.03, sy + 0.62, sz + tz * 0.62 + hs * 0.03, hc, 0, hs, 0, 1, 0, -hs, 0, hc);

		const { p, was } = tackle;
		const at = (i) => was[i] + (p[i] - was[i]) * blend;
		const g = GRIP * 3, u = BUTT * 3;
		const hx = at(u), hy = at(u + 1), hz = at(u + 2);
		let dx = at(g) - hx, dy = at(g + 1) - hy, dz = at(g + 2) - hz;
		const l = sqrt(dx * dx + dy * dy + dz * dz) || 1;
		dx /= l; dy /= l; dz /= l;
		this.bone(ROD_HANDLE, hx, hy, hz, dx, dy, dz, 0, -1, 0);

		for (let i = 0; i < 2; i++) {
			const side = i ? -1 : 1;
			const x = sx + tx * 0.44 - bs * 0.23 * side;
			const y = sy + 0.44;
			const z = sz + tz * 0.44 + bc * 0.23 * side;
			const round = i ? 0.035 * n[WINDING] : 0;
			let up = i ? 0.4 : 0.13;
			for (let tries = 0; tries < 8 && (hx + dx * up - x) ** 2 + (hy + dy * up - y) ** 2 + (hz + dz * up - z) ** 2 > 0.44; tries++) up -= 0.035;
			this.limb(ARMS + i * 2, x, y, z, hx + dx * up + cos(n[CRANK]) * round * dx, hy + dy * up + 0.02 + sin(n[CRANK]) * round, hz + dz * up + cos(n[CRANK]) * round * dz,
				UPPER, FORE, -bs * side * 0.9 - bc * 0.45, -0.55, bc * side * 0.9 - bs * 0.45, i);
		}

		const lc = cos(n[LEGS]), ls = sin(n[LEGS]);
		const turn = n[LEGS] + n[BOAT_ANGLE];
		const room = min(0.56, 0.36 / (abs(sin(turn)) + 0.001), cos(turn) < 0 ? 0.8 / -cos(turn) : 9);
		for (let i = 0; i < 2; i++) {
			const side = i ? -1 : 1;
			const spread = 0.115 * side;
			const fx = lc * room - ls * spread * 1.35;
			const fz = ls * room + lc * spread * 1.35;
			this.limb(LEG + i * 2, sx - ls * spread + lc * 0.04, sy + 0.1, sz + lc * spread + ls * 0.04, sx + fx, sy - 0.14, sz + fz, THIGH, SHIN, lc * 0.5 - ls * side * 0.25, 1, ls * 0.5 + lc * side * 0.25);
		}

		const k = 3;
		const tip = 6;
		let ux = at(tip) - at(k), uy = at(tip + 1) - at(k + 1), uz = at(tip + 2) - at(k + 2);
		const wet = clamp(1 - at(k + 1) * 5, 0, 1);
		const ul = sqrt(ux * ux + uy * uy + uz * uz) || 1;
		ux = (ux / ul) * (1 - wet * 0.65);
		uz = (uz / ul) * (1 - wet * 0.65);
		uy = uy / ul + wet * 1.1;
		const uu = sqrt(ux * ux + uy * uy + uz * uz) || 1;
		this.bone(BOB, at(k), at(k + 1), at(k + 2), ux / uu, uy / uu, uz / uu, 1, 0, 0.3);
		let vx = at(3) - at(0), vy = at(4) - at(1), vz = at(5) - at(2);
		const vl = sqrt(vx * vx + vy * vy + vz * vz) || 1;
		this.bone(BAIT, at(0), at(1), at(2), vx / vl, vy / vl, vz / vl, 0.2, 0.2, 1);
	}

	place(part, x, y, z, ax, ay, az, bx, by, bz, cx, cy, cz) {
		const { parts: m } = this;
		const o = part * 16;
		m[o] = ax; m[o + 1] = ay; m[o + 2] = az;
		m[o + 4] = bx; m[o + 5] = by; m[o + 6] = bz;
		m[o + 8] = cx; m[o + 9] = cy; m[o + 10] = cz;
		m[o + 12] = x; m[o + 13] = y; m[o + 14] = z;
	}

	/** Its y runs along (dx, dy, dz), and its x faces as nearly (px, py, pz) as it can. */
	bone(part, x, y, z, dx, dy, dz, px, py, pz) {
		const t = px * dx + py * dy + pz * dz;
		px -= dx * t; py -= dy * t; pz -= dz * t;
		const l = sqrt(px * px + py * py + pz * pz) || 1;
		px /= l; py /= l; pz /= l;
		this.place(part, x, y, z, px, py, pz, dx, dy, dz, py * dz - pz * dy, pz * dx - px * dz, px * dy - py * dx);
	}

	/** Two bones: three known sides, so the joint can only be in one place. */
	limb(part, x, y, z, tx, ty, tz, a, b, px, py, pz, hand = -1) {
		let dx = tx - x, dy = ty - y, dz = tz - z;
		const far = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
		dx /= far; dy /= far; dz /= far;
		const reach = min(far, (a + b) * 0.998);
		const along = (a * a - b * b + reach * reach) / (2 * reach);
		const out = sqrt(max(0, a * a - along * along));
		const t = px * dx + py * dy + pz * dz;
		px -= dx * t; py -= dy * t; pz -= dz * t;
		const l = sqrt(px * px + py * py + pz * pz) || 1;
		px /= l; py /= l; pz /= l;
		const ex = dx * along + px * out, ey = dy * along + py * out, ez = dz * along + pz * out;
		const fx = dx * reach - ex, fy = dy * reach - ey, fz = dz * reach - ez;
		this.bone(part, x, y, z, ex / a, ey / a, ez / a, px, py, pz);
		this.bone(part + 1, x + ex, y + ey, z + ez, fx / b, fy / b, fz / b, px, py, pz);
		if (hand >= 0) {
			this.hand[hand * 3] = x + dx * reach;
			this.hand[hand * 3 + 1] = y + dy * reach;
			this.hand[hand * 3 + 2] = z + dz * reach;
		}
	}
}

// --- What the fish make of the lure ---

const SEATS = 8;
const [COME, CIRCLE, NOSE, SHY, STALK, STRIKE] = [0, 1, 2, 3, 4, 5];
export const NOSE_AT = 0.42;
export const STRIKING = 2;

class Visitors {
	constructor(flock) {
		this.flock = flock;
		this.lure = { on: false, x: 0, y: 0, z: 0 };
		this.stir = 0;
		this.who = new Int16Array(SEATS).fill(-1);
		this.mood = new Uint8Array(SEATS);
		this.time = new Float32Array(SEATS);
		this.side = new Float32Array(SEATS);
		this.trust = new Float32Array(SEATS);
		this.sent = new Uint8Array(SEATS);
		this.look = 0;
		this.waited = 0;
		this.by = 6;
		this.nosing = 0;
		this.nips = 0;
	}

	begin(by) {
		this.clear();
		this.waited = 0;
		this.by = by;
		this.look = 0.7;
	}

	clear() {
		for (let n = 0; n < SEATS; n++) this.leave(n);
	}

	leave(n) {
		const i = this.who[n];
		if (i >= 0) this.flock.guest[i] = 0;
		this.who[n] = -1;
	}

	step(dt) {
		this.nips = 0;
		this.stir *= exp(-0.55 * dt);
		if (!this.lure.on) return -1;
		this.waited += dt;
		if ((this.look -= dt) < 0) {
			this.look = 0.35;
			this.invite();
		}
		let taken = -1;
		this.nosing = 0;
		for (let n = 0; n < SEATS; n++) if (this.who[n] >= 0 && this.mood[n] === NOSE) this.nosing++;
		for (let n = 0; n < SEATS; n++) if (this.who[n] >= 0 && this.visit(n, dt)) taken = this.who[n];
		return taken;
	}

	invite() {
		const { flock, lure, who } = this;
		const { kinds, y } = flock;
		const late = clamp((this.waited - this.by * 0.2) / (this.by * 0.3), 0, 1);
		// By half time, whoever is nearest will do.
		const alone = late === 1 && who.every((i, n) => i < 0 || (this.mood[n] === COME && !this.sent[n]));
		const start = (random() * kinds.length) | 0;
		for (let step = 0; step < kinds.length; step++) {
			const k = (start + step) % kinds.length;
			const kind = kinds[k];
			if (!kind.party) continue;
			let here = 0;
			for (let n = 0; n < SEATS; n++) if (who[n] >= 0 && flock.kind[who[n]] === k) here++;
			if (here >= kind.party && !alone) continue;
			const sees = alone ? 30 : kind.notice * (0.45 + this.stir * 0.6 + late * 0.8);
			if (!alone && random() > 0.25 + this.stir * 0.5 + late) continue;
			let best = -1;
			let least = sees * sees;
			for (let i = flock.first[k], last = i + flock.live[k]; i < last; i++) {
				if (flock.guest[i] || flock.since[i] < 1.5 || flock.fear[i] > 0.25) continue;
				const dx = lure.x - flock.x[i];
				const dz = lure.z - flock.z[i];
				let d2 = dx * dx + dz * dz + (y ? (lure.y - y[i]) ** 2 * 1.4 : 0);
				if (dx * cos(flock.heading[i]) + dz * sin(flock.heading[i]) < -0.5 * sqrt(d2)) d2 *= 3;
				d2 *= 1 + ((i * 0.618) % 1) * 0.8;
				if (d2 < least) {
					least = d2;
					best = i;
				}
			}
			if (best < 0) continue;
			const n = who.indexOf(-1);
			if (n < 0) return;
			who[n] = best;
			flock.guest[best] = 1;
			this.sent[n] = alone ? 1 : 0;
			this.mood[n] = COME;
			this.time[n] = 7;
			this.side[n] = random() < 0.5 ? -1 : 1;
			this.trust[n] = between(0, 0.35);
			this.look = kind.party > 3 ? 0.06 : 0.3;
			return;
		}
	}

	visit(n, dt) {
		const { flock, lure, mood, time, trust } = this;
		const i = this.who[n];
		const kind = flock.kinds[flock.kind[i]];
		if (flock.fear[i] > 0.3 && !this.sent[n]) {
			this.leave(n);
			return false;
		}
		const reach = flock.size[i] * NOSE_AT;
		const hx = cos(flock.heading[i]);
		const hz = sin(flock.heading[i]);
		const dx = lure.x - flock.x[i];
		const dz = lure.z - flock.z[i];
		// Seen from above there is no up and down.
		const dy = flock.y ? lure.y - flock.y[i] : 0;
		const tilt = flock.y ? flock.pitch[i] : 0;
		const level = reach * cos(tilt);
		const d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
		const mouth = sqrt((dx - hx * level) ** 2 + (dy - sin(tilt) * reach) ** 2 + (dz - hz * level) ** 2);
		const near = kind.close + reach;
		const hurry = clamp((this.waited - this.by * 0.62) / (this.by * 0.38), 0, 1.5);
		time[n] -= dt;
		trust[n] += dt * (kind.bold * (0.35 + this.stir * 0.8) + hurry * 0.9);
		let toward = 0;
		let round = 0;
		if (flock.glow) flock.glow[i] = min(0.4, flock.glow[i] + dt * 1.9);

		if (hurry > 1.1 && (trust[n] > 1 || this.sent[n]) && d < near * 1.6 && (mood[n] === CIRCLE || mood[n] === NOSE) && !this.mood.some((m, o) => m === STRIKE && this.who[o] >= 0)) {
			mood[n] = STRIKE;
			time[n] = 0.8;
			flock.guest[i] = STRIKING;
		}

		switch (mood[n]) {
			case COME: {
				toward = clamp((d - near) * 1.1, 0.3, kind.pace * (1.35 + hurry * 1.5) + 0.35 + hurry * 1.5);
				// This one was sent for, so it swims as fast as it must.
				if (this.sent[n]) toward = clamp((d - near) / max(0.3, this.by * 0.8 - this.waited), toward, 6);
				round = this.side[n] * 0.25;
				if (d < near * 1.25) {
					mood[n] = kind.stalks ? STALK : CIRCLE;
					time[n] = kind.stalks ? between(0.9, 1.8) : between(0.8, 2.2);
				} else if (time[n] < 0) this.leave(n);
				break;
			}
			case CIRCLE:
				toward = (d - near) * 1.6;
				round = this.side[n] * (0.45 + kind.pace * 0.3);
				if ((time[n] < 0 || trust[n] > 1) && this.nosing < 2) {
					this.nosing++;
					mood[n] = NOSE;
					time[n] = 2.5;
				}
				break;
			case NOSE:
				toward = clamp((d - reach) * 2.2, 0.16, 0.75 + hurry);
				if (mouth < 0.12 + reach * 0.12 + hurry * 0.15) {
					if (trust[n] > 1) return true;
					if (random() < 0.3 + kind.bold) this.nips++;
					mood[n] = SHY;
					time[n] = between(0.5, 1);
					this.side[n] = -this.side[n];
					trust[n] += 0.2;
				} else if (time[n] < 0) {
					mood[n] = CIRCLE;
					time[n] = between(0.6, 1.4);
				}
				break;
			case SHY:
				toward = -0.9;
				round = this.side[n] * 0.8;
				if (time[n] < 0) {
					mood[n] = CIRCLE;
					time[n] = between(0.5, 1.5);
					if (trust[n] < 0.55 && random() < 0.35) this.leave(n);
				}
				break;
			case STALK: {
				toward = clamp((d - near) * 0.5, -0.1, 0.3);
				const off = abs(wrap(atan2(dz, dx) - flock.heading[i]));
				if ((time[n] < 0 && off < 0.25 && trust[n] > 0.6) || hurry > 1.2) {
					mood[n] = STRIKE;
					time[n] = 1;
					flock.guest[i] = STRIKING;
				}
				break;
			}
			case STRIKE:
				toward = kind.stalks ? 8 : 4.5;
				if (mouth < 0.32) return true;
				if (time[n] < 0 && !this.sent[n]) this.leave(n);
				break;
		}
		flock.goX[i] = (dx / d) * toward - (dz / d) * round;
		flock.goZ[i] = (dz / d) * toward + (dx / d) * round;
		if (flock.y) flock.goY[i] = (dy / d) * max(toward, 0.35) * 1.3;
		return false;
	}
}

// --- The cast: what happens when ---

const WAKE = 0.045;
const EASY = { closest: 4.2, slack: 1.035, taut: 0.985, take: 2, tug: [0.22, 0.34] };

export class Cast {
	/**
	 * flock: the fish. water: something with touch(), for the ripples. manner: how near they can
	 * cast, how loosely the line lies (and while it is twitched), how fast slack is taken up, how
	 * hard a twitch is.
	 */
	constructor(flock, water, view, manner, holds) {
		Object.assign(this, { flock, water, view, manner: { ...EASY, ...manner } });
		this.angler = new Angler(view, holds);
		this.tackle = new Tackle();
		this.visitors = new Visitors(flock);
		this.float = { x: 0, y: 0, z: 0 };
		this.mark = { x: 0, y: 0, z: 0 };
		this.next = { waiting: false, x: 0, z: 0, byHand: false };
		this.phase = 'rest';
		this.t = 0;
		this.byHand = false;
		this.patience = 2;
		this.fish = -1;
		this.wind = 0;
		this.spare = HANG;
		this.least = HANG;
		this.needed = Infinity;
		this.again = false;
		this.twitch = 2;
		this.bobbed = 0;
		this.owed = 0;
		this.run = { strength: 0, way: 0, side: 1, time: 0 };
	}

	get clock() { return this.angler.now[0]; }

	go(phase) {
		this.phase = phase;
		this.t = 0;
	}

	aim(x, z) {
		const { seat } = this.angler;
		const dx = x - seat.x;
		const dz = z - seat.z;
		const d = hypot(dx, dz) || 1;
		const far = max(d, this.manner.closest);
		this.mark.x = seat.x + (dx / d) * far;
		this.mark.z = seat.z + (dz / d) * far;
		return atan2(dz, dx);
	}

	cast(x, z, byHand = false) {
		const { next, phase, angler } = this;
		if (phase !== 'rest' && phase !== 'wait') {
			Object.assign(next, { waiting: true, x, z, byHand });
			return;
		}
		next.waiting = false;
		this.byHand = byHand;
		this.visitors.clear();
		const to = this.aim(x, z);
		angler.face += wrap(to - angler.face);
		angler.look = to;
		angler.wantAim = 0;
		angler.change('lift', 0.26);
		this.go('lift');
	}

	anywhere() {
		const { flock, view, angler: { seat } } = this;
		for (let i = 0; i < 60; i++) {
			const j = Math.floor(random() * flock.live.at(-1)) + flock.first.at(-1);
			const x = i < 40 ? flock.x[j] + flock.vx[j] * 1.2 : between(-1, 1) * view.halfW;
			const z = i < 40 ? flock.z[j] + flock.vz[j] * 1.2 : between(-1, 1) * view.halfH;
			const d = hypot(x - seat.x, z - seat.z);
			if (view.open(x, z, 1.4) && d > 4 && d < 11) return { x, z };
		}
		return { x: seat.x - 4.4, z: seat.z + (view.open(seat.x - 4.4, seat.z + 2.8, 0) ? 2.8 : 0.3) };
	}

	/** How far under the float to fish. */
	depth() { return LEADER; }

	settle(x, z) {
		const { angler, tackle, flock } = this;
		angler.drift();
		const a = this.aim(x, z);
		this.visitors.clear();
		flock.caught = this.fish = -1;
		this.next.waiting = false;
		angler.settle(a, 'wait');
		tackle.weigh(0);
		tackle.hold = Infinity;
		tackle.pull.x = tackle.pull.y = tackle.pull.z = 0;
		angler.grasp(tackle, true);
		tackle.leader = this.depth(this.mark.x, this.mark.z);
		tackle.lay(this.mark.x, this.mark.z);
		for (let i = 0; i < 20; i++) tackle.step(1 / 30);
		tackle.was.set(tackle.p);
		this.go('wait');
		this.wind = 0;
		this.patience = 3;
		this.visitors.begin(6);
		this.tell();
	}

	shift(dx, dz) {
		const { tackle, mark, angler } = this;
		mark.x += dx;
		mark.z += dz;
		for (const row of [tackle.p, tackle.was])
			for (let i = 0; i < row.length; i += 3) {
				row[i] += dx;
				row[i + 2] += dz;
			}
		for (let i = 0; i < 6; i += 3) {
			tackle.grip[i] += dx;
			tackle.grip[i + 2] += dz;
		}
		if (this.fish >= 0) {
			this.flock.x[this.fish] += dx;
			this.flock.z[this.fish] += dz;
		}
		angler.was[1] += dx;
		angler.was[2] += dz;
		angler.drift();
		this.tell();
	}

	step(dt) {
		const { angler, tackle } = this;
		this.t += dt;
		this.wind = 0;
		this.spare = HANG;
		this.play(dt);
		angler.settled = this.phase === 'wait' || this.phase === 'rest';
		angler.step(dt, tackle.load, this.wind);
		angler.grasp(tackle);
		tackle.step(dt, this.wind, this.spare);
		if (this.phase === 'swing') this.letFly();
		this.touch(dt);
		this.tell();
	}

	tell() {
		const { float, tackle: { p }, flock, angler, visitors: { lure } } = this;
		float.x = p[FLOAT * 3];
		float.y = p[FLOAT * 3 + 1];
		float.z = p[FLOAT * 3 + 2];
		Object.assign(flock.boat, angler.boat);
		lure.on = this.phase === 'wait' && !this.view.still;
		lure.x = p[LURE * 3];
		lure.y = p[LURE * 3 + 1];
		lure.z = p[LURE * 3 + 2];
	}

	/** Let go when the float is already moving most nearly as it should. */
	letFly() {
		const { tackle, mark, angler, float } = this;
		const time = 0.42 + min(0.9, 0.041 * hypot(mark.x - float.x, mark.z - float.z));
		const before = this.needed;
		let best = time;
		this.needed = Infinity;
		for (let k = 0.75; k < 1.5; k += 0.1) {
			const needed = tackle.aim(mark.x, mark.z, time * k);
			if (needed > this.needed) continue;
			this.needed = needed;
			best = time * k;
		}
		if (angler.t < 1 && (this.needed < before || this.needed > 4.5)) return;
		if (this.needed > 5.5 && !this.again) {
			this.again = true;
			angler.change('back', 0.4);
			this.go('back');
			return;
		}
		this.again = false;
		tackle.aim(mark.x, mark.z, best);
		tackle.release();
		this.go('fly');
	}

	play(dt) {
		const { angler, tackle, visitors, next, float, mark } = this;
		const out = tackle.out;
		switch (this.phase) {
			case 'rest':
				if (out > HANG + 0.02) this.wind = min(5, 1 + (out - HANG) * 4);
				if (next.waiting && this.t > 0.5) this.cast(next.x, next.z, next.byHand);
				else if (this.t > this.patience) {
					const to = this.anywhere();
					this.cast(to.x, to.z);
				}
				break;

			case 'lift':
				this.wind = min(30, 4 + this.t * 90, 1.5 + (out - HANG) * 11);
				if (out < HANG + 0.12 && tackle.leader < LEADER + 0.05 && abs(wrap(angler.face - angler.now[6])) < 0.8 && this.t > 0.16) {
					angler.change('back', 0.36);
					tackle.cut(hypot(mark.x - float.x, mark.z - float.z) + 4);
					this.go('back');
				}
				break;

			case 'back':
				angler.heave = -0.05;
				if (this.t < 0.38) break;
				angler.change('through', clamp(0.72 - hypot(mark.x - float.x, mark.z - float.z) * 0.018, 0.36, 0.62), 1);
				angler.heave = 0.1;
				this.needed = Infinity;
				this.go('swing');
				break;

			case 'swing':
				break;

			case 'fly':
				if (this.t > 0.35) angler.change('wait', 0.7);
				angler.heave *= exp(-3 * dt);
				if (tackle.flying) break;
				this.flock.scare(float.x, float.z, 1.9);
				this.patience = this.byHand ? between(2.8, 4) : between(4, 6);
				visitors.begin(this.patience);
				visitors.stir = 0.8;
				this.twitch = between(1.4, 2.4);
				this.least = hypot(float.x - tackle.p[TIP * 3], float.z - tackle.p[TIP * 3 + 2]) * 0.6;
				this.go('wait');
				break;

			case 'wait':
				this.wait(dt, out);
				break;

			case 'fight':
				this.fight(dt, out);
				break;

			case 'land':
				angler.wantAim = 0;
				this.swim(dt, 0.12);
				if (this.t > 0.6) this.letGo();
				break;
		}
		if (this.phase === 'wait' || this.phase === 'fight' || this.phase === 'land') {
			const a = angler.bearing(float.x, float.z);
			angler.face += wrap(a - angler.face);
			angler.look = a;
		} else if (this.phase !== 'rest') angler.look = angler.bearing(mark.x, mark.z);
	}

	wait(dt, out) {
		const { angler, tackle, visitors, next, float } = this;
		const { p } = tackle;
		angler.change('wait', 0.7);
		const far = hypot(p[TIP * 3] - float.x, p[TIP * 3 + 1] - float.y, p[TIP * 3 + 2] - float.z);
		this.spare = max(this.least, far * this.manner.slack);
		if (this.t > 0.5 && out > this.spare) this.wind = min(6, (out - this.spare) * this.manner.take);
		if ((this.twitch -= dt) < 0 && this.t > 1) {
			this.twitch = between(1.6, 3.2);
			angler.jerk = between(...this.manner.tug);
			visitors.stir = min(1, visitors.stir + 0.55);
		}
		if (angler.jerk > 0.05) {
			this.spare = max(this.least, far * this.manner.taut);
			this.wind = 2.2;
		}
		const taker = visitors.step(dt);
		if (visitors.nips) tackle.v[LURE * 3 + 1] -= 2.6;
		if (taker >= 0) this.strike(taker);
		else if (next.waiting) this.cast(next.x, next.z, next.byHand);
		else if (this.t > this.patience + 6) {
			const to = this.anywhere();
			this.cast(to.x, to.z);
		}
	}

	strike(i) {
		const { angler, tackle, visitors, flock, run } = this;
		const kind = flock.kinds[flock.kind[i]];
		visitors.clear();
		this.fish = flock.caught = i;
		tackle.weigh(kind.weight);
		tackle.hold = kind.bite * 0.72;
		run.strength = 1;
		run.side = random() < 0.5 ? -1 : 1;
		run.time = between(0.5, 0.8);
		run.way = angler.bearing(flock.x[i], flock.z[i]) + run.side * 0.6;
		this.owed = 0;
		this.water.touch(this.float.x, this.float.z, this.clock, 0.7);
		tackle.v[FLOAT * 3 + 1] -= 4;
		angler.change('fight', 0.28);
		angler.jerk = 0.3;
		flock.alarm(i);
		this.go('fight');
	}

	fight(dt, out) {
		const { angler, tackle, run, flock, fish } = this;
		const kind = flock.kinds[flock.kind[fish]];
		const tip = tackle.p[TIP * 3 + 1];
		if ((run.time -= dt) < 0) {
			run.time = between(0.3, 0.65);
			run.side = -run.side;
			run.way = angler.bearing(this.float.x, this.float.z) + run.side * between(0.5, 1.15);
			if (run.strength > 0.45) flock.alarm(fish);
		}
		run.strength = max(0, 1 - max(0, this.t - 0.8) / (1.2 + kind.bite * 0.12));
		this.swim(dt, run.strength);
		angler.wantAim = -run.side * 0.55 * run.strength;
		tackle.hold = kind.bite * 0.72 + (1 - run.strength) * 12;
		const near = LENGTH * 0.45 + tip * 0.75;
		this.spare = near;
		this.wind = run.strength > 0.8 ? 0 : clamp(out * 1.05, 2, 8) * (1 - run.strength * 0.7) + max(0, this.t - 4) * 2;
		if (out < near + 1.6) angler.change('wait', 0.8);
		if (this.t > 2.4 && out < near + 0.12) this.go('land');
	}

	swim(dt, strength) {
		const { tackle, flock, run, fish: i, angler } = this;
		const { p, v, pull } = tackle;
		const kind = flock.kinds[flock.kind[i]];
		const home = angler.bearing(p[0], p[2]) + Math.PI;
		const tired = 1 - strength;
		const wantX = cos(run.way) * strength + cos(home) * tired;
		const wantZ = sin(run.way) * strength + sin(home) * tired;
		const able = kind.nimble * (0.6 + strength) + 1.5;
		const turn = clamp(wrap(atan2(wantZ, wantX) - flock.heading[i]) * 7, -able, able);
		flock.turn[i] += (turn - flock.turn[i]) * min(1, dt * 12);
		flock.heading[i] += flock.turn[i] * dt;
		const force = kind.bite * (this.phase === 'land' ? 0.05 : 0.3 + strength * 0.8) * (0.8 + 0.2 * sin(this.t * 21));
		pull.x = cos(flock.heading[i]) * force;
		pull.z = sin(flock.heading[i]) * force;
		pull.y = clamp((-0.14 - strength * 0.35 - p[1]) * 14 - v[1] * 2, -1.6, 1.6) * (0.3 + kind.weight * 3);
		const speed = hypot(v[0], v[2]);
		flock.phase[i] += dt * (9 + strength * 16 + min(8, speed * 2));
		flock.stroke[i] += (0.5 + strength * 0.8 - flock.stroke[i]) * min(1, dt * 8);
		if (flock.glow) flock.glow[i] += ((this.phase === 'land' ? 1 : 0.85) - flock.glow[i]) * (1 - exp(-3 * dt));
	}

	letGo() {
		const { flock, tackle, fish: i, angler } = this;
		const away = angler.bearing(flock.x[i], flock.z[i]) + (random() < 0.5 ? 0.6 : -0.6);
		this.water.touch(flock.x[i], flock.z[i], this.clock, 0.6);
		flock.caught = this.fish = -1;
		flock.free(i, away);
		tackle.weigh(0);
		tackle.hold = Infinity;
		tackle.pull.x = tackle.pull.y = tackle.pull.z = 0;
		angler.change('rest', 0.8);
		this.patience = between(2.2, 4.2);
		this.go('rest');
	}

	// --- What touches the water ---

	touch(dt) {
		const { tackle, water, clock, fish, flock } = this;
		const { p, was, v, landed, landings } = tackle;
		const k = FLOAT * 3;
		if (tackle.splash) water.touch(p[k], p[k + 2], clock, min(1, tackle.splash / 6));
		for (let n = 0, made = 0; n < landings && made < 3; n += 2, made++) water.touch(p[landed[n] * 3], p[landed[n] * 3 + 2], clock, 0.035, 0.9);
		const wet = abs(p[k + 1]) < 0.16;
		this.bobbed += dt;
		const bob = abs(v[k + 1]);
		if (wet && this.phase !== 'fly' && this.t > 0.25 && bob > 0.35 && this.bobbed > 0.14) {
			this.bobbed = 0;
			water.touch(p[k], p[k + 2], clock, min(0.22, bob * 0.12), 1.6);
		}
		// Many small touches add up to a wake.
		if (wet) this.wake(was[k], was[k + 2], p[k], p[k + 2], dt);
		if (fish < 0) return;
		flock.vx[fish] = v[0];
		flock.vz[fish] = v[2];
		const reach = flock.hang(fish, p);
		if (p[1] > -0.24 && this.bobbed > 0.2 && (this.phase === 'land' || this.run.strength > 0.15)) {
			this.bobbed = 0;
			const back = reach * 1.1;
			water.touch(flock.x[fish] - cos(flock.heading[fish]) * back, flock.z[fish] - sin(flock.heading[fish]) * back, clock, min(0.6, 0.2 + flock.kinds[flock.kind[fish]].bite * 0.045), 1.8);
		}
	}

	wake(x, z, toX, toZ, dt) {
		const far = hypot(toX - x, toZ - z);
		if (far < 0.004) return;
		const strength = min(1, far / dt / 4) ** 2 * 0.058;
		let at = WAKE - this.owed;
		for (; at <= far; at += WAKE) {
			const k = at / far;
			this.water.touch(x + (toX - x) * k, z + (toZ - z) * k, this.clock - dt * (1 - k), strength, 0.9);
		}
		this.owed = far - at + WAKE;
	}
}
