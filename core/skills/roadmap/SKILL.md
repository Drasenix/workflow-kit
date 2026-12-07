---
name: "roadmap"
description: "Feuille de route du projet (.agents/feature/ROADMAP.md) : liste ordonnée des évolutions à venir, une carte par besoin, format tenu par la commande workflow-kit roadmap. Trois actions : ajouter (une demande, un retour, une idée → cartes classées), suivante (tirer la prochaine carte prête et l'orienter vers /raffiner ou cadrage-po), préparer (éclaircir les prochaines cartes : décisions à annoncer ou message court au client). Use when the user says « /roadmap », « ajoute à la roadmap », « on prend quoi ensuite ? », « prépare les prochaines cartes », brings a new client request or idea, or when no feature is active."
---

# roadmap

Tient la **feuille de route** du projet, `.agents/feature/ROADMAP.md` : la liste ordonnée des évolutions à venir, une **carte** par besoin. La première carte prête est la prochaine à tirer.

- **Le mécanique passe par la commande** `node workflow-kit/bin/workflow-kit.mjs roadmap <action>` : numéros, valeurs, position, retrait des cartes livrées, contrôle. Jamais d'édition des cartes à la main. Seul le **cadre de décision** se remplit à la main, avec l'utilisateur, puis `roadmap check`.
- **Le jugement revient à cette skill** : découper une demande, formuler le besoin, proposer un rang, juger la taille.
- **Une carte n'est pas une spécification** : ni détail, ni solution, ni lecture du code. Le détail vient au cadrage (gros thème, skill `cadrage-po`) ou au raffinement (petit sujet, `/raffiner`), quand la carte est tirée.

## Déclenchement

- `/roadmap ajouter <demande>`, « ajoute à la roadmap », une demande du client, une idée, une nouvelle demande repérée en recette ou en retouche → **ajouter**.
- `/roadmap suivante`, « on prend quoi ensuite ? », aucune feature active → **suivante**.
- `/roadmap préparer`, « prépare les prochaines cartes » → **préparer**.
- `/roadmap` seul : afficher `roadmap show`, puis demander l'action.

## La carte

| Champ | Contenu |
|---|---|
| Titre | le **besoin** en une phrase, formulé comme un problème (« les antennes ne savent pas qui a modifié un dossier »), pas comme une solution |
| Activité | l'activité du parcours de l'utilisateur concernée (une colonne de la carte du parcours) |
| Pour que | la valeur attendue, en une phrase (« pour saisir un utilisateur sans hésiter ») : ce qui permet de trancher au raffinement ; posée au plus tard au tirage |
| Tâche | ce que fait l'utilisateur dans cette activité (une tâche déclarée sous elle dans `## Parcours`) ; obligatoire quand le parcours est déclaré |
| Classe | `urgent` (passe devant tout), `date fixe` (échéance imposée), `standard` |
| État | `prêt` (on sait quoi faire), `à éclaircir` (au moins une question), `bloqué` (attend un tiers, dit lequel), `en cours` (tirée) |
| Source | qui l'a demandée, où, quand (« client, mail du 2026-12-03 », « recette de <feature> », « nous ») |
| Bloqué par | pour une carte `bloqué` seulement, obligatoire : le tiers ou la pièce attendus ; retiré quand la carte change d'état |
| Thème | facultatif, un seul : le grand besoin auquel la carte appartient, déclaré dans `## Thèmes` |
| Dépend de | facultatif : les cartes à livrer avant celle-ci (`C-001, C-002`) |
| Fusionnée | écrit par `fusionner` : une carte absorbée (`C-012 · titre`) ; sa trace, en fin de carte, ne sert qu'à défaire la fusion (lignes `[C-012] …` : ce qu'elle avait en propre ; `Avant [C-012] …` : ce que la fusion a changé) ; ses questions et décisions portent le préfixe `[C-012]` ; ne jamais éditer à la main |
| Question | une question en une ligne ; deux au plus à la création, seulement celles qui servent à la classer |
| Décision | ce qui a été tranché, avec qui et quand (« … (nous, 2026-12-05) ») |
| Posée | date d'envoi des questions au client |

Le **parking** (section `## Parking`) reçoit les cartes bloquées par un tiers : fournisseur, pièce à recevoir, décision du client hors de portée. Une carte en sort par `roadmap maj C-nnn --rang N --etat …` quand le blocage tombe.

