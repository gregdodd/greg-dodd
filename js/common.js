// What both views need: sums, chance, where things go, the clock, and WebGL helpers.

const { PI, min, max, round } = Math;

export const STEP = 1 / 30; // seconds
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const wrap = (a) => a - PI * 2 * Math.round(a / (PI * 2));

export let random = Math.random;

export const between = (a, b) => a + random() * (b - a);

/** For tools/check.mjs. */
export const dice = (roll) => { random = roll; };

/** A smooth line (Catmull-Rom) through some [x, y] points, as count + 1 new ones. */
export function smooth(points, count) {
	const last = points.length - 1;
	return Array.from({ length: count + 1 }, (_, n) => {
		const at = (n / count) * last;
		const i = min(Math.floor(at), last - 1);
		const t = at - i;
		const [a, b, c, d] = [points[max(0, i - 1)], points[i], points[i + 1], points[min(last, i + 2)]];
		return [0, 1].map((k) => b[k] + (t / 2) * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))));
	});
}

/** Which part of the picture is lake, and where in it the angler stays: the same place all year. */
export function room(width, height, about) {
	if (!about) return { left: 0, top: 0, right: width, bottom: height, x: width > 760 ? 0.6 : 0.55, y: width > 760 ? 0.54 : 0.57 };
	return width > 900 ? { left: width * 0.52, top: 0, right: width, bottom: height, x: 0.52, y: 0.46 } : { left: 0, top: 0, right: width, bottom: 300, x: 0.77, y: 0.68, thin: 0.45 };
}

// --- The clock ---

/**
 * Runs one view: fixed steps, and a frame drawn part of the way between the last two. Only while
 * that view is the one shown, on screen, in a tab that can be seen.
 *
 * scene: ready() whether it can be drawn, step(), draw(), pose() for one motionless picture,
 * look(dt) before the steps, and less(n) when frames come slowly. A scene that is `loose` is
 * stepped by whatever time has passed, in pieces of about a sixtieth of a second.
 */
export class Clock {
	constructor(stage, scene) {
		Object.assign(this, { scene, owed: 0, frames: 0, on: false, seen: false, waiting: 0, last: 0 });
		this.pace = { times: new Float32Array(60), count: 0, skip: 60, last: Infinity, steps: 0 };
		this.tick = this.tick.bind(this);
		this.calm = matchMedia('(prefers-reduced-motion: reduce)');
		new IntersectionObserver(([e]) => {
			this.seen = e.isIntersecting;
			this.wake();
		}).observe(stage);
		document.addEventListener('visibilitychange', () => this.wake());
		this.calm.addEventListener('change', () => this.wake());
	}

	get still() { return this.calm.matches; }
	get blend() { return this.owed / STEP; }
	get running() { return this.on && this.seen && !document.hidden && this.scene.ready(); }

	advance(dt) {
		if (this.scene.loose) {
			const n = max(1, round(dt * 60));
			for (let i = 0; i < n; i++) this.scene.step(dt / n);
			return;
		}
		this.owed += dt;
		while (this.owed >= STEP) {
			this.owed -= STEP;
			this.scene.step();
		}
	}

	draw() {
		this.frames++;
		this.scene.draw();
	}

	start() {
		this.on = true;
		this.wake();
	}

	stop() {
		this.on = false;
		cancelAnimationFrame(this.waiting);
		this.waiting = 0;
	}

	wake() {
		if (!this.running || this.waiting) return;
		if (this.still) return this.scene.pose();
		this.last = performance.now();
		this.waiting = requestAnimationFrame(this.tick);
	}

	tick(now) {
		this.waiting = 0;
		if (!this.running) return;
		if (this.still) return this.scene.pose(); // reduced motion was turned on just now
		this.watch(now - this.last);
		const dt = clamp((now - this.last) / 1000, 0.001, 0.05);
		this.last = now;
		this.scene.look?.(dt);
		this.advance(dt);
		this.draw();
		this.waiting = requestAnimationFrame(this.tick);
	}

