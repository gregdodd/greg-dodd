# Notes on the code

The longer explanations, kept here so that every visitor does not have to download them.
Each belongs to the function named above it. The README has the overall picture. `js/winter/`
is explained in the files themselves: it is only downloaded on its way to being seen.

## js/main.js

**show, change**

- `wanted` is what was asked for last and `shown` is what is on the screen. However often it is asked, one change is finished before the next begins, and only the last one asked for matters.
- Nothing is taken away until the other has drawn its first frame. If the other cannot be fetched, the toggle goes back to where it was.
- `start` and `stop` run a view; `rest` also lets go of its large pictures on the graphics card and makes its canvas one pixel. Its fish stay as they are, so coming back is quick.
- Between the seasons there is one movement, `winter.freeze()`, which goes whichever way is wanted at that moment, and turns round if that changes. It must answer in every case, or the change never ends: also when the graphics card is lost, or reduced motion is turned on, halfway.
- While it freezes, summer stands still under it. While it melts, summer runs again.

**popstate**

- Changing the view replaces the address, so it does not fill up the Back button. Turning a page adds to it.

## js/common.js

- `Clock` runs whichever view is shown. Fixed steps, with a frame drawn part of the way between the last two; one motionless picture with reduced motion.
- `room` says where the lake is on a page and where in it the angler stays. Both seasons use it, so the boat and the stool are in the same place.

## js/summer/ripples.js

- `Ripples` makes the table of how a splash spreads, once, and adds up the touches: the slope, and how it gathers the light.

## js/summer/fish.js

**The kinds**

Sizes are in world units (the boat is 3.3 long) and speeds in units a second.

- `outline`: [how far along from nose (0) to tail (1), half the width there]
- `fins`: triangles on one side, as [along, out] pairs; the other side is mirrored
- `most, few`: how many at the very most, and at least
- `crowd`: how many to a square unit of water, for the kinds that fill it
- `shares`: how they are split into groups, each with its own leader
- `room`: how close another fish can come before it is too close
- `apart, match, together`: the three flocking rules, as strengths
- `trail`: how long a ribbon the group strings out into behind its leader
- `pace`: its usual speed, and `veer` how sharply its leader wanders
- `margin`: how far its leader keeps from the edges
- `stray`: how much it weaves
- `grip`: the hardest it can turn or brake
- `beat`: how fast the tail works: idling, and for each unit of speed
- `sway`: how far the tail swings, and `flap` how far the wings do
- `clear`: how far smaller fish keep away from it, and `alarm` how much it frightens them
- `nimble`: how fast it can turn, in radians a second
- `shy`: how near a splash has to be to startle it, compared with a silver
- `notice`: how far away a lure catches its eye, and `party` how many come to look at once
- `close`: how near to the lure they stay while they make up their minds
- `bold`: how soon they bite, once they are looking
- `depth`: 0 is just under the surface, 1 is where it nearly fades from sight
- `bite`: how hard it pulls on a hook, and `weight` how heavy it is there
- `lift`: how much larger it looks once it is lifted out
- `pattern`: 0 plain, 1 bars, 2 patches, 3 spots, 4 flecks
- `layers`: a depth for each group, instead of one for the kind; more than 1 is deeper still
- `needs`: the least water, in square units, for there to be any at all

**At the top**

- `TRAIL`: points kept for each trail; a power of two, so that it can wrap with &
- `STRIKING`: a guest that has made up its mind
- `FEEL`: how far the lateral line can feel a neighbour
- `GAP`: between points on a leader's trail
- `TIGHT`: closer than this, small fish are simply moved apart
- The main event: one great school that wheels about the boat, and two smaller ones further off.
- What the big ones have in common, and the small ones. Each kind below adds to that or changes it.
- Math.hypot is slower, and leaves a little memory behind each time it is called.
- square: the size of a grid square. Infinity puts every fish in one, to compare the cost.

**Flock.constructor**

- `live`: how many of each are in the water
- `wanted`: and how many there should be
- One flat array for each property, not one object for each fish: the numbers sit side by side in memory, and nothing is created while the fish swim.
- `since.fill(9)`: since each was last startled
- `breath.fill(1)`: what it has left for swimming fast
- `beating`: or gliding
- `guest`: come to look at the lure: Visitors steers it
- `turns`: odd or even, for taking turns in think()
- `out`: what wall() answers
- `lag[i]`: how far back along the trail it keeps

**Flock.wall**

