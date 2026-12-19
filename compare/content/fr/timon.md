---
name: Timon
title: Ponos ou Timon
description: Les deux font travailler des agents de code sur ta machine depuis un kanban. Timon pilote de nombreux agents et intègre lui-même le travail relu ; Ponos pilote Claude Code sur quatre sortes de tâches et attend ton oui.
verified: 2026-12-16
order: 1
---
Timon et Ponos partent de la même idée : les agents travaillent sur ta machine, depuis un tableau, chaque tâche dans son propre git worktree. Ils se séparent sur deux points — **qui décide que le travail entre**, et **quels agents le font**. Timon a une équipe d'agents qui code, relit avec un autre modèle et fusionne ; Ponos s'arrête avant la fusion et te demande.

## En un coup d'œil

| | Ponos | Timon | Sources |
| --- | --- | --- | --- |
| Ce que c'est | Un harnais autour de Claude Code : un ticket en *Prêt* devient une session, et revient pour que tu le lises | Un « poste de travail agentique » : une application de bureau qui fait tourner des agents de code en parallèle | [Timon](https://timon-ai.com/) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code ; tout autre modèle avec une clé OpenRouter | Claude Code, Codex, Grok, GitHub Copilot, opencode, Hermes, et tout agent ACP | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| Un abonnement à sec | Le ticket attend le retour des crédits | Le travail passe au fournisseur suivant, même fil | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/credits/#when-the-credits-run-out) |
| L'intégration | Tu passes le ticket en *Validé*, puis Ponos fusionne ; sauter la relecture est un interrupteur par type, éteint par défaut | Un agent relecteur lit le diff avec un autre modèle, un agent intégrateur fusionne la branche | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/tickets/#review-validated-without-waiting-for-you) |
| Sortes de tâches | Code, rédaction, action externe, publication | Tâches de code, plus routines, webhooks et workflows visuels | [Timon](https://timon-ai.com/) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Systèmes | Linux, macOS, WSL ; une image Docker et un modèle Dokploy pour un serveur | Windows 10+, macOS 13.5+ sur Apple silicon, Linux x64 | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Depuis ton téléphone | La console via Tailscale ; Telegram et Slack, où ta réponse arrive sur le ticket | L'interface web servie par ta machine, des notifications push, Telegram | [Timon](https://timon-ai.com/) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Licence et prix | MIT, gratuit | AGPL-3.0 (plugins exemptés) ; une offre Free pour un utilisateur sur une machine, Pro et Cloud tarifés au lancement | [Licence Timon](https://github.com/ai-timon/timon/blob/main/LICENSING.md) · [Prix Timon](https://timon-ai.com/pricing) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Installation | Une commande, `curl … \| sh` | Un installeur (`.exe`, `.deb`, AppImage) ou un script en une ligne | [Timon](https://timon-ai.com/installation) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Rien n'entre sans ton oui

{{shot product/board-review | Le tableau Ponos : des tickets en attente dans En revue, Décider et Débloquer sur leurs cartes | Dans Ponos, ce qu'une session a fait attend en *En revue* jusqu'à ton oui.}}

La chaîne de Timon finit par un agent intégrateur : le travail accepté par son relecteur entre de lui-même, et les agents te demandent avant de pousser, publier ou supprimer. Ponos prend l'autre parti. Un ticket de code revient en pull request dans *En revue*, une publication en brouillon ; rien n'est fusionné ni publié tant que tu n'as pas passé le ticket en *Validé*. Si un projet a gagné ta confiance, tu peux couper la relecture pour un type de ticket — elle est active pour les quatre par défaut.

## Quatre sortes de tâches, pas seulement du code

Timon est construit autour des agents de code. Un ticket Ponos a un type qui décide de sa route : le **code** revient en pull request, la **rédaction** en texte dans le ticket, une **action externe** — un enregistrement DNS, les réglages d'un service — est menée en journalisant chaque changement et s'arrête au premier doute, et une **publication** est préparée, puis publiée une fois que tu l'as validée.

## Un tableau à toi, MIT, une commande

{{shot product/board | Le tableau Ponos dans la console, avec ses colonnes de Backlog à Terminé | Le tableau est à toi, sur ta machine : une colonne par étape, de *Backlog* à *Terminé*.}}

Les deux gardent tes données sur ta machine. Le tableau de Ponos, c'est sa console et `ponos.db`, sans compte ni offre payante : tout est MIT. Il s'installe en une ligne, et la première connexion de la console t'emmène de là jusqu'à un ticket de démonstration joué sur-le-champ.

## Quand Timon est le meilleur choix

- **Tu travailles sous Windows**, en natif : Timon a un installeur Windows ; Ponos y demande WSL.
- **Tu utilises plusieurs agents** — Codex, Grok, Copilot, opencode — et les veux sur un même tableau. Ponos ne pilote que Claude Code.
- **Tu veux que le travail continue quand un abonnement est à sec** : Timon passe la conversation au fournisseur suivant ; Ponos attend.
- **Tu veux une relecture par un second modèle** avant toute fusion, sans la faire toi-même.
- **Tu veux une application de bureau**, avec plusieurs conversations côte à côte et un navigateur intégré.

## Sources

Lues le 16 décembre 2026 :

- Timon — [accueil](https://timon-ai.com/), [installation](https://timon-ai.com/installation), [prix](https://timon-ai.com/pricing), [comparatifs](https://timon-ai.com/compare), [dépôt](https://github.com/ai-timon/timon) et sa [licence](https://github.com/ai-timon/timon/blob/main/LICENSING.md).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [les types de ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validé](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [installation](https://the-ponos.app/docs/installation/#installation), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Ponos peut-il utiliser Codex ou Grok comme Timon ?

Non. Ponos lance des sessions Claude Code. Avec une clé OpenRouter, un autre modèle peut leur répondre, mais l'agent reste Claude Code. Si tu veux Codex, Grok ou Copilot eux-mêmes, Timon le fait.

### Timon fusionne-t-il sans demander ?

La chaîne de Timon a un agent relecteur et un agent intégrateur qui fusionne la branche relue ; son README dit que les agents demandent avant de pousser, publier ou supprimer quoi que ce soit. Dans Ponos, la fusion elle-même attend que tu passes le ticket en *Validé*.

### Les deux tournent-ils sur ma machine ?

Oui. Le démon de Timon garde son état sur ta machine et n'envoie que les requêtes aux fournisseurs de modèles que tu as choisis. Ponos garde son tableau dans `ponos.db` sur ta machine ; les sessions parlent à Anthropic, ou à OpenRouter si tu l'as configuré.

### Lequel est gratuit ?

Ponos est sous MIT et n'a pas d'offre payante. Timon a une offre Free pour un utilisateur sur une machine, sous AGPL ; ses offres Pro et Cloud ajoutent des comptes multi-utilisateurs et un serveur hébergé, tarifés au lancement.
