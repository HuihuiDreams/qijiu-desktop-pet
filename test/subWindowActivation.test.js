'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');

function createHarness(options = {}) {
  const focusCalls = [];
  const fakeApp = {
    focus(opts) {
      focusCalls.push(opts);
    },
  };
  const workArea = options.workArea || { x: 0, y: 0, width: 1920, height: 1080 };
  const cursorPoint = options.cursorPoint || { x: 100, y: 100 };

  class FakeBrowserWindow {
    constructor(options = {}) {
      this.options = options;
      this.visible = options.show || false;
      this.minimized = false;
      this.destroyed = false;
      this.focused = false;
      this.alwaysOnTop = false;
      this.alwaysOnTopLevel = null;
      this.visibleOnAllWorkspaces = false;
      this.visibleOnAllWorkspacesOptions = null;
      this.listeners = {};
      this.webContentsListeners = {};
      this.bounds = {
        x: options.x ?? 0,
        y: options.y ?? 0,
        width: options.width ?? 0,
        height: options.height ?? 0,
      };
      this.webContents = {
        on: (event, handler) => {
          this.webContentsListeners[event] = this.webContentsListeners[event] || [];
          this.webContentsListeners[event].push(handler);
        },
        setWindowOpenHandler: () => {},
        send: () => {},
      };
    }

    getBounds() {
      return { ...this.bounds };
    }

    setContentSize(width, height) {
      this.bounds = { ...this.bounds, width, height };
    }

    setPosition(x, y) {
      this.bounds = { ...this.bounds, x, y };
    }

    on(event, handler) {
      this.listeners[event] = this.listeners[event] || [];
      this.listeners[event].push(handler);
    }

    emit(event, ...args) {
      const handlers = this.listeners[event] || [];
      for (const h of handlers) h(...args);
    }

    emitWebContents(event, ...args) {
      const handlers = this.webContentsListeners[event] || [];
      for (const h of handlers) h(...args);
    }

    loadFile() {
      return Promise.resolve();
    }

    isDestroyed() {
      return this.destroyed;
    }

    isVisible() {
      return this.visible;
    }

    show() {
      this.visible = true;
    }

    isMinimized() {
      return this.minimized;
    }

    restore() {
      this.minimized = false;
    }

    focus() {
      this.focused = true;
    }

    blur() {
      this.focused = false;
    }

    isFocused() {
      return this.focused;
    }

    moveTop() {}

    isAlwaysOnTop() {
      return Boolean(this.alwaysOnTop);
    }

    setAlwaysOnTop(flag, level) {
      this.alwaysOnTop = Boolean(flag);
      this.alwaysOnTopLevel = level || null;
    }

    setVisibleOnAllWorkspaces(flag, options) {
      this.visibleOnAllWorkspaces = Boolean(flag);
      this.visibleOnAllWorkspacesOptions = options;
    }

    close() {
      this.destroyed = true;
      this.emit('close');
      this.emit('closed');
    }
  }

  const fakeScreen = {
    getCursorScreenPoint: () => cursorPoint,
    getDisplayNearestPoint: () => ({
      workArea,
    }),
    getDisplayMatching: () => ({
      workArea,
    }),
  };

  const ipcHandlers = {};
  const fakeIpcMain = {
    handle: (channel, handler) => {
      ipcHandlers[channel] = handler;
    },
    on: () => {},
  };

  return {
    focusCalls,
    fakeApp,
    FakeBrowserWindow,
    fakeScreen,
    fakeIpcMain,
    ipcHandlers,
  };
}

