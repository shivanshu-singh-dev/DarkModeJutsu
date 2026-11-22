/**
 * @fileoverview CSS Filter Engine for DarkModeJutsu.
 * The fastest and simplest dark mode engine — applies CSS filters (invert + hue-rotate)
 * to the entire page, then reverses them on media elements to preserve their appearance.
 */

import { injectPrintSafety, removePrintSafety } from '../handlers/print.js';

/** @type {string} ID for the filter engine style element */
const STYLE_ID = 'dmj-filter-engine';

/**
 * CSS content for the filter engine.
 * Inverts the entire page and hue-rotates to preserve color relationships,
 * then double-inverts media elements so images/videos look normal.
 */
const FILTER_CSS = `
html {
  filter: invert(1) hue-rotate(180deg) !important;
  background-color: #fff !important;
}
img, video, picture, canvas, svg image,
[style*="background-image"], iframe,
.gm-style, .mapboxgl-map, .leaflet-container {
  filter: invert(1) hue-rotate(180deg) !important;
}`;

/**
 * Applies the CSS filter dark mode to the page.
 * @param {Object} _theme - The theme object (unused by filter engine, kept for API consistency).
 */
export function apply(_theme) {
  try {
    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = FILTER_CSS;

    document.documentElement.style.colorScheme = 'dark';

    injectPrintSafety();
  } catch (err) {
    console.error('[DarkModeJutsu] CSS Filter engine apply failed:', err);
  }
}

/**
 * Removes the CSS filter dark mode from the page.
 */
export function remove() {
  try {
    const styleEl = document.getElementById(STYLE_ID);
    if (styleEl) {
      styleEl.remove();
    }

    document.documentElement.style.colorScheme = '';

    removePrintSafety();
  } catch (err) {
    console.error('[DarkModeJutsu] CSS Filter engine remove failed:', err);
  }
}

/**
 * Checks whether the CSS filter engine is currently applied.
 * @returns {boolean} True if the filter style element exists in the DOM.
 */
export function isApplied() {
  return !!document.getElementById(STYLE_ID);
}
