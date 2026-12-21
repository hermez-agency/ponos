# Les blocages de décembre 2026, et la question à poser avant une session

Relevé du 21/12/2026 sur `ponos.db` (table `history`, du 1er au 21 décembre), PON-819.

## Les chiffres

319 tickets sont passés, **80 ont été bloqués ou ont échoué au moins une fois**.

Les codes enregistrés (un ticket peut en avoir plusieurs) ne disent pas la cause : la moitié
sont `session.question`, un code qui couvre aussi bien un navigateur éteint qu'un prix à
choisir.

| Code | Occurrences | Tickets |
| --- | --- | --- |
| `session.question` | 86 | 51 |
| `access.credentials` | 24 | 14 |
| `merge.checks-failed` | 12 | 11 |
| `publish.failed` | 11 | 8 |
| `session.no-commit` | 10 | 6 |
| `worktree.residue` | 8 | 1 |
| `session.killed` | 4 | 4 |
| `access.sudo`, `merge.conflict-decision`, `ticket.after-cancelled` | 3 | 3 |

Classement par cause réelle, **fait à la main** à partir de la question posée sur chaque
ticket, une seule cause par ticket (la première, ou celle qui l'a le plus retenu) :

| Cause | Tickets | Dont |
| --- | --- | --- |
| Accès | 30 | npm (2FA, trusted publisher, jeton) 13 · extension Chrome non connectée 12 · autres 5 (mot de passe à créer, comptes à connecter, clé Brevo, `sudo`, MCP de production) |
| Accord ou choix attendu | 14 | |
| CI rouge | 9 | |
| Information absente du ticket (texte, photos, maquette, quantités) | 8 | |
| Livraison attendue d'un autre ticket (version non publiée) | 8 | |
| Panne ou service tiers | 8 | suggestions ou quota LinkedIn 4 · session tuée à 90 min 3 · worktree 1 |
| Rien à faire | 2 | |
| Conflit | 1 | |

L'hypothèse du ticket se vérifie à moitié : les publications npm et les récurrences LinkedIn
pèsent lourd, mais elles attendent surtout un **accès**, pas un accord. Sur 16 tickets
LinkedIn bloqués, 10 l'étaient par l'extension non connectée, 4 par LinkedIn lui-même, 2 par
un accord.

## Ce que la vérification des accès aurait évité

**En décembre, presque rien**, et il faut le savoir avant d'en attendre un gain.

- npm : `npm whoami` voit un jeton absent ou refusé, pas la demande d'un code à usage unique
  ni un trusted publisher manquant, qui ont fait l'essentiel des 13 tickets. Deux tickets
  parlaient d'un jeton expiré, celui d'un secret GitHub Actions, que la machine ne lit pas.
- Extension Claude in Chrome : rien sur la machine ne dit si elle répond. Une session peut
  lancer Chrome elle-même, donc un Chrome fermé n'est pas une raison de bloquer.

La vérification (`access.py`) sert pour la suite : un jeton qui expire, une clé non accordée
à un projet, une machine neuve.

## Demander l'accord sans payer une session

Sur les 14 tickets « accord ou choix », les premières sessions ont coûté 18,9 $. Mais dans 10
d'entre eux **la question naît du travail** : des commentaires à rédiger, des fiches à
préparer, des directions à dessiner, des prix à relever. La poser avant, c'est demander
d'approuver ce qui n'existe pas.

4 auraient pu être posées d'avance (moyen de paiement, passage en production d'un paiement,
enregistrement DNS, changement de charte). Leurs premières sessions ont duré 12 à 20 s et
coûté **0,94 $ en tout**.

Pistes :

1. **Une ligne `Accord requis : <question>`** dans le corps du ticket ou de la récurrence. Le
   runner pose la question en oui/non avant tout lancement, comme il bloque pour un accès.
   Seul un oui net lance le ticket ; la question et la réponse vont au prompt avec la
   discussion. Un accord déjà écrit sur le ticket n'est pas redemandé, et la ligne ne
   remplace aucune des règles de permission de la session. Coût : zéro session ; travail :
   une petite fonctionnalité, à côté de `access.py`.
2. « Plan d'abord » : ne convient pas, c'est une session.
3. Deviner l'accord d'après le titre ou le type : à écarter, un faux négatif laisserait
   croire qu'il a été demandé.

**Recommandation : ne pas la construire pour l'instant.** Le gain mesuré est d'environ 1 $
sur trois semaines. La piste 1 vaudra la peine si une récurrence se met à commencer chaque
fois par la même question.
