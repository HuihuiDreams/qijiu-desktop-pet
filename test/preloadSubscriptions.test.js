const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setupElectronMock } = require('./helpers/mockElectron');

const preloadSource = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');

test('preload subscriptions are centralized through subscribeIpc cleanup helper', () => {
  assert.ok(preloadSource.includes('function subscribeIpc(channel, listener)'));
  assert.ok(preloadSource.includes('return () => ipcRenderer.removeListener(channel, listener);'));

  const exposedApiSource = preloadSource.slice(preloadSource.indexOf('contextBridge.exposeInMainWorld'));
  assert.equal(
    exposedApiSource.includes('ipcRenderer.on('),
    false,
    'exposed subscription APIs should return subscribeIpc(...) cleanup functions',
  );
});

test('preload on* APIs return cleanup functions from subscribeIpc', () => {
  const expectedChannels = [
    'save-before-quit',
    'cursor-position-probe',
    'screen-info',
    'active-window-info',
    'toggle-status-panel',
    'status-window-closed',
    'toggle-pause',
    'reset-positions',
    'toggle-pet-visibility',
    'switch-skin',
    'locale-changed',
    'window-migrated',
    'break-reminder-triggered',
    'system-suspended',
    'system-resumed',
    'screensaver-start',
    'screensaver-stop',
    'screensaver-cancel',
    'pet-scale-changed',
  ];

  for (const channel of expectedChannels) {
    assert.match(
      preloadSource,
      new RegExp(`return subscribeIpc\\('${channel.replaceAll('-', '\\-')}'`),
      `${channel} should be subscribed through subscribeIpc`,
    );
  }
});

test('preload exposes platform info through electronAPI', () => {
  assert.match(
    preloadSource,
    /platform:\s*process\.platform/,
    'preload should expose process.platform through electronAPI'
  );
});

test('preload exposes pomodoro command APIs through electronAPI', () => {
  assert.match(preloadSource, /openPomodoroWindow:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('pomodoro-open-window'\)/);

  const preloadPath = require.resolve('../preload.js');
  delete require.cache[preloadPath];
  const exposed = {};
  const invokeCalls = [];
  const restoreElectron = setupElectronMock({
    contextBridge: {
      exposeInMainWorld: (name, api) => {
        exposed[name] = api;
      },
    },
    ipcRenderer: {
      invoke: (channel, ...args) => {
        invokeCalls.push([channel, ...args]);
      },
      send: () => {},
      on: () => {},
      removeListener: () => {},
    },
  });

  try {
    require(preloadPath);
  } finally {
    restoreElectron();
    delete require.cache[preloadPath];
  }

  assert.equal(typeof exposed.electronAPI?.openPomodoroWindow, 'function');
  exposed.electronAPI.openPomodoroWindow();
  assert.deepEqual(invokeCalls, [['pomodoro-open-window']]);

  const removedSubWindowMethods = [
    'closeStatusWindow',
    'resizeStatusWindow',
    'onStatusWindowData',
    'getPomodoroState',
    'startPomodoro',
    'stopPomodoro',
    'closePomodoroWindow',
    'setPomodoroAlwaysOnTop',
    'onPomodoroState',
  ];
  for (const method of removedSubWindowMethods) {
    assert.equal(preloadSource.includes(`${method}:`), false, `${method} must not appear in preload.js`);
    assert.equal(exposed.electronAPI[method], undefined, `${method} must not be exposed on main electronAPI`);
  }
});

test('preload does not expose legacy city setting subwindow APIs', () => {
  assert.equal(preloadSource.includes('getCitySettings:'), false);
  assert.equal(preloadSource.includes('setCityName:'), false);
  assert.equal(preloadSource.includes('closeCitySettingWindow:'), false);
});

test('preload exposes screensaver notification APIs through electronAPI', () => {
  assert.match(preloadSource, /notifyScreensaverReady:\s*\(\)\s*=>\s*ipcRenderer\.send\('screensaver-ready'\)/);
  assert.match(preloadSource, /notifyScreensaverFinished:\s*\(sessionId\)\s*=>\s*ipcRenderer\.send\('screensaver-finished', sessionId\)/);
});

test('preload exposes pet scale APIs through electronAPI', () => {
  assert.match(preloadSource, /getPetScale:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('get-pet-scale'\)/);
  assert.match(preloadSource, /onPetScaleChanged:\s*\(callback\)\s*=>/);
});

