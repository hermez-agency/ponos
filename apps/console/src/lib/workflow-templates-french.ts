/* The models a new workflow may start from (`workflow-templates.ts`), in French: fetched with the page that offers
 * them. The steps speak to Ponos as one speaks to it in a ticket, which is why they say « tu ». */
export const WORKFLOW_TEMPLATES_FRENCH: Record<string, string> = {
  // Rédiger, puis relire.
  "Write, then review": "Rédiger, puis relire",
  "A first draft, then a second look that corrects it and gives the final text.":
    "Un premier jet, puis une relecture qui le corrige et donne le texte final.",
  "Write the draft": "Écrire le premier jet",
  [`Write the text that is asked for in what this ticket was handed: keep to its subject, its readers and its length.

If nothing was handed, write a progress report on this project for somebody who does not follow it every day: what changed over the last two weeks, why it matters, and what comes next. Take the facts from the repository, its changelog and its finished tickets, and make none up.

Give the whole text, ready to be read, with nothing around it.`]: `Écris le texte demandé dans ce que ce ticket a reçu : tiens-toi à son sujet, à ses lecteurs et à sa longueur.

Si rien n’a été reçu, écris un point d’avancement de ce projet pour quelqu’un qui ne le suit pas tous les jours : ce qui a changé ces deux dernières semaines, pourquoi c’est important, et ce qui vient ensuite. Prends les faits dans le dépôt, son changelog et ses tickets terminés, sans en inventer.

Donne le texte entier, prêt à être lu, sans rien autour.`,
  "Review and correct": "Relire et corriger",
  [`Read the draft of the step before as a demanding editor who discovers it. Check that every fact is backed, that what matters comes first, and that each sentence is clear, correct and needed.

Give the whole corrected text, ready to use. Under it, say the three changes that matter most, and what a person should still check.`]: `Relis le premier jet de l’étape d’avant comme un éditeur exigeant qui le découvre. Vérifie que chaque fait est appuyé, que l’important vient en premier, et que chaque phrase est claire, correcte et utile.

Donne le texte corrigé en entier, prêt à servir. En dessous, dis les trois changements qui comptent le plus, et ce qu’une personne doit encore vérifier.`,

  // Diagnostiquer, puis corriger.
  "Diagnose, then fix": "Diagnostiquer, puis corriger",
  "Looks for the cause of a problem, fixes it when it is found, and says what is missing when it is not.":
    "Cherche la cause d’un problème, la corrige si elle est trouvée, et dit ce qui manque sinon.",
  "Find the cause": "Trouver la cause",
  [`Find the cause of the problem described in what this ticket was handed. If nothing was handed, take the most serious problem this project shows today: a red CI on its main branch, a test that fails, an error that comes back in its logs, a bug report nobody answered.

Reproduce it, follow it back to the line or the setting that causes it, and prove it with the command, the log or the test that shows it. Change nothing.

End with the problem, its cause, the proof, the fix you recommend, and how sure you are. If the cause is not proven, or if there is no problem, say so plainly.`]: `Trouve la cause du problème décrit dans ce que ce ticket a reçu. Si rien n’a été reçu, prends le problème le plus sérieux de ce projet aujourd’hui : une CI rouge sur sa branche principale, un test qui échoue, une erreur qui revient dans ses journaux, un bug signalé resté sans réponse.

Reproduis-le, remonte jusqu’à la ligne ou au réglage qui le provoque, et prouve-le par la commande, le journal ou le test qui le montre. Ne modifie rien.

Termine par le problème, sa cause, la preuve, la correction que tu recommandes, et ton degré de certitude. Si la cause n’est pas prouvée, ou s’il n’y a pas de problème, dis-le clairement.`,
  "Was the cause found and proven, and can it be fixed in this project's code?":
    "La cause a-t-elle été trouvée et prouvée, et peut-elle être corrigée dans le code de ce projet ?",
  "Fix the cause": "Corriger la cause",
  [`Fix the cause found by the diagnosis, and nothing else. First write a test that fails because of it, then make it pass, and run the project's checks before you finish.

Say what was wrong, what you changed, and how to check it.`]: `Corrige la cause trouvée par le diagnostic, et rien d’autre. Écris d’abord un test qui échoue à cause d’elle, fais-le passer, puis lance les vérifications du projet avant de terminer.

Dis ce qui n’allait pas, ce que tu as changé, et comment le vérifier.`,
  "Say what is missing": "Dire ce qui manque",
  [`The cause was not proven, or it is not in this project's code. From the diagnosis, write a short note for the person who will decide: what was checked and ruled out, the likeliest leads in order, and exactly what is needed to go further (an access, a log, a way to reproduce it).

If there was no problem to begin with, say only that.`]: `La cause n’a pas été prouvée, ou elle n’est pas dans le code de ce projet. À partir du diagnostic, écris une courte note pour la personne qui décidera : ce qui a été vérifié et écarté, les pistes les plus probables dans l’ordre, et exactement ce qu’il faut pour aller plus loin (un accès, un journal, un moyen de reproduire).

S’il n’y avait pas de problème au départ, dis seulement cela.`,

  // Trier une demande.
  "Sort a request": "Trier une demande",
  "Reads a request and sends it where it belongs: a fix, a specification, an answer or a question back.":
    "Lit une demande et l’envoie au bon endroit : correction, spécification, réponse ou question en retour.",
  "Read the request": "Lire la demande",
  [`Read the request this ticket was handed. If nothing was handed, take the oldest open issue of the project's repository that nobody has answered; if there is none, say so.

Sum it up in a few lines, without judging it: who asks, what they want, what they already tried, how urgent it is, and what is missing to act on it. Quote their own words where the meaning depends on them.`]: `Lis la demande que ce ticket a reçue. Si rien n’a été reçu, prends la plus ancienne issue ouverte du dépôt de ce projet à laquelle personne n’a répondu ; s’il n’y en a pas, dis-le.

Résume-la en quelques lignes, sans la juger : qui demande, ce qui est voulu, ce qui a déjà été essayé, à quel point c’est urgent, et ce qui manque pour agir. Cite les mots d’origine quand le sens en dépend.`,
  "What does this request need?": "De quoi cette demande a-t-elle besoin ?",
  "Something broken to fix": "Quelque chose de cassé à corriger",
  "Something to add or change": "Quelque chose à ajouter ou à changer",
  "A question to answer": "Une question qui attend une réponse",
  "Fix the bug": "Corriger le bug",
  [`Fix the bug the request describes. Reproduce it first with a test that fails, correct its cause, then run the project's checks.

If you cannot reproduce it, change nothing: say what you tried, and what you would need.`]: `Corrige le bug que la demande décrit. Reproduis-le d’abord avec un test qui échoue, corrige sa cause, puis lance les vérifications du projet.

Si tu n’arrives pas à le reproduire, ne change rien : dis ce que tu as essayé, et ce qu’il te faudrait.`,
  "Specify the change": "Spécifier le changement",
  [`Turn the request into a specification somebody can build from: the need, what is expected, what is out of scope, how to know it is done, and the parts of the project it touches.

Read the code to keep it realistic, and say how big the work is. Leave the code as it is.`]: `Fais de la demande une spécification à partir de laquelle quelqu’un peut construire : le besoin, ce qui est attendu, ce qui est hors périmètre, à quoi on reconnaît que c’est terminé, et les parties du projet concernées.

Lis le code pour rester réaliste, et dis l’ampleur du travail. Laisse le code tel qu’il est.`,
  "Write the answer": "Écrire la réponse",
  [`Answer the question, in the language and the tone of whoever asked it. Take the answer from the project's documentation and its code, give the exact steps or the exact setting, and say plainly what you could not check.

Only write the answer: sending it is left to a person.`]: `Réponds à la question, dans la langue et sur le ton de la personne qui la pose. Prends la réponse dans la documentation du projet et dans son code, donne les étapes exactes ou le réglage exact, et dis clairement ce que tu n’as pas pu vérifier.

Écris seulement la réponse : l’envoyer revient à une personne.`,
  "Ask for what is missing": "Demander ce qui manque",
  [`The request is not clear enough to act on, or there was none to sort. Write the short message that would settle it: what was understood, then three precise questions at most.

Only write it: sending it is left to a person.`]: `La demande n’est pas assez claire pour agir, ou il n’y en avait aucune à trier. Écris le court message qui trancherait : ce qui a été compris, puis trois questions précises au plus.

Écris-le seulement : l’envoyer revient à une personne.`,

  // Planifier, réaliser, documenter.
  "Plan, build, document": "Planifier, réaliser, documenter",
  "Takes an idea to a finished change: a plan first, then the code, then its documentation.":
    "Mène une idée jusqu’au changement terminé : un plan, puis le code, puis sa documentation.",
  "Plan the change": "Planifier le changement",
  [`Prepare the change described in what this ticket was handed. If nothing was handed, choose the small improvement that would help this project's users most, from its open issues, its notes or its code.

Write a plan that fits in one pull request: the goal, what is out of scope, the files to touch, the steps in order, and how each is checked. Point out what could break. Leave the code as it is.`]: `Prépare le changement décrit dans ce que ce ticket a reçu. Si rien n’a été reçu, choisis la petite amélioration qui aiderait le plus les utilisateurs de ce projet, d’après ses issues ouvertes, ses notes ou son code.

Écris un plan qui tient en une seule pull request : le but, ce qui est hors périmètre, les fichiers à toucher, les étapes dans l’ordre, et comment chacune se vérifie. Signale ce qui pourrait casser. Laisse le code tel qu’il est.`,
  "Build it": "Réaliser",
  [`Carry out the plan of the step before, in its order and no further. Follow the conventions of the repository, cover the change with tests, and run the project's checks.

If a part of the plan proves wrong, do what is right, and say what you changed in it and why.`]: `Réalise le plan de l’étape d’avant, dans son ordre et sans aller plus loin. Suis les conventions du dépôt, couvre le changement par des tests, et lance les vérifications du projet.

Si une partie du plan se révèle fausse, fais ce qui est juste, et dis ce que tu y as changé et pourquoi.`,
  "Document it": "Documenter",
  [`Bring the documentation up to date with what the step before built: the README or the guide, the changelog if the project keeps one, and any example that is no longer true. Add the missing section when the change is described nowhere.

Write for the people who use it: what they can do now, and how. Change nothing but the documentation.`]: `Mets la documentation à jour avec ce que l’étape d’avant a réalisé : le README ou le guide, le changelog si le projet en tient un, et tout exemple qui n’est plus vrai. Ajoute la section qui manque si le changement n’est décrit nulle part.

Écris pour les personnes qui s’en servent : ce qu’elles peuvent faire maintenant, et comment. Ne modifie que la documentation.`,
}
