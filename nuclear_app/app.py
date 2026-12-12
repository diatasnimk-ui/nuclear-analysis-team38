import io
import json
import os
from functools import lru_cache

import matplotlib
matplotlib.use("Agg")                       # headless: render to PNG in memory, no GUI
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from flask import Flask, Response, jsonify, render_template, request, abort

import config as C
import db
import harmonize
import iaea_client
import isotope_data
import isotope_map
import isotope_model
import linking
import final_plots
import report as report_mod
import reviewed

app = Flask(__name__)
plt.rcParams.update({"figure.dpi": 110, "axes.grid": True, "grid.alpha": 0.3, "axes.spines.top": False,
                     "axes.spines.right": False, "font.size": 9})
GREY = "#d7dfd9"
HILITE = "#107c41"


# ---------------------------------------------------------------- data access
PHASE34_TABLES = {"isomap_units", "isomap_isotopes", "isomap_country", "isomap_techmix", "link_measurability", "link_pairs",
                  "link_tests", "link_unit_tests", "link_exclusions", "link_inputs", "link_factor_verdicts", "link_redundancy"}


def build_phase34():
    """Phase 3 (isotope map) then Phase 4 (linking factors). Needs country_core + model tables."""
    isotope_map.build_and_store()
    linking.run(store=True)


def ensure_db():
    if not C.DB_PATH.exists():
        harmonize.build(verbose=False)
        isotope_model.build_and_store()
    if not PHASE34_TABLES <= set(db.tables()):          # an older database: add the new tables, keep the rest
        build_phase34()


def _clean(df):
    return json.loads(df.replace({np.nan: None}).to_json(orient="records"))


@lru_cache(maxsize=32)
def model_cached(eff, burnup, efission):
    core = db.read("country_core")
    iso = iaea_client.isotope_table()
    res = isotope_model.run_model(core, iso, efficiency=eff, e_fission_mev=efission, burnup_override=burnup)
    return res, iso


def model_from_args():
    eff = round(float(request.args.get("efficiency", C.THERMAL_EFFICIENCY)), 4)
    bu = request.args.get("burnup")
    bu = float(bu) if bu not in (None, "", "0") else None
    ef = round(float(request.args.get("e_fission", C.ENERGY_PER_FISSION_MEV)), 2)
    if not (0.1 <= eff <= 0.6) or not (150 <= ef <= 250) or (bu is not None and not 1000 <= bu <= 150000):
        abort(400, "parameter out of range")
    return model_cached(eff, bu, ef)


# ---------------------------------------------------------------- JSON API
@app.get("/api/summary")
def api_summary():
    core = db.read("country_core")
    return jsonify(core=_clean(core), iaea=iaea_client.STATUS, tables=db.tables(),
                   focus=C.FOCUS, short=C.SHORT, colours=C.COLOURS)


@app.get("/api/audit")
def api_audit():
    return jsonify(files=_clean(db.read("dataset_audit")), decisions=_clean(db.read("harmonization_decisions")),
                   coverage=_clean(db.read("coverage_matrix")), design_coverage=_clean(db.read("design_char_coverage")))


@app.get("/api/design")
def api_design():
    return jsonify(summary=_clean(db.read("country_design_summary")),
                   unit_map=_clean(db.read("SELECT country, COUNT(*) AS units FROM unit_country_map GROUP BY country")))


@app.get("/api/model")
def api_model():
    res, iso = model_from_args()
    return jsonify(summary=_clean(res["summary"]), fleet=_clean(res["fleet"]), per_tonne=_clean(res["per_tonne"]),
                   isotopes=_clean(iso), iaea=iaea_client.STATUS)


@app.get("/api/iaea/<nuclide>")
def api_iaea(nuclide):
    field = request.args.get("field", "ground_states")
    if field not in ("ground_states", "levels", "gammas", "decay_rads", "cumulative_fy"):
        abort(400, "unsupported field")
    try:
        return jsonify(iaea_client.lookup(nuclide, field))
    except ValueError as e:
        abort(400, str(e))


