"""`notify.py` and `channels/`: being told, and answering, from a phone."""

from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, TypeVar, cast

import httpx
from support import (
    ROOT,
    TICKET,
    _answering,
    _AnsweringClient,
    _channel,
    _config,
    _http_answering,
    _state,
    _state_home,
    case,
)

from ponos import channels, db, notify, store, voice, workspace
from ponos import config as C
from ponos.channels import slack as slack_channel
from ponos.channels import telegram as telegram_channel
from ponos.runner import Runner

# -- being told, and answering ------------------------------------------------


Found = TypeVar("Found")


def _found(value: Found | None) -> Found:
    """What a lookup found, where finding nothing would fail the case."""
    assert value is not None
    return value


def _answers(runner: Runner) -> _AnsweringClient:
    """The fake board `_answering` put under `runner`, with what was written."""
    return cast(_AnsweringClient, runner.client)


def _bell(**limit: int) -> dict[str, Any]:
    """`notifications.recent()`, read as the JSON the console serves."""
    from ponos import notifications

    return notifications.recent(**limit)


@contextmanager
def _api(module: Any, answers: dict[str, Any]) -> Iterator[list[tuple[str, Any]]]:
    """Replace one channel's HTTP call with a table of canned answers."""
    calls: list[tuple[str, Any]] = []

    def fake(
        url: str, payload: dict[str, Any] | None = None, headers: dict[str, str] | None = None
    ) -> Any:
        calls.append((url, payload))
        for fragment, body in answers.items():
            if fragment in url:
                return body
        return {"ok": True, "result": {}}

    original = module.request
    module.request = fake
    try:
        yield calls
    finally:
        module.request = original


@case
def a_word_is_a_verdict_only_when_it_opens_the_sentence() -> None:
    assert channels.decide("oui") == "yes"
    assert channels.decide("Yes, and rename the column while you are there") == "yes"
    assert channels.decide("👍") == "yes"
    assert channels.decide("non") == "no"
    assert channels.decide("No — that column stays") == "no"
    assert channels.decide("aucune idée, demande à Marie") == "", "not every sentence is a verdict"
    assert channels.decide("I have no idea") == "", "a no in the middle is not an answer"
    assert channels.decide("   ") == ""


@case
def a_bare_yes_reaches_the_agent_as_a_sentence() -> None:
    """ "oui" means nothing to a session that never saw the notification."""
    written = channels.answer(channels.Reply(channel="telegram", text="oui", who="Salvador"))
    assert "Salvador" in written
    assert "go ahead" in written
    assert written.count("oui") == 0, "the word itself adds nothing once it is spelled out"

    kept = channels.answer(channels.Reply(channel="slack", text="oui, et renomme la colonne aussi"))
    assert "go ahead" in kept
    assert "renomme la colonne" in kept, "what was said around the word is the instruction"

    free = channels.answer(channels.Reply(channel="telegram", text="celui du dashboard"))
    assert "celui du dashboard" in free
    assert "go ahead" not in free and "do not" not in free


OTHER = "3ca451680af480beb02ac9d2cb79078c"


def _asks() -> list[channels.Ask]:
    return [
        channels.Ask(ref="10", ticket=OTHER, title="Le footer"),
        channels.Ask(ref="11", ticket=TICKET, title="Le header"),
    ]


@case
def an_answer_finds_its_ticket_by_thread_first_then_by_name() -> None:
    channel = telegram_channel.Telegram("token", "42")
    replied = channel._route(channels.Incoming(ref="12", thread="10", text="oui"), _asks())
    assert _found(replied).ticket == OTHER, "a reply to a message answers that message"

    named = channel._route(
        channels.Incoming(ref="12", text="oui pour 3ca45168-0af4-80be-b02a-c9d2cb79078c"),
        _asks(),
    )
    assert _found(named).ticket == OTHER, "a ticket named in the text is not a guess either"

    last = channel._route(channels.Incoming(ref="12", text="oui"), _asks())
    assert _found(last).ticket == TICKET, "a bare yes answers the question just asked"
    assert channel._route(channels.Incoming(ref="12", text="oui"), []) is None


@case
def a_channel_says_what_telegram_said_and_waits_when_asked_to() -> None:
    """A 4xx is Telegram's sentence ("chat not found"), not a number; and a
    429 — Telegram's "too many requests" — is a pause, not a lost message."""
    script = [
        httpx.Response(429, headers={"Retry-After": "3"}, json={"ok": False}),
        httpx.Response(200, json={"ok": True}),
        httpx.Response(400, json={"ok": False, "description": "Bad Request: chat not found"}),
    ]
    sent: list[bytes] = []

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append(request.content)
        return script.pop(0)

    with _http_answering(answer) as pauses:
        assert channels.request("https://api.telegram.test/send", {"text": "a"}) == {"ok": True}
        assert pauses == [3.0] and len(sent) == 2, (pauses, sent)
        try:
            channels.request("https://api.telegram.test/send", {"text": "b"})
        except channels.ChannelError as error:
            assert str(error) == "400 Bad Request: chat not found", error
        else:
            raise AssertionError("a refusal was taken for a message sent")


@case
def a_telegram_message_from_anywhere_else_is_not_an_answer() -> None:
    """A bot token is a public address: anyone can write to it."""
    channel = telegram_channel.Telegram("token", "42")
    updates = {
        "ok": True,
        "result": [
            {
                "update_id": 7,
                "message": {
                    "message_id": 1,
                    "chat": {"id": 42},
                    "from": {"first_name": "Salvador"},
                    "text": "oui",
                },
            },
            {
                "update_id": 8,
                "message": {
                    "message_id": 2,
                    "chat": {"id": 99},
                    "from": {"first_name": "Someone"},
                    "text": "rm -rf",
                },
            },
            {
                "update_id": 9,
                "message": {
                    "message_id": 3,
                    "chat": {"id": 42},
                    "from": {"is_bot": True},
                    "text": "echo",
                },
            },
        ],
    }
    with _api(telegram_channel, {"getUpdates": updates}) as calls:
        incoming, cursor = channel._fetch("", [])
    assert [message.text for message in incoming] == ["oui"]
    assert incoming[0].who == "Salvador"
    assert cursor == "10", "the offset acknowledges what was read, so it is read once"
    assert calls[0][1]["allowed_updates"] == ["message"]


@case
def in_a_group_only_the_people_named_may_answer() -> None:
    """An answer becomes a comment, and a comment wakes a ticket whose session
    runs with `bypassPermissions`. In a group, "can write here" was "can run
    commands on the machine"; `allowed_users` names who may."""
    group = {
        "ok": True,
        "result": [
            {
                "update_id": 7,
                "message": {
                    "message_id": 1,
                    "chat": {"id": -42},
                    "from": {"id": 1001, "first_name": "Salvador"},
                    "text": "oui",
                },
            },
            {
                "update_id": 8,
                "message": {
                    "message_id": 2,
                    "chat": {"id": -42},
                    "from": {"id": 2002, "first_name": "Someone"},
                    "text": "et supprime la base",
                },
            },
        ],
    }
    with _api(telegram_channel, {"getUpdates": group}):
        everybody, _ = telegram_channel.Telegram("token", "-42")._fetch("", [])
    assert [message.text for message in everybody] == ["oui", "et supprime la base"], (
        "nobody named is the old behaviour, kept"
    )
    with _api(telegram_channel, {"getUpdates": group}):
        named, cursor = telegram_channel.Telegram("token", "-42", frozenset({"1001"}))._fetch(
            "", []
        )
    assert [message.who for message in named] == ["Salvador"], named
    assert cursor == "9", "what was dropped is still acknowledged, so it is never read again"

    channel = slack_channel.Slack("xoxb-token", "C1", frozenset({"U1"}))
    assert _found(channel._read({"ts": "2", "user": "U1", "text": "oui"}, "1")).text == "oui"
    assert channel._read({"ts": "3", "user": "U2", "text": "rm -rf"}, "1") is None
    assert slack_channel.Slack("xoxb", "C1")._read({"ts": "3", "user": "U2", "text": "ok"}, "1")

    config = _config(
        '[notify.telegram]\ntoken = "123:abc"\nchat = "-42"\nallowed_users = [1001, 1002]\n'
        '[notify.slack]\ntoken = "xoxb-1"\nchannel = "C1"\nallowed_users = "U1, U2"\n'
    )
    opened = {channel.name: channel.allowed for channel in channels.open(config.notify)}
    assert opened == {"telegram": {"1001", "1002"}, "slack": {"U1", "U2"}}, opened
    assert channels.allowed_users("") == frozenset()


def _update(identifier: int, message: int, text: str) -> dict[str, Any]:
    return {
        "update_id": identifier,
        "message": {
            "message_id": message,
            "chat": {"id": 42},
            "from": {"first_name": "Salvador"},
            "text": text,
        },
    }


