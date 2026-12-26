# Publier la 2.0.0 : les étapes, dans l'ordre

Écrit par PON-894 le 26/12/2026. **Rien n'est publié** : chaque étape ci-dessous attend l'accord de Salvador. La bascule de
la machine de Salvador, elle, est faite ([bascule.md](bascule.md)).

## Par où passe une installation 1.0.1

**Toujours par la 1.1.0, la dernière version Python**, par le script comme par l'image.

| Installation en 1.0.1 ou avant | Chemin | Retour |
| --- | --- | --- |
| `install.sh` | `ponos update` (1.1.0), puis `ponos update --node` | `ponos update --back`, qui revient en 1.1.0 |
| Docker, Dokploy | l'image `1.1.0`, démarrée une fois, puis `2.0.0` | l'image `1.1.0` |

Pourquoi :

- la 1.0.1 ne connaît pas `--node` ;
- la version Node refuse une base que la 1.0.1 a laissée (trois migrations manquent : l'effort et les workflows). L'image
  `2.0.0` posée sur les volumes d'une 1.0.1 s'arrête à son essai, sans rien changer ;
- la 1.0.1 ne sait pas relire une base que la 1.1.0 ou la 2.0 a ouverte : elle démarre, puis refuse tout, sans rien
  abîmer. Remettre la 1.1.0 répare. Une copie d'avant reste à côté de la base (`ponos.db.v69.bak`).

La 1.1.0 doit donc sortir **avant le tag `2.0.0`**, et avant que PON-883 retire le Python.

## 1. Fusionner la pull request de PON-894

Elle corrige entre autres `scripts/release.py`, sans quoi le commit de la 1.1.0 aurait été rouge (`uv.lock` en retard) et
jamais tagué.

## 2. Publier la 1.1.0

Dans le changelog, sous `## [Unreleased]`, ajouter d'abord ce qui dit le passage et ce que PON-894 a corrigé :

```markdown
### Added

- **Ponos peut passer sur Node, sans Python : `ponos update --node`, et `ponos update --back` pour revenir.** La
  commande ne fait quelque chose qu'une fois la version Node publiée ; elle essaie la nouvelle version sur une copie de
  votre tableau et défait tout si elle ne tient pas. La 1.1.0 est la dernière version Python, et le passage obligé.

### Fixed

- **Avec OpenRouter ou une clé API, la console ne dit plus qu'il manque quelque chose.** La première connexion et le
  diagnostic demandaient des identifiants de modèle qu'on ne pouvait pas donner, et un `claude auth login` inutile.
- **`ponos doctor` voit le démon lancé en arrière-plan là où systemd ne répond pas** (WSL, conteneur, session SSH).
```

Puis, sur une branche partie de `main` :

```sh
python3 scripts/release.py bump minor      # 1.0.1 → 1.1.0 : version, uv.lock, changelog, modèle Dokploy
uv run python tests/run.py
git commit -am "release: 1.1.0"            # pull request, CI verte, fusion
```

**La fusion publie** : le job `release` de `ci.yml` pose `v1.1.0`, et `release.yml` crée la release GitHub et pousse les
images `ghcr.io/hermez-agency/ponos:1.1.0` et `:latest`. Il n'y a ni tag à taper ni retour en arrière : une installation qui
suit les releases la prend seule dans l'heure.

À vérifier avant de continuer :

```sh
gh release view v1.1.0
docker pull ghcr.io/hermez-agency/ponos:1.1.0
```

## 3. Publier la 2.0.0

```sh
git fetch origin
git tag 2.0.0 origin/main                  # sans « v »
git push origin 2.0.0
gh run watch "$(gh run list --workflow release-node.yml --limit 1 --json databaseId -q '.[0].databaseId')"
```

`release-node.yml` rejoue `pnpm run check` et `packaging/proof/run.sh`, puis publie l'archive et sa somme dans une release
**non marquée « latest »**, avec les notes de `packaging/notes/2.0.0.md`, et l'image `ponos:2.0.0` seule. **Ce workflow n'a
encore jamais tourné.** S'il échoue avant la release, le corriger, supprimer le tag et le reposer ; après la release, publier
une 2.0.1.

À vérifier, dans des conteneurs jetables : une installation en 1.1.0 à qui `ponos update` annonce la 2.0.0, puis
`ponos update --node` ; l'image `2.0.0` sur les volumes d'une `1.1.0`.

Ensuite la 2.0.0 s'obtient par `ponos update --node`, par le numéro de l'image, ou, pour une installation neuve :

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/packaging/install.sh | sh
```

## 4. Plus tard, et chacun à part

- **La bascule** : l'installation par défaut et `latest` passent à Node — le tableau « Ce que la bascule déplace » de
  [passage.md](passage.md). Jusque-là, `install.sh` à la racine et `latest` donnent la 1.1.0.
- **Le modèle Dokploy** : `bump` l'a mis à 1.1.0. Le passer à 2.0.0 se fait à la main tant que `release.py` ne connaît que
  les `v…`. La pull request vers le catalogue de Dokploy (`python3 scripts/release.py dokploy 1.1.0`) va sur un dépôt tiers.
- **PON-883** (retirer le Python) : après la 1.1.0, et quelques jours d'usage de la 2.0.

## Ce qui n'a pas été essayé

- macOS (launchd) et ARM64 ;
- un ticket de code jusqu'à sa pull request sur le vrai GitHub, et Telegram ou Slack, depuis une installation neuve
  (l'essai de [essai.md](essai.md) les a joués avec un `gh` de doublure) ;
- Claude connecté par abonnement dans un conteneur : les essais ont tourné par OpenRouter ;
- juste après une installation, la 1.0.1 peut répondre « Another git process seems to be running » à `ponos update` :
  vu une fois pendant ces essais, passé une minute plus tard. La 1.1.0 corrige cette course.
