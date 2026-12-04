# Nuclear Isotope Project - harmonized data, IAEA link, Flask dashboard

```
pip install -r requirements.txt
python app.py                  # run from nuclear_app/; serves http://127.0.0.1:5001
# From the workspace root instead: python .\nuclear_app\app.py
```
The port defaults to `5001` to avoid collisions with older local Flask servers; set `PORT` to override it.
* Put the 14 Excel exports in `data/raw/` (`data.xlsx`, `data (1).xlsx` ... `data (13).xlsx`; the `data__1_.xlsx` spelling also works).
* `python harmonize.py` - rebuild only the harmonized tables. `python isotope_model.py` - rebuild only the model tables.
* "Rebuild database" button in the page does both.
* Set `RAW_DIR` / `DB_PATH` environment variables to use other locations.

| File | Role |
|---|---|
| `config.py` | countries, colours, coverage threshold, model constants |
| `unit_country_map.py` | reactor name -> country (design file has no country column) |
| `harmonize.py` | parse 14 files, audit, harmonize, write SQLite |
| `iaea_client.py` | IAEA Live Chart API -> pandas, with cache + fallback |
| `isotope_model.py` | fission-product inventory per country |
| `db.py` | SQLite helper |
| `app.py` | Flask API + matplotlib plots |
| `templates/index.html` | front end |
| `DESIGN.md` | every decision explained |


---
# Phases 3-5 (added) - isotope map, linking factors, final analysis, 2D reactor designs

Run: `pip install -r requirements.txt && python app.py` -> http://localhost:5001  (first start adds the new tables to the existing database automatically).

| New file | What it does |
|---|---|
| `isotope_map.py` | Phase 3 in SQLite: rule-based isotope list per unit (same rules as the Colab verifier), half-lives, lifetime bands, `assumed` flag. Tables `isomap_*`. |
| `import_reviews.py` | Phase 3 gate: `python import_reviews.py A=state_x.json B=state_y.json` imports two reviewers' notebook exports, sets `human_verified`, logs disagreements in `isomap_review_diff`. |
| `linking.py` | Phase 4: measurability test (coverage, variation, provenance, circularity via a source-field lineage table), exact-permutation Spearman tests, unit-level Kruskal-Wallis, exclusion log. Tables `link_*`. |
| `final_plots.py`, `report.py`, `templates/report.html` | Phase 5: matplotlib charts and a plain-language report whose numbers are read from SQLite. `/report`, and `/report/download` = one self-contained HTML file. |
| `templates/atlas.html`, `static/atlas.js`, `static/vendor/` | 2D reactor diagrams (SVG, nine designs, via static/reactor2d.js) + live isotope panel with a time-after-shutdown slider). three.js is bundled, so it works offline. |
| `tests/test_all.py` | 10 tests (`python -m pytest tests`): exact p-values vs brute force and SciPy, gates, circularity rules, isotope rules, routes. |

## Review status
* The country explorer and embedded 2D reactor designs use the team-reviewed per-reactor exports in `data/reviewed/`. Reactor-specific source values are used when found; values unavailable after a reactor/source search are represented as flagged, trend-based estimates rather than silently treated as measurements.
* IAEA half-life values and their sources are carried with the reviewed exports. The separate generated `isomap_*` tables used by the legacy analysis pipeline remain rule-based proposals; do not treat those tables as the reviewed exports.
* **Phase 4:** code and exclusions documented. The tests were written by one author; the "peer-tested" gate needs a teammate to run `pytest`, read `linking.py`, and sign off here: `Reviewer: ______  Date: ______`.
* **Phase 5:** `/report/download` opens with no code or server.

## Results in one paragraph
Of 12 factor-outcome links, 5 could be tested (3 circular, 4 with no variation between countries). No independent link was significant at n=5 (minimum possible p = 0.017); fleet age vs output is significant but mechanical. Burn-up differs strongly by technology and by country even among light-water units (reactor level).


---
# Country explorer (new home page)

`python app.py` -> http://localhost:5001 now opens the **country explorer**:

