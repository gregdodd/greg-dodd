// How the fish move. Each one follows three rules about its near neighbours (Craig
// Reynolds' "boids"): keep a little apart, match their heading, and stay with them.
// It also follows a leader, and keeps clear of boats, hunters and words.
//
// It sees them, except right behind it, and it feels those very close by from any side, with
// its lateral line. What it can do about it is limited by its body: it only goes the way it
// points, turns only so fast, and swims in short bursts with a glide after each.
//
// Each fish looks only at its own square of a grid and the eight around it (see README).
// There is no drawing here, so the tools can run it on its own.

import { between, random } from './chance.js';
import { EMBER, KINDS, PIKE, SILVER } from './kinds.js';

const TURN = Math.PI * 2;
const SIGHT = 1.15; // how far a fish can see
const TIGHT = 0.3; // closer than this, small fish are simply moved apart
const GAP = 0.5; // between points on a leader's trail
const FEEL = 0.55; // how far the lateral line can feel a neighbour
export const STRIKING = 2; // a guest that has made up its mind
const TRAIL = 64; // points kept for each trail; a power of two, so that it can wrap with &

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// Math.hypot is slower, and leaves a little memory behind each time it is called.
const length = (x, z) => Math.sqrt(x * x + z * z);
const wrap = (a) => a - TURN * Math.round(a / TURN);

export class Flock {
  /** square: the size of a grid square. Infinity puts every fish in one, to compare the cost. */
  constructor(square = SIGHT) {
    this.square = square;
    const total = KINDS.reduce((n, kind) => n + kind.most, 0);
    this.total = total;
    this.first = KINDS.map((_, k) => KINDS.slice(0, k).reduce((n, kind) => n + kind.most, 0));
    this.live = KINDS.map((kind) => kind.most); // how many of each are in the water
    this.wanted = [...this.live]; // and how many there should be

    // One flat array for each property, not one object for each fish: the numbers sit side
    // by side in memory, and nothing is created while the fish swim.
    const floats = (names) => names.split(' ').forEach((name) => { this[name] = new Float32Array(total); });
    floats('x z vx vz ax az nudgeX nudgeZ heading phase turn glow fear');
    floats('since escape stroke breath goX goZ wishX wishZ');
    floats('wasX wasZ wasHeading wasPhase'); // one step ago, to draw in between
    floats('size pace depth tone lag drift');
    this.since.fill(9); // since each was last startled
    this.breath.fill(1); // what it has left for swimming fast
    this.beating = new Uint8Array(total); // or gliding
    this.guest = new Uint8Array(total); // come to look at the lure: lure.js steers it
    this.kind = new Uint8Array(total);
    this.group = new Uint8Array(total);
    this.cell = new Uint16Array(total);
    this.order = new Uint16Array(total);

    this.clock = 0;
    this.turns = 0; // odd or even, for taking turns in think()
    this.caught = -1; // the one fish that is not steering itself
    this.boat = { x: 0, z: 0, angle: 0 };
    this.giant = { active: false, x: 0, z: 0, heading: 0, half: 4.5, reach: 3.1 };
    this.words = new Float32Array(8); // rectangles with writing in them: x0, z0, x1, z1
    this.pike = { mood: 'lurk', wait: between(5, 9), heading: 0 };
    this.worryX = this.worryZ = this.meetX = this.meetZ = 0;

    this.groups = [];
    KINDS.forEach((kind, k) => {
      const start = this.groups.length;
      for (const share of kind.shares) {
        const long = kind.trail > 1 ? Math.round(kind.trail * Math.sqrt(share) * 1.5) : 0;
        this.groups.push({ kind: k, long, head: 0, x: 0, z: 0, heading: 0, veer: 0, whim: 0, flee: 0, mate: null, side: 1, until: between(4, 12), trailX: new Float32Array(TRAIL), trailZ: new Float32Array(TRAIL) });
      }
      for (let n = 0; n < kind.most; n++) {
        const i = this.first[k] + n;
        let roll = kind.most < 4 ? (n + 0.5) / kind.most : (n * 0.61803) % 1;
        let g = 0;
        while (g < kind.shares.length - 1 && roll > kind.shares[g]) roll -= kind.shares[g++];
        this.kind[i] = k;
        this.group[i] = start + g;
        this.size[i] = between(...kind.size) * (k === SILVER && random() < 0.04 ? 1.4 : 1);
        this.pace[i] = kind.pace * between(0.9, 1.12);
        this.depth[i] = between(...kind.depth) ** (k === SILVER ? 1.3 : 1);
        this.tone[i] = random();
        this.lag[i] = random(); // how far back along the trail it keeps
        this.phase[i] = this.drift[i] = between(0, 9);
      }
    });
  }

