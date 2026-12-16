#!/usr/bin/env python3
"""Le blog du site et ses comparatifs, des fichiers Markdown aux pages que GitHub Pages sert.

    python3 scripts/build_blog.py          écrit docs/blog/, docs/compare/ (et leurs /fr/), sitemap.xml et les blocs Blog et Compare de llms.txt
    python3 scripts/build_blog.py --check  ne touche à rien, échoue si ce qui est commité n'est plus ce que les articles donnent

Pourquoi un build commité plutôt qu'une étape du workflow : GitHub Pages sert
`docs/` tel quel, sans workflow, et le site entier doit rester lisible sans
outil — comme `src/ponos/web/static/`, la sortie vit dans le dépôt et un test
(`tests/test_blog.py`) refuse qu'elle ait pris du retard sur les sources.

Les sources sont à la racine (`blog/content/<lang>/<slug>.md`), pas sous
`docs/` : tout ce qui est sous `docs/` est servi, et un test y refuse le
Markdown. Un article est donc un fichier à ajouter, puis ce script à lancer ;
aucun code à toucher.

Le rendu reprend `site/src/ui/article.tsx` de Brand Assets (colonne de lecture,
en-tête, figure large, citation, encadré, pied, carte d'article) en classes
écrites à la main dans `docs/blog/blog.css` : le site n'est pas en React, et
n'a pas de build à qui confier Tailwind. Rien ici ne nomme une couleur ; tout
vient de `docs/tokens.css`.

Le convertisseur Markdown est le nôtre, en bibliothèque standard : le cœur n'a
pas le droit d'une dépendance de plus pour un script de site, et les articles
n'ont besoin que d'un sous-ensemble — titres, paragraphes, listes, code,
citations, tableaux, images, liens, emphase. Ce qui n'y est pas se dit par du
HTML brut dans l'article.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "blog" / "content"
COMPARISONS = ROOT / "compare" / "content"
INSTALL_COMMAND = "curl -LsSf https://the-ponos.app/install | sh"
DOCS = ROOT / "docs"
SITE = "https://the-ponos.app"
LANGS = ("en", "fr")
# Change avec celle de docs/index.html à chaque nouveau dessin de la mascotte : un réseau garde
# une image par son URL, le favicon et la carte de partage de l'index changent donc d'URL avec lui.
MASCOT_VERSION = "tete"
DEFAULT_COVER = f"mascot/og.png?v={MASCOT_VERSION}"
ILLUSTRATIONS = ROOT / "blog" / "illustrations"
ILLUSTRATIONS_OUT = DOCS / "blog" / "illustrations"
ILLUSTRATION_DECLARED = ILLUSTRATIONS / "illustrations.json"
ILLUSTRATION_RASTERS = (
    "480.avif", "480.webp", "960.avif", "960.webp",
    "dark-480.avif", "dark-480.webp", "dark-960.avif", "dark-960.webp", "share.jpg",
)  # fmt: skip
DOCS_URL = "https://github.com/hermez-agency/ponos#readme"
LLMS_START = "<!-- blog:start — écrit par scripts/build_blog.py -->"
LLMS_END = "<!-- blog:end -->"
LLMS_COMPARE_START = "<!-- compare:start — écrit par scripts/build_blog.py -->"
LLMS_COMPARE_END = "<!-- compare:end -->"

MONTHS = {
    "en": "January February March April May June July August September October November December",
    "fr": "janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
}

OTHER_LINKS = {
    "en": ("Documentation", "Repository", "Changelog"),
    "fr": ("Documentation", "Dépôt", "Changelog"),
}

WORDS: dict[str, dict[str, str]] = {
    "en": {
        "blog": "Blog",
        "compare": "Compare",
        "home": "Ponos",
        "docs": "Docs",
        "minutes": "min read",
        "min": "min",
        "tagline": "Notes from the people who build Ponos: how it runs Claude Code on a backlog, and what we learn doing it.",
        "index_title": "Claude Code on your tickets — the Ponos blog",
        "index_description": "Running Claude Code on a kanban of tickets with Ponos, open source and on your machine: worktrees, pull requests, your yes, and what we learn doing it.",
        "empty": "No article yet.",
        "signature": "A Hermez product",
        "read_also": "Keep reading",
        "switch": "FR",
        "switch_label": "Lire cette page en français",
        "toggle": "Switch between light and dark",
        "feed": "Atom feed",
        "licence": "Ponos — MIT licence",
        "section_of": "Articles",
        "compare_title": "Ponos compared — Ponos",
        "compare_lead": "How Ponos differs from the other tools that run coding agents, each page checked against the tool's own site and repository on the day it was written.",
        "verified": "Verified on",
        "sources_note": "sources under each row and at the end of the page",
        "other_comparisons": "Other comparisons",
        "all_comparisons": "All comparisons",
        "install_title": "Try Ponos: one command",
        "install_text": "It checks what your machine has, says what is missing, starts Ponos and opens its console in your browser. Linux or macOS — or WSL —, Python 3.11+, git and Claude Code.",
        "install_copy": "Copy",
        "install_copy_label": "Copy the install command",
        "install_copied": "Copied",
        "install_source": "The short address runs [install.sh](https://github.com/hermez-agency/ponos/blob/main/install.sh) from the repository — read it first if you like. MIT licence.",
        "breadcrumb": "Breadcrumb",
    },
    "fr": {
        "blog": "Blog",
        "compare": "Comparatifs",
        "home": "Ponos",
        "docs": "Docs",
        "minutes": "min de lecture",
        "min": "min",
        "tagline": "Les notes de ceux qui font Ponos : comment il fait tourner Claude Code sur un backlog, et ce qu'on y apprend.",
        "index_title": "Claude Code sur tes tickets — le blog de Ponos",
        "index_description": "Claude Code lancé sur un kanban de tickets avec Ponos, open source et sur ta machine : worktrees, pull requests, ton oui, et ce qu'on y apprend.",
        "empty": "Pas encore d'article.",
        "signature": "Un produit Hermez",
        "read_also": "À lire aussi",
        "switch": "EN",
        "switch_label": "Read this page in English",
        "toggle": "Basculer entre clair et sombre",
        "feed": "Flux Atom",
        "licence": "Ponos — licence MIT",
        "section_of": "Articles",
        "compare_title": "Ponos comparé — Ponos",
        "compare_lead": "Ce qui distingue Ponos des autres outils qui font travailler des agents de code, chaque page vérifiée sur le site et le dépôt de l'outil le jour de sa rédaction.",
        "verified": "Vérifié le",
        "sources_note": "sources sous chaque ligne et en fin de page",
        "other_comparisons": "Les autres comparatifs",
        "all_comparisons": "Tous les comparatifs",
        "install_title": "Essayer Ponos : une commande",
        "install_text": "Elle vérifie ce que ta machine a, dit ce qui manque, démarre Ponos et ouvre sa console dans ton navigateur. Linux ou macOS — ou WSL —, Python 3.11+, git et Claude Code.",
        "install_copy": "Copier",
        "install_copy_label": "Copier la commande d'installation",
        "install_copied": "Copié",
        "install_source": "L'adresse courte lance [install.sh](https://github.com/hermez-agency/ponos/blob/main/install.sh) depuis le dépôt — lis-le d'abord si tu veux. Licence MIT.",
        "breadcrumb": "Fil d'Ariane",
    },
}


@dataclass
class Article:
    lang: str
    slug: str
    title: str
    description: str
    published: str
    updated: str
    tags: list[str]
    translation: str
    category: str
    body: str
    source: Path = field(repr=False, default=Path())

    @property
    def path(self) -> str:
        return f"{_prefix(self.lang)}blog/{self.slug}/"

    @property
    def url(self) -> str:
        return f"{SITE}/{self.path}"

    @property
    def minutes(self) -> int:
        text = re.sub(r"```.*?```", "", self.body, flags=re.S)
        return max(1, round(len(re.findall(r"\w+", text)) / 200))


def _prefix(lang: str) -> str:
    return "" if lang == "en" else f"{lang}/"


def _e(text: str) -> str:
    return html.escape(text, quote=True)


def format_date(iso: str, lang: str) -> str:
    day = date.fromisoformat(iso)
    month = MONTHS[lang].split()[day.month - 1]
    if lang == "fr":
        return f"{'1er' if day.day == 1 else day.day} {month} {day.year}"
    return f"{month} {day.day}, {day.year}"


# -- le frontmatter -----------------------------------------------------------------


def parse(source: Path, lang: str) -> Article:
    raw = source.read_text(encoding="utf-8")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", raw, flags=re.S)
    if not match:
        raise SystemExit(f"{source}: il manque le frontmatter (--- … ---) en tête")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition(":")
        if not sep:
            raise SystemExit(f"{source}: ligne de frontmatter illisible : {line!r}")
        meta[key.strip()] = value.strip().strip("\"'")
    for required in ("title", "description", "date"):
        if not meta.get(required):
            raise SystemExit(f"{source}: le frontmatter n'a pas de `{required}`")
    if meta.get("lang", lang) != lang:
        raise SystemExit(f"{source}: `lang: {meta['lang']}` dans le dossier {lang}/")
    for key in ("date", "updated"):
        if meta.get(key):
            try:
                date.fromisoformat(meta[key])
            except ValueError:
                raise SystemExit(f"{source}: `{key}` doit s'écrire AAAA-MM-JJ") from None
    tags = [
        t.strip().strip("\"'") for t in meta.get("tags", "").strip("[]").split(",") if t.strip()
    ]
    return Article(
        lang=lang,
        slug=source.stem,
        title=meta["title"],
        description=meta["description"],
        published=meta["date"],
        updated=meta.get("updated", ""),
        tags=tags,
        translation=meta.get("translation", ""),
        category=meta.get("category", ""),
        body=match.group(2).strip() + "\n",
        source=source,
    )


def load() -> dict[str, list[Article]]:
    found: dict[str, list[Article]] = {lang: [] for lang in LANGS}
    for lang in LANGS:
        for source in sorted((CONTENT / lang).glob("*.md")):
            found[lang].append(parse(source, lang))
        found[lang].sort(key=lambda a: (a.published, a.slug), reverse=True)
    for lang, articles in found.items():
        for article in articles:
            if article.translation:
                other = "fr" if lang == "en" else "en"
                if not any(a.slug == article.translation for a in found[other]):
                    raise SystemExit(
                        f"{article.source}: `translation: {article.translation}` n'existe pas en {other}"
                    )
    return found


@dataclass
class Illustration:
    """Le SVG d'un article (source, dans `blog/illustrations/`) et ses rasters (dans `docs/`)."""

    file: str
    alt: str

    def raster(self, suffix: str) -> str:
        return f"/blog/illustrations/{self.file}-{suffix}"

    def inline(self) -> str:
        """Le SVG sans son `@media` sombre : sur la page, seule la classe `.dark` choisit le thème.

        Le script de l'en-tête pose `.dark` d'après le choix du visiteur, sinon d'après
        `prefers-color-scheme` ; laisser le `@media` dans le SVG l'obligerait à contredire
        un visiteur au thème clair sur un système sombre, ou l'inverse.
        """
        svg = (ILLUSTRATIONS / f"{self.file}.svg").read_text(encoding="utf-8")
        svg = re.sub(r"@media \(prefers-color-scheme:dark\)\{.*\}\}\n", "", svg)
        svg = re.sub(r'aria-label="[^"]*"', f'aria-label="{_e(self.alt)}"', svg, count=1)
        return svg.strip()


