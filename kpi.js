/* Logique de contrôle de gestion : nettoyage des comptes, indicateurs, analyse d'écarts.
   Aucune dépendance au navigateur, donc testable seule (node tests/kpi.test.js). */
(function (root) {
  "use strict";
  const PLAFOND_CA = 1e12; // au-delà, la ligne source est considérée comme erronée

  const num = v => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const div = (a, b, k = 1) => (a === null || b === null || b === 0 ? null : (a / b) * k);

  function nettoyerLigne(r) {
    const c = r.confidentiality;
    // Compte de résultat confidentiel : la source écrit 0, ce qui n'est pas un vrai zéro.
    // « Publication simplifiée » : les montants sont publics, seule la présentation est abrégée.
    const publicOk = !c || /^(public$|publication simplifi)/i.test(String(c).trim());
    const m = k => (publicOk ? num(r[k]) : null);
    const ca = m("chiffre_d_affaires");
    if (ca !== null && Math.abs(ca) > PLAFOND_CA) return null;
    if (!r.date_cloture_exercice) return null;
    const surCA = ca !== null && ca > 0;
    // Pour ces ratios, la source écrit 0 quand le poste n'est pas renseigné (ex. comptes consolidés).
    const nz = v => (v === 0 ? null : v);
    const l = {
      date: String(r.date_cloture_exercice).slice(0, 10),
      type: String(r.type_bilan || "").toUpperCase(),
      confidentiel: !publicOk,
      ca, margeBrute: m("marge_brute"), ebe: m("ebe"), ebit: m("ebit"), rn: m("resultat_net"),
      bfrJours: surCA ? nz(m("poids_bfr_exploitation_sur_ca_jours")) : null,
      clients: surCA ? nz(m("credit_clients_jours")) : null,
      fournisseurs: surCA ? nz(m("credit_fournisseurs_jours")) : null,
      stocks: surCA ? nz(m("rotation_des_stocks_jours")) : null,
      caf: surCA ? m("caf_sur_ca") : null,
      autonomie: num(r.autonomie_financiere),
      endettement: num(r.taux_d_endettement),
      liquidite: nz(num(r.ratio_de_liquidite)),
      remboursement: m("capacite_de_remboursement"),
    };
    l.txMargeBrute = surCA ? div(l.margeBrute, ca, 100) : null;
    l.txEbe = surCA ? div(l.ebe, ca, 100) : null;
    l.txEbit = surCA ? div(l.ebit, ca, 100) : null;
    l.txRn = surCA ? div(l.rn, ca, 100) : null;
    return l;
  }

  const mediane = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

  /* Contrôle de cohérence des comptes consolidés. La base publique y contient des erreurs
     (EBE égal au CA, montants en milliers, colonne N-1 recopiée, zéros à la place de vides).
     On écarte ce qui n'est pas crédible et on garde la trace dans « ecartes ». */
  function fiabiliserConsolides(serie) {
    const s = serie.map(l => ({ ...l, ecartes: [],
      // Trop instables d'une année à l'autre dans les comptes consolidés pour être interprétés.
      bfrJours: null, clients: null, fournisseurs: null, stocks: null, caf: null, endettement: null, remboursement: null, liquidite: null,
      ca: l.ca === 0 ? null : l.ca, rn: l.rn === 0 ? null : l.rn, autonomie: l.autonomie === 0 ? null : l.autonomie }));
    const sansEbe = l => { l.margeBrute = l.ebe = l.ebit = l.txMargeBrute = l.txEbe = l.txEbit = null; };
    const sansCa = l => { l.ecartes.push("chiffre d'affaires"); l.ca = l.txRn = null; sansEbe(l); };
    const ref = mediane(s.filter(l => l.ca !== null).map(l => l.ca));
    s.forEach((l, i) => {
      if (l.ca === null) return sansEbe(l);
      if (l.ca < ref / 50 || l.ca > ref * 50) sansCa(l);
      else if (i && serie[i - 1].ca === l.ca) sansCa(l);
    });
    const rejeter = l => { l.ecartes.push("EBE"); sansEbe(l); };
    s.forEach(l => { if (l.txEbe !== null && l.txEbe >= 60) rejeter(l); });
    const reste = s.filter(l => l.txEbe !== null);
    if (reste.length >= 3) {
      const m = mediane(reste.map(l => l.txEbe)), tol = Math.max(10, 0.75 * Math.abs(m));
      reste.forEach(l => { if (Math.abs(l.txEbe - m) > tol) rejeter(l); });
    }
    s.forEach(l => { if (l.rn !== null && l.ca !== null && Math.abs(l.rn) > l.ca) { l.ecartes.push("résultat net"); l.rn = l.txRn = null; } if (l.rn === null) l.txRn = null; });
    return s;
  }

  /* Sépare comptes consolidés (K) et comptes de la société seule (C complet, S simplifié),
     trie par date et garde un seul dépôt par clôture (le complet de préférence). */
  function preparerComptes(lignes) {
    const jeux = { consolides: new Map(), societe: new Map() };
    for (const r of lignes || []) {
      const l = nettoyerLigne(r);
      if (!l) continue;
      const jeu = l.type === "K" ? jeux.consolides : jeux.societe;
      const deja = jeu.get(l.date);
      if (!deja || (deja.type === "S" && l.type === "C")) jeu.set(l.date, l);
    }
    const trier = m => [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
    return { consolides: fiabiliserConsolides(trier(jeux.consolides)), societe: trier(jeux.societe) };
  }

  /* Secours : l'API Recherche d'entreprises ne donne que CA et résultat net. */
  function depuisResume(finances) {
    return Object.entries(finances || {}).map(([an, f]) => nettoyerLigne({
      date_cloture_exercice: an + "-12-31", chiffre_d_affaires: f.ca, resultat_net: f.resultat_net,
    })).filter(Boolean).map(l => ({ ...l, resume: true })).sort((a, b) => a.date.localeCompare(b.date));
  }

  function moisEntre(a, b) {
    return Math.round((Date.parse(b) - Date.parse(a)) / (86400000 * 30.4375));
  }
  const comparable = (n, n1) => !!n && !!n1 && Math.abs(moisEntre(n1.date, n.date) - 12) <= 1;

  // Au-delà de 20 points d'écart en un an, on soupçonne une rupture dans les données avant d'interpréter.
  const rupture = (n, n1) => comparable(n, n1) && n.txEbe !== null && n1.txEbe !== null && Math.abs(n.txEbe - n1.txEbe) > 20;

  /* Écart d'EBE entre deux exercices = effet activité + effet taux de marge (somme exacte). */
  function ecartEbe(n, n1) {
    if (!comparable(n, n1) || rupture(n, n1)) return null;
    if ([n.ca, n1.ca, n.ebe, n1.ebe].some(v => v === null) || n.ca <= 0 || n1.ca <= 0) return null;
    const t0 = n1.ebe / n1.ca, t1 = n.ebe / n.ca;
    return { total: n.ebe - n1.ebe, activite: (n.ca - n1.ca) * t0, taux: (t1 - t0) * n.ca };
  }

  /* La source calcule le délai sur les ventes TTC et 360 jours. TVA supposée à 20 % : ordre de grandeur. */
  const TVA = 1.2, JOURS = 360;
  const tresoClients = (jours, ca) => jours * ca * TVA / JOURS;
  /* Autofinancement négatif : le ratio dette ÷ autofinancement devient négatif et ne veut plus rien dire. */
  const nonRemboursable = l => l.remboursement !== null && l.remboursement < 0;

  /* Constats automatiques. ton : "bien" | "attention" | "info" */
  function constats(n, n1, f) {
    const out = [];
    const ok = comparable(n, n1);
    if (n1 && !ok) out.push({ ton: "attention", texte: `Les deux dernières clôtures sont espacées de ${moisEntre(n1.date, n.date)} mois : pas de comparaison automatique d'un exercice à l'autre.` });
    if (ok && n.ca > 0 && n1.ca > 0) {
      const g = (n.ca / n1.ca - 1) * 100;
      if (rupture(n, n1)) out.push({ ton: "attention", texte: `Le taux d'EBE passe de ${f.pct(n1.txEbe)} à ${f.pct(n.txEbe)} en un an. Un tel saut vient souvent d'un changement de périmètre ou d'une erreur de saisie : à vérifier avant d'interpréter.` });
      else if (n.txEbe === null || n1.txEbe === null) out.push({ ton: "info", texte: `Ventes en variation de ${f.pct(g, true)} sur un an. Le taux d'EBE n'est pas comparable.` });
      else {
        const d = n.txEbe - n1.txEbe;
        if (g > 0 && d < -0.5) out.push({ ton: "attention", texte: `Les ventes progressent de ${f.pct(g)} mais le taux d'EBE perd ${f.pts(Math.abs(d))} : les charges augmentent plus vite que l'activité.` });
        else if (g < 0 && d > 0.5) out.push({ ton: "bien", texte: `Les ventes reculent de ${f.pct(Math.abs(g))}, mais le taux d'EBE gagne ${f.pts(d)} : les charges ont été ajustées.` });
        else if (d > 0.5) out.push({ ton: "bien", texte: `Le taux d'EBE gagne ${f.pts(d)} avec des ventes en variation de ${f.pct(g, true)}.` });
        else if (d < -0.5 && g > -0.5) out.push({ ton: "attention", texte: `Le taux d'EBE perd ${f.pts(Math.abs(d))} alors que les ventes sont stables : les charges ont augmenté.` });
        else if (d < -0.5) out.push({ ton: "attention", texte: `Ventes en recul de ${f.pct(Math.abs(g))} et taux d'EBE en baisse de ${f.pts(Math.abs(d))} : les charges n'ont pas suivi la baisse d'activité.` });
        else out.push({ ton: "info", texte: `Ventes en variation de ${f.pct(g, true)}, taux d'EBE stable.` });
      }
      if (n.clients !== null && n1.clients !== null && Math.abs(n.clients - n1.clients) >= 3) {
        const d = n.clients - n1.clients, cash = tresoClients(Math.abs(d), n.ca);
        out.push({ ton: d > 0 ? "attention" : "bien", texte: `Le délai clients calculé en fin d'exercice ${d > 0 ? "s'allonge" : "se réduit"} de ${f.jours(Math.abs(d))} : environ ${f.eur(cash)} de trésorerie ${d > 0 ? "immobilisée" : "libérée"} (TVA supposée à 20 %). Une grosse facture de fin d'année peut suffire à l'expliquer.` });
      }
    }
    if (n.ebe !== null && n.ebe < 0) out.push({ ton: "attention", texte: "L'EBE est négatif : l'exploitation consomme de la trésorerie avant même les investissements et la dette." });
    if (n.autonomie !== null && n.autonomie < 20) out.push({ ton: "attention", texte: `Les capitaux propres ne financent que ${f.pct(n.autonomie)} du bilan (repère usuel : 20 % minimum).` });
    if (n.liquidite !== null && n.liquidite > 0 && n.liquidite < 100) out.push({ ton: "attention", texte: `Le ratio de liquidité est de ${f.pct(n.liquidite)} : les dettes à court terme dépassent les actifs à court terme.` });
    if (nonRemboursable(n)) out.push({ ton: "attention", texte: "L'autofinancement est négatif : l'activité ne dégage pas de quoi rembourser la dette." });
    if (n.remboursement !== null && n.remboursement > 4) out.push({ ton: "attention", texte: `Il faudrait ${f.dec(n.remboursement)} années d'autofinancement pour rembourser la dette (repère bancaire usuel : 3 à 4 ans).` });
    return out;
  }

  /* Conclusion : trois axes, puis des suites à donner classées par priorité et chiffrées.
     Ce sont des pistes déduites des comptes, pas un diagnostic. */
  function conclusion(serie, i, f) {
    const n = serie[i], n1 = serie[i - 1], ok = comparable(n, n1);
    if (!n || n.ca === null || n.ca <= 0) return null;
    const delta = k => (ok && n[k] !== null && n1[k] !== null ? n[k] - n1[k] : null);
    const dE = rupture(n, n1) ? null : delta("txEbe"), dC = delta("clients"), dS = delta("stocks"), dB = delta("bfrJours");
    const actions = [], axes = [];
    const axe = (nom, ton, texte) => axes.push({ nom, ton, texte });

    if (n.txEbe === null) axe("Rentabilité", "info", "EBE non disponible.");
    else if (n.ebe < 0) axe("Rentabilité", "attention", `L'exploitation perd ${f.eur(-n.ebe)} avant amortissements.`);
    else if (dE !== null && dE < -0.5) axe("Rentabilité", "attention", `Taux d'EBE de ${f.pct(n.txEbe)}, en baisse de ${f.pts(-dE)}.`);
    else if (dE === null) axe("Rentabilité", "info", `Taux d'EBE de ${f.pct(n.txEbe)}, sans exercice précédent comparable.`);
    else axe("Rentabilité", "bien", `Taux d'EBE de ${f.pct(n.txEbe)}${dE > 0.5 ? `, en hausse de ${f.pts(dE)}` : ", stable"}.`);

    const derive = [dC >= 3 && "délai clients", dS >= 5 && "stocks", dB >= 5 && "BFR"].filter(Boolean);
    if ([n.clients, n.stocks, n.bfrJours].every(v => v === null)) axe("Trésorerie d'exploitation", "info", "Délais et BFR non disponibles.");
    else if (derive.length) axe("Trésorerie d'exploitation", "attention", `En hausse sur un an : ${derive.join(", ")}.`);
    else if ([dC, dS, dB].every(v => v === null)) axe("Trésorerie d'exploitation", "info", "Pas d'exercice comparable pour juger l'évolution.");
    else axe("Trésorerie d'exploitation", "bien", "Pas de dérive marquée des délais sur un an.");

    const fragile = [n.autonomie !== null && n.autonomie < 20 && "capitaux propres faibles", n.remboursement !== null && n.remboursement > 4 && "dette longue à rembourser", nonRemboursable(n) && "autofinancement négatif", n.liquidite !== null && n.liquidite < 100 && "liquidité tendue"].filter(Boolean);
    if ([n.autonomie, n.remboursement, n.liquidite].every(v => v === null)) axe("Solidité financière", "info", "Données de bilan non disponibles.");
    else if (fragile.length) axe("Solidité financière", "attention", fragile.join(", ").replace(/^./, c => c.toUpperCase()) + ".");
    else axe("Solidité financière", "bien", "Aucun des repères usuels disponibles n'est franchi.");

    const act = (titre, faire, enjeu) => actions.push({ titre, faire, enjeu });
    if (n.ebe !== null && n.ebe < 0) act("Rétablir l'exploitation", "Établir le seuil de rentabilité, puis passer en revue les charges fixes et les activités déficitaires.", `Il manque ${f.eur(-n.ebe)} pour ramener l'EBE à l'équilibre.`);
    else if (dE !== null && dE < -0.5) act("Expliquer la baisse du taux d'EBE", "Décomposer l'écart entre prix de vente, mix produits, achats et masse salariale, puis suivre ces postes chaque mois.", `Revenir au taux précédent rapporterait ${f.eur(-dE / 100 * n.ca)} par an, à ventes égales.`);
    if (dC >= 3) act("Réduire le délai clients", "Analyser la balance âgée, relancer les plus gros retards et revoir les conditions de paiement.", `Revenir au délai précédent libérerait environ ${f.eur(tresoClients(dC, n.ca))} (TVA supposée à 20 %).`);
    if (dS >= 5) act("Réduire les stocks", "Repérer les références à rotation lente, puis ajuster les prévisions et les quantités commandées.", `La durée de stockage a augmenté de ${f.jours(dS)} en un an.`);
    if (dB >= 5 && !(dC >= 3) && !(dS >= 5)) act("Comprendre la hausse du BFR", "Isoler la part des clients, des stocks et des fournisseurs.", `${f.jours(dB)} de plus représentent environ ${f.eur(dB * n.ca / JOURS)} à financer.`);
    if (fragile.length) act("Sécuriser le financement", "Bâtir un plan de trésorerie sur 12 mois et vérifier l'échéancier de la dette avant tout nouvel investissement.", `Points relevés : ${fragile.join(", ")}.`);
    const connus = axes.filter(a => a.ton !== "info").length;
    if (!actions.length && connus < 3) act("Compléter les données avant de conclure", "Récupérer dans le rapport annuel l'EBITDA, le BFR et la dette des deux derniers exercices, ou analyser une filiale dont les comptes sont plus détaillés.", `Axes à compléter : ${axes.filter(a => a.ton === "info").map(a => a.nom.toLowerCase()).join(", ")}.`);
    else if (!actions.length) act("Tenir la performance dans la durée", "Mettre en place un suivi mensuel du chiffre d'affaires, du taux d'EBE et du BFR, avec un écart au budget.", `Repère utile : un point de taux d'EBE vaut ${f.eur(n.ca / 100)} par an.`);

    const deb = serie.slice(0, i + 1).find(l => l.ca !== null && l.ca > 0);
    const ans = deb ? (Date.parse(n.date) - Date.parse(deb.date)) / (365.25 * 86400000) : 0;
    const tendance = ans >= 1.9 ? `Depuis ${deb.date.slice(0, 4)}, les ventes évoluent en moyenne de ${f.pct((Math.pow(n.ca / deb.ca, 1 / ans) - 1) * 100, true)} par an, rachats et cessions compris.` : "";
    const pb = axes.filter(a => a.ton === "attention").map(a => a.nom.toLowerCase());
    const titre = pb.length ? `À travailler en priorité : ${pb.join(", ").replace(/, ([^,]*)$/, " et $1")}.`
      : !connus ? "Données insuffisantes pour conclure." : connus === 3 ? "Pas de signal d'alerte sur les trois axes." : "Pas de signal d'alerte, mais une partie des données manque.";
    return { titre, tendance, axes, actions };
  }

  /* Répartition des ventes, lue dans les cases de la liasse fiscale :
     FC / 210 marchandises, FF / 214 biens produits, FI / 218 services, FJ et FK France et export.
     Retourne null si la somme ne retombe pas sur le chiffre d'affaires. */
  function ventes(l, caConnu, commerce) {
    const x = l.liasse, v = k => num(x[k]) || 0, MAX = 2147483647; // au-delà, la source plafonne les montants
    if (l.type === "K") return null; // comptes consolidés : tout y est rangé en « marchandises »
    const simple = l.type === "S";
    const parts = simple ? { marchandises: v("210"), biens: v("214"), services: v("218") } : { marchandises: v("FC"), biens: v("FF"), services: v("FI") };
    const somme = parts.marchandises + parts.biens + parts.services, ca = simple ? somme : v("FL");
    if (ca <= 0 || Object.values(parts).concat(ca).some(p => p >= MAX || p < 0)) return null;
    const proche = (a, b) => Math.abs(a - b) <= Math.max(5, Math.abs(b) * 0.001);
    if (!proche(somme, ca) || (caConnu && !proche(ca, caConnu))) return null;
    // Sans détail France / export, la case « marchandises » sert parfois de case par défaut.
    if (!simple && !commerce && parts.marchandises === ca && v("FA") + v("FB") === 0) return null;
    const export_ = !simple && v("FJ") > 0 && proche(v("FJ") + v("FK"), ca) ? v("FK") : null;
    return { date: l.date, ca, parts, export: export_ };
  }
  function dernieresVentes(liasses, comptes, commerce) {
    const tri = [...liasses].sort((a, b) => b.date.localeCompare(a.date) || a.type.localeCompare(b.type));
    for (const l of tri) {
      const c = comptes.societe.find(k => k.date === l.date && k.type === l.type);
      const r = ventes(l, c && c.ca, commerce);
      if (r) return r;
    }
    return null;
  }

  const api = { tresoClients, nonRemboursable, ventes, dernieresVentes, conclusion, nettoyerLigne, preparerComptes, depuisResume, comparable, ecartEbe, constats, moisEntre };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KPI = api;
})(this);
