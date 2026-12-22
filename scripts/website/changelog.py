"""Le journal des nouveautés, `/changelog/`, depuis le CHANGELOG de Ponos.

Le CHANGELOG et ses images choisies restent dans Ponos, où une release les écrit : ce
module les prend à l'adresse que `site.toml` en donne (`source.provided`).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from website.common import (
    DOCS,
    FILM_SCRIPT,
    LANGS,
    MASCOT_VERSION,
    ORG,
    REPOSITORY,
    SITE,
    SITE_WORDS,
    WORDS,
    _chrome,
    _e,
    _head,
    _install_block,
    _prefix,
    _trail,
    format_date,
    illustrated,
    inline,
    share_card,
    sitemap_entry,
)
from website.source import PONOS, provided

ALTERNATES = {"en": "changelog/", "fr": "fr/changelog/", "x-default": "changelog/"}
CHANGELOG_SOURCE = f"{REPOSITORY}/blob/main/CHANGELOG.md"


# Les sortes d'entrée du changelog (Keep a Changelog), dans la langue de la page.
CHANGE_KINDS: dict[str, dict[str, str]] = {
    "en": {},
    "fr": {
        "Added": "Ajouts", "Changed": "Changements", "Fixed": "Corrections",
        "Security": "Sécurité", "Breaking": "Ruptures", "Removed": "Retraits",
        "Deprecated": "Dépréciations",
    },
}  # fmt: skip


# -- le journal des nouveautés ----------------------------------------------------------
#
# `/changelog/` et `/fr/changelog/` : chaque version publiée de CHANGELOG.md — jamais
# `[Unreleased]`, qui change à chaque pull request et rendrait le site périmé à chacune ;
# `scripts/release.py bump` la promeut, et le build suivant l'ajoute. D'une entrée, la page
# garde sa phrase en gras (ce qu'on peut faire de nouveau), et renvoie au fichier pour le
# détail ; les nouveautés marquantes ont leur image, nommée dans `changelog/highlights.json`
# (la version, un morceau de la phrase, la ligne `{{shot …}}` ou `{{film …}}` à poser sous
# elle). Une image annoncée pour une entrée qui n'existe pas arrête le build.

CHANGELOG_HEADING = re.compile(r"^## \[(?P<version>[^\]]+)\](?:\s*[-—]\s*(?P<date>\S+))?\s*$")


@dataclass
class Release:
    version: str
    date: str
    # (sorte d'entrée, [(phrase en gras, le reste)])
    kinds: list[tuple[str, list[str]]]


def load_changelog() -> list[Release]:
    """Les versions publiées, dans l'ordre du fichier : chaque entrée, ses lignes jointes."""
    releases: list[Release] = []
    current: Release | None = None
    open_entry = False
    for line in provided().changelog.read_text(encoding="utf-8").splitlines():
        heading = CHANGELOG_HEADING.match(line)
        if heading:
            version = heading.group("version")
            current = (
                None
                if version == "Unreleased"
                else Release(version, heading.group("date") or "", [])
            )
            if current:
                releases.append(current)
            open_entry = False
        elif current is None:
            continue
        elif line.startswith("### "):
            current.kinds.append((line[4:].strip(), []))
            open_entry = False
        elif line.startswith("- ") and current.kinds:
            current.kinds[-1][1].append(line[2:].strip())
            open_entry = True
        elif open_entry and line.startswith("  ") and not line.strip().startswith("- "):
            entries = current.kinds[-1][1]
            entries[-1] = f"{entries[-1]} {line.strip()}"
        else:
            open_entry = open_entry and bool(line.strip())
    return releases


def _lead(entry: str) -> str:
    """La phrase en gras qui ouvre une entrée — ou sa première phrase, s'il n'y en a pas."""
    found = re.match(r"\*\*(.+?)\*\*", entry)
    if found:
        return found.group(1).strip()
    first = re.split(r"(?<=[.!?])\s", entry, maxsplit=1)[0]
    if len(first) <= 240:
        return first
    # Une première phrase trop longue s'arrête au mot, sans laisser un `code` ou un gras ouvert.
    cut = first[:240].rsplit(" ", 1)[0].rstrip(",;:—–- ")
    if cut.count("`") % 2 or cut.count("**") % 2:
        cut = cut.replace("`", "").replace("**", "")
    return f"{cut} …"


