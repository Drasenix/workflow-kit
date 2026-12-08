# Workflow Kit

**Une même façon de faire développer un projet par des agents IA, de la demande du client jusqu'à la livraison.**

Le kit s'installe dans n'importe quel projet, quelle que soit sa techno, et fonctionne avec **opencode**, **Claude Code**, ou les deux. Il apporte :

- **des étapes claires**, avec des pauses où c'est toi qui valides : on comprend le besoin, on écrit les comportements attendus, on teste, on code, on relit ;
- **des agents spécialisés** : un pour discuter du besoin avec toi, d'autres pour lire la spec, explorer le code, écrire les tests, coder, relire ;
- **une mémoire du projet** : glossaire, règles métier validées, conventions de code, que les agents relisent au lieu de les redemander.

> Tu découvres le kit ? Lis cette page, puis le **[guide](docs/guide.md)** pour le détail et des exemples.

---

## Le cycle d'une évolution

```
  Une demande arrive          (mail, retour client, idée)
        │
        ▼
  1. Feuille de route         /roadmap ajouter        → une carte par besoin, classée
        │
        ▼
  2. Raffinement              /raffiner [feature]     → on se met d'accord sur le comportement attendu
        │                                               (tu valides avant de passer à la suite)
        ▼
  3. Réalisation              /realiser [feature]     → tests, code, relecture, livraison
        │                     (nouvelle session)        (tu valides le plan et la revue)
        ▼
  4. Recette                  /recette [feature]      → on écrit les scénarios, comme un utilisateur
                              /recette-navigateur     → l'agent les joue, PDF pour le client
```

Un sujet trop gros ou encore flou (un module, une refonte) passe d'abord par un **cadrage** avec le client : `/cadrage-po [sujet]`.

---

## Prérequis

- **Node.js 18.3 ou plus** (aucune dépendance à installer)
- **git**
- **opencode** et/ou **Claude Code**

## Installer

Depuis la racine de ton projet :

```bash
git clone https://github.com/Drasenix/workflow-kit.git workflow-kit
node workflow-kit/bin/workflow-kit.mjs init
```

`init` pose quatre questions (dossier, techno, nom du projet, outil IA) puis prépare le projet. Ce qu'il crée :

| Dossier / fichier | À quoi ça sert | Versionné ? |
|---|---|---|
| `workflow-kit/` | Le kit lui-même (son propre dépôt git) | Non, ignoré |
| `.agents/` | La mémoire de **ton** projet : glossaire, specs, conventions, fichiers de feature | **Oui** |
| `AGENTS.md`, `CLAUDE.md`, `opencode.json` | Ce que les outils IA lisent au démarrage | **Oui** |
| `.opencode/`, `.claude/agents…` | Agents et commandes générés pour ton outil | Non, régénérés |

Tes fichiers existants ne sont jamais écrasés : si le kit veut en poser un qui existe déjà, sa version part dans `.agents/doublons/` pour que tu compares.

### Ensuite, remplis ces fichiers

1. `.agents/domain-glossary.md`, le vocabulaire métier ;
2. `.agents/conventions.md`, `architecture.md`, `stack.md`, `commands.md`, comment est fait ton projet ;
3. `.agents/specs/spec.txt`, la spec officielle, si tu en as une.

---

## Au quotidien

| Je veux… | Je tape |
|---|---|
| Noter une demande | `/roadmap ajouter` |
| Savoir quoi faire ensuite | `/roadmap suivante` |
| Commencer une feature | `/raffiner [feature]` |
| La coder, une fois validée | `/realiser [feature]`, **dans une nouvelle session** |
| Savoir où en est une feature | « consulte le workflow » |
| Faire une petite modif sans ouvrir de feature (tests et specs restent à jour) | `/retouche [ce qu'il faut changer]` |
| Poser une question métier | `/doc [question]` |
| Vérifier une feature livrée | `/recette [feature]` (écrit les scénarios), puis `/recette-navigateur [feature]` (l'agent les joue) |
| Préparer le dossier pour le client | `/spec-pdf-feature [feature]` |

La liste complète est dans le [guide](docs/guide.md), § 6 « Aide-mémoire ».

## Mettre à jour le kit

```bash
git -C workflow-kit pull
node workflow-kit/bin/workflow-kit.mjs sync
```

Puis ouvre une **nouvelle session** de ton outil IA (il ne relit agents et commandes qu'au démarrage). Détails et cas particuliers : [docs/mise-a-jour.md](docs/mise-a-jour.md).

---

## Petit lexique

| Terme | Ce que ça veut dire |
|---|---|
| **Feature** | Une évolution menée de bout en bout, suivie dans un fichier `.agents/feature/<nom>.md` |
| **Raffineur** | L'agent avec qui tu discutes du besoin, avant toute ligne de code |
| **Build** | L'agent qui réalise : il confie tests, code et relecture à des agents spécialisés |
| **Gel** | Le moment où tu valides le comportement attendu : la réalisation peut commencer |
| **Carte** | Une ligne de la feuille de route : un besoin, pas encore une solution |
| **Chantier** | Le cadrage d'un gros sujet avec le client, découpé ensuite en lots |
| **Règle `SP-*`** | Une règle métier validée qui complète ou corrige la spec officielle |
| **Pack** | Ce que le kit sait d'une techno (ex. `laravel-livewire`, `electron-react-ts`) ; `_blank` pour partir de zéro |
| **Recette** | La vérification d'une feature livrée, comme le ferait un utilisateur |

---

## Pour aller plus loin

- **[Guide](docs/guide.md)** : le fonctionnement complet, étape par étape, avec des exemples.
- **[Mise à jour](docs/mise-a-jour.md)** : mettre à jour le kit, migrer une ancienne installation.
- **[Maintenance du kit](docs/maintenance.md)** : pour qui fait évoluer le kit : organisation des dossiers, règles d'écrasement, commandes du CLI, audit, création d'un pack.
