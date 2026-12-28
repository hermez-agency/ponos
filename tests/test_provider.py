"""`provider.py`: who answers the sessions."""

from __future__ import annotations

import json
import subprocess
import tempfile
from dataclasses import replace
from pathlib import Path

import httpx
from support import _environment, _saved, case

from ponos.runner import Runner

# -- what a message to the workspace carries ----------------------------------


@case
def a_subscription_token_in_the_environment_is_a_signed_in_cli() -> None:
    """`claude setup-token` handed over as CLAUDE_CODE_OAUTH_TOKEN: the CLI works, and says how."""
    from ponos import provider, session

    answered = json.dumps({"loggedIn": True, "authMethod": "oauth_token"})
    original = subprocess.run, session.available
    session.available = lambda: "/usr/bin/claude"
    subprocess.run = lambda *_, **__: subprocess.CompletedProcess([], 0, answered, "")  # type: ignore[assignment]  # a double: `claude auth status`, signed in
    try:
        check = provider.cli_login()
    finally:
        subprocess.run, session.available = original
    assert check.ok and "CLAUDE_CODE_OAUTH_TOKEN" in check.said, check


@case
def a_file_with_no_provider_runs_its_sessions_where_it_always_did() -> None:
    """`claude.provider` is a choice; a file written before it is not moved anywhere."""
    from ponos import provider

    with _environment(ANTHROPIC_API_KEY=None, OPENROUTER_API_KEY=None):
        _, plain = _saved()
        assert provider.chosen(plain) == "cli" and provider.environment(plain) == {}
        # A key alone changes nothing; the provider is what routes the sessions.
        _, only_key = _saved('\n[openrouter]\nkey = "sk-or-1234567890"\n')
        assert provider.chosen(only_key) == "cli"
        _, routed = _saved(
            '\n[claude]\nprovider = "openrouter"\n[openrouter]\nkey = "sk-or-1234567890"\n'
        )
        assert provider.chosen(routed) == "openrouter"
        assert provider.environment(routed)["ANTHROPIC_AUTH_TOKEN"] == "sk-or-1234567890"

        # Chosen on purpose, the provider wins over a key that is only there.
        _, cli = _saved('\n[claude]\nprovider = "cli"\n[openrouter]\nkey = "sk-or-1234567890"\n')
        given = provider.environment(cli)
        assert "ANTHROPIC_AUTH_TOKEN" not in given and "ANTHROPIC_BASE_URL" not in given
        assert given["OPENROUTER_API_KEY"] == "sk-or-1234567890", "still there for the work"

        _, keyed = _saved('\n[claude]\nprovider = "api_key"\napi_key = "sk-ant-abcdefghijkl"\n')
        assert provider.environment(keyed) == {"ANTHROPIC_API_KEY": "sk-ant-abcdefghijkl"}
        assert provider.describe(keyed) == ("Anthropic API key", "sk-ant…ijkl")
        _, typo = _saved('\n[claude]\nprovider = "anthropic"\n')
        assert typo.claude.provider == "" and provider.chosen(typo) == "cli"

        _, empty = _saved('\n[claude]\nprovider = "api_key"\n')
        assert "ANTHROPIC_API_KEY" in provider.problem(empty)
        # The CLI's session is never handed the key it would sign in with instead.
        _, cli_keyed = _saved('\n[claude]\nprovider = "cli"\napi_key = "sk-ant-abcdefghijkl"\n')
        assert provider.environment(cli_keyed) == {}

    # A container is given its keys in the environment; the file still wins.
    with _environment(
        ANTHROPIC_API_KEY="sk-ant-from-env-0000", OPENROUTER_API_KEY="sk-or-env-0000"
    ):
        _, bare = _saved()
        assert bare.claude.api_key == "sk-ant-from-env-0000"
        assert bare.openrouter.key == "sk-or-env-0000"
        _, written = _saved('\n[claude]\napi_key = "sk-ant-typed"\n')
        assert written.claude.api_key == "sk-ant-typed"
        assert provider.problem(_saved('\n[claude]\nprovider = "api_key"\n')[1]) == ""


