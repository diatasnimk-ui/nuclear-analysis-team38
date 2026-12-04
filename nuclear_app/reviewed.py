"""reviewed.py - the per-reactor isotope lists that were reviewed in the notebooks (the "isotopes_<country>_*" exports).

Files live in data/reviewed/<country>/ (one folder per country, copied from the team's drive export):
    isotopes_<Country>_per_reactor.csv   one row per reactor x isotope (status, half-life, reason, assumed flag, design)
    isotopes_<Country>_summary.csv       one row per isotope (how many reviewed reactors carry it)
Reactors with status "skipped" were left out of the review and have no isotope rows.

`load()` returns one dict per country code, ready for JSON. Half-life strings from the IAEA Live Chart
("704000000.0 Y", "162.88 d", "14.956 h", "109.61 m", "7.13 s") are converted to years here, once.
"""
import re
from functools import lru_cache

import pandas as pd

import config as C

REVIEWED_DIR = C.BASE / "data" / "reviewed"
CODES = {"US": ("usa", "United States of America"), "RU": ("russia", "Russian Federation"), "CN": ("china", "China"),
         "FR": ("france", "France"), "KR": ("korea", "Korea, Republic of")}
UNIT_YEARS = {"Y": 1.0, "d": 1 / 365.25, "h": 1 / 8766, "m": 1 / 525960, "s": 1 / 31557600}
_HL = re.compile(r"^\s*([0-9.]+(?:[eE][+-]?\d+)?)\s*([A-Za-z]+)\s*$")
BANDS = [(1 / 365.25, "< 1 day"), (1, "1 day - 1 year"), (100, "1 - 100 years"), (1e5, "100 - 100,000 years"), (float("inf"), "> 100,000 years")]
GROUP = {"Fission product": "Fission product", "Activation": "Activation"}      # everything else = Actinide (fuel + bred)


def half_life_years(text):
    m = _HL.match(str(text))
    if not m or m.group(2) not in UNIT_YEARS:
        return None
    return float(m.group(1)) * UNIT_YEARS[m.group(2)]


def _s(v):
    """NaN is not valid JSON: blank design fields become null."""
    return None if pd.isna(v) else v


def band_of(years):
    return next(b for lim, b in BANDS if years < lim)


def _read_country(code):
    folder, full = CODES[code]
    path = next((REVIEWED_DIR / folder).glob("*per_reactor.csv"), None)
    if path is None:
        return None
    df = pd.read_csv(path)
    n_reactors = df.reactor.nunique()
    status = df.groupby("reactor").status.first()
    confirmed = status[status != "skipped"].index
    iso = df[df.isotope.notna()].copy()
    iso["years"] = iso.half_life.map(half_life_years)
    iso["group"] = iso.category.map(lambda c: GROUP.get(c, "Actinide"))
    iso["assumed"] = iso.assumed.astype(str).str.lower().isin(["true", "1"])

    rows = []
    for name, g in iso.groupby("isotope"):
        first = g.iloc[0]
        yrs = float(g.years.dropna().iloc[0]) if g.years.notna().any() else None
        rows.append(dict(name=name, group=g.group.mode().iat[0], category=g.category.mode().iat[0], half_life=first.half_life,
                         years=yrs, band=band_of(yrs) if yrs is not None else None, decay=first.decay_mode,
                         reactors=int(g.reactor.nunique()), share=g.reactor.nunique() / max(len(confirmed), 1),
                         assumed_reactors=int(g[g.assumed].reactor.nunique()), iaea=bool((g.iaea_verified == "yes").all()),
                         why=g.reason.dropna().iloc[0] if g.reason.notna().any() else ""))
    rows.sort(key=lambda r: -(r["years"] or 0))
    index = {r["name"]: k for k, r in enumerate(rows)}

    per = iso.groupby("reactor")
    reactors = []
    for name, first in df.groupby("reactor").first().iterrows():
        g = per.get_group(name) if name in per.groups else None
        reactors.append(dict(name=name, status=first.status, family=_s(first.family), fuel=_s(first.fuel), moderator=_s(first.moderator),
                             coolant=_s(first.coolant), burnup=None if pd.isna(first.burnup_MWd_t) else float(first.burnup_MWd_t),
                             n_iso=0 if g is None else len(g), n_assumed=0 if g is None else int(g.assumed.sum()),
                             iso=[] if g is None else sorted(index[i] for i in g.isotope)))
    fam = (df.groupby("reactor").first().loc[confirmed].family.value_counts()).to_dict()
    rep = next((REVIEWED_DIR / folder).glob("*report.md"), None)
    gen = re.search(r"Generated (\d{4}-\d{2}-\d{2})", rep.read_text(encoding="utf-8")) if rep else None
    return dict(code=code, country=full, generated=gen.group(1) if gen else None, reactors_listed=int(n_reactors), reactors_reviewed=int(len(confirmed)),
                reactors_skipped=int(n_reactors - len(confirmed)), rows=int(len(iso)), assumed_rows=int(iso.assumed.sum()),
                iaea_verified_rows=int((iso.iaea_verified == "yes").sum()), families=fam, isotopes=rows, reactors=reactors,
                source=path.name)


@lru_cache(maxsize=1)
def load():
    out = {}
    for code in CODES:
        d = _read_country(code)
        if d:
            out[code] = d
    return out


def summary_for_tests():
    return {c: (d["reactors_reviewed"], len(d["isotopes"])) for c, d in load().items()}
