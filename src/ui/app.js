/**
 * Application shell: navigation, the top status bar, the end-turn control, and
 * the wiring between the engine and the views.
 *
 * The state object is the single source of truth. Actions mutate it, `refresh()`
 * re-renders the active view. No virtual DOM, no observers — at this scale the
 * simplest thing that works is also the easiest to reason about.
 */

import { h, mount, clear, toast, pill, info, modal } from './dom.js';
import { createInitialState } from '../core/state.js';
import { applyScenario, SCENARIO_BY_ID } from '../data/scenarios.js';
import { advanceTurn } from '../engine/index.js';
import { METRIC_BY_ID } from '../core/metrics.js';
import { saveGame, loadGame, hasSave, autosave, loadAutosave, hasAutosave, downloadSave, readSaveFile, storageAvailable } from '../util/storage.js';

import { dashboardView } from './views/dashboard.js';
import { policiesView } from './views/policies.js';
import { budgetView } from './views/budget.js';
import { workforceView } from './views/workforce.js';
import { crimeView } from './views/crime.js';
import { justiceView } from './views/justice.js';
import { immigrationView } from './views/immigration.js';
import { economyView, societyView } from './views/society.js';
import { learnView } from './views/learn.js';
import { historyView } from './views/history.js';
import { openNewGame, openEvent, openBriefing, openFinalReport, openTutorial } from './modals.js';

import { money, pct, turnLabel, round } from '../util/num.js';

const VIEWS = {
  dashboard: { label: 'Dashboard', group: 'Overview', render: dashboardView },
  policies: { label: 'Policy', group: 'Decisions', render: policiesView },
  budget: { label: 'Budget & tax', group: 'Decisions', render: budgetView },
  workforce: { label: 'Workforce', group: 'Decisions', render: workforceView },
  crime: { label: 'Crime', group: 'Portfolios', render: crimeView },
  justice: { label: 'Courts & prisons', group: 'Portfolios', render: justiceView },
  immigration: { label: 'Immigration', group: 'Portfolios', render: immigrationView },
  economy: { label: 'Economy', group: 'Portfolios', render: economyView },
  society: { label: 'Society', group: 'Portfolios', render: societyView },
  history: { label: 'The record', group: 'Reference', render: historyView },
  learn: { label: 'Understanding the model', group: 'Reference', render: learnView },
};

const NAV_GROUPS = ['Overview', 'Decisions', 'Portfolios', 'Reference'];

