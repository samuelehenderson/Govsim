# Astoria

A government simulator about policy, evidence and consequence.

You run the Republic of Astoria — 42 million people, a modest deficit, overcrowded
prisons, an asylum backlog and rising cybercrime — for up to twelve years. You set
policy across crime, justice, immigration, the economy, housing, health, education
and the environment; you hire the workforce that has to deliver it; you pay for all
of it out of a budget that does not stretch; and every four years the electorate
decides whether you continue.

It is built to be played and to be learned from. Every number is clickable and will
tell you what moved it and by how much.

## Running it

No build step and no dependencies. Serve the folder and open it:

```bash
python3 -m http.server 8000     # or: npm run serve
# then open http://localhost:8000
```

A server is needed because the game uses ES modules, which browsers refuse to load
over `file://`.

```bash
npm test                        # 51 engine and content tests, no dependencies
npm run test:browser            # optional UI smoke test, needs Playwright
```

## What is actually being simulated

**Eighteen offence types, each with its own causes.** Homicide, assault, robbery,
sexual assault, domestic violence, gang violence, burglary, theft, vehicle theft,
arson, drug trafficking, drug possession, fraud, cybercrime, organised crime, public
corruption, impaired driving and human trafficking. Each moves toward its own
equilibrium determined by its own weighted combination of about thirty drivers.

This is the point of the whole design: patrol officers cut street robbery and do
nothing for wire fraud. Forensic accountants cut fraud. Addiction treatment cuts drug
offences *and* the burglary that funds dependence. Cyber analysts are the only thing
that moves cybercrime. Court backlog weakens deterrence across everything, because a
charge that resolves in three years deters nobody.

**A justice pipeline that can bottleneck anywhere.** Offences become reports, reports
become clearances, clearances become prosecutions, prosecutions become custody, and
custody becomes release and reoffending, which feeds back into offences. Raise
clearance without raising court capacity and you build a backlog rather than a
deterrent. Prison beds you cannot staff are not beds.

**Immigration modelled through evidenced channels only.** The model applies *no*
direct offending-propensity effect to migrants, because the weight of research does
not support one. Immigration reaches crime through population change, labour supply,
and — most importantly — enforcement posture: interior enforcement measurably
suppresses crime reporting among immigrant communities, which lowers clearance and
makes trafficking harder to detect. Meanwhile public *belief* about migration and
crime tracks political messaging rather than the statistics, and the two can diverge
sharply on screen. That divergence is the lesson.

**A workforce with lags and attrition.** Thirty-three roles, each with a training
period, an attrition rate and a permanent salary cost. Authorising 5,000 detectives
buys you nothing for a year. Departments backfill most leavers automatically out of
their programme budgets, so cutting a budget quietly drains headcount for years
afterwards without anyone deciding to cut staff.

**A budget that constrains everything.** Revenue is base × rate × compliance, with a
behavioural response — so raising a rate raises less than the arithmetic suggests.
Deficits accumulate into debt, debt raises borrowing costs, and interest crowds out
the programmes the borrowing was for.

**Thirteen factions who each care about different things.** Approval is their
turnout-weighted average. Older voters turn out more reliably than young ones, which
changes which policies are electorally rational. A genuinely good term can lose an
election because the coalition that elected you cared about four numbers and you
improved the other twenty.

## What it is trying to teach

- **Certainty beats severity.** The odds of being caught deter far more reliably than
  the length of the sentence. Detectives and community trust outperform prison building.
- **Recorded crime is not crime.** Build trust and reporting rises, so the recorded
  figures can climb while victimisation falls. The game shows both numbers side by side
  and tells you when they diverge.
- **Everything has a lag.** The interventions with the largest effects mostly pay out
  after the next election. That is the central tension of the job, not a personal failing.
- **Capacity is a chain.** Find the current constraint instead of funding whichever
  part is most politically visible.
