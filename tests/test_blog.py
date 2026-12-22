"""`scripts/build_blog.py`: the blog is a build that is committed, and it must stay one."""

from __future__ import annotations

import contextlib
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
from collections.abc import Callable
from datetime import date
from email.message import Message
from pathlib import Path
from typing import Any

import build_blog
from support import ROOT, case
from website import changelog, common, documentation, showcase, source

from ponos import generated
from ponos import git as git_module


@case
def the_committed_blog_is_what_the_articles_give() -> None:
    """Pages serves `docs/` as it is: an article added without the build is not published.

    `python3 scripts/build_blog.py --check` is the same refusal the pre-commit gesture
    would be — a new `.md` under `blog/content/` and nothing else to touch.
    """
    done = subprocess.run(
        [sys.executable, str(ROOT / "scripts/build_blog.py"), "--check"],
        capture_output=True, text=True, check=False,
    )  # fmt: skip
    assert done.returncode == 0, done.stderr


@case
def every_article_page_carries_what_a_search_engine_reads() -> None:
    articles = showcase.load()
    assert articles["en"] and articles["fr"], "the first article has no EN + FR pair"
    for lang, items in articles.items():
        for a in items:
            page = (
                ROOT / "docs" / common._prefix(lang) / "blog" / a.slug / "index.html"
            ).read_text(encoding="utf-8")
            assert f"<title>{common._e(a.title)} — Ponos</title>" in page
            assert f'<link rel="canonical" href="{a.url}">' in page
            assert f'<html lang="{lang}">' in page
            for tag in ("og:title", "og:description", "og:image", "twitter:card", "twitter:image"):
                assert tag in page, f"{a.slug} has no {tag}"
            blocks = re.findall(
                r'<script type="application/ld\+json">\n(.*?)\n</script>', page, re.S
            )
            kinds = {json.loads(block)["@type"] for block in blocks}
            assert {"BlogPosting", "BreadcrumbList"} <= kinds
            posting = next(json.loads(b) for b in blocks if '"BlogPosting"' in b)
            assert (
                posting["author"]["name"] == "Hermez" and posting["publisher"]["name"] == "Hermez"
            )
            assert "<script" not in re.sub(
                r"<script.*?</script>", "", page, flags=re.S
            )  # reading needs none
            if a.translation:
                assert (
                    'hreflang="x-default"' in page
                    and 'hreflang="fr"' in page
                    and 'hreflang="en"' in page
                )


@case
def the_sitemap_the_feeds_and_llms_txt_list_the_articles() -> None:
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    llms = (ROOT / "docs/llms.txt").read_text(encoding="utf-8")
    for lang, items in showcase.load().items():
        feed = (ROOT / "docs" / common._prefix(lang) / "blog/feed.xml").read_text(encoding="utf-8")
        for a in items:
            assert f"<loc>{a.url}</loc>" in sitemap
            assert a.url in feed and a.url in llms
    for url in ("https://the-ponos.app/blog/", "https://the-ponos.app/fr/blog/"):
        assert f"<loc>{url}</loc>" in sitemap


@case
def the_landing_pages_link_the_blog_in_header_and_footer() -> None:
    for page, href in (("docs/index.html", "blog/"), ("docs/fr/index.html", "blog/")):
        text = (ROOT / page).read_text(encoding="utf-8")
        header, rest = text.split("</header>", 1)
        # Once in the Resources menu, once folded in the phone's.
        assert header.count(f'<a href="{href}">Blog</a>') == 2
        assert f'<a href="{href}">Blog</a>' in rest.rsplit("<footer>", 1)[1]


def _menu(page: Path, address: str) -> tuple[list[tuple[str, str]], list[str]]:
    """Le menu d'une page — (libellé, adresse résolue) de chaque lien, bureau puis téléphone,
    ses langues et la marque exceptées — et les ancres que porte tout son en-tête."""
    header = page.read_text(encoding="utf-8").split('<header class="nav">', 1)[1]
    header = header.split("</header>", 1)[0]
    anchors = re.findall(r'href="([^"]*#[^"]*)"', header)
    links: list[tuple[str, str]] = []
    for attributes, body in re.findall(r"<a\b([^>]*)>(.*?)</a>", header, re.S):
        if " lang=" in attributes or 'class="brand"' in attributes or "nav-install" in attributes:
            continue
        found = re.search(r'href="([^"]*)"', attributes)
        assert found, attributes
        href = found.group(1)
        words = re.sub(r"<[^>]+>", "", body).strip()
        links.append((words, urllib.parse.urljoin(address, href)))
    return links, anchors


@case
def the_landing_pages_and_the_inner_pages_share_one_menu() -> None:
    """One header for the whole site: the same entries, and no anchor of the one-page home.

    Each landing is compared with an inner page of its language — the English one for
    the languages that only have a landing, whose labels differ and addresses do not.
    « Install » is the one anchor, to the home of the page's language.
    """
    for code, home in common.HOME_LANGS.items():
        address = f"https://the-ponos.app/{home.folder}"
        landing = ROOT / "docs" / home.folder / "index.html"
        lang = code if code in common.LANGS else "en"
        inner_path = f"{common._prefix(lang)}compare/"
        inner = ROOT / "docs" / inner_path / "index.html"
        menu, anchors = _menu(landing, address)
        other, inner_anchors = _menu(inner, f"https://the-ponos.app/{inner_path}")
        # The logo goes back to the top of its own page: it is no entry of the menu.
        assert anchors == ["#top", "#install"], f"{code}: the menu links {anchors}"
        assert inner_anchors == [f"/{common._prefix(lang)}#install"], f"{inner_path}"
        assert [url for _, url in menu] == [url for _, url in other], f"{code}: the menus differ"
        if code == lang:
            assert menu == other, f"{code}: the menus say different things"
        for page in (landing, inner):
            text = page.read_text(encoding="utf-8")
            assert '<link rel="stylesheet" href="' in text and "nav.css" in text, page
            assert "nav.js" in text, page


