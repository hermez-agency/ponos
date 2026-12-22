---
name: Le ticket
title: La page d'un ticket : la mission, le résultat, la discussion et le journal de chaque session
description: Chaque ticket Ponos a la même page : la mission que tu as écrite, le résultat qu'il rapporte, une discussion pour lui répondre, et l'activité de chaque session. Tu peux même le corriger en route.
order: 2
group: steer
card: Mission, résultat, discussion et journal.
---
Une carte s'ouvre sur le ticket lui-même, dans une fenêtre au-dessus du Tableau ou sur une page à lui. C'est la même page pour tous les tickets — dans la console, dans le MCP, dans `ponos.db` — et elle sépare ce que tu as demandé, ce qui est revenu, et comment on y est arrivé.

## Un identifiant qui se dit à voix haute

Chaque ticket a un identifiant court : le préfixe de son projet et un numéro, `PON-142`, `BA-37`. Il s'affiche après le titre partout où la console en dessine un, un clic le copie, et il est accepté partout où l'on nomme un ticket : `ponos show pon-142`, l'API, le MCP. Le préfixe est tiré du nom du projet et gardé ; un ticket qui change de projet garde son identifiant.

## Quatre onglets

- **Mission**, c'est la tienne. Ponos ne la réécrit jamais, et c'est la seule partie de la page qu'on donne à une session, avec les réponses en commentaire.
- **Résultat**, c'est ce que le ticket livre, prêt à servir : le post tel qu'il sera publié, le rapport d'audit, ou, pour du code, ce qui a changé en mots simples, les fichiers, la pull request et sa CI. Chaque résultat est une version, jamais écrasée : **Copier**, **Télécharger**, **Modifier**, ou **Demander une modification**, qui renvoie le ticket avec ta consigne.
- **Discussion**, c'est le fil du ticket : les rapports du runner, tes réponses, et une barre de message pour dire la suite.
- **Activité**, c'est la session en direct, puis le journal que Ponos écrit à la fin de chacune, avec qui a fait quoi.

{{shot product/ticket-mission | L'onglet Mission de « Rate limit the search endpoint » : son contexte, À faire, Terminée quand et le bloc Automatisation, et un panneau latéral avec En revue, Décider, le projet, le type, la priorité, le coût de 3,96 $, le modèle et le réglage de relecture. | La mission, et à côté où en est le ticket et ce qu'il a coûté.}}

À côté des onglets, une colonne reste en vue : le statut dans la couleur du Tableau, une phrase sur ce qu'il attend et son geste (*Décider*, *Débloquer*), puis les faits — projet, type, priorité, coût, modèle, temps passé — avec la priorité, le modèle, la date et la relecture modifiables sur place.

{{shot product/ticket-result | L'onglet Résultat d'un ticket terminé, « Add a FAQ to the pricing page » : ce que le ticket a rapporté. | *Résultat* passe en premier une fois le travail fini.}}

## Le journal de chaque session

L'onglet Activité garde chaque exécution du ticket : comment elle a fini, ce qu'elle a coûté, sa pull request. Un menu choisit une exécution plus ancienne ; une étape peut même devenir le départ d'une nouvelle session — *Relancer depuis ici* rembobine la conversation, pas les fichiers.

{{shot product/ticket-journal | L'onglet Activité d'un ticket terminé : sa session passée de 13 étapes à 3,92 $, sa pull request #441 fusionnée et Voir le diff. | Chaque exécution est gardée, lisible étape par étape.}}

{{film live | L'onglet Activité pendant qu'une session travaille : les étapes apparaissent l'une après l'autre — Read, Grep, Edit, Write, Bash npm test, gh pr create. | Le même onglet pendant que la session écrit encore.}}

## Lui parler dans les commentaires

Un ticket arrêté sur une question attend en *Bloqué* : **répondre, c'est tout le geste**. Ta réponse le remet dans la file, et la session suivante la lit au lieu de redemander. Pour demander *pourquoi* plutôt que *refais*, nomme-le — `@claude`, `@ponos` ou `@runner` — et il répond dans le fil sans bouger le ticket. Cette réponse tourne en mode plan : il parle, il ne peut pas écrire.

{{shot product/ticket-discussion | L'onglet Discussion : le rapport de Ponos « À relire — PR #219 · 2 commits · 50 minutes » avec ce qu'il faut vérifier, et la zone de réponse pour répondre à Ponos ou lui donner une consigne. | Le rapport, et de quoi y répondre.}}

## Le corriger pendant qu'il tourne

Un message envoyé à un ticket dont la session tourne n'attend pas : il est donné à l'agent. Par défaut c'est une correction, remise après l'appel d'outil en cours, sans arrêter la session — « non, pas ce fichier ». Coche *Le lui donner une fois qu'il a fini ce qu'il fait* et il attend la fin du travail. Les deux apparaissent dans le journal comme une étape *Message*, à l'endroit où ils sont arrivés.

Le détail est dans [la page d'un ticket](https://the-ponos.app/docs/tickets/#a-tickets-page-the-mission-the-result-and-the-journal), [lui parler dans les commentaires](https://the-ponos.app/docs/tickets/#talking-to-it-in-the-comments) et [le corriger en route](https://the-ponos.app/docs/tickets/#correcting-a-ticket-while-it-runs) (en anglais). Comment marche la session elle-même : [les sessions](/fr/product/sessions/).
