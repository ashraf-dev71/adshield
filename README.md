<p align="center">
  <img src="icons/icon128.png" width="112" height="112" alt="AdShield — Aurora AD-Block icon">
</p>

<h1 align="center">AdShield</h1>

<p align="center">
  <b>Hidden Ad &amp; Redirect Blocker for Chrome</b><br>
  Click the content — not the invisible ad hiding on top of it.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.1.0-22d3ee" alt="Version 1.1.0">
  <img src="https://img.shields.io/badge/Manifest-V3-3b82f6" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Chrome-extension-34d399" alt="Chrome extension">
  <img src="https://img.shields.io/badge/tests-80%2F80%20passing-a855f7" alt="Tests 80/80 passing">
  <img src="https://img.shields.io/badge/license-MIT-ec4899" alt="MIT License">
  <img src="https://img.shields.io/badge/made%20in-Bangladesh-006a4e" alt="Made in Bangladesh">
</p>

---

## The problem

On some websites you click a video, a download button, or an article —
and instead of opening the content, the browser jumps to a completely
different website. That is the **hidden-ad trick**: an invisible
full-screen layer sits on top of the page, steals your first click, and
fires a popunder or redirect ad.

AdShield was built to stop exactly that. It removes the invisible
layer before you click, blocks the ad domains at network level, and
guards the popup tricks those sites use — so your click lands on the
real button underneath.

## Features

| Layer | What it does |
| --- | --- |
| 🛡️ **Network blocking** | 127 known ad / popunder / redirect domains (PopAds, PropellerAds, Adsterra, ExoClick, DoubleClick, Taboola, …) blocked by Chrome itself via Declarative Net Request — including redirect landings on popunder domains |
| 👻 **Hidden overlay killer** | Invisible or transparent full-screen click-trap layers are scored (coverage, opacity, z-index, link target, text) and removed. Real dialogs, cookie bars, video players, play-button overlays and photo lightboxes are explicitly protected |
| 🚫 **Popup & redirect guard** | `window.open` popunders (including the `about:blank` shell trick), synthetic clicks on hidden ad links, and hidden form redirects are stopped. **Strict mode** (default ON) blocks cross-site popups even on a real click — that is exactly how click-redirect ads work |
| 🎨 **Cosmetic hiding** | Visible banners, ad slots and sponsored blocks are hidden (Google ads, Taboola/Outbrain, YouTube ad slots, …) |
| ⏸️ **Per-site pause** | Whitelist any site from the popup when you want AdShield off there |
| 🪶 **Lite mode (old PC)** | Built for very old PCs (e.g. HP Pavilion g4, AMD A4): slower background scans, lazy-load off-screen images, pause muted background videos, no glass-blur effects, YouTube quality capped at 480p so video plays smoothly instead of stuttering |
| 🔢 **Blocked counter** | Toolbar badge shows how many popups/overlays/frames were caught on the tab |

## Install (PC Chrome)

1. Download this repository: **Code → Download ZIP** (top of this page).
2. Unzip it anywhere you like.
3. Open `chrome://extensions` in Chrome.
4. Turn on **Developer mode** (top-right corner).
5. Click **Load unpacked** and select the unzipped folder — the one
   containing `manifest.json`.
6. Pin AdShield from the puzzle-piece 🧩 menu, then reload your open tabs.

> Chrome may warn about a self-installed extension. That is normal for
> extensions outside the Chrome Web Store. Load-unpacked is the reliable
> route; a `.crx` from outside the store is often blocked by Chrome.

**Updating:** download the latest ZIP, replace the old folder's files,
then press the reload icon on the AdShield card in `chrome://extensions`.
Your settings are preserved.

## Settings (popup switches)

| Switch | Default | What it controls |
| --- | --- | --- |
| AdShield on | ON | Master switch (also turns network rules off/on) |
| Hidden overlay killer | ON | Invisible click-trap layers |
| Popup & redirect guard | ON | Popunders / hidden redirect links |
| Strict redirect mode | ON | Block cross-site popups even on a real click. If a site's login/payment popup stops working, turn this off or pause AdShield on that site |
| Hide visible ads | ON | Banners and ad slots |
| Lite mode (old PC) | OFF | Old/low-power PCs: scan throttle 700ms→2000ms, lazy images, background-video pause, backdrop-blur off, YouTube capped at 480p. Protection stays on |
| Aggressive mode | OFF | Lower overlay threshold, sticky/floating ads, anti-adblock walls. May hide a real dialog on some sites |
| Pause on this site | — | Whitelist for the current site |

Reload the page after changing a switch. Network-blocked requests are
silent in Chrome, so the badge counts only popups/overlays/frames caught
on the page.

## Privacy

AdShield collects **nothing**. No analytics, no tracking, no accounts,
no data leaves your browser. Settings are stored locally with Chrome's
storage API.

