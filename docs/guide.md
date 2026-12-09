# Guide du workflow-kit

> Public : toute personne qui découvre le kit (dev, PO, QA).
> But : comprendre ce qu'il y a dans `workflow-kit/`, comment on l'installe, et comment on travaille au quotidien.
> Aucune connaissance préalable de la stack n'est nécessaire pour lire ce document.

---

## 1. À quoi sert le kit ?

Le workflow-kit apporte, à **n'importe quel projet** et **n'importe quelle stack**, une même façon de travailler :

- un **workflow de feature en 8 étapes** (0→7), avec TDD strict et pauses de validation ;
- **deux agents principaux** — le raffineur (étapes 0-1) et le Build (étapes 2-7) — et **6 subagents spécialisés** (doc, explorateur, challenger, tests, dev, revue) ;
- des **skills** transverses : consulter le workflow, cadrer un sujet métier (PO), diagnostiquer un ticket antidaté, répondre à une question métier ;
- une **mémoire projet** : glossaire, conventions, spec officielle + **spec parallèle** (`SP-*`).

La promesse : la logique de travail est écrite **une fois**, dans le kit, et se réutilise partout.

---

## 2. Architecture & notion d'agnostisme

### 2.1 Les couches

Le kit sépare des choses qui ne doivent jamais se mélanger :

```
workflow-kit/                    (dépôt git IMBRIQUÉ, ignoré par le projet)
├─ core/          → lu EN DIRECT   à <projet>/workflow-kit/core/   (AGNOSTIQUE : techno + projet + outil IA)
├─ adapters/      → génèrent       <projet>/.opencode/ et/ou <projet>/.claude/  (un adaptateur par outil IA)
├─ packs/<stack>/ → copié dans     <projet>/.agents/     (TECHNO : Laravel, React…)
├─ project/       → copié dans     <projet>/.agents/     (GÉNÉRIQUE : glossaire, specs)
├─ bin/ lib/      → outillage Node : `workflow-kit init | sync | verify`
└─ docs/          → documentation du kit (ce fichier, mise-a-jour.md)
```

Et côté projet consommateur :

```
<projet>/
├─ workflow-kit/            # le kit, gitignoré par le projet ; son core/ est lu en direct
├─ .opencode/               # GÉNÉRÉ (runtime opencode), gitignoré : agents, commandes, skills
├─ .claude/                 # runtime Claude Code : agents, skills, commandes GÉNÉRÉS (agents/*, skills/*, commands/* gitignorés)
├─ .agents/                 # COMMITÉ : conventions, glossaire, specs, templates…
├─ AGENTS.md                # COMMITÉ
├─ CLAUDE.md                # COMMITÉ : un bloc géré par le kit (runtime claude)
└─ opencode.json            # COMMITÉ : permissions subagents + instructions (runtime opencode)
```

Le projet choisit son runtime à l'installation : `opencode`, `claude`, ou `both`.

### 2.2 Ce que veut dire « agnostique »

- **`core/` ne connaît ni la techno, ni le métier, ni l'outil IA.** Il parle de **rôles génériques** : « le fichier de conventions », « la stack », « le spec officiel », « l'outil de délégation de sous-agent ». Il référence des **noms de fichiers fixes** (interface stable : `conventions.md`, `architecture.md`, `stack.md`…) mais jamais leur contenu. Chaque projet les remplit à sa façon.
- **Les agents sont écrits une seule fois**, dans un format neutre (`name`, `description`, `tools: {read: allow, shell: deny…}`). Chaque adaptateur les traduit dans le format de son outil.
- **`packs/<stack>/` ne connaît que la techno, jamais le métier.** Le pack `laravel-livewire/` décrit Laravel/Livewire/PHPUnit, mais aucun nom d'entité métier.
- **`project/` est générique à tout projet** : glossaire, spec, spec parallèle, `AGENTS.md`.

> **Règle d'or :** le kit ne contient jamais de contenu propre à un projet, et un pack ne contient jamais de métier. Le `core/` est en plus agnostique de la techno et de l'outil IA.

### 2.3 Le modèle « kit imbriqué + adaptateurs »

- `workflow-kit/` est un **dépôt git imbriqué**, ignoré par le projet. On le met à jour avec `git -C workflow-kit …`.
- Le **cœur** (index, règles du Build, workflow, templates) n'est ni copié ni lié : les textes le citent à `workflow-kit/core/…`, il est donc **LIVE**.
- `.opencode/` et `.claude/` sont **générés** depuis `core/` par `workflow-kit sync` : un changement des agents, skills ou commandes demande de relancer `sync`.
- Le **projet ne commite que ce qui lui est propre** : `.agents/`, `AGENTS.md`, `CLAUDE.md`, `opencode.json`, `.gitignore`. Rien d'agnostique.

Contraste à retenir :

| | `workflow-kit/core/` | `.opencode/`, `.claude/` | `.agents/` |
|---|---|---|---|
| Nature | cœur lu en direct | fichiers générés | copie matérialisée |
| Contenu | agnostique | agnostique, au format de l'outil | propre au projet |
| Commité ? | non (le kit est gitignoré) | non (gitignore) | oui |
| Mise à jour | live (pull du kit) | relancer `sync` | relancer `sync` si le seed change |

---

## 3. Installation : comment et ce que ça fait

### 3.1 Point d'entrée

Une CLI Node (Node ≥ 18.3, aucune dépendance ; liste complète : `--help`), `workflow-kit/bin/workflow-kit.mjs` :

- **Nouveau projet** : `init` (interactif si les options manquent).
- **Mise à jour des seeds et régénération des adaptateurs** : `sync`.
- **Audit du kit** : `verify`.
- **Contrôle d'un fichier de feature** : `check <fichier>` ; fichiers meta du projet seuls : `check-meta` (skill `controle-livraison`) : spec parallèle (`--spec`), référence des utilitaires (`--utilitaires`, si elle déclare le format `.agents/ecrire-un-utilitaire.md` : titres, champs, sommaire `.agents/reference-utilitaires-sommaire.md` à jour (régénéré par `node .agents/verifier-utilitaires.mjs --sommaire`), méthodes citées déclarées dans le code, ni numéro de ligne ni historique), références mortes (`--refs`).
- **Dérive de la spec** (étape 0 de `/raffiner`) : `derive --regles <SP-*> --fichiers <chemins>` liste les commits d'autres auteurs à relire.
- **Sans le kit** (collaborateur, session cloud) : la synchronisation pose dans le projet des copies autonomes, toujours écrasées, à ne pas modifier : `.agents/specs/verifier-spec.mjs` (contrôle de la spec parallèle, tests cités compris, Node seul, toute techno) et `.agents/specs/ecrire-une-regle.md` (format d'une entrée) ; `.agents/verifier-utilitaires.mjs` (contrôle de la référence des utilitaires, méthodes citées comprises, Node seul, toute techno) et `.agents/ecrire-un-utilitaire.md` (format d'une entrée, lecture). `check-meta` signale une copie périmée.
- **Plan et revue** (étapes 3 et 5) : `recherches <terme…>` écrit la ligne « Recherches » du plan, `tolerances <fichier…>` la ligne « Tolérances » (`--bilan` : variation par règle depuis le départ de la branche, pour la revue) ; `regles` régénère le sommaire `.agents/regles-architecture.md` depuis les tests d'architecture.
- **Compaction d'un fichier de feature clos** : `compact <fichier>` (skill `compacter-feature`).
- **Worktree** : `worktree` équipe un worktree git (voir § 3.6).
- **Clôture d'une recette** : `cloturer-recette <feature>` (skill `cloturer-recette`), depuis le checkout principal.

