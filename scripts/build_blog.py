#!/usr/bin/env python3
"""Le blog du site, ses comparatifs, ses cas d'usage, sa page sécurité et sa documentation, des fichiers Markdown aux pages que GitHub Pages sert.

    python3 scripts/build_blog.py          écrit docs/blog/, docs/compare/, docs/use-cases/, docs/safety/, docs/help/ (et leurs /fr/), docs/docs/ (depuis guide/), les pages légales, sitemap.xml, les blocs Blog, Docs, Compare, Use cases et Safety de llms.txt, et le compte des pull requests de Ponos (accueil, README, llms.txt)
    python3 scripts/build_blog.py --offline  le même build sans l'API GitHub : le compte commité est gardé (un rejeu, `.ponos.toml`)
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

Les mentions légales et la politique de confidentialité passent par le même
build (`blog/legal/<lang>/<slug>.md`, servies à `/<slug>/` et `/fr/<slug>/`) :
elles prennent l'habillage du blog, son pied de page et le sitemap sans une
page HTML de plus à tenir à la main. Leurs adresses sont fixées dans
`LEGAL_PAGES`, que chaque pied de page du site nomme : une page renommée ici
serait un lien mort partout ailleurs.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "blog" / "content"
COMPARISONS = ROOT / "compare" / "content"
USE_CASES = ROOT / "use-cases" / "content"
LEGAL = ROOT / "blog" / "legal"
SAFETY = ROOT / "safety" / "content"
HELP = ROOT / "help" / "content"
INSTALL_COMMAND = "curl -LsSf https://the-ponos.app/install | sh"
DOCS = ROOT / "docs"
SITE = "https://the-ponos.app"
LANGS = ("en", "fr")
# L'accueil, lui, se lit en plus de langues que le reste du site : HOME_LANGS, plus bas.
OG_LOCALES = {"en": "en_US", "fr": "fr_FR", "de": "de_DE", "es": "es_ES", "pt-BR": "pt_BR"}
# Change avec celle de home/index.html à chaque nouveau dessin de la mascotte : un réseau garde
# une image par son URL, le favicon et la carte de partage de l'index changent donc d'URL avec lui.
MASCOT_VERSION = "lcd"
# La carte de partage a sa propre version : elle change quand la scène change, pas la tête.
SHARE_VERSION = "lcd"
# Une carte par langue que le site partage — le texte est dessiné dedans ; l'allemand, l'espagnol
# et le portugais prennent l'anglaise. `node scripts/mascot.mjs` les écrit.
SHARE_CARDS = {"fr": "mascot/og-fr.png"}


def share_card(lang: str) -> str:
    """L'image de partage d'une page dans sa langue, en URL absolue, versionnée."""
    return f"{SITE}/{SHARE_CARDS.get(lang, 'mascot/og.png')}?v={SHARE_VERSION}"


ILLUSTRATIONS = ROOT / "blog" / "illustrations"
ILLUSTRATIONS_OUT = DOCS / "blog" / "illustrations"
ILLUSTRATION_DECLARED = ILLUSTRATIONS / "illustrations.json"
ILLUSTRATION_RASTERS = (
    "480.avif", "480.webp", "960.avif", "960.webp",
    "dark-480.avif", "dark-480.webp", "dark-960.avif", "dark-960.webp", "share.jpg",
)  # fmt: skip
DOCS_URL = "/docs/"
REPOSITORY = "https://github.com/hermez-agency/ponos"
# L'espace communautaire : GitHub Discussions, sur le dépôt même — rien à animer ailleurs.
COMMUNITY = f"{REPOSITORY}/discussions"
# La lettre des nouveautés : un formulaire Brevo par langue (Contacts › Formulaires,
# « Ponos — News (EN) » et « Ponos — Nouveautés (FR) »), chacun dans sa liste, en double
# confirmation. Le site poste au formulaire « HTML simple » de Brevo : `EMAIL`, le piège à
# robots `email_address_check`, laissé vide, et `locale`. `docs/newsletter.js` l'envoie
# sans quitter la page (`?isAjax=1`, que Brevo permet depuis the-ponos.app) ; sans script,
# le navigateur le poste lui-même et Brevo répond par sa page. Les accueils en d'autres
# langues prennent la lettre anglaise : il n'y en a que deux.
NEWSLETTER = {
    "en": "https://2a8b806b.sibforms.com/serve/MUIFAJPu72QmOtSStPcIHD-pwGRX2mhFVa5Mfil1LtZb3q2F-UfPJfOATeX8_P1i6nYgvCO8RqWW0bk6MCKNr4_CaAF8M683qpzn5XVDO_QS8d84RtuD95TB9yvx9VGBFaX8MeQJkfg-YFIVl_Q3pxo5-VCBiMJ75hTtl_9gVoYbF7Dii7s-Bt1OomNElEhlIhefJ6u2qKlyMOqqTQ==",
    "fr": "https://2a8b806b.sibforms.com/serve/MUIFAK2-B4IfcAhKSVzqnu9Eg3VrHg6ZTffECvT1QLjacZsdePfgCwmtaLeWFF2NbQujKnW6pZDQwM_h8g8Ft_HR9E1QQoqRbEbpUdfYhk5N4kfsv8bQTgtqzECYP7K5g8EofJKWj4JbmUTeqg_HECZs4PhE8ENLjngEhAEzUgIGIkUuBRrHecC12Db7VI7dhaTO8fUwArOj4uBKzw==",
}
LLMS_START = "<!-- blog:start — écrit par scripts/build_blog.py -->"
LLMS_END = "<!-- blog:end -->"
LLMS_COMPARE_START = "<!-- compare:start — écrit par scripts/build_blog.py -->"
LLMS_COMPARE_END = "<!-- compare:end -->"
LLMS_USE_CASES_START = "<!-- use-cases:start — écrit par scripts/build_blog.py -->"
LLMS_USE_CASES_END = "<!-- use-cases:end -->"
LLMS_SAFETY_START = "<!-- safety:start — écrit par scripts/build_blog.py -->"
LLMS_SAFETY_END = "<!-- safety:end -->"
LLMS_DOCS_START = "<!-- docs:start — écrit par scripts/build_blog.py -->"
LLMS_DOCS_END = "<!-- docs:end -->"
GUIDE = ROOT / "guide"

MONTHS = {
    "en": "January February March April May June July August September October November December",
    "fr": "janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
    "de": "Januar Februar März April Mai Juni Juli August September Oktober November Dezember",
    "es": "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre",
    "pt-BR": "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro",
}

# L'adresse de chaque page légale, par langue : le nom du fichier source, et le lien
# que les pieds de page de l'accueil (home/index.html) et de docs/404.html écrivent.
LEGAL_PAGES = {
    "en": {"legal": "legal", "privacy": "privacy"},
    "fr": {"legal": "mentions-legales", "privacy": "confidentialite"},
}

OTHER_LINKS = {
    "en": ("Documentation", "Repository", "Changelog"),
    # La documentation n'existe qu'en anglais : le lien le dit avant qu'on le suive.
    "fr": ("Documentation (en anglais)", "Dépôt", "Changelog"),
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
        "install_demo": "See it in action",
        "install_repo": "Ponos on GitHub",
        "breadcrumb": "Breadcrumb",
        "use_cases": "Use cases",
        "other_use_cases": "The other kinds of task",
        "all_use_cases": "All four kinds",
        "ticket": "ticket",
        "demo_note": "Demonstration board, made-up data",
        "legal": "Legal notice",
        "privacy": "Privacy",
        "updated": "Updated",
        "safety": "Safety",
        "help": "Help Ponos",
        "help_done": "Done",
        "help_progress": "{done} of {total} done",
        "help_copied": "Link copied",
        "help_ask": "Ponos is free and open source, made by a small team.",
        "help_ask_link": "Help it in a minute",
        "star": "Star",
        "star_label": "Star Ponos on GitHub",
        "community": "Community",
        "community_label": "Ponos's community, on GitHub Discussions",
        "install": "Install",
        "home_label": "Ponos, home",
        "news_title": "Not ready to install? Stay in the loop",
        "news_text": "One short email when Ponos changes in a way worth knowing — a few a year, nothing else. You confirm it by email, and every letter has its unsubscribe link.",
        "news_label": "Your email address",
        "news_placeholder": "you@example.com",
        "news_button": "Subscribe",
        "news_sending": "Sending…",
        "news_ok": "Almost there: open the email we just sent you and confirm.",
        "news_error": "That did not go through. Try again in a moment, or write to contact@hermez.dev.",
        "news_more": "Or follow the blog's [Atom feed]({feed}), and talk with us on [GitHub Discussions]({community}). [What we do with your address]({privacy}).",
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
        "install_demo": "Le voir en action",
        "install_repo": "Ponos sur GitHub",
        "breadcrumb": "Fil d'Ariane",
        "use_cases": "Cas d'usage",
        "other_use_cases": "Les autres sortes de tâche",
        "all_use_cases": "Les quatre sortes",
        "ticket": "ticket",
        "demo_note": "Tableau de démonstration, données fictives",
        "legal": "Mentions légales",
        "privacy": "Confidentialité",
        "updated": "Mis à jour le",
        "safety": "Sécurité",
        "help": "Aider Ponos",
        "help_done": "Fait",
        "help_progress": "{done} sur {total} faits",
        "help_copied": "Lien copié",
        "help_ask": "Ponos est gratuit et open source, fait par une petite équipe.",
        "help_ask_link": "L'aider en une minute",
        "star": "Star",
        "star_label": "Star : une étoile pour Ponos sur GitHub",
        "community": "Communauté",
        "community_label": "La communauté de Ponos, sur GitHub Discussions",
        "install": "Installer",
        "home_label": "Ponos, accueil",
        "news_title": "Pas encore prêt à installer ? Reste au courant",
        "news_text": "Un court e-mail quand Ponos change d'une façon qui compte — quelques-uns par an, rien d'autre. Tu le confirmes par e-mail, et chaque lettre a son lien de désinscription.",
        "news_label": "Ton adresse e-mail",
        "news_placeholder": "toi@exemple.fr",
        "news_button": "S'inscrire",
        "news_sending": "Envoi…",
        "news_ok": "Presque fini : ouvre l'e-mail qu'on vient de t'envoyer et confirme.",
        "news_error": "L'inscription n'est pas passée. Réessaie dans un instant, ou écris à contact@hermez.dev.",
        "news_more": "Ou suis le [flux Atom]({feed}) du blog, et parle avec nous sur [GitHub Discussions]({community}). [Ce qu'on fait de ton adresse]({privacy}).",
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
    # Le dossier du site où la page est servie : `blog/` pour un article, rien pour une page légale.
    folder: str = "blog/"

    @property
    def path(self) -> str:
        return f"{_prefix(self.lang)}{self.folder}{self.slug}/"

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


def parse(source: Path, lang: str, folder: str = "blog/") -> Article:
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
        folder=folder,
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


def load_legal() -> dict[str, list[Article]]:
    """Les pages légales : chacune dans les deux langues, aux adresses de `LEGAL_PAGES`."""
    found = {
        lang: [parse(source, lang, folder="") for source in sorted((LEGAL / lang).glob("*.md"))]
        for lang in LANGS
    }
    for lang, pages in found.items():
        slugs = {p.slug for p in pages}
        if slugs != set(LEGAL_PAGES[lang].values()):
            raise SystemExit(
                f"{LEGAL / lang}: les pages légales sont {sorted(slugs)}, "
                f"les pieds de page attendent {sorted(LEGAL_PAGES[lang].values())}"
            )
        for p in pages:
            if _twin(p, found) is None:
                raise SystemExit(f"{p.source}: une page légale sans sa traduction (`translation:`)")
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

# La langue du visiteur, écrite une fois pour toutes les pages : celles d'ici,
# l'accueil compris (`{{=language_script}}` de home/index.html), et un test vérifie
# que chacune la porte telle quelle. Elle ne connaît aucune langue par son nom :
# elle lit les `hreflang` de la page, si bien qu'une langue de plus n'est qu'une
# page de plus. Côté client, pour que les robots — qui lisent ces mêmes liens
# et n'exécutent pas ce détour — gardent chaque page à son adresse.
LANGUAGE_SCRIPT = """<script>
  /* Only from the default page (x-default), and with location.replace, so Back
     does not land on a page that sends you on again. The switch — a link with
     both hreflang and lang — keeps the visitor's choice, which then wins over
     the browser's languages. */
  (function () {
    var key = "ponos-lang", page = document.documentElement.lang.toLowerCase(), pages = {};
    document.addEventListener("click", function (event) {
      var link = event.target.closest && event.target.closest("a[hreflang][lang]");
      if (link) try { localStorage.setItem(key, link.getAttribute("hreflang")); } catch (error) {}
    }, true);
    var links = document.querySelectorAll('link[rel="alternate"][hreflang]');
    for (var i = 0; i < links.length; i++) pages[links[i].hreflang.toLowerCase()] = links[i].href;
    if (!pages["x-default"] || pages[page] !== pages["x-default"]) return;
    var kept = null;
    try { kept = localStorage.getItem(key); } catch (error) { /* storage off: the browser decides */ }
    var asked = kept ? [kept] : navigator.languages || [navigator.language || ""];
    /* pt-BR, then pt, then any pt-…: a Portuguese from Portugal still reads the
       Brazilian page rather than the English one. */
    for (var j = 0; j < asked.length; j++) {
      var tag = String(asked[j]).toLowerCase(), code = tag.split("-")[0], to = pages[tag] || pages[code];
      for (var name in pages) if (!to && name !== "x-default" && name.split("-")[0] === code) to = pages[name];
      if (!to) continue;
      if (to === pages[page]) return;
      return location.replace(new URL(to).pathname + location.search + location.hash);
    }
  })();
