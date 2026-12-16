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

  function ratios(x) {
    return {
      txEbe: part(x.ebe, x.ca), txRop: part(x.rop, x.ca), rd: part(x.rd, x.ca), capex: part(x.capex, x.ca),
      cogs: part(x.cogs, x.ca), sga: part(x.sga, x.ca), perso: part(x.perso, x.ca), achats: part(x.achats, x.ca), ext: part(x.ext, x.ca),
      capexDa: ok(x.capex, x.da) && x.da > 0 ? x.capex / x.da : null,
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
    effets.push({ cle: "autres", nom: effets.length > 1 ? "Autres produits et charges" : "Ensemble des coûts (détail non publié)", v: reste });
    return { total, effets, detail: effets.length > 2, croissance: (n.ca / n1.ca - 1) * 100, dTaux: n[m] / n.ca * 100 - n1[m] / n1.ca * 100 };
  }

  /* Moteur principal : le poste qui explique le plus la variation, dans le même sens qu'elle. */
  function moteur(d) {
    const m = d.effets.filter(e => Math.sign(e.v) === Math.sign(d.total)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    const f = d.effets.filter(e => Math.sign(e.v) === -Math.sign(d.total)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    return { moteur: m[0] || null, frein: f[0] || null };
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

  /* Effort moyen (R&D ou investissement, en % des ventes) face à la suite : croissance annuelle et variation du taux d'EBE. */
  function effort(annees, cle, m = "ebe") {
    const l = annees.filter(x => ok(x.ca, x[m]) && x.ca > 0);
    if (l.length < 3) return null;
    const d = l[0], f = l[l.length - 1], ans = f.an - d.an, e = l.map(x => part(x[cle], x.ca)).filter(x => x !== null);
    if (ans < 2 || e.length < 2 || d.devise !== f.devise) return null;
    return { effort: e.reduce((s, x) => s + x, 0) / e.length, croissance: ((f.ca / d.ca) ** (1 / ans) - 1) * 100, dTaux: f[m] / f.ca * 100 - d[m] / d.ca * 100, taux: f[m] / f.ca * 100, de: d.an, a: f.an };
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
  const mesure = (...paires) => ["ebe", "rop"].find(m => paires.every(x => x && ok(x.n[m], x.p[m]) && x.p.ca > 0)) || null;

  const TAUX = { EUR: 1, USD: 0.9, GBP: 1.17, DKK: 0.134, SEK: 0.09, NOK: 0.086 }; // ordre de grandeur, sert seulement à comparer les tailles
  const taille = (x, dev) => x.ca * (TAUX[dev] || 1);
  /* Duels parlants : deux sociétés du même secteur dont le résultat évolue en sens contraire. */
  function duels(societes, an) {
    const out = [];
    for (let i = 0; i < societes.length; i++) for (let j = i + 1; j < societes.length; j++) {
      const A = societes[i], B = societes[j];
      if (A.secteur !== B.secteur) continue;
      const a = paire(A, an), b = paire(B, an), m = mesure(a, b);
      if (!m) continue;
      const r = taille(a.n, a.n.devise) / taille(b.n, b.n.devise);
      if (r > 6 || r < 1 / 6) continue;
      const da = decomposer(a.p, a.n, m), db = decomposer(b.p, b.n, m);
      if (!da.detail || !db.detail || da.total * db.total >= 0 || Math.abs(da.dTaux) > 25 || Math.abs(db.dTaux) > 25 || da.dTaux * da.total <= 0 || db.dTaux * db.total <= 0) continue;
      const [perd, gagne] = da.total < 0 ? [A, B] : [B, A];
      out.push({ a: perd, b: gagne, m, score: Math.abs(da.dTaux - db.dTaux) * Math.sqrt(Math.min(taille(a.n, a.n.devise), taille(b.n, b.n.devise)) / 1000), da: da.total < 0 ? da : db, db: da.total < 0 ? db : da });
    }
    return out.sort((x, y) => y.score - x.score);
  }

  const api = { niveau, annees, paire, mesure, duels, POSTES, FONCTION, NATURE, ratios, decomposer, moteur, divergence, spearman, mediane, effort };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.COTEES = api;
})(this);
