'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0; const failures = [];
function ok(name, cond) {
  if (cond) { pass++; } else { fail++; failures.push(name); console.log('FAIL:', name); }
}

/* ---- load core in a bare context ---- */
const ctx = { console, URL };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'core.js'), 'utf8'), ctx);
const C = ctx.AdShieldCore;
ok('core loads', !!C);
ok('defaults protective', C.DEFAULTS.enabled && C.DEFAULTS.overlayKiller &&
   C.DEFAULTS.popupBlocker && C.DEFAULTS.strictRedirect && C.DEFAULTS.cosmetic);

/* ---- ad URL detection ---- */
ok('doubleclick blocked', C.isAdUrl('https://securepubads.g.doubleclick.net/gampad/ads'));
ok('popads blocked', C.isAdUrl('https://www.popads.net/popunder/123'));
ok('adsterra subdomain blocked', C.isAdUrl('https://pl123.adsterra.com/banner.js'));
ok('popunder path on unknown domain', C.isAdUrl('https://example.xyz/popunder.js'));
ok('zoneid param', C.isAdUrl('https://example.xyz/go?zoneid=99'));
ok('normal article allowed', !C.isAdUrl('https://www.prothomalo.com/bangladesh/news'));
ok('google search allowed', !C.isAdUrl('https://www.google.com/search?q=admission'));
ok('youtube watch allowed', !C.isAdUrl('https://www.youtube.com/watch?v=abc'));
ok('facebook allowed', !C.isAdUrl('https://www.facebook.com/'));
ok('about:blank not ad-url', !C.isAdUrl('about:blank'));
ok('empty url safe', !C.isAdUrl('') && !C.isAdUrl(null));

/* ---- same-site / whitelist ---- */
ok('same site subdomains', C.isSameSite('https://cdn.example.com/a', 'https://www.example.com/'));
ok('cross site detected', !C.isSameSite('https://evil.xyz/', 'https://example.com/'));
ok('whitelist exact', C.isWhitelisted('example.com', ['example.com']));
ok('whitelist subdomain', C.isWhitelisted('app.example.com', ['example.com']));
ok('whitelist negative', !C.isWhitelisted('other.com', ['example.com']));
ok('whitelist empty', !C.isWhitelisted('example.com', []));

/* ---- overlay scoring: the hidden click-trap ---- */
const trap = { coverage: 1, opacity: 0, zIndex: 2147483647, position: 'fixed',
  textLength: 0, hasVisibleBackground: false, pointerEvents: 'auto',
  externalLink: true, cursorPointer: true, tagName: 'A', hasInteractiveChild: false };
ok('invisible full-screen trap killed', C.overlayScore(trap, false).kill);
const trap2 = { coverage: 0.95, opacity: 0.01, zIndex: 99999, position: 'absolute',
  textLength: 0, hasVisibleBackground: false, pointerEvents: 'auto',
  externalLink: false, cursorPointer: false, tagName: 'DIV', hasInteractiveChild: false };
ok('transparent layer (no link) killed', C.overlayScore(trap2, false).kill);
const modal = { coverage: 1, opacity: 1, zIndex: 1000, position: 'fixed',
  textLength: 240, hasVisibleBackground: true, pointerEvents: 'auto',
  externalLink: false, cursorPointer: false, tagName: 'DIV', hasInteractiveChild: true };
ok('real login modal kept', !C.overlayScore(modal, false).kill);
ok('real modal kept even aggressive', !C.overlayScore(modal, true).kill);
const cookieBar = { coverage: 0.18, opacity: 1, zIndex: 9999, position: 'fixed',
  textLength: 120, hasVisibleBackground: true, pointerEvents: 'auto',
  externalLink: false, cursorPointer: false, tagName: 'DIV', hasInteractiveChild: true };
ok('cookie bar kept (too small)', !C.overlayScore(cookieBar, false).kill);
const header = { coverage: 0.08, opacity: 1, zIndex: 100, position: 'fixed',
  textLength: 80, hasVisibleBackground: true, pointerEvents: 'auto',
  externalLink: false, cursorPointer: false, tagName: 'DIV', hasInteractiveChild: true };