</script>"""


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
    tags.append(LANGUAGE_SCRIPT)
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
        f'<meta property="og:locale" content="{OG_LOCALES[lang]}">',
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
        "  /* Avant le premier rendu, comme la page d'accueil : le choix du visiteur, sinon sombre. */",
        '  try { var kept = localStorage.getItem("ponos-theme");',
        '    document.documentElement.classList.toggle("dark", kept !== "light");',
        '  } catch (error) { document.documentElement.classList.add("dark"); }',
        "</script>",
        '<link rel="stylesheet" href="/tokens.css">',
        '<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>',
        '<link href="https://cdn.jsdelivr.net/npm/@fontsource-variable/space-grotesk@5/index.css" rel="stylesheet">',
        '<link rel="stylesheet" href="/blog/blog.css">',
        '<link rel="stylesheet" href="/nav.css">',
        '<script src="/nav.js" defer></script>',
        '<script src="https://umami.cardona.digital/nx.js" defer data-website-id="a3af4ed4-63b2-4732-93a2-a43d156910ec" data-domains="the-ponos.app"></script>',
        '<script src="/events.js" defer></script>',
    ]
    return "\n".join(tags)


def legal_href(lang: str, page: str) -> str:
    return f"/{_prefix(lang)}{LEGAL_PAGES[lang][page]}/"


# L'étoile du bouton « Star » de la nav, la même que celle des deux accueils, écrits à la main.
STAR_ICON = (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'stroke-linejoin="round" aria-hidden="true"><path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77 '
    '5.82 21.02 7 14.14l-5-4.87 6.91-1.01L12 2Z"/></svg>'
)


# La bulle du lien « Community », vers GitHub Discussions — la même que celle des accueils.
COMMUNITY_ICON = (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>'
)


CHEVRON = (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
)
THEME_ICONS = (
    '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-2.93 '
    '1.41-1.41m11.32-11.32 1.41-1.41M2 12h2m16 0h2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41"/></svg>'
    '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>'
)
MENU_ICONS = (
    '<svg class="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
    '<svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'
)
# Les rubriques que le menu « Ressources » regroupe : une page de l'une d'elles l'allume.
RESOURCES = ("use-cases", "compare", "blog", "docs", "help", "changelog", "safety")


# Les entrées du menu « Ressources », dans l'ordre : la rubrique, la clé de son nom,
# son adresse vue de la racine anglaise. La documentation n'a pas de clé à elle :
# son nom est celui d'`OTHER_LINKS`, qui dit en français qu'elle est en anglais.
RESOURCE_LINKS = (
    ("use-cases", "use_cases", "use-cases/"),
    ("compare", "compare", "compare/"),
    ("blog", "blog", "blog/"),
    ("docs", "documentation", "docs/"),
    ("help", "help_center", "help/questions/"),
    ("changelog", "changelog", "changelog/"),
    ("safety", "safety", "safety/"),
)


def _resources(lang: str) -> list[tuple[str, str, str]]:
    """(rubrique, nom, adresse) du menu « Ressources » et de sa colonne du pied de page."""
    home = f"/{_prefix(lang)}"
    return [
        (
            section,
            _nav_say(lang, key),
            DOCS_URL if section == "docs" else f"{home}{path}",
        )
        for section, key, path in RESOURCE_LINKS
    ]


# -- l'en-tête -----------------------------------------------------------------------
#
# Un seul menu pour tout le site, accueils compris : `site_header` l'écrit, et personne
# d'autre. Il ne porte aucune ancre d'une page — seulement des pages, et « Installer »,
# vers la section `#install` de l'accueil. Ses liens sont écrits comme ceux du gabarit de
# l'accueil (relatifs, vus de la racine anglaise) : chaque lecteur les place ensuite chez
# lui, l'accueil par `_home_link`, les autres pages par `_inner_link`. Son style et son
# comportement sont `docs/nav.css` et `docs/nav.js`, que toutes les pages chargent.

# La clé du nom de chaque entrée, pour les langues qui n'ont que l'accueil : la phrase
# anglaise y est la clé de `home/<code>.json`, comme pour le reste de cette page.
NAV_KEYS = (
    "home_label", "product", "guides", "resources", "all_product", "all_guides",
    "use_cases", "compare", "blog", "documentation", "help_center", "changelog", "safety",
    "docs", "community", "community_label", "star", "star_label", "install", "menu",
    "group_steer", "group_automate", "group_connect", "group_anywhere",
)  # fmt: skip

# Les groupes des pages produit, dans l'ordre : le `group` du frontmatter de chacune.
# L'index, le menu Produit et celui du téléphone les montrent tels quels.
PRODUCT_GROUPS = ("steer", "automate", "connect", "anywhere")


def _nav_word(lang: str, key: str) -> str:
    if key == "documentation":
        return OTHER_LINKS[lang][0]
    return SITE_WORDS[lang][key] if key in SITE_WORDS[lang] else WORDS[lang][key]


def _nav_say(code: str, key: str) -> str:
    if code in LANGS:
        return _nav_word(code, key)
    return home_say(_nav_word("en", key), code)


def nav_phrases() -> list[str]:
    """Ce que le menu dit en anglais : une langue de l'accueil les traduit toutes."""
    pages = [name for section in ("product", "guides") for name, _ in _menu_pages(section, "en")]
    return [*(_nav_word("en", key) for key in NAV_KEYS), TOGGLE_LABEL, *pages]


def _nav_pages(section: str, code: str) -> list[tuple[str, str]]:
    """(nom, adresse relative) des pages d'une rubrique ; sans page dans la langue, l'anglaise."""
    lang = code if code in LANGS else "en"
    return [
        (name if code in LANGS else home_say(name, code), href.removeprefix(f"/{_prefix(lang)}"))
        for name, href in _menu_pages(section, lang)
    ]


def _nav_groups(code: str) -> list[tuple[str, list[tuple[str, str]]]]:
    """(nom du groupe, ses pages) du menu « Produit »."""
    lang = code if code in LANGS else "en"
    pages = dict(
        zip([slug for slug, _ in _product_slugs(lang)], _nav_pages("product", code), strict=True)
    )
    return [
        (
            _nav_say(code, f"group_{group}"),
            [pages[s] for s, g in _product_slugs(lang) if g == group],
        )
        for group in PRODUCT_GROUPS
    ]


def _drop(label: str, items: str, current: bool, kind: str) -> str:
    """Un menu : un `<details>`, qui s'ouvre sans script et que `nav.js` ferme. Celui qui
    a des colonnes (`.nav-col`) s'étale sous l'en-tête plutôt que sous son bouton."""
    mark = ' aria-current="true"' if current else ""
    columns = ' class="nav-col"' in items
    wide = " data-wide" if columns and kind == "nav-drop" else ""
    button = ' class="btn btn-ghost btn-sm"' if kind == "nav-drop" else ""
    shape = " nav-columns" if columns else ""
    panel = f' class="nav-drop-panel{shape}"' if kind == "nav-drop" else ""
    return (
        f'<details class="{kind}"{wide}><summary{button}{mark}>{_e(label)}{CHEVRON}</summary>'
        f"<ul{panel}>{items}</ul></details>"
    )


def site_header(
    code: str,
    *,
    brand: str,
    install: str,
    language: str,
    language_items: str,
    section: str = "",
) -> str:
    """L'en-tête d'une page : `language` est son sélecteur, `language_items` les mêmes
    langues en lignes du menu du téléphone ; `brand`, l'image de sa mascotte et son lien."""

    def say(key: str) -> str:
        return _e(_nav_say(code, key))

    def items(links: list[tuple[str, str]]) -> str:
        return "".join(f'<li><a href="{href}">{_e(name)}</a></li>' for name, href in links)

    def every(key: str, href: str) -> str:
        return f'<li class="apart"><a href="{href}">{say(key)} →</a></li>'

    product = "".join(
        f'<li class="nav-col"><span class="nav-col-title" aria-hidden="true">{_e(title)}</span>'
        f'<ul aria-label="{_e(title)}">{items(links)}</ul></li>'
        for title, links in _nav_groups(code)
    )
    groups = (
        ("product", product + every("all_product", "product/"), section == "product"),
        ("guides", items(_nav_pages("guides", code)) + every("all_guides", "guides/"),
         section == "guides"),
        ("resources", items([(_nav_say(code, key), path) for _, key, path in RESOURCE_LINKS]),
         section in RESOURCES),
    )  # fmt: skip
    drops = "\n      ".join(
        _drop(_nav_say(code, key), links, current, "nav-drop") for key, links, current in groups
    )
    folded = "\n          ".join(
        f"<li>{_drop(_nav_say(code, key), links, current, 'nav-group')}</li>"
        for key, links, current in groups
    )
    docs_current = ' aria-current="page"' if section == "docs" else ""

    def community(place: str, classes: str, body: str) -> str:
        label = f' aria-label="{say("community_label")}"' if place == "header" else ""
        return f'<a{classes} href="{COMMUNITY}"{label} data-umami-event="community" data-umami-event-place="{place}">{body}</a>'

    def star(place: str, classes: str, body: str) -> str:
        label = f' aria-label="{say("star_label")}"' if place == "header" else ""
        return f'<a{classes} href="{REPOSITORY}"{label} data-umami-event="star" data-umami-event-place="{place}">{body}</a>'

    ghost = ' class="btn btn-ghost btn-sm nav-{}"'
    return f"""<header class="nav">
  <div class="wrap nav-in">
    {brand}
    <nav class="nav-links" aria-label="Site">
      {drops}
      <a class="btn btn-outline btn-sm nav-docs" href="docs/"{docs_current}>{say("docs")}</a>
      {community("header", ghost.format("community"), f"{COMMUNITY_ICON}<span>{say('community')}</span>")}
      {star("header", ghost.format("star"), f"{STAR_ICON}<span>{say('star')}</span>")}
    </nav>
{language}
    <button class="btn btn-ghost btn-icon theme-toggle" id="theme-toggle" type="button" aria-label="{_e(_toggle_label(code))}">{THEME_ICONS}</button>
    <a class="btn btn-primary btn-sm nav-install" href="{install}">{say("install")}</a>
    <details class="nav-menu" id="nav-menu">
      <summary class="btn btn-ghost btn-icon" id="nav-menu-button" aria-label="{say("menu")}">{MENU_ICONS}</summary>
      <nav class="nav-menu-panel" id="nav-menu-panel" aria-label="{say("menu")}">
        <ul>
          {folded}
          <li class="apart"><a href="docs/"{docs_current}>{say("docs")}</a></li>
          <li>{star("menu", "", say("star_label"))}</li>
          <li>{community("menu", "", say("community_label"))}</li>
{language_items}
        </ul>
      </nav>
    </details>
  </div>
</header>"""


TOGGLE_LABEL = "Switch between light and dark"


def _toggle_label(code: str) -> str:
    return WORDS[code]["toggle"] if code in LANGS else home_say(TOGGLE_LABEL, code)


def _inner_link(lang: str, attribute: str, target: str) -> str:
    """Un lien de l'en-tête vu d'une page intérieure : depuis la racine, dans sa langue."""
    if target == "docs/":
        said = "" if lang == "en" else ' hreflang="en"'
        return f'{attribute}="{DOCS_URL}"{said}'
    return f'{attribute}="/{_prefix(lang)}{target}"'


def _chrome(lang: str, switch_href: str, content: str, section: str = "blog") -> str:
    w = WORDS[lang]
    home = f"/{_prefix(lang)}"
    doc, repo, _ = OTHER_LINKS[lang]
    other = "fr" if lang == "en" else "en"
    product = _menu_pages("product", lang)
    guides = _menu_pages("guides", lang)
    resources = _resources(lang)
    brand = (
        f'<a class="brand" href="{home}" aria-label="{_e(w["home_label"])}">\n'
        f'      <img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="28" height="28">\n'
        "      Ponos\n    </a>"
    )
    switch = f'href="{switch_href}" hreflang="{other}" lang="{other}"'
    header = site_header(
        lang,
        brand=brand,
        install=f"{home}#install",
        language=f'    <a class="btn btn-ghost btn-sm lang-switch" {switch} aria-label="{_e(w["switch_label"])}">{w["switch"]}</a>',
        language_items=f'          <li class="apart"><a {switch}>{HOME_LANGS[other].name}</a></li>',
        section=section,
    )
    header = _RELATIVE.sub(lambda m: _inner_link(lang, m.group(1), m.group(2)), header)

    def column(items: list[tuple[str, str]]) -> str:
        return "".join(f'<li><a href="{href}">{_e(name)}</a></li>' for name, href in items)

    elsewhere = [
        (repo, REPOSITORY),
        (_say(lang, "report_bug"), f"{REPOSITORY}/issues"),
        (w["feed"], f"/{_prefix(lang)}blog/feed.xml"),
        ("llms.txt", "/llms.txt"),
    ]
    return f"""<body>
{header}

<main>
{content}
</main>

<footer>
  <div class="wrap foot-grid">
    <div class="foot-brand">
      <a class="brand" href="{home}"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="28" height="28"> Ponos</a>
      <p>{w["licence"]} · © 2026 <a href="https://hermez.dev" target="_blank" rel="noopener">{w["signature"]}</a></p>
    </div>
    <nav aria-label="{_e(_say(lang, "product"))}"><h2><a href="{home}product/">{_e(_say(lang, "product"))}</a></h2><ul>{column(product)}</ul></nav>
    <nav aria-label="{_e(_say(lang, "guides"))}"><h2><a href="{home}guides/">{_e(_say(lang, "guides"))}</a></h2><ul>{column(guides)}</ul></nav>
    <nav aria-label="{_e(_say(lang, "resources"))}"><h2>{_e(_say(lang, "resources"))}</h2><ul>{column([(name, href) for _, name, href in resources])}</ul></nav>
    <nav aria-label="Elsewhere"><h2>{_e(_say(lang, "elsewhere"))}</h2><ul>
      <li><a href="{home}help/" data-umami-event="help-open" data-umami-event-place="footer">{w["help"]}</a></li>
      <li><a href="{COMMUNITY}" data-umami-event="community" data-umami-event-place="footer">{w["community"]}</a></li>
      {column(elsewhere)}
      <li><a href="{legal_href(lang, "legal")}">{w["legal"]}</a></li>
      <li><a href="{legal_href(lang, "privacy")}">{w["privacy"]}</a></li>
      <li><a href="{home_other(lang)}" hreflang="{other}" lang="{other}">{"Français" if lang == "en" else "English"}</a></li>
    </ul></nav>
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
    extra += '\n<script src="/newsletter.js" defer></script>'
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
{_install_block(a.lang, links=True)}
{_newsletter(a.lang)}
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
    image = share_card(lang)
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


def legal_page(p: Article, legal: dict[str, list[Article]]) -> str:
    w = WORDS[p.lang]
    twin = _twin(p, legal)
    assert twin is not None  # load_legal le refuse
    alternates = {p.lang: p.path, twin.lang: twin.path}
    alternates["x-default"] = (p if p.lang == "en" else twin).path
    page: dict[str, object] = {
        "@type": "WebPage",
        "name": p.title,
        "description": p.description,
        "url": p.url,
        "inLanguage": p.lang,
        "dateModified": p.published,
        "publisher": ORG,
    }
    head = _head(
        lang=p.lang, title=f"{p.title} — Ponos", description=p.description, path=p.path,
        alternates=alternates, og_type="website", image=share_card(p.lang),
        image_alt="Ponos", json_ld=[page],
    )  # fmt: skip
    body = f"""<article class="prose">
