---
name: Serveur MCP
title: Le serveur MCP de Ponos — piloter tes tickets Claude Code depuis Claude, Claude Code ou tout client MCP
description: Ponos est un connecteur MCP : depuis claude.ai, Claude Desktop ou Claude Code, vois ce qui tourne, crée un ticket dans le bon projet, réponds à un ticket bloqué et lance ce que tu as approuvé.
order: 14
group: connect
card: Pilote tes tickets depuis Claude.
logo: modelcontextprotocol
---
Ponos est un connecteur [MCP](https://modelcontextprotocol.io), et son adresse suffit : ta console suivie de `/mcp`. Depuis une conversation dans claude.ai — sur le web ou le téléphone —, Claude Desktop ou Claude Code, tu peux demander ce qui t'attend, ouvrir une tâche, en créer une dans le bon projet, ou répondre à la question d'un ticket bloqué.

## Connecter un client

1. Dans claude.ai ou Claude Desktop, *Settings → Connectors → Add custom connector*, avec `https://<ta console>/mcp`.
2. Clique **Connect** : une fenêtre Ponos s'ouvre. Connecte-toi si elle le demande, puis **Autoriser**. Aucun jeton à copier.
3. Demande *qui suis-je sur Ponos ?* — l'outil `whoami` répond — puis *qu'est-ce qui m'attend ?*

Dans **Claude Code**, sur la machine où tourne Ponos, une ligne, puis `/mcp` et *Authenticate* :

```sh
claude mcp add --transport http ponos http://127.0.0.1:8787/mcp
```

claude.ai joint la console depuis Internet : elle doit donc être servie en HTTPS — derrière Traefik sur Dokploy, un reverse proxy, ou `ponos tailscale`, qui publie `/mcp` seul par Funnel pendant que la console reste privée.

{{shot product/settings-mcp | Réglages › MCP dans la console Ponos : le serveur MCP, comment y connecter un client, et ses clés. | *Réglages › MCP* donne la commande ou le JSON de chaque client, et un test de connexion.}}

Cet onglet explique ce qu'est un MCP, donne la commande ou le bloc JSON pour Claude Code, Claude Desktop ou un autre client, l'adresse de ta console déjà dedans, et a un bouton *Tester la connexion* qui dit ce qui ne va pas quand un client n'a pas pu se connecter.

## Ce qu'un client peut faire

Les outils rendent des tâches, des projets, des idées et des montants — jamais des pages brutes. Les outils de lecture listent les projets, les tâches, les *objectifs*, les idées, les *récurrences*, la mémoire et les skills, lisent une tâche en entier (mission, résultat, derniers échanges de sa discussion, pull request, coût), et disent l'état du runner et ses dépenses. Les outils d'écriture créent et modifient tâches, projets, objectifs et récurrences, commentent, répondent à une tâche bloquée, appliquent l'un des choix que propose la console, et mettent Ponos en pause ou le relancent.

{{shot product/new-ticket | La fenêtre Nouveau ticket remplie : « Add a dark mode to the pricing page », sa consigne, le projet Acme Website, le type, la priorité, Prévu pour, Plan d'abord, le modèle ; Enregistrer en brouillon ou Lancer le ticket. | `create_task` écrit par le même *Nouveau ticket*, donc avec les mêmes règles — et toujours en brouillon.}}

## Ce qu'il ne fera pas

Une tâche créée par un client est toujours un **brouillon** : une tâche prête lance une session qui a tous les droits sur la machine, et elle se paie. `launch_task` marche en deux appels — un aperçu avec le coût estimé, puis `confirm: true` seulement après ton oui explicite — et se coupe avec *L'assistant peut lancer des tickets*. Une récurrence écrite par un client naît éteinte. Aucun outil ne lance une commande ni ne change les réglages, et aucun ne supprime un projet.

{{shot product/board | La page Tableau : Prêt, En cours et Bloqué, des cartes avec Lancer maintenant et une carte en cours, « Ponos is working… Editing src/… ». | Ce qu'un client crée arrive sur ce Tableau, en brouillon.}}

## Deux portées, et une trace

`read` couvre tous les outils de lecture ; `write` ajoute les autres, décoché sur la page de consentement tant que tu ne le coches pas. Le jeton de la console n'est **pas** une clé de `/mcp` : un connecteur reçoit moins. Chaque écriture demandée, refusées comprises, est consignée avec l'outil, l'heure et le client.

{{film terminal-cli | Un terminal : ponos status, ponos list, ponos show, ponos schedules, ponos on, et pour finir ponos mcp list. | `ponos mcp list` ferme la séquence : les clients et leurs dernières écritures.}}

`ponos mcp list` les montre, `ponos mcp revoke <client>` reprend toutes les clés d'un client, et `ponos mcp token` tire un jeton pour un client qui ne sait pas se connecter seul.

Dans la console, pas besoin de connecteur : ses propres *conversations* parlent directement à Ponos, et montrent la carte de chaque ticket qu'elles créent.

{{shot product/conversations | La page Conversations : une nouvelle conversation avec ses suggestions, et une autre où un ticket de mode sombre a été demandé et sa carte créée. | Pas le MCP : la conversation de la console, qui crée des tickets de la même façon.}}

Chaque outil est listé dans [What Claude can do with it](https://the-ponos.app/docs/console/#what-claude-can-do-with-it) (en anglais) ; la conversation de la console est sur [la page Conversations](/fr/product/conversations/).
