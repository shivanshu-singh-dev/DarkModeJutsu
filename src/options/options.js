/**
 * @fileoverview DarkModeJutsu Options & Theme Studio Controller.
 */

import { getSettings, saveSettings, setSiteOverride, removeSiteOverride, saveCustomTheme, getCustomCss, saveCustomCss } from '../shared/storage.js';
import { getRemoteFixesCache, requestCdnHostPermission } from '../shared/remote-fixes.js';
import { MESSAGES, DEFAULTS } from '../shared/constants.js';
import {
  SHORTCUT_ACTIONS,
  CHROME_SHORTCUTS_URL,
  parseKeyboardEvent,
  formatShortcutParts,
  findDuplicateShortcut,
  openChromeShortcutsPage
} from '../shared/shortcuts.js';
import {
  validateAndSanitizeSettings,
  buildExportPayload,
  filterSiteOverrides,
  isValidHostname
} from '../shared/settings-schema.js';
import { sanitizeCSS } from '../content/utils/css-sanitizer.js';

let currentSettings = { ...DEFAULTS };

// ── DOM References ────────────────────────────────────────────────────────────

// Tabs
const navItems = document.querySelectorAll('.nav-item');
const tabPanes = document.querySelectorAll('.tab-pane');

// General
const defaultEngine = document.getElementById('defaultEngine');
const defaultTheme = document.getElementById('defaultTheme');
const defaultDimImages = document.getElementById('defaultDimImages');
const defaultHighContrast = document.getElementById('defaultHighContrast');
const autoSyncCommunityFixes = document.getElementById('autoSyncCommunityFixes');
const fixesSyncStatus = document.getElementById('fixesSyncStatus');
const btnSyncFixesNow = document.getElementById('btnSyncFixesNow');
const readerFontFamily = document.getElementById('readerFontFamily');
const readerFontSize = document.getElementById('readerFontSize');
const readerFontSizeVal = document.getElementById('readerFontSizeVal');
const readerMaxWidth = document.getElementById('readerMaxWidth');
const readerMaxWidthVal = document.getElementById('readerMaxWidthVal');

// Custom Theme Studio
const pickerBg = document.getElementById('pickerBg');
const textBg = document.getElementById('textBg');
const pickerSurface = document.getElementById('pickerSurface');
const textSurface = document.getElementById('textSurface');
const pickerText = document.getElementById('pickerText');
const textText = document.getElementById('textText');
const pickerAccent = document.getElementById('pickerAccent');
const textAccent = document.getElementById('textAccent');
const pickerBorder = document.getElementById('pickerBorder');
const textBorder = document.getElementById('textBorder');
const btnSaveCustomTheme = document.getElementById('btnSaveCustomTheme');

// Live preview
const previewSurface = document.getElementById('previewSurface');
const previewTitle = document.getElementById('previewTitle');
const previewText = document.getElementById('previewText');
const previewLink = document.getElementById('previewLink');
const previewBtn = document.getElementById('previewBtn');

// Site Overrides
const newSiteHost = document.getElementById('newSiteHost');
const newSiteEngine = document.getElementById('newSiteEngine');
const newSiteTheme = document.getElementById('newSiteTheme');
const btnAddSiteOverride = document.getElementById('btnAddSiteOverride');
const siteRulesSearch = document.getElementById('siteRulesSearch');
const siteRulesCount = document.getElementById('siteRulesCount');
const siteRulesTableBody = document.getElementById('siteRulesTableBody');

// Custom CSS Editor
const cssHost = document.getElementById('cssHost');
const cssEditor = document.getElementById('cssEditor');
const btnSaveCustomCss = document.getElementById('btnSaveCustomCss');

// Schedule
const scheduleEnabled = document.getElementById('scheduleEnabled');
const scheduleStart = document.getElementById('scheduleStart');
const scheduleEnd = document.getElementById('scheduleEnd');
const btnSaveSchedule = document.getElementById('btnSaveSchedule');

