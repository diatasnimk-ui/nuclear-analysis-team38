"""final_plots.py - matplotlib figures for Phases 3-5 (isotope map, linking factors, gaps, explainer).

Every function reads SQLite through db.py and returns a matplotlib Figure; app.py turns it into a PNG.
Colour is never the only carrier of meaning: bars and cells are labelled with numbers or words.
"""
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from matplotlib.patches import Patch

import config as C
import db
import isotope_map as IM
import linking as L

GREY = "#d7dfd9"
HILITE = "#107c41"
CAT_COL = {"Fission product": "#107c41", "Activation": "#85b98d", "Actinide": "#286b43"}
BAND_COL = ["#e8f3eb", "#b7dfc4", "#82c995", "#4aad73", "#155d36"]
STATUS_COL = {"TESTED": "#107c41", "TESTED (mechanical)": "#8a9b50", "DROPPED: circular": "#a3b3a8",
              "DROPPED: no variation": "#d7dfd9", "DROPPED: not measurable": "#8a978e"}
FAMILY_NAME = {"LWR": "Light-water", "PHWR": "Heavy-water (CANDU)", "GCR": "Gas-graphite", "RBMK": "RBMK (graphite, water)",
               "HTGR": "High-temp gas", "FAST": "Fast / sodium", "GRAPHITE": "Graphite (other)", "UNKNOWN": "Unclassified"}
FAMILY_COL = {"LWR": "#107c41", "PHWR": "#39a56a", "GCR": "#77b679", "RBMK": "#185c37", "HTGR": "#2d7d46",
              "FAST": "#6ea778", "GRAPHITE": "#a2b3a5", "UNKNOWN": "#d7dfd9"}
FAMILY_ORDER = ["LWR", "PHWR", "GCR", "RBMK", "HTGR", "FAST", "GRAPHITE", "UNKNOWN"]


def short(c):
    return C.SHORT.get(c, c)


def fmt_years(y):
    if y < 1 / 365.25 * 2:
        return f"{y * 8766:.0f} h" if y * 8766 >= 1 else f"{y * 3.15576e7:.0f} s"
    if y < 1:
        return f"{y * 365.25:.0f} d"
    if y < 1000:
        return f"{y:.3g} y"
    if y < 1e6:
        return f"{y:,.0f} y"
    if y < 1e9:
        return f"{y / 1e6:.3g} million y"
    return f"{y / 1e9:.3g} billion y"


def _msg(text):
    fig, ax = plt.subplots(figsize=(7, 3))
    ax.axis("off")
    ax.text(0.5, 0.5, text, ha="center", va="center", wrap=True)
    return fig


def _category(c):
    return "Actinide" if c.startswith(("Fuel", "Actinide")) else c


# ------------------------------------------------------------------------------------------ Phase 3
def plot_techmix(country=None, **_):
    t = db.read("isomap_techmix")
    p = t.pivot(index="country", columns="family", values="units").reindex(C.FOCUS).fillna(0)
    fams = [f for f in FAMILY_ORDER if f in p.columns]
    fig, ax = plt.subplots(figsize=(9, 3.6))
    left = np.zeros(len(p))
    totals = p.sum(axis=1).values
    for f in fams:
        w = p[f].values / totals * 100
        ax.barh([short(c) for c in p.index], w, left=left, color=FAMILY_COL[f], edgecolor="white", label=FAMILY_NAME[f])
        for i, (l, ww, n) in enumerate(zip(left, w, p[f].values)):
            if ww >= 6:
                ax.text(l + ww / 2, i, f"{int(n)}", ha="center", va="center", fontsize=8,
                        color="white" if f in ("LWR", "RBMK", "GCR", "FAST") else "black")
        left += w
    ax.invert_yaxis()
    ax.set(xlabel="% of units with design data (numbers inside = units)", xlim=(0, 100),
           title="Reactor technology mix per country (all statuses - design file has no status column)")
    ax.legend(ncol=4, fontsize=8, loc="upper center", bbox_to_anchor=(0.5, -0.2), frameon=False)
    ax.grid(axis="y", visible=False)
    return fig


