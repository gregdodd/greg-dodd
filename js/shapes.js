// What the boat, the angler and the tackle look like. Everything faces along +x, the water is
// at y = 0, and one unit is about a metre.

import { FORE, PARTS, SHIN, THIGH, UPPER } from './angler.js';
import { CORNER, Mesh, slab, smooth } from './mesh.js';

const { PI, abs, cos, hypot, max, min, sin } = Math;
const mix = (a, b, t) => a + (b - a) * t;

export const PAINTS = ['rim', 'wood', 'bench', 'floor', 'oar', 'jacket', 'trousers', 'boots', 'hat', 'band', 'skin', 'cork', 'steel', 'float', 'foam', 'lure'];
const [RIM, WOOD, BENCH, FLOOR, OAR, JACKET, TROUSERS, BOOTS, HAT, BAND, SKIN, CORK, STEEL, FLOAT, FOAM, LURE] = PAINTS.keys();
// The parts, in the order that Rig in angler.js places them.
const [BOAT, TORSO, HEAD, ARM_R, FOREARM_R, ARM_L, FOREARM_L, LEG_R, SHIN_R, LEG_L, SHIN_L, HANDLE, BOB, BAIT] = Array(PARTS).keys();

// --- The boat ---

const STERN = -1.5;
const BOW = 1.74;
const ALONG = 36;
const HALF = smooth([[STERN, 0.41], [-1.15, 0.555], [-0.6, 0.675], [0, 0.7], [0.62, 0.6], [1.15, 0.375], [1.52, 0.145], [BOW, 0.006]], ALONG);

function half(x) {
  const i = max(1, HALF.findIndex((p) => p[0] >= x));
  const [a, b] = [HALF[i - 1], HALF[i]];
  return mix(a[1], b[1], min(1, max(0, (x - a[0]) / (b[0] - a[0]))));
}
const rim = (x) => 0.37 + 0.11 * max(0, x / BOW) ** 2 + 0.03 * max(0, x / STERN) ** 2;
const BOTTOM = 0.05;

/** A point on the inside of the hull. s: 0 at the rim, 1 down where the floor begins. */
function skin(x, side, s, proud = 0) {
  const b = half(x);
  const across = b * (1 - 0.6 * s ** 1.35) - proud;
  return [x, rim(x) - (rim(x) - BOTTOM) * s ** 0.85, side * max(0.002, across)];
}

// It gets darker toward the bottom, where less of the sky can be seen.
const gloom = (y) => mix(0.58, 1, min(1, max(0, (y - 0.04) / 0.3)));
// No two boards are cut from the same tree. The same ones every time, though.
const tree = (n) => 0.86 + 0.26 * abs((sin(n * 127.1) * 43758.5) % 1);