// Keyboard Shortcuts
const chromeCommandsList = document.getElementById('chromeCommandsList');
const chromeShortcutsNotice = document.getElementById('chromeShortcutsNotice');
const btnOpenChromeShortcuts = document.getElementById('btnOpenChromeShortcuts');
const btnRefreshCommands = document.getElementById('btnRefreshCommands');
const inPageShortcutsList = document.getElementById('inPageShortcutsList');
const btnResetShortcuts = document.getElementById('btnResetShortcuts');
const shortcutRecorderStatus = document.getElementById('shortcutRecorderStatus');

// Backup & Sync
const btnExportSettings = document.getElementById('btnExportSettings');
const btnImportSettings = document.getElementById('btnImportSettings');
const importFileInput = document.getElementById('importFileInput');
const importStatus = document.getElementById('importStatus');

// ── Tab Navigation ────────────────────────────────────────────────────────────

function activateTab(tabId) {
  const targetBtn = Array.from(navItems).find((b) => b.dataset.tab === tabId);
  const targetPane = document.getElementById(`tab-${tabId}`);
  if (!targetBtn || !targetPane) return;

  navItems.forEach((b) => b.classList.remove('active'));
  tabPanes.forEach((p) => p.classList.remove('active'));
  targetBtn.classList.add('active');
  targetPane.classList.add('active');
}

navItems.forEach((btn) => {
  btn.addEventListener('click', () => {
    activateTab(btn.dataset.tab);
  });
});

// ── Palette Sync & Preview ────────────────────────────────────────────────────

function bindColorPair(picker, text) {
  picker.addEventListener('input', () => {
    text.value = picker.value;
    updatePreview();
  });
  text.addEventListener('input', () => {
    if (/^#[0-9a-f]{6}$/i.test(text.value)) {
      picker.value = text.value;
      updatePreview();
    }
  });
}

bindColorPair(pickerBg, textBg);
bindColorPair(pickerSurface, textSurface);
bindColorPair(pickerText, textText);
bindColorPair(pickerAccent, textAccent);
bindColorPair(pickerBorder, textBorder);

function updatePreview() {
  if (!previewSurface) return;
  previewSurface.style.backgroundColor = pickerSurface.value;
  previewSurface.style.borderColor = pickerBorder.value;
  previewTitle.style.color = pickerText.value;
  previewText.style.color = pickerText.value;
  previewLink.style.color = pickerAccent.value;
  previewBtn.style.backgroundColor = pickerAccent.value;
  previewBtn.style.color = pickerBg.value;
}

// ── Load Settings ─────────────────────────────────────────────────────────────

async function loadAllSettings() {
  currentSettings = await getSettings();

  // 1. General
  defaultEngine.value = currentSettings.engine;
  defaultTheme.value = currentSettings.theme;
  defaultDimImages.checked = !!currentSettings.dimImages;
  if (defaultHighContrast) {
    defaultHighContrast.checked = !!currentSettings.highContrast;
  }
  if (autoSyncCommunityFixes) {
    autoSyncCommunityFixes.checked = Boolean(currentSettings.autoSyncCommunityFixes);
  }
  if (currentSettings.readerSettings) {
    const r = currentSettings.readerSettings;
    if (readerFontFamily) readerFontFamily.value = r.fontFamily || 'sans';
    if (readerFontSize) {
      readerFontSize.value = String(r.fontSize || 18);
      if (readerFontSizeVal) readerFontSizeVal.textContent = `${readerFontSize.value}px`;
    }
    if (readerMaxWidth) {
      readerMaxWidth.value = String(r.maxWidth || 740);
      if (readerMaxWidthVal) readerMaxWidthVal.textContent = `${readerMaxWidth.value}px`;
    }
  }
  await updateFixesSyncStatus();

  // 2. Custom Theme
  const custom = currentSettings.customThemes?.custom;
  if (custom) {
    pickerBg.value = custom.bg || '#121212';
    textBg.value = pickerBg.value;
    pickerSurface.value = custom.surface || '#1e1e1e';
    textSurface.value = pickerSurface.value;
    pickerText.value = custom.text || '#f0f0f0';
    textText.value = pickerText.value;
    pickerAccent.value = custom.accent || '#bd93f9';
    textAccent.value = pickerAccent.value;
    pickerBorder.value = custom.border || '#333333';
    textBorder.value = pickerBorder.value;
  }
  updatePreview();

  // 3. Site rules table
  renderSiteRulesTable();

  // 4. Schedule
  if (currentSettings.schedule) {
    scheduleEnabled.checked = !!currentSettings.schedule.enabled;
    scheduleStart.value = currentSettings.schedule.startTime || '20:00';
    scheduleEnd.value = currentSettings.schedule.endTime || '07:00';
  }

  // 5. Keyboard Shortcuts
  await renderChromeCommands();
  renderInPageShortcuts();
}

