"""The command line of the Python, asked what this one is compared with.

One JSON document on the standard input, one on the standard output. Nothing here runs a
command: the tests of each command do, with the real `python3 -m ponos`.
"""

import argparse
import contextlib
import io
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "src"))

from ponos.__main__ import build_parser, subcommands


def helps(widths: list[int]) -> dict[str, str]:
    """The help of every command and sub-command, at each width: `80 vault set`."""
    found: dict[str, str] = {}

    def look(parser: argparse.ArgumentParser, name: str) -> None:
        found[name] = parser.format_help()
        for action in parser._actions:
            if isinstance(action, argparse._SubParsersAction):
                for verb, under in action.choices.items():
                    look(under, f"{name} {verb}")

    for width in widths:
        os.environ["COLUMNS"] = str(width)
        look(build_parser(), str(width))
    return found


def parsed(lines: list[list[str]]) -> list[dict[str, object]]:
    """What each line is read as, or how it is refused."""
    os.environ["COLUMNS"] = "80"
    answers: list[dict[str, object]] = []
    for line in lines:
        said, refused = io.StringIO(), io.StringIO()
        try:
            with contextlib.redirect_stdout(said), contextlib.redirect_stderr(refused):
                read = vars(build_parser().parse_args(line))
        except SystemExit as ended:
            answers.append({"code": ended.code or 0, "text": refused.getvalue() or said.getvalue()})
            continue
        read.pop("function", None)
        answers.append({"read": read})
    return answers


ANSWERS = {"helps": helps, "parsed": parsed, "verbs": lambda _: list(subcommands())}

if __name__ == "__main__":
    json.dump(ANSWERS[sys.argv[1]](json.load(sys.stdin)), sys.stdout)
