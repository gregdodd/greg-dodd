# README

Greg Dodd's personal website. Plain HTML, CSS and JavaScript: no libraries, no
build step. The files here are the files that get served.

To preview it, serve this folder and open the address it prints:

    python3 -m http.server

(Opening `index.html` straight from disk shows a still picture instead of the
moving scene, because browsers do not load JavaScript modules from `file://`.)

## One lake, two seasons

*Summer* is what everyone sees first. *Winter* is the same lake frozen over, seen from the same
place. The two words at the bottom left change it.

- *They are two radio buttons,* so the arrow keys and screen readers work without any help.
- *Only the season being shown is downloaded and run.* The other is fetched when the page has nothing
  else to do, and started when somebody reaches for the toggle. Whichever is not shown is stopped,
  and gives back nearly all of its graphics memory.
- *The lake freezes, or melts, in about a second.* Winter is drawn over summer and is see-through
  where it has not come yet. It closes in from the edges and reaches the boat last, and the angler is
  on the ice where the boat was. Pressed again halfway, it turns round from there.
- *The choice is remembered,* and `?view=winter` in the address opens winter directly. A few lines at
  the top of each page read both before anything is painted, so the wrong one never flashes by.

## How the summer works

**The words come first.** They are ordinary HTML, and the scene starts after they have been
painted. The water is pale and greyish so that they are easy to read: at least 7:1 everywhere,
at all times. A soft paleness sits behind them too, for when a fish swims under, and the fish
keep out from under them if they can.

**There is one lake, on both pages.** The pages are ordinary files, and both work on their own.
Going from one to the other, `js/main.js` fetches the other page and changes only the words. The
boat moves over, and the fish follow it out of the way of the text.

**There are four schools of silver fish.** The largest keeps wheeling about the boat, so the
picture has a middle. The others keep further off, at depths of their own. When the page opens,
the boat is there first, and then the fish rise in a ring that spreads from it.

**The fish** follow three rules about their neighbours: keep a little apart, match
their heading, stay with them. Each group also follows a leader that nobody can see.

- *Senses.* A fish sees its neighbours, except right behind it, and feels those very
  close by on any side, as real ones do with their lateral line.
- *Bodies.* It can only go the way it points and only turn so fast. It swims in short
  bursts with a glide after each, and swimming fast tires it.
- *Alarm.* A splash startles only the fish close to it. Each one that bolts startles
  its neighbours a moment later and a little less, so fright crosses a school as a wave.
- *Walls.* Leaders look about a second ahead and turn before the edge of the picture. A wall
  straight ahead turns a fish to whichever side is nearer, and nobody bolts at one.
- *Company.* Schools of silver fish that meet join up for a while, then part. Different
  kinds steer round each other.

Checking every fish against every other would take about 4 million comparisons a
step, so the water is divided into squares and each fish looks only at its own square
and the eight around it. Half of them look round in one step and half in the next. To
measure the difference:

    node tools/bench.mjs

**The lure** (`js/summer/fishing.js`) is noticed from further away when it moves. A few fish at a
time leave their school, circle it, nose up to it, then nip, refuse or bite. How many
come, how near they dare to go and how soon they bite depend on the kind. If nobody has come by
half time, the nearest fish is sent for, and swims as fast as it must to be there in time.

**The tackle** (`js/summer/fishing.js`) is one chain of weights: rod, line, float and lure. At
each step every point falls and is slowed by air or water. Then two rules are put
right: every link keeps its length, and the rod wants to be straight, more firmly where
it is thicker. Because a link only touches the next one, the whole line can be solved at
once, so it does not stretch. The reel gives out line in a cast and winds it back. Line
on the water slides along itself but not sideways, and the float is held up by the water
it pushes aside. The throw is not drawn: the speed the float needs to come down where you
tapped is worked out, and the angler lets go when it is moving most nearly that way.
What is missing then is added, usually about 3 units a second.

**The angler** (`js/summer/fishing.js`) decides only where the hands go. The arms are two bones
each, and since the three sides of that triangle are known, so is the elbow. A hooked
fish pushes the way it points until it tires; the pull on the rod bends it, moves the
arms and rocks the boat, which water holds back.