  get main() { return this.groups.find((g) => g.kind === SILVER); }

  /** The size of the water, as half its width and height. share: fewer fish, for a slow machine. */
  resize(halfW, halfH, share = 1) {
    KINDS.forEach((kind, k) => {
      const fits = kind.crowd ? clamp(halfW * halfH * 4 * kind.crowd, kind.few, kind.most) : kind.few;
      this.wanted[k] = Math.round(k >= EMBER ? fits * share : fits);
    });
    this.halfW = halfW;
    this.halfH = halfH;
    this.cols = Math.max(1, Math.ceil((halfW * 2 + 8) / this.square));
    this.rows = Math.max(1, Math.ceil((halfH * 2 + 8) / this.square));
    this.starts = new Uint16Array(this.cols * this.rows + 2);
  }

  /** Put every group somewhere, strung out along a path its leader has really swum. */
  scatter() {
    for (let k = 0; k < KINDS.length; k++) this.live[k] = this.wanted[k];
    for (const g of this.groups) {
      for (let tries = 0; tries < 60; tries++) {
        g.x = between(-0.8, 0.8) * this.halfW;
        g.z = between(-0.8, 0.8) * this.halfH;
        const crowded = this.groups.some((o) => o !== g && o.kind >= EMBER && length(o.x - g.x, o.z - g.z) < 6);
        if (!crowded && length(g.x - this.boat.x, g.z - this.boat.z) > 5) break;
      }
      g.heading = Math.atan2(-g.z, -g.x) + between(-1, 1);
      for (let n = 0; n < (g.long + 2) * 10; n++) this.lead(g, 1 / 20);
    }
    for (let i = 0; i < this.total; i++) this.join(i);
  }

  join(i) {
    const g = this.groups[this.group[i]];
    const back = (this.lag[i] * g.long) | 0;
    const a = (g.head - back) & (TRAIL - 1);
    const b = (a - 1) & (TRAIL - 1);
    const heading = g.long ? Math.atan2(g.trailZ[a] - g.trailZ[b], g.trailX[a] - g.trailX[b]) : g.heading;
    const side = g.long ? between(-1.8, 1.8) : 0;
    this.x[i] = this.wasX[i] = (g.long ? g.trailX[a] : g.x) - Math.sin(heading) * side;
    this.z[i] = this.wasZ[i] = (g.long ? g.trailZ[a] : g.z) + Math.cos(heading) * side;
    this.heading[i] = this.wasHeading[i] = heading;
    this.vx[i] = Math.cos(heading) * this.pace[i];
    this.vz[i] = Math.sin(heading) * this.pace[i];
  }

  /** Come to the number wanted a few at a time, the new ones from just outside the picture. */
  recruit(k) {
    const { live, wanted } = this;
    if (live[k] > wanted[k] && this.caught < this.first[k] + wanted[k]) live[k] = Math.max(wanted[k], live[k] - 12);
    for (let n = 0; n < 12 && live[k] < wanted[k]; n++) {
      const i = this.first[k] + live[k]++;
      const g = this.groups[this.group[i]];
      const side = g.x < 0 ? -1 : 1;
      this.x[i] = this.wasX[i] = side * (this.halfW + between(0.5, 3));
      this.z[i] = this.wasZ[i] = g.z + between(-2, 2);
      this.heading[i] = this.wasHeading[i] = side > 0 ? Math.PI : 0;
      this.vx[i] = -side * this.pace[i];
      this.vz[i] = this.fear[i] = this.glow[i] = 0;
    }
  }

