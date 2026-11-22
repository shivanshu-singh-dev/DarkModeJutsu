/**
 * @module performance
 * @description Performance budget tracker and scheduling utilities for DarkModeJutsu.
 */

/**
 * Tracks a time budget in milliseconds and reports whether it has been exceeded.
 */
export class PerformanceBudget {
  /** @type {number} */
  #budgetMs;
  /** @type {number} */
  #startTime = 0;

  /**
   * @param {number} budgetMs - Maximum allowed execution time in milliseconds.
   */
  constructor(budgetMs) {
    this.#budgetMs = budgetMs;
    this.start();
  }

  /** Records the current timestamp as the start of the budget window. */
  start() {
    this.#startTime = performance.now();
  }

  /**
   * Returns `true` if the elapsed time is still within the budget.
   * @returns {boolean}
   */
  check() {
    return this.elapsed() < this.#budgetMs;
  }

  /**
   * Alias for check() to verify if budget has remaining time.
   * @returns {boolean}
   */
  hasRemaining() {
    return this.check();
  }

  /**
   * Returns the number of milliseconds elapsed since {@link start} was called.
   * @returns {number}
   */
  elapsed() {
    return performance.now() - this.#startTime;
  }

  /**
   * Returns `true` if the elapsed time has exceeded the budget.
   * @returns {boolean}
   */
  exceeded() {
    return !this.check();
  }

  /** Resets the timer by re-recording the start time. */
  reset() {
    this.start();
  }
}

/**
 * Executes an array of operations inside a `requestAnimationFrame` callback,
 * yielding between batches when the frame budget is exceeded.
 *
 * @param {Array<() => void>} operations - Functions to execute.
 * @returns {Promise<void>} Resolves once every operation has been executed.
 */
export function batchInAnimationFrame(operations) {
  if (!operations || operations.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    const queue = [...operations];

    /** Process as many ops as the 16 ms frame budget allows, then yield. */
    function processBatch() {
      const budget = new PerformanceBudget(16);
      budget.start();

      while (queue.length > 0 && budget.check()) {
        try {
          const op = queue.shift();
          if (typeof op === 'function') op();
        } catch {
          // swallow per-operation errors
        }
      }

      if (queue.length > 0) {
        requestAnimationFrame(processBatch);
      } else {
        resolve();
      }
    }

    requestAnimationFrame(processBatch);
  });
}

/**
 * Schedules `fn` to run during the browser's idle period via `requestIdleCallback`,
 * with a timeout fallback for browsers that lack support.
 *
 * @param {() => void} fn - Function to run when idle.
 * @param {number} [timeout=1000] - Maximum wait time in ms before forcing execution.
 */
export function scheduleIdle(fn, timeout = 1000) {
  try {
    if (typeof fn !== 'function') return;

    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(
        () => {
          try {
            fn();
          } catch {
            // swallow
          }
        },
        { timeout },
      );
    } else {
      setTimeout(() => {
        try {
          fn();
        } catch {
          // swallow
        }
      }, Math.min(timeout, 50));
    }
  } catch {
    // swallow
  }
}

/**
 * Returns a debounced version of `fn` that delays invocation until `ms`
 * milliseconds have elapsed since the last call.
 *
 * @param {Function} fn - The function to debounce.
 * @param {number} ms - Debounce interval in milliseconds.
 * @returns {Function} Debounced function.
 */
export function debounce(fn, ms) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        fn.apply(this, args);
      } catch {
        // swallow
      }
    }, ms);
  };
}

/**
 * Returns a throttled version of `fn` that invokes at most once per `ms` milliseconds.
 *
 * @param {Function} fn - The function to throttle.
 * @param {number} ms - Minimum interval between invocations in milliseconds.
 * @returns {Function} Throttled function.
 */
export function throttle(fn, ms) {
  let lastTime = 0;
  let timer = null;
  return function (...args) {
    const now = Date.now();
    const remaining = ms - (now - lastTime);

    if (remaining <= 0) {
      clearTimeout(timer);
      timer = null;
      lastTime = now;
      try {
        fn.apply(this, args);
      } catch {
        // swallow
      }
    } else if (!timer) {
      timer = setTimeout(() => {
        lastTime = Date.now();
        timer = null;
        try {
          fn.apply(this, args);
        } catch {
          // swallow
        }
      }, remaining);
    }
  };
}
