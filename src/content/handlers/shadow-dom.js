/**
 * @module handlers/shadow-dom
 * @description Shadow DOM piercing and styling handler for DarkModeJutsu.
 * Injects theme variables into open shadow roots and allows engines to process shadow DOM elements.
 */

const SHADOW_STYLE_ID = 'dmj-shadow-theme-style';

/**
 * Injects theme styling into an open shadowRoot.
 * @param {ShadowRoot} shadowRoot
 * @param {object} theme
 * @param {string} themeCSS
 */
export function injectShadowTheme(shadowRoot, theme, themeCSS) {
  try {
    if (!shadowRoot) return;

    let style = shadowRoot.getElementById(SHADOW_STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = SHADOW_STYLE_ID;
      shadowRoot.appendChild(style);
    }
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
  } catch {
    // shadow DOM may be restricted
  }
}

/**
 * Removes injected theme styles from an open shadowRoot.
 * @param {ShadowRoot} shadowRoot
 */
export function removeShadowTheme(shadowRoot) {
  try {
    if (!shadowRoot) return;
    const style = shadowRoot.getElementById(SHADOW_STYLE_ID);
    if (style) style.remove();
  } catch {
    // swallow
  }
}
