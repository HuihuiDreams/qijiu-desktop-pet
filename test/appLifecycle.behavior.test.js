const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');

const LIFECYCLE_PATH = require.resolve('../src/main/AppLifecycle');

function createCallableModule(name, methods, calls) {
  return Object.fromEntries(methods.map((method) => [method, (...args) => {
    calls.push([`${name}.${method}`, ...args]);
    if (method === 'initStore') return Promise.resolve();
    if (method === 'syncAutoLaunchPreference') return Promise.resolve();
    if (method === 'getStore') return {};
    if (method === 'getWeatherSyncSettings') return { enabled: false, city: '' };
    if (method === 'getUpdateMenuState') return {};
    return undefined;
  }]));
}

function createHarness() {
  const calls = [];
  const appEvents = {};
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  const electron = {
    app: {
      commandLine: { appendSwitch: (...args) => calls.push(['app.appendSwitch', ...args]) },
      dock: { hide: () => calls.push(['app.dock.hide']) },
      on: (event, handler) => { appEvents[event] = handler; },
      whenReady: () => ready,
      setAppUserModelId: (id) => calls.push(['app.setAppUserModelId', id]),
      quit: () => calls.push(['app.quit']),
    },
    ipcMain: {},
    Menu: { setApplicationMenu: (menu) => calls.push(['Menu.setApplicationMenu', menu]) },
    dialog: {},
    protocol: { registerSchemesAsPrivileged: (schemes) => calls.push(['protocol.registerSchemes', schemes]) },
    session: {
      defaultSession: {
        setPermissionRequestHandler: (handler) => calls.push(['session.setPermissionRequestHandler', handler]),
        setPermissionCheckHandler: (handler) => calls.push(['session.setPermissionCheckHandler', handler]),
      },
    },
  };

  const services = {
    StoreManager: createCallableModule('StoreManager', ['initStore', 'getStore'], calls),
    AutoLaunchService: createCallableModule('AutoLaunchService', ['syncAutoLaunchPreference'], calls),
    SkinService: createCallableModule('SkinService', ['init', 'selectSkin', 'getCurrentSkinId', 'resolvePomodoroAsset', 'getSkinGalleryItems', 'restoreConfirmedSkinFromStore'], calls),
    LocaleService: createCallableModule('LocaleService', ['loadInitialLocale', 'getCurrentLocale', 'init'], calls),
    StorageIpc: createCallableModule('StorageIpc', ['init'], calls),
    DisplayService: createCallableModule('DisplayService', ['init', 'getActiveWindowDisplays', 'getActiveWindowMainBounds', 'getActiveWindowScaleFactor', 'getCurrentPetDisplay', 'migrateWindowToDisplay'], calls),
    WindowAwarenessService: createCallableModule('WindowAwarenessService', ['init', 'isEnabled', 'setWindowAwarenessEnabled'], calls),
    PetVisibilityService: createCallableModule('PetVisibilityService', ['init', 'hidePetForMeeting', 'showPetAfterMeeting', 'getIsPaused', 'getPomodoroPetHidden', 'setPaused', 'isPetCurrentlyHidden', 'showPetManually', 'hidePetManually'], calls),
    MeetingDetectorController: createCallableModule('MeetingDetectorController', ['init', 'stopMeetingDetector'], calls),
    PomodoroService: createCallableModule('PomodoroService', ['init', 'stopPomodoroTicker', 'getPomodoroSnapshot', 'sendPomodoroState', 'getPomodoroSystem', 'startPomodoroSession', 'stopPomodoroSession'], calls),
    WeatherSyncController: createCallableModule('WeatherSyncController', ['init', 'stopWeatherSync', 'getWeatherSyncSettings', 'getStoredWeatherSyncSettings', 'updateWeatherSyncSettings'], calls),
    BreakReminderController: createCallableModule('BreakReminderController', ['init', 'stopBreakReminder', 'getBreakReminderEnabled', 'getBreakReminderIntervalMinutes', 'getBreakReminderService'], calls),
    PetScaleService: createCallableModule('PetScaleService', ['init', 'getCommittedPercent', 'preview', 'confirm', 'flushPreview'], calls),
    SettingsService: createCallableModule('SettingsService', ['init', 'notifySettingsUpdated'], calls),
    statusWindowModule: createCallableModule('statusWindowModule', ['init'], calls),
    settingsWindowModule: createCallableModule('settingsWindowModule', ['init', 'openSettingsWindow', 'closeSettingsWindow'], calls),
    skinSelectorWindowModule: createCallableModule('skinSelectorWindowModule', ['init', 'openSkinSelectorWindow', 'sendSkinSelectorData'], calls),
    pomodoroWindowModule: createCallableModule('pomodoroWindowModule', ['init', 'openPomodoroWindow', 'isPomodoroAlwaysOnTop'], calls),
    updateProgressWindowModule: createCallableModule('updateProgressWindowModule', ['init', 'showUpdateProgressWindow', 'setUpdateProgress', 'closeUpdateProgressWindow'], calls),
    petWindowModule: createCallableModule('petWindowModule', ['init', 'createWindow', 'showExistingInstance', 'keepPetWindowOnTop', 'onActiveWindowChanged', 'isHiddenForFullscreenRdp', 'forgetFullscreenRdpRestore', 'isFullscreenRdpSuppressed'], calls),
    trayManager: createCallableModule('trayManager', ['init', 'createTray', 'destroyTray', 'refreshTrayMenu', 'trayT', 'trayText'], calls),
  };
  services.BreakReminderController.BREAK_REMINDER_TRAY_INTERVALS = [30, 60];
  services.windowManager = { mainWindow: {} };

  return { calls, appEvents, electron, services, resolveReady };
}

