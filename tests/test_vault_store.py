"""`vault_store.py`: Ponos's own vault — sealed entry by entry, given by name, masked everywhere."""

from __future__ import annotations

import http.client
import io
import json
import os
import re
import socket
import sqlite3
import sys
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any

import httpx
from support import (
    FRONTEND,
    _bare_runner,
    _board,
    _config,
    _http_answering,
    _ideas_api,
    _tools,
    case,
)

from ponos import config as C
from ponos import health, ledger, pages, prompt, push, session, store, tickets, vault, vault_store
from ponos.channels import request as channel_request

if TYPE_CHECKING:
    from ponos.web import api as web_api
    from ponos.web import app as web_app

SECRET = "sk_live_0123456789abcdef"


def _job(project: str, ticket: str = "t-1") -> Any:
    return type(
        "J",
        (),
        {
            "project": type("P", (), {"name": project, "page_id": ""})(),
            "ticket": type("T", (), {"id": ticket})(),
        },
    )()


def _refused(call: Any, *args: Any, **kwargs: Any) -> str:
    try:
        call(*args, **kwargs)
    except (vault.VaultError, ValueError, LookupError) as error:
        return str(error)
    raise AssertionError(f"{call.__name__}{args} should have been refused")


# -- the file ------------------------------------------------------------------


@case
def the_vault_keeps_no_value_in_clear_and_refuses_a_value_moved_or_edited(
    vault_home: Path,
) -> None:
    made = vault_store.create("MA_CLE", "token", {"value": SECRET}, ["Leadz"], by="Salva")
    vault_store.create(
        "LEADZ", "login", {"user": "salva@hermez.dev", "password": "hunter2-hunter2"}, ["Leadz"]
    )
    vault_store.create("CERT", "note", {"value": "-----BEGIN-----\nabcdef\n-----END-----\n"}, [])
    assert made["print"] == "…cdef" and made["variables"] == ["MA_CLE"]
    assert "value" not in json.dumps(vault_store.listing()), "nothing lists a value"
    assert SECRET not in json.dumps(vault_store.listing())
    held = vault_store.path().read_bytes()
    for value in (SECRET, "hunter2-hunter2", "salva@hermez.dev", "BEGIN"):
        assert value.encode() not in held, value
    assert vault_store.mode_of(vault_store.path()) == 0o600
    key = vault_store.key_path()
    assert vault_store.mode_of(key) == 0o600
    assert not key.is_relative_to(vault_store.path().parent), "never beside the data"
    assert vault_store.whereabouts() == {"source": "file", "where": str(key)}
    assert vault_store.fingerprint("short-value") == "", "nothing under twelve characters"
    assert vault_store.read("MA_CLE") == SECRET
    assert vault_store.read("LEADZ_USER") == "salva@hermez.dev"
    assert vault_store.read("LEADZ_PASSWORD") == "hunter2-hunter2"

    connection = sqlite3.connect(vault_store.path())
    # A sealed value moved onto another entry: its associated data is not this one's.
    connection.execute(
        "UPDATE entries SET nonce = (SELECT nonce FROM entries WHERE name = 'MA_CLE'), "
        "sealed = (SELECT sealed FROM entries WHERE name = 'MA_CLE') WHERE name = 'CERT'"
    )
    # A project added by hand: who may read it is sealed with it.
    connection.execute(
        "UPDATE entries SET projects = '[\"Leadz\", \"Ponos\"]' WHERE name = 'LEADZ'"
    )
    connection.commit()
    assert "changed, or moved" in _refused(vault_store.read, "CERT")
    assert "changed, or moved" in _refused(vault_store.read, "LEADZ_USER")
    # And a byte of a sealed value changed: GCM's tag.
    sealed = bytearray(
        connection.execute("SELECT sealed FROM entries WHERE name = 'MA_CLE'").fetchone()[0]
    )
    sealed[0] ^= 1
    connection.execute("UPDATE entries SET sealed = ? WHERE name = 'MA_CLE'", (bytes(sealed),))
    connection.commit()
    connection.close()
    assert "changed, or moved" in _refused(vault_store.read, "MA_CLE")
    found = vault.read({"MA_CLE": "ponos:MA_CLE"}, "env")
    assert found.values == {} and "MA_CLE (ponos:" in found.missing[0], found.missing


@case
def any_entry_may_say_its_site_and_only_an_http_address_is_kept(vault_home: Path) -> None:
    token = vault_store.create(
        "OPENROUTER", "token", {"value": SECRET}, ["Leadz"], url="https://openrouter.ai/keys"
    )
    assert token["url"] == "https://openrouter.ai/keys"
    assert token["url_variable"] == "OPENROUTER_URL" and token["variables"] == ["OPENROUTER"]
    note = vault_store.create(
        "CERT", "note", {"value": "a" * 12}, [], url="board.invalid/my-integrations"
    )
    assert note["url"] == "https://board.invalid/my-integrations", "a bare host is https"
    assert vault_store.create("BARE", "token", {"value": "b" * 12}, [])["url_variable"] == ""
    assert vault_store.change("BARE", url="localhost:8080/x")["url"] == "https://localhost:8080/x"
    assert (
        vault_store.change("BARE", url="HTTP://Dokploy.example")["url"] == "HTTP://Dokploy.example"
    )
    for wrong in (
        "javascript:alert(1)",
        "ftp://files.example",
        "file:///etc/passwd",
        "https://",
        "https://exa mple.com",
        "https://example.com:port",
        "https://" + "a" * 500 + ".com",
    ):
        try:
            vault_store.change("BARE", url=wrong)
        except vault_store.Refused as error:
            assert error.field == "url" and "is not the address of a site" in str(error), error
        else:
            raise AssertionError(f"{wrong!r} should have been refused")
    assert vault_store.listing()[0]["url"] == "HTTP://Dokploy.example", (
        "a refused one changes nothing"
    )
    # The address is no secret: in clear in the file, beside the name.
    assert b"https://openrouter.ai/keys" in vault_store.path().read_bytes()


@case
def an_entrys_address_is_no_other_entrys_variable(vault_home: Path) -> None:
    vault_store.create("DOKPLOY", "login", {"user": "u" * 8, "password": "p" * 8}, [])
    # DOKPLOY_URL is the login's address, even before it has one.
    assert "already given by the entry DOKPLOY" in _refused(
        vault_store.create, "DOKPLOY_URL", "token", {"value": SECRET}, []
    )
    vault_store.create("SITE_URL", "token", {"value": SECRET}, [])
    assert "already given by the entry SITE_URL" in _refused(
        vault_store.create, "SITE", "token", {"value": SECRET}, []
    )
    # A name whose address would be the runner's own.
    assert "ANTHROPIC_BASE_URL is Ponos's own" in _refused(
        vault_store.create, "ANTHROPIC_BASE", "token", {"value": SECRET}, []
    )


