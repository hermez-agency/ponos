---
name: Telegram
title: Telegram pour tes tickets Claude Code — être prévenu, et répondre d'un mot
description: Ponos t'écrit sur Telegram quand un ticket pose une question, échoue ou se termine, et ta réponse arrive sur le ticket en commentaire. Deux minutes à installer, sans URL publique ni webhook.
order: 11
group: connect
card: Sois prévenu, réponds d'un mot.
logo: telegram
---
Les deux moments qui ont besoin de toi — une session a posé une question, une pull request attend — sont justement ceux où tu as le moins de chances d'être devant ton bureau. Avec Telegram, Ponos te prévient là où tu es déjà, et **ce que tu réponds arrive sur le ticket**.

## Ce que dit un message, et ce que fait ta réponse

Un message nomme le ticket et son projet, dit en une phrase ce qui s'est passé, donne la question et ses options quand il y en a une, et le lien du ticket. Tu réponds `2`, ou *oui*, ou une phrase. Le runner en fait un **commentaire sur le ticket**, qui commence par *Answered from Telegram by …* — et un commentaire est déjà ce qui réveille un ticket bloqué : un *oui* tapé sur un téléphone suit exactement le chemin d'un *oui* tapé dans la console.

*oui*, *ok*, *vas-y*, 👍 — et *non*, *stop*, *annule*, 👎 — sont lus comme un verdict et écrits en clair pour la session, qui n'a jamais vu la notification ; le reste passe tel quel. Les réponses sont lues au début de chaque passe. À quelle question une réponse appartient se décide du plus précis au plus large : une réponse Telegram au message du runner, puis un ticket nommé dans le texte, puis la dernière question posée.

{{shot product/ticket-discussion | L'onglet Discussion d'un ticket en revue : le rapport de Ponos, « To review — PR #219 · 2 commits · 50 minutes », et la zone de réponse dessous. | Là où arrive ta réponse Telegram : la discussion du ticket, en commentaire.}}

Les mêmes moments font sonner la cloche de la console : rien de ce que dit Telegram ne manque au *Tableau*.

{{shot product/bell | La cloche des notifications ouverte sur le Tableau : une session qui attend une réponse, une étude de cas à lire, les checks d'une pull request en échec, des tickets terminés. | La cloche liste ce que Telegram t'annonce.}}

## L'installer

Ni URL publique, ni webhook, ni domaine : le runner *interroge* Telegram, et c'est pour ça que ce canal marche sur un portable derrière la box.

1. Parle à @BotFather, `/newbot`, et tape le jeton dans les Réglages de la console, qui le scellent dans le coffre de Ponos (ou mets `PONOS_TELEGRAM_TOKEN`).
2. Ouvre la conversation avec ton nouveau bot et écris-lui n'importe quoi.
3. Lance `ponos notify --pair` : il lit ce message et écrit l'identifiant de la conversation dans ta configuration.
4. `ponos notify` t'envoie un premier message.

{{shot product/settings-communication | Réglages › Communication dans la console Ponos : Telegram, Slack et les notifications push du navigateur. | Telegram se règle ici, à côté de Slack et des push.}}

{{film settings | Les réglages des intégrations l'un après l'autre : GitHub, Communication, Modèles et coûts, MCP. | La Communication parmi les autres intégrations.}}

Seule la conversation appairée est lue ; les messages de toute autre conversation sont jetés. Dans un **groupe**, nomme qui peut répondre avec `allowed_users = [123456789]` sous `[notify.telegram]` — les autres sont ignorés, et `ponos doctor` signale un canal qui répond à n'importe qui.

## Choisir ce qui te réveille

`[notify] events = ["blocked", "failed", "done"]` liste les moments qui valent un message : `blocked` attend une réponse, `done` est une pull request qui attend, `failed` un log à lire. `replies = false` garde les messages et arrête l'écoute. Un **résumé** — quotidien ou hebdomadaire — envoie les tickets livrés, le coût, le taux de fusion et ce qui attend une décision, calculés depuis `ponos.db` sans aucune session.

## Écrire un ticket depuis Telegram

Un message qui commence par `/ticket` est un ticket, pas une réponse : `/ticket ponos le bouton Stop n'apparaît pas sur mobile`. Le premier mot est le projet ; `/ticket!` le met directement en *Prêt*. Un message vocal avec `/ticket <projet>` en légende est transcrit quand une clé OpenRouter est réglée. Ça ne marche que si `allowed_users` nomme quelqu'un.

{{shot product/phone-ticket | Un ticket en revue sur un téléphone : En revue, Décider, la PR #219, la CI en cours, Voir le diff. | Quand la réponse demande plus qu'un mot, la console sur le téléphone.}}

Tout le canal est dans [Telegram — the two-minute channel](https://the-ponos.app/docs/channels/#telegram--the-two-minute-channel) (en anglais) ; une équipe dans un salon partagé préférera peut-être [Slack](/fr/product/slack/).
