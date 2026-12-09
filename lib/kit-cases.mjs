import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS_START, agentsMdBlock, staleAgentsMdBlock } from './agents-md.mjs';
import { cloturerRecette } from './cloturer.mjs';
import { derive } from './derive.mjs';
import { kitCopies, staleKitCopies } from './kit-copies.mjs';
import { sync } from './sync.mjs';
import { exists, readUtf8, remove, writeUtf8 } from './util.mjs';
import { buildSommaire, checkUtilitairesFile } from './verifier-utilitaires.mjs';
import { checkRefs, checkTolerances } from './check-meta.mjs';
import { checkEtiquettes, checkSommaireRegles, reglesDesTests, writeSommaireRegles } from './regles.mjs';
import { checkFeature, ligneRecherches, recherchesProblems } from './check.mjs';
import { checkCompaction, compactFeature, ligneDecisionsDejaCodees, MARK } from './compact.mjs';
import { ligneBilanTolerances, ligneTolerancesPlan } from './tolerances.mjs';
import * as backlog from './backlog.mjs';

/**
 * Ligne « Décisions déjà codées » d'un DONE (K1) : calculée sur la version complète (extractions du plan, rattrapages de
 * la revue), écrite par `compact` dans les Leçons, contrôlée par `compact --check` ; absente pour un fichier antérieur.
 */
