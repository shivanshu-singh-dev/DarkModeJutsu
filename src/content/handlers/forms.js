/**
 * @module handlers/forms
 * @description Handles form elements for DarkModeJutsu.
 * Applies dark theme colors, color-scheme, and global form styles.
 */

import { ELEMENT_TYPES } from '../../shared/constants.js';

const HANDLED_ATTR = 'data-dmj-handled';
const GLOBAL_STYLE_ID = 'dmj-form-styles';

/**
 * Returns `true` if this handler should process the given element.
 *
 * @param {Element} element
 * @param {string} [elementType] - One of `ELEMENT_TYPES`.
 * @returns {boolean}
 */
export function shouldHandle(element, elementType) {
  try {
    if (elementType) return elementType === ELEMENT_TYPES.FORM;
    if (!element || !element.tagName) return false;
    const tag = element.tagName.toUpperCase();
    return (
      tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON' ||
      tag === 'LABEL' || tag === 'FIELDSET' || tag === 'LEGEND' || tag === 'OPTION' ||
      tag === 'OPTGROUP' || tag === 'OUTPUT' || tag === 'PROGRESS' || tag === 'METER'
    );
  } catch {
    return false;
  }
}

/**
 * Applies dark-mode styling to a form element.
 *
 * Idempotent — calling twice on the same element does nothing extra.
 *
 * @param {Element} element
 * @param {{ bg: string, surface: string, text: string, accent: string, textSecondary?: string, border?: string }} theme
 */
export function handle(element, theme) {
  try {
    if (!element || !theme) return;
    if (element.getAttribute(HANDLED_ATTR) === 'form') return;

    const tag = element.tagName.toUpperCase();

    // Base dark styling
    element.style.setProperty('background-color', theme.surface, 'important');
    element.style.setProperty('color', theme.text, 'important');
    element.style.setProperty('border-color', theme.border || theme.accent, 'important');
    element.style.setProperty('color-scheme', 'dark', 'important');

    // Type-specific adjustments
    if (tag === 'INPUT') {
      const inputType = (element.getAttribute('type') || 'text').toLowerCase();

      if (inputType === 'color') {
        // Color pickers shouldn't have forced background
        element.style.removeProperty('background-color');
      } else if (inputType === 'range') {
        // Range inputs: only accent color
        element.style.setProperty('accent-color', theme.accent, 'important');
        element.style.removeProperty('background-color');
      } else if (inputType === 'date' || inputType === 'datetime-local' ||
                 inputType === 'time' || inputType === 'month' || inputType === 'week') {
        element.style.setProperty('color-scheme', 'dark', 'important');
      }
    }

    if (tag === 'SELECT' || tag === 'OPTION' || tag === 'OPTGROUP') {
      element.style.setProperty('background-color', theme.surface, 'important');
      element.style.setProperty('color', theme.text, 'important');
    }

    if (tag === 'PROGRESS' || tag === 'METER') {
      element.style.setProperty('accent-color', theme.accent, 'important');
    }

    if (tag === 'BUTTON') {
      element.style.setProperty('background-color', theme.surface, 'important');
      element.style.setProperty('color', theme.text, 'important');
    }

    if (tag === 'LABEL' || tag === 'LEGEND' || tag === 'OUTPUT') {
      // Text-only elements: just recolor text, skip background
      element.style.removeProperty('background-color');
      element.style.setProperty('color', theme.text, 'important');
    }

    element.setAttribute(HANDLED_ATTR, 'form');
  } catch {
    // never throw
  }
}

/**
 * Removes styles previously applied by {@link handle} and clears the data attribute.
 *
 * @param {Element} [element] - Optional single element; if omitted, restores all form elements and cleans up global style.
 */
export function restore(element) {
  try {
    if (element) {
      element.style.removeProperty('background-color');
      element.style.removeProperty('color');
      element.style.removeProperty('border-color');
      element.style.removeProperty('color-scheme');
      element.style.removeProperty('accent-color');
      element.removeAttribute(HANDLED_ATTR);
      return;
    }

    const handled = document.querySelectorAll(`[${HANDLED_ATTR}="form"]`);
    for (const el of handled) {
      el.style.removeProperty('background-color');
      el.style.removeProperty('color');
      el.style.removeProperty('border-color');
      el.style.removeProperty('color-scheme');
      el.style.removeProperty('accent-color');
      el.removeAttribute(HANDLED_ATTR);
    }

    const globalStyle = document.getElementById(GLOBAL_STYLE_ID);
    if (globalStyle) globalStyle.remove();
  } catch {
    // never throw
  }
}

/**
 * Injects a global `<style>` tag with dark-mode rules for `:root` color-scheme,
 * `::placeholder`, `:-webkit-autofill`, `::selection`, and focus rings.
 *
 * Idempotent — only one style tag is ever injected.
 */
export function applyGlobalFormStyles() {
  try {
    if (document.getElementById(GLOBAL_STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = GLOBAL_STYLE_ID;
    style.textContent = `
      :root {
        color-scheme: dark !important;
      }

      ::placeholder {
        color: rgba(255, 255, 255, 0.5) !important;
        opacity: 1 !important;
      }

      input:-webkit-autofill,
      input:-webkit-autofill:hover,
      input:-webkit-autofill:focus,
      textarea:-webkit-autofill,
      select:-webkit-autofill {
        -webkit-text-fill-color: #e8e6e3 !important;
        -webkit-box-shadow: 0 0 0 1000px #181a1b inset !important;
        transition: background-color 5000s ease-in-out 0s;
      }

      ::selection {
        background-color: rgba(100, 149, 237, 0.4) !important;
        color: #e8e6e3 !important;
      }

      :focus-visible {
        outline-color: cornflowerblue !important;
      }
    `;

    (document.head || document.documentElement).appendChild(style);
  } catch {
    // never throw
  }
}
