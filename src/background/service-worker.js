/**
 * DarkModeJutsu — Background Service Worker
 *
 * Handles messaging between popup / content-scripts, manages storage,
 * updates the browser-action badge, and responds to keyboard shortcuts.
 *
 * @module background/service-worker
 */

import { MESSAGES, DEFAULTS, ENGINES, THEMES } from '../shared/constants.js';
import {
  getSettings,
  saveSettings,
  getSiteOverride,
  setSiteOverride,
  saveCustomTheme,
  onSettingsChanged,
} from '../shared/storage.js';
import { syncRemoteFixes, getRemoteFixesCache } from '../shared/remote-fixes.js';
import { onMessage, authorizeServiceWorkerAction, getSenderHostname } from '../shared/messaging.js';
import { validateAndSanitizeSettings, isValidHostname, matchesDomainPattern } from '../shared/settings-schema.js';
import { resolveReaderSettings } from '../content/handlers/reader-mode.js';

const VALID_ENGINE_SET = new Set(Object.values(ENGINES));
const VALID_THEME_SET = new Set(Object.values(THEMES));

/**
 * Restricts chrome.storage.local strictly to trusted extension contexts
 * (service worker, popup, options) so content scripts never have direct storage access.
 */
async function enforceTrustedStorageAccess() {
  try {
    if (chrome.storage?.local?.setAccessLevel) {
      await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    }
  } catch (err) {
    console.warn('[DarkModeJutsu] setAccessLevel failed:', err);
  }
}

/**
 * Extracts a minimal, domain-scoped configuration snapshot for a single tab.
 * Prevents leaking other websites' overrides, custom CSS, or unrelated settings to content scripts.
 *
 * @param {string} hostname
 * @param {object} settings
 * @param {object} [remoteCache]
 * @returns {object}
 */
function buildScopedTabConfig(hostname, settings, remoteCache) {
  const cleanHost = typeof hostname === 'string' ? hostname.trim().toLowerCase() : '';
  const siteOverride = cleanHost && settings.siteOverrides?.[cleanHost] ? settings.siteOverrides[cleanHost] : null;
  const effectiveTheme = siteOverride?.theme ?? settings.theme;
  const effectiveEngine = siteOverride?.engine ?? settings.engine;
  const effectiveEnabled = siteOverride?.enabled ?? settings.enabled;

  let remoteFixCss = null;
  if (cleanHost && remoteCache?.fixes && typeof remoteCache.fixes === 'object') {
    for (const [pattern, css] of Object.entries(remoteCache.fixes)) {
      if (typeof css === 'string' && matchesDomainPattern(cleanHost, pattern)) {
        remoteFixCss = css;
        break;
      }
    }
  }

  return {
    hostname: cleanHost,
    enabled: !!effectiveEnabled,
    engine: effectiveEngine,
    theme: effectiveTheme,
    highContrast: !!settings.highContrast,
    contrast: settings.contrast,
    brightness: settings.brightness,
    dimImages: !!settings.dimImages,
    customTheme: settings.customThemes?.[effectiveTheme] || null,
    customCss: (cleanHost && settings.customCss?.[cleanHost]) || '',
    siteOverride,
    shortcuts: settings.shortcuts,
    readerSettings: settings.readerSettings,
    remoteFixCss
  };
}

/* ------------------------------------------------------------------ */
/*  Badge helpers                                                      */
/* ------------------------------------------------------------------ */

/** Theme-accent colour used for the "enabled" badge. */
const BADGE_ACCENT = '#bd93f9';
const BADGE_GRAY   = '#666666';

/**
 * Update the extension's browser-action badge to reflect current state.
 *
 * @param {boolean} enabled - Whether dark mode is currently enabled.
 */
async function updateBadge(enabled) {
  try {
    if (enabled) {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setBadgeBackgroundColor({ color: BADGE_ACCENT });
    } else {
      await chrome.action.setBadgeText({ text: 'OFF' });
      await chrome.action.setBadgeBackgroundColor({ color: BADGE_GRAY });
    }
  } catch (err) {
    console.warn('[DarkModeJutsu] badge update failed:', err);
  }
}

