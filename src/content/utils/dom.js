/**
 * @module dom
 * @description DOM traversal helpers for DarkModeJutsu.
 * Provides viewport checks, shadow-root-aware traversal, and computed color extraction.
 */

/**
 * Returns all elements currently visible within the viewport under the given root.
 *
 * @param {Document|Element} [root=document] - The root to query from.
 * @returns {Element[]} Array of elements whose bounding rects intersect the viewport.
 */
export function getVisibleElements(root = document) {
  try {
    const all = Array.from((root.querySelectorAll ? root : document).querySelectorAll('*'));
    return all.filter((el) => {
      try {
        return isVisible(el) && isInViewport(el);
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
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
 * Extracts computed background-color, color, and border-color for an element.
 *
 * @param {Element} element
 * @returns {{ bg: string, text: string, border: string }}
 */
export function getComputedColors(element) {
  const fallback = { bg: '', text: '', border: '' };
  try {
    if (!element) return fallback;
    const cs = window.getComputedStyle(element);
    return {
      bg: cs.backgroundColor || '',
      text: cs.color || '',
      border: cs.borderColor || '',
    };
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
    const cs = window.getComputedStyle(element);
    if (cs.display === 'none') return false;
    if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    if (parseFloat(cs.opacity) === 0) return false;

    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;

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
    if (root instanceof Element) {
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
