'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { WindowManager } = require('../src/main/windows/WindowManager');
const LOCALE_SERVICE_PATH = require.resolve('../src/main/services/LocaleService');
const { LOCALE_KEY } = require('../src/main/constants');

function createFakeIpcMain() {
  const handlers = new Map();
  return {
    handlers,
    handle(channel, handler) {
      handlers.set(channel, handler);
    },
    invoke(channel, event, ...args) {
      const handler = handlers.get(channel);
      if (!handler) throw new Error(`Missing handler for ${channel}`);
      return handler(event, ...args);
    },
  };
}

function createFakeWindow(id, { destroyed = false, webContentsDestroyed = false } = {}) {
  const sentMessages = [];
  return {
    id,
    sentMessages,
    isDestroyed: () => destroyed,
    webContents: {
      id,
      isDestroyed: () => webContentsDestroyed,
      send: (channel, ...args) => sentMessages.push({ channel, args }),
    },
  };
}

function createFakeStore(initialData = {}) {
  const data = new Map(Object.entries(initialData));
  return {
    data,
    get: (key) => data.get(key),
    set: (key, val) => data.set(key, val),
  };
}

function loadLocaleServiceFixture({ appLocale = 'zh-CN', initialStore = {} } = {}) {
  const ipcMain = createFakeIpcMain();
  const store = createFakeStore(initialStore);
  let initStoreCalls = 0;
  let trayRefreshes = 0;
  const skinSelectorCalls = [];
  const onLocaleChangedCalls = [];

  const mainWindow = createFakeWindow(1);
  const statusWindow = createFakeWindow(2);
  const pomodoroWindow = createFakeWindow(3);
  const skinSelectorWindow = createFakeWindow(4);
  const settingsWindow = createFakeWindow(5);
  const foreignWindow = createFakeWindow(99);

  const windowManager = new WindowManager();
  windowManager.mainWindow = mainWindow;
  windowManager.statusWindow = statusWindow;
  windowManager.pomodoroWindow = pomodoroWindow;
  windowManager.skinSelectorWindow = skinSelectorWindow;
  windowManager.settingsWindow = settingsWindow;

  delete require.cache[LOCALE_SERVICE_PATH];
  const LocaleService = require(LOCALE_SERVICE_PATH);

  LocaleService.init({
    ipcMain,
    app: { getLocale: () => appLocale },
    StoreManager: {
      initStore: async () => { initStoreCalls += 1; },
      getStore: () => store,
    },
    windowManager,
    trayManager: { refreshTrayMenu: () => { trayRefreshes += 1; } },
    skinSelectorWindowModule: {
      sendSkinSelectorData: (opts) => skinSelectorCalls.push(opts),
    },
    onLocaleChanged: (lang) => onLocaleChangedCalls.push(lang),
  });

  return {
    LocaleService,
    ipcMain,
    store,
    windowManager,
    windows: {
      mainWindow,
      statusWindow,
      pomodoroWindow,
      skinSelectorWindow,
      settingsWindow,
      foreignWindow,
    },
    getInitStoreCalls: () => initStoreCalls,
    getTrayRefreshes: () => trayRefreshes,
    skinSelectorCalls,
    onLocaleChangedCalls,
    cleanup() {
      delete require.cache[LOCALE_SERVICE_PATH];
    },
  };
}

test('LocaleService get-locale authorizes all five app windows and rejects foreign senders', () => {
  const fixture = loadLocaleServiceFixture({ initialStore: { [LOCALE_KEY]: 'en' } });
  try {
    fixture.LocaleService.loadInitialLocale();
    const { ipcMain, windows } = fixture;

    for (const win of [
      windows.mainWindow,
      windows.statusWindow,
      windows.pomodoroWindow,
      windows.skinSelectorWindow,
      windows.settingsWindow,
    ]) {
      assert.equal(ipcMain.invoke('get-locale', { sender: win.webContents }), 'en');
    }

    assert.equal(ipcMain.invoke('get-locale', { sender: windows.foreignWindow.webContents }), null);
  } finally {
    fixture.cleanup();
  }
});

