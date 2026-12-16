/* What the site counts beyond the visit: the gestures that say whether a
   change to it works — the install command copied, the film played, a click
   out to GitHub. Every name is listed, with its properties, in
   notes/site-events.md, and a test holds the two together: a name renamed
   here is a series that stops in Umami, so a name is never renamed.

   One file for the landing page, its French twin, every page of the blog,
   every comparison and every use case, none of which has a build. Links are marked rather than listened to: Umami
   (nx.js) reads `data-umami-event` at the click and holds a link that leaves
   the page until the event is sent. The rest — a copy, the film, the theme, a
   question of the FAQ — is a button, sent by `umami.track`. Listened to in the
   capture phase, before the page acts, so the state read is the one clicked.

   Nothing personal: Umami sets no cookie, and a property is only ever the
   site's own words — a section, a question's id, the address of a link. */
(function () {
  'use strict';

  function track(name, data) {
    if (window.umami && typeof window.umami.track === 'function') window.umami.track(name, data);
  }

  function mark(link, name, data) {
    link.setAttribute('data-umami-event', name);
    Object.keys(data).forEach(function (key) {
      link.setAttribute('data-umami-event-' + key, data[key]);
    });
  }

  /* Where on the page: the hero, a section by its id, the FAQ, the header, the
     footer — on the blog, the article or the cards under it. */
  function place(node) {
    if (node.closest('#faq')) return 'faq';
    var spot = node.closest('header.nav, footer:not(.article-foot), section[id], section.more, article, .crumbs');
    if (!spot) return 'page';
    if (spot.matches('header.nav')) return 'header';
    if (spot.matches('footer')) return 'footer';
    if (spot.classList.contains('hero')) return 'hero';
    if (spot.classList.contains('more')) return 'read-also';
    if (spot.matches('article')) return 'article';
    if (spot.classList.contains('crumbs')) return 'crumbs';
    return spot.id;
  }

  /* Where a link leads, in a word a report can group by: the repository, its
     documentation, its pull requests, Dokploy, Hermez — or the host. */
  function destination(url) {
    var host = url.hostname.replace(/^www\./, '');
    if (host === 'github.com') {
      var repo = url.pathname.match(/^\/hermez-agency\/ponos(?:\/(.*))?$/);
      if (!repo) return 'github';
      var rest = repo[1] || '';
      if (rest === '') return url.hash === '#readme' ? 'github-docs' : 'github-repo';
      if (/^pulls?(\/|$)/.test(rest)) return 'github-pr';
      if (/^issues(\/|$)/.test(rest)) return 'github-issues';
      if (/^blob\/[^/]+\/(guide\/|README\.md|CONTRIBUTING\.md|DEPLOY\.md)/.test(rest)) return 'github-docs';
      return 'github-file';
    }
    if (host === 'dokploy.com' || /\.dokploy\.com$/.test(host)) return 'dokploy';
    if (host === 'hermez.dev' || /\.hermez\.dev$/.test(host)) return 'hermez';
    return host;
  }

  function own(url) {
    return url.host === location.host || url.hostname === 'the-ponos.app';
  }

  /* The end of an article: what follows its last heading, the « Try it » that
     every article closes on. */
  function atTheEnd(link) {
    var article = link.closest('article.prose');
    if (!article) return false;
    var headings = article.querySelectorAll('h2');
    if (!headings.length) return false;
    var last = headings[headings.length - 1];
    return !!(last.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      !link.closest('.article-foot');
  }

  Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (link) {
    if (link.hasAttribute('data-umami-event')) return;
    var url;
    try { url = new URL(link.href); } catch (error) { return; }
    if (!/^https?:$/.test(url.protocol)) return;
    var address = own(url) ? url.pathname + url.hash : url.origin + url.pathname + url.hash;
    if (link.hasAttribute('hreflang')) {
      mark(link, 'language-switch', { to: link.getAttribute('hreflang'), place: place(link) });
    } else if (atTheEnd(link)) {
      mark(link, 'blog-end-link', { destination: own(url) ? 'site' : destination(url), url: address });
    } else if (link.matches('section.more a.card')) {
      mark(link, 'blog-read-also', { url: address });
    } else if (!own(url)) {
      mark(link, 'outbound', { destination: destination(url), url: address, place: place(link) });
    }
  });

  var root = document.documentElement;

  document.addEventListener('click', function (event) {
    var target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    var button = target.closest('button, summary');
    if (!button) return;

    if (button.matches('.install button, #copy-install')) {
      track('copy-install', { place: place(button) });
    } else if (button.matches('.copy-pre')) {
      var code = button.closest('pre').textContent;
      if (code.indexOf('claude mcp add') !== -1) track('copy-mcp', { place: place(button) });
      else track('copy-code', { place: place(button) });
    } else if (button.matches('#theme-toggle')) {
      track('theme-switch', { to: root.classList.contains('dark') ? 'light' : 'dark', place: place(button) });
    } else if (button.matches('#loop-film [data-toggle], #loop-film [data-play]')) {
      var film = document.querySelector('#loop-film video');
      var at = String(Math.round(film.currentTime));
      if (button.hasAttribute('data-play') || film.paused) track('film-play', { at: at });
      else track('film-pause', { at: at });
    } else if (button.matches('#faq summary')) {
      var question = button.closest('details');
      if (!question.open) track('faq-open', { question: question.id });
    }
  }, true);
})();
