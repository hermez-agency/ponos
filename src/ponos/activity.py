"""Le journal des activités : ce qui s'est passé dans Ponos, du plus récent au plus ancien.

Rien n'est écrit pour lui, sauf un changement de statut (`ticket_moves`, que
`tickets.update` remplit) : le reste est lu là où il était déjà gardé — les
tickets et leurs commentaires, les sessions (`runs`), l'historique des issues
(`history`), les occurrences des récurrences, les idées, le journal du coffre.
Chaque source devient des événements de même forme, que `events` fusionne et
trie ; l'API les pagine, la console les dessine.

**Une phrase, la console la compose.** Un événement dit ce qui s'est passé —
`type`, `actor`, quelques faits dans `detail` — et la page en fait une phrase
dans la langue de celui qui la lit : une phrase écrite ici serait figée dans
celle du serveur.

**Jamais une valeur du coffre.** Le coffre n'entre que par `vault_store.events`,
qui ne rend que le nom d'une entrée, l'action et qui l'a faite ; ni sa valeur,
ni son adresse, ni le détail que le journal du coffre garde pour lui. Et
l'événement n'est lu qu'à travers `vault.masked`, comme toute réponse de l'API.

**Ce que l'historique ne sait pas.** Une pull request fermée sans fusion n'est
écrite nulle part : elle n'a donc pas d'événement. Le changement de statut
d'avant `ticket_moves` non plus, et celui d'un « On » se lit comme celui du
runner.
"""

from __future__ import annotations

import json
import sqlite3
from typing import Any

from . import db, vault_store

# Chaque type d'événement, dans l'ordre où le filtre les propose.
TYPES = (
    "ticket.created",
    "ticket.status",
    "session.started",
    "session.done",
    "session.blocked",
    "session.failed",
    "pr.opened",
    "pr.merged",
    "validation.auto",
    "comment.added",
    "schedule.fired",
    "idea.proposed",
    "vault.created",
    "vault.replaced",
    "vault.revoked",
)

PAGE = 30
MAX_PAGE = 100
# How many lines of the vault's journal are read: more than anybody scrolls to.
VAULT_LINES = 1000
# Ce qu'une raison d'arrêt est coupée à : un événement tient en une ligne.
REASON = 160

# Une ligne de `runs` ou de `history` garde l'id du ticket tel que le tableau
# le donnait ; un ticket, lui, est écrit sans tirets (`tickets._key`).
_KEY = "REPLACE({}, '-', '')"

_BY_TICKET = """
    LEFT JOIN tickets AS t ON t.id = {key}
""".format

# Un déplacement fait depuis la console a son audit : c'est lui qui dit qui.
# Le plus proche se cherche par un MIN dans le WHERE, pas par un ORDER BY : un
# ORDER BY qui cite `m.at` dans cette union, SQLite 3.45 (celui d'Ubuntu 24.04)
# ne le résout plus — « no such column: m.at ».
_GAP = "ABS(strftime('%s', {}.at) - strftime('%s', m.at))".format
_MOVER = f"""
    COALESCE((
        SELECT a.who FROM audit AS a
        WHERE a.ticket = m.ticket AND a.action = 'moved' AND a.who != ''
          AND {_GAP("a")} <= 120
          AND {_GAP("a")} = (
              SELECT MIN({_GAP("b")}) FROM audit AS b
              WHERE b.ticket = m.ticket AND b.action = 'moved' AND b.who != ''
          )
        ORDER BY a.id LIMIT 1
    ), 'runner')
"""