<header>
  <h1>{_e(p.title)}</h1>
  <p class="lead">{_e(p.description)}</p>
  <p class="byline"><span>{w["updated"]} <time datetime="{p.published}">{format_date(p.published, p.lang)}</time></span></p>
</header>
{markdown(p.body)}
<footer class="article-foot"><span class="signature">{w["signature"]}</span></footer>
</article>"""
    return f'<!doctype html>\n<html lang="{p.lang}">\n<head>\n{head}\n</head>\n{_chrome(p.lang, f"/{twin.path}", body, section="")}\n'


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


def _install_block(lang: str, *, links: bool = False) -> str:
    """La fin de chaque comparatif, cas d'usage ou article : la commande, et `Copier`
    (`copy-install`, `place: install`).

    Sous un article (`links`), deux liens de plus pour qui n'est pas prêt à installer : le
    film de l'accueil (`see-in-action`, `place: install`) et le dépôt (`outbound`,
    `github-repo`, que `events.js` marque) — l'article ne l'écrit plus lui-même, un nouvel
    article le reçoit donc sans rien faire. Puis une ligne vers `/help/` (`help-open`,
    `place: install`), pour qui a aimé l'article sans avoir de backlog à donner.
    """
    w = WORDS[lang]
    more = ""
    if links:
        more = f"""
  <p class="install-links">
    <a class="btn btn-outline btn-sm" href="/{_prefix(lang)}#loop" data-umami-event="see-in-action" data-umami-event-place="install">{w["install_demo"]}</a>
    <a class="btn btn-outline btn-sm" href="{REPOSITORY}">{w["install_repo"]}</a>
  </p>
  <p class="install-help">{_e(w["help_ask"])} <a href="/{_prefix(lang)}help/" data-umami-event="help-open" data-umami-event-place="install">{w["help_ask_link"]} →</a></p>"""
    return f"""<section class="wrap get-ponos" id="install" aria-labelledby="install-title">
  <h2 id="install-title">{w["install_title"]}</h2>
  <p>{_e(w["install_text"])}</p>
  <div class="install">
    <span class="p" aria-hidden="true">$</span>
    <code>{_e(INSTALL_COMMAND)}</code>
    <button class="btn btn-outline btn-sm" type="button" aria-label="{_e(w["install_copy_label"])}" data-done="{_e(w["install_copied"])}">{w["install_copy"]}</button>
  </div>{more}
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


def _newsletter(lang: str) -> str:
    """La fin d'un article, sous le bloc d'installation : pour qui n'installe pas encore,
    la lettre des nouveautés (Brevo, `NEWSLETTER`), le flux Atom et GitHub Discussions.

    Le même bloc que celui écrit en bas des accueils (`home/index.html`, `#newsletter`),
    et le même script, `docs/newsletter.js`, qui l'envoie et compte `newsletter-signup`.
    """
    w = WORDS[lang]
    more = w["news_more"].format(
        feed=f"/{_prefix(lang)}blog/feed.xml",
        community=COMMUNITY,
        privacy=f"{legal_href(lang, 'privacy')}#newsletter",
    )
    community = inline(more).replace(
        f'href="{COMMUNITY}" rel="noopener"',
        f'href="{COMMUNITY}" data-umami-event="community" data-umami-event-place="newsletter"',
    )
    return f"""<section class="wrap newsletter" id="newsletter" aria-labelledby="newsletter-title">
  <div class="newsletter-text">
    <h2 id="newsletter-title">{_e(w["news_title"])}</h2>
    <p>{_e(w["news_text"])}</p>
  </div>
  <div class="newsletter-act">
    <form class="newsletter-form" method="post" action="{NEWSLETTER[lang]}" data-place="article" data-sending="{_e(w["news_sending"])}" data-ok="{_e(w["news_ok"])}" data-error="{_e(w["news_error"])}">
      <label class="sr-only" for="newsletter-email">{_e(w["news_label"])}</label>
      <input id="newsletter-email" type="email" name="EMAIL" required autocomplete="email" placeholder="{_e(w["news_placeholder"])}">
      <input type="text" name="email_address_check" value="" tabindex="-1" autocomplete="off" aria-hidden="true" hidden>
      <input type="hidden" name="locale" value="{lang}">
      <button class="btn btn-primary" type="submit">{_e(w["news_button"])}</button>
    </form>
    <p class="newsletter-status" role="status" aria-live="polite"></p>
    <p class="newsletter-more">{community}</p>
  </div>
</section>"""


def _crumbs(c: Comparison, index: Comparison) -> tuple[str, dict[str, object]]:
    leaf = None if c.slug == "index" else (c.name, c.url)
    return _trail(c.lang, WORDS[c.lang]["compare"], index.url, leaf)


def _trail(
    lang: str, section: str, index_url: str, leaf: tuple[str, str] | None
) -> tuple[str, dict[str, object]]:
    """Le fil d'Ariane d'une page de section — Ponos › la section › la page — et son `BreadcrumbList`."""
    w = WORDS[lang]
    home = f"{SITE}/{_prefix(lang)}"
    trail: list[tuple[str, str]] = [("Ponos", home), (section, index_url)]
    if leaf:
        trail.append(leaf)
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
        image=share_card(c.lang), image_alt="Ponos", json_ld=json_ld,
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
{between}{illustrated(c.lang, c.source, main)}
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


# -- les cas d'usage -----------------------------------------------------------------
#
# `/use-cases/` et une page par sorte de tâche (code, rédaction, action externe,
# publication), en anglais et en français, écrites comme les comparatifs : un Markdown par
# page (`use-cases/content/<lang>/<slug>.md`, `index.md` pour l'index), le même slug dans
# les deux langues. Deux lignes du Markdown sont remplacées par la page : `{{ticket}}`, le
# ticket tel qu'on l'écrit (le frontmatter `ticket`, `type`, `project`, `mission`), et
# `{{capture}}`, ce que Ponos rapporte, pris sur la vraie console par
# `scripts/shoot-use-cases.mjs` — un tableau de démonstration aux données fictives, une
# image par langue et par thème. Une page sans l'une ou l'autre ne se construit pas :
# un cas d'usage montre le ticket et ce qui en revient, pas une promesse.


@dataclass
class UseCase:
    lang: str
    slug: str
    name: str
    title: str
    description: str
    order: int
    body: str
    meta: dict[str, str] = field(default_factory=dict)
    source: Path = field(repr=False, default=Path())

    @property
    def path(self) -> str:
        own = "" if self.slug == "index" else f"{self.slug}/"
        return f"{_prefix(self.lang)}use-cases/{own}"

    @property
    def url(self) -> str:
        return f"{SITE}/{self.path}"

    def alternates(self) -> dict[str, str]:
        own = "" if self.slug == "index" else f"{self.slug}/"
        pages = {lang: f"{_prefix(lang)}use-cases/{own}" for lang in LANGS}
        return {**pages, "x-default": pages["en"]}

    def capture(self, theme: str) -> str:
        """L'image de `scripts/shoot-use-cases.mjs` pour cette langue et ce thème."""
        return f"/use-cases/media/{self.slug}-{self.lang}-{theme}.webp"

    def parts(self) -> tuple[str, list[tuple[str, str]]]:
        main, sep, faq = self.body.partition("\n## FAQ\n")
        questions: list[tuple[str, str]] = []
        if sep:
            for block in re.split(r"^### ", faq, flags=re.M)[1:]:
                question, _, answer = block.partition("\n")
                questions.append((question.strip(), answer.strip()))
        return main.strip() + "\n", questions


USE_CASE_FIELDS = ("ticket", "type", "project", "mission", "capture", "caption")


def parse_use_case(source: Path, lang: str) -> UseCase:
    raw = source.read_text(encoding="utf-8")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", raw, flags=re.S)
    if not match:
        raise SystemExit(f"{source}: il manque le frontmatter (--- … ---) en tête")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip().strip("\"'")
    required = ["name", "title", "description", "order"]
    if source.stem != "index":
        required += USE_CASE_FIELDS
    for key in required:
        if not meta.get(key):
            raise SystemExit(f"{source}: le frontmatter n'a pas de `{key}`")
    case = UseCase(
        lang=lang, slug=source.stem, name=meta["name"], title=meta["title"],
        description=meta["description"], order=int(meta["order"]),
        body=match.group(2).strip() + "\n", meta=meta, source=source,
    )  # fmt: skip
    if case.slug != "index":
        for line in ("{{ticket}}", "{{capture}}"):
            if f"\n{line}\n" not in f"\n{case.body}":
                raise SystemExit(
                    f"{source}: la page montre le ticket et ce qui en revient ({line})"
                )
        for theme in ("light", "dark"):
            if not (DOCS / case.capture(theme).lstrip("/")).is_file():
                raise SystemExit(
                    f"{source}: pas de capture {case.capture(theme)} — node scripts/shoot-use-cases.mjs"
                )
    return case


def load_use_cases() -> dict[str, list[UseCase]]:
    found: dict[str, list[UseCase]] = {lang: [] for lang in LANGS}
    for lang in LANGS:
        for source in sorted((USE_CASES / lang).glob("*.md")):
            found[lang].append(parse_use_case(source, lang))
        found[lang].sort(key=lambda c: (c.order, c.slug))
    slugs = {lang: {c.slug for c in found[lang]} for lang in LANGS}
    if slugs["en"] != slugs["fr"]:
        raise SystemExit(
            f"use-cases/content : chaque page existe dans les deux langues ({slugs['en'] ^ slugs['fr']})"
        )
    if found["en"] and "index" not in slugs["en"]:
        raise SystemExit("use-cases/content : il manque index.md, la page /use-cases/")
    return found


def _ticket_card(u: UseCase) -> str:
    """Le ticket tel qu'on l'écrit : son titre, son type, son projet et sa mission."""
    m = u.meta
    return (
        f'<div class="ticket-card"><p class="ticket-head"><small>{WORDS[u.lang]["ticket"]}</small>'
        f'<span class="badge">{_e(m["type"])}</span><span class="ticket-project">{_e(m["project"])}</span></p>'
        f'<p class="ticket-title">{inline(m["ticket"])}</p><p class="ticket-mission">{inline(m["mission"])}</p></div>'
    )


def _capture(u: UseCase) -> str:
    """Ce que Ponos rapporte : la capture du thème de la page (`.dark`), l'autre jamais chargée."""
    alt = _e(u.meta["capture"])
    images = "".join(
        f'<img class="shot-{theme}" src="{u.capture(theme)}" alt="{alt}" width="1280" height="800" loading="lazy">'
        for theme in ("light", "dark")
    )
    note = WORDS[u.lang]["demo_note"]
    return (
        f'<figure class="wide shot"><div>{images}</div>'
        f"<figcaption>{inline(u.meta['caption'])} <span>{_e(note)}.</span></figcaption></figure>"
    )


def use_case_page(u: UseCase, all_cases: dict[str, list[UseCase]]) -> str:
    w = WORDS[u.lang]
    pages = all_cases[u.lang]
    index = next(x for x in pages if x.slug == "index")
    kinds = [x for x in pages if x.slug != "index"]
    main, questions = u.parts()
    if u.slug != "index":
        main = main.replace("{{ticket}}", _ticket_card(u)).replace("{{capture}}", _capture(u))
    crumbs, crumbs_data = _trail(
        u.lang, w["use_cases"], index.url, None if u.slug == "index" else (u.name, u.url)
    )
    json_ld: list[dict[str, object]] = [crumbs_data]
    faq = ""
    if questions:
        faq, faq_data = _faq(questions)
        json_ld.append(faq_data)
    if u.slug == "index":
        json_ld.append(
            {
                "@type": "ItemList",
                "itemListElement": [
                    {"@type": "ListItem", "position": n, "name": k.name, "url": k.url}
                    for n, k in enumerate(kinds, start=1)
                ],
            }
        )
        image = share_card(u.lang)
    else:
        image = f"{SITE}{u.capture('light')}"
    alternates = u.alternates()
    head = _head(
        lang=u.lang, title=f"{u.title} — Ponos", description=u.description, path=u.path,
        alternates=alternates, og_type="article" if u.slug != "index" else "website",
        image=image, image_alt=u.meta.get("capture", "Ponos"), json_ld=json_ld,
    )  # fmt: skip
    between = after = ""
    if u.slug == "index":
        cards = "".join(
            f'<a class="card compare-card" href="/{k.path}"><div class="card-body">'
            f'<p class="card-product">{_e(k.meta["type"])}</p><p class="card-title">{_e(k.name)}</p>'
            f"<p>{_e(k.description)}</p></div></a>"
            for k in kinds
        )
        between = (
            f'</article>\n<section class="wrap" aria-label="{_e(w["use_cases"])}"><div class="cards">{cards}</div></section>\n'
            '<article class="prose compare">\n'
        )
    else:
        others = "".join(
            f'<li><a href="/{k.path}">{_e(k.name)}</a></li>' for k in kinds if k.slug != u.slug
        )
        after = (
            f'<section class="wrap more compare-more" aria-labelledby="more"><h2 id="more">{w["other_use_cases"]}</h2>'
            f'<ul>{others}<li><a href="/{index.path}">{w["all_use_cases"]}</a></li></ul></section>'
        )
    body = f"""{crumbs}
<article class="prose compare use-case">
<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span><span aria-hidden="true">·</span><span>{w["use_cases"]}</span></p>
  <h1>{_e(u.title)}</h1>
  <p class="lead">{_e(u.description)}</p>
</header>
{between}{illustrated(u.lang, u.source, main)}
{faq}
<footer class="article-foot"><span class="signature">{w["signature"]}</span></footer>
</article>
{after}
{_install_block(u.lang)}"""
    other = "fr" if u.lang == "en" else "en"
    return (
        f'<!doctype html>\n<html lang="{u.lang}">\n<head>\n{head}\n</head>\n'
        f"{_chrome(u.lang, '/' + alternates[other], body, section='use-cases')}\n"
    )


