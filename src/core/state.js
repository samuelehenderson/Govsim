/**
 * The nation at campaign start, and the shape of everything the simulation
 * tracks.
 *
 * The setting is the Republic of Astoria: a fictional middle-income democracy
 * of 42 million people. Its starting figures are plausible rather than copied
 * from any real country, which lets the model be honest about mechanisms
 * without pretending to forecast a specific place.
 *
 * Nothing here is a "correct" starting position. The country has a modest
 * deficit, an overcrowded prison system, an asylum backlog, a housing shortage
 * and rising cybercrime — a normal set of problems, none of them solvable all
 * at once.
 */

import { CRIME_TYPES } from '../data/crimeTypes.js';
import { PERSONNEL_ROLES } from '../data/personnel.js';
import { FACTIONS } from '../data/policies.js';
import { Rng } from '../util/rng.js';

export const DEPARTMENTS = [
  { id: 'publicSafety', name: 'Public Safety', baseProgram: 12.0, about: 'Police equipment, vehicles, overtime, forensic labs and emergency response.' },
  { id: 'justice', name: 'Justice & Corrections', baseProgram: 14.0, about: 'Court operations, prison facilities, legal aid and supervision services.' },
  { id: 'immigration', name: 'Immigration & Borders', baseProgram: 4.0, about: 'Border infrastructure, detention, processing systems and settlement grants.' },
  { id: 'health', name: 'Health', baseProgram: 205.0, about: 'Hospitals, clinics, pharmaceuticals and public health programmes.' },
  { id: 'education', name: 'Education', baseProgram: 48.0, about: 'Schools, materials, facilities and student support.' },
  { id: 'social', name: 'Social Security', baseProgram: 195.0, about: 'Pensions, unemployment benefit, disability and family support.' },
  { id: 'infrastructure', name: 'Infrastructure & Housing', baseProgram: 62.0, about: 'Transport, utilities, public housing and maintenance.' },
  { id: 'environment', name: 'Environment', baseProgram: 12.0, about: 'Conservation, pollution control, climate programmes and disaster response.' },
  { id: 'defense', name: 'Defence', baseProgram: 58.0, about: 'Armed forces and national security. Politically difficult to reduce.' },
  { id: 'revenue', name: 'Revenue & Regulation', baseProgram: 3.0, about: 'Tax administration, inspection and regulatory enforcement.' },
  { id: 'admin', name: 'Government Administration', baseProgram: 14.0, about: 'Central government operations, procurement and oversight.' },
];

export const DEPT_BY_ID = Object.fromEntries(DEPARTMENTS.map((d) => [d.id, d]));

export const DIFFICULTIES = {
  easy: { id: 'easy', name: 'Stable', debtMult: 0.8, eventSeverity: 0.7, patience: 1.3, about: 'A forgiving country. Lower debt, milder shocks, a more patient electorate.' },
  normal: { id: 'normal', name: 'Normal', debtMult: 1.0, eventSeverity: 1.0, patience: 1.0, about: 'The standard campaign.' },
  hard: { id: 'hard', name: 'Turbulent', debtMult: 1.25, eventSeverity: 1.35, patience: 0.78, about: 'High debt, frequent shocks, an electorate with no patience at all.' },
};

const TERM_LENGTH_TURNS = 16; // four years of quarterly turns