function loadFreshLifecycle(harness) {
  const originalLoad = Module._load;
  delete require.cache[LIFECYCLE_PATH];
  const { services } = harness;
  const modules = {
    '../../updateManager': {
      initUpdateManager: (...args) => harness.calls.push(['initUpdateManager', ...args]),
      checkForUpdatesFromTray: () => {},
      getUpdateMenuState: () => ({}),
    },
    '../../ipcContracts': { createIpcFailure: () => {}, createIpcSuccess: () => {} },
    '../../protectedAssetProtocol': { registerProtectedAssetProtocol: (...args) => harness.calls.push(['registerProtectedAssetProtocol', ...args]) },
    '../../src/data/i18n': { I18N: {} },
    './services/StoreManager': services.StoreManager,
    './services/AutoLaunchService': services.AutoLaunchService,
    './services/SkinService': services.SkinService,
    './services/LocaleService': services.LocaleService,
    './services/StorageIpc': services.StorageIpc,
    './DisplayService': services.DisplayService,
    './services/WindowAwarenessService': services.WindowAwarenessService,
    './services/PetVisibilityService': services.PetVisibilityService,
    './services/MeetingDetectorController': services.MeetingDetectorController,
    './services/PomodoroService': services.PomodoroService,
    './services/WeatherSyncController': services.WeatherSyncController,
    './services/BreakReminderController': services.BreakReminderController,
    './services/PetScaleService': services.PetScaleService,
    './services/SettingsService': services.SettingsService,
    './windows/WindowManager': services.windowManager,
    './windows/StatusWindow': services.statusWindowModule,
    './windows/SettingsWindow': services.settingsWindowModule,
    './windows/SkinSelectorWindow': services.skinSelectorWindowModule,
    './windows/PomodoroWindow': services.pomodoroWindowModule,
    './windows/UpdateProgressWindow': services.updateProgressWindowModule,
    './windows/PetWindow': services.petWindowModule,
    './TrayManager': services.trayManager,
    './constants': { LOCALE_KEY: 'locale', BREAK_REMINDER_STORE_KEY: 'breakReminderSettings' },
  };

  Module._load = function loadAppLifecycleDependency(request, parent, isMain) {
    if (parent?.filename === LIFECYCLE_PATH && request === 'electron') return harness.electron;
    if (parent?.filename === LIFECYCLE_PATH && modules[request]) return modules[request];
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    // eslint-disable-next-line global-require
    const AppLifecycle = require('../src/main/AppLifecycle');
    return {
      AppLifecycle,
      restore() {
        Module._load = originalLoad;
        delete require.cache[LIFECYCLE_PATH];
      },
    };
  } catch (error) {
    Module._load = originalLoad;
    throw error;
  }
}

