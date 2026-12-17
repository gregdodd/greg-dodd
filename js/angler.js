// The person in the boat, and the boat under them. This decides what the muscles want: which
// way to face, where to hold the rod. The tackle then does whatever physics makes of that,
// and what it pulls on the hands with rocks the boat.

import { BUTT, GRIP } from './tackle.js';

const { PI, atan2, cos, exp, max, min, sin } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
export const wrap = (a) => a - PI * 2 * Math.round(a / (PI * 2));
export const SEAT = { x: -0.42, y: 0.3 }; // on the middle bench, in the boat

// Everything that is drawn part of the way between two steps, as one list of numbers.
export const [
  CLOCK,
  BOAT_X, BOAT_Z, BOAT_ANGLE, ROLL, PITCH,
  BODY, // which way the shoulders face
  HEAD, LEGS, // and the hat, which leads, and the legs, which follow
  LEAN, SWAY, // the upper body, forward and to the right
  SLIDE, // of the left hand along the rod
  CRANK, // how far round the handle of the reel is
  WINDING, // whether the left hand is on it
  NUMBERS,
] = Array(15).keys();

// Ways to hold the rod, seen from the shoulders: how far forward, to the right and up the hands
// are, how high the rod points (more than a quarter turn is behind), and how far its swing leans over.
const HOLDS = {
  rest: [0.36, 0.1, 0.36, 0.36, 0.2],
  wait: [0.4, 0.08, 0.32, 0.2, 0.2],
  lift: [0.32, 0.12, 0.44, 0.85, 0.45],
  back: [-0.02, 0.3, 0.62, 1.75, 0.6],
  through: [0.5, 0.12, 0.55, 0.7, 0.36],
  fight: [0.3, 0.06, 0.42, 0.95, 0.25],
};

export class Angler {
  constructor(view) {
    this.view = view;
    this.now = new Float64Array(NUMBERS);
    this.was = new Float64Array(NUMBERS);
    this.boat = { x: 0, z: 0, angle: 0.5 };
    this.seat = { x: 0, y: SEAT.y, z: 0 };
    this.rock = { x: 0, z: 0, turn: 0, roll: 0, pitch: 0, vx: 0, vz: 0, vTurn: 0, vRoll: 0, vPitch: 0 }; // away from rest, and how fast
    this.hold = new Float64Array(HOLDS.rest);
    this.from = new Float64Array(HOLDS.rest);
    this.to = HOLDS.rest;
    this.t = this.time = 1;
    this.curve = 0;
    this.face = 0.5; // where they want to face
    this.look = 0.5; // and look
    this.aim = 0; // the rod, to the right of the shoulders
    this.wantAim = 0;
    this.spin = 0; // how fast the shoulders are turning
    this.jerk = 0; // a twitch of the rod
    this.heave = 0; // the weight moving forward
    this.give = 0; // how far a pull has bent the arms
    this.glance = 0;
    this.nextGlance = 4;
    this.settled = true;
  }

  /** Move to another way of holding the rod. curve: 0 starts and stops gently, 1 is a throw. */
  change(hold, time, curve = 0) {
    if (this.to === HOLDS[hold]) return;
    this.from.set(this.hold);
    this.to = HOLDS[hold];
    this.t = 0;
    this.time = time;
    this.curve = curve;
  }

  /** Where the boat is when nothing is pulling it: drifting a little about its home. */
  drift() {
    const { view, now, rock, boat, seat } = this;
    const clock = now[CLOCK];
    const free = view.still ? 0 : 1;
    boat.x = now[BOAT_X] = view.home.x + (sin(clock * 0.17) * 0.3 + rock.x) * free;
    boat.z = now[BOAT_Z] = view.home.z + (cos(clock * 0.13) * 0.24 + rock.z) * free;
    boat.angle = now[BOAT_ANGLE] = 0.5 + (sin(clock * 0.11) * 0.12 + rock.turn) * free;
    now[ROLL] = (sin(clock * 0.8) * 0.02 + rock.roll) * free;
    now[PITCH] = (cos(clock * 0.65) * 0.012 + rock.pitch) * free;
    seat.x = boat.x + cos(boat.angle) * SEAT.x;
    seat.z = boat.z - sin(boat.angle) * SEAT.x;
  }

  settle(heading, hold) {
    this.hold.set(HOLDS[hold]);
    this.to = HOLDS[hold];
    this.t = this.time = 1;
    this.aim = this.wantAim = this.spin = this.jerk = this.heave = this.give = this.glance = 0;
    this.face = this.look = heading;
    for (const key in this.rock) this.rock[key] = 0;
    const { now } = this;
    now[BODY] = now[HEAD] = now[LEGS] = heading;
    now[LEAN] = now[SWAY] = now[SLIDE] = 0;
    this.drift();
    this.was.set(now);
  }

