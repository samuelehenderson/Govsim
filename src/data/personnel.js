/**
 * Public workforce roles.
 *
 * Staffing is deliberately not instantaneous and not free forever. Every hire
 * has three properties players routinely underestimate:
 *
 *   1. A training lag. Authorising 5,000 detectives today buys you nothing for
 *      a year. Panic hiring after a crime wave arrives after the wave.
 *   2. Attrition. Headcount decays every quarter. Standing still costs money.
 *   3. A permanent liability. Salary plus overhead recurs forever, and cutting
 *      staff later carries a political and capability price.
 *
 * Engine modules read headcounts directly (see `contributes`) rather than going
 * through the lever bag, because staffing feeds structural capacity — court
 * throughput, patrol density, asylum decisions per year — that the models need
 * as first-class quantities.
 */

const R = (r) => ({
  overhead: 1.34, // equipment, facilities, supervision, pension accrual
  attritionAnnual: 0.07,
  maxHirePerTurn: 8000,
  ...r,
});

export const PERSONNEL_ROLES = [
  // ---------------------------------------------------------------- policing
  R({
    id: 'patrolOfficer',
    name: 'Patrol officer',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 78000,
    trainingQuarters: 3,
    attritionAnnual: 0.075,
    baseline: 105000,
    contributes: ['Patrol density and street-crime deterrence', 'First response times', 'Recorded drug possession offences (upward)'],
    about:
      'The default answer to every crime problem, and the right answer to some of them. Effective against visible street offences, useless against fraud and cybercrime, and each additional officer does less than the last.',
  }),
  R({
    id: 'detective',
    name: 'Detective',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 96000,
    trainingQuarters: 4,
    baseline: 16000,
    maxHirePerTurn: 3000,
    contributes: ['Clearance rates across most offence types', 'Case follow-up quality'],
    about:
      'Underrated relative to patrol. Clearance rate — the odds of being caught — deters more reliably than sentence length does, and detectives are what moves clearance.',
  }),
  R({
    id: 'forensicTechnician',
    name: 'Forensic technician',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 84000,
    trainingQuarters: 4,
    baseline: 4200,
    maxHirePerTurn: 1500,
    contributes: ['Evidence processing throughput', 'Burglary, arson and sexual assault clearance'],
    about: 'Lab backlogs silently cap clearance for exactly the offences where physical evidence exists. Cheap capacity with an outsized effect on solve rates.',
  }),
  R({
    id: 'cybercrimeAnalyst',
    name: 'Cybercrime analyst',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 112000,
    trainingQuarters: 3,
    attritionAnnual: 0.12,
    baseline: 1400,
    maxHirePerTurn: 1200,
    contributes: ['Cybercrime clearance and prevention', 'Fraud investigation support'],
    about: 'Competes with private-sector salaries, so attrition is high. The only staffing that moves the fastest-growing offence category in the game.',
  }),
  R({
    id: 'financialInvestigator',
    name: 'Financial crime investigator',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 105000,
    trainingQuarters: 4,
    baseline: 2100,
    maxHirePerTurn: 1200,
    contributes: ['Fraud and organised crime clearance', 'Asset recovery revenue'],
    about: 'Forensic accountants recover more than they cost in seized proceeds, and they are the only route to convicting economic crime at scale.',
  }),
  R({
    id: 'traffickingInvestigator',
    name: 'Anti-trafficking investigator',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 98000,
    trainingQuarters: 4,
    baseline: 900,
    maxHirePerTurn: 800,
    contributes: ['Human trafficking clearance', 'Victim identification'],
    about: 'Victim-centred investigation only works if victims are willing to come forward, which ties this role directly to your immigration enforcement posture.',
  }),
  R({
    id: 'communityLiaison',
    name: 'Community liaison officer',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 72000,
    trainingQuarters: 2,
    baseline: 3800,
    contributes: ['Police-community trust', 'Crime reporting rates', 'Witness cooperation'],
    about: 'Trust is not a soft outcome. It is the input that determines whether anyone tells you who did it.',
  }),
  R({
    id: 'crisisClinician',
    name: 'Crisis response clinician',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 88000,
    trainingQuarters: 3,
    baseline: 1200,
    maxHirePerTurn: 2000,
    contributes: ['Mental health crisis diversion', 'Reduced use-of-force incidents', 'Jail population'],
    about: 'Sending a clinician instead of an armed officer to a mental health call resolves it more often, more cheaply, and without a criminal record attached.',
  }),
  R({
    id: 'dispatcher',
    name: 'Emergency dispatcher',
    dept: 'publicSafety',
    category: 'Policing',
    salary: 62000,
    trainingQuarters: 2,
    baseline: 7400,
    contributes: ['Response times', 'Call triage accuracy'],
    about: 'The invisible bottleneck. Understaffed dispatch degrades every downstream response no matter how many officers you hire.',
  }),

  // ----------------------------------------------------------------- justice
  R({
    id: 'prosecutor',
    name: 'Prosecutor',
    dept: 'justice',
    category: 'Courts',
    salary: 108000,
    trainingQuarters: 3,
    baseline: 9000,
    maxHirePerTurn: 2500,
    contributes: ['Court throughput', 'Case backlog', 'Conviction volume'],
    about: 'Arrests that are never charged deter nobody. If you raise clearance without raising prosecution capacity, you build a backlog instead of a deterrent.',
  }),
  R({
    id: 'publicDefender',
    name: 'Public defender',
    dept: 'justice',
    category: 'Courts',
    salary: 92000,
    trainingQuarters: 3,
    baseline: 5500,
    maxHirePerTurn: 2500,
    contributes: ['Court throughput', 'Wrongful conviction rate', 'Appeal backlog'],
    about:
      'Counter-intuitively, funding the defence speeds the system up: overloaded defenders cause continuances, appeals and retrials. Starving this role is a false economy that shows up two years later.',
  }),
  R({
    id: 'judge',
    name: 'Judge',
    dept: 'justice',
    category: 'Courts',
    salary: 165000,
    trainingQuarters: 4,
    attritionAnnual: 0.05,
    baseline: 3200,
    maxHirePerTurn: 900,
    contributes: ['Court throughput', 'Time to trial'],
    about: 'The hard cap on how many cases the system can resolve. Everything upstream queues behind it.',
  }),
  R({
    id: 'courtClerk',
    name: 'Court administrator',
    dept: 'justice',
    category: 'Courts',
    salary: 58000,
    trainingQuarters: 1,
    baseline: 12000,
    contributes: ['Court throughput', 'Scheduling efficiency'],
    about: 'Cheap capacity that multiplies expensive capacity. Judges without administrative support spend their time on scheduling.',
  }),
  R({
    id: 'probationOfficer',
    name: 'Probation and parole officer',
    dept: 'justice',
    category: 'Corrections',
    salary: 71000,
    trainingQuarters: 2,
    baseline: 9500,
    contributes: ['Supervision caseloads', 'Recidivism', 'Safe parole capacity'],
    about: 'Determines whether release to supervision is a genuine alternative to custody or a revolving door. Caseload size is the whole story.',
  }),
  R({
    id: 'correctionsOfficer',
    name: 'Corrections officer',
    dept: 'justice',
    category: 'Corrections',
    salary: 68000,
    trainingQuarters: 2,
    attritionAnnual: 0.11,
    baseline: 20_400, // staffs 204,000 beds — just short of the beds that exist
    contributes: ['Prison operating capacity', 'Facility safety'],
    about: 'Beds you cannot staff are beds you do not have. Overcrowding plus understaffing produces violence, which produces reoffending.',
  }),
  R({
    id: 'prisonEducator',
    name: 'Prison educator',
    dept: 'justice',
    category: 'Corrections',
    salary: 74000,
    trainingQuarters: 2,
    baseline: 2600,
    maxHirePerTurn: 2000,
    contributes: ['In-prison programme coverage', 'Recidivism'],
    about: 'Among the highest-return roles in the entire budget, measured in offences never committed. Also among the least popular.',
  }),
  R({
    id: 'reentryCaseworker',
    name: 'Reentry caseworker',
    dept: 'justice',
    category: 'Corrections',
    salary: 66000,
    trainingQuarters: 2,
    baseline: 3100,
    maxHirePerTurn: 2500,
    contributes: ['Post-release housing and employment', 'Recidivism'],
    about: 'A predictable share of next year\'s crime will be committed by people released this year. This role is how you shrink it.',
  }),

  // ------------------------------------------------------------- immigration
  R({
    id: 'borderAgent',
    name: 'Border officer',
    dept: 'immigration',
    category: 'Immigration',
    salary: 82000,
    trainingQuarters: 3,
    baseline: 21000,
    contributes: ['Border control capacity', 'Contraband interdiction', 'Processing at ports of entry'],
    about: 'Raises the cost of irregular entry. Note the second-order effect: higher crossing costs mean more smuggling revenue, which funds the organised networks you are also trying to dismantle.',
  }),
  R({
    id: 'asylumOfficer',
    name: 'Asylum officer',
    dept: 'immigration',
    category: 'Immigration',
    salary: 89000,
    trainingQuarters: 3,
    baseline: 900,
    maxHirePerTurn: 1500,
    contributes: ['Asylum decisions per year', 'Backlog reduction'],
    about:
      'The cheapest lever in the immigration file. A backlog is not a neutral queue — it manufactures a large population living in legal limbo, unable to work legally and unable to be removed.',
  }),
  R({
    id: 'immigrationJudge',
    name: 'Immigration judge',
    dept: 'immigration',
    category: 'Immigration',
    salary: 172000,
    trainingQuarters: 5,
    attritionAnnual: 0.05,
    baseline: 380,
    maxHirePerTurn: 300,
    contributes: ['Immigration case resolution', 'Removal proceedings throughput'],
    about: 'Both grants and removals queue behind this role. Whatever your policy, an unstaffed court delivers neither.',
  }),
  R({
    id: 'visaProcessor',
    name: 'Visa processing officer',
    dept: 'immigration',
    category: 'Immigration',
    salary: 61000,
    trainingQuarters: 2,
    baseline: 4600,
    contributes: ['Legal admission throughput', 'Work permit issuance speed'],
    about: 'A generous quota with no one to process it is a press release. Throughput is the real policy.',
  }),
  R({
    id: 'integrationCaseworker',
    name: 'Integration caseworker',
    dept: 'immigration',
    category: 'Immigration',
    salary: 63000,
    trainingQuarters: 2,
    baseline: 2200,
    maxHirePerTurn: 3000,
    contributes: ['Language and employment outcomes for arrivals', 'Fiscal contribution of migrants'],
    about: 'Determines whether an arrival is a net contributor in three years or in fifteen. One of the highest-return-per-credit roles available.',
  }),

  // ------------------------------------------------------------------ social
  R({
    id: 'socialWorker',
    name: 'Social worker',
    dept: 'social',
    category: 'Social services',
    salary: 69000,
    trainingQuarters: 3,
    attritionAnnual: 0.10,
    baseline: 28000,
    contributes: ['Child protection capacity', 'Family stability', 'Domestic violence response'],
    about: 'Works upstream of policing. Every case handled here is a set of police calls that never happen.',
  }),
  R({
    id: 'addictionCounselor',
    name: 'Addiction counsellor',
    dept: 'social',
    category: 'Social services',
    salary: 71000,
    trainingQuarters: 3,
    baseline: 6800,
    maxHirePerTurn: 4000,
    contributes: ['Treatment capacity', 'Drug offences', 'Acquisitive property crime', 'Overdose deaths'],
    about: 'Treatment capacity cuts drug offences and the burglary and theft that fund dependence. Consistently outperforms an equivalent spend on drug enforcement.',
  }),
  R({
    id: 'publicHealthNurse',
    name: 'Public health nurse',
    dept: 'health',
    category: 'Health',
    salary: 84000,
    trainingQuarters: 3,
    baseline: 19000,
    contributes: ['Healthcare access', 'Life expectancy', 'Preventive care'],
    about: 'Prevention is cheaper than treatment by roughly an order of magnitude, and shows up in the budget years after the decision.',
  }),
  R({
    id: 'mentalHealthClinician',
    name: 'Mental health clinician',
    dept: 'health',
    category: 'Health',
    salary: 96000,
    trainingQuarters: 4,
    baseline: 8200,
    maxHirePerTurn: 3000,
    contributes: ['Mental health access', 'Crisis diversion', 'Jail population'],
    about: 'When this capacity is missing, the shortfall does not disappear — it reappears as police calls, emergency admissions and jail beds, at several times the cost.',
  }),
  R({
    id: 'teacher',
    name: 'Teacher',
    dept: 'education',
    category: 'Education',
    salary: 76000,
    trainingQuarters: 4,
    attritionAnnual: 0.08,
    baseline: 320000,
    maxHirePerTurn: 25000,
    contributes: ['Class sizes', 'Graduation rates', 'Long-run crime and productivity'],
    about: 'The longest lag in the game and one of the largest cumulative effects. Nothing you do here will help you win the next election.',
  }),
  R({
    id: 'housingInspector',
    name: 'Housing inspector',
    dept: 'infrastructure',
    category: 'Infrastructure',
    salary: 67000,
    trainingQuarters: 2,
    baseline: 3400,
    contributes: ['Building safety', 'Permit throughput', 'Housing completion rates'],
    about: 'Permitting capacity quietly caps how fast housing gets built, which caps rents, which feeds homelessness and property crime.',
  }),

  // ------------------------------------------------------- revenue and state
  R({
    id: 'taxAuditor',
    name: 'Tax auditor',
    dept: 'revenue',
    category: 'Revenue',
    salary: 94000,
    trainingQuarters: 3,
    baseline: 11000,
    maxHirePerTurn: 4000,
    contributes: ['Tax compliance', 'Direct revenue recovery'],
    about:
      'Returns several times their salary in recovered revenue, up to the point where the easy cases are exhausted. One of very few hires that improves the deficit rather than worsening it.',
  }),
  R({
    id: 'regulatoryInspector',
    name: 'Regulatory inspector',
    dept: 'revenue',
    category: 'Revenue',
    salary: 79000,
    trainingQuarters: 2,
    baseline: 8600,
    contributes: ['Workplace and environmental compliance', 'Fraud detection', 'Business compliance cost'],
    about: 'Enforcement that businesses feel. Improves safety and honesty, and shows up as a cost on the other side of the ledger.',
  }),
  R({
    id: 'procurementOfficer',
    name: 'Procurement specialist',
    dept: 'admin',
    category: 'Administration',
    salary: 81000,
    trainingQuarters: 2,
    baseline: 4200,
    contributes: ['Value obtained per credit spent', 'Contract fraud detection'],
    about: 'Unglamorous and quietly powerful: better procurement makes every other budget line go further.',
  }),
  R({
    id: 'dataAnalyst',
    name: 'Policy data analyst',
    dept: 'admin',
    category: 'Administration',
    salary: 92000,
    trainingQuarters: 2,
    attritionAnnual: 0.11,
    baseline: 1800,
    maxHirePerTurn: 2000,
    contributes: ['Forecast accuracy', 'Programme targeting', 'Advisor precision'],
    about: 'Improves the quality of the information you are given. Concretely: better targeting of every programme, and narrower error bars in your briefings.',
  }),
  R({
    id: 'corruptionInvestigator',
    name: 'Anti-corruption investigator',
    dept: 'admin',
    category: 'Administration',
    salary: 103000,
    trainingQuarters: 4,
    baseline: 700,
    maxHirePerTurn: 800,
    contributes: ['Public corruption clearance', 'Institutional integrity'],
    about: 'Investigates your own government, which is the point. Expect scandals to surface that would otherwise have stayed buried — that is the mechanism working, not failing.',
  }),
];

export const ROLE_BY_ID = Object.fromEntries(PERSONNEL_ROLES.map((r) => [r.id, r]));

export const PERSONNEL_CATEGORIES = [...new Set(PERSONNEL_ROLES.map((r) => r.category))];

/** Annual payroll cost in billions for a given role at a given headcount. */
export function payrollCost(roleId, headcount) {
  const role = ROLE_BY_ID[roleId];
  if (!role) return 0;
  return (headcount * role.salary * role.overhead) / 1e9;
}

/** Total annual payroll across every role, in billions. */
export function totalPayroll(workforce) {
  let total = 0;
  for (const role of PERSONNEL_ROLES) {
    total += payrollCost(role.id, workforce[role.id]?.active ?? 0);
  }
  return total;
}

/** Active headcount for a role, or 0. */
export function staffOf(workforce, roleId) {
  return workforce[roleId]?.active ?? 0;
}

/** Active headcount relative to campaign-start baseline. 1.0 means unchanged. */
export function staffRatio(workforce, roleId) {
  const role = ROLE_BY_ID[roleId];
  if (!role || !role.baseline) return 1;
  return staffOf(workforce, roleId) / role.baseline;
}