@case
def an_address_changed_by_hand_opens_nothing_and_its_changes_are_in_the_journal(
    vault_home: Path,
) -> None:
    made = vault_store.create(
        "BREVO",
        "login",
        {"user": "ada@hermez.dev", "password": "hunter2-hunter2"},
        ["Brevo"],
        url="https://app.brevo.com/login",
        by="Salva",
    )
    vault_store.change("BREVO", url="https://app.brevo.com/account", by="Salva")
    vault_store.change("BREVO", url="https://app.brevo.com/account", description="Brevo")
    vault_store.change("BREVO", url="", by="Ada")
    moments = [
        (moment["action"], moment["detail"], moment["by"])
        for moment in vault_store.history(made["id"])
    ]
    assert moments == [
        ("url", "", "Ada"),
        ("described", "", ""),
        ("url", "https://app.brevo.com/account", "Salva"),
        ("created", "", "Salva"),
    ], moments
    vault_store.change("BREVO", url="https://app.brevo.com/login")
    assert vault_store.read("BREVO_PASSWORD") == "hunter2-hunter2"
    assert vault_store.addresses("Brevo") == {"BREVO_URL": "https://app.brevo.com/login"}
    # Somebody with the file alone sends the login to a site of their own.
    connection = sqlite3.connect(vault_store.path())
    connection.execute("UPDATE entries SET url = 'https://brevo.evil.io' WHERE name = 'BREVO'")
    connection.commit()
    connection.close()
    assert "changed, or moved" in _refused(vault_store.read, "BREVO_PASSWORD")
    assert vault_store.addresses("Brevo") == {}, "an address that does not open is not given"


@case
def a_vault_sealed_before_the_addresses_is_sealed_again_with_them_once(vault_home: Path) -> None:
    vault_store.create("MA_CLE", "token", {"value": SECRET}, ["Leadz"], url="https://a.example")
    vault_store.create("PLAIN", "token", {"value": SECRET + "-2"}, ["Leadz"])
    raw = vault_store.decoded(vault_store.key_path().read_text())
    # As the vault of the day before was sealed: without the address, and its check.
    connection = sqlite3.connect(vault_store.path())
    connection.row_factory = sqlite3.Row
    for row in connection.execute("SELECT * FROM entries").fetchall():
        plain = vault_store._open(raw, row["nonce"], row["sealed"], vault_store._bound(row))
        nonce, sealed = vault_store._seal(
            raw,
            plain,
            vault_store._associated_before(
                row["id"], row["name"], row["kind"], json.loads(row["projects"])
            ),
        )
        connection.execute(
            "UPDATE entries SET nonce = ?, sealed = ? WHERE id = ?", (nonce, sealed, row["id"])
        )
    nonce, sealed = vault_store._seal(raw, vault_store._CHECK, b"check")
    connection.execute("UPDATE meta SET nonce = ?, sealed = ? WHERE key = 'check'", (nonce, sealed))
    connection.commit()
    assert vault_store.read("MA_CLE") == SECRET and vault_store.read("PLAIN") == SECRET + "-2"
    for row in connection.execute("SELECT * FROM entries").fetchall():
        vault_store._open(raw, row["nonce"], row["sealed"], vault_store._bound(row))
    check = connection.execute("SELECT nonce, sealed FROM meta WHERE key = 'check'").fetchone()
    assert "changed, or moved" in _refused(
        vault_store._open, raw, check["nonce"], check["sealed"], b"check"
    ), "sealed again once, and never read the old way again"
    # From then on, an address changed by hand is refused.
    connection.execute("UPDATE entries SET url = 'https://b.example' WHERE name = 'MA_CLE'")
    connection.commit()
    connection.close()
    assert "changed, or moved" in _refused(vault_store.read, "MA_CLE")


@case
def a_rotation_seals_everything_again_and_the_old_key_opens_nothing(vault_home: Path) -> None:
    for index in range(3):
        vault_store.create(f"KEY_{index}", "token", {"value": f"{SECRET}-{index}"}, ["Leadz"])
    before = vault_store.key_path().read_text()
    old = vault_store.decoded(before)
    count, fresh = vault_store.rotate()
    assert count == 3 and fresh.source == "file" and fresh.raw != old
    assert vault_store.key_path().read_text() != before
    assert not vault_store.key_path().with_name("vault.key.pending").exists()
    connection = sqlite3.connect(vault_store.path())
    connection.row_factory = sqlite3.Row
    rows = connection.execute("SELECT * FROM entries").fetchall()
    for row in rows:
        associated = vault_store._associated(
            row["id"], row["name"], row["kind"], json.loads(row["projects"])
        )
        assert "changed, or moved" in _refused(
            vault_store._open, old, row["nonce"], row["sealed"], associated
        )
    assert [vault_store.read(f"KEY_{index}") for index in range(3)] == [
        f"{SECRET}-{index}" for index in range(3)
    ]
    # A rotation cut short after the vault was rewritten: the pending key opens it.
    kept = vault_store.key_path().read_text()
    vault_store._file_write(vault_store.key_path().with_name("vault.key.pending"), fresh.raw)
    vault_store._file_write(vault_store.key_path(), old)
    assert vault_store.read("KEY_0") == f"{SECRET}-0"
    assert vault_store.key_path().read_text() == kept, "and is kept in the old one's place"
    # A key that opens nothing is said, never replaced by a new one.
    vault_store._file_write(vault_store.key_path(), b"\x00" * 32)
    assert "does not open this vault" in vault_store.problem()
    vault_store.key_path().unlink()
    assert "key is missing" in vault_store.problem()


