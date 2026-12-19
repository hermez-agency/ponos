---
name: Écrire un bon ticket
title: Écrire un ticket que Claude Code peut mener seul, champ par champ
description: Ce qu'il faut mettre dans un ticket Ponos pour que sa session avance sans deviner — le titre, le brief, quoi faire et quand c'est fini, puis le type, la priorité, le plan d'abord, le modèle et la date.
order: 2
---
Une session lit le ticket et rien d'autre de ce que tu as en tête. Les champs de *Nouveau ticket* sont tout ce qu'elle a, et la plupart peuvent rester vides : Ponos remplit ce qu'il peut, et demande quand il ne peut pas.

{{shot product/new-ticket | La fenêtre Nouveau ticket remplie : le titre « Add a dark mode to the pricing page », un brief en Markdown, le projet Acme Website, un objectif, le type, la priorité, Programmé pour, Plan d'abord. | *Nouveau ticket* : un titre, un brief, et des réglages qui peuvent presque tous rester vides.}}

## 1. Un titre, ou aucun

Le titre, c'est ce que l'agent doit faire, en une ligne — *Ajouter un mode sombre à la page tarifs*. Il nomme aussi la branche. Laisse-le vide si tu veux : une très courte session lit le brief et en écrit un sur le ticket, dans la langue du brief.

## 2. Le brief, comme à un collègue

Le brief est ce que la session reçoit comme description. Écris ce que tu dirais à un développeur qui ne connaît pas le sujet : ce qui doit changer, où, et à quoi tu sauras que c'est fait. C'est du Markdown, dans un éditeur riche.

Un brief qui se lit bien a trois parties :

- **Le contexte** — pourquoi ce ticket existe, et ce que la session ne trouvera pas dans le dépôt.
- **Quoi faire** — le changement, concrètement : la page, le point d'API, les fichiers si tu les connais. *Fichier concerné*, sous l'éditeur, ajoute un titre *Fichiers concernés* à remplir.
- **Fini quand** — ce que tu verras une fois que c'est fait : un test qui passe, une page qui affiche quelque chose. *Critère de fin* ajoute un titre *C'est fait quand* avec une case à cocher.

Un brief trop mince pour agir n'est pas deviné : le ticket revient *Bloqué* avec une question. Un ticket sans titre ni brief revient tout de suite avec cette question.

{{shot product/ticket-mission | Un ticket en revue, « Rate limit the search endpoint », son onglet Mission : le contexte, What to do, Done when, et son automatisation ; le panneau latéral : En revue, Décider, le projet Leadz, le type Code et Security, la priorité, le coût, le modèle et la relecture. | L'onglet *Mission* : le contexte, quoi faire (*What to do*), fini quand (*Done when*) — ce que la session a lu.}}

## 3. Le type : choisis-le, ou laisse Ponos

Le type décide de la route que prend le ticket, pas de son sujet :

| Type | Ce qui revient |
| --- | --- |
| **Code** | une pull request, depuis un worktree jetable |
| **Rédaction** | un texte, écrit dans le ticket |
| **Action externe** | fait dans un navigateur ou un service, chaque action consignée |
| **Publication** | préparée d'abord ; publiée une fois que tu valides |
| **Diagnostic** | la cause, trouvée en lecture seule, et les tickets qui la corrigent |

*Auto* — pas de type — veut dire qu'une courte session sur un modèle léger classe le ticket et dit pourquoi en commentaire. Un doute entre deux types, quand l'un d'eux touche l'extérieur, arrête le ticket sur une question au lieu de le lancer.

## 4. La priorité

Un score de 0 à 100 ; vide, c'est 50. Les tickets prêts passent du plus haut au plus bas, le plus ancien d'abord à égalité. Un ticket noté 75 ou plus ne tourne jamais sur le modèle le plus léger.

## 5. Plan d'abord, pour les gros

Sur un ticket de code, **Plan d'abord** fait que la première session ne fait que planifier : elle lit le dépôt, écrit ses étapes, les fichiers qu'elle touchera, les risques et son estimation du coût, puis demande « Je lance ce plan ? ». Un oui le lance ; toute autre réponse l'amende. Sers-t'en quand un ticket mal compris coûterait cher.

## 6. Le modèle

Vide, Ponos choisit d'après des règles lues sur le ticket — son type, son sous-type, sa longueur, les mots qui annoncent un gros travail — et écrit son choix et sa raison en commentaire. Choisis `opus`, `sonnet` ou `haiku` pour décider toi-même. `fable` ne tourne que si tu le choisis ici.

## 7. Programmé pour

Vide, le ticket démarre dès qu'une place se libère. Un raccourci — *dans 1 h*, *ce soir*, *demain matin*, *lundi prochain* — ou une date et une heure le gardent *En attente* jusque-là.

## 8. Lance-le, ou garde-le en brouillon

Quand le formulaire connaît des tickets comme celui-ci, il affiche une estimation : le coût et la durée habituels, et ce qu'un ticket sur cinq a dépassé. **Lancer le ticket** l'envoie en *Prêt* ; **Enregistrer en brouillon** le garde jusqu'à ton retour. Le champ *Relecture* — *Selon le projet*, *Jamais*, *Toujours* — décide si son résultat t'attend avant d'être validé.

Ce que veut dire chaque champ d'un ticket est dans [la documentation](https://the-ponos.app/docs/board/#the-tickets-database), et les types en détail dans [Le type d'un ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket).
