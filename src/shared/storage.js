/**
 * @fileoverview Chrome storage wrapper for DarkModeJutsu.
 * All reads merge with DEFAULTS so callers always get a complete object.
 */

import { DEFAULTS } from './constants.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeKey(key) {
  return typeof key === 'string' && key.length > 0 && !FORBIDDEN_KEYS.has(key);
}

/**
 * Retrieve the full settings object, merged with DEFAULTS for any missing keys.
 * @returns {Promise<object>} Complete settings object.
 */
export async function getSettings() {
  try {
    const stored = await chrome.storage.local.get('settings');
    const raw = stored.settings ?? {};
    return {
      ...DEFAULTS,
      ...raw,
      schedule: { ...DEFAULTS.schedule, ...(raw.schedule ?? {}) },
      shortcuts: { ...DEFAULTS.shortcuts, ...(raw.shortcuts ?? {}) },
      readerSettings: { ...DEFAULTS.readerSettings, ...(raw.readerSettings ?? {}) },
    };
  } catch (err) {
    console.error('[DarkModeJutsu] getSettings failed:', err);
    return { ...DEFAULTS };
  }
}

/**
 * Merge a partial update into the existing settings and persist.
 * @param {object} partial — Key/value pairs to merge into settings.
 * @returns {Promise<void>}
 */
export async function saveSettings(partial) {
  try {
    const current = await getSettings();
    const merged = { ...current, ...partial };
    await chrome.storage.local.set({ settings: merged });
  } catch (err) {
    console.error('[DarkModeJutsu] saveSettings failed:', err);
  }
}

/**
 * Get a site-specific override for the given hostname.
 * @param {string} hostname — e.g. "github.com"
 * @returns {Promise<object|null>} Override object or null if none exists.
 */
export async function getSiteOverride(hostname) {
  try {
    const { siteOverrides } = await getSettings();
    return siteOverrides[hostname] ?? null;
  } catch (err) {
    console.error('[DarkModeJutsu] getSiteOverride failed:', err);
    return null;
  }
}

/**
 * Save a site-specific override for the given hostname.
 * @param {string} hostname — e.g. "github.com"
 * @param {object} override — Override settings for this site.
 * @returns {Promise<void>}
 */
export async function setSiteOverride(hostname, override) {
  try {
    if (!isSafeKey(hostname)) return;
    const settings = await getSettings();
    const siteOverrides = { ...settings.siteOverrides, [hostname]: override };
    await saveSettings({ siteOverrides });
  } catch (err) {
    console.error('[DarkModeJutsu] setSiteOverride failed:', err);
  }
}

/**
 * Remove the site-specific override for the given hostname.
 * @param {string} hostname — e.g. "github.com"
 * @returns {Promise<void>}
 */
export async function removeSiteOverride(hostname) {
  try {
    const settings = await getSettings();
    const siteOverrides = { ...settings.siteOverrides };
    delete siteOverrides[hostname];
    await saveSettings({ siteOverrides });
  } catch (err) {
    console.error('[DarkModeJutsu] removeSiteOverride failed:', err);
  }
}

/**
 * Get a custom theme by key.
 * @param {string} themeKey
 * @returns {Promise<object|null>}
 */
export async function getCustomTheme(themeKey) {
  try {
    const { customThemes } = await getSettings();
    return customThemes?.[themeKey] ?? null;
  } catch (err) {
    console.error('[DarkModeJutsu] getCustomTheme failed:', err);
    return null;
  }
}

/**
 * Save a custom theme definition.
 * @param {string} themeKey
 * @param {object} themeData
 * @returns {Promise<void>}
 */
export async function saveCustomTheme(themeKey, themeData) {
  try {
    if (!isSafeKey(themeKey)) return;
    const settings = await getSettings();
    const customThemes = { ...(settings.customThemes || {}), [themeKey]: themeData };
    await saveSettings({ customThemes });
  } catch (err) {
    console.error('[DarkModeJutsu] saveCustomTheme failed:', err);
  }
}

/**
 * Get custom user CSS for a given hostname.
 * @param {string} hostname
 * @returns {Promise<string>}
 */
export async function getCustomCss(hostname) {
  try {
    const { customCss } = await getSettings();
    return customCss?.[hostname] ?? '';
  } catch (err) {
    console.error('[DarkModeJutsu] getCustomCss failed:', err);
    return '';
  }
}

/**
 * Save custom user CSS for a given hostname.
 * @param {string} hostname
 * @param {string} css
 * @returns {Promise<void>}
 */
export async function saveCustomCss(hostname, css) {
  try {
    if (!isSafeKey(hostname)) return;
    const settings = await getSettings();
    const customCss = { ...(settings.customCss || {}), [hostname]: css };
    await saveSettings({ customCss });
  } catch (err) {
    console.error('[DarkModeJutsu] saveCustomCss failed:', err);
  }
}

/**
 * Listen for changes to settings in chrome.storage.local.
 * @param {function(object): void} callback — Called with the new settings object
 *   whenever the "settings" key changes.
 * @returns {function(): void} Unsubscribe function.
 */
export function onSettingsChanged(callback) {
  /**
   * @param {object} changes
   * @param {string} areaName
   */
  const listener = (changes, areaName) => {
    if (areaName !== 'local' || !changes.settings) return;
    try {
      const raw = changes.settings.newValue ?? {};
      const newSettings = {
        ...DEFAULTS,
        ...raw,
        schedule: { ...DEFAULTS.schedule, ...(raw.schedule ?? {}) },
        shortcuts: { ...DEFAULTS.shortcuts, ...(raw.shortcuts ?? {}) },
        readerSettings: { ...DEFAULTS.readerSettings, ...(raw.readerSettings ?? {}) },
      };
      callback(newSettings);
    } catch (err) {
      console.error('[DarkModeJutsu] onSettingsChanged callback error:', err);
    }
  };

  chrome.storage.onChanged.addListener(listener);

  // Return an unsubscribe function
  return () => chrome.storage.onChanged.removeListener(listener);
}
