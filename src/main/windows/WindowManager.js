/**
 * src/main/windows/WindowManager.js
 * 负责集中管理应用内所有的 BrowserWindow 实例
 */
class WindowManager {
  constructor() {
    this.windows = {
      main: null,
      status: null,
      skinSelector: null,
      pomodoro: null,
      updateProgress: null,
      settings: null
    };
  }

  // --- Getters & Setters ---

  get mainWindow() { return this.windows.main; }
  set mainWindow(val) { this.windows.main = val; }

  get statusWindow() { return this.windows.status; }
  set statusWindow(val) { this.windows.status = val; }

  get skinSelectorWindow() { return this.windows.skinSelector; }
  set skinSelectorWindow(val) { this.windows.skinSelector = val; }

  get pomodoroWindow() { return this.windows.pomodoro; }
  set pomodoroWindow(val) { this.windows.pomodoro = val; }

  get updateProgressWindow() { return this.windows.updateProgress; }
  set updateProgressWindow(val) { this.windows.updateProgress = val; }

  get settingsWindow() { return this.windows.settings; }
  set settingsWindow(val) { this.windows.settings = val; }

  // --- Safe Window Helpers ---

  resolveWindow(windowOrKey) {
    if (typeof windowOrKey === 'string') {
      return Object.hasOwn(this.windows, windowOrKey) ? this.windows[windowOrKey] : null;
    }
    return windowOrKey || null;
  }

  isWindowAlive(windowOrKey) {
    const win = this.resolveWindow(windowOrKey);
    if (!win) return false;
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false;
    const wc = win.webContents;
    if (!wc) return false;
    if (typeof wc.isDestroyed === 'function' && wc.isDestroyed()) return false;
    return true;
  }

  sendToWindow(windowOrKey, channel, ...args) {
    const win = this.resolveWindow(windowOrKey);
    if (!this.isWindowAlive(win) || typeof win.webContents.send !== 'function') {
      return false;
    }
    win.webContents.send(channel, ...args);
    return true;
  }
}

const defaultWindowManager = new WindowManager();
defaultWindowManager.WindowManager = WindowManager;
module.exports = defaultWindowManager;