# -- ce qui protège ton code ------------------------------------------------------------
#
# `/safety/` et `/fr/safety/` : l'argument principal du site — rien ne part sans ton oui —
# a sa page, écrite comme un cas d'usage (`safety/content/<lang>.md`, un fichier par
# langue) et construite pareil : fil d'Ariane, FAQ, commande d'installation. Chaque
# affirmation y renvoie au guide qui la détaille ; la page ne promet rien que le guide
# ne dise. Ses captures sont des lignes `{{shot <dossier>/<nom> | <alt> | <légende>}}` :
# l'image `/<dossier>/media/<nom>-<lang>-<thème>.webp`, prise sur la vraie console —
# `scripts/shoot-safety.mjs` pour les siennes (`safety/…`), celles des cas d'usage
# (`use-cases/…`) quand l'écran est le même. Une capture qui manque arrête le build.

SHOT = re.compile(r"^\{\{shot ([a-z-]+)/([a-z-]+) \| (.+?) \| (.+?)\}\}$", flags=re.M)


@dataclass
class Safety:
    lang: str
    name: str
    title: str
    description: str
    body: str
    source: Path = field(repr=False, default=Path())

    @property
    def path(self) -> str:
        return f"{_prefix(self.lang)}safety/"

    @property
    def url(self) -> str:
        return f"{SITE}/{self.path}"

    def alternates(self) -> dict[str, str]:
        pages = {lang: f"{_prefix(lang)}safety/" for lang in LANGS}
        return {**pages, "x-default": pages["en"]}

    def shot(self, folder: str, name: str, theme: str) -> str:
        return f"/{folder}/media/{name}-{self.lang}-{theme}.webp"

    def parts(self) -> tuple[str, list[tuple[str, str]]]:
        main, sep, faq = self.body.partition("\n## FAQ\n")
        questions: list[tuple[str, str]] = []
        if sep:
            for block in re.split(r"^### ", faq, flags=re.M)[1:]:
                question, _, answer = block.partition("\n")
                questions.append((question.strip(), answer.strip()))
        return main.strip() + "\n", questions


def parse_safety(source: Path, lang: str) -> Safety:
    raw = source.read_text(encoding="utf-8")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", raw, flags=re.S)
    if not match:
        raise SystemExit(f"{source}: il manque le frontmatter (--- … ---) en tête")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip().strip("\"'")
    for key in ("name", "title", "description"):
        if not meta.get(key):
            raise SystemExit(f"{source}: le frontmatter n'a pas de `{key}`")
    page = Safety(
        lang=lang, name=meta["name"], title=meta["title"], description=meta["description"],
        body=match.group(2).strip() + "\n", source=source,
    )  # fmt: skip
    shots = SHOT.findall(page.body)
    if not shots:
        raise SystemExit(f"{source}: la page montre ce qu'elle affirme ({{{{shot …}}}})")
    for folder, name, _, _ in shots:
        for theme in ("light", "dark"):
            if not (DOCS / page.shot(folder, name, theme).lstrip("/")).is_file():
                raise SystemExit(
                    f"{source}: pas de capture {page.shot(folder, name, theme)} — node scripts/shoot-{folder}.mjs"
                )
    _, questions = page.parts()
    if not questions:
        raise SystemExit(f"{source}: pas de FAQ (`## FAQ`, puis une `### question` chacune)")
    return page


def load_safety() -> dict[str, Safety]:
    found: dict[str, Safety] = {}
    for lang in LANGS:
        source = SAFETY / f"{lang}.md"
        if not source.is_file():
            raise SystemExit(
                f"safety/content : il manque {lang}.md, la page /{_prefix(lang)}safety/"
            )
        found[lang] = parse_safety(source, lang)
    return found


def _shot(page: Safety, found: re.Match[str]) -> str:
    """Une capture de la console : celle du thème de la page (`.dark`), l'autre jamais chargée."""
    folder, name, alt, caption = found.groups()
    images = "".join(
        f'<img class="shot-{theme}" src="{page.shot(folder, name, theme)}" alt="{_e(alt)}" '
        'width="1280" height="800" loading="lazy">'
        for theme in ("light", "dark")
    )
    note = WORDS[page.lang]["demo_note"]
    return (
        f'<figure class="wide shot"><div>{images}</div>'
        f"<figcaption>{inline(caption)} <span>{_e(note)}.</span></figcaption></figure>"
    )


def safety_page(page: Safety) -> str:
    w = WORDS[page.lang]
    main, questions = page.parts()
    figures: list[str] = []

    def hold(found: re.Match[str]) -> str:
        # Mise de côté pendant la conversion : le Markdown en ferait un paragraphe.
        figures.append(_shot(page, found))
        return f"PONOS-SHOT-{len(figures) - 1}"

    drawn = markdown(SHOT.sub(hold, main))
    for n, figure in enumerate(figures):
        drawn = drawn.replace(f"<p>PONOS-SHOT-{n}</p>", figure)
    if "PONOS-SHOT-" in drawn:
        raise SystemExit(f"{page.source}: une ligne {{{{shot …}}}} est un paragraphe à elle seule")
    faq, faq_data = _faq(questions)
    crumbs, crumbs_data = _trail(page.lang, w["safety"], page.url, None)
    alternates = page.alternates()
    first = SHOT.search(main)
    assert first is not None  # parse_safety l'a vérifié
    json_ld: list[dict[str, object]] = [
        {
            "@type": "WebPage",
            "name": page.title,
            "description": page.description,
            "url": page.url,
            "inLanguage": page.lang,
            "publisher": ORG,
            "about": {
                "@type": "SoftwareApplication",
                "name": "Ponos",
                "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Linux, macOS",
                "url": f"{SITE}/",
            },
        },
        crumbs_data,
        faq_data,
    ]
    head = _head(
        lang=page.lang, title=f"{page.title} — Ponos", description=page.description,
        path=page.path, alternates=alternates, og_type="article",
        image=f"{SITE}{page.shot(first.group(1), first.group(2), 'light')}",
        image_alt=first.group(3), json_ld=json_ld,
    )  # fmt: skip
    body = f"""{crumbs}
<article class="prose compare use-case safety">
<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span><span aria-hidden="true">·</span><span>{w["safety"]}</span></p>
  <h1>{_e(page.title)}</h1>
  <p class="lead">{_e(page.description)}</p>
</header>
{drawn}
{faq}
<footer class="article-foot"><span class="signature">{w["signature"]}</span></footer>
</article>
{_install_block(page.lang)}"""
    other = "fr" if page.lang == "en" else "en"
    return (
        f'<!doctype html>\n<html lang="{page.lang}">\n<head>\n{head}\n</head>\n'
        f"{_chrome(page.lang, '/' + alternates[other], body, section='safety')}\n"
    )


def llms_safety_block(safety: dict[str, Safety]) -> str:
    lines = [LLMS_SAFETY_START, "## Safety", ""]
    for lang in LANGS:
        page = safety[lang]
        lines.append(f"- [{page.title}]({page.url}) ({lang}): {page.description}")
    lines.append(LLMS_SAFETY_END)
    return "\n".join(lines)


# -- aider Ponos -------------------------------------------------------------------------
#
# `/help/` et `/fr/help/` : pourquoi une étoile ou un partage compte pour un projet open
# source, puis quelques gestes d'une minute — `help/content/<lang>.md`. Un geste est un
# `### Titre {#id}`, son texte, et sa dernière ligne, un lien seul, qui devient son bouton
# (`[Partager le site](#share)` : le partage du téléphone, sinon l'adresse copiée). L'id est
# le même dans les deux langues : c'est la propriété `gesture` de l'événement `help-gesture`
# et la clé de ce que le visiteur a coché, gardé dans son navigateur (`ponos-help`) et jamais
# envoyé. On demande un coup de main ; la page ne promet rien en échange.

GESTURE = re.compile(r"^### (.+?) \{#([a-z-]+)\}\n(.*?)(?=^#{2,3} |\Z)", flags=re.M | re.S)
ACTION = re.compile(r"^\[(.+)\]\((\S+)\)$")


@dataclass
class Gesture:
    id: str
    title: str
    text: str
    label: str
    href: str


@dataclass
class Help:
    lang: str
    name: str
    title: str
    description: str
    body: str
    gestures: list[Gesture]
    source: Path = field(repr=False, default=Path())

    @property
    def path(self) -> str:
        return f"{_prefix(self.lang)}help/"

    @property
    def url(self) -> str:
        return f"{SITE}/{self.path}"

    def alternates(self) -> dict[str, str]:
        pages = {lang: f"{_prefix(lang)}help/" for lang in LANGS}
        return {**pages, "x-default": pages["en"]}


def parse_help(source: Path, lang: str) -> Help:
    raw = source.read_text(encoding="utf-8")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", raw, flags=re.S)
    if not match:
        raise SystemExit(f"{source}: il manque le frontmatter (--- … ---) en tête")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip().strip("\"'")
    for key in ("name", "title", "description"):
        if not meta.get(key):
            raise SystemExit(f"{source}: le frontmatter n'a pas de `{key}`")
    body = match.group(2).strip() + "\n"
    found = list(GESTURE.finditer(body))
    if not 4 <= len(found) <= 6:
        raise SystemExit(
            f"{source}: de quatre à six gestes (`### Titre {{#id}}`), pas {len(found)}"
        )
    if body[found[0].start() : found[-1].end()] != "".join(m.group(0) for m in found):
        raise SystemExit(f"{source}: les gestes se suivent, sans autre titre entre eux")
    gestures: list[Gesture] = []
    for m in found:
        lines = m.group(3).strip().splitlines()
        action = ACTION.match(lines[-1].strip()) if lines else None
        if not action:
            raise SystemExit(f"{source}: le geste {m.group(2)} finit sur un lien seul, son bouton")
        gestures.append(
            Gesture(
                id=m.group(2), title=m.group(1).strip(), text="\n".join(lines[:-1]).strip(),
                label=action.group(1), href=action.group(2),
            )
        )  # fmt: skip
    ids = [g.id for g in gestures]
    if len(set(ids)) != len(ids):
        raise SystemExit(f"{source}: deux gestes ont le même id")
    body = body[: found[0].start()] + "PONOS-GESTURES\n" + body[found[-1].end() :]
    return Help(
        lang=lang, name=meta["name"], title=meta["title"], description=meta["description"],
        body=body, gestures=gestures, source=source,
    )  # fmt: skip


def load_help() -> dict[str, Help]:
    found: dict[str, Help] = {}
    for lang in LANGS:
        source = HELP / f"{lang}.md"
        if not source.is_file():
            raise SystemExit(f"help/content : il manque {lang}.md, la page /{_prefix(lang)}help/")
        found[lang] = parse_help(source, lang)
    if len({tuple(g.id for g in page.gestures) for page in found.values()}) != 1:
        raise SystemExit("help/content : les deux langues ont les mêmes gestes, dans le même ordre")
    return found


def _gesture(page: Help, g: Gesture) -> str:
    w = WORDS[page.lang]
    event = f'data-umami-event="help-gesture" data-umami-event-gesture="{g.id}"'
    if g.href == "#share":
        home = f"{SITE}/{_prefix(page.lang)}"
        action = (
            f'<button class="btn btn-outline btn-sm" type="button" data-share="{home}" '
            f'data-done="{_e(w["help_copied"])}" {event}>{_e(g.label)}</button>'
        )
    else:
        action = f'<a class="btn btn-outline btn-sm" href="{_e(g.href)}" {event}>{_e(g.label)}</a>'
    return f"""<li class="gesture" data-gesture="{g.id}">
  <h3 id="{g.id}">{_e(g.title)}</h3>
  {markdown(g.text)}
  <div class="gesture-act">{action}<label><input type="checkbox"> {w["help_done"]}</label></div>
</li>"""


