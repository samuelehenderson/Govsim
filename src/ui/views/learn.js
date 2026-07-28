/**
 * The learning reference.
 *
 * This screen is not a manual for the interface — it is the reasoning behind
 * the model, written so that a player finishes a campaign understanding why
 * things behaved as they did. Everything here is generated from the same data
 * the simulation runs on, so it cannot drift out of sync with what the game
 * actually does.
 */

import { h, sectionTitle, info } from '../dom.js';
import { callout } from '../shared.js';
import { LEVERS, LEVER_GROUPS } from '../../core/levers.js';
import { CRIME_DRIVERS, CRIME_TYPES, CRIME_GROUPS } from '../../data/crimeTypes.js';
import { METRICS, METRIC_GROUPS } from '../../core/metrics.js';
import { PERSONNEL_ROLES } from '../../data/personnel.js';
import { POLICIES } from '../../data/policies.js';
import { FACTIONS, FACTION_WEIGHT } from '../../data/policies.js';
import { FACTION_PRIORITIES, INDICATOR_LABELS, INDICATOR_HELP } from '../../engine/politics.js';
import { round, pct } from '../../util/num.js';

const PRINCIPLES = [
  {
    title: 'Certainty beats severity',
    text:
      'The odds of being caught deter far more reliably than the length of the sentence. This is one of the most consistent findings in criminology and it is built into every offence type in the model: clearance rate carries a large negative weight, sentence length carries almost none. It is also why detectives, forensic technicians and community trust do more for crime than prison building does.',
  },
  {
    title: 'Recorded crime is not crime',
    text:
      'Police statistics count offences that were reported. Anything that changes willingness to report — trust, victim services, fear of immigration enforcement — moves the recorded figure without touching the underlying offence. Success at building trust looks like rising crime for two or three years. Understanding this is the difference between reading a briefing and being fooled by one.',
  },
  {
    title: 'Everything has a lag',
    text:
      'Policies take quarters to take effect and years to reach full strength. Staff take quarters to train. Education moves over a decade. Prison populations respond to sentencing changes years after the change. Almost every intervention with a large effect pays out after the next election, which is the central tension of the job and the reason short-termism is structural rather than a personal failing.',
  },
  {
    title: 'Capacity is a chain',
    text:
      'Arrests that are never charged deter nobody. Charges that take three years to resolve deter nobody. Prison beds you cannot staff are not beds. Raising clearance without raising court capacity produces a backlog rather than a deterrent. Look for the current constraint rather than funding whichever part of the chain is most politically visible.',
  },
  {
    title: 'Root causes are slow and cheap; enforcement is fast and expensive',
    text:
      'Treatment capacity, youth programmes, housing and education have large effects on crime that arrive slowly. Enforcement has smaller effects that arrive fast and cost more per unit of harm avoided. A serious strategy uses both, and the political system rewards only one of them.',
  },
  {
    title: 'The electorate is not one thing',
    text:
      'Thirteen groups each weigh a handful of indicators and ignore the rest. A genuinely good term can lose an election because the coalition that elected you cares about four numbers and you improved the other twenty. Older voters turn out more reliably than young ones, which changes which policies are electorally rational — that asymmetry is modelled deliberately.',
  },
  {
    title: 'Institutions degrade quietly',
    text:
      'Staff leave every quarter. Departments replace most of them automatically out of their programme budgets, so a department funded below its inherited level loses headcount year after year without anyone deciding to cut it. Corruption compounds in both directions. The state you inherit is not a fixed background — it is a thing being maintained or not maintained.',
  },
  {
    title: 'Some things are genuinely outside your control',
    text:
      'The business cycle, global displacement, and the growth of the online attack surface will move regardless of what you do. Policy is about the response, not about pretending to control the shock. A simulation that let you eliminate randomness would be teaching something false.',
  },
];

export function learnView(ctx) {
  const ui = (ctx.ui.learn ||= { tab: 'principles' });
  const tabs = [
    ['principles', 'How the model thinks'],
    ['drivers', 'Crime drivers'],
    ['offences', 'Offence reference'],
    ['levers', 'Every lever'],
    ['metrics', 'Glossary'],
    ['factions', 'The electorate'],
    ['evidence', 'Evidence index'],
  ];

  return h(
    'div',
    sectionTitle(
      'Understanding the model',
      'Everything on this screen is generated from the same data the simulation runs on, so it always describes what the game actually does rather than what the manual once said.'
    ),
    h(
      'div.card',
      h(
        'div.filters',
        tabs.map(([id, label]) =>
          h(
            'button.chip',
            {
              class: ui.tab === id ? 'active' : '',
              onclick: () => {
                ui.tab = id;
                ctx.refresh();
              },
            },
            label
          )
        )
      )
    ),
    { principles: principlesTab, drivers: driversTab, offences: offencesTab, levers: leversTab, metrics: metricsTab, factions: factionsTab, evidence: evidenceTab }[ui.tab](ctx)
  );
}