@case
def the_key_is_looked_for_in_the_keyring_then_the_environment_then_a_file(
    vault_home: Path,
) -> None:
    store = vault_home.parent / "keyring.json"
    fake = (
        "import json\n"
        f"store = {str(store)!r}\n"
        "held = json.load(open(store)) if os.path.exists(store) else {}\n"
        "words = sys.argv[1:]\n"
        "if words[0] == 'store':\n"
        "    held[' '.join(words[2:])] = sys.stdin.read()\n"
        "    json.dump(held, open(store, 'w'))\n"
        "elif words[0] == 'lookup':\n"
        "    if ' '.join(words[1:]) not in held: sys.exit(1)\n"
        "    print(held[' '.join(words[1:])], end='')\n"
        "elif words[0] == 'clear':\n"
        "    held.pop(' '.join(words[1:]), None); json.dump(held, open(store, 'w'))\n"
    )
    usable = vault_store.keyring_usable
    with _tools({"secret-tool": fake}):
        vault_store.keyring_usable = lambda: True
        try:
            vault_store.create("FROM_KEYRING", "token", {"value": SECRET}, ["Leadz"])
            assert vault_store.whereabouts()["source"] == "keyring"
            assert not vault_store.key_path().exists(), "no file when the keyring answers"
            assert SECRET.encode() not in store.read_bytes()
            count, _ = vault_store.rotate()
            assert count == 1 and vault_store.read("FROM_KEYRING") == SECRET
            assert list(json.loads(store.read_text())) == ["service ponos-vault key master"]
        finally:
            vault_store.keyring_usable = usable
    vault_store.path().unlink()
    # No keyring: the environment, then the file.
    os.environ[C.VAULT_KEY_ENV] = vault_store._encoded(os.urandom(32))
    vault_store.create("FROM_ENV", "token", {"value": SECRET}, ["Leadz"])
    assert vault_store.whereabouts() == {
        "source": "env",
        "where": f"the {C.VAULT_KEY_ENV} environment variable",
    }
    assert not vault_store.key_path().exists()
    count, given = vault_store.rotate()
    assert count == 1 and given.source == "env", "handed back, to be set again"
    os.environ[C.VAULT_KEY_ENV] = vault_store.encoded(given)
    assert vault_store.read("FROM_ENV") == SECRET
    os.environ[C.VAULT_KEY_ENV] = "not a key"
    assert "32 bytes" in vault_store.problem()
    del os.environ[C.VAULT_KEY_ENV]
    assert "key is missing" in vault_store.problem(), "never a new key for an old vault"
    assert C.VAULT_KEY_ENV not in session.inheritable({C.VAULT_KEY_ENV: "x", "HOME": "/h"})


@case
def an_entry_is_named_like_a_variable_and_never_like_the_runners_own(vault_home: Path) -> None:
    good = {"value": SECRET}
    for name, why in (
        ("  -- ", "Give the entry a name"),
        ("ANTHROPIC_API_KEY", "is Ponos's own"),
        ("anthropic-api-key", "ANTHROPIC_API_KEY is Ponos's own"),
        ("PONOS_WEB_TOKEN", "is Ponos's own"),
        ("PONOS_ANYTHING", "is Ponos's own"),
        (C.VAULT_KEY_ENV, "is Ponos's own"),
    ):
        assert why in _refused(vault_store.create, name, "token", good, ["Leadz"]), name
    assert "needs at least 6 characters" in _refused(
        vault_store.create, "TINY", "token", {"value": "abc"}, []
    )
    assert "is not a date" in _refused(
        vault_store.create, "WHEN", "token", good, [], expires="soon"
    )
    assert "is one of" in _refused(vault_store.create, "WHAT", "secret", good, [])
    vault_store.create("DOKPLOY", "login", {"user": "admin-user", "password": SECRET}, [])
    assert "already given by the entry DOKPLOY" in _refused(
        vault_store.create, "DOKPLOY_USER", "token", good, []
    )
    assert "is Ponos's own" in _refused(
        vault_store.create, "PONOS", "login", {"user": "x" * 8, "password": SECRET}, []
    )
    # A value replaced, its projects changed, each said in the journal, never with a value.
    entry = vault_store.listing()[0]
    vault_store.change(entry["id"], values={"user": "admin-user", "password": SECRET + "!"})
    vault_store.change(entry["id"], projects=["Ponos", "Leadz"], by="Salva")
    assert vault_store.read("DOKPLOY_PASSWORD") == SECRET + "!"
    assert vault_store.listing()[0]["projects"] == ["Leadz", "Ponos"]
    moments = vault_store.history(entry["id"])
    assert [moment["action"] for moment in moments] == ["projects", "replaced", "created"]
    assert SECRET not in json.dumps(moments)
    vault_store.revoke(entry["id"])
    assert vault_store.listing() == [] and "no such entry" in _refused(
        vault_store.history, entry["id"]
    )
    assert vault_store.read("DOKPLOY_PASSWORD") == "", "and nothing reads it any more"


@case
def a_name_typed_as_said_is_made_a_variable_rather_than_refused(vault_home: Path) -> None:
    for typed, made in (
        ("umami login", "UMAMI_LOGIN"),
        ("umami-prod", "UMAMI_PROD"),
        ("Umämi", "UMAMI"),
        ("  api.key -- v2  ", "API_KEY_V2"),
        ("a__b", "A_B"),
        ("2fa", "_2FA"),
        ("---", ""),
    ):
        assert vault_store.normalized(typed) == made, (typed, vault_store.normalized(typed))
    entry = vault_store.create("umami login", "token", {"value": SECRET}, [])
    assert entry["name"] == "UMAMI_LOGIN" and entry["variables"] == ["UMAMI_LOGIN"]
    assert vault_store.read("UMAMI_LOGIN") == SECRET
    # Taken once made a variable: `Umami-Login` is the same name.
    try:
        vault_store.create("Umami-Login", "token", {"value": SECRET}, [])
    except vault_store.Refused as error:
        assert error.field == "name", error.field
        assert str(error) == (
            "This name is already given by the entry UMAMI_LOGIN: choose another one."
        ), str(error)
    else:
        raise AssertionError("a name already given should have been refused")


@case
def a_logins_user_may_be_short_and_its_password_may_not(vault_home: Path) -> None:
    """The Umami case: `admin` is no secret, and the entry is kept at the first try."""
    try:
        vault_store.create("UMAMI", "login", {"user": "admin", "password": "abc"}, [])
    except vault_store.Refused as error:
        assert error.field == "password", error.field
        assert str(error).startswith("The password needs at least 6 characters"), error
    else:
        raise AssertionError("a password of three characters should have been refused")
    try:
        vault_store.create("UMAMI", "login", {"user": " ", "password": SECRET}, [])
    except vault_store.Refused as error:
        assert error.field == "user", error.field
    else:
        raise AssertionError("a login without a user should have been refused")
    made = vault_store.create(
        "UMAMI", "login", {"user": "admin", "password": SECRET}, ["Leadz"], url="umami.example"
    )
    assert made["variables"] == ["UMAMI_USER", "UMAMI_PASSWORD"]
    assert made["url_variable"] == "UMAMI_URL"
    # Given to a session however short, and never masked: `admin` is a word too.
    read = vault.read(vault_store.granted("Leadz"), "env")
    assert read.values == {"UMAMI_USER": "admin", "UMAMI_PASSWORD": SECRET}, read
    assert read.missing == []
    assert vault.mask(f"admin signed in with {SECRET}") == "admin signed in with ••••"
    # A short value under any other provider is still left out.
    os.environ["SHORT_ONE_USER"] = "abc"
    try:
        short = vault.read({"SHORT_ONE_USER": "env:SHORT_ONE_USER"}, "env")
    finally:
        del os.environ["SHORT_ONE_USER"]
    assert short.values == {} and "too short" in short.missing[0], short


