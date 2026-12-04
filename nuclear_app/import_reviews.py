"""import_reviews.py - Phase 3 gate: import the Colab verifier's state files and log reviewer disagreements.

Usage:  python import_reviews.py A=state_china_analysis_memberA.json B=state_china_analysis_memberB.json
Each file is the `state_<country>_analysis.json` written by isotope_verifier_colab.ipynb.
Units confirmed identically by both reviewers -> isomap_units.human_verified = 1.
Everything else -> table isomap_review_diff (unit, isotope, who listed it)."""
import json
import sys
import pandas as pd
import db


def load(path):
    st = json.load(open(path))
    return {u: set(r["isotopes"]) for u, r in st.get("reactors", {}).items() if r.get("status") == "confirmed"}


def compare(a, b):
    agree, diffs = [], []
    for u in sorted(set(a) & set(b)):
        if a[u] == b[u]:
            agree.append(u)
        else:
            for iso in sorted(a[u] ^ b[u]):
                diffs.append(dict(unit=u, isotope=iso, listed_by="A only" if iso in a[u] else "B only"))
    return agree, pd.DataFrame(diffs, columns=["unit", "isotope", "listed_by"])


def main(args):
    paths = dict(x.split("=", 1) for x in args)
    agree, diffs = compare(load(paths["A"]), load(paths["B"]))
    U = db.read("isomap_units")
    U.loc[U.unit.isin(agree), "human_verified"] = 1
    db.write(U, "isomap_units")
    db.write(diffs, "isomap_review_diff")
    print(f"{len(agree)} units agreed (human_verified=1); {diffs.unit.nunique()} units with disagreements logged")


if __name__ == "__main__":
    main(sys.argv[1:])
