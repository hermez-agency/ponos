---
name: Sans GitHub
title: Ponos marche-t-il sans GitHub ?
description: Oui : GitHub ne sert qu'aux pull requests. Rédaction, actions externes, publications et diagnostics tournent sans lui ; les tickets de code en ont besoin pour ouvrir leurs pull requests.
order: 6
---
Oui : GitHub n'est que ce dont les tickets de code ont besoin pour ouvrir leurs pull requests, et il est facultatif.

Sans lui — ni GitHub App connectée, ni `gh` connecté —, Ponos fait tourner tout ce qui ne modifie aucun dépôt : les tickets *Rédaction* (un texte écrit dans le ticket), *Action externe*, *Publication* et *Diagnostic*. Un projet sans dépôt, c'est du travail de document, qui ne demande rien à GitHub. Tant qu'aucun projet du tableau n'a de dépôt, `ponos doctor` se contente de dire, pour information, qu'aucune pull request ne peut s'ouvrir avant que GitHub soit connecté.

Pour les tickets de code, branche-le une fois, comme il te convient :

- **la GitHub App**, créée depuis la console en un clic — *Réglages › GitHub › Connecter GitHub*, ou l'étape GitHub de la première connexion ;
- **un jeton d'accès à portée fine**, avec Contents et Pull requests en lecture et écriture ;
- **`gh`**, déjà connecté sur la machine.

Un ticket de code revient alors en pull request sur sa propre branche, fusionnée quand tu la valides.

{{shot product/settings-github | Réglages, GitHub : Connecter GitHub, qui crée une GitHub App en un clic, ou un jeton à portée fine à la place. | *Réglages › GitHub* : une App en un clic, ou un jeton.}}

Le détail : [Connecter GitHub en un clic](https://the-ponos.app/docs/configuration/#connect-github-in-one-click).