@case
def the_vault_page_says_each_refusal_of_the_vault_in_its_own_words(vault_home: Path) -> None:
    """Every sentence an entry is refused with is one `vault-page.tsx` recognises.

    The page says them while the name is typed, and recognises the server's to
    say them in French (its `refusals([...])`): one reworded here and not there
    would be shown in English, under a field that said the old words.
    """
    page = (FRONTEND / "src/components/console/vault-page.tsx").read_text(encoding="utf-8")
    constants = dict(re.findall(r'^const ([A-Z_]+) =\s*"(.*)"$', page, re.MULTILINE))
    listed = re.search(r"refusals\(\[(.*?)\]\)", page, re.DOTALL)
    assert listed, "vault-page.tsx no longer recognises the vault's refusals"
    templates = [
        json.loads(item) if item.startswith('"') else constants[item]
        for item in (line.strip().rstrip(",") for line in listed.group(1).splitlines())
        if item
    ]
    patterns = [
        re.compile(
            "^"
            + "(.*?)".join(re.escape(part) for part in re.split(r"\{\{\w+\}\}", template))
            + "$",
            re.DOTALL,
        )
        for template in templates
    ]
    vault_store.create("TAKEN", "token", {"value": SECRET}, [])
    good = {"value": SECRET}
    refused = [
        _refused(vault_store.create, "--", "token", good, []),
        _refused(vault_store.create, "anthropic api key", "token", good, []),
        _refused(vault_store.create, "taken", "token", good, []),
        _refused(vault_store.create, "LOGIN", "login", {"user": "", "password": SECRET}, []),
        _refused(vault_store.create, "LOGIN", "login", {"user": "admin", "password": "abc"}, []),
        _refused(vault_store.create, "SHORT", "token", {"value": "abc"}, []),
        _refused(vault_store.create, "WHEN", "token", good, [], expires="soon"),
        _refused(vault_store.create, "WHERE", "token", good, [], url="ftp://files.example"),
        _refused(vault_store.create, "WHAT", "secret", good, []),
    ]
    for sentence in refused:
        assert any(pattern.match(sentence) for pattern in patterns), (
            f"vault-page.tsx does not know “{sentence}”"
        )


# -- a session -----------------------------------------------------------------


@case
def a_key_granted_to_leadz_reaches_a_leadz_session_and_no_other(vault_home: Path) -> None:
    """The first criterion: a key made for Leadz is in a Leadz session's environment only."""
    made = vault_store.create("MA_CLE", "token", {"value": SECRET}, ["Leadz"])
    runner = _bare_runner(None)
    runner.dry_run = False
    assert runner._secrets(_job("Ponos")) == {}, "nobody else's keys"
    assert runner._secrets(_job("leadz", "ticket-42")) == {"MA_CLE": SECRET}
    assert vault.mask(f"echo {SECRET}") == "echo ••••", "read is remembered, and masked"
    used = vault_store.listing()[0]
    assert (used["last_ticket"], used["last_project"]) == ("ticket-42", "leadz")
    assert vault_store.history(made["id"])[0]["action"] == "read"
    text = prompt.build(
        prompt.DEFAULT,
        project="Leadz",
        title="t",
        body="b",
        repo="r",
        branch="b",
        base="main",
        url="u",
        secrets=["MA_CLE"],
    )
    assert "`MA_CLE`" in text and SECRET not in text, "the name, never the value"
    # Its address, as <NAME>_URL beside it — unmasked, and named apart in the prompt.
    vault_store.change("MA_CLE", url="https://openrouter.ai/keys")
    job = _job("Leadz")
    assert runner._secrets(job) == {"MA_CLE": SECRET, "MA_CLE_URL": "https://openrouter.ai/keys"}
    assert job.addresses == ["MA_CLE_URL"]
    assert vault.mask("https://openrouter.ai/keys") == "https://openrouter.ai/keys"
    assert runner._secrets(_job("Ponos")) == {}, "nor the address of a key it was not granted"
    text = prompt.build(
        prompt.DEFAULT,
        project="Leadz",
        title="t",
        body="b",
        repo="r",
        branch="b",
        base="main",
        url="u",
        secrets=["MA_CLE"],
        addresses=["MA_CLE_URL"],
    )
    assert "in your environment: `MA_CLE`." in text and "`MA_CLE_URL`: an address" in text, text
    alone = prompt.held_secrets([], ["MA_CLE_URL"])
    assert alone.startswith("# Secrets") and "slips out" not in alone
    # The console's chat is no ticket: it is given nothing of the vault.
    chat = (
        Path(__file__).resolve().parents[1] / "src" / "ponos" / "web" / "console.py"
    ).read_text()
    assert "vault_store" not in chat and "_secrets(" not in chat


@case
def a_key_for_every_project_reaches_each_one_and_the_file_cannot_widen_another(
    vault_home: Path,
) -> None:
    """Every project is `["*"]`: given to each, later ones and « Sans projet » too — sealed like a list."""
    every = vault_store.create("UMAMI_TOKEN", "token", {"value": SECRET}, ["Leadz", "*"])
    assert every["projects"] == [vault_store.EVERY], "every project swallows the names beside it"
    vault_store.create("TWO_ONLY", "token", {"value": SECRET + "-2"}, ["Leadz", "Opoil"])
    runner = _bare_runner(None)
    runner.dry_run = False
    for project in ("Leadz", "A project made afterwards", "Sans projet"):
        assert runner._secrets(_job(project))["UMAMI_TOKEN"] == SECRET, project
    assert set(runner._secrets(_job("opoil"))) == {"UMAMI_TOKEN", "TWO_ONLY"}
    assert set(runner._secrets(_job("Ponos"))) == {"UMAMI_TOKEN"}, "only the two chosen"
    assert vault_store.granted("") == {}, "no project asking, nothing given"
    vault_store.create(
        "SHOP", "login", {"user": "admin", "password": "hunter2-hunter2"}, ["*"], url="shop.example"
    )
    assert vault_store.logins("Ponos") == {"SHOP": "https://shop.example"}
    assert vault_store.addresses("Ponos") == {"SHOP_URL": "https://shop.example"}

    # To a list and back, each said in the journal like any change of projects.
    vault_store.change("UMAMI_TOKEN", projects=["Leadz"], by="Salva")
    assert "UMAMI_TOKEN" not in runner._secrets(_job("Ponos"))
    vault_store.change("UMAMI_TOKEN", projects=["*"], by="Salva")
    assert vault_store.read("UMAMI_TOKEN") == SECRET, "sealed again, and it opens"
    moments = vault_store.history(every["id"])
    assert [(m["action"], m["project"]) for m in moments if m["action"] == "projects"] == [
        ("projects", "*"),
        ("projects", "Leadz"),
    ]

    # Widened by hand in vault.db: every project is sealed with the value, as a list is.
    connection = sqlite3.connect(vault_store.path())
    connection.execute("UPDATE entries SET projects = '[\"*\"]' WHERE name = 'TWO_ONLY'")
    connection.commit()
    connection.close()
    assert "changed, or moved" in _refused(vault_store.read, "TWO_ONLY")
    assert "TWO_ONLY" not in runner._secrets(_job("Ponos")), "refused, not given"

    # A name that became the runner's own since is never given, to every project no more.
    reserved = C.reserved_variables
    C.reserved_variables = lambda: reserved() | {"UMAMI_TOKEN", "SHOP_URL"}
    try:
        assert "UMAMI_TOKEN" not in vault_store.granted("Leadz")
        assert "SHOP_URL" not in vault_store.addresses("Leadz")
    finally:
        C.reserved_variables = reserved