def load_illustrations(found: dict[str, list[Article]]) -> dict[str, Illustration]:
    """Une illustration par article, et le build échoue si l'une manque.

    `illustrations.json` dit, pour chaque article (son nom de fichier), le SVG et le texte
    alternatif dans la langue de l'article ; une paire EN/FR partage le même SVG. Le build
    n'a pas de Node : les rasters sont produits à la main avec l'outil de Brand Assets
    (CONTRIBUTING.md), puis commités ; ici on vérifie seulement qu'ils sont tous là.
    """
    declared = json.loads(ILLUSTRATION_DECLARED.read_text(encoding="utf-8"))
    problems: list[str] = []
    result: dict[str, Illustration] = {}
    for lang, articles in found.items():
        for a in articles:
            key = f"{lang}/{a.slug}"
            entry = declared.get(key)
            if not entry or not entry.get("file") or not entry.get("alt"):
                problems.append(
                    f"{key}: pas d'illustration dans blog/illustrations/illustrations.json"
                )
                continue
            ill = Illustration(file=entry["file"], alt=entry["alt"])
            if not (ILLUSTRATIONS / f"{ill.file}.svg").is_file():
                problems.append(f"{key}: blog/illustrations/{ill.file}.svg manque")
            problems += [
                f"{key}: docs/blog/illustrations/{ill.file}-{suffix} manque"
                for suffix in ILLUSTRATION_RASTERS
                if not (ILLUSTRATIONS_OUT / f"{ill.file}-{suffix}").is_file()
            ]
            result[key] = ill
    for key in declared:
        if key not in result:
            problems.append(
                f"{key}: déclarée dans illustrations.json, mais aucun article ne porte ce nom"
            )
    if problems:
        raise SystemExit("illustrations :\n  " + "\n  ".join(problems))
    return result


