---
name: KittyClaw
title: Ponos ou KittyClaw
description: KittyClaw est un kanban local où des agents de plusieurs fournisseurs font avancer des tickets dans des chaînes que tu configures, colonne par colonne. Ponos fait tourner Claude Code sur quatre sortes de tâches, avec une route fixée pour chacune, et te demande avant que quoi que ce soit n'entre ou ne sorte.
verified: 2026-12-16
order: 4
---
KittyClaw et Ponos sont les deux plus proches de cette liste : un tableau local où des agents traitent des tickets, plus que du code, un point de contrôle humain. KittyClaw te laisse **construire la chaîne** — un traitement par colonne, des aiguillages, des planifications — avec plusieurs agents. Ponos donne à chaque **type de tâche sa propre route**, sur Claude Code, et le point de contrôle est toujours le même geste.

## En un coup d'œil

| | Ponos | KittyClaw | Sources |
| --- | --- | --- | --- |
| Ce que c'est | Un harnais autour de Claude Code : un ticket en *Prêt* devient une session, et revient pour que tu le lises | Un plan de contrôle local du travail mené par des agents IA, sur un kanban | [KittyClaw](https://kittyclaw.dev/) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code ; tout autre modèle avec une clé OpenRouter | Claude Code, OpenAI Codex, Grok Build, Mistral Vibe, modèles Ollama locaux | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| Le déroulé | Des colonnes fixes ; le type du ticket décide de sa route | Des colonnes que tu configures, chacune avec son traitement, ses aiguillages et ses tâches planifiées | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Sortes de tâches | Code, rédaction, action externe, publication | Code, et workflows répétables — propositions, plans d'action, publications | [KittyClaw](https://kittyclaw.dev/use-cases) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| L'intégration | Une pull request sur GitHub, fusionnée quand tu passes le ticket en *Validé* | Les branches des tickets fusionnées en local par une file d'intégration ; des points de contrôle humains où tu les places | [KittyClaw](https://github.com/Ekioo/KittyClaw/blob/main/docs/worktree-workflow.md) · [Ponos](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) |
| Depuis ton téléphone | La console via Tailscale ; Telegram et Slack, où ta réponse arrive sur le ticket | Boucle locale seulement par défaut ; accès distant par un compte KittyClaw avec 2FA | [KittyClaw](https://github.com/Ekioo/KittyClaw/blob/main/docs/network-access.md) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Systèmes | Linux, macOS, WSL ; une image Docker et un modèle Dokploy | Installeur Windows ; paquet macOS expérimental ; Linux depuis les sources (.NET 10) | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Licence | MIT | AGPL-3.0-or-later, avec des clauses en plus sur le nom et l'attribution (MIT jusqu'à v0.11) | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Installation | Une commande, `curl … \| sh` | Un installeur sous Windows, `./run.sh` depuis les sources ailleurs | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Rien n'entre sans ton oui

{{shot product/board-review | Le tableau Ponos : des tickets en attente dans En revue, Décider et Débloquer sur leurs cartes | Dans Ponos, ce qu'une session a fait attend en *En revue* jusqu'à ton oui.}}

KittyClaw te laisse placer des points de contrôle humains où tu veux dans une chaîne. Dans Ponos, le point de contrôle n'est pas à concevoir : chaque ticket qui change quelque chose revient en *En revue*, et seul son passage en *Validé* fusionne la pull request ou publie le texte. Tu peux t'en dispenser pour un type de ticket qui a ta confiance — l'interrupteur est éteint pour les quatre par défaut.

## Quatre sortes de tâches, chacune sa route

Les deux font plus que du code. Dans Ponos, le type d'un ticket décide de la façon dont il est mené, pour que chacun échoue sans dégâts : le **code** dans un worktree qui finit en pull request, la **rédaction** dans un dossier de travail sans dépôt à modifier, une **action externe** qui journalise chaque changement et s'arrête au premier doute, une **publication** en deux temps — préparée, puis envoyée une fois validée.

## Un tableau à toi, MIT, une commande

{{shot product/board | Le tableau Ponos dans la console, avec ses colonnes de Backlog à Terminé | Le tableau est à toi, sur ta machine : une colonne par étape, de *Backlog* à *Terminé*.}}

Les deux gardent leur tableau sur ta machine, en SQLite. Ponos s'installe en une ligne sous Linux ou macOS et tourne en service ; sa console répond depuis ton téléphone via Tailscale, et Telegram ou Slack ramènent tes réponses au ticket. Le tout est sous MIT.

## Quand KittyClaw est le meilleur choix

- **Tu veux concevoir la chaîne toi-même** — un traitement par colonne, des aiguillages entre colonnes, des planifications sur une colonne.
- **Tu utilises plusieurs agents** : Codex, Grok Build, Mistral Vibe ou un modèle Ollama local à côté de Claude Code.
- **Tu es sous Windows**, avec un installeur.
- **Tes agents doivent piloter le tableau eux-mêmes**, par son API REST ou son serveur MCP.

## Sources

Lues le 16 décembre 2026 :

- KittyClaw — [site](https://kittyclaw.dev/), [cas d'usage](https://kittyclaw.dev/use-cases), [kanban auto-hébergé](https://kittyclaw.dev/self-hosted-ai-agent-kanban), [dépôt et README](https://github.com/Ekioo/KittyClaw), [workflow des worktrees](https://github.com/Ekioo/KittyClaw/blob/main/docs/worktree-workflow.md), [accès réseau](https://github.com/Ekioo/KittyClaw/blob/main/docs/network-access.md), [versions](https://github.com/Ekioo/KittyClaw/releases) (dernière : 0.35.1, le 13 décembre 2026).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [les types de ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validé](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [Telegram et Slack](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Les deux gèrent-ils des tâches qui ne sont pas du code ?

Oui. KittyClaw décrit des workflows répétables — un brief client transformé en proposition, des notes de réunion en plan d'action, un calendrier éditorial en publications. Ponos a des tickets de rédaction, d'action externe et de publication à côté du code.

### KittyClaw ouvre-t-il des pull requests sur GitHub ?

Sa documentation des worktrees décrit des branches de tickets fusionnées en local, par une file d'intégration, dans une branche d'intégration. Ponos ouvre une pull request GitHub pour chaque ticket de code et la fusionne quand tu valides.

### KittyClaw est-il gratuit ?

Son site dit que l'application est gratuite en auto-hébergement, et son code est sous AGPL-3.0-or-later. Ponos est sous MIT.