def help_page(page: Help) -> str:
    w = WORDS[page.lang]
    total = len(page.gestures)
    progress = w["help_progress"]
    gestures = (
        f'<p class="gestures-progress" aria-live="polite" data-said="{_e(progress)}">'
        f"{_e(progress.format(done=0, total=total))}</p>\n"
        f'<ol class="gestures">\n{"".join(_gesture(page, g) for g in page.gestures)}\n</ol>'
    )
    drawn = markdown(page.body).replace("<p>PONOS-GESTURES</p>", gestures)
    if "PONOS-GESTURES" in drawn:
        raise SystemExit(f"{page.source}: les gestes ne sont pas un bloc à eux seuls")
    crumbs, crumbs_data = _trail(page.lang, w["help"], page.url, None)
    alternates = page.alternates()
    json_ld: list[dict[str, object]] = [
        {
            "@type": "WebPage",
            "name": page.title,
            "description": page.description,
            "url": page.url,
            "inLanguage": page.lang,
            "publisher": ORG,
        },
        crumbs_data,
    ]
    head = _head(
        lang=page.lang, title=f"{page.title} — Ponos", description=page.description,
        path=page.path, alternates=alternates, og_type="website",
        image=share_card(page.lang), image_alt="Ponos", json_ld=json_ld,
    )  # fmt: skip
    body = f"""{crumbs}
<article class="prose help">
<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span><span aria-hidden="true">·</span><span>{w["help"]}</span></p>
  <h1>{_e(page.title)}</h1>
  <p class="lead">{_e(page.description)}</p>
</header>
{drawn}
<footer class="article-foot"><span class="signature">{w["signature"]}</span></footer>
</article>
<script>
  /* What the visitor ticked stays in this browser (localStorage, when it is there), and
     nowhere else. A gesture's button ticks it too: the click is the gesture. */
  (function () {{
    var key = 'ponos-help', done = {{}};
    try {{ done = JSON.parse(localStorage.getItem(key) || '{{}}') || {{}}; }} catch (error) {{ done = {{}}; }}
    var items = document.querySelectorAll('.gesture'), said = document.querySelector('.gestures-progress');
    function show() {{
      var count = 0;
      Array.prototype.forEach.call(items, function (item) {{
        var on = !!done[item.getAttribute('data-gesture')];
        item.querySelector('input').checked = on;
        item.classList.toggle('done', on);
        if (on) count++;
      }});
      said.textContent = said.getAttribute('data-said').replace('{{done}}', count).replace('{{total}}', items.length);
    }}
    function keep(id, on) {{
      if (on) done[id] = true; else delete done[id];
      try {{ localStorage.setItem(key, JSON.stringify(done)); }} catch (error) {{}}
      show();
    }}
    Array.prototype.forEach.call(items, function (item) {{
      var id = item.getAttribute('data-gesture');
      item.querySelector('input').addEventListener('change', function () {{ keep(id, this.checked); }});
      item.querySelector('.gesture-act > :first-child').addEventListener('click', function () {{ keep(id, true); }});
    }});
    var share = document.querySelector('[data-share]');
    if (share) share.addEventListener('click', function () {{
      var url = share.getAttribute('data-share'), label = share.textContent;
      if (navigator.share) {{ navigator.share({{ title: 'Ponos', url: url }}).catch(function () {{}}); return; }}
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () {{
        share.textContent = share.getAttribute('data-done');
        setTimeout(function () {{ share.textContent = label; }}, 2000);
      }}, function () {{}});
    }});
    show();
  }})();
</script>"""
    other = "fr" if page.lang == "en" else "en"
    return (
        f'<!doctype html>\n<html lang="{page.lang}">\n<head>\n{head}\n</head>\n'
        f"{_chrome(page.lang, '/' + alternates[other], body, section='help')}\n"
    )


# -- le site produit : /product/, /guides/, /help/<question>/, /changelog/ -------------
#
# Le site montre Ponos plutôt que de le décrire : une page par fonction (`/product/…`),
# des guides pratiques (`/guides/…`), la FAQ éclatée en une question par page
# (`/help/<question>/`, leur liste à `/help/questions/` — `/help/` reste la page « Aider
# Ponos »), et le journal des nouveautés (`/changelog/`), tiré de CHANGELOG.md. Chaque
# page est un Markdown par langue, au même slug dans les deux : `product/content/<lang>/`,
# `guides/content/<lang>/`, `help/questions/<lang>/` (`index.md` pour la page de la
# rubrique), écrit comme un cas d'usage.
#
# Ses images sont des lignes à elles seules, que le build remplace : `{{shot <dossier>/<nom>
# | <alt> | <légende>}}`, une capture de la console (celle de `docs/<dossier>/media/<nom>-
# <lang>-<thème>.webp`), et `{{film <nom> | <alt> | <légende>}}`, un geste filmé — la vidéo
# en boucle, sans son, son GIF pour un navigateur qui ne la joue pas et son affiche pour
# qui ne veut pas de mouvement (`docs/product/media/<nom>-<lang>-<thème>.mp4`, ou
# `<nom>-<thème>.mp4` pour le terminal, qui ne parle qu'anglais). Toutes viennent de
# `scripts/shoot-product.mjs`, sur le tableau de démonstration de `scripts/demo.py` ; une
# image qui manque arrête le build, et une page produit en montre au moins trois et un
# film, un guide au moins une : une page qui décrit sans montrer ne se construit pas.

PRODUCT = ROOT / "product" / "content"
GUIDES = ROOT / "guides" / "content"
QUESTIONS = ROOT / "help" / "questions"
CHANGELOG = ROOT / "CHANGELOG.md"
CHANGELOG_HIGHLIGHTS = ROOT / "changelog" / "highlights.json"
CHANGELOG_SOURCE = f"{REPOSITORY}/blob/main/CHANGELOG.md"
FILM = re.compile(r"^\{\{film ([a-z0-9-]+) \| (.+?) \| (.+?)\}\}$", flags=re.M)
# La rubrique, son dossier sous docs/ (et dans l'adresse), et où vit sa page d'index.
SECTIONS = {
    "product": (PRODUCT, "product/", "product/"),
    "guides": (GUIDES, "guides/", "guides/"),
    "help": (QUESTIONS, "help/", "help/questions/"),
}
# Ce qu'une page de la rubrique doit montrer au moins : (captures, films), ou des images
# en tout pour les guides.
SHOWN = {"product": (3, 1), "guides": (0, 0), "help": (0, 0)}

SITE_WORDS: dict[str, dict[str, str]] = {
    "en": {
        "product": "Product",
        "group_steer": "Steer",
        "group_automate": "Automate",
        "group_connect": "Connect",
        "group_anywhere": "Anywhere",
        "guides": "Guides",
        "resources": "Resources",
        "help_center": "Help center",
        "changelog": "Changelog",
        "product_title": "Ponos, feature by feature",
        "product_lead": "Every part of Ponos shown on the real console: the board, the ticket, the sessions at work, the review, and the tools it plugs into.",
        "other_product": "The other features",
        "all_product": "All features",
        "other_guides": "The other guides",
        "all_guides": "All guides",
        "other_help": "Other questions",
        "all_help": "All questions",
        "see": "See it",
        "film_note": "Filmed on the demonstration board",
        "changelog_title": "What's new in Ponos",
        "changelog_lead": "Every release, from the changelog: what you can do today that you could not do the day before. Each entry is written in the language of whoever wrote it.",
        "changelog_full": "The full notes, with every detail, are in CHANGELOG.md.",
        "released": "Released on",
        "menu": "Menu",
        "elsewhere": "Ponos",
        "report_bug": "Report a bug",
    },
    "fr": {
        "product": "Produit",
        "group_steer": "Piloter",
        "group_automate": "Automatiser",
        "group_connect": "Connecter",
        "group_anywhere": "Emporter",
        "guides": "Guides",
        "resources": "Ressources",
        "help_center": "Centre d'aide",
        "changelog": "Nouveautés",
        "product_title": "Ponos, fonction par fonction",
        "product_lead": "Chaque partie de Ponos montrée sur la vraie console : le tableau, le ticket, les sessions au travail, la revue, et les outils qu'il relie.",
        "other_product": "Les autres fonctions",
        "all_product": "Toutes les fonctions",
        "other_guides": "Les autres guides",
        "all_guides": "Tous les guides",
        "other_help": "Les autres questions",
        "all_help": "Toutes les questions",
        "see": "Voir",
        "film_note": "Filmé sur le tableau de démonstration",
        "changelog_title": "Les nouveautés de Ponos",
        "changelog_lead": "Chaque version, tirée du changelog : ce qu'on peut faire aujourd'hui qu'on ne pouvait pas faire la veille. Chaque entrée est écrite dans la langue de qui l'a écrite.",
        "changelog_full": "Les notes complètes, avec chaque détail, sont dans CHANGELOG.md.",
        "released": "Publiée le",
        "menu": "Menu",
        "elsewhere": "Ponos",
        "report_bug": "Signaler un bug",
    },
}


# Les sortes d'entrée du changelog (Keep a Changelog), dans la langue de la page.
CHANGE_KINDS: dict[str, dict[str, str]] = {
    "en": {},
    "fr": {
        "Added": "Ajouts", "Changed": "Changements", "Fixed": "Corrections",
        "Security": "Sécurité", "Breaking": "Ruptures", "Removed": "Retraits",
        "Deprecated": "Dépréciations",
    },
}  # fmt: skip


def _say(lang: str, key: str) -> str:
    return SITE_WORDS[lang][key]


def webp_size(path: Path) -> tuple[int, int]:
    """La largeur et la hauteur d'une WebP, lues dans son en-tête : le `<img>` les porte."""
    head = path.read_bytes()[:30]
    if head[:4] != b"RIFF" or head[8:12] != b"WEBP":
        raise SystemExit(f"{path}: ce n'est pas une image WebP")
    kind = head[12:16]
    if kind == b"VP8X":
        return 1 + int.from_bytes(head[24:27], "little"), 1 + int.from_bytes(head[27:30], "little")
    if kind == b"VP8 ":
        return int.from_bytes(head[26:28], "little") & 0x3FFF, int.from_bytes(
            head[28:30], "little"
        ) & 0x3FFF
    bits = int.from_bytes(head[21:25], "little")
    return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1


def shot_file(folder: str, name: str, lang: str, theme: str) -> str:
    return f"/{folder}/media/{name}-{lang}-{theme}.webp"


def film_stem(name: str, lang: str, theme: str) -> str:
    """Le film dans la langue de la page, sinon celui qui n'en a pas (le terminal)."""
    own = f"/product/media/{name}-{lang}-{theme}"
    if (DOCS / f"{own.lstrip('/')}.mp4").is_file():
        return own
    return f"/product/media/{name}-{theme}"


def media_missing(source: Path, lang: str, text: str) -> list[str]:
    """Ce que les lignes `{{shot …}}` et `{{film …}}` d'un texte nomment et qui n'est pas là."""
    missing: list[str] = []
    for folder, name, _, _ in SHOT.findall(text):
        for theme in ("light", "dark"):
            if not (DOCS / shot_file(folder, name, lang, theme).lstrip("/")).is_file():
                missing.append(shot_file(folder, name, lang, theme))
    for name, _, _ in FILM.findall(text):
        for theme in ("light", "dark"):
            stem = film_stem(name, lang, theme)
            for suffix in (".mp4", ".gif", "-poster.webp"):
                if not (DOCS / f"{stem.lstrip('/')}{suffix}").is_file():
                    missing.append(f"{stem}{suffix}")
    return missing


def _figure_shot(lang: str, folder: str, name: str, alt: str, caption: str) -> str:
    """Une capture : celle du thème de la page (`.dark`), l'autre jamais chargée."""
    width, height = webp_size(DOCS / shot_file(folder, name, lang, "light").lstrip("/"))
    phone = " phone" if height > width else ""
    images = "".join(
        f'<img class="shot-{theme}" src="{shot_file(folder, name, lang, theme)}" alt="{_e(alt)}" '
        f'width="{width}" height="{height}" loading="lazy" decoding="async">'
        for theme in ("light", "dark")
    )
    note = WORDS[lang]["demo_note"]
    return (
        f'<figure class="wide shot{phone}"><div>{images}</div>'
        f"<figcaption>{inline(caption)} <span>{_e(note)}.</span></figcaption></figure>"
    )


def _figure_film(lang: str, name: str, alt: str, caption: str) -> str:
    """Un geste filmé : une vidéo par thème, en boucle et sans son, jouée quand on la voit
    (`FILM_SCRIPT`) ; son affiche d'abord, et son GIF où une vidéo ne se joue pas."""
    width, height = webp_size(DOCS / f"{film_stem(name, lang, 'light').lstrip('/')}-poster.webp")
    phone = " phone" if height > width else ""
    videos = ""
    for theme in ("light", "dark"):
        stem = film_stem(name, lang, theme)
        videos += (
            f'<video class="shot-{theme}" muted loop playsinline preload="none" poster="{stem}-poster.webp" '
            f'width="{width}" height="{height}" aria-label="{_e(alt)}">'
            f'<source src="{stem}.mp4" type="video/mp4">'
            f'<img src="{stem}.gif" alt="{_e(alt)}" width="{width}" height="{height}" loading="lazy"></video>'
        )
    note = SITE_WORDS[lang]["film_note"]
    return (
        f'<figure class="wide shot film{phone}"><div>{videos}</div>'
        f"<figcaption>{inline(caption)} <span>{_e(note)}.</span></figcaption></figure>"
    )


# Les films se jouent quand on les voit, et seulement le thème affiché : une vidéo hors de
# l'écran ou cachée (`display: none`) ne charge rien. Qui a demandé moins de mouvement
# garde l'affiche, et les contrôles pour la lancer lui-même.
FILM_SCRIPT = """<script>
  (function () {
    var films = document.querySelectorAll('.film video');
    var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || !('IntersectionObserver' in window)) {
      Array.prototype.forEach.call(films, function (video) { video.controls = true; });
      return;
    }
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var video = entry.target;
        if (entry.isIntersecting) video.play().catch(function () { video.controls = true; });
        else video.pause();
      });
    }, { threshold: 0.3 });
    Array.prototype.forEach.call(films, function (video) { seen.observe(video); });
  })();
</script>"""


def illustrated(lang: str, source: Path, text: str) -> str:
    """Le Markdown d'une page, ses lignes `{{shot …}}` et `{{film …}}` devenues des figures."""
    figures: list[str] = []

    def hold(found: re.Match[str]) -> str:
        # Mise de côté pendant la conversion : le Markdown en ferait un paragraphe.
        if found.re is SHOT:
            folder, name, alt, caption = found.groups()
            figures.append(_figure_shot(lang, folder, name, alt, caption))
        else:
            name, alt, caption = found.groups()
            figures.append(_figure_film(lang, name, alt, caption))
        return f"PONOS-FIGURE-{len(figures) - 1}"

    missing = media_missing(source, lang, text)
    if missing:
        raise SystemExit(
            f"{source}: il manque {', '.join(missing[:4])}{' …' if len(missing) > 4 else ''}"
            " — node scripts/shoot-product.mjs"
        )
    drawn = markdown(FILM.sub(hold, SHOT.sub(hold, text)))
    for n, figure in enumerate(figures):
        drawn = drawn.replace(f"<p>PONOS-FIGURE-{n}</p>", figure)
    if "PONOS-FIGURE-" in drawn:
        raise SystemExit(
            f"{source}: une ligne {{{{shot …}}}} ou {{{{film …}}}} est un paragraphe à elle seule"
        )
    if figures and "<video" in drawn:
        drawn += "\n" + FILM_SCRIPT
    return drawn


