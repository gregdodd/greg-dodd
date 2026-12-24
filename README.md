# README

Greg Dodd's personal website. Plain HTML, CSS and JavaScript: no libraries, no
build step. The files here are the files that get served.

To preview it, serve this folder and open the address it prints:

    python3 -m http.server

(Opening `index.html` straight from disk shows a still picture instead of the
moving scene, because browsers do not load JavaScript modules from `file://`.)

## One lake, seen in two ways

*From above* is what everyone sees first. *In 3D* is the same lake cut out as a block, with the
fish under the boat, and it can be turned. The two words at the bottom left change it.

- *They are two radio buttons,* so the arrow keys and screen readers work without any help.
- *Only the view being shown is downloaded and run.* The other is fetched when the page has nothing
  else to do, and started when somebody reaches for the toggle. Whichever is not shown is stopped,
  and gives back nearly all of its graphics memory.
- *The change is one movement.* The boat stays where it is, the water around it fades, and the block
  tilts down from straight overhead. The old view stays until the new one has drawn a frame.
- *The choice is remembered,* and `?view=3d` in the address opens the block directly. A few lines at
  the top of each page read both before anything is painted, so the wrong one never flashes by.

The boat, the angler, the tackle, the bites and the ripples are the same code in both views.
The fish and the drawing are not. The block bends light as water does (Snell's law), so a fish
near the edge is seen twice, through the top and through the side.

## How the lake works

**The words come first.** They are ordinary HTML, and the scene starts after they have been
painted. The water is pale and greyish so that they are easy to read: at least 7:1 everywhere,
at all times. A soft paleness sits behind them too, for when a fish swims under, and the fish
keep out from under them if they can.

**There is one lake, on both pages.** The pages are ordinary files, and both work on their own.
Going from one to the other, `js/main.js` fetches the other page and changes only the words. The
boat moves over, and the fish follow it out of the way of the text.

**From above there are four schools of silver fish.** The largest keeps wheeling about the boat, so the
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

**The lure** (`js/fishing.js`) is noticed from further away when it moves. A few fish at a
time leave their school, circle it, nose up to it, then nip, refuse or bite. How many
come, how near they dare to go and how soon they bite depend on the kind. If nobody has come by
half time, the nearest fish is sent for, and swims as fast as it must to be there in time.

**The tackle** (`js/fishing.js`) is one chain of weights: rod, line, float and lure. At
each step every point falls and is slowed by air or water. Then two rules are put
right: every link keeps its length, and the rod wants to be straight, more firmly where
it is thicker. Because a link only touches the next one, the whole line can be solved at
once, so it does not stretch. The reel gives out line in a cast and winds it back. Line
on the water slides along itself but not sideways, and the float is held up by the water
it pushes aside. The throw is not drawn: the speed the float needs to come down where you
tapped is worked out, and the angler lets go when it is moving most nearly that way.
What is missing then is added, usually about 3 units a second.

**The angler** (`js/fishing.js`) decides only where the hands go. The arms are two bones
each, and since the three sides of that triangle are known, so is the elbow. A hooked
fish pushes the way it points until it tires; the pull on the rod bends it, moves the
arms and rocks the boat, which water holds back.

**To check all that,** this plays ten minutes of random taps in each view, with no screen, the same way
every time, and fails if the line stretches, the float misses, a hand leaves the rod,
two kinds of fish mix or one leaves the block (a number after it plays another game):

    node tools/check.mjs

And this one plays the page at five sizes, and both pages: how many fish are out of the picture
at once, and how long it takes from a tap to the splash, and from there to a bite:

    node tools/check.mjs screens

This one presses the toggle in 208 awkward rhythms in Chrome, and then looks at the picture to
see that it is the view asked for last:

    node tools/switch.mjs

**The kinds** are rows in a table at the top of `js/above/fish.js`: an outline, a pattern, a speed,
and how much they care about each other. Small fish keep clear of the pike, which lurks and then
darts. `NOTES.md` says what each word in the table means.

**Time** moves in fixed steps, 30 a second, and each frame is drawn part of the way
between the last two. So the lake behaves the same on every screen.

**The ripples** follow real water. There, long waves and very short ones travel faster
than the ones about 2 cm long, so a splash does not make one ring: it spreads into a
group of thin ones, the finest at the outside, and the middle goes calm. The speeds
come from gravity and surface tension (the dispersion relation, written out in
`js/common.js`). The graphics card adds up 160 wavelengths once, at the start, and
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
- `js/main.js`: shows one view or the other, or a still picture; goes from page to page
- `js/common.js`: the clock, WebGL helpers and the ripples, for both views
- `js/fishing.js`: the tackle, the angler, the cast and the bites, for both views; no drawing
- `js/shapes.js`: the solid shapes of the boat, the angler and the tackle
- `js/above/` and `js/block/`: the two views. In each, `lake.js` is where things go, input and
  keeping up; `fish.js` is the kinds of fish and how they move; `drawing.js` is the drawing
- `NOTES.md`: the longer explanations, function by function. They are there and not in the code
  because a comment in a served file is downloaded by everybody
- `tools/onefile.mjs`: puts it all in one file that works offline, to show to somebody
- `img/`: the still pictures, downloaded only when they are needed
- `fonts/`: Piazzolla, cut down to the letters and weights used here (SIL Open Font License, included)

The JavaScript is 52 KB as it is sent for the first view, comments included, and 28 KB more for the
other. If it grows, move words to `NOTES.md` before making the code any shorter.
