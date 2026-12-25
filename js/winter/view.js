// What the drawing of the frozen lake shares: the eye, and a few helpers over common.js.

import { Shader } from '../common.js';

/**
 * Places are in CSS pixels from the top left. Depth is in the same pixels, down from the top of
 * the ice: things above it have a negative one. The eye hangs over the middle and leans a little
 * as the pointer moves, and that is all the parallax there is.
 */
export const VIEW = `
uniform vec2 size;   // of the picture
uniform vec2 lean;   // of the eye
uniform float ratio; // screen pixels to a CSS pixel
uniform float here;  // whether what stands on the ice is there yet, from 0 to 1
const float EYE = 1500.0;
const vec2 SUN = vec2(-0.75, -0.66); // which way the sun is, and
const float LOW = 0.52;              // how far up it is, as a slope
/** Where something at this depth appears. */
vec2 seen(vec2 p, float depth) { return (p + (size * 0.5 / EYE - lean) * depth) / (1.0 + depth / EYE); }
/** And back: what is at this depth, under a point on the screen. */
vec2 under(vec2 p, float depth) { return p + ((p - size * 0.5) / EYE + lean) * depth; }
vec4 place(vec2 p, float near) { return vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, near, 1.0); }
`;

/** A shader that is given its numbers by name. Names it does not have are skipped. */
export class Paint extends Shader {
	finish(slots) {
		super.finish(slots);
		const { gl, program } = this;
		this.kinds = {};
		if (this.at) for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
			const { name, type } = gl.getActiveUniform(program, i);
			this.kinds[name.replace('[0]', '')] = type;
		}
	}

	use(values) {
		super.use();
		this.set(values);
	}

	set(values) {
		const { gl, at, kinds } = this;
		for (const name in values) {
			const v = values[name];
			if (kinds[name] === gl.FLOAT) gl.uniform1f(at[name], v);
			else if (kinds[name] === gl.FLOAT_VEC2) gl.uniform2fv(at[name], v);
			else if (kinds[name] === gl.FLOAT_VEC3) gl.uniform3fv(at[name], v);
			else if (kinds[name] === gl.FLOAT_VEC4) gl.uniform4fv(at[name], v);
			else if (kinds[name] === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at[name], false, v);
		}
	}
}

export function texture(gl, slot, wrap = gl.CLAMP_TO_EDGE, small = gl.LINEAR) {
	const t = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0 + slot);
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
	return t;
}

/** The same numbers every time, so that the ice is always the same ice. */
export function seeded(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
