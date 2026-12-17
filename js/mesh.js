// Builds solid shapes out of triangles, once, when the page opens. Each corner is nine
// numbers: a place, the way it faces, a paint, the part it moves with, and how dark it is.

import { smooth } from './gl.js';

const { PI, cos, hypot, sin } = Math;
export const CORNER = 9;

export class Mesh {
  constructor() { this.numbers = []; }

  /**
   * A sheet of points in rows, with neighbours joined up. round: each row is a closed ring.
   * solid: a closed shape, lit from outside; otherwise it is lit from above. tone: how light,
   * as a number or worked out for each point.
   */
  sheet(rows, paint, part, { solid = false, round = true, tone = 1 } = {}) {
    const across = rows[0].length;
    const faces = [];
    for (let r = 0; r < rows.length - 1; r++)
      for (let c = 0; c < across - (round ? 0 : 1); c++) {
        const [a, b, d, e] = [rows[r][c], rows[r][(c + 1) % across], rows[r + 1][c], rows[r + 1][(c + 1) % across]];
        faces.push([a, b, d], [b, e, d]);
      }
    // Light each point by the average of the faces that meet there, which makes edges round.
    const lean = new Map(rows.flat().map((p) => [p, [0, 0, 0]]));
    const middle = [0, 1, 2].map((k) => rows.flat().reduce((sum, p) => sum + p[k], 0) / (rows.length * across));
    let outward = 0;
    for (const [a, b, c] of faces) {
      const [u, v] = [b, c].map((p) => p.map((x, k) => x - a[k]));
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      outward += solid ? n.reduce((sum, x, k) => sum + x * (a[k] - middle[k]), 0) : n[1];
      for (const p of [a, b, c]) n.forEach((x, k) => { lean.get(p)[k] += x; });
    }
    const flip = outward < 0 ? -1 : 1;
    const shade = typeof tone === 'function' ? tone : () => tone;
    for (const p of faces.flat()) {
      const n = lean.get(p);
      const l = (hypot(...n) || 1) * flip;
      this.numbers.push(...p, n[0] / l, n[1] / l, n[2] / l, paint, part, shade(p));
    }
  }

  turned(line, around, paint, part, put = (x, y, z) => [x, y, z], tone = 1) {
    this.sheet(line.map(([r, h]) => Array.from({ length: around }, (_, i) => put(r * cos((i / around) * PI * 2), h, r * sin((i / around) * PI * 2)))), paint, part, { solid: true, tone });
  }

  ball(radius, [x, y, z], paint, part, [sx, sy, sz] = [1, 1, 1], tone = 1) {
    this.turned(Array.from({ length: 9 }, (_, i) => [radius * sin((i / 8) * PI), radius * cos((i / 8) * PI)]), 14, paint, part, (a, h, b) => [x + a * sx, y + h * sy, z + b * sz], tone);
  }

  ring(radius, thick, [x, y, z], paint, part, tone = 1) {
    this.turned(Array.from({ length: 9 }, (_, i) => [radius + thick * cos((i / 8) * PI * 2), thick * sin((i / 8) * PI * 2)]), 24, paint, part, (a, h, b) => [x + a, y + h, z + b], tone);
  }

  /** A rounded rod from one point to another, as thick as `r` at each place along it. */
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

  /** A flat board with softened edges: its outline as [x, z] points, its top at y. */
  board(points, y, thick, paint, part, tone = 1) {
    const middle = [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
    const ring = (inset, h) => points.map(([x, z]) => {
      const [a, b] = [x - middle[0], z - middle[1]];
      const l = hypot(a, b) || 1;
      return [x - (a / l) * inset, y + h, z - (b / l) * inset];
    });
    const soft = Math.min(0.012, thick * 0.4);
    const edge = ring(soft, 0);
    this.sheet([ring(0, -thick), ring(0, -soft), edge], paint, part, { solid: true, tone });
    this.sheet([edge, edge.map(() => [middle[0], y, middle[1]])], paint, part, { tone });
  }
}

/** Corners rounded off: a rectangle from (x0, z0) to (x1, z1), as points for a board. */
export function slab(x0, z0, x1, z1, r = 0.02) {
  return [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 1], [x0 + r, z0 + r, 2], [x1 - r, z0 + r, 3]]
    .flatMap(([x, z, q]) => [0, 1, 2].map((i) => [x + r * cos((q + i / 2) * PI / 2), z + r * sin((q + i / 2) * PI / 2)]));
}

export { smooth };
