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

/* Back-button ad skip: if Back/Forward lands on a known ad/redirect
   domain already sitting in the tab history, step back again so the
   user does not land on the ad page. Capped to avoid loops. */
try { importScripts('core.js'); } catch (e) { /* core optional here */ }
var backSkips = {};
if (chrome.webNavigation && chrome.webNavigation.onCommitted) {
  chrome.webNavigation.onCommitted.addListener(async function (details) {
    if (details.frameId !== 0) return;
    var quals = details.transitionQualifiers || [];
    if (quals.indexOf('forward_back') < 0) {
      backSkips[details.tabId] = 0;
      return;
    }
    var Core = (typeof AdShieldCore !== 'undefined') ? AdShieldCore : null;
    if (!Core || !Core.isAdUrl(details.url)) return;
    var items = await chrome.storage.sync.get(DEFAULTS);
    if (!items.enabled || Core.isWhitelisted(Core.hostOf(details.url), items.whitelist)) return;
    backSkips[details.tabId] = (backSkips[details.tabId] || 0) + 1;
    if (backSkips[details.tabId] > 5) return;
    try { await chrome.tabs.goBack(details.tabId); } catch (e) { /* no earlier entry */ }
  });
}

syncRuleset();
