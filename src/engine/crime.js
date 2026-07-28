/**
 * The crime model.
 *
 * Three stages per turn:
 *
 *   1. Background pressures drift toward the targets your policies imply.
 *      These are slow: firearm prevalence and organised group presence do not
 *      respond to a press conference.
 *   2. Drivers are computed as standardised deviations from campaign start.
 *   3. Each offence type moves toward its own equilibrium, determined by its
 *      own weighted combination of those drivers, then clearance and reporting
 *      rates are recomputed from staffing and trust.
 *
 * The separation of *incidence* from *recorded* crime is deliberate and is one
 * of the things the game most wants to teach. Policies that raise trust raise
 * reporting, so the recorded figures can rise while victimisation falls. A
 * player who reads only the headline number will draw the wrong conclusion —
 * exactly as happens in real political debate.
 */

import { CRIME_TYPES } from '../data/crimeTypes.js';
import { staffRatio } from '../data/personnel.js';
import { clamp, clamp01, saturate, approach } from '../util/num.js';
import { rankContributions } from './explain.js';
import { CRIME_DRIVERS } from '../data/crimeTypes.js';

/**
 * Offences whose volume is defined by what the law prohibits rather than by
 * behaviour. Returns a multiplier on the equilibrium rate.
 */
function legalStatusFactor(typeId, L) {
  const decrim = clamp01(L.get('justice.decriminalizePossession'));
  const cannabis = clamp01(L.get('justice.legalizeCannabis'));
  if (typeId === 'drugPossession') return Math.max(0.03, 1 - 0.92 * decrim - 0.25 * cannabis * (1 - decrim));
  if (typeId === 'drugTrafficking') return Math.max(0.25, 1 - 0.32 * cannabis);
  return 1;
}

/** Signed saturating curve: preserves direction, flattens magnitude. */
const sSat = (x, half = 1, scale = 1.5) => Math.sign(x) * saturate(Math.abs(x), half) * scale;

/** Safe log-ratio expressed in "how many 40% increases is this". */
const logRatio = (value, base, step = 1.4) => {
  if (base <= 0 || value <= 0) return 0;
  return Math.log(value / base) / Math.log(step);
};

// ---------------------------------------------------------------------------
// Stage 1: background pressures
// ---------------------------------------------------------------------------

export function updatePressures(state, L, pressureMods, rng) {
  const p = state.pressures;
  const lv = (id) => L.get(id);
  const mod = (id) => pressureMods[id] ?? 0;
  // Structural bias from the scenario, plus transient pushes from policy.
  const bias = (id) => 1 + (state.pressureBias?.[id] ?? 0);

  // Digital exposure grows regardless of policy. You do not get a vote on
  // whether the economy moves online.
  p.digitalExposure *= 1.0097;

  const gunTarget = 100 * bias('gunPrevalence') * Math.exp(-0.55 * saturate(lv('policing.gunEnforcement'), 1)) * (1 + mod('gunAvailability'));
  p.gunPrevalence = approach(p.gunPrevalence, gunTarget, 0.045);

  const alcoholTarget = 100 * bias('alcoholAvailability') * (1 + mod('alcoholAvailability'));
  p.alcoholAvailability = approach(p.alcoholAvailability, alcoholTarget, 0.08);

  // Legal regulation collapses an illicit market outright; treatment shrinks
  // the demand that sustains it. Interdiction, via `modifies`, slightly raises
  // it — scarcity in an inelastic market raises the value of the trade.
  const illicitTarget =
    100 *
    bias('illicitMarket') *
    Math.exp(-0.48 * clamp01(lv('justice.legalizeCannabis')) - 0.32 * saturate(lv('prevention.substanceTreatment'), 1.1)) *
    (1 + mod('illicitMarket'));
  p.illicitMarket = approach(p.illicitMarket, illicitTarget, 0.06);

  const youthIdle = state.economy.youthUnemployment / state.baseline.youthUnemployment - 1;
  const gangTarget =
    100 *
    bias('gangPresence') *
    Math.exp(
      -0.42 * saturate(lv('policing.gangIntervention') + lv('prevention.violenceInterruption'), 1.2) -
        0.26 * saturate(lv('prevention.youthPrograms') + lv('prevention.jobPrograms'), 1.2) +
        0.30 * (p.illicitMarket / 100 - 1) +
        0.25 * clamp(youthIdle, -0.5, 1.5)
    ) *
    (1 + mod('gangPresence'));
  p.gangPresence = approach(p.gangPresence, gangTarget, 0.05);

  const corruptionTarget =
    state.baseline.corruption *
    bias('corruption') *
    Math.exp(
      -0.55 * saturate(lv('politics.corruptionEnforcement') + 0.6 * lv('politics.transparency') + 0.5 * lv('politics.lobbyingRestriction'), 1.2) +
        0.45 * saturate(Math.max(0, lv('policing.corruptionPressure')), 1) -
        0.30 * saturate(Math.max(0, -lv('policing.corruptionPressure')), 1)
    );
  p.corruption = approach(p.corruption, clamp(corruptionTarget * (1 + mod('corruption')), 2, 95), 0.05);

  // Enforcement chill: the reason a victim without status does not call police.
  const chillTarget = clamp(
    20 * bias('enforcementChill') + 58 * saturate(Math.max(0, lv('immigration.interiorEnforcement')), 1) + 26 * saturate(Math.max(0, lv('immigration.rhetoricHostility')), 1) -
      22 * saturate(Math.max(0, lv('policing.communityTrust')), 1) -
      18 * saturate(Math.max(0, -lv('immigration.interiorEnforcement')), 1),
    2,
    98
  );
  p.enforcementChill = approach(p.enforcementChill, chillTarget, 0.14);

  // Small correlated noise so no two campaigns look identical.
  p.illicitMarket *= 1 + rng.normal() * 0.006;
  p.gangPresence *= 1 + rng.normal() * 0.006;
}