function withMockedModule(targetModulePath, testFn, harnessOptions = {}) {
  const resolvedPath = require.resolve(targetModulePath);
  delete require.cache[resolvedPath];

  const harness = createHarness(harnessOptions);
  const windowManager = {
    skinSelectorWindow: null,
    statusWindow: null,
    pomodoroWindow: null,
    settingsWindow: null,
    mainWindow: null,
  };

  const originalLoad = Module._load;
  Module._load = function mockLoader(request, parent, isMain) {
    if (parent?.filename === resolvedPath) {
      if (request === 'electron') {
        return {
          app: harness.fakeApp,
          BrowserWindow: harness.FakeBrowserWindow,
          screen: harness.fakeScreen,
          ipcMain: harness.fakeIpcMain,
        };
      }
      if (request === './WindowManager') {
        return windowManager;
      }
      if (request.includes('PetScaleService')) {
        return {
          cancel: () => {},
          confirm: () => 100,
          preview: (p) => p,
          getCommittedPercent: () => 100,
          getPreviewPercent: () => 100,
        };
      }
      if (request.includes('IpcSenderAuthorization')) {
        return {
          isSenderWindow: () => true,
          isSenderMainWindow: () => true,
        };
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const mod = require(resolvedPath);
    return testFn({ mod, windowManager, ...harness });
  } finally {
    Module._load = originalLoad;
    delete require.cache[resolvedPath];
  }
}

test('SkinSelectorWindow: activates with screen-saver pulse, skipTransformProcessType, and guarded focus steal', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });

  withMockedModule('../src/main/windows/SkinSelectorWindow', ({ mod, windowManager, focusCalls }) => {
    mod.init({
      getCurrentSkinId: () => 'default',
      revertSkinPreview: () => {},
      confirmSkinSelection: () => {},
      getGalleryData: () => [],
      getSkinGalleryItems: () => [],
    });

    const win = mod.openSkinSelectorWindow();
    assert.equal(windowManager.skinSelectorWindow, win);

    // 1. Initial workspace options and top pulse
    assert.equal(win.visibleOnAllWorkspaces, true);
    assert.deepEqual(win.visibleOnAllWorkspacesOptions, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
    assert.equal(win.alwaysOnTop, true);
    assert.equal(win.alwaysOnTopLevel, 'screen-saver');

    // 2. Darwin focus theft happened because win was not yet focused
    if (process.platform === 'darwin') {
      assert.equal(focusCalls.length, 1);
      assert.deepEqual(focusCalls[0], { steal: true });
    }

    // 3. 180ms pulse elapses -> drops alwaysOnTop to false
    t.mock.timers.tick(200);
    assert.equal(win.alwaysOnTop, false);

    // 4. Repeated open when already focused does NOT steal focus again
    const previousFocusCallsCount = focusCalls.length;
    mod.openSkinSelectorWindow();
    assert.equal(focusCalls.length, previousFocusCallsCount);

    // 5. Subsequent native 'focus' event triggers another 180ms pulse
    win.emit('focus');
    assert.equal(win.alwaysOnTop, true);
    assert.equal(win.alwaysOnTopLevel, 'screen-saver');
    t.mock.timers.tick(200);
    assert.equal(win.alwaysOnTop, false);

    // Clean up
    mod.closeSkinSelectorWindow();
  });
});

test('SkinSelectorWindow: closed skips restoring focus to SettingsWindow when mainWindow is already tearing down', () => {
  withMockedModule('../src/main/windows/SkinSelectorWindow', ({ mod, windowManager, focusCalls }) => {
    mod.init({
      getCurrentSkinId: () => 'default',
      revertSkinPreview: () => {},
      confirmSkinSelection: () => {},
      getGalleryData: () => [],
      getSkinGalleryItems: () => [],
    });

    let settingsFocusCalls = 0;
    const settingsSent = [];
    const settingsWin = {
      isDestroyed: () => false,
      isVisible: () => true,
      isMinimized: () => false,
      isFocused: () => false,
      focus: () => { settingsFocusCalls += 1; },
      webContents: {
        isDestroyed: () => false,
        send: (channel) => { settingsSent.push(channel); },
      },
    };

    // Case 1: mainWindow is alive -> closing skin selector restores focus to settingsWindow
    windowManager.mainWindow = { isDestroyed: () => false };
    windowManager.settingsWindow = settingsWin;
    const win1 = mod.openSkinSelectorWindow({ fromSettings: true });
    win1.emit('closed');
    assert.equal(settingsFocusCalls, 1);
    assert.deepEqual(settingsSent, ['settings-restore-skin-focus']);

    // Case 2: mainWindow already nulled during app teardown while settingsWindow is still closing asynchronously
    windowManager.mainWindow = null;
    const win2 = mod.openSkinSelectorWindow({ fromSettings: true });
    const focusBeforeTeardown = focusCalls.length;
    win2.emit('closed');
    assert.equal(settingsFocusCalls, 1, 'must not focus settingsWindow during mainWindow teardown');
    assert.deepEqual(settingsSent, ['settings-restore-skin-focus']);
    assert.equal(focusCalls.length, focusBeforeTeardown, 'must not steal app focus during teardown');
  });
});

