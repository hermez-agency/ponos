/* The French of « Rebase, resolve and fix » beyond its name: the dialog a
   card opens before it, the field of a conflict to decide, and what a spent
   one says (`ticket-bits.tsx`, `ticket-talk.tsx`, the decision panel).

   Apart from `french.ts`, as `goal-french.ts` is, and fetched when such a
   button is drawn in French: the first load of a French page is held to a
   budget (tests/test_release.py), and these are words only a ticket stopped
   short of its merge says. The button's own name stays in `french.ts`, the
   board's cards say it. Same rule as there: the English sentence is the key. */

export const FIX_FRENCH: Record<string, string> = {
  "Instruction for the conflict (optional) — “keep main's version”":
    "Consigne pour le conflit (facultative) — « garde la version de main »",
  "Already tried {{count}} times": "Déjà tenté {{count}} fois",
  "Rebase, resolve and fix “{{title}}”?": "Rebaser, résoudre et corriger « {{title}} » ?",
  "A session takes the pull request's branch up again: it rebases it on the up-to-date base, resolves the conflicts and fixes the red jobs, then the ticket goes to {{column}} and the usual way — validation, then merge. A session that is paid for.":
    "Une session reprend la branche de la pull request : elle la rebase sur la base à jour, résout les conflits et corrige les jobs rouges, puis le ticket passe en {{column}} et reprend le circuit normal — validation, puis fusion. Une session payante.",
  "Rebase, resolve and fix — asked": "Rebaser, résoudre et corriger — demandé",
}
