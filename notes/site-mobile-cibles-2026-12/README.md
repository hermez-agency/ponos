# Le site sur téléphone, décembre 2026 — cibles tactiles, avant / après

Le ticket PON-781 (audit du 16/12/2026, à 375 × 812) : sur l'accueil
(`docs/index.html`) et son jumeau français, chaque lien et chaque bouton fait
44 × 44 px au moins, à 8 px du suivant ; la nav garde un bouton d'installation
et range les sections dans un menu ; les listes de liens passent en lignes
pleine largeur ; le film de la console est cadré sur la zone utile de chaque
geste ; rien ne déborde et rien de ce qui se lit n'est sous 14 px.

`tests/test_site.py` le mesure dans Chromium (Playwright), à 375 × 812, la FAQ
ouverte, puis le menu ouvert :

| Accueil, 375 px                | avant          | après |
|--------------------------------|---------------:|------:|
| cibles sous 44 × 44 px         | 73 sur 77      | 0     |
| paires à moins de 8 px         | 23             | 0     |
| largeur de la page             | 430 px         | 375 px |
| textes lus sous 14 px          | 95             | 0     |

Un lien au milieu d'une phrase n'est pas compté comme une cible (l'exception
« inline » de WCAG 2.5.8) : sa hauteur est celle de la ligne.

Captures prises dans Chrome à 375 × 812 (rendu × 2), en anglais et en français :

- `{before,after}-{en,fr}-first-screen-{light,dark}.jpg` — le premier écran ;
- `after-{en,fr}-menu-light.jpg` — le menu ouvert (il n'existait pas avant) ;
- `{before,after}-{en,fr}-film-{1,2,3,4}.jpg` — le film à chacun des quatre
  gestes : avant, la même vue réduite du tableau ; après, le titre tapé dans
  *New ticket*, la carte au travail, la colonne *In review* et son coût, la
  décision ;
- `{before,after}-{en,fr}-{works-with,cards,tabs,docs-list,footer}-light.jpg` —
  les rangées « Works with », les liens de fin de carte, les onglets des
  captures, la liste de la documentation et le pied de page.