test('SettingsWindow: activates with pop-up-menu pulse, skipTransformProcessType, guarded focus steal, and pet re-assertion', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const origPlatform = process.platform;

  try {
    withMockedModule('../src/main/windows/SettingsWindow', ({ mod, windowManager, focusCalls }) => {
      let keepPetOnTopCalls = 0;
      mod.init({
        keepPetWindowOnTop: () => { keepPetOnTopCalls += 1; },
      });

      const win = mod.openSettingsWindow();
      assert.equal(windowManager.settingsWindow, win);

      // 1. Workspace options and initial top pulse at pop-up-menu (below screen-saver pet window)
      assert.equal(win.visibleOnAllWorkspaces, true);
      assert.deepEqual(win.visibleOnAllWorkspacesOptions, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });
      assert.equal(win.alwaysOnTop, true);
      assert.equal(win.alwaysOnTopLevel, 'pop-up-menu');
      assert.ok(keepPetOnTopCalls >= 1, 'opening SettingsWindow must keep pet window above it');

      // 2. Darwin focus theft
      if (origPlatform === 'darwin') {
        assert.equal(focusCalls.length, 1);
        assert.deepEqual(focusCalls[0], { steal: true });
      }

      // 3. Stays pop-up-menu past 180ms while focused, then drops on blur/minimize/hide
      t.mock.timers.tick(200);
      assert.equal(win.alwaysOnTop, true);
      assert.equal(win.alwaysOnTopLevel, 'pop-up-menu');

      // macOS relies on window levels; `moved` aliases `move` there, so no per-move re-assertion
      const callsBeforeMoved = keepPetOnTopCalls;
      Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
      win.emit('moved');
      win.emitWebContents('input-event', {}, { type: 'mouseDown' });
      assert.equal(keepPetOnTopCalls, callsBeforeMoved, 'darwin must skip keepPetWindowOnTop on moved/input-event');

      Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
      win.emit('moved');
      assert.equal(keepPetOnTopCalls, callsBeforeMoved + 1);
      win.emitWebContents('input-event', {}, { type: 'mouseDown' });
      assert.equal(keepPetOnTopCalls, callsBeforeMoved + 2);
      win.emitWebContents('input-event', {}, { type: 'touchStart' });
      assert.equal(keepPetOnTopCalls, callsBeforeMoved + 3);
      for (const type of ['mouseMove', 'mouseUp', 'keyDown']) {
        win.emitWebContents('input-event', {}, { type });
      }
      assert.equal(keepPetOnTopCalls, callsBeforeMoved + 3, 'only mouseDown/touchStart may re-assert pet window');

      win.blur();
      win.emit('blur');
      assert.equal(win.alwaysOnTop, false);
      const callsAfterBlur = keepPetOnTopCalls;
      win.emit('moved');
      win.emitWebContents('input-event', {}, { type: 'mouseDown' });
      assert.equal(keepPetOnTopCalls, callsAfterBlur, 'unpinned SettingsWindow must skip keepPetWindowOnTop on moved/input-event');
      Object.defineProperty(process, 'platform', { value: origPlatform, configurable: true });

      // 4. Repeated open while focused does not steal focus again
      win.focus();
      const callsBeforeFocus = keepPetOnTopCalls;
      win.emit('focus');
      assert.equal(keepPetOnTopCalls, callsBeforeFocus + 1);
      const previousFocusCallsCount = focusCalls.length;
      mod.openSettingsWindow();
      assert.equal(focusCalls.length, previousFocusCallsCount);

      // 5. Unfocused native restore pulses to pop-up-menu, keeps pet on top, and falls back after 180ms
      win.blur();
      win.emit('blur');
      const callsBeforeRestore = keepPetOnTopCalls;
      win.emit('restore');
      assert.equal(win.alwaysOnTop, true);
      assert.equal(win.alwaysOnTopLevel, 'pop-up-menu');
      assert.equal(keepPetOnTopCalls, callsBeforeRestore + 1);
      t.mock.timers.tick(200);
      assert.equal(win.alwaysOnTop, false);

      // 6. Minimize and hide drop alwaysOnTop immediately
      win.focus();
      win.emit('focus');
      assert.equal(win.alwaysOnTop, true);
      win.emit('minimize');
      assert.equal(win.alwaysOnTop, false);

      win.emit('focus');
      assert.equal(win.alwaysOnTop, true);
      win.emit('hide');
      assert.equal(win.alwaysOnTop, false);

      mod.closeSettingsWindow();
    });
  } finally {
    Object.defineProperty(process, 'platform', { value: origPlatform, configurable: true });
  }
});