  /** One step. load: what the tackle pulls on the hands with. winding: how fast line is coming in. */
  step(dt, load, winding) {
    const { now, rock, boat, hold, from } = this;
    this.was.set(now);
    now[CLOCK] += dt;

    // The shoulders turn like something heavy on a spring. The hat gets there first and the
    // legs last, which is how people turn round.
    const before = now[BODY];
    const left = wrap(this.face - before);
    this.spin += (clamp(left * 9, -5, 5) - this.spin) * (1 - exp(-14 * dt));
    now[BODY] += this.spin * dt;
    now[LEGS] += wrap(now[BODY] - now[LEGS]) * (1 - exp(-5 * dt));
    if ((this.nextGlance -= dt) < 0) {
      this.glance = this.glance ? 0 : (now[CLOCK] * 7919) % 2 < 1 ? -0.7 : 0.8;
      this.nextGlance = this.glance ? 1.1 : 4 + ((now[CLOCK] * 104729) % 5);
    }
    now[HEAD] += wrap(clamp(wrap(this.look + (this.settled ? this.glance : 0) - now[BODY]), -1.2, 1.2) + now[BODY] - now[HEAD]) * (1 - exp(-(this.settled && this.glance ? 5 : 11) * dt));
    this.aim += (this.wantAim - this.aim) * (1 - exp(-7 * dt));

    this.t = min(1, this.t + dt / this.time);
    const e = this.curve ? this.t ** 2.1 : this.t * this.t * (3 - 2 * this.t);
    for (let k = 0; k < 5; k++) hold[k] = from[k] + (this.to[k] - from[k]) * e;
    this.jerk *= exp(-9 * dt);
    const strain = Math.sqrt(load.x * load.x + load.y * load.y + load.z * load.z);
    this.give += (min(1, strain * 0.05) - this.give) * (1 - exp(-8 * dt));
    // The weight goes back with the rod, forward with the throw, and back again against a fish.
    const lean = this.heave - this.give * 0.12 + (hold[0] - 0.36) * 0.22;
    const leaning = lean - now[LEAN];
    now[LEAN] += leaning * (1 - exp(-9 * dt));
    now[SWAY] += ((hold[1] - 0.1) * 0.3 + sin(now[CLOCK] * 0.5) * 0.012 - now[SWAY]) * (1 - exp(-7 * dt));
    now[SLIDE] += ((this.settled && sin(now[CLOCK] * 0.37) > 0.93 ? 0.07 : 0) - now[SLIDE]) * (1 - exp(-5 * dt));
    now[CRANK] += winding * 4.5 * dt;
    now[WINDING] += ((winding > 0.2 ? 1 : 0) - now[WINDING]) * (1 - exp(-12 * dt));

    // The boat: pushed by the pull on the rod and by the weight moving about in it, held back
    // by the water. Along the boat and across it are different: it rolls far more than it pitches.
    const bow = cos(boat.angle);
    const abeam = sin(boat.angle);
    const push = (leaning * 5 + (hold[3] > 1 ? -1 : 0) * this.curve * 0.6) * 2.2;
    const fx = load.x + cos(now[BODY]) * push;
    const fz = load.z + sin(now[BODY]) * push;
    const along = fx * bow - fz * abeam;
    const across = fx * abeam + fz * bow;
    const sprung = (v, away, stiff, drag, force) => v + (force - away * stiff - v * drag) * dt;
    rock.vx = sprung(rock.vx, rock.x, 1.2, 1.5, fx * 0.028);
    rock.vz = sprung(rock.vz, rock.z, 1.2, 1.5, fz * 0.028);
    rock.vTurn = sprung(rock.vTurn, rock.turn, 0.9, 1.4, -across * 0.02 - this.spin * 0.05);
    rock.vRoll = sprung(rock.vRoll, rock.roll, 16, 1.7, across * 0.07);
    rock.vPitch = sprung(rock.vPitch, rock.pitch, 22, 2.4, -along * 0.02);
    rock.x += rock.vx * dt;
    rock.z += rock.vz * dt;
    rock.turn += rock.vTurn * dt;
    rock.roll += rock.vRoll * dt;
    rock.pitch += rock.vPitch * dt;
    this.drift();
  }

