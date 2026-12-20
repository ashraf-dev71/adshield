<p align="center"><img src="icon.svg" width="96" height="96" alt="AdShield Aurora AD-Block icon"></p>

# AdShield — Hidden Ad & Redirect Blocker v1.0.5

Chrome extension (Manifest V3) that blocks the hidden-ad trick: you click
the content, an invisible layer steals the click, and you land on another
website.

## What it blocks (4 layers)

1. **Network rules** — 127 known ad / popunder / redirect domains
   (PopAds, PropellerAds, Adsterra, ExoClick, DoubleClick, Taboola, …)
   are blocked by Chrome itself before they load, including redirect
   landings on popunder domains.
2. **Hidden overlay killer** — invisible or transparent full-screen
   layers with no real content are detected by size + opacity +
   z-index + link target and removed, so your click reaches the real
   button underneath. Real dialogs, cookie bars, video players and
   photo lightboxes are protected by the scoring.
3. **Popup & redirect guard** — `window.open` popunders (including the
   `about:blank` shell trick), synthetic clicks on hidden ad links,
   and hidden form redirects are stopped. In **Strict mode** (default
   ON) cross-site popups are blocked even when a real click triggers
   them — that is exactly how click-redirect ads work.
4. **Cosmetic hiding** — visible banners, ad slots and sponsored
   blocks are hidden (Google ads, Taboola/Outbrain, YouTube ad slots…).

## Install (PC Chrome)

1. Download the ZIP from GitHub (**Code → Download ZIP**) and unzip it — or unzip `AdShield-v1.0.5.zip`.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and choose the unzipped folder (the one containing `manifest.json`).
5. Pin AdShield from the puzzle-piece menu. Reload any open tabs.

Chrome may warn about a self-installed extension — that is normal for
extensions outside the Web Store. Load-unpacked is the reliable route;
a `.crx` from outside the store is often blocked by Chrome.

## Popup switches

- **AdShield on** — master switch (also turns network rules off/on).
- **Hidden overlay killer** — invisible click-trap layers.
- **Popup & redirect guard** — popunders / hidden redirect links.
- **Strict redirect mode** — block cross-site popups even on a real
  click. If a site's login/payment popup stops working, turn this off
  or pause AdShield on that site.
- **Hide visible ads** — banners and ad slots.
- **Aggressive mode** — lower overlay threshold, sticky/floating ads,
  anti-adblock walls. May hide a real dialog on some sites.
- **Pause on this site** — whitelist for the current site.

Reload the page after changing a switch. The toolbar badge shows how
many popups/overlays/frames were caught on the tab (network-blocked
requests are silent in Chrome and not counted).

## Creator

**Ashraf Hosen Jubaed** — Bangladeshi developer building practical tools
for real hardware and real users.

- GitHub: [@ashraf-dev71](https://github.com/ashraf-dev71)
- Website: [ashraf-dev71.tech](https://ashraf-dev71.tech)
- Other projects: NoAd Music, CheckHost, NetPulse, ResumeGenie

AdShield was built because clicking content on some sites redirected to
hidden ads instead of opening the content. Updates are published in this
repository — download the latest ZIP from **Code → Download ZIP**, unzip,
and load the folder again in `chrome://extensions` (or press the reload
icon on the AdShield card after replacing the files).

## Honest limits

- No blocker is literally 100%: a brand-new ad domain that serves the
  redirect from the site's own domain can still slip through until it
  is added to the list. The overlay + popup layers catch most of those.
- YouTube/Facebook in-stream video ads come from their own domain, so
  network rules cannot block them; visible ad slots are hidden, the
  video ad itself may still play.
- Strict mode will also block some legitimate cross-site popups
  (OAuth login, payment). Whitelist that site or turn Strict off.

## Tests

`node tests/test.js` — 69 checks: ad-URL detection, overlay scoring
(click-trap killed; modal/cookie bar/video overlay/lightbox kept),
every popup-toggle combination, DNR rule matching, syntax of all
files, and inject.js behaviour against a stubbed page
(popunder blocked, normal link/form allowed).
