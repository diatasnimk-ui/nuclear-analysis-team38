"""harmonize.py - Step 1: turn the 14 IAEA PRIS exports into ONE harmonized, 5-country data set.

Pipeline
  1. discover   find data.xlsx ... data (13).xlsx (also accepts the data__N_.xlsx upload spelling)
  2. parse      four physical layouts -> tidy DataFrames (flat / long3 / matrix / wide_unit)
  3. audit      for every dataset: key dimension, rows, which of the 5 focus countries it covers,
                which columns are populated, whether it duplicates another file
  4. harmonize  keep only datasets AND columns that exist for all five countries, drop the rest
  5. derive     country_core table (+ design summary from the per-reactor file)
  6. store      everything cleaned goes into SQLite (see db.py for table list)

Run:  python harmonize.py            (rebuilds data/nuclear.db)
"""
import re
import sqlite3
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

import config as C
from unit_country_map import country_of

warnings.filterwarnings("ignore")

# ----------------------------------------------------------------------------------------------
# 0. What each file IS (determined by reading the 'Applied filters' text and the headers)
# ----------------------------------------------------------------------------------------------
REGISTRY = {
    0:  dict(name="world_capacity_by_status_v1", key="Year",    role="context",  note="Net capacity by year & status. Exact duplicate of file 1 (only the header text differs)."),
    1:  dict(name="world_capacity_by_status",    key="Year",    role="context",  note="Net capacity (MW) by year, Operational / Suspended."),
    2:  dict(name="reactor_design",              key="Unit",    role="country*", note="Design characteristics, one column per reactor. No country column -> mapped by name."),
    3:  dict(name="world_lifetime_by_year",      key="Year",    role="context",  note="World lifetime generation (TWh) & operated capacity (GW) by year."),
    4:  dict(name="country_fleet",               key="Country", role="country",  note="Current fleet totals per country: reactors, lifetime GWh, MW, reactor-years."),
    5:  dict(name="world_revisions",             key="Year",    role="context",  note="Capacity-revision export: only the Year column is populated."),
    6:  dict(name="world_generation_by_year",    key="Year",    role="context",  note="World capacity (MW) and electricity produced (MWh) by year."),
    7:  dict(name="world_age_groups",            key="Age group", role="context", note="Fleet by age band."),
    8:  dict(name="world_age_single_year",       key="Age",     role="context",  note="Fleet by single year of age."),
    9:  dict(name="world_performance_by_year",   key="Year",    role="context",  note="Load factor, availability, forced-loss rate by year."),
    10: dict(name="country_first_units",         key="Country", role="country",  note="Earliest dates + historic (all-status) capacity per country."),
    11: dict(name="nonelectric_by_country",      key="Country", role="country",  note="District heating / desalination / process heat - only countries that do it."),
    12: dict(name="nonelectric_by_country_gwh",  key="Country", role="country",  note="Same, with GWh and thermal MW - only countries that do it."),
    13: dict(name="nonelectric_by_year",         key="Year",    role="context",  note="World non-electric applications by year."),
}

# canonical column names for the country-keyed files we actually use
COLMAP = {
    4:  {"Number of reactors": "reactors_operating", "Lifetime generation GWh": "lifetime_gwh",
         "Operated capacity MW(e)": "capacity_mw", "Age": "reactor_years"},
    10: {"Construction Date": "first_construction_date", "Grid Date": "first_grid_date",
         "Gross electrical capacity MW(e)": "hist_gross_mw", "Net electrical capacity MW(e)": "hist_net_mw",
         "Operating experience": "hist_operating_experience_raw"},
}

_INVISIBLE = re.compile(r"[\u200b-\u200f\u2060\u202a-\u202e\ufeff]")


def clean_label(x):
    return _INVISIBLE.sub("", str(x)).strip()


def slug(x):
    return re.sub(r"[^0-9a-z]+", "_", clean_label(x).lower()).strip("_")


def to_number(x):
    """'24 366' (narrow no-break space thousands sep), '-', '' -> float / NaN."""
    if isinstance(x, (int, float, np.number)):
        return float(x)
    s = _INVISIBLE.sub("", str(x))
    s = re.sub(r"[\s\u00a0\u202f]", "", s)
    if s in ("", "-", "nan", "None"):
        return np.nan
    try:
        return float(s)
    except ValueError:
        return np.nan


