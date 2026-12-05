/**
 * @fileoverview Theme manager for DarkModeJutsu.
 * Handles theme resolution, WCAG AAA High-Contrast synthesis, CSS custom property injection,
 * and scrollbar styling.
 */

import { THEME_PRESETS } from './presets.js';
import { parseColor, getLuminance, getContrastRatio, darkenColor, lightenColor } from '../utils/color.js';

/** @type {string} ID for the theme CSS custom properties style element */
const THEME_STYLE_ID = 'dmj-theme-vars';

/** Minimum contrast ratio required by WCAG 2.1 AAA for normal body text. */
export const WCAG_AAA_RATIO = 7.0;

function colorLuminance(cssColor) {
  const { r, g, b } = parseColor(cssColor);
  return getLuminance(r, g, b);
}

/**
 * Adjusts a foreground color lighter step-by-step until it satisfies `targetRatio`
 * against the given background color, preserving hue where possible and falling back to `#ffffff`.
 *
 * @param {string} fgColor
 * @param {string} bgColor
 * @param {number} [targetRatio=7.0]
 * @param {string} [fallback='#ffffff']
 * @returns {string}
 */
function ensureMinContrast(fgColor, bgColor, targetRatio = WCAG_AAA_RATIO, fallback = '#ffffff') {
  const bgLum = colorLuminance(bgColor);
  let candidate = fgColor || fallback;

  if (getContrastRatio(colorLuminance(candidate), bgLum) >= targetRatio) {
    return candidate;
  }

  for (let step = 10; step <= 100; step += 10) {
    const lightened = lightenColor(candidate, step);
    if (getContrastRatio(colorLuminance(lightened), bgLum) >= targetRatio) {
      return lightened;
    }
  }

  return fallback;
}

/**
 * Produces a WCAG AAA (7:1+ contrast) variant of any theme palette.
 *
 * @param {Object} baseTheme - Resolved theme palette object.
 * @returns {Object} High-contrast accessible theme object.
 */
export function applyHighContrastTheme(baseTheme) {
  const theme = baseTheme || THEME_PRESETS.midnight;

  // Enforce ultra-dark background & surface for maximum dynamic range
  let bg = '#000000';
  if (colorLuminance(theme.bg) <= 0.008) {
    bg = theme.bg;
  }

  let surface = darkenColor(theme.surface, 14);
  if (colorLuminance(surface) > 0.025) {
    surface = '#0d0d0d';
  }

  const surfaceHover = lightenColor(surface, 10);
  const text = ensureMinContrast('#ffffff', surface, WCAG_AAA_RATIO, '#ffffff');
  const textSecondary = ensureMinContrast(theme.textSecondary || '#e0e0e0', surface, WCAG_AAA_RATIO, '#f0f0f0');
  const accent = ensureMinContrast(theme.accent || '#80bfff', surface, WCAG_AAA_RATIO, '#99ccff');
  const border = ensureMinContrast(theme.border || '#757575', surface, 4.5, '#8a8a8a');

  return {
    ...theme,
    name: `${theme.name} (High Contrast)`,
    bg,
    surface,
    surfaceHover,
    text,
    textSecondary,
    accent,
    border,
    scrollbarTrack: bg,
    scrollbarThumb: border,
    isHighContrast: true
  };
}

/**
 * Resolves a theme key to a theme object. Supports custom user themes, optional
 * WCAG AAA High-Contrast boost, and falls back to Midnight.
 *
 * @param {string} themeKey - The theme key to look up.
 * @param {Object} [customThemes] - Optional custom themes map from user settings.
 * @param {boolean} [highContrast=false] - Whether to apply WCAG AAA 7:1 contrast boost.
 * @returns {Object} The resolved theme object.
 */
const SAFE_THEME_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([^);{}]{3,40}\))$/i;
const THEME_COLOR_FIELDS = [
  'bg', 'surface', 'surfaceHover', 'text', 'textSecondary',
  'accent', 'border', 'scrollbarTrack', 'scrollbarThumb'
];

export function getTheme(themeKey, customThemes, highContrast = false) {
  let resolved;
  if (customThemes && customThemes[themeKey] && typeof customThemes[themeKey] === 'object') {
    const raw = customThemes[themeKey];
    resolved = { ...THEME_PRESETS.midnight };
    if (typeof raw.name === 'string') resolved.name = raw.name.slice(0, 48);
    for (const field of THEME_COLOR_FIELDS) {
      if (typeof raw[field] === 'string' && SAFE_THEME_COLOR.test(raw[field].trim())) {
        resolved[field] = raw[field].trim();
      }
    }
  } else {
    resolved = THEME_PRESETS[themeKey] || THEME_PRESETS.midnight;
  }

  return highContrast ? applyHighContrastTheme(resolved) : resolved;
}

/**
 * Generates a CSS string that sets CSS custom properties on :root for the given theme.
 * Adds keyboard focus outlines and link underlines when High-Contrast mode is active.
 *
 * @param {Object} theme - The theme object.
 * @returns {string} CSS string with custom properties.
 */
export function getThemeCSS(theme) {
  const highContrastRules = theme.isHighContrast
    ? `
:focus-visible {
  outline: 2px solid ${theme.accent} !important;
  outline-offset: 2px !important;
}
a:link, a:visited {
  text-decoration: underline !important;
}`
    : '';

  return `:root {
  --dmj-bg: ${theme.bg};
  --dmj-surface: ${theme.surface};
  --dmj-surface-hover: ${theme.surfaceHover};
  --dmj-text: ${theme.text};
  --dmj-text-secondary: ${theme.textSecondary};
  --dmj-accent: ${theme.accent};
  --dmj-border: ${theme.border};
  color-scheme: dark;
}${highContrastRules}`;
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
