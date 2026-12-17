// The fishing: turn, cast, wait, feel a bite, play the fish, and let it go. `phase` says which
// of these is happening now.
//
// This only decides what the angler tries to do, as a person would: where to point the rod,
// when to let go, how fast to wind. Where the line, the float and the fish then go is up to the
// physics in tackle.js. The ripples come from that too: whatever really touches the water.

import { Angler, wrap } from './angler.js';
import { between, random } from './chance.js';
import { KINDS } from './kinds.js';
import { NOSE_AT, Visitors } from './lure.js';
import { FLOAT, HANG, LENGTH, LURE, TIP, Tackle } from './tackle.js';

const { abs, atan2, cos, exp, hypot, max, min, sin } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const WAKE = 0.045; // how far something is pulled between one touch on the water and the next
const CLOSEST = 4.2; // nearer than this cannot be cast to

export class Cast {
  /** view: what is on screen. water: something with touch(), for the ripples. */
  constructor(flock, water, view) {
    Object.assign(this, { flock, water, view });
    this.angler = new Angler(view);
    this.tackle = new Tackle();
    this.visitors = new Visitors(flock);
    this.float = { x: 0, y: 0, z: 0 };
    this.mark = { x: 0, y: 0, z: 0 }; // where the float is meant to land
    this.next = { waiting: false, x: 0, z: 0, byHand: false };
    this.phase = 'rest';
    this.t = 0;
    this.byHand = false;
    this.patience = 2;
    this.fish = -1;
    this.wind = 0; // how fast the reel is being turned
    this.spare = HANG; // and how much line to stop at
    this.least = HANG;
    this.needed = Infinity; // how far the float is from the speed it should leave at
    this.again = false; // whether this is a second try at a throw
    this.twitch = 2; // until the next one
    this.bobbed = 0;
    this.owed = 0; // how far the fish has been pulled since it last touched the water
    this.run = { strength: 0, way: 0, side: 1, time: 0 }; // what the fish is trying to do
  }

  get clock() { return this.angler.now[0]; }

  go(phase) {
    this.phase = phase;
    this.t = 0;
  }

  /** Aim at a place. If it is too close to the boat, land just beyond the rod. */
  aim(x, z) {
    const { seat } = this.angler;
    const dx = x - seat.x;
    const dz = z - seat.z;
    const d = hypot(dx, dz) || 1;
    const far = max(d, CLOSEST);
    this.mark.x = seat.x + (dx / d) * far;
    this.mark.z = seat.z + (dz / d) * far;
    return atan2(dz, dx);
  }

  cast(x, z, byHand = false) {
    const { next, phase, angler } = this;
    if (phase !== 'rest' && phase !== 'wait') {
      Object.assign(next, { waiting: true, x, z, byHand });
      return;
    }
    next.waiting = false;
    this.byHand = byHand;
    this.visitors.clear();
    const to = this.aim(x, z);
    angler.face += wrap(to - angler.face);
    angler.look = to;
    angler.wantAim = 0;
    angler.change('lift', 0.45);
    this.go('lift');
  }

  anywhere() {
    const { flock, view, angler: { seat } } = this;
    for (let i = 0; i < 60; i++) {
      const j = Math.floor(random() * flock.live.at(-1)) + flock.first.at(-1);
      const x = i < 40 ? flock.x[j] + flock.vx[j] * 1.2 : between(-1, 1) * view.halfW;
      const z = i < 40 ? flock.z[j] + flock.vz[j] * 1.2 : between(-1, 1) * view.halfH;
      const d = hypot(x - seat.x, z - seat.z);
      if (view.open(x, z, 1.4) && d > 4 && d < 11) return { x, z };
    }
    return { x: seat.x - 3, z: seat.z + 3.4 };
  }

  /** The line is already out, at this place, and nothing is moving. */
  settle(x, z) {
    const { angler, tackle, flock } = this;
    angler.drift();
    const a = this.aim(x, z);
    this.visitors.clear();
    flock.caught = this.fish = -1;
    this.next.waiting = false;
    angler.settle(a, 'wait');
    tackle.weigh(0);
    tackle.pull.x = tackle.pull.y = tackle.pull.z = 0;
    angler.grasp(tackle, true);
    tackle.lay(this.mark.x, this.mark.z);
    for (let i = 0; i < 20; i++) tackle.step(1 / 30);
    tackle.was.set(tackle.p);
    this.go('wait');
    this.wind = 0;
    this.patience = 3;
    this.visitors.begin(6);
    this.tell();
  }