# ----------------------------------------------------------------------------------------------
# 1. discover
# ----------------------------------------------------------------------------------------------
_PAT = re.compile(r"^data(?:\s\((\d+)\)|__(\d+)_)?\.xlsx$", re.I)


def discover(raw_dir: Path) -> dict:
    found = {}
    for p in Path(raw_dir).glob("*.xlsx"):
        m = _PAT.match(p.name)
        if m:
            found[int(m.group(1) or m.group(2) or 0)] = p
    missing = sorted(set(range(14)) - set(found))
    if missing:
        raise FileNotFoundError(f"Missing export files #{missing} in {raw_dir}")
    return dict(sorted(found.items()))


# ----------------------------------------------------------------------------------------------
# 2. parse (returns tidy df + 'Applied filters' text)
# ----------------------------------------------------------------------------------------------
def _read_raw(path):
    return pd.read_excel(path, header=None)


def _pull_filters(raw):
    """Return (filters_text, raw without the 'Applied filters' cell)."""
    txt = ""
    mask = raw.iloc[:, 0].astype(str).str.startswith("Applied filters")
    if mask.any():
        txt = " | ".join(raw.loc[mask, 0].astype(str).str.replace("Applied filters:", "", regex=False)
                         .str.replace("\\n", "; ").str.replace("\n", "; ").str.strip())
        raw = raw.loc[~mask]
    return txt, raw


def parse_flat(path, fid):
    """Header row = first row with >= 2 filled cells; body ends at first fully blank row."""
    raw = _read_raw(path)
    filters, raw = _pull_filters(raw)
    nn = raw.notna().sum(axis=1)
    hdr = nn[nn >= 2].index[0]
    body = raw.loc[hdr:]
    blank = body.index[body.isna().all(axis=1)]
    if len(blank):
        body = body.loc[:blank[0] - 1]
    cols, seen = [], {}
    for c in body.iloc[0]:
        c = clean_label(c)
        if c.endswith("[Year]"):
            c = "Year"
        seen[c] = seen.get(c, 0) + 1
        cols.append(c if seen[c] == 1 else f"{c}__{seen[c]}")
    df = body.iloc[1:].copy()
    df.columns = cols
    df = df.reset_index(drop=True)
    return df, filters


def parse_matrix(path, fid):
    """Files 12/13: 3 header rows (group / label / key) with 'Matrix Value' placeholders."""
    raw = _read_raw(path)
    filters, raw = _pull_filters(raw)
    grp = raw.iloc[0].ffill().map(clean_label)
    lab = raw.iloc[1].map(clean_label)
    key = clean_label(raw.iloc[2, 0])
    cols = [key] + [slug(f"{g}_{l}") for g, l in zip(grp.iloc[1:], lab.iloc[1:])]
    body = raw.iloc[3:].copy()
    body.columns = cols
    body = body.dropna(how="all").reset_index(drop=True)
    for c in cols[1:]:
        body[c] = body[c].map(to_number)
    return body, filters


def parse_wide_units(path, fid):
    """File 2: characteristics in rows, one column per reactor -> long (unit, characteristic, value)."""
    raw = _read_raw(path)
    filters, raw = _pull_filters(raw)
    units = raw.iloc[0, 3:].map(clean_label).tolist()
    rows = []
    for i in range(2, len(raw)):
        group, sub, char = (raw.iloc[i, 0], raw.iloc[i, 1], raw.iloc[i, 2])
        char = clean_label(char) if pd.notna(char) else ""
        if char in ("", "Total", "nan"):
            continue          # 'Total' rows are roll-ups whose cells repeat a child row
        for u, v in zip(units, raw.iloc[i, 3:]):
            rows.append((u, clean_label(group), clean_label(sub), char,
                         None if (pd.isna(v) or str(v).strip() in ("-", "")) else clean_label(v)))
    long = pd.DataFrame(rows, columns=["unit", "group", "subgroup", "characteristic", "value"])
    long["country"] = long["unit"].map(country_of)
    return long, filters


def parse_file(fid, path):
    first = _read_raw(path).iloc[0, 0]
    if str(first).strip() == "Unit":
        return "wide_unit", *parse_wide_units(path, fid)
    if str(first).strip() == "Column Group":
        return "matrix", *parse_matrix(path, fid)
    return "flat", *parse_flat(path, fid)


