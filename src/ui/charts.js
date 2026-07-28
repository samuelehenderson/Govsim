/**
 * Inline SVG charts.
 *
 * Hand-rolled rather than pulled from a library so the game stays dependency
 * free and opens from the filesystem. Only three shapes are needed: a line over
 * time, a sparkline, and a horizontal contribution chart for the "why?" panels.
 */

import { h } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    el.setAttribute(k, String(v));
  }
  for (const child of children.flat()) if (child) el.appendChild(child);
  return el;
}

/**
 * Line chart over the campaign history.
 * `series` is [{ key, label, color, values: number[] }].
 */
export function lineChart(series, { width = 640, height = 220, labels = [], baseline = null, formatY = (v) => String(Math.round(v * 10) / 10) } = {}) {
  const pad = { top: 14, right: 16, bottom: 26, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  if (!all.length) return h('div.chart-empty', 'Not enough history yet — end a few turns.');

  let min = Math.min(...all, baseline ?? Infinity);
  let max = Math.max(...all, baseline ?? -Infinity);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const range = max - min;
  min -= range * 0.08;
  max += range * 0.08;

  const n = Math.max(...series.map((s) => s.values.length));
  const x = (i) => pad.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v) => pad.top + plotH - ((v - min) / (max - min)) * plotH;

  const gridLines = [];
  const ticks = 4;
  for (let t = 0; t <= ticks; t++) {
    const value = min + ((max - min) * t) / ticks;
    const yy = y(value);
    gridLines.push(svgEl('line', { x1: pad.left, x2: width - pad.right, y1: yy, y2: yy, class: 'grid' }));
    gridLines.push(svgEl('text', { x: pad.left - 8, y: yy + 4, class: 'axis-label', 'text-anchor': 'end' }, document.createTextNode(formatY(value))));
  }

  const paths = series.map((s) => {
    const d = s.values
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .join(' ');
    return svgEl('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
  });

  const baselineEl = baseline != null
    ? svgEl('line', { x1: pad.left, x2: width - pad.right, y1: y(baseline), y2: y(baseline), class: 'baseline-line' })
    : null;

  const xLabels = [];
  const labelStep = Math.max(1, Math.ceil(n / 6));
  for (let i = 0; i < n; i += labelStep) {
    if (!labels[i]) continue;
    xLabels.push(svgEl('text', { x: x(i), y: height - 6, class: 'axis-label', 'text-anchor': 'middle' }, document.createTextNode(labels[i])));
  }

  const svg = svgEl(
    'svg',
    { viewBox: `0 0 ${width} ${height}`, class: 'chart', preserveAspectRatio: 'none', role: 'img' },
    gridLines,
    baselineEl,
    paths,
    xLabels
  );

  const legend = h(
    'div.legend',
    series.map((s) => h('span.legend-item', h('i', { style: { background: s.color } }), s.label))
  );

  return h('div.chart-wrap', svg, series.length > 1 ? legend : null);
}

/** A tiny inline trend line, for table rows. */
export function sparkline(values, { width = 92, height = 26, tone = 'neutral' } = {}) {
  const clean = values.filter(Number.isFinite);
  if (clean.length < 2) return h('span.spark-empty', '—');
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const x = (i) => (i / (clean.length - 1)) * width;
  const y = (v) => height - 3 - ((v - min) / span) * (height - 6);
  const d = clean.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return h(
    'span.spark',
    svgEl(
      'svg',
      { viewBox: `0 0 ${width} ${height}`, class: `sparkline spark-${tone}`, preserveAspectRatio: 'none' },
      svgEl('path', { d, fill: 'none', 'stroke-width': 1.8 })
    )
  );
}

/**
 * Horizontal diverging bars showing what pushed a metric up or down.
 * `items` is [{ label, value, detail }].
 */
export function contributionChart(items, { format = (v) => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2)) } = {}) {
  if (!items.length) return h('p.muted', 'No attributed drivers this turn.');
  const scale = Math.max(...items.map((i) => Math.abs(i.value)), 1e-6);
  return h(
    'ul.contrib',
    items.map((item) =>
      h(
        'li.contrib-row',
        { title: item.detail || '' },
        h('span.contrib-label', item.label),
        h(
          'span.contrib-track',
          h('span.contrib-axis'),
          h(`span.contrib-bar.${item.value >= 0 ? 'up' : 'down'}`, {
            style:
              item.value >= 0
                ? { left: '50%', width: `${(Math.abs(item.value) / scale) * 49}%` }
                : { right: '50%', width: `${(Math.abs(item.value) / scale) * 49}%` },
          })
        ),
        h('span.contrib-value', format(item.value))
      )
    )
  );
}

/** Stacked proportion bar, `parts` is [{ label, value, color }]. */
export function stackedBar(parts, { height = 22 } = {}) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  return h(
    'div.stack',
    { style: { height: `${height}px` } },
    parts.map((p) =>
      h('div.stack-part', {
        style: { width: `${(Math.max(0, p.value) / total) * 100}%`, background: p.color },
        title: `${p.label}: ${Math.round((p.value / total) * 100)}%`,
      })
    )
  );
}

export const SERIES_COLORS = ['#3f7cf0', '#e0653f', '#33a06f', '#8b5cf6', '#d9a441', '#2fa8b8', '#c2447a', '#6b7a8f'];