// ── Event Handlers ────────────────────────────────────────────────────────────

// General defaults auto-save
defaultEngine.addEventListener('change', async () => {
  await saveSettings({ engine: defaultEngine.value });
});

defaultTheme.addEventListener('change', async () => {
  await saveSettings({ theme: defaultTheme.value });
});

defaultDimImages.addEventListener('change', async () => {
  await saveSettings({ dimImages: defaultDimImages.checked });
});

if (defaultHighContrast) {
  defaultHighContrast.addEventListener('change', async () => {
    await saveSettings({ highContrast: defaultHighContrast.checked });
  });
}

async function saveReaderTypography() {
  const readerSettings = {
    fontFamily: readerFontFamily?.value || 'sans',
    fontSize: Number(readerFontSize?.value || 18),
    maxWidth: Number(readerMaxWidth?.value || 740)
  };
  currentSettings.readerSettings = readerSettings;
  await saveSettings({ readerSettings });
}

if (readerFontFamily) {
  readerFontFamily.addEventListener('change', saveReaderTypography);
}
if (readerFontSize) {
  readerFontSize.addEventListener('input', () => {
    if (readerFontSizeVal) readerFontSizeVal.textContent = `${readerFontSize.value}px`;
  });
  readerFontSize.addEventListener('change', saveReaderTypography);
}
if (readerMaxWidth) {
  readerMaxWidth.addEventListener('input', () => {
    if (readerMaxWidthVal) readerMaxWidthVal.textContent = `${readerMaxWidth.value}px`;
  });
  readerMaxWidth.addEventListener('change', saveReaderTypography);
}

if (autoSyncCommunityFixes) {
  autoSyncCommunityFixes.addEventListener('change', async () => {
    if (autoSyncCommunityFixes.checked) {
      const granted = await requestCdnHostPermission();
      if (!granted) {
        autoSyncCommunityFixes.checked = false;
        alert('Permission for cdn.jsdelivr.net was not granted. Community sync remains disabled.');
        return;
      }
    }
    await saveSettings({ autoSyncCommunityFixes: autoSyncCommunityFixes.checked });
  });
}

async function updateFixesSyncStatus() {
  if (!fixesSyncStatus) return;
  try {
    const cache = await getRemoteFixesCache();
    const count = Object.keys(cache.fixes || {}).length;
    if (count > 0 && cache.lastSync) {
      const dateStr = new Date(cache.lastSync).toLocaleString();
      fixesSyncStatus.textContent = `${count} community rules cached (Last sync: ${dateStr})`;
    } else {
      fixesSyncStatus.textContent = 'Using bundled site fixes (No remote sync yet)';
    }
  } catch {
    fixesSyncStatus.textContent = 'Using bundled site fixes';
  }
}

