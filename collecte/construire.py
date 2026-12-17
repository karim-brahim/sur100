"""Transforme les rapports bruts en un petit fichier pour le site : donnees/cotees.json.

Pour chaque exercice on garde l'année N et l'année N-1 publiées DANS LE MÊME rapport :
le groupe y a déjà corrigé les changements de périmètre ou de méthode."""
import collections, datetime as dt, gzip, json, math, re, sys

from secteurs import joli, secteur

I = "ifrs-full:"


def premier(f, *noms):
    for n in noms:
        if f.get(I + n) is not None:
            return f[I + n]


def somme(f, *noms):
    v = [f[I + n] for n in noms if f.get(I + n) is not None]
    return sum(v) if v else None


COMBI = "AndImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss"
AJUST = "AdjustmentsForDepreciationAndAmortisationExpense"


def amortissements(f):
    """(total, courants) : avec puis sans les dépréciations exceptionnelles. None si la donnée est incomplète."""
    g = lambda n: abs(f[I + n]) if f.get(I + n) else 0
    perte = g("AdjustmentsForImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss")
    perte_cr = max(0, f.get(I + "ImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss") or 0, f.get(I + "ImpairmentLossRecognisedInProfitOrLossIntangibleAssetsOtherThanGoodwill") or 0)
    tout, seul = g(AJUST + COMBI), g(AJUST)
    cr, cr_tout = g("DepreciationAndAmortisationExpense"), g("DepreciationAmortisation" + COMBI)
    if tout and seul:
        # Stellantis range la seule dépréciation sous la balise « amortissements et dépréciations ».
        return (tout + seul, seul) if tout < seul else (tout, seul)
    if tout:
        courant = next((x for x in (cr, cr_tout) if 0.3 * tout <= x < tout), tout)
        return tout, courant if courant < tout else tout - perte_cr if 0 < perte_cr < 0.7 * tout else tout
    if seul:
        return seul + perte, seul
    # Lignes propres au groupe, dans le tableau de flux ou le compte de résultat.
    lignes = {k.split(":")[1]: abs(x) for k, x in f.items() if not k.startswith(I) and x and re.search(r"amorti|deprec|rightofuse", k, re.I)
              and not re.search(r"before|profitloss|resultat|reconcile|impot|tax|financ\w*cost|selling|salesgeneral|personal|dividend|ebit|avantamort|margin|associates|convertible|pagos|venta|currentasset|^\w+:OW", k, re.I)}
    flux = {k: x for k, x in lignes.items() if re.match(r"(adjust|adjuste|ajust|eliminat)", k, re.I)}
    std = g("AdjustmentsForDepreciationExpense") + g("AdjustmentsForAmortisationExpense")
    if std:
        # Burberry : logiciels sous la balise standard, magasins et loyers sous des balises propres.
        autres = sum(x for k, x in flux.items() if re.search(r"propertyplant|rightofuse", k, re.I) and not re.search(r"impair", k, re.I))
        return std + autres + perte, std + autres
    if cr_tout or cr:
        # « Hors droits d'utilisation » ou amortissement des seuls actifs acquis : trop petit, écarté plus loin (nettoyer_da).
        return (cr_tout or cr + perte), (cr or cr_tout)
    acquis = r"acqui|allocated|customerrel|revaluation|identifiable"
    loyer = r"rights?ofuse"
    if flux and all(re.search(loyer, k, re.I) and not re.search(r"exclud|except", k, re.I) for k in flux):
        flux = {}  # Neurones : le tableau de flux n'isole que les loyers
    choix = flux or lignes
    if not choix or all(re.search(acquis, k, re.I) for k in choix):
        return None, None  # Essity, Dassault Systèmes : seuls les actifs rachetés sont isolés
    if flux:
        total = sum(flux.values())
        exclu = any(re.search(r"exclud\w*(right|lease)", k, re.I) for k in flux) and not any(re.search(r"right", k, re.I) and not re.search(r"exclud", k, re.I) for k in flux)
        if exclu:
            total += g("DepreciationRightofuseAssets")
    else:
        loyers = max([x for k, x in choix.items() if re.search(loyer, k, re.I) and not re.search(r"exclud|except", k, re.I)] or [0]) or g("DepreciationRightofuseAssets")
        reste = {k: x for k, x in choix.items() if not re.search(loyer, k, re.I) or re.search(r"exclud|except", k, re.I)}
        hors = [x for k, x in reste.items() if re.search(r"exclud|except", k, re.I)]
        biens = [x for k, x in reste.items() if re.search(r"propertyplant|intangible", k, re.I)]
        if any(k.startswith("DepreciationRightOfUse") for k in choix):
            total = sum(choix.values())
        elif hors:
            total = hors[0] + loyers
        elif len(biens) >= 2:
            total = sum(biens) + loyers
        elif "DepreciationOfFixedAssets" in reste:
            total = reste["DepreciationOfFixedAssets"] + loyers
        else:
            m = max(reste.values(), default=0)
            total = m + loyers if loyers > m else m
    return total + perte, total - perte_cr if 0 < perte_cr < 0.7 * total else total


