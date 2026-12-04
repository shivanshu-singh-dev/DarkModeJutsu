/**
 * @module handlers/custom-css
 * @description Injects and removes sanitized user-defined custom CSS rules per website.
 */

import { sanitizeCSS } from '../utils/css-sanitizer.js';

const CUSTOM_STYLE_ID = 'dmj-custom-site-css';

/**
 * Injects sanitized custom CSS rules into the document.
 * @param {string} css - Custom CSS text.
 */
export function applyCustomCSS(css) {
  try {
    const safeCss = sanitizeCSS(css);
    if (!safeCss) {
      removeCustomCSS();
      return;
    }

    let styleEl = document.getElementById(CUSTOM_STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = CUSTOM_STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = safeCss;
  } catch (err) {
    console.warn('[DarkModeJutsu] Failed to inject custom CSS:', err);
  }
}

/**
 * Removes previously injected custom CSS rules from the document.
 */
export function removeCustomCSS() {
  try {
    const styleEl = document.getElementById(CUSTOM_STYLE_ID);
    if (styleEl) {
      styleEl.remove();
    }
  } catch {
    // swallow
  }
}
