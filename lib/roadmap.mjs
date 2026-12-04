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
const FIELD_RE = /^- (Activité|Classe|État|Source|Bloqué par|Question|Décision|Posée) : (.*)$/;
const CARTE_RE = /^> Carte : (C-\d{3,})\s*$/m;
const CLOS_RE = /^(DONE|ABANDON)-/;
const COMPTEUR_RE = /^> Dernier numéro attribué : (C-\d{3,})\s*$/;

const norm = (v) => (v == null ? v : ALIAS[String(v).trim().toLowerCase()] ?? String(v).trim());
const num = (id) => Number(id.slice(2));
const fmtId = (n) => `C-${String(n).padStart(3, '0')}`;

/** Analyse le texte : préambule (titre, cadre), cartes et parking, et les écarts de format rencontrés. */
export function parseRoadmap(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const erreurs = [];
  const idx = SECTIONS.map((s) => lines.findIndex((l) => l.trim() === s));
  SECTIONS.forEach((s, i) => idx[i] < 0 && erreurs.push(`section « ${s} » absente`));
  if (idx.every((i) => i >= 0) && !(idx[0] < idx[1] && idx[1] < idx[2])) erreurs.push('sections dans le désordre (attendu : Cadre de décision, Cartes, Parking)');
  const [iCadre, iCartes, iParking] = idx;
  const cadre = iCadre >= 0 ? lines.slice(iCadre + 1, iCartes >= 0 ? iCartes : undefined) : [];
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
        cur = { id: h[1], titre: h[2].trim(), zone, champs: {}, questions: [], decisions: [], ligne: i + 1 };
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
      else if (champ in cur.champs) erreurs.push(`${cur.id} : champ « ${champ} » en double`);
      else cur.champs[champ] = valeur.trim();
    }
    return out;
  };
  const cartes = iCartes >= 0 ? lireCartes(iCartes + 1, iParking >= 0 ? iParking : lines.length, 'cartes') : [];
  const parking = iParking >= 0 ? lireCartes(iParking + 1, lines.length, 'parking') : [];
  const preambule = iCartes >= 0 ? lines.slice(0, iCartes) : lines;
  const cpt = preambule.map((l) => COMPTEUR_RE.exec(l)).find(Boolean);
  return { preambule, cartes, parking, horizon, cadre, compteur: cpt ? num(cpt[1]) : null, erreurs };
}

function serialiserCarte(c) {
  const out = [`### ${c.id} · ${c.titre}`];
  for (const k of UNIQUES) if (c.champs[k] != null) out.push(`- ${k} : ${c.champs[k]}`);
  if (c.champs['Bloqué par']) out.push(`- Bloqué par : ${c.champs['Bloqué par']}`);
  c.questions.forEach((q) => out.push(`- Question : ${q}`));
  c.decisions.forEach((d) => out.push(`- Décision : ${d}`));
  if (c.champs['Posée']) out.push(`- Posée : ${c.champs['Posée']}`);
  return out.join('\n');
}

export function serialiserRoadmap(rm) {
  const pre = [...rm.preambule];
  while (pre.length && !pre[pre.length - 1].trim()) pre.pop();
  const bloc = (titre, cartes) => [titre, '', ...cartes.flatMap((c) => [serialiserCarte(c), ''])];
  return [...pre, '', ...bloc('## Cartes', rm.cartes), ...bloc('## Parking', rm.parking)].join('\n').replace(/\n+$/, '\n');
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
  if (toutes.filter((c) => c.champs['État'] === 'en cours').length > 1) ko.push('plus d\'une carte « en cours »');
  if (rm.compteur == null) ko.push('ligne « > Dernier numéro attribué : C-nnn » absente du préambule');
  else if (toutes.some((c) => num(c.id) > rm.compteur)) ko.push(`compteur « Dernier numéro attribué » (${fmtId(rm.compteur)}) inférieur à un numéro de carte`);
  for (const r of referencesCartes(root)) {
    if (r.clos && vus.has(r.id)) ko.push(`${r.id} : livrée (${r.fichier}), à retirer : workflow-kit roadmap livrer ${r.fichier}`);
    if (!r.clos && !vus.has(r.id)) ko.push(`${r.fichier} : cite ${r.id}, absente de la feuille de route`);
  }
  if (rm.cadre.some((l) => /<[^>]+>/.test(l))) ko.push('cadre de décision : valeurs du gabarit « <…> » encore à remplir');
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

function charger(root, { creer = false } = {}) {
  const p = path.join(root, ROADMAP);
  if (!exists(p)) {
    if (!creer) throw new Error(`${ROADMAP} absent : la première carte le crée (workflow-kit roadmap ajouter …)`);
    return { p, rm: parseRoadmap(readUtf8(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'core', 'templates', 'roadmap.md'))), cree: true };
  }
  const rm = parseRoadmap(readUtf8(p));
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

function valider(champ, valeur, liste) {
  const v = norm(valeur);
  if (!liste.includes(v)) throw new Error(`--${champ} « ${valeur} » (attendu : ${liste.join(', ')})`);
  return v;
}

function ecrire(root, p, rm, retirees, msg) {
  const ko = controlerRoadmap(root, rm).filter((e) => !/valeurs du gabarit/.test(e));
  if (ko.length) throw new Error(`écriture refusée, la feuille de route serait non conforme :\n  ${ko.join('\n  ')}`);
  writeUtf8(p, serialiserRoadmap(rm));
  const lignes = [msg];
  if (retirees.length) lignes.push(`[ok] carte(s) livrée(s) retirée(s) au passage : ${retirees.join(', ')}`);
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
  const enCours = rm.cartes.find((c) => c.champs['État'] === 'en cours');
  if (enCours) throw new Error(`${enCours.id} déjà en cours : une seule carte à la fois`);
  if (t.carte.champs['État'] !== 'prêt') throw new Error(`${id} : état « ${t.carte.champs['État']} », seule une carte « prêt » se tire`);
  t.carte.champs['État'] = 'en cours';
  return ecrire(root, p, rm, retirees, `[ok] ${id} en cours ; le fichier de feature porte en en-tête « > Carte : ${id} »`);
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

export function show(root, id) {
  const { rm } = charger(root);
  if (!id) {
    const n = Number.isInteger(rm.horizon) ? rm.horizon : 5;
    const prochaines = rm.cartes.slice(0, n);
    return [`Cadre de décision :`, ...rm.cadre.filter((l) => l.trim()), '', `Prochaines cartes (horizon ${n}, ${prochaines.length} affichée(s)) :`, ...prochaines.map((c) => serialiserCarte(c) + '\n')].join('\n');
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
