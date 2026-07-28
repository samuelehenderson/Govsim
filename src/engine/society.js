/**
 * Health, housing, education, cohesion and the environment.
 *
 * These are the slow variables. Almost nothing here responds within a year,
 * and several things (education quality, life expectancy) respond over a
 * decade. They matter anyway, because they are the drivers the crime and
 * economy models lean on hardest.
 */

import { staffRatio } from '../data/personnel.js';
import { clamp, clamp01, saturate, approach } from '../util/num.js';

export function simulateSociety(state, L, drivers, rng, ex) {
  const lv = (id) => L.get(id);
  const wf = state.workforce;
  const soc = state.society;
  const env = state.environment;

  // --- health -----------------------------------------------------------
  const accessTarget = clamp01(
    0.82 + 0.15 * saturate(lv('society.healthcareAccess'), 1) - 0.12 * saturate(Math.max(0, -lv('society.healthcareAccess')), 1) + 0.05 * (staffRatio(wf, 'publicHealthNurse') - 1)
  );
  soc.healthcareAccess = approach(soc.healthcareAccess, accessTarget, 0.14);

  const mhTarget = clamp01(
    0.44 * Math.exp(0.55 * saturate(lv('prevention.mentalHealth'), 1)) * Math.pow(Math.max(0.2, staffRatio(wf, 'mentalHealthClinician')), 0.55)
  );
  soc.mentalHealthAccess = approach(soc.mentalHealthAccess, mhTarget, 0.13);

  const treatmentTarget = clamp01(
    0.31 * Math.exp(0.6 * saturate(lv('prevention.substanceTreatment'), 1)) * Math.pow(Math.max(0.2, staffRatio(wf, 'addictionCounselor')), 0.6)
  );
  soc.treatmentCapacity = approach(soc.treatmentCapacity, treatmentTarget, 0.15);

  const overdoseTarget = clamp(
    21.4 *
      Math.exp(
        -0.62 * saturate(lv('prevention.harmReduction'), 1) -
          0.34 * ((soc.treatmentCapacity - 0.31) / 0.31) -
          0.14 * saturate(lv('society.publicHealth'), 1) +
          0.22 * clamp(state.economy.unemployment / state.baseline.unemployment - 1, -0.5, 1.5) +
          0.16 * clamp(state.pressures.illicitMarket / 100 - 1, -0.5, 1)
      ),
    1.2,
    80
  );
  soc.overdoseDeaths = approach(soc.overdoseDeaths, overdoseTarget, 0.2);

  const lifeTarget = clamp(
    79.1 +
      2.6 * (soc.healthcareAccess - 0.82) * 3 +
      1.4 * saturate(lv('society.publicHealth'), 1) +
      0.9 * saturate(lv('environment.airQuality'), 1) -
      0.06 * (soc.overdoseDeaths - 21.4) -
      0.9 * clamp(state.economy.povertyRate / 11.8 - 1, -0.5, 2),
    62,
    92
  );
  soc.lifeExpectancy = approach(soc.lifeExpectancy, lifeTarget, 0.07);

  // --- education --------------------------------------------------------
  const pupils = state.demographics.population * state.demographics.youthShare * 0.62;
  soc.studentTeacherRatio = clamp(pupils / Math.max(20_000, wf.teacher.active), 8, 42);
  const eduTarget = clamp(
    100 *
      Math.exp(
        0.28 * saturate(lv('society.educationQuality'), 1) +
          0.22 * saturate(lv('prevention.schoolQuality'), 1) +
          0.18 * saturate(lv('prevention.earlyChildhood'), 1) -
          0.30 * (soc.studentTeacherRatio / 17.6 - 1) -
          0.16 * clamp(state.economy.childPovertyRate / 14.9 - 1, -0.5, 1.5) +
          0.08 * saturate(lv('society.foodSecurity'), 1) +
          0.06 * saturate(lv('environment.airQuality'), 1)
      ),
    52,
    175
  );
  // Education moves slowly because it is a stock of accumulated schooling, not
  // a flow. This is why school policy never pays off within one term.
  soc.educationIndex = approach(soc.educationIndex, eduTarget, 0.055);
  soc.graduationRate = clamp01(0.847 * Math.pow(soc.educationIndex / 100, 0.45));

  // --- housing ----------------------------------------------------------
  const starts = clamp(
    240_000 * (1 + 0.6 * saturate(lv('economy.businessConfidence'), 1)) * Math.pow(Math.max(0.3, staffRatio(wf, 'housingInspector')), 0.3) + lv('society.housingSupply'),
    20_000,
    900_000
  );
  soc.housingStarts = approach(soc.housingStarts, starts, 0.3);
  // New households needed per year: population growth divided by average
  // household size, plus replacement of stock lost from the existing supply.
  const populationGrowth = (state.demographics.population * (state.demographics.birthRate - state.demographics.deathRate)) / 1000 + (state.immigration.netMigration ?? 0);
  const householdGrowth = Math.max(50_000, populationGrowth / 2.4 + state.demographics.population * 0.00095);
  const supplyGap = (soc.housingStarts - householdGrowth) / Math.max(1, householdGrowth);
  soc.housingUnitsPerThousand += ((soc.housingStarts - householdGrowth) / state.demographics.population) * 1000 * 0.25;

  const rentTarget = clamp(
    0.312 * Math.exp(-0.28 * clamp(supplyGap, -0.8, 1.2) + 0.25 * saturate(Math.max(0, lv('economy.housingCostPressure')), 1) - 0.3 * saturate(Math.max(0, -lv('economy.housingCostPressure')), 1)),
    0.16,
    0.62
  );
  soc.rentBurden = approach(soc.rentBurden, rentTarget, 0.13);

  const homelessTarget = clamp(
    174 *
      Math.exp(
        -0.62 * saturate(lv('society.homelessnessServices'), 1) +
          0.55 * (soc.rentBurden / 0.312 - 1) +
          0.3 * clamp(state.economy.povertyRate / 11.8 - 1, -0.5, 2) -
          0.25 * ((soc.mentalHealthAccess - 0.44) / 0.44) -
          0.18 * ((soc.treatmentCapacity - 0.31) / 0.31)
      ),
    12,
    900
  );
  soc.homelessness = approach(soc.homelessness, homelessTarget, 0.18);

  soc.childcareAccess = approach(soc.childcareAccess, clamp01(0.38 + 0.45 * saturate(lv('society.childcareAccess'), 1)), 0.16);
  soc.foodInsecurity = approach(
    soc.foodInsecurity,
    clamp01(0.094 * Math.exp(-0.5 * saturate(lv('society.foodSecurity'), 1) + 0.4 * clamp(state.economy.povertyRate / 11.8 - 1, -0.5, 2))),
    0.2
  );

  // --- environment ------------------------------------------------------
  env.renewableShare = approach(env.renewableShare, clamp01(0.29 + 0.42 * saturate(lv('environment.renewableShare'), 1)), 0.08);
  env.co2PerCapita = approach(
    env.co2PerCapita,
    clamp(9.4 * Math.exp(-0.45 * saturate(lv('environment.emissionsCut'), 1) - 0.5 * (env.renewableShare - 0.29) + 0.12 * clamp(state.economy.gdpGrowth / 2.1 - 1, -1, 2)), 1.2, 22),
    0.1
  );
  env.airQualityIndex = approach(
    env.airQualityIndex,
    clamp(62 * Math.exp(0.3 * saturate(lv('environment.airQuality'), 1) - 0.22 * saturate(Math.max(0, -lv('environment.airQuality')), 1) - 0.1 * (env.co2PerCapita / 9.4 - 1)), 18, 99),
    0.12
  );
  env.waterQuality = approach(env.waterQuality, clamp(74 + 20 * saturate(lv('environment.waterQuality'), 1) - 12 * saturate(Math.max(0, lv('economy.regulationBurden')), 1) * 0.5, 25, 99), 0.1);
  env.protectedLand = approach(env.protectedLand, clamp01(0.14 + 0.16 * saturate(lv('environment.landProtection'), 1)), 0.09);
  env.resilienceIndex = approach(env.resilienceIndex, clamp(38 + 45 * saturate(lv('environment.disasterResilience'), 1), 8, 98), 0.11);

  // --- cohesion, trust, liberties, unrest -------------------------------
  const cohesionTarget = clamp(
    56 *
      Math.exp(
        0.22 * saturate(lv('society.socialCohesion'), 1) +
          0.14 * saturate(lv('prevention.communityInvestment'), 1) +
          0.12 * saturate(lv('immigration.integrationSupport'), 1) -
          0.28 * (soc.discrimination / state.baseline.discrimination - 1) -
          0.24 * clamp(state.economy.gini / 0.381 - 1, -0.4, 1) -
          0.16 * clamp(soc.unrest / 12 - 1, -0.5, 3) * 0.4 +
          0.10 * ((state.immigration.integrationIndex - 52) / 52)
      ),
    12,
    96
  );
  soc.socialCohesion = approach(soc.socialCohesion, cohesionTarget, 0.09);

  const discriminationTarget = clamp(
    34 *
      Math.exp(
        0.42 * saturate(Math.max(0, lv('society.discrimination')), 1) +
          0.30 * saturate(Math.max(0, lv('immigration.rhetoricHostility')), 1) -
          0.32 * saturate(Math.max(0, -lv('society.discrimination')), 1) -
          0.18 * saturate(lv('immigration.integrationSupport'), 1) -
          0.12 * saturate(lv('society.civilLiberties'), 1)
      ),
    5,
    92
  );
  soc.discrimination = approach(soc.discrimination, discriminationTarget, 0.13);

  soc.civilLiberties = approach(
    soc.civilLiberties,
    clamp(71 + 20 * saturate(lv('society.civilLiberties'), 1) - 26 * saturate(Math.max(0, -lv('society.civilLiberties')), 1) - 8 * saturate(Math.max(0, lv('policing.legitimacyRisk')), 1), 10, 99),
    0.15
  );

  const trustTarget = clamp(
    41 *
      Math.exp(
        0.26 * saturate(lv('politics.transparency'), 1) +
          0.20 * saturate(lv('society.trustInGovernment'), 1) +
          0.18 * saturate(lv('politics.corruptionEnforcement'), 1) -
          0.40 * (state.pressures.corruption / state.baseline.corruption - 1) -
          0.16 * clamp(state.politics.scandalPressure / 20, 0, 1.5) +
          0.12 * ((state.politics.approval - 51) / 51)
      ),
    8,
    92
  );
  soc.trustInGovernment = approach(soc.trustInGovernment, trustTarget, 0.12);

  const unrestTarget = clamp(
    12 *
      Math.exp(
        0.5 * clamp(state.economy.unemployment / state.baseline.unemployment - 1, -0.5, 2) +
          0.42 * saturate(Math.max(0, lv('policing.legitimacyRisk')), 1) +
          0.34 * (soc.discrimination / state.baseline.discrimination - 1) +
          0.30 * clamp(state.economy.gini / 0.381 - 1, -0.4, 1.2) +
          0.26 * clamp(state.economy.inflation / 2.4 - 1, -0.5, 2) -
          0.30 * ((soc.socialCohesion - 56) / 56) -
          0.20 * ((soc.trustInGovernment - 41) / 41)
      ),
    1,
    99
  );
  soc.unrest = approach(soc.unrest, unrestTarget, 0.2);

  if (soc.unrest > 45) {
    ex.note(
      'Society',
      'Civil unrest is rising',
      `Unrest is at ${Math.round(soc.unrest)}/100. Sustained unrest damages business confidence, and a heavy-handed response typically raises it further rather than suppressing it.`,
      'bad'
    );
  }

  ex.driver('society.cohesion', 'Discrimination', -0.28 * (soc.discrimination / state.baseline.discrimination - 1) * 100, 'Unequal treatment corrodes shared identity.');
  ex.driver('society.cohesion', 'Inequality', -0.24 * clamp(state.economy.gini / 0.381 - 1, -0.4, 1) * 100, 'The income gap.');
  ex.driver('society.cohesion', 'Community investment', 0.14 * saturate(lv('prevention.communityInvestment'), 1) * 100, 'Money and control placed locally.');

  return soc;
}
