"""linking.py - Phase 4: which linking factors are measurable, and do the surviving links hold?

Candidate factors (decided in Phase 1): fleet age, load factor, burn-up, reactor technology.

STEP A  MEASURABILITY TEST  (applied to every factor, and to every outcome it will be tested against)
  A1 coverage    value exists for all five countries                      (the Phase-2 "all-five" gate)
  A2 variation   coefficient of variation across the five >= MIN_CV       (a constant cannot explain differences)
  A3 provenance  direct = read from a source field; proxy = derived. Proxies are allowed but labelled.
  A4 circularity a factor/outcome PAIR is dropped if both are computed from a common source field
                 (see LINEAGE below), because the correlation would be true by construction.
STEP B  LINK TESTS  (only pairs that passed A1-A4)
  Country level (n = 5): Spearman rank correlation, exact permutation p-value (all 5! = 120 orderings),
                         Pearson r, and leave-one-country-out range of rho.
  Unit level (n ~ 370):  Kruskal-Wallis tests of burn-up against technology, and against country among
                         light-water units only (does the country difference survive after removing technology?).
STEP C  EXCLUSION LOG   every dropped pair / metric with the rule that dropped it -> table `link_exclusions`.

Honesty notes built into the code
  * With n = 5 the smallest possible two-sided permutation p is 2/120 = 0.017, and only a PERFECT rank
    agreement reaches p < 0.05. A "not significant" result at n = 5 means "cannot tell", not "no link".
  * Cumulative outcomes (lifetime TWh, accumulated inventories) grow with fleet age by construction. Pairs of
    that kind are tested but labelled MECHANICAL - they are not evidence of a real link.

Tables written: link_measurability, link_pairs, link_tests, link_unit_tests, link_exclusions, link_inputs
"""
import itertools
import math

import numpy as np
import pandas as pd
from scipy import stats

import config as C
import db

MIN_CV = 0.05          # A2: std/mean (ddof=1) must be at least 5 %
ALPHA = 0.05
SUGGESTIVE_RHO = 0.7

# --------------------------------------------------------------------------------------------------
# Variable registry. `lineage` = the primary source fields a variable is computed from.
# --------------------------------------------------------------------------------------------------
FACTORS = {
    "fleet_age": dict(label="Fleet age", column="avg_reactor_age_yrs", direct=True, cumulative=True,
                      lineage={"reactor_years", "reactors_operating"},
                      source="PRIS file 4: reactor-years / operating reactors"),
    "load_factor": dict(label="Load factor", column="implied_load_factor", direct=False, cumulative=False,
                        lineage={"lifetime_twh", "capacity_mw", "reactor_years", "reactors_operating"},
                        source="PROXY: lifetime TWh / (capacity x mean age x 8.766). Measured PRIS load factor "
                               "exists only for the whole world (file 9), so it fails the all-five test"),
    "burnup": dict(label="Burn-up", column="design_median_burnup_mwd_t", direct=True, cumulative=False,
                   lineage={"design_burnup"}, source="PRIS design file: median discharge burn-up of reporting units"),
    "technology": dict(label="Reactor technology", column="non_lwr_share", direct=True, cumulative=False,
                       lineage={"design_fuel", "design_moderator", "design_coolant"},
                       source="Phase 3 map: share of a country's units that are NOT light-water reactors"),
}
OUTCOMES = {
    "productivity": dict(label="Power production (lifetime TWh per GW)", column="lifetime_twh_per_gw", cumulative=True,
                         lineage={"lifetime_twh", "capacity_mw"}, side="power production"),
    "iso_long_share": dict(label="Isotope lifetime (share of mapped isotopes with half-life >= 100 y)",
                           column="share_long_lived", cumulative=False,
                           lineage={"design_fuel", "design_moderator", "design_coolant", "design_burnup", "half_life_table"},
                           side="isotope lifetime (Phase 3 map)"),
    "cs137_per_gw": dict(label="Isotope inventory (accumulated Cs-137 activity per GW)", column="cs137_bq_per_gw",
                         cumulative=True,
                         lineage={"lifetime_twh", "reactor_years", "reactors_operating", "half_life_table", "fission_yield"},
                         side="isotope inventory (model)"),
}

