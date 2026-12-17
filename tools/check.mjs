// Runs the lake without a screen, always the same way for the same seed, and checks that the
// physics keeps its promises.
//
//     node tools/check.mjs [seed] [minutes]

import { fileURLToPath } from 'node:url';
import { Rig } from '../js/angler.js';
import { Cast } from '../js/cast.js';
import { random, seed } from '../js/chance.js';
import { Flock } from '../js/flock.js';
import { Giant } from '../js/giants.js';
import { KINDS, PERCH } from '../js/kinds.js';
import { BUTT, FLOAT, GRIP, HANDLE, TIP } from '../js/tackle.js';

const STEP = 1 / 30;
const [first = 1, minutes = 10] = process.argv.slice(2).map(Number);
const at = (list, part) => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * part))] ?? NaN;

/** The same lake as on the page, with nothing to draw it. */
export function lake(n, halfW = 20, halfH = 12.5) {
  seed(n);
  const view = { halfW, halfH, px: 36, home: { x: halfW * 0.2, z: halfH * 0.1 }, still: false, open: (x, z, pad = 1) => Math.abs(x) < halfW - pad && Math.abs(z) < halfH - pad };
  const flock = new Flock();
  flock.giant = new Giant();
  flock.resize(halfW, halfH);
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

function fishing() {
  const { view, flock, cast, step } = lake(first);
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
      const { name } = KINDS[flock.kind[cast.fish]];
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
  let all = 0;
  for (let i = 0; i < 30 * 240; i++) {
    step();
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
  return { share: among / all, merges: flock.merges ?? 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) report();

function report() {
  const r = fishing();
  const m = mixing();
  const show = (v, digits = 2) => v.toFixed(digits);
  const bites = r.bite.filter((t) => t < 8).length;
  const checks = [
    ['nothing breaks in ' + minutes + ' minutes of random taps', r.broken === 0, `${r.casts} casts`],
    ['the line stretches less than 2%', at(r.pulled, 1) < 0.02, `worst ${show(at(r.pulled, 1) * 100)}%, usually ${show(at(r.pulled, 0.5) * 100, 3)}%`],
    ['the float lands where it was sent', at(r.landing, 1) < 0.35, `worst ${show(at(r.landing, 1))}, usually ${show(at(r.landing, 0.5))} units`],
    ['and stays near there', at(r.resting, 0.95) < 0.6, `95 in 100 within ${show(at(r.resting, 0.95))}, usually ${show(at(r.resting, 0.5))}, a second later`],
    ['the hands stay on the rod', at(r.hands, 1) < 0.06, `worst ${show(at(r.hands, 1), 3)}, usually ${show(at(r.hands, 0.5), 3)} units away`],
    ['a bite comes within about 8 seconds', bites / r.bite.length > 0.9, `${bites} of ${r.bite.length}, usually ${show(at(r.bite, 0.5), 1)} s`],
    ['a fight is short', at(r.fight, 0.05) > 2 && at(r.fight, 0.95) < 7, `${show(at(r.fight, 0.05), 1)} to ${show(at(r.fight, 0.95), 1)} s, usually ${show(at(r.fight, 0.5), 1)} s`],
    ['different schools stay apart', m.share < 0.01, `${show(m.share * 100)}% of fish were in among another kind; silver schools met ${m.merges} times`],
  ];
  for (const [what, good, how] of checks) console.log(`${good ? 'ok  ' : 'FAIL'}  ${what}: ${how}`);
  console.log(`      kick at release: usually ${show(at(r.kick, 0.5), 1)}, 9 in 10 under ${show(at(r.kick, 0.9), 1)}, worst ${show(at(r.kick, 1), 1)} units a second. Caught: ${Object.entries(r.kinds).map(([k, n]) => `${n} ${k}`).join(', ')}`);
  if (checks.some(([, good]) => !good)) process.exitCode = 1;
}