export function decisionsDejaCodeesCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-deja-codees');
  remove(tmp);
  const fence = '```';
  const complet = (entete) => [
    '# Essai',
    '',
    '## Résumé métier',
    '',
    'Le gestionnaire voit le jour de validation.',
    '',
    '## Progression',
    '',
    '| # | Étape | Qui | Statut | Notes |',
    '|---|---|---|---|---|',
    '| 7 | Passage DONE | Build | ✅ 2026-01-02 | - |',
    '',
    '## Scénarios évolution - nouveau comportement (étape 1)',
    '',
    '### Scénario E1 - Nominal',
    'GIVEN une transmission validée',
    'WHEN le gestionnaire relance',
    'THEN le jour de validation est affiché',
    '',
    '## Plan (étape 3)',
    '',
    '### Arbre de flux',
    '',
    fence,
    'relancer()',
    '└─ jourDeValidation()   E1',
    fence,
    '',
    '### Code existant réutilisé',
    '',
    `| ${entete} | Fichier | Utilisation |`,
    '|---|---|---|',
    "| Jour de validation à l'heure de Paris | `src/a.php` | **Extraction** dans `T::jour()`, appelée des deux côtés |",
    "| `S::relancer()` | `src/s.php` | appel inchangé ; pas d'extraction |",
    '',
    'Recherches (à `abc1234`) : Aucune',
    '',
    '## Revue qualité (étape 5)',
    '',
    '### Checklist',
    '',
    '| # | Point | Statut |',
    '|---|---|---|',
    '| 3c | Condition nouvelle | ❌ Décision déjà codée non repérée au plan |',
    '',
    '### Verdict et vérifications exécutées',
    '',
    '- Tolérances (depuis `abc1234`, base `master`) : statut-en-tableau -3',
    '- Run ciblé vert.',
    '',
    '### Problèmes détectés',
    '',
    '- **❌ Décision déjà codée non repérée au plan** : `X::a()` recopie `Y::b()`.',
    '- **❌ Duplication** : deux blocs identiques.',
    '',
  ].join('\n');
  const bilan = '- **Tolérances** (depuis `abc1234`, base `master`) : statut-en-tableau -3';
  const attendue = '- **Décisions déjà codées** : au plan, 1 extraite(s) ; en revue, 1 rattrapée(s)';
  const log = console.log;
  try {
    check('calculée sur la version complète (extraction en tête de cellule ; formule des problèmes seulement)', ligneDecisionsDejaCodees(complet('Utilitaire ou décision déjà codée')) === attendue);
    check('fichier antérieur (table sans « décision déjà codée ») : pas de ligne', ligneDecisionsDejaCodees(complet('Utilitaire')) === null);
    fs.mkdirSync(path.join(tmp, '.agents', 'feature'), { recursive: true });
    execFileSync('git', ['init', '-q', tmp], { stdio: 'ignore' });
    const file = path.join(tmp, '.agents', 'feature', 'DONE-essai.md');
    writeUtf8(file, complet('Utilitaire ou décision déjà codée'));
    console.log = () => {};
    compactFeature({ file });
    const compacte = fs.readFileSync(file, 'utf8');
    check('compact : ligne écrite dans les Leçons de réalisation', compacte.split('\n').includes(attendue) && compacte.indexOf(attendue) > compacte.indexOf('## Leçons de réalisation'));
    writeUtf8(file, compacte.split(MARK).join('x'));
    check('compact --check : ligne reprise telle quelle, sans écart', checkCompaction({ file }) === 0);
    writeUtf8(file, compacte.split(MARK).join('x').replace('1 extraite(s)', '2 extraite(s)'));
    check('compact --check : ligne modifiée, écart', checkCompaction({ file }) === 1);
    writeUtf8(file, compacte.split(MARK).join('x').replace(`${attendue}\n`, ''));
    check('compact --check : ligne retirée, écart', checkCompaction({ file }) === 1);
    check('compact : bilan des tolérances de la revue repris dans les Leçons de réalisation', compacte.split('\n').includes(bilan) && compacte.indexOf(bilan) > compacte.indexOf('## Leçons de réalisation'));
    writeUtf8(file, compacte.split(MARK).join('x').replace('statut-en-tableau -3', 'statut-en-tableau -4'));
    check('compact --check : bilan des tolérances modifié, écart', checkCompaction({ file }) === 1);
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  } finally {
    console.log = log;
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Reports vers un lot à venir : un edge case non couvert (livraison) ou une ligne de Dette connue (`compact --check`) repris par
 * le lot NN est recopié dans le fichier de ce lot, qui cite le fichier d'origine ; lot clos ou introuvable : pas d'écart.
 */
export function reportsLotCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-reports-lot');
  remove(tmp);
  const dir = path.join(tmp, '.agents', 'feature', 'chantier');
  const lot09 = path.join(dir, 'LOT-09-verifier.md');
  const lotVierge = '# Lot 09\n\n### Vigilances techniques\n\n- Rien.\n';
  const edgeCases = [
    '## Edge cases identifiés (étape 1)',
    '',
    '| # | Edge case | GWT associé | Statut |',
    '|---|---|---|---|',
    '| EC-1 | Vérification à blanc | — | ❌ non couvert (lot 09 à venir) |',
    '| EC-2 | Doublon de location | — | ❌ non couvert (mécanisme commun du lot 06) |',
    '| EC-3 | Email en majuscules | E1 | ✅ couvert (lot 09 sans objet) |',
    '',
  ];
  const feature = [
    '# Essai',
    '',
    '## Progression',
    '',
    '| # | Étape | Agent | Statut | Date |',
    '|---|---|---|---|---|',
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => `| ${i} | Étape | Build | OK 2026-01-02 | 2026-01-02 |`),
    '| 7 | Passage DONE | Build | ⬜ | — |',
    '',
    ...edgeCases,
  ].join('\n');
  const reports = (text, name = '07-essai.md') => checkFeature(text, { name, dir }).problems.filter((p) => p.includes('report vers le lot'));
  const log = console.log;
  try {
    fs.mkdirSync(dir, { recursive: true });
    writeUtf8(lot09, lotVierge);
    writeUtf8(path.join(dir, 'DONE-06-ancien.md'), '# Lot 06\n');
    let r = reports(feature);
    check('livraison : edge case non couvert repris par un lot à venir non recopié, écart', r.length === 1 && r[0].includes('lot 09') && r[0].includes('LOT-09-verifier.md'));
    check('livraison : lot clos cité (lot 06), edge case couvert : pas d\'écart', !r.some((p) => p.includes('lot 06')) && r.length === 1);
    check('livraison : nom de clôture (DONE-07-essai.md) reconnu par son nom sans préfixe', reports(feature, 'DONE-07-essai.md').length === 1);
    check('avant livraison (étape 6 non faite) : pas de contrôle', reports(feature.replace('| 6 | Étape | Build | OK 2026-01-02 |', '| 6 | Étape | Build | ⬜ |')).length === 0);
    writeUtf8(lot09, `${lotVierge}- Depuis le lot 07 (\`DONE-07-essai.md\`) : vérification à blanc.\n`);
    check('livraison : report recopié (le lot cite le fichier d\'origine), pas d\'écart', reports(feature).length === 0);
    writeUtf8(path.join(dir, '09-verifier.md'), lotVierge);
    fs.rmSync(lot09);
    check('livraison : lot en cours de raffinement (préfixe retiré), recopie exigée', reports(feature).length === 1);
    fs.rmSync(path.join(dir, '09-verifier.md'));
    writeUtf8(lot09, lotVierge);

    // compact --check : colonne « Repris par » de la Dette connue
    execFileSync('git', ['init', '-q', tmp], { stdio: 'ignore' });
    const file = path.join(dir, 'DONE-07-essai.md');
    writeUtf8(file, `${feature.replace('| 7 | Passage DONE | Build | ⬜ | — |', '| 7 | Passage DONE | Build | OK 2026-01-03 | 2026-01-03 |')}\n## Résumé métier\n\nLe gestionnaire vérifie.\n`);
    console.log = () => {};
    compactFeature({ file });
    const squelette = fs.readFileSync(file, 'utf8');
    // la ligne vide du Registre a la même forme : seule celle de la Dette connue est remplie
    const dette = squelette.indexOf('## Dette connue');
    const rempli = (repris) =>
      (squelette.slice(0, dette) + squelette.slice(dette).replace(`| ${MARK} | | | |`, `| EC-1 | Vérification à blanc | ${repris} | à faire |`))
        .split(MARK)
        .join('x');
    writeUtf8(file, rempli('lot 09'));
    check('compact --check : dette reprise par un lot à venir non recopiée, écart', checkCompaction({ file }) === 1);
    writeUtf8(lot09, `${lotVierge}- Depuis le lot 07 (\`DONE-07-essai.md\`) : vérification à blanc.\n`);
    check('compact --check : dette recopiée dans le fichier du lot, sans écart', checkCompaction({ file }) === 0);
    writeUtf8(file, rempli('lot 06'));
    check('compact --check : lot déjà clos, avertissement seulement', checkCompaction({ file }) === 0);
    writeUtf8(file, rempli('—'));
    check('compact --check : dette sans lot, sans écart', checkCompaction({ file }) === 0);
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  } finally {
    console.log = log;
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Ligne « Recherches » du plan : absente (fichier antérieur) sans écart ; non remplie ou hors format : écart ;
 * relancée au commit noté (fichiers suivis hors `.agents/` et `tests/`) : nombre juste sans écart, nombre faux : écart.
 */
export function recherchesCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-recherches');
  remove(tmp);
  const g = (...args) => execFileSync('git', ['-C', tmp, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const section = (...lignes) => ({ n: 10, lines: ['', '| Utilitaire | Fichier | Utilisation |', '|---|---|---|', '', ...lignes] });
  try {
    fs.mkdirSync(tmp, { recursive: true });
    g('init', '-q', '-b', 'master');
    writeUtf8(path.join(tmp, 'src/a.php'), "jour('Europe/Paris');\nautre('Europe/Paris');\n");
    writeUtf8(path.join(tmp, 'tests/aTest.php'), "x('Europe/Paris');\n");
    writeUtf8(path.join(tmp, '.agents/notes.md'), 'Europe/Paris\n');
    g('add', '-A');
    g('commit', '-q', '-m', 'base');
    const commit = g('rev-parse', '--short', 'HEAD').trim();
    writeUtf8(path.join(tmp, 'src/b.php'), "jour('Europe/Paris');\n");
    check('ligne absente (fichier antérieur au gabarit) : sans écart', recherchesProblems(section(), tmp).length === 0);
    check('ligne du gabarit non remplie : écart', recherchesProblems(section('Recherches (à `<commit>`) : `<terme>` → <N> ; … (ou `Aucune`)'), tmp).some((p) => /non remplie ou hors format/.test(p)));
    check('Aucune : sans écart', recherchesProblems(section(`Recherches (à \`${commit}\`) : Aucune`), tmp).length === 0);
    check('nombre juste au commit noté (hors tests et .agents, code ajouté depuis ignoré) : sans écart', recherchesProblems(section(`Recherches (à \`${commit}\`) : \`Europe/Paris\` → 2`), tmp).length === 0);
    check('nombre faux : écart', recherchesProblems(section(`Recherches (à \`${commit}\`) : \`Europe/Paris\` → 0`), tmp).some((p) => /0 déclaré, 2 trouvé/.test(p)));
    check('terme absent, déclaré 0 : sans écart', recherchesProblems(section(`Recherches (à \`${commit}\`) : \`introuvable\` → 0`), tmp).length === 0);
    const gabarit = (...lignes) => ({ n: 10, lines: ['', '| Utilitaire ou décision déjà codée | Fichier | Utilisation |', '|---|---|---|', '', ...lignes] });
    check('en-tête du gabarit sans ligne Recherches : écart', recherchesProblems(gabarit(), tmp).some((p) => /absente/.test(p)));
    g('add', '-A');
    g('commit', '-q', '-m', 'suite');
    const produite = ligneRecherches(tmp, ['Europe/Paris', 'introuvable']);
    check('ligne produite par la commande (code ajouté compté, tests et .agents exclus) : au format, reproduite', /→ 3 ; `introuvable` → 0$/.test(produite) && recherchesProblems(gabarit(produite), tmp).length === 0);
    check('commande sans terme : Aucune', /: Aucune$/.test(ligneRecherches(tmp, [])));
    g('checkout', '-q', '-b', 'chantier');
    writeUtf8(path.join(tmp, 'src/c.php'), "jour('Europe/Paris');\n");
    g('add', '-A');
    g('commit', '-q', '-m', 'lot 1');
    const lot1 = g('rev-parse', '--short', 'HEAD').trim();
    check('chantier : le code du lot précédent, sur la branche, est compté (commit courant noté)', ligneRecherches(tmp, ['Europe/Paris']) === `Recherches (à \`${lot1}\`) : \`Europe/Paris\` → 4`);
    check('commit noté introuvable dans ce clone : non relancé, sans écart', recherchesProblems(gabarit('Recherches (à `0000000`) : `Europe/Paris` → 99'), tmp).length === 0);
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Conventions exécutables : étiquettes des règles d'un fichier-rôle déclaré (puces et lignes de tableau), test cité
 * existant, fichier non déclaré ignoré ; sommaire des règles généré depuis les lignes `Règle :` des tests, périmé détecté.
 */
export function conventionsCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-conventions');
  remove(tmp);
  const conv = (regles) => ['# Conventions', '', '> **Règles étiquetées** : chaque règle porte « Gardée par » ou « Non mécanisable ».', '', '## Couches', '', ...regles, ''].join('\n');
  const garde = '`tests/architecture/CoucheTest.ts::verifie_les_couches`';
  try {
    fs.mkdirSync(tmp, { recursive: true });
    execFileSync('git', ['init', '-q', tmp]);
    writeUtf8(path.join(tmp, 'tests/architecture/CoucheTest.ts'), "/**\n * Règle : aucune vue n'interroge la base.\n */\nfunction verifie_les_couches() {}\n");
    const ecrire = (regles) => writeUtf8(path.join(tmp, '.agents/conventions.md'), conv(regles));
    const pbs = () => checkEtiquettes(tmp).flatMap((e) => e.problems);
    ecrire([`- **Vues** : pas de requête. *Gardée par : ${garde}*`, '- **Noms** : clairs. *Non mécanisable : jugement de lecture.*', '', '| Couche | Rôle |', '|---|---|', '| Action | métier. *Non mécanisable : découpage.* |']);
    check('règles étiquetées, test cité existant : sans écart', pbs().length === 0);
    ecrire(['- **Vues** : pas de requête.']);
    check('puce sans étiquette : écart', pbs().some((p) => /règle sans étiquette/.test(p)));
    ecrire(['| Couche | Rôle |', '|---|---|', '| Action | métier. |']);
    check('ligne de tableau sans étiquette : écart', pbs().some((p) => /règle sans étiquette/.test(p)));
    ecrire(['- **Vues** : pas de requête.', '  *Non mécanisable : relu en revue.*']);
    check('étiquette sur une ligne indentée de la puce : admise', pbs().length === 0);
    ecrire(["- **Vues** : pas de requête. *Non mécanisable en l'état : non outillé.*"]);
    check("« Non mécanisable en l'état : » : admise", pbs().length === 0);
    ecrire([`- **Vues** : pas de requête. *Gardée par : ${garde} (chaînes de \`src/\` seulement)*`]);
    check('dossier cité en précision après le test : pas pris pour un test', pbs().length === 0);
    ecrire(['- **Vues** : pas de requête. *Gardée par : `tests/architecture/Absent.ts::x`*']);
    check('test cité introuvable : écart', pbs().some((p) => /test cité introuvable/.test(p)));
    ecrire(['- **Vues** : pas de requête. *Gardée par : `tests/architecture/CoucheTest.ts::absente`*']);
    check('méthode citée non déclarée : écart', pbs().some((p) => /`absente` non déclarée/.test(p)));
    writeUtf8(path.join(tmp, '.agents/conventions.md'), '# Conventions\n\n## Couches\n\n- **Vues** : pas de requête.\n');
    check('fichier-rôle non déclaré : non contrôlé', checkEtiquettes(tmp).length === 0);
    check('sommaire des règles absent : écart', (checkSommaireRegles(tmp) ?? []).some((p) => /absent/.test(p)));
    writeSommaireRegles(tmp);
    check('sommaire généré : à jour, une ligne par règle', (checkSommaireRegles(tmp) ?? ['x']).length === 0 && /- aucune vue n'interroge la base\. `tests\/architecture\/CoucheTest\.ts::verifie_les_couches`/.test(readUtf8(path.join(tmp, '.agents/regles-architecture.md'))));
    writeUtf8(path.join(tmp, 'tests/architecture/CoucheTest.ts'), "/**\n * Règle : aucune vue n'écrit en base.\n */\nfunction verifie_les_couches() {}\n");
    check('règle modifiée dans le test : sommaire périmé, écart', (checkSommaireRegles(tmp) ?? []).some((p) => /pas à jour/.test(p)));
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Tolérances des tests d'architecture : dépôt jetable, branche principale `master` puis branche de travail.
 * Une baisse passe ; une hausse, un fichier toléré nouveau, un JSON illisible sont des écarts ; une règle nouvelle part de sa photo.
 */
export function tolerancesCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-tolerances');
  remove(tmp);
  const g = (...args) => execFileSync('git', ['-C', tmp, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const fichier = 'tests/Feature/Architecture/tolerances/regle.json';
  const ecrire = (rel, obj) => writeUtf8(path.join(tmp, rel), typeof obj === 'string' ? obj : JSON.stringify(obj));
  try {
    fs.mkdirSync(tmp, { recursive: true });
    g('init', '-q', '-b', 'master');
    ecrire(fichier, { 'app/A.php': 2, 'app/B.php': 1 });
    g('add', '-A');
    g('commit', '-q', '-m', 'base');
    g('checkout', '-q', '-b', 'travail');
    check('tolérance inchangée : sans écart, base master', (() => {
      const r = checkTolerances(tmp);
      return r.base === 'master' && r.problems.length === 0;
    })());
    ecrire(fichier, { 'app/A.php': 1 });
    check('tolérance baissée, fichier assaini retiré : sans écart', checkTolerances(tmp).problems.length === 0);
    ecrire(fichier, { 'app/A.php': 3, 'app/B.php': 1 });
    check('tolérance remontée : écart', checkTolerances(tmp).problems.some((p) => /app\/A\.php 2 -> 3/.test(p)));
    ecrire(fichier, { 'app/A.php': 2, 'app/B.php': 1, 'app/C.php': 1 });
    check('fichier toléré nouveau : écart', checkTolerances(tmp).problems.some((p) => /app\/C\.php 0 -> 1/.test(p)));
    ecrire(fichier, { 'app/A.php': 2, 'app/B.php': 1 });
    ecrire('tests/Feature/Architecture/tolerances/nouvelle.json', { 'app/D.php': 5 });
    check('règle nouvelle (absente de la base) : sa photo passe', checkTolerances(tmp).problems.length === 0);
    ecrire(fichier, '{ pas du json');
    check('JSON illisible : écart', checkTolerances(tmp).problems.some((p) => /JSON illisible/.test(p)));
    ecrire(fichier, { 'app/A.php': 2, 'app/B.php': 1 });
    check('base explicite inexistante : rien à comparer', checkTolerances(tmp, 'inexistante').problems.length === 0);

    // Pilotage : ligne « Tolérances » du plan (fichiers tolérés touchés) et bilan de la revue (depuis le départ de la branche)
    ecrire('app/A.php', '<?php\n\nclass A {}\n');
    const abs = (rel) => path.join(tmp, rel);
    check('plan : fichier toléré, règles et nombre de lignes ; fichier non toléré omis', ligneTolerancesPlan(tmp, [abs('app/A.php'), abs('app/Z.php')]) === 'Tolérances : `app/A.php` (3 lignes) : regle 2');
    check('plan : aucun fichier toléré', ligneTolerancesPlan(tmp, [abs('app/Z.php')]) === 'Tolérances : Aucune');
    const depart = g('rev-parse', '--short', 'master').trim();
    check('bilan : règle nouvelle avec sa photo, règle inchangée tue', ligneBilanTolerances(tmp) === `Tolérances (depuis \`${depart}\`, base \`master\`) : nouvelle nouvelle (5)`);
    remove(abs('tests/Feature/Architecture/tolerances/nouvelle.json'));
    ecrire(fichier, { 'app/A.php': 1 });
    check('bilan : baisse comptée sur le disque, non commitée', ligneBilanTolerances(tmp) === `Tolérances (depuis \`${depart}\`, base \`master\`) : regle -2`);
    g('add', '-A');
    g('commit', '-q', '-m', 'travail');
    check('bilan : baisse commitée, départ = merge-base avec master', ligneBilanTolerances(tmp, 'master') === `Tolérances (depuis \`${depart}\`, base \`master\`) : regle -2`);
    ecrire(fichier, { 'app/A.php': 2, 'app/B.php': 1 });
    check('bilan : retour à la photo de départ, inchangées', ligneBilanTolerances(tmp).endsWith(': inchangées'));
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/** Entrée de spec parallèle minimale (en vigueur ou caduque). */
function entree(id, { statut = '✅ en vigueur (validé 2026-01-01)', extra = [], garde = '`FooTest::test_a`' } = {}) {
  return [`### ${id} — règle ${id}`, '', `> **Statut** : ${statut} · **Type** : PRECISE`, ...extra, `> **Mots-clés** : x`, `> **Gardé par** : ${garde}`, '', 'Règle.', ''].join('\n');
}
function spec(rows, entries) {
  return ['# Spec', '', '## Index', '', '| ID | Statut |', '|---|---|', ...rows.map(([id, st]) => `| ${id} | ${st} |`), '', '## Entrées', '', ...entries].join('\n');
}

/**
 * Copies tenues par le kit : posées à l'identique, rétablies si modifiées (jamais en quarantaine), copie périmée signalée ;
 * la copie du contrôle de la spec tourne seule (Node, sans le kit) et applique les renvois réciproques.
 */
export function copiesCases(kitRoot) {
  const failures = [];
  let count = 0;
  const tmp = path.join(os.tmpdir(), 'workflow-kit-copies');
  remove(tmp);
  const t = path.join(tmp, 'projet');
  fs.mkdirSync(t, { recursive: true });
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  try {
    sync({ kitRoot, target: t, stack: 'laravel-livewire', runtimes: ['opencode'], quiet: true });
    const copies = kitCopies(kitRoot, 'laravel-livewire');
    const dests = copies.map((c) => c.dest);
    check('copies communes : contrôles et formats de la spec et de la référence des utilitaires', ['.agents/specs/verifier-spec.mjs', '.agents/specs/ecrire-une-regle.md', '.agents/verifier-utilitaires.mjs', '.agents/ecrire-un-utilitaire.md'].every((d) => dests.includes(d)));
    check('copies du pack : base et règles génériques des tests d\'architecture', ['tests/Feature/Architecture/ArchitectureTestCase.php', 'tests/Feature/Architecture/Kit/StructureTest.php'].every((d) => dests.includes(d)));
    check('pack sans dossier copies/ : copies communes seules', kitCopies(kitRoot, '_blank').length === 4);
    check('base des tests d\'architecture : plus seedée en template (copie tenue par le kit)', !exists(path.join(t, '.agents/templates/tests/architecture/ArchitectureTestCase.php')));
    for (const c of copies) check(`${c.dest} posée à l'identique`, exists(path.join(t, c.dest)) && readUtf8(path.join(t, c.dest)) === readUtf8(c.source));
    check('aucune copie périmée après synchronisation', staleKitCopies(kitRoot, 'laravel-livewire', t).length === 0);
    const copie = path.join(t, '.agents/specs/verifier-spec.mjs');
    writeUtf8(copie, '// modifiée à la main\n');
    check('copie modifiée à la main : signalée périmée', staleKitCopies(kitRoot, 'laravel-livewire', t).some((p) => p.includes('périmée')));
    sync({ kitRoot, target: t, stack: 'laravel-livewire', runtimes: ['opencode'], quiet: true });
    check('copie rétablie par la synchronisation', readUtf8(copie) === readUtf8(path.join(kitRoot, 'lib/verifier-spec.mjs')));
    check('copie jamais mise en quarantaine', !exists(path.join(t, '.agents/doublons/.agents/specs/verifier-spec.mjs')) && !exists(path.join(t, '.agents/doublons/specs/verifier-spec.mjs')));

    // Copies du pack hors .agents/ : test générique modifié à la main, signalé puis rétabli ; ses règles au sommaire
    const generique = path.join(t, 'tests/Feature/Architecture/Kit/StructureTest.php');
    const source = path.join(kitRoot, 'packs/laravel-livewire/copies/tests/Feature/Architecture/Kit/StructureTest.php');
    writeUtf8(generique, readUtf8(source).replace('SEUIL_LIGNES = 400', 'SEUIL_LIGNES = 9000'));
    check('test générique modifié dans le projet : signalé périmé', staleKitCopies(kitRoot, 'laravel-livewire', t).some((p) => p.includes('Kit/StructureTest.php') && p.includes('périmée')));
    sync({ kitRoot, target: t, stack: 'laravel-livewire', runtimes: ['opencode'], quiet: true });
    check('test générique rétabli par la synchronisation, sans quarantaine', readUtf8(generique) === readUtf8(source) && !exists(path.join(t, '.agents/doublons/tests')));
    execFileSync('git', ['init', '-q', t]);
    const regles = reglesDesTests(t).filter((r) => r.fichier === 'tests/Feature/Architecture/Kit/StructureTest.php');
    check('règles génériques au sommaire : une par test, méthode trouvée', regles.length === 7 && regles.every((r) => r.methode?.startsWith('test_')));

    // Contrôle autonome : la copie seule, lancée par Node depuis un dossier sans kit
    const lancer = (texte) => {
      const f = path.join(tmp, 'seul', 'spec-parallele.md');
      writeUtf8(f, texte);
      const seul = path.join(tmp, 'seul', 'verifier-spec.mjs');
      fs.copyFileSync(copie, seul);
      writeUtf8(path.join(tmp, 'seul', 'tests', 'FooTest.php'), '<?php\nclass FooTest { public function test_a(): void {} public function test_e1_debut(): void {} }\n');
      writeUtf8(path.join(tmp, 'seul', 'src', 'ui', 'tests', 'theme.test.ts'), "describe('#resolveTheme', () => { it('garde le thème', () => {}) });\n");
      try {
        return { code: 0, out: execFileSync(process.execPath, [seul], { cwd: path.join(tmp, 'seul'), encoding: 'utf8' }) };
      } catch (e) {
        return { code: e.status, out: `${e.stdout ?? ''}` };
      }
    };
    const rows = [
      ['SP-X-01', '✅ en vigueur (2026-01-01)'],
      ['SP-X-02', '✅ en vigueur (2026-01-01)'],
    ];
    const sansRetour = spec(rows, [entree('SP-X-01'), entree('SP-X-02', { extra: ['> **Amende** : SP-X-01 (partie a)'] })]);
    const r1 = lancer(sansRetour);
    check('renvoi « Amende » sans retour : écart, code 1', r1.code === 1 && /SP-X-01 amendée par SP-X-02/.test(r1.out));
    const avecRetour = spec(rows, [entree('SP-X-01', { extra: ['> **Amendé par** : SP-X-02 (2026-01-02) — partie a'] }), entree('SP-X-02', { extra: ['> **Amende** : SP-X-01 (partie a)'] })]);
    const r2 = lancer(avecRetour);
    check('renvoi réciproque : ok, code 0', r2.code === 0 && /\[ok\]/.test(r2.out));
    const relais = spec(
      [...rows, ['SP-X-03', '⛔ caduc (→ SP-X-02)']],
      [
        entree('SP-X-01', { extra: ['> **Amendé par** : SP-X-02 (2026-01-03) — reprend SP-X-03'] }),
        entree('SP-X-02', { extra: ['> **Remplace** : SP-X-03'] }),
        entree('SP-X-03', { statut: '⛔ caduc (→ SP-X-02) — depuis le 2026-01-03', extra: ['> **Amende** : SP-X-01 (partie a)'] }),
      ],
    );
    check('amendeur caduc relayé par son successeur : ok', lancer(relais).code === 0);

    // 6. Références « Gardé par » : toute techno, test renommé, abréviation, convention feature
    const un = [['SP-X-01', '✅ en vigueur (2026-01-01)']];
    const garde = (g) => lancer(spec(un, [entree('SP-X-01', { garde: g })]));
    check('« Gardé par » PHP et TypeScript (describe « #nom ») : ok', garde('`FooTest::test_a` · `src/ui/tests/theme.test.ts::resolveTheme` · `FooTest::test_e1…`').code === 0);
    const renomme = garde('`FooTest::test_ancien_nom`');
    check('test renommé : écart, code 1', renomme.code === 1 && /test introuvable dans FooTest\.php/.test(renomme.out));
    check('fichier de test introuvable : écart', /fichier introuvable/.test(garde('`src/ui/tests/absent.test.ts::x`').out));
    const feature = (g) => lancer(spec(un, [entree('SP-X-01', { garde: g })]).replace('## Index', '- **Gardé par** (convention du projet) : `feature`\n\n## Index'));
    check('convention feature, DONE absent : écart', /fichier de feature introuvable/.test(feature('A1 (`DONE-a1.md`)').out));
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Bloc géré d'AGENTS.md : posé avec le modèle dans un projet neuf, ajouté à un AGENTS.md existant sans toucher au
 * reste, stable d'une synchronisation à l'autre, rétabli s'il est périmé, jamais doublé, signalé par `check-meta`.
 */
export function agentsMdCases(kitRoot) {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-agents-md');
  remove(tmp);
  const run = (t) => sync({ kitRoot, target: t, stack: 'laravel-livewire', runtimes: ['opencode'], quiet: true });
  const occurrences = (text) => text.split(AGENTS_START).length - 1;
  const bloc = agentsMdBlock(kitRoot);
  try {
    const neuf = path.join(tmp, 'neuf');
    fs.mkdirSync(neuf, { recursive: true });
    run(neuf);
    const posé = readUtf8(path.join(neuf, 'AGENTS.md'));
    check('projet neuf : modèle posé et bloc présent une fois', posé.startsWith(readUtf8(path.join(kitRoot, 'project/AGENTS.md')).trimEnd()) && occurrences(posé) === 1 && posé.includes(bloc));
    check('projet neuf : check-meta sans écart', staleAgentsMdBlock(kitRoot, neuf).length === 0);
    run(neuf);
    check('deuxième synchronisation : AGENTS.md inchangé', readUtf8(path.join(neuf, 'AGENTS.md')) === posé);

    const ancien = path.join(tmp, 'ancien');
    const propre = '# Projet existant\r\n\r\nContenu écrit par l\'équipe.\r\n';
    writeUtf8(path.join(ancien, 'AGENTS.md'), propre);
    check('AGENTS.md existant sans bloc : signalé', staleAgentsMdBlock(kitRoot, ancien).some((p) => p.includes('absent')));
    run(ancien);
    const complété = readUtf8(path.join(ancien, 'AGENTS.md'));
    check('AGENTS.md existant : contenu du projet gardé, bloc ajouté une fois', complété.startsWith(propre.trimEnd()) && occurrences(complété) === 1);
    check('AGENTS.md existant en CRLF : bloc en CRLF', !/[^\r]\n/.test(complété));

    const périmé = complété.replace(/Hors d'une étape de feature/, 'Ancienne règle');
    writeUtf8(path.join(ancien, 'AGENTS.md'), périmé);
    check('bloc modifié à la main : signalé périmé', staleAgentsMdBlock(kitRoot, ancien).some((p) => p.includes('périmé')));
    run(ancien);
    check('bloc périmé : rétabli sur place, sans doublon', readUtf8(path.join(ancien, 'AGENTS.md')) === complété);

    const lien = path.join(tmp, 'lien');
    const cible = path.join(tmp, 'cible.md');
    writeUtf8(cible, '# Cible\n');
    fs.mkdirSync(lien, { recursive: true });
    fs.symlinkSync(cible, path.join(lien, 'AGENTS.md'), 'file');
    run(lien);
    check('AGENTS.md lien : cible jamais modifiée', readUtf8(cible) === '# Cible\n');
  } catch (e) {
    // Lien symbolique de fichier refusé (Windows sans mode développeur) : le cas du lien est sauté, les autres restent.
    if (e.code !== 'EPERM') failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Dérive : dépôt git jetable, deux auteurs. Seuls les commits de l'autre auteur, postérieurs à la règle et à votre
 * dernier passage, sont listés ; une règle mise à jour ensuite n'est plus listée ; convention `feature` : partie règles sans objet.
 */
export function deriveCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-derive');
  remove(tmp);
  const root = path.join(tmp, 'depot');
  try {
    fs.mkdirSync(root, { recursive: true });
    const g = (...args) => execFileSync('git', ['-C', root, ...args], { stdio: 'pipe', encoding: 'utf8' });
    const commit = (email, msg) => {
      g('add', '-A');
      g('-c', `user.name=${email.split('@')[0]}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', msg);
      return g('rev-parse', 'HEAD').trim();
    };
    g('init', '-q');
    const S = '.agents/specs/spec-parallele.md';
    const rows = [
      ['SP-X-01', '✅ en vigueur (2026-01-01)'],
      ['SP-X-02', '✅ en vigueur (2026-01-01)'],
      ['SP-Y-01', '✅ en vigueur (2026-01-01)'],
    ];
    const base = [entree('SP-X-01', { garde: '`FooTest::test_a`' }), entree('SP-X-02', { garde: '`BarTest`' }), entree('SP-Y-01', { garde: '`FooTest`' })];
    writeUtf8(path.join(root, S), spec(rows, base));
    writeUtf8(path.join(root, 'tests/FooTest.php'), 'a\n');
    writeUtf8(path.join(root, 'tests/BarTest.php'), 'b\n');
    writeUtf8(path.join(root, 'src/app.php'), '1\n');
    commit('moi@x', 'init');
    writeUtf8(path.join(root, 'tests/FooTest.php'), 'a2\n');
    const autre = commit('autre@x', 'change Foo');
    const moi = ['moi@x'];

    let r = derive({ root, regles: ['SP-X'], auteurs: moi });
    check('test garant modifié par un autre : commit listé', r.commits.length === 1 && r.commits[0].hash === autre);
    check('règles listées : celles du test modifié, dans la sélection', r.commits[0] && [...r.commits[0].tests.values()].flatMap((s) => [...s]).join() === 'SP-X-01');

    writeUtf8(path.join(root, S), spec(rows, [entree('SP-X-01', { garde: '`FooTest::test_a`', extra: ['> **Amendé par** : SP-X-02 (2026-01-02) — mis à jour'] }), ...base.slice(1)]));
    commit('moi@x', 'règle mise à jour');
    r = derive({ root, regles: ['SP-X'], auteurs: moi });
    check('règle mise à jour après le commit : plus listée', r.commits.length === 0);

    writeUtf8(path.join(root, 'src/app.php'), '2\n');
    writeUtf8(path.join(root, 'src/autre.php'), 'x\n');
    const autre2 = commit('autre@x', 'change app');
    r = derive({ root, fichiers: ['src/app.php', 'src/autre.php'], auteurs: moi });
    check('fichier modifié par un autre depuis votre dernier commit : listé', r.commits.length === 1 && r.commits[0].hash === autre2);
    check('fichier jamais modifié par vous : non examiné', r.nonExamines.join() === 'src/autre.php');
    r = derive({ root, fichiers: ['src/app.php:12', 'src/app.php:3-8'], auteurs: moi });
    check('fichier:ligne de l\'explorateur : ligne retirée, examiné une fois', r.commits.length === 1 && r.commits[0].hash === autre2 && r.fichiers === 1);
    check('préfixe « SP » : toutes les règles', derive({ root, regles: ['SP'], auteurs: moi }).regles === 3);
    check('vos propres commits jamais listés', derive({ root, fichiers: ['src/app.php'], auteurs: ['autre@x'] }).commits.length === 0);

    writeUtf8(path.join(root, S), spec(rows, base).replace(/`FooTest::test_a`|`BarTest`|`FooTest`/g, 'A1 (`DONE-a.md`)'));
    commit('moi@x', 'convention feature');
    r = derive({ root, regles: ['SP-X'], auteurs: moi });
    check('convention feature : partie règles sans objet', r.convention === 'feature' && r.commits.length === 0);
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Clôture d'une branche de recette : refus qui ne suppriment rien (autre préfixe, worktree non propre, commits non
 * poussés, lancée depuis le worktree, branche extraite dans le checkout principal, branche introuvable), simulation,
 * clôture complète (démontage lancé dans le worktree, worktree, branche locale et distante), lien du worktree vers le
 * checkout principal jamais suivi, branche sans worktree.
 */
export function cloturerCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-cloturer');
  remove(tmp);
  const origin = path.join(tmp, 'origin.git');
  const main = path.join(tmp, 'main');
  const wt = path.join(tmp, 'wt');
  const quiet = { log: () => {}, error: () => {} };
  const g = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { stdio: 'pipe', encoding: 'utf8' }).trim();
  const id = ['-c', 'user.name=verify', '-c', 'user.email=verify@localhost'];
  const has = (ref) => {
    try {
      g(main, 'rev-parse', '--verify', '--quiet', ref);
      return true;
    } catch {
      return false;
    }
  };
  const onRemote = (b) => g(main, 'ls-remote', '--heads', 'origin', `refs/heads/${b}`) !== '';
  try {
    fs.mkdirSync(tmp, { recursive: true });
    execFileSync('git', ['init', '-q', '--bare', origin], { stdio: 'pipe' });
    fs.mkdirSync(main);
    g(main, 'init', '-q');
    writeUtf8(path.join(main, '.gitignore'), 'workflow-kit\n');
    writeUtf8(path.join(main, 'README.md'), 'demo\n');
    writeUtf8(path.join(main, 'workflow-kit/core/index.md'), 'kit\n');
    g(main, 'add', '.');
    g(main, ...id, 'commit', '-q', '-m', 'init');
    g(main, 'remote', 'add', 'origin', origin);
    g(main, 'worktree', 'add', '-q', '-b', 'recette/demo', wt);
    fs.symlinkSync(path.join(main, 'workflow-kit'), path.join(wt, 'workflow-kit'), process.platform === 'win32' ? 'junction' : 'dir');
    writeUtf8(path.join(wt, 'RECETTE.md'), 'fiche\n');
    g(wt, 'add', 'RECETTE.md');
    g(wt, ...id, 'commit', '-q', '-m', 'fiche');

    const intact = () => exists(wt) && has('refs/heads/recette/demo');
    check('autre préfixe que recette/ : refusé', cloturerRecette({ target: main, branche: 'feat/demo', log: quiet }) === 1 && intact());
    check('jamais poussée : refusée, rien supprimé', cloturerRecette({ target: main, branche: 'demo', log: quiet }) === 1 && intact());
    g(wt, 'push', '-q', '-u', 'origin', 'recette/demo');
    writeUtf8(path.join(wt, 'RECETTE.md'), 'fiche modifiée\n');
    check('worktree non propre : refusé, rien supprimé', cloturerRecette({ target: main, branche: 'demo', log: quiet }) === 1 && intact());
    g(wt, ...id, 'commit', '-q', '-am', 'constats');
    check('commits non poussés : refusés, rien supprimé', cloturerRecette({ target: main, branche: 'demo', log: quiet }) === 1 && intact());
    g(wt, 'push', '-q');
    check('lancée depuis le worktree à retirer : refusée', cloturerRecette({ target: wt, branche: 'demo', log: quiet }) === 1 && intact());
    check('simulation : rien supprimé', cloturerRecette({ target: main, branche: 'recette/demo', dryRun: true, log: quiet }) === 0 && intact() && onRemote('recette/demo'));
    check('branche introuvable : refusée', cloturerRecette({ target: main, branche: 'absente', log: quiet }) === 1);

    const marque = path.join(tmp, 'demontage.txt');
    const teardown = `node -e "require('fs').writeFileSync('${marque.split(path.sep).join('/')}', process.cwd())"`;
    const code = cloturerRecette({ target: main, branche: 'demo', teardown, log: quiet });
    check('clôture complète : code 0', code === 0);
    check('démontage lancé dans le worktree', exists(marque) && path.resolve(readUtf8(marque)).toLowerCase() === path.resolve(wt).toLowerCase());
    const forme = (p) => p.split(path.sep).join('/').toLowerCase();
    check('worktree retiré (dossier et jonction du kit compris)', !exists(wt) && !forme(g(main, 'worktree', 'list')).includes(forme(wt)));
    check('kit du checkout principal intact (lien du worktree non suivi)', exists(path.join(main, 'workflow-kit/core/index.md')));
    check('branche locale supprimée', !has('refs/heads/recette/demo'));
    check('branche distante supprimée', !onRemote('recette/demo'));

    g(main, ...id, 'checkout', '-q', '-b', 'recette/principal');
    g(main, 'push', '-q', '-u', 'origin', 'recette/principal');
    check('branche extraite dans le checkout principal : refusée', cloturerRecette({ target: main, branche: 'principal', log: quiet }) === 1 && has('refs/heads/recette/principal'));
    g(main, 'checkout', '-q', '-');
    check('branche sans worktree : locale et distante supprimées', cloturerRecette({ target: main, branche: 'principal', log: quiet }) === 0 && !has('refs/heads/recette/principal') && !onRemote('recette/principal'));
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/** Référence des utilitaires minimale au format : deux entrées (deux technos), règle citée. */
function reference({ format = true, body = null } = {}) {
  const head = ['# Référence', '', '> Méthodes réutilisables.', ...(format ? ['> **Format** : `.agents/ecrire-un-utilitaire.md`'] : []), ''];
  const entries = body ?? [
    '## Outils',
    '',
    '### `Calcul`',
    '- **Fichier** : `src/Outils/Calcul.php`',
    '- **Rôle** : calculs de montants.',
    '- **Méthodes** :',
    '  - `arrondir(float $x): float` : arrondi au centime.',
    '  - `TAUX` : constante, sans parenthèses.',
    '- **Utilisé par** : `Facturier`',
    '- **Référence** : `SP-X-01`',
    '',
    '---',
    '',
    '## Interface',
    '',
    '### `formatDate`',
    '- **Fichier** : `src/ui/format.ts`',
    "- **Rôle** : format d'affichage des dates.",
    '- **Méthodes** :',
    '  - `formatDate(d: Date): string` : jour, mois, année ; les durées passent par `Calcul::arrondir()`.',
    '',
  ];
  return [...head, '---', '', ...entries].join('\n');
}

/**
 * Référence des utilitaires (`.agents/ecrire-un-utilitaire.md`) : format déclaré ou non, titres, champs,
 * méthodes citées déclarées dans le code (toute techno), règles citées, style, sommaire à jour ; la copie tourne seule (Node, sans le kit).
 */
export function utilitairesCases(kitRoot) {
  const failures = [];
  let count = 0;
  const tmp = path.join(os.tmpdir(), 'workflow-kit-utilitaires');
  remove(tmp);
  const t = path.join(tmp, 'projet');
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  try {
    fs.mkdirSync(t, { recursive: true });
    sync({ kitRoot, target: t, stack: 'laravel-livewire', runtimes: ['opencode'], quiet: true });
    writeUtf8(path.join(t, 'src/Outils/Calcul.php'), '<?php\nclass Calcul {\n    const TAUX = 1;\n    public static function arrondir(float $x): float { return round($x, 2); }\n}\n');
    writeUtf8(path.join(t, 'src/ui/format.ts'), "export function formatDate(d: Date): string {\n  return '';\n}\n");
    writeUtf8(path.join(t, '.agents/specs/spec-parallele.md'), '# Spec\n\n## Entrées\n\n### SP-X-01 — règle\n');
    const ref = path.join(t, '.agents/reference-utilitaires.md');
    const som = path.join(t, '.agents/reference-utilitaires-sommaire.md');
    // Le sommaire suit la référence, sauf `sommaire` explicite (texte, ou null pour l'absence)
    const run = (text, sommaire) => {
      writeUtf8(ref, text);
      if (sommaire === null) remove(som);
      else writeUtf8(som, sommaire ?? buildSommaire(text));
      return checkUtilitairesFile(ref, { root: t });
    };
    const has = (r, re) => r.declared && r.problems.some((p) => re.test(p));

    const seed = checkUtilitairesFile(ref, { root: t });
    check('référence posée par le kit : format déclaré, sans écart', seed?.declared === true && seed.problems.length === 0);
    const ok = run(reference());
    check('référence au format (deux technos, règle citée, renvoi Nom::methode) : sans écart', ok.declared && ok.problems.length === 0);
    check('format non déclaré : contrôle non appliqué', run(reference({ format: false })).declared === false);
    const sansDomaine = run(
      ['# R', '', '> **Format** : `.agents/ecrire-un-utilitaire.md`', '', '---', '', '### `Calcul`', '- **Fichier** : `src/Outils/Calcul.php`', '- **Rôle** : calculs.', ''].join('\n'),
    );
    check('entrée sans titre de domaine : contrôlée', sansDomaine.declared && sansDomaine.problems.length === 0);
    check('méthode supprimée du code : écart', has(run(reference().replace('arrondir(float $x)', 'tronquer(float $x)')), /méthode `tronquer` non déclarée/));
    check('renvoi Nom::methode() vers une méthode absente : écart', has(run(reference().replace('`Calcul::arrondir()`', '`Calcul::absente()`')), /Calcul::absente\(\)` non déclarée/));
    check('entrée en double : écart', has(run(reference() + '\n### `Calcul`\n- **Fichier** : `src/Outils/Calcul.php`\n- **Rôle** : doublon.\n'), /Calcul` » en double/));
    check('champ Rôle absent : écart', has(run(reference().replace('- **Rôle** : calculs de montants.\n', '')), /sans ligne `\*\*Rôle\*\*`/));
    check('fichier cité avec une autre casse : écart', has(run(reference().replace('src/Outils/Calcul.php', 'src/outils/Calcul.php')), /autre casse/));
    check('règle citée absente de la spec : écart', has(run(reference().replace('SP-X-01', 'SP-X-99')), /SP-X-99 cité, absent de la spec parallèle/));
    check('numéro de ligne : écart', has(run(reference().replace('arrondi au centime.', 'arrondi au centime (l.12).')), /numéro de ligne/));
    check('date et accord : écarts', has(run(reference().replace('arrondi au centime.', 'arrondi (ajouté le 2026-01-01, accord utilisateur).')), /date/) && has(run(reference().replace('arrondi au centime.', 'arrondi, accord utilisateur.')), /accord utilisateur/));
    check('Rôle de plus de 120 caractères : écart', has(run(reference().replace('calculs de montants.', `calculs ${'x'.repeat(120)}.`)), /Rôle de « `Calcul` » : \d+ caractères \(120 au plus/));
    const sommaire = buildSommaire(reference());
    check('sommaire : une ligne par entrée, sous son domaine', /## Outils\n\n- `Calcul` : calculs de montants\.\n\n## Interface\n\n- `formatDate` : format d'affichage des dates\./.test(sommaire));
    check('sommaire pas à jour : écart', has(run(reference().replace('calculs de montants.', 'calculs des montants.'), sommaire), /sommaire\.md pas à jour/));
    check('sommaire absent : écart', has(run(reference(), null), /sommaire\.md absent/));
    check('sommaire en CRLF : à jour', run(reference(), sommaire.replace(/\n/g, '\r\n')).problems.length === 0);
    check('ligne trop longue : écart', has(run(reference().replace('arrondi au centime.', `arrondi ${'x'.repeat(320)}.`)), /caractères \(300 au plus\)/));
    // Format fermé : champs de la liste, une fois, dans l'ordre ; aucune ligne hors gabarit
    const apresUtilise = (ligne) => reference().replace('- **Utilisé par** : `Facturier`', `- **Utilisé par** : \`Facturier\`\n${ligne}`);
    check('format fermé : champ hors liste (Piège) : écart', has(run(apresUtilise('- **Piège** : effet de bord.')), /champ « Piège » hors du format/));
    check('format fermé : champ hors liste (Ne pas réécrire) : écart', has(run(apresUtilise('- **Ne pas réécrire** : seul arrondi.')), /champ « Ne pas réécrire » hors du format/));
    check("format fermé : champ hors d'ordre : écart", has(run(apresUtilise('- **Type** : outil')), /champ « Type » hors d'ordre/));
    check('format fermé : champ en double : écart', has(run(apresUtilise('- **Utilisé par** : `Autre`')), /champ « Utilisé par » en double/));
    check('format fermé : ligne hors gabarit : écart', has(run(apresUtilise('Texte libre sous l’entrée.')), /ligne hors gabarit dans l'entrée « `Calcul` »/));
    check('format fermé : variantes Fichiers et sans accent admises', run(reference().replace('- **Fichier** :', '- **Fichiers** :').replace('- **Rôle** : calculs', '- **Role** : calculs')).problems.length === 0);

    // Contrôle autonome : la copie seule, lancée par Node depuis le projet, sans le kit
    const copie = path.join(t, '.agents/verifier-utilitaires.mjs');
    const lancer = (text, args = []) => {
      writeUtf8(ref, text);
      try {
        return { code: 0, out: execFileSync(process.execPath, [copie, ...args], { cwd: t, encoding: 'utf8' }) };
      } catch (e) {
        return { code: e.status, out: `${e.stdout ?? ''}` };
      }
    };
    const seule = lancer(reference());
    check('copie autonome, référence au format : ok, code 0', seule.code === 0 && /\[ok\]/.test(seule.out));
    const fausse = lancer(reference().replace('arrondir(float $x)', 'tronquer(float $x)'));
    check('copie autonome, méthode absente : écart, code 1', fausse.code === 1 && /tronquer/.test(fausse.out));
    remove(som);
    const regen = lancer(reference().replace('calculs de montants.', 'calculs régénérés.'), ['--sommaire']);
    check('copie autonome, --sommaire : sommaire régénéré, ok', regen.code === 0 && /régénéré/.test(regen.out) && fs.readFileSync(som, 'utf8').includes('calculs régénérés.'));
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Backlog : création depuis le gabarit, numéros jamais réutilisés, valeurs fermées, positions (rang, après,
 * parking), une seule carte en cours, tirage d'une carte prête seulement, lien par l'en-tête « > Carte », livraison
 * explicite et rattrapage à l'écriture suivante, retrait refusé pour une feature en cours, contrôle (cadre, parking,
 * question, référence morte), format stable (écriture puis relecture identiques).
 */
export function backlogCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const refuse = (label, fn) => {
    try {
      fn();
      check(label, false);
    } catch {
      check(label, true);
    }
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-backlog');
  remove(tmp);
  const root = path.join(tmp, 'projet');
  const RM = path.join(root, backlog.BACKLOG);
  const carte = (o) => ({ titre: 'T', activite: 'A', classe: 'standard', etat: 'prêt', source: 'S', ...o });
  const lire = () => backlog.parseBacklog(readUtf8(RM));
  const ids = () => lire().cartes.map((c) => c.id).join();
  try {
    fs.mkdirSync(path.join(root, '.agents', 'feature', 'x'), { recursive: true });
    check('check sans backlog : ok', backlog.check(root).code === 0);
    backlog.ajouter(root, carte({ titre: 'Un' }));
    check('première carte : fichier créé depuis le gabarit, C-001', exists(RM) && ids() === 'C-001');
    check('cadre du gabarit non rempli : check KO', backlog.check(root).code === 1);
    writeUtf8(RM, readUtf8(RM).replace(/<[^>]+>/g, 'x'));
    check('cadre rempli : check ok', backlog.check(root).code === 0);
    backlog.ajouter(root, carte({ titre: 'Deux', rang: '1' }));
    backlog.ajouter(root, carte({ titre: 'Trois', apres: 'C-002' }));
    refuse('« bloqué » sans « Bloqué par » refusé', () => backlog.ajouter(root, carte({ etat: 'bloque', parking: true })));
    backlog.ajouter(root, carte({ titre: 'Quatre', etat: 'bloque', parking: true, 'bloque-par': 'un tiers' }));
    check('rang 1 et --apres : ordre C-002, C-003, C-001', ids() === 'C-002,C-003,C-001');
    check('--parking : carte au parking', lire().parking.map((c) => c.id).join() === 'C-004');
    check('alias sans accent normalisé (bloque → bloqué), « Bloqué par » écrit', lire().parking[0].champs['État'] === 'bloqué' && lire().parking[0].champs['Bloqué par'] === 'un tiers');
    refuse('« Bloqué par » sur une carte prête refusé', () => backlog.ajouter(root, carte({ 'bloque-par': 'x' })));
    refuse('classe hors liste refusée', () => backlog.ajouter(root, carte({ classe: 'haute' })));
    refuse('naître « en cours » refusé', () => backlog.ajouter(root, carte({ etat: 'en cours' })));
    refuse('« à éclaircir » sans question refusé', () => backlog.ajouter(root, carte({ etat: 'à éclaircir' })));
    refuse('parking non bloqué refusé', () => backlog.ajouter(root, carte({ parking: true })));
    refuse('deux positions à la fois refusées', () => backlog.ajouter(root, carte({ rang: '1', parking: true })));
    check('écriture puis relecture : format stable', backlog.serialiserBacklog(lire()) === readUtf8(RM));

    backlog.maj(root, 'C-003', { etat: 'à éclaircir', question: ['Q ?'] });
    refuse('tirer une carte « à éclaircir » refusé', () => backlog.tirer(root, 'C-003'));
    backlog.maj(root, 'C-003', { etat: 'prêt', 'sans-questions': true, decision: ['D (nous, 2026-01-01)'], posee: '2026-01-01' });
    check('maj : questions retirées, décision et date ajoutées', (() => { const c = lire().cartes.find((x) => x.id === 'C-003'); return !c.questions.length && c.decisions.length === 1 && c.champs['Posée'] === '2026-01-01'; })());
    backlog.tirer(root, 'C-003');
    refuse('deuxième carte refusée tant que la première est en raffinement', () => backlog.tirer(root, 'C-002'));
    const prog = (l1) => `# Trois\n\n> Date : 2026-01-01\n> Carte : C-003\n\n## Progression\n\n| # | Étape | Agent | Statut | Date |\n|---|---|---|---|---|\n| 0 | Compréhension | raffineur | OK 2026-01-01 | — |\n| 1 | GWT + challenge | raffineur | ${l1} | — |\n\n## Registre des décisions\n`;
    writeUtf8(path.join(root, '.agents', 'feature', 'x', '03-trois.md'), prog('🔄'));
    refuse('première en raffinement (ligne 1 en cours) : deuxième refusée', () => backlog.tirer(root, 'C-002'));
    writeUtf8(path.join(root, '.agents', 'feature', 'x', '03-trois.md'), prog('OK 2026-01-02'));
    check('première en réalisation : chevauchement, deuxième tirée', (() => { try { return backlog.tirer(root, 'C-002').includes('chevauchement'); } catch { return false; } })());
    check('deux en cours dont une en réalisation : check ok', backlog.check(root).code === 0);
    refuse('troisième carte en cours refusée', () => backlog.tirer(root, 'C-001'));
    writeUtf8(path.join(root, '.agents', 'feature', 'x', '03-trois.md'), prog('🔁'));
    check('deux en cours, aucune en réalisation (backtrack) : check KO', backlog.check(root).code === 1);
    remove(path.join(root, '.agents', 'feature', 'x', '03-trois.md'));
    backlog.maj(root, 'C-002', { etat: 'prêt' });
    refuse('tirer au parking refusé', () => backlog.tirer(root, 'C-004'));

    const feat = path.join(root, '.agents', 'feature', 'x', '03-trois.md');
    writeUtf8(feat, '# Trois\n\n> Date : 2026-01-01\n> Carte : C-003\n');
    check('feature en cours qui cite sa carte : check ok', backlog.check(root).code === 0);
    refuse('retirer une carte citée par une feature en cours refusé', () => backlog.retirer(root, 'C-003'));
    const done = path.join(root, '.agents', 'feature', 'x', 'DONE-03-trois.md');
    fs.renameSync(feat, done);
    check('feature livrée, carte encore là : check KO', backlog.check(root).code === 1);
    backlog.livrer(root, path.relative(root, done));
    check('livrer : carte citée en en-tête retirée', !ids().includes('C-003'));
    backlog.ajouter(root, carte({ titre: 'Cinq' }));
    check('numéro d\'une carte livrée jamais réutilisé (C-005)', ids().includes('C-005') && !ids().includes('C-003'));

    backlog.tirer(root, 'C-002');
    writeUtf8(path.join(root, '.agents', 'feature', 'x', 'ABANDON-deux.md'), '# Deux\n\n> Carte : C-002\n');
    backlog.ajouter(root, carte({ titre: 'Six' }));
    check('rattrapage : carte citée par un ABANDON- retirée à l\'écriture suivante', !ids().includes('C-002'));
    writeUtf8(path.join(root, '.agents', 'feature', 'x', 'orpheline.md'), '# O\n\n> Carte : C-099\n');
    check('feature qui cite une carte absente : check KO', backlog.check(root).code === 1);
    remove(path.join(root, '.agents', 'feature', 'x', 'orpheline.md'));
    backlog.retirer(root, 'C-006');
    check('retirer une carte jamais tirée', !ids().includes('C-006'));
    const SPEC = path.join(root, '.agents', 'specs', 'spec-parallele.md');
    const entree = (id, statut, garde) => `### ${id} : R\n\n> **Statut** : ${statut}\n> **Gardé par** : ${garde}\n\nRègle.\n`;
    writeUtf8(SPEC, `# Spec\n\n${entree('SP-X-01', 'en vigueur (validé 2026-01-01)', '— (feature à venir)')}\n${entree('SP-X-02', 'caduc (2026-01-02)', '— (feature à venir)')}\n${entree('SP-X-03', 'en vigueur (validé 2026-01-01)', '`FooTest`')}`);
    check('règle en attente sans suivi : check KO, une seule (caduque et gardée ignorées)', (() => { const r = backlog.check(root); return r.code === 1 && (r.out.match(/SP-X-0/g) || []).length === 1 && r.out.includes('SP-X-01'); })());
    backlog.ajouter(root, carte({ titre: 'Sept', decision: ['implémente SP-X-01 (nous, 2026-01-03)'] }));
    check('règle citée par une carte : suivie', backlog.check(root).code === 0);
    backlog.retirer(root, 'C-007');
    writeUtf8(path.join(root, '.agents', 'feature', 'x', 'LOT-01-r.md'), '# R\n\n> Lot : 01 — R · dépend de : —\n\n## Périmètre du lot\n\n- SP-X-01\n');
    check('règle citée par un lot sans carte : non suivie', backlog.check(root).code === 1);
    backlog.ajouter(root, carte({ titre: 'Lot R' }));
    writeUtf8(path.join(root, '.agents', 'feature', 'x', 'LOT-01-r.md'), '# R\n\n> Lot : 01 — R · dépend de : —\n> Carte : C-008\n\n## Périmètre du lot\n\n- SP-X-01\n');
    check('règle citée par un lot dont la carte est vivante : suivie', backlog.check(root).code === 0);
    // thèmes et dépendances
    remove(SPEC);
    refuse('thème non déclaré refusé', () => backlog.ajouter(root, carte({ titre: 'T1', theme: 'Inconnu' })));
    refuse('thème sans objectif refusé', () => backlog.themeAjouter(root, 'Groupe', ''));
    backlog.themeAjouter(root, 'Groupe', 'regrouper les cartes');
    refuse('thème déclaré deux fois refusé', () => backlog.themeAjouter(root, 'Groupe', 'x'));
    backlog.ajouter(root, carte({ titre: 'Base', theme: 'Groupe' }));
    const base = lire().cartes.at(-1).id;
    backlog.ajouter(root, carte({ titre: 'Suite', theme: 'Groupe', depend: [base] }));
    const suite = lire().cartes.at(-1).id;
    check('thème et dépendance écrits, check ok', (() => { const c = lire().cartes.at(-1); return c.champs['Thème'] === 'Groupe' && c.champs['Dépend de'] === base && backlog.check(root).code === 0; })());
    check('écriture puis relecture stable avec thèmes', backlog.serialiserBacklog(lire()) === readUtf8(RM));
    check('show --theme : les deux cartes du thème', (() => { const o = backlog.show(root, null, { theme: 'Groupe' }); return o.includes(base) && o.includes(suite); })());
    refuse('placer une carte avant sa dépendance refusé', () => backlog.maj(root, suite, { rang: '1' }));
    refuse('dépendance introuvable refusée', () => backlog.ajouter(root, carte({ depend: ['C-900'] })));
    refuse('dépendance d\'une carte à elle-même refusée', () => backlog.maj(root, base, { depend: [base] }));
    refuse('cycle de dépendances refusé', () => backlog.maj(root, base, { depend: [suite] }));
    refuse('carte dépendant d\'une carte au parking refusée', () => backlog.ajouter(root, carte({ depend: ['C-004'] })));
    refuse('tirer une carte dont la dépendance n\'est pas livrée refusé', () => backlog.tirer(root, suite));
    refuse('retirer une carte dont une autre dépend refusé', () => backlog.retirer(root, base));
    refuse('retirer un thème porté par des cartes refusé', () => backlog.themeRetirer(root, 'Groupe'));
    for (const c of lire().cartes.filter((x) => x.champs['État'] === 'en cours')) writeUtf8(path.join(root, '.agents', 'feature', 'x', `DONE-${c.id}.md`), `# X\n\n> Carte : ${c.id}\n`);
    backlog.tirer(root, base);
    writeUtf8(path.join(root, '.agents', 'feature', 'x', 'DONE-base.md'), `# Base\n\n> Carte : ${base}\n`);
    backlog.livrer(root, '.agents/feature/x/DONE-base.md');
    check('dépendance livrée : la carte suivante se tire', (() => { try { backlog.tirer(root, suite); return true; } catch { return false; } })());
    writeUtf8(path.join(root, '.agents', 'feature', 'x', 'DONE-suite.md'), `# Suite\n\n> Carte : ${suite}\n`);
    const out = backlog.livrer(root, '.agents/feature/x/DONE-suite.md');
    check('dernière carte du thème livrée : thème retiré', !lire().themes.length && out.includes('Groupe'));
    backlog.themeAjouter(root, 'Vide', 'sans carte');
    check('thème déclaré sans carte : check KO', backlog.check(root).code === 1);
    backlog.themeRetirer(root, 'Vide');
    check('thème retiré : check ok', backlog.check(root).code === 0);
    writeUtf8(RM, readUtf8(RM).replace('- Classe : standard', '- Classe : standard\nligne libre'));
    check('ligne hors format : check KO', backlog.check(root).code === 1);

    // parcours, regroupements, fusion (projet séparé)
    const r2 = path.join(tmp, 'parcours');
    fs.mkdirSync(path.join(r2, '.agents', 'feature'), { recursive: true });
    const c2 = (o) => backlog.ajouter(r2, carte({ activite: 'Liste', ...o }));
    c2({ titre: 'Sans parcours' });
    writeUtf8(path.join(r2, backlog.BACKLOG), readUtf8(path.join(r2, backlog.BACKLOG)).replace(/<[^>]+>/g, 'x'));
    check('sans parcours : activité libre, check ok', backlog.check(r2).code === 0);
    refuse('tâche sans parcours déclaré refusée', () => c2({ titre: 'T', tache: 'Consulter' }));
    backlog.parcoursAjouter(r2, 'Liste', ['Consulter · Archiver']);
    backlog.parcoursAjouter(r2, 'Comptes', ['Gérer']);
    check('parcours déclaré : carte sans tâche, check KO', backlog.check(r2).code === 1);
    backlog.maj(r2, 'C-001', { tache: 'Consulter' });
    check('tâche déclarée sous son activité : check ok', backlog.check(r2).code === 0);
    refuse('tâche hors de son activité refusée', () => c2({ titre: 'T', tache: 'Gérer' }));
    refuse('activité non déclarée refusée', () => backlog.ajouter(r2, carte({ activite: 'Autre', tache: 'Consulter' })));
    backlog.themeAjouter(r2, 'Th', 'objectif');
    c2({ titre: 'Colonnes', tache: 'Consulter', question: ['Q colonnes ?'], etat: 'à éclaircir', decision: ['D1'], theme: 'Th' });
    c2({ titre: 'Archiver', tache: 'Archiver', depend: ['C-001'] });
    c2({ titre: 'Suite', tache: 'Archiver', depend: ['C-003'] });
    check('écriture puis relecture stable avec parcours', backlog.serialiserBacklog(backlog.parseBacklog(readUtf8(path.join(r2, backlog.BACKLOG)))) === readUtf8(path.join(r2, backlog.BACKLOG)));
    const g = backlog.regroupements(r2);
    check('regroupement : même activité et même tâche', g.some((x) => x.cartes.join() === 'C-001,C-002') && g.some((x) => x.cartes.join() === 'C-003,C-004'));
    check('regroupement : une dépendance entre tâches différentes n\'est pas un candidat', g.length === 2 && !g.some((x) => x.cartes.join() === 'C-001,C-003'));
    refuse('fusionner deux activités différentes refusé', () => { backlog.ajouter(r2, carte({ activite: 'Comptes', tache: 'Gérer' })); backlog.fusionner(r2, 'C-005', 'C-001'); });
    backlog.fusionner(r2, 'C-002', 'C-001');
    const rf = backlog.parseBacklog(readUtf8(path.join(r2, backlog.BACKLOG)));
    const f1 = rf.cartes.find((x) => x.id === 'C-001');
    check('fusion : source retirée, trace « Fusionnée »', !rf.cartes.some((x) => x.id === 'C-002') && f1.fusions[0].id === 'C-002' && f1.fusions[0].titre === 'Colonnes');
    check('fusion : questions et décisions préfixées, à éclaircir', f1.questions[0] === '[C-002] Q colonnes ?' && f1.decisions[0] === '[C-002] D1' && f1.champs['État'] === 'à éclaircir');
    check('fusion : thème repris, source jointe', f1.champs['Thème'] === 'Th' && f1.champs.Source.includes('[C-002]'));
    backlog.maj(r2, 'C-001', { 'sans-questions': true, etat: 'prêt' });
    backlog.fusionner(r2, 'C-003', 'C-001');
    const f2 = backlog.parseBacklog(readUtf8(path.join(r2, backlog.BACKLOG))).cartes.find((x) => x.id === 'C-001');
    check('fusion d\'une dépendante : pas d\'auto-dépendance, tâche d\'origine tracée', !f2.champs['Dépend de'] && f2.fusions.some((f) => f.id === 'C-003' && f.orig['Tâche'] === 'Archiver') && f2.champs['État'] === 'prêt');
    check('fusion : les dépendantes de la source dépendent de la cible', backlog.parseBacklog(readUtf8(path.join(r2, backlog.BACKLOG))).cartes.find((x) => x.id === 'C-004').champs['Dépend de'] === 'C-001');
    check('après fusions : check ok', backlog.check(r2).code === 0);
    backlog.maj(r2, 'C-001', { 'pour-que': 'valeur posée après la fusion' });
    check('défusion : la valeur de la gardée est signalée à relire', backlog.defusionner(r2, 'C-003', 'C-001').includes('[!] à relire : la valeur de C-001'));
    backlog.fusionner(r2, 'C-003', 'C-001');
    refuse('retirer une tâche portée refusé', () => backlog.parcoursRetirer(r2, 'Liste', 'Consulter'));
    // défusion, renumérotation, Pour que (projet séparé)
    const r3 = path.join(tmp, 'defusion');
    fs.mkdirSync(path.join(r3, '.agents', 'feature'), { recursive: true });
    const RM3 = path.join(r3, backlog.BACKLOG);
    backlog.ajouter(r3, carte({ titre: 'Gardée', decision: ['DG'] }));
    writeUtf8(RM3, readUtf8(RM3).replace(/<[^>]+>/g, 'x'));
    backlog.themeAjouter(r3, 'Th3', 'o');
    backlog.ajouter(r3, carte({ titre: 'Base' }));
    backlog.ajouter(r3, carte({ titre: 'Absorbée', classe: 'urgent', etat: 'à éclaircir', question: ['QA'], decision: ['DA'], theme: 'Th3', depend: ['C-002'], 'pour-que': 'gagner du temps' }));
    backlog.ajouter(r3, carte({ titre: 'Dépendante', depend: ['C-003'] }));
    check('Pour que écrit et relu', backlog.parseBacklog(readUtf8(RM3)).cartes.find((x) => x.id === 'C-003').champs['Pour que'] === 'gagner du temps');
    const bloc = (id) => { const c = backlog.parseBacklog(readUtf8(RM3)).cartes.find((x) => x.id === id); return c ? backlog.serialiserCarteTexte(c) : null; };
    const avant = { g: bloc('C-001'), a: bloc('C-003'), d: bloc('C-004') };
    backlog.maj(r3, 'C-001', { rang: '3' });
    const avantRang = { g: bloc('C-001') };
    backlog.fusionner(r3, 'C-003', 'C-001', { titre: 'Gardée et absorbée' });
    const fu = backlog.parseBacklog(readUtf8(RM3)).cartes.find((x) => x.id === 'C-001');
    check('fusion : titre réécrit, classe urgente, thème, à éclaircir, trace complète', fu.titre === 'Gardée et absorbée' && fu.champs.Classe === 'urgent' && fu.champs['Thème'] === 'Th3' && fu.champs['État'] === 'à éclaircir' && fu.fusions[0].avant.Titre === 'Gardée' && fu.fusions[0].orig['Pour que'] === 'gagner du temps');
    check('fusion : la dépendante reportée sur la gardée', bloc('C-004').includes('Dépend de : C-001'));
    check('fusion : relecture stable avec la trace', backlog.serialiserBacklog(backlog.parseBacklog(readUtf8(RM3))) === readUtf8(RM3));
    const lg = bloc('C-001').split('\n');
    const derniereDecision = lg.map((l) => l.startsWith('- Décision : ')).lastIndexOf(true);
    check('fusion : « Fusionnée » avant les décisions, trace en fin de carte', lg.findIndex((l) => l.startsWith('- Fusionnée : ')) < derniereDecision && lg.slice(derniereDecision + 1).length > 0 && lg.slice(derniereDecision + 1).every((l) => /^- (Avant )?\[C-003\] /.test(l)));
    check('fusion : dépendance d\'origine lisible', lg.includes('- [C-003] C-004 dépendait de : C-003'));
    writeUtf8(RM3, readUtf8(RM3).replace('- [C-003] C-004 dépendait de : C-003', '- [C-003] Dépendante C-004 : C-003'));
    check('ancien libellé « Dépendante » relu, réécrit au nouveau', backlog.serialiserBacklog(backlog.parseBacklog(readUtf8(RM3))).includes('- [C-003] C-004 dépendait de : C-003') && backlog.check(r3).code === 0);
    check('show rappelle la défusion', backlog.show(r3, 'C-001').includes('defusionner C-003 --de C-001'));
    refuse('absorber une carte déjà fusionnée refusé', () => { backlog.ajouter(r3, carte({ titre: 'Autre' })); backlog.fusionner(r3, 'C-001', 'C-005'); });
    backlog.maj(r3, 'C-001', { decision: ['ajoutée après la fusion'] });
    const msgDefusion = backlog.defusionner(r3, 'C-003', 'C-001');
    check('défusion : sans valeur sur la gardée, rien à relire', !msgDefusion.includes('à relire'));
    check('défusion : la carte absorbée retrouve exactement son état', bloc('C-003') === avant.a);
    check('défusion : la gardée retrouve son état, plus ce qui a été ajouté depuis', bloc('C-001') === avantRang.g + '\n- Décision : ajoutée après la fusion');
    check('défusion : la dépendante retrouve sa dépendance d\'origine', bloc('C-004') === avant.d);
    check('défusion : check ok', backlog.check(r3).code === 0);
    refuse('défaire une fusion inexistante refusé', () => backlog.defusionner(r3, 'C-003', 'C-001'));
    const doublon = readUtf8(RM3).replace('### C-005 · Autre', '### C-002 · Autre');
    writeUtf8(RM3, doublon);
    check('numéro en double : check KO', backlog.check(r3).code === 1);
    const ren = backlog.renumeroter(r3, 'C-002');
    const ids3 = backlog.parseBacklog(readUtf8(RM3)).cartes.map((x) => x.id);
    check('renumérotation : seconde occurrence au numéro suivant, compteur à jour, check ok', ids3.filter((x) => x === 'C-002').length === 1 && ids3.includes('C-006') && backlog.check(r3).code === 0 && ren.includes('C-006'));
    check('renumérotation : dépendances sur le numéro signalées', ren.includes('à vérifier'));
    backlog.parcoursAjouter(r2, 'Liste', ['Libre']);
    backlog.parcoursRetirer(r2, 'Liste', 'Libre');
    check('retirer une tâche libre', !backlog.parseBacklog(readUtf8(path.join(r2, backlog.BACKLOG))).parcours.find((x) => x.activite === 'Liste').taches.includes('Libre'));
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}

/**
 * Références des fichiers meta depuis un worktree : le kit imbriqué y est un lien symbolique ignoré par git, que
 * `git check-ignore` refuse de traverser. Ses chemins ne sont pas signalés ; une vraie référence morte, une faute
 * de casse et un chemin ignoré derrière un vrai dossier gardent leur traitement.
 */
export function refsCases() {
  const failures = [];
  let count = 0;
  const check = (label, ok) => {
    count++;
    if (!ok) failures.push(label);
  };
  const tmp = path.join(os.tmpdir(), 'workflow-kit-refs');
  remove(tmp);
  const main = path.join(tmp, 'main');
  const wt = path.join(tmp, 'wt');
  const g = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const problemes = (root) => checkRefs(root).flatMap((r) => r.problems);
  try {
    fs.mkdirSync(main, { recursive: true });
    g(main, 'init', '-q');
    writeUtf8(path.join(main, '.gitignore'), 'workflow-kit\nstorage/logs\n');
    writeUtf8(path.join(main, 'docs/Guide.md'), 'guide\n');
    writeUtf8(path.join(main, '.agents/conventions.md'), [
      '# Conventions',
      '',
      '- Qualité : `workflow-kit/core/qualite-code.md`',
      '- Journal : `storage/logs/app.log`',
      '- Guide : `docs/guide.md`',
      '- Absent : `docs/absent.md`',
      '',
    ].join('\n'));
    g(main, 'add', '-A');
    g(main, 'commit', '-q', '-m', 'init');
    writeUtf8(path.join(main, 'workflow-kit/core/qualite-code.md'), 'kit\n');
    g(main, 'worktree', 'add', '-q', wt);
    fs.symlinkSync(path.join(main, 'workflow-kit'), path.join(wt, 'workflow-kit'), process.platform === 'win32' ? 'junction' : 'dir');

    for (const [ou, root] of [['checkout principal', main], ['worktree (kit en lien)', wt]]) {
      const pbs = problemes(root);
      check(`${ou} : chemin du kit ignoré par git, non signalé`, !pbs.some((q) => q.includes('workflow-kit/core/qualite-code.md')));
      check(`${ou} : chemin ignoré derrière un vrai dossier, non signalé`, !pbs.some((q) => q.includes('storage/logs/app.log')));
      check(`${ou} : référence morte, signalée`, pbs.some((q) => /docs\/absent\.md` introuvable/.test(q)));
      check(`${ou} : autre casse, signalée`, pbs.some((q) => /docs\/guide\.md` n'existe qu'avec une autre casse/.test(q)));
    }
  } catch (e) {
    failures.push(`exception : ${e.message}`);
  }
  remove(tmp);
  return { count, failures };
}
