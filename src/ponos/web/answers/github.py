"""The connection to GitHub."""

from __future__ import annotations

from typing import Literal

from .base import Shape, omitted

# -- GitHub --------------------------------------------------------------------


class GithubInstallation(Shape):
    """One account a GitHub App is installed on, and what it reaches there."""

    id: int
    account: str
    selection: str
    """`all`, or `selected` when the repositories were picked one by one."""
    repositories: list[str]
    error: str


class GithubApp(Shape):
    """A GitHub App this console created — names and places, never a key."""

    slug: str
    name: str
    owner: str
    url: str
    settings_url: str
    install_url: str
    installations: list[GithubInstallation]
    error: str


class Missing(Shape):
    permission: str
    level: str


class GithubTokenCheck(Shape):
    """What a personal access token was found to be able to do — see `github_token.check`."""

    login: str
    kind: Literal["classic", "fine-grained"]
    repositories: list[str]
    writable: list[str]
    missing: list[Missing]
    warnings: list[str]
    ok: bool


class GithubToken(Shape):
    """The token as the console shows it: where it comes from, never the value."""

    configured: bool
    source: str
    mode: str
    vault: str
    create_url: str
    check: GithubTokenCheck = omitted()
    error: str = omitted()


class Github(Shape):
    """The GitHub Apps this console created, and the token beside them."""

    apps: list[GithubApp]
    token: GithubToken


class GithubManifest(Shape):
    """What the page posts to GitHub to create an app: where, and the manifest."""

    action: str
    manifest: str
    state: str


class GithubTokenSaved(GithubTokenCheck):
    """A pasted token, checked: kept only when a code ticket can work with it."""

    saved: bool


class GithubTokenForgotten(Shape):
    forgotten: bool
    tokens_url: str
    """Where GitHub revokes it: forgetting it here does not."""


class GithubDisconnected(Shape):
    forgotten: str
    """The app's slug."""
    settings_url: str
    """Where GitHub deletes it: forgetting it here does not."""
