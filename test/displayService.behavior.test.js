const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');

const DISPLAY_SERVICE_PATH = require.resolve('../src/main/DisplayService');

function loadDisplayService({ platform = 'darwin', displays = [], primaryDisplay, cursorPoint = { x: 0, y: 0 }, mainBounds = { x: 0, y: 0, width: 1920, height: 1080 } } = {}) {
  const originalLoad = Module._load;
  const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');
  delete require.cache[DISPLAY_SERVICE_PATH];

  const ipcOnHandlers = {};
  const sentMessages = [];
  const boundsCalls = [];
  const minSizeCalls = [];
  const maxSizeCalls = [];
  let trayRefreshCalls = 0;
  let cancelScreensaverCalls = [];
  let activeBounds = { ...mainBounds };
  let activeDisplays = displays;
  let activePrimary = primaryDisplay || displays[0];
  let activeCursor = { ...cursorPoint };
  let mainDestroyed = false;
  let webContentsDestroyed = false;

  const mainWindow = {
    isDestroyed: () => mainDestroyed,
    getBounds: () => ({ ...activeBounds }),
    setBounds: (b) => {
      activeBounds = { ...b };
      boundsCalls.push({ ...b });
    },
    setMinimumSize: (w, h) => minSizeCalls.push([w, h]),
    setMaximumSize: (w, h) => maxSizeCalls.push([w, h]),
    webContents: {
      id: 101,
      isDestroyed: () => webContentsDestroyed,
      send: (channel, payload) => sentMessages.push({ channel, payload }),
    },
  };

  Object.defineProperty(process, 'platform', { ...originalPlatformDescriptor, value: platform });

  Module._load = function mockLoader(request, parent, isMain) {
    if (request === 'electron') {
      return {
        ipcMain: {
          on: (channel, handler) => { ipcOnHandlers[channel] = handler; },
        },
        screen: {
          getAllDisplays: () => activeDisplays,
          getPrimaryDisplay: () => activePrimary,
          getCursorScreenPoint: () => ({ ...activeCursor }),
          getDisplayNearestPoint: (pt) => activeDisplays.find((d) => (
            pt.x >= d.bounds.x && pt.x < d.bounds.x + d.bounds.width
            && pt.y >= d.bounds.y && pt.y < d.bounds.y + d.bounds.height
          )) || activePrimary,
        },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  const DisplayService = require(DISPLAY_SERVICE_PATH);
  DisplayService.init({
    windowManager: { mainWindow },
    trayManager: { refreshTrayMenu: () => { trayRefreshCalls += 1; } },
    cancelScreensaverSession: (reason) => cancelScreensaverCalls.push(reason),
  });

  const cleanup = () => {
    DisplayService.stopDragPoll();
    Module._load = originalLoad;
    Object.defineProperty(process, 'platform', originalPlatformDescriptor);
    delete require.cache[DISPLAY_SERVICE_PATH];
  };

  return {
    DisplayService,
    ipcOnHandlers,
    sentMessages,
    boundsCalls,
    minSizeCalls,
    maxSizeCalls,
    mainWindow,
    getTrayRefreshCalls: () => trayRefreshCalls,
    getCancelScreensaverCalls: () => cancelScreensaverCalls,
    setCursor: (pt) => { activeCursor = { ...pt }; },
    setDisplays: (next, primary) => {
      activeDisplays = next;
      if (primary) activePrimary = primary;
    },
    setMainDestroyed: (v) => { mainDestroyed = v; },
    setWebContentsDestroyed: (v) => { webContentsDestroyed = v; },
    cleanup,
  };
}

test('DisplayService getDesktopWindowBounds returns virtual bounds on win32 and active display bounds on darwin', (t) => {
  const display1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 };
  const display2 = { id: 2, bounds: { x: 1920, y: 0, width: 1280, height: 720 }, workArea: { x: 1920, y: 0, width: 1280, height: 720 }, scaleFactor: 1 };

  const winEnv = loadDisplayService({ platform: 'win32', displays: [display1, display2], primaryDisplay: display1 });
  try {
    assert.deepEqual(winEnv.DisplayService.getDesktopWindowBounds(), {
      x: 0,
      y: 0,
      width: 3200,
      height: 1080,
    });
  } finally {
    winEnv.cleanup();
  }

  const macEnv = loadDisplayService({ platform: 'darwin', displays: [display1, display2], primaryDisplay: display1 });
  try {
    assert.deepEqual(macEnv.DisplayService.getDesktopWindowBounds(), display1.bounds);
    macEnv.DisplayService.setCurrentPetDisplay(display2);
    assert.deepEqual(macEnv.DisplayService.getDesktopWindowBounds(), display2.bounds);
  } finally {
    macEnv.cleanup();
  }
});

test('DisplayService migrateWindowToDisplay validates live display by id, sends payloads cleanly, and skips destroyed webContents', () => {
  const staleDisplay2 = { id: 2, bounds: { x: 1920, y: 0, width: 1000, height: 600 }, workArea: { x: 1920, y: 0, width: 1000, height: 600 }, scaleFactor: 2 };
  const liveDisplay1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 25, width: 1920, height: 1055 }, scaleFactor: 2 };
  const liveDisplay2 = { id: 2, bounds: { x: 1920, y: 100, width: 2560, height: 1440 }, workArea: { x: 1920, y: 125, width: 2560, height: 1415 }, scaleFactor: 1 };

  const env = loadDisplayService({
    platform: 'darwin',
    displays: [liveDisplay1, liveDisplay2],
    primaryDisplay: liveDisplay1,
    mainBounds: liveDisplay1.bounds,
  });

  try {
    env.DisplayService.setCurrentPetDisplay(liveDisplay1);
    const offset = env.DisplayService.migrateWindowToDisplay(staleDisplay2);

    assert.deepEqual(offset, { x: -1920, y: -100 });
    assert.equal(env.DisplayService.getCurrentPetDisplay().id, 2);
    assert.deepEqual(env.boundsCalls.at(-1), liveDisplay2.bounds);
    assert.deepEqual(env.getCancelScreensaverCalls(), ['display-changed']);
    assert.equal(env.getTrayRefreshCalls(), 1);
    assert.deepEqual(
      env.sentMessages.map((m) => m.channel),
      ['window-migrated', 'screen-info'],
    );
    assert.deepEqual(env.sentMessages[0].payload.displayBounds, liveDisplay2.bounds);

    // No-op when migrating to current display again
    assert.equal(env.DisplayService.migrateWindowToDisplay(liveDisplay2), null);

    // Tolerates destroyed webContents when migrating back
    env.setWebContentsDestroyed(true);
    const backOffset = env.DisplayService.migrateWindowToDisplay(liveDisplay1);
    assert.deepEqual(backOffset, { x: 1920, y: 100 });
    assert.equal(env.sentMessages.length, 2, 'must not call webContents.send when destroyed');
    assert.equal(env.getTrayRefreshCalls(), 2);
  } finally {
    env.cleanup();
  }
});

