"""Ce que toutes les pages du site partagent : ses mots, son Markdown, son en-tête et son pied.

La vitrine (`showcase.py`), la documentation (`documentation.py`) et le journal des
nouveautés (`changelog.py`) s'écrivent avec ce module et ne se lisent pas entre eux.
Le menu nomme les pages produit et les guides, l'accueil ses langues : leurs sources
sont donc lues ici, sans leurs captures, pour que la page d'une rubrique ne dépende
pas de ce qu'une autre montre.

Le convertisseur Markdown est le nôtre, en bibliothèque standard : le cœur n'a
pas le droit d'une dépendance de plus pour un script de site, et les articles
n'ont besoin que d'un sous-ensemble — titres, paragraphes, listes, code,
citations, tableaux, images, liens, emphase. Ce qui n'y est pas se dit par du
HTML brut dans l'article.
"""

from __future__ import annotations

import html
import json
import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from website.source import ROOT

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


DOCS_URL = "/docs/"
REPOSITORY = "https://github.com/hermez-agency/ponos"
# L'espace communautaire : GitHub Discussions, sur le dépôt même — rien à animer ailleurs.
COMMUNITY = f"{REPOSITORY}/discussions"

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
        "wait_title": "Join the waiting list",
        "wait_text": "We write to you if Ponos Chat opens. You confirm your address by email, and it does not subscribe you to the newsletter.",
        "wait_question": "Do you already use Ponos? (optional)",
        "wait_yes": "Yes",
        "wait_no": "No",
        "wait_button": "Join the list",
        "wait_more": "[What we do with your address]({privacy}).",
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
        "wait_title": "Rejoindre la liste d'attente",
        "wait_text": "On t'écrit si Ponos Chat ouvre. Tu confirmes ton adresse par e-mail, et cela ne t'abonne pas à la newsletter.",
        "wait_question": "Utilises-tu déjà Ponos ? (facultatif)",
        "wait_yes": "Oui",
        "wait_no": "Non",
        "wait_button": "Rejoindre la liste",
        "wait_more": "[Ce qu'on fait de ton adresse]({privacy}).",
    },
}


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
      <li><a href="{home}chat/">Ponos Chat</a></li>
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


SHOT = re.compile(r"^\{\{shot ([a-z-]+)/([a-z-]+) \| (.+?) \| (.+?)\}\}$", flags=re.M)


# -- les rubriques, que le menu nomme et que la vitrine écrit ---------------------------

PRODUCT = ROOT / "product" / "content"
GUIDES = ROOT / "guides" / "content"
QUESTIONS = ROOT / "help" / "questions"
FILM = re.compile(r"^\{\{film ([a-z0-9-]+) \| (.+?) \| (.+?)\}\}$", flags=re.M)
# La rubrique, son dossier sous docs/ (et dans l'adresse), et où vit sa page d'index.
SECTIONS = {
    "product": (PRODUCT, "product/", "product/"),
    "guides": (GUIDES, "guides/", "guides/"),
    "help": (QUESTIONS, "help/", "help/questions/"),
}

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


# -- les langues de l'accueil, que le menu dit aussi ------------------------------------

HOME = ROOT / "home"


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
_CONTEXT = re.compile(r"^\([\w -]+\) ")
_RELATIVE = re.compile(
    r'\b(href|src|data-light|data-dark|data-poster-light|data-poster-dark)="(?![#/{]|[a-z][a-z0-9+.-]*:)([^"]*)"'
)


def home_folder(code: str) -> str:
    return HOME_LANGS[code].folder


def home_strings(code: str) -> dict[str, str]:
    if code == "en":
        return {}
    data = json.loads((HOME / f"{code}.json").read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    return {str(k): str(v) for k, v in data.items()}


def home_say(key: str, code: str) -> str:
    if code == "en":
        return _CONTEXT.sub("", key, count=1)
    return home_strings(code)[key]


def sitemap_entry(loc: str, alternates: dict[str, str], lastmod: str = "") -> str:
    links = "".join(
        f'\n    <xhtml:link rel="alternate" hreflang="{k}" href="{SITE}/{v}"/>'
        for k, v in alternates.items()
    )
    mod = f"\n    <lastmod>{lastmod}</lastmod>" if lastmod else ""
    return f"  <url>\n    <loc>{SITE}/{loc}</loc>{mod}{links}\n  </url>"