  grasp(tackle, atOnce) {
    const { now, hold, seat } = this;
    const body = now[BODY];
    const c = cos(body);
    const s = sin(body);
    const forward = hold[0] + now[LEAN] - this.give * 0.05;
    const right = hold[1] + now[SWAY];
    const x = seat.x + c * forward - s * right;
    const y = seat.y + hold[2] + sin(now[CLOCK] * 1.3) * 0.006; // breathing
    const z = seat.z + s * forward + c * right;
    const lift = hold[3] + this.jerk - this.give * 0.35;
    const a = body + this.aim;
    const up = sin(lift) * cos(hold[4]);
    const over = sin(lift) * sin(hold[4]);
    const dx = cos(a) * cos(lift) - sin(a) * over;
    const dz = sin(a) * cos(lift) + cos(a) * over;
    // The hands are in the middle of the handle, and the butt sticks out behind.
    if (atOnce) tackle.present(x - dx * 0.2, y - up * 0.2, z - dz * 0.2, dx, up, dz);
    else tackle.hands(x - dx * 0.2, y - up * 0.2, z - dz * 0.2, dx, up, dz);
  }

  bearing(x, z) { return atan2(z - this.seat.z, x - this.seat.x); }
}

// --- Arms and legs ---

export const PARTS = 14;
const [BOAT, TORSO, HAT, ARMS, LEGS_, HANDLE, FLOAT, LURE] = [0, 1, 2, 3, 7, 11, 12, 13]; // four parts each for arms and legs
export const UPPER = 0.33;
export const FORE = 0.36;
export const THIGH = 0.36;
export const SHIN = 0.36;
export const HANDS = [0.13, 0.4]; // how far up the handle the right and the left hand are

/** Where every solid part is, as a matrix each, for a moment between two steps. */
export class Rig {
  constructor() {
    this.parts = new Float32Array(PARTS * 16);
    this.numbers = new Float64Array(NUMBERS);
    for (let i = 0; i < PARTS; i++) this.parts[i * 16 + 15] = 1;
    this.hand = new Float64Array(6); // the two hands, where the arms have put them
  }

  set(angler, tackle, blend) {
    const { parts: m, numbers: n } = this;
    for (let i = 0; i < NUMBERS; i++) n[i] = angler.was[i] + (angler.now[i] - angler.was[i]) * blend;

    const a = cos(n[ROLL]), b = sin(n[ROLL]), c = cos(n[BOAT_ANGLE]), d = sin(n[BOAT_ANGLE]), e = cos(n[PITCH]), f = sin(n[PITCH]);
    m[0] = c * e; m[1] = a * f + b * e * d; m[2] = b * f - a * e * d;
    m[4] = -c * f; m[5] = a * e - b * f * d; m[6] = b * e + a * f * d;
    m[8] = d; m[9] = -b * c; m[10] = a * c;
    m[12] = n[BOAT_X]; m[13] = 0; m[14] = n[BOAT_Z];

    const sx = m[12] + m[0] * SEAT.x + m[4] * SEAT.y;
    const sy = m[13] + m[1] * SEAT.x + m[5] * SEAT.y;
    const sz = m[14] + m[2] * SEAT.x + m[6] * SEAT.y;
    // Leaning slides the top of the body over, and leaves the seat where it is.
    const bc = cos(n[BODY]), bs = sin(n[BODY]);
    const tx = (bc * n[LEAN] - bs * n[SWAY]) / 0.5 + m[4] * 0.8;
    const tz = (bs * n[LEAN] + bc * n[SWAY]) / 0.5 + m[6] * 0.8;
    this.place(TORSO, sx, sy, sz, bc, 0, bs, tx, 1, tz, -bs, 0, bc);
    const hc = cos(n[HEAD]), hs = sin(n[HEAD]);
    this.place(HAT, sx + tx * 0.62 + hc * 0.03, sy + 0.62, sz + tz * 0.62 + hs * 0.03, hc, 0, hs, 0, 1, 0, -hs, 0, hc);

    const { p, was } = tackle;
    const at = (i) => was[i] + (p[i] - was[i]) * blend;
    const g = GRIP * 3, u = BUTT * 3;
    const hx = at(u), hy = at(u + 1), hz = at(u + 2);
    let dx = at(g) - hx, dy = at(g + 1) - hy, dz = at(g + 2) - hz;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= l; dy /= l; dz /= l;
    this.bone(HANDLE, hx, hy, hz, dx, dy, dz, 0, -1, 0);

    // The arms reach for the handle, and the elbows hang down and out. The left hand winds.
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      const x = sx + tx * 0.44 - bs * 0.23 * side;
      const y = sy + 0.44;
      const z = sz + tz * 0.44 + bc * 0.23 * side;
      const round = i ? 0.035 * n[WINDING] : 0;
      // If a hand cannot reach its place, it slides down the cork until it can.
      let up = HANDS[i] + (i ? n[SLIDE] : 0);
      for (let tries = 0; tries < 8 && (hx + dx * up - x) ** 2 + (hy + dy * up - y) ** 2 + (hz + dz * up - z) ** 2 > 0.44; tries++) up -= 0.035;
      this.limb(ARMS + i * 2, x, y, z, hx + dx * up + cos(n[CRANK]) * round * dx, hy + dy * up + 0.02 + sin(n[CRANK]) * round, hz + dz * up + cos(n[CRANK]) * round * dz,
        UPPER, FORE, -bs * side * 0.9 - bc * 0.45, -0.55, bc * side * 0.9 - bs * 0.45, i);
    }

