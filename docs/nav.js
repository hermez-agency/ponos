/* Les menus de l'en-tête : des <details>, qui s'ouvrent sans ce script. Il n'ajoute que la
   fermeture — un seul ouvert à la fois, un clic ailleurs, Échap (le focus revient sur le
   bouton), et le menu du téléphone refermé par le lien qu'on y suit. Les groupes pliés dans
   ce dernier (.nav-group) restent libres. */
(function () {
  var menus = Array.prototype.slice.call(document.querySelectorAll('header.nav .nav-drop, header.nav .lang-menu, header.nav .nav-menu'));
  function close(except) {
    menus.forEach(function (menu) { if (menu !== except) menu.open = false; });
  }
  menus.forEach(function (menu) {
    menu.addEventListener('toggle', function () { if (menu.open) close(menu); });
    menu.addEventListener('click', function (event) { if (event.target.closest('a')) menu.open = false; });
  });
  document.addEventListener('click', function (event) {
    menus.forEach(function (menu) { if (!menu.contains(event.target)) menu.open = false; });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    menus.forEach(function (menu) {
      if (!menu.open) return;
      var held = menu.contains(document.activeElement);
      menu.open = false;
      if (held) menu.querySelector('summary').focus();
    });
  });
})();