| Permission | Why it is needed |
| --- | --- |
| `declarativeNetRequest` | Block known ad/popunder domains at network level |
| `storage` | Save your switches and per-site pause list |
| `tabs` | Show the blocked count badge per tab and read the current site for the pause button |
| Host access (`<all_urls>`) | Hidden overlays can appear on any site, so the overlay killer must run everywhere. It only inspects page structure — it never reads form values or sends page content anywhere |

## Honest limits

No blocker is literally 100%, and AdShield does not pretend to be:

- A brand-new ad domain that serves the redirect from the site's own
  domain can slip through until it is added to the list. The overlay and
  popup layers catch most of those.
- YouTube/Facebook in-stream video ads come from their own domain, so
  network rules cannot block them. Visible ad slots are hidden; the
  video ad itself may still play.
- Strict mode also blocks some legitimate cross-site popups (OAuth
  login, payment). Whitelist that site or turn Strict off.

## How it works

```
manifest.json          Manifest V3 entry point
├─ rules.json          130 Declarative Net Request rules (network layer)
├─ background.js       Service worker: badge counter, rules on/off
├─ core.js             Shared logic: ad domains, overlay scoring,
│                      popup decisions (MAIN world copy)
├─ core-isolated.js    Same logic for the isolated content-script world
├─ inject.js           MAIN-world guard: window.open, synthetic clicks,
│                      form redirects, invisible anchor clicks
├─ content.js          Isolated-world: cosmetic CSS, overlay/iframe
│                      hunting with a throttled MutationObserver
├─ popup.html/.js      Toolbar popup: switches, pause, counter
└─ icons/              Aurora AD-Block icon (PNG 16/32/48/128)
```

The overlay killer is deliberately conservative: an element must look
like a trap on several signals at once (covers most of the viewport,
invisible or transparent, no real text, high z-index, external link)
before it is removed — and a visible video-player iframe, player
container, or play-button overlay is **never** removed.

## Development & tests

```bash
node tests/test.js
```

80 checks: ad-URL detection, overlay scoring (click-trap killed; modal,
cookie bar, video player, play overlay and lightbox kept), every
popup-toggle combination, DNR rule matching, manifest/icon validity,
and `inject.js` behaviour against a stubbed page. Releases are also
test-driven in a real Chrome against a demo click-trap page and a fake
anime-player page before publishing.

## Changelog

### v1.1.0 — 2026-12-20
- **Lite mode (old PC)** for very old hardware (HP Pavilion g4 / AMD A4):
  background scan throttle 700ms→2000ms with a candidate cap, no
  scroll-triggered scans, off-screen images lazy-loaded, muted looping
  background videos paused, non-main videos preload=none, glass
  backdrop-blur disabled, ad-domain prefetch/prerender removed, and
  YouTube playback capped at 480p (720p+ VP9/AV1 software decoding is
  what makes old CPUs stutter).

### v1.0.6 — 2026-12-20
- **Fixed:** YouTube ad Skip button disappeared — cosmetic hiding was
  removing `.ytp-ad-module`/`.video-ads`, which contain the Skip button.
  Those selectors are gone; feed ad slots are still hidden.

### v1.0.5 — 2026-12-20
- **Fixed:** anime-site video player was being removed by the overlay
  killer (player iframe scored as a hidden layer). Visible player
  frames, player containers and play-button overlays are now protected;
  invisible traps are still killed.
- **Fixed:** toolbar icon showed Chrome's default icon (SVG icons are
  not supported on all Chrome versions). Icon is now PNG 16/32/48/128.

### v1.0.4 — 2026-12-20
- Aurora AD-Block icon (chosen from three designs), aurora popup accents,
  creator identity in popup and manifest.

### v1.0.3 — 2026-12-20
- First public release on GitHub. Creator section, complete ZIP download
  from the repository.

### v1.0.2 — 2026-12-20
- Fixed overlay killer not running in real Chrome (shared core file
  across MAIN/isolated worlds).
- Fixed `about:blank` iframe popunder bypass found on a real anime site;
  added `match_about_blank` / `match_origin_as_fallback` and the popunder
  domain to the blocklist. Verified: click no longer opens an ad tab.

## Creator

<p>
  <b>Ashraf Hosen Jubaed</b> — Bangladeshi developer building practical
  tools for real hardware and real users.
</p>

- GitHub: [@ashraf-dev71](https://github.com/ashraf-dev71)
- Website: [ashraf-dev71.tech](https://ashraf-dev71.tech)
- Other projects: **NoAd Music** (ad-free music app), **CheckHost**
  (IP/DNS/WHOIS checker), **NetPulse** (speed test), **ResumeGenie**
  (CV, ID card & certificate maker)

AdShield exists because clicking content on some sites redirected to
hidden ads instead of opening the content. If it saves you from those
redirects, a ⭐ on this repository is appreciated.

## License

[MIT](LICENSE) © 2026 Ashraf Hosen Jubaed