function principlesTab() {
  return h(
    'div',
    PRINCIPLES.map((principle) => h('div.card', h('div.card-title', principle.title), h('p.card-note', principle.text))),
    h(
      'div.card',
      h('div.card-title', 'How a quarter is simulated'),
      h(
        'ol.card-note',
        h('li', h('strong', 'Workforce'), ' — recruits finish training, staff leave, departments backfill what their budgets allow.'),
        h('li', h('strong', 'Levers'), ' — every enacted policy, departmental budget and ongoing event contributes to a set of named levers.'),
        h('li', h('strong', 'Pressures'), ' — slow background conditions drift toward the targets your policies imply.'),
        h('li', h('strong', 'Drivers'), ' — conditions are standardised into deviations from the country you inherited.'),
        h('li', h('strong', 'Crime'), ' — each offence type moves toward its own equilibrium from its own weighted drivers; clearance and reporting are recomputed.'),
        h('li', h('strong', 'Justice'), ' — police clearances flow into courts, courts into custody, custody into release and reoffending, which feeds back into crime.'),
        h('li', h('strong', 'Immigration'), ' — flows, backlogs, integration and opinion.'),
        h('li', h('strong', 'Economy'), ' — potential growth, the cycle, employment, prices and distribution.'),
        h('li', h('strong', 'Society'), ' — health, housing, education, cohesion, environment.'),
        h('li', h('strong', 'Budget'), ' — revenue, spending, deficit, debt and borrowing costs.'),
        h('li', h('strong', 'Politics'), ' — thirteen factions judge the results and your approval follows.')
      ),
      h(
        'p.card-note',
        'A few modules deliberately read the previous quarter\'s values — immigration reads labour shortage, crime reads clearance. Those one-quarter lags are realistic and they stop the model chasing its own tail within a single turn.'
      )
    )
  );
}

