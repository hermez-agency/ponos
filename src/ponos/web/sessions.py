"""How long a sign-in lasts, and how every one of them is taken back at once.

The cookie a sign-in left used to be an HMAC of the email and the password,
and nothing else: good until the password changed, which in practice meant
forever — a cookie copied off a laptop opened the console a year later. It now
says when it was given, and is good for thirty days from the last time it was
used: a browser that comes back is given a fresh one, a day at a time, and one
left in a drawer runs out by itself.

Still nothing kept per browser. The cookie carries its date, signed, and what
signs it is a key drawn once and kept in `web/sessions` beside the token. That
is the whole of "sign out everywhere" (`revoke`): a new key, and every cookie
signed with the old one is a stranger — read again from the file whenever it
changes, so `ponos service run --sign-out-everywhere` reaches a console already
running. A restart still signs nobody out, and a new password still signs
everybody out, because what is signed includes it (`SignIn.proof`).

A console shared with others (`web/accounts.py`) gives each account's browser
a cookie that says whose it is — `a<id>.` before the date — signed from that
account's own proof. The console's own sign-in keeps the cookie it had, with no
prefix, so nobody signed in before accounts existed is signed out by them. An
account deleted is a holder `holder` finds nobody for: every one of its
sessions is refused from its next request on, and nobody else's is touched.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
from collections.abc import Callable
from pathlib import Path

from .. import disk
from ..config import state_dir

# Thirty days from the last request, and renewed at most once a day — a
# `Set-Cookie` on every answer of the API would be noise for no gain.
LIFETIME = 30 * 24 * 3600
RENEW_AFTER = 24 * 3600

_lock = threading.Lock()
_cached: tuple[tuple[int, int], str] | None = None


def key_path() -> Path:
    path = state_dir() / "web"
    disk.private_dir(path)
    return path / "sessions"


def _draw(path: Path) -> str:
    from ..disk import write_private  # 0600 from its first byte, as the token

    fresh = secrets.token_urlsafe(32)
    write_private(path, fresh + "\n")
    return fresh


def key() -> str:
    """The key the sessions are signed with: the one kept, or one drawn now."""
    global _cached
    path = key_path()
    with _lock:
        try:
            stat = path.stat()
            stamp = (stat.st_mtime_ns, stat.st_size)
            if _cached and _cached[0] == stamp:
                return _cached[1]
            kept = path.read_text(encoding="utf-8").strip()
        except OSError:
            kept, stamp = "", (0, 0)
        if not kept:
            kept = _draw(path)
            stat = path.stat()
            stamp = (stat.st_mtime_ns, stat.st_size)
        _cached = (stamp, kept)
        return kept


def revoke() -> None:
    """Sign every browser out: the sessions given so far are signed by nobody now."""
    global _cached
    with _lock:
        _draw(key_path())
        _cached = None
        # Signed out, and the vault with it — in this process; any other one
        # refuses the cookie before it asks whether the vault is open.
        _proven.clear()


def _signature(proof: str, issued: int) -> str:
    return hmac.new(key().encode(), f"{proof}\n{issued}".encode(), hashlib.sha256).hexdigest()


def issue(proof: str, now: float | None = None, holder: int = 0) -> str:
    """A session for the sign-in `proof` stands for, given now — of account `holder`, if any."""
    issued = int(time.time() if now is None else now)
    signed = f"{issued}.{_signature(proof, issued)}"
    return f"a{holder}.{signed}" if holder else signed


def _held(cookie: str) -> tuple[int, str]:
    """The account a cookie names — 0 for the console's own sign-in — and the rest of it."""
    if cookie.startswith("a"):
        number, _, rest = cookie[1:].partition(".")
        if number.isdigit() and int(number) > 0:
            return int(number), rest
        return -1, ""
    return 0, cookie


def holder(
    cookie: str, proof_of: Callable[[int], str | None], now: float | None = None
) -> tuple[int, int] | None:
    """Whose session `cookie` is, and when it was given — None for nobody's.

    `proof_of` says what an account's sessions are signed from, or None when
    there is no such account any more: which is how a deleted account's
    browsers are signed out, all of them, and only them.
    """
    account, _ = _held(cookie)
    if account <= 0:
        return None
    proof = proof_of(account)
    if proof is None:
        return None
    given = issued(proof, cookie, now, account)
    return None if given is None else (account, given)


def issued(proof: str, cookie: str, now: float | None = None, holder: int = 0) -> int | None:
    """When `cookie` was given, if it is a session of `proof` still alive — else None."""
    account, cookie = _held(cookie)
    if account != holder:
        return None
    stamp, _, signature = cookie.partition(".")
    if not stamp.isdigit() or not signature:
        return None
    given = int(stamp)
    moment = time.time() if now is None else now
    # Compared as bytes: what is offered came from a browser, and may hold
    # anything — `compare_digest` refuses a string outside ASCII.
    if not hmac.compare_digest(signature.encode(), _signature(proof, given).encode()):
        return None
    if moment - given > LIFETIME or given - moment > 60:
        return None
    return given


# -- a password typed lately: the vault unlocked ---------------------------------

# How long the vault stays unlocked while nobody uses it. A password typed — to
# sign in, or to unlock the vault — is taken as proof that the person is in
# front of the browser, and every write to the vault carries that proof this
# much further (`prove` again): the vault stays open while it is being used,
# and locks itself a quarter of an hour after the last thing done with it.
UNLOCKED_FOR = 15 * 60

_proven: dict[str, float] = {}


def _digest(cookie: str) -> str:
    return hashlib.sha256(cookie.encode()).hexdigest()


def prove(cookie: str, now: float | None = None) -> None:
    """The password was typed by whoever holds `cookie` — or the vault used — just now.

    Kept in memory, by digest, and nowhere else: the date a cookie carries
    says when it was given *or renewed*, and a cookie a day old is renewed by
    any request — it is no proof that anybody typed anything.
    """
    moment = time.time() if now is None else now
    with _lock:
        for known, at in list(_proven.items()):
            if moment - at > UNLOCKED_FOR:
                del _proven[known]
        _proven[_digest(cookie)] = moment


def proven(cookie: str, now: float | None = None) -> bool:
    """Whoever holds `cookie` unlocked the vault, and used it less than `UNLOCKED_FOR` ago."""
    moment = time.time() if now is None else now
    with _lock:
        at = _proven.get(_digest(cookie))
    return at is not None and moment - at <= UNLOCKED_FOR


def forget(cookie: str) -> None:
    """The vault locked again for whoever holds `cookie`: the password is asked anew."""
    with _lock:
        _proven.pop(_digest(cookie), None)
