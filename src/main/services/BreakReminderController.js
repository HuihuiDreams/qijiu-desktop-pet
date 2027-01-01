/**
 * src/main/services/BreakReminderController.js
 * 久坐提醒控制器：breakReminderService 生命周期、presentationGuard 接线、
 * powerMonitor（lock-screen/suspend/unlock-screen/resume）事件、
 * break-reminder-dismissed IPC，以及托盘菜单读取的开关/间隔状态。
 * init(deps) 模式，deps: { StoreManager, PetVisibilityService,
 * WindowAwarenessService, windowManager }。
 */
const { ipcMain } = require('electron');
const {
  createBreakReminderService,
  normalizeSettings: normalizeBreakReminderSettings,
} = require('../../../breakReminderService');
const { createPresentationGuard } = require('./PresentationGuard');
const { BREAK_REMINDER_STORE_KEY } = require('../constants');
const { isSenderMainWindow } = require('./IpcSenderAuthorization');

const BREAK_REMINDER_TRAY_INTERVALS = [30, 45, 60, 90, 120];
const REMINDER_LEASE_WATCHDOG_MS = 30000;

let deps = {};
let breakReminderService = null;
let breakReminderEnabled = true;
let breakReminderIntervalMinutes = 60;
let suspendTimestamp = 0; // Date.now() recorded at system suspend for sleep-decay calculation
let reminderLeaseWatchdog = null;

function clearReminderLeaseWatchdog() {
  if (reminderLeaseWatchdog) {
    clearTimeout(reminderLeaseWatchdog);
    reminderLeaseWatchdog = null;
  }
}

function releaseReminderLease() {
  clearReminderLeaseWatchdog();
  if (deps.interruptionCoordinator && typeof deps.interruptionCoordinator.release === 'function') {
    deps.interruptionCoordinator.release('break-reminder');
  }
}

function init(dependencies) {
  deps = dependencies;
  const { StoreManager, PetVisibilityService, WindowAwarenessService, windowManager } = deps;
  const { isPetCurrentlyHidden } = PetVisibilityService;
  const { powerMonitor, screen } = require('electron');

  ipcMain.on('break-reminder-dismissed', (event) => {
    if (!isSenderMainWindow(event, deps.windowManager.mainWindow)) return;
    releaseReminderLease();
    if (breakReminderService) breakReminderService.onDismissed();
  });

  // --- 久坐提醒服务初始化 ---
  const storedBreakSettings = StoreManager.getStore() ? StoreManager.getStore().get(BREAK_REMINDER_STORE_KEY) : null;
  const breakSettings = normalizeBreakReminderSettings(storedBreakSettings);
  breakReminderEnabled = breakSettings.enabled;
  breakReminderIntervalMinutes = breakSettings.intervalMinutes;

  const presentationGuard = createPresentationGuard(
    {
      platform: process.platform,
      getActiveWindowInfo: () => WindowAwarenessService.getLastPayload() || null,
      getDisplays: () => screen.getAllDisplays(),
    },
    { mode: 'break-reminder' }
  );

  breakReminderService = createBreakReminderService({
    powerMonitor,
    presentationGuard: {
      // Windows 全屏 RDP 期间主窗口被原生隐藏；关闭窗口感知行走时采样返回 disabled 不会推迟，
      // 这里按全屏推迟，避免提醒发往不可见窗口后 20 秒自动消失。
      canInterrupt: () => (deps.isFullscreenRdpSuppressed?.()
        ? { canInterrupt: false, reason: 'fullscreen-rdp' }
        : presentationGuard.canInterrupt()),
    },
    settings: breakSettings,
    onReminderDue: (payload) => {
      // 桌宠隐藏时不提示
      if (isPetCurrentlyHidden()) return false;
      if (!windowManager.mainWindow || windowManager.mainWindow.isDestroyed() || windowManager.mainWindow.webContents?.isDestroyed?.()) return false;
      if (deps.interruptionCoordinator && typeof deps.interruptionCoordinator.tryAcquire === 'function') {
        if (!deps.interruptionCoordinator.tryAcquire('break-reminder')) {
          return false;
        }
      }
      windowManager.mainWindow.webContents.send('break-reminder-triggered', payload);
      clearReminderLeaseWatchdog();
      reminderLeaseWatchdog = setTimeout(() => {
        reminderLeaseWatchdog = null;
        if (deps.interruptionCoordinator && typeof deps.interruptionCoordinator.release === 'function') {
          deps.interruptionCoordinator.release('break-reminder');
        }
        breakReminderService?.onDismissed?.();
      }, REMINDER_LEASE_WATCHDOG_MS);
      return true;
    },
  });

  // 支持的平台才启动服务
  if (process.platform === 'win32' || process.platform === 'darwin') {
    breakReminderService.start();
  }

  // 监听系统事件
  powerMonitor.on('lock-screen', () => {
    releaseReminderLease();
    if (breakReminderService) breakReminderService.onLockOrSuspend();
  });
  powerMonitor.on('suspend', () => {
    releaseReminderLease();
    if (breakReminderService) breakReminderService.onLockOrSuspend();
    // Record wall-clock time for system-resumed (sent on every platform) and ask the
    // renderer to save now. macOS usually freezes performance.now() during sleep, so this is
    // its main offline path; where the game-loop delta does jump (e.g. Windows Modern Standby),
    // OfflineReturnSystem dedupes the two paths (ADR-019).
    suspendTimestamp = Date.now();
    if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed() && !windowManager.mainWindow.webContents?.isDestroyed?.()) {
      windowManager.mainWindow.webContents.send('system-suspended');
    }
  });
  powerMonitor.on('unlock-screen', () => {
    if (breakReminderService) breakReminderService.onUnlockOrResume();
  });
  powerMonitor.on('resume', () => {
    if (breakReminderService) breakReminderService.onUnlockOrResume();
    // Calculate real wall-clock sleep duration and notify renderer
    const offlineMs = suspendTimestamp > 0 ? Math.max(0, Date.now() - suspendTimestamp) : 0;
    suspendTimestamp = 0;
    if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed() && !windowManager.mainWindow.webContents?.isDestroyed?.()) {
      windowManager.mainWindow.webContents.send('system-resumed', { offlineMs });
    }
  });
}

