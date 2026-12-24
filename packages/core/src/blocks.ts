/**
 * Why a ticket stopped, as a code rather than as a sentence — `blocks.py`.
 *
 * A stop has a **code**, `domain.cause`, given where the stop is decided and kept
 * everywhere it goes: the history line, the run, the board's « Blocage » column, the
 * card in the console. The sentence is still said, from the phrase the cause names;
 * it is the code that is counted. Each cause also says:
 *
 * - its **family** — which is the icon on the card and the colour of the chart;
 * - **who** has to move: Ponos itself, you, or something outside both;
 * - a short **label** and one line of **help**, in the two languages — not in
 *   `said.ts`, because they are not said on a ticket but drawn on a card;
 * - the **action** the card offers;
 * - a **policy**, which is what the runner may do on its own: try again `n` times
 *   (`retry:n`), wait for the base to be green (`wait-base`) or for the account's
 *   GitHub billing (`wait-billing`), or ask (`ask`);
 * - whether it is **fixable**: a stop of the merge chain the code can answer for, on
 *   which the card offers « Rebase, resolve and fix ».
 *
 * A code is never renamed once it has been written: the board's select options and
 * the history are spelled with it. A new cause is a new code.
 */

import type { Language, Phrase } from "./said.ts"
import { said, trim } from "./text.ts"

/** The families, in the order a legend lists them. */
export const BLOCK_FAMILIES = ["merge", "session", "infrastructure", "question", "access"] as const

/** Who has to move for the ticket to move again. */
export const BLOCK_MOVERS = ["ponos", "user", "external"] as const

/** What the card offers, beside the cause. */
export const BLOCK_ACTIONS = ["retry", "answer", "clean", "base-ci", "open-pr"] as const

export interface Cause {
  family: (typeof BLOCK_FAMILIES)[number]
  who: (typeof BLOCK_MOVERS)[number]
  action: (typeof BLOCK_ACTIONS)[number]
  policy: `retry:${number}` | "wait-base" | "wait-billing" | "ask"
  label: Record<Language, string>
  help: Record<Language, string>
  /** The phrases its sentence is said with: the first when there is nothing more specific. */
  said: readonly Phrase[]
}