export function createInitialState({ seed = 'astoria', difficulty = 'normal', leaderName = 'Chancellor' } = {}) {
  const diff = DIFFICULTIES[difficulty] ?? DIFFICULTIES.normal;
  const rng = new Rng(seed);
  const population = 42_000_000;
  const gdp = 2100; // billions per year

  // --- workforce ---------------------------------------------------------
  const workforce = {};
  for (const role of PERSONNEL_ROLES) {
    workforce[role.id] = {
      active: role.baseline,
      /** Hires in training: [{ count, readyTurn }] */
      pipeline: [],
      /** Cumulative hired / lost, for the workforce report. */
      hired: 0,
      separated: 0,
    };
  }

  // --- crime -------------------------------------------------------------
  const crime = {};
  for (const type of CRIME_TYPES) {
    crime[type.id] = {
      rate: type.baseRate, // per 100k per year, true incidence
      recorded: type.baseRate * type.reporting, // what appears in the statistics
      clearance: type.baseClearance,
      reporting: type.reporting,
      lastPressure: 0,
    };
  }

  // --- departments -------------------------------------------------------
  const departments = {};
  for (const dept of DEPARTMENTS) {
    departments[dept.id] = {
      program: dept.baseProgram, // player-adjustable, billions per year
      baseProgram: dept.baseProgram,
    };
  }

  // --- factions ----------------------------------------------------------
  const factions = {};
  for (const f of FACTIONS) {
    factions[f.id] = 50; // 0..100 support
  }
  Object.assign(factions, {
    // A country that is not starting from neutral: the incoming administration
    // inherits a coalition and a set of people already unconvinced.
    progressive: 54,
    conservative: 44,
    moderate: 52,
    business: 48,
    labor: 53,
    lawEnforcement: 50,
    civilLiberties: 47,
    immigrantComm: 51,
    seniors: 49,
    youth: 45,
    rural: 43,
    urban: 55,
    religious: 47,
  });

  const state = {
    meta: {
      version: 1,
      turn: 0,
      startYear: 2027,
      seed,
      rngState: rng.serialize(),
      difficulty: diff.id,
      leaderName,
      nation: 'Republic of Astoria',
      termLength: TERM_LENGTH_TURNS,
      termsServed: 0,
      nextElectionTurn: TERM_LENGTH_TURNS,
      gameOver: null, // { reason, title, detail } once the campaign ends
      pendingEvent: null,
      tutorialSeen: false,
      /**
       * "Study mode". With events off, the only thing that changes between
       * turns is the consequence of your own decisions, which makes it possible
       * to isolate what a single policy actually does. Recommended for learning,
       * dishonest as a model of government.
       */
      eventsEnabled: true,
    },

    demographics: {
      population,
      workingAgeShare: 0.622,
      youthShare: 0.219, // under 18
      seniorShare: 0.159,
      birthRate: 10.8, // per 1000 per year
      deathRate: 8.4,
      foreignBornLegal: 5_400_000,
      undocumented: 1_350_000,
      naturalizationsPerYear: 148_000,
      medianAge: 39.2,
    },

    economy: {
      gdp, // billions per year
      gdpGrowth: 2.1, // annual %
      potentialGrowth: 2.0,
      unemployment: 5.6, // %
      youthUnemployment: 12.4,
      laborForceParticipation: 63.1,
      inflation: 2.4,
      medianIncome: 41_800, // per year
      gini: 0.381,
      povertyRate: 11.8, // %
      childPovertyRate: 14.9,
      businessConfidence: 54, // 0..100
      laborShortage: 0.18, // -1 slack .. +1 acute shortage
      structuralUnemployment: 0, // persistent scenario bias on the unemployment target
      productivityIndex: 100,
      cycle: 0.0, // business cycle position, -1 recession .. +1 boom
      cycleVelocity: 0.04,
    },

    fiscal: {
      taxRates: {
        personalIncome: 25.0, // effective average %, not top marginal
        corporate: 24.0,
        consumption: 16.0,
        payroll: 13.5,
        property: 1.35,
        capitalGains: 22.0,
        tariff: 2.5,
      },
      departments,
      debt: 1450 * diff.debtMult, // billions
      interestRate: 3.1, // % on public debt
      creditRating: 'AA',
      revenue: 0, // computed each turn
      spending: 0,
      balance: 0,
      taxCompliance: 0.86, // share of legally owed tax collected
      reserves: 68,
      cumulativeDeficit: 0,
    },

    crime,

    justice: {
      // Calibrated to the flow model's own equilibrium (admissions x average
      // sentence), so the inherited overcrowding is a standing condition rather
      // than something that quietly resolves itself over the first few years.
      prisonPopulation: 218_000,
      prisonCapacity: 198_000, // 110% occupancy on day one
      jailPretrial: 96_000,
      recidivism3yr: 0.421, // share reconvicted within three years
      rehabCoverage: 0.22, // share of prisoners in programmes
      caseBacklog: 350_000, // pending cases (about 11.4 months of court capacity)
      avgMonthsToTrial: 11.4,
      supervisionCaseload: 118, // people per probation officer
      convictionsPerYear: 0,
      admissionsPerYear: 0,
      releasesPerYear: 0,
      wrongfulConvictionIndex: 100,
      capacityUnderConstruction: [], // [{ beds, readyTurn }]
    },

    immigration: {
      legalQuota: 420_000, // annual admission ceiling
      legalAdmissions: 398_000, // actual, limited by processing
      irregularArrivals: 165_000, // per year
      deportations: 74_000,
      asylumBacklog: 690_000,
      asylumDecisionsPerYear: 210_000,
      asylumGrantRate: 0.38,
      visaBacklog: 240_000,
      integrationIndex: 52, // 0..100, how well arrivals are absorbed
      workPermitMonths: 8.4, // months from arrival to legal work authorisation
      publicSupport: 46, // 0..100 support for current immigration levels
      perceivedCrimeLink: 38, // 0..100 belief that migration drives crime
      detentionPopulation: 22_000,
      globalPushFactor: 1.0, // exogenous, moved by world events
    },

    society: {
      healthcareAccess: 0.82, // share with real access
      lifeExpectancy: 79.1,
      overdoseDeaths: 21.4, // per 100k per year
      mentalHealthAccess: 0.44,
      treatmentCapacity: 0.31, // share of addiction treatment need met
      graduationRate: 0.847,
      studentTeacherRatio: 17.6,
      educationIndex: 100,
      housingUnitsPerThousand: 421,
      housingStarts: 240_000, // per year
      homelessness: 174, // per 100k
      rentBurden: 0.312, // share of income for median renter
      socialCohesion: 56, // 0..100
      trustInGovernment: 41,
      civilLiberties: 71,
      discrimination: 34, // 0..100, higher is worse
      foodInsecurity: 0.094,
      childcareAccess: 0.38,
      unrest: 12, // 0..100
    },

    /**
     * Slow-moving background conditions that feed the crime model. These are
     * separated from `society` because they are not goals in themselves — no
     * player sets out to change "illicit market size" — but they mediate a
     * great deal of what policy actually does.
     */
    /**
     * Persistent structural bias on the pressure targets, set by scenarios.
     *
     * Without this, a scenario could only nudge the *current* value of a
     * pressure, and the engine would regulate it straight back to neutral over
     * a few years — the crisis would solve itself while the player watched.
     * A bias of 0.4 means "in this country, organised group presence settles
     * 40% above normal unless something is done about it".
     */
    pressureBias: {
      gunPrevalence: 0,
      alcoholAvailability: 0,
      illicitMarket: 0,
      gangPresence: 0,
      corruption: 0,
      enforcementChill: 0,
    },

    pressures: {
      gunPrevalence: 100, // index, 100 = campaign start
      alcoholAvailability: 100,
      digitalExposure: 100, // grows on its own; the attack surface for fraud and cybercrime
      illicitMarket: 100, // revenue available to criminal enterprise
      gangPresence: 100,
      corruption: 28, // 0..100, higher is worse
      enforcementChill: 20, // 0..100, fear of enforcement suppressing crime reporting
      recidivismPool: 100, // recently released people without support
    },

    environment: {
      co2PerCapita: 9.4, // tonnes per year
      airQualityIndex: 62, // 0..100, higher is better
      renewableShare: 0.29,
      waterQuality: 74,
      protectedLand: 0.14,
      resilienceIndex: 38,
      disasterRiskIndex: 44,
    },

    politics: {
      approval: 51, // 0..100
      factions,
      politicalCapital: 60, // spent on enacting policy, regenerates slowly
      capitalCap: 100,
      legislatureSupport: 54, // % of the chamber, gates what you can pass
      mediaSentiment: 50,
      scandalPressure: 0,
      electionsWon: 0,
      lastElectionMargin: 0,
    },

    workforce,

    policies: {
      /** Enacted: [{ id, level, enactedTurn, effectiveTurn, repealedTurn }] */
      active: [],
      /** Ids of policies repealed at least once, for UI history. */
      history: [],
    },

    /** Per-turn snapshots for charts. Appended after each simulated turn. */
    history: [],

    /** Narrative log: [{ turn, kind, title, text }] */
    log: [],

    /** Populated by the engine each turn: the causal explanation of what changed. */
    explain: null,

    /** Objectives from the active scenario. */
    scenario: null,
    objectives: [],

    achievements: [],
  };

  // Two reference points, and the distinction matters.
  //
  // `baseline` is the neutral country: the conditions a normal, unremarkable
  // Astoria would have. The crime model measures its drivers against this, so
  // a scenario that starts with elevated unemployment or an entrenched gang
  // presence produces genuine upward pressure on offending rather than quietly
  // redefining "bad" as "normal".
  //
  // `inherited` is the country *you* were handed, captured after any scenario
  // setup. Scoring, objectives and every "change since you took office" figure
  // use this, so you are judged against what you actually walked into.
  state.baseline = makeBaseline(state);
  state.inherited = makeBaseline(state);
  return state;
}

