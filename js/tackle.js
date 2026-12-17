// The rod, the line, the float and the lure, as one chain of points with real weights.
// One world unit is about a metre, and y is the height above the water.
//
// Each point falls, and is slowed by air or water. Then two rules are put right, over and
// over: every link keeps its length, and the rod would rather be straight. Moving the points
// first, and only then asking how fast they went, can never blow up ("position based
// dynamics"). Put right one at a time, links under a heavy fish stretch like elastic. But each
// only touches the next, so all can be solved at once, down the chain and back (the Thomas
// algorithm).

const { abs, max, min, sqrt } = Math;
const SUBSTEPS = 8;
const GRAVITY = 9.8;
const MOST = 112; // points on the line, with the lure and the float
const ROD = 9; // points on the rod, from the tip down; the last two are held in the hands
const HELD = MOST + ROD - 2;
export const LURE = 0;
export const FLOAT = 1;
export const TIP = MOST;
export const GRIP = HELD; // where the bending starts
export const BUTT = HELD + 1;
export const HANDLE = 0.5; // the stiff part, between those two
export const LENGTH = 2.45; // the whole rod
const LINK = (LENGTH - HANDLE) / (ROD - 2);
const LEADER = 0.34; // from the float to the lure
export const HANG = 0.5; // from the tip of the rod to the float, ready to cast
const LURE_WEIGHT = 0.02;
const FLOAT_WEIGHT = 0.045;
const LINE_WEIGHT = 0.0004;
const FLIGHT = 0.4; // how much the air, and the line it pulls, slow the float: a part of its speed each second

export class Tackle {
  constructor() {
    const points = MOST + ROD;
    this.p = new Float64Array(points * 3); // where each point is
    this.was = new Float64Array(points * 3); // where it was one step ago, for drawing in between
    this.v = new Float64Array(points * 3);
    this.old = new Float64Array(points * 3); // one substep ago
    this.lightness = new Float64Array(points); // 1 / weight; 0 cannot be moved
    this.wet = new Uint8Array(points);
    for (let i = 0; i < ROD - 2; i++) this.lightness[TIP + i] = 1 / (0.004 + 0.0032 * i); // thin at the tip
    this.lightness.fill(1 / LINE_WEIGHT, 0, MOST);
    this.count = 3; // points on the line in use
    this.link = 0.3; // how long each link of the line is
    this.top = 0.2; // except the one at the rod tip, which grows and shrinks as line goes out and in
    this.flying = false;
    this.freed = 0; // how fast the spool is turning as line runs off it
    this.hold = Infinity; // the pull at which the reel lets line slip
    this.slipped = 0;
    this.tension = 0; // the pull on the line at the rod tip
    this.load = { x: 0, y: 0, z: 0 }; // the pull of everything on the hands
    this.pull = { x: 0, y: 0, z: 0 }; // of a fish on the lure
    this.splash = 0; // how hard the float has just hit the water
    this.landed = []; // points of the line that have just touched down
    this.landings = 0;
    this.order = new Uint16Array(points);
    const row = () => new Float64Array(points);
    Object.assign(this, { nx: row(), ny: row(), nz: row(), side: row(), pulled: row(), answer: row(), twist: new Float64Array(ROD * 3) });
    this.launch = new Float64Array(3);
    this.grip = new Float64Array(6); // where the hands want the two held points
    this.weigh(0);
    this.chain();
  }

  weigh(fish) {
    this.lightness[LURE] = 1 / (LURE_WEIGHT + fish);
    this.lightness[FLOAT] = 1 / FLOAT_WEIGHT;
  }

  chain() {
    for (let i = 0; i < this.count; i++) this.order[i] = i;
    for (let i = 0; i < ROD; i++) this.order[this.count + i] = TIP + i;
    this.links = this.count + ROD - 2; // not the handle
  }

  rest(j) {
    const line = this.count - 1;
    return j === 0 ? LEADER : j < line ? this.link : j === line ? this.top : LINK;
  }

  get out() { return (this.count - 2) * this.link + this.top; }

  put(i, x, y, z) {
    const { p, was, v, old } = this;
    const k = i * 3;
    p[k] = was[k] = old[k] = x;
    p[k + 1] = was[k + 1] = old[k + 1] = y;
    p[k + 2] = was[k + 2] = old[k + 2] = z;
    v[k] = v[k + 1] = v[k + 2] = 0;
    this.wet[i] = y <= 0 ? 1 : 0;
  }

