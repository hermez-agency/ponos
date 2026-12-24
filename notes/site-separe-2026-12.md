# Séparer le site de Ponos : l'inventaire

Relevé du 22/12/2026, PON-843, premier de trois tickets. Le site vitrine part vers
`hermez-agency/ponos-website` ; le code et les sources de la documentation restent ici.
La règle au quotidien est dans `AGENTS.md`, « La frontière avec le site ».

## Ce que le site lit dans Ponos

Tout passe par `site.toml`, que seul `scripts/website/source.py` lit.

| Quoi | Où, dans Ponos | Ce que le site en fait |
| --- | --- | --- |
| La documentation | `guide/`, `CONTRIBUTING.md` | `/docs/` et l'index de recherche de chaque page |
| Le changelog | `CHANGELOG.md`, `changelog/highlights.json` | `/changelog/`, dans les deux langues |
| La version | `CHANGELOG.md` | la première version publiée ; aucune page ne lit `__version__` |
| Les jetons | `apps/console/src/theme.css`, `tokens.css` | `tokens.css`, les deux en un |
| La mascotte | `mascot/`, `apps/console/public/pwa/apple-touch-icon.png` | servie telle quelle, avec les favicons |
| Les images du guide et du README | `docs/architecture.webp`, `docs/console/`, `docs/media/dokploy/`, `docs/media/first-connection/`, les deux GIF `docs/media/console-loop-*.gif` | servies telles quelles |

`llms.txt` n'est pas pris à Ponos : c'est un fichier du site, écrit à la main autour des
blocs que le build remplace. Deux choses viennent du réseau et non d'un clone : le compte des
pull requests (l'API GitHub, gardé dans `blog/pull-requests.json`, un fichier du site) et
`install.sh`, que `docs/install` télécharge.

`changelog/highlights.json` nomme des captures du site (`docs/product/media/`) : une
nouveauté mise en avant dans Ponos demande que sa capture soit déjà au site.

## Ce que Ponos lit ou écrit dans le site

| Qui | Quoi | État |
| --- | --- | --- |
| La console (`vite.config.ts`, `tsconfig.app.json`, `index.html`) | la mascotte | lit `mascot/`, plus `docs/mascot/` |
| `scripts/mascot.mjs` | la mascotte, les jetons, les favicons | n'écrit et ne lit plus que dans Ponos, puis lance le build |
| `npm run build` | écrit `docs/tokens.css` | à retirer quand `docs/` part : le build du site l'écrit déjà |
| Le build du site | écrit le compte des pull requests dans `README.md` | seulement tant que les deux partagent le dépôt ; ensuite, à décider |
| `README.md`, `guide/`, `CONTRIBUTING.md` | des images et des liens sous `docs/` | à déplacer dans Ponos avant que `docs/` parte |
| `scripts/shoot-console.mjs` | écrit `docs/console/` et `docs/media/first-connection/` | suit ces images |
| `scripts/film-console.mjs`, `shoot-product.mjs`, `shoot-safety.mjs`, `shoot-use-cases.mjs` | écrivent les films et captures du site, depuis une vraie console (`src/ponos`, `demo.py`, `workbench.py`) | leur sortie devra viser un clone du site |
| `.ponos.toml`, `.pre-commit-config.yaml` | les pages générées, le build | leurs lignes du site partent avec lui |
| `tests/test_blog.py`, `test_site.py`, `test_site_source.py`, une part de `test_release.py` | les pages du site | voir plus bas |
| `src/ponos/web/mcp.py`, `github_app.py` | l'adresse `https://the-ponos.app`, et `/mascot/favicon.svg` | une adresse publiée, pas un fichier : rien à faire tant qu'elle répond |

## Ce qui part vers `ponos-website`

- les sources : `home/`, `blog/`, `compare/`, `use-cases/`, `product/`, `guides/`, `help/`,
  `safety/` ;
- `docs/`, le site publié, `CNAME` compris — moins les images du guide et du README, dont
  il ne garde que des copies ;
- le générateur : `scripts/build_blog.py` et `scripts/website/`, rendu de la documentation
  et du changelog compris — ces pages portent l'en-tête et le menu du site, sur son domaine ;
- `tests/test_blog.py`, `tests/test_site.py`, et de `tests/test_release.py` les cas
  qui lisent les pages d'accueil, les événements, les titres, les icônes et `docs/` ;
- `notes/site-*`, `notes/cartes-de-partage-2026-12.md`, `notes/pages-legales-sources-2026-12.md` ;
- les sections « The site's landing page » et « The site's blog » de `CONTRIBUTING.md`, et
  les lignes du site de `.ponos.toml` et `.pre-commit-config.yaml`.

## Ce qui reste dans Ponos

- `src/`, `frontend/`, `desktop/`, `docker/`, `systemd/`, `bin/`, l'installeur ;
- la documentation : `guide/`, `README.md`, `CONTRIBUTING.md`, `DEPLOY.md`, `diagrams/`, et ses
  images, aujourd'hui sous `docs/` (`architecture.webp`, `console/`, `media/dokploy/`,
  `media/first-connection/`, `media/console-loop-{dark,light}.gif`) ;
- `CHANGELOG.md` et `changelog/` ;
- `mascot/`, `scripts/mascot.mjs`, et les jetons ;
- `site.toml`, et un test que ce qu'il nomme existe ;
- les scripts qui filment et photographient la console, avec `demo.py` et `workbench.py` : ils
  importent `ponos` et cassent avec lui, pas avec le site ;
- de `tests/test_release.py`, les cas des versions, de la console et des liens du guide.

## La bascule (PON-845, 22/12/2026)

Les sections ci-dessus décrivent l'état d'avant. `the-ponos.app` est servi par
`hermez-agency/ponos-website` depuis le 22/12/2026 vers 20 h 40 ; la vitrine est retirée de
ce dépôt. Aucun DNS n'a changé : l'apex pointait déjà sur GitHub Pages et `www` suit.
Les images du guide et du README restent sous `docs/`, qui ne tient plus qu'elles.

Ce qui a été lancé :

```sh
gh api -X DELETE repos/hermez-agency/ponos/pages
gh api -X PUT repos/hermez-agency/ponos-website/pages -f cname=the-ponos.app
gh workflow run pages.yml -R hermez-agency/ponos-website   # rebâtit sans noindex
```

### Revenir en arrière

Ponos sert de nouveau son ancien `docs/`, repris du dernier commit d'avant le retrait :

```sh
git push origin b552f530a:refs/heads/site-archive
echo '{"cname": null}' | gh api -X PUT repos/hermez-agency/ponos-website/pages --input -
gh api -X POST repos/hermez-agency/ponos/pages -f 'source[branch]=site-archive' -f 'source[path]=/docs'
gh api -X PUT repos/hermez-agency/ponos/pages -f cname=the-ponos.app
gh api -X PUT repos/hermez-agency/ponos/pages -F https_enforced=true   # à relancer si le certificat tarde
```

Pour revenir seulement à une version antérieure du nouveau site, sans toucher au domaine :
annuler le commit fautif sur `main` de `ponos-website`, qui se republie.