- The words are near an edge of the picture, so the way out is always toward the middle.

**Flock.recruit**

- Before anyone is watching: down in the deep, to rise in a ring that spreads from the boat.

**Flock.lead**

- The great school keeps near the boat. That is what makes a middle for the picture.
- Look a little way ahead, so as to turn before the edge and not at it.
- Groups give each other room, so that each kind can be seen for itself. But schools of silver like company: see meet().
- A school is long, and its leader may be far from most of it. So look at the fish themselves, and lead this group round any crowd of another kind.

**Flock.divide**

- Give a fish a group to follow, from the nearest place on that group's trail.

**Flock.think**

- Alarm goes from fish to fish, each a moment after the last and a little less sure, so it runs through the school as a wave. One that has just bolted is not startled again.
- Nobody reacts at once. Half the fish look round in one step and half in the next, which is quicker than any real fish, and halves the work.
- Squares in a row are next to each other in `order`, so three can be read in one go.
- Fish at different depths can pass closer.
- Another kind of small fish gets a wider berth, so that schools slide past each other.
- `if (!own) continue`: only follow your own kind
- It cannot see what is right behind it, though it can feel what is close.
- One that has got ahead eases off and waits, rather than turning back into the rest.

**Flock.keepClear**

- Big fish are few, so each looks for the small ones near it, not the other way round.
- Push fish out of a long, round-ended shape. `who` is the kind doing the pushing: its own kind is left alone. Only the squares it could reach are searched.

**Flock.startle**

- Nobody bolts at a wall: turn whichever part of the way would lead into one.
- Something hits the water. Only those close to it are startled by it. The rest learn from them.

**Flock.scare**

- A hooked fish, thrashing. It alarms whoever is near, and its school moves off.

**Flock.hunt**

- It hangs about, lines up on the nearest silver, darts, and always misses.
- Wherever it ended up is where it lurks next.

**Flock.move**

- A few quick beats of the tail, then a glide until it has slowed down.
- A wall straight ahead pushes back without turning anyone, so turn to whichever side is nearer.
- The body sets the limits. A fish can only go the way it points, so a push to one side turns it, as fast as it is able, and a push from ahead or behind slows or hurries it.
- `turn[i]`: it takes a moment to curl
- half and reach: how long and how wide a berth the small fish give it.

**Giant.be**

- Set off from an edge, past the boat on the side where the fish are, and never straight under it.

**Giant.rise**

- Never the same one twice running.

**Giant.step**

- `next`: plus the half minute it takes to cross
- `SEATS`: how many can be looking at once
- `NOSE_AT`: from the middle of a fish to its mouth, as a part of its length

**Visitors.constructor**

- `trust`: how near it is to biting, from 0 to 1
- `time`: left in this mood
- `side`: which way round it circles
- `sent`: whether it was picked to be there in time
- `by`: when somebody has to have bitten
- `nosing`: how many are right up to it
- `nips`: how many have touched it in this step

**Visitors.begin**

- The lure has landed. by: how long until something should bite.
- `look`: let them get over the splash first

**Visitors.leave**

- One step. Returns the fish that has just taken the lure, or -1.

**Visitors.invite**

- If nobody has come by half time, whoever is nearest will do.
- The more the lure moves, the further away it is noticed, and the likelier they are to come.
- Bold kinds and silvers come as a party, so look for another at once.
- What one visitor does next. True if it has the lure in its mouth.

**Visitors.visit**

- The one that was sent for swims as fast as it must to be there in time.
- Startled: it goes, and may be back.
- `let toward`: how fast to go to it, and round it
- Kept waiting long enough, one of them makes a dash for it.
- One or two at a time go right up to it. The others wait their turn.
- `if (random() < 0.3 + kind.bold) this.nips++`: a nip, to see what it is
- `if (time[n] < 0) this.leave(n)`: a miss

**At the top**

- Everything that lives in the lake, and how it moves. Nothing is drawn here, so tools/check.mjs can run it on its own. The README explains the rules.

**Flock.resize**

- The water they may use: its middle, and half its width and height. share: fewer fish, for a slow machine.

**Flock.scatter**

- Put every group somewhere, strung out along a path its leader has really swum.

**Flock.meet**

- Two schools of silver that come near each other join, swim side by side for a while, and part again. Sets meetX and meetZ, the way to steer, and returns how much to hurry.

**Flock.sort**

- A counting sort. Afterwards the fish in square c are order[starts[c]] up to, but not including, order[starts[c + 1]].

