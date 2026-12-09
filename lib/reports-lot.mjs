import fs from 'node:fs';
import path from 'node:path';
import { readUtf8 } from './util.mjs';

/**
 * Reports vers un lot à venir : une dette ou un edge case non couvert « repris par le lot NN » n'atteint ce lot que s'il est
 * recopié dans son fichier (`LOT-NN-*.md`, ou `NN-*.md` une fois le raffinement commencé), qui seul est lu à son démarrage.
 * Le fichier visé doit citer le fichier d'origine (son nom sans préfixe de clôture : `07-cautions` vaut pour `DONE-07-cautions.md`).
 */

const CLOS = /^(DONE|ABANDON|IRREPRODUCTIBLE)-/;
const FICHIER_DE_LOT = /^(?:(?:LOT|DONE|ABANDON|IRREPRODUCTIBLE)-)?([A-Za-z]?\d+[a-z]?)-.*\.md$/;
const LOT_CITE = /(?:\blot\s+|\bLOT-)([A-Za-z]?\d+[a-z]?)(?![\w-])/gi;

/** Nom d'un fichier de feature sans préfixe de clôture ni de lot à venir, sans `.md`. */
export const slugOf = (name) => path.basename(name, '.md').replace(/^(DONE|ABANDON|IRREPRODUCTIBLE|LOT)-/, '');

const memeLot = (a, b) => a.toLowerCase() === b.toLowerCase() || (/^\d+$/.test(a) && /^\d+$/.test(b) && Number(a) === Number(b));

/** Identifiants de lot cités dans un texte (« lot 09 », « LOT-09 »), sans doublon. */
export function lotsCites(text) {
  const ids = [];
  for (const m of text.matchAll(LOT_CITE)) if (!ids.some((id) => memeLot(id, m[1]))) ids.push(m[1]);
  return ids;
}

/** Fichier du lot `id` dans `dir` : `{ file, ouvert }` (ouvert = lot à venir ou en cours), ou `null`. */
export function fichierDuLot(dir, id) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const hits = names.filter((n) => {
    const m = FICHIER_DE_LOT.exec(n);
    return m && memeLot(m[1], id);
  });
  if (!hits.length) return null;
  // un lot rouvert ou en cours l'emporte sur une trace close du même numéro
  const name = hits.find((n) => !CLOS.test(n)) ?? hits[0];
  return { file: path.join(dir, name), ouvert: !CLOS.test(name) };
}

/**
 * Pour chaque ligne `{ n, text }` qui cite un lot : `{ n, id, etat, file }`, `etat` parmi `recopie`, `a-recopier` (lot ouvert
 * dont le fichier ne cite pas `name`), `clos`, `introuvable`. Le lot du fichier lui-même est ignoré.
 */
export function reportsVersLots({ dir, name, rows }) {
  const slug = slugOf(name);
  const propre = FICHIER_DE_LOT.exec(`${slug}.md`)?.[1];
  const out = [];
  for (const r of rows) {
    for (const id of lotsCites(r.text)) {
      if (propre && memeLot(id, propre)) continue;
      const lot = fichierDuLot(dir, id);
      if (!lot) out.push({ n: r.n, id, etat: 'introuvable', file: null });
      else if (!lot.ouvert) out.push({ n: r.n, id, etat: 'clos', file: lot.file });
      else out.push({ n: r.n, id, etat: readUtf8(lot.file).includes(slug) ? 'recopie' : 'a-recopier', file: lot.file });
    }
  }
  return out;
}

/** Message d'un report non recopié (contrôle de feature à la livraison, `compact --check`). */
export const messageARecopier = (r, name) =>
  `report vers le lot ${r.id} non recopié dans ${path.basename(r.file)} : y ajouter la ligne (§ Vigilances techniques), en citant ${slugOf(name)}`;
