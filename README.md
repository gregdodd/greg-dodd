# README

Greg Dodd's personal website. Plain HTML, CSS and JavaScript: no libraries, no
build step. The files here are the files that get served.

To preview it, serve this folder and open the address it prints:

    python3 -m http.server

(Opening `index.html` straight from disk shows a still picture instead of the
moving scene, because browsers do not load JavaScript modules from `file://`.)

## How the lake works

**The words come first.** They are ordinary HTML. The scene is fetched after they
have been painted, and the About page has no JavaScript at all.
The water is pale so that they are easy to read: at least 7:1 everywhere. On the lake a
soft paleness sits behind them too, for when a fish swims under.

**The fish** follow three rules about their neighbours: keep a little apart, match
their heading, stay with them. Each group also follows a leader that nobody can see.

- *Senses.* A fish sees its neighbours, except right behind it, and feels those very
  close by on any side, as real ones do with their lateral line.
- *Bodies.* It can only go the way it points and only turn so fast. It swims in short
  bursts with a glide after each, and swimming fast tires it.
- *Alarm.* A splash startles only the fish close to it. Each one that bolts startles
  its neighbours a moment later and a little less, so fright crosses a school as a wave.
- *Company.* Schools of silver fish that meet join up for a while, then part. Different
  kinds steer round each other.

Checking every fish against every other would take about 3.5 million comparisons a
step, so the water is divided into squares and each fish looks only at its own square
and the eight around it. Half of them look round in one step and half in the next. To
measure the difference:

    node tools/bench.mjs

**The lure** (`js/lure.js`) is noticed from further away when it moves. A few fish at a
time leave their school, circle it, nose up to it, then nip, refuse or bite. How many
come, how near they dare to go and how soon they bite depend on the kind.

**The tackle** (`js/tackle.js`) is one chain of weights: rod, line, float and lure. At
each step every point falls and is slowed by air or water. Then two rules are put
right: every link keeps its length, and the rod wants to be straight, more firmly where
it is thicker. Because a link only touches the next one, the whole line can be solved at
once, so it does not stretch. The reel gives out line in a cast and winds it back. Line
on the water slides along itself but not sideways, and the float is held up by the water
it pushes aside. The throw is not drawn: the speed the float needs to come down where you
tapped is worked out, and the angler lets go when it is moving most nearly that way.
What is missing then is added, usually about 3 units a second.

**The angler** (`js/angler.js`) decides only where the hands go. The arms are two bones
each, and since the three sides of that triangle are known, so is the elbow. A hooked
fish pushes the way it points until it tires; the pull on the rod bends it, moves the
arms and rocks the boat, which water holds back.

**To check all that,** this plays ten minutes of random taps with no screen, the same way
every time, and fails if the line stretches, the float misses, a hand leaves the rod or
two kinds of fish mix:

    node tools/check.mjs

**The kinds** are rows in a table, `js/kinds.js`: an outline, a pattern, a speed,
and how much they care about each other. Small fish keep clear of the pike, which
lurks and then darts.

**Time** moves in fixed steps, 30 a second, and each frame is drawn part of the way
between the last two. So the lake behaves the same on every screen.

**The ripples** follow real water. There, long waves and very short ones travel faster
than the ones about 2 cm long, so a splash does not make one ring: it spreads into a
group of thin ones, the finest at the outside, and the middle goes calm. The speeds
come from gravity and surface tension (the dispersion relation, written out in
`js/ripples.js`). The graphics card adds up 160 wavelengths once, at the start, and
keeps the answer for every distance and age in a table. Each touch on the water is
then looked up and added to the rest, so rings pass through each other, and the many
small touches of a float being reeled in add up to a V. Only three things are not
true to life: a unit of the lake counts as 10 cm, time runs at 0.7 of its real speed,
and the ripples die down about three times sooner.

**The water** is a gradient with light wandering over it. Ripples brighten it where
they gather the light, shade it beside that, and bend what is below a little. The
slow part of the picture is kept and only redrawn now and then.

**The drawing** is WebGL2. All the fish of one kind are drawn at once, and the card
works out how each one bends as it swims. The boat and the angler are solid shapes
(`js/shapes.js`), lit by one sun that also casts their shadows inside the boat. It is a
clinker boat: each plank overlaps the next, and no two are quite the same brown.

**It stops** when the tab is hidden or the lake is out of view. On a slow machine it
draws fewer fish, then fewer pixels. With reduced motion it stands still, and
without WebGL2 it is a picture.

## Where things are

- `index.html` is the lake; `about.html` is for reading
- `css/site.css`: layout, and every colour the scene uses
- `js/main.js`: starts the scene, or shows the still picture
- `js/scene.js`: the clock, the size of things, input, and keeping up
- `js/kinds.js`, `js/flock.js`: the kinds of fish, and how they move
- `js/cast.js`: the fishing, step by step; `js/angler.js`, `js/tackle.js` and `js/lure.js` are its parts
- `js/mesh.js`, `js/shapes.js`: how solid shapes are built, and the boat and the angler themselves
- `js/chance.js`: random numbers, which can be repeated for testing
- `js/fish.js`, `js/giants.js`, `js/water.js`, `js/ripples.js`, `js/boat.js`: drawing each of those
- `js/gl.js`: WebGL helpers, and the numbers every shader shares
- `img/`: the still pictures, downloaded only when they are needed
- `fonts/`: Piazzolla, cut down to the letters and weights used here (SIL Open Font License, included)