function indexOfCall(calls, name) {
  return calls.findIndex(([callName]) => callName === name);
}

test('AppLifecycle initializes services before creating the pet window and tears down runtime services on quit', async () => {
  const harness = createHarness();
  const { AppLifecycle, restore } = loadFreshLifecycle(harness);
  try {
    AppLifecycle.init();
    assert.equal(typeof harness.appEvents['second-instance'], 'function');
    assert.equal(typeof harness.appEvents['before-quit'], 'function');
    assert.equal(typeof harness.appEvents['window-all-closed'], 'function');

    harness.resolveReady();
    await new Promise((resolve) => setImmediate(resolve));

    const createWindowIndex = indexOfCall(harness.calls, 'petWindowModule.createWindow');
    assert.ok(createWindowIndex >= 0);
    assert.ok(indexOfCall(harness.calls, 'StoreManager.initStore') < createWindowIndex);
    const restoreSkinIndex = indexOfCall(harness.calls, 'SkinService.restoreConfirmedSkinFromStore');
    assert.ok(restoreSkinIndex > indexOfCall(harness.calls, 'StoreManager.initStore'), 'saved skin must be restored after the store is ready');
    assert.ok(restoreSkinIndex < createWindowIndex, 'saved skin must be restored before the renderer can call save-data');
    assert.ok(indexOfCall(harness.calls, 'WeatherSyncController.init') < createWindowIndex);
    assert.ok(indexOfCall(harness.calls, 'PetVisibilityService.init') < createWindowIndex);
    assert.ok(indexOfCall(harness.calls, 'MeetingDetectorController.init') < createWindowIndex);
    assert.ok(indexOfCall(harness.calls, 'petWindowModule.init') < createWindowIndex);
    assert.ok(indexOfCall(harness.calls, 'settingsWindowModule.init') > createWindowIndex);
    assert.ok(indexOfCall(harness.calls, 'SettingsService.init') > createWindowIndex);
    assert.ok(indexOfCall(harness.calls, 'PetScaleService.init') > createWindowIndex);
    assert.ok(indexOfCall(harness.calls, 'trayManager.createTray') > createWindowIndex);

    const statusInitCall = harness.calls.find(([name]) => name === 'statusWindowModule.init');
    assert.equal(statusInitCall?.[1]?.keepPetWindowOnTop, harness.services.petWindowModule.keepPetWindowOnTop);
    assert.equal(statusInitCall?.[1]?.forgetFullscreenRdpRestore, harness.services.petWindowModule.forgetFullscreenRdpRestore);
    const breakReminderInitCall = harness.calls.find(([name]) => name === 'BreakReminderController.init');
    assert.equal(breakReminderInitCall?.[1]?.isFullscreenRdpSuppressed, harness.services.petWindowModule.isFullscreenRdpSuppressed);
    const trayInitCall = harness.calls.find(([name]) => name === 'trayManager.init');
    assert.equal(trayInitCall?.[1]?.isHiddenForFullscreenRdp, harness.services.petWindowModule.isHiddenForFullscreenRdp);
    const settingsInitCall = harness.calls.find(([name]) => name === 'settingsWindowModule.init');
    assert.equal(settingsInitCall?.[1]?.keepPetWindowOnTop, harness.services.petWindowModule.keepPetWindowOnTop);
    const pomodoroInitCall = harness.calls.find(([name]) => name === 'PomodoroService.init');
    assert.equal(pomodoroInitCall?.[1]?.getCurrentSkinId, harness.services.SkinService.getCurrentSkinId);
    assert.equal(pomodoroInitCall?.[1]?.resolvePomodoroAsset, harness.services.SkinService.resolvePomodoroAsset);
    assert.equal(pomodoroInitCall?.[1]?.enterPomodoroPetFocus, harness.services.PetVisibilityService.enterPomodoroPetFocus);
    assert.equal(pomodoroInitCall?.[1]?.restorePomodoroPetFocus, harness.services.PetVisibilityService.restorePomodoroPetFocus);
    assert.equal(typeof pomodoroInitCall?.[1]?.isPomodoroAlwaysOnTop, 'function');
    assert.equal(typeof pomodoroInitCall?.[1]?.refreshTrayMenu, 'function');
    assert.equal(typeof pomodoroInitCall?.[1]?.initStore, 'function');
    assert.equal(typeof pomodoroInitCall?.[1]?.getStore, 'function');
    assert.equal(pomodoroInitCall?.[1]?.windowManager, harness.services.windowManager);
    assert.ok(
      !harness.calls.some(([name, flag]) => name === 'app.appendSwitch' && flag === 'autoplay-policy'),
      'autoplay policy must be scoped to the pomodoro window, not set app-wide',
    );
    pomodoroInitCall[1].isPomodoroAlwaysOnTop();
    pomodoroInitCall[1].refreshTrayMenu();
    pomodoroInitCall[1].initStore();
    pomodoroInitCall[1].getStore();
    assert.notEqual(indexOfCall(harness.calls, 'pomodoroWindowModule.isPomodoroAlwaysOnTop'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'trayManager.refreshTrayMenu'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'StoreManager.initStore'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'StoreManager.getStore'), -1);
    // Without this getter the sampler falls back to unscaled DIP and mixed-DPI window platforms drift again.
    const windowAwarenessInitCall = harness.calls.find(([name]) => name === 'WindowAwarenessService.init');
    assert.equal(windowAwarenessInitCall?.[1]?.getActiveWindowScaleFactor, harness.services.DisplayService.getActiveWindowScaleFactor);
    assert.equal(windowAwarenessInitCall?.[1]?.getActiveWindowDisplays, harness.services.DisplayService.getActiveWindowDisplays);
    assert.equal(windowAwarenessInitCall?.[1]?.getActiveWindowMainBounds, harness.services.DisplayService.getActiveWindowMainBounds);

    harness.appEvents['second-instance']();
    harness.appEvents['before-quit']();
    harness.appEvents['window-all-closed']();

    assert.notEqual(indexOfCall(harness.calls, 'petWindowModule.showExistingInstance'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'MeetingDetectorController.stopMeetingDetector'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'PomodoroService.stopPomodoroTicker'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'app.quit'), -1);
  } finally {
    restore();
  }
});

