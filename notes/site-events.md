# The site's Umami events

The site (`docs/`, at the-ponos.app) counts its visits with Umami
(`umami.cardona.digital/nx.js`, website `a3af4ed4-…`, only on the `the-ponos.app`
domain) and, on top of them, the events below — on the landing page, its French
twin, every page of the blog, every comparison (`/compare/`), every use case (`/use-cases/`), the safety page (`/safety/`) and the help page (`/help/`), in both languages, and on the Ponos Chat page (`/chat/`). They are sent by
`docs/events.js`, but for `see-in-action`, `star`, `help-open`, `help-gesture` and `community`, written on their link or button, and `newsletter-signup` and `chat-waitlist-signup`, sent by `docs/newsletter.js`, which sends the forms.

A name is never renamed: a renamed event is a series that stops in Umami and a
new one that starts at zero. A new event is added here and in `docs/events.js`
together — `tests/test_release.py` refuses one without the other.

No cookie and nothing personal: Umami sets none, and every property is the
site's own words — a section, a question's id, the address of a link.

| Event | When | Properties |
| --- | --- | --- |
| `copy-install` | *Copy* beside the install command, or the hero's *Copy the install command* — on a comparison, a use case, the safety page or an article, the block it ends on | `place`: `hero` or `install` |
| `copy-mcp` | *Copy* on a `claude mcp add` command (none on the site since the landing page dropped its integrations section) | `place`: the section |
| `copy-code` | *Copy* on any other code block | `place`: the section, or `faq` |
| `film-play` | the console's film played by hand (the play button, or the toggle while paused) | `at`: the second it was at |
| `film-pause` | the console's film paused by hand | `at`: the second it was at |
| `see-in-action` | *See it in action* / *Le voir en action* — the hero's, or the one in the install block under an article (it leads to the landing page's film) | `place`: `hero` or `install` |
| `language-switch` | a link to the page in the other language | `to`: `en` or `fr`; `place`: `header`, `footer` |
| `theme-switch` | the light/dark button | `to`: `dark` or `light`; `place`: `header` |
| `faq-open` | a question of the FAQ opened — the landing page's, or a comparison's or a use case's | `question`: its id (`stuck`, `pricing`, `on-windows`, `remote-access`; on a comparison or a use case, the question's slug) |
| `outbound` | any link off the site | `destination`; `url`; `place`: `hero`, a section's id, `faq`, `header`, `footer`, `article`, `crumbs` |
| `blog-end-link` | a link in the last section of an article (its « Try it ») | `destination` (`site` for a page of the site); `url` |
| `blog-read-also` | one of the *Read also* cards under an article | `url`: the article it opens |
| `star` | *Star*, beside *Docs* in the header of every page (it leads to the repository; no `outbound` for it) | `place`: `header`, or `menu` in the menu of a home page on a phone |
| `help-open` | a link to the help page (`/help/`, `/fr/help/`): the footer's *Help Ponos*, or the line under an article's install block | `place`: `footer` or `install` |
| `help-gesture` | the button of a gesture on the help page — the click is the gesture, and ticks it in the browser (`ponos-help` in localStorage, never sent) | `gesture`: `star`, `linkedin`, `x`, `share`, `issue` or `pull-request` |
| `community` | a link to GitHub Discussions, the community's space: *Community* in the header of every page (beside *Star*), in the menu of a home page on a phone, in the footer, and in the newsletter's block (it leads off the site; no `outbound` for it) | `place`: `header`, `menu`, `footer` or `newsletter` |
| `newsletter-signup` | the newsletter's form sent — at the bottom of a home page, or under an article — once Brevo has answered; never the address | `place`: `home` or `article`; `result`: `ok` (Brevo took it, the confirmation email is on its way) or `error` |
| `chat-waitlist-signup` | the waiting list of Ponos Chat sent (`/chat/`, `/fr/chat/`), once Brevo has answered; never the address, nor the answer to « Do you already use Ponos? » | `result`: `ok` or `error` |

`destination` groups the links: `github-repo` (the repository),
`github-docs` (the README, the guide, CONTRIBUTING), `github-pr` (the pull
requests), `github-issues`, `github-file` (any other file of the repository:
the changelog, `install.sh`), `github` (anything else on GitHub), `dokploy`
(dokploy.com and its template catalogue), `hermez` (hermez.dev) — otherwise the
host, `tailscale.com` or `claude.com`. `url` is the address without its query
string, a page of the site by its path.

Automatic plays — the film starting when it scrolls into view, stopping when it
leaves — are not events: only a hand on the film is.

To check them without sending anything to the real Umami: serve `docs/` under
the `the-ponos.app` name and answer the tracker's `POST /api/nx` locally — a
Playwright `page.route` on both does it — then read each payload's `name` and
`data`. Live, they are under *Events* of the website in Umami.
