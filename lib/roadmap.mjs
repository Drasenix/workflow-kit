import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exists, readUtf8, rel, walk, writeUtf8 } from './util.mjs';

/**
 * Feuille de route du projet (`.agents/feature/ROADMAP.md`) : une liste ordonnée de cartes, au format fixe du gabarit
 * `core/templates/roadmap.md`. Le script tient le mécanique (numéros, valeurs, position, retrait des cartes livrées,
 * contrôle) ; le jugement (découper, reformuler, choisir un rang) reste à la skill `roadmap`.
 *
 * Lien carte → feature : la ligne d'en-tête `> Carte : C-012` du fichier de feature ou de lot. Elle survit aux
 * renommages (`LOT-` → sans préfixe → `DONE-`) ; une carte citée par un fichier `DONE-*` ou `ABANDON-*` est livrée.
 *
 * Regroupement : un thème (section `## Thèmes`, `- <nom> : <objectif>`) réunit les cartes d'un même grand besoin
 * (champ `Thème`, un seul par carte, nom déclaré) ; une dépendance (`Dépend de : C-001, C-002`) interdit de tirer une
 * carte avant que les siennes soient livrées, et de la placer avant elles dans la liste.
 *
 * Parcours (story mapping, Patton) : la section `## Parcours` déclare les activités de l'utilisateur et, sous chacune,
 * ses tâches (`- <activité> : <tâche> · <tâche>`). Déclaré, il rend `Activité` et `Tâche` obligatoires et contrôlés ;
 * il fonde les candidats au regroupement (`regroupements`), que l'utilisateur fusionne ou non (`fusionner`).
 */

export const ROADMAP = '.agents/feature/ROADMAP.md';
const SECTIONS = ['## Cadre de décision', '## Cartes', '## Parking'];
const CLASSES = ['urgent', 'date fixe', 'standard'];
const ETATS = ['prêt', 'à éclaircir', 'bloqué', 'en cours'];
const UNIQUES = ['Activité', 'Classe', 'État', 'Source'];
const ALIAS = {
  pret: 'prêt', 'a eclaircir': 'à éclaircir', 'a-eclaircir': 'à éclaircir', 'à-éclaircir': 'à éclaircir',
  bloque: 'bloqué', 'en-cours': 'en cours', 'date-fixe': 'date fixe',
};
const ID_RE = /^C-\d{3,}$/;
const HEAD_RE = /^### (C-\d{3,}) · (.+)$/;
const FIELD_RE = /^- (Activité|Tâche|Classe|État|Source|Bloqué par|Thème|Dépend de|Fusionnée|Question|Décision|Posée) : (.*)$/;
const SEP_TACHES = ' · ';
const THEME_RE = /^- (.+?) : (.+)$/;
const CARTE_RE = /^> Carte : (C-\d{3,})\s*$/m;
const CLOS_RE = /^(DONE|ABANDON)-/;
const COMPTEUR_RE = /^> Dernier numéro attribué : (C-\d{3,})\s*$/;

const norm = (v) => (v == null ? v : ALIAS[String(v).trim().toLowerCase()] ?? String(v).trim());
const num = (id) => Number(id.slice(2));
const fmtId = (n) => `C-${String(n).padStart(3, '0')}`;
/** Dépendances d'une carte, dans l'ordre écrit. */
export const dependances = (c) => (c.champs['Dépend de'] ? c.champs['Dépend de'].split(/\s*,\s*/).filter(Boolean) : []);

/** Analyse le texte : préambule (titre, cadre), cartes et parking, et les écarts de format rencontrés. */
export function parseRoadmap(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const erreurs = [];
  const idx = SECTIONS.map((s) => lines.findIndex((l) => l.trim() === s));
  SECTIONS.forEach((s, i) => idx[i] < 0 && erreurs.push(`section « ${s} » absente`));
  if (idx.every((i) => i >= 0) && !(idx[0] < idx[1] && idx[1] < idx[2])) erreurs.push('sections dans le désordre (attendu : Cadre de décision, Cartes, Parking)');
  const [iCadre, iCartes, iParking] = idx;
  const iParcours = lines.findIndex((l) => l.trim() === '## Parcours');
  const iThemes = lines.findIndex((l) => l.trim() === '## Thèmes');
  const dansZone = (i) => i > iCadre && i < iCartes;
  if (iParcours >= 0 && iCadre >= 0 && iCartes >= 0 && !dansZone(iParcours)) erreurs.push('section « ## Parcours » attendue entre le cadre de décision et les cartes');
  if (iThemes >= 0 && iCadre >= 0 && iCartes >= 0 && !dansZone(iThemes)) erreurs.push('section « ## Thèmes » attendue entre le cadre de décision et les cartes');
  if (iParcours >= 0 && iThemes >= 0 && iParcours > iThemes) erreurs.push('section « ## Parcours » attendue avant « ## Thèmes »');
  const facultatives = [iParcours, iThemes].filter(dansZone).sort((a, b) => a - b);
  const finCadre = facultatives.length ? facultatives[0] : iCartes;
  const finDe = (i) => [...facultatives, iCartes].filter((j) => j > i).sort((a, b) => a - b)[0] ?? iCartes;
  const cadre = iCadre >= 0 ? lines.slice(iCadre + 1, finCadre >= 0 ? finCadre : undefined) : [];
  const lireListe = (debut, nom, cb) => {
    if (debut < 0 || !dansZone(debut)) return;
    for (let i = debut + 1; i < finDe(debut); i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      const m = THEME_RE.exec(l);
      if (m) cb(m[1].trim(), m[2].trim(), i);
      else erreurs.push(`${nom} : ligne ${i + 1} hors format (attendu « - <nom> : <…> »)`);
    }
  };
  const themes = [];
  lireListe(iThemes, 'thèmes', (nom, objectif) => themes.push({ nom, objectif }));
  const parcours = [];
  lireListe(iParcours, 'parcours', (activite, taches, i) => {
    const liste = taches.split(SEP_TACHES).map((t) => t.trim()).filter(Boolean);
    if (new Set(liste).size !== liste.length) erreurs.push(`parcours : ligne ${i + 1}, tâche en double sous « ${activite} »`);
    parcours.push({ activite, taches: liste });
  });
  const horizonLine = cadre.find((l) => /^- Horizon de préparation : /.test(l));
  const horizon = horizonLine ? Number(horizonLine.split(' : ')[1]) : NaN;
  const lireCartes = (debut, fin, zone) => {
    const out = [];
    let cur = null;
    for (let i = debut; i < fin; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      const h = HEAD_RE.exec(l);
      if (h) {
        cur = { id: h[1], titre: h[2].trim(), zone, champs: {}, questions: [], decisions: [], fusions: [], ligne: i + 1 };
        out.push(cur);
        continue;
      }
      if (!cur) {
        if (l.startsWith('### ')) erreurs.push(`ligne ${i + 1} : titre de carte hors format (attendu « ### C-012 · Titre »)`);
        continue;
      }
      const f = FIELD_RE.exec(l);
      if (!f) {
        erreurs.push(`${cur.id} : ligne ${i + 1} hors format « ${l.trim()} »`);
        continue;
      }
      const [, champ, valeur] = f;
      if (champ === 'Question') cur.questions.push(valeur.trim());
      else if (champ === 'Décision') cur.decisions.push(valeur.trim());
      else if (champ === 'Fusionnée') cur.fusions.push(valeur.trim());
      else if (champ in cur.champs) erreurs.push(`${cur.id} : champ « ${champ} » en double`);
      else cur.champs[champ] = valeur.trim();
    }
    return out;
  };
  const cartes = iCartes >= 0 ? lireCartes(iCartes + 1, iParking >= 0 ? iParking : lines.length, 'cartes') : [];
  const parking = iParking >= 0 ? lireCartes(iParking + 1, lines.length, 'parking') : [];
  const preambule = iCartes >= 0 ? lines.slice(0, finCadre) : lines;
  const cpt = preambule.map((l) => COMPTEUR_RE.exec(l)).find(Boolean);
  return { preambule, parcours, themes, cartes, parking, horizon, cadre, compteur: cpt ? num(cpt[1]) : null, erreurs };
}

