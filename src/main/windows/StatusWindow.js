const { app, BrowserWindow, screen, ipcMain } = require('electron');
const path = require('path');
const { normalizeStatusWindowSize } = require('../../../ipcContracts');
const windowManager = require('./WindowManager');
const { clampBoundsToWorkArea, getInitialSubWindowBounds, isFiniteRect } = require('./subWindowBounds');
const { isSenderMainWindow, isSenderWindow } = require('../services/IpcSenderAuthorization');

const STATUS_WINDOW_ALWAYS_ON_TOP_LEVEL = 'pop-up-menu';
let deps = {};
let lastStatusWindowData = null;
let isOpeningStatusWindow = false;

function keepPetAboveStatusWindow() {
  const win = windowManager.statusWindow;
  if (
    typeof deps.isFullscreenRdpSuppressed === 'function'
    && deps.isFullscreenRdpSuppressed()
    && typeof win?.isFocused === 'function'
    && !win.isFocused()
  ) {
    return;
  }
  if (typeof deps.keepPetWindowOnTop === 'function') {
    deps.keepPetWindowOnTop();
  }
}

function init(dependencies = {}) {
  deps = dependencies || {};

  ipcMain.on('show-status-window', (event, data) => {
    if (!isSenderMainWindow(event, windowManager.mainWindow)) return;
    showStatusWindow(data);
  });

  ipcMain.on('hide-status-window', (event) => {
    if (!isSenderMainWindow(event, windowManager.mainWindow)) return;
    hideStatusWindow();
  });

  ipcMain.on('update-status-window', (event, data) => {
    if (!isSenderMainWindow(event, windowManager.mainWindow)) return;
    updateStatusWindow(data);
  });

  ipcMain.on('resize-status-window', (event, size) => {
    if (!isSenderWindow(event, windowManager.statusWindow)) return;
    resizeStatusWindow(size);
  });

  ipcMain.handle('status-close-window', (event) => {
    if (!isSenderWindow(event, windowManager.statusWindow)) return { success: false };
    closeStatusWindow();
    return { success: true };
  });
}

function sendStatusWindowData() {
  if (!windowManager.statusWindow || windowManager.statusWindow.isDestroyed() || windowManager.statusWindow.webContents?.isDestroyed?.() || !lastStatusWindowData) return;
  windowManager.statusWindow.webContents.send('status-window-data', lastStatusWindowData);
}

function showStatusWindow(data) {
  lastStatusWindowData = data;
  openStatusWindow();
  deps.refreshTrayMenu();
}

function updateStatusWindow(data) {
  lastStatusWindowData = data;
  sendStatusWindowData();
}

function hideStatusWindow() {
  if (windowManager.statusWindow && !windowManager.statusWindow.isDestroyed()) {
    // 全屏 RDP 期间面板已被临时隐藏；用户此时关闭面板，退出 RDP 后不应再恢复它
    deps.forgetFullscreenRdpRestore?.(windowManager.statusWindow);
    windowManager.statusWindow.hide();
    deps.refreshTrayMenu();
  }
  if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed() && !windowManager.mainWindow.webContents?.isDestroyed?.()) {
    windowManager.mainWindow.webContents.send('status-window-closed');
  }
}

function resizeStatusWindow(size) {
  const win = windowManager.statusWindow;
  if (!win || win.isDestroyed()) return;

  const requested = normalizeStatusWindowSize(size);
  const current = typeof win.getBounds === 'function' ? win.getBounds() : null;
  const workArea = isFiniteRect(current) && typeof screen?.getDisplayMatching === 'function'
    ? screen.getDisplayMatching(current)?.workArea
    : null;
  if (!isFiniteRect(workArea)) {
    win.setContentSize(requested.width, requested.height);
    return;
  }
  // 按内容测量的尺寸在小屏或高缩放屏上可能超出工作区（例如 1366×768 @175% 只有约 411 DIP 高），
  // 这里重新夹紧尺寸，并在越界时把窗口平移回工作区。
  const next = clampBoundsToWorkArea({ x: current.x, y: current.y, ...requested }, workArea);
  win.setContentSize(next.width, next.height);
  if (next.x !== current.x || next.y !== current.y) {
    win.setPosition(next.x, next.y);
  }
}

function getInitialStatusWindowBounds() {
  const width = 400;
  const height = 460;
  return getInitialSubWindowBounds(screen, width, height);
}

