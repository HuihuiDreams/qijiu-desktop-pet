const assert = require('node:assert/strict');
const test = require('node:test');
const { EventEmitter } = require('node:events');

const { setupElectronMock } = require('./helpers/mockElectron');
const ipcHandlers = {};
const restoreRequire = setupElectronMock({
  ipcMain: { handle: (channel, callback) => { ipcHandlers[channel] = callback; } },
});
const WindowAwarenessService = require('../src/main/services/WindowAwarenessService');
const { createPresentationGuard } = require('../src/main/services/PresentationGuard');
restoreRequire();

function createMockProvider() {
  return {
    async getActiveWindowInfo() {
      return {
        active: true,
        sampledAt: Date.now(),
        source: 'test',
        window: {
          id: '1',
          title: 'Test',
          ownerName: 'test',
          bounds: { x: 0, y: 0, width: 800, height: 600 },
          isMinimized: false,
          isMaximized: false,
          isFullScreen: false,
        },
      };
    },
    dispose() {},
  };
}

test('WindowAwarenessService suspends and resumes with powerMonitor', async () => {
  const powerMonitor = new EventEmitter();

  const mockMainWindow = {
    isDestroyed: () => false,
    webContents: {
      send: () => {},
    },
  };

  WindowAwarenessService.init({
    windowManager: { mainWindow: mockMainWindow },
    trayManager: { refreshTrayMenu: () => {} },
    getActiveWindowDisplays: () => [],
    getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
    createActiveWindowProvider: () => createMockProvider(),
    powerMonitor,
  });

  WindowAwarenessService.startActiveWindowAwareness();
  assert.equal(WindowAwarenessService.isEnabled(), true);

  // Trigger suspend
  powerMonitor.emit('suspend');
  // Suspend stops awareness
  assert.equal(WindowAwarenessService.getLastPayload(), undefined);

  // Trigger resume
  powerMonitor.emit('resume');
  assert.equal(WindowAwarenessService.isEnabled(), true);
  assert.ok(WindowAwarenessService.getLastPayload(), 'sampling should be restored on resume when window is alive');

  WindowAwarenessService.stopActiveWindowAwareness();
});

test('WindowAwarenessService resume does not restart sampling if main window is destroyed', async () => {
  const powerMonitor = new EventEmitter();

  let isDestroyed = false;
  const mockMainWindow = {
    isDestroyed: () => isDestroyed,
    webContents: {
      send: () => {},
    },
  };

  WindowAwarenessService.init({
    windowManager: { mainWindow: mockMainWindow },
    trayManager: { refreshTrayMenu: () => {} },
    getActiveWindowDisplays: () => [],
    getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
    createActiveWindowProvider: () => createMockProvider(),
    powerMonitor,
  });

  WindowAwarenessService.startActiveWindowAwareness();
  assert.ok(WindowAwarenessService.getLastPayload());

  // Suspend
  powerMonitor.emit('suspend');
  assert.equal(WindowAwarenessService.getLastPayload(), undefined);

  // Window gets destroyed while suspended
  isDestroyed = true;

  // Resume fires
  powerMonitor.emit('resume');
  assert.equal(WindowAwarenessService.getLastPayload(), undefined, 'sampling should not restart if window is destroyed');

  WindowAwarenessService.stopActiveWindowAwareness();
});

test('WindowAwarenessService disabling sends disabled payload', () => {
  let sentPayload = null;
  const mockMainWindow = {
    isDestroyed: () => false,
    webContents: {
      send: (_channel, data) => { sentPayload = data; },
    },
  };

  WindowAwarenessService.init({
    windowManager: { mainWindow: mockMainWindow },
    trayManager: { refreshTrayMenu: () => {} },
    getActiveWindowDisplays: () => [],
    getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
    createActiveWindowProvider: () => createMockProvider(),
  });

  const originalPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
  try {
    WindowAwarenessService.setWindowAwarenessEnabled(false);
    assert.equal(WindowAwarenessService.isEnabled(), false);
    assert.equal(sentPayload.active, false);
    assert.equal(sentPayload.reason, 'disabled');

    // restore
    WindowAwarenessService.setWindowAwarenessEnabled(true);
    assert.equal(WindowAwarenessService.isEnabled(), true);
  } finally {
    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    WindowAwarenessService.stopActiveWindowAwareness();
  }
});

