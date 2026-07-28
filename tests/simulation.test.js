/**
 * Simulation behaviour.
 *
 * These assert the *directional* claims the game makes. If hiring detectives
 * stopped raising clearance, or patrol officers started solving cybercrime, the
 * game would be teaching something false — which matters more here than a
 * crash would.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState, cloneState } from '../src/core/state.js';
import { advanceTurn } from '../src/engine/index.js';
import { enactPolicy, hire, setTaxRate, setDepartmentBudget, repealPolicy, checkPolicy } from '../src/core/actions.js';
import { METRICS } from '../src/core/metrics.js';
import { applyScenario } from '../src/data/scenarios.js';
import { resolveEvent } from '../src/engine/events.js';

/**
 * Run n turns.
 *
 * `controlled: true` is for A/B comparisons: it switches off random events and
 * pushes the election beyond the horizon, so the two arms differ only by the
 * treatment. It also throws if a run ends early — an arm that stops at turn 16
 * while the other reaches 24 will silently produce a bogus comparison, which is
 * exactly the bug this guard exists to catch.
 */
function run(state, turns, { controlled = false } = {}) {
  if (controlled) {
    state.meta.eventsEnabled = false;
    state.meta.nextElectionTurn = Number.MAX_SAFE_INTEGER;
  }
  for (let i = 0; i < turns; i++) {
    if (state.meta.gameOver) {
      if (controlled) throw new Error(`controlled run ended early at turn ${state.meta.turn}: ${state.meta.gameOver.reason}`);
      break;
    }
    if (state.meta.pendingEvent) resolveEvent(state, state.meta.pendingEvent.id, 0);
    advanceTurn(state);
  }
  return state;
}

/** Give the player enough capital and support to enact whatever the test needs. */
function empower(state) {
  state.politics.politicalCapital = 100000;
  state.politics.capitalCap = 100000;
  state.politics.legislatureSupport = 99;
  return state;
}

test('a fresh campaign runs 60 turns without producing invalid numbers', () => {
  const state = createInitialState({ seed: 'stability' });
  run(state, 60);

  for (const metric of METRICS) {
    const value = metric.get(state);
    assert.ok(Number.isFinite(value), `${metric.id} became ${value}`);
  }
  assert.ok(state.demographics.population > 1e6, 'population collapsed');
  assert.ok(state.economy.gdp > 100, 'GDP collapsed');
  assert.ok(state.justice.prisonPopulation > 0, 'prison population invalid');
  for (const [id, c] of Object.entries(state.crime)) {
    assert.ok(Number.isFinite(c.rate) && c.rate >= 0, `${id} rate became ${c.rate}`);
    assert.ok(c.clearance > 0 && c.clearance <= 1, `${id} clearance became ${c.clearance}`);
    assert.ok(c.reporting > 0 && c.reporting <= 1, `${id} reporting became ${c.reporting}`);
  }
});

test('the simulation is deterministic for a given seed', () => {
  const a = createInitialState({ seed: 'determinism' });
  const b = createInitialState({ seed: 'determinism' });
  run(a, 24);
  run(b, 24);
  assert.equal(a.economy.gdp, b.economy.gdp);
  assert.equal(a.crime.homicide.rate, b.crime.homicide.rate);
  assert.equal(a.politics.approval, b.politics.approval);
  assert.equal(a.fiscal.debt, b.fiscal.debt);
});

test('different seeds produce different runs', () => {
  const a = createInitialState({ seed: 'seed-one' });
  const b = createInitialState({ seed: 'seed-two' });
  run(a, 24);
  run(b, 24);
  assert.notEqual(a.economy.gdp, b.economy.gdp);
});

test('state survives a save/load round trip mid-campaign', () => {
  const state = createInitialState({ seed: 'roundtrip' });
  run(state, 10);
  const saved = JSON.parse(JSON.stringify(state));
  run(state, 8);
  run(saved, 8);
  assert.equal(saved.economy.gdp, state.economy.gdp, 'loaded game diverged from the original');
  assert.equal(saved.crime.robbery.rate, state.crime.robbery.rate);
});

