---
name: "recette-navigateur"
description: "Recette jouee par l'agent dans le navigateur a partir d'une fiche de recette : captures, constats, dossier de recette et PDF de recette pour le client. A completer pour la stack du projet."
---

# recette-navigateur

> Squelette du pack `_blank`. Version complete : `packs/laravel-livewire/agents/skills/recette-navigateur/`.

## Declenchement

- « fais la recette toi-meme », « refais les captures », « recette client » apres une recette ecrite (skill `recette`).

## Le PDF de recette

- Ecrit pour le client : constats en langage metier, verifications hors ecran dites en clair ; un KO n'y figure qu'avec l'accord de l'utilisateur.
- Le detail technique reste dans le README du dossier de livraison, la fiche et le rapport.

## Garde-fous

1. Jamais en production/staging : verifier l'environnement local avant tout seed.
2. Aucune ecriture manuelle en base pendant le passage ; aucune correction de code.
3. Modification temporaire (duree des toasts…) seulement avec accord, restauree a la fin.
4. Captures et PDF hors depot ; secrets jamais ecrits ni captures.

## Workflow

1. Preparer : application locale, worker, boite mail de developpement, seeder relance.
2. Derouler chaque scenario dans un navigateur pilote : texte releve, capture, verifications hors ecran, constat.
3. Livrer : captures, README, `sources/scenarios.json`, PDF de recette (voir `generer-pdf.py` de la version complete), tableau `## Constats` de la fiche (branche `recette/<feature>`), rapport ; proposer `/spec-pdf-feature`, puis, la recette close, `/cloturer-recette`.
4. **Apres les constats** : un KO est un defaut, corrige tout de suite (`/retouche`, ou une feature si le comportement decide est en cause) ; une remarque qui demande autre chose que ce qui a ete decide est une nouvelle demande : proposer `/roadmap ajouter` si le projet tient une feuille de route (`.agents/feature/ROADMAP.md`).

## Contexte local (a completer)

- URL, comptes, boite mail de developpement, outil de capture, generation du PDF.
- Dossier de livraison : jamais note ici, demande a l'utilisateur a chaque recette.
