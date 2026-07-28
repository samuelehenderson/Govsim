/**
 * The turn pipeline.
 *
 * Order matters and is not arbitrary:
 *
 *   workforce -> levers -> pressures -> drivers -> crime -> justice
 *   -> immigration -> economy -> society -> budget -> politics
 *
 * Crime runs before justice because the courts process what the police cleared.
 * Immigration runs before the economy because labour supply feeds growth.
 * Budget runs late because it needs the prison population and the workforce.
 * Politics runs last because it judges everything else.
 *
 * A few modules deliberately read last turn's values (immigration reads labour
 * shortage, crime reads clearance). Those one-quarter lags are realistic and
 * they prevent circular resolution within a single turn.
 */

import { rngFor, commitRng, DIFFICULTIES, TERM_LENGTH_TURNS } from '../core/state.js';
import { snapshotMetrics, METRICS, METRIC_BY_ID } from '../core/metrics.js';
import { Explanation } from './explain.js';
import { collectLevers, expireEffects, activePolicies, policyProgress } from './collect.js';
import { updateWorkforce } from './workforce.js';
import { updatePressures, computeDrivers, simulateCrime } from './crime.js';
import { simulateJustice } from './justice.js';
import { simulateImmigration } from './immigration.js';
import { simulateEconomy } from './economy.js';
import { simulateSociety } from './society.js';
import { simulateBudget } from './budget.js';
import { simulatePolitics, runElection } from './politics.js';
import { maybeEvent } from './events.js';
import { SCENARIO_BY_ID } from '../data/scenarios.js';
import { clamp } from '../util/num.js';

/**
 * Advance one quarter. Returns a report the UI turns into the end-of-turn
 * briefing.
 */
export function advanceTurn(state) {
  if (state.meta.gameOver) return { ok: false, reason: 'The campaign has ended.' };
  if (state.meta.pendingEvent) return { ok: false, reason: 'Resolve the situation on your desk first.' };

  const rng = rngFor(state);
  const ex = new Explanation(state.meta.turn);
  const before = snapshotMetrics(state);

  // 1. Staffing arrives and departs before anything uses capacity.
  updateWorkforce(state, rng, ex);

  // 2. Gather everything policy is currently doing.
  expireEffects(state);
  const { levers, pressureMods } = collectLevers(state);
  state.leverSnapshot = { ...levers.values };
  state.leverSources = levers.sources;

  // 3-4. Slow background conditions, then standardised drivers.
  updatePressures(state, levers, pressureMods, rng);
  const drivers = computeDrivers(state, levers);
  state.drivers = drivers;

  // 5-11. The domains.
  simulateCrime(state, levers, drivers, rng, ex);
  simulateJustice(state, levers, drivers, rng, ex);
  simulateImmigration(state, levers, drivers, rng, ex);
  simulateEconomy(state, levers, rng, ex);
  simulateSociety(state, levers, drivers, rng, ex);
  simulateBudget(state, levers, rng, ex);
  simulatePolitics(state, levers, rng, ex);

  // 12. Time passes.
  state.meta.turn += 1;

  const after = snapshotMetrics(state);
  ex.changes = diffSnapshots(before, after);
  state.history.push(after);
  if (state.history.length > 400) state.history.shift();

  // 13. Consequences of time passing.
  const election = checkElection(state, rng, ex);
  checkObjectives(state, ex);
  checkGameOver(state, ex);
  const event = state.meta.gameOver ? null : maybeEvent(state, rng);

  commitRng(state, rng);
  state.explain = serializeExplanation(ex);

  return {
    ok: true,
    turn: state.meta.turn,
    changes: ex.changes,
    notes: ex.notes,
    election,
    event: event ? { id: event.id, title: event.title } : null,
    gameOver: state.meta.gameOver,
  };
}

/** Compare two metric snapshots and rank what moved most. */
function diffSnapshots(before, after) {
  const changes = [];
  for (const metric of METRICS) {
    const from = before[metric.id] ?? 0;
    const to = after[metric.id] ?? 0;
    const delta = to - from;
    if (!Number.isFinite(delta) || Math.abs(delta) < 1e-9) continue;
    const relative = from !== 0 ? delta / Math.abs(from) : 0;
    changes.push({ id: metric.id, label: metric.label, group: metric.group, from, to, delta, relative });
  }
  return changes.sort((a, b) => Math.abs(b.relative) - Math.abs(a.relative));
}

/** The Explanation instance is class-based; state must stay structured-clonable. */
function serializeExplanation(ex) {
  return { turn: ex.turn, drivers: ex.drivers, notes: ex.notes, changes: ex.changes };
}

// ---------------------------------------------------------------------------
// Elections, objectives and endings
// ---------------------------------------------------------------------------