// ---------------------------------------------------------------------------
// Crime model directional claims
// ---------------------------------------------------------------------------

test('hiring detectives raises clearance rates', () => {
  const control = createInitialState({ seed: 'detectives' });
  const treated = createInitialState({ seed: 'detectives' });
  hire(treated, 'detective', 3000);
  hire(treated, 'detective', 3000);

  run(control, 20, { controlled: true });
  run(treated, 20, { controlled: true });

  assert.ok(
    treated.crimeStats.avgClearance > control.crimeStats.avgClearance,
    `clearance ${treated.crimeStats.avgClearance.toFixed(4)} should exceed control ${control.crimeStats.avgClearance.toFixed(4)}`
  );
});

test('patrol officers cut robbery but do not touch cybercrime', () => {
  const control = createInitialState({ seed: 'patrol' });
  const treated = createInitialState({ seed: 'patrol' });
  for (let i = 0; i < 5; i++) hire(treated, 'patrolOfficer', 8000);

  run(control, 24, { controlled: true });
  run(treated, 24, { controlled: true });

  const robberyDelta = 1 - treated.crime.robbery.rate / control.crime.robbery.rate;
  assert.ok(robberyDelta > 0.04, `robbery should fall clearly with more patrol, fell ${(robberyDelta * 100).toFixed(1)}%`);

  // Patrol reaches cybercrime only indirectly: more officers means more recorded
  // possession offences, which congests the courts, which raises impunity across
  // every offence type. That channel is real, so the assertion is that the
  // indirect effect is small relative to the direct one, not that it is zero.
  const cyberDelta = Math.abs(treated.crime.cybercrime.rate / control.crime.cybercrime.rate - 1);
  assert.ok(
    cyberDelta < robberyDelta / 3,
    `patrol should affect cybercrime far less than robbery: cyber ${(cyberDelta * 100).toFixed(1)}% vs robbery ${(robberyDelta * 100).toFixed(1)}%`
  );
});

test('patrol officers RAISE recorded drug possession', () => {
  // The lesson: recorded possession measures enforcement activity, not drug use.
  const control = createInitialState({ seed: 'possession' });
  const treated = createInitialState({ seed: 'possession' });
  for (let i = 0; i < 5; i++) hire(treated, 'patrolOfficer', 8000);

  run(control, 20, { controlled: true });
  run(treated, 20, { controlled: true });

  assert.ok(
    treated.crime.drugPossession.rate > control.crime.drugPossession.rate,
    'more officers should produce more recorded possession offences'
  );
});

test('cyber analysts are the only staffing that moves cybercrime clearance', () => {
  const control = createInitialState({ seed: 'cyber' });
  const treated = createInitialState({ seed: 'cyber' });
  hire(treated, 'cybercrimeAnalyst', 1200);
  hire(treated, 'cybercrimeAnalyst', 1200);

  run(control, 24, { controlled: true });
  run(treated, 24, { controlled: true });

  assert.ok(treated.crime.cybercrime.clearance > control.crime.cybercrime.clearance * 1.05, 'cyber clearance should rise materially');
});

test('addiction treatment cuts both drug offences and acquisitive property crime', () => {
  const control = createInitialState({ seed: 'treatment' });
  const treated = empower(createInitialState({ seed: 'treatment' }));
  enactPolicy(treated, 'treatmentExpansion', 2);
  hire(treated, 'addictionCounselor', 4000);
  hire(treated, 'addictionCounselor', 4000);

  run(control, 32, { controlled: true });
  run(treated, 32, { controlled: true });

  assert.ok(treated.society.treatmentCapacity > control.society.treatmentCapacity, 'treatment capacity should rise');
  assert.ok(treated.crime.burglary.rate < control.crime.burglary.rate, 'burglary should fall — it funds dependence');
  assert.ok(treated.crime.larceny.rate < control.crime.larceny.rate, 'theft should fall too');
});