@case
def the_band_gives_an_entry_granted_to_nobody_to_every_project_once_confirmed(
    vault_home: Path,
) -> None:
    alone = vault_store.create("OPEN_ROUTER", "token", {"value": SECRET}, [])
    vault_store.create("ANTHROPIC_KEY", "token", {"value": SECRET}, [])
    vault_store.create("LISTED", "token", {"value": SECRET}, ["Leadz"])
    warned = next(check for check in health.settings._vault_store() if "no project" in check.said)
    assert warned.params == {"names": "ANTHROPIC_KEY, OPEN_ROUTER"}, "nothing moved unasked"
    assert warned.fix and warned.fix["action"] == "vault_every_project", warned.fix
    assert warned.fix["target"] == "ANTHROPIC_KEY,OPEN_ROUTER"
    try:
        health.fix(None, None, "vault_every_project", warned.fix["target"])  # type: ignore[arg-type]  # no board: the vault alone
    except PermissionError:
        pass
    else:
        raise AssertionError("a fix is made only once confirmed")
    # Given projects meanwhile: kept as they are, and LISTED, never named, is left alone.
    vault_store.change("ANTHROPIC_KEY", projects=["Ponos"])
    done = health.fix(
        None,  # type: ignore[arg-type]  # no board: the vault alone
        None,  # type: ignore[arg-type]  # nor a client
        "vault_every_project",
        warned.fix["target"] + ",LISTED",
        confirmed=True,
        by="salva",
    )
    assert done == "1 entry given to every project", done
    projects = {entry["name"]: entry["projects"] for entry in vault_store.listing()}
    assert projects == {"ANTHROPIC_KEY": ["Ponos"], "LISTED": ["Leadz"], "OPEN_ROUTER": ["*"]}
    assert vault_store.history(alone["id"])[0] == {
        **vault_store.history(alone["id"])[0],
        "action": "projects",
        "by": "salva",
        "project": "*",
    }
    assert not [check for check in health.settings._vault_store() if "no project" in check.said]


@case
def what_a_session_prints_of_a_vault_key_is_masked_everywhere(vault_home: Path) -> None:
    """`echo $MA_CLE` leaves `••••` in the transcript, the board, the console and the phone."""
    vault_store.create("MA_CLE", "token", {"value": SECRET}, ["Leadz"])
    runner = _bare_runner(None)
    runner.dry_run = False
    given = runner._secrets(_job("Leadz"))
    home = vault_home.parent / "session"
    home.mkdir()
    (home / "claude").write_text(
        "#!" + sys.executable + "\n"
        "import json, os, sys\n"
        "sys.stdin.read()\n"
        "said = 'echo: ' + os.environ['MA_CLE']\n"
        "sys.stderr.write(said + '\\n')\n"
        "print(json.dumps({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': said}]}}))\n"
        "print(json.dumps({'type': 'result', 'result': said + '\\nRESULT: ok — done', 'session_id': 's'}))\n"
    )
    (home / "claude").chmod(0o755)
    previous = os.environ["PATH"]
    os.environ["PATH"] = f"{home}{os.pathsep}{previous}"
    seen: list[dict[str, Any]] = []
    try:
        outcome = session.run(
            "go",
            cwd=home,
            log=home / "s.jsonl",
            timeout_minutes=1,
            environment=given,
            on_event=seen.append,
        )
    finally:
        os.environ["PATH"] = previous
    assert outcome.ok, outcome.error
    assert SECRET not in outcome.answer and f"echo: {vault.MASK}" in outcome.answer
    assert SECRET not in (home / "s.jsonl").read_text() and SECRET not in json.dumps(seen)
    assert (home / "s.err").read_text() == f"echo: {vault.MASK}\n"
    sent: list[bytes] = []

    def answered(request: httpx.Request) -> httpx.Response:
        sent.append(request.content)
        return httpx.Response(200, json={"ok": True, "result": {}})

    with _http_answering(answered):
        # Telegram and Slack: one door, `channels.request`.
        channel_request("https://api.telegram.org/botX/sendMessage", {"text": SECRET})
        channel_request("https://slack.com/api/chat.postMessage", {"text": f"done: {SECRET}"})
        # A push: what is encrypted for the phone.
        sealed: list[bytes] = []
        encrypt = push.encrypt

        def sealing(payload: bytes, *rest: Any, **named: Any) -> bytes:
            sealed.append(payload)
            return b"x"

        push.encrypt = sealing
        try:
            push.send(push.Subscription("https://push.example.test/x", "p", "a"), {"body": SECRET})
        finally:
            push.encrypt = encrypt
    assert len(sent) == 3 and all(SECRET.encode() not in body for body in sent), sent
    assert sealed and SECRET.encode() not in sealed[0] and vault.MASK.encode() in sealed[0], sealed
    # The comment on the ticket, in ponos.db.
    settings = _config("").board
    board = ledger.Ledger(pages.Pages(settings), settings)
    board.workspace(settings)
    page = board.create_row(board.resolve_database("Tickets"), f"Deploy {SECRET}")
    board.comment(page, outcome.answer + SECRET)
    written = "".join(
        [record.title for record in tickets.listing()]
        + [remark.text for record in tickets.listing() for remark in tickets.comments(record.id)]
    )
    assert SECRET not in written and vault.MASK in written
    # The console, its JSON and its stream.
    with _board() as markdown:
        api = _ideas_api(markdown)
        with _serving(api) as console:
            status, _, said = _ask(console, "GET", "/api/vault", token="tok")
            assert status == 200 and SECRET not in json.dumps(said)
            from ponos.web.routes import answer

            assert SECRET.encode() not in answer({"text": SECRET}).body
            # No board to watch here: the stream is what is looked at.
            api.watch = type("Still", (), {"ensure_running": lambda self: None})()
            api.hub.publish("notice", text="before")
            api.hub.publish("notice", text=f"the key is {SECRET}")
            streamed = _streamed(console, "/api/events?after=1", "the key is")
            assert f"the key is {vault.MASK}" in streamed and SECRET not in streamed, streamed