* A **navbar** with the five countries (deep links work: `/#FR`).
* Choosing a country shows the **3D reactor model with its isotopes** on the left (the Reactor Atlas, embedded) and **8 interactive graphs** on the right: half-life ladder, decay-after-shutdown slider, cooling of one tonne of used fuel, inventory vs the other countries, half-life bands per reactor family, technology mix, fleet profile, fleet age vs load factor.
* Every graph has an **Explain** button: a pop-up with what it shows, how to read it, how it affects nuclear safety (through isotope half-lives), and numbers for the selected country. Clicking an **isotope** (a bar, a line, or a chip in the 3D panel) opens an isotope pop-up with its half-life, what it is, its safety role and a decay table.
* The graphs follow the 3D panel: pick another reactor type there (or click a slice of the technology-mix chart) and the half-life graphs switch to that design's isotopes. The All / Fission products / Actinides / Activation switch filters them.
* The previous multi-tab dashboard is unchanged at `/analysis` (link "Full analysis" in the navbar).

| New / changed file | Role |
|---|---|
| `templates/index.html`, `static/explorer.css`, `static/explorer.js` | the explorer page and its graphs / pop-ups |
| `static/isotope_info.js` | plain-language isotope notes (half-lives themselves always come from the database) |
| `static/vendor/chart.umd.js` | Chart.js 4.4.1, bundled so it works offline |
| `templates/analysis.html` | the old index page, moved |
| `app.py`, `templates/atlas.html`, `static/atlas.js` | `/analysis` route; embed mode hides the atlas's own country bar and reports the selected reactor / clicked isotope to the parent page |


---
# Half-life vs safety explorer (current home page)

`python app.py` -> http://localhost:5001. The dashboard opens with a global reactor overview, country navigation and a selected-country detail view, using the project's reviewed data and half-life model.

* **Green-and-white dashboard** opens with an interactive 3D reactor model, fleet KPIs and country tabs (`/#US`, `/#RU` ... deep-link); the map is no longer the landing visual. Styling follows a clean Microsoft/Power BI-inspired layout without emoji icons.
* Choosing a country updates the 3D reactor and isotope panel, fleet summary, capacity comparison, reactor-type mix, isotope categories and modelled radiation-after-shutdown chart.
* The header isotope search opens isotope details. Analysis windows are still available from the dashboard controls and can be dragged, resized, minimised or tiled.
* The country-comparison explanation compares reactor counts, capacity, short- and long-lived isotope coverage, and the safety implications while distinguishing those measures from activity and accident risk. Use country comparisons such as USA/Russia, China/USA or Russia/China.
* Windows: half-life vs hazard, half-life ladder, what is left after shutdown (slider), who dominates when, cooling of used fuel, isotopes in reviewed reactors, compare two countries, reactor design mix (click a slice to filter), half-life bands by design, burn-up by design, reactor roster, data and trust, inventory vs other countries, fleet profile, fleet age vs load factor, 3D reactor model.

| New / changed | Role |
|---|---|
| `reviewed.py`, `data/reviewed/<country>/` | loads the reviewed per-reactor isotope exports (`isotopes_<Country>_per_reactor.csv`, `_summary.csv`, `_report.md`), converts IAEA half-life strings to years. Served at `/api/reviewed`. |
| `templates/index.html`, `static/explorer.css`, `static/explorer.js` | the new page and window system (Chart.js, bundled, works offline) |
| `templates/atlas.html` | embedded atlas uses the same green-and-white palette |

Notes: the reviewed files list **which** isotopes each reactor carries (not amounts); amounts come from the burn-up model. The roster includes shut-down reactors (USA 177 reviewed vs 94 operating). The design file does not separate PWR from BWR, so they share the light-water family.


## V3 changes
* Main page redesigned: one colour per country (Okabe-Ito, colour-blind safe), half-life shown as lightness within the country's hue; interactive Chart.js charts (hover, click-through, drag-zoom, legend toggles, table view, PNG export).
* All reactor models are flat 2D SVG (`static/reactor2d.js`); the three.js files were removed.
* IAEA isotope data: `isotope_data.py`, `/api/nuclides`, `/api/nuclide/<nuc>` (add `?refresh=1` to ask the IAEA live), `/api/crosscheck`. `data/isotopes/livechart_levels_135xe.csv` is the team's own Xe-135 levels download and seeds the cache. On a connected machine, the 'Fetch latest from IAEA' button in the isotope section fetches levels for any nuclide.
* Report page: dropdown navbar, IAEA data section, 'How half-life links to safety and power' section with sources, updated limitations.