def plot_isomap_bands(country=None, **_):
    I = db.read("isomap_isotopes")
    per_unit = I.groupby(["country", "unit", "band"]).size().rename("n").reset_index()
    avg = per_unit.groupby(["country", "band"]).n.sum().unstack(fill_value=0)
    units = I.groupby("country").unit.nunique()
    avg = avg.div(units, axis=0).reindex(C.FOCUS)[IM.BAND_LABELS]
    fig, ax = plt.subplots(figsize=(9, 3.8))
    left = np.zeros(len(avg))
    for lab, col in zip(IM.BAND_LABELS, BAND_COL):
        ax.barh([short(c) for c in avg.index], avg[lab], left=left, color=col, edgecolor="white", label=lab)
        for i, (l, v) in enumerate(zip(left, avg[lab])):
            if v >= 2.5:
                ax.text(l + v / 2, i, f"{v:.1f}", ha="center", va="center", fontsize=8,
                        color="black" if col in BAND_COL[:3] else "white")
        left += avg[lab].values
    ax.invert_yaxis()
    ax.set(xlabel="isotopes per reactor unit (average, by half-life band)",
           title="How long do the mapped isotopes last? Average isotope list per reactor unit")
    ax.legend(ncol=5, fontsize=8, loc="upper center", bbox_to_anchor=(0.5, -0.2), frameon=False)
    ax.grid(axis="y", visible=False)
    return fig


def plot_isomap_matrix(**_):
    import textwrap
    I = db.read("isomap_isotopes")
    U = db.read("isomap_units")
    U = U[U.status.str.startswith("auto")]
    fams = [f for f in FAMILY_ORDER if (U.family == f).sum() >= 1]
    n_f = U.groupby("family").size()
    pres = I.groupby(["nuclide", "family"]).unit.nunique().unstack(fill_value=0).reindex(columns=fams, fill_value=0)
    pres = pres.div(n_f.reindex(fams), axis=1)
    meta = I.drop_duplicates("nuclide").set_index("nuclide")[["name", "half_life_years", "category"]]
    meta["cat"] = meta.category.map(_category)
    everywhere = pres.index[(pres >= 0.999).all(axis=1)]            # in every unit of every technology: not informative
    pres = pres.drop(index=everywhere)
    pres = pres.loc[meta.loc[pres.index].sort_values("half_life_years", ascending=False).index]
    names_all = ", ".join(meta.loc[everywhere].sort_values("half_life_years", ascending=False).name)
    fig, ax = plt.subplots(figsize=(10.5, 0.34 * len(pres) + 3.0))
    ax.imshow(pres.values, cmap="Blues", vmin=0, vmax=1, aspect="auto", interpolation="nearest")
    ax.set_xticks(range(len(fams)), [textwrap.fill(FAMILY_NAME[f], 13) + f"\n({n_f[f]} units)" for f in fams], fontsize=8.4)
    ax.xaxis.tick_top()
    ax.set_yticks(range(len(pres)), [f"{meta.loc[n, 'name']}   {fmt_years(meta.loc[n, 'half_life_years'])}" for n in pres.index], fontsize=8.6)
    for tick, n in zip(ax.get_yticklabels(), pres.index):
        tick.set_color(CAT_COL[meta.loc[n, "cat"]])
    for i in range(pres.shape[0]):
        for j in range(pres.shape[1]):
            v = pres.values[i, j]
            lab = "" if v == 0 else ("<1%" if v < 0.005 else f"{v * 100:.0f}%")
            ax.text(j, i, lab, ha="center", va="center", fontsize=7.5, color="white" if v > 0.6 else "black")
    ax.set_xticks(np.arange(-0.5, len(fams)), minor=True)
    ax.set_yticks(np.arange(-0.5, len(pres)), minor=True)
    ax.grid(which="minor", color="white", lw=1.2)
    ax.grid(False, which="major")
    ax.tick_params(which="minor", length=0)
    ax.legend(handles=[Patch(color=c, label=k) for k, c in CAT_COL.items()], loc="upper center",
              bbox_to_anchor=(0.5, -0.08), ncol=3, fontsize=8.5, frameon=False)
    fig.text(0.02, 0.018, textwrap.fill(
        f"Not shown - present in every unit of every technology ({len(everywhere)}): {names_all}.", 105),
        fontsize=8, color="#59665f", va="bottom")
    fig.suptitle("Where technologies differ: share of units whose isotope list includes each isotope (longest-lived at top)",
                 fontsize=10.5, y=0.985)
    fig.tight_layout(rect=(0, 0.14, 1, 0.94))
    return fig


