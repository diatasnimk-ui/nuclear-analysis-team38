# Design notes

## 1. Goal

One harmonized dataset for five countries (China, France, Korea, Russia, USA), keeping only what exists for **all five**, feeding the IAEA isotope link, SQLite, Flask and HTML.

```mermaid
flowchart TD
  R[14 PRIS exports] --> P{one parser per layout}
  P --> F1[flat tables]
  P --> F2[long, header row 3]
  P --> F3[3-row-header matrices]
  P --> F4[861-column design file]
  F1 & F2 & F3 & F4 --> AUD[audit: all 5 countries present?]
  AUD -->|yes| CORE[country_core, 26 fields]
  AUD -->|no| EXC[excluded, logged]
  AUD --> CTX[context tables]
```

## 2. Harmonization rule

| Level | Rule | Rejected |
|---|---|---|
| File | all five countries present | #11, #12 (only China, Russia) |
| Column | non-null for all five | Type, Status, Model, Operator, Supplier, Shutdown Date |
| Design characteristic | at least 50% of reporting units report it in every country | fuel enrichment (France, USA, Russia publish 0-3%) |
| Final table | `assert core.notna().all().all()` | - |

19 of 29 design characteristics survive.

## 3. What the audit found

| # | Dataset | Key | Result |
|---|---|---|---|
| 0, 1 | world capacity by status | Year | #0 dropped (exact duplicate), #1 context |
| 2 | reactor design (861 columns) | Unit | kept via name-to-country map |
| 3, 6, 7, 8, 9, 13 | world lifetime, generation, age, performance, non-electric by year | Year / Age | context tables |
| 4 | **country fleet** | Country | **kept** (4 of 11 columns populated) |
| 5 | capacity revisions | Year | dropped, nothing populated |
| 10 | **country first units** | Country | **kept** (5 of 11 columns populated) |
| 11, 12 | non-electric applications | Country | excluded, only 2 of 5 countries |

## 4. Metric decisions

| Topic | Finding | Decision |
|---|---|---|
| TWh per GW | cumulative, so it tracks age (USA 293, China 84; mean age 44.5 vs 12.5 y) | kept, plus `implied_load_factor` which removes age |
| Load factor | China 77%, Korea 76%, USA 75%, Russia 69%, France 67% | shown beside TWh per GW |
| Mean age | PRIS `Age` is a sum of reactor-years | divide by reactor count |
| `data (4)` vs `data (10)` | current fleet vs all-status; mixing would be wrong | stored under different names |
| Operating experience | text such as "981 years 9 months" | parsed to years |
| Burn-up | design file has no status column | median across reporting units |
| Unmapped units | CRIMEA-1, SINPO-1, SN-1, SN-2 | reported as unmapped, not guessed |

## 5. Open checks

| Check | Why |
|---|---|
| China first-unit dates (1972 / 1977) | look like a Taiwan unit; verify against PRIS before quoting |
| IAEA live path | written from the API guide; the offline fallback path is tested end to end |
| Fission-yield parser | column names of `cumulative_fy` not in the docs, so it matches "yield"/"cfy" and rejects values more than 5x from the standard |

## 6. IAEA link (`iaea_client.py`)

```mermaid
flowchart LR
  Q[number needed] --> L{live API}
  L -->|ok| V[value + source: iaea_live]
  L -->|fail| C{30-day cache}
  C -->|hit| V2[source: cache]
  C -->|miss| FB[built-in table, source: fallback]
```

| Rule | Detail |
|---|---|
| Endpoint | `nds.iaea.org/relnsd/v1/data?fields=<group>&nuclides=<135xe or all>` |
| Header | browser-like `User-Agent` is required, otherwise 403 |
| `nuclides=all` | only for `ground_states`; other groups take one nuclide per request |
| Fission yields | `fields=cumulative_fy&parents=235u&products=137cs` |
| Offline | after one failure, live calls are skipped for 5 minutes |

## 7. Isotope model (`isotope_model.py`)

| Quantity | Formula |
|---|---|
| Thermal energy | `E = lifetime electric energy / 0.33` |
| Fissions | `F = E / 200 MeV` |
| Atoms | `N = y R (1 - e^(-lambda T)) / lambda`, activity `A = lambda N` |
| Fleet accumulated | `R = F / mean age`, `T = mean age`, nothing removed (upper bound) |
| Operating cores | `R` from present power, fuel spends `burnup / 38 MW/t` |
| Per tonne | `burnup x 8.64e10 J / 200 MeV`, then decay-cooled |

Tracked: Kr-85, Sr-90, Zr-93, Mo-99, Tc-99, I-129, I-131, Xe-135, Cs-135, Cs-137, Ba-140. Screening numbers only: no decay chains, one U-235 thermal yield set, constant power history, operating units only. Checks: Cs-137 about 1.3 kg per tonne at 36 GWd/t.

## 8. SQLite (`data/nuclear.db`)

| Group | Tables |
|---|---|
| Core | `country_core`, `country_design_summary`, `reactor_design_units`, `reactor_design_long`, `unit_country_map` |
| Audit | `dataset_audit`, `column_audit`, `harmonization_decisions`, `coverage_matrix`, `design_char_coverage` |
| World context | `ctx_world_*`, `ctx_nonelectric_*` |
| IAEA and model | `iaea_isotopes`, `model_country_summary`, `model_fleet_inventory`, `model_per_tonne_fuel`, `model_cooling_curves` |
| Phases 3-4 | `isomap_*`, `link_*` |

## 9. Front end

| Decision | Reason |
|---|---|
| One colour per country (Okabe-Ito), half-life as lightness | colour-blind safe, consistent across pages |
| Chart.js for all graphs, bundled | hover, click-through, zoom, works offline |
| three.js 3D models on the explorer | rotatable, hover names, no network |
| Report built from SQLite at request time | numbers always match the data |
| Table names from URLs checked against the real table list | no SQL injection |
| Matplotlib on `Agg`, PNGs cached, figures closed | headless and leak-free |

## 10. Pages

```mermaid
flowchart LR
  H["/ explorer"] --- D["/demo"] --- R["/report"]
  H --- A["/analysis"]
  H --- AT["/atlas (embed)"]
```
