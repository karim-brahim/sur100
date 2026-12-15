const test = require("node:test"), a = require("node:assert/strict"), K = require("../kpi.js");
const L = (d, o = {}) => ({ date_cloture_exercice: d, type_bilan: "C", confidentiality: "Public", chiffre_d_affaires: 1000, ebe: 200, ebit: 150, marge_brute: 600, resultat_net: 100, ...o });
const f = { pct: x => x.toFixed(1), pts: x => x.toFixed(1), jours: x => x + " j", eur: x => Math.round(x) + " €", dec: x => x.toFixed(1) };

test("un compte confidentiel donne « non disponible », pas zéro", () => {
  const l = K.nettoyerLigne(L("2023-12-31", { confidentiality: "Confidentiel", chiffre_d_affaires: 0, ebe: 0 }));
  a.equal(l.ca, null); a.equal(l.ebe, null); a.equal(l.txEbe, null);
});
test("CA nul : aucun ratio sur CA", () => a.equal(K.nettoyerLigne(L("2023-12-31", { chiffre_d_affaires: 0 })).txEbe, null));
test("CA aberrant écarté", () => a.equal(K.nettoyerLigne(L("2023-12-31", { chiffre_d_affaires: 2.9e14 })), null));
test("consolidés séparés, bilan complet préféré au simplifié", () => {
  const c = K.preparerComptes([L("2023-12-31", { type_bilan: "S", ebe: 1 }), L("2023-12-31"), L("2023-12-31", { type_bilan: "K", ebe: 9 }), L("2022-12-31")]);
  a.deepEqual(c.societe.map(x => [x.date, x.ebe]), [["2022-12-31", 200], ["2023-12-31", 200]]);
  a.equal(c.consolides[0].ebe, 9);
});
test("effet activité + effet taux = écart total", () => {
  const [n1, n] = [L("2022-12-31"), L("2023-12-31", { chiffre_d_affaires: 1200, ebe: 180 })].map(K.nettoyerLigne);
  const e = K.ecartEbe(n, n1);
  a.equal(e.total, -20); a.ok(Math.abs(e.activite - 40) < 1e-9); a.ok(Math.abs(e.taux + 60) < 1e-9);
});
test("exercices de durée différente : pas de comparaison", () => {
  const [n1, n] = [L("2022-12-31"), L("2024-06-30")].map(K.nettoyerLigne);
  a.equal(K.ecartEbe(n, n1), null); a.match(K.constats(n, n1, f)[0].texte, /18 mois/);
});
test("effet ciseaux signalé", () => {
  const [n1, n] = [L("2022-12-31"), L("2023-12-31", { chiffre_d_affaires: 1200, ebe: 180 })].map(K.nettoyerLigne);
  a.match(K.constats(n, n1, f)[0].texte, /charges augmentent plus vite/);
});
test("0 jour et 0 % de liquidité = non renseigné", () => {
  const l = K.nettoyerLigne(L("2024-12-31", { type_bilan: "K", credit_clients_jours: 0, rotation_des_stocks_jours: 0, ratio_de_liquidite: 0 }));
  a.equal(l.clients, null); a.equal(l.stocks, null); a.equal(l.liquidite, null);
});
test("conclusion : dérive du délai clients chiffrée", () => {
  const s = K.preparerComptes([L("2022-12-31", { credit_clients_jours: 50 }), L("2023-12-31", { credit_clients_jours: 60, chiffre_d_affaires: 3650, ebe: 730 })]).societe;
  const c = K.conclusion(s, 1, f), x = c.actions.find(y => /clients/.test(y.titre));
  a.match(x.enjeu, /100 €/); a.equal(c.axes[1].ton, "attention");
});
test("conclusion : données absentes signalées, aucune fausse bonne nouvelle", () => {
  const c = K.conclusion(K.preparerComptes([L("2023-12-31")]).societe, 0, f);
  a.deepEqual(c.axes.map(x => x.ton), ["bien", "info", "info"]); a.match(c.titre, /données manque/);
});
