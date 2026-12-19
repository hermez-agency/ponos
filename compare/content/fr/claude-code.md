---
name: Claude Code seul
title: Ponos ou Claude Code seul (et son Remote Control)
description: Ponos n'est pas un rival de Claude Code : chaque session Ponos est du Claude Code. Ce qu'il ajoute, c'est un tableau, une file qui avance pendant ton absence, quatre sortes de tâches et une relecture avant que quoi que ce soit n'entre. Voici quand Claude Code seul — Remote Control, sessions cloud, Projects — suffit.
verified: 2026-12-16
order: 5
---
Chaque ticket que Ponos fait tourner est une session **Claude Code**. La question n'est donc pas lequel est le meilleur, mais ce dont tu as besoin autour. Claude Code s'en est donné beaucoup lui-même — **Remote Control** pour suivre une session locale depuis ton téléphone, les **sessions cloud**, les **Projects** qui distribuent des fils, des tâches planifiées. Ponos ajoute un tableau à toi qui fait avancer ton backlog ticket par ticket, sur ta machine, et attend ton oui.

## En un coup d'œil

| | Ponos | Claude Code seul | Sources |
| --- | --- | --- | --- |
| D'où tu travailles | Un tableau : tu écris un ticket, le passes en *Prêt*, il revient pour que tu le lises | Une conversation — dans le terminal, l'application de bureau, claude.ai/code ou l'application mobile | [Claude Code](https://code.claude.com/docs/en/mobile) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Depuis ton téléphone | La console via Tailscale ; Telegram et Slack, où ta réponse arrive sur le ticket | Remote Control : claude.ai/code ou l'application Claude suivent une session qui tourne sur ta machine, une par processus hors mode serveur | [Claude Code](https://code.claude.com/docs/en/remote-control) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Plusieurs tâches à la fois | Une file : le démon lance le ticket prêt suivant dès qu'une place se libère | Les Projects (bêta publique) ouvrent un fil par tâche depuis une conversation ; sessions en arrière-plan et sous-agents | [Claude Code](https://code.claude.com/docs/en/claude-projects) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Isolation | Un worktree jetable par ticket, toujours | `--worktree` à la demande ; `--spawn worktree` en mode serveur de Remote Control | [Claude Code](https://code.claude.com/docs/en/worktrees) · [Ponos](https://the-ponos.app/docs/safety/#what-protects-your-code) |
| Où ça tourne | Ta machine, ou ton serveur | Ta machine, ou le cloud d'Anthropic pour les sessions cloud | [Claude Code](https://code.claude.com/docs/en/claude-code-on-the-web) · [Ponos](https://the-ponos.app/docs/server/#install-with-dokploy) |
| L'intégration | Passer le ticket en *Validé* fusionne la pull request ou publie le texte | Tu fusionnes la pull request ; GitHub Actions répond à `@claude` dans une pull request ou une issue | [Claude Code](https://code.claude.com/docs/en/github-actions) · [Ponos](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) |
| Sortes de tâches | Code, rédaction, action externe, publication — chacune sa route | Tout ce que tu demandes dans la conversation | [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Travail récurrent | Des récurrences qui écrivent un ticket et le passent en *Prêt* | Tâches planifiées (aperçu de recherche), dans le cloud ou l'application de bureau | [Claude Code](https://code.claude.com/docs/en/routines) · [Ponos](https://the-ponos.app/docs/tickets/#what-comes-back-on-its-own) |
| Systèmes | Linux, macOS, WSL | macOS, Windows en natif ou dans WSL, Linux | [Claude Code](https://code.claude.com/docs/en/setup) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Prix | MIT et gratuit ; il tourne sur ton abonnement Claude ou une clé d'API | Un compte Pro, Max, Ultra, Team, Enterprise ou Console ; Remote Control demande un abonnement, pas une clé d'API | [Claude Code](https://code.claude.com/docs/en/setup) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |

## Rien n'entre sans ton oui

{{shot product/board-review | Le tableau Ponos : des tickets en attente dans En revue, Décider et Débloquer sur leurs cartes | Dans Ponos, ce qu'une session a fait attend en *En revue* jusqu'à ton oui.}}

Claude Code demande la permission pour ce qu'il fait dans une session, et tu décides de ce que tu fusionnes. Ponos ajoute une étape pour le travail fait pendant ton absence : chaque ticket revient en *En revue* — une pull request, un brouillon de publication, une page rédigée — et seul son passage en *Validé* le fusionne ou l'envoie. La décision tient en un geste, sur le tableau ou depuis ton téléphone, et le tableau se met à jour tout seul.

## Quatre sortes de tâches, une route pour chacune

Dans une conversation, une tâche est ce que tu demandes. Un ticket Ponos a un type qui fixe sa façon d'être mené : le **code** dans son worktree, jusqu'à une pull request ; la **rédaction** dans un dossier de travail, sans dépôt à modifier ; une **action externe** qui journalise chaque changement et s'arrête au premier doute ; une **publication** préparée d'abord et envoyée seulement une fois validée.

## Un backlog qui avance pendant ton absence

{{shot product/schedules | La page des récurrences de la console Ponos : des tickets récurrents et leur prochain passage | Les tickets récurrents reviennent seuls et avancent pendant ton absence.}}

Remote Control et les Projects te gardent en contact avec les sessions que tu as lancées. Ponos les lance pour toi : le démon prend le ticket prêt suivant dès qu'une place se libère, attend quand les crédits sont épuisés et reprend la même session quand ils reviennent, et t'écrit sur Telegram ou Slack quand un ticket a besoin de toi — ta réponse arrive sur le ticket.

## Quand Claude Code seul est le meilleur choix

- **Tu travailles sur une tâche à la fois, au clavier** : une session, ses permissions, ta relecture — rien de plus n'est nécessaire.
- **Tu veux suivre une session locale depuis ton téléphone** : Remote Control fait exactement ça, sans rien installer à côté de Claude Code.
- **Tu veux des sessions qui tournent dans le cloud**, ordinateur fermé : les sessions cloud tournent sur l'infrastructure d'Anthropic.
- **Tu travailles sous Windows**, en natif.
- **Ton équipe travaille depuis GitHub** : mentionne `@claude` dans une pull request ou une issue, avec GitHub Actions.

## Sources

Lues le 16 décembre 2026 :

- Claude Code — [Remote Control](https://code.claude.com/docs/en/remote-control), [sessions cloud](https://code.claude.com/docs/en/claude-code-on-the-web), [Projects](https://code.claude.com/docs/en/claude-projects), [mobile](https://code.claude.com/docs/en/mobile), [worktrees](https://code.claude.com/docs/en/worktrees), [tâches planifiées](https://code.claude.com/docs/en/routines), [channels](https://code.claude.com/docs/en/channels), [GitHub Actions](https://code.claude.com/docs/en/github-actions), [installation](https://code.claude.com/docs/en/setup).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [les types de ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validé](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [quand les crédits s'épuisent](https://the-ponos.app/docs/credits/#when-the-credits-run-out), [Telegram et Slack](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word).

## FAQ

### Ponos remplace-t-il Claude Code ?

Non. Chaque ticket Ponos est une session Claude Code, sur ton abonnement ou une clé d'API. Ponos, c'est le tableau, la file et la relecture autour.

### Remote Control ne suffit-il pas pour travailler depuis mon téléphone ?

Pour suivre une session que tu as lancée, si : Remote Control relie claude.ai/code ou l'application Claude à une session qui tourne sur ta machine, qui doit rester allumée. Ponos répond à un autre besoin — écrire des tickets qui avancent seuls, et y répondre d'un mot sur Telegram ou Slack.

### Claude Code ne parle-t-il pas déjà sur Telegram ?

Ses channels, en aperçu de recherche, relient une session en cours à Telegram, Discord ou iMessage ; les événements n'arrivent que tant que la session est ouverte. Le Telegram et le Slack de Ponos appartiennent au tableau : la question ou le résultat d'un ticket te parvient, et ta réponse retourne à ce ticket, quelle que soit la session qui tourne.

### Combien coûte Ponos en plus de Claude Code ?

Rien : il est sous MIT. Tu paies Claude Code comme d'habitude — un abonnement, une clé Anthropic, ou OpenRouter.
