/**
 * The policy screen.
 *
 * Every card shows the full cost — money, political capital, time to take
 * effect — alongside what the evidence says and what the policy's advocates
 * tend to leave out. Blocked policies stay visible with their reasons, because
 * "you cannot do this yet, and here is why" is more instructive than hiding it.
 */

import { h, sectionTitle, pill, info, slider, toast } from '../dom.js';
import { callout } from '../shared.js';
import { POLICIES, POLICY_CATEGORIES, POLICY_BY_ID, FACTION_BY_ID } from '../../data/policies.js';
import { LEVERS } from '../../core/levers.js';
import { checkPolicy, enactPolicy, repealPolicy, isActive, setPolicyLevel } from '../../core/actions.js';
import { policyProgress } from '../../engine/collect.js';
import { money, round } from '../../util/num.js';

export function policiesView(ctx) {
  const state = ctx.state;
  const ui = (ctx.ui.policies ||= { category: 'All', search: '', show: 'all' });

  const filtered = POLICIES.filter((policy) => {
    if (ui.category !== 'All' && policy.category !== ui.category) return false;
    if (ui.show === 'active' && !isActive(state, policy.id)) return false;
    if (ui.show === 'available' && (isActive(state, policy.id) || !checkPolicy(state, policy.id).ok)) return false;
    if (ui.search) {
      const needle = ui.search.toLowerCase();
      const haystack = `${policy.name} ${policy.category} ${policy.evidence} ${policy.tradeoff}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });

  return h(
    'div',
    sectionTitle(
      'Policy',
      'Enacting costs money and political capital, and nothing takes effect immediately. The evidence note on each card describes what the research broadly supports; the trade-off note describes the cost its advocates tend to omit.'
    ),

    h(
      'div.card',
      h(
        'div.filters',
        h('input', {
          type: 'search',
          placeholder: 'Search policies, evidence, trade-offs…',
          value: ui.search,
          oninput: (e) => {
            ui.search = e.target.value;
            ctx.refresh({ preserveScroll: true });
          },
        }),
        h(
          'select',
          {
            value: ui.show,
            onchange: (e) => {
              ui.show = e.target.value;
              ctx.refresh();
            },
          },
          h('option', { value: 'all' }, 'All policies'),
          h('option', { value: 'available' }, 'Available now'),
          h('option', { value: 'active' }, 'In force')
        )
      ),
      h(
        'div.filters',
        ['All', ...POLICY_CATEGORIES].map((category) =>
          h(
            'button.chip',
            {
              class: ui.category === category ? 'active' : '',
              onclick: () => {
                ui.category = category;
                ctx.refresh();
              },
            },
            category
          )
        )
      ),
      h(
        'p.faint.small',
        `${filtered.length} of ${POLICIES.length} shown · ${Math.round(state.politics.politicalCapital)} political capital available · ` +
          `${Math.round(state.politics.legislatureSupport)}% legislative support`
      )
    ),

    filtered.length ? filtered.map((policy) => policyCard(ctx, policy)) : h('p.muted', 'No policies match that filter.')
  );
}

function policyCard(ctx, policy) {
  const state = ctx.state;
  const active = isActive(state, policy.id);
  const entry = state.policies.active.find((e) => e.id === policy.id && e.repealedTurn == null);
  const check = active ? { ok: false, reasons: [] } : checkPolicy(state, policy.id, ctx.ui.policyLevels?.[policy.id] ?? 1);
  const level = ctx.ui.policyLevels?.[policy.id] ?? entry?.level ?? 1;

  const annual = (policy.cost.annual ?? 0) * (policy.scalable ? level : 1);
  const setup = (policy.cost.setup ?? 0) * (policy.scalable ? level : 1);

  return h(
    'div.policy',
    { class: [active ? 'active-policy' : '', !active && !check.ok ? 'blocked' : ''].filter(Boolean).join(' ') },

    h(
      'div.policy-head',
      h(
        'div',
        h('div.policy-name', policy.name),
        h(
          'div.policy-meta',
          h('span', policy.category),
          h('span', annual >= 0 ? `${money(annual)}/yr` : `raises ${money(-annual)}/yr`),
          setup ? h('span', `${money(setup)} setup`) : null,
          h('span', `${Math.round(policy.capital * (policy.scalable ? Math.sqrt(level) : 1))} capital`),
          h('span', `${policy.lagQuarters}q lag, ${policy.rampQuarters}q ramp`)
        )
      ),
      h(
        'div',
        { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
        active && entry ? statusPill(policy, entry, state.meta.turn) : null,
        active
          ? h(
              'button.btn.btn-sm.btn-danger',
              {
                onclick: () => {
                  const result = repealPolicy(state, policy.id);
                  toast(result.ok ? `Repealed ${policy.name}.` : result.reason, result.ok ? 'warn' : 'bad');
                  ctx.refresh();
                },
              },
              'Repeal'
            )
          : h(
              'button.btn.btn-sm.btn-primary',
              {
                disabled: !check.ok,
                onclick: () => {
                  const result = enactPolicy(state, policy.id, level);
                  toast(result.ok ? `Enacted ${policy.name}.` : result.reason, result.ok ? 'good' : 'bad');
                  ctx.refresh();
                },
              },
              'Enact'
            )
      )
    ),

    h('div.policy-body', callout('evidence', 'What the evidence says', policy.evidence)),
    h('div.policy-body', callout('tradeoff', 'The trade-off', policy.tradeoff)),

    policy.note ? h('p.small.muted', policy.note) : null,

    h(
      'details',
      h('summary.small.muted', 'What this changes in the model'),
      h(
        'ul.small.muted',
        { style: { marginTop: '6px' } },
        Object.entries(policy.effects).map(([leverId, amount]) => {
          const lever = LEVERS[leverId];
          return h(
            'li',
            h('strong', lever?.label ?? leverId),
            ` ${amount > 0 ? '+' : ''}${round(amount, 2)} — `,
            h('span.faint', lever?.help ?? '')
          );
        })
      )
    ),

    policy.scalable && !active
      ? slider({
          label: 'Programme scale',
          min: 0.5,
          max: 2,
          step: 0.25,
          value: level,
          format: (v) => `×${v} (${money((policy.cost.annual ?? 0) * v)}/yr)`,
          help: 'Bigger programmes cost proportionally more and deliver less per credit, because the easy gains come first.',
          onChange: (v) => {
            (ctx.ui.policyLevels ||= {})[policy.id] = v;
            ctx.refresh({ preserveScroll: true });
          },
        })
      : null,

    policy.scalable && active && entry
      ? slider({
          label: 'Programme scale',
          min: 0.5,
          max: 2,
          step: 0.25,
          value: entry.level,
          format: (v) => `×${v} (${money((policy.cost.annual ?? 0) * v)}/yr)`,
          onChange: (v) => {
            setPolicyLevel(state, policy.id, v);
            toast(`${policy.name} rescaled to ×${v}.`);
            ctx.refresh({ preserveScroll: true });
          },
        })
      : null,

    factionRow(policy),

    !active && !check.ok && check.reasons?.length
      ? h('ul.blocked-reasons', check.reasons.map((reason) => h('li', reason)))
      : null
  );
}

function statusPill(policy, entry, turn) {
  const progress = policyProgress(policy, entry, turn);
  if (progress <= 0) {
    const remaining = entry.enactedTurn + policy.lagQuarters - turn;
    return pill(`takes effect in ${Math.max(1, remaining)}q`, 'warn');
  }
  if (progress < 1) return pill(`${Math.round(progress * 100)}% ramped`, 'info');
  return pill('in force', 'good');
}

function factionRow(policy) {
  const entries = Object.entries(policy.factions ?? {}).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return null;
  return h(
    'div.factions-row',
    entries.map(([factionId, delta]) =>
      h(
        `span.faction-chip.${delta > 0 ? 'faction-up' : 'faction-down'}`,
        { title: FACTION_BY_ID[factionId]?.about ?? '' },
        `${FACTION_BY_ID[factionId]?.name ?? factionId} ${delta > 0 ? '+' : ''}${delta}`
      )
    )
  );
}
