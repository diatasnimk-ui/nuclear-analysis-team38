"""isotope_map.py - Phase 3: rule-based isotope map for every reactor unit, stored in SQLite.

This is the database version of the Colab notebook `isotope_verifier_colab.ipynb`. The rules (reactor
family classification, fission-product list, activation-product list, burnup thresholds for actinides)
are the same ones the team verified interactively; here they run in "auto" mode for every unit that has
design data, so Phase 4 and Phase 5 have a complete table to read.

IMPORTANT - what "auto" means
  * Every row is a RULE-BASED PROPOSAL. `human_verified = 0` until two team members confirm it in the
    notebook and the exported state files are imported with `import_reviews.py`.
  * `assumed = 1` marks isotopes that rest on a guess (missing fuel/burnup, generic graphite rules ...).
  * Half-lives come from the IAEA Live Chart API when reachable (via iaea_client), else from a built-in
    table of standard values. The source of every half-life is stored in `hl_source`.

Tables written
  isomap_units       one row per unit: design inputs, reactor family, status
  isomap_isotopes    one row per (unit, isotope): category, reason, assumed flag, half-life, lifetime band
  isomap_country     per-country summary used by the comparison and by Phase 4
  isomap_techmix     per-country count of units per reactor family
"""
import math

import numpy as np
import pandas as pd

import config as C
import db
import iaea_client

SPY = C.SECONDS_PER_YEAR

# --------------------------------------------------------------------------------------------------
# Half-lives (years) - standard evaluated values, used only when the IAEA API is unreachable.
# --------------------------------------------------------------------------------------------------
_D, _H, _M, _S = 1 / 365.25, 1 / 8766, 1 / 525960, 1 / SPY
HALF_LIFE_FALLBACK_YEARS = {
    # actinides
    "232th": 1.405e10, "233u": 1.592e5, "234u": 2.455e5, "235u": 7.04e8, "236u": 2.342e7, "238u": 4.468e9,
    "237np": 2.144e6, "238pu": 87.7, "239pu": 24110, "240pu": 6561, "241pu": 14.329, "242pu": 3.75e5,
    "241am": 432.6, "243am": 7370, "242cm": 162.8 * _D, "244cm": 18.11,
    # fission products
    "85kr": 10.756, "90sr": 28.79, "93zr": 1.53e6, "99mo": 65.94 * _H, "99tc": 2.111e5, "106ru": 371.8 * _D,
    "129i": 1.57e7, "131i": 8.0252 * _D, "133xe": 5.2475 * _D, "135xe": 9.14 * _H, "134cs": 2.0648,
    "135cs": 2.3e6, "137cs": 30.08, "144ce": 284.9 * _D, "147pm": 2.6234, "151sm": 90.0,
    # activation products
    "3h": 12.32, "14c": 5700.0, "16n": 7.13 * _S, "22na": 2.6018, "24na": 14.997 * _H, "36cl": 3.01e5,
    "41ar": 109.34 * _M, "54mn": 312.2 * _D, "55fe": 2.737, "58co": 70.86 * _D, "60co": 5.2714, "63ni": 101.2,
}

# lifetime bands, ordered; the label is what the charts and tables show
BANDS = [(1 / 365.25, "< 1 day"), (1.0, "1 day - 1 year"), (100.0, "1 - 100 years"),
         (1e5, "100 - 100,000 years"), (math.inf, "> 100,000 years")]
BAND_LABELS = [b[1] for b in BANDS]
LONG_LIVED_YEARS = 100.0          # "long-lived" = needs repository-scale isolation (about 10 half-lives >= 1000 y)


def band_of(years):
    for upper, label in BANDS:
        if years < upper:
            return label
    return BANDS[-1][1]


# --------------------------------------------------------------------------------------------------
# Rules (ported 1:1 from the Colab verifier)
# --------------------------------------------------------------------------------------------------
DEFAULT_BURNUP = {'GRAPHITE': 15000, 'LWR': 45000, 'PHWR': 7500, 'GCR': 4000, 'RBMK': 22000, 'HTGR': 100000,
                  'FAST': 100000, 'UNKNOWN': 30000}

