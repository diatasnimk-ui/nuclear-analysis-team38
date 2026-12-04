"""isotope_data.py - IAEA Live Chart isotope data for the explorer (nuclide chart, ground states, excited levels).

Sources, in the order they are tried:
  ground states : data/cache/ground_states.csv  (IAEA Live Chart API, fields=ground_states, nuclides=all)
  levels        : data/cache/levels_<nuclide>.csv, else a live call  fields=levels&nuclides=<nuclide>
                  (data/isotopes/livechart_levels_135xe.csv is the team's own download for Xe-135 and seeds the cache)
Every result carries a `source` so the page can say where a number came from.
"""
import json
import re

import numpy as np
import pandas as pd

import config as C
import iaea_client as IC

NUC = re.compile(r"^\d{1,3}[a-z]{1,2}$")
LEVEL_COLS = ["idx", "energy", "unc_e", "jp", "half_life", "unc_hl", "unit_hl", "half_life_sec", "decay_1", "decay_1_%", "decay_2", "decay_2_%"]


def norm(nuclide: str) -> str:
    n = str(nuclide).strip().lower().replace("-", "").replace(" ", "")
    m = re.match(r"^([a-z]{1,2})(\d{1,3})$", n)          # "xe135" -> "135xe"
    if m:
        n = m.group(2) + m.group(1)
    if not NUC.match(n):
        raise ValueError("nuclide must look like 135xe or Xe-135")
    return n


def label(nuc: str) -> str:
    m = re.match(r"^(\d+)([a-z]+)$", nuc)
    return f"{m.group(2).capitalize()}-{m.group(1)}"


def _num(v):
    return None if v is None or (isinstance(v, float) and np.isnan(v)) else float(v)


def _txt(v):
    return None if v is None or (isinstance(v, float) and np.isnan(v)) else str(v)


def chart_of_nuclides():
    """Compact table for the nuclide chart: one row per ground state."""
    gs = IC.ground_states()
    gs = gs[gs.get("energy", 0).fillna(0) == 0] if "energy" in gs.columns else gs
    hl = pd.to_numeric(gs["half_life_sec"], errors="coerce")
    ab = pd.to_numeric(gs.get("abundance"), errors="coerce") if "abundance" in gs.columns else pd.Series(np.nan, index=gs.index)
    rows = []
    for (z, n, sym, h, d, a, nuc) in zip(gs.z, gs.n, gs.symbol, hl, gs.decay_1.fillna(""), ab, gs.nuclide):
        rows.append([int(z), int(n), str(sym), None if pd.isna(h) else float(h), str(d), None if pd.isna(a) else float(a), str(nuc)])
    src = str(gs["source"].iloc[0]) if "source" in gs.columns and len(gs) else "unknown"
    extracted = str(gs["extraction_date"].iloc[0]) if "extraction_date" in gs.columns and len(gs) else None
    return dict(source=src, extracted=extracted, cols=["z", "n", "symbol", "half_life_s", "decay", "abundance", "nuclide"], rows=rows)


def ground_state(nuc: str) -> dict | None:
    gs = IC.ground_states()
    sub = gs[gs.nuclide == nuc]
    if sub.empty:
        return None
    r = sub.iloc[0]
    keep = ["z", "n", "symbol", "jp", "half_life", "unit_hl", "half_life_sec", "unc_hls", "decay_1", "decay_1_%", "decay_2", "decay_2_%",
            "abundance", "qbm", "qa", "qec", "sn", "sp", "binding", "atomic_mass", "magnetic_dipole", "electric_quadrupole",
            "ensdfpublicationcut-off", "ensdfauthors", "extraction_date"]
    out = {k: (_num(r[k]) if isinstance(r[k], (int, float, np.floating, np.integer)) else _txt(r[k])) for k in keep if k in r.index}
    out["source"] = str(r.get("source", "iaea"))
    return out


def _clean_levels(df: pd.DataFrame) -> list:
    df = df.copy()
    df.columns = [str(c).strip().lower() for c in df.columns]
    if "ensdf_publication_cut-off" in df.columns:
        df = df.rename(columns={"ensdf_publication_cut-off": "ensdf_cutoff"})
    rec = []
    for _, r in df.iterrows():
        e = pd.to_numeric(r.get("energy"), errors="coerce")
        if pd.isna(e):
            continue
        rec.append(dict(idx=int(r["idx"]) if pd.notna(r.get("idx")) else len(rec), energy_kev=float(e),
                        unc_kev=_num(pd.to_numeric(r.get("unc_e"), errors="coerce")), jp=_txt(r.get("jp")),
                        half_life=_txt(r.get("half_life")), unit=_txt(r.get("unit_hl")),
                        half_life_s=_num(pd.to_numeric(r.get("half_life_sec"), errors="coerce")),
                        decay=_txt(r.get("decay_1")), decay_pct=_num(pd.to_numeric(r.get("decay_1_%"), errors="coerce")),
                        energy_shift=_txt(r.get("energy_shift"))))
    return rec


def levels(nuc: str, refresh=False) -> dict:
    """Excited levels of one nuclide: cache first, live API on request or if nothing is stored."""
    p = C.CACHE_DIR / f"levels_{nuc}.csv"
    err = None
    if refresh or not p.exists():
        try:
            df = IC.fetch_csv({"fields": "levels", "nuclides": nuc})
            C.CACHE_DIR.mkdir(parents=True, exist_ok=True)
            df.to_csv(p, index=False)
            return dict(source="iaea_live", levels=_clean_levels(df), error=None)
        except Exception as e:                                # 403 from a blocked network, offline, unknown nuclide ...
            err = f"{type(e).__name__}: {e}"
    if p.exists():
        return dict(source="cache" + (" (live refresh failed)" if err else ""), levels=_clean_levels(pd.read_csv(p)), error=err)
    return dict(source="none", levels=[], error=err or "no levels stored for this nuclide")


def detail(nuclide: str, refresh=False) -> dict:
    nuc = norm(nuclide)
    return dict(nuclide=nuc, name=label(nuc), ground=ground_state(nuc), **{"levels_data": levels(nuc, refresh)})


def crosscheck(reviewed_isotopes: dict) -> dict:
    """Compare the half-lives in the team's reviewed exports with the IAEA ground-state table."""
    gs = IC.ground_states()
    hl = dict(zip(gs.nuclide, pd.to_numeric(gs.half_life_sec, errors="coerce")))
    rows, ok, bad, missing = [], 0, [], []
    for name, years in reviewed_isotopes.items():
        m = re.match(r"^([A-Za-z]+)-(\d+)", name)
        if not m or years is None:
            continue
        nuc = f"{m.group(2)}{m.group(1).lower()}"
        h = hl.get(nuc)
        if h is None or pd.isna(h):
            missing.append(name)
            continue
        ratio = (years * C.SECONDS_PER_YEAR) / h
        if 0.99 <= ratio <= 1.01:
            ok += 1
        else:
            bad.append(dict(isotope=name, reviewed_years=years, iaea_years=h / C.SECONDS_PER_YEAR, ratio=round(ratio, 4)))
    return dict(checked=ok + len(bad), matching=ok, differing=bad, not_in_table=missing, source=str(gs["source"].iloc[0]) if len(gs) else "")