- **Every option costs something.** No policy in the catalogue is strictly dominant.
  Each carries an evidence note describing what the research supports and a trade-off
  note describing the cost its advocates tend to leave out.

The **Understanding the model** screen is generated from the same data the simulation
runs on: every lever, every crime driver with its current value, every offence's weight
table, every faction's priorities, and an index of every evidence note. It cannot drift
out of sync with what the game actually does.

## Scenarios

| Scenario | The problem |
| --- | --- |
| **Open government** | No objectives. Best for learning the systems. |
| **The crime wave** | Violence up 40%, entrenched armed groups, an underfunded court system. Enforcement alone measurably fails; the model is tested on this. |
| **The inheritance** | Debt at 118% of GDP. Cutting works fiscally and costs you the election. |
| **Arrivals** | A million-case asylum backlog and an electorate that has lost patience. The effective moves are cheap and unglamorous. |
| **The overdose emergency** | Deaths tripled, treatment capacity at 18%. The best-evidenced responses are the ones your voters most dislike. |

**Study mode** switches off random events, so the only thing that changes between
quarters is the consequence of your own decisions. It is much easier to learn from and
a dishonest model of governing — both of which are worth knowing.

## How a quarter is simulated

```
workforce → levers → pressures → drivers → crime → justice
         → immigration → economy → society → budget → politics
```

Order matters. Crime runs before justice because courts process what police cleared.
Immigration runs before the economy because labour supply feeds growth. Politics runs
last because it judges everything else. A few modules deliberately read the previous
quarter's values — those one-quarter lags are realistic and stop the model chasing its
own tail within a turn.

## Code layout

```
index.html              entry point
assets/styles.css       all styling
src/core/               state, levers, metrics, player actions
src/data/               policies, crime types, personnel, events, scenarios
src/engine/             the simulation, one module per domain
src/ui/                 views, charts, modals — no framework
tests/                  engine and content tests
```

Two ideas carry most of the architecture:

**Levers.** Policies never touch state directly. They contribute to named levers, the
levers are summed once per turn with attribution, and engine modules read the totals.
Effects compose instead of overwriting, every contribution is traceable to its source,
and a test asserts that every lever content references exists *and* that every
registered lever is actually read by an engine module — so a policy can never silently
do nothing.

**Two reference points.** `baseline` is a neutral Astoria, used for the driver maths, so
a scenario starting mid-crisis produces genuine upward pressure rather than redefining
"bad" as "normal". `inherited` is the country you were handed, used for scoring and for
every "change since you took office" figure, so you are judged against what you actually
walked into.

## Tests

`npm test` runs 51 tests. They fall into two groups.

Content integrity: every policy effect targets a lever that exists, every registered
lever is read by the engine, every crime driver is computed, every faction has
priorities and an electoral weight, every event choice applies without throwing.

Behaviour: the game's directional claims. Detectives raise clearance. Patrol cuts
robbery, raises recorded drug possession, and barely touches cybercrime. Financial
investigators cut fraud where patrol does not. Mandatory minimums fill prisons without
materially cutting crime. Trust-building raises recorded domestic violence while true
incidence falls. Interior enforcement raises removals *and* raises actual trafficking
while suppressing its reporting. Asylum officers clear a backlog that a raised quota
alone does not touch. Tax auditors improve the deficit. Policies do nothing during their
lag. An evidence-led strategy solves the crime wave and an enforcement-only one does not.

If any of those stop being true, the game is teaching something false, which matters
more here than a crash would.

## Honest limitations

This is a model, which means it is an argument about how the world works rather than a
description of it. The numbers are plausible rather than fitted to any real country.
Effect sizes are compressed so that a decision is visible within a playable term.
Where a policy's `note` field flags a contested empirical question, that is the model
taking a defensible position, not reporting a settled fact — the drug interdiction
coefficient is the clearest example and is documented as such in the code.

The evidence notes are three-sentence summaries and no summary of that length is
complete. Treat them as a starting point for thinking, not as citations.