SENT = {"sendMessage": {"ok": True, "result": {"message_id": 5}}}


@case
def nothing_said_before_the_runner_was_listening_is_an_answer() -> None:
    """Telegram keeps a day of updates; Slack keeps everything ever said."""
    channel = telegram_channel.Telegram("token", "42")
    backlog = {"ok": True, "result": [_update(7, 1, "oui"), _update(8, 2, "et le footer ?")]}
    with _state():
        with _api(telegram_channel, {"getUpdates": backlog, **SENT}):
            channel.send("?", ticket=TICKET, title="Le header", ask=True)
            assert channel.collect() == [], "a backlog is a conversation, not a queue"
        with _api(
            telegram_channel, {"getUpdates": {"ok": True, "result": [_update(9, 3, "oui")]}}
        ) as calls:
            assert [reply.text for reply in channel.collect()] == ["oui"]
            assert calls[0][1]["offset"] == 9, "the first poll only settled where now is"


@case
def what_a_channel_reads_once_it_never_reads_again() -> None:
    channel = telegram_channel.Telegram("token", "42")
    with _state():
        with _api(telegram_channel, {"getUpdates": {"ok": True, "result": []}, **SENT}):
            channel.send("Blocked · le header ?", ticket=TICKET, title="Le header", ask=True)
            assert channel.collect() == []
        with _api(telegram_channel, {"getUpdates": {"ok": True, "result": [_update(7, 1, "oui")]}}):
            first = channel.collect()
        assert [reply.ticket for reply in first] == [TICKET]
        assert first[0].title == "Le header", "the question remembers what it was about"
        with _api(telegram_channel, {"getUpdates": {"ok": True, "result": []}}) as calls:
            assert channel.collect() == []
            assert calls[0][1]["offset"] == 8, "resumed where the last run stopped"


@case
def a_room_shared_with_other_people_never_guesses() -> None:
    """In Slack the message beside yours belongs to somebody else's thread."""
    ask = [channels.Ask(ref="100.0", ticket=TICKET, title="Le header")]
    loose = channels.Incoming(ref="100.4", text="ok")
    assert slack_channel.Slack("xoxb", "C1")._route(loose, ask) is None
    assert _found(telegram_channel.Telegram("token", "42")._route(loose, ask)).ticket == TICKET
    threaded = channels.Incoming(ref="100.4", thread="100.0", text="ok")
    assert _found(slack_channel.Slack("xoxb", "C1")._route(threaded, ask)).ticket == TICKET
    named = channels.Incoming(ref="100.4", text=f"ok pour {TICKET}")
    assert _found(slack_channel.Slack("xoxb", "C1")._route(named, ask)).ticket == TICKET


@case
def an_acknowledgement_hangs_where_each_service_counts_threads_from() -> None:
    """Slack threads from the first message; Telegram quotes the last one."""
    reply = channels.Reply(channel="", text="oui", ref="100.4", thread="100.0")
    assert slack_channel.Slack("xoxb", "C1")._thread_of(reply) == "100.0"
    assert telegram_channel.Telegram("token", "42")._thread_of(reply) == "100.4"


@case
def slack_reads_the_thread_the_question_opened() -> None:
    """A message in a thread never appears in the channel's history."""
    channel = slack_channel.Slack("xoxb-token", "C1")
    answers = {
        "conversations.history": {
            "ok": True,
            "messages": [
                {"ts": "100.2", "user": "U1", "text": "et le footer ?"},
                {"ts": "100.1", "bot_id": "B1", "text": "🙋 Blocked · le header"},
                {"ts": "099.9", "user": "U1", "text": "déjà lu"},
            ],
        },
        "conversations.replies": {
            "ok": True,
            "messages": [
                {"ts": "100.0", "bot_id": "B1", "text": "🙋 Blocked · le header"},
                {"ts": "100.3", "user": "U1", "thread_ts": "100.0", "text": "oui"},
            ],
        },
    }
    with _api(slack_channel, answers):
        incoming, cursor = channel._fetch("100.0", [channels.Ask(ref="100.0", ticket=TICKET)])
    said = [(message.text, message.thread) for message in incoming]
    assert said == [("et le footer ?", ""), ("oui", "100.0")], said
    assert cursor == "100.3", "the newest timestamp seen, whichever call saw it"


@case
def slack_never_reads_its_own_voice_back() -> None:
    channel = slack_channel.Slack("xoxb-token", "C1")
    assert channel._read({"ts": "2", "bot_id": "B1", "text": "posted by us"}, "1") is None
    assert channel._read({"ts": "2", "subtype": "channel_join", "user": "U1"}, "1") is None
    assert channel._read({"ts": "1", "user": "U1", "text": "old"}, "1") is None
    assert _found(channel._read({"ts": "2", "user": "U1", "text": "oui"}, "1")).text == "oui"


@case
def slack_finds_a_channel_given_by_its_name() -> None:
    """`channel = "infra"` is what people type: it is looked up, not refused by Slack."""
    answers = {
        "conversations.list": {
            "ok": True,
            "channels": [
                {"id": "C0GENERAL", "name": "general"},
                {"id": "C0INFRA", "name": "infra"},
            ],
        },
        "conversations.history": {"ok": True, "messages": []},
    }
    for written in ("infra", "#infra", " #Infra "):
        with _state(), _api(slack_channel, answers) as calls:
            slack_channel.Slack("xoxb-token", written)._fetch("", [])
            slack_channel.Slack("xoxb-token", written)._fetch("", [])
        read = [url for url, _ in calls if "conversations.history" in url]
        assert read and all("channel=C0INFRA" in url for url in read), read
        listed = [url for url, _ in calls if "conversations.list" in url]
        assert len(listed) == 1, "an id found once is remembered, not looked up every pass"

    with _state(), _api(slack_channel, answers) as calls:
        slack_channel.Slack("xoxb-token", "C0INFRA")._fetch("", [])
    assert not [url for url, _ in calls if "conversations.list" in url], "an id is used as it is"


@case
def slack_says_plainly_that_a_channel_name_matches_nothing() -> None:
    answers = {"conversations.list": {"ok": True, "channels": [{"id": "C1", "name": "general"}]}}
    with _state(), _api(slack_channel, answers):
        try:
            slack_channel.Slack("xoxb-token", "infra").check()
        except channels.ChannelError as error:
            said = str(error)
        else:
            raise AssertionError("a channel nobody can find is not a channel")
    assert "#infra" in said and "channel ID" in said, said


@case
def a_channel_that_keeps_failing_is_said_once_until_it_changes() -> None:
    """Every ten seconds, the same line, was 95 % of ponos.log."""

    class Failing(channels.Channel):
        name = "slack"
        error = "channel_not_found — no such channel id, or the bot cannot see it"

        def collect(self) -> list[channels.Reply]:
            if self.error:
                raise channels.ChannelError(self.error)
            return []

    stub = Failing()
    with _state():
        runner, _ = _answering([])
        said: list[str] = []
        runner.say = said.append  # type: ignore[assignment, method-assign]  # a double: what it says is kept
        with _channel(stub):  # type: ignore[arg-type]  # a double: any channel will do
            for _ in range(100):
                runner.answers()
            assert len(said) == 1 and "not readable" in said[0], said
            stub.error = "invalid_auth — the bot token was refused"
            runner.answers()
            runner.answers()
            assert len(said) == 2 and "invalid_auth" in said[1], said
            stub.error = ""
            runner.answers()
            runner.answers()
            assert len(said) == 3 and "slack" in said[2], said
            stub.error = "invalid_auth — the bot token was refused"
            runner.answers()
            assert len(said) == 4, "an error that comes back is news again"


@case
def a_question_outlives_the_run_that_asked_it() -> None:
    """An answer typed tomorrow morning still knows which ticket it settles."""
    channel = telegram_channel.Telegram("token", "42")
    with _state():
        with _api(telegram_channel, {"sendMessage": {"ok": True, "result": {"message_id": 1}}}):
            for index in range(channels.ASKS + 3):
                channel.send("?", ticket=f"{index:032d}", title=f"ticket {index}", ask=True)
        remembered = channels._memory()["telegram"]["asks"]
    assert len(remembered) == channels.ASKS, "a bounded memory, not a growing file"
    assert remembered[-1]["title"] == f"ticket {channels.ASKS + 2}"


@case
def a_channel_exists_only_once_both_of_its_values_are_there() -> None:
    half = _config('[notify.telegram]\ntoken = "123:abc"\n')
    assert not half.notify.remote and channels.open(half.notify) == []

    whole = _config('[notify.telegram]\ntoken = "123:abc"\nchat = 4242\n')
    assert whole.notify.remote
    assert whole.notify.telegram["chat"] == "4242", "a chat id is compared to JSON, so it is text"
    assert [channel.name for channel in channels.open(whole.notify)] == ["telegram"]

    both = _config(
        '[notify.telegram]\ntoken = "123:abc"\nchat = "42"\n'
        '[notify.slack]\ntoken = "xoxb"\nchannel = "C1"\n'
    )
    assert [channel.name for channel in channels.open(both.notify)] == ["telegram", "slack"]