# -- Markdown -------------------------------------------------------------------------


def slugify(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text).lower()
    text = html.unescape(text)
    folded = (
        text.replace("é", "e").replace("è", "e").replace("ê", "e").replace("à", "a")
        .replace("ç", "c").replace("ô", "o").replace("î", "i").replace("û", "u")
        .replace("ù", "u").replace("â", "a")
    )  # fmt: skip
    return re.sub(r"[^a-z0-9]+", "-", folded).strip("-")


def asset_url(url: str) -> str:
    """Une image écrite `mascot/og.png` s'entend depuis la racine du site, pas depuis la page."""
    return url if re.match(r"([a-z][a-z0-9+.-]*:|/|#)", url, flags=re.I) else "/" + url


def safe_url(url: str) -> str:
    return "#" if re.match(r"\s*(javascript|data|vbscript):", url, flags=re.I) else url


def inline(text: str) -> str:
    """Code, images, liens, gras, italique — et le reste est échappé."""
    spans: list[str] = []

    def stash(value: str) -> str:
        spans.append(value)
        return f"\x00{len(spans) - 1}\x00"

    text = re.sub(r"(`+)(.+?)\1", lambda m: stash(f"<code>{_e(m.group(2).strip())}</code>"), text)
    text = re.sub(
        r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"([^\"]*)\")?\)",
        lambda m: stash(
            f'<img src="{_e(asset_url(safe_url(m.group(2))))}" alt="{_e(m.group(1))}" loading="lazy">'
        ),
        text,
    )
    text = _e(text)

    def link(m: re.Match[str]) -> str:
        href = html.unescape(m.group(2))
        external = re.match(r"https?://", href) and not href.startswith(SITE)
        rel = ' rel="noopener"' if external else ""
        return stash(f'<a href="{_e(safe_url(href))}"{rel}>{m.group(1)}</a>')

    text = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", text)
    text = re.sub(r"(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])", r"<em>\1</em>", text)
    for _ in range(2):  # un lien peut en contenir un autre morceau mis de côté
        text = re.sub(r"\x00(\d+)\x00", lambda m: spans[int(m.group(1))], text)
    return text


def _cells(row: str) -> list[str]:
    """Les cellules d'une ligne ; `\\|` est une barre dans une cellule, comme sur GitHub."""
    row = row.strip().removeprefix("|")
    row = row[:-1] if row.endswith("|") and not row.endswith("\\|") else row
    return [c.strip().replace("\\|", "|") for c in re.split(r"(?<!\\)\|", row)]


def markdown(source: str) -> str:
    lines = source.splitlines()
    out: list[str] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        fence = re.match(r"```\s*([\w+-]*)", line)
        if fence:
            i += 1
            code: list[str] = []
            while i < len(lines) and not lines[i].startswith("```"):
                code.append(lines[i])
                i += 1
            i += 1
            lang = f' class="language-{fence.group(1)}"' if fence.group(1) else ""
            out.append(f"<pre><code{lang}>{_e(chr(10).join(code))}\n</code></pre>")
            continue
        heading = re.match(r"(#{1,4})\s+(.*?)\s*#*$", line)
        if heading:
            level = max(2, len(heading.group(1)))  # le h1 est celui de l'en-tête
            body = inline(heading.group(2))
            anchor = f' id="{slugify(body)}"' if level == 2 else ""
            out.append(f"<h{level}{anchor}>{body}</h{level}>")
            i += 1
            continue
        if re.match(r"(-{3,}|\*{3,})\s*$", line):
            out.append("<hr>")
            i += 1
            continue
        if line.startswith(">"):
            quote: list[str] = []
            while i < len(lines) and lines[i].startswith(">"):
                quote.append(re.sub(r"^>\s?", "", lines[i]))
                i += 1
            note = re.match(r"\[!NOTE\]\s*(.*)", quote[0])
            if note:
                rest = markdown("\n".join(quote[1:]))
                out.append(
                    '<aside class="note"><p class="note-title">'
                    f"{inline(note.group(1) or 'Note')}</p><div>{rest}</div></aside>"
                )
            else:
                paragraphs = [p for p in "\n".join(quote).split("\n\n") if p.strip()]
                cite = ""
                if len(paragraphs) > 1 and paragraphs[-1].startswith("—"):
                    cite = f"<footer>{inline(paragraphs.pop()[1:].strip())}</footer>"
                text = "".join(f"<p>{inline(' '.join(p.split()))}</p>" for p in paragraphs)
                out.append(f"<blockquote>{text}{cite}</blockquote>")
            continue
        if re.match(r"\s*([-*]|\d+\.)\s+", line):
            ordered = bool(re.match(r"\s*\d+\.", line))
            marker = r"\s*\d+\.\s+" if ordered else r"\s*[-*]\s+"
            items: list[str] = []
            while i < len(lines) and lines[i].strip():
                if re.match(marker, lines[i]):
                    items.append(re.sub(marker, "", lines[i], count=1))
                elif re.match(r"\s*([-*]|\d+\.)\s+", lines[i]):
                    break
                else:
                    items[-1] += " " + lines[i].strip()
                i += 1
            tag = "ol" if ordered else "ul"
            out.append(
                f"<{tag}>" + "".join(f"<li>{inline(item)}</li>" for item in items) + f"</{tag}>"
            )
            continue
        if "|" in line and i + 1 < len(lines) and re.match(r"\s*\|?\s*:?-{3,}", lines[i + 1]):
            head = _cells(line)
            i += 2
            rows: list[list[str]] = []
            while i < len(lines) and "|" in lines[i]:
                rows.append(_cells(lines[i]))
                i += 1
            out.append(
                "<table><thead><tr>" + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>"
                + "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in row) + "</tr>" for row in rows)
                + "</tbody></table>"
            )  # fmt: skip
            continue
        if line.lstrip().startswith("<"):  # du HTML brut, tel quel
            block: list[str] = []
            while i < len(lines) and lines[i].strip():
                block.append(lines[i])
                i += 1
            out.append("\n".join(block))
            continue
        paragraph: list[str] = []
        while (
            i < len(lines)
            and lines[i].strip()
            and not re.match(r"(```|#{1,4}\s|>|\s*([-*]|\d+\.)\s+)", lines[i])
        ):
            paragraph.append(lines[i].strip())
            i += 1
        text = " ".join(paragraph)
        figure = re.fullmatch(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"([^\"]*)\")?\)", text)
        if figure:  # une image seule est une figure large, sa légende est son titre
            caption = (
                f"<figcaption>{inline(figure.group(3))}</figcaption>" if figure.group(3) else ""
            )
            out.append(
                f'<figure class="wide"><div><img src="{_e(asset_url(safe_url(figure.group(2))))}" alt="{_e(figure.group(1))}" loading="lazy"></div>{caption}</figure>'
            )
        else:
            out.append(f"<p>{inline(text)}</p>")
    return "\n".join(out)


