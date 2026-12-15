"""Collecte les comptes annuels des sociétés cotées (format ESEF) sur filings.xbrl.org.

Pour chaque rapport, on garde les montants du groupe entier (sans détail par segment) :
{concept: {période: valeur}}. Aucune bibliothèque à installer.
"""
import concurrent.futures as cf, gzip, json, sys, time, urllib.parse, urllib.request

BASE = "https://filings.xbrl.org"
AGENT = "sur100 (projet etudiant, https://github.com/karim-brahim/sur100)"
# Toutes les cotées françaises, plus de grands concurrents européens pour comparer.
CONCURRENTS = [x.strip() for x in """ASTRAZENECA;GSK PLC;NOVO NORDISK;UCB;H. LUNDBECK;ORION;RECORDATI;ALMIRALL;GRIFOLS;STELLANTIS;FERRARI;PIRELLI;VOLVO;AUTOLIV;BREMBO;
HEINEKEN;CARLSBERG;DIAGEO;ANHEUSER;UNILEVER;RECKITT;ESSITY;ORKLA;INDITEX;INDUSTRIA DE DISE;HENNES;MONCLER;PANDORA;BURBERRY;BRUNELLO;PRADA;
ASML;ASM INTERNATIONAL;BE SEMICONDUCTOR;NOKIA;ERICSSON;PHILIPS;INFINEON;ENEL;IBERDROLA;ORSTED;ØRSTED;TELEFONICA;TELEFÓNICA;TELIA;KONINKLIJKE KPN;VODAFONE;BT GROUP;TELENOR;
REPSOL;EQUINOR;SHELL;BP P;ENI S;LEONARDO;BAE SYSTEMS;SAAB;ROLLS-ROYCE;PRYSMIAN;NKT;ATLAS COPCO;ABB;KONE;SOLVAY;AKZO;DSM;SYENSQO;UMICORE;KESKO;AHOLD;TESCO;SAINSBURY;COLRUYT;JERONIMO;
FERROVIAL;ACS,;SKANSKA;RANDSTAD;AMADEUS;INDRA;TIETOEVRY;SOPRA;WOLTERS;RELX;COLOPLAST;DEMANT;GN STORE;AMPLIFON;RYANAIR;INTERNATIONAL CONSOLIDATED;FINNAIR""".replace("\n", "").split(";")]


def lire(chemin, essais=4):
    for i in range(essais):
        try:
            req = urllib.request.Request(BASE + urllib.parse.quote(chemin, safe="/?&=%"), headers={"User-Agent": AGENT})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception as e:
            if 400 <= getattr(e, "code", 0) < 429 or i == essais - 1:
                raise
            time.sleep(4 * (i + 1))


def rapports(filtre):
    page, sortie = 1, []
    while True:
        q = urllib.parse.urlencode({**filtre, "include": "entity", "page[size]": 200, "page[number]": page})
        d = lire("/api/filings?" + q)
        noms = {e["id"]: e["attributes"] for e in d.get("included", []) if e["type"] == "entity"}
        for f in d["data"]:
            a, rel = f["attributes"], f["relationships"]["entity"]
            e = noms.get((rel.get("data") or {}).get("id"), {})
            lei = e.get("identifier") or (a.get("json_url") or "//").split("/")[1]
            if a.get("json_url"):
                sortie.append({"lei": lei, "nom": e.get("name"), "pays": a["country"], "cloture": a["period_end"], "json": a["json_url"], "erreurs": a.get("error_count")})
        if len(d["data"]) < 200:
            return sortie
        page += 1


def extraire(r):
    d = lire(r["json"])
    faits, monnaies = {}, {}
    for f in d.get("facts", {}).values():
        dim = f.get("dimensions", {})
        if set(dim) - {"concept", "entity", "period", "unit", "language"} or "unit" not in dim:
            continue
        u = dim["unit"]
        if not u.startswith("iso4217:") or "/" in u:
            continue
        try:
            v = float(f["value"])
        except (TypeError, ValueError):
            continue
        monnaies[u[8:]] = monnaies.get(u[8:], 0) + 1
        p = "/".join(x[:10] for x in dim["period"].split("/"))
        faits.setdefault(dim["concept"], {})[p] = v
    return {**r, "monnaie": max(monnaies, key=monnaies.get) if monnaies else None, "faits": faits}


def main():
    liste = rapports({"filter[country]": "FR"})
    print("rapports français :", len(liste), flush=True)
    for pays in ["GB", "NL", "IT", "ES", "DK", "SE", "FI", "BE", "NO", "LU", "PT"]:
        try:
            t = rapports({"filter[country]": pays})
        except Exception as e:
            print("échec", pays, e, flush=True)
            continue
        garde = [r for r in t if (r["nom"] or "").upper().startswith(tuple(CONCURRENTS))]
        print(pays, len(t), "rapports, retenus :", sorted({r["nom"] for r in garde}), flush=True)
        liste += garde
    uniques = list({r["json"]: r for r in liste}.values())
    print("à lire :", len(uniques), flush=True)
    sortie, echecs = [], 0
    with cf.ThreadPoolExecutor(4) as ex:
        for i, t in enumerate(cf.as_completed([ex.submit(extraire, r) for r in uniques])):
            try:
                sortie.append(t.result())
            except Exception as e:
                echecs += 1
                print("échec", str(e)[:150], flush=True)
            if i % 100 == 0:
                print(i, "lus", flush=True)
    print("lus :", len(sortie), "échecs :", echecs)
    if len(sortie) < 500:
        sys.exit("Trop peu de rapports : on ne remplace pas les données.")
    with gzip.open("brut.json.gz", "wt", encoding="utf-8") as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