@case
def the_switch_that_came_first_still_means_what_it_said() -> None:
    """`runner.notify` was the desktop notification; it is a constant now, `notify.desktop` the key."""
    assert _config("").notify.desktop is True
    assert _config("[notify]\ndesktop = false\n").notify.desktop is False


@case
def a_moment_nobody_named_is_dropped_rather_than_never_sent() -> None:
    every = _config("")
    assert every.notify.wants("blocked") and every.notify.wants("done")
    only = _config('[notify]\nevents = ["blocked", "Failed", "merged"]\n')
    assert only.notify.events == ("blocked", "failed"), only.notify.events
    assert not only.notify.wants("done")
    assert not only.notify.wants("merged"), "a typo is not a moment"


@case
def a_value_can_be_written_into_a_table_that_has_a_dot_in_its_name() -> None:
    path = Path(tempfile.mkdtemp()) / "config.toml"
    path.write_text('[runner]\nmodel = "opus"\n')
    assert C.write_value(path, "notify.telegram", "chat", "4242") is True
    assert C.write_value(path, "notify.telegram", "chat", "4242") is False, "already says that"
    assert C.load(path).notify.telegram["chat"] == "4242"
    assert 'model = "opus"' in path.read_text(), "the rest of the file is untouched"


@case
def an_answer_from_a_phone_becomes_the_comment_that_wakes_the_ticket() -> None:
    """One path, not two: the reply is a comment, and comments already wake."""
    runner, stub = _answering(
        [channels.Reply(channel="telegram", text="oui", ticket=TICKET, title="Le header")]
    )
    assert len(_answers(runner).written) == 1
    page, text = _answers(runner).written[0]
    assert page == TICKET
    assert "go ahead" in text
    assert not text.startswith("ponos@"), (
        "signed as ours, the answer would close the ticket instead of waking it"
    )
    assert stub.said and "Le header" in stub.said[0], "an answer nobody confirms is a phone call"


@case
def a_message_that_answers_nothing_is_never_written_to_a_ticket() -> None:
    runner, stub = _answering([channels.Reply(channel="telegram", text="tiens, une idée")])
    assert _answers(runner).written == []
    assert stub.said == [], "a bot that answers ordinary talk is a bot nobody keeps"

    runner, stub = _answering([channels.Reply(channel="telegram", text="oui")])
    assert _answers(runner).written == []
    assert stub.said, "a yes that landed nowhere was meant for us, and is told it missed"


@case
def a_board_that_refuses_the_answer_says_so_where_it_was_typed() -> None:
    runner, stub = _answering(
        [channels.Reply(channel="telegram", text="oui", ticket=TICKET, title="Le header")],
        error="403 API token does not have access",
    )
    assert _answers(runner).written == []
    assert "403" in stub.said[0]


@case
def a_blocked_ticket_travels_with_its_question_and_its_link() -> None:
    sent: list[dict[str, Any]] = []
    runner = Runner.__new__(Runner)
    runner._journals = {}
    runner.config = _config(
        '[notify]\ndesktop = false\n\n[notify.telegram]\ntoken = "123:abc"\nchat = "42"\n'
    )
    runner.dry_run = False
    runner.quiet = True
    ticket = type(
        "T",
        (),
        {
            "page": store.Page(id=TICKET, url="https://board.invalid/t", title="Le header"),
            "id": TICKET,
            "title": "Le header",
            "url": "https://board.invalid/t",
        },
    )()

    original = channels.announce
    channels.announce = lambda settings, text, **rest: sent.append({"text": text, **rest})  # type: ignore[assignment]  # a double: what was sent is kept
    try:
        with _state_home():
            runner._tell(
                "blocked",
                ticket,
                "blocked",
                "Which header — the dashboard one or the public site?",
                ask=True,
            )
    finally:
        channels.announce = original

    assert len(sent) == 1
    message = sent[0]
    assert message["text"].startswith("🙋 Stuck · Le header"), "the comment's own verdict"
    assert "Which header" in message["text"], "the agent's question, not the runner's summary"
    assert "https://board.invalid/t" in message["text"], "a notification you have to go and find"
    assert "An answer here" not in message["text"], "the question says how to answer it"
    assert message["ask"] is True and message["ticket"] == TICKET


@case
def a_finished_ticket_travels_with_the_first_lines_of_its_result() -> None:
    sent: list[dict[str, Any]] = []
    runner = Runner.__new__(Runner)
    runner._journals = {}
    runner.config = _config(
        '[notify]\ndesktop = false\n\n[notify.telegram]\ntoken = "123:abc"\nchat = "42"\n'
    )
    runner.dry_run = False
    runner.quiet = True
    ticket = type(
        "T",
        (),
        {
            "page": store.Page(id=TICKET, url="https://board.invalid/t", title="Post LinkedIn"),
            "id": TICKET,
            "title": "Post LinkedIn",
            "url": "https://board.invalid/t",
        },
    )()
    original = channels.announce
    channels.announce = lambda settings, text, **rest: sent.append({"text": text, **rest})  # type: ignore[assignment]  # a double: what was sent is kept
    try:
        with _state_home():
            runner._tell(
                "done",
                ticket,
                "read",
                "In the page",
                result="# Trois choses\n\n**Petit**, souvent.\n\nSeul.\n\nLa quatrième ligne.",
            )
    finally:
        channels.announce = original
    assert len(sent) == 1
    text = sent[0]["text"]
    assert "Trois choses\nPetit, souvent.\nSeul." in text, text
    assert "La quatrième ligne." not in text and "**" not in text


@case
def nothing_is_sent_anywhere_during_a_dry_run() -> None:
    sent: list[str] = []
    runner = Runner.__new__(Runner)
    runner._journals = {}
    runner.config = _config('[notify.telegram]\ntoken = "123:abc"\nchat = "42"\n')
    runner.dry_run = True
    runner.quiet = True
    ticket = type(
        "T",
        (),
        {
            "page": store.Page(id=TICKET, url="u", title="t"),
            "title": "t",
            "url": "u",
        },
    )()
    original = channels.announce
    channels.announce = lambda settings, text, **rest: sent.append(text)  # type: ignore[assignment]  # a double: what was sent is kept
    try:
        runner._tell("done", ticket, "review", "branch")
    finally:
        channels.announce = original
    assert sent == []


@contextmanager
def _notifying(*, missing: str = "") -> Iterator[list[list[str]]]:
    """The tools a notification uses, replaced by a note of what they were asked.

    One of them can be taken away, because on a real machine one of them is: a
    box with no `gdbus`, a session with no `xdg-open`. None of that is allowed
    to cost the notification itself.
    """
    launched: list[list[str]] = []
    tools = ("notify-send", "gdbus", "dbus-monitor", "xdg-open")
    found = {name: f"/usr/bin/{name}" for name in tools if name != missing}

    def run(command: list[str], **rest: Any) -> subprocess.CompletedProcess[str]:
        launched.append(command)
        return subprocess.CompletedProcess(command, 0, "", "")

    originals = (shutil.which, subprocess.run, subprocess.Popen)
    shutil.which = lambda name: found.get(name)  # type: ignore[assignment]  # a double: only the tools found
    subprocess.run = run  # type: ignore[assignment]  # a double: what was launched is kept
    subprocess.Popen = lambda command, **rest: launched.append(command)  # type: ignore[assignment, misc]  # a double: what was launched is kept
    try:
        yield launched
    finally:
        shutil.which, subprocess.run, subprocess.Popen = originals  # type: ignore[misc]  # the real ones, put back


@case
def a_desktop_notification_takes_you_to_the_ticket_it_names() -> None:
    """A line on screen you cannot follow is a title you then go and hunt for."""
    with _notifying() as launched:
        assert notify.send("Blocked · Le header", "Which header?", link="https://board.invalid/t")
    assert len(launched) == 1, "the plain notification is not sent on top of the clickable one"
    command = launched[0]
    assert command[1:3] == ["-m", "ponos.notify"], (
        "the click is waited for beside the run, never inside it"
    )
    assert command[3:] == [
        "https://board.invalid/t",
        "Blocked · Le header",
        "Which header?",
        "normal",
        "Open the ticket",
        "plain",
    ]

    with _notifying() as launched:
        notify.send(
            "To review · t",
            "PR #42",
            link="https://board.invalid/t",
            warning=True,
            buttons=(
                ("See the PR", "https://github.com/o/r/pull/42"),
                ("Open the ticket", "https://board.invalid/t"),
            ),
        )
    assert launched[0][8:] == [
        "warning",
        "See the PR",
        "https://github.com/o/r/pull/42",
        "Open the ticket",
        "https://board.invalid/t",
    ], "each button travels to the child with where it goes"


