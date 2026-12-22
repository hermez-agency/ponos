---
name: Conversations
title: Parle à ton espace de travail : des conversations qui écrivent tickets, récurrences et projets
description: Une conversation, c'est une session Claude Code dans ton espace de travail, avec tes dépôts et ponos sous la main. Demande-lui un ticket, une récurrence ou un projet, ou tape >status pour le Tableau.
order: 6
group: steer
card: Demande, et le ticket s'écrit.
---
Certaines choses se disent plus vite qu'elles ne se remplissent. La bulle dans le coin en bas — ou **Ctrl+J**, depuis n'importe quelle page — ouvre une **conversation** avec ton espace de travail : une longue session Claude Code lancée dans `workspace_root`, tes dépôts sous ses pieds et `ponos` dans son PATH. « Crée un ticket pour la migration SQLite sur Trader IA et passe-le en prêt », c'est une chose qu'elle fait, pas une chose qu'elle t'explique.

{{film chat | « Write a ticket for a dark mode on the pricing page » est tapé, la réponse s'écrit, et la carte du ticket créé apparaît dessous. | Une phrase, et un ticket sur le Tableau.}}

## La carte de ce qu'elle a touché

Sous chaque réponse, une carte pour chaque ticket, récurrence, projet ou objectif que la conversation a créé, modifié ou supprimé pendant ce tour : l'icône du projet, la référence, le titre, le statut, et *créé*, *modifié* ou *supprimé*. Un clic l'ouvre. Rien n'est lu dans les mots de la réponse — la console voit les écritures elles-mêmes.

## Plusieurs côte à côte

La page **Conversations** les liste, de la plus récente à la plus ancienne, avec un titre écrit pour toi après quelques échanges. À côté de la liste, ouvres-en plusieurs dans des panneaux — choisis une grille (1×1, 1×2, 2×2…) ou *Ajouter un panneau*, glisse une ligne sur l'un d'eux — et chacune répond de son côté : envoie un message dans l'une, passe à une autre, reviens. Trois répondent au plus en même temps ; au-delà, un message attend une place dans sa propre conversation. Chacune choisit son modèle — `opus`, `sonnet`, `haiku`, `fable`, ou n'importe quel modèle d'OpenRouter une fois sa clé posée.

{{shot product/conversations | La page Conversations avec deux panneaux : une nouvelle conversation qui propose Créer un projet, Créer une tâche, Créer une tâche récurrente, >status, >list et >doctor, et une où un ticket de mode sombre a été écrit, avec ses étapes, la réponse et la carte du ticket créé (Prêt, Acme Website, créé). | Deux conversations côte à côte, chacune avec son propre tour.}}

## Six entrées, et les commandes `>`

Une conversation vide propose *Créer un projet*, *Créer une tâche* et *Créer une tâche récurrente* — une phrase écrite dans la barre, à toi de la finir — et trois commandes lancées tout de suite : `>status`, `>list`, `>doctor`. Une ligne qui commence par `>` est une sous-commande de `ponos`, lancée sans shell, sa sortie affichée dans la page : `doctor`, `history`, `list`, `logs`, `notify`, `projects`, `schedules`, `status`, `sync`. Ce qui lance des sessions, met le code à jour ou supprime des worktrees reste dans un terminal.

Pendant qu'elle répond, une ligne dit ce qu'elle fait, en mots plutôt qu'en noms d'outils, et ses étapes s'empilent en cartes que tu peux ouvrir. **Stop** termine le tour et tout ce qu'il a lancé ; le message suivant reprend la même session. Un message peut emporter photos, vidéos et documents, et le micro dicte.

## Idées et objectifs

Deux pages nourrissent le même travail. **Idées** : une courte session en écrit dix d'un coup, pour l'espace de travail ou pour un projet, chacune avec une note de pertinence sur 100 ; *Garder*, *Jeter* (pour de bon), ou *Transformer en ticket*, qui l'écrit en brouillon. **Objectifs** : ce à quoi servent les tickets, chaque carte disant « n tickets terminés sur m » et *En retard* passé sa date. Les objectifs actifs sont donnés à la session qui écrit les idées.

{{shot product/ideas | La page Idées : des cartes d'idées notées, comme 91 pour « A public status page for every product », avec Jeter, Garder, Transformer en ticket et Créer le projet, et « Ponos, trouve-moi des idées ». | Des idées notées, à un clic d'un brouillon.}}

{{shot product/goals | La page Objectifs : des objectifs avec leurs tickets et leur avancement, dont un en retard. | Ce à quoi servent les tickets, et où ils en sont.}}

Plus de détails dans [la console web](https://the-ponos.app/docs/console/#the-web-console), [les idées](https://the-ponos.app/docs/console/#ideas) et [les objectifs](https://the-ponos.app/docs/console/#goals) (en anglais). Le même espace de travail se rejoint depuis Claude lui-même par [le connecteur MCP](/fr/product/mcp/).