def plot_lifetime_strip(**_):
    """One log axis of half-lives with the isotopes that matter most for power and for safety."""
    items = [("Xe-135", 9.14 / 8766, "power", "strongest neutron absorber - governs restart and power control"),
             ("Mo-99", 65.94 / 8766, "medical", "parent of Tc-99m, the main medical isotope"),
             ("I-131", 8.0252 / 365.25, "safety", "thyroid dose if released in an accident"),
             ("Ru-106", 371.8 / 365.25, "safety", "reprocessing / cooling-time relevant"),
             ("Sr-90", 28.79, "safety", "heat and bone dose in spent fuel"),
             ("Cs-137", 30.08, "safety", "dominant gamma dose and heat for ~300 years"),
             ("Pu-239", 24110, "waste", "bred in all uranium fuel"),
             ("C-14", 5700, "waste", "graphite-reactor waste"),
             ("Tc-99", 2.111e5, "waste", "mobile in groundwater"),
             ("I-129", 1.57e7, "waste", "volatile, very long-lived"),
             ("U-238", 4.468e9, "fuel", "the bulk of the fuel")]
    colors = {"power": "#107c41", "safety": "#2d9b58", "waste": "#155d36", "medical": "#77b679", "fuel": "#8a978e"}
    fig, ax = plt.subplots(figsize=(10, 3.9))
    ax.axhline(0, color="#59665f", lw=1.2)
    for k, (n, y, kind, why) in enumerate(items):
        lvl = [1.0, -1.0, 1.9, -1.9][k % 4]
        ax.vlines(y, 0, lvl * 0.85, color=colors[kind], lw=1)
        ax.scatter([y], [0], s=45, color=colors[kind], zorder=3)
        ax.text(y, lvl, f"{n}\n{fmt_years(y)}", ha="center", va="bottom" if lvl > 0 else "top", fontsize=8,
                color=colors[kind], fontweight="bold")
    for x, lab in ((1 / 365.25, "1 day"), (1, "1 year"), (100, "100 years"), (1e5, "100,000 years")):
        ax.axvline(x, color="#d7dfd9", lw=1, zorder=0)
        ax.text(x, -3.05, lab, rotation=0, ha="center", fontsize=7.5, color="#59665f")
    ax.set(xscale="log", ylim=(-3.2, 3.2), xlim=(1e-4, 5e10))
    ax.set_yticks([])
    ax.set_xlabel("half-life in years (log scale: each step is 10x longer)")
    ax.grid(False)
    for s in ("left", "right", "top"):
        ax.spines[s].set_visible(False)
    ax.legend(handles=[Patch(color=c, label=l) for l, c in (("power production", colors["power"]), ("accident safety", colors["safety"]),
                                                            ("long-term waste", colors["waste"]), ("medical use", colors["medical"]),
                                                            ("fuel", colors["fuel"]))],
              ncol=5, fontsize=8, loc="upper center", bbox_to_anchor=(0.5, 1.12), frameon=False)
    ax.set_title("Isotope lifetime decides what each isotope is a problem for", pad=26, fontsize=10)
    return fig


