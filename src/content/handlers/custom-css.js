/**
 * @module handlers/custom-css
 * @description Injects and removes user-defined custom CSS rules per website.
 */

const CUSTOM_STYLE_ID = 'dmj-custom-site-css';

/**
 * Injects custom CSS rules into the document.
 * @param {string} css - Custom CSS text.
 */
export function applyCustomCSS(css) {
  try {
    if (!css || !css.trim()) {
      removeCustomCSS();
      return;
    }

    let styleEl = document.getElementById(CUSTOM_STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = CUSTOM_STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = css;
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
  } catch (err) {
    // swallow
  }
}