function updateBreakReminderSettings(patch = {}) {
  const currentSettings = breakReminderService?.getSettings?.() || {
    enabled: breakReminderEnabled,
    intervalMinutes: breakReminderIntervalMinutes,
    idleResetMinutes: 5,
  };

  const nextEnabled = typeof patch.enabled === 'boolean'
    ? patch.enabled
    : breakReminderEnabled;

  let nextInterval = breakReminderIntervalMinutes;
  if (patch.intervalMinutes !== undefined) {
    const parsed = Number(patch.intervalMinutes);
    if (!Number.isInteger(parsed) || !BREAK_REMINDER_TRAY_INTERVALS.includes(parsed)) {
      return {
        success: false,
        settings: {
          ...currentSettings,
          enabled: breakReminderEnabled,
          intervalMinutes: breakReminderIntervalMinutes,
        },
      };
    }
    nextInterval = parsed;
  }

  const nextSettings = {
    ...currentSettings,
    enabled: nextEnabled,
    intervalMinutes: nextInterval,
  };

  if (deps.StoreManager) {
    const store = deps.StoreManager.getStore?.();
    if (!store || typeof store.set !== 'function') {
      console.error('Failed to persist break reminder settings: store is unavailable');
      return {
        success: false,
        errorCode: 'INTERNAL_ERROR',
        settings: {
          ...currentSettings,
          enabled: breakReminderEnabled,
          intervalMinutes: breakReminderIntervalMinutes,
        },
      };
    }
    try {
      store.set(BREAK_REMINDER_STORE_KEY, nextSettings);
    } catch (error) {
      console.error('Failed to persist break reminder settings:', error);
      return {
        success: false,
        errorCode: 'INTERNAL_ERROR',
        settings: {
          ...currentSettings,
          enabled: breakReminderEnabled,
          intervalMinutes: breakReminderIntervalMinutes,
        },
      };
    }
  }

  breakReminderEnabled = nextEnabled;
  breakReminderIntervalMinutes = nextInterval;

  if (breakReminderService && typeof breakReminderService.updateSettings === 'function') {
    breakReminderService.updateSettings(nextSettings);
  }
  if (!nextEnabled) {
    releaseReminderLease();
  }

  deps.trayManager?.refreshTrayMenu?.();
  deps.onSettingsChanged?.();

  return { success: true, settings: nextSettings };
}

function stopBreakReminder() {
  releaseReminderLease();
  breakReminderService?.stop?.();
}

module.exports = {
  init,
  BREAK_REMINDER_TRAY_INTERVALS,
  getBreakReminderEnabled: () => breakReminderEnabled,
  getBreakReminderIntervalMinutes: () => breakReminderIntervalMinutes,
  getBreakReminderService: () => breakReminderService,
  updateBreakReminderSettings,
  stopBreakReminder,
};