## js/summer/fishing.js

**At the top**

- `HANG`: from the tip of the rod to the float, ready to cast
- `LEADER`: from the float to the lure
- `HANDLE`: the stiff part, between those two
- `ROD`: points on the rod, from the tip down; the last two are held in the hands
- `MOST`: points on the line, with the lure and the float
- The fishing: the angler, the tackle they hold, and what they try to do with it. The README explains the physics. One unit is about a metre, and y is the height above the water.
- `GRIP`: where the bending starts
- `LENGTH`: the whole rod
- `FLIGHT`: how much the air, and the line it pulls, slow the float: a part of its speed each second

**Tackle.constructor**

- `p`: where each point is
- `was`: where it was one step ago, for drawing in between
- `old`: one substep ago
- `for (let i`: thin at the tip
- `count`: points on the line in use
- `freed`: how fast the spool is turning as line runs off it
- `tension`: the pull on the line at the rod tip
- `load`: the pull of everything on the hands
- `pull`: of a fish on the lure
- `splash`: how hard the float has just hit the water
- `landed`: points of the line that have just touched down
- `grip`: where the hands want the two held points

**Tackle.chain**

- `links`: not the handle

**Tackle.put**

- Point the rod from some place, in some direction, as if it had always been there.

**Tackle.lay**

- Lay the line from the rod to a place on the water, with some to spare.
- Short links look best, but there are only so many points. Only before a cast, with hardly any line out.

**Tackle.aim**

- Work out how fast the float must leave to come down at a place after some time. A thing thrown through air that slows it keeps a fixed part of its speed each substep. Add those parts up, and the answer is exact. Returns how far that is from how fast it is going now.
- `let along`: how far it goes, for each unit of speed

**Tackle.release**

- `lightness[FLOAT]`: the line follows it. What that costs is part of FLIGHT.

**Tackle.step**

- winding: how fast the reel takes line in. spare: the least line to leave out.
- Once more or twice, if the line has just been thrown into folds.
- The bend of the rod presses on the hands too, sideways: follow the line instead of the rod.

**Tackle.drift**

- Lying on the water. It slides easily along its own length, but not sideways.
- `v[k + 1]`: the surface clings to it a little
- `shaft`: and the line rubbing through the rings slows it
- The float is pushed up by the water it pushes aside, until it is all under.
- Water holds it back, and much more so the faster it goes.
- The lure sinks slowly, and goes where a fish takes it.

**Tackle.spool**

- It runs off freely, and the spool turns a little faster than it needs to.
- `break`: at most one each substep

**Tackle.straighten**

- The rod: each point would like to be midway between its neighbours. How firmly depends on how thick the rod is there, so it bends most near the tip.
- `a`: toward the tip
- The butt is further away than the others, so use a point one link down the handle.

**Tackle.join**

- Every link at its own length, all of them at once.
- `let before`: what the row above leaves behind
- `worst`: how far a link was from its length
- How much moving this link's ends moves the link before it.
- What this row passes to the next needs the next link's direction, so finish it there.

**Tackle.follow**

- Last, go along the line once more and draw in whatever is still too far away.
- Nothing holds back a float in the air: the reel gives whatever is missing.

**Tackle.draw**

- The surface holds up the line. Close to the float it may be drawn under.

**Tackle.holdUp**

- See what has just landed, and find out how fast it all went.

**Tackle.float**

- Ways to hold the rod, seen from the shoulders: how far forward, to the right and up the hands are, how high the rod points (more than a quarter turn is behind), and how far its swing leans over.
- Everything that is drawn part of the way between two steps, as one list of numbers.
- A rod is not a bell: the points on it lose some of their speed past one another.
- And a line is not a chain: it would rather curve than fold.
- Most of its speed goes into the splash.
- `SEAT`: on the middle bench, in the boat
- `BODY`: which way the shoulders face
- `HEAD, LEGS`: and the hat, which leads, and the legs, which follow
- `LEAN, SWAY`: the upper body, forward and to the right
- `CRANK`: how far round the handle of the reel is
- `WINDING`: whether the left hand is on it

**Angler.constructor**

- `rock`: away from rest, and how fast
- `face`: where they want to face
- `look`: and look
- `aim`: the rod, to the right of the shoulders
- `spin`: how fast the shoulders are turning
- `jerk`: a twitch of the rod
- `heave`: the weight moving forward
- `give`: how far a pull has bent the arms

