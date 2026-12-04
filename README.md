# Workflow Kit

Squelette portable du workflow de développement multi-agents (raffineur + Build, 6 subagents), **agnostique de la techno, du projet et de l'outil IA** : il s'exporte vers **opencode**, vers **Claude Code**, ou vers les deux.

> Objectif : réutiliser la logique de workflow (étapes 0-7, jalons, pauses, TDD, spec parallèle, recette, cadrage PO) sur n'importe quel projet, n'importe quelle stack, avec l'outil IA de son choix.

> **Guide accessible** (archi, installation, skills, exemples) : `docs/guide.md`.

## Modèle : kit imbriqué + adaptateurs

```
<projet>/
├─ workflow-kit/          # DÉPÔT GIT IMBRIQUÉ (a son propre remote), GITIGNORÉ par le projet
│  └─ core/               #   le cœur du workflow, lu EN DIRECT par les agents (aucune copie)
├─ .opencode/             # GÉNÉRÉ si runtime opencode (agents, command, skills), gitignoré
├─ .claude/               # GÉNÉRÉ si runtime claude : agents/*, skills/* et commands/* gitignorés, le reste à toi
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

- **Une seule source** : `core/` est écrit une fois, dans un format neutre. Un **adaptateur** par outil le traduit (`adapters/opencode`, `adapters/claude`).
- **Le cœur n'est pas copié ni lié** : les textes le citent directement à `workflow-kit/core/…` (index, règles du Build, workflow, templates). Seuls les agents, skills et commandes, que chaque outil cherche dans son propre dossier, sont générés dans `.opencode/` et `.claude/`.
- **Le projet ne commite que ce qui lui est propre** : `.agents/`, `AGENTS.md`, `CLAUDE.md`, `opencode.json`, `.claude/settings.json`, `.worktreeinclude`, `.gitignore`. Seule exception agnostique : les **copies tenues par le kit** (contrôles autonomes de la spec et des utilitaires, tests d'architecture génériques du pack), committées pour qui n'a pas le kit, écrasées à chaque `sync`, à ne pas modifier. `git -C workflow-kit` pour commit/push du kit.
- **Neutralité des packs** : un pack `packs/<stack>/` décrit **la techno**, jamais le métier. Aucun nom propre de projet, aucune entité métier, aucun package optionnel présenté comme acquis. Le `core/` est en plus agnostique de la techno et de l'outil IA.
- **Commandes techno** : dans `.agents/workflow-commands.md`, chargé **à chaque session** (opencode : `instructions` de `opencode.json` ; Claude Code : import dans `CLAUDE.md`), aucune lecture.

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
│  ├─ skills/{consult-workflow,raffiner,realiser,analyse-flashback,cadrage-po,doc,compacter-feature,controle-livraison,retouche,spec-pdf-feature,cloturer-recette}/
│  ├─ commands/{consult-workflow,raffiner,realiser,cadrage-po,cloturer-chantier,analyse-flashback,doc,compacter-feature,controle-livraison,retouche,spec-pdf-feature,cloturer-recette}.md
│  ├─ templates/{feature,feature-cloturee}.md
│  ├─ specs/ecrire-une-regle.md       -> .agents/specs/   (format d'une règle SP-*, copie tenue par le kit)
│  └─ meta/ecrire-un-utilitaire.md    -> .agents/         (format d'un utilitaire, copie tenue par le kit)
├─ packs/<stack>/agents/**       -> .agents/     (SEEDS TECHNO, dont agents/skills/ -> .agents/skills/ : tests, recette…)
├─ packs/<stack>/copies/**       -> <projet>/  (COPIES TENUES PAR LE KIT, écrasées à chaque sync : tests d'architecture génériques…)
├─ packs/<stack>/commands/*.md   -> .opencode/command/, .claude/commands/  (commandes des skills techno, générées)
│  └─ laravel-livewire/  electron-react-ts/  _blank/
└─ project/
   ├─ AGENTS.md                  -> AGENTS.md    (GÉNÉRIQUE, posé une fois)
   ├─ AGENTS.bloc.md             -> bloc géré d'AGENTS.md (règles du workflow, mis à jour à chaque sync)
   ├─ agents/**                  -> .agents/
   │  ├─ domain-glossary.md  reference-utilitaires.md  reference-utilitaires-sommaire.md  regles-architecture.md
   │  └─ specs/{README.md,spec-parallele.md,spec.txt}
   └─ _models/living-doc.md      (modèle, non copié)
```

