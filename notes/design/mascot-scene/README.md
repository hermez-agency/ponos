# La mascotte dans une scène — trois directions (PON-782)

Audit du 16/12/2026 : notre mascotte est une tête seule posée dans une carte,
quand le site d'en face décline tout un univers du hero à l'image de partage.
Ce ticket donne une scène à la tête — **la tête elle-même ne change pas** :
chaque direction la place, aucune ne la redessine (`directions.mjs` l'imbrique
telle que `standalone()` de `docs/mascot/ponos-robot.js` l'écrit).

![Les trois directions, en clair et en sombre](directions.png)

Les trois SVG (`a-board.svg`, `b-pull-request.svg`, `c-pile.svg`, 12 à 13 Ko
chacun) sont dessinés au format 1200 × 630 de l'image de partage, dans les
tokens de `docs/tokens.css` : la pierre, l'orange Hermez, le vert de succès,
clair par défaut et sombre sous `prefers-color-scheme`. Ouverts dans un
navigateur, ils bougent ; sous `prefers-reduced-motion`, ils tiennent la pose
que montre la planche ci-dessus. Aucun horizon, aucun animal, aucune équipe
d'agents : la scène est faite des objets du produit — des tickets, un board,
une pull request.

## A — Le tableau

La tête, au travail (`working`), au-dessus d'un board en trois colonnes :
*Ready*, *In progress*, *Done*. Toutes les sept secondes, une carte quitte
*In progress* et se pose dans *Done*, cochée.

- Pour : c'est littéralement le produit (la console est un board) ; se lit en
  une seconde ; se coupe bien en bannière large (README, aperçu GitHub).
- Contre : la plus « capture d'écran » des trois ; la tête y est petite.

## B — La pull request

Un ticket entre à gauche, la tête contente (`success`) au milieu, et la pull
request en sort à droite : son numéro, quatre lignes de diff, trois checks qui
passent au vert l'un après l'autre.

- Pour : dit la promesse en entier (« écris le ticket, il revient fait ») ;
  la tête est le héros, au centre ; la lecture gauche → droite marche sans un
  mot, donc la même image sert l'anglais et le français.
- Contre : le motif « entrée → sortie » est courant chez les outils d'agents.

## C — La pile

La tête, contente, assise sur la pile des tickets qu'elle a finis, chacun
coché ; un de plus tombe sur la pile toutes les six secondes. À gauche
*Ready 0*, à droite *Done 728* — le nombre de PR de ce dépôt ouvertes par Ponos.

- Pour : la plus « personnage » des trois, avec de l'humour (le travail
  accompli comme piédestal) ; forme verticale, à l'aise dans une colonne du
  site à côté du hero.
- Contre : le chiffre se périme (à tenir à jour par le build, ou à retirer) ;
  moins explicite sur *ce que* fait Ponos.

## Recommandation

**B**, pour l'image de partage et la bannière : elle raconte le produit sans
texte et met la tête au centre. A ou C restent de bons appoints pour le site
si B y fait doublon avec le hero.

## Ensuite

La direction choisie passe dans `scripts/mascot.mjs`, qui écrit déjà
`docs/mascot/og.png` : l'illustration d'appoint du site, `og.png` 1200 × 630 en
anglais et en français, la bannière du README et l'image d'aperçu social du
dépôt (à téléverser à la main dans *Settings › Social preview* de GitHub).

```sh
node notes/design/mascot-scene/directions.mjs   # réécrit les trois SVG et directions.png
```