if (btnSyncFixesNow) {
  btnSyncFixesNow.addEventListener('click', async () => {
    btnSyncFixesNow.disabled = true;
    btnSyncFixesNow.textContent = 'Syncing...';
    try {
      const granted = await requestCdnHostPermission();
      if (!granted) {
        alert('Permission for cdn.jsdelivr.net is required to download community site fixes.');
        return;
      }
      const res = await chrome.runtime.sendMessage({
        type: MESSAGES.SYNC_SITE_FIXES,
        data: { force: true }
      });
      alert(res?.message || 'Synchronization complete.');
    } catch (err) {
      alert('Sync failed: ' + err.message);
    } finally {
      btnSyncFixesNow.disabled = false;
      btnSyncFixesNow.textContent = 'Sync Fixes Now';
      await updateFixesSyncStatus();
    }
  });
}

// Save Custom Theme
btnSaveCustomTheme.addEventListener('click', async () => {
  const themeData = {
    name: 'Custom Theme',
    bg: pickerBg.value,
    surface: pickerSurface.value,
    surfaceHover: pickerSurface.value,
    text: pickerText.value,
    textSecondary: pickerText.value,
    accent: pickerAccent.value,
    border: pickerBorder.value,
    scrollbarTrack: pickerBg.value,
    scrollbarThumb: pickerBorder.value
  };

  await saveCustomTheme('custom', themeData);
  alert('Custom theme saved successfully! You can select it in the theme picker.');
});

// Render Site Rules (with live domain search filtering and safe DOM construction)
function renderSiteRulesTable() {
  siteRulesTableBody.textContent = '';
  const overrides = currentSettings.siteOverrides || {};
  const totalCount = Object.keys(overrides).length;
  const query = siteRulesSearch ? siteRulesSearch.value : '';
  const entries = filterSiteOverrides(overrides, query);

  if (siteRulesCount) {
    siteRulesCount.textContent = query.trim()
      ? `Showing ${entries.length} of ${totalCount} rules`
      : `${totalCount} ${totalCount === 1 ? 'rule' : 'rules'} configured`;
  }

  if (entries.length === 0) {
    const emptyTr = document.createElement('tr');
    const emptyTd = document.createElement('td');
    emptyTd.colSpan = 5;
    emptyTd.style.textAlign = 'center';
    emptyTd.style.color = '#888';
    emptyTd.textContent = totalCount === 0
      ? 'No site overrides configured yet.'
      : `No rules match "${query.trim()}".`;
    emptyTr.appendChild(emptyTd);
    siteRulesTableBody.appendChild(emptyTr);
    return;
  }

  for (const [host, rule] of entries) {
    const tr = document.createElement('tr');

    const hostTd = document.createElement('td');
    const strong = document.createElement('strong');
    strong.textContent = host;
    hostTd.appendChild(strong);

    const engineTd = document.createElement('td');
    engineTd.textContent = rule.engine || 'Default';

    const themeTd = document.createElement('td');
    themeTd.textContent = rule.theme || 'Default';

    const statusTd = document.createElement('td');
    const isRuleEnabled = rule.enabled !== false;
    statusTd.textContent = isRuleEnabled ? '✅ Active' : '⏸️ Disabled';

    const actionTd = document.createElement('td');
    const actionWrap = document.createElement('div');
    actionWrap.className = 'rule-actions';

    const btnToggle = document.createElement('button');
    btnToggle.className = 'btn-toggle-rule';
    btnToggle.textContent = isRuleEnabled ? 'Pause' : 'Enable';
    btnToggle.addEventListener('click', async () => {
      await setSiteOverride(host, { ...rule, enabled: !isRuleEnabled });
      currentSettings = await getSettings();
      renderSiteRulesTable();
    });

    const btnDelete = document.createElement('button');
    btnDelete.className = 'btn-delete';
    btnDelete.textContent = 'Delete';
    btnDelete.addEventListener('click', async () => {
      await removeSiteOverride(host);
      currentSettings = await getSettings();
      renderSiteRulesTable();
    });

    actionWrap.append(btnToggle, btnDelete);
    actionTd.appendChild(actionWrap);
    tr.append(hostTd, engineTd, themeTd, statusTd, actionTd);
    siteRulesTableBody.appendChild(tr);
  }
}

