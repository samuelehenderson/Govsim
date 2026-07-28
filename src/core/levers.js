/**
 * The lever registry.
 *
 * Policies, personnel and events never touch simulation state directly. They
 * contribute numbers to named *levers*, the levers are summed once per turn,
 * and the engine modules read them. Three reasons this indirection earns its
 * keep:
 *
 *   1. Effects compose. Two policies that both improve court throughput add up
 *      instead of one silently overwriting the other.
 *   2. Effects are explainable. Because every contribution is attributed to a
 *      source, the "why did this change?" panel can list the actual causes
 *      rather than hand-waving.
 *   3. Effects are checkable. `tests/levers.test.js` asserts that every policy
 *      references a lever that exists, so a typo can't quietly do nothing.
 *
 * Scale convention: unless a lever documents otherwise, contributions are in
 * "effort units" where 1.0 is a serious national programme and 0.1 is a pilot.
 * The engine passes these through saturating curves, so stacking ten copies of
 * the same idea gives strongly diminishing returns — as it should.
 */

const L = (id, group, label, help, unit = 'effort') => ({ id, group, label, help, unit });

export const LEVERS = Object.fromEntries(
  [
    // -- Policing and enforcement ------------------------------------------
    L('policing.presence', 'Policing', 'Patrol presence', 'Visible officers on the street. Deters opportunistic street crime; has little effect on crimes committed in private or online.'),
    L('policing.communityTrust', 'Policing', 'Police-community trust', 'Willingness of residents to report crimes and cooperate as witnesses. The single largest input to clearance rates for violent crime.'),
    L('policing.clearanceBoost', 'Policing', 'Investigative capacity', 'Detective time, case management and follow-up quality. Raises the share of crimes that end in an identified suspect.'),
    L('policing.forensicCapacity', 'Policing', 'Forensic capacity', 'Lab throughput for DNA, ballistics and digital evidence. Backlogs here stall otherwise solvable cases.'),
    L('policing.corruptionPressure', 'Policing', 'Corruption pressure', 'Higher values mean more opportunity and less oversight for bribery inside the force.'),
    L('policing.legitimacyRisk', 'Policing', 'Legitimacy risk', 'Tactics that antagonise the policed population. Raises unrest and quietly lowers clearance by drying up cooperation.'),
    L('policing.hotSpotTargeting', 'Policing', 'Hot-spot targeting', 'Concentrating patrol on the small number of places where most street crime occurs.'),
    L('policing.gunEnforcement', 'Policing', 'Firearm enforcement', 'Focused deterrence on illegal firearm carrying and trafficking.'),
    L('policing.trafficEnforcement', 'Policing', 'Traffic enforcement', 'Checkpoints, patrols and automated enforcement aimed at impaired and dangerous driving.'),
    L('policing.cyberCapacity', 'Policing', 'Cybercrime capacity', 'Specialist analysts and tooling. Almost the only thing that moves cybercrime clearance.'),
    L('policing.financialCrimeCapacity', 'Policing', 'Financial crime capacity', 'Forensic accountants and auditors who can actually build a fraud case.'),
    L('policing.traffickingCapacity', 'Policing', 'Anti-trafficking capacity', 'Victim-centred investigation of human trafficking and exploitation.'),
    L('policing.gangIntervention', 'Policing', 'Gang intervention', 'Focused deterrence and group violence intervention aimed at the small networks driving most shootings.'),
    L('policing.witnessProtection', 'Policing', 'Witness protection', 'Protecting people who testify. Directly raises homicide and organised crime clearance.'),
    L('policing.organizedCrimeCapacity', 'Policing', 'Organised crime capacity', 'Long-horizon investigation of criminal enterprises, asset seizure and money-laundering enforcement.'),

    // -- Prevention and social investment ----------------------------------
    L('prevention.youthPrograms', 'Prevention', 'Youth programmes', 'After-school, mentoring and summer employment. Effects are modest per year but compound, and concentrate on the ages that commit most street crime.'),
    L('prevention.earlyChildhood', 'Prevention', 'Early childhood', 'Pre-K and home visiting. The longest lag of any crime policy and among the largest lifetime effects.'),
    L('prevention.jobPrograms', 'Prevention', 'Employment programmes', 'Subsidised jobs and placement services for people at high risk of offending.'),
    L('prevention.communityInvestment', 'Prevention', 'Community investment', 'Money and control placed with neighbourhood organisations in high-crime areas.'),
    L('prevention.violenceInterruption', 'Prevention', 'Violence interruption', 'Credible messengers who mediate disputes before they escalate to shootings.'),
    L('prevention.dvServices', 'Prevention', 'Domestic violence services', 'Shelters, protective orders and advocacy. Raises reporting at first, then lowers incidence.'),
    L('prevention.substanceTreatment', 'Prevention', 'Substance treatment', 'Treatment capacity for addiction. Cuts drug offences and the property crime that funds them.'),
    L('prevention.mentalHealth', 'Prevention', 'Mental health capacity', 'Crisis response, beds and outpatient care. Diverts people from jail into treatment.'),
    L('prevention.harmReduction', 'Prevention', 'Harm reduction', 'Naloxone, supervised consumption and clean supply. Cuts overdose deaths sharply; politically costly with some factions.'),
    L('prevention.reentrySupport', 'Prevention', 'Reentry support', 'Housing, work and supervision for people leaving prison. The main lever on recidivism.'),
    L('prevention.schoolQuality', 'Prevention', 'School quality', 'Teaching quality and attachment to school. Long lag, broad effect.'),
    L('prevention.builtEnvironment', 'Prevention', 'Built environment', 'Lighting, vacant lot remediation and design that increases natural surveillance. Cheap, quietly effective on property crime.'),

    // -- Courts and corrections --------------------------------------------
    L('justice.courtThroughput', 'Justice', 'Court throughput', 'Cases the court system can resolve per year. When this falls below the case inflow, backlog and impunity both grow.'),
    L('justice.diversionShare', 'Justice', 'Prosecutorial diversion', 'Share of eligible cases routed to treatment or restorative programmes instead of prosecution.'),
    L('justice.sentenceLength', 'Justice', 'Sentence length', 'Average custodial term. Raises prison population with a long lag; deterrent effect is much weaker than certainty of being caught.'),
    L('justice.mandatoryMinimums', 'Justice', 'Mandatory minimums', 'Removes judicial discretion. Fills prisons predictably; evidence for a deterrent effect is weak.'),
    L('justice.bailReform', 'Justice', 'Pretrial release', 'Reduces the jailed-but-unconvicted population. Frees capacity, modest effect on offending.'),
    L('justice.parolePropensity', 'Justice', 'Parole release rate', 'How readily people are released to supervision. Relieves crowding; needs supervision capacity to be safe.'),
    L('justice.rehabCoverage', 'Justice', 'In-prison programmes', 'Education, work and therapy inside. The main determinant of whether prison lowers or raises reoffending.'),
    L('justice.prisonCapacityBuild', 'Justice', 'Prison capacity', 'Additional beds per year. Expensive to build and permanently expensive to staff.', 'beds/yr'),
    L('justice.juvenileDiversion', 'Justice', 'Juvenile diversion', 'Keeping young people out of the adult system. Strong long-run effect on career offending.'),
    L('justice.decriminalizePossession', 'Justice', 'Possession decriminalised', 'Removes criminal penalties for personal-quantity possession. 0 to 1.', '0..1'),
    L('justice.legalizeCannabis', 'Justice', 'Cannabis legalised', 'Legal regulated market. Collapses one illicit market and raises tax revenue. 0 or 1.', '0..1'),
    L('justice.recordExpungement', 'Justice', 'Record expungement', 'Clearing old convictions so people can work. Raises employment among the formerly convicted.'),
    L('justice.privatePrisons', 'Justice', 'Private corrections', 'Lower headline cost per bed, weaker conditions and a lobby with an interest in high incarceration.'),
    L('justice.publicDefence', 'Justice', 'Public defence quality', 'Defender caseloads. Underfunding here produces wrongful convictions and appeal backlogs.'),
    L('justice.restorativeJustice', 'Justice', 'Restorative justice', 'Victim-offender conferencing. Improves victim satisfaction and modestly cuts reoffending.'),

    // -- Immigration --------------------------------------------------------
    L('immigration.legalQuotaDelta', 'Immigration', 'Legal admissions', 'Change to annual legal admission ceiling, in people per year.', 'people/yr'),
    L('immigration.borderEnforcement', 'Immigration', 'Border enforcement', 'Physical and technological control of entry. Raises the cost of irregular crossing, which reduces attempts and raises smuggling prices.'),
    L('immigration.interiorEnforcement', 'Immigration', 'Interior enforcement', 'Workplace raids, detainers and removals. Raises deportations; suppresses crime reporting among immigrant communities.'),
    L('immigration.asylumThroughput', 'Immigration', 'Asylum processing', 'Decisions per year. A backlog is not neutral — it manufactures a large population in indefinite limbo.'),
    L('immigration.visaProcessing', 'Immigration', 'Visa processing', 'Throughput for work, family and student visas.'),
    L('immigration.integrationSupport', 'Immigration', 'Integration support', 'Language classes, orientation and settlement services. The main determinant of whether arrivals become net fiscal contributors quickly.'),
    L('immigration.credentialRecognition', 'Immigration', 'Credential recognition', 'Letting qualified arrivals practise their profession instead of driving taxis. Cheap, large economic return.'),
    L('immigration.workPermitAccess', 'Immigration', 'Work authorisation', 'Speed of granting the legal right to work. Determines whether new arrivals pay tax or work informally.'),
    L('immigration.pathwayToStatus', 'Immigration', 'Regularisation', 'Rate at which long-resident undocumented people can obtain status.'),
    L('immigration.employerVerification', 'Immigration', 'Employer verification', 'Mandatory status checks. Shrinks the informal labour market and irritates employers.'),
    L('immigration.refugeeAdmissions', 'Immigration', 'Refugee resettlement', 'Planned humanitarian admissions, in people per year.', 'people/yr'),
    L('immigration.detentionCapacity', 'Immigration', 'Detention capacity', 'Beds for immigration detention. Expensive, and litigated.', 'beds'),
    L('immigration.skilledPreference', 'Immigration', 'Skills preference', 'Weight given to labour-market skills in admissions.'),
    L('immigration.rhetoricHostility', 'Immigration', 'Hostile rhetoric', 'Official framing of migrants as a threat. Moves opinion in the short run and raises discrimination and hate crime.'),

    // -- Economy ------------------------------------------------------------
    L('economy.growthBoost', 'Economy', 'Growth impulse', 'Direct addition to annual real growth, in percentage points.', 'pp'),
    L('economy.businessConfidence', 'Economy', 'Business confidence', 'Willingness to invest and hire.'),
    L('economy.laborSupply', 'Economy', 'Labour supply', 'People available and able to work — childcare, transport, health and migration all feed this.'),
    L('economy.productivity', 'Economy', 'Productivity', 'Output per hour worked. The only durable source of rising living standards.'),
    L('economy.wageFloorPressure', 'Economy', 'Wage floor', 'Upward pressure on the bottom of the wage distribution.'),
    L('economy.innovationInvestment', 'Economy', 'Research investment', 'Public R&D. Long lag, compounding return.'),
    L('economy.infrastructureInvestment', 'Economy', 'Infrastructure', 'Transport, energy and water capital. Raises productivity with a multi-year lag.'),
    L('economy.tradeOpenness', 'Economy', 'Trade openness', 'Tariffs and trade barriers, negative for protection.'),
    L('economy.regulationBurden', 'Economy', 'Regulatory burden', 'Compliance cost on business. Positive values slow growth and raise safety or fairness.'),
    L('economy.jobTrainingCapacity', 'Economy', 'Skills training', 'Vocational capacity. Reduces structural unemployment.'),
    L('economy.housingCostPressure', 'Economy', 'Housing cost pressure', 'Positive values mean housing is getting less affordable.'),

    // -- Fiscal -------------------------------------------------------------
    L('fiscal.taxCompliance', 'Fiscal', 'Tax compliance', 'Share of legally owed tax actually collected. Auditors pay for themselves several times over up to a point.'),
    L('fiscal.revenueDirect', 'Fiscal', 'Direct revenue', 'Additional revenue in billions per year that is not a tax rate change.', '$B/yr'),
    L('fiscal.borrowingCostDelta', 'Fiscal', 'Borrowing cost', 'Change to the interest rate paid on public debt, in percentage points.', 'pp'),
    L('fiscal.procurementEfficiency', 'Fiscal', 'Procurement efficiency', 'Getting more delivered per credit spent.'),

    // -- Society ------------------------------------------------------------
    L('society.housingSupply', 'Society', 'Housing supply', 'Net new homes per year beyond the market baseline.', 'units/yr'),
    L('society.homelessnessServices', 'Society', 'Homelessness services', 'Shelter and housing-first capacity.'),
    L('society.healthcareAccess', 'Society', 'Healthcare access', 'Share of the population with real access to care.'),
    L('society.educationQuality', 'Society', 'Education quality', 'Overall schooling outcomes.'),
    L('society.socialCohesion', 'Society', 'Social cohesion', 'Whether people believe they are in the same society as each other.'),
    L('society.civilLiberties', 'Society', 'Civil liberties', 'Privacy, due process and freedom from arbitrary state power.'),
    L('society.discrimination', 'Society', 'Discrimination', 'Positive values mean minorities face worse treatment. Depresses cohesion, reporting and labour force participation.'),
    L('society.povertyRelief', 'Society', 'Income support', 'Transfers to low-income households.'),
    L('society.childcareAccess', 'Society', 'Childcare', 'Affordable childcare. Raises labour force participation, especially for mothers.'),
    L('society.foodSecurity', 'Society', 'Food security', 'Nutrition assistance coverage.'),
    L('society.inequalityPressure', 'Society', 'Inequality pressure', 'Positive values widen the income distribution.'),
    L('society.trustInGovernment', 'Society', 'Institutional trust', 'Belief that the state is competent and honest. Feeds tax compliance, crime reporting, and your ability to ask the public for anything difficult.'),
    L('society.publicHealth', 'Society', 'Public health', 'Prevention, screening and health protection capacity.'),

    // -- Environment --------------------------------------------------------
    L('environment.emissionsCut', 'Environment', 'Emissions reduction', 'Downward pressure on emissions per capita.'),
    L('environment.airQuality', 'Environment', 'Air quality', 'Local pollution controls. Directly affects health spending and, through lead and particulates, cognition and violence.'),
    L('environment.renewableShare', 'Environment', 'Clean energy', 'Share of generation from non-emitting sources.'),
    L('environment.landProtection', 'Environment', 'Land protection', 'Conservation, habitat and watershed protection. Cheaper than the treatment infrastructure it substitutes for.'),
    L('environment.disasterResilience', 'Environment', 'Disaster resilience', 'Flood defence, building codes and emergency capacity. Reduces the damage when the dice go against you.'),
    L('environment.waterQuality', 'Environment', 'Water quality', 'Drinking water and watershed protection.'),

    // -- Politics and institutions -----------------------------------------
    L('politics.transparency', 'Politics', 'Transparency', 'Open data, freedom of information and published decisions.'),
    L('politics.corruptionEnforcement', 'Politics', 'Anti-corruption', 'Independent investigation of public officials — including your own appointees.'),
    L('politics.lobbyingRestriction', 'Politics', 'Lobbying limits', 'Restrictions on money in politics.'),
    L('politics.mediaFriendliness', 'Politics', 'Media relations', 'How your programme is covered, largely separate from how well it works.'),
  ].map((l) => [l.id, l])
);

