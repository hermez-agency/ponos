---
name: OpenRouter et modèles
title: Claude Code sur ton abonnement, une clé API Anthropic ou OpenRouter — qui répond à tes tickets
description: Chaque session de Ponos est Claude Code, payé de l'une de trois façons : ton abonnement connecté, une clé API Anthropic ou OpenRouter. Choisis le fournisseur et le modèle, un par ticket, et suis ce qu'il coûte.
order: 13
group: connect
card: Abonnement, clé Anthropic ou OpenRouter.
logo: openrouter
---
Chaque session que Ponos lance est Claude Code, et Claude Code, il faut bien que quelqu'un le paie. Sur un portable, la réponse est souvent déjà là — `claude` a été connecté une fois, sur ton abonnement. Sur un serveur, ou pour d'autres modèles, c'est un choix, qui se fait dans **Réglages › Modèles et coûts**.

## Trois fournisseurs

| Fournisseur | Ce que c'est | Ce qui va avec |
|---|---|---|
| CLI Claude Code | Claude Code connecté à ton nom, `claude auth login` une fois sur la machine | Ton abonnement. Le seul qui garde Claude in Chrome, et dont les crédits viennent par fenêtres, que Ponos sait attendre. |
| Clé API Anthropic | `ANTHROPIC_API_KEY`, dans le coffre de Ponos ou l'environnement | Facturé au token. Pas de navigateur, rien à attendre. |
| OpenRouter | `OPENROUTER_API_KEY` | Les sessions tournent là-bas, et un modèle est un slug OpenRouter. Pas de navigateur, rien à attendre. |

{{shot product/settings-models | Réglages › Modèles et coûts dans la console Ponos : le fournisseur — CLI Claude Code sur ton abonnement, une clé API Anthropic ou OpenRouter — et le modèle par défaut. | Le fournisseur et le modèle par défaut, dans une seule carte.}}

Une clé tapée là est scellée dans le coffre de Ponos, jamais écrite dans `config.toml`, et ne revient jamais au navigateur : le champ dit qu'elle est réglée et finit par …abcd, **Tester la connexion** demande à Anthropic si elle marche, et **Oublier** la retire. Une clé Anthropic n'est donnée à une session que si elle est le fournisseur — donnée à une session CLI, elle remplacerait sans bruit ton abonnement.

## OpenRouter, de deux façons

Une clé OpenRouter, c'est un compte devant tous les fournisseurs de modèles. Règle-la, et elle est simplement *là*, dans l'environnement de chaque session, en `OPENROUTER_API_KEY` : un ticket peut faire écrire un texte ou transcrire un fichier audio par un autre modèle et le payer, sans que le runner ait à savoir ce que c'est. La clé sert aussi au micro de la console : la dictée est transcrite par `openai/whisper-1` par défaut.

Choisis **OpenRouter** comme fournisseur, et ce sont les sessions elles-mêmes qui tournent là-bas : Claude Code parle à OpenRouter au lieu d'Anthropic, et un modèle devient un slug comme `openai/gpt-5` ou `anthropic/claude-sonnet-4.5`. Deux choses viennent avec : Claude in Chrome ne se charge pas, et la facture est celle d'OpenRouter — plus de fenêtre d'abonnement à attendre.

{{film settings | Les réglages des intégrations l'un après l'autre : GitHub, Communication, Modèles et coûts, MCP. | Modèles et coûts, entre Communication et MCP.}}

## Un modèle par ticket, un coût par ticket

Le modèle par défaut est `runner.model` ; un ticket, un agent ou une conversation peut nommer le sien. Le panneau latéral du ticket dit sur quoi il a tourné et ce qu'il a coûté, à côté du temps passé.

{{shot product/ticket-mission | Un ticket en revue, « Rate limit the search endpoint » : sa mission à gauche et, sur le côté, son statut, le type Code / Sécurité, le coût 3,96 $, le modèle opus et le temps passé. | Le modèle et le coût, sur le ticket lui-même.}}

Avant de partir, un ticket en *Prêt* affiche une estimation — le coût et la durée médians des tickets semblables, et ce qu'un sur cinq a dépassé — dès qu'au moins cinq d'entre eux ont rapporté un coût. Le haut du *Tableau* fait le total.

{{shot product/dashboard | Le haut de la page Tableau : sessions, places 0/2, Pause, tickets traités et dollars dépensés, puis les statistiques Ouverts, Fermés, Créés, Dépensé avec le graphique d'activité. | Ce qui a été dépensé, à côté de ce qui a été fait.}}

## Des limites qui tiennent

Sur l'abonnement, Ponos garde une réserve de chaque fenêtre — 5 % par défaut — pour que ton propre terminal ne reste jamais sans rien, et une fenêtre épuisée remet les tickets en *Prêt*, en attente de crédit, au lieu de les faire échouer. Avec une clé API ou OpenRouter, `[budget]` trace des lignes en dollars : `daily_usd` ne laisse plus rien partir une fois le total du jour atteint, `per_ticket_usd` arrête une session à sa limite et bloque le ticket avec la raison.

Le détail : [Who answers the sessions](https://the-ponos.app/docs/configuration/#who-answers-the-sessions), [Every other model](https://the-ponos.app/docs/configuration/#every-other-model) et [Spending limits](https://the-ponos.app/docs/credits/#spending-limits) (en anglais).
