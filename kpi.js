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

  /* Société seule : mêmes pièges (zéro à la place d'un vide, année recopiée, montant sans rapport avec les autres). */
  function fiabiliserSociete(serie) {
    const ref = mediane(serie.filter(l => l.ca > 0).map(l => l.ca)) || 0;
    if (ref < 1e6) return serie; // petites sociétés : trop de vrais zéros et de montants ronds
    return serie.map((l0, i) => {
      const l = { ...l0, ecartes: [] }, avant = serie[i - 1];
      const sansEbe = () => { l.margeBrute = l.ebe = l.ebit = l.txMargeBrute = l.txEbe = l.txEbit = null; };
      const sansCa = m => { l.ecartes.push(m); l.ca = l.txRn = l.bfrJours = l.clients = l.fournisseurs = l.stocks = l.caf = null; sansEbe(); };
      if (l.ca === 0) sansCa("chiffre d'affaires à zéro");
      else if (l.ca !== null && l.ca < ref / 1000) sansCa("chiffre d'affaires sans rapport avec les autres années");
      else if (avant && l.ca !== null && l.ca === avant.ca) sansCa("chiffre d'affaires identique à l'année précédente");
      else if (l.ebe !== null && l.ebe !== 0 && Math.abs(l.ebe) < l.ca / 1e5 && ref > 1e8) { l.ecartes.push("EBE sans rapport avec les ventes"); sansEbe(); }
      return l;
    });
  }

  /* Sociétés cotées : les comptes publiés pour la Bourse font référence pour le groupe. Même forme que les autres
     lignes, avec en plus « avant » : l'année précédente telle que le groupe l'a corrigée dans le même rapport. */
  function depuisBourse(g) {
    // Une seule définition pour toute la série : EBE courant, sinon résultat avant amortissements (« brut » : exceptionnels compris).
    const blocs = Object.values(g.ex).flatMap(e => [e.n, e.p]).filter(Boolean), tous = (...k) => blocs.every(x => k.every(z => x[z] !== undefined));
    const brut = !tous("ebe", "roc") && tous("roa", "rop"), cle = tous("ebe", "roc") ? "ebe" : brut ? "roa" : null, res = cle === "ebe" || (!brut && tous("roc")) ? "roc" : "rop";
    const ligne = (fin, x) => {
      const m = v => (v === undefined || v === null ? null : v * 1e6), ca = m(x.ca), ebit = m(x[res]);
      const l = { date: fin, type: "K", bourse: true, brut, courant: res === "roc", confidentiel: false, ca, margeBrute: null, ebe: cle ? m(x[cle]) : null, ebit, rn: m(x.rn),
        bfrJours: null, clients: null, fournisseurs: null, stocks: null, caf: null, autonomie: null, endettement: null, liquidite: null, remboursement: null, txMargeBrute: null };
      return Object.assign(l, { txEbe: div(l.ebe, ca, 100), txEbit: div(ebit, ca, 100), txRn: div(l.rn, ca, 100) });
    };
    return Object.keys(g.ex).map(Number).sort((a, b) => a - b).map(a => { const e = g.ex[a];
      return { ...ligne(e.fin, e.n), ...(e.p && e.p.ca > 0 ? { avant: ligne((+e.fin.slice(0, 4) - 1) + e.fin.slice(4).replace("-02-29", "-02-28"), e.p) } : {}) }; });
  }
  const precedent = (serie, i) => (serie[i] && serie[i].avant) || serie[i - 1];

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
    return { consolides: fiabiliserConsolides(trier(jeux.consolides)), societe: fiabiliserSociete(trier(jeux.societe)) };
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
  const saut = (n, n1) => comparable(n, n1) && n.txEbe !== null && n1.txEbe !== null && Math.abs(n.txEbe - n1.txEbe) > 20;
  /* Rupture de périmètre probable : ventes en variation de 25 % ou plus, ou plusieurs postes du bilan qui sautent ensemble.
     Les indicateurs des deux années ne décrivent alors pas la même entreprise. Renvoie la liste des signes, ou null. */
  const SAUTS = [["bfrJours", 60, "BFR", "j"], ["clients", 45, "délai clients", "j"], ["fournisseurs", 60, "délai fournisseurs", "j"], ["stocks", 60, "stocks", "j"], ["liquidite", 100, "liquidité", "pts"], ["autonomie", 15, "autonomie", "pts"]];
  function perimetre(n, n1) {
    if (!comparable(n, n1)) return null;
    const ventes = n.ca > 0 && n1.ca > 0 ? (n.ca / n1.ca - 1) * 100 : 0;
    const bilan = SAUTS.map(([k, s, nom, u]) => ({ nom, u, d: n[k] === null || n1[k] === null || n[k] === undefined || n1[k] === undefined ? 0 : n[k] - n1[k], s })).filter(x => Math.abs(x.d) >= x.s);
    return Math.abs(ventes) >= 25 || bilan.length >= 2 ? { ventes: Math.abs(ventes) >= 25 ? ventes : null, bilan } : null;
  }
  const rupture = (n, n1) => saut(n, n1) || !!perimetre(n, n1);

  /* Seuils de signification : en dessous, une variation n'est ni bonne ni mauvaise.
     Taux : 1 point, moins si la marge est mince (0,5 point sur une marge de 5 %), avec un plancher de 0,3 point. */
  const seuilTaux = t => Math.max(0.3, Math.min(1, Math.abs(t ?? 10) / 10));
  const notable = (d, mode, ref) => Math.abs(d) >= (mode === "pts" ? seuilTaux(ref) : mode === "j" ? 3 : mode === "ans" ? 0.3 : 1);
  /* Niveau au-delà du repère : une amélioration ne suffit pas pour parler de résultat favorable. */
  const HORS_REPERE = { ca: () => false, ebe: v => v < 0, rn: v => v < 0, txEbe: v => v < 0, caf: v => v < 0, clients: v => v > 60, autonomie: v => v < 20, endettement: v => v > 100, liquidite: v => v < 100, remboursement: v => v > 4 };
  const horsRepere = (k, v) => !!(v !== null && HORS_REPERE[k] && HORS_REPERE[k](v));

  /* Holding ou siège : son métier est de détenir des filiales, pas de vendre. Un diagnostic d'exploitation n'a pas de sens. */
  const estHolding = (naf, l) => /^(64\.2|70\.1)/.test(naf || "") || !!(l && l.ca > 0 && l.rn > l.ca && l.ebe !== null && l.ebe < l.rn / 2);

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
    const ok = comparable(n, n1), pm = perimetre(n, n1);
    if (n1 && !ok) out.push({ ton: "attention", texte: `Les deux dernières clôtures sont espacées de ${moisEntre(n1.date, n.date)} mois : pas de comparaison automatique d'un exercice à l'autre.` });
    if (ok && !pm && n.ca > 0 && n1.ca > 0) {
      const g = (n.ca / n1.ca - 1) * 100;
      if (saut(n, n1)) out.push({ ton: "attention", texte: `Le taux d'EBE passe de ${f.pct(n1.txEbe)} à ${f.pct(n.txEbe)} en un an. Un tel saut vient souvent d'un changement de périmètre ou d'une erreur de saisie : à vérifier avant d'interpréter.` });
      else if (n.txEbe === null || n1.txEbe === null) out.push({ ton: "info", texte: `Ventes en variation de ${f.pct(g, true)} sur un an. Le taux d'EBE n'est pas comparable.` });
      else {
        const d = n.txEbe - n1.txEbe, s = seuilTaux(n1.txEbe);
        if (g > 0 && d < -s) out.push({ ton: "attention", texte: `Les ventes progressent de ${f.pct(g)} mais le taux d'EBE perd ${f.pts(Math.abs(d))} : les charges augmentent plus vite que l'activité.` });
        else if (g < 0 && d > s) out.push({ ton: "bien", texte: `Les ventes reculent de ${f.pct(Math.abs(g))}, mais le taux d'EBE gagne ${f.pts(d)} : les charges ont été ajustées.` });
        else if (d > s) out.push({ ton: "bien", texte: `Le taux d'EBE gagne ${f.pts(d)} avec des ventes en variation de ${f.pct(g, true)}.` });
        else if (d < -s && g > -0.5) out.push({ ton: "attention", texte: `Le taux d'EBE perd ${f.pts(Math.abs(d))} alors que les ventes sont stables : les charges ont augmenté.` });
        else if (d < -s) out.push({ ton: "attention", texte: `Ventes en recul de ${f.pct(Math.abs(g))} et taux d'EBE en baisse de ${f.pts(Math.abs(d))} : les charges n'ont pas suivi la baisse d'activité.` });
        else out.push({ ton: "info", texte: `Ventes en variation de ${f.pct(g, true)}, taux d'EBE stable.` });
      }
      if (n.clients !== null && n1.clients !== null && Math.abs(n.clients - n1.clients) >= 3) {
        const d = n.clients - n1.clients, cash = tresoClients(Math.abs(d), n.ca);
        out.push({ ton: d > 0 ? "attention" : "bien", texte: `Le délai clients calculé en fin d'exercice ${d > 0 ? "s'allonge" : "se réduit"} de ${f.jours(Math.abs(d))} : environ ${f.eur(cash)} de trésorerie ${d > 0 ? "immobilisée" : "libérée"} (TVA supposée à 20 %). Une grosse facture de fin d'année peut suffire à l'expliquer.` });
      }
    }
    if (n.ebit !== null && n.ebit < 0 && n.ebe !== null && n.ebe >= 0) out.push({ ton: "attention", texte: `L'EBE est positif, mais le résultat d'exploitation est négatif (${f.eur(n.ebit)}) : l'activité ne couvre pas l'usure de ses équipements.` });
    if (n.ebe !== null && n.ebe < 0) out.push({ ton: "attention", texte: "L'EBE est négatif : l'exploitation consomme de la trésorerie avant même les investissements et la dette." });
    if (n.autonomie !== null && n.autonomie < 20) out.push({ ton: "attention", texte: n.autonomie < 0 ? "Les capitaux propres sont négatifs : les pertes passées ont absorbé tout ce que les actionnaires avaient apporté." : `Les capitaux propres ne financent que ${f.pct(n.autonomie)} du bilan (repère usuel : 20 % minimum).` });
    if (n.liquidite !== null && n.liquidite > 0 && n.liquidite < 100) out.push({ ton: "attention", texte: `Le ratio de liquidité est de ${f.pct(n.liquidite)} : les dettes à court terme dépassent les actifs à court terme.` });
    if (nonRemboursable(n)) out.push({ ton: "attention", texte: "L'autofinancement est négatif : l'activité ne dégage pas de quoi rembourser la dette." });
    if (n.remboursement !== null && n.remboursement > 4) out.push({ ton: "attention", texte: `Il faudrait ${f.dec(n.remboursement)} années d'autofinancement pour rembourser la dette (repère bancaire usuel : 3 à 4 ans).` });
    return out;
  }

  /* Conclusion : trois axes, puis des suites à donner classées par priorité et chiffrées.
     Ce sont des pistes déduites des comptes, pas un diagnostic. */
  function conclusion(serie, i, f) {
    const n = serie[i], n1 = precedent(serie, i), ok = comparable(n, n1), pm = perimetre(n, n1);
    if (!n || n.ca === null || n.ca <= 0) return null;
    const delta = k => (ok && !pm && n[k] !== null && n1[k] !== null ? n[k] - n1[k] : null);
    const dE = rupture(n, n1) ? null : delta("txEbe"), dC = delta("clients"), dS = delta("stocks"), dB = delta("bfrJours");
    const actions = [], axes = [];
    const axe = (nom, ton, texte) => axes.push({ nom, ton, texte });

    // Pertes répétées : au moins deux résultats nets négatifs sur les trois derniers exercices connus.
    const trois = serie.slice(Math.max(0, i - 2), i + 1).filter(l => l.rn !== null), pertes = trois.filter(l => l.rn < 0).length >= 2;
    const usure = n.ebit !== null && n.ebit < 0, s = seuilTaux(n1 && n1.txEbe), suite = `${usure ? ` Mais le résultat d'exploitation est négatif (${f.eur(n.ebit)}).` : ""}${pertes ? ` ${trois.filter(l => l.rn < 0).length} exercices en perte sur les ${trois.length} derniers.` : ""}`;
    if (n.txEbe === null && n.ebit === null) axe("Rentabilité", pertes ? "attention" : "info", pertes ? suite.trim() : "Ni EBE ni résultat d'exploitation disponibles.");
    else if (n.txEbe === null) axe("Rentabilité", usure || pertes ? "attention" : "info", usure || pertes ? suite.trim().replace(/^Mais le/, "Le") : `EBE non disponible. Résultat d'exploitation : ${f.pct(n.txEbit)} des ventes.`);
    else if (n.ebe < 0) axe("Rentabilité", "attention", `L'exploitation perd ${f.eur(-n.ebe)} avant amortissements.${pertes ? suite.replace(/^ Mais[^.]*\./, "") : ""}`);
    else if (dE !== null && dE < -s) axe("Rentabilité", "attention", `Taux d'EBE de ${f.pct(n.txEbe)}, en baisse de ${f.pts(-dE)}.${suite}`);
    else if (usure || pertes) axe("Rentabilité", "attention", `Taux d'EBE de ${f.pct(n.txEbe)}.${suite}`);
    else if (dE === null) axe("Rentabilité", "info", `Taux d'EBE de ${f.pct(n.txEbe)}, sans exercice précédent comparable.`);
    else axe("Rentabilité", "bien", `Taux d'EBE de ${f.pct(n.txEbe)}${dE > s ? `, en hausse de ${f.pts(dE)}` : ", stable"}.`);

    const derive = [dC >= 3 && "délai clients", dS >= 5 && "stocks", dB >= 5 && "BFR"].filter(Boolean);
    if ([n.clients, n.stocks, n.bfrJours].every(v => v === null)) axe("Trésorerie d'exploitation", "info", "Délais et BFR non disponibles.");
    else if (derive.length) axe("Trésorerie d'exploitation", "attention", `En hausse sur un an : ${derive.join(", ")}.`);
    else if ([dC, dS, dB].every(v => v === null)) axe("Trésorerie d'exploitation", "info", "Pas d'exercice comparable pour juger l'évolution.");
    else if ([dC, dS, dB].filter(v => v !== null).length < 2) axe("Trésorerie d'exploitation", "info", "Un seul indicateur disponible : trop peu pour conclure.");
    else axe("Trésorerie d'exploitation", "bien", "Pas de dérive marquée des délais sur un an.");

    const fragile = [n.autonomie !== null && n.autonomie < 20 && "capitaux propres faibles", n.remboursement !== null && n.remboursement > 4 && "dette longue à rembourser", nonRemboursable(n) && "autofinancement négatif", n.liquidite !== null && n.liquidite < 100 && "liquidité tendue"].filter(Boolean);
    if ([n.autonomie, n.remboursement, n.liquidite].every(v => v === null)) axe("Solidité financière", "info", "Données de bilan non disponibles.");
    else if (fragile.length) axe("Solidité financière", "attention", fragile.join(", ").replace(/^./, c => c.toUpperCase()) + ".");
    else if ([n.autonomie, n.remboursement, n.liquidite].filter(v => v !== null).length < 2) axe("Solidité financière", "info", "Un seul indicateur disponible : trop peu pour conclure.");
    else axe("Solidité financière", "bien", "Aucun des repères usuels disponibles n'est franchi.");

    const act = (titre, faire, enjeu) => actions.push({ titre, faire, enjeu });
    if (pm) act("Vérifier le périmètre avant toute recommandation", "Chercher dans l'annexe des comptes ou le rapport de gestion une fusion, un apport, un rachat ou une cession, puis refaire la comparaison à périmètre constant.", "Aucun montant n'est proposé : les deux exercices ne décrivent sans doute pas la même entreprise.");
    else if (n.ebe !== null && n.ebe < 0) act("Rétablir l'exploitation", "Établir le seuil de rentabilité, puis passer en revue les charges fixes et les activités déficitaires.", `Il manque ${f.eur(-n.ebe)} pour ramener l'EBE à l'équilibre.`);
    else if (dE !== null && dE < -s) act("Expliquer la baisse du taux d'EBE", "Décomposer l'écart entre prix de vente, mix produits, achats et masse salariale, puis suivre ces postes chaque mois.", `Revenir au taux précédent rapporterait ${f.eur(-dE / 100 * n.ca)} par an, à ventes égales.`);
    if (dC >= 3) act("Réduire le délai clients", "Analyser la balance âgée, relancer les plus gros retards et revoir les conditions de paiement.", `Revenir au délai précédent libérerait environ ${f.eur(tresoClients(dC, n.ca))} (TVA supposée à 20 %).`);
    if (dS >= 5) act("Réduire les stocks", "Repérer les références à rotation lente, puis ajuster les prévisions et les quantités commandées.", `La durée de stockage a augmenté de ${f.jours(dS)} en un an.`);
    if (dB >= 5 && !(dC >= 3) && !(dS >= 5)) act("Comprendre la hausse du BFR", "Isoler la part des clients, des stocks et des fournisseurs.", `${f.jours(dB)} de plus représentent environ ${f.eur(dB * n.ca / JOURS)} à financer.`);
    if (!(n.ebe < 0) && (usure || pertes) && !pm) act("Passer sous l'EBE", "Examiner les amortissements, les frais financiers et les éléments exceptionnels : l'EBE seul masque ce qui coûte.", usure ? `Il manque ${f.eur(-n.ebit)} pour que l'activité couvre ses amortissements.` : "Les pertes répétées finissent par réduire les capitaux propres.");
    if (fragile.length) act("Sécuriser le financement", "Bâtir un plan de trésorerie sur 12 mois et vérifier l'échéancier de la dette avant tout nouvel investissement.", `Points relevés : ${fragile.join(", ")}.`);
    const connus = axes.filter(a => a.ton !== "info").length;
    if (!actions.length && connus < 3) act("Compléter les données avant de conclure", "Récupérer dans le rapport annuel l'EBITDA, le BFR et la dette des deux derniers exercices, ou analyser une filiale dont les comptes sont plus détaillés.", `Axes à compléter : ${axes.filter(a => a.ton === "info").map(a => a.nom.toLowerCase()).join(", ")}.`);
    else if (!actions.length) act("Tenir la performance dans la durée", "Mettre en place un suivi mensuel du chiffre d'affaires, du taux d'EBE et du BFR, avec un écart au budget.", `Repère utile : un point de taux d'EBE vaut ${f.eur(n.ca / 100)} par an.`);

    const deb = serie.slice(0, i + 1).find(l => l.ca !== null && l.ca > 0);
    const ans = deb ? (Date.parse(n.date) - Date.parse(deb.date)) / (365.25 * 86400000) : 0;
    const casse = serie.slice(1, i + 1).some((l, j) => perimetre(l, l.avant || serie[j])); // moyenne sans objet si le périmètre a changé
    const tendance = ans >= 1.9 && !casse ? `Depuis ${deb.date.slice(0, 4)}, les ventes évoluent en moyenne de ${f.pct((Math.pow(n.ca / deb.ca, 1 / ans) - 1) * 100, true)} par an, rachats et cessions compris.` : "";
    const pb = axes.filter(a => a.ton === "attention").map(a => a.nom.toLowerCase());
    const titre = connus < 2 && !pb.length ? "Non concluant : trop peu d'indicateurs fiables." : pb.length ? `À travailler en priorité : ${pb.join(", ").replace(/, ([^,]*)$/, " et $1")}.`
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
  function dernieresVentes(liasses, comptes, commerce, date) { // d'abord l'exercice affiché, sinon le plus récent
    const tri = [...liasses].sort((a, b) => (b.date === date) - (a.date === date) || b.date.localeCompare(a.date) || a.type.localeCompare(b.type));
    for (const l of tri) {
      const c = comptes.societe.find(k => k.date === l.date && k.type === l.type);
      const r = ventes(l, c && c.ca, commerce);
      if (r) return r;
    }
    return null;
  }

  const api = { precedent, depuisBourse, perimetre, notable, seuilTaux, horsRepere, estHolding, tresoClients, nonRemboursable, ventes, dernieresVentes, conclusion, nettoyerLigne, preparerComptes, depuisResume, comparable, ecartEbe, constats, moisEntre };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KPI = api;
})(this);
