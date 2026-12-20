'use strict';

var DEFAULTS = {
  enabled: true, overlayKiller: true, popupBlocker: true,
  strictRedirect: true, cosmetic: true, aggressive: false,
  liteMode: false, whitelist: []
};
var TOGGLES = [
  ['enabled', 'AdShield on', 'Master switch, including network ad blocking.'],
  ['overlayKiller', 'Hidden overlay killer',
   'Removes invisible full-screen layers that steal your click.'],
  ['popupBlocker', 'Popup & redirect guard',
   'Blocks popunders, hidden redirect links and fake form submits.'],
  ['strictRedirect', 'Strict redirect mode',
   'Also blocks cross-site popups opened by a real click. Turn off if a login or payment popup breaks.'],
  ['cosmetic', 'Hide visible ads', 'Hides banners, ad slots and sponsored blocks.'],
  ['liteMode', 'Lite mode (old PC)',
   'For old/low-power PCs: slower background scans, lazy-load images, pause muted background videos. Protection stays on.'],
  ['aggressive', 'Aggressive mode',
   'Lower overlay threshold, sticky/floating ads, anti-adblock walls. May hide real dialogs on some sites.']
];

var settings = Object.assign({}, DEFAULTS);
var currentHost = '';

function render() {
  var wrap = document.getElementById('toggles');
  wrap.innerHTML = '';
  TOGGLES.forEach(function (t) {
    var key = t[0];
    var row = document.createElement('div');
    row.className = 'row';
    var text = document.createElement('div');
    var label = document.createElement('div');
    label.className = 'label'; label.textContent = t[1];
    var hint = document.createElement('div');
    hint.className = 'hint'; hint.textContent = t[2];
    text.appendChild(label); text.appendChild(hint);

    var sw = document.createElement('label');
    sw.className = 'switch';
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!settings[key];
    input.addEventListener('change', function () {
      settings[key] = input.checked;
      var patch = {}; patch[key] = input.checked;
      chrome.storage.sync.set(patch);
    });
    var track = document.createElement('span');
    track.className = 'track';
    sw.appendChild(input); sw.appendChild(track);

    row.appendChild(text); row.appendChild(sw);
    wrap.appendChild(row);
  });

  document.getElementById('host').textContent = currentHost || '(no site)';
  var paused = currentHost && settings.whitelist.some(function (w) {
    return currentHost === w || currentHost.endsWith('.' + w);
  });
  var btn = document.getElementById('whitelistBtn');
  btn.textContent = paused
    ? 'Resume AdShield on this site'
    : 'Pause AdShield on this site';
  btn.disabled = !currentHost;
}

document.getElementById('whitelistBtn').addEventListener('click', function () {
  if (!currentHost) return;
  var list = settings.whitelist.slice();
  var matching = list.filter(function (w) {
    return currentHost === w || currentHost.endsWith('.' + w);
  });
  if (matching.length) {
    list = list.filter(function (w) { return matching.indexOf(w) < 0; });
  } else {
    list.push(currentHost);
  }
  settings.whitelist = list;
  chrome.storage.sync.set({ whitelist: list }, render);
});

chrome.storage.sync.get(DEFAULTS, function (items) {
  settings = Object.assign({}, DEFAULTS, items || {});
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    try {
      currentHost = tabs && tabs[0] && tabs[0].url
        ? new URL(tabs[0].url).hostname : '';
    } catch (e) { currentHost = ''; }
    render();
    if (tabs && tabs[0]) {
      chrome.action.getBadgeText({ tabId: tabs[0].id }, function (text) {
        document.getElementById('tabCount').textContent = text || '0';
      });
    }
  });
});
chrome.storage.local.get({ totalBlocked: 0 }, function (items) {
  document.getElementById('totalCount').textContent =
    String((items && items.totalBlocked) || 0);
});
