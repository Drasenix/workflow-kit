import path from 'node:path';
import { escapeRe, exists, readUtf8, writeUtf8 } from './util.mjs';

const HEADER = '# workflow-kit (kit agnostique imbrique + fichiers generes, non commites)';

/**
 * Ajoute au .gitignore du projet les motifs manquants (jamais de couverture retirée).
 * Un motif se termine par `/` s'il ne désigne qu'un dossier ; sans `/` il couvre aussi un lien (symlink = fichier pour git).
 * Un motif `x/` est considéré présent si `x` l'est aussi. Pour un motif `x` absent, une ligne `x/` (ou `/x/`) du projet
 * est élargie sur place en `x` (`/x`) plutôt que doublée : elle couvre alors aussi le lien que reçoit un worktree
 * (kit, `.opencode`), que `x/` laisserait visible. Fins de ligne et lignes du projet préservées.
 */
export function ensureGitignore(target, patterns, log) {
  const p = path.join(target, '.gitignore');
  let gi = exists(p) ? readUtf8(p) : '';
  const lines = new Set(gi.split(/\r?\n/).map((l) => l.trim()));
  const missing = [];
  const widened = [];
  for (const pat of new Set(patterns)) {
    if (lines.has(pat) || (pat.endsWith('/') && lines.has(pat.slice(0, -1)))) continue;
    const dirOnly = pat.endsWith('/') ? null : new RegExp(`^([ \\t]*/?)${escapeRe(pat)}/([ \\t\\r]*)$`, 'gm');
    if (dirOnly && gi.match(dirOnly)) {
      gi = gi.replace(dirOnly, (_, before, after) => `${before}${pat}${after}`);
      widened.push(pat);
    } else missing.push(pat);
  }
  if (!missing.length && !widened.length) return;

  if (missing.length) {
    if (gi && !gi.endsWith('\n')) gi += '\n';
    if (!lines.has(HEADER) && ![...lines].some((l) => l.startsWith('# workflow-kit'))) gi += `${HEADER}\n`;
    gi += missing.join('\n') + '\n';
  }
  writeUtf8(p, gi);
  if (widened.length) log.info(`[gitignore] elargi pour couvrir aussi un lien : ${widened.map((w) => `${w}/ -> ${w}`).join(', ')}`);
  if (missing.length) log.info(`[gitignore] ${missing.join(', ')}`);
}