# -- les pages ------------------------------------------------------------------------


def _asset(path: str) -> str:
    return path if path.startswith("http") else f"{SITE}/{path}"


def _json(data: object) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2).replace("</", "<\\/")


ORG = {"@type": "Organization", "name": "Hermez", "url": "https://hermez.dev"}


def _head(
    *,
    lang: str,
    title: str,
    description: str,
    path: str,
    alternates: dict[str, str],
    og_type: str,
    image: str,
    image_alt: str,
    json_ld: list[dict[str, object]],
    extra: str = "",
) -> str:
    url = f"{SITE}/{path}"
    tags = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f"<title>{_e(title)}</title>",
        f'<meta name="description" content="{_e(description)}">',
        f'<link rel="canonical" href="{url}">',
    ]
    for code, target in alternates.items():
        tags.append(f'<link rel="alternate" hreflang="{code}" href="{SITE}/{target}">')
    tags += [
        f'<link rel="alternate" type="application/atom+xml" title="{_e(WORDS[lang]["feed"])}" '
        f'href="{SITE}/{_prefix(lang)}blog/feed.xml">',
        f'<link rel="icon" type="image/svg+xml" href="/mascot/favicon.svg?v={MASCOT_VERSION}">',
        '<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">',
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
        f'<meta property="og:type" content="{og_type}">',
        '<meta property="og:site_name" content="Ponos">',
        f'<meta property="og:title" content="{_e(title)}">',
        f'<meta property="og:description" content="{_e(description)}">',
        f'<meta property="og:url" content="{url}">',
        f'<meta property="og:locale" content="{lang}">',
        f'<meta property="og:image" content="{_e(image)}">',
        f'<meta property="og:image:alt" content="{_e(image_alt)}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{_e(title)}">',
        f'<meta name="twitter:description" content="{_e(description)}">',
        f'<meta name="twitter:image" content="{_e(image)}">',
        f'<meta name="twitter:image:alt" content="{_e(image_alt)}">',
    ]
    if extra:
        tags.append(extra)
    for data in json_ld:
        tags.append(
            f'<script type="application/ld+json">\n{_json({"@context": "https://schema.org", **data})}\n</script>'
        )
    tags += [
        "<script>",
        "  /* Avant le premier rendu, comme la page d'accueil : le choix du visiteur, sinon le système. */",
        '  try { var kept = localStorage.getItem("ponos-theme");',
        '    var dark = kept ? kept === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;',
        '    document.documentElement.classList.toggle("dark", dark); } catch (error) {}',
        "</script>",
        '<link rel="stylesheet" href="/tokens.css">',
        '<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>',
        '<link href="https://cdn.jsdelivr.net/npm/@fontsource-variable/schibsted-grotesk@5/index.css" rel="stylesheet">',
        '<link rel="stylesheet" href="/blog/blog.css">',
        '<script src="https://umami.cardona.digital/nx.js" defer data-website-id="a3af4ed4-63b2-4732-93a2-a43d156910ec" data-domains="the-ponos.app"></script>',
        '<script src="/events.js" defer></script>',
    ]
    return "\n".join(tags)


def _chrome(lang: str, switch_href: str, content: str, section: str = "blog") -> str:
    w = WORDS[lang]
    current = {
        name: ' aria-current="page"' if name == section else "" for name in ("blog", "compare")
    }
    home = f"/{_prefix(lang)}"
    doc, repo, changelog = OTHER_LINKS[lang]
    toggle = (
        '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
        'stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-2.93 '
        '1.41-1.41m11.32-11.32 1.41-1.41M2 12h2m16 0h2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41"/></svg>'
        '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
        'stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>'
    )
    return f"""<body>
<header class="nav">
  <div class="wrap nav-in">
    <a class="brand" href="{home}" aria-label="Ponos, {"home" if lang == "en" else "accueil"}">
      <img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="28" height="28">
      Ponos
    </a>
    <nav class="nav-links" aria-label="Site">
      <a class="btn btn-ghost btn-sm" href="{home}blog/"{current["blog"]}>{w["blog"]}</a>
      <a class="btn btn-ghost btn-sm" href="{home}compare/"{current["compare"]}>{w["compare"]}</a>
      <a class="btn btn-outline btn-sm" href="{DOCS_URL}">{w["docs"]}</a>
      <a class="btn btn-ghost btn-sm lang-switch" href="{switch_href}" hreflang="{"fr" if lang == "en" else "en"}" lang="{"fr" if lang == "en" else "en"}" aria-label="{_e(w["switch_label"])}">{w["switch"]}</a>
      <button class="btn btn-ghost btn-icon theme-toggle" id="theme-toggle" type="button" aria-label="{_e(w["toggle"])}">{toggle}</button>
    </nav>
  </div>
</header>

<main>
{content}
</main>

<footer>
  <div class="wrap foot">
    <div>{w["licence"]} · © 2026 <a href="https://hermez.dev" target="_blank" rel="noopener">{w["signature"]}</a></div>
    <nav aria-label="Elsewhere">
      <a href="{home}blog/">{w["blog"]}</a>
      <a href="{home}compare/">{w["compare"]}</a>
      <a href="{DOCS_URL}">{doc}</a>
      <a href="https://github.com/hermez-agency/ponos">{repo}</a>
      <a href="https://github.com/hermez-agency/ponos/blob/main/CHANGELOG.md">{changelog}</a>
      <a href="/{_prefix(lang)}blog/feed.xml">{w["feed"]}</a>
      <a href="/llms.txt">llms.txt</a>
      <a href="{home_other(lang)}" hreflang="{"fr" if lang == "en" else "en"}" lang="{"fr" if lang == "en" else "en"}">{"Français" if lang == "en" else "English"}</a>
    </nav>
  </div>
</footer>

<script>
  document.getElementById('theme-toggle').addEventListener('click', function () {{
    var dark = document.documentElement.classList.toggle('dark');
    try {{ localStorage.setItem('ponos-theme', dark ? 'dark' : 'light'); }} catch (error) {{}}
  }});
</script>
</body>"""