Le **parcours** (section `## Parcours`, story mapping de Patton) déclare les **activités** de l'utilisateur et, sous chacune, ses **tâches** dans l'ordre où il les fait : `- <activité> : <tâche> · <tâche>` (`roadmap parcours ajouter "<activité>" --tache "…"`). Une tâche est un geste de l'utilisateur (« consulter la liste »), jamais un écran ni une solution. Déclaré, il rend `Activité` et `Tâche` obligatoires et contrôlés ; sans lui, l'activité reste libre. Pour migrer une feuille de route existante : déclarer le parcours, puis donner sa tâche à chaque carte (`maj C-nnn --tache "…"`) ; `check` signale les cartes restantes.

Les **thèmes** (section `## Thèmes`, `- <nom> : <objectif en une phrase>`) regroupent les cartes d'un même grand besoin ; un gros thème cadré donne son thème aux cartes de ses lots. Un thème se déclare avant d'être porté (`roadmap theme ajouter "<nom>" --objectif "…"`) ; il disparaît de lui-même quand sa dernière carte est livrée. `roadmap show --theme "<nom>"` affiche ses cartes. Une **dépendance** s'écrit quand une carte suppose une autre déjà livrée (une notion, un écran, une règle qu'elle crée) ; la commande refuse de tirer la carte avant, de la placer avant sa dépendance, ou un cycle.

Le **cadre de décision**, en tête du fichier, dit qui décide du contenu, ce qui se tranche sans le client, le rôle des documents du client, et l'horizon de préparation. Le lire avant toute proposition : il décide si une question devient une décision à annoncer ou une question au client.

## Ajouter

1. `roadmap show` (cadre et prochaines cartes), puis `grep -n '^### C-' .agents/feature/ROADMAP.md` pour repérer les doublons.
2. **Découper l'entrée** en besoins distincts, une carte chacun. Un besoin déjà présent → proposer un `roadmap maj` de la carte existante (source ou question ajoutée), pas une nouvelle carte.
3. **Défauts** : un écart à ce qui a été décidé, ou un bug sur une feature livrée, n'est **pas** une carte. Le signaler à l'utilisateur, qui le corrige tout de suite (`/retouche`, ou une feature si le comportement décidé est en cause). Ne rien rediriger soi-même.
4. Pour chaque carte : titre, activité, classe, état, source, questions éventuelles (deux au plus).
5. **Proposer un rang** avec sa raison en une ligne : classe de service, valeur (ce que la carte débloque), dépendance à une autre carte. Une carte bloquée par un tiers va au parking.
6. **Proposer une tâche** (parcours déclaré ; tâche nouvelle : `roadmap parcours ajouter "<activité>" --tache "…"` d'abord, sur accord), puis **un thème** (existant, ou nouveau avec son objectif) quand la carte sert un grand besoin partagé avec d'autres, et **ses dépendances** (`--depend C-nnn`) quand elle suppose une carte non livrée ; une carte isolée n'a ni l'un ni l'autre.
7. Présenter les cartes et leurs rangs, **attendre l'accord**, puis lancer une commande par carte :
   `node workflow-kit/bin/workflow-kit.mjs roadmap ajouter --titre "…" --activite "…" --classe standard --etat prêt --source "…" [--theme "…"] [--depend C-nnn] [--question "…"] [--rang N | --apres C-nnn | --parking --etat bloqué --bloque-par "…"]` (un thème nouveau : `roadmap theme ajouter "…" --objectif "…"` d'abord)
8. `roadmap check`.

**Jamais** : lire le code, détailler, proposer une solution, poser plus de deux questions par carte.

## Suivante

1. `roadmap show`. Deux cartes `en cours` au plus : une en **réalisation**, une en **raffinement** (chevauchement du workflow). Une carte en cours encore en raffinement (ligne 1 de sa Progression non faite), ou déjà deux en cours → les nommer et s'arrêter. Une carte en cours en réalisation → la suivante peut être tirée pour être raffinée en chevauchement : son jalon 1→2 attend le passage DONE de la première.
2. Prendre la **première carte `prêt`** dont les dépendances sont livrées (absentes de la feuille de route). Les cartes sautées (`à éclaircir`, `bloqué`, dépendance non livrée) sont nommées, avec la proposition de lancer **préparer**.
3. **Candidats au regroupement** : `roadmap regroupements`. Signal calculé, jamais appliqué : cartes de même activité et même tâche du parcours (sans parcours déclaré, aucun candidat). Pour la carte à tirer, juger chaque candidat sur quatre conditions : **même point d'entrée** (même écran, même saisie) ; les deux cartes **`prêt`**, sans dépendance non livrée ; **réunies, elles restent un petit sujet** (point 4) ; **une seule recette** les vérifie naturellement. Les quatre réunies → **recommander la fusion** : chaque carte paie le coût fixe du workflow (raffinement, réalisation, revue, recette), et deux cartes sur le même écran le paient deux fois. Une condition manque → ne pas fusionner, en nommant la condition. La raison propre à chaque carte n'est pas un critère : deux cartes distinctes en ont toujours une. Sur accord seulement : `roadmap fusionner <absorbée> --dans <gardée> --titre "<besoin commun>"` — la carte fusionnée doit se lire comme **un seul** besoin : proposer un titre qui couvre les deux, validé par l'utilisateur. Une fusion qui se révèle fausse au raffinement (arrêt 1 : points d'entrée distincts) se défait : `roadmap defusionner <absorbée> --de <gardée>` (rappelé par `roadmap show`) ; la carte absorbée revient avec son numéro, la gardée garde ce qui lui a été ajouté depuis.
4. **Juger la taille** :
   - **petit sujet** : une seule activité, aucune notion métier absente de `.agents/domain-glossary.md` (grep ciblé du terme) ;
   - **gros thème** : plusieurs activités, ou une notion métier nouvelle.
5. **Gros thème** : tenter d'abord un **découpage** en cartes plus petites (par étape du parcours, par règle, cas simple puis cas complexe). Découpage possible → le proposer (cartes à ajouter à la place de la carte d'origine, retirée par `roadmap retirer`). Impossible sans comprendre le domaine → le thème part en cadrage.
6. **Valeur** : si la carte à tirer n'a pas de `Pour que`, en proposer un ; l'utilisateur corrige, puis `roadmap maj C-nnn --pour-que "…"`.
7. Présenter la carte, la taille jugée et la suite, **attendre l'accord**, puis `roadmap tirer C-nnn` et dire la suite :
   - petit sujet → ouvrir une session de raffinement : `/raffiner C-nnn` ;
   - gros thème → skill `cadrage-po` sur la carte `C-nnn`.

