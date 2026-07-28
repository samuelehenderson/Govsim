/**
 * The macroeconomy.
 *
 * Kept simple enough to reason about and rich enough to punish the obvious
 * mistakes. Growth is potential growth plus a cycle you do not control, with
 * adjustments for confidence, tax burden and public investment. Unemployment
 * follows output via an Okun-type relationship; inflation follows the output
 * gap and wage pressure.
 *
 * The cycle is the important antagonist. A recession will arrive during your
 * term, it will wreck your deficit projections, and consolidating into it will
 * make things worse. That is not bad luck — it is the job.
 */

import { clamp, clamp01, saturate, approach } from '../util/num.js';

export function simulateEconomy(state, L, rng, ex) {
  const lv = (id) => L.get(id);
  const eco = state.economy;
  const fis = state.fiscal;

  // --- business cycle ---------------------------------------------------
  // A mean-reverting random walk with momentum. Expansions run longer than
  // contractions, which is roughly how real cycles behave.
  const shock = rng.normal() * 0.052;
  eco.cycleVelocity = eco.cycleVelocity * 0.82 - eco.cycle * 0.09 + shock;
  eco.cycle = clamp(eco.cycle + eco.cycleVelocity, -1.4, 1.2);

  // --- potential growth -------------------------------------------------
  const productivityPush =
    0.30 * saturate(lv('economy.productivity'), 1.2) +
    0.26 * saturate(lv('economy.infrastructureInvestment'), 1.2) +
    0.22 * saturate(lv('economy.innovationInvestment'), 1.2) +
    0.16 * saturate(lv('society.educationQuality'), 1.2) +
    0.14 * saturate(lv('economy.jobTrainingCapacity'), 1.2) -
    0.18 * saturate(Math.max(0, lv('economy.regulationBurden')), 1.2) +
    0.10 * saturate(lv('fiscal.procurementEfficiency'), 1.2) -
    0.25 * (state.pressures.corruption / state.baseline.corruption - 1);

  eco.productivityIndex *= 1 + (productivityPush * 0.006 + 0.0022);
  const laborSupplyPush =
    0.35 * saturate(lv('economy.laborSupply'), 1.2) +
    0.25 * saturate(lv('society.childcareAccess'), 1.2) +
    0.18 * saturate(lv('society.healthcareAccess'), 1.2) +
    0.22 * clamp(state.immigration.laborContribution ?? 0, -0.6, 0.9) -
    0.15 * saturate(Math.max(0, lv('immigration.interiorEnforcement')), 1.2);

  eco.potentialGrowth = clamp(1.95 + productivityPush * 0.85 + laborSupplyPush * 0.55, -0.6, 5.2);

  // --- tax drag ---------------------------------------------------------
  // Higher rates reduce activity, with the effect concentrated in corporate and
  // capital taxes where the base is most mobile.
  const t = fis.taxRates;
  const taxDrag =
    0.055 * (t.corporate - 24) + 0.022 * (t.personalIncome - 25) + 0.014 * (t.consumption - 16) + 0.028 * (t.capitalGains - 22) + 0.03 * (t.tariff - 2.5);

  // --- actual growth ----------------------------------------------------
  const confidenceEffect = (eco.businessConfidence - 54) * 0.02;
  const growth =
    eco.potentialGrowth +
    eco.cycle * 2.1 +
    confidenceEffect +
    lv('economy.growthBoost') -
    taxDrag * 0.1 +
    0.35 * saturate(lv('economy.tradeOpenness'), 1) -
    0.4 * clamp(fis.debt / eco.gdp - 0.95, 0, 1.5); // debt overhang, only once it is large

  eco.gdpGrowth = clamp(growth, -7, 8);
  eco.gdp *= 1 + eco.gdpGrowth / 400; // quarterly

  ex.driver('economy.growth', 'Potential growth', eco.potentialGrowth, 'Productivity, labour supply and public capital.');
  ex.driver('economy.growth', 'Business cycle', eco.cycle * 2.1, 'The part you do not control.');
  ex.driver('economy.growth', 'Business confidence', confidenceEffect, 'Investment intentions.');
  ex.driver('economy.growth', 'Tax burden', -taxDrag * 0.1, 'Behavioural response to rates.');
  ex.driver('economy.growth', 'Policy stimulus', lv('economy.growthBoost'), 'Direct growth effects of enacted policy.');

  // --- unemployment (Okun) ---------------------------------------------
  const gap = eco.gdpGrowth - eco.potentialGrowth;
  const structuralRelief = 0.35 * saturate(lv('economy.jobTrainingCapacity'), 1) + 0.2 * saturate(lv('prevention.jobPrograms'), 1);
  const wageFloorCost = 0.32 * saturate(Math.max(0, lv('economy.wageFloorPressure')), 1);
  const unemploymentTarget = clamp(5.6 + (eco.structuralUnemployment ?? 0) - gap * 0.45 - structuralRelief + wageFloorCost + 0.3 * clamp(state.immigration.laborContribution ?? 0, 0, 0.9) * 0.4, 2.2, 22);
  eco.unemployment = approach(eco.unemployment, unemploymentTarget, 0.32);
  eco.youthUnemployment = clamp(
    eco.unemployment * 2.21 * (1 - 0.18 * saturate(lv('prevention.youthPrograms') + lv('economy.jobTrainingCapacity'), 1.2) + 0.15 * saturate(Math.max(0, lv('economy.wageFloorPressure')), 1)),
    3,
    52
  );

  eco.laborForceParticipation = clamp(
    63.1 + 2.4 * saturate(lv('society.childcareAccess'), 1) + 1.4 * saturate(lv('economy.laborSupply'), 1) + 1.1 * saturate(lv('justice.recordExpungement'), 1) -
      1.8 * saturate(Math.max(0, lv('society.discrimination')), 1) -
      0.9 * saturate(Math.max(0, lv('society.povertyRelief')), 1) * 0.4,
    52,
    76
  );

  // --- inflation --------------------------------------------------------
  const inflationTarget = clamp(2.0 + gap * 0.55 + 0.6 * saturate(Math.max(0, lv('economy.wageFloorPressure')), 1) + eco.cycle * 0.8 + 0.35 * (t.consumption - 16) * 0.1, -1.5, 14);
  eco.inflation = approach(eco.inflation, inflationTarget, 0.28);

  // --- distribution -----------------------------------------------------
  const giniTarget = clamp(
    0.381 +
      0.030 * saturate(Math.max(0, lv('society.inequalityPressure')), 1) -
      0.045 * saturate(Math.max(0, -lv('society.inequalityPressure')), 1) -
      0.022 * saturate(lv('society.povertyRelief'), 1) -
      0.016 * saturate(lv('economy.wageFloorPressure'), 1) -
      0.014 * saturate(lv('society.educationQuality'), 1) +
      0.018 * saturate(Math.max(0, lv('economy.housingCostPressure')), 1),
    0.24,
    0.58
  );
  eco.gini = approach(eco.gini, giniTarget, 0.14);

  eco.medianIncome *= 1 + (eco.gdpGrowth / 400) * (1 - (eco.gini - 0.381) * 2.2) + saturate(lv('economy.wageFloorPressure'), 1) * 0.004;

  const povertyTarget = clamp(
    11.8 *
      Math.exp(
        0.55 * (eco.unemployment / state.baseline.unemployment - 1) -
          0.42 * saturate(lv('society.povertyRelief'), 1) -
          0.18 * saturate(lv('society.foodSecurity'), 1) -
          0.16 * saturate(lv('economy.wageFloorPressure'), 1) -
          0.14 * saturate(lv('society.childcareAccess'), 1) +
          0.28 * clamp(eco.gini / 0.381 - 1, -0.4, 1)
      ),
    1.5,
    38
  );
  eco.povertyRate = approach(eco.povertyRate, povertyTarget, 0.22);
  eco.childPovertyRate = clamp(eco.povertyRate * 1.26 * (1 - 0.2 * saturate(lv('society.childcareAccess') + lv('society.foodSecurity'), 1.2)), 1, 45);

  // --- confidence and labour shortage ----------------------------------
  const confidenceTarget = clamp(
    54 +
      18 * saturate(lv('economy.businessConfidence'), 1) -
      14 * saturate(Math.max(0, -lv('economy.businessConfidence')), 1) +
      eco.cycle * 16 -
      0.7 * (t.corporate - 24) -
      8 * saturate(Math.max(0, lv('economy.regulationBurden')), 1) -
      10 * (state.pressures.corruption / state.baseline.corruption - 1) -
      6 * clamp(state.society.unrest / 12 - 1, -0.5, 3),
    5,
    97
  );
  eco.businessConfidence = approach(eco.businessConfidence, confidenceTarget, 0.2);

  eco.laborShortage = clamp(0.18 + (5.6 - eco.unemployment) * 0.11 - (state.immigration.laborContribution ?? 0) * 0.5 + saturate(lv('economy.growthBoost'), 1) * 0.2, -0.9, 1.4);

  if (eco.gdpGrowth < -0.5 && eco.cycle < -0.3) {
    ex.note(
      'Economy',
      'The economy is contracting',
      `Output is shrinking at ${eco.gdpGrowth.toFixed(1)}% annualised. Revenue will fall and welfare spending will rise automatically, so expect the deficit to widen without any decision on your part. ` +
        'Cutting spending into a contraction generally deepens it.',
      'bad'
    );
  }

  return eco;
}
