/**
 * The workforce screen.
 *
 * Hiring is where the abstract becomes concrete: you are not "investing in
 * justice", you are recruiting 900 judges who will arrive in a year and cost
 * 199M a year forever. The arrival date and the permanent cost are shown before
 * you commit, because those are the two things players most often overlook.
 */

import { h, sectionTitle, info, toast, pill } from '../dom.js';
import { kvList } from '../shared.js';
import { PERSONNEL_ROLES, PERSONNEL_CATEGORIES, ROLE_BY_ID, payrollCost, totalPayroll, staffRatio } from '../../data/personnel.js';
import { hire, layoff } from '../../core/actions.js';
import { hireCost, totalHeadcount, totalInTraining } from '../../engine/workforce.js';
import { money, count, pct, round, turnLabel } from '../../util/num.js';

export function workforceView(ctx) {
  const state = ctx.state;
  const ui = (ctx.ui.workforce ||= { category: 'All', amounts: {} });

  const roles = PERSONNEL_ROLES.filter((role) => ui.category === 'All' || role.category === ui.category);

  return h(
    'div',
    sectionTitle(
      'Workforce',
      'Staff are the capacity behind every service. Three things are easy to forget and expensive to learn: hires take quarters to arrive, everyone you employ costs salary forever, and headcount falls every quarter unless it is replaced.'
    ),

    h(
      'div.card',
      h('div.card-title', 'Overall'),
      kvList([
        ['People employed', count(totalHeadcount(state.workforce))],
        ['In training', count(totalInTraining(state.workforce)), 'Recruited but not yet contributing to capacity.'],
        ['Annual payroll', `${money(totalPayroll(state.workforce))}/yr`, 'Salaries plus 34% overhead for equipment, facilities, supervision and pension accrual.'],
        [
          'Routine backfill',
          pct(93, 0),
          'Share of leavers replaced automatically at full departmental funding. Cutting a department cuts its backfill, so headcount drains without anyone deciding to cut it.',
        ],
      ])
    ),

    h(
      'div.card',
      h(
        'div.filters',
        ['All', ...PERSONNEL_CATEGORIES].map((category) =>
          h(
            'button.chip',
            {
              class: ui.category === category ? 'active' : '',
              onclick: () => {
                ui.category = category;
                ctx.refresh();
              },
            },
            category
          )
        )
      )
    ),

    roles.map((role) => roleCard(ctx, role))
  );
}

function roleCard(ctx, role) {
  const state = ctx.state;
  const entry = state.workforce[role.id];
  const ratio = staffRatio(state.workforce, role.id);
  const inTraining = entry.pipeline.reduce((a, p) => a + p.count, 0);
  const amount = ctx.ui.workforce.amounts[role.id] ?? Math.max(100, Math.round(role.baseline * 0.1));
  const annualCost = payrollCost(role.id, entry.active);
  const marginalCost = payrollCost(role.id, amount);
  const upfront = hireCost(role.id, Math.min(amount, role.maxHirePerTurn));

  const tone = ratio >= 1.05 ? 'good' : ratio <= 0.95 ? 'bad' : 'neutral';

  return h(
    'div.card',
    h(
      'div.policy-head',
      h(
        'div',
        h('div.policy-name', role.name),
        h(
          'div.policy-meta',
          h('span', role.category),
          h('span', `${count(entry.active)} in post`),
          h('span', `${money(role.salary / 1e9, {})} salary`.replace('$0M', `$${Math.round(role.salary / 1000)}K`)),
          h('span', `${role.trainingQuarters}q training`),
          h('span', `${pct(role.attritionAnnual * 100)} annual attrition`)
        )
      ),
      h(
        'div',
        pill(`${ratio >= 1 ? '+' : ''}${round((ratio - 1) * 100, 1)}% vs inherited`, tone)
      )
    ),

    h('p.card-note', role.about),

    h(
      'p.small.muted',
      h('strong', 'Feeds: '),
      role.contributes.join(' · ')
    ),

    inTraining > 0
      ? h(
          'p.small',
          { style: { color: 'var(--warn)' } },
          `${count(inTraining)} in training — arriving ${entry.pipeline
            .map((p) => turnLabel(p.readyTurn, state.meta.startYear))
            .filter((v, i, arr) => arr.indexOf(v) === i)
            .join(', ')}.`
        )
      : null,

    h(
      'div',
      { style: { display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'flex-end', marginTop: '10px' } },
      h(
        'div.field',
        h('label', 'Number of posts'),
        h(
          'div.inline-form',
          h('input', {
            type: 'number',
            min: 0,
            step: 100,
            value: amount,
            oninput: (e) => {
              ctx.ui.workforce.amounts[role.id] = Math.max(0, Number(e.target.value) || 0);
              ctx.refresh({ preserveScroll: true });
            },
          }),
          h(
            'button.btn.btn-sm.btn-primary',
            {
              onclick: () => {
                const result = hire(state, role.id, amount);
                toast(
                  result.ok
                    ? `Recruiting ${count(result.count)} ${role.name.toLowerCase()}s — in post ${turnLabel(result.readyTurn, state.meta.startYear)}.${
                        result.capped ? ` Capped at ${count(role.maxHirePerTurn)} per quarter.` : ''
                      }`
                    : result.reason,
                  result.ok ? 'good' : 'bad'
                );
                ctx.refresh();
              },
            },
            'Recruit'
          ),
          h(
            'button.btn.btn-sm.btn-danger',
            {
              onclick: () => {
                const result = layoff(state, role.id, amount);
                toast(result.ok ? `Cut ${count(result.count)} ${role.name.toLowerCase()} posts.` : result.reason, 'warn');
                ctx.refresh();
              },
            },
            'Cut posts'
          )
        )
      ),
      h(
        'div.small.muted',
        { style: { flex: 1, minWidth: '240px' } },
        h('div', `Recruiting ${count(Math.min(amount, role.maxHirePerTurn))}: ${money(upfront)} once for training, then `, h('strong', `${money(marginalCost)}/yr`), ' permanently.'),
        h('div', `Current cost of this role: ${money(annualCost)}/yr.`),
        h('div.faint', `Maximum ${count(role.maxHirePerTurn)} per quarter — you cannot recruit and train faster than the system can absorb.`)
      )
    )
  );
}
