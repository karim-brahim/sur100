"""Transforme les rapports bruts en un petit fichier pour le site : donnees/cotees.json.

Pour chaque exercice on garde l'année N et l'année N-1 publiées DANS LE MÊME rapport :
le groupe y a déjà corrigé les changements de périmètre ou de méthode."""
import collections, datetime as dt, gzip, json, re, sys

from secteurs import joli, secteur

I = "ifrs-full:"


def premier(f, *noms):
    for n in noms:
        if f.get(I + n) is not None:
            return f[I + n]


def somme(f, *noms):
    v = [f[I + n] for n in noms if f.get(I + n) is not None]
    return sum(v) if v else None


def amortissements(f):
    v = premier(f, "AdjustmentsForDepreciationAndAmortisationExpenseAndImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss")
    if v:
        return abs(v)
    v = premier(f, "AdjustmentsForDepreciationAndAmortisationExpense")
    if v:
        return abs(v) + abs(premier(f, "AdjustmentsForImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss") or 0)
    v = premier(f, "DepreciationAmortisationAndImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss", "DepreciationAndAmortisationExpense")
    if v:
        return abs(v)
    v = somme(f, "AdjustmentsForDepreciationExpense", "AdjustmentsForAmortisationExpense")
    if v:
        return abs(v)
    # Lignes propres au groupe : dans le tableau de flux, on additionne les morceaux (usines, loyers, brevets).
    propre = {k.split(":")[1]: abs(x) for k, x in f.items() if not k.startswith(I) and x and re.search(r"amorti|deprec", k, re.I)
              and not re.search(r"before|profitloss|resultat|reconcile|excludingdep|impot|tax|financ\w*cost|selling|salesgeneral|personal|dividend|ebitda|^\w+:OW", k, re.I)}
    flux = [x for k, x in propre.items() if re.match(r"adjust|ajust", k, re.I)]
    if flux:
        return sum(flux)
    if sum(k.startswith("DepreciationRightOfUse") for k in propre):
        return sum(propre.values())
    return max(propre.values()) if propre else None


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
    # Ventes : le total publié, sinon les ventes de biens ou de contrats.
    ca = premier(f, "Revenue", "RevenueFromContractsWithCustomers", "RevenueFromSaleOfGoods", "RevenueFromRenderingOfServices")
    if not ca or ca < 5e6:
        return None
    a = lambda *n: abs(v) if (v := premier(f, *n)) is not None else None
    (rop, rec), da = resultat_operationnel(f), amortissements(f)
    sga = a("SellingGeneralAndAdministrativeExpense")
    if sga is None:
        com = a("SalesAndMarketingExpense", "SellingExpense")
        dis = a("DistributionCosts")
        adm = a("AdministrativeExpense", "GeneralAndAdministrativeExpense")
        l = [x for x in (com, dis, adm) if x is not None]
        sga = sum(l) if len(l) >= 2 else propre(f, r"(sales|selling|general|marketing)\w*(admin|distribution)", r"profit|before|cash")
    pub = propre(f, r":\w*(advertis|publicit|promotion)", r"cash|liabil|asset|payable")
    if sga is not None and pub and pub < ca / 2 and a("SellingGeneralAndAdministrativeExpense", "SellingExpense") not in (None, pub):
        sga += pub
    capex = a("PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets")
    if capex is None:
        l = [abs(x) for n in ("PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities", "PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities", "PaymentsForDevelopmentProjectExpenditure") if (x := f.get(I + n)) is not None]
        capex = sum(l) if f.get(I + "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities") is not None else propre(
            f, r"(purchase|acqui|payment|investment)\w*(property|tangible|immobilisationscorp)|capitalexpend|:capex|operatinginvestments", r"proceed|disposal|subsidiar|business|adjust|before|payable|liabil|financial|titres|equity")
    x = {"ca": ca, "rop": rop, "da": da, "ebe": rop + da if rop is not None and da else None, "rn": premier(f, "ProfitLoss"),
         "cogs": a("CostOfSales"), "rd": a("ResearchAndDevelopmentExpense"), "sga": sga,
         "achats": a("RawMaterialsAndConsumablesUsed"), "ext": a("ServicesExpense", "OtherExpenseByNature"), "perso": a("EmployeeBenefitsExpense"),
         "capex": capex, "cfo": premier(f, "CashFlowsFromUsedInOperatingActivities")}
    # Un poste nul ou plus grand que 1,5 fois les ventes trahit une erreur de saisie.
    for k in ("cogs", "rd", "sga", "achats", "ext", "perso", "capex", "da"):
        if x[k] is not None and (x[k] == 0 or x[k] > 1.5 * ca):
            x[k] = None
    if x["ebe"] is not None and abs(x["ebe"]) > 1.5 * ca or x["da"] is None:
        x["ebe"] = None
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


def retard(r, fin):
    return (dt.date.fromisoformat(r["cloture"]) - dt.date.fromisoformat(fin)).days


def main(brut, sortie):
    soc, ecarts = {}, {}
    for r in json.load(gzip.open(brut, "rt", encoding="utf-8")):
        s = secteur(r["nom"] or "")
        if not s or not r["monnaie"]:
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
        if not n:
            continue
        c = soc.setdefault(r["lei"], {"id": r["lei"], "nom": joli(r["nom"]), "pays": r["pays"], "secteur": s, "ex": {}})
        an, ecart = int(fins[0][:4]), abs(retard(r, fins[0]))
        if an in c["ex"] and ecarts[r["lei"], an] <= ecart:
            continue  # un rapport à la date juste passe avant un rapport mal daté
        ecarts[r["lei"], an] = ecart
        c["ex"][an] = {"fin": fins[0], "devise": r["monnaie"], "n": n, **({"p": p} if p else {}), "src": r["json"]}
    soc = {k: c for k, c in soc.items() if c["ex"]}
    liste = sorted(soc.values(), key=lambda c: (c["secteur"], c["nom"]))
    json.dump({"maj": dt.date.today().isoformat(), "source": "filings.xbrl.org", "societes": liste}, open(sortie, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(len(liste), "sociétés,", sum(len(c["ex"]) for c in liste), "exercices")


if __name__ == "__main__":
    main(*sys.argv[1:3])
