const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

const PROTECTED_CHANNELS = [
  ['src/main/services/StorageIpc.js', 'save-data'],
  ['src/main/services/StorageIpc.js', 'load-data'],
  ['src/main/services/StorageIpc.js', 'set-auto-launch'],
  ['src/main/services/StorageIpc.js', 'get-auto-launch'],
  ['src/main/services/LocaleService.js', 'get-locale'],
  ['src/main/services/LocaleService.js', 'set-locale'],
  ['src/main/services/SkinService.js', 'get-available-skins'],
  ['src/main/services/SkinService.js', 'get-available-overlay-keys'],
  ['src/main/services/SkinService.js', 'get-skin-gallery-items'],
  ['src/main/services/SkinService.js', 'set-current-skin'],
  ['src/main/services/SkinService.js', 'report-skin-loaded'],
  ['src/main/services/SkinService.js', 'preview-skin'],
  ['src/main/services/SkinService.js', 'confirm-skin'],
  ['src/main/services/SkinService.js', 'cancel-skin'],
  ['src/main/services/SkinService.js', 'close-skin-selector'],
  ['src/main/DisplayService.js', 'request-window-migration'],
  ['src/main/DisplayService.js', 'drag-started'],
  ['src/main/DisplayService.js', 'drag-ended'],
  ['src/main/services/WindowAwarenessService.js', 'get-active-window-info'],
  ['src/main/services/PetVisibilityService.js', 'get-pet-visibility-state'],
  ['src/main/services/BreakReminderController.js', 'break-reminder-dismissed'],
  ['src/main/windows/StatusWindow.js', 'show-status-window'],
  ['src/main/windows/StatusWindow.js', 'hide-status-window'],
  ['src/main/windows/StatusWindow.js', 'update-status-window'],
  ['src/main/windows/StatusWindow.js', 'resize-status-window'],
  ['src/main/windows/StatusWindow.js', 'status-close-window'],
  ['src/main/windows/PomodoroWindow.js', 'pomodoro-open-window'],
  ['src/main/windows/PomodoroWindow.js', 'pomodoro-get-state'],
  ['src/main/windows/PomodoroWindow.js', 'pomodoro-start'],
  ['src/main/windows/PomodoroWindow.js', 'pomodoro-stop'],
  ['src/main/windows/PomodoroWindow.js', 'pomodoro-close-window'],
  ['src/main/windows/PomodoroWindow.js', 'pomodoro-set-always-on-top'],
  ['src/main/services/PetScaleService.js', 'get-pet-scale'],
  ['src/main/services/SettingsService.js', 'settings-get-snapshot'],
  ['src/main/services/SettingsService.js', 'settings-preview-pet-scale'],
  ['src/main/services/SettingsService.js', 'settings-commit-pet-scale'],
  ['src/main/services/SettingsService.js', 'settings-reset-pet-scale'],
  ['src/main/services/SettingsService.js', 'settings-set-window-awareness'],
  ['src/main/services/SettingsService.js', 'settings-set-weather-enabled'],
  ['src/main/services/SettingsService.js', 'settings-set-city-name'],
  ['src/main/services/SettingsService.js', 'settings-set-break-reminder'],
  ['src/main/services/SettingsService.js', 'settings-set-screensaver'],
  ['src/main/services/SettingsService.js', 'settings-set-locale'],
  ['src/main/services/SettingsService.js', 'settings-set-auto-launch'],
  ['src/main/services/SettingsService.js', 'settings-open-skin-selector'],
  ['src/main/services/SettingsService.js', 'settings-close-window'],
  ['src/main/windows/PetWindow.js', 'set-ignore-mouse-events'],
  ['src/main/services/ScreensaverController.js', 'screensaver-ready'],
  ['src/main/services/ScreensaverController.js', 'screensaver-finished'],
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getHandlerPrefix(source, channel) {
  const escapedChannel = escapeRegex(channel);
  const registrationMatch = new RegExp(`\\b(?:ipc|ipcMain)\\.(?:handle|on)\\(\\s*'${escapedChannel}'\\s*,\\s*`).exec(source);
  if (!registrationMatch) return null;

  const afterCommaIndex = registrationMatch.index + registrationMatch[0].length;
  const trailing = source.slice(afterCommaIndex);
  const namedHandlerMatch = /^([A-Za-z_$][\w$]*)\s*\)/.exec(trailing);
  if (namedHandlerMatch) {
    const escapedName = escapeRegex(namedHandlerMatch[1]);
    const definitionMatch = new RegExp(
      `(?:\\b${escapedName}\\s*=\\s*(?:async\\s*)?(?:\\(|function\\b|[A-Za-z_$][\\w$]*\\s*=>)|\\bfunction\\s+${escapedName}\\b)`,
    ).exec(source);
    if (!definitionMatch) return null;
    return source.slice(definitionMatch.index, definitionMatch.index + 420);
  }

  return source.slice(registrationMatch.index, registrationMatch.index + 420);
}

test('every renderer-initiated privileged IPC channel checks its sender first', () => {
  for (const [relativePath, channel] of PROTECTED_CHANNELS) {
    const source = read(relativePath);
    const handlerPrefix = getHandlerPrefix(source, channel);
    assert.notEqual(handlerPrefix, null, `${channel} registration is missing`);
    assert.match(
      handlerPrefix,
      /isSender(MainWindow|Window|AnyWindow)\(/,
      `${channel} must authorize event.sender before handling the request`,
    );
  }
});
