/**
 * The metric registry.
 *
 * One definition per number the player sees, so the dashboard, the charts, the
 * history record and the end-of-term report all describe the same quantity the
 * same way. `help` is written for someone who has never seen the term before —
 * this is the game's main vocabulary-teaching surface.
 */

import { money, pct, pct01, count, rate100k, round } from '../util/num.js';
import { CRIME_TYPES } from '../data/crimeTypes.js';

const M = (m) => ({ better: 'higher', group: 'Overview', ...m });

export const METRICS = [
  // -- headline ----------------------------------------------------------
  M({
    id: 'approval',
    label: 'Approval',
    group: 'Politics',
    get: (s) => s.politics.approval,
    format: (v) => pct(v, 0),
    explainKey: 'politics.approval',
    help: 'Share of the public who approve of your administration, weighted by how likely each group is to vote. Below 40% you will struggle to pass anything; below 25% for a sustained period you will be removed.',
  }),
  M({
    id: 'politicalCapital',
    label: 'Political capital',
    group: 'Politics',
    get: (s) => s.politics.politicalCapital,
    format: (v) => round(v, 0).toString(),
    help: 'The currency of getting things done. Spent when you enact policy, regenerated slowly by approval and legislative support. It is the reason you cannot do everything at once even with a full treasury.',
  }),
  M({
    id: 'legislature',
    label: 'Legislative support',
    group: 'Politics',
    get: (s) => s.politics.legislatureSupport,
    format: (v) => pct(v, 0),
    help: 'Share of the chamber likely to back you. Contentious policies need more of it.',
  }),
  M({
    id: 'unrest',
    label: 'Civil unrest',
    group: 'Politics',
    get: (s) => s.society.unrest,
    format: (v) => `${round(v, 0)}/100`,
    better: 'lower',
    help: 'Protest, disorder and open confrontation with the state. Driven by unemployment, inequality, inflation, discrimination and heavy-handed policing.',
  }),

  // -- fiscal ------------------------------------------------------------
  M({
    id: 'balance',
    label: 'Budget balance',
    group: 'Fiscal',
    get: (s) => s.fiscal.balance,
    format: (v) => `${money(v, { showPlus: true })}/yr`,
    explainKey: 'fiscal.spending',
    help: 'Revenue minus spending, per year. A deficit is not automatically bad — borrowing to build something that raises future output can pay for itself. Borrowing to cover running costs cannot.',
  }),
  M({
    id: 'debt',
    label: 'Public debt',
    group: 'Fiscal',
    get: (s) => s.fiscal.debt,
    format: (v) => money(v),
    better: 'lower',
    explainKey: 'fiscal.debt',
    help: 'Total outstanding government borrowing. What matters is the ratio to GDP and its direction, not the raw number.',
  }),
  M({
    id: 'debtRatio',
    label: 'Debt to GDP',
    group: 'Fiscal',
    get: (s) => (s.fiscal.debtRatio ?? s.fiscal.debt / s.economy.gdp) * 100,
    format: (v) => pct(v, 0),
    better: 'lower',
    help: 'Debt measured against the size of the economy. Above roughly 90% the interest bill starts crowding out programme spending; above 150% markets begin to price the risk of not being repaid.',
  }),
  M({
    id: 'revenue',
    label: 'Revenue',
    group: 'Fiscal',
    get: (s) => s.fiscal.revenue,
    format: (v) => `${money(v)}/yr`,
    explainKey: 'fiscal.revenue',
    help: 'Everything the state collects. Rises with growth and compliance, falls with recession and evasion.',
  }),
  M({
    id: 'interestRate',
    label: 'Borrowing cost',
    group: 'Fiscal',
    get: (s) => s.fiscal.interestRate,
    format: (v) => pct(v),
    better: 'lower',
    help: 'The rate you pay on public debt. Rises with the debt ratio and the deficit. Every point costs you real money that buys nothing.',
  }),

  // -- economy -----------------------------------------------------------
  M({
    id: 'gdpGrowth',
    label: 'Growth',
    group: 'Economy',
    get: (s) => s.economy.gdpGrowth,
    format: (v) => pct(v),
    explainKey: 'economy.growth',
    help: 'Annual real output growth. Partly yours, largely the business cycle. Expect a recession at some point in your term.',
  }),
  M({
    id: 'unemployment',
    label: 'Unemployment',
    group: 'Economy',
    get: (s) => s.economy.unemployment,
    format: (v) => pct(v),
    better: 'lower',
    help: 'Share of the labour force out of work and looking. One of the strongest drivers of both crime and your approval rating.',
  }),
  M({
    id: 'inflation',
    label: 'Inflation',
    group: 'Economy',
    get: (s) => s.economy.inflation,
    format: (v) => pct(v),
    better: 'lower',
    help: 'The rate at which prices rise. Voters punish this more reliably than almost any other indicator, including unemployment.',
  }),
  M({
    id: 'medianIncome',
    label: 'Median income',
    group: 'Economy',
    get: (s) => s.economy.medianIncome,
    format: (v) => `$${Math.round(v).toLocaleString()}`,
    help: 'What the household in the middle earns. Diverges from GDP per head when growth concentrates — and the divergence is usually the political story.',
  }),
  M({
    id: 'gini',
    label: 'Inequality (Gini)',
    group: 'Economy',
    get: (s) => s.economy.gini,
    format: (v) => v.toFixed(3),
    better: 'lower',
    help: 'Income inequality on a 0-to-1 scale, where 0 is perfect equality. Moves slowly. Associated with violent crime more strongly than absolute poverty is.',
  }),
  M({
    id: 'poverty',
    label: 'Poverty rate',
    group: 'Economy',
    get: (s) => s.economy.povertyRate,
    format: (v) => pct(v),
    better: 'lower',
    help: 'Share of people below the poverty line. Feeds crime, health and education outcomes simultaneously.',
  }),

  // -- crime -------------------------------------------------------------
  M({
    id: 'harmIndex',
    label: 'Crime harm index',
    group: 'Crime',
    get: (s) => s.crimeStats?.harmIndex ?? 100,
    format: (v) => round(v, 1).toString(),
    better: 'lower',
    help: 'All offences weighted by how much damage each one does, indexed to 100 at campaign start. A better measure of whether people are safer than counting incidents, because it does not treat a homicide and a bicycle theft as equivalent.',
  }),
  M({
    id: 'recordedCrime',
    label: 'Recorded offences',
    group: 'Crime',
    get: (s) => ((s.crimeStats?.totalRecorded ?? 0) / s.demographics.population) * 1e5,
    format: (v) => rate100k(v),
    better: 'lower',
    help: 'Offences per 100,000 people that actually reach the police. This is the number newspapers print, and it moves with reporting behaviour as much as with real crime.',
  }),
  M({
    id: 'trueCrime',
    label: 'True victimisation',
    group: 'Crime',
    get: (s) => ((s.crimeStats?.totalIncidents ?? 0) / s.demographics.population) * 1e5,
    format: (v) => rate100k(v),
    better: 'lower',
    help: 'Estimated offences per 100,000 including those never reported. The gap between this and the recorded figure is the reporting gap, and closing it is usually a sign of success even though it looks like failure.',
  }),
  M({
    id: 'clearance',
    label: 'Clearance rate',
    group: 'Crime',
    get: (s) => (s.crimeStats?.avgClearance ?? 0) * 100,
    format: (v) => pct(v),
    help: 'Share of recorded offences ending with an identified suspect. Certainty of being caught deters far more reliably than severity of punishment, which makes this the most important number on this page.',
  }),
  M({
    id: 'crimeCost',
    label: 'Cost of crime',
    group: 'Crime',
    get: (s) => s.crimeStats?.economicCost ?? 0,
    format: (v) => `${money(v)}/yr`,
    better: 'lower',
    help: 'Estimated economic cost of victimisation per year: medical costs, lost property, lost output and criminal justice response.',
  }),

  // -- justice -----------------------------------------------------------
  M({
    id: 'prisonPopulation',
    label: 'Prison population',
    group: 'Justice',
    get: (s) => s.justice.prisonPopulation,
    format: (v) => count(v),
    better: 'lower',
    explainKey: 'justice.prison',
    help: 'People in custody. A stock, not a flow: it responds to sentence length with a lag of years, which is why sentencing changes are so hard to reverse.',
  }),
  M({
    id: 'overcrowding',
    label: 'Prison occupancy',
    group: 'Justice',
    get: (s) => (s.justice.overcrowding ?? 1) * 100,
    format: (v) => pct(v, 0),
    better: 'lower',
    help: 'Population against usable capacity. Usable capacity is limited by corrections officers as well as by beds. Above 100% programmes collapse and violence rises.',
  }),
  M({
    id: 'recidivism',
    label: 'Reoffending rate',
    group: 'Justice',
    get: (s) => s.justice.recidivism3yr * 100,
    format: (v) => pct(v),
    better: 'lower',
    explainKey: 'justice.recidivism',
    help: 'Share reconvicted within three years of release. A predictable share of next year\'s crime is committed by people released this year, which makes this one of the most controllable inputs to crime.',
  }),
  M({
    id: 'caseBacklog',
    label: 'Court backlog',
    group: 'Justice',
    get: (s) => s.justice.caseBacklog,
    format: (v) => count(v),
    better: 'lower',
    explainKey: 'justice.backlog',
    help: 'Cases waiting to be resolved. A large backlog weakens deterrence across every offence type, because a consequence years away is barely a consequence.',
  }),
  M({
    id: 'timeToTrial',
    label: 'Time to trial',
    group: 'Justice',
    get: (s) => s.justice.avgMonthsToTrial,
    format: (v) => `${round(v, 1)} mo`,
    better: 'lower',
    help: 'Average months from charge to resolution. Long delays harm victims, defendants and deterrence together.',
  }),

  // -- immigration -------------------------------------------------------
  M({
    id: 'netMigration',
    label: 'Net migration',
    group: 'Immigration',
    get: (s) => s.immigration.netMigration ?? 0,
    format: (v) => `${count(v)}/yr`,
    better: 'neutral',
    help: 'Arrivals minus departures per year, across all routes.',
  }),
  M({
    id: 'asylumBacklog',
    label: 'Asylum backlog',
    group: 'Immigration',
    get: (s) => s.immigration.asylumBacklog,
    format: (v) => count(v),
    better: 'lower',
    explainKey: 'immigration.backlog',
    help: 'Undecided claims. A backlog is not a neutral queue — it creates a population who cannot work legally and cannot be removed, at permanent cost to the state.',
  }),
  M({
    id: 'undocumented',
    label: 'Undocumented population',
    group: 'Immigration',
    get: (s) => s.demographics.undocumented,
    format: (v) => count(v),
    better: 'lower',
    help: 'People living without legal status. Grows with irregular arrival and backlogs, shrinks with removals, regularisation and voluntary departure.',
  }),
  M({
    id: 'integration',
    label: 'Integration index',
    group: 'Immigration',
    get: (s) => s.immigration.integrationIndex,
    format: (v) => `${round(v, 0)}/100`,
    help: 'How well arrivals are absorbed: language, employment, credential use. The main determinant of whether migration is fiscally positive.',
  }),
  M({
    id: 'immigrationSupport',
    label: 'Public support',
    group: 'Immigration',
    get: (s) => s.immigration.publicSupport,
    format: (v) => pct(v, 0),
    help: 'Support for current immigration levels. Responds to rhetoric and visible disorder far more than to the actual numbers.',
  }),
  M({
    id: 'perceivedCrimeLink',
    label: 'Belief migration drives crime',
    group: 'Immigration',
    get: (s) => s.immigration.perceivedCrimeLink,
    format: (v) => pct(v, 0),
    better: 'lower',
    help: 'Share of the public who believe migration raises crime. Tracked separately from the crime statistics on purpose: it moves with political messaging, and the two can diverge sharply.',
  }),
  M({
    id: 'enforcementChill',
    label: 'Enforcement chill',
    group: 'Immigration',
    get: (s) => s.pressures.enforcementChill,
    format: (v) => `${round(v, 0)}/100`,
    better: 'lower',
    help: 'How far fear of immigration enforcement stops victims and witnesses contacting police — including citizens in mixed-status families. Suppresses recorded crime without reducing the offences themselves.',
  }),

  // -- society -----------------------------------------------------------
  M({
    id: 'lifeExpectancy',
    label: 'Life expectancy',
    group: 'Society',
    get: (s) => s.society.lifeExpectancy,
    format: (v) => `${round(v, 1)} yrs`,
    help: 'The broadest single summary of whether a health system and a society are working.',
  }),
  M({
    id: 'overdose',
    label: 'Overdose deaths',
    group: 'Society',
    get: (s) => s.society.overdoseDeaths,
    format: (v) => rate100k(v),
    better: 'lower',
    help: 'Deaths per 100,000 per year. Responds faster to harm reduction than to any enforcement measure.',
  }),
  M({
    id: 'homelessness',
    label: 'Homelessness',
    group: 'Society',
    get: (s) => s.society.homelessness,
    format: (v) => rate100k(v),
    better: 'lower',
    help: 'People without stable housing, per 100,000. Driven mainly by housing cost, then by mental health and addiction capacity.',
  }),
  M({
    id: 'rentBurden',
    label: 'Rent burden',
    group: 'Society',
    get: (s) => s.society.rentBurden * 100,
    format: (v) => pct(v),
    better: 'lower',
    help: 'What the median renter pays as a share of income. Above 30% is generally considered unaffordable.',
  }),
  M({
    id: 'education',
    label: 'Education index',
    group: 'Society',
    get: (s) => s.society.educationIndex,
    format: (v) => round(v, 1).toString(),
    help: 'Schooling outcomes, indexed to 100 at campaign start. Moves very slowly — it is a stock of accumulated learning, not a tap you can turn.',
  }),
  M({
    id: 'cohesion',
    label: 'Social cohesion',
    group: 'Society',
    get: (s) => s.society.socialCohesion,
    format: (v) => `${round(v, 0)}/100`,
    explainKey: 'society.cohesion',
    help: 'Whether people believe they are in the same society as one another. Protective against almost every offence type and slow to rebuild once lost.',
  }),
  M({
    id: 'trust',
    label: 'Trust in government',
    group: 'Society',
    get: (s) => s.society.trustInGovernment,
    format: (v) => `${round(v, 0)}/100`,
    help: 'Belief that the state is competent and honest. Feeds tax compliance, crime reporting and your ability to ask for anything difficult.',
  }),
  M({
    id: 'civilLiberties',
    label: 'Civil liberties',
    group: 'Society',
    get: (s) => s.society.civilLiberties,
    format: (v) => `${round(v, 0)}/100`,
    help: 'Privacy, due process and freedom from arbitrary state power. Easy to trade away in a crisis and very hard to get back.',
  }),

  // -- environment -------------------------------------------------------
  M({
    id: 'emissions',
    label: 'Emissions per head',
    group: 'Environment',
    get: (s) => s.environment.co2PerCapita,
    format: (v) => `${round(v, 1)} t`,
    better: 'lower',
    help: 'Tonnes of CO2 per person per year.',
  }),
  M({
    id: 'airQuality',
    label: 'Air quality',
    group: 'Environment',
    get: (s) => s.environment.airQualityIndex,
    format: (v) => `${round(v, 0)}/100`,
    help: 'Higher is cleaner. Affects health spending directly, and through childhood exposure has a real if slow effect on cognition and later violence.',
  }),
  M({
    id: 'renewables',
    label: 'Clean energy share',
    group: 'Environment',
    get: (s) => s.environment.renewableShare * 100,
    format: (v) => pct(v, 0),
    help: 'Share of generation from non-emitting sources.',
  }),
  M({
    id: 'resilience',
    label: 'Disaster resilience',
    group: 'Environment',
    get: (s) => s.environment.resilienceIndex,
    format: (v) => `${round(v, 0)}/100`,
    help: 'Preparedness for floods, fires and storms. Invisible until the day it is not.',
  }),
];