## Démarrer sur un nouveau projet

Point d'entrée : **`bin/workflow-kit.mjs init`** (interactif si les options manquent).

```bash
node workflow-kit/bin/workflow-kit.mjs init --target C:\www\mon-projet --stack laravel-livewire --name mon-projet --runtime both --kit-repo https://github.com/<compte>/workflow-kit.git
```

`--runtime` : `opencode`, `claude` ou `both`. L'installation :

1. **Place le kit** dans `<projet>/workflow-kit/` (clone, sinon copie locale sans `.git`) ; la stack et les runtimes sont notés dans `workflow.config.json`.
2. **Matérialise** `.agents/` (seeds projet) + `AGENTS.md`, puis ajoute ou met à jour le **bloc géré d'`AGENTS.md`** (règles du workflow, source `project/AGENTS.bloc.md`), et pose les **copies tenues par le kit**.
3. **Génère les adaptateurs** demandés : `.opencode/` + fusion de `opencode.json` (permissions subagents + `instructions: [".agents/workflow-commands.md"]`), et/ou `.claude/` (agents, skills, commandes) + blocs gérés de `CLAUDE.md` et `.worktreeinclude` + deux clés de `.claude/settings.json`.
4. **Complète le `.gitignore`** (`workflow-kit` et `.opencode`, sans `/` final pour couvrir aussi le lien d'un worktree ; une ancienne ligne `workflow-kit/` est élargie sur place, pas doublée ; et pour Claude `.claude/agents/*`, `.claude/skills/*`, `.claude/commands/*`).
5. **Migre** les anciens chemins `.opencode/…` et `.workflow/…` des fichiers du projet (voir `docs/mise-a-jour.md`).
6. Crée `.agents/feature/` et rappelle la checklist.

### Après l'installation (manuel)

- Remplir `.agents/domain-glossary.md`, `conventions.md`, `architecture.md`, `stack.md`, `commands.md`.
- Déposer les specs dans `.agents/specs/spec.txt`.
- Si stack `_blank` : compléter `.agents/` puis renommer le pack.

## Mener une feature

Deux phases, **chacune dans sa session** :

1. **Raffinement** (étapes 0-1) : dans n'importe quelle session (application de bureau, IDE, terminal, opencode), `/raffiner [feature]` — l'agent principal endosse le rôle du raffineur. Là où l'outil permet de choisir l'agent (`claude --agent raffineur`, Tab sous opencode), on peut aussi lancer directement la session sur `raffineur`, puis « je commence [feature] ». Le raffineur mène la conversation (specs via `@doc`, code via `@explorateur`, relecture via `@challenger`) jusqu'au fichier de feature gelé.
2. **Réalisation** (étapes 2-7) : dans une **nouvelle** session (agent par défaut, le Build), `/realiser [feature]` : tests rouges, plan validé, code vert, revue, clôture.

« Consulte le workflow » seul dit où en est une feature et quelle commande lancer. Chaque commande ne charge que le socle commun et **sa** phase.

Pas à pas, retour au raffinement en cas de trou métier, features ouvertes avant ce modèle : `docs/guide.md` § 4.1 et `docs/mise-a-jour.md`.

### Avant : la feuille de route (`/roadmap`)

Les évolutions à venir vivent dans **une liste ordonnée et permanente**, `.agents/feature/ROADMAP.md` : une **carte** par besoin (titre formulé comme un problème, activité du parcours, classe `urgent` / `date fixe` / `standard`, état `prêt` / `à éclaircir` / `bloqué` / `en cours`, source, questions, décisions), un **parking** pour ce qui attend un tiers, le **parcours** de l'utilisateur (activités et tâches, story mapping), des **thèmes** qui regroupent les cartes d'un même grand besoin, des **dépendances** entre cartes, et en tête le **cadre de décision** du projet (qui décide du contenu, ce qui se tranche sans le client, rôle des documents du client, horizon de préparation). Le format est tenu par la commande `workflow-kit roadmap` ; le jugement, par la skill.

1. **`/roadmap ajouter`** : une demande (mail, cahier des charges, retour de recette, idée) devient des cartes classées, sans détail ni solution.
2. **`/roadmap suivante`** : la première carte prête est tirée ; un **petit sujet** (une activité, aucune notion métier nouvelle) part en `/raffiner C-nnn`, un **gros thème** est découpé en cartes, ou cadré (ci-dessous).
3. **`/roadmap préparer`** : sur les prochaines cartes choisies, les questions deviennent des décisions à annoncer (si le cadre le permet) ou un message court au client.
4. **Livraison** : l'étape 7 retire la carte (`roadmap livrer`), par la ligne d'en-tête `> Carte : C-nnn` du fichier de feature.

On ne détaille que ce qui arrive : une liste de demandes ne se cadre jamais d'un bloc. Détail : `docs/guide.md` § 5.10.

### Un gros thème : le cadrer (cadrage PO)

Un thème encore flou ou trop gros pour une seule feature (un module, une refonte, des règles que le client doit trancher) se **cadre** d'abord, en amont du workflow : c'est le travail du Product Owner, d'où le nom. Un cadrage porte sur **un seul** thème, une carte de la feuille de route quand le projet en tient une.

1. **`/cadrage-po [sujet]`** ouvre un **chantier** : un dossier `.agents/feature/<domaine>/<sujet>/` avec trois fichiers temporaires, `SPECS.md` (règles en vigueur, user stories, comportement actuel, questions), `BACKLOG.md` (découpage en lots et releases) et `FICHE-REUNION.md` (support brut de la réunion client).
2. **Les questions** sont le cœur du cadrage : chacune passe de `[INCONNU]` à `[HYPOTHESE]` puis `[VALIDE]`. `@doc` écarte celles que la spec ou une règle `SP-*` tranche déjà ; `@explorateur` établit une seule fois le comportement actuel.
3. **Réunion client**, puis consignation des décisions dans `SPECS.md`.
4. **`/cloturer-chantier`** (session Build, sur « go ») : les décisions deviennent des règles `SP-*` de la spec parallèle, chaque lot devient un fichier `LOT-<nn>-<slug>.md` et une carte de la feuille de route (à la place de celle du thème), les trois fichiers du chantier sont supprimés.
5. **Chaque lot se mène ensuite comme une feature** : `/raffiner le lot <nn> du chantier <sujet>`. Le raffineur refuse un lot tant que le chantier n'est pas clos.

Détail (lentilles de détection des questions, contrôles avant envoi, garde-fous) : `docs/guide.md` § 5.2.

### Après la livraison : recette et dossier client

Une fois la feature en `DONE-*`, le Build **propose** (jamais imposé) :

| Commande | Ce qu'elle produit |
|---|---|
| `/compacter-feature` | Le fichier de feature clos, débarrassé de ce qui ne servait qu'à la réalisation |
| `/recette [feature ou chantier]` | Une **recette manuelle** : scénarios utilisateur (Étant donné / Quand je / Alors je dois voir) tirés des `DONE-*`, jeu de données jetable, fiche de recette à part. Le tout sur une branche `recette/<feature>`, jamais fusionnée vers la production |
| `/recette-navigateur [feature]` | La même recette **jouée par l'agent** dans le navigateur : captures, constats OK / KO, et un PDF de recette en langage métier pour le client, livrés hors dépôt |
| `/spec-pdf-feature [feature]` | La **note de synthèse** du client (PDF : ce que fait le produit, règles en vigueur, état final seulement) et la page « À lire d'abord » du dossier envoyé |
| `/cloturer-recette [feature]` | Une fois la recette close : retire le worktree, son environnement et la branche `recette/<feature>`, sans toucher au dossier de livraison |

Après les constats : un KO est un **défaut**, corrigé tout de suite (`/retouche` ou une feature) ; une remarque qui demande autre chose est une **nouvelle demande**, qui devient une carte (`/roadmap ajouter`).

`/recette` et `/recette-navigateur` viennent du **pack** (skills techno dans `.agents/skills/`, car un jeu de données et un navigateur dépendent de la stack) : complètes dans `laravel-livewire`, en squelette dans `_blank`, absentes d'`electron-react-ts` pour l'instant ; les autres, du `core/`. Détail : `docs/guide.md` § 5.5, 5.7 à 5.9.

## Écrasement & sécurité

| Zone | Emplacement | Si la cible existe |
|---|---|---|
| **Agnostique** | `workflow-kit/core/` (lu en direct) ; `.opencode/` et `.claude/` (générés) | rien à écraser / régénéré à chaque `sync` |
| **Projet** | `.agents/**`, `AGENTS.md` | **jamais écrasé** : version du kit déposée dans `.agents/doublons/` |
| **Copies tenues par le kit** | `.agents/specs/{verifier-spec.mjs,ecrire-une-regle.md}`, `.agents/{verifier-utilitaires.mjs,ecrire-un-utilitaire.md}`, le contenu de `packs/<stack>/copies/`, au même chemin dans le projet (ex. tests d'architecture génériques sous `tests/`) | **toujours écrasées** (committées, à ne pas modifier) ; `check-meta` signale une copie périmée |

- `--force` (ou `--on-conflict overwrite`) écrase aussi les fichiers **projet**.
- `opencode.json` : seuls les `agent.<agent principal>.permission.task` (Build et raffineur : les subagents que chacun peut invoquer) et `instructions` sont fusionnés (`plugin`/`mcp` intacts) ; un agent retiré du kit y perd son autorisation.
- **`.claude/settings.json`** : seules deux clés sont fusionnées, `attribution.commit` (valeur vide : aucune ligne `Co-Authored-By` dans les commits) et `worktree.symlinkDirectories` (y ajoute `workflow-kit` : un worktree créé par Claude Code reçoit un lien vers le kit) ; le reste du fichier n'est jamais touché, un JSON invalide est signalé et laissé tel quel. `attribution: false` est respecté mais jamais écrit (avant Claude Code 2.1.281, il fait ignorer tout le fichier).
- **`.worktreeinclude`** : seul le bloc `# workflow-kit:start … # workflow-kit:end` est géré (copie des agents, skills et commandes générés dans chaque worktree Claude Code) ; les lignes du projet (ex. `.env`) ne sont jamais touchées.
- **`CLAUDE.md`** : seul le bloc entre `<!-- workflow-kit:start … -->` et `<!-- workflow-kit:end -->` est géré par le kit, le reste n'est jamais touché. Si `CLAUDE.md` est un lien (ex. vers `AGENTS.md`), le kit n'y écrit pas.
- **`AGENTS.md`** : le fichier appartient au projet (posé une fois, jamais écrasé), mais son bloc `workflow-kit` est ajouté ou mis à jour à **chaque** `sync`, que le fichier vienne du kit, d'un autre outil ou d'une installation ancienne. Il porte les règles qui n'existent que parce que le workflow existe (workflow présent, règle `SP-*` consignée hors d'une étape de feature, présentation des pauses et des questions) ; AGENTS.md étant lu par tous les outils, le texte y est en clair. Source : `project/AGENTS.bloc.md`. `check-meta` signale un bloc absent, périmé ou doublé ; si `AGENTS.md` est un lien, le kit n'y écrit pas.
- `.claude/` : seul le contenu de `agents/`, `skills/` et `commands/` est gitignoré (`.claude/agents/*`, `.claude/skills/*`, `.claude/commands/*`) ; `.claude/settings.json` et le reste ne le sont pas. Pour versionner un agent, une skill ou une commande à toi, ajoute une exception, par ex. `!.claude/skills/ma-skill/` (elle marche avec `/*`, pas avec `/`). Si le dossier contient déjà des fichiers du projet (ex. skills d'un autre outil), le kit ignore ses propres fichiers un par un plutôt que le dossier.
- `.agents/doublons/` reste visible dans `git status` (à traiter puis supprimer).

## Mise à jour du kit

`workflow-kit/` est un repo git imbriqué, ignoré par le projet : les mises à jour se font avec `git -C workflow-kit fetch` puis `git -C workflow-kit pull`, puis **`workflow-kit sync`**.

- Le contenu **`core/`** (index, règles du Build, workflow, templates) est lu en direct : un `pull` suffit.
- Les adaptateurs (`.opencode/`, `.claude/`) et les **seeds** (`packs/**`, `project/**` vers `.agents/` et `AGENTS.md`) sont **matérialisés** : relancer `sync` après un pull qui les touche.
- **Anti-dérive** : tout **renommage / déplacement / retrait** de fichiers fournis par le kit (core ou seeds) **doit** fournir une **migration** (code dans `lib/migrate.mjs` / `lib/sync.mjs`) **ou** une **note explicite**. `sync` réécrit déjà les anciens chemins `.opencode/…` et `.workflow/…` cités dans `.agents/**.md` et `AGENTS.md`, et supprime les fichiers générés des agents retirés du kit (`RETIRED_AGENTS`, `lib/frontmatter.mjs`) ; toute autre référence laissée vers un ancien chemin devient **morte**.
- **Passage au workflow à deux phases** (agents `specs` et `architect` retirés) : note de migration dans `docs/mise-a-jour.md`.

Procédure détaillée, nuances (quarantaine, `workflow.config.json`, nouvelle session) et pièges : **`docs/mise-a-jour.md`**.

## Worktrees

Un worktree git ne reçoit que les fichiers suivis : ni le kit (dépôt imbriqué, ignoré), ni `.opencode/`, ni les fichiers générés de `.claude/`. Sans eux, une session y tourne sans workflow ; le bloc géré d'`AGENTS.md` le fait remarquer dès le début de session.

- **Claude Code** (session en worktree, sous-agent isolé) : automatique, via `worktree.symlinkDirectories` de `.claude/settings.json` (lien vers le kit) et le bloc de `.worktreeinclude` (fichiers générés copiés).
- **opencode, `git worktree add`**, ou si rien n'a joué : depuis le worktree, `node "$(git rev-parse --path-format=absolute --git-common-dir)/../workflow-kit/bin/workflow-kit.mjs" worktree` (liens vers le kit et `.opencode` du checkout principal, invisibles pour git, idempotent). Sous opencode, cette commande peut servir de script de démarrage des espaces de travail.

Détail et limites (session cloud, conteneur monté sur le checkout principal) : `docs/guide.md` § 3.6.

## Créer un nouveau pack techno

1. Copier `packs/_blank/` vers `packs/<ma-stack>/`.
2. Remplir `agents/` (conventions, architecture, stack, commands, test-rules, workflow-commands, templates…).
3. `workflow-kit init --stack <ma-stack>`.

Voir `packs/_schema.md`.

## Capacités incluses (core/)

- **Workflow feature** : `agent-workflow.md` (étapes 0→7, règles communes), `agent-build.md` (règles communes du Build), `phase-raffinement.md` (étapes 0-1), `phase-realisation.md` (étapes 2-7), `qualite-code.md` (critères de qualité communs), `agents/*.md` (raffineur + 6 subagents).
- **Skills génériques** : `consult-workflow`, `raffiner`, `realiser`, `analyse-flashback`, `cadrage-po`, `doc`, `compacter-feature`, `controle-livraison`, `retouche`, `spec-pdf-feature`, `cloturer-recette` (+ 3 templates ; `spec-pdf-feature` porte ses gabarits (note, page d'accueil) dans `assets/`).
- **Commandes** : `consult-workflow`, `raffiner`, `realiser`, `cadrage-po`, `cloturer-chantier`, `analyse-flashback`, `doc`, `compacter-feature`, `controle-livraison`, `retouche`, `spec-pdf-feature`, `cloturer-recette`. Sous opencode, ce sont des commandes ; sous Claude Code, une commande qui a une skill du même nom est cette skill (`/doc`, …) et n'est pas dupliquée dans `.claude/commands/` ; `cloturer-chantier` (qui charge la skill `cadrage-po`) y est générée. Un pack peut ajouter les siennes (`packs/<stack>/commands/`, ex. `/recette` et `/recette-navigateur` des packs `laravel-livewire` et `_blank`).

## Commandes du CLI

`node workflow-kit/bin/workflow-kit.mjs <commande>` (options et détail : `--help`).

| Commande | Rôle |
|---|---|
| `init` / `sync` | Installer le kit dans un projet / rematérialiser seeds, copies et adaptateurs après un pull |
| `verify` | Audit du kit lui-même (voir « Auditer ») |
| `check <fichiers…>` | Contrôle d'un fichier de feature (jalons 1→2 et 6→7, avant commit, après backtrack) |
| `check-meta` | Fichiers meta du projet : spec parallèle, référence des utilitaires, références mortes, tolérances des tests d'architecture, conventions et sommaire des règles, feuille de route (`--spec`, `--utilitaires`, `--refs`, `--tolerances`, `--conventions`, `--roadmap` pour un seul contrôle) |
| `regles` | Régénère `.agents/regles-architecture.md` depuis les lignes « Règle : » des tests d'architecture |
| `recherches <terme…>` | Ligne « Recherches » du plan (étape 3) : chaque terme cherché au commit courant |
| `tolerances <fichier…>` | Ligne « Tolérances » du plan (étape 3) ; `--bilan` : variation par règle depuis le départ de la branche (revue, étape 5) |
| `derive` | Dérive de la spec (étape 0 de `/raffiner`) : commits d'autres auteurs à relire (`--regles`, `--fichiers`) |
| `compact <fichier>` | Squelette compacté d'un fichier de feature clos (skill `compacter-feature`) ; `--check`, `--dry-run` |
| `worktree` | Équipe un worktree git (voir « Worktrees ») |
| `cloturer-recette <feature>` | Clôture une branche de recette (skill `cloturer-recette`), depuis le checkout principal |
| `roadmap <action>` | Feuille de route (skill `roadmap`) : `ajouter`, `tirer`, `maj`, `retirer`, `livrer`, `show`, `theme`, `parcours`, `regroupements`, `fusionner`, `defusionner`, `renumeroter`, `check` (format, parcours déclaré (activité et tâche contrôlées), deux cartes en cours au plus dont une en réalisation, cartes livrées oubliées, thèmes déclarés, dépendances livrées avant, placées avant et sans cycle, règles `SP-*` en attente sans carte ni feature qui les suit) |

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
21. **Feuille de route** (numéros jamais réutilisés, valeurs fermées, positions, cartes en cours (chevauchement), lien par l'en-tête `> Carte`, livraison et rattrapage, règles en attente sans suivi, thèmes déclarés et retirés une fois vides, dépendances, parcours, candidats au regroupement, fusion et défusion (aller-retour exact), renumérotation d'un numéro en double, valeur `Pour que`).