/** The catalogue, in the order the board's select offers it. */
export const CAUSES = {
  // -- the merge chain ------------------------------------------------------
  "merge.base-red": {
    family: "merge",
    who: "external",
    action: "base-ci",
    policy: "wait-base",
    label: { en: "Base is red", fr: "Base rouge" },
    help: {
      en: "The base branch's own CI fails: nothing merges onto it until it is green again.",
      fr: "La CI de la branche de base échoue : rien n'y fusionne tant qu'elle n'est pas verte.",
    },
    said: [],
  },
  "merge.checks-failed": {
    family: "merge",
    who: "ponos",
    action: "open-pr",
    policy: "retry:1",
    label: { en: "Checks failed", fr: "Vérifications rouges" },
    help: {
      en: "The pull request's checks still fail after its conflicts were resolved or a session tried to repair them: look at what broke.",
      fr: "Les vérifications de la pull request échouent encore après la résolution des conflits ou une session de réparation : regardez ce qui a cassé.",
    },
    said: ["checks-red", "checks-red-mended"],
  },
  "ci.billing": {
    family: "merge",
    who: "user",
    action: "open-pr",
    policy: "wait-billing",
    label: { en: "GitHub billing", fr: "Facturation GitHub" },
    help: {
      en: "GitHub Actions starts no job on this account until its billing is settled: its merges wait, and go on once the CI runs again.",
      fr: "GitHub Actions ne démarre aucun job sur ce compte tant que sa facturation n'est pas réglée : ses fusions attendent, et reprennent dès que la CI tourne de nouveau.",
    },
    said: ["checks-billing"],
  },
  "ci.rework-exhausted": {
    family: "merge",
    who: "user",
    action: "open-pr",
    policy: "ask",
    label: { en: "CI retries spent", fr: "Reprises CI épuisées" },
    help: {
      en: "Ponos put the ticket back to work on its red CI or its conflict as many times as `review.ci_retries` allows, and the pull request is still not green: decide what next.",
      fr: "Ponos a remis le ticket au travail sur sa CI rouge ou son conflit autant de fois que `review.ci_retries` le permet, et la pull request n'est toujours pas verte : décidez de la suite.",
    },
    said: [],
  },
  "merge.local-ci-failed": {
    family: "merge",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Local CI red", fr: "CI locale rouge" },
    help: {
      en: "The project's CI, run on this machine before the pull request, still fails after every attempt: say what to fix, or turn the local CI off for the project.",
      fr: "La CI du projet, lancée sur cette machine avant la pull request, échoue encore après toutes les tentatives : dites quoi corriger, ou désactivez la CI locale du projet.",
    },
    said: [],
  },
  "merge.base-moving": {
    family: "merge",
    who: "ponos",
    action: "retry",
    policy: "wait-base",
    label: { en: "Base moving too fast", fr: "Base trop mouvante" },
    help: {
      en: "The base moved between every replay: merge it by hand, or run it again when it is quieter.",
      fr: "La base a bougé entre chaque rejeu : fusionnez à la main, ou relancez quand elle est plus calme.",
    },
    said: ["rebased-too-often"],
  },
  "merge.refused": {
    family: "merge",
    who: "external",
    action: "open-pr",
    policy: "ask",
    label: { en: "Merge refused", fr: "Fusion refusée" },
    help: {
      en: "GitHub would not merge the pull request: its page says why.",
      fr: "GitHub n'a pas voulu fusionner la pull request : sa page dit pourquoi.",
    },
    said: ["merge-refused"],
  },
  "merge.conflict-decision": {
    family: "merge",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Conflict to decide", fr: "Conflit à trancher" },
    help: {
      en: "The conflict with the base needs a choice only you can make: answer on the ticket.",
      fr: "Le conflit avec la base demande un choix que vous seul pouvez faire : répondez sur le ticket.",
    },
    said: ["conflict-open"],
  },
  "merge.conflict-unfinished": {
    family: "merge",
    who: "ponos",
    action: "retry",
    policy: "retry:1",
    label: { en: "Conflicts left open", fr: "Conflits inachevés" },
    help: {
      en: "The session said it resolved the conflicts and did not: nothing was pushed.",
      fr: "La session dit avoir résolu les conflits et ne l'a pas fait : rien n'a été poussé.",
    },
    said: ["conflict-unfinished"],
  },
  "merge.pushed-over": {
    family: "merge",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Branch pushed meanwhile", fr: "Branche poussée entre-temps" },
    help: {
      en: "Someone else pushed to the branch while it was being resolved: say which side wins.",
      fr: "Quelqu'un a poussé sur la branche pendant la résolution : dites quel côté l'emporte.",
    },
    said: ["pushed-over"],
  },
  "merge.push-refused": {
    family: "merge",
    who: "external",
    action: "retry",
    policy: "retry:2",
    label: { en: "Push refused", fr: "Push refusé" },
    help: {
      en: "The commits are kept on this machine, but the remote refused them.",
      fr: "Les commits sont gardés sur cette machine, mais le dépôt distant les a refusés.",
    },
    said: ["push-refused"],
  },
  "merge.agent-files": {
    family: "merge",
    who: "ponos",
    action: "answer",
    policy: "ask",
    label: { en: "Agent files committed", fr: "Fichiers d'agent commités" },
    help: {
      en: "A commit adds .claude/, skills-lock.json or CLAUDE.md: they leave the branch before the push.",
      fr: "Un commit ajoute .claude/, skills-lock.json ou CLAUDE.md : ils sortent de la branche avant le push.",
    },
    said: ["agent-files-refused"],
  },
  "merge.no-pr": {
    family: "merge",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "No pull request", fr: "Pas de pull request" },
    help: {
      en: "It was validated, but there is no pull request to merge: was one ever opened?",
      fr: "Il a été validé, mais il n'y a aucune pull request à fusionner : en a-t-on ouvert une ?",
    },
    said: ["no-pull-request"],
  },
  "merge.pr-closed": {
    family: "merge",
    who: "user",
    action: "open-pr",
    policy: "ask",
    label: { en: "Pull request closed", fr: "Pull request fermée" },
    help: {
      en: "Its pull request was closed rather than merged: reopen it, or run the ticket again.",
      fr: "Sa pull request a été fermée au lieu d'être fusionnée : rouvrez-la, ou relancez le ticket.",
    },
    said: ["pull-request-closed"],
  },
  // -- a session that came back with nothing --------------------------------
  "session.killed": {
    family: "session",
    who: "ponos",
    action: "retry",
    policy: "retry:1",
    label: { en: "Session cut short", fr: "Session interrompue" },
    help: {
      en: "The session did not make it to the end: its log says where it stopped.",
      fr: "La session n'est pas allée au bout : son journal dit où elle s'est arrêtée.",
    },
    said: ["session-failed"],
  },
  "session.not-started": {
    family: "infrastructure",
    who: "ponos",
    action: "retry",
    policy: "retry:2",
    label: { en: "Session not started", fr: "Session pas démarrée" },
    help: {
      en: "The Claude session would not start: check that the CLI runs on this machine.",
      fr: "La session Claude n'a pas voulu démarrer : vérifiez que le CLI tourne sur cette machine.",
    },
    said: ["no-session"],
  },
  "session.no-answer": {
    family: "session",
    who: "ponos",
    action: "retry",
    policy: "retry:1",
    label: { en: "No answer written", fr: "Aucune réponse écrite" },
    help: {
      en: "The session stopped without writing its answer.",
      fr: "La session s'est arrêtée sans écrire sa réponse.",
    },
    said: ["no-answer"],
  },
  "session.network": {
    family: "infrastructure",
    who: "external",
    action: "retry",
    policy: "retry:1",
    label: { en: "Network or API cut", fr: "Coupure réseau ou API" },
    help: {
      en: "The session ended on the network or the API being away, again and again: run it again once the connection is back.",
      fr: "La session s'est arrêtée sur une coupure du réseau ou de l'API, plusieurs fois de suite : relancez-la quand la connexion est revenue.",
    },
    said: ["network-cut"],
  },
  "session.no-commit": {
    family: "session",
    who: "ponos",
    action: "retry",
    policy: "retry:1",
    label: { en: "Nothing committed", fr: "Aucun commit" },
    help: {
      en: "The session called itself done without a single commit.",
      fr: "La session s'est déclarée terminée sans un seul commit.",
    },
    said: ["nothing-committed"],
  },
  "session.question": {
    family: "question",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Question for you", fr: "Question pour vous" },
    help: {
      en: "The session stopped to ask you something: answer on the ticket and it carries on.",
      fr: "La session s'est arrêtée pour vous poser une question : répondez sur le ticket et elle reprend.",
    },
    said: ["asked-something"],
  },
  "session.over-budget": {
    family: "session",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Spending limit reached", fr: "Plafond de dépense atteint" },
    help: {
      en: "The session reached the ticket's spending limit: raise it or split the ticket, then answer.",
      fr: "La session a atteint le plafond du ticket : relevez-le ou découpez le ticket, puis répondez.",
    },
    said: ["over-ticket-budget"],
  },
  "publish.failed": {
    family: "session",
    who: "ponos",
    action: "retry",
    policy: "retry:1",
    label: { en: "Publication failed", fr: "Publication échouée" },
    help: {
      en: "It was validated, but publishing it did not work: the working folder is kept.",
      fr: "Il a été validé, mais la publication n'a pas fonctionné : le dossier de travail est gardé.",
    },
    said: ["not-published"],
  },
  // -- Ponos's own machinery ------------------------------------------------
  "worktree.residue": {
    family: "infrastructure",
    who: "ponos",
    action: "clean",
    policy: "retry:1",
    label: { en: "Worktree in the way", fr: "Worktree encombré" },
    help: {
      en: "The ticket's worktree could not be made, usually because of a folder left behind: ponos clean, then run it again.",
      fr: "Le worktree du ticket n'a pas pu être créé, souvent à cause d'un dossier resté là : ponos clean, puis relancez.",
    },
    said: ["no-worktree"],
  },
  "worktree.setup-failed": {
    family: "infrastructure",
    who: "user",
    action: "retry",
    policy: "ask",
    label: { en: "Setup failed", fr: "Préparation échouée" },
    help: {
      en: "The project's setup command failed in the new worktree: its last lines are in the comment, and no session was started.",
      fr: "La commande de préparation du projet a échoué dans le nouveau worktree : ses dernières lignes sont dans le commentaire, aucune session n'a été lancée.",
    },
    said: ["setup-failed"],
  },
  "worktree.interrupted": {
    family: "infrastructure",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Work interrupted", fr: "Travail interrompu" },
    help: {
      en: "A run on it stopped half-way: say whether to start it over.",
      fr: "Un passage s'est arrêté à mi-chemin : dites s'il faut le reprendre.",
    },
    said: ["publication-interrupted"],
  },
  "runner.crashed": {
    family: "infrastructure",
    who: "ponos",
    action: "retry",
    policy: "retry:1",
    label: { en: "Ponos crashed", fr: "Ponos a planté" },
    help: {
      en: "The runner itself broke on this ticket: the error is in its comment.",
      fr: "Le runner lui-même a cassé sur ce ticket : l'erreur est dans son commentaire.",
    },
    said: ["crashed"],
  },
  "board.write-failed": {
    family: "infrastructure",
    who: "external",
    action: "retry",
    policy: "retry:2",
    label: { en: "The board refused the write", fr: "Écriture refusée par le board" },
    help: {
      en: "The answer could not be written to the ticket; it is still on disk.",
      fr: "La réponse n'a pas pu être écrite dans le ticket ; elle est toujours sur le disque.",
    },
    said: ["answer-not-written"],
  },
  "board.read-failed": {
    family: "infrastructure",
    who: "external",
    action: "retry",
    policy: "retry:2",
    label: { en: "Ticket unreadable", fr: "Ticket illisible" },
    help: {
      en: "What the ticket says could not be read from the board.",
      fr: "Ce que dit le ticket n'a pas pu être lu sur le board.",
    },
    said: ["unreadable"],
  },
  // -- what only a person can give ------------------------------------------
  "access.sudo": {
    family: "access",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Needs sudo", fr: "Demande sudo" },
    help: {
      en: "The work needs a command run as root, which a session is not allowed to.",
      fr: "Le travail demande une commande en root, ce qu'une session n'a pas le droit de faire.",
    },
    said: [],
  },
  "access.credentials": {
    family: "access",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Credentials missing", fr: "Identifiants manquants" },
    help: {
      en: "The work needs an access or a key this machine does not have.",
      fr: "Le travail demande un accès ou une clé que cette machine n'a pas.",
    },
    said: [],
  },
  "access.browser": {
    family: "access",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Browser blocked", fr: "Navigateur bloqué" },
    help: {
      en: "A page stopped the session in a browser profile — a CAPTCHA, a sign-in, a verification, a limit: get past it on the machine, then answer « done ».",
      fr: "Une page a arrêté la session dans un profil de navigateur — CAPTCHA, connexion, vérification, limite : passez-la sur la machine, puis répondez « fait ».",
    },
    said: [],
  },
  "project.no-repo": {
    family: "access",
    who: "user",
    action: "retry",
    policy: "ask",
    label: { en: "Project not found", fr: "Projet introuvable" },
    help: {
      en: "Its project's repository is not on this machine: fix the project's page, then run it again.",
      fr: "Le dépôt de son projet n'est pas sur cette machine : corrigez la page du projet, puis relancez.",
    },
    said: ["no-project"],
  },
  "ticket.empty": {
    family: "question",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Empty ticket", fr: "Ticket vide" },
    help: {
      en: "There is nothing to work from: give it a title or a description.",
      fr: "Il n'y a rien pour commencer : donnez-lui un titre ou une description.",
    },
    said: ["empty-ticket"],
  },
  "ticket.kind-unsure": {
    family: "question",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Type to choose", fr: "Type à choisir" },
    help: {
      en: "Ponos could not tell which kind of ticket this is: choose it in the Type column.",
      fr: "Ponos n'a pas su dire de quel type est ce ticket : choisissez-le dans la colonne Type.",
    },
    said: ["kind-unknown", "kind-unsure", "kind-hesitant"],
  },
  "ticket.after-cancelled": {
    family: "question",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Awaited ticket cancelled", fr: "Ticket attendu abandonné" },
    help: {
      en: "A ticket it waits for was cancelled and will never finish: remove that dependency, or cancel this one too.",
      fr: "Un ticket qu'il attend a été abandonné et ne finira jamais : retirez cette dépendance, ou abandonnez celui-ci aussi.",
    },
    said: [],
  },
  "project.which-repo": {
    family: "question",
    who: "user",
    action: "answer",
    policy: "ask",
    label: { en: "Repository to choose", fr: "Dépôt à choisir" },
    help: {
      en: "A code ticket without a project: choose the project whose repository it works in.",
      fr: "Un ticket de code sans projet : choisissez le projet dans le dépôt duquel il travaille.",
    },
    said: ["project-which-repo"],
  },
  "unknown": {
    family: "infrastructure",
    who: "ponos",
    action: "retry",
    policy: "ask",
    label: { en: "Unclassified", fr: "Non classé" },
    help: {
      en: "A stop from before causes had codes, whose sentence matched none of them.",
      fr: "Un arrêt d'avant les codes, dont la phrase ne correspond à aucun d'eux.",
    },
    said: [],
  },
} as const satisfies Record<string, Cause>

