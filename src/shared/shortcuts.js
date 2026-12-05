/**
 * @module shared/shortcuts
 * @description Keyboard shortcut parsing, normalization, conflict detection,
 * and Chrome extensions shortcuts deep-link utilities.
 */

import { DEFAULTS } from './constants.js';

export const CHROME_SHORTCUTS_URL = 'chrome://extensions/shortcuts';

/** Metadata for customizable in-page actions. */
export const SHORTCUT_ACTIONS = [
  {
    id: 'toggleSite',
    label: 'Toggle Dark Mode (Current Site)',
    description: 'Enable or disable dark mode on the active website domain',
    defaultCombo: DEFAULTS.shortcuts.toggleSite
  },
  {
    id: 'toggleReaderMode',
    label: 'Toggle Reader Mode',
    description: 'Open or close clean distraction-free reading view',
    defaultCombo: DEFAULTS.shortcuts.toggleReaderMode
  },
  {
    id: 'cycleTheme',
    label: 'Cycle Color Theme',
    description: 'Rotate through available dark mode color palettes',
    defaultCombo: DEFAULTS.shortcuts.cycleTheme
  },
  {
    id: 'cycleEngine',
    label: 'Cycle Rendering Engine',
    description: 'Switch between Hybrid, Smart Inversion, Filter, CSS Injection, and Element-Level',
    defaultCombo: DEFAULTS.shortcuts.cycleEngine
  }
];

const MODIFIER_KEYS = new Set([
  'Control', 'Ctrl', 'Shift', 'Alt', 'AltGraph', 'Meta', 'Command', 'Cmd', 'OS'
]);

const DISALLOWED_KEYS = new Set([
  'Tab', 'CapsLock', 'NumLock', 'ScrollLock', 'ContextMenu', 'PrintScreen', 'Pause'
]);

const SPECIAL_KEY_MAP = {
  ' ': 'Space',
  Spacebar: 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Return: 'Enter'
};

/**
 * Extracts a canonical key token from a KeyboardEvent (using event.code fallback
 * so Alt/Option key combinations on Windows/macOS resolve reliably).
 * @param {KeyboardEvent|{key?: string, code?: string}} event
 * @returns {string}
 */
export function normalizeEventKey(event) {
  if (!event) return '';
  const code = event.code || '';
  const key = event.key || '';

  if (/^Key([A-Z])$/.test(code)) {
    return code.slice(3);
  }
  if (/^Digit([0-9])$/.test(code)) {
    return code.slice(5);
  }
  if (code === 'Space') return 'Space';

  if (SPECIAL_KEY_MAP[key]) {
    return SPECIAL_KEY_MAP[key];
  }

  if (key.length === 1) {
    return key.toUpperCase();
  }

  return key;
}

/**
 * Parses a KeyboardEvent into a canonical shortcut descriptor.
 *
 * @param {KeyboardEvent|{key?: string, code?: string, ctrlKey?: boolean, altKey?: boolean, shiftKey?: boolean, metaKey?: boolean}} event
 * @returns {{ combo: string, parts: string[], isModifierOnly: boolean, cancelled: boolean, isValid: boolean, reason?: string }}
 */
export function parseKeyboardEvent(event) {
  if (!event) {
    return { combo: '', parts: [], isModifierOnly: false, cancelled: false, isValid: false, reason: 'No key event' };
  }

  const rawKey = event.key || '';
  if (rawKey === 'Escape' || event.code === 'Escape') {
    return { combo: '', parts: [], isModifierOnly: false, cancelled: true, isValid: false, reason: 'Cancelled' };
  }

  const parts = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.metaKey) parts.push('Cmd');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  if (MODIFIER_KEYS.has(rawKey)) {
    return {
      combo: parts.join('+'),
      parts,
      isModifierOnly: true,
      cancelled: false,
      isValid: false,
      reason: 'Press a primary key with the modifier'
    };
  }

  const keyName = normalizeEventKey(event);
  if (!keyName || DISALLOWED_KEYS.has(keyName)) {
    return {
      combo: '',
      parts,
      isModifierOnly: false,
      cancelled: false,
      isValid: false,
      reason: 'Key cannot be bound as a shortcut'
    };
  }

  const hasPrimaryModifier = !!(event.ctrlKey || event.altKey || event.metaKey);
  if (!hasPrimaryModifier) {
    return {
      combo: '',
      parts: [...parts, keyName],
      isModifierOnly: false,
      cancelled: false,
      isValid: false,
      reason: 'Shortcut must include Ctrl, Alt, or Cmd'
    };
  }

  const fullParts = [...parts, keyName];
  return {
    combo: fullParts.join('+'),
    parts: fullParts,
    isModifierOnly: false,
    cancelled: false,
    isValid: true
  };
}

