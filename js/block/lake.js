// The lake as a block that you can turn: the eye, input, and the order things are drawn in.

import { Clock, STEP, Target, clamp, fit, nextFrame, ready } from '../common.js';
import { BOAT_ANGLE, BOAT_X, BOAT_Z, CLOCK, Rig } from '../fishing.js';
import { Bed, Boat, Fish, Frame, Ripples, SUN, Water } from './drawing.js';
import { BASE, D, DeepCast, FAR, HOME, MIDDLE, Shoal, TILT, TURN, W, bed } from './fish.js';

const { abs, cos, exp, hypot, log, max, min, sin } = Math;
const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const root = document.documentElement;
const OVERHEAD = 1.54; // as nearly straight down as makes no difference
const HEADROOM = 2.6; // how high above the boat to leave free, for the rod and the float in a cast
const EDGE = 8; // and how many pixels between that and the edge of the window
const mix = (a, b, t) => a + (b - a) * t;

export async function mountScene({ stage, canvas, gl, onCast, onLost, onBack }) {
	const view = { home: HOME, lies: 0.42, roam: 0.12, get still() { return clock.still; } };
	let picture = null;
	let placed = false;
	const clock = new Clock(stage, { ready: () => placed && picture, step, draw, pose: () => pose(true), look, less });
	const shoal = new Shoal();
	// The rings are seen much larger here, so a splash is made gentler.
	const cast = new DeepCast(shoal, { touch: (x, z, when, strength, life) => picture?.ripples.touch(x, z, when, strength > 0.25 ? strength * 0.34 : strength, life) }, view);

	async function paint() {
		if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw null;
		gl.getExtension('EXT_float_blend');
		const made = { frame: new Frame(gl), ripples: new Ripples(gl), water: new Water(gl), bed: new Bed(gl), fish: new Fish(gl, shoal) };
		await nextFrame();
		made.boat = new Boat(gl);
		const { frame, ripples, water, bed: floor, fish, boat } = made;
		await ready(gl, [ripples, water, floor, fish, boat].flatMap((part) => part.shaders), { waves: 0, dapple: 1, table: 2, shade: 3, ground: 4 });
		if (gl.isContextLost()) return;
		await ripples.prepare();
		water.prepare();
		const style = getComputedStyle(root);
		for (const part of [frame, water, floor, fish, boat]) part.colour((name) => style.getPropertyValue(`--${name}`).trim());
		frame.bySun.set(sunView());
		if (!gl.isContextLost()) picture = made;
	}

	/** The block as the sun sees it, just fitting the picture of its shadows. */
	function sunView() {
		const [x, y, z] = SUN;
		const flat = hypot(x, z);
		const east = [z / flat, 0, -x / flat];
		const north = [y * east[2] - z * east[1], z * east[0] - x * east[2], x * east[1] - y * east[0]];
		const rows = [east, north, [-x, -y, -z]].map((way) => {
			const reach = [-W, W].flatMap((a) => [BASE, 2.4].flatMap((b) => [-D, D].map((c) => a * way[0] + b * way[1] + c * way[2])));
			const [low, high] = [min(...reach), max(...reach)];
			return [...way.map((v) => (v * 2) / (high - low)), -(high + low) / (high - low)];
		});
		return [0, 1, 2, 3].flatMap((c) => [rows[0][c], rows[1][c], rows[2][c], c === 3 ? 1 : 0]);
	}

	// --- Where you are ---
	// The block has weight: a spring draws it toward where it should be, just stiff enough never
	// to swing past (critically damped).
	const spin = { turn: TURN.home, tilt: TILT.home, vTurn: 0, vTilt: 0, toTurn: TURN.home, toTilt: TILT.home, pull: 4, held: false, idle: 9, clock: 0 };
	let width = 0;
	let height = 0;
	let sharpness = 2;
	// How large (pixels at a distance of one), and how far from the middle of the canvas.
	const rests = { size: 1, x: 0, y: 0 };
	const lens = { ...rests };
	// Between this view and the one from above. at: 0 there, 1 here.
	const path = { at: 1, to: 1, secs: 1, x: 0, y: 0, px: 40, turn: 0, done: null };

	/** Your place, and which way is right, up and back from there. */
	function stand(turn, tilt) {
		const back = [sin(turn) * cos(tilt), sin(tilt), cos(turn) * cos(tilt)];
		const right = [cos(turn), 0, -sin(turn)];
		const up = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
		return { eye: [back[0] * FAR, back[1] * FAR + MIDDLE, back[2] * FAR], back, right, up };
	}

	/** How far right and up a point is seen from there, for each unit away; and how far away. */
	function see({ eye, back, right, up }, x, y, z) {
		const p = [x - eye[0], y - eye[1], z - eye[2]];
		const [a, b, c] = [right, up, back].map((way) => way[0] * p[0] + way[1] * p[1] + way[2] * p[2]);
		return [a / -c, b / -c, -c];
	}

	/** Choose the lens so that the block fits its part of the page. */
	function layout() {
		const size = fit(stage, canvas, sharpness);
		if (!size) return false;
		[width, height] = size;
		const style = getComputedStyle(stage);
		const [left, top, right, bottom] = ['left', 'top', 'right', 'bottom'].map((name, k) => (parseFloat(style.getPropertyValue(`--${name}`)) / 100) * (k % 2 ? height : width));
		const box = [Infinity, Infinity, -Infinity, -Infinity];
		for (const turn of [TURN.home - 0.16, TURN.home, TURN.home + 0.16]) {
			const from = stand(turn, TILT.home);
			const include = (x, y, z) => see(from, x, y, z).slice(0, 2).forEach((v, k) => {
				box[k] = min(box[k], v);
				box[k + 2] = max(box[k + 2], v);
			});
			for (const x of [-W, W]) for (const z of [-D, D]) for (const y of [BASE, 0]) include(x, y, z);
			include(HOME.x, 1.3, HOME.z);
		}
		rests.size = min((right - left) / (box[2] - box[0]), (bottom - top) / (box[3] - box[1]));
		rests.x = (left + right - width) / 2 - ((box[0] + box[2]) / 2) * rests.size;
		rests.y = (height - top - bottom) / 2 - ((box[1] + box[3]) / 2) * rests.size;
		if (picture) {
			picture.shade ??= new Target(gl, small ? 1024 : 2048, small ? 1024 : 2048, gl.DEPTH_COMPONENT24);
			picture.ripples.show();
			picture.water.show();
		}
		return true;
	}

	/** The end of the way to or from above, whether it got there by itself or was cut short. */
	function arrive() {
		path.at = path.to;
		path.done?.();
		path.done = null;
	}

	function look(dt) {
		for (const key in lens) lens[key] += (rests[key] - lens[key]) * (1 - exp(-5 * dt));
		if (path.at !== path.to) {
			path.at = path.to ? min(1, path.at + dt / path.secs) : max(0, path.at - dt / path.secs);
			if (path.at === path.to) arrive();
		}
		spin.clock += dt;
		if (!spin.held && (spin.idle += dt) > 4) {
			// Left alone, it goes slowly back to where the line is seen best, and drifts a little.
			const line = Math.atan2(cast.mark.z - HOME.z, cast.mark.x - HOME.x);
			const best = clamp(TURN.home + (line - 0.95) * 0.25, 0.28, 0.6);
			const ease = 1 - exp(-0.5 * dt);
			spin.toTurn += (best + sin(spin.clock * 0.2) * 0.09 - spin.toTurn) * ease;
			spin.toTilt += (TILT.home + sin(spin.clock * 0.13 + 1) * 0.015 - spin.toTilt) * ease;
			spin.pull += (1.6 - spin.pull) * ease;
		}
		for (const [at, v, to] of [['turn', 'vTurn', 'toTurn'], ['tilt', 'vTilt', 'toTilt']]) {
			// Exact, whatever the frame rate.
			const [k, off] = [spin.pull, spin[at] - spin[to]];
			const push = spin[v] + k * off;
			const fade = exp(-k * dt);
			spin[at] = spin[to] + (off + push * dt) * fade;
			spin[v] = (spin[v] - k * push * dt) * fade;
		}
	}

	/** Let go: it glides on, slowing all the way, and comes to rest at an angle that looks good. */
	function release() {
		spin.pull = 3.4;
		for (const [at, v, to, limits] of [['turn', 'vTurn', 'toTurn', TURN], ['tilt', 'vTilt', 'toTilt', TILT]]) {
			const end = clamp(spin[at] + spin[v] / spin.pull, limits.least, limits.most);
			// If the end of its travel is near, stop sooner, not harder at the end.
			const room = end - spin[at];
			if (spin[v] * room > 0) spin.pull = clamp(spin[v] / room, spin.pull, 9);
			spin[to] = end;
		}
	}

	let here = stand(spin.turn, spin.tilt);
	let now = { ...lens };

	/** Where to stand and which lens to use at this moment, also on the way to or from above. */
	function aim() {
		here = stand(spin.turn, spin.tilt);
		now = { ...lens };
		// Turned far round and seen from high up, the boat comes near the top of the window. Look a
		// little higher then, as far as the foot of the block allows, and after that step back a
		// little, to keep the rod in sight through a cast.
		const top = see(here, HOME.x, HEADROOM + 2.6 * max(0, spin.tilt - TILT.home), HOME.z)[1];
		const foot = see(here, W, BASE, D)[1];
		// A narrow screen is filled from side to side, so there it matters how wide the block is too:
		// from its near corner to just past the far one, where a float may swing.
		const left = see(here, -W, 0, D)[0];
		const right = see(here, W, 0, -D * 1.14)[0];
		now.size = min(now.size, (height - EDGE * 2) / (top - foot), (width - EDGE) / (right - left));
		now.x = max(min(now.x, (width - EDGE) / 2 - right * now.size), (EDGE - width) / 2 - left * now.size);
		now.y = max(min(now.y, height / 2 - EDGE - top * now.size), EDGE - height / 2 - foot * now.size);
		if (path.at === 1) return;
		const t = path.at * path.at * (3 - 2 * path.at);
		const spot = [cast.angler.now[BOAT_X], 0, cast.angler.now[BOAT_Z]];
		const [a, b] = see(here, ...spot);
		here = stand(mix(path.turn, spin.turn, t), mix(OVERHEAD, spin.tilt, t));
		const [c, d, far] = see(here, ...spot);
		// The boat goes straight from where it is in one picture to where it is in the other.
		now.size = exp(mix(log(path.px * far), log(lens.size), t));
		now.x = mix(path.x - width / 2, a * lens.size + lens.x, t) - c * now.size;
		now.y = mix(height / 2 - path.y, b * now.size + now.y, t) - d * now.size;
	}

	function setCamera(frame) {
		aim();
		const { eye, back, right, up } = here;
		const [near, far] = [12, 70];
		const a = -(far + near) / (far - near);
		const b = (-2 * far * near) / (far - near);
		const row = (way) => [...way, -(way[0] * eye[0] + way[1] * eye[1] + way[2] * eye[2])];
		const [r, u, k] = [row(right), row(up), row(back)];
		for (let c = 0; c < 4; c++) {
			frame.camera[c * 4] = ((r[c] * now.size - k[c] * now.x) * 2) / width;
			frame.camera[c * 4 + 1] = ((u[c] * now.size - k[c] * now.y) * 2) / height;
			frame.camera[c * 4 + 2] = k[c] * a + (c === 3 ? b : 0);
			frame.camera[c * 4 + 3] = -k[c];
		}
		frame.eye.set(eye);
	}

	// --- A moment ---
	let coarse = false; // on a slow machine, gather the light only every other frame

	function step() {
		shoal.remember();
		cast.step(STEP);
		shoal.step(STEP);
	}

	const rig = new Rig();

	function draw() {
		const { frame, ripples, water, bed: floor, fish, boat, shade } = picture;
		const { angler, tackle } = cast;
		const { blend } = clock;
		rig.set(angler, tackle, blend);
		const time = mix(angler.was[CLOCK], angler.now[CLOCK], blend);
		setCamera(frame);
		frame.eye[3] = time;
		frame.send();
		fish.set(blend);
		boat.set(rig, tackle, blend);

		// First what the sun sees, then the surface, then the light it gathers.
		gl.enable(gl.DEPTH_TEST);
		gl.activeTexture(gl.TEXTURE3);
		gl.bindTexture(gl.TEXTURE_2D, null); // it cannot be looked at while it is being drawn
		shade.open();
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.enable(gl.POLYGON_OFFSET_FILL);
		gl.polygonOffset(1.5, 2);
		boat.solids(4);
		fish.draw(4);
		gl.disable(gl.POLYGON_OFFSET_FILL);
		gl.disable(gl.DEPTH_TEST);
		shade.show(3);
		ripples.draw(time);
		if (!coarse || clock.frames % 2 === 0) water.drawLight();

		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		water.drawFloor();
		gl.disable(gl.BLEND);

		// Inside the block, once through each side you can look into: 1 is the surface, 2 and 3 the
		// cut sides, which cannot be seen from straight above. The stencil keeps what is seen
		// through a side within it.
		const sides = [1, 2, 3].filter((side) => side === 1 || (side === 2 ? here.eye[0] > W : here.eye[2] > D));
		gl.enable(gl.STENCIL_TEST);
		gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
		for (const side of sides) {
			gl.stencilFunc(gl.ALWAYS, side, 255);
			water.draw(side, true);
		}
		gl.enable(gl.DEPTH_TEST);
		gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
		for (const side of sides) {
			gl.stencilFunc(gl.EQUAL, side, 255);
			floor.draw(side);
			fish.draw(side);
			boat.solids(side);
			boat.strips(side, canvas.width, canvas.height, canvas.width / width);
		}
		gl.disable(gl.STENCIL_TEST);

		// Then the sides themselves, the sawn bed, and everything above the water.
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.enable(gl.POLYGON_OFFSET_FILL);
		gl.polygonOffset(1, 4); // a hair behind the bed that is sawn off in the same plane
		for (const side of sides) water.draw(side, false);
		gl.disable(gl.POLYGON_OFFSET_FILL);
		gl.disable(gl.BLEND);
		gl.depthFunc(gl.LEQUAL);
		floor.draw(0);
		boat.solids(0);
		boat.strips(0, canvas.width, canvas.height, canvas.width / width);
		gl.bindVertexArray(null);
	}

	/** Slow frames: gather the light less often, then draw fewer pixels. */
	function less(step) {
		coarse = true;
		if (step > 1) sharpness = max(1, sharpness - 0.5);
		layout();
	}

	/** One motionless picture: the line already out, fish on their way to it, rings spreading. */
	function pose(moved) {
		if (moved) {
			cast.settle(cast.mark.x, cast.mark.z);
			for (let i = 0; i < 45; i++) shoal.step(STEP);
			shoal.remember();
			picture.ripples.clear();
			picture.ripples.touch(cast.mark.x, cast.mark.z, cast.clock - 0.9, 0.3);
		}
		arrive(); // nothing moves now, so a tilt that was under way is over
		Object.assign(lens, rests);
		clock.owed = 0;
		clock.draw();
	}

	// --- Input ---
	function throwAt(x, z) {
		onCast();
		if (!view.still) return cast.cast(x, z, true);
		cast.settle(x, z);
		pose(true);
	}

	/** The place on the water under a point on the screen, or null if the block is not there. */
	function under(px, py) {
		const { eye, back, right, up } = here;
		const a = (px - width / 2 - now.x) / now.size;
		const b = (height / 2 - py - now.y) / now.size;
		const ray = [0, 1, 2].map((k) => right[k] * a + up[k] * b - back[k]);
		const at = (t) => [0, 1, 2].map((k) => eye[k] + ray[k] * t);
		const [x, , z] = at(-eye[1] / ray[1]);
		if (abs(x) <= W && abs(z) <= D) return { x, z };
		// Through a cut side: cast above whatever was touched.
		for (const [k, limit] of [[0, W], [2, D]]) {
			const p = at((limit - eye[k]) / ray[k]);
			if (abs(p[2 - k]) <= (k ? W : D) && p[1] < 0 && p[1] > bed(p[0], p[2])) return { x: p[0] - (k ? 0 : 1), z: p[2] - (k ? 1 : 0) };
		}
		return null;
	}

	// One finger or a mouse turns it. Where the page can scroll, up and down does that instead.
	let grip = null;
	canvas.addEventListener('pointerdown', (e) => {
		if (!e.isPrimary || e.button || !clock.running) return;
		grip = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: spin.turn, tilt: spin.tilt, far: 0, level: e.pointerType === 'touch' && root.classList.contains('about') };
	});
	canvas.addEventListener('pointermove', (e) => {
		if (!clock.running) return;
		const box = canvas.getBoundingClientRect();
		if (!grip || e.pointerId !== grip.id) {
			if (e.pointerType === 'mouse') canvas.style.cursor = under(e.clientX - box.left, e.clientY - box.top) ? 'pointer' : 'grab';
			return;
		}
		const [dx, dy] = [e.clientX - grip.x, e.clientY - grip.y];
		grip.far = max(grip.far, hypot(dx, dy));
		if (grip.far < 6) return;
		if (!spin.held) canvas.setPointerCapture(e.pointerId);
		spin.held = true;
		spin.idle = 0;
		canvas.style.cursor = 'grabbing';
		// Beyond the limits it moves less and less.
		const soft = (v, { least, most }) => (v < least ? least - 0.14 * (1 - exp((v - least) * 3)) : v > most ? most + 0.14 * (1 - exp((most - v) * 3)) : v);
		const reach = clamp(width, 420, 900);
		spin.pull = 15; // it follows your hand closely, but not at once
		spin.toTurn = soft(grip.turn - (dx / reach) * 1.9, TURN);
		if (!grip.level) spin.toTilt = soft(grip.tilt + (dy / reach) * 1.4, TILT);
		if (view.still) {
			spin.turn = spin.toTurn;
			spin.tilt = spin.toTilt;
			pose();
		}
	});
	const drop = (e) => {
		if (!grip || e.pointerId !== grip.id) return;
		const tapped = e.type === 'pointerup' && grip.far < 6;
		const turned = spin.held;
		grip = null;
		spin.held = false;
		spin.idle = 0;
		canvas.style.cursor = '';
		if (!clock.running) return;
		if (view.still) {
			spin.vTurn = spin.vTilt = 0;
			spin.turn = spin.toTurn = clamp(spin.turn, TURN.least, TURN.most);
			spin.tilt = spin.toTilt = clamp(spin.tilt, TILT.least, TILT.most);
			pose();
		} else if (turned) release();
		if (!tapped) return;
		const box = canvas.getBoundingClientRect();
		const at = under(e.clientX - box.left, e.clientY - box.top);
		if (at) throwAt(at.x, at.z);
	};
	canvas.addEventListener('pointerup', drop);
	canvas.addEventListener('pointercancel', drop);

	// A screen reader presses the button with a click that has no pointer behind it.
	canvas.addEventListener('click', (e) => {
		if (e.detail || !clock.running) return;
		const { x, z } = cast.anywhere();
		throwAt(x, z);
	});
	const KEYS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
	canvas.addEventListener('keydown', (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey || !clock.running) return;
		const way = KEYS[e.key];
		if (way) {
			e.preventDefault();
			spin.idle = 0;
			spin.pull = 5;
			spin.toTurn = clamp(spin.toTurn + way[0] * 0.16, TURN.least, TURN.most);
			spin.toTilt = clamp(spin.toTilt + way[1] * 0.09, TILT.least, TILT.most);
			if (!view.still) return;
			spin.turn = spin.toTurn;
			spin.tilt = spin.toTilt;
			return pose();
		}
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		if (e.repeat) return;
		const { x, z } = cast.anywhere();
		throwAt(x, z);
	});

	// --- Begin ---
	function resize() {
		if (!clock.on || !placed || !layout()) return;
		Object.assign(lens, rests);
		if (clock.running) clock.draw();
		clock.wake();
	}

	/** Let the fish find each other before anyone is watching. */
	async function settleIn() {
		cast.settle(W * 0.34, D * 0.6);
		shoal.scatter();
		for (let left = 90; left > 0; await nextFrame())
			for (const start = performance.now(); left > 0 && performance.now() - start < 6; left--) shoal.step(STEP);
		shoal.remember();
	}

	canvas.addEventListener('webglcontextlost', (e) => {
		e.preventDefault(); // which asks for it back
		picture = null;
		arrive();
		onLost();
	});
	canvas.addEventListener('webglcontextrestored', async () => {
		await paint();
		if (!picture) return;
		resize();
		onBack();
	});

	await Promise.all([paint(), settleIn()]);
	placed = true;
	new ResizeObserver(resize).observe(stage);

	/** Match the picture from above: `pose` says where the boat is in it. */
	function match(pose) {
		Object.assign(path, { x: pose.x, y: pose.y, px: pose.px, turn: cast.angler.now[BOAT_ANGLE] - pose.angle });
	}

	return {
		view, spin, path, shoal, cast, clock, throwAt, gl,

		/** Where a point is seen on the page, in pixels. */
		seen(...at) {
			aim();
			const [a, b] = see(here, ...at);
			return [width / 2 + now.x + a * now.size, height / 2 - now.y - b * now.size];
		},

		/** Draw it, and then keep going. from: begin as the view from above, and tilt down to this one. */
		start(from) {
			if (!layout()) return;
			if (!picture) return;
			Object.assign(lens, rests);
			path.to = 1;
			arrive();
			if (from && !view.still) {
				match(from);
				Object.assign(path, { at: 0, secs: 0.7 });
			}
			if (!view.still) clock.draw();
			clock.start();
			if (view.still) pose(true);
		},

		/** Tilt back up until it looks like the view from above. */
		leave(to) {
			if (view.still || !clock.running) return Promise.resolve();
			match(to);
			Object.assign(path, { to: 0, secs: 0.45 });
			return new Promise((done) => {
				path.done = done;
				// It may be up there already: told to stay, and then to leave after all, before it had moved.
				if (path.at === path.to) arrive();
			});
		},

		/** Stay after all. */
		stay() {
			Object.assign(path, { to: 1, secs: 0.45 });
			clock.wake();
		},

		stop: () => clock.stop(),

		/** Not shown for a while: give back the large pictures. */
		rest() {
			clock.stop();
			canvas.width = canvas.height = 1;
			if (!picture) return;
			picture.shade?.remove();
			picture.shade = null;
			picture.ripples.rest();
			picture.water.rest();
		},

		/** Another page: the same lake, making room for its words. */
		turn() {
			if (view.still) resize();
			else layout();
		},
	};
}