# ----------------------------------------------------------------------------------------------
# 3-4. tidy typing + audit
# ----------------------------------------------------------------------------------------------
def type_flat(df, fid):
    df = df.copy()
    key = REGISTRY[fid]["key"]
    for c in df.columns:
        if c == key and key in ("Country", "Age group"):
            df[c] = df[c].map(clean_label)
            continue
        if "date" in c.lower():
            df[c] = pd.to_datetime(df[c], errors="coerce")
            continue
        has_str = df[c].map(lambda v: isinstance(v, str)).any()      # pandas 3 uses a string dtype, so test values
        if has_str:
            conv = df[c].map(to_number)
            if conv.isna().sum() > df[c].isna().sum():                # conversion would destroy text -> keep text
                df[c] = df[c].map(lambda v: None if pd.isna(v) else clean_label(v))
            else:
                df[c] = pd.to_numeric(conv, errors="coerce")
        else:
            df[c] = pd.to_numeric(df[c], errors="coerce")
    return df


def audit_flat(fid, df, layout, filters, seen_hashes):
    meta = REGISTRY[fid]
    key = meta["key"]
    d = df.copy()
    is_total = d[key].astype(str).str.strip().str.lower().eq("total") if key in d else pd.Series(False, index=d.index)
    d = d.loc[~is_total]
    row = dict(file_id=fid, file_name=meta["name"], layout=layout, key_dimension=key, role=meta["role"],
               rows=len(d), columns_total=len(df.columns), note=meta["note"], filters=filters)
    populated = [c for c in d.columns if c != key and d[c].notna().any()]
    row["columns_populated"] = len(populated)
    row["columns_empty"] = len(d.columns) - 1 - len(populated)
    h = pd.util.hash_pandas_object(d.reset_index(drop=True), index=False).sum()
    row["duplicate_of"] = seen_hashes.get(h)
    seen_hashes.setdefault(h, fid)
    if key == "Country":
        present = [c for c in C.FOCUS if c in set(d[key])]
        row["focus_present"] = len(present)
        row["focus_missing"] = ", ".join(c for c in C.FOCUS if c not in present)
    return row, d, populated


