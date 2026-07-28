/**
 * The budget screen: revenue, spending, tax rates and departmental allocations,
 * with the consequence of each change stated before it is made.
 */

import { h, sectionTitle, info, slider, toast, pill } from '../dom.js';
import { kvList, metricCard, historyChart } from '../shared.js';
import { DEPARTMENTS } from '../../core/state.js';
import { setDepartmentBudget, setTaxRate } from '../../core/actions.js';
import { TAX_BASES } from '../../engine/budget.js';
import { totalPayroll } from '../../data/personnel.js';
import { money, pct, round } from '../../util/num.js';

const TAX_HELP = {
  personalIncome: 'Effective average rate across all earners, not the top marginal rate. The largest single source of revenue and moderately unresponsive to rate changes.',
  corporate: 'Profits tax. The base is mobile, so a large share of any increase is lost to profit shifting and reduced investment.',
  consumption: 'VAT or sales tax. Efficient and regressive: it raises a lot and it falls hardest on people who spend all of their income.',
  payroll: 'Levied on wages, usually funding social insurance. Falls on labour regardless of who formally pays it.',
  property: 'Levied on land and buildings. The hardest base to move abroad, which makes it economically efficient and politically hated.',
  capitalGains: 'Tax on realised asset gains. The most elastic base in the system — raise it too far and realisations simply stop.',
  tariff: 'Import duties. Raises consumer prices and invites retaliation; the incidence falls mostly at home.',
};

export function budgetView(ctx) {
  const state = ctx.state;
  const fiscal = state.fiscal;
  const payroll = totalPayroll(state.workforce);

  return h(
    'div',
    sectionTitle(
      'Budget',
      'Revenue minus spending is the deficit; the deficit accumulates into debt; debt costs interest, which crowds out everything else. Changing a tax rate costs political capital and moves the groups affected.'
    ),

    h('div.grid.grid-4', ['revenue', 'balance', 'debtRatio', 'interestRate'].map((id) => metricCard(ctx, id, { compact: true }))),

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Revenue', info('Each line is base × rate × compliance, reduced by the behavioural response to the rate.')),
        h(
          'div',
          (fiscal.revenueLines ?? []).map((line) =>
            h('div.kv', h('span', line.label, line.rate != null ? h('span.faint.small', ` @ ${round(line.rate, 2)}%`) : null), h('span.kv-value', money(line.amount)))
          )
        ),
        h('div.kv', { style: { borderTop: '1px solid var(--line)', marginTop: '6px', paddingTop: '6px' } }, h('strong', 'Total'), h('span.kv-value', money(fiscal.revenue))),
        h('p.card-note', { style: { marginTop: '8px' } }, `Compliance is ${pct(fiscal.taxCompliance * 100)} — the share of legally owed tax actually collected. Tax auditors raise it; corruption and unemployment lower it.`)
      ),
      h(
        'div.card',
        h('div.card-title', 'Spending'),
        h(
          'div',
          (fiscal.spendingLines ?? [])
            .filter((line) => Math.abs(line.amount) > 0.05)
            .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
            .map((line) => h('div.kv', { title: line.detail }, h('span', line.label), h('span.kv-value', money(line.amount))))
        ),
        h('div.kv', { style: { borderTop: '1px solid var(--line)', marginTop: '6px', paddingTop: '6px' } }, h('strong', 'Total'), h('span.kv-value', money(fiscal.spending)))
      )
    ),

    h(
      'div.card',
      h('div.card-title', 'Position'),
      kvList([
        ['Balance', h('span', { class: fiscal.balance >= 0 ? 'good' : 'bad' }, `${money(fiscal.balance, { showPlus: true })}/yr`), 'Revenue minus spending. Negative is a deficit.'],
        ['Debt', money(fiscal.debt)],
        ['Debt to GDP', pct((fiscal.debtRatio ?? fiscal.debt / state.economy.gdp) * 100, 0), 'The number that actually matters. Above ~90% the interest bill starts crowding out programmes.'],
        ['Interest rate', pct(fiscal.interestRate), 'Rises with the debt ratio and the deficit.'],
        ['Annual interest bill', money((fiscal.debt * fiscal.interestRate) / 100), 'Money that buys nothing.'],
        ['Credit rating', pill(fiscal.creditRating, fiscal.debtRatio > 1.1 ? 'bad' : fiscal.debtRatio > 0.8 ? 'warn' : 'good')],
        ['Total public payroll', `${money(payroll)}/yr`, 'Salaries and overhead for everyone you employ. Grows automatically as you hire.'],
      ])
    ),

    h(
      'div.card',
      h('div.card-title', 'Tax rates', info('Changing a rate costs political capital proportional to the size of the change, and moves the groups who pay it.')),
      h('p.card-note', 'Raising a rate raises less than the arithmetic suggests, because the base shrinks in response. The most elastic bases are capital gains, tariffs and corporate profits.'),
      Object.entries(TAX_BASES).map(([key, cfg]) =>
        slider({
          label: cfg.label,
          min: key === 'property' ? 0 : 0,
          max: key === 'property' ? 5 : key === 'consumption' ? 30 : 55,
          step: key === 'property' ? 0.05 : 0.5,
          value: state.fiscal.taxRates[key],
          help: `${TAX_HELP[key]} Base is about ${Math.round(cfg.share * 100)}% of GDP; elasticity ${cfg.elasticity}.`,
          format: (v) => `${round(v, 2)}%`,
          onChange: (v) => {
            const result = setTaxRate(state, key, v);
            toast(result.ok ? `${cfg.label} set to ${round(result.rate, 2)}%.` : result.reason, result.ok ? 'good' : 'bad');
            ctx.refresh();
          },
        })
      )
    ),

    h(
      'div.card',
      h('div.card-title', 'Departmental programme budgets', info('Programme money is everything other than salaries: equipment, facilities, grants and transfers. It also funds routine replacement of staff who leave.')),
      h(
        'p.card-note',
        'Cuts bite harder than increases help — institutions degrade faster than they build. A department funded below its inherited level also stops replacing everyone who leaves, so its headcount quietly falls year after year.'
      ),
      DEPARTMENTS.map((dept) => {
        const current = state.fiscal.departments[dept.id];
        const ratio = current.program / current.baseProgram;
        return h(
          'div',
          slider({
            label: dept.name,
            min: current.baseProgram * 0.5,
            max: current.baseProgram * 2,
            step: Math.max(0.1, current.baseProgram * 0.01),
            value: current.program,
            help: dept.about,
            format: (v) => `${money(v)}/yr  (${v >= current.baseProgram ? '+' : ''}${round((v / current.baseProgram - 1) * 100, 0)}%)`,
            onChange: (v) => {
              const result = setDepartmentBudget(state, dept.id, v);
              if (!result.ok) toast(result.reason, 'bad');
              ctx.refresh();
            },
          }),
          ratio < 0.9 ? h('p.small', { style: { color: 'var(--warn)', marginTop: '-6px' } }, 'Below inherited funding: capability and headcount are eroding here.') : null
        );
      })
    ),

    state.history.length > 2
      ? h('div.card', h('div.card-title', 'Debt and deficit over time'), historyChart(state, ['debtRatio', 'interestRate'], { height: 220 }))
      : null
  );
}
