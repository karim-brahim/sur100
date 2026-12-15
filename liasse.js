/* Lit le détail des comptes (liasse fiscale) d'une seule entreprise dans un fichier public de 2,6 Go,
   sans le télécharger : le fichier est trié par SIREN, on ne demande que les morceaux utiles.
   Source : « Données financières détaillées des entreprises », Signaux Faibles, data.gouv.fr. */
import { parquetMetadataAsync, parquetReadObjects, readOffsetIndex, readColumn, getSchemaPath, DEFAULT_PARSERS } from "./parquet.js?v=4";

const SOURCE = "https://www.data.gouv.fr/api/1/datasets/r/c4ac8f98-2c97-4417-9070-0cbb9de03875";
let pret = null;
export const stats = { octets: 0 };

async function ouvrir() {
  const r = await fetch(SOURCE, { method: "HEAD" });
  const byteLength = Number(r.headers.get("content-length")), url = r.url;
  if (!r.ok || !byteLength) throw new Error("fichier détaillé indisponible");
  const file = {
    byteLength,
    async slice(a, b = byteLength) {
      const ctl = new AbortController();
      const r = await fetch(url, { headers: { Range: `bytes=${a}-${b - 1}` }, signal: ctl.signal });
      // Sans lecture partielle, le serveur enverrait les 2,6 Go : on coupe tout de suite.
      if (r.status !== 206) { ctl.abort(); throw new Error("lecture partielle refusée"); }
      const x = await r.arrayBuffer();
      stats.octets += x.byteLength;
      return x;
    },
  };
  return { file, metadata: await parquetMetadataAsync(file) };
}

/* Postes (clé ou valeur) dont le rang est compris entre v0 et v1 dans un bloc du fichier. */
async function colonne({ file, metadata }, chunk, v0, v1) {
  const m = chunk.meta_data, total = Number(m.num_values);
  const debut = Number(m.dictionary_page_offset || m.data_page_offset), fin = debut + Number(m.total_compressed_size);
  const o = Number(chunk.offset_index_offset);
  const pages = readOffsetIndex({ view: new DataView(await file.slice(o, o + Number(chunk.offset_index_length))), offset: 0 }).page_locations
    .map(p => ({ octet: Number(p.offset), rang: Number(p.first_row_index) }));
  const finRang = i => (i + 1 < pages.length ? pages[i + 1].rang : total);
  let a = pages.findIndex((p, i) => finRang(i) > v0), b = a;
  while (b + 1 < pages.length && pages[b + 1].rang < v1) b++;
  const [dico, data] = await Promise.all([
    pages[0].octet > debut ? file.slice(debut, pages[0].octet) : new ArrayBuffer(0),
    file.slice(pages[a].octet, b + 1 < pages.length ? pages[b + 1].octet : fin),
  ]);
  const buf = new Uint8Array(dico.byteLength + data.byteLength);
  buf.set(new Uint8Array(dico)); buf.set(new Uint8Array(data), dico.byteLength);
  const schemaPath = getSchemaPath(metadata.schema, m.path_in_schema);
  const defMax = schemaPath.slice(1).filter(s => s.element.repetition_type !== "REQUIRED").length;
  const c = readColumn({ view: new DataView(buf.buffer), offset: 0 }, { groupStart: 0, selectStart: 0, selectEnd: Infinity },
    { pathInSchema: m.path_in_schema, element: schemaPath[schemaPath.length - 1].element, schemaPath, ...m, parsers: DEFAULT_PARSERS });
  const plat = [];
  for (const d of c.data) for (const x of d) plat.push(x);
  let k = 0;
  const valeurs = Array.from(c.definitionLevels, d => (d === defMax ? plat[k++] : null));
  return { rang: pages[a].rang, valeurs, reps: c.repetitionLevels };
}

/* Lignes complètes d'une fenêtre. L'index de ce fichier compte les postes, pas les lignes :
   on ne connaît donc pas encore leur numéro. */