// ---------------------------------------------------------------------------
// Stage 2: drivers
// ---------------------------------------------------------------------------

export function computeDrivers(state, L) {
  const lv = (id) => L.get(id);
  const b = state.baseline;
  const eco = state.economy;
  const soc = state.society;
  const p = state.pressures;
  const wf = state.workforce;

  const officersPer100k = (wf.patrolOfficer.active / state.demographics.population) * 1e5;
  const baseOfficersPer100k = (b.officers / b.population) * 1e5;

  // Average clearance from last turn, weighted by how common each offence is.
  let clearNow = 0;
  let clearBase = 0;
  let weight = 0;
  for (const t of CRIME_TYPES) {
    const w = t.baseRate;
    clearNow += (state.crime[t.id]?.clearance ?? t.baseClearance) * w;
    clearBase += t.baseClearance * w;
    weight += w;
  }
  const avgClearance = weight ? clearNow / weight : 0;
  const avgClearanceBase = weight ? clearBase / weight : 1;

  const preventionEffort =
    0.30 * lv('prevention.youthPrograms') +
    0.26 * lv('prevention.violenceInterruption') +
    0.24 * lv('prevention.communityInvestment') +
    0.20 * lv('prevention.jobPrograms') +
    0.34 * lv('prevention.earlyChildhood') +
    0.20 * lv('prevention.schoolQuality') +
    0.16 * lv('prevention.mentalHealth') +
    0.16 * lv('justice.juvenileDiversion') +
    0.14 * lv('prevention.reentrySupport');

  const financialOversight =
    lv('policing.financialCrimeCapacity') +
    0.9 * (staffRatio(wf, 'financialInvestigator') - 1) +
    0.6 * (staffRatio(wf, 'taxAuditor') - 1) +
    0.5 * (staffRatio(wf, 'regulatoryInspector') - 1) +
    0.5 * lv('fiscal.taxCompliance') +
    0.4 * lv('politics.corruptionEnforcement') -
    0.5 * Math.max(0, -lv('economy.regulationBurden'));

  const cyberEffort = lv('policing.cyberCapacity') + 1.1 * (staffRatio(wf, 'cybercrimeAnalyst') - 1);

  const drivers = {
    economicStress:
      1.3 *
      (0.5 * (eco.unemployment / b.unemployment - 1) +
        0.3 * (eco.povertyRate / b.povertyRate - 1) +
        0.2 * (eco.youthUnemployment / b.youthUnemployment - 1)),
    inequality: 5 * (eco.gini / b.gini - 1),
    youthIdleness: 1.4 * (eco.youthUnemployment / b.youthUnemployment - 1) - 0.35 * saturate(lv('prevention.youthPrograms') + lv('prevention.jobPrograms'), 1.2),
    policeDeterrence:
      logRatio(officersPer100k, baseOfficersPer100k, 1.5) +
      0.62 * saturate(lv('policing.hotSpotTargeting'), 1) +
      0.34 * sSat(lv('policing.presence'), 1, 1) -
      0.18 * saturate(Math.max(0, lv('policing.legitimacyRisk')), 1),
    clearanceCertainty: 2.5 * (avgClearance / avgClearanceBase - 1),
    incapacitation: logRatio(
      state.justice.prisonPopulation / state.demographics.population,
      b.prisonPopulation / b.population,
      1.4
    ),
    // Saturating: a collapsing court system genuinely weakens deterrence, but
    // the effect has to level off. Without this, a police surge that congests
    // the courts would push every offence type up without limit, including ones
    // the courts were never going to reach.
    impunity: sSat(
      0.6 * (state.justice.avgMonthsToTrial / 11.4 - 1) +
        0.4 * logRatio(state.justice.caseBacklog / state.demographics.population, b.caseBacklog / b.population, 1.6),
      1.4,
      1.3
    ),
    addiction: 2.2 * ((1 - soc.treatmentCapacity) / (1 - b.treatmentCapacity) - 1),
    mentalHealthGap: 1.6 * ((1 - soc.mentalHealthAccess) / (1 - b.mentalHealthAccess) - 1),
    housingStress: 1.4 * (0.5 * (soc.homelessness / b.homelessness - 1) + 0.5 * (soc.rentBurden / b.rentBurden - 1)),
    gunAvailability: 2 * (p.gunPrevalence / 100 - 1),
    alcoholAvailability: 2 * (p.alcoholAvailability / 100 - 1),
    socialCohesion: 2.2 * (soc.socialCohesion / b.socialCohesion - 1),
    educationQuality: 2.5 * (soc.educationIndex / b.educationIndex - 1),
    preventionPrograms: sSat(preventionEffort, 1.4, 1.6),
    gangPresence: 2 * (p.gangPresence / 100 - 1),
    digitalExposure: 1.5 * (p.digitalExposure / 100 - 1),
    cyberDefense: sSat(cyberEffort, 1.1, 1.8),
    financialOversight: sSat(financialOversight, 1.2, 1.7),
    corruptionCulture: 1.5 * (p.corruption / b.corruption - 1),
    borderControl: sSat(lv('immigration.borderEnforcement') + 0.7 * (staffRatio(wf, 'borderAgent') - 1), 1, 1.5),
    illicitMarket: 2 * (p.illicitMarket / 100 - 1),
    recidivismPool: 1.5 * (p.recidivismPool / 100 - 1),
    builtEnvironment: sSat(lv('prevention.builtEnvironment'), 1, 1.6),
    trafficEnforcement: sSat(lv('policing.trafficEnforcement') + 0.35 * (staffRatio(wf, 'patrolOfficer') - 1), 1, 1.6),
    leadAndPollution: 1.5 * ((b.airQualityIndex - state.environment.airQualityIndex) / b.airQualityIndex),
    dvServices: sSat(lv('prevention.dvServices'), 1, 1.6),
    discrimination: 1.5 * (soc.discrimination / b.discrimination - 1),
    enforcementChill: 0.9 * (p.enforcementChill / b.enforcementChill - 1),
  };

  for (const key of Object.keys(drivers)) {
    drivers[key] = clamp(Number.isFinite(drivers[key]) ? drivers[key] : 0, -3, 3);
  }
  return drivers;
}

