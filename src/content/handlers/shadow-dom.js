/**
 * @module handlers/shadow-dom
 * @description Shadow DOM piercing and styling handler for DarkModeJutsu.
 * Injects theme variables and adopted constructable stylesheets into open shadow roots.
 */

import { injectAdoptedDarkSheet, removeAdoptedDarkSheet } from './adopted-stylesheets.js';

const SHADOW_STYLE_ID = 'dmj-shadow-theme-style';

/**
 * Injects theme styling into an open shadowRoot.
 * Supports both constructable stylesheets (adoptedStyleSheets) and injected <style> tags.
 *
 * @param {ShadowRoot} shadowRoot
 * @param {object} theme
 * @param {string} [themeCSS]
 */
export function injectShadowTheme(shadowRoot, theme, themeCSS) {
  try {
    if (!shadowRoot) return;

    // 1. Constructable Stylesheets injection (modern Web Components)
    injectAdoptedDarkSheet(shadowRoot, theme);

    // 2. Traditional <style> fallback for roots that don't support adoptedStyleSheets
    let style = shadowRoot.getElementById ? shadowRoot.getElementById(SHADOW_STYLE_ID) : null;
    if (!style && shadowRoot.appendChild) {
      style = document.createElement('style');
      style.id = SHADOW_STYLE_ID;
      shadowRoot.appendChild(style);
    }
    if (style) {
      style.textContent = `
        :host {
          --dmj-bg: ${theme.bg};
          --dmj-surface: ${theme.surface};
          --dmj-text: ${theme.text};
          --dmj-accent: ${theme.accent};
          --dmj-border: ${theme.border};
          color-scheme: dark;
        }
        ${themeCSS || ''}
      `;
    }
  } catch {
    // shadow DOM may be restricted
  }
}

/**
 * Removes injected theme styles and adopted sheets from an open shadowRoot.
 * @param {ShadowRoot} shadowRoot
 */
export function removeShadowTheme(shadowRoot) {
  try {
    if (!shadowRoot) return;

    // Remove adopted constructable stylesheet
    removeAdoptedDarkSheet(shadowRoot);

    // Remove fallback <style> tag
    const style = shadowRoot.getElementById ? shadowRoot.getElementById(SHADOW_STYLE_ID) : null;
    if (style) style.remove();
  } catch {
    // swallow
  }
}
