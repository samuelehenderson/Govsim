/**
 * Events.
 *
 * Events exist to do three things: interrupt the optimisation, force decisions
 * under time pressure with incomplete information, and expose the difference
 * between what is popular in the week after a crisis and what is correct.
 *
 * Almost every event has one option that polls well and works badly. That is
 * not cynicism — it is the most reliable pattern in real crisis policy, and a
 * simulation that hid it would be lying.
 *
 * `weight(state)` returns 0 when the event cannot fire and a relative
 * likelihood otherwise, so the event mix responds to the state of the country.
 * `apply(state, ctx)` mutates state directly; `effects` adds a temporary lever
 * contribution for `duration` quarters.
 */

const never = () => 0;

/** Small helper for choices that just nudge approval and a faction or two. */
const react = (state, { approval = 0, factions = {}, capital = 0, cost = 0, unrest = 0 }) => {
  state.politics.approval = Math.max(2, Math.min(98, state.politics.approval + approval));
  state.politics.factionMemory ||= {};
  for (const [f, d] of Object.entries(factions)) {
    state.politics.factionMemory[f] = (state.politics.factionMemory[f] ?? 0) + d;
  }
  state.politics.politicalCapital = Math.max(0, state.politics.politicalCapital - capital);
  if (cost) state.pendingSetupCosts = (state.pendingSetupCosts ?? 0) + cost;
  if (unrest) state.society.unrest = Math.max(1, Math.min(99, state.society.unrest + unrest));
};

