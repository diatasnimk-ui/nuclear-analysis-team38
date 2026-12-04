"""iaea_client.py - IAEA Live Chart of Nuclides data API -> pandas.

Service  : https://nds.iaea.org/relnsd/v1/data?fields=<group>&nuclides=<135xe|all>[&parents=..&products=..]
Guide    : https://www-nds.iaea.org/relnsd/vcharthtml/api_v0_guide.html
Groups   : ground_states, levels, gammas, decay_rads, cumulative_fy, independent_fy, bin_beta
Gotchas  : the service returns HTTP 403 unless a browser-like User-Agent is sent; 'nuclides=all' is only
           allowed for ground_states; only one nuclide per request otherwise.

Resolution order for every request:  live API  ->  on-disk cache (data/cache)  ->  built-in fallback table.
Each result carries a `source` so the UI can show where a number came from.
"""
import io
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import pandas as pd

import config as C

BASE_URL = "https://nds.iaea.org/relnsd/v1/data?"
UA = "Mozilla/5.0 (X11; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/115.0"
CACHE_TTL_S = 30 * 24 * 3600
TIMEOUT_S = 25

# Fission-product isotopes the model tracks. Fallback half-lives (s) and U-235 thermal cumulative yields
# (fraction per fission) are standard ENDF/B-VII-class values, used ONLY if the live API is unreachable.
ISOTOPES = {
    #  nuclide : (display,  half_life_s,        cum_yield_U235_thermal, medical/industrial or waste note)
    "85kr":  ("Kr-85",  10.756 * 3.15576e7, 0.00286, "noble gas, reprocessing tracer"),
    "90sr":  ("Sr-90",  28.79 * 3.15576e7,  0.0578,  "heat source, bone seeker"),
    "93zr":  ("Zr-93",  1.53e6 * 3.15576e7, 0.0635,  "long-lived waste"),
    "99mo":  ("Mo-99",  65.94 * 3600,       0.0613,  "parent of Tc-99m (most used medical isotope)"),
    "99tc":  ("Tc-99",  2.111e5 * 3.15576e7, 0.0613, "long-lived waste, mobile in groundwater"),
    "129i":  ("I-129",  1.57e7 * 3.15576e7, 0.00066, "long-lived, volatile"),
    "131i":  ("I-131",  8.0252 * 86400,     0.0289,  "thyroid therapy / accident source term"),
    "135xe": ("Xe-135", 9.14 * 3600,        0.0654,  "dominant reactor poison"),
    "135cs": ("Cs-135", 2.3e6 * 3.15576e7,  0.0654,  "long-lived waste"),
    "137cs": ("Cs-137", 30.08 * 3.15576e7,  0.0622,  "dominant medium-term gamma source"),
    "140ba": ("Ba-140", 12.753 * 86400,     0.0631,  "short-lived, parent of La-140"),
}
# extra reference nuclides for the lookup box (not used in the fission-product model)
REFERENCE = {"235u": 7.04e8 * 3.15576e7, "238u": 4.468e9 * 3.15576e7, "239pu": 24110 * 3.15576e7,
             "241am": 432.6 * 3.15576e7, "60co": 5.2714 * 3.15576e7, "14c": 5730 * 3.15576e7}

_offline_until = 0.0          # after a network failure, skip live calls for 5 min instead of timing out 12 times
STATUS = {"ground_states": "not attempted", "cumulative_fy": "not attempted", "last_error": ""}


def _cache_path(tag):
    C.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    return C.CACHE_DIR / f"{tag}.csv"


def _fresh(p):
    return p.exists() and (time.time() - p.stat().st_mtime) < CACHE_TTL_S


def fetch_csv(params: dict, timeout=TIMEOUT_S) -> pd.DataFrame:
    """One call to the API -> DataFrame. Raises on network / HTTP / empty-body errors."""
    global _offline_until
    if time.time() < _offline_until:
        raise ConnectionError("IAEA API unreachable (backing off for 5 minutes)")
    url = BASE_URL + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError, ConnectionError):
        _offline_until = time.time() + 300
        raise
    if not body.strip() or body.lstrip().startswith("<"):
        raise ValueError("API returned an empty or HTML body")
    return pd.read_csv(io.StringIO(body))


def _normalise_ground_states(df):
    df = df.copy()
    df.columns = [c.strip().lower() for c in df.columns]
    df["nuclide"] = (df["z"] + df["n"]).astype(int).astype(str) + df["symbol"].str.lower()
    return df


def _fallback_ground_states():
    rows = [dict(nuclide=k, symbol=v[0].split("-")[0], half_life_sec=v[1], decay_1="", source="fallback")
            for k, v in ISOTOPES.items()]
    rows += [dict(nuclide=k, symbol=k.lstrip("0123456789").capitalize(), half_life_sec=v, decay_1="", source="fallback")
             for k, v in REFERENCE.items()]
    return pd.DataFrame(rows)