def build(raw_dir=None, db_path=None, verbose=True):
    raw_dir = raw_dir or C.RAW_DIR
    db_path = Path(db_path or C.DB_PATH)
    files = discover(raw_dir)
    log = (lambda *a: print(*a)) if verbose else (lambda *a: None)

    audits, col_audit, tables, ctx = [], [], {}, {}
    seen_hashes, design_long = {}, None

    for fid, path in reversed(list(files.items())):
        layout, df, filters = parse_file(fid, path)
        if layout == "wide_unit":
            design_long = df
            meta = REGISTRY[fid]
            n_units = df["unit"].nunique()
            mapped = df.drop_duplicates("unit")["country"].isin(C.FOCUS).sum()
            audits.append(dict(file_id=fid, file_name=meta["name"], layout=layout, key_dimension="Unit",
                               role=meta["role"], rows=n_units, columns_total=n_units,
                               columns_populated=int(df.groupby("characteristic")["value"].apply(lambda s: s.notna().any()).sum()),
                               columns_empty=0, note=meta["note"], filters=filters, duplicate_of=None,
                               focus_present=int(df[df.country.isin(C.FOCUS)]["country"].nunique()),
                               focus_missing=", ".join(c for c in C.FOCUS if c not in set(df.country.dropna()))))
            log(f"[{fid:>2}] {meta['name']:<30} wide_unit  units={n_units}  mapped_to_focus={mapped}")
            continue
        if layout == "flat":
            df = type_flat(df, fid)
        a, d, populated = audit_flat(fid, df, layout, filters, seen_hashes)
        audits.append(a)
        for c in d.columns:
            if c == REGISTRY[fid]["key"]:
                continue
            col_audit.append(dict(file_id=fid, file_name=REGISTRY[fid]["name"], column=c,
                                  non_null=int(d[c].notna().sum()), of=len(d), populated=bool(d[c].notna().any())))
        log(f"[{fid:>2}] {REGISTRY[fid]['name']:<30} {layout:<9} rows={a['rows']:<4} "
            f"focus={a.get('focus_present', '-')}/5 dup_of={a['duplicate_of']}")
        tables[fid] = (d, populated)

    audit_df = pd.DataFrame(audits).sort_values('file_id').reset_index(drop=True)
    colaudit_df = pd.DataFrame(col_audit)

    # ---------------- harmonize country-keyed tabular files (4, 10; 11/12 fail the 5/5 test) -------------
    core = pd.DataFrame({"country": C.FOCUS}).set_index("country")
    verdicts = []
    for fid in (4, 10, 11, 12):
        d, populated = tables[fid]
        key = "Country"
        sub = d[d[key].isin(C.FOCUS)].set_index(key)
        covers_all = len(sub) == len(C.FOCUS)
        if not covers_all:
            missing = [c for c in C.FOCUS if c not in sub.index]
            verdicts.append(dict(file_id=fid, file_name=REGISTRY[fid]["name"], decision="EXCLUDED",
                                 reason=f"missing countries: {', '.join(missing)}", columns_kept=""))
            continue
        keep = [c for c in sub.columns if sub[c].notna().all()]
        dropped = [c for c in sub.columns if c not in keep]
        sub = sub[keep].rename(columns=COLMAP.get(fid, {}))
        core = core.join(sub)
        verdicts.append(dict(file_id=fid, file_name=REGISTRY[fid]["name"], decision="KEPT",
                             reason=f"all 5 countries present; dropped {len(dropped)} column(s) not filled for all 5: "
                                    f"{', '.join(dropped) if dropped else 'none'}",
                             columns_kept=", ".join(sub.columns)))

    # ---------------- reactor design (file 2): common characteristics across the 5 countries -------------
    dl_all = design_long[design_long.country.isin(C.FOCUS)].copy()
    # Denominator = units that report ANY design data. Planned / cancelled / never-built units are listed
    # in the export with every field blank; counting them would punish a country for its paperwork.
    reporting = dl_all.groupby("unit")["value"].apply(lambda s: s.notna().any())
    reporting_units = set(reporting[reporting].index)
    dl = dl_all[dl_all.unit.isin(reporting_units)].copy()
    cov = (dl.assign(has=dl.value.notna())
             .groupby(["characteristic", "country"])["has"].mean().unstack().reindex(columns=C.FOCUS))
    n_units = dl_all.drop_duplicates("unit").groupby("country").size().reindex(C.FOCUS)
    keep_chars = cov.index[(cov >= C.MIN_DESIGN_COVERAGE).all(axis=1)].tolist()
    drop_chars = [c for c in cov.index if c not in keep_chars]
    cov_out = cov.copy()
    cov_out["kept"] = cov_out.index.isin(keep_chars)
    cov_out = cov_out.reset_index()

    dl_keep = dl[dl.characteristic.isin(keep_chars)].copy()
    dl_keep["value_num"] = dl_keep["value"].map(lambda v: to_number(v) if v is not None else np.nan)
    # a characteristic is numeric if most of its non-null values parse as numbers
    ratio = dl_keep.groupby("characteristic").apply(lambda g: g.value_num.notna().sum() / max(g.value.notna().sum(), 1))
    numeric_chars = ratio.index[ratio >= 0.8].tolist()
    dl_keep["kind"] = np.where(dl_keep.characteristic.isin(numeric_chars), "numeric", "categorical")

    summ = []
    for (ctry, ch), g in dl_keep.groupby(["country", "characteristic"]):
        g = g[g.value.notna()]
        if g.empty:
            continue
        if ch in numeric_chars:
            x = g.value_num.dropna()
            summ.append(dict(country=ctry, characteristic=ch, kind="numeric", n=len(x), mean=x.mean(),
                             median=x.median(), min=x.min(), max=x.max(), mode=None, mode_share=np.nan))
        else:
            vc = g.value.value_counts()
            summ.append(dict(country=ctry, characteristic=ch, kind="categorical", n=len(g), mean=np.nan,
                             median=np.nan, min=np.nan, max=np.nan, mode=vc.index[0], mode_share=vc.iloc[0] / len(g)))
    design_summary = pd.DataFrame(summ)

    # pull the headline design fields into country_core (only if they survived the 5/5 test)
    def pick(char, col, how="mean"):
        s = design_summary[design_summary.characteristic == char].set_index("country")[how]
        if len(s) == len(C.FOCUS):
            core[col] = s
    pick("Average discharge burnup [MWd/t]", "design_mean_burnup_mwd_t")
    pick("Average discharge burnup [MWd/t]", "design_median_burnup_mwd_t", "median")   # robust to fast-reactor outliers
    pick("Average fuel enrichment [% of U235]", "design_mean_enrichment_pct")
    pick("Fuel material", "design_dominant_fuel", "mode")
    pick("Moderator material", "design_dominant_moderator", "mode")
    pick("Coolant type", "design_dominant_coolant", "mode")
    core["design_units_listed"] = n_units
    core["design_units_reporting"] = dl.drop_duplicates("unit").groupby("country").size().reindex(C.FOCUS)
    verdicts.append(dict(file_id=2, file_name="reactor_design", decision="KEPT (partial)",
                         reason=f"{len(keep_chars)} of {len(cov)} characteristics reach >= {C.MIN_DESIGN_COVERAGE:.0%} "
                                f"coverage in every country; dropped: {', '.join(drop_chars) or 'none'}",
                         columns_kept=", ".join(keep_chars)))

    # ---------------- derived metrics (same definitions as phase1_baseline.py, plus 2 fixes) ---------------
    core["capacity_gw"] = core.capacity_mw / 1000
    core["lifetime_twh"] = core.lifetime_gwh / 1000
    core["avg_reactor_age_yrs"] = core.reactor_years / core.reactors_operating
    core["lifetime_twh_per_gw"] = core.lifetime_twh / core.capacity_gw           # NOT annual: grows with age
    core["implied_load_factor"] = core.lifetime_twh / (core.capacity_gw * core.avg_reactor_age_yrs * 8.766)
    core["first_unit_lead_time_yrs"] = (core.first_grid_date - core.first_construction_date).dt.days / 365.25
    core["first_construction_year"] = core.first_construction_date.dt.year
    core["first_grid_year"] = core.first_grid_date.dt.year
    if "hist_operating_experience_raw" in core:
        def parse_exp(s):
            m = re.match(r"\s*(\d+)\s*years?\s*(?:(\d+)\s*months?)?", str(s))
            return int(m.group(1)) + (int(m.group(2)) / 12 if m.group(2) else 0) if m else np.nan
        core["hist_operating_experience_yrs"] = core.hist_operating_experience_raw.map(parse_exp)
        core = core.drop(columns="hist_operating_experience_raw")
    core["hist_vs_current_net_mw_gap"] = core.hist_net_mw - core.capacity_mw
    core = core.reset_index()
    core["short_name"] = core.country.map(C.SHORT)

    # the "common fields" guarantee, verified:
    assert core.notna().all().all(), f"harmonized table has nulls: {core.columns[core.isna().any()].tolist()}"

    # ---------------- context tables (world-level; no country dimension) ----------------
    def ctx_year(fid, rename=None):
        d = tables[fid][0].copy()
        d = d[d[REGISTRY[fid]["key"]].astype(str).str.lower() != "total"]
        d = d.dropna(axis=1, how="all")
        return d.rename(columns=rename or {})
    c1 = ctx_year(1).rename(columns={"Selected Value": "net_capacity_mw"})
    c1["Year"] = pd.to_numeric(c1["Year"], errors="coerce")
    world_cap = (c1.pivot_table(index="Year", columns="Status", values="net_capacity_mw", aggfunc="sum")
                   .fillna(0).reset_index())
    world_cap.columns = ["year"] + [slug(c) + "_mw" for c in world_cap.columns[1:]]
    ctx["ctx_world_capacity_by_status"] = world_cap

    ctx["ctx_world_lifetime_by_year"] = ctx_year(3).rename(columns={
        "Year": "year", "Lifetime generation TWh": "lifetime_twh", "Operated capacity GW(e)": "capacity_gw"})
    ctx["ctx_world_generation_by_year"] = ctx_year(6).rename(columns={
        "Year": "year", "Operated capacity MW(e)": "capacity_mw", "Electricity produced MWh": "electricity_mwh"})
    perf = ctx_year(9)
    perf.columns = ["year" if c == "Year" else slug(c) for c in perf.columns]
    ctx["ctx_world_performance_by_year"] = perf
    ag = ctx_year(7)
    ctx["ctx_world_age_groups"] = ag.rename(columns={"Age group": "age_group", "Number of reactors": "reactors",
                                                     "Net electrical capacity MW(e)": "net_mw",
                                                     "Operating experience": "operating_experience_yrs", "Age__2": "reactor_years"})
    ag_cols = {c: slug(c) for c in ctx["ctx_world_age_groups"].columns}
    ctx["ctx_world_age_groups"].columns = [ag_cols[c] for c in ctx["ctx_world_age_groups"].columns]
    a8 = ctx_year(8)
    a8.columns = [slug(c) for c in a8.columns]
    ctx["ctx_world_age_single_year"] = a8
    for fid in (11, 12, 13):
        d = tables[fid][0].dropna(axis=1, how="all")
        d.columns = [slug(c) for c in d.columns]
        ctx[f"ctx_{REGISTRY[fid]['name']}"] = d

    # sanity: unit consistency between files (current fleet capacity from file 4 vs world series)
    audit_df["decision"] = audit_df.file_id.map({v["file_id"]: v["decision"] for v in verdicts}).fillna(
        audit_df.role.map({"context": "CONTEXT (no country dimension)"}))
    verdict_df = pd.DataFrame(verdicts)
    audit_df.loc[audit_df.duplicate_of.notna(), "decision"] = "DROPPED (exact duplicate of file " + \
        audit_df.loc[audit_df.duplicate_of.notna(), "duplicate_of"].astype("Int64").astype(str) + ")"
    audit_df.loc[audit_df.file_id == 5, "decision"] = "DROPPED (no populated fields beyond Year)"

    # coverage matrix for the heat-map: dataset x country
    cm = []
    for fid in (2, 4, 10, 11, 12):
        if fid == 2:
            present = set(dl.country)
        else:
            present = set(tables[fid][0]["Country"])
        for c in C.FOCUS:
            cm.append(dict(file_id=fid, file_name=REGISTRY[fid]["name"], country=c, present=int(c in present)))
    coverage_matrix = pd.DataFrame(cm)

    unit_map = (design_long.drop_duplicates("unit")[["unit", "country"]]
                .assign(in_focus=lambda x: x.country.isin(C.FOCUS)).reset_index(drop=True))
    unit_map["country"] = unit_map.country.fillna("unmapped / not in focus set")

    # wide per-unit design table for the 5 countries (for the scatter plots)
    wide_num = (dl_keep[dl_keep.kind == "numeric"].pivot_table(index=["unit", "country"], columns="characteristic",
                                                              values="value_num", aggfunc="first").reset_index())
    wide_cat = (dl_keep[dl_keep.kind == "categorical"].pivot_table(index=["unit", "country"], columns="characteristic",
                                                                  values="value", aggfunc="first").reset_index())
    design_units = wide_num.merge(wide_cat, on=["unit", "country"], how="outer")

    # ---------------- store ----------------
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()
    con = sqlite3.connect(db_path)
    core_out = core.copy()
    for c in core_out.columns:
        if str(core_out[c].dtype).startswith("datetime"):
            core_out[c] = core_out[c].dt.strftime("%Y-%m-%d")
    store = {"country_core": core_out, "design_char_coverage": cov_out, "country_design_summary": design_summary,
             "reactor_design_units": design_units, "reactor_design_long": dl_keep.drop(columns=["group", "subgroup"]),
             "unit_country_map": unit_map, "dataset_audit": audit_df, "column_audit": colaudit_df,
             "harmonization_decisions": verdict_df, "coverage_matrix": coverage_matrix, **ctx}
    for name, df in store.items():
        df.to_sql(name, con, index=False, if_exists="replace")
    con.commit()
    con.close()
    log(f"\nHarmonized core: {core.shape[0]} countries x {core.shape[1]} fields, 0 nulls -> {db_path}")
    log("Tables:", ", ".join(store))
    return core, audit_df, verdict_df


if __name__ == "__main__":
    core, audit, verdicts = build()
    pd.set_option("display.width", 220, "display.max_columns", 40)
    print("\n", verdicts[["file_id", "file_name", "decision", "reason"]].to_string(index=False))
    print("\n", core.T.to_string())
