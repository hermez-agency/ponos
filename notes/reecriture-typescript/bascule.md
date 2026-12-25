# Passer cette machine à la version Node : mode d'emploi

Écrit par PON-882 pour Salvador, le 25/12/2026. Rien n'est basculé ni publié : **c'est toi qui décides, et qui tapes les
commandes**. Compte un quart d'heure ; Ponos lui-même s'arrête moins d'une minute. Le détail est dans
[passage.md](passage.md).

## Avant

- Les pull requests de PON-892 (MCP), PON-881 (documentation) et PON-882 (celle-ci) sont fusionnées. **Sans celle-ci,
  la commande est refusée sur cette machine** (« Ce que la répétition a trouvé »).
- Ouvre **un vrai terminal de la machine** : pas celui de la console, pas une session. Les deux s'arrêtent avec Ponos.

## La bascule

**1. Mettre en pause.** Plus rien ne démarre, ne se fusionne ni ne se publie. Attends que `status` dise « 0 taken ».

```sh
ponos update          # la dernière version Python
ponos pause
ponos status
```

**2. Sauvegarder à part.** La commande de bascule fait déjà sa copie ; celle-ci ne dépend pas d'elle. Elle contient la clé
du coffre : garde-la pour toi.

```sh
sauvegarde=~/ponos-avant-node && mkdir -m 700 "$sauvegarde"
python3 -c '
import sqlite3, sys
from pathlib import Path
for name in ("ponos.db", "vault.db"):
    source = Path.home() / ".local/state/ponos" / name
    sqlite3.connect(f"file:{source}?mode=ro", uri=True).backup(sqlite3.connect(Path(sys.argv[1]) / name))
' "$sauvegarde"
cp -a ~/.config/ponos "$sauvegarde/config"
```

**3. Basculer.** Construite depuis `main`, puis essayée sur une copie. Si elle échoue, le Python reste ou revient tout seul.

```sh
ponos update --node
```

**4. Contrôler.**

```sh
ponos --version       # ponos 2.0.0+…
ponos status          # le démon, la console, et la pause toujours là
ponos doctor
ponos vault list
```

Puis dans la console, sur l'ordinateur et sur le téléphone : se connecter, ouvrir un ticket, écrire un message dans une
conversation. Enfin `ponos resume`, et un petit ticket mené jusqu'à sa fusion.

## Revenir

```sh
ponos pause           # et attendre « 0 taken »
ponos update --back
ponos resume
```

Ce qui a été fait sous Node est gardé. La sauvegarde de l'étape 2 ne sert que si tout le reste échoue.

## Ensuite

- **Garde PON-883 (supprimer le code Python) en brouillon** tant que tu n'es pas sûr : quelques jours d'usage, au moins.
- **Cette machine suit `main`** : une fois sur Node, elle construit et installe chaque commit fusionné, comme avant.
- **Publier pour les autres est une autre décision**, dans cet ordre :
  1. une dernière version Python, `v1.1.0` : la `v1.0.1`, la dernière publiée, ne connaît pas `--node` ;
  2. le tag `2.0.0`. `release-node.yml` publie l'archive et l'image, avec les notes de `packaging/notes/2.0.0.md` ;
  3. l'installation par défaut et `latest` passent à Node : le tableau « Ce que la bascule déplace » de passage.md.

## La répétition

Le 25/12/2026, sur une copie de la vraie base (126 Mo, 3 029 tickets), du vrai coffre et de la vraie configuration, dans
un conteneur coupé du réseau. La version répétée est `main` plus les trois pull requests.

| | Aller | Retour |
| --- | --- | --- |
| Durée de la commande | 36 s | 12 s |
| Lignes de la base, 72 tables | 175 885, aucune perdue | les mêmes, aucune perdue |
| 479 réponses de la console, comparées au Python d'avant | 475 identiques | toutes répondent |
| Un ticket et un secret écrits sous Node | | relus par le Python |

Les réponses qui diffèrent : le compteur d'un ticket en pause, qui avance ; un coût arrondi à la quatorzième décimale ;
l'ordre de quelques tickets dans la fiche d'un objectif.

**L'aller sera plus long chez toi** : la répétition avait déjà téléchargé Node et les paquets.

À refaire si `main` a beaucoup bougé, sans rien arrêter : `packaging/proof/rehearsal.sh`, quelques minutes.

### Ce que la répétition a trouvé

- **La bascule était refusée dès qu'un compte protège la console**, ce qui est le cas ici : l'essai prenait la page de
  connexion pour une panne. Corrigé (`apps/cli/src/trial.ts`).
- **Une session pouvait être crue finie à l'instant de son lancement**, donc tuée, ou sa question prise pour un travail
  terminé : 5 lancements sur 35 000. La CI le montrait, comme un test instable. Corrigé
  (`apps/daemon/src/session/handle.ts`).

### Ce qu'elle ne dit pas

Aucune vraie session Claude, aucun appel à GitHub, à Telegram ni à Slack : le conteneur n'a pas de réseau. Ces parcours
ont été essayés à part ([essai.md](essai.md)). Tailscale non plus : il renvoie vers le port 8787, qui ne change pas.
