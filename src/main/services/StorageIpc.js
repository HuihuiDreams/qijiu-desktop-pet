const { ipcMain: electronIpcMain } = require('electron');
const defaultStoreManager = require('./StoreManager');
const defaultAutoLaunchService = require('./AutoLaunchService');
const { LOCALE_KEY, BREAK_REMINDER_STORE_KEY, POMODORO_LAST_MINUTES_KEY } = require('../constants');
const { isSenderMainWindow } = require('./IpcSenderAuthorization');

// 允许渲染进程通过 load-data IPC 读取的合法 Key 列表 (安全白名单)；save-data 写入只接受下方 ALLOWED_SAVE_STORE_KEYS（仅 petState）。
// 注意：screensaverSettings (SCREENSAVER_STORE_KEY) 与 weatherSyncSettings 由主进程控制器
// (ScreensaverController / WeatherSyncController) 独占托管并通过 StoreManager 直接操作，
// 遵循最小权限原则，故意不对渲染进程暴露直接读写能力，切勿在此随意添加。
const ALLOWED_STORE_KEYS = [
  'autoLaunch',
  'petState',
  LOCALE_KEY,
  BREAK_REMINDER_STORE_KEY,
  POMODORO_LAST_MINUTES_KEY,
];

// 写入白名单进一步收窄为仅 petState，其余配置项均由主进程专用服务写入
const ALLOWED_SAVE_STORE_KEYS = ['petState'];

function init({
  windowManager,
  getConfirmedSkinId,
  ipcMain,
  StoreManager,
  AutoLaunchService,
} = {}) {
  const ipc = ipcMain || electronIpcMain;
  const storeManager = StoreManager || defaultStoreManager;
  const autoLaunchService = AutoLaunchService || defaultAutoLaunchService;
  let petStateLoadFailed = false;

  ipc.handle('save-data', async (event, key, value) => {
    if (!isSenderMainWindow(event, windowManager?.mainWindow)) return false;
    if (!ALLOWED_SAVE_STORE_KEYS.includes(key)) {
      console.warn(`[Security] 拦截到非法的数据保存请求: ${key}`);
      return false;
    }
    if (key === 'petState' && petStateLoadFailed) {
      console.warn('[StorageIpc] 跳过 petState 写入：此前读取 petState 失败，避免覆盖现有存档');
      return false;
    }
    try {
      await storeManager.initStore();
      const store = storeManager.getStore();
      if (!store) return false;
      if (key === 'petState') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
        const confirmedSkinId = typeof getConfirmedSkinId === 'function'
          ? getConfirmedSkinId()
          : value.skinId;
        if (confirmedSkinId !== undefined) {
          value = {
            ...value,
            skinId: confirmedSkinId,
          };
        }
      }
      store.set(key, value);
      return true;
    } catch (error) {
      console.error('Save failed:', error);
      return false;
    }
  });

  ipc.handle('load-data', async (event, key) => {
    if (!isSenderMainWindow(event, windowManager?.mainWindow)) return null;
    if (!ALLOWED_STORE_KEYS.includes(key)) {
      console.warn(`[Security] 拦截到非法的数据读取请求: ${key}`);
      return null;
    }
    try {
      await storeManager.initStore();
      const store = storeManager.getStore();
      if (!store) {
        if (key === 'petState') petStateLoadFailed = true;
        return null;
      }
      const value = store.get(key);
      if (key === 'petState') petStateLoadFailed = false;
      return value;
    } catch (error) {
      if (key === 'petState') petStateLoadFailed = true;
      console.error('Load failed:', error);
      return null;
    }
  });

  ipc.handle('set-auto-launch', async (event, enabled) => {
    if (!isSenderMainWindow(event, windowManager?.mainWindow)) {
      return { success: false, preference: false, loginItem: { openAtLogin: false } };
    }
    return autoLaunchService.setAutoLaunchPreference(enabled);
  });

  ipc.handle('get-auto-launch', async (event) => {
    if (!isSenderMainWindow(event, windowManager?.mainWindow)) {
      return { success: false, preference: false, loginItem: { openAtLogin: false } };
    }
    return autoLaunchService.getAutoLaunchPreference();
  });
}

module.exports = {
  init,
  ALLOWED_STORE_KEYS,
  ALLOWED_SAVE_STORE_KEYS,
};
