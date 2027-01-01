const { app: electronApp, ipcMain: electronIpcMain } = require('electron');
const { LOCALE_KEY } = require('../constants');
const defaultStoreManager = require('./StoreManager');
const { isSenderAnyWindow, isSenderMainWindow } = require('./IpcSenderAuthorization');

let deps = {};
let currentLocale = 'zh'; // 当前语言（zh / en / ja），启动时从 store 加载或自动检测

function init(dependencies = {}) {
  deps = { ...dependencies };
  const ipc = deps.ipcMain || electronIpcMain;

  ipc.handle('get-locale', (event) => {
    const { windowManager } = deps;
    const allowedWindows = [
      windowManager?.mainWindow,
      windowManager?.statusWindow,
      windowManager?.pomodoroWindow,
      windowManager?.skinSelectorWindow,
      windowManager?.settingsWindow,
    ];
    return isSenderAnyWindow(event, allowedWindows) ? currentLocale : null;
  });
  ipc.handle('set-locale', async (event, lang) => {
    const { windowManager } = deps;
    if (!isSenderMainWindow(event, windowManager?.mainWindow)) return { success: false };
    return changeLocale(lang);
  });
}

async function changeLocale(lang) {
  const { windowManager, skinSelectorWindowModule, trayManager } = deps;
  if (!['zh', 'en', 'ja'].includes(lang)) return { success: false };
  const storeManager = deps.StoreManager || defaultStoreManager;
  try {
    await storeManager.initStore();
    const store = storeManager.getStore();
    if (!store || typeof store.set !== 'function') {
      console.error('Failed to persist locale: store is unavailable');
      return { success: false };
    }
    store.set(LOCALE_KEY, lang);
  } catch (error) {
    console.error('Failed to persist locale:', error);
    return { success: false };
  }
  currentLocale = lang;
  trayManager?.refreshTrayMenu?.();
  windowManager?.sendToWindow('main', 'locale-changed', lang);
  windowManager?.sendToWindow('status', 'locale-changed', lang);
  windowManager?.sendToWindow('pomodoro', 'locale-changed', lang);
  if (windowManager?.sendToWindow('skinSelector', 'locale-changed', lang)) {
    skinSelectorWindowModule?.sendSkinSelectorData?.({ resetSelection: false });
  }
  windowManager?.sendToWindow('settings', 'locale-changed', lang);
  deps.onLocaleChanged?.(lang);
  return { success: true, locale: lang };
}

/**
 * 根据 app.getLocale() 的返回值推断语言代码。
 * 规则：zh-Hans-* / zh-CN → 'zh'；zh-Hant-* / zh-TW / zh-HK → 'zh'；ja-* → 'ja'；其余 → 'en'
 * @returns {'zh'|'en'|'ja'}
 */
function detectLocale() {
  const appRef = deps.app || electronApp;
  const raw = (appRef?.getLocale?.() || '').toLowerCase();
  if (raw.startsWith('zh')) return 'zh';
  if (raw.startsWith('ja')) return 'ja';
  return 'en';
}

/**
 * 启动时从 store 加载持久化语言设置，若无则自动检测。要求调用方已 await 过
 * StoreManager.initStore()（AppLifecycle 的 whenReady 引导流程已保证这一点）。
 * @returns {'zh'|'en'|'ja'}
 */
function loadInitialLocale() {
  const storeManager = deps.StoreManager || defaultStoreManager;
  const store = storeManager.getStore();
  const storedLocale = store ? store.get(LOCALE_KEY) : null;
  currentLocale = ['zh', 'en', 'ja'].includes(storedLocale) ? storedLocale : detectLocale();
  return currentLocale;
}

module.exports = {
  init,
  changeLocale,
  detectLocale,
  loadInitialLocale,
  getCurrentLocale: () => currentLocale,
};