test('DisplayService drag-poll lifecycle migrates across displays and IPC handlers authorize mainWindow sender', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });

  const display1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 };
  const display2 = { id: 2, bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, workArea: { x: 1920, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 };
  const env = loadDisplayService({
    platform: 'darwin',
    displays: [display1, display2],
    primaryDisplay: display1,
    cursorPoint: { x: 100, y: 100 },
    mainBounds: display1.bounds,
  });

  try {
    env.DisplayService.setCurrentPetDisplay(display1);
    const badEvent = { sender: { id: 999 } };
    const goodEvent = { sender: env.mainWindow.webContents };

    // Unauthorized sender must be ignored on all 3 IPC listeners
    env.ipcOnHandlers['request-window-migration'](badEvent, 'right');
    env.ipcOnHandlers['drag-started'](badEvent);
    env.setCursor({ x: 2100, y: 100 });
    t.mock.timers.tick(200);
    assert.equal(env.DisplayService.getCurrentPetDisplay().id, 1);

    // Authorized drag-started begins polling and migrates once cursor crosses to display2
    env.setCursor({ x: 100, y: 100 });
    env.ipcOnHandlers['drag-started'](goodEvent);
    env.setCursor({ x: 2100, y: 100 });
    t.mock.timers.tick(100);
    assert.equal(env.DisplayService.getCurrentPetDisplay().id, 2);

    // drag-ended stops polling
    env.ipcOnHandlers['drag-ended'](goodEvent);
    env.setCursor({ x: 100, y: 100 });
    t.mock.timers.tick(200);
    assert.equal(env.DisplayService.getCurrentPetDisplay().id, 2);

    // Authorized request-window-migration migrates left back to display1
    env.ipcOnHandlers['request-window-migration'](goodEvent, 'left');
    assert.equal(env.DisplayService.getCurrentPetDisplay().id, 1);
  } finally {
    env.cleanup();
  }
});