	/** If two thirds of frames come slowly, do less. Stop when that no longer helps. */
	watch(ms) {
		const { pace } = this;
		if (ms > 250 || pace.skip-- > 0) return;
		pace.times[pace.count++] = ms;
		if (pace.count < 60) return;
		pace.count = 0;
		const usual = pace.times.sort()[40];
		if (usual < 21 || pace.steps >= 5 || (pace.steps > 2 && usual > pace.last * 0.95)) return;
		pace.last = usual;
		pace.skip = 20;
		this.scene.less(++pace.steps);
	}
}

/** Fit a canvas to the stage. Returns [width, height, pixels for each CSS pixel], or null if there is no room yet. */
export function fit(stage, canvas, sharpness) {
	const [width, height] = [stage.clientWidth, stage.clientHeight];
	if (!width || !height) return null;
	const ratio = min(devicePixelRatio || 1, sharpness);
	const [w, h] = [round(width * ratio), round(height * ratio)];
	if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
	return [width, height, ratio];
}

// --- WebGL ---

export class Shader {
	constructor(gl, vertex, fragment) {
		this.gl = gl;
		this.program = gl.createProgram();
		this.parts = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
			const part = gl.createShader(type);
			gl.shaderSource(part, `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n${source}`);
			gl.compileShader(part);
			gl.attachShader(this.program, part);
			return part;
		});
		gl.linkProgram(this.program);
	}

	finish(slots) {
		const { gl, program } = this;
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			if (gl.isContextLost()) return;
			throw new Error(this.parts.map((part) => gl.getShaderInfoLog(part)).join('\n') || gl.getProgramInfoLog(program));
		}
		this.parts.forEach((part) => gl.deleteShader(part));
		this.at = {};
		gl.useProgram(program);
		for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const name = gl.getActiveUniform(program, i).name.replace('[0]', '');
			this.at[name] = gl.getUniformLocation(program, name);
			if (name in slots) gl.uniform1i(this.at[name], slots[name]);
		}
		const block = gl.getUniformBlockIndex(program, 'Frame');
		if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
	}

	use() {
		this.gl.useProgram(this.program);
		return this.at;
	}
}

// Asking too early makes the page wait, so ask only whether it is done.
export async function ready(gl, shaders, slots) {
	const done = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
	while (done && !gl.isContextLost() && !shaders.every((s) => gl.getProgramParameter(s.program, done))) await nextFrame();
	shaders.forEach((s) => s.finish(slots));
}

export const nextFrame = () => new Promise((done) => { requestAnimationFrame(done); });

export class Target {
	constructor(gl, width, height, format, wrap = gl.CLAMP_TO_EDGE) {
		Object.assign(this, { gl, width, height });
		this.texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE7);
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		const depth = format === gl.DEPTH_COMPONENT24;
		if (depth) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
		this.frame = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, depth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
		if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('This graphics card cannot draw the lake.');
		if (!depth) gl.clear(gl.COLOR_BUFFER_BIT);
	}

	open() {
		this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.frame);
		this.gl.viewport(0, 0, this.width, this.height);
	}

	show(slot) {
		this.gl.activeTexture(this.gl.TEXTURE0 + slot);
		this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
	}

	remove() {
		this.gl.deleteTexture(this.texture);
		this.gl.deleteFramebuffer(this.frame);
	}
}

export const COVER = `
out vec2 uv;
void main() {
	vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
	uv = p * 0.5 + 0.5;
	gl_Position = vec4(p, 0.0, 1.0);
}`;

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const linear = (hex) => rgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

/** Numbers for a vertex array, given as [slot, how many, from which]. each: 1 for one set to a copy. */
export function layout(gl, stride, rows, each = 0) {
	for (const [slot, size, from] of rows) {
		gl.enableVertexAttribArray(slot);
		gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride * 4, from * 4);
		gl.vertexAttribDivisor(slot, each);
	}
}