@dataclass
class SitePage:
    section: str
    lang: str
    slug: str
    name: str
    title: str
    description: str
    order: int
    body: str
    meta: dict[str, str] = field(default_factory=dict)
    source: Path = field(repr=False, default=Path())

    def path_in(self, lang: str) -> str:
        _, folder, index = SECTIONS[self.section]
        return f"{_prefix(lang)}{index if self.slug == 'index' else f'{folder}{self.slug}/'}"

    @property
    def path(self) -> str:
        return self.path_in(self.lang)

    @property
    def url(self) -> str:
        return f"{SITE}/{self.path}"

    def alternates(self) -> dict[str, str]:
        pages = {lang: self.path_in(lang) for lang in LANGS}
        return {**pages, "x-default": pages["en"]}

    def parts(self) -> tuple[str, list[tuple[str, str]]]:
        main, sep, faq = self.body.partition("\n## FAQ\n")
        questions: list[tuple[str, str]] = []
        if sep:
            for block in re.split(r"^### ", faq, flags=re.M)[1:]:
                question, _, answer = block.partition("\n")
                questions.append((question.strip(), answer.strip()))
        return main.strip() + "\n", questions

    def first_shot(self) -> tuple[str, str, str] | None:
        """(dossier, nom, alt) de la première capture : la carte de partage et la vignette."""
        found = SHOT.search(self.body)
        return (found.group(1), found.group(2), found.group(3)) if found else None


def _frontmatter(source: Path) -> tuple[dict[str, str], str]:
    raw = source.read_text(encoding="utf-8")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", raw, flags=re.S)
    if not match:
        raise SystemExit(f"{source}: il manque le frontmatter (--- … ---) en tête")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip().strip("\"'")
    return meta, match.group(2).strip() + "\n"


def parse_site_page(section: str, source: Path, lang: str) -> SitePage:
    meta, body = _frontmatter(source)
    for key in ("name", "title", "description", "order"):
        if not meta.get(key):
            raise SystemExit(f"{source}: le frontmatter n'a pas de `{key}`")
    page = SitePage(
        section=section, lang=lang, slug=source.stem, name=meta["name"], title=meta["title"],
        description=meta["description"], order=int(meta["order"]), body=body, meta=meta,
        source=source,
    )  # fmt: skip
    if section == "product":
        if page.slug == "index":
            if not meta.get("lead"):
                raise SystemExit(f"{source}: le frontmatter n'a pas de `lead`")
        else:
            if meta.get("group") not in PRODUCT_GROUPS:
                raise SystemExit(f"{source}: `group` vaut l'un de {', '.join(PRODUCT_GROUPS)}")
            if not meta.get("card"):
                raise SystemExit(f"{source}: le frontmatter n'a pas de `card`")
            _card_visual(page)
    if page.slug != "index":
        shots, films = len(SHOT.findall(body)), len(FILM.findall(body))
        least_shots, least_films = SHOWN[section]
        if shots < least_shots or films < least_films:
            raise SystemExit(
                f"{source}: une page {section} montre ce qu'elle dit — au moins {least_shots} "
                f"captures et {least_films} film ({shots} et {films} ici)"
            )
        if section == "guides" and not shots + films:
            raise SystemExit(f"{source}: un guide montre au moins une image ({{{{shot …}}}})")
    missing = media_missing(source, lang, body)
    if missing:
        raise SystemExit(f"{source}: il manque {missing[0]} — node scripts/shoot-product.mjs")
    return page


def load_section(section: str) -> dict[str, list[SitePage]]:
    folder = SECTIONS[section][0]
    found: dict[str, list[SitePage]] = {lang: [] for lang in LANGS}
    for lang in LANGS:
        for source in sorted((folder / lang).glob("*.md")):
            found[lang].append(parse_site_page(section, source, lang))
        found[lang].sort(key=lambda p: (p.order, p.slug))
    slugs = {lang: [p.slug for p in found[lang]] for lang in LANGS}
    if set(slugs["en"]) != set(slugs["fr"]):
        raise SystemExit(
            f"{folder.relative_to(ROOT)} : chaque page existe dans les deux langues "
            f"({set(slugs['en']) ^ set(slugs['fr'])})"
        )
    if "index" not in slugs["en"]:
        raise SystemExit(f"{folder.relative_to(ROOT)} : il manque index.md, la page de la rubrique")
    return found


def _thumb(page: SitePage) -> str:
    """La vignette d'une carte : la première capture de la page, dans les deux thèmes."""
    first = page.first_shot()
    if not first:
        return ""
    folder, name, _ = first
    width, height = webp_size(DOCS / shot_file(folder, name, page.lang, "light").lstrip("/"))
    return (
        '<div class="shot thumb">'
        + "".join(
            f'<img class="shot-{theme}" src="{shot_file(folder, name, page.lang, theme)}" alt="" '
            f'width="{width}" height="{height}" loading="lazy" decoding="async">'
            for theme in ("light", "dark")
        )
        + "</div>"
    )


def card_stem(slug: str, lang: str, theme: str) -> str:
    """Le détail d'une fonction dans la langue de la page, sinon celui qui n'en a pas (le terminal)."""
    own = f"/product/media/card-{slug}-{lang}-{theme}"
    if (DOCS / f"{own.lstrip('/')}.webp").is_file():
        return own
    return f"/product/media/card-{slug}-{theme}"


def _card_visual(page: SitePage) -> str:
    """Le visuel d'une carte produit : le logo de l'outil (`logo`), ou un détail de la
    console pris de près (`card-<slug>-<lang>-<thème>.webp`) — jamais une page entière,
    illisible à cette taille."""
    logo = page.meta.get("logo")
    if logo == "ponos":
        return (
            f'<div class="feature-visual logo"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" '
            'alt="" width="64" height="64" loading="lazy"></div>'
        )
    if logo:
        drawing = PRODUCT.parent / "logos" / f"{logo}.svg"
        if not drawing.is_file():
            raise SystemExit(f"{page.source}: il manque {drawing.relative_to(ROOT)}")
        return (
            f'<div class="feature-visual logo">{drawing.read_text(encoding="utf-8").strip()}</div>'
        )
    images = ""
    for theme in ("light", "dark"):
        src = f"{card_stem(page.slug, page.lang, theme)}.webp"
        if not (DOCS / src.lstrip("/")).is_file():
            raise SystemExit(f"{page.source}: il manque {src} — node scripts/shoot-product.mjs")
        width, height = webp_size(DOCS / src.lstrip("/"))
        images += (
            f'<img class="shot-{theme}" src="{src}" alt="" width="{width}" height="{height}" '
            'loading="lazy" decoding="async">'
        )
    return f'<div class="feature-visual shot">{images}</div>'


def _features(lang: str, pages: list[SitePage]) -> str:
    """L'index des pages produit : les fonctions, un titre par groupe."""
    groups = ""
    for group in PRODUCT_GROUPS:
        cards = "".join(
            f'<a class="card feature-card" href="/{p.path}">{_card_visual(p)}<div class="card-body">'
            f'<h3 class="card-title">{_e(p.name)}</h3><p>{_e(p.meta["card"])}</p></div></a>'
            for p in pages
            if p.meta["group"] == group
        )
        groups += (
            f'<section class="feature-group" aria-labelledby="group-{group}">'
            f'<h2 id="group-{group}">{_e(_say(lang, f"group_{group}"))}</h2>'
            f'<div class="feature-grid">{cards}</div></section>'
        )
    return f'<div class="wrap features">{groups}</div>\n'


def site_page(page: SitePage, pages: dict[str, list[SitePage]]) -> str:
    w = WORDS[page.lang]
    section = page.section
    label = _say(page.lang, "help_center" if section == "help" else section)
    siblings = pages[page.lang]
    index = next(p for p in siblings if p.slug == "index")
    others = [p for p in siblings if p.slug != "index"]
    main, questions = page.parts()
    crumbs, crumbs_data = _trail(
        page.lang, label, index.url, None if page.slug == "index" else (page.name, page.url)
    )
    json_ld: list[dict[str, object]] = [crumbs_data]
    faq = ""
    if questions:
        faq, faq_data = _faq(questions)
        json_ld.append(faq_data)
    drawn = illustrated(page.lang, page.source, main)
    between = after = ""
    if page.slug == "index":
        if section != "product":
            cards = "".join(
                f'<a class="card compare-card site-card" href="/{p.path}">{_thumb(p)}<div class="card-body">'
                f'<p class="card-title">{_e(p.name)}</p><p>{_e(p.description)}</p></div></a>'
                for p in others
            )
            between = f'<section class="wrap" aria-label="{_e(label)}"><div class="cards">{cards}</div></section>\n'
        json_ld.append(
            {
                "@type": "ItemList",
                "itemListElement": [
                    {"@type": "ListItem", "position": n, "name": p.name, "url": p.url}
                    for n, p in enumerate(others, start=1)
                ],
            }
        )
    else:
        links = "".join(
            f'<li><a href="/{p.path}">{_e(p.name)}</a></li>' for p in others if p.slug != page.slug
        )
        after = (
            f'<section class="wrap more compare-more" aria-labelledby="more"><h2 id="more">'
            f'{_say(page.lang, f"other_{section}")}</h2><ul>{links}<li><a href="/{index.path}">'
            f"{_say(page.lang, f'all_{section}')}</a></li></ul></section>"
        )
        if section == "help":
            # Une question par page : son `FAQPage`, la question et sa réponse entières.
            answer = html.unescape(
                re.sub(r"<[^>]+>", " ", markdown(SHOT.sub("", FILM.sub("", main))))
            )
            json_ld.append(
                {
                    "@type": "FAQPage",
                    "mainEntity": [
                        {
                            "@type": "Question",
                            "name": page.title,
                            "acceptedAnswer": {"@type": "Answer", "text": " ".join(answer.split())},
                        }
                    ],
                }
            )
        else:
            json_ld.append(
                {
                    "@type": "TechArticle" if section == "guides" else "WebPage",
                    "name": page.title,
                    "headline": page.title,
                    "description": page.description,
                    "url": page.url,
                    "inLanguage": page.lang,
                    "publisher": ORG,
                    "about": {
                        "@type": "SoftwareApplication",
                        "name": "Ponos",
                        "applicationCategory": "DeveloperApplication",
                        "operatingSystem": "Linux, macOS",
                        "url": f"{SITE}/",
                    },
                }
            )
    first = page.first_shot()
    image = (
        f"{SITE}{shot_file(first[0], first[1], page.lang, 'light')}"
        if first
        else share_card(page.lang)
    )
    alternates = page.alternates()
    head = _head(
        lang=page.lang, title=f"{page.title} — Ponos", description=page.description,
        path=page.path, alternates=alternates,
        og_type="website" if page.slug == "index" else "article",
        image=image, image_alt=first[2] if first else "Ponos", json_ld=json_ld,
    )  # fmt: skip
    # En français, le « : » d'un titre ne passe pas seul à la ligne.
    heading = _e(page.title.replace(" : ", "\u00a0: ") if section == "product" else page.title)
    masthead = f"""<header>
  <p class="product"><img src="/mascot/favicon.svg?v={MASCOT_VERSION}" alt="" width="20" height="20"><span>Ponos</span><span aria-hidden="true">·</span><span>{_e(label)}</span></p>
  <h1>{heading}</h1>
  <p class="lead">{_e(page.meta.get("lead") or page.description)}</p>
</header>
"""
    features = ""
    if section == "product" and page.slug == "index":
        # Les fonctions d'abord : le film et le texte passent dessous.
        features = (
            f'<div class="wrap features-head">{masthead}</div>\n{_features(page.lang, others)}'
        )
        masthead = ""
    body = f"""{crumbs}
{features}<article class="prose compare use-case site-{section}">
{masthead}{drawn}
{faq}
<footer class="article-foot"><span class="signature">{w["signature"]}</span></footer>
</article>
{between}{after}
{_install_block(page.lang)}"""
    other = "fr" if page.lang == "en" else "en"
    return (
        f'<!doctype html>\n<html lang="{page.lang}">\n<head>\n{head}\n</head>\n'
        f"{_chrome(page.lang, '/' + alternates[other], body, section=section)}\n"
    )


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
    for line in CHANGELOG.read_text(encoding="utf-8").splitlines():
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
    data = json.loads(CHANGELOG_HIGHLIGHTS.read_text(encoding="utf-8"))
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
                        figure = illustrated(lang, CHANGELOG_HIGHLIGHTS, line + "\n").strip()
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
            f"{CHANGELOG_HIGHLIGHTS.relative_to(ROOT)} : aucune entrée de {unplaced[0]['version']} "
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
    alternates = {"en": "changelog/", "fr": "fr/changelog/", "x-default": "changelog/"}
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


def llms_product_block(sections: dict[str, dict[str, list[SitePage]]]) -> str:
    lines = [LLMS_PRODUCT_START, "## Product, guides and help", ""]
    for section in ("product", "guides", "help"):
        for lang in LANGS:
            for page in sections[section][lang]:
                lines.append(f"- [{page.title}]({page.url}) ({lang}): {page.description}")
    for lang in LANGS:
        lines.append(
            f"- [{SITE_WORDS[lang]['changelog_title']}]({SITE}/{_prefix(lang)}changelog/) ({lang}): "
            f"{SITE_WORDS[lang]['changelog_lead']}"
        )
    lines.append(LLMS_PRODUCT_END)
    return "\n".join(lines)


