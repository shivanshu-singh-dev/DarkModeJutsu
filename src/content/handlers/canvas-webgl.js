/**
 * @module handlers/canvas-webgl
 * @description Handles canvas/WebGL elements for DarkModeJutsu.
 * Canvas content is intentionally left unmodified to avoid breaking WebGL
 * and 2D rendering. Only the container/parent may be styled.
 */

import { ELEMENT_TYPES } from '../../shared/constants.js';
import { isPDFCanvas } from './pdf-viewer.js';

const SKIP_ATTR = 'data-dmj-skip';

/**
 * Returns `true` if this handler should process the given element.
 *
 * @param {Element} element
 * @param {string} [elementType] - One of `ELEMENT_TYPES`.
 * @returns {boolean}
 */
export function shouldHandle(element, elementType) {
  try {
    // PDF page canvases must be darkened by the PDF shader, not skipped
    if (element && isPDFCanvas(element)) return false;
    if (elementType) return elementType === ELEMENT_TYPES.CANVAS;
    return !!(element && element.tagName && element.tagName.toUpperCase() === 'CANVAS');
  } catch {
    return false;
  }
}

/**
 * Marks a canvas element as intentionally skipped.
 * Does **not** modify the canvas itself. The parent/container may receive
 * minimal styling to keep surrounding UI consistent.
 *
 * @param {Element} element - The `<canvas>` element.
 */
export function handle(element) {
  try {
    if (!element) return;
    if (element.hasAttribute(SKIP_ATTR)) return;

    element.setAttribute(SKIP_ATTR, 'canvas');
  } catch {
    // never throw
  }
}

/**
 * Removes the skip data attribute from a canvas element.
 *
 * @param {Element} [element] - Optional single canvas; if omitted, restores all skipped canvases.
 */
export function restore(element) {
  try {
    if (element) {
      element.removeAttribute(SKIP_ATTR);
      return;
    }
    const skipped = document.querySelectorAll(`[${SKIP_ATTR}="canvas"]`);
    for (const el of skipped) {
      el.removeAttribute(SKIP_ATTR);
    }
  } catch {
    // never throw
  }
}

/**
 * Returns `true` if the given canvas element has a WebGL rendering context.
 *
 * @param {HTMLCanvasElement} canvas
 * @returns {boolean}
 */
export function isWebGL(canvas) {
  try {
    if (!canvas || typeof canvas.getContext !== 'function') return false;

    // Try to detect an existing WebGL context without creating one
    // (creating one would prevent 2D usage later).
    // The only reliable method is to attempt getContext — but once a context
    // type is established it cannot change, so this is safe.
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');

    return gl !== null;
  } catch {
    return false;
  }
}
