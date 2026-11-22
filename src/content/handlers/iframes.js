/**
 * @module handlers/iframes
 * @description Handles iframe elements for DarkModeJutsu.
 * Same-origin iframes get styles injected into their contentDocument.
 * Cross-origin iframes get a CSS filter applied to the element itself.
 */

import { ELEMENT_TYPES } from '../../shared/constants.js';

const HANDLED_ATTR = 'data-dmj-handled';
const INJECTED_STYLE_ID = 'dmj-iframe-injected';

/**
 * Returns `true` if this handler should process the given element.
 *
 * @param {Element} element
 * @param {string} [elementType] - One of `ELEMENT_TYPES`.
 * @returns {boolean}
 */
export function shouldHandle(element, elementType) {
  try {
    if (elementType) {
      return elementType === ELEMENT_TYPES.IFRAME_SAME || elementType === ELEMENT_TYPES.IFRAME_CROSS;
    }
    return !!(element && element.tagName && element.tagName.toUpperCase() === 'IFRAME');
  } catch {
    return false;
  }
}

/**
 * Applies dark-mode treatment to an iframe.
 *
 * - **IFRAME_SAME**: Accesses `contentDocument` and injects the engine's CSS directly.
 * - **IFRAME_CROSS**: Applies `filter: invert(1) hue-rotate(180deg)` on the iframe element.
 *
 * Idempotent — calling twice on the same element has no extra effect.
 *
 * @param {Element} element - The `<iframe>` element.
 * @param {{ bg: string, surface: string, text: string, accent: string }} theme
 * @param {string} [elementType] - `IFRAME_SAME` or `IFRAME_CROSS`.
 * @param {{ css?: string }} [engine] - Engine object; `engine.css` holds the CSS to inject.
 */
export function handle(element, theme, elementType, engine) {
  try {
    if (!element) return;
    if (element.getAttribute(HANDLED_ATTR) === 'iframe') return;

    let type = elementType;
    if (!type) {
      try {
        const doc = element.contentDocument;
        type = doc ? ELEMENT_TYPES.IFRAME_SAME : ELEMENT_TYPES.IFRAME_CROSS;
      } catch {
        type = ELEMENT_TYPES.IFRAME_CROSS;
      }
    }

    if (type === ELEMENT_TYPES.IFRAME_SAME) {
      handleSameOrigin(element, theme, engine);
    } else {
      handleCrossOrigin(element);
    }

    element.setAttribute(HANDLED_ATTR, 'iframe');
  } catch {
    // never throw
  }
}

/**
 * Removes styles previously applied by {@link handle} and clears the data attribute.
 *
 * @param {Element} [element] - Optional single iframe; if omitted, restores all handled iframes.
 */
export function restore(element) {
  try {
    if (element) {
      element.style.removeProperty('filter');
      try {
        const doc = element.contentDocument;
        if (doc) {
          const injected = doc.getElementById(INJECTED_STYLE_ID);
          if (injected) injected.remove();
        }
      } catch {
        // cross-origin
      }
      element.removeAttribute(HANDLED_ATTR);
      return;
    }

    const handled = document.querySelectorAll(`[${HANDLED_ATTR}="iframe"]`);
    for (const el of handled) {
      el.style.removeProperty('filter');
      try {
        const doc = el.contentDocument;
        if (doc) {
          const injected = doc.getElementById(INJECTED_STYLE_ID);
          if (injected) injected.remove();
        }
      } catch {
        // cross-origin
      }
      el.removeAttribute(HANDLED_ATTR);
    }
  } catch {
    // never throw
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Injects CSS into the contentDocument of a same-origin iframe.
 * @param {HTMLIFrameElement} iframe
 * @param {object} theme
 * @param {{ css?: string }|undefined} engine
 */
function handleSameOrigin(iframe, theme, engine) {
  try {
    const doc = iframe.contentDocument;
    if (!doc) return;

    // Don't double-inject
    if (doc.getElementById(INJECTED_STYLE_ID)) return;

    const style = doc.createElement('style');
    style.id = INJECTED_STYLE_ID;

    if (engine && engine.css) {
      style.textContent = engine.css;
    } else {
      // Fallback: basic dark-mode overrides
      style.textContent = `
        html, body {
          background-color: ${theme.bg || '#181a1b'} !important;
          color: ${theme.text || '#e8e6e3'} !important;
        }
        * {
          border-color: ${theme.border || '#3a3a3a'} !important;
        }
      `;
    }

    (doc.head || doc.documentElement).appendChild(style);
  } catch {
    // If contentDocument becomes inaccessible, fall back to filter
    try {
      handleCrossOrigin(iframe);
    } catch {
      // swallow
    }
  }
}

/**
 * Applies a CSS filter to a cross-origin iframe element.
 * @param {HTMLIFrameElement} iframe
 */
function handleCrossOrigin(iframe) {
  iframe.style.setProperty('filter', 'invert(1) hue-rotate(180deg)', 'important');
}
