---
name: Ton premier ticket
title: Ton premier ticket Ponos, de la commande d'installation à la pull request fusionnée
description: Installe Ponos en une commande, passe la première connexion de la console, branche un projet, puis écris un ticket, passe-le en Prêt, suis sa session et valide ce qui revient.
order: 1
---
Ce guide t'emmène de rien à un premier ticket validé : une dizaine de minutes, passées surtout à lire ce que Ponos rapporte. Il te faut Linux, macOS ou Windows par WSL, `python3` 3.11 ou plus récent, `git` et Claude Code — l'installeur propose d'installer Claude Code s'il manque.

## 1. Installe-le

Dans un terminal :

```sh
curl -LsSf https://the-ponos.app/install | sh
```

L'installeur vérifie d'abord la machine et nomme d'un coup tout ce qui manque, chaque fois avec la commande qui l'installe. Lance-la, puis relance la ligne d'installation. Une fois passé, il installe la commande `ponos`, démarre le démon qui fait tourner les tickets et la console, et ouvre la console dans ton navigateur.

{{film terminal-install | Un terminal lance la commande d'installation : la machine vérifiée, le dépôt cloné, l'environnement construit, la commande installée, puis ponos --version affiche la version. | La ligne d'installation et sa vraie sortie, puis `ponos --version`.}}

## 2. Ouvre la console

La console vit sur `http://127.0.0.1:8787`, sur ta machine seulement. Si le navigateur ne s'est pas ouvert, va toi-même à cette adresse ; si rien ne répond, `ponos service run` démarre la console et dit pourquoi elle ne pouvait pas.

## 3. Passe la première connexion

Une console neuve s'ouvre sur sa première connexion, en étapes, chacune vérifiée pour de vrai avant la suivante :

1. **Langue** — celle de la console, et celle dans laquelle les comptes rendus s'écrivent.
2. **Accès** — l'e-mail et le mot de passe que la console demandera désormais.
3. **Fournisseur Claude** — qui répond aux sessions : le CLI Claude Code connecté à ton compte, une clé API Anthropic, ou OpenRouter.
4. **GitHub** — la GitHub App en un clic, ou `gh` s'il est déjà connecté. Les tickets de code en ont besoin pour leurs pull requests.
5. **Premier projet** — voir l'étape 4 ci-dessous.
6. **Canaux** — Telegram ou Slack, facultatifs.
7. **Premier ticket** — un court ticket de démonstration, joué tout de suite, qui prouve que tout tient.
8. **Récapitulatif** — une ligne par chose qui doit marcher, chacune `ok`, `missing` ou `error`.

Toutes les étapes sauf le compte peuvent attendre : elles t'attendent sur `/setup`.

## 4. Branche un projet

À l'étape *Premier projet*, les dépôts trouvés dans ton dossier de travail sont chacun à un clic de devenir un projet. Tu peux aussi donner un dépôt GitHub — cloné au premier ticket qui en a besoin — ou créer un projet sans code du tout. Plus tard, *Nouveau projet* sur la page Projets fait la même chose.

Un projet avec un dépôt reçoit des tickets de code : un worktree, une branche, une pull request. Un projet sans dépôt reçoit des documents, écrits dans le ticket.

## 5. Écris un ticket

Clique sur **Nouveau ticket** depuis la page Tableau. Donne-lui un titre, un projet, et une consigne écrite comme tu l'écrirais à un collègue : ce qui doit changer, où, et à quoi tu sauras que c'est fait. Laisse le type et le modèle vides : Ponos les choisit et dit pourquoi en commentaire.

## 6. Passe-le en Prêt

**Lancer le ticket** le met en *Prêt* (*Enregistrer en brouillon* le garde de côté). Un ticket prêt démarre dès qu'une des places du démon se libère — deux par défaut. **Lancer maintenant**, sur sa carte, prend une place libre tout de suite.

## 7. Suis-le

La carte passe *En cours* et dit ce que fait la session : *Ponos travaille…* et le fichier qu'il modifie. Ouvre le ticket : son onglet *Activité* montre les étapes de la session à mesure qu'elles s'écrivent. Tu n'as pas besoin de regarder — la cloche, et ton téléphone si tu l'as branché, te préviennent quand le ticket a besoin de toi.

## 8. Lis ce qui revient

Un ticket de code revient *En revue* avec sa pull request, sa CI et ce qu'il a coûté. Son onglet *Résultat* dit ce qui a changé en mots simples ; son onglet *Discussion* porte le compte rendu de Ponos et ce qu'il te reste à vérifier. Si la session a hésité, le ticket est *Bloqué* avec une question à la place : réponds dans la discussion, et le ticket repart.

## 9. Valide

Clique sur **Décider**, puis **Valider**. Ponos fusionne la pull request comme ton dépôt en a l'habitude — `squash` par défaut — et le ticket passe en *Terminé*. Pas tout à fait ça ? Renvoie-le avec une consigne, et une nouvelle session reprend à partir de là.

{{film flow | Un ticket est écrit dans Nouveau ticket, sa carte arrive en Prêt, passe En cours avec sa ligne en direct, revient En revue avec son coût, puis Décider et Valider l'envoient en Validé. | Tout le trajet, sur le tableau : écrit, lancé, relu, validé.}}

La première connexion, étape par étape, est dans [la documentation](https://the-ponos.app/docs/console/#the-first-connection) ; quand quelque chose ne démarre pas, [le dépannage](https://the-ponos.app/docs/troubleshooting/#while-installing). Ensuite : [écrire un bon ticket](/fr/guides/write-a-good-ticket/).