/** Re-capture the inherited snapshot. Called after scenario setup. */
export function captureInherited(state) {
  state.inherited = makeBaseline(state);
  return state;
}

/** The immutable reference point that drivers are measured against. */
function makeBaseline(state) {
  return {
    gdp: state.economy.gdp,
    population: state.demographics.population,
    unemployment: state.economy.unemployment,
    youthUnemployment: state.economy.youthUnemployment,
    povertyRate: state.economy.povertyRate,
    gini: state.economy.gini,
    medianIncome: state.economy.medianIncome,
    officers: state.workforce.patrolOfficer.active,
    detectives: state.workforce.detective.active,
    prisonPopulation: state.justice.prisonPopulation,
    caseBacklog: state.justice.caseBacklog,
    recidivism: state.justice.recidivism3yr,
    homelessness: state.society.homelessness,
    rentBurden: state.society.rentBurden,
    socialCohesion: state.society.socialCohesion,
    treatmentCapacity: state.society.treatmentCapacity,
    mentalHealthAccess: state.society.mentalHealthAccess,
    educationIndex: state.society.educationIndex,
    discrimination: state.society.discrimination,
    corruption: state.pressures.corruption,
    enforcementChill: state.pressures.enforcementChill,
    airQualityIndex: state.environment.airQualityIndex,
    debt: state.fiscal.debt,
    // Read from live state, not from the type defaults — otherwise a scenario
    // that starts mid-crisis would never have its actual starting position
    // captured, and every "change since you took office" figure would be
    // measured against a country that was never handed over.
    crime: Object.fromEntries(
      CRIME_TYPES.map((t) => [t.id, { rate: state.crime[t.id]?.rate ?? t.baseRate, clearance: state.crime[t.id]?.clearance ?? t.baseClearance }])
    ),
    approval: state.politics.approval,
    undocumented: state.demographics.undocumented,
    asylumBacklog: state.immigration.asylumBacklog,
  };
}

/** Deep clone, used for save/load and for the "what changed" diff each turn. */
export function cloneState(state) {
  return structuredClone(state);
}

/** Restore the RNG mid-run so a loaded save continues the same sequence. */
export function rngFor(state) {
  return Rng.deserialize(state.meta.rngState);
}

export function commitRng(state, rng) {
  state.meta.rngState = rng.serialize();
}

export { TERM_LENGTH_TURNS };
