/**
 * @module classifier
 * @description Classifies DOM elements by type so the correct handler is applied.
 */

import { ELEMENT_TYPES } from '../../shared/constants.js';
import { isPDFElement } from '../handlers/pdf-viewer.js';

/** Tag names that represent media elements. */
const MEDIA_TAGS = new Set(['IMG', 'VIDEO', 'AUDIO', 'PICTURE', 'SOURCE']);

/** Tag names that represent form elements. */
const FORM_TAGS = new Set([
  'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'LABEL',
  'FIELDSET', 'LEGEND', 'OPTION', 'OPTGROUP', 'OUTPUT',
  'PROGRESS', 'METER',
]);

/** CSS selectors that identify well-known code editor containers. */
const CODE_EDITOR_SELECTORS = '.cm-editor, .CodeMirror, .monaco-editor, .ace_editor';

/** CSS selectors for well-known map container libraries. */
const MAP_PARENT_SELECTORS = '.gm-style, .mapboxgl-map, .leaflet-container';

/**
 * Classifies a DOM element into one of the known `ELEMENT_TYPES`.
 *
 * @param {Element} element - The element to classify.
 * @returns {string} One of the `ELEMENT_TYPES` values.
 */
export function classifyElement(element) {
  try {
    if (!element || !element.tagName) return ELEMENT_TYPES.SKIP;

    const tag = element.tagName.toUpperCase();

    // PDF Elements (Embeds, PDF.js canvases, viewer elements) ---------------
    if (isPDFElement(element)) return ELEMENT_TYPES.PDF;

    // Media ------------------------------------------------------------------
    if (MEDIA_TAGS.has(tag)) return ELEMENT_TYPES.MEDIA;

    // Canvas -----------------------------------------------------------------
    if (tag === 'CANVAS') return ELEMENT_TYPES.CANVAS;

    // SVG --------------------------------------------------------------------
    if (tag === 'SVG' || tag === 'svg') return ELEMENT_TYPES.SVG;
    if (element.closest && element.closest('svg')) return ELEMENT_TYPES.SVG;

    // Form -------------------------------------------------------------------
    if (FORM_TAGS.has(tag)) return ELEMENT_TYPES.FORM;

    // Iframe -----------------------------------------------------------------
    if (tag === 'IFRAME') {
      try {
        // Accessing contentDocument throws for cross-origin iframes
        const doc = element.contentDocument; // eslint-disable-line no-unused-vars
        return ELEMENT_TYPES.IFRAME_SAME;
      } catch {
        return ELEMENT_TYPES.IFRAME_CROSS;
      }
    }

    // Shadow DOM -------------------------------------------------------------
    if (element.shadowRoot) return ELEMENT_TYPES.SHADOW_OPEN;
    if (tag.includes('-') && !element.shadowRoot) return ELEMENT_TYPES.SHADOW_CLOSED;

    // Map containers ---------------------------------------------------------
    if (isMapElement(element)) return ELEMENT_TYPES.MAP;

    // Code editors -----------------------------------------------------------
    if (isCodeEditor(element)) return ELEMENT_TYPES.CODE_EDITOR;

    return ELEMENT_TYPES.STANDARD;
  } catch {
    return ELEMENT_TYPES.SKIP;
  }
}

/**
 * Returns `true` when the element (given its type) should be skipped entirely.
 *
 * @param {Element} element - The DOM element.
 * @param {string} type - The classified element type.
 * @returns {boolean}
 */
export function shouldSkipElement(element, type) {
  try {
    const t = type || classifyElement(element);
    return (
      t === ELEMENT_TYPES.CANVAS ||
      t === ELEMENT_TYPES.MAP ||
      t === ELEMENT_TYPES.CODE_EDITOR ||
      t === ELEMENT_TYPES.SKIP
    );
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Heuristic: is this element part of an embedded map widget?
 * @param {Element} el
 * @returns {boolean}
 */
function isMapElement(el) {
  try {
    // Check class/id for "map" and presence of a canvas child
    const classAndId = ((el.className || '') + ' ' + (el.id || '')).toLowerCase();
    if (classAndId.includes('map') && el.querySelector && el.querySelector('canvas')) {
      return true;
    }

    // Check if a known map library parent wraps this element
    if (el.closest && el.closest(MAP_PARENT_SELECTORS)) return true;

    return false;
  } catch {
    return false;
  }
}

/**
 * Heuristic: is this element (or a parent) a code editor container?
 * @param {Element} el
 * @returns {boolean}
 */
function isCodeEditor(el) {
  try {
    if (el.matches && el.matches(CODE_EDITOR_SELECTORS)) return true;
    if (el.closest && el.closest(CODE_EDITOR_SELECTORS)) return true;
    if (el.hasAttribute && el.hasAttribute('data-mode-id')) return true;
    return false;
  } catch {
    return false;
  }
}
