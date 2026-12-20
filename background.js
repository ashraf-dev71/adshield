/* AdShield background service worker:
   - master switch enables/disables the declarativeNetRequest ruleset
   - per-tab blocked counter shown as the toolbar badge
   - lifetime total kept in storage for the popup */
'use strict';

var DEFAULTS = {
  enabled: true, overlayKiller: true, popupBlocker: true,
  strictRedirect: true, cosmetic: true, aggressive: false, whitelist: []
};
var tabCounts = {};

async function syncRuleset() {
  var items = await chrome.storage.sync.get(DEFAULTS);
  var on = !!items.enabled;
  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      on ? { enableRulesetIds: ['adshield_rules'] }
         : { disableRulesetIds: ['adshield_rules'] });
  } catch (e) { /* ruleset already in that state */ }
  chrome.action.setBadgeBackgroundColor({ color: on ? '#2b6cb0' : '#718096' });
}

chrome.runtime.onInstalled.addListener(async function () {
  var items = await chrome.storage.sync.get(null);
  var seed = {};
  Object.keys(DEFAULTS).forEach(function (k) {
    if (items[k] === undefined) seed[k] = DEFAULTS[k];
  });
  if (Object.keys(seed).length) await chrome.storage.sync.set(seed);
  syncRuleset();
});
chrome.runtime.onStartup.addListener(syncRuleset);
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area === 'sync' && changes.enabled) syncRuleset();
});

chrome.runtime.onMessage.addListener(function (msg, sender) {
  if (!msg || msg.type !== 'adshield-blocked') return;
  var n = Math.max(1, msg.n || 1);
  var tabId = sender.tab && sender.tab.id;
  if (tabId !== undefined) {
    tabCounts[tabId] = (tabCounts[tabId] || 0) + n;
    chrome.action.setBadgeText({
      tabId: tabId,
      text: tabCounts[tabId] > 999 ? '999+' : String(tabCounts[tabId])
    });
  }
  chrome.storage.local.get({ totalBlocked: 0 }, function (items) {
    chrome.storage.local.set({ totalBlocked: (items.totalBlocked || 0) + n });
  });
});

chrome.tabs.onRemoved.addListener(function (tabId) { delete tabCounts[tabId]; });
chrome.tabs.onUpdated.addListener(function (tabId, info) {
  if (info.status === 'loading') {
    tabCounts[tabId] = 0;
    chrome.action.setBadgeText({ tabId: tabId, text: '' });
  }
});

/* Back-button ad/transit skip: download chains hop through gateway
   sites (myflixbd -> fifadekho/Nexaflox -> file host). Pressing Back
   used to reload every gateway and its ads. Now Back landing on a
   known ad domain, a known download gateway, or a page that was only
   a quick cross-site hop in a chain steps back again. Capped. */
try { importScripts('core.js'); } catch (e) { /* core optional here */ }
var backSkips = {};
var tabTrail = {};   // tabId -> {url, host, at, chain}
var transitUrls = {}; // tabId -> {url: true}
if (chrome.webNavigation && chrome.webNavigation.onCommitted) {
  chrome.webNavigation.onCommitted.addListener(async function (details) {
    if (details.frameId !== 0) return;
    var Core = (typeof AdShieldCore !== 'undefined') ? AdShieldCore : null;
    if (!Core) return;
    var quals = details.transitionQualifiers || [];
    var host = Core.hostOf(details.url);
    if (quals.indexOf('forward_back') < 0) {
      backSkips[details.tabId] = 0;
      var prev = tabTrail[details.tabId];
      var now = Date.now();
      var chain = 0;
      if (prev && prev.host && host && prev.host !== host && now - prev.at < 25000) {
        chain = (prev.chain || 0) + 1;
        /* Second quick cross-site hop in a row: the page we just left
           was a transit gateway, remember it for Back-skip. A single
           quick hop (search result click) is never marked. */
        if (chain >= 2) {
          transitUrls[details.tabId] = transitUrls[details.tabId] || {};
          transitUrls[details.tabId][prev.url] = true;
        }
      }
      tabTrail[details.tabId] = { url: details.url, host: host, at: now, chain: chain };
      return;
    }
    var marked = transitUrls[details.tabId] && transitUrls[details.tabId][details.url];
    if (!marked && !Core.isAdUrl(details.url) && !Core.isTransitUrl(details.url)) return;
    var items = await chrome.storage.sync.get(DEFAULTS);
    if (!items.enabled || Core.isWhitelisted(host, items.whitelist)) return;
    backSkips[details.tabId] = (backSkips[details.tabId] || 0) + 1;
    if (backSkips[details.tabId] > 8) return;
    try { await chrome.tabs.goBack(details.tabId); } catch (e) { /* no earlier entry */ }
  });
  chrome.tabs.onRemoved.addListener(function (tabId) {
    delete tabTrail[tabId]; delete transitUrls[tabId]; delete backSkips[tabId];
  });
}

syncRuleset();
