/**
 * Public opinion, political capital and elections.
 *
 * Factions do not evaluate your record as a whole. Each one weighs a handful of
 * indicators it actually cares about and ignores everything else, which is why
 * a genuinely good term can still lose an election: the coalition that elected
 * you cares about four numbers, and you improved the other twenty.
 *
 * Two forces act on each faction: the *outcomes* it cares about, and a decaying
 * *memory* of the individual policies you enacted. Announcing something popular
 * buys a burst of support that fades; delivering results moves the baseline.
 */

import { FACTIONS, FACTION_WEIGHT, POLICY_BY_ID } from '../data/policies.js';
import { clamp, clamp01, approach, weightedMean } from '../util/num.js';

/**
 * What each faction actually weighs. Rows sum to roughly 1. Reading this table
 * is the fastest way to understand why your approval moves the way it does, and
 * the UI exposes it directly.
 */
export const FACTION_PRIORITIES = {
  progressive: { equality: 0.22, services: 0.18, liberties: 0.14, green: 0.14, safety: 0.06, fairness: 0.14, econ: 0.06, housing: 0.06 },
  conservative: { order: 0.26, migration: -0.20, fiscal: 0.16, taxes: 0.14, safety: 0.14, prices: 0.10 },
  moderate: { econ: 0.20, safety: 0.16, prices: 0.14, fiscal: 0.14, services: 0.12, corruption: 0.12, housing: 0.12 },
  business: { taxes: 0.24, econ: 0.22, regulation: 0.18, fiscal: 0.14, order: 0.08, migration: 0.14 },
  labor: { jobs: 0.24, equality: 0.18, services: 0.18, econ: 0.14, prices: 0.14, migration: -0.06, housing: 0.06 },
  lawEnforcement: { order: 0.42, police: 0.30, liberties: -0.10, safety: 0.18 },
  civilLiberties: { liberties: 0.44, fairness: 0.22, order: -0.16, corruption: 0.18 },
  immigrantComm: { migration: 0.34, fairness: 0.26, liberties: 0.14, services: 0.14, econ: 0.12 },
  seniors: { safety: 0.22, services: 0.20, prices: 0.18, fiscal: 0.14, order: 0.16, migration: -0.10 },
  youth: { housing: 0.24, green: 0.20, jobs: 0.18, liberties: 0.14, services: 0.12, equality: 0.12 },
  rural: { econ: 0.20, order: 0.16, migration: -0.18, taxes: 0.16, services: 0.16, green: -0.14 },
  urban: { housing: 0.22, safety: 0.20, services: 0.18, econ: 0.14, green: 0.14, fairness: 0.12 },
  religious: { safety: 0.20, services: 0.18, order: 0.18, equality: 0.14, fairness: 0.16, liberties: 0.14 },
};

