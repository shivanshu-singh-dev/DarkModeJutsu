/**
 * @fileoverview DarkModeJutsu content script entry point.
 * Injected at document_start on all pages.
 *
 * Responsibilities:
 * - Load settings and site overrides from storage
 * - Activate the correct engine with the correct theme
 * - Handle runtime messages (toggle, engine switch, theme switch, etc.)
 */

import { ENGINES, THEMES, MESSAGES, DEFAULTS } from '../shared/constants.js';
import { onMessage } from '../shared/messaging.js';
import { matchesShortcut } from '../shared/shortcuts.js';
import { getTheme } from './themes/index.js';
import * as cssFilterEngine from './engines/css-filter.js';
import * as smartInversionEngine from './engines/smart-inversion.js';
import * as cssInjectionEngine from './engines/css-injection.js';
import * as elementLevelEngine from './engines/element-level.js';
import * as hybridEngine from './engines/hybrid.js';
import { applyCustomCSS, removeCustomCSS } from './handlers/custom-css.js';
import * as readerMode from './handlers/reader-mode.js';
import * as pdfViewer from './handlers/pdf-viewer.js';

/** Engine map keyed by engine constant values. */
const engineMap = {
  [ENGINES.CSS_FILTER]: cssFilterEngine,
  [ENGINES.SMART_INVERSION]: smartInversionEngine,
  [ENGINES.CSS_INJECTION]: cssInjectionEngine,
  [ENGINES.ELEMENT_LEVEL]: elementLevelEngine,
  [ENGINES.HYBRID]: hybridEngine
};

/** @type {string|null} Key of the currently active engine */
let currentEngineKey = null;

/** @type {boolean} Whether dark mode is currently enabled */
let isEnabled = false;

/** @type {string} Key of the currently active theme */
let currentThemeKey = DEFAULTS.theme;

/** @type {object} Active settings snapshot */
let activeSettings = { ...DEFAULTS };

/** @type {string} The current page hostname */
const hostname = location.hostname;

const FILTER_ADJUST_ID = 'dmj-filter-adjustments';

/**
 * Applies contrast, brightness adjustments, and optional image dimming.
 * Accurately combines filters based on the currently active engine.
 * @param {number} contrast
 * @param {number} brightness
 * @param {boolean} dimImages
 * @param {string} engineKey
 */
function applyAdjustments(contrast = 100, brightness = 100, dimImages = false, engineKey = currentEngineKey) {
  try {
    let style = document.getElementById(FILTER_ADJUST_ID);
    const hasAdjustments = contrast !== 100 || brightness !== 100 || dimImages;

    if (!hasAdjustments) {
      if (style) style.remove();
      return;
    }

    if (!style) {
      style = document.createElement('style');
      style.id = FILTER_ADJUST_ID;
      (document.head || document.documentElement).appendChild(style);
    }

    const htmlFilter = engineKey === ENGINES.CSS_FILTER
      ? `invert(1) hue-rotate(180deg) contrast(${contrast}%) brightness(${brightness}%)`
      : `contrast(${contrast}%) brightness(${brightness}%)`;

    const mediaFilter = engineKey === ENGINES.CSS_FILTER
      ? `invert(1) hue-rotate(180deg) ${dimImages ? 'brightness(0.8)' : ''}`.trim()
      : (dimImages ? 'brightness(0.8)' : 'none');

    style.textContent = `
      html {
        filter: ${htmlFilter} !important;
      }
      ${dimImages ? `
        img, video, [style*="background-image"] {
          filter: ${mediaFilter} !important;
        }
      ` : ''}
    `;
  } catch {
    // swallow
  }
}

/**
 * Activates a dark mode engine with the given theme.
 * @param {string} engineKey - Key from ENGINES constant.
 * @param {string} themeKey - Key from THEMES constant.
 */
function activate(engineKey, themeKey) {
  try {
    const engine = engineMap[engineKey];
    if (!engine) {
      console.error(`[DarkModeJutsu] Unknown engine: ${engineKey}`);
      return;
    }

    const customThemesMap = activeSettings.customTheme ? { [themeKey]: activeSettings.customTheme } : null;
    const theme = getTheme(themeKey, customThemesMap, !!activeSettings.highContrast);
    engine.apply(theme, { remoteFixCss: activeSettings.remoteFixCss || null });

    // Apply custom user CSS for this site if provided in scoped config
    if (activeSettings.customCss) {
      applyCustomCSS(activeSettings.customCss);
    }

    // Apply brightness, contrast adjustments, and dim images
    applyAdjustments(activeSettings.contrast, activeSettings.brightness, activeSettings.dimImages, engineKey);

    // Apply PDF viewer dark mode rules
    pdfViewer.apply(theme);

    currentEngineKey = engineKey;
    currentThemeKey = themeKey;
    isEnabled = true;
  } catch (err) {
    console.error('[DarkModeJutsu] Activation failed:', err);
  }
}

