const test = require("node:test"), a = require("node:assert/strict"), C = require("../cotees.js");
const x = (an, o) => ({ an, devise: "EUR", ca: 1000, ebe: 200, cogs: 500, rd: 100, sga: 250, ...o });
test("la somme des effets redonne la variation d'EBE", () => {
  const d = C.decomposer(x(2023), x(2024, { ca: 1200, ebe: 190, cogs: 640, rd: 120, sga: 300 }));
  a.ok(Math.abs(d.effets.reduce((s, e) => s + e.v, 0) - d.total) < 1e-9);
  a.equal(d.total, -10); a.equal(Math.round(d.effets[0].v), 40); a.equal(Math.round(d.effets[1].v), -40);
  a.equal(C.moteur(d).moteur.cle, "cogs"); a.equal(C.moteur(d).frein.cle, "ventes");
});
test("changement de devise : pas de comparaison", () => a.equal(C.decomposer(x(2023), x(2024, { devise: "USD" })), null));
test("coûts non publiés : tout va dans un seul poste", () => {
  const n = { cogs: null, rd: null, sga: null }, d = C.decomposer(x(2023, n), x(2024, { ...n, ebe: 250 }));
  a.equal(d.detail, false); a.equal(d.effets[1].v, 50);
});
test("charges par nature utilisées si le coût des ventes manque", () => {
  const n = { cogs: null, rd: null, sga: null, perso: 300, achats: 400 }, d = C.decomposer(x(2023, n), x(2024, { ...n, perso: 280, ebe: 220 }));
  a.equal(Math.round(d.effets.find(e => e.cle === "perso").v), 20);
});
test("corrélation de rang", () => {
  a.equal(C.spearman([1, 2, 3, 4], [10, 20, 30, 99]), 1); a.equal(C.spearman([1, 2, 3], [3, 2, 1]), -1);
});

const soc = (nom, ex) => ({ id: nom, nom, secteur: "S", ex });
test("N et N-1 viennent du même rapport quand il existe", () => {
  const c = soc("A", { 2024: { devise: "EUR", n: { ca: 10 }, p: { ca: 9 } }, 2023: { devise: "EUR", n: { ca: 8 } } });
  a.equal(C.paire(c, 2024).p.ca, 9); a.equal(C.niveau(c, 2023).ca, 8); a.deepEqual(C.annees(c).map(x => x.an), [2023, 2024]);
});
test("sans amortissements publiés, on compare le résultat opérationnel", () => {
  const p = (o) => ({ n: { ca: 10, rop: 2, ...o }, p: { ca: 9, rop: 1, ...o } });
  a.equal(C.mesure(p({ ebe: 3 }), p({})), "rop"); a.equal(C.mesure(p({ ebe: 3 }), p({ ebe: 3 })), "ebe");
});
test("duel : celui qui perd est mis en premier", () => {
  const n = { ca: 1000, ebe: 100, cogs: 600, sga: 100 };
  const l = [soc("monte", { 2024: { devise: "EUR", n: { ...n, ebe: 150, cogs: 550 }, p: n } }), soc("baisse", { 2024: { devise: "EUR", n: { ...n, ebe: 60, cogs: 640 }, p: n } })];
  const d = C.duels(l, 2024); a.equal(d.length, 1); a.equal(d[0].a.nom, "baisse");
});

test("duel écarté si le montant baisse alors que la marge monte", () => {
  const p = { ca: 1000, ebe: 100, cogs: 600, sga: 100 }, e = n => ({ 2024: { devise: "EUR", n, p } });
  const l = [soc("ambigu", e({ ca: 900, ebe: 95, cogs: 530, sga: 90 })), soc("monte", e({ ca: 1000, ebe: 150, cogs: 550, sga: 100 }))];
  a.equal(C.duels(l, 2024).length, 0);
});