def load_highlights() -> list[dict[str, str]]:
    data = json.loads(provided().highlights.read_text(encoding="utf-8"))
    assert isinstance(data, list)
    return [{str(k): str(v) for k, v in item.items()} for item in data]


def changelog_page(lang: str, releases: list[Release], highlights: list[dict[str, str]]) -> str:
    w = WORDS[lang]
    words = SITE_WORDS[lang]
    kinds = CHANGE_KINDS[lang]
    path = f"{_prefix(lang)}changelog/"
    url = f"{SITE}/{path}"
    placed: set[int] = set()
    sections: list[str] = []
    for release in releases:
        anchor = "v" + release.version.replace(".", "-")
        released = (
            f'<p class="release-date">{_e(words["released"])} <time datetime="{release.date}">'
            f"{format_date(release.date, lang)}</time></p>"
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", release.date)
            else ""
        )
        parts = [f'<h2 id="{anchor}">Ponos {_e(release.version)}</h2>\n{released}']
        # Une version qui a reçu plusieurs vagues d'entrées répète ses sortes : une liste par sorte.
        merged: dict[str, list[str]] = {}
        for kind, entries in release.kinds:
            merged.setdefault(kind, []).extend(entries)
        for kind, entries in merged.items():
            items: list[str] = []
            for entry in entries:
                lead = _lead(entry)
                figure = ""
                for n, item in enumerate(highlights):
                    if (
                        item["version"] == release.version
                        and item["match"] in lead
                        and n not in placed
                    ):
                        placed.add(n)
                        line = item[f"media_{lang}"]
                        figure = illustrated(lang, provided().highlights, line + "\n").strip()
                items.append(f"<li><p>{inline(lead)}</p>{figure}</li>")
            if items:
                parts.append(
                    f'<h3>{_e(kinds.get(kind, kind))}</h3>\n<ul class="changes">\n'
                    + "\n".join(items)
                    + "\n</ul>"
                )
        sections.append("\n".join(parts))
    unplaced = [item for n, item in enumerate(highlights) if n not in placed]
    if unplaced:
        raise SystemExit(
            f"{provided().highlights.relative_to(PONOS)} : aucune entrée de {unplaced[0]['version']} "
            f"ne contient « {unplaced[0]['match']} »"
        )
    title = words["changelog_title"]
    description = words["changelog_lead"]
    crumbs, crumbs_data = _trail(lang, (words["changelog"]), url, None)
    json_ld: list[dict[str, object]] = [
        {
            "@type": "WebPage",
            "name": title,
            "description": description,
            "url": url,
            "inLanguage": lang,
            "publisher": ORG,
        },
        crumbs_data,
    ]
    alternates = ALTERNATES
    head = _head(
        lang=lang, title=f"{title} — Ponos", description=description, path=path,
        alternates=alternates, og_type="website", image=share_card(lang), image_alt="Ponos",
        json_ld=json_ld,
    )  # fmt: skip
    script = FILM_SCRIPT if any("<video" in s for s in sections) else ""
    body = f"""{crumbs}
<article class="prose compare changelog">
<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span><span aria-hidden="true">·</span><span>{_e(words["changelog"])}</span></p>
  <h1>{_e(title)}</h1>
  <p class="lead">{_e(description)}</p>
  <p class="byline"><a href="{CHANGELOG_SOURCE}">{_e(words["changelog_full"])}</a></p>
</header>
{"".join(f"<section class='release'>{s}</section>" for s in sections)}
<footer class="article-foot"><span class="signature">{w["signature"]}</span></footer>
</article>
{script}
{_install_block(lang)}"""
    other = "fr" if lang == "en" else "en"
    return (
        f'<!doctype html>\n<html lang="{lang}">\n<head>\n{head}\n</head>\n'
        f"{_chrome(lang, '/' + alternates[other], body, section='changelog')}\n"
    )


def changelog_pages() -> dict[Path, str]:
    releases, highlights = load_changelog(), load_highlights()
    return {
        DOCS / ALTERNATES[lang] / "index.html": changelog_page(lang, releases, highlights)
        for lang in LANGS
    }


def changelog_sitemap() -> list[str]:
    return [sitemap_entry(ALTERNATES[lang], ALTERNATES) for lang in LANGS]
