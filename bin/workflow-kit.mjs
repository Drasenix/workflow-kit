#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkFiles, checkMeta, ligneRecherches } from '../lib/check.mjs';
import { projectRoot } from '../lib/check-meta.mjs';
import { cloturerRecette } from '../lib/cloturer.mjs';
import { checkCompaction, compactFeature } from '../lib/compact.mjs';
import { derive, parseList, printDerive } from '../lib/derive.mjs';
import { init } from '../lib/init.mjs';
import { resolveRuntimes, sync } from '../lib/sync.mjs';
import { verify } from '../lib/verify.mjs';
import { prepareWorktree } from '../lib/worktree.mjs';
import { writeSommaireRegles } from '../lib/regles.mjs';
import { ligneBilanTolerances, ligneTolerancesPlan } from '../lib/tolerances.mjs';
import * as backlog from '../lib/backlog.mjs';

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `workflow-kit <commande> [options]

  init     Installe le kit dans un projet (clone imbrique, seeds, adaptateurs)
  sync     Rematerialise les seeds et les adaptateurs .opencode/ .claude/ (apres un pull du kit)
  verify   Audit du kit (agnosticisme, packs, references, round-trip, coherence interne du core, cas du controle)
  check <fichiers...>  Controle d'un fichier de feature (jalons 1->2 et 6->7, avant commit, apres backtrack)
  check-meta         Fichiers meta du projet : integrite du spec parallele, format de la reference des utilitaires
                     (si declare), references mortes, tolerances des tests d'architecture ; --spec : integrite
                     seule ; --utilitaires : reference des utilitaires seule ; --refs : references seules ;
                     --tolerances : tolerances seules (aucune ne remonte par rapport a --base, defaut master ou main) ;
                     --conventions : regles etiquetees des fichiers-roles et sommaire des regles a jour ;
                     --backlog : backlog (backlog check), dont les regles en attente sans suivi
  regles             Genere .agents/regles-architecture.md depuis les lignes "Regle :" des tests d'architecture
  recherches <terme...>  Ligne "Recherches" du plan (etape 3) : chaque terme cherche litteralement au commit courant,
                     fichiers suivis hors .agents/ et tests/ (nombre de lignes) ; sans terme : Aucune
  tolerances <fichier...>  Ligne "Tolerances" du plan (etape 3) : fichiers cites toleres par un test d'architecture,
                     regles, comptes et nombre de lignes ; --bilan : variation par regle depuis le depart de la branche
                     (merge-base avec --base, defaut master ou main), a coller dans la revue (etape 5)
  derive             Derive de la spec (etape 0 de /raffiner) : commits d'autres auteurs a relire depuis votre dernier passage
                     --regles <SP-…|prefixe> : tests garants de ces regles ; --fichiers <chemins> : ces fichiers ;
                     --auteur <email> : vous (defaut : git config user.email). Informatif, code 0
  compact <fichier>  Squelette compacte d'un fichier de feature clos (skill compacter-feature)
                     --check : controle le resultat ; --dry-run : decrit sans ecrire
  worktree           Prepare un worktree git (opencode, git worktree add, Claude Code) : liens vers le kit et .opencode
                     du checkout principal, fichiers generes de .claude/ copies (lance depuis le worktree, ou --target)
  cloturer-recette <feature|recette/feature>  Cloture une branche de recette (skill cloturer-recette) : demontage de
                     l'environnement du worktree, retrait du worktree, suppression de la branche locale et sur origin.
                     Lance depuis le checkout principal. --teardown <commande> : demontage propre au projet, lance dans
                     le worktree ; --dry-run : decrit sans rien faire ; --force : passe outre un worktree non propre ou
                     des commits non pousses (perdus)
  backlog <action>   Backlog .agents/feature/BACKLOG.md (skill backlog), format tenu par la commande :
                     ajouter --titre --activite [--tache] [--pour-que] --classe --etat --source [--bloque-par] [--theme] [--depend C-nnn …]
                       [--question …] [--decision …]
                       [--rang N | --apres C-nnn | --parking] : nouvelle carte (C-nnn), cree le fichier au besoin ;
                     tirer C-nnn : carte prete -> en cours (deux au plus : la seconde seulement si la premiere est en realisation) ;
                     maj C-nnn [--etat] [--bloque-par] [--classe] [--titre] [--activite] [--source] [--question …] [--sans-questions]
                       [--tache] [--pour-que] [--theme | --sans-theme] [--depend C-nnn …] [--sans-depend]
                       [--decision …] [--posee AAAA-MM-JJ] [--rang N | --apres C-nnn | --parking] ;
                     retirer C-nnn : carte abandonnee avant d'etre tiree ; livrer <fichier> : retire la carte citee en
                     en-tete (> Carte : C-nnn) du fichier livre ; show [C-nnn] [--theme <nom>] : une carte, les cartes d'un
                     theme, ou le cadre, le parcours, les themes et l'horizon ; theme ajouter|maj <nom> --objectif "…",
                     theme retirer <nom> ; parcours ajouter <activite> [--tache …], parcours retirer <activite> [--tache] ;
                     regroupements : candidats a la fusion (signal, jamais applique) ; fusionner C-nnn --dans C-nnn
                     [--titre "…"] ; defusionner C-nnn --de C-nnn (d'apres la trace de fusion) ; renumeroter C-nnn :
                     numero en double apres un rebase, la seconde occurrence prend le numero suivant ;
                     check : format, valeurs, cartes en cours (deux au plus, dont une en realisation), coherence avec les en-tetes des features,
                     regles de la spec parallele en attente (Garde par : ... a venir) suivies par une carte ou une feature,
                     themes declares, dependances (existantes, avant la carte dans la liste, sans cycle) ; tirer refuse une
                     carte dont une dependance n'est pas livree.
                     Toute ecriture retire au passage les cartes citees par un fichier DONE- ou ABANDON-

Options communes
  --target <dir>        Projet cible (defaut : cwd)
  --stack <pack>        Pack techno (defaut : workflow.config.json)
  --name <nom>          Nom du projet (remplace <Projet>)
  --runtime <r>         opencode | claude | both (defaut : workflow.config.json, sinon opencode)
  --on-conflict <mode>  quarantine (defaut) | overwrite
  --force               Ecrase les fichiers projet (+ remplace le kit imbrique pour init)
init   : --kit-repo <url>
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    target: { type: 'string' },
    stack: { type: 'string' },
    name: { type: 'string' },
    'kit-repo': { type: 'string' },
    runtime: { type: 'string' },
    'on-conflict': { type: 'string' },
    force: { type: 'boolean', default: false },
    check: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    spec: { type: 'boolean', default: false },
    refs: { type: 'boolean', default: false },
    utilitaires: { type: 'boolean', default: false },
    tolerances: { type: 'boolean', default: false },
    conventions: { type: 'boolean', default: false },
    base: { type: 'string' },
    regles: { type: 'string', multiple: true },
    fichiers: { type: 'string', multiple: true },
    auteur: { type: 'string', multiple: true },
    teardown: { type: 'string' },
    bilan: { type: 'boolean', default: false },
    titre: { type: 'string' },
    activite: { type: 'string' },
    classe: { type: 'string' },
    etat: { type: 'string' },
    source: { type: 'string' },
    question: { type: 'string', multiple: true },
    decision: { type: 'string', multiple: true },
    posee: { type: 'string' },
    'bloque-par': { type: 'string' },
    rang: { type: 'string' },
    apres: { type: 'string' },
    parking: { type: 'boolean', default: false },
    backlog: { type: 'boolean', default: false },
    roadmap: { type: 'boolean', default: false },
    'sans-questions': { type: 'boolean', default: false },
    theme: { type: 'string' },
    'sans-theme': { type: 'boolean', default: false },
    depend: { type: 'string', multiple: true },
    'sans-depend': { type: 'boolean', default: false },
    objectif: { type: 'string' },
    tache: { type: 'string', multiple: true },
    dans: { type: 'string' },
    de: { type: 'string' },
    'pour-que': { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const [command] = positionals;
const onConflict = values.force ? 'overwrite' : values['on-conflict'];

try {
  if (values.roadmap) throw new Error('option renommee : --backlog');
  if (values.help || !command) {
    console.log(HELP);
  } else if (command === 'init') {
    await init({ kitRoot, target: values.target, stack: values.stack, name: values.name, kitRepo: values['kit-repo'], runtime: values.runtime, onConflict, force: values.force });
  } else if (command === 'sync') {
    sync({ kitRoot, target: values.target || process.cwd(), stack: values.stack, projectName: values.name, onConflict, runtimes: resolveRuntimes(kitRoot, values.runtime) });
  } else if (command === 'verify') {
    process.exitCode = verify({ kitRoot }) === 0 ? 0 : 1;
  } else if (command === 'check') {
    const files = positionals.slice(1);
    if (!files.length) throw new Error('check : fichier manquant (ex. check .agents/feature/x.md)');
    process.exitCode = checkFiles(files);
  } else if (command === 'check-meta') {
    const root = projectRoot(values.target || process.cwd());
    if (!root) throw new Error('check-meta : aucun dossier .agents/ trouve depuis le dossier courant (ou --target)');
    const all = !values.spec && !values.refs && !values.utilitaires && !values.tolerances && !values.conventions && !values.backlog;
    process.exitCode = checkMeta(root, { spec: all || values.spec, refs: all || values.refs, utilitaires: all || values.utilitaires, tolerances: all || values.tolerances, conventions: all || values.conventions, backlog: all || values.backlog, base: values.base ?? null });
  } else if (command === 'regles') {
    const root = projectRoot(values.target || process.cwd());
    if (!root) throw new Error('regles : aucun dossier .agents/ trouve depuis le dossier courant (ou --target)');
    console.log(`[ok] ${writeSommaireRegles(root)} regenere`);
  } else if (command === 'recherches') {
    const root = projectRoot(values.target || process.cwd());
    if (!root) throw new Error('recherches : aucun dossier .agents/ trouve depuis le dossier courant (ou --target)');
    console.log(ligneRecherches(root, positionals.slice(1)));
  } else if (command === 'tolerances') {
    const root = projectRoot(values.target || process.cwd());
    if (!root) throw new Error('tolerances : aucun dossier .agents/ trouve depuis le dossier courant (ou --target)');
    console.log(values.bilan ? ligneBilanTolerances(root, values.base ?? null) : ligneTolerancesPlan(root, positionals.slice(1)));
  } else if (command === 'derive') {
    const root = projectRoot(values.target || process.cwd());
    if (!root) throw new Error('derive : aucun dossier .agents/ trouve depuis le dossier courant (ou --target)');
    const regles = parseList(values.regles);
    const fichiers = parseList(values.fichiers);
    if (!regles.length && !fichiers.length) throw new Error('derive : --regles et/ou --fichiers requis (ex. derive --regles SP-VL --fichiers app/Foo.php)');
    process.exitCode = printDerive(derive({ root, regles, fichiers, auteurs: parseList(values.auteur) }), { regles, fichiers });
  } else if (command === 'compact') {
    const file = positionals[1];
    if (!file) throw new Error('compact : fichier manquant (ex. compact .agents/feature/DONE-x.md)');
    process.exitCode = values.check ? checkCompaction({ file }) : compactFeature({ file, dryRun: values['dry-run'] });
  } else if (command === 'worktree') {
    process.exitCode = prepareWorktree({ target: values.target || process.cwd() });
  } else if (command === 'cloturer-recette') {
    process.exitCode = cloturerRecette({ target: values.target || process.cwd(), branche: positionals[1], teardown: values.teardown, dryRun: values['dry-run'], force: values.force });
  } else if (command === 'backlog') {
    const root = projectRoot(values.target || process.cwd());
    if (!root) throw new Error('backlog : aucun dossier .agents/ trouve depuis le dossier courant (ou --target)');
    const [, action, arg, arg2] = positionals;
    if (action === 'check') {
      const r = backlog.check(root);
      console.log(r.out);
      process.exitCode = r.code;
    } else if (action === 'ajouter') console.log(backlog.ajouter(root, values));
    else if (action === 'tirer') console.log(backlog.tirer(root, arg));
    else if (action === 'maj') console.log(backlog.maj(root, arg, values));
    else if (action === 'retirer') console.log(backlog.retirer(root, arg));
    else if (action === 'livrer') console.log(backlog.livrer(root, arg));
    else if (action === 'show') console.log(backlog.show(root, arg, { theme: values.theme }));
    else if (action === 'parcours') {
      if (arg === 'ajouter') console.log(backlog.parcoursAjouter(root, arg2, values.tache ?? []));
      else if (arg === 'retirer') console.log(backlog.parcoursRetirer(root, arg2, values.tache?.at(-1)));
      else throw new Error('backlog parcours : ajouter ou retirer (ex. backlog parcours ajouter "Liste des dossiers" --tache "Consulter la liste")');
    } else if (action === 'regroupements') console.log(backlog.texteRegroupements(root));
    else if (action === 'fusionner') console.log(backlog.fusionner(root, arg, values.dans, { titre: values.titre }));
    else if (action === 'defusionner') console.log(backlog.defusionner(root, arg, values.de));
    else if (action === 'renumeroter') console.log(backlog.renumeroter(root, arg));
    else if (action === 'theme') {
      if (arg === 'ajouter') console.log(backlog.themeAjouter(root, arg2, values.objectif));
      else if (arg === 'maj') console.log(backlog.themeMaj(root, arg2, values.objectif));
      else if (arg === 'retirer') console.log(backlog.themeRetirer(root, arg2));
      else throw new Error('backlog theme : ajouter, maj ou retirer (ex. backlog theme ajouter "Depose" --objectif "...")');
    }
    else throw new Error('backlog : action attendue (ajouter, tirer, maj, retirer, livrer, show, theme, parcours, regroupements, fusionner, defusionner, renumeroter, check)');
  } else if (command === 'roadmap') {
    throw new Error('commande renommee : workflow-kit backlog <action> (.agents/feature/BACKLOG.md, skill backlog)');
  } else {
    console.error(`Commande inconnue : ${command}\n\n${HELP}`);
    process.exitCode = 2;
  }
} catch (e) {
  console.error(`Erreur : ${e.message}`);
  process.exitCode = 1;
}