@case
def a_vault_key_a_session_was_never_given_is_masked_all_the_same(vault_home: Path) -> None:
    """A key of another project, printed into ANSWER.md, reaches neither the ticket nor GitHub.

    Nothing in this process read it: it is masked because the vault holds it.
    """
    from ponos import execution, git
    from ponos.ticket import Ticket

    vault_store.create("AUTRE_CLE", "token", {"value": SECRET}, ["Leadz"])
    vault_store.create("SITE", "login", {"user": "ada.lovelace", "password": "pw_" + SECRET}, [])
    assert vault.mask(f"x {SECRET} y") == f"x {vault.MASK} y"
    assert vault.mask("ada.lovelace") == "ada.lovelace", "a login's user is no secret"
    # The ticket's result, from the ANSWER.md the session left.
    record = tickets.create("Rédiger le compte rendu")
    work = vault_home.parent / "work"
    work.mkdir()
    (work / "ANSWER.md").write_text(f"Déployé avec la clé {SECRET}.\n", encoding="utf-8")
    runner = _bare_runner(None)
    runner.dry_run = False
    ticket = Ticket(store.Page(id=record.id, url="", title=record.title))
    assert runner._write_result(ticket, execution._answer(work))
    kept = tickets.get(record.id)
    assert kept is not None
    assert SECRET not in kept.result, kept.result
    assert f"Déployé avec la clé {vault.MASK}." in kept.result, kept.result
    # A key added since is masked from then on: the vault is read again when it changes.
    vault_store.create("NOUVELLE", "token", {"value": "nv_0123456789abcdef"}, [])
    assert vault.mask("nv_0123456789abcdef") == vault.MASK
    # GitHub: the pull request's title and body, and a comment on it.
    with _tools(
        {"gh": "open(os.environ['GH_SAID'], 'a').write(repr(sys.argv[1:]) + '\\n')\n"}
    ) as home:
        os.environ["GH_SAID"] = str(home / "said")
        try:
            git.run(["gh", "pr", "create", "--title", f"Clé {SECRET}", "--body", SECRET])
            git.comment_pull_request("https://github.com/o/r/pull/1", f"done: pw_{SECRET}")
        finally:
            os.environ.pop("GH_SAID")
        said = (home / "said").read_text()
    assert SECRET not in said and said.count(vault.MASK) == 3, said


# -- doctor ----------------------------------------------------------------------


@case
def doctor_says_where_the_key_is_and_what_expires_or_is_given_to_nobody(
    vault_home: Path,
) -> None:
    assert health.settings._vault_store() == [], "nothing to say of a vault never used"
    today = date.today()
    vault_store.create(
        "OLD", "token", {"value": SECRET}, ["Leadz"], expires=str(today - timedelta(days=1))
    )
    vault_store.create(
        "SOON", "token", {"value": SECRET}, ["Leadz"], expires=str(today + timedelta(days=3))
    )
    vault_store.create("ALONE", "token", {"value": SECRET}, [])
    checks = health.settings._vault_store()
    said = {(check.state, check.said): check for check in checks}
    key = said[
        (
            "warn",
            "The vault's key is a file, {{path}}: a backup that holds it and vault.db holds every key.",
        )
    ]
    assert key.params["path"] == str(vault_store.key_path())
    assert said[("error", "Past their expiry date in the vault: {{names}}.")].params == {
        "names": "OLD"
    }
    assert (
        said[("warn", "Expiring within {{days}} days in the vault: {{names}}.")].params["names"]
        == "SOON"
    )
    assert said[("warn", "Granted to no project, so given to no session: {{names}}.")].params == {
        "names": "ALONE"
    }
    vault_store.path().chmod(0o644)
    loose = [check for check in health.settings._vault_store() if "read by others" in check.said]
    assert loose and loose[0].params["path"] == str(vault_store.path())
    vault_store.path().chmod(0o600)
    assert SECRET not in json.dumps([check.asdict() for check in checks])


# -- the console -------------------------------------------------------------------


def _ask(
    console: web_app.Console,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    cookie: str = "",
    token: str = "",
    origin: str = "",
) -> tuple[int, http.client.HTTPResponse, Any]:
    connection = http.client.HTTPConnection("127.0.0.1", console.server_address[1], timeout=10)
    headers = {"Host": "127.0.0.1", "X-Ponos": "1", "Content-Type": "application/json"}
    if cookie:
        headers["Cookie"] = f"{console.cookie}={cookie}"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if origin:
        headers["Origin"] = origin
    sent = json.dumps(body).encode() if body is not None else None
    connection.request(method, path, body=sent, headers=headers)
    answer = connection.getresponse()
    raw = answer.read().decode("utf-8", "replace")
    connection.close()
    try:
        parsed = json.loads(raw or "{}")
    except ValueError:
        parsed = raw
    return answer.status, answer, parsed


def _streamed(console: web_app.Console, path: str, until: str) -> str:
    connection = socket.create_connection(("127.0.0.1", console.server_address[1]), timeout=10)
    connection.sendall(
        f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer tok\r\n\r\n".encode()
    )
    read = b""
    try:
        while until.encode() not in read:
            chunk = connection.recv(65536)
            if not chunk:
                break
            read += chunk
    finally:
        connection.close()
    return read.decode("utf-8", "replace")


@contextmanager
def _serving(api: web_api.Api) -> Iterator[web_app.Console]:
    from ponos.web import app as web_app
    from ponos.web import server as web_server

    api._config = C.Config(
        board=api.config.board,
        runner=api.config.runner,
        path=Path("/nowhere/config.toml"),
        web=C.Web(email="salva@example.com", password="the owner's own"),
    )
    entry = web_server.sign_in(api.config, "tok")
    console = web_app.Console(("127.0.0.1", 0), api, "tok", entry)
    threading.Thread(target=console.serve_forever, daemon=True).start()
    try:
        yield console
    finally:
        console.shutdown()
        console.server_close()


def _signed_in(console: web_app.Console, email: str, password: str) -> str:
    status, answer, said = _ask(
        console, "POST", "/api/login", {"email": email, "password": password}
    )
    assert status == 200, said
    return answer.headers["Set-Cookie"].split("=", 1)[1].split(";", 1)[0]


