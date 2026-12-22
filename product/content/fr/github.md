---
name: GitHub
title: GitHub et Claude Code — pull requests, checks de CI et fusions depuis tes tickets
description: Connecte GitHub une fois, par une app que la console crée pour toi ou un jeton à granularité fine. Chaque ticket de code revient en pull request, sa CI se lit sur la carte, et la fusion attend ta validation.
order: 10
group: connect
card: Pull requests, checks de CI et fusions.
logo: github
---
Ponos ne remplace pas GitHub : il passe par lui. Il est facultatif : la rédaction, les actions externes et les publications n'en ont pas besoin. Un ticket de code finit en pull request sur ton dépôt, ses checks se lisent sur le ticket, et la fusion a lieu au moment où tu passes le ticket en *Validé* — jamais avant.

## La connexion en un clic

**Réglages › GitHub › Connecter GitHub** crée une GitHub App à toi. La console envoie à GitHub l'app déjà décrite — privée, avec les droits de dépôt dont un ticket de code a besoin (contenu, pull requests et workflows en écriture ; métadonnées, checks, statuts, actions et issues en lecture), aucun droit d'organisation, aucun webhook. Tu acceptes sur GitHub, tu choisis les dépôts, et tu reviens sur les réglages, qui disent *GitHub connecté* et listent ce que l'app atteint. Un nom d'organisation à côté du bouton la crée là-bas.

{{shot product/settings-github | Réglages › GitHub dans la console Ponos : le bouton Connecter GitHub et, dessous, l'option du jeton à granularité fine. | *Connecter GitHub* crée l'app ; le jeton est le chemin court.}}

Dès lors, le clone, le push et la pull request partent avec un jeton d'installation qui dure une heure et se renouvelle seul ; commits et pull requests sont signés `{app}[bot]`. La clé de l'app et ses jetons sont scellés dans le coffre de Ponos, jamais affichés.

**Plutôt un jeton ?** *Créer un jeton à granularité fine sur GitHub* ouvre le formulaire de GitHub, droits déjà remplis — Contents et Pull requests en lecture et écriture, Metadata en lecture. Colle-le : la console le vérifie avant de le garder — à qui il appartient, quels dépôts il atteint, ce qui lui manque. Sans l'un ni l'autre, Ponos passe par `gh` tel qu'il est connecté sur la machine, et une table `[github]` associe chaque propriétaire à l'un de plusieurs comptes `gh`.

## Une pull request par ticket

Chaque ticket travaille sur sa branche, dans un worktree jetable. La session commite ; le runner pousse et ouvre la pull request dès qu'il y a des commits. Le ticket revient *En revue*, et son onglet **Décider** porte de quoi juger d'où que tu sois : la pull request, ses checks tels que GitHub les donne maintenant — chaque job par son nom, vert, rouge ou en cours —, les fichiers touchés avec leurs lignes ajoutées et retirées, et les points que la session n'a pas pu vérifier.

{{shot product/ticket-decide | L'onglet Décider d'un ticket en revue : PR #219, 2 commits, sa CI, les points à vérifier et les choix numérotés — Valider, Renvoyer en cours avec une consigne, Ajouter les tests manquants. | De quoi fusionner une pull request verte sans ouvrir GitHub.}}

Sur le téléphone, le même ticket garde la même décision.

{{shot product/phone-ticket | Un ticket en revue sur un téléphone : En revue, Décider, la PR #219 ouverte en attente de relecture, la CI en cours, et Voir le diff. | La pull request et sa CI, depuis un téléphone.}}

## La CI lue pour toi, la fusion qui l'attend

Tant qu'un ticket est en revue, le démon demande ses checks à `gh` — toutes les 30 secondes pendant qu'un job tourne, toutes les cinq minutes ensuite — et la carte dit *en cours*, *réussi* ou *erreur*. Une CI rouge ou un conflit renvoie le ticket en *Prêt* avec la consigne de rebaser, de lire les logs en échec et de corriger la vraie cause, cinq fois au plus par défaut. Valider fusionne avec `gh`, en `squash` sauf si ton dépôt préfère autre chose, et seulement le commit que tu as lu : une pull request qui a reçu un autre commit entre-temps retourne en revue.

Une fusion que GitHub refuse, ou un conflit qui demande un choix, arrête le ticket en *Bloqué*, avec des réponses en un clic.

{{shot product/blocked | Un ticket bloqué, « Merge conflict on the config schema » : le conflit à trancher, la question de Ponos et des réponses comme Rebaser, résoudre et corriger ou Garder la version de la base. | Un conflit est une question, tranchée en un clic.}}

{{film flow | Un ticket écrit, pris, revenu en revue avec son coût, puis validé et passé en Validé. | Tout le trajet, du ticket à la fusion.}}

## Un run en échec devient un ticket

Dans **Réglages › Déclencheurs**, le préréglage GitHub fait d'un `workflow_run` en échec sur la branche par défaut un ticket — un brouillon par défaut, *Prêt* si tu fais confiance à la source. Voir [les déclencheurs entrants](https://the-ponos.app/docs/tickets/#a-ticket-that-comes-from-a-tool-incoming-triggers) et [Connect GitHub in one click](https://the-ponos.app/docs/configuration/#connect-github-in-one-click) (en anglais) ; ce qui se passe en revue est sur [la page de la revue](/fr/product/review/).
