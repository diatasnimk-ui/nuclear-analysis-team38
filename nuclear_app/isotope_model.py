"""isotope_model.py - screening-level fission-product inventory for each country's reactor fleet.

Inputs (all from the harmonized SQLite tables)
  lifetime_twh, capacity_gw, avg_reactor_age_yrs, implied_load_factor   <- files 4 (+ derived)
  design_median_burnup_mwd_t                                            <- file 2 (reactor design)
  half-life, cumulative fission yield                                   <- IAEA Live Chart API (iaea_client)

Three views
  1. fleet_accumulated  : every fission the *currently operating* fleet has ever done, spread evenly over the
                          fleet's mean age, nothing ever removed (upper bound for long-lived isotopes).
  2. fleet_in_core      : average inventory sitting in operating cores today. Fuel spends only t_irr = burnup /
                          specific power (~3-4 y) in the core, so long-lived isotopes build up to ~half of
                          y*R*t_irr while short-lived ones (Mo-99, I-131, Xe-135) reach saturation y*R.
  3. per_tonne_fuel     : one tonne of heavy metal at discharge, from the country's median burnup, then cooled.

Physics
  fissions  F = E_thermal / 200 MeV        E_thermal = E_electric / efficiency
  production-with-decay for constant rate R over time T:   N = y R (1 - e^{-lT}) / l ,   A = l N
Simplifications (stated in the UI too): single-nuclide decay (no Bateman chains), U-235 thermal yields for the
whole fleet (Pu-239/fast fissions shift yields by a few %-tens of % for some masses), constant power history,
and fuel burnup taken as the country's median design value.
"""
import numpy as np
import pandas as pd

import config as C
import iaea_client

MEV_J = 1.602176634e-13
AVOGADRO = 6.02214076e23
SPECIFIC_POWER_MW_PER_T = 38.0      # typical LWR, converts burnup (MWd/t) to irradiation time


def run_model(core: pd.DataFrame, iso: pd.DataFrame, efficiency=C.THERMAL_EFFICIENCY,
              e_fission_mev=C.ENERGY_PER_FISSION_MEV, burnup_override=None, cooling_years=(0, 1, 5, 10, 50, 100, 300, 1000)):
    ef_j = e_fission_mev * MEV_J
    spy = C.SECONDS_PER_YEAR
    fleet_rows, tonne_rows, cool_rows, summ_rows = [], [], [], []
    iso = iso.set_index("nuclide")

    for _, c in core.iterrows():
        e_th_j = c.lifetime_twh * 3.6e15 / efficiency
        fissions = e_th_j / ef_j
        T = max(c.avg_reactor_age_yrs, 0.5) * spy
        r_avg = fissions / T
        p_now_w = c.capacity_gw * 1e9 * c.implied_load_factor / efficiency
        r_now = p_now_w / ef_j
        burnup = burnup_override or (c.get("design_median_burnup_mwd_t") if pd.notna(c.get("design_median_burnup_mwd_t")) else C.DEFAULT_BURNUP_MWD_T)
        thm = (e_th_j / 8.64e10) / burnup                        # tonnes heavy metal discharged-equivalent
        f_per_t = burnup * 8.64e10 / ef_j
        t_irr = burnup / SPECIFIC_POWER_MW_PER_T * 86400          # s in core
        summ_rows.append(dict(country=c.country, short_name=c.short_name, thermal_energy_ej=e_th_j / 1e18,
                              fissions=fissions, fission_rate_now=r_now, mean_age_yrs=c.avg_reactor_age_yrs,
                              burnup_mwd_t=burnup, thm_equivalent_t=thm, thermal_power_now_gw=p_now_w / 1e9))
        for nuc, i in iso.iterrows():
            lam = np.log(2) / i.half_life_s
            y = i.yield_u235
            # in-core: fuel of uniformly spread age 0..t_irr, so mean inventory = y r (1/l)(1 - (1-e^{-l t})/(l t))
            n_core = y * r_now * (1 - (1 - np.exp(-lam * t_irr)) / (lam * t_irr)) / lam
            n_acc = y * r_avg * (1 - np.exp(-lam * T)) / lam
            for view, n in (("fleet_accumulated", n_acc), ("fleet_in_core", n_core)):
                fleet_rows.append(dict(country=c.country, short_name=c.short_name, nuclide=nuc, name=i["name"], view=view,
                                       atoms=n, mass_kg=n * i.mass_number / AVOGADRO / 1000, activity_bq=lam * n))
            n0 = y * (f_per_t / t_irr) * (1 - np.exp(-lam * t_irr)) / lam
            tonne_rows.append(dict(country=c.country, short_name=c.short_name, nuclide=nuc, name=i["name"],
                                   mass_g_per_t=n0 * i.mass_number / AVOGADRO, activity_bq_per_t=lam * n0))
            for ty in cooling_years:
                cool_rows.append(dict(country=c.country, short_name=c.short_name, nuclide=nuc, name=i["name"],
                                      cool_years=ty, activity_bq_per_t=lam * n0 * np.exp(-lam * ty * spy)))
    return dict(summary=pd.DataFrame(summ_rows), fleet=pd.DataFrame(fleet_rows),
                per_tonne=pd.DataFrame(tonne_rows), cooling=pd.DataFrame(cool_rows))


def cooling_curve(act0, half_life_s, years):
    lam = np.log(2) / half_life_s
    return act0 * np.exp(-lam * np.asarray(years) * C.SECONDS_PER_YEAR)


def build_and_store(refresh=False, **kw):
    import db
    core = db.read("country_core")
    iso = iaea_client.isotope_table(refresh=refresh)
    res = run_model(core, iso, **kw)
    db.write(iso, "iaea_isotopes")
    db.write(res["summary"], "model_country_summary")
    db.write(res["fleet"], "model_fleet_inventory")
    db.write(res["per_tonne"], "model_per_tonne_fuel")
    db.write(res["cooling"], "model_cooling_curves")
    return res, iso


if __name__ == "__main__":
    res, iso = build_and_store()
    pd.set_option("display.width", 220, "display.max_columns", 30, "display.float_format", "{:.3g}".format)
    print(res["summary"].to_string(index=False))
    f = res["fleet"]
    print(f[(f.nuclide == "137cs")].to_string(index=False))
    print(res["per_tonne"][res["per_tonne"].nuclide.isin(["137cs", "90sr", "131i"])].to_string(index=False))