function boat(m) {
  const xs = HALF.map((p) => p[0]);
  const STRAKES = 5;
  for (const side of [1, -1]) {
    // Clinker planks. Each one overlaps the next, which leaves a narrow step that catches the light.
    for (let k = 0; k < STRAKES; k++) {
      const [s0, s1] = [0.04 + (k / STRAKES) * 0.96, 0.04 + ((k + 1) / STRAKES) * 0.96];
      const tone = tree(k + side * 11);
      const shade = (p) => tone * gloom(p[1]);
      m.sheet([xs.map((x) => skin(x, side, s0, 0.02)), xs.map((x) => skin(x, side, (s0 + s1) / 2, 0.012)), xs.map((x) => skin(x, side, s1, 0.002))], WOOD, BOAT, { round: false, tone: shade });
      m.sheet([xs.map((x) => skin(x, side, s1, 0.002)), xs.map((x) => skin(x, side, s1 + 0.02, 0.024))], WOOD, BOAT, { round: false, tone: (p) => shade(p) * 0.45 });
    }
    for (let n = 0; n < 9; n++) {
      const x = -1.22 + n * 0.31;
      const strip = (dx, proud) => Array.from({ length: 9 }, (_, i) => skin(x + dx, side, 0.02 + (i / 8) * 0.98, proud));
      m.sheet([strip(-0.022, 0.018), strip(-0.016, 0.044), strip(0.016, 0.044), strip(0.022, 0.018)], RIM, BOAT, { round: false, tone: (p) => 1.12 * gloom(p[1]) });
    }
    // The outside, which is hardly seen from here, and the rail along the top.
    const edge = (out, down) => xs.map((x, i) => {
      const a = HALF[max(0, i - 1)];
      const b = HALF[min(ALONG, i + 1)];
      const l = hypot(b[0] - a[0], b[1] - a[1]);
      return [x - ((b[1] - a[1]) / l) * out, rim(x) - down, side * max(0.001, HALF[i][1] + ((b[0] - a[0]) / l) * out)];
    });
    m.sheet([edge(0.012, 0.02), edge(-0.01, 0.2), edge(-0.07, 0.42)], WOOD, BOAT, { round: false, tone: 0.8 });
    m.sheet([edge(0.042, 0.05), edge(0.044, 0.02), edge(0.03, 0.005)], RIM, BOAT, { round: false, tone: 0.82 });
    m.sheet([edge(0.034, 0.006), edge(0.018, -0.006), edge(-0.028, -0.006), edge(-0.042, 0.008), edge(-0.044, 0.05)], RIM, BOAT, { round: false });
    const x = 0.3;
    const z = side * half(x);
    m.board(slab(x - 0.11, z - 0.034, x + 0.11, z + 0.034, 0.02), rim(x) + 0.026, 0.04, BENCH, BOAT, 0.95);
    for (const dx of [-0.042, 0.042]) m.limb([x + dx, rim(x), z], [x + dx, rim(x) + 0.085, z], 0.012, OAR, BOAT);
  }

  for (let n = -2; n <= 2; n++) {
    const list = xs.filter((x) => x > -1.46 && x < 1.42);
    const wide = (x) => half(x) * 0.41;
    const row = (t) => list.map((x) => [x, BOTTOM + 0.012 - abs(t) * 0.004, wide(x) * ((n + t * 0.475) / 2.5)]);
    m.sheet([row(-1), row(-0.8), row(0.8), row(1)], FLOOR, BOAT, { round: false, tone: tree(n + 40) * 0.76 });
  }
  m.sheet([-1, 1].map((t) => xs.map((x) => [x, BOTTOM - 0.005, half(x) * 0.43 * t])), RIM, BOAT, { round: false, tone: 0.3 });

  // The transom, which closes the stern: a thick board with a softly arched top.
  const w = half(STERN);
  const arch = (x, drop) => Array.from({ length: 13 }, (_, i) => {
    const t = (i / 12) * 2 - 1;
    return [x, rim(STERN) + 0.045 * (1 - t * t) - drop, (w + 0.02) * t];
  });
  m.sheet([arch(STERN - 0.05, 0.3), arch(STERN - 0.045, 0), arch(STERN - 0.03, -0.008), arch(STERN + 0.012, -0.008), arch(STERN + 0.026, 0.004), arch(STERN + 0.03, 0.3)], RIM, BOAT, { round: false, tone: 1.06 });
  // Two knees hold it to the sides, and a breasthook holds the sides together at the bow.
  for (const side of [1, -1]) m.board([[STERN + 0.02, side * (w - 0.02)], [STERN + 0.24, side * (half(STERN + 0.24) - 0.025)], [STERN + 0.12, side * (w - 0.06)], [STERN + 0.02, side * (w - 0.2)]], rim(STERN) - 0.004, 0.03, BENCH, BOAT, 0.95);
  const nose = [0, 0.25, 0.5, 0.75, 1].map((t) => [mix(1.34, BOW - 0.02, t), half(mix(1.34, BOW - 0.02, t)) - 0.004]);
  const hook = (t) => nose.map(([x, z], i) => [x + (1 - abs(t)) * 0.1 * (1 - i / 4), rim(x) + 0.004, z * t]);
  m.sheet([-1, -0.6, -0.2, 0.2, 0.6, 1].map(hook), BENCH, BOAT, { round: false, tone: 0.98 });
  m.sheet([-1, -0.6, -0.2, 0.2, 0.6, 1].map((t) => [hook(t)[0], [hook(t)[0][0], rim(1.3) - 0.04, hook(t)[0][2]]]), BENCH, BOAT, { round: false, tone: 0.5 });
  m.board(slab(BOW - 0.07, -0.032, BOW + 0.055, 0.032, 0.025), rim(BOW) + 0.03, 0.3, RIM, BOAT, 1.08); // the stem

  // Three benches, of two boards each, resting on a ledge along either side.
  const seat = (from, to, y, n) => {
    const reach = (x) => half(x) * 0.93;
    const gap = (from + to) / 2;
    for (const [a, b, t] of [[from, gap - 0.006, n], [gap + 0.006, to, n + 1]]) {
      const ends = [[b, reach(b)], [a, reach(a)], [a, -reach(a)], [b, -reach(b)]];
      const outline = ends.flatMap(([x, z], i) => {
        const [px, pz] = ends[(i + 3) % 4];
        const [nx, nz] = ends[(i + 1) % 4];
        const [p, q] = [hypot(px - x, pz - z), hypot(nx - x, nz - z)];
        return [[x + ((px - x) / p) * 0.015, z + ((pz - z) / p) * 0.015], [x + ((nx - x) / q) * 0.015, z + ((nz - z) / q) * 0.015]];
      });
      m.board(outline, y, 0.035, BENCH, BOAT, tree(t));
    }
  };
  seat(-1.36, -1.02, 0.29, 3);
  seat(-0.57, -0.27, 0.285, 5);
  seat(0.62, 0.9, 0.305, 8);

  for (const side of [1, -1]) {
    const a = side * 0.115;
    const put = (x, y, z) => [0.04 + x * cos(a) + z * sin(a), 0.335 + y + x * 0.012, side * 0.435 - x * sin(a) + z * cos(a)];
    m.limb(put(-1.02, 0, 0), put(0.72, 0, 0), [0.021, 0.018], OAR, BOAT);
    m.limb(put(-1.16, 0, 0), put(-1.0, 0, 0), 0.026, BENCH, BOAT, 0.8);
    m.limb(put(-0.2, 0, 0), put(-0.02, 0, 0), 0.026, BOOTS, BOAT, 1.4);
    const blade = [[0.016, 0.64], [0.03, 0.74], [0.062, 0.86], [0.07, 1.0], [0.066, 1.14], [0.05, 1.19], [0.0, 1.2]];
    const rows = [-1, -0.5, 0, 0.5, 1].map((t) => blade.map(([r, x]) => put(x, 0.016 * (1 - abs(t)), r * t)));
    m.sheet(rows, OAR, BOAT, { round: false, tone: 1.04 });
  }
}

