/* AdShield ISOLATED-world content script.
   Jobs: read settings, bridge them to inject.js (MAIN world), inject
   cosmetic CSS, hunt hidden overlay layers + ad iframes with a
   MutationObserver, and report blocked counts to the background. */
(function () {
  'use strict';
  var Core = window.AdShieldCore;
  if (!Core || window.__adshieldContent) return;
  window.__adshieldContent = true;

  var settings = Object.assign({}, Core.DEFAULTS);
  var blockedHere = 0;

  function report(kind, n) {
    blockedHere += (n || 1);
    try {
      chrome.runtime.sendMessage({ type: 'adshield-blocked', kind: kind, n: n || 1 });
    } catch (e) { /* extension reloaded; page copy is orphaned */ }
  }
  window.addEventListener('adshield-blocked', function (e) { report(e.detail || 'popup'); });

  function bridge() {
    try {
      document.documentElement.setAttribute('data-adshield', JSON.stringify(settings));
      window.dispatchEvent(new CustomEvent('adshield-settings'));
    } catch (e) {}
  }
  function active() {
    return settings.enabled &&
      !Core.isWhitelisted(location.hostname, settings.whitelist);
  }

  /* ---------- cosmetic hiding ---------- */
  var COSMETIC_SELECTORS = [
    'ins.adsbygoogle', '[id^="google_ads_"]', '[id^="div-gpt-ad"]',
    '[class*="adsbygoogle"]', 'iframe[src*="doubleclick"]',
    'iframe[src*="googlesyndication"]', 'iframe[id^="google_ads_frame"]',
    '[class*="taboola" i]', '[id*="taboola" i]', '[class*="outbrain" i]',
    '[id*="outbrain" i]', '[class*="mgid" i]', '[class*="ad-banner" i]',
    '[class*="banner-ad" i]', '[id*="ad-banner" i]', '[class*="advertisement" i]',
    '[id*="advertisement" i]', '[data-ad-slot]', '[data-ad-client]',
    '[aria-label="Advertisement" i]', '[aria-label="Ads" i]',
    /* NOTE: never hide .ytp-ad-module/.video-ads — YouTube's Skip
       button lives inside them (v1.0.5 bug: ad played, no Skip). */
    'ytd-ad-slot-renderer',
    'ytd-promoted-sparkles-web-renderer', 'ytd-display-ad-renderer',
    'ytd-in-feed-ad-layout-renderer', 'ytd-banner-promo-renderer',
    '[class*="sponsored-content" i]', '[class*="native-ad" i]',
    'a[href*="popads"]', 'a[href*="popcash"]', 'a[href*="propellerads"]',
    'a[href*="adsterra"]', 'a[href*="exoclick"]', 'a[href*="hilltopads"]'
  ];
  var styleEl = null;
  function applyCosmetic() {
    if (styleEl) { styleEl.remove(); styleEl = null; }
    if (!active() || (!settings.cosmetic && !settings.liteMode)) return;
    styleEl = document.createElement('style');
    styleEl.id = 'adshield-cosmetic';
    var css = settings.cosmetic ? COSMETIC_SELECTORS.join(',\n') +
      ' { display:none !important; visibility:hidden !important; }' : '';
    if (settings.liteMode) {
      /* Glass blur is brutal on old integrated GPUs. */
      css += '\n* { backdrop-filter:none !important;' +
        ' -webkit-backdrop-filter:none !important; }';
    }
    if (settings.aggressive) {
      css += '\n[class*="sticky-ad" i],[class*="ad-sticky" i],' +
        '[id*="sticky-ad" i],[class*="floating-ad" i],' +
        '[class*="popup-ad" i],[id*="popup-ad" i]' +
        ' { display:none !important; }';
    }
    styleEl.textContent = css;
    (document.head || document.documentElement).appendChild(styleEl);
  }

  /* ---------- overlay / iframe hunting ---------- */
  function metricsOf(el) {
    var cs = getComputedStyle(el);
    var r = el.getBoundingClientRect();
    var vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
    var bg = cs.backgroundColor || '';
    var hasVisibleBackground =
      bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg) ||
      (cs.backgroundImage && cs.backgroundImage !== 'none');
    var link = el.tagName === 'A' ? el :
      (el.querySelector ? el.querySelector('a[href]') : null);
    var href = link ? (link.getAttribute('href') || '') : '';
    return {
      coverage: (r.width * r.height) / (vw * vh),
      opacity: parseFloat(cs.opacity || '1'),
      zIndex: parseInt(cs.zIndex, 10) || 0,
      position: cs.position,
      textLength: (el.textContent || '').trim().length,
      hasVisibleBackground: !!hasVisibleBackground,
      pointerEvents: cs.pointerEvents,
      externalLink: !!href && !Core.isSameSite(href, location.href),
      cursorPointer: cs.cursor === 'pointer',
      tagName: el.tagName,
      hasInteractiveChild: !!(el.querySelector &&
        el.querySelector('button,input,select,textarea,[role="button"]')),
      hasMediaChild: !!(el.querySelector &&
        el.querySelector('img,video,canvas,picture')),
      hasFrameChild: !!(el.querySelector &&
        el.querySelector('iframe,embed,object,video')),
      hasSvgChild: !!(el.querySelector && el.querySelector('svg')),
      labelText: ((el.getAttribute && (el.getAttribute('aria-label') || '')) +
        ' ' + (el.title || '') + ' ' + (el.id || '') + ' ' +
        (typeof el.className === 'string' ? el.className : ''))
    };
  }

  /* Old-PC helpers (Lite mode): defer off-screen images, stop muted
     looping background videos (hero/ad loops) eating CPU. The main
     player (controls, not muted-loop) is never touched. */
  function litePageTweaks() {
    var vh = window.innerHeight;
    document.querySelectorAll('img:not([loading])').forEach(function (img) {
      try {
        if (img.getBoundingClientRect().top > vh) {
          img.loading = 'lazy'; img.decoding = 'async';
        }
      } catch (e) {}
    });
    document.querySelectorAll('video').forEach(function (v) {
      try {
        if (!v.controls && v.preload !== 'none') v.preload = 'none';
        if (v.autoplay && v.loop && v.muted && !v.controls &&
            !v.dataset.adshieldPaused) {
          v.dataset.adshieldPaused = '1';
          v.removeAttribute('autoplay');
          if (!v.paused) v.pause();
        }
      } catch (e) {}
    });
  }

  function scan(root) {
    if (!active() || !document.body) return;
    var killed = 0;

    /* ad iframes (src on a known ad domain / ad URL pattern) */
    var frames = (root.querySelectorAll ? root : document)
      .querySelectorAll('iframe[src]');
    frames.forEach(function (f) {
      var src = f.getAttribute('src') || '';
      if (Core.isAdUrl(src)) { f.remove(); killed++; }
    });

    /* Wasteful prefetch/prerender to ad domains: pure CPU/network cost. */
    document.querySelectorAll(
      'link[rel="prefetch"],link[rel="prerender"],link[rel="preconnect"]'
    ).forEach(function (l) {
      var href = l.getAttribute('href') || '';
      if (href && Core.isAdUrl(href)) { l.remove(); killed++; }
    });

    if (settings.liteMode) litePageTweaks();

    if (settings.overlayKiller) {
      var candidates = document.body.querySelectorAll(
        'div,section,aside,a,iframe,span');
      /* Only inspect elements that could cover the screen: checking
         every node with getComputedStyle is the expensive part, so
         pre-filter by size first. */
      var vw = window.innerWidth, vh = window.innerHeight;
      var checked = 0, cap = settings.liteMode ? 250 : 2000;
      candidates.forEach(function (el) {
        if (checked >= cap) return;
        if (el.id === 'adshield-cosmetic') return;
        var r = el.getBoundingClientRect();
        if (r.width < vw * 0.5 || r.height < vh * 0.35) return;
        checked++;
        var verdict = Core.overlayScore(metricsOf(el), settings.aggressive);
        if (verdict.kill) { el.remove(); killed++; }
      });
    }
    if (killed) report('overlay-or-frame', killed);
  }

  /* Throttled: a full scan walks many nodes, and the target PC is old.
     At most one scan per 700ms, however chatty the page is. */
  var scanQueued = false, lastScanAt = 0;
  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    var wait = Math.max(0, (settings.liteMode ? 2000 : 700) - (Date.now() - lastScanAt));
    setTimeout(function () {
      requestAnimationFrame(function () {
        scanQueued = false;
        lastScanAt = Date.now();
        try { scan(document); } catch (e) {}
      });
    }, wait);
  }

  /* Anti-adblock wall: a full-screen layer telling you to disable your
     ad blocker, with the page scroll locked behind it. */
  function killAdblockWall() {
    if (!active() || !settings.aggressive) return;
    document.querySelectorAll('div,section').forEach(function (el) {
      var t = (el.textContent || '').toLowerCase();
      if (t.length < 600 && /disable (your )?ad ?block|turn off (your )?ad ?block|ad ?blocker (detected|is on)/.test(t)) {
        var r = el.getBoundingClientRect();
        if (r.width >= window.innerWidth * 0.8 && r.height >= window.innerHeight * 0.8) {
          el.remove();
          document.documentElement.style.overflow = '';
          document.body.style.overflow = '';
          report('adblock-wall');
        }
      }
    });
  }

  function start() {
    bridge();
    applyCosmetic();
    queueScan();
    killAdblockWall();
    /* Re-scan shortly after load: popunder overlays are often injected
       1-5s in, or on first scroll/mouse-move. */
    [600, 1500, 3000, 6000].forEach(function (ms) {
      setTimeout(function () { queueScan(); killAdblockWall(); }, ms);
    });
    var mo = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        if (mutations[i].addedNodes.length) { queueScan(); return; }
      }
    });
    if (document.body) mo.observe(document.body, { childList: true, subtree: true });
    ['scroll', 'pointerdown'].forEach(function (type) {
      window.addEventListener(type, function () {
        if (type === 'scroll' && settings.liteMode) return;
        queueScan();
      }, { passive: true, capture: true });
    });
  }

  function loadSettings(cb) {
    try {
      chrome.storage.sync.get(Core.DEFAULTS, function (items) {
        settings = Object.assign({}, Core.DEFAULTS, items || {});
        if (cb) cb();
      });
    } catch (e) { if (cb) cb(); }
  }
  try {
    chrome.storage.onChanged.addListener(function () {
      loadSettings(function () { bridge(); applyCosmetic(); queueScan(); });
    });
  } catch (e) {}

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { loadSettings(start); });
  } else {
    loadSettings(start);
  }
  /* Bridge ASAP with defaults so inject.js has settings even before
     storage returns (defaults are the protective ones). */
  bridge();
})();
