"""La documentation du site, `/docs/`, depuis les guides de Ponos.

Les guides restent dans Ponos, où ils changent avec le code : ce module les prend à
l'adresse que `site.toml` en donne (`source.provided`), et rien d'autre.
"""

from __future__ import annotations

import html
import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from website.common import (
    DOCS,
    MASCOT_VERSION,
    ORG,
    REPOSITORY,
    SITE,
    WORDS,
    _cells,
    _chrome,
    _e,
    _head,
    inline,
    safe_url,
    share_card,
    sitemap_entry,
)
from website.source import PONOS, provided

LLMS_DOCS_START = "<!-- docs:start — écrit par scripts/build_blog.py -->"
LLMS_DOCS_END = "<!-- docs:end -->"


# -- la documentation -----------------------------------------------------------------
#
# `/docs/` et une page par fichier de `guide/` (plus `CONTRIBUTING.md`, `/docs/contributing/`),
# construites depuis le dépôt : les guides restent la seule source, et le site ne garde que
# ce qu'ils donnent. L'ordre et les noms du sommaire latéral sont ceux de `guide/README.md`,
# qui devient `/docs/`. Les ancres sont celles que GitHub donne aux titres — un lien
# `guide/tickets.md#the-statuses` devient `/docs/tickets/#the-statuses` et tombe au même
# endroit. Chaque page a son index de recherche (`search.json` à côté d'elle), que
# `docs/docs/search.js` ne lit qu'au premier mot tapé : un guide changé ne réécrit que ses
# propres fichiers, et deux branches qui touchent deux guides ne se gênent pas.
#
# Le Markdown des guides est celui de GitHub, plus riche que celui des articles — listes
# imbriquées, code dans une liste, citations sur plusieurs blocs, HTML brut —, d'où un
# convertisseur à part plutôt qu'un `markdown()` élargi qui changerait le rendu du blog.

DOCS_INDEX_TITLE = "Ponos docs — Claude Code on a kanban of your tickets"
DOCS_INDEX_DESCRIPTION = (
    "How to install, configure and use Ponos, the open source kanban that runs Claude Code "
    "on your tickets, on your machine: one page per subject."
)
DOCS_LANG_NOTE = "Cette documentation n'existe qu'en anglais."
_LIST_ITEM = re.compile(r"( {0,3})([-*+]|\d{1,9}[.)])( +|$)")
_FENCE = re.compile(r" {0,3}(`{3,}|~{3,})\s*([\w+-]*)")
_HEADING = re.compile(r" {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$")
_RULE = re.compile(r" {0,3}([-*_])( *\1){2,}\s*$")
_QUOTE = re.compile(r" {0,3}>")
_TABLE_RULE = re.compile(r" {0,3}\|?\s*:?-+:?\s*(\|\s*:?-*:?\s*)*\|?\s*$")
_HTML_BLOCK = re.compile(
    r" {0,3}</?(p|div|picture|details|summary|table|figure|section|video|img)\b", re.I
)
_NAV_LINE = re.compile(r"(\[[^\]]+\]\([^)\s]+\)\s*(·\s*)?)+")


def _indent(line: str) -> int:
    return len(line) - len(line.lstrip(" "))


