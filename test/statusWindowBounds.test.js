const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');

test('openStatusWindow clamps a hidden window back into the matched workArea before showing', () => {
  const statusWindowPath = require.resolve('../src/main/windows/StatusWindow');
  const windowManagerPath = require.resolve('../src/main/windows/WindowManager');
  const originalLoad = Module._load;
  const events = [];
  let visible = false;
  let bounds = { x: 2400, y: 120, width: 400, height: 460 };

  class FakeBrowserWindow {
    constructor(opts) {
      bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      this.webContents = {
        on() {},
        setWindowOpenHandler() {},
        send() {},
        isDestroyed: () => false,
      };
    }
    on() {}
    loadFile() {}
    isDestroyed() { return false; }
    isVisible() { return visible; }
    isMinimized() { return false; }
    getBounds() { return { ...bounds }; }
    setBounds(next) {
      events.push(['setBounds', next]);
      bounds = { ...next };
    }
    show() {
      events.push(['show', { ...bounds }]);
      visible = true;
    }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    moveTop() {}
    focus() {}
  }

  delete require.cache[statusWindowPath];
  Module._load = function loadMock(request, parent, isMain) {
    if (request === 'electron' && parent?.filename === statusWindowPath) {
      return {
        app: { focus() {} },
        BrowserWindow: FakeBrowserWindow,
        ipcMain: { handle() {}, on() {} },
        screen: {
          getCursorScreenPoint: () => ({ x: 100, y: 100 }),
          getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
          getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
        },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const windowManager = require(windowManagerPath);
    const statusWindow = require(statusWindowPath);
    statusWindow.init({ refreshTrayMenu: () => {}, keepPetWindowOnTop: () => {} });
    statusWindow.createStatusWindow();

    // Simulate display disconnect leaving hidden window off-screen
    visible = false;
    bounds = { x: 2400, y: 120, width: 400, height: 460 };
    events.length = 0;

    statusWindow.openStatusWindow();

    assert.equal(events[0][0], 'setBounds', 'must clamp bounds before show()');
    assert.deepEqual(events[0][1], { x: 1520, y: 120, width: 400, height: 460 });
    assert.equal(events[1][0], 'show');
    assert.deepEqual(events[1][1], { x: 1520, y: 120, width: 400, height: 460 });

    windowManager.statusWindow = null;
  } finally {
    Module._load = originalLoad;
    delete require.cache[statusWindowPath];
  }
});
