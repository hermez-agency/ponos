---
name: Où sont tes données
title: Où sont gardées mes données Ponos ?
description: Sur ta machine : les tickets et le tableau dans ponos.db, les réglages dans config.toml, les clés chiffrées dans vault.db. Pas de compte Ponos, pas de serveur Ponos.
order: 10
---
Sur ta machine. Il n'y a ni compte Ponos ni serveur Ponos : le tableau est un fichier SQLite, `ponos.db`.

- **Les tickets et le tableau** — projets, récurrences, contexte, mémoires, historique — dans `~/.local/state/ponos/ponos.db` ;
- **les réglages** dans `~/.config/ponos/config.toml` ;
- **les clés** données aux sessions dans le coffre de Ponos, `vault.db`, chiffré entrée par entrée sous une clé gardée à part des données — jamais dans `config.toml` ;
- **le travail** de chaque ticket dans un `git worktree` jetable sous ce même dossier d'état — jamais dans ta propre copie de travail.

Ce qui quitte la machine, c'est ce dont une session a besoin : la conversation avec le fournisseur qui lui répond (Claude, ou OpenRouter si tu l'as choisi), les branches et pull requests poussées sur GitHub, et les messages envoyés sur Telegram ou Slack si tu les as branchés.

Dans un conteneur, les mêmes fichiers vivent sur le volume `ponos-data`. Pour tout emporter ailleurs, `ponos export` écrit une archive sans aucun secret, et `ponos migrate` déménage l'installation entière, coffre compris. `TR_PURGE=1` à la désinstallation efface l'historique.

Plus de détails dans [Où vivent les tickets](https://the-ponos.app/docs/board/#where-the-tickets-live) et [Export et import](https://the-ponos.app/docs/installation/#export-and-import).
