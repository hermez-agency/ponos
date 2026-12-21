/* The French of the statistics' table of model versions (`statistics-band.tsx`).

   Apart from `french.ts`, as `health-french.ts` is, and carried by the
   statistics' own chunk: the first load of a French page is held to a budget
   (tests/test_release.py). Same rule as there: the English sentence is the
   key. */

export const STATISTICS_FRENCH: Record<string, string> = {
  "By model version": "Par version de modèle",
  "No session ended in the period.": "Aucune session terminée sur la période.",
  "Median cost": "Coût médian",
  "Median duration": "Durée médiane",
  "Tickets taken up again": "Tickets repris",
  "Tickets blocked": "Tickets bloqués",
  "Tickets where another run followed one of this version.":
    "Tickets où une autre exécution a suivi l'une de cette version.",
  "Tickets where a run of this version ended blocked or failed.":
    "Tickets où une exécution de cette version a fini bloquée ou en échec.",
  "Unknown model": "Modèle inconnu",
  "{{count}} of {{total}} tickets": "{{count}} tickets sur {{total}}",
}
