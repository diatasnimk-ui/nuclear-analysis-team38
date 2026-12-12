# How does isotope lifetime affect nuclear safety and power production?

Five-country study (China, France, South Korea, Russia, USA) built from 14 IAEA PRIS exports and the IAEA Live Chart of Nuclides. Findings are published as a Flask dashboard, a guided demo and a written report.

## Answer in brief

| Question | Finding |
|---|---|
| Does half-life affect safety? | Yes, **indirectly**: it sets when each isotope matters (hours: xenon-135, weeks: iodine-131, centuries: Cs-137 and Sr-90, millennia: Pu-239, Tc-99, I-129) |
| Does it affect power production? | Through poisons and fuel burn-up, not through a direct country-level link |
| Do the five countries show a link in the data? | No independent link is significant at n = 5 (smallest possible p = 0.017) |
| What is significant? | Fleet age vs lifetime output, but that is built in: output simply accumulates with years |
| What differs clearly? | Burn-up differs by technology and by country, even among light-water reactors |

## Project at a glance

```mermaid
flowchart LR
  subgraph P1[Phase 1: baselines]
    A[14 PRIS exports] --> B[fleet.csv and<br/>phase_1_baseline.csv]
  end
  subgraph P2[Phase 2: harmonise]
    B --> C[keep fields filled<br/>for all 5 countries]
    C --> D[(SQLite)]
  end
  subgraph P3[Phase 3: isotopes]
    D --> E[isotope map per unit<br/>assumed flag]
    F[IAEA half-lives<br/>and fission yields] --> E
  end
  subgraph P4[Phase 4: links]
    E --> G{measurable?<br/>coverage, variation,<br/>not circular}
    G -->|fail| X[documented exclusion]
    G -->|pass| H[exact Spearman tests]
  end
  subgraph P5[Phase 5: presentation]
    H --> I[Flask + matplotlib + Chart.js]
    D --> I
    I --> J[explorer]
    I --> K[2-minute demo]
    I --> L[report]
  end
```

## Question and factors

The question is answered by comparing four candidate factors against two outcomes, using only fields that exist for all five countries.

```mermaid
flowchart LR
  T[Reactor technology] --> B[Burn-up] --> I[Isotope inventory] --> P[Power production] --> A[Fleet age] --> T
```

| Factor | Why it was a candidate | Result |
|---|---|---|
| Fleet age | older fleets accumulate more output and isotopes | significant but built in |
| Load factor | measures real output once age is divided out | similar across countries (67-77%) |
| Burn-up | sets how many fission products build up per tonne | differs by technology and country |
| Reactor technology | decides which isotopes appear | minority designs drive the differences |

## Decision log

| # | Decision | Why | How it was done |
|---|---|---|---|
| 1 | Analyse **country by country first**, then pick one common timeline | avoids measuring who started earliest instead of real differences | all 14 files merged into `fleet.csv` and `phase_1_baseline.csv`; each member ran the script separately, results merged to confirm it runs cleanly |
| 2 | Work **phase by phase** | keeps development organised, each phase has a gate | see phase table below |
| 3 | Every program is **tested by at least two members** | checks logic, accuracy and catches bugs one person misses | peer test before a phase closes |
| 4 | **Harmonise**: keep only fields filled for all five countries | anything compared later must pass the all-five test; gaps are documented | one clean table plus supporting tables |
| 5 | Store in **SQLite**, present via **Flask** | non-technical readers can explore without running code | pandas output to one SQLite file; Flask draws charts |
| 6 | Map isotopes per country **before** choosing linking factors | avoids picking factors that cannot be measured for all five | Python algorithm then runs the analysis |

## Phases

| Phase | Scope | Gate | Status |
|---|---|---|---|
| 1. Baselines and timelines | fleet baseline, first construction and grid dates, world time series; lead runs, teammates write narratives | two-member peer test | done |
| 2. Harmonisation | combine 14 files, keep fields filled for all five, write gap documentation, choose common timeline, create SQLite | every later comparison passes the all-five test | done: 19 of 29 design characteristics kept |
| 3. Isotope mapping | step-by-step verifier per country, two members verify each, store with `assumed` flag | two outputs agree, or disagreements are logged | done: reviewed per-reactor exports used for the dashboard |
| 4. Linking factors | measurability test on age, load factor, burn-up, technology; drop failures and circular links; test the rest | peer-tested code and documented exclusions | code done, **teammate sign-off pending** |
| 5. Analysis and presentation | Flask reads SQLite, matplotlib and Chart.js draw, full report | a non-technical reader can follow it without running code | done: explorer, demo and report |

## What the project produced

| Output | Where | What it shows |
|---|---|---|
| Country explorer | `/` | 3D reactor models, isotopes by half-life band, 8 interactive graphs per country |
| 2-minute demo | `/demo` | why isotopes are unstable, which are most problematic, why they are used, the safety link |
| Final report | `/report` | fleets, lifetimes, links explorer (dropdown graph beside cycle diagram), safety evidence |
| Standalone report | `/report/download` | one HTML file, no code or server needed |

## Data and gaps

| Item | Handling |
|---|---|
| 14 PRIS exports | 3 used for the country table, 6 as context, 1 duplicate dropped, 4 excluded (non-electric files cover only 2 countries, capacity revisions are empty) |
| Fuel enrichment | not published for France, USA, Russia, so it cannot be compared |
| Reactor-specific isotope values | used where found; otherwise flagged trend-based estimates, never presented as measurements |
| Isotope amounts | from the inventory model, a screening model with no decay chains |

## Run it

```bash
pip install -r requirements.txt
python app.py              # http://127.0.0.1:5001
python -m pytest tests     # 10 tests
```
