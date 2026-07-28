/**
 * Revenue, spending, deficit and debt.
 *
 * Revenue is modelled as base x rate x compliance, with a behavioural response
 * that shrinks the base as rates rise. That produces the effect players need to
 * discover for themselves: raising a rate raises less than the arithmetic
 * suggests, and past a point raises nothing at all. It is deliberately not a
 * dramatic Laffer curve — the peak sits well above current rates for most
 * taxes, which is what the evidence supports.
 *
 * Debt is the constraint that makes everything else a choice. Deficits are
 * fine; a rising debt-to-GDP ratio raises your interest bill, which crowds out
 * the programmes you wanted the borrowing for in the first place.
 */

import { totalPayroll, payrollCost, PERSONNEL_ROLES, staffRatio } from '../data/personnel.js';
import { DEPARTMENTS } from '../core/state.js';
import { activePolicies, policyProgress } from './collect.js';
import { clamp, clamp01, saturate, approach } from '../util/num.js';

/** Tax base as a share of GDP, and how elastic that base is to the rate. */
const TAX_BASES = {
  personalIncome: { share: 0.52, elasticity: 0.16, label: 'Personal income tax' },
  corporate: { share: 0.11, elasticity: 0.55, label: 'Corporate tax' },
  consumption: { share: 0.60, elasticity: 0.12, label: 'Consumption tax' },
  payroll: { share: 0.48, elasticity: 0.14, label: 'Payroll tax' },
  property: { share: 1.60, elasticity: 0.05, label: 'Property tax' },
  capitalGains: { share: 0.05, elasticity: 0.70, label: 'Capital gains tax' },
  tariff: { share: 0.22, elasticity: 0.85, label: 'Tariffs' },
};

const BASE_RATES = { personalIncome: 25.0, corporate: 24.0, consumption: 16.0, payroll: 13.5, property: 1.35, capitalGains: 22.0, tariff: 2.5 };

export function computeRevenue(state, L, ex) {
  const lv = (id) => L.get(id);
  const gdp = state.economy.gdp;
  const compliance = state.fiscal.taxCompliance;
  const lines = [];
  let total = 0;

  for (const [key, cfg] of Object.entries(TAX_BASES)) {
    const rate = state.fiscal.taxRates[key];
    const base = BASE_RATES[key];
    // Behavioural response: the base shrinks as the rate rises above baseline.
    const rateRatio = base > 0 ? rate / base : 1;
    const behavior = Math.pow(Math.max(0.05, rateRatio), -cfg.elasticity);
    const amount = gdp * cfg.share * (rate / 100) * behavior * compliance;
    lines.push({ key, label: cfg.label, rate, amount });
    total += amount;
  }

  // Fees, charges, state enterprises and asset recovery.
  const other = gdp * 0.026 + Math.max(0, lv('fiscal.revenueDirect'));
  lines.push({ key: 'other', label: 'Fees, charges and other receipts', rate: null, amount: other });
  total += other;

  if (ex) {
    for (const line of lines) ex.driver('fiscal.revenue', line.label, line.amount, line.rate != null ? `Effective rate ${line.rate.toFixed(1)}%.` : '');
    ex.driver('fiscal.revenue', 'Tax compliance', (compliance - 0.86) * total, `${(compliance * 100).toFixed(1)}% of legally owed tax collected.`);
  }

  return { total, lines };
}

export function computeSpending(state, L, ex) {
  const lines = [];
  let total = 0;
  const add = (label, amount, detail = '') => {
    if (!amount) return;
    lines.push({ label, amount, detail });
    total += amount;
  };

  // Departmental programme budgets, as set by the player.
  for (const dept of DEPARTMENTS) {
    add(`${dept.name} — programmes`, state.fiscal.departments[dept.id].program, dept.about);
  }

  // Payroll, grouped by department so the workforce bill is legible.
  const payrollByDept = {};
  for (const role of PERSONNEL_ROLES) {
    const cost = payrollCost(role.id, state.workforce[role.id]?.active ?? 0);
    payrollByDept[role.dept] = (payrollByDept[role.dept] ?? 0) + cost;
  }
  for (const dept of DEPARTMENTS) {
    add(`${dept.name} — payroll`, payrollByDept[dept.id] ?? 0, 'Salaries plus overhead for staff in post.');
  }

  // Policy running costs, and one-off setup costs in the quarter they land.
  let policyAnnual = 0;
  for (const { entry, policy } of activePolicies(state)) {
    const level = entry.level ?? 1;
    const live = policyProgress(policy, entry, state.meta.turn) > 0 ? 1 : 0.35; // partial cost during implementation
    policyAnnual += (policy.cost?.annual ?? 0) * level * live;
  }
  add('Policy programmes', policyAnnual, 'Recurring cost of enacted policies.');

  // Prison population above or below what you inherited.
  add('Corrections — population change', state.justice.marginalPrisonCost ?? 0, 'Marginal cost of a prison population different from the one you inherited.');

  // Automatic stabilisers: unemployment and poverty drive transfer spending
  // whether you like it or not.
  const stabilisers =
    (state.economy.unemployment - 5.6) * 3.1 + (state.economy.povertyRate - 11.8) * 1.9 + (state.demographics.seniorShare - 0.159) * state.economy.gdp * 1.2;
  add('Automatic stabilisers', stabilisers, 'Unemployment and income support scale with need. Not discretionary.');

  const interest = (state.fiscal.debt * state.fiscal.interestRate) / 100;
  add('Debt interest', interest, 'The cost of past deficits. Rises with both debt and rates.');

  const efficiency = saturate(L.get('fiscal.procurementEfficiency'), 1);
  const savings = -total * 0.028 * efficiency;
  add('Procurement efficiency', savings, 'Value recovered through better purchasing and contract management.');

  if (ex) for (const line of lines) if (Math.abs(line.amount) > 0.05) ex.driver('fiscal.spending', line.label, line.amount, line.detail);

  return { total, lines, interest };
}