FISSION_PRODUCTS = [
    ('85kr', 'noble-gas fission product; long-lived release term'),
    ('90sr', 'major long-term heat/dose fission product in spent fuel'),
    ('93zr', 'long-lived waste fission product'),
    ('99mo', 'short-lived; parent of Tc-99m (main medical isotope)'),
    ('99tc', 'long-lived, mobile waste fission product'),
    ('106ru', 'medium-lived fission product (reprocessing / cooling-time relevant)'),
    ('129i', 'very long-lived iodine waste fission product'),
    ('131i', 'short-lived iodine; operating-reactor release / thyroid dose'),
    ('133xe', 'short-lived noble gas; operating-reactor release'),
    ('135xe', 'strongest neutron poison; reactor-physics relevant'),
    ('134cs', 'activation of fission-product Cs-133 (burnup indicator)'),
    ('135cs', 'very long-lived caesium isotope'),
    ('137cs', 'dominant medium-lived dose/heat fission product'),
    ('144ce', 'medium-lived fission product (decay heat)'),
    ('147pm', 'medium-lived fission product'),
    ('151sm', 'long-lived neutron-absorbing fission product'),
]
ACTIVATION = {
    'LWR': [('3h', 'tritium: ternary fission + boron/lithium activation in coolant'),
            ('14c', 'N-14(n,p) in coolant / fuel impurities'),
            ('16n', 'O-16(n,p) in water: dominant short-lived coolant activity'),
            ('60co', 'corrosion/activation product of structural steel'),
            ('58co', 'corrosion/activation product (nickel alloys)'),
            ('54mn', 'corrosion/activation product (steel)'),
            ('55fe', 'corrosion/activation product (steel)'),
            ('63ni', 'long-lived activation product of nickel alloys')],
    'PHWR': [('3h', 'tritium from deuterium capture: dominant D2O activation product'),
             ('14c', 'N-14(n,p) / O-17(n,a) in heavy water & cover gas'),
             ('16n', 'short-lived coolant activity'),
             ('41ar', 'Ar-40 activation in air (calandria vault)'),
             ('60co', 'structural activation; also isotope-production product if cobalt adjusters are used'),
             ('55fe', 'corrosion/activation product'), ('54mn', 'corrosion/activation product'),
             ('63ni', 'long-lived activation product')],
    'GCR': [('3h', 'tritium from lithium impurities / ternary fission'),
            ('14c', 'graphite moderator + CO2 coolant: main long-lived activation product'),
            ('36cl', 'chlorine impurity in graphite'), ('41ar', 'Ar-40 activation in air / coolant gas'),
            ('60co', 'structural steel activation'), ('55fe', 'steel activation'), ('63ni', 'steel activation')],
    'RBMK': [('3h', 'tritium (graphite Li impurity + ternary fission)'),
             ('14c', 'graphite moderator: main long-lived activation product'),
             ('36cl', 'chlorine impurity in graphite'), ('16n', 'short-lived coolant activity'),
             ('60co', 'corrosion/activation product'), ('54mn', 'corrosion/activation product')],
    'HTGR': [('3h', 'tritium (Li-6 / He-3 reactions, ternary fission)'),
             ('14c', 'graphite moderator/reflector activation'),
             ('60co', 'steel (metallic internals) activation'), ('63ni', 'steel activation')],
    'GRAPHITE': [('3h', 'tritium (graphite Li impurity + ternary fission)'),
                 ('14c', 'graphite moderator: main long-lived activation product'),
                 ('36cl', 'chlorine impurity in graphite'), ('60co', 'structural steel activation')],
    'FAST': [('22na', 'long-lived sodium activation product (Na-23(n,2n))'),
             ('24na', 'short-lived sodium activation: primary-circuit activity'),
             ('3h', 'tritium (ternary fission, boron absorber)'), ('54mn', 'steel corrosion/activation product'),
             ('60co', 'steel activation')],
}
UNKNOWN_ACT = ACTIVATION['LWR'][:4]


def _pretty(key):
    n = "".join(ch for ch in key if ch.isdigit())
    return f"{key[len(n):].capitalize()}-{n}"


def classify(d):
    """-> (family, note, inferred_with_burnup). Mirrors the verifier; also reports whether the family
    had to be guessed using burnup (needed by Phase 4's circularity test)."""
    f, m, c = d.get('fuel'), d.get('moderator'), d.get('coolant')
    if not any([f, m, c]):
        return 'NO_DATA', '', False
    if m == 'GRAPHITE':
        if c == 'CO2':
            return 'GCR', '', False
        if c == 'H2O':
            return 'RBMK', '', False
        if c == 'HE':
            return 'HTGR', '', False
        if c == 'OTHER':
            return 'HTGR', "coolant coded 'OTHER' in file - assumed helium (HTGR)", False
        return 'GRAPHITE', 'graphite-moderated but coolant missing - generic graphite rules', False
    if m == 'D2O':
        return 'PHWR', '', False
    if m == 'H2O':
        return 'LWR', '', False
    if m is None and c is None and f:
        bu = d.get('burnup_MWd_t') or 0
        if f in ('UO2/PUO2', 'OTHER') or bu >= 60000:
            return 'FAST', 'no moderator/coolant in file - assumed liquid-metal fast reactor', bu >= 60000 and f not in ('UO2/PUO2', 'OTHER')
        return 'UNKNOWN', 'moderator and coolant missing - could be fast, heavy-water or gas type', False
    return 'UNKNOWN', 'design fields incomplete', False