test('StatusWindow: activates with permanent pop-up-menu level, skipTransformProcessType, and pet re-assertion', () => {
  const origPlatform = process.platform;
  try {
    withMockedModule('../src/main/windows/StatusWindow', ({ mod, windowManager, focusCalls }) => {
      let keepPetOnTopCalls = 0;
      mod.init({
        refreshTrayMenu: () => {},
        getStatusData: () => ({ pets: [] }),
        keepPetWindowOnTop: () => { keepPetOnTopCalls += 1; },
      });

      const win = mod.openStatusWindow();
      assert.equal(windowManager.statusWindow, win);

      // 1. Workspace options
      assert.equal(win.visibleOnAllWorkspaces, true);
      assert.deepEqual(win.visibleOnAllWorkspacesOptions, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });

      // 2. Permanent pop-up-menu level (below screen-saver pet window)
      assert.equal(win.alwaysOnTop, true);
      assert.equal(win.alwaysOnTopLevel, 'pop-up-menu');
      assert.ok(keepPetOnTopCalls >= 1, 'opening StatusWindow must keep pet window above it');

      const callsAfterOpen = keepPetOnTopCalls;
      win.emit('focus');
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 1);
      win.emit('show');
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 2);
      win.emit('restore');
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 3);

      // macOS relies on window levels; `moved` aliases `move` there, so no per-move re-assertion
      Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
      win.emit('moved');
      win.emitWebContents('input-event', {}, { type: 'mouseDown' });
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 3, 'darwin must skip keepPetWindowOnTop on moved/input-event');

      Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
      win.emit('moved');
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 4);
      win.emitWebContents('input-event', {}, { type: 'mouseDown' });
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 5);
      win.emitWebContents('input-event', {}, { type: 'touchStart' });
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 6);
      for (const type of ['mouseMove', 'mouseUp', 'keyDown']) {
        win.emitWebContents('input-event', {}, { type });
      }
      assert.equal(keepPetOnTopCalls, callsAfterOpen + 6, 'only mouseDown/touchStart may re-assert pet window');
      Object.defineProperty(process, 'platform', { value: origPlatform, configurable: true });

      // 3. Focus steal guarded
      if (origPlatform === 'darwin') {
        assert.equal(focusCalls.length, 1);
        assert.deepEqual(focusCalls[0], { steal: true });
      }

      const previousFocusCallsCount = focusCalls.length;
      mod.openStatusWindow();
      assert.equal(focusCalls.length, previousFocusCallsCount);
    });
  } finally {
    Object.defineProperty(process, 'platform', { value: origPlatform, configurable: true });
  }
});

test('StatusWindow: closing the panel drops its fullscreen RDP restore before refreshing the tray', () => {
  withMockedModule('../src/main/windows/StatusWindow', ({ mod, windowManager }) => {
    const events = [];
    mod.init({
      refreshTrayMenu: () => events.push('refreshTrayMenu'),
      keepPetWindowOnTop: () => {},
      forgetFullscreenRdpRestore: (win) => events.push(['forget', win]),
    });
    const win = mod.openStatusWindow();
    win.hide = () => { win.visible = false; events.push('hide'); };
    events.length = 0;

    mod.hideStatusWindow();

    assert.deepEqual(events, [['forget', win], 'hide', 'refreshTrayMenu']);
    assert.equal(windowManager.statusWindow.visible, false);
  });
});