function driversTab(ctx) {
  const drivers = ctx.state.drivers ?? {};
  return h(
    'div.card',
    h('div.card-title', 'What the crime model responds to'),
    h(
      'p.card-note',
      'Each offence type weights these differently — that is what makes patrol officers work on robbery and do nothing for fraud. A value of 0 means "exactly as it was the day you took office". Positive means the condition has moved in the direction that generally increases offending; negative means it has improved.'
    ),
    h(
      'div.table-wrap',
      h(
        'table',
        h('thead', h('tr', h('th', 'Driver'), h('th.align-right', 'Current'), h('th', ''), h('th', 'What it is'))),
        h(
          'tbody',
          Object.entries(CRIME_DRIVERS).map(([id, driver]) => {
            const value = drivers[id];
            const known = Number.isFinite(value);
            const width = known ? Math.min(50, Math.abs(value) * 16) : 0;
            return h(
              'tr',
              h('td', driver.label),
              h('td.num', { style: { color: known && Math.abs(value) > 0.05 ? 'var(--text)' : 'var(--text-faint)' } }, known ? round(value, 2).toFixed(2) : '—'),
              h(
                'td',
                { style: { width: '110px' } },
                known
                  ? h(
                      'span.dbar',
                      { style: { display: 'block' } },
                      h('span.dbar-axis'),
                      h(`span.dbar-fill.${value >= 0 ? 'neg' : 'pos'}`, {
                        style: value >= 0 ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` },
                      })
                    )
                  : null
              ),
              h('td.small.muted', driver.help)
            );
          })
        )
      )
    ),
    h('p.faint.small', { style: { marginTop: '8px' } }, 'Bars are coloured by consequence rather than by sign: red means this driver is currently pushing crime up, green means it is pushing crime down.')
  );
}

function offencesTab(ctx) {
  return h(
    'div',
    CRIME_GROUPS.map((group) =>
      h(
        'div.card',
        h('div.card-title', group),
        CRIME_TYPES.filter((t) => t.group === group).map((type) =>
          h(
            'details',
            { style: { marginBottom: '8px' } },
            h('summary', h('strong', type.name), h('span.faint.small', ` — base rate ${type.baseRate}/100k, clearance ${Math.round(type.baseClearance * 100)}%, reported ${Math.round(type.reporting * 100)}%`)),
            h('p.card-note', { style: { marginTop: '6px' } }, type.about),
            type.note ? h('div.lesson', h('div.lesson-title', 'Modelling note'), h('div', type.note)) : null,
            h(
              'p.small.muted',
              h('strong', 'Responds most to: '),
              Object.entries(type.drivers)
                .filter(([, w]) => w !== 0)
                .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
                .slice(0, 5)
                .map(([id, w]) => `${CRIME_DRIVERS[id]?.label ?? id} (${w > 0 ? '+' : ''}${w.toFixed(2)})`)
                .join(', ')
            )
          )
        )
      )
    )
  );
}

function leversTab(ctx) {
  const snapshot = ctx.state.leverSnapshot ?? {};
  const sources = ctx.state.leverSources ?? {};
  return h(
    'div',
    h(
      'p.card-note',
      { style: { marginBottom: '12px' } },
      'Levers are the vocabulary policies speak in. Every enacted policy contributes to one or more; the engine reads the total. Values shown are current, with the sources that produced them.'
    ),
    LEVER_GROUPS.map((group) =>
      h(
        'div.card',
        h('div.card-title', group),
        h(
          'div.table-wrap',
          h(
            'table',
            h('thead', h('tr', h('th', 'Lever'), h('th.align-right', 'Now'), h('th', 'What it does'), h('th', 'From'))),
            h(
              'tbody',
              Object.values(LEVERS)
                .filter((lever) => lever.group === group)
                .map((lever) => {
                  const value = snapshot[lever.id] ?? 0;
                  const from = (sources[lever.id] ?? []).map((s) => s.source);
                  return h(
                    'tr',
                    h('td', lever.label),
                    h('td.num', { style: { color: value ? 'var(--text)' : 'var(--text-faint)' } }, value ? round(value, 2) : '—'),
                    h('td.small.muted', lever.help),
                    h('td.small.faint', from.length ? [...new Set(from)].join(', ') : '—')
                  );
                })
            )
          )
        )
      )
    )
  );
}

function metricsTab() {
  return h(
    'div',
    METRIC_GROUPS.map((group) =>
      h(
        'div.card',
        h('div.card-title', group),
        METRICS.filter((m) => m.group === group).map((metric) =>
          h('div', { style: { padding: '6px 0', borderBottom: '1px solid var(--line-soft)' } }, h('div', { style: { fontWeight: 600 } }, metric.label), h('div.small.muted', metric.help))
        )
      )
    )
  );
}

function factionsTab(ctx) {
  return h(
    'div',
    h(
      'div.card',
      h('div.card-title', 'Who decides whether you keep your job'),
      h(
        'p.card-note',
        'Approval is the turnout-weighted average of these groups. Vote share is the share of the electorate each group represents after adjusting for how reliably it turns out — which is why older voters carry more weight than their numbers alone would suggest.'
      ),
      h(
        'div.table-wrap',
        h(
          'table',
          h('thead', h('tr', h('th', 'Group'), h('th.align-right', 'Vote share'), h('th.align-right', 'Support now'), h('th', 'What they weigh'))),
          h(
            'tbody',
            [...FACTIONS]
              .sort((a, b) => (FACTION_WEIGHT[b.id] ?? 0) - (FACTION_WEIGHT[a.id] ?? 0))
              .map((faction) =>
                h(
                  'tr',
                  h('td', h('div', faction.name), h('div.small.faint', faction.about)),
                  h('td.num', pct((FACTION_WEIGHT[faction.id] ?? 0) * 100, 1)),
                  h('td.num', Math.round(ctx.state.politics.factions[faction.id] ?? 50)),
                  h(
                    'td.small.muted',
                    Object.entries(FACTION_PRIORITIES[faction.id] ?? {})
                      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
                      .map(([key, weight]) => `${weight < 0 ? '− ' : ''}${INDICATOR_LABELS[key] ?? key} (${Math.abs(weight).toFixed(2)})`)
                      .join(' · ')
                  )
                )
              )
          )
        )
      )
    ),
    h(
      'div.card',
      h('div.card-title', 'The indicators they judge you on'),
      Object.entries(INDICATOR_LABELS).map(([key, label]) =>
        h('div', { style: { padding: '5px 0', borderBottom: '1px solid var(--line-soft)' } }, h('div', { style: { fontWeight: 600 } }, label), h('div.small.muted', INDICATOR_HELP[key] ?? ''))
      )
    )
  );
}

function evidenceTab() {
  const byCategory = {};
  for (const policy of POLICIES) (byCategory[policy.category] ||= []).push(policy);

  return h(
    'div',
    h(
      'div.card',
      h('div.card-title', 'A note on the evidence'),
      h(
        'p.card-note',
        'The notes below summarise what research broadly supports, and say so plainly where a question is genuinely contested. They are compressed to a few sentences and no summary of that length can be complete. Treat them as a starting point for thinking, not as citations — and treat any simulation, including this one, as an argument about how the world works rather than a description of it.'
      )
    ),
    Object.entries(byCategory).map(([category, policies]) =>
      h(
        'div.card',
        h('div.card-title', category),
        policies.map((policy) =>
          h(
            'details',
            { style: { marginBottom: '8px' } },
            h('summary', h('strong', policy.name)),
            h('div', { style: { marginTop: '8px' } }, callout('evidence', 'Evidence', policy.evidence)),
            callout('tradeoff', 'Trade-off', policy.tradeoff),
            policy.note ? h('p.small.muted', policy.note) : null
          )
        )
      )
    )
  );
}
