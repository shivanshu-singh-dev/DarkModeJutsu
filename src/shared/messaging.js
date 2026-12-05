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

import { MESSAGES } from './constants.js';

/** Privileged actions allowed ONLY from verified extension UI pages (Popup / Options). */
const EXTENSION_UI_ONLY_ACTIONS = new Set([
  MESSAGES.GET_STATE,
  MESSAGES.SET_STATE,
  MESSAGES.TOGGLE,
  MESSAGES.SAVE_CUSTOM_THEME,
  MESSAGES.SYNC_SITE_FIXES,
  MESSAGES.TOGGLE_READER_MODE
]);

/**
 * Extracts the lowercase hostname from a Chrome MessageSender tab URL, or empty string.
 * @param {object|null|undefined} sender
 * @returns {string}
 */
export function getSenderHostname(sender) {
  try {
    const tabUrl = sender?.tab?.url;
    if (!tabUrl || typeof tabUrl !== 'string') return '';
    return new URL(tabUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Verifies that an incoming runtime message originates from this extension.
 * Optionally enforces that the sender is a privileged extension page (Popup/Options)
 * with a valid `chrome-extension://<id>/` URL, rather than a content script tab or missing URL.
 *
 * @param {object|null|undefined} sender - Chrome MessageSender.
 * @param {string} [runtimeId] - Expected chrome.runtime.id.
 * @param {boolean} [requireExtensionPage=false] - Require verified extension page origin.
 * @returns {boolean}
 */
export function isAuthorizedSender(
  sender,
  runtimeId = (typeof chrome !== 'undefined' && chrome.runtime ? chrome.runtime.id : ''),
  requireExtensionPage = false
) {
  if (!sender || typeof sender !== 'object') return false;
  if (runtimeId && sender.id !== runtimeId) return false;

  if (requireExtensionPage) {
    if (sender.tab) return false;
    if (typeof sender.url !== 'string' || !sender.url) return false;
    if (runtimeId && !sender.url.startsWith(`chrome-extension://${runtimeId}/`)) {
      return false;
    }
  }

  return true;
}

/**
 * Enforces action-level authorization for background service worker messages.
 *
 * @param {string} type - Message type constant.
 * @param {object} sender - Chrome MessageSender.
 * @param {object} [data] - Message payload.
 * @param {string} [runtimeId] - Expected chrome.runtime.id.
 * @returns {{ authorized: boolean, reason?: string }}
 */
export function authorizeServiceWorkerAction(
  type,
  sender,
  data = {},
  runtimeId = (typeof chrome !== 'undefined' && chrome.runtime ? chrome.runtime.id : '')
) {
  if (!isAuthorizedSender(sender, runtimeId, false)) {
    return { authorized: false, reason: 'Invalid extension sender ID' };
  }

  if (EXTENSION_UI_ONLY_ACTIONS.has(type)) {
    if (!isAuthorizedSender(sender, runtimeId, true)) {
      return { authorized: false, reason: `Action "${type}" requires extension UI origin` };
    }
    return { authorized: true };
  }

  if (type === MESSAGES.SET_SITE_OVERRIDE) {
    if (sender.tab) {
      const senderHost = getSenderHostname(sender);
      const requestedHost = typeof data?.hostname === 'string' ? data.hostname.trim().toLowerCase() : '';
      if (!senderHost || senderHost !== requestedHost) {
        return { authorized: false, reason: 'Content script cannot override another domain' };
      }
    } else if (!isAuthorizedSender(sender, runtimeId, true)) {
      return { authorized: false, reason: 'Untrusted non-tab sender' };
    }
    return { authorized: true };
  }

  return { authorized: true };
}

/**
 * Register a message listener that can return a synchronous value or a Promise
 * as the response. Validates `sender.id === chrome.runtime.id` before dispatching.
 * The handler receives (message, sender).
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
      if (!isAuthorizedSender(sender)) {
        return false;
      }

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
