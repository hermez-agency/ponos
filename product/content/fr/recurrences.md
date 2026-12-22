---
name: Récurrences
title: Des tickets récurrents pour Claude Code : un ticket chaque heure, jour, semaine ou mois
description: Une récurrence, c'est un ticket qui revient tout seul : chaque heure, jour, semaine ou mois. Ponos le crée en Prêt à son heure, il tourne comme les autres, et son coût est compté mois par mois.
order: 5
group: automate
card: Les tickets qui reviennent seuls.
---
La revue des dépendances du lundi, le rapport du 1er du mois, le résumé de la semaine : ce qui revient se retapait à la main, ou ne se faisait pas. Une **récurrence**, c'est un ticket écrit une fois, avec le rythme auquel il naît. Quand son moment vient, Ponos crée ce ticket en *Prêt* — et à partir de là c'est un ticket ordinaire : même file, même session, même pull request. La récurrence ne fait qu'appuyer sur le bouton à ta place.

{{shot product/schedules | La page Récurrences : Nightly backup check chaque jour à 03:00, Weekly dependency review chaque lundi à 09:00, Weekly digest le vendredi à 17:00, Monthly cost report, chacune avec son prochain lancement, son dernier résultat, son coût du mois et son interrupteur. | Ce qui revient, quand ça tourne la prochaine fois, et comment ça s'est passé la dernière.}}

## En écrire une

*Nouvelle récurrence* demande le rythme — **chaque heure, jour, semaine ou mois** —, l'heure, le jour pour une hebdomadaire ou une mensuelle, et le projet, le modèle et la priorité dont ses tickets héritent. Une ligne dessous dit quand naît le prochain ticket. La mission de la récurrence est le brief, copié dans chaque ticket pour qu'il se lise seul. Elle peut aussi servir un objectif, et chaque ticket qu'elle crée y est rattaché.

{{shot product/schedule | La récurrence « Weekly dependency review » ouverte : Active, Lancer maintenant, son rythme, son prochain lancement, son dernier résultat, sa relecture, son modèle et son coût du mois, et les choix « Quand ? » chaque heure, jour, semaine ou mois. | Une récurrence, son interrupteur, et *Lancer maintenant*.}}

## Deux règles qui la gardent sage

- **Rattraper le retard fait un ticket, jamais ceux qui ont été manqués.** Un portable fermé trois jours se réveille sur une occurrence, pas douze : le prochain lancement est calculé à partir de maintenant.
- **Une occurrence encore ouverte retient la suivante.** Tant que le dernier ticket est prêt, en cours, en revue ou validé, aucun second n'est créé, et la page dit qu'il a été sauté. Un ticket bloqué n'est pas attendu : le suivant est un nouvel essai.

Et une récurrence écrite cette minute ne part pas cette minute.

## La liste et le calendrier

La page s'ouvre sur une **liste** groupée selon le prochain lancement — *Aujourd'hui*, *Cette semaine*, *Plus tard*, et les récurrences en pause — avec le prochain lancement, la fin du dernier ticket, ce que ses tickets ont coûté ce mois-ci, un badge *Part sans relecture* quand ils sont validés sans toi, et un lien *Attend votre réponse* vers un ticket bloqué sur une question. **Décocher l'interrupteur l'arrête**, sans rien supprimer. Le **calendrier** pose les occurrences par jour, semaine ou mois ; la vue *Agenda* du Tableau les montre aussi, en violet avec un ↻.

{{film schedules | La page Récurrences : la liste, puis le calendrier du mois avec les lancements faits et à venir, puis la liste à nouveau. | Les mêmes récurrences, en liste et en calendrier.}}

{{shot product/schedules-calendar | Les récurrences en calendrier du mois, avec les lancements déjà faits et ceux à venir. | Quand tombe la prochaine.}}

## La lancer tout de suite, suivre ce qu'elle coûte

**Lancer maintenant** crée son ticket sur-le-champ, sans attendre lundi. Le panneau d'une récurrence a trois onglets : *Tickets*, tous ceux qu'elle a créés ; *Exécutions*, chaque échéance, avec le ticket créé ou pourquoi aucun ne l'a été ; *Statistiques*, ses chiffres semaine par semaine. Chaque récurrence choisit aussi la relecture de ses tickets — *Selon le projet*, *Jamais* ou *Toujours* — et peut porter un [prompt On](/fr/product/on-prompt/), recopié sur chaque ticket qu'elle crée.

Depuis un terminal :

```sh
ponos schedules                                  # ce qui revient, et quand
ponos schedules --run "Weekly dependency review" # son ticket maintenant (--force : même si un est ouvert)
```

Les règles sont dans [ce qui revient tout seul](https://the-ponos.app/docs/tickets/#what-comes-back-on-its-own) (en anglais).
