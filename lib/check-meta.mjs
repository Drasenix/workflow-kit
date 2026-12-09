import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { exists, readUtf8, walk } from './util.mjs';

// Intégrité du spec parallèle : module autonome, aussi copié dans les projets (`.agents/specs/verifier-spec.mjs`).
export { checkSpecFile, checkSpecText } from './verifier-spec.mjs';
// Format de la référence des utilitaires : module autonome, aussi copié dans les projets (`.agents/verifier-utilitaires.mjs`).
export { checkUtilitairesFile } from './verifier-utilitaires.mjs';

export const SPEC_PARALLELE = '.agents/specs/spec-parallele.md';
export const UTILITAIRES = '.agents/reference-utilitaires.md';
/** Racine du projet : premier dossier parent qui contient `.agents/`. */
export function projectRoot(from = process.cwd()) {
  for (let d = path.resolve(from); ; d = path.dirname(d)) {
    if (exists(path.join(d, '.agents'))) return d;
    if (path.dirname(d) === d) return null;
  }
}

const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor']);

/**
 * Index des fichiers du projet (chemins relatifs en `/`), casse d'origine conservée.
 * Sert à résoudre un chemin cité depuis n'importe quel dossier conventionnel (fin de chemin), et à vérifier la casse :
 * Windows l'ignore, Linux non — une référence juste sur un poste Windows peut être morte sur un serveur Linux.
 */
function fileIndex(root) {
  const files = walk(root, (name) => SKIP_DIRS.has(name)).map((f) => path.relative(root, f).split(path.sep).join('/'));
  const lower = new Map();
  for (const f of files) {
    const k = f.toLowerCase();
    if (!lower.has(k)) lower.set(k, f);
  }
  return { files, exact: new Set(files), lower };
}

/**
 * Un fichier de feature change de nom au fil de sa vie : lot à venir (`LOT-x.md`, créé par la clôture
 * d'un chantier PO), nom de travail (`x.md`), puis clôture (`DONE-x.md`…). Toutes ces formes désignent le même fichier.
 */
function closedVariants(p) {
  const dir = path.posix.dirname(p);
  const base = path.posix.basename(p);
  if (/^(DONE|ABANDON|IRREPRODUCTIBLE)-/.test(base) || !base.endsWith('.md')) return [p];
  const work = base.replace(/^LOT-/, '');
  const variants = [p];
  if (work !== base) variants.push(dir === '.' ? work : `${dir}/${work}`);
  for (const pre of ['LOT', 'DONE', 'ABANDON', 'IRREPRODUCTIBLE']) {
    const v = `${dir}/${pre}-${work}`;
    if (!variants.includes(v)) variants.push(v);
  }
  return variants;
}

/** Résout `p` : exact (racine ou bases), puis fin de chemin d'un fichier du projet. `wrongCase` = trouvé seulement en ignorant la casse. */
function resolveRef(idx, p, bases) {
  for (const v of closedVariants(p)) {
    for (const b of bases) if (idx.exact.has(b ? `${b}/${v}` : v)) return { ok: true };
    if (idx.files.some((f) => f.endsWith(`/${v}`))) return { ok: true };
  }
  const lp = p.toLowerCase();
  for (const b of bases) {
    const hit = idx.lower.get((b ? `${b}/${p}` : p).toLowerCase());
    if (hit) return { ok: false, wrongCase: hit };
  }
  const hit = idx.files.find((f) => f.toLowerCase().endsWith(`/${lp}`));
  return hit ? { ok: false, wrongCase: hit } : { ok: false };
}

/**
 * Premier dossier lien symbolique sur le chemin (ex. `workflow-kit` posé en lien dans un worktree), sinon le chemin.
 * git refuse tout chemin « au-delà d'un lien symbolique » : c'est le lien lui-même qu'on lui demande.
 */
function avantLeLien(root, p) {
  const parts = p.split('/');
  for (let i = 1; i < parts.length; i++) {
    const prefix = parts.slice(0, i).join('/');
    try {
      if (fs.lstatSync(path.join(root, prefix)).isSymbolicLink()) return prefix;
    } catch {
      return p;
    }
  }
  return p;
}