ok('sticky header kept', !C.overlayScore(header, false).kill);
const videoOverlay = { coverage: 0.7, opacity: 1, zIndex: 10, position: 'absolute',
  textLength: 30, hasVisibleBackground: false, pointerEvents: 'auto',
  externalLink: false, cursorPointer: true, tagName: 'DIV', hasInteractiveChild: true };
ok('video player overlay kept', !C.overlayScore(videoOverlay, false).kill);
const noPointer = Object.assign({}, trap, { pointerEvents: 'none' });
ok('pointer-events:none layer kept', !C.overlayScore(noPointer, false).kill);
const staticEl = Object.assign({}, trap, { position: 'static' });
ok('static element kept', !C.overlayScore(staticEl, false).kill);
/* v1.0.5 regression: anime-site player must survive */
const playerFrame = { coverage: 0.65, opacity: 1, zIndex: 10, position: 'absolute',
  textLength: 0, hasVisibleBackground: false, pointerEvents: 'auto',
  externalLink: false, cursorPointer: false, tagName: 'IFRAME',
  hasInteractiveChild: false, hasFrameChild: false, hasSvgChild: false, labelText: '' };
ok('visible player iframe kept', !C.overlayScore(playerFrame, false).kill);
ok('visible player iframe kept aggressive', !C.overlayScore(playerFrame, true).kill);
const playerWrap = { coverage: 0.9, opacity: 1, zIndex: 100, position: 'absolute',
  textLength: 0, hasVisibleBackground: false, pointerEvents: 'auto',
  externalLink: false, cursorPointer: true, tagName: 'DIV',
  hasInteractiveChild: false, hasFrameChild: true, hasSvgChild: false, labelText: 'player-wrap' };
ok('player container kept', !C.overlayScore(playerWrap, false).kill);
const playOverlay = { coverage: 0.9, opacity: 1, zIndex: 1000, position: 'absolute',
  textLength: 0, hasVisibleBackground: false, pointerEvents: 'auto',
  externalLink: false, cursorPointer: true, tagName: 'DIV',
  hasInteractiveChild: false, hasFrameChild: false, hasSvgChild: true, labelText: 'jw-display-icon-container' };
ok('play-button overlay kept', !C.overlayScore(playOverlay, false).kill);
const invisibleFrameTrap = { coverage: 1, opacity: 0, zIndex: 2147483647, position: 'fixed',
  textLength: 0, hasVisibleBackground: false, pointerEvents: 'auto',
  externalLink: true, cursorPointer: true, tagName: 'IFRAME',
  hasInteractiveChild: false, hasFrameChild: false, hasSvgChild: false, labelText: 'video player' };
ok('invisible iframe trap still killed', C.overlayScore(invisibleFrameTrap, false).kill);
const contentSrc = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
ok('cosmetic never hides YouTube skip container',
  !contentSrc.includes("'.ytp-ad-module'") && !contentSrc.includes("'.video-ads'"));

/* ---- popup decisions: every toggle combination ---- */
const S = Object.assign({}, C.DEFAULTS);
const page = 'https://movies.example.com/watch/1';
function dec(url, settings, gesture, burst) {
  return C.popupDecision({ url, pageUrl: page, settings,
    hasUserGesture: !!gesture, msSinceLastOpen: 5000, opensThisSecond: burst || 0 });
}
ok('popunder no-gesture blocked', !dec('https://ads.xyz/land', S, false).allow);
ok('cross-site popup on click blocked (strict)', !dec('https://ads.xyz/land', S, true).allow);
ok('ad-domain popup blocked', !dec('https://popads.net/x', S, true).allow);
ok('about:blank shell blocked (strict)', !dec('about:blank', S, true).allow);
ok('empty open blocked (strict)', !dec('', S, true).allow);
ok('same-site popup on click allowed', dec('https://movies.example.com/help', S, true).allow);
ok('popup burst blocked', !dec('https://movies.example.com/a', S, true, 2).allow);
const noStrict = Object.assign({}, S, { strictRedirect: false });
ok('cross-site allowed when strict off + gesture', dec('https://accounts.google.com/o/oauth', noStrict, true).allow);
ok('cross-site no-gesture still blocked, strict off', !dec('https://ads.xyz/', noStrict, false).allow);
ok('ad-domain blocked even strict off', !dec('https://exoclick.com/x', noStrict, true).allow);
const guardOff = Object.assign({}, S, { popupBlocker: false });
ok('guard off allows everything', dec('https://popads.net/x', guardOff, false).allow);
const masterOff = Object.assign({}, S, { enabled: false });
ok('master off allows everything', dec('https://popads.net/x', masterOff, false).allow);