def propose_isotopes(d, family):
    out, seen = [], set()

    def add(key, cat, why, assumed=False):
        if key not in seen:
            seen.add(key)
            out.append(dict(nuclide=key, category=cat, why=why, assumed=bool(assumed)))

    fuel = d.get('fuel') or 'UO2'
    assumed_fuel = d.get('fuel') is None
    bu = d.get('burnup_MWd_t')
    bu_assumed = bu is None or (isinstance(bu, float) and np.isnan(bu))
    if bu_assumed:
        bu = DEFAULT_BURNUP.get(family, 30000)
    note = f'; burnup UNKNOWN, assumed {bu:,.0f}' if bu_assumed else f'; burnup {bu:,.0f}'
    natural = fuel == 'U'
    add('235u', 'Fuel (initial)', f'fissile fuel component ({fuel})', assumed_fuel)
    add('238u', 'Fuel (initial)', 'fertile fuel component', assumed_fuel)
    if fuel == 'UO2/THO2':
        add('232th', 'Fuel (initial)', 'thorium fertile material (UO2/ThO2 fuel)')
        add('233u', 'Actinide (bred)', 'bred from Th-232 (fissile)')
    if fuel in ('UO2/MOX', 'UO2/PUO2'):
        for k in ('239pu', '240pu', '241pu', '242pu', '238pu'):
            add(k, 'Fuel (initial)', f'plutonium in {fuel} fuel')
    add('239pu', 'Actinide (bred)', 'bred from U-238 capture' + note, bu_assumed)
    if bu >= 3000:
        add('240pu', 'Actinide (bred)', 'successive neutron capture on Pu-239' + note, bu_assumed)
    if not natural:
        add('234u', 'Actinide', 'present in enriched uranium', assumed_fuel)
    if bu >= 10000 and not natural:
        add('236u', 'Actinide (bred)', 'neutron capture on U-235' + note, bu_assumed)
    if bu >= 15000:
        for k in ('241pu', '242pu', '238pu'):
            add(k, 'Actinide (bred)', 'higher plutonium isotopes at this burnup' + note, bu_assumed)
    if bu >= 20000:
        add('237np', 'Actinide (bred)', 'minor actinide' + note, bu_assumed)
        add('241am', 'Actinide (bred)', 'minor actinide (Pu-241 decay)' + note, bu_assumed)
    if bu >= 30000:
        for k in ('243am', '242cm', '244cm'):
            add(k, 'Actinide (bred)', 'minor actinide at high burnup' + note, bu_assumed)
    for k, why in FISSION_PRODUCTS:
        add(k, 'Fission product', why)
    for k, why in ACTIVATION.get(family, UNKNOWN_ACT):
        add(k, 'Activation', why, family == 'GRAPHITE' or family not in ACTIVATION)
    return out, bool(bu_assumed), assumed_fuel


# --------------------------------------------------------------------------------------------------
def half_life_years(keys):
    """-> DataFrame(nuclide, half_life_years, hl_source). IAEA (live/cache) first, built-in table second."""
    gs = iaea_client.ground_states()
    gs = gs.drop_duplicates("nuclide").set_index("nuclide")
    rows = []
    for k in keys:
        yrs, src = None, None
        if k in gs.index and gs.loc[k].get("source") in ("iaea_live", "cache", "cache (stale)"):
            v = pd.to_numeric(gs.loc[k, "half_life_sec"], errors="coerce")
            if pd.notna(v) and v > 0:
                yrs, src = float(v) / SPY, str(gs.loc[k, "source"])
        if yrs is None:
            yrs, src = HALF_LIFE_FALLBACK_YEARS[k], "fallback (built-in table)"
        rows.append(dict(nuclide=k, half_life_years=yrs, hl_source=src))
    return pd.DataFrame(rows)


def _opt(v):
    return None if v is None or (isinstance(v, float) and np.isnan(v)) else v


