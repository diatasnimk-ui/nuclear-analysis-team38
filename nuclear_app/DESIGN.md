# Design notes: from the Phase 1 country comparison to one harmonized dataset

## 1. What "point 1" asks for, in one sentence
Read all 14 IAEA PRIS exports with pandas, keep only the fields that exist for **all five countries**
(China, France, Korea, Russia, USA), discard the rest, and end up with **one harmonized dataset** that the
rest of the system (IAEA nuclide data, SQLite, Flask, HTML) can build on.

## 2. How the code you already have leads into it

### 2.1 `phase1_baseline.py` (lead-only, runs once)
This is the first, hand-made version of the harmonization. Its decisions:

| Decision | Why it makes sense | Limit |
|---|---|---|
| `FOCUS` list with the exact PRIS spellings (`'Korea, Republic of'`, `'Russian Federation'`) | Joins between exports only work on identical strings. | Names are hard-coded in 3 places (script, notebook, setup). Now in `config.py` only. |
| Take fleet totals from `data (4)` | It is the only file with reactors, lifetime GWh, MW and reactor-years **per country, current fleet**. | Chosen by hand after eyeballing, not tested. |
| Take dates from `data (10)` | Only file with construction / grid dates per country. | See 4.2: it is an *all-status* file, not a current-fleet file. |
| Take the time series from `data (1)` | Cleanest capacity-by-status series. | It is an exact duplicate of `data` (file 0). |
| Unit conversions MW->GW, GWh->TWh | Puts every metric on one comparable scale; the setup notebook asserts productivity lies in 10-400. | - |
| `Avg_age = Age / Number of reactors` | In PRIS exports `Age` is the *sum* of reactor-years, not a mean. Dividing is correct. | - |
| `Productivity = Lifetime_TWh / Capacity_GW` | A quick efficiency-like number. | See 4.1: it is cumulative, so it mostly measures age. |
| `assert len(baseline) == 5` | Fails loudly if a country is missing from a file. | Only checks row count, not null columns. |
| `.merge(..., on='Country')` (inner join) | Guarantees a row only survives if both files have the country: the *intersection* idea of point 1. | Applied to 2 files out of 14, silently. |

So the script already performs "keep what all five share" - but only for the two files someone chose by eye.
`harmonize.py` makes that rule **systematic and visible**: every file is parsed, tested against the five
countries, and the decision is stored in SQLite (`dataset_audit`, `harmonization_decisions`).

### 2.2 `phase1_analysis.ipynb` / `teammate_phase1_analysis.ipynb` (country-by-country comparison)
The two notebooks have identical code cells; only the title differs. Their design decisions:

* **One template, one edit.** A teammate changes `MY_COUNTRY` (Cell 3) and nothing else. This forces every
  country to be analysed with the same code, so differences between countries are in the data, not the method.
