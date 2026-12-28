# Réécriture TypeScript : passer une installation de Python à Node

Écrit par PON-879. La page destinée aux gens est `guide/python-to-node.md`. La machine de Salvador a basculé à PON-882, et
PON-883 a retiré le Python du dépôt : son code est au tag `v1.1.0`.

## En bref

| Installation | Aller | Revenir |
| --- | --- | --- |
| `install.sh`, avec ou sans systemd, Mac | `ponos update --node` | `ponos update --back` |
| Docker, Dokploy | l'image `1.1.0`, puis le numéro de la version Node | l'image `1.1.0`, puis un redéploiement |

Personne ne passe sans l'avoir demandé. Le démon Python dit une fois, par version, qu'une version
Node est sortie ; `ponos update` le dit aussi. Une installation qui suit `main` s'arrête au dernier
commit qui contient le Python et dit par quelle commande continuer. Avant la 1.1.0, elle ne sait pas le dire : sa mise à
jour échoue sans rien casser, et il lui faut repasser aux releases (`runner.update_channel = "release"`).

## Une version Node

- **Une archive pour toutes les machines**, `ponos-<version>.tar.gz` et sa somme, faite par
  `scripts/pack.mjs` : le programme, ses dépendances de `pnpm-lock.yaml`, la console construite.
  Aucun paquet n'est compilé pour un système, le script le vérifie.
- **Son Node à elle**, que `setup.sh` télécharge et vérifie contre `node.txt`, dans `node/`, partagé
  entre les versions. Ni Python ni Node n'est demandé à la machine.
- **Node 24.24.0, et non 26** : les binaires officiels de Node 26 veulent `libatomic.so.1`, absente d'un
  Ubuntu nu. Node 24 est maintenu jusqu'en avril 2028.
- **Des tags sans `v`** (`2.0.0`) : une version Python d'avant ce ticket ne regarde que `v…`, et ne peut
  donc pas prendre une version Node pour sa mise à jour.
- **Qui suit `main`** reçoit chaque commit construit sur sa machine par `packaging/build.sh`.
- Les versions sont côte à côte dans `~/.local/share/ponos`, et `app` nomme celle qui sert, comme avant.

## Ce que fait `ponos update --node`

`src/ponos/crossing.py`, de la 1.1.0, dans l'ordre. Jusqu'au point 4, le Python tourne et rien n'a bougé.

1. L'archive est téléchargée, sa somme vérifiée (`--node <archive>` en prend une du disque).
2. Elle est posée à côté, avec son Node.
3. **Elle est essayée sur une copie** de la base, du coffre et de la configuration (`dist/trial.js`) : lire le
   tableau, ouvrir le coffre, servir la console et une page, puis compter ce qui reste. Aucun démon n'est
   lancé sur la copie : il relancerait les tickets. Un échec s'arrête là, et la version est effacée.
4. Le démon et la console s'arrêtent.
5. Les bases et la configuration sont copiées dans `~/.local/state/ponos/backups/before-node-<date>/`.
6. `app` change, le lanceur et les services sont réécrits, tout redémarre.
7. Le démon doit tenir et la console répondre. **Sinon, tout est défait** et le Python redémarre.

La version Python reste là : `crossing.json` la nomme, et aucune mise à jour ne l'efface.

La commande refuse de partir tant qu'un ticket est en cours, et d'être tapée depuis la console ou une
session : elles s'arrêteraient avec elle. `--back` pose les mêmes conditions.

## Revenir : `ponos update --back`

C'est la version Python qui s'en charge, appelée par la version Node. **Ce qui a été fait sous Node est
gardé** : les deux lisent les mêmes tables. La copie de `before-node-…` ne sert que si le Python ne sait plus
lire la base, parce qu'une version Node en aurait changé les tables ; la commande dit ce qu'elle remet, et met
la base Node de côté, sans l'effacer.

**Ce qui en découle pour la suite** : tant que ce retour est promis, une migration ajoutée côté Node seul le
rend coûteux. PON-880 à PON-883 n'en ont pas ajouté : la première s'écrit ici.

## Docker et Dokploy

Un conteneur n'a pas de version à côté de l'autre : l'image remplace la précédente. L'image Node
(le `Dockerfile` de la racine, faite de la même archive) commence donc par `packaging/first-start.sh` :

