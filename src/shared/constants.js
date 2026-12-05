/**
 * @fileoverview Shared constants for the DarkModeJutsu extension.
 * All magic strings, default settings, and performance budgets live here.
 */

/** Available dark-mode rendering engines. */
export const ENGINES = {
  CSS_FILTER: 'css-filter',
  SMART_INVERSION: 'smart-inversion',
  CSS_INJECTION: 'css-injection',
  ELEMENT_LEVEL: 'element-level',
  HYBRID: 'hybrid'
};

/** Built-in colour themes. */
export const THEMES = {
  MIDNIGHT: 'midnight',
  CHARCOAL: 'charcoal',
  WARM_NIGHT: 'warm-night',
  NORD: 'nord',
  DRACULA: 'dracula',
  SOLARIZED: 'solarized',
  FOREST: 'forest',
  CUSTOM: 'custom'
};

/** DOM element classification tags used by the engines. */
export const ELEMENT_TYPES = {
  STANDARD: 'standard',
  MEDIA: 'media',
  FORM: 'form',
  CANVAS: 'canvas',
  SVG: 'svg',
  IFRAME_SAME: 'iframe-same',
  IFRAME_CROSS: 'iframe-cross',
  SHADOW_OPEN: 'shadow-open',
  SHADOW_CLOSED: 'shadow-closed',
  MAP: 'map',
  CODE_EDITOR: 'code-editor',
  PDF: 'pdf',
  SKIP: 'skip'
};

/** Message types exchanged between popup, background, and content scripts. */
export const MESSAGES = {
  TOGGLE: 'toggle-dark-mode',
  GET_STATE: 'get-state',
  GET_TAB_CONFIG: 'get-tab-config',
  SET_STATE: 'set-state',
  SET_ENGINE: 'set-engine',
  SET_THEME: 'set-theme',
  SET_SITE_OVERRIDE: 'set-site-override',
  TOGGLE_READER_MODE: 'toggle-reader-mode',
  UPDATE_READER_SETTINGS: 'update-reader-settings',
  SAVE_CUSTOM_THEME: 'save-custom-theme',
  REPORT_BROKEN_SITE: 'report-broken-site',
  SYNC_SITE_FIXES: 'sync-site-fixes',
  STATE_CHANGED: 'state-changed'
};

/** Default font stacks for Reading Mode typography controls. */
export const READER_FONTS = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", Times, serif',
  mono: '"Cascadia Code", "Fira Code", Consolas, "Courier New", monospace'
};

/** Default extension settings applied on first install / missing keys. */
export const DEFAULTS = {
  enabled: true,
  engine: ENGINES.HYBRID,
  theme: THEMES.MIDNIGHT,
  dimImages: false,
  highContrast: false,
  contrast: 100,
  brightness: 100,
  autoSyncCommunityFixes: false,
  siteOverrides: {},
  customThemes: {},
  customCss: {},
  schedule: {
    enabled: false,
    mode: 'time', // 'time' or 'system'
    startTime: '20:00',
    endTime: '07:00'
  },
  shortcuts: {
    toggleSite: 'Alt+Shift+S',
    toggleReaderMode: 'Alt+Shift+R',
    cycleTheme: 'Alt+Shift+T',
    cycleEngine: 'Alt+Shift+E'
  },
  readerSettings: {
    fontFamily: 'sans',
    fontSize: 18,
    maxWidth: 740
  },
  readerMode: false
};

/** Performance budget constants to keep the extension lightweight. */
export const PERFORMANCE = {
  INIT_BUDGET_MS: 50,
  ELEMENT_BUDGET_MS: 0.1,
  OBSERVER_BUDGET_MS: 16,
  MAX_ERRORS_BEFORE_KILL: 5,
  KILL_WINDOW_MS: 2000,
  MAX_MEMORY_MB: 5
};
