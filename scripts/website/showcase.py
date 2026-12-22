"""La vitrine : l'accueil, le blog, les comparatifs, les cas d'usage, les pages produit,
les guides, l'aide, la sécurité, Ponos Chat et les pages légales.

Ses sources (`home/`, `blog/`, `compare/`, `use-cases/`, `product/`, `guides/`, `help/`,
`safety/`, `chat/`) sont celles du site, et ce module ne lit rien de Ponos : il part avec elles
vers `hermez-agency/ponos-website`. Ce que ses pages montrent de Ponos — la mascotte, les
jetons de couleur, les captures — y est posé par `scripts/build_blog.py` d'après
`site.toml`.

Le rendu reprend `site/src/ui/article.tsx` de Brand Assets (colonne de lecture,
en-tête, figure large, citation, encadré, pied, carte d'article) en classes
écrites à la main dans `docs/blog/blog.css` : le site n'est pas en React, et
n'a pas de build à qui confier Tailwind. Rien ici ne nomme une couleur ; tout
vient de `docs/tokens.css`.

Les mentions légales et la politique de confidentialité passent par le même
build (`blog/legal/<lang>/<slug>.md`, servies à `/<slug>/` et `/fr/<slug>/`) :
elles prennent l'habillage du blog, son pied de page et le sitemap sans une
page HTML de plus à tenir à la main. Leurs adresses sont fixées dans
`LEGAL_PAGES` (`common.py`), que chaque pied de page du site nomme : une page
renommée ici serait un lien mort partout ailleurs.
"""

from __future__ import annotations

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

from website.common import (
    _RELATIVE,
    COMMUNITY,
    DOCS,
    FILM,
    HOME,
    HOME_LANGS,
    INSTALL_COMMAND,
    LANGS,
    LANGUAGE_SCRIPT,
    LEGAL_PAGES,
    MASCOT_VERSION,
    MONTHS,
    NAV_KEYS,
    OG_LOCALES,
    ORG,
    PRODUCT,
    PRODUCT_GROUPS,
    SECTIONS,
    SHOT,
    SITE,
    SITE_WORDS,
    TOGGLE_LABEL,
    WORDS,
    _asset,
    _chrome,
    _e,
    _frontmatter,
    _head,
    _install_block,
    _json,
    _menu_pages,
    _nav_say,
    _nav_word,
    _prefix,
    _say,
    _trail,
    format_date,
    home_folder,
    home_say,
    home_strings,
    illustrated,
    inline,
    legal_href,
    markdown,
    media_missing,
    share_card,
    shot_file,
    site_header,
    sitemap_entry,
    slugify,
    webp_size,
)
from website.source import ROOT

CONTENT = ROOT / "blog" / "content"
COMPARISONS = ROOT / "compare" / "content"
USE_CASES = ROOT / "use-cases" / "content"
LEGAL = ROOT / "blog" / "legal"
SAFETY = ROOT / "safety" / "content"
HELP = ROOT / "help" / "content"
CHAT = ROOT / "chat" / "content"