test('financial investigators cut fraud while patrol does not', () => {
  const control = createInitialState({ seed: 'fraud' });
  const financial = createInitialState({ seed: 'fraud' });
  const patrol = createInitialState({ seed: 'fraud' });
  hire(financial, 'financialInvestigator', 1200);
  hire(financial, 'financialInvestigator', 1200);
  for (let i = 0; i < 3; i++) hire(patrol, 'patrolOfficer', 8000);

  run(control, 28, { controlled: true });
  run(financial, 28, { controlled: true });
  run(patrol, 28, { controlled: true });

  assert.ok(financial.crime.fraud.rate < control.crime.fraud.rate, 'fraud should fall with financial investigators');
  const financialEffect = 1 - financial.crime.fraud.rate / control.crime.fraud.rate;
  const patrolEffect = Math.abs(patrol.crime.fraud.rate / control.crime.fraud.rate - 1);
  assert.ok(
    patrolEffect < financialEffect / 2,
    `patrol should move fraud far less than financial investigators do: ${(patrolEffect * 100).toFixed(1)}% vs ${(financialEffect * 100).toFixed(1)}%`
  );
});

test('court capacity governs the backlog, and backlog raises impunity', () => {
  const starved = createInitialState({ seed: 'courts' });
  const funded = empower(createInitialState({ seed: 'courts' }));
  hire(funded, 'judge', 900);
  hire(funded, 'prosecutor', 2500);
  hire(funded, 'publicDefender', 2000);
  hire(funded, 'courtClerk', 6000);
  enactPolicy(funded, 'courtModernization');

  run(starved, 28, { controlled: true });
  run(funded, 28, { controlled: true });

  assert.ok(funded.justice.caseBacklog < starved.justice.caseBacklog, 'backlog should fall with court capacity');
  assert.ok(funded.justice.avgMonthsToTrial < starved.justice.avgMonthsToTrial, 'time to trial should fall');
});

test('mandatory minimums fill prisons without materially cutting crime', () => {
  const control = createInitialState({ seed: 'minimums' });
  const treated = empower(createInitialState({ seed: 'minimums' }));
  enactPolicy(treated, 'mandatoryMinimums');

  run(control, 40, { controlled: true });
  run(treated, 40, { controlled: true });

  assert.ok(treated.justice.prisonPopulation > control.justice.prisonPopulation * 1.05, 'prison population should rise clearly');
  const harmDelta = (control.crimeStats.harmIndex - treated.crimeStats.harmIndex) / control.crimeStats.harmIndex;
  assert.ok(harmDelta < 0.06, `harm reduction should be small, got ${(harmDelta * 100).toFixed(1)}%`);
});

test('reentry support and in-prison programmes cut reoffending', () => {
  const control = createInitialState({ seed: 'reentry' });
  const treated = empower(createInitialState({ seed: 'reentry' }));
  enactPolicy(treated, 'prisonRehab', 2);
  enactPolicy(treated, 'reentryProgram', 2);
  hire(treated, 'prisonEducator', 2000);
  hire(treated, 'reentryCaseworker', 2500);

  run(control, 32, { controlled: true });
  run(treated, 32, { controlled: true });

  assert.ok(treated.justice.recidivism3yr < control.justice.recidivism3yr * 0.95, 'reoffending should fall clearly');
});

