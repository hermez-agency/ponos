---
name: Produit
title: Ponos, fonction par fonction : un tableau kanban qui fait tourner Claude Code
description: Chaque partie de Ponos sur la vraie console : le Tableau, le ticket et son journal, les sessions en direct, la revue et la fusion, les récurrences, les conversations, et les outils qu'il relie.
order: 0
lead: Écris un ticket, Claude Code le fait, tu valides : voici tout ce que Ponos sait faire.
---
{{film flow | Un ticket écrit dans Nouveau ticket arrive en Prêt, passe En cours avec sa ligne en direct, revient En revue avec son coût, est décidé et validé, et passe en Validé. | Tout le trajet d'un ticket, sur le Tableau.}}

Ponos exécute tes tickets avec Claude Code. Tu écris un ticket et tu le passes en *Prêt* : il devient une session Claude Code sur un `git worktree` jetable, à lui, et revient en pull request — ou en résultat rédigé — pour que tu le lises. Rien n'est fusionné avant que tu valides.

Le Tableau fait foi. Il vit sur ta machine, dans `ponos.db`, dessiné par une console web que tu ouvres aussi depuis un téléphone ; le démon à côté remplit ses places dès qu'elles se libèrent, reprend tes réponses, fusionne ce que tu as validé et crée les tickets qui reviennent tout seuls. Telegram, Slack, GitHub et Claude lui-même s'y branchent.
