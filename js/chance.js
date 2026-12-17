// Everything that is left to chance gets its numbers here. Give it a seed, and the same lake
// happens again: that is how tools/check.mjs can test it.

export let random = Math.random;

export const between = (a, b) => a + random() * (b - a);

export function seed(n) {
  let state = n | 0;
  random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
