// Runs the lake without a screen, always the same way for the same seed, and checks that the
// physics keeps its promises, in both views.
//
//     node tools/check.mjs [seed] [minutes]
//     node tools/check.mjs screens

import { fileURLToPath } from 'node:url';
import { Flock, Giant, KINDS, PERCH } from '../js/above/fish.js';
import { room, scale } from '../js/above/lake.js';
import { BASE, D, DeepCast, FAR, HOME, IOR, MIDDLE, Shoal, TILT, TURN, W, bed } from '../js/block/fish.js';
import { STEP, dice, random } from '../js/common.js';
import { BUTT, Cast, FLOAT, GRIP, HANDLE, LURE, Rig, TIP } from '../js/fishing.js';

const { abs, cos, hypot, max, min, sin, sqrt } = Math;
const [first = 1, minutes = 10] = process.argv.slice(2).map(Number);
/** Random numbers that come out the same every time. */
function seed(n) {
  let state = n | 0;
  dice(() => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}

const at = (list, part) => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * part))] ?? NaN;

/** The same lake as on the page, with nothing to draw it. */
export function lake(n, halfW = 20, halfH = 12.5, prepare = null) {
  seed(n);
  const view = { halfW, halfH, px: 36, home: { x: halfW * 0.2, z: halfH * 0.1 }, lies: 0.5, roam: 0.3, still: false, open: (x, z, pad = 1) => Math.abs(x) < halfW - pad && Math.abs(z) < halfH - pad };
  const flock = new Flock();
  flock.giant = new Giant();
  flock.resize(halfW, halfH);
  prepare?.(view, flock);
  const touches = [];
  const cast = new Cast(flock, { touch: (...t) => touches.push(t) }, view);
  cast.settle(view.home.x - 4, view.home.z + 3);
  flock.scatter();
  for (let i = 0; i < 60; i++) flock.step(STEP);
  const step = () => {
    flock.remember();
    cast.step(STEP);
    flock.step(STEP);
    flock.giant.step(STEP, halfW, halfH, cast.angler.boat, flock.main);
  };
  return { view, flock, cast, step, touches };
}

/** How far the worst link is from its proper length. The last one, at the tip of the rod, is left out while it is very short. */
export function stretch(tackle) {
  let worst = 0;
  const { p, order, count } = tackle;
  for (let j = 0; j < count; j++) {
    const a = order[j] * 3;
    const b = order[j + 1] * 3;
    const rest = tackle.rest(j);
    if (rest > 0.1) worst = Math.max(worst, Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) / rest - 1);
  }
  return worst;
}

const HIGHEST = 2.6; // units above the water: more would leave the top of the window (see DeepCast)
const sound = (...rows) => rows.every((row) => row.every(Number.isFinite));

/** The block, with nothing to draw it. */
function block(n) {
  seed(n);
  const flock = new Shoal();
  const cast = new DeepCast(flock, { touch() {} }, { home: HOME, lies: 0.42, roam: 0.12, still: false });
  cast.settle(W * 0.34, D * 0.6);
  flock.scatter();
  return { view: { halfW: W, halfH: D }, flock, cast, step() { flock.remember(); cast.step(STEP); flock.step(STEP); } };
}