export const LEVER_GROUPS = [...new Set(Object.values(LEVERS).map((l) => l.group))];

/** A zero-initialised bag of every lever. */
export function makeLeverBag() {
  const bag = {};
  for (const id of Object.keys(LEVERS)) bag[id] = 0;
  return bag;
}

/**
 * Levers with attribution. Every contribution records who made it so the
 * explain panel can answer "why is court throughput up 18%?" with a list of
 * policies and hires rather than a shrug.
 */
export class LeverBag {
  constructor() {
    this.values = makeLeverBag();
    this.sources = {}; // leverId -> [{ source, amount }]
  }

  add(leverId, amount, source = 'unknown') {
    if (!(leverId in this.values)) {
      // Loud in development, harmless in play: an unknown lever is a bug in
      // content, not something the player should ever see crash the game.
      console.warn(`Unknown lever "${leverId}" contributed by ${source}`);
      return this;
    }
    if (!amount) return this;
    this.values[leverId] += amount;
    (this.sources[leverId] ||= []).push({ source, amount });
    return this;
  }

  get(leverId) {
    return this.values[leverId] ?? 0;
  }

  /** Contributions to a lever, largest magnitude first. */
  attribution(leverId) {
    return [...(this.sources[leverId] || [])].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  }
}

export function isKnownLever(id) {
  return Object.prototype.hasOwnProperty.call(LEVERS, id);
}