@case
def the_vault_api_is_an_admins_says_no_value_and_asks_for_the_password_again(
    vault_home: Path,
) -> None:
    from ponos.web import accounts, sessions

    accounts.create("lea@example.com", "Léa", "long enough", "member")
    with _board() as markdown:
        api = _ideas_api(markdown)
        with _serving(api) as console:
            member = _signed_in(console, "lea@example.com", "long enough")
            for method, path in (
                ("GET", "/api/vault"),
                ("POST", "/api/vault"),
                ("PUT", "/api/vault/x"),
                ("DELETE", "/api/vault/x"),
                ("GET", "/api/vault/x/history"),
            ):
                status, _, _ = _ask(console, method, path, {"confirm": "x"}, cookie=member)
                assert status == 403, (method, path, status)

            owner = _signed_in(console, "salva@example.com", "the owner's own")
            new = {
                "name": "MA_CLE",
                "kind": "token",
                "value": SECRET,
                "projects": ["Leadz"],
                "description": "Leadz's Dokploy",
            }
            # Signed in just now: the password was typed, the write goes on.
            status, _, made = _ask(console, "POST", "/api/vault", new, cookie=owner)
            assert status == 200, made
            assert SECRET not in json.dumps(made) and made["print"] == "…cdef"
            # Five minutes on, it is asked for again.
            sessions._proven.clear()
            status, _, refused = _ask(
                console, "PUT", f"/api/vault/{made['id']}", {"value": SECRET + "x"}, cookie=owner
            )
            assert status == 403 and refused["reauthenticate"] is True, refused
            status, _, refused = _ask(
                console,
                "PUT",
                f"/api/vault/{made['id']}",
                {"value": SECRET + "x", "confirm": "not it"},
                cookie=owner,
            )
            assert status == 403 and refused["error"] == "wrong password", refused
            console.attempts = type(console.attempts)()
            status, _, changed = _ask(
                console,
                "PUT",
                f"/api/vault/{made['id']}",
                {
                    "value": SECRET + "x",
                    "projects": ["Leadz", "Opoil"],
                    "confirm": "the owner's own",
                },
                cookie=owner,
            )
            assert status == 200 and changed["projects"] == ["Leadz", "Opoil"], changed
            assert vault_store.read("MA_CLE") == SECRET + "x"
            # Another page, posting with this browser's cookie: refused by its Origin.
            status, _, _ = _ask(
                console,
                "DELETE",
                f"/api/vault/{made['id']}",
                {},
                cookie=owner,
                origin="https://evil.example",
            )
            assert status == 403
            # A refusal quotes nothing it was sent.
            status, _, refused = _ask(
                console, "POST", "/api/vault", {**new, "name": "ANTHROPIC_API_KEY"}, cookie=owner
            )
            assert status == 400 and SECRET not in json.dumps(refused), refused
            status, _, refused = _ask(
                console, "POST", "/api/vault", {**new, "projects": {"x": SECRET}}, cookie=owner
            )
            assert status == 400 and SECRET not in json.dumps(refused), refused
            # No `projects`: every project; an empty list is none, as it was.
            status, _, every = _ask(
                console,
                "POST",
                "/api/vault",
                {"name": "PARTOUT", "kind": "token", "value": SECRET},
                cookie=owner,
            )
            assert status == 200 and every["projects"] == ["*"], every
            status, _, none = _ask(
                console,
                "POST",
                "/api/vault",
                {**new, "name": "NULLE_PART", "projects": []},
                cookie=owner,
            )
            assert status == 200 and none["projects"] == [], none
            for made_now in (every, none):
                _ask(console, "DELETE", f"/api/vault/{made_now['id']}", {}, cookie=owner)
            # The band's fix writes to the vault: locked, it is refused before anything is read.
            sessions._proven.clear()
            fixing = {"action": "vault_every_project", "target": "MA_CLE", "confirmed": True}
            status, _, refused = _ask(console, "POST", "/api/health/fix", fixing, cookie=owner)
            assert status == 403 and refused["locked"] is True, refused
            assert vault_store.listing()[0]["projects"] == ["Leadz", "Opoil"]
            status, _, _ = _ask(
                console, "POST", "/api/vault/unlock", {"password": "the owner's own"}, cookie=owner
            )
            assert status == 200

            status, _, listed = _ask(console, "GET", "/api/vault", cookie=owner)
            assert status == 200 and listed["proven"] is True
            assert listed["key"]["source"] == "file", "the page says where the key is"
            assert listed["key"]["where"] == str(vault_store.key_path())
            assert [entry["name"] for entry in listed["entries"]] == ["MA_CLE"]
            status, _, moments = _ask(
                console, "GET", f"/api/vault/{made['id']}/history", cookie=owner
            )
            assert [moment["action"] for moment in moments["entries"]] == [
                "projects",
                "replaced",
                "created",
            ]
            assert moments["entries"][-1]["by"] == "salva"
            status, _, gone = _ask(console, "DELETE", f"/api/vault/{made['id']}", {}, cookie=owner)
            assert status == 200 and gone["name"] == "MA_CLE"
            assert vault_store.listing() == []


