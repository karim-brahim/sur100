"""Collecte les comptes annuels des sociétés cotées (format ESEF) sur filings.xbrl.org.

Pour chaque rapport, on garde les montants du groupe entier (sans détail par segment) :
{concept: {période: valeur}}. Aucune bibliothèque à installer.
"""
import concurrent.futures as cf, gzip, json, os, sys, time, urllib.parse, urllib.request

from secteurs import secteur

BASE = "https://filings.xbrl.org"
AGENT = "sur100 (projet etudiant, https://github.com/karim-brahim/sur100)"
# Toutes les cotées françaises, plus de grands concurrents européens pour comparer.
CONCURRENTS = [x.strip() for x in """ASTRAZENECA;GSK PLC;NOVO NORDISK;UCB;H. LUNDBECK;ORION;RECORDATI;ALMIRALL;GRIFOLS;STELLANTIS;FERRARI;PIRELLI;VOLVO;AUTOLIV;BREMBO;
HEINEKEN;CARLSBERG;DIAGEO;ANHEUSER;UNILEVER;RECKITT;ESSITY;ORKLA;INDITEX;INDUSTRIA DE DISE;HENNES;MONCLER;PANDORA;BURBERRY;BRUNELLO;PRADA;
ASML;ASM INTERNATIONAL;BE SEMICONDUCTOR;NOKIA;ERICSSON;PHILIPS;INFINEON;ENEL;IBERDROLA;ORSTED;ØRSTED;TELEFONICA;TELEFÓNICA;TELIA;KONINKLIJKE KPN;VODAFONE;BT GROUP;TELENOR;
REPSOL;EQUINOR;SHELL;BP P;ENI S;LEONARDO;BAE SYSTEMS;SAAB;ROLLS-ROYCE;PRYSMIAN;NKT;ATLAS COPCO;ABB;KONE;SOLVAY;AKZO;DSM;SYENSQO;UMICORE;KESKO;AHOLD;TESCO;SAINSBURY;COLRUYT;JERONIMO;
FERROVIAL;ACS,;SKANSKA;RANDSTAD;AMADEUS;INDRA;TIETOEVRY;SOPRA;WOLTERS;RELX;COLOPLAST;DEMANT;GN STORE;AMPLIFON;RYANAIR;INTERNATIONAL CONSOLIDATED;FINNAIR""".replace("\n", "").split(";")]

# Grandes valeurs françaises, lues en premier.
PRIORITE = """SANOFI;IPSEN;L'OREAL;L'ORÉAL;LVMH;KERING;HERMES;HERMÈS;RENAULT;VALEO;OPMOBILITY;FORVIA;FAURECIA;MICHELIN;COMPAGNIE GENERALE DES ETABLISSEMENTS;DANONE;PERNOD;REMY;RÉMY;CARREFOUR;CASINO;FNAC;ORANGE;BOUYGUES;VINCI;EIFFAGE;ENGIE;VEOLIA;TOTAL;AIR LIQUIDE;L'AIR LIQUIDE;ARKEMA;SCHNEIDER;LEGRAND;NEXANS;REXEL;SAFRAN;THALES;AIRBUS;DASSAULT;CAPGEMINI;ATOS;SOPRA;WAVESTONE;PUBLICIS;TELEPERFORMANCE;STMICRO;SOITEC;ESSILOR;BIOMERIEUX;BIOMÉRIEUX;SARTORIUS;VIRBAC;VETOQUINOL;ACCOR;AIR FRANCE;SAINT-GOBAIN;COMPAGNIE DE SAINT;ALSTOM;EDENRED;SEB;BIC;SOCIETE BIC;UBISOFT;BONDUELLE;LDC;SAVENCIA;FROMAGERIES""".split(";")
BUDGET = 35 * 60  # secondes de lecture par exécution ; la suivante reprend là où celle-ci s'arrête
ANCIEN = "ancien/brut.json.gz"
LISTE = "ancien/liste.json"


def lire(chemin, essais=4):
    for i in range(essais):
        try:
            req = urllib.request.Request(BASE + (chemin if chemin.startswith("/api") else urllib.parse.quote(chemin)), headers={"User-Agent": AGENT})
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


def chercher(nom):
    q = json.dumps([{"name": "entity.name", "op": "ilike", "val": nom + "%"}])
    return rapports({"filter": q})


def lister():
    """Liste des rapports, gardée d'une exécution à l'autre car la recherche est lente."""
    if os.path.exists(LISTE) and not os.environ.get("ACTUALISER"):
        return json.load(open(LISTE, encoding="utf-8"))
    liste = rapports({"filter[country]": "FR"})
    print("rapports français :", len(liste), flush=True)
    with cf.ThreadPoolExecutor(4) as ex:
        taches = {ex.submit(chercher, n): n for n in CONCURRENTS}
        for t in cf.as_completed(taches):
            try:
                liste += t.result()
            except Exception as e:
                print("échec", taches[t], e, flush=True)
    return liste


def ordonner(liste, lus):
    """Un rapport par société et par clôture. Chaque rapport contient aussi l'année précédente :
    on lit d'abord un rapport sur deux, secteurs suivis et grandes valeurs en tête."""
    par_societe = {}
    for r in sorted(liste, key=lambda r: (r["erreurs"] or 0, r["json"])):
        par_societe.setdefault(r["lei"], {}).setdefault(r["cloture"], r)
    tetes = tuple(x.strip().upper() for x in PRIORITE + CONCURRENTS)
    file = []
    for d in par_societe.values():
        for rang, c in enumerate(sorted(d, reverse=True)):
            r = d[c]
            if r["json"] not in lus:
                file.append(((0 if secteur(r["nom"] or "") else 1, rang % 2, 0 if (r["nom"] or "").upper().startswith(tetes) else 1, rang), r))
    return [r for _, r in sorted(file, key=lambda x: (x[0], x[1]["json"]))]


def main():
    depart = time.time()
    sortie = json.load(gzip.open(ANCIEN, "rt", encoding="utf-8")) if os.path.exists(ANCIEN) else []
    liste = lister()
    lus = {r["json"] for r in sortie}
    a_lire = ordonner(liste, lus)
    print(f"déjà lus : {len(lus)}, à lire : {len(a_lire)}, liste en {time.time() - depart:.0f} s", flush=True)
    debut, echecs = time.time(), 0
    for i in range(0, len(a_lire), 24):
        if time.time() - debut > BUDGET:
            print("temps écoulé, la suite à la prochaine exécution", flush=True)
            break
        with cf.ThreadPoolExecutor(6) as ex:
            for t in cf.as_completed([ex.submit(extraire, r) for r in a_lire[i:i + 24]]):
                try:
                    sortie.append(t.result())
                except Exception as e:
                    echecs += 1
                    print("échec", str(e)[:150], flush=True)
        print(f"{i + 24} / {len(a_lire)} en {time.time() - debut:.0f} s", flush=True)
    print("total :", len(sortie), "échecs :", echecs)
    json.dump(liste, open("liste.json", "w", encoding="utf-8"), ensure_ascii=False)
    with gzip.open("brut.json.gz", "wt", encoding="utf-8") as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