ILLUSTRATIONS = ROOT / "blog" / "illustrations"
ILLUSTRATIONS_OUT = DOCS / "blog" / "illustrations"
ILLUSTRATION_DECLARED = ILLUSTRATIONS / "illustrations.json"
ILLUSTRATION_RASTERS = (
    "480.avif", "480.webp", "960.avif", "960.webp",
    "dark-480.avif", "dark-480.webp", "dark-960.avif", "dark-960.webp", "share.jpg",
)  # fmt: skip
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
# La liste d'attente de Ponos Chat (`/chat/`) : deux formulaires Brevo à part (« Ponos Chat —
# Waitlist (EN) » et « Ponos Chat — Liste d'attente (FR) »), chacun dans sa liste, en double
# confirmation — attendre Ponos Chat n'est pas s'abonner à la lettre. Ils portent en plus une
# question facultative, l'attribut de contact `PONOS_USER` (1 : oui, 2 : non).
CHAT_WAITLIST = {
    "en": "https://2a8b806b.sibforms.com/serve/MUIFAHO_Y1TAnAhoNE0qyJ0w3UStexdvMML6qn1PvDiXbKDzAs_VllLYRU63Fin_8mAyDFCH7f41kG_9VMECFnukawhUFKGtrf4iiemCTQ4Nedczjsze9e1hy-9mB6lc8WwEYhQiSX1oYp8HsfruJZkmD3_hGyV7zaY7JjHTwVkVJQXkns36On_-zZH-39_WaV8zLJ5lLnEoBi49lw==",
    "fr": "https://2a8b806b.sibforms.com/serve/MUIFANpjjW_0jZMnSZ-9SMXTV8XIfvE-cbRXz89XZzeCdstsCm-BXLNSeldmmHHx6_mRm_bFtCSlQhN-fJb4rH9gjD0WIVQErrOT9goOnOZ-vBRJRruPpAWCs6nW6MUystTK7qSorKV3FSTz32WsMUYenTOkzkhbx4t1ZOpcf_ZZzQKJen7uBOnq7YlE8_kTVEnGtNAqYk0Frc0g7g==",
}
LLMS_START = "<!-- blog:start — écrit par scripts/build_blog.py -->"
LLMS_END = "<!-- blog:end -->"
LLMS_COMPARE_START = "<!-- compare:start — écrit par scripts/build_blog.py -->"
LLMS_COMPARE_END = "<!-- compare:end -->"
LLMS_USE_CASES_START = "<!-- use-cases:start — écrit par scripts/build_blog.py -->"
LLMS_USE_CASES_END = "<!-- use-cases:end -->"
LLMS_SAFETY_START = "<!-- safety:start — écrit par scripts/build_blog.py -->"
LLMS_SAFETY_END = "<!-- safety:end -->"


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


def load_chat() -> dict[str, Article]:
    """La page de Ponos Chat (`/chat/`), une par langue : `chat/content/<lang>/chat.md`."""
    found: dict[str, Article] = {}
    for lang in LANGS:
        source = CHAT / lang / "chat.md"
        if not source.is_file():
            raise SystemExit(
                f"chat/content : il manque {lang}/chat.md, la page /{_prefix(lang)}chat/"
            )
        found[lang] = parse(source, lang, folder="")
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


def nav_phrases() -> list[str]:
    """Ce que le menu dit en anglais : une langue de l'accueil les traduit toutes."""
    pages = [name for section in ("product", "guides") for name, _ in _menu_pages(section, "en")]
    return [*(_nav_word("en", key) for key in NAV_KEYS), TOGGLE_LABEL, *pages]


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


# Le lien « confidentialité » de la liste d'attente : le titre de sa section dans
# `blog/legal/<lang>/`, tel que `slugify` l'ancre.
WAITLIST_ANCHOR = {"en": "ponos-chat-waiting-list", "fr": "liste-d-attente-de-ponos-chat"}


def _waitlist(lang: str) -> str:
    """Le formulaire de la liste d'attente : celui de la lettre (`_newsletter`), envoyé par
    le même `docs/newsletter.js`, qui le reconnaît à `data-waitlist` et compte
    `chat-waitlist-signup`. La question n'a pas de réponse cochée d'avance."""
    w = WORDS[lang]
    more = w["wait_more"].format(privacy=f"{legal_href(lang, 'privacy')}#{WAITLIST_ANCHOR[lang]}")
    return f"""<section class="wrap newsletter waitlist" id="waitlist" aria-labelledby="waitlist-title">
  <div class="newsletter-text">
    <h2 id="waitlist-title">{_e(w["wait_title"])}</h2>
    <p>{_e(w["wait_text"])}</p>
  </div>
  <div class="newsletter-act">
    <form class="newsletter-form" method="post" action="{CHAT_WAITLIST[lang]}" data-waitlist data-sending="{_e(w["news_sending"])}" data-ok="{_e(w["news_ok"])}" data-error="{_e(w["news_error"])}">
      <label class="sr-only" for="waitlist-email">{_e(w["news_label"])}</label>
      <input id="waitlist-email" type="email" name="EMAIL" required autocomplete="email" placeholder="{_e(w["news_placeholder"])}">
      <fieldset>
        <legend>{_e(w["wait_question"])}</legend>
        <label><input type="radio" name="PONOS_USER" value="1"> {_e(w["wait_yes"])}</label>
        <label><input type="radio" name="PONOS_USER" value="2"> {_e(w["wait_no"])}</label>
      </fieldset>
      <input type="text" name="email_address_check" value="" tabindex="-1" autocomplete="off" aria-hidden="true" hidden>
      <input type="hidden" name="locale" value="{lang}">
      <button class="btn btn-primary" type="submit">{_e(w["wait_button"])}</button>
    </form>
    <p class="newsletter-status" role="status" aria-live="polite"></p>
    <p class="newsletter-more">{inline(more)}</p>
  </div>
</section>"""


