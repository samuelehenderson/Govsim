/**
 * The crime screen.
 *
 * The central column is deliberately *not* a single crime rate. It shows true
 * victimisation and recorded offences side by side, because the gap between
 * them is the thing most likely to mislead a player — and most likely to
 * mislead a real minister reading a real briefing.
 */

import { h, sectionTitle, info, modal, pill } from '../dom.js';
import { metricCard, historyChart } from '../shared.js';
import { sparkline, contributionChart, lineChart } from '../charts.js';
import { CRIME_TYPES, CRIME_GROUPS, CRIME_BY_ID, CRIME_DRIVERS } from '../../data/crimeTypes.js';
import { rate100k, pct01, count, round, turnLabel, money } from '../../util/num.js';

export function crimeView(ctx) {
  const state = ctx.state;
  const stats = state.crimeStats;

  if (!stats) {
    return h('div', sectionTitle('Crime'), h('p.muted', 'End a quarter to generate crime statistics.'));
  }

  return h(
    'div',
    sectionTitle(
      'Crime',
      'Eighteen offence types, each responding to a different set of causes. Click any offence to see exactly what is pushing it up or down this quarter.'
    ),

    h('div.grid.grid-4', ['harmIndex', 'trueCrime', 'recordedCrime', 'clearance'].map((id) => metricCard(ctx, id, { compact: true }))),

    h(
      'div.card',
      h('div.card-title', 'The reporting gap', info('Recorded crime is what reaches the police. True victimisation includes offences never reported. Policies that build trust raise reporting, so recorded crime can rise while people are actually safer.')),
      h(
        'p.card-note',
        `An estimated ${pct01(stats.reportingGap)} of offences never reach the police. ` +
          (stats.reportingGap > 0.62
            ? 'That is a large share: victims are not confident enough in the response to bother, or are afraid of contact with the state. Your recorded figures are flattering you.'
            : 'Reporting is comparatively healthy, which means your recorded statistics are closer to reality — and may look worse as a result.')
      ),
      h(
        'div',
        { style: { display: 'flex', gap: '18px', flexWrap: 'wrap', marginTop: '10px' } },
        h('div', h('div.faint.small', 'True victimisation'), h('div.mono', { style: { fontSize: '20px' } }, `${rate100k((stats.totalIncidents / state.demographics.population) * 1e5)} /100k`)),
        h('div', h('div.faint.small', 'Recorded'), h('div.mono', { style: { fontSize: '20px' } }, `${rate100k((stats.totalRecorded / state.demographics.population) * 1e5)} /100k`)),
        h('div', h('div.faint.small', 'Cost of crime'), h('div.mono', { style: { fontSize: '20px' } }, `${money(stats.economicCost)}/yr`))
      )
    ),

    h(
      'div.card',
      h('div.card-title', 'Offences'),
      h('p.card-note', 'Rates are per 100,000 residents per year. "Change" is against the position you inherited. Click a row for the causal breakdown.'),
      crimeTable(ctx)
    ),

    h(
      'div.card',
      h('div.card-title', 'What investigators are working with', info('These inputs determine clearance rates. Trust comes from community relations; investigative and forensic capacity are measured per case, so rising crime volume dilutes them.')),
      h(
        'div',
        Object.entries(stats.inputs).map(([key, value]) =>
          h(
            'div.kv',
            h('span', INPUT_LABELS[key] ?? key, info(INPUT_HELP[key])),
            h(
              'span',
              { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: '170px' } },
              h(
                'span.dbar',
                { style: { flex: 1, minWidth: '110px' } },
                h('span.dbar-axis'),
                h(`span.dbar-fill.${value >= 0 ? 'pos' : 'neg'}`, {
                  style: value >= 0 ? { left: '50%', width: `${Math.min(50, Math.abs(value) * 38)}%` } : { right: '50%', width: `${Math.min(50, Math.abs(value) * 38)}%` },
                })
              ),
              h('span.kv-value', { style: { minWidth: '44px', textAlign: 'right' } }, value.toFixed(2))
            )
          )
        )
      )
    ),

    h(
      'div.card',
      h('div.card-title', 'Background pressures', info('Slow-moving conditions that mediate most of what policy does. None of these respond quickly.')),
      h(
        'div.grid.grid-3',
        Object.entries(state.pressures).map(([key, value]) =>
          h(
            'div',
            h('div.faint.small', PRESSURE_LABELS[key] ?? key),
            h('div.mono', { style: { fontSize: '16px' } }, round(value, 1)),
            h('div.bar', h('div.bar-fill', { style: { width: `${Math.min(100, (value / (key === 'corruption' || key === 'enforcementChill' ? 100 : 200)) * 100)}%` } }))
          )
        )
      )
    ),

    state.history.length > 2
      ? h('div.card', h('div.card-title', 'Trend'), crimeTrendChart(state))
      : null
  );
}

