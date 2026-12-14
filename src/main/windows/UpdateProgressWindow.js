const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const windowManager = require('./WindowManager');
const { getInitialSubWindowBounds } = require('./subWindowBounds');

let deps = {};
// 页面加载期间发出的消息会因为监听器尚未注册而丢失，所以始终记录最新载荷，
// did-finish-load 时补发它，而不是窗口创建时的初始载荷。
let latestPayload = null;
// 页面加载完成前不显示窗口，避免首帧白闪；加载期间到达的显示请求只更新载荷。
let isUpdateProgressWindowLoaded = false;
let isOpeningUpdateProgressWindow = false;
// 与状态面板相同的层级：高于普通应用窗口，低于 screen-saver 级的宠物主窗。
const UPDATE_PROGRESS_ALWAYS_ON_TOP_LEVEL = 'pop-up-menu';

function keepPetAboveUpdateProgressWindow() {
  const win = windowManager.updateProgressWindow;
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

function init(dependencies) {
  deps = dependencies || {};
}

function getInitialUpdateProgressWindowBounds() {
  return getInitialSubWindowBounds(screen, 380, 172);
}

function revealUpdateProgressWindow(win) {
  // 不再是透明主窗的子窗口后，需要自己处理 macOS 跨 Space 显示与前台激活，
  // 否则在全屏应用的 Space 里从托盘检查更新时，进度窗可能出现在别的 Space 或被挡住。
  if (process.platform === 'darwin' && typeof app?.focus === 'function' && (typeof win.isFocused !== 'function' || !win.isFocused())) {
    app.focus({ steal: true });
  }
  isOpeningUpdateProgressWindow = true;
  try {
    win.show();
    win.focus();
  } finally {
    isOpeningUpdateProgressWindow = false;
  }
  keepPetAboveUpdateProgressWindow();
}

function sendUpdateProgressPayload(payload) {
  latestPayload = payload;
  if (!isUpdateProgressWindowLoaded) return;
  if (!windowManager.updateProgressWindow || windowManager.updateProgressWindow.isDestroyed() || windowManager.updateProgressWindow.webContents?.isDestroyed?.()) return;
  windowManager.updateProgressWindow.webContents.send('update-progress', payload);
}

function showUpdateProgressWindow(payload) {
  const normalizedPayload = {
    mode: payload.mode,
    title: payload.title,
    message: payload.message,
    percent: payload.percent ?? 0,
  };

  if (!windowManager.updateProgressWindow || windowManager.updateProgressWindow.isDestroyed()) {
    latestPayload = normalizedPayload;
    isUpdateProgressWindowLoaded = false;
    const updateProgressWindow = new BrowserWindow({
      ...getInitialUpdateProgressWindowBounds(),
      show: false,
      skipTaskbar: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      title: normalizedPayload.title,
      webPreferences: {
        preload: path.join(__dirname, '..', '..', '..', 'updateProgressPreload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    windowManager.updateProgressWindow = updateProgressWindow;
    updateProgressWindow.setMenuBarVisibility(false);
    updateProgressWindow.setAlwaysOnTop?.(true, UPDATE_PROGRESS_ALWAYS_ON_TOP_LEVEL);
    updateProgressWindow.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    updateProgressWindow.on('closed', () => {
      // close() 会立即清空引用；此时可能已有新窗口占用，只清理仍指向自己的引用
      if (windowManager.updateProgressWindow === updateProgressWindow) {
        windowManager.updateProgressWindow = null;
        isUpdateProgressWindowLoaded = false;
      }
    });
    updateProgressWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    updateProgressWindow.webContents.on('will-navigate', (event) => event.preventDefault());
    updateProgressWindow.webContents.on?.('input-event', (_event, input) => {
      if (process.platform === 'win32' && (input?.type === 'mouseDown' || input?.type === 'touchStart')) {
        keepPetAboveUpdateProgressWindow();
      }
    });
    const keepPetAboveWhenNotOpening = () => {
      if (!isOpeningUpdateProgressWindow) keepPetAboveUpdateProgressWindow();
    };
    updateProgressWindow.on('focus', keepPetAboveWhenNotOpening);
    updateProgressWindow.on('show', keepPetAboveWhenNotOpening);
    updateProgressWindow.on('restore', keepPetAboveWhenNotOpening);
    // macOS 上 moved 是 move 的别名，拖动时逐帧触发；macOS 由窗口层级保证顺序，只在 Windows 重申
    updateProgressWindow.on('moved', () => {
      if (process.platform === 'win32') keepPetAboveUpdateProgressWindow();
    });
    updateProgressWindow.loadFile(path.join(__dirname, '..', '..', '..', 'src', 'update-progress.html'));

    updateProgressWindow.webContents.once('did-finish-load', () => {
      if (!updateProgressWindow.isDestroyed() && windowManager.updateProgressWindow === updateProgressWindow) {
        isUpdateProgressWindowLoaded = true;
        if (latestPayload && !updateProgressWindow.webContents?.isDestroyed?.()) {
          updateProgressWindow.webContents.send('update-progress', latestPayload);
        }
        revealUpdateProgressWindow(updateProgressWindow);
      }
    });
    return;
  }

  windowManager.updateProgressWindow.setTitle(normalizedPayload.title);
  sendUpdateProgressPayload(normalizedPayload);
  // 仍在加载时由 did-finish-load 负责显示（例如 Windows 托盘检查时 checking-for-update 同步再次调用这里）。
  if (isUpdateProgressWindowLoaded) {
    revealUpdateProgressWindow(windowManager.updateProgressWindow);
  }
}

function setUpdateProgress(percent) {
  if (!windowManager.updateProgressWindow || windowManager.updateProgressWindow.isDestroyed()) return;
  sendUpdateProgressPayload({
    mode: 'downloading',
    title: deps.trayText('updateDownloadingTitle', 'Downloading Update'),
    message: deps.trayT('updateDownloadingMsg'),
    percent,
  });
}

function closeUpdateProgressWindow() {
  if (!windowManager.updateProgressWindow || windowManager.updateProgressWindow.isDestroyed()) return;
  windowManager.updateProgressWindow.close();
  windowManager.updateProgressWindow = null;
  latestPayload = null;
  isUpdateProgressWindowLoaded = false;
}

module.exports = {
  init,
  getInitialUpdateProgressWindowBounds,
  showUpdateProgressWindow,
  setUpdateProgress,
  closeUpdateProgressWindow,
};
