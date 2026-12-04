"""Reactor-name -> country lookup.

data (2).xlsx (reactor design characteristics) is keyed by UNIT NAME only - the export has no
country column. The other country-keyed files do, so this module supplies the bridge.
Matching is by site-name prefix (longest wins) with a word boundary, so BELLEVILLE (France) can
never match BELLEFONTE (USA). Anything not matched is returned as None and is *reported*, never
silently assigned. Units whose name carries "(Taiwan, China)" are kept apart from mainland China,
mirroring the 'CountryName is not Taiwan, China' filter in the IAEA exports.
"""
import re

SITES = {
    "China": ["BAILONG", "CHANGJIANG", "DAYA BAY", "FANGCHENGGANG", "FANGJIASHAN", "FUQING", "HAIYANG",
              "HONGYANHE", "JINQIMEN", "LIANJIANG", "LING AO", "LINGLONG", "LUFENG", "NINGDE", "QINSHAN",
              "SANAO", "SANMEN", "SHIDAO BAY", "SHIDAOWAN", "TAIPINGLING", "TAISHAN", "TIANWAN", "XIAPU",
              "XUDAPU", "XUWEI", "YANGJIANG", "ZHANGZHOU", "ZHAOYUAN"],
    "France": ["BAILLY", "BELLEVILLE", "BLAYAIS", "BUGEY", "CATTENOM", "CHINON A", "CHINON B", "CHOOZ B", "CHOOZ-A",
               "CIVAUX", "CRUAS", "DAMPIERRE", "EL-4", "FESSENHEIM", "FLAMANVILLE", "G-2", "G-3", "GOLFECH",
               "GRAVELINES", "NOGENT", "PALUEL", "PENLY", "PHENIX", "ST. ALBAN", "ST. LAURENT A",
               "ST. LAURENT B", "SUPER-PHENIX", "TRICASTIN"],
    "Korea, Republic of": ["HANBIT", "HANUL", "KORI", "SAEUL", "SHIN-HANUL", "SHIN-KORI", "SHIN-WOLSONG",
                           "WOLSONG"],
    "Russian Federation": ["AKADEMIK LOMONOSOV", "APS-1 OBNINSK", "BALAKOVO", "BASHKIRSK", "BELOYARSK",
                           "BILIBINO", "BREST-OD-300", "GORKIY", "KALININ", "KOLA", "KURSK 2", "KURSK",
                           "LENINGRAD 2", "LENINGRAD", "NOVOVORONEZH 2", "NOVOVORONEZH", "ROSTOV",
                           "SMOLENSK 2", "SMOLENSK", "TATAR", "VORONEZH"],
    "United States of America": [
        "ANO", "BEAVER VALLEY", "BELLEFONTE", "BIG ROCK POINT", "BLACK FOX", "BONUS", "BRAIDWOOD",
        "BROWNS FERRY", "BRUNSWICK", "BYRON", "CALLAWAY", "CALVERT CLIFFS", "CATAWBA", "CHEROKEE",
        "CLINCH RIVER", "CLINTON", "COLUMBIA", "COMANCHE PEAK", "COOK", "COOPER", "CRYSTAL RIVER", "CVTR",
        "DAVIS BESSE", "DIABLO CANYON", "DRESDEN", "DUANE ARNOLD", "ELK RIVER", "ENRICO FERMI", "FARLEY",
        "FERMI", "FITZPATRICK", "FORKED RIVER", "FORT CALHOUN", "FORT ST. VRAIN", "GE VALLECITOS", "GINNA",
        "GRAND GULF", "HADDAM NECK", "HALLAM", "HARRIS", "HARTSVILLE", "HATCH", "HERMES 2", "HOPE CREEK",
        "HUMBOLDT BAY", "INDIAN POINT", "KEMMERER", "KEWAUNEE", "LACROSSE", "LASALLE", "LIMERICK",
        "LONG MOTT", "MARBLE HILL", "MCGUIRE", "MIDLAND", "MILLSTONE", "MONTICELLO", "NINE MILE POINT",
        "NORTH ANNA", "OCONEE", "OYSTER CREEK", "PALISADES", "PALO VERDE", "PATHFINDER", "PEACH BOTTOM",
        "PERRY", "PHIPPS BEND", "PILGRIM", "PIONEER", "PIQUA", "POINT BEACH", "PRAIRIE ISLAND",
        "QUAD CITIES", "RANCHO SECO", "RIVER BEND", "ROBINSON", "SALEM", "SAN ONOFRE", "SAXTON", "SEABROOK",
        "SEQUOYAH", "SHIPPINGPORT", "SHOREHAM", "SOUTH TEXAS", "ST. LUCIE", "SUMMER", "SURRY", "SUSQUEHANNA",
        "THREE MILE ISLAND", "TROJAN", "TURKEY POINT", "VERMONT YANKEE", "VOGTLE", "WATERFORD", "WATTS BAR",
        "WNP", "WOLF CREEK", "YANKEE NPS", "YELLOW CREEK", "ZIMMER", "ZION"],
}
TAIWAN = ["CHINSHAN", "KUOSHENG", "LUNGMEN", "MAANSHAN"]

_RULES = sorted(((p, c) for c, ps in SITES.items() for p in ps), key=lambda x: -len(x[0]))


def _boundary(name: str, prefix: str) -> bool:
    return name.startswith(prefix) and (len(name) == len(prefix) or not name[len(prefix)].isalnum())


def country_of(unit: str):
    """Return the country for a PRIS unit name, 'Taiwan, China', or None if not in the five/unknown."""
    u = re.sub(r"\s+", " ", str(unit).upper().strip())
    if "(TAIWAN, CHINA)" in u or any(_boundary(u, t) for t in TAIWAN):
        return "Taiwan, China"
    for prefix, country in _RULES:
        if _boundary(u, prefix):
            return country
    return None