const INPUT_LABELS = { trust: 'Community cooperation', investigative: 'Detective capacity per case', forensic: 'Forensic capacity per case', witness: 'Witness protection' };
const INPUT_HELP = {
  trust: 'Willingness of the public to report offences and testify. The largest single input to violent crime clearance.',
  investigative: 'Detectives relative to caseload. Solving more crime with the same detectives is not something you can simply decide.',
  forensic: 'Lab throughput relative to caseload. Backlogs here cap clearance for offences where physical evidence exists.',
  witness: 'Whether people who testify are protected. Determines whether homicide and organised crime cases can be built at all.',
};
const PRESSURE_LABELS = {
  gunPrevalence: 'Firearm prevalence',
  alcoholAvailability: 'Alcohol availability',
  digitalExposure: 'Digital exposure',
  illicitMarket: 'Illicit market size',
  gangPresence: 'Organised group presence',
  corruption: 'Institutional corruption',
  enforcementChill: 'Enforcement chill',
  recidivismPool: 'Reoffending pool',
};

function crimeTable(ctx) {
  const state = ctx.state;
  const rows = [];

  for (const group of CRIME_GROUPS) {
    const types = CRIME_TYPES.filter((t) => t.group === group);
    if (!types.length) continue;
    rows.push(h('tr.group-row', h('td', { colspan: 7 }, group)));
    for (const type of types) {
      const cs = state.crime[type.id];
      const base = (state.inherited ?? state.baseline).crime[type.id];
      const change = ((cs.rate - base.rate) / base.rate) * 100;
      const history = state.history.map((snap) => snap[`crime_${type.id}`]).filter(Number.isFinite);
      rows.push(
        h(
          'tr.clickable',
          { onclick: () => openCrimeDetail(ctx, type.id) },
          h('td', type.name),
          h('td.num', rate100k(cs.rate)),
          h('td.num.faint', rate100k(cs.recorded)),
          h('td.num', pct01(cs.clearance, 0)),
          h('td.num', pct01(cs.reporting, 0)),
          h('td.num', { class: change > 1 ? 'bad' : change < -1 ? 'good' : 'faint', style: { color: change > 1 ? 'var(--bad)' : change < -1 ? 'var(--good)' : 'var(--text-faint)' } }, `${change > 0 ? '+' : ''}${round(change, 1)}%`),
          h('td', sparkline(history, { tone: change > 1 ? 'bad' : change < -1 ? 'good' : 'neutral' }))
        )
      );
    }
  }

  return h(
    'div.table-wrap',
    h(
      'table',
      h(
        'thead',
        h(
          'tr',
          h('th', 'Offence'),
          h('th.align-right', 'True rate', info('Estimated real incidence per 100,000, including unreported offences.')),
          h('th.align-right', 'Recorded'),
          h('th.align-right', 'Clearance', info('Share ending with an identified suspect.')),
          h('th.align-right', 'Reported', info('Share of offences that reach the police at all.')),
          h('th.align-right', 'Change'),
          h('th', 'Trend')
        )
      ),
      h('tbody', rows)
    )
  );
}