  /** The boat's home has moved, so take the line with it. */
  shift(dx, dz) {
    const { tackle, mark, angler } = this;
    mark.x += dx;
    mark.z += dz;
    for (const row of [tackle.p, tackle.was])
      for (let i = 0; i < row.length; i += 3) {
        row[i] += dx;
        row[i + 2] += dz;
      }
    for (let i = 0; i < 6; i += 3) {
      tackle.grip[i] += dx;
      tackle.grip[i + 2] += dz;
    }
    if (this.fish >= 0) {
      this.flock.x[this.fish] += dx;
      this.flock.z[this.fish] += dz;
    }
    angler.was[1] += dx;
    angler.was[2] += dz;
    angler.drift();
    this.tell();
  }

  step(dt) {
    const { angler, tackle } = this;
    this.t += dt;
    this.wind = 0;
    this.spare = HANG;
    this.play(dt);
    angler.settled = this.phase === 'wait' || this.phase === 'rest';
    angler.step(dt, tackle.load, this.wind);
    angler.grasp(tackle);
    tackle.step(dt, this.wind, this.spare);
    if (this.phase === 'swing') this.letFly();
    this.touch(dt);
    this.tell();
  }

  tell() {
    const { float, tackle: { p }, flock, angler, visitors: { lure } } = this;
    float.x = p[FLOAT * 3];
    float.y = p[FLOAT * 3 + 1];
    float.z = p[FLOAT * 3 + 2];
    Object.assign(flock.boat, angler.boat);
    lure.on = this.phase === 'wait' && !this.view.still;
    lure.x = p[LURE * 3];
    lure.z = p[LURE * 3 + 2];
  }

  /**
   * In the throw, the moment to let go is when the float is already moving most nearly as it
   * should. A higher or a flatter arc gets there too, so try a few and take the easiest.
   */
  letFly() {
    const { tackle, mark, angler, float } = this;
    const time = 0.42 + min(0.9, 0.045 * hypot(mark.x - float.x, mark.z - float.z));
    const before = this.needed;
    let best = time;
    this.needed = Infinity;
    for (let k = 0.75; k < 1.5; k += 0.1) {
      const needed = tackle.aim(mark.x, mark.z, time * k);
      if (needed > this.needed) continue;
      this.needed = needed;
      best = time * k;
    }
    if (angler.t < 1 && (this.needed < before || this.needed > 4.5)) return;
    if (this.needed > 5.5 && !this.again) {
      // That was no good. Swing it back and throw again, as anyone would.
      this.again = true;
      angler.change('back', 0.4);
      this.go('back');
      return;
    }
    this.again = false;
    tackle.aim(mark.x, mark.z, best);
    tackle.release();
    this.go('fly');
  }

  play(dt) {
    const { angler, tackle, visitors, next, float, mark } = this;
    const out = tackle.out;
    switch (this.phase) {
      case 'rest': // the float hangs from the rod
        if (out > HANG + 0.02) this.wind = min(5, 1 + (out - HANG) * 4);
        if (next.waiting && this.t > 0.5) this.cast(next.x, next.z, next.byHand);
        else if (this.t > this.patience) {
          const to = this.anywhere();
          this.cast(to.x, to.z);
        }
        break;

      case 'lift': // wind in, and turn to face it
        this.wind = min(9, 1 + this.t * 16, 1.5 + (out - HANG) * 5);
        if (out < HANG + 0.06 && abs(wrap(angler.face - angler.now[6])) < 0.35 && this.t > 0.3) {
          angler.change('back', 0.5);
          tackle.cut(hypot(mark.x - float.x, mark.z - float.z) + 4);
          this.go('back');
        }
        break;

      case 'back':
        angler.heave = -0.05;
        if (this.t < 0.52) break;
        angler.change('through', clamp(0.72 - hypot(mark.x - float.x, mark.z - float.z) * 0.018, 0.36, 0.62), 1);
        angler.heave = 0.1;
        this.needed = Infinity;
        this.go('swing');
        break;

      case 'swing':
        break; // see letFly()

      case 'fly':
        if (this.t > 0.35) angler.change('wait', 0.7);
        angler.heave *= exp(-3 * dt);
        if (tackle.flying) break;
        // It is down. Feel for it, and wait.
        this.flock.scare(float.x, float.z, 1.9);
        this.patience = this.byHand ? between(3.8, 5.4) : between(4.5, 7);
        visitors.begin(this.patience);
        visitors.stir = 0.8;
        this.twitch = between(1.4, 2.4);
        this.least = hypot(float.x - tackle.p[TIP * 3], float.z - tackle.p[TIP * 3 + 2]) * 0.6; // do not bring it all the way in
        this.go('wait');
        break;

      case 'wait':
        this.wait(dt, out);
        break;

      case 'fight':
        this.fight(dt, out);
        break;

      case 'land':
        angler.wantAim = 0;
        this.swim(dt, 0.12);
        if (this.t > 0.6) this.letGo();
        break;
    }
    if (this.phase === 'wait' || this.phase === 'fight' || this.phase === 'land') {
      const a = angler.bearing(float.x, float.z);
      angler.face += wrap(a - angler.face);
      angler.look = a;
    } else if (this.phase !== 'rest') angler.look = angler.bearing(mark.x, mark.z);
  }

