'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const defaultWindowManager = require('../src/main/windows/WindowManager');
const { WindowManager } = defaultWindowManager;

function createMockWindow({
  destroyed = false,
  webContentsDestroyed = false,
  missingWebContents = false,
  throwOnWebContentsAccessWhenDestroyed = false,
} = {}) {
  const sentMessages = [];
  const webContents = missingWebContents
    ? null
    : {
        isDestroyed: () => webContentsDestroyed,
        send: (channel, ...args) => sentMessages.push({ channel, args }),
      };

  const win = {
    sentMessages,
    isDestroyed: () => destroyed,
  };

  Object.defineProperty(win, 'webContents', {
    enumerable: true,
    get() {
      if (destroyed && throwOnWebContentsAccessWhenDestroyed) {
        throw new Error('Object has been destroyed');
      }
      return webContents;
    },
  });

  return win;
}

test('WindowManager default export remains a WindowManager singleton instance', () => {
  assert.equal(defaultWindowManager instanceof WindowManager, true);
  assert.equal(typeof defaultWindowManager.isWindowAlive, 'function');
  assert.equal(typeof defaultWindowManager.sendToWindow, 'function');
});

test('WindowManager.isWindowAlive and sendToWindow handle null, unknown keys, destroyed windows, and destroyed webContents', () => {
  const wm = new WindowManager();

  assert.equal(wm.isWindowAlive(null), false);
  assert.equal(wm.isWindowAlive('main'), false);
  assert.equal(wm.isWindowAlive('unknownKey'), false);
  assert.equal(wm.resolveWindow('constructor'), null);
  assert.equal(wm.resolveWindow('toString'), null);
  assert.equal(wm.isWindowAlive('constructor'), false);
  assert.equal(wm.sendToWindow(null, 'ping'), false);
  assert.equal(wm.sendToWindow('main', 'ping'), false);

  // Destroyed BrowserWindow must return false without touching its webContents getter
  const destroyedWin = createMockWindow({
    destroyed: true,
    throwOnWebContentsAccessWhenDestroyed: true,
  });
  wm.mainWindow = destroyedWin;
  assert.equal(wm.isWindowAlive('main'), false);
  assert.equal(wm.isWindowAlive(destroyedWin), false);
  assert.equal(wm.sendToWindow('main', 'ping', 1), false);
  assert.equal(destroyedWin.sentMessages.length, 0);

  // Missing webContents
  const noWebContentsWin = createMockWindow({ missingWebContents: true });
  wm.statusWindow = noWebContentsWin;
  assert.equal(wm.isWindowAlive('status'), false);
  assert.equal(wm.sendToWindow('status', 'ping'), false);

  // Destroyed webContents on a non-destroyed window
  const deadWcWin = createMockWindow({ webContentsDestroyed: true });
  wm.settingsWindow = deadWcWin;
  assert.equal(wm.isWindowAlive('settings'), false);
  assert.equal(wm.sendToWindow('settings', 'ping'), false);
  assert.equal(deadWcWin.sentMessages.length, 0);
});

test('WindowManager.sendToWindow forwards channel and arguments by key or BrowserWindow instance', () => {
  const wm = new WindowManager();
  const mainWin = createMockWindow();
  const adHocWin = createMockWindow();
  wm.mainWindow = mainWin;

  assert.equal(wm.isWindowAlive('main'), true);
  assert.equal(wm.sendToWindow('main', 'toggle-pet-visibility', true, { reason: 'visible' }), true);
  assert.deepEqual(mainWin.sentMessages, [
    { channel: 'toggle-pet-visibility', args: [true, { reason: 'visible' }] },
  ]);

  assert.equal(wm.isWindowAlive(adHocWin), true);
  assert.equal(wm.sendToWindow(adHocWin, 'custom-event', 'a', 42), true);
  assert.deepEqual(adHocWin.sentMessages, [
    { channel: 'custom-event', args: ['a', 42] },
  ]);
});
