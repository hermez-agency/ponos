# Publier la 2.0.0 : les étapes, dans l'ordre

Écrit par PON-894 le 26/12/2026. **Salvador a donné son accord le 27/12/2026** à la suite : fusion, 1.1.0, puis tag
`2.0.0`. La bascule de sa machine est faite ([bascule.md](bascule.md)).

**La 1.1.0 est publiée depuis le 28/12/2026.** PON-883 a changé la suite : la release se fait par `scripts/release.mjs` et
`release.yml`, et **sa fusion pose elle-même le tag de la version de `package.json`**, la 2.0.0, s'il manque encore. Les étapes 3
et 4 sont celles d'avant cette fusion.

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

## 1. Fusionner la pull request de PON-894 : elle publie la 1.1.0

Elle porte la version 1.1.0 (`release.py bump minor`, le changelog compris) et corrige `scripts/release.py`, sans quoi ce
commit aurait été rouge (`uv.lock` en retard) et jamais tagué.

**La fusion publie** : le job `release` de `ci.yml` pose `v1.1.0`, et `release.yml` crée la release GitHub et pousse les
images `ghcr.io/hermez-agency/ponos:1.1.0` et `:latest`. Il n'y a ni tag à taper ni retour en arrière : une installation qui
suit les releases la prend seule dans l'heure.

Elle embarque aussi ce qui a été fusionné depuis les essais à la main du 26/12 : les réglages de chaque étape d'un
workflow (#894) et la conversation en plein écran (#896). Les preuves en conteneurs et les deux suites e2e ont été
rejouées avec eux le 28/12.

Le test `the_console_takes_a_file_as_a_raw_body_and_serves_it_back_sandboxed` est intermittent (tombé sur `main` le
27/12, `Broken pipe` : le serveur refuse le fichier trop gros avant d'en avoir lu le corps). S'il fait tomber `quality`
après la fusion, le job `release` est sauté et rien n'est publié : `gh run rerun <id> --failed`.

## 2. Vérifier la 1.1.0 avant de continuer

```sh
gh release view v1.1.0
docker pull ghcr.io/hermez-agency/ponos:1.1.0
```

## 3. Publier la 2.0.0

Une fois la 1.1.0 sortie, jamais avant :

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
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/install.sh | sh
```

## 4. Plus tard, et chacun à part

- **La bascule** : l'installation par défaut et `latest` passent à Node — le tableau « Ce que la bascule déplace » de
  [passage.md](passage.md). Jusque-là, `install.sh` à la racine et `latest` donnent la 1.1.0.
- **Le modèle Dokploy** : il est à 1.1.0. Le passer à 2.0.0 se fait à la main tant que `release.py` ne connaît que
  les `v…`. La pull request vers le catalogue de Dokploy (`python3 scripts/release.py dokploy 1.1.0`) va sur un dépôt tiers.
- **PON-883** (retirer le Python) : après la 1.1.0, et quelques jours d'usage de la 2.0.

## Ce qui n'a pas été essayé

- macOS (launchd) et ARM64 ;
- un ticket de code jusqu'à sa pull request sur le vrai GitHub, et Telegram ou Slack, depuis une installation neuve
  (l'essai de [essai.md](essai.md) les a joués avec un `gh` de doublure) ;
- Claude connecté par abonnement dans un conteneur : les essais ont tourné par OpenRouter ;
- juste après une installation, la 1.0.1 peut répondre « Another git process seems to be running » à `ponos update` :
  vu une fois pendant ces essais, passé une minute plus tard. La 1.1.0 corrige cette course.