// ---------------------------------------------------------------------------
// Clearance and reporting
// ---------------------------------------------------------------------------

/** Specialist investigative capacity relevant to a specific offence type. */
function specialistInput(typeId, L, wf) {
  const lv = (id) => L.get(id);
  switch (typeId) {
    case 'cybercrime':
      return lv('policing.cyberCapacity') + 1.1 * (staffRatio(wf, 'cybercrimeAnalyst') - 1);
    case 'fraud':
      return lv('policing.financialCrimeCapacity') + 1.0 * (staffRatio(wf, 'financialInvestigator') - 1) + 0.4 * (staffRatio(wf, 'taxAuditor') - 1);
    case 'organizedCrime':
      return lv('policing.organizedCrimeCapacity') + 0.8 * (staffRatio(wf, 'financialInvestigator') - 1);
    case 'publicCorruption':
      return lv('politics.corruptionEnforcement') + 1.2 * (staffRatio(wf, 'corruptionInvestigator') - 1);
    case 'humanTrafficking':
      return lv('policing.traffickingCapacity') + 1.2 * (staffRatio(wf, 'traffickingInvestigator') - 1);
    case 'gangViolence':
      return lv('policing.gangIntervention') + 0.4 * lv('prevention.violenceInterruption');
    case 'drugTrafficking':
      return 0.6 * lv('policing.organizedCrimeCapacity') + 0.4 * lv('immigration.borderEnforcement') + 0.4 * (staffRatio(wf, 'borderAgent') - 1);
    case 'vehicleTheft':
      return 0.4 * lv('policing.organizedCrimeCapacity');
    default:
      return 0;
  }
}