/** Ten minutes of random taps. look: anything else to see to, after each step. */
function fishing({ view, flock, cast, step }, look) {
  const { tackle } = cast;
  const rig = new Rig();
  const r = { pulled: [], landing: [], resting: [], kick: [], bite: [], fight: [], hands: [], kinds: {}, broken: 0, casts: 0, tugged: 0 };
  let phase = '';
  let since = 0;
  let next = 0;
  let shake = 0;
  let before = new Float64Array(3);
  for (let i = 0; i < minutes * 60 * 30; i++) {
    if (i >= next) {
      // Sometimes one tap and a long wait, sometimes several at once.
      cast.cast((random() * 2 - 1) * view.halfW, (random() * 2 - 1) * view.halfH, true);
      next = i + (random() < 0.25 ? 5 : 30 * (6 + random() * 18));
    }
    step();
    look?.(i, since);
    since += STEP;
    if (!sound(tackle.p, tackle.v, cast.angler.now, flock.x, flock.z, flock.heading)) {
      r.broken++;
      break;
    }
    r.pulled.push(stretch(tackle));
    rig.set(cast.angler, tackle, 1);
    const { p } = tackle;
    for (let h = 0; h < 2; h++) {
      // From the hand to the nearest place on the handle.
      const along = [0, 1, 2].map((c) => (p[GRIP * 3 + c] - p[BUTT * 3 + c]) / HANDLE);
      const to = [0, 1, 2].map((c) => rig.hand[h * 3 + c] - p[BUTT * 3 + c]);
      const up = Math.max(0, Math.min(HANDLE, to.reduce((sum, v, c) => sum + v * along[c], 0)));
      r.hands.push(Math.hypot(...to.map((v, c) => v - along[c] * up)));
    }
    const off = Math.hypot(p[FLOAT * 3] - cast.mark.x, p[FLOAT * 3 + 2] - cast.mark.z);
    if (phase === 'swing' && cast.phase === 'fly') r.kick.push(Math.min(cast.needed, 99));
    if (phase === 'fly' && cast.phase === 'wait') {
      r.casts++;
      r.landing.push(off);
    }
    if (cast.phase === 'wait' && phase === 'wait' && since >= 1 && since - STEP < 1) r.resting.push(off);
    if (phase === 'wait' && cast.phase === 'fight') {
      r.bite.push(since);
      const { name } = flock.kinds[flock.kind[cast.fish]];
      r.kinds[name] = (r.kinds[name] ?? 0) + 1;
    }
    if (phase === 'land' && cast.phase === 'rest') r.fight.push(since + r.held);
    if (phase === 'fight' && cast.phase === 'land') r.held = since;
    if (phase !== cast.phase) since = 0;
    phase = cast.phase;
    const tip = p.slice(TIP * 3, TIP * 3 + 3);
    shake = Math.max(shake, Math.hypot(...tip.map((v, c) => v - before[c])));
    before = tip;
  }
  return r;
}

/** What has to be true of the block only: fish inside it, the lure off the bottom, the tackle in the window. */
function inside({ flock, cast }) {
  const r = { looked: 0, out: 0, buried: 0, pinned: 0, lure: [], lift: 0, high: 0 };
  const { p } = cast.tackle;
  const look = (i, since) => {
    if (cast.phase === 'wait' && cast.t > 1) r.lift = max(r.lift, p[FLOAT * 3 + 1]);
    if (cast.phase === 'wait' && cast.t > 3) r.lure.push(p[LURE * 3 + 1] - bed(p[LURE * 3], p[LURE * 3 + 2]));
    r.high = max(r.high, p[TIP * 3 + 1], p[FLOAT * 3 + 1]);
    if (i % 10) return;
    for (let f = 0; f < flock.count; f++) {
      if (abs(flock.x[f]) > W - 0.35 || abs(flock.z[f]) > D - 0.35) r.pinned++;
      const half = flock.size[f] / 2;
      for (const end of [-1, 0, 1]) {
        const x = flock.x[f] + cos(flock.heading[f]) * cos(flock.pitch[f]) * half * end;
        const y = flock.y[f] + sin(flock.pitch[f]) * half * end;
        const z = flock.z[f] + sin(flock.heading[f]) * cos(flock.pitch[f]) * half * end;
        if (abs(x) > W || abs(z) > D || (y > 0.05 && f !== flock.caught)) r.out++;
        else if (y < bed(x, z)) r.buried++;
        r.looked++;
      }
    }
  };
  return { r, look };
}

/** The five rounds of guessing that the graphics card does, against the exact answer found by halving. */
function bending() {
  let worst = 0;
  for (let n = 0; n < 20000; n++) {
    const pick = ({ least, most }) => least - 0.1 + random() * (most - least + 0.2);
    const [turn, tilt] = [pick(TURN), pick(TILT)];
    const eye = [sin(turn) * cos(tilt) * FAR, sin(tilt) * FAR + MIDDLE, cos(turn) * cos(tilt) * FAR];
    const spot = [(random() * 2 - 1) * W, random() * BASE, (random() * 2 - 1) * D];
    const side = n % 3; // through the cut side at +x, the surface, or the cut side at +z
    const level = [W, 0, D][side];
    const [a, b] = [eye[side] - level, level - spot[side]];
    const d = hypot(...[0, 1, 2].filter((k) => k !== side).map((k) => spot[k] - eye[k]));
    let x = (d * a) / (a + b / IOR);
    for (let i = 0; i < 5; i++) { const s = x / hypot(x, a); x = max(d - (b * s) / sqrt(IOR * IOR - s * s), 0); }
    let [low, high] = [0, d];
    for (let i = 0; i < 60; i++) { const m = (low + high) / 2; (m / hypot(m, a) > (IOR * (d - m)) / (hypot(d - m, b) || 1) ? (high = m) : (low = m)); }
    worst = max(worst, abs(x - low));
  }
  return worst;
}

