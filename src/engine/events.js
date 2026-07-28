/**
 * Event selection and resolution.
 *
 * Events fire between turns and must be resolved before the next one can be
 * simulated — you do not get to defer a crisis. Their likelihood is
 * state-dependent, so a country with overcrowded prisons gets prison riots and
 * a country with a housing shortage gets a housing crisis. Nothing is purely
 * random; the dice are loaded by your own record.
 */

import { EVENTS, EVENT_BY_ID } from '../data/events.js';
import { DIFFICULTIES } from '../core/state.js';

/** Base probability that any event fires in a given quarter. */
const BASE_EVENT_CHANCE = 0.46;

export function maybeEvent(state, rng) {
  if (state.meta.gameOver) return null;
  if (state.meta.eventsEnabled === false) return null;
  state.eventHistory ||= {};

  const difficulty = DIFFICULTIES[state.meta.difficulty] ?? DIFFICULTIES.normal;
  const chance = BASE_EVENT_CHANCE * (0.75 + 0.35 * difficulty.eventSeverity);
  if (!rng.chance(chance)) return null;

  const candidates = EVENTS.filter((e) => {
    const last = state.eventHistory[e.id];
    if (last != null && state.meta.turn - last < (e.cooldown ?? 8)) return false;
    return (e.weight?.(state) ?? 0) > 0;
  });
  if (!candidates.length) return null;

  const chosen = rng.pickWeighted(candidates, (e) => e.weight(state));
  if (!chosen) return null;

  state.eventHistory[chosen.id] = state.meta.turn;
  state.meta.pendingEvent = {
    id: chosen.id,
    turn: state.meta.turn,
  };
  return chosen;
}

/**
 * Apply the player's choice. Returns a summary for the UI.
 */
export function resolveEvent(state, eventId, choiceIndex) {
  const event = EVENT_BY_ID[eventId];
  if (!event) return { ok: false, reason: 'Unknown event' };
  const choice = event.choices[choiceIndex];
  if (!choice) return { ok: false, reason: 'Unknown choice' };

  choice.apply?.(state);

  if (choice.effects) {
    state.activeEffects ||= [];
    state.activeEffects.push({
      source: `${event.title} — ${choice.label}`,
      effects: choice.effects,
      modifies: choice.modifies,
      untilTurn: state.meta.turn + (choice.duration ?? 8),
    });
  }

  state.meta.pendingEvent = null;
  state.log.push({
    turn: state.meta.turn,
    kind: 'event',
    title: event.title,
    text: `You chose: ${choice.label}. ${choice.detail}`,
    lesson: event.lesson,
  });

  return { ok: true, event, choice };
}

export function pendingEventDefinition(state) {
  const pending = state.meta.pendingEvent;
  return pending ? EVENT_BY_ID[pending.id] : null;
}
