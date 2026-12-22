"""Le générateur du site, en quatre parts — le commun, la vitrine, la documentation, le journal des nouveautés.

`scripts/build_blog.py` les assemble. Coupé ainsi parce que le site s'en va dans son
propre dépôt, `hermez-agency/ponos-website`, alors que les guides et le CHANGELOG, qui
changent avec le code, restent dans Ponos : `source.py` est le seul endroit qui sache où
Ponos range quoi, et il ne le sait que par `site.toml`. Aucun de ces modules n'importe
`ponos` : le site se construit depuis un clone, sans rien installer.
"""
