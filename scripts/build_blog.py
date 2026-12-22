#!/usr/bin/env python3
"""Le site entier, des fichiers Markdown aux pages que GitHub Pages sert.

    python3 scripts/build_blog.py          écrit docs/ : la vitrine (accueil, blog, comparatifs, cas d'usage, produit, guides, aide, sécurité, pages légales), docs/docs/ (depuis guide/), le changelog, sitemap.xml, les blocs de llms.txt, ce que Ponos fournit tel quel (`site.toml` : mascotte, jetons), et le compte des pull requests de Ponos (accueil, README, llms.txt)
    python3 scripts/build_blog.py --offline  le même build sans l'API GitHub : le compte commité est gardé (un rejeu, `.ponos.toml`)
    python3 scripts/build_blog.py --check  ne touche à rien, échoue si ce qui est commité n'est plus ce que les sources donnent

    PONOS_SOURCE=<clone>  prend la documentation, le changelog, la mascotte et les jetons
                          dans ce clone de Ponos plutôt que dans ce dépôt

Ce script n'est que l'assemblage. Le générateur est `scripts/website/` : la vitrine
(`showcase.py`), la documentation (`documentation.py`) et le journal des nouveautés
(`changelog.py`), chacun sur `common.py`, et `source.py`, la seule porte vers Ponos.

Pourquoi un build commité plutôt qu'une étape du workflow : GitHub Pages sert
`docs/` tel quel, sans workflow, et le site entier doit rester lisible sans
outil — comme `src/ponos/web/static/`, la sortie vit dans le dépôt et un test
(`tests/test_blog.py`) refuse qu'elle ait pris du retard sur les sources.

Les sources sont à la racine (`blog/content/<lang>/<slug>.md`), pas sous
`docs/` : tout ce qui est sous `docs/` est servi, et un test y refuse le
Markdown. Un article est donc un fichier à ajouter, puis ce script à lancer ;
aucun code à toucher.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

from website import changelog, documentation, showcase
from website.common import DOCS, LANGS, _prefix
from website.source import PONOS, ROOT, copies, provided, published_tokens


def sitemap(entries: list[str]) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(entries)
        + "\n</urlset>\n"
    )


def _replace_block(text: str, start: str, end: str, block: str) -> str:
    if start in text:
        return re.sub(re.escape(start) + r".*?" + re.escape(end), lambda _: block, text, flags=re.S)
    return text.rstrip("\n") + "\n\n" + block + "\n"


def llms(blocks: list[tuple[str, str, str]]) -> str:
    text = (DOCS / "llms.txt").read_text(encoding="utf-8")
    for start, end, block in blocks:
        text = _replace_block(text, start, end, block)
    return text


def outputs(proof: showcase.Proof | None = None) -> dict[Path, bytes]:
    """Chaque fichier que le build écrit, et ce qu'il y met."""
    proof = proof or showcase.stored_proof()
    front = showcase.load_showcase()
    guide = documentation.load_guide()
    files = {
        **front.pages(proof),
        **documentation.documentation_pages(guide),
        **changelog.changelog_pages(),
        DOCS / "sitemap.xml": sitemap(
            [
                *front.sitemap(),
                *changelog.changelog_sitemap(),
                *documentation.documentation_sitemap(guide),
            ]
        ),
        DOCS / "llms.txt": llms([*front.llms(proof), documentation.llms_docs(guide)]),
        DOCS / "tokens.css": published_tokens(),
        showcase.PULL_REQUESTS: proof.text(),
    }
    if PONOS == ROOT:  # le README d'un clone n'est pas au site : seul Ponos y écrit
        readme = provided().readme
        files[readme] = showcase.proof_page(readme.read_text(encoding="utf-8"), proof, "en")
    return {**{path: text.encode() for path, text in files.items()}, **copies(DOCS)}


def stale_pages(files: dict[Path, bytes]) -> list[Path]:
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
    files = outputs(
        None if args.check or args.offline else showcase.refreshed_proof(showcase.stored_proof())
    )
    stale = stale_pages(files)
    behind = [p for p, content in files.items() if not p.exists() or p.read_bytes() != content]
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
        path.write_bytes(files[path])
        print(f"écrit : {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
