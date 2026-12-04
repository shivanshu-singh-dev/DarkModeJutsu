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
import { syncRemoteFixes } from '../shared/remote-fixes.js';
import { onMessage, isAuthorizedSender } from '../shared/messaging.js';
import { validateAndSanitizeSettings, isValidHostname } from '../shared/settings-schema.js';

const VALID_ENGINE_SET = new Set(Object.values(ENGINES));
const VALID_THEME_SET = new Set(Object.values(THEMES));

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
 * Broadcast a STATE_CHANGED message to every tab.
 *
 * @param {object} settings - The full settings object.
 */
async function broadcastToAllTabs(settings) {
  try {
    const tabs = await chrome.tabs.query({});
    const message = { type: MESSAGES.STATE_CHANGED, data: settings };
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {/* tab may not have content script */});
      }
    }
  } catch (err) {
    console.warn('[DarkModeJutsu] broadcast failed:', err);
  }
}

/**
 * Send a STATE_CHANGED message to a single tab.
 *
 * @param {number} tabId   - Target tab id.
 * @param {object} settings - The full settings object.
 */
async function sendStateToTab(tabId, settings) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: MESSAGES.STATE_CHANGED,
      data: settings,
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

  switch (type) {
    /* ---- GET_STATE ---- */
    case MESSAGES.GET_STATE: {
      const settings = await getSettings();
      await updateBadge(settings.enabled);
      return settings;
    }

    /* ---- SET_STATE (Extension UI only) ---- */
    case MESSAGES.SET_STATE: {
      if (!isAuthorizedSender(sender, chrome.runtime.id, true)) {
        return { error: 'Unauthorized sender' };
      }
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

    /* ---- TOGGLE ---- */
    case MESSAGES.TOGGLE: {
      const settings = await getSettings();
      settings.enabled = !settings.enabled;
      await saveSettings(settings);
      await updateBadge(settings.enabled);

      const tab = await getActiveTab();
      if (tab?.id) {
        await sendStateToTab(tab.id, settings);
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

      const tab = await getActiveTab();
      if (tab?.id) {
        await sendStateToTab(tab.id, settings);
      }
      return settings;
    }

    /* ---- TOGGLE_READER_MODE ---- */
    case MESSAGES.TOGGLE_READER_MODE: {
      const tab = await getActiveTab();
      if (tab?.id) {
        return await chrome.tabs.sendMessage(tab.id, { type: MESSAGES.TOGGLE_READER_MODE });
      }
      return { readerMode: false };
    }

    /* ---- SAVE_CUSTOM_THEME (Extension UI only) ---- */
    case MESSAGES.SAVE_CUSTOM_THEME: {
      if (!isAuthorizedSender(sender, chrome.runtime.id, true)) {
        return { error: 'Unauthorized sender' };
      }
      const { themeKey, themeData } = data || {};
      if (!themeKey || typeof themeKey !== 'string' || !themeData || typeof themeData !== 'object') {
        return { error: 'Invalid custom theme' };
      }
      await saveCustomTheme(themeKey, themeData);
      const settings = await getSettings();
      await broadcastToAllTabs(settings);
      return settings;
    }

    /* ---- REPORT_BROKEN_SITE ---- */
    case MESSAGES.REPORT_BROKEN_SITE: {
      const hostname = data?.hostname;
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
      if (!isAuthorizedSender(sender, chrome.runtime.id, true)) {
        return { success: false, message: 'Unauthorized sender' };
      }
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