/* ------------------------------------------------------------------ */
/*  Tab helpers                                                        */
/* ------------------------------------------------------------------ */

/**
 * Return the active tab in the current window (or `null`).
 *
 * @returns {Promise<chrome.tabs.Tab|null>}
 */
async function getActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab ?? null;
  } catch {
    return null;
  }
}

/**
 * Broadcast a domain-scoped STATE_CHANGED message to every tab.
 *
 * @param {object} settings - The full settings object (scoped per tab before sending).
 */
async function broadcastToAllTabs(settings) {
  try {
    const [tabs, remoteCache] = await Promise.all([
      chrome.tabs.query({}),
      getRemoteFixesCache()
    ]);

    for (const tab of tabs) {
      if (!tab.id || !tab.url) continue;
      let tabHost = '';
      try {
        tabHost = new URL(tab.url).hostname.toLowerCase();
      } catch {
        continue;
      }
      if (!tabHost) continue;

      const scopedConfig = buildScopedTabConfig(tabHost, settings, remoteCache);
      chrome.tabs
        .sendMessage(tab.id, { type: MESSAGES.STATE_CHANGED, data: scopedConfig })
        .catch(() => {/* tab may not have content script */});
    }
  } catch (err) {
    console.warn('[DarkModeJutsu] broadcast failed:', err);
  }
}

/**
 * Send a domain-scoped STATE_CHANGED message to a single tab.
 *
 * @param {number} tabId   - Target tab id.
 * @param {object} settings - The full settings object.
 * @param {string} [tabUrl] - Optional tab URL for hostname scoping.
 */
async function sendStateToTab(tabId, settings, tabUrl = '') {
  try {
    let tabHost = '';
    if (tabUrl) {
      try {
        tabHost = new URL(tabUrl).hostname.toLowerCase();
      } catch {
        tabHost = '';
      }
    }
    if (!tabHost) {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (tab?.url) {
        try {
          tabHost = new URL(tab.url).hostname.toLowerCase();
        } catch {
          tabHost = '';
        }
      }
    }
    const remoteCache = await getRemoteFixesCache();
    const scopedConfig = buildScopedTabConfig(tabHost, settings, remoteCache);
    await chrome.tabs.sendMessage(tabId, {
      type: MESSAGES.STATE_CHANGED,
      data: scopedConfig,
    });
  } catch {
    /* content script may not be injected yet — safe to ignore */
  }
}

/* ------------------------------------------------------------------ */
/*  Scheduler                                                          */
/* ------------------------------------------------------------------ */

/**
 * Checks if current time is within schedule window and updates state accordingly.
 */
async function checkSchedule() {
  try {
    const settings = await getSettings();
    if (!settings.schedule?.enabled) return;

    const { startTime = '20:00', endTime = '07:00' } = settings.schedule;
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const [startH, startM] = startTime.split(':').map(Number);
    const [endH, endM] = endTime.split(':').map(Number);
    const startTotal = startH * 60 + startM;
    const endTotal = endH * 60 + endM;

    let shouldBeDark = false;
    if (startTotal <= endTotal) {
      // Normal range (e.g. 08:00 to 18:00)
      shouldBeDark = currentMinutes >= startTotal && currentMinutes < endTotal;
    } else {
      // Overnight range (e.g. 20:00 to 07:00)
      shouldBeDark = currentMinutes >= startTotal || currentMinutes < endTotal;
    }

    if (shouldBeDark !== settings.enabled) {
      settings.enabled = shouldBeDark;
      await saveSettings(settings);
      await updateBadge(settings.enabled);
      await broadcastToAllTabs(settings);
    }
  } catch (err) {
    console.warn('[DarkModeJutsu] checkSchedule failed:', err);
  }
}

/* ------------------------------------------------------------------ */
/*  Message handler                                                    */
/* ------------------------------------------------------------------ */

