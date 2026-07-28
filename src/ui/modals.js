/**
 * The modal flows: the new-campaign screen, the situation-on-your-desk event,
 * the end-of-quarter briefing, the tutorial, and the final report.
 */

import { h, modal, pill, info } from './dom.js';
import { noteList, callout } from './shared.js';
import { METRIC_BY_ID, judgeChange } from '../core/metrics.js';
import { SCENARIOS } from '../data/scenarios.js';
import { DIFFICULTIES } from '../core/state.js';
import { pendingEventDefinition, resolveEvent } from '../engine/events.js';
import { buildFinalReport } from './views/history.js';
import { turnLabel, round } from '../util/num.js';

/** New campaign: pick a scenario and a difficulty. */
export function openNewGame(ctx, { dismissable = true } = {}) {
  let scenarioId = 'crimeWave';
  let difficulty = 'normal';

  modal(
    (close) => {
      const scenarioList = h('div');
      const difficultyList = h('div.filters');

      const renderScenarios = () => {
        scenarioList.replaceChildren(
          ...SCENARIOS.map((scenario) =>
            h(
              'button.choice',
              {
                style: scenarioId === scenario.id ? { borderColor: 'var(--accent)' } : {},
                onclick: () => {
                  scenarioId = scenario.id;
                  difficulty = scenario.difficulty ?? 'normal';
                  renderScenarios();
                  renderDifficulty();
                },
              },
              h('div.choice-label', scenario.name, ' ', scenarioId === scenario.id ? pill('selected', 'info') : null),
              h('div.choice-detail', h('strong', scenario.tagline), h('br'), scenario.about)
            )
          )
        );
      };

      const renderDifficulty = () => {
        difficultyList.replaceChildren(
          ...Object.values(DIFFICULTIES).map((diff) =>
            h(
              'button.chip',
              {
                class: difficulty === diff.id ? 'active' : '',
                title: diff.about,
                onclick: () => {
                  difficulty = diff.id;
                  renderDifficulty();
                },
              },
              diff.name
            )
          )
        );
      };

      renderScenarios();
      renderDifficulty();

      return h(
        'div',
        h(
          'div.modal-head',
          h('div', h('h2', 'Form a government'), h('p.muted.small', 'Republic of Astoria — population 42 million')),
          dismissable ? h('button.modal-close', { onclick: close, 'aria-label': 'Close' }, '×') : null
        ),
        h(
          'p.card-note',
          'You have four years before the electorate decides whether you get another four. Most of the things worth doing will not pay off inside that window. That is the game, and it is also the job.'
        ),
        h('div.card-title', { style: { marginTop: '14px' } }, 'Scenario'),
        scenarioList,
        h('div.card-title', { style: { marginTop: '10px' } }, 'Difficulty'),
        difficultyList,
        h(
          'div.modal-actions',
          h('label.small.muted', { style: { marginRight: 'auto', display: 'flex', alignItems: 'center', gap: '6px' } },
            h('input', { type: 'checkbox', id: 'study-mode' }),
            'Study mode — no random events',
            info('With events switched off, the only thing that changes between quarters is the consequence of your own decisions. Much easier to learn from; a dishonest model of governing.')
          ),
          h(
            'button.btn.btn-primary',
            {
              onclick: () => {
                const studyMode = document.getElementById('study-mode')?.checked ?? false;
                close();
                ctx.startNewGame({ scenarioId, difficulty, studyMode });
              },
            },
            'Take office'
          )
        )
      );
    },
    { wide: true, dismissable }
  );
}

/** The situation on your desk. Must be resolved before the quarter can end. */
export function openEvent(ctx) {
  const event = pendingEventDefinition(ctx.state);
  if (!event) return;

  modal(
    (close) =>
      h(
        'div',
        h('div.modal-head', h('div', h('span.small.faint', turnLabel(ctx.state.meta.turn, ctx.state.meta.startYear)), h('h2', event.title), h('p.muted.small', event.category))),
        h('p', event.text),
        h('div.card-title', { style: { marginTop: '14px' } }, 'Your options'),
        event.choices.map((choice, index) =>
          h(
            'button.choice',
            {
              onclick: () => {
                resolveEvent(ctx.state, event.id, index);
                close();
                showEventOutcome(ctx, event, choice);
              },
            },
            h('div.choice-label', choice.label),
            h('div.choice-detail', choice.detail)
          )
        )
      ),
    { dismissable: false }
  );
}

function showEventOutcome(ctx, event, choice) {
  modal(
    (close) =>
      h(
        'div',
        h('div.modal-head', h('div', h('h2', 'Decision taken'), h('p.muted.small', `${event.title} — ${choice.label}`))),
        h('p.card-note', choice.detail),
        callout('lesson', 'What this teaches', event.lesson),
        h(
          'div.modal-actions',
          h(
            'button.btn.btn-primary',
            {
              onclick: () => {
                close();
                ctx.refresh();
              },
            },
            'Continue'
          )
        )
      ),
    { dismissable: false }
  );
}

