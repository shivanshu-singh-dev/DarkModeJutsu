/**
 * @module dom
 * @description DOM traversal helpers for DarkModeJutsu.
 * Provides viewport partitioning, shadow-root-aware traversal, and LRU-cached
 * computed color extraction to eliminate layout thrashing on large DOM trees.
 */

import { StyleCache, DEFAULT_STYLE_CACHE_SIZE } from './style-cache.js';

/** Non-rendered tags that never require layout or visual styling checks. */
export const NON_VISUAL_TAGS = new Set([
  'SCRIPT', 'STYLE', 'META', 'LINK', 'NOSCRIPT', 'HEAD', 'TITLE', 'BASE', 'BR', 'WBR'
]);

/** Shared LRU cache for computed element colors (capped at 500 entries). */
export const computedStyleCache = new StyleCache(DEFAULT_STYLE_CACHE_SIZE);

/** Clears the shared computed style LRU cache (e.g. on theme change or engine removal). */
export function clearStyleCache() {
  computedStyleCache.clear();
}

/**
 * Returns telemetry from the shared style cache.
 * @returns {{ size: number, maxSize: number, hits: number, misses: number, evictions: number, hitRate: number }}
 */
export function getStyleCacheStats() {
  return computedStyleCache.getStats();
}

/**
 * Partitions elements under `root` into `visible` (currently in or near the viewport)
 * and `offscreen` buckets in a single DOM pass, reading `getBoundingClientRect()`
 * at most once per visual element to avoid layout thrashing.
 *
 * @param {Document|Element} [root=document] - The root to query from.
 * @param {number} [margin=100] - Viewport prefetch margin in pixels.
 * @returns {{ visible: Element[], offscreen: Element[] }}
 */
export function partitionElementsByViewport(root = document, margin = 100) {
  const visible = [];
  const offscreen = [];

  try {
    const queryRoot = root && root.querySelectorAll ? root : document;
    const all = queryRoot.querySelectorAll('*');
    const vw = (typeof window !== 'undefined' && window.innerWidth) || document.documentElement?.clientWidth || 0;
    const vh = (typeof window !== 'undefined' && window.innerHeight) || document.documentElement?.clientHeight || 0;

    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      try {
        if (!el || !el.tagName || NON_VISUAL_TAGS.has(el.tagName.toUpperCase())) {
          continue;
        }
        if (!el.getBoundingClientRect) continue;

        const rect = el.getBoundingClientRect();
        // Zero-area elements (including display: none subtrees) need no immediate processing
        if (rect.width === 0 && rect.height === 0) {
          continue;
        }

        const inViewport =
          rect.bottom >= -margin &&
          rect.right >= -margin &&
          rect.top <= vh + margin &&
          rect.left <= vw + margin;

        if (inViewport) {
          visible.push(el);
        } else {
          offscreen.push(el);
        }
      } catch {
        // skip unreadable element
      }
    }
  } catch {
    // swallow top-level errors
  }

  return { visible, offscreen };
}

/**
 * Returns all elements currently visible within the viewport under the given root.
 *
 * @param {Document|Element} [root=document] - The root to query from.
 * @returns {Element[]} Array of elements whose bounding rects intersect the viewport.
 */
export function getVisibleElements(root = document) {
  return partitionElementsByViewport(root, 0).visible;
}

/**
 * Returns every element under the given root, including elements inside open shadow roots.
 *
 * @param {Document|Element} [root=document] - The root to start from.
 * @returns {Element[]} Flat array of all elements.
 */
export function getAllElements(root = document) {
  const elements = [];
  try {
    walkDOM(root, (el) => elements.push(el));
  } catch {
    // swallow
  }
  return elements;
}

/**
 * Extracts computed background-color, color, and border-color for an element,
 * using an LRU style cache keyed by class/tag signature when safe.
 *
 * @param {Element} element
 * @param {StyleCache} [cache=computedStyleCache]
 * @returns {{ bg: string, text: string, border: string }}
 */
export function getComputedColors(element, cache = computedStyleCache) {
  const fallback = { bg: '', text: '', border: '' };
  try {
    if (!element) return fallback;

    const cacheKey = cache ? cache.buildKey(element) : null;
    if (cacheKey) {
      const cached = cache.get(cacheKey);
      if (cached) return cached;
    }

    const cs = window.getComputedStyle(element);
    const result = {
      bg: cs.backgroundColor || '',
      text: cs.color || '',
      border: cs.borderColor || '',
    };

    if (cache && cacheKey) {
      cache.set(cacheKey, result);
    }

    return result;
  } catch {
    return fallback;
  }
}

/**
 * Checks whether an element is visually rendered (not hidden by display, visibility,
 * opacity, or zero dimensions).
 *
 * @param {Element} element
 * @returns {boolean}
 */
export function isVisible(element) {
  try {
    if (!element || !element.getBoundingClientRect) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;

    const cs = window.getComputedStyle(element);
    if (cs.display === 'none') return false;
    if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    if (parseFloat(cs.opacity) === 0) return false;

    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether an element's bounding rect intersects the current viewport.
 *
 * @param {Element} element
 * @returns {boolean}
 */
export function isInViewport(element) {
  try {
    if (!element || !element.getBoundingClientRect) return false;
    const rect = element.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;

    return rect.bottom >= 0 && rect.right >= 0 && rect.top <= vh && rect.left <= vw;
  } catch {
    return false;
  }
}

/**
 * Walks the DOM tree depth-first starting from `root`, invoking `callback` for
 * each Element node encountered. Descends into open shadow roots when present.
 *
 * @param {Document|Element|ShadowRoot} root - Starting node.
 * @param {(element: Element) => void} callback - Called once per element.
 */
export function walkDOM(root, callback) {
  try {
    if (!root || typeof callback !== 'function') return;

    const children =
      root.querySelectorAll ? Array.from(root.children || []) : [];

    // If root itself is an element (not Document or ShadowRoot), call back
    if (typeof Element !== 'undefined' && root instanceof Element) {
      try {
        callback(root);
      } catch {
        // swallow per-element errors
      }
    }

    for (const child of children) {
      try {
        walkDOM(child, callback);

        // Descend into open shadow roots
        if (child.shadowRoot) {
          walkDOM(child.shadowRoot, callback);
        }
      } catch {
        // continue walking
      }
    }
  } catch {
    // swallow top-level errors
  }
}

/**
 * Returns the current page hostname.
 *
 * @returns {string}
 */
export function getHostname() {
  try {
    return location.hostname;
  } catch {
    return '';
  }
}