/** Normalised performance indicators, roughly -1 (bad) to +1 (good). */
export function computeIndicators(state) {
  // Scored against the country you were handed, not against a neutral ideal.
  // Inheriting a crisis should not be a permanent penalty; failing to improve
  // it should be.
  const b = state.inherited ?? state.baseline;
  const eco = state.economy;
  const fis = state.fiscal;
  const soc = state.society;
  const norm = (v, scale = 1) => clamp(v / scale, -1.6, 1.6);

  const serviceSpend =
    fis.departments.health.program + fis.departments.education.program + fis.departments.social.program + fis.departments.infrastructure.program;
  const baseServiceSpend =
    fis.departments.health.baseProgram + fis.departments.education.baseProgram + fis.departments.social.baseProgram + fis.departments.infrastructure.baseProgram;
  const policeSpend = fis.departments.publicSafety.program / fis.departments.publicSafety.baseProgram - 1;
  const officerRatio = state.workforce.patrolOfficer.active / b.officers - 1;
  const taxBurden =
    (fis.taxRates.personalIncome / 25 + fis.taxRates.corporate / 24 + fis.taxRates.consumption / 16 + fis.taxRates.capitalGains / 22) / 4 - 1;

  return {
    safety: norm(-((state.crimeStats?.harmIndex ?? 100) - 100) / 14),
    econ: norm((eco.gdpGrowth - 2.1) / 2.4 - (eco.unemployment - b.unemployment) / 2.6),
    prices: norm(-(eco.inflation - 2.4) / 2.6),
    fiscal: norm((fis.balance / eco.gdp + 0.020) / 0.035),
    taxes: norm(-taxBurden / 0.18),
    equality: norm(-(eco.gini - b.gini) / 0.035),
    services: norm((serviceSpend / baseServiceSpend - 1) / 0.14),
    liberties: norm((soc.civilLiberties - 71) / 16),
    order: norm(
      (policeSpend + officerRatio) / 0.35 +
        (state.crimeStats ? -((state.crimeStats.harmIndex ?? 100) - 100) / 22 : 0) +
        (state.justice.avgSentence ? (state.justice.avgSentence / 3.45 - 1) / 0.5 : 0) * 0.4
    ),
    police: norm((policeSpend + officerRatio * 1.4) / 0.3),
    migration: norm(((state.immigration.netMigration ?? 420000) / 489_000 - 1) / 0.45),
    green: norm((0.5 * (state.environment.renewableShare - 0.29) / 0.18 + 0.5 * (62 - state.environment.airQualityIndex) / -14)),
    housing: norm(-(soc.rentBurden - b.rentBurden) / 0.05),
    jobs: norm((eco.medianIncome / b.medianIncome - 1) / 0.06 - (eco.unemployment - b.unemployment) / 2.4),
    corruption: norm(-(state.pressures.corruption - b.corruption) / 9),
    fairness: norm(-(soc.discrimination - b.discrimination) / 11),
    regulation: norm(-(state.leverSnapshot?.['economy.regulationBurden'] ?? 0) / 0.7),
  };
}

/** Record the immediate reaction to enacting or repealing a policy. */
export function applyPolicyReaction(state, policyId, sign = 1) {
  const policy = POLICY_BY_ID[policyId];
  if (!policy) return;
  state.politics.factionMemory ||= {};
  for (const [factionId, delta] of Object.entries(policy.factions || {})) {
    state.politics.factionMemory[factionId] = (state.politics.factionMemory[factionId] ?? 0) + delta * sign;
  }
}

