// What the fish make of the lure. A few at a time leave their school to look at it: they come
// over, circle, nose up to it, then nip, refuse or take it. How many come, how near they dare
// to go and how soon they bite are different for each kind (see kinds.js).
//
// A lure that moves is food; one that does not is probably not. So every twitch, splash and
// steady pull raises `stir`, which fades, and fish notice it from further away while it is high.

import { between, random } from './chance.js';
import { STRIKING } from './flock.js';
import { KINDS, PIKE } from './kinds.js';

const { PI, atan2, cos, exp, max, min, sin, sqrt } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const wrap = (a) => a - PI * 2 * Math.round(a / (PI * 2));
const SEATS = 8; // how many can be looking at once
const [COME, CIRCLE, NOSE, SHY, STALK, STRIKE] = [0, 1, 2, 3, 4, 5];
export const NOSE_AT = 0.42; // from the middle of a fish to its mouth, as a part of its length

export class Visitors {
  constructor(flock) {
    this.flock = flock;
    this.lure = { on: false, x: 0, z: 0 };
    this.stir = 0;
    this.who = new Int16Array(SEATS).fill(-1);
    this.mood = new Uint8Array(SEATS);
    this.time = new Float32Array(SEATS); // left in this mood
    this.side = new Float32Array(SEATS); // which way round it circles
    this.trust = new Float32Array(SEATS); // how near it is to biting, from 0 to 1
    this.look = 0;
    this.waited = 0;
    this.by = 6; // when somebody has to have bitten
    this.nosing = 0; // how many are right up to it
    this.nips = 0; // how many have touched it in this step
  }

  /** The lure has landed. by: how long until something should bite. */
  begin(by) {
    this.clear();
    this.waited = 0;
    this.by = by;
    this.look = 0.9; // let them get over the splash first
  }

  clear() {
    for (let n = 0; n < SEATS; n++) this.leave(n);
  }

  leave(n) {
    const i = this.who[n];
    if (i >= 0) this.flock.guest[i] = 0;
    this.who[n] = -1;
  }

  /** One step. Returns the fish that has just taken the lure, or -1. */
  step(dt) {
    this.nips = 0;
    this.stir *= exp(-0.55 * dt);
    if (!this.lure.on) return -1;
    this.waited += dt;
    if ((this.look -= dt) < 0) {
      this.look = 0.35;
      this.invite();
    }
    let taken = -1;
    this.nosing = 0;
    for (let n = 0; n < SEATS; n++) if (this.who[n] >= 0 && this.mood[n] === NOSE) this.nosing++;
    for (let n = 0; n < SEATS; n++) if (this.who[n] >= 0 && this.visit(n, dt)) taken = this.who[n];
    return taken;
  }

  invite() {
    const { flock, lure, who } = this;
    const late = clamp((this.waited - this.by * 0.4) / (this.by * 0.4), 0, 1);
    const alone = late === 1 && who.every((i) => i < 0); // then whoever is nearest will do
    const start = (random() * KINDS.length) | 0;
    for (let step = 0; step < KINDS.length; step++) {
      const k = (start + step) % KINDS.length;
      const kind = KINDS[k];
      if (!kind.party) continue;
      let here = 0;
      for (let n = 0; n < SEATS; n++) if (who[n] >= 0 && flock.kind[who[n]] === k) here++;
      if (here >= kind.party) continue;
      // The more the lure moves, the further away it is noticed, and the likelier they are to come.
      const sees = alone ? 30 : kind.notice * (0.45 + this.stir * 0.6 + late * 0.8);
      if (!alone && random() > 0.25 + this.stir * 0.5 + late) continue;
      let best = -1;
      let least = sees * sees;
      for (let i = flock.first[k], last = i + flock.live[k]; i < last; i++) {
        if (flock.guest[i] || flock.since[i] < 1.5 || flock.fear[i] > 0.25) continue;
        const dx = lure.x - flock.x[i];
        const dz = lure.z - flock.z[i];
        let d2 = dx * dx + dz * dz;
        if (dx * cos(flock.heading[i]) + dz * sin(flock.heading[i]) < -0.5 * sqrt(d2)) d2 *= 3;
        d2 *= 1 + flock.tone[i] * 0.8;
        if (d2 < least) {
          least = d2;
          best = i;
        }
      }
      if (best < 0) continue;
      const n = who.indexOf(-1);
      if (n < 0) return;
      who[n] = best;
      flock.guest[best] = 1;
      this.mood[n] = COME;
      this.time[n] = 7;
      this.side[n] = random() < 0.5 ? -1 : 1;
      this.trust[n] = between(0, 0.35);
      // Bold kinds and silvers come as a party, so look for another at once.
      this.look = kind.party > 3 ? 0.06 : 0.3;
      return;
    }
  }

