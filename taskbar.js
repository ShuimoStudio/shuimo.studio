/* Shuimo Studio — shared taskbar behaviour.
   Loaded by index.html / playlist.html / settings.html after taskbar.css.
   Pages may define window.__inkRadioHost() to reach their Ink Bot iframe;
   window.__inkCartOpen() / __inkSigninOpen() override cart & sign-in. */
(function () {
  'use strict';

  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  var isPlaylist = page === 'playlist.html';

  /* active page marker */
  var map = { 'index.html': 'landing', 'playlist.html': 'playlists', 'settings.html': 'settings' };
  var cur = map[page] || '';
  document.querySelectorAll('.tb-link[data-tb]').forEach(function (a) {
    if (a.getAttribute('data-tb') === cur) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); }
  });

  /* Radio -> the page's Ink Bot deck (shuffle radio inside busic) */
  var radio = document.getElementById('tb-radio');
  if (radio) radio.addEventListener('click', function () {
    try { if (typeof window.__inkRadioHost === 'function') window.__inkRadioHost(); } catch (e) {}
  });

  /* Cart badge mirrors shuimo.cart.v1 on every page (playlist page also
     repaints it live through its own paintCart). */
  function paintCartBadge() {
    var n = 0;
    try { n = (JSON.parse(localStorage.getItem('shuimo.cart.v1') || '[]') || []).length; } catch (e) {}
    document.querySelectorAll('[data-tb-cart-n]').forEach(function (el) {
      el.textContent = n; el.hidden = n <= 0;
    });
  }
  paintCartBadge();
  window.addEventListener('storage', function (e) { if (e.key === 'shuimo.cart.v1') paintCartBadge(); });

  /* Cart / Sign-in behave as page hooks when present, plain links elsewhere */
  var cart = document.querySelector('[data-tb-cart]');
  if (cart && typeof window.__inkCartOpen === 'function') {
    cart.addEventListener('click', function (ev) { ev.preventDefault(); window.__inkCartOpen(); });
  }
  var signin = document.querySelector('[data-tb-signin]');
  function paintSignin() {
    if (!signin) return;
    var u = null;
    try { u = JSON.parse(localStorage.getItem('shuimo.user.v1') || 'null'); } catch (e) {}
    if (u && u.name) {
      signin.textContent = u.name.split(/\s+/)[0];
      signin.href = 'settings.html';
      signin.title = 'Studio settings';
    } else {
      signin.textContent = 'Sign in';
      signin.href = isPlaylist ? 'playlist.html' : 'playlist.html';
      signin.title = 'Sign in';
    }
  }
  paintSignin();
  window.addEventListener('storage', function (e) { if (e.key === 'shuimo.user.v1') paintSignin(); });
  if (signin && typeof window.__inkSigninOpen === 'function') {
    /* playlist page keeps its own modal — hook fires instead of navigating */
    signin.addEventListener('click', function (ev) { ev.preventDefault(); window.__inkSigninOpen(); });
  }
})();
