/**
 * Immigration and population.
 *
 * A note on one modelling decision, because it is the most consequential one
 * in the game and players deserve to have it stated rather than hidden:
 *
 * **This model applies no direct offending-propensity effect to migrants.**
 * The weight of research finds immigrant populations offend at rates at or
 * below those of comparable native-born populations, and finds no reliable
 * association between immigration levels and crime rates. So immigration
 * reaches crime here only through channels that are actually evidenced:
 *
 *   - population growth changes the denominator of every per-capita rate;
 *   - labour supply affects unemployment and wages, which affect offending;
 *   - enforcement posture affects whether victims and witnesses talk to police,
 *     which affects clearance rates and trafficking detection;
 *   - hostile rhetoric raises discrimination, which lowers cohesion.
 *
 * Meanwhile `perceivedCrimeLink` — what voters believe about migration and
 * crime — moves largely with rhetoric and media coverage, and barely at all
 * with the measured figures. That divergence is not a bug. It is the single
 * most useful thing this file has to teach.
 */

import { staffRatio } from '../data/personnel.js';
import { clamp, clamp01, saturate, approach } from '../util/num.js';

export function simulateImmigration(state, L, drivers, rng, ex) {
  const lv = (id) => L.get(id);
  const wf = state.workforce;
  const im = state.immigration;
  const dem = state.demographics;

  // --- legal admissions -------------------------------------------------
  const quota = Math.max(0, 420_000 + lv('immigration.legalQuotaDelta') + lv('immigration.refugeeAdmissions'));
  const processingCapacity =
    398_000 * Math.pow(Math.max(0.15, staffRatio(wf, 'visaProcessor')), 0.75) * (1 + 0.45 * saturate(lv('immigration.visaProcessing'), 1));
  im.legalQuota = quota;
  im.legalAdmissions = Math.min(quota, processingCapacity);
  im.visaBacklog = Math.max(0, im.visaBacklog + (quota - processingCapacity) * 0.25);

  if (quota > processingCapacity * 1.05) {
    ex.note(
      'Immigration',
      'Admissions are capped by processing, not by policy',
      `Your ceiling is ${Math.round(quota).toLocaleString()} but you can only process ${Math.round(processingCapacity).toLocaleString()}. ` +
        'Raising the quota further changes nothing until you hire visa processing officers.',
      'bad'
    );
  }

  // --- asylum -----------------------------------------------------------
  const claims = im.irregularArrivals * 0.55 + 62_000;
  const asylumCapacity =
    210_000 *
    Math.pow(Math.max(0.15, staffRatio(wf, 'asylumOfficer')), 0.55) *
    Math.pow(Math.max(0.15, staffRatio(wf, 'immigrationJudge')), 0.45) *
    (1 + 0.5 * saturate(lv('immigration.asylumThroughput'), 1));
  im.asylumDecisionsPerYear = Math.min(asylumCapacity, im.asylumBacklog + claims);
  im.asylumBacklog = Math.max(0, im.asylumBacklog + (claims - im.asylumDecisionsPerYear) * 0.25);
  im.asylumWaitYears = clamp(im.asylumBacklog / Math.max(1, asylumCapacity), 0.1, 12);
  const grants = im.asylumDecisionsPerYear * im.asylumGrantRate;

  ex.driver('immigration.backlog', 'New claims', claims, 'Asylum claims lodged per year.');
  ex.driver('immigration.backlog', 'Decisions', -im.asylumDecisionsPerYear, 'Determined by asylum officers and immigration judges.');
  if (im.asylumWaitYears > 2.5) {
    ex.note(
      'Immigration',
      'The asylum backlog is manufacturing a limbo population',
      `Average wait is ${im.asylumWaitYears.toFixed(1)} years. People waiting cannot work legally, cannot be removed, and cost the state money throughout. ` +
        'Asylum officers are among the cheapest hires available and this backlog is the reason.',
      'bad'
    );
  }

  // --- irregular arrivals ----------------------------------------------
  const borderEffort = saturate(lv('immigration.borderEnforcement') + 0.7 * (staffRatio(wf, 'borderAgent') - 1), 1.1);
  const laborPull = clamp(state.economy.laborShortage, -0.5, 1.2);
  const pathwayPull = saturate(lv('immigration.pathwayToStatus'), 1);
  const verification = saturate(lv('immigration.employerVerification'), 1);

  const arrivalsTarget =
    165_000 *
    im.globalPushFactor *
    Math.exp(-0.62 * borderEffort) *
    (1 + 0.38 * laborPull) *
    (1 + 0.22 * pathwayPull) * // regularisation does create some expectation of future regularisation
    (1 - 0.33 * verification);
  im.irregularArrivals = approach(im.irregularArrivals, Math.max(8_000, arrivalsTarget), 0.35) * (1 + rng.normal() * 0.03);

  // --- removals ---------------------------------------------------------
  const interior = saturate(Math.max(0, lv('immigration.interiorEnforcement')), 1);
  im.deportations =
    74_000 *
    Math.exp(0.75 * interior) *
    Math.pow(Math.max(0.15, staffRatio(wf, 'immigrationJudge')), 0.5) *
    (1 + 0.25 * saturate(lv('immigration.detentionCapacity') / 20_000, 1));
  im.detentionPopulation = clamp(22_000 * (1 + 0.9 * interior) + lv('immigration.detentionCapacity') * 0.3, 2_000, 220_000);

  // --- undocumented stock ----------------------------------------------
  const regularizations = dem.undocumented * 0.09 * pathwayPull;
  const voluntaryDeparture = dem.undocumented * (0.018 + 0.02 * interior);
  const netUndocumented = (im.irregularArrivals * (1 - im.asylumGrantRate * 0.45) - im.deportations - regularizations - voluntaryDeparture) / 4;
  dem.undocumented = Math.max(50_000, dem.undocumented + netUndocumented);

  dem.foreignBornLegal += (im.legalAdmissions + grants + regularizations) / 4;
  dem.naturalizationsPerYear = 148_000 * (1 + 0.3 * saturate(lv('immigration.integrationSupport'), 1)) * Math.pow(Math.max(0.2, staffRatio(wf, 'visaProcessor')), 0.4);

  // --- population -------------------------------------------------------
  const naturalChange = (dem.population * (dem.birthRate - dem.deathRate)) / 1000;
  const netMigration = im.legalAdmissions + grants + im.irregularArrivals - im.deportations - voluntaryDeparture;
  dem.population = Math.max(1e6, dem.population + (naturalChange + netMigration) / 4);
  im.netMigration = netMigration;

  // --- integration ------------------------------------------------------
  const integrationTarget = clamp(
    52 *
      Math.exp(
        0.45 * saturate(lv('immigration.integrationSupport'), 1) +
          0.28 * saturate(lv('immigration.credentialRecognition'), 1) +
          0.25 * saturate(lv('immigration.workPermitAccess'), 1) +
          0.18 * saturate(lv('immigration.skilledPreference'), 1) -
          0.35 * (state.society.discrimination / state.baseline.discrimination - 1) -
          0.2 * clamp(im.asylumWaitYears / 3 - 1, -0.5, 1.5)
      ),
    8,
    98
  );
  im.integrationIndex = approach(im.integrationIndex, integrationTarget, 0.12);

  im.workPermitMonths = clamp(
    8.4 * Math.exp(-0.7 * saturate(lv('immigration.workPermitAccess'), 1) - 0.3 * saturate(lv('immigration.asylumThroughput'), 1)),
    0.5,
    36
  );

  // --- fiscal and labour contribution ----------------------------------
  // Someone with the legal right to work pays tax. Someone stuck in a backlog
  // works informally or not at all. This is where processing capacity pays for
  // itself, and it is why enforcement-only strategies cost more than they save.
  const workingShare = clamp01(0.42 + 0.3 * (im.integrationIndex / 100) - 0.2 * clamp01(im.workPermitMonths / 12));
  const legalWorkers = (dem.foreignBornLegal * 0.62 + dem.undocumented * 0.72) * workingShare;
  // Selecting on skills raises earnings per arrival, and therefore tax paid per
  // arrival, without changing how many people you admit.
  const skillPremium = 1 + 0.35 * saturate(lv('immigration.skilledPreference'), 1);
  im.fiscalContribution = (legalWorkers * 9_400 * skillPremium) / 1e9 - (dem.undocumented * 0.72 * 1_800) / 1e9;
  im.laborContribution = clamp((netMigration / 420_000) * 0.35 * skillPremium, -0.6, 0.9);

  // --- public opinion ---------------------------------------------------
  const volumeVsBaseline = (im.legalAdmissions + im.irregularArrivals) / (398_000 + 165_000) - 1;
  const supportTarget = clamp(
    46 -
      26 * saturate(Math.max(0, lv('immigration.rhetoricHostility')), 1) +
      14 * saturate(Math.max(0, -lv('immigration.rhetoricHostility')), 1) -
      18 * clamp(volumeVsBaseline, -0.5, 1.5) +
      16 * ((im.integrationIndex - 52) / 52) -
      12 * clamp(state.economy.unemployment / state.baseline.unemployment - 1, -0.5, 1.5) +
      10 * clamp(im.asylumWaitYears < 1.5 ? 1 : -0.4, -1, 1) * 0.5,
    3,
    97
  );
  im.publicSupport = approach(im.publicSupport, supportTarget, 0.16);

  // Belief that migration drives crime, which moves with rhetoric far more than
  // with the crime statistics themselves.
  const perceivedTarget = clamp(
    38 +
      34 * saturate(Math.max(0, lv('immigration.rhetoricHostility')), 1) -
      16 * saturate(Math.max(0, -lv('immigration.rhetoricHostility')), 1) +
      18 * clamp((state.crimeStats?.harmIndex ?? 100) / 100 - 1, -0.5, 1.5) +
      10 * clamp(volumeVsBaseline, -0.5, 1.5) -
      10 * ((im.integrationIndex - 52) / 52),
    3,
    97
  );
  im.perceivedCrimeLink = approach(im.perceivedCrimeLink, perceivedTarget, 0.18);

  if (im.perceivedCrimeLink > 55 && (state.crimeStats?.harmIndex ?? 100) < 100) {
    ex.note(
      'Immigration',
      'Perception and measurement have come apart',
      `${Math.round(im.perceivedCrimeLink)}% of the public now links migration to crime, while harm-weighted crime is actually ${(100 - state.crimeStats.harmIndex).toFixed(
        1
      )}% below where you started. ` + 'Belief on this question tracks political messaging rather than the statistics, which is worth knowing before you decide how to respond to it.',
      'warn'
    );
  }

  if (interior > 0.5) {
    ex.note(
      'Immigration',
      'Enforcement is suppressing crime reporting',
      `Enforcement chill is at ${Math.round(state.pressures.enforcementChill)}/100. Victims and witnesses in immigrant communities — including citizens in mixed-status households — are less likely to contact police. ` +
        'Expect clearance rates to fall and trafficking to become harder to detect even as removals rise.',
      'warn'
    );
  }

  return im;
}