test('AppLifecycle exposes 7 static initialization methods', () => {
  const harness = createHarness();
  const { AppLifecycle, restore } = loadFreshLifecycle(harness);
  try {
    assert.equal(typeof AppLifecycle.initPlatformSecurity, 'function');
    assert.equal(typeof AppLifecycle.initCoreServices, 'function');
    assert.equal(typeof AppLifecycle.initScreensaverSystem, 'function');
    assert.equal(typeof AppLifecycle.initFeatureServices, 'function');
    assert.equal(typeof AppLifecycle.initPetWindow, 'function');
    assert.equal(typeof AppLifecycle.initTray, 'function');
    assert.equal(typeof AppLifecycle.initSubWindowsAndIpc, 'function');
  } finally {
    restore();
  }
});

test('AppLifecycle forwards tray openSettingsWindow and openSkinSelector options to window modules', () => {
  const harness = createHarness();
  const { AppLifecycle, restore } = loadFreshLifecycle(harness);
  try {
    let trayInitConfig = null;
    harness.services.trayManager.init = (cfg) => { trayInitConfig = cfg; };
    AppLifecycle.initTray();
    assert.ok(trayInitConfig);
    assert.equal(typeof trayInitConfig.openSettingsWindow, 'function');
    assert.equal(typeof trayInitConfig.openSkinSelector, 'function');

    trayInitConfig.openSettingsWindow('companion');
    trayInitConfig.openSkinSelector();

    const settingsCall = harness.calls.find(([name]) => name === 'settingsWindowModule.openSettingsWindow');
    assert.ok(settingsCall, 'settingsWindowModule.openSettingsWindow must be called');
    assert.equal(settingsCall[1], 'companion');

    const skinCall = harness.calls.find(([name]) => name === 'skinSelectorWindowModule.openSkinSelectorWindow');
    assert.ok(skinCall, 'skinSelectorWindowModule.openSkinSelectorWindow must be called');
    assert.deepEqual(skinCall[1], { fromSettings: false }, 'tray skin selector must pass { fromSettings: false }');
  } finally {
    restore();
  }
});

