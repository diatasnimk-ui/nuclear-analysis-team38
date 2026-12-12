import itertools, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import numpy as np, pandas as pd
from scipy import stats
import isotope_map as IM, linking as L, import_reviews as IR


def test_spearman_perfect_exact_p():
    rho, p = L.spearman_exact([1, 2, 3, 4, 5], [10, 20, 30, 40, 50])
    assert abs(rho - 1) < 1e-9 and abs(p - 2 / 120) < 1e-12


def test_spearman_matches_scipy_and_bruteforce():
    rng = np.random.default_rng(0)
    for _ in range(20):
        x, y = rng.normal(size=5), rng.normal(size=5)
        rho, p = L.spearman_exact(x, y)
        assert abs(rho - stats.spearmanr(x, y)[0]) < 1e-9
        rx = stats.rankdata(x)
        cnt = sum(abs(stats.spearmanr(rx, stats.rankdata(y)[list(pm)])[0]) >= abs(rho) - 1e-9 for pm in itertools.permutations(range(5)))
        assert abs(p - cnt / 120) < 1e-12


def test_cv_and_variation_gate():
    df = pd.DataFrame({"c": [1, 1, 1, 1, 1.0], "d": [1, 2, 3, 4, 5.0]})
    reg = {"a": dict(label="a", column="c", direct=True), "b": dict(label="b", column="d", direct=True)}
    m = L.measurability(df, reg).set_index("variable")
    assert m.loc["a", "passes"] == 0 and m.loc["b", "passes"] == 1


def test_coverage_gate():
    df = pd.DataFrame({"c": [1, 2, np.nan, 4, 5.0]})
    m = L.measurability(df, {"a": dict(label="a", column="c")})
    assert m.passes.iloc[0] == 0


def test_circularity_rules():
    meas = pd.DataFrame([dict(variable=k, coverage_ok=1, variation_ok=1) for k in list(L.FACTORS) + list(L.OUTCOMES)])
    assert L.classify_pair("load_factor", "productivity", meas)[0] == "DROPPED: circular"
    assert L.classify_pair("technology", "iso_long_share", meas)[0] == "DROPPED: circular"
    assert L.classify_pair("burnup", "iso_long_share", meas)[0] == "DROPPED: circular"
    assert L.classify_pair("fleet_age", "productivity", meas)[0] == "TESTED (mechanical)"
    assert L.classify_pair("burnup", "productivity", meas)[0] == "TESTED"


def test_pipeline_outputs():
    r = L.run(store=False)
    assert len(r["pairs"]) == 12 and (r["tests"].n == 5).all()
    assert not r["exclusions"].empty
    assert (r["tests"].p_exact >= 2 / 120 - 1e-12).all()


def test_classify_and_rules():
    assert IM.classify(dict(fuel="UO2", moderator="GRAPHITE", coolant="H2O"))[0] == "RBMK"
    assert IM.classify(dict(fuel="U", moderator="GRAPHITE", coolant="CO2"))[0] == "GCR"
    assert IM.classify(dict(fuel=None, moderator=None, coolant=None))[0] == "NO_DATA"
    props, _, _ = IM.propose_isotopes(dict(fuel="UO2", moderator="H2O", coolant="H2O", burnup_MWd_t=50000), "LWR")
    ks = {p["nuclide"] for p in props}
    assert {"137cs", "244cm", "16n"} <= ks and "36cl" not in ks
    props, _, _ = IM.propose_isotopes(dict(fuel="U", moderator="GRAPHITE", coolant="CO2", burnup_MWd_t=4000), "GCR")
    ks = {p["nuclide"] for p in props}
    assert "36cl" in ks and "244cm" not in ks and "234u" not in ks


def test_bands():
    assert IM.band_of(30.08) == "1 - 100 years" and IM.band_of(2.1e5) == "> 100,000 years" and IM.band_of(1e-5) == "< 1 day"


def test_review_compare():
    ag, d = IR.compare({"u1": {"a", "b"}, "u2": {"a"}}, {"u1": {"a", "b"}, "u2": {"a", "c"}})
    assert ag == ["u1"] and d.to_dict("records") == [dict(unit="u2", isotope="c", listed_by="B only")]


def test_app_routes():
    import app
    c = app.app.test_client()
    for u in ["/", "/report", "/report/download", "/atlas", "/api/isomap", "/api/linking", "/api/atlas?country=RU",
              "/plot/link_scatter.png", "/plot/isomap_matrix.png", "/plot/report_fleets.png",
              "/plot/isotope_persistence.png", "/plot/techmix.png", "/plot/isomap_bands.png",
              "/plot/cooling.png", "/plot/link_evidence.png"]:
        assert c.get(u).status_code == 200, u
    assert c.get("/api/atlas?country=XX").status_code == 400
    assert b"data:image/png" in c.get("/report/download").data


