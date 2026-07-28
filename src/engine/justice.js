/**
 * Courts and corrections.
 *
 * The pipeline is deliberately explicit, because the bottleneck moves and
 * players need to be able to see where it currently is:
 *
 *   offences -> reported -> cleared by police -> charged -> court capacity
 *            -> convicted -> custody -> release -> reoffending -> offences
 *
 * The loop at the end is the important part. Prison is modelled as both a
 * suppressant (people in custody are not offending outside) and a generator
 * (people released without support reoffend at a high rate). Which effect
 * dominates depends on what you do inside the prison and at the gate, which is
 * exactly the trade-off the policy debate is about.
 */

import { CRIME_TYPES } from '../data/crimeTypes.js';
import { staffOf, staffRatio } from '../data/personnel.js';
import { clamp, clamp01, saturate, approach } from '../util/num.js';

// Tuned so the inherited system sits fractionally above its caseload: the
// backlog is stable but never clears on its own, and any rise in clearance
// pushes inflow past capacity. Courts are meant to be a live constraint.
const BASE_COURT_CAPACITY = 368_000; // cases resolvable per year at inherited staffing
const BASE_SUPERVISED = 1_121_000;
const BEDS_PER_OFFICER = 10;
const MARGINAL_PRISONER_COST = 26_000; // per prisoner per year, above baseline population

/** Cobb-Douglas: roles are complements, so you cannot substitute clerks for judges. */
function courtStaffingIndex(wf) {
  const r = (id) => Math.max(0.15, staffRatio(wf, id));
  return Math.pow(r('judge'), 0.42) * Math.pow(r('prosecutor'), 0.26) * Math.pow(r('publicDefender'), 0.16) * Math.pow(r('courtClerk'), 0.16);
}