# Résultat opérationnel courant : avant restructurations, cessions, litiges et dépréciations.
COURANT = (r":(ResultatOperationnelCourant|MargeOperation?nelle|OperatingMargin|CurrentOperating(Result|Income|IncomeLoss|Profit|ProfitLoss)|RecurringOperating(Income|Profit|ProfitLoss)"
           r"|ProfitFromRecurringOperations|OperatingIncome(BeforeNonRecurringItems|Recurring)|OperatingProfitLossFromOrdinaryActivities|RecurringOperatingProfitLossFromContinuingOperationsExcludingShare\w*"
           r"|ProfitLossFrom(OrdinaryOperatingActivities|CurrentOperatingActivities|OperatingActivitiesRecurring|OperatingActivitiesBeforeNonUnderlyingItems))$",
           r":(ProfitLossFromOrdinaryActivitiesAfterShare\w*|ProfitLossFromOperatingActivitiesRecurringIncluding\w*|MargeOperationelle)$")


def resultat_courant(f, ca, x):
    for motif in COURANT:
        for k, v in f.items():
            if v and not k.startswith("jcdecaux:") and re.search(motif, k, re.I):
                return v
    # Renault et L'Oréal ne balisent pas leur marge opérationnelle : ventes moins coûts par fonction, si l'égalité avec le résultat opérationnel est vérifiée.
    autre = next((v for k, v in f.items() if re.search(r":(OtherOperatingIncomeExpense|OtherIncomeAndExpenseF\w*OperatingActivities|AutresProduitsEtChargesNonRecurrents?)$", k)), None)
    if None not in (x["cogs"], x["sga"], x["rop"], autre):
        sous_total = ca - x["cogs"] - (x["rd"] or 0) - x["sga"]
        if abs(sous_total + autre - x["rop"]) < 0.002 * ca:
            return sous_total
    return None


def propre(f, motif, sauf="^$"):
    v = [abs(x) for k, x in f.items() if not k.startswith(I) and x and re.search(motif, k, re.I) and not re.search(sauf, k, re.I)]
    return max(v) if v else None


def resultat_operationnel(f):
    v = premier(f, "ProfitLossFromOperatingActivities")
    if v is not None:
        return v, 0
    motif = r":(ProfitLossFromOperatingActivities(After|Including)|OperatingIncome$|OperatingProfit$|ResultatOperationnel|Operating(Profit|Income)(Loss)?(After|Including))"
    for k, x in f.items():
        if re.search(motif, k) and not re.search(r"recurring|courant|amorti", k, re.I):
            return x, 0
    # Dernier recours : résultat net + impôt + charges financières.
    rn, impot, fin = premier(f, "ProfitLossFromContinuingOperations", "ProfitLoss"), premier(f, "IncomeTaxExpenseContinuingOperations"), premier(f, "FinanceCosts")
    if None not in (rn, impot, fin):
        return rn + impot + abs(fin), 1
    return None, 0