test('Windows retains native RDP sampling and resumes it while renderer window awareness is disabled', async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
  const powerMonitor = new EventEmitter();
  const sentPayloads = [];
  let providerCount = 0;
  let nativeChanges = 0;
  const webContents = {
    isDestroyed: () => false,
    send: (_channel, payload) => sentPayloads.push(payload),
  };
  try {
    WindowAwarenessService.init({
      windowManager: {
        mainWindow: {
          isDestroyed: () => false,
          webContents,
        },
      },
      trayManager: { refreshTrayMenu: () => {} },
      getActiveWindowDisplays: () => [],
      getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
      createActiveWindowProvider: () => {
        providerCount++;
        return {
          async getActiveWindowInfo() {
            const info = await createMockProvider().getActiveWindowInfo();
            info.window.ownerName = 'mstsc';
            info.window.isFullScreen = true;
            return info;
          },
          dispose() {},
        };
      },
      onActiveWindowChanged: () => { nativeChanges++; },
      powerMonitor,
    });
    WindowAwarenessService.setWindowAwarenessEnabled(false);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(providerCount, 1);
    assert.equal(nativeChanges, 1);
    assert.equal(WindowAwarenessService.getLastPayload().reason, 'disabled');
    assert.equal(WindowAwarenessService.getNativePayload().window.ownerName, 'mstsc');
    for (const mode of ['break-reminder', 'screensaver']) {
      const guard = createPresentationGuard({
        platform: 'win32',
        getActiveWindowInfo: () => WindowAwarenessService.getLastPayload(),
      }, { mode });
      assert.equal(guard.canInterrupt().canInterrupt, true);
    }
    assert.ok(sentPayloads.every((payload) => payload.active === false && payload.reason === 'disabled'));
    const ipcPayload = await ipcHandlers['get-active-window-info']({ sender: webContents });
    assert.equal(ipcPayload.active, false);
    assert.equal(ipcPayload.reason, 'disabled');
    assert.equal(ipcPayload.window, null);

    powerMonitor.emit('suspend');
    assert.equal(WindowAwarenessService.getLastPayload(), undefined);
    powerMonitor.emit('resume');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(providerCount, 2);
    assert.equal(nativeChanges, 2);
    assert.equal(WindowAwarenessService.isEnabled(), false);
    assert.equal(WindowAwarenessService.getLastPayload().reason, 'disabled');
    assert.equal(WindowAwarenessService.getNativePayload().window.ownerName, 'mstsc');
    WindowAwarenessService.setWindowAwarenessEnabled(true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(WindowAwarenessService.getLastPayload().window.ownerName, 'mstsc');
  } finally {
    WindowAwarenessService.setWindowAwarenessEnabled(true);
    WindowAwarenessService.stopActiveWindowAwareness();
    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
  }
});

test('WindowAwarenessService converts raw bounds to DIP once for both PresentationGuard and surface platform', async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
  const mixedDisplays = [
    {
      bounds: { x: 0, y: 0, width: 2560, height: 1440 },
      workArea: { x: 0, y: 0, width: 2560, height: 1392 },
      scaleFactor: 1.5,
    },
    {
      bounds: { x: 2560, y: 0, width: 1080, height: 1920 },
      workArea: { x: 2560, y: 0, width: 1080, height: 1872 },
      scaleFactor: 1,
    },
  ];
  const rawPhysicalBounds = { x: 3840, y: 0, width: 1080, height: 1920 };
  const dipConvertedBounds = { x: 2560, y: 0, width: 1080, height: 1920 };
  let conversionCalls = 0;

  try {
    WindowAwarenessService.init({
      windowManager: {
        mainWindow: {
          isDestroyed: () => false,
          webContents: { send: () => {} },
        },
      },
      trayManager: { refreshTrayMenu: () => {} },
      getActiveWindowDisplays: () => mixedDisplays,
      getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 3640, height: 1920 }),
      screenToDipRect: (rect) => {
        conversionCalls += 1;
        assert.deepEqual(rect, rawPhysicalBounds);
        return dipConvertedBounds;
      },
      createActiveWindowProvider: () => ({
        async getActiveWindowInfo() {
          return {
            active: true,
            sampledAt: Date.now(),
            source: 'active-window',
            window: {
              id: '42',
              title: 'Presentation Window',
              ownerName: 'POWERPNT',
              bounds: rawPhysicalBounds,
              isMinimized: false,
              isMaximized: false,
              isFullScreen: false,
            },
          };
        },
        dispose() {},
      }),
    });

    WindowAwarenessService.setWindowAwarenessEnabled(true);
    await new Promise((resolve) => setImmediate(resolve));

    const payload = WindowAwarenessService.getLastPayload();
    assert.equal(conversionCalls, 1);
    assert.deepEqual(payload.window.bounds, dipConvertedBounds);

    const guard = createPresentationGuard({
      platform: 'win32',
      getActiveWindowInfo: () => WindowAwarenessService.getLastPayload(),
      getDisplays: () => mixedDisplays,
    }, { mode: 'screensaver' });
    assert.deepEqual(guard.canInterrupt(), { canInterrupt: false, reason: 'presentation' });
    assert.equal(conversionCalls, 1);
  } finally {
    WindowAwarenessService.stopActiveWindowAwareness();
    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
  }
});