def plot_report_fleets(**_):
    """Compare operating fleet capacity and implied load factor without mixing their units."""
    core = db.read("country_core").set_index("country").loc[C.FOCUS]
    fig, axes = plt.subplots(1, 2, figsize=(9, 3.8))
    colors = [C.COLOURS[c] for c in C.FOCUS]
    labels = [short(c) for c in C.FOCUS]
    for ax, values, title, xlabel, fmt in (
        (axes[0], core.capacity_gw, "Operating capacity", "GW", "{:.0f}"),
        (axes[1], core.implied_load_factor * 100, "Implied load factor", "%", "{:.0f}%"),
    ):
        bars = ax.barh(labels, values, color=colors)
        ax.invert_yaxis()
        ax.set(title=title, xlabel=xlabel)
        ax.grid(axis="x", alpha=.2)
        ax.bar_label(bars, labels=[fmt.format(v) for v in values], padding=3, fontsize=8)
    fig.suptitle("Fleet scale and implied output are different comparisons", fontsize=10)
    fig.tight_layout()
    return fig


def plot_isotope_persistence(**_):
    """Illustrate normalized radioactive decay; this is persistence, not a dose or risk estimate."""
    items = [
        ("Xe-135", 9.14 / 8766, "#0072B2"),
        ("I-131", 8.0252 / 365.25, "#009E73"),
        ("Cs-137", 30.08, "#D55E00"),
        ("Pu-239", 24110, "#6a5acd"),
    ]
    years = np.logspace(-4, 6, 500)
    fig, ax = plt.subplots(figsize=(8.5, 4))
    for name, half_life, color in items:
        remaining = np.exp(-np.log(2) * years / half_life)
        ax.plot(years, remaining * 100, color=color, lw=2, label=f"{name} ({fmt_years(half_life)})")
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_ylim(.01, 120)
    ax.set_xlim(years[0], years[-1])
    ax.set(xlabel="Time since production (years, logarithmic scale)",
           ylabel="Isotope remaining (%)",
           title="Half-life sets how long radioactive material persists")
    ax.grid(which="both", alpha=.2)
    ax.legend(fontsize=8, ncol=2)
    fig.text(.01, -.025, "Normalized single-isotope decay only; not radiation dose, toxicity, or reactor risk.",
             fontsize=8, color="#59665f")
    fig.tight_layout()
    return fig


# ------------------------------------------------------------------------------------------ Phase 4
def plot_link_matrix(**_):
    P = db.read("link_pairs")
    F, O = list(L.FACTORS), list(L.OUTCOMES)
    fig, ax = plt.subplots(figsize=(10, 3.6))
    ax.set_xlim(0, len(O))
    ax.set_ylim(len(F), 0)
    for i, f in enumerate(F):
        for j, o in enumerate(O):
            st = P[(P.factor == f) & (P.outcome == o)].status.iloc[0]
            ax.add_patch(plt.Rectangle((j + 0.03, i + 0.05), 0.94, 0.9, color=STATUS_COL[st], alpha=0.85))
            ax.text(j + 0.5, i + 0.5, st.replace("DROPPED: ", "DROPPED\n").replace("TESTED (mechanical)", "TESTED\n(mechanical)"),
                    ha="center", va="center", fontsize=8.5, fontweight="bold",
                    color="white" if st in ("TESTED", "DROPPED: circular") else "black")
    ax.set_xticks([j + 0.5 for j in range(len(O))], [L.OUTCOMES[o]["label"].replace(" (", "\n(") for o in O], fontsize=8)
    ax.set_yticks([i + 0.5 for i in range(len(F))], [L.FACTORS[f]["label"] for f in F], fontsize=9)
    ax.xaxis.tick_top()
    ax.grid(False)
    for s in ax.spines.values():
        s.set_visible(False)
    ax.tick_params(length=0)
    fig.suptitle("Measurability test: which factor-to-outcome links survive?", y=1.02, fontsize=10)
    fig.tight_layout()
    return fig