export const EVENTS = [
  // ------------------------------------------------------------- economy
  {
    id: 'recession',
    title: 'The economy has entered recession',
    category: 'Economy',
    tone: 'bad',
    weight: (s) => (s.economy.cycle < -0.35 && s.economy.gdpGrowth < 0.6 ? 14 : 0),
    cooldown: 12,
    text: 'Two consecutive quarters of contraction. Revenue projections are being revised down and unemployment claims are climbing. Your advisors disagree sharply about what to do.',
    lesson:
      'Austerity during a contraction reduces demand further, which can raise the debt ratio it was meant to lower. Stimulus works but must be paid for later. There is no option here that is free.',
    choices: [
      {
        label: 'Fiscal stimulus package',
        detail: 'Borrow to support demand. Deficit widens sharply; the downturn is shorter.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 34;
          s.economy.cycleVelocity += 0.16;
          react(s, { approval: 2, factions: { labor: 7, progressive: 5, business: 3, conservative: -6 } });
        },
        effects: { 'economy.growthBoost': 0.7, 'society.povertyRelief': 0.25 },
        duration: 6,
      },
      {
        label: 'Hold the line on spending',
        detail: 'Let the automatic stabilisers work and nothing more. Cheaper, slower recovery.',
        apply: (s) => react(s, { approval: -3, factions: { business: 4, conservative: 6, labor: -6, progressive: -4 } }),
      },
      {
        label: 'Emergency spending cuts',
        detail: 'Protect the deficit target. Deepens the contraction and hits services.',
        apply: (s) => {
          s.economy.cycleVelocity -= 0.09;
          for (const d of ['health', 'education', 'social', 'infrastructure']) s.fiscal.departments[d].program *= 0.94;
          react(s, { approval: -7, factions: { business: 8, conservative: 9, labor: -12, progressive: -10, urban: -5 }, unrest: 6 });
        },
      },
    ],
  },
  {
    id: 'techBoom',
    title: 'A technology investment boom',
    category: 'Economy',
    tone: 'good',
    weight: (s) => (s.economy.businessConfidence > 62 && s.economy.cycle > 0.2 ? 8 : 2),
    cooldown: 16,
    text: 'A cluster of firms is expanding rapidly. There is a window to capture the growth — or to let it concentrate in a handful of cities and a handful of hands.',
    lesson: 'Growth that concentrates raises inequality even while raising averages. The distribution of a boom is a policy choice, not a natural fact.',
    choices: [
      {
        label: 'Invest in skills and regional spread',
        detail: 'Spend to widen who benefits. Slower headline growth, better distribution.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 6;
          react(s, { approval: 2, factions: { labor: 6, moderate: 4, rural: 5 } });
        },
        effects: { 'economy.jobTrainingCapacity': 0.5, 'economy.productivity': 0.2 },
        duration: 12,
      },
      {
        label: 'Light touch — let it run',
        detail: 'Maximum growth, concentrated gains, rising inequality.',
        apply: (s) => {
          s.economy.cycleVelocity += 0.07;
          react(s, { approval: 1, factions: { business: 9, conservative: 4, labor: -4 } });
        },
        effects: { 'economy.growthBoost': 0.35, 'society.inequalityPressure': 0.35 },
        duration: 12,
      },
    ],
  },
  {
    id: 'creditDowngrade',
    title: 'Credit rating agencies issue a warning',
    category: 'Economy',
    tone: 'bad',
    weight: (s) => (s.fiscal.debtRatio > 0.92 ? 12 : 0),
    cooldown: 10,
    text: 'Agencies have placed the sovereign rating on negative watch, citing the trajectory of debt rather than its level. Borrowing costs will rise unless the path changes.',
    lesson: 'Markets respond to trajectory more than to level. A credible plan can matter more than an immediate cut.',
    choices: [
      {
        label: 'Publish a credible consolidation plan',
        detail: 'Commit to a path. Costs political capital, reassures lenders.',
        apply: (s) => react(s, { capital: 14, factions: { business: 8, conservative: 7, labor: -5, progressive: -5 } }),
        effects: { 'fiscal.borrowingCostDelta': -0.4 },
        duration: 16,
      },
      {
        label: 'Reject the framing publicly',
        detail: 'Defend the spending. Borrowing costs rise.',
        apply: (s) => react(s, { approval: 1, factions: { progressive: 6, labor: 6, business: -8 } }),
        effects: { 'fiscal.borrowingCostDelta': 0.45 },
        duration: 12,
      },
    ],
  },

  // -------------------------------------------------------------- crime
  {
    id: 'highProfileMurder',
    title: 'A killing has dominated the news for a week',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => 9 + (s.crime.homicide.rate > s.baseline.crime.homicide.rate ? 8 : 0),
    cooldown: 8,
    text: 'A single, terrible case has become the frame for every conversation about crime. The coverage is relentless and the demands are immediate. Nothing about the underlying trend has changed this week.',
    lesson:
      'Policy made in the fortnight after a horrifying case is reliably worse than policy made a year later. The pressure to act visibly is real, and so is the cost of acting badly.',
    choices: [
      {
        label: 'Announce emergency sentencing legislation',
        detail: 'Immediate, visible, popular. Fills prisons; effect on offending is negligible.',
        apply: (s) => {
          react(s, { approval: 5, capital: 10, factions: { conservative: 10, seniors: 8, lawEnforcement: 7, progressive: -7, civilLiberties: -9 } });
        },
        effects: { 'justice.sentenceLength': 0.4, 'justice.mandatoryMinimums': 0.3 },
        duration: 24,
      },
      {
        label: 'Fund the investigation and support the family',
        detail: 'Proportionate. Poorly rewarded politically.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 0.6;
          react(s, { approval: -2, factions: { moderate: 3, urban: 3 } });
        },
        effects: { 'policing.clearanceBoost': 0.25, 'policing.witnessProtection': 0.2 },
        duration: 8,
      },
      {
        label: 'Commit to the evidence-based programme instead',
        detail: 'Defend prevention publicly. Costs approval now; the strategy survives.',
        apply: (s) => react(s, { approval: -6, capital: 6, factions: { progressive: 7, moderate: 2, conservative: -8, seniors: -6 } }),
        effects: { 'prevention.violenceInterruption': 0.35, 'policing.gangIntervention': 0.25 },
        duration: 16,
      },
    ],
  },
  {
    id: 'policeScandal',
    title: 'Police misconduct footage has been published',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => 4 + (s.pressures.corruption > s.baseline.corruption * 1.15 ? 10 : 0) + (s.crimeStats?.inputs?.trust < -0.3 ? 6 : 0),
    cooldown: 10,
    text: 'Video of a serious assault by officers during an arrest is circulating. The force has closed ranks. Community organisations are calling for the unit to be disbanded.',
    lesson: 'Trust is the input to clearance. A scandal handled badly costs you solved cases for years, not just a bad week.',
    choices: [
      {
        label: 'Independent investigation, suspend the unit',
        detail: 'Angers the force, protects long-run cooperation.',
        apply: (s) => {
          s.pressures.corruption = Math.max(2, s.pressures.corruption - 2.5);
          react(s, { approval: 1, capital: 8, factions: { progressive: 8, civilLiberties: 10, urban: 7, immigrantComm: 6, lawEnforcement: -12 } });
        },
        effects: { 'policing.communityTrust': 0.4, 'policing.corruptionPressure': -0.3 },
        duration: 12,
      },
      {
        label: 'Back the officers pending review',
        detail: 'Keeps the force onside. Trust collapses in the affected communities.',
        apply: (s) => {
          s.pressures.enforcementChill += 6;
          react(s, { approval: -2, factions: { lawEnforcement: 10, conservative: 5, progressive: -9, civilLiberties: -12, urban: -8, immigrantComm: -8 }, unrest: 8 });
        },
        effects: { 'policing.communityTrust': -0.45, 'policing.legitimacyRisk': 0.3 },
        duration: 12,
      },
      {
        label: 'Announce mandatory cameras and retraining',
        detail: 'A middle path. Costs money, satisfies nobody fully.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 2.2;
          react(s, { approval: 0, factions: { moderate: 5, progressive: 3, lawEnforcement: -4 } });
        },
        effects: { 'policing.communityTrust': 0.2, 'policing.legitimacyRisk': -0.2 },
        duration: 16,
      },
    ],
  },
  {
    id: 'prisonRiot',
    title: 'Riot at an overcrowded prison',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => (s.justice.overcrowding > 1.1 ? 10 + (s.justice.overcrowding - 1.1) * 60 : 0),
    cooldown: 8,
    text: 'A facility at well over capacity has lost control of two wings. Staff had raised warnings about conditions and staffing repeatedly.',
    lesson: 'Overcrowding is not an abstraction. It produces violence, destroys programme delivery, and raises reoffending after release.',
    choices: [
      {
        label: 'Emergency release of low-risk prisoners',
        detail: 'Relieves pressure immediately. Politically dangerous.',
        apply: (s) => {
          s.justice.prisonPopulation *= 0.93;
          react(s, { approval: -5, capital: 8, factions: { progressive: 5, civilLiberties: 6, conservative: -10, seniors: -7 } });
        },
      },
      {
        label: 'Emergency capacity and staffing funding',
        detail: 'Expensive, addresses the immediate cause.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 4.5;
          s.justice.prisonCapacity += 9000;
          react(s, { approval: 1, factions: { lawEnforcement: 6, conservative: 4, moderate: 3 } });
        },
      },
      {
        label: 'Restore order and hold the line',
        detail: 'Cheapest. Conditions unchanged; expect a repeat.',
        apply: (s) => {
          s.justice.recidivism3yr = Math.min(0.78, s.justice.recidivism3yr + 0.02);
          react(s, { approval: 2, factions: { conservative: 7, lawEnforcement: 5, progressive: -6, civilLiberties: -7 } });
        },
      },
    ],
  },
  {
    id: 'opioidWave',
    title: 'A new synthetic opioid has entered the supply',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => 7 + (s.society.treatmentCapacity < 0.35 ? 8 : 0),
    cooldown: 14,
    text: 'Overdose presentations have tripled in three cities in six weeks. The substance is far more potent than what it is replacing, and users do not know what they are taking.',
    lesson:
      'Supply-side enforcement against a potent substitute tends to push the market toward still more potent forms, because concentration is what makes smuggling economic. Demand-side and harm-reduction responses have much better evidence.',
    choices: [
      {
        label: 'Emergency harm reduction and naloxone',
        detail: 'Fastest reduction in deaths. Politically contentious.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 1.4;
          s.society.overdoseDeaths *= 0.82;
          react(s, { approval: -2, factions: { progressive: 8, urban: 5, conservative: -8, seniors: -5 } });
        },
        effects: { 'prevention.harmReduction': 0.5 },
        duration: 10,
      },
      {
        label: 'Surge treatment capacity',
        detail: 'Right answer, slow to arrive — counsellors take years to train.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 2.6;
          react(s, { approval: 1, factions: { moderate: 5, progressive: 5 } });
        },
        effects: { 'prevention.substanceTreatment': 0.45 },
        duration: 16,
      },
      {
        label: 'Enforcement crackdown on supply',
        detail: 'Popular and visible. Historically pushes potency up.',
        apply: (s) => {
          s.pressures.illicitMarket *= 1.05;
          s.society.overdoseDeaths *= 1.04;
          react(s, { approval: 4, factions: { conservative: 8, lawEnforcement: 7, seniors: 5, progressive: -5 } });
        },
        effects: { 'policing.organizedCrimeCapacity': 0.3 },
        duration: 10,
      },
    ],
  },
  {
    id: 'cyberAttack',
    title: 'Ransomware has taken down hospital systems',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => 6 + Math.max(0, (s.crime.cybercrime.rate / s.baseline.crime.cybercrime.rate - 1) * 22),
    cooldown: 10,
    text: 'Four regional hospitals have lost access to patient records. The operators are demanding payment. Procedures are being cancelled and the clinical risk is rising by the hour.',
    lesson: 'Cybercrime capacity is not optional infrastructure. It is also the offence category least responsive to conventional policing.',
    choices: [
      {
        label: 'Refuse and rebuild systems',
        detail: 'Weeks of disruption, no incentive created for the next attack.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 3.2;
          s.society.lifeExpectancy -= 0.05;
          react(s, { approval: -3, factions: { moderate: 3, conservative: 3 } });
        },
        effects: { 'policing.cyberCapacity': 0.35 },
        duration: 12,
      },
      {
        label: 'Pay quietly and restore services',
        detail: 'Fast resolution. Funds the next attack and invites more.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 0.9;
          s.crime.cybercrime.rate *= 1.06;
          react(s, { approval: 2, factions: { seniors: 4, moderate: 2, civilLiberties: -3 } });
        },
      },
      {
        label: 'Emergency national cyber programme',
        detail: 'Expensive, addresses the actual exposure.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 5.4;
          react(s, { approval: 1, capital: 6, factions: { business: 6, moderate: 5 } });
        },
        effects: { 'policing.cyberCapacity': 0.6, 'policing.financialCrimeCapacity': 0.2 },
        duration: 20,
      },
    ],
  },
  {
    id: 'gangWar',
    title: 'Escalating violence between organised groups',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => (s.pressures.gangPresence > 108 ? 12 : 3),
    cooldown: 10,
    text: 'A dispute between two networks has produced eleven shootings in a month, three of them in daylight in residential streets. Residents are terrified and the coverage is national.',
    lesson: 'Focused deterrence — a clear consequence for the specific people driving the violence, paired with a genuine exit route — consistently outperforms both mass enforcement and services alone.',
    choices: [
      {
        label: 'Focused deterrence operation',
        detail: 'Target the specific network, offer exits. Best evidence, needs coordination.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 1.8;
          react(s, { approval: 3, factions: { urban: 7, lawEnforcement: 5, moderate: 5, progressive: 3 } });
        },
        effects: { 'policing.gangIntervention': 0.55, 'prevention.violenceInterruption': 0.3 },
        duration: 12,
      },
      {
        label: 'Saturation policing of the district',
        detail: 'Visible and immediate. Displaces violence and damages trust.',
        apply: (s) => react(s, { approval: 4, factions: { conservative: 8, lawEnforcement: 8, seniors: 5, urban: -5, progressive: -7, civilLiberties: -8 }, unrest: 5 }),
        effects: { 'policing.presence': 0.4, 'policing.legitimacyRisk': 0.45, 'policing.communityTrust': -0.3 },
        duration: 10,
      },
      {
        label: 'Fund community mediation',
        detail: 'Cheap, slower, no headlines.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 0.5;
          react(s, { approval: -3, factions: { urban: 5, progressive: 5, conservative: -5 } });
        },
        effects: { 'prevention.violenceInterruption': 0.45 },
        duration: 14,
      },
    ],
  },
  {
    id: 'traffickingCase',
    title: 'A major trafficking operation is uncovered',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => (s.pressures.enforcementChill > 45 ? 11 : 5),
    cooldown: 12,
    text: 'Ninety people have been found in conditions of forced labour on farms and in food processing. Most have no legal status. Several have been in the country for years without ever contacting authorities.',
    lesson:
      'Trafficking depends on victims being unable to seek help. Where enforcement makes contact with the state dangerous, exploitation becomes easier to sustain and harder to detect.',
    choices: [
      {
        label: 'Grant victims status and protection',
        detail: 'Victims can testify. Prosecutions follow. Opponents will call it a loophole.',
        apply: (s) => {
          s.pressures.enforcementChill = Math.max(2, s.pressures.enforcementChill - 8);
          react(s, { approval: 1, capital: 6, factions: { immigrantComm: 10, progressive: 7, civilLiberties: 6, conservative: -7 } });
        },
        effects: { 'policing.traffickingCapacity': 0.4, 'policing.communityTrust': 0.25 },
        duration: 14,
      },
      {
        label: 'Prosecute the operators, remove the workers',
        detail: 'Consistent with enforcement policy. Destroys your witnesses.',
        apply: (s) => {
          s.pressures.enforcementChill += 7;
          s.crime.humanTrafficking.clearance *= 0.85;
          react(s, { approval: 2, factions: { conservative: 8, rural: 4, immigrantComm: -12, progressive: -6 } });
        },
      },
      {
        label: 'Target the employers with penalties',
        detail: 'Attacks the demand side. Business objects loudly.',
        apply: (s) => {
          react(s, { approval: 2, factions: { labor: 8, progressive: 5, business: -9, rural: -5 } });
        },
        effects: { 'immigration.employerVerification': 0.35, 'policing.financialCrimeCapacity': 0.2 },
        duration: 12,
      },
    ],
  },

  // ---------------------------------------------------------- immigration
  {
    id: 'migrantSurge',
    title: 'A sharp rise in arrivals at the border',
    category: 'Immigration',
    tone: 'bad',
    weight: (s) => 8 + (s.immigration.globalPushFactor > 1.15 ? 12 : 0),
    cooldown: 10,
    text: 'Conflict and economic collapse in a neighbouring region have tripled arrivals in two months. Reception facilities are past capacity and the images are on every front page.',
    lesson:
      'Surges are driven mostly by conditions elsewhere. Processing capacity determines whether a surge becomes a permanent backlog — which is the thing that actually damages both the migrants and public confidence.',
    choices: [
      {
        label: 'Emergency processing capacity',
        detail: 'Hire and deploy decision-makers fast. Costly, prevents a permanent backlog.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 3.4;
          react(s, { approval: 0, factions: { moderate: 5, business: 4, immigrantComm: 6, conservative: -3 } });
        },
        effects: { 'immigration.asylumThroughput': 0.5, 'immigration.workPermitAccess': 0.2 },
        duration: 12,
      },
      {
        label: 'Close the crossing and deploy forces',
        detail: 'Popular and immediate. Arrivals reroute; smuggling revenue rises.',
        apply: (s) => {
          s.immigration.irregularArrivals *= 0.72;
          s.pressures.illicitMarket *= 1.04;
          react(s, { approval: 6, capital: 8, factions: { conservative: 12, rural: 8, seniors: 6, immigrantComm: -12, progressive: -8 } });
        },
        effects: { 'immigration.borderEnforcement': 0.5 },
        duration: 12,
      },
      {
        label: 'Regional agreement and shared responsibility',
        detail: 'Slow, diplomatic, addresses the actual cause. No immediate visible result.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 2.1;
          s.immigration.globalPushFactor = Math.max(0.7, s.immigration.globalPushFactor - 0.12);
          react(s, { approval: -3, capital: 10, factions: { progressive: 6, moderate: 4, conservative: -6 } });
        },
      },
    ],
  },
  {
    id: 'immigrantCrimeStory',
    title: 'A crime by a migrant dominates coverage',
    category: 'Immigration',
    tone: 'bad',
    weight: (s) => 8 + (s.immigration.perceivedCrimeLink > 50 ? 8 : 0),
    cooldown: 8,
    text: 'A serious assault has been committed by someone whose asylum claim was refused two years ago and who was never removed. Opposition media have run it for six days. The measured relationship between migration and crime has not changed.',
    lesson:
      'A single case is not a trend, and coverage volume is not evidence. But public belief responds to the coverage, not to the statistics — so the political problem is real even when the empirical claim is not.',
    choices: [
      {
        label: 'Announce a removals surge',
        detail: 'Meets the moment. Suppresses reporting among migrant communities for years.',
        apply: (s) => {
          s.pressures.enforcementChill += 10;
          react(s, { approval: 6, capital: 6, factions: { conservative: 11, rural: 6, seniors: 6, immigrantComm: -14, progressive: -8, civilLiberties: -6 } });
        },
        effects: { 'immigration.interiorEnforcement': 0.45, 'policing.communityTrust': -0.25 },
        duration: 14,
      },
      {
        label: 'Point to the backlog as the actual failure',
        detail: 'Accurate — the case failed because nothing was decided. Reads as deflection.',
        apply: (s) => react(s, { approval: -3, capital: 4, factions: { moderate: 4, progressive: 4, conservative: -5 } }),
        effects: { 'immigration.asylumThroughput': 0.35 },
        duration: 12,
      },
      {
        label: 'Publish the crime statistics and hold position',
        detail: 'Correct and unrewarded. Coverage continues.',
        apply: (s) => react(s, { approval: -5, factions: { progressive: 6, immigrantComm: 8, civilLiberties: 5, conservative: -7, seniors: -5 } }),
      },
    ],
  },
  {
    id: 'labourShortage',
    title: 'Employers report acute labour shortages',
    category: 'Immigration',
    tone: 'warn',
    weight: (s) => (s.economy.laborShortage > 0.45 ? 12 : 0),
    cooldown: 10,
    text: 'Agriculture, construction and care providers say they cannot fill roles at any wage they can sustain. Harvests are being left. Care homes are refusing admissions.',
    lesson: 'Labour shortages can be met with migration, with wages, or with automation. Each has a different distribution of winners and losers, and each takes a different amount of time.',
    choices: [
      {
        label: 'Open a sectoral visa route',
        detail: 'Fastest fix. Labour objects; wages at the bottom stay flat.',
        apply: (s) => react(s, { approval: 2, capital: 6, factions: { business: 11, rural: 6, labor: -7, conservative: -5 } }),
        effects: { 'immigration.legalQuotaDelta': 120_000, 'economy.laborSupply': 0.3 },
        duration: 20,
      },
      {
        label: 'Let wages rise',
        detail: 'Market solution. Costs go up, some firms close, low wages rise.',
        apply: (s) => react(s, { approval: 0, factions: { labor: 9, progressive: 4, business: -8, rural: -5 } }),
        effects: { 'economy.wageFloorPressure': 0.35 },
        duration: 16,
      },
      {
        label: 'Subsidise automation and training',
        detail: 'Slow, raises productivity, does nothing this harvest.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 4.2;
          react(s, { approval: 0, factions: { business: 5, moderate: 4, labor: 2 } });
        },
        effects: { 'economy.productivity': 0.35, 'economy.jobTrainingCapacity': 0.3 },
        duration: 20,
      },
    ],
  },
  {
    id: 'courtRulingDetention',
    title: 'Court rules immigration detention unlawful',
    category: 'Immigration',
    tone: 'warn',
    weight: (s) => (s.immigration.detentionPopulation > 45_000 ? 11 : 0),
    cooldown: 14,
    text: 'The constitutional court has held that indefinite detention without a removal prospect is unlawful. Several thousand people must be released or given a determination within 90 days.',
    lesson: 'Enforcement policy operates inside legal constraints that are not optional. Detention without a realistic removal route is expensive and, in most legal systems, eventually struck down.',
    choices: [
      {
        label: 'Comply and surge decision-making',
        detail: 'Expensive, lawful, resolves cases properly.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 2.4;
          s.immigration.detentionPopulation *= 0.6;
          react(s, { approval: -2, factions: { civilLiberties: 9, immigrantComm: 8, progressive: 6, conservative: -7 } });
        },
        effects: { 'immigration.asylumThroughput': 0.4 },
        duration: 10,
      },
      {
        label: 'Legislate around the ruling',
        detail: 'Confronts the court. Costs institutional trust and invites a longer fight.',
        apply: (s) => {
          s.society.civilLiberties -= 6;
          react(s, { approval: 3, capital: 16, factions: { conservative: 10, lawEnforcement: 5, civilLiberties: -16, progressive: -9, moderate: -4 } });
        },
      },
    ],
  },

  // -------------------------------------------------------------- social
  {
    id: 'naturalDisaster',
    title: 'Major flooding across three regions',
    category: 'Disaster',
    tone: 'bad',
    weight: (s) => 6 + Math.max(0, (44 - s.environment.resilienceIndex) * 0.25),
    cooldown: 8,
    severityScaled: true,
    text: 'Sustained rainfall has overwhelmed defences. Tens of thousands are displaced, infrastructure is damaged and the emergency response is stretched.',
    lesson: 'Resilience spending is invisible until the day it is not. The cost of the disaster is set years before the disaster.',
    choices: [
      {
        label: 'Full emergency response and reconstruction',
        detail: 'Expensive. Fast recovery, and voters remember competence in a crisis.',
        apply: (s) => {
          const scale = 1 - s.environment.resilienceIndex / 160;
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 14 * scale;
          react(s, { approval: 4, factions: { rural: 8, moderate: 6, urban: 4 } });
        },
        effects: { 'environment.disasterResilience': 0.3, 'economy.infrastructureInvestment': 0.2 },
        duration: 8,
      },
      {
        label: 'Targeted relief only',
        detail: 'Cheaper. Slower recovery, lasting resentment in the affected regions.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 5;
          s.economy.cycleVelocity -= 0.04;
          react(s, { approval: -4, factions: { rural: -9, moderate: -4 } });
        },
      },
    ],
  },
  {
    id: 'housingCrisis',
    title: 'Rents have risen faster than wages for two years',
    category: 'Society',
    tone: 'bad',
    weight: (s) => (s.society.rentBurden > 0.35 ? 13 : 0),
    cooldown: 10,
    text: 'A third of renters are now spending more than 40% of income on housing. Homelessness applications are up sharply and young people are leaving the cities where the jobs are.',
    lesson: 'Rent control protects the tenants who have a home; supply is what helps the people who do not. Most countries end up needing both and arguing about which.',
    choices: [
      {
        label: 'Emergency rent stabilisation',
        detail: 'Immediate relief for tenants. Supply falls over time.',
        apply: (s) => react(s, { approval: 5, capital: 8, factions: { labor: 9, urban: 9, youth: 7, business: -10, conservative: -6 } }),
        effects: { 'economy.housingCostPressure': -0.35, 'society.housingSupply': -30_000 },
        duration: 24,
      },
      {
        label: 'Emergency construction programme',
        detail: 'Right answer, arrives in four years.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 8;
          react(s, { approval: 1, factions: { labor: 6, urban: 5, business: 3, youth: 5 } });
        },
        effects: { 'society.housingSupply': 90_000 },
        duration: 24,
      },
      {
        label: 'Planning liberalisation',
        detail: 'Cheap and effective over time. Existing homeowners revolt.',
        apply: (s) => react(s, { approval: -4, capital: 14, factions: { youth: 10, business: 8, seniors: -10, rural: -5 } }),
        effects: { 'society.housingSupply': 70_000, 'economy.housingCostPressure': -0.3 },
        duration: 24,
      },
    ],
  },
  {
    id: 'teacherStrike',
    title: 'Teachers have voted to strike',
    category: 'Society',
    tone: 'warn',
    weight: (s) => (s.society.studentTeacherRatio > 19 || s.fiscal.departments.education.program < s.fiscal.departments.education.baseProgram * 0.95 ? 12 : 2),
    cooldown: 12,
    text: 'Pay has fallen behind inflation for three years and class sizes are up. Schools will close for at least a week.',
    lesson: 'Teacher retention determines education quality more than almost any programme. Losing experienced teachers is quick; replacing them takes four years.',
    choices: [
      {
        label: 'Settle with a pay award',
        detail: 'Permanent cost. Retention improves.',
        apply: (s) => {
          s.fiscal.departments.education.program *= 1.06;
          react(s, { approval: 3, factions: { labor: 10, progressive: 6, youth: 4, business: -4, conservative: -5 } });
        },
        effects: { 'society.educationQuality': 0.25 },
        duration: 20,
      },
      {
        label: 'Hold firm',
        detail: 'Saves money. Attrition rises and quality falls slowly.',
        apply: (s) => {
          s.workforce.teacher.active *= 0.975;
          react(s, { approval: -4, factions: { conservative: 5, business: 5, labor: -12, progressive: -7 }, unrest: 4 });
        },
      },
    ],
  },
  {
    id: 'corruptionScandal',
    title: 'Corruption allegations reach your administration',
    category: 'Governance',
    tone: 'bad',
    weight: (s) => (s.pressures.corruption > s.baseline.corruption * 1.1 ? 14 : 4),
    cooldown: 10,
    text: 'A procurement contract has been traced to a company owned by a minister\'s family. The paperwork is being examined by journalists rather than by anyone in government.',
    lesson: 'Institutional integrity is load-bearing. Corruption degrades procurement, enforcement and tax compliance simultaneously, and it compounds.',
    choices: [
      {
        label: 'Refer for independent prosecution',
        detail: 'Painful now, protects the institution.',
        apply: (s) => {
          s.pressures.corruption = Math.max(2, s.pressures.corruption - 3.5);
          s.politics.scandalPressure += 12;
          react(s, { approval: -3, capital: 8, factions: { civilLiberties: 9, moderate: 8, progressive: 6, business: 4 } });
        },
        effects: { 'politics.corruptionEnforcement': 0.35, 'politics.transparency': 0.2 },
        duration: 16,
      },
      {
        label: 'Internal review',
        detail: 'Contains the story briefly. Nobody believes it.',
        apply: (s) => {
          s.politics.scandalPressure += 20;
          s.pressures.corruption += 1.5;
          react(s, { approval: -6, factions: { moderate: -8, civilLiberties: -9, progressive: -5 } });
        },
      },
      {
        label: 'Dismiss the minister, no inquiry',
        detail: 'Fast. The underlying practice continues.',
        apply: (s) => {
          s.politics.scandalPressure += 6;
          react(s, { approval: -1, factions: { moderate: 2, conservative: -2 } });
        },
      },
    ],
  },
  {
    id: 'protestMovement',
    title: 'A mass protest movement has formed',
    category: 'Governance',
    tone: 'warn',
    weight: (s) => (s.society.unrest > 35 ? 14 : 0),
    cooldown: 8,
    text: 'Hundreds of thousands are on the streets across a dozen cities. The organisers are diffuse and the demands are broad. Most demonstrations have been peaceful; a minority have not.',
    lesson: 'How a state responds to protest determines whether it grows. Repression reliably escalates; engagement usually defuses, at the cost of appearing weak.',
    choices: [
      {
        label: 'Engage the organisers publicly',
        detail: 'Defuses over weeks. Reads as capitulation to your opponents.',
        apply: (s) => {
          s.society.unrest *= 0.72;
          react(s, { approval: -1, capital: 6, factions: { progressive: 8, youth: 8, urban: 5, conservative: -7, lawEnforcement: -4 } });
        },
        effects: { 'society.socialCohesion': 0.2, 'politics.transparency': 0.15 },
        duration: 8,
      },
      {
        label: 'Firm policing of demonstrations',
        detail: 'Restores order on camera. Escalates underneath.',
        apply: (s) => {
          s.society.unrest *= 1.18;
          react(s, { approval: 2, factions: { conservative: 9, lawEnforcement: 8, seniors: 5, progressive: -10, civilLiberties: -12, youth: -8 } });
        },
        effects: { 'policing.legitimacyRisk': 0.4, 'society.civilLiberties': -0.25 },
        duration: 10,
      },
      {
        label: 'Concede a headline demand',
        detail: 'Ends it quickly. Sets a precedent about how to get your attention.',
        apply: (s) => {
          s.society.unrest *= 0.55;
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 6;
          react(s, { approval: 3, capital: 12, factions: { progressive: 7, youth: 7, labor: 5, business: -6, conservative: -6 } });
        },
      },
    ],
  },
  {
    id: 'pandemic',
    title: 'A novel respiratory virus is spreading',
    category: 'Health',
    tone: 'bad',
    weight: (s) => 3,
    cooldown: 40,
    severityScaled: true,
    text: 'Case numbers are doubling weekly in two cities. The clinical picture is uncertain. Every option looks excessive until it looks insufficient.',
    lesson: 'Acting early under uncertainty is cheaper than acting late under certainty, and it is always harder to justify at the time because the counterfactual never becomes visible.',
    choices: [
      {
        label: 'Early restrictions and testing surge',
        detail: 'Economic cost now, much smaller health and economic cost later.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 12;
          s.economy.cycleVelocity -= 0.1;
          s.society.lifeExpectancy -= 0.08;
          react(s, { approval: -4, capital: 10, factions: { seniors: 8, progressive: 5, business: -9, conservative: -7 } });
        },
        effects: { 'society.publicHealth': 0.4 },
        duration: 8,
      },
      {
        label: 'Wait for more data',
        detail: 'Avoids acting on uncertainty. The cost arrives compounded.',
        apply: (s) => {
          s.society.lifeExpectancy -= 0.42;
          s.economy.cycleVelocity -= 0.19;
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 22;
          react(s, { approval: -9, factions: { seniors: -12, moderate: -7, business: -4 } });
        },
      },
      {
        label: 'Protect the vulnerable only',
        detail: 'A middle path that has historically been difficult to execute.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 7;
          s.society.lifeExpectancy -= 0.22;
          s.economy.cycleVelocity -= 0.05;
          react(s, { approval: -2, factions: { business: 4, conservative: 3, seniors: -5 } });
        },
      },
    ],
  },
  {
    id: 'brainDrain',
    title: 'Skilled emigration is accelerating',
    category: 'Economy',
    tone: 'warn',
    weight: (s) => (s.economy.gdpGrowth < 0.8 || s.fiscal.taxRates.personalIncome > 28 ? 9 : 0),
    cooldown: 14,
    text: 'Departures of doctors, engineers and researchers have risen 40% in a year. Exit surveys cite pay, taxes and the general sense that things are getting worse.',
    lesson: 'Skilled people are mobile. Tax and public service quality both feed the decision, and the loss compounds because it removes exactly the people who would have trained the next cohort.',
    choices: [
      {
        label: 'Targeted retention package',
        detail: 'Expensive and effective for the specific professions.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 4.5;
          react(s, { approval: 0, factions: { business: 5, moderate: 4, labor: -3 } });
        },
        effects: { 'economy.productivity': 0.25 },
        duration: 16,
      },
      {
        label: 'Recruit internationally to replace them',
        detail: 'Faster and cheaper. Politically harder.',
        apply: (s) => react(s, { approval: -2, capital: 6, factions: { business: 8, immigrantComm: 6, conservative: -7, rural: -4 } }),
        effects: { 'immigration.skilledPreference': 0.4, 'immigration.credentialRecognition': 0.3 },
        duration: 16,
      },
      {
        label: 'Accept it',
        detail: 'No cost now. Productivity erodes.',
        apply: (s) => {
          s.economy.productivityIndex *= 0.994;
          react(s, { approval: -1, factions: {} });
        },
      },
    ],
  },
  {
    id: 'whistleblower',
    title: 'A whistleblower has published internal forecasts',
    category: 'Governance',
    tone: 'warn',
    weight: (s) => (s.politics.approval < 45 ? 8 : 4),
    cooldown: 12,
    text: 'Internal analysis showing that a flagship programme is underperforming its published targets has been leaked to the press, along with the note recommending it be revised.',
    lesson: 'Transparency is uncomfortable and it is also the mechanism by which governments find out they are wrong in time to do something about it.',
    choices: [
      {
        label: 'Publish everything and revise the programme',
        detail: 'Short-term humiliation, better policy.',
        apply: (s) => react(s, { approval: -4, factions: { moderate: 6, civilLiberties: 7, progressive: 3, business: 3 } }),
        effects: { 'politics.transparency': 0.3, 'fiscal.procurementEfficiency': 0.2 },
        duration: 16,
      },
      {
        label: 'Prosecute the leak',
        detail: 'Deters future disclosure, including the useful kind.',
        apply: (s) => {
          s.society.civilLiberties -= 4;
          react(s, { approval: -2, factions: { lawEnforcement: 5, conservative: 3, civilLiberties: -13, progressive: -7, moderate: -4 } });
        },
      },
    ],
  },
  {
    id: 'wageGrowthStall',
    title: 'Median wages have stagnated for three years',
    category: 'Economy',
    tone: 'warn',
    weight: (s) => (s.economy.medianIncome / s.baseline.medianIncome < 1.02 && s.meta.turn > 12 ? 12 : 0),
    cooldown: 12,
    text: 'Output has grown; the median household has not felt it. The gap between aggregate statistics and lived experience is now the dominant political story.',
    lesson: 'Aggregate growth and median experience can diverge for a long time. Governments that cite the aggregate at people experiencing the median tend to lose.',
    choices: [
      {
        label: 'Raise the wage floor',
        detail: 'Direct effect at the bottom. Business objects.',
        apply: (s) => react(s, { approval: 4, capital: 8, factions: { labor: 10, progressive: 7, business: -9 } }),
        effects: { 'economy.wageFloorPressure': 0.5 },
        duration: 20,
      },
      {
        label: 'Expand tax credits for low earners',
        detail: 'Costly, well-targeted, less visible.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 3;
          react(s, { approval: 2, factions: { labor: 6, moderate: 5, progressive: 4 } });
        },
        effects: { 'society.povertyRelief': 0.4 },
        duration: 20,
      },
      {
        label: 'Focus on productivity instead',
        detail: 'The long-run answer. Nothing visible this term.',
        apply: (s) => react(s, { approval: -3, factions: { business: 6, moderate: 2, labor: -5 } }),
        effects: { 'economy.productivity': 0.35, 'economy.jobTrainingCapacity': 0.2 },
        duration: 24,
      },
    ],
  },
  {
    id: 'droughtHarvest',
    title: 'Severe drought hits agricultural regions',
    category: 'Disaster',
    tone: 'bad',
    weight: (s) => 5 + Math.max(0, (s.environment.co2PerCapita - 9) * 1.2),
    cooldown: 12,
    severityScaled: true,
    text: 'A third consecutive dry season has halved yields in the main growing regions. Food prices are climbing and rural incomes are collapsing.',
    lesson: 'Climate impacts arrive as concentrated regional shocks, not as a smooth global average. The politics are regional too.',
    choices: [
      {
        label: 'Emergency support and water infrastructure',
        detail: 'Expensive, addresses the recurrence.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 7;
          react(s, { approval: 2, factions: { rural: 11, moderate: 4 } });
        },
        effects: { 'environment.disasterResilience': 0.3, 'environment.waterQuality': 0.2 },
        duration: 16,
      },
      {
        label: 'Income support only',
        detail: 'Cheaper. The next drought costs the same again.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 2.5;
          s.economy.inflation += 0.4;
          react(s, { approval: -1, factions: { rural: 4 } });
        },
      },
      {
        label: 'Open agricultural imports',
        detail: 'Holds food prices down. Domestic producers are furious.',
        apply: (s) => {
          s.economy.inflation -= 0.3;
          react(s, { approval: 1, factions: { urban: 5, business: 4, rural: -12 } });
        },
      },
    ],
  },
  {
    id: 'fraudEpidemic',
    title: 'Organised fraud losses have doubled',
    category: 'Crime',
    tone: 'bad',
    weight: (s) => 6 + Math.max(0, (s.crime.fraud.rate / s.baseline.crime.fraud.rate - 1) * 20),
    cooldown: 12,
    text: 'Losses to investment and impersonation fraud now exceed all recorded property crime combined. Almost none of it is investigated. Victims report being told it is a civil matter.',
    lesson: 'Fraud is the largest-volume acquisitive crime in most modern economies and receives a small fraction of enforcement resource. This is a resourcing choice, not a natural fact.',
    choices: [
      {
        label: 'Build a national fraud investigation capability',
        detail: 'Expensive to staff. The only thing that works.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 3.6;
          react(s, { approval: 3, factions: { seniors: 8, business: 6, moderate: 6 } });
        },
        effects: { 'policing.financialCrimeCapacity': 0.55, 'policing.cyberCapacity': 0.25 },
        duration: 20,
      },
      {
        label: 'Require banks to reimburse victims',
        detail: 'Shifts the cost to institutions, who then build prevention.',
        apply: (s) => react(s, { approval: 4, capital: 8, factions: { seniors: 9, moderate: 5, business: -10 } }),
        effects: { 'policing.financialCrimeCapacity': 0.2, 'economy.regulationBurden': 0.2 },
        duration: 20,
      },
      {
        label: 'Public awareness campaign',
        detail: 'Cheap. Places responsibility on victims, and works poorly.',
        apply: (s) => {
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 0.3;
          react(s, { approval: -1, factions: { seniors: -4 } });
        },
      },
    ],
  },
  {
    id: 'globalCrisis',
    title: 'Conflict abroad displaces millions',
    category: 'Immigration',
    tone: 'warn',
    weight: () => 6,
    cooldown: 16,
    text: 'A war in a neighbouring region has displaced several million people. International partners are requesting commitments on resettlement, and arrivals will rise regardless of what you commit to.',
    lesson: 'Push factors are exogenous. You control your processing capacity and your reception conditions, not whether people move.',
    choices: [
      {
        label: 'Commit to a substantial resettlement quota',
        detail: 'Orderly arrival instead of chaotic arrival. Costly and divisive.',
        apply: (s) => {
          s.immigration.globalPushFactor += 0.18;
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 3.2;
          react(s, { approval: -3, capital: 12, factions: { progressive: 10, religious: 7, immigrantComm: 9, conservative: -10, rural: -7 } });
        },
        effects: { 'immigration.refugeeAdmissions': 90_000, 'immigration.integrationSupport': 0.25 },
        duration: 20,
      },
      {
        label: 'Fund support in the region instead',
        detail: 'Cheaper per person and genuinely useful. Arrivals still rise.',
        apply: (s) => {
          s.immigration.globalPushFactor += 0.24;
          s.pendingSetupCosts = (s.pendingSetupCosts ?? 0) + 2.4;
          react(s, { approval: 1, factions: { moderate: 5, conservative: 3, progressive: -3 } });
        },
      },
      {
        label: 'Decline to participate',
        detail: 'No cost, no commitment, and no influence over what happens next.',
        apply: (s) => {
          s.immigration.globalPushFactor += 0.3;
          react(s, { approval: 2, factions: { conservative: 8, rural: 5, progressive: -8, immigrantComm: -7, religious: -5 } });
        },
      },
    ],
  },
  {
    id: 'hospitalCrisis',
    title: 'Emergency departments are in crisis',
    category: 'Health',
    tone: 'bad',
    weight: (s) => (s.society.healthcareAccess < 0.78 || s.fiscal.departments.health.program < s.fiscal.departments.health.baseProgram * 0.96 ? 13 : 2),
    cooldown: 10,
    text: 'Waiting times have reached record levels and staff are resigning faster than they can be replaced. Several trusts have declared critical incidents.',
    lesson: 'Health systems fail at the margin first. Once staff start leaving, the shortfall accelerates, because the remaining workload lands on the people who stayed.',
    choices: [
      {
        label: 'Emergency funding and retention bonuses',
        detail: 'Expensive, stops the bleeding.',
        apply: (s) => {
          s.fiscal.departments.health.program *= 1.05;
          react(s, { approval: 3, factions: { seniors: 9, labor: 7, moderate: 5, conservative: -4 } });
        },
      },
      {
        label: 'Recruit clinicians internationally',
        detail: 'Fast and cheap. Politically awkward, and takes staff from elsewhere.',
        apply: (s) => react(s, { approval: 1, capital: 6, factions: { seniors: 5, business: 4, immigrantComm: 5, conservative: -6 } }),
        effects: { 'immigration.credentialRecognition': 0.4, 'immigration.skilledPreference': 0.3 },
        duration: 16,
      },
      {
        label: 'Efficiency review',
        detail: 'Costs nothing. Changes nothing.',
        apply: (s) => react(s, { approval: -5, factions: { seniors: -8, labor: -6, moderate: -4 } }),
      },
    ],
  },
];

export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