def _plain(fragment: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", "", fragment)).split())


def github_anchor(text: str) -> str:
    """L'ancre que GitHub donne à un titre : minuscules, ponctuation retirée, espaces en tirets."""
    return re.sub(r"[^\w\- ]", "", text.lower()).replace(" ", "-")


@dataclass
class GuideHeading:
    level: int
    anchor: str
    html: str
    text: str


class GuideMarkdown:
    """Le Markdown de GitHub qu'écrivent les guides, rendu pour une page du site.

    `href` dit où mène sur le site un lien écrit pour le dépôt (`tickets.md#x`,
    `../docs/media/…`, `../CONTRIBUTING.md`). Les titres reçoivent l'ancre de GitHub,
    doublons numérotés comme lui (`-1`, `-2`), et sont gardés pour le sommaire.
    """

    def __init__(self, href: Callable[[str], str]) -> None:
        self.href = href
        self.seen: set[str] = set()
        self.headings: list[GuideHeading] = []

    def render(self, source: str) -> str:
        return "\n".join(self.blocks(source.splitlines()))

    # -- en ligne --

    def inline(self, text: str, kept: list[str] | None = None) -> str:
        """`inline()` du blog, avec les liens du dépôt traduits et les ancres `<a id>` gardées.

        Le lien est dessiné ici, son texte rendu à part : `[*A title*](#x)` est un lien en
        italique, là où `inline()` laisserait les astérisques.
        """
        outer = kept is None
        kept = [] if kept is None else kept
        store = kept

        def keep(value: str) -> str:
            store.append(value)
            return f"\x02{len(store) - 1}\x02"

        def link(m: re.Match[str]) -> str:
            href = self.href(m.group(2))
            external = re.match(r"https?://", href) and not href.startswith(SITE)
            rel = ' rel="noopener"' if external else ""
            label = self.inline(m.group(1), store)
            return keep(f'<a href="{_e(safe_url(href))}"{rel}>{label}</a>')

        text = re.sub(
            r"(`+)(.+?)\1", lambda m: keep(f"<code>{_e(m.group(2).strip())}</code>"), text
        )
        text = re.sub(r'<a id="([\w-]+)"></a>', lambda m: keep(f'<a id="{m.group(1)}"></a>'), text)
        text = re.sub(r"\\([\\`*_{}\[\]()#+\-.!|<>])", lambda m: keep(_e(m.group(1))), text)
        text = re.sub(
            r"(!\[[^\]]*\]\()([^)\s]+)((?:\s+\"[^\"]*\")?\))",
            lambda m: m.group(1) + self.href(m.group(2)) + m.group(3),
            text,
        )
        text = re.sub(r"(?<!!)\[([^\]]+)\]\(([^)\s]+)\)", link, text)
        rendered = inline(text)
        while outer and "\x02" in rendered:  # un lien porte du code, mis de côté avant lui
            rendered = re.sub(r"\x02(\d+)\x02", lambda m: store[int(m.group(1))], rendered)
        return rendered

    def heading(self, level: int, raw: str) -> str:
        body = self.inline(raw)
        text = _plain(body)
        anchor = base = github_anchor(text)
        n = 0
        while anchor in self.seen:
            n += 1
            anchor = f"{base}-{n}"
        self.seen.add(anchor)
        self.headings.append(GuideHeading(level, anchor, body, text))
        if level == 1:
            return ""  # le titre de la page est celui de son en-tête
        return (
            f'<h{level} id="{anchor}">{body}'
            f'<a class="h-anchor" href="#{anchor}" aria-label="Link to this section">#</a></h{level}>'
        )

    # -- les blocs --

    def _starts_block(self, line: str) -> bool:
        return bool(
            _FENCE.match(line)
            or _HEADING.match(line)
            or _QUOTE.match(line)
            or _RULE.match(line)
            or _HTML_BLOCK.match(line)
            or re.match(r" {0,3}([-*+]|1[.)]) +\S", line)
        )

    def blocks(self, lines: list[str], tight: bool = False) -> list[str]:
        out: list[str] = []
        i = 0
        while i < len(lines):
            line = lines[i]
            if not line.strip():
                i += 1
                continue
            fence = _FENCE.match(line)
            if fence:
                indent, mark = _indent(line), fence.group(1)
                i += 1
                code: list[str] = []
                while i < len(lines) and not re.fullmatch(
                    rf" {{0,3}}{re.escape(mark[0])}{{{len(mark)},}}\s*", lines[i]
                ):
                    current = lines[i]
                    code.append(current[min(indent, _indent(current)) :])
                    i += 1
                i += 1
                lang = f' class="language-{fence.group(2)}"' if fence.group(2) else ""
                out.append(f"<pre><code{lang}>{_e(chr(10).join(code))}\n</code></pre>")
                continue
            heading = _HEADING.match(line)
            if heading:
                drawn = self.heading(len(heading.group(1)), heading.group(2))
                if drawn:
                    out.append(drawn)
                i += 1
                continue
            if _RULE.match(line):
                out.append("<hr>")
                i += 1
                continue
            if _QUOTE.match(line):
                quote: list[str] = []
                while i < len(lines) and _QUOTE.match(lines[i]):
                    quote.append(re.sub(r"^ {0,3}> ?", "", lines[i]))
                    i += 1
                out.append("<blockquote>" + "\n".join(self.blocks(quote)) + "</blockquote>")
                continue
            if (
                "|" in line
                and i + 1 < len(lines)
                and "-" in lines[i + 1]
                and _TABLE_RULE.match(lines[i + 1])
            ):
                head = _cells(line)
                i += 2
                rows: list[list[str]] = []
                while i < len(lines) and lines[i].strip() and "|" in lines[i]:
                    rows.append(_cells(lines[i]))
                    i += 1
                out.append(
                    '<div class="table"><table><thead><tr>'
                    + "".join(f"<th>{self.inline(c)}</th>" for c in head)
                    + "</tr></thead><tbody>"
                    + "".join(
                        "<tr>" + "".join(f"<td>{self.inline(c)}</td>" for c in row) + "</tr>"
                        for row in rows
                    )
                    + "</tbody></table></div>"
                )
                continue
            if _LIST_ITEM.match(line):
                i, drawn = self.list(lines, i)
                out.append(drawn)
                continue
            if _HTML_BLOCK.match(line):
                block: list[str] = []
                while i < len(lines) and lines[i].strip():
                    block.append(lines[i].strip())
                    i += 1
                out.append(
                    re.sub(
                        r'\b(src|href|srcset)="([^"]+)"',
                        lambda m: f'{m.group(1)}="{_e(self.href(html.unescape(m.group(2))))}"',
                        "\n".join(block),
                    )
                )
                continue
            paragraph = [line.strip()]
            i += 1
            while i < len(lines) and lines[i].strip() and not self._starts_block(lines[i]):
                paragraph.append(lines[i].strip())
                i += 1
            text = self.inline(" ".join(paragraph))
            if re.fullmatch(r'(<a id="[\w-]+"></a>\s*)+', text):
                out.append(text)  # une ancre seule sur sa ligne n'est pas un paragraphe
            else:
                out.append(text if tight else f"<p>{text}</p>")
        return out

    def list(self, lines: list[str], i: int) -> tuple[int, str]:
        first = _LIST_ITEM.match(lines[i])
        assert first
        marker = first.group(2)
        ordered = marker[0].isdigit()
        kind = marker[-1] if ordered else marker
        items: list[list[str]] = []
        loose = False
        while i < len(lines):
            m = _LIST_ITEM.match(lines[i])
            if not m or (m.group(2)[-1] if ordered else m.group(2)) != kind:
                break
            if m.group(2)[0].isdigit() != ordered:
                break
            spaces = len(m.group(3))
            col = len(m.group(1)) + len(m.group(2)) + (spaces if 1 <= spaces <= 4 else 1)
            item = [lines[i][col:]]
            i += 1
            while i < len(lines):
                current = lines[i]
                if not current.strip():
                    j = i
                    while j < len(lines) and not lines[j].strip():
                        j += 1
                    if j < len(lines) and _indent(lines[j]) >= col:
                        item += [""] * (j - i)
                        i = j
                        continue
                    break
                if _indent(current) >= col:
                    item.append(current[col:])
                    i += 1
                    continue
                if (
                    item[-1].strip()
                    and not self._starts_block(current)
                    and not _LIST_ITEM.match(current)
                ):
                    item.append(current.strip())  # la suite paresseuse d'un paragraphe
                    i += 1
                    continue
                break
            items.append(item)
            j = i
            while j < len(lines) and not lines[j].strip():
                j += 1
            following = _LIST_ITEM.match(lines[j]) if j < len(lines) else None
            if j > i and following and _indent(lines[j]) < col:
                loose = True
                i = j
        drawn: list[str] = []
        for item in items:
            fenced, gap = False, False
            for line in item:
                if _FENCE.match(line):
                    fenced = not fenced
                elif not fenced and not line.strip() and not line.startswith(" "):
                    gap = True
            content = self.blocks(item, tight=not (loose or gap))
            drawn.append("<li>" + "\n".join(content) + "</li>")
        tag = "ol" if ordered else "ul"
        start = int(marker[:-1]) if ordered else 1
        opening = f'<ol start="{start}">' if ordered and start != 1 else f"<{tag}>"
        return i, opening + "".join(drawn) + f"</{tag}>"


@dataclass
class GuidePage:
    slug: str
    label: str
    title: str
    description: str
    body: str
    headings: list[GuideHeading]
    source: Path = field(repr=False, default=Path())

    @property
    def path(self) -> str:
        return "docs/" if not self.slug else f"docs/{self.slug}/"

    @property
    def url(self) -> str:
        return f"{SITE}/{self.path}"

    @property
    def repo_path(self) -> str:
        return self.source.relative_to(PONOS).as_posix()

    @property
    def edit(self) -> str:
        return f"{REPOSITORY}/edit/main/{self.repo_path}"


def _guide_sources() -> list[tuple[str, str, Path]]:
    """(slug, nom au sommaire, fichier), dans l'ordre de `guide/README.md`.

    Le sommaire du guide est la liste : un guide qu'il ne nomme pas, ou qu'il nomme sans
    qu'il existe, arrête le build plutôt que de laisser une page hors du menu.
    """
    guide = provided().guide
    index = (guide / "README.md").read_text(encoding="utf-8")
    named = re.findall(r"^## \[([^\]]+)\]\(([\w-]+)\.md\)\s*$", index, flags=re.M)
    sources = [("", "Overview", guide / "README.md")]
    sources += [(slug, label, guide / f"{slug}.md") for label, slug in named]
    missing = [str(path.relative_to(PONOS)) for _, _, path in sources if not path.is_file()]
    present = {path.stem for path in guide.glob("*.md")} - {"README"}
    unnamed = sorted(present - {slug for _, slug in named})
    if missing or unnamed:
        raise SystemExit(
            f"guide/README.md : manquent {missing}, et ne sont pas au sommaire {unnamed}"
        )
    return [*sources, ("contributing", "Contributing", provided().contributing)]


def _site_href(target: str, source: Path, pages: dict[str, str]) -> str:
    """Où mène, sur le site, un lien écrit pour le dépôt depuis `source`."""
    if re.match(r"([a-z][a-z0-9+.-]*:|#)", target, flags=re.I):
        return target
    path, _, anchor = target.partition("#")
    resolved = (source.parent / path).resolve()
    try:
        relative = resolved.relative_to(PONOS).as_posix()
    except ValueError:
        return target
    fragment = f"#{anchor}" if anchor else ""
    if relative in pages:
        return pages[relative] + fragment
    if relative in provided().files:  # une image que Ponos fournit : à son adresse du site
        return f"/{provided().files[relative]}{fragment}"
    if relative.startswith("docs/"):  # le dossier du site : servi depuis la racine
        return "/" + relative.removeprefix("docs/") + fragment
    if relative == "README.md" and not anchor:
        return f"{REPOSITORY}#readme"
    kind = "tree" if resolved.is_dir() else "blob"
    return f"{REPOSITORY}/{kind}/main/{relative}{fragment}"


def _summary(text: str, limit: int = 160) -> str:
    if len(text) <= limit:
        return text
    cut = text[: limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:—-")
    return cut + "…"


def load_guide() -> list[GuidePage]:
    sources = _guide_sources()
    pages = {
        path.relative_to(PONOS).as_posix(): f"/docs/{slug + '/' if slug else ''}"
        for slug, _, path in sources
    }
    found: list[GuidePage] = []
    for slug, label, source in sources:
        text = source.read_text(encoding="utf-8")
        lines = text.splitlines()
        # La ligne de liens sous le titre (« The guide · Ponos ») : le menu du site la remplace.
        h1 = next(n for n, line in enumerate(lines) if line.startswith("# "))
        after = next((n for n in range(h1 + 1, len(lines)) if lines[n].strip()), None)
        if after is not None and _NAV_LINE.fullmatch(lines[after].strip()):
            del lines[after]

        def href(target: str, source: Path = source) -> str:
            return _site_href(target, source, pages)

        renderer = GuideMarkdown(href)
        body = renderer.render("\n".join(lines))
        title = renderer.headings[0].text if renderer.headings else label
        first = re.search(r"<p>(.*?)</p>", body, flags=re.S)
        description = (
            DOCS_INDEX_DESCRIPTION
            if not slug
            else _summary(_plain(first.group(1) if first else title))
        )
        found.append(
            GuidePage(
                slug=slug, label=label, title=title, description=description, body=body,
                headings=renderer.headings[1:], source=source,
            )
        )  # fmt: skip
    return found


def guide_sections(page: GuidePage) -> list[dict[str, str]]:
    """Ce que la recherche lit d'une page : chaque titre, et le texte qui le suit."""
    parts = re.split(r'<h([2-4]) id="([^"]+)">(.*?)</h\1>', page.body, flags=re.S)
    sections = [{"a": "", "h": page.title, "t": _plain(parts[0])}]
    for n in range(1, len(parts), 4):
        heading = re.sub(r'<a class="h-anchor".*?</a>', "", parts[n + 2])
        sections.append({"a": parts[n + 1], "h": _plain(heading), "t": _plain(parts[n + 3])})
    return [s for s in sections if s["t"] or s["a"]]


def guide_search(page: GuidePage) -> str:
    data = {
        "title": page.label if page.slug else page.title,
        "url": f"/{page.path}",
        "sections": guide_sections(page),
    }
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"


def _guide_side(page: GuidePage, pages: list[GuidePage]) -> str:
    entries: list[str] = []
    for other in pages:
        current = ' aria-current="page"' if other.slug == page.slug else ""
        toc = ""
        if other.slug == page.slug:
            links = "".join(
                f'<li class="toc-{h.level}"><a href="#{h.anchor}">{_e(h.text)}</a></li>'
                for h in page.headings
                if h.level in (2, 3)
            )
            toc = f'<ul class="docs-toc" aria-label="On this page">{links}</ul>' if links else ""
        entries.append(f'<li><a href="/{other.path}"{current}>{_e(other.label)}</a>{toc}</li>')
    return f"""<aside class="docs-side">
  <div class="docs-search" role="search">
    <input type="search" id="docs-search" placeholder="Search the docs" aria-label="Search the documentation" autocomplete="off">
    <ol id="docs-results" class="docs-results" hidden></ol>
  </div>
  <nav aria-label="Documentation"><ul class="docs-pages">{"".join(entries)}</ul></nav>
</aside>"""


def guide_page(page: GuidePage, pages: list[GuidePage]) -> str:
    index = pages[0]
    trail: list[tuple[str, str]] = [("Ponos", f"{SITE}/"), ("Docs", index.url)]
    if page.slug:
        trail.append((page.label, page.url))
    links = []
    for position, (name, url) in enumerate(trail, start=1):
        if position == len(trail):
            links.append(f'<span aria-current="page">{_e(name)}</span>')
        else:
            links.append(f'<a href="{url.removeprefix(SITE)}">{_e(name)}</a>')
    crumbs = (
        '<nav class="crumbs wrap" aria-label="Breadcrumb">'
        + ' <span aria-hidden="true">›</span> '.join(links)
        + "</nav>"
    )
    crumbs_data: dict[str, object] = {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": position, "name": name, "item": url}
            for position, (name, url) in enumerate(trail, start=1)
        ],
    }
    article: dict[str, object] = {
        "@type": "TechArticle",
        "headline": page.title,
        "description": page.description,
        "url": page.url,
        "inLanguage": "en",
        "author": ORG,
        "publisher": ORG,
        "isPartOf": {"@type": "WebSite", "name": "Ponos", "url": f"{SITE}/"},
    }
    title = DOCS_INDEX_TITLE if not page.slug else f"{page.title} — Ponos docs"
    head = _head(
        lang="en", title=title, description=page.description, path=page.path,
        alternates={"en": page.path, "x-default": page.path}, og_type="article",
        image=share_card("en"), image_alt="Ponos", json_ld=[crumbs_data, article],
        extra='<script src="/docs/search.js" defer></script>',
    )  # fmt: skip
    position = pages.index(page)
    neighbours = []
    if position > 0:
        before = pages[position - 1]
        neighbours.append(
            f'<a class="docs-prev" href="/{before.path}"><span>Previous</span>{_e(before.label)}</a>'
        )
    if position + 1 < len(pages):
        after = pages[position + 1]
        neighbours.append(
            f'<a class="docs-next" href="/{after.path}"><span>Next</span>{_e(after.label)}</a>'
        )
    lead = f'<p class="lead">{_e(page.description)}</p>' if not page.slug else ""
    body = f"""{crumbs}
<div class="wrap docs-layout">
{_guide_side(page, pages)}
<article class="guide">
<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span><span aria-hidden="true">·</span><span>Docs</span></p>
  <h1>{_e(page.title)}</h1>
  {lead}
  <p class="byline"><a class="docs-edit" href="{page.edit}">Edit on GitHub</a><span aria-hidden="true">·</span><span lang="fr">{DOCS_LANG_NOTE}</span></p>
</header>
{page.body}
<nav class="docs-neighbours" aria-label="Previous and next pages">{"".join(neighbours)}</nav>
<footer class="article-foot"><a class="docs-edit" href="{page.edit}">Edit this page on GitHub</a><span class="signature">{WORDS["en"]["signature"]}</span></footer>
</article>
</div>"""
    return f'<!doctype html>\n<html lang="en">\n<head>\n{head}\n</head>\n{_chrome("en", "/fr/", body, section="docs")}\n'


def llms_docs(pages: list[GuidePage]) -> tuple[str, str, str]:
    return LLMS_DOCS_START, LLMS_DOCS_END, llms_docs_block(pages)


def llms_docs_block(pages: list[GuidePage]) -> str:
    lines = [LLMS_DOCS_START, "## Documentation pages", ""]
    lines += [f"- [{p.title}]({p.url}): {p.description}" for p in pages]
    lines.append(LLMS_DOCS_END)
    return "\n".join(lines)


def documentation_pages(guide: list[GuidePage]) -> dict[Path, str]:
    files: dict[Path, str] = {}
    for page in guide:
        files[DOCS / page.path / "index.html"] = guide_page(page, guide)
        files[DOCS / page.path / "search.json"] = guide_search(page)
    return files


def documentation_sitemap(guide: list[GuidePage]) -> list[str]:
    # en anglais seulement : la page est sa propre alternative
    return [sitemap_entry(p.path, {"en": p.path, "x-default": p.path}) for p in guide]
