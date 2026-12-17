(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const API = "https://recherche-entreprises.api.gouv.fr/search";
  const RATIOS = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/ratios_inpi_bce/records";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const maj = s => { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); };

  /* ---------- formats ---------- */
  const nf = (v, d = 1, min = 0) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: min }).format(v).replace(/^-/, "−");
  const ND = "n.d.";
  const F = {
    eur(v) {
      if (v === null) return ND;
      const x = Math.abs(v);
      if (x >= 1e9) return nf(v / 1e9, 2) + " Md€";
      if (x >= 1e6) return nf(v / 1e6, 1) + " M€";
      if (x >= 1e4) return nf(v / 1e3, 0) + " k€";
      return nf(v, 0) + " €";
    },
    pct: (v, signe) => v === null ? ND : (signe && v > 0 ? "+" : "") + nf(v) + " %",
    pts: v => nf(v) + (Math.abs(v) >= 2 ? " points" : " point"),
    jours: v => v === null ? ND : nf(v, 0) + (Math.abs(v) >= 1.5 ? " jours" : " jour"),
    ans: v => v === null ? ND : nf(v) + (Math.abs(v) >= 2 ? " ans" : " an"),
    dec: v => nf(v),
    cent: v => nf(v, 2, 2) + " €",
    date: d => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
  };
  const an = l => l.date.slice(0, 4);
  // Deux clôtures la même année civile : on ajoute le mois pour les distinguer.
  const etiquette = (l, ls) => ls.filter(x => an(x) === an(l)).length > 1 ? l.date.slice(5, 7) + "/" + an(l) : an(l);

  /* ---------- appels ---------- */
  async function json(url) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const messageErreur = e => e.status === 429
    ? "Trop de recherches en peu de temps. Patientez quelques secondes, puis relancez."
    : "Le service public de données ne répond pas. Vérifiez votre connexion, puis relancez la recherche.";

  /* Wikidata relie une fiche au numéro SIREN (propriété P1616) : pas de risque d'homonyme. */
  async function activite(siren) {
    const wd = p => json("https://www.wikidata.org/w/api.php?format=json&origin=*&" + new URLSearchParams(p));
    const s = await wd({ action: "query", list: "search", srsearch: "haswbstatement:P1616=" + siren, srlimit: 1 });
    const id = s.query?.search?.[0]?.title;
    if (!id) return null;
    const e = (await wd({ action: "wbgetentities", ids: id, props: "claims|sitelinks", sitefilter: "frwiki" })).entities[id];
    const ids = p => (e.claims?.[p] || []).map(c => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
    const produits = [...new Set(ids("P1056"))].slice(0, 12);
    const titre = e.sitelinks?.frwiki?.title;
    const [noms, resume] = await Promise.all([
      produits.length ? wd({ action: "wbgetentities", ids: produits.join("|"), props: "labels", languages: "fr" }).catch(() => null) : null,
      titre ? json("https://fr.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(titre)).catch(() => null) : null,
    ]);
    return {
      produits: noms ? produits.map(p => noms.entities?.[p]?.labels?.fr?.value).filter(Boolean) : [],
      texte: resume?.extract || "", titre,
      site: (e.claims?.P856 || []).filter(c => c.rank !== "deprecated").sort((a, b) => (b.rank === "preferred") - (a.rank === "preferred")).map(c => c.mainsnak?.datavalue?.value).find(u => /^https?:\/\//.test(u || "")) || "",
    };
  }

  /* ---------- recherche ---------- */
  /* Société cotée : l'annuaire mondial GLEIF relie le SIREN à l'identifiant LEI, qui ouvre les comptes du groupe. */
  let groupes = null;
  async function groupeCote(siren) {
    const ecrits = siren + "," + siren.replace(/(...)(?=.)/g, "$1 "); // l'annuaire écrit le SIREN avec ou sans espaces
    const d = await json("https://api.gleif.org/api/v1/lei-records?" + new URLSearchParams({ "filter[entity.registeredAs]": ecrits }));
    const ids = (d.data || []).filter(x => x.attributes.entity.jurisdiction === "FR").map(x => x.attributes.lei);
    if (!ids.length) return null;
    groupes ??= json("donnees/groupes.json?v=2").catch(e => { groupes = null; throw e; });
    const g = (await groupes).groupes, id = ids.find(x => g[x]);
    return id ? { id, ...g[id] } : null;
  }

  let jeton = 0; // ignore les réponses arrivées après une nouvelle recherche
  const etat = { ent: null, comptes: null, jeu: "societe", i: 0, act: undefined };

  const CONSEIL = "Une enseigne n'est pas toujours une société : un magasin franchisé appartient souvent à une société qui porte un autre nom. Ce nom et son numéro SIREN figurent sur le ticket de caisse, la facture ou les mentions légales.";
  const simple = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’-]/g, " ").replace(/\bste?\b/g, m => m === "st" ? "saint" : "sainte").replace(/\s+/g, " ").trim();
  /* L'annuaire cherche dans les noms, pas dans les adresses. On repère donc une commune à la fin de la recherche. */
  async function villeDans(q) {
    const mots = q.split(/\s+/);
    for (let i = 1; i < mots.length && i < 5; i++) {
      const fin = mots.slice(i).join(" ");
      if (fin.length < 3) continue;
      const l = await json("https://geo.api.gouv.fr/communes?" + new URLSearchParams({ nom: fin, fields: "nom,code", limit: 10 })).catch(() => []);
      const c = l.filter(x => simple(x.nom) === simple(fin));
      if (c.length) return { reste: mots.slice(0, i).join(" "), nom: c[0].nom, codes: c.map(x => x.code).join(",") };
    }
    return null;
  }
  function lieu(r, ville) {
    const e = ville && r.matching_etablissements?.find(x => ville.codes.split(",").includes(x.commune)), v = e ? e.libelle_commune : r.siege?.libelle_commune;
    return v ? ", " + esc(v) : "";
  }

  async function chercher(q) {
    q = q.trim();
    const chiffres = q.replace(/\s/g, "");
    if (/^\d{14}$/.test(chiffres)) q = chiffres.slice(0, 9);
    else if (/^\d{9}$/.test(chiffres)) q = chiffres;
    if (q.length < 3) { $("#resultats").innerHTML = '<p class="msg">Tapez au moins trois caractères.</p>'; return; }
    if (window.APERCU) { $("#resultats").innerHTML = '<p class="msg">Ceci est un aperçu : la recherche réelle fonctionnera une fois le site hébergé. L\'exemple fictif ci-dessous montre le résultat.</p>'; return; }
    const moi = ++jeton;
    $("#fiche").hidden = true;
    if (!/^\d{9}$/.test(q)) history.replaceState(null, "", "#q=" + encodeURIComponent(q)); // l'adresse suit la recherche
    $("#resultats").innerHTML = '<p class="msg">Recherche en cours…</p>';
    try {
      const appel = p => json(API + "?" + new URLSearchParams({ per_page: 20, page: 1, ...p })).then(d => d.results || []);
      const siren = /^\d{9}$/.test(q);
      // Les grandes sociétés sont demandées à part : sinon des dizaines d'homonymes les repoussent hors de la liste.
      let trouves = (await Promise.all([appel({ q }), siren ? [] : appel({ q, categorie_entreprise: "GE,ETI" }).catch(() => [])])).flat();
      let intro = "Laquelle vous intéresse ? Un groupe possède souvent plusieurs sociétés, et des entreprises sans lien entre elles portent parfois le même nom.", ville = null;
      if (!trouves.length && !siren) {
        ville = await villeDans(q);
        if (ville) {
          trouves = (await appel({ q: ville.reste, code_commune: ville.codes })).filter(r => !r.matching_etablissements?.length || r.matching_etablissements.some(e => e.etat_administratif === "A" && ville.codes.split(",").includes(e.commune)));
          intro = `« ${esc(ville.reste)} » à ${esc(ville.nom)} :`;
          if (!trouves.length) {
            trouves = await appel({ q: ville.reste });
            if (trouves.length) intro = `Aucune société déclarée sous le nom « ${esc(ville.reste)} » à ${esc(ville.nom)}. ${CONSEIL} Voici les sociétés de ce nom dans d'autres villes :`;
          }
          q = ville.reste;
        }
      }
      if (moi !== jeton) return;
      trouves = [...new Map(trouves.map(r => [r.siren, r])).values()];
      const plat = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const rang = { GE: 0, ETI: 1, PME: 2 }, nq = plat(q);
      // Nom exact, puis nom qui contient la recherche, puis le reste (marques, dirigeants, homonymes).
      const exact = r => { const n = [r.nom_raison_sociale, r.nom_complet, r.sigle].map(plat); return n.includes(nq) ? 0 : n.some(x => (" " + x).includes(" " + nq)) ? 1 : 2; };
      const taille = r => rang[r.categorie_entreprise] ?? 3;
      const actifs = trouves.filter(r => r.etat_administratif !== "C" && (r.nom_complet || r.nom_raison_sociale)), proches = actifs.filter(r => exact(r) < 2);
      // Les résultats dont le nom ne contient pas la recherche (marques, dirigeants) ne servent que s'il n'y a rien de mieux.
      const liste = (proches.length >= 3 ? proches : actifs).map((r, i) => ({ r, i }))
        .sort((a, b) => (exact(a.r) === 2) - (exact(b.r) === 2) || taille(a.r) - taille(b.r) || exact(a.r) - exact(b.r) || a.i - b.i)
        .slice(0, 10).map(x => x.r);
      if (!liste.length) { $("#resultats").innerHTML = '<p class="msg">Aucune entreprise active trouvée. Essayez la raison sociale exacte ou le numéro SIREN.</p>' + (siren ? "" : `<p class="doux">${CONSEIL}</p>`); return; }
      if (/^\d{9}$/.test(q)) { $("#resultats").innerHTML = ""; return ouvrir(liste[0]); }
      $("#resultats").innerHTML = `<p class="msg">${intro}</p><ul class="liste">${liste.map((r, i) => `
        <li><button type="button" data-i="${i}"><strong>${esc(r.nom_complet)}</strong><span>${esc(NAF[(r.activite_principale || "").slice(0, 2)] || "Activité non précisée")}${lieu(r, ville)}${r.nombre_etablissements_ouverts > 1 ? `, ${r.nombre_etablissements_ouverts} établissements` : ""}${{ GE: ", grande entreprise", ETI: ", taille intermédiaire" }[r.categorie_entreprise] || ""}</span><span>SIREN ${r.siren.replace(/(...)(?=.)/g, "$1 ")}${KPI.estHolding(r.activite_principale) ? ", tête de groupe ou holding" : ""}</span></button></li>`).join("")}</ul>`;
      $("#resultats").querySelectorAll("[data-i]").forEach(b => b.onclick = () => { $("#resultats").innerHTML = ""; ouvrir(liste[b.dataset.i]); });
    } catch (e) {
      if (moi === jeton) $("#resultats").innerHTML = `<p class="msg erreur">${messageErreur(e)}</p>`;
    }
  }

  async function ouvrir(ent) {
    const moi = ++jeton;
    history.replaceState(null, "", "#siren=" + ent.siren);
    Object.assign(etat, { ent, comptes: null, act: undefined, groupe: null, demo: false, panne: false, liasses: undefined });
    rendre();
    // Comptes publiés pour la Bourse : on les attend un peu, car ils remplacent les comptes consolidés du greffe.
    const bourse = groupeCote(ent.siren).catch(() => null).then(g => { if (moi === jeton) { etat.groupe = g; if (g && etat.comptes && !etat.comptes.bourse) installer(etat.comptes); else rendreGroupe(); } });
    activite(ent.siren).catch(() => null).then(a => { if (moi === jeton) { etat.act = a; rendreActivite(); rendreVentes(); } });
    let lignes = [];
    try {
      const p = new URLSearchParams({ where: `siren="${ent.siren}"`, order_by: "date_cloture_exercice desc", limit: 100 });
      lignes = (await json(RATIOS + "?" + p)).results || [];
    } catch (e) { etat.panne = true; }
    await Promise.race([bourse, new Promise(r => setTimeout(r, 4000))]);
    if (moi !== jeton) return;
    installer(KPI.preparerComptes(lignes));
    // Détail des ventes : plus long à lire, il s'affiche quand il arrive.
    const connus = lignes.map(l => ({ date: String(l.date_cloture_exercice).slice(0, 10), type: l.type_bilan, ca: Number(l.chiffre_d_affaires) || 0 }));
    const delai = new Promise(r => setTimeout(r, 30000, []));
    const lu = connus.length ? import("./liasse.js?v=4").then(m => m.lireLiasses(ent.siren, connus)).catch(() => []) : [];
    const liasses = await Promise.race([lu, delai]);
    if (moi === jeton) { etat.liasses = liasses; rendreVentes(); }
  }

  function installer(c) {
    const utile = ls => ls.some(l => l.ca !== null);
    if (!utile(c.consolides) && !utile(c.societe)) {
      const r = KPI.depuisResume(etat.ent.finances);
      if (utile(r)) c = { consolides: [], societe: r };
    }
    // Société cotée : une seule référence pour le groupe, celle de la Bourse. Le greffe ne sert que pour la société seule.
    const ex = etat.groupe && Object.values(etat.groupe.ex);
    if (ex && ex.length && ex.every(e => e.devise === "EUR")) c = { ...c, consolides: KPI.depuisBourse(etat.groupe), bourse: true };
    etat.comptes = c;
    etat.jeu = utile(c.consolides) ? "consolides" : "societe";
    dernier();
    rendre();
  }
  function dernier() {
    const ls = etat.comptes[etat.jeu];
    let i = ls.length - 1;
    while (i > 0 && ls[i].ca === null) i--;
    etat.i = Math.max(i, 0);
  }

  /* ---------- affichage ---------- */
  function rendreSources() {
    const z = $("#sources"); if (!z) return;
    if (etat.demo) { z.innerHTML = "<p>Entreprise fictive : aucune source.</p>"; return; }
    const s = etat.ent.siren, a = etat.act, l = [
      a?.site && [a.site, "Site officiel de l'entreprise", "d'après Wikidata"],
      [`https://annuaire-entreprises.data.gouv.fr/entreprise/${s}`, "Fiche officielle", "Annuaire des entreprises, service public"],
      [`https://data.inpi.fr/entreprises/${s}`, "Comptes et actes déposés", "INPI, registre national des entreprises"],
      [`${RATIOS.replace(/records$/, "exports/csv")}?${new URLSearchParams({ where: `siren="${s}"`, order_by: "date_cloture_exercice desc", delimiter: ";" })}`, "Chiffres d'origine des KPI", "fichier CSV, ministère de l'Économie"],
      a?.titre && [`https://fr.wikipedia.org/wiki/${encodeURIComponent(a.titre)}`, "Présentation", "Wikipédia"],
    ].filter(Boolean);
    z.innerHTML = `<ul>${l.map(([u, n, d]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${n}</a> <small>${d}</small></li>`).join("")}</ul>`;
  }

  function rendreGroupe() {
    const z = $("#groupe"), g = etat.groupe; if (!z) return;
    if (!g) { z.innerHTML = ""; return; }
    const ans = Object.keys(g.ex).map(Number).sort((a, b) => b - a), x = a => g.ex[a].n, dev = g.ex[ans[0]].devise;
    const m = v => v === undefined ? ND : dev === "EUR" ? F.eur(v * 1e6) : F.eur(v * 1e6).replace("€", " " + dev);
    const mes = ["ebe", "roc", "roa", "rop"].find(k => ans.every(a => x(a)[k] !== undefined)), nom = { ebe: "EBE", roc: "Résultat opérationnel courant", roa: "Résultat avant amortissements", rop: "Résultat opérationnel" };
    const evol = a => { const { n, p } = g.ex[a]; return p && p.ca > 0 ? F.pct((n.ca / p.ca - 1) * 100, true) : ND; };
    const lignes = [["Chiffre d'affaires", a => m(x(a).ca)], ["Évolution des ventes <small>périmètre retraité par le groupe</small>", evol], mes && [nom[mes], a => m(x(a)[mes])], ["Résultat net", a => m(x(a).rn)]].filter(Boolean);
    if ($("#vide")) $("#vide").textContent = "Société seule : pas de chiffres exploitables";
    z.innerHTML = `<section><h3>Comptes du groupe, publiés pour la Bourse</h3><p>Cette société publie des comptes pour les marchés financiers. Voici ceux de <b>tout le groupe</b>, filiales comprises, lus dans ses rapports annuels.</p>
      <div class="defile"><table class="listing"><thead><tr><th scope="col">Exercice clos le</th>${ans.map(a => `<th scope="col">${g.ex[a].fin.split("-").reverse().join("/")}</th>`).join("")}</tr></thead><tbody>${lignes.map(([n, f]) => `<tr><th scope="row">${n}</th>${ans.map(a => `<td>${f(a)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="doux"><a href="https://filings.xbrl.org/filing/${esc(g.ex[ans[0]].src.split("/").slice(1, 6).join("-"))}" target="_blank" rel="noopener">Voir le dernier rapport disponible</a>${g.duel ? ` · <a href="cotees.html#a=${esc(g.id)}">Comparer ce groupe à un concurrent</a>` : ""}</p>
      <p class="doux">${etat.comptes?.bourse ? "L'analyse « Groupe consolidé » ci-dessous utilise ces mêmes chiffres. Celle de la « Société seule » vient des comptes déposés au greffe : c'est un autre périmètre." : "Les chiffres qui suivent viennent des comptes déposés au greffe : périmètre et définitions peuvent différer."}</p></section>`;
  }

  function rendreActivite() {
    rendreSources(); rendreGroupe();
    const z = $("#activite"); if (!z) return;
    const a = etat.act;
    if (a === undefined) { z.innerHTML = '<p class="doux">Recherche de la description…</p>'; return; }
    const code = etat.ent.activite_principale || "";
    const off = `<p class="doux">Activité déclarée : ${esc((NAF[code.slice(0, 2)] || "non précisée").toLowerCase())}${code ? ` (code NAF ${esc(code)})` : ""}.</p>`;
    z.innerHTML = (a?.texte ? `<p>${esc(a.texte)}${a.titre ? ` <a href="https://fr.wikipedia.org/wiki/${encodeURIComponent(a.titre)}">Lire sur Wikipédia</a>` : ""}</p>` : "")
      + (a?.produits?.length ? `<p>Produits et services recensés :</p><ul class="produits">${a.produits.map(p => `<li>${esc(maj(p))}</li>`).join("")}</ul>` : "") + off;
  }

  const NATURES = [["marchandises", "Revente de marchandises", "achetées puis revendues en l'état"], ["biens", "Vente de produits fabriqués", "par l'entreprise elle-même"], ["services", "Vente de services", "prestations, conseil, réparation, location…"]];
  function rendreVentes() {
    const z = $("#ventes"); if (!z) return;
    const div = (etat.ent.activite_principale || "").slice(0, 2), secteur = VENTES_SECTEUR[div];
    const enGeneral = secteur ? `<p class="doux">Dans son secteur déclaré, on vend en général : ${secteur}.</p>` : "";
    if (etat.liasses === undefined) { z.innerHTML = `<p class="doux">Lecture du détail des ventes dans les comptes…</p>`; return; }
    const affiche = etat.comptes?.[etat.jeu]?.[etat.i]?.date;
    const v = etat.comptes && KPI.dernieresVentes(etat.liasses, etat.comptes, ["45", "46", "47"].includes(div), affiche);
    const holding = KPI.estHolding(etat.ent.activite_principale), prod = etat.act?.produits || [];
    const mere = holding ? `<p><b>Attention :</b> cette société est une holding ou un siège social. Elle facture en général surtout ses filiales. Les ventes aux clients du groupe${prod.length ? ` (${prod.slice(0, 5).map(p => esc(p.toLowerCase())).join(", ")})` : ""} passent par d'autres sociétés.</p>` : "";
    const plafond = etat.liasses.some(l => l.liasse.FL === 2147483647);
    if (!v) { z.innerHTML = `<p>${plafond ? "La base publique plafonne chaque montant à 2,1 milliards d'euros : la répartition des ventes de cette très grande entreprise n'est pas lisible." : "La répartition entre marchandises, produits fabriqués et services n'est pas exploitable dans ses comptes publics."}</p>${mere}${enGeneral}`; return; }
    const l = NATURES.map(([k, nom, def]) => [nom, def, v.parts[k], v.parts[k] / v.ca * 100]).filter(x => x[2] > 0).sort((a, b) => b[2] - a[2]);
    const pct = p => p < 0.1 ? "moins de 0,1 %" : F.pct(p);
    z.innerHTML = `<p>Exercice ${v.date.slice(0, 4)}, société seule : ${F.eur(v.ca)} de ventes.${affiche && v.date.slice(0, 4) !== affiche.slice(0, 4) ? ` <b>Attention :</b> l'exercice analysé plus bas est ${affiche.slice(0, 4)}. Le détail des ventes n'est pas lisible pour cette année-là.` : ""}</p><ul class="natures">${l.map(([nom, def, m, p]) =>
      `<li style="--w:${p.toFixed(2)}%"><div class="lg"><span><b>${nom}</b> <small>${def}</small></span><span class="val"><strong>${pct(p)}</strong><small>${F.eur(m)}</small></span></div><div class="barre"></div></li>`).join("")}</ul>
      ${v.export !== null ? `<p>${v.export > 0 ? `${pct(v.export / v.ca * 100)} des ventes sont réalisées à l'export (${F.eur(v.export)}).` : "Toutes les ventes déclarées sont réalisées en France."}</p>` : ""}${mere}${enGeneral}`;
  }

  function cent(l) {
    // Comptes de groupe : les coûts y sont souvent classés par fonction (coût des ventes, R&D, frais commerciaux), pas par nature.
    const grp = l.type === "K";
    const pas = [["Ventes", 100, ""], ...(grp ? [] : [["Marge brute", l.txMargeBrute, "les achats de marchandises et de matières"]]),
      [l.brut ? "Résultat avant amortissements" : "EBE", l.txEbe, grp || l.txMargeBrute === null ? `les coûts du métier : production, R&D, commerce, administration${l.brut ? ", et les éléments exceptionnels" : ""}` : "les autres charges externes, les salaires et les impôts de production"],
      [l.bourse ? (l.courant ? "Résultat opérationnel courant" : "Résultat opérationnel") : "Résultat d'exploitation", l.txEbit, l.txEbe === null ? "l'ensemble des coûts du métier" : grp ? "les amortissements, y compris ceux des marques et brevets rachetés" : "l'usure des équipements (amortissements et provisions)"], ["Résultat net", l.txRn, "la dette, les éléments financiers et exceptionnels, et l'impôt sur les sociétés"]]
      .filter(p => p[1] !== null).map((p, i, t) => {
        if (!i) return p;
        const avant = t[i - 1][1], d = avant === null || p[1] === null ? null : avant - p[1];
        return [p[0], p[1], d === null ? "après " + p[2] : d >= 0 ? `${F.cent(d)} sont partis dans ${p[2]}` : `${F.cent(-d)} ont été regagnés sur ${p[2]}`];
      });
    if (l.ca === null || l.ca <= 0 || pas.length < 2) return "";
    const max = Math.max(...pas.map(p => Math.abs(p[1])));
    return `<section class="cent"><h3>Sur 100 € de ventes, il reste…</h3><ol>${pas.map(([n, v, d], i) => `
      <li class="${v < 0 ? "neg" : ""}" style="--w:${(Math.abs(v) / max * 100).toFixed(2)}%;--n:${i}"><div class="lg"><span><b>${n}</b>${d ? ` <small>${d}</small>` : ""}</span><strong>${F.cent(v)}</strong></div><div class="barre"></div></li>`).join("")}</ol></section>`;
  }

  /* Explications : calcul avec les chiffres affichés, lecture, levier d'action. */
  const EXPL = {
    ca: () => ["Somme des ventes facturées sur l'exercice, hors TVA.", "Il mesure la taille et l'activité, pas la performance : on peut vendre plus et gagner moins.", "Séparer l'effet prix, l'effet volume et l'effet de périmètre (rachats, cessions)."],
    ebit: n => [n.bourse ? "Ventes − coûts du métier, amortissements compris." : "EBE − amortissements et provisions.", "Il dit si l'activité couvre aussi l'usure de ses équipements. Il est négatif quand l'EBE ne suffit pas.", "Revoir les investissements peu utilisés et le rythme d'amortissement."],
    ebe: n => [n.brut ? "Résultat opérationnel + amortissements et dépréciations, éléments exceptionnels compris." : n.bourse ? "Résultat opérationnel courant + amortissements courants, ou EBITDA courant publié par le groupe." : n.type === "K" ? "Valeur donnée par la base publique, qui ne détaille pas son calcul pour les comptes de groupe." : "Marge brute − autres charges externes − salaires − impôts de production.", "C'est la performance du métier lui-même, avant les choix d'investissement et de financement.", "Suivre chaque grande famille de coûts en proportion des ventes."],
    rn: () => ["Résultat d'exploitation ± résultat financier ± exceptionnel − impôt sur les sociétés.", "Une vente d'actif ou une provision peut le faire bondir ou chuter sans lien avec l'activité.", "Toujours le lire à côté de l'EBE."],
    txEbe: n => [`${F.eur(n.ebe)} ÷ ${F.eur(n.ca)} = ${F.pct(n.txEbe)}`, "Il dépend beaucoup du secteur : faible dans la distribution, plus élevé dans la pharmacie ou le logiciel. Comparez avec un concurrent direct.", `Un point de taux d'EBE vaut ici ${F.eur(n.ca / 100)} par an.`],
    caf: n => [`Autofinancement ÷ ventes : sur 100 € vendus, ${F.cent(n.caf)} financent l'avenir.`, "Cet argent sert à investir, à rembourser la dette ou à verser des dividendes.", "L'améliorer passe surtout par l'EBE et le coût de la dette."],
    bfrJours: n => [`(Stocks + créances clients − dettes fournisseurs et autres dettes d'exploitation) ÷ ventes × 360. ${n.bfrJours > 0 ? `Cela représente environ ${F.eur(n.bfrJours * n.ca / 360)}.` : ""}`, n.bfrJours < 0 ? "Il est négatif : l'entreprise encaisse avant de payer, ce qui lui procure de la trésorerie." : "Plus il est élevé, plus il faut de trésorerie pour faire tourner l'activité.", "Encaisser plus tôt, stocker moins, négocier les délais fournisseurs."],
    clients: n => [`Créances clients en fin d'exercice rapportées aux ventes TTC. Un jour vaut environ ${F.eur(KPI.tresoClients(1, n.ca))} de trésorerie, TVA à 20 % comprise.`, "En France, le plafond légal entre entreprises est en principe de 60 jours après la facture.", "Balance âgée, relances, acomptes."],
    fournisseurs: () => ["Dettes fournisseurs rapportées aux achats.", "Un délai long soulage la trésorerie, mais peut signaler des retards de paiement.", "Comparer au délai clients : payer avant d'être encaissé creuse le BFR."],
    stocks: () => ["Stock à la clôture rapporté aux ventes × 360.", "Un stock qui tourne lentement immobilise de l'argent et risque de perdre de la valeur.", "Repérer les références lentes, affiner les prévisions."],
    autonomie: n => [`Sur 100 € de bilan, ${F.cent(n.autonomie)} viennent des actionnaires et des bénéfices conservés.`, "Au-dessus de 20 %, la structure est généralement jugée correcte, selon le secteur.", "Conserver les bénéfices ou augmenter le capital."],
    endettement: n => [`Pour 100 € de capitaux propres, l'entreprise porte ${F.cent(n.endettement)} de dettes financières.`, "Au-delà de 100 %, elle doit plus à ses prêteurs qu'elle ne possède en propre.", "À lire avec la capacité de remboursement."],
    liquidite: n => [`Pour 100 € à payer à court terme, elle dispose de ${F.cent(n.liquidite)} d'actifs à court terme.`, "Sous 100 %, les échéances proches dépassent les ressources proches. C'est courant dans la grande distribution.", "Plan de trésorerie, étalement de la dette."],
    remboursement: n => KPI.nonRemboursable(n) ? ["Dettes financières ÷ autofinancement annuel. Ici l'autofinancement est négatif : le ratio n'a pas de sens.", "L'activité consomme de l'argent : elle ne peut pas rembourser sa dette par elle-même.", "Rétablir l'EBE avant toute nouvelle dette."] : [`Dettes financières ÷ autofinancement annuel = ${F.ans(n.remboursement)}.`, "Les banques regardent souvent un repère de 3 à 4 ans.", "Augmenter l'autofinancement avant d'emprunter davantage."],
  };
  const comprendre = (k, n, nom) => { const [c, l, a] = EXPL[k](n);
    return `<dd class="plus"><details><summary>Comprendre<span class="vh"> : ${nom}</span></summary><p><b>Calcul.</b> ${c}</p><p><b>Lecture.</b> ${l}</p><p><b>Levier.</b> ${a}</p></details></dd>`; };

  function conclure(ls, i) {
    const c = KPI.conclusion(ls, i, F); if (!c) return "";
    const mot = { bien: "Favorable", attention: "À surveiller", info: "Non concluant" };
    return `<section class="conclusion"><h3>Conclusion et suites à donner</h3><p class="verdict">${c.titre}</p>${c.tendance ? `<p>${c.tendance}</p>` : ""}
      <ul class="constats">${c.axes.map(a => `<li class="${a.ton}"><b>${a.nom} : ${mot[a.ton].toLowerCase()}</b> ${a.texte}</li>`).join("")}</ul>
      <h4>Ce que je ferais ensuite</h4><ol class="suites">${c.actions.map(a => `<li><b>${a.titre}</b><span>${a.faire}</span><span class="enjeu">${a.enjeu}</span></li>`).join("")}</ol>
      <h4>À vérifier avant de décider</h4><p>Comparer avec un concurrent du même secteur, repérer les éléments exceptionnels et contrôler si le périmètre a changé (rachat, cession, fusion).</p>
      <p class="doux">Conclusion rédigée automatiquement à partir des comptes publics. Ce sont des pistes d'analyse, pas un diagnostic.</p></section>`;
  }

  // sens : +1 si une hausse est favorable, −1 si défavorable, 0 si neutre
  const GROUPES = [
    ["Rentabilité", [
      ["ca", "Chiffre d'affaires", F.eur, 1, "Total des ventes hors taxes.", "rel"],
      ["ebe", "EBE", F.eur, 1, "Ce que l'exploitation dégage avant amortissements, dette et impôt sur les sociétés.", "rel"],
      ["ebit", "Résultat d'exploitation", F.eur, 1, "EBE moins l'usure des équipements.", "rel"],
      ["rn", "Résultat net", F.eur, 1, "Bénéfice ou perte de l'exercice.", "rel"],
      ["txEbe", "Taux d'EBE", F.pct, 1, "EBE ÷ chiffre d'affaires.", "pts"],
      ["caf", "CAF sur CA", F.pct, 1, "Part des ventes transformée en autofinancement.", "pts"]]],
    ["Cycle d'exploitation", [
      ["bfrJours", "BFR d'exploitation", F.jours, -1, "Jours de ventes à financer entre les paiements et les encaissements.", "j"],
      ["clients", "Délai clients", F.jours, -1, "Temps moyen d'encaissement.", "j"],
      ["fournisseurs", "Délai fournisseurs", F.jours, 0, "Temps moyen de paiement des fournisseurs.", "j"],
      ["stocks", "Rotation des stocks", F.jours, -1, "Durée moyenne de stockage.", "j"]]],
    ["Structure financière", [
      ["autonomie", "Autonomie financière", F.pct, 1, "Capitaux propres ÷ total du bilan.", "pts"],
      ["endettement", "Taux d'endettement", F.pct, -1, "Dettes financières ÷ capitaux propres.", "pts"],
      ["liquidite", "Liquidité", F.pct, 1, "Actifs à court terme ÷ dettes à court terme.", "pts"],
      ["remboursement", "Capacité de remboursement", F.ans, -1, "Années d'autofinancement pour rembourser la dette.", "ans"]]],
  ];
  const quasiNuls = l => l.autonomie !== null && l.autonomie < 5; // la dette rapportée à presque rien ne veut rien dire
  function variation(n, n1, k, sens, mode) {
    if (!KPI.comparable(n, n1) || n[k] === null || n1[k] === null) return "";
    if (["remboursement", "endettement"].includes(k) && (n[k] < 0 || n1[k] < 0)) return "";
    if (k === "endettement" && (quasiNuls(n) || quasiNuls(n1))) return ""; // ratio négatif : pas de sens
    const d = n[k] - n1[k]; let t;
    if (mode === "rel") {
      if (n1[k] <= 0 || n[k] < 0) t = (d > 0 ? "+" : "") + F.eur(d);
      else t = F.pct(d / n1[k] * 100, true);
    } else t = (d > 0 ? "+" : "") + (mode === "pts" ? nf(d) + " pt" : mode === "j" ? nf(d, 0) + " j" : nf(d) + " an");
    // Comptes de groupe : une cession ou un rachat change les montants, sans être une bonne ou une mauvaise nouvelle.
    // Ni jugement sous le seuil de signification, ni « favorable » quand le niveau reste au-delà du repère.
    const petit = (["endettement", "liquidite"].includes(k) && Math.abs(d) < 5) || !KPI.notable(mode === "rel" ? (n1[k] ? d / Math.abs(n1[k]) * 100 : 100) : d, mode, n1[k]), hors = KPI.horsRepere(k, n[k]);
    const s = petit || (etat.jeu === "consolides" && mode === "rel") || KPI.perimetre(n, n1) ? 0 : Math.sign(d) * sens;
    const mot = s > 0 ? (hors ? ", en amélioration mais au-delà du repère" : ", favorable") : s < 0 ? ", défavorable" : petit ? ", peu significatif" : "";
    return `<span class="var ${s > 0 && !hors ? "bon" : s < 0 ? "mauvais" : ""}">${t} sur un an${mot}</span>`;
  }
  const lire = (l, k, fmt) => k === "endettement" && l[k] !== null && quasiNuls(l) ? (l.autonomie < 0 ? "capitaux propres négatifs" : "capitaux propres quasi nuls") : (k === "remboursement" || k === "endettement") && l[k] < 0 ? "non calculable" : fmt(l[k]);
  function kpis(n, n1, garder) {
    return GROUPES.map(([t, ks]) => {
      const vus = ks.filter(k => n[k[0]] !== null && (!garder || garder.includes(k[0])));
      return vus.length ? `<section><h3>${t}</h3><dl class="kpis">${vus.map(([k, nom0, fmt, sens, def, mode]) => [k, n.brut && k === "ebe" ? "Résultat avant amortissements" : n.brut && k === "txEbe" ? "Taux de résultat avant amortissements" : nom0, fmt, sens, n.brut && k === "txEbe" ? "Ce résultat ÷ chiffre d'affaires." : def, mode]).map(([k, nom, fmt, sens, def, mode]) =>
        `<div><dt>${nom}<small>${def}</small></dt><dd>${lire(n, k, fmt)}${variation(n, n1, k, sens, mode)}</dd>${comprendre(k, n, nom)}</div>`).join("")}</dl></section>` : "";
    }).join("");
  }

  function ecart(n, n1) {
    const e = KPI.ecartEbe(n, n1); if (!e) return "";
    const s = v => (v > 0 ? "+" : "") + F.eur(v);
    return `<section><h3>Pourquoi l'EBE a bougé</h3><table class="ecart"><tbody>
      <tr><th scope="row">EBE de l'exercice précédent</th><td>${F.eur(n1.ebe)}</td></tr>
      <tr><th scope="row">Effet activité <small>ventes en ${e.activite === 0 ? "stabilité" : n.ca > n1.ca ? "hausse" : "baisse"}, à taux d'EBE inchangé</small></th><td>${s(e.activite)}</td></tr>
      <tr><th scope="row">Effet taux <small>taux d'EBE passé de ${F.pct(n1.txEbe)} à ${F.pct(n.txEbe)}</small></th><td>${s(e.taux)}</td></tr>
      <tr class="tot"><th scope="row">EBE de l'exercice</th><td>${F.eur(n.ebe)}</td></tr></tbody></table></section>`;
  }

  function colonnes(ls, k, nom) {
    const d = ls.slice(-8).filter(l => l[k] !== null); if (d.length < 2) return "";
    // Une place par année : une année manquante laisse un vide. Deux clôtures la même année : places à la suite.
    const ans = d.map(l => +an(l)), unique = new Set(ans).size === ans.length, n = unique ? ans.at(-1) - ans[0] + 1 : d.length, place = i => unique ? ans[i] - ans[0] : i;
    const W = 320, H = 165, bas = 20, haut = 10, g = 60;
    const mx = Math.max(0, ...d.map(l => l[k])), mn = Math.min(0, ...d.map(l => l[k])), amp = mx - mn || 1;
    const y = v => haut + (mx - v) / amp * (H - haut - bas - (mn < 0 ? 14 : 0)), y0 = y(0), p = (W - g) / n, b = Math.min(24, p * .6);
    const fin = d[d.length - 1], graver = [mx, mx > 0 && mn < 0 ? null : (mx + mn) / 2, 0, mn].filter((v, i, t) => v !== null && t.indexOf(v) === i);
    const court = v => Math.abs(v) >= 1e9 ? nf(v / 1e9, 1) + " Md€" : F.eur(v);
    const forme = (x, v) => {
      const yv = y(v), h = Math.abs(yv - y0), r = Math.min(4, h), s = v >= 0 ? 1 : -1;
      return `M${x} ${y0}V${yv + s * r}Q${x} ${yv} ${x + r} ${yv}H${x + b - r}Q${x + b} ${yv} ${x + b} ${yv + s * r}V${y0}Z`;
    };
    const manque = []; if (unique) for (let a = ans[0]; a <= ans.at(-1); a++) if (!ans.includes(a)) manque.push(a);
    return `<figure><figcaption><b>${nom}</b><output>${etiquette(fin, ls)} : ${F.eur(fin[k])}</output></figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${nom}, ${d.map(l => etiquette(l, ls) + " : " + F.eur(l[k])).join(" ; ")}">
      ${graver.map(v => `<line x1="${g}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="axe"/><text class="grad" x="${g - 5}" y="${y(v) + 4}">${v ? court(v) : "0"}</text>`).join("")}
      ${d.map((l, i) => { const x = g + place(i) * p; return `<g class="col" data-t="${etiquette(l, ls)} : ${F.eur(l[k])}"><rect x="${x}" width="${p}" height="${H}" fill="transparent"/><path class="${l[k] < 0 ? "neg" : ""}" d="${forme(x + (p - b) / 2, l[k])}"/><text x="${x + p / 2}" y="${H - 4}">${etiquette(l, ls)}</text></g>`; }).join("")}
      ${manque.map(a => `<text x="${g + (a - ans[0] + .5) * p}" y="${H - 4}">n.d.</text>`).join("")}</svg></figure>`;
  }

  function tableau(ls) {
    const l8 = ls.slice(-8).reverse(), ks = GROUPES.flatMap(g => g[1]).filter(([k]) => l8.some(l => l[k] !== null));
    return `<details><summary>Voir tous les exercices en tableau</summary><div class="defile"><table class="listing"><thead><tr><th scope="col">Clôture</th>${l8.map(l => `<th scope="col">${l.date.split("-").reverse().join("/")}</th>`).join("")}</tr></thead>
      <tbody>${ks.map(([k, nom, fmt]) => `<tr><th scope="row">${nom}</th>${l8.map(l => `<td>${lire(l, k, fmt)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  }

  function csv() {
    const ls = etat.comptes[etat.jeu], ks = GROUPES.flatMap(g => g[1]);
    const unite = { rel: "€", pts: "%", j: "jours", ans: "années" };
    const c = v => v === null ? "" : String(Math.round(v * 100) / 100).replace(".", ",");
    const t = "﻿" + [["Clôture", ...ks.map(k => `${k[1]} (${unite[k[5]]})`)], ...ls.map(l => [l.date, ...ks.map(k => c(l[k[0]]))])].map(r => r.join(";")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([t], { type: "text/csv;charset=utf-8" }));
    a.download = `comptes_${String(etat.ent.siren).replace(/\s/g, "")}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* Holding : on ne juge pas une exploitation qui n'existe pas. On regarde ce qu'elle gagne et comment elle est financée. */
  function modeHolding(n, n1, deux) {
    const li = [n.rn !== null && `<b>Résultat net : ${F.eur(n.rn)}.</b> Il vient surtout des dividendes de ses filiales, pas de ses ventes${n.ca > 0 ? ` (${F.eur(n.ca)}, en général des services facturés aux filiales)` : ""}.`,
      n.autonomie !== null && `<b>Capitaux propres : ${F.pct(n.autonomie)} du bilan.</b> ${n.autonomie >= 50 ? "Les filiales sont surtout financées par les actionnaires." : n.autonomie < 20 ? "Le groupe repose beaucoup sur la dette ou les avances entre sociétés." : "Le financement est partagé entre actionnaires et dettes."}`,
      n.endettement !== null && !quasiNuls(n) && n.endettement >= 0 && `<b>Dettes financières : ${F.pct(n.endettement)} des capitaux propres.</b> Une holding emprunte souvent pour tout le groupe : ce chiffre ne dit rien sur chaque filiale.`].filter(Boolean);
    return `<section><h3>Une société qui détient des filiales</h3><p>Cette société est une holding ou un siège. Le détail « sur 100 € de ventes », le BFR et les délais n'ont pas de sens ici : ils ne sont pas affichés.</p><ul class="constats">${li.map(t => `<li>${t}</li>`).join("")}</ul>
      <p><b>Pour juger l'activité :</b> ${deux ? "choisissez « Groupe consolidé » ci-dessus." : "cherchez une de ses filiales qui vend aux clients, ou les comptes consolidés dans le rapport annuel du groupe."}</p></section>`;
  }

  const SOURCES = `<section class="sources"><h3>Sources sur cette entreprise</h3><div id="sources"></div></section>`;
  function rendre() {
    const { ent, comptes } = etat, z = $("#fiche"); z.hidden = false;
    const faits = [ent.siege?.libelle_commune, EFFECTIFS[ent.tranche_effectif_salarie] && EFFECTIFS[ent.tranche_effectif_salarie] + (["GE", "ETI"].includes(ent.categorie_entreprise) ? " dans cette société seule" : ""), ent.date_creation && "créée en " + ent.date_creation.slice(0, 4), "SIREN " + ent.siren].filter(Boolean);
    const tete = `${etat.demo ? '<p class="bandeau">Entreprise fictive : ces chiffres sont inventés pour montrer le fonctionnement du site.</p>' : ""}
      <h2>${esc(ent.nom_complet)}</h2><p class="doux">${faits.map(esc).join(", ")}</p>
      <section><h3>Ce qu'elle fait et ce qu'elle vend</h3><div id="activite"></div><h4>Quelles ventes réalise-t-elle ?</h4><div id="ventes"></div></section><div id="groupe"></div>`;
    if (!comptes) { z.innerHTML = tete + '<p class="msg">Lecture des comptes…</p>'; rendreActivite(); rendreVentes(); return; }
    const ls = comptes[etat.jeu], n = ls[etat.i], n1 = KPI.precedent(ls, etat.i);
    if (!n || !ls.some(l => l.ca !== null)) {
      z.innerHTML = tete + `<section><h3 id="vide">Pas de chiffres exploitables</h3><p>${etat.panne ? "La base des comptes ne répond pas pour le moment. Rechargez la page dans quelques minutes."
        : ls.some(l => l.confidentiel) ? "Cette société a déposé ses comptes en demandant la confidentialité de son compte de résultat."
        : "Aucun compte public trouvé pour cette société. Si elle fait partie d'un groupe, essayez la maison mère ou une autre filiale."}</p></section>${SOURCES}`;
      rendreActivite(); rendreVentes(); return;
    }
    const deux = comptes.consolides.some(l => l.ca !== null) && comptes.societe.some(l => l.ca !== null);
    const avis = [], holding = etat.jeu === "societe" && KPI.estHolding(ent.activite_principale, n), pm = !holding && KPI.perimetre(n, n1), grande = ["GE", "ETI"].includes(ent.categorie_entreprise);
    if (n.resume) avis.push("Seuls le chiffre d'affaires et le résultat net sont disponibles pour cette société.");
    else if (n.bourse) avis.push("Comptes du groupe et de ses filiales, lus dans ses rapports annuels publiés pour la Bourse. Les évolutions utilisent l'année précédente telle que le groupe l'a corrigée. Le BFR, les délais et la dette n'y sont pas repris : choisissez « Société seule » ou une filiale pour les voir." + (n.brut ? " <b>Le groupe ne publie pas d'EBE courant lisible dans la base.</b> Partout ci-dessous, « EBE » désigne donc son résultat avant amortissements, éléments exceptionnels compris." : ""));
    else if (etat.jeu === "consolides") {
      avis.push("Comptes consolidés : ils couvrent le groupe et ses filiales. La base publique y est moins fiable : le BFR, les délais et la dette ne sont donc pas affichés. Choisissez « Société seule » ou une filiale pour les voir. L'EBE peut différer de l'EBITDA publié par le groupe. Les évolutions sont brutes : elles comprennent l'effet des cessions et des rachats.");
      const ec = ls.filter(l => l.ecartes?.length).map(l => `${an(l)} (${l.ecartes.join(", ")})`);
      if (ec.length) avis.push(`Valeurs écartées car incohérentes dans la source : ${ec.join(" ; ")}.`);
    }
    else {
      if (grande && !holding) avis.push(`<b>Société qui appartient sans doute à un groupe.</b> Elle peut acheter et vendre à d'autres sociétés du même groupe, à des prix décidés en interne, et partager leur trésorerie. Sa marge, ses délais et sa dette reflètent donc aussi ces choix.${n.ebe < 0 && n.rn > 0 ? ` Ici l'EBE est négatif (${F.eur(n.ebe)}) mais le résultat net positif (${F.eur(n.rn)}) : le bénéfice ne vient pas de l'activité.` : ""}${n.endettement !== null && Math.abs(n.endettement) < 0.5 ? " Une dette financière nulle ne veut pas dire sans dette : le financement peut venir du groupe." : ""}`);
      const ec = ls.filter(l => l.ecartes?.length).map(l => `${an(l)} (${l.ecartes.join(", ")})`);
      if (ec.length) avis.push(`Valeurs écartées car incohérentes dans la source : ${ec.join(" ; ")}.`);
    }
    const apres = ls.slice(etat.i + 1).filter(l => l.ca === null);
    if (apres.length) avis.push(`Exercice plus récent sans chiffre d'affaires lisible (${apres.map(l => F.date(l.date)).join(", ")}) : ${apres.some(l => l.confidentiel) ? "compte de résultat confidentiel" : "valeur absente ou incohérente"}. Le site montre le dernier exercice lisible.`);
    if (n.confidentiel) avis.push("Le compte de résultat de cet exercice est confidentiel.");
    const alerte = pm ? `<div class="bandeau"><p>Rupture de périmètre probable entre ${an(n1)} et ${an(n)}</p><p class="suite">${[pm.ventes !== null && `ventes ${F.pct(pm.ventes, true)}`, ...pm.bilan.map(b => `${b.nom} ${b.d > 0 ? "+" : ""}${nf(b.d, b.u === "j" ? 0 : 1)} ${b.u === "j" ? "jours" : "points"}`)].filter(Boolean).join(", ")}. Un rachat, une cession, une fusion ou une très forte croissance l'explique souvent. Les deux années ne sont pas comparables telles quelles : le site ne chiffre donc aucune recommandation.</p></div>` : "";
    const cs = holding ? [] : KPI.constats(n, n1, F), g = holding ? colonnes(ls, "rn", "Résultat net") : colonnes(ls, "ca", "Chiffre d'affaires") + (colonnes(ls, "ebe", n.brut ? "Résultat avant amortissements" : "EBE") || colonnes(ls, "ebit", "Résultat d'exploitation")) + colonnes(ls, "rn", "Résultat net");
    z.innerHTML = tete + `<div class="reglages"><label>Exercice clos le <select id="ex">${ls.map((l, i) => `<option value="${i}" ${i === etat.i ? "selected" : ""}>${F.date(l.date)}</option>`).reverse().join("")}</select></label>
      ${deux ? `<label>Périmètre <select id="jeu"><option value="consolides" ${etat.jeu === "consolides" ? "selected" : ""}>Groupe consolidé</option><option value="societe" ${etat.jeu === "societe" ? "selected" : ""}>Société seule</option></select></label>` : ""}</div>
      ${avis.map(a => `<p class="doux">${a}</p>`).join("")}${alerte}${holding ? modeHolding(n, n1, deux) : cent(n)}
      ${cs.length ? `<section><h3>Ce qu'un contrôleur de gestion relèverait</h3><ul class="constats">${cs.map(c => `<li class="${c.ton}"><b>${{ bien: "Point fort", attention: "À surveiller", info: "Constat" }[c.ton]}</b> ${esc(c.texte)}</li>`).join("")}</ul></section>` : ""}
      ${holding ? "" : ecart(n, n1)}${holding ? kpis(n, n1, ["rn", "autonomie", "endettement"]) : kpis(n, n1)}${g ? `<section><h3>Évolution</h3><div class="graphes">${g}</div></section>` : ""}
      ${holding ? "" : conclure(ls, etat.i)}${tableau(ls)}${window.APERCU ? "" : '<p><button type="button" class="second" id="csv">Télécharger les chiffres (CSV pour Excel)</button></p>'}${SOURCES}`;
    rendreActivite(); rendreVentes();
    $("#ex").onchange = e => { etat.i = +e.target.value; rendre(); $("#ex").focus(); };
    if (deux) $("#jeu").onchange = e => { etat.jeu = e.target.value; dernier(); rendre(); $("#jeu").focus(); };
    if ($("#csv")) $("#csv").onclick = csv;
    z.querySelectorAll("figure").forEach(f => { const o = f.querySelector("output"), base = o.textContent;
      f.querySelectorAll(".col").forEach(c => { c.onpointerenter = c.onclick = () => o.textContent = c.dataset.t; });
      f.onpointerleave = e => { if (e.pointerType === "mouse") o.textContent = base; }; });
  }

  /* ---------- exemple fictif ---------- */
  function demo() {
    ++jeton; $("#resultats").innerHTML = ""; if (!window.APERCU) history.replaceState(null, "", "#exemple");
    const L = (a, ca, mb, ebe, ebit, rn, cl, fo, st, bfr, au, en, li, re) => ({ date_cloture_exercice: a + "-12-31", type_bilan: "C", confidentiality: "Public", chiffre_d_affaires: ca * 1e6, marge_brute: mb * 1e6, ebe: ebe * 1e6, ebit: ebit * 1e6, resultat_net: rn * 1e6, credit_clients_jours: cl, credit_fournisseurs_jours: fo, rotation_des_stocks_jours: st, poids_bfr_exploitation_sur_ca_jours: bfr, caf_sur_ca: (rn + ebe - ebit) / ca * 100, autonomie_financiere: au, taux_d_endettement: en, ratio_de_liquidite: li, capacite_de_remboursement: re });
    Object.assign(etat, { demo: true, groupe: null, panne: false, liasses: [{ date: "2024-12-31", type: "C", liasse: { FA: 5.2e6, FB: 0, FC: 5.2e6, FD: 27.8e6, FE: 7.6e6, FF: 35.4e6, FG: 2.5e6, FH: 0, FI: 2.5e6, FJ: 35.5e6, FK: 7.6e6, FL: 43.1e6 } }], ent: { nom_complet: "Les Vélos du Vexin (exemple)", siren: "000 000 000", activite_principale: "30.92Z", siege: { libelle_commune: "Ville fictive" }, tranche_effectif_salarie: "22", date_creation: "2009-01-01" },
      act: { texte: "Cette entreprise imaginaire fabrique des vélos de ville et des vélos à assistance électrique, vendus à des magasins spécialisés.", produits: ["vélos de ville", "vélos électriques", "pièces détachées"] } });
    installer(KPI.preparerComptes([L(2021, 31.2, 13.1, 3.4, 2.5, 1.7, 48, 55, 62, 51, 38, 61, 172, 1.8), L(2022, 36.8, 15.1, 4.2, 3.1, 2.1, 50, 56, 66, 55, 39, 64, 168, 1.9), L(2023, 39.5, 16, 4.4, 3.1, 2, 52, 57, 74, 62, 39, 72, 159, 2.3), L(2024, 43.1, 16.8, 4.1, 2.6, 1.5, 58, 59, 83, 74, 37, 88, 146, 3.1)]));
  }

  $("#form").onsubmit = e => { e.preventDefault(); $("#q").blur(); chercher($("#q").value); };
  document.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { $("#q").value = b.dataset.q; chercher(b.dataset.q); });
  $("#demo").onclick = demo;
  $(".marque").onclick = e => { e.preventDefault(); ++jeton; history.replaceState(null, "", location.pathname + location.search); $("#fiche").hidden = true; $("#resultats").innerHTML = ""; $("#q").value = ""; scrollTo(0, 0); };
  function lireAdresse() {
    const m = location.hash.match(/^#siren=(\d{9})$/), q = location.hash.match(/^#q=(.+)$/);
    if (m) chercher(m[1]);
    else if (q) { let t = ""; try { t = decodeURIComponent(q[1]); } catch { return; } $("#q").value = t; chercher(t); }
    else if (location.hash === "#exemple" || window.APERCU) demo();
  }
  window.addEventListener("hashchange", lireAdresse);
  lireAdresse();
})();
