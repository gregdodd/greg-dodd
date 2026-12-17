// The kinds of fish: how each is shaped, how it moves, and how it behaves.
// Sizes are in world units (the boat is 3.3 long) and speeds in units a second.
//
//   outline   [how far along from nose (0) to tail (1), half the width there]
//   fins      triangles on one side, as [along, out] pairs; the other side is mirrored
//   most, few how many at the very most, and at least
//   crowd     how many to a square unit of water, for the kinds that fill it
//   shares    how they are split into groups, each with its own leader
//   room      how close another fish can come before it is too close
//   apart, match, together   the three flocking rules, as strengths
//   trail     how long a ribbon the group strings out into behind its leader
//   pace      its usual speed, and `veer` how sharply its leader wanders
//   margin    how far its leader keeps from the edges
//   stray     how much it weaves
//   grip      the hardest it can turn or brake
//   beat      how fast the tail works: idling, and for each unit of speed
//   sway      how far the tail swings, and `flap` how far the wings do
//   clear     how far smaller fish keep away from it, and `alarm` how much it frightens them
//   nimble    how fast it can turn, in radians a second
//   shy       how near a splash has to be to startle it, compared with a silver
//   notice    how far away a lure catches its eye, and `party` how many come to look at once
//   close     how near to the lure they stay while they make up their minds
//   bold      how soon they bite, once they are looking
//   depth     0 is just under the surface, 1 is where it nearly fades from sight
//   bite      how hard it pulls on a hook, and `weight` how heavy it is there
//   lift      how much larger it looks once it is lifted out
//   pattern   0 plain, 1 bars, 2 patches, 3 spots, 4 flecks