export const METRIC_BY_ID = Object.fromEntries(METRICS.map((m) => [m.id, m]));

export const METRIC_GROUPS = [...new Set(METRICS.map((m) => m.group))];

/** Metrics shown on the main dashboard, in order. */
export const HEADLINE_METRICS = [
  'approval',
  'balance',
  'harmIndex',
  'unemployment',
  'debtRatio',
  'clearance',
  'gdpGrowth',
  'politicalCapital',
];

/** A compact snapshot for the history record and charts. */
export function snapshotMetrics(state) {
  const snap = { turn: state.meta.turn };
  for (const metric of METRICS) {
    const value = metric.get(state);
    snap[metric.id] = Number.isFinite(value) ? Number(value.toFixed(4)) : 0;
  }
  for (const type of CRIME_TYPES) {
    snap[`crime_${type.id}`] = Number((state.crime[type.id]?.rate ?? 0).toFixed(3));
  }
  return snap;
}

/** Direction of a change, accounting for whether lower is better. */
export function judgeChange(metric, delta) {
  if (!delta || Math.abs(delta) < 1e-9) return 'flat';
  if (metric.better === 'neutral') return 'flat';
  const good = metric.better === 'lower' ? delta < 0 : delta > 0;
  return good ? 'good' : 'bad';
}