Exemple :

```bash
node workflow-kit/bin/workflow-kit.mjs init --target C:\www\mon-projet --stack laravel-livewire --name mon-projet --runtime both --kit-repo https://github.com/<compte>/workflow-kit.git
```

Si le kit n'est pas encore dans le projet, lancer la commande depuis une copie du kit ; `init` le place dans `<projet>/workflow-kit/`.

### 3.2 Ce que fait l'installation, dans l'ordre

1. **Place le kit** dans `<projet>/workflow-kit/` (clone, sinon copie locale sans `.git`) et enregistre la stack et les runtimes dans `workflow.config.json`.
2. **Matérialise les seeds** : `packs/<stack>/agents/**` + `project/agents/**` → `.agents/`, et `project/AGENTS.md` → `AGENTS.md`. Ajoute ou met à jour ensuite le bloc géré d'`AGENTS.md` (`project/AGENTS.bloc.md`), même quand le fichier existait déjà.
3. **Génère les adaptateurs** demandés :
   - `opencode` : `.opencode/{agents,command,skills}` (commandes du core et du pack) et fusion de `opencode.json` (permissions `agent.<agent principal>.permission.task` des subagents du Build et du raffineur, `instructions: [".agents/workflow-commands.md"]`). Le reste (`plugin`, `mcp`) est préservé.
   - `claude` : `.claude/{agents,skills,commands}` (une commande qui a une skill du même nom n'est pas dupliquée), un bloc géré dans `CLAUDE.md` (imports `@AGENTS.md` et `@.agents/workflow-commands.md`) et un dans `.worktreeinclude`, et dans `.claude/settings.json` les seules clés `attribution.commit` et `worktree.symlinkDirectories` (voir § 3.6). Le reste de ces fichiers n'est jamais touché.
4. **Complète le `.gitignore`** : `workflow-kit` (sans `/` final, pour couvrir aussi le lien d'un worktree ; une ancienne ligne `workflow-kit/` est élargie sur place en `workflow-kit`, pas doublée, de même pour `.opencode/`), `.opencode`, et pour Claude `.claude/agents/*`, `.claude/skills/*` et `.claude/commands/*` (le reste de `.claude/`, par ex. `settings.json`, n'est pas ignoré ; pour versionner un agent ou une skill à toi, ajoute une exception `!.claude/skills/ma-skill/`).
5. **Réécrit les anciens chemins** `.opencode/…` et `.workflow/…` cités dans `.agents/**.md` et `AGENTS.md` (voir `docs/mise-a-jour.md`, « Migration »).
6. **Crée `.agents/feature/`** et affiche la checklist post-installation.

### 3.3 Sécurité d'écrasement

| Zone | Emplacement | Si la cible existe déjà |
|---|---|---|
| **Agnostique** | `workflow-kit/core/` (lu en direct), `.opencode/` et `.claude/` (générés) | rien à écraser / régénéré à chaque `sync` |
| **Projet** | `.agents/**`, `AGENTS.md` | **jamais écrasé** : la version du kit part en quarantaine dans `.agents/doublons/` |

- `--force` (ou `--on-conflict overwrite`) écrase aussi les fichiers projet.
- `.agents/doublons/` reste visible dans `git status` (à traiter à la main, puis supprimer).
- `CLAUDE.md` : seul le bloc entre les marqueurs `<!-- workflow-kit:start -->` et `<!-- workflow-kit:end -->` est géré par le kit. Si `CLAUDE.md` est un lien (par ex. vers `AGENTS.md`), le kit n'y écrit pas.
- `AGENTS.md` : jamais écrasé, mais son bloc `workflow-kit` (règles du workflow : workflow présent, règle `SP-*` consignée hors d'une étape de feature, présentation des pauses et des questions) est ajouté ou mis à jour à chaque `sync`. C'est le seul fichier lu par tous les outils, y compris ceux d'un collègue qui ne suit pas le workflow : une règle née du workflow va dans `project/AGENTS.bloc.md`, jamais dans le modèle `project/AGENTS.md`, que les projets déjà installés ne reçoivent pas. `check-meta` signale un bloc absent ou périmé.

### 3.4 Après l'installation (manuel)

- Remplir `.agents/domain-glossary.md`, `conventions.md`, `architecture.md`, `stack.md`, `commands.md`.
- Déposer les specs officielles dans `.agents/specs/spec.txt`.
- Si stack `_blank` : compléter `.agents/` puis créer/adopter un pack.

### 3.5 Mise à jour du kit

```bash
git -C workflow-kit fetch
git -C workflow-kit pull
node workflow-kit/bin/workflow-kit.mjs sync
```

- `core/` a bougé → le cœur est déjà à jour (lu en direct) ; lancer `sync` pour régénérer `.opencode/` et `.claude/`, puis repartir sur une **nouvelle session** de l'outil (config, agents, skills et commandes sont lus au démarrage).
- `packs/` ou `project/` ont bougé → `sync` aussi.

Détails, nuances et pièges : `docs/mise-a-jour.md`.

### 3.6 Worktrees

Un worktree git ne reçoit que les fichiers suivis : ni le kit (dépôt imbriqué, ignoré), ni `.opencode/`, ni les agents et skills générés dans `.claude/`. Sans eux, une session y tourne sans workflow. Le garde-fou du bloc `workflow-kit` d'`AGENTS.md` le fait remarquer dès le début de session.

| Worktree créé par | Ce qui l'équipe |
|---|---|
| Claude Code (session en worktree, `claude --worktree`, sous-agent isolé) | automatique : `worktree.symlinkDirectories` de `.claude/settings.json` lie le kit ; le bloc de `.worktreeinclude` copie les agents et skills générés |
| opencode (espaces de travail) | régler le script de démarrage du projet dans opencode sur `node <checkout principal>/workflow-kit/bin/workflow-kit.mjs worktree` |
| `git worktree add`, ou si rien de ce qui précède n'a joué | depuis le worktree : `node "$(git rev-parse --path-format=absolute --git-common-dir)/../workflow-kit/bin/workflow-kit.mjs" worktree` |

La commande `worktree` lie `workflow-kit` et `.opencode` à ceux du checkout principal (jonction sous Windows, sans droit particulier ; lien symbolique ailleurs), copie les fichiers générés absents de `.claude/`, et ajoute les deux liens à `info/exclude` (partagé par tous les worktrees) : ils restent invisibles pour git, même sur une branche dont le `.gitignore` est antérieur. Elle est idempotente et sans effet dans le checkout principal.

Limites : une session cloud n'a pas de checkout principal, donc pas de kit ; en worktree, un conteneur Docker monté sur le checkout principal teste le code du principal, pas celui du worktree.

---

## 4. Le workflow d'une feature (étapes 0→7)

Deux phases, chacune dans sa session. **Raffinement** (étapes 0-1) : l'utilisateur parle directement au **raffineur**, agent principal qui délègue la lecture des specs (`@doc`), du code (`@explorateur`) et la relecture à froid des GWT (`@challenger`). **Réalisation** (étapes 2-7) : l'agent **Build** délègue chaque étape à un **subagent** via l'outil de délégation (`Task` sous opencode, `Agent` sous Claude Code).

| # | Étape | Agent | Livrable | Pause |
|---|---|---|---|---|
| 0 | Compréhension | raffineur (+ `@doc`, `@explorateur`) | Synthèse spec / code + questions | **OUI** |
| 1 | Given/When/Then + challenge | raffineur (+ `@challenger`) | Scénarios + edge cases + écarts arbitrés | **OUI** |
| 2 | Test ROUGE | `@test` | Tests qui échouent | auto (jalon) |
| 3 | Plan | `@dev` | Arbre de flux + fichiers + choix + signatures publiques | **OUI** |
| 4 | Dev VERT | `@dev` (repris) | Code minimal qui passe + écarts au plan | auto (jalon) |
| 5 | Revue qualité | `@review` | Checklist + plan de refacto + décisions techniques | **OUI** |
| 6 | Résumé métier + nuances | Build | `## Résumé métier` + `SP-*` | **OUI** |
| 7 | DONE | Build | Renommage `DONE-<slug>.md` | auto |

**À la livraison** (hors étapes) : le Build propose de **compacter** le fichier clos (skill `compacter-feature`, § 5.5). On garde ce qui a une valeur d'apprentissage, on retire ce qui ne servait que pendant la réalisation.

### 4.1 Mener une feature, pas à pas

Le fichier `.agents/feature/<slug>.md` fait le lien entre les deux sessions : chacune y lit l'état (`## Progression`) et y écrit son travail.

**1. Ouvrir une session de raffinement**

| Outil | Comment |
|---|---|
| Partout (application de bureau, IDE, terminal, opencode) | `/raffiner [feature]` : l'agent principal endosse le rôle du raffineur |
| Terminal Claude Code | ou `claude --agent raffineur`, puis « je commence [feature] » |
| opencode | ou l'agent `raffineur` choisi avec **Tab**, puis « je commence [feature] » |

Pour un lot issu d'un cadrage PO : « le lot X du chantier Y » à la place du nom. Si le chantier n'est pas clos (`SPECS.md` encore présent), le raffineur s'arrête et demande `/cloturer-chantier` dans une session Build. Sinon il renomme `LOT-<nn>-<slug>.md` en `<nn>-<slug>.md` et charge la phase raffinement.

Lancée sur l'agent `raffineur`, la session a ses outils restreints par l'outil (pas de code, pas de test) ; par `/raffiner`, l'agent garde ses outils et ces limites tiennent par la règle.

**2. Raffiner (étapes 0-1), en conversation**

- **Compréhension** : le raffineur interroge `@doc` (spec, spec parallèle, glossaire) et `@explorateur` (code, tests, contraintes), puis s'arrête sur une synthèse : ce que dit la spec, ce que fait le code, les questions bloquantes (**arrêt 1**).
- **Rédaction** : GWT et edge cases écrits avec toi ; le raffineur relance une recherche ciblée dès qu'un point est contesté.
- **Challenge** : `@challenger` relit les GWT contre le code ; tu arbitres chaque écart.
- **Gel** : contrôle de la Definition of Ready, puis ta validation (**arrêt 2**). Le raffineur annonce que le fichier est prêt.

**3. Ouvrir une session de réalisation**

Une **nouvelle** session sur l'agent par défaut (le Build) : opencode, l'agent `build` ; Claude Code, application de bureau ou `claude`. Puis : `/realiser [feature]`. La skill vérifie que le raffinement est gelé (Progression, contrôle de la Definition of Ready), puis charge le socle et la phase réalisation.

**4. Réaliser (étapes 2-7)**

- **Tests rouges** (`@test`), puis enchaînement automatique sur le **plan** de `@dev` : tu le valides (**pause 3**).
- **Code vert** (`@dev` repris) : un écart mineur au plan est déclaré, un écart majeur l'arrête et te revient.
- **Revue** (`@review`) : plan de refacto éventuel et **récapitulatif technique** (utilitaires, conventions) — tu contestes ce que tu veux, le reste est accepté (**pause 5**).
- **Clôture** (Build) : test global, résumé métier et nuances `SP-*` (**pause 6**), passage DONE, proposition de commit puis de compaction.
- **Après la livraison** (sur proposition, jamais imposé) : recette manuelle (`/recette` : fiche à part et seeder jetable sur la branche `recette/<feature>`, pour une feature, ou pour un chantier une fois son dernier lot livré), recette jouée par l'agent (`/recette-navigateur` : captures, constats, PDF de recette pour le client), puis note de synthèse et page d'accueil du dossier client (`/spec-pdf-feature`).

**Trou métier pendant la réalisation** (comportement que les GWT ne spécifient pas) : retour au raffineur sur le seul point en question — `/raffiner` dans une nouvelle session, ou rebasculer sur `raffineur` avec Tab (opencode), ou `claude --agent raffineur`. Il met les GWT à jour et refait un gel limité ; la réalisation reprend dans une nouvelle session (`/realiser [feature]`), à `@test` sur les scénarios touchés. Une simple formulation se corrige sur place par le Build.

**Reprendre une feature** dans une nouvelle session : `/raffiner [feature]` ou `/realiser [feature]` selon sa phase. Si tu ne sais plus où elle en est : « consulte le workflow » — il lit la Progression et te dit quelle commande lancer, sans rien démarrer.

### 4.2 Règles structurantes

- **Anti-chaînage** : jamais deux étapes « à décision sémantique » (0, 1, 3, 5, 6) dans le même tour ; il faut un « go » explicite. Seuls les auto-gates 2→3 et 4→5 enchaînent automatiquement, et **seulement si le jalon est OK**.
- **TDD** : le code n'est écrit qu'après avoir vu les tests 🔴.
- **Une conversation reste là où est son contexte** : les specs se discutent avec le raffineur (session de raffinement), jamais par l'intermédiaire du Build.
- **Plan validé** (pause 3) : `@dev` déclare ses écarts mineurs dans `### Écarts au plan` ; un écart majeur (fichier ou couche non prévu, signature publique modifiée, réutilisation abandonnée) l'arrête et passe par toi.
- **Métier / technique** : tu tranches le métier un à un (spec parallèle, glossaire) ; l'équipe tranche le technique (utilitaires, conventions), récapitulé à la pause 5 et accepté sauf contestation.
- **Test global** : réservé au Build, **une seule fois**, après que `## Progression` (lignes 0–5) est entièrement OK et que le plan de refacto de l'étape 5 est vide. Max 2 par feature.
- **Spec parallèle `SP-*`** (`.agents/specs/spec-parallele.md`) : les règles métier validées qui amendent le spec officiel **priment** dessus. Écrites uniquement par le Build à l'étape 6, après « go ».
- **Pauses** : l'agent s'arrête, présente le livrable, attend une réponse. « stop » / « pause » interrompt immédiatement toute action.
- **Suivi** : tout vit dans `.agents/feature/<slug>.md` (template `core/templates/feature.md`), notamment le tableau `## Progression`.

### 4.3 Les agents (`core/agents/*.md`)

| Agent | Étapes | Rôle | Permissions |
|---|---|---|---|
| raffineur (agent principal) | 0-1 | Mener le raffinement avec l'utilisateur, rédiger les GWT | read, edit (.md), task, shell (contrôle), web (ciblé, sourcé) |
| `@doc` | 0-1 (mode raffinement) + hors workflow | Specs, spec parallèle, glossaire (lecture seule) | read, glob, grep |
| `@explorateur` | 0 | Faits sur le code existant (lecture seule) | read, glob, grep |
| `@challenger` | 1 | Écarts entre les GWT et le code (lecture seule) | read, glob, grep |
| `@test` | 2 | Écrire les tests | read, edit, shell |
| `@dev` | 3-4 | Rédiger le plan, puis implémenter le code minimal | read, edit, bash |
| `@review` | 5 | Revue qualité + plan de refacto + récapitulatif technique | read, bash, grep |

Ils ne s'invoquent **pas** entre eux : seul l'agent principal de la session (raffineur ou Build) orchestre. L'utilisateur peut aussi les appeler manuellement avec `@nom`.

### 4.4 Les 12 skills (`core/skills/*/SKILL.md`)

Chargées **à la demande** (via leur `description`), jamais systématiquement. Chaque skill est **invocable directement par l'utilisateur** : en la nommant en langage naturel, ou via sa **slash-commande** `/nom` (voir § 4.5).

- `consult-workflow` — socle commun du lazy-loading ; seul, dit où en est une feature et quelle commande lancer. → `/consult-workflow`
- `raffiner` — fait endosser le rôle du raffineur à l'agent principal (session non lancée sur l'agent raffineur). → `/raffiner`
- `realiser` — point d'entrée de la réalisation : garde-fous, socle et phase réalisation. → `/realiser`
- `backlog` — backlog du projet : ajouter une demande en cartes, tirer la carte suivante, préparer les prochaines (§ 5.10). → `/backlog`
- `cadrage-po` — patron PO amont d'un gros thème (SPECS / LIVRAISON / FICHE-REUNION), et sa clôture. → `/cadrage-po`, `/cloturer-chantier`
- `analyse-flashback` — analyse du code à une date passée via tags prod. → `/analyse-flashback`
- `doc` — questions métier, réponse sourcée en 2 blocs. → `/doc`
- `compacter-feature` — compaction d'un fichier de feature clos. → `/compacter-feature`
- `controle-livraison` — contrôle mécanique d'un fichier de feature (Progression, Definition of Ready, traces non tranchées, fichiers meta). → `/controle-livraison`
- `retouche` — petite modification hors workflow, menée par l'agent principal seul ; sur demande explicite uniquement (§ 5.6). → `/retouche`
- `spec-pdf-feature` — dossier client d'une feature livrée : note de synthèse (PDF) et page « À lire d'abord » : règles en vigueur, langage métier, état final seulement (§ 5.7). → `/spec-pdf-feature`
- `cloturer-recette` — clôture d'une recette livrée : environnement du worktree, worktree, branche `recette/<feature>` locale et distante, résidus (§ 5.9). → `/cloturer-recette`

### 4.5 Les 13 slash-commandes (`core/commands/*.md`)

Chaque skill du kit dispose d'une **slash-commande** `/nom` : c'est le raccourci avec lequel l'utilisateur l'invoque directement. La commande charge la skill correspondante (`/cloturer-chantier` charge `cadrage-po` pour sa clôture) :

| Commande | Skill chargée |
|---|---|
| `/consult-workflow` | `consult-workflow` |
| `/raffiner` | `raffiner` |
| `/realiser` | `realiser` |
| `/backlog` | `backlog` |
| `/cadrage-po` | `cadrage-po` |
| `/cloturer-chantier` | `cadrage-po` (§ « Clôture du chantier ») |
| `/analyse-flashback` | `analyse-flashback` |
| `/doc` | `doc` |
| `/compacter-feature` | `compacter-feature` |
| `/controle-livraison` | `controle-livraison` |
| `/retouche` | `retouche` |
| `/spec-pdf-feature` | `spec-pdf-feature` |
| `/cloturer-recette` | `cloturer-recette` |

Elles prennent `$ARGUMENTS` et demandent la précision manquante si besoin.

Un pack peut ajouter des commandes pour ses skills techno (`packs/<stack>/commands/*.md`, générées au même endroit) : les packs `laravel-livewire` et `_blank` fournissent `/recette` (skill `recette`, `.agents/skills/recette/SKILL.md`) et `/recette-navigateur` (skill `recette-navigateur` : la recette jouée par l'agent dans le navigateur, avec captures, constats et un PDF de recette écrit pour la cliente) ; voir § 5.8.

### 4.6 Fichiers du projet (`.agents/`) et leur rôle

Fichiers-rôles **fixes** que le `core/` référence en dur :

`conventions.md`, `architecture.md`, `stack.md`, `commands.md`, `test-rules.md`, `ui-rules.md`, `component-rules.md`, `templates-index.md` (+ `templates/`).

Fichiers-mémoire :

`domain-glossary.md`, `specs/{spec.txt, spec-parallele.md, README.md}`, `reference-utilitaires.md`, `workflow-commands.md`, `feature/`, et les skills techno `skills/{tests,recette,recette-navigateur,migrate-fresh}/SKILL.md`.

---

## 5. Les skills expliquées, avec exemples

### 5.1 `consult-workflow`, `raffiner`, `realiser` — lazy-loading par phase

**But** : conserver la conscience projet sans tout charger. Chaque session ne lit que le **socle** commun et **sa** phase.

```
SOCLE (consult-workflow)            index.md · agent-workflow.md · agent-build.md · feature active (par sections)
  ├─ /raffiner [feature]   (raffiner) → + phase-raffinement.md + rôle du raffineur
  └─ /realiser [feature]   (realiser) → + phase-realisation.md (après garde-fous : session neuve,
                                          raffinement gelé, Definition of Ready)
```

**« Consulte le workflow » seul** : charge le socle, lit la Progression et dit **où en est la feature et quelle commande lancer** — sans charger de phase ni changer de rôle.

**Ce qui se charge conditionnellement** : avant un run de test → `.agents/skills/tests/SKILL.md` ; sinon selon la table de `index.md` et l'étape **en cours**.

**Ce qui ne se charge JAMAIS** : les prompts `agents/*.md` (auto-injectés à la délégation ; seule exception, `raffineur.md` lu par `raffiner`), la phase qui n'est pas celle de la session, `ui-rules` / `component-rules`, `reference-utilitaires` en entier, les `DONE-*`, les docs de chantier PO (`SPECS.md` / `LIVRAISON.md` / `FICHE-REUNION.md`), les maquettes.

**Exemple** : `/raffiner remboursement` — le socle, `phase-raffinement.md`, le rôle du raffineur. Plus tard, dans une **nouvelle** session, `/realiser remboursement` — le socle et `phase-realisation.md` ; le Build reprend à l'étape 2. Chacun travaille sur l'étape **en cours** du tableau Progression — pas les étapes futures.

### 5.2 `cadrage-po` — cadrer un sujet métier avant de coder

**But** : la phase **PO amont**, avant de découper un sujet en features exécutables.

**Déclencheur** : une carte de gros thème tirée du backlog (§ 5.10), « je commence [sujet] » en mode cadrage, « mets en place le chantier PO », « prépare une réunion cliente sur [sujet] ». **Un seul thème** par chantier : une liste de demandes (cahier des charges, série de retours) passe d'abord par `/backlog ajouter`. Le **cadre de décision** du backlog trie les questions : ce qu'il permet de trancher devient une décision interne annoncée au client, la fiche de réunion ne garde que ce que seul le client peut trancher.

**Le patron** : un **dossier de chantier** `<domaine>/<sujet>/` avec 3 fichiers :

| Fichier | Rôle | Public |
|---|---|---|
| `SPECS.md` | Référentiel consolidé (8 sections) | Cliente |
| `LIVRAISON.md` | Plan de livraison des lots + releases | Dev |
| `FICHE-REUNION.md` | Support de réunion brut | Cliente (réunion) |

**Le cœur** : le **système de questions Q**, avec un cycle de vie `[INCONNU]` → `[HYPOTHESE]` → `[VALIDE]`. Les Q sont détectées via 7 « lentilles » : grille CRUD × entités, marqueurs d'ambiguïté, diff spec↔code, analogies inter-domaines, grille des frontières, test des GWT, revue 3-amigos. Le DoD ne porte pas sur « on a toutes les Q » (impossible) mais sur « on a appliqué toutes les lentilles ». **Avant** toute Q, l'agent `@doc` fait l'inventaire des règles en vigueur (`SP-*`, spec, glossaire), recopié en § 3 ; **chaque** Q créée ou modifiée est filtrée par `@doc` (déjà tranchée → règle ou correction, pas de Q ; en partie → seule la part ouverte ; proposition contraire à une `SP-*` → interdite sauf « Revient sur `SP-xx` ») ; le comportement actuel est établi **une seule fois** par `@explorateur` (constats vérifiés en § 5, avec le chemin réel dans l'interface), et les contextes ne citent que ces constats ; avant l'envoi, **un passage** de contrôle (`@doc` sur les règles, contextes comparés aux constats), avec un **seuil de gravité** (seuls bloquent : question déjà tranchée, décision mal attribuée, contradiction tue, fait faux) et au plus un repassage.

**Flux** :

```
1. Cadrage PO            → SPECS (§3 règles, §4 US, §5 existant, §6 Q)
2. Réunion cliente       → FICHE-REUNION (décisions)
3. Consignation          → SPECS §6 (tags + décisions) + §8 (SP-* préparés)
4. Clôture du chantier   → /cloturer-chantier (session Build, sur « go ») :
                           SP-* dans la spec parallèle, un LOT-<nn>-<slug>.md et une carte par lot,
                           suppression de SPECS, LIVRAISON, FICHE-REUNION
5. Exécution             → /raffiner <lot> (LOT- retiré) + workflow 0→7
```

**Exemple** : « je commence le cadrage du module abonnements ». La skill instancie les 3 templates, pose les questions par lentilles (ex. « que se passe-t-il si on supprime un abonné ? » → Q `[INCONNU]`), les tranche en réunion, puis la clôture les reporte en `SP-*` dans la spec parallèle, crée un fichier `LOT-*` par lot et supprime les trois fichiers du chantier.

**Garde-fous** : pas d'invention de règle (ambigu → `[INCONNU]` + question) ; pas de question déjà répondue par une `SP-*` ou la spec ; pas de `SP-*` sans « go » ; `FICHE-REUNION.md` reste brut (la consignation se fait dans `SPECS §6`) ; les docs de chantier ne sont **jamais** préchargés, sont temporaires (supprimés à la clôture) et ne sont jamais cités hors de leur dossier ; le raffineur ne démarre aucun lot d'un chantier non clos.

### 5.3 `analyse-flashback` — diagnostiquer un ticket antidaté

**But** : comprendre le code **tel qu'il était** à une date passée, quand un comportement s'est produit à une date antérieure.

**Déclencheur / exemple typique** : « une facture n'est pas passée au mois d'août alors qu'on est en octobre ».

**Garde-fous** :
1. **Lecture seule** : `git show`, jamais de checkout ni de création de branche.
2. Alerter si la date fournie est **postérieure au dernier tag**.
3. Alerter si **aucun tag** de production n'existe.

**Workflow** :

1. Déterminer la date cible (mois seul → dernier jour du mois ; date floue → demander).
2. Trouver le tag prod le plus récent ≤ date cible : `git tag --sort=-creatordate`.
3. Lister / lire le code depuis le tag : `git ls-tree -r --name-only <tag>`, `git show <tag>:<path>`.
4. Comprendre la logique métier de l'époque.
5. Comparer avec maintenant : `git diff <tag>..HEAD -- <path>`, `git log <tag>..HEAD --oneline -- <path>`.
6. Produire un diagnostic structuré : Contexte / Code à cette date / Changements depuis / Hypothèse.

### 5.4 `doc` — répondre à une question métier, sourcée

**But** : répondre aux questions clientes / « comment ça marche X ? », **sans toucher au code**.

**Sources**, dans l'ordre de primauté :
1. `.agents/specs/spec-parallele.md` (les `SP-*` **priment** sur le spec officiel) ;
2. `.agents/specs/spec.txt` (spec officiel — **jamais** le PDF) ;
3. `.agents/domain-glossary.md` (définitions d'entités).

**Format obligatoire — deux blocs** :

```markdown
**Ce que dit la spec** *(officiel)* :
- <règle/flux en langage métier> — réf. <section, p. X>
- Si le spec ne traite pas le point : « La spec ne traite pas ce point. »

**Ce qui a été ajouté aux specs** *(spec parallèle)* :
- `SP-XXX` (validé YYYY-MM-DD) : <règle ajoutée/amendée, langage métier>
- Si aucun amendement : « Aucun ajout — la spec officielle fait foi. »
```

**Exemple** : « comment sont calculés les frais de dossier ? » → bloc 1 cite la page du spec officiel, bloc 2 signale un `SP-012` qui amende ce calcul.

**Règles** : pas de mélange entre les deux blocs ; incertitude → une seule ligne `⚠️ Zone d'ombre : …` ; règle durable non consignée → terminer par `[À CONSIGNER]` ; **aucune invention**. **Interdits** : modifier un fichier, lire le PDF, dumper le `.txt` entier, lancer une commande.

### 5.5 `compacter-feature` — dépolluer un fichier de feature clos

**But** : un `DONE-*` (ou `ABANDON-*`, `IRREPRODUCTIBLE-*`) garde par défaut tout le document de travail. La skill le réduit à ce qui **sert encore aux agents après coup**.

**On garde** : le pourquoi (ADR, registre des décisions datées), le comportement garanti (scénarios GWT), le parcours dans le code (arbre de flux), la dette connue, les leçons de réalisation, les vigilances résiduelles, la recette manuelle.

**On retire** : le pilotage (Progression, texte des questions, contrat, fichiers prévus, checklists, revue) et les **copies** d'une source qui fait foi (spec parallèle, fichiers-rôles, référence des utilitaires, backlog), qui deviennent fausses quand la source évolue.

**Garde-fous** : identifiants cités ailleurs préservés ; rien de transversal supprimé sans être consigné ailleurs ; nom de fichier inchangé ; diff validé par l'utilisateur, commit sur demande explicite.

**Mécanique / jugement** : `workflow-kit compact <fichier>` écrit le squelette (sections reprises recopiées à l'octet près, sections à rédiger marquées `[À COMPLÉTER]`, résiduel, blocs libres et renvois externes listés) ; l'agent rédige les sections marquées et tranche chaque bloc libre (gardé, ou cité avec son motif dans la ligne « Écarté à la compaction ») ; `workflow-kit compact <fichier> --check` bloque toute section reprise modifiée ou incomplète, tout arbre de flux absent, tout bloc libre non tranché et toute dette reprise par un lot à venir qui n'est pas recopiée dans le fichier de ce lot (le contrôle de livraison fait de même pour un edge case non couvert : un fichier clos n'est lu que sur recherche ciblée, le lot visé ne verrait pas le report).

**Pourquoi c'est fiable** : ce qui se garde a un **emplacement fixe dans le gabarit de feature**, rempli pendant la réalisation (`## Registre des décisions` tenu par l'agent principal à chaque pause, `## Clé de lecture des scénarios` par le raffineur, `### Arbre de flux` par `@dev` dans le plan) ; un arbre écrit ailleurs est repéré par son contenu ; ce que le gabarit ne prévoit pas doit être tranché explicitement.

**Exemple** : « compacte DONE-paiement-par-lot ». Le script produit le squelette, l'agent rédige dette, vigilances et traçabilité à partir du résiduel, le contrôle passe, puis le diff est présenté.

### 5.6 `retouche` — petite modification hors workflow

**But** : traiter une petite modification sans rouvrir le workflow (ni fichier de feature, ni GWT, ni sous-agents, ni pauses), sans retaper à chaque fois les mêmes consignes. C'est **l'utilisateur** qui décide qu'il s'agit d'une retouche, en tapant `/retouche` : la skill ne se choisit jamais d'elle-même.

**Les cinq règles, par ordre d'importance** :
1. **Les usages d'abord** : avant de modifier une méthode, un composant, une vue ou un libellé existant, chercher ses usages. C'est là que casse une retouche, plus que dans le code ajouté. Un test existant touché se cherche aussi dans la spec parallèle (« Gardé par »).
2. **Un test qui sait échouer** : comportement observable → test d'abord, vu en échec sur une assertion ; bug → test qui le reproduit ; rien d'observable (libellé, mise en forme) → pas de test, le rapport dit où regarder.
3. **Tests existants : rien en silence** : jamais modifiés pour le seul retour au vert ; toute assertion existante modifiée est recopiée, avant et après, dans le rapport.
4. **Le périmètre** : critères de `core/qualite-code.md` sur le seul code touché ; ce qui est vu en passant va dans le rapport, pas dans le diff.
5. **Arrêts** : une migration, ou un choix de comportement que la demande n'a pas fait → arrêt et proposition de `/raffiner`.

**Spec parallèle** : une retouche qui contredit une règle `SP-*`, ou qui s'écarte de la spec officielle, la consigne dans son commit selon `core/specs/ecrire-une-regle.md`, texte soumis à l'utilisateur avant écriture, puis lance `verifier-spec.mjs`. C'est la même consigne que pour un changement fait hors du workflow : aucune voie ne laisse la spec dire autre chose que le code. Les autres fichiers meta (glossaire, référence des utilitaires, fichiers-rôles) sont seulement signalés.

**Fin** : tests ciblés puis global, formatage, relecture du diff complet, rapport de trois lignes (preuves, usages vérifiés, à signaler), puis commit des seuls fichiers de la retouche, avec le pourquoi dans le corps du message (seule trace, faute de fichier de feature).

**Ce qu'elle ne garantit pas** : l'agent écrit le test et le code, sans revue indépendante ; la recherche des usages ne voit pas les appels résolus dynamiquement ; un choix de comportement que l'agent ne remarque pas ne déclenche aucun arrêt. La relecture du diff par l'utilisateur reste la revue.

**Exemple** : `/retouche le bouton « Résilier » devient « Mettre fin au contrat »`. L'agent trouve le libellé sur trois écrans et dans le glossaire ; il le change sur les trois écrans sans écrire de test (rien d'observable), adapte une assertion existante qui vérifiait l'ancien libellé et la recopie dans le rapport, signale l'occurrence du glossaire sans l'écrire, puis propose le commit.