@case
def every_page_of_the_site_links_its_legal_notice_and_privacy_policy() -> None:
    """The site measures its visits: the notice and the policy are one click away, everywhere.

    The 404 is written by hand, the landing pages, the blog and the legal pages by the
    build; each footer names `LEGAL_PAGES` in its own language, and each page exists in both.
    """
    legal = showcase.load_legal()
    for items in legal.values():
        for p in items:
            page = (ROOT / "docs" / p.path / "index.html").read_text(encoding="utf-8")
            assert f'<link rel="canonical" href="{p.url}">' in page
            assert 'hreflang="x-default"' in page and "noindex" not in page
            assert f"<loc>{p.url}</loc>" in (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    # The landing pages link relatively, as the rest of their footer does; the others from the root.
    pages: list[tuple[str, Path, bool]] = [
        ("en", ROOT / "docs/index.html", True),
        ("fr", ROOT / "docs/fr/index.html", True),
        ("en", ROOT / "docs/404.html", False),
        *[
            (lang, ROOT / "docs" / common._prefix(lang) / "blog/index.html", False)
            for lang in common.LANGS
        ],
        *[
            (a.lang, ROOT / "docs" / a.path / "index.html", False)
            for found in (showcase.load(), legal)
            for kept in found.values()
            for a in kept
        ],
    ]
    for lang, file, relative in pages:
        footer = re.findall(r"<footer>.*?</footer>", file.read_text(encoding="utf-8"), re.S)
        assert footer, f"{file.relative_to(ROOT)} has no footer"
        for page in ("legal", "privacy"):
            href = common.legal_href(lang, page)
            if relative:
                href = f"{common.LEGAL_PAGES[lang][page]}/"
            assert f'href="{href}">{common.WORDS[lang][page]}</a>' in footer[-1], (
                f"{file.relative_to(ROOT)} does not link {href} in its footer"
            )


@case
def the_chat_page_collects_its_waiting_list_apart_from_the_newsletter() -> None:
    """`/chat/`, in both languages: Ponos Chat does not exist yet, and waiting for it is
    not subscribing to the newsletter. Every footer leads there, the landing's header never.
    """
    pages = showcase.load_chat()
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    assert not set(showcase.CHAT_WAITLIST.values()) & set(showcase.NEWSLETTER.values())
    for lang, chat in pages.items():
        page = (ROOT / "docs" / chat.path / "index.html").read_text(encoding="utf-8")
        assert f'<link rel="canonical" href="{chat.url}">' in page
        assert f"<loc>{chat.url}</loc>" in sitemap
        assert f'action="{showcase.CHAT_WAITLIST[lang]}" data-waitlist' in page
        assert not any(url in page for url in showcase.NEWSLETTER.values())
        assert 'name="PONOS_USER" value="1">' in page and 'name="email_address_check"' in page
        privacy = (ROOT / "docs" / common.legal_href(lang, "privacy")[1:] / "index.html").read_text(
            encoding="utf-8"
        )
        anchor = showcase.WAITLIST_ANCHOR[lang]
        assert f"#{anchor}" in page and f'id="{anchor}"' in privacy
    for landing in ("docs/index.html", "docs/fr/index.html", "docs/de/index.html"):
        text = (ROOT / landing).read_text(encoding="utf-8")
        assert 'chat/"' in text.rsplit("<footer>", 1)[1], f"{landing}: no footer link"
        assert 'chat/"' not in text.split("</header>", 1)[0], f"{landing}: in the header"


@case
def every_article_ends_on_the_install_command_the_build_writes() -> None:
    """The block comes from the build, not from the article: a new one gets it untouched.

    After the article and before *Keep reading*: the command with its *Copy* button, the
    landing page's film (`see-in-action`, `place: install`) and the repository.
    """
    for lang, items in showcase.load().items():
        film = f'href="/{common._prefix(lang)}#loop" data-umami-event="see-in-action" data-umami-event-place="install"'
        for a in items:
            page = (
                ROOT / "docs" / common._prefix(lang) / "blog" / a.slug / "index.html"
            ).read_text(encoding="utf-8")
            after = page.split("</article>", 1)[1]
            block = after.split('<section class="wrap more"', 1)[0]
            assert 'id="install"' in block, f"{a.slug} does not end on the install command"
            assert f"<code>{common._e(common.INSTALL_COMMAND)}</code>" in block
            assert "<button" in block and film in block
            assert f'href="{common.REPOSITORY}"' in block


@case
def markdown_keeps_html_out_of_the_text_and_scripts_out_of_links() -> None:
    assert "<h2" in common.markdown("# T\n")  # the page's h1 is the header's
    html = common.markdown("a & b [x](javascript:alert(1)) `<i>`\n")
    assert "javascript:" not in html and "&lt;i&gt;" in html and "a &amp; b" in html


@case
def every_article_has_an_illustration_the_page_shows_and_shares() -> None:
    """The build refuses a missing illustration; the page inlines the SVG and shares the JPEG."""
    articles = showcase.load()
    ills = showcase.load_illustrations(articles)
    assert len(ills) == sum(len(items) for items in articles.values())
    for lang, items in articles.items():
        for a in items:
            ill = ills[f"{lang}/{a.slug}"]
            page = (
                ROOT / "docs" / common._prefix(lang) / "blog" / a.slug / "index.html"
            ).read_text(encoding="utf-8")
            assert "<svg" in page and 'data-brand="ponos"' in page
            assert "@media (prefers-color-scheme:dark)" not in page, (
                "the page's theme is the `.dark` class's"
            )
            assert f'aria-label="{common._e(ill.alt)}"' in page
            assert (
                f'<meta property="og:image" content="{common.SITE}{ill.raster("share.jpg")}">'
                in page
            )


@case
def a_declared_illustration_that_is_missing_fails_the_build() -> None:
    articles = showcase.load()
    saved = showcase.ILLUSTRATIONS_OUT
    showcase.ILLUSTRATIONS_OUT = ROOT / "nowhere"
    try:
        showcase.load_illustrations(articles)
    except SystemExit as error:
        assert "-share.jpg manque" in str(error)
    else:
        raise AssertionError("a missing raster must fail the build")
    finally:
        showcase.ILLUSTRATIONS_OUT = saved


@case
def the_blog_index_shares_the_mascot_the_landing_page_shares() -> None:
    """A network caches a share card by its URL: a bare `og.png` may still show the old robot.

    The landing page bumps `?v=` when the mascot is redrawn; the blog's index, which shares
    the same picture, has to carry the same version, and so does the favicon beside it.
    """
    for prefix in ("", "fr/"):
        landing = (ROOT / "docs" / prefix / "index.html").read_text(encoding="utf-8")
        index = (ROOT / "docs" / prefix / "blog" / "index.html").read_text(encoding="utf-8")
        shared = re.search(r'<meta property="og:image" content="([^"]+)">', landing)
        icon = re.search(r'href="(?:\.\./|/)?(mascot/favicon\.svg[^"]*)"', landing)
        assert shared and icon, f"docs/{prefix}index.html shares no mascot"
        assert f'<meta property="og:image" content="{shared[1]}">' in index, prefix or "en"
        assert f'<meta name="twitter:image" content="{shared[1]}">' in index, prefix or "en"
        assert f'href="/{icon[1]}"' in index, prefix or "en"


@case
def each_landing_page_shares_the_scene_in_its_own_language() -> None:
    """The share card has its promise drawn in: the French page shares the French one.

    Every card a page names exists, and the scene the landing page and the README
    show holds still under reduced motion, in both themes, around the head as
    `standalone()` draws it.
    """
    for code, home in common.HOME_LANGS.items():
        page = (ROOT / "docs" / home.folder / "index.html").read_text(encoding="utf-8")
        card = common.share_card(code)
        assert f'<meta property="og:image" content="{card}">' in page, code
        assert f'<meta name="twitter:image" content="{card}">' in page, code
        assert 'src="' in page and "mascot/scene.svg" in page, f"{code}: no scene"
        path = card.removeprefix(f"{common.SITE}/").split("?", 1)[0]
        assert (ROOT / "docs" / path).is_file(), path
    assert common.share_card("fr") != common.share_card("en")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    for name in ("scene.svg", "scene-dark.svg"):
        scene = (ROOT / "docs" / "mascot" / name).read_text(encoding="utf-8")
        assert "prefers-reduced-motion: reduce" in scene, name
        assert 'data-state="success"' in scene, f"{name}: the head is not the robot's"
        assert f"docs/mascot/{name}" in readme, f"the README shows no {name}"


@case
def every_comparison_is_dated_sourced_and_ends_on_the_install_command() -> None:
    """A page that compares Ponos with another tool says what it read, where, and when.

    Each row of its table names its sources; the page carries the date it was
    verified, a breadcrumb and a FAQ a search engine reads (`BreadcrumbList`,
    `FAQPage`), its twin in the other language, and closes on the install command.
    """
    comparisons = showcase.load_comparisons()
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    llms = (ROOT / "docs/llms.txt").read_text(encoding="utf-8")
    slugs = {c.slug for c in comparisons["en"]}
    assert {"index", "timon", "vibe-kanban", "kanban-code", "kittyclaw", "claude-code"} <= slugs
    for lang, items in comparisons.items():
        for c in items:
            page = (ROOT / "docs" / c.path / "index.html").read_text(encoding="utf-8")
            assert f'<html lang="{lang}">' in page
            assert f'<link rel="canonical" href="{c.url}">' in page
            for code in ("en", "fr", "x-default"):
                assert f'hreflang="{code}"' in page, f"{c.path} has no hreflang {code}"
            blocks = re.findall(
                r'<script type="application/ld\+json">\n(.*?)\n</script>', page, re.S
            )
            kinds = {json.loads(block)["@type"] for block in blocks}
            assert {"BreadcrumbList", "FAQPage"} <= kinds, f"{c.path}: {kinds}"
            assert f'<time datetime="{c.verified}">' in page, f"{c.path} is not dated"
            assert page.rstrip().count(common.INSTALL_COMMAND) == 1
            last = page.rsplit('<section class="wrap', 1)[1]
            assert 'id="install"' in last, f"{c.path} does not end on the install command"
            assert f"<loc>{c.url}</loc>" in sitemap and c.url in llms
            if c.slug == "index":
                continue
            main, _ = c.parts()
            rows = [
                line for line in main.splitlines() if line.startswith("| ") and "---" not in line
            ]
            for row in rows[1:]:
                assert re.search(r"\]\(https://", common._cells(row)[-1]), (
                    f"{c.source.name}: a row of its table cites no source — {row[:60]}"
                )
            assert "## Sources" in main and ("best choice" in main or "meilleur choix" in main)


@case
def the_landing_pages_and_the_blog_link_the_comparisons() -> None:
    for page, label in (("docs/index.html", "Compare"), ("docs/fr/index.html", "Comparatifs")):
        text = (ROOT / page).read_text(encoding="utf-8")
        assert f'<a href="compare/">{label}</a>' in text.split("</header>", 1)[0]
        assert f'<a href="compare/">{label}</a>' in text
    blog = (ROOT / "docs/blog/index.html").read_text(encoding="utf-8")
    assert 'href="/compare/">Compare</a>' in blog


@case
def a_table_cell_may_hold_an_escaped_pipe() -> None:
    assert common._cells("| a | `x \\| y` | b |") == ["a", "`x | y`", "b"]


@case
def every_guide_has_its_page_in_the_sitemap_with_what_a_search_engine_reads() -> None:
    """`guide/*.md` is served under /docs/: one page each, and the guide stays the source.

    The landing page used to send its reader to GitHub for every detail — away from the
    site, and to pages that counted for nothing in a search. Each guide now has its page,
    built from the file (never copied by hand), in the sitemap, with its canonical, its
    `hreflang` (English only, said so), its breadcrumb and a way back to the file to edit.
    """
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    llms = (ROOT / "docs/llms.txt").read_text(encoding="utf-8")
    pages = documentation.load_guide()
    sources = {page.repo_path for page in pages}
    for guide in (ROOT / "guide").glob("*.md"):
        assert guide.relative_to(ROOT).as_posix() in sources, f"{guide.name} has no page"
    for page in pages:
        text = (ROOT / "docs" / page.path / "index.html").read_text(encoding="utf-8")
        assert f"<loc>{page.url}</loc>" in sitemap and page.url in llms
        assert f'<link rel="canonical" href="{page.url}">' in text
        assert f'<link rel="alternate" hreflang="en" href="{page.url}">' in text
        assert f'hreflang="x-default" href="{page.url}"' in text
        assert f'href="https://github.com/hermez-agency/ponos/edit/main/{page.repo_path}"' in text
        assert "n'existe qu'en anglais" in text
        blocks = re.findall(r'<script type="application/ld\+json">\n(.*?)\n</script>', text, re.S)
        data = {json.loads(block)["@type"]: json.loads(block) for block in blocks}
        assert {"BreadcrumbList", "TechArticle"} <= set(data), page.path
        trail = data["BreadcrumbList"]["itemListElement"]
        assert trail[-1]["item"] == page.url and trail[1]["item"] == "https://the-ponos.app/docs/"
        index = json.loads((ROOT / "docs" / page.path / "search.json").read_text(encoding="utf-8"))
        assert index["url"] == f"/{page.path}" and index["sections"], page.path


@case
def a_guide_page_keeps_github_s_anchors_and_sends_links_to_the_site() -> None:
    page = next(p for p in documentation.load_guide() if p.slug == "safety")
    assert 'id="what-protects-your-code"' in page.body
    renderer = documentation.GuideMarkdown(
        lambda target: documentation._site_href(
            target, ROOT / "guide/safety.md", {"guide/tickets.md": "/docs/tickets/"}
        )
    )
    body = renderer.render(
        "# T\n\n## Twice\n\n## Twice\n\n"
        "- [*one*](tickets.md#the-statuses), `a|b`\n  - nested\n\n"
        "  ```sh\n  ponos doctor\n  ```\n- ![x](../docs/media/a.webp) [r](../install.sh)\n"
    )
    assert 'id="twice"' in body and 'id="twice-1"' in body
    assert '<a href="/docs/tickets/#the-statuses"><em>one</em></a>' in body
    assert "<ul><li>nested</li></ul>" in body
    assert '<pre><code class="language-sh">ponos doctor\n</code></pre>' in body
    assert 'src="/media/a.webp"' in body
    assert 'href="https://github.com/hermez-agency/ponos/blob/main/install.sh"' in body


@case
def the_landing_pages_send_the_documentation_to_the_site() -> None:
    """« Docs », and every link into the guide, stay on the-ponos.app."""
    for path in ("docs/index.html", "docs/fr/index.html"):
        text = (ROOT / path).read_text(encoding="utf-8")
        assert "ponos#readme" not in text, f"{path}: Docs still opens GitHub"
        assert "blob/main/guide/" not in text and "blob/main/CONTRIBUTING" not in text, path
    french = (ROOT / "docs/fr/index.html").read_text(encoding="utf-8")
    assert 'href="../docs/" hreflang="en">Documentation (en anglais)</a>' in french


@case
def every_page_of_the_site_sends_a_french_browser_to_its_french_page_once() -> None:
    """One script, `common.LANGUAGE_SCRIPT`, in every page's head, and the same.

    The landing pages take it from the same constant as the built pages: a copy
    that drifted would leave some pages redirecting the old way. It reads the `hreflang`
    links, so it comes after them; and before the stylesheets, so a visitor sent
    on does not wait for them first. Canonical and hreflang do not move: robots
    read the links, the redirection is the browser's alone.
    """
    pages = [
        *[ROOT / "docs" / home.folder / "index.html" for home in common.HOME_LANGS.values()],
        *sorted((ROOT / "docs").glob("**/blog/**/index.html")),
        *sorted((ROOT / "docs").glob("**/compare/**/index.html")),
        *sorted((ROOT / "docs").glob("**/use-cases/**/index.html")),
        *sorted((ROOT / "docs").glob("**/safety/index.html")),
        *sorted((ROOT / "docs").glob("**/help/index.html")),
        *sorted((ROOT / "docs/docs").glob("**/index.html")),
    ]
    for page in pages:
        html = page.read_text(encoding="utf-8")
        name = page.relative_to(ROOT)
        assert html.count(common.LANGUAGE_SCRIPT) == 1, (
            f"{name} lacks the language script, or a copy drifted"
        )
        at = html.index(common.LANGUAGE_SCRIPT)
        assert (
            html.rindex('<link rel="alternate" hreflang=') < at < html.index('rel="stylesheet"')
        ), name
        assert html.count("ponos-lang") == 1, name
    assert "location.replace(" in common.LANGUAGE_SCRIPT and "x-default" in common.LANGUAGE_SCRIPT


@case
def every_use_case_shows_its_ticket_what_came_back_and_ends_on_the_install_command() -> None:
    """A page per kind of task: the ticket as written, its capture, its twin, the install.

    The capture is the console's own, one per language and theme
    (`scripts/shoot-use-cases.mjs`); the page carries a breadcrumb a search engine
    reads, its twin in the other language, and sits in the sitemap and llms.txt.
    """
    cases = showcase.load_use_cases()
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    llms = (ROOT / "docs/llms.txt").read_text(encoding="utf-8")
    assert {u.slug for u in cases["en"]} == {
        "index", "code", "writing", "external-action", "publication",
    }  # fmt: skip
    for lang, items in cases.items():
        for u in items:
            page = (ROOT / "docs" / u.path / "index.html").read_text(encoding="utf-8")
            assert f'<html lang="{lang}">' in page
            assert f'<link rel="canonical" href="{u.url}">' in page
            for code in ("en", "fr", "x-default"):
                assert f'hreflang="{code}"' in page, f"{u.path} has no hreflang {code}"
            blocks = re.findall(
                r'<script type="application/ld\+json">\n(.*?)\n</script>', page, re.S
            )
            assert "BreadcrumbList" in {json.loads(block)["@type"] for block in blocks}
            assert "Claude Code" in u.title, f"{u.path}: the title says what people search"
            assert page.count(common.INSTALL_COMMAND) == 1
            last = page.rsplit('<section class="wrap', 1)[1]
            assert 'id="install"' in last, f"{u.path} does not end on the install command"
            assert f"<loc>{u.url}</loc>" in sitemap and u.url in llms
            if u.slug == "index":
                continue
            assert "{{" not in page and 'class="ticket-card"' in page
            for theme in ("light", "dark"):
                assert f'src="{u.capture(theme)}"' in page
                assert (ROOT / "docs" / u.capture(theme).lstrip("/")).is_file()


@case
def the_landing_pages_link_each_kind_of_task_to_its_use_case() -> None:
    for page in ("docs/index.html", "docs/fr/index.html"):
        text = (ROOT / page).read_text(encoding="utf-8")
        for slug in ("code", "writing", "external-action", "publication"):
            assert f'<a class="more" href="use-cases/{slug}/">' in text, f"{page}: {slug}"


@case
def the_safety_page_shows_what_it_claims_and_the_landing_pages_lead_there() -> None:
    """`/safety/`, in both languages: the argument the site leads with has a page of its own.

    Its pictures are the console's (`scripts/shoot-safety.mjs`, and the use cases'
    where the screen is the same), one per language and theme; it carries the
    breadcrumb and the FAQ a search engine reads, its twin, the install command,
    and sits in the sitemap and llms.txt. The hero, the step where you decide and
    the footer of each landing page lead there, and so does every built page's footer.
    """
    pages = showcase.load_safety()
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    llms = (ROOT / "docs/llms.txt").read_text(encoding="utf-8")
    for lang, safety in pages.items():
        page = (ROOT / "docs" / safety.path / "index.html").read_text(encoding="utf-8")
        assert f'<html lang="{lang}">' in page
        assert f'<link rel="canonical" href="{safety.url}">' in page
        for code in ("en", "fr", "x-default"):
            assert f'hreflang="{code}"' in page, f"{safety.path} has no hreflang {code}"
        blocks = re.findall(r'<script type="application/ld\+json">\n(.*?)\n</script>', page, re.S)
        assert {"WebPage", "BreadcrumbList", "FAQPage"} <= {
            json.loads(block)["@type"] for block in blocks
        }
        assert "{{" not in page
        shots = common.SHOT.findall(safety.body)
        assert {(folder, name) for folder, name, _, _ in shots} >= {
            ("safety", "guards"), ("safety", "vault"),
        }  # fmt: skip
        for folder, name, _, _ in shots:
            for theme in ("light", "dark"):
                assert f'src="{safety.shot(folder, name, theme)}"' in page
        assert page.count(common.INSTALL_COMMAND) == 1
        last = page.rsplit('<section class="wrap', 1)[1]
        assert 'id="install"' in last, f"{safety.path} does not end on the install command"
        assert f"<loc>{safety.url}</loc>" in sitemap and safety.url in llms
    for landing in ("docs/index.html", "docs/fr/index.html"):
        text = (ROOT / landing).read_text(encoding="utf-8")
        hero = text.split('<section class="hero"', 1)[1].split("</section>", 1)[0]
        decide = text.split('<li class="step key">', 1)[1].split("</li>", 1)[0]
        footer = text.rsplit("<footer>", 1)[1]
        for part, said in ((hero, "hero"), (decide, "the step you decide in"), (footer, "footer")):
            assert 'href="safety/"' in part, f"{landing}: the {said} does not lead to /safety/"
    article = next((ROOT / "docs/blog").glob("*/index.html")).read_text(encoding="utf-8")
    assert 'href="/safety/"' in article.rsplit("<footer>", 1)[1]


@case
def the_help_page_asks_a_few_gestures_and_every_page_leads_there() -> None:
    """`/help/`, in both languages: why it matters, then four to six one-minute gestures.

    The same gestures in the same order in both languages (their id is the Umami
    property, and the key the browser keeps), each a button counted by
    `help-gesture`, and nothing sent but that: what is ticked stays in localStorage.
    Every page has *Star* beside *Docs*, and *Help Ponos* in its footer; an article
    leads there under its install block.
    """
    pages = showcase.load_help()
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    ids = [g.id for g in pages["en"].gestures]
    assert ids[0] == "star" and 4 <= len(ids) <= 6
    for lang, help_page in pages.items():
        page = (ROOT / "docs" / help_page.path / "index.html").read_text(encoding="utf-8")
        assert f'<html lang="{lang}">' in page
        assert f'<link rel="canonical" href="{help_page.url}">' in page
        for code in ("en", "fr", "x-default"):
            assert f'hreflang="{code}"' in page, f"{help_page.path} has no hreflang {code}"
        assert [g.id for g in help_page.gestures] == ids
        for gesture in ids:
            assert f'data-umami-event="help-gesture" data-umami-event-gesture="{gesture}"' in page
        assert "localStorage" in page and "PONOS-GESTURES" not in page and "{#" not in page
        assert "fetch(" not in page and "sendBeacon" not in page
        assert f"<loc>{help_page.url}</loc>" in sitemap
    for landing in ("docs/index.html", "docs/fr/index.html"):
        text = (ROOT / landing).read_text(encoding="utf-8")
        nav = text.split('<header class="nav">', 1)[1].split("</header>", 1)[0]
        assert 'class="btn btn-ghost btn-sm nav-star"' in nav and 'data-umami-event="star"' in nav
        assert nav.index("Docs</a>") < nav.index("nav-star"), f"{landing}: Star is beside Docs"
        assert 'href="help/"' in text.rsplit("<footer>", 1)[1], f"{landing}: no footer link"
    article = next((ROOT / "docs/blog").glob("*/index.html")).read_text(encoding="utf-8")
    assert 'data-umami-event="star"' in article
    assert 'href="/help/"' in article.rsplit("<footer>", 1)[1]
    install = article.split('id="install"', 1)[1].split("</section>", 1)[0]
    assert 'href="/help/" data-umami-event="help-open" data-umami-event-place="install"' in install


def _pulls(*pages: list[str]) -> Callable[[int], list[dict[str, Any]]]:
    """A stand-in for the GitHub API: the head branch of each pull request, page by page."""

    def fetch(page: int) -> list[dict[str, Any]]:
        if page > len(pages):
            return []
        return [{"head": {"ref": ref}} for ref in pages[page - 1]]

    return fetch


@case
def a_pull_request_is_ponoss_when_its_branch_starts_with_ticket() -> None:
    fetch = _pulls(["ticket/a", "main-fix", "ticket/b"], ["dependabot/npm/x", "ticket/c"])
    assert showcase.count_pull_requests(fetch) == (3, 5)


@case
def the_proof_is_recounted_and_dated_and_kept_when_github_does_not_answer() -> None:
    known = showcase.Proof(ponos=2, total=3, counted="2026-11-23")
    today = date(2026, 12, 16)
    fresh = showcase.refreshed_proof(known, _pulls(["ticket/a"] * 4 + ["x"]), today)
    assert fresh == showcase.Proof(4, 5, "2026-12-16")
    # Nothing new: the date of the count stays, the landing page is not rewritten.
    assert showcase.refreshed_proof(known, _pulls(["ticket/a", "ticket/b", "x"]), today) == known

    def offline(page: int) -> list[dict[str, Any]]:
        raise urllib.error.URLError("no network")

    def refused(page: int) -> list[dict[str, Any]]:
        raise urllib.error.HTTPError("https://api.github.com", 403, "rate limit", Message(), None)

    for fetch in (offline, refused):
        with contextlib.redirect_stderr(io.StringIO()):
            assert showcase.refreshed_proof(known, fetch, today) == known
    # A truncated answer is not believed: a pull request never leaves GitHub.
    with contextlib.redirect_stderr(io.StringIO()):
        assert showcase.refreshed_proof(known, _pulls(["ticket/a"]), today) == known


@case
def every_place_that_shows_the_proof_takes_it_from_the_build() -> None:
    """The landing pages, their JSON-LD, llms.txt and the README say the count of the build.

    No number is left written by hand: each one sits in an element `data-pr` marks,
    which the build rewrites, and a count the build has never seen would show here.
    """
    proof = showcase.stored_proof()
    other = showcase.Proof(proof.ponos + 1, proof.total + 2, "2030-01-01")
    for path in (source.provided().readme,):
        lang = "fr" if path.parent.name == "fr" else "en"
        page = path.read_text(encoding="utf-8")
        assert page.count('data-pr="ponos"') >= 1 and page.count('data-pr="total"') >= 1
        moved = showcase.proof_page(page, other, lang)
        assert str(proof.total) not in re.findall(r'data-pr="\w+"[^>]*>([^<]*)<', moved)
        for value in (other.ponos, other.total):
            assert f">{value}<" in moved, f"{path.name}: {value}"
        if path.suffix != ".html":
            continue
        assert f'datetime="{other.counted}" data-pr="counted"' in moved
        assert "Counted on" in page or "Compté le" in page
        blocks = re.findall(r'<script type="application/ld\+json">\n(.*?)\n</script>', moved, re.S)
        app = next(json.loads(b) for b in blocks if '"SoftwareApplication"' in b)
        assert app["interactionStatistic"]["userInteractionCount"] == other.ponos
        assert app["interactionStatistic"]["endTime"] == other.counted
        # The whole page outside the marked elements and the JSON-LD stays as it was.
        assert showcase.proof_page(moved, proof, lang) == page
    llms = (ROOT / "docs/llms.txt").read_text(encoding="utf-8")
    assert showcase.llms_proof_block(proof) in llms


@case
def every_language_of_the_home_says_every_sentence_of_the_english_one() -> None:
    """`home/<code>.json` carries each sentence of `home/index.html`, and nothing else.

    The English sentence is the key: one changed in the template is a key the
    other languages lack until they say it, and the build stops on it.
    """
    for code in common.HOME_LANGS:
        missing, unused = showcase.home_gaps(code)
        assert not missing, f"home/{code}.json lacks {missing[:3]}"
        assert not unused, f"home/{code}.json still carries {unused[:3]}"


@case
def a_sentence_added_to_the_home_stops_the_build_until_every_language_says_it() -> None:
    template = showcase.home_template().replace(
        "<h1>{{", "<h1>{{A sentence nobody translated yet.}} {{", 1
    )
    proof = showcase.stored_proof()
    assert "A sentence nobody translated yet." in showcase.home_page("en", proof, template)
    for code in common.HOME_LANGS:
        if code == "en":
            continue
        assert showcase.home_gaps(code, template)[0] == ["A sentence nobody translated yet."]
        try:
            showcase.home_page(code, proof, template)
        except SystemExit as stop:
            assert "A sentence nobody translated yet." in str(stop) and f"home/{code}.json" in str(
                stop
            )
        else:
            raise AssertionError(f"{code}: the page was built without the sentence")


@case
def every_translation_of_the_home_keeps_the_tags_and_links_of_its_sentence() -> None:
    """A link, a `data-pr` number or an emphasis lost in translation is a page that breaks.

    The translation may only add a bare `<span>` — the « (in English) » the
    documentation's heading says in a smaller voice. What goes into an attribute,
    a script string or the JSON-LD stays out of the quotes that would close it.
    """
    tag = re.compile(r"<[^>]+>")
    template = showcase.home_template()
    attribute = set(re.findall(r'="\{\{(?!=)(.*?)\}\}"', template))
    script = set(re.findall(r"'\{\{(?!=)(.*?)\}\}'", template))
    for code in common.HOME_LANGS:
        for key, said in common.home_strings(code).items():
            added = [t for t in tag.findall(said) if t not in ("<span>", "</span>")]
            kept = [t for t in tag.findall(key) if t not in ("<span>", "</span>")]
            assert sorted(added) == sorted(kept), f"{code}: {key[:60]!r} → {said[:60]!r}"
            if key in attribute:
                assert '"' not in said.replace('\\"', ""), f"{code}: {said!r} closes its attribute"
            if key in script:
                assert "'" not in said, f"{code}: {said!r} closes its script string"
            assert ("{total}" in key) == ("{total}" in said), f"{code}: {key!r}"


PRODUCT_PAGES = {
    "index", "board", "tickets", "sessions", "review", "recurrences", "conversations",
    "on-prompt", "cli", "github", "telegram", "slack", "openrouter", "dokploy", "tailscale",
    "mcp", "desktop", "phone",
}  # fmt: skip
GUIDE_PAGES = {
    "index", "first-ticket", "write-a-good-ticket", "configure-a-project", "recurrences",
    "from-your-phone", "several-machines",
}  # fmt: skip


@case
def every_page_of_the_product_site_shows_the_console_and_sits_in_the_sitemap() -> None:
    """`/product/`, `/guides/` and `/help/<question>/`, in both languages, from their Markdown.

    A product page shows what it says — three screens and a film at least, every one
    the console's own on the demo board (`scripts/shoot-product.mjs`), in both themes —
    and ends on the install command; a guide shows at least one picture; a question of
    the help center is a page of its own, `FAQPage` for a search engine. Each page has
    its twin in the other language, its canonical, its `hreflang`, its place in the
    sitemap (with its alternates) and in llms.txt.
    """
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    llms = (ROOT / "docs/llms.txt").read_text(encoding="utf-8")
    sections = {section: showcase.load_section(section) for section in common.SECTIONS}
    assert {p.slug for p in sections["product"]["en"]} == PRODUCT_PAGES
    assert {p.slug for p in sections["guides"]["en"]} == GUIDE_PAGES
    assert len(sections["help"]["en"]) >= 10, "the help center is one question per page"
    for section, pages in sections.items():
        slugs = {lang: {p.slug for p in items} for lang, items in pages.items()}
        assert slugs["en"] == slugs["fr"], f"/{section}/: a page without its twin"
        for lang, items in pages.items():
            for p in items:
                page = (ROOT / "docs" / p.path / "index.html").read_text(encoding="utf-8")
                assert f'<html lang="{lang}">' in page
                assert f'<link rel="canonical" href="{p.url}">' in page
                assert 'property="og:image"' in page, f"{p.path} has no og:image"
                for code in ("en", "fr", "x-default"):
                    assert f'hreflang="{code}"' in page, f"{p.path} has no hreflang {code}"
                assert "{{" not in page and "PONOS-FIGURE" not in page, p.path
                assert f"<loc>{p.url}</loc>" in sitemap and p.url in llms, p.path
                blocks = re.findall(
                    r'<script type="application/ld\+json">\n(.*?)\n</script>', page, re.S
                )
                kinds = {json.loads(block)["@type"] for block in blocks}
                assert "BreadcrumbList" in kinds, p.path
                if section == "help" and p.slug != "index":
                    assert "FAQPage" in kinds, f"{p.path}: a question a search engine reads"
                if p.slug == "index":
                    continue
                shots = common.SHOT.findall(p.body)
                films = common.FILM.findall(p.body)
                if section == "product":
                    assert len(shots) >= 3 and films, f"{p.path}: three screens and a film"
                    assert page.count(common.INSTALL_COMMAND) == 1
                    last = page.rsplit('<section class="wrap', 1)[1]
                    assert 'id="install"' in last, f"{p.path} does not end on the install"
                if section == "guides":
                    assert shots or films, f"{p.path}: a guide shows at least one picture"
                for folder, name, _, _ in shots:
                    for theme in ("light", "dark"):
                        src = common.shot_file(folder, name, lang, theme)
                        assert f'src="{src}"' in page and (ROOT / "docs" / src[1:]).is_file()
                for name, _, _ in films:
                    for theme in ("light", "dark"):
                        stem = common.film_stem(name, lang, theme)
                        assert f'src="{stem}.mp4"' in page, f"{p.path}: {name}"
                        assert (
                            f'src="{stem}.gif"' in page and f'poster="{stem}-poster.webp"' in page
                        )
    assert 'hreflang="fr" href="https://the-ponos.app/fr/product/board/"' in sitemap


@case
def the_product_features_come_first_in_their_groups_each_with_its_own_picture() -> None:
    """`/product/` opens on the features, grouped as the « Product » menu groups them,
    and no two cards show the same picture."""
    pages = showcase.load_section("product")
    for lang, items in pages.items():
        folder = "fr/" if lang == "fr" else ""
        index = (ROOT / f"docs/{folder}product/index.html").read_text(encoding="utf-8")
        titles = [common.SITE_WORDS[lang][f"group_{g}"] for g in common.PRODUCT_GROUPS]
        assert re.findall(r'<h2 id="group-[a-z]+">(.*?)</h2>', index) == titles
        assert re.findall(r'class="nav-col-title" aria-hidden="true">(.*?)<', index) == titles * 2
        assert index.index('class="feature-grid"') < index.index("<video")
        visuals = re.findall(r'<div class="feature-visual[^"]*">(.*?)</div>', index, re.S)
        assert len(visuals) == len(items) - 1 == len(set(visuals))


@case
def every_picture_of_the_product_site_is_light_and_has_its_size() -> None:
    """The pictures are WebP, a film MP4 with a GIF behind it: a page loads none until seen.

    Each `<img>` and `<video>` of a product page says its width and height (no jump
    while it loads), is lazy, and has its alt text; no file of `docs/product/media/`
    weighs more than a page should carry.
    """
    for page in sorted((ROOT / "docs").glob("**/product/**/index.html")):
        text = page.read_text(encoding="utf-8")
        for img in re.findall(r"<img [^>]*>", text):
            if "/product/media/" not in img:
                continue
            for attribute in ("width=", "height=", 'loading="lazy"', 'alt="'):
                assert attribute in img, f"{page.relative_to(ROOT)}: {img} has no {attribute}"
        for video in re.findall(r"<video [^>]*>", text):
            assert "muted" in video and 'preload="none"' in video and "poster=" in video
            assert "width=" in video and "height=" in video
    for media in (ROOT / "docs/product/media").iterdir():
        limit = {".webp": 200_000, ".mp4": 2_500_000, ".gif": 4_000_000}[media.suffix]
        assert media.stat().st_size < limit, f"{media.name} weighs {media.stat().st_size} bytes"


@case
def the_changelog_page_is_the_changelog_with_a_picture_for_what_matters() -> None:
    """`/changelog/` is `CHANGELOG.md`'s released versions, `Unreleased` left out.

    Every version is there, newest first, with its date and its entries; the entries
    `changelog/highlights.json` names carry their picture, in both languages.
    """
    releases = changelog.load_changelog()
    assert releases and all(r.version != "Unreleased" for r in releases)
    highlights = changelog.load_highlights()
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    for lang, path in (("en", "changelog/"), ("fr", "fr/changelog/")):
        page = (ROOT / "docs" / path / "index.html").read_text(encoding="utf-8")
        assert f'<html lang="{lang}">' in page
        assert f"<loc>{common.SITE}/{path}</loc>" in sitemap
        found = [page.find(f'id="v{r.version.replace(".", "-")}"') for r in releases]
        assert -1 not in found and found == sorted(found), "every version, in the file's order"
        media = {h[f"media_{lang}"] for h in highlights}
        for line in media:
            name = re.search(r"\{\{(?:shot product/|film )([a-z0-9-]+)", line)
            assert name and name.group(1) in page, f"{path}: {line}"
        assert "{{" not in page


@case
def every_built_page_has_the_product_menu_and_the_full_footer() -> None:
    """The header's Product / Guides / Resources, and a footer that leads everywhere.

    Every built page — article, comparison, use case, product, guide, question,
    documentation — has the three menus and the footer's columns, signed « A Hermez
    product »; the landing pages, in their five languages, link Product, Guides, the
    help center and the changelog.
    """
    pages = [
        *sorted((ROOT / "docs").glob("**/product/**/index.html")),
        *sorted((ROOT / "docs").glob("**/guides/**/index.html")),
        *sorted((ROOT / "docs").glob("**/changelog/index.html")),
        next((ROOT / "docs/blog").glob("*/index.html")),
        ROOT / "docs/compare/index.html",
        ROOT / "docs/use-cases/code/index.html",
        ROOT / "docs/fr/safety/index.html",
    ]
    for page in pages:
        text = page.read_text(encoding="utf-8")
        name = page.relative_to(ROOT)
        french = "/fr/" in f"/{name}"
        header = text.split("</header>", 1)[0]
        for href in ("product/", "guides/"):
            assert f'href="/{"fr/" if french else ""}{href}"' in header, f"{name}: {href}"
        assert header.count('class="nav-drop"') == 3, f"{name}: Product, Guides, Resources"
        footer = text.rsplit("<footer>", 1)[1]
        assert ("Un produit Hermez" if french else "A Hermez product") in footer, name
        for href in ("product/", "guides/", "help/questions/", "changelog/"):
            assert f'{"fr/" if french else ""}{href}"' in footer, f"{name}: footer {href}"
    for landing in sorted((ROOT / "docs").glob("*index.html")) + sorted(
        (ROOT / "docs").glob("*/index.html")
    ):
        text = landing.read_text(encoding="utf-8")
        if '<header class="nav">' not in text:
            continue
        footer = text.rsplit("<footer>", 1)[1]
        for href in ("product/", "guides/", "help/questions/", "changelog/"):
            assert f'href="{href}"' in footer or f'/{href}"' in footer, f"{landing}: {href}"


@case
def the_robots_file_opens_the_site_to_the_assistants_by_name() -> None:
    """Ponos wants to be read and cited: the AI crawlers are named, none of them refused."""
    robots = (ROOT / "docs/robots.txt").read_text(encoding="utf-8")
    assert "Disallow" not in robots
    for agent in ("GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"):
        assert re.search(rf"^User-agent: {agent}\nAllow: /$", robots, re.M), agent
    assert "Sitemap: https://the-ponos.app/sitemap.xml" in robots


@case
def a_replay_takes_from_the_base_exactly_what_the_site_build_writes_whole() -> None:
    """A page missing from `.ponos.toml` costs a session at each conflict; a file
    written by hand listed there loses the branch's work without a word.
    """
    rules = generated.parse((ROOT / ".ponos.toml").read_text(encoding="utf-8"))
    written = {path.relative_to(ROOT).as_posix() for path in build_blog.outputs()}
    partly = {"README.md", "docs/llms.txt"}
    assert set(rules.rewritten) == partly
    assert not [name for name in written - partly if not rules.covers(name)]
    site = (path.relative_to(ROOT).as_posix() for path in (ROOT / "docs").rglob("*"))
    assert not [
        name
        for name in site
        if (ROOT / name).is_file() and rules.covers(name) != (name in written - partly)
    ]


def _in(repository: Path, *arguments: str) -> str:
    identity = ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false"]
    done = subprocess.run(
        ["git", *identity, *arguments], cwd=repository, capture_output=True, text=True, check=True
    )
    return done.stdout


def _replayed(repository: Path) -> bool:
    """The branch replayed on `main` as the runner does it, on a machine without an identity too."""
    environment = git_module.identity(repository)
    return git_module.git(["rebase", "main"], repository, environment=environment).ok


def _site_build(repository: Path) -> None:
    subprocess.run(
        [sys.executable, "scripts/build_blog.py", "--offline"],
        cwd=repository,
        capture_output=True,
        check=True,
    )


def _entry(repository: Path, line: str) -> None:
    """A changelog line in the latest release, the one /changelog/ shows, with the site built."""
    notes = repository / "CHANGELOG.md"
    text = notes.read_text(encoding="utf-8")
    released = re.search(r"^## \[\d.*\n", text, flags=re.M)
    assert released
    end = released.end()
    notes.write_text(f"{text[:end]}\n### Added\n\n- {line}\n{text[end:]}", encoding="utf-8")
    _site_build(repository)
    _in(repository, "commit", "-q", "-a", "-m", line)


def _site_copy(folder: Path) -> Path:
    """The repository's own site, sources and pages, committed in a repository of its own."""
    repository = folder / "site"
    listed = subprocess.run(
        ["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout
    given = source.provided()
    named = {*given.files, *(path.relative_to(ROOT).as_posix() for path in given.tokens)}
    for name in filter(None, listed.split("\0")):
        if name in named or not name.startswith(("frontend/", "src/", "tests/")):
            (repository / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, repository / name)
    # The repository's rules, without the steps of the console's bundle: no npm here.
    rules = repository / ".ponos.toml"
    text = rules.read_text(encoding="utf-8")
    build = f'build = "{sys.executable} scripts/build_blog.py --offline"'
    rules.write_text(re.sub(r"^build = .*$", lambda _: build, text, flags=re.M), encoding="utf-8")
    _in(repository, "init", "-q", "-b", "main")
    _in(repository, "add", "-A")
    _in(repository, "commit", "-q", "-m", "site")
    return repository


@case
def a_replay_settles_the_site_pages_and_stops_on_a_file_written_by_hand() -> None:
    with tempfile.TemporaryDirectory() as folder:
        repository = _site_copy(Path(folder))
        _in(repository, "checkout", "-q", "-b", "ticket")
        _entry(repository, "From the ticket.")
        _in(repository, "checkout", "-q", "main")
        _entry(repository, "From the base.")
        _in(repository, "checkout", "-q", "ticket")

        assert not _replayed(repository)
        stuck = git_module.conflicted(repository)
        assert "docs/changelog/index.html" in stuck, stuck
        assert generated.settle(repository, "main") == ""

        assert not git_module.rebasing(repository), git_module.conflicted(repository)
        page = (repository / "docs/changelog/index.html").read_text(encoding="utf-8")
        assert "From the ticket." in page and "From the base." in page
        assert not _in(repository, "status", "--porcelain")
        check = subprocess.run(
            [sys.executable, "scripts/build_blog.py", "--check"],
            cwd=repository,
            capture_output=True,
            text=True,
            check=False,
        )
        assert check.returncode == 0, check.stderr

        # A stylesheet of the site is written by hand: the replay stops on it.
        for branch, rule in (("ticket", "a{}"), ("main", "b{}")):
            _in(repository, "checkout", "-q", branch)
            (repository / "docs/blog/blog.css").write_text(rule + "\n", encoding="utf-8")
            _in(repository, "commit", "-q", "-a", "-m", rule)
        _in(repository, "checkout", "-q", "ticket")
        assert not _replayed(repository)
        assert generated.settle(repository, "main") == ""
        assert git_module.rebasing(repository)
        assert git_module.conflicted(repository) == ["docs/blog/blog.css"]
