# Sur 100 €

Tapez le nom d'une entreprise française : le site affiche ce qu'elle fait, ce qu'elle vend, son chiffre d'affaires, son EBE, ses principaux KPI et une première analyse de contrôle de gestion.

Projet de Karim Brahim.

## Ce que le site calcule

- **Sur 100 € de ventes** : ce qui reste à chaque niveau, de la marge brute au résultat net.
- **Analyse d'écart sur l'EBE** : effet activité = (CA N − CA N‑1) × taux d'EBE N‑1 ; effet taux = (taux N − taux N‑1) × CA N. La somme est égale à l'écart total.
- **Constats automatiques** : effet ciseaux, dérive du délai clients et trésorerie immobilisée (jours × CA TTC ÷ 360, comme dans la source, TVA supposée à 20 %), seuils d'alerte usuels. Un autofinancement négatif est toujours signalé.
- **Explications** : chaque KPI indique son calcul, sa lecture et un levier d'action.
- **Conclusion** : trois axes (rentabilité, trésorerie d'exploitation, solidité), puis des suites à donner classées et chiffrées.

## Concurrents cotés

La page `cotees.html` compare deux groupes cotés du même secteur : pourquoi le résultat de l'un baisse quand celui de l'autre monte.

- **Mesure comparée** : la plus propre que les deux groupes publient. Si les coûts sont publiés par fonction (coût des ventes, R&D, frais commerciaux), ils contiennent déjà les amortissements : le résultat opérationnel courant passe alors devant l'EBE, car il s'explique presque entièrement par les postes publiés. Sinon : EBE, résultat opérationnel courant, résultat avant amortissements, résultat opérationnel. Une carte d'identité affiche toujours tous ces montants.
- **Fiabilité** : chaque comparaison est notée bonne, moyenne ou fragile selon la part expliquée par les postes publiés, les éléments exceptionnels, les variations de ventes de plus de 15 % et les corrections de l'année précédente de plus de 3 %. La part « non détaillée dans la base » n'est jamais présentée comme une cause.
- **Décomposition** : variation du résultat = effet ventes (à rentabilité constante) + effet de chaque poste de coût (variation de son poids dans les ventes) + autres. La somme est toujours exacte.
- **R&D et investissement** : effort en % des ventes, comparé à la croissance et à la rentabilité des groupes du secteur (corrélation de rang de Spearman). Un lien n'est annoncé que s'il dépasse le seuil de 5 % et résiste au retrait de n'importe quel groupe. La croissance est mesurée rapport par rapport, après la dernière variation de plus de 30 % (fusion, scission, 2020).
- **Duels** : le site repère seul les paires du même secteur dont le résultat évolue en sens contraire, avec au plus 4 mois entre les clôtures. Un exercice clos de janvier à mai est rattaché à l'année précédente.

- **Monnaies** : chaque groupe reste dans sa monnaie de publication (£, $, SEK…). La conversion en euros, au taux moyen annuel de la BCE, sert à comparer les tailles. Les évolutions et les ratios ne sont pas convertis.

### Chaîne de données

1. `collecte/collecter.py` lit les rapports annuels au format ESEF sur filings.xbrl.org. Il tourne sur GitHub Actions, reprend là où il s'est arrêté et enregistre le résultat sur la branche `brut`.
2. `collecte/construire.py` reconnaît les postes malgré les noms propres à chaque groupe, et produit `donnees/cotees.json`.
3. `cotees.js` fait les calculs, `cotees-page.js` les affiche.

Pour mettre à jour : onglet Actions, « Collecte des comptes des sociétés cotées », Run workflow, puis `python3 collecte/construire.py brut.json.gz donnees/cotees.json`.

Limites : les groupes allemands et irlandais sont absents de la source ; l'EBE est recalculé et peut différer de l'EBITDA publié ; les secteurs sont classés à la main. `construire.py` écarte les amortissements incomplets, les erreurs d'échelle (Essity 2021 à 2023) et les EBE où courant et exceptionnel ne sont pas séparables : le site affiche alors « n.d. » ou une autre mesure.

## Données

| Source | Utilisation |
| --- | --- |
| API Recherche d'entreprises (Dinum) | Identité, secteur, taille |
| Ratios financiers BCE / INPI (DGE) | Comptes et ratios par exercice |
| Données financières détaillées (Signaux Faibles) | Répartition des ventes : marchandises, produits fabriqués, services, export |
| GLEIF | Lien entre le SIREN et l'identifiant LEI des sociétés cotées |
| filings.xbrl.org (ESEF) | Comptes de groupe des sociétés cotées, dans `donnees/groupes.json` |
| API Géo (communes) | Repère une ville dans la recherche (« roche bobois montigny-lès-cormeilles ») |
| Banque centrale européenne | Taux de change moyens annuels, pour convertir en euros |
| Wikidata et Wikipédia | Activité et produits, reliés par le numéro SIREN |

Aucune clé d'API ni serveur : le navigateur interroge directement les services publics.

## Contrôle de cohérence

Les essais sur Sanofi, Valeo, Danone et Decathlon ont montré que les comptes consolidés de la base contiennent des erreurs : EBE égal au chiffre d'affaires, montants en milliers au lieu d'euros, chiffre d'affaires de l'année précédente recopié, zéros à la place de valeurs absentes.

Le site écarte donc un EBE supérieur à 60 % des ventes ou très éloigné de la médiane de l'entreprise, un chiffre d'affaires 50 fois trop grand ou trop petit, et les doublons exacts. Il affiche la liste des valeurs écartées. Les ratios de BFR, de délais et de dette sont réservés aux comptes de la société seule. Ces cas sont couverts par les tests.

## Répartition des ventes

Le détail vient des cases de la liasse fiscale (FC marchandises, FF biens produits, FI services, FK export). Le fichier public pèse 2,6 Go, mais il est trié par SIREN : `liasse.js` n'en demande que les morceaux utiles, environ 1 Mo. Le chiffre d'affaires exact sert à vérifier qu'on lit la bonne ligne. La répartition n'est affichée que si la somme des trois postes retombe sur le chiffre d'affaires. Les comptes consolidés en sont exclus, car tout y est rangé en « marchandises ».

`parquet.js` est la bibliothèque libre hyparquet (licence MIT), avec un correctif sur la taille des pages.

## Limites

- Une entreprise peut demander la confidentialité de ses comptes. Le site affiche alors « n.d. » et jamais zéro.
- Les comptes d'une maison mère seule ne reflètent pas les ventes du groupe. Le site sépare comptes consolidés et comptes de la société.
- Dans la source, un délai ou une liquidité à 0 signifie « non renseigné » : le site ne l'affiche pas.
- Deux exercices dont les clôtures ne sont pas espacées d'environ 12 mois ne sont pas comparés.
- Les repères (autonomie de 20 %, remboursement en 3 à 4 ans) sont des ordres de grandeur, à adapter au secteur.

## Mettre en ligne avec GitHub Pages

1. Créer un dépôt public et y déposer les fichiers.
2. Ouvrir Settings, puis Pages.
3. Choisir la branche `main`, dossier `/ (root)`, et enregistrer.

## Tests

`node --test tests/*.js`

## Garde-fous de la page « Une entreprise »

- **Holding** (NAF 64.2 et 70.1, ou résultat net supérieur aux ventes) : pas de diagnostic d'exploitation.
- **Rupture de périmètre probable** : ventes en variation de 25 % ou plus, ou au moins deux postes du bilan qui sautent ensemble. Aucune recommandation chiffrée dans ce cas.
- **Société cotée** : les comptes du groupe viennent uniquement des rapports publiés pour la Bourse. Le greffe ne sert que pour la société seule.
- **Seuils** : une variation de moins de 1 point (moins si la marge est mince) ou de 3 jours n'est pas jugée. Avec un seul indicateur, l'axe est « non concluant ».