def home_other(lang: str) -> str:
    return "/fr/" if lang == "en" else "/"


def _picture(ill: Illustration, theme: str) -> str:
    """Une carte porte les deux thèmes ; le CSS n'affiche que celui de la page (`.dark`).

    Un `<img>` en SVG suivrait `prefers-color-scheme` et non le sélecteur de thème du
    site : les cartes servent donc le raster de chaque thème, paresseux (un `display:none`
    ne charge rien).
    """
    stem = f"{ill.file}-dark" if theme == "dark" else ill.file
    base = f"/blog/illustrations/{stem}"
    return (
        f'<picture class="ill-{theme}">'
        f'<source type="image/avif" srcset="{base}-480.avif 480w, {base}-960.avif 960w" sizes="(min-width: 64rem) 20rem, 90vw">'
        f'<source type="image/webp" srcset="{base}-480.webp 480w, {base}-960.webp 960w" sizes="(min-width: 64rem) 20rem, 90vw">'
        f'<img src="{base}-960.webp" alt="" loading="lazy" width="960" height="540"></picture>'
    )


def _card(a: Article, ill: Illustration) -> str:
    w = WORDS[a.lang]
    return (
        f'<a class="card" href="/{a.path}">\n'
        f"  {_picture(ill, 'light')}{_picture(ill, 'dark')}\n"
        f'  <div class="card-body">\n'
        f'    <p class="card-product">Ponos</p>\n'
        f'    <p class="card-title">{_e(a.title)}</p>\n'
        f'    <p class="card-meta"><time datetime="{a.published}">{format_date(a.published, a.lang)}</time>'
        f" · {a.minutes} {w['min']}</p>\n"
        f"  </div>\n</a>"
    )


def article_page(
    a: Article, all_articles: dict[str, list[Article]], ills: dict[str, Illustration]
) -> str:
    w = WORDS[a.lang]
    other_lang = "fr" if a.lang == "en" else "en"
    twin = (
        next((t for t in all_articles[other_lang] if t.slug == a.translation), None)
        if a.translation
        else None
    )
    # Une traduction se déclare d'un côté ou de l'autre ; l'autre l'hérite.
    if twin is None:
        twin = next((t for t in all_articles[other_lang] if t.translation == a.slug), None)
    alternates: dict[str, str] = {}
    if twin:
        for article in (a, twin):
            alternates[article.lang] = article.path
        alternates["x-default"] = (a if a.lang == "en" else twin).path
    ill = ills[f"{a.lang}/{a.slug}"]
    image = _asset(ill.raster("share.jpg").lstrip("/"))
    image_alt = ill.alt
    home = f"{SITE}/{_prefix(a.lang)}"
    posting: dict[str, object] = {
        "@type": "BlogPosting",
        "mainEntityOfPage": {"@type": "WebPage", "@id": a.url},
        "headline": a.title,
        "description": a.description,
        "image": [image],
        "datePublished": a.published,
        "dateModified": a.updated or a.published,
        "inLanguage": a.lang,
        "author": ORG,
        "publisher": {
            **ORG,
            "logo": {"@type": "ImageObject", "url": f"{SITE}/apple-touch-icon.png"},
        },
        "keywords": ", ".join(a.tags),
        "url": a.url,
    }
    crumbs: dict[str, object] = {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Ponos", "item": home},
            {"@type": "ListItem", "position": 2, "name": w["blog"], "item": f"{home}blog/"},
            {"@type": "ListItem", "position": 3, "name": a.title, "item": a.url},
        ],
    }
    extra = f'<meta property="article:published_time" content="{a.published}">\n'
    if a.updated:
        extra += f'<meta property="article:modified_time" content="{a.updated}">\n'
    extra += "\n".join(f'<meta property="article:tag" content="{_e(t)}">' for t in a.tags)
    head = _head(
        lang=a.lang, title=f"{a.title} — Ponos", description=a.description, path=a.path,
        alternates=alternates, og_type="article", image=image, image_alt=image_alt,
        json_ld=[posting, crumbs], extra=extra.strip(),
    )  # fmt: skip
    # Le SVG en ligne : il suit le thème du site, ce qu'un `<img>` ne fait pas.
    cover = f'<figure class="wide"><div class="ill">{ill.inline()}</div></figure>\n'
    tags = "".join(f"<span>{_e(t)}</span>" for t in a.tags)
    category = (
        f'<span aria-hidden="true">·</span><span>{_e(a.category)}</span>' if a.category else ""
    )
    updated = ""
    if a.updated and a.updated != a.published:
        label = "Updated" if a.lang == "en" else "Mis à jour le"
        updated = f'<span aria-hidden="true">·</span><span>{label} <time datetime="{a.updated}">{format_date(a.updated, a.lang)}</time></span>'
    more = [x for x in all_articles[a.lang] if x.slug != a.slug][:3]
    cards = ""
    if more:
        cards = (
            f'<section class="wrap more" aria-labelledby="more"><h2 id="more">{w["read_also"]}</h2>'
            f'<div class="cards">{"".join(_card(x, ills[f"{x.lang}/{x.slug}"]) for x in more)}</div></section>'
        )
    body = f"""<div class="crumbs wrap"><a href="/{_prefix(a.lang)}blog/">← {w["blog"]}</a></div>
<article class="prose">
<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span>{category}</p>
  <h1>{_e(a.title)}</h1>
  <p class="lead">{_e(a.description)}</p>
  <p class="byline"><span class="by">Hermez</span><span aria-hidden="true">·</span><time datetime="{a.published}">{format_date(a.published, a.lang)}</time>{updated}<span aria-hidden="true">·</span><span>{a.minutes} {w["minutes"]}</span></p>
</header>
{cover}{markdown(a.body)}
<footer class="article-foot">{tags}<span class="signature">{w["signature"]}</span></footer>
</article>
{cards}"""
    switch = f"/{twin.path}" if twin else f"/{_prefix(other_lang)}blog/"
    return f'<!doctype html>\n<html lang="{a.lang}">\n<head>\n{head}\n</head>\n{_chrome(a.lang, switch, body)}\n'


