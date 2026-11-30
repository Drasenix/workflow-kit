## Règles du workflow (workflow-kit)

Ces règles valent pour tout changement dans ce dépôt, avec ou sans le workflow de dev. Ce bloc est réécrit à chaque synchronisation du kit : ne pas le modifier ici.

- **Vérifier que le workflow est présent** au début de toute session, quelle que soit la demande : `workflow-kit/core/index.md` doit exister. Absent dans un worktree local (opencode, `git worktree add`…) → le préparer depuis le worktree : `node "$(git rev-parse --path-format=absolute --git-common-dir)/../workflow-kit/bin/workflow-kit.mjs" worktree`, puis revérifier. Toujours absent, ou session cloud → le dire à l'utilisateur dès le début, ne lancer ni `/raffiner` ni `/realiser`, ne pas reconstituer les règles de mémoire. En worktree, vérifier que le fallback de `.agents/workflow-commands.md` exécute bien le worktree, sinon les tests portent sur le checkout principal.
- **Hors d'une étape de feature** (changement libre ou `/retouche`) : un changement de comportement, de libellé ou de couleur qui contredit une règle `SP-*` de `.agents/specs/spec-parallele.md`, ou qui s'écarte de la spec officielle, se consigne dans le même commit, selon `.agents/specs/ecrire-une-regle.md`. Repère : avant de modifier ou de renommer un test, chercher son nom dans la spec. Doute métier : demander.
- **Présenter une pause ou une question** (raffinement, réalisation, cadrage, retouche, recette) : l'utilisateur la lit sans le contexte en tête, parfois des jours plus tard ; chaque message se comprend seul.
  - **Où on en est**, en une phrase (lot ou sujet, étape) ; puis ce qui a été décidé depuis la dernière pause, en une à trois lignes.
  - **Chaque question** : le cas concret en langage métier (qui, quoi, quand) ; les options avec leur conséquence visible pour l'utilisateur de l'application ; la recommandation et sa raison.
  - **Aucun identifiant nu** : un scénario, une décision, une règle `SP-*` ou un edge case cité est suivi de son contenu en quelques mots.
  - **Au plus 3 à 5 questions par message**, regroupées par sujet.
  - **Pour répondre** : si l'outil propose des contrôles de réponse (cartes, boutons, formulaire), une carte par question avec son contexte et ses options ; sinon, questions numérotées pour une réponse « 1 : A, 2 : B ».
  - **Ce qui ne demande pas de décision** (constats, corrections déjà faites) vient en fin de message, en bref, ou pas du tout : le fichier garde le détail, le message garde l'essentiel.
