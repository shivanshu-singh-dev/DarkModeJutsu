/**
 * @module error-boundary
 * @description Per-element error handling with kill-switch support for DarkModeJutsu.
 */

/**
 * Tracks runtime errors per element, provides a kill-switch mechanism,
 * and blacklists elements that have previously caused errors.
 */
export class ErrorBoundary {
  /** @type {string} */
  name;
  /** @type {number} */
  #maxErrors;
  /** @type {number} */
  #windowMs;
  /** @type {(() => void)|null} */
  #onKillSwitch;
  /** @type {WeakSet<Element>} */
  #blacklist = new WeakSet();
  /** @type {Array<{ message: string, element: Element|null, timestamp: number }>} */
  #errors = [];

  /**
   * @param {string|object} [nameOrOptions='default'] - Boundary name or options object.
   * @param {object} [options]
   * @param {number} [options.maxErrors=5] - Maximum errors within the window before the kill switch fires.
   * @param {number} [options.windowMs=2000] - Sliding window in milliseconds for error counting.
   * @param {() => void} [options.onKillSwitch] - Callback invoked when the kill switch triggers.
   */
  constructor(nameOrOptions = 'default', options = {}) {
    const opts = typeof nameOrOptions === 'object' && nameOrOptions !== null ? nameOrOptions : options;
    this.name = typeof nameOrOptions === 'string' ? nameOrOptions : 'default';
    this.#maxErrors = opts.maxErrors ?? 5;
    this.#windowMs = opts.windowMs ?? 2000;
    this.#onKillSwitch = opts.onKillSwitch ?? null;
  }

  /**
   * Executes a function safely inside the error boundary.
   *
   * @param {Function} fn - Function to execute.
   * @returns {*} Return value of fn, or undefined if an error was caught.
   */
  run(fn) {
    try {
      return fn();
    } catch (err) {
      this.#recordError(err, null);
      return undefined;
    }
  }

  /**
   * Wraps a function so that any thrown error is caught silently,
   * recorded, and potentially triggers the kill switch.
   *
   * @param {Function} fn - Function to wrap.
   * @returns {Function} Wrapped function that never throws.
   */
  wrap(fn) {
    return (...args) => {
      try {
        return fn(...args);
      } catch (err) {
        this.#recordError(err, null);
      }
    };
  }

  /**
   * Executes `fn(element)`, catching errors and blacklisting the element on failure.
   *
   * @param {Element} element - The element being processed.
   * @param {(el: Element) => void} fn - Processing function.
   */
  wrapElement(element, fn) {
    try {
      if (this.isBlacklisted(element)) return;
      fn(element);
    } catch (err) {
      this.#blacklist.add(element);
      this.#recordError(err, element);
    }
  }

  /**
   * Returns `true` if the element was previously blacklisted due to an error.
   *
   * @param {Element} element
   * @returns {boolean}
   */
  isBlacklisted(element) {
    try {
      return this.#blacklist.has(element);
    } catch {
      return false;
    }
  }

  /**
   * Returns `true` if the number of errors within the configured window
   * exceeds the maximum threshold.
   *
   * @returns {boolean}
   */
  shouldKillSwitch() {
    try {
      this.#pruneErrors();
      return this.#errors.length >= this.#maxErrors;
    } catch {
      return false;
    }
  }

  /**
   * Returns the array of recent error records (within the sliding window)
   * for debugging purposes.
   *
   * @returns {Array<{ message: string, element: Element|null, timestamp: number }>}
   */
  getErrors() {
    try {
      this.#pruneErrors();
      return [...this.#errors];
    } catch {
      return [];
    }
  }

  /** Clears all recorded errors and the blacklist. */
  reset() {
    this.#errors = [];
    this.#blacklist = new WeakSet();
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  /**
   * @param {Error|unknown} err
   * @param {Element|null} element
   */
  #recordError(err, element) {
    const message = err instanceof Error ? err.message : String(err);
    this.#errors.push({
      message,
      element,
      timestamp: Date.now(),
    });

    if (this.shouldKillSwitch() && typeof this.#onKillSwitch === 'function') {
      try {
        this.#onKillSwitch();
      } catch {
        // swallow kill-switch callback errors
      }
    }
  }

  /** Removes errors outside the sliding time window. */
  #pruneErrors() {
    const cutoff = Date.now() - this.#windowMs;
    this.#errors = this.#errors.filter((e) => e.timestamp >= cutoff);
  }
}