onMessage(async (message, sender) => {
  if (!message || typeof message !== 'object') return null;
  const { type, data } = message;

  const auth = authorizeServiceWorkerAction(type, sender, data, chrome.runtime?.id);
  if (!auth.authorized) {
    return { error: auth.reason || 'Unauthorized action' };
  }

  switch (type) {
    /* ---- GET_STATE (Extension UI only) ---- */
    case MESSAGES.GET_STATE: {
      const settings = await getSettings();
      await updateBadge(settings.enabled);
      return settings;
    }

    /* ---- GET_TAB_CONFIG (Domain-scoped config for requesting content script) ---- */
    case MESSAGES.GET_TAB_CONFIG: {
      const tabHost = getSenderHostname(sender);
      const [settings, remoteCache] = await Promise.all([
        getSettings(),
        getRemoteFixesCache()
      ]);
      return buildScopedTabConfig(tabHost, settings, remoteCache);
    }

    /* ---- SET_STATE (Extension UI only) ---- */
    case MESSAGES.SET_STATE: {
      const validation = validateAndSanitizeSettings(data);
      if (!validation.valid || !validation.sanitized) {
        return { error: 'Invalid settings payload' };
      }
      const current = await getSettings();
      const merged = { ...current, ...validation.sanitized };
      await saveSettings(merged);
      await updateBadge(merged.enabled);
      await broadcastToAllTabs(merged);
      return merged;
    }

    /* ---- TOGGLE (Extension UI only) ---- */
    case MESSAGES.TOGGLE: {
      const settings = await getSettings();
      settings.enabled = !settings.enabled;
      await saveSettings(settings);
      await updateBadge(settings.enabled);

      const tab = await getActiveTab();
      if (tab?.id) {
        await sendStateToTab(tab.id, settings, tab.url);
      }
      return settings;
    }

    /* ---- SET_ENGINE ---- */
    case MESSAGES.SET_ENGINE: {
      if (!data || !VALID_ENGINE_SET.has(data.engine)) {
        return { error: 'Invalid engine' };
      }
      const settings = await getSettings();
      settings.engine = data.engine;
      await saveSettings(settings);
      await broadcastToAllTabs(settings);
      return settings;
    }

    /* ---- SET_THEME ---- */
    case MESSAGES.SET_THEME: {
      if (!data || !VALID_THEME_SET.has(data.theme)) {
        return { error: 'Invalid theme' };
      }
      const settings = await getSettings();
      settings.theme = data.theme;
      await saveSettings(settings);
      await broadcastToAllTabs(settings);
      return settings;
    }

    /* ---- SET_SITE_OVERRIDE ---- */
    case MESSAGES.SET_SITE_OVERRIDE: {
      const hostname = data?.hostname;
      const override = data?.override;
      if (!isValidHostname(hostname) || !override || typeof override !== 'object') {
        return { error: 'Invalid site override' };
      }
      const cleanOverride = { enabled: override.enabled !== false };
      if (override.engine && VALID_ENGINE_SET.has(override.engine)) {
        cleanOverride.engine = override.engine;
      }
      if (override.theme && VALID_THEME_SET.has(override.theme)) {
        cleanOverride.theme = override.theme;
      }
      await setSiteOverride(hostname.trim().toLowerCase(), cleanOverride);
      const settings = await getSettings();

      const tab = sender?.tab?.id ? sender.tab : await getActiveTab();
      if (tab?.id) {
        await sendStateToTab(tab.id, settings, tab.url);
      }
      return { success: true };
    }

    /* ---- TOGGLE_READER_MODE (Extension UI only) ---- */
    case MESSAGES.TOGGLE_READER_MODE: {
      const tab = await getActiveTab();
      if (tab?.id) {
        return await chrome.tabs.sendMessage(tab.id, { type: MESSAGES.TOGGLE_READER_MODE });
      }
      return { readerMode: false };
    }

    /* ---- UPDATE_READER_SETTINGS ---- */
    case MESSAGES.UPDATE_READER_SETTINGS: {
      const cleanReader = resolveReaderSettings(data?.readerSettings);
      await saveSettings({ readerSettings: cleanReader });
      return { readerSettings: cleanReader };
    }

    /* ---- SAVE_CUSTOM_THEME (Extension UI only) ---- */
    case MESSAGES.SAVE_CUSTOM_THEME: {
      const { themeKey, themeData } = data || {};
      if (!themeKey || typeof themeKey !== 'string' || !VALID_THEME_SET.has(themeKey)) {
        return { error: 'Invalid custom theme key' };
      }
      const validation = validateAndSanitizeSettings({ customThemes: { [themeKey]: themeData } });
      const cleanTheme = validation.sanitized?.customThemes?.[themeKey];
      if (!validation.valid || !cleanTheme) {
        return { error: 'Invalid custom theme data' };
      }
      await saveCustomTheme(themeKey, cleanTheme);
      const settings = await getSettings();
      await broadcastToAllTabs(settings);
      return settings;
    }

    /* ---- REPORT_BROKEN_SITE ---- */
    case MESSAGES.REPORT_BROKEN_SITE: {
      const hostname = sender?.tab ? getSenderHostname(sender) : data?.hostname;
      if (!isValidHostname(hostname)) return { success: false };
      const details = typeof data?.details === 'string' ? data.details.slice(0, 500) : '';
      const settings = await getSettings();
      const reports = settings.brokenSiteReports || [];
      reports.push({ hostname: hostname.trim().toLowerCase(), details, timestamp: Date.now() });
      await saveSettings({ brokenSiteReports: reports.slice(-20) });
      return { success: true };
    }

    /* ---- SYNC_SITE_FIXES (Extension UI only) ---- */
    case MESSAGES.SYNC_SITE_FIXES: {
      const result = await syncRemoteFixes({ force: !!data?.force });
      return result;
    }

    default:
      console.warn('[DarkModeJutsu] unknown message type:', type);
      return null;
  }
});

