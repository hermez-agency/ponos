"""The site's home on a phone, measured in a browser rather than read in its CSS.

What a thumb meets cannot be read off the stylesheet: a link's height is its
line-height, its padding and its font together, and a rule further down wins.
So the two homes are opened in Playwright's Chromium at 375 × 812 — the
audit's phone — and every link and button there is measured where it lands:
44 × 44 at least, 8 pixels from the next one, nothing wider than the screen,
and no text that is read under 14 pixels.

A link inside a sentence is not a target of its own (WCAG 2.5.8 exempts it
too): its height is the line's, and the sentence is what the eye follows.
Everything else — the nav, the menu, the buttons, the lists of links, the
footer — is measured. The cases need the `browser` extra and its Chromium,
which the CI's quality job installs; elsewhere they say why they are skipped.
Nothing leaves the machine: the page is served from `docs/` on a loopback
port, and every request elsewhere — the font, Umami — is refused.
"""

from __future__ import annotations

import functools
import http.server
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from support import ROOT, Skip, case

WIDTH, HEIGHT = 375, 812
TARGET = 44
GAP = 8
TEXT = 14

# What is not text to read, though it is written: the fake window's address
# bar around the filmed console, and what is hidden from a screen reader as
# decoration (the robot's states under the film, the "Works with" label that
# the list's own name says).
NOT_READ = ".window-bar, [aria-hidden='true']"

MEASURE = """
([scope, notRead, TARGET, GAP, TEXT]) => {
  const W = document.documentElement.clientWidth;
  const root = document.querySelector(scope);
  const name = (el) => {
    const text = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\\s+/g, ' ');
    return `${el.tagName.toLowerCase()} "${text.slice(0, 40)}"`;
  };
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    // A closed <details> keeps its content laid out, but skipped: not shown.
    return el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  };
  // A link in a sentence: its block holds words of its own, outside any link.
  const inSentence = (el) => {
    if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return false;
    let block = el.parentElement;
    while (block && getComputedStyle(block).display === 'inline') block = block.parentElement;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (t.textContent.trim() && !t.parentElement.closest('a, button')) return true;
    }
    return false;
  };
  const targets = [...root.querySelectorAll('a[href], button, summary, input, select, textarea, [role="tab"]')]
    .filter((el) => shown(el) && !inSentence(el));
  const boxes = targets.map((el) => [el, el.getBoundingClientRect()]);
  const small = boxes
    .filter(([, r]) => r.width < TARGET - 0.5 || r.height < TARGET - 0.5)
    .map(([el, r]) => `${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  const close = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, ra] = boxes[i], [b, rb] = boxes[j];
      if (a.contains(b) || b.contains(a)) continue;
      const dx = Math.max(0, rb.left - ra.right, ra.left - rb.right);
      const dy = Math.max(0, rb.top - ra.bottom, ra.top - rb.bottom);
      const gap = Math.max(dx, dy);
      if (gap < GAP - 0.5) close.push(`${name(a)} / ${name(b)} ${gap.toFixed(1)} px`);
    }
  }
  // Wider than the screen: an element that reaches past it, with no box of
  // its own between it and the page to clip or scroll it.
  const wide = [];
  if (document.documentElement.scrollWidth > W) wide.push(`the page, ${document.documentElement.scrollWidth} px`);
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= W + 0.5 && r.left >= -0.5) continue;
    let held = false;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).overflowX !== 'visible') { held = true; break; }
    }
    if (!held) wide.push(`${name(el)} ${Math.round(r.left)}→${Math.round(r.right)}`);
  }
  const tiny = new Set();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const el = t.parentElement;
    if (!t.textContent.trim() || el.closest(notRead) || el.closest('script, style, .sr-only') || !shown(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < TEXT - 0.25) tiny.add(`${name(el)} ${size} px`);
  }
  return { targets: targets.length, small, close, wide, tiny: [...tiny] };
}
"""


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass


class _Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request: Any, client_address: Any) -> None:
        pass  # a film the browser stops fetching halfway: not the page's fault