**Angler.change**

- Move to another way of holding the rod. curve: 0 starts and stops gently, 1 is a throw.
- Where the boat is when nothing is pulling it: drifting a little about its home.

**Angler.settle**

- One step. load: what the tackle pulls on the hands with. winding: how fast line is coming in.

**Angler.step**

- The boat: pushed by the pull on the rod and by the weight moving about in it, held back by the water. Along the boat and across it are different: it rolls far more than it pitches.
- The shoulders turn like something heavy on a spring. The hat gets there first and the legs last, which is how people turn round.
- The weight goes back with the rod, forward with the throw, and back again against a fish.

**Angler.grasp**

- `y`: breathing
- The hands are in the middle of the handle, and the butt sticks out behind.

**Angler.bearing**

- The solid parts, in order. Those with a number after them have a left one too, or a second bone.
- `HANDS`: how far up the handle the right and the left hand are
- Where every solid part is, as a matrix each, for a moment between two steps.

**Rig.constructor**

- `hand`: the two hands, where the arms have put them

**Rig.set**

- Leaning slides the top of the body over, and leaves the seat where it is.
- The arms reach for the handle, and the elbows hang down and out. The left hand winds.
- If a hand cannot reach its place, it slides down the cork until it can.
- The legs: feet on the floor, as far out as the sides of the boat allow.
- `turn`: seen from the boat
- `k`: the float
- In the water it stands up, pulled over a little by the line. In the air it follows the line.

**Rig.limb**

- `WAKE`: how far something is pulled between one touch on the water and the next
- Two bones from one point to another. The three points make a triangle whose sides are all known, so the joint can only be in one place, once it is clear which way it bends (p).
- `CLOSEST`: nearer than this cannot be cast to
- view: what is on screen. water: something with touch(), for the ripples.

**Cast.constructor**

- `mark`: where the float is meant to land
- `wind`: how fast the reel is being turned
- `spare`: and how much line to stop at
- `needed`: how far the float is from the speed it should leave at
- `again`: whether this is a second try at a throw
- `twitch`: until the next one
- `owed`: how far the fish has been pulled since it last touched the water
- `run`: what the fish is trying to do

**Cast.anywhere**

- Down and to the left, or only to the left if that is not water.

**Cast.settle**

- The line is already out, at this place, and nothing is moving.
- The boat's home has moved, so take the line with it.

**Cast.letFly**

- In the throw, the moment to let go is when the float is already moving most nearly as it should. A higher or a flatter arc gets there too, so try a few and take the easiest.
- That was no good. Swing it back and throw again, as anyone would.

**Cast.play**

- `case 'rest':`: the float hangs from the rod
- `case 'lift':`: wind in, and turn to face it
- `break`: see letFly()
- It is down. Feel for it, and wait.
- `least`: do not bring it all the way in

**Cast.wait**

- Take up most of the slack, and leave a little lying on the water.
- A nip, felt in the fingers and seen in the float.

**Cast.strike**

- `water.touch(this.float.x, this.float.z, this`: the float goes under with a plop

**Cast.fight**

- It runs, shakes its head from side to side, and tires.
- `angler.wantAim`: lean the rod away from where it is going
- `tackle.hold`: the clutch, tightened as it tires Let it run. When it slackens, wind; the further out it is, the faster.

**Cast.swim**

- The fish on the hook: it pushes the way it points, and the line pulls it by the mouth.
- A tired fish is turned by the line until it comes in head first.

**Cast.touch**

- And anything pulled through the surface leaves many small touches behind it, each when it was there. Together they make its wake: a V, because it outruns its own ripples.
- The line coming down. Very faint.
- Bobbing makes rings of its own.
- Close to the surface, its tail breaks through.

**Rig.bone**

- Something long: its own y runs along (dx, dy, dz), and its x faces as nearly (px, py, pz) as it can.

**Cast.aim**

- Aim at a place. If it is too close to the boat, land just beyond the rod.

## js/summer/drawing.js

**At the top**

- All the drawing, in plain WebGL2: helpers first, then the water, the ripples, the fish and the boat.
- Compiles in the background. Wait for `ready` before drawing with it.

**ready**

- Asking about a shader too early makes the page wait for it, so ask only whether it is done.
- A texture that can be drawn into.

**Target.constructor**

- `gl.activeTexture(gl.TEXTURE7)`: a slot nothing else uses
- Send the drawing that follows here.

**Target.remove**