  /** What one visitor does next. True if it has the lure in its mouth. */
  visit(n, dt) {
    const { flock, lure, mood, time, trust } = this;
    const i = this.who[n];
    const k = flock.kind[i];
    const kind = KINDS[k];
    if (flock.fear[i] > 0.3) {
      // Startled: it goes, and may be back.
      this.leave(n);
      return false;
    }
    const reach = flock.size[i] * NOSE_AT;
    const hx = cos(flock.heading[i]);
    const hz = sin(flock.heading[i]);
    const dx = lure.x - flock.x[i];
    const dz = lure.z - flock.z[i];
    const d = sqrt(dx * dx + dz * dz) || 1e-3;
    const mouth = sqrt((dx - hx * reach) ** 2 + (dz - hz * reach) ** 2);
    const near = kind.close + reach;
    const hurry = clamp((this.waited - this.by * 0.62) / (this.by * 0.38), 0, 1.5);
    time[n] -= dt;
    trust[n] += dt * (kind.bold * (0.35 + this.stir * 0.8) + hurry * 0.9);
    let toward = 0; // how fast to go to it, and round it
    let round = 0;
    flock.glow[i] = min(0.4, flock.glow[i] + dt * 1.9);

    // Kept waiting long enough, one of them makes a dash for it.
    if (hurry > 1.1 && trust[n] > 1 && d < near * 1.6 && (mood[n] === CIRCLE || mood[n] === NOSE) && !this.mood.some((m, o) => m === STRIKE && this.who[o] >= 0)) {
      mood[n] = STRIKE;
      time[n] = 0.8;
      flock.guest[i] = STRIKING;
    }

    switch (mood[n]) {
      case COME: {
        toward = clamp((d - near) * 1.1, 0.3, kind.pace * (1.35 + hurry * 1.5) + 0.35 + hurry * 1.5);
        round = this.side[n] * 0.25;
        if (d < near * 1.25) {
          mood[n] = k === PIKE ? STALK : CIRCLE;
          time[n] = k === PIKE ? between(0.9, 1.8) : between(0.8, 2.2);
        } else if (time[n] < 0) this.leave(n);
        break;
      }
      case CIRCLE:
        toward = (d - near) * 1.6;
        round = this.side[n] * (0.45 + kind.pace * 0.3);
        // One or two at a time go right up to it. The others wait their turn.
        if ((time[n] < 0 || trust[n] > 1) && this.nosing < 2) {
          this.nosing++;
          mood[n] = NOSE;
          time[n] = 2.5;
        }
        break;
      case NOSE:
        toward = clamp((d - reach) * 2.2, 0.16, 0.75 + hurry);
        if (mouth < 0.12 + reach * 0.12 + hurry * 0.15) {
          if (trust[n] > 1) return true;
          if (random() < 0.3 + kind.bold) this.nips++; // a nip, to see what it is
          mood[n] = SHY;
          time[n] = between(0.5, 1);
          this.side[n] = -this.side[n];
          trust[n] += 0.2;
        } else if (time[n] < 0) {
          mood[n] = CIRCLE;
          time[n] = between(0.6, 1.4);
        }
        break;
      case SHY:
        toward = -0.9;
        round = this.side[n] * 0.8;
        if (time[n] < 0) {
          mood[n] = CIRCLE;
          time[n] = between(0.5, 1.5);
          if (trust[n] < 0.55 && random() < 0.35) this.leave(n);
        }
        break;
      case STALK: {
        toward = clamp((d - near) * 0.5, -0.1, 0.3);
        const off = Math.abs(wrap(atan2(dz, dx) - flock.heading[i]));
        if ((time[n] < 0 && off < 0.25 && trust[n] > 0.6) || hurry > 1.2) {
          mood[n] = STRIKE;
          time[n] = 1;
          flock.guest[i] = STRIKING;
        }
        break;
      }
      case STRIKE:
        toward = k === PIKE ? 8 : 4.5;
        if (mouth < 0.32) return true;
        if (time[n] < 0) this.leave(n); // a miss
        break;
    }
    flock.goX[i] = (dx / d) * toward - (dz / d) * round;
    flock.goZ[i] = (dz / d) * toward + (dx / d) * round;
    return false;
  }
}
