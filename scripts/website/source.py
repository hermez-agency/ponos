"""Ce que Ponos fournit à son site, lu dans `site.toml` et nulle part ailleurs.

Le site va vivre dans un autre dépôt, et construire ses pages depuis un clone de Ponos.
Un chemin de Ponos écrit dans le générateur serait alors un accord entre deux dépôts que
rien ne dit : un fichier déplacé ici casserait le site là-bas. `site.toml` est cet accord,
du côté de Ponos, qui peut donc ranger ses fichiers comme il veut tant qu'il le tient.

`PONOS_SOURCE` dit où est le clone. Sans elle, c'est ce dépôt-ci, où les deux vivent encore.
"""

from __future__ import annotations

import os
import re
import tomllib
from dataclasses import dataclass
from functools import cache
from pathlib import Path

# Le site : ses sources à la racine, ses pages sous docs/.
ROOT = Path(__file__).resolve().parents[2]
# Le clone de Ponos.
PONOS = Path(os.environ.get("PONOS_SOURCE") or ROOT).resolve()
MANIFEST = PONOS / "site.toml"


@dataclass(frozen=True)
class Provided:
    guide: Path
    contributing: Path
    readme: Path
    changelog: Path
    highlights: Path
    tokens: tuple[Path, ...]
    files: dict[str, str]  # le chemin dans Ponos -> le chemin sur le site, fichier par fichier


@cache
def provided() -> Provided:
    """Ce que `site.toml` nomme, chaque chemin vérifié : un clone incomplet arrête le build."""
    if not MANIFEST.is_file():
        raise SystemExit(f"{MANIFEST} : introuvable — PONOS_SOURCE nomme un clone de Ponos")
    data = tomllib.loads(MANIFEST.read_text(encoding="utf-8"))

    def at(name: str) -> Path:
        path = PONOS / name
        if not path.exists():
            raise SystemExit(f"{MANIFEST} : {name} n'existe pas dans ce clone de Ponos")
        return path

    files: dict[str, str] = {}
    try:
        for name, target in data["files"].items():
            source = at(name)
            if source.is_dir():
                for path in sorted(p for p in source.rglob("*") if p.is_file()):
                    inner = path.relative_to(source).as_posix()
                    # Un fichier nommé à part garde l'adresse qui lui est donnée.
                    files.setdefault(f"{name}/{inner}", f"{target}/{inner}")
            else:
                files[name] = target
        return Provided(
            guide=at(data["documentation"]["guide"]),
            contributing=at(data["documentation"]["contributing"]),
            readme=at(data["documentation"]["readme"]),
            changelog=at(data["changelog"]["notes"]),
            highlights=at(data["changelog"]["highlights"]),
            tokens=tuple(at(name) for name in data["tokens"]["files"]),
            files=files,
        )
    except KeyError as missing:
        raise SystemExit(f"{MANIFEST} : il manque {missing}") from None


def published_tokens() -> str:
    """`docs/tokens.css` : le thème de Brand Assets puis ce que Ponos en construit, en un fichier.

    Les `@import` de paquets npm (ses polices) n'y sont pas : le site n'a pas de
    `node_modules` où les prendre, et charge ses polices lui-même. `publishedTokens`, dans
    `frontend/vite.config.ts`, écrit la même chose à chaque build de la console.
    """
    lines = "\n".join(p.read_text(encoding="utf-8") for p in provided().tokens).split("\n")
    return "\n".join(line for line in lines if not re.match(r'@import "[^.]', line)).lstrip()


def copies(site: Path) -> dict[Path, bytes]:
    """Les fichiers de Ponos que le site sert tels quels, à leur place sous `site`.

    Ceux qui y sont déjà — des captures encore rangées dans `docs/` — ne sont pas à copier.
    """
    return {
        site / target: (PONOS / name).read_bytes()
        for name, target in provided().files.items()
        if PONOS / name != site / target
    }