function serialiserCarte(c) {
  const out = [`### ${c.id} · ${c.titre}`];
  for (const k of UNIQUES) {
    if (c.champs[k] != null) out.push(`- ${k} : ${c.champs[k]}`);
    if (k === 'Activité' && c.champs['Tâche']) out.push(`- Tâche : ${c.champs['Tâche']}`);
  }
  if (c.champs['Bloqué par']) out.push(`- Bloqué par : ${c.champs['Bloqué par']}`);
  if (c.champs['Thème']) out.push(`- Thème : ${c.champs['Thème']}`);
  if (c.champs['Dépend de']) out.push(`- Dépend de : ${c.champs['Dépend de']}`);
  (c.fusions ?? []).forEach((f) => out.push(`- Fusionnée : ${f}`));
  c.questions.forEach((q) => out.push(`- Question : ${q}`));
  c.decisions.forEach((d) => out.push(`- Décision : ${d}`));
  if (c.champs['Posée']) out.push(`- Posée : ${c.champs['Posée']}`);
  return out.join('\n');
}

export function serialiserRoadmap(rm) {
  const pre = [...rm.preambule];
  while (pre.length && !pre[pre.length - 1].trim()) pre.pop();
  const bloc = (titre, cartes) => [titre, '', ...cartes.flatMap((c) => [serialiserCarte(c), ''])];
  const themes = ['## Thèmes', '', ...rm.themes.map((t) => `- ${t.nom} : ${t.objectif}`), ...(rm.themes.length ? [''] : [])];
  const parcours = ['## Parcours', '', ...rm.parcours.map((a) => `- ${a.activite} : ${a.taches.join(SEP_TACHES)}`), ...(rm.parcours.length ? [''] : [])];
  return [...pre, '', ...parcours, ...themes, ...bloc('## Cartes', rm.cartes), ...bloc('## Parking', rm.parking)].join('\n').replace(/\n+$/, '\n');
}

/**
 * Étape d'une carte en cours, lue dans le tableau `## Progression` de la feature qui la cite : `realisation` quand la
 * ligne 1 (GWT + challenge) est faite (raffinement gelé), `raffinement` sinon, `tiree` sans fichier de feature.
 */