/**
 * Deactivates the currently active engine.
 */
function deactivate() {
  try {
    if (currentEngineKey) {
      const engine = engineMap[currentEngineKey];
      if (engine) {
        engine.remove();
      }
    }
    removeCustomCSS();
    applyAdjustments(100, 100, false);
    readerMode.disable();
    pdfViewer.remove();
    isEnabled = false;
  } catch (err) {
    console.error('[DarkModeJutsu] Deactivation failed:', err);
  }
}

/**
 * Switches to a different engine, preserving the current theme.
 * @param {string} newEngineKey - The engine key to switch to.
 */
function switchEngine(newEngineKey) {
  deactivate();
  activate(newEngineKey, currentThemeKey);
}

/**
 * Switches to a different theme, preserving the current engine.
 * @param {string} newThemeKey - The theme key to switch to.
 */
function switchTheme(newThemeKey) {
  const engineKey = currentEngineKey || DEFAULTS.engine;
  deactivate();
  activate(engineKey, newThemeKey);
}

/**
 * Applies a domain-scoped configuration snapshot received from the background worker.
 * @param {object} config
 */
function applyScopedConfig(config) {
  activeSettings = {
    ...DEFAULTS,
    ...(config || {}),
    shortcuts: { ...DEFAULTS.shortcuts, ...(config?.shortcuts || {}) },
    readerSettings: { ...DEFAULTS.readerSettings, ...(config?.readerSettings || {}) }
  };

  if (activeSettings.enabled) {
    activate(activeSettings.engine || DEFAULTS.engine, activeSettings.theme || DEFAULTS.theme);
  }
}

/**
 * Initialises the content script by requesting only this tab's scoped config
 * from the trusted background service worker.
 */
async function init() {
  try {
    const scopedConfig = await chrome.runtime.sendMessage({ type: MESSAGES.GET_TAB_CONFIG });
    if (scopedConfig && !scopedConfig.error) {
      applyScopedConfig(scopedConfig);
    } else if (DEFAULTS.enabled) {
      applyScopedConfig(DEFAULTS);
    }
  } catch (err) {
    console.error('[DarkModeJutsu] Init failed:', err);
  }
}

// ── Message Listener ──────────────────────────────────────────────────────────

function toggleReaderModeForPage() {
  const customThemesMap = activeSettings.customTheme ? { [currentThemeKey]: activeSettings.customTheme } : null;
  const theme = getTheme(currentThemeKey, customThemesMap, !!activeSettings.highContrast);
  return readerMode.toggle(theme, activeSettings.readerSettings, (nextReaderSettings) => {
    activeSettings.readerSettings = nextReaderSettings;
    chrome.runtime.sendMessage({
      type: MESSAGES.UPDATE_READER_SETTINGS,
      data: { readerSettings: nextReaderSettings }
    }).catch(() => {});
  });
}

onMessage((message, _sender) => {
  if (!message) return undefined;
  const { type, data } = message;

  switch (type) {
    case MESSAGES.TOGGLE:
      if (isEnabled) {
        deactivate();
      } else {
        activate(
          currentEngineKey || DEFAULTS.engine,
          currentThemeKey || DEFAULTS.theme
        );
      }
      return { enabled: isEnabled };

    case MESSAGES.SET_ENGINE:
      switchEngine(message.engine || data?.engine);
      return { engine: currentEngineKey };

    case MESSAGES.SET_THEME:
      switchTheme(message.theme || data?.theme);
      return { theme: currentThemeKey };

    case MESSAGES.TOGGLE_READER_MODE: {
      const active = toggleReaderModeForPage();
      return { readerMode: active };
    }

    case MESSAGES.GET_STATE:
      return {
        enabled: isEnabled,
        engine: currentEngineKey,
        theme: currentThemeKey,
        hostname,
        readerMode: readerMode.isReaderModeActive()
      };

    case MESSAGES.SET_SITE_OVERRIDE:
      return (async () => {
        const override = message.override || data?.override || {};
        deactivate();
        if (override.enabled !== false) {
          activate(
            override.engine || currentEngineKey || DEFAULTS.engine,
            override.theme || currentThemeKey || DEFAULTS.theme
          );
        }
        return { success: true };
      })();

    case MESSAGES.STATE_CHANGED:
      return (async () => {
        deactivate();
        if (data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'enabled')) {
          applyScopedConfig(data);
        } else {
          await init();
        }
        if (readerMode.isReaderModeActive() && activeSettings.readerSettings) {
          readerMode.updateTypography(activeSettings.readerSettings);
        }
        return { success: true };
      })();

    default:
      return undefined;
  }
});