  /** Point the rod from some place, in some direction, as if it had always been there. */
  present(x, y, z, dx, dy, dz) {
    this.hands(x, y, z, dx, dy, dz);
    this.put(BUTT, x, y, z);
    for (let i = 0; i < ROD - 1; i++) {
      const s = HANDLE + (ROD - 2 - i) * LINK;
      this.put(TIP + i, x + dx * s, y + dy * s, z + dz * s);
    }
  }

  /** Lay the line from the rod to a place on the water, with some to spare. */
  lay(x, z, spare = 1.05) {
    const { p } = this;
    const [tx, ty, tz] = [p[TIP * 3], p[TIP * 3 + 1], p[TIP * 3 + 2]];
    const far = sqrt((x - tx) ** 2 + ty * ty + (z - tz) ** 2) * spare;
    this.cut(far);
    this.count = max(3, min(MOST, Math.floor(far / this.link) + 2));
    this.top = far - (this.count - 2) * this.link;
    for (let i = FLOAT; i < this.count; i++) {
      const t = ((i - 1) * this.link) / far;
      this.put(i, x + (tx - x) * t, ty * t * t, z + (tz - z) * t);
    }
    this.put(LURE, x, -LEADER, z);
    this.flying = false;
    this.freed = 0;
    this.chain();
  }

  /** Short links look best, but there are only so many points. Only before a cast, with hardly any line out. */
  cut(far) { this.link = max(0.3, (far * 1.2) / (MOST - 4)); }

  hands(x, y, z, dx, dy, dz) {
    const { grip } = this;
    grip[0] = x + dx * HANDLE;
    grip[1] = y + dy * HANDLE;
    grip[2] = z + dz * HANDLE;
    grip[3] = x;
    grip[4] = y;
    grip[5] = z;
  }

  /**
   * Work out how fast the float must leave to come down at a place after some time. A thing
   * thrown through air that slows it keeps a fixed part of its speed each substep. Add those
   * parts up, and the answer is exact. Returns how far that is from how fast it is going now.
   */
  aim(x, z, time) {
    const { p, v, launch } = this;
    const h = 1 / 30 / SUBSTEPS;
    const n = Math.round(time / h);
    const keep = 1 / (1 + FLIGHT * h);
    let along = 0; // how far it goes, for each unit of speed
    let fall = 0;
    for (let i = 0, speed = 1, drop = 0; i < n; i++) {
      speed *= keep;
      drop = (drop + GRAVITY * h) * keep;
      along += speed * h;
      fall += drop * h;
    }
    const k = FLOAT * 3;
    launch[0] = (x - p[k]) / along;
    launch[1] = (fall - p[k + 1]) / along;
    launch[2] = (z - p[k + 2]) / along;
    return sqrt((launch[0] - v[k]) ** 2 + (launch[1] - v[k + 1]) ** 2 + (launch[2] - v[k + 2]) ** 2);
  }

  release() {
    this.v.set(this.launch, FLOAT * 3);
    this.flying = true;
    this.lightness[FLOAT] = 0; // the line follows it. What that costs is part of FLIGHT.
  }

  // --- A step of time ---

  /** winding: how fast the reel takes line in. spare: the least line to leave out. */
  step(dt, winding = 0, spare = HANG) {
    const h = dt / SUBSTEPS;
    const { p, grip, load } = this;
    this.was.set(p);
    this.splash = 0;
    this.landings = 0;
    this.slipped = 0;
    const [ax, ay, az, bx, by, bz] = [p[GRIP * 3], p[GRIP * 3 + 1], p[GRIP * 3 + 2], p[BUTT * 3], p[BUTT * 3 + 1], p[BUTT * 3 + 2]];
    let lx = 0, ly = 0, lz = 0, tension = 0;
    for (let n = 1; n <= SUBSTEPS; n++) {
      const t = n / SUBSTEPS;
      this.old.set(p);
      this.drift(h);
      p[GRIP * 3] = ax + (grip[0] - ax) * t;
      p[GRIP * 3 + 1] = ay + (grip[1] - ay) * t;
      p[GRIP * 3 + 2] = az + (grip[2] - az) * t;
      p[BUTT * 3] = bx + (grip[3] - bx) * t;
      p[BUTT * 3 + 1] = by + (grip[4] - by) * t;
      p[BUTT * 3 + 2] = bz + (grip[5] - bz) * t;
      this.spool(h, winding, spare);
      this.twist.fill(0);
      this.pulled.fill(0);
      for (let k = 0; k < 4; k++) {
        this.holdUp();
        this.straighten(h);
        this.join();
      }
      // Once more or twice, if the line has just been thrown into folds.
      for (let k = 0; k < 6 && this.worst > 0.0015; k++) this.join();
      this.follow();
      this.float(h);
      const j = this.links - 1;
      const f = this.pulled[j] / (h * h);
      lx -= this.nx[j] * f;
      ly -= this.ny[j] * f;
      lz -= this.nz[j] * f;
      this.tension = max(0, -this.pulled[this.count - 1] / (h * h));
      tension += this.tension;
    }
    this.tension = tension / SUBSTEPS;
    // The bend of the rod presses on the hands too, sideways: follow the line instead of the rod.
    const top = this.count - 1;
    load.x = -this.nx[top] * this.tension;
    load.y = -this.ny[top] * this.tension;
    load.z = -this.nz[top] * this.tension;
  }

