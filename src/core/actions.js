/**
 * Player actions.
 *
 * Everything the player can do goes through here so that validation, cost and
 * political consequence are applied consistently, and so the UI never has to
 * reach into state and mutate it directly. Each action returns
 * `{ ok, reason }` and the UI shows `reason` when something is refused —
 * refusals should always explain themselves.
 */

import { POLICY_BY_ID, POLICIES } from '../data/policies.js';
import { DEPT_BY_ID } from './state.js';
import { ROLE_BY_ID } from '../data/personnel.js';
import { applyPolicyReaction } from '../engine/politics.js';
import { orderHiring, orderLayoffs, cancelPipeline, hireCost } from '../engine/workforce.js';
import { clamp } from '../util/num.js';

/** Is this policy currently enacted? */
export function isActive(state, policyId) {
  return state.policies.active.some((e) => e.id === policyId && e.repealedTurn == null);
}

/**
 * Can this policy be enacted right now? Returns every blocking reason rather
 * than the first, so the player sees the full picture.
 */
export function checkPolicy(state, policyId, level = 1) {
  const policy = POLICY_BY_ID[policyId];
  if (!policy) return { ok: false, reasons: ['Unknown policy.'] };
  const reasons = [];

  if (isActive(state, policyId)) reasons.push('Already enacted.');

  const capitalCost = policy.capital * (policy.scalable ? Math.sqrt(level) : 1);
  if (state.politics.politicalCapital < capitalCost) {
    reasons.push(`Needs ${Math.round(capitalCost)} political capital; you have ${Math.round(state.politics.politicalCapital)}.`);
  }

  // Contentious policies need legislative support proportional to their cost.
  const supportNeeded = 35 + policy.capital * 0.9;
  if (state.politics.legislatureSupport < supportNeeded) {
    reasons.push(`Needs ${Math.round(supportNeeded)}% legislative support; you have ${Math.round(state.politics.legislatureSupport)}%.`);
  }

  for (const requiredId of policy.requiresPolicy ?? []) {
    if (!isActive(state, requiredId)) {
      reasons.push(`Requires "${POLICY_BY_ID[requiredId]?.name ?? requiredId}" to be in place first.`);
    }
  }

  for (const conflictId of policy.conflicts ?? []) {
    if (isActive(state, conflictId)) {
      reasons.push(`Conflicts with "${POLICY_BY_ID[conflictId]?.name ?? conflictId}", which is currently active.`);
    }
  }

  // Policies that conflict with this one from the other direction.
  for (const other of POLICIES) {
    if ((other.conflicts ?? []).includes(policyId) && isActive(state, other.id)) {
      reasons.push(`Conflicts with "${other.name}", which is currently active.`);
    }
  }

  return { ok: reasons.length === 0, reasons, capitalCost };
}

export function enactPolicy(state, policyId, level = 1) {
  const policy = POLICY_BY_ID[policyId];
  const check = checkPolicy(state, policyId, level);
  if (!check.ok) return { ok: false, reason: check.reasons.join(' ') };

  const scaledLevel = policy.scalable ? clamp(level, 0.5, 2) : 1;
  state.politics.politicalCapital -= check.capitalCost;
  state.pendingSetupCosts = (state.pendingSetupCosts ?? 0) + (policy.cost?.setup ?? 0) * scaledLevel;

  state.policies.active.push({
    id: policyId,
    level: scaledLevel,
    enactedTurn: state.meta.turn,
    repealedTurn: null,
  });

  applyPolicyReaction(state, policyId, 1);

  state.log.push({
    turn: state.meta.turn,
    kind: 'policy',
    title: `Enacted: ${policy.name}`,
    text: `${policy.evidence} Takes effect in ${policy.lagQuarters} quarter${policy.lagQuarters === 1 ? '' : 's'}, reaching full strength after ${policy.rampQuarters} more.`,
  });

  return { ok: true, policy, level: scaledLevel };
}

export function repealPolicy(state, policyId) {
  const policy = POLICY_BY_ID[policyId];
  const entry = state.policies.active.find((e) => e.id === policyId && e.repealedTurn == null);
  if (!entry) return { ok: false, reason: 'That policy is not currently active.' };
  if (policy?.repealable === false) return { ok: false, reason: 'This cannot be undone once enacted.' };

  // Repeal costs capital too. Reversing yourself is not free.
  const cost = Math.max(3, (policy?.capital ?? 8) * 0.5);
  if (state.politics.politicalCapital < cost) {
    return { ok: false, reason: `Repealing this costs ${Math.round(cost)} political capital; you have ${Math.round(state.politics.politicalCapital)}.` };
  }
  state.politics.politicalCapital -= cost;

  entry.repealedTurn = state.meta.turn;
  state.policies.history.push(policyId);
  applyPolicyReaction(state, policyId, -0.7); // reversing annoys the people it pleased

  state.log.push({
    turn: state.meta.turn,
    kind: 'policy',
    title: `Repealed: ${policy?.name ?? policyId}`,
    text: 'Effects unwind over the coming quarters. Anything the policy had already changed does not revert on its own.',
  });

  return { ok: true };
}

/** Change how much a policy is funded, if it supports scaling. */
export function setPolicyLevel(state, policyId, level) {
  const policy = POLICY_BY_ID[policyId];
  const entry = state.policies.active.find((e) => e.id === policyId && e.repealedTurn == null);
  if (!entry) return { ok: false, reason: 'That policy is not currently active.' };
  if (!policy?.scalable) return { ok: false, reason: 'This policy cannot be scaled up or down.' };
  entry.level = clamp(level, 0.5, 2);
  return { ok: true, level: entry.level };
}

