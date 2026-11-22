/**
 * @module handlers/reader-mode
 * @description Clean dark Reading Mode for distraction-free reading of articles.
 */

const READER_CONTAINER_ID = 'dmj-reader-mode-container';
const READER_ORIGINAL_HIDE_CLASS = 'dmj-reader-hide-original';

let isActive = false;

/**
 * Toggles reading mode on or off.
 * @param {object} theme
 * @returns {boolean} New state (true if active).
 */
export function toggle(theme) {
  if (isActive) {
    disable();
    return false;
  } else {
    enable(theme);
    return true;
  }
}

/**
 * Enables reading mode.
 * @param {object} theme
 */
export function enable(theme) {
  try {
    if (isActive) return;

    // Find main content: <article>, [role="main"], <main>, or best heuristic
    const candidate =
      document.querySelector('article') ||
      document.querySelector('[role="main"]') ||
      document.querySelector('main') ||
      document.querySelector('.post-content') ||
      document.querySelector('.article-body') ||
      document.body;

    // Extract title
    const titleEl = document.querySelector('h1') || document.querySelector('title');
    const titleText = titleEl ? titleEl.textContent.trim() : document.title;

    // Clone candidate paragraphs and images
    const contentClone = document.createElement('div');
    contentClone.className = 'dmj-reader-body';

    const items = candidate.querySelectorAll('p, h2, h3, h4, blockquote, ul, ol, img, pre');
    if (items.length > 0) {
      items.forEach((item) => {
        contentClone.appendChild(item.cloneNode(true));
      });
    } else {
      contentClone.innerHTML = candidate.innerHTML;
    }

    // Create reader container
    const container = document.createElement('div');
    container.id = READER_CONTAINER_ID;
    container.innerHTML = `
      <style>
        #${READER_CONTAINER_ID} {
          position: fixed !important;
          top: 0 !important;
          left: 0 !important;
          width: 100vw !important;
          height: 100vh !important;
          overflow-y: auto !important;
          background-color: ${theme.bg} !important;
          color: ${theme.text} !important;
          z-index: 2147483647 !important;
          padding: 60px 20px 100px !important;
          box-sizing: border-box !important;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", serif !important;
          line-height: 1.8 !important;
        }
        #${READER_CONTAINER_ID} .dmj-reader-inner {
          max-width: 740px !important;
          margin: 0 auto !important;
        }
        #${READER_CONTAINER_ID} .dmj-reader-close {
          position: fixed !important;
          top: 20px !important;
          right: 24px !important;
          background: ${theme.surface} !important;
          color: ${theme.text} !important;
          border: 1px solid ${theme.border} !important;
          border-radius: 6px !important;
          padding: 8px 16px !important;
          cursor: pointer !important;
          font-weight: 600 !important;
          font-size: 14px !important;
          box-shadow: 0 4px 12px rgba(0,0,0,0.5) !important;
        }
        #${READER_CONTAINER_ID} h1 {
          font-size: 2.2rem !important;
          line-height: 1.3 !important;
          margin-bottom: 24px !important;
          color: ${theme.accent} !important;
        }
        #${READER_CONTAINER_ID} p {
          font-size: 1.15rem !important;
          margin-bottom: 20px !important;
        }
        #${READER_CONTAINER_ID} img {
          max-width: 100% !important;
          height: auto !important;
          border-radius: 8px !important;
          margin: 20px 0 !important;
        }
        #${READER_CONTAINER_ID} pre {
          background: ${theme.surface} !important;
          border: 1px solid ${theme.border} !important;
          padding: 16px !important;
          border-radius: 6px !important;
          overflow-x: auto !important;
        }
      </style>
      <div class="dmj-reader-inner">
        <button class="dmj-reader-close" id="dmj-close-reader">✕ Exit Reading Mode</button>
        <h1>${titleText}</h1>
        <div class="dmj-content-area"></div>
      </div>
    `;

    container.querySelector('.dmj-content-area').appendChild(contentClone);
    document.body.appendChild(container);

    container.querySelector('#dmj-close-reader').addEventListener('click', disable);

    isActive = true;
  } catch (err) {
    console.warn('[DarkModeJutsu] Failed to enable reader mode:', err);
  }
}

/**
 * Disables reading mode.
 */
export function disable() {
  try {
    const container = document.getElementById(READER_CONTAINER_ID);
    if (container) {
      container.remove();
    }
    isActive = false;
  } catch {
    // swallow
  }
}

/**
 * Returns whether reader mode is currently active.
 * @returns {boolean}
 */
export function isReaderModeActive() {
  return isActive;
}
