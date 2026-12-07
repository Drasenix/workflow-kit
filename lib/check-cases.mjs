import path from 'node:path';
import { readUtf8 } from './util.mjs';
import { checkFeature } from './check.mjs';

/** Écarts produits par les contrôles du gabarit à deux phases (les seuls que ces cas examinent). */
const TWO_PHASE = /Contexte technique|Arbitrages du challenge|Arbre de flux|Fichiers à créer|Écarts au plan|Décisions techniques|écart du challenge|décision technique|Tolérances|Registre|numéro de ligne|introuvable/;

const REGISTRE_VIDE = '| ID | Décision | Date | → Consigné dans |\n|---|---|---|---|\n| | | | |';
const REGISTRE = '| ID | Décision | Date | → Consigné dans |\n|---|---|---|---|\n| D1 | écart 1 refusé | 2026-01-01 | — |\n| D2 | EC-4 ajouté | 2026-01-01 | EC-4 |';
const QUESTION_VIDE = 'Tranchée : `- [x] → D<n> — <question>`.\n\n- [ ] ';
const AMBIGUITE_VIDE = '## Ambiguïtés à valider\n\n- [ ] ';
const SPEC_VIDE = '- **Spec parallèle (`SP-*`)** (`.agents/specs/spec-parallele.md`) : ';
const OFFICIELLE_VIDE = '- **Page(s)/sections de spec** (via `.agents/specs/spec.txt`) : ';

const TOLERANCES_PLAN = 'Tolérances : <sortie de `node workflow-kit/bin/workflow-kit.mjs tolerances <fichiers modifiés>`>';
const TOLERANCES_BILAN = '- Tolérances (<sortie de `workflow-kit tolerances --bilan`>)';

const ARBITRAGES_VIDE = '| # | Cible | Écart | Arbitrage | Répercuté dans |\n|---|---|---|---|---|\n| | | | | |';
const DECISIONS_VIDE = '| # | Objet | Décision proposée | Raison |\n|---|---|---|---|\n| | | | |';

/** Étapes 0..upTo marquées faites dans la Progression du gabarit. */
const withSteps = (text, upTo) =>
  text.replace(/^\| (\d) \| ([^|]+) \| ([^|]+) \| ⬜ \|/gm, (m, n, a, b) => (Number(n) <= upTo ? `| ${n} | ${a} | ${b} | OK 2026-01-01 |` : m));

/** Remplacements exacts dans le gabarit ; un texte absent lève une erreur (le gabarit a changé : cas à mettre à jour). */
const fill = (text, pairs) =>
  pairs.reduce((t, [from, to]) => {
    if (!t.includes(from)) throw new Error(`gabarit : texte attendu introuvable « ${from.slice(0, 50).replace(/\n/g, '⏎')} »`);
    return t.replace(from, to);
  }, text);

/**
 * Cas de référence des contrôles du gabarit à deux phases : chaque cas part du gabarit de feature,
 * le remplit jusqu'à une étape, et attend exactement les écarts listés (aucun autre écart de ces contrôles).
 * Renvoie `{ count, failures }` : nombre de cas joués, et cas en échec (`cas — raison`).
 */
