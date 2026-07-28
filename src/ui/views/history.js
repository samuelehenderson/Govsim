/**
 * The record: a decision log, long-run charts, and the end-of-term assessment.
 */

import { h, sectionTitle, info, pill } from '../dom.js';
import { historyChart, callout } from '../shared.js';
import { METRICS, METRIC_BY_ID, METRIC_GROUPS, judgeChange } from '../../core/metrics.js';
import { turnLabel, round, money } from '../../util/num.js';

export function historyView(ctx) {
  const state = ctx.state;
  const ui = (ctx.ui.history ||= { metrics: ['approval', 'harmIndex', 'debtRatio'] });

  return h(
    'div',
    sectionTitle('The record', 'Everything you decided, and what happened afterwards.'),

    h(
      'div.card',
      h('div.card-title', 'Chart anything'),
      h(
        'div.filters',
        METRIC_GROUPS.map((group) =>
          h(
            'select',
            {
              onchange: (e) => {
                if (!e.target.value) return;
                ui.metrics = [...new Set([...ui.metrics, e.target.value])].slice(-5);
                ctx.refresh();
              },
            },
            h('option', { value: '' }, group),
            METRICS.filter((m) => m.group === group).map((m) => h('option', { value: m.id }, m.label))
          )
        )
      ),
      h(
        'div.filters',
        ui.metrics.map((id) =>
          h(
            'button.chip.active',
            {
              onclick: () => {
                ui.metrics = ui.metrics.filter((m) => m !== id);
                ctx.refresh();
              },
            },
            METRIC_BY_ID[id]?.label ?? id,
            ' ×'
          )
        )
      ),
      state.history.length > 1 ? historyChart(state, ui.metrics, { height: 300 }) : h('p.muted', 'End a few quarters to build a history.')
    ),

    h('div.card', h('div.card-title', 'Progress against where you started'), scorecard(state)),

    h(
      'div.card',
      h('div.card-title', 'Decision log'),
      state.log.length
        ? h(
            'div',
            [...state.log].reverse().slice(0, 80).map((entry) =>
              h(
                'div.log-entry',
                h(
                  'div',
                  h('span.log-turn', turnLabel(entry.turn, state.meta.startYear)),
                  ' ',
                  h('strong', entry.title),
                  ' ',
                  pill(entry.kind, entry.kind === 'ending' ? 'bad' : entry.kind === 'election' ? 'good' : 'neutral')
                ),
                h('div.small.muted', entry.text),
                entry.lesson ? h('div.lesson', { style: { marginTop: '6px' } }, h('div.lesson-title', 'The lesson'), h('div', entry.lesson)) : null
              )
            )
          )
        : h('p.muted', 'Nothing yet.')
    )
  );
}

function scorecard(state) {
  if (!state.history.length) return h('p.muted', 'End a quarter to start the record.');
  const first = state.history[0];
  const last = state.history[state.history.length - 1];

  const rows = METRICS.filter((metric) => Number.isFinite(first[metric.id]) && Number.isFinite(last[metric.id])).map((metric) => {
    const from = first[metric.id];
    const to = last[metric.id];
    const delta = to - from;
    const tone = judgeChange(metric, delta);
    return h(
      'tr',
      h('td', metric.label),
      h('td.num.faint', metric.format(from)),
      h('td.num', metric.format(to)),
      h(
        'td.num',
        { style: { color: tone === 'good' ? 'var(--good)' : tone === 'bad' ? 'var(--bad)' : 'var(--text-faint)' } },
        `${delta > 0 ? '+' : ''}${metric.format(delta)}`
      )
    );
  });

  return h(
    'div.table-wrap',
    h(
      'table',
      h('thead', h('tr', h('th', 'Metric'), h('th.align-right', 'First quarter'), h('th.align-right', 'Now'), h('th.align-right', 'Change'))),
      h('tbody', rows)
    )
  );
}

/**
 * The end-of-campaign assessment. Judges the whole term rather than the final
 * quarter, and is deliberately willing to say that a popular administration
 * left the country worse.
 */
export function buildFinalReport(state) {
  const first = state.history[0] ?? {};
  const last = state.history[state.history.length - 1] ?? {};
  const change = (id) => (Number.isFinite(first[id]) && Number.isFinite(last[id]) ? last[id] - first[id] : 0);

  const harm = change('harmIndex');
  const debt = change('debtRatio');
  const approval = change('approval');
  const cohesion = change('cohesion');
  const liberties = change('civilLiberties');
  const clearance = change('clearance');
  const recid = change('recidivism');
  const education = change('education');
  const homeless = change('homelessness');

  const verdicts = [];
  if (harm < -6) verdicts.push({ tone: 'good', text: `Harm-weighted crime fell ${Math.abs(round(harm, 1))} points. People were measurably safer when you left than when you arrived.` });
  else if (harm > 6) verdicts.push({ tone: 'bad', text: `Harm-weighted crime rose ${round(harm, 1)} points. Whatever else you achieved, the country was more dangerous at the end of it.` });
  else verdicts.push({ tone: 'neutral', text: 'Crime was broadly where you found it. Holding a line is not nothing, but it is not what you were elected to do.' });

  if (clearance > 4) verdicts.push({ tone: 'good', text: `Clearance rose ${round(clearance, 1)} points — you improved the odds of being caught, which is the most durable deterrent available.` });
  if (recid < -3) verdicts.push({ tone: 'good', text: `Reoffending fell ${Math.abs(round(recid, 1))} points. That effect keeps paying out for years after you have gone.` });
  if (recid > 3) verdicts.push({ tone: 'bad', text: `Reoffending rose ${round(recid, 1)} points, which will keep generating offences long after your term.` });

  if (debt > 22) verdicts.push({ tone: 'bad', text: `Debt rose ${round(debt, 0)} points of GDP. Your successor inherits an interest bill instead of options.` });
  else if (debt < -8) verdicts.push({ tone: 'good', text: `Debt fell ${Math.abs(round(debt, 0))} points of GDP, leaving room to act in the next crisis.` });

  if (liberties < -10) verdicts.push({ tone: 'bad', text: `Civil liberties fell ${Math.abs(round(liberties, 0))} points. Powers granted are rarely returned; you built a capability for whoever governs next.` });
  if (cohesion < -6) verdicts.push({ tone: 'bad', text: `Social cohesion fell ${Math.abs(round(cohesion, 0))} points — a slow-acting cost that shows up in crime and compliance for a decade.` });
  if (cohesion > 6) verdicts.push({ tone: 'good', text: `Social cohesion rose ${round(cohesion, 0)} points, which quietly improves almost everything downstream.` });
  if (education > 4) verdicts.push({ tone: 'good', text: `The education index rose ${round(education, 1)} points. Nobody will credit you for it and it will matter for thirty years.` });
  if (homeless < -20) verdicts.push({ tone: 'good', text: `Homelessness fell ${Math.abs(round(homeless, 0))} per 100,000.` });

  let headline;
  if (approval > 5 && harm > 4) headline = 'Popular, and the country got worse.';
  else if (approval < -5 && harm < -4) headline = 'Unpopular, and the country got better. Some of the most valuable work in government looks like this.';
  else if (harm < -6 && debt < 12) headline = 'A genuinely successful administration.';
  else if (harm > 6 && debt > 22) headline = 'A difficult record to defend.';
  else headline = 'A mixed record, which is the usual outcome.';

  return { headline, verdicts, termsServed: state.meta.termsServed };
}