  wait(dt, out) {
    const { angler, tackle, visitors, next, float } = this;
    const { p } = tackle;
    angler.change('wait', 0.7);
    // Take up most of the slack, and leave a little lying on the water.
    const far = hypot(p[TIP * 3] - float.x, p[TIP * 3 + 1] - float.y, p[TIP * 3 + 2] - float.z);
    this.spare = max(this.least, far * 1.035);
    if (this.t > 0.5 && out > this.spare) this.wind = min(3, (out - this.spare) * 2);
    if ((this.twitch -= dt) < 0 && this.t > 1) {
      this.twitch = between(1.6, 3.2);
      angler.jerk = between(0.22, 0.34);
      visitors.stir = min(1, visitors.stir + 0.55);
    }
    if (angler.jerk > 0.05) {
      this.spare = max(this.least, far * 0.985);
      this.wind = 2.2;
    }
    const taker = visitors.step(dt);
    // A nip, felt in the fingers and seen in the float.
    if (visitors.nips) tackle.v[LURE * 3 + 1] -= 2.6;
    if (taker >= 0) this.strike(taker);
    else if (next.waiting) this.cast(next.x, next.z, next.byHand);
    else if (this.t > this.patience + 6) {
      const to = this.anywhere();
      this.cast(to.x, to.z);
    }
  }

  strike(i) {
    const { angler, tackle, visitors, flock, run } = this;
    const kind = KINDS[flock.kind[i]];
    visitors.clear();
    this.fish = flock.caught = i;
    tackle.weigh(kind.weight);
    tackle.hold = kind.bite * 0.72;
    run.strength = 1;
    run.side = random() < 0.5 ? -1 : 1;
    run.time = between(0.5, 0.8);
    run.way = angler.bearing(flock.x[i], flock.z[i]) + run.side * 0.6;
    this.owed = 0;
    angler.change('fight', 0.28);
    angler.jerk = 0.3;
    flock.alarm(i);
    this.go('fight');
  }

  fight(dt, out) {
    const { angler, tackle, run, flock, fish } = this;
    const kind = KINDS[flock.kind[fish]];
    const tip = tackle.p[TIP * 3 + 1];
    // It runs, shakes its head from side to side, and tires.
    if ((run.time -= dt) < 0) {
      run.time = between(0.3, 0.65);
      run.side = -run.side;
      run.way = angler.bearing(this.float.x, this.float.z) + run.side * between(0.5, 1.15);
      if (run.strength > 0.45) flock.alarm(fish);
    }
    run.strength = max(0, 1 - max(0, this.t - 0.8) / (1.2 + kind.bite * 0.12));
    this.swim(dt, run.strength);
    angler.wantAim = -run.side * 0.55 * run.strength; // lean the rod away from where it is going
    tackle.hold = kind.bite * 0.72 + (1 - run.strength) * 12; // the clutch, tightened as it tires
    // Let it run. When it slackens, wind; the further out it is, the faster.
    const near = LENGTH * 0.45 + tip * 0.75;
    this.spare = near;
    this.wind = run.strength > 0.8 ? 0 : clamp(out * 1.05, 2, 8) * (1 - run.strength * 0.7) + max(0, this.t - 4) * 2;
    if (out < near + 1.6) angler.change('wait', 0.8);
    if (this.t > 2.4 && out < near + 0.12) this.go('land');
  }