- `vec4 look`: how strong the shadows and the grain are; opacity of the giant
- `vec4 bob`: the float: x, z, height above the water
- `vec4 view`: half the width and height of the water; time; size of a grain
- Positions are in world units, with x to the right, z down the screen and y toward the eye.
- One triangle that covers the whole picture. Needs no vertices of its own.
- What each needs to know about this moment: how big the water is, where the boat and the float are, and all the colours. It is sent to the graphics card once a frame, as one block, instead of separately to each shader.
- `vec4 light, shade`: the last number: how strong the light lines are, and the shade beside a ripple
- `sampler2D ripples`: slope across, slope down, focus
- With a little perspective: higher things are nearer the eye, so larger.
- Colours are written in CSS as #rrggbb.

**Frame.constructor**

- css looks up one of the custom properties in site.css.

**Water.constructor**

- Two soft shadows, down and to the right: the boat's, and the float's while it is in the air.
- The side of a wave that faces the sun, at the top left, is brighter too.
- Grain, which also hides the steps between one colour and the next.
- width and height are in CSS pixels.

**Water.draw**

- `LIFE`: and for how long, in seconds
- `REACH`: how far from a splash the table goes, in world units
- `WIDE`: places in the table
- `TALL`: moments
- `MOST`: touches at once

**Ripples.constructor**

- Bessel functions J0 and J1: what a wave spreading out in a circle looks like from its centre.
- The float is round and small, so it makes few waves much shorter than itself. The shortest also die first.
- `answer`: how it slopes, and how it gathers light
- `layout(location`: x, z, age, strength
- `from`: no wave has got further than this
- Fill in the table, a strip at a time so as not to hold up the page.

**Ripples.prepare**

- width and height: how many pixels to draw the ripples with.

**Ripples.draw**

- `EACH_FISH`: numbers for one

**outline**

- Triangles for one kind. Each corner is: how far along, how far out, which side, and whether it is fin.
- The last point on the spine is pulled in, which makes the fork of the tail.

**FishPicture.constructor**

- The deeper it is, the more water there is in front of it.
- `vec3 at`: along, out, fin
- `vec4 gait`: sway, flap, whether this is a shadow, pattern
- `vec3 more`: how light or dark a one it is, how hard it is swimming, and how far it has risen
- A wing raised or lowered looks narrower from above.
- The surface bends what is under it.
- Which flank is toward the light, which is at the top left.
- `if (pattern == 1)`: bars
- `if (pattern == 2)`: patches
- `if (pattern == 3)`: spots
- `if (pattern == 4)`: flecks
- A plain fish turns gold on the hook. The others are bright enough.
- The fish are kept in order of kind, so each kind starts part of the way into the buffer.

**FishPicture.colour**

- Where everyone is now: part of the way from the last step to this one.

**FishPicture.place**

- `n[o + 6]`: a fish can only bend so far

**GiantShadow.constructor**

- `vec4 place`: x, z, heading, length
- `vec4 gait`: time, turn, which sort, speed of the beat
- `q`: 0 at the nose, 1 at the tail
- A rounded bar from a to b, ra thick at one end and rb at the other.
- Two shapes joined, with the corner between them filled.
- Wings that rise and fall, so the span changes a little; two horns; a tail like a whip.
- Deeper means softer.

**GiantShadow.draw**

- The sun only has to shade the boat and whoever is in it: shadows on the water are drawn by the water. So the sun sees a small square around the boat, along fixed directions.
- `STRAND`: numbers for each corner of those: place, half its width, how far along, side
- `ROD_POINTS`: points on the rod that are drawn, from the tip to the cork
- `FINE`: curves drawn between two points of the line or the rod
- `layout(location`: paint, part, tone

**Boat.constructor**

- `more`: how much grain it has, and how high it is
- `vec3 below`: light that comes back up off the water
- The grain of the wood runs along the boat. It is faint, and goes before it could flicker.
- The rod and the line are ribbons that always face the eye.
- A rod is round: light along one side of it, with a few dark bindings where the rings are.

**Boat.colour**

- What the sun can see. Do this before drawing anything to the screen.

**Boat.castShadows**

- thin: the least half width that can be seen, in world units.

**Boat.draw**

- Shadows on the water first, so that the boat covers them.

**Boat.wind**

- A ribbon through the points of the tackle from one to another, smoothed (Catmull-Rom) so that the links cannot be told apart. The line goes TIP, count - 1, ... FLOAT; the rod the other way. Returns where in the buffer it is.
- `line`: points between the tip and the last one on the line are not in use

