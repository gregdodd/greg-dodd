// A small boat on a big lake, seen from straight above. Tap and it casts there.
//
// The world moves in fixed steps, thirty a second, however fast the screen is. Each frame
// takes the steps that are due, then draws a moment between the last two. So it behaves the
// same everywhere, and still looks smooth.

import { BOAT_ANGLE, BOAT_X, BOAT_Z, CLOCK, Rig } from './angler.js';
import { Boat } from './boat.js';
import { Cast } from './cast.js';
import { Fish } from './fish.js';
import { Flock } from './flock.js';
import { Giant, GiantShadow } from './giants.js';
import { Frame, nextFrame, ready } from './gl.js';
import { Ripples } from './ripples.js';
import { FLOAT } from './tackle.js';
import { Water } from './water.js';

const STEP = 1 / 30;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export async function mountScene({ stage, canvas, gl, words, onCast, onLost, onBack }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // --- Where things are ---
  const view = {
    halfW: 20, halfH: 12.5, // visible water, in world units
    px: 36, // pixels to a unit
    home: { x: 0, z: 0 }, // where the boat stays
    still: calm.matches,
    /** Is this open water: in the picture, and not under any words? */
    open(x, z, pad = 1) {
      if (Math.abs(x) > this.halfW - pad || Math.abs(z) > this.halfH - pad) return false;
      for (let r = 0; r < 8; r += 4) if (x > flock.words[r] - 0.4 && x < flock.words[r + 2] + 0.4 && z > flock.words[r + 1] - 0.4 && z < flock.words[r + 3] + 0.4) return false;
      return true;
    },
  };
  const flock = new Flock();
  const giant = (flock.giant = new Giant());
  const cast = new Cast(flock, { touch: (x, z, when, strength, life) => picture?.ripples.touch(x, z, when, strength, life) }, view);

  // --- The picture ---
  // Everything on the graphics card. If the card forgets it all, this is simply made again.
  let picture = null;
  async function paint() {
    gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float');
    const made = { frame: new Frame(gl), ripples: new Ripples(gl), water: new Water(gl), fish: new Fish(gl, flock), shadow: new GiantShadow(gl), boat: new Boat(gl) };
    const { ripples, water, fish, shadow, boat } = made;
    await ready(gl, [ripples, water, fish, shadow, boat].flatMap((part) => part.shaders), { ripples: 0, bed: 1, table: 2, shadows: 3 });
    if (!gl.isContextLost()) await ripples.prepare();
    if (gl.isContextLost()) return;
    picture = made;
    theme();
    layout();
  }

  function theme() {
    const style = getComputedStyle(document.documentElement);
    const css = (name) => style.getPropertyValue(`--${name}`).trim();
    for (const part of [picture.frame, picture.fish, picture.boat]) part.colour(css);
  }

  let width = 0;
  let height = 0;
  let sharpness = 2; // the most pixels to draw for each CSS pixel, across
  let share = (navigator.hardwareConcurrency ?? 8) <= 4 ? 0.6 : 1; // of the fish

  function layout() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    if (!width || !height) return false;
    const ratio = Math.min(devicePixelRatio || 1, sharpness);
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    view.px = clamp(Math.min(width, height * 1.25) / 31, 25, 48);
    view.halfW = width / view.px / 2;
    view.halfH = height / view.px / 2;
    const home = width > 760 ? [0.2, 0.1] : [0.12, 0.2];
    view.home.x = view.halfW * home[0];
    view.home.z = view.halfH * home[1];
    const box = stage.getBoundingClientRect();
    words.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      flock.words.set([r.left, r.top, r.right, r.bottom].map((v, k) => (k % 2 ? v - box.top - height / 2 : v - box.left - width / 2) / view.px), i * 4);
    });
    flock.resize(view.halfW, view.halfH, share);
    if (picture) {
      const { frame, ripples, water } = picture;
      const fine = Math.min(ratio, Math.max(1, 1700 / width)); // the thinnest rings need this many pixels
      ripples.resize(view.halfW, view.halfH, Math.round(width * fine), Math.round(height * fine));
      water.resize(width, height);
      frame.view[0] = view.halfW;
      frame.view[1] = view.halfH;
      frame.view[3] = Math.max(1, Math.round(ratio * 0.75));
    }
    return true;
  }

  // --- A moment ---
  let owed = 0;
  let moved = true; // since the slow part of the water was last drawn
  let steps = 0;
  let frames = 0;

  function step() {
    flock.remember();
    cast.step(STEP);
    flock.step(STEP);
    giant.step(STEP, view.halfW, view.halfH, cast.angler.boat, flock.main);
    moved = ++steps % 2 === 0 || moved;
  }

  function advance(dt) {
    owed += dt;
    while (owed >= STEP) {
      owed -= STEP;
      step();
    }
  }

  const rig = new Rig();

  function paintFrame() {
    const { frame, ripples, water, fish, shadow, boat } = picture;
    const { angler, tackle } = cast;
    const blend = owed / STEP; // part of the way between the last two steps
    const between = (now, was, i) => was[i] + (now[i] - was[i]) * blend;
    rig.set(angler, tackle, blend);
    const clock = between(angler.now, angler.was, CLOCK);
    frame.view[2] = 40 + clock;
    frame.boat[0] = between(angler.now, angler.was, BOAT_X);
    frame.boat[1] = between(angler.now, angler.was, BOAT_Z);
    frame.boat[2] = between(angler.now, angler.was, BOAT_ANGLE);
    frame.bob[0] = between(tackle.p, tackle.was, FLOAT * 3);
    frame.bob[1] = between(tackle.p, tackle.was, FLOAT * 3 + 2);
    frame.bob[2] = between(tackle.p, tackle.was, FLOAT * 3 + 1);
    frame.send();
    fish.place(blend);
    boat.castShadows(rig);

    if (moved) water.drawBed();
    moved = false;
    ripples.draw(clock);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    water.draw();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    shadow.draw(giant, blend);
    fish.draw();
    boat.draw(rig, tackle, blend, 0.65 / view.px);
    gl.disable(gl.BLEND);
    frames++;
  }

  // --- Keeping up ---
  // If frames keep coming slowly, draw fewer fish and then fewer pixels. Stop if it does not
  // help. One late frame means nothing, so this looks at what two thirds of them manage, and
  // not at the first few, when everything is still being set up.
  const pace = { times: new Float32Array(60), count: 0, skip: 60, last: Infinity, steps: 0 };
  function watch(ms) {
    if (ms > 250 || pace.skip-- > 0) return;
    pace.times[pace.count++] = ms;
    if (pace.count < 60) return;
    pace.count = 0;
    const usual = pace.times.sort()[40];
    if (usual < 21 || pace.steps >= 5 || (pace.steps > 2 && usual > pace.last * 0.95)) return;
    pace.last = usual;
    pace.steps++;
    pace.skip = 20;
    share = Math.max(0.25, share * 0.6);
    if (pace.steps > 1) sharpness = Math.max(1, sharpness - 0.5);
    layout();
    moved = true;
  }

  let visible = false;
  let placed = false;
  let frame = 0;
  let last = 0;

  function tick(now) {
    frame = 0;
    if (!visible || document.hidden || view.still || !picture) return;
    watch(now - last);
    const dt = clamp((now - last) / 1000, 0.001, 0.05);
    last = now;
    advance(dt);
    paintFrame();
    frame = requestAnimationFrame(tick);
  }

  /** One motionless picture: the line already out, the school mid-turn, the rings spreading. */
  function still(splash = false) {
    cast.settle(cast.mark.x, cast.mark.z);
    if (splash) flock.scare(cast.mark.x, cast.mark.z, 1.9);
    for (let i = 0; i < 45; i++) flock.step(STEP);
    flock.remember();
    picture.ripples.clear(); // of the rings from the last time this was drawn
    picture.ripples.touch(cast.mark.x, cast.mark.z, cast.clock - 0.9, 1);
    moved = true;
    paintFrame();
  }

  /** Start moving, if there is anyone to see it. Nothing runs while the scene is hidden. */
  function wake() {
    view.still = calm.matches;
    if (!placed || !visible || document.hidden || !picture || frame) return;
    if (view.still) return still();
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  // --- Input ---
  function throwAt(x, z) {
    onCast();
    if (!view.still) return cast.cast(x, z, true);
    cast.settle(x, z);
    still(true);
  }
  canvas.addEventListener('click', (e) => {
    if (!placed || !picture) return;
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left - width / 2) / view.px;
    const z = (e.clientY - box.top - height / 2) / view.px;
    throwAt(x, z);
  });
  canvas.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat || !placed || !picture) return;
    const { x, z } = cast.anywhere();
    throwAt(x, z);
  });

  // --- Begin ---
  function resize() {
    const { x, z } = view.home;
    if (!placed || !layout()) return;
    cast.shift(view.home.x - x, view.home.z - z);
    moved = true;
    if (picture && visible && !document.hidden) view.still ? still() : paintFrame();
    wake();
  }

  /** Let the fish find each other before anyone is watching, a little at a time so as not to hold up the page. */
  async function settleIn() {
    while (!layout()) await nextFrame();
    const a = width > 760 ? 2.5 : 2.2;
    const { angler } = cast;
    angler.drift();
    cast.settle(angler.seat.x + Math.cos(a) * 5, angler.seat.z + Math.sin(a) * 5);
    flock.scatter();
    for (let left = 60; left > 0; await nextFrame())
      for (const start = performance.now(); left > 0 && performance.now() - start < 6; left--) flock.step(STEP);
    flock.remember();
  }

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    wake();
  }).observe(stage);
  document.addEventListener('visibilitychange', wake);
  calm.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // which asks for it back
    picture = null;
    onLost();
  });
  canvas.addEventListener('webglcontextrestored', async () => {
    await paint();
    if (!picture) return;
    resize();
    onBack();
  });

  await Promise.all([paint(), settleIn()]);
  placed = true;
  new ResizeObserver(resize).observe(stage);
  document.fonts.ready.then(resize);
  // Draw once before fading in, so that the fade does not start from an empty black canvas.
  if (picture) {
    paintFrame();
    stage.classList.add('drawn');
  }
  wake();

  // A way in for tests, and for anyone curious enough to open the console.
  stage.scene = {
    view, flock, giant, cast, gl, pace, advance, paintFrame, still, throwAt,
    frames: () => frames,
    rise: () => giant.rise(view.halfW, view.halfH, cast.angler.boat, flock.main),
  };
}