test('StatusWindow: openStatusWindow focuses before re-asserting PetWindow even if show/restore emit synchronously', () => {
  withMockedModule('../src/main/windows/StatusWindow', ({ mod }) => {
    const events = [];
    let currentWin = null;
    mod.init({
      refreshTrayMenu: () => {},
      keepPetWindowOnTop: () => events.push(['keepPetWindowOnTop', currentWin?.isFocused()]),
    });
    const win = mod.openStatusWindow();
    currentWin = win;
    win.blur();
    win.visible = false;
    win.minimized = true;
    win.restore = () => {
      win.minimized = false;
      events.push('restore');
      win.emit('restore');
    };
    win.show = () => {
      win.visible = true;
      events.push('show');
      win.emit('show');
    };
    win.focus = () => {
      win.focused = true;
      events.push('focus');
      win.emit('focus');
    };
    events.length = 0;

    mod.openStatusWindow();

    assert.deepEqual(events, ['restore', 'show', 'focus', ['keepPetWindowOnTop', true]]);
  });
});

test('StatusWindow: openStatusWindow skips keepPetWindowOnTop while unfocused under fullscreen RDP until focus arrives', () => {
  withMockedModule('../src/main/windows/StatusWindow', ({ mod }) => {
    let keepCalls = 0;
    let rdpSuppressed = true;
    mod.init({
      refreshTrayMenu: () => {},
      keepPetWindowOnTop: () => { keepCalls += 1; },
      isFullscreenRdpSuppressed: () => rdpSuppressed,
    });

    const win = mod.createStatusWindow();
    win.focus = () => {
      // Simulate async/deferred Win32 SetForegroundWindow leaving isFocused() false synchronously.
    };

    mod.openStatusWindow();
    assert.equal(win.isFocused(), false);
    assert.equal(keepCalls, 0, 'must not trigger keepPetWindowOnTop while unfocused under fullscreen RDP');

    win.focused = true;
    win.emit('focus');
    assert.equal(keepCalls, 1, 'focus landing must trigger keepPetWindowOnTop');
  });
});

test('PomodoroWindow: activates with skipTransformProcessType and guarded focus steal', async () => {
  await withMockedModule('../src/main/windows/PomodoroWindow', async ({ mod, windowManager, focusCalls, ipcHandlers }) => {
    mod.init({
      sendPomodoroState: () => {},
      stopPomodoroSession: () => {},
      getPomodoroSnapshot: () => ({}),
      createIpcSuccess: (data) => ({ success: true, data }),
      createIpcFailure: (code, message) => ({ success: false, code, message }),
    });

    const win = mod.openPomodoroWindow();
    assert.equal(windowManager.pomodoroWindow, win);
    assert.equal(win.options.show, false);

    if (process.platform === 'darwin') {
      assert.equal(focusCalls.length, 1);
      assert.deepEqual(focusCalls[0], { steal: true });
    }

    // Pinned state sets workspace with skipTransformProcessType
    assert.equal(win.visibleOnAllWorkspaces, true);
    assert.deepEqual(win.visibleOnAllWorkspacesOptions, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });

    // Unpinned state via IPC sets workspace to false with skipTransformProcessType
    await ipcHandlers['pomodoro-set-always-on-top']({ sender: win.webContents }, false);
    assert.equal(win.visibleOnAllWorkspaces, false);
    assert.deepEqual(win.visibleOnAllWorkspacesOptions, {
      skipTransformProcessType: true,
    });

    // Re-pin via IPC restores workspace with skipTransformProcessType
    await ipcHandlers['pomodoro-set-always-on-top']({ sender: win.webContents }, true);
    assert.equal(win.visibleOnAllWorkspaces, true);
    assert.deepEqual(win.visibleOnAllWorkspacesOptions, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });

    const previousFocusCallsCount = focusCalls.length;
    mod.openPomodoroWindow();
    assert.equal(focusCalls.length, previousFocusCallsCount);
  });
});

