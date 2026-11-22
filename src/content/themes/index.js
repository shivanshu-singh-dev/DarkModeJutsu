/**
 * @fileoverview Theme manager for DarkModeJutsu.
 * Handles theme resolution, CSS custom property injection, and scrollbar styling.
 */

import { THEME_PRESETS } from './presets.js';

/** @type {string} ID for the theme CSS custom properties style element */
const THEME_STYLE_ID = 'dmj-theme-vars';

/**
 * Resolves a theme key to a theme object. Supports custom user themes and falls back to midnight.
 * @param {string} themeKey - The theme key to look up.
 * @param {Object} [customThemes] - Optional custom themes map from user settings.
 * @returns {Object} The resolved theme object.
 */
export function getTheme(themeKey, customThemes) {
  if (customThemes && customThemes[themeKey]) {
    return { ...THEME_PRESETS.midnight, ...customThemes[themeKey] };
  }
  return THEME_PRESETS[themeKey] || THEME_PRESETS.midnight;
}

/**
 * Generates a CSS string that sets CSS custom properties on :root for the given theme.
 * @param {Object} theme - The theme object.
 * @returns {string} CSS string with custom properties.
 */
export function getThemeCSS(theme) {
  return `:root {
  --dmj-bg: ${theme.bg};
  --dmj-surface: ${theme.surface};
  --dmj-surface-hover: ${theme.surfaceHover};
  --dmj-text: ${theme.text};
  --dmj-text-secondary: ${theme.textSecondary};
  --dmj-accent: ${theme.accent};
  --dmj-border: ${theme.border};
  color-scheme: dark;
}`;
}

/**
 * Creates or updates a <style> element in document.head with the theme CSS custom properties.
 * @param {Object} theme - The theme object to inject.
 */
export function injectThemeStyle(theme) {
  try {
    let styleEl = document.getElementById(THEME_STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = THEME_STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = getThemeCSS(theme) + '\n' + getScrollbarCSS(theme);
  } catch (err) {
    console.error('[DarkModeJutsu] Failed to inject theme style:', err);
  }
}

/**
 * Removes the theme style element from the document.
 */
export function removeThemeStyle() {
  try {
    const styleEl = document.getElementById(THEME_STYLE_ID);
    if (styleEl) {
      styleEl.remove();
    }
  } catch (err) {
    console.error('[DarkModeJutsu] Failed to remove theme style:', err);
  }
}

/**
 * Generates CSS for dark scrollbar styling using ::-webkit-scrollbar selectors.
 * @param {Object} theme - The theme object.
 * @returns {string} CSS string for scrollbar styling.
 */
export function getScrollbarCSS(theme) {
  return `
::-webkit-scrollbar {
  width: 12px;
  height: 12px;
}
::-webkit-scrollbar-track {
  background: ${theme.scrollbarTrack};
}
::-webkit-scrollbar-thumb {
  background: ${theme.scrollbarThumb};
  border-radius: 6px;
  border: 2px solid ${theme.scrollbarTrack};
}
::-webkit-scrollbar-thumb:hover {
  background: ${theme.surfaceHover};
}
::-webkit-scrollbar-corner {
  background: ${theme.scrollbarTrack};
}`;
}
