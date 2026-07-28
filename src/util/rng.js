/**
 * Deterministic pseudo-random number generation.
 *
 * The simulation must be reproducible: the same seed and the same sequence of
 * player decisions must always produce the same run. That matters for saving /
 * loading games, for the tests in `tests/`, and for players who want to compare
 * two strategies against an identical run of events.
 *
 * We use mulberry32 — small, fast, and good enough for a game.
 */

/** Turn an arbitrary string into a 32-bit integer seed. */
export function hashSeed(str) {
  let h = 1779033703 ^ String(str).length;
  for (let i = 0; i < String(str).length; i++) {
    h = Math.imul(h ^ String(str).charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

/**
 * A resumable random number generator. The internal state is a single 32-bit
 * integer, so it serialises into a save file trivially.
 */
export class Rng {
  constructor(seed = 1) {
    this.state = typeof seed === 'string' ? hashSeed(seed) : seed >>> 0;
  }

  /** Uniform in [0, 1). */
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform in [min, max). */
  range(min, max) {
    return min + this.next() * (max - min);
  }

  /** Integer in [min, max] inclusive. */
  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  /** Approximately normal, mean 0, standard deviation 1 (sum of uniforms). */
  normal() {
    let sum = 0;
    for (let i = 0; i < 6; i++) sum += this.next();
    return (sum - 3) / 0.7071;
  }

  /** True with probability p. */
  chance(p) {
    return this.next() < p;
  }

  pick(arr) {
    if (!arr.length) return undefined;
    return arr[Math.floor(this.next() * arr.length)];
  }

  /**
   * Weighted pick. `items` is an array of objects, `weightFn` returns a
   * non-negative weight. Returns undefined when every weight is zero.
   */
  pickWeighted(items, weightFn) {
    const weights = items.map(weightFn);
    const total = weights.reduce((a, b) => a + Math.max(0, b), 0);
    if (total <= 0) return undefined;
    let roll = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      roll -= Math.max(0, weights[i]);
      if (roll <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  /** In-place Fisher-Yates shuffle, returns the array. */
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  serialize() {
    return this.state;
  }

  static deserialize(state) {
    const rng = new Rng(1);
    rng.state = state >>> 0;
    return rng;
  }
}