function createStatusWindow() {
  if (windowManager.statusWindow && !windowManager.statusWindow.isDestroyed()) return windowManager.statusWindow;

  const bounds = getInitialStatusWindowBounds();
  windowManager.statusWindow = new BrowserWindow({
    ...bounds,
    show: false,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, '..', '..', '..', 'statusPreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (typeof windowManager.statusWindow.setAlwaysOnTop === 'function') {
    windowManager.statusWindow.setAlwaysOnTop(true, STATUS_WINDOW_ALWAYS_ON_TOP_LEVEL);
  }
  if (typeof windowManager.statusWindow.setVisibleOnAllWorkspaces === 'function') {
    windowManager.statusWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  }
  windowManager.statusWindow.loadFile(path.join(__dirname, '..', '..', '..', 'src', 'status.html'));

  windowManager.statusWindow.webContents.on('did-finish-load', () => sendStatusWindowData());
  windowManager.statusWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  windowManager.statusWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  windowManager.statusWindow.webContents.on?.('input-event', (_event, input) => {
    if (process.platform === 'win32' && (input?.type === 'mouseDown' || input?.type === 'touchStart')) {
      keepPetAboveStatusWindow();
    }
  });
  const keepPetAboveWhenNotOpening = () => {
    if (!isOpeningStatusWindow) keepPetAboveStatusWindow();
  };
  windowManager.statusWindow.on('focus', keepPetAboveWhenNotOpening);
  windowManager.statusWindow.on('show', keepPetAboveWhenNotOpening);
  windowManager.statusWindow.on('restore', keepPetAboveWhenNotOpening);
  // macOS 上 moved 是 move 的别名，拖动时逐帧触发；macOS 由窗口层级保证顺序，只在 Windows 重申
  windowManager.statusWindow.on('moved', () => {
    if (process.platform === 'win32') keepPetAboveStatusWindow();
  });
  windowManager.statusWindow.on('closed', () => {
    windowManager.statusWindow = null;
    if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed() && !windowManager.mainWindow.webContents?.isDestroyed?.()) {
      windowManager.mainWindow.webContents.send('status-window-closed');
    }
    deps.refreshTrayMenu();
  });

  return windowManager.statusWindow;
}

function openStatusWindow() {
  const win = createStatusWindow();
  if (process.platform === 'darwin' && typeof app?.focus === 'function' && (typeof win.isFocused !== 'function' || !win.isFocused())) {
    app.focus({ steal: true });
  }
  // 先完成恢复、显示与聚焦再重申主窗置顶，避免全屏 RDP 抑制期间 show/restore 在 focus 之前隐藏状态窗。
  isOpeningStatusWindow = true;
  try {
    if (typeof win.isMinimized === 'function' && win.isMinimized()) {
      win.restore();
    }
    if (!win.isVisible()) {
      const current = typeof win.getBounds === 'function' ? win.getBounds() : null;
      const workArea = isFiniteRect(current) && typeof screen?.getDisplayMatching === 'function'
        ? screen.getDisplayMatching(current)?.workArea
        : null;
      if (isFiniteRect(workArea)) {
        const next = clampBoundsToWorkArea(current, workArea);
        const changed = next.x !== current.x
          || next.y !== current.y
          || next.width !== current.width
          || next.height !== current.height;
        if (changed) {
          if (typeof win.setBounds === 'function') {
            win.setBounds(next);
          } else {
            win.setContentSize?.(next.width, next.height);
            win.setPosition?.(next.x, next.y);
          }
        }
      }
      win.show();
    }
    if (typeof win.setAlwaysOnTop === 'function') {
      win.setAlwaysOnTop(true, STATUS_WINDOW_ALWAYS_ON_TOP_LEVEL);
    }
    if (typeof win.moveTop === 'function') {
      win.moveTop();
    }
    if (typeof win.focus === 'function') {
      win.focus();
    }
  } finally {
    isOpeningStatusWindow = false;
  }
  keepPetAboveStatusWindow();
  sendStatusWindowData();
  return win;
}

function closeStatusWindow() {
  if (windowManager.statusWindow && !windowManager.statusWindow.isDestroyed()) {
    windowManager.statusWindow.close();
  }
}

module.exports = {
  init,
  getInitialStatusWindowBounds,
  createStatusWindow,
  openStatusWindow,
  closeStatusWindow,
  showStatusWindow,
  updateStatusWindow,
  hideStatusWindow,
  resizeStatusWindow
};