**Shader.finish**

- Look up where each uniform lives, and point each texture at its own slot.

**Ripples.touch**

- Something touches the water at a point, at some time. A whole float landing has strength 1.

**FishPicture.draw**

- Each one is a soft shadow: how far a point is from the body, and so how dark it is there.

## js/summer/lake.js

**mountScene**

- Another page: the same lake, with the boat and the fish making room for its words.
- The water answers the finger at once; the angler needs a moment.
- Start moving, if there is anyone to see it. Nothing runs while the scene is hidden.
- One motionless picture: the line already out, the school mid-turn, the rings spreading.
- If frames keep coming slowly, draw fewer fish and then fewer pixels. Stop if it does not help. One late frame means nothing, so this looks at what two thirds of them manage, and not at the first few, when everything is still being set up.
- To another page the boat goes under its own way, and takes the line with it.
- `dest`: where the boat is on its way to
- `halfW: 20, halfH: 12.5`: visible water, in world units
- `px: 36`: pixels to a unit
- `home: { x: 0, z: 0 }`: where the boat stays
- Is this open water: in the picture, and not under any words?
- Everything on the graphics card. If the card forgets it all, this is simply made again.
- `let sharpness`: the most pixels to draw for each CSS pixel, across
- `let share`: of the fish
- `fine`: the thinnest rings need this many pixels
- `let moved`: since the slow part of the water was last drawn
- `blend`: part of the way between the last two steps
- `picture.ripples.clear()`: of the rings from the last time this was drawn
- Let the fish find each other before anyone is watching, a little at a time so as not to hold up the page.
- `e.preventDefault()`: which asks for it back
- Draw once before fading in, so that the fade does not start from an empty black canvas.
- A way in for tests, and for anyone curious enough to open the console.

**At the top**

- How many pixels to a unit of the lake. The boat is a little over three units long.
- A small boat on a big lake, seen from straight above. Tap and it casts there. The world moves in fixed steps, thirty a second, however fast the screen is. Each frame takes the steps that are due, then draws a moment between the last two. So it behaves the same everywhere, and still looks smooth.

**room**

- Which part of the picture is open water, in pixels, and where in it the boat stays. On the About page the words have the left half to themselves, or on a narrow screen all but the top.

## js/summer/shapes.js

**At the top**

- Builds the boat, the angler and the tackle out of triangles, once. Everything faces along +x. Each corner is nine numbers: a place, the way it faces, a paint, its part, and how light it is.
- A smooth line through some [x, y] points (Catmull-Rom), as count + 1 new points.

**Mesh.sheet**

- A sheet of points in rows, with neighbours joined up. round: each row is a closed ring. solid: a closed shape, lit from outside; otherwise it is lit from above. tone: how light, as a number or worked out for each point.
- Light each point by the average of the faces that meet there, which makes edges round.

**Mesh.ring**

- A rounded rod from one point to another, as thick as `r` at each place along it.

**Mesh.limb**

- A flat board with softened edges: its outline as [x, z] points, its top at y.

**Mesh.board**

- Corners rounded off: a rectangle from (x0, z0) to (x1, z1), as points for a board.

**slab**

- The parts, in the order that Rig in fishing.js places them.

**skin**

- A point on the inside of the hull. s: 0 at the rim, 1 down where the floor begins.
- It gets darker toward the bottom, where less of the sky can be seen.
- No two boards are cut from the same tree. The same ones every time, though.

**boat**

- Three benches, of two boards each, resting on a ledge along either side.
- The transom, which closes the stern: a thick board with a softly arched top.
- Clinker planks. Each one overlaps the next, which leaves a narrow step that catches the light.
- The outside, which is hardly seen from here, and the rail along the top.
- Two knees hold it to the sides, and a breasthook holds the sides together at the bow.
- `m.board(slab(BOW - 0.07, -0.032, BOW + 0.055`: the stem

**angler**

- The jacket: wide at the shoulders, with soft folds that run down and in to the waist.
- `m.ring(0.088, 0.034, [0, 0.545, 0], JACKET`: the collar
- `m.turned([[0.054, 0.25], [0.061, 0.255], [0.`: the cuff

**tackle**

- Cork rings, a dark butt, and a small reel. Its x points down, so the reel sits at -x.
- The lure: a little painted fish with a hook under it. It hangs by the nose, so its y points up the line.