test('DisplayService getActiveWindowScaleFactor reads the display under the main window origin', () => {
  const primary = { id: 1, bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1392 }, scaleFactor: 1.5 };
  const secondary = { id: 2, bounds: { x: 2560, y: 0, width: 1080, height: 1920 }, workArea: { x: 2560, y: 0, width: 1080, height: 1872 }, scaleFactor: 1 };
  const env = loadDisplayService({
    platform: 'win32',
    displays: [primary, secondary],
    primaryDisplay: primary,
    mainBounds: { x: 0, y: 0, width: 3640, height: 1920 },
  });
  try {
    assert.equal(env.DisplayService.getActiveWindowScaleFactor(), 1.5);

    env.mainWindow.setBounds({ x: 2560, y: 0, width: 1080, height: 1920 });
    assert.equal(env.DisplayService.getActiveWindowScaleFactor(), 1);

    env.setDisplays([{ ...secondary, scaleFactor: Number.NaN }], { ...secondary, scaleFactor: Number.NaN });
    assert.equal(env.DisplayService.getActiveWindowScaleFactor(), 1, 'invalid scale factors fall back to 1');
  } finally {
    env.cleanup();
  }
});

function createMixedDpiDisplays() {
  const retina = { id: 1, bounds: { x: 0, y: 0, width: 1440, height: 900 }, workArea: { x: 0, y: 25, width: 1440, height: 800 }, scaleFactor: 2 };
  const external = { id: 2, bounds: { x: 1440, y: 0, width: 1920, height: 1080 }, workArea: { x: 1440, y: 0, width: 1920, height: 1000 }, scaleFactor: 1 };
  return { retina, external };
}

function lastScreenInfo(env) {
  return env.sentMessages.filter((m) => m.channel === 'screen-info').at(-1).payload;
}

test('DisplayService sendScreenInfo on darwin only computes walk areas and dock platforms for the current pet display', () => {
  const { retina, external } = createMixedDpiDisplays();
  const env = loadDisplayService({
    platform: 'darwin',
    displays: [retina, external],
    primaryDisplay: retina,
    mainBounds: retina.bounds,
  });

  try {
    env.DisplayService.setCurrentPetDisplay(retina);
    env.DisplayService.sendScreenInfo();
    let info = lastScreenInfo(env);
    assert.equal(info.walkAreas.length, 1);
    assert.deepEqual(info.walkAreas[0], { x: 0, y: 25, width: 1440, height: 800, scaleRatio: 1, isPrimary: true });
    assert.equal(info.taskbarPlatforms.length, 1);
    assert.equal(info.displays.length, 2, 'displays payload still lists every screen');
    assert.equal(info.adjacentDisplays.right, true);

    env.DisplayService.migrateWindowToDisplay(external);
    info = lastScreenInfo(env);
    assert.equal(info.walkAreas.length, 1);
    assert.deepEqual(info.walkAreas[0], { x: 0, y: 0, width: 1920, height: 1000, scaleRatio: 1 });
    assert.equal(info.taskbarPlatforms.length, 1);
    const platform = info.taskbarPlatforms[0];
    assert.ok(platform.x >= 0 && platform.x + platform.width <= 1920, 'dock platform stays inside the external display');
    assert.equal(info.adjacentDisplays.left, true);

    env.DisplayService.migrateWindowToDisplay(retina);
    info = lastScreenInfo(env);
    assert.equal(info.walkAreas.length, 1);
    assert.equal(info.taskbarPlatforms.length, 1);
    assert.equal(info.walkAreas[0].scaleRatio, 1);
  } finally {
    env.cleanup();
  }
});

test('DisplayService sendScreenInfo on win32 keeps walk areas and taskbar platforms for every display', () => {
  const { retina, external } = createMixedDpiDisplays();
  const env = loadDisplayService({
    platform: 'win32',
    displays: [retina, external],
    primaryDisplay: retina,
    mainBounds: { x: 0, y: 0, width: 3360, height: 1080 },
  });

  try {
    env.DisplayService.sendScreenInfo();
    const info = lastScreenInfo(env);
    assert.equal(info.walkAreas.length, 2);
    assert.equal(info.taskbarPlatforms.length, 2);
  } finally {
    env.cleanup();
  }
});