def chat_page(p: Article, pages: dict[str, Article]) -> str:
    """`/chat/` : ce que serait Ponos Chat, qui n'existe pas encore, et sa liste d'attente."""
    alternates = {lang: page.path for lang, page in pages.items()}
    alternates["x-default"] = pages["en"].path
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
        image_alt="Ponos", json_ld=[page], extra='<script src="/newsletter.js" defer></script>',
    )  # fmt: skip
    body = f"""<article class="prose chat">
<header>
  <h1>{_e(p.title)}</h1>
  <p class="lead">{_e(p.description)}</p>
</header>
{markdown(p.body)}
</article>
{_waitlist(p.lang)}"""
    other = "fr" if p.lang == "en" else "en"
    return f'<!doctype html>\n<html lang="{p.lang}">\n<head>\n{head}\n</head>\n{_chrome(p.lang, f"/{pages[other].path}", body, section="")}\n'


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

# Ce qu'une page de la rubrique doit montrer au moins : (captures, films), ou des images
# en tout pour les guides.
SHOWN = {"product": (3, 1), "guides": (0, 0), "help": (0, 0)}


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


def _twin(a: Article, all_articles: dict[str, list[Article]]) -> Article | None:
    other = all_articles["fr" if a.lang == "en" else "en"]
    return next((t for t in other if t.slug == a.translation or t.translation == a.slug), None)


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

HOME_TEMPLATE = HOME / "index.html"
# La seconde où chaque film du premier écran passe à l'état suivant, écrite par
# scripts/film-console.mjs ; la console parle anglais et français, les autres
# accueils montrent le film anglais.
FILM_CUES = HOME / "film.json"
FILM_LANGS = ("en", "fr")
# Ce qui, sous la racine du site, est une page à lire plutôt qu'un fichier : vu d'une
# langue qui ne l'a pas, le lien mène à l'anglais et le dit.
SITE_SECTIONS = (
    "docs", "blog", "chat", "compare", "use-cases", "safety", "help", "legal", "privacy",
    "product", "guides", "changelog",
)  # fmt: skip
PROOF_DESCRIPTION = "Pull requests opened by Ponos in its own repository, out of {total}"
MAIL_INTRO = "(mail) To run in a terminal, on my computer:"
# Les clés que le build dit lui-même, hors du gabarit.
HOME_CODE_KEYS = (PROOF_DESCRIPTION, MAIL_INTRO, "Language")
_UNIT = re.compile(r"\{\{(?!=)(.*?)\}\}", re.S)
_VALUE = re.compile(r"\{\{=(\w+)\}\}")


def home_template() -> str:
    return HOME_TEMPLATE.read_text(encoding="utf-8")


def home_keys(template: str | None = None, code: str | None = None) -> list[str]:
    """Chaque phrase de l'accueil, dans l'ordre de la page, puis celles du build — et, pour
    une langue qui n'a que l'accueil, celles du menu : `fr` les prend où les autres pages
    les prennent."""
    found = _UNIT.findall(home_template() if template is None else template)
    menu = [] if code in LANGS else nav_phrases()
    return list(dict.fromkeys([*found, *HOME_CODE_KEYS, *menu]))


def home_gaps(code: str, template: str | None = None) -> tuple[list[str], list[str]]:
    """(les clés qui manquent à cette langue, celles qu'elle porte et que plus rien ne dit)."""
    if code == "en":
        return [], []
    keys, strings = home_keys(template, code), home_strings(code)
    return [k for k in keys if k not in strings], [k for k in strings if k not in keys]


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


# -- la vitrine entière --------------------------------------------------------------