test('LocaleService set-locale rejects unauthorized callers and unsupported locales without mutating state', async () => {
  const fixture = loadLocaleServiceFixture({ initialStore: { [LOCALE_KEY]: 'zh' } });
  try {
    fixture.LocaleService.loadInitialLocale();
    const { ipcMain, store, windows, LocaleService } = fixture;

    // Non-mainWindow sender is rejected
    assert.deepEqual(
      await ipcMain.invoke('set-locale', { sender: windows.settingsWindow.webContents }, 'en'),
      { success: false },
    );
    assert.deepEqual(
      await ipcMain.invoke('set-locale', { sender: windows.foreignWindow.webContents }, 'en'),
      { success: false },
    );

    // Unsupported locale from mainWindow is rejected
    assert.deepEqual(
      await ipcMain.invoke('set-locale', { sender: windows.mainWindow.webContents }, 'fr'),
      { success: false },
    );

    assert.equal(LocaleService.getCurrentLocale(), 'zh');
    assert.equal(store.get(LOCALE_KEY), 'zh');
    assert.equal(fixture.getTrayRefreshes(), 0);
    assert.equal(windows.mainWindow.sentMessages.length, 0);
  } finally {
    fixture.cleanup();
  }
});

test('LocaleService set-locale persists valid locale, broadcasts to live windows, skips destroyed ones, and triggers callbacks', async () => {
  const fixture = loadLocaleServiceFixture({ initialStore: { [LOCALE_KEY]: 'zh' } });
  try {
    const { ipcMain, store, windowManager, windows, LocaleService } = fixture;
    // Destroy statusWindow and pomodoroWindow webContents to verify safe skipping
    windowManager.statusWindow = createFakeWindow(2, { destroyed: true });
    windowManager.pomodoroWindow = createFakeWindow(3, { webContentsDestroyed: true });

    const res = await ipcMain.invoke('set-locale', { sender: windows.mainWindow.webContents }, 'ja');
    assert.deepEqual(res, { success: true, locale: 'ja' });
    assert.equal(LocaleService.getCurrentLocale(), 'ja');
    assert.equal(store.get(LOCALE_KEY), 'ja');
    assert.equal(fixture.getInitStoreCalls(), 1);
    assert.equal(fixture.getTrayRefreshes(), 1);
    assert.deepEqual(fixture.skinSelectorCalls, [{ resetSelection: false }]);
    assert.deepEqual(fixture.onLocaleChangedCalls, ['ja']);

    for (const liveWin of [windows.mainWindow, windows.skinSelectorWindow, windows.settingsWindow]) {
      assert.deepEqual(liveWin.sentMessages, [{ channel: 'locale-changed', args: ['ja'] }]);
    }
    assert.equal(windowManager.statusWindow.sentMessages.length, 0);
    assert.equal(windowManager.pomodoroWindow.sentMessages.length, 0);
  } finally {
    fixture.cleanup();
  }
});

test('LocaleService detectLocale and loadInitialLocale normalize OS locales and fall back safely', () => {
  const cases = [
    ['zh-CN', 'zh'],
    ['zh-TW', 'zh'],
    ['ja-JP', 'ja'],
    ['en-US', 'en'],
    ['fr-FR', 'en'],
    ['', 'en'],
  ];

  for (const [appLocale, expected] of cases) {
    const fixture = loadLocaleServiceFixture({ appLocale });
    try {
      assert.equal(fixture.LocaleService.detectLocale(), expected, `appLocale=${appLocale}`);
      assert.equal(fixture.LocaleService.loadInitialLocale(), expected);
      assert.equal(fixture.LocaleService.getCurrentLocale(), expected);
    } finally {
      fixture.cleanup();
    }
  }

  // Stored valid locale wins over OS detection; invalid stored locale falls back to detectLocale()
  const storedValid = loadLocaleServiceFixture({ appLocale: 'en-US', initialStore: { [LOCALE_KEY]: 'ja' } });
  try {
    assert.equal(storedValid.LocaleService.loadInitialLocale(), 'ja');
  } finally {
    storedValid.cleanup();
  }

  const storedInvalid = loadLocaleServiceFixture({ appLocale: 'zh-Hant-TW', initialStore: { [LOCALE_KEY]: 'de' } });
  try {
    assert.equal(storedInvalid.LocaleService.loadInitialLocale(), 'zh');
  } finally {
    storedInvalid.cleanup();
  }
});

