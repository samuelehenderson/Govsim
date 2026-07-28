/**
 * Causal explanation.
 *
 * A simulation that changes eleven numbers per turn without saying why is a
 * slot machine. Every engine module is expected to record what it did and what
 * drove it, and the UI surfaces that as the "Why?" panel next to each metric.
 *
 * This is the single most important feature for the learning goal: the player
 * should finish a campaign able to say *why* burglary fell, not just that it
 * did.
 */

export class Explanation {
  constructor(turn) {
    this.turn = turn;
    /** metricKey -> [{ label, delta, detail }] */
    this.drivers = {};
    /** Free-text notes grouped by section, for the turn briefing. */
    this.notes = [];
    /** Deltas of headline metrics, filled by the engine at the end of the turn. */
    this.changes = {};
  }

  /**
   * Record that `label` pushed `metricKey` by `delta` (in whatever units the
   * metric uses, or as a relative share when the module says so).
   */
  driver(metricKey, label, delta, detail = '') {
    if (!delta || !Number.isFinite(delta)) return this;
    (this.drivers[metricKey] ||= []).push({ label, delta, detail });
    return this;
  }

  /** A narrative note for the end-of-turn briefing. */
  note(section, title, text, tone = 'neutral') {
    this.notes.push({ section, title, text, tone });
    return this;
  }

  /** Top N drivers of a metric, largest absolute effect first. */
  top(metricKey, n = 6) {
    return [...(this.drivers[metricKey] || [])].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, n);
  }

  has(metricKey) {
    return (this.drivers[metricKey] || []).length > 0;
  }

  notesFor(section) {
    return this.notes.filter((n) => n.section === section);
  }
}

/**
 * Convert a weighted driver list into ranked contributions.
 * `weights` is { driverId: weight }, `values` is { driverId: value }.
 * Returns [{ id, weight, value, contribution }] sorted by |contribution|.
 */
export function rankContributions(weights, values) {
  return Object.entries(weights)
    .map(([id, weight]) => ({ id, weight, value: values[id] ?? 0, contribution: weight * (values[id] ?? 0) }))
    .filter((c) => Math.abs(c.contribution) > 1e-6)
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
}