@dataclass
class Showcase:
    """Tout ce que la vitrine a lu, et ce qu'elle en donne : ses pages, sa part du sitemap
    et ses blocs de `llms.txt`."""

    articles: dict[str, list[Article]]
    legal: dict[str, list[Article]]
    comparisons: dict[str, list[Comparison]]
    use_cases: dict[str, list[UseCase]]
    safety: dict[str, Safety]
    help_pages: dict[str, Help]
    chat: dict[str, Article]
    sections: dict[str, dict[str, list[SitePage]]]

    def pages(self, proof: Proof) -> dict[Path, str]:
        ills = load_illustrations(self.articles)
        files: dict[Path, str] = {}
        for lang in LANGS:
            folder = DOCS / _prefix(lang) / "blog"
            files[folder / "index.html"] = index_page(lang, self.articles, ills)
            files[folder / "feed.xml"] = feed(lang, self.articles[lang])
            for a in self.articles[lang]:
                files[folder / a.slug / "index.html"] = article_page(a, self.articles, ills)
            for c in self.comparisons[lang]:
                files[DOCS / c.path / "index.html"] = comparison_page(c, self.comparisons)
            for p in self.legal[lang]:
                files[DOCS / p.path / "index.html"] = legal_page(p, self.legal)
            for u in self.use_cases[lang]:
                files[DOCS / u.path / "index.html"] = use_case_page(u, self.use_cases)
            files[DOCS / self.safety[lang].path / "index.html"] = safety_page(self.safety[lang])
            files[DOCS / self.help_pages[lang].path / "index.html"] = help_page(
                self.help_pages[lang]
            )
            files[DOCS / self.chat[lang].path / "index.html"] = chat_page(
                self.chat[lang], self.chat
            )
            for section_pages in self.sections.values():
                for page in section_pages[lang]:
                    files[DOCS / page.path / "index.html"] = site_page(page, section_pages)
        for code in HOME_LANGS:
            files[DOCS / home_folder(code) / "index.html"] = home_page(code, proof)
        return files

    def sitemap(self) -> list[str]:
        homes = {**{code: home_folder(code) for code in HOME_LANGS}, "x-default": ""}
        blog = {"en": "blog/", "fr": "fr/blog/", "x-default": "blog/"}
        entries = [sitemap_entry(home_folder(code), homes) for code in HOME_LANGS]
        entries += [sitemap_entry("blog/", blog), sitemap_entry("fr/blog/", blog)]
        for lang in LANGS:
            for a in self.articles[lang]:
                twin = _twin(a, self.articles)
                alternates: dict[str, str] = {}
                if twin:
                    alternates = {
                        a.lang: a.path,
                        twin.lang: twin.path,
                        "x-default": (a if a.lang == "en" else twin).path,
                    }
                entries.append(sitemap_entry(a.path, alternates, a.updated or a.published))
        for lang in LANGS:
            for c in self.comparisons[lang]:
                entries.append(sitemap_entry(c.path, c.alternates(), c.verified))
            for p in self.legal[lang]:
                twin = _twin(p, self.legal)
                assert twin is not None
                alternates = {
                    p.lang: p.path,
                    twin.lang: twin.path,
                    "x-default": (p if p.lang == "en" else twin).path,
                }
                entries.append(sitemap_entry(p.path, alternates, p.published))
        for lang in LANGS:
            for u in self.use_cases[lang]:
                entries.append(sitemap_entry(u.path, u.alternates()))
        for single in (self.safety, self.help_pages):
            for lang in LANGS:
                entries.append(sitemap_entry(single[lang].path, single[lang].alternates()))
        waiting = {lang: self.chat[lang].path for lang in LANGS}
        waiting["x-default"] = self.chat["en"].path
        for lang in LANGS:
            entries.append(sitemap_entry(waiting[lang], waiting, self.chat[lang].published))
        for section_pages in self.sections.values():
            for lang in LANGS:
                for page in section_pages[lang]:
                    entries.append(sitemap_entry(page.path, page.alternates()))
        return entries

    def llms(self, proof: Proof) -> list[tuple[str, str, str]]:
        return [
            (LLMS_PRODUCT_START, LLMS_PRODUCT_END, llms_product_block(self.sections)),
            (LLMS_PROOF_START, LLMS_PROOF_END, llms_proof_block(proof)),
            (LLMS_START, LLMS_END, llms_block(self.articles)),
            (LLMS_COMPARE_START, LLMS_COMPARE_END, llms_compare_block(self.comparisons)),
            (LLMS_USE_CASES_START, LLMS_USE_CASES_END, llms_use_cases_block(self.use_cases)),
            (LLMS_SAFETY_START, LLMS_SAFETY_END, llms_safety_block(self.safety)),
        ]


def load_showcase() -> Showcase:
    return Showcase(
        articles=load(),
        legal=load_legal(),
        comparisons=load_comparisons(),
        use_cases=load_use_cases(),
        safety=load_safety(),
        help_pages=load_help(),
        chat=load_chat(),
        sections={section: load_section(section) for section in SECTIONS},
    )