def design_from_row(r):
    up = lambda x: str(x).strip().upper() if _opt(x) is not None and str(x).strip() not in ("", "-") else None
    bu = _opt(r.get("Average discharge burnup [MWd/t]"))
    return dict(fuel=up(r.get("Fuel material")), moderator=up(r.get("Moderator material")),
                coolant=up(r.get("Coolant type")), burnup_MWd_t=float(bu) if bu is not None else None)


def build_map(units: pd.DataFrame, unit_map: pd.DataFrame):
    """Pure function: design rows + unit->country -> (units_df, isotopes_df). Used by build() and the tests."""
    focus = unit_map[unit_map.in_focus == 1][["unit", "country"]]
    design = units.drop(columns=["country"], errors="ignore").set_index("unit")
    unit_rows, iso_rows = [], []
    for _, u in focus.iterrows():
        d = design_from_row(design.loc[u.unit]) if u.unit in design.index else dict(fuel=None, moderator=None, coolant=None, burnup_MWd_t=None)
        family, note, inferred_bu = classify(d)
        base = dict(unit=u.unit, country=u.country, fuel=d["fuel"], moderator=d["moderator"], coolant=d["coolant"],
                    burnup_mwd_t=d["burnup_MWd_t"], family=family, family_note=note,
                    family_inferred_with_burnup=int(inferred_bu), human_verified=0)
        if family == "NO_DATA":
            unit_rows.append({**base, "status": "no design data", "n_isotopes": 0, "burnup_assumed": None})
            continue
        props, bu_assumed, _ = propose_isotopes(d, family)
        unit_rows.append({**base, "status": "auto (rule-based, not human verified)", "n_isotopes": len(props),
                          "burnup_assumed": int(bu_assumed)})
        for p in props:
            iso_rows.append(dict(unit=u.unit, country=u.country, family=family, **p))
    U, I = pd.DataFrame(unit_rows), pd.DataFrame(iso_rows)
    hl = half_life_years(sorted(I.nuclide.unique()))
    I = I.merge(hl, on="nuclide", how="left")
    I["half_life_s"] = I.half_life_years * SPY
    I["name"] = I.nuclide.map(_pretty)
    I["band"] = I.half_life_years.map(band_of)
    I["long_lived"] = (I.half_life_years >= LONG_LIVED_YEARS).astype(int)
    I["assumed"] = I.assumed.astype(int)
    I["human_verified"] = 0
    return U, I


def country_summary(U, I):
    rows = []
    for c in C.FOCUS:
        u = U[U.country == c]
        mapped = u[u.status.str.startswith("auto")]
        i = I[I.country == c]
        per_unit = i.groupby("unit").agg(n=("nuclide", "size"), long_share=("long_lived", "mean"),
                                         med=("half_life_years", lambda s: float(np.median(np.log10(s)))))
        rows.append(dict(
            country=c, short_name=C.SHORT[c], units_total=len(u), units_mapped=len(mapped),
            units_no_design=int((u.status == "no design data").sum()),
            mean_isotopes_per_unit=float(per_unit.n.mean()),
            share_long_lived=float(per_unit.long_share.mean()),          # unit-weighted mean share with t1/2 >= 100 y
            median_log10_halflife_yrs=float(per_unit.med.mean()),
            share_assumed_rows=float(i.assumed.mean()),
            units_burnup_assumed=int(mapped.burnup_assumed.fillna(0).sum()),
            distinct_isotopes=int(i.nuclide.nunique()),
            human_verified_units=int(u.human_verified.sum())))
    return pd.DataFrame(rows)


def tech_mix(U):
    m = U[U.status.str.startswith("auto")]
    t = m.groupby(["country", "family"]).size().rename("units").reset_index()
    tot = t.groupby("country").units.transform("sum")
    t["share"] = t.units / tot
    return t


def build_and_store():
    units = db.read("reactor_design_units")
    unit_map = db.read("unit_country_map")
    U, I = build_map(units, unit_map)
    db.write(U, "isomap_units")
    db.write(I, "isomap_isotopes")
    db.write(country_summary(U, I), "isomap_country")
    db.write(tech_mix(U), "isomap_techmix")
    return U, I


if __name__ == "__main__":
    U, I = build_and_store()
    pd.set_option("display.width", 220, "display.max_columns", 30)
    print(U.groupby(["country", "family"]).size().unstack(fill_value=0))
    print(db.read("isomap_country").T)
    print(I.hl_source.value_counts())