export const KINDS = [
  {
    name: 'ray', most: 1, few: 1, shares: [1], size: [2.1, 2.1], pace: 0.75, veer: 0.3, margin: 1.5,
    room: 0, apart: 0, match: 0, together: 0, trail: 1, stray: 0.05, grip: 1.6, depth: [0.85, 0.95],
    beat: [0.9, 1.5], sway: 0.05, flap: 0.2, clear: 1.2, push: 5, alarm: 0, bite: 0, weight: 0, lift: 0, pattern: 3,
    smooth: 30, fork: 0,
    nimble: 0.9, shy: 0, notice: 0, party: 0, close: 0, bold: 0,
    outline: [[0, 0.01], [0.04, 0.1], [0.12, 0.23], [0.21, 0.35], [0.28, 0.4], [0.34, 0.36], [0.42, 0.22], [0.48, 0.1], [0.53, 0.035], [0.62, 0.014], [0.8, 0.01], [1, 0.003]],
    fins: [[0.45, 0.1, 0.56, 0.085, 0.5, 0.02]],
  },
  {
    name: 'pike', most: 1, few: 1, shares: [1], size: [2.5, 2.5], pace: 0.32, veer: 0.5, margin: 2,
    room: 0, apart: 0, match: 0, together: 0, trail: 1, stray: 0.1, grip: 2, depth: [0.35, 0.45],
    beat: [1, 3.4], sway: 0.06, flap: 0, clear: 2.3, push: 11, alarm: 0.25, bite: 7, weight: 0.9, lift: 0, pattern: 4,
    smooth: 30, fork: 0.05,
    nimble: 1.5, shy: 0.2, notice: 8, party: 1, close: 2.4, bold: 0.5,
    outline: [[0, 0.003], [0.025, 0.016], [0.07, 0.021], [0.13, 0.026], [0.2, 0.042], [0.34, 0.052], [0.55, 0.05], [0.72, 0.038], [0.84, 0.02], [0.9, 0.018], [1, 0.062]],
    fins: [[0.24, 0.035, 0.3, 0.03, 0.335, 0.085], [0.55, 0.04, 0.6, 0.035, 0.625, 0.075], [0.73, 0.02, 0.83, 0.015, 0.83, 0.065]],
  },
  {
    name: 'koi', most: 3, few: 2, crowd: 0.003, shares: [0.34, 0.33, 0.33], size: [1.3, 1.65], pace: 0.6, veer: 0.6, margin: 2.5,
    room: 0, apart: 0, match: 0, together: 0, trail: 1, stray: 0.2, grip: 2.2, depth: [0, 0.1],
    beat: [1.6, 4.2], sway: 0.1, flap: 0, clear: 0.9, push: 7, alarm: 0, bite: 5.5, weight: 0.7, lift: 0, pattern: 2,
    smooth: 30, fork: 0.16,
    nimble: 1.7, shy: 0, notice: 9, party: 2, close: 0.75, bold: 0.3,
    outline: [[0, 0.004], [0.02, 0.042], [0.07, 0.074], [0.16, 0.1], [0.3, 0.108], [0.46, 0.088], [0.6, 0.054], [0.69, 0.03], [0.77, 0.042], [0.88, 0.092], [1, 0.125]],
    fins: [[0.2, 0.09, 0.3, 0.1, 0.37, 0.215], [0.2, 0.09, 0.28, 0.21, 0.37, 0.215], [0.5, 0.07, 0.56, 0.06, 0.62, 0.13]],
  },
  {
    name: 'perch', most: 15, few: 8, crowd: 0.015, shares: [0.54, 0.46], size: [0.74, 0.98], pace: 1.05, veer: 0.8, margin: 3,
    room: 0.95, apart: 7, match: 1.6, together: 0.5, trail: 7, stray: 0.35, grip: 5, depth: [0.05, 0.25],
    beat: [3, 4.4], sway: 0.075, flap: 0, clear: 0.75, push: 6, alarm: 0, bite: 4.2, weight: 0.28, lift: 0.1, pattern: 1,
    smooth: 18, fork: 0.07,
    nimble: 4, shy: 0.45, notice: 7.5, party: 4, close: 0.7, bold: 0.55,
    outline: [[0, 0.012], [0.06, 0.06], [0.16, 0.108], [0.32, 0.13], [0.5, 0.108], [0.66, 0.066], [0.79, 0.032], [0.86, 0.034], [1, 0.108]],
    fins: [[0.26, 0.11, 0.34, 0.11, 0.4, 0.2], [0.56, 0.08, 0.63, 0.065, 0.67, 0.13]],
  },
  {
    name: 'ember', most: 260, few: 60, crowd: 0.2, shares: [1], size: [0.19, 0.28], pace: 1.75, veer: 1.1, margin: 3.5,
    room: 0.3, apart: 15, match: 3.6, together: 0.7, trail: 9, stray: 0.9, grip: 12, depth: [0, 0.5],
    beat: [7, 5], sway: 0.08, flap: 0, clear: 0, push: 0, alarm: 0, bite: 1.4, weight: 0.03, lift: 0.42, pattern: 0,
    smooth: 0, fork: 0.1,
    nimble: 8, shy: 1.5, notice: 4, party: 2, close: 1, bold: 0.12,
    outline: [[0, 0.02], [0.1, 0.1], [0.28, 0.15], [0.5, 0.11], [0.74, 0.03], [1, 0.13]],
    fins: [],
  },
  {
    // The main event: big schools, always moving.
    name: 'silver', most: 2100, few: 450, crowd: 1.65, shares: [0.35, 0.27, 0.22, 0.16], size: [0.3, 0.44], pace: 1.55, veer: 0.75, margin: 3.6,
    room: 0.45, apart: 15, match: 3.6, together: 0.35, trail: 34, stray: 0.75, grip: 9, depth: [0, 1],
    beat: [5, 4.6], sway: 0.075, flap: 0, clear: 0, push: 0, alarm: 0, bite: 3, weight: 0.12, lift: 0.5, pattern: 0,
    smooth: 0, fork: 0.1,
    nimble: 6, shy: 1, notice: 6, party: 6, close: 1.15, bold: 0.2,
    outline: [[0, 0.01], [0.07, 0.07], [0.2, 0.12], [0.36, 0.125], [0.54, 0.085], [0.72, 0.04], [0.83, 0.022], [1, 0.12]],
    fins: [],
  },
];

export const [RAY, PIKE, KOI, PERCH, EMBER, SILVER] = KINDS.keys();
