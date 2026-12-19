---
name: Plusieurs machines
title: Ponos sur plusieurs machines : un portable, un serveur, et passer de l'un à l'autre
description: Fais tourner Ponos sur un serveur et joins-le depuis ton portable, déménage une installation entière avec ponos migrate et retour, copie-en une partie par export et import, et garde un seul runner par tableau.
order: 6
---
Ponos tourne là où tu l'installes : un démon, une console, un `ponos.db`. Utiliser plusieurs machines, c'est décider laquelle fait tourner les tickets, la joindre depuis les autres, et déménager l'installation quand ça change.

## 1. Garde un seul runner par tableau

**Un runner, pas deux.** Réclamer un ticket, c'est une lecture puis une écriture : deux runners qui regardent le même tableau lanceraient de temps en temps le même ticket deux fois. Si tu gardes une copie sur ton portable à côté d'un serveur, garde-la arrêtée :

```sh
ponos service off      # le démon, la console et les portes Tailscale arrêtés
ponos service status   # dit arrêté — une instance à la fois
```

## 2. Choisis où il tourne

Rien dans Ponos ne suppose un bureau, mais quelques choses changent sur un serveur :

- **Claude Code a besoin de sa propre connexion là-bas** — une fois, ou `CLAUDE_CODE_OAUTH_TOKEN` tiré de `claude setup-token`, ou une `ANTHROPIC_API_KEY`, facturée au token ;
- **les pull requests ont besoin de GitHub sans trousseau** — une GitHub App connectée depuis la console, ou un `GH_TOKEN` limité aux dépôts utiles ;
- **les notifications de bureau n'ont pas d'écran** — Telegram, Slack ou les notifications push de la console deviennent ta seule façon d'être prévenu ;
- **les chemins diffèrent** — le *Chemin du dépôt* d'un projet, dans son onglet Réglages, est gardé dans le `ponos.db` de chaque machine : chacune règle le sien.

Le modèle Dokploy ou `compose.yaml` met le tout dans un conteneur.

## 3. Dimensionne les places de la machine

**Réglages › Exécution** dit comment cette machine fait tourner les tickets : à quelle fréquence elle consulte le tableau, combien de tickets tournent en parallèle (deux par défaut), combien de temps un ticket peut durer, et la relecture.

{{shot product/settings-execution | Réglages, Exécution : comment cette machine prend les tickets, avec le nombre de tickets en parallèle, la durée maximale par ticket et les interrupteurs de relecture. | *Réglages › Exécution* : les places et les limites de cette machine.}}

## 4. Vois quelle machine a pris un ticket

Un ticket garde la machine qui l'a réclamé — **Pris par**, parmi ses informations. Ça compte dans deux cas : un ticket en cours au nom d'une autre machine est laissé tranquille quand une machine range les tickets abandonnés par un redémarrage, et un commentaire sur un ticket qu'une autre machine a fait tourner revient à cette machine-là.

{{shot product/ticket-live | Un ticket en cours, « Migrate the blog to MDX », son onglet Activité qui montre les étapes de la session à mesure qu'elles s'écrivent, et son panneau latéral avec Pris par ponos@devbox. | *Pris par* : la machine dont la session écrit ces étapes.}}

## 5. Joins-la depuis tes autres machines

La console écoute sur la boucle locale. Depuis ton portable, fais un tunnel plutôt que d'ouvrir :

```sh
ssh -L 8787:127.0.0.1:8787 <la machine qui la fait tourner>
```

puis `http://127.0.0.1:8787`. Ou mets les deux machines sur un réseau Tailscale et sers-y la console — voir [Depuis ton téléphone](/fr/guides/from-your-phone/). Pour les liens de session, `session_host` sous `[runner]` nomme la destination ssh, et un clic ouvre la session par ssh.

## 6. Déménage l'installation entière

Pour déménager l'installation qui fait tourner tes tickets — du portable au serveur, et retour —, c'est `ponos migrate`. Il emporte tout : `ponos.db`, le coffre et sa clé, les fichiers, `config.toml`.

Sur la machine que tu quittes :

```sh
ponos migrate check          # ce qui bloque : sessions, démon, travail non poussé
ponos pause                  # rien de nouveau ne démarre ; attends la fin des sessions
ponos service off
ponos migrate export -o ~/   # ponos-migration-<date>.tar.gz — il contient tous les secrets
```

Sur la machine d'arrivée, son démon et sa console arrêtés :

```sh
ponos migrate import <archive> --dry-run   # ce qui arriverait, sans rien écrire
ponos migrate import <archive> --yes       # ce Ponos remplacé, laissé en pause
ponos resume                               # une fois que tu as regardé
```

Ce qui était là part dans `before-migration-<date>/`. La machine garde ses propres clés — `workspace_root`, l'adresse de la console, `[machine]`, `[browsers.*]` — et les clones ne voyagent pas : chaque projet est recloné depuis GitHub par son premier ticket. Les worktrees qui portent du travail jamais poussé ne voyagent pas non plus ; `check` les liste. Efface l'archive une fois importée.

## 7. Ou n'en copie qu'une partie

`ponos export` et `ponos import` — ou **Réglages › Export et import** — emportent ce que tu choisis, sans aucun secret : réglages, projets, contexte, mémoires, objectifs, récurrences, idées, skills, tickets. L'import fusionne par défaut et ne remplace rien ; rien ne démarre tout seul — un ticket prêt arrive en brouillon, chaque récurrence arrive éteinte.

## 8. Vérifie la machine que tu utilises maintenant

Le haut de la page Tableau montre le runner de cette machine : les sessions qui écrivent, les places prises, la pause, ce qui a été dépensé. Son *Récapitulatif* dans les Réglages, ou `ponos doctor`, dit ce qui manque.

{{shot product/dashboard | Le haut de la page Tableau : la bande avec les sessions, les places 0 sur 2, Pause, les tickets traités et les dollars dépensés, puis les statistiques : ouverts, fermés, créés, dépensé, un graphique d'activité et les tickets par type et par projet. | La bande au-dessus du tableau : les places de cette machine et ce qu'elle a dépensé.}}

La procédure complète, avec sa liste de contrôle, est dans [Déménager une installation entière](https://the-ponos.app/docs/installation/#moving-a-whole-installation) ; les particularités d'un serveur dans [Sur un serveur](https://the-ponos.app/docs/server/#on-a-server).