AXIS = {"fleet_age": "mean reactor age (years)", "load_factor": "implied lifetime load factor", "burnup": "median design burn-up (MWd/t)",
        "technology": "share of units that are not light-water", "productivity": "lifetime TWh per GW",
        "iso_long_share": "share of isotopes with half-life >= 100 y", "cs137_per_gw": "accumulated Cs-137 (10^18 Bq per GW)"}
YSCALE = {"cs137_bq_per_gw": 1e18}


def plot_link_scatter(country=None, **_):
    T = db.read("link_tests")
    D = db.read("link_inputs").set_index("country")
    if T.empty:
        return _msg("No link survived the measurability test.")
    n = len(T)
    cols = 3
    rows = int(np.ceil(n / cols))
    fig, axes = plt.subplots(rows, cols, figsize=(11.5, 3.9 * rows), squeeze=False)
    for ax in axes.ravel():
        ax.set_visible(False)
    for ax, (_, t) in zip(axes.ravel(), T.iterrows()):
        ax.set_visible(True)
        fx, oy = L.FACTORS[t.factor], L.OUTCOMES[t.outcome]
        for c in C.FOCUS:
            x, y = D.loc[c, fx["column"]], D.loc[c, oy["column"]] / YSCALE.get(oy["column"], 1)
            ax.scatter(x, y, s=80, color=HILITE if c == country else C.COLOURS[c], edgecolor="white", zorder=3)
            ax.annotate(short(c), (x, y), xytext=(6, 5), textcoords="offset points", fontsize=8)
        ax.margins(x=0.18, y=0.18)
        mech = "mechanical" in t.status
        ax.set_title(f"{fx['label']} vs {oy['label'].split(' (')[0]}", fontsize=9, fontweight="bold", pad=34)
        ax.text(0.5, 1.02, f"rho {t.spearman_rho:+.2f}  |  exact p {t.p_exact:.2f}  |  drop-one-country rho {t.loo_rho_min:+.1f} to {t.loo_rho_max:+.1f}"
                + ("\nMECHANICAL: both rise with age by construction" if mech else ""),
                ha="center", va="bottom", transform=ax.transAxes, fontsize=7.5, color="#7b641f" if mech else "#59665f")
        ax.set_xlabel(AXIS[t.factor], fontsize=8)
        ax.set_ylabel(AXIS[t.outcome], fontsize=8)
    fig.tight_layout()
    return fig


def plot_link_evidence(**_):
    """Show the measured factor-outcome correlations, highlighting the built-in cumulative pair."""
    tests = db.read("link_tests").copy()
    if tests.empty:
        return _msg("No factor-outcome pairs passed the measurability screen.")
    factor_names = {"fleet_age": "Fleet age", "load_factor": "Load factor",
                    "burnup": "Burn-up", "technology": "Non-LWR share"}
    outcome_names = {"productivity": "Lifetime output/GW", "iso_long_share": "Long-lived isotope share",
                     "cs137_per_gw": "Cs-137 activity/GW"}
    tests["strength"] = tests.spearman_rho.abs()
    tests = tests.sort_values("strength", ascending=False)
    labels = [f"{factor_names.get(r.factor, r.factor)} vs {outcome_names.get(r.outcome, r.outcome)}"
              + (" (mechanical)" if "mechanical" in r.status else "")
              for r in tests.itertuples()]
    values = tests.spearman_rho.to_numpy()
    colors = ["#E69F00" if "mechanical" in s else ("#0a7a55" if v >= 0 else "#c2570c")
              for v, s in zip(values, tests.status)]
    fig, ax = plt.subplots(figsize=(7.8, 4.2))
    y = np.arange(len(tests))
    bars = ax.barh(y, values, color=colors, height=.62)
    ax.set_yticks(y, labels, fontsize=8)
    ax.invert_yaxis()
    ax.axvline(0, color="#59665f", lw=1)
    ax.set_xlim(-1.35, 1.35)
    ax.set_xlabel("Spearman correlation (ρ; five countries)", fontsize=8.5)
    ax.set_title("Measured factor–outcome associations", fontsize=10, pad=9)
    ax.grid(axis="x", alpha=.2)
    for bar, rho, p in zip(bars, values, tests.p_exact):
        ymid = bar.get_y() + bar.get_height() / 2
        inside = abs(rho) >= .5
        x = rho - np.sign(rho) * .035 if inside else rho + (.035 if rho >= 0 else -.035)
        ax.text(x, ymid, f"ρ {rho:+.2f} · p {p:.3f}", va="center",
                ha=("right" if inside or rho < 0 else "left"), fontsize=7.5,
                color="white" if inside else "#18212b", fontweight="bold" if inside else "normal")
    ax.text(.01, -.2, "Gold = built-in cumulative association; it is not independent evidence. No causal inference.",
            transform=ax.transAxes, fontsize=7.5, color="#59665f", va="top")
    fig.tight_layout(rect=(0, .08, 1, 1))
    return fig


