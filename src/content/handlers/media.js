/**
 * @module handlers/media
 * @description Handles media elements (img, video, audio, picture, source) for DarkModeJutsu.
 * Applies reverse CSS filters to preserve media appearance inside a globally-inverted page.
 */

import { ELEMENT_TYPES } from '../../shared/constants.js';

const HANDLED_ATTR = 'data-dmj-handled';

/**
 * Returns `true` if this handler should process the given element.
 *
 * @param {Element} element
 * @param {string} [elementType] - One of `ELEMENT_TYPES`.
 * @returns {boolean}
 */
export function shouldHandle(element, elementType) {
  try {
    if (elementType) return elementType === ELEMENT_TYPES.MEDIA;
    if (!element || !element.tagName) return false;
    const tag = element.tagName.toUpperCase();
    return tag === 'IMG' || tag === 'VIDEO' || tag === 'AUDIO' || tag === 'PICTURE' || tag === 'SOURCE';
  } catch {
    return false;
  }
}

/**
 * Applies dark-mode treatment to a media element.
 *
 * - For the CSS Filter engine the element receives a reverse
 *   `filter: invert(1) hue-rotate(180deg)` so the global inversion is cancelled out.
 * - For other engines an optional brightness reduction is applied when `options.dimImages`
 *   is `true`.
 *
 * The function is idempotent — calling it twice on the same element has no additional effect.
 *
 * @param {Element} element
 * @param {object} theme - Theme object (unused for media but kept for handler signature consistency).
 * @param {object} [options]
 * @param {boolean} [options.dimImages=false] - Whether to dim images slightly.
 * @param {number}  [options.brightness=0.8] - Brightness multiplier when dimming (0-1).
 * @param {string}  [options.engine='filter'] - Active engine name.
 */
export function handle(element, theme, options = {}) {
  try {
    if (!element) return;
    if (element.getAttribute(HANDLED_ATTR) === 'media') return;

    const { dimImages = false, brightness = 0.8, engine = 'filter' } = options;

    if (engine === 'filter') {
      // Reverse the global inversion so media looks normal
      element.style.setProperty('filter', 'invert(1) hue-rotate(180deg)', 'important');
    } else if (dimImages) {
      const b = typeof brightness === 'number' ? brightness : 0.8;
      element.style.setProperty('filter', `brightness(${b})`, 'important');
    }

    element.setAttribute(HANDLED_ATTR, 'media');
  } catch {
    // never throw
  }
}

/**
 * Removes styles previously applied by {@link handle} and clears the data attribute.
 *
 * @param {Element} [element] - Optional single element; if omitted, restores all handled media elements.
 */
export function restore(element) {
  try {
    if (element) {
      element.style.removeProperty('filter');
      element.removeAttribute(HANDLED_ATTR);
      return;
    }
    const handled = document.querySelectorAll(`[${HANDLED_ATTR}="media"]`);
    for (const el of handled) {
      el.style.removeProperty('filter');
      el.removeAttribute(HANDLED_ATTR);
    }
  } catch {
    // never throw
  }
}
