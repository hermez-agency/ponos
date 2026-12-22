---
name: Slack
title: Slack pour tes tickets Claude Code — la question dans un salon, la réponse dans le fil
description: Ponos poste dans un salon Slack la question, l'échec ou la pull request d'un ticket, et la réponse tapée dans le fil devient un commentaire sur le ticket. Une app Slack, deux scopes, une invitation.
order: 12
group: connect
card: La question dans un salon, la réponse dans le fil.
logo: slack
---
Slack, c'est là où l'équipe est déjà. Ponos y poste les moments qui demandent quelqu'un — une session arrêtée sur une question, une pull request qui attend, une passe en échec — et **une réponse tapée dans le fil de la question arrive sur le ticket**.

## Les réponses dans le fil

Une question est postée dans le salon et se répond **dans son fil**. C'est ce qui permet à deux tickets d'attendre en même temps sans mélanger leurs réponses — et c'est pourquoi un message tapé dans le salon lui-même ne répond à rien s'il ne nomme pas son ticket, par son lien ou les huit caractères que Ponos affiche partout. Un salon a d'autres conversations, et le « ok » d'un collègue n'approuve rien.

La réponse devient un **commentaire sur le ticket**, et un commentaire est ce qui réveille un ticket bloqué : mêmes règles, même prompt qu'une réponse tapée dans la console. *oui*, *ok*, *ship it*, 👍 et leurs contraires sont lus comme un verdict et écrits en clair pour la session ; le reste passe tel quel.

{{shot product/ticket-discussion | L'onglet Discussion d'un ticket en revue : le rapport de Ponos, « To review — PR #219 · 2 commits · 50 minutes », et la zone de réponse. | Une réponse dans le fil arrive ici, en commentaire sur le ticket.}}

Les mêmes moments font sonner la cloche de la console : le salon et le *Tableau* ne racontent jamais deux histoires.

{{shot product/bell | La cloche des notifications ouverte sur le Tableau : une session qui attend une réponse, une étude de cas à lire, des checks en échec, des tickets terminés. | Ce que le salon apprend, la cloche le liste aussi.}}

## L'installer

Le runner interroge Slack : pas d'URL publique, pas de point d'entrée d'événements à héberger.

1. Sur api.slack.com/apps, *Create New App* › *From scratch*.
2. *OAuth & Permissions* › Bot Token Scopes : `chat:write`, et le scope d'historique de l'endroit où il vit — `channels:history` pour un salon public, `groups:history` pour un privé, `im:history` pour un message direct.
3. *Install to Workspace*, puis colle le jeton `xoxb-` dans les Réglages de la console, qui le scellent dans le coffre de Ponos (ou mets `PONOS_SLACK_TOKEN`).
4. `/invite @ton-bot` dans le salon — l'étape que tout le monde oublie — et donne l'identifiant du salon en `channel`. Son nom marche aussi avec le scope `channels:read` (`groups:read` pour un salon privé).
5. `allowed_users = ["U0123ABCD"]` : les identifiants des membres dont les réponses comptent. Vide, n'importe qui dans le salon peut répondre, et `ponos doctor` le dit.

{{shot product/settings-communication | Réglages › Communication dans la console Ponos : Telegram, Slack et les notifications push du navigateur. | Le jeton et le salon Slack vivent dans Communication.}}

{{film settings | Les réglages des intégrations l'un après l'autre : GitHub, Communication, Modèles et coûts, MCP. | La Communication, parmi les autres intégrations.}}

Cette dernière étape compte : une réponse devient un commentaire, un commentaire réveille le ticket, et un ticket lance une session qui a tous les droits sur la machine. Nomme les personnes à qui tu laisserais lancer une commande dessus — voir [qui écrit un ticket](https://the-ponos.app/docs/server/#who-can-write-a-ticket-can-run-commands-on-that-machine) (en anglais).

## Un ticket tapé dans le salon

Un message qui commence par `ticket:` est un ticket, pas une réponse : `ticket: ponos le bouton Stop n'apparaît pas sur mobile`. Le premier mot est le projet, la première ligne le titre ; `ticket!:` le met directement en *Prêt*. La commande `/ticket` de Slack demanderait une URL publique que Slack appellerait, et le runner n'en a pas — d'où `ticket:`. Ça ne marche qu'une fois que `allowed_users` nomme quelqu'un.

## Ce qui est posté

`[notify] events` choisit les moments — `blocked`, `failed`, `done` par défaut — et un **résumé** quotidien ou hebdomadaire envoie les tickets livrés, le coût par projet, le taux de fusion et ce qui attend une décision. Tout échoue en silence : un jeton expiré ou un bot retiré du salon ne fait jamais échouer un ticket, et la bande de santé de la console dit que le canal est en erreur.

{{shot product/phone-ticket | Un ticket en revue sur un téléphone : En revue, Décider, la PR #219, la CI en cours, Voir le diff. | Pour une décision qui demande le diff, la console sur le téléphone.}}

L'installation complète est dans [Slack — where the team already is](https://the-ponos.app/docs/channels/#slack--where-the-team-already-is) (en anglais). Seul et en déplacement ? [Telegram](/fr/product/telegram/) s'installe plus vite.