    // The legs: feet on the floor, as far out as the sides of the boat allow.
    const lc = cos(n[LEGS]), ls = sin(n[LEGS]);
    const turn = n[LEGS] + n[BOAT_ANGLE]; // seen from the boat
    const room = min(0.56, 0.36 / (Math.abs(sin(turn)) + 0.001), cos(turn) < 0 ? 0.8 / -cos(turn) : 9);
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      const spread = 0.115 * side;
      const fx = lc * room - ls * spread * 1.35;
      const fz = ls * room + lc * spread * 1.35;
      this.limb(LEGS_ + i * 2, sx - ls * spread + lc * 0.04, sy + 0.1, sz + lc * spread + ls * 0.04, sx + fx, sy - 0.14, sz + fz, THIGH, SHIN, lc * 0.5 - ls * side * 0.25, 1, ls * 0.5 + lc * side * 0.25);
    }

    const k = 3; // the float
    const tip = 6;
    let ux = at(tip) - at(k), uy = at(tip + 1) - at(k + 1), uz = at(tip + 2) - at(k + 2);
    // In the water it stands up, pulled over a little by the line. In the air it follows the line.
    const wet = clamp(1 - at(k + 1) * 5, 0, 1);
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    ux = (ux / ul) * (1 - wet * 0.65);
    uz = (uz / ul) * (1 - wet * 0.65);
    uy = uy / ul + wet * 1.1;
    const uu = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    this.bone(FLOAT, at(k), at(k + 1), at(k + 2), ux / uu, uy / uu, uz / uu, 1, 0, 0.3);
    let vx = at(3) - at(0), vy = at(4) - at(1), vz = at(5) - at(2);
    const vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
    this.bone(LURE, at(0), at(1), at(2), vx / vl, vy / vl, vz / vl, 0.2, 0.2, 1);
  }

  place(part, x, y, z, ax, ay, az, bx, by, bz, cx, cy, cz) {
    const { parts: m } = this;
    const o = part * 16;
    m[o] = ax; m[o + 1] = ay; m[o + 2] = az;
    m[o + 4] = bx; m[o + 5] = by; m[o + 6] = bz;
    m[o + 8] = cx; m[o + 9] = cy; m[o + 10] = cz;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z;
  }

  /** Something long: its own y runs along (dx, dy, dz), and its x faces as nearly (px, py, pz) as it can. */
  bone(part, x, y, z, dx, dy, dz, px, py, pz) {
    const t = px * dx + py * dy + pz * dz;
    px -= dx * t; py -= dy * t; pz -= dz * t;
    const l = Math.sqrt(px * px + py * py + pz * pz) || 1;
    px /= l; py /= l; pz /= l;
    this.place(part, x, y, z, px, py, pz, dx, dy, dz, py * dz - pz * dy, pz * dx - px * dz, px * dy - py * dx);
  }

  /**
   * Two bones from one point to another. The three points make a triangle whose sides are all
   * known, so the joint can only be in one place, once it is clear which way it bends (p).
   */
  limb(part, x, y, z, tx, ty, tz, a, b, px, py, pz, hand = -1) {
    let dx = tx - x, dy = ty - y, dz = tz - z;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    dx /= far; dy /= far; dz /= far;
    const reach = min(far, (a + b) * 0.998);
    const along = (a * a - b * b + reach * reach) / (2 * reach);
    const out = Math.sqrt(max(0, a * a - along * along));
    const t = px * dx + py * dy + pz * dz;
    px -= dx * t; py -= dy * t; pz -= dz * t;
    const l = Math.sqrt(px * px + py * py + pz * pz) || 1;
    px /= l; py /= l; pz /= l;
    const ex = dx * along + px * out, ey = dy * along + py * out, ez = dz * along + pz * out;
    const fx = dx * reach - ex, fy = dy * reach - ey, fz = dz * reach - ez;
    this.bone(part, x, y, z, ex / a, ey / a, ez / a, px, py, pz);
    this.bone(part + 1, x + ex, y + ey, z + ez, fx / b, fy / b, fz / b, px, py, pz);
    if (hand >= 0) {
      this.hand[hand * 3] = x + dx * reach;
      this.hand[hand * 3 + 1] = y + dy * reach;
      this.hand[hand * 3 + 2] = z + dz * reach;
    }
  }
}
