---
name: Kanban Code
title: Ponos ou Kanban Code
description: Kanban Code est une application macOS native qui range sur un kanban chaque session Claude Code que tu lances, avec son terminal et sa pull request. Ponos fait tourner les tickets pour toi, sur quatre sortes de tâches, et attend ton oui avant que quoi que ce soit n'entre.
verified: 2026-12-16
order: 3
---
Kanban Code et Ponos mettent tous deux Claude Code sur un kanban. Kanban Code est un **poste de pilotage des sessions que tu mènes** : il retrouve chaque session lancée, donne son terminal à chaque carte, suit sa pull request. Ponos est un **exécutant** : tu écris le ticket, tu le passes en *Prêt*, et il revient sans que tu aies eu à être là.

## En un coup d'œil

| | Ponos | Kanban Code | Sources |
| --- | --- | --- | --- |
| Ce que c'est | Un harnais autour de Claude Code : un ticket en *Prêt* devient une session, et revient pour que tu le lises | Un kanban pour gérer les sessions Claude Code, en application native | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code ; tout autre modèle avec une clé OpenRouter | Claude Code | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| Les sessions | Lancées par Ponos quand un ticket arrive en *Prêt*, une à la fois ou plusieurs en parallèle | Les tiennes : il découvre chaque session Claude Code de `~/.claude/projects/`, chacune dans tmux | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Pull requests | Ouvertes par Ponos ; fusionnées quand tu passes le ticket en *Validé* | Retrouvées par `gh` une fois la branche poussée, suivies sur la carte avec leurs checks et leur revue | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) |
| Sortes de tâches | Code, rédaction, action externe, publication | Sessions de code | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Systèmes | Linux, macOS, WSL ; une image Docker et un modèle Dokploy | macOS 26 (Tahoe) ; Windows compilé depuis les sources | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Depuis ton téléphone | La console via Tailscale ; Telegram et Slack, où ta réponse arrive sur le ticket | Son application iPhone, par push ; Pushover en option | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Licence | MIT | Apache-2.0 | [Kanban Code](https://github.com/langwatch/kanban-code/blob/main/LICENSE) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Installation | Une commande, `curl … \| sh` | Le `.app` de ses versions, glissé dans Applications | [Kanban Code](https://github.com/langwatch/kanban-code/releases) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Rien n'entre sans ton oui

{{shot product/board-review | Le tableau Ponos : des tickets en attente dans En revue, Décider et Débloquer sur leurs cartes | Dans Ponos, ce qu'une session a fait attend en *En revue* jusqu'à ton oui.}}

Kanban Code suit une pull request jusqu'à sa fusion sur GitHub — la fusion t'appartient, et se fait là-bas. Ponos garde cette décision sur le tableau : un ticket revient en *En revue*, et le passer en *Validé* fusionne la pull request, ou publie le texte. Rien n'entre autrement, sauf si tu coupes toi-même la relecture pour un type de ticket.

## Quatre sortes de tâches, pas seulement du code

Kanban Code s'occupe de sessions de code. Un ticket Ponos a un type : le **code** revient en pull request, la **rédaction** en texte dans le ticket, une **action externe** est menée en journalisant chaque changement, une **publication** est préparée puis envoyée une fois validée.

## Des tickets qui avancent pendant ton absence

{{shot product/schedules | La page des récurrences de la console Ponos : des tickets récurrents et leur prochain passage | Les tickets récurrents reviennent seuls et avancent pendant ton absence.}}

Kanban Code donne le meilleur de lui-même quand tu es au clavier, à mener plusieurs sessions. Ponos est fait pour l'autre cas : son démon lance le ticket prêt suivant dès qu'une place se libère, sous Linux ou macOS, sur un serveur si tu veux ; quand un ticket a besoin de toi, Telegram ou Slack te le dit, et ta réponse retourne au ticket.

## Quand Kanban Code est le meilleur choix

- **Tu mènes tes sessions toi-même** et veux les voir toutes sur un tableau — y compris celles lancées depuis un terminal.
- **Tu veux un terminal sur chaque carte**, et pouvoir dupliquer ou reprendre une session à un point donné.
- **Tu es sous macOS 26** et veux une application native.
- **Tu veux recevoir les demandes d'autorisation sur ton iPhone**, par push.

## Sources

Lues le 16 décembre 2026 :

- Kanban Code — [dépôt et README](https://github.com/langwatch/kanban-code), [versions](https://github.com/langwatch/kanban-code/releases) (dernière : 0.1.32, le 10 août 2026), [licence](https://github.com/langwatch/kanban-code/blob/main/LICENSE).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [les types de ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validé](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [installation](https://the-ponos.app/docs/installation/#installation), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Kanban Code fait-il tourner les tickets tout seul ?

Il gère des sessions Claude Code — celles qu'il lance depuis une carte et celles que tu as lancées ailleurs — et montre où chacune en est. Ponos lance lui-même la session quand un ticket arrive en *Prêt*, et la ramène pour relecture.

### Kanban Code tourne-t-il sous Linux ?

Son README propose une application macOS (macOS 26) et une application Windows à compiler depuis les sources ; il ne propose pas d'application de bureau Linux. Ponos tourne sous Linux, macOS et WSL.

### Les deux sont-ils gratuits ?

Oui. Kanban Code est un logiciel libre sous licence Apache 2.0 ; Ponos est sous MIT. Les deux tournent sur ton abonnement Claude, que tu paies à Anthropic.
