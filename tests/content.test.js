/**
 * Content integrity.
 *
 * These catch the failure mode that would otherwise be invisible: a policy that
 * references a lever nobody reads, or a crime type weighted on a driver that is
 * never computed. Both would silently do nothing.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { LEVERS, isKnownLever } from '../src/core/levers.js';
import { POLICIES, FACTION_BY_ID, FACTION_WEIGHT, FACTIONS } from '../src/data/policies.js';
import { CRIME_TYPES, CRIME_DRIVERS } from '../src/data/crimeTypes.js';
import { PERSONNEL_ROLES } from '../src/data/personnel.js';
import { EVENTS } from '../src/data/events.js';
import { SCENARIOS } from '../src/data/scenarios.js';
import { METRICS } from '../src/core/metrics.js';
import { FACTION_PRIORITIES } from '../src/engine/politics.js';
import { createInitialState } from '../src/core/state.js';
import { computeDrivers } from '../src/engine/crime.js';
import { collectLevers } from '../src/engine/collect.js';

test('every policy effect targets a lever that exists', () => {
  for (const policy of POLICIES) {
    for (const leverId of Object.keys(policy.effects ?? {})) {
      assert.ok(isKnownLever(leverId), `Policy "${policy.id}" references unknown lever "${leverId}"`);
    }
  }
});

test('every policy is well formed', () => {
  const seen = new Set();
  for (const policy of POLICIES) {
    assert.ok(policy.id, 'policy missing id');
    assert.ok(!seen.has(policy.id), `duplicate policy id "${policy.id}"`);
    seen.add(policy.id);
    assert.ok(policy.name, `${policy.id} missing name`);
    assert.ok(policy.category, `${policy.id} missing category`);
    assert.ok(policy.cost && typeof policy.cost.annual === 'number', `${policy.id} missing cost.annual`);
    assert.ok(typeof policy.cost.setup === 'number', `${policy.id} missing cost.setup`);
    assert.ok(policy.evidence?.length > 40, `${policy.id} needs a substantive evidence note`);
    assert.ok(policy.tradeoff?.length > 20, `${policy.id} needs a tradeoff note`);
    assert.ok(Object.keys(policy.effects ?? {}).length > 0, `${policy.id} has no effects`);
  }
});

test('policy faction reactions reference real factions', () => {
  for (const policy of POLICIES) {
    for (const factionId of Object.keys(policy.factions ?? {})) {
      assert.ok(FACTION_BY_ID[factionId], `Policy "${policy.id}" references unknown faction "${factionId}"`);
    }
  }
});

test('policy prerequisites and conflicts reference real policies', () => {
  const ids = new Set(POLICIES.map((p) => p.id));
  for (const policy of POLICIES) {
    for (const id of policy.requiresPolicy ?? []) assert.ok(ids.has(id), `${policy.id} requires unknown policy ${id}`);
    for (const id of policy.conflicts ?? []) assert.ok(ids.has(id), `${policy.id} conflicts with unknown policy ${id}`);
  }
});

test('every crime driver weight references a computed driver', () => {
  const state = createInitialState({ seed: 'test' });
  const { levers } = collectLevers(state);
  const drivers = computeDrivers(state, levers);

  for (const type of CRIME_TYPES) {
    for (const driverId of Object.keys(type.drivers)) {
      // vehicleTheft carries a placeholder key at weight zero; ignore zero weights.
      if (type.drivers[driverId] === 0) continue;
      assert.ok(driverId in drivers, `Crime "${type.id}" weights unknown driver "${driverId}"`);
      assert.ok(CRIME_DRIVERS[driverId], `Driver "${driverId}" has no documentation entry`);
    }
  }
});

test('crime types are well formed', () => {
  const seen = new Set();
  for (const type of CRIME_TYPES) {
    assert.ok(!seen.has(type.id), `duplicate crime id ${type.id}`);
    seen.add(type.id);
    assert.ok(type.baseRate > 0, `${type.id} needs a positive base rate`);
    assert.ok(type.baseClearance > 0 && type.baseClearance <= 1, `${type.id} clearance out of range`);
    assert.ok(type.reporting > 0 && type.reporting <= 1, `${type.id} reporting out of range`);
    assert.ok(type.about?.length > 40, `${type.id} needs an explanatory note`);
    assert.ok(Object.keys(type.drivers).length >= 4, `${type.id} needs several drivers`);
  }
});

test('personnel roles are well formed and unique', () => {
  const seen = new Set();
  for (const role of PERSONNEL_ROLES) {
    assert.ok(!seen.has(role.id), `duplicate role ${role.id}`);
    seen.add(role.id);
    assert.ok(role.salary > 10_000, `${role.id} salary looks wrong`);
    assert.ok(role.baseline > 0, `${role.id} needs a baseline headcount`);
    assert.ok(role.trainingQuarters >= 1, `${role.id} needs a training lag`);
    assert.ok(role.about?.length > 30, `${role.id} needs an explanatory note`);
    assert.ok(Array.isArray(role.contributes) && role.contributes.length, `${role.id} should say what it feeds`);
  }
});

test('events are well formed and their choices apply cleanly', () => {
  const seen = new Set();
  for (const event of EVENTS) {
    assert.ok(!seen.has(event.id), `duplicate event ${event.id}`);
    seen.add(event.id);
    assert.ok(event.choices.length >= 2, `${event.id} needs at least two choices`);
    assert.ok(event.lesson?.length > 30, `${event.id} needs a lesson note`);
    for (const choice of event.choices) {
      assert.ok(choice.label && choice.detail, `${event.id} choice missing label or detail`);
      for (const leverId of Object.keys(choice.effects ?? {})) {
        assert.ok(isKnownLever(leverId), `Event "${event.id}" references unknown lever "${leverId}"`);
      }
      // Applying a choice must not throw on a clean state.
      const state = createInitialState({ seed: 'event-test' });
      state.crimeStats = { harmIndex: 100, avgClearance: 0.3, inputs: { trust: 0 } };
      assert.doesNotThrow(() => choice.apply?.(state), `${event.id} / ${choice.label} threw`);
    }
    // The weight function must tolerate a fresh state.
    const state = createInitialState({ seed: 'weight-test' });
    state.crimeStats = { harmIndex: 100, avgClearance: 0.3, inputs: { trust: 0 } };
    assert.doesNotThrow(() => event.weight(state), `${event.id} weight() threw`);
  }
});

test('every faction has priorities and an electoral weight', () => {
  for (const faction of FACTIONS) {
    assert.ok(FACTION_PRIORITIES[faction.id], `faction ${faction.id} has no priorities`);
    assert.ok(FACTION_WEIGHT[faction.id] > 0, `faction ${faction.id} has no electoral weight`);
  }
  const total = Object.values(FACTION_WEIGHT).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 1) < 0.02, `electoral weights should sum to about 1, got ${total.toFixed(3)}`);
});

test('metrics all read cleanly from a fresh state', () => {
  const state = createInitialState({ seed: 'metric-test' });
  for (const metric of METRICS) {
    const value = metric.get(state);
    assert.ok(Number.isFinite(value), `metric ${metric.id} returned ${value}`);
    assert.ok(typeof metric.format(value) === 'string', `metric ${metric.id} format failed`);
    assert.ok(metric.help?.length > 30, `metric ${metric.id} needs help text`);
  }
});

test('scenarios set up without error and their objectives measure cleanly', () => {
  for (const scenario of SCENARIOS) {
    const state = createInitialState({ seed: 'scenario-test' });
    state.crimeStats = { harmIndex: 100, avgClearance: 0.3, totalIncidents: 1e6, totalRecorded: 5e5, economicCost: 40 };
    assert.doesNotThrow(() => scenario.setup(state), `${scenario.id} setup threw`);
    for (const objective of scenario.objectives) {
      const value = objective.measure(state);
      assert.ok(Number.isFinite(value), `${scenario.id}/${objective.id} measured ${value}`);
      assert.equal(typeof objective.test(value, state), 'boolean');
    }
  }
});

test('every registered lever is actually read by the engine', async () => {
  // A lever that no engine module reads is a lever that silently does nothing,
  // which is the worst kind of content bug: everything looks like it worked.
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../src/engine/', import.meta.url);
  const source = readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(new URL(f, dir), 'utf8'))
    .join('\n');

  const read = new Set([...source.matchAll(/(?:lv|L\.get)\('([a-zA-Z.]+)'\)/g)].map((m) => m[1]));
  // Department budgets contribute to levers declaratively rather than by name.
  const viaDeptTable = new Set([...source.matchAll(/'([a-z]+\.[a-zA-Z]+)':\s*[\d.]+/g)].map((m) => m[1]));

  const unread = Object.keys(LEVERS).filter((id) => !read.has(id) && !viaDeptTable.has(id));
  assert.deepEqual(unread, [], `levers declared but never read by any engine module: ${unread.join(', ')}`);
});

test('lever registry entries are documented', () => {
  for (const [id, lever] of Object.entries(LEVERS)) {
    assert.equal(id, lever.id);
    assert.ok(lever.label, `${id} missing label`);
    assert.ok(lever.help?.length > 25, `${id} needs help text`);
    assert.ok(lever.group, `${id} missing group`);
  }
});
