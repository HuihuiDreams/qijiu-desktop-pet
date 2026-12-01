const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');

const WINDOW_MODULE_PATH = require.resolve('../src/main/windows/UpdateProgressWindow');

function loadFreshUpdateProgressWindow(options = {}) {
  const windowManager = {
    updateProgressWindow: null,
    mainWindow: options.mainWindow || null,
  };
  const createdWindows = [];
  const originalLoad = Module._load;
  delete require.cache[WINDOW_MODULE_PATH];

  class FakeBrowserWindow {
    constructor(winOptions) {
      this.options = winOptions;
      this.listeners = {};
      this.destroyed = false;
      this.webContentsDestroyed = false;
      this.showCalls = 0;
      this.focusCalls = 0;
      this.sent = [];
      this.webContentsListeners = {};
      this.webContents = {
        setWindowOpenHandler: () => {},
        on: () => {},
        once: (event, listener) => { this.webContentsListeners[event] = listener; },
        isDestroyed: () => this.webContentsDestroyed,
        send: (channel, payload) => { this.sent.push([channel, payload]); },
      };
      createdWindows.push(this);
    }

    on(event, listener) { this.listeners[event] = listener; }
    setMenuBarVisibility() {}
    setAlwaysOnTop(flag, level) { this.alwaysOnTop = [flag, level]; }
    setVisibleOnAllWorkspaces(flag, workspaceOptions) { this.visibleOnAllWorkspaces = [flag, workspaceOptions]; }
    loadFile() {}
    setTitle() {}
    show() { this.showCalls += 1; }
    focus() { this.focusCalls += 1; this.focused = true; }
    isFocused() { return Boolean(this.focused); }
    isDestroyed() { return this.destroyed; }

    // 真实 Electron 里 closed 事件晚于 close() 调用异步触发，这里拆开模拟
    close() { this.destroyed = true; }
    emitClosed() { this.listeners.closed?.(); }
    finishLoad() { this.webContentsListeners['did-finish-load']?.(); }
  }

  Module._load = function loadUpdateProgressDependencies(request, parent, isMain) {
    if (parent?.filename === WINDOW_MODULE_PATH && request === 'electron') {
      return {
        BrowserWindow: FakeBrowserWindow,
        ...(options.app ? { app: options.app } : {}),
        ...(options.screen ? { screen: options.screen } : {}),
      };
    }
    if (parent?.filename === WINDOW_MODULE_PATH && request === './WindowManager') {
      return windowManager;
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    // eslint-disable-next-line global-require
    const updateProgressWindow = require('../src/main/windows/UpdateProgressWindow');
    updateProgressWindow.init({
      trayText: (_key, fallback) => fallback,
      trayT: (key) => key,
    });
    return { updateProgressWindow, windowManager, createdWindows };
  } finally {
    Module._load = originalLoad;
  }
}

const checking = { mode: 'checking', title: 'Checking', message: 'checking-msg' };
const downloading = { mode: 'downloading', title: 'Downloading', message: 'downloading-msg', percent: 0 };

test('progress sent while the window is still loading is not overwritten by the initial payload', () => {
  const { updateProgressWindow, createdWindows } = loadFreshUpdateProgressWindow();

  updateProgressWindow.showUpdateProgressWindow(checking);
  updateProgressWindow.showUpdateProgressWindow(downloading);
  updateProgressWindow.setUpdateProgress(35);
  const [win] = createdWindows;
  win.sent.length = 0; // 加载中发出的消息会被页面丢弃，只关心加载完成后补发的内容

  win.finishLoad();

  assert.equal(win.sent.length, 1);
  assert.deepEqual(win.sent[0][1], {
    mode: 'downloading',
    title: 'Downloading Update',
    message: 'updateDownloadingMsg',
    percent: 35,
  });
});

test('a window shown for the first time delivers its own payload once loaded', () => {
  const { updateProgressWindow, createdWindows } = loadFreshUpdateProgressWindow();

  updateProgressWindow.showUpdateProgressWindow(checking);
  createdWindows[0].sent.length = 0;
  createdWindows[0].finishLoad();

  assert.deepEqual(createdWindows[0].sent, [['update-progress', { ...checking, percent: 0 }]]);
});

test('closing resets the remembered payload so a new window does not replay stale progress', () => {
  const { updateProgressWindow, createdWindows } = loadFreshUpdateProgressWindow();

  updateProgressWindow.showUpdateProgressWindow(downloading);
  updateProgressWindow.setUpdateProgress(80);
  updateProgressWindow.closeUpdateProgressWindow();
  updateProgressWindow.showUpdateProgressWindow(checking);

  const secondWindow = createdWindows[1];
  secondWindow.sent.length = 0;
  secondWindow.finishLoad();

  assert.deepEqual(secondWindow.sent, [['update-progress', { ...checking, percent: 0 }]]);
});

test('the late closed event of an old window does not clear the reference to a newer window', () => {
  const { updateProgressWindow, windowManager, createdWindows } = loadFreshUpdateProgressWindow();

  updateProgressWindow.showUpdateProgressWindow(checking);
  const [oldWindow] = createdWindows;
  updateProgressWindow.closeUpdateProgressWindow();
  assert.equal(windowManager.updateProgressWindow, null);

  updateProgressWindow.showUpdateProgressWindow(downloading);
  const newWindow = createdWindows[1];
  assert.equal(windowManager.updateProgressWindow, newWindow);

  oldWindow.emitClosed();
  assert.equal(windowManager.updateProgressWindow, newWindow, 'stale closed event must not null the new window');

  newWindow.close();
  newWindow.emitClosed();
  assert.equal(windowManager.updateProgressWindow, null, 'the window still clears its own reference');
});

test('creates with show: false and no parent, centers/clamps to cursor workArea, shows on did-finish-load, and skips destroyed webContents', () => {
  const { updateProgressWindow, createdWindows } = loadFreshUpdateProgressWindow({
    mainWindow: { isDestroyed: () => false },
    screen: {
      getCursorScreenPoint: () => ({ x: 1450, y: 90 }),
      getDisplayNearestPoint: () => ({ workArea: { x: 1400, y: 20, width: 320, height: 150 } }),
    },
  });

  assert.deepEqual(updateProgressWindow.getInitialUpdateProgressWindowBounds(), {
    width: 320,
    height: 150,
    x: 1400,
    y: 20,
  });

  updateProgressWindow.showUpdateProgressWindow(checking);
  const [win] = createdWindows;
  assert.equal(win.options.show, false);
  assert.equal(win.options.parent, undefined);
  assert.equal(win.options.width, 320);
  assert.equal(win.options.height, 150);
  assert.equal(win.options.x, 1400);
  assert.equal(win.options.y, 20);
  assert.equal(win.showCalls, 0);
  assert.equal(win.focusCalls, 0);

  win.finishLoad();
  assert.equal(win.showCalls, 1);
  assert.equal(win.focusCalls, 1);
  assert.deepEqual(win.sent, [['update-progress', { ...checking, percent: 0 }]]);

  // Destroyed webContents must safely skip sending without throwing
  win.sent.length = 0;
  win.webContentsDestroyed = true;
  assert.doesNotThrow(() => updateProgressWindow.setUpdateProgress(50));
  assert.doesNotThrow(() => win.finishLoad());
  assert.equal(win.sent.length, 0);
});

function withPlatform(platform, fn) {
  const original = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  try {
    fn();
  } finally {
    Object.defineProperty(process, 'platform', original);
  }
}

test('without a parent window it joins every Space, stays above apps, and activates the app on macOS', () => {
  withPlatform('darwin', () => {
    const appFocusCalls = [];
    const { updateProgressWindow, createdWindows } = loadFreshUpdateProgressWindow({
      app: { focus: (opts) => appFocusCalls.push(opts) },
    });

    updateProgressWindow.showUpdateProgressWindow(checking);
    const [win] = createdWindows;
    assert.equal(win.options.skipTaskbar, true);
    assert.deepEqual(win.alwaysOnTop, [true, 'pop-up-menu']);
    assert.deepEqual(win.visibleOnAllWorkspaces, [true, { visibleOnFullScreen: true, skipTransformProcessType: true }]);
    assert.deepEqual(appFocusCalls, [], 'nothing is activated before the page has loaded');

    win.finishLoad();
    assert.deepEqual(appFocusCalls, [{ steal: true }]);
    assert.equal(win.showCalls, 1);
  });
});

test('a repeated show request while the page is loading waits for did-finish-load', () => {
  const { updateProgressWindow, createdWindows } = loadFreshUpdateProgressWindow();

  // Windows tray check: the window is created, then checking-for-update fires synchronously and shows it again.
  updateProgressWindow.showUpdateProgressWindow(checking);
  updateProgressWindow.showUpdateProgressWindow(checking);
  const [win] = createdWindows;
  assert.equal(win.showCalls, 0, 'the window must stay hidden until its page has loaded');
  assert.deepEqual(win.sent, [], 'messages sent before load would be dropped by the page');

  win.finishLoad();
  assert.equal(win.showCalls, 1);
  assert.deepEqual(win.sent, [['update-progress', { ...checking, percent: 0 }]]);

  updateProgressWindow.showUpdateProgressWindow(downloading);
  assert.equal(win.showCalls, 2, 'once loaded, later requests bring the window forward immediately');
  assert.deepEqual(win.sent.at(-1), ['update-progress', downloading]);
});
