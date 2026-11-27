/**
 * @module utils/batch-styler
 * @description Shared read-then-write element batch processor for DOM dark mode engines.
 * Separates style reads (`getComputedColors` via LRU cache) from style mutations
 * to eliminate interleaved layout thrashing across large DOM trees.
 */

import { ELEMENT_TYPES } from '../../shared/constants.js';
import { isLight, isTransparent } from './color.js';
import { getComputedColors, walkDOM } from './dom.js';
import { classifyElement, shouldSkipElement } from './classifier.js';
import * as mediaHandler from '../handlers/media.js';
import * as formsHandler from '../handlers/forms.js';
import * as iframesHandler from '../handlers/iframes.js';
import * as canvasHandler from '../handlers/canvas-webgl.js';
import * as svgHandler from '../handlers/svg.js';
import * as pdfViewer from '../handlers/pdf-viewer.js';
import { injectShadowTheme } from '../handlers/shadow-dom.js';

/**
 * Computes shallow ancestor depth to alternate between page bg and card surface colors.
 * @param {Element} element
 * @param {string} handledAttr
 * @returns {number}
 */
export function getElementDepth(element, handledAttr) {
  let depth = 0;
  let current = element?.parentElement;
  while (current && depth < 10) {
    if (current.hasAttribute && current.hasAttribute(handledAttr)) {
      depth++;
    }
    current = current.parentElement;
  }
  return depth;
}

/**
 * Processes a batch of elements using a strict two-phase Read -> Write pipeline
 * to prevent forced synchronous style recalculations (layout thrash).
 *
 * @param {Element[]} elements - Elements to process.
 * @param {object} theme - Active theme palette.
 * @param {object} options
 * @param {string} options.handledAttr - Data attribute marking processed nodes.
 * @param {import('./error-boundary.js').ErrorBoundary} options.errorBoundary
 * @param {boolean} [options.important=false] - Whether to set `!important` priority on inline styles.
 * @param {boolean} [options.useDepth=true] - Alternate bg/surface by nesting depth.
 * @param {boolean} [options.useSvgHandler=false] - Delegate SVG elements to svgHandler.
 */
export function processElementBatch(elements, theme, options) {
  if (!Array.isArray(elements) || elements.length === 0 || !theme || !options) return;

  const {
    handledAttr,
    errorBoundary,
    important = false,
    useDepth = true,
    useSvgHandler = false
  } = options;

  /** @type {Array<{ el: Element, classification: string }>} */
  const specialQueue = [];
  /** @type {Array<{ el: Element, colors: { bg: string, text: string, border: string }, depth: number }>} */
  const styleQueue = [];
  /** @type {Element[]} */
  const shadowChildren = [];

  // ── Phase 1: Pure READ pass (classification + LRU cached style lookups) ─────
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!el || el.nodeType !== 1) continue;
    if (el.hasAttribute(handledAttr)) continue;
    if (typeof el.id === 'string' && el.id.startsWith('dmj-')) continue;

    errorBoundary.run(() => {
      const classification = classifyElement(el);
      if (shouldSkipElement(el, classification)) return;

      if (
        classification === ELEMENT_TYPES.MEDIA ||
        classification === ELEMENT_TYPES.FORM ||
        classification === ELEMENT_TYPES.IFRAME_SAME ||
        classification === ELEMENT_TYPES.IFRAME_CROSS ||
        classification === ELEMENT_TYPES.CANVAS ||
        classification === ELEMENT_TYPES.PDF ||
        classification === ELEMENT_TYPES.SHADOW_OPEN ||
        (useSvgHandler && classification === ELEMENT_TYPES.SVG)
      ) {
        specialQueue.push({ el, classification });
        return;
      }

      const colors = getComputedColors(el);
      if (!colors) return;

      const depth = useDepth ? getElementDepth(el, handledAttr) : 1;
      styleQueue.push({ el, colors, depth });
    });
  }

  // ── Phase 2: Pure WRITE pass (mutations only — zero interleaved reads) ──────
  for (let i = 0; i < specialQueue.length; i++) {
    const { el, classification } = specialQueue[i];
    errorBoundary.run(() => {
      switch (classification) {
        case ELEMENT_TYPES.MEDIA:
          if (mediaHandler.shouldHandle(el)) mediaHandler.handle(el, theme);
          break;
        case ELEMENT_TYPES.FORM:
          if (formsHandler.shouldHandle(el)) formsHandler.handle(el, theme);
          break;
        case ELEMENT_TYPES.IFRAME_SAME:
        case ELEMENT_TYPES.IFRAME_CROSS:
          if (iframesHandler.shouldHandle(el)) iframesHandler.handle(el, theme, classification);
          break;
        case ELEMENT_TYPES.CANVAS:
          if (canvasHandler.shouldHandle(el)) canvasHandler.handle(el, theme);
          break;
        case ELEMENT_TYPES.SVG:
          svgHandler.handle(el, theme);
          break;
        case ELEMENT_TYPES.PDF:
          pdfViewer.handle(el, theme);
          break;
        case ELEMENT_TYPES.SHADOW_OPEN:
          if (el.shadowRoot) {
            injectShadowTheme(el.shadowRoot, theme);
            walkDOM(el.shadowRoot, (child) => {
              if (child && child !== el && !child.hasAttribute(handledAttr)) {
                shadowChildren.push(child);
              }
            });
          }
          break;
      }
      if (handledAttr !== 'data-dmj-handled') {
        el.setAttribute(handledAttr, 'true');
      }
    });
  }

  for (let i = 0; i < styleQueue.length; i++) {
    const { el, colors, depth } = styleQueue[i];
    errorBoundary.run(() => {
      const bgTarget = depth % 2 === 0 ? theme.bg : theme.surface;

      if (colors.bg && !isTransparent(colors.bg) && isLight(colors.bg)) {
        if (important) {
          el.style.setProperty('background-color', bgTarget, 'important');
        } else {
          el.style.backgroundColor = bgTarget;
        }
      }

      if (colors.text && !isTransparent(colors.text) && !isLight(colors.text)) {
        if (important) {
          el.style.setProperty('color', theme.text, 'important');
        } else {
          el.style.color = theme.text;
        }
      }

      if (colors.border && !isTransparent(colors.border) && isLight(colors.border)) {
        if (important) {
          el.style.setProperty('border-color', theme.border, 'important');
        } else {
          el.style.borderColor = theme.border;
        }
      }

      el.setAttribute(handledAttr, 'true');
    });
  }

  // Recurse cleanly for newly discovered open shadow roots
  if (shadowChildren.length > 0) {
    processElementBatch(shadowChildren, theme, options);
  }
}