def ground_states(refresh=False) -> pd.DataFrame:
    """All ground states (z, n, symbol, half_life_sec, decay_1, ...). Never raises."""
    p = _cache_path("ground_states")
    if not refresh and _fresh(p):
        STATUS["ground_states"] = "cache"
        return pd.read_csv(p).assign(source="cache")
    try:
        df = _normalise_ground_states(fetch_csv({"fields": "ground_states", "nuclides": "all"}))
        df.to_csv(p, index=False)
        STATUS["ground_states"] = "iaea_live"
        return df.assign(source="iaea_live")
    except Exception as e:                                    # network down, 403, bad schema ...
        STATUS["last_error"] = f"{type(e).__name__}: {e}"
        if p.exists():
            STATUS["ground_states"] = "cache (stale)"
            return pd.read_csv(p).assign(source="cache (stale)")
        STATUS["ground_states"] = "fallback"
        return _fallback_ground_states()


def _reconcile(api_val, fallback):
    """Guard against the API returning percent instead of fraction (or vice-versa)."""
    if api_val is None or not api_val > 0:
        return fallback, "fallback"
    for scale in (1.0, 0.01, 100.0):
        v = api_val * scale
        if 0.2 <= v / fallback <= 5:
            return v, "iaea_live"
    return fallback, "fallback (API value implausible)"


def fission_yield(product: str, parent="235u"):
    """Cumulative thermal fission yield (fraction per fission) from the API; falls back to the table."""
    fb = ISOTOPES[product][2]
    p = _cache_path(f"cfy_{parent}_{product}")
    try:
        if _fresh(p):
            df = pd.read_csv(p)
        else:
            df = fetch_csv({"fields": "cumulative_fy", "parents": parent, "products": product})
            df.to_csv(p, index=False)
        df.columns = [c.strip().lower() for c in df.columns]
        if "cumulative_thermal_fy" in df.columns:             # real API layout: one row per parent nuclide, thermal/fast/14 MeV columns
            pm = "".join(ch for ch in parent if ch.isdigit())
            sub = df[df["a_parent"].astype(str) == pm] if "a_parent" in df.columns else df
            val = pd.to_numeric(sub["cumulative_thermal_fy"], errors="coerce").dropna()
            if len(val):
                return _reconcile(float(val.iloc[0]), fb)
        ycol = next((c for c in df.columns if c in ("cfy", "yield", "cumulative_fy", "fy", "y") or "yield" in c), None)
        ecol = next((c for c in df.columns if "energy" in c or c in ("e", "en")), None)
        if ycol is None:
            return fb, "fallback (unexpected API columns)"
        if ecol is not None:                                  # thermal = lowest incident energy
            df = df.sort_values(ecol)
        val = pd.to_numeric(df[ycol], errors="coerce").dropna()
        return _reconcile(float(val.iloc[0]) if len(val) else None, fb)
    except Exception as e:
        STATUS["last_error"] = f"{type(e).__name__}: {e}"
        return fb, "fallback"


def isotope_table(refresh=False) -> pd.DataFrame:
    """The 11 tracked fission products with half-life (IAEA) and yield (IAEA) + provenance columns."""
    gs = ground_states(refresh)
    gs = gs.set_index("nuclide")
    rows = []
    for nuc, (disp, hl_fb, _y, note) in ISOTOPES.items():
        hl, hl_src = hl_fb, "fallback"
        if nuc in gs.index:
            v = pd.to_numeric(gs.loc[nuc, "half_life_sec"], errors="coerce")
            v = v.iloc[0] if hasattr(v, "iloc") else v
            if pd.notna(v) and v > 0:
                hl, hl_src = float(v), str(gs.loc[nuc, "source"] if "source" in gs.columns else "iaea_live")
                hl_src = hl_src.iloc[0] if hasattr(hl_src, "iloc") else hl_src
        y, y_src = fission_yield(nuc)
        mode = gs.loc[nuc, "decay_1"] if nuc in gs.index and "decay_1" in gs.columns else ""
        rows.append(dict(nuclide=nuc, name=disp, mass_number=int("".join(ch for ch in nuc if ch.isdigit())),
                         half_life_s=hl, half_life_years=hl / C.SECONDS_PER_YEAR, half_life_source=hl_src,
                         yield_u235=y, yield_source=y_src, decay_mode=str(mode) if pd.notna(mode) else "", note=note))
    return pd.DataFrame(rows)


def lookup(nuclide: str, field="ground_states") -> dict:
    """Live proxy for the UI's lookup box: e.g. lookup('137cs')."""
    nuclide = nuclide.strip().lower().replace("-", "")
    if not nuclide.replace(" ", "").isalnum() or len(nuclide) > 7:
        raise ValueError("nuclide must look like 137cs")
    try:
        df = fetch_csv({"fields": field, "nuclides": nuclide})
        return dict(source="iaea_live", rows=json.loads(df.head(50).to_json(orient="records")))
    except Exception as e:
        gs = ground_states()
        sub = gs[gs.nuclide == nuclide]
        return dict(source=f"{STATUS['ground_states']} (live call failed: {e})",
                    rows=json.loads(sub.head(5).to_json(orient="records")))


if __name__ == "__main__":
    print(isotope_table().to_string())
    print(STATUS)