@case
def a_notification_with_nowhere_to_go_is_a_notification_all_the_same() -> None:
    for tool in ("gdbus", "dbus-monitor", "xdg-open"):
        with _notifying(missing=tool) as launched:
            assert notify.send("Ready to review · t", "branch", link="https://board.invalid/t")
        assert launched[0][0] == "/usr/bin/notify-send", f"sent anyway, without {tool}"

    with _notifying() as launched:
        assert notify.send("Ponos updated", "0.4.0")
    assert launched[0][0] == "/usr/bin/notify-send", "nothing to open, so nothing to follow"

    with _notifying(missing="notify-send") as launched:
        assert notify.send("Ponos updated", "0.4.0") is False
    assert launched == []


@case
def the_notification_posted_over_dbus_is_the_one_notify_send_would_have_sent() -> None:
    posted: list[list[str]] = []
    original = subprocess.run

    def run(command: list[str], **rest: Any) -> subprocess.CompletedProcess[str]:
        posted.append(command)
        return subprocess.CompletedProcess(command, 0, "(uint32 42,)\n", "")

    subprocess.run = run  # type: ignore[assignment]  # a double: what was launched is kept
    try:
        assert notify._post("Blocked · t", '42 "why"', urgent=True, warning=True) == "42"
        assert (
            notify._post(
                "To review · t",
                "PR #42",
                urgent=False,
                buttons=(("See the PR", "https://github.com/o/r/pull/42"),),
            )
            == "42"
        )
    finally:
        subprocess.run = original
    command = posted[0]
    assert "--" in command, "`-1` is an expiry, and gdbus would read it as an option"
    assert command[command.index("--") + 1 :] == [
        '"Ponos"',
        "0",
        '"dialog-warning"',
        '"Blocked · t"',
        '"42 \\"why\\""',
        '["default", "Open the ticket"]',
        "{'urgency': <byte 2>}",
        "-1",
    ], "a body is a string, even when it reads like a number"
    command = posted[1]
    tail = command[command.index("--") + 1 :]
    assert tail[2] == f'"{notify.ICON}"', "Ponos's own icon, not the information sign"
    assert tail[5] == '["default", "Open the ticket", "open-0", "See the PR"]'
    assert tail[6] == "{'urgency': <byte 1>}"


@case
def the_icon_of_ponos_falls_back_on_the_system_ones() -> None:
    assert notify.ICON.is_file(), "the mascot's icon ships with the runner"
    assert notify._icon(False) == str(notify.ICON)
    assert notify._icon(True) == "dialog-warning", "a failure says so by its icon"
    original = notify.ICON
    notify.ICON = original.with_name("missing.png")
    try:
        assert notify._icon(False) == "dialog-information"
    finally:
        notify.ICON = original


@case
def only_a_click_opens_the_page_and_a_dismissal_never_does() -> None:
    """`dbus-monitor` says it over several lines, and about every notification."""

    def watching(*lines: str) -> Any:
        return type("W", (), {"stdout": iter(lines)})()

    clicked = watching(
        "signal ... interface=org.freedesktop.Notifications; member=ActionInvoked\n",
        "   uint32 7\n",
        '   string "default"\n',
    )
    assert notify._clicked(clicked, "7") == ("default", ""), "no token: GNOME before 46"

    button = watching(
        "signal ... interface=org.freedesktop.Notifications; member=ActivationToken\n",
        "   uint32 7\n",
        '   string "token"\n',
        "signal ... interface=org.freedesktop.Notifications; member=ActionInvoked\n",
        "   uint32 7\n",
        '   string "open-0"\n',
    )
    assert notify._clicked(button, "7") == ("open-0", "token"), "which button, and its token"

    dismissed = watching(
        "signal ... interface=org.freedesktop.Notifications; member=NotificationClosed\n",
        "   uint32 7\n",
        "   uint32 2\n",
    )
    assert notify._clicked(dismissed, "7") == ("", "")

    somebody_else = watching(
        "signal ... interface=org.freedesktop.Notifications; member=ActionInvoked\n",
        "   uint32 9\n",
        '   string "default"\n',
    )
    assert notify._clicked(somebody_else, "7") == ("", ""), "another application's notification"

    theirs_then_ours = watching(
        "signal ... interface=org.freedesktop.Notifications; member=ActivationToken\n",
        "   uint32 9\n",
        '   string "not-ours"\n',
        "signal ... interface=org.freedesktop.Notifications; member=ActivationToken\n",
        "   uint32 7\n",
        '   string "gnome-shell/Ponos/1234-5-salva_TIME0"\n',
        "signal ... interface=org.freedesktop.Notifications; member=ActionInvoked\n",
        "   uint32 7\n",
        '   string "default"\n',
    )
    assert notify._clicked(theirs_then_ours, "7") == (
        "default",
        "gnome-shell/Ponos/1234-5-salva_TIME0",
    ), "the token of our notification, never another application's"


@case
def a_ticket_notification_carries_its_page_to_the_screen_too() -> None:
    seen: list[dict[str, Any]] = []
    runner = Runner.__new__(Runner)
    runner._journals = {}
    runner.config = _config("")
    runner.dry_run = False
    runner.quiet = True
    ticket = type(
        "T",
        (),
        {
            "page": store.Page(id=TICKET, url="https://board.invalid/t", title="t"),
            "id": TICKET,
            "title": "t",
            "url": "https://board.invalid/t",
        },
    )()
    original = notify.send
    notify.send = lambda title, body, **rest: seen.append({"title": title, **rest})  # type: ignore[assignment]  # a double: what was sent is kept
    try:
        with _state_home():
            runner._tell("done", ticket, "review", "branch")
    finally:
        notify.send = original
    assert seen == [
        {
            "title": "To review",
            "urgent": False,
            "warning": False,
            "link": "https://board.invalid/t",
            "action": "Open the ticket",
            "buttons": (),
        }
    ]

    seen.clear()
    runner.config.runner.language = "fr"
    notify.send = lambda title, body, **rest: seen.append({"title": title, **rest})  # type: ignore[assignment]  # a double: what was sent is kept
    try:
        with _state_home():
            runner._tell("done", ticket, "review", "branch")
    finally:
        notify.send = original
    assert seen[0]["title"] == "À relire" and seen[0]["action"] == "Ouvrir le ticket"

    seen.clear()
    pull = "https://github.com/o/r/pull/42"
    notify.send = lambda title, body, **rest: seen.append({"title": title, "body": body, **rest})  # type: ignore[assignment]  # a double: what was sent is kept
    try:
        with _state_home():
            runner._tell(
                "done",
                ticket,
                "review",
                f"PR #42 · 3 commits · 4 minutes · 0,82 $\nDone.\n{pull}",
                project="Leadz",
                facts=("PR #42", "3 commits"),
                summary="Done.",
                pull_request=pull,
            )
            runner._tell("blocked", ticket, "blocked", "Which one?", ask=True, summary="Which one?")
            runner._tell("failed", ticket, "failed", "It broke.")
    finally:
        notify.send = original
    review, blocked, failed = seen
    assert review["title"] == "À relire — Leadz"
    assert review["body"] == "t\nDone.", "no address, price, or duration"
    assert review["buttons"] == (
        ("Voir la PR", pull),
        ("Ouvrir le ticket", "https://board.invalid/t"),
    )
    assert blocked["title"] == "Ponos a une question" and blocked["urgent"] is True
    assert blocked["body"] == "t\nWhich one?\nRéponds dans le ticket"
    assert failed["urgent"] is False and failed["warning"] is True, "a failure goes away by itself"
    assert failed["buttons"] == ()


