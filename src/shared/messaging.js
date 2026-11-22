/**
 * @fileoverview Message-passing helpers for DarkModeJutsu.
 * Wraps chrome.runtime / chrome.tabs messaging with error handling.
 */

/**
 * Send a message to the background service worker and return the response.
 * @param {object} message — Message payload (must include a `type` field).
 * @returns {Promise<*>} Response from the background handler.
 */
export async function sendToBackground(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch (err) {
    console.error('[DarkModeJutsu] sendToBackground failed:', err);
    return undefined;
  }
}

/**
 * Send a message to a content script running in the specified tab.
 * @param {number} tabId — The target tab ID.
 * @param {object} message — Message payload.
 * @returns {Promise<*>} Response from the content script handler.
 */
export async function sendToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    console.error('[DarkModeJutsu] sendToTab failed:', err);
    return undefined;
  }
}

/**
 * Register a message listener that can return a synchronous value or a Promise
 * as the response. The handler receives (message, sender).
 *
 * @param {function(object, object): (*|Promise<*>)} handler — Called for every
 *   incoming message. Return a value or a Promise to send a response.
 * @returns {function(): void} Unsubscribe function.
 */
export function onMessage(handler) {
  /**
   * Chrome's onMessage listener.  Returning `true` keeps the message channel
   * open for an async `sendResponse`.
   */
  const listener = (message, sender, sendResponse) => {
    try {
      const result = handler(message, sender);

      // If the handler returns a Promise, wait for it and then respond
      if (result instanceof Promise) {
        result
          .then((value) => sendResponse(value))
          .catch((err) => {
            console.error('[DarkModeJutsu] onMessage async handler error:', err);
            sendResponse(undefined);
          });
        return true; // keep the channel open for the async response
      }

      // Synchronous return — respond immediately if there's a value
      if (result !== undefined) {
        sendResponse(result);
      }
    } catch (err) {
      console.error('[DarkModeJutsu] onMessage handler error:', err);
      sendResponse(undefined);
    }

    // Synchronous path — channel can close immediately
    return false;
  };

  chrome.runtime.onMessage.addListener(listener);

  return () => chrome.runtime.onMessage.removeListener(listener);
}