// ── In-Page Custom Keyboard Shortcuts ─────────────────────────────────────────

const TOAST_ID = 'dmj-shortcut-toast';
let toastTimer = null;

/**
 * Displays a brief, non-intrusive status toast when triggering an in-page shortcut.
 * @param {string} label
 */
function showShortcutToast(label) {
  try {
    const parent = document.body || document.documentElement;
    if (!parent) return;

    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      toast.style.cssText = [
        'position:fixed',
        'bottom:20px',
        'right:20px',
        'z-index:2147483647',
        'background:rgba(20,20,26,0.92)',
        'color:#f8fafc',
        'border:1px solid rgba(189,147,249,0.55)',
        'border-radius:8px',
        'padding:8px 14px',
        'font-family:system-ui,-apple-system,sans-serif',
        'font-size:13px',
        'font-weight:600',
        'box-shadow:0 6px 20px rgba(0,0,0,0.4)',
        'pointer-events:none',
        'transition:opacity 0.2s ease'
      ].join(';');
      parent.appendChild(toast);
    }

    toast.textContent = label;
    toast.style.opacity = '1';

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 220);
    }, 1400);
  } catch {
    // swallow
  }
}

const THEME_CYCLE_ORDER = [
  THEMES.MIDNIGHT,
  THEMES.CHARCOAL,
  THEMES.WARM_NIGHT,
  THEMES.NORD,
  THEMES.DRACULA,
  THEMES.SOLARIZED,
  THEMES.FOREST
];

const ENGINE_CYCLE_ORDER = [
  ENGINES.HYBRID,
  ENGINES.SMART_INVERSION,
  ENGINES.CSS_FILTER,
  ENGINES.CSS_INJECTION,
  ENGINES.ELEMENT_LEVEL
];

/**
 * Handles customizable in-page keyboard shortcuts configured in Options UI.
 * @param {KeyboardEvent} event
 */
async function handleCustomShortcutKeydown(event) {
  try {
    if (!event || !event.isTrusted || event.repeat) return;
    const shortcuts = activeSettings?.shortcuts;
    if (!shortcuts) return;

    if (matchesShortcut(event, shortcuts.toggleSite)) {
      event.preventDefault();
      event.stopPropagation();
      const nextEnabled = !isEnabled;
      const override = { ...(activeSettings.siteOverride || {}), enabled: nextEnabled };
      activeSettings.siteOverride = override;
      try {
        await chrome.runtime.sendMessage({
          type: MESSAGES.SET_SITE_OVERRIDE,
          data: { hostname, override }
        });
      } catch {
        deactivate();
        if (nextEnabled) {
          activate(
            override.engine || currentEngineKey || activeSettings.engine || DEFAULTS.engine,
            override.theme || currentThemeKey || activeSettings.theme || DEFAULTS.theme
          );
        }
      }
      showShortcutToast(`DarkModeJutsu: ${nextEnabled ? 'Enabled' : 'Disabled'} on ${hostname}`);
      return;
    }

    if (matchesShortcut(event, shortcuts.toggleReaderMode)) {
      event.preventDefault();
      event.stopPropagation();
      const active = toggleReaderModeForPage();
      showShortcutToast(`Reader Mode: ${active ? 'On' : 'Off'}`);
      return;
    }

    if (matchesShortcut(event, shortcuts.cycleTheme)) {
      event.preventDefault();
      event.stopPropagation();
      const available = (activeSettings.customTheme || currentThemeKey === THEMES.CUSTOM)
        ? [...THEME_CYCLE_ORDER, THEMES.CUSTOM]
        : THEME_CYCLE_ORDER;
      const idx = available.indexOf(currentThemeKey);
      const nextTheme = available[(idx + 1) % available.length];
      try {
        await chrome.runtime.sendMessage({ type: MESSAGES.SET_THEME, data: { theme: nextTheme } });
      } catch {
        switchTheme(nextTheme);
      }
      showShortcutToast(`Theme: ${nextTheme}`);
      return;
    }

    if (matchesShortcut(event, shortcuts.cycleEngine)) {
      event.preventDefault();
      event.stopPropagation();
      const idx = ENGINE_CYCLE_ORDER.indexOf(currentEngineKey);
      const nextEngine = ENGINE_CYCLE_ORDER[(idx + 1) % ENGINE_CYCLE_ORDER.length];
      try {
        await chrome.runtime.sendMessage({ type: MESSAGES.SET_ENGINE, data: { engine: nextEngine } });
      } catch {
        switchEngine(nextEngine);
      }
      showShortcutToast(`Engine: ${nextEngine}`);
    }
  } catch {
    // never crash host page on keydown
  }
}

window.addEventListener('keydown', handleCustomShortcutKeydown, false);

// ── Bootstrap ─────────────────────────────────────────────────────────────────

init();