**The kinds** are rows in a table at the top of `js/summer/fish.js`: an outline, a pattern, a speed,
and how much they care about each other. Small fish keep clear of the pike, which lurks and then
darts. `NOTES.md` says what each word in the table means.

**Time** moves in fixed steps, 30 a second, and each frame is drawn part of the way
between the last two. So the lake behaves the same on every screen.

**The ripples** follow real water. There, long waves and very short ones travel faster
than the ones about 2 cm long, so a splash does not make one ring: it spreads into a
group of thin ones, the finest at the outside, and the middle goes calm. The speeds
come from gravity and surface tension (the dispersion relation, written out in
`js/summer/ripples.js`). The graphics card adds up 160 wavelengths once, at the start, and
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
(`js/summer/shapes.js`), lit by one sun that also casts their shadows inside the boat. It is a
clinker boat: each plank overlaps the next, and no two are quite the same brown.

## How the winter works

**The snow** (`js/winter/snow.js`) is a grid of how deep it lies. Nothing is painted out: a brush
pushes snow along and to the sides, and what leaves one square is put down in another, so it piles up
along the edges. Where a pile is steeper than snow can stand, it slides. Over a few minutes the wind
drifts it back. Snow under the words cannot be moved, so there is always something pale behind them.

**The ice** (`js/winter/ice.js`, `surface.js`) is one flat picture of cracks and bubbles, looked at
nine times, a little further down each time. A line becomes a sheet hanging in the ice, and a dot a
stack of bubbles. Light gets into the water only where the snow is gone, and the fish like it there.

**The angler** (`js/winter/figure.js`) is the one from the boat, in a woolly hat. Nothing is a recorded
movement. A boot stays where it was put until the body has gone on far enough, and then swings to where
the body will be; it leaves its print where it lands.

- *Tap* and they walk over, set the auger down, turn it until it goes through, and sit down to fish.
- *Drag them,* or use the arrow keys, and they walk where they are led. Enter, or a tap on them,
  drills right there.
- `lake.js` has what they are doing (`act`) and what they will do after it (`plan`). A new wish never
  breaks off a hole halfway: it waits until they are through.
- They walk round the words and round open holes. A hole that is left freezes over in 40 seconds.

## In both

**It stops** when the tab is hidden or the lake is out of view. On a slow machine
summer draws fewer fish, and both draw fewer pixels. With reduced motion it stands still, and
without WebGL2 it is a picture.

**To check it,** this plays ten minutes of random taps in summer, and brushes, walks, drills and fishes
in winter, with no screen, the same way every time. It fails if the line stretches, the float misses, a
hand leaves the rod or the auger, two kinds of fish mix, snow goes missing, or a boot slides (a number
after it plays another game):

    node tools/check.mjs

This one plays the summer at five sizes, and on both pages: how many fish are out of the picture
at once, and how long it takes from a tap to the splash, and from there to a bite:

    node tools/check.mjs screens

This one presses the toggle in 208 awkward rhythms in Chrome, and then looks at the picture to
see that it is the season asked for last:

    node tools/switch.mjs

## Where things are

- `index.html` is the lake; `about.html` is for reading
- `css/site.css`: layout, and every colour the scene uses
- `js/main.js`: shows one season or the other, or a still picture; goes from page to page
- `js/common.js` and `js/mesh.js`: the clock, the layout, WebGL helpers and solid shapes, for both
- `js/summer/`: `lake.js` is where things go, input and keeping up; `fish.js` the kinds of fish and how
  they move; `fishing.js` the tackle, the angler, the cast and the bites; the rest is the drawing
- `js/winter/`: `lake.js` is where things go, input, and what the angler does; `snow.js`, `fish.js` and
  `figure.js` are what their names say; `surface.js` and `ice.js` are the drawing of the ice and snow
- `NOTES.md`: the longer explanations, function by function. They are there and not in the code
  because a comment in a served file is downloaded by everybody
- `tools/onefile.mjs`: puts it all in one file that works offline, to show to somebody
- `img/`: the still pictures, downloaded only when they are needed
- `fonts/`: Piazzolla, cut down to the letters and weights used here (SIL Open Font License, included)

The JavaScript is 53 KB as it is sent for the summer, comments included, and 42 KB more for the
winter. If it grows, move words to `NOTES.md` before making the code any shorter.
