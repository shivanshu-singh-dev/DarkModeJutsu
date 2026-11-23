/**
 * @fileoverview DarkModeJutsu content script entry point.
 * Injected at document_start on all pages.
 *
 * Responsibilities:
 * - Load settings and site overrides from storage
 * - Activate the correct engine with the correct theme
 * - Handle runtime messages (toggle, engine switch, theme switch, etc.)
 */

import { ENGINES, MESSAGES, DEFAULTS } from '../shared/constants.js';
import { getSettings, getSiteOverride, setSiteOverride, getCustomCss } from '../shared/storage.js';
import { getRemoteFixesCache } from '../shared/remote-fixes.js';
import { onMessage } from '../shared/messaging.js';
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

    const theme = getTheme(themeKey, activeSettings.customThemes);
    getRemoteFixesCache().then((cache) => {
      engine.apply(theme, { remoteFixes: cache?.fixes || {} });
    }).catch(() => {
      engine.apply(theme);
    });

    // Apply custom user CSS for this site if exists
    getCustomCss(hostname).then((css) => {
      if (css) applyCustomCSS(css);
    });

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
 * Initialises the content script: reads settings, applies overrides, starts engine.
 */
async function init() {
  try {
    activeSettings = await getSettings();
    const siteOverride = await getSiteOverride(hostname);

    // Site override takes precedence over global settings
    const effectiveEngine = siteOverride?.engine ?? activeSettings.engine;
    const effectiveTheme = siteOverride?.theme ?? activeSettings.theme;
    const effectiveEnabled = siteOverride?.enabled ?? activeSettings.enabled;

    if (effectiveEnabled) {
      activate(effectiveEngine, effectiveTheme);
    }
  } catch (err) {
    console.error('[DarkModeJutsu] Init failed:', err);
  }
}

// ── Message Listener ──────────────────────────────────────────────────────────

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
      const theme = getTheme(currentThemeKey, activeSettings.customThemes);
      const active = readerMode.toggle(theme);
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
        await setSiteOverride(hostname, override);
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
        await init();
        return { success: true };
      })();

    default:
      return undefined;
  }
});

// ── Bootstrap ─────────────────────────────────────────────────────────────────

init();