  remember() {
    this.wasX.set(this.x);
    this.wasZ.set(this.z);
    this.wasHeading.set(this.heading);
    this.wasPhase.set(this.phase);
  }

  step(dt) {
    this.clock += dt;
    this.turns ^= 1;
    for (let k = 0; k < KINDS.length; k++) this.recruit(k);
    for (let g = 0; g < this.groups.length; g++) this.lead(this.groups[g], dt);
    this.sort();
    for (let k = 0; k < KINDS.length; k++) this.think(k, dt);
    this.keepClear();
    this.hunt(dt);
    for (let k = 0; k < KINDS.length; k++) this.move(k, dt);
  }

  // --- Leaders ---

  lead(g, dt) {
    const kind = KINDS[g.kind];
    if ((g.whim -= dt) < 0) {
      g.whim = between(1.5, 4.5);
      g.veer = between(-kind.veer, kind.veer);
    }
    const w = this.halfW - Math.min(kind.margin, this.halfW * 0.3);
    const h = this.halfH - Math.min(kind.margin, this.halfH * 0.3);
    let ax = Math.max(0, -w - g.x) - Math.max(0, g.x - w);
    let az = Math.max(0, -h - g.z) - Math.max(0, g.z - h);
    const bx = g.x - this.boat.x;
    const bz = g.z - this.boat.z;
    const bd = length(bx, bz) || 1;
    if (bd < 5) {
      ax += (bx / bd) * (5 - bd) * 0.6;
      az += (bz / bd) * (5 - bd) * 0.6;
    }
    for (let r = 0; r < this.words.length; r += 4) {
      const dx = g.x - (this.words[r] + this.words[r + 2]) / 2;
      const dz = g.z - (this.words[r + 1] + this.words[r + 3]) / 2;
      const d = length(dx, dz) || 1;
      const reach = (this.words[r + 2] - this.words[r]) / 2 + 2;
      if (d < reach) {
        ax += (dx / d) * (reach - d) * 0.6;
        az += (dz / d) * (reach - d) * 0.6;
      }
    }
    // Groups give each other room, so that each kind can be seen for itself. But schools of
    // silver like company: see meet().
    for (let n = 0; n < this.groups.length; n++) {
      const o = this.groups[n];
      if (o === g || o === g.mate || o.mate === g || (g.kind === SILVER && o.kind === SILVER && g.until < 0 && o.until < 0)) continue;
      const dx = g.x - o.x;
      const dz = g.z - o.z;
      const d = length(dx, dz);
      if (d > 0 && d < 5.5) {
        ax += (dx / d) * (5.5 - d) * 0.3;
        az += (dz / d) * (5.5 - d) * 0.3;
      }
    }
    // A school is long, and its leader may be far from most of it. So look at the fish themselves,
    // and lead this group round any crowd of another kind.
    if (g.long) {
      let cx = 0, cz = 0;
      for (let k = PIKE + 2; k < KINDS.length; k++) {
        if (k === g.kind) continue;
        for (let i = this.first[k], last = i + this.live[k]; i < last; i += 3) {
          const dx = g.x + Math.cos(g.heading) * 1.5 - this.x[i];
          const dz = g.z + Math.sin(g.heading) * 1.5 - this.z[i];
          const d2 = dx * dx + dz * dz;
          if (d2 > 16) continue;
          const d = Math.sqrt(d2) + 0.1;
          cx += (dx / d) * (1 - d / 4.1);
          cz += (dz / d) * (1 - d / 4.1);
        }
      }
      const crowd = length(cx, cz);
      if (crowd > 0.1) {
        ax += (cx / crowd) * Math.min(2.2, crowd * 0.25);
        az += (cz / crowd) * Math.min(2.2, crowd * 0.25);
      }
    }
    let pace = kind.pace * 0.94;
    if (g.kind === SILVER) pace *= this.meet(g, dt);
    ax += this.meetX;
    az += this.meetZ;
    if (g.flee > 0) {
      g.flee -= dt;
      const d = length(g.x - this.worryX, g.z - this.worryZ) || 1;
      ax += ((g.x - this.worryX) / d) * 1.5;
      az += ((g.z - this.worryZ) / d) * 1.5;
      pace *= 1.5;
    }
    let steer = g.veer;
    const push = length(ax, az);
    if (push > 0.02) steer = clamp(wrap(Math.atan2(az, ax) - g.heading) * 1.6, -1, 1) * (0.9 + Math.min(1.6, push));
    g.heading += steer * Math.min(1, 0.35 + kind.pace * 0.5) * dt;
    g.x += Math.cos(g.heading) * pace * dt;
    g.z += Math.sin(g.heading) * pace * dt;
    if (length(g.x - g.trailX[g.head], g.z - g.trailZ[g.head]) >= GAP) {
      g.head = (g.head + 1) & (TRAIL - 1);
      g.trailX[g.head] = g.x;
      g.trailZ[g.head] = g.z;
    }
  }

