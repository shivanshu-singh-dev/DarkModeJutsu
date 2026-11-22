/**
 * @fileoverview DarkModeJutsu Options & Theme Studio Controller.
 */

import { getSettings, saveSettings, setSiteOverride, removeSiteOverride, saveCustomTheme, getCustomCss, saveCustomCss } from '../shared/storage.js';
import { getRemoteFixesCache } from '../shared/remote-fixes.js';
import { MESSAGES, DEFAULTS } from '../shared/constants.js';

let currentSettings = { ...DEFAULTS };

// ── DOM References ────────────────────────────────────────────────────────────

// Tabs
const navItems = document.querySelectorAll('.nav-item');
const tabPanes = document.querySelectorAll('.tab-pane');

// General
const defaultEngine = document.getElementById('defaultEngine');
const defaultTheme = document.getElementById('defaultTheme');
const defaultDimImages = document.getElementById('defaultDimImages');
const autoSyncCommunityFixes = document.getElementById('autoSyncCommunityFixes');
const fixesSyncStatus = document.getElementById('fixesSyncStatus');
const btnSyncFixesNow = document.getElementById('btnSyncFixesNow');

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

// Backup & Sync
const btnExportSettings = document.getElementById('btnExportSettings');
const btnImportSettings = document.getElementById('btnImportSettings');
const importFileInput = document.getElementById('importFileInput');

// ── Tab Navigation ────────────────────────────────────────────────────────────

navItems.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tabId = btn.dataset.tab;
    navItems.forEach((b) => b.classList.remove('active'));
    tabPanes.forEach((p) => p.classList.remove('active'));

    btn.classList.add('active');
    const targetPane = document.getElementById(`tab-${tabId}`);
    if (targetPane) targetPane.classList.add('active');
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
  if (autoSyncCommunityFixes) {
    autoSyncCommunityFixes.checked = currentSettings.autoSyncCommunityFixes !== false;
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

if (autoSyncCommunityFixes) {
  autoSyncCommunityFixes.addEventListener('change', async () => {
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

// Render Site Rules
function renderSiteRulesTable() {
  siteRulesTableBody.innerHTML = '';
  const overrides = currentSettings.siteOverrides || {};
  const entries = Object.entries(overrides);

  if (entries.length === 0) {
    siteRulesTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #888;">No site overrides configured yet.</td></tr>';
    return;
  }

  for (const [host, rule] of entries) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${host}</strong></td>
      <td>${rule.engine || 'Default'}</td>
      <td>${rule.theme || 'Default'}</td>
      <td>${rule.enabled !== false ? '✅ Active' : '⏸️ Disabled'}</td>
      <td><button class="btn-delete" data-host="${host}">Delete</button></td>
    `;
    siteRulesTableBody.appendChild(tr);
  }

  siteRulesTableBody.querySelectorAll('.btn-delete').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const host = btn.dataset.host;
      await removeSiteOverride(host);
      currentSettings = await getSettings();
      renderSiteRulesTable();
    });
  });
}

// Add Site Override
btnAddSiteOverride.addEventListener('click', async () => {
  const host = newSiteHost.value.trim().toLowerCase();
  if (!host) {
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
  if (!host) {
    alert('Please specify the domain for this custom CSS rule.');
    return;
  }
  await saveCustomCss(host, cssEditor.value);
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

// Export Settings
btnExportSettings.addEventListener('click', () => {
  const jsonStr = JSON.stringify(currentSettings, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `darkmodejutsu-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

// Import Settings
btnImportSettings.addEventListener('click', () => {
  importFileInput.click();
});

importFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const imported = JSON.parse(event.target.result);
      await saveSettings(imported);
      alert('Settings imported successfully!');
      loadAllSettings();
    } catch {
      alert('Failed to parse settings JSON file.');
    }
  };
  reader.readAsText(file);
});

// Init
document.addEventListener('DOMContentLoaded', loadAllSettings);
