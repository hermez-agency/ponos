# Cartes de partage : rafraîchir les caches après un changement d'image (21/12/2026)

Contexte (PON-810) : après le passage à l'appareil LCD (#806), le site servait
la bonne image (`og.png?v=lcd`, `og-fr.png?v=lcd`) mais les partages montraient
encore le robot à antenne. Deux causes, deux caches.

## Ce qu'on a constaté

- **Le site** : toutes les pages pointent `og:image` et `twitter:image` sur
  `/mascot/og.png?v=lcd` ou `/mascot/og-fr.png?v=lcd` (ou, pour les articles,
  sur des illustrations abstraites sans robot, et pour le produit et les cas
  d'usage sur des captures de la console). Rien à corriger de ce côté.
- **Le dépôt GitHub** : l'aperçu social (`usesCustomOpenGraphImage = true`) était
  resté l'ancienne image. GitHub n'a pas d'API pour elle : elle se remplace à la
  main (Settings › Social preview › Edit › Upload an image) avec
  `docs/mascot/social-preview.png`. Fait le 21/12/2026 ; `openGraphImageUrl`
  (`gh api graphql`) a changé et l'image servie est octet pour octet celle du
  dépôt.
- **LinkedIn** : Post Inspector (<https://www.linkedin.com/post-inspector/>)
  re-lit la page à chaque inspection, donc l'inspecter *est* le rafraîchissement.
  Refait le 21/12/2026 sur `the-ponos.app/`, `the-ponos.app/fr/` et le dépôt
  GitHub ; le dépôt montre bien l'appareil LCD.
- **X** : le cache de carte est par URL de page (environ 7 jours) et il n'existe
  plus d'outil pour le vider. Le composeur n'affiche plus la carte avant
  publication : on ne peut donc pas la constater sans publier. Rien n'a été
  publié pour ce test.
- **Facebook et Discord** : leurs outils (Sharing Debugger, aperçu à la
  publication) demandent une connexion ou un message réel ; non vérifiés. Les
  deux relisent la page à la première apparition d'une URL, et Facebook à la
  demande dans son débogueur.

## Pour forcer une carte fraîche sur X

Ajouter un paramètre à l'URL partagée (`https://the-ponos.app/fr/?s=x`) : pour
X c'est une autre URL, donc une carte à relire. `?v=lcd` sur l'image seul ne
suffit pas, c'est la page qui est mise en cache. Le site ignore le paramètre.
Les posts déjà publiés gardent leur carte, à rafraîchir par un nouveau post.

## Autres endroits où l'ancien robot pouvait rester

- Dépôt : le README affiche `scene.svg` / `scene-dark.svg` (régénérés par
  `scripts/mascot.mjs`, nouvelle DA) ; favicons, icônes PWA, `apple-touch-icon`
  et `favicon.ico` datent de #806. Aucun reste trouvé.
- À vérifier à la main, hors dépôt : la fiche Product Hunt, les photos de profil
  et bannières des pages X et LinkedIn Ponos ou Hermez, la page Docker/Dokploy
  (`docker/dokploy/ponos.svg` est régénéré par le script).
