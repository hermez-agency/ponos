/* The newsletter's field, at the bottom of the home pages and under every
   article: for whoever is not ready to install yet. The list lives at Brevo,
   one form per language, in double opt-in — Brevo writes to the address, and
   it joins the list only once its owner clicks the link in that email. The
   site keeps nothing.

   The form is Brevo's own « simple HTML » one, so without this script the
   browser posts it and Brevo answers with its page. With it, the address goes
   to the same form with `isAjax=1` — Brevo allows the-ponos.app to read the
   answer — and the visitor stays where they were, told in a line what comes
   next. No cookie is sent: the request carries the form and nothing else.

   The waiting list of Ponos Chat (`/chat/`, `data-waitlist`) is sent the same
   way, to a form and a list of its own: waiting for it subscribes to nothing.

   `newsletter-signup` and `chat-waitlist-signup` are counted in notes/site-events.md: where (`home` or
   `article`, for the newsletter) and whether Brevo took it (`ok` or `error`) —
   never the address, nor the answer to the list's question. */
(function () {
  'use strict';

  function track(name, data) {
    if (window.umami && typeof window.umami.track === 'function') window.umami.track(name, data);
  }

  Array.prototype.forEach.call(document.querySelectorAll('form.newsletter-form'), function (form) {
    var status = form.parentNode.querySelector('.newsletter-status');
    var button = form.querySelector('button[type="submit"]');
    var label = button.textContent;
    var place = form.getAttribute('data-place');

    function done(said, result) {
      status.textContent = form.getAttribute(said);
      if (form.hasAttribute('data-waitlist')) track('chat-waitlist-signup', { result: result });
      else track('newsletter-signup', { place: place, result: result });
    }

    form.addEventListener('submit', function (event) {
      if (!window.fetch || !window.FormData) return;
      event.preventDefault();
      button.disabled = true;
      button.textContent = form.getAttribute('data-sending');
      status.textContent = '';
      fetch(form.action + '?isAjax=1', { method: 'POST', body: new FormData(form), credentials: 'omit' })
        .then(function (answer) { return answer.json(); })
        .then(function (answer) {
          if (!answer || answer.success !== true) throw new Error('refused');
          form.reset();
          done('data-ok', 'ok');
        })
        .catch(function () { done('data-error', 'error'); })
        .then(function () {
          button.disabled = false;
          button.textContent = label;
        });
    });
  });
})();