export function phaseCarte(root, id) {
  const ref = referencesCartes(root).find((r) => r.id === id && !r.clos);
  if (!ref) return 'tiree';
  const texte = readUtf8(path.join(root, ref.fichier)).replace(/\r\n/g, '\n');
  const section = texte.split(/^## Progression\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  const ligne = section.split('\n').find((l) => /^\|\s*1\s*\|/.test(l));
  const statut = ligne ? (ligne.split('|')[4] ?? '').trim() : '';
  return /^(✅|⏭️|ok\b|sauté)/iu.test(statut) ? 'realisation' : 'raffinement';
}

/** Fichiers de `.agents/feature/` qui citent une carte en en-tête : `{ id, fichier, clos }`. */
export function referencesCartes(root) {
  const dir = path.join(root, '.agents', 'feature');
  if (!exists(dir)) return [];
  return walk(dir, (n) => n === 'node_modules' || n === '.git')
    .filter((f) => f.endsWith('.md') && path.basename(f) !== 'ROADMAP.md')
    .flatMap((f) => {
      const m = CARTE_RE.exec(readUtf8(f).split(/\r?\n/).slice(0, 15).join('\n'));
      return m ? [{ id: m[1], fichier: rel(root, f), clos: CLOS_RE.test(path.basename(f)) }] : [];
    });
}

const SPEC = '.agents/specs/spec-parallele.md';
const ATTENTE_RE = /à compléter|à définir|à venir/i;

/**
 * Règles en vigueur encore en attente d'implémentation (« Gardé par » : à compléter, à définir, … à venir) qui ne sont
 * suivies par rien : ni une feature en cours qui les cite, ni un fichier non clos dont la carte est sur la feuille de
 * route, ni une carte qui les cite. Une règle validée sans suivi est une règle oubliée.
 */
export function reglesSansSuivi(root, rm) {
  const p = path.join(root, SPEC);
  if (!exists(p)) return [];
  const text = readUtf8(p).replace(/\r\n/g, '\n');
  const vivantes = new Set([...rm.cartes, ...rm.parking].map((c) => c.id));
  const textesCartes = [...rm.cartes, ...rm.parking].map((c) => serialiserCarte(c));
  const dir = path.join(root, '.agents', 'feature');
  const fichiers = exists(dir)
    ? walk(dir, (n) => n === 'node_modules' || n === '.git')
        .filter((f) => f.endsWith('.md') && path.basename(f) !== 'ROADMAP.md' && !/^(DONE|ABANDON|IRREPRODUCTIBLE)-/.test(path.basename(f)))
        .map((f) => {
          const t = readUtf8(f);
          const carte = CARTE_RE.exec(t.split(/\r?\n/).slice(0, 15).join('\n'))?.[1];
          const lot = path.basename(f).startsWith('LOT-');
          return { t, suivi: lot ? !!carte && vivantes.has(carte) : !carte || vivantes.has(carte) };
        })
    : [];
  const out = [];
  for (const m of text.matchAll(/^### (SP-[A-Z0-9-]+)\b[^\n]*\n([\s\S]*?)(?=^#{2,3} |(?![\s\S]))/gm)) {
    const [, id, corps] = m;
    const statut = /^>\s*\*\*Statut\*\*\s*:\s*(.*)$/m.exec(corps)?.[1] ?? '';
    if (!/vigueur|validé/i.test(statut) || /caduc/i.test(statut)) continue;
    const garde = /^>\s*\*\*Gardé par\*\*\s*:\s*(.*)$/m.exec(corps)?.[1] ?? '';
    if (!ATTENTE_RE.test(garde)) continue;
    const cite = new RegExp(`\\b${id}\\b`);
    if (textesCartes.some((t) => cite.test(t))) continue;
    if (fichiers.some((f) => f.suivi && cite.test(f.t))) continue;
    out.push(`${id} : « Gardé par » en attente (${garde.trim()}), sans carte ni feature en cours qui la cite`);
  }
  return out;
}

/** Contrôle du format et de la cohérence avec les features. Renvoie la liste des écarts (vide = conforme). */
export function controlerRoadmap(root, rm) {
  const ko = [...rm.erreurs];
  if (!Number.isInteger(rm.horizon) || rm.horizon < 1) ko.push('cadre de décision : « - Horizon de préparation : <entier ≥ 1> » attendu');
  const toutes = [...rm.cartes, ...rm.parking];
  const vus = new Set();
  for (const c of toutes) {
    if (vus.has(c.id)) ko.push(`${c.id} : numéro en double`);
    vus.add(c.id);
    if (!c.titre) ko.push(`${c.id} : titre vide`);
    for (const k of UNIQUES) if (!c.champs[k]) ko.push(`${c.id} : champ « ${k} » manquant ou vide`);
    if (c.champs['Classe'] && !CLASSES.includes(c.champs['Classe'])) ko.push(`${c.id} : classe « ${c.champs['Classe']} » (attendu : ${CLASSES.join(', ')})`);
    if (c.champs['État'] && !ETATS.includes(c.champs['État'])) ko.push(`${c.id} : état « ${c.champs['État']} » (attendu : ${ETATS.join(', ')})`);
    if (c.champs['Posée'] && !/^\d{4}-\d{2}-\d{2}$/.test(c.champs['Posée'])) ko.push(`${c.id} : date « Posée » au format AAAA-MM-JJ attendue`);
    if (c.zone === 'parking' && c.champs['État'] !== 'bloqué') ko.push(`${c.id} : au parking, l'état est « bloqué »`);
    if (c.champs['État'] === 'bloqué' && !c.champs['Bloqué par']) ko.push(`${c.id} : « bloqué » sans « Bloqué par » (le tiers ou la pièce attendus)`);
    if (c.champs['Bloqué par'] && c.champs['État'] !== 'bloqué') ko.push(`${c.id} : « Bloqué par » sur une carte qui n'est pas « bloqué »`);
    if (c.champs['État'] === 'à éclaircir' && !c.questions.length) ko.push(`${c.id} : « à éclaircir » sans question`);
  }
  const enCours = toutes.filter((c) => c.champs['État'] === 'en cours');
  if (enCours.length > 2) ko.push(`plus de deux cartes « en cours » (${enCours.map((c) => c.id).join(', ')})`);
  else if (enCours.length === 2 && !enCours.some((c) => phaseCarte(root, c.id) === 'realisation')) ko.push(`deux cartes « en cours » (${enCours.map((c) => c.id).join(', ')}) sans qu'aucune soit en réalisation : une seule en raffinement à la fois`);
  if (rm.compteur == null) ko.push('ligne « > Dernier numéro attribué : C-nnn » absente du préambule');
  else if (toutes.some((c) => num(c.id) > rm.compteur)) ko.push(`compteur « Dernier numéro attribué » (${fmtId(rm.compteur)}) inférieur à un numéro de carte`);
  for (const r of referencesCartes(root)) {
    if (r.clos && vus.has(r.id)) ko.push(`${r.id} : livrée (${r.fichier}), à retirer : workflow-kit roadmap livrer ${r.fichier}`);
    if (!r.clos && !vus.has(r.id)) ko.push(`${r.fichier} : cite ${r.id}, absente de la feuille de route`);
  }
  if (rm.cadre.some((l) => /<[^>]+>/.test(l))) ko.push('cadre de décision : valeurs du gabarit « <…> » encore à remplir');
  // thèmes
  const noms = new Set();
  for (const t of rm.themes) {
    if (noms.has(t.nom)) ko.push(`thème « ${t.nom} » déclaré deux fois`);
    noms.add(t.nom);
  }
  for (const c of toutes) if (c.champs['Thème'] && !noms.has(c.champs['Thème'])) ko.push(`${c.id} : thème « ${c.champs['Thème']} » non déclaré dans « ## Thèmes »`);
  for (const t of rm.themes) if (!toutes.some((c) => c.champs['Thème'] === t.nom)) ko.push(`thème « ${t.nom} » sans carte : le retirer (workflow-kit roadmap theme retirer "${t.nom}")`);
  // parcours : déclaré, il rend Activité et Tâche obligatoires et contrôlés
  const acts = new Map();
  for (const a of rm.parcours) {
    if (acts.has(a.activite)) ko.push(`parcours : activité « ${a.activite} » déclarée deux fois`);
    acts.set(a.activite, a.taches);
  }
  for (const c of toutes) {
    if (!acts.size) {
      if (c.champs['Tâche']) ko.push(`${c.id} : « Tâche » sans parcours déclaré (section « ## Parcours »)`);
      continue;
    }
    const a = c.champs['Activité'];
    if (a && !acts.has(a)) ko.push(`${c.id} : activité « ${a} » non déclarée dans « ## Parcours »`);
    else if (!c.champs['Tâche']) ko.push(`${c.id} : « Tâche » manquante (une tâche de « ${a} » déclarée dans « ## Parcours »)`);
    else if (a && !acts.get(a).includes(c.champs['Tâche'])) ko.push(`${c.id} : tâche « ${c.champs['Tâche']} » non déclarée sous « ${a} »`);
  }
  // dépendances
  const livrees = new Set(referencesCartes(root).filter((r) => r.clos).map((r) => r.id));
  const ou = new Map(toutes.map((c) => [c.id, c]));
  for (const c of toutes) {
    for (const d of dependances(c)) {
      if (!ID_RE.test(d)) ko.push(`${c.id} : dépendance « ${d} » hors format (attendu C-nnn)`);
      else if (d === c.id) ko.push(`${c.id} : dépend d'elle-même`);
      else if (!ou.has(d) && !livrees.has(d)) ko.push(`${c.id} : dépend de ${d}, ni sur la feuille de route ni livrée`);
      else if (c.zone === 'cartes' && ou.get(d)?.zone === 'parking') ko.push(`${c.id} : dépend de ${d}, au parking ; la mettre au parking aussi`);
      else if (c.zone === 'cartes' && ou.get(d)?.zone === 'cartes' && rm.cartes.indexOf(ou.get(d)) > rm.cartes.indexOf(c)) ko.push(`${c.id} : placée avant sa dépendance ${d}`);
    }
  }
  const etat = new Map();
  const cycle = (id, chemin) => {
    if (etat.get(id) === 2) return null;
    if (etat.get(id) === 1) return [...chemin, id];
    etat.set(id, 1);
    for (const d of dependances(ou.get(id) ?? { champs: {} })) if (ou.has(d)) { const r = cycle(d, [...chemin, id]); if (r) return r; }
    etat.set(id, 2);
    return null;
  };
  for (const c of toutes) { const r = cycle(c.id, []); if (r) { ko.push(`dépendances en cycle : ${r.join(' → ')}`); break; } }
  return ko;
}

/** Retire les cartes citées par un fichier clos (`DONE-*`, `ABANDON-*`). Renvoie les numéros retirés. */
function purger(root, rm) {
  const clos = new Set(referencesCartes(root).filter((r) => r.clos).map((r) => r.id));
  const retirees = [...rm.cartes, ...rm.parking].filter((c) => clos.has(c.id)).map((c) => c.id);
  rm.cartes = rm.cartes.filter((c) => !clos.has(c.id));
  rm.parking = rm.parking.filter((c) => !clos.has(c.id));
  return retirees;
}

/** Thèmes qui avaient des cartes avant `avant` (ensemble de noms) et n'en ont plus : retirés, noms renvoyés. */
function themesVides(rm, avant) {
  const restants = new Set([...rm.cartes, ...rm.parking].map((c) => c.champs['Thème']).filter(Boolean));
  const vides = rm.themes.filter((t) => avant.has(t.nom) && !restants.has(t.nom)).map((t) => t.nom);
  rm.themes = rm.themes.filter((t) => !vides.includes(t.nom));
  return vides;
}
const themesUtilises = (rm) => new Set([...rm.cartes, ...rm.parking].map((c) => c.champs['Thème']).filter(Boolean));

function charger(root, { creer = false } = {}) {
  const p = path.join(root, ROADMAP);
  if (!exists(p)) {
    if (!creer) throw new Error(`${ROADMAP} absent : la première carte le crée (workflow-kit roadmap ajouter …)`);
    return { p, rm: parseRoadmap(readUtf8(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'core', 'templates', 'roadmap.md'))), cree: true };
  }
  const rm = parseRoadmap(readUtf8(p));
  rm.themesAvant = themesUtilises(rm);
  const bloquant = rm.erreurs.filter((e) => /^section|^sections/.test(e));
  if (bloquant.length) throw new Error(`${ROADMAP} : ${bloquant.join(' ; ')}`);
  return { p, rm, cree: false };
}

function trouver(rm, id) {
  for (const zone of ['cartes', 'parking']) {
    const i = rm[zone].findIndex((c) => c.id === id);
    if (i >= 0) return { zone, i, carte: rm[zone][i] };
  }
  return null;
}

/** Place `carte` : `parking`, après `apres`, au rang `rang` (1 = en tête des cartes), sinon en fin des cartes. */
function placer(rm, carte, { rang, apres, parking }) {
  if (parking) {
    carte.zone = 'parking';
    rm.parking.push(carte);
    return;
  }
  carte.zone = 'cartes';
  if (apres) {
    const t = trouver(rm, apres);
    if (!t) throw new Error(`--apres ${apres} : carte introuvable`);
    if (t.zone === 'parking') throw new Error(`--apres ${apres} : carte au parking`);
    rm.cartes.splice(t.i + 1, 0, carte);
  } else if (rang != null) {
    const r = Number(rang);
    if (!Number.isInteger(r) || r < 1) throw new Error('--rang : entier ≥ 1 attendu');
    rm.cartes.splice(Math.min(r - 1, rm.cartes.length), 0, carte);
  } else rm.cartes.push(carte);
}

/** `--theme`, `--sans-theme`, `--depend` (répétable ou séparé par des virgules), `--sans-depend`. */
function regrouper(rm, c, o) {
  if (o['sans-theme']) delete c.champs['Thème'];
  if (o.theme) {
    const t = String(o.theme).trim();
    if (!rm.themes.some((x) => x.nom === t)) throw new Error(`--theme « ${t} » non déclaré : workflow-kit roadmap theme ajouter "${t}" --objectif "…"`);
    c.champs['Thème'] = t;
  }
  const tache = Array.isArray(o.tache) ? o.tache.at(-1) : o.tache;
  if (tache) c.champs['Tâche'] = String(tache).trim();
  if (rm.parcours.length && (tache || o.activite || o.titre)) {
    // la carte créée ou modifiée est contrôlée strictement, même pendant une migration
    const act = rm.parcours.find((x) => x.activite === c.champs['Activité']);
    if (!act) throw new Error(`activité « ${c.champs['Activité']} » non déclarée : workflow-kit roadmap parcours ajouter "${c.champs['Activité']}" --tache "…"`);
    if (!c.champs['Tâche']) throw new Error(`--tache requis : une tâche de « ${act.activite} » (${act.taches.join(', ') || 'aucune déclarée'})`);
    if (!act.taches.includes(c.champs['Tâche'])) throw new Error(`tâche « ${c.champs['Tâche']} » non déclarée sous « ${act.activite} » (${act.taches.join(', ')})`);
  }
  if (o['sans-depend']) delete c.champs['Dépend de'];
  const deps = (o.depend ?? []).flatMap((d) => String(d).split(',')).map((d) => d.trim()).filter(Boolean);
  if (deps.length) c.champs['Dépend de'] = [...new Set([...dependances(c), ...deps])].join(', ');
}

function valider(champ, valeur, liste) {
  const v = norm(valeur);
  if (!liste.includes(v)) throw new Error(`--${champ} « ${valeur} » (attendu : ${liste.join(', ')})`);
  return v;
}

function ecrire(root, p, rm, retirees, msg) {
  if (rm.themesAvant) rm.themesRetires = themesVides(rm, rm.themesAvant);
  // Non bloquants à l'écriture (signalés par check) : cadre du gabarit, thème vide, migration vers un parcours en cours.
  const ko = controlerRoadmap(root, rm).filter((e) => !/valeurs du gabarit|sans carte : le retirer|« Tâche » manquante|non déclarée dans « ## Parcours »/.test(e));
  if (ko.length) throw new Error(`écriture refusée, la feuille de route serait non conforme :\n  ${ko.join('\n  ')}`);
  writeUtf8(p, serialiserRoadmap(rm));
  const lignes = [msg];
  if (retirees.length) lignes.push(`[ok] carte(s) livrée(s) retirée(s) au passage : ${retirees.join(', ')}`);
  if (rm.themesRetires?.length) lignes.push(`[ok] thème(s) sans plus aucune carte, retiré(s) : ${rm.themesRetires.join(', ')}`);
  return lignes.join('\n');
}

export function ajouter(root, o) {
  for (const k of ['titre', 'activite', 'classe', 'etat', 'source']) if (!o[k] || !String(o[k]).trim()) throw new Error(`ajouter : --${k} requis`);
  if ([o.parking, o.rang != null, !!o.apres].filter(Boolean).length > 1) throw new Error('ajouter : un seul de --rang, --apres, --parking');
  const { p, rm, cree } = charger(root, { creer: true });
  const retirees = purger(root, rm);
  const pris = [...rm.cartes, ...rm.parking, ...referencesCartes(root)].map((c) => num(c.id));
  const n = Math.max(rm.compteur ?? 0, ...pris) + 1;
  const id = fmtId(n);
  const ligne = `> Dernier numéro attribué : ${id}`;
  const i = rm.preambule.findIndex((l) => COMPTEUR_RE.test(l));
  if (i >= 0) rm.preambule[i] = ligne;
  else rm.preambule.splice(Math.max(1, rm.preambule.findIndex((l) => l.startsWith('# ')) + 1), 0, ligne);
  rm.compteur = n;
  const carte = {
    id,
    titre: String(o.titre).trim(),
    champs: { 'Activité': String(o.activite).trim(), Classe: valider('classe', o.classe, CLASSES), 'État': valider('etat', o.etat, ETATS), Source: String(o.source).trim() },
    questions: (o.question ?? []).map((q) => q.trim()).filter(Boolean),
    decisions: (o.decision ?? []).map((d) => d.trim()).filter(Boolean),
  };
  if (o['bloque-par']) carte.champs['Bloqué par'] = String(o['bloque-par']).trim();
  regrouper(rm, carte, o);
  if (carte.champs['État'] === 'en cours') throw new Error('ajouter : une carte naît « prêt », « à éclaircir » ou « bloqué » ; « en cours » se pose par tirer');
  placer(rm, carte, o);
  const msg = `[ok] ${id} ajoutée (${carte.zone === 'parking' ? 'parking' : `rang ${rm.cartes.indexOf(carte) + 1}`})${cree ? ` ; ${ROADMAP} créé depuis le gabarit : remplir le cadre de décision` : ''}`;
  return ecrire(root, p, rm, retirees, msg);
}

export function tirer(root, id) {
  if (!ID_RE.test(id ?? '')) throw new Error('tirer : numéro de carte attendu (ex. tirer C-012)');
  const { p, rm } = charger(root);
  const retirees = purger(root, rm);
  const t = trouver(rm, id);
  if (!t) throw new Error(`${id} : carte introuvable`);
  if (t.zone === 'parking') throw new Error(`${id} : au parking, la sortir d'abord (maj ${id} --rang N --etat …)`);
  const enCours = rm.cartes.filter((c) => c.champs['État'] === 'en cours');
  if (enCours.length >= 2) throw new Error(`${enCours.map((c) => c.id).join(' et ')} déjà en cours : deux au plus (une en réalisation, une en raffinement)`);
  if (enCours.length === 1 && phaseCarte(root, enCours[0].id) !== 'realisation') throw new Error(`${enCours[0].id} déjà en cours, pas encore en réalisation (raffinement non gelé) : une seule carte en raffinement à la fois`);
  if (t.carte.champs['État'] !== 'prêt') throw new Error(`${id} : état « ${t.carte.champs['État']} », seule une carte « prêt » se tire`);
  const attente = dependances(t.carte).filter((d) => trouver(rm, d));
  if (attente.length) throw new Error(`${id} : dépend de ${attente.join(', ')}, pas encore livrée(s)`);
  t.carte.champs['État'] = 'en cours';
  const chevauche = enCours.length ? ` ; chevauchement avec ${enCours[0].id} (en réalisation) : jalon 1→2 après son passage DONE` : '';
  return ecrire(root, p, rm, retirees, `[ok] ${id} en cours ; le fichier de feature porte en en-tête « > Carte : ${id} »${chevauche}`);
}

export function maj(root, id, o) {
  if (!ID_RE.test(id ?? '')) throw new Error('maj : numéro de carte attendu (ex. maj C-012 --etat prêt)');
  if ([o.parking, o.rang != null, !!o.apres].filter(Boolean).length > 1) throw new Error('maj : un seul de --rang, --apres, --parking');
  const { p, rm } = charger(root);
  const retirees = purger(root, rm);
  const t = trouver(rm, id);
  if (!t) throw new Error(`${id} : carte introuvable`);
  const c = t.carte;
  if (o.titre) c.titre = String(o.titre).trim();
  if (o.activite) c.champs['Activité'] = String(o.activite).trim();
  if (o.source) c.champs.Source = String(o.source).trim();
  if (o.classe) c.champs.Classe = valider('classe', o.classe, CLASSES);
  if (o['sans-questions']) c.questions = [];
  c.questions.push(...(o.question ?? []).map((q) => q.trim()).filter(Boolean));
  c.decisions.push(...(o.decision ?? []).map((d) => d.trim()).filter(Boolean));
  if (o.posee) c.champs['Posée'] = String(o.posee).trim();
  if (o['bloque-par']) c.champs['Bloqué par'] = String(o['bloque-par']).trim();
  regrouper(rm, c, o);
  if (o.etat) {
    const e = valider('etat', o.etat, ETATS);
    if (e === 'en cours' && c.champs['État'] !== 'en cours') throw new Error('maj : « en cours » se pose par tirer');
    c.champs['État'] = e;
    if (e !== 'bloqué') delete c.champs['Bloqué par'];
  }
  if (o.parking || o.rang != null || o.apres) {
    rm[t.zone].splice(t.i, 1);
    placer(rm, c, o);
  }
  return ecrire(root, p, rm, retirees, `[ok] ${id} mise à jour`);
}

export function retirer(root, id) {
  if (!ID_RE.test(id ?? '')) throw new Error('retirer : numéro de carte attendu (ex. retirer C-012)');
  const { p, rm } = charger(root);
  const retirees = purger(root, rm);
  const t = trouver(rm, id);
  if (!t) throw new Error(`${id} : carte introuvable`);
  const actif = referencesCartes(root).find((r) => r.id === id && !r.clos);
  if (actif) throw new Error(`${id} : citée par ${actif.fichier}, une feature en cours ; la clore d'abord (DONE- ou ABANDON-)`);
  const dependantes = [...rm.cartes, ...rm.parking].filter((c) => dependances(c).includes(id)).map((c) => c.id);
  if (dependantes.length) throw new Error(`${id} : ${dependantes.join(', ')} en dépendent ; retirer d'abord la dépendance (maj … --sans-depend)`);
  rm[t.zone].splice(t.i, 1);
  return ecrire(root, p, rm, retirees, `[ok] ${id} retirée`);
}

export function livrer(root, fichier) {
  if (!fichier) throw new Error('livrer : fichier de feature attendu (ex. livrer .agents/feature/x/DONE-y.md)');
  const f = path.resolve(root, fichier);
  if (!exists(f)) throw new Error(`${fichier} : introuvable`);
  const m = CARTE_RE.exec(readUtf8(f).split(/\r?\n/).slice(0, 15).join('\n'));
  if (!m) return `[ok] ${fichier} : aucune ligne « > Carte : C-… » en en-tête, rien à retirer`;
  const { p, rm } = charger(root);
  const t = trouver(rm, m[1]);
  if (t) rm[t.zone].splice(t.i, 1);
  const retirees = purger(root, rm).filter((id) => id !== m[1]);
  return ecrire(root, p, rm, retirees, t ? `[ok] ${m[1]} retirée (livrée par ${fichier})` : `[ok] ${m[1]} déjà absente`);
}

export function show(root, id, { theme } = {}) {
  const { rm } = charger(root);
  if (theme) {
    const t = rm.themes.find((x) => x.nom === String(theme).trim());
    if (!t) throw new Error(`thème « ${theme} » non déclaré (thèmes : ${rm.themes.map((x) => x.nom).join(', ') || 'aucun'})`);
    const lignes = [...rm.cartes.map((c, i) => [c, `rang ${i + 1}`]), ...rm.parking.map((c) => [c, 'parking'])].filter(([c]) => c.champs['Thème'] === t.nom);
    return [`Thème « ${t.nom} » : ${t.objectif}`, '', ...lignes.map(([c, ou]) => `${serialiserCarte(c)}\n(${ou})\n`)].join('\n');
  }
  if (!id) {
    const n = Number.isInteger(rm.horizon) ? rm.horizon : 5;
    const prochaines = rm.cartes.slice(0, n);
    return [`Cadre de décision :`, ...rm.cadre.filter((l) => l.trim()), '', 'Parcours :', ...(rm.parcours.length ? rm.parcours.map((a) => `- ${a.activite} : ${a.taches.join(SEP_TACHES)}`) : ['(non déclaré)']), '', 'Thèmes :', ...(rm.themes.length ? rm.themes.map((t) => `- ${t.nom} : ${t.objectif}`) : ['(aucun)']), '', `Prochaines cartes (horizon ${n}, ${prochaines.length} affichée(s)) :`, ...prochaines.map((c) => serialiserCarte(c) + '\n')].join('\n');
  }
  const t = trouver(rm, id);
  if (!t) throw new Error(`${id} : carte introuvable`);
  return `${serialiserCarte(t.carte)}\n(${t.zone === 'parking' ? 'parking' : `rang ${t.i + 1}`})`;
}

export function check(root) {
  const p = path.join(root, ROADMAP);
  if (!exists(p)) return { code: 0, out: `[ok] ${ROADMAP} absent : rien à contrôler` };
  const rm = parseRoadmap(readUtf8(p));
  const ko = [...controlerRoadmap(root, rm), ...reglesSansSuivi(root, rm)];
  return ko.length ? { code: 1, out: ko.map((e) => `[KO] ${e}`).join('\n') } : { code: 0, out: `[ok] ${ROADMAP}` };
}

export function themeAjouter(root, nom, objectif) {
  const n = String(nom ?? '').trim();
  if (!n || / : /.test(n)) throw new Error('theme ajouter : nom attendu, sans « : » (ex. theme ajouter "Dépose" --objectif "…")');
  if (!objectif || !String(objectif).trim()) throw new Error('theme ajouter : --objectif requis (une phrase)');
  const { p, rm, cree } = charger(root, { creer: true });
  if (cree) throw new Error(`${ROADMAP} absent : la première carte le crée (workflow-kit roadmap ajouter …)`);
  const retirees = purger(root, rm);
  if (rm.themes.some((t) => t.nom === n)) throw new Error(`thème « ${n} » déjà déclaré (objectif : theme maj "${n}" --objectif "…")`);
  rm.themes.push({ nom: n, objectif: String(objectif).trim() });
  return ecrire(root, p, rm, retirees, `[ok] thème « ${n} » déclaré`);
}

export function themeMaj(root, nom, objectif) {
  if (!objectif || !String(objectif).trim()) throw new Error('theme maj : --objectif requis');
  const { p, rm } = charger(root);
  const retirees = purger(root, rm);
  const t = rm.themes.find((x) => x.nom === String(nom ?? '').trim());
  if (!t) throw new Error(`thème « ${nom} » non déclaré`);
  t.objectif = String(objectif).trim();
  return ecrire(root, p, rm, retirees, `[ok] thème « ${t.nom} » mis à jour`);
}

export function themeRetirer(root, nom) {
  const { p, rm } = charger(root);
  const retirees = purger(root, rm);
  const n = String(nom ?? '').trim();
  if (!rm.themes.some((x) => x.nom === n)) throw new Error(`thème « ${n} » non déclaré`);
  const porteuses = [...rm.cartes, ...rm.parking].filter((c) => c.champs['Thème'] === n).map((c) => c.id);
  if (porteuses.length) throw new Error(`thème « ${n} » porté par ${porteuses.join(', ')} ; retirer d'abord (maj … --sans-theme)`);
  rm.themes = rm.themes.filter((x) => x.nom !== n);
  return ecrire(root, p, rm, retirees, `[ok] thème « ${n} » retiré`);
}

/** Ajoute une activité au parcours (si absente) et des tâches sous elle, dans l'ordre donné. */
export function parcoursAjouter(root, activite, taches = []) {
  const a = String(activite ?? '').trim();
  if (!a || / : /.test(a)) throw new Error('parcours ajouter : activité attendue, sans « : » (ex. parcours ajouter "Liste des dossiers" --tache "Consulter la liste")');
  const liste = taches.flatMap((t) => String(t).split(SEP_TACHES)).map((t) => t.trim()).filter(Boolean);
  if (liste.some((t) => / : |·/.test(t))) throw new Error('parcours ajouter : une tâche ne contient ni « : » ni « · »');
  const { p, rm, cree } = charger(root, { creer: true });
  if (cree) throw new Error(`${ROADMAP} absent : la première carte le crée (workflow-kit roadmap ajouter …)`);
  const retirees = purger(root, rm);
  let act = rm.parcours.find((x) => x.activite === a);
  if (!act) rm.parcours.push((act = { activite: a, taches: [] }));
  const nouvelles = liste.filter((t) => !act.taches.includes(t));
  act.taches.push(...nouvelles);
  return ecrire(root, p, rm, retirees, `[ok] parcours : « ${a} »${nouvelles.length ? ` + ${nouvelles.join(', ')}` : ''}`);
}

/** Retire une tâche (`tache`) ou une activité entière ; refusé tant qu'une carte la porte. */
export function parcoursRetirer(root, activite, tache) {
  const { p, rm } = charger(root);
  const retirees = purger(root, rm);
  const a = String(activite ?? '').trim();
  const act = rm.parcours.find((x) => x.activite === a);
  if (!act) throw new Error(`parcours : activité « ${a} » non déclarée`);
  const toutes = [...rm.cartes, ...rm.parking];
  if (tache) {
    const t = String(tache).trim();
    if (!act.taches.includes(t)) throw new Error(`parcours : tâche « ${t} » non déclarée sous « ${a} »`);
    const porteuses = toutes.filter((c) => c.champs['Activité'] === a && c.champs['Tâche'] === t).map((c) => c.id);
    if (porteuses.length) throw new Error(`tâche « ${t} » portée par ${porteuses.join(', ')}`);
    act.taches = act.taches.filter((x) => x !== t);
    return ecrire(root, p, rm, retirees, `[ok] parcours : tâche « ${t} » retirée de « ${a} »`);
  }
  const porteuses = toutes.filter((c) => c.champs['Activité'] === a).map((c) => c.id);
  if (porteuses.length) throw new Error(`activité « ${a} » portée par ${porteuses.join(', ')}`);
  rm.parcours = rm.parcours.filter((x) => x.activite !== a);
  return ecrire(root, p, rm, retirees, `[ok] parcours : activité « ${a} » retirée`);
}

/**
 * Candidats au regroupement, parmi les cartes non en cours de la section « Cartes ». Deux signaux, calculés, jamais
 * appliqués : « fort » = même activité et même tâche ; « à examiner » = même activité, l'une dépend de l'autre, tâches
 * différentes (ou sans parcours). La décision de fusionner reste à l'utilisateur.
 */
export function regroupements(root) {
  const { rm } = charger(root);
  purger(root, rm);
  const cartes = rm.cartes.filter((c) => c.champs['État'] !== 'en cours');
  const out = [];
  const groupes = new Map();
  for (const c of cartes) {
    if (!c.champs['Tâche']) continue;
    const k = `${c.champs['Activité']} / ${c.champs['Tâche']}`;
    groupes.set(k, [...(groupes.get(k) ?? []), c]);
  }
  for (const [k, g] of groupes) if (g.length > 1) out.push({ niveau: 'fort', cartes: g.map((c) => c.id), raison: `même tâche : ${k}` });
  const ids = new Set(cartes.map((c) => c.id));
  for (const c of cartes) {
    for (const d of dependances(c)) {
      const dep = cartes.find((x) => x.id === d);
      if (!dep || !ids.has(d) || dep.champs['Activité'] !== c.champs['Activité']) continue;
      if (c.champs['Tâche'] && c.champs['Tâche'] === dep.champs['Tâche']) continue;
      out.push({ niveau: 'à examiner', cartes: [d, c.id], raison: `même activité (${c.champs['Activité']}), ${c.id} dépend de ${d}` });
    }
  }
  return out;
}

export function texteRegroupements(root) {
  const r = regroupements(root);
  if (!r.length) return '[ok] aucun candidat au regroupement';
  return [
    'Candidats au regroupement (signal calculé, jamais appliqué ; à défaut de décision, on ne fusionne pas) :',
    ...r.map((g) => `- [${g.niveau}] ${g.cartes.join(', ')} · ${g.raison}`),
    'Fusionner : workflow-kit roadmap fusionner <carte absorbée> --dans <carte gardée>',
  ].join('\n');
}

const RANG_CLASSE = { urgent: 0, 'date fixe': 1, standard: 2 };

/**
 * Fusionne `source` dans `cible` : la cible garde son numéro, sa place, son titre et sa tâche ; elle reçoit la trace
 * `Fusionnée : <source> · <titre>` (tâche d'origine si elle diffère), les questions et décisions de la source préfixées
 * `[C-nnn]` (défusion par recopie), sa source, ses dépendances et ses propres fusions ; la classe la plus urgente des
 * deux ; « à éclaircir » s'il reste une question. Les cartes qui dépendaient de la source dépendent de la cible.
 */
export function fusionner(root, source, cible) {
  if (!ID_RE.test(source ?? '') || !ID_RE.test(cible ?? '')) throw new Error('fusionner : fusionner C-nnn --dans C-nnn');
  if (source === cible) throw new Error('fusionner : une carte ne se fusionne pas avec elle-même');
  const { p, rm } = charger(root);
  const retirees = purger(root, rm);
  const ts = trouver(rm, source);
  const tc = trouver(rm, cible);
  if (!ts) throw new Error(`${source} : carte introuvable`);
  if (!tc) throw new Error(`${cible} : carte introuvable`);
  const s = ts.carte;
  const c = tc.carte;
  if ([s, c].some((x) => x.champs['État'] === 'en cours')) throw new Error('fusionner : une carte en cours ne se fusionne pas');
  if (ts.zone !== tc.zone) throw new Error('fusionner : les deux cartes doivent être toutes deux dans les cartes, ou toutes deux au parking');
  if (s.champs['Activité'] !== c.champs['Activité']) throw new Error(`fusionner : activités différentes (« ${s.champs['Activité']} », « ${c.champs['Activité']} »)`);
  if (s.champs['Thème'] && c.champs['Thème'] && s.champs['Thème'] !== c.champs['Thème']) throw new Error(`fusionner : thèmes différents (« ${s.champs['Thème']} », « ${c.champs['Thème']} »)`);
  if (referencesCartes(root).some((r) => r.id === source && !r.clos)) throw new Error(`${source} : citée par une feature en cours`);
  const tacheAutre = s.champs['Tâche'] && s.champs['Tâche'] !== c.champs['Tâche'] ? ` (tâche : ${s.champs['Tâche']})` : '';
  c.fusions = [...(c.fusions ?? []), `${s.id} · ${s.titre}${tacheAutre}`, ...(s.fusions ?? [])];
  c.questions.push(...s.questions.map((q) => `[${s.id}] ${q}`));
  c.decisions.push(...s.decisions.map((d) => `[${s.id}] ${d}`));
  c.champs.Source = `${c.champs.Source} ; [${s.id}] ${s.champs.Source}`;
  if (!c.champs['Thème'] && s.champs['Thème']) c.champs['Thème'] = s.champs['Thème'];
  if (RANG_CLASSE[s.champs.Classe] < RANG_CLASSE[c.champs.Classe]) c.champs.Classe = s.champs.Classe;
  const deps = [...new Set([...dependances(c), ...dependances(s)])].filter((d) => d !== c.id && d !== s.id);
  if (deps.length) c.champs['Dépend de'] = deps.join(', ');
  else delete c.champs['Dépend de'];
  if (c.questions.length && c.champs['État'] === 'prêt') c.champs['État'] = 'à éclaircir';
  rm[ts.zone].splice(ts.i, 1);
  for (const x of [...rm.cartes, ...rm.parking]) {
    const d = dependances(x);
    if (!d.includes(s.id)) continue;
    const nd = [...new Set(d.map((y) => (y === s.id ? c.id : y)))].filter((y) => y !== x.id);
    if (nd.length) x.champs['Dépend de'] = nd.join(', ');
    else delete x.champs['Dépend de'];
  }
  return ecrire(root, p, rm, retirees, `[ok] ${s.id} fusionnée dans ${c.id}${c.champs['État'] === 'à éclaircir' && s.questions.length ? ' (questions reprises : à éclaircir)' : ''}`);
}