export function simulateJustice(state, L, drivers, rng, ex) {
  const lv = (id) => L.get(id);
  const wf = state.workforce;
  const pop = state.demographics.population;
  const j = state.justice;

  // --- how many cases arrive -------------------------------------------
  // Decriminalisation and legalisation have already removed these offences from
  // the recorded figures in the crime model, so no adjustment is needed here.
  let inflow = 0;
  const clearedByType = {};
  for (const type of CRIME_TYPES) {
    const cs = state.crime[type.id];
    const cases = ((cs.recorded * pop) / 1e5) * cs.clearance;
    clearedByType[type.id] = cases;
    inflow += cases;
  }

  // --- diversion --------------------------------------------------------
  const diversionShare = clamp(
    0.08 + 0.38 * saturate(lv('justice.diversionShare'), 1) + 0.12 * saturate(lv('justice.juvenileDiversion'), 1) + 0.08 * saturate(lv('justice.restorativeJustice'), 1),
    0,
    0.62
  );
  const diverted = inflow * diversionShare;
  const prosecutable = inflow - diverted;
  // A diverted case still consumes some administrative effort, just far less.
  const courtLoad = prosecutable + diverted * 0.25;

  // --- capacity ---------------------------------------------------------
  const capacity =
    BASE_COURT_CAPACITY *
    courtStaffingIndex(wf) *
    (1 + 0.38 * saturate(lv('justice.courtThroughput'), 1) + 0.12 * saturate(lv('fiscal.procurementEfficiency'), 1) + 0.14 * saturate(lv('justice.publicDefence'), 1));

  const available = j.caseBacklog + courtLoad;
  const processed = Math.min(available, capacity);
  j.caseBacklog = Math.max(0, available - processed);
  j.avgMonthsToTrial = clamp(j.caseBacklog / Math.max(1, capacity / 12), 0.4, 72);
  j.courtCapacity = capacity;
  j.caseInflow = courtLoad;
  j.diversionShare = diversionShare;

  ex.driver('justice.backlog', 'Cases arriving', courtLoad, 'Cleared offences entering the court system this year.');
  ex.driver('justice.backlog', 'Court capacity', -capacity, 'Cases the courts can resolve per year at current staffing.');
  if (courtLoad > capacity * 1.02) {
    ex.note(
      'Justice',
      'Courts are running behind',
      `Cases are arriving at ${Math.round(courtLoad).toLocaleString()} per year against capacity of ${Math.round(capacity).toLocaleString()}. ` +
        'Backlog and time-to-trial are rising, which weakens deterrence across every offence type — a charge that takes two years to resolve deters nobody. Judges, prosecutors, defenders and clerks all bind here.',
      'bad'
    );
  }

  // --- convictions ------------------------------------------------------
  const defenderLoad = Math.max(0.2, staffRatio(wf, 'publicDefender'));
  const convictionRate = clamp(0.68 * Math.pow(1 / defenderLoad, 0.12), 0.5, 0.86);
  j.wrongfulConvictionIndex = clamp(100 * Math.pow(1 / defenderLoad, 0.85) * (1 - 0.25 * saturate(lv('justice.publicDefence'), 1)), 25, 320);

  // The courts resolve `processed` units of work per year regardless of how big
  // the queue is. Of that work, the prosecution share produces convictions; the
  // rest is administrative handling of diverted cases. Getting this wrong — by
  // scaling convictions down as the backlog grows — makes a congested system
  // spiral into emptying its own prisons, which is not what congestion does.
  const prosecutionShare = courtLoad > 0 ? prosecutable / courtLoad : 0;
  const prosecutionsResolved = processed * prosecutionShare;
  const custodyMult = Math.exp(
    0.32 * saturate(lv('justice.mandatoryMinimums'), 1) - 0.30 * saturate(lv('justice.diversionShare'), 1) - 0.22 * saturate(lv('justice.restorativeJustice'), 1)
  );

  let convictions = 0;
  let admissions = 0;
  let sentenceWeighted = 0;
  for (const type of CRIME_TYPES) {
    // Cases are resolved in roughly the proportions in which they arrive.
    const typeShare = inflow > 0 ? clearedByType[type.id] / inflow : 0;
    const resolved = prosecutionsResolved * typeShare;
    const convicted = resolved * convictionRate;
    const custody = convicted * clamp01(type.custodyShare * custodyMult);
    convictions += convicted;
    admissions += custody;
    sentenceWeighted += custody * type.sentenceYears;
  }

  const sentenceMult = Math.exp(0.38 * lv('justice.sentenceLength') + 0.28 * saturate(lv('justice.mandatoryMinimums'), 1));
  const avgSentence = clamp((admissions > 0 ? sentenceWeighted / admissions : 4.5) * sentenceMult, 0.4, 30);

  // --- capacity under construction --------------------------------------
  const pendingBuild = lv('justice.prisonCapacityBuild');
  if (pendingBuild > 0) j.prisonCapacity += pendingBuild / 4; // beds per year, applied quarterly

  const staffedCapacity = staffOf(wf, 'correctionsOfficer') * BEDS_PER_OFFICER;
  const effectiveCapacity = Math.max(1000, Math.min(j.prisonCapacity, staffedCapacity));
  j.effectiveCapacity = effectiveCapacity;

  // --- stock and flow ---------------------------------------------------
  const paroleMult = 1 + 0.28 * saturate(lv('justice.parolePropensity'), 1);
  const releases = (j.prisonPopulation / avgSentence) * paroleMult;
  j.prisonPopulation = Math.max(5000, j.prisonPopulation + (admissions - releases) / 4);
  j.admissionsPerYear = admissions;
  j.releasesPerYear = releases;
  j.convictionsPerYear = convictions;
  j.avgSentence = avgSentence;

  const overcrowding = j.prisonPopulation / effectiveCapacity;
  j.overcrowding = overcrowding;

  j.jailPretrial = clamp(
    96_000 * Math.exp(-0.5 * saturate(lv('justice.bailReform'), 1)) * Math.pow(Math.max(0.2, j.caseBacklog / state.baseline.caseBacklog), 0.5),
    5_000,
    400_000
  );

  ex.driver('justice.prison', 'Admissions', admissions, 'People entering custody per year.');
  ex.driver('justice.prison', 'Releases', -releases, 'People leaving custody per year.');
  ex.driver('justice.prison', 'Average sentence', avgSentence, 'Years. Longer sentences raise the stock with a lag of years.');
  if (overcrowding > 1.12) {
    ex.note(
      'Justice',
      'Prisons are over capacity',
      `Population is at ${Math.round(overcrowding * 100)}% of usable capacity. Overcrowding suppresses rehabilitation programmes, raises violence inside, and pushes reoffending up after release. ` +
        'Note that usable capacity is limited by corrections officers as well as by beds.',
      'bad'
    );
  }

  // --- rehabilitation and reoffending -----------------------------------
  const rehabTarget = clamp(
    0.22 * Math.exp(0.85 * saturate(lv('justice.rehabCoverage'), 1)) * Math.pow(Math.max(0.2, staffRatio(wf, 'prisonEducator')), 0.5) / Math.pow(Math.max(1, overcrowding), 0.7),
    0.02,
    0.92
  );
  j.rehabCoverage = approach(j.rehabCoverage, rehabTarget, 0.2);

  const supervised = BASE_SUPERVISED * clamp((j.prisonPopulation * 0.6 + releases * 1.4) / (462_000 * 0.6 + 108_000 * 1.4), 0.3, 3);
  j.supervisionCaseload = supervised / Math.max(500, staffOf(wf, 'probationOfficer'));
  const caseloadDelta = j.supervisionCaseload / 118 - 1;

  const recidTarget = clamp(
    0.421 *
      Math.exp(
        -0.34 * ((j.rehabCoverage - 0.22) / 0.22) -
          0.38 * saturate(lv('prevention.reentrySupport'), 1) -
          0.18 * saturate(lv('justice.recordExpungement'), 1) -
          0.12 * saturate(lv('justice.restorativeJustice'), 1) +
          0.28 * Math.max(0, overcrowding - 1) +
          0.16 * clamp(caseloadDelta, -0.6, 1.5) +
          0.22 * clamp(state.economy.unemployment / state.baseline.unemployment - 1, -0.5, 1.5) +
          0.14 * saturate(lv('justice.privatePrisons'), 1) -
          0.12 * saturate(lv('economy.jobTrainingCapacity'), 1)
      ),
    0.12,
    0.78
  );
  j.recidivism3yr = approach(j.recidivism3yr, recidTarget, 0.16);

  ex.driver('justice.recidivism', 'In-prison programmes', -0.34 * ((j.rehabCoverage - 0.22) / 0.22) * 100, 'Education and work inside prison.');
  ex.driver('justice.recidivism', 'Reentry support', -0.38 * saturate(lv('prevention.reentrySupport'), 1) * 100, 'Housing and employment at the point of release.');
  ex.driver('justice.recidivism', 'Overcrowding', 0.28 * Math.max(0, overcrowding - 1) * 100, 'Crowded prisons produce worse outcomes after release.');
  ex.driver('justice.recidivism', 'Supervision caseload', 0.16 * clamp(caseloadDelta, -0.6, 1.5) * 100, 'People per probation officer.');
  ex.driver('justice.recidivism', 'Labour market', 0.22 * clamp(state.economy.unemployment / state.baseline.unemployment - 1, -0.5, 1.5) * 100, 'Employment prospects after release.');

  // The pool of recently released people who will supply a predictable share of
  // next year's offending. This is the feedback edge back into the crime model.
  const poolTarget =
    100 *
    (releases / 108_000) *
    (j.recidivism3yr / 0.421) /
    (1 + 0.45 * saturate(lv('prevention.reentrySupport'), 1) + 0.2 * saturate(lv('justice.recordExpungement'), 1));
  state.pressures.recidivismPool = approach(state.pressures.recidivismPool, clamp(poolTarget, 20, 320), 0.18);

  // --- cost -------------------------------------------------------------
  j.marginalPrisonCost = ((j.prisonPopulation - 218_000) * MARGINAL_PRISONER_COST) / 1e9;

  return j;
}