test('LocaleService.changeLocale keeps previous locale and suppresses notifications when persistence fails', async () => {
  const fixture = loadLocaleServiceFixture({ initialStore: { [LOCALE_KEY]: 'zh' } });
  const origError = console.error;
  console.error = () => {};

  try {
    fixture.LocaleService.loadInitialLocale();
    const { ipcMain, store, windows, LocaleService } = fixture;
    const origSet = store.set;
    store.set = () => { throw new Error('disk full'); };

    const setRes = await ipcMain.invoke('set-locale', { sender: windows.mainWindow.webContents }, 'en');
    assert.deepEqual(setRes, { success: false });
    assert.equal(LocaleService.getCurrentLocale(), 'zh');
    assert.equal(store.get(LOCALE_KEY), 'zh');
    assert.equal(fixture.getTrayRefreshes(), 0);
    assert.deepEqual(fixture.skinSelectorCalls, []);
    assert.deepEqual(fixture.onLocaleChangedCalls, []);
    for (const win of [windows.mainWindow, windows.statusWindow, windows.pomodoroWindow, windows.skinSelectorWindow, windows.settingsWindow]) {
      assert.equal(win.sentMessages.length, 0);
    }

    // initStore rejection also keeps state intact
    store.set = origSet;
    LocaleService.init({
      ipcMain,
      app: { getLocale: () => 'zh-CN' },
      StoreManager: {
        initStore: async () => { throw new Error('store init failed'); },
        getStore: () => store,
      },
      windowManager: fixture.windowManager,
      trayManager: { refreshTrayMenu: () => { throw new Error('must not refresh tray'); } },
      skinSelectorWindowModule: { sendSkinSelectorData: () => { throw new Error('must not notify selector'); } },
      onLocaleChanged: () => { throw new Error('must not invoke onLocaleChanged'); },
    });
    assert.deepEqual(await LocaleService.changeLocale('ja'), { success: false });
    assert.equal(LocaleService.getCurrentLocale(), 'zh');
    assert.equal(store.get(LOCALE_KEY), 'zh');

    // Retry succeeds after store recovers
    LocaleService.init({
      ipcMain,
      app: { getLocale: () => 'zh-CN' },
      StoreManager: {
        initStore: async () => {},
        getStore: () => store,
      },
      windowManager: fixture.windowManager,
      trayManager: { refreshTrayMenu: () => {} },
      skinSelectorWindowModule: { sendSkinSelectorData: (opts) => fixture.skinSelectorCalls.push(opts) },
      onLocaleChanged: (lang) => fixture.onLocaleChangedCalls.push(lang),
    });
    const okRes = await LocaleService.changeLocale('ja');
    assert.deepEqual(okRes, { success: true, locale: 'ja' });
    assert.equal(LocaleService.getCurrentLocale(), 'ja');
    assert.equal(store.get(LOCALE_KEY), 'ja');
    assert.deepEqual(fixture.skinSelectorCalls, [{ resetSelection: false }]);
    assert.deepEqual(fixture.onLocaleChangedCalls, ['ja']);
  } finally {
    console.error = origError;
    fixture.cleanup();
  }
});

test('LocaleService.changeLocale rejects unavailable or non-writable store with zero side effects', async () => {
  const origError = console.error;
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);

  try {
    for (const badStore of [null, {}]) {
      const fixture = loadLocaleServiceFixture({ initialStore: { [LOCALE_KEY]: 'zh' } });
      try {
        fixture.LocaleService.loadInitialLocale();
        const { ipcMain, windowManager, windows, LocaleService } = fixture;
        let trayRefreshes = 0;
        const selectorCalls = [];
        const localeCallbacks = [];

        LocaleService.init({
          ipcMain,
          app: { getLocale: () => 'zh-CN' },
          StoreManager: {
            initStore: async () => {},
            getStore: () => badStore,
          },
          windowManager,
          trayManager: { refreshTrayMenu: () => { trayRefreshes += 1; } },
          skinSelectorWindowModule: { sendSkinSelectorData: (opts) => selectorCalls.push(opts) },
          onLocaleChanged: (lang) => localeCallbacks.push(lang),
        });

        const res = await LocaleService.changeLocale('en');
        assert.deepEqual(res, { success: false });
        assert.equal(LocaleService.getCurrentLocale(), 'zh');
        assert.equal(trayRefreshes, 0);
        assert.deepEqual(selectorCalls, []);
        assert.deepEqual(localeCallbacks, []);
        for (const win of [windows.mainWindow, windows.statusWindow, windows.pomodoroWindow, windows.skinSelectorWindow, windows.settingsWindow]) {
          assert.equal(win.sentMessages.length, 0);
        }
      } finally {
        fixture.cleanup();
      }
    }
  } finally {
    console.error = origError;
  }
  assert.equal(loggedErrors.length, 2);
});