  /**
   * Two schools of silver that come near each other join, swim side by side for a while, and
   * part again. Sets meetX and meetZ, the way to steer, and returns how much to hurry.
   */
  meet(g, dt) {
    this.meetX = this.meetZ = 0;
    g.until -= dt;
    if (g.mate) {
      const o = g.mate;
      if (g.until < 0) {
        this.divide(g, o);
        return 1;
      }
      const x = o.x - Math.sin(o.heading) * 1.7 * g.side - g.x;
      const z = o.z + Math.cos(o.heading) * 1.7 * g.side - g.z;
      const ahead = x * Math.cos(o.heading) + z * Math.sin(o.heading);
      this.meetX = x * 0.6 + Math.cos(o.heading) * 1.2;
      this.meetZ = z * 0.6 + Math.sin(o.heading) * 1.2;
      return clamp(1 + ahead * 0.35, 0.6, 1.5);
    }
    if (g.until > 0) return 1;
    for (let n = 0; n < this.groups.length; n++) {
      const o = this.groups[n];
      if (o === g || o.kind !== SILVER || o.mate || o.until > 0 || o.led) continue;
      const dx = o.x - g.x;
      const dz = o.z - g.z;
      const d = length(dx, dz);
      if (d > 9) continue;
      this.meetX = (dx / d) * 0.7;
      this.meetZ = (dz / d) * 0.7;
      if (d < 3.4) {
        g.mate = o;
        o.led = g;
        g.side = Math.sin(o.heading) * dx - Math.cos(o.heading) * dz > 0 ? 1 : -1;
        g.until = between(9, 18);
        this.merges = (this.merges ?? 0) + 1;
      }
      break;
    }
    return 1;
  }

  divide(g, o) {
    const a = this.groups.indexOf(g);
    const b = this.groups.indexOf(o);
    const c = Math.cos(o.heading);
    const s = Math.sin(o.heading);
    const across = (i) => ((this.z[i] - o.z) * c - (this.x[i] - o.x) * s) * g.side;
    const members = [];
    let mine = 0;
    for (let i = this.first[SILVER], last = i + this.live[SILVER]; i < last; i++) {
      if (this.group[i] === a) mine++;
      if (this.group[i] === a || this.group[i] === b) members.push(i);
    }
    members.sort((i, j) => across(j) - across(i));
    members.forEach((i, n) => this.enlist(i, n < mine ? a : b));
    g.mate = o.led = null;
    g.until = between(10, 22);
    o.until = between(10, 22);
    g.heading += 0.8 * g.side;
    o.heading -= 0.5 * g.side;
  }

  /** Give a fish a group to follow, from the nearest place on that group's trail. */
  enlist(i, n) {
    this.group[i] = n;
    const g = this.groups[n];
    let least = Infinity;
    for (let back = 0; back < g.long; back++) {
      const at = (g.head - back) & (TRAIL - 1);
      const d = (g.trailX[at] - this.x[i]) ** 2 + (g.trailZ[at] - this.z[i]) ** 2;
      if (d < least) {
        least = d;
        this.lag[i] = (back + 0.5) / g.long;
      }
    }
  }

  // --- The grid ---

