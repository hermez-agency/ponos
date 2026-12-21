/* The French of what a message of a conversation offers: its row of actions
   (`said-actions.tsx`), the line over the bar while your last message is
   edited, and the link a ticket made of an answer carries back.

   Apart from `french.ts`, as `later-french.ts` is, and fetched when a
   conversation is drawn: the first load of a French page is held to a budget
   (tests/test_release.py), and the board itself says none of these. Same
   rule as there: the English sentence is the key. */

export const SAID_FRENCH: Record<string, string> = {
  "Copy the message": "Copier le message",
  "Edit and send again": "Modifier et renvoyer",
  "Make a ticket of this answer": "En faire un ticket",
  "From the conversation “{{title}}”": "Depuis la conversation « {{title}} »",
  "Open the conversation": "Ouvrir la conversation",
  "Editing your last message: its answer will be replaced.":
    "Vous modifiez votre dernier message : sa réponse sera remplacée.",
}