def plot_link_unit(country=None, **_):
    U = db.read("isomap_units")
    U = U[U.status.str.startswith("auto") & U.burnup_mwd_t.notna() & (U.family_inferred_with_burnup == 0)]
    fig, axes = plt.subplots(1, 2, figsize=(11, 3.8), gridspec_kw=dict(width_ratios=[1, 1.15]))
    rng = np.random.default_rng(1)
    fams = [f for f in FAMILY_ORDER if (U.family == f).sum() >= 3]
    ax = axes[0]
    data = [U.loc[U.family == f, "burnup_mwd_t"] / 1000 for f in fams]
    ax.boxplot(data, tick_labels=[f"{FAMILY_NAME[f].split(' (')[0]}\n(n={len(d)})" for f, d in zip(fams, data)],
               showfliers=False, widths=0.5)
    for i, (f, d) in enumerate(zip(fams, data), 1):
        ax.scatter(rng.normal(i, 0.07, len(d)), d, s=8, alpha=0.45, color=FAMILY_COL[f])
    ax.set(ylabel="design discharge burn-up (GWd/t)", title="By technology: very large differences")
    ax.tick_params(axis="x", labelsize=8)
    ax = axes[1]
    lw = U[U.family == "LWR"]
    data = [lw.loc[lw.country == c, "burnup_mwd_t"] / 1000 for c in C.FOCUS]
    ax.boxplot(data, tick_labels=[f"{short(c)}\n(n={len(d)})" for c, d in zip(C.FOCUS, data)], showfliers=False, widths=0.5)
    for i, (c, d) in enumerate(zip(C.FOCUS, data), 1):
        ax.scatter(rng.normal(i, 0.07, len(d)), d, s=8, alpha=0.45, color=HILITE if c == country else C.COLOURS[c])
    ax.set(title="Light-water units only: country differences remain")
    ax.tick_params(axis="x", labelsize=8)
    fig.tight_layout()
    return fig


# ------------------------------------------------------------------------------------------ gaps
def plot_gaps(**_):
    U = db.read("isomap_units")
    I = db.read("isomap_isotopes")
    fig, axes = plt.subplots(1, 2, figsize=(11, 3.4))
    g = U.groupby("country").apply(lambda d: pd.Series(dict(mapped=d.status.str.startswith("auto").sum(),
                                                            none=(d.status == "no design data").sum())),
                                   include_groups=False).reindex(C.FOCUS)
    ax = axes[0]
    ax.barh([short(c) for c in g.index], g.mapped, color="#107c41", label="has design data")
    ax.barh([short(c) for c in g.index], g.none, left=g.mapped, color=HILITE, label="no design data (planned / cancelled?)")
    for i, (m, n) in enumerate(zip(g.mapped, g.none)):
        ax.text(m / 2, i, int(m), ha="center", va="center", color="white", fontsize=8)
        if n:
            ax.text(m + n / 2, i, int(n), ha="center", va="center", color="white", fontsize=8)
    ax.invert_yaxis()
    ax.legend(fontsize=8, loc="lower right")
    ax.set(title="Units in the design file: how many can be mapped?", xlabel="units")
    ax.grid(axis="y", visible=False)
    ax = axes[1]
    a = I.groupby("country").assumed.mean().reindex(C.FOCUS) * 100
    ax.barh([short(c) for c in a.index], a.values, color=GREY)
    for i, v in enumerate(a.values):
        ax.text(v, i, f" {v:.1f}%", va="center", fontsize=8)
    ax.invert_yaxis()
    ax.margins(x=0.2)
    ax.set(title="Share of isotope rows that rest on an assumption", xlabel="% of rows flagged 'assumed'")
    ax.grid(axis="y", visible=False)
    fig.tight_layout()
    return fig