  column(x) { return clamp(((x + this.halfW + 4) / this.square) | 0, 0, this.cols - 1); }
  row(z) { return clamp(((z + this.halfH + 4) / this.square) | 0, 0, this.rows - 1); }

  /**
   * A counting sort. Afterwards the fish in square c are order[starts[c]] up to, but not
   * including, order[starts[c + 1]].
   */
  sort() {
    const { starts, cell, order, x, z } = this;
    starts.fill(0);
    let n = 0;
    for (let k = 0; k < KINDS.length; k++)
      for (let i = this.first[k], end = i + this.live[k]; i < end; i++) {
        starts[(cell[i] = this.column(x[i]) + this.row(z[i]) * this.cols)]++;
        n++;
      }
    for (let c = 0, sum = 0; c < starts.length; c++) starts[c] = sum += starts[c];
    for (let k = KINDS.length - 1; k >= 0; k--)
      for (let i = this.first[k] + this.live[k] - 1; i >= this.first[k]; i--) order[--starts[cell[i]]] = i;
    this.sorted = n;
  }

  // --- The rules ---

  think(k, dt) {
    const kind = KINDS[k];
    const { x, z, vx, vz, ax, az, fear, since, depth, nudgeX, nudgeZ, order, starts, cell, cols, rows, giant } = this;
    const { room, apart, match, together, stray } = kind;
    const see = SIGHT * SIGHT;
    const roomy = room * room;
    const ease = Math.min(0.3, dt * 9);
    const first = this.first[k];
    for (let i = first, last = i + this.live[k]; i < last; i++) {
      since[i] += dt;
      if (i === this.caught) continue;
      const guest = this.guest[i];
      // Nobody reacts at once. Half the fish look round in one step and half in the next, which
      // is quicker than any real fish, and halves the work.
      if (apart && !guest && (i & 1) === this.turns) {
        ax[i] = this.wishX[i];
        az[i] = this.wishZ[i];
        continue;
      }
      const px = x[i];
      const pz = z[i];
      const hx = Math.cos(this.heading[i]);
      const hz = Math.sin(this.heading[i]);
      const scared = fear[i];
      let wantX = 0;
      let wantZ = 0;

      if (apart) {
        let awayX = 0, awayZ = 0, tightX = 0, tightZ = 0, sumVX = 0, sumVZ = 0, sumX = 0, sumZ = 0, seen = 0, panic = 0, from2 = -1;
        const col = cell[i] % cols;
        const row = (cell[i] / cols) | 0;
        for (let r = Math.max(0, row - 1), r1 = Math.min(rows - 1, row + 1); r <= r1; r++) {
          // Squares in a row are next to each other in `order`, so three can be read in one go.
          const from = starts[Math.max(0, col - 1) + r * cols];
          const to = starts[Math.min(cols - 1, col + 1) + r * cols + 1];
          for (let m = from; m < to; m++) {
            const j = order[m];
            const dx = px - x[j];
            const dz = pz - z[j];
            const d2 = dx * dx + dz * dz;
            if (d2 > see || j === i) continue;
            const own = j >= first && j < last;
            if (d2 < roomy || !own) {
              const d = Math.sqrt(d2) + 1e-4;
              if (own) {
                // Fish at different depths can pass closer.
                const push = ((1 - d / room) / d) * (1.2 - Math.min(0.7, Math.abs(depth[i] - depth[j]) * 1.5));
                awayX += dx * push;
                awayZ += dz * push;
              } else if (j >= this.first[PIKE + 2]) {
                // Another kind of small fish gets a wider berth, so that schools slide past each other.
                const push = ((1 - d / SIGHT) / d) * 1.3;
                awayX += dx * push;
                awayZ += dz * push;
              }
              if (d < TIGHT) {
                tightX += (dx / d) * (TIGHT - d);
                tightZ += (dz / d) * (TIGHT - d);
              }
            }
            if (!own) continue; // only follow your own kind
            // It cannot see what is right behind it, though it can feel what is close.
            const front = -(dx * hx + dz * hz);
            if (front < 0 && front * front > 0.6 * d2 && d2 > FEEL * FEEL) continue;
            sumVX += vx[j];
            sumVZ += vz[j];
            sumX += x[j];
            sumZ += z[j];
            seen++;
            if (since[j] > 0.04 && since[j] < 0.2 && fear[j] > panic) {
              panic = fear[j];
              from2 = j;
            }
          }
        }
        nudgeX[i] = clamp(tightX * ease, -0.05, 0.05);
        nudgeZ[i] = clamp(tightZ * ease, -0.05, 0.05);
        wantX = awayX * apart;
        wantZ = awayZ * apart;
        if (seen && !guest) {
          const gather = together * (1 - scared);
          wantX += (sumVX / seen - vx[i]) * match + (sumX / seen - px) * gather;
          wantZ += (sumVZ / seen - vz[i]) * match + (sumZ / seen - pz) * gather;
        }
        // Alarm goes from fish to fish, each a moment after the last and a little less sure, so
        // it runs through the school as a wave. One that has just bolted is not startled again.
        if (panic > 0.22 && since[i] > 1.2) this.startle(i, panic * 0.86, this.escape[from2]);
      }

      if (guest) {
        ax[i] = wantX * 0.5 + (this.goX[i] - vx[i]) * 4;
        az[i] = wantZ * 0.5 + (this.goZ[i] - vz[i]) * 4;
        this.pace[i] = Math.max(0.15, length(this.goX[i], this.goZ[i]));
        continue;
      }
      const g = this.groups[this.group[i]];
      const at = (g.head - ((this.lag[i] * g.long) | 0)) & (TRAIL - 1);
      const lx = (g.long ? g.trailX[at] : g.x) - px;
      const lz = (g.long ? g.trailZ[at] : g.z) - pz;
      const ld = length(lx, lz) || 1;
      // One that has got ahead eases off and waits, rather than turning back into the rest.
      const ahead = clamp(-(lx * vx[i] + lz * vz[i]) / (ld * kind.pace), 0, 1) * clamp((7 - ld) / 3, 0, 1);
      let call = clamp((ld - (g.long ? 0.9 : 0.1)) * 0.75, 0, 3.6) * (1 - scared * 0.85) * (1 - ahead * 0.92);
      if (giant.active) call *= clamp((length(px - giant.x, pz - giant.z) - 4) / 5, 0.1, 1);
      const bend = Math.sin(this.drift[i] + this.clock * (0.5 + depth[i] * 0.5)) * stray * 0.6;
      ax[i] = this.wishX[i] = wantX + (lx / ld) * call - vz[i] * bend;
      az[i] = this.wishZ[i] = wantZ + (lz / ld) * call + vx[i] * bend;
      this.pace[i] += (kind.pace * (0.9 + 0.22 * this.tone[i]) * (1 - ahead * 0.4 + clamp((ld - 1.5) * 0.12, 0, 0.6) * (1 - ahead)) - this.pace[i]) * 0.5;
    }
  }

