/**
 * Economy, society and environment. These are the slow variables — the ones
 * that pay off after the next election and that the crime and fiscal models
 * lean on hardest.
 */

import { h, sectionTitle, info } from '../dom.js';
import { metricCard, kvList, historyChart } from '../shared.js';
import { staffOf } from '../../data/personnel.js';
import { count, pct, pct01, round, money } from '../../util/num.js';

export function economyView(ctx) {
  const state = ctx.state;
  const eco = state.economy;
  const cyclePhase =
    eco.cycle > 0.35 ? 'expansion' : eco.cycle < -0.35 ? 'contraction' : 'roughly at trend';

  return h(
    'div',
    sectionTitle(
      'Economy',
      'Growth is potential growth plus a business cycle you do not control. A recession will arrive at some point in your term, it will wreck your deficit projections, and consolidating into it will make things worse.'
    ),

    h('div.grid.grid-4', ['gdpGrowth', 'unemployment', 'inflation', 'medianIncome'].map((id) => metricCard(ctx, id, { compact: true }))),

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Output and labour'),
        kvList([
          ['GDP', `${money(eco.gdp)}/yr`],
          ['Potential growth', pct(eco.potentialGrowth), 'What the economy can sustain from productivity and labour supply, before the cycle.'],
          ['Business cycle', `${round(eco.cycle, 2)} — ${cyclePhase}`, 'Exogenous. It is the main reason your plans will not survive contact with reality.'],
          ['Productivity index', round(eco.productivityIndex, 1)],
          ['Labour force participation', pct(eco.laborForceParticipation)],
          ['Youth unemployment', pct(eco.youthUnemployment), 'The strongest demographic predictor of street offending in the crime model.'],
          ['Labour shortage', round(eco.laborShortage, 2), 'Positive means employers cannot fill roles. Migration, wages or automation are the three answers.'],
          ['Business confidence', `${round(eco.businessConfidence, 0)}/100`],
        ])
      ),
      h(
        'div.card',
        h('div.card-title', 'Distribution'),
        kvList([
          ['Median income', `$${Math.round(eco.medianIncome).toLocaleString()}`],
          ['Inequality (Gini)', eco.gini.toFixed(3)],
          ['Poverty rate', pct(eco.povertyRate)],
          ['Child poverty', pct(eco.childPovertyRate)],
          ['Rent burden', pct(state.society.rentBurden * 100), 'What the median renter pays. Above 30% is generally considered unaffordable.'],
          ['Food insecurity', pct01(state.society.foodInsecurity)],
        ]),
        h(
          'p.card-note',
          { style: { marginTop: '10px' } },
          'Aggregate growth and median experience can diverge for years. A government citing the aggregate at people living the median tends to lose.'
        )
      )
    ),

    state.history.length > 2
      ? h('div.card', h('div.card-title', 'Trend'), historyChart(state, ['gdpGrowth', 'unemployment', 'inflation'], { height: 240 }))
      : null
  );
}

export function societyView(ctx) {
  const state = ctx.state;
  const soc = state.society;

  return h(
    'div',
    sectionTitle(
      'Society',
      'Health, housing, education and cohesion. Almost nothing here responds within a year, and several things respond over a decade — which is exactly why they are the first budget lines to be cut and the most expensive to have cut.'
    ),

    h('div.grid.grid-4', ['lifeExpectancy', 'homelessness', 'education', 'cohesion'].map((id) => metricCard(ctx, id, { compact: true }))),

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Health'),
        kvList([
          ['Healthcare access', pct01(soc.healthcareAccess)],
          ['Life expectancy', `${round(soc.lifeExpectancy, 1)} years`],
          ['Mental health access', pct01(soc.mentalHealthAccess), 'When this is missing, the shortfall reappears as police calls and jail beds at several times the cost.'],
          ['Addiction treatment capacity', pct01(soc.treatmentCapacity), 'Share of treatment need met. Feeds directly into drug and property crime.'],
          ['Overdose deaths', `${round(soc.overdoseDeaths, 1)} per 100k`],
          ['Public health nurses', count(staffOf(state.workforce, 'publicHealthNurse'))],
          ['Mental health clinicians', count(staffOf(state.workforce, 'mentalHealthClinician'))],
        ])
      ),
      h(
        'div.card',
        h('div.card-title', 'Housing'),
        kvList([
          ['Homes completed', `${count(soc.housingStarts)}/yr`],
          ['Homes per 1,000 people', round(soc.housingUnitsPerThousand, 1)],
          ['Rent burden', pct(soc.rentBurden * 100)],
          ['Homelessness', `${round(soc.homelessness, 0)} per 100k`],
          ['Housing inspectors', count(staffOf(state.workforce, 'housingInspector')), 'Permitting capacity quietly caps how fast anything gets built.'],
        ]),
        h('p.card-note', { style: { marginTop: '10px' } }, 'Housing cost is the largest single input to homelessness, and homelessness feeds both property crime and health spending.')
      )
    ),

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Education'),
        kvList([
          ['Education index', round(soc.educationIndex, 1), 'A stock of accumulated schooling, not a tap. It moves slowly by design.'],
          ['Graduation rate', pct01(soc.graduationRate)],
          ['Pupils per teacher', round(soc.studentTeacherRatio, 1)],
          ['Teachers', count(staffOf(state.workforce, 'teacher'))],
          ['Childcare access', pct01(soc.childcareAccess)],
        ])
      ),
      h(
        'div.card',
        h('div.card-title', 'Cohesion and rights'),
        kvList([
          ['Social cohesion', `${round(soc.socialCohesion, 0)}/100`],
          ['Trust in government', `${round(soc.trustInGovernment, 0)}/100`],
          ['Civil liberties', `${round(soc.civilLiberties, 0)}/100`, 'Easy to trade away in a crisis and very hard to get back.'],
          ['Discrimination', `${round(soc.discrimination, 0)}/100`],
          ['Civil unrest', `${round(soc.unrest, 0)}/100`],
          ['Institutional corruption', `${round(state.pressures.corruption, 1)}/100`, 'Degrades procurement, enforcement and tax compliance simultaneously.'],
        ])
      )
    ),

    h(
      'div.card',
      h('div.card-title', 'Environment'),
      h(
        'div.grid.grid-4',
        ['emissions', 'airQuality', 'renewables', 'resilience'].map((id) => metricCard(ctx, id, { compact: true }))
      ),
      h(
        'p.card-note',
        { style: { marginTop: '10px' } },
        'Air quality is not only an environmental metric here. Particulate and lead exposure in childhood feed the crime model directly, with a lag of about two decades — one of the better-evidenced and least intuitive links in the whole system.'
      )
    ),

    state.history.length > 2
      ? h('div.card', h('div.card-title', 'Trend'), historyChart(state, ['cohesion', 'trust', 'homelessness'], { height: 220 }))
      : null
  );
}
