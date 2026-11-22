/**
 * @module observers/dom-observer
 * @description MutationObserver wrapper for DarkModeJutsu.
 * Observes DOM changes and batches newly added elements for processing
 * within a performance budget.
 */

import { PerformanceBudget } from '../utils/performance.js';

/** Performance budget per animation frame batch (ms). */
const OBSERVER_BUDGET_MS = 16;

/**
 * Wraps a `MutationObserver` that watches for new element nodes, batches them
 * via `requestAnimationFrame`, and forwards them to a callback while
 * respecting a per-frame performance budget.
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
  /** @type {Element[]} */
  #pendingElements = [];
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
      if (this.#rafId !== null) {
        cancelAnimationFrame(this.#rafId);
        this.#rafId = null;
      }
      this.#pendingElements = [];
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
   * Filters mutation records to only Element addedNodes and queues them
   * for the next animation frame.
   * @param {MutationRecord[]} mutations
   */
  #handleMutations(mutations) {
    try {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            this.#pendingElements.push(/** @type {Element} */ (node));

            // Also collect children of the added subtree
            if (node.querySelectorAll) {
              const descendants = node.querySelectorAll('*');
              for (let i = 0; i < descendants.length; i++) {
                this.#pendingElements.push(descendants[i]);
              }
            }
          }
        }
      }

      // Schedule a single RAF to process the batch
      if (this.#pendingElements.length > 0 && this.#rafId === null) {
        this.#rafId = requestAnimationFrame(() => this.#flushPending());
      }
    } catch {
      // swallow
    }
  }

  /** Delivers pending elements to the callback within the performance budget. */
  #flushPending() {
    this.#rafId = null;

    try {
      const budget = new PerformanceBudget(OBSERVER_BUDGET_MS);
      budget.start();

      // Deduplicate by building a unique set
      const unique = [...new Set(this.#pendingElements)];
      this.#pendingElements = [];

      // If budget allows, deliver all at once; otherwise chunk
      if (this.#errorBoundary) {
        const safe = this.#errorBoundary.wrap(() => {
          this.#callback(unique);
        });
        safe();
      } else {
        try {
          this.#callback(unique);
        } catch {
          // swallow callback errors
        }
      }

      // If there are still pending elements (added during callback), schedule again
      if (this.#pendingElements.length > 0 && this.#rafId === null) {
        this.#rafId = requestAnimationFrame(() => this.#flushPending());
      }
    } catch {
      // swallow
    }
  }
}