# Metrics deliberately kept OUT of Phase 4, with the reason (documented exclusions)
STATIC_EXCLUSIONS = [
    ("Measured load factor (PRIS file 9)", "A1 coverage", "Exists only as a world time series (2015-2025), not per country. "
     "The implied load factor replaces it as a labelled proxy."),
    ("Fuel enrichment", "A1 coverage", "France, USA and Russia publish none in the design file (Phase 2 coverage table)."),
    ("Non-electric applications (files 11-13)", "A1 coverage", "Only China and Russia are present (2 of 5 countries)."),
    ("First-unit lead time", "A3 provenance", "China's first-construction/first-grid dates (1972 / 1977) look like the Taiwan unit "
     "Chin Shan-1, not mainland China; unverified, so the metric is not compared."),
    ("Country-level safety record (incidents, forced-outage rate)", "A1 coverage", "Forced loss rate exists only for the world "
     "(file 9). No per-country safety measure is in the 14 files, so 'safety' is addressed through isotope properties only."),
]


# --------------------------------------------------------------------------------------------------
# Inputs
# --------------------------------------------------------------------------------------------------
def load_inputs():
    core = db.read("country_core").set_index("country").loc[C.FOCUS]
    iso_c = db.read("isomap_country").set_index("country").loc[C.FOCUS]
    mix = db.read("isomap_techmix")
    non_lwr = {}
    for c in C.FOCUS:
        m = mix[mix.country == c]
        non_lwr[c] = float(m.loc[m.family != "LWR", "units"].sum() / m.units.sum()) if len(m) else np.nan
    inv = db.read("model_fleet_inventory")
    cs = inv[(inv.nuclide == "137cs") & (inv.view == "fleet_accumulated")].set_index("country").activity_bq
    df = pd.DataFrame(index=C.FOCUS)
    df["avg_reactor_age_yrs"] = core.avg_reactor_age_yrs
    df["implied_load_factor"] = core.implied_load_factor
    df["design_median_burnup_mwd_t"] = core.design_median_burnup_mwd_t
    df["non_lwr_share"] = pd.Series(non_lwr)
    df["lifetime_twh_per_gw"] = core.lifetime_twh_per_gw
    df["share_long_lived"] = iso_c.share_long_lived
    df["cs137_bq_per_gw"] = cs.reindex(C.FOCUS) / core.capacity_gw
    return df


# --------------------------------------------------------------------------------------------------
# Step A
# --------------------------------------------------------------------------------------------------
def cv(values):
    v = pd.Series(values, dtype=float).dropna()
    return float(v.std(ddof=1) / abs(v.mean())) if len(v) > 1 and v.mean() != 0 else 0.0


def measurability(df, registry, min_cv=MIN_CV, n_required=5):
    rows = []
    for key, spec in registry.items():
        v = df[spec["column"]] if spec["column"] in df else pd.Series([np.nan] * n_required)
        n = int(v.notna().sum())
        c = cv(v)
        cov_ok, var_ok = n >= n_required, c >= min_cv
        reasons = []
        if not cov_ok:
            reasons.append(f"only {n} of {n_required} countries have a value")
        if not var_ok:
            reasons.append(f"almost constant across countries (CV {c:.1%} < {min_cv:.0%})")
        rows.append(dict(variable=key, label=spec["label"], column=spec["column"], n_countries=n, cv=c,
                         min_value=float(v.min()) if n else np.nan, max_value=float(v.max()) if n else np.nan,
                         coverage_ok=int(cov_ok), variation_ok=int(var_ok),
                         provenance="direct" if spec.get("direct", True) else "proxy",
                         source=spec.get("source", spec.get("side", "")),
                         passes=int(cov_ok and var_ok), reason="; ".join(reasons) or "measurable"))
    return pd.DataFrame(rows)


def circular_overlap(a_lineage, b_lineage):
    return sorted(set(a_lineage) & set(b_lineage))


def classify_pair(fkey, okey, meas):
    """-> (status, reason). Order of rules = order of the documented tests."""
    f, o = FACTORS[fkey], OUTCOMES[okey]
    mf, mo = meas.set_index("variable").loc[fkey], meas.set_index("variable").loc[okey]
    if not mf.coverage_ok or not mo.coverage_ok:
        return "DROPPED: not measurable", "missing for at least one country"
    if not mf.variation_ok:
        return "DROPPED: no variation", f"{f['label']}: {mf.reason}"
    if not mo.variation_ok:
        return "DROPPED: no variation", f"{o['label']}: {mo.reason}"
    shared = circular_overlap(f["lineage"], o["lineage"])
    if shared:
        return "DROPPED: circular", "both computed from " + ", ".join(shared)
    if f.get("cumulative") and o.get("cumulative"):
        return "TESTED (mechanical)", "both quantities accumulate over the years, so they rise together by construction"
    return "TESTED", "independent source fields"