export type BlockCode = keyof typeof CAUSES
export const BLOCK_CODES = Object.keys(CAUSES) as BlockCode[]
export const UNKNOWN_BLOCK = "unknown" satisfies BlockCode

/**
 * The stops a session on the pull request's own branch can answer for: rebase it,
 * resolve its conflicts, fix its red jobs. Never the billing of the account, nor what
 * only a person can give: nothing in the branch would change them.
 */
export const FIXABLE: ReadonlySet<string> = new Set<BlockCode>([
  "merge.checks-failed",
  "merge.local-ci-failed",
  "merge.base-moving",
  "merge.refused",
  "merge.conflict-unfinished",
  "merge.conflict-decision",
  "ci.rework-exhausted",
])

/**
 * Of those, the one whose button asks for a word first: a conflict that needs a
 * choice is resolved by the choice given with it, or asked again.
 */
export const DECIDED = "merge.conflict-decision" satisfies BlockCode

/** A code read off the board or a file, as one of ours — "" for anything else. */
export function knownBlock(code: unknown): BlockCode | "" {
  const text = trim(said(code))
  return Object.hasOwn(CAUSES, text) ? (text as BlockCode) : ""
}

/** The cause of a code; throws on one the catalogue does not hold. */
export function causeOf(code: string): Cause {
  if (!Object.hasOwn(CAUSES, code)) throw new Error(`no such block code: '${code}' — see blocks.ts`)
  return CAUSES[code as BlockCode]
}