_SOURCES = (
    # Un ticket créé : à la main (l'audit dit qui), par une récurrence, par une idée.
    f"""
    SELECT 'ticket:' || t.id AS id, t.created_at AS at, 'ticket.created' AS type,
           t.id AS ticket, t.title AS title, t.project AS project,
           COALESCE((SELECT a.who FROM audit AS a
                     WHERE a.ticket = t.id AND a.action = 'created' ORDER BY a.id LIMIT 1), '') AS actor,
           json_object('origin', CASE
               WHEN EXISTS (SELECT 1 FROM occurrences AS o WHERE {_KEY.format("o.ticket")} = t.id)
                   THEN 'schedule'
               WHEN EXISTS (SELECT 1 FROM ideas AS i WHERE {_KEY.format("i.ticket")} = t.id)
                   THEN 'idea'
               ELSE 'manual' END) AS detail
    FROM tickets AS t
    """,
    # Un changement de statut.
    f"""
    SELECT 'move:' || m.id, m.at, 'ticket.status', m.ticket, t.title, t.project,
           {_MOVER}, json_object('from', m.old, 'to', m.new)
    FROM ticket_moves AS m JOIN tickets AS t ON t.id = m.ticket
    """,
    # Une session lancée.
    f"""
    SELECT 'run:' || r.id || ':start', r.started_at, 'session.started',
           {_KEY.format("r.ticket")}, COALESCE(t.title, r.title), COALESCE(t.project, ''),
           'runner', json_object('kind', r.kind, 'agent', r.agent)
    FROM runs AS r {_BY_TICKET(key=_KEY.format("r.ticket"))}
    """,
    # Une session terminée : fini, bloqué ou échoué, avec sa durée, son coût, sa raison.
    f"""
    SELECT 'run:' || r.id || ':end', r.ended_at,
           CASE r.status WHEN 'blocked' THEN 'session.blocked' WHEN 'failed' THEN 'session.failed'
                         ELSE 'session.done' END,
           {_KEY.format("r.ticket")}, COALESCE(t.title, r.title), COALESCE(t.project, ''),
           'runner',
           json_object('seconds', ROUND((julianday(r.ended_at) - julianday(r.started_at)) * 86400),
                       'cost', r.cost_usd,
                       'reason', CASE WHEN r.status IN ('blocked', 'failed')
                                      THEN substr(r.reason, 1, {REASON}) ELSE '' END)
    FROM runs AS r {_BY_TICKET(key=_KEY.format("r.ticket"))}
    WHERE r.ended_at IS NOT NULL AND r.status IN ('done', 'blocked', 'failed')
    """,
    # Une pull request ouverte, ou fusionnée dans la foulée de la session.
    f"""
    SELECT 'history:' || h.id || ':pr', h.at,
           CASE WHEN json_extract(h.entry, '$.merged') IS NOT NULL THEN 'pr.merged'
                ELSE 'pr.opened' END,
           {_KEY.format("h.ticket")}, COALESCE(t.title, json_extract(h.entry, '$.ticket'), ''),
           COALESCE(t.project, ''), 'runner',
           json_object('url', COALESCE(json_extract(h.entry, '$.merged'),
                                       json_extract(h.entry, '$.pull_request'), ''))
    FROM history AS h {_BY_TICKET(key=_KEY.format("h.ticket"))}
    WHERE h.status = 'done' AND json_valid(h.entry)
      AND (json_extract(h.entry, '$.pull_request') IS NOT NULL
           OR json_extract(h.entry, '$.merged') IS NOT NULL)
    """,
    # Une pull request validée sans attendre la personne : « Force validated ».
    f"""
    SELECT 'history:' || h.id || ':auto', h.at, 'validation.auto',
           {_KEY.format("h.ticket")}, COALESCE(t.title, json_extract(h.entry, '$.ticket'), ''),
           COALESCE(t.project, ''), 'runner',
           json_object('forced', json_extract(h.entry, '$.forced'))
    FROM history AS h {_BY_TICKET(key=_KEY.format("h.ticket"))}
    WHERE h.status = 'done' AND json_valid(h.entry)
      AND json_extract(h.entry, '$.forced') IS NOT NULL
    """,
    # Un commentaire : qui l'a écrit, jamais ce qu'il dit.
    """
    SELECT 'comment:' || c.id, c.at, 'comment.added', c.ticket, t.title, t.project,
           c.author, '{}'
    FROM ticket_comments AS c JOIN tickets AS t ON t.id = c.ticket
    """,
    # Une récurrence déclenchée : celles qui n'ont fait aucun ticket n'ont rien à dire.
    f"""
    SELECT 'occurrence:' || o.id, o.at, 'schedule.fired', {_KEY.format("o.ticket")},
           COALESCE(t.title, o.title), COALESCE(t.project, ''), 'schedule', '{{}}'
    FROM occurrences AS o {_BY_TICKET(key=_KEY.format("o.ticket"))}
    WHERE o.ticket != ''
    """,
    # Une idée proposée.
    """
    SELECT 'idea:' || i.id, i.created_at, 'idea.proposed', '', i.title, i.project, 'ponos',
           json_object('idea', i.id, 'kind', i.kind)
    FROM ideas AS i WHERE i.created_at != ''
    """,
)

