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
  const c = K.preparerComptes([L("2023-12-31", { type_bilan: "S", ebe: 1 }), L("2023-12-31"), L("2023-12-31", { type_bilan: "K", ebe: 90 }), L("2022-12-31")]);
  a.deepEqual(c.societe.map(x => [x.date, x.ebe]), [["2022-12-31", 200], ["2023-12-31", 200]]);
  a.equal(c.consolides[0].ebe, 90);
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
  a.match(x.enjeu, /122 €/); // 10 jours × 3 650 € × 1,2 ÷ 360 a.equal(c.axes[1].ton, "attention");
});
test("conclusion : données absentes signalées, aucune fausse bonne nouvelle", () => {
  const c = K.conclusion(K.preparerComptes([L("2023-12-31")]).societe, 0, f);
  a.deepEqual(c.axes.map(x => x.ton), ["info", "info", "info"]); a.match(c.titre, /insuffisantes/); a.match(c.actions[0].titre, /Compléter/);
});

// Cas réels relevés dans la base (en M€), comptes consolidés.
const serieK = t => K.preparerComptes(t.map(([a, ca, ebe]) => L(a + "-12-31", { type_bilan: "K", chiffre_d_affaires: ca * 1e6, ebe: ebe * 1e6, resultat_net: 1e8, credit_clients_jours: 50 }))).consolides;
const gardes = s => s.filter(l => l.ebe !== null).map(l => l.date.slice(0, 4));
test("Sanofi : EBE égal au CA écarté", () => {
  const s = serieK([[2019, 38130, 38130], [2020, 36040, 36040], [2021, 37760, 10260], [2022, 45390, 45390], [2023, 43070, 28830], [2024, 41081, 11299]]);
  a.deepEqual(gardes(s), ["2021", "2024"]); a.equal(s[5].clients, null);
  a.equal(K.ecartEbe(s[5], s[4]), null); a.doesNotMatch(JSON.stringify(K.conclusion(s, 5, f)), /rapporterait/);
});
test("Valeo : taux atypique écarté", () => a.deepEqual(gardes(serieK([[2021, 17260, 699], [2022, 20040, 635], [2023, 22040, 3950], [2024, 21490, 919], [2025, 20900, 977]])), ["2021", "2022", "2024", "2025"]));
test("Danone : erreur d'unité et CA recopié écartés", () => {
  const s = serieK([[2018, 24810, 24810], [2019, 25.3, 25.3], [2020, 25290, 25290], [2021, 24281, 11520], [2022, 24281, 3340], [2023, 27660, 3470], [2024, 27376, 3560]]);
  a.deepEqual(s.filter(l => l.ca === null).map(l => l.date.slice(0, 4)), ["2019", "2022"]);
});
test("société seule : saut du taux d'EBE signalé, pas interprété", () => {
  const s = K.preparerComptes([L("2022-12-31", { ebe: 600 }), L("2023-12-31", { ebe: 100 })]).societe;
  a.equal(K.ecartEbe(s[1], s[0]), null); a.match(K.constats(s[1], s[0], f)[0].texte, /erreur de saisie/);
});

// Cas réel : concession automobile, SIREN 411477870, exercice 2023.
const garage = { date: "2023-12-31", type: "C", liasse: { FA: 107157820, FB: 0, FC: 107157820, FF: 2500, FG: 5966325, FH: 0, FI: 5966325, FJ: 113126646, FK: 0, FL: 113126646 } };
test("ventes : marchandises et services", () => {
  const v = K.ventes(garage, 113126646, true);
  a.equal(v.parts.marchandises, 107157820); a.equal(v.parts.services, 5966325); a.equal(v.export, 0);
});
test("ventes : refus si le total contredit le chiffre d'affaires connu", () => a.equal(K.ventes(garage, 90000000, true), null));
test("ventes : comptes de groupe et case par défaut refusés", () => {
  a.equal(K.ventes({ ...garage, type: "K" }, null, true), null);
  a.equal(K.ventes({ date: "2024-12-31", type: "C", liasse: { FA: 0, FB: 0, FC: 638e6, FJ: 0, FK: 0, FL: 638e6 } }, 638e6, false), null);
});
test("ventes : conseil à l'export", () => {
  const v = K.ventes({ date: "2024-12-31", type: "C", liasse: { FG: 475109000, FH: 28530000, FI: 503640000, FJ: 475109000, FK: 28530000, FL: 503640000 } }, null, false);
  a.equal(v.parts.services, 503640000); a.equal(v.export, 28530000);
});

// Défauts relevés par l'audit du 16/12/2026.
test("autofinancement négatif : jamais jugé favorable", () => {
  const s = K.preparerComptes([L("2023-12-31", { capacite_de_remboursement: 3 }), L("2024-12-31", { capacite_de_remboursement: -12, autonomie_financiere: 30, ratio_de_liquidite: 130 })]).societe;
  const c = K.conclusion(s, 1, f); a.equal(c.axes[2].ton, "attention"); a.match(c.axes[2].texte, /négatif/);
  a.ok(K.constats(s[1], s[0], f).some(x => /ne dégage pas/.test(x.texte)));
});
test("trésorerie clients : ventes TTC et 360 jours, comme la source", () => a.equal(Math.round(K.tresoClients(10, 10e6)), 333333));
test("BFR converti sur 360 jours", () => {
  const s = K.preparerComptes([L("2023-12-31", { poids_bfr_exploitation_sur_ca_jours: 30 }), L("2024-12-31", { poids_bfr_exploitation_sur_ca_jours: 40, chiffre_d_affaires: 3600, ebe: 720 })]).societe;
  a.match(K.conclusion(s, 1, f).actions[0].enjeu, /100 €/);
});
test("publication simplifiée : comptes publics ; confidentialité partielle : non", () => {
  a.equal(K.nettoyerLigne(L("2025-12-31", { confidentiality: "Publication simplifiee" })).ca, 1000);
  a.equal(K.nettoyerLigne(L("2025-12-31", { confidentiality: "Partiellement confidentiel", chiffre_d_affaires: 0 })).ca, null);
});
test("ventes stables : on ne parle pas de baisse d'activité", () => {
  const [n1, n] = [L("2023-12-31"), L("2024-12-31", { ebe: 150 })].map(K.nettoyerLigne), t = K.constats(n, n1, f)[0].texte;
  a.match(t, /ventes sont stables/); a.doesNotMatch(t, /recul/);
});