/**
 * Normalizes a stored shortcut string (e.g. "alt+shift+r" -> "Alt+Shift+R").
 * @param {string} shortcutStr
 * @returns {string}
 */
export function normalizeShortcutString(shortcutStr) {
  if (!shortcutStr || typeof shortcutStr !== 'string') return '';
  const tokens = shortcutStr.split('+').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return '';

  let hasCtrl = false;
  let hasCmd = false;
  let hasAlt = false;
  let hasShift = false;
  let mainKey = '';

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') hasCtrl = true;
    else if (lower === 'cmd' || lower === 'command' || lower === 'meta') hasCmd = true;
    else if (lower === 'alt' || lower === 'option') hasAlt = true;
    else if (lower === 'shift') hasShift = true;
    else {
      mainKey = SPECIAL_KEY_MAP[token] || (token.length === 1 ? token.toUpperCase() : token);
    }
  }

  if (!mainKey || (!hasCtrl && !hasCmd && !hasAlt)) return '';

  const out = [];
  if (hasCtrl) out.push('Ctrl');
  if (hasCmd) out.push('Cmd');
  if (hasAlt) out.push('Alt');
  if (hasShift) out.push('Shift');
  out.push(mainKey);
  return out.join('+');
}

/**
 * Splits a shortcut combo into display badges.
 * @param {string} combo
 * @returns {string[]}
 */
export function formatShortcutParts(combo) {
  if (!combo || typeof combo !== 'string') return [];
  return combo.split('+').map((p) => p.trim()).filter(Boolean);
}

/**
 * Returns true when an event originates inside an editable form field or rich editor.
 * @param {EventTarget|null} target
 * @returns {boolean}
 */
export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

/**
 * Checks whether a KeyboardEvent matches a configured shortcut string.
 * Automatically ignores events from editable inputs.
 *
 * @param {KeyboardEvent} event
 * @param {string} shortcutStr
 * @returns {boolean}
 */
export function matchesShortcut(event, shortcutStr) {
  if (!event || !shortcutStr) return false;
  if (event.isTrusted === false || event.repeat) return false;
  if (isEditableTarget(event.target)) return false;

  const normalizedTarget = normalizeShortcutString(shortcutStr);
  if (!normalizedTarget) return false;

  const parsed = parseKeyboardEvent(event);
  return parsed.isValid && parsed.combo === normalizedTarget;
}

/**
 * Checks if another action in the shortcuts map already owns the candidate combo.
 * @param {Record<string, string>} shortcutsMap
 * @param {string} currentActionId
 * @param {string} candidateCombo
 * @returns {string|null} Conflicting action ID or null.
 */
export function findDuplicateShortcut(shortcutsMap, currentActionId, candidateCombo) {
  const normalized = normalizeShortcutString(candidateCombo);
  if (!normalized || !shortcutsMap) return null;

  for (const [actionId, combo] of Object.entries(shortcutsMap)) {
    if (actionId === currentActionId) continue;
    if (normalizeShortcutString(combo) === normalized) {
      return actionId;
    }
  }
  return null;
}

/**
 * Deep-links to Chrome's native extension keyboard shortcut settings page.
 * @returns {Promise<boolean>}
 */
export async function openChromeShortcutsPage() {
  try {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      await chrome.tabs.create({ url: CHROME_SHORTCUTS_URL });
      return true;
    }
    return false;
  } catch (err) {
    console.warn('[DarkModeJutsu] Failed to open Chrome shortcuts page:', err);
    return false;
  }
}