test('decriminalisation collapses recorded possession offences', () => {
  const control = createInitialState({ seed: 'decrim' });
  const treated = empower(createInitialState({ seed: 'decrim' }));
  enactPolicy(treated, 'treatmentExpansion'); // prerequisite
  run(treated, 2, { controlled: true });
  const check = checkPolicy(treated, 'decriminalizePossession');
  assert.ok(check.ok, `decriminalisation should now be available: ${check.reasons.join(' ')}`);
  enactPolicy(treated, 'decriminalizePossession');

  run(control, 24, { controlled: true });
  run(treated, 22, { controlled: true });

  assert.ok(treated.crime.drugPossession.rate < control.crime.drugPossession.rate * 0.75, 'recorded possession should collapse');
  assert.ok(treated.justice.prisonPopulation < control.justice.prisonPopulation, 'prison population should fall');
});

test('decriminalisation is blocked until treatment capacity exists', () => {
  const state = empower(createInitialState({ seed: 'decrim-gate' }));
  const check = checkPolicy(state, 'decriminalizePossession');
  assert.equal(check.ok, false);
  assert.ok(check.reasons.some((r) => r.includes('Treatment on demand')), `expected prerequisite reason, got: ${check.reasons.join(' ')}`);
});

// ---------------------------------------------------------------------------
// The reporting-gap lesson
// ---------------------------------------------------------------------------

test('trust-building raises recorded crime while lowering true victimisation', () => {
  const control = createInitialState({ seed: 'reporting' });
  const treated = empower(createInitialState({ seed: 'reporting' }));
  enactPolicy(treated, 'communityPolicing', 2);
  enactPolicy(treated, 'dvServices', 2);
  hire(treated, 'communityLiaison', 4000);

  run(control, 28, { controlled: true });
  run(treated, 28, { controlled: true });

  const treatedReporting = treated.crime.domesticViolence.reporting;
  const controlReporting = control.crime.domesticViolence.reporting;
  assert.ok(treatedReporting > controlReporting, 'DV reporting rate should rise with services and trust');
  assert.ok(treated.crime.domesticViolence.rate < control.crime.domesticViolence.rate, 'true DV incidence should fall');
});

test('interior enforcement suppresses reporting without reducing offending', () => {
  const control = createInitialState({ seed: 'chill' });
  const treated = empower(createInitialState({ seed: 'chill' }));
  enactPolicy(treated, 'interiorEnforcement', 2);
  enactPolicy(treated, 'hostileRhetoric');

  run(control, 24, { controlled: true });
  run(treated, 24, { controlled: true });

  assert.ok(treated.pressures.enforcementChill > control.pressures.enforcementChill * 1.3, 'enforcement chill should rise');
  assert.ok(treated.crime.humanTrafficking.reporting < control.crime.humanTrafficking.reporting, 'trafficking reporting should fall');
  assert.ok(treated.crime.humanTrafficking.rate > control.crime.humanTrafficking.rate, 'actual trafficking should rise');
  assert.ok(treated.immigration.deportations > control.immigration.deportations, 'removals should rise as intended');
});

// ---------------------------------------------------------------------------
// Immigration
// ---------------------------------------------------------------------------

test('asylum officers clear the backlog; a raised quota alone does nothing', () => {
  const control = createInitialState({ seed: 'asylum' });
  const staffed = createInitialState({ seed: 'asylum' });
  const quotaOnly = empower(createInitialState({ seed: 'asylum' }));

  hire(staffed, 'asylumOfficer', 1500);
  hire(staffed, 'asylumOfficer', 1500);
  hire(staffed, 'immigrationJudge', 300);
  hire(staffed, 'immigrationJudge', 300);
  enactPolicy(quotaOnly, 'expandLegalImmigration', 2);

  run(control, 28, { controlled: true });
  run(staffed, 28, { controlled: true });
  run(quotaOnly, 28, { controlled: true });

  assert.ok(staffed.immigration.asylumBacklog < control.immigration.asylumBacklog * 0.75, 'staffing should clear backlog');
  assert.ok(
    quotaOnly.immigration.asylumBacklog > staffed.immigration.asylumBacklog,
    'raising the quota without processing capacity should not clear the backlog'
  );
});