def index_page(
    lang: str, all_articles: dict[str, list[Article]], ills: dict[str, Illustration]
) -> str:
    w = WORDS[lang]
    articles = all_articles[lang]
    path = f"{_prefix(lang)}blog/"
    home = f"{SITE}/{_prefix(lang)}"
    blog: dict[str, object] = {
        "@type": "Blog",
        "name": w["index_title"],
        "description": w["index_description"],
        "url": f"{SITE}/{path}",
        "inLanguage": lang,
        "publisher": ORG,
        "blogPost": [
            {
                "@type": "BlogPosting",
                "headline": a.title,
                "url": a.url,
                "datePublished": a.published,
            }
            for a in articles
        ],
    }
    crumbs: dict[str, object] = {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Ponos", "item": home},
            {"@type": "ListItem", "position": 2, "name": w["blog"], "item": f"{SITE}/{path}"},
        ],
    }
    image = f"{SITE}/{DEFAULT_COVER}"
    head = _head(
        lang=lang, title=w["index_title"], description=w["index_description"], path=path,
        alternates={"en": "blog/", "fr": "fr/blog/", "x-default": "blog/"}, og_type="website",
        image=image, image_alt="Ponos", json_ld=[blog, crumbs],
    )  # fmt: skip
    cards = "".join(_card(a, ills[f"{lang}/{a.slug}"]) for a in articles) or f"<p>{w['empty']}</p>"
    body = f"""<div class="wrap blog-head">
  <h1>{w["blog"]}</h1>
  <p class="lead">{_e(w["tagline"])}</p>
</div>
<section class="wrap" aria-label="{w["section_of"]}"><div class="cards">{cards}</div></section>"""
    switch = f"/{_prefix('fr' if lang == 'en' else 'en')}blog/"
    return f'<!doctype html>\n<html lang="{lang}">\n<head>\n{head}\n</head>\n{_chrome(lang, switch, body)}\n'


def feed(lang: str, articles: list[Article]) -> str:
    w = WORDS[lang]
    base = f"{SITE}/{_prefix(lang)}blog/"
    updated = max((a.updated or a.published for a in articles), default="2026-01-01")
    entries = []
    for a in articles:
        entries.append(
            f"""  <entry>
    <title>{_e(a.title)}</title>
    <link href="{a.url}"/>
    <id>{a.url}</id>
    <published>{a.published}T00:00:00Z</published>
    <updated>{a.updated or a.published}T00:00:00Z</updated>
    <author><name>Hermez</name><uri>https://hermez.dev</uri></author>
    <summary>{_e(a.description)}</summary>
{"".join(f'    <category term="{_e(t)}"/>' + chr(10) for t in a.tags)}  </entry>"""
        )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="{lang}">
  <title>{_e(w["index_title"])}</title>
  <subtitle>{_e(w["tagline"])}</subtitle>
  <link href="{base}feed.xml" rel="self"/>
  <link href="{base}"/>
  <id>{base}</id>
  <updated>{updated}T00:00:00Z</updated>
  <author><name>Hermez</name><uri>https://hermez.dev</uri></author>
{chr(10).join(entries)}
</feed>
"""


# -- les comparatifs ------------------------------------------------------------------
#
# `/compare/` et une page par outil, en anglais et en français, écrites comme les
# articles : un Markdown par page (`compare/content/<lang>/<slug>.md`, `index.md` pour
# l'index), le même slug dans les deux langues. Ce que le Markdown ne dit pas, la page
# l'ajoute : le fil d'Ariane, la date de vérification, la FAQ en `<details>` et en
# `FAQPage`, les liens vers les autres comparatifs et, pour finir, la commande
# d'installation. Une page sans date de vérification ou sans sources ne se construit pas :
# un comparatif ne dit rien d'un autre outil qu'il ne puisse montrer.


@dataclass
class Comparison:
    lang: str
    slug: str
    name: str
    title: str
    description: str
    verified: str
    order: int
    body: str
    source: Path = field(repr=False, default=Path())

    @property
    def path(self) -> str:
        own = "" if self.slug == "index" else f"{self.slug}/"
        return f"{_prefix(self.lang)}compare/{own}"

    @property
    def url(self) -> str:
        return f"{SITE}/{self.path}"

    def alternates(self) -> dict[str, str]:
        """La même page dans chaque langue : un comparatif garde son slug d'une langue à l'autre."""
        own = "" if self.slug == "index" else f"{self.slug}/"
        pages = {lang: f"{_prefix(lang)}compare/{own}" for lang in LANGS}
        return {**pages, "x-default": pages["en"]}

    def parts(self) -> tuple[str, list[tuple[str, str]]]:
        """Le texte avant `## FAQ`, et chaque question (`### …`) avec sa réponse en Markdown."""
        main, sep, faq = self.body.partition("\n## FAQ\n")
        questions: list[tuple[str, str]] = []
        if sep:
            for block in re.split(r"^### ", faq, flags=re.M)[1:]:
                question, _, answer = block.partition("\n")
                questions.append((question.strip(), answer.strip()))
        return main.strip() + "\n", questions


def parse_comparison(source: Path, lang: str) -> Comparison:
    raw = source.read_text(encoding="utf-8")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", raw, flags=re.S)
    if not match:
        raise SystemExit(f"{source}: il manque le frontmatter (--- … ---) en tête")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip().strip("\"'")
    for required in ("name", "title", "description", "verified", "order"):
        if not meta.get(required):
            raise SystemExit(f"{source}: le frontmatter n'a pas de `{required}`")
    try:
        date.fromisoformat(meta["verified"])
    except ValueError:
        raise SystemExit(f"{source}: `verified` doit s'écrire AAAA-MM-JJ") from None
    comparison = Comparison(
        lang=lang, slug=source.stem, name=meta["name"], title=meta["title"],
        description=meta["description"], verified=meta["verified"], order=int(meta["order"]),
        body=match.group(2).strip() + "\n", source=source,
    )  # fmt: skip
    _, questions = comparison.parts()
    if not questions:
        raise SystemExit(f"{source}: pas de FAQ (`## FAQ`, puis une `### question` chacune)")
    if comparison.slug != "index" and "\n## Sources\n" not in comparison.body:
        raise SystemExit(f"{source}: un comparatif cite ses sources, sous `## Sources`")
    return comparison


def load_comparisons() -> dict[str, list[Comparison]]:
    found: dict[str, list[Comparison]] = {lang: [] for lang in LANGS}
    for lang in LANGS:
        for source in sorted((COMPARISONS / lang).glob("*.md")):
            found[lang].append(parse_comparison(source, lang))
        found[lang].sort(key=lambda c: (c.order, c.slug))
    slugs = {lang: {c.slug for c in found[lang]} for lang in LANGS}
    if slugs["en"] != slugs["fr"]:
        raise SystemExit(
            f"compare/content : chaque page existe dans les deux langues ({slugs['en'] ^ slugs['fr']})"
        )
    if found["en"] and "index" not in slugs["en"]:
        raise SystemExit("compare/content : il manque index.md, la page /compare/")
    return found


def _faq(questions: list[tuple[str, str]]) -> tuple[str, dict[str, object]]:
    """La FAQ dessinée (`#faq`, que `events.js` compte comme celle de l'accueil) et son `FAQPage`."""
    items: list[str] = []
    entities: list[dict[str, object]] = []
    for question, answer in questions:
        answer_html = markdown(answer)
        items.append(
            f'<details id="{slugify(question)[:48].rstrip("-")}"><summary><h3>{inline(question)}</h3>'
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
            f'</summary><div class="faq-body">{answer_html}</div></details>'
        )
        text = html.unescape(re.sub(r"<[^>]+>", "", answer_html.replace("\n", " ")))
        entities.append(
            {
                "@type": "Question",
                "name": html.unescape(re.sub(r"<[^>]+>", "", inline(question))),
                "acceptedAnswer": {"@type": "Answer", "text": " ".join(text.split())},
            }
        )
    drawn = (
        f'<h2 id="questions">FAQ</h2>\n<div class="faq" id="faq">\n{chr(10).join(items)}\n</div>'
    )
    return drawn, {"@type": "FAQPage", "mainEntity": entities}


def _install_block(lang: str) -> str:
    """La fin de chaque comparatif : la commande, et `Copier` (`copy-install`, `place: install`)."""
    w = WORDS[lang]
    return f"""<section class="wrap get-ponos" id="install" aria-labelledby="install-title">
  <h2 id="install-title">{w["install_title"]}</h2>
  <p>{_e(w["install_text"])}</p>
  <div class="install">
    <span class="p" aria-hidden="true">$</span>
    <code>{_e(INSTALL_COMMAND)}</code>
    <button class="btn btn-outline btn-sm" type="button" aria-label="{_e(w["install_copy_label"])}" data-done="{_e(w["install_copied"])}">{w["install_copy"]}</button>
  </div>
  <p class="install-source">{inline(w["install_source"])}</p>
</section>
<script>
  /* Copier la commande, et le bouton le dit un instant. */
  document.querySelector('.install button').addEventListener('click', function () {{
    var btn = this, label = btn.textContent;
    var done = function (said) {{ btn.textContent = said; setTimeout(function () {{ btn.textContent = label; }}, 2000); }};
    var text = document.querySelector('.install code').textContent.trim();
    if (navigator.clipboard && window.isSecureContext) {{
      navigator.clipboard.writeText(text).then(function () {{ done(btn.getAttribute('data-done')); }}, function () {{ done('×'); }});
    }}
  }});
</script>"""


def _crumbs(c: Comparison, index: Comparison) -> tuple[str, dict[str, object]]:
    w = WORDS[c.lang]
    home = f"{SITE}/{_prefix(c.lang)}"
    trail: list[tuple[str, str]] = [("Ponos", home), (w["compare"], index.url)]
    if c.slug != "index":
        trail.append((c.name, c.url))
    links = []
    for position, (name, url) in enumerate(trail, start=1):
        if position == len(trail):
            links.append(f'<span aria-current="page">{_e(name)}</span>')
        else:
            links.append(f'<a href="{url.removeprefix(SITE)}">{_e(name)}</a>')
    drawn = (
        f'<nav class="crumbs wrap" aria-label="{_e(w["breadcrumb"])}">'
        + ' <span aria-hidden="true">›</span> '.join(links)
        + "</nav>"
    )
    data: dict[str, object] = {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": position, "name": name, "item": url}
            for position, (name, url) in enumerate(trail, start=1)
        ],
    }
    return drawn, data