  drift(h) {
    const { p, v, wet, lightness, pull, count } = this;
    const air = 1 / (1 + 2.2 * h);
    const still = 1 / (1 + 9 * h);
    for (let i = FLOAT + 1; i < count; i++) {
      const k = i * 3;
      if (wet[i]) {
        // Lying on the water. It slides easily along its own length, but not sideways.
        const a = (i + 1 < count ? i + 1 : TIP) * 3;
        const b = (i - 1) * 3;
        let tx = p[a] - p[b];
        let tz = p[a + 2] - p[b + 2];
        const l = sqrt(tx * tx + tz * tz) || 1;
        tx /= l;
        tz /= l;
        const along = (v[k] * tx + v[k + 2] * tz) * (1 / (1 + 1.5 * h) - still);
        v[k] = v[k] * still + tx * along;
        v[k + 2] = v[k + 2] * still + tz * along;
        v[k + 1] = min(0, v[k + 1]) - 2 * h; // the surface clings to it a little
      } else {
        v[k] *= air;
        v[k + 1] = (v[k + 1] - GRAVITY * h) * air;
        v[k + 2] *= air;
      }
    }
    const shaft = 1 / (1 + (this.flying ? 7 : 2) * h); // and the line rubbing through the rings slows it
    for (let i = TIP; i < HELD; i++) {
      const k = i * 3;
      v[k] *= shaft;
      v[k + 1] = (v[k + 1] - GRAVITY * h) * shaft;
      v[k + 2] *= shaft;
    }

    // The float is pushed up by the water it pushes aside, until it is all under.
    let k = FLOAT * 3;
    if (this.flying) {
      const keep = 1 / (1 + FLIGHT * h);
      v[k] *= keep;
      v[k + 1] = (v[k + 1] - GRAVITY * h) * keep;
      v[k + 2] *= keep;
    } else {
      const under = min(1, max(0, 0.1 - p[k + 1]) / 0.2);
      // Water holds it back, and much more so the faster it goes.
      const fast = sqrt(v[k] * v[k] + v[k + 2] * v[k + 2]);
      const slow = 1 / (1 + (2.2 + under * (4 + 5 * fast)) * h);
      v[k] *= slow;
      v[k + 1] = (v[k + 1] + (under * 34 - GRAVITY) * h) * slow;
      v[k + 2] *= slow;
    }
    // The lure sinks slowly, and goes where a fish takes it.
    k = LURE * 3;
    const w = lightness[LURE];
    const sunk = p[k + 1] < 0;
    const swift = sunk ? sqrt(v[k] * v[k] + v[k + 2] * v[k + 2]) : 0;
    const slow = 1 / (1 + (sunk ? 3.2 + swift * 2 * min(1, w * LURE_WEIGHT) : 1.2) * h);
    v[k] = (v[k] + pull.x * w * h) * slow;
    v[k + 1] = (v[k + 1] + (pull.y * w - (sunk ? 1.6 : GRAVITY)) * h) * slow;
    v[k + 2] = (v[k + 2] + pull.z * w * h) * slow;

    const { order, links } = this;
    for (let j = 0; j < links; j++) {
      const o = order[j] * 3;
      p[o] += v[o] * h;
      p[o + 1] += v[o + 1] * h;
      p[o + 2] += v[o + 2] * h;
    }
  }