/** The per-offence causal breakdown — the game's core teaching interaction. */
export function openCrimeDetail(ctx, typeId) {
  const state = ctx.state;
  const type = CRIME_BY_ID[typeId];
  const cs = state.crime[typeId];
  const base = (state.inherited ?? state.baseline).crime[typeId];
  const drivers = state.explain?.drivers?.[`crime.${typeId}`] ?? [];
  const history = state.history.map((snap) => snap[`crime_${typeId}`]).filter(Number.isFinite);
  const labels = state.history.map((snap) => turnLabel(snap.turn - 1, state.meta.startYear));

  modal(
    (close) =>
      h(
        'div',
        h(
          'div.modal-head',
          h(
            'div',
            h('h2', type.name),
            h('p.muted.small', `${rate100k(cs.rate)} per 100,000 · ${pct01(cs.clearance, 0)} cleared · ${pct01(cs.reporting, 0)} reported`)
          ),
          h('button.modal-close', { onclick: close, 'aria-label': 'Close' }, '×')
        ),

        h('p.card-note', type.about),
        type.note ? h('div.lesson', h('div.lesson-title', 'Modelling note'), h('div', type.note)) : null,

        h(
          'div.card',
          h('div.card-title', 'Why this number is moving'),
          h('p.card-note', 'Bars to the right push the offence up; to the left, down. The size is the contribution to this quarter\'s equilibrium.'),
          contributionChart(
            drivers.filter((d) => d.label !== 'Change since you took office').map((d) => ({ label: d.label, value: d.delta / 100, detail: d.detail })),
            { format: (v) => `${v > 0 ? '+' : ''}${round(v * 100, 1)}%` }
          )
        ),

        history.length > 2
          ? h('div.card', h('div.card-title', 'Since you took office'), lineChart([{ key: typeId, label: type.name, color: '#4c8dff', values: history }], { labels, baseline: base.rate, formatY: (v) => rate100k(v) }))
          : null,

        h(
          'div.card',
          h('div.card-title', 'What this offence responds to'),
          h(
            'div.table-wrap',
            h(
              'table',
              h('thead', h('tr', h('th', 'Driver'), h('th.align-right', 'Weight'), h('th', 'What it means'))),
              h(
                'tbody',
                Object.entries(type.drivers)
                  .filter(([, w]) => w !== 0)
                  .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
                  .map(([driverId, weight]) =>
                    h(
                      'tr',
                      h('td', CRIME_DRIVERS[driverId]?.label ?? driverId),
                      h('td.num', { style: { color: weight > 0 ? 'var(--bad)' : 'var(--good)' } }, `${weight > 0 ? '+' : ''}${weight.toFixed(2)}`),
                      h('td.small.muted', CRIME_DRIVERS[driverId]?.help ?? '')
                    )
                  )
              )
            )
          ),
          h('p.faint.small', { style: { marginTop: '8px' } }, 'A positive weight means the driver increases this offence. Weights are fixed properties of the offence type; the driver values change with your decisions.')
        ),

        h(
          'div.card',
          h('div.card-title', 'Consequences'),
          h('p.small.muted', `Average custodial term ${type.sentenceYears} years, imposed in ${pct01(type.custodyShare, 0)} of convictions. Estimated cost per incident ${money(type.costPer / 1e6)}. Harm weight ${type.harm} (homicide = 100).`)
        ),

        h('div.modal-actions', h('button.btn', { onclick: close }, 'Close'))
      ),
    { wide: true }
  );
}

function crimeTrendChart(state) {
  const labels = state.history.map((snap) => turnLabel(snap.turn - 1, state.meta.startYear));
  const colors = ['#4c8dff', '#e4614a', '#35b87a', '#8b5cf6', '#dda23c', '#2fa8b8'];
  const featured = ['homicide', 'robbery', 'burglary', 'cybercrime', 'fraud', 'drugPossession'];
  const series = featured.map((id, i) => ({
    key: id,
    label: CRIME_BY_ID[id].name,
    color: colors[i],
    // Indexed to 100 at campaign start so offences of wildly different volumes
    // can share an axis.
    values: state.history.map((snap) => (snap[`crime_${id}`] / state.baseline.crime[id].rate) * 100).filter(Number.isFinite),
  }));
  return h(
    'div',
    h('p.card-note', 'Indexed to 100 at the start of your term, so offences with very different volumes can be compared on one axis.'),
    lineChart(series, { labels, baseline: 100, height: 260 })
  );
}
