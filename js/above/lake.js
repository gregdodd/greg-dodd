// The lake from above: the size of things, input, and the order things are drawn in.

import { Clock, STEP, clamp, fit, nextFrame, ready } from '../common.js';
import { BOAT_ANGLE, BOAT_X, BOAT_Z, CLOCK, Cast, FLOAT, Rig } from '../fishing.js';
import { Boat, FishPicture, Frame, GiantShadow, Ripples, Water } from './drawing.js';
import { Flock, Giant } from './fish.js';

const { max, min, round } = Math;
const root = globalThis.document?.documentElement;

/** Pixels to a unit. */
export const scale = (width, height) => clamp(min(width, height * 1.25) / 28, 28, 60);
/** Which part of the picture is water, and where in it the boat stays. */
export function room(width, height, about) {
	if (!about) return { left: 0, top: 0, right: width, bottom: height, x: width > 760 ? 0.6 : 0.55, y: width > 760 ? 0.54 : 0.57 };
	return width > 900 ? { left: width * 0.52, top: 0, right: width, bottom: height, x: 0.52, y: 0.46 } : { left: 0, top: 0, right: width, bottom: 300, x: 0.77, y: 0.68, thin: 0.45 };
}

export async function mountScene({ stage, canvas, gl, words, onCast, onLost, onBack }) {
	const view = {
		halfW: 20, halfH: 12.5,
		px: 36,
		home: { x: 0, z: 0 },
		lies: 0.5,
		roam: 0.3,
		get still() { return clock.still; },
		open(x, z, pad = 1) {
			const wall = flock.wall(x, z, pad);
			return !wall.x && !wall.z;
		},
	};
	let picture = null;
	let placed = false;
	const clock = new Clock(stage, { ready: () => placed && picture, step, draw, pose: () => pose(), less });
	const flock = new Flock();
	const giant = (flock.giant = new Giant());
	const cast = new Cast(flock, { touch: (...how) => picture?.ripples.touch(...how) }, view);

	async function paint() {
		gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float');
		const made = { frame: new Frame(gl), ripples: new Ripples(gl), water: new Water(gl), fish: new FishPicture(gl, flock), shadow: new GiantShadow(gl) };
		await nextFrame();
		made.boat = new Boat(gl);
		const { ripples, water, fish, shadow, boat } = made;
		await ready(gl, [ripples, water, fish, shadow, boat].flatMap((part) => part.shaders), { ripples: 0, bed: 1, table: 2, shadows: 3 });
		if (!gl.isContextLost()) await ripples.prepare();
		if (gl.isContextLost()) return;
		const style = getComputedStyle(root);
		for (const part of [made.frame, fish, boat]) part.colour((name) => style.getPropertyValue(`--${name}`).trim());
		picture = made;
	}

	let width = 0;
	let height = 0;
	let sharpness = 2;
	let share = (navigator.hardwareConcurrency ?? 8) <= 4 ? 0.6 : 1;
	const dest = { x: 0, z: 0 };

	function layout() {
		const size = fit(stage, canvas, sharpness);
		if (!size) return false;
		[width, height] = size;
		const ratio = size[2];
		view.px = scale(width, height);
		view.halfW = width / view.px / 2;
		view.halfH = height / view.px / 2;
		const part = room(width, height, root.classList.contains('about'));
		const across = (x) => (x - width / 2) / view.px;
		const down = (y) => (y - height / 2) / view.px;
		dest.x = across(part.left + (part.right - part.left) * part.x);
		dest.z = down(part.top + (part.bottom - part.top) * part.y);
		const box = stage.getBoundingClientRect();
		words().forEach((el, i) => {
			const r = el.getBoundingClientRect();
			flock.words.set([across(r.left - box.left), down(r.top - box.top), across(r.right - box.left), down(r.bottom - box.top)], i * 4);
		});
		flock.resize((part.right - part.left) / view.px / 2, (part.bottom - part.top) / view.px / 2, share * (part.thin ?? 1), across((part.left + part.right) / 2), down((part.top + part.bottom) / 2));
		if (picture) {
			const { frame, ripples, water } = picture;
			const fine = min(ratio, max(1, 1700 / width));
			ripples.resize(view.halfW, view.halfH, round(width * fine), round(height * fine));
			water.resize(width, height);
			frame.view[0] = view.halfW;
			frame.view[1] = view.halfH;
			frame.view[3] = max(1, round(ratio * 0.75));
			moved = true;
		}
		return true;
	}

	let moved = true;
	let steps = 0;

	function step() {
		flock.remember();
		// To another page the boat goes under its own way.
		view.home.x += clamp((dest.x - view.home.x) * 1.6, -5, 5) * STEP;
		view.home.z += clamp((dest.z - view.home.z) * 1.6, -5, 5) * STEP;
		cast.step(STEP);
		flock.step(STEP);
		giant.step(STEP, view.halfW, view.halfH, cast.angler.boat, flock.main);
		moved = ++steps % 2 === 0 || moved;
	}

	const rig = new Rig();

	function draw() {
		const { frame, ripples, water, fish, shadow, boat } = picture;
		const { angler, tackle } = cast;
		const { blend } = clock;
		const between = (row, i) => row.was[i] + (row.now[i] - row.was[i]) * blend;
		const chain = { now: tackle.p, was: tackle.was };
		const time = between(angler, CLOCK);
		rig.set(angler, tackle, blend);
		frame.view[2] = 40 + time;
		frame.boat.set([BOAT_X, BOAT_Z, BOAT_ANGLE].map((i) => between(angler, i)));
		frame.bob.set([0, 2, 1].map((c) => between(chain, FLOAT * 3 + c)));
		frame.send();
		fish.place(blend);
		boat.castShadows(rig);

		if (moved) water.drawBed();
		moved = false;
		ripples.draw(time);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		water.draw();
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		shadow.draw(giant, blend);
		fish.draw();
		boat.draw(rig, tackle, blend, 0.65 / view.px);
		gl.disable(gl.BLEND);
	}

	/** Slow frames: draw fewer fish, then fewer pixels. */
	function less(step) {
		share = max(0.25, share * 0.6);
		if (step > 1) sharpness = max(1, sharpness - 0.5);
		layout();
	}

	/** One motionless picture. */
	function pose(splash = false) {
		cast.settle(cast.mark.x, cast.mark.z);
		flock.up.fill(1); // none of them still on their way up
		if (splash) flock.scare(cast.mark.x, cast.mark.z, 1.9);
		for (let i = 0; i < 45; i++) flock.step(STEP);
		flock.remember();
		picture.ripples.clear();
		picture.ripples.touch(cast.mark.x, cast.mark.z, cast.clock - 0.9, 1);
		moved = true;
		clock.draw();
	}

	function throwAt(x, z) {
		onCast();
		if (!view.still) return cast.cast(x, z, true);
		cast.settle(x, z);
		pose(true);
	}
	canvas.addEventListener('click', (e) => {
		if (!clock.running) return;
		const box = canvas.getBoundingClientRect();
		const x = (e.clientX - box.left - width / 2) / view.px;
		const z = (e.clientY - box.top - height / 2) / view.px;
		if (!view.open(x, z) && root.classList.contains('about')) return;
		// The water answers the finger at once.
		picture.ripples.touch(x, z, cast.clock, 0.16, 1.2);
		throwAt(x, z);
	});
	canvas.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		if (e.repeat || !clock.running) return;
		const { x, z } = cast.anywhere();
		throwAt(x, z);
	});

	/** Lay everything out for the page as it is now, with the boat already where it belongs. */
	function place() {
		if (!layout()) return false;
		const { x, z } = view.home;
		Object.assign(view.home, dest);
		if (placed) cast.shift(dest.x - x, dest.z - z);
		return true;
	}

	function resize() {
		if (!clock.on || !placed || !place()) return;
		if (clock.running) view.still ? pose() : clock.draw();
		clock.wake();
	}

	async function settleIn() {
		while (!place()) await nextFrame();
		cast.angler.drift();
		const { x, z } = cast.anywhere();
		cast.settle(x, z);
		flock.scatter();
		for (let left = 60; left > 0; await nextFrame())
			for (const start = performance.now(); left > 0 && performance.now() - start < 6; left--) flock.step(STEP);
		flock.remember();
		if (!view.still) flock.sink();
	}

	canvas.addEventListener('webglcontextlost', (e) => {
		e.preventDefault();
		picture = null;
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
	document.fonts.ready.then(resize);

	return {
		view, flock, giant, cast, clock, throwAt, gl,

		/** Where the boat is on the screen, how many pixels a unit is, and which way it lies. */
		place() {
			place();
			const [x, z, angle] = [BOAT_X, BOAT_Z, BOAT_ANGLE].map((i) => cast.angler.now[i]);
			return { x: width / 2 + x * view.px, y: height / 2 + z * view.px, px: view.px, angle };
		},

		/** Draw it, and then keep going. */
		start() {
			place();
			if (!picture) return;
			if (!view.still) clock.draw();
			clock.start();
			if (view.still) pose();
		},

		stop: () => clock.stop(),

		/** Not shown for a while: give back the large pictures. */
		rest() {
			clock.stop();
			canvas.width = canvas.height = 1;
			picture?.ripples.rest();
			picture?.water.rest();
		},

		/** Another page: the same lake, making room for its words. */
		turn() {
			if (view.still) resize();
			else layout();
		},
	};
}