def postes(f):
    # Ventes : le total publié, sinon les ventes de biens ou de contrats. Le « total » de Carrefour ajoute loyers et services financiers.
    ca = premier(f, "Revenue", "RevenueFromContractsWithCustomers", "RevenueFromSaleOfGoods", "RevenueFromRenderingOfServices")
    if any(k.startswith("carrefour:") for k in f):
        ca = premier(f, "RevenueFromContractsWithCustomers") or ca
    if not ca or ca < 5e6:
        return None
    a = lambda *n: abs(v) if (v := premier(f, *n)) is not None else None
    (rop, rec), (da, dac) = resultat_operationnel(f), amortissements(f)
    sga = a("SellingGeneralAndAdministrativeExpense")
    if sga is None:
        com = a("SalesAndMarketingExpense", "SellingExpense")
        dis = a("DistributionCosts")
        adm = a("AdministrativeExpense", "GeneralAndAdministrativeExpense")
        l = [x for x in (com, dis, adm) if x is not None]
        sga = sum(l) if len(l) >= 2 else propre(f, r"(sales|selling|general|marketing)\w*(admin|distribution)", r"profit|before|cash")
    pub = a("AdvertisingExpense") or propre(f, r":\w*(advertis|publicit|promotion)", r"cash|liabil|asset|payable")
    if sga is not None and pub and pub < ca / 2 and a("SellingGeneralAndAdministrativeExpense", "SellingExpense") not in (None, pub):
        sga += pub
    capex = a("PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets")
    if capex is None:
        l = [abs(x) for n in ("PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities", "PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities", "PaymentsForDevelopmentProjectExpenditure") if (x := f.get(I + n)) is not None]
        capex = sum(l) if f.get(I + "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities") is not None else propre(
            f, r"(purchase|acqui|payment|investment)\w*(property|tangible|immobilisationscorp)|capitalexpend|:capex|operatinginvestments", r"proceed|disposal|subsidiar|business|adjust|before|payable|liabil|financial|titres|equity")
    x = {"ca": ca, "rop": rop, "da": da, "dac": dac, "rn": premier(f, "ProfitLoss"),
         "cogs": a("CostOfSales"), "rd": a("ResearchAndDevelopmentExpense"), "sga": sga,
         "achats": a("RawMaterialsAndConsumablesUsed"), "ext": a("ServicesExpense", "OtherExpenseByNature"), "perso": a("EmployeeBenefitsExpense"),
         "capex": capex, "cfo": premier(f, "CashFlowsFromUsedInOperatingActivities")}
    # Un poste nul ou plus grand que 1,5 fois les ventes trahit une erreur de saisie.
    for k in ("cogs", "rd", "sga", "achats", "ext", "perso", "capex", "da", "dac"):
        if x[k] is not None and (x[k] == 0 or x[k] > 1.5 * ca):
            x[k] = None
    x["roc"] = resultat_courant(f, ca, x)
    x["_pub"] = (v := ebitda_courant(f)) and v * 1e6
    return {**{k: round(v / 1e6, 2) for k, v in x.items() if v is not None}, **({"rec": 1} if rec else {})}


def exercices(rapport):
    """{fin d'exercice: {concept: valeur}} pour les périodes d'environ un an."""
    s = collections.defaultdict(dict)
    for concept, v in rapport["faits"].items():
        for p, x in v.items():
            if "/" not in p:
                continue
            d, f = (dt.date.fromisoformat(z) for z in p.split("/"))
            if 350 <= (f - d).days <= 380:
                s[(f - dt.timedelta(days=1)).isoformat()][concept] = x
    return s


