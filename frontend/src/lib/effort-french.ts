/* The French of the effort: its levels, and what is said around the choice
   (`effort-input.tsx`, `ticket-settings.tsx`, `ticket-live.tsx`).

   Apart from `french.ts`, as `later-french.ts` is, and fetched when one of them
   is drawn: the first load of a French page is held to a budget
   (tests/test_release.py), and the board itself says none of these. Same rule
   as there: the English sentence is the key. « Effort » alone is the same word
   in both. */

export const EFFORT_FRENCH: Record<string, string> = {
  Default: "Par défaut",
  "Low effort": "Faible",
  "Medium effort": "Moyen",
  "High effort": "Élevé",
  "Very high effort": "Très élevé",
  "Maximum effort": "Maximum",
  "low effort": "effort faible",
  "medium effort": "effort moyen",
  "high effort": "effort élevé",
  "very high effort": "effort très élevé",
  "maximum effort": "effort maximum",
  "This model may not take an effort: the session then runs without it.":
    "Ce modèle n'accepte peut-être pas d'effort : la session tourne alors sans.",
  "This model has no effort levels: it runs as it does by default.":
    "Ce modèle n'a pas de niveaux d'effort : il tourne comme par défaut.",
  "This model stops at high effort: it runs at that level.":
    "Ce modèle s'arrête à l'effort élevé : il tourne à ce niveau.",
  "The longest and most expensive: only a person chooses it, here.":
    "Le plus long et le plus cher : seule une personne le choisit, ici.",
  "Change the effort": "Changer l'effort",
  "The effort could not be changed": "L'effort n'a pas pu être changé",
  "Counts from the next session: the one running keeps its own.":
    "Vaut pour la prochaine session : celle en cours garde le sien.",
  "asked for {{effort}}": "a demandé un {{effort}}",
  "gave it back the default effort": "lui a rendu l'effort par défaut",
}