/** How often a small fish of one kind is among those of another: nearer to three of them than to any of its own. */
function mixing() {
  const { flock, cast, step } = lake(first + 100);
  let among = 0;
  let merges = 0;
  const pairs = () => flock.groups.filter((g) => g.mate).length;
  let all = 0;
  for (let i = 0; i < 30 * 240; i++) {
    const before = pairs();
    step();
    merges += Math.max(0, pairs() - before);
    if (i % 15) continue;
    for (let k = PERCH; k < KINDS.length; k++)
      for (let a = flock.first[k]; a < flock.first[k] + flock.live[k]; a += k === KINDS.length - 1 ? 9 : 1) {
        if (Math.abs(flock.x[a]) > 20 || Math.abs(flock.z[a]) > 12.5 || flock.guest[a] || a === cast.fish) continue;
        let others = 0;
        for (let o = PERCH; o < KINDS.length; o++) {
          if (o === k) continue;
          for (let b = flock.first[o]; b < flock.first[o] + flock.live[o]; b++) if ((flock.x[a] - flock.x[b]) ** 2 + (flock.z[a] - flock.z[b]) ** 2 < 0.36) others++;
        }
        all++;
        if (others >= 3) among++;
      }
  }
  return { share: among / all, merges };
}

/**
 * The page at one size, tapped every 14 seconds: how many fish are out of the picture or under
 * the words at once, and how long the angler and the fish take.
 */
