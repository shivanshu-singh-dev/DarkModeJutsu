/**
 * @module observers/dom-observer
 * @description MutationObserver wrapper for DarkModeJutsu.
 * Observes DOM changes, ignores extension-owned elements and non-visual tags,
 * deduplicates added subtrees, and delivers batches within a 16ms frame budget.
 */

import { PerformanceBudget } from '../utils/performance.js';
import { NON_VISUAL_TAGS } from '../utils/dom.js';

/** Performance budget per animation frame batch (ms). */
const OBSERVER_BUDGET_MS = 16;

/** Maximum elements delivered per callback chunk before re-checking frame budget. */
const CHUNK_SIZE = 200;

/**
 * Wraps a `MutationObserver` that watches for new element nodes, deduplicates
 * and batches them via `requestAnimationFrame`, and enforces a 16ms frame budget.
 */
export class DOMObserver {
  /** @type {((elements: Element[]) => void)} */
  #callback;
  /** @type {import('../utils/error-boundary.js').ErrorBoundary|null} */
  #errorBoundary;
  /** @type {MutationObserver|null} */
  #observer = null;
  /** @type {boolean} */
  #running = false;
  /** @type {Set<Element>} */
  #pendingSet = new Set();
  /** @type {number|null} */
  #rafId = null;

  /**
   * @param {(elements: Element[]) => void} callback - Receives batches of newly added elements.
   * @param {import('../utils/error-boundary.js').ErrorBoundary} [errorBoundary] - Optional error boundary.
   */
  constructor(callback, errorBoundary) {
    this.#callback = callback;
    this.#errorBoundary = errorBoundary ?? null;
  }

  /**
   * Creates and starts the underlying `MutationObserver`, watching `root` for
   * `childList` + `subtree` changes.
   *
   * @param {Element|Document} [root=document.body] - The root node to observe.
   */
  start(root = (document.body || document.documentElement)) {
    try {
      if (this.#running) return;
      const target = root || document.documentElement || document;
      if (!target) return;

      this.#observer = new MutationObserver((mutations) => {
        this.#handleMutations(mutations);
      });

      this.#observer.observe(target, { childList: true, subtree: true });
      this.#running = true;
    } catch {
      // swallow — observer could not be created
    }
  }

  /** Disconnects the observer and cancels any pending animation frame. */
  stop() {
    try {
      if (this.#observer) {
        this.#observer.disconnect();
        this.#observer = null;
      }
      if (this.#rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.#rafId);
        this.#rafId = null;
      }
      this.#pendingSet.clear();
      this.#running = false;
    } catch {
      this.#running = false;
    }
  }

  /**
   * Returns whether the observer is currently active.
   * @returns {boolean}
   */
  isRunning() {
    return this.#running;
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  /**
   * Checks if a node should be queued for dark-mode processing.
   * @param {Element} el
   * @returns {boolean}
   */
  #isEligibleElement(el) {
    if (!el || el.nodeType !== 1 || !el.tagName) return false;
    if (NON_VISUAL_TAGS.has(el.tagName.toUpperCase())) return false;
    if (typeof el.id === 'string' && el.id.startsWith('dmj-')) return false;
    return true;
  }

  /**
   * Filters mutation records to visual Element addedNodes and queues them
   * for the next animation frame.
   * @param {MutationRecord[]} mutations
   */
  #handleMutations(mutations) {
    try {
      for (let m = 0; m < mutations.length; m++) {
        const addedNodes = mutations[m].addedNodes;
        for (let a = 0; a < addedNodes.length; a++) {
          const node = /** @type {Element} */ (addedNodes[a]);
          if (!this.#isEligibleElement(node)) continue;

          this.#pendingSet.add(node);

          // Collect visual descendants once; avoid duplicates across nested mutations
          if (node.querySelectorAll) {
            const descendants = node.querySelectorAll('*');
            for (let i = 0; i < descendants.length; i++) {
              const desc = descendants[i];
              if (!this.#pendingSet.has(desc) && this.#isEligibleElement(desc)) {
                this.#pendingSet.add(desc);
              }
            }
          }
        }
      }

      if (this.#pendingSet.size > 0 && this.#rafId === null) {
        this.#scheduleFlush();
      }
    } catch {
      // swallow
    }
  }

  #scheduleFlush() {
    const scheduleFn = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb) => setTimeout(cb, 0);
    this.#rafId = scheduleFn(() => this.#flushPending());
  }

  /** Delivers pending elements to the callback while respecting the 16ms frame budget. */
  #flushPending() {
    this.#rafId = null;

    try {
      const budget = new PerformanceBudget(OBSERVER_BUDGET_MS);

      while (this.#pendingSet.size > 0 && budget.hasRemaining()) {
        const chunk = [];
        for (const el of this.#pendingSet) {
          this.#pendingSet.delete(el);
          chunk.push(el);
          if (chunk.length >= CHUNK_SIZE) break;
        }

        if (chunk.length === 0) break;

        if (this.#errorBoundary) {
          const safe = this.#errorBoundary.wrap(() => {
            this.#callback(chunk);
          });
          safe();
        } else {
          try {
            this.#callback(chunk);
          } catch {
            // swallow callback errors
          }
        }
      }

      if (this.#pendingSet.size > 0 && this.#running && this.#rafId === null) {
        this.#scheduleFlush();
      }
    } catch {
      // swallow
    }
  }
}