/* ---- manifest + rules validity ---- */
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
ok('manifest MV3', manifest.manifest_version === 3);
ok('manifest has MAIN + ISOLATED scripts', manifest.content_scripts.length === 2 &&
   manifest.content_scripts[0].world === 'MAIN');
ok('manifest icons exist', [16, 48, 128].every(n =>
   fs.existsSync(path.join(root, manifest.icons[n]))));
const rules = JSON.parse(fs.readFileSync(path.join(root, 'rules.json'), 'utf8'));
ok('rules > 100', rules.length > 100);
ok('rule ids unique', new Set(rules.map(r => r.id)).size === rules.length);
ok('all rules block', rules.every(r => r.action.type === 'block'));
function dnrBlocks(url) {
  const host = new URL(url).hostname;
  return rules.some(r => {
    const f = r.condition.urlFilter;
    if (f) { const d = f.replace('||', '').replace('^', '');
             return host === d || host.endsWith('.' + d); }
    return new RegExp(r.condition.regexFilter, 'i').test(url);
  });
}
ok('DNR blocks popads script', dnrBlocks('https://c1.popads.net/pop.js'));
ok('DNR blocks doubleclick iframe', dnrBlocks('https://googleads.g.doubleclick.net/pagead/ads'));
ok('DNR blocks redirect landing (main_frame)', dnrBlocks('https://www.propellerads.com/landing'));
ok('DNR allows prothomalo', !dnrBlocks('https://www.prothomalo.com/'));
ok('DNR allows youtube', !dnrBlocks('https://www.youtube.com/watch?v=x'));
ok('DNR allows github', !dnrBlocks('https://github.com/ashraf-dev71'));
ok('every core domain has a DNR rule',
   C.AD_DOMAINS.every(d => rules.some(r => r.condition.urlFilter === '||' + d + '^')));

/* ---- syntax-check every shipped JS file ---- */
['core.js', 'inject.js', 'content.js', 'background.js', 'popup.js'].forEach(f => {
  let good = true;
  try { new vm.Script(fs.readFileSync(path.join(root, f), 'utf8')); }
  catch (e) { good = false; console.log('syntax error in', f, e.message); }
  ok('syntax ' + f, good);
});

/* ---- inject.js behaviour with a stubbed page ---- */
(function () {
  const listeners = {};
  const fakeDoc = {
    documentElement: { getAttribute: () => null },
    addEventListener: (t, fn) => { listeners[t] = fn; },
    body: null, createElement: () => ({ setAttribute() {}, remove() {} })
  };
  class FakeHTMLElement {}
  class FakeForm {}
  const win = {
    console, URL, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    document: fakeDoc,
    location: { href: page, hostname: 'movies.example.com' },
    HTMLElement: FakeHTMLElement, HTMLFormElement: FakeForm,
    getComputedStyle: () => ({ opacity: '1' }),
    innerWidth: 1280, innerHeight: 800,
    addEventListener: (t, fn) => { listeners['win:' + t] = fn; },
    dispatchEvent: () => true,
    open: () => 'REAL_WINDOW'
  };
  win.window = win; win.globalThis = win;
  FakeHTMLElement.prototype.click = function () { return 'CLICKED'; };
  FakeForm.prototype.submit = function () { return 'SUBMITTED'; };
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(root, 'core.js'), 'utf8'), win);
  vm.runInContext(fs.readFileSync(path.join(root, 'inject.js'), 'utf8'), win);

  const blocked = win.open('https://popads.net/popunder');
  ok('inject: popunder window.open blocked (dummy returned)',
     blocked !== 'REAL_WINDOW' && blocked.closed === true);
  ok('inject: dummy window survives blur/focus pokes',
     (blocked.blur(), blocked.focus(), blocked.document.write('x'), true));
  const blank = win.open('about:blank', '_blank');
  ok('inject: about:blank popunder shell blocked', blank !== 'REAL_WINDOW');

  const a = new FakeHTMLElement();
  a.tagName = 'A';
  a.getAttribute = k => ({ href: 'https://exoclick.com/click', target: '_blank' })[k] || null;
  ok('inject: synthetic click on hidden ad link blocked', a.click() === undefined);
  const good = new FakeHTMLElement();
  good.tagName = 'A';
  good.getAttribute = k => ({ href: 'https://movies.example.com/next', target: '_self' })[k] || null;
  ok('inject: normal link click passes', good.click() === 'CLICKED');

  const form = new FakeForm();
  form.getAttribute = k => ({ action: 'https://hilltopads.com/go', target: '_blank' })[k] || null;
  ok('inject: hidden form redirect blocked', form.submit() === undefined);
  const goodForm = new FakeForm();
  goodForm.getAttribute = k => ({ action: '/search', target: '' })[k] || null;
  ok('inject: normal form submit passes', goodForm.submit() === 'SUBMITTED');
})();