  spool(h, winding, spare) {
    const { p, v, old } = this;
    const a = (this.count - 1) * 3;
    const b = TIP * 3;
    const far = sqrt((p[b] - p[a]) ** 2 + (p[b + 1] - p[a + 1]) ** 2 + (p[b + 2] - p[a + 2]) ** 2);
    if (this.flying) {
      // It runs off freely, and the spool turns a little faster than it needs to.
      const need = max(0, far - this.top);
      this.freed = max(need / h, this.freed * (1 - 3 * h));
      this.top += need + (this.freed * 0.05 + min(12, this.tension * 2)) * h;
    } else if (this.tension > this.hold) {
      const slip = min(6, (this.tension - this.hold) * 1.6) * h;
      this.top += slip;
      this.slipped += slip;
    } else if (winding > 0) this.top -= min(winding * h, max(0, this.out - spare));

    while (this.top > this.link * 1.45 && this.count < MOST) {
      const i = this.count++;
      const k = i * 3;
      const t = this.link / this.top;
      for (let c = 0; c < 3; c++) {
        p[k + c] = p[a + c] + (p[b + c] - p[a + c]) * t;
        v[k + c] = v[a + c] + (v[b + c] - v[a + c]) * t;
        old[k + c] = p[k + c] - v[k + c] * h;
        this.was[k + c] = this.was[a + c] + (this.was[b + c] - this.was[a + c]) * t;
      }
      this.wet[i] = 0;
      this.top -= this.link;
      this.chain();
      break; // at most one each substep
    }
    if (this.top < this.link * 0.3 && this.count > 3) {
      this.count--;
      this.top += this.link;
      this.chain();
    }
  }

  // --- The two rules ---

  /**
   * The rod: each point would like to be midway between its neighbours. How firmly depends on how
   * thick the rod is there, so it bends most near the tip.
   */
  straighten(h) {
    const { p, lightness, twist } = this;
    for (let i = ROD - 2; i > 0; i--) {
      const m = (TIP + i) * 3;
      const a = m - 3; // toward the tip
      const b = m + 3;
      const stiff = 260 + 430 * i;
      const give = 1 / (stiff * h * h);
      // The butt is further away than the others, so use a point one link down the handle.
      const t = i === ROD - 2 ? LINK / HANDLE : 1;
      const wa = lightness[TIP + i - 1];
      const wm = i === ROD - 2 ? 0 : lightness[TIP + i];
      const wb = i >= ROD - 3 ? 0 : lightness[TIP + i + 1];
      const sum = wa + 4 * wm + wb + give;
      for (let c = 0; c < 3; c++) {
        const back = p[m + c] + (p[b + c] - p[m + c]) * t;
        const off = p[a + c] - 2 * p[m + c] + back;
        const fix = (-off - give * twist[i * 3 + c]) / sum;
        twist[i * 3 + c] += fix;
        p[a + c] += wa * fix;
        p[m + c] -= 2 * wm * fix;
        if (wb) p[b + c] += wb * fix;
      }
    }
  }

  /** Every link at its own length, all of them at once. */
  join() {
    const { p, lightness, order, links, nx, ny, nz, side, answer, pulled } = this;
    let before = 0; // what the row above leaves behind
    this.worst = 0; // how far a link was from its length
    for (let j = 0; j < links; j++) {
      const a = order[j];
      const b = order[j + 1];
      const x = p[b * 3] - p[a * 3];
      const y = p[b * 3 + 1] - p[a * 3 + 1];
      const z = p[b * 3 + 2] - p[a * 3 + 2];
      const l = sqrt(x * x + y * y + z * z) || 1e-6;
      nx[j] = x / l;
      ny[j] = y / l;
      nz[j] = z / l;
      // How much moving this link's ends moves the link before it.
      const tie = j ? -lightness[a] * (nx[j] * nx[j - 1] + ny[j] * ny[j - 1] + nz[j] * nz[j - 1]) : 0;
      const off = this.rest(j) - l;
      if (abs(off) > this.worst) this.worst = abs(off);
      const own = lightness[a] + lightness[b] + 1e-4 - (j ? tie * side[j - 1] : 0);
      before = (off - (j ? tie * before : 0)) / own;
      answer[j] = before;
      // What this row passes to the next needs the next link's direction, so finish it there.
      if (j + 1 < links) {
        const c = order[j + 2];
        const u = p[c * 3] - p[b * 3];
        const v = p[c * 3 + 1] - p[b * 3 + 1];
        const w = p[c * 3 + 2] - p[b * 3 + 2];
        const m = sqrt(u * u + v * v + w * w) || 1e-6;
        side[j] = (-lightness[b] * (nx[j] * u + ny[j] * v + nz[j] * w)) / m / own;
      }
    }
    for (let j = links - 2; j >= 0; j--) answer[j] -= side[j] * answer[j + 1];
    for (let j = 0; j < links; j++) {
      const push = answer[j];
      pulled[j] += push;
      const a = order[j];
      const b = order[j + 1];
      const wa = lightness[a] * push;
      const wb = lightness[b] * push;
      p[a * 3] -= nx[j] * wa;
      p[a * 3 + 1] -= ny[j] * wa;
      p[a * 3 + 2] -= nz[j] * wa;
      p[b * 3] += nx[j] * wb;
      p[b * 3 + 1] += ny[j] * wb;
      p[b * 3 + 2] += nz[j] * wb;
    }
  }