@case
def a_desktop_notification_says_what_happened_where_and_what_to_do() -> None:
    """The comment's words do not fit a desktop: see `Voice.desktop`."""
    said = voice.Voice("fr")
    title, body = said.desktop(
        "review",
        "Leadz — [Audit] Tester l'app en prod via Claude in Chrome (créer, modifier, supprimer)",
        project="Leadz",
        summary="Le formulaire est refait : puces pour la catégorie et le type, bouton désactivé "
        "sans titre, message d'erreur sous chaque champ et focus sur le premier champ fautif.",
    )
    assert title == "À relire — Leadz", "the event and the project, the whole of a lock screen"
    ticket, sentence = body.split("\n")
    assert ticket == "[Audit] Tester l'app en prod via Claude in Chrome (créer…", ticket
    assert len(ticket) <= voice.TITLE + 1, "the title is cut on a word, with an ellipsis"
    assert sentence.endswith("…") and len(sentence) <= voice.GIST + 1, sentence
    assert sentence.startswith("Le formulaire est refait : puces"), "French spacing is kept"
    assert not sentence[:-1].endswith(" "), "cut on a word"

    # Markdown, addresses and markup, none of which a desktop can draw or follow.
    title, body = said.desktop(
        "review",
        "Leadz — Fix `the` form",
        project="Leadz",
        summary="Done in **two** steps, see [the doc](https://x.y/doc) and "
        "https://github.com/o/r/pull/9 — <b>Tom</b> & `snake_case` kept.",
    )
    assert title == "À relire — Leadz"
    assert body == (
        "Fix the form\n"
        "Done in two steps, see the doc and — &lt;b&gt;Tom&lt;/b&gt; &amp; snake_case kept."
    ), body
    assert "http" not in body and "`" not in body and "**" not in body

    # A question, said as one, without the options it cannot be answered with.
    title, body = said.desktop("blocked", "Ponos — Which header?", summary="Quel en-tête ?")
    assert title == "Ponos a une question — Ponos"
    assert body == "Which header?\nQuel en-tête ?\nRéponds dans le ticket"
    assert voice.Voice("en").desktop("blocked", "t", summary="x") == (
        "Ponos has a question",
        "t\nx\nAnswer in the ticket",
    )

    # Never a bare "Ponos" with nothing under it, and a sentence even when the
    # session said none.
    assert said.desktop("failed", "Adam — Corriger le formulaire") == (
        "Ticket en erreur — Adam",
        "Corriger le formulaire\nLe travail s'est arrêté sur une erreur",
    )
    assert said.desktop("review", "Adam — Corriger le formulaire", project="Adam") == (
        "À relire — Adam",
        "Corriger le formulaire\nUne pull request est prête",
    )
    assert said.desktop("merged", "Adam — Une tâche", project="Adam")[0] == "Ticket terminé — Adam"
    assert said.desktop("prepared", "Portfolio — Une tâche")[0] == "À valider — Portfolio"
    assert said.desktop("read", "Résumé", project="Leadz")[0] == "À lire — Leadz"
    # No project to compare to: only a short prefix is taken for one.
    assert said.desktop("failed", "Corriger le bug du formulaire - côté serveur")[0] == (
        "Ticket en erreur"
    )
    assert said.desktop("failed", "Corriger le bug du formulaire - côté serveur")[1].startswith(
        "Corriger le bug du formulaire - côté serveur\n"
    ), "the ticket's name is whole when it fits"


@case
def a_ticket_that_speaks_again_replaces_its_notification_instead_of_stacking(
    state_home: Path,
) -> None:
    posted: list[list[str]] = []
    original = subprocess.run

    def run(command: list[str], **rest: Any) -> subprocess.CompletedProcess[str]:
        posted.append(command)
        return subprocess.CompletedProcess(command, 0, "(uint32 7,)\n", "")

    subprocess.run = run  # type: ignore[assignment]  # a double: what was launched is kept
    try:
        assert (
            notify._post("t", "b", urgent=False, replaces="5", key="https://board.invalid/t") == "7"
        )
    finally:
        subprocess.run = original
    tail = posted[0][posted[0].index("--") + 1 :]
    assert tail[1] == "5", "posted over the ticket's last one"
    assert tail[6] == (
        "{'urgency': <byte 1>, 'x-canonical-private-synchronous': <\"https://board.invalid/t\">}"
    )

    assert notify._remembered("https://board.invalid/t") == {}
    notify._remember("https://board.invalid/t", "7", {})
    assert notify._remembered("https://board.invalid/t")["id"] == "7"
    assert notify._remembered("https://board.invalid/other") == {}

    with _notifying() as launched:
        notify.send("t", "b")
    assert "string:x-canonical-private-synchronous:" not in " ".join(launched[0])
    with _notifying(missing="gdbus") as launched:
        notify.send("t", "b", link="https://board.invalid/t")
    assert launched[0][launched[0].index("--hint") + 1] == (
        "string:x-canonical-private-synchronous:https://board.invalid/t"
    )


