---
name: Ligne de commande
title: La ligne de commande ponos : piloter le Tableau, les sessions et le service depuis un terminal
description: Ce que fait la console, une commande ponos le fait aussi : status, list, show, move, comment, logs, doctor, schedules, on, edit, export et import, service et update. Les prompts On s'en servent aussi.
order: 8
group: automate
card: Tout le Tableau depuis un terminal.
---
La console est une fenêtre sur le Tableau ; la commande `ponos` est l'autre. L'installeur la met dans ton PATH, et elle lit et écrit le même `ponos.db` — un ticket déplacé depuis le terminal bouge sur le Tableau, avec les mêmes vérifications et le même journal.

{{film terminal-install | Un terminal lance la commande d'installation, qui vérifie ce que la machine a, clone Ponos, construit son environnement, installe la commande et écrit la configuration, jusqu'à « Ponos is installed. Start the console… », puis ponos --version. | Une ligne l'installe ; `ponos --version` dit laquelle tu as.}}

## Voir où en sont les choses

`ponos status`, c'est la barre de la console en texte : le démon, la console, les places prises et libres par projet, la file et pourquoi chaque ticket attend, les tickets récents. `ponos list` donne les tickets prêts, `ponos show <ticket>` la mission, le résultat et le journal d'un ticket — `--result` le résultat seul, à envoyer dans un fichier —, et `ponos logs -f` suit la session en cours étape par étape.

{{shot product/dashboard | Le haut de la page Tableau : la barre avec les sessions, les places, Pause, les tickets traités et les dollars dépensés, et les statistiques de la période. | La barre que `ponos status` imprime dans un terminal.}}

{{film terminal-cli | Un terminal lance ponos status, ponos list, ponos show, ponos schedules, ponos on avec un prompt pour la revue, et ponos mcp list. | Le Tableau, lu et piloté depuis un terminal.}}

## Les commandes dont tu te serviras

| Commande | Ce qu'elle fait |
| --- | --- |
| `ponos status` | démon, console, places et file, tickets récents |
| `ponos list` | les tickets prêts, et leur projet |
| `ponos show <ticket>` | sa mission, son résultat et son journal (`--result` : le résultat seul) |
| `ponos move <ticket> <statut>` | change son statut comme la console (`--from`, `--at`) |
| `ponos comment <ticket> "texte"` | le commente, comme une réponse depuis la console |
| `ponos edit <ticket> --title …` | change ses champs : corps, priorité, modèle, projet, type, `--after`… |
| `ponos on <ticket> "prompt"` | écrit son prompt On ; vide, l'efface |
| `ponos stop <ticket>` / `ponos resume <ticket>` | met en pause une session en cours, la remet en Prêt |
| `ponos logs <ticket>` | le journal d'une session (`-f` : suivre celle en cours) |
| `ponos schedules` | les récurrences, et leur prochain lancement (`--run <nom>` : maintenant) |
| `ponos history` | ce qui a été traité (`--csv --project … --month …` : les coûts) |
| `ponos doctor` | le diagnostic complet |
| `ponos pause` / `ponos resume` | met Ponos tout entier en pause, et le relance |
| `ponos service on` / `off` / `status` | le démon et la console |
| `ponos update` | passe à la dernière version (`--check` : regarder seulement) |
| `ponos export` / `import` / `migrate` | ce Ponos dans une archive, refondu ailleurs, ou déménagé entier sur une autre machine |

Un ticket se nomme par son identifiant public (`PON-142`, en minuscules ou majuscules), son identifiant complet, ses huit derniers caractères ou son URL. La liste entière, c'est `ponos --help`.

{{shot product/ticket-journal | L'onglet Activité d'un ticket terminé : sa session passée de 13 étapes à 3,92 $, sa pull request #441 fusionnée et Voir le diff. | Ce qu'impriment `ponos show` et `ponos logs`, tel que la console le dessine.}}

## Depuis la console aussi

Une ligne tapée avec `>` dans une [conversation](/fr/product/conversations/) lance une courte liste de ces commandes — `>status`, `>list`, `>doctor`, `>logs`, `>schedules` et quelques autres — avec sa sortie affichée dans la page. Ce qui lance des sessions, remplace le code ou supprime des worktrees reste dans un terminal.

{{shot product/schedules | La page Récurrences : quatre récurrences avec leur prochain lancement, leur dernier résultat, leur coût du mois et leur interrupteur. | Les mêmes récurrences que liste `ponos schedules`.}}

Chaque commande et chaque option sont dans [toutes les commandes](https://the-ponos.app/docs/usage/#usage) ; déménager une installation, dans [export et import](https://the-ponos.app/docs/installation/#export-and-import) (en anglais).