test('AppLifecycle passes isFullscreenRdpSuppressed to StatusWindow and SettingsWindow', () => {
  const harness = createHarness();
  const { AppLifecycle, restore } = loadFreshLifecycle(harness);
  try {
    AppLifecycle.initSubWindowsAndIpc();
    const statusInit = harness.calls.find(([name]) => name === 'statusWindowModule.init')?.[1];
    const settingsInit = harness.calls.find(([name]) => name === 'settingsWindowModule.init')?.[1];

    assert.equal(statusInit?.isFullscreenRdpSuppressed, harness.services.petWindowModule.isFullscreenRdpSuppressed);
    assert.equal(settingsInit?.isFullscreenRdpSuppressed, harness.services.petWindowModule.isFullscreenRdpSuppressed);
  } finally {
    restore();
  }
});

test('AppLifecycle quits when whenReady initialization fails and tears down break reminder, weather sync, and tray on before-quit', async () => {
  const harness = createHarness();
  let rejectReady;
  harness.electron.app.whenReady = () => new Promise((_resolve, reject) => { rejectReady = reject; });
  const { AppLifecycle, restore } = loadFreshLifecycle(harness);
  const originalError = console.error;
  console.error = () => {};
  try {
    AppLifecycle.init();
    rejectReady(new Error('boot failure'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.notEqual(indexOfCall(harness.calls, 'app.quit'), -1, 'startup failure must call app.quit()');

    harness.appEvents['before-quit']();
    assert.notEqual(indexOfCall(harness.calls, 'BreakReminderController.stopBreakReminder'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'WeatherSyncController.stopWeatherSync'), -1);
    assert.notEqual(indexOfCall(harness.calls, 'trayManager.destroyTray'), -1);
  } finally {
    console.error = originalError;
    restore();
  }
});

test('AppLifecycle.initPlatformSecurity denies both permission requests and synchronous permission checks', () => {
  const harness = createHarness();
  const { AppLifecycle, restore } = loadFreshLifecycle(harness);
  try {
    AppLifecycle.initPlatformSecurity();

    const requestCall = harness.calls.find(([name]) => name === 'session.setPermissionRequestHandler');
    const checkCall = harness.calls.find(([name]) => name === 'session.setPermissionCheckHandler');
    assert.ok(requestCall, 'setPermissionRequestHandler must be registered');
    assert.ok(checkCall, 'setPermissionCheckHandler must be registered');

    let allowed = null;
    requestCall[1]({}, 'media', (result) => { allowed = result; });
    assert.equal(allowed, false);
    assert.equal(checkCall[1]({}, 'media', 'file://', {}), false);

    delete harness.electron.session.defaultSession.setPermissionCheckHandler;
    assert.doesNotThrow(() => AppLifecycle.initPlatformSecurity());
  } finally {
    restore();
  }
});


