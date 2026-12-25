// The frozen lake from above: the size of things, input, what the angler is doing, and the order
// things are drawn in. Places are in CSS pixels.

import { Clock, clamp, fit, nextFrame, ready, room } from '../common.js';
import { DRILL, Figure, FigureArt, REACH } from './figure.js';
import { FishArt, LURE_DEEP, Shoal } from './fish.js';
import { Snow } from './snow.js';
import { HOLES, SLOTS, Strokes, Surface } from './surface.js';

const { PI, abs, atan2, ceil, cos, exp, hypot, max, min, random, sin } = Math;
const root = document.documentElement;
const mix = (a, b, t) => a + (b - a) * t;
const soft = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const near = (rate, dt) => 1 - exp(-rate * dt);
const FREEZE = 0.95; // seconds
const TURNS = 5.5; // of the auger, to get through
const DEEP = 0.34; // metres of ice
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export async function mountScene({ stage, canvas, gl, words, onCast, onLost, onBack }) {
	let width = 0, height = 0, ratio = 1, sharpness = 2;
	let snow, shoal, figure, home, boxes = [], brushSize = 42, holeSize = 17;
	let holes = []; // { x, y, r, open, done, stirred, force }
	let act = null; // what the angler is doing: { name, t, hole }
	let plan = null; // and then: a hole to fish at, or 'roam'
	let lure = null;
	let time = 0;
	let picture = null;
	let winter = 1; // how far the lake has frozen
	let thaw = null; // while it is freezing or melting: { to(), done() }
	const lean = [0, 0], wantLean = [0, 0];
	const powder = [], flakes = [];
	const clock = new Clock(stage, { ready: () => snow && picture, step, draw, pose, look, less, loose: true });

	// --- Laying it out ---

	/** Fit the picture to the window. True if everything had to be laid out again. */
	function layout() {
		const [w, h] = [stage.clientWidth, stage.clientHeight];
		if (!w || !h) return false;
		[, , ratio] = fit(stage, canvas, min(sharpness, Math.sqrt(3.4e6 / (w * h))));
		const fresh = !snow || w !== width || abs(h - height) >= 1;
		if (fresh) {
			width = w;
			height = h;
			for (const piece of arrange()) void piece;
		}
		if (picture && (fresh || !picture.surface.below || picture.surface.ratio !== ratio)) picture.surface.resize(width, height, ratio, snow, [home.x, home.y]);
		return fresh;
	}

	/** In pieces, so that whatever is on the screen meanwhile need not wait. */
	function* arrange() {
		const about = root.classList.contains('about');
		const part = room(width, height, about);
		const stand = stage.getBoundingClientRect();
		boxes = words().map((el) => { const r = el.getBoundingClientRect(); return [r.left - stand.left, r.top - stand.top, r.right - stand.left, r.bottom - stand.top]; });
		if (about) boxes.push(width > 900 ? [0, 0, part.left, height] : [0, part.bottom, width, height]); // what there is to read
		const wide = part.right - part.left, tall = part.bottom - part.top;
		const slim = wide < 760;
		const scale = about ? clamp(min(wide, tall * 1.4) / 8.6, 46, 84) : clamp(min(width, height * 1.3) / 13.2, 62, 98);
		brushSize = clamp(scale * 0.52, 34, 48);
		holeSize = scale * 0.205;
		home = { x: part.left + wide * part.x, y: part.top + tall * part.y };
		if (!about && slim) home.x = width * 0.5;
		if (about && width <= 900) { // a small place, just under the words
			home.y = part.bottom - 74;
			for (const box of boxes.slice(0, 2)) box[3] -= 24;
		}
		snow = new Snow(width, height);
		yield* snow.fall(boxes);
		yield* sweep(slim ? min(1, wide / 560, tall / 560) : clamp(width / 1290, 0.85, 1.5), slim);

		const reach = scale / 84;
		const at = { x: home.x - 4 * reach, y: home.y - 10 * reach };
		const facing = slim ? -2.2 : -2.72;
		const [x, y] = [at.x - cos(facing) * REACH * scale, at.y - sin(facing) * REACH * scale];
		trail(x, y, scale);
		snow.press(x, y, 0, 0.16 * scale, 0.16 * scale);
		figure = new Figure(x, y, facing, scale);
		for (const f of figure.feet) boot(f.x + cos(f.a) * 0.045 * scale, f.y + sin(f.a) * 0.045 * scale, f.a);
		holes = [];
		const hole = make(at.x, at.y);
		open(hole);
		Object.assign(figure.hole, { x: at.x, y: at.y });
		for (let i = 0; i < 14; i++) { snow.settle(); yield; }
		snow.keepAs();
		snow.survey([0, 0, snow.cols, snow.rows]);
		shoal = new Shoal(width, height, home, snow);
		act = { name: 'fish', t: 9, hole };
		plan = null;
		lure = shoal.lure = { x: at.x, y: at.y, deep: LURE_DEEP, home: hole, vx: 0, vy: 0 };
		powder.length = flakes.length = 0;
		const many = Math.round(clamp((width * height) / 42000, 8, 34));
		for (let i = 0; i < many; i++) flakes.push({ x: random() * width, y: random() * height, z: random() * 260, s: random() });
	}

	/** A few strokes of the brush, made before anyone sees: the clear place on arrival. */
	function* sweep(reach, slim) {
		function* stroke(points, r) {
			let last = null;
			for (let i = 0; i <= 60; i++) {
				const u = (i / 60) * (points.length - 1), k = min(points.length - 2, u | 0), t = soft(u - k);
				const spot = [0, 1].map((n) => (n ? home.y : home.x) + mix(points[k][n], points[k + 1][n], t) * reach);
				if (last) snow.brush(...last, ...spot, r * max(0.66, reach));
				last = spot;
				if (i % 6 === 0) yield;
			}
			for (let i = 0; i < 5; i++) { snow.settle(); yield; }
		}
		// Each overlaps the last, so that no ridge is left between them.
		for (const pass of [0, 1, 2]) {
			yield* stroke([[-60, -34], [40, -62], [172, -78]], 40);
			yield* stroke([[196, -40], [70, -22], [-130, 26 - pass * 8]], 44);
			yield* stroke([[-186, 62], [-50, 26], [120, 4], [214, -8]], 46);
			yield* stroke([[176, 34], [60, 48], [-60, 78], [-150, 104]], 44);
			yield* stroke([[-60, 108], [60, 84], [140, 62]], 38);
		}
		snow.tidy(home.x + 14 * reach, home.y + 14 * reach, 178 * reach, 78 * reach + (slim && reach > 0.6 ? 12 : 0), -0.24, 12);
		for (let i = 0; i < 6; i++) { snow.settle(); yield; }
		snow.changed.length = 0;
	}

	const boot = (x, y, a) => snow.press(x, y, a, 0.17 * figureScale(), 0.085 * figureScale());
	const figureScale = () => holeSize / 0.205;

	/** The steps they came by, from the edge of the picture to the stool. */
	function trail(x, y, scale) {
		// Where there is little room beside them, they came down from further up.
		const tight = width - x < 300 && !root.classList.contains('about');
		const from = [width + 30, max(40, y - (tight ? 300 : (width - x) * 0.32))];
		const bend = tight ? [mix(x, width, 0.5), y - 170] : [mix(x, from[0], 0.45), y + 0.35 * scale];
		const far = hypot(from[0] - bend[0], from[1] - bend[1]) + hypot(bend[0] - x, bend[1] - y);
		const steps = ceil(far / (0.4 * scale));
		const along = (t, k) => mix(mix(from[k], bend[k], t), mix(bend[k], [x, y][k], t), t);
		for (let i = 0; i < steps - 1; i++) {
			const t = i / steps, a = atan2(along(t + 0.02, 1) - along(t, 1), along(t + 0.02, 0) - along(t, 0)), side = i % 2 ? 0.11 : -0.11;
			boot(along(t, 0) - sin(a) * side * scale, along(t, 1) + cos(a) * side * scale, a + side * 0.5);
		}
	}

	const fishing = () => act.name === 'fish' && lure;
	const covered = (x, y, pad) => boxes.some(([l, t, r, b]) => x > l - pad && x < r + pad && y > t - pad && y < b + pad);
	const off = (x, y, pad) => x < pad || y < pad || x > width - pad || y > height - pad;

	// --- Holes ---

	function make(x, y) {
		const hole = { x, y, r: 0, open: 0, done: false, stirred: -9, force: 1 };
		holes.push(hole);
		while (holes.length > HOLES) holes.shift();
		return hole;
	}

	/** They are through. */
	function open(hole) {
		Object.assign(hole, { r: holeSize, open: 1, done: true });
		snow.spread(hole.x, hole.y, holeSize * 2.1);
		snow.melt(hole.x, hole.y, holeSize);
		snow.shavings(hole.x, hole.y, holeSize, 0.9);
		snow.melt(hole.x, hole.y, holeSize);
	}

	function puff(x, y, r, n, out, up, big = 0) {
		if (clock.still) return;
		for (let i = 0; i < n && powder.length < 260; i++) {
			const a = random() * 6.28, v = out * (0.4 + random());
			powder.push({ x: x + cos(a) * r, y: y + sin(a) * r, z: 2, vx: cos(a) * v, vy: sin(a) * v, vz: up * (0.4 + random()), s: 1.3 + random() * 2.4 + big, a: 0.9 });
		}
	}

	// --- What a visitor can do ---

	let busy = 0; // when the snow was last brushed
	let heard = [-99, 0, 0];
	function brush(x0, y0, x1, y1) {
		const was = snow.at(x1, y1);
		snow.brush(x0, y0, x1, y1, brushSize);
		busy = time;
		const far = hypot(x1 - x0, y1 - y0);
		// Some of it flies up.
		if (!clock.still && was > 2) {
			const n = min(9, far * 0.14 + random());
			for (let i = 1; i < n && powder.length < 260; i++) {
				const t = random(), a = atan2(y1 - y0, x1 - x0) + (random() - 0.5) * 2.4, v = min(190, far * 5) * (0.3 + random() * 0.8);
				powder.push({ x: mix(x0, x1, t) + cos(a) * brushSize * 0.8, y: mix(y0, y1, t) + sin(a) * brushSize * 0.8, z: 5, vx: cos(a) * v, vy: sin(a) * v, vz: 40 + random() * 110, s: 1.2 + random() ** 3 * 3.4, a: 0.5 + random() * 0.5 });
			}
		}
		if (time - heard[0] > 0.9 && hypot(x1 - heard[1], y1 - heard[2]) > 110) {
			heard = [time, x1, y1];
			shoal.opened(x1, y1);
		}
		if (clock.still) redraw();
	}

	/** Go there and fish, through a new hole unless there is one. */
	function fishAt(x, y) {
		const pad = holeSize * 2.2;
		x = clamp(x, pad, width - pad);
		y = clamp(y, pad, height - pad);
		if (covered(x, y, holeSize * 2)) return;
		onCast();
		let hole = holes.find((h) => h.done && h.open > 0.5 && hypot(h.x - x, h.y - y) < h.r * 2.3);
		if (hole && act.hole === hole && !plan && (fishing() || act.name === 'drop')) return splash(hole);
		if (!hole) {
			// No two holes may run into each other.
			for (const h of holes) {
				const d = hypot(x - h.x, y - h.y) || 1, need = holeSize * 3.4;
				if (d < need) [x, y] = [h.x + ((x - h.x) / d) * need, h.y + ((y - h.y) / d) * need];
			}
			hole = { x, y, planned: true };
			puff(x, y, holeSize * 0.5, 9, 70, 90);
			shoal.startle(x, y, 120);
		}
		shoal.opened(x, y);
		go(hole);
	}

	function splash(hole) {
		hole.stirred = time;
		hole.force = 1.4;
		if (lure) lure.vy += 60;
		shoal.startle(hole.x, hole.y, 70);
		if (clock.still) redraw();
	}

	/** Drill right in front of them. */
	function drillHere() {
		for (const turn of [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.5, -2.5, PI]) {
			const a = figure.heading + turn, [x, y] = [figure.x + cos(a) * DRILL * figure.scale, figure.y + sin(a) * DRILL * figure.scale];
			if (!covered(x, y, holeSize * 2.2) && !off(x, y, holeSize * 2.2) && !holes.some((h) => hypot(h.x - x, h.y - y) < holeSize * 3)) return fishAt(x, y);
		}
	}

	/** A new plan. Whatever they are in the middle of is brought to an end first. */
	function go(to) {
		if (clock.still) return to === 'roam' ? undefined : settleAt(to);
		plan = to;
		const { name } = act;
		if (name === 'fish' || name === 'drop') next('reel');
		else if (name === 'sit') next('rise');
		else if (name === 'walk' || name === 'turn' || name === 'roam') begin();
	}

	const next = (name, hole = act.hole) => { act = { name, t: 0, hole }; };

	/** On their feet, with everything in their hands. */
	function begin() {
		const hole = plan;
		plan = null;
		if (hole === 'roam' || !hole) return next('roam', null);
		next('walk', hole);
		route(hole);
	}

	/** Which side of the hole to stand: the one they come from, if there is room. */
	function side(hole) {
		const far = REACH * figure.scale;
		const from = atan2(figure.y - hole.y, figure.x - hole.x);
		for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, PI]) {
			const x = hole.x + cos(from + turn) * far, y = hole.y + sin(from + turn) * far;
			if (!off(x, y, 34) && !covered(x, y, 48) && !holes.some((h) => h !== hole && hypot(h.x - x, h.y - y) < h.r * 2.6)) return from + turn;
		}
		return from;
	}

	function route(hole) {
		const a = side(hole), far = (hole.planned ? DRILL : REACH) * figure.scale;
		const to = { x: hole.x + cos(a) * far, y: hole.y + sin(a) * far };
		const points = [to];
		// Go round the words, not over them.
		const [, , r, b] = boxes[0];
		let hits = false;
		for (let i = 0; i <= 30; i++) hits ||= covered(mix(figure.x, to.x, i / 30), mix(figure.y, to.y, i / 30), 34);
		if (hits) points.unshift({ x: min(width - 40, r + 52), y: min(height - 40, b + 52) });
		// And round the hole in front of them.
		const first = points[0], ahead = atan2(first.y - figure.y, first.x - figure.x);
		for (const h of holes) {
			const dx = h.x - figure.x, dy = h.y - figure.y;
			const along = dx * cos(ahead) + dy * sin(ahead), over = -dx * sin(ahead) + dy * cos(ahead);
			if (h !== hole && along > 0 && along < hypot(first.x - figure.x, first.y - figure.y) && abs(over) < h.r * 2.4) {
				const out = (over > 0 ? -1 : 1) * h.r * 3.1;
				points.unshift({ x: figure.x + cos(ahead) * along - sin(ahead) * (over + out), y: figure.y + sin(ahead) * along + cos(ahead) * (over + out) });
				break;
			}
		}
		let long = 0, last = figure;
		for (const p of points) { long += hypot(p.x - last.x, p.y - last.y); last = p; }
		figure.walk(points.map((p) => [p.x, p.y]), clamp(long / 2.2, figure.scale * 1.6, figure.scale * 4.2));
	}

	/** For people who would rather nothing moved: they are simply there. */
	function settleAt(hole) {
		const a = side(hole);
		if (hole.planned) {
			hole = make(hole.x, hole.y);
			open(hole);
		}
		stand(hole.x + cos(a) * REACH * figure.scale, hole.y + sin(a) * REACH * figure.scale, a + PI);
		Object.assign(figure, { sit: 1, load: 0, lying: 1, upright: 0 });
		Object.assign(figure.stool, { x: figure.x, y: figure.y, a: figure.heading });
		figure.plant();
		figure.putDown();
		figure.pose();
		next('fish', hole);
		plan = null;
		lure = shoal.lure = { x: hole.x, y: hole.y, deep: LURE_DEEP, home: hole, vx: 0, vy: 0 };
		// Bring a few fish over, as they would have come by now.
		shoal.fish.filter((f) => f.kind === 1).slice(0, 3).forEach((f, i) => { const b = i * 2.1 + 0.6; Object.assign(f, { x: hole.x + cos(b) * 74, y: hole.y + sin(b) * 74, heading: b + PI, lit: 1 }); });
		redraw();
	}

	const stand = (x, y, heading) => Object.assign(figure, { x, y, heading, path: [] });

	// --- Being led: by the arrow keys, or by the hand ---

	const held = new Set();
	let hand = null; // where a finger is leading them

	/** Which way they are being led, or null. */
	function led() {
		if (hand) {
			const dx = hand[0] - figure.x, dy = hand[1] - figure.y, d = hypot(dx, dy);
			return d < 16 ? null : [dx / d, dy / d, clamp(d / (figure.scale * 1.1), 0.5, 1.5)];
		}
		let x = 0, y = 0;
		for (const key of held) { x += ARROWS[key][0]; y += ARROWS[key][1]; }
		const d = hypot(x, y);
		return d ? [x / d, y / d, 1] : null;
	}

	/** Keep them out of the water, off the words, and in the picture. */
	function keepClear() {
		for (const h of holes) {
			const dx = figure.x - h.x, dy = figure.y - h.y, d = hypot(dx, dy) || 1, need = holeSize + 0.2 * figure.scale;
			if (d < need) { figure.x = h.x + (dx / d) * need; figure.y = h.y + (dy / d) * need; }
		}
		for (const [l, t, r, b] of boxes) {
			const pad = 48;
			const out = [figure.x - (l - pad), r + pad - figure.x, figure.y - (t - pad), b + pad - figure.y];
			if (min(...out) <= 0) continue;
			const least = out.indexOf(min(...out.map((v, i) => ([l, width - r, t, height - b][i] > 80 ? v : 1e9))));
			if (least === 0) figure.x = l - pad; else if (least === 1) figure.x = r + pad; else if (least === 2) figure.y = t - pad; else if (least === 3) figure.y = b + pad;
		}
		figure.x = clamp(figure.x, 30, width - 30);
		figure.y = clamp(figure.y, 34, height - 34);
	}

	// --- A moment ---

	function step(dt) {
		time += dt;
		act.t += dt;
		for (const h of holes) {
			if (!h.done) continue;
			h.open = h === act.hole ? min(1, h.open + dt) : max(0, h.open - dt / 40); // freezing over
			if (time - busy < 0.5 || time - h.stirred < 1.5) snow.melt(h.x, h.y, h.r);
		}
		holes = holes.filter((h) => !h.done || h.open > 0);
		live(dt);
		if (lure) swing(dt);
		shoal.nudge = 0;
		shoal.step(dt);

		if (snow.loose) snow.settle();
		snow.drift(dt);

		for (let i = powder.length - 1; i >= 0; i--) {
			const p = powder[i];
			const drag = exp(-2.6 * dt);
			p.vx = p.vx * drag + 5 * dt;
			p.vy = p.vy * drag + 4 * dt;
			p.vz -= 330 * dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.z += p.vz * dt;
			if (p.z < 0) powder.splice(i, 1);
		}
		for (const f of flakes) {
			f.z -= (15 + f.s * 11) * dt;
			f.x += (9 + sin(time * 0.8 + f.s * 40) * 8) * dt;
			f.y += (7 + cos(time * 0.7 + f.s * 70) * 7) * dt;
			if (f.z < 0) Object.assign(f, { x: random() * width, y: random() * height, z: 260 });
		}
		// The eye leans toward the pointer, and wanders a little when nobody is there.
		for (const k of [0, 1]) lean[k] += (wantLean[k] + sin(time * (0.23 + k * 0.08)) * 0.012 - lean[k]) * near(3, dt);
	}

	/** The angler, one thing after another. */
	function live(dt) {
		const { hole } = act;
		const { scale } = figure;
		const seated = act.name === 'fish' || act.name === 'drop' || act.name === 'reel';
		if (led() && act.name !== 'roam' && plan !== 'roam') {
			onCast();
			go('roam');
		}
		figure.pull += ((shoal.hooked ? 0.85 + sin(time * 9) * 0.15 : 0) - figure.pull) * near(7, dt);
		figure.look += ((act.name === 'fish' ? sin(time * 0.31) ** 9 * 0.8 : act.name === 'roam' && figure.pace < 5 ? sin(time * 0.7) ** 3 * 0.6 : 0) - figure.look) * near(4, dt);
		const to = (name, want, takes) => { const v = figure[name]; figure[name] = v < want ? min(want, v + dt / takes) : max(want, v - dt / takes); return figure[name] === want; };
		if (!seated) figure.lift = 0;

		if (act.name === 'reel') {
			if (shoal.hooked) shoal.release();
			to('lift', 1, 0.16);
			if (lure && (lure.deep -= dt * 800) < 0) lure = shoal.lure = null;
			if (act.t > 0.16) {
				lure = shoal.lure = null;
				next('rise');
			}
		} else if (act.name === 'rise') {
			const up = to('sit', 0, 0.26);
			const got = to('lying', 0, 0.3);
			if (figure.sit < 0.6 && to('load', 1, 0.2) && up && got) begin();
		} else if (act.name === 'roam') {
			const way = led();
			if (way) figure.walk([[figure.x + way[0] * 70, figure.y + way[1] * 70]], scale * 2.1 * way[2], true);
			else if (figure.led) figure.walk([], 0);
			if (plan && plan !== 'roam') begin();
		} else if (act.name === 'walk') {
			if (figure.arrived) next('turn');
		} else if (act.name === 'turn') {
			const turn = atan2(hole.y - figure.y, hole.x - figure.x) - figure.heading;
			const left = turn - PI * 2 * Math.round(turn / (PI * 2));
			figure.heading += clamp(left * 10, -7, 7) * dt;
			if (abs(left) < 0.05) {
				if (hole.planned) {
					next('drill', make(hole.x, hole.y));
					Object.assign(figure.hole, { x: hole.x, y: hole.y, deep: 0 });
					Object.assign(figure.stool, behind());
				} else if (hole.open > 0.3) next('settle');
				else begin(); // it froze over on the way
			}
		} else if (act.name === 'drill') drill(hole, dt, to);
		else if (act.name === 'stow') {
			// Out of the hole, and down on the ice beside them.
			figure.hole.deep = max(0, figure.hole.deep - dt * 1.5);
			if (figure.hole.deep > 0.02) return walk(dt);
			if (plan) { // no, somewhere else
				const ready = to('upright', 0, 0.3);
				if (to('load', 1, 0.3) && ready) begin();
			} else {
				to('upright', 0, 0.45);
				if (to('lying', 1, 0.45)) next('settle');
			}
		} else if (act.name === 'settle') {
			// Back to where the stool is, and sit down on it.
			const x = hole.x - cos(figure.heading) * REACH * scale, y = hole.y - sin(figure.heading) * REACH * scale;
			const d = hypot(x - figure.x, y - figure.y);
			if (figure.load === 1) Object.assign(figure.stool, { x, y, a: figure.heading });
			if (figure.lying === 0) figure.putDown(x, y);
			to('load', 0, 0.3);
			to('lying', 1, 0.45);
			if (d > 1) { figure.x += ((x - figure.x) / d) * min(d, 95 * dt); figure.y += ((y - figure.y) / d) * min(d, 95 * dt); }
			else {
				if (figure.sit === 0) snow.press(x, y, 0, 0.16 * scale, 0.16 * scale);
				if (to('sit', 1, 0.42) && figure.load === 0 && figure.lying === 1) {
					next(plan ? 'rise' : 'drop');
					if (!plan) lure = { x: hole.x, y: hole.y, deep: -12, home: hole, vx: 0, vy: 0 };
				}
			}
		} else if (act.name === 'drop') {
			const before = lure.deep;
			lure.deep += dt * (lure.deep < 0 ? 60 : 24 + (LURE_DEEP - lure.deep) * 1.7);
			if (before < 0 && lure.deep >= 0) { hole.stirred = time; hole.force = 0.9; }
			if (lure.deep > 20) shoal.lure = lure;
			if (lure.deep > LURE_DEEP - 3) { shoal.patience = 5 + random() * 3; next('fish'); }
		}
		walk(dt);
	}

	const behind = () => ({ x: act.hole.x - cos(figure.heading) * REACH * figure.scale, y: act.hole.y - sin(figure.heading) * REACH * figure.scale, a: figure.heading });

	function walk(dt) {
		figure.step(dt, boot, (to) => {
			for (const h of holes) {
				const dx = to[0] - h.x, dy = to[1] - h.y, d = hypot(dx, dy) || 1, need = holeSize + 0.17 * figure.scale;
				if (d < need) { to[0] = h.x + (dx / d) * need; to[1] = h.y + (dy / d) * need; }
			}
		});
		if (act.name === 'roam') keepClear();
	}

	/** Lean on the auger and turn it, until it goes through. */
	function drill(hole, dt, to) {
		to('load', 0, 0.3);
		if (!to('upright', 1, 0.34)) return;
		const at = figure.hole;
		// Slow to bite, then quick, and a jolt as it goes through.
		hole.speed = mix(hole.speed ?? 0, TURNS * PI * 2 / 1.75, near(4, dt));
		figure.spin += hole.speed * dt;
		at.deep += (DEEP / (TURNS * PI * 2)) * hole.speed * dt;
		const through = at.deep / DEEP;
		hole.r = holeSize * soft(0.3 + through * 4);
		if (hole.r > holeSize * 0.9 && !hole.cleared) {
			hole.cleared = true;
			snow.spread(hole.x, hole.y, holeSize * 2.1);
			shoal.startle(hole.x, hole.y, 150);
		}
		snow.melt(hole.x, hole.y, hole.r);
		hole.waste = (hole.waste ?? 0) + dt * 260 * soft(through * 3);
		if (hole.waste > 12) {
			snow.shavings(hole.x, hole.y, holeSize, 0.8, hole.waste | 0);
			puff(hole.x, hole.y, holeSize, 1, 60, 80);
			hole.waste = 0;
		}
		if (through < 1) return;
		Object.assign(hole, { done: true, open: 1, r: holeSize, stirred: time, force: 1.6 });
		puff(hole.x, hole.y, holeSize * 0.6, 18, 80, 130, 0.6);
		shoal.opened(hole.x, hole.y);
		figure.putDown(...Object.values(behind()));
		next('stow');
	}

	/** The lure swings under the hole like the weight it is. */
	function swing(dt) {
		const { hole } = act;
		if (shoal.hooked) {
			const f = shoal.hooked;
			lure.x = f.x + cos(f.heading) * f.size * 0.43;
			lure.y = f.y + sin(f.heading) * f.size * 0.43;
			if (random() < dt * 7) { hole.stirred = time; hole.force = 0.8; }
			return;
		}
		if (shoal.nudge) {
			lure.vx += cos(shoal.nudgeFrom) * 34;
			lure.vy += sin(shoal.nudgeFrom) * 34;
			if (time - hole.stirred > 0.5) { hole.stirred = time; hole.force = 0.45; }
		}
		lure.vx += (-(lure.x - lure.home.x) * 9 - lure.vx * 1.7) * dt + sin(time * 1.7) * 0.25;
		lure.vy += (-(lure.y - lure.home.y) * 9 - lure.vy * 1.7) * dt;
		lure.x += lure.vx * dt;
		lure.y += lure.vy * dt;
	}

	// --- The picture ---

	async function paint() {
		const made = { surface: new Surface(gl), art: new FishArt(gl), strokes: new Strokes(gl) };
		await nextFrame();
		made.figures = new FigureArt(gl);
		const { surface, art, strokes, figures } = made;
		await ready(gl, [...surface.shaders, art.look, ...strokes.shaders, figures.look, figures.shade], SLOTS);
		if (gl.isContextLost()) return;
		const style = getComputedStyle(root);
		figures.colour((name) => style.getPropertyValue(`--${name}`).trim());
		picture = made;
	}

	const holeNumbers = new Float32Array(HOLES * 4), stirNumbers = new Float32Array(HOLES * 4);
	function draw() {
		const { surface, art, strokes, figures } = picture;
		surface.load(snow);
		const here = soft((winter - 0.8) / 0.2);
		const view = { size: [width, height], lean, ratio, time, winter, here, middle: [home.x, home.y], ...surface.sizes };

		// Under the ice.
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.BLEND);
		surface.below.open();
		const wet = { ...view, ratio: surface.belowRatio };
		surface.deep.use(wet);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		art.draw(shoal, wet);
		strokes.begin();
		const hole = act.hole;
		if (lure && lure.deep > 0) {
			const { x, y, deep, home: h } = lure;
			const bend = shoal.hooked ? 0 : 6;
			strokes.line(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [mix(h.x, x, t) + sin(t * PI) * bend * lure.vx * 0.02, mix(h.y, y, t), -t * deep]; }), [1.1, 0.9], [0.86, 0.91, 0.91, 0.75]);
			if (!shoal.hooked) { // a small painted spoon with a bright side, turning
				const a = time * 1.3 + lure.vx * 0.05, c = cos(a), s = sin(a), L = 7.5;
				const flat = 0.45 + 0.55 * abs(sin(time * 2.1));
				const pts = Array.from({ length: 7 }, (_, i) => { const u = i / 6 - 0.5; return [x + c * u * 2 * L, y + s * u * 2 * L, -deep]; });
				strokes.line(pts.slice(0, 4), [1, 6.5 * flat], [0.88, 0.33, 0.17, 1]);
				strokes.line(pts.slice(3), [6.5 * flat, 1.5], [0.97, 0.80, 0.52, 1]);
			}
		}
		strokes.draw(wet, 'look');

		// Shadows.
		surface.shade.open();
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.blendEquation(gl.MAX);
		figures.draw(figure, view, true);
		strokes.begin();
		const { tip, butt } = figure;
		// The rod bends toward whatever is pulling on it.
		const bow = figure.pull * 17 + 1.5;
		const over = lure ? hole : { x: tip[0], y: tip[2] };
		const pull = (over.x - tip[0]) / (hypot(over.x - tip[0], over.y - tip[2]) || 1);
		const rod = Array.from({ length: 10 }, (_, i) => { const t = i / 9; return [mix(butt[0], tip[0], t) + pull * bow * t ** 2.4, mix(butt[2], tip[2], t), mix(butt[1], tip[1], t) - bow * 0.9 * t ** 2.4]; });
		const end = rod[9];
		strokes.line(rod, [3.4, 1.4], [0.20, 0.13, 0.09, 1]);
		if (lure) {
			const low = lure.deep < 0 ? -lure.deep : 0;
			strokes.line(Array.from({ length: 8 }, (_, i) => { const t = i / 7; return [mix(end[0], hole.x, t), mix(end[1], hole.y, t), mix(end[2], low, t)]; }), [1.1, 1.1], [0.16, 0.22, 0.25, 0.9]);
		}
		strokes.draw(view, 'shade');
		gl.blendEquation(gl.FUNC_ADD);

		// The ice and the snow, and everything on them.
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.disable(gl.BLEND);
		holeNumbers.fill(0);
		holes.forEach((h, i) => {
			holeNumbers.set([h.x, h.y, h.r, h.open], i * 4);
			stirNumbers.set([clock.still ? -99 : h.stirred, h.force], i * 4);
		});
		surface.top.use(view);
		surface.top.set({ holes: holeNumbers, stir: stirNumbers });
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.enable(gl.BLEND);
		if (here > 0) {
			gl.enable(gl.DEPTH_TEST);
			figures.draw(figure, view, false);
			strokes.draw(view, 'look');
			gl.disable(gl.DEPTH_TEST);
		}
		strokes.begin();
		for (const p of powder) strokes.corner(p.x, p.y, p.z, [p.s, 0, 0, p.a]);
		if (!clock.still) for (const f of flakes) strokes.corner(f.x, f.y, f.z, [2 + f.s * 2.2, 0, 0, 0.9 * min(1, f.z / 30, (260 - f.z) / 50)]);
		strokes.draw(view, 'dots');
	}

	// --- Time ---

	/** Slow frames: draw fewer pixels. */
	function less() {
		if (sharpness <= 1) return;
		sharpness = max(1, min(sharpness, ratio) - 0.3);
		layout();
	}

	/** With reduced motion, only what the visitor does moves. */
	let waiting = false;
	function redraw() {
		if (waiting) return;
		waiting = true;
		requestAnimationFrame(() => {
			waiting = false;
			for (let i = 0; i < 10; i++) snow.settle();
			if (clock.running && clock.still) clock.draw();
		});
	}

	function pose() {
		if (thaw) endThaw(thaw.to());
		powder.length = 0;
		if (act.name !== 'fish') settleAt(act.hole ?? { x: figure.x + 40, y: figure.y, planned: true });
		for (let i = 0; i < 26; i++) snow.settle();
		clock.draw();
	}

	// --- Freezing, and melting ---

	function look(dt) {
		if (!thaw) return;
		const to = thaw.to();
		if (to !== thaw.last) thaw.turned(thaw.last = to);
		winter = to ? min(1, winter + dt / FREEZE) : max(0, winter - dt / FREEZE);
		if (winter === to) endThaw(to);
	}

	function endThaw(to) {
		winter = to;
		const { done } = thaw;
		thaw = null;
		done(to);
	}

	// --- Pointer and keys ---

	const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
	const onThem = (x, y) => hypot(x - figure.x, y - figure.y) < max(30, figure.scale * 0.42);
	let from = null, down = null;
	stage.addEventListener('pointerdown', (e) => {
		if (!clock.running || thaw) return;
		if (e.button || !e.isPrimary) { down = from = hand = null; return; }
		const [x, y] = spot(e);
		down = { x, y, t: performance.now(), moved: false, them: onThem(x, y) };
		from = [x, y];
	});
	addEventListener('pointermove', (e) => {
		if (!clock.running || thaw || !e.isPrimary) return;
		const [x, y] = spot(e);
		const mouse = e.pointerType === 'mouse';
		if (!mouse && !down) return;
		if (down && !down.moved) {
			if (hypot(x - down.x, y - down.y) < (mouse ? 4 : 9)) return;
			down.moved = true;
		}
		if (down?.them) {
			hand = [x, y];
			if (clock.still) lead(x, y);
		} else if (from && hypot(x - from[0], y - from[1]) < 500) brush(from[0], from[1], x, y);
		from = [x, y];
		if (mouse) canvas.style.cursor = down?.them ? 'grabbing' : onThem(x, y) ? 'grab' : '';
		if (!clock.still) for (const [k, v] of [x / width, y / height].entries()) wantLean[k] = (clamp(v, 0, 1) - 0.5) * 0.17;
	}, { passive: true });
	addEventListener('pointerup', (e) => {
		if (down && !down.moved && clock.running && !thaw && performance.now() - down.t < 600) down.them ? (fishing() ? splash(act.hole) : drillHere()) : fishAt(down.x, down.y);
		down = hand = null;
		if (e.pointerType !== 'mouse') from = null;
	});
	addEventListener('pointercancel', () => { down = from = hand = null; });
	document.addEventListener('pointerleave', () => { from = null; });

	/** With reduced motion there is no walking: they are moved, and stay on the stool. */
	function lead(x, y) {
		stand(x, y, atan2(y - figure.y, x - figure.x));
		keepClear();
		figure.plant();
		Object.assign(figure.stool, { x: figure.x, y: figure.y, a: figure.heading });
		figure.putDown();
		figure.pose();
		lure = shoal.lure = null;
		redraw();
	}

	// The arrow keys are for walking, unless something else has a use for them.
	const mine = (e) => clock.running && !e.metaKey && !e.ctrlKey && !e.altKey && (e.target === canvas || (e.target === document.body && root.classList.contains('home')));
	addEventListener('keydown', (e) => {
		if (!mine(e)) return;
		if (e.key in ARROWS) {
			e.preventDefault();
			if (clock.still) {
				onCast();
				lead(figure.x + ARROWS[e.key][0] * 40, figure.y + ARROWS[e.key][1] * 40);
			} else held.add(e.key);
		} else if (e.key === ' ' || e.key === 'Enter') {
			e.preventDefault();
			if (!e.repeat && !thaw) fishing() ? splash(act.hole) : drillHere();
		}
	});
	addEventListener('keyup', (e) => held.delete(e.key));
	addEventListener('blur', () => held.clear());
	canvas.addEventListener('blur', () => held.clear());

	// One finger brushes in any direction where the page fits the screen (css/site.css). Once it
	// has been zoomed, moving about belongs to the browser again.
	visualViewport?.addEventListener('resize', () => { canvas.style.touchAction = visualViewport.scale > 1.01 ? 'auto' : ''; });

	let resizing = 0;
	new ResizeObserver(() => {
		clearTimeout(resizing);
		resizing = setTimeout(() => {
			if (!clock.on || !picture) return;
			layout();
			if (clock.running) clock.still ? pose() : clock.draw();
			clock.wake();
		}, 80);
	}).observe(stage);
	canvas.addEventListener('webglcontextlost', (e) => {
		e.preventDefault();
		picture = null;
		if (thaw) endThaw(thaw.to());
		onLost();
	});
	canvas.addEventListener('webglcontextrestored', async () => {
		await paint();
		if (!picture) return;
		if (clock.on) layout();
		onBack();
		clock.wake();
	});

	await document.fonts.ready; // the words must be the size they will stay, since the snow keeps clear of them
	while (!stage.clientWidth || !stage.clientHeight) await nextFrame();
	await paint();
	[width, height] = [stage.clientWidth, stage.clientHeight];
	let since = performance.now();
	for (const piece of arrange()) if (performance.now() - since > 6) {
		await nextFrame();
		since = performance.now();
	}
	await nextFrame();
	layout();

	return {
		clock, gl, brush, fishAt, step,
		get state() { return { width, height, ratio, winter, time, snow, shoal, figure, holes, act, plan, lure, home, boxes, brushSize }; },

		/** Draw it, and then keep going. from: how far it has frozen already. */
		start(from = 1) {
			winter = from;
			if (!picture) return;
			layout();
			if (!clock.still) clock.draw();
			clock.start();
		},

		stop() {
			held.clear();
			down = from = hand = null;
			clock.stop();
		},

		/** Not shown for a while: give back the large pictures. */
		rest() {
			this.stop();
			canvas.width = canvas.height = 1;
			if (picture) picture.surface.rest();
		},

		/** Another page: the snow is laid out again, clear of its words. */
		turn() {
			snow = null;
			layout();
			if (clock.still) pose();
			else {
				if (clock.running) clock.draw();
				canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-out' });
			}
		},

		/** Freeze over (1) or melt (0), whichever to() says by then, and answer with that when it is done. turned: told when to() changes its mind. */
		freeze(to, turned) {
			return new Promise((done) => {
				thaw = { to: () => (to() ? 1 : 0), turned, done, last: to() ? 1 : 0 };
				if (!picture) endThaw(thaw.to());
				else if (clock.still && clock.running) pose();
			});
		},
	};
}