def nettoyer_echelle(c):
    """Essity a publié quatre rapports avec des ventes dix fois trop petites : le rapport suivant le révèle."""
    for an in sorted(c["ex"], reverse=True):
        e, s = c["ex"].get(an), c["ex"].get(an + 1)
        if not e or not s or "p" not in s:
            continue
        d = math.log10(s["p"]["ca"] / e["n"]["ca"])
        if abs(d) > 0.9 and abs(d - round(d)) < 0.1:
            faux = e["n"]["ca"]
            for a in [a for a in c["ex"] if a <= an and 1 / 3 < c["ex"][a]["n"]["ca"] / faux < 3]:
                print("échelle fausse, écarté :", c["nom"], a)
                del c["ex"][a]


def nettoyer_da(c):
    """Écarte des amortissements très inférieurs à l'habitude du groupe : la balise n'en couvre qu'une partie."""
    blocs = [x for e in c["ex"].values() for x in (e["n"], e.get("p")) if x]
    parts = sorted(x["dac"] / x["ca"] for x in blocs if x.get("dac"))
    mediane = parts[len(parts) // 2] if parts else 0
    habituel = sorted(x["dac"] for x in blocs if x.get("dac"))
    habituel = habituel[len(habituel) // 2] if habituel else 0
    for x in blocs:
        if x.get("dac") and x["dac"] / x["ca"] < 0.55 * mediane and x["dac"] < 0.65 * habituel:
            print("amortissements incomplets, écartés :", c["nom"], x["ca"], x["dac"])
            x.pop("dac"), x.pop("da", None)


PUBLIE = r":(EbitdaCourant|CurrentEbitda|RecurringEbitda|EbitdaBeforeNonRecurringItems|MargeOperationnelleAvantAmortissements)$"


def ebitda_courant(f):
    return next((round(v / 1e6, 2) for k, v in f.items() if v and re.search(PUBLIE, k, re.I)), None)


def verifier_ebe(e):
    """N et N-1 d'un même rapport. L'EBITDA courant publié passe avant le calcul. Si amortissements et
    dépréciations ne sont pas séparables et bondissent, le calcul mélangerait courant et exceptionnel : pas d'EBE."""
    n, p = e["n"], e.get("p")
    pub = [x.pop("_pub", None) for x in (n, p) if x]
    if p and all(pub):
        n["ebe"], p["ebe"] = pub
        return
    if p and "ebe" in n and "ebe" in p and n["dac"] == n.get("da") and p["dac"] == p.get("da") and abs(n["dac"] / p["dac"] - 1) > 0.2 + max(0, n["ca"] / p["ca"] - 1):
        print("amortissements non séparables, pas d'EBE :", n["ca"], p["dac"], n["dac"])
        n.pop("ebe"), p.pop("ebe")


def verifier_roa(nom, x):
    """Grosse perte exceptionnelle et dépréciations non isolées (Worldline 2025, écart d'acquisition) : elles n'ont pas été
    réintégrées, donc « résultat avant amortissements » serait un faux nom."""
    if None in (x.get("roa"), x.get("roc"), x.get("rop"), x.get("da")) or x["da"] != x.get("dac"):
        return
    if x["roc"] - x["rop"] > 0.5 * abs(x["roc"] + x["da"]) and x["roa"] < 0:
        print("dépréciation non réintégrée, pas de résultat avant amortissements :", nom, x["ca"], x["roa"])
        x.pop("roa")


def agregats(x):
    """ebe : résultat courant + amortissements courants. roa : résultat opérationnel + amortissements et dépréciations."""
    for cle, res, am in (("ebe", "roc", "dac"), ("roa", "rop", "da")):
        if x.get(res) is not None and x.get(am) and abs(x[res] + x[am]) <= 1.5 * x["ca"]:
            x[cle] = round(x[res] + x[am], 2)


def exercice(fin):
    """Une clôture de janvier à mai est rattachée à l'année précédente, qui couvre la plupart des mois."""
    return int(fin[:4]) - (int(fin[5:7]) <= 5)


def retard(r, fin):
    return (dt.date.fromisoformat(r["cloture"]) - dt.date.fromisoformat(fin)).days


# Foncières, assureurs et holdings : la balise lue n'est qu'une partie de leurs revenus (honoraires, services).
PARTIELS = ("ALTAREA", "ALTAREIT", "ICADE", "COFACE", "EURAZEO", "RALLYE", "AYVENS", "INSTITUT NATIONAL", "CIE INDUSTRIELLE")
# Rapports du groupe déposés sous l'identifiant d'une filiale.
ALIAS = {"JCDECAUX DEVELOPPEMENT": "JCDECAUX SE"}


def lire_societes(brut, garder):
    soc, ecarts = {}, {}
    lei = {r["nom"]: r["lei"] for r in brut}
    for r in brut:
        vrai = ALIAS.get(r["nom"])
        if vrai in lei:
            r = {**r, "nom": vrai, "lei": lei[vrai]}
        s = secteur(r["nom"] or "")
        if not r["monnaie"] or not garder(r, s):
            continue
        e = exercices(r)
        # La date de clôture annoncée est parfois fausse (date de publication, année suivante) :
        # on retient le dernier exercice de 12 mois réellement présent dans les comptes.
        fins = [x for x in sorted(e, reverse=True) if -12 < retard(r, x) < 380 and postes(e[x])]
        if not fins:
            continue
        n = postes(e[fins[0]])
        avant = [x for x in e if 350 <= (dt.date.fromisoformat(fins[0]) - dt.date.fromisoformat(x)).days <= 380]
        p = postes(e[avant[0]]) if avant else None
        c = soc.setdefault(r["lei"], {"id": r["lei"], "nom": joli(r["nom"]), "pays": r["pays"], "secteur": s, "ex": {}})
        an, ecart = exercice(fins[0]), abs(retard(r, fins[0]))
        if an in c["ex"] and ecarts[r["lei"], an] <= ecart:
            continue  # un rapport à la date juste passe avant un rapport mal daté
        ecarts[r["lei"], an] = ecart
        c["ex"][an] = {"fin": fins[0], "devise": r["monnaie"], "n": n, **({"p": p} if p else {}), "src": r["json"]}
    for c in soc.values():
        nettoyer_echelle(c)
        nettoyer_da(c)
        for e in c["ex"].values():
            for x in (e["n"], e.get("p")):
                if x:
                    agregats(x)
            verifier_ebe(e)
            for x in (e["n"], e.get("p")):
                if x:
                    verifier_roa(c["nom"], x)
    return {k: c for k, c in soc.items() if c["ex"]}


def ecrire(chemin, objet):
    json.dump(objet, open(chemin, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def main(brut, sortie):
    brut, jour = json.load(gzip.open(brut, "rt", encoding="utf-8")), dt.date.today().isoformat()
    soc = lire_societes(brut, lambda r, s: s)
    liste = sorted(soc.values(), key=lambda c: (c["secteur"], c["nom"]))
    ecrire(sortie, {"maj": jour, "source": "filings.xbrl.org", "societes": liste})
    print(len(liste), "sociétés,", sum(len(c["ex"]) for c in liste), "exercices")
    # Page d'accueil : toutes les sociétés françaises cotées, rangées par identifiant LEI, trois derniers exercices.
    utiles, groupes = ("ca", "ebe", "roc", "roa", "rop", "rn"), {}
    for k, c in lire_societes(brut, lambda r, s: r["pays"] == "FR" and not (r["nom"] or "").upper().startswith(PARTIELS)).items():
        court = lambda x: {u: x[u] for u in utiles if u in x}
        groupes[k] = {"nom": c["nom"], **({"duel": 1} if k in soc else {}), "ex": {an: {"fin": e["fin"], "devise": e["devise"], "n": court(e["n"]), **({"p": court(e["p"])} if "p" in e else {}), "src": e["src"]}
                      for an, e in sorted(c["ex"].items())[-3:]}}
    ecrire(re.sub(r"[^/]+$", "groupes.json", sortie), {"maj": jour, "groupes": groupes})
    print(len(groupes), "sociétés françaises cotées pour la page d'accueil")


if __name__ == "__main__":
    main(*sys.argv[1:3])
