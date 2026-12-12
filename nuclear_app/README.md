# Nuclear Insight

Half-life vs nuclear safety: harmonized IAEA PRIS data for five countries, an isotope model, and a Flask dashboard with 3D reactor models.

```bash
pip install -r requirements.txt
python app.py            # from nuclear_app/ -> http://127.0.0.1:5001 (set PORT to change)
python -m pytest tests   # 10 tests
```

## Pages

| URL | What it is |
|---|---|
| `/` | **Country explorer**: 3D reactor model + isotope list, 8 interactive graphs, country tabs (`/#US`, `/#FR`, `/#CN`, `/#RU`, `/#KR`) |
| `/demo` | **2-minute guided demo**: why isotopes are unstable, half-lives, most problematic isotopes, uses, safety link |
| `/report` | **Final report**: 8 sections of diagrams and graphs; `/report/download` = one self-contained HTML file |
| `/analysis` | Technical dashboard (Overview, Harmonization, Isotope models, IAEA lookup, Database) |
| `/atlas` | Reactor atlas with 2D schematics (used in embed mode) |

## How the data flows

```mermaid
flowchart LR
  A[14 PRIS Excel exports] --> B[harmonize.py<br/>keep fields all 5 countries share]
  B --> C[(SQLite<br/>nuclear.db)]
  D[IAEA Live Chart API] --> E[iaea_client.py<br/>live, cache, fallback]
  E --> F[isotope_model.py<br/>fission-product inventory]
  F --> C
  G[data/reviewed/<br/>per-reactor isotope lists] --> H[reviewed.py]
  C --> I[linking.py<br/>5 factor-outcome links]
  C --> J[Flask app.py]
  H --> J
  I --> K[report.py]
  K --> J
  J --> L[/ explorer/]
  J --> M[/demo/]
  J --> N[/report/]
```

## Files

| File | Role |
|---|---|
| `config.py` | countries, colours, thresholds, model constants |
| `harmonize.py` · `unit_country_map.py` | parse 14 exports, audit, write SQLite · reactor name to country |
| `iaea_client.py` · `isotope_data.py` | IAEA Live Chart client with cache/fallback · nuclide tables and levels |
| `isotope_model.py` · `isotope_map.py` | inventory model · rule-based isotope list per unit |
| `reviewed.py` | loads team-reviewed per-reactor exports from `data/reviewed/` |
| `linking.py` | exact-permutation Spearman tests, Kruskal-Wallis, factor-outcome links |
| `final_plots.py` · `report.py` | report charts and context (every number read from SQLite) |
| `import_reviews.py` | import two reviewers' exports, log disagreements |
| `templates/` | `index` (explorer), `demo`, `report`, `analysis`, `atlas` |
| `static/` | `explorer.js/css`, `demo.js`, `report.js`, `reactor3d.js`, `reactor2d.js`, `isotope_info.js`, `vendor/` (Chart.js, three.js, bundled: works offline) |
| `DESIGN.md` | decisions and audit findings |

## Explorer features

| Feature | Detail |
|---|---|
| 3D reactor models | nine designs, drag to rotate, scroll to zoom, hover a part for its name |
| Isotope panel | grouped by half-life band, time-after-shutdown slider |
| Graphs | half-life ladder, decay after shutdown, cooling of used fuel, inventory vs other countries, bands per design, technology mix, fleet profile, age vs load factor |
| Explain buttons | what it shows, how to read it, safety meaning, numbers for the country |
| Isotope pop-ups | half-life, origin, safety role, decay table, IAEA levels |

## Report (section 6 is interactive)

```mermaid
flowchart LR
  T[Reactor technology] --> B[Burn-up] --> I[Isotope inventory] --> P[Power production] --> A[Fleet age] --> T
```

A dropdown selects any link; the scatter graph and the cycle diagram sit side by side, each line computed from the five countries' values.

## Status

| Item | State |
|---|---|
| Phase 1-3 harmonized data and isotope map | done |
| Phase 4 linking | code done; needs teammate sign-off: `Reviewer: ______  Date: ______` |
| Phase 5 report | done, standalone download works |
| Reviewed isotope lists | per-reactor source values where found; gaps are flagged trend-based estimates |
| Results | no independent link significant at n=5 (min p = 0.017); fleet age vs output is significant but built-in |

Environment: `RAW_DIR`, `DB_PATH`, `PORT`.