function screen(width, height, about, n) {
  const px = scale(width, height);
  const part = room(width, height, about);
  const { view, flock, cast, step } = lake(n, width / px / 2, height / px / 2, (view, flock) => {
    const across = (x) => (x - width / 2) / px;
    const down = (y) => (y - height / 2) / px;
    const words = [0, 0, width > 760 ? 400 : 330, width > 760 ? 215 : 165, 20, height - 50, 220, height - 15];
    flock.words.set(words.map((v, i) => (i % 2 ? down(v) : across(v))));
    flock.resize((part.right - part.left) / px / 2, (part.bottom - part.top) / px / 2, part.thin ?? 1, across((part.left + part.right) / 2), down((part.top + part.bottom) / 2));
    view.home = { x: across(part.left + (part.right - part.left) * part.x), z: down(part.top + (part.bottom - part.top) * part.y) };
    view.open = (x, z, pad = 1) => { const wall = flock.wall(x, z, pad); return !wall.x && !wall.z; };
  });
  const r = { lost: [], under: [], splash: [], bite: [] };
  let next = 60;
  let tapped = -1;
  let phase = '';
  let down = 0;
  for (let i = 0; i < 4 * 60 * 30; i++) {
    if (i >= next && (cast.phase === 'rest' || cast.phase === 'wait')) {
      const to = cast.anywhere();
      cast.cast(to.x, to.z, true);
      tapped = i;
      next = i + 14 * 30;
    }
    step();
    if (tapped >= 0 && phase === 'fly' && cast.phase === 'wait') r.splash.push(((down = i) - tapped) * STEP);
    if (tapped >= 0 && phase === 'wait' && cast.phase === 'fight') {
      r.bite.push((i - down) * STEP);
      tapped = -1;
    }
    phase = cast.phase;
    if (i % 5) continue;
    let lost = 0;
    let under = 0;
    const [, , right, bottom] = flock.words;
    KINDS.forEach((_, k) => {
      for (let a = flock.first[k]; a < flock.first[k] + flock.live[k]; a++) {
        if (Math.abs(flock.x[a] - flock.midX) > flock.halfW + 0.3 || Math.abs(flock.z[a] - flock.midZ) > flock.halfH + 0.3) lost++;
        else if (flock.x[a] < right && flock.z[a] < bottom) under++;
      }
    });
    r.lost.push(lost);
    r.under.push(under);
  }
  const show = (v) => v.toFixed(1);
  const good = at(r.lost, 0.95) <= 25 && at(r.bite, 1) < 8;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${width}x${height}${about ? ' About' : ''}: out of the picture 95% of the time ${at(r.lost, 0.95)} or fewer, worst ${at(r.lost, 1)}; under the words, 95% ${at(r.under, 0.95)}, worst ${at(r.under, 1)}; tap to splash ${show(at(r.splash, 0.5))} s, worst ${show(at(r.splash, 1))}; splash to bite ${show(at(r.bite, 0.5))} s, worst ${show(at(r.bite, 1))} (${r.bite.length} of ${r.splash.length})`);
  if (!good) process.exitCode = 1;
}

/** The promises that are the same in both views. */
function promises(r, slow) {
  const bites = r.bite.filter((t) => t < 8).length;
  return [
    ['nothing breaks in ' + minutes + ' minutes of random taps', r.broken === 0, `${r.casts} casts`],
    ['the line stretches less than 2%', at(r.pulled, 1) < 0.02, `worst ${show(at(r.pulled, 1) * 100)}%, usually ${show(at(r.pulled, 0.5) * 100, 3)}%`],
    ['the float lands where it was sent', at(r.landing, 1) < 0.35, `worst ${show(at(r.landing, 1))}, usually ${show(at(r.landing, 0.5))} units`],
    ['and stays near there', at(r.resting, 0.95) < 0.6, `95 in 100 within ${show(at(r.resting, 0.95))}, usually ${show(at(r.resting, 0.5))}, a second later`],
    ['the hands stay on the rod', at(r.hands, 1) < 0.06, `worst ${show(at(r.hands, 1), 3)}, usually ${show(at(r.hands, 0.5), 3)} units away`],
    ['a bite comes within about 8 seconds', bites / r.bite.length > 0.9, `${bites} of ${r.bite.length}, usually ${show(at(r.bite, 0.5), 1)} s, the slowest after ${show(at(r.bite, 1), 1)} s`],
    ['a fight is short', at(r.fight, 0.05) > 2 && at(r.fight, 0.95) < slow, `${show(at(r.fight, 0.05), 1)} to ${show(at(r.fight, 0.95), 1)} s, usually ${show(at(r.fight, 0.5), 1)} s`],
  ];
}

const show = (v, digits = 2) => v.toFixed(digits);

function print(title, checks, r) {
  console.log(title);
  for (const [what, good, how] of checks) console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}: ${how}`);
  console.log(`      caught: ${Object.entries(r.kinds).map(([k, n]) => `${n} ${k}`).join(', ')}`);
  if (checks.some(([, good]) => !good)) process.exitCode = 1;
}

function report() {
  const above = fishing(lake(first));
  const m = mixing();
  print('From above', [...promises(above, 7), ['different schools stay apart', m.share < 0.01, `${show(m.share * 100)}% of fish were in among another kind; silver schools met ${m.merges} times`]], above);

  const scene = block(first);
  const { r, look } = inside(scene);
  const deep = fishing(scene, look);
  const bent = bending();
  print('In 3D', [
    ...promises(deep, 8),
    ['the lure hangs clear of the bottom', at(r.lure, 0.01) > 0, `usually ${show(at(r.lure, 0.5))} above it, 1 in 100 under ${show(at(r.lure, 0.01))}`],
    ['and the float stays in the water', r.lift < 0.3, `at most ${show(r.lift)} above it`],
    ['a cast stays low enough to be seen', r.high < HIGHEST, `rod and float at most ${show(r.high)} above the water`],
    ['no fish leaves the block', r.out === 0, `${r.out} of ${r.looked} noses, middles and tails`],
    ['nor stays pressed against a side', (r.pinned * 3) / r.looked < 0.03, `${show((r.pinned * 300) / r.looked)}% of the time`],
    ['or swims into the bottom', r.buried / r.looked < 0.002, `${show((r.buried / r.looked) * 100, 3)}%`],
    ['light bends as Snell says', bent < 0.02, `worst ${show(bent, 4)} units off`],
  ], deep);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'screens') for (const size of [[360, 640], [390, 844], [1024, 768], [1440, 900], [2560, 1440], [390, 844, true], [1440, 900, true]]) for (const n of [1, 2]) screen(size[0], size[1], size[2], n);
  else report();
}
