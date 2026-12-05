/* Keep the Ink Bot deck (AudioContext + HF graph) alive across in-site
   Landing ↔ Playlist hops. A full page load tears the graph down mid-play
   and is what made the sharp click. The live iframe is promoted to a
   fixed holder on the host document; the other page is shown in an overlay
   iframe that never boots a second deck. */
(function () {
  'use strict';
  var ORIGIN;
  try { ORIGIN = location.origin; } catch (e) { ORIGIN = '*'; }

  function isKeptChild() {
    try { return window !== window.top && /(?:^|[?&])kept=1(?:&|$)/.test(location.search); } catch (e) { return false; }
  }
  function isPlaylistPath(u) {
    try {
      var p;
      if (typeof u === 'string') {
        try { p = new URL(u, location.href).pathname || ''; }
        catch (e2) { p = u; }
      } else {
        p = (u && u.pathname) || '';
      }
      /* Cloudflare Pages pretty URLs serve playlist.html at /playlist */
      return /\/playlist(?:\.html)?$/i.test(p);
    } catch (e) { return false; }
  }
  function withKept(url) {
    var u = new URL(url, location.href);
    u.searchParams.set('kept', '1');
    return u.pathname + u.search + u.hash;
  }
  function publicUrl(url) {
    var u = new URL(url, location.href);
    u.searchParams.delete('kept');
    return u.pathname + u.search + u.hash;
  }
  function inSiteHref(href) {
    if (!href || href.charAt(0) === '#') return false;
    if (/^(mailto:|tel:|javascript:)/i.test(href)) return false;
    try {
      var u = new URL(href, location.href);
      if (u.origin !== location.origin) return false;
      var p = u.pathname || '/';
      if (/\/playlist(?:\.html)?$/i.test(p)) return true;
      if (/index\.html$/i.test(p)) return true;
      if (p === '/' || p === '') return true;
      return false;
    } catch (e) { return false; }
  }
  function modeOf(url) { return isPlaylistPath(url) ? 'playlist' : 'home'; }

  function localLiveIframe() {
    return document.querySelector('#hardware-frame iframe') || document.getElementById('chat-frame');
  }
  function localSlotEl() {
    return document.getElementById('chat-frame') || document.getElementById('hardware-frame') || document.querySelector('#hardware-frame iframe');
  }

  /* ---------------- kept child (overlay page): no second deck ---------------- */
  if (isKeptChild()) {
    window.__shuimoKeptChild = true;
    var lastReport = '', frameRequest = 0, movingPanel = false;
    function reportSlot() {
      try {
        var slot = localSlotEl();
        if (!slot) return;
        var r = slot.getBoundingClientRect();
        var curtain = document.getElementById('dark-curtain');
        var curtainOn = false;
        if (curtain) {
          var cs = getComputedStyle(curtain);
          curtainOn = cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05
            && curtain.getAttribute('aria-hidden') !== 'true';
        }
        var vis = !curtainOn && r.width > 2 && r.height > 2 &&
          r.left < document.documentElement.clientWidth && r.right > 0 && r.bottom > 0;
        var key = [r.left, r.top, r.width, r.height, vis, curtainOn].join(',');
        if (key === lastReport) return;
        lastReport = key;
        window.parent.postMessage({
          shuimoSlot: {
            l: r.left, t: r.top, w: r.width, h: r.height,
            vis: vis, curtain: curtainOn,
            host: isPlaylistPath(location.href) ? 'playlist' : 'home'
          }
        }, ORIGIN);
      } catch (e) {}
    }
    function measureNextFrame() {
      if (frameRequest) return;
      frameRequest = requestAnimationFrame(function () {
        frameRequest = 0;
        reportSlot();
        if (movingPanel) measureNextFrame();
      });
    }
    function bootChild() {
      var f = localLiveIframe();
      if (f) f.setAttribute('data-shuimo-slot', '1');
      var slot = localSlotEl();
      var panel = slot && slot.closest('.pl-panel-right');
      if (panel) {
        var shell = panel.closest('.pl-shell');
        if (shell && typeof MutationObserver !== 'undefined') {
          new MutationObserver(measureNextFrame).observe(shell, { attributes: true, attributeFilter: ['class'] });
        }
        panel.addEventListener('transitionrun', function (e) {
          if (e.target !== panel || e.propertyName !== 'transform') return;
          movingPanel = true;
          measureNextFrame();
        });
        ['transitionend', 'transitioncancel'].forEach(function (event) {
          panel.addEventListener(event, function (e) {
            if (e.target !== panel || e.propertyName !== 'transform') return;
            movingPanel = false;
            measureNextFrame();
          });
        });
      } else {
        window.addEventListener('scroll', measureNextFrame, true);
      }
      reportSlot();
      try {
        var ro = new ResizeObserver(measureNextFrame);
        if (slot) ro.observe(slot);
        if (panel) ro.observe(panel);
      } catch (e) {}
      window.addEventListener('resize', measureNextFrame);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootChild);
    else bootChild();

    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var href = a.getAttribute('href');
      if (!inSiteHref(href)) return;
      e.preventDefault();
      e.stopPropagation();
      try { window.top.__shuimoKeep.go(a.href); } catch (err) { location.href = a.href; }
    }, true);
    return;
  }

  /* ---------------- host page: owns the live deck ---------------- */
  var keep = {
    iframe: null,
    dest: null,
    holder: null,
    placeholder: null,
    mode: modeOf(location.href),
    hostMode: modeOf(location.href),
    lastSlot: null
  };
  window.__shuimoKeep = keep;

  function holder() {
    var h = document.getElementById('shuimo-kept-holder');
    if (h) return h;
    h = document.createElement('div');
    h.id = 'shuimo-kept-holder';
    h.setAttribute('aria-hidden', 'true');
    h.style.cssText = 'position:fixed;inset:0;width:0;height:0;margin:0;padding:0;border:0;overflow:visible;pointer-events:none;z-index:10001;';
    document.documentElement.appendChild(h);
    return h;
  }

  function bindIframe() {
    if (keep.iframe && keep.iframe.contentWindow) return keep.iframe;
    var f = localLiveIframe();
    if (f && f.getAttribute('data-shuimo-slot') !== '1' && (f.src || f.getAttribute('src'))) {
      keep.iframe = f;
    }
    return keep.iframe;
  }

  function placeOver(slot) {
    var f = keep.iframe;
    if (!f) return;
    keep.lastSlot = slot;
    if (!slot || slot.curtain || !slot.vis || slot.w < 2 || slot.h < 2) {
      f.style.visibility = 'hidden';
      f.style.pointerEvents = 'none';
      return;
    }
    f.style.visibility = 'visible';
    f.style.pointerEvents = 'auto';
    f.style.position = 'fixed';
    f.style.left = slot.l + 'px';
    f.style.top = slot.t + 'px';
    f.style.width = slot.w + 'px';
    f.style.height = slot.h + 'px';
    f.style.margin = '0';
    f.style.border = '0';
    f.style.zIndex = '10002';
  }

  function tellHost(mode) {
    var f = keep.iframe;
    if (!f || !f.contentWindow) return;
    try { f.contentWindow.postMessage({ inkHost: mode }, ORIGIN); } catch (e) {}
    try { f.contentWindow.dispatchEvent(new Event('resize')); } catch (e) {}
  }

  function clearContainingBlocks(from) {
    /* position:fixed only tracks the viewport if no ancestor has a
       transform / will-change / filter (the fly animation would otherwise
       trap the iframe). Never reparent the iframe — moving it reloads the
       browsing context and rebuilds the AudioContext, which is the click. */
    if (keep.restoreBlocks) return;
    var changes = [];
    var overrides = {
      animation: 'none', transition: 'none', transform: 'none',
      filter: 'none', perspective: 'none', 'will-change': 'auto'
    };
    for (var el = from.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      var computed = getComputedStyle(el);
      if (computed.transform === 'none' && computed.filter === 'none' &&
          computed.perspective === 'none' &&
          !/transform|filter|perspective/.test(computed.willChange) &&
          !el.classList.contains('hero-stage')) continue;
      for (var prop in overrides) {
        changes.push([el, prop, el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
        el.style.setProperty(prop, overrides[prop], 'important');
      }
    }
    keep.restoreBlocks = function () {
      changes.forEach(function (item) { item[0].style.setProperty(item[1], item[2], item[3]); });
      keep.restoreBlocks = null;
    };
  }

  function promote() {
    var f = bindIframe();
    if (!f) return null;
    var r = f.getBoundingClientRect();
    clearContainingBlocks(f);
    f.dataset.shuimoPromoted = '1';
    f.style.position = 'fixed';
    f.style.left = r.left + 'px';
    f.style.top = r.top + 'px';
    f.style.width = Math.max(1, r.width) + 'px';
    f.style.height = Math.max(1, r.height) + 'px';
    f.style.margin = '0';
    f.style.border = '0';
    f.style.zIndex = '10002';
    f.style.pointerEvents = 'auto';
    f.style.visibility = 'visible';
    return f;
  }

  function dockLocal() {
    var f = keep.iframe;
    if (!f) return;
    ['position','left','top','width','height','margin','border','zIndex','pointerEvents','visibility'].forEach(function (k) {
      f.style[k] = '';
    });
    f.dataset.shuimoPromoted = '';
    if (keep.restoreBlocks) keep.restoreBlocks();
    tellHost(keep.hostMode);
  }

  function closeDest() {
    if (keep.cancelDock) keep.cancelDock();
    keep.pendingSlot = null;
    if (keep.dest) {
      try { keep.dest.remove(); } catch (e) {}
      keep.dest = null;
    }
    document.documentElement.classList.remove('shuimo-has-dest');
    try {
      var body = document.body;
      if (body) {
        body.inert = false;
        body.style.overflow = '';
        body.style.pointerEvents = '';
        body.removeAttribute('aria-hidden');
        body.classList.remove('pl-flight');
      }
    } catch (e) {}
    keep.mode = keep.hostMode;
    keep._toldHost = '';
    dockLocal();
  }

  function destPath(url) {
    try { return new URL(url, location.href).pathname; } catch (e) { return ''; }
  }
  function destAlready(url) {
    if (!keep.dest) return false;
    try {
      var cur = keep.dest.getAttribute('src') || keep.dest.src || '';
      return destPath(cur) === destPath(url) || destPath(cur) === destPath(withKept(url));
    } catch (e) { return false; }
  }

  function makeDestShell() {
    var dest = document.createElement('iframe');
    dest.id = 'shuimo-dest-frame';
    dest.setAttribute('title', 'Shuimo');
    dest.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:10000;background:transparent;opacity:0;pointer-events:none;';
    document.documentElement.appendChild(dest);
    keep.dest = dest;
    return dest;
  }

  function pingReveal(dest) {
    if (!dest) return;
    function ping() { try { dest.contentWindow.postMessage({ shuimoReveal: true }, ORIGIN); } catch (e) {} }
    ping();
    setTimeout(ping, 80);
    setTimeout(ping, 400);
  }

  function revealDest(moving) {
    var dest = keep.dest;
    if (!dest) return;
    document.documentElement.classList.add('shuimo-has-dest');
    /* Do not set body.inert — the live iframe is a descendant of body
       (never reparented) and inert would block Ink Bot clicks (Light Mode,
       transport, HF) after the hop. Cover the host with pointer-events
       instead; the deck iframe opts back in. */
    try {
      document.body.inert = false;
      document.body.style.overflow = 'hidden';
      document.body.style.pointerEvents = 'none';
      document.body.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('pl-flight');
    } catch (e) {}
    if (keep.iframe) {
      keep.iframe.style.pointerEvents = moving ? 'none' : 'auto';
    }
    dest.style.pointerEvents = moving ? 'none' : 'auto';
    dest.style.background = 'transparent';
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    dest.style.transition = reduce ? 'none' : 'opacity 290ms cubic-bezier(.22,.65,.34,1)';
    void dest.offsetWidth;
    dest.style.opacity = '1';
    pingReveal(dest);
    dest.addEventListener('load', function () { pingReveal(dest); }, { once: true });
  }

  /* Warm the destination page during the fly so the drawer is already open
     when the device settles — no second slide, no hard cut. Does not promote
     the live iframe or change keep.mode (placeOver must not run mid-flight). */
  keep.prepare = function (url) {
    bindIframe();
    if (keep.dest) return keep.dest;
    var dest = makeDestShell();
    dest.src = withKept(url);
    return dest;
  };

  function openDest(url, opts) {
    if (opts.animateDock) {
      animateDock(url, opts.onDock || function () {});
      return;
    }
    promote();
    var dest = keep.dest;
    if (!dest) dest = makeDestShell();
    if (!destAlready(url)) dest.src = withKept(url);
    keep.mode = modeOf(url);
    tellHost(keep.mode);
    revealDest();
  }

  /* Animate the one live iframe to the drawer the destination actually laid
     out. Geometry stays frozen until landing; the AudioContext is never moved
     to another element. A slow/hidden destination falls back to a short fade. */
  function animateDock(url, done) {
    var f = promote();
    var from = f && f.getBoundingClientRect();
    var dest = keep.prepare(url);
    var desktopMotion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    var animation, revealTimer, fallback, started = false, alive = true, revealed = false;
    if (f) f.style.pointerEvents = 'none';

    function clear() {
      clearTimeout(revealTimer);
      clearTimeout(fallback);
      if (animation) { animation.onfinish = null; animation.cancel(); }
      keep.tryDock = keep.cancelDock = null;
    }
    keep.cancelDock = function () {
      if (!alive) return;
      alive = false;
      clear();
      done();
    };
    function show(moving) {
      if (!alive || revealed || keep.dest !== dest) return;
      revealed = true;
      revealDest(moving);
    }
    function finish() {
      if (!alive || keep.dest !== dest) return;
      show(false);
      var slot = keep.pendingSlot;
      if (slot && slot.vis) placeOver(slot);
      keep._toldHost = keep.mode;
      tellHost(keep.mode);
      dest.style.pointerEvents = 'auto';
      alive = false;
      clear();
      done();
    }
    keep.tryDock = function () {
      var slot = keep.pendingSlot;
      if (!slot || !slot.vis || started) return;
      started = true;
      clearTimeout(fallback);
      if (!desktopMotion || !f || !f.animate || !from.width || !from.height ||
          from.bottom < 0 || from.top > innerHeight) { finish(); return; }

      var bw = 351, bh = 1000;
      try {
        var style = f.contentDocument.documentElement.style;
        bw = parseFloat(style.getPropertyValue('--bw')) || bw;
        bh = parseFloat(style.getPropertyValue('--bh')) || bh;
      } catch (_) {}
      var oldScale = Math.min(Math.max(360, from.height) / bh, from.width / bw);
      var newScale = Math.min(slot.h / bh, slot.w / bw);
      var scale = newScale / oldScale;
      var dx = slot.l + slot.w / 2 - (from.left + from.width / 2);
      var dy = slot.t - from.top;
      var origin = { transformOrigin: '50% 0' };
      try {
        animation = f.animate([
          Object.assign({ transform: 'translate(0px, 0px) scale(1)' }, origin),
          Object.assign({ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')' }, origin)
        ], { duration: 620, easing: 'cubic-bezier(.25,.1,.18,1)', fill: 'forwards' });
        animation.id = 'shuimo-dock-flight';
        animation.onfinish = finish;
        revealTimer = setTimeout(function () { show(true); }, 225);
        fallback = setTimeout(finish, 760);
      } catch (_) { finish(); }
    };
    keep.mode = modeOf(url);
    fallback = setTimeout(finish, 950);
    keep.tryDock();
  }

  keep.go = function (url, opts) {
    opts = opts || {};
    bindIframe();
    var want = modeOf(url);
    var pub = publicUrl(url);
    if (want === keep.hostMode && keep.mode !== keep.hostMode) {
      closeDest();
      if (!opts.fromPop) {
        try { history.pushState({ shuimoKeep: want }, '', pub); } catch (e) {}
      }
      return;
    }
    if (keep.cancelDock && want === keep.mode) return;
    if (want === keep.mode && ((want === 'playlist' && keep.dest) || (want === keep.hostMode && !keep.dest))) {
      if (!opts.fromPop) {
        try { history.pushState({ shuimoKeep: want }, '', pub); } catch (e) {}
      }
      return;
    }
    if (want !== keep.hostMode) {
      /* Playlist as the real host (direct /playlist or a refresh): opening
         Landing as a dest overlay boots the lamp curtain over a black page,
         which looks like the brand click did nothing. Navigate for real. */
      if (keep.hostMode === 'playlist' && want === 'home') {
        try { location.href = pub; } catch (e) {}
        return;
      }
      openDest(url, opts);
      if (!opts.fromPop) {
        try { history.pushState({ shuimoKeep: want }, '', pub); } catch (e) {}
      }
      return;
    }
    /* fallback */
    try { location.href = pub; } catch (e) {}
  };

  window.addEventListener('message', function (ev) {
    if (ev.origin !== ORIGIN) return;
    var d = ev.data || {};
    if (d.shuimoSlot) {
      if (!keep.dest || ev.source !== keep.dest.contentWindow) return;
      keep.pendingSlot = d.shuimoSlot;
      if (keep.tryDock) { keep.tryDock(); return; }
      if (keep.mode !== keep.hostMode) placeOver(d.shuimoSlot);
      var host = d.shuimoSlot.host || keep.mode;
      /* A different position isn't a resize. Actual iframe size changes
         already deliver a native resize event to the player. */
      if (keep._toldHost !== host) {
        keep._toldHost = host;
        tellHost(host);
      }
      return;
    }
    /* Dest / host -> live deck */
    if (keep.iframe && ev.source !== keep.iframe.contentWindow && (d.inkTheme || typeof d.inkLamp === 'boolean' || d.inkGesture)) {
      try { keep.iframe.contentWindow.postMessage(d, ORIGIN); } catch (e) {}
    }
    /* Live deck theme/lamp -> dest page, so Light Mode stays linked after the hop */
    if (keep.dest && keep.iframe && ev.source === keep.iframe.contentWindow && (d.inkThemeState || typeof d.inkLampState === 'boolean')) {
      try { keep.dest.contentWindow.postMessage(d, ORIGIN); } catch (e) {}
    }
  });

  window.addEventListener('popstate', function () {
    var want = modeOf(location.href);
    if (want === keep.mode) return;
    keep.go(location.href, { fromPop: true });
  });

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    var href = a.getAttribute('href');
    if (!inSiteHref(href)) return;
    /* Landing -> Playlist has its own fly animation in script.js; that
       path calls keep.go at handoff. Other in-site hops (back to studio)
       are intercepted here so the deck is never torn down. */
    if (keep.hostMode === 'home' && modeOf(a.href) === 'playlist' && !keep.dest) return;
    e.preventDefault();
    keep.go(a.href);
  }, true);

  function initHost() {
    bindIframe();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHost);
  else initHost();
})();
