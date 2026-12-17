(function () {
  "use strict";
  const C = COTEES, $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = (v, d = 1) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).replace(/^-/, "−");
  const sg = (v, d = 1) => (nf(v, d) !== "0" && v > 0 ? "+" : "") + nf(v, d);
  const DEV = { EUR: "€", USD: "$", GBP: "£", DKK: "DKK", SEK: "SEK", NOK: "NOK", CHF: "CHF" };
  const arg = (v, dev, signe) => { const s = signe && v > 0 ? "+" : "", x = Math.abs(v), u = DEV[dev] || dev, sp = u.length > 1 ? " " : ""; return s + (x >= 1000 ? nf(v / 1000, x >= 1e5 ? 1 : 2) + " Md" : nf(v, x >= 100 ? 0 : 1) + " M") + sp + u; };
  const SYM = dev => DEV[dev] || dev, MONNAIE = { GBP: "livres sterling (£)", USD: "dollars américains ($)", SEK: "couronnes suédoises (SEK)", DKK: "couronnes danoises (DKK)", NOK: "couronnes norvégiennes (NOK)" };
  const euros = (v, dev, an) => dev === "EUR" || C.change(dev, an) === null ? "" : "environ " + arg(C.enEuros(v, dev, an), "EUR");
  const de = n => (/^[aeiouyéèêhœ]/i.test(n) && !/^(h(eineken|&m)|us|uc|uni)/i.test(n) ? "d'" : "de ") + esc(n);
  const pct = v => v === null ? "n.d." : nf(v) + " %";
  const MES = { ebe: { n: "EBE", d: "EBE", le: "l'EBE", def: "EBE : résultat opérationnel courant + amortissements courants, ou EBITDA courant publié par le groupe. Il exclut les éléments exceptionnels." },
    roc: { n: "Résultat opérationnel courant", d: "résultat opérationnel courant", le: "le résultat opérationnel courant", def: "Résultat opérationnel courant : après amortissements, avant éléments exceptionnels. Il exclut restructurations, cessions et dépréciations exceptionnelles." },
    roa: { n: "Résultat avant amortissements", d: "résultat avant amortissements", le: "le résultat avant amortissements", def: "Résultat avant amortissements : résultat opérationnel + amortissements et dépréciations. Ce n'est pas un EBE : il contient les restructurations, cessions et litiges." },
    rop: { n: "Résultat opérationnel", d: "résultat opérationnel", le: "le résultat opérationnel", def: "Résultat opérationnel : après amortissements, dépréciations et éléments exceptionnels." } };
  const jour = f => f.split("-").reverse().join("/");

  const REPERES = {
    "Pharmacie": "Un médicament demande souvent plus de dix ans de R&D. La dépense pèse aujourd'hui sur le résultat, les ventes arrivent bien plus tard. À surveiller : les lancements et les brevets qui expirent.",
    "Équipements médicaux": "La R&D nourrit le renouvellement des gammes. Son effet se voit plus vite qu'en pharmacie.",
    "Constructeurs automobiles": "Électrique, batteries et logiciels exigent beaucoup de R&D et d'usines avant les premières ventes. Une partie de la R&D est mise à l'actif : elle n'apparaît pas tout de suite en charge.",
    "Équipementiers automobiles": "La R&D est engagée plusieurs années avant la production du véhicule. Si les volumes du constructeur déçoivent, elle reste à la charge de l'équipementier.",
    "Semi-conducteurs et réseaux": "Les cycles sont courts : réduire la R&D soutient le résultat de l'année, mais menace la génération suivante. Les usines coûtent cher et doivent tourner à plein.",
    "Aéronautique et défense": "Les programmes durent des décennies. Une partie de la R&D est financée par les États ou les clients.",
    "Logiciels et cloud": "Chez un éditeur, la R&D est le premier investissement. Elle est surtout faite de salaires.",
    "Conseil et services informatiques": "Peu de R&D : la rentabilité dépend des salaires et du taux d'occupation des équipes.",
    "Jeux vidéo": "Un jeu se développe pendant plusieurs années. Les coûts sont souvent mis à l'actif, puis amortis ou dépréciés à la sortie : le résultat dépend du calendrier des lancements.",
    "Luxe": "Peu de R&D publiée : l'investissement va aux boutiques, aux ateliers et à la communication.",
    "Télécoms": "L'investissement dans les réseaux (fibre, 5G) compte plus que la R&D. Quand il baisse après un déploiement, la trésorerie s'améliore avant l'EBE.",
    "Pétrole et gaz": "Les prix du pétrole et du gaz expliquent souvent plus que la gestion. L'investissement prépare la production des dix années suivantes.",
    "Électricité et gaz": "Les prix de l'électricité et la disponibilité des centrales pèsent plus que la gestion courante. Les réseaux sont régulés.",
    "Énergies renouvelables": "L'investissement dépasse souvent les ventes pendant la construction des parcs. Les recettes arrivent ensuite, sur quinze ou vingt ans.",
    "Eau et déchets": "Contrats longs avec les collectivités et prix indexés : les marges bougent lentement.",
    "Chimie et matériaux": "Les usines ont des coûts fixes élevés : quand les volumes baissent, le coût des ventes pèse vite plus lourd.",
    "Distribution": "Les marges sont faibles : un point de coût des ventes change tout. L'investissement va aux magasins et à la logistique.",
  };

  let D = null, effortCle = "rd", issue = "croissance";
  const etat = { secteur: null, a: null, b: null, an: null };
  const soc = id => D.societes.find(c => c.id === id);
  const duSecteur = s => D.societes.filter(c => c.secteur === s);
  const communs = (A, B) => { const f = c => C.annees(c).map(x => x.an).filter(an => C.paire(c, an)); const b = new Set(f(B)); return f(A).filter(an => b.has(an) && C.mesure(C.paire(A, an), C.paire(B, an))).sort((x, y) => y - x); };

  function options(sel, liste, val) { sel.innerHTML = liste.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val) ? " selected" : ""}>${esc(t)}</option>`).join(""); }
  function formulaire() {
    options($("#secteur"), [...new Set(D.societes.map(c => c.secteur))].sort((a, b) => a.localeCompare(b, "fr")).map(s => [s, s]), etat.secteur);
    const l = duSecteur(etat.secteur).map(c => [c.id, `${c.nom} (${Math.max(...Object.keys(c.ex))})`]);
    options($("#a"), l.filter(x => x[0] !== etat.b), etat.a); options($("#b"), l.filter(x => x[0] !== etat.a), etat.b);
    const ans = communs(soc(etat.a), soc(etat.b));
    if (!ans.includes(etat.an)) etat.an = ans[0] ?? null;
    options($("#an"), ans.map(a => [a, a]), etat.an);
  }
  const duelsDe = s => { const l = duSecteur(s), max = Math.max(...l.flatMap(c => Object.keys(c.ex).map(Number))); for (const an of [max, max - 1, max - 2, max - 3]) { const d = C.duels(l, an); if (d.length) return d.map(x => ({ ...x, an })); } return []; };
  // Axe par défaut : la R&D seulement si assez de groupes du secteur la publient.
  const choisirEffort = () => { effortCle = duSecteur(etat.secteur).filter(c => C.effort(c, "rd", "roa")).length >= 4 ? "rd" : "capex"; };
  function choisirSecteur(s) {
    etat.secteur = s; const d = duelsDe(s)[0], l = duSecteur(s), nat = C.naturel(l), ans = nat ? communs(nat.a, nat.b) : [];
    choisirEffort();
    if (ans.length) Object.assign(etat, { a: nat.a.id, b: nat.b.id, an: C.meilleurExercice(nat.a, nat.b, ans) });
    else if (d) Object.assign(etat, { a: d.a.id, b: d.b.id, an: d.an });
    else { const p = l.flatMap((x, i) => l.slice(i + 1).map(y => [x, y])).find(([x, y]) => communs(x, y).length) || [l[0], l[1]]; Object.assign(etat, { a: p[0].id, b: (p[1] || p[0]).id, an: null }); }
  }
  function listeDuels() {
    const tous = duelsDe(etat.secteur).filter(x => !(x.a.id === etat.a && x.b.id === etat.b)), memes = tous.filter(x => x.m === tous[0].m);
    const d = (memes.length > 1 ? memes : tous).filter((x, i, t) => { const vus = t.slice(0, i).filter(y => y.ok); return (x.ok = vus.filter(y => y.a.id === x.a.id).length < 2 && !vus.some(y => y.b.id === x.b.id)); }).slice(0, 4);
    $("#duels").innerHTML = d.length ? `<h2>Autres duels du secteur, en sens contraire</h2><ul class="duels">${d.map((x, i) => `<li><button type="button" data-i="${i}"><b>${esc(x.a.nom)} recule, ${esc(x.b.nom)} progresse</b><small>${MES[x.m].n} en ${x.an} : ${sg(x.da.dTaux)} point${Math.abs(x.da.dTaux) >= 2 ? "s" : ""} de marge contre ${sg(x.db.dTaux)}. Fiabilité ${x.fiab}.</small></button></li>`).join("")}</ul>` : "";
    $("#duels").querySelectorAll("button").forEach(b => b.onclick = () => { const x = d[b.dataset.i]; Object.assign(etat, { a: x.a.id, b: x.b.id, an: x.an }); tout(); scrollTo({ top: $("#analyse").offsetTop - 12 }); });
  }

  /* ---------- phrases ---------- */
  function cause(e, d, dev) {
    if (!e) return "";
    if (e.cle === "ventes") return `les ventes ${d.croissance >= 0 ? "progressent" : "reculent"} de ${pct(Math.abs(d.croissance))} (${arg(e.v, dev, true)} à rentabilité constante)`;
    if (e.cle === "autres") return `l'ensemble des coûts, que la base ne détaille pas (${arg(e.v, dev, true)})`;
    const s = e.apres > e.avant;
    return `le poste « ${e.nom} » ${s ? "pèse plus lourd" : "pèse moins lourd"} : ${nf(e.apres)} ${SYM(dev)} pour 100 ${SYM(dev)} de ventes, contre ${nf(e.avant)} ${SYM(dev)} (${arg(e.v, dev, true)})`;
  }
  function fiche(c, x, d, m, cls) {
    const { moteur, frein } = C.moteur(d), hausse = d.total >= 0, dev = x.n.devise, p = x.p[m], n = x.n[m];
    const var_ = p > 0 && n > 0 ? ` (${sg((n / p - 1) * 100)} %)` : "";
    const couts = d.effets.filter(e => e.avant !== undefined).reduce((s, e) => s + e.v, 0);
    return `<div class="${cls}"><p class="qui">${esc(c.nom)}</p><p class="gros">${arg(n, dev)}${dev === "EUR" ? "" : `<small class="eur">${euros(n, dev, x.n.an)}</small>`}<small>${MES[m].n}, contre ${arg(p, dev)} un an plus tôt${var_}. Exercice clos le ${jour(C.cloture(c, x.n.an))}.</small></p>
      <p><b>${d.detail && d.expliquee < 0.5 ? "Premier facteur identifié" : hausse ? "Principal facteur de hausse" : "Principal facteur de baisse"} :</b> ${cause(moteur, d, dev) || "aucun poste publié ne va dans ce sens"}.</p>
      ${frein ? `<p><b>${hausse ? "Ce qui le freine" : "Ce qui limite la baisse"} :</b> ${cause(frein, d, dev)}.</p>` : ""}
      <p class="doux">Effet des ventes : ${arg(d.effets[0].v, dev, true)}. Effet des coûts ${d.detail ? `publiés : ${arg(couts, dev, true)}. Non détaillé dans la base : ${arg(d.effets.at(-1).v, dev, true)}.` : `: ${arg(d.effets.at(-1).v, dev, true)}, sans détail dans la base.`}</p>
      ${d.detail ? `<p class="doux"><b>Part expliquée : ${nf(d.expliquee * 100, 0)} %</b> des mouvements${d.expliquee < 0.5 ? ". L'essentiel vient de lignes que la base ne détaille pas : seul le rapport annuel permet de conclure" : ""}.</p>` : ""}</div>`;
  }

  /* Ce qui peut tromper dans la comparaison, en clair. */
  const ALERTE = {
    couts: () => "la base ne détaille pas ses coûts",
    reste: v => `les postes publiés n'expliquent que ${nf(v, 0)} % des mouvements`,
    perimetre: v => `ventes en variation de ${sg(v)} % en un an : acquisition ou cession probable, les ratios des deux années ne sont pas vraiment comparables`,
    retraite: (v, an) => `ventes ${an - 1} corrigées de ${sg(v)} % par rapport au rapport précédent (cession ou changement de méthode). Les deux années comparées ici sont sur la même base, mais pas la courbe pluriannuelle`,
    rapports: () => "les deux années viennent de rapports différents",
    nonCourant: (v, an, x, courant) => v === null ? "gros éléments exceptionnels l'année précédente" : `${arg(v, x.n.devise, true)} d'éléments exceptionnels en ${an}, ${courant ? "exclus de la mesure comparée" : "compris dans la mesure comparée"}`,
    melange: () => "la base n'isole pas ses éléments exceptionnels : la mesure peut en contenir",
    depreciation: (v, an, x) => `${arg(v, x.n.devise)} de dépréciations, probablement logées dans les coûts ci-dessous`,
    rd: v => `R&D en hausse de ${nf(v, 0)} % : elle peut contenir la dépréciation d'un projet`,
  };
  function fiable(A, B, a, b, da, db, m) {
    const la = C.alertes(A, etat.an, a, da, m), lb = C.alertes(B, etat.an, b, db, m), n = C.ecartMois(A, B, etat.an) > 4 ? [{ grave: true }] : [], niveau = C.fiabilite(la, lb, n), courant = m === "ebe" || m === "roc";
    const li = [[A, a, la], [B, b, lb]].filter(x => x[2].length).map(([c, x, l]) => `<li><b>${esc(c.nom)}</b> : ${l.map(y => ALERTE[y.cle](y.v, etat.an, x, courant)).join(" ; ")}.</li>`);
    return `<div class="fiab ${niveau}"><p><b>Fiabilité de la comparaison : ${niveau}</b></p>${li.length || n.length ? `<ul>${li.join("")}${n.length ? "<li>Les deux exercices sont décalés de plus de quatre mois.</li>" : ""}</ul>` : "<p>Coûts détaillés, mesures courantes et périmètre stable.</p>"}</div>`;
  }
  /* Carte d'identité : toujours les mêmes lignes, quelle que soit la mesure comparée. */
  function identite(A, B, a, b, m) {
    const L = [["ca", "Chiffre d'affaires"], ["ebe", "EBE courant"], ["roa", "Résultat avant amortissements, exceptionnels compris"], ["roc", "Résultat opérationnel courant"], ["rop", "Résultat opérationnel"], ["rn", "Résultat net"]];
    const c = (x, k) => `<td>${x.n[k] === undefined ? "n.d." : arg(x.n[k], x.n.devise)}</td>`;
    return `<section><h3>Carte d'identité ${etat.an}</h3><div class="tab"><table><thead><tr><th scope="col">Comptes du groupe</th><th scope="col">${esc(A.nom)}</th><th scope="col">${esc(B.nom)}</th></tr></thead><tbody>
      ${L.filter(([k]) => a.n[k] !== undefined || b.n[k] !== undefined).map(([k, n]) => `<tr class="${k === m ? "sel" : ""}"><th scope="row">${n}${k === m ? " <small>base de la comparaison</small>" : ""}</th>${c(a, k)}${c(b, k)}</tr>`).join("")}</tbody></table></div></section>`;
  }

  /* ---------- graphiques ---------- */
  function barres(div, A, B) {
    const l = [...div].sort((x, y) => (x.cle === "autres") - (y.cle === "autres") || Math.abs(y.ecart) - Math.abs(x.ecart)), max = Math.max(...l.flatMap(x => [Math.abs(x.a ?? 0), Math.abs(x.b ?? 0)]), 0.1);
    const ba = (v, cl, nom) => v === null ? `<div class="ba ${cl}"><span style="left:calc(50% + 6px)" class="nd" title="${esc(nom)}">non publié</span></div>` : `<div class="ba ${cl} ${v < 0 ? "n" : ""}"><i style="width:${Math.abs(v) / max * 34}%;${v < 0 ? "right" : "left"}:50%"></i><span style="${v < 0 ? "right" : "left"}:calc(50% + ${Math.abs(v) / max * 34}% + 5px)">${sg(v)}</span></div>`;
    const nom = k => k === "ventes" ? "Ventes" : k === "autres" ? C.NON_DETAILLE : C.POSTES[k];
    return `<ul class="effets">${l.map(x => `<li><b>${nom(x.cle)}</b><div class="axeh">${ba(x.a, "", A.nom)}${ba(x.b, "bb", B.nom)}</div></li>`).join("")}</ul>`;
  }
  function cascades(A, B, a, b, da, db, m) {
    const une = (c, x, d, cls) => {
      const k = C.cascade(d, x.p[m]), dev = x.n.devise, amp = k.max - k.min || 1, px = v => (v - k.min) / amp * 100;
      return `<div class="${cls}"><p class="qui">${esc(c.nom)}</p><ol class="cascade">${k.etapes.map((e, i) => {
        const nom = e.total ? `${MES[m].n} ${i ? etat.an : etat.an - 1}` : e.nom, g = Math.min(px(e.de), px(e.a)), w = Math.abs(px(e.a) - px(e.de));
        return `<li class="${e.total ? "tot" : e.v >= 0 ? "plus" : "moins"}"><span>${esc(nom)}</span><b>${e.total ? arg(e.a, dev) : arg(e.v, dev, true)}</b><div class="piste" style="--z:${px(0).toFixed(2)}%"><i style="left:${g.toFixed(2)}%;width:${w.toFixed(2)}%"></i></div></li>`; }).join("")}</ol></div>`;
    };
    return `<section><h3>En un coup d'œil : de ${etat.an - 1} à ${etat.an}</h3><p>Chaque barre part de là où la précédente s'arrête. Vert : le poste ajoute du résultat. Rouge : il en retire. Chaque groupe a sa propre échelle.</p><div class="deux">${une(A, a, da, "A")}${une(B, b, db, "B")}</div></section>`;
  }
  function courbes(A, B, m) {
    const s = [A, B].map(c => C.annees(c).filter(x => x[m] !== undefined && x[m] !== null).map(x => ({ an: x.an, v: x[m] / x.ca * 100 })));
    if (s.some(x => x.length < 2)) return "";
    const ans = s.flat().map(x => x.an), x0 = Math.min(...ans), x1 = Math.max(...ans), v = s.flat().map(x => x.v), lo = Math.min(0, ...v), hi = Math.max(...v), W = Math.max(300, Math.min(920, $("main").clientWidth - 40)), H = 250, g = 42, d = 22, h = 12, b = 26;
    const X = a => g + (a - x0) / (x1 - x0 || 1) * (W - g - d), Y = t => h + (hi - t) / (hi - lo || 1) * (H - h - b);
    const pas = [1, 2, 5, 10, 20, 50].find(p => (hi - lo) / p <= 5) || 100, gr = []; for (let t = Math.ceil(lo / pas) * pas; t <= hi; t += pas) gr.push(t);
    const an = []; for (let a = x0; a <= x1; a++) an.push(a);
    return `<section><h3>${MES[m].n} en % des ventes, année par année</h3><p class="legende"><span class="cleA">${esc(A.nom)}</span><span class="cleB">${esc(B.nom)}</span></p><div class="graph"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Taux de ${MES[m].n} de ${esc(A.nom)} et ${esc(B.nom)} de ${x0} à ${x1}">
      ${gr.map(t => `<line class="grille" x1="${g}" x2="${W - d}" y1="${Y(t)}" y2="${Y(t)}"/><text class="fin" x="${g - 6}" y="${Y(t) + 4}">${nf(t, 0)} %</text>`).join("")}${an.map(a => `<text class="mil" x="${X(a)}" y="${H - 6}">${a}</text>`).join("")}
      ${s.map((l, i) => `<path class="${"l" + "ab"[i]}" d="${l.map((p, j) => (j ? "L" : "M") + X(p.an) + " " + Y(p.v)).join("")}"/>${l.map(p => `<circle class="${"p" + "ab"[i]}" cx="${X(p.an)}" cy="${Y(p.v)}" r="4.5"/>`).join("")}`).join("")}
      ${an.map(a => `<g data-t="${a} : ${s.map((l, i) => { const p = l.find(q => q.an === a); return p ? esc([A, B][i].nom) + " " + nf(p.v) + " %" : ""; }).filter(Boolean).join(", ")}"><rect x="${X(a) - (W - g - d) / an.length / 2}" y="0" width="${(W - g - d) / an.length}" height="${H}" fill="transparent"/></g>`).join("")}</svg></div><p class="info">Touchez une année pour lire les valeurs. Chaque point vient du rapport de l'année : une cession ou une acquisition peut créer une marche.</p></section>`;
  }
  function nuage(A, B, m) {
    const mS = m === "rop" ? "rop" : "roa"; // mesure disponible pour tout le secteur
    const pts = duSecteur(etat.secteur).map(c => ({ c, e: C.effort(c, effortCle, mS) })).filter(x => x.e && x.e[issue] !== null);
    const nomE = effortCle === "rd" ? "R&D" : "investissement", nomI = issue === "croissance" ? "Croissance annuelle des ventes" : `Variation du taux de ${MES[mS].d}`;
    const tete = `<div class="bascule" role="group" aria-label="Effort étudié"><button type="button" data-e="rd" aria-pressed="${effortCle === "rd"}">R&amp;D</button><button type="button" data-e="capex" aria-pressed="${effortCle === "capex"}">Investissement</button></div>
      <div class="bascule" role="group" aria-label="Résultat observé"><button type="button" data-r="croissance" aria-pressed="${issue === "croissance"}">Croissance des ventes</button><button type="button" data-r="dTaux" aria-pressed="${issue === "dTaux"}">Rentabilité</button></div>`;
    if (pts.length < 4) return `<h3>L'effort paie-t-il dans ce secteur ?</h3>${tete}<p>Moins de quatre groupes du secteur publient ce chiffre sur assez d'années : pas de comparaison possible.</p>`;
    const xs = pts.map(p => p.e.effort), ys = pts.map(p => p.e[issue]), { r, solide } = C.lien(xs, ys), W = Math.max(300, Math.min(920, $("main").clientWidth - 40)), H = W < 560 ? 440 : 360, g = 50, d = 20, h = 16, b = 44;
    const x1 = Math.max(...xs) * 1.12, y0 = Math.min(0, ...ys), y1 = Math.max(0, ...ys), mar = (y1 - y0) * .1 || 1, X = v => g + v / x1 * (W - g - d), Y = v => h + (y1 + mar - v) / (y1 - y0 + 2 * mar) * (H - h - b);
    const pasDe = (e, n) => [.5, 1, 2, 5, 10, 20, 50].find(p => e / p <= n) || 100, px = pasDe(x1, 5), py = pasDe(y1 - y0, 5), tx = [], ty = []; for (let t = 0; t <= x1; t += px) tx.push(t); for (let t = Math.ceil((y0 - mar) / py) * py; t <= y1 + mar; t += py) ty.push(t);
    const n = pts.length, quoi = issue === "croissance" ? "la croissance" : "l'évolution de la rentabilité", lien = n < 8 ? `<b>Trop peu de groupes (${n}) pour parler de corrélation</b> : le graphique situe seulement les deux concurrents.` : solide ? `<b>Les deux varient ${r > 0 ? "dans le même sens" : "en sens contraire"}</b> sur ces ${n} groupes : ${nomE} et ${quoi}. Le lien résiste au retrait de n'importe quel groupe.` : `<b>Pas de lien solide</b> entre ${nomE} et ${quoi} sur ces ${n} groupes.`;
    return `<h3>L'effort paie-t-il dans ce secteur ?</h3>${tete}<p>${lien} <small>${n < 8 ? "" : `Corrélation de rang : ${nf(r, 2)}. Elle ne prouve pas une cause. `}${n} groupes sur les ${duSecteur(etat.secteur).length} du secteur : les autres ne publient pas ce chiffre, ou ont connu une variation des ventes de plus de 30 % (fusion, scission) trop récente. Les années d'avant une telle variation sont retirées.</small></p>
      <p class="legende"><span class="cleA">${esc(A.nom)}</span><span class="cleB">${esc(B.nom)}</span><span>Gris : autres groupes du secteur</span></p>
      <div class="graph"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${nomI} selon l'effort de ${nomE}"><g>${tx.map(t => `<text class="mil" x="${X(t)}" y="${H - 24}">${nf(t)} %</text>`).join("")}${ty.map(t => `<line class="grille" x1="${g}" x2="${W - d}" y1="${Y(t)}" y2="${Y(t)}"/><text class="fin" x="${g - 6}" y="${Y(t) + 4}">${sg(t)}</text>`).join("")}<text class="fin" x="${W - d}" y="${H - 5}">${effortCle === "rd" ? "R&amp;D" : "Investissement"} en % des ventes, moyenne</text></g>
      ${pts.sort((p, q) => [A.id, B.id].includes(p.c.id) - [A.id, B.id].includes(q.c.id)).map(p => { const s = p.c.id === A.id ? "pa" : p.c.id === B.id ? "pb" : "pz", droite = X(p.e.effort) > W * .72; return `<g data-t="${esc(p.c.nom)} (${p.e.de}-${p.e.a}) : effort ${pct(p.e.effort)}, ${nomI.toLowerCase()} ${sg(p.e[issue])} ${issue === "croissance" ? "%" : "points"}"><circle cx="${X(p.e.effort)}" cy="${Y(p.e[issue])}" r="16" fill="transparent" stroke="none"/><circle class="${s}" cx="${X(p.e.effort)}" cy="${Y(p.e[issue])}" r="${s === "pz" ? 5 : 7}"/>${s === "pz" ? "" : `<text class="nom${droite ? " fin" : ""}" x="${X(p.e.effort) + (droite ? -11 : 11)}" y="${Y(p.e[issue]) + (s === "pa" ? -6 : 15)}">${esc(p.c.nom)}</text>`}</g>`; }).join("")}</svg></div><p class="info">${nomI}${issue === "croissance" ? ", en %" : ", en points"}. Touchez un point pour l'identifier.</p>`;
  }
  function tableSecteur(A, B, m0) {
    const m = m0 === "rop" ? "rop" : "roa";
    const l = duSecteur(etat.secteur).map(c => { const a = C.annees(c).filter(x => x[m] !== undefined), f = a.at(-1); return f && { c, f, e: C.effort(c, "ca", m), r: C.ratios(f) }; }).filter(Boolean).sort((x, y) => y.f[m] / y.f.ca - x.f[m] / x.f.ca);
    const med = k => C.mediane(l.map(x => k(x)));
    const cel = (v, u = " %") => `<td>${v === null || v === undefined ? "n.d." : nf(v) + u}</td>`;
    const T = x => x.f[m] / x.f.ca * 100;
    return `<details><summary>Voir les ${l.length} groupes du secteur en tableau</summary><div class="tab"><table><thead><tr><th scope="col">Groupe</th><th scope="col">Dernier exercice</th><th scope="col">Ventes</th><th scope="col">Ventes en euros</th><th scope="col">Taux de ${MES[m].d}</th><th scope="col">R&amp;D / ventes</th><th scope="col">Invest. / ventes</th><th scope="col">Croissance par an</th></tr></thead><tbody>
      ${l.map(x => `<tr class="${[A.id, B.id].includes(x.c.id) ? "sel" : ""}"><th scope="row">${esc(x.c.nom)}</th><td>${x.f.an}</td><td>${arg(x.f.ca, x.f.devise)}</td><td>${arg(C.enEuros(x.f.ca, x.f.devise, x.f.an) ?? x.f.ca, "EUR")}</td>${cel(T(x))}${cel(x.r.rd)}${cel(x.r.capex)}<td>${x.e ? `${nf(x.e.croissance)} % <small>${x.e.de}-${x.e.a}</small>` : "n.d."}</td></tr>`).join("")}
      <tr class="sel"><th scope="row">Médiane</th><td></td><td></td><td></td>${cel(med(T))}${cel(med(x => x.r.rd))}${cel(med(x => x.r.capex))}${cel(med(x => x.e?.croissance))}</tr></tbody></table></div></details>`;
  }
  function structure(A, B, a, b, m) {
    const ra = { ...C.ratios(a.n) }, rb = { ...C.ratios(b.n) }, pa = C.ratios(a.p), pb = C.ratios(b.p);
    for (const [r, x] of [[ra, a.n], [rb, b.n], [pa, a.p], [pb, b.p]]) r.m = x[m] / x.ca * 100;
    const l = [["cogs", C.POSTES.cogs], ["achats", C.POSTES.achats], ["perso", C.POSTES.perso], ["ext", C.POSTES.ext], ["rd", "R&D"], ["sga", C.POSTES.sga], ["m", MES[m].n], ["capex", "Investissement"]].filter(([k]) => ra[k] !== null || rb[k] !== null);
    const c = v => v === null ? "n.d." : nf(v);
    return `<section><h3>Sur 100 de ventes, où va l'argent ?</h3><p class="doux">Chaque groupe dans sa monnaie : pour 100 € de ventes, ou 100 £, ou 100 $. Les colonnes sont donc comparables sans conversion.</p><div class="tab"><table><thead><tr><th scope="col">Pour 100 de ventes</th><th scope="col">${esc(A.nom)} ${etat.an - 1}</th><th scope="col">${esc(A.nom)} ${etat.an}</th><th scope="col">${esc(B.nom)} ${etat.an - 1}</th><th scope="col">${esc(B.nom)} ${etat.an}</th></tr></thead><tbody>
      ${l.map(([k, n]) => `<tr class="${k === "m" ? "sel" : ""}"><th scope="row">${esc(n)}</th><td>${c(pa[k])}</td><td>${c(ra[k])}</td><td>${c(pb[k])}</td><td>${c(rb[k])}</td></tr>`).join("")}</tbody></table></div>
      <p class="doux">« n.d. » : la base ne donne pas cette ligne sous une forme lisible. Le groupe peut la détailler dans les notes de son rapport. Certains détaillent leurs coûts par fonction (coût des ventes, R&D), d'autres par nature (achats, personnel).</p></section>`;
  }
  function effortDeux(A, B, a, b, m) {
    const ra = C.ratios(a.n), rb = C.ratios(b.n), ph = [];
    if (ra.rd !== null && rb.rd !== null) { const d = ra.rd - rb.rd, [h, l] = d >= 0 ? [A, B] : [B, A]; ph.push(Math.abs(d) < 0.5 ? `Les deux groupes consacrent une part proche de leurs ventes à la R&D (${pct(ra.rd)} et ${pct(rb.rd)}).` : `${esc(h.nom)} consacre ${pct(Math.max(ra.rd, rb.rd))} de ses ventes à la R&D, contre ${pct(Math.min(ra.rd, rb.rd))} pour ${esc(l.nom)}. Soit ${nf(Math.abs(d))} de charges de plus pour 100 de ventes. À comparer avec prudence : une partie de la R&D peut être inscrite à l'actif au lieu de passer en charge.`); }
    else if (ra.rd !== null || rb.rd !== null) ph.push(`${esc(ra.rd !== null ? A.nom : B.nom)} consacre ${pct(ra.rd ?? rb.rd)} de ses ventes à la R&D. ${esc(ra.rd !== null ? B.nom : A.nom)} ne publie pas ce montant.`);
    for (const [c, r, x] of [[A, ra, a], [B, rb, b]]) if (r.capex !== null) ph.push(`${esc(c.nom)} investit ${pct(r.capex)} de ses ventes${r.capexDa === null ? "" : `, soit ${nf(r.capexDa)} fois ses amortissements courants`}.`);
    if (ph.some(p => p.includes("amortissements courants"))) ph.push("Repère : autour de 1, l'investissement compense l'usure comptable. Une seule année ne suffit pas pour conclure, et les rachats d'entreprises n'y figurent pas.");
    return `<section id="effort"><h3>R&amp;D et investissement</h3>${ph.map(p => `<p>${p}</p>`).join("")}${REPERES[etat.secteur] ? `<p class="doux"><b>Dans ce secteur :</b> ${REPERES[etat.secteur]}</p>` : ""}<div id="nuage" style="margin-top:2rem">${nuage(A, B, m)}</div>${tableSecteur(A, B, m)}</section>`;
  }
  function pistes(da, db, A, B) {
    const q = new Set(), f = { ventes: "Ventes : volumes, prix, taux de change ou acquisition ? Le rapport annuel donne la croissance « à périmètre et change constants ».", cogs: "Coût des ventes : matières, énergie, usines moins remplies ou produits moins rentables ?", rd: "R&D : nouveaux programmes, rachat d'une société ou arrêt de projets ?", sga: "Frais commerciaux et administratifs : lancement de produit, publicité, plan d'économies ou litige (certains groupes y comptent leurs procès) ?", achats: "Achats : prix des matières ou sous-traitance ?", perso: "Personnel : embauches, hausses de salaire ou réduction d'effectifs ?", ext: "Charges externes : loyers, transport, sous-traitance ?", autres: "Part non détaillée : restructuration, cession, litige ou dépréciation ? À isoler avant toute comparaison." };
    for (const d of [da, db]) { if (d.detail && d.expliquee < 0.75) q.add("autres"); const { moteur, frein } = C.moteur(d); [moteur, frein].forEach(e => e && q.add(e.cle)); }
    return `<section><h3>Ce que les chiffres ne disent pas</h3><p>Les comptes montrent quel poste a bougé, pas pourquoi. À chercher dans les rapports ${de(A.nom)} et ${de(B.nom)} :</p><ul class="pistes">${[...q].map(k => `<li>${f[k]}</li>`).join("")}</ul></section>`;
  }

  function analyser() {
    const A = soc(etat.a), B = soc(etat.b), z = $("#analyse"), a = etat.an && C.paire(A, etat.an), b = etat.an && C.paire(B, etat.an), m = a && b && C.mesure(a, b);
    if (!m) { z.innerHTML = `<p class="msg">Ces deux groupes n'ont pas d'exercice comparable dans la base. Choisissez un autre concurrent.</p>`; return; }
    const da = C.decomposer(a.p, a.n, m), db = C.decomposer(b.p, b.n, m), sa = da.total >= 0, sb = db.total >= 0;
    const le = MES[m].le, titre = sa !== sb ? `En ${etat.an}, ${le} ${de((sa ? B : A).nom)} baisse et celui ${de((sa ? A : B).nom)} monte` : `En ${etat.an}, ${le} ${sa ? "monte" : "baisse"} chez ${esc(A.nom)} et chez ${esc(B.nom)}`;
    const div = C.divergence(da, db, a.p, b.p), comp = div.filter(x => x.cle !== "autres" && x.a !== null && x.b !== null).sort((x, y) => Math.abs(y.ecart) - Math.abs(x.ecart))[0], nomK = k => k === "ventes" ? "les ventes" : k === "autres" ? "la part non détaillée" : `le poste « ${C.POSTES[k]} »`;
    const notes = [];
    for (const [c, x] of [[A, a], [B, b]]) {
      const ch = x.n.devise !== "EUR" && C.change(x.n.devise, x.n.an);
      if (ch) notes.push(`<b>${esc(c.nom)} publie ses comptes en ${MONNAIE[x.n.devise] || esc(x.n.devise)}</b>, pas en euros. La conversion est donnée pour comparer les tailles, au taux moyen ${ch.an} de la BCE : 1 € = ${nf(ch.taux, 3)} ${SYM(x.n.devise)}. Les évolutions sont calculées dans la monnaie d'origine, pour ne pas mélanger la gestion et le taux de change.`);
    }
    if (A.pays === "GB" || B.pays === "GB") { const l = [[A, a], [B, b]].filter(([c, x]) => c.pays === "GB" && x.n.devise !== "GBP"); if (l.length) notes.push(`À savoir : une société britannique ne publie pas toujours en livres. ${l.map(([c, x]) => `${esc(c.nom)} a choisi ${x.n.devise === "USD" ? "le dollar" : x.n.devise === "EUR" ? "l'euro" : esc(x.n.devise)}`).join(", ")}.`); }
    for (const c of [A, B]) { const der = Math.max(...Object.keys(c.ex)); if (der < Math.max(...D.societes.flatMap(x => Object.keys(x.ex).map(Number))) - 1) notes.push(`Le dernier rapport ${de(c.nom)} disponible dans la base porte sur ${der}. Les suivants existent peut-être, mais la source ne les propose pas.`); }
    notes.push(MES[m].def);
    if (m === "roa" || m === "rop") for (const [c, x] of [[A, a], [B, b]]) if (x.n.roc !== undefined && x.p.roc !== undefined && Math.abs(x.n.roc - x.n.rop) > 0.01 * x.n.ca) notes.push(`<b>Hors éléments exceptionnels</b>, le résultat opérationnel courant ${de(c.nom)} est de ${arg(x.n.roc, x.n.devise)}, contre ${arg(x.p.roc, x.p.devise)} un an plus tôt.`);
    for (const [c, x] of [[A, a], [B, b]]) {
      if ((m === "roa" || m === "rop") && x.n.rec) notes.push(`Le résultat opérationnel ${de(c.nom)} est reconstitué à partir du résultat net, de l'impôt et des charges financières.`);
    }
    const mois = C.ecartMois(A, B, etat.an);
    if (mois >= 1) notes.push(`<b>Exercices décalés de ${mois} mois</b> (${jour(C.cloture(A, etat.an))} et ${jour(C.cloture(B, etat.an))})${mois > 4 ? " : les deux groupes n'ont pas connu la même conjoncture, la comparaison est fragile." : "."}`);
    z.innerHTML = `<section><h2>${titre}</h2><div class="deux">${fiche(A, a, da, m, "A")}${fiche(B, b, db, m, "B")}</div>${fiable(A, B, a, b, da, db, m)}${notes.map(n => `<p class="doux">${n}</p>`).join("")}</section>
      ${identite(A, B, a, b, m)}${cascades(A, B, a, b, da, db, m)}<section><h3>Baisse des coûts ou hausse des ventes ?</h3><p>Effet de chaque poste sur ${le}, pour 100 de ventes de l'année précédente. À droite, le poste améliore le résultat. À gauche, il le dégrade.${comp ? ` <b>Ce qui sépare le plus les deux groupes : ${nomK(comp.cle)}</b> (${sg(comp.a)} contre ${sg(comp.b)}).` : ""}</p>
      <p class="legende"><span class="cleA">${esc(A.nom)}</span><span class="cleB">${esc(B.nom)}</span></p>${barres(div, A, B)}</section>
      ${structure(A, B, a, b, m)}${courbes(A, B, m)}${effortDeux(A, B, a, b, m)}${pistes(da, db, A, B)}
      <section class="sources"><h3>Sources</h3><ul>${[A, B].map(c => { const e = c.ex[etat.an] || c.ex[etat.an + 1]; return `<li><a href="${esc(C.lienRapport(e.src))}" target="_blank" rel="noopener">Rapport annuel ${de(c.nom)}</a> <small>exercice clos le ${e.fin.split("-").reverse().join("/")}, format ESEF</small></li>`; }).join("")}</ul>
      <p class="doux">Le lien ouvre la fiche du rapport. Cliquez ensuite sur « view » : le document est lourd et peut mettre du temps à s'afficher.</p>
      <p class="doux">${MES[m].def} Le montant peut différer de l'indicateur publié par le groupe. Un exercice clos entre janvier et mai est rattaché à l'année précédente. Les coûts par fonction contiennent une part d'amortissements, comprise dans la ligne « non détaillé » quand la mesure est un EBE ou un résultat avant amortissements.</p></section>`;
    actif(A, B, m);
  }
  function actif(A, B, m) {
    document.querySelectorAll(".graph").forEach(g => { const i = g.parentNode.querySelector(".info"), base = i.textContent; g.querySelectorAll("g[data-t]").forEach(e => { e.onpointerenter = e.onclick = () => i.textContent = e.dataset.t; }); g.onpointerleave = e => { if (e.pointerType === "mouse") i.textContent = base; }; });
    document.querySelectorAll("[data-e],[data-r]").forEach(x => x.onclick = () => { if (x.dataset.e) effortCle = x.dataset.e; else issue = x.dataset.r; const s = x.dataset.e ? `[data-e="${x.dataset.e}"]` : `[data-r="${x.dataset.r}"]`; $("#nuage").innerHTML = nuage(A, B, m); typo(); actif(A, B, m); $(s).focus(); });
  }
  // Espaces insécables devant la ponctuation double : évite un « ? » seul en début de ligne.
  function typo() { const w = document.createTreeWalker($("main"), NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode, v = t.data.replace(/ ([?!:;»%€])/g, "\u00a0$1").replace(/« /g, "«\u00a0"); if (v !== t.data) t.data = v; } }
  function tout() { formulaire(); listeDuels(); analyser(); typo(); history.replaceState(null, "", `#a=${etat.a}&b=${etat.b}&an=${etat.an}`); }

  function lireAdresse() {
    const h = new URLSearchParams(location.hash.slice(1)), A = soc(h.get("a")), B = soc(h.get("b"));
    if (A && (!B || A.secteur !== B.secteur)) { // lien venu de la page d'accueil, ou secteurs réorganisés depuis : on choisit un concurrent
      const nat = C.NATURELS.find(x => x.includes(A.nom)), direct = nat && duSecteur(A.secteur).find(c => c !== A && nat.includes(c.nom) && communs(A, c).length);
      const d = !direct && duelsDe(A.secteur).find(x => x.a === A || x.b === A), autre = direct || (d ? (d.a === A ? d.b : d.a) : null) || duSecteur(A.secteur).find(c => c !== A && communs(A, c).length) || duSecteur(A.secteur).find(c => c !== A);
      Object.assign(etat, { secteur: A.secteur, a: A.id, b: autre.id, an: d ? d.an : null });
    } else if (A && B && A.secteur === B.secteur && A !== B) Object.assign(etat, { secteur: A.secteur, a: A.id, b: B.id, an: +h.get("an") });
    else choisirSecteur("Pharmacie");
    choisirEffort();
  }
  window.addEventListener("hashchange", () => { if (D) { lireAdresse(); tout(); } });
  $("#secteur").onchange = e => { choisirSecteur(e.target.value); tout(); };
  for (const k of ["a", "b"]) $("#" + k).onchange = e => { etat[k] = e.target.value; tout(); };
  $("#an").onchange = e => { etat.an = +e.target.value; tout(); };
  $("#choix").onsubmit = e => e.preventDefault();
  fetch("donnees/cotees.json?v=6").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
    D = d; D.societes = D.societes.filter(c => C.annees(c).some(x => ["ebe", "roc", "roa", "rop"].some(m => x[m] !== undefined)));
    $("#maj").textContent = `${D.societes.length} groupes, données du ${d.maj.split("-").reverse().join("/")}.`;
    lireAdresse();
    tout();
  }).catch(() => { $("#analyse").innerHTML = `<p class="msg erreur">Les données n'ont pas pu être lues. Vérifiez votre connexion, puis rechargez la page.</p>`; });
})();
