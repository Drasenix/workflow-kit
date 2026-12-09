# Maintenance du kit

> Public : qui fait évoluer le kit lui-même (core, adaptateurs, packs, CLI).
> Pour utiliser le kit dans un projet : `README.md` puis `docs/guide.md`.

## Principes

- **Une seule source** : `core/` est écrit une fois, dans un format neutre. Un **adaptateur** par outil le traduit (`adapters/opencode`, `adapters/claude`).
- **Le cœur n'est pas copié ni lié** : les textes le citent directement à `workflow-kit/core/…` (index, règles du Build, workflow, templates). Seuls les agents, skills et commandes, que chaque outil cherche dans son propre dossier, sont générés dans `.opencode/` et `.claude/`.
- **Le projet ne commite que ce qui lui est propre** : `.agents/`, `AGENTS.md`, `CLAUDE.md`, `opencode.json`, `.claude/settings.json`, `.worktreeinclude`, `.gitignore`. Seule exception agnostique : les **copies tenues par le kit** (contrôles autonomes de la spec et des utilitaires, tests d'architecture génériques du pack), committées pour qui n'a pas le kit, écrasées à chaque `sync`, à ne pas modifier. `git -C workflow-kit` pour commit/push du kit.
- **Neutralité des packs** : un pack `packs/<stack>/` décrit **la techno**, jamais le métier. Aucun nom propre de projet, aucune entité métier, aucun package optionnel présenté comme acquis. Le `core/` est en plus agnostique de la techno et de l'outil IA.
- **Commandes techno** : dans `.agents/workflow-commands.md`, chargé **à chaque session** (opencode : `instructions` de `opencode.json` ; Claude Code : import dans `CLAUDE.md`), aucune lecture.

## Côté projet : ce que le kit installe

```
<projet>/
├─ workflow-kit/          # DÉPÔT GIT IMBRIQUÉ (a son propre remote), GITIGNORÉ par le projet
│  └─ core/               #   le cœur du workflow, lu EN DIRECT par les agents (aucune copie)
├─ .opencode/             # GÉNÉRÉ si runtime opencode (agents, command, skills), gitignoré
├─ .claude/               # GÉNÉRÉ si runtime claude : agents/*, skills/* et commands/* gitignorés, le reste au projet
│                         #   (settings.json : deux clés fusionnées par le kit, committé)
├─ .agents/               # PROJET (committé) : glossaire, conventions, architecture, stack,
│                         #   commands, test-rules, ui/component-rules, workflow-commands,
│                         #   templates, skills (techno, du pack), specs, reference-utilitaires,
│                         #   regles-architecture, feature/, doublons/
├─ AGENTS.md              # committé : un bloc géré par le kit (règles du workflow)
├─ CLAUDE.md              # committé : un bloc géré par le kit (runtime claude)
├─ .worktreeinclude       # committé : un bloc géré par le kit (runtime claude, worktrees)
└─ opencode.json          # committé (runtime opencode : permissions subagents + instructions)
```

### Ce que fait `init`, dans l'ordre

```bash
node workflow-kit/bin/workflow-kit.mjs init --target C:\www\mon-projet --stack laravel-livewire --name mon-projet --runtime both --kit-repo https://github.com/<compte>/workflow-kit.git
```

`--runtime` : `opencode`, `claude` ou `both`. Sans options, `init` les demande.

1. **Place le kit** dans `<projet>/workflow-kit/` (clone, sinon copie locale sans `.git` ; réutilisé s'il est déjà là) ; la stack et les runtimes sont notés dans `workflow.config.json`.
2. **Matérialise** `.agents/` (seeds projet) + `AGENTS.md`, puis ajoute ou met à jour le **bloc géré d'`AGENTS.md`** (règles du workflow, source `project/AGENTS.bloc.md`), et pose les **copies tenues par le kit**.
3. **Génère les adaptateurs** demandés : `.opencode/` + fusion de `opencode.json` (permissions subagents + `instructions: [".agents/workflow-commands.md"]`), et/ou `.claude/` (agents, skills, commandes) + blocs gérés de `CLAUDE.md` et `.worktreeinclude` + deux clés de `.claude/settings.json`.
4. **Complète le `.gitignore`** (`workflow-kit` et `.opencode`, sans `/` final pour couvrir aussi le lien d'un worktree ; une ancienne ligne `workflow-kit/` est élargie sur place, pas doublée ; et pour Claude `.claude/agents/*`, `.claude/skills/*`, `.claude/commands/*`).
5. **Migre** les anciens chemins `.opencode/…` et `.workflow/…` des fichiers du projet (voir `docs/mise-a-jour.md`).
6. Crée `.agents/feature/` et rappelle la checklist.

## Arborescence du kit

```
workflow-kit/
├─ README.md  workflow.config.json  package.json
├─ bin/workflow-kit.mjs          CLI (Node >= 18.3, aucune dépendance) : voir « Commandes du CLI »
├─ lib/                          sync, init, verify, check, compact, migrate, gitignore, worktree, budget-texte.json…
├─ adapters/
│  ├─ opencode/  index.mjs  opencode.agent.json
│  └─ claude/    index.mjs
├─ core/**                       le cœur, cité à workflow-kit/core/ (AGNOSTIQUE, live)
│  ├─ index.md  agent-workflow.md  agent-build.md   (règles communes)
│  ├─ phase-raffinement.md  phase-realisation.md    (règles par phase, chargées à la demande)
│  ├─ qualite-code.md                               (critères de qualité : @dev, @review, retouche)
│  ├─ agents/{raffineur,explorateur,challenger,doc,test,dev,review}.md  (format neutre)
│  ├─ skills/{consult-workflow,raffiner,realiser,backlog,analyse-flashback,cadrage-po,doc,compacter-feature,controle-livraison,retouche,spec-pdf-feature,cloturer-recette}/
│  ├─ commands/{consult-workflow,raffiner,realiser,backlog,cadrage-po,cloturer-chantier,analyse-flashback,doc,compacter-feature,controle-livraison,retouche,spec-pdf-feature,cloturer-recette}.md
│  ├─ templates/{feature,feature-cloturee,backlog}.md
│  ├─ specs/ecrire-une-regle.md       -> .agents/specs/   (format d'une règle SP-*, copie tenue par le kit)
│  └─ meta/ecrire-un-utilitaire.md    -> .agents/         (format d'un utilitaire, copie tenue par le kit)
├─ packs/<stack>/agents/**       -> .agents/     (SEEDS TECHNO, dont agents/skills/ -> .agents/skills/ : tests, recette…)
├─ packs/<stack>/copies/**       -> <projet>/  (COPIES TENUES PAR LE KIT, écrasées à chaque sync : tests d'architecture génériques…)
├─ packs/<stack>/commands/*.md   -> .opencode/command/, .claude/commands/  (commandes des skills techno, générées)
│  └─ laravel-livewire/  electron-react-ts/  _blank/
├─ project/
│  ├─ AGENTS.md                  -> AGENTS.md    (GÉNÉRIQUE, posé une fois)
│  ├─ AGENTS.bloc.md             -> bloc géré d'AGENTS.md (règles du workflow, mis à jour à chaque sync)
│  ├─ agents/**                  -> .agents/
│  │  ├─ domain-glossary.md  reference-utilitaires.md  reference-utilitaires-sommaire.md  regles-architecture.md
│  │  └─ specs/{README.md,spec-parallele.md,spec.txt}
│  └─ _models/living-doc.md      (modèle, non copié)
└─ docs/                         guide.md, mise-a-jour.md, maintenance.md ; assets/{cycle,quotidien}.{html,png} (images du README, PNG tiré du HTML)
```

## Capacités incluses (`core/`)

- **Workflow feature** : `agent-workflow.md` (étapes 0→7, règles communes), `agent-build.md` (règles communes du Build), `phase-raffinement.md` (étapes 0-1), `phase-realisation.md` (étapes 2-7), `qualite-code.md` (critères de qualité communs), `agents/*.md` (raffineur + 6 subagents).
- **Skills génériques** : `consult-workflow`, `raffiner`, `realiser`, `backlog`, `analyse-flashback`, `cadrage-po`, `doc`, `compacter-feature`, `controle-livraison`, `retouche`, `spec-pdf-feature`, `cloturer-recette` (+ 3 templates ; `spec-pdf-feature` porte ses gabarits (note, page d'accueil) dans `assets/`).
- **Commandes** : une par skill, plus `cloturer-chantier` (qui charge la skill `cadrage-po`). Sous opencode, ce sont des commandes ; sous Claude Code, une commande qui a une skill du même nom est cette skill (`/doc`, …) et n'est pas dupliquée dans `.claude/commands/` ; `cloturer-chantier` y est générée. Un pack peut ajouter les siennes (`packs/<stack>/commands/`, ex. `/recette` et `/recette-navigateur` : complètes dans `laravel-livewire`, en squelette dans `_blank`, absentes d'`electron-react-ts` pour l'instant).

## Écrasement & sécurité

| Zone | Emplacement | Si la cible existe |
|---|---|---|
| **Agnostique** | `workflow-kit/core/` (lu en direct) ; `.opencode/` et `.claude/` (générés) | rien à écraser / régénéré à chaque `sync` |
| **Projet** | `.agents/**`, `AGENTS.md` | **jamais écrasé** : version du kit déposée dans `.agents/doublons/` (quarantaine) |
| **Copies tenues par le kit** | `.agents/specs/{verifier-spec.mjs,ecrire-une-regle.md}`, `.agents/{verifier-utilitaires.mjs,ecrire-un-utilitaire.md}`, le contenu de `packs/<stack>/copies/`, au même chemin dans le projet (ex. tests d'architecture génériques sous `tests/`) | **toujours écrasées** (committées, à ne pas modifier) ; `check-meta` signale une copie périmée |

- `--force` (ou `--on-conflict overwrite`) écrase aussi les fichiers **projet**.
- `.agents/doublons/` reste visible dans `git status` (à traiter puis supprimer).
- **`opencode.json`** : seuls les `agent.<agent principal>.permission.task` (Build et raffineur : les subagents que chacun peut invoquer) et `instructions` sont fusionnés (`plugin`/`mcp` intacts) ; un agent retiré du kit y perd son autorisation.
- **`.claude/settings.json`** : seules deux clés sont fusionnées, `attribution.commit` (valeur vide : aucune ligne `Co-Authored-By` dans les commits) et `worktree.symlinkDirectories` (y ajoute `workflow-kit` : un worktree créé par Claude Code reçoit un lien vers le kit) ; le reste du fichier n'est jamais touché, un JSON invalide est signalé et laissé tel quel. `attribution: false` est respecté mais jamais écrit (avant Claude Code 2.1.281, il fait ignorer tout le fichier).
- **`.worktreeinclude`** : seul le bloc `# workflow-kit:start … # workflow-kit:end` est géré (copie des agents, skills et commandes générés dans chaque worktree Claude Code) ; les lignes du projet (ex. `.env`) ne sont jamais touchées.
- **`CLAUDE.md`** : seul le bloc entre `<!-- workflow-kit:start … -->` et `<!-- workflow-kit:end -->` est géré par le kit, le reste n'est jamais touché. Si `CLAUDE.md` est un lien (ex. vers `AGENTS.md`), le kit n'y écrit pas.
- **`AGENTS.md`** : le fichier appartient au projet (posé une fois, jamais écrasé), mais son bloc `workflow-kit` est ajouté ou mis à jour à **chaque** `sync`, que le fichier vienne du kit, d'un autre outil ou d'une installation ancienne. Il porte les règles qui n'existent que parce que le workflow existe (workflow présent, règle `SP-*` consignée hors d'une étape de feature, présentation des pauses et des questions) ; AGENTS.md étant lu par tous les outils, le texte y est en clair. Source : `project/AGENTS.bloc.md`. `check-meta` signale un bloc absent, périmé ou doublé ; si `AGENTS.md` est un lien, le kit n'y écrit pas.
- **`.claude/`** : seul le contenu de `agents/`, `skills/` et `commands/` est gitignoré (`.claude/agents/*`, `.claude/skills/*`, `.claude/commands/*`) ; `.claude/settings.json` et le reste ne le sont pas. Pour versionner un agent, une skill ou une commande du projet, ajouter une exception, par ex. `!.claude/skills/ma-skill/` (elle marche avec `/*`, pas avec `/`). Si le dossier contient déjà des fichiers du projet (ex. skills d'un autre outil), le kit ignore ses propres fichiers un par un plutôt que le dossier.

## Mise à jour et anti-dérive

`workflow-kit/` est un repo git imbriqué, ignoré par le projet : `git -C workflow-kit pull`, puis **`workflow-kit sync`**.

- Le contenu **`core/`** (index, règles du Build, workflow, templates) est lu en direct : un `pull` suffit.
- Les adaptateurs (`.opencode/`, `.claude/`) et les **seeds** (`packs/**`, `project/**` vers `.agents/` et `AGENTS.md`) sont **matérialisés** : relancer `sync` après un pull qui les touche.
- **Anti-dérive** : tout **renommage / déplacement / retrait** de fichiers fournis par le kit (core ou seeds) **doit** fournir une **migration** (code dans `lib/migrate.mjs` / `lib/sync.mjs`) **ou** une **note explicite** dans `docs/mise-a-jour.md`. `sync` réécrit déjà les anciens chemins `.opencode/…` et `.workflow/…` cités dans `.agents/**.md` et `AGENTS.md`, et supprime les fichiers générés des agents retirés du kit (`RETIRED_AGENTS`, `lib/frontmatter.mjs`) ; toute autre référence laissée vers un ancien chemin devient **morte**.

Procédure détaillée, nuances et pièges : `docs/mise-a-jour.md`.

## Worktrees

Un worktree git ne reçoit que les fichiers suivis : ni le kit (dépôt imbriqué, ignoré), ni `.opencode/`, ni les fichiers générés de `.claude/`. Sans eux, une session y tourne sans workflow ; le bloc géré d'`AGENTS.md` le fait remarquer dès le début de session.

- **Claude Code** (session en worktree, sous-agent isolé) : automatique, via `worktree.symlinkDirectories` de `.claude/settings.json` (lien vers le kit) et le bloc de `.worktreeinclude` (fichiers générés copiés).
- **opencode, `git worktree add`**, ou si rien n'a joué : depuis le worktree, `node "$(git rev-parse --path-format=absolute --git-common-dir)/../workflow-kit/bin/workflow-kit.mjs" worktree` (liens vers le kit et `.opencode` du checkout principal, invisibles pour git, idempotent). Sous opencode, cette commande peut servir de script de démarrage des espaces de travail.

Détail et limites (session cloud, conteneur monté sur le checkout principal) : `docs/guide.md` § 3.6.

## Commandes du CLI

`node workflow-kit/bin/workflow-kit.mjs <commande>` (options et détail : `--help`).

| Commande | Rôle |
|---|---|
| `init` / `sync` | Installer le kit dans un projet / rematérialiser seeds, copies et adaptateurs après un pull |
| `verify` | Audit du kit lui-même (voir « Auditer ») |
| `check <fichiers…>` | Contrôle d'un fichier de feature (jalons 1→2 et 6→7, avant commit, après backtrack) |
| `check-meta` | Fichiers meta du projet : spec parallèle, référence des utilitaires, références mortes, tolérances des tests d'architecture, conventions et sommaire des règles, backlog (`--spec`, `--utilitaires`, `--refs`, `--tolerances`, `--conventions`, `--backlog` pour un seul contrôle) |
| `regles` | Régénère `.agents/regles-architecture.md` depuis les lignes « Règle : » des tests d'architecture |
| `recherches <terme…>` | Ligne « Recherches » du plan (étape 3) : chaque terme cherché au commit courant |
| `tolerances <fichier…>` | Ligne « Tolérances » du plan (étape 3) ; `--bilan` : variation par règle depuis le départ de la branche (revue, étape 5) |
| `derive` | Dérive de la spec (étape 0 de `/raffiner`) : commits d'autres auteurs à relire (`--regles`, `--fichiers`) |
| `compact <fichier>` | Squelette compacté d'un fichier de feature clos (skill `compacter-feature`) ; `--check`, `--dry-run` |
| `worktree` | Équipe un worktree git (voir « Worktrees ») |
| `cloturer-recette <feature>` | Clôture une branche de recette (skill `cloturer-recette`), depuis le checkout principal |
| `backlog <action>` | Backlog (skill `backlog`) ; actions ci-dessous |

Actions de `backlog` : `ajouter`, `tirer`, `maj`, `retirer`, `livrer`, `show`, `theme`, `parcours`, `regroupements`, `fusionner`, `defusionner`, `renumeroter`, `check`. `check` contrôle : le format, le parcours déclaré (activité et tâche contrôlées), deux cartes en cours au plus dont une en réalisation, les cartes livrées oubliées, les thèmes déclarés, les dépendances (livrées avant, placées avant, sans cycle), les règles `SP-*` en attente sans carte ni feature qui les suit.

## Auditer

`node bin/workflow-kit.mjs verify` : audit **auto-portant** (aucune référence à un projet de référence), code de sortie 1 en cas d'écart :

1. **Core agnostique** : aucun terme projet ni techno dans `core/`, aucun chemin `.opencode` ni `.workflow` (le core se cite à `workflow-kit/core/`).
2. **Neutralité des packs** : aucun terme projet/métier dans `packs/<stack>/agents/**` ni `packs/<stack>/commands/**`.
3. **Références mortes** : anciens noms (`agent-frontend.md`, `agent-livewire.md`, `agent-opencode.md`…) interdits dans `packs/`.
4. **Fichiers requis** présents (core + packs).
5. **Round-trip** : matérialisation générique pour `opencode`, `claude` et `opencode+claude` (jetons résolus, agents valides, blocs `CLAUDE.md` et `AGENTS.md`, `.gitignore`, aucun artefact d'un runtime non demandé).
6. **Migration** : un projet installé avec un ancien modèle (`.opencode` lié au core, ou lien `.workflow`) est converti sans toucher aux anciens cores.
7. **`.gitignore` Claude** : projet vierge (motifs de dossier) ou avec ses propres agents/skills (fichiers du kit un par un, contenu du projet intact).
8. **Cohérence interne du core** : chemins, renvois §, sections du gabarit citées, commandes du CLI existent ; aucun reste d'une ancienne version.
9. **Contrôle de feature** : cas de référence du script `check` pour les sections du gabarit à deux phases (Definition of Ready, plan, écarts au plan, décisions techniques), construits à partir du gabarit (`lib/check-cases.mjs`). Un gabarit modifié sans mettre à jour les cas est signalé.
10. **Worktree** : un worktree ne reçoit ni le kit ni les fichiers générés ; la commande `worktree` les apporte, invisibles pour git.
11. **Copies tenues par le kit** et contrôle autonome de la spec (Node seul, sans le kit).
12. **Dérive de la spec** (dépôt jetable, deux auteurs).
13. **Bloc géré d'`AGENTS.md`** (projet neuf, fichier existant, bloc périmé, lien).
14. **Clôture de recette** (dépôt jetable, distant nu, worktree).
15. **Référence des utilitaires** (format, titres, méthodes citées, sommaire, contrôle autonome).
16. **Tolérances des tests d'architecture** (baisse, hausse, fichier ou règle nouveaux ; ligne du plan, bilan).
17. **Conventions exécutables** (règles étiquetées, test cité, sommaire des règles généré et périmé).
18. **Ligne Recherches du plan** (format, relance au commit noté, lots précédents de la branche).
19. **Lignes calculées d'un DONE** (décisions déjà codées, bilan des tolérances : écrites par `compact`, contrôlées par `compact --check`).
20. **Budget de texte** : les consignes lues par les agents ne dépassent pas le plafond de `lib/budget-texte.json` (hausse seulement sur décision explicite).
21. **Backlog** (numéros jamais réutilisés, valeurs fermées, positions, cartes en cours (chevauchement), lien par l'en-tête `> Carte`, livraison et rattrapage, règles en attente sans suivi, thèmes déclarés et retirés une fois vides, dépendances, parcours, candidats au regroupement, fusion et défusion (aller-retour exact), renumérotation d'un numéro en double, valeur `Pour que`).
22. **Reports vers un lot à venir** (edge case non couvert à la livraison, Dette connue à la compaction : recopiés dans le fichier du lot visé, qui cite le fichier d'origine ; lot clos ou introuvable non bloquant).
23. **Références des fichiers meta depuis un worktree** (kit imbriqué en lien symbolique ignoré par git : ses chemins ne sont pas signalés ; référence morte et faute de casse toujours signalées).

## Créer un nouveau pack techno

1. Copier `packs/_blank/` vers `packs/<ma-stack>/`.
2. Remplir `agents/` (conventions, architecture, stack, commands, test-rules, workflow-commands, templates…).
3. `workflow-kit init --stack <ma-stack>`.

Voir `packs/_schema.md`.
