"""Central configuration: paths, the five focus countries, tunable model assumptions."""
import os
from pathlib import Path

BASE = Path(__file__).resolve().parent
RAW_DIR = Path(os.environ.get("RAW_DIR", BASE / "data" / "raw"))
CACHE_DIR = BASE / "data" / "cache"
DB_PATH = Path(os.environ.get("DB_PATH", BASE / "data" / "nuclear.db"))

# Same five countries as phase1_baseline.py (names exactly as the IAEA PRIS exports spell them)
FOCUS = ["China", "France", "Korea, Republic of", "Russian Federation", "United States of America"]
SHORT = {"China": "China", "France": "France", "Korea, Republic of": "Korea",
         "Russian Federation": "Russia", "United States of America": "USA"}
COLOURS = {"China": "#6b9f70", "France": "#217346", "Korea, Republic of": "#8ebc8f",
           "Russian Federation": "#155d36", "United States of America": "#107c41"}

# A reactor design characteristic is kept in the harmonized set only if at least this share of
# each country's units report it (so one lucky unit cannot "cover" a whole country).
MIN_DESIGN_COVERAGE = 0.50

# ---- isotope model assumptions (all overridable from the web UI) ----
THERMAL_EFFICIENCY = 0.33        # net electric / thermal, typical LWR
ENERGY_PER_FISSION_MEV = 200.0   # recoverable energy per fission
DEFAULT_BURNUP_MWD_T = 45000.0   # used only if a country has no burnup data
SECONDS_PER_YEAR = 3.15576e7