@app.get("/api/tables")
def api_tables():
    out = []
    for t in db.tables():
        n = db.read(f'SELECT COUNT(*) AS n FROM "{t}"').n[0]
        out.append(dict(table=t, rows=int(n)))
    return jsonify(out)


@app.get("/api/table/<name>")
def api_table(name):
    if name not in db.tables():                                # whitelist: only real table names reach SQL
        abort(404)
    limit = min(int(request.args.get("limit", 200)), 2000)
    return jsonify(_clean(db.read(f'SELECT * FROM "{name}" LIMIT {limit}')))


@app.post("/api/rebuild")
def api_rebuild():
    harmonize.build(verbose=False)
    isotope_model.build_and_store(refresh=bool(request.args.get("refresh")))
    build_phase34()
    model_cached.cache_clear()
    _png_cache.clear()
    return jsonify(ok=True, tables=db.tables())


@app.get("/api/isomap")
def api_isomap():
    U = db.read("isomap_units")
    return jsonify(country=_clean(db.read("isomap_country")), techmix=_clean(db.read("isomap_techmix")),
                   units=_clean(U[["unit", "country", "family", "status", "burnup_mwd_t", "n_isotopes", "human_verified"]]),
                   sources=_clean(db.read("SELECT hl_source, COUNT(*) AS rows_ FROM isomap_isotopes GROUP BY hl_source")))


@app.get("/api/linking")
def api_linking():
    return jsonify(measurability=_clean(db.read("link_measurability")), pairs=_clean(db.read("link_pairs")),
                   tests=_clean(db.read("link_tests")), unit=_clean(db.read("link_unit_tests")),
                   exclusions=_clean(db.read("link_exclusions")), verdicts=_clean(db.read("link_factor_verdicts")),
                   inputs=_clean(db.read("link_inputs")), redundancy=_clean(db.read("link_redundancy")))


# 3D atlas model id -> reactor family used by the isotope map
ATLAS_FAMILY = {"pwr": "LWR", "bwr": "LWR", "phwr": "PHWR", "sghwr": "PHWR", "magnox": "GCR", "agr": "GCR",
                "htgr": "HTGR", "fbr": "FAST", "rbmk": "RBMK"}
ATLAS_COUNTRY = {"US": "United States of America", "RU": "Russian Federation", "CN": "China", "FR": "France",
                 "KR": "Korea, Republic of"}


@app.get("/api/atlas")
def api_atlas():
    """For one country (or ALL): team-reviewed reactors grouped by design and isotope."""
    code = request.args.get("country", "ALL")
    if code != "ALL" and code not in ATLAS_COUNTRY:
        abort(400, "unknown country code")
    selected = [reviewed.load()[c] for c in ATLAS_COUNTRY if code == "ALL" or c == code]
    grouped = {}
    for country in selected:
        for reactor in country["reactors"]:
            if reactor["status"] == "skipped" or not reactor["family"]:
                continue
            fam = reactor["family"]
            group = grouped.setdefault(fam, {"units": {}, "isotopes": {}})
            unit_key = (country["code"], reactor["name"])
            group["units"][unit_key] = reactor
            for index in reactor["iso"]:
                isotope = country["isotopes"][index]
                if isotope["years"] is None:
                    continue
                entry = group["isotopes"].setdefault(isotope["name"], {"meta": isotope, "units": set()})
                entry["units"].add(unit_key)

    out = {}
    for fam, group in grouped.items():
        units = group["units"]
        rows = []
        for name, entry in group["isotopes"].items():
            share = len(entry["units"]) / len(units)
            if share < 0.5:
                continue
            isotope = entry["meta"]
            rows.append(dict(name=name, half_life_years=float(isotope["years"]), band=isotope["band"],
                             category=isotope["category"], why=isotope["why"], assumed=bool(isotope["assumed_reactors"]),
                             share=share, source="IAEA Live Chart" if isotope["iaea"] else "reviewed export"))
        rows.sort(key=lambda row: row["half_life_years"], reverse=True)
        burnups = [reactor["burnup"] for reactor in units.values() if reactor["burnup"] is not None]
        out[fam] = dict(units=len(units), examples=[reactor["name"] for reactor in list(units.values())[:4]],
                        median_burnup_gwd_t=None if not burnups else float(np.median(burnups) / 1000),
                        isotopes=rows)
    return jsonify(country=code, families=out, atlas_family=ATLAS_FAMILY)


