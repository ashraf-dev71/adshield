/* AdShield MAIN-world guard — runs in the page's own JS world at
   document_start so it can stop popunder/redirect tricks before page
   scripts use them. No chrome.* APIs here; settings arrive from
   content.js via a data attribute + CustomEvent (same bridge pattern
   as the H264 Force extension). */
(function () {
  'use strict';
  if (window.__adshieldInjected) return;
  window.__adshieldInjected = true;
  var Core = window.AdShieldCore;
  if (!Core) return;

  var settings = Object.assign({}, Core.DEFAULTS);
  function readSettings() {
    try {
      var raw = document.documentElement &&
        document.documentElement.getAttribute('data-adshield');
      if (raw) settings = Object.assign({}, Core.DEFAULTS, JSON.parse(raw));
    } catch (e) { /* keep defaults */ }
  }
  readSettings();
  window.addEventListener('adshield-settings', readSettings);

  function active() {
    return settings.enabled &&
      !Core.isWhitelisted(location.hostname, settings.whitelist);
  }
  function report(kind) {
    try {
      window.dispatchEvent(new CustomEvent('adshield-blocked', { detail: kind }));
    } catch (e) {}
  }
  function toast(msg) {
    try {
      if (!document.body) return;
      var el = document.createElement('div');
      el.textContent = '🛡 AdShield: ' + msg;
      el.setAttribute('style',
        'position:fixed;right:14px;bottom:14px;z-index:2147483647;' +
        'background:#0b1220;color:#e8f0ff;border:1px solid #2b6cb0;' +
        'padding:9px 13px;border-radius:10px;font:13px system-ui,sans-serif;' +
        'box-shadow:0 6px 24px rgba(0,0,0,.45);pointer-events:none');
      document.body.appendChild(el);
      setTimeout(function () { el.remove(); }, 2600);
    } catch (e) {}
  }

  /* --- user-gesture tracking (trusted events only) --- */
  var lastGestureAt = 0;
  ['pointerdown', 'mousedown', 'keydown', 'touchstart'].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (e.isTrusted) lastGestureAt = Date.now();
    }, true);
  });
  function hasGesture() { return Date.now() - lastGestureAt < 1200; }

  /* --- 1. window.open popunder guard --- */
  var nativeOpen = window.open;
  var openTimes = [];
  window.open = function (url, target, features) {
    if (!active() || !settings.popupBlocker) {
      return nativeOpen.apply(window, arguments);
    }
    var now = Date.now();
    openTimes = openTimes.filter(function (t) { return now - t < 1000; });
    var decision = Core.popupDecision({
      url: url ? String(url) : '',
      pageUrl: location.href,
      settings: settings,
      hasUserGesture: hasGesture(),
      msSinceLastOpen: openTimes.length ? now - openTimes[openTimes.length - 1] : 99999,
      opensThisSecond: openTimes.length
    });
    if (!decision.allow) {
      report('popup');
      toast('blocked a hidden popup/redirect');
      /* Return a harmless dummy so page scripts that poke the returned
         window (popunder code does win.blur()/focus()) don't crash. */
      return {
        closed: true, blur: function () {}, focus: function () {},
        close: function () {}, postMessage: function () {},
        document: { write: function () {}, writeln: function () {}, close: function () {} },
        location: { href: 'about:blank', assign: function () {}, replace: function () {} }
      };
    }
    openTimes.push(now);
    return nativeOpen.apply(window, arguments);
  };

  /* --- 2. synthetic click guard ---
     Popunder scripts create a hidden <a target=_blank> and call .click()
     on it. A real user click is trusted; el.click() is not. Block
     untrusted clicks that would open a new tab / go to an ad URL. */
  var nativeClick = HTMLElement.prototype.click;
  HTMLElement.prototype.click = function () {
    if (active() && settings.popupBlocker && this.tagName === 'A') {
      var href = this.getAttribute('href') || '';
      var opensNew = (this.getAttribute('target') || '').toLowerCase() === '_blank';
      if (href && (Core.isAdUrl(href) ||
          (opensNew && settings.strictRedirect && !Core.isSameSite(href, location.href)))) {
        report('synthetic-click');
        toast('blocked a hidden redirect link');
        return;
      }
    }
    return nativeClick.apply(this, arguments);
  };

  /* --- 3. form-submit redirect guard --- */
  var nativeSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    if (active() && settings.popupBlocker) {
      var action = this.getAttribute('action') || '';
      var opensNew = (this.getAttribute('target') || '').toLowerCase() === '_blank';
      if (action && (Core.isAdUrl(action) ||
          (opensNew && settings.strictRedirect && !Core.isSameSite(action, location.href)))) {
        report('form-redirect');
        toast('blocked a hidden form redirect');
        return;
      }
    }
    return nativeSubmit.apply(this, arguments);
  };

  /* --- 4. anchor click guard (capture, before page handlers) ---
     If the clicked anchor is (near-)invisible, covers the screen, or
     points at an ad URL, kill the click. Visible normal links pass. */
  document.addEventListener('click', function (e) {
    if (!active() || !settings.popupBlocker) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (/^(#|javascript:|mailto:|tel:)/i.test(href)) return;
    if (Core.isAdUrl(href)) {
      e.preventDefault(); e.stopImmediatePropagation();
      report('ad-link'); toast('blocked an ad link');
      return;
    }
    if (settings.overlayKiller) {
      var cs = getComputedStyle(a);
      var r = a.getBoundingClientRect();
      var coverage = (r.width * r.height) /
        Math.max(1, window.innerWidth * window.innerHeight);
      var invisible = parseFloat(cs.opacity || '1') <= 0.05 ||
        cs.visibility === 'hidden';
      if ((invisible && coverage >= 0.3) ||
          (coverage >= 0.85 && !(a.textContent || '').trim())) {
        e.preventDefault(); e.stopImmediatePropagation();
        a.remove();
        report('overlay-link');
        toast('removed a hidden click-trap layer');
      }
    }
  }, true);


  /* --- 6. back-button history trap guard ---
     Ad scripts plant a fake history entry on load (random /#!/token
     hash + pushState of the clean URL) so pressing Back returns to the
     same page and their popstate handler can fire an ad. Block the
     trap entries, block re-arming right after Back, and block a
     cross-site redirect fired from a popstate handler. */
  var lastPopstateAt = 0;
  window.addEventListener('popstate', function () {
    lastPopstateAt = Date.now();
  }, true);
  if (typeof history !== 'undefined') ['pushState', 'replaceState'].forEach(function (method) {
    var native = history[method];
    history[method] = function (state, title, url) {
      if (active() && settings.popupBlocker) {
        var target = location.href;
        try { if (url != null) target = new URL(String(url), location.href).href; }
        catch (e) { return native.apply(history, arguments); }
        var decision = Core.historyDecision({
          method: method === 'pushState' ? 'push' : 'replace',
          targetUrl: target, currentUrl: location.href,
          hasUserGesture: hasGesture(),
          msSincePopstate: lastPopstateAt ? Date.now() - lastPopstateAt : null,
          settings: settings
        });
        if (!decision.allow) {
          report('history-trap');
          toast('blocked a back-button ad trap');
          return undefined;
        }
      }
      return native.apply(history, arguments);
    };
  });
  try {
    if (window.navigation && window.navigation.addEventListener) {
      window.navigation.addEventListener('navigate', function (e) {
        if (!active() || !settings.popupBlocker || !settings.strictRedirect) return;
        if (!lastPopstateAt || Date.now() - lastPopstateAt > 1500) return;
        if (e.navigationType === 'traverse' || !e.cancelable) return;
        var dest = e.destination && e.destination.url;
        if (dest && !Core.isSameSite(dest, location.href)) {
          e.preventDefault();
          report('back-redirect');
          toast('blocked an ad redirect after Back');
        }
      });
    }
  } catch (e) { /* Navigation API unavailable: other layers still apply */ }

  /* --- 5. beforeunload redirect trap ---
     Some pages set location.href from a click handler on the whole
     document. We cannot override location (browser forbids it), but a
     cross-site navigation that starts within ~50ms of a click on a
     non-link area is almost always a hijack; the network rules +
     overlay killer are the primary defence, this is only a counter. */
  document.addEventListener('click', function (e) {
    if (!active()) return;
    window.__adshieldLastClick = {
      at: Date.now(),
      onLink: !!(e.target && e.target.closest && e.target.closest('a[href],button,input,select,textarea,label'))
    };
  }, true);
})();