**Jamais** : lancer soi-même le raffinement ou le cadrage, tirer une carte qui n'est pas `prêt`.

## Préparer

But : que la chaîne ne s'arrête pas sur une carte à éclaircir.

1. `roadmap show` : présenter les **N prochaines cartes** (N = horizon de préparation du cadre), avec leur état et leurs questions. **L'utilisateur choisit** lesquelles préparer (aucune à N).
2. Pour chaque question des cartes choisies, une issue parmi quatre :
   - **le cadre permet de trancher** → proposer une décision, avec sa raison et sa conséquence visible pour l'utilisateur de l'application, à annoncer au client ;
   - **une source publique répond** (réglementation, norme, documentation d'un service) → chercher, citer l'URL et la date ;
   - **seul le client peut répondre** → la question rejoint **un message court** au client, rédigé selon la règle de présentation des questions (bloc du kit dans `AGENTS.md`) ;
   - **la question n'est plus utile** → proposer de la retirer.
3. Présenter les décisions proposées et le projet de message, **attendre l'accord**.
4. Reporter par la commande :
   - décision prise : `roadmap maj C-nnn --decision "… (nous, AAAA-MM-JJ)"` ;
   - questions restantes : `roadmap maj C-nnn --sans-questions --question "…"` ;
   - message envoyé : `roadmap maj C-nnn --posee AAAA-MM-JJ` ;
   - plus aucune question : `roadmap maj C-nnn --etat prêt`.
5. Réponse du client reçue (plus tard) : mêmes commandes, décision attribuée au client.

**Jamais** : préparer des cartes au-delà de l'horizon, détailler une carte.

## Livraison

Une carte sort de la feuille de route quand sa feature est livrée : l'étape 7 lance `roadmap livrer <fichier DONE->`, qui lit la ligne d'en-tête `> Carte : C-nnn` du fichier livré. Toute écriture de la commande rattrape un oubli (carte citée par un `DONE-*` ou `ABANDON-*`), et `roadmap check` le signale.

## Intégrité

- Toute série de commandes se termine par `roadmap check` ; un `[KO]` se corrige avant de rendre la main.
- **Après un rebase ou une fusion de branches** qui touche la feuille de route : `roadmap check`. Un numéro en double (deux branches ont chacune ajouté une carte) se répare par `roadmap renumeroter C-nnn` ; une carte livrée revenue est retirée d'elle-même à l'écriture suivante.
- Cette skill n'écrit ni la spec parallèle, ni le glossaire, ni un fichier de feature.