if (siteRulesSearch) {
  siteRulesSearch.addEventListener('input', () => {
    renderSiteRulesTable();
  });
}

// Add Site Override
btnAddSiteOverride.addEventListener('click', async () => {
  let host = newSiteHost.value.trim().toLowerCase();
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      // fall through to validation
    }
  }
  if (!isValidHostname(host)) {
    alert('Please enter a valid hostname (e.g. docs.google.com)');
    return;
  }

  await setSiteOverride(host, {
    engine: newSiteEngine.value,
    theme: newSiteTheme.value,
    enabled: true
  });

  newSiteHost.value = '';
  currentSettings = await getSettings();
  renderSiteRulesTable();
});

// Custom CSS Editor
cssHost.addEventListener('change', async () => {
  const host = cssHost.value.trim().toLowerCase();
  if (host) {
    cssEditor.value = await getCustomCss(host);
  }
});

btnSaveCustomCss.addEventListener('click', async () => {
  const host = cssHost.value.trim().toLowerCase();
  if (!isValidHostname(host)) {
    alert('Please specify a valid domain for this custom CSS rule.');
    return;
  }
  const safeCss = sanitizeCSS(cssEditor.value);
  cssEditor.value = safeCss;
  await saveCustomCss(host, safeCss);
  alert(`Custom CSS saved for ${host}!`);
});

// Save Schedule
btnSaveSchedule.addEventListener('click', async () => {
  const schedule = {
    enabled: scheduleEnabled.checked,
    startTime: scheduleStart.value,
    endTime: scheduleEnd.value
  };
  await saveSettings({ schedule });
  alert('Night schedule settings updated!');
});

function showImportStatus(message, isError = false) {
  if (!importStatus) return;
  importStatus.style.display = 'block';
  importStatus.textContent = message;
  importStatus.classList.toggle('error', isError);
}