function checkElection(state, rng, ex) {
  if (state.meta.turn < state.meta.nextElectionTurn) return null;

  const result = runElection(state, rng);
  state.politics.lastElectionMargin = result.margin;

  if (result.won) {
    state.meta.termsServed += 1;
    state.politics.electionsWon += 1;
    state.meta.nextElectionTurn += TERM_LENGTH_TURNS;
    state.politics.politicalCapital = clamp(state.politics.politicalCapital + 25, 0, state.politics.capitalCap);
    state.log.push({
      turn: state.meta.turn,
      kind: 'election',
      title: `Re-elected with ${result.share.toFixed(1)}% support`,
      text: 'A fresh mandate, a refilled reserve of political capital, and four more years of consequences from decisions you have already taken.',
    });
    ex.note('Election', 'You won', `${result.share.toFixed(1)}% of the weighted vote. You have another term.`, 'good');

    // Three terms is the constitutional limit. Winning a third ends the
    // campaign on your own terms, which is the best available outcome.
    if (state.meta.termsServed >= 3) {
      endGame(state, 'termLimit', 'Your time is up', 'Three terms is the constitutional limit. You leave office at a time of your own choosing — which almost nobody in this job manages.');
    }
    return result;
  }

  endGame(
    state,
    'defeated',
    `Defeated with ${result.share.toFixed(1)}%`,
    'The electorate has chosen someone else. Your successor inherits the country you built — including the parts that had not paid off yet.'
  );
  return result;
}

function checkGameOver(state, ex) {
  if (state.meta.gameOver) return;
  const pol = state.politics;

  state.meta.lowApprovalStreak = pol.approval < 22 ? (state.meta.lowApprovalStreak ?? 0) + 1 : 0;
  if (state.meta.lowApprovalStreak >= 4) {
    endGame(state, 'noConfidence', 'Removed by your own party', 'Four consecutive quarters below 22% approval. Your parliamentary party has replaced you rather than face an election under your leadership.');
    return;
  }

  if (state.fiscal.debtRatio > 2.2) {
    endGame(state, 'fiscalCollapse', 'Fiscal crisis', 'Debt has passed 220% of GDP and lenders have stopped rolling it over. An emergency administration has taken over the public finances.');
    return;
  }

  state.meta.unrestStreak = state.society.unrest > 88 ? (state.meta.unrestStreak ?? 0) + 1 : 0;
  if (state.meta.unrestStreak >= 3) {
    endGame(state, 'collapse', 'The state has lost control', 'Sustained unrest at a level the civil authorities cannot contain. Government has effectively ceased to function.');
  }
}

function endGame(state, reason, title, detail) {
  state.meta.gameOver = { reason, title, detail, turn: state.meta.turn };
  state.log.push({ turn: state.meta.turn, kind: 'ending', title, text: detail });
}

function checkObjectives(state, ex) {
  const scenario = state.meta.scenarioId ? SCENARIO_BY_ID[state.meta.scenarioId] : null;
  if (!scenario) return;
  state.objectives = scenario.objectives.map((obj) => {
    const value = obj.measure(state);
    const met = obj.test(value, state);
    return { id: obj.id, label: obj.label, detail: obj.detail, value, met, format: obj.format?.(value) ?? String(Math.round(value * 10) / 10) };
  });
  const allMet = state.objectives.length > 0 && state.objectives.every((o) => o.met);
  if (allMet && !state.meta.gameOver && !state.meta.scenarioComplete) {
    state.meta.scenarioComplete = true;
    state.log.push({
      turn: state.meta.turn,
      kind: 'objective',
      title: `Scenario complete: ${scenario.name}`,
      text: 'Every objective met. You can keep governing — the country does not stop having problems.',
    });
    ex.note('Objectives', 'Scenario complete', 'Every objective for this scenario has been met.', 'good');
  }
}

// ---------------------------------------------------------------------------
// Projection: what would next quarter look like if nothing changed?
// ---------------------------------------------------------------------------

/**
 * A cheap forecast used by the budget screen. Runs the fiscal arithmetic
 * forward without touching the real state, so the player can see the effect of
 * a decision before committing to it.
 */
export function projectAnnualCost(state, extra = {}) {
  const payrollDelta = extra.payrollDelta ?? 0;
  const policyDelta = extra.policyDelta ?? 0;
  const programDelta = extra.programDelta ?? 0;
  const projectedSpending = state.fiscal.spending + payrollDelta + policyDelta + programDelta;
  return {
    spending: projectedSpending,
    balance: state.fiscal.revenue - projectedSpending,
    debtInFiveYears: state.fiscal.debt + (projectedSpending - state.fiscal.revenue) * 5,
  };
}

export { activePolicies, policyProgress };