async function fenetre(ctx, g, v0, v1) {
  const [K, V] = await Promise.all([4, 5].map(i => colonne(ctx, g.columns[i], v0, v1)));
  const total = Number(g.columns[4].meta_data.num_values);
  const lo = Math.max(K.rang, V.rang), hi = Math.min(K.rang + K.valeurs.length, V.rang + V.valeurs.length);
  const lignes = [];
  let cur = null;
  for (let v = lo; v < hi; v++) {
    if (K.reps[v - K.rang] === 0) { cur = { debut: v, liasse: {} }; lignes.push(cur); }
    const cle = K.valeurs[v - K.rang];
    if (cur && cle !== null) cur.liasse[cle] = V.valeurs[v - V.rang];
  }
  if (hi < total) lignes.pop();
  return lignes;
}

/* Les bilans simplifiés ont des postes numériques (210, 218…), les autres des lettres (FC, FI…).
   Cette alternance, comparée à la colonne type_bilan, donne le numéro exact des lignes. */
export function aligner(lignes, types) {
  const sig = lignes.map(l => { const k = Object.keys(l.liasse); return k.length ? k.some(x => /^\d{3}$/.test(x)) : null; });
  const utiles = sig.filter(x => x !== null).length;
  let best = { e: Infinity, s: -1 }, second = Infinity;
  for (let s = 0; s + sig.length <= types.length; s++) {
    let e = 0;
    for (let i = 0; i < sig.length && e < second; i++) if (sig[i] !== null && sig[i] !== (types[s + i] === "S")) e++;
    if (e < best.e) { second = best.e; best = { e, s }; } else if (e < second) second = e;
  }
  return utiles >= 40 && best.e <= utiles * 0.03 && second >= best.e + 8 ? best.s : -1;
}

/* Second repère : le chiffre d'affaires exact, déjà connu par l'autre base, désigne la bonne ligne. */
export function reperer(lignes, base, i, j, connus) {
  const ca = x => x.FL ?? ["210", "214", "218"].reduce((t, k) => t + (x[k] || 0), 0);
  const rang = new Map(lignes.map((l, k) => [ca(l.liasse), k]));
  const votes = new Map();
  for (let k = i; k < j; k++) {
    const c = connus.find(x => x.date === base[k].date && x.type === base[k].type_bilan);
    if (!c || !(c.ca > 1000) || c.ca >= 2147483647 || !rang.has(c.ca)) continue;
    const p = k - rang.get(c.ca);
    votes.set(p, (votes.get(p) || 0) + 1);
  }
  const [meilleur] = [...votes].sort((a, b) => b[1] - a[1]);
  return meilleur && (meilleur[1] >= 2 || j - i === 1) ? meilleur[0] : null;
}

export async function lireLiasses(siren, connus = []) {
  pret ??= ouvrir().catch(e => { pret = null; throw e; });
  const ctx = await pret, sortie = [];
  let depart = 0;
  for (const g of ctx.metadata.row_groups) {
    const n = Number(g.num_rows), s = g.columns[0].meta_data.statistics, rowStart = depart;
    depart += n;
    if (siren < s.min_value || siren > s.max_value) continue;
    const base = await parquetReadObjects({ ...ctx, columns: ["siren", "date_cloture_exercice", "type_bilan", "confidentiality"], rowStart, rowEnd: rowStart + n });
    const i = base.findIndex(r => r.siren === siren);
    if (i < 0) continue;
    let j = i;
    while (j < n && base[j].siren === siren) j++;
    for (const b of base) b.date = new Date(b.date_cloture_exercice).toISOString().slice(0, 10);
    const types = base.map(r => r.type_bilan), total = Number(g.columns[4].meta_data.num_values);
    let centre = (i + j) / 2 / n * total, demi = 15000;
    for (let essai = 0; essai < 6; essai++) {
      const L = await fenetre(ctx, g, Math.max(0, centre - demi), Math.min(total, centre + demi));
      const p = reperer(L, base, i, j, connus) ?? aligner(L, types);
      if (stats.journal) stats.journal.push([essai, demi, L.length, p, i, j].join(" "));
      if (p === -1) { if (demi > 15000) break; demi = 60000; continue; }
      if (p <= i && p + L.length >= j) {
        for (let k = i; k < j; k++) sortie.push({ date: base[k].date, type: base[k].type_bilan, confidentialite: base[k].confidentiality, liasse: L[k - p].liasse });
        break;
      }
      const moy = (L[L.length - 1].debut - L[0].debut) / (L.length - 1);
      centre = L[0].debut + ((i + j) / 2 - p) * moy;
    }
  }
  return sortie;
}
