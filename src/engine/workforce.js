/**
 * Staffing: training pipelines, attrition and the cost of hiring.
 *
 * Two rules do most of the work here. Hires take quarters to arrive, so
 * reacting to a crisis with recruitment means the reinforcements land after the
 * crisis. And every role loses people every quarter, so a headcount you are not
 * actively replacing is a headcount that is falling.
 */

import { ROLE_BY_ID, PERSONNEL_ROLES, payrollCost } from '../data/personnel.js';
import { clamp } from '../util/num.js';

/** One-off training and recruitment cost per hire, as a share of annual salary. */
const TRAINING_COST_SHARE = 0.28;
/** Severance cost per separation, as a share of annual salary. */
const SEVERANCE_SHARE = 0.45;

export function hireCost(roleId, count) {
  const role = ROLE_BY_ID[roleId];
  if (!role) return 0;
  return (count * role.salary * TRAINING_COST_SHARE) / 1e9;
}

export function layoffCost(roleId, count) {
  const role = ROLE_BY_ID[roleId];
  if (!role) return 0;
  return (count * role.salary * SEVERANCE_SHARE) / 1e9;
}

/**
 * Queue hires. They enter training now and become active after the role's
 * training period. Returns the one-off cost incurred.
 */
export function orderHiring(state, roleId, count) {
  const role = ROLE_BY_ID[roleId];
  if (!role || count <= 0) return { ok: false, reason: 'Unknown role' };
  const capped = Math.min(count, role.maxHirePerTurn);
  const entry = state.workforce[roleId];
  entry.pipeline.push({ count: capped, readyTurn: state.meta.turn + role.trainingQuarters });
  entry.hired += capped;
  const cost = hireCost(roleId, capped);
  state.pendingSetupCosts = (state.pendingSetupCosts ?? 0) + cost;
  return { ok: true, count: capped, cost, readyTurn: state.meta.turn + role.trainingQuarters, capped: capped < count };
}

/** Cancel hires still in training, recovering nothing. */
export function cancelPipeline(state, roleId) {
  const entry = state.workforce[roleId];
  const cancelled = entry.pipeline.reduce((a, p) => a + p.count, 0);
  entry.pipeline = [];
  return cancelled;
}

/** Reduce active headcount immediately. Costs money now and capability later. */
export function orderLayoffs(state, roleId, count) {
  const entry = state.workforce[roleId];
  if (!entry) return { ok: false };
  const actual = Math.min(count, Math.max(0, entry.active - 100));
  entry.active -= actual;
  entry.separated += actual;
  const cost = layoffCost(roleId, actual);
  state.pendingSetupCosts = (state.pendingSetupCosts ?? 0) + cost;
  // Cutting staff is read as a signal about the service, not just a saving.
  state.politics.factionMemory ||= {};
  const role = ROLE_BY_ID[roleId];
  if (role?.dept === 'publicSafety') state.politics.factionMemory.lawEnforcement = (state.politics.factionMemory.lawEnforcement ?? 0) - actual / 2000;
  state.politics.factionMemory.labor = (state.politics.factionMemory.labor ?? 0) - actual / 3000;
  return { ok: true, count: actual, cost };
}

/**
 * How much of a role's attrition is replaced automatically, without the player
 * deciding anything. Routine backfill is what a functioning department does;
 * the player's hiring decisions are about *changing* headcount, not about
 * preventing the state from dissolving.
 *
 * Backfill is funded from the department's programme budget, so cutting a
 * department quietly shrinks its workforce over the following years — which is
 * exactly how service capacity is usually lost in practice.
 */
function backfillRate(state, role) {
  const dept = state.fiscal.departments[role.dept];
  const ratio = dept?.baseProgram ? dept.program / dept.baseProgram : 1;
  return clamp(0.93 * Math.pow(Math.max(0.1, ratio), 0.6), 0, 1.1);
}

/** Advance training pipelines and apply quarterly attrition. */
export function updateWorkforce(state, rng, ex) {
  let arrivals = 0;
  let losses = 0;
  let backfilled = 0;

  for (const role of PERSONNEL_ROLES) {
    const entry = state.workforce[role.id];
    if (!entry) continue;

    const ready = entry.pipeline.filter((p) => p.readyTurn <= state.meta.turn);
    if (ready.length) {
      const joining = ready.reduce((a, p) => a + p.count, 0);
      entry.active += joining;
      arrivals += joining;
      entry.pipeline = entry.pipeline.filter((p) => p.readyTurn > state.meta.turn);
      ex.note('Workforce', `${role.name}s completed training`, `${Math.round(joining).toLocaleString()} took up post this quarter and are now contributing to capacity.`, 'good');
    }

    // Attrition, with a little variance. High-demand roles bleed faster.
    const quarterly = role.attritionAnnual / 4;
    const lost = entry.active * clamp(quarterly * (1 + rng.normal() * 0.12), 0, 0.2);
    const replaced = lost * backfillRate(state, role);
    entry.active = Math.max(0, entry.active - lost + replaced);
    entry.separated += lost;
    losses += lost;
    backfilled += replaced;
  }

  ex.driver('workforce.total', 'Completed training', arrivals, 'Hires who became active this quarter.');
  ex.driver('workforce.total', 'Attrition', -losses, 'Retirements and resignations.');
  ex.driver('workforce.total', 'Routine backfill', backfilled, 'Replacements recruited automatically, funded from departmental budgets. Cutting a budget cuts the backfill.');

  if (losses - backfilled > losses * 0.35) {
    ex.note(
      'Workforce',
      'Headcount is eroding faster than it is being replaced',
      'Departments running below their inherited budget cannot backfill everyone who leaves. Capability is draining away without anyone deciding to cut it.',
      'warn'
    );
  }

  return { arrivals, losses, backfilled };
}

/** Total active headcount across every role. */
export function totalHeadcount(workforce) {
  return Object.values(workforce).reduce((a, w) => a + (w.active ?? 0), 0);
}

/** Everyone currently in training. */
export function totalInTraining(workforce) {
  return Object.values(workforce).reduce((a, w) => a + (w.pipeline ?? []).reduce((b, p) => b + p.count, 0), 0);
}
