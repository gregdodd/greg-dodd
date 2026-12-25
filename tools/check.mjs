// Runs the lake without a screen, always the same way for the same seed, and checks that the
// physics keeps its promises, in both seasons.
//
//     node tools/check.mjs [seed] [minutes]
//     node tools/check.mjs screens

import { fileURLToPath } from 'node:url';
import { STEP, dice, random, room } from '../js/common.js';
import { Flock, Giant, KINDS, PERCH } from '../js/summer/fish.js';
import { BUTT, Cast, FLOAT, GRIP, HANDLE, Rig, TIP } from '../js/summer/fishing.js';
import { scale } from '../js/summer/lake.js';
import { DRILL, Figure } from '../js/winter/figure.js';
import { LURE_DEEP, Shoal } from '../js/winter/fish.js';
import { Snow } from '../js/winter/snow.js';
import { seeded } from '../js/winter/view.js';

const { abs, hypot, max, min } = Math;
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

const sound = (...rows) => rows.every((row) => row.every(Number.isFinite));

/** Ten minutes of random taps. */
function fishing({ view, flock, cast, step }) {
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

function promises(r) {
  const bites = r.bite.filter((t) => t < 8).length;
  return [
    ['nothing breaks in ' + minutes + ' minutes of random taps', r.broken === 0, `${r.casts} casts`],
    ['the line stretches less than 2%', at(r.pulled, 1) < 0.02, `worst ${show(at(r.pulled, 1) * 100)}%, usually ${show(at(r.pulled, 0.5) * 100, 3)}%`],
    ['the float lands where it was sent', at(r.landing, 1) < 0.35, `worst ${show(at(r.landing, 1))}, usually ${show(at(r.landing, 0.5))} units`],
    ['and stays near there', at(r.resting, 0.95) < 0.6, `95 in 100 within ${show(at(r.resting, 0.95))}, usually ${show(at(r.resting, 0.5))}, a second later`],
    ['the hands stay on the rod', at(r.hands, 1) < 0.06, `worst ${show(at(r.hands, 1), 3)}, usually ${show(at(r.hands, 0.5), 3)} units away`],
    ['a bite comes within about 8 seconds', bites / r.bite.length > 0.9, `${bites} of ${r.bite.length}, usually ${show(at(r.bite, 0.5), 1)} s, the slowest after ${show(at(r.bite, 1), 1)} s`],
    ['a fight is short', at(r.fight, 0.05) > 2 && at(r.fight, 0.95) < 7, `${show(at(r.fight, 0.05), 1)} to ${show(at(r.fight, 0.95), 1)} s, usually ${show(at(r.fight, 0.5), 1)} s`],
  ];
}

const show = (v, digits = 2) => v.toFixed(digits);

function print(title, checks, r) {
  console.log(title);
  for (const [what, good, how] of checks) console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}: ${how}`);
  if (r) console.log(`      caught: ${Object.entries(r.kinds).map(([k, n]) => `${n} ${k}`).join(', ')}`);
  if (checks.some(([, good]) => !good)) process.exitCode = 1;
}

/** Brush, walk and fish for a long time on the ice. */
function ice() {
  const roll = seeded(first + 2);
  const [W, H] = [1440, 900];
  const words = [[0, 0, 380, 205], [44, 800, 600, 880]];
  const snow = new Snow(W, H);
  for (const piece of snow.fall(words)) void piece;
  const start = snow.total;
  const under = () => { let sum = 0; for (const [l, t, r, b] of words) for (let y = t; y < b; y += 3) for (let x = l; x < r; x += 3) sum += snow.at(x, y); return sum; };
  const before = under();
  // A thousand strokes, a third of them straight at the words.
  let [x, y, ms] = [700, 400, 0];
  for (let i = 0; i < 1000; i++) {
    const [nx, ny] = i % 3 ? [x + (roll() - 0.5) * 160, y + (roll() - 0.5) * 160] : i % 2 ? [roll() * 420, roll() * 260] : [roll() * 640, 780 + roll() * 120];
    const to = [min(W, max(0, x + min(90, max(-90, nx - x)))), min(H, max(0, y + min(90, max(-90, ny - y))))];
    const t = performance.now();
    snow.brush(x, y, ...to, 44);
    snow.settle();
    ms += performance.now() - t;
    [x, y] = i % 3 ? to : [min(W, max(0, nx)), min(H, max(0, ny))];
  }
  const lost = abs(snow.total + snow.lost - start) / start;
  const moved = abs(under() - before) / before;
  const depths = snow.deep.reduce(([a, b], v) => [min(a, v), max(b, v)], [Infinity, 0]);
  for (let i = 0; i < 60 * 240; i++) snow.drift(1 / 60);
  const back = snow.deep.reduce((n, v, o) => n + (abs(v - snow.rest[o]) < 0.6), 0) / snow.deep.length;

  const shoal = new Shoal(W, H, { x: 860, y: 470 }, snow);
  shoal.lure = { x: 900, y: 476, deep: LURE_DEEP, home: { x: 900, y: 476 } };
  let [bites, was, astray] = [0, null, 0];
  for (let i = 0; i < 60 * 60 * minutes; i++) {
    shoal.step(1 / 60);
    if (shoal.hooked && !was) bites++;
    was = shoal.hooked;
    for (const f of shoal.fish) if (!(abs(f.x - W / 2) < W / 2 + 400 && abs(f.y - H / 2) < H / 2 + 400)) astray++;
  }

  // Walking about and drilling: a boot that is down must not slide, nor a bone stretch.
  const person = new Figure(900, 500, 0, 88);
  let [slid, stretch, steps, reach] = [0, 0, 0, 0];
  const bones = () => {
    const joint = (n) => person.parts.subarray(n * 16 + 12, n * 16 + 15);
    for (const [a, b, long] of [[2, 3, 0.31], [4, 5, 0.31], [6, 7, 0.38], [8, 9, 0.38]]) stretch = max(stretch, abs(hypot(...joint(a).map((v, k) => v - joint(b)[k])) - long));
  };
  Object.assign(person, { sit: 0, lying: 0, load: 1 });
  for (let k = 0; k < 40; k++) {
    person.walk([[60 + roll() * 1300, 60 + roll() * 780]], 120 + roll() * 240, k % 2 === 0);
    for (let i = 0; i < 400 && !person.arrived; i++) {
      const old = person.feet.map((f) => [f.x, f.y, f.t]);
      person.step(1 / 60, () => steps++);
      person.feet.forEach((f, n) => { if (old[n][2] === 1 && f.t === 1) slid = max(slid, hypot(f.x - old[n][0], f.y - old[n][1])); });
      bones();
    }
    person.walk([], 0);
    // Then a hole, a little ahead of them.
    Object.assign(person, { upright: 1, load: 0 });
    for (let i = 0; i <= 60; i++) {
      Object.assign(person.hole, { x: person.x + Math.cos(person.heading) * DRILL * 88, y: person.y + Math.sin(person.heading) * DRILL * 88, deep: (i / 60) * 0.34 });
      person.spin = i * 0.6;
      person.step(1 / 60);
      bones();
      reach = max(reach, person.miss);
    }
    Object.assign(person, { upright: 0, load: 1 });
  }
  return [
    ['brushed snow goes somewhere', lost < 1e-3, `${show(lost * 100, 5)}% is unaccounted for after 1000 strokes`],
    ['none of it moves under the words', moved < 1e-6, `${show(moved * 100, 4)}%`],
    ['and none is less than nothing', depths[0] >= 0 && depths[1] < 60, `${show(depths[0])} to ${show(depths[1], 1)} pixels deep`],
    ['a stroke takes little time', ms / 1000 < 4, `${show(ms / 1000)} ms for 90 pixels`],
    ['snow drifts back', back > 0.95, `${show(back * 100, 1)}% of it in four minutes`],
    ['no fish is lost', astray === 0, `${astray}`],
    ['they bite now and then', bites > minutes * 0.8, `${bites} times in ${minutes} minutes`],
    ['a boot that is down stays put', steps > 200 && slid === 0, `${show(slid)} pixels in ${steps} steps`],
    ['no bone stretches', stretch < 1e-3, `${show(stretch * 1000, 3)} mm`],
    ['the hands stay on the auger', reach < 0.06, `at most ${show(reach, 3)} m away`],
  ];
}

function report() {
  const above = fishing(lake(first));
  const m = mixing();
  print('Summer', [...promises(above), ['different schools stay apart', m.share < 0.01, `${show(m.share * 100)}% of fish were in among another kind; silver schools met ${m.merges} times`]], above);
  print('Winter', ice());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'screens') for (const size of [[360, 640], [390, 844], [1024, 768], [1440, 900], [2560, 1440], [390, 844, true], [1440, 900, true]]) for (const n of [1, 2]) screen(size[0], size[1], size[2], n);
  else report();
}