  /** Last, go along the line once more and draw in whatever is still too far away. */
  follow() {
    const { p, count } = this;
    const top = count - 1;
    if (!this.flying) {
      this.draw(top, TIP, this.top);
      for (let i = top - 1; i >= LURE; i--) this.draw(i, i + 1, this.rest(i));
      return;
    }
    // Nothing holds back a float in the air: the reel gives whatever is missing.
    this.draw(LURE, FLOAT, LEADER);
    for (let i = FLOAT + 1; i < count; i++) this.draw(i, i - 1, this.link);
    const a = top * 3;
    const b = TIP * 3;
    this.top = max(this.top, sqrt((p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2));
  }

  draw(i, to, rest) {
    const { p } = this;
    const a = i * 3;
    const b = to * 3;
    const x = p[a] - p[b];
    const y = p[a + 1] - p[b + 1];
    const z = p[a + 2] - p[b + 2];
    const k = rest / sqrt(x * x + y * y + z * z);
    if (!(k < 1)) return;
    p[a] = p[b] + x * k;
    p[a + 1] = p[b + 1] + y * k;
    p[a + 2] = p[b + 2] + z * k;
  }

  // --- Meeting the water ---

  /** The surface holds up the line. Close to the float it may be drawn under. */
  holdUp() {
    const { p, count } = this;
    for (let i = FLOAT + 1; i < count; i++) {
      const floor = i < 4 ? min(0, p[FLOAT * 3 + 1] + 0.1) : 0;
      if (p[i * 3 + 1] < floor) p[i * 3 + 1] = floor;
    }
  }

  /** See what has just landed, and find out how fast it all went. */
  float(h) {
    const { p, v, old, wet, order, count } = this;
    for (let i = FLOAT + 1; i < count; i++) {
      const y = p[i * 3 + 1];
      if (y <= 0.002) {
        if (!wet[i] && v[i * 3 + 1] < -0.6) this.landed[this.landings++] = i;
        wet[i] = 1;
      } else if (y > 0.015) wet[i] = 0;
    }
    for (let j = this.links - 1; j >= 0; j--) {
      const k = order[j] * 3;
      v[k] = (p[k] - old[k]) / h;
      v[k + 1] = (p[k + 1] - old[k + 1]) / h;
      v[k + 2] = (p[k + 2] - old[k + 2]) / h;
    }
    // A rod is not a bell: the points on it lose some of their speed past one another.
    for (let i = TIP + 1; i < HELD; i++)
      for (let c = 0; c < 3; c++) {
        const k = i * 3 + c;
        v[k] += ((v[k - 3] + v[k + 3]) / 2 - v[k]) * 0.16;
      }
    // And a line is not a chain: it would rather curve than fold.
    for (let i = FLOAT + 1; i < count - 1; i++)
      for (let c = 0; c < 3; c += 2) {
        const k = i * 3 + c;
        v[k] += ((p[k - 3] + p[k + 3]) / 2 - p[k]) * 1.1;
        v[k] += ((v[k - 3] + v[k + 3]) / 2 - v[k]) * 0.12;
      }
    const k = FLOAT * 3;
    if (this.flying && p[k + 1] <= 0) {
      this.splash = abs(v[k + 1]);
      this.flying = false;
      this.freed = 0;
      this.lightness[FLOAT] = 1 / FLOAT_WEIGHT;
      // Most of its speed goes into the splash.
      v[k] *= 0.05;
      v[k + 1] *= 0.35;
      v[k + 2] *= 0.05;
      v[0] *= 0.15;
      v[2] *= 0.15;
    }
  }
}