@app.get("/api/reviewed")
def api_reviewed():
    """The reviewed per-reactor isotope exports (data/reviewed/<country>/), one block per country code."""
    return jsonify(reviewed.load())


@app.get("/api/nuclides")
def api_nuclides():
    """Every ground state from the IAEA Live Chart (compact rows) for the interactive nuclide chart."""
    return jsonify(isotope_data.chart_of_nuclides())


@app.get("/api/nuclide/<nuc>")
def api_nuclide(nuc):
    """One nuclide: ground-state facts + excited levels. ?refresh=1 asks the IAEA service again."""
    try:
        return jsonify(isotope_data.detail(nuc, refresh=bool(request.args.get("refresh"))))
    except ValueError as e:
        abort(400, str(e))


@app.get("/api/crosscheck")
def api_crosscheck():
    """Half-lives in the reviewed exports vs the IAEA ground-state table."""
    iso = {i["name"]: i["years"] for c in reviewed.load().values() for i in c["isotopes"]}
    return jsonify(isotope_data.crosscheck(iso))


@app.get("/atlas")
def atlas():
    return render_template("atlas.html", embed=bool(request.args.get("embed")))


def _plot_png(name, args):
    fn = PLOTS.get(name) or abort(404)
    key = (name, tuple(sorted(args.items())))
    if key not in _png_cache:
        if len(_png_cache) > 200:
            _png_cache.clear()
        _png_cache[key] = fig_to_png(fn(**args))
    return _png_cache[key]


@app.get("/report")
def report():
    """Final analysis. ?static=1 inlines every chart as a data-URI so the saved page works without the server."""
    import base64
    static = bool(request.args.get("static"))

    def chart(name, **args):
        if static:
            return "data:image/png;base64," + base64.b64encode(_plot_png(name, args)).decode()
        return f"/plot/{name}.png" + ("?" + "&".join(f"{k}={v}" for k, v in args.items()) if args else "")

    return render_template("report.html", chart=chart, static=static, css=(C.BASE / "static" / "explorer.css").read_text(encoding="utf-8") if static else "", js=("".join((C.BASE / "static" / f).read_text(encoding="utf-8") + "\n;" for f in ("vendor/chart.umd.js", "report.js"))).replace("</script", "<\\/script") if static else "", embed=bool(request.args.get("embed")),
                           r=report_mod.build_context(), iaea=iaea_client.STATUS)


@app.get("/report/download")
def report_download():
    """The whole final analysis as ONE html file (charts inlined) - readable without Python or a server."""
    html = report().get_data(as_text=True) if False else None
    with app.test_request_context("/report?static=1"):
        html = report()
    return Response(html, mimetype="text/html", headers={"Content-Disposition": "attachment; filename=nuclear_isotope_final_analysis.html"})


# ---------------------------------------------------------------- plots
def short(c):
    return C.SHORT.get(c, c)


def fig_to_png(fig):
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=130, bbox_inches="tight")
    plt.close(fig)                                             # never leak figures in a long-running server
    return buf.getvalue()


def message_fig(msg):
    fig, ax = plt.subplots(figsize=(7, 3))
    ax.axis("off")
    ax.text(0.5, 0.5, msg, ha="center", va="center", wrap=True)
    return fig