---

### 5.7 `spec-pdf-feature` — la note de synthèse client d'une feature livrée

**But** : remettre à la cliente une note de synthèse en PDF qui explique ce que fait le produit à l'issue d'une feature livrée, en langage métier, sans rien de l'histoire du chantier, et la page « À lire d'abord » qui ouvre l'envoi : contexte, état d'avancement, documents joints (dont le PDF de recette), attentes, lexique. Ce n'est pas le PDF de recette (`recette-navigateur`) : la note explique les règles, la recette prouve, scénario par scénario, que le produit les applique.

**Sources** : les `DONE-*` du dossier de la feature (besoin, comportements garantis, libellés exacts), les règles **✅ en vigueur** du référentiel qu'ils citent (une règle **⛔ caduque** est remplacée par celle qu'elle désigne et n'apparaît jamais ; une règle amendée vaut telle que ses amendements la modifient), le glossaire. Jamais les lots à venir ni les documents de chantier.

**Règles d'écriture** :
1. **L'état final seulement** : on décrit Y, jamais « on a retiré X pour faire Y » ; ni option écartée, ni décision revenue, ni numéro de lot. Un « avant » n'est permis que par rapport à ce que la cliente avait en production.
2. **Explicite** : qui fait quoi, quand, ce qu'on voit (libellés exacts entre « »), un exemple daté ou chiffré dès qu'une règle porte sur une date, un montant ou une durée.
3. **Les mots de la cliente** : « règles de gestion » du « référentiel de règles du produit », « vérifications automatiques », « évolutions livrées » ; aucun nom technique.
4. **Rien d'inventé** : sans source, une question à l'utilisateur.