test('macOS retains disabled active window payload across suspend/resume without spawning native provider', () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
  const powerMonitor = new EventEmitter();
  let isDestroyed = false;
  let providerCount = 0;

  try {
    WindowAwarenessService.init({
      StoreManager: {
        getStore: () => ({
          has: (key) => key === 'windowAwarenessEnabled',
          get: () => false,
          set: () => {},
        }),
      },
      windowManager: {
        mainWindow: {
          isDestroyed: () => isDestroyed,
          webContents: { send: () => {} },
        },
      },
      trayManager: { refreshTrayMenu: () => {} },
      getActiveWindowDisplays: () => [],
      getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
      createActiveWindowProvider: () => {
        providerCount += 1;
        return createMockProvider();
      },
      powerMonitor,
    });

    assert.equal(WindowAwarenessService.isEnabled(), false);
    assert.equal(WindowAwarenessService.getLastPayload()?.reason, 'disabled');
    assert.equal(providerCount, 0);

    powerMonitor.emit('suspend');
    assert.equal(WindowAwarenessService.getLastPayload(), undefined);

    powerMonitor.emit('resume');
    assert.equal(WindowAwarenessService.getLastPayload()?.reason, 'disabled');
    assert.equal(providerCount, 0);

    const guard = createPresentationGuard({
      platform: 'darwin',
      getActiveWindowInfo: () => WindowAwarenessService.getLastPayload(),
    }, { mode: 'screensaver' });
    assert.deepEqual(guard.canInterrupt(), { canInterrupt: true, reason: null });

    powerMonitor.emit('suspend');
    assert.equal(WindowAwarenessService.getLastPayload(), undefined);
    isDestroyed = true;
    powerMonitor.emit('resume');
    assert.equal(WindowAwarenessService.getLastPayload(), undefined);
    assert.equal(providerCount, 0);
  } finally {
    WindowAwarenessService.stopActiveWindowAwareness();
    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
  }
});

test('WindowAwarenessService scales a secondary-display window platform by the main window scale factor', async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
  const mixedDisplays = [
    {
      bounds: { x: 0, y: 0, width: 2560, height: 1440 },
      workArea: { x: 0, y: 0, width: 2560, height: 1392 },
      scaleFactor: 1.5,
    },
    {
      bounds: { x: 2560, y: 0, width: 1080, height: 1920 },
      workArea: { x: 2560, y: 0, width: 1080, height: 1872 },
      scaleFactor: 1,
    },
  ];
  const activeDipBounds = { x: 2660, y: 100, width: 600, height: 500 };
  try {
    WindowAwarenessService.init({
      windowManager: { mainWindow: { isDestroyed: () => false, webContents: { send: () => {} } } },
      trayManager: { refreshTrayMenu: () => {} },
      getActiveWindowDisplays: () => mixedDisplays,
      getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 3640, height: 1920 }),
      getActiveWindowScaleFactor: () => 1.5,
      screenToDipRect: (rect) => rect,
      createActiveWindowProvider: () => ({
        async getActiveWindowInfo() {
          return {
            active: true,
            sampledAt: Date.now(),
            source: 'active-window',
            window: {
              id: '7',
              title: 'Notepad',
              ownerName: 'notepad',
              bounds: activeDipBounds,
              isMinimized: false,
              isMaximized: false,
              isFullScreen: false,
            },
          };
        },
        dispose() {},
      }),
    });

    WindowAwarenessService.setWindowAwarenessEnabled(true);
    await new Promise((resolve) => setImmediate(resolve));

    const payload = WindowAwarenessService.getLastPayload();
    assert.deepEqual(payload.window.bounds, activeDipBounds, 'PresentationGuard keeps pure DIP bounds');
    assert.ok(Math.abs(payload.platform.scaleRatio - 2 / 3) < 1e-9, `scaleRatio was ${payload.platform.scaleRatio}`);
    assert.ok(Math.abs(payload.platform.width - 400) < 1e-9, `width was ${payload.platform.width}`);
  } finally {
    WindowAwarenessService.stopActiveWindowAwareness();
    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
  }
});