def plot_decay_modes(**_):
    """Original illustration of the three decay types (for the non-technical reader)."""
    fig, ax = plt.subplots(figsize=(9.5, 3.4))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 4)
    ax.axis("off")
    rng = np.random.default_rng(3)

    def nucleus(x, y, r, n=9, cols=("#107c41", "#b7dfc4")):
        for k in range(n):
            a, rr = rng.uniform(0, 6.28), rng.uniform(0, r * 0.7)
            ax.add_patch(plt.Circle((x + rr * np.cos(a), y + rr * np.sin(a)), r * 0.38, color=cols[k % 2], ec="white", lw=0.6, zorder=2))

    nucleus(1.0, 2.0, 0.55, 12)
    ax.text(1.0, 0.95, "Unstable nucleus\n(parent isotope)", ha="center", fontsize=8.5)
    ax.annotate("", xy=(3.4, 2.0), xytext=(1.85, 2.0), arrowprops=dict(arrowstyle="-|>", lw=2, color="#59665f"))
    ax.text(2.6, 2.2, "decays at a fixed rate:\nhalf are gone after\none half-life", ha="center", fontsize=7.8, color="#59665f")
    rows = [(3.3, "alpha", "daughter nucleus + helium nucleus (2 protons, 2 neutrons)", "#155d36",
             "Heavy actinides: Pu-239, Am-241, Cm-244"),
            (2.0, "beta", "daughter nucleus + electron", "#4aaf71", "Most fission products: Cs-137, Sr-90, I-131"),
            (0.7, "gamma", "same nucleus + a burst of energy (photon)", "#8cbd8c", "Follows most alpha or beta decays")]
    for y, nm, txt, col, ex in rows:
        ax.annotate("", xy=(4.3, y), xytext=(3.5, 2.0), arrowprops=dict(arrowstyle="-|>", lw=1.4, color="#59665f",
                                                                        connectionstyle="arc3,rad=0"))
        ax.add_patch(plt.Circle((4.75, y), 0.28, color=col, alpha=0.9))
        ax.text(4.75, y, {"alpha": "α", "beta": "β", "gamma": "γ"}[nm], ha="center", va="center", color="white",
                fontsize=13, fontweight="bold")
        ax.text(5.2, y + 0.12, txt, fontsize=8.5, va="center")
        ax.text(5.2, y - 0.24, "e.g. " + ex, fontsize=7.8, va="center", color="#59665f")
    ax.set_title("What 'decay' means: an unstable nucleus changes into another one and gives off radiation", fontsize=9.5)
    return fig


PLOTS = dict(techmix=plot_techmix, isomap_bands=plot_isomap_bands, isomap_matrix=plot_isomap_matrix,
             lifetime_strip=plot_lifetime_strip, link_matrix=plot_link_matrix, link_scatter=plot_link_scatter,
             link_unit=plot_link_unit, gaps=plot_gaps, decay_modes=plot_decay_modes,
             report_fleets=plot_report_fleets, isotope_persistence=plot_isotope_persistence,
             link_evidence=plot_link_evidence)