**Déroulé** : une question de départ à chaque usage (dossier de livraison, moyen d'impression : rien n'est noté dans le projet) ; lecture ciblée des sources ; test global relancé pour le chiffre des vérifications (un échec arrête tout) ; rédaction dans le gabarit de la skill (`assets/gabarit-note.html` : surtitre, trois chiffres clés, sections par thème métier, tableau des règles, « Ce qui n'est pas touché ») ; contrôle mécanique des termes techniques et de chantier dans le texte du PDF ; livraison de `Spec-<feature>.pdf` et de sa source HTML hors dépôt ; rapport de traçabilité (section → règles) dans la conversation.

**Exemple** : `/spec-pdf-feature facturation/prepaiement`. L'agent demande où livrer et comment imprimer, lit les deux `DONE-*` et les treize règles en vigueur qu'ils citent, relance le test global, rédige une note de deux pages (la facture, l'écran, le contrôle des factures de plusieurs mois, les achats ponctuels, les treize règles, ce qui n'est pas touché), retire du texte un « initialement » repéré par le contrôle, puis livre le PDF et rend son rapport.


### 5.8 `recette` et `recette-navigateur` — vérifier une feature livrée comme un utilisateur

Deux skills **du pack** (`.agents/skills/`, commandes `/recette` et `/recette-navigateur`) : préparer un jeu de données et piloter un navigateur dépend de la stack. Le pack `laravel-livewire` les fournit complètes ; `_blank` en donne le squelette à compléter ; `electron-react-ts` ne les a pas encore (partir du squelette de `_blank`).

**`recette` — écrire la recette.** Après une feature passée en `DONE-*` (ou un chantier dont tous les lots sont livrés) :
1. lire les `DONE-*` du périmètre (résumé métier, GWT, edge cases, règles `SP-*`) et les commits livrés, pour cerner ce que l'utilisateur **voit** ;
2. en tirer des **scénarios utilisateur** regroupés par parcours (Étant donné / Quand je / Alors je dois voir, et ce que chacun couvre) : nominal, erreur, cas limites, non-régression ; ce qui ne se joue pas à la main est listé à part ;
3. créer un **jeu de données jetable** (seeder isolé et idempotent, jamais branché sur les seeders du projet) quand l'état de départ n'est pas atteignable par l'interface ;
4. écrire la **fiche de recette**, en langage métier, dans un fichier à part (`RECETTE.md` d'un chantier, `RECETTE-<slug>.md` à côté d'un `DONE`), avec un tableau `## Constats` vide.

Seeder et fiche vivent sur une branche **`recette/<feature>`**, jamais fusionnée vers la production. Garde-fous : environnement local uniquement, aucun code métier touché (la recette vérifie, elle ne corrige pas).

**`recette-navigateur` — la faire jouer par l'agent.** À partir de la fiche (sans fiche, l'agent propose `/recette` : les scénarios ne s'improvisent pas), l'agent déroule chaque scénario dans un navigateur piloté : actions réelles dans l'interface, texte relevé puis capture, vérifications hors écran (boîte mail de développement, services externes en lecture seule), constat `OK`, `KO` ou `Non joué`. Il livre, **hors dépôt** : les captures, un README technique, et un **PDF de recette écrit pour le client** (aucun terme technique, contrôle mécanique des termes ; un KO n'y figure qu'avec l'accord de l'utilisateur). Dans le dépôt, il ne touche qu'au tableau `## Constats` de la fiche. Garde-fous : aucune écriture manuelle en base, aucune correction de code, constats honnêtes (jamais un KO maquillé en OK).

**Ensuite** : `/spec-pdf-feature` pour la note de synthèse (§ 5.7), puis, la recette close, `/cloturer-recette` (§ 5.9).

**Exemple** : `/recette facturation/prepaiement` écrit six scénarios en deux parcours et un seeder, commités sur `recette/prepaiement` ; `/recette-navigateur facturation/prepaiement` les joue, trouve un libellé de bouton différent de la fiche (KO), demande s'il faut attendre la correction avant de produire le PDF, puis livre captures, README et PDF dans le dossier de recettes.

### 5.9 `cloturer-recette` — jeter une recette livrée

**But** : une branche `recette/<feature>` porte la fiche de recette, le seeder jetable et les constats ; elle ne part jamais en production. Une fois la recette livrée (PDF et captures dans le dossier de livraison, hors dépôt), il reste un worktree, son environnement (services, conteneurs, volumes), la branche en local et sur `origin`, et quelques résidus de l'agent. La skill retire tout cela en une commande, sans toucher au dossier de livraison.

**Partage du travail** : le script `cloturer-recette <feature>` fait le mécanique, depuis le checkout principal : contrôles (préfixe `recette/`, worktree propre, commits poussés : sinon arrêt sans rien supprimer), démontage par la commande propre au projet (`--teardown`, lue dans la ligne « nettoyage worktree » de `.agents/workflow-commands.md`), arrêt si des fichiers d'un autre propriétaire restent (créés par un conteneur : la commande de démontage doit les rendre), retrait du worktree, suppression de la branche locale puis distante. `--dry-run` décrit sans rien faire. L'agent simule, clôture, puis retire les résidus hors dépôt (captures d'outil, onglets, dossiers temporaires qu'il a créés).

**Exemple** : `/cloturer-recette aide-helpkit`. L'agent lit la commande de démontage du projet, lance la simulation (démontage, worktree `../projet-aide-helpkit`, branche locale, branche sur `origin`), clôture, supprime le dossier de captures de l'outil de navigation et ses scripts temporaires, puis rapporte ce qui est parti et le chemin du dossier de livraison, gardé.

---

### 5.10 `backlog` — le backlog

**But** : tenir l'amont du workflow sans tout détailler d'un coup. Une **liste ordonnée et permanente** des évolutions à venir, `.agents/feature/BACKLOG.md` ; on n'affine que ce qui arrive (affinage du haut du backlog, story mapping, flux tiré un par un).

**Le fichier** (gabarit `core/templates/backlog.md`) : le **cadre de décision** du projet (qui décide du contenu, ce qui se tranche sans le client, rôle des documents du client, horizon de préparation), les **thèmes** (grands besoins, chacun avec son objectif), puis les **cartes** (la première carte `prêt` est la prochaine), puis le **parking** (cartes `bloqué` par un tiers, nommé dans leur champ `Bloqué par`). Une carte :

```
### C-012 · Corriger le n° d'agrément imprimé
- Activité : Documents
- Classe : urgent
- État : à éclaircir
- Source : relevé du 2026-12-03
- Question : Quel numéro est en vigueur ?
```

**Parcours** : la section `## Parcours` déclare les activités de l'utilisateur et leurs tâches (story mapping, Patton) ; déclaré, il rend `Activité` et `Tâche` obligatoires et contrôlés. `backlog regroupements` en tire des **candidats à la fusion** (cartes de même activité et même tâche) : un signal, jamais appliqué ; la fusion est recommandée quand les cartes partagent leur point d'entrée, sont prêtes, restent ensemble un petit sujet et se recettent en une fois (skill `backlog`), et se fait sur accord. `backlog fusionner C-012 --dans C-002 --titre "…"` reprend questions, décisions et dépendances de la carte absorbée, préfixées `[C-012]`, avec une trace complète (`Fusionnée`, puis en fin de carte ce que l'absorbée avait en propre et ce que la fusion a changé) ; `backlog defusionner C-012 --de C-002` la défait sans l'historique git (rebase et squash sans effet), en gardant ce qui a été ajouté depuis, et signale la valeur (`Pour que`) de la gardée à relire. Chaque carte porte sa **valeur** (`Pour que`), posée au plus tard au tirage. Après un rebase, `backlog check` ; un numéro en double se répare par `backlog renumeroter`.

**Regroupement** : une carte porte au plus un **thème** déclaré (`- Thème : …`, `backlog show --theme`) et ses **dépendances** (`- Dépend de : C-001`) : la commande refuse de tirer une carte avant ses dépendances, de la placer avant elles, ou un cycle ; un thème disparaît quand sa dernière carte est livrée.

**Mécanique et jugement** : la commande `workflow-kit backlog` tient le format (numéros jamais réutilisés, valeurs fermées, deux cartes `en cours` au plus (une en réalisation, une en raffinement, d'après la Progression de leur feature), retrait des cartes livrées, contrôle) ; la skill juge (découper une demande, formuler le besoin, proposer un rang, juger la taille).

**Les trois actions** :
- `ajouter` : une demande devient des cartes (titre = besoin, pas solution ; deux questions au plus) ; un défaut sur du livré n'est pas une carte ;
- `suivante` : tirer la première carte `prêt` ; petit sujet → `/raffiner C-nnn` (la feature porte `> Carte : C-nnn` en en-tête) ; gros thème → découpage en cartes, sinon `cadrage-po` ;
- `préparer` : sur les prochaines cartes choisies (horizon du cadre), chaque question devient une décision à annoncer, une recherche sourcée, une question du message au client, ou disparaît.

**Raccordements** : l'étape 7 lance `backlog livrer` ; toute écriture rattrape une carte citée par un `DONE-*` ou `ABANDON-*` ; à l'arrêt 1, le raffineur propose de réduire une carte trop grosse (commandes `backlog ajouter` que l'utilisateur lance) ; une recette ou une retouche qui fait apparaître une nouvelle demande propose `/backlog ajouter` ; la clôture d'un cadrage remplace la carte du thème par les cartes de ses lots ; `backlog check` (et `check-meta`) signale une règle `SP-*` en attente que rien ne suit.

## 6. Aide-mémoire

| Je veux… | Faire |
|---|---|
| Comprendre le kit | lire `README.md` puis ce guide |
| Installer sur un nouveau projet | `workflow-kit init` |
| Mettre à jour les seeds après un pull | `workflow-kit sync` |
| Comprendre ce qui se met à jour tout seul | `docs/mise-a-jour.md` |
| Démarrer une feature | `/raffiner [feature]` (partout), ou session lancée sur `raffineur` puis « je commence [feature] » |
| Passer à la réalisation | nouvelle session, puis `/realiser [feature]` |
| Reprendre une feature | `/raffiner` ou `/realiser` selon sa phase ; « consulte le workflow » pour savoir laquelle |
| Contrôler une feature | `/controle-livraison` (ou `workflow-kit check <fichier>`) |
| Noter une demande, choisir la suite | `/backlog ajouter`, `/backlog suivante` |
| Éclaircir les prochaines cartes | `/backlog préparer` |
| Cadrer un gros thème (PO) | `/cadrage-po [carte ou sujet]` |
| Clôturer un chantier PO (avant le premier lot) | `/cloturer-chantier [dossier]`, session Build |
| Diagnostiquer un ticket antidaté | `/analyse-flashback [date/domaine]` |
| Poser une question métier | `/doc [question]` |
| Dépolluer un fichier de feature clos | `/compacter-feature [fichier]` |
| Recetter une feature livrée (fiche + seeder) | `/recette [feature ou dossier]` |
| Faire jouer la recette par l'agent (PDF pour la cliente) | `/recette-navigateur [feature]` |
| Expliquer une feature livrée à la cliente (note PDF) | `/spec-pdf-feature [feature]` |
| Jeter une recette livrée (worktree, branche, environnement) | `/cloturer-recette [feature]`, depuis le checkout principal |
| Auditer le kit (agnostisme, neutralité) | `workflow-kit verify` (détail : `docs/maintenance.md`) |
| Créer un nouveau pack techno | copier `packs/_blank/`, remplir, voir `packs/_schema.md` |
