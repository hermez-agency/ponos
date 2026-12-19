---
name: Ça ne marche pas
title: Ponos ne marche pas — par où commencer ?
description: Pars de là où ça s'est arrêté : l'installeur nomme ce qui manque, ponos service run dit pourquoi la console ne s'ouvre pas, et ponos doctor vérifie tout le reste.
order: 1
---
Pars de là où ça s'est arrêté — chacun des trois endroits habituels dit ce qu'il lui faut.

- **L'installeur s'est arrêté.** Il a affiché ce qui manque et la commande qui l'installe, pour le gestionnaire de paquets de cette machine (`apt-get`, `dnf`, `pacman` ou `brew`). Lance-la, puis relance la ligne d'installation.
- **La console ne s'ouvre pas.** Va toi-même sur `http://127.0.0.1:8787`. Si rien ne répond, `ponos service run` démarre la console dans ton terminal et dit pourquoi elle ne peut pas.
- **Le ticket de démonstration échoue.** La console montre ce que la passe a dit. *Lancer le diagnostic complet*, sur le récapitulatif de la première connexion ou en haut des Réglages — ou `ponos doctor` dans un terminal — vérifie tout, ligne par ligne, avec la commande qui répare ce qui peut l'être.

Le texte de `ponos doctor` est celui à coller quand tu demandes de l'aide : il dit ce que la machine a, comment Claude et GitHub sont branchés, et ce qui échoue.

Quand c'est un ticket qui tourne mal, sa carte et son onglet *Discussion* disent pourquoi il s'est arrêté, et `ponos logs <ticket>` montre sa dernière session. Les messages habituels et leur remède sont dans [le dépannage](https://the-ponos.app/docs/troubleshooting/#when-it-does-not-work) ; ceux de l'installeur dans [Pendant l'installation](https://the-ponos.app/docs/troubleshooting/#while-installing).