/** What the console draws for a code, or null for a code it should not draw. */
export function describeBlock(code: string) {
  if (!Object.hasOwn(CAUSES, code)) return null
  const { family, who, action, policy, label, help } = causeOf(code)
  return { code: code as BlockCode, family, who, action, policy, fix: FIXABLE.has(code), label, help }
}

// -- the sentences of the past ---------------------------------------------

// A fragment of a sentence the runner once wrote, and the cause it was said for:
// today's sentences and the older ones the history still holds, in both languages.
// Read in order, and the first fragment found wins — the specific ones come before
// "worktree", which a sentence about anything may mention. Frozen: the migration
// that reclasses the history reads it, and a migration does not change once it has run.
const HEARD: readonly (readonly [string, BlockCode])[] = [
  ["which repository to work in", "project.which-repo"],
  ["dans quel depot travailler", "project.which-repo"],
  ["billing of the", "ci.billing"],
  ["facturation du compte", "ci.billing"],
  ["checks fail", "merge.checks-failed"],
  ["verifications echouent", "merge.checks-failed"],
  ["keeps moving faster", "merge.base-moving"],
  ["avance plus vite", "merge.base-moving"],
  ["would not merge", "merge.refused"],
  ["could not be merged", "merge.refused"],
  ["n'a pas voulu fusionner", "merge.refused"],
  ["conflict needs a decision", "merge.conflict-decision"],
  ["demande une decision", "merge.conflict-decision"],
  ["not fully resolved", "merge.conflict-unfinished"],
  ["pas ete entierement resolus", "merge.conflict-unfinished"],
  ["since the runner last did", "merge.pushed-over"],
  ["depuis le dernier passage du runner", "merge.pushed-over"],
  ["closed rather than merged", "merge.pr-closed"],
  ["fermee au lieu d'etre fusionnee", "merge.pr-closed"],
  ["no pull request", "merge.no-pr"],
  ["aucune pull request", "merge.no-pr"],
  ["commits agent files", "merge.agent-files"],
  ["commite des fichiers d'agent", "merge.agent-files"],
  ["push was refused", "merge.push-refused"],
  ["pushing them was refused", "merge.push-refused"],
  ["push a ete refuse", "merge.push-refused"],
  ["setup command", "worktree.setup-failed"],
  ["commande de preparation", "worktree.setup-failed"],
  ["worktree", "worktree.residue"],
  ["publishing it did not work", "publish.failed"],
  ["publication n'a pas fonctionne", "publish.failed"],
  ["spending limit", "session.over-budget"],
  ["plafond de depense", "session.over-budget"],
  ["to ask you", "session.question"],
  ["poser une question", "session.question"],
  ["without deciding", "session.question"],
  ["without writing an answer", "session.no-answer"],
  ["sans ecrire de reponse", "session.no-answer"],
  ["without answering", "session.no-answer"],
  ["without committing", "session.no-commit"],
  ["without a single commit", "session.no-commit"],
  ["sans un seul commit", "session.no-commit"],
  ["network or the api was away", "session.network"],
  ["reseau ou l'api etait coupe", "session.network"],
  ["make it to the end", "session.killed"],
  ["pas allee au bout", "session.killed"],
  ["session failed", "session.killed"],
  ["would not start", "session.not-started"],
  ["could not be started", "session.not-started"],
  ["n'a pas voulu demarrer", "session.not-started"],
  ["answer could not be written", "board.write-failed"],
  ["write the answer", "board.write-failed"],
  ["ecrire la reponse", "board.write-failed"],
  ["runner itself broke", "runner.crashed"],
  ["runner lui-meme a casse", "runner.crashed"],
  ["find its project", "project.no-repo"],
  ["trouve son projet", "project.no-repo"],
  ["read what the ticket says", "board.read-failed"],
  ["lire ce que dit le ticket", "board.read-failed"],
  ["nothing here to work from", "ticket.empty"],
  ["rien pour commencer", "ticket.empty"],
  ["kind of ticket", "ticket.kind-unsure"],
  ["type de ce ticket", "ticket.kind-unsure"],
  ["quel type est ce ticket", "ticket.kind-unsure"],
  ["between two types", "ticket.kind-unsure"],
  ["entre deux types", "ticket.kind-unsure"],
]

/** Lower case, accents and curly apostrophes set aside: how `HEARD` is written. */
function folded(text: string): string {
  return text.replaceAll("’", "'").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase()
}

/** The code a sentence the runner once wrote stands for, `unknown` when none. */
export function classifyBlock(sentence: string): BlockCode {
  const heard = folded(sentence)
  return HEARD.find(([fragment]) => heard.includes(fragment))?.[1] ?? UNKNOWN_BLOCK
}