export function startApp(root) {
  const ctx = {
    state: null,
    view: 'dashboard',
    ui: {},
    refresh,
    setView,
    startNewGame,
  };

  const shell = h('div#app');
  const topbar = h('header.topbar');
  const sidebar = h('nav.sidebar');
  const main = h('main.main');
  shell.append(topbar, h('div.layout', sidebar, main));
  mount(root, shell);

  function setView(view, opts = {}) {
    if (!VIEWS[view]) return;
    ctx.view = view;
    refresh(opts);
    if (!opts.preserveScroll) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  function refresh(opts = {}) {
    const scrollY = window.scrollY;
    renderTopbar();
    renderSidebar();
    renderMain();
    if (opts.preserveScroll) window.scrollTo({ top: scrollY });
  }

  // ---------------------------------------------------------------- topbar

  function renderTopbar() {
    const state = ctx.state;
    if (!state) return mount(topbar, h('div.brand', h('span.brand-title', 'Astoria')));

    const stat = (metricId) => {
      const metric = METRIC_BY_ID[metricId];
      const value = metric.get(state);
      const change = (state.explain?.changes ?? []).find((c) => c.id === metricId);
      const tone = change ? (metric.better === 'lower' ? (change.delta < 0 ? 'good' : 'bad') : change.delta > 0 ? 'good' : 'bad') : '';
      return h(
        'div.topstat',
        { title: metric.help },
        h('span.topstat-label', metric.label),
        h('span.topstat-value', { class: change && Math.abs(change.relative) > 0.004 ? tone : '' }, metric.format(value))
      );
    };

    mount(
      topbar,
      h(
        'div.brand',
        h('span.brand-title', state.meta.nation),
        h(
          'span.brand-sub',
          `${turnLabel(state.meta.turn, state.meta.startYear)} · term ${state.meta.termsServed + 1} · ` +
            `${Math.max(0, state.meta.nextElectionTurn - state.meta.turn)} quarters to the election`
        )
      ),
      h('div.topstats', ['approval', 'politicalCapital', 'balance', 'debtRatio', 'harmIndex', 'unemployment'].map(stat)),
      h(
        'div.topactions',
        state.meta.eventsEnabled === false ? pill('study mode', 'info') : null,
        h('button.btn.btn-sm', { onclick: () => openMenu() }, 'Menu')
      )
    );
  }

  // --------------------------------------------------------------- sidebar

  function renderSidebar() {
    if (!ctx.state) return clear(sidebar);
    const items = [];
    for (const group of NAV_GROUPS) {
      items.push(h('div.nav-group-title', group));
      for (const [id, view] of Object.entries(VIEWS)) {
        if (view.group !== group) continue;
        items.push(
          h(
            'button.nav-item',
            { class: ctx.view === id ? 'active' : '', onclick: () => setView(id) },
            h('span', view.label),
            badgeFor(id)
          )
        );
      }
    }
    mount(sidebar, ...items);
  }

  function badgeFor(viewId) {
    const state = ctx.state;
    if (viewId === 'justice' && state.justice?.caseInflow > state.justice?.courtCapacity) return h('span.nav-badge', '!');
    if (viewId === 'justice' && (state.justice?.overcrowding ?? 0) > 1.1) return h('span.nav-badge', '!');
    if (viewId === 'immigration' && (state.immigration?.asylumWaitYears ?? 0) > 2.5) return h('span.nav-badge', '!');
    if (viewId === 'budget' && (state.fiscal?.debtRatio ?? 0) > 1.05) return h('span.nav-badge', '!');
    return null;
  }

  // ------------------------------------------------------------------ main

  function renderMain() {
    if (!ctx.state) return mount(main, h('p.muted', 'Loading…'));
    const view = VIEWS[ctx.view] ?? VIEWS.dashboard;
    let body;
    try {
      body = view.render(ctx);
    } catch (error) {
      console.error(error);
      body = h(
        'div.card',
        h('div.card-title', 'This screen failed to render'),
        h('p.card-note', 'Your campaign is intact — the error is in the display code, not the simulation. The details are in the browser console.'),
        h('pre.small.faint', { style: { whiteSpace: 'pre-wrap' } }, String(error?.stack ?? error))
      );
    }
    mount(main, body, endTurnBar());
  }

  function endTurnBar() {
    const state = ctx.state;
    if (state.meta.gameOver) {
      return h(
        'div.endturn-bar',
        h('span.endturn-hint', h('strong', state.meta.gameOver.title), ' — ', state.meta.gameOver.detail),
        h('button.btn', { onclick: () => openFinalReport(ctx) }, 'Final report'),
        h('button.btn.btn-primary', { onclick: () => openNewGame(ctx) }, 'New campaign')
      );
    }

    const blocked = Boolean(state.meta.pendingEvent);
    return h(
      'div.endturn-bar',
      h(
        'span.endturn-hint',
        blocked
          ? 'There is a situation on your desk. You cannot end the quarter until you have decided.'
          : hintFor(state)
      ),
      blocked
        ? h('button.btn.btn-primary', { onclick: () => openEvent(ctx) }, 'Open the file')
        : h('button.btn.btn-primary', { onclick: endTurn }, `End ${turnLabel(state.meta.turn, state.meta.startYear)} →`)
    );
  }

  function hintFor(state) {
    if (state.meta.turn === 0) return 'Nothing has happened yet. Look around, take some decisions, then end the quarter.';
    if (state.justice?.caseInflow > state.justice?.courtCapacity) return 'Courts are running behind the caseload — backlog and time to trial are rising.';
    if ((state.justice?.overcrowding ?? 0) > 1.1) return 'Prisons are over usable capacity, which is suppressing programmes and raising reoffending.';
    if ((state.immigration?.asylumWaitYears ?? 0) > 2.5) return 'The asylum backlog is producing a large population who can neither work nor be removed.';
    if ((state.fiscal?.debtRatio ?? 0) > 1.05) return 'Debt interest is beginning to crowd out programme spending.';
    if (state.politics.approval < 35) return 'Your standing is weak. Below 22% for four consecutive quarters and your own party will remove you.';
    return 'Three months pass each time you end the quarter.';
  }

  function endTurn() {
    const report = advanceTurn(ctx.state);
    if (!report.ok) {
      toast(report.reason, 'warn');
      return;
    }
    autosave(ctx.state);
    refresh();

    if (ctx.state.meta.gameOver) {
      openFinalReport(ctx);
      return;
    }
    openBriefing(ctx, report);
    if (ctx.state.meta.pendingEvent) {
      // The briefing is dismissed first, then the situation lands. Queue it
      // behind the briefing rather than stacking two dialogs at once.
      const check = setInterval(() => {
        if (!document.querySelector('.overlay')) {
          clearInterval(check);
          openEvent(ctx);
        }
      }, 180);
    }
  }

  // ------------------------------------------------------------------ menu

  function openMenu() {
    modal(
      (close) =>
        h(
          'div',
          h('div.modal-head', h('h2', 'Campaign'), h('button.modal-close', { onclick: close, 'aria-label': 'Close' }, '×')),
          h(
            'div',
            { style: { display: 'grid', gap: '8px' } },
            h('button.btn.btn-block', { onclick: () => { close(); openTutorial(ctx); } }, 'How to play'),
            h(
              'button.btn.btn-block',
              {
                onclick: () => {
                  const result = saveGame(ctx.state);
                  toast(result.ok ? 'Campaign saved.' : result.reason, result.ok ? 'good' : 'bad');
                  close();
                },
              },
              'Save campaign'
            ),
            h(
              'button.btn.btn-block',
              {
                disabled: !hasSave(),
                onclick: () => {
                  const result = loadGame();
                  if (!result.ok) return toast(result.reason, 'bad');
                  ctx.state = result.state;
                  close();
                  setView('dashboard');
                  toast('Campaign loaded.', 'good');
                },
              },
              'Load saved campaign'
            ),
            h('button.btn.btn-block', { onclick: () => { downloadSave(ctx.state); close(); } }, 'Export to file'),
            h(
              'label.btn.btn-block',
              { style: { textAlign: 'center', cursor: 'pointer' } },
              'Import from file',
              h('input', {
                type: 'file',
                accept: 'application/json',
                style: { display: 'none' },
                onchange: async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const result = await readSaveFile(file);
                  if (!result.ok) return toast(result.reason, 'bad');
                  ctx.state = result.state;
                  close();
                  setView('dashboard');
                  toast('Campaign imported.', 'good');
                },
              })
            ),
            h(
              'button.btn.btn-block',
              {
                onclick: () => {
                  ctx.state.meta.eventsEnabled = ctx.state.meta.eventsEnabled === false;
                  toast(ctx.state.meta.eventsEnabled ? 'Random events on.' : 'Study mode: random events off.', 'good');
                  close();
                  refresh();
                },
              },
              ctx.state.meta.eventsEnabled === false ? 'Turn random events back on' : 'Study mode (no random events)'
            ),
            h('button.btn.btn-block.btn-danger', { onclick: () => { close(); openNewGame(ctx); } }, 'New campaign')
          ),
          !storageAvailable
            ? h('p.small', { style: { color: 'var(--warn)', marginTop: '10px' } }, 'Browser storage is unavailable here, so saving is disabled. Export to file still works.')
            : null,
          h(
            'p.faint.small',
            { style: { marginTop: '12px' } },
            'The campaign autosaves every time you end a quarter. Seed: ',
            h('span.mono', String(ctx.state.meta.seed))
          )
        )
    );
  }

  // ------------------------------------------------------------ lifecycle

  function startNewGame({ scenarioId, difficulty, studyMode }) {
    const seed = `${scenarioId}-${Date.now().toString(36)}`;
    const state = createInitialState({ seed, difficulty });
    applyScenario(state, scenarioId);
    if (studyMode) state.meta.eventsEnabled = false;
    ctx.state = state;
    ctx.ui = {};
    setView('dashboard');
    if (!state.meta.tutorialSeen) openTutorial(ctx);
  }

  // Resume the autosave if there is one; otherwise open the new-campaign screen.
  const resumed = hasAutosave() ? loadAutosave() : { ok: false };
  if (resumed.ok) {
    ctx.state = resumed.state;
    refresh();
    toast('Resumed your last campaign. Use the menu to start a new one.', 'neutral');
    if (ctx.state.meta.pendingEvent) openEvent(ctx);
  } else {
    ctx.state = createInitialState({ seed: 'preview' });
    refresh();
    openNewGame(ctx, { dismissable: false });
  }

  // Keyboard: E ends the quarter, digits jump between screens.
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (document.querySelector('.overlay')) return;
    if (e.key === 'e' || e.key === 'E') {
      if (!ctx.state?.meta.gameOver && !ctx.state?.meta.pendingEvent) endTurn();
    }
    const index = Number(e.key);
    if (Number.isInteger(index) && index >= 1 && index <= Object.keys(VIEWS).length) {
      setView(Object.keys(VIEWS)[index - 1]);
    }
  });

  return ctx;
}