test('border enforcement reduces arrivals but raises illicit market size', () => {
  const control = createInitialState({ seed: 'border' });
  const treated = empower(createInitialState({ seed: 'border' }));
  enactPolicy(treated, 'borderSecuritySurge', 2);
  hire(treated, 'borderAgent', 8000);

  run(control, 24, { controlled: true });
  run(treated, 24, { controlled: true });

  assert.ok(treated.immigration.irregularArrivals < control.immigration.irregularArrivals, 'arrivals should fall');
  assert.ok(treated.pressures.illicitMarket > control.pressures.illicitMarket, 'smuggling revenue should rise');
});

test('regularisation and integration raise the fiscal contribution of migrants', () => {
  const control = createInitialState({ seed: 'integrate' });
  const treated = empower(createInitialState({ seed: 'integrate' }));
  enactPolicy(treated, 'integrationProgram', 2);
  enactPolicy(treated, 'credentialRecognition');
  enactPolicy(treated, 'pathwayToStatus');

  run(control, 28, { controlled: true });
  run(treated, 28, { controlled: true });

  assert.ok(treated.immigration.integrationIndex > control.immigration.integrationIndex, 'integration should improve');
  assert.ok(treated.immigration.fiscalContribution > control.immigration.fiscalContribution, 'fiscal contribution should rise');
  assert.ok(treated.demographics.undocumented < control.demographics.undocumented, 'undocumented population should fall');
});

// ---------------------------------------------------------------------------
// Fiscal
// ---------------------------------------------------------------------------

test('raising a tax rate raises revenue, with a behavioural offset', () => {
  const state = createInitialState({ seed: 'tax' });
  empower(state);
  state.meta.eventsEnabled = false;
  advanceTurn(state);
  const before = state.fiscal.revenue;

  setTaxRate(state, 'personalIncome', 26.5); // +5 points
  advanceTurn(state);

  assert.ok(state.fiscal.revenue > before, 'revenue should rise');
  const naive = before * (26.5 / 21.5 - 1) * 0.34; // rough share of revenue from this tax
  assert.ok(state.fiscal.revenue - before < naive * 1.4, 'the gain should be less than naive arithmetic implies');
});

test('tax auditors improve the deficit rather than worsening it', () => {
  const control = createInitialState({ seed: 'auditors' });
  const treated = createInitialState({ seed: 'auditors' });
  for (let i = 0; i < 2; i++) hire(treated, 'taxAuditor', 4000);

  run(control, 24, { controlled: true });
  run(treated, 24, { controlled: true });

  assert.ok(treated.fiscal.taxCompliance > control.fiscal.taxCompliance, 'compliance should rise');
  assert.ok(treated.fiscal.revenue > control.fiscal.revenue, 'revenue should rise by more than the payroll cost');
});

test('unfunded spending raises debt and borrowing costs', () => {
  const control = createInitialState({ seed: 'debt' });
  const treated = empower(createInitialState({ seed: 'debt' }));
  for (const dept of ['health', 'education', 'social', 'infrastructure']) {
    setDepartmentBudget(treated, dept, treated.fiscal.departments[dept].program * 1.4);
  }

  run(control, 32, { controlled: true });
  run(treated, 32, { controlled: true });

  assert.ok(treated.fiscal.debt > control.fiscal.debt, 'debt should rise');
  assert.ok(treated.fiscal.interestRate > control.fiscal.interestRate, 'borrowing costs should rise with the debt ratio');
});

test('hiring is not free: payroll shows up in spending', () => {
  const control = createInitialState({ seed: 'payroll' });
  const treated = createInitialState({ seed: 'payroll' });
  for (let i = 0; i < 4; i++) hire(treated, 'patrolOfficer', 8000);

  run(control, 12, { controlled: true });
  run(treated, 12, { controlled: true });

  assert.ok(treated.fiscal.spending > control.fiscal.spending, 'spending should include the new payroll');
  assert.ok(treated.fiscal.balance < control.fiscal.balance, 'the deficit should widen');
});