LLMS_PRODUCT_START = "<!-- product:start — écrit par scripts/build_blog.py -->"
LLMS_PRODUCT_END = "<!-- product:end -->"


def _product_slugs(lang: str) -> list[tuple[str, str]]:
    """(slug, groupe) des pages produit, dans l'ordre de `_menu_pages("product", lang)`."""
    found: list[tuple[int, str, str, str]] = []
    for source in (PRODUCT / lang).glob("*.md"):
        if source.stem == "index":
            continue
        meta, _ = _frontmatter(source)
        found.append(
            (
                int(meta.get("order", "0")),
                meta.get("name", source.stem),
                source.stem,
                meta.get("group", ""),
            )
        )
    return [(slug, group) for _, _, slug, group in sorted(found)]


def _menu_pages(section: str, lang: str) -> list[tuple[str, str]]:
    """(nom, adresse) des pages d'une rubrique, pour la nav et le pied de page — lues sans
    vérifier leurs images : la nav d'une page ne dépend pas des captures d'une autre."""
    folder = SECTIONS[section][0] / lang
    found: list[tuple[int, str, str]] = []
    for source in sorted(folder.glob("*.md")) if folder.is_dir() else []:
        if source.stem == "index":
            continue
        meta, _ = _frontmatter(source)
        _, prefix, _ = SECTIONS[section]
        found.append(
            (
                int(meta.get("order", "0")),
                meta.get("name", source.stem),
                f"/{_prefix(lang)}{prefix}{source.stem}/",
            )
        )
    return [(name, href) for _, name, href in sorted(found)]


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
        return self.source.relative_to(ROOT).as_posix()

    @property
    def edit(self) -> str:
        return f"{REPOSITORY}/edit/main/{self.repo_path}"


def _guide_sources() -> list[tuple[str, str, Path]]:
    """(slug, nom au sommaire, fichier), dans l'ordre de `guide/README.md`.

    Le sommaire du guide est la liste : un guide qu'il ne nomme pas, ou qu'il nomme sans
    qu'il existe, arrête le build plutôt que de laisser une page hors du menu.
    """
    index = (GUIDE / "README.md").read_text(encoding="utf-8")
    named = re.findall(r"^## \[([^\]]+)\]\(([\w-]+)\.md\)\s*$", index, flags=re.M)
    sources = [("", "Overview", GUIDE / "README.md")]
    sources += [(slug, label, GUIDE / f"{slug}.md") for label, slug in named]
    missing = [str(path.relative_to(ROOT)) for _, _, path in sources if not path.is_file()]
    present = {path.stem for path in GUIDE.glob("*.md")} - {"README"}
    unnamed = sorted(present - {slug for _, slug in named})
    if missing or unnamed:
        raise SystemExit(
            f"guide/README.md : manquent {missing}, et ne sont pas au sommaire {unnamed}"
        )
    return [*sources, ("contributing", "Contributing", ROOT / "CONTRIBUTING.md")]


def _site_href(target: str, source: Path, pages: dict[str, str]) -> str:
    """Où mène, sur le site, un lien écrit pour le dépôt depuis `source`."""
    if re.match(r"([a-z][a-z0-9+.-]*:|#)", target, flags=re.I):
        return target
    path, _, anchor = target.partition("#")
    resolved = (source.parent / path).resolve()
    try:
        relative = resolved.relative_to(ROOT).as_posix()
    except ValueError:
        return target
    fragment = f"#{anchor}" if anchor else ""
    if relative in pages:
        return pages[relative] + fragment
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
        path.relative_to(ROOT).as_posix(): f"/docs/{slug + '/' if slug else ''}"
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


def llms_docs_block(pages: list[GuidePage]) -> str:
    lines = [LLMS_DOCS_START, "## Documentation pages", ""]
    lines += [f"- [{p.title}]({p.url}): {p.description}" for p in pages]
    lines.append(LLMS_DOCS_END)
    return "\n".join(lines)


def _twin(a: Article, all_articles: dict[str, list[Article]]) -> Article | None:
    other = all_articles["fr" if a.lang == "en" else "en"]
    return next((t for t in other if t.slug == a.translation or t.translation == a.slug), None)


def sitemap(
    all_articles: dict[str, list[Article]],
    comparisons: dict[str, list[Comparison]],
    guide: list[GuidePage],
    use_cases: dict[str, list[UseCase]],
    legal: dict[str, list[Article]],
    safety: dict[str, Safety],
    help_pages: dict[str, Help],
    site: dict[str, dict[str, list[SitePage]]] | None = None,
) -> str:
    def entry(loc: str, alternates: dict[str, str], lastmod: str = "") -> str:
        links = "".join(
            f'\n    <xhtml:link rel="alternate" hreflang="{k}" href="{SITE}/{v}"/>'
            for k, v in alternates.items()
        )
        mod = f"\n    <lastmod>{lastmod}</lastmod>" if lastmod else ""
        return f"  <url>\n    <loc>{SITE}/{loc}</loc>{mod}{links}\n  </url>"

    homes = {**{code: home_folder(code) for code in HOME_LANGS}, "x-default": ""}
    blog = {"en": "blog/", "fr": "fr/blog/", "x-default": "blog/"}
    entries = [entry(home_folder(code), homes) for code in HOME_LANGS]
    entries += [entry("blog/", blog), entry("fr/blog/", blog)]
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
        for p in legal[lang]:
            twin = _twin(p, legal)
            assert twin is not None
            alternates = {
                p.lang: p.path,
                twin.lang: twin.path,
                "x-default": (p if p.lang == "en" else twin).path,
            }
            entries.append(entry(p.path, alternates, p.published))
    for lang in LANGS:
        for u in use_cases[lang]:
            entries.append(entry(u.path, u.alternates()))
    for lang in LANGS:
        entries.append(entry(safety[lang].path, safety[lang].alternates()))
    for lang in LANGS:
        entries.append(entry(help_pages[lang].path, help_pages[lang].alternates()))
    for section_pages in (site or {}).values():
        for lang in LANGS:
            for site_entry in section_pages[lang]:
                entries.append(entry(site_entry.path, site_entry.alternates()))
    if site is not None:
        changelog = {"en": "changelog/", "fr": "fr/changelog/", "x-default": "changelog/"}
        entries += [entry("changelog/", changelog), entry("fr/changelog/", changelog)]
    for page in guide:  # en anglais seulement : la page est sa propre alternative
        entries.append(entry(page.path, {"en": page.path, "x-default": page.path}))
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


def llms_use_cases_block(use_cases: dict[str, list[UseCase]]) -> str:
    lines = [LLMS_USE_CASES_START, "## Use cases", ""]
    for lang in LANGS:
        for u in use_cases[lang]:
            lines.append(f"- [{u.title}]({u.url}) ({lang}): {u.description}")
    lines.append(LLMS_USE_CASES_END)
    return "\n".join(lines)


def _replace_block(text: str, start: str, end: str, block: str) -> str:
    if start in text:
        return re.sub(re.escape(start) + r".*?" + re.escape(end), lambda _: block, text, flags=re.S)
    return text.rstrip("\n") + "\n\n" + block + "\n"


def llms(
    all_articles: dict[str, list[Article]],
    comparisons: dict[str, list[Comparison]],
    guide: list[GuidePage],
    use_cases: dict[str, list[UseCase]],
    safety: dict[str, Safety],
    proof: Proof,
    site: dict[str, dict[str, list[SitePage]]] | None = None,
) -> str:
    text = (DOCS / "llms.txt").read_text(encoding="utf-8")
    if site is not None:
        text = _replace_block(text, LLMS_PRODUCT_START, LLMS_PRODUCT_END, llms_product_block(site))
    text = _replace_block(text, LLMS_PROOF_START, LLMS_PROOF_END, llms_proof_block(proof))
    text = _replace_block(text, LLMS_START, LLMS_END, llms_block(all_articles))
    text = _replace_block(text, LLMS_DOCS_START, LLMS_DOCS_END, llms_docs_block(guide))
    text = _replace_block(
        text, LLMS_COMPARE_START, LLMS_COMPARE_END, llms_compare_block(comparisons)
    )
    text = _replace_block(
        text, LLMS_USE_CASES_START, LLMS_USE_CASES_END, llms_use_cases_block(use_cases)
    )
    return _replace_block(text, LLMS_SAFETY_START, LLMS_SAFETY_END, llms_safety_block(safety))


# -- l'accueil ----------------------------------------------------------------------
#
# Un gabarit, `home/index.html` — la page anglaise, où chaque phrase à traduire est
# écrite entre {{ et }} —, et un fichier de chaînes par autre langue, `home/<code>.json`,
# où la phrase anglaise est la clé, comme `french.ts` pour la console. Une phrase
# changée dans le gabarit est donc une clé nouvelle : chaque langue qui ne la porte
# pas encore fait échouer le build (et `--check`, et les tests), plutôt que de laisser
# une page en retard sur l'anglais. Une clé qui ne sert plus échoue de même : une
# traduction orpheline est une phrase dont l'anglais a changé.
#
# Une même phrase anglaise qui se traduit de deux façons selon l'endroit prend un
# contexte, `{{(tab) Ideas}}`, que l'anglais ne montre pas. `{{=nom}}` est une valeur
# que le build calcule (l'adresse, les hreflang, le sélecteur de langue).
#
# Les liens du gabarit sont ceux de la page anglaise, à la racine ; une page d'un
# dossier plus bas les reprend un niveau au-dessus, et ce qui n'existe qu'en anglais
# (la documentation, et le blog, les comparatifs, les cas d'usage, la page sécurité,
# la page /help/ et les pages légales hors anglais et français) le dit par un hreflang="en".

HOME = ROOT / "home"
HOME_TEMPLATE = HOME / "index.html"
# La seconde où chaque film du premier écran passe à l'état suivant, écrite par
# scripts/film-console.mjs ; la console parle anglais et français, les autres
# accueils montrent le film anglais.
FILM_CUES = HOME / "film.json"
FILM_LANGS = ("en", "fr")


@dataclass(frozen=True)
class HomeLang:
    folder: str  # sous docs/, et dans l'adresse
    name: str  # dans sa propre langue, pour le sélecteur
    short: str  # le bouton du sélecteur


HOME_LANGS = {
    "en": HomeLang("", "English", "EN"),
    "fr": HomeLang("fr/", "Français", "FR"),
    "de": HomeLang("de/", "Deutsch", "DE"),
    "es": HomeLang("es/", "Español", "ES"),
    "pt-BR": HomeLang("pt-br/", "Português (Brasil)", "PT"),
}
# Ce qui, sous la racine du site, est une page à lire plutôt qu'un fichier : vu d'une
# langue qui ne l'a pas, le lien mène à l'anglais et le dit.
SITE_SECTIONS = (
    "docs", "blog", "compare", "use-cases", "safety", "help", "legal", "privacy",
    "product", "guides", "changelog",
)  # fmt: skip
PROOF_DESCRIPTION = "Pull requests opened by Ponos in its own repository, out of {total}"
MAIL_INTRO = "(mail) To run in a terminal, on my computer:"
# Les clés que le build dit lui-même, hors du gabarit.
HOME_CODE_KEYS = (PROOF_DESCRIPTION, MAIL_INTRO, "Language")
_UNIT = re.compile(r"\{\{(?!=)(.*?)\}\}", re.S)
_VALUE = re.compile(r"\{\{=(\w+)\}\}")
_CONTEXT = re.compile(r"^\([\w -]+\) ")
_RELATIVE = re.compile(
    r'\b(href|src|data-light|data-dark|data-poster-light|data-poster-dark)="(?![#/{]|[a-z][a-z0-9+.-]*:)([^"]*)"'
)


def home_folder(code: str) -> str:
    return HOME_LANGS[code].folder


def home_template() -> str:
    return HOME_TEMPLATE.read_text(encoding="utf-8")


def home_keys(template: str | None = None, code: str | None = None) -> list[str]:
    """Chaque phrase de l'accueil, dans l'ordre de la page, puis celles du build — et, pour
    une langue qui n'a que l'accueil, celles du menu : `fr` les prend où les autres pages
    les prennent."""
    found = _UNIT.findall(home_template() if template is None else template)
    menu = [] if code in LANGS else nav_phrases()
    return list(dict.fromkeys([*found, *HOME_CODE_KEYS, *menu]))


