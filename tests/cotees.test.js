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
