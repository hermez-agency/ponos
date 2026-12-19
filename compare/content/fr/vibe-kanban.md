---
name: Vibe Kanban
title: Ponos ou Vibe Kanban
description: Vibe Kanban met dix agents de code derrière un même kanban, chaque tâche dans un worktree, avec la relecture du diff intégrée. Ponos pilote Claude Code sur quatre sortes de tâches, garde son tableau sur ta machine et te répond sur Telegram ou Slack.
verified: 2026-12-16
order: 2
---
Vibe Kanban a popularisé le kanban des agents de code : une tâche, un git worktree, un agent, un diff à relire, une pull request. Ponos partage cette route pour le code. Ce qui les distingue : **combien d'agents**, **ce qu'une tâche peut être**, et — depuis la fermeture de son entreprise en avril 2026 — **où vit le tableau de Vibe Kanban**.

## En un coup d'œil

| | Ponos | Vibe Kanban | Sources |
| --- | --- | --- | --- |
| Ce que c'est | Un harnais autour de Claude Code : un ticket en *Prêt* devient une session, et revient pour que tu le lises | Un kanban pour planifier et relire le travail des agents de code | [Vibe Kanban](https://vibekanban.com/docs) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code ; tout autre modèle avec une clé OpenRouter | Claude Code, Codex, Gemini CLI, GitHub Copilot, Amp, Cursor, OpenCode, Droid, CCR, Qwen Code | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| Une tâche, un worktree | Oui, un worktree jetable sur sa propre branche | Oui, créé avec l'espace de travail | [Vibe Kanban](https://vibekanban.com/docs/getting-started) · [Ponos](https://the-ponos.app/docs/safety/#what-protects-your-code) |
| L'intégration | Tu passes le ticket en *Validé*, puis Ponos fusionne la pull request | Tu ouvres une pull request ou fusionnes la branche en local, depuis l'interface | [Vibe Kanban](https://vibekanban.com/docs/workspaces/git-operations) · [Ponos](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) |
| Sortes de tâches | Code, rédaction, action externe, publication | Tâches de code | [Vibe Kanban](https://vibekanban.com/docs) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Le tableau | La console et `ponos.db`, sur ta machine | Depuis 0.1.47, les tickets et le kanban demandent un serveur Vibe Kanban Cloud que tu héberges ; espaces de travail, agents et relecture tournent en local sans lui | [Vibe Kanban](https://vibekanban.com/docs/self-hosting/overview) · [Ponos](https://the-ponos.app/docs/board/#where-the-tickets-live) |
| Depuis ton téléphone | La console via Tailscale ; Telegram et Slack, où ta réponse arrive sur le ticket | Accès distant par un serveur et un relais auto-hébergés ; notifications push du navigateur | [Vibe Kanban](https://vibekanban.com/docs/remote-access) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Systèmes | Linux, macOS, WSL ; une image Docker et un modèle Dokploy | Linux, macOS, Windows (x64 et arm64) | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban/tree/main/npx-cli) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Licence | MIT | Apache-2.0 | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban/blob/main/LICENSE) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Maintenu par | Hermez | Sa communauté, depuis la fermeture de bloop — l'entreprise qui le portait — le 10 avril 2026 ; dernière version 0.1.48 le 5 décembre 2026 | [Vibe Kanban](https://www.vibekanban.com/blog/shutdown) · [versions](https://github.com/BloopAI/vibe-kanban/releases) |
| Installation | Une commande, `curl … \| sh` | `npx vibe-kanban` | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Rien n'entre sans ton oui

{{shot product/board-review | Le tableau Ponos : des tickets en attente dans En revue, Décider et Débloquer sur leurs cartes | Dans Ponos, ce qu'une session a fait attend en *En revue* jusqu'à ton oui.}}

Vibe Kanban protège ta branche principale — un agent ne peut ni pousser ni fusionner sans toi — et te laisse le geste suivant, dans son interface. Ponos fait de ce geste une étape du tableau : un ticket revient en *En revue*, tu le lis là ou sur GitHub, et le passer en *Validé* fusionne la pull request ou publie le texte. Le tableau se met ensuite à jour tout seul.

## Quatre sortes de tâches, pas seulement du code

Vibe Kanban est un kanban de tâches de code. Un ticket Ponos peut aussi être de la **rédaction** — un texte écrit dans le ticket —, une **action externe** menée dans un navigateur ou les réglages d'un service, chaque changement journalisé, ou une **publication** préparée puis envoyée seulement une fois validée. Un seul tableau pour tout le backlog, pas seulement son code.

## Un tableau à toi, et ton téléphone

{{shot product/phone-board | La console Ponos sur un téléphone, les colonnes du tableau l'une sous l'autre | La même console sur ton téléphone, par Tailscale.}}

Le tableau de Ponos, c'est sa console et `ponos.db`, sur ta machine, sans rien à héberger à côté. Quand un ticket pose une question ou revient, Telegram ou Slack te prévient, et ce que tu y réponds arrive sur le ticket — *oui* est une réponse entière.

## Quand Vibe Kanban est le meilleur choix

- **Tu passes d'un agent de code à l'autre** — Codex, Gemini CLI, Amp, Cursor et d'autres. Ponos ne pilote que Claude Code.
- **Tu travailles sous Windows**, en natif. Ponos y demande WSL.
- **Tu relis les diffs dans l'outil**, avec des commentaires en ligne renvoyés à l'agent, et prévisualises ton application dans son navigateur intégré.
- **Un espace de travail couvre plusieurs dépôts**, ou ton code est sur Azure Repos.
- **Tu veux l'essayer sans installation** : `npx vibe-kanban`.

## Sources

Lues le 16 décembre 2026 :

- Vibe Kanban — [README](https://github.com/BloopAI/vibe-kanban#readme), [documentation](https://vibekanban.com/docs), [auto-hébergement](https://vibekanban.com/docs/self-hosting/overview), [accès distant](https://vibekanban.com/docs/remote-access), [opérations git](https://vibekanban.com/docs/workspaces/git-operations), [l'annonce de fermeture](https://www.vibekanban.com/blog/shutdown), [versions](https://github.com/BloopAI/vibe-kanban/releases), [licence](https://github.com/BloopAI/vibe-kanban/blob/main/LICENSE).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [les types de ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validé](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [Telegram et Slack](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Vibe Kanban est-il encore maintenu ?

Son entreprise, bloop, a fermé le 10 avril 2026 en annonçant que le projet continuait, open source et maintenu par sa communauté. Les versions ont repris en novembre 2026 ; la dernière, 0.1.48, date du 5 décembre 2026.

### Vibe Kanban a-t-il encore un kanban sans serveur ?

Depuis 0.1.47, les tickets, le kanban et l'accès distant demandent un serveur Vibe Kanban Cloud que tu héberges toi-même. Les espaces de travail, les agents, la relecture et les opérations git fonctionnent toujours sur ta machine, sans compte.

### Ponos peut-il lancer Codex ou Gemini CLI ?

Non. Ponos lance des sessions Claude Code ; une clé OpenRouter permet à un autre modèle d'y répondre, mais l'agent reste Claude Code.

### Les deux ouvrent-ils des pull requests ?

Oui. Les deux donnent à chaque tâche son worktree et sa branche et ouvrent une pull request GitHub ; Ponos la fusionne quand tu passes le ticket en *Validé*.