test('WindowAwarenessService get-active-window-info does not restart sampler while suspended and awaits in-flight sample', async () => {
  const powerMonitor = new EventEmitter();
  const webContents = { isDestroyed: () => false, send: () => {} };
  let providerCount = 0;
  let sampleCalls = 0;
  const resolvers = [];

  WindowAwarenessService.init({
    windowManager: { mainWindow: { isDestroyed: () => false, webContents } },
    trayManager: { refreshTrayMenu: () => {} },
    getActiveWindowDisplays: () => [],
    getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
    createActiveWindowProvider: () => {
      providerCount += 1;
      return {
        getActiveWindowInfo() {
          sampleCalls += 1;
          return new Promise((resolve) => {
            resolvers.push(resolve);
          });
        },
        dispose() {},
      };
    },
    powerMonitor,
  });

  try {
    // 1. Startup concurrency: IPC reuses the in-flight initial sample instead of returning null.
    WindowAwarenessService.startActiveWindowAwareness();
    assert.equal(providerCount, 1);
    assert.equal(sampleCalls, 1);

    const ipcPromise = ipcHandlers['get-active-window-info']({ sender: webContents });
    assert.equal(sampleCalls, 1, 'IPC must reuse the in-flight initial sample');
    resolvers[0]({
      active: true,
      sampledAt: Date.now(),
      source: 'test',
      window: {
        id: '99',
        title: 'Startup',
        ownerName: 'Code',
        bounds: { x: 0, y: 0, width: 800, height: 600 },
        isMinimized: false,
        isMaximized: false,
        isFullScreen: false,
      },
    });
    const ipcResult = await ipcPromise;
    assert.equal(ipcResult.active, true);
    assert.equal(ipcResult.window.id, '99');

    // 2. Suspend guard: IPC must not restart sampling while suspended.
    powerMonitor.emit('suspend');
    assert.equal(WindowAwarenessService.getLastPayload(), undefined);

    const suspendedPayload = await ipcHandlers['get-active-window-info']({ sender: webContents });
    assert.equal(suspendedPayload.active, false);
    assert.equal(suspendedPayload.reason, 'suspended');
    assert.equal(suspendedPayload.window, null);
    assert.equal(suspendedPayload.platform, null);
    assert.equal(providerCount, 1, 'suspended IPC must not spawn a new provider');
    assert.equal(WindowAwarenessService.getLastPayload(), undefined);

    // 3. When disabled while suspended, return disabled without spawning.
    WindowAwarenessService.init({
      StoreManager: {
        getStore: () => ({
          has: (key) => key === 'windowAwarenessEnabled',
          get: () => false,
          set: () => {},
        }),
      },
      windowManager: { mainWindow: { isDestroyed: () => false, webContents } },
      trayManager: { refreshTrayMenu: () => {} },
      getActiveWindowDisplays: () => [],
      getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
      createActiveWindowProvider: () => {
        providerCount += 1;
        return createMockProvider();
      },
      powerMonitor,
    });
    powerMonitor.emit('suspend');
    const disabledSuspendedPayload = await ipcHandlers['get-active-window-info']({ sender: webContents });
    assert.equal(disabledSuspendedPayload.reason, 'disabled');
    assert.equal(providerCount, 1);

    // 4. Resume restores normal sampling when re-enabled.
    const resumeMonitor = new EventEmitter();
    WindowAwarenessService.init({
      windowManager: { mainWindow: { isDestroyed: () => false, webContents } },
      trayManager: { refreshTrayMenu: () => {} },
      getActiveWindowDisplays: () => [],
      getActiveWindowMainBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }),
      createActiveWindowProvider: () => {
        providerCount += 1;
        return createMockProvider();
      },
      powerMonitor: resumeMonitor,
    });
    resumeMonitor.emit('suspend');
    assert.equal((await ipcHandlers['get-active-window-info']({ sender: webContents })).reason, 'suspended');
    resumeMonitor.emit('resume');
    const resumedPayload = await ipcHandlers['get-active-window-info']({ sender: webContents });
    assert.equal(resumedPayload.active, true);
    assert.equal(providerCount, 2);
  } finally {
    WindowAwarenessService.stopActiveWindowAwareness();
  }
});