export function checkCases(kitRoot) {
  const tpl = readUtf8(path.join(kitRoot, 'core/templates/feature.md'));
  const cases = [];
  try {
    const dor = fill(withSteps(tpl, 1), [
      [REGISTRE_VIDE, REGISTRE],
      ["- **Point d'entrée** : ", "- **Point d'entrée** : `Foo::bar()` — src/Foo:12"],
      [ARBITRAGES_VIDE, '| # | Cible | Écart | Arbitrage | Répercuté dans |\n|---|---|---|---|---|\n| 1 | E2 | tri | | |\n| 2 | EC-3 | nul | D2 (EC-4 ajouté) | EC-4 |'],
    ]);
    const arbitre = dor.replace('| 1 | E2 | tri | | |', '| 1 | E2 | tri | D1 (refusé : hors périmètre) | Registre |');
    const arbitrage = (a) => dor.replace('| 1 | E2 | tri | | |', `| 1 | E2 | tri | ${a} | Registre |`);
    const plan = fill(withSteps(arbitre, 3), [
      ["### Arbre de flux\n\n> L'arbre", "### Arbre de flux\n\n```\nGET /x\n  └─> Foo\n```\n\n> L'arbre"],
      ['| Fichier | Type | Rôle | Scénarios |\n|---------|------|------|-----------|\n| | | | |', '| Fichier | Type | Rôle | Scénarios |\n|---------|------|------|-----------|\n| src/Foo | modifié | garde | B1 |'],
    ]);
    const planSansTolerances = plan;
    const planTolere = fill(plan, [[TOLERANCES_PLAN, 'Tolérances : `src/Foo.php` (612 lignes) : taille-de-classe 13, statut-en-tableau 2']]);
    const planAucune = fill(plan, [[TOLERANCES_PLAN, 'Tolérances : Aucune']]);
    const code = fill(withSteps(planAucune, 4), [['Porter `Aucun` si le code suit le plan.\n\n- ', 'Porter `Aucun` si le code suit le plan.\n\n- Aucun']]);
    const revu = fill(code, [[TOLERANCES_BILAN, '- Tolérances (depuis `abc1234`, base `master`) : statut-en-tableau -3 ; taille-de-classe -1']]);
    const ancien = fill(withSteps(tpl, 5), [
      [/## Contexte technique[\s\S]*?(?=## Clé de lecture)/.exec(tpl)[0], ''],
      [/## Arbitrages du challenge[\s\S]*?(?=## Conventions)/.exec(tpl)[0], ''],
      ['## Plan (étape 3)', '## Architecture (étape 3)'],
      [/### Décisions techniques[\s\S]*?(?=### Questions)/.exec(tpl)[0], ''],
    ]).replace(`${TOLERANCES_BILAN}\n`, ''); // fichier antérieur : ni ligne ni bilan des tolérances
    cases.push(
      ['étape 0 en cours : rien de contrôlé', tpl.replace('| 0 | Compréhension (specs + code) | raffineur | ⬜ |', '| 0 | Compréhension (specs + code) | raffineur | 🔄 |'), []],
      ['jalon 1→2, sections vides', withSteps(tpl, 1), [/« Contexte technique » vide/, /« Arbitrages du challenge » vide/]],
      ['jalon 1→2, un écart non arbitré', dor, [/écart du challenge non arbitré \(1\)/]],
      ['jalon 1→2, écarts arbitrés', arbitre, []],
      ['jalon 1→2, arbitrage sans renvoi au Registre', arbitrage('refusé : hors périmètre'), [/arbitrage hors forme/]],
      ['jalon 1→2, arbitrage de plus de 5 mots', arbitrage('D1 (refusé car hors du périmètre de la carte)'), [/arbitrage hors forme/]],
      ['jalon 1→2, arbitrage à deux décisions', arbitrage('D1, D2 (refusé)'), []],
      ['jalon 1→2, arbitrage vers une décision absente', arbitrage('D9 (refusé)'), [/D9 absent du Registre/]],
      ['jalon 1→2, question tranchée avec renvoi', fill(arbitre, [[QUESTION_VIDE, QUESTION_VIDE.replace('- [ ] ', '- [x] → D1 — Quel tri ? — source : x — trou : y')]]), []],
      ['jalon 1→2, question tranchée sans renvoi', fill(arbitre, [[QUESTION_VIDE, QUESTION_VIDE.replace('- [ ] ', '- [x] Q1 tranché D1 — Quel tri ?')]]), [/case cochée sans renvoi au Registre/]],
      ['jalon 1→2, question vers une décision absente', fill(arbitre, [[QUESTION_VIDE, QUESTION_VIDE.replace('- [ ] ', '- [x] → D7 — Quel tri ?')]]), [/D7 absent du Registre/]],
      ['jalon 1→2, ambiguïté tranchée avec renvoi', fill(arbitre, [[AMBIGUITE_VIDE, AMBIGUITE_VIDE.replace('- [ ] ', '- [x] → D2 — Nul ou vide ?')]]), []],
      ['jalon 1→2, ambiguïté tranchée sans renvoi', fill(arbitre, [[AMBIGUITE_VIDE, AMBIGUITE_VIDE.replace('- [ ] ', '- [x] accepté — Nul ou vide ?')]]), [/case cochée sans renvoi au Registre/]],
      ['jalon 1→2, numéro de ligne vers le spec parallèle', fill(arbitre, [[SPEC_VIDE, `${SPEC_VIDE}\`SP-DOS-87\` (l. 2200), \`spec-parallele.md:2600\``]]), [/numéro de ligne.*SP-DOS-87/, /numéro de ligne.*spec-parallele\.md:2600/]],
      ['jalon 1→2, numéro de ligne vers le glossaire', fill(arbitre, [['- **Termes glossaire** : ', '- **Termes glossaire** : DAT (l. 160)']]), [/numéro de ligne.*glossaire/]],
      ['jalon 1→2, spec officielle et code avec lignes', fill(arbitre, [[OFFICIELLE_VIDE, `${OFFICIELLE_VIDE}EV-21 (l. 97-100), § IV (l. 67-82) ; glossaire « DAT » ; \`src/Foo.php\` l. 12`]]), []],
      ['jalon 1→2, « Aucun écart »', fill(withSteps(tpl, 1), [["- **Point d'entrée** : ", "- **Point d'entrée** : x"], [ARBITRAGES_VIDE, 'Aucun écart']]), []],
      ['étape 3 faite, plan vide', withSteps(arbitre, 3), [/« Arbre de flux » vide/, /« Fichiers à créer \/ modifier » vide/, /ligne « Tolérances » non remplie/]],
      ['étape 3 faite, plan rempli, ligne « Tolérances » du gabarit non remplie', planSansTolerances, [/ligne « Tolérances » non remplie/]],
      ['étape 3 faite, plan rempli (arbre en bloc de code), fichiers tolérés', planTolere, []],
      ['étape 3 faite, plan rempli, « Tolérances : Aucune »', planAucune, []],
      ['étape 4 faite, écarts au plan vides', withSteps(planAucune, 4), [/« Écarts au plan » vide/]],
      ['étape 4 faite, « Aucun » écart', code, []],
      ['étape 5 faite, bilan des tolérances non rempli', fill(withSteps(code, 5), [[DECISIONS_VIDE, 'Aucune']]), [/bilan « Tolérances » non rempli/]],
      ['étape 5 faite, décisions techniques vides', withSteps(revu, 5), [/« Décisions techniques » vide/]],
      ['étape 5 faite, décision sans proposition', fill(withSteps(revu, 5), [[DECISIONS_VIDE, '| # | Objet | Décision proposée | Raison |\n|---|---|---|---|\n| T1 | `Foo::bar()` | | |']]), [/décision technique sans décision proposée/]],
      ['étape 5 faite, « Aucune » décision', fill(withSteps(revu, 5), [[DECISIONS_VIDE, 'Aucune']]), []],
      ['gabarit antérieur (sections absentes), étape 5 faite', ancien, []],
    );
  } catch (e) {
    return { count: 0, failures: [`préparation des cas — ${e.message}`] };
  }

  const failures = [];
  for (const [label, text, expected] of cases) {
    const got = checkFeature(text, { name: 'cas.md' }).problems.filter((p) => TWO_PHASE.test(p));
    const missing = expected.filter((re) => !got.some((p) => re.test(p)));
    const extra = got.filter((p) => !expected.some((re) => re.test(p)));
    if (missing.length) failures.push(`${label} — écart attendu non signalé : ${missing.map(String).join(', ')}`);
    if (extra.length) failures.push(`${label} — écart inattendu : ${extra.join(' ; ')}`);
  }
  // « Gardé par » des règles du lot, contrôlé à la livraison contre la spec parallèle.
  const lot = '# Lot\n\n## Progression\n\n| # | Étape | Qui | Statut |\n|---|---|---|---|\n| 6 | Résumé | Build | OK 2026-01-01 |\n\n## Périmètre du lot\n\n- `SP-X-01` : règle du lot.\n';
  const entree = (garde) => `## Index\n\n| SP-X-01 | en vigueur |\n\n## Entrées\n\n### SP-X-01 — Règle\n\n> **Statut** : ✅ en vigueur (validé 2026-01-01)\n> **Gardé par** : ${garde}\n\n**Règle.** …\n`;
  const garde = [
    ['livraison, règle du lot « à compléter »', entree("à compléter à l'étape 6 du lot qui l'implémente"), [/SP-X-01 : « Gardé par » encore « à compléter »/]],
    ['livraison, règle du lot gardée par un test', entree('`FooTest::test_bar`'), []],
    ['livraison, convention feature, « (feature à venir) »', entree('— (feature à venir)'), [/SP-X-01 : « Gardé par » encore « feature à venir »/]],
    ['livraison, ancien marqueur « à définir »', entree("à définir à l'implémentation (lot F3)"), [/SP-X-01 : « Gardé par » encore « à définir »/]],
    ['livraison, convention feature, gardée par sa feature', entree('A1 (`DONE-A1-lot.md`)'), []],
  ];
  for (const [label, spec, expected] of garde) {
    const got = checkFeature(lot, { name: 'DONE-lot.md', specText: spec }).problems.filter((p) => /Gardé par/.test(p));
    const missing = expected.filter((re) => !got.some((p) => re.test(p)));
    const extra = got.filter((p) => !expected.some((re) => re.test(p)));
    if (missing.length) failures.push(`${label} — écart attendu non signalé : ${missing.map(String).join(', ')}`);
    if (extra.length) failures.push(`${label} — écart inattendu : ${extra.join(' ; ')}`);
  }
  // Références nommées, résolues contre le spec parallèle et le glossaire.
  const spec = [
    '## Règles métier', '', '### DOS §3.1 — Catalogue', '', '| # | Écran |', '|---|---|', '| E5 | Étape 2 |', '',
    '### INT §3.1 - I5 - SIV', '', '- texte', '', '### SUR §3.3 — Convention', '', '- **Mise au format à la saisie (exception)** : …', '',
    '### DOS — Décisions de cadrage (Q)', '', '- **Q29 — Boutons** `[VALIDE]`', '', '## Entrées', '', '### SP-DOS-87 : Règle', '',
  ].join('\n');
  const glossaire = '### Véhicule\n\n### Document réglementaire *(entité provisoire)*\n\n- **DAT** - service\n- **« Opération système »** = libellé\n\n| Rôle (d\'un utilisateur) | x |\n';
  const feature = (refs) => `# F\n\n## Progression\n\n| # | Étape | Agent | Statut | Date |\n|---|---|---|---|---|\n| 0 | C | r | OK 2026-01-01 | — |\n| 1 | G | r | 🔄 | — |\n\n## Specs consultées (étape 0)\n\n- ${refs}\n`;
  const refs = [
    ['références nommées existantes', '`SP-DOS-87`, `DOS §3.1`, `DOS §3.1 E5`, `INT §3.1 I5`, `SUR §3.3 « Mise au format à la saisie »`, `DOS` Q29, glossaire « DAT », glossaire « Véhicule », glossaire « Rôle (d\'un utilisateur) »', []],
    ['entrée absente', '`SP-DOS-99`', [/introuvable.*SP-DOS-99/]],
    ['section absente', '`DOS §3.9`', [/introuvable.*DOS §3\.9/]],
    ['section voisine (§3 pour §3.1)', '`DOS §3`', [/introuvable.*DOS §3\b/]],
    ['ligne de tableau absente', '`DOS §3.1 E9`', [/ligne E9 introuvable dans DOS §3\.1/]],
    ['puce absente', '`SUR §3.3 « Texte libre »`', [/puce « Texte libre » introuvable/]],
    ['décision de cadrage absente', '`DOS Q30`', [/introuvable.*DOS Q30/]],
    ['terme absent du glossaire', 'glossaire « Moteur »', [/terme introuvable dans le glossaire : « Moteur »/]],
    ['terme du glossaire, casse et guillemets', 'glossaire « dat », glossaire « Opération système », glossaire « Document réglementaire »', []],
    ['terme voisin d\'un passage en gras', 'glossaire « Opération »', [/terme introuvable dans le glossaire : « Opération »/]],
    ['numéros de ligne après une section et une décision', '`SUR §3.3` l. 694, `DOS` Q29 (l. 474-477), glossaire « DAT » (l. 160)', [/numéro de ligne/]],
    ['sigle hors domaines du spec parallèle', 'Décision PO Q4 (l. 12), `ABC §2`', []],
  ];
  for (const [label, r, expected] of refs) {
    const got = checkFeature(feature(r), { name: 'cas.md', specText: spec, glossaryText: glossaire }).problems.filter((p) => /numéro de ligne|introuvable/.test(p));
    const missing = expected.filter((re) => !got.some((p) => re.test(p)));
    const extra = got.filter((p) => !expected.some((re) => re.test(p)));
    if (missing.length) failures.push(`références, ${label} — écart attendu non signalé : ${missing.map(String).join(', ')}`);
    if (extra.length) failures.push(`références, ${label} — écart inattendu : ${extra.join(' ; ')}`);
  }
  const historique = checkFeature(feature('`SP-DOS-99` (l. 12)'), { name: 'DONE-cas.md', specText: spec, glossaryText: glossaire }).problems.filter((p) => /numéro de ligne|introuvable/.test(p));
  if (historique.length) failures.push(`références, fichier livré (DONE-*) — écart inattendu : ${historique.join(' ; ')}`);
  // Spec parallèle sans règles de base par domaine : seules les entrées SP-* et le glossaire se contrôlent.
  const sansDomaines = checkFeature(feature('Décision PO Q4 (l. 12), `DOS §3.9`, `SP-DOS-87` (l. 3)'), { name: 'cas.md', specText: '## Entrées\n\n### SP-DOS-87 : Règle\n', glossaryText: glossaire }).problems.filter((p) => /numéro de ligne|introuvable/.test(p));
  if (sansDomaines.length !== 1 || !/numéro de ligne.*SP-DOS-87/.test(sansDomaines[0])) failures.push(`références, spec sans domaines — attendu le seul numéro de ligne de SP-DOS-87, obtenu : ${sansDomaines.join(' ; ') || 'rien'}`);
  return { count: cases.length + garde.length + refs.length + 2, failures };
}
