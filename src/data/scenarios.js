/**
 * Scenarios.
 *
 * Each one starts you in a different hole. The objectives are deliberately
 * chosen so that the obvious response fails: you cannot arrest your way out of
 * the crime wave inside the budget, and you cannot cut your way out of the debt
 * crisis without the growth and unrest consequences arriving before the
 * election does.
 */

import { pct, count, money, round } from '../util/num.js';
import { captureInherited } from '../core/state.js';

const O = (o) => ({ format: (v) => round(v, 1).toString(), ...o });

export const SCENARIOS = [
  {
    id: 'sandbox',
    name: 'Open government',
    tagline: 'No objectives. Govern as you see fit.',
    difficulty: 'normal',
    about:
      'The full country with no imposed goals. Best for learning the systems: change one thing, end a few turns, and read the causal panel to see what it touched. Everything is unlocked.',
    setup: () => {},
    objectives: [],
  },
  {
    id: 'crimeWave',
    name: 'The crime wave',
    tagline: 'Violence is up 40%. The public wants action this quarter.',
    difficulty: 'normal',
    about:
      'You have inherited a genuine surge in violence, an underfunded court system and a police force with poor community relations. The politically obvious response — mass enforcement and longer sentences — will move the numbers slightly, cost enormously, and fill prisons you cannot staff. There is a better route. It is slower and it will make you unpopular for about two years.',
    setup: (state) => {
      // The visible symptom.
      state.crime.homicide.rate *= 1.42;
      state.crime.aggravatedAssault.rate *= 1.33;
      state.crime.robbery.rate *= 1.48;
      state.crime.gangViolence.rate *= 1.6;

      // The causes, set as *structural* bias so they persist. Left alone, these
      // hold the elevated rates in place and push them higher; they only move
      // if the player acts on them.
      state.pressureBias.gangPresence = 0.34;
      state.pressureBias.gunPrevalence = 0.24;
      state.pressureBias.illicitMarket = 0.18;
      state.pressures.gangPresence = 134;
      state.pressures.gunPrevalence = 124;
      state.pressures.illicitMarket = 118;
      state.economy.structuralUnemployment = 1.8;
      state.economy.unemployment = 7.4;
      state.economy.youthUnemployment = 17.2;

      // Understaffing that has to be fixed by hiring, not by waiting.
      state.workforce.detective.active = 11_500;
      state.workforce.forensicTechnician.active = 2_900;
      state.workforce.communityLiaison.active = 1_700;
      state.workforce.addictionCounselor.active = 3_900;

      state.justice.caseBacklog = 512_000;
      state.justice.prisonPopulation = 246_000; // 124% of usable capacity
      state.society.socialCohesion = 48;
      state.politics.factions.lawEnforcement = 44;
      state.politics.approval = 46;
    },
    objectives: [
      O({
        id: 'homicideDown',
        label: 'Cut homicide by 25%',
        detail: 'Against the rate you inherited. Focused deterrence, violence interruption and clearance rates move this; sentence length barely does.',
        measure: (s) => (1 - s.crime.homicide.rate / s.inherited.crime.homicide.rate) * 100,
        test: (v) => v >= 25,
        format: (v) => `${round(v, 1)}% reduction`,
      }),
      O({
        id: 'clearanceUp',
        label: 'Raise clearance above 40%',
        detail: 'Certainty of being caught. Needs detectives, forensics and community cooperation together.',
        measure: (s) => (s.crimeStats?.avgClearance ?? 0) * 100,
        test: (v) => v >= 40,
        format: (v) => pct(v),
      }),
      O({
        id: 'noOvercrowd',
        label: 'Bring prison occupancy under 100%',
        detail: 'You inherited prisons at 124% of usable capacity. You may not simply incarcerate your way out of this — and note that usable capacity is limited by corrections officers, not only by beds.',
        measure: (s) => (s.justice.overcrowding ?? 1) * 100,
        test: (v) => v <= 100,
        format: (v) => pct(v, 0),
      }),
      O({
        id: 'stayInOffice',
        label: 'Hold approval above 40%',
        detail: 'A strategy that loses the election is not a strategy.',
        measure: (s) => s.politics.approval,
        test: (v) => v >= 40,
        format: (v) => pct(v, 0),
      }),
    ],
  },
  {
    id: 'fiscalCrisis',
    name: 'The inheritance',
    tagline: 'Debt at 118% of GDP and a structural deficit.',
    difficulty: 'hard',
    about:
      'Your predecessor cut taxes and raised spending simultaneously. Interest costs are crowding out everything else and the rating agencies are watching. Cutting hard works fiscally and will cost you unrest, services and probably the election. Growing out of it is possible but slow.',
    setup: (state) => {
      state.fiscal.debt = 2480;
      state.fiscal.interestRate = 4.9;
      state.fiscal.taxRates.personalIncome = 18.5;
      state.fiscal.taxRates.corporate = 17.0;
      state.fiscal.creditRating = 'BBB';
      state.economy.businessConfidence = 46;
      state.politics.approval = 47;
    },
    objectives: [
      O({
        id: 'debtDown',
        label: 'Bring debt below 95% of GDP',
        detail: 'The ratio, not the raw number. Growth counts as much as cuts.',
        measure: (s) => (s.fiscal.debt / s.economy.gdp) * 100,
        test: (v) => v <= 95,
        format: (v) => pct(v, 0),
      }),
      O({
        id: 'noServiceCollapse',
        label: 'Keep unrest below 35',
        detail: 'Consolidation that triggers disorder tends to cost more than it saves.',
        measure: (s) => s.society.unrest,
        test: (v) => v <= 35,
        format: (v) => `${round(v, 0)}/100`,
      }),
      O({
        id: 'growthPositive',
        label: 'Positive growth in the final quarter',
        detail: 'Consolidating into a contraction usually raises the ratio you were trying to lower.',
        measure: (s) => s.economy.gdpGrowth,
        test: (v) => v > 0,
        format: (v) => pct(v),
      }),
    ],
  },
  {
    id: 'borderPressure',
    name: 'Arrivals',
    tagline: 'A regional crisis, a 690,000-case backlog, and an angry electorate.',
    difficulty: 'normal',
    about:
      'Arrivals have doubled and the asylum system had already stopped functioning. Public support for immigration is falling fast and the opposition has found its issue. The genuinely effective moves here — processing capacity, work authorisation, integration — are cheap and unglamorous. The satisfying moves are expensive and make several problems worse.',
    setup: (state) => {
      state.immigration.irregularArrivals = 340_000;
      state.immigration.asylumBacklog = 1_040_000;
      state.immigration.globalPushFactor = 1.35;
      state.immigration.publicSupport = 34;
      state.immigration.perceivedCrimeLink = 58;
      state.demographics.undocumented = 1_820_000;
      // Processing capacity is the actual constraint, so it must be understaffed.
      state.workforce.asylumOfficer.active = 620;
      state.workforce.immigrationJudge.active = 240;
      state.workforce.visaProcessor.active = 3_200;
      state.workforce.integrationCaseworker.active = 1_300;
      state.politics.factions.conservative = 38;
      state.politics.factions.rural = 37;
    },
    objectives: [
      O({
        id: 'backlogDown',
        label: 'Cut the asylum backlog below 300,000',
        detail: 'Decisions per year, not announcements. Asylum officers and immigration judges.',
        measure: (s) => s.immigration.asylumBacklog,
        test: (v) => v <= 300_000,
        format: (v) => count(v),
      }),
      O({
        id: 'integrationUp',
        label: 'Raise the integration index above 65',
        detail: 'Language, work authorisation and credential recognition.',
        measure: (s) => s.immigration.integrationIndex,
        test: (v) => v >= 65,
        format: (v) => `${round(v, 0)}/100`,
      }),
      O({
        id: 'chillDown',
        label: 'Keep enforcement chill below 35',
        detail: 'Victims and witnesses must still be willing to talk to police.',
        measure: (s) => s.pressures.enforcementChill,
        test: (v) => v <= 35,
        format: (v) => `${round(v, 0)}/100`,
      }),
      O({
        id: 'supportUp',
        label: 'Get public support for immigration above 45%',
        detail: 'Orderly, visible competence moves this. So does rhetoric — at a cost recorded elsewhere.',
        measure: (s) => s.immigration.publicSupport,
        test: (v) => v >= 45,
        format: (v) => pct(v, 0),
      }),
    ],
  },
  {
    id: 'opioidEmergency',
    name: 'The overdose emergency',
    tagline: 'Deaths have tripled. Treatment capacity is at 18%.',
    difficulty: 'normal',
    about:
      'A potent synthetic has saturated the illicit supply. Enforcement has been tried extensively and the deaths kept rising. The interventions with the best evidence are the ones your electorate most dislikes, which is the entire problem in miniature.',
    setup: (state) => {
      state.society.overdoseDeaths = 61.2;
      // Treatment capacity is a function of counsellors, so the shortage has to
      // be a staffing shortage — otherwise it would quietly repair itself.
      state.workforce.addictionCounselor.active = 2_600;
      state.workforce.mentalHealthClinician.active = 5_200;
      state.society.treatmentCapacity = 0.18;
      state.crime.drugPossession.rate *= 1.35;
      state.crime.burglary.rate *= 1.28;
      state.crime.larceny.rate *= 1.22;
      state.pressureBias.illicitMarket = 0.3;
      state.pressures.illicitMarket = 130;
      state.politics.factions.conservative = 46;
    },
    objectives: [
      O({
        id: 'overdoseDown',
        label: 'Halve overdose deaths',
        detail: 'Harm reduction moves this fastest; treatment capacity holds it down.',
        measure: (s) => (1 - s.society.overdoseDeaths / 61.2) * 100,
        test: (v) => v >= 50,
        format: (v) => `${round(v, 1)}% reduction`,
      }),
      O({
        id: 'treatmentUp',
        label: 'Treatment capacity above 55%',
        detail: 'Requires addiction counsellors, who take three quarters to train.',
        measure: (s) => s.society.treatmentCapacity * 100,
        test: (v) => v >= 55,
        format: (v) => pct(v, 0),
      }),
      O({
        id: 'acquisitiveDown',
        label: 'Cut burglary by 20%',
        detail: 'A large share of acquisitive crime is funding dependence. Treat the dependence.',
        measure: (s) => (1 - s.crime.burglary.rate / s.inherited.crime.burglary.rate) * 100,
        test: (v) => v >= 20,
        format: (v) => `${round(v, 1)}% reduction`,
      }),
    ],
  },
];

export const SCENARIO_BY_ID = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));

/** Apply a scenario's starting conditions to a fresh state. */
export function applyScenario(state, scenarioId) {
  const scenario = SCENARIO_BY_ID[scenarioId];
  if (!scenario) return state;
  state.meta.scenarioId = scenario.id;
  scenario.setup(state);
  // Whatever the scenario just did to the country is now the position you
  // inherited, and the position you will be judged against.
  captureInherited(state);
  state.objectives = scenario.objectives.map((o) => ({ id: o.id, label: o.label, detail: o.detail, value: 0, met: false, format: '—' }));
  return state;
}