@case
def only_the_cli_waits_for_credits() -> None:
    """A key is billed as it is used: no window to wait for, no share to reserve."""
    with _environment(ANTHROPIC_API_KEY=None, OPENROUTER_API_KEY=None):
        assert Runner(_saved()[1], quiet=True)._waits_for_credits
        keyed = _saved('\n[claude]\nprovider = "api_key"\napi_key = "sk-ant-abcdefghijkl"\n')[1]
        assert not Runner(keyed, quiet=True)._waits_for_credits
        routed = _saved(
            '\n[claude]\nprovider = "openrouter"\n[openrouter]\nkey = "sk-or-1234567890"\n'
        )[1]
        assert not Runner(routed, quiet=True)._waits_for_credits


@case
def a_slug_session_reaches_claude_code_without_the_v1_it_adds_itself() -> None:
    """`/api/v1` + Claude Code's `/v1/messages` was a 404, told as « issue with the selected model »."""
    from ponos import provider

    with _environment(ANTHROPIC_API_KEY=None, OPENROUTER_API_KEY=None):
        _, keyed = _saved('\n[openrouter]\nkey = "sk-or-1234567890"\n')
        given = provider.environment(keyed, model="deepseek/deepseek-v3.1-terminus")
        assert given["ANTHROPIC_BASE_URL"] == "https://openrouter.ai/api"
        assert given["OPENROUTER_BASE_URL"] == "https://openrouter.ai/api/v1"
        own = replace(
            keyed, openrouter=replace(keyed.openrouter, base_url="https://gw.example/anthropic")
        )
        given = provider.environment(own, model="deepseek/deepseek-v3.1-terminus")
        assert given["ANTHROPIC_BASE_URL"] == "https://gw.example/anthropic"


@case
def a_session_begun_on_openrouter_goes_back_to_the_model_of_the_provider_chosen_since() -> None:
    """Resumed with no model, Claude Code keeps the last one: a slug nobody but OpenRouter knows."""
    from ponos import session

    def begun(name: str, *models: str) -> None:
        lines = [{"type": "assistant", "message": {"model": model}} for model in models]
        path = Path(tempfile.mkdtemp()) / "a-project" / f"{name}.jsonl"
        path.parent.mkdir()
        path.write_text("not json\n" + "\n".join(json.dumps(line) for line in lines))
        session.PROJECTS = path.parent.parent

    routed = {"ANTHROPIC_BASE_URL": "https://openrouter.ai/api"}
    original = session.PROJECTS
    try:
        # The last answer may be the CLI's own words, « Not logged in ».
        begun("a", "claude-opus-5-6", "anthropic/claude-opus-5.6", "<synthetic>")
        assert session.resumed_model("a", {}) == "default"
        assert session.resumed_model("a", routed) == "", "OpenRouter still answers it"
        assert session.resumed_model("nobody", {}) == ""
        begun("b", "anthropic/claude-opus-5.6", "claude-opus-5-6")
        assert session.resumed_model("b", {}) == "", "Claude's own name needs nothing"
    finally:
        session.PROJECTS = original


@case
def an_openrouter_key_says_when_it_ends_and_what_is_left_on_it() -> None:
    from ponos import http, provider

    data: dict[str, object] = {"label": "sk-or-v1-abc…def", "limit_remaining": 17.396}
    data["expires_at"] = "2027-12-21T16:31:00.016Z"
    original = http.send
    http.send = lambda *_, **__: http.Answer(
        200, httpx.Headers(), json.dumps({"data": data}).encode()
    )
    try:
        check = provider.openrouter_key("sk-or-1234567890")
        assert check.ok and check.left == 17.396 and check.ends_at == 1829406660.016, check
        data.update(limit_remaining=None, expires_at=None)
        check = provider.openrouter_key("sk-or-1234567890")
        assert check.ok and check.left is None and check.ends_at == 0.0, check
    finally:
        http.send = original
