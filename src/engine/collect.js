/**
 * Turning decisions into levers.
 *
 * Once per turn we gather every source of influence — enacted policies (scaled
 * by how far through their implementation lag and ramp they are), department
 * programme budgets set above or below their baseline, and lingering effects
 * from past events — into a single attributed LeverBag.
 *
 * Policies also carry an optional `modifies` block that pushes directly on the
 * slow background pressures (firearm prevalence, illicit market size) rather
 * than on a lever. Those are collected here too.
 */

import { LeverBag } from '../core/levers.js';
import { POLICY_BY_ID } from '../data/policies.js';
import { DEPT_BY_ID } from '../core/state.js';
import { clamp } from '../util/num.js';

/**
 * How much of a policy's effect is live this turn.
 * 0 during the implementation lag, then linear over the ramp to full strength.
 */
export function policyProgress(policy, entry, turn) {
  const effectiveTurn = entry.enactedTurn + (policy.lagQuarters ?? 0);
  if (turn < effectiveTurn) return 0;
  const ramp = policy.rampQuarters ?? 1;
  if (ramp <= 0) return 1;
  return clamp((turn - effectiveTurn + 1) / ramp, 0, 1);
}

/** Active (non-repealed) policy entries paired with their definitions. */
export function activePolicies(state) {
  return state.policies.active
    .filter((e) => e.repealedTurn == null)
    .map((entry) => ({ entry, policy: POLICY_BY_ID[entry.id] }))
    .filter((x) => x.policy);
}

/**
 * Department programme budgets translate into levers. Spending above the
 * inherited baseline buys capability; spending below it takes capability away,
 * and the penalty for cuts is steeper than the reward for increases — services
 * degrade faster than they improve.
 */
const DEPT_LEVERS = {
  publicSafety: { 'policing.presence': 0.35, 'policing.forensicCapacity': 0.4, 'policing.clearanceBoost': 0.2 },
  justice: { 'justice.courtThroughput': 0.3, 'justice.rehabCoverage': 0.35 },
  immigration: { 'immigration.visaProcessing': 0.4, 'immigration.borderEnforcement': 0.25, 'immigration.asylumThroughput': 0.2 },
  health: { 'society.healthcareAccess': 0.5, 'society.publicHealth': 0.4, 'prevention.mentalHealth': 0.25 },
  education: { 'society.educationQuality': 0.5, 'prevention.schoolQuality': 0.45 },
  social: { 'society.povertyRelief': 0.55, 'society.foodSecurity': 0.3 },
  infrastructure: { 'economy.infrastructureInvestment': 0.45, 'society.housingSupply': 40000, 'society.homelessnessServices': 0.2 },
  environment: { 'environment.airQuality': 0.4, 'environment.emissionsCut': 0.3, 'environment.disasterResilience': 0.35 },
  defense: {},
  revenue: { 'fiscal.taxCompliance': 0.35, 'policing.financialCrimeCapacity': 0.2 },
  admin: { 'fiscal.procurementEfficiency': 0.4, 'politics.transparency': 0.2 },
};

export function collectLevers(state) {
  const bag = new LeverBag();
  /** Direct pushes on background pressures: { pressureId: total } */
  const pressureMods = {};
  const addPressure = (id, amount) => {
    if (!amount) return;
    pressureMods[id] = (pressureMods[id] ?? 0) + amount;
  };

  // --- policies ----------------------------------------------------------
  for (const { entry, policy } of activePolicies(state)) {
    const progress = policyProgress(policy, entry, state.meta.turn);
    if (progress <= 0) continue;
    const scale = progress * (entry.level ?? 1);
    for (const [leverId, amount] of Object.entries(policy.effects || {})) {
      bag.add(leverId, amount * scale, policy.name);
    }
    for (const [pressureId, amount] of Object.entries(policy.modifies || {})) {
      addPressure(pressureId, amount * scale);
    }
  }

  // --- department programme budgets --------------------------------------
  for (const [deptId, levers] of Object.entries(DEPT_LEVERS)) {
    const dept = state.fiscal.departments[deptId];
    if (!dept || !dept.baseProgram) continue;
    const ratio = dept.program / dept.baseProgram - 1;
    // Cuts bite harder than increases help: -30% funding costs more capability
    // than +30% buys. Institutions are easier to break than to build.
    const shaped = ratio >= 0 ? Math.log1p(ratio * 1.2) : ratio * 1.5;
    if (Math.abs(shaped) < 1e-4) continue;
    const label = `${DEPT_BY_ID[deptId]?.name ?? deptId} budget`;
    for (const [leverId, coeff] of Object.entries(levers)) {
      bag.add(leverId, coeff * shaped, label);
    }
  }

  // --- lingering effects from past events --------------------------------
  for (const effect of state.activeEffects ?? []) {
    if (effect.untilTurn != null && state.meta.turn > effect.untilTurn) continue;
    for (const [leverId, amount] of Object.entries(effect.effects || {})) {
      bag.add(leverId, amount, effect.source ?? 'Ongoing situation');
    }
    for (const [pressureId, amount] of Object.entries(effect.modifies || {})) {
      addPressure(pressureId, amount);
    }
  }

  return { levers: bag, pressureMods };
}

/** Drop event effects whose duration has expired. */
export function expireEffects(state) {
  if (!state.activeEffects) return;
  state.activeEffects = state.activeEffects.filter((e) => e.untilTurn == null || state.meta.turn <= e.untilTurn);
}
