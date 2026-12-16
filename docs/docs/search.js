/* La recherche de la documentation : sans service, sans index à construire à la main.
 *
 * Chaque page de /docs/ a son search.json à côté d'elle, écrit par scripts/build_blog.py
 * depuis guide/ : ses titres et le texte qui suit chacun. Rien n'est chargé avant le
 * premier mot tapé ; ensuite, toutes les pages du menu, une fois. Un résultat est une
 * section dont le titre ou le texte contient chaque mot cherché, les titres d'abord. */
(function () {
  var input = document.getElementById('docs-search');
  var list = document.getElementById('docs-results');
  if (!input || !list) return;
  var loading = null;

  function load() {
    if (!loading) {
      var pages = Array.prototype.map.call(
        document.querySelectorAll('.docs-pages > li > a'),
        function (a) { return a.getAttribute('href'); }
      );
      loading = Promise.all(pages.map(function (url) {
        return fetch(url + 'search.json').then(function (r) { return r.ok ? r.json() : null; }, function () { return null; });
      })).then(function (found) { return found.filter(Boolean); });
    }
    return loading;
  }

  function fold(text) {
    return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function snippet(text, word) {
    var at = fold(text).indexOf(word);
    if (at < 0) return text.slice(0, 120);
    var start = Math.max(0, at - 40);
    return (start ? '…' : '') + text.slice(start, start + 140) + (start + 140 < text.length ? '…' : '');
  }

  function show(pages, query) {
    var words = fold(query).split(/\s+/).filter(Boolean);
    list.textContent = '';
    if (!words.length) { list.hidden = true; return; }
    var hits = [];
    pages.forEach(function (page) {
      page.sections.forEach(function (section) {
        var heading = fold(section.h), text = fold(section.t);
        var all = words.every(function (w) { return heading.indexOf(w) >= 0 || text.indexOf(w) >= 0; });
        if (!all) return;
        var score = words.filter(function (w) { return heading.indexOf(w) >= 0; }).length;
        hits.push({ page: page, section: section, score: score });
      });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    hits.slice(0, 12).forEach(function (hit) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = hit.page.url + (hit.section.a ? '#' + hit.section.a : '');
      var b = document.createElement('b');
      b.textContent = hit.section.h;
      var small = document.createElement('small');
      small.textContent = hit.page.title + ' — ' + snippet(hit.section.t, words[0]);
      a.appendChild(b);
      a.appendChild(small);
      li.appendChild(a);
      list.appendChild(li);
    });
    if (!hits.length) {
      var none = document.createElement('li');
      none.className = 'empty';
      none.textContent = 'Nothing found.';
      list.appendChild(none);
    }
    list.hidden = false;
  }

  input.addEventListener('input', function () {
    var query = input.value;
    load().then(function (pages) { if (input.value === query) show(pages, query); });
  });
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      var first = list.querySelector('a');
      if (first) window.location.href = first.href;
    } else if (event.key === 'Escape') {
      input.value = '';
      show([], '');
    }
  });
})();