def home_strings(code: str) -> dict[str, str]:
    if code == "en":
        return {}
    data = json.loads((HOME / f"{code}.json").read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    return {str(k): str(v) for k, v in data.items()}


def home_gaps(code: str, template: str | None = None) -> tuple[list[str], list[str]]:
    """(les clés qui manquent à cette langue, celles qu'elle porte et que plus rien ne dit)."""
    if code == "en":
        return [], []
    keys, strings = home_keys(template, code), home_strings(code)
    return [k for k in keys if k not in strings], [k for k in strings if k not in keys]


def home_say(key: str, code: str) -> str:
    if code == "en":
        return _CONTEXT.sub("", key, count=1)
    return home_strings(code)[key]


def _home_link(code: str, attribute: str, target: str) -> str:
    top = target.split("/", 1)[0].split("#", 1)[0]
    if code in LEGAL_PAGES and top in SITE_SECTIONS:
        if top in LEGAL_PAGES[code]:
            target = LEGAL_PAGES[code][top] + target[len(top) :]
        if top != "docs":
            return f'{attribute}="{target}"'
    if code == "en":
        return f'{attribute}="{target}"'
    said = ' hreflang="en"' if top in SITE_SECTIONS else ""
    return f'{attribute}="../{target}"{said}'


def _language_links(code: str, *, item: str, current: bool) -> str:
    """Un lien par langue — la page même comprise quand `current` —, chacun dans sa langue."""
    up = "../" if HOME_LANGS[code].folder else ""
    links = []
    for other, home in HOME_LANGS.items():
        if other == code and not current:
            continue
        here = ' aria-current="page"' if other == code else ""
        href = f"{up}{home.folder}" or "./"
        links.append(
            item.format(f'<a href="{href}" hreflang="{other}" lang="{other}"{here}>{home.name}</a>')
        )
    return "\n".join(links)


def _language_menu(code: str) -> str:
    label = home_say("Language", code)
    return f"""      <details class="lang-menu" id="lang-menu">
        <summary class="btn btn-ghost btn-sm lang-switch" aria-label="{_e(label)}: {_e(HOME_LANGS[code].name)}">{HOME_LANGS[code].short}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
        <ul class="lang-menu-panel" aria-label="{_e(label)}">
{_language_links(code, item="          <li>{}</li>", current=True)}
        </ul>
      </details>"""


def _home_values(code: str) -> dict[str, str]:
    url = f"{SITE}/{home_folder(code)}"
    alternates = [
        f'<link rel="alternate" hreflang="{other}" href="{SITE}/{home.folder}">'
        for other, home in HOME_LANGS.items()
    ]
    alternates.append(f'<link rel="alternate" hreflang="x-default" href="{SITE}/">')
    locales = [f'<meta property="og:locale" content="{OG_LOCALES[code]}">']
    locales += [
        f'<meta property="og:locale:alternate" content="{OG_LOCALES[other]}">'
        for other in HOME_LANGS
        if other != code
    ]
    intro = home_say(MAIL_INTRO, code)
    body = f"{intro}\n\n{INSTALL_COMMAND}\n\n{url}"
    subject = home_say("Install Ponos on my computer", code)
    quote = urllib.parse.quote
    letter = code if code in LANGS else "en"
    film = code if code in FILM_LANGS else "en"
    cues = json.loads(FILM_CUES.read_text(encoding="utf-8"))[film]
    return {
        "film": film,
        "cues_light": cues["light"],
        "cues_dark": cues["dark"],
        "lang": code,
        "url": url,
        "alternates": "\n".join(alternates),
        "language_script": LANGUAGE_SCRIPT,
        "og_locale": "\n".join(locales),
        "og_image": share_card(code),
        "language_menu": _language_menu(code),
        "language_items": _language_links(
            code, item="          <li>{}</li>", current=False
        ).replace("<li>", '<li class="apart">', 1),
        "language_links": _language_links(code, item="      {}", current=False),
        "mailto": f"mailto:?subject={quote(subject, safe='')}&amp;body={quote(body, safe='')}",
        # Le blog et la lettre n'existent qu'en anglais et en français.
        "feed": f"{SITE}/{_prefix(letter)}blog/feed.xml",
        "newsletter": NEWSLETTER[letter],
        "newsletter_locale": letter,
    }


def _home_header(code: str) -> str:
    """L'en-tête de l'accueil, avec les cinq langues : ses liens sont ceux du gabarit,
    que `home_page` place ensuite, et ses langues des valeurs qu'il remplit après eux."""
    brand = (
        f'<a class="brand" href="#top" aria-label="{_e(_nav_say(code, "home_label"))}">\n'
        '      <ponos-robot id="brand-bot" state="idle" aria-hidden="true"></ponos-robot>\n'
        "      Ponos\n    </a>"
    )
    return site_header(
        code,
        brand=brand,
        install="#install",
        language="{{=language_menu}}",
        language_items="{{=language_items}}",
    )


def home_page(code: str, proof: Proof, template: str | None = None) -> str:
    """L'accueil dans une langue : ses phrases, ses liens vus de son dossier, ses valeurs, son compte."""
    template = home_template() if template is None else template
    missing, unused = home_gaps(code, template)
    if missing or unused:
        said = [f"home/{code}.json : clé manquante : {k!r}" for k in missing]
        said += [f"home/{code}.json : clé qui ne sert plus : {k!r}" for k in unused]
        raise SystemExit("\n".join(said))
    text = _UNIT.sub(lambda m: home_say(m.group(1), code), template)
    text = text.replace("{{=header}}", _home_header(code))
    text = _RELATIVE.sub(lambda m: _home_link(code, m.group(1), m.group(2)), text)
    if code != "en":
        text = text.replace("url(media/", "url(../media/")
    values = _home_values(code)
    text = _VALUE.sub(lambda m: values[m.group(1)], text)
    return proof_page(text, proof, code)


# -- la preuve : les pull requests ouvertes par Ponos --------------------------------
#
# « 721 des 780 pull requests du dépôt » : le chiffre de l'accueil (le hero et la
# section #handmade, en anglais et en français), de son JSON-LD, de llms.txt et du
# README. Une pull request est de Ponos quand sa branche commence par `ticket/` —
# celle que le runner ouvre pour chaque ticket ; le total compte toutes celles du
# dépôt, ouvertes, fermées ou fusionnées. Le build les recompte par l'API GitHub et
# garde le compte dans PULL_REQUESTS : sans réseau, ou si l'API refuse (sa limite sans
# jeton est de 60 requêtes par heure), il reprend le dernier compte connu plutôt que
# d'échouer. `--check` ne le demande jamais — il ne doit dépendre que du dépôt —,
# `--offline` non plus : le rejeu d'une branche ne doit pas changer le compte.

PULL_REQUESTS = ROOT / "blog" / "pull-requests.json"
PONOS_BRANCH = "ticket/"
PULLS_API = "https://api.github.com/repos/hermez-agency/ponos/pulls"
PROOF_PAGES = (ROOT / "README.md",)  # l'accueil reçoit le sien en se construisant
LLMS_PROOF_START = "<!-- proof:start — écrit par scripts/build_blog.py -->"
LLMS_PROOF_END = "<!-- proof:end -->"


@dataclass(frozen=True)
class Proof:
    ponos: int
    total: int
    counted: str  # la date du compte, ISO

    def text(self) -> str:
        return (
            json.dumps(
                {"ponos": self.ponos, "total": self.total, "counted": self.counted}, indent=2
            )
            + "\n"
        )


def stored_proof() -> Proof:
    data = json.loads(PULL_REQUESTS.read_text(encoding="utf-8"))
    return Proof(int(data["ponos"]), int(data["total"]), str(data["counted"]))


def _pulls_page(page: int) -> list[dict[str, Any]]:
    request = urllib.request.Request(
        f"{PULLS_API}?state=all&per_page=100&page={page}",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "ponos-site-build"},
    )
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=10) as answer:  # noqa: S310 — une adresse fixe, en https
        found = json.load(answer)
    if not isinstance(found, list):
        raise ValueError("l'API GitHub n'a pas répondu une liste")
    return found


def count_pull_requests(
    fetch: Callable[[int], list[dict[str, Any]]] = _pulls_page,
) -> tuple[int, int]:
    """(celles de Ponos, toutes) : les pages de l'API, cent par cent, jusqu'à la première vide."""
    ponos = total = 0
    page = 1
    while found := fetch(page):
        total += len(found)
        ponos += sum(1 for pr in found if str(pr["head"]["ref"]).startswith(PONOS_BRANCH))
        page += 1
    return ponos, total


def refreshed_proof(
    known: Proof,
    fetch: Callable[[int], list[dict[str, Any]]] = _pulls_page,
    today: date | None = None,
) -> Proof:
    """Le compte d'aujourd'hui, ou `known` si l'API ne le donne pas.

    Un compte inchangé garde sa date : rebâtir le site sans nouvelle pull request ne
    réécrit pas l'accueil. Un total plus petit que le dernier connu n'est pas cru — une
    pull request ne s'efface pas de GitHub, c'est une réponse tronquée.
    """
    try:
        ponos, total = count_pull_requests(fetch)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(
            f"pull requests : l'API GitHub ne répond pas ({error}), compte du {known.counted} gardé",
            file=sys.stderr,
        )
        return known
    if total < known.total or ponos > total:
        print(
            f"pull requests : {ponos} sur {total}, moins que le compte du {known.counted}, gardé",
            file=sys.stderr,
        )
        return known
    if (ponos, total) == (known.ponos, known.total):
        return known
    return Proof(ponos, total, (today or date.today()).isoformat())


def _counted_on(iso: str, lang: str) -> str:
    """« 23 November 2026 », comme le reste de l'accueil — pas la date des articles."""
    if lang == "fr":
        return format_date(iso, lang)
    day = date.fromisoformat(iso)
    month = MONTHS[lang].split()[day.month - 1]
    if lang == "de":
        return f"{day.day}. {month} {day.year}"
    if lang in ("es", "pt-BR"):
        return f"{day.day} de {month} de {day.year}"
    return f"{day.day} {month} {day.year}"


_PROOF_TAG = re.compile(r'<(data|span|time)\b[^>]*\bdata-pr="(\w+)"[^>]*>[^<]*</\1>')
_PROOF_JSON_LD = re.compile(r'^  "interactionStatistic": \{\n.*?^  \},\n', re.S | re.M)


def proof_page(text: str, proof: Proof, lang: str) -> str:
    """Les nombres et la date d'une page, là où un `data-pr` les marque, et son JSON-LD."""

    def tag(m: re.Match[str]) -> str:
        name, key = m.group(1), m.group(2)
        if key == "counted":
            return f'<time datetime="{proof.counted}" data-pr="counted">{_counted_on(proof.counted, lang)}</time>'
        value = {"ponos": proof.ponos, "total": proof.total}[key]
        if name == "data":
            return f'<data value="{value}" data-pr="{key}">{value}</data>'
        return f'<{name} data-pr="{key}">{value}</{name}>'

    text = _PROOF_TAG.sub(tag, text)
    description = home_say(PROOF_DESCRIPTION, lang).format(total=proof.total)
    statistic = {
        "@type": "InteractionCounter",
        "description": description,
        "interactionType": "https://schema.org/CreateAction",
        "userInteractionCount": proof.ponos,
        "endTime": proof.counted,
    }
    block = "\n".join(
        "  " + line for line in f'"interactionStatistic": {_json(statistic)},'.splitlines()
    )
    return _PROOF_JSON_LD.sub(lambda _: block + "\n", text, count=1)


def llms_proof_block(proof: Proof) -> str:
    return "\n".join(
        [
            LLMS_PROOF_START,
            f"Made by Ponos itself: {proof.ponos} of the {proof.total} pull requests in its"
            " repository were opened by Ponos, from tickets on its own board — counted on"
            f" {_counted_on(proof.counted, 'en')}; a pull request is Ponos's when its branch"
            f" starts with `{PONOS_BRANCH}`, the branch the runner opens for a ticket.",
            LLMS_PROOF_END,
        ]
    )


def proof_outputs(proof: Proof) -> dict[Path, str]:
    files = {PULL_REQUESTS: proof.text()}
    for path in PROOF_PAGES:
        files[path] = proof_page(path.read_text(encoding="utf-8"), proof, "en")
    return files


def outputs(proof: Proof | None = None) -> dict[Path, str]:
    proof = proof or stored_proof()
    articles = load()
    legal = load_legal()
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
    guide = load_guide()
    for page in guide:
        files[DOCS / page.path / "index.html"] = guide_page(page, guide)
        files[DOCS / page.path / "search.json"] = guide_search(page)
    for lang in LANGS:
        for p in legal[lang]:
            files[DOCS / p.path / "index.html"] = legal_page(p, legal)
    use_cases = load_use_cases()
    for lang in LANGS:
        for u in use_cases[lang]:
            files[DOCS / u.path / "index.html"] = use_case_page(u, use_cases)
    safety = load_safety()
    for lang in LANGS:
        files[DOCS / safety[lang].path / "index.html"] = safety_page(safety[lang])
    for lang in HOME_LANGS:
        files[DOCS / home_folder(lang) / "index.html"] = home_page(lang, proof)
    help_pages = load_help()
    for lang in LANGS:
        files[DOCS / help_pages[lang].path / "index.html"] = help_page(help_pages[lang])
    site = {section: load_section(section) for section in SECTIONS}
    for section_pages in site.values():
        for lang in LANGS:
            for site_entry in section_pages[lang]:
                files[DOCS / site_entry.path / "index.html"] = site_page(site_entry, section_pages)
    releases, highlights = load_changelog(), load_highlights()
    for lang in LANGS:
        files[DOCS / _prefix(lang) / "changelog" / "index.html"] = changelog_page(
            lang, releases, highlights
        )
    files[DOCS / "sitemap.xml"] = sitemap(
        articles, comparisons, guide, use_cases, legal, safety, help_pages, site
    )
    files[DOCS / "llms.txt"] = llms(articles, comparisons, guide, use_cases, safety, proof, site)
    files.update(proof_outputs(proof))
    return files


def stale_pages(files: dict[Path, str]) -> list[Path]:
    """Les pages d'article, de comparatif, de cas d'usage ou de guide que plus aucun source ne produit (une page retirée)."""
    kept = set(files)
    found: list[Path] = []
    for lang in LANGS:
        folder = DOCS / _prefix(lang) / "blog"
        if folder.is_dir():
            found += [p for p in folder.glob("*/index.html") if p not in kept]
        folder = DOCS / _prefix(lang) / "compare"
        if folder.is_dir():
            found += [p for p in folder.glob("*/index.html") if p not in kept]
        folder = DOCS / _prefix(lang) / "use-cases"
        if folder.is_dir():
            found += [p for p in folder.glob("*/index.html") if p not in kept]
        for section in ("product", "guides", "help"):
            folder = DOCS / _prefix(lang) / section
            if folder.is_dir():
                found += [p for p in folder.glob("*/index.html") if p not in kept]
    guide = DOCS / "docs"
    if guide.is_dir():
        found += [
            p
            for p in guide.glob("*/*")
            if p.name in ("index.html", "search.json") and p not in kept
        ]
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
    parser.add_argument(
        "--offline",
        action="store_true",
        help="ne pas recompter les pull requests sur GitHub : garder le compte commité",
    )
    args = parser.parse_args()
    # --check ne lit que le dépôt : le compte recommité, jamais l'API.
    files = outputs(None if args.check or args.offline else refreshed_proof(stored_proof()))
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
        if not any(path.parent.iterdir()):
            path.parent.rmdir()
    for path in behind:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(files[path], encoding="utf-8")
        print(f"écrit : {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