/** Chemins ignorés par git (fichiers générés à l'exécution : journaux, base locale, kit imbriqué…). Sans git : aucun. */
function gitIgnored(root, paths) {
  if (!paths.length) return new Set();
  const demande = new Map(paths.map((p) => [p, avantLeLien(root, p)]));
  let ignores;
  try {
    const out = execFileSync('git', ['check-ignore', '--stdin'], { cwd: root, input: [...new Set(demande.values())].join('\n'), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
    ignores = new Set(out.split(/\r?\n/).filter(Boolean));
  } catch (e) {
    // code 1 = aucun chemin ignoré ; autre erreur (pas de dépôt, pas de git) = rien d'ignoré
    ignores = new Set((e.stdout ?? '').toString().split(/\r?\n/).filter(Boolean));
  }
  return new Set(paths.filter((p) => ignores.has(demande.get(p))));
}

const PATH_TOKEN = /`([^`\s]+)`/g;
/** Mention volontaire d'un fichier disparu (liste de fichiers supprimés…) : sur une ligne, ou sur un titre pour toute sa section. */
export const HISTORIC = '<!-- refs:historique -->';

/** Chemin de fichier plausible dans un texte : contient `/`, finit par une extension ; ni gabarit ni joker ni URL. */
function pathCandidate(token) {
  let p = token.replace(/\\/g, '/').replace(/::.*$/, '').replace(/#.*$/, '').replace(/:\d+(-\d+)?$/, '').replace(/\(.*$/, '');
  if (!p.includes('/') || /[<>*{}$|"]|^\w+:\/\/|^[\/~]/.test(p) || /\.\.\.|…/.test(p)) return null;
  return /\/[^/]*\.[A-Za-z0-9]{1,8}$/.test(p) ? p : null;
}

const TOLERANCE = /(^|\/)tolerances\/[^/]+\.json$/;
const gitOut = (root, args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 });

/** Première des références git qui existe dans le dépôt (`undefined` si aucune). */
export function premiereRef(root, refs) {
  return refs.find((b) => {
    try {
      gitOut(root, ['rev-parse', '--verify', '--quiet', b]);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Tolérances des tests d'architecture (`…/tolerances/<regle>.json`, fichier => occurrences) : aucune ne remonte par
 * rapport à la branche de base (`master`, sinon `main`, ou `base` explicite). Une hausse, ou un fichier toléré nouveau,
 * est un écart : elle ne se décide qu'avec l'utilisateur. Une règle nouvelle (fichier absent de la base) part de sa photo.
 * Renvoie `{ base, problems }` ; `base` null si rien à comparer (pas de dépôt git, pas de branche principale).
 */
export function checkTolerances(root, base = null) {
  let files;
  try {
    files = gitOut(root, ['ls-files', '-co', '--exclude-standard']).split('\n').filter((f) => TOLERANCE.test(f));
  } catch {
    return { base: null, problems: [] };
  }
  base ||= premiereRef(root, ['master', 'main']);
  if (!base) return { base: null, problems: [] };
  const problems = [];
  for (const f of files) {
    let actuel;
    try {
      actuel = JSON.parse(readUtf8(path.join(root, f)));
    } catch {
      problems.push(`\`${f}\` : JSON illisible`);
      continue;
    }
    let avant;
    try {
      avant = JSON.parse(gitOut(root, ['show', `${base}:${f}`]));
    } catch {
      continue; // règle nouvelle : tolérance initiale
    }
    for (const [fichier, n] of Object.entries(actuel)) {
      const ref = avant[fichier] ?? 0;
      if (n > ref) problems.push(`\`${f}\` : ${fichier} ${ref} -> ${n} (une tolérance ne remonte jamais ; une hausse se décide avec l'utilisateur)`);
    }
  }
  return { base, problems };
}

/** Fichiers meta contrôlés : `.agents/*.md` (fichiers-rôles, référentiel, glossaire) et le spec parallèle. Jamais les fichiers de feature. */
export function metaFiles(root) {
  const agents = path.join(root, '.agents');
  const top = exists(agents) ? fs.readdirSync(agents).filter((n) => n.endsWith('.md')).map((n) => path.join(agents, n)) : [];
  const spec = path.join(root, SPEC_PARALLELE);
  return [...top, ...(exists(spec) ? [spec] : [])];
}

/**
 * Références mortes : chaque chemin de fichier cité entre backticks dans les fichiers meta existe, casse comprise.
 * Résolution : racine, `.agents/`, dossier du fichier, `workflow-kit/`, `workflow-kit/core/`, puis fin de chemin
 * de n'importe quel fichier du projet (vues, features citées depuis leur dossier…). Un chemin ignoré par git n'est pas signalé.
 */
export function checkRefs(root) {
  const idx = fileIndex(root);
  const found = [];
  for (const file of metaFiles(root)) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const bases = [...new Set(['', '.agents', path.posix.dirname(rel), 'workflow-kit', 'workflow-kit/core'])];
    let historicLevel = 0;
    readUtf8(file)
      .split(/\r?\n/)
      .forEach((line, i) => {
        const heading = /^(#{1,6})\s/.exec(line);
        if (heading) historicLevel = line.includes(HISTORIC) ? heading[1].length : historicLevel && heading[1].length > historicLevel ? historicLevel : 0;
        if (historicLevel || line.includes(HISTORIC)) return;
        for (const m of line.matchAll(PATH_TOKEN)) {
          const p = pathCandidate(m[1]);
          if (!p) continue;
          const r = resolveRef(idx, p, bases);
          if (!r.ok) found.push({ rel, n: i + 1, p, wrongCase: r.wrongCase });
        }
      });
  }
  const ignored = gitIgnored(root, [...new Set(found.filter((f) => !f.wrongCase).map((f) => f.p))]);
  const out = new Map(metaFiles(root).map((f) => [path.relative(root, f).split(path.sep).join('/'), []]));
  for (const f of found) {
    if (!f.wrongCase && ignored.has(f.p)) continue;
    out.get(f.rel).push(`l.${f.n} : \`${f.p}\` ${f.wrongCase ? `n'existe qu'avec une autre casse (« ${f.wrongCase} ») : morte sous Linux` : 'introuvable'}`);
  }
  return [...out].map(([file, problems]) => ({ file, problems }));
}