export function simulatePolitics(state, L, rng, ex) {
  const pol = state.politics;
  const indicators = computeIndicators(state);
  state.indicators = indicators;
  pol.factionMemory ||= {};

  // Corruption produces scandals whether or not you were involved.
  const corruptionExcess = Math.max(0, state.pressures.corruption / state.baseline.corruption - 1);
  pol.scandalPressure = clamp(pol.scandalPressure * 0.88 + corruptionExcess * 9 + (rng.chance(0.06 + corruptionExcess * 0.12) ? rng.range(6, 20) : 0), 0, 100);

  for (const faction of FACTIONS) {
    const weights = FACTION_PRIORITIES[faction.id] ?? {};
    let score = 0;
    let totalWeight = 0;
    for (const [key, weight] of Object.entries(weights)) {
      score += (indicators[key] ?? 0) * weight;
      totalWeight += Math.abs(weight);
    }
    const normalized = totalWeight ? score / totalWeight : 0;

    const memory = pol.factionMemory[faction.id] ?? 0;
    const target = clamp(50 + normalized * 34 + memory * 0.85 - pol.scandalPressure * 0.14, 2, 98);
    pol.factions[faction.id] = approach(pol.factions[faction.id], target, 0.22);

    // Announcement effects fade. Delivery is what lasts.
    pol.factionMemory[faction.id] = memory * 0.88;
  }

  const approvalTarget = clamp(
    weightedMean(FACTIONS.map((f) => [pol.factions[f.id], FACTION_WEIGHT[f.id] ?? 0.05])) + (pol.mediaSentiment - 50) * 0.06,
    2,
    98
  );
  pol.approval = approach(pol.approval, approvalTarget, 0.35);

  pol.mediaSentiment = approach(
    pol.mediaSentiment,
    clamp(50 + (indicators.econ + indicators.safety) * 14 - pol.scandalPressure * 0.3 + (L.get('politics.mediaFriendliness') ?? 0) * 12, 3, 97),
    0.25
  );

  pol.legislatureSupport = approach(pol.legislatureSupport, clamp(pol.approval * 0.85 + 8, 5, 95), 0.12);

  // Political capital: the constraint that stops you enacting everything at
  // once even when the money is there.
  const regen = 3.2 + (pol.approval - 50) * 0.07 + (pol.legislatureSupport - 50) * 0.035 - pol.scandalPressure * 0.03;
  pol.politicalCapital = clamp(pol.politicalCapital + regen, 0, pol.capitalCap);

  const drivers = Object.entries(FACTION_PRIORITIES)
    .flatMap(([fid, weights]) =>
      Object.entries(weights).map(([key, w]) => ({ key, contribution: (indicators[key] ?? 0) * w * (FACTION_WEIGHT[fid] ?? 0) }))
    )
    .reduce((acc, { key, contribution }) => {
      acc[key] = (acc[key] ?? 0) + contribution;
      return acc;
    }, {});
  for (const [key, contribution] of Object.entries(drivers)) {
    ex.driver('politics.approval', INDICATOR_LABELS[key] ?? key, contribution * 100, INDICATOR_HELP[key] ?? '');
  }

  return pol;
}

export const INDICATOR_LABELS = {
  safety: 'Public safety',
  econ: 'Economic conditions',
  prices: 'Cost of living',
  fiscal: 'Budget discipline',
  taxes: 'Tax burden',
  equality: 'Income fairness',
  services: 'Public services',
  liberties: 'Civil liberties',
  order: 'Law and order',
  police: 'Police funding',
  migration: 'Immigration levels',
  green: 'Environment',
  housing: 'Housing costs',
  jobs: 'Wages and jobs',
  corruption: 'Government integrity',
  fairness: 'Equal treatment',
  regulation: 'Regulatory burden',
};

export const INDICATOR_HELP = {
  safety: 'Harm-weighted crime against where you started.',
  econ: 'Growth and unemployment together.',
  prices: 'Inflation. Voters punish this more than almost anything else.',
  fiscal: 'The deficit as a share of GDP.',
  taxes: 'Average effective tax rates.',
  equality: 'The income distribution.',
  services: 'Health, education, social security and infrastructure spending.',
  liberties: 'Privacy, due process and limits on state power.',
  order: 'Police strength, sentencing and visible crime control.',
  police: 'Resources going to law enforcement specifically.',
  migration: 'Net migration against the inherited level.',
  green: 'Emissions and air quality.',
  housing: 'What renters pay as a share of income.',
  jobs: 'Median income and employment.',
  corruption: 'Perceived integrity of public institutions.',
  fairness: 'Whether minorities are treated equally.',
  regulation: 'Compliance cost on business.',
};

/**
 * Run an election. Returns a result object; the caller decides how the campaign
 * continues.
 */
export function runElection(state, rng) {
  const pol = state.politics;
  // Vote share is approval on the day plus a few points of campaign noise.
  // Approval is already the turnout-weighted mean of faction support — older
  // voters count for more than young ones, which is modelled deliberately
  // because it changes which policies are electorally rational.
  const swing = rng.normal() * 2.6;
  const share = clamp(pol.approval + swing, 2, 98);
  const won = share > 50;
  return {
    won,
    share,
    margin: share - 50,
    detail: FACTIONS.map((f) => ({ id: f.id, name: f.name, support: pol.factions[f.id], weight: FACTION_WEIGHT[f.id] ?? 0.05 })).sort(
      (a, b) => b.weight - a.weight
    ),
  };
}
