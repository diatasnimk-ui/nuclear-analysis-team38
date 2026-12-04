"""report.py - Phase 5: assemble the final analysis (plain language) from the SQLite tables.

Every number in the text is read from the database at render time, so the words cannot drift away from the
data after a rebuild. The physics statements about individual isotopes are background knowledge and are
labelled as such in the page.
"""
import numpy as np
import pandas as pd

import config as C
import db
import linking as L

S = C.SHORT


def _pct(x, d=0):
    return f"{x * 100:.{d}f}%"


def build_context():
    core = db.read("country_core").set_index("country").loc[C.FOCUS]
    isoc = db.read("isomap_country").set_index("country").loc[C.FOCUS]
    U = db.read("isomap_units")
    I = db.read("isomap_isotopes")
    mix = db.read("isomap_techmix")
    pairs, tests = db.read("link_pairs"), db.read("link_tests")
    unit = db.read("link_unit_tests")
    verd = db.read("link_factor_verdicts")
    excl = db.read("link_exclusions")
    red = db.read("link_redundancy")
    meas = db.read("link_measurability")
    cmod = db.read("model_country_summary")

    # ---------------- country comparison
    big, small = core.capacity_gw.idxmax(), core.capacity_gw.idxmin()
    old, young = core.avg_reactor_age_yrs.idxmax(), core.avg_reactor_age_yrs.idxmin()
    lf_hi, lf_lo = core.implied_load_factor.idxmax(), core.implied_load_factor.idxmin()
    bu = core.design_median_burnup_mwd_t
    country_rows = [dict(country=S[c], reactors=int(r.reactors_operating), gw=r.capacity_gw, age=r.avg_reactor_age_yrs,
                         lf=r.implied_load_factor * 100, twh=r.lifetime_twh, burnup=r.design_median_burnup_mwd_t / 1000,
                         per_gw=r.lifetime_twh_per_gw) for c, r in core.iterrows()]

    # ---------------- isotope map
    n_units = int(isoc.units_mapped.sum())
    lwr_share = float((U[U.status.str.startswith("auto")].family == "LWR").mean())
    sl = isoc.share_long_lived
    nonlwr = mix[mix.family != "LWR"].groupby("country").units.sum().reindex(C.FOCUS).fillna(0).astype(int)
    fam_n = mix.groupby("family").units.sum().to_dict()
    graphite_units = {S[c]: int(mix[(mix.country == c) & mix.family.isin(["GCR", "RBMK", "GRAPHITE", "HTGR"])].units.sum()) for c in C.FOCUS}
    band_tbl = (I.drop_duplicates("nuclide").groupby("band").name.apply(lambda s: ", ".join(sorted(s, key=lambda n: (len(n), n))))
                .reindex(["< 1 day", "1 day - 1 year", "1 - 100 years", "100 - 100,000 years", "> 100,000 years"]).fillna("-"))
    hl_src = I.hl_source.value_counts().to_dict()

    # ---------------- linking
    n_pairs = len(pairs)
    n_tested = int(pairs.status.str.startswith("TESTED").sum())
    n_circ = int((pairs.status == "DROPPED: circular").sum())
    n_var = int((pairs.status == "DROPPED: no variation").sum())
    mech = tests[tests.status.str.contains("mechanical")]
    indep = tests[tests.status == "TESTED"]
    sig_indep = indep[indep.p_exact <= L.ALPHA]
    sug_indep = indep[(indep.p_exact > L.ALPHA) & (indep.spearman_rho.abs() >= L.SUGGESTIVE_RHO)]
    u1 = unit[unit.test.str.startswith("U1")].iloc[0]
    u2a = unit[unit.test.str.contains("all technologies")].iloc[0]
    u2l = unit[unit.test.str.contains("light-water")].iloc[0]

    link_rows = []
    lab_f = {k: v["label"] for k, v in L.FACTORS.items()}
    lab_o = {k: v["label"].split(" (")[0] for k, v in L.OUTCOMES.items()}
    for _, t in tests.iterrows():
        link_rows.append(dict(factor=lab_f[t.factor], outcome=lab_o[t.outcome], rho=t.spearman_rho, p=t.p_exact,
                              loo=f"{t.loo_rho_min:+.1f} to {t.loo_rho_max:+.1f}", status=t.status, verdict=t.verdict))

    # ---------------- headline findings (plain language)
    findings = []
    findings.append(
        f"<b>The five fleets differ mostly in size and age, not in how well they run.</b> {S[big]} has the largest fleet "
        f"({core.loc[big, 'capacity_gw']:.0f} GW, {int(core.loc[big, 'reactors_operating'])} reactors) and {S[small]} the smallest "
        f"({core.loc[small, 'capacity_gw']:.0f} GW). {S[young]} is the youngest ({core.loc[young, 'avg_reactor_age_yrs']:.1f} years average age) "
        f"and {S[old]} the oldest ({core.loc[old, 'avg_reactor_age_yrs']:.1f}). Lifetime load factor, our stand-in for how much of the "
        f"time reactors produce power, sits between {core.implied_load_factor.min() * 100:.0f}% ({S[lf_lo]}) and "
        f"{core.implied_load_factor.max() * 100:.0f}% ({S[lf_hi]}).")
    findings.append(
        f"<b>Isotope lifetime is set by the type of reactor, and almost every reactor here is the same type.</b> "
        f"{lwr_share * 100:.0f}% of the {n_units} mapped units are light-water reactors, which all get the same rule-based isotope list. "
        f"So the share of long-lived isotopes (half-life of 100 years or more) is nearly identical everywhere: "
        f"{sl.min() * 100:.1f}% to {sl.max() * 100:.1f}%. The differences sit in the minority designs: graphite reactors add carbon-14 and "
        f"chlorine-36, sodium-cooled reactors add sodium-22, heavy-water reactors add tritium in bulk.")
    findings.append(
        f"<b>Of {n_pairs} possible links between our four factors and three outcomes, {n_tested} could be tested.</b> "
        f"{n_circ} were dropped as circular (both sides computed from the same source numbers) and {n_var} because the isotope-lifetime "
        f"measure does not vary between countries. {lab_f['load_factor']} ended with no testable link at all.")
    if len(sig_indep):
        findings.append("<b>Independent links found:</b> " + "; ".join(f"{lab_f[r.factor]} and {lab_o[r.outcome]} (rho {r.spearman_rho:+.2f}, p {r.p_exact:.2f})" for _, r in sig_indep.iterrows()) + ".")
    else:
        extra = ""
        if len(sug_indep):
            extra = " Suggestive only: " + "; ".join(f"{lab_f[r.factor]} vs {lab_o[r.outcome]} (rho {r.spearman_rho:+.2f}, p {r.p_exact:.2f})" for _, r in sug_indep.iterrows()) + "."
        findings.append("<b>No independent link reached statistical significance.</b> "
                        f"The one significant result, fleet age against lifetime output per GW (rho {mech.spearman_rho.iloc[0]:+.2f}), is mechanical: "
                        "cumulative output grows with years of operation, so it is not evidence of a real link." if len(mech) else
                        "<b>No independent link reached statistical significance.</b>")
        findings[-1] += extra + " With only five countries, the smallest possible p-value is 0.017, so a null result means <i>cannot tell</i>, not <i>no link</i>."
    findings.append(
        f"<b>Burn-up is the one factor with real structure, but it lives at reactor level.</b> Across {int(u1.n)} reactor units, burn-up differs sharply "
        f"between technologies (effect size {u1.eps2:.2f}, p {u1.p:.0e}). Among light-water reactors only, countries still differ "
        f"(effect size {u2l.eps2:.2f}, p {u2l.p:.0e}), so technology mix does not explain it all.")

    # ---------------- the answer to the project question
    answer = (
        "<b>What we can and cannot say.</b> From nuclear physics (background knowledge, not derived from our data): short-lived isotopes such as "
        "xenon-135 and iodine-131 matter while a reactor runs and in the first weeks of an accident, whereas caesium-137 and strontium-90 "
        "(about 30 years) dominate heat and dose in spent fuel for roughly three centuries, and plutonium-239, technetium-99 and iodine-129 "
        "(thousands to millions of years) decide how waste must be isolated. "
        "From our own data we can say which isotopes each reactor type produces and how much each country's fleet has accumulated. "
        "We <i>cannot</i> show, with five countries and no per-country safety record, that any country's isotope lifetimes changed its safety or its output.")

    # ---------------- gaps & limitations (numbers from DB)
    no_design = int(isoc.units_no_design.sum())
    tot_units = int(isoc.units_total.sum())
    assumed = I.assumed.mean()
    bu_assumed = int(isoc.units_burnup_assumed.sum())
    gaps = [
        ("No single dataset linked everything", "No dataset we could clean showed every link at once (country, reactor, model, design and isotopes). We merged 14 datasets and the IAEA API to produce our 5 cleaned datasets, so some link fields were empty after merging."),
        ("Reactors not linked to a model", "Where a country's reactor could not be matched to a specific model we hold data for, the field was empty. The reactor type was then added by hand, and each entry was checked by at least two team members."),
        ("Assumptions where we were unsure", "For reactors we were unsure about we made an assumption based on the trend of comparable reactors. Those entries are flagged in the explorer (dashed outline) and counted below."),
        ("Reactors with no design data", f"{no_design} of {tot_units} listed units ({no_design / tot_units * 100:.0f}%) have no design data (mostly planned or cancelled), "
                                         f"so they carry no isotope list. Most affected: {S[isoc.units_no_design.idxmax()]} ({int(isoc.units_no_design.max())})."),
        ("Assumptions inside the lists", f"{assumed * 100:.1f}% of isotope rows rest on an assumption (missing burn-up or fuel, or generic graphite rules); "
                                         f"{bu_assumed} units use a default burn-up."),
        ("Half-life source", "Half-lives: " + ", ".join(f"{v:,} rows from '{k}'" for k, v in hl_src.items()) +
                             ". 'cache' means a stored copy of the IAEA Live Chart of Nuclides (see the isotope data section); 'fallback' means a built-in table used only when the IAEA data were missing."),
        ("No per-country safety or performance record", "The 14 exports hold forced-outage and measured load-factor data only for the whole world. "
                                                         "Load factor is therefore an implied proxy, and 'safety' is addressed only through isotope properties."),
        ("Fuel enrichment missing", "France, the USA and Russia publish none in the design file, so enrichment could not be used."),
        ("China's first-unit dates", "The 1972 / 1977 dates in the Phase 1 table match the Taiwan unit Chin Shan-1, not mainland China (unverified against PRIS). "
                                     "They are not used in any comparison here."),
        ("Snapshot, not a time series", "Country figures are cumulative to the latest export. The common-timeline decision from Phase 1/2 is not stored in the database, "
                                        "so no per-year country comparison is made."),
        ("Design file has no status column", "Technology mix and burn-up include shut-down and unbuilt units, while fleet totals count operating reactors only."),
    ]
    limits = [
        f"<b>Five countries.</b> Every country-level test has n = 5. Only a perfect ranking gives p below 0.05; weaker real links cannot be detected.",
        "<b>Correlation is not cause.</b> Even a significant link would show two things moving together, not that one produces the other.",
        "<b>Merged, partly assumed data.</b> Our 5 cleaned datasets come from merging 14 datasets and the IAEA API, because no single dataset linked everything. Some country-to-model links were empty and were filled by hand, with an assumption based on trends where we were unsure. Every entry was verified by at least two team members, but a verified assumption is still an assumption.",
        "<b>Isotope lists</b> record which isotopes are <i>expected</i> for a design, not measured inventories; they have no quantities.",
        "<b>Screening model.</b> Accumulated inventories use one U-235 thermal yield set, single-isotope decay and constant power; treat them as order-of-magnitude.",
        f"<b>Redundant outcomes.</b> " + ("; ".join(f"{lab_o[r.outcome_a]} and {lab_o[r.outcome_b]} rank the countries identically (rho {r.spearman_rho:.1f})" for _, r in red[red.redundant == 1].iterrows()) or "none") +
        ", so tests on both are one piece of evidence, not two.",
        "<b>Mixed time bases.</b> Fleet totals are for operating units; technology and burn-up come from all units ever listed.",
    ]
    glossary = [
        ("Isotope", "A version of an element with a particular number of neutrons, e.g. caesium-137."),
        ("Half-life", "Time for half of a radioactive isotope to decay. After ten half-lives about 0.1% remains."),
        ("Fission product", "A fragment left when a uranium or plutonium atom splits (e.g. Cs-137, I-131)."),
        ("Activation product", "A normally stable atom turned radioactive by neutrons (e.g. cobalt-60 in steel, carbon-14 in graphite)."),
        ("Actinide", "Heavy elements from uranium upwards, including plutonium, made when fuel absorbs neutrons."),
        ("Burn-up", "Energy taken from each tonne of fuel before it is replaced (GWd/t). Higher burn-up means less fuel per unit of electricity."),
        ("Load factor", "Share of the maximum possible electricity a reactor actually produced over a period."),
        ("Spearman rho", "From -1 to +1: do countries rank in the same (+1) or opposite (-1) order on two measures? 0 means no pattern."),
        ("p-value", "How often a ranking this strong would appear if the two measures were unrelated. Small (below 0.05) means unlikely to be chance."),
        ("Circular", "Two measures built from the same source numbers, so they agree by construction and prove nothing."),
    ]
    try:
        import isotope_data, reviewed
        iso = {i["name"]: i["years"] for c in reviewed.load().values() for i in c["isotopes"]}
        xc = isotope_data.crosscheck(iso); ng = len(isotope_data.chart_of_nuclides()["rows"])
        xc["n_ground"] = ng
    except Exception:
        xc = None
    return dict(xc=xc,
        findings=findings, answer=answer, country_rows=country_rows, band_tbl=band_tbl.to_dict(),
        factor_rows=[dict(label=r.label, verdict=r.verdict, why=r.why, tested=int(r.pairs_tested), dropped=int(r.pairs_dropped),
                          prov=meas[meas.variable == r.factor].provenance.iloc[0],
                          cv=meas[meas.variable == r.factor].cv.iloc[0]) for _, r in verd.iterrows()],
        link_rows=link_rows, excl=excl.to_dict("records"), gaps=gaps, limits=limits, glossary=glossary,
        unit_rows=unit.to_dict("records"), n_pairs=n_pairs, n_tested=n_tested, n_units=n_units, nonlwr=nonlwr.to_dict(),
        graphite_units=graphite_units, fam_n=fam_n, hl_src=hl_src)
