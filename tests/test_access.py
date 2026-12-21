"""`access.py`: what a ticket asks for, checked before its session — present, absent, unsure."""

from __future__ import annotations

import os
import shutil
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any, cast

from support import _nameless, _NamelessClient, case

from ponos import access, browser, store, vault, vault_store
from ponos.runner import Runner
from ponos.ticket import Ticket


@case
def the_line_of_a_ticket_names_what_it_needs() -> None:
    body = (
        "Publie la version.\n\n"
        "**Accès requis** : npm, `gh`, coffre NPM_TOKEN, navigateur Hermez; sudo\n"
        "```\nAccès requis : vault EXAMPLE\n```\n"
    )
    assert access.needed(body) == [
        access.Need("npm"),
        access.Need("github"),
        access.Need("vault", "NPM_TOKEN"),
        access.Need("browser", "hermez"),
        access.Need("", "sudo"),
    ]
    assert access.needed("Required access: vault:KEY") == [access.Need("vault", "KEY")]
    assert access.needed("On a besoin d'un accès npm.") == []


@contextmanager
def _machine(answer: tuple[int, str] | None, installed: bool = True) -> Iterator[list[list[str]]]:
    """`npm` and `gh` replaced by what they would answer, the vault by nothing granted."""
    asked: list[list[str]] = []

    def run(arguments: list[str], *_: Any) -> tuple[int, str] | None:
        asked.append(arguments)
        return answer

    kept = access._run, shutil.which, vault_store.granted
    access._run = run  # type: ignore[assignment]  # a fake: what the command would answer
    shutil.which = lambda name: f"/usr/bin/{name}" if installed else None  # type: ignore[assignment]  # a fake PATH
    vault_store.granted = lambda project: {}
    try:
        yield asked
    finally:
        access._run, shutil.which, vault_store.granted = kept


def _states(body: str) -> list[str]:
    runner, _ = _nameless("t", body)
    findings = access.check(access.needed(body), runner.config, project="ponos", page_id="p")
    return [finding.state for finding in findings]


@case
def npm_and_github_are_present_absent_or_unsure(state_home: Path) -> None:
    body = "Accès requis : npm, github"
    with _machine((0, "")):
        assert _states(body) == [access.PRESENT, access.PRESENT]
    with _machine((1, "npm error code ENEEDAUTH")):
        assert _states("Accès requis : npm") == [access.ABSENT]
    with _machine((1, "no oauth token found for github.com")):
        assert _states("Accès requis : github") == [access.ABSENT]
    # A registry down, a command that hangs, a tool this process does not find.
    with _machine((1, "npm error code ECONNREFUSED")):
        assert _states(body) == [access.UNSURE, access.UNSURE]
    with _machine(None):
        assert _states(body) == [access.UNSURE, access.UNSURE]
    with _machine((1, "ENEEDAUTH"), installed=False) as asked:
        assert _states(body) == [access.UNSURE, access.UNSURE]
        assert asked == []


@case
def a_granted_npm_token_is_tried_and_never_written(state_home: Path) -> None:
    runner, _ = _nameless("t", "")
    with _machine((1, "npm error code E401")) as asked:
        vault_store.granted = lambda project: {"NPM_TOKEN": "env:PONOS_TEST_NPM"}
        os.environ["PONOS_TEST_NPM"] = "npm_secret_value_123"
        try:
            found = access.check([access.Need("npm")], runner.config, project="ponos", page_id="p")
        finally:
            del os.environ["PONOS_TEST_NPM"]
    assert [finding.state for finding in found] == [access.ABSENT]
    assert len(asked) == 2 and "--userconfig" in asked[1]
    assert "npm_secret_value_123" not in str(asked)


@case
def a_vault_key_is_present_absent_or_unsure(state_home: Path) -> None:
    runner, _ = _nameless("t", "")
    needs = [access.Need("vault", "PONOS_TEST_KEY_A")]

    def look(entry: str | None) -> access.Finding:
        with _machine(None):
            vault_store.granted = lambda project: {"PONOS_TEST_KEY_A": entry} if entry else {}
            return access.check(needs, runner.config, project="ponos", page_id="p")[0]

    assert look(None).said == "access-vault-grant"
    assert look("env:PONOS_TEST_NOTHING").said == "access-vault-empty"
    assert look("env:PATH").state == access.PRESENT
    # A provider that cannot be asked says nothing about the key.
    kept_provider = vault.provider

    def locked(name: str, stored: dict[str, str] | None = None) -> vault.SecretProvider:
        raise vault.VaultError("locked")

    vault.provider = locked
    try:
        assert look("keyring:x").state == access.UNSURE
    finally:
        vault.provider = kept_provider


@case
def a_browser_is_checked_only_as_far_as_this_machine_knows(state_home: Path) -> None:
    kept = browser.missing
    browser.missing = lambda: "Playwright is not installed"
    try:
        # Claude in Chrome's extension is only known from inside a session.
        assert _states("Accès requis : navigateur ponos, navigateur chrome") == [
            access.ABSENT,
            access.UNSURE,
        ]
        browser.missing = lambda: ""
        assert _states("Accès requis : navigateur ponos") == [access.PRESENT]
    finally:
        browser.missing = kept


def _ticket(body: str) -> tuple[Runner, Ticket, list[dict[str, Any]]]:
    runner, ticket = _nameless("Publier la version", body)
    ticket.page.properties["statut"] = {"type": "status", "status": {"name": "ready"}}
    client = cast(_NamelessClient, runner.client)
    client.page = lambda page_id: store.Page(  # type: ignore[method-assign]  # a fake: still ready
        id=page_id, url="", title="", properties=ticket.page.properties
    )
    failed: list[dict[str, Any]] = []

    def fail(ticket: Ticket, reason: str, detail: str = "", **kwargs: Any) -> None:
        failed.append({"reason": reason, **kwargs})

    runner._fail = fail  # type: ignore[assignment,method-assign]  # a fake: what was said
    return runner, ticket, failed


@case
def a_ticket_whose_access_is_missing_is_blocked_before_any_session(state_home: Path) -> None:
    runner, ticket, failed = _ticket("Accès requis : npm")
    with _machine((1, "npm error code ENEEDAUTH")):
        assert runner.prepare(ticket) is None
    assert [entry["code"] for entry in failed] == ["access.credentials"]
    assert failed[0]["question"].commands == ["npm login"]
    assert "npm" in failed[0]["note"]
    assert cast(_NamelessClient, runner.client).written == [], "not claimed"


@case
def a_ticket_whose_access_cannot_be_checked_starts(state_home: Path) -> None:
    runner, ticket, failed = _ticket("Accès requis : npm, navigateur hermez")
    with _machine(None):
        assert runner.prepare(ticket) is not None
    assert failed == []