  /** The fish on the hook: it pushes the way it points, and the line pulls it by the mouth. */
  swim(dt, strength) {
    const { tackle, flock, run, fish: i, angler } = this;
    const { p, v, pull } = tackle;
    const kind = KINDS[flock.kind[i]];
    const home = angler.bearing(p[0], p[2]) + Math.PI;
    // A tired fish is turned by the line until it comes in head first.
    const tired = 1 - strength;
    const wantX = cos(run.way) * strength + cos(home) * tired;
    const wantZ = sin(run.way) * strength + sin(home) * tired;
    const able = kind.nimble * (0.6 + strength) + 1.5;
    const turn = clamp(wrap(atan2(wantZ, wantX) - flock.heading[i]) * 7, -able, able);
    flock.turn[i] += (turn - flock.turn[i]) * min(1, dt * 12);
    flock.heading[i] += flock.turn[i] * dt;
    const force = kind.bite * (this.phase === 'land' ? 0.05 : 0.3 + strength * 0.8) * (0.8 + 0.2 * sin(this.t * 21));
    pull.x = cos(flock.heading[i]) * force;
    pull.z = sin(flock.heading[i]) * force;
    pull.y = clamp((-0.14 - strength * 0.35 - p[1]) * 14 - v[1] * 2, -1.6, 1.6) * (0.3 + kind.weight * 3);
    const speed = hypot(v[0], v[2]);
    flock.phase[i] += dt * (9 + strength * 16 + min(8, speed * 2));
    flock.stroke[i] += (0.5 + strength * 0.8 - flock.stroke[i]) * min(1, dt * 8);
    flock.glow[i] += ((this.phase === 'land' ? 1 : 0.85) - flock.glow[i]) * (1 - exp(-3 * dt));
  }

  letGo() {
    const { flock, tackle, fish: i, angler } = this;
    const away = angler.bearing(flock.x[i], flock.z[i]) + (random() < 0.5 ? 0.6 : -0.6);
    flock.startle(i, 0.75, away);
    flock.vx[i] = cos(flock.heading[i]) * 1.2;
    flock.vz[i] = sin(flock.heading[i]) * 1.2;
    this.water.touch(flock.x[i], flock.z[i], this.clock, 0.35);
    flock.caught = this.fish = -1;
    tackle.weigh(0);
    tackle.hold = Infinity;
    tackle.pull.x = tackle.pull.y = tackle.pull.z = 0;
    angler.change('rest', 0.8);
    this.patience = between(2.2, 4.2);
    this.go('rest');
  }

  // --- What touches the water ---

  touch(dt) {
    const { tackle, water, clock, fish, flock } = this;
    const { p, was, v, landed, landings } = tackle;
    const k = FLOAT * 3;
    if (tackle.splash) water.touch(p[k], p[k + 2], clock, min(1, tackle.splash / 6));
    // The line coming down. Very faint.
    for (let n = 0, made = 0; n < landings && made < 3; n += 2, made++) water.touch(p[landed[n] * 3], p[landed[n] * 3 + 2], clock, 0.035, 0.9);
    const wet = abs(p[k + 1]) < 0.16;
    // Bobbing makes rings of its own.
    this.bobbed += dt;
    const bob = abs(v[k + 1]);
    if (wet && this.phase !== 'fly' && this.t > 0.25 && bob > 0.35 && this.bobbed > 0.14) {
      this.bobbed = 0;
      water.touch(p[k], p[k + 2], clock, min(0.22, bob * 0.12), 1.6);
    }
    // And anything pulled through the surface leaves many small touches behind it, each when it
    // was there. Together they make its wake: a V, because it outruns its own ripples.
    if (wet) this.wake(was[k], was[k + 2], p[k], p[k + 2], dt);
    if (fish < 0) return;
    const reach = (flock.size[fish] + flock.glow[fish] * KINDS[flock.kind[fish]].lift) * NOSE_AT;
    flock.vx[fish] = v[0];
    flock.vz[fish] = v[2];
    flock.x[fish] = p[0] - cos(flock.heading[fish]) * reach;
    flock.z[fish] = p[2] - sin(flock.heading[fish]) * reach;
    // Close to the surface, its tail breaks through.
    if (p[1] > -0.24 && this.bobbed > 0.2 && (this.phase === 'land' || this.run.strength > 0.15)) {
      this.bobbed = 0;
      const back = reach * 1.1;
      water.touch(flock.x[fish] - cos(flock.heading[fish]) * back, flock.z[fish] - sin(flock.heading[fish]) * back, clock, min(0.5, 0.1 + KINDS[flock.kind[fish]].bite * 0.035), 1.8);
    }
  }

  wake(x, z, toX, toZ, dt) {
    const far = hypot(toX - x, toZ - z);
    if (far < 0.004) return;
    const strength = min(1, far / dt / 4) ** 2 * 0.058;
    let at = WAKE - this.owed;
    for (; at <= far; at += WAKE) {
      const k = at / far;
      this.water.touch(x + (toX - x) * k, z + (toZ - z) * k, this.clock - dt * (1 - k), strength, 0.9);
    }
    this.owed = far - at + WAKE;
  }
}
