/**
 * The dashboard: the state of the nation on one screen, plus whatever the
 * engine most wants you to know this quarter.
 */

import { h, sectionTitle, pill, info } from '../dom.js';
import { metricCard, kvList, noteList, objectivesCard, historyChart, openExplain } from '../shared.js';
import { HEADLINE_METRICS, METRIC_BY_ID, judgeChange } from '../../core/metrics.js';
import { FACTIONS, FACTION_WEIGHT } from '../../data/policies.js';
import { INDICATOR_LABELS, INDICATOR_HELP, FACTION_PRIORITIES } from '../../engine/politics.js';
import { activePolicies, policyProgress } from '../../engine/collect.js';
import { money, pct, count, turnLabel, round } from '../../util/num.js';

export function dashboardView(ctx) {
  const state = ctx.state;
  const explain = state.explain;

  return h(
    'div',
    sectionTitle(
      `${state.meta.nation} — ${turnLabel(state.meta.turn, state.meta.startYear)}`,
      state.meta.turn === 0
        ? 'You have just taken office. Nothing has happened yet. Take a look around, make some decisions, then end the quarter.'
        : `Quarter ${state.meta.turn} of your administration. Every number below is clickable: it will tell you what is pushing it and why.`
    ),

    objectivesCard(state),

    h('div.grid.grid-4', HEADLINE_METRICS.map((id) => metricCard(ctx, id))),

    explain?.notes?.length
      ? h('div.card', h('div.card-title', 'Briefing'), noteList(explain.notes.slice(0, 8)))
      : null,

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Where you stand with the electorate', info('Approval is the turnout-weighted average of these groups. Each one only cares about a few things — hover a group to see which.')),
        factionTable(state)
      ),
      h(
        'div.card',
        h('div.card-title', 'How the country judges you', info('These are the normalised performance indicators every faction draws on. Positive is better than the day you took office.')),
        indicatorList(state)
      )
    ),

    state.history.length > 2
      ? h(
          'div.card',
          h('div.card-title', 'The record so far'),
          historyChart(state, ['approval', 'harmIndex', 'unemployment'], { height: 240 })
        )
      : null,

    h(
      'div.split',
      h('div.card', h('div.card-title', 'In force'), activePolicyList(ctx)),
      h('div.card', h('div.card-title', 'Biggest movements this quarter'), changeList(ctx))
    )
  );
}

function factionTable(state) {
  const rows = [...FACTIONS]
    .sort((a, b) => (FACTION_WEIGHT[b.id] ?? 0) - (FACTION_WEIGHT[a.id] ?? 0))
    .map((faction) => {
      const support = state.politics.factions[faction.id] ?? 50;
      const tone = support >= 55 ? 'good' : support <= 42 ? 'bad' : 'neutral';
      const cares = Object.entries(FACTION_PRIORITIES[faction.id] ?? {})
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 3)
        .map(([key, weight]) => `${weight < 0 ? 'less ' : ''}${(INDICATOR_LABELS[key] ?? key).toLowerCase()}`)
        .join(', ');
      return h(
        'tr',
        { title: `${faction.about}\n\nCares most about: ${cares}.` },
        h('td', faction.name),
        h('td.num', `${Math.round(support)}`),
        h('td', h('div.bar', h(`div.bar-fill.bar-${tone}`, { style: { width: `${support}%` } }))),
        h('td.num.faint', `${Math.round((FACTION_WEIGHT[faction.id] ?? 0) * 100)}%`),
        h('td.small.muted', cares)
      );
    });

  return h(
    'div.table-wrap',
    h(
      'table',
      h(
        'thead',
        h(
          'tr',
          h('th', 'Group'),
          h('th.align-right', 'Support'),
          h('th', ''),
          h('th.align-right', 'Vote share', info('Share of the electorate weighted by turnout. Older voters count for more than young ones — deliberately, because that shapes which policies are electorally rational.')),
          h('th', 'Cares most about')
        )
      ),
      h('tbody', rows)
    )
  );
}

function indicatorList(state) {
  const indicators = state.indicators ?? {};
  const entries = Object.entries(indicators).sort((a, b) => a[1] - b[1]);
  if (!entries.length) return h('p.muted.small', 'End a quarter to generate the performance assessment.');
  return h(
    'div',
    entries.map(([key, value]) => {
      const width = Math.min(1, Math.abs(value)) * 50;
      return h(
        'div.kv',
        { title: INDICATOR_HELP[key] ?? '' },
        h('span', INDICATOR_LABELS[key] ?? key),
        h(
          'span',
          { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: '160px' } },
          h(
            'span.dbar',
            { style: { flex: 1, minWidth: '100px' } },
            h('span.dbar-axis'),
            h(`span.dbar-fill.${value >= 0 ? 'pos' : 'neg'}`, {
              style: value >= 0 ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` },
            })
          ),
          h('span.kv-value', { style: { minWidth: '44px', textAlign: 'right' } }, round(value, 2).toFixed(2))
        )
      );
    })
  );
}

function activePolicyList(ctx) {
  const state = ctx.state;
  const active = activePolicies(state);
  if (!active.length) {
    return h('p.muted.small', 'You have not enacted anything yet. The Policies screen is where the levers are.');
  }
  return h(
    'div',
    active
      .sort((a, b) => b.entry.enactedTurn - a.entry.enactedTurn)
      .slice(0, 12)
      .map(({ entry, policy }) => {
        const progress = policyProgress(policy, entry, state.meta.turn);
        const status =
          progress <= 0
            ? pill(`in preparation`, 'warn')
            : progress < 1
            ? pill(`ramping ${Math.round(progress * 100)}%`, 'info')
            : pill('at full effect', 'good');
        return h(
          'div.kv',
          h(
            'span',
            policy.name,
            entry.level !== 1 ? h('span.faint.small', ` ×${entry.level}`) : null
          ),
          h('span', status)
        );
      }),
    active.length > 12 ? h('p.faint.small', `+${active.length - 12} more`) : null
  );
}

function changeList(ctx) {
  const changes = (ctx.state.explain?.changes ?? []).filter((c) => METRIC_BY_ID[c.id]).slice(0, 10);
  if (!changes.length) return h('p.muted.small', 'End a quarter to see what moved.');
  return h(
    'div',
    changes.map((change) => {
      const metric = METRIC_BY_ID[change.id];
      const tone = judgeChange(metric, change.delta);
      return h(
        'div.kv',
        { style: { cursor: 'pointer' }, onclick: () => openExplain(ctx, change.id) },
        h('span', metric.label),
        h(
          'span.kv-value',
          { class: tone },
          `${change.delta > 0 ? '+' : ''}${metric.format(change.delta)}`
        )
      );
    })
  );
}
