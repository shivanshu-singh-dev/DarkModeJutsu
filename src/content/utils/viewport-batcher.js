/**
 * @module utils/viewport-batcher
 * @description Virtual viewport batch processor powered by IntersectionObserver and
 * idle frame slicing. Prioritizes elements as they approach the viewport while
 * progressively processing large off-screen subtrees without blocking the main thread.
 */

import { PerformanceBudget, scheduleIdle } from './performance.js';
import { partitionElementsByViewport } from './dom.js';

/**
 * Coordinates IntersectionObserver-based visibility prioritization alongside
 * budget-capped idle draining for huge DOM trees (10,000+ elements).
 */
export class ViewportBatchProcessor {
  /** @type {(elements: Element[]) => void} */
  #onBatch;
  /** @type {string} */
  #rootMargin;
  /** @type {number} */
  #frameBudgetMs;
  /** @type {IntersectionObserver|null} */
  #io = null;
  /** @type {Set<Element>} */
  #pending = new Set();
  /** @type {Set<Element>} */
  #visibleQueue = new Set();
  /** @type {number|null} */
  #rafId = null;
  /** @type {boolean} */
  #destroyed = false;
  /** @type {boolean} */
  #idleScheduled = false;

  /**
   * @param {(elements: Element[]) => void} onBatch - Callback receiving batches of elements to process.
   * @param {object} [options]
   * @param {string} [options.rootMargin='250px 0px'] - Preload margin around viewport.
   * @param {number} [options.frameBudgetMs=12] - Max ms per animation frame / idle slice.
   */
  constructor(onBatch, options = {}) {
    this.#onBatch = onBatch;
    this.#rootMargin = options.rootMargin || '250px 0px';
    this.#frameBudgetMs = Math.max(4, Number(options.frameBudgetMs) || 12);
  }

  /** @returns {number} Number of elements awaiting processing. */
  get pendingCount() {
    return this.#pending.size + this.#visibleQueue.size;
  }

  /**
   * Queues an array of elements for virtualized viewport & idle processing.
   * @param {Element[]} elements
   */
  observe(elements) {
    if (this.#destroyed || !Array.isArray(elements) || elements.length === 0) return;

    this.#ensureObserver();

    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      if (!el || this.#pending.has(el)) continue;
      this.#pending.add(el);
      if (this.#io) {
        try {
          this.#io.observe(el);
        } catch {
          // Element may not be observable (e.g. non-Element); idle pass will skip or handle
        }
      }
    }

    if (this.#pending.size > 0 && !this.#idleScheduled) {
      this.#scheduleIdleDrain();
    }
  }

  /** Disconnects observers, cancels scheduled work, and releases all element references. */
  destroy() {
    this.#destroyed = true;
    if (this.#io) {
      try {
        this.#io.disconnect();
      } catch {
        // swallow
      }
      this.#io = null;
    }
    if (this.#rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.#rafId);
      this.#rafId = null;
    }
    this.#pending.clear();
    this.#visibleQueue.clear();
    this.#idleScheduled = false;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  #ensureObserver() {
    if (this.#io || this.#destroyed) return;
    if (typeof IntersectionObserver !== 'function') return;

    try {
      this.#io = new IntersectionObserver(
        (entries) => {
          if (this.#destroyed) return;
          for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            if (entry.isIntersecting) {
              const target = entry.target;
              this.#pending.delete(target);
              this.#visibleQueue.add(target);
              try {
                this.#io?.unobserve(target);
              } catch {
                // swallow
              }
            }
          }

          if (this.#visibleQueue.size > 0 && this.#rafId === null) {
            this.#scheduleVisibleFlush();
          }
        },
        { rootMargin: this.#rootMargin }
      );
    } catch {
      this.#io = null;
    }
  }

  #scheduleVisibleFlush() {
    const scheduleFn = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb) => setTimeout(cb, 0);

    this.#rafId = scheduleFn(() => {
      this.#rafId = null;
      if (this.#destroyed || this.#visibleQueue.size === 0) return;

      const batch = Array.from(this.#visibleQueue);
      this.#visibleQueue.clear();

      try {
        this.#onBatch(batch);
      } catch {
        // isolate callback failures
      }
    });
  }

  #scheduleIdleDrain() {
    if (this.#destroyed || this.#pending.size === 0) {
      this.#idleScheduled = false;
      return;
    }

    this.#idleScheduled = true;
    scheduleIdle(() => {
      this.#idleScheduled = false;
      if (this.#destroyed || this.#pending.size === 0) return;

      const budget = new PerformanceBudget(this.#frameBudgetMs);
      const chunk = [];

      // Pull slices from pending until frame budget or modest chunk cap reached
      for (const el of this.#pending) {
        chunk.push(el);
        this.#pending.delete(el);
        if (this.#io) {
          try {
            this.#io.unobserve(el);
          } catch {
            // swallow
          }
        }
        // Check budget periodically every 32 elements to avoid high-overhead clock calls
        if ((chunk.length & 31) === 0 && !budget.hasRemaining()) {
          break;
        }
        if (chunk.length >= 256) break;
      }

      if (chunk.length > 0) {
        try {
          this.#onBatch(chunk);
        } catch {
          // isolate callback failures
        }
      }

      if (!this.#destroyed && this.#pending.size > 0) {
        this.#scheduleIdleDrain();
      }
    });
  }
}

/**
 * Runs the two-stage viewport-first processing pipeline:
 * 1. Processes visible viewport elements synchronously within `initBudgetMs`.
 * 2. Hands off remaining visible overflow and offscreen elements to `ViewportBatchProcessor`.
 *
 * @param {object} config
 * @param {number} config.initBudgetMs - Time budget for initial synchronous viewport pass.
 * @param {(elements: Element[]) => void} config.onImmediate - Synchronous callback for immediate viewport batch.
 * @param {(elements: Element[]) => void} config.onDeferred - Async callback for IntersectionObserver / idle batches.
 * @param {Document|Element} [config.root=document]
 * @returns {ViewportBatchProcessor|null} Active batcher instance to destroy on cleanup, or null.
 */
export function startViewportPipeline({ initBudgetMs, onImmediate, onDeferred, root = document }) {
  const budget = new PerformanceBudget(initBudgetMs);
  const { visible, offscreen } = partitionElementsByViewport(root, 100);
  const immediate = [];
  const deferred = [];

  for (let i = 0; i < visible.length; i++) {
    if ((i & 31) === 0 && !budget.hasRemaining()) {
      for (let j = i; j < visible.length; j++) deferred.push(visible[j]);
      break;
    }
    immediate.push(visible[i]);
  }

  for (let i = 0; i < offscreen.length; i++) {
    deferred.push(offscreen[i]);
  }

  if (immediate.length > 0) {
    onImmediate(immediate);
  }

  if (deferred.length === 0) return null;

  const batcher = new ViewportBatchProcessor(onDeferred);
  batcher.observe(deferred);
  return batcher;
}