export function simulateBudget(state, L, rng, ex) {
  const lv = (id) => L.get(id);
  const fis = state.fiscal;

  // Compliance improves with auditors and enforcement, and degrades when the
  // informal economy grows.
  // Auditors are the main instrument here, and they are staff rather than a
  // policy — so compliance reads headcount directly. Returns diminish: the
  // accessible non-compliance gets worked through.
  const auditorEffect = 0.075 * saturate(Math.max(0, staffRatio(state.workforce, 'taxAuditor') - 1), 0.8);
  const auditorPenalty = 0.09 * Math.max(0, 1 - staffRatio(state.workforce, 'taxAuditor'));
  const complianceTarget = clamp(
    0.86 +
      0.09 * saturate(lv('fiscal.taxCompliance'), 1) +
      auditorEffect -
      auditorPenalty -
      0.05 * (state.pressures.corruption / state.baseline.corruption - 1) -
      0.03 * saturate(state.economy.unemployment / 5.6 - 1, 1),
    0.62,
    0.975
  );
  fis.taxCompliance = approach(fis.taxCompliance, complianceTarget, 0.16);

  const revenue = computeRevenue(state, L, ex);
  const spending = computeSpending(state, L, ex);

  fis.revenue = revenue.total;
  fis.spending = spending.total;
  fis.revenueLines = revenue.lines;
  fis.spendingLines = spending.lines;
  fis.balance = revenue.total - spending.total;

  // One-off setup costs hit the quarter the policy is enacted.
  const setupThisTurn = state.pendingSetupCosts ?? 0;
  state.pendingSetupCosts = 0;

  fis.debt = Math.max(0, fis.debt - fis.balance / 4 + setupThisTurn);
  fis.cumulativeDeficit += -fis.balance / 4;

  const debtRatio = fis.debt / state.economy.gdp;
  fis.debtRatio = debtRatio;

  // Interest rates respond to the debt ratio, the deficit and market confidence.
  const rateTarget = clamp(
    2.2 + Math.max(0, debtRatio - 0.55) * 4.2 + Math.max(0, -fis.balance / state.economy.gdp - 0.02) * 22 + lv('fiscal.borrowingCostDelta') - state.economy.cycle * 0.4,
    0.4,
    16
  );
  fis.interestRate = approach(fis.interestRate, rateTarget, 0.14);

  fis.creditRating = ratingFor(debtRatio, fis.balance / state.economy.gdp);

  ex.driver('fiscal.debt', 'Deficit this quarter', -fis.balance / 4, 'Added to the stock of debt.');
  ex.driver('fiscal.debt', 'Interest rate', fis.interestRate, `Debt is ${(debtRatio * 100).toFixed(0)}% of GDP.`);

  if (debtRatio > 1.1) {
    ex.note(
      'Fiscal',
      'Debt is at a level markets are pricing',
      `Debt has reached ${(debtRatio * 100).toFixed(0)}% of GDP and you are paying ${fis.interestRate.toFixed(1)}% on it. ` +
        `Interest alone is ${(spending.interest).toFixed(0)}B per year — money that buys nothing.`,
      'bad'
    );
  }
  if (fis.balance > 0) {
    ex.note('Fiscal', 'The budget is in surplus', `Revenue exceeds spending by ${fis.balance.toFixed(1)}B per year. Debt is falling.`, 'good');
  }

  return fis;
}

function ratingFor(debtRatio, deficitRatio) {
  const score = debtRatio + Math.max(0, -deficitRatio) * 6;
  if (score < 0.55) return 'AAA';
  if (score < 0.75) return 'AA+';
  if (score < 0.95) return 'AA';
  if (score < 1.15) return 'A';
  if (score < 1.4) return 'BBB';
  if (score < 1.7) return 'BB';
  if (score < 2.0) return 'B';
  return 'CCC';
}

export { TAX_BASES, BASE_RATES };