def plot_coverage(**_):
    cm = db.read("coverage_matrix")
    p = cm.pivot(index="file_name", columns="country", values="present")[C.FOCUS]
    fig, ax = plt.subplots(figsize=(8, 3.2))
    ax.imshow(p.values, cmap="RdYlGn", vmin=0, vmax=1, aspect="auto")
    ax.set_xticks(range(5), [short(c) for c in p.columns])
    ax.set_yticks(range(len(p)), p.index)
    ax.grid(False)
    for i in range(p.shape[0]):
        for j in range(5):
            ax.text(j, i, "present" if p.values[i, j] else "MISSING", ha="center", va="center", fontsize=8)
    ax.set_title("Which country-keyed files contain all five focus countries?")
    return fig


def plot_profile(country=None, **_):
    core = db.read("country_core")
    items = [("reactors_operating", "Operating reactors"), ("capacity_gw", "Net capacity (GW)"),
             ("avg_reactor_age_yrs", "Mean reactor age (years)")]
    fig, axes = plt.subplots(1, 3, figsize=(12, 3.6))
    for ax, (col, lab) in zip(axes, items):
        d = core.sort_values(col, ascending=False)
        ax.bar(range(len(d)), d[col], color=[HILITE if c == country else GREY for c in d.country])
        ax.set_xticks(range(len(d)), [short(c) for c in d.country], rotation=25, ha="right")
        for x, v in enumerate(d[col]):
            ax.text(x, v, f"{v:,.0f}" if v > 100 else f"{v:,.1f}", ha="center", va="bottom", fontsize=8)
        ax.set_title(lab)
    fig.suptitle(f"Fleet profile - {short(country) if country else 'all'} highlighted")
    fig.tight_layout()
    return fig


def plot_peers(country=None, metric="lifetime_twh_per_gw", **_):
    core = db.read("country_core")
    if metric not in core.columns or not pd.api.types.is_numeric_dtype(core[metric]):
        return message_fig(f"Unknown metric '{metric}'")
    d = core.sort_values(metric)
    fig, ax = plt.subplots(figsize=(7, 3.4))
    ax.barh([short(c) for c in d.country], d[metric], color=[HILITE if c == country else GREY for c in d.country])
    for y, v in enumerate(d[metric]):
        ax.text(v, y, f" {v:,.2f}", va="center", fontsize=8)
    ax.margins(x=0.15)
    ax.set_title(metric.replace("_", " "))
    return fig


def plot_confound(country=None, **_):
    core = db.read("country_core")
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.6))
    for c, r in core.iterrows():
        col = HILITE if r.country == country else C.COLOURS[r.country]
        axes[0].scatter(r.avg_reactor_age_yrs, r.lifetime_twh_per_gw, s=90, color=col)
        axes[0].annotate(short(r.country), (r.avg_reactor_age_yrs, r.lifetime_twh_per_gw), xytext=(5, 4), textcoords="offset points")
        axes[1].scatter(r.avg_reactor_age_yrs, r.implied_load_factor * 100, s=90, color=col)
        axes[1].annotate(short(r.country), (r.avg_reactor_age_yrs, r.implied_load_factor * 100), xytext=(5, 4), textcoords="offset points")
    axes[0].set(xlabel="mean reactor age (yrs)", ylabel="lifetime TWh per GW", title="'Productivity' mostly tracks age")
    axes[1].set(xlabel="mean reactor age (yrs)", ylabel="implied load factor (%)", title="Age-normalised: lifetime load factor", ylim=(50, 90))
    fig.tight_layout()
    return fig


