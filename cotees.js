/* Analyse des sociétés cotées : d'où vient la variation de l'EBE, en quoi un concurrent diffère,
   et ce que disent la R&D et l'investissement. Sans dépendance au navigateur, donc testable. */
(function (root) {
  "use strict";
  const ok = (...v) => v.every(x => x !== null && x !== undefined);
  const part = (a, b) => (ok(a, b) && b > 0 ? a / b * 100 : null);

  /* Postes de coûts suivis. Ils sont publiés soit par fonction, soit par nature. */
  const POSTES = {
    cogs: "Coût des ventes", rd: "R&D", sga: "Frais commerciaux et administratifs",
    achats: "Achats et matières", ext: "Charges externes", perso: "Frais de personnel",
  };
  const FONCTION = ["cogs", "rd", "sga"], NATURE = ["achats", "ext", "perso"];

  const NON_DETAILLE = "Non détaillé dans la base";

  function ratios(x) {
    return {
      txEbe: part(x.ebe, x.ca), txRop: part(x.rop, x.ca), rd: part(x.rd, x.ca), capex: part(x.capex, x.ca),
      cogs: part(x.cogs, x.ca), sga: part(x.sga, x.ca), perso: part(x.perso, x.ca), achats: part(x.achats, x.ca), ext: part(x.ext, x.ca),
      capexDa: ok(x.capex, x.dac) && x.dac > 0 ? x.capex / x.dac : null,
    };
  }

  /* ΔEBE = effet ventes (à taux d'EBE constant) + un effet par poste de coût (variation de son poids
     dans les ventes) + autres. « Autres » est calculé par différence : la somme est toujours exacte. */
  function decomposer(n1, n, m = "ebe") {
    if (!n1 || !n || n1.devise !== n.devise || !ok(n1.ca, n.ca, n1[m], n[m]) || n1.ca <= 0 || n.ca <= 0) return null;
    const total = n[m] - n1[m], effets = [{ cle: "ventes", nom: "Ventes", v: (n.ca - n1.ca) * n1[m] / n1.ca }];
    const dispo = k => ok(n1[k], n[k]);
    const jeu = dispo("cogs") ? FONCTION : NATURE;
    for (const k of jeu) if (dispo(k)) effets.push({ cle: k, nom: POSTES[k], v: -(n[k] / n.ca - n1[k] / n1.ca) * n.ca, avant: n1[k] / n1.ca * 100, apres: n[k] / n.ca * 100 });
    const reste = total - effets.reduce((s, e) => s + e.v, 0);
    effets.push({ cle: "autres", nom: effets.length > 1 ? NON_DETAILLE : "Ensemble des coûts (détail non publié)", v: reste });
    // Part expliquée : poids des ventes et des postes publiés dans l'ensemble des mouvements.
    const poids = effets.reduce((s, e) => s + Math.abs(e.v), 0), detail = effets.length > 2;
    return { total, effets, detail, expliquee: detail ? (poids ? 1 - Math.abs(reste) / poids : 1) : 0, croissance: (n.ca / n1.ca - 1) * 100, dTaux: n[m] / n.ca * 100 - n1[m] / n1.ca * 100 };
  }

  /* Cascade : du résultat N-1 au résultat N. Chaque marche part de là où la précédente s'arrête. */
  function cascade(d, depart) {
    let c = depart;
    const l = [{ nom: "debut", de: 0, a: depart, total: true }];
    for (const e of d.effets) { l.push({ nom: e.nom, de: c, a: c + e.v, v: e.v }); c += e.v; }
    l.push({ nom: "fin", de: 0, a: depart + d.total, total: true });
    const pts = l.flatMap(x => [x.de, x.a]);
    return { etapes: l, min: Math.min(0, ...pts), max: Math.max(0, ...pts) };
  }

  /* Moteur principal : le poste publié qui explique le plus la variation, dans le même sens qu'elle.
     Le reliquat non détaillé n'est jamais présenté comme un facteur : on ne sait pas ce qu'il contient. */
  function moteur(d) {
    const l = d.effets.filter(e => e.cle !== "autres" || !d.detail), tri = s => l.filter(e => Math.sign(e.v) === s).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0] || null;
    return { moteur: tri(Math.sign(d.total)), frein: tri(-Math.sign(d.total)) };
  }

  /* Écart entre deux concurrents, en points de chiffre d'affaires : comparable malgré la taille et la devise. */
  function divergence(dA, dB, a1, b1) {
    const pts = (d, base) => Object.fromEntries(d.effets.map(e => [e.cle, e.v / base * 100]));
    const pa = pts(dA, a1.ca), pb = pts(dB, b1.ca);
    return [...new Set([...Object.keys(pa), ...Object.keys(pb)])].map(k => ({ cle: k, a: pa[k] ?? null, b: pb[k] ?? null, ecart: (pa[k] ?? 0) - (pb[k] ?? 0) }));
  }

  const rangs = v => { const s = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = []; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) r[s[k][1]] = (i + j - 1) / 2 + 1; i = j; } return r; };
  /* Corrélation de Spearman (sur les rangs) : peu sensible aux valeurs extrêmes. */
  function spearman(x, y) {
    if (x.length < 3) return null;
    const a = rangs(x), b = rangs(y), m = (a.length + 1) / 2;
    let h = 0, p = 0, q = 0;
    a.forEach((v, i) => { h += (v - m) * (b[i] - m); p += (v - m) ** 2; q += (b[i] - m) ** 2; });
    return p && q ? h / Math.sqrt(p * q) : null;
  }
  const mediane = v => { const s = v.filter(x => x !== null && x !== undefined).sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

  /* Effort moyen (R&D ou investissement, en % des ventes) face à la suite : croissance annuelle et variation du taux.
     Chaque maillon compare N et N-1 du MÊME rapport. Une variation des ventes de plus de 30 % signale en général une
     fusion, une scission ou le choc de 2020 : on ne garde que les années qui suivent. */
  function effort(c, cle, m = "roa") {
    let l = [];
    for (const an of Object.keys(c.ex).map(Number).sort((a, b) => a - b)) {
      const { n, p } = c.ex[an];
      if (l.length && an !== l[l.length - 1].an + 1) l = [];
      if (!p || !(n.ca > 0) || !(p.ca > 0) || Math.abs(n.ca / p.ca - 1) > 0.3) { l = []; continue; }
      l.push({ an, g: n.ca / p.ca, d: ok(n[m], p[m]) ? n[m] / n.ca * 100 - p[m] / p.ca * 100 : null, e: part(n[cle], n.ca) });
    }
    const e = l.map(x => x.e).filter(x => x !== null);
    if (l.length < 2 || e.length < 2) return null;
    return { effort: e.reduce((s, x) => s + x, 0) / e.length, croissance: (l.reduce((s, x) => s * x.g, 1) ** (1 / l.length) - 1) * 100,
      dTaux: l.every(x => x.d !== null) ? l.reduce((s, x) => s + x.d, 0) : null, de: l[0].an - 1, a: l[l.length - 1].an };
  }

  /* Un lien n'est retenu que s'il dépasse le seuil de 5 % ET survit au retrait de n'importe quel groupe. */
  function lien(x, y) {
    const r = spearman(x, y), seuil = n => 1.96 / Math.sqrt(n - 1);
    if (r === null) return { r: 0, solide: false };
    const sans = x.map((_, i) => spearman(x.filter((_, j) => j !== i), y.filter((_, j) => j !== i)));
    return { r, solide: Math.abs(r) >= seuil(x.length) && sans.every(s => s !== null && s * r > 0 && Math.abs(s) >= seuil(x.length - 1)) };
  }

  /* Un exercice est lu dans son propre rapport, sinon dans celui de l'année suivante (colonne N-1). */
  function niveau(c, an) {
    const e = c.ex[an], s = c.ex[an + 1];
    if (e) return { ...e.n, an, devise: e.devise };
    return s && s.p ? { ...s.p, an, devise: s.devise } : null;
  }
  function annees(c) {
    const l = new Set();
    for (const k of Object.keys(c.ex)) { l.add(+k); if (c.ex[k].p) l.add(+k - 1); }
    return [...l].sort((a, b) => a - b).map(a => niveau(c, a));
  }
  /* N et N-1 tirés du même rapport quand il existe : le groupe y a déjà retraité ses changements de périmètre. */
  function paire(c, an) {
    const e = c.ex[an];
    if (e && e.p) return { n: { ...e.n, an, devise: e.devise }, p: { ...e.p, an: an - 1, devise: e.devise }, meme: true };
    const n = niveau(c, an), p = niveau(c, an - 1);
    return n && p && n.devise === p.devise ? { n, p, meme: false } : null;
  }
  /* Du plus propre au plus brut : mesures courantes, puis résultats avec éléments exceptionnels.
     Quand les coûts sont publiés par fonction, ils contiennent déjà les amortissements : le résultat opérationnel
     courant retombe alors exactement sur « ventes − coûts », pas l'EBE. Il passe donc devant. */
  function mesure(...paires) {
    if (!paires.every(x => x && x.p.ca > 0)) return null;
    const fonction = paires.some(x => ok(x.n.cogs, x.p.cogs));
    return (fonction ? ["roc", "ebe", "roa", "rop"] : ["ebe", "roc", "roa", "rop"]).find(m => paires.every(x => ok(x.n[m], x.p[m]))) || null;
  }

  /* Éléments non courants de l'exercice : écart entre résultat opérationnel et résultat opérationnel courant. */
  const nonCourant = x => ok(x.roc, x.rop) ? x.rop - x.roc : null;

  /* Ce qui fragilise la lecture d'un groupe sur un exercice. grave : la comparaison peut être trompeuse. */
  function alertes(c, an, x, d, m) {
    const l = [], add = (cle, grave, v) => l.push({ cle, grave, v });
    if (!d.detail) add("couts", true);
    else if (d.expliquee < 0.7) add("reste", d.expliquee < 0.5, d.expliquee * 100);
    if (Math.abs(d.croissance) > 15) add("perimetre", true, d.croissance);
    const avant = c.ex[an - 1];
    if (x.meme && avant && avant.devise === x.p.devise) { const r = (x.p.ca / avant.n.ca - 1) * 100; if (Math.abs(r) > 3) add("retraite", false, r); }
    if (!x.meme) add("rapports", true);
    const courant = m === "ebe" || m === "roc", nc = nonCourant(x.n), nc1 = nonCourant(x.p);
    const gros = [[nc, x.n], [nc1, x.p]].some(([v, y]) => v !== null && Math.abs(v) > 0.2 * Math.abs(y.roc));
    if (gros) add("nonCourant", !courant, nc);
    else if (!courant && (nc === null || nc1 === null)) add("melange", false);
    const perte = ok(x.n.da, x.n.dac) ? x.n.da - x.n.dac : 0;
    if (!courant && perte > 0.01 * x.n.ca) add("depreciation", true, perte);
    if (ok(x.n.rd, x.p.rd) && x.n.rd / x.p.rd > 1.25 && part(x.n.rd, x.n.ca) - part(x.p.rd, x.p.ca) > 1) add("rd", true, (x.n.rd / x.p.rd - 1) * 100);
    return l;
  }
  /* Bonne : aucune alerte, hors simple correction de l'année précédente ou exceptionnels déjà exclus. */
  const fiabilite = (...listes) => { const l = listes.flat(), n = l.filter(a => a.grave).length; return n > 1 ? "fragile" : n || l.some(a => a.cle === "melange" || a.cle === "reste") ? "moyenne" : "bonne"; };

  const cloture = (c, an) => c.ex[an] ? c.ex[an].fin : c.ex[an + 1] ? (+c.ex[an + 1].fin.slice(0, 4) - 1) + c.ex[an + 1].fin.slice(4) : null;
  function ecartMois(A, B, an) {
    const a = cloture(A, an), b = cloture(B, an);
    return a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / (30.4375 * 86400000)) : 0;
  }

  /* Combien d'unités de monnaie pour 1 € : moyenne annuelle des taux de référence de la BCE (série EXR.A.*.EUR.SP00.A). */
  const CHANGE = {
    GBP: { 2019: 0.87777, 2020: 0.8897, 2021: 0.8596, 2022: 0.85276, 2023: 0.86979, 2024: 0.84662, 2025: 0.85679 },
    USD: { 2019: 1.1195, 2020: 1.1422, 2021: 1.1827, 2022: 1.053, 2023: 1.0813, 2024: 1.0824, 2025: 1.13 },
    SEK: { 2019: 10.5891, 2020: 10.4848, 2021: 10.1465, 2022: 10.6296, 2023: 11.4788, 2024: 11.4325, 2025: 11.0663 },
    DKK: { 2019: 7.4661, 2020: 7.4542, 2021: 7.437, 2022: 7.4396, 2023: 7.4509, 2024: 7.4589, 2025: 7.4634 },
    NOK: { 2019: 9.8511, 2020: 10.7228, 2021: 10.1633, 2022: 10.1026, 2023: 11.4248, 2024: 11.629, 2025: 11.7173 },
  };
  /* Taux de l'exercice, sinon le plus proche connu (2026 n'est pas terminé). null si la monnaie est inconnue. */
  function change(devise, an) {
    if (devise === "EUR") return { taux: 1, an };
    const t = CHANGE[devise]; if (!t) return null;
    const ans = Object.keys(t).map(Number), a = Math.min(Math.max(an, Math.min(...ans)), Math.max(...ans));
    return { taux: t[a], an: a };
  }
  const enEuros = (v, devise, an) => { const c = change(devise, an); return c ? v / c.taux : null; };
  const taille = (x, dev) => enEuros(x.ca, dev, x.an) ?? x.ca;
  /* Duels parlants : deux sociétés du même secteur dont le résultat évolue en sens contraire. */
  function duels(societes, an) {
    const out = [];
    for (let i = 0; i < societes.length; i++) for (let j = i + 1; j < societes.length; j++) {
      const A = societes[i], B = societes[j];
      if (A.secteur !== B.secteur || ecartMois(A, B, an) > 4) continue;
      const a = paire(A, an), b = paire(B, an), m = mesure(a, b);
      if (!m) continue;
      const r = taille(a.n, a.n.devise) / taille(b.n, b.n.devise);
      if (r > 6 || r < 1 / 6) continue;
      const da = decomposer(a.p, a.n, m), db = decomposer(b.p, b.n, m);
      if (!da.detail || !db.detail || da.total * db.total >= 0 || Math.abs(da.dTaux) > 25 || Math.abs(db.dTaux) > 25 || da.dTaux * da.total <= 0 || db.dTaux * db.total <= 0) continue;
      const [perd, gagne] = da.total < 0 ? [A, B] : [B, A];
      out.push({ a: perd, b: gagne, m, score: Math.abs(da.dTaux - db.dTaux) * Math.sqrt(Math.min(taille(a.n, a.n.devise), taille(b.n, b.n.devise)) / 1000), da: da.total < 0 ? da : db, db: da.total < 0 ? db : da });
    }
    // D'abord les duels les plus fiables, puis les mesures sans éléments exceptionnels, puis les plus marqués.
    const niveaux = { bonne: 0, moyenne: 1, fragile: 2 }, brut = x => +(x.m === "roa" || x.m === "rop");
    out.forEach(x => { x.fiab = fiabilite(...[[x.a, x.da], [x.b, x.db]].map(([c, d]) => alertes(c, an, paire(c, an), d, x.m))); });
    return out.sort((x, y) => niveaux[x.fiab] - niveaux[y.fiab] || brut(x) - brut(y) || y.score - x.score);
  }

  /* Concurrents directs, choisis à la main : c'est le duel affiché en premier quand on choisit un secteur. */
  const NATURELS = [["Sanofi", "GSK"], ["Emeis (ex-Orpea)", "Clariane (ex-Korian)"], ["FDJ", "Partouche"], ["Nexity", "Kaufman & Broad"], ["Demant", "GN Store Nord"], ["Renault", "Stellantis"], ["Valeo", "Forvia"],
    ["LVMH", "Kering"], ["Inditex (Zara)", "SMCP"], ["L'Oréal", "Unilever"], ["SEB", "BIC"], ["Pernod Ricard", "Diageo"], ["Danone", "Bonduelle"], ["Carrefour", "Casino"], ["Orange", "Telefónica"],
    ["Equinor", "BP"], ["Viridien", "Vallourec"], ["Engie", "Enel"], ["Neoen", "Voltalia"], ["Veolia", "Suez"], ["Saint-Gobain", "Imerys"], ["Schneider Electric", "Legrand"], ["Kone", "Atlas Copco"],
    ["Safran", "Rolls-Royce"], ["ASML", "ASM International"], ["Dassault Systèmes", "Amadeus"], ["Capgemini", "Sopra Steria"], ["Worldline", "Edenred"], ["Ubisoft", "Nacon"], ["Vinci", "Eiffage"],
    ["Publicis", "JCDecaux"], ["RELX", "Wolters Kluwer"], ["Randstad", "Groupe Crit"], ["Sodexo", "Elior"], ["Teleperformance", "Bureau Veritas"], ["Air France-KLM", "IAG"], ["TF1", "M6"]];
  function naturel(societes) {
    for (const [x, y] of NATURELS) { const a = societes.find(c => c.nom === x), b = societes.find(c => c.nom === y); if (a && b) return { a, b }; }
    return null;
  }

  /* Pour deux groupes, l'exercice le plus lisible parmi les trois derniers communs (le plus récent à égalité). */
  function meilleurExercice(A, B, ans) {
    const note = an => { const a = paire(A, an), b = paire(B, an), m = mesure(a, b); return [[A, a], [B, b]].flatMap(([c, x]) => alertes(c, an, x, decomposer(x.p, x.n, m), m)).filter(y => y.grave).length; };
    return ans.slice(0, 3).map(an => ({ an, n: note(an) })).sort((x, y) => x.n - y.n || y.an - x.an)[0]?.an ?? null;
  }

  /* Fiche du rapport sur filings.xbrl.org. Le dossier du fichier JSON, lui, ne s'ouvre pas dans un navigateur. */
  const lienRapport = src => "https://filings.xbrl.org/filing/" + src.split("/").slice(1, 6).join("-");

  const api = { meilleurExercice, NON_DETAILLE, NATURELS, naturel, nonCourant, alertes, fiabilite, cascade, niveau, annees, paire, mesure, duels, POSTES, FONCTION, NATURE, ratios, decomposer, moteur, divergence, spearman, lien, mediane, effort, cloture, ecartMois, lienRapport, change, enEuros };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.COTEES = api;
})(this);
