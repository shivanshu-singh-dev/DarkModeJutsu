/**
 * @module utils/style-cache
 * @description O(1) LRU Cache for computed element styles keyed by structural class signature.
 * Minimizes expensive synchronous `getComputedStyle()` style recalculations on large DOM trees
 * (e.g., 10,000+ cell grids, tables, and virtualized lists).
 */

export const DEFAULT_STYLE_CACHE_SIZE = 500;

/**
 * Extracts a normalized CSS class string safely for HTML and SVG elements.
 * @param {Element} element
 * @returns {string}
 */
export function getElementClassSignature(element) {
  if (!element) return '';
  try {
    let raw = '';
    if (typeof element.className === 'string') {
      raw = element.className;
    } else if (element.className && typeof element.className.baseVal === 'string') {
      raw = element.className.baseVal;
    } else if (typeof element.getAttribute === 'function') {
      raw = element.getAttribute('class') || '';
    }
    const trimmed = raw.trim();
    return trimmed ? trimmed.replace(/\s+/g, '.') : '';
  } catch {
    return '';
  }
}

/**
 * Least-Recently-Used (LRU) cache backed by Map insertion order.
 */
export class StyleCache {
  /** @type {number} */
  #maxSize;
  /** @type {Map<string, { bg: string, text: string, border: string }>} */
  #cache = new Map();
  /** @type {number} */
  #hits = 0;
  /** @type {number} */
  #misses = 0;
  /** @type {number} */
  #evictions = 0;

  /**
   * @param {number} [maxSize=500] - Maximum number of entries to retain.
   */
  constructor(maxSize = DEFAULT_STYLE_CACHE_SIZE) {
    this.#maxSize = Math.max(1, Number(maxSize) || DEFAULT_STYLE_CACHE_SIZE);
  }

  /** @returns {number} */
  get size() {
    return this.#cache.size;
  }

  /** @returns {number} */
  get maxSize() {
    return this.#maxSize;
  }

  /**
   * Builds a deterministic cache key from an element's tag, class names, and parent signature.
   * Returns `null` when the element (or its immediate parent) has inline styles or an `id`
   * so unique rules bypass the cache safely.
   *
   * @param {Element} element
   * @returns {string|null}
   */
  buildKey(element) {
    try {
      if (!element || !element.tagName) return null;

      // Bypass cache for elements with an explicit ID or inline styles
      if (element.id) return null;
      const inlineAttr = typeof element.getAttribute === 'function' ? element.getAttribute('style') : '';
      const inlineCss = element.style?.cssText || '';
      if ((inlineAttr && inlineAttr.trim()) || (inlineCss && inlineCss.trim())) {
        return null;
      }

      const tag = element.tagName.toUpperCase();
      const cls = getElementClassSignature(element);
      const selfKey = cls ? `${tag}.${cls}` : tag;

      const parent = element.parentElement;
      if (parent && parent.tagName) {
        if (parent.id) return null;
        const pInline = typeof parent.getAttribute === 'function' ? parent.getAttribute('style') : '';
        if (pInline && pInline.trim()) return null;

        const pTag = parent.tagName.toUpperCase();
        const pCls = getElementClassSignature(parent);
        const parentKey = pCls ? `${pTag}.${pCls}` : pTag;
        return `${parentKey}>${selfKey}`;
      }

      return selfKey;
    } catch {
      return null;
    }
  }

  /**
   * Retrieves a cached entry and promotes it to most-recently-used.
   * @param {string} key
   * @returns {{ bg: string, text: string, border: string } | undefined}
   */
  get(key) {
    if (!key || !this.#cache.has(key)) {
      this.#misses++;
      return undefined;
    }
    const value = this.#cache.get(key);
    // Refresh LRU order: delete and re-insert at tail
    this.#cache.delete(key);
    this.#cache.set(key, value);
    this.#hits++;
    return value;
  }

  /**
   * Inserts or updates an entry, evicting the least-recently-used item when at capacity.
   * @param {string} key
   * @param {{ bg: string, text: string, border: string }} value
   */
  set(key, value) {
    if (!key || !value) return;

    if (this.#cache.has(key)) {
      this.#cache.delete(key);
    } else if (this.#cache.size >= this.#maxSize) {
      const oldestKey = this.#cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.#cache.delete(oldestKey);
        this.#evictions++;
      }
    }

    this.#cache.set(key, value);
  }

  /**
   * Checks whether a key exists without altering LRU recency or hit/miss stats.
   * @param {string} key
   * @returns {boolean}
   */
  has(key) {
    return typeof key === 'string' && this.#cache.has(key);
  }

  /** Clears all cached entries and resets telemetry counters. */
  clear() {
    this.#cache.clear();
    this.#hits = 0;
    this.#misses = 0;
    this.#evictions = 0;
  }

  /**
   * Returns cache telemetry for diagnostics and tests.
   * @returns {{ size: number, maxSize: number, hits: number, misses: number, evictions: number, hitRate: number }}
   */
  getStats() {
    const total = this.#hits + this.#misses;
    return {
      size: this.#cache.size,
      maxSize: this.#maxSize,
      hits: this.#hits,
      misses: this.#misses,
      evictions: this.#evictions,
      hitRate: total > 0 ? this.#hits / total : 0
    };
  }
}