// --- The angler ---

function angler(m) {
  // The jacket: wide at the shoulders, with soft folds that run down and in to the waist.
  const body = [[0.0, 0.0], [0.15, 0.0], [0.175, 0.08], [0.17, 0.18], [0.19, 0.3], [0.215, 0.4], [0.185, 0.485], [0.105, 0.54], [0.08, 0.56]];
  m.turned(body, 40, JACKET, TORSO, (x, y, z) => {
    const a = Math.atan2(z, x);
    const fold = 1 + 0.035 * sin(a * 7 + y * 9) * min(1, max(0, (0.5 - y) * 4));
    const wide = y > 0.2 ? 1.5 : 1.2;
    return [x * 0.84 * fold - 0.01, y, z * wide * fold];
  }, ([x, y, z]) => (abs(z) < 0.012 && x > 0 ? 0.7 : 1 - 0.1 * max(0, sin(Math.atan2(z, x) * 7 + y * 9 + 1.2)) * (y < 0.5 ? 1 : 0)));
  m.ring(0.088, 0.034, [0, 0.545, 0], JACKET, TORSO, 0.84); // the collar
  m.limb([0.0, 0.5, 0], [0.015, 0.62, 0], 0.06, SKIN, TORSO, 0.85);
  m.ball(0.1, [0.02, 0.015, 0], SKIN, HEAD, [1.05, 1.15, 0.9]);

  // The hat: rings of plaited straw, a little uneven, with a pinch in the crown.
  const straw = [[0.244, -0.004], [0.247, 0.005], [0.232, 0.014], [0.216, 0.019], [0.2, 0.024], [0.183, 0.029], [0.163, 0.035], [0.138, 0.042], [0.13, 0.06], [0.126, 0.085], [0.12, 0.118], [0.104, 0.142], [0.078, 0.152], [0.05, 0.153], [0.024, 0.149], [0, 0.147]];
  straw.slice(0, -1).forEach((p, i) => {
    const plait = i > 0 && i < 8 ? (i % 2 ? 1.03 : 0.95) : 1;
    const shape = (x, y, z) => {
      const r = hypot(x, z);
      const a = Math.atan2(z, x);
      const dip = r > 0.15 ? 0.02 * cos(a * 2) * ((r - 0.15) / 0.12) : 0;
      return [x * 1.04, y + 0.03 + dip - (y > 0.12 ? 0.03 * max(0, 1 - abs(z) / 0.05) : 0), z * 0.97];
    };
    m.sheet([p, straw[i + 1]].map(([r, h]) => Array.from({ length: 40 }, (_, n) => shape(r * cos((n / 20) * PI), h, r * sin((n / 20) * PI)))), HAT, HEAD, { tone: plait });
  });
  m.turned([[0.142, 0.07], [0.145, 0.078], [0.139, 0.106], [0.132, 0.112]], 32, BAND, HEAD, (x, y, z) => [x * 1.04, y, z * 0.97]);

  // Arms. Each bone runs along its own y, from its own joint.
  for (const [upper, fore, side] of [[ARM_R, FOREARM_R, 1], [ARM_L, FOREARM_L, -1]]) {
    const sleeve = (y, x, z) => 1 - 0.13 * max(0, sin(y * 46 + x * 9 + z * 7)) ** 2;
    m.turned([[0, -0.075], [0.055, -0.06], [0.083, -0.01], [0.086, 0.06], [0.076, 0.16], [0.071, 0.26], [0.07, UPPER], [0.045, UPPER + 0.055], [0, UPPER + 0.066]], 16, JACKET, upper, undefined, ([x, y, z]) => sleeve(y, x, z));
    m.turned([[0, -0.066], [0.045, -0.055], [0.07, 0], [0.067, 0.08], [0.058, 0.18], [0.054, 0.255]], 16, JACKET, fore, undefined, ([x, y, z]) => sleeve(y, x, z));
    m.turned([[0.054, 0.25], [0.061, 0.255], [0.061, 0.285], [0.04, 0.287]], 16, JACKET, fore, undefined, 0.8); // the cuff
    m.limb([0, 0.28, 0], [0, 0.33, 0], 0.034, SKIN, fore, 0.95);
    m.ball(0.05, [0, FORE, 0], SKIN, fore, [1, 0.95, 0.86]);
    for (let f = 0; f < 4; f++) m.limb([0.03 - f * 0.019, FORE + 0.018, 0.034], [0.028 - f * 0.018, FORE + 0.04, -0.012], 0.0125, SKIN, fore, 0.92 + (f % 2) * 0.1);
    m.limb([0.024, FORE - 0.015, -0.03 * side], [0.052, FORE + 0.022, -0.012 * side], 0.0135, SKIN, fore, 1.05);
  }
  for (const [thigh, shin] of [[LEG_R, SHIN_R], [LEG_L, SHIN_L]]) {
    m.turned([[0, -0.09], [0.07, -0.07], [0.098, 0], [0.095, 0.12], [0.083, 0.25], [0.078, THIGH], [0.05, THIGH + 0.06], [0, THIGH + 0.07]], 16, TROUSERS, thigh, undefined, ([x, y, z]) => 1 - 0.14 * max(0, sin(y * 34 + z * 12)) ** 2);
    m.turned([[0, -0.07], [0.05, -0.058], [0.078, 0], [0.074, 0.1], [0.062, 0.2]], 16, TROUSERS, shin);
    m.turned([[0.06, 0.16], [0.076, 0.165], [0.072, 0.24], [0.062, 0.33], [0.05, SHIN]], 16, BOOTS, shin);
    m.ball(0.066, [0.055, SHIN, 0], BOOTS, shin, [1.75, 0.8, 0.95]);
  }
}