def comparison_page(c: Comparison, all_comparisons: dict[str, list[Comparison]]) -> str:
    w = WORDS[c.lang]
    pages = all_comparisons[c.lang]
    index = next(x for x in pages if x.slug == "index")
    tools = [x for x in pages if x.slug != "index"]
    main, questions = c.parts()
    faq, faq_data = _faq(questions)
    crumbs, crumbs_data = _crumbs(c, index)
    alternates = c.alternates()
    json_ld: list[dict[str, object]] = [crumbs_data, faq_data]
    if c.slug == "index":
        json_ld.append(
            {
                "@type": "ItemList",
                "itemListElement": [
                    {"@type": "ListItem", "position": n, "name": t.name, "url": t.url}
                    for n, t in enumerate(tools, start=1)
                ],
            }
        )
    head = _head(
        lang=c.lang, title=f"{c.title} — Ponos", description=c.description, path=c.path,
        alternates=alternates, og_type="article" if c.slug != "index" else "website",
        image=f"{SITE}/{DEFAULT_COVER}", image_alt="Ponos", json_ld=json_ld,
    )  # fmt: skip
    verified = f'<span>{w["verified"]} <time datetime="{c.verified}">{format_date(c.verified, c.lang)}</time></span>'
    if c.slug == "index":
        cards = "".join(
            f'<a class="card compare-card" href="/{t.path}"><div class="card-body">'
            f'<p class="card-product">Ponos vs</p><p class="card-title">{_e(t.name)}</p>'
            f"<p>{_e(t.description)}</p>"
            f'<p class="card-meta">{w["verified"]} <time datetime="{t.verified}">{format_date(t.verified, c.lang)}</time></p>'
            "</div></a>"
            for t in tools
        )
        after = f'<section class="wrap" aria-label="{_e(w["compare"])}"><div class="cards">{cards}</div></section>'
        byline = f'<p class="byline"><span class="by">Hermez</span><span aria-hidden="true">·</span>{verified}</p>'
    else:
        others = "".join(
            f'<li><a href="/{t.path}">Ponos vs {_e(t.name)}</a></li>'
            for t in tools
            if t.slug != c.slug
        )
        after = (
            f'<section class="wrap more compare-more" aria-labelledby="more"><h2 id="more">{w["other_comparisons"]}</h2>'
            f'<ul>{others}<li><a href="/{index.path}">{w["all_comparisons"]}</a></li></ul></section>'
        )
        byline = (
            f'<p class="byline"><span class="by">Hermez</span><span aria-hidden="true">·</span>{verified}'
            f'<span aria-hidden="true">·</span><span>{w["sources_note"]}</span></p>'
        )
    # L'index montre ses comparatifs sous l'en-tête, avant de dire comment ils sont écrits.
    between = ""
    if c.slug == "index":
        between = f'</article>\n{after}\n<article class="prose compare">\n'
        after = ""
    body = f"""{crumbs}
<article class="prose compare">
<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span><span aria-hidden="true">·</span><span>{w["compare"]}</span></p>
  <h1>{_e(c.title)}</h1>
  <p class="lead">{_e(c.description)}</p>
  {byline}
</header>
{between}{markdown(main)}
{faq}
<footer class="article-foot"><span class="signature">{w["signature"]}</span></footer>
</article>
{after}
{_install_block(c.lang)}"""
    other = "fr" if c.lang == "en" else "en"
    return (
        f'<!doctype html>\n<html lang="{c.lang}">\n<head>\n{head}\n</head>\n'
        f"{_chrome(c.lang, '/' + alternates[other], body, section='compare')}\n"
    )