_EVERY = " UNION ALL ".join(f"SELECT * FROM ({source})" for source in _SOURCES)


def _numbers(connection: sqlite3.Connection, found: list[dict[str, Any]]) -> None:
    """The public id (`PON-12`) of each event's ticket, in one read."""
    wanted = sorted({str(event["ticket"]) for event in found if event["ticket"]})
    named: dict[str, str] = {}
    for start in range(0, len(wanted), 500):
        part = wanted[start : start + 500]
        marks = ", ".join("?" for _ in part)
        for row in connection.execute(
            f"SELECT id, prefix, number FROM tickets WHERE id IN ({marks})", part
        ):
            named[row[0]] = f"{row[1]}-{row[2]}" if row[2] else ""
    for event in found:
        event["public_id"] = named.get(str(event["ticket"]), "")


def _detail(raw: object) -> dict[str, Any]:
    try:
        said = json.loads(str(raw or "{}"))
    except json.JSONDecodeError:
        return {}
    return said if isinstance(said, dict) else {}


def _row(row: sqlite3.Row | tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": row[0],
        "at": row[1],
        "type": row[2],
        "ticket": row[3] or "",
        "title": row[4] or "",
        "project": row[5] or "",
        "actor": row[6] or "",
        "detail": _detail(row[7]),
    }


def _from_database(
    *, project: str, types: set[str], since: str, until: str, wanted: int
) -> tuple[list[dict[str, Any]], int]:
    clauses: list[str] = []
    values: list[Any] = []
    if project:
        clauses.append("project = ?")
        values.append(project)
    if types:
        clauses.append(f"type IN ({', '.join('?' for _ in types)})")
        values.extend(sorted(types))
    if since:
        clauses.append("at >= ?")
        values.append(since)
    if until:
        clauses.append("at < ?")
        values.append(until)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            f"SELECT * FROM ({_EVERY}) {where} ORDER BY at DESC, id DESC LIMIT ?",
            (*values, wanted),
        ).fetchall()
        found = [_row(row) for row in rows]
        _numbers(connection, found)
        total = connection.execute(f"SELECT count(*) FROM ({_EVERY}) {where}", values).fetchone()[0]
    return found, int(total)


def _from_vault(*, types: set[str], since: str, until: str, wanted: int) -> list[dict[str, Any]]:
    if not types & {"vault.created", "vault.replaced", "vault.revoked"} and types:
        return []
    found = []
    try:
        lines = vault_store.events(wanted)
    except (vault_store.VaultStoreError, sqlite3.Error, OSError):
        # A vault that will not open is not a journal that will not show.
        return []
    for line in lines:
        kind = f"vault.{line['action']}"
        if (types and kind not in types) or (since and line["at"] < since):
            continue
        if until and line["at"] >= until:
            continue
        found.append(
            {
                "id": f"vault:{line['id']}",
                "at": line["at"],
                "type": kind,
                "ticket": "",
                "public_id": "",
                "title": "",
                "project": "",
                "actor": line["by"],
                "detail": {"name": line["name"]},
            }
        )
    return found


def events(
    *,
    project: str = "",
    types: list[str] | None = None,
    since: str = "",
    until: str = "",
    page: int = 1,
    per_page: int = PAGE,
) -> dict[str, Any]:
    """One page of the journal, the most recent first.

    `since` (included) and `until` (excluded) are ISO moments in UTC, the form
    every `at` is written in. A type nobody knows keeps nothing rather than
    everything. Each source gives its own `page * per_page` latest events, which
    is enough to know the page whatever the others hold.
    """
    per_page = max(1, min(per_page, MAX_PAGE))
    page = max(1, page)
    asked = {kind for kind in types or [] if kind}
    known = asked & set(TYPES)
    if asked and not known:
        return {"events": [], "total": 0, "page": page, "per_page": per_page}
    wanted = page * per_page
    found, total = _from_database(
        project=project, types=known, since=since, until=until, wanted=wanted
    )
    if not project:
        # The vault's lines are few: all of them are read, so that they are counted.
        said = _from_vault(types=known, since=since, until=until, wanted=VAULT_LINES)
        found += said[:wanted]
        total += len(said)
    found.sort(key=lambda event: (event["at"], str(event["id"])), reverse=True)
    start = (page - 1) * per_page
    return {
        "events": found[start : start + per_page],
        "total": total,
        "page": page,
        "per_page": per_page,
    }