/* ---- round 2: audit fixes ---- */
const lightbox = { coverage: 1, opacity: 1, zIndex: 9999, position: 'fixed',
  textLength: 12, hasVisibleBackground: true, pointerEvents: 'auto',
  externalLink: false, cursorPointer: false, tagName: 'DIV',
  hasInteractiveChild: true, hasMediaChild: true };
ok('photo lightbox kept (normal)', !C.overlayScore(lightbox, false).kill);
ok('photo lightbox kept (aggressive)', !C.overlayScore(lightbox, true).kill);
const onesignal = rules.find(r => r.condition.urlFilter === '||onesignal.com^');
ok('onesignal main page not blocked',
   onesignal && !onesignal.condition.resourceTypes.includes('main_frame'));
const popads = rules.find(r => r.condition.urlFilter === '||popads.net^');
ok('popads redirect landing blocked (main_frame)',
   popads && popads.condition.resourceTypes.includes('main_frame'));


/* ---- back-button history trap (myflixbd.to pattern) ---- */
const trapBase = { settings: C.DEFAULTS, hasUserGesture: false, msSincePopstate: null };
ok('hash-token replace blocked', !C.historyDecision({ ...trapBase, method: 'replace',
  targetUrl: 'https://myflixbd.to/#!/zWhwKNx3UZ9wN6', currentUrl: 'https://myflixbd.to/' }).allow);
ok('same-url push blocked', !C.historyDecision({ ...trapBase, method: 'push',
  targetUrl: 'https://myflixbd.to/', currentUrl: 'https://myflixbd.to/' }).allow);
ok('popstate re-arm blocked', !C.historyDecision({ ...trapBase, method: 'replace',
  targetUrl: 'https://myflixbd.to/', currentUrl: 'https://myflixbd.to/#!/zWhwKNx3UZ9wN6',
  msSincePopstate: 5 }).allow);
ok('normal SPA push allowed', C.historyDecision({ ...trapBase, method: 'push',
  targetUrl: 'https://example.com/watch/2', currentUrl: 'https://example.com/watch/1' }).allow);
ok('hash route name allowed', C.historyDecision({ ...trapBase, method: 'replace',
  targetUrl: 'https://example.com/#!/dashboard', currentUrl: 'https://example.com/' }).allow);
ok('gesture push allowed', C.historyDecision({ ...trapBase, method: 'push', hasUserGesture: true,
  targetUrl: 'https://example.com/', currentUrl: 'https://example.com/' }).allow);
ok('clean-url replace on load allowed', C.historyDecision({ ...trapBase, method: 'replace',
  targetUrl: 'https://example.com/page', currentUrl: 'https://example.com/page?utm=x' }).allow);


/* ---- download-gateway transit (back-skip only, never forward-block) ---- */
ok('fifadekho is transit', C.isTransitUrl('https://fifadekho.com/20h1gbh1/'));
ok('fifadekho not ad-blocked forward', !C.isAdUrl('https://fifadekho.com/20h1gbh1/'));
ok('myflixbd not transit', !C.isTransitUrl('https://myflixbd.to/movie/x/'));
ok('ouo transit', C.isTransitUrl('https://ouo.io/abc123'));

console.log('\n' + pass + '/' + (pass + fail) + ' passed' +
  (fail ? ' — FAILURES: ' + failures.join(', ') : ''));
process.exit(fail ? 1 : 0);
