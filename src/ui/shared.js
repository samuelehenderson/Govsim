/**
 * Shared view components: the metric card, the "why did this change?" panel,
 * and the small pieces that appear on several screens.
 */

import { h, info, modal, table, pill } from './dom.js';
import { lineChart, sparkline, contributionChart } from './charts.js';
import { METRIC_BY_ID, judgeChange } from '../core/metrics.js';
import { turnLabel, round } from '../util/num.js';

/**
 * A clickable metric tile. Clicking opens the explanation panel — which is the
 * single most important interaction in the game, so every number is a link into
 * the reasoning behind it.
 */
export function metricCard(ctx, metricId, { compact = false } = {}) {
  const metric = METRIC_BY_ID[metricId];
  if (!metric) return null;
  const value = metric.get(ctx.state);
  const change = (ctx.state.explain?.changes ?? []).find((c) => c.id === metricId);
  // A change too small to show at the metric's own display precision is not a
  // change worth an arrow.
  const meaningful = change && metric.format(Math.abs(change.delta)) !== metric.format(0);
  const tone = meaningful ? judgeChange(metric, change.delta) : 'flat';
  const history = ctx.state.history.map((snap) => snap[metricId]).filter(Number.isFinite);

  return h(
    'button.metric',
    { onclick: () => openExplain(ctx, metricId), title: `${metric.label} — click for the drivers behind this number` },
    h('span.metric-label', metric.label, info(metric.help)),
    h('span.metric-value', metric.format(value)),
    meaningful
      ? h(`span.metric-delta.${tone}`, `${change.delta > 0 ? '▲' : '▼'} ${metric.format(Math.abs(change.delta))} this quarter`)
      : h('span.metric-delta.flat', ctx.state.meta.turn === 0 ? 'no data yet' : 'steady this quarter'),
    !compact && history.length > 3 ? sparkline(history, { tone: tone === 'flat' ? 'neutral' : tone }) : null
  );
}

/** The explanation panel for a metric. */
export function openExplain(ctx, metricId) {
  const metric = METRIC_BY_ID[metricId];
  if (!metric) return;
  const state = ctx.state;
  const value = metric.get(state);
  const history = state.history.map((snap) => snap[metricId]);
  const labels = state.history.map((snap) => turnLabel(snap.turn - 1, state.meta.startYear));
  const drivers = metric.explainKey ? state.explain?.drivers?.[metric.explainKey] ?? [] : [];
  const change = (state.explain?.changes ?? []).find((c) => c.id === metricId);

  modal(
    (close) =>
      h(
        'div',
        h(
          'div.modal-head',
          h('div', h('h2', metric.label), h('p.muted.small', `Currently ${metric.format(value)}`)),
          h('button.modal-close', { onclick: close, 'aria-label': 'Close' }, '×')
        ),
        h('p.card-note', metric.help),
        change
          ? h(
              'p.small',
              { style: { marginTop: '8px' } },
              'Last quarter it moved from ',
              h('span.mono', metric.format(change.from)),
              ' to ',
              h('span.mono', metric.format(change.to)),
              '.'
            )
          : null,
        history.length > 2
          ? h('div.card', h('div.card-title', 'Since you took office'), lineChart([{ key: metricId, label: metric.label, color: '#4c8dff', values: history }], { labels, formatY: (v) => metric.format(v) }))
          : null,
        drivers.length
          ? h(
              'div.card',
              h('div.card-title', 'What is pushing this number'),
              h('p.card-note', 'Bars to the right push the value up; bars to the left push it down. Hover a row for detail.'),
              contributionChart(
                drivers.slice(0, 10).map((d) => ({ label: d.label, value: d.delta, detail: d.detail })),
                { format: (v) => (Math.abs(v) >= 100 ? round(v, 0).toLocaleString() : round(v, 2).toString()) }
              )
            )
          : h('p.muted.small', 'This metric does not yet have an attributed breakdown. End a turn to generate one.'),
        h('div.modal-actions', h('button.btn', { onclick: close }, 'Close'))
      ),
    { wide: true }
  );
}

/** A row of key/value pairs. */
export function kvList(pairs) {
  return h(
    'div',
    pairs.filter(Boolean).map(([label, value, help]) =>
      h('div.kv', h('span', label, help ? info(help) : null), h('span.kv-value', value))
    )
  );
}

/** Renders the briefing notes produced by the engine. */
export function noteList(notes) {
  if (!notes?.length) return h('p.muted.small', 'Nothing of note this quarter.');
  return h(
    'ul.note-list',
    notes.map((note) =>
      h(
        'li.note',
        { class: `note-${note.tone ?? 'neutral'}` },
        h('div.note-title', note.title),
        h('div.note-text', note.text)
      )
    )
  );
}

/** Evidence / tradeoff callouts used on policy cards and elsewhere. */
export function callout(kind, title, text) {
  return h(`div.lesson.${kind}`, h('div.lesson-title', title), h('div', text));
}

/** Objectives panel for scenario play. */
export function objectivesCard(state) {
  if (!state.objectives?.length) return null;
  return h(
    'div.card',
    h('div.card-title', 'Objectives'),
    state.objectives.map((obj) =>
      h(
        'div.objective',
        h(`span.objective-mark.${obj.met ? 'objective-met' : 'objective-unmet'}`, obj.met ? '●' : '○'),
        h(
          'div',
          h('div', { style: { fontWeight: 600 } }, obj.label, ' ', h('span.mono.faint.small', obj.format)),
          h('div.muted.small', obj.detail)
        )
      )
    )
  );
}

/** Compact history chart for a set of metric ids. */
export function historyChart(state, metricIds, opts = {}) {
  const colors = ['#4c8dff', '#e4614a', '#35b87a', '#8b5cf6', '#dda23c'];
  const labels = state.history.map((snap) => turnLabel(snap.turn - 1, state.meta.startYear));
  const series = metricIds.map((id, i) => ({
    key: id,
    label: METRIC_BY_ID[id]?.label ?? id,
    color: colors[i % colors.length],
    values: state.history.map((snap) => snap[id]).filter(Number.isFinite),
  }));
  return lineChart(series, { labels, ...opts });
}