def plot_world(country=None, **_):
    w = db.read("ctx_world_capacity_by_status").sort_values("year")
    core = db.read("country_core")
    fig, ax = plt.subplots(figsize=(8, 3.8))
    ax.plot(w.year, w.operational_mw / 1000, color="#107c41", lw=2, label="Operational")
    sus = [c for c in w.columns if "suspended" in c][0]
    ax.plot(w.year, w[sus] / 1000, color=HILITE, lw=2, label="Suspended")
    ax.axvline(2011, color="grey", ls="--", lw=1)
    ax.text(2012, ax.get_ylim()[1] * 0.35, "Fukushima 2011", color="grey", fontsize=8)
    latest = w[w.year == w.year.max()].iloc[0]
    if country in set(core.country):
        gw = float(core.loc[core.country == country, "capacity_gw"].iloc[0])
        ax.set_title(f"World fleet - {short(country)} = {gw:.1f} GW ({gw / (latest.operational_mw / 1000) * 100:.0f}% of {int(latest.year)} operational)")
    else:
        ax.set_title("World nuclear fleet (net electrical capacity)")
    ax.set(xlabel="Year", ylabel="GW(e)")
    ax.legend()
    return fig


def plot_age(**_):
    a = db.read("ctx_world_age_single_year")
    xcol = a.columns[0]
    ycol = "number_of_reactors" if "number_of_reactors" in a.columns else a.columns[1]
    a = a.sort_values(xcol)
    fig, ax = plt.subplots(figsize=(8, 3.4))
    ax.bar(a[xcol].astype(float), a[ycol], color="#107c41")
    ax.set(xlabel="age (years)", ylabel="reactors", title="World operating fleet by age - what each country's age profile sits inside")
    return fig


def plot_burnup(country=None, **_):
    u = db.read("reactor_design_units")
    col = "Average discharge burnup [MWd/t]"
    if col not in u.columns:
        return message_fig("Burnup did not survive the all-countries coverage test.")
    fig, ax = plt.subplots(figsize=(8, 3.8))
    data = [u.loc[u.country == c, col].dropna() / 1000 for c in C.FOCUS]
    ax.boxplot(data, vert=True, tick_labels=[short(c) for c in C.FOCUS], showfliers=False, widths=0.5)
    rng = np.random.default_rng(0)
    for i, (c, d) in enumerate(zip(C.FOCUS, data), 1):
        ax.scatter(rng.normal(i, 0.07, len(d)), d, s=10, alpha=0.5, color=HILITE if c == country else C.COLOURS[c])
    ax.set(ylabel="discharge burnup (GWd/t)", title="Reported design burnup per reactor unit (dots) and median (line)")
    return fig


def plot_design(country=None, **_):
    u = db.read("reactor_design_units")
    x, y = "Operating coolant pressure [MPa]", "Reactor outlet temperature [°C]"
    if x not in u.columns or y not in u.columns:
        return message_fig("Required design columns are not in the harmonized set.")
    fig, ax = plt.subplots(figsize=(7, 4))
    for c in C.FOCUS:
        d = u[u.country == c]
        ax.scatter(d[x], d[y], s=26, alpha=0.8, color=HILITE if c == country else C.COLOURS[c], label=short(c),
                   edgecolor="white", linewidth=0.4)
    ax.set(xlabel=x, ylabel=y, title="Coolant state clusters by reactor technology (PWR / BWR / VVER / RBMK / gas ...)")
    ax.legend(fontsize=8, ncol=2)
    return fig