  // --- Things to keep clear of ---

  keepClear() {
    const { boat, giant } = this;
    this.part(boat.x, boat.z, -boat.angle, 1.3, 2.1, 18, 0, KINDS.length);
    if (giant.active) this.part(giant.x, giant.z, giant.heading, giant.half, giant.reach, 15, 0.5, KINDS.length);
    // Big fish are few, so each looks for the small ones near it, not the other way round.
    for (let k = 0; k < EMBER; k++) {
      const kind = KINDS[k];
      for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
        const strike = k === PIKE && this.pike.mood === 'strike';
        this.part(this.x[i], this.z[i], this.heading[i], this.size[i] * 0.4, strike ? 3 : kind.clear, strike ? 26 : kind.push, strike ? 1 : kind.alarm, k);
      }
    }
  }

  /**
   * Push fish out of a long, round-ended shape. `who` is the kind doing the pushing: its own
   * kind is left alone. Only the squares it could reach are searched.
   */
  part(cx, cz, angle, half, reach, force, alarm, who) {
    const { x, z, ax, az, fear, order, starts, cols } = this;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const far = half + reach;
    for (let row = this.row(cz - far), r1 = this.row(cz + far); row <= r1; row++) {
      const from = starts[this.column(cx - far) + row * cols];
      const to = starts[this.column(cx + far) + row * cols + 1];
      for (let m = from; m < to; m++) {
        const j = order[m];
        if (this.kind[j] === who) continue;
        const dx = x[j] - cx;
        const dz = z[j] - cz;
        const along = clamp(dx * c + dz * s, -half, half);
        const ox = dx - along * c;
        const oz = dz - along * s;
        const d = Math.sqrt(ox * ox + oz * oz) || 1;
        if (d >= reach) continue;
        const near = 1 - d / reach;
        ax[j] += (ox / d) * near * force;
        az[j] += (oz / d) * near * force;
        if (near * alarm > fear[j]) fear[j] = near * alarm;
      }
    }
  }

  startle(i, how, way) {
    this.fear[i] = Math.max(this.fear[i], how);
    this.since[i] = 0;
    this.escape[i] = way + between(-0.35, 0.35);
  }

  /** Something hits the water. Only those close to it are startled by it. The rest learn from them. */
  scare(cx, cz, reach) {
    for (let k = 0; k < KINDS.length; k++) {
      const near = reach * KINDS[k].shy;
      if (!near) continue;
      for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
        const dx = this.x[i] - cx;
        const dz = this.z[i] - cz;
        const d = length(dx, dz);
        if (d < near && i !== this.caught) this.startle(i, 0.45 + 0.55 * (1 - d / near), Math.atan2(dz, dx));
      }
    }
  }

  /** A hooked fish, thrashing. It alarms whoever is near, and its school moves off. */
  alarm(i) {
    this.worryX = this.x[i];
    this.worryZ = this.z[i];
    const g = this.groups[this.group[i]];
    if (g.long) g.flee = 3;
    for (let k = 0; k < KINDS.length; k++) {
      const near = 1.5 * Math.min(1, KINDS[k].shy * 2);
      for (let j = this.first[k], last = j + this.live[k]; near && j < last; j++) {
        const dx = this.x[j] - this.x[i];
        const dz = this.z[j] - this.z[i];
        const d = length(dx, dz);
        if (d < near && j !== i && this.since[j] > 1.2) this.startle(j, 0.6 - d * 0.2, Math.atan2(dz, dx));
      }
    }
  }

  // --- The pike ---

  /** It hangs about, lines up on the nearest silver, darts, and always misses. */
  hunt(dt) {
    const p = this.pike;
    const i = this.first[PIKE];
    if (i === this.caught || this.guest[i]) {
      p.mood = 'lurk';
      return;
    }
    if ((p.wait -= dt) > 0) {
      return;
    }
    if (p.mood === 'lurk') {
      const prey = this.nearest(SILVER, this.x[i], this.z[i]);
      const d = prey < 0 ? 99 : length(this.x[prey] - this.x[i], this.z[prey] - this.z[i]);
      p.wait = 1;
      if (d > 7) return;
      p.heading = Math.atan2(this.z[prey] + this.vz[prey] * 0.5 - this.z[i], this.x[prey] + this.vx[prey] * 0.5 - this.x[i]);
      p.mood = 'aim';
      p.wait = 0.45;
    } else if (p.mood === 'aim') {
      p.mood = 'strike';
      p.wait = 0.5;
    } else {
      // Wherever it ended up is where it lurks next.
      p.mood = 'lurk';
      p.wait = between(7, 15);
      const g = this.groups[this.group[i]];
      g.x = this.x[i] + Math.cos(p.heading) * 2;
      g.z = this.z[i] + Math.sin(p.heading) * 2;
      g.heading = p.heading;
    }
  }

  nearest(k, cx, cz) {
    let best = -1;
    let least = Infinity;
    for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
      const d = (this.x[i] - cx) ** 2 + (this.z[i] - cz) ** 2;
      if (d < least && Math.abs(this.x[i]) < this.halfW && Math.abs(this.z[i]) < this.halfH) {
        least = d;
        best = i;
      }
    }
    return best;
  }

  // --- Moving ---

  move(k, dt) {
    const kind = KINDS[k];
    const { x, z, vx, vz, ax, az, fear, heading, words, halfW, halfH } = this;
    for (let i = this.first[k], last = i + this.live[k]; i < last; i++) {
      if (i === this.caught) continue;
      const guest = this.guest[i];
      const striking = guest === STRIKING;
      const darting = striking || (k === PIKE && this.pike.mood === 'strike');
      const px = x[i];
      const pz = z[i];
      let fx = ax[i];
      let fz = az[i];
      for (let r = 0; r < words.length; r += 4) {
        const left = px - words[r] + 0.9;
        const up = pz - words[r + 1] + 0.9;
        const right = words[r + 2] + 0.9 - px;
        const down = words[r + 3] + 0.9 - pz;
        const least = Math.min(left, right, up, down);
        if (least < 0) continue;
        if (least === right) fx += 3 + right * 6;
        else if (least === left) fx -= 3 + left * 6;
        else if (least === down) fz += 3 + down * 6;
        else fz -= 3 + up * 6;
      }
      fx += (Math.max(0, -halfW - 0.4 - px) - Math.max(0, px - halfW - 0.4)) * 3;
      fz += (Math.max(0, -halfH - 0.4 - pz) - Math.max(0, pz - halfH - 0.4)) * 3;

      // The body sets the limits. A fish can only go the way it points, so a push to one side
      // turns it, as fast as it is able, and a push from ahead or behind slows or hurries it.
      const scared = fear[i];
      const fresh = this.since[i] < 0.3 && scared > 0.2;
      const hx = Math.cos(heading[i]);
      const hz = Math.sin(heading[i]);
      let speed = length(vx[i], vz[i]);
      let turn;
      const able = kind.nimble * (fresh || darting ? 2.4 : 1 + scared * 0.5);
      if (fresh) turn = clamp(wrap(this.escape[i] - heading[i]) * 12, -able, able);
      else if (k === PIKE && this.pike.mood !== 'lurk') turn = clamp(wrap(this.pike.heading - heading[i]) * 8, -able * 2, able * 2);
      else if (striking) turn = clamp(wrap(Math.atan2(this.goZ[i], this.goX[i]) - heading[i]) * 10, -able, able);
      else turn = clamp((fz * hx - fx * hz) / Math.max(0.5, speed), -able, able);
      const was = this.turn[i];
      this.turn[i] = was + (turn - was) * Math.min(1, dt * (fresh ? 22 : 10)); // it takes a moment to curl
      heading[i] += this.turn[i] * dt;

      const { breath, beating, stroke } = this;
      const push = clamp((fx * hx + fz * hz) * 0.06, -0.45, 0.5);
      const want = darting ? (k === PIKE ? 9 : 4.5) : this.pace[i] * (1 + push + (guest ? 0 : scared * 2.1 * breath[i]));
      breath[i] = clamp(breath[i] + dt * (speed > kind.pace * 1.5 ? -0.4 : 0.2), 0.3, 1);
      // A few quick beats of the tail, then a glide until it has slowed down.
      if (speed < want * 0.9) beating[i] = 1;
      else if (speed > want * 1.1) beating[i] = 0;
      speed = beating[i] ? Math.min(speed + (kind.grip * 0.5 + scared * 14 + (darting ? 60 : 0)) * dt, want * 1.2) : speed * (1 - (speed > want * 1.3 ? 1.6 : 0.5) * dt);
      speed = Math.min(speed, darting ? 9 : 7);
      stroke[i] += ((beating[i] ? 1 : 0.18) - stroke[i]) * Math.min(1, dt * 9);

      vx[i] = Math.cos(heading[i]) * speed;
      vz[i] = Math.sin(heading[i]) * speed;
      x[i] = px + vx[i] * dt + this.nudgeX[i];
      z[i] = pz + vz[i] * dt + this.nudgeZ[i];
      fear[i] = Math.max(0, scared - dt * (0.3 + scared * 0.35));
      this.phase[i] += dt * (kind.beat[0] + speed * kind.beat[1]) * (0.35 + stroke[i] * 0.75);
      this.glow[i] = Math.max(0, this.glow[i] - dt * 1.4);
    }
  }
}