1. au premier démarrage de chaque image, l'essai du point 3, sur une copie ;
2. si la base vient du Python, une copie dans `/data/state/ponos/backups/before-node/` ;
3. **un échec arrête là**, le volume intact, et le journal dit de remettre l'ancien numéro ;
4. sinon le conteneur démarre comme avant : mêmes volumes, mêmes variables, même port, même `compose.yaml`.

**Depuis la 1.0.1 ou avant, l'image `1.1.0` d'abord** : la version Node refuse une base à qui il manque une migration du
Python, et la 1.0.1 ne relit pas une base que la 1.1.0 a ouverte ([publication.md](publication.md)).

**Docker, avec `compose.yaml`** : `image: ghcr.io/hermez-agency/ponos:<version>`, puis
`docker compose pull && docker compose up -d`. Pour revenir, `1.1.0` et les mêmes commandes.

**Dokploy** : dans l'onglet *General* du service, le numéro de l'image dans le compose, puis **Deploy**.
*Logs* dit l'essai. Pour revenir, `1.1.0`, puis **Deploy**. Un service qui construit l'image
depuis le dépôt (`build: .`) ne le peut plus : le `Dockerfile` attend une archive, il lui faut `image:`.

**`latest` est à Node depuis la 2.0.0** : un `docker compose pull` y fait passer sans le demander, par le même essai.

Changent dans l'image : ni `pip` ni Python 3.13 (il reste le Python de Debian, pour noVNC). Un projet dont
les sessions en ont besoin l'installe lui-même.

## Ce qui le prouve

```sh
packaging/proof/run.sh              # quatre scénarios, avec et sans systemd, dans des conteneurs neufs
packaging/proof/run.sh crossing:systemd
node scripts/pack.mjs --version 2.0.0 && packaging/proof/image.sh   # les deux images, sur les mêmes volumes
packaging/proof/rehearsal.sh        # l'aller et le retour, sur une copie du tableau de ce compte
```

- `install` : sur un Ubuntu sans Python ni Node, installer, réinstaller, arrêter et relancer, désinstaller ;
- `update` : une version plus récente, puis une qui ne démarre pas ;
- `crossing` : la 1.1.0, installée depuis son tag par son propre `install.sh`, 40 tickets, 40 commentaires et un secret ; l'aller,
  un changement, le retour, l'aller encore ;
- `failure` : une archive abîmée, une version qui échoue à l'essai, une dont le démon meurt une fois en service ;
- `image.sh` : l'image défectueuse, la bonne, puis le retour à l'image Python.
- `rehearsal.sh` : la vraie base, copiée dans un conteneur coupé du réseau. Son dernier résultat, et le mode d'emploi de la
  bascule de cette machine, sont dans [bascule.md](bascule.md) ; elle part du tag `v1.1.0`, puis avance `main` au commit essayé.

`.github/workflows/install.yml` les lance quand ces fichiers changent, et chaque nuit. Le Mac (launchd) n'y est
pas : il n'a été relu que dans le code.

## Ce que la bascule a déplacé

Fait par PON-883, avec le retrait du Python.

| Avant | Maintenant |
| --- | --- |
| `packaging/install.sh` | `install.sh`, l'adresse que tout le monde tape ; l'ancienne y renvoie |
| `packaging/ponos.in`, `packaging/Dockerfile` | `bin/ponos.in`, `Dockerfile` |
| `.github/workflows/release-node.yml` | `release.yml`, qui publie aussi `latest` |
| `docker/dokploy/` | au numéro de la version, que `scripts/release.mjs bump` déplace |
| `compose.yaml`, `compose.local.yaml` | sans leur ligne `build: .` |
| `packaging/docs/` | les pages elles-mêmes |
| `src/ponos/icons/` | `desktop/icons/` |

`packaging/first-start.sh` reste l'entrée de l'image, tant que des volumes Python existent. `packaging/build.sh`,
`setup.sh` et `node.txt` ne se déplacent pas : la 1.1.0 les appelle là.

**Une condition** : le Python qui sait passer (`crossing.py`) devait sortir dans une version `v…` avant la
première version Node : c'est la 1.1.0, publiée le 28/12/2026.
