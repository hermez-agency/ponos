---
name: Rédaction
title: Rédiger une newsletter ou des notes de version avec Claude Code, dans le ticket
description: Une newsletter, des notes de version, un brief, un résumé : Claude Code l'écrit directement dans le ticket, prêt à copier. Pas besoin de dépôt, rien n'est envoyé nulle part — le texte est à toi, à lire et à utiliser.
order: 2
ticket: Rédiger la newsletter de décembre
type: Rédaction
project: Newsletter — sans dépôt
mission: La newsletter de décembre pour nos clients : les trois nouveautés du mois (mode sombre, export CSV, recherche plus rapide), une phrase chacune, et un mot pour les fêtes. 150 mots au plus, notre ton habituel.
capture: La fenêtre du ticket dans la console Ponos, terminé : son résultat est la newsletter elle-même — un objet, trois courts paragraphes sur le mode sombre, l'export CSV et la recherche, un mot pour les fêtes.
caption: Le ticket *Terminé* : la newsletter est le résultat, prête à copier ou à télécharger.
---
Tous les tickets ne finissent pas en code. Une newsletter, les notes d'une version, un brief pour un client, le résumé d'un long fil : Claude Code les écrit bien, et un ticket est le bon endroit pour les demander et les garder.

## Le ticket, tel que tu l'écris

{{ticket}}

Quoi écrire, pour qui, quelle longueur, quel ton. La page de contexte de ton espace — qui tu es, comment tu écris — est lue avec chaque ticket : tu ne la répètes pas à chaque fois.

## Ce que Ponos rapporte

{{capture}}

Un ticket de rédaction tourne dans un **répertoire de travail jetable**, sans dépôt à modifier : sur un projet qui en a un, la session peut le lire — le changelog, la doc — et jamais y écrire. Le texte arrive dans le **Résultat** du ticket, prêt à copier ou à télécharger ; le journal dessous dit ce qui a été choisi et ce qui n'a pas été vérifié.

## Ce que tu valides

{{shot product/ticket-result | L'onglet Résultat d'un ticket dans la console Ponos, avec le texte rédigé et ce qui reste à vérifier | Le texte revient dans le *Résultat* du ticket, à relire là où tu as écrit la demande.}}

Tu lis le texte. Il est juste : copie-le là où il va. Presque : modifie-le sur place, ou demande un changement en commentaire et une nouvelle version s'écrit — chaque version est gardée, aucune n'est écrasée.

Rien ne sort du ticket. Envoyer la newsletter est une autre sorte de tâche — une [publication](https://the-ponos.app/fr/use-cases/publication/) —, qui attend ton oui.

## Les garde-fous

- **Aucun dépôt modifié** : la session se voit refuser tout push et toute pull request — [le type d'un ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket) (en anglais).
- **Chaque résultat est une version**, écrite par une session ou par ta main, et les précédentes restent — [la page d'un ticket](https://the-ponos.app/docs/tickets/#a-tickets-page-the-mission-the-result-and-the-journal).
- **Un doute est une question** : un ticket qui n'en dit pas assez s'arrête sur une question, à laquelle tu réponds depuis la console ou ton téléphone.

## FAQ

### Peut-il écrire en français, ou avec ma voix ?
Il écrit dans la langue du ticket, et lit chaque fois la page de contexte de ton espace — mets-y ton ton, ton public et les mots à éviter.

### Et si je veux qu'il envoie le texte aussi ?
Fais-en une publication : le texte est préparé et montré d'abord, et n'est envoyé qu'une fois le ticket passé en *Validé*.