/** Set a department's discretionary programme budget, in billions per year. */
export function setDepartmentBudget(state, deptId, amount) {
  const dept = state.fiscal.departments[deptId];
  if (!dept) return { ok: false, reason: 'Unknown department.' };
  const min = dept.baseProgram * 0.5;
  const max = dept.baseProgram * 2;
  const clamped = clamp(amount, min, max);

  // Deep cuts to visible services carry an immediate political price.
  const change = clamped / dept.program - 1;
  if (change < -0.05) {
    state.politics.factionMemory ||= {};
    const affected = { health: 'seniors', education: 'labor', social: 'labor', publicSafety: 'lawEnforcement', defense: 'conservative', infrastructure: 'rural' }[deptId];
    if (affected) state.politics.factionMemory[affected] = (state.politics.factionMemory[affected] ?? 0) + change * 22;
  }

  dept.program = clamped;
  return { ok: true, amount: clamped, clamped: clamped !== amount, min, max };
}

/** Set an effective tax rate. */
export function setTaxRate(state, taxId, rate) {
  if (!(taxId in state.fiscal.taxRates)) return { ok: false, reason: 'Unknown tax.' };
  const limits = {
    personalIncome: [5, 55],
    corporate: [5, 50],
    consumption: [0, 30],
    payroll: [2, 30],
    property: [0, 5],
    capitalGains: [0, 55],
    tariff: [0, 35],
  }[taxId] ?? [0, 60];

  const clamped = clamp(rate, limits[0], limits[1]);
  const change = clamped - state.fiscal.taxRates[taxId];

  if (Math.abs(change) > 0.01) {
    const capitalCost = Math.min(20, Math.abs(change) * 1.6);
    if (state.politics.politicalCapital < capitalCost) {
      return { ok: false, reason: `Changing this rate costs ${Math.round(capitalCost)} political capital; you have ${Math.round(state.politics.politicalCapital)}.` };
    }
    state.politics.politicalCapital -= capitalCost;

    state.politics.factionMemory ||= {};
    const raising = change > 0;
    const magnitude = Math.min(12, Math.abs(change) * 1.8);
    const reactions = {
      personalIncome: { labor: raising ? -0.4 : 0.4, moderate: raising ? -0.5 : 0.5, progressive: raising ? 0.3 : -0.3, conservative: raising ? -0.8 : 0.8 },
      corporate: { business: raising ? -1.2 : 1.2, progressive: raising ? 0.7 : -0.7, labor: raising ? 0.5 : -0.5, conservative: raising ? -0.7 : 0.7 },
      consumption: { labor: raising ? -0.7 : 0.7, seniors: raising ? -0.6 : 0.6, progressive: raising ? -0.4 : 0.4, business: raising ? -0.3 : 0.3 },
      capitalGains: { business: raising ? -1.0 : 1.0, progressive: raising ? 0.8 : -0.8, seniors: raising ? -0.4 : 0.4 },
      property: { seniors: raising ? -0.9 : 0.9, rural: raising ? -0.6 : 0.6, youth: raising ? 0.4 : -0.4 },
      payroll: { business: raising ? -0.6 : 0.6, labor: raising ? -0.7 : 0.7 },
      tariff: { rural: raising ? 0.5 : -0.5, business: raising ? -0.9 : 0.9, labor: raising ? 0.4 : -0.4, urban: raising ? -0.4 : 0.4 },
    }[taxId] ?? {};

    for (const [faction, direction] of Object.entries(reactions)) {
      state.politics.factionMemory[faction] = (state.politics.factionMemory[faction] ?? 0) + direction * magnitude;
    }
  }

  state.fiscal.taxRates[taxId] = clamped;
  return { ok: true, rate: clamped, clamped: clamped !== rate };
}

/** Hire staff into a role's training pipeline. */
export function hire(state, roleId, countRequested) {
  const role = ROLE_BY_ID[roleId];
  if (!role) return { ok: false, reason: 'Unknown role.' };
  if (countRequested <= 0) return { ok: false, reason: 'Enter a number greater than zero.' };
  const result = orderHiring(state, roleId, countRequested);
  if (!result.ok) return { ok: false, reason: result.reason ?? 'Could not process hiring order.' };
  state.log.push({
    turn: state.meta.turn,
    kind: 'workforce',
    title: `Recruiting ${Math.round(result.count).toLocaleString()} ${role.name.toLowerCase()}s`,
    text: `Training cost ${(result.cost * 1000).toFixed(0)}M. They take up post in ${role.trainingQuarters} quarter${role.trainingQuarters === 1 ? '' : 's'}, from which point they cost salary every year.`,
  });
  return result;
}

export function layoff(state, roleId, countRequested) {
  const role = ROLE_BY_ID[roleId];
  if (!role) return { ok: false, reason: 'Unknown role.' };
  const result = orderLayoffs(state, roleId, countRequested);
  if (!result.ok) return { ok: false, reason: 'Could not process separations.' };
  state.log.push({
    turn: state.meta.turn,
    kind: 'workforce',
    title: `Cutting ${Math.round(result.count).toLocaleString()} ${role.name.toLowerCase()} posts`,
    text: `Severance cost ${(result.cost * 1000).toFixed(0)}M now. Capability falls immediately and takes ${role.trainingQuarters} quarters to rebuild if you change your mind.`,
  });
  return result;
}

export { cancelPipeline, hireCost };