// ---------------------------------------------------------------------------
// Time, lags and politics
// ---------------------------------------------------------------------------

test('policies do nothing during their implementation lag', () => {
  const state = empower(createInitialState({ seed: 'lag' }));
  enactPolicy(state, 'earlyChildhood'); // 4 quarter lag, 12 quarter ramp
  const before = state.society.childcareAccess;
  advanceTurn(state);
  advanceTurn(state);
  assert.ok(Math.abs(state.society.childcareAccess - before) < 0.01, 'no effect should appear during the lag');

  run(state, 20, { controlled: true });
  assert.ok(state.society.childcareAccess > before + 0.05, 'the effect should arrive after the lag and ramp');
});

test('hires only contribute after their training period', () => {
  const state = createInitialState({ seed: 'training' });
  const before = state.workforce.judge.active;
  hire(state, 'judge', 800);
  advanceTurn(state);
  assert.ok(state.workforce.judge.active < before + 10, 'judges should still be in training');
  run(state, 5, { controlled: true });
  assert.ok(state.workforce.judge.active > before + 500, 'judges should have arrived after four quarters');
});

test('headcount erodes slowly under routine backfill, and fast when budgets are cut', () => {
  // Departments replace most leavers automatically, so inaction costs you a
  // little. Cutting the budget cuts the backfill, which costs you a lot.
  const steady = createInitialState({ seed: 'attrition' });
  const cut = createInitialState({ seed: 'attrition' });
  setDepartmentBudget(cut, 'publicSafety', cut.fiscal.departments.publicSafety.program * 0.55);

  const before = steady.workforce.patrolOfficer.active;
  run(steady, 16, { controlled: true });
  run(cut, 16, { controlled: true });

  assert.ok(steady.workforce.patrolOfficer.active < before * 0.995, 'standing still should still lose some staff');
  assert.ok(steady.workforce.patrolOfficer.active > before * 0.93, 'but inaction alone should not gut the force');
  assert.ok(cut.workforce.patrolOfficer.active < steady.workforce.patrolOfficer.active * 0.96, 'budget cuts should erode headcount markedly faster');
});

test('political capital constrains how much can be enacted at once', () => {
  const state = createInitialState({ seed: 'capital' });
  state.politics.legislatureSupport = 99;
  let enacted = 0;
  for (const id of ['communityPolicing', 'earlyChildhood', 'universalHealthcare', 'socialHousing', 'infrastructureProgram']) {
    if (enactPolicy(state, id).ok) enacted++;
  }
  assert.ok(enacted < 5, 'should not be able to enact everything at once on the starting capital');
});

test('repealing a policy unwinds its effects', () => {
  const state = empower(createInitialState({ seed: 'repeal' }));
  enactPolicy(state, 'stopAndSearch');
  run(state, 10, { controlled: true });
  const chilled = state.crimeStats.inputs.trust;

  repealPolicy(state, 'stopAndSearch');
  run(state, 12, { controlled: true });
  assert.ok(state.crimeStats.inputs.trust > chilled, 'trust should recover after repeal');
});

test('an election is held on schedule, and is lost when standing is poor', () => {
  const state = createInitialState({ seed: 'election' });
  state.meta.eventsEnabled = false;
  run(state, 15);
  assert.ok(!state.meta.gameOver, 'the campaign should still be running the quarter before the election');

  // Vote share is approval on the day plus a few points of campaign noise.
  state.politics.approval = 31;
  for (const f of Object.keys(state.politics.factions)) state.politics.factions[f] = 31;
  advanceTurn(state);

  assert.equal(state.meta.turn, 16, 'the election falls at the end of the fourth year');
  assert.equal(state.meta.gameOver?.reason, 'defeated');
});

