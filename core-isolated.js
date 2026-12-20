/* AdShield core — shared by MAIN-world inject.js and ISOLATED content.js.
   Pure logic only, so it can be unit-tested in Node. */
(function (global) {
  'use strict';
  if (global.AdShieldCore) return;

  var DEFAULTS = {
    enabled: true,          // master switch (also toggles network rules)
    overlayKiller: true,    // invisible full-screen click-trap overlays
    popupBlocker: true,     // window.open popunder / redirect guard
    strictRedirect: true,   // block cross-site popups even on a real click
    cosmetic: true,         // hide visible ad slots / banners
    aggressive: false,      // lower overlay threshold, hide sticky banners
    whitelist: []           // hostnames where everything is off
  };

  /* Ad / popunder / redirect network domains. Subdomains match too.
     Deliberately NOT here: google.com, facebook.com, youtube.com etc.
     (their ads are same-domain; cosmetic rules handle those). */
  var AD_DOMAINS = [
    'doubleclick.net','googlesyndication.com','googleadservices.com',
    'adservice.google.com','pagead2.googlesyndication.com','tpc.googlesyndication.com',
    'adnxs.com','adsrvr.org','advertising.com','adform.net','adition.com',
    'amazon-adsystem.com','taboola.com','outbrain.com','mgid.com','revcontent.com',
    'criteo.com','criteo.net','rubiconproject.com','pubmatic.com','openx.net',
    'smartadserver.com','yieldmo.com','sharethrough.com','triplelift.com',
    'popads.net','popcash.net','popmyads.com','popunder.net','popvertising.com',
    'propellerads.com','propu.sh','luugy.com','adsterra.com','adsterratools.com','hilltopads.com',
    'exoclick.com','exosrv.com','juicyads.com','trafficjunky.net','trafficfactory.biz',
    'ero-advertising.com','clickadu.com','adcash.com','bidvertiser.com','hilltopads.net',
    'admaven.com','ad-maven.com','clickaine.com','galaksion.com','richads.com',
    'pushground.com','evadav.com','datspush.com','a-ads.com','coinzilla.com',
    'adskeeper.com','adnow.com','content.ad','zergnet.com','plista.com',
    'viglink.com','skimresources.com','infolinks.com','kontera.com','media.net',
    'buysellads.com','carbonads.com','srv.stackadapt.com','quantserve.com',
    'scorecardresearch.com','moatads.com','adsafeprotected.com','doubleverify.com',
    'adsymptotic.com','adroll.com','perfectaudience.com','bounceexchange.com',
    'hotjar.com','clarity.ms','fullstory.com','mouseflow.com','crazyegg.com',
    'luckyorange.com','smartlook.com','inspectlet.com','sessioncam.com',
    'adcolony.com','applovin.com','unityads.unity3d.com','vungle.com','chartboost.com',
    'inmobi.com','smaato.net','mopub.com','flurry.com','startappservice.com',
    'gumgum.com','nativo.com','sharethrough.com','districtm.io','sovrn.com',
    '33across.com','emxdgt.com','lijit.com','sonobi.com','pulsepoint.com',
    'undertone.com','undertone.com','adblade.com','engagebdr.com','smaato.com',
    'yllix.com','adxpansion.com','plugrush.com','trafficstars.com','twinrdsrv.com',
    'realsrv.com','tsyndicate.com','clickadilla.com','adoperator.com','onesignal.com',
    'pushwoosh.com','pushengage.com','izooto.com','subscribers.com','sendpulse.com'
  ];

  /* URL path/query patterns that mark an ad or popunder request even on
     an unknown domain. Kept specific to avoid breaking real content. */
  var AD_URL_PATTERNS = [
    /\/popunder\b/i, /\/pop-?up-?ad/i, /\/adserver\b/i, /\/adsystem\b/i,
    /[?&](adzone|adid|ad_id|clickid|zoneid|zone_id)=/i,
    /\/banner-?ads?\//i, /\/ad-?banner\//i, /\/sponsored-?links?\//i,
    /\/track\/click\?/i, /\/redirect\?[^#]*(ad|aff|click)/i,
    /\/(vast|vpaid)\b.*\.(xml|js)/i, /\/preroll[-_]?ad/i
  ];

  function hostOf(url) {
    try { return new URL(url, 'https://placeholder.invalid/').hostname.toLowerCase(); }
    catch (e) { return ''; }
  }
  function hostMatches(host, domain) {
    return host === domain || host.endsWith('.' + domain);
  }
  function isAdDomain(host) {
    if (!host) return false;
    host = String(host).toLowerCase();
    for (var i = 0; i < AD_DOMAINS.length; i++) {
      if (hostMatches(host, AD_DOMAINS[i])) return true;
    }
    return false;
  }
  function isAdUrl(url) {
    if (!url || typeof url !== 'string') return false;
    if (/^(about:|data:|blob:|javascript:)/i.test(url)) return false;
    if (isAdDomain(hostOf(url))) return true;
    for (var i = 0; i < AD_URL_PATTERNS.length; i++) {
      if (AD_URL_PATTERNS[i].test(url)) return true;
    }
    return false;
  }
  /* Registrable-ish site key: last two labels (good enough for popup
     same-site checks; co.uk style hosts just look cross-site, which
     strict mode blocks and the user can whitelist). */
  function siteKey(host) {
    if (!host) return '';
    var parts = String(host).toLowerCase().split('.').filter(Boolean);
    return parts.length <= 2 ? parts.join('.') : parts.slice(-2).join('.');
  }
  function isSameSite(urlA, urlB) {
    var a = siteKey(hostOf(urlA)), b = siteKey(hostOf(urlB));
    return !!a && a === b;
  }
  function isWhitelisted(host, whitelist) {
    if (!host || !whitelist || !whitelist.length) return false;
    host = String(host).toLowerCase();
    return whitelist.some(function (w) { return hostMatches(host, String(w).toLowerCase()); });
  }

  /* Score how much an element looks like a hidden click-trap overlay.
     metrics: {coverage 0..1 of viewport, opacity 0..1, zIndex number,
     position, textLength, hasVisibleBackground, pointerEvents,
     externalLink, cursorPointer, tagName, hasInteractiveChild}
     Returns {score, kill, reasons[]}. A legit modal (visible panel,
     real text, buttons) scores low; an invisible full-screen layer
     with no text scores high. */
  function overlayScore(m, aggressive) {
    var score = 0, reasons = [];
    if (!m) return { score: 0, kill: false, reasons: reasons };
    if (m.position !== 'fixed' && m.position !== 'absolute') {
      return { score: 0, kill: false, reasons: ['not-positioned'] };
    }
    if (m.pointerEvents === 'none') return { score: 0, kill: false, reasons: ['no-pointer-events'] };
    if (m.coverage >= 0.9) { score += 35; reasons.push('covers-viewport'); }
    else if (m.coverage >= 0.6) { score += 25; reasons.push('covers-most'); }
    else if (m.coverage >= 0.35) { score += 12; reasons.push('covers-large-part'); }
    else return { score: 0, kill: false, reasons: ['too-small'] };

    if (m.opacity <= 0.05) { score += 35; reasons.push('invisible'); }
    else if (m.opacity <= 0.3) { score += 20; reasons.push('near-invisible'); }
    if (!m.hasVisibleBackground) { score += 15; reasons.push('transparent-bg'); }
    if (!m.textLength) { score += 15; reasons.push('no-text'); }
    else if (m.textLength < 20) { score += 6; reasons.push('almost-no-text'); }
    if (m.zIndex >= 100000) { score += 15; reasons.push('huge-z-index'); }
    else if (m.zIndex >= 9999) { score += 10; reasons.push('high-z-index'); }
    else if (m.zIndex >= 1000) { score += 5; reasons.push('raised-z-index'); }
    if (m.externalLink) { score += 20; reasons.push('external-link'); }
    if (m.cursorPointer) { score += 5; reasons.push('cursor-pointer'); }
    if (m.tagName === 'IFRAME') { score += 10; reasons.push('iframe-layer'); }
    /* A real dialog has visible content and controls — protect it. */
    if (m.hasInteractiveChild && m.textLength >= 20 && m.hasVisibleBackground) {
      score -= 45; reasons.push('looks-like-real-dialog');
    }
    if (m.hasMediaChild && m.opacity > 0.9) {
      score -= 35; reasons.push('visible-media-panel');
    }
    /* A visible video-player iframe / embed is content, not a trap.
       Ad iframes are already removed by the ad-URL check; a visible
       frame or a container holding one must never be killed here —
       that was the v1.0.4 bug that ate anime-site players. */
    if (m.opacity > 0.05 && (m.tagName === 'IFRAME' || m.hasFrameChild)) {
      return { score: 0, kill: false, reasons: ['visible-player-frame'] };
    }
    /* Visible play-button overlay over a player (svg icon / play label). */
    if (m.opacity > 0.05 && (m.hasSvgChild ||
        /play|player|video|jwplayer|plyr|vjs/i.test(m.labelText || ''))) {
      score -= 60; reasons.push('visible-play-overlay');
    }
    if (m.opacity > 0.9 && m.hasVisibleBackground && m.textLength >= 40) {
      score -= 30; reasons.push('visible-content-panel');
    }
    var threshold = aggressive ? 50 : 60;
    return { score: score, kill: score >= threshold, reasons: reasons };
  }



  /* Download-gateway / shortlink transit domains (Nexaflox/fifadekho
     seen live in the myflixbd download chain, 2026-12-20). These are
     NOT blocked going forward — the user needs them to reach the file —
     but Back should skip them instead of reloading their ads. */
  var TRANSIT_DOMAINS = [
    'fifadekho.com','ouo.io','ouo.press','linkvertise.com','adf.ly',
    'shrinkme.io','shrinkearn.com','exe.io','fc.lc','bc.vc','shorte.st',
    'gplinks.co','gplinks.in','droplink.co','link1s.com','za.gl',
    'short.am','mboost.me','boost.ink','sub2unlock.com','rekonise.com'
  ];
  function isTransitUrl(url) {
    var host = hostOf(url);
    if (!host) return false;
    for (var i = 0; i < TRANSIT_DOMAINS.length; i++) {
      if (hostMatches(host, TRANSIT_DOMAINS[i])) return true;
    }
    return false;
  }

  /* Back-button history trap (seen live on myflixbd.to, 2026-12-20):
     on load the page replaceState()s to a random /#!/Token hash, then
     pushState()s the clean URL back. Pressing Back lands on the token
     entry, the page "fixes" the URL, and the user is stuck on the same
     page (or the popstate handler opens an ad tab). Block the trap
     entries from being created in the first place. */
  function isHashTokenUrl(url) {
    try {
      var hash = new URL(url).hash;
      var m = hash.match(/^#!\/([A-Za-z0-9_-]{8,})$/);
      if (!m) return false;
      var t = m[1];
      /* random token = mixed case + digit; a real route name is not */
      return /[0-9]/.test(t) && /[A-Z]/.test(t) && /[a-z]/.test(t);
    } catch (e) { return false; }
  }
  function stripHash(url) {
    try { var u = new URL(url); u.hash = ''; return u.href; }
    catch (e) { return url || ''; }
  }
  /* ctx: {method:'push'|'replace', targetUrl, currentUrl,
     hasUserGesture, msSincePopstate (null if none), settings} */
  function historyDecision(ctx) {
    var s = ctx.settings || DEFAULTS;
    if (!s.enabled || !s.popupBlocker) return { allow: true, reason: 'blocker-off' };
    if (ctx.hasUserGesture) return { allow: true, reason: 'gesture' };
    var target = ctx.targetUrl || '', current = ctx.currentUrl || '';
    if (isHashTokenUrl(target) && !isHashTokenUrl(current)) {
      return { allow: false, reason: 'hash-token-trap' };
    }
    if (ctx.method === 'push' && target && target === current) {
      return { allow: false, reason: 'same-url-push' };
    }
    if (ctx.msSincePopstate != null && ctx.msSincePopstate < 1000 &&
        stripHash(target) === stripHash(current)) {
      return { allow: false, reason: 'popstate-rearm' };
    }
    return { allow: true, reason: 'allowed' };
  }

  /* Decide a window.open() call.
     ctx: {url, pageUrl, settings, hasUserGesture, msSinceLastOpen, opensThisSecond}
     Returns {allow, reason}. */
  function popupDecision(ctx) {
    var s = ctx.settings || DEFAULTS;
    if (!s.enabled || !s.popupBlocker) return { allow: true, reason: 'blocker-off' };
    var url = ctx.url || '';
    if (!url || url === 'about:blank') {
      /* about:blank popups are the classic popunder shell: the ad URL is
         written into it a moment later. Block unless a real gesture and
         strict mode is off. */
      if (s.strictRedirect) return { allow: false, reason: 'blank-popunder-shell' };
      return ctx.hasUserGesture
        ? { allow: true, reason: 'blank-with-gesture' }
        : { allow: false, reason: 'blank-no-gesture' };
    }
    if (isAdUrl(url)) return { allow: false, reason: 'ad-url' };
    if (ctx.opensThisSecond >= 2) return { allow: false, reason: 'popup-burst' };
    if (!ctx.hasUserGesture) return { allow: false, reason: 'no-user-gesture' };
    if (!isSameSite(url, ctx.pageUrl) && s.strictRedirect) {
      return { allow: false, reason: 'cross-site-strict' };
    }
    return { allow: true, reason: 'allowed' };
  }

  global.AdShieldCore = {
    DEFAULTS: DEFAULTS, AD_DOMAINS: AD_DOMAINS, AD_URL_PATTERNS: AD_URL_PATTERNS,
    hostOf: hostOf, isAdDomain: isAdDomain, isAdUrl: isAdUrl,
    siteKey: siteKey, isSameSite: isSameSite, isWhitelisted: isWhitelisted,
    overlayScore: overlayScore, popupDecision: popupDecision,
    historyDecision: historyDecision, isHashTokenUrl: isHashTokenUrl,
    TRANSIT_DOMAINS: TRANSIT_DOMAINS, isTransitUrl: isTransitUrl
  };
})(typeof window !== 'undefined' ? window : globalThis);