// --- The tackle ---

function tackle(m) {
  // Cork rings, a dark butt, and a small reel. Its x points down, so the reel sits at -x.
  m.turned([[0, -0.015], [0.026, -0.012], [0.028, 0.02], [0.024, 0.03]], 12, BOOTS, HANDLE);
  for (let i = 0; i < 9; i++) {
    const y = 0.03 + i * 0.047;
    const r = 0.025 + 0.004 * sin((i / 8) * PI);
    m.turned([[r - 0.003, y], [r, y + 0.006], [r, y + 0.041], [r - 0.003, y + 0.047]], 12, CORK, HANDLE, undefined, i % 2 ? 0.93 : 1.04);
  }
  m.turned([[0.022, 0.453], [0.019, 0.47], [0.015, 0.52], [0.012, 0.53]], 12, STEEL, HANDLE);
  const across = (x, y, z) => [x - 0.062, z + 0.27, y];
  m.turned([[0, -0.05], [0.044, -0.05], [0.046, -0.042], [0.03, -0.036], [0.03, 0.036], [0.046, 0.042], [0.044, 0.05], [0, 0.05]], 18, STEEL, HANDLE, across);
  m.limb([-0.062, 0.27, -0.05], [-0.062, 0.27, -0.08], 0.008, STEEL, HANDLE, 0.8);
  m.limb([-0.062, 0.235, -0.08], [-0.062, 0.305, -0.08], 0.009, STEEL, HANDLE);
  m.ball(0.017, [-0.062, 0.312, -0.094], CORK, HANDLE);

  m.turned([[0, -0.2], [0.011, -0.19], [0.013, -0.1], [0.05, -0.075], [0.088, -0.03], [0.102, 0.018]], 20, FOAM, BOB);
  m.turned([[0.102, 0.018], [0.107, 0.022], [0.107, 0.036], [0.101, 0.041]], 20, BOOTS, BOB, undefined, 0.8);
  m.turned([[0.101, 0.041], [0.084, 0.088], [0.05, 0.118], [0.02, 0.128], [0.015, 0.15], [0.015, 0.22], [0, 0.228]], 20, FLOAT, BOB);

  // The lure: a little painted fish with a hook under it. It hangs by the nose, so its y points up the line.
  m.turned([[0, 0.02], [0.014, 0.012], [0.03, -0.02], [0.036, -0.06], [0.028, -0.11], [0.012, -0.15], [0.006, -0.16]], 12, LURE, BAIT, (x, y, z) => [x * 1.25, y, z * 0.8], ([x]) => (x < 0 ? 1.15 : 0.85));
  m.sheet([[[0, -0.15, 0], [0, -0.15, 0.002]], [[0.045, -0.21, 0], [-0.045, -0.21, 0.002]]], FLOAT, BAIT, { round: false });
  m.ring(0.018, 0.004, [0.05, -0.1, 0], STEEL, BAIT);
}

export function build() {
  const m = new Mesh();
  boat(m);
  angler(m);
  tackle(m);
  return { numbers: new Float32Array(m.numbers), count: m.numbers.length / CORNER };
}