def test_explorer_and_analysis_routes():
    import app as A
    c = A.app.test_client()
    home = c.get("/")
    assert home.status_code == 200 and b"countryNav" in home.data and b"explorer.js" in home.data
    assert c.get("/analysis").status_code == 200
    assert c.get("/static/vendor/chart.umd.js").status_code == 200     # Chart.js is bundled: works offline
    assert c.get("/static/isotope_info.js").status_code == 200
    for code in ("US", "FR", "CN", "RU", "KR"):
        j = c.get(f"/api/atlas?country={code}").get_json()
        assert j["families"], code
    import reviewed as RV
    us_atlas = c.get("/api/atlas?country=US").get_json()
    expected_lwr = sum(r["status"] != "skipped" and r["family"] == "LWR" for r in RV.load()["US"]["reactors"])
    assert us_atlas["families"]["LWR"]["units"] == expected_lwr
    assert all(row["source"] in ("IAEA Live Chart", "reviewed export")
               for family in us_atlas["families"].values() for row in family["isotopes"])
    r2d = c.get("/static/reactor2d.js").get_data(as_text=True)
    assert "Reactor2D" in r2d and "THREE" not in r2d          # the 2D schematics remain dependency-free SVG
    r3d = c.get("/static/reactor3d.js").get_data(as_text=True)
    assert "Reactor3D" in r3d and "not to scale" in r3d
    assert "3D conceptual model" in home.get_data(as_text=True)
    assert "reactor2d.js" in c.get("/atlas").get_data(as_text=True)


def test_isotope_data_routes():
    """IAEA nuclide chart, per-nuclide detail (with the supplied Xe-135 levels) and the half-life cross-check."""
    import app as A
    c = A.app.test_client()
    n = c.get("/api/nuclides").get_json()
    assert len(n["rows"]) > 3000 and n["cols"][0] == "z"
    d = c.get("/api/nuclide/Xe-135").get_json()
    assert d["nuclide"] == "135xe" and abs(d["ground"]["half_life_sec"] - 32904) < 1
    assert len(d["levels_data"]["levels"]) == 38 and d["levels_data"]["levels"][0]["energy_kev"] == 0
    assert c.get("/api/nuclide/not-a-nuclide").status_code == 400
    x = c.get("/api/crosscheck").get_json()
    assert x["checked"] > 30 and x["matching"] == x["checked"]


def test_report_has_navbar_and_safety_section():
    import app as A
    html = A.app.test_client().get("/report").get_data(as_text=True)
    for needle in ['class="top"', 'id="safety-link"', 'id="iaea"', 'id="conclusion"',
                   '/plot/isotope_persistence.png', '/plot/cooling.png', '/plot/link_evidence.png',
                   'Persistence is not the same as dose, toxicity or risk']:
        assert needle in html, needle


def test_reviewed_layer():
    """The reviewed per-reactor exports (data/reviewed) load, parse half-lives to years and serve as valid JSON."""
    import json, reviewed as RV
    assert RV.half_life_years("704000000.0 Y") == 704000000.0
    assert abs(RV.half_life_years("162.88 d") - 162.88 / 365.25) < 1e-9
    assert abs(RV.half_life_years("7.13 s") - 7.13 / 31557600) < 1e-12
    d = RV.load()
    assert set(d) == {"US", "RU", "CN", "FR", "KR"}
    # counts straight from the exports: reviewed = roster minus skipped
    assert (d["US"]["reactors_listed"], d["US"]["reactors_reviewed"], d["US"]["reactors_skipped"]) == (184, 177, 7)
    assert (d["RU"]["reactors_listed"], d["RU"]["reactors_reviewed"], d["RU"]["reactors_skipped"]) == (67, 66, 1)
    for c in d.values():
        assert c["reactors_reviewed"] + c["reactors_skipped"] == c["reactors_listed"] == len(c["reactors"])
        assert all(i["years"] and i["years"] > 0 for i in c["isotopes"])
        assert all(max(r["iso"], default=0) < len(c["isotopes"]) for r in c["reactors"])
    json.dumps(d, allow_nan=False)                      # NaN would break the browser's JSON.parse


def test_reviewed_route_and_home():
    import app as A
    c = A.app.test_client()
    r = c.get("/api/reviewed")
    assert r.status_code == 200 and "US" in r.get_json()
    page = c.get("/").get_data(as_text=True)
    assert "countryNav" in page and "isoInput" in page
