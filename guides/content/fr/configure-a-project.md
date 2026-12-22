---
name: Régler un projet
title: Régler un projet Ponos : son dépôt, son brief et ses propres réglages
description: Crée un projet dans la console Ponos, donne-lui un dépôt ou aucun, écris le brief que chaque ticket reçoit, puis règle ce qu'il décide pour lui-même — relecture, plan d'abord, clés — et le contexte commun à tous.
order: 3
---
Un projet, c'est ce qui dit à un ticket où travailler et comment. Son dépôt décide de la sorte de travail de ses tickets ; son brief et ses réglages décident du reste. Dix minutes par projet, une fois.

## 1. Crée-le

Ouvre **Projets** dans le menu, puis **Nouveau projet**. La fenêtre demande :

1. **le nom**, et une ligne qui dit ce que fait le projet ;
2. **sa sorte** — *Code* ou *Rédaction* ;
3. **pour du code, son dépôt** — sur GitHub (`owner/repo` ou n'importe quelle adresse github.com) ou comme un dossier de cette machine, dont l'`origin` remplit le champ GitHub. Pendant que tu tapes, la console dit si le dépôt est déjà cloné ici ou le sera au premier ticket ;
4. son adresse publique, s'il en a une ;
5. **le brief** (étape 3 ci-dessous).

*Créer un premier ticket*, coché, ouvre *Nouveau ticket* avec le projet déjà choisi.

{{shot product/projects | La page Projets : une liste de projets, chacun avec sa sorte, Code ou Rédaction, et le nombre de tickets qui le visent. | La page Projets : chaque projet, sa sorte et ses tickets.}}

## 2. Sache ce que sa sorte change

- **Un projet avec un dépôt est un projet de code.** Ses tickets reçoivent un `git worktree` jetable, leur propre branche, des commits et une pull request. Un dépôt jamais cloné l'est dans ton dossier de travail par le premier ticket qui en a besoin.
- **Un projet sans dépôt, c'est du travail de document.** Ses tickets reçoivent un répertoire de travail jetable, et la réponse s'écrit dans la page du ticket. Pas de branche, pas de pull request.

Un ticket peut toujours nommer son propre type : un ticket *Rédaction* sur un projet de code peut lire le dépôt, jamais le modifier.

## 3. Écris son brief

L'onglet **Contexte** du projet porte son brief : le public, le ton, les conventions, ce qu'il ne faut jamais faire. Chaque ticket du projet le reçoit avant de recevoir le ticket. *Modifier* l'écrit sur place. Le nom, le dépôt et le dossier sont dans son onglet **Réglages**.

{{shot product/project | La page du projet Acme Website : ses onglets Tickets, Idées, Récurrences, Contexte et Réglages, son bilan en une ligne, ce qui est en cours et bloqué, et son propre petit tableau. | La page d'un projet s'ouvre sur ses tickets ; son brief est dans *Contexte*, ses propres règles dans *Réglages*.}}

## 4. Règle ce qu'il décide pour lui-même

L'onglet **Réglages** du projet porte ce qu'est ce projet, et ce qu'il décide à part des autres. Parmi ses cartes :

- **Le projet** — son image, son nom, ce qu'il fait, son type, son site, et son identifiant avec un bouton qui le copie ;
- **Où est son code** — son dépôt GitHub, et son *Dossier local* sur cette machine, pour un clone qui n'est pas trouvé tout seul. Il est gardé dans le `ponos.db` de cette machine : chaque machine peut avoir le sien ;
- **Avoir son propre réglage de relecture** — éteint, le projet suit le réglage global de *Réglages › Relecture* ; allumé, il a ses quatre interrupteurs à lui (Code, Rédaction, Action externe, Publication) : fusionner sans relire sur un projet à toi, relire chaque pull request sur celui d'un client ;
- **Plan d'abord** — à partir d'une priorité, ou pour certains sous-types (chaque *Refactor*, par exemple), ses tickets planifient avant de coder et attendent ton oui ;
- **Clés du coffre** — quelles clés du coffre de Ponos ses sessions reçoivent, par leur nom ;
- **Préfixe des ids de ticket** — les lettres des identifiants courts de ses tickets.

Un ticket peut encore passer outre la relecture : son champ *Relecture* dit *Selon le projet*, *Jamais* ou *Toujours*.

## 5. Écris le contexte que tous les projets partagent

**Contexte** dans le menu, c'est ce que chaque session reçoit en premier, sur tous les projets, avant le brief du projet et avant le ticket — le cadre le plus large d'abord, pour que le plus précis soit lu en dernier et l'emporte :

```
le contexte global   qui tu es, avec quoi tu travailles, comment tu aimes qu'on écrive
      ↓
le brief du projet   les conventions de ce projet
      ↓
le ticket            la tâche
```

Garde-le sur un écran : il est facturé sur chaque ticket. Ce qui ne concerne qu'un projet va dans le brief de ce projet. La même page a **Mémoire** (ce que Ponos garde d'une session à l'autre), **Bibliothèque** (des fichiers de référence), **Skills** (les skills Claude Code que reçoivent les sessions) et, pour un admin, **Coffre**.

{{shot product/context | La page Contexte : un éditeur qui porte le texte que reçoit chaque ticket, pour tous les projets, et son menu Contexte, Mémoire, Bibliothèque, Skills et Coffre. | *Contexte* : ce que reçoit chaque ticket, quel que soit son projet.}}

## 6. Vérifie-le

`ponos projects` liste chaque projet et le dépôt auquel il mène sur cette machine — une coche, ou un `!` quand une déclaration est périmée. `ponos doctor` nomme tout projet dont le dépôt est introuvable.

Le détail est dans [La base des projets](https://the-ponos.app/docs/board/#the-projects-database) et [La page Contexte](https://the-ponos.app/docs/console/#the-context-page).