def plot_inventory(country=None, view="fleet_accumulated", metric="activity_bq", **_):
    res, iso = model_from_args()
    f = res["fleet"]
    f = f[f.view == view]
    order = iso.sort_values("half_life_s", ascending=False)
    names = order["name"].tolist()
    short_lived = set(order.loc[order.half_life_years < 1, "name"])
    ticks = [n + ("*" if n in short_lived and view == "fleet_accumulated" else "") for n in names]
    fig, ax = plt.subplots(figsize=(10, 4.4))
    w = 0.16
    for k, c in enumerate(C.FOCUS):
        d = f[f.country == c].set_index("name").reindex(names)
        ax.bar(np.arange(len(names)) + (k - 2) * w, d[metric], w, label=short(c),
               color=HILITE if c == country else C.COLOURS[c], alpha=1 if c == country or not country else 0.6)
    ax.set_yscale("log")
    ax.set_xticks(range(len(names)), ticks, rotation=30, ha="right")
    if view == "fleet_accumulated":
        fig.text(0.01, -0.02, "* half-life < 1 year: sits in equilibrium with ongoing production, it is not a stockpile.",
                 fontsize=8, color="#5d6f7b")
    unit = "Bq" if metric == "activity_bq" else "kg"
    label = {"fleet_accumulated": "accumulated by the operating fleet (no removal)",
             "fleet_in_core": "average inventory in operating cores"}[view]
    ax.set(ylabel=f"{unit} (log)", title=f"Fission-product {metric.split('_')[0]}: {label}   (isotopes ordered long-lived -> short-lived)")
    ax.legend(ncol=5, fontsize=8, loc="upper center", bbox_to_anchor=(0.5, -0.22))
    return fig


def plot_cooling(country=None, **_):
    res, iso = model_from_args()
    country = country if country in C.FOCUS else C.FOCUS[-1]
    pt = res["per_tonne"]
    pt = pt[pt.country == country].set_index("nuclide")
    years = np.logspace(-3, 6, 200)
    cmap = plt.get_cmap("turbo", 11)                          # 11 clearly separated hues
    fig, ax = plt.subplots(figsize=(8, 4.2))
    tot = np.zeros_like(years)
    for k, (nuc, r) in enumerate(iso.set_index("nuclide").iterrows()):
        a = isotope_model.cooling_curve(pt.loc[nuc, "activity_bq_per_t"], r.half_life_s, years)
        tot += a
        ax.plot(years, a, color=cmap(k), lw=1.4, label=r["name"])
    ax.plot(years, tot, color="black", lw=2.2, label="Sum (11 isotopes)")
    ax.set(xscale="log", yscale="log", ylim=(1e6, tot.max() * 3), xlabel="cooling time after discharge (years)",
           ylabel="Bq per tonne heavy metal",
           title=f"{short(country)}: one tonne of discharged fuel (burnup {res['summary'].set_index('country').loc[country, 'burnup_mwd_t'] / 1000:.1f} GWd/t)")
    ax.legend(fontsize=7, ncol=3)
    return fig


PLOTS = dict(coverage=plot_coverage, profile=plot_profile, peers=plot_peers, confound=plot_confound, world=plot_world,
             age=plot_age, burnup=plot_burnup, design=plot_design, inventory=plot_inventory, cooling=plot_cooling)
PLOTS.update(final_plots.PLOTS)                                  # Phase 3-5 figures
_png_cache = {}


@app.get("/plot/<name>.png")
def plot(name):
    fn = PLOTS.get(name) or abort(404)
    key = (name, tuple(sorted(request.args.items())))
    if key not in _png_cache:
        if len(_png_cache) > 200:
            _png_cache.clear()
        args = {k: v for k, v in request.args.items() if k in ("country", "metric", "view")}
        if args.get("view") and args["view"] not in ("fleet_accumulated", "fleet_in_core"):
            abort(400)
        if args.get("metric") and name == "inventory" and args["metric"] not in ("activity_bq", "mass_kg"):
            abort(400)
        _png_cache[key] = fig_to_png(fn(**args))
    return Response(_png_cache[key], mimetype="image/png")


@app.get("/")
def index():
    """Country explorer: navbar of countries -> 3D reactor + isotopes on one side, interactive graphs on the other."""
    return render_template("index.html")


@app.get("/demo")
def demo():
    """Two-minute guided demo: instability, half-life, problem isotopes, uses, safety link."""
    return render_template("demo.html")


@app.get("/analysis")
def analysis():
    """The original multi-tab analysis dashboard (harmonization audit, linking tests, database browser ...)."""
    return render_template("analysis.html")


ensure_db()

if __name__ == "__main__":
    app.run(debug=True, port=int(os.environ.get("PORT", "5001")))