@contextmanager
def _served() -> Iterator[str]:
    """`docs/` on a loopback port, as Pages serves it."""
    handler = functools.partial(_Quiet, directory=str(ROOT / "docs"))
    server = _Server(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def measure(path: str) -> dict[str, dict[str, Any]]:
    """What the phone meets on `path`: the page, every answer of the FAQ open, then the menu."""
    from ponos import browser

    if why := browser.missing():
        raise Skip(f"no browser to measure the site in: {why}")
    from playwright.sync_api import Route, sync_playwright

    def local_only(route: Route) -> None:
        if route.request.url.startswith(origin):
            route.continue_()
        else:
            route.abort()

    with _served() as origin, sync_playwright() as playwright:
        chromium = playwright.chromium.launch()
        try:
            page = chromium.new_page(
                viewport={"width": WIDTH, "height": HEIGHT},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
            )
            page.route("**/*", local_only)
            page.add_init_script("try { localStorage.setItem('ponos-lang', 'en') } catch (e) {}")
            page.goto(f"{origin}/{path}", wait_until="load")
            page.evaluate(
                "document.querySelectorAll('details:not(#nav-menu)').forEach((d) => { d.open = true })"
            )
            found = {"page": page.evaluate(MEASURE, ["body", NOT_READ, TARGET, GAP, TEXT])}
            page.evaluate("window.scrollTo(0, 0)")
            page.click("#nav-menu-button")
            page.wait_for_selector("#nav-menu-panel", state="visible")
            found["menu"] = page.evaluate(MEASURE, ["header.nav", NOT_READ, TARGET, GAP, TEXT])
            return found
        finally:
            chromium.close()


def _assert_fits(path: str) -> None:
    found = measure(path)
    for where, seen in found.items():
        assert seen["targets"], f"{path}, {where}: no target measured"
        for kind, what in (
            ("small", f"under {TARGET} × {TARGET} px"),
            ("close", f"closer than {GAP} px"),
            ("wide", "wider than the screen"),
            ("tiny", f"text under {TEXT} px"),
        ):
            assert not seen[kind], f"{path}, {where}, {what}:\n  " + "\n  ".join(seen[kind])


@case
def the_english_home_fits_a_thumb_on_a_phone() -> None:
    _assert_fits("index.html")


@case
def the_french_home_fits_a_thumb_on_a_phone() -> None:
    _assert_fits("fr/index.html")


@case
def the_german_home_fits_a_thumb_on_a_phone() -> None:
    _assert_fits("de/index.html")


@case
def the_spanish_home_fits_a_thumb_on_a_phone() -> None:
    _assert_fits("es/index.html")


@case
def the_brazilian_home_fits_a_thumb_on_a_phone() -> None:
    _assert_fits("pt-br/index.html")


OVERFLOW = """
() => {
  const row = document.querySelector('header.nav .nav-in');
  const out = [...row.querySelectorAll('a, button, summary')]
    .filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > row.getBoundingClientRect().right + 0.5)
    .map((el) => el.textContent.trim() || el.getAttribute('aria-label'));
  if (row.scrollWidth > row.clientWidth) out.push(`the row, ${row.scrollWidth} px in ${row.clientWidth}`);
  return out;
}
"""


@case
def the_menu_never_reaches_past_the_screen() -> None:
    """The header of every landing, and of an inner page, from the phone to the wide screen,
    in both themes: it folds into its button before a row runs out of room."""
    from ponos import browser

    if why := browser.missing():
        raise Skip(f"no browser to measure the site in: {why}")
    from playwright.sync_api import sync_playwright

    pages = ["", "fr/", "de/", "es/", "pt-br/", "compare/", "fr/compare/"]
    found: list[str] = []
    with _served() as origin, sync_playwright() as playwright:
        chromium = playwright.chromium.launch()
        try:
            for theme in ("light", "dark"):
                context = chromium.new_context()
                context.route(
                    "**/*",
                    lambda route: (
                        route.continue_() if route.request.url.startswith(origin) else route.abort()
                    ),
                )
                context.add_init_script(
                    f"try {{ localStorage.setItem('ponos-theme', '{theme}');"
                    " localStorage.setItem('ponos-lang', 'en') } catch (e) {}"
                )
                page = context.new_page()
                for path in pages:
                    page.goto(f"{origin}/{path}", wait_until="load")
                    for width in (320, 375, 1001, 1024, 1280, 1440, 1920):
                        page.set_viewport_size({"width": width, "height": HEIGHT})
                        if past := page.evaluate(OVERFLOW):
                            found.append(f"/{path} at {width}, {theme}: {past}")
                context.close()
        finally:
            chromium.close()
    assert not found, "\n".join(found)


def landing_for(languages: list[str], kept: str | None = None) -> str:
    """Where `/` leaves a browser that asks for `languages` — or whose visitor chose `kept`."""
    from ponos import browser

    if why := browser.missing():
        raise Skip(f"no browser to open the site in: {why}")
    from playwright.sync_api import sync_playwright

    with _served() as origin, sync_playwright() as playwright:
        chromium = playwright.chromium.launch(args=[f"--lang={languages[0]}"])
        try:
            context = chromium.new_context(
                locale=languages[0], extra_http_headers={"Accept-Language": ",".join(languages)}
            )
            page = context.new_page()
            page.route(
                "**/*",
                lambda route: (
                    route.continue_() if route.request.url.startswith(origin) else route.abort()
                ),
            )
            page.add_init_script(
                f"Object.defineProperty(navigator, 'languages', {{ get: () => {languages!r} }})"
            )
            if kept:
                page.add_init_script(
                    f"try {{ localStorage.setItem('ponos-lang', '{kept}') }} catch (e) {{}}"
                )
            page.goto(f"{origin}/", wait_until="load")
            page.wait_for_load_state("load")
            return page.url[len(origin) :]
        finally:
            chromium.close()


@case
def the_root_sends_each_browser_to_its_language_and_keeps_the_visitors_choice() -> None:
    """A German browser lands on /de/, a Portuguese one — from Portugal too — on /pt-br/.

    An English one, or one in a language the site does not speak, stays on `/`;
    and a language picked in the menu wins over the browser's.
    """
    assert landing_for(["de-AT", "en"]) == "/de/"
    assert landing_for(["pt-PT"]) == "/pt-br/"
    assert landing_for(["pt-BR", "en"]) == "/pt-br/"
    assert landing_for(["es-MX"]) == "/es/"
    assert landing_for(["en-GB", "de"]) == "/"
    assert landing_for(["ja", "it"]) == "/"
    assert landing_for(["de"], kept="pt-BR") == "/pt-br/"
    assert landing_for(["de"], kept="en") == "/"