/* ------------------------------------------------------------------ */
/*  Context Menus                                                      */
/* ------------------------------------------------------------------ */

function setupContextMenus() {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'dmj-toggle-site',
        title: 'Toggle DarkMode on this site',
        contexts: ['page', 'action']
      });

      chrome.contextMenus.create({
        id: 'dmj-reader-mode',
        title: 'Toggle Reader Mode',
        contexts: ['page']
      });

      chrome.contextMenus.create({
        id: 'dmj-engines',
        title: 'Switch Dark Mode Engine',
        contexts: ['page', 'action']
      });

      chrome.contextMenus.create({
        id: 'dmj-engine-hybrid',
        parentId: 'dmj-engines',
        title: '🔀 Hybrid (Best)',
        contexts: ['page', 'action']
      });

      chrome.contextMenus.create({
        id: 'dmj-engine-smart',
        parentId: 'dmj-engines',
        title: '🧠 Smart Inversion',
        contexts: ['page', 'action']
      });

      chrome.contextMenus.create({
        id: 'dmj-engine-filter',
        parentId: 'dmj-engines',
        title: '🔄 CSS Filter',
        contexts: ['page', 'action']
      });

      chrome.contextMenus.create({
        id: 'dmj-engine-inject',
        parentId: 'dmj-engines',
        title: '💉 CSS Injection',
        contexts: ['page', 'action']
      });

      chrome.contextMenus.create({
        id: 'dmj-engine-element',
        parentId: 'dmj-engines',
        title: '🧩 Element-Level',
        contexts: ['page', 'action']
      });

      chrome.contextMenus.create({
        id: 'dmj-open-options',
        title: '⚙️ Settings & Theme Editor',
        contexts: ['action', 'page']
      });
    });
  } catch (err) {
    console.warn('[DarkModeJutsu] contextMenus setup failed:', err);
  }
}

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  try {
    if (!tab) return;
    const url = new URL(tab.url || 'https://unknown');
    const hostname = url.hostname;

    if (info.menuItemId === 'dmj-toggle-site') {
      const override = await getSiteOverride(hostname);
      const isEnabledCurrently = override?.enabled !== false;
      await setSiteOverride(hostname, { enabled: !isEnabledCurrently });
      const settings = await getSettings();
      await broadcastToAllTabs(settings);
    } else if (info.menuItemId === 'dmj-reader-mode') {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: MESSAGES.TOGGLE_READER_MODE }).catch(() => {});
      }
    } else if (info.menuItemId.startsWith('dmj-engine-')) {
      const engineKeyMap = {
        'dmj-engine-hybrid': ENGINES.HYBRID,
        'dmj-engine-smart': ENGINES.SMART_INVERSION,
        'dmj-engine-filter': ENGINES.CSS_FILTER,
        'dmj-engine-inject': ENGINES.CSS_INJECTION,
        'dmj-engine-element': ENGINES.ELEMENT_LEVEL
      };
      const engine = engineKeyMap[info.menuItemId];
      if (engine) {
        const settings = await getSettings();
        settings.engine = engine;
        await saveSettings(settings);
        await broadcastToAllTabs(settings);
      }
    } else if (info.menuItemId === 'dmj-open-options') {
      chrome.runtime.openOptionsPage();
    }
  } catch (err) {
    console.warn('[DarkModeJutsu] contextMenu click failed:', err);
  }
});