test('an election is won when standing is strong, and the campaign continues', () => {
  const state = createInitialState({ seed: 'election-win' });
  state.meta.eventsEnabled = false;
  run(state, 15);
  state.politics.approval = 62;
  for (const f of Object.keys(state.politics.factions)) state.politics.factions[f] = 62;
  advanceTurn(state);

  assert.ok(!state.meta.gameOver, 'a popular government should be returned');
  assert.equal(state.meta.termsServed, 1);
  assert.equal(state.meta.nextElectionTurn, 32, 'the next election is four years later');
});

test('sustained low approval removes you before the election', () => {
  // Standing is forced down each quarter to represent a collapse the model would
  // otherwise take many turns to produce. What is under test is the removal
  // rule: four consecutive quarters below the threshold ends the campaign.
  const state = createInitialState({ seed: 'noconfidence' });
  state.meta.eventsEnabled = false;
  for (let i = 0; i < 8 && !state.meta.gameOver; i++) {
    state.politics.approval = 2;
    for (const f of Object.keys(state.politics.factions)) state.politics.factions[f] = 2;
    advanceTurn(state);
  }
  assert.equal(state.meta.gameOver?.reason, 'noConfidence');
});

// ---------------------------------------------------------------------------
// Explanation and scenarios
// ---------------------------------------------------------------------------

test('every turn produces a causal explanation with attributed drivers', () => {
  const state = createInitialState({ seed: 'explain' });
  advanceTurn(state);

  assert.ok(state.explain, 'no explanation produced');
  assert.ok(state.explain.changes.length > 5, 'should record what changed');
  assert.ok(state.explain.drivers['crime.homicide']?.length > 2, 'homicide should have attributed drivers');
  assert.ok(state.explain.drivers['politics.approval']?.length > 3, 'approval should have attributed drivers');
  for (const [key, list] of Object.entries(state.explain.drivers)) {
    for (const d of list) {
      assert.ok(Number.isFinite(d.delta), `driver ${key}/${d.label} has non-finite delta`);
      assert.ok(d.label, `driver in ${key} missing a label`);
    }
  }
});

test('scenarios apply and their objectives evaluate during play', () => {
  const state = createInitialState({ seed: 'scenario' });
  applyScenario(state, 'crimeWave');
  assert.ok(state.crime.homicide.rate > 8, 'crime wave should start elevated');

  run(state, 6, { controlled: true });
  assert.ok(state.objectives.length === 4, 'objectives should be tracked');
  for (const objective of state.objectives) {
    assert.equal(typeof objective.met, 'boolean');
    assert.ok(Number.isFinite(objective.value));
  }
});

test('the crime wave gets worse if it is ignored', () => {
  // A scenario whose central problem decays on its own teaches nothing.
  const state = createInitialState({ seed: 'drift' });
  applyScenario(state, 'crimeWave');
  run(state, 32, { controlled: true });

  assert.ok(
    state.crime.homicide.rate > state.inherited.crime.homicide.rate * 1.1,
    'homicide should keep rising while the underlying pressures are untreated'
  );
  assert.ok(state.crimeStats.harmIndex > 108, 'harm should climb clearly above the inherited position');
});