/* Données réelles, comparées aux communiqués officiels (M€ ou M de devise). */
const D = require("../donnees/cotees.json").societes, g = n => D.find(c => c.nom === n), pres = (x, y, t = 0.005) => a.ok(Math.abs(x / y - 1) <= t, `${x} au lieu de ${y}`);
test("ventes 2025 conformes aux communiqués", () => {
  for (const [n, v] of [["Sanofi", 43626], ["Renault", 57922], ["Stellantis", 153508], ["Thales", 22136], ["L'Oréal", 44052], ["Essity", 138494], ["Carrefour", 82102]]) pres(g(n).ex[2025].n.ca, v);
});
test("résultat courant 2025 conforme : Renault, L'Oréal, Thales, Carrefour", () => {
  pres(g("Renault").ex[2025].n.roc, 3632); pres(g("L'Oréal").ex[2025].n.roc, 8890); pres(g("Thales").ex[2025].n.roc, 2087); pres(g("Carrefour").ex[2025].n.roc, 2158);
});
test("Carrefour : EBE égal à l'EBITDA publié, en légère baisse", () => {
  const { n, p } = g("Carrefour").ex[2025]; pres(n.ebe, 4506, 0.001); pres(p.ebe, 4522, 0.001); a.ok(n.ebe < p.ebe);
});
test("Renault : la perte comptable sur Nissan n'entre pas dans la mesure retenue", () => {
  const x = C.paire(g("Renault"), 2025); a.equal(C.mesure(x), "roc"); a.ok(x.n.roc > 0);
});
test("amortissements complets : Stellantis, Burberry, M6", () => {
  a.equal(g("Stellantis").ex[2024].n.dac, 7226); a.equal(g("Burberry").ex[2024].p.dac > 350, true); a.ok(g("M6").ex[2024].n.dac > 85);
});
test("amortissements partiels : ni EBE ni résultat avant amortissements", () => {
  for (const n of ["Essity", "Dassault Systèmes"]) for (const e of Object.values(g(n).ex)) { a.equal(e.n.ebe, undefined); a.equal(e.n.roa, undefined); }
});
test("Essity : rapports à l'échelle fausse écartés", () => { for (const x of C.annees(g("Essity"))) a.ok(x.ca > 100000); });
test("clôture de janvier à mai rattachée à l'année précédente", () => { a.equal(g("Burberry").ex[2024].fin, "2025-03-29"); a.equal(g("Inditex (Zara)").ex[2024].fin, "2025-01-31"); });
test("aucun duel proposé avec plus de 4 mois de décalage", () => {
  for (const s of new Set(D.map(c => c.secteur))) for (const an of [2023, 2024, 2025]) for (const d of C.duels(D.filter(c => c.secteur === s), an)) a.ok(C.ecartMois(d.a, d.b, an) <= 4);
});
test("croissance : la fusion de Stellantis et l'erreur d'Essity ne comptent plus", () => {
  a.ok(Math.abs(C.effort(g("Stellantis"), "capex").croissance) < 15); const e = C.effort(g("Essity"), "capex"); a.ok(!e || Math.abs(e.croissance) < 15);
});
test("lien statistique refusé s'il tient à un seul groupe", () => {
  a.equal(C.lien([1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8]).solide, true);
  a.equal(C.lien([1, 2, 3, 4, 5, 6], [2, 1, 4, 3, 5, 6]).solide, false);
});
test("lien vers la fiche du rapport, pour tous les exercices", () => {
  a.equal(C.lienRapport(g("Renault").ex[2025].src), "https://filings.xbrl.org/filing/969500F7JLTX36OUI695-2025-12-31-ESEF-FR-0");
  for (const c of D) for (const e of Object.values(c.ex)) a.match(C.lienRapport(e.src), /\/filing\/[A-Z0-9]{20}-\d{4}-\d\d-\d\d-ESEF-[A-Z]{2}-\d+$/);
});
test("conversion en euros : taux moyens annuels de la BCE", () => {
  a.equal(Math.round(C.enEuros(7932, "GBP", 2025)), 9258); a.equal(C.enEuros(100, "EUR", 2025), 100); a.equal(C.enEuros(1, "XXX", 2025), null);
  a.equal(C.change("GBP", 2026).an, 2025);
  for (const c of D) for (const e of Object.values(c.ex)) a.ok(C.change(e.devise, 2024), e.devise);
});
test("accueil : comptes de groupe des sociétés françaises cotées", () => {
  const G = require("../donnees/groupes.json").groupes, s = G["549300E9PC51EN656011"].ex[2024];
  a.ok(Object.keys(G).length > 200); a.equal(s.n.ca, 41081); pres(s.n.ca / s.p.ca, 1.086, 0.001); // Sanofi à périmètre retraité
  for (const g of Object.values(G)) for (const e of Object.values(g.ex)) a.ok(e.n.ca > 0 && e.src && e.fin);
});

