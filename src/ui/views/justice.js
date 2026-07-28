/**
 * Courts and corrections, presented as a pipeline so the bottleneck is visible.
 * The stage that is currently constraining everything is highlighted, because
 * "where is the queue?" is the question this screen exists to answer.
 */

import { h, sectionTitle, info, pill } from '../dom.js';
import { metricCard, kvList, historyChart } from '../shared.js';
import { openExplain } from '../shared.js';
import { staffOf } from '../../data/personnel.js';
import { count, pct, pct01, round, money } from '../../util/num.js';

export function justiceView(ctx) {
  const state = ctx.state;
  const j = state.justice;

  if (!j.courtCapacity) {
    return h('div', sectionTitle('Justice'), h('p.muted', 'End a quarter to generate justice system statistics.'));
  }

  const overloaded = j.caseInflow > j.courtCapacity;
  const crowded = (j.overcrowding ?? 1) > 1;
  const supervisionStrained = j.supervisionCaseload > 140;

  return h(
    'div',
    sectionTitle(
      'Courts & corrections',
      'What the police clear, the courts must resolve, and what the courts convict, the prisons must hold. A constraint anywhere in this chain degrades everything downstream — and the deterrent effect of the whole system depends on it working end to end.'
    ),

    h('div.grid.grid-4', ['caseBacklog', 'timeToTrial', 'prisonPopulation', 'recidivism'].map((id) => metricCard(ctx, id, { compact: true }))),

    h(
      'div.card',
      h('div.card-title', 'The pipeline'),
      h(
        'div.pipeline',
        stage('Offences', count(state.crimeStats?.totalIncidents ?? 0), 'True incidence per year, including unreported.'),
        arrow(),
        stage('Reported', count(state.crimeStats?.totalRecorded ?? 0), 'What reaches the police.'),
        arrow(),
        stage('Cleared', count(state.crimeStats?.clearedCases ?? 0), 'Ending with an identified suspect.'),
        arrow(),
        stage('Court capacity', count(j.courtCapacity), 'Cases resolvable per year at current staffing.', overloaded),
        arrow(),
        stage('Convictions', count(j.convictionsPerYear), 'Per year.'),
        arrow(),
        stage('In custody', count(j.prisonPopulation), 'Current stock.', crowded)
      ),
      overloaded
        ? h(
            'p.small',
            { style: { color: 'var(--bad)', marginTop: '10px' } },
            `Cases are arriving faster than the courts can resolve them (${count(j.caseInflow)} against ${count(j.courtCapacity)}). ` +
              'The backlog is growing and time to trial is rising, which weakens deterrence for every offence type. Judges, prosecutors, public defenders and court administrators are all binding constraints here — hiring only one of them will not fix it.'
          )
        : h('p.small', { style: { color: 'var(--good)', marginTop: '10px' } }, 'The courts are keeping pace with the caseload.'),
      crowded
        ? h(
            'p.small',
            { style: { color: 'var(--bad)' } },
            `Prisons are at ${pct((j.overcrowding ?? 1) * 100, 0)} of usable capacity. Usable capacity is the lesser of beds built and beds you have corrections officers to staff — currently ${count(j.effectiveCapacity)}.`
          )
        : null
    ),

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Courts'),
        kvList([
          ['Cases arriving', `${count(j.caseInflow)}/yr`],
          ['Court capacity', `${count(j.courtCapacity)}/yr`, 'Determined jointly by judges, prosecutors, public defenders and administrators — they are complements, not substitutes.'],
          ['Backlog', count(j.caseBacklog)],
          ['Time to trial', `${round(j.avgMonthsToTrial, 1)} months`],
          ['Diverted from prosecution', pct01(j.diversionShare, 0), 'Cases routed to treatment or restorative programmes instead.'],
          ['Conviction rate', pct01(j.convictionRate ?? 0.68, 0)],
          [
            'Wrongful conviction index',
            round(j.wrongfulConvictionIndex, 0),
            'Indexed to 100 at campaign start. Rises when public defenders are overloaded — which also slows the courts down through appeals and retrials.',
          ],
        ])
      ),
      h(
        'div.card',
        h('div.card-title', 'Corrections'),
        kvList([
          ['Prison population', count(j.prisonPopulation)],
          ['Beds built', count(j.prisonCapacity)],
          ['Beds staffed', count(j.effectiveCapacity), 'Corrections officers × 10. Beds you cannot staff are beds you do not have.'],
          ['Occupancy', pct((j.overcrowding ?? 1) * 100, 0)],
          ['Held pre-trial', count(j.jailPretrial), 'People in custody who have not been convicted. Falls with pretrial release reform and with a smaller backlog.'],
          ['Admissions', `${count(j.admissionsPerYear)}/yr`],
          ['Releases', `${count(j.releasesPerYear)}/yr`],
          ['Average sentence', `${round(j.avgSentence, 2)} years`],
          ['Programme coverage', pct01(j.rehabCoverage, 0), 'Share of prisoners in education, work or therapy. Collapses under overcrowding.'],
          ['Reoffending within 3 years', pct01(j.recidivism3yr, 1)],
          ['Supervision caseload', `${round(j.supervisionCaseload, 0)} per officer`, 'Above about 140 the supervision stops being meaningful.'],
        ]),
        supervisionStrained
          ? h('p.small', { style: { color: 'var(--warn)' } }, 'Probation caseloads are too high for supervision to do much. Parole becomes riskier and reoffending rises.')
          : null
      )
    ),

    h(
      'div.card',
      h('div.card-title', 'The feedback loop', info('This is the mechanism that makes corrections policy compound over time.')),
      h(
        'p.card-note',
        `Roughly ${count(j.releasesPerYear)} people leave custody each year. At a reoffending rate of ${pct01(j.recidivism3yr, 1)}, a predictable share of next year's offences ` +
          'will be committed by people released this year. That is why in-prison programmes and reentry support show up in the crime figures two to three years later — and why cutting them looks free until it is not.'
      ),
      h('p.card-note', `The reoffending pool currently sits at ${round(state.pressures.recidivismPool, 0)} against 100 at campaign start.`)
    ),

    state.history.length > 2
      ? h('div.card', h('div.card-title', 'Trend'), historyChart(state, ['prisonPopulation', 'caseBacklog'], { height: 220, formatY: (v) => count(v) }))
      : null
  );
}

function stage(label, value, help, bottleneck = false) {
  return h(
    `div.pipeline-stage${bottleneck ? '.bottleneck' : ''}`,
    { title: help },
    h('div.pipeline-stage-label', label),
    h('div.pipeline-stage-value', value),
    bottleneck ? pill('constraint', 'bad') : null
  );
}

function arrow() {
  return h('div.pipeline-arrow', '→');
}