# --------------------------------------------------------------------------------------------------
# Step B
# --------------------------------------------------------------------------------------------------
def spearman_exact(x, y):
    """Spearman rho with an EXACT two-sided permutation p-value (enumerates all n! pairings; n <= 8)."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    n = len(x)
    if n > 8:
        raise ValueError("exact enumeration limited to n <= 8")
    rx, ry = stats.rankdata(x), stats.rankdata(y)

    def rho(a, b):
        sa, sb = a.std(), b.std()
        return 0.0 if sa == 0 or sb == 0 else float(np.mean((a - a.mean()) * (b - b.mean())) / (sa * sb))

    obs = rho(rx, ry)
    cnt = tot = 0
    for perm in itertools.permutations(range(n)):
        tot += 1
        if abs(rho(rx, ry[list(perm)])) >= abs(obs) - 1e-12:
            cnt += 1
    return obs, cnt / tot


def link_test(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    rho, p = spearman_exact(x, y)
    r = float(np.corrcoef(x, y)[0, 1])
    loo = []
    for i in range(len(x)):
        keep = np.arange(len(x)) != i
        loo.append(float(stats.spearmanr(x[keep], y[keep])[0]))
    if p <= ALPHA:
        verdict = "consistent pattern (needs near-perfect rank agreement at n=5)"
    elif abs(rho) >= SUGGESTIVE_RHO:
        verdict = "suggestive only - not significant"
    else:
        verdict = "no clear link (cannot rule one out at n=5)"
    return dict(n=len(x), spearman_rho=rho, p_exact=p, pearson_r=r, loo_rho_min=min(loo), loo_rho_max=max(loo),
                sign_stable=int(all(np.sign(l) == np.sign(rho) for l in loo if abs(l) > 1e-9)), verdict=verdict)


def kruskal(groups):
    """Kruskal-Wallis H, p and epsilon-squared (effect size, 0-1) for a dict {name: values}."""
    arrs = [np.asarray(v, float) for v in groups.values() if len(v) >= 3]
    if len(arrs) < 2:
        return dict(H=np.nan, p=np.nan, eps2=np.nan, groups=len(arrs), n=sum(len(a) for a in arrs))
    H, p = stats.kruskal(*arrs)
    n = sum(len(a) for a in arrs)
    return dict(H=float(H), p=float(p), eps2=float(H / (n - 1)), groups=len(arrs), n=n)


def unit_level_tests():
    U = db.read("isomap_units")
    U = U[U.status.str.startswith("auto") & U.burnup_mwd_t.notna()].copy()
    out = []
    # U1 burn-up by technology: units whose family was guessed WITH burn-up are removed (circular)
    clean = U[U.family_inferred_with_burnup == 0]
    removed = len(U) - len(clean)
    g = {f: s.burnup_mwd_t.values for f, s in clean.groupby("family") if len(s) >= 3}
    r = kruskal(g)
    out.append(dict(test="U1 burn-up differs between technologies", **r,
                    detail="medians (GWd/t): " + ", ".join(f"{f} {np.median(v) / 1000:.1f} (n={len(v)})" for f, v in g.items()),
                    note=f"{removed} unit(s) removed: reactor family was guessed using burn-up (circular)"))
    # U2 burn-up by country, all units vs light-water only
    for label, sub in (("all technologies", clean), ("light-water units only", clean[clean.family == "LWR"])):
        g = {c: s.burnup_mwd_t.values for c, s in sub.groupby("country")}
        r = kruskal(g)
        out.append(dict(test=f"U2 burn-up differs between countries ({label})", **r,
                        detail="medians (GWd/t): " + ", ".join(f"{C.SHORT[c]} {np.median(v) / 1000:.1f} (n={len(v)})" for c, v in g.items()),
                        note="technology removed as a confounder" if "light" in label else ""))
    return pd.DataFrame(out)


# --------------------------------------------------------------------------------------------------
def run(store=True):
    df = load_inputs()
    meas = pd.concat([measurability(df, FACTORS).assign(role="factor"),
                      measurability(df, OUTCOMES).assign(role="outcome")], ignore_index=True)
    pairs, tests, excl = [], [], []
    for fk, ok in itertools.product(FACTORS, OUTCOMES):
        status, reason = classify_pair(fk, ok, meas)
        pairs.append(dict(factor=fk, outcome=ok, factor_label=FACTORS[fk]["label"], outcome_label=OUTCOMES[ok]["label"],
                          outcome_side=OUTCOMES[ok]["side"], status=status, reason=reason))
        if status.startswith("TESTED"):
            t = link_test(df[FACTORS[fk]["column"]], df[OUTCOMES[ok]["column"]])
            tests.append(dict(factor=fk, outcome=ok, status=status, **t))
        else:
            excl.append(dict(item=f"{FACTORS[fk]['label']} -> {OUTCOMES[ok]['label']}", stage=status.replace("DROPPED: ", "A: "),
                             reason=reason))
    for item, stage, reason in STATIC_EXCLUSIONS:
        excl.append(dict(item=item, stage=stage, reason=reason))
    for _, r in meas[meas.passes == 0].iterrows():
        excl.append(dict(item=f"{r.label} (as {'an' if r.role == 'outcome' else 'a'} {r.role})", stage="A: failed measurability", reason=r.reason))
    res = dict(inputs=df.reset_index(names="country"), measurability=meas, pairs=pd.DataFrame(pairs),
               tests=pd.DataFrame(tests), unit=unit_level_tests(),
               exclusions=pd.DataFrame(excl).drop_duplicates().reset_index(drop=True))
    res["factor_verdicts"] = factor_verdicts(res)
    res["redundancy"] = outcome_redundancy(df)
    if store:
        db.write(res["redundancy"], "link_redundancy")
        db.write(res["inputs"], "link_inputs")
        db.write(res["measurability"], "link_measurability")
        db.write(res["pairs"], "link_pairs")
        db.write(res["tests"], "link_tests")
        db.write(res["unit"], "link_unit_tests")
        db.write(res["exclusions"], "link_exclusions")
        db.write(res["factor_verdicts"], "link_factor_verdicts")
    return res


def outcome_redundancy(df):
    """Outcomes that move together carry the same information; tests on both are not independent evidence."""
    rows = []
    for a, b in itertools.combinations(OUTCOMES, 2):
        xa, xb = df[OUTCOMES[a]["column"]], df[OUTCOMES[b]["column"]]
        if xa.nunique() < 2 or xb.nunique() < 2:
            continue
        rho = float(stats.spearmanr(xa, xb)[0])
        rows.append(dict(outcome_a=a, outcome_b=b, spearman_rho=rho,
                         redundant=int(abs(rho) >= 0.9),
                         note="near-identical ranking: tests on both are not independent" if abs(rho) >= 0.9 else ""))
    return pd.DataFrame(rows)


def factor_verdicts(res):
    """One plain-language line per factor: kept / dropped, and what the surviving tests say."""
    rows = []
    P, T = res["pairs"], res["tests"]
    for fk, spec in FACTORS.items():
        pf = P[P.factor == fk]
        tested = T[T.factor == fk]
        real = tested[tested.status == "TESTED"]
        if len(tested) == 0:
            verdict, why = "EXCLUDED", "every link failed a measurability or circularity rule"
        elif len(real) == 0:
            verdict, why = "FLAGGED", "only mechanical links survive (they rise together by construction)"
        elif (real.p_exact <= ALPHA).any():
            verdict, why = "KEPT - pattern found", "at least one independent link is statistically consistent"
        elif (real.spearman_rho.abs() >= SUGGESTIVE_RHO).any():
            verdict, why = "KEPT - suggestive", "a strong but non-significant pattern (n=5)"
        else:
            verdict, why = "KEPT - no link seen", "measurable and tested; no clear link at n=5"
        rows.append(dict(factor=fk, label=spec["label"], verdict=verdict, why=why,
                         pairs_tested=len(tested), pairs_dropped=int(len(pf) - len(tested))))
    return pd.DataFrame(rows)


if __name__ == "__main__":
    r = run()
    pd.set_option("display.width", 250, "display.max_columns", 30, "display.max_colwidth", 90)
    for k in ("measurability", "pairs", "tests", "unit", "factor_verdicts", "exclusions", "redundancy"):
        print(f"\n=== {k} ===")
        print(r[k].to_string(index=False))