test('SubWindow focus theft is platform-gated: darwin steals focus, win32 does not', () => {
  const origPlatform = process.platform;
  try {
    // 1. On darwin
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
    withMockedModule('../src/main/windows/PomodoroWindow', ({ mod, focusCalls }) => {
      mod.init({
        sendPomodoroState: () => {},
        stopPomodoroSession: () => {},
        getPomodoroSnapshot: () => ({}),
      });
      mod.openPomodoroWindow();
      assert.equal(focusCalls.length, 1);
      assert.deepEqual(focusCalls[0], { steal: true });
    });

    // 2. On win32
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    withMockedModule('../src/main/windows/PomodoroWindow', ({ mod, focusCalls }) => {
      mod.init({
        sendPomodoroState: () => {},
        stopPomodoroSession: () => {},
        getPomodoroSnapshot: () => ({}),
      });
      mod.openPomodoroWindow();
      assert.equal(focusCalls.length, 0);
    });
  } finally {
    Object.defineProperty(process, 'platform', { value: origPlatform, configurable: true });
  }
});

test('StatusWindow: creates with show: false, clamps/centers bounds to cursor workArea, and skips send when webContents is destroyed', () => {
  withMockedModule('../src/main/windows/StatusWindow', ({ mod, windowManager }) => {
    mod.init({
      refreshTrayMenu: () => {},
      keepPetWindowOnTop: () => {},
    });

    assert.deepEqual(mod.getInitialStatusWindowBounds(), {
      width: 320,
      height: 300,
      x: 1920,
      y: 120,
    });

    const win = mod.createStatusWindow();
    assert.equal(win.options.show, false);
    assert.equal(win.isVisible(), false);
    assert.equal(win.options.width, 320);
    assert.equal(win.options.height, 300);
    assert.equal(win.options.x, 1920);
    assert.equal(win.options.y, 120);

    let showCalls = 0;
    const origShow = win.show.bind(win);
    win.show = () => {
      showCalls += 1;
      origShow();
    };
    mod.openStatusWindow();
    assert.equal(showCalls, 1);
    assert.equal(win.isVisible(), true);

    let statusSendCalls = 0;
    win.webContents.isDestroyed = () => true;
    win.webContents.send = () => { statusSendCalls += 1; };
    assert.doesNotThrow(() => mod.updateStatusWindow({ pets: [] }));
    assert.equal(statusSendCalls, 0);

    let mainSendCalls = 0;
    windowManager.mainWindow = {
      isDestroyed: () => false,
      webContents: {
        isDestroyed: () => true,
        send: () => { mainSendCalls += 1; },
      },
    };
    win.hide = () => { win.visible = false; };
    assert.doesNotThrow(() => mod.hideStatusWindow());
    assert.equal(mainSendCalls, 0);
  }, {
    cursorPoint: { x: 2050, y: 200 },
    workArea: { x: 1920, y: 120, width: 320, height: 300 },
  });
});

test('StatusWindow: content-driven resize stays inside a short workArea', () => {
  withMockedModule('../src/main/windows/StatusWindow', ({ mod }) => {
    mod.init({ refreshTrayMenu: () => {}, keepPetWindowOnTop: () => {} });
    const win = mod.createStatusWindow();
    assert.deepEqual(win.getBounds(), { x: 190, y: 0, width: 400, height: 411 });

    // The renderer asks for at least 360x360 (normalizeStatusWindowSize) and here for 480x640.
    mod.resizeStatusWindow({ width: 480, height: 640 });

    assert.deepEqual(win.getBounds(), { x: 190, y: 0, width: 480, height: 411 });
  }, {
    cursorPoint: { x: 400, y: 200 },
    // 1366x768 at 175% leaves about 780x411 DIP above the taskbar.
    workArea: { x: 0, y: 0, width: 780, height: 411 },
  });
});

test('StatusWindow: resize that would cross the workArea edge moves the window back inside', () => {
  withMockedModule('../src/main/windows/StatusWindow', ({ mod }) => {
    mod.init({ refreshTrayMenu: () => {}, keepPetWindowOnTop: () => {} });
    const win = mod.createStatusWindow();
    assert.deepEqual(win.getBounds(), { x: 1920 + 560, y: 220, width: 400, height: 460 });

    mod.resizeStatusWindow({ width: 520, height: 720 });

    const bounds = win.getBounds();
    assert.deepEqual(bounds, { x: 1920 + 560, y: 180, width: 520, height: 720 });
    assert.ok(bounds.y + bounds.height <= 900, 'bottom edge must stay above the taskbar');
  }, {
    cursorPoint: { x: 2500, y: 500 },
    workArea: { x: 1920, y: 0, width: 1520, height: 900 },
  });
});