/* ------------------------------------------------------------------ */
/*  Keyboard shortcuts (chrome.commands)                               */
/* ------------------------------------------------------------------ */

chrome.commands.onCommand.addListener(async (command) => {
  try {
    if (command === 'toggle-dark-mode') {
      const settings = await getSettings();
      settings.enabled = !settings.enabled;
      await saveSettings(settings);
      await updateBadge(settings.enabled);

      const tab = await getActiveTab();
      if (tab?.id) {
        await sendStateToTab(tab.id, settings);
      }
    } else if (command === 'toggle-reader-mode') {
      const tab = await getActiveTab();
      if (tab?.id) {
        await chrome.tabs.sendMessage(tab.id, { type: MESSAGES.TOGGLE_READER_MODE }).catch(() => {});
      }
    }
  } catch (err) {
    console.error('[DarkModeJutsu] command handler failed:', err);
  }
});

/* ------------------------------------------------------------------ */
/*  Alarms / Scheduler                                                 */
/* ------------------------------------------------------------------ */

chrome.alarms?.onAlarm.addListener((alarm) => {
  if (alarm.name === 'dmj-schedule-check') {
    checkSchedule();
  } else if (alarm.name === 'dmj-fixes-sync') {
    syncRemoteFixes({ force: false });
  }
});

/* ------------------------------------------------------------------ */
/*  Install / startup                                                  */
/* ------------------------------------------------------------------ */

chrome.runtime.onInstalled.addListener(async (details) => {
  await enforceTrustedStorageAccess();
  setupContextMenus();
  chrome.alarms?.create('dmj-schedule-check', { periodInMinutes: 1 });
  chrome.alarms?.create('dmj-fixes-sync', { periodInMinutes: 1440 });

  if (details.reason === 'install') {
    await saveSettings(DEFAULTS);
    await updateBadge(DEFAULTS.enabled);
    console.log('[DarkModeJutsu] initialized with defaults');
  }

  syncRemoteFixes({ force: false });
});

// Sync badge and menus on service-worker startup
(async () => {
  try {
    await enforceTrustedStorageAccess();
    setupContextMenus();
    const settings = await getSettings();
    await updateBadge(settings.enabled);
    checkSchedule();
    syncRemoteFixes({ force: false });
  } catch {
    /* first run — onInstalled will handle it */
  }
})();

// Listen for storage changes from any source (options page, popup, etc.) and sync
onSettingsChanged(async (newSettings) => {
  await updateBadge(newSettings.enabled);
  await broadcastToAllTabs(newSettings);
});
