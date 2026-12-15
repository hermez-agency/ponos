# PON-751 — la console sur le design system Brand Assets

Une image par page : **avant | après | la page Brand Assets correspondante**, sur
trois bandes — clair au bureau (1440 px), sombre au bureau, puis le mobile (390 px)
clair et sombre. Prises sur `scripts/demo.py` et sur <https://hermez.dev/brand-assets/>
le 15/12/2026.

| Page de la console | Page Brand Assets en regard |
| --- | --- |
| `board.jpg` — Tableau | Resource View › Gabarit d'administration |
| `ticket.jpg` — page d'un ticket | Vue d'ensemble |
| `schedules.jpg` — Récurrences | Resource View › Listes et formulaires |
| `settings.jpg` — Réglages | Composants › Champ de formulaire |
| `chat.jpg` — Conversations | Composants › Chat IA |

## Ce qui reste local, et pourquoi

Composants de `frontend/src/components/ui` que le registry `@hermez` n'a pas, gardés
tels quels : `alert`, `attachment`, `bubble`, `collapsible`, `command`,
`dropdown-menu`, `message`, `message-scroller`, `progress`, `sheet`, `skeleton`,
`switch`, `textarea`, `tooltip`. Le kit de chat (`components/chat`) est celui de
Brand Assets, recopié et adapté avant ce ticket (anglais, états de TanStack AI 1.0,
étapes repliées) : il n'est pas réinstallé.

`button-group` n'est pas installé : son `[&>[data-slot]~[data-slot]]` est le
sélecteur que `stylesheet.test.ts` refuse (430 ms de recalcul à chaque fenêtre
fermée sur 2 000 tickets), et la console ne s'en sert pas.

## Candidats à remonter dans Brand Assets (tickets BA séparés)

- **`tabs`, `separator` : `data-horizontal:` / `data-vertical:`** — Base UI 1.9
  pose `data-orientation`, pas ces attributs ; la console les traduit par deux
  `@custom-variant` dans `index.css`. À corriger dans le registry.
- **`button-group`** — le sélecteur `~ [data-slot]` ci-dessus, à écrire avec
  `:nth-child(n + 2 of …)`.
- **`alert-dialog`** — `group-has-data-[slot=alert-dialog-media]` met un `:has()`
  devant un sujet quelconque (même piège de performance) ; la console exclut la classe.
- **`sonner`** — `theme="dark"` en dur : un produit en thème clair doit le repasser.
- **`select`** — sans `items` sur `Select`, `SelectValue` affiche la valeur brute :
  à dire dans la page du composant.
- **Colonne kanban, carte de ticket, pastille de statut, badge de priorité en
  dégradé** — construits ici avec `Card`, `Badge` et les couleurs sémantiques
  (`success`, `warning`, `info`, `glory`, `destructive`, `chart-*`) ; Brand Assets n'a
  pas encore d'équivalent.
