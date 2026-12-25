// How much does the grid save? Runs the same fish twice: once sorted into squares, and once
// all in a single square, which means checking every pair.
//
//     node tools/bench.mjs

import { Flock } from '../js/summer/fish.js';

const STEP = 1 / 30;

function measure(square) {
  const flock = new Flock(square);
  flock.resize(20, 12.5);
  flock.scatter();
  for (let i = 0; i < 120; i++) flock.step(STEP);
  flock.sort();

  let checks = 0;
  const { starts, cell, cols, rows } = flock;
  for (let m = 0; m < flock.sorted; m++) {
    const c = cell[flock.order[m]];
    const col = c % cols;
    const row = (c / cols) | 0;
    for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++)
      checks += starts[Math.min(cols - 1, col + 1) + r * cols + 1] - starts[Math.max(0, col - 1) + r * cols];
  }

  const times = [];
  for (let i = 0; i < 300; i++) {
    const start = performance.now();
    flock.step(STEP);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return { fish: flock.sorted, 'checks a step': checks, 'median ms': +times[150].toFixed(3), '95th ms': +times[285].toFixed(3) };
}

console.table({ 'grid of squares': measure(), 'every pair': measure(Infinity) });
