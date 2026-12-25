// Builds solid shapes out of triangles. A corner is nine numbers: place, normal, paint, part, tone.

const { PI, cos, hypot, min, sin, sqrt } = Math;

export const CORNER = 9;

export class Mesh {
	constructor() { this.numbers = []; }

	/** Rows of points, joined up. round: rows are rings. solid: lit from outside. tone: how light. */
	sheet(rows, paint, part, { solid = false, round = true, tone = 1 } = {}) {
		const points = rows.map((row) => row.map(([x, y, z]) => [x, y, z, 0, 0, 0]));
		const across = rows[0].length;
		const corners = [];
		const middle = [0, 1, 2].map((k) => points.flat().reduce((sum, p) => sum + p[k], 0) / (rows.length * across));
		let outward = 0;
		const face = (a, b, c) => {
			const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
			const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
			outward += solid ? x * (a[0] - middle[0]) + y * (a[1] - middle[1]) + z * (a[2] - middle[2]) : y;
			for (const p of [a, b, c]) {
				p[3] += x;
				p[4] += y;
				p[5] += z;
				corners.push(p);
			}
		};
		for (let r = 1; r < rows.length; r++)
			for (let c = round ? 0 : 1; c < across; c++) {
				const last = (c || across) - 1;
				const [above, below] = [points[r - 1], points[r]];
				face(above[last], above[c], below[last]);
				face(above[c], below[c], below[last]);
			}
		for (const p of corners) {
			const l = (sqrt(p[3] * p[3] + p[4] * p[4] + p[5] * p[5]) || 1) * (outward < 0 ? -1 : 1);
			this.numbers.push(p[0], p[1], p[2], p[3] / l, p[4] / l, p[5] / l, paint, part, tone.call ? tone(p) : tone);
		}
	}

	turned(line, around, paint, part, put = (x, y, z) => [x, y, z], tone = 1) {
		this.sheet(line.map(([r, h]) => Array.from({ length: around }, (_, i) => put(r * cos((i / around) * PI * 2), h, r * sin((i / around) * PI * 2)))), paint, part, { solid: true, tone });
	}

	ball(radius, [x, y, z], paint, part, [sx, sy, sz] = [1, 1, 1], tone = 1) {
		this.turned(Array.from({ length: 9 }, (_, i) => [radius * sin((i / 8) * PI), radius * cos((i / 8) * PI)]), 14, paint, part, (a, h, b) => [x + a * sx, y + h * sy, z + b * sz], tone);
	}

	limb(from, to, r, paint, part, tone = 1) {
		const d = to.map((v, k) => v - from[k]);
		const long = hypot(...d);
		const [x, y, z] = d.map((v) => v / long);
		const flat = hypot(x, z);
		const u = flat > 1e-3 ? [-z / flat, 0, x / flat] : [1, 0, 0];
		const v = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
		const [a, b] = Array.isArray(r) ? r : [r, r];
		const cap = (n) => Array.from({ length: 4 }, (_, i) => (n ? [b * cos((i / 3) * PI / 2), long + b * sin((i / 3) * PI / 2)] : [a * sin((i / 3) * PI / 2), -a * cos((i / 3) * PI / 2)]));
		this.turned([...cap(0), ...cap(1)], 10, paint, part, (p, h, q) => [0, 1, 2].map((k) => from[k] + [x, y, z][k] * h + u[k] * p + v[k] * q), tone);
	}

	board(points, y, thick, paint, part, tone = 1) {
		const middle = [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
		const ring = (inset, h) => points.map(([x, z]) => {
			const [a, b] = [x - middle[0], z - middle[1]];
			const l = hypot(a, b) || 1;
			return [x - (a / l) * inset, y + h, z - (b / l) * inset];
		});
		const soft = min(0.012, thick * 0.4);
		const edge = ring(soft, 0);
		this.sheet([ring(0, -thick), ring(0, -soft), edge], paint, part, { solid: true, tone });
		this.sheet([edge, edge.map(() => [middle[0], y, middle[1]])], paint, part, { tone });
	}
}