@contextmanager
def _journal() -> Iterator[list[str]]:
    """What the runner wrote to its journal meanwhile, as the lines it said."""
    said: list[str] = []

    class Kept(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            said.append(record.getMessage())

    handler = Kept()
    logging.getLogger("ponos").addHandler(handler)
    try:
        yield said
    finally:
        logging.getLogger("ponos").removeHandler(handler)


def _one(said: list[str], fragment: str) -> str:
    """The single line of the journal that holds `fragment`."""
    found = [line for line in said if fragment in line]
    assert len(found) == 1, (fragment, said)
    return found[0]


@case
def the_journal_says_which_way_each_desktop_notification_went() -> None:
    """The 13/11 diagnosis rebuilt the path by hand: `/proc`, the identifiers, `dbus-monitor`."""
    with _journal() as said, _notifying():
        notify.send("Blocked · t", "Which?", link="https://board.invalid/t")
    assert _one(said, "sent by") == (
        "notify: 'Blocked · t' sent by dbus+follow (https://board.invalid/t)"
    )

    with _journal() as said, _notifying(missing="dbus-monitor"):
        notify.send("Blocked · t", "Which?", link="https://board.invalid/t")
    assert (
        _one(said, "sent by") == "notify: 'Blocked · t' sent by notify-send (dbus-monitor missing)"
    )

    with _journal() as said, _notifying():
        notify.send("Ponos updated", "0.4.0")
    assert _one(said, "sent by").endswith("sent by notify-send (no link to follow)")

    def refused(command: list[str], **rest: Any) -> None:
        raise OSError("no such file")

    with _journal() as said, _notifying() as launched:
        subprocess.Popen = refused  # type: ignore[assignment, misc]  # a double: a child that cannot start, put back by `_notifying`
        assert notify.send("t", "b", link="https://board.invalid/t")
    assert launched[0][0] == "/usr/bin/notify-send"
    assert "sent by notify-send (the child could not be started: no such file)" in _one(
        said, "sent by"
    )

    with _journal() as said, _notifying(missing="notify-send"):
        assert notify.send("t", "b") is False
    assert _one(said, "sent by").endswith(
        "sent by nothing (no link to follow; notify-send is missing)"
    )
    assert len(said) == 1, "one line a notification"


class _Watcher:
    """`dbus-monitor` as `follow` reads it: lines, then nothing once terminated."""

    def __init__(self, *lines: str, hold: bool = False) -> None:
        self.ended = threading.Event()
        self.lines = lines
        self.hold = hold
        self.stdout = self._read()

    def _read(self) -> Iterator[str]:
        yield from self.lines
        if self.hold:
            self.ended.wait(5)

    def terminate(self) -> None:
        self.ended.set()


environments: list[dict[str, str]] = []


@contextmanager
def _following(
    watcher: _Watcher | None,
    *,
    posted: str = "7",
    code: int = 0,
    session: dict[str, str] | None = None,
) -> Iterator[tuple[list[str], list[list[str]]]]:
    """`follow` with its desktop replaced: the watcher, the identifier, `xdg-open`.

    The session's environment is replaced too, by `session` — what
    `systemctl --user show-environment` would have said — and the environment
    each opening was given is kept in `environments`.
    """
    opened: list[list[str]] = []
    environments.clear()

    class Opened:
        def __init__(self, command: list[str], **rest: Any) -> None:
            opened.append(command)
            environments.append(rest.get("env") or {})

        def wait(self, timeout: float | None = None) -> int:
            return code

    originals = (notify._watch, notify._post, notify._plain, subprocess.Popen, notify._session)
    notify._watch = lambda: watcher  # type: ignore[assignment, return-value]  # a double: the signals of the case
    notify._session = lambda: dict(session or {})  # a double: the user manager's environment
    notify._post = lambda *args, **rest: posted  # a double: the desktop's identifier
    notify._plain = lambda *args, **rest: ""  # a double: notify-send sent it
    subprocess.Popen = Opened  # type: ignore[assignment, misc]  # a double: what was opened is kept
    try:
        with _journal() as said:
            yield said, opened
    finally:
        notify._watch, notify._post, notify._plain, subprocess.Popen, notify._session = originals  # type: ignore[misc]  # the real ones, put back


_INVOKED = "signal ... interface=org.freedesktop.Notifications; member=ActionInvoked\n"
_CLOSED = "signal ... interface=org.freedesktop.Notifications; member=NotificationClosed\n"


@case
def the_child_says_what_was_clicked_and_what_opening_it_answered(state_home: Path) -> None:
    link = "https://board.invalid/t"
    pull = "https://github.com/o/r/pull/42"
    watcher = _Watcher(_INVOKED, "   uint32 7\n", '   string "open-0"\n')
    with _following(watcher, code=3) as (said, opened):
        notify.follow(link, "t", "b", urgent=False, buttons=(("See the PR", pull),))
    assert opened == [["xdg-open", pull]]
    assert said == [
        f"notify: {link}: posted as 7, followed",
        f"notify: {link}: 'open-0' clicked, xdg-open {pull}",
        f"notify: {link}: xdg-open returned 3",
    ]

    with _following(_Watcher(_CLOSED, "   uint32 7\n", "   uint32 2\n")) as (said, opened):
        notify.follow(link, "t", "b", urgent=False)
    assert opened == []
    assert said[-1] == f"notify: {link}: closed without a click"


_GRAPHICAL = ("DISPLAY", "WAYLAND_DISPLAY", "XDG_CURRENT_DESKTOP", "XDG_SESSION_TYPE")


@contextmanager
def _without_a_display() -> Iterator[None]:
    """The daemon started before the desktop session: a bus, and no display."""
    kept = {name: os.environ.pop(name) for name in _GRAPHICAL if name in os.environ}
    try:
        yield
    finally:
        for name in _GRAPHICAL:
            os.environ.pop(name, None)
        os.environ.update(kept)


@case
def a_click_opens_its_page_on_the_display_and_in_front(state_home: Path) -> None:
    """A daemon started before GNOME has no display; the desktop's token raises the window.

    `xdg-open` inherits the daemon's environment, which systemd gave it before
    the session imported `DISPLAY` and `WAYLAND_DISPLAY`: a browser that has to
    open a window has nowhere to draw it. And under Wayland a window opened
    without the token GNOME handed over with the click stays behind the others.
    """
    link = "https://board.invalid/t"
    watcher = _Watcher(
        "signal ... interface=org.freedesktop.Notifications; member=ActivationToken\n",
        "   uint32 7\n",
        '   string "gnome-shell/Ponos/1234"\n',
        _INVOKED,
        "   uint32 7\n",
        '   string "default"\n',
    )
    session = {
        "DISPLAY": ":0",
        "WAYLAND_DISPLAY": "wayland-0",
        "XDG_CURRENT_DESKTOP": "ubuntu:GNOME",
        "XDG_SESSION_TYPE": "wayland",
        "PATH": "/somewhere/else",
    }
    with _without_a_display(), _following(watcher, session=session) as (said, opened):
        os.environ["XDG_SESSION_TYPE"] = "x11"  # what the process has, it keeps
        notify.follow(link, "t", "b", urgent=False)
    assert opened == [["xdg-open", link]]
    given = environments[0]
    assert given["XDG_ACTIVATION_TOKEN"] == "gnome-shell/Ponos/1234"
    assert given["DESKTOP_STARTUP_ID"] == "gnome-shell/Ponos/1234"
    assert given["DISPLAY"] == ":0"
    assert given["WAYLAND_DISPLAY"] == "wayland-0"
    assert given["XDG_CURRENT_DESKTOP"] == "ubuntu:GNOME"
    assert given["XDG_SESSION_TYPE"] == "x11", "only what is missing is taken"
    assert given["PATH"] == os.environ["PATH"], "nothing but the four"
    assert (
        f"notify: {link}: DISPLAY, WAYLAND_DISPLAY, XDG_CURRENT_DESKTOP taken from systemd" in said
    )
    assert f"notify: {link}: 'default' clicked, xdg-open {link} with an activation token" in said

    # A user manager that does not answer opens all the same, as before.
    plain = _Watcher(_INVOKED, "   uint32 7\n", '   string "default"\n')
    with _without_a_display(), _following(plain) as (said, opened):
        notify.follow(link, "t", "b", urgent=False)
    assert opened == [["xdg-open", link]]
    assert "DISPLAY" not in environments[0]
    assert "XDG_ACTIVATION_TOKEN" not in environments[0]


@case
def the_graphical_session_is_read_from_the_user_manager() -> None:
    original = subprocess.run
    asked: list[list[str]] = []

    def run(command: list[str], **rest: Any) -> subprocess.CompletedProcess[str]:
        asked.append(command)
        return subprocess.CompletedProcess(
            command,
            0,
            "DISPLAY=:0\nWAYLAND_DISPLAY=wayland-0\nXDG_CURRENT_DESKTOP=ubuntu:GNOME\n"
            "HOME=/home/someone\nLANG=fr_FR.UTF-8\n",
            "",
        )

    subprocess.run = run  # type: ignore[assignment]  # a double: systemctl answering
    try:
        found = notify._session()
    finally:
        subprocess.run = original
    assert asked == [["systemctl", "--user", "show-environment"]]
    assert found == {
        "DISPLAY": ":0",
        "WAYLAND_DISPLAY": "wayland-0",
        "XDG_CURRENT_DESKTOP": "ubuntu:GNOME",
    }

    def refused(command: list[str], **rest: Any) -> subprocess.CompletedProcess[str]:
        raise FileNotFoundError("systemctl")

    subprocess.run = refused  # type: ignore[assignment]  # a double: no systemd at all
    try:
        assert notify._session() == {}
    finally:
        subprocess.run = original


@case
def the_child_says_when_its_hour_ran_out(state_home: Path) -> None:
    original = notify.LIFETIME
    notify.LIFETIME = 0
    try:
        with _following(_Watcher(hold=True)) as (said, opened):
            notify.follow("https://board.invalid/t", "t", "b", urgent=False)
    finally:
        notify.LIFETIME = original
    assert opened == []
    assert said[-1] == "notify: https://board.invalid/t: no click within 0 s, no longer followed"


@case
def a_notification_gdbus_refused_is_written_with_what_gdbus_said(state_home: Path) -> None:
    original = subprocess.run

    def run(command: list[str], **rest: Any) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(
            command, 1, "", "Error: GDBus.Error:org.freedesktop.DBus.Error.ServiceUnknown\n"
        )

    subprocess.run = run  # type: ignore[assignment]  # a double: gdbus refusing
    try:
        with _journal() as said:
            assert notify._post("t", "b", urgent=False, key="https://board.invalid/t") == ""
    finally:
        subprocess.run = original
    assert said == [
        "notify: https://board.invalid/t: gdbus refused the notification (exit 1): "
        "Error: GDBus.Error:org.freedesktop.DBus.Error.ServiceUnknown"
    ]

    with _following(_Watcher(), posted="") as (said, opened):
        notify.follow("https://board.invalid/t", "t", "b", urgent=False)
    assert said == [
        "notify: https://board.invalid/t: the notification was not posted, "
        "fell back on notify-send (sent)"
    ]
    with _following(None) as (said, opened):
        notify.follow("https://board.invalid/t", "t", "b", urgent=False)
    assert said == [
        "notify: https://board.invalid/t: dbus-monitor could not start, "
        "fell back on notify-send (sent)"
    ]


@case
def the_detached_child_writes_to_ponos_log(state_home: Path) -> None:
    """Its standard output is thrown away: the journal is the only place it is heard."""
    empty = Path(tempfile.mkdtemp())
    environment = {
        **os.environ,
        "PATH": str(empty),  # no dbus-monitor, no notify-send
        "PYTHONPATH": str(ROOT / "src"),
    }
    subprocess.run(
        [sys.executable, "-m", "ponos.notify", "https://board.invalid/t", "t", "b", "normal"],
        env=environment,
        check=True,
        timeout=60,
    )
    written = (state_home / "logs" / "ponos.log").read_text()
    assert (
        "notify: https://board.invalid/t: dbus-monitor could not start, "
        "fell back on notify-send (notify-send is missing)" in written
    ), written


@case
def switched_off_desktop_notifications_are_said_once_a_day() -> None:
    """On 13/11 `desktop = false` had been there since 2/10, and only config.toml said so."""
    runner = Runner.__new__(Runner)
    runner.config = _config("[notify]\ndesktop = false\n")
    runner.dry_run = False
    original = notify.send
    notify.send = lambda *args, **rest: _never_sent()  # a double: never called
    try:
        with _journal() as said:
            runner._notify("t", "b")
            runner._notify("t", "b")
            runner.__dict__["_desktop_off_said"] = "2026-01-01"
            runner._notify("t", "b")
    finally:
        notify.send = original
    assert said == ["notify: desktop notifications are off (notify.desktop = false)"] * 2, said


def _never_sent() -> bool:
    raise AssertionError("a switched-off notification was sent")


@case
def the_icon_of_ponos_is_cut_out_in_the_sizes_a_desktop_asks_for() -> None:
    """An opaque square is drawn by a desktop as a black one."""
    import struct

    for size in (48, 64, 128, 256):
        data = (notify.ICON.parent / f"ponos-{size}.png").read_bytes()
        width, height, depth, colour = struct.unpack(">IIBB", data[16:26])
        assert (width, height) == (size, size) and colour == 6, "RGBA, so with an alpha channel"
    assert notify.ICON.name == "ponos-256.png"


def _png_pixels(data: bytes) -> list[tuple[int, int, int, int]]:
    """The pixels of an 8-bit RGB or RGBA PNG, unfiltered — enough to read a colour."""
    import struct
    import zlib

    width, height, depth, colour = struct.unpack(">IIBB", data[16:26])
    assert depth == 8 and colour in (2, 6), "an 8-bit RGB or RGBA PNG"
    step = 4 if colour == 6 else 3
    chunks, at = b"", 8
    while at < len(data):
        length, kind = struct.unpack(">I4s", data[at : at + 8])
        if kind == b"IDAT":
            chunks += data[at + 8 : at + 8 + length]
        at += 12 + length
    raw, stride, rows, previous = zlib.decompress(chunks), width * step, [], bytearray(width * step)
    for y in range(height):
        kind, line = (
            raw[y * (stride + 1)],
            bytearray(raw[y * (stride + 1) + 1 : (y + 1) * (stride + 1)]),
        )
        for x in range(stride):
            left = line[x - step] if x >= step else 0
            up, corner = previous[x], previous[x - step] if x >= step else 0
            if kind == 1:
                line[x] = (line[x] + left) & 255
            elif kind == 2:
                line[x] = (line[x] + up) & 255
            elif kind == 3:
                line[x] = (line[x] + (left + up) // 2) & 255
            elif kind == 4:
                guess = left + up - corner
                near = min(
                    (abs(guess - left), left),
                    (abs(guess - up), up),
                    (abs(guess - corner), corner),
                    key=lambda pair: pair[0],
                )
                line[x] = (line[x] + near[1]) & 255
        rows.append(line)
        previous = line
    return [
        (row[x], row[x + 1], row[x + 2], row[x + 3] if step == 4 else 255)
        for row in rows
        for x in range(0, stride, step)
    ]


@case
def the_icon_of_a_notification_is_the_orange_logo_and_the_mascot_script_draws_it() -> None:
    """The desktop icons were cut by hand once, and stayed blue when the robot went orange.

    They are the logo, like the app icons are, so `scripts/mascot.mjs` writes
    them with the rest — and a vivid pixel of the logo is Hermez orange, red
    well above blue, never the blue it used to be.
    """
    for size in (48, 256):
        pixels = _png_pixels((notify.ICON.parent / f"ponos-{size}.png").read_bytes())
        vivid = [(r, g, b) for r, g, b, a in pixels if a > 200 and max(r, g, b) - min(r, g, b) > 80]
        assert vivid, f"ponos-{size}.png has no colour at all"
        orange = sum(1 for r, g, b in vivid if r > b + 60)
        assert orange > len(vivid) * 0.6, (
            f"ponos-{size}.png is not the orange logo ({orange}/{len(vivid)})"
        )
    script = (ROOT / "scripts/mascot.mjs").read_text(encoding="utf-8")
    assert "'src', 'ponos', 'icons'" in script, "the desktop icons are not written from the logo"


@case
def the_app_icons_that_may_be_drawn_on_any_ground_are_cut_out_not_black_squares() -> None:
    """Chrome drew the installed app on a black square: the "any" icons had a #141414 ground.

    An "any" icon is drawn as it is, so it is RGBA: the head on a rounded square
    of stone, with transparent corners and a margin around it; the maskable one
    and the iOS one keep the stone to the edge (the platform crops or fills
    them), the same for both and the manifest's.
    """
    pwa = ROOT / "apps/console/public/pwa"
    manifest = json.loads(
        (ROOT / "apps/console/public/manifest.webmanifest").read_text(encoding="utf-8")
    )
    kept = {icon["src"].rsplit("/", 1)[1] for icon in manifest["icons"] if icon["purpose"] == "any"}
    assert kept == {"icon-192.png", "icon-512.png"}, kept
    for name in sorted(kept):
        assert (pwa / name).read_bytes()[25] == 6, f"{name} has no alpha channel"
        pixels = _png_pixels((pwa / name).read_bytes())
        side = int(len(pixels) ** 0.5)
        for x, y in ((0, 0), (side - 1, 0), (0, side - 1), (side - 1, side - 1)):
            assert pixels[y * side + x][3] == 0, f"{name} has an opaque corner at {x},{y}"
        margin = side // 40
        edge = [pixels[y * side + x] for y in (margin,) for x in range(side)]
        assert all(p[3] == 0 for p in edge), f"{name}: the square touches the top edge"
    grounds = set()
    for name in ("icon-maskable-512.png", "apple-touch-icon.png"):
        pixels = _png_pixels((pwa / name).read_bytes())
        assert all(p[3] == 255 for p in pixels[:64]), f"{name} must keep a plain ground"
        grounds.add(pixels[0])
    assert len(grounds) == 1, f"the maskable and the iOS icon differ in ground: {grounds}"
    colour = "#{:02x}{:02x}{:02x}".format(*grounds.pop()[:3])
    assert colour == manifest["background_color"] == manifest["theme_color"], colour


# -- the bell ----------------------------------------------------------------


@case
def only_the_moments_that_need_you_ring_the_bell() -> None:
    from ponos import notifications

    assert notifications.kind_of("review") == "review"
    assert notifications.kind_of("failed") == "failed"
    assert notifications.kind_of("blocked", "session.question") == "question"
    assert notifications.kind_of("blocked", "worktree.interrupted") == "question"
    assert notifications.kind_of("blocked", "merge.checks-failed") == "ci"
    assert notifications.kind_of("blocked", "merge.refused") == "blocked"
    assert notifications.kind_of("blocked") == "question", (
        "a stop with no cause is a question asked"
    )
    for routine in ("published", "merged", "read", "prepared", "waiting", "requeued"):
        assert notifications.kind_of(routine) == "", routine


@case
def the_bell_keeps_what_is_unread_once_and_forgets_what_was_read_after_thirty_days(
    state_home: Path,
) -> None:
    from ponos import notifications

    notifications.add("question", "a", "Le header")
    notifications.add("question", "a", "Le header")  # asked twice before anyone looked
    notifications.add("review", "b", "Le footer")
    notifications.add("routine", "a", "never")
    heard = _bell()
    assert heard["unread"] == 2
    assert [item["kind"] for item in heard["items"]] == ["review", "question"], "newest first"
    assert [item["count"] for item in heard["items"]] == [1, 1]
    assert all(item["read"] is False for item in heard["items"])

    notifications.read(heard["items"][0]["id"])
    assert _bell()["unread"] == 1
    notifications.add("review", "b", "Le footer")  # read: a new one may ring
    assert _bell()["unread"] == 2

    notifications.read()
    heard = _bell()
    assert heard["unread"] == 0 and all(i["read"] for i in heard["items"])
    assert [item["count"] for item in heard["items"]] == [2, 1]

    old = (datetime.now(UTC) - timedelta(days=31)).isoformat(timespec="seconds")
    with db.transaction() as connection:
        connection.execute("UPDATE notifications SET read_at = ? WHERE ticket = 'a'", (old,))
    notifications.read()
    assert [i["ticket"] for i in _bell()["items"]] == ["b"], (
        "read more than thirty days ago: purged"
    )


@case
def the_bell_says_a_ticket_once_however_many_times_it_rang(state_home: Path) -> None:
    """Four questions, each answered in turn, are one line — and one ticket waiting."""
    from ponos import notifications

    for _ in range(4):
        notifications.add("question", "cpf", "Ajouter un diagnostic")
        notifications.read(_bell()["items"][0]["id"])
    notifications.add("review", "other", "Portfolio")
    notifications.add("question", "cpf", "Ajouter un diagnostic")
    heard = _bell()
    assert [(i["ticket"], i["kind"], i["count"]) for i in heard["items"]] == [
        ("cpf", "question", 5),
        ("other", "review", 1),
    ]
    assert heard["unread"] == 2, "tickets that wait, not notifications"

    notifications.add("ci", "cpf", "Ajouter un diagnostic")
    line = _bell()["items"][0]
    assert (line["kind"], line["count"]) == ("ci", 1), "the line says what it rang for last"
    notifications.read(line["id"])
    heard = _bell()
    assert heard["unread"] == 1, "reading the line reads all its ticket rang"
    assert [i["ticket"] for i in heard["items"] if not i["read"]] == ["other"]
    assert _bell(limit=1)["unread"] == 1


@case
def the_bell_lists_every_ticket_it_counts_however_old(state_home: Path) -> None:
    """Sixty tickets, three of the ten oldest unread: the badge says 3, the list shows them."""
    from ponos import notifications

    for number in range(60):
        notifications.add("review", f"t{number}", f"Ticket {number}")
    for number in range(60):
        if number not in (1, 4, 8):
            notifications.read(_bell(limit=60)["items"][59 - number]["id"])
    heard = _bell()
    assert heard["unread"] == 3
    assert len(heard["items"]) == notifications.LISTED
    assert [i["ticket"] for i in heard["items"] if not i["read"]] == ["t8", "t4", "t1"]
    assert [i["read"] for i in heard["items"][:3]] == [False] * 3, "what waits comes first"
    assert heard["items"][3]["ticket"] == "t59", "then the latest read"
    assert sum(not i["read"] for i in _bell(limit=2)["items"]) == 3, (
        "a short list still holds every ticket the badge counts"
    )


@case
def the_bell_lets_go_of_a_ticket_that_left_the_column_it_rang_for(state_home: Path) -> None:
    """Unblocked, merged, done: what rang for it no longer asks for anything."""
    from ponos import notifications

    notifications.add("question", "answered", "Les caps du moment")
    notifications.add("review", "merged", "Une page Objectifs")
    notifications.add("review", "reading", "Still to read")
    notifications.add("ci", "red", "Still red")
    notifications.add("failed", "shared", "Failed, on a board whose blocked and failed are one")
    notifications.add("blocked", "gone", "Not on the board any more")
    old = (datetime.now(UTC) - timedelta(minutes=10)).isoformat(timespec="seconds")
    with db.transaction() as connection:
        connection.execute("UPDATE notifications SET at = ?", (old,))
    # Rung a moment ago: the board read may not show the block yet.
    notifications.add("question", "early", "Asked just now")
    # Rung a moment ago too, but the board was edited after it: it is the move.
    notifications.add("question", "quick", "Answered at once")
    later = (datetime.now(UTC) + timedelta(minutes=1)).isoformat(timespec="seconds")

    notifications.settle(
        [
            {"id": "answered", "column": "done", "edited": old},
            {"id": "merged", "column": "done", "edited": old},
            {"id": "reading", "column": "review", "edited": old},
            {"id": "red", "column": "blocked", "edited": old},
            {"id": "shared", "column": "blocked", "edited": old},
            {"id": "early", "column": "running", "edited": old},
            {"id": "quick", "column": "ready", "edited": later.replace("+00:00", "Z")},
        ]
    )
    heard = _bell()
    unread = {item["ticket"] for item in heard["items"] if not item["read"]}
    assert unread == {"reading", "red", "shared", "gone", "early"}, unread
    assert heard["unread"] == 5
    assert len(heard["items"]) == 8, "read, not deleted"


@case
def a_question_a_review_and_a_failure_ring_the_bell_but_a_dry_run_does_not(
    state_home: Path,
) -> None:

    runner = Runner.__new__(Runner)
    runner._journals = {}
    runner.config = _config("")
    # The bell is what is under test: a real notification here would land on the
    # screen of whoever runs the suite, titled "Question · t".
    runner.config.notify.desktop = False
    runner.quiet = True
    ticket = type(
        "T",
        (),
        {
            "page": store.Page(id=TICKET, url="u", title="t"),
            "id": TICKET,
            "title": "t",
            "url": "u",
        },
    )()
    runner.dry_run = True
    runner._tell("done", ticket, "review", "branch")
    assert _bell()["unread"] == 0
    runner.dry_run = False
    runner._tell("done", ticket, "published", "merged")
    assert _bell()["unread"] == 0, "routine"
    runner._tell("blocked", ticket, "blocked", "Which?", ask=True, code="session.question")
    runner._tell("done", ticket, "review", "branch")
    assert [(i["kind"], i["read"]) for i in _bell()["items"]] == [("review", False)]
    assert _bell()["unread"] == 1, "one ticket waits"


# -- a ticket written from a phone ---------------------------------------------


class _Writing:
    """A board that remembers the rows written to it, and the projects it knows."""

    def __init__(self) -> None:
        self.rows: list[tuple[str, dict[str, Any]]] = []
        self.notes: list[str] = []

    def query(self, database_id: str) -> list[store.Page]:
        return [
            store.Page(id="p1", properties={}, title="Ponos", url=""),
            store.Page(id="p2", properties={}, title="Leadz", url=""),
        ]

    def schema(self, database_id: str) -> dict[str, str]:
        return {}

    def create_row(self, database_id: str, title: str, values: dict[str, Any] | None = None) -> str:
        self.rows.append((title, values or {}))
        return "new"

    def append_markdown(self, page_id: str, markdown: str) -> int:
        self.notes.append(markdown)
        return 1

    def page(self, page_id: str) -> store.Page:
        return store.Page(id=page_id, properties={}, title="", url="https://board.invalid/new")


class _Phone(channels.Channel):
    name = "telegram"

    def __init__(self, allowed: frozenset[str] = frozenset({"7"}), default: str = "") -> None:
        self.allowed = frozenset(allowed)
        self.default_project = default
        self.said: list[str] = []

    def acknowledge(self, reply: channels.Reply, text: str) -> bool:
        self.said.append(text)
        return True


def _writing(text: str, **channel: Any) -> tuple[_Writing, _Phone]:
    runner = Runner.__new__(Runner)
    runner.config = _config('[notify.telegram]\ntoken = "123:abc"\nchat = "42"\n')
    board = _Writing()
    runner.client = board  # type: ignore[assignment]  # a fake: the rows and the projects
    runner._workspace = workspace.Workspace(tickets="tickets-db", projects="projects-db")
    runner.dry_run = False
    runner.quiet = True
    phone = _Phone(**channel)
    command = channels.capture.parse(text)
    assert command is not None, text
    runner.ticketed(phone, channels.Reply(channel="telegram", text=text), command)
    return board, phone


@case
def a_ticket_command_is_read_off_the_first_words() -> None:
    parse = channels.capture.parse
    assert _found(parse("/ticket ponos fix it")).text == "ponos fix it"
    assert not _found(parse("/ticket ponos fix it")).ready
    assert _found(parse("/ticket! ponos fix it")).ready
    assert _found(parse("/ticket@my_bot ponos")).text == "ponos"
    assert _found(parse("Ticket: ponos fix it")).text == "ponos fix it"
    assert _found(parse("ticket!: ponos fix it")).ready
    assert parse("oui") is None
    assert parse("/tickets ponos") is None, "a longer word is another command"
    assert parse("the ticket: is open") is None, "only at the start of the message"


@case
def the_first_word_is_a_project_by_name_or_by_prefix() -> None:
    names = ["Ponos", "Leadz", "Portfolio"]
    project = channels.capture.project
    assert project("ponos fix the stop button", names) == ("Ponos", "fix the stop button")
    assert project("LEA add export", names) == ("Leadz", "add export")
    assert project("po fix it", names) == ("", "po fix it"), "two projects start with po"
    assert project("fix the button", names) == ("", "fix the button")
    assert project("p x", names) == ("", "p x"), "one letter is not an abbreviation"


@case
def a_ticket_command_writes_a_draft_and_tells_where(state_home: Path) -> None:
    board, phone = _writing("/ticket ponos le bouton Stop ne s'affiche pas sur mobile")
    title, values = board.rows[0]
    assert title == "le bouton Stop ne s'affiche pas sur mobile"
    assert values["Project"] == ["p1"]
    assert values["statut"] == "draft", "a draft is written in the drafts' status"
    assert "Ponos" in phone.said[0] and "https://board.invalid/new" in phone.said[0]


@case
def a_bang_puts_the_ticket_straight_in_ready(state_home: Path) -> None:
    board, _ = _writing("/ticket! ponos fix it")
    assert board.rows[0][1]["statut"] == "ready"


@case
def a_ticket_without_a_project_goes_to_the_default_one_or_asks(state_home: Path) -> None:
    board, phone = _writing("/ticket fix the footer", default="leadz")
    assert board.rows[0][1]["Project"] == ["p2"]
    board, phone = _writing("/ticket fix the footer")
    assert not board.rows and "Leadz" in phone.said[0], "the bot asks, naming the projects"


@case
def a_ticket_command_is_refused_where_nobody_is_named(state_home: Path) -> None:
    board, phone = _writing("/ticket ponos fix it", allowed=frozenset())
    assert not board.rows and "allowed_users" in phone.said[0]


@case
def a_long_message_keeps_its_first_line_as_the_title_and_the_rest_as_the_body(
    state_home: Path,
) -> None:
    board, _ = _writing("/ticket ponos fix the stop button\nit hides on mobile\nunder 400px")
    assert board.rows[0][0] == "fix the stop button"
    # The body is the mission of a page in two parts — see ticket_page.py.
    (note,) = board.notes
    assert note.startswith("## Mission\n\nfix the stop button\nit hides on mobile\nunder 400px\n\n")
    assert "## What was done" in note


@case
def a_voice_message_with_a_ticket_caption_is_transcribed() -> None:
    channel = telegram_channel.Telegram("token", "42", frozenset({"7"}))
    update = {
        "ok": True,
        "result": [
            {
                "update_id": 1,
                "message": {
                    "message_id": 5,
                    "chat": {"id": 42},
                    "from": {"id": 7},
                    "voice": {"file_id": "abc"},
                    "caption": "/ticket ponos",
                },
            },
            {
                "update_id": 2,
                "message": {
                    "message_id": 6,
                    "chat": {"id": 42},
                    "from": {"id": 8},
                    "text": "/ticket ponos not you",
                },
            },
        ],
    }
    with _api(telegram_channel, {"getUpdates": update}):
        incoming, _ = channel._fetch("", [])
    assert [message.audio for message in incoming] == ["abc"], "nobody outside allowed_users writes"
    assert incoming[0].text == "/ticket ponos"