def _twin(a: Article, all_articles: dict[str, list[Article]]) -> Article | None:
    other = all_articles["fr" if a.lang == "en" else "en"]
    return next((t for t in other if t.slug == a.translation or t.translation == a.slug), None)


def sitemap(
    all_articles: dict[str, list[Article]], comparisons: dict[str, list[Comparison]]
) -> str:
    def entry(loc: str, alternates: dict[str, str], lastmod: str = "") -> str:
        links = "".join(
            f'\n    <xhtml:link rel="alternate" hreflang="{k}" href="{SITE}/{v}"/>'
            for k, v in alternates.items()
        )
        mod = f"\n    <lastmod>{lastmod}</lastmod>" if lastmod else ""
        return f"  <url>\n    <loc>{SITE}/{loc}</loc>{mod}{links}\n  </url>"

    both = {"en": "", "fr": "fr/", "x-default": ""}
    blog = {"en": "blog/", "fr": "fr/blog/", "x-default": "blog/"}
    entries = [entry("", both), entry("fr/", both), entry("blog/", blog), entry("fr/blog/", blog)]
    for lang in LANGS:
        for a in all_articles[lang]:
            twin = _twin(a, all_articles)
            alternates: dict[str, str] = {}
            if twin:
                alternates = {
                    a.lang: a.path,
                    twin.lang: twin.path,
                    "x-default": (a if a.lang == "en" else twin).path,
                }
            entries.append(entry(a.path, alternates, a.updated or a.published))
    for lang in LANGS:
        for c in comparisons[lang]:
            entries.append(entry(c.path, c.alternates(), c.verified))
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(entries)
        + "\n</urlset>\n"
    )


def llms_block(all_articles: dict[str, list[Article]]) -> str:
    lines = [LLMS_START, "## Blog", ""]
    lines.append(
        f"- [Blog]({SITE}/blog/): articles on running Claude Code on a backlog with Ponos; Atom feed at {SITE}/blog/feed.xml"
    )
    lines.append(
        f"- [Blog en français]({SITE}/fr/blog/): the same blog, in French; Atom feed at {SITE}/fr/blog/feed.xml"
    )
    for lang in LANGS:
        for a in all_articles[lang]:
            lines.append(f"- [{a.title}]({a.url}) ({lang}, {a.published}): {a.description}")
    lines.append(LLMS_END)
    return "\n".join(lines)


def llms_compare_block(comparisons: dict[str, list[Comparison]]) -> str:
    lines = [LLMS_COMPARE_START, "## Compare", ""]
    for lang in LANGS:
        for c in comparisons[lang]:
            lines.append(f"- [{c.title}]({c.url}) ({lang}, verified {c.verified}): {c.description}")
    lines.append(LLMS_COMPARE_END)
    return "\n".join(lines)


def _replace_block(text: str, start: str, end: str, block: str) -> str:
    if start in text:
        return re.sub(re.escape(start) + r".*?" + re.escape(end), lambda _: block, text, flags=re.S)
    return text.rstrip("\n") + "\n\n" + block + "\n"


def llms(all_articles: dict[str, list[Article]], comparisons: dict[str, list[Comparison]]) -> str:
    text = (DOCS / "llms.txt").read_text(encoding="utf-8")
    text = _replace_block(text, LLMS_START, LLMS_END, llms_block(all_articles))
    return _replace_block(
        text, LLMS_COMPARE_START, LLMS_COMPARE_END, llms_compare_block(comparisons)
    )


def outputs() -> dict[Path, str]:
    articles = load()
    ills = load_illustrations(articles)
    files: dict[Path, str] = {}
    for lang in LANGS:
        folder = DOCS / _prefix(lang) / "blog"
        files[folder / "index.html"] = index_page(lang, articles, ills)
        files[folder / "feed.xml"] = feed(lang, articles[lang])
        for a in articles[lang]:
            files[folder / a.slug / "index.html"] = article_page(a, articles, ills)
    comparisons = load_comparisons()
    for lang in LANGS:
        for c in comparisons[lang]:
            files[DOCS / c.path / "index.html"] = comparison_page(c, comparisons)
    files[DOCS / "sitemap.xml"] = sitemap(articles, comparisons)
    files[DOCS / "llms.txt"] = llms(articles, comparisons)
    return files


def stale_pages(files: dict[Path, str]) -> list[Path]:
    """Les pages d'article ou de comparatif que plus aucun source ne produit (une page retirée)."""
    kept = set(files)
    found: list[Path] = []
    for lang in LANGS:
        folder = DOCS / _prefix(lang) / "blog"
        if folder.is_dir():
            found += [p for p in folder.glob("*/index.html") if p not in kept]
        folder = DOCS / _prefix(lang) / "compare"
        if folder.is_dir():
            found += [p for p in folder.glob("*/index.html") if p not in kept]
    return found


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="ne rien écrire ; échouer si le build commité est périmé",
    )
    args = parser.parse_args()
    files = outputs()
    stale = stale_pages(files)
    behind = [
        p for p, text in files.items() if not p.exists() or p.read_text(encoding="utf-8") != text
    ]
    if args.check:
        if behind or stale:
            for path in [*behind, *stale]:
                print(f"périmé : {path.relative_to(ROOT)}", file=sys.stderr)
            print("python3 scripts/build_blog.py, puis commite le résultat", file=sys.stderr)
            return 1
        return 0
    for path in stale:
        path.unlink()
        path.parent.rmdir()
    for path in behind:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(files[path], encoding="utf-8")
        print(f"écrit : {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
