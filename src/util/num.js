/**
 * Numeric helpers and display formatting.
 *
 * Unit conventions used everywhere in the simulation:
 *   - Money is billions of credits per year unless the name says otherwise.
 *   - Crime rates are incidents per 100,000 residents per year.
 *   - Shares / coverage / rates that are conceptually "a fraction" are 0..1.
 *   - Things a player thinks of as percentages (unemployment, approval) are
 *     stored as 0..100 so the UI can print them without conversion.
 * Every field in `state.js` carries a comment when it deviates.
 */

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v) => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;

/** Move `current` toward `target` by fraction `speed` (0..1). */
export const approach = (current, target, speed) => current + (target - current) * clamp01(speed);

/**
 * Logistic squashing used to keep multiplicative pressures from exploding.
 * Returns a multiplier in (0, 2) centred on 1 for input 0.
 */
export const pressureToMultiplier = (pressure) => 2 / (1 + Math.exp(-clamp(pressure, -6, 6))) ;

/** Diminishing-returns curve: 0 at x=0, approaches 1 as x grows. `half` is the x at which it returns 0.5. */
export const saturate = (x, half) => {
  if (x <= 0) return 0;
  return x / (x + half);
};

/** Normalised deviation of a value from its baseline, expressed in "baseline units". */
export const deviation = (value, baseline) => {
  if (baseline === 0) return 0;
  return (value - baseline) / baseline;
};

/** Weighted mean; pairs is [[value, weight], ...]. */
export const weightedMean = (pairs) => {
  let num = 0;
  let den = 0;
  for (const [v, w] of pairs) {
    num += v * w;
    den += w;
  }
  return den === 0 ? 0 : num / den;
};

export const sum = (arr, fn = (x) => x) => arr.reduce((a, b) => a + fn(b), 0);

export const round = (v, places = 0) => {
  const f = 10 ** places;
  return Math.round(v * f) / f;
};

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

/** Money in billions -> "$1.24T" / "$430B" / "$820M". */
export function money(billions, opts = {}) {
  const sign = billions < 0 ? '-' : opts.showPlus && billions > 0 ? '+' : '';
  const abs = Math.abs(billions);
  if (abs >= 1000) return `${sign}$${round(abs / 1000, 2)}T`;
  if (abs >= 1) return `${sign}$${round(abs, abs < 10 ? 1 : 0)}B`;
  if (abs >= 0.001) return `${sign}$${round(abs * 1000, 0)}M`;
  return `${sign}$${round(abs * 1e6, 0)}K`;
}

/** Large counts -> "42.0M", "105,000". */
export function count(n) {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${round(n / 1e9, 2)}B`;
  if (abs >= 1e6) return `${round(n / 1e6, abs >= 1e7 ? 1 : 2)}M`;
  return Math.round(n).toLocaleString('en-US');
}

/** 0..100 stored value -> "62.4%". */
export function pct(v, places = 1) {
  return `${round(v, places)}%`;
}

/** 0..1 stored value -> "62.4%". */
export function pct01(v, places = 1) {
  return `${round(v * 100, places)}%`;
}

export function rate100k(v) {
  return v >= 100 ? round(v, 0).toLocaleString('en-US') : round(v, v < 10 ? 2 : 1).toString();
}

export function signed(v, places = 1) {
  const r = round(v, places);
  return `${r > 0 ? '+' : ''}${r}`;
}

/** Turn index -> "Q3 2027". Turn 0 is Q1 of the starting year. */
export function turnLabel(turn, startYear = 2027) {
  const year = startYear + Math.floor(turn / 4);
  const quarter = (turn % 4) + 1;
  return `Q${quarter} ${year}`;
}