test('an evidence-led strategy solves the crime wave; enforcement alone does not', () => {
  // The scenario's whole claim is that one of these works and the other does
  // not. If that ever stops being true, the game is teaching something false.
  const build = () => {
    const s = createInitialState({ seed: 'strategies' });
    applyScenario(s, 'crimeWave');
    s.meta.eventsEnabled = false;
    s.meta.nextElectionTurn = Number.MAX_SAFE_INTEGER;
    return s;
  };

  const enforcement = build();
  empower(enforcement);
  for (const id of ['mandatoryMinimums', 'stopAndSearch', 'buildPrisons']) enactPolicy(enforcement, id);
  for (let i = 0; i < 5; i++) hire(enforcement, 'patrolOfficer', 8000);
  for (let q = 0; q < 32; q++) advanceTurn(enforcement);

  const evidence = build();
  const plan = {
    0: ['focusedDeterrence', 'violenceInterrupters'],
    2: ['communityPolicing', 'drugCourts'],
    4: ['treatmentExpansion', 'courtModernization'],
    6: ['sentencingReform', 'bailReform'],
    8: ['youthPrograms', 'reentryProgram'],
    12: ['prisonRehab', 'communityInvestment', 'juvenileDiversion'],
  };
  for (let q = 0; q < 32; q++) {
    // Capital is topped up rather than gamed: the point under test is the
    // strategy's effect, not whether it fits inside one term's capital.
    evidence.politics.politicalCapital = Math.max(evidence.politics.politicalCapital, 45);
    for (const id of plan[q] ?? []) enactPolicy(evidence, id);
    // Recruitment in waves, as a real programme would be: the per-quarter caps
    // mean you cannot fix an understaffed service in a single decision.
    if (q === 0) { hire(evidence, 'detective', 3000); hire(evidence, 'forensicTechnician', 1500); hire(evidence, 'communityLiaison', 3000); }
    if (q === 1) { hire(evidence, 'judge', 900); hire(evidence, 'prosecutor', 2500); hire(evidence, 'publicDefender', 2000); hire(evidence, 'addictionCounselor', 4000); }
    if (q === 2) { hire(evidence, 'detective', 3000); hire(evidence, 'communityLiaison', 3000); hire(evidence, 'addictionCounselor', 4000); }
    if (q === 4) { hire(evidence, 'reentryCaseworker', 2500); hire(evidence, 'prisonEducator', 2000); hire(evidence, 'probationOfficer', 4000); hire(evidence, 'correctionsOfficer', 6000); }
    advanceTurn(evidence);
  }

  const homicideDrop = (s) => 1 - s.crime.homicide.rate / s.inherited.crime.homicide.rate;
  assert.ok(homicideDrop(evidence) > 0.25, `evidence-led should cut homicide by over 25%, got ${(homicideDrop(evidence) * 100).toFixed(1)}%`);
  assert.ok(homicideDrop(evidence) > homicideDrop(enforcement) * 2, 'evidence-led should clearly outperform enforcement-only on homicide');
  assert.ok(evidence.justice.overcrowding < 1, 'evidence-led should relieve overcrowding');
  assert.ok(enforcement.justice.overcrowding > 1.3, 'enforcement-only should badly overcrowd the prisons');
  assert.equal(evidence.objectives.filter((o) => o.met).length, 4, 'evidence-led should meet every objective');
  assert.ok(enforcement.objectives.filter((o) => o.met).length <= 2, 'enforcement-only should not');
});

test('the crime-wave scenario cannot be solved by incarceration alone', () => {
  const state = empower(createInitialState({ seed: 'bruteforce' }));
  applyScenario(state, 'crimeWave');
  enactPolicy(state, 'mandatoryMinimums');
  enactPolicy(state, 'stopAndSearch');
  for (let i = 0; i < 6; i++) hire(state, 'patrolOfficer', 8000);

  run(state, 40, { controlled: true });

  const objectives = Object.fromEntries(state.objectives.map((o) => [o.id, o]));
  assert.ok(
    !objectives.homicideDown.met || !objectives.noOvercrowd.met || !objectives.clearanceUp.met,
    'brute-force enforcement should not satisfy every objective at once'
  );
});

test('events fire, block the turn, and resolve', () => {
  const state = createInitialState({ seed: 'events' });
  let sawEvent = false;
  for (let i = 0; i < 40; i++) {
    if (state.meta.pendingEvent) {
      sawEvent = true;
      const blocked = advanceTurn(state);
      assert.equal(blocked.ok, false, 'turn should be blocked while an event is pending');
      resolveEvent(state, state.meta.pendingEvent.id, 0);
      assert.equal(state.meta.pendingEvent, null, 'event should clear after resolution');
    }
    advanceTurn(state);
  }
  assert.ok(sawEvent, 'events should fire over 40 quarters');
});
