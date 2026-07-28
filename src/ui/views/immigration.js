/**
 * The immigration screen.
 *
 * The design goal is to put the flows, the backlog and public opinion on the
 * same page, so the divergence between what is measured and what is believed is
 * unavoidable rather than something the player has to go looking for.
 */

import { h, sectionTitle, info } from '../dom.js';
import { metricCard, kvList, historyChart, callout } from '../shared.js';
import { lineChart } from '../charts.js';
import { staffOf } from '../../data/personnel.js';
import { count, pct, pct01, round, money, turnLabel } from '../../util/num.js';

export function immigrationView(ctx) {
  const state = ctx.state;
  const im = state.immigration;
  const dem = state.demographics;

  return h(
    'div',
    sectionTitle(
      'Immigration',
      'Four things move independently here: how many people arrive, how fast you can decide their cases, how well they are absorbed, and what the public believes. The last one does not track the first three.'
    ),

    h('div.grid.grid-4', ['netMigration', 'asylumBacklog', 'integration', 'immigrationSupport'].map((id) => metricCard(ctx, id, { compact: true }))),

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Flows'),
        kvList([
          ['Legal admissions', `${count(im.legalAdmissions)}/yr`, 'Limited by the lesser of your quota and your processing capacity.'],
          ['Admission ceiling', `${count(im.legalQuota)}/yr`],
          ['Irregular arrivals', `${count(im.irregularArrivals)}/yr`, 'Driven by conditions abroad, enforcement, labour demand and smuggling economics.'],
          ['Removals', `${count(im.deportations)}/yr`],
          ['Net migration', `${count(im.netMigration ?? 0)}/yr`],
          ['Naturalisations', `${count(dem.naturalizationsPerYear)}/yr`],
        ]),
        im.legalQuota > im.legalAdmissions * 1.05
          ? h(
              'p.small',
              { style: { color: 'var(--warn)', marginTop: '8px' } },
              `Your ceiling exceeds what you can process by ${count(im.legalQuota - im.legalAdmissions)} a year. Raising the quota further changes nothing until you hire visa processing officers.`
            )
          : null
      ),
      h(
        'div.card',
        h('div.card-title', 'Caseload'),
        kvList([
          ['Asylum backlog', count(im.asylumBacklog)],
          ['Decisions', `${count(im.asylumDecisionsPerYear)}/yr`, 'Determined jointly by asylum officers and immigration judges.'],
          ['Average wait', `${round(im.asylumWaitYears ?? 0, 1)} years`],
          ['Grant rate', pct01(im.asylumGrantRate, 0)],
          ['Visa backlog', count(im.visaBacklog)],
          ['Time to work authorisation', `${round(im.workPermitMonths, 1)} months`, 'The single biggest determinant of whether an arrival pays tax or works informally.'],
          ['In detention', count(im.detentionPopulation)],
          ['Asylum officers', count(staffOf(state.workforce, 'asylumOfficer'))],
          ['Immigration judges', count(staffOf(state.workforce, 'immigrationJudge'))],
        ]),
        (im.asylumWaitYears ?? 0) > 2
          ? h(
              'p.small',
              { style: { color: 'var(--bad)', marginTop: '8px' } },
              'A backlog is not a neutral queue. People waiting cannot work legally and cannot be removed, and the state pays for them throughout. This is the cheapest problem on this page to fix and the most expensive to leave.'
            )
          : null
      )
    ),

    h(
      'div.split',
      h(
        'div.card',
        h('div.card-title', 'Population'),
        kvList([
          ['Total population', count(dem.population)],
          ['Foreign-born, with status', count(dem.foreignBornLegal)],
          ['Undocumented', count(dem.undocumented)],
          ['Integration index', `${round(im.integrationIndex, 0)}/100`, 'Language, employment and credential use among arrivals.'],
          ['Net fiscal contribution', `${money(im.fiscalContribution ?? 0)}/yr`, 'Tax paid by migrants working legally, net of service costs for those who cannot.'],
          ['Labour market effect', round(im.laborContribution ?? 0, 2), 'Contribution to labour supply, feeding growth and easing shortages.'],
        ])
      ),
      h(
        'div.card',
        h('div.card-title', 'Opinion'),
        kvList([
          ['Support for current levels', pct(im.publicSupport, 0)],
          ['Believe migration drives crime', pct(im.perceivedCrimeLink, 0)],
          ['Enforcement chill', `${round(state.pressures.enforcementChill, 0)}/100`, 'How afraid immigrant communities are to contact the police. Suppresses reporting without reducing offending.'],
          ['Discrimination index', `${round(state.society.discrimination, 0)}/100`],
        ]),
        perceptionCallout(state)
      )
    ),

    h(
      'div.card',
      h('div.card-title', 'How this model treats immigration and crime', info('Stated openly because it is the most consequential modelling decision in the game.')),
      callout(
        'evidence',
        'The modelling choice',
        'This simulation applies no direct offending-propensity effect to migrants. The weight of research finds immigrant populations offend at rates at or below comparable native-born populations, and finds no reliable association between immigration levels and crime rates. Immigration therefore reaches crime here only through channels that are actually evidenced: population change alters the denominator of every per-capita rate; labour supply affects unemployment and wages; enforcement posture affects whether victims and witnesses will talk to police; and hostile rhetoric raises discrimination, which lowers social cohesion.'
      ),
      callout(
        'tradeoff',
        'What this means in play',
        'Enforcement-heavy strategies will raise removals, which is what they promise. They will also raise enforcement chill, which lowers clearance rates for offences committed against immigrant communities and makes human trafficking substantially harder to detect. Meanwhile public belief about migration and crime tracks political messaging rather than the statistics — so the political problem stays real even when the empirical claim behind it is not.'
      )
    ),

    state.history.length > 2 ? h('div.card', h('div.card-title', 'Perception against measurement'), perceptionChart(state)) : null
  );
}

function perceptionCallout(state) {
  const im = state.immigration;
  const harm = state.crimeStats?.harmIndex ?? 100;
  if (im.perceivedCrimeLink > 52 && harm < 99) {
    return h(
      'p.small',
      { style: { color: 'var(--warn)', marginTop: '8px' } },
      `${Math.round(im.perceivedCrimeLink)}% of the public link migration to crime while harm-weighted crime is ${round(100 - harm, 1)}% below where you started. ` +
        'Belief on this question moves with messaging, not with the figures.'
    );
  }
  return null;
}

function perceptionChart(state) {
  const labels = state.history.map((snap) => turnLabel(snap.turn - 1, state.meta.startYear));
  return h(
    'div',
    h(
      'p.card-note',
      'Both series indexed to their starting values. If the belief line and the crime line move apart, the gap is being produced by something other than crime.'
    ),
    lineChart(
      [
        {
          key: 'perceived',
          label: 'Believe migration drives crime (indexed)',
          color: '#e4614a',
          values: state.history.map((snap) => (snap.perceivedCrimeLink / 38) * 100).filter(Number.isFinite),
        },
        { key: 'harm', label: 'Crime harm index', color: '#4c8dff', values: state.history.map((snap) => snap.harmIndex).filter(Number.isFinite) },
        {
          key: 'chill',
          label: 'Enforcement chill (indexed)',
          color: '#dda23c',
          values: state.history.map((snap) => (snap.enforcementChill / 20) * 100).filter(Number.isFinite),
        },
      ],
      { labels, baseline: 100, height: 220 }
    )
  );
}