/** End-of-quarter briefing. */
export function openBriefing(ctx, report) {
  const state = ctx.state;
  const changes = (report.changes ?? []).filter((c) => METRIC_BY_ID[c.id]).slice(0, 12);

  modal(
    (close) =>
      h(
        'div',
        h(
          'div.modal-head',
          h('div', h('h2', `Quarterly briefing — ${turnLabel(state.meta.turn - 1, state.meta.startYear)}`), h('p.muted.small', 'What changed, and why.')),
          h('button.modal-close', { onclick: close, 'aria-label': 'Close' }, '×')
        ),

        report.election
          ? h(
              'div.card',
              h('div.card-title', report.election.won ? 'You were re-elected' : 'You lost the election'),
              h('p.card-note', `${round(report.election.share, 1)}% of the weighted vote.`)
            )
          : null,

        h('div.card', h('div.card-title', 'Notes'), noteList(report.notes)),

        changes.length
          ? h(
              'div.card',
              h('div.card-title', 'Movements'),
              h(
                'div.table-wrap',
                h(
                  'table',
                  h('thead', h('tr', h('th', 'Metric'), h('th.align-right', 'Was'), h('th.align-right', 'Now'), h('th.align-right', 'Change'))),
                  h(
                    'tbody',
                    changes.map((change) => {
                      const metric = METRIC_BY_ID[change.id];
                      const tone = judgeChange(metric, change.delta);
                      return h(
                        'tr',
                        h('td', metric.label),
                        h('td.num.faint', metric.format(change.from)),
                        h('td.num', metric.format(change.to)),
                        h(
                          'td.num',
                          { style: { color: tone === 'good' ? 'var(--good)' : tone === 'bad' ? 'var(--bad)' : 'var(--text-faint)' } },
                          `${change.delta > 0 ? '+' : ''}${metric.format(change.delta)}`
                        )
                      );
                    })
                  )
                )
              ),
              h('p.faint.small', { style: { marginTop: '8px' } }, 'Click any metric on the dashboard to see exactly what drove it.')
            )
          : null,

        h('div.modal-actions', h('button.btn.btn-primary', { onclick: close }, 'Back to work'))
      ),
    { wide: true }
  );
}

/** End of campaign. */
export function openFinalReport(ctx) {
  const state = ctx.state;
  const over = state.meta.gameOver;
  const report = buildFinalReport(state);

  modal(
    (close) =>
      h(
        'div',
        h('div.modal-head', h('div', h('h2', over?.title ?? 'The campaign has ended'), h('p.muted.small', `${report.termsServed} term${report.termsServed === 1 ? '' : 's'} served`))),
        h('p', over?.detail ?? ''),

        h('div.card', h('div.card-title', 'Verdict'), h('p', { style: { fontSize: '15px', fontWeight: 600 } }, report.headline), h('ul', report.verdicts.map((v) => h('li', { style: { color: v.tone === 'good' ? 'var(--good)' : v.tone === 'bad' ? 'var(--bad)' : 'inherit', marginBottom: '4px' } }, v.text)))),

        state.objectives?.length
          ? h(
              'div.card',
              h('div.card-title', 'Objectives'),
              state.objectives.map((obj) =>
                h('div.objective', h(`span.objective-mark.${obj.met ? 'objective-met' : 'objective-unmet'}`, obj.met ? '●' : '○'), h('div', h('div', obj.label), h('div.small.muted', `${obj.format}`)))
              )
            )
          : null,

        callout(
          'lesson',
          'Worth remembering',
          'The point of this simulation is not that there is an optimal policy set. It is that every option costs something, the costs and benefits arrive on different timetables, and the measurement you are judged on is not the same as the outcome you are responsible for.'
        ),

        h(
          'div.modal-actions',
          h('button.btn', { onclick: () => { close(); ctx.setView('history'); } }, 'Review the record'),
          h('button.btn.btn-primary', { onclick: () => { close(); openNewGame(ctx); } }, 'Form a new government')
        )
      ),
    { wide: true }
  );
}

/** First-run guidance. */
export function openTutorial(ctx) {
  const steps = [
    {
      title: 'You are running a country',
      text:
        'Astoria has 42 million people, a modest deficit, an overcrowded prison system, an asylum backlog and rising cybercrime. None of that is your fault and all of it is now your problem.',
    },
    {
      title: 'A turn is three months',
      text:
        'Make decisions, then end the quarter. Sixteen quarters is one term, after which the electorate decides whether you continue. Three terms is the constitutional limit.',
    },
    {
      title: 'Everything is clickable',
      text:
        'Every number on the dashboard opens a panel showing what pushed it and by how much. This is the most useful thing in the game — if a figure surprises you, click it rather than guessing.',
    },
    {
      title: 'Three currencies, not one',
      text:
        'Money buys programmes. Political capital buys the ability to enact them. Time is what everything actually costs: policies take quarters to bite, staff take quarters to train, and the largest effects arrive after the next election.',
    },
    {
      title: 'Staff are capacity',
      text:
        'A policy without the people to deliver it does nothing. Raising the immigration quota with no visa officers changes nothing. Raising clearance rates with no court capacity builds a backlog. Look for the constraint.',
    },
    {
      title: 'Watch what the numbers actually measure',
      text:
        'Recorded crime counts offences that were reported. Build trust and reporting rises, so recorded crime can go up while people are genuinely safer. Read both figures on the Crime screen before drawing a conclusion.',
    },
  ];

  let index = 0;
  modal(
    (close) => {
      const body = h('div');
      const render = () => {
        const step = steps[index];
        body.replaceChildren(
          h('div.modal-head', h('div', h('p.small.faint', `${index + 1} of ${steps.length}`), h('h2', step.title)), h('button.modal-close', { onclick: close, 'aria-label': 'Close' }, '×')),
          h('p', step.text),
          h(
            'div.modal-actions',
            index > 0 ? h('button.btn', { onclick: () => { index--; render(); } }, 'Back') : null,
            index < steps.length - 1
              ? h('button.btn.btn-primary', { onclick: () => { index++; render(); } }, 'Next')
              : h('button.btn.btn-primary', { onclick: close }, 'Begin')
          )
        );
      };
      render();
      return body;
    },
    { onClose: () => { ctx.state.meta.tutorialSeen = true; ctx.refresh(); } }
  );
}