* **Three fixed views:** fleet profile (reactors / GW / age), a peer bar chart for one metric, and global context
  (world capacity with the Fukushima marker, with the country's share in the title). Each answers a different
  question: *how big, how does it rank, how does it sit in the world*.
* **Highlight vs grey bars** (`#d95f02` vs `#b8c4cc`): the country is always visible against its four peers.
* **Validation up front** (Cell 4): wrong country or metric name stops with the list of valid values.
* **Write-permission fallback:** writes to the shared folder, otherwise to the teammate's own Drive.
* **Narrative cell:** the key-figures table fills itself; people only write the interpretation.
* The **setup notebook** keeps `raw/` private and shares only `phase1_outputs/`, so teammates can only
  start from the harmonized CSVs, never from raw exports.

**The link to point 1:** the notebooks can only compare countries on columns that exist for every country.
Those columns are exactly the harmonized set. If the comparison ever needs a new metric, it must first pass the
all-five-countries test. The notebooks read two CSVs; the new system reads the same information from SQLite
(`country_core`), which is a superset (26 fields vs 9) and carries provenance.

## 3. What the audit found in the 14 files

| # | Dataset | Key | Layout | Result |
|---|---|---|---|---|
| 0 | world capacity by status | Year | long | Dropped: exact duplicate of #1 (only header text differs) |
| 1 | world capacity by status | Year | long | Context table |
| 2 | reactor design characteristics | Unit | **wide**: 861 reactors as columns, no country column | Kept (partial), via name->country map |
| 3 | world lifetime TWh / GW | Year | flat | Context table |
| 4 | **country fleet** | Country | flat | **Kept** (4 of 11 columns are populated) |
| 5 | capacity revisions | Year | flat | Dropped: nothing but Year is populated |
| 6 | world generation | Year | flat | Context table |
| 7 | age groups | Age group | flat | Context table |
| 8 | age single year | Age | flat | Context table |
| 9 | performance factors | Year | flat | Context table |
| 10 | **country first units** | Country | flat | **Kept** (5 of 11 columns are populated) |
| 11 | non-electric applications | Country | flat | **Excluded**: only 2 of 5 countries (China, Russia) |
| 12 | non-electric (GWh, MWth) | Country | 3-row-header matrix | **Excluded**: same reason |
| 13 | non-electric by year | Year | matrix | Context table |

Layouts you must handle: flat tables with a filter-text footer; long-format with the header on row 3; matrices
with three header rows, zero-width characters in labels and thousands separators written as `24 366` (narrow
no-break space); and the 861-column design file. `harmonize.py` has one parser per layout.

### The harmonization rule, precisely
1. A **file** is eligible for the country table only if all five countries are present (rejects #11, #12).
2. A **column** is kept only if it is non-null for all five (rejects `Type`, `Status`, `Model`, `Operator`,
   `Supplier`, `Shutdown Date`, ... which are empty in these exports).
3. A **design characteristic** (file 2) is kept only if at least 50 % of *reporting* units report it in *every*
   country. "Reporting units" excludes planned / never-built units whose every field is blank; counting them
   would punish a country for paperwork. 19 of 29 characteristics survive. Fuel enrichment does not: France,
   USA and Russia publish none (0-3 %). That is a real gap in the public data, not a bug.
4. The final `country_core` table is checked with `assert core.notna().all().all()`.

## 4. Things I found in the existing code / data that you should know

### 4.1 "Productivity" (TWh per GW) mostly measures age
`Lifetime_TWh / Capacity_GW` is cumulative. The USA scores 293 and China 84, but the USA's mean reactor age is
44.5 years and China's 12.5. The ordering of the five countries on this metric is the ordering of their ages.
I kept it (so old and new numbers match) and added `implied_load_factor = lifetime TWh / (GW x mean age x 8.766)`,
which removes age: China 77 %, Korea 76 %, USA 75 %, Russia 69 %, France 67 %. It is a proxy (it uses today's
capacity and mean age) but it compares like with like. The Fleet tab shows both side by side.

### 4.2 `data (10)` is an all-status file; `data (4)` is a current-fleet file
The filter text on #4 keeps units with non-zero operating capacity in the latest year; #10 includes shut-down
units. So `hist_net_mw` (#10) is larger than `capacity_mw` (#4) for every country (USA +20 GW, Russia +4.9 GW).
Mixing them in one ratio would be wrong; they are stored under different names. Consequence for the existing
script: "First construction year" is the first unit **ever built** (e.g. Russia 1951, an experimental unit), not
the first unit of today's fleet. The code comment says "earliest unit per country only", which is right, but a
reader of the table could misread it.

### 4.3 China's first-unit dates look like Taiwan's
`data (10)` reports China's first construction as 1972-06-02 and first grid connection as 1977-11-16, and the
file's filter says "CountryName is not Taiwan, China". Mainland China's first plant (Qinshan) started
construction in the mid-1980s, so these dates look like they belong to a Taiwan unit that was still grouped
under "China". The same file shows China's historic capacity 6.3 GW above its current fleet although mainland
China has no permanently shut reactors. **I could not prove this from the files alone** - please check this one
against PRIS before quoting China's 1972 / 5.46-year lead time. I did not change the numbers; they are kept as
exported.

### 4.4 Other points
* `Operating experience` is text (`"981 years 9 months"`, summed over units). Parsed to years in `hist_operating_experience_yrs`.
* The design file has no status column, so burnup is a median over reporting units of all statuses (fast
  breeders at 90-100 GWd/t and old gas reactors at 3 GWd/t are in the range). The median limits their effect.
* Taiwan units are kept apart from mainland China in the unit map.
* 4 units in the design file could not be assigned a country with confidence (CRIMEA-1, SINPO-1, SN-1, SN-2)
  and are reported as unmapped rather than guessed.

## 5. Linking to the IAEA Live Chart API (`iaea_client.py`)
`https://www-nds.iaea.org/relnsd/vcharthtml/VChartHTML.html` is the web chart; its data service is
`https://nds.iaea.org/relnsd/v1/data?fields=<group>&nuclides=<135xe|all>` (groups: `ground_states`, `levels`,
`gammas`, `decay_rads`, `cumulative_fy`, `independent_fy`, `bin_beta`). It returns CSV, which goes straight into
`pandas.read_csv`. Practical rules from the API guide, all implemented:

* a browser-like `User-Agent` header is required (otherwise HTTP 403);
* `nuclides=all` is only allowed for `ground_states`; every other group takes **one** nuclide per request;
* fission yields use `fields=cumulative_fy&parents=235u&products=137cs`.

Resolution order for every number: **live API -> 30-day disk cache -> built-in fallback table**. Each number
carries a `source` column (`iaea_live` / `cache` / `fallback`) that the dashboard shows. After one network failure
the client skips live calls for 5 minutes, so an offline laptop does not wait on 12 time-outs.

**Verification status:** my build environment cannot reach `nds.iaea.org`, so the live path is written from the
documented API but **not exercised against the real service**. The fallback path is tested end to end. Because the
exact column names of `cumulative_fy` are not in the documentation I could read, the yield parser looks for a
column containing "yield" (or `cfy`), picks the lowest incident energy, and rejects values that are not within a
factor of 5 of the standard value (after trying percent/fraction rescaling). If your first run shows
`fallback` in the badge, open the tooltip: it contains the exact error.

## 6. SQLite schema (`data/nuclear.db`, 24 tables)
| Group | Tables |
|---|---|
| Harmonized core | `country_core` (5 rows x 26 fields), `country_design_summary`, `reactor_design_units`, `reactor_design_long`, `unit_country_map` |
| Audit trail | `dataset_audit`, `column_audit`, `harmonization_decisions`, `coverage_matrix`, `design_char_coverage` |
| World context | `ctx_world_capacity_by_status`, `ctx_world_lifetime_by_year`, `ctx_world_generation_by_year`, `ctx_world_performance_by_year`, `ctx_world_age_groups`, `ctx_world_age_single_year`, `ctx_nonelectric_*` |
| IAEA + model | `iaea_isotopes`, `model_country_summary`, `model_fleet_inventory`, `model_per_tonne_fuel`, `model_cooling_curves` |

## 7. The isotope model (`isotope_model.py`)
For each country:

* thermal energy `E = lifetime electric energy / 0.33`; fissions `F = E / 200 MeV`
* fission-product atoms with production rate `R` over time `T`: `N = y R (1 - e^(-lambda T)) / lambda`, activity `A = lambda N`
  (`y` = cumulative yield, `lambda = ln2 / half-life`; both from the IAEA service)
* **fleet accumulated**: `R = F / mean age`, `T = mean age`, nothing removed (upper bound for long-lived isotopes)
* **in operating cores**: `R` from present power, with fuel spending `burnup / 38 MW/t` in the core
* **per tonne of fuel**: fissions per tHM = burnup x 8.64e10 J / 200 MeV, then decay-cooled

Sanity checks I ran: Cs-137 of about 1.3 kg per tonne at 36 GWd/t and 3-4e18 Bq in a large core are both in the
accepted range. Tracked isotopes: Kr-85, Sr-90, Zr-93, Mo-99, Tc-99, I-129, I-131, Xe-135, Cs-135, Cs-137, Ba-140.
Limits (also on the web page): no decay chains, one U-235 thermal yield set for all reactors, constant-power
history, fleet = currently operating units only. These are screening numbers.

## 8. Flask + frontend
* `app.py` reads SQLite with pandas, draws figures with matplotlib on the headless `Agg` backend, closes every
  figure after saving it, and caches PNGs in memory. Table names from the URL are checked against the real table
  list before they reach SQL; model parameters are range-checked.
* `templates/index.html` is a single file with no external libraries (works offline). Tabs: Overview,
  Harmonization, Country comparison, Reactor design, Isotope models, IAEA lookup, Database. The country selector
  and model sliders (efficiency, burnup override, energy per fission) re-render plots and tables live.