const DEFAULT_REPORTING_DRIVERS = { trust: 0.25, enforcementChill: -0.22, discrimination: -0.1 };

export function computeClearanceInputs(state, L, drivers, recordedVolumeRatio) {
  const wf = state.workforce;
  const lv = (id) => L.get(id);

  const trust = sSat(
    lv('policing.communityTrust') +
      0.8 * (staffRatio(wf, 'communityLiaison') - 1) -
      0.9 * Math.max(0, lv('policing.legitimacyRisk')) -
      0.5 * Math.max(0, drivers.enforcementChill) -
      0.3 * Math.max(0, drivers.discrimination),
    1,
    1.3
  );

  // Investigative and forensic capacity are per-case, not absolute: solving
  // more crime with the same detectives is not something you can simply decide.
  const caseLoadFactor = Math.max(0.35, recordedVolumeRatio);
  const investigative = sSat(
    logRatio(staffRatio(wf, 'detective') / caseLoadFactor, 1, 1.4) + 0.7 * saturate(lv('policing.clearanceBoost'), 1),
    1.2,
    1.3
  );
  const forensic = sSat(
    logRatio(staffRatio(wf, 'forensicTechnician') / caseLoadFactor, 1, 1.4) + 0.7 * saturate(lv('policing.forensicCapacity'), 1),
    1.2,
    1.3
  );
  const witness = sSat(lv('policing.witnessProtection') + 0.35 * trust, 1, 1.3);

  return { trust, investigative, forensic, witness };
}

// ---------------------------------------------------------------------------
// Stage 3: the offence loop
// ---------------------------------------------------------------------------