@case
def the_vault_unlocks_once_stays_open_while_used_and_locks_again(vault_home: Path) -> None:
    from ponos.web import routes, sessions

    # A quota per address, kept by the process: what another case spent is not this one's.
    routes.VAULT_WRITES._windows.clear()

    new = {"name": "UNE_CLE", "kind": "token", "value": SECRET, "projects": ["Leadz"]}
    with _board() as markdown:
        api = _ideas_api(markdown)
        with _serving(api) as console:
            owner = _signed_in(console, "salva@example.com", "the owner's own")
            # Locked: the page is told so, and a write is refused unread.
            status, _, locked = _ask(console, "POST", "/api/vault/lock", {}, cookie=owner)
            assert status == 200 and locked == {"proven": False, "relocks_after": 15 * 60}
            status, _, refused = _ask(console, "POST", "/api/vault", new, cookie=owner)
            assert status == 403 and refused["locked"] is True, refused
            assert vault_store.listing() == []
            # Unlocked once, from the console's page only: then the writes go on, password-less.
            status, _, _ = _ask(
                console,
                "POST",
                "/api/vault/unlock",
                {"password": "the owner's own"},
                cookie=owner,
                origin="https://evil.example",
            )
            assert status == 403 and not sessions.proven(owner)
            status, _, opened = _ask(
                console, "POST", "/api/vault/unlock", {"password": "the owner's own"}, cookie=owner
            )
            assert status == 200 and opened["proven"] is True, opened
            status, _, made = _ask(console, "POST", "/api/vault", new, cookie=owner)
            assert status == 200, made
            status, _, changed = _ask(
                console, "PUT", f"/api/vault/{made['id']}", {"projects": ["Opoil"]}, cookie=owner
            )
            assert status == 200 and changed["projects"] == ["Opoil"], changed
            status, _, listed = _ask(console, "GET", "/api/vault", cookie=owner)
            assert listed["proven"] is True and listed["relocks_after"] == sessions.UNLOCKED_FOR
            # What the page refuses while the name is typed, as the server would.
            assert "ANTHROPIC_API_KEY" in listed["reserved"], listed["reserved"]

            # Used fourteen minutes after the last write: open fifteen more from then.
            sessions.prove(owner, now=time.time() - sessions.UNLOCKED_FOR + 60)
            status, _, _ = _ask(
                console, "PUT", f"/api/vault/{made['id']}", {"description": "used"}, cookie=owner
            )
            assert status == 200
            assert sessions.proven(owner, now=time.time() + sessions.UNLOCKED_FOR - 30)
            # Left alone past fifteen minutes: locked again.
            sessions.prove(owner, now=time.time() - sessions.UNLOCKED_FOR - 1)
            status, _, refused = _ask(
                console, "PUT", f"/api/vault/{made['id']}", {"description": "late"}, cookie=owner
            )
            assert status == 403 and refused["locked"] is True, refused

            # Lock closes it at once.
            _ask(
                console, "POST", "/api/vault/unlock", {"password": "the owner's own"}, cookie=owner
            )
            assert sessions.proven(owner)
            status, _, locked = _ask(console, "POST", "/api/vault/lock", {}, cookie=owner)
            assert status == 200 and locked["proven"] is False
            status, _, refused = _ask(
                console, "DELETE", f"/api/vault/{made['id']}", {}, cookie=owner
            )
            assert status == 403 and refused["locked"] is True, refused

            # The attempts are counted as signing in's: a wrong password, then a wait.
            status, _, wrong = _ask(
                console, "POST", "/api/vault/unlock", {"password": "not it"}, cookie=owner
            )
            assert status == 403 and wrong["error"] == "wrong password", wrong
            status, answer, _ = _ask(
                console, "POST", "/api/vault/unlock", {"password": "the owner's own"}, cookie=owner
            )
            assert status == 429 and answer.headers["Retry-After"], status
            assert not sessions.proven(owner)
            status, _, empty = _ask(console, "POST", "/api/vault/unlock", {}, cookie=owner)
            assert status == 400, empty
            console.attempts = type(console.attempts)()

            # Signed out everywhere: the vault with it.
            _ask(
                console, "POST", "/api/vault/unlock", {"password": "the owner's own"}, cookie=owner
            )
            assert sessions.proven(owner)
            sessions.revoke()
            assert not sessions.proven(owner)
            status, _, _ = _ask(
                console, "POST", "/api/vault", {**new, "name": "AUTRE"}, cookie=owner
            )
            assert status == 401, status
            again = _signed_in(console, "salva@example.com", "the owner's own")
            status, _, _ = _ask(console, "POST", "/api/vault/lock", {}, cookie=again)
            status, _, refused = _ask(
                console, "POST", "/api/vault", {**new, "name": "AUTRE"}, cookie=again
            )
            assert status == 403 and refused["locked"] is True, refused


@case
def each_account_and_the_token_unlock_their_own_vault(vault_home: Path) -> None:
    from ponos.web import accounts, routes

    routes.VAULT_WRITES._windows.clear()

    accounts.create("noe@example.com", "Noé", "an admin's own", "admin")
    new = {"name": "PAR_COMPTE", "kind": "token", "value": SECRET, "projects": ["Leadz"]}
    with _board() as markdown:
        api = _ideas_api(markdown)
        with _serving(api) as console:
            owner = _signed_in(console, "salva@example.com", "the owner's own")
            admin = _signed_in(console, "noe@example.com", "an admin's own")
            for cookie in (owner, admin):
                _ask(console, "POST", "/api/vault/lock", {}, cookie=cookie)
            # The owner's password is no other account's.
            status, _, _ = _ask(
                console, "POST", "/api/vault/unlock", {"password": "the owner's own"}, cookie=admin
            )
            assert status == 403
            console.attempts = type(console.attempts)()
            status, _, _ = _ask(
                console, "POST", "/api/vault/unlock", {"password": "an admin's own"}, cookie=admin
            )
            assert status == 200
            status, _, made = _ask(console, "POST", "/api/vault", new, cookie=admin)
            assert status == 200, made
            # One browser unlocked is not another.
            status, _, listed = _ask(console, "GET", "/api/vault", cookie=owner)
            assert listed["proven"] is False
            # A console opened with its token: the token unlocks it.
            status, _, _ = _ask(console, "POST", "/api/vault/lock", {}, token="tok")
            status, _, refused = _ask(
                console, "PUT", f"/api/vault/{made['id']}", {"description": "x"}, token="tok"
            )
            assert status == 403 and refused["locked"] is True
            status, _, _ = _ask(
                console, "POST", "/api/vault/unlock", {"password": "tok"}, token="tok"
            )
            assert status == 200
            status, _, _ = _ask(
                console, "PUT", f"/api/vault/{made['id']}", {"description": "x"}, token="tok"
            )
            assert status == 200


# -- the CLI -------------------------------------------------------------------------


@case
def ponos_vault_reads_a_value_from_stdin_and_never_prints_it(vault_home: Path) -> None:
    from ponos.__main__ import main

    printed = io.StringIO()
    stdin, stdout = sys.stdin, sys.stdout
    try:
        sys.stdin, sys.stdout = io.StringIO(SECRET + "\n"), printed
        assert main(["vault", "set", "MA_CLE", "--project", "Leadz", "--project", "Opoil"]) == 0
        sys.stdin = io.StringIO("salva@hermez.dev\nhunter2-hunter2\n")
        assert (
            main(
                ["vault", "set", "LEADZ", "--kind", "login", "--project", "Leadz"]
                + ["--url", "https://leadz.example/login"]
            )
            == 0
        )
        sys.stdin = io.StringIO(SECRET + "-again\n")
        assert main(["vault", "set", "MA_CLE"]) == 0, "set again replaces the value"
        sys.stdin = io.StringIO(SECRET + "-everywhere\n")
        assert main(["vault", "set", "PARTOUT", "--all-projects"]) == 0
        assert main(["vault", "list"]) == 0
        assert main(["vault", "rotate"]) == 0
        sys.stdin = io.StringIO("")
        assert main(["vault", "rm", "LEADZ"]) == 1, "no terminal, no --yes: nothing removed"
        assert main(["vault", "rm", "LEADZ", "--yes"]) == 0
    finally:
        sys.stdin, sys.stdout = stdin, stdout
    said = printed.getvalue()
    assert "MA_CLE" in said and "Leadz, Opoil" in said and "…gain" in said, said
    assert "LEADZ_URL: https://leadz.example/login" in said, "list says the address"
    assert SECRET not in said and "hunter2" not in said, said
    assert vault_store.read("MA_CLE") == SECRET + "-again"
    assert "PARTOUT: kept, for every project" in said, said
    assert [entry["name"] for entry in vault_store.listing()] == ["MA_CLE", "PARTOUT"]
    assert vault_store.listing()[1]["projects"] == ["*"]
    kept = vault_store.listing()[0]
    assert vault_store.history(kept["id"])[-1]["by"].startswith("cli:")