test("cascade : les marches s'enchaînent et finissent sur le résultat de l'année", () => {
  const p = x(2023), n = x(2024, { ca: 1200, ebe: -50, cogs: 800, rd: 150, sga: 350 }), k = C.cascade(C.decomposer(p, n), p.ebe), e = k.etapes;
  for (let i = 2; i < e.length - 1; i++) a.equal(e[i].de, e[i - 1].a);
  a.ok(Math.abs(e.at(-2).a - n.ebe) < 1e-9); a.ok(Math.abs(e.at(-1).a - n.ebe) < 1e-9); a.ok(k.min <= -50);
});

/* Cas relevés par la revue critique de décembre 2026. */
test("la part non détaillée n'est jamais présentée comme un facteur", () => {
  const p = x(2023, { sga: null, rd: null }), d = C.decomposer(p, { ...p, ebe: 50, cogs: 505 });
  a.equal(d.effets.at(-1).nom, C.NON_DETAILLE); a.equal(C.moteur(d).moteur.cle, "cogs"); a.ok(d.expliquee < 0.5);
  for (const c of D) for (const { an } of C.annees(c)) { const q = C.paire(c, an), m = C.mesure(q), e = m && C.decomposer(q.p, q.n, m); if (e && e.detail) { const z = C.moteur(e); a.notEqual(z.moteur?.cle, "autres"); a.notEqual(z.frein?.cle, "autres"); } }
});
test("coûts par fonction : le résultat opérationnel courant s'explique presque entièrement", () => {
  const v = []; for (const c of D) for (const an of [2023, 2024, 2025]) { const q = C.paire(c, an); if (q && q.n.cogs !== undefined && C.mesure(q) === "roc") v.push(C.decomposer(q.p, q.n, "roc").expliquee); }
  a.ok(v.length > 50); a.ok(C.mediane(v) > 0.98);
});
test("Worldline 2025 : la dépréciation de l'écart d'acquisition ne passe plus pour un résultat avant amortissements", () => {
  const e = g("Worldline").ex[2025].n; a.equal(e.roa, undefined); a.equal(e.ebe, 735.1);
});
test("alertes : Nexans et Telefónica corrigent l'année précédente, Fnac Darty change de périmètre", () => {
  const al = (n, an) => { const q = C.paire(g(n), an), m = C.mesure(q); return C.alertes(g(n), an, q, C.decomposer(q.p, q.n, m), m).map(y => y.cle); };
  a.ok(al("Nexans", 2025).includes("retraite")); a.ok(al("Telefónica", 2025).includes("retraite")); a.ok(al("Fnac Darty", 2025).includes("perimetre")); a.ok(al("Volvo Cars", 2025).includes("rd"));
});
test("chaque secteur a au moins deux groupes, et les concurrents choisis à la main existent", () => {
  for (const s of new Set(D.map(c => c.secteur))) a.ok(D.filter(c => c.secteur === s).length >= 2, s);
  for (const [p, q] of C.NATURELS) a.equal(g(p)?.secteur, g(q)?.secteur ?? "absent", p + " / " + q);
});