// Export Settings
btnExportSettings.addEventListener('click', () => {
  const payload = buildExportPayload(currentSettings);
  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `darkmodejutsu-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

// Import Settings (strictly validated against settings schema)
btnImportSettings.addEventListener('click', () => {
  importFileInput.click();
});

importFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const parsed = JSON.parse(event.target.result);
      const validation = validateAndSanitizeSettings(parsed);
      if (!validation.valid || !validation.sanitized) {
        showImportStatus(`Import rejected: ${validation.errors.join(' ')}`, true);
        return;
      }

      await saveSettings(validation.sanitized);
      await loadAllSettings();

      const warnSuffix = validation.warnings.length > 0
        ? ` (${validation.warnings.length} sanitized notice(s): ${validation.warnings[0]})`
        : '';
      showImportStatus(`Settings validated and imported successfully!${warnSuffix}`, false);
    } catch {
      showImportStatus('Import failed: File does not contain valid JSON.', true);
    } finally {
      importFileInput.value = '';
    }
  };
  reader.readAsText(file);
});

// ── Keyboard Shortcuts & Key Recorder ─────────────────────────────────────────

let activeRecordingActionId = null;
let recorderCleanup = null;

/**
 * Helper to populate a shortcut badge element with <kbd> keycaps or "Not set".
 * @param {HTMLElement} badgeEl
 * @param {string} combo
 * @param {boolean} [isRecording=false]
 */
function renderShortcutBadge(badgeEl, combo, isRecording = false) {
  badgeEl.textContent = '';
  badgeEl.classList.remove('recording', 'unset');

  if (isRecording) {
    badgeEl.classList.add('recording');
    badgeEl.textContent = combo ? `${combo}...` : 'Press keys...';
    return;
  }

  const parts = formatShortcutParts(combo);
  if (parts.length === 0) {
    badgeEl.classList.add('unset');
    badgeEl.textContent = 'Not set';
    return;
  }

  parts.forEach((part, idx) => {
    const kbd = document.createElement('kbd');
    kbd.textContent = part;
    badgeEl.appendChild(kbd);
    if (idx < parts.length - 1) {
      badgeEl.appendChild(document.createTextNode('+'));
    }
  });
}

function showRecorderStatus(message, isError = false) {
  if (!shortcutRecorderStatus) return;
  if (!message) {
    shortcutRecorderStatus.style.display = 'none';
    shortcutRecorderStatus.textContent = '';
    shortcutRecorderStatus.classList.remove('error');
    return;
  }
  shortcutRecorderStatus.style.display = 'block';
  shortcutRecorderStatus.textContent = message;
  shortcutRecorderStatus.classList.toggle('error', isError);
}

function stopActiveRecording() {
  if (typeof recorderCleanup === 'function') {
    recorderCleanup();
    recorderCleanup = null;
  }
  activeRecordingActionId = null;
}

/**
 * Queries chrome.commands.getAll() and renders active Chrome global commands.
 */
async function renderChromeCommands() {
  if (!chromeCommandsList) return;
  chromeCommandsList.textContent = '';

  try {
    if (!chrome.commands?.getAll) {
      const msg = document.createElement('div');
      msg.className = 'form-desc';
      msg.textContent = 'Chrome commands API unavailable in this context.';
      chromeCommandsList.appendChild(msg);
      return;
    }

    const commands = await chrome.commands.getAll();
    if (!commands || commands.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'form-desc';
      msg.textContent = 'No extension commands registered.';
      chromeCommandsList.appendChild(msg);
      return;
    }

    for (const cmd of commands) {
      if (cmd.name === '_execute_action') continue;

      const row = document.createElement('div');
      row.className = 'shortcut-row';

      const info = document.createElement('div');
      const label = document.createElement('div');
      label.className = 'form-label';
      label.textContent = cmd.description || cmd.name;
      const desc = document.createElement('div');
      desc.className = 'form-desc';
      desc.textContent = `Command ID: ${cmd.name}`;
      info.appendChild(label);
      info.appendChild(desc);

      const controls = document.createElement('div');
      controls.className = 'shortcut-controls';

      const badge = document.createElement('div');
      badge.className = 'shortcut-badge';
      renderShortcutBadge(badge, cmd.shortcut || '');
      controls.appendChild(badge);

      row.appendChild(info);
      row.appendChild(controls);
      chromeCommandsList.appendChild(row);
    }
  } catch (err) {
    const msg = document.createElement('div');
    msg.className = 'form-desc';
    msg.textContent = `Unable to query Chrome commands: ${err.message}`;
    chromeCommandsList.appendChild(msg);
  }
}

/**
 * Renders customizable in-page shortcuts with interactive key recorder controls.
 */
function renderInPageShortcuts() {
  if (!inPageShortcutsList) return;
  stopActiveRecording();
  inPageShortcutsList.textContent = '';

  const shortcuts = { ...DEFAULTS.shortcuts, ...(currentSettings.shortcuts || {}) };

  for (const action of SHORTCUT_ACTIONS) {
    const row = document.createElement('div');
    row.className = 'shortcut-row';

    const info = document.createElement('div');
    const label = document.createElement('div');
    label.className = 'form-label';
    label.textContent = action.label;
    const desc = document.createElement('div');
    desc.className = 'form-desc';
    desc.textContent = action.description;
    info.appendChild(label);
    info.appendChild(desc);

    const controls = document.createElement('div');
    controls.className = 'shortcut-controls';

    const badge = document.createElement('div');
    badge.className = 'shortcut-badge';
    renderShortcutBadge(badge, shortcuts[action.id] || '');

    const btnRecord = document.createElement('button');
    btnRecord.className = 'btn btn-secondary btn-sm';
    btnRecord.textContent = 'Record';

    const btnClear = document.createElement('button');
    btnClear.className = 'btn btn-secondary btn-sm';
    btnClear.textContent = 'Clear';

    btnRecord.addEventListener('click', () => {
      if (activeRecordingActionId === action.id) {
        stopActiveRecording();
        renderShortcutBadge(badge, shortcuts[action.id] || '', false);
        btnRecord.textContent = 'Record';
        showRecorderStatus('');
        return;
      }

      stopActiveRecording();
      activeRecordingActionId = action.id;
      btnRecord.textContent = 'Cancel';
      renderShortcutBadge(badge, '', true);
      showRecorderStatus(`Listening for "${action.label}"... Press Ctrl/Alt/Cmd + Key, or Esc to cancel.`);

      const onKeyDown = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        const parsed = parseKeyboardEvent(e);
        if (parsed.cancelled) {
          stopActiveRecording();
          renderInPageShortcuts();
          showRecorderStatus('Recording cancelled.');
          return;
        }

        if (parsed.isModifierOnly) {
          renderShortcutBadge(badge, parsed.combo, true);
          return;
        }

        if (!parsed.isValid) {
          showRecorderStatus(parsed.reason || 'Invalid shortcut combination.', true);
          return;
        }

        const duplicateActionId = findDuplicateShortcut(shortcuts, action.id, parsed.combo);
        if (duplicateActionId) {
          const conflictMeta = SHORTCUT_ACTIONS.find((a) => a.id === duplicateActionId);
          showRecorderStatus(
            `Shortcut ${parsed.combo} is already assigned to "${conflictMeta?.label || duplicateActionId}".`,
            true
          );
          return;
        }

        const updatedShortcuts = { ...shortcuts, [action.id]: parsed.combo };
        currentSettings = { ...currentSettings, shortcuts: updatedShortcuts };
        await saveSettings({ shortcuts: updatedShortcuts });

        stopActiveRecording();
        renderInPageShortcuts();
        showRecorderStatus(`Saved "${parsed.combo}" for ${action.label}.`);
      };

      window.addEventListener('keydown', onKeyDown, true);
      recorderCleanup = () => {
        window.removeEventListener('keydown', onKeyDown, true);
      };
    });

    btnClear.addEventListener('click', async () => {
      stopActiveRecording();
      const updatedShortcuts = { ...shortcuts, [action.id]: '' };
      currentSettings = { ...currentSettings, shortcuts: updatedShortcuts };
      await saveSettings({ shortcuts: updatedShortcuts });
      renderInPageShortcuts();
      showRecorderStatus(`Cleared shortcut for ${action.label}.`);
    });

    controls.appendChild(badge);
    controls.appendChild(btnRecord);
    controls.appendChild(btnClear);

    row.appendChild(info);
    row.appendChild(controls);
    inPageShortcutsList.appendChild(row);
  }
}

if (btnOpenChromeShortcuts) {
  btnOpenChromeShortcuts.addEventListener('click', async () => {
    const opened = await openChromeShortcutsPage();
    if (chromeShortcutsNotice) {
      chromeShortcutsNotice.style.display = 'block';
      chromeShortcutsNotice.textContent = opened
        ? `Opened ${CHROME_SHORTCUTS_URL}. Return here and click Refresh after changing your global shortcuts.`
        : `Please open ${CHROME_SHORTCUTS_URL} directly in your browser address bar.`;
    }
  });
}

if (btnRefreshCommands) {
  btnRefreshCommands.addEventListener('click', async () => {
    await renderChromeCommands();
  });
}

if (btnResetShortcuts) {
  btnResetShortcuts.addEventListener('click', async () => {
    stopActiveRecording();
    const defaults = { ...DEFAULTS.shortcuts };
    currentSettings = { ...currentSettings, shortcuts: defaults };
    await saveSettings({ shortcuts: defaults });
    renderInPageShortcuts();
    showRecorderStatus('All in-page shortcuts reset to defaults.');
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    renderChromeCommands();
  }
});

// Init
document.addEventListener('DOMContentLoaded', async () => {
  const hashTab = window.location.hash ? window.location.hash.slice(1) : '';
  if (hashTab) activateTab(hashTab);
  await loadAllSettings();
});