export function simulateCrime(state, L, drivers, rng, ex) {
  const pop = state.demographics.population;
  const years = state.meta.turn / 4;

  // Volume ratio against campaign start, used to scale per-case capacity.
  // Everything is benchmarked against the country you actually inherited, which
  // differs by scenario — otherwise a campaign that starts mid-crime-wave would
  // be permanently scored against a baseline it never had.
  const inherited = state.inherited ?? state.baseline;
  let recordedNow = 0;
  let recordedBase = 0;
  for (const t of CRIME_TYPES) {
    const startRate = inherited.crime[t.id]?.rate ?? t.baseRate;
    recordedNow += state.crime[t.id]?.recorded ?? startRate * t.reporting;
    recordedBase += startRate * t.reporting;
  }
  const volumeRatio = recordedBase ? recordedNow / recordedBase : 1;

  const inputs = computeClearanceInputs(state, L, drivers, volumeRatio);

  let totalIncidents = 0;
  let totalRecorded = 0;
  let harmNow = 0;
  let harmBase = 0;
  let economicCost = 0;
  let clearedCases = 0;
  const perType = {};

  for (const type of CRIME_TYPES) {
    const cs = state.crime[type.id];

    // -- incidence ------------------------------------------------------
    const contributions = rankContributions(type.drivers, drivers);
    let pressure = contributions.reduce((a, c) => a + c.contribution, 0);
    pressure = clamp(pressure, -2.4, 2.4);

    const drift = type.baseDrift ? Math.pow(1 + type.baseDrift, years) : 1;
    // Some offences exist only because they are criminalised. Decriminalising
    // possession does not change how many people use drugs; it changes how many
    // of them are committing an offence. Legal cannabis does the same to part
    // of the trafficking market.
    const equilibrium = type.baseRate * Math.exp(pressure) * drift * legalStatusFactor(type.id, L);
    let rate = approach(cs.rate, equilibrium, type.adjustSpeed);
    rate *= 1 + rng.normal() * 0.011; // measurement and real-world noise
    rate = Math.max(type.baseRate * 0.04, rate);

    // -- clearance ------------------------------------------------------
    const specialist = specialistInput(type.id, L, state.workforce);
    const sens = type.clearance || {};
    const clearanceScore =
      (sens.trust ?? 0) * inputs.trust +
      (sens.investigative ?? 0) * inputs.investigative +
      (sens.forensic ?? 0) * inputs.forensic +
      (sens.witness ?? 0) * inputs.witness +
      (sens.specialist ?? 0) * sSat(specialist, 1.1, 1.4);
    const clearance = clamp(type.baseClearance * Math.exp(0.58 * clearanceScore), 0.015, 0.95);

    // -- reporting ------------------------------------------------------
    const rd = type.reportingDrivers || DEFAULT_REPORTING_DRIVERS;
    const reportingShift =
      (rd.trust ?? 0) * inputs.trust +
      (rd.dvServices ?? 0) * sSat(L.get('prevention.dvServices'), 1, 1.2) +
      (rd.enforcementChill ?? 0) * Math.max(0, drivers.enforcementChill) +
      (rd.discrimination ?? 0) * drivers.discrimination;
    const reporting = clamp(type.reporting * (1 + 0.45 * reportingShift), 0.04, 1);

    cs.rate = rate;
    cs.clearance = clearance;
    cs.reporting = reporting;
    cs.recorded = rate * reporting;
    cs.lastPressure = pressure;
    cs.equilibrium = equilibrium;

    const incidents = (rate * pop) / 1e5;
    totalIncidents += incidents;
    totalRecorded += (cs.recorded * pop) / 1e5;
    harmNow += rate * type.harm;
    harmBase += (inherited.crime[type.id]?.rate ?? type.baseRate) * type.harm;
    economicCost += (incidents * type.costPer) / 1e6; // thousands -> billions
    clearedCases += ((cs.recorded * pop) / 1e5) * clearance;

    perType[type.id] = { rate, clearance, reporting, incidents, pressure, contributions: contributions.slice(0, 5) };

    // Explanation entries, in units the player sees: percent change in rate.
    const inheritedRate = inherited.crime[type.id]?.rate ?? type.baseRate;
    const pctChange = ((rate - inheritedRate) / inheritedRate) * 100;
    ex.driver(`crime.${type.id}`, 'Change since you took office', pctChange, 'Percent change in true incidence.');
    for (const c of contributions.slice(0, 6)) {
      const label = CRIME_DRIVERS[c.id]?.label ?? c.id;
      ex.driver(
        `crime.${type.id}`,
        label,
        c.contribution * 100,
        `${CRIME_DRIVERS[c.id]?.help ?? ''} Weight ${c.weight > 0 ? '+' : ''}${c.weight.toFixed(2)}, current level ${c.value.toFixed(2)}.`
      );
    }
  }

  const harmIndex = harmBase ? (harmNow / harmBase) * 100 : 100;

  state.crimeStats = {
    totalIncidents,
    totalRecorded,
    harmIndex,
    economicCost,
    clearedCases,
    avgClearance: totalRecorded ? clearedCases / totalRecorded : 0,
    volumeRatio,
    inputs,
    perType,
    reportingGap: totalIncidents ? 1 - totalRecorded / totalIncidents : 0,
  };

  // The lesson that most often surprises players, surfaced explicitly.
  const trueChange = (harmIndex - 100).toFixed(1);
  const recordedChange = (((totalRecorded / pop) * 1e5 / recordedBase - 1) * 100).toFixed(1);
  if (Math.abs(Number(trueChange) - Number(recordedChange)) > 4) {
    ex.note(
      'Crime',
      'Recorded crime and actual crime are diverging',
      `Harm-weighted victimisation is ${trueChange}% against your starting position, while recorded offences are ${recordedChange}%. ` +
        `The gap is reporting behaviour: ${
          Number(recordedChange) > Number(trueChange)
            ? 'more victims are coming forward, which pushes recorded crime up even as real victimisation falls.'
            : 'fewer victims are reporting, which flatters your statistics while people are still being harmed.'
        }`,
      Number(recordedChange) > Number(trueChange) ? 'good' : 'bad'
    );
  }

  return state.crimeStats;
}
