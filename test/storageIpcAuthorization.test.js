const assert = require('node:assert/strict');
const test = require('node:test');
const { setupElectronMock } = require('./helpers/mockElectron');

function createIpcMain() {
  const handlers = new Map();
  return {
    handlers,
    handle(channel, handler) {
      handlers.set(channel, handler);
    },
  };
}

test('StorageIpc only allows the live main window to read or mutate settings', async () => {
  const ipcMain = createIpcMain();
  const mainSender = { isDestroyed: () => false };
  const windowManager = {
    mainWindow: {
      isDestroyed: () => false,
      webContents: mainSender,
    },
  };
  const storedValues = new Map();

  const StoreManager = require('../src/main/services/StoreManager');
  const AutoLaunchService = require('../src/main/services/AutoLaunchService');
  const originals = {
    initStore: StoreManager.initStore,
    getStore: StoreManager.getStore,
    setAutoLaunchPreference: AutoLaunchService.setAutoLaunchPreference,
    getAutoLaunchPreference: AutoLaunchService.getAutoLaunchPreference,
  };

  StoreManager.initStore = async () => {};
  StoreManager.getStore = () => ({
    get: (key) => storedValues.get(key),
    set: (key, value) => storedValues.set(key, value),
  });
  AutoLaunchService.setAutoLaunchPreference = async (enabled) => ({ success: true, preference: enabled });
  AutoLaunchService.getAutoLaunchPreference = async () => ({ success: true, preference: true });

  const modulePath = require.resolve('../src/main/services/StorageIpc');
  delete require.cache[modulePath];
  const restoreElectron = setupElectronMock({ ipcMain });

  try {
    const StorageIpc = require(modulePath);
    restoreElectron();
    StorageIpc.init({ windowManager });

    const foreignEvent = { sender: { isDestroyed: () => false } };
    const mainEvent = { sender: mainSender };

    assert.equal(await ipcMain.handlers.get('save-data')(foreignEvent, 'petState', { compromised: true }), false);
    assert.equal(storedValues.has('petState'), false);
    assert.equal(await ipcMain.handlers.get('load-data')(foreignEvent, 'petState'), null);
    assert.deepEqual(await ipcMain.handlers.get('set-auto-launch')(foreignEvent, true), {
      success: false,
      preference: false,
      loginItem: { openAtLogin: false },
    });
    assert.deepEqual(await ipcMain.handlers.get('get-auto-launch')(foreignEvent), {
      success: false,
      preference: false,
      loginItem: { openAtLogin: false },
    });

    assert.equal(await ipcMain.handlers.get('save-data')(mainEvent, 'petState', { safe: true }), true);
    assert.deepEqual(await ipcMain.handlers.get('load-data')(mainEvent, 'petState'), { safe: true });

    // Test confirmedSkinId enforcement
    delete require.cache[modulePath];
    const restoreElectronAgain = setupElectronMock({ ipcMain });
    const StorageIpcWithConfirmed = require(modulePath);
    restoreElectronAgain();
    StorageIpcWithConfirmed.init({
      windowManager,
      getConfirmedSkinId: () => 'default',
    });
    assert.equal(
      await ipcMain.handlers.get('save-data')(mainEvent, 'petState', { skinId: 'unconfirmed_preview', safe: true }),
      true
    );
    assert.equal(storedValues.get('petState').skinId, 'default', 'petState skinId must be clamped to confirmed skin');
  } finally {
    restoreElectron();
    StoreManager.initStore = originals.initStore;
    StoreManager.getStore = originals.getStore;
    AutoLaunchService.setAutoLaunchPreference = originals.setAutoLaunchPreference;
    AutoLaunchService.getAutoLaunchPreference = originals.getAutoLaunchPreference;
    delete require.cache[modulePath];
  }
});

test('startup skin restore keeps the saved skin when save-data arrives before the renderer applies it', async () => {
  const ipcMain = createIpcMain();
  const mainSender = { isDestroyed: () => false };
  const windowManager = {
    mainWindow: {
      isDestroyed: () => false,
      webContents: mainSender,
    },
  };
  const storedValues = new Map();
  const store = {
    get: (key) => storedValues.get(key),
    set: (key, value) => storedValues.set(key, value),
  };

  const StoreManager = require('../src/main/services/StoreManager');
  const originals = { initStore: StoreManager.initStore, getStore: StoreManager.getStore };
  StoreManager.initStore = async () => {};
  StoreManager.getStore = () => store;

  const storageIpcPath = require.resolve('../src/main/services/StorageIpc');
  const skinServicePath = require.resolve('../src/main/services/SkinService');
  delete require.cache[storageIpcPath];
  delete require.cache[skinServicePath];
  const restoreElectron = setupElectronMock({ ipcMain, app: { getAppPath: () => __dirname } });
  let savedSkinId;
  let SkinService;

  try {
    const StorageIpc = require(storageIpcPath);
    SkinService = require(skinServicePath);
    restoreElectron();

    // 不同分支可用的皮肤不同（CP 分支只有 default），所以取扫描到的第一个非默认皮肤；
    // 没有时借用 QA 额外皮肤入口（仅部分分支提供）。
    SkinService.setQaExtraSkinId?.('qa-restored-skin');
    savedSkinId = SkinService.scanAvailableSkins(true).find((id) => id !== 'default');
    assert.ok(savedSkinId, 'a non-default skin must be available to exercise the restore');
    storedValues.set('petState', { skinId: savedSkinId, hunger: 80 });

    SkinService.restoreConfirmedSkinFromStore(store);
    StorageIpc.init({ windowManager, getConfirmedSkinId: SkinService.getConfirmedSkinId });

    // 离线结算触发的首次保存：渲染进程的 SkinManager 此时仍是 default。
    const saved = await ipcMain.handlers.get('save-data')(
      { sender: mainSender },
      'petState',
      { skinId: 'default', hunger: 40 },
    );

    assert.equal(saved, true);
    assert.equal(storedValues.get('petState').skinId, savedSkinId, 'saved skin must survive the first save before applySkinById');
    assert.equal(storedValues.get('petState').hunger, 40, 'other petState fields must still be saved');
  } finally {
    SkinService?.setQaExtraSkinId?.(null);
    restoreElectron();
    StoreManager.initStore = originals.initStore;
    StoreManager.getStore = originals.getStore;
    delete require.cache[storageIpcPath];
    delete require.cache[skinServicePath];
  }
});

test('StorageIpc rejects non-plain-object petState payloads without writing to store', async () => {
  const ipcMain = createIpcMain();
  const mainSender = { isDestroyed: () => false };
  const windowManager = {
    mainWindow: {
      isDestroyed: () => false,
      webContents: mainSender,
    },
  };
  const existingState = { skinId: 'default', hunger: 75 };
  const storedValues = new Map([['petState', existingState]]);
  let storeSetCalls = 0;

  const StoreManager = require('../src/main/services/StoreManager');
  const originals = { initStore: StoreManager.initStore, getStore: StoreManager.getStore };
  StoreManager.initStore = async () => {};
  StoreManager.getStore = () => ({
    get: (key) => storedValues.get(key),
    set: (key, value) => {
      storeSetCalls += 1;
      storedValues.set(key, value);
    },
  });

  const modulePath = require.resolve('../src/main/services/StorageIpc');
  delete require.cache[modulePath];
  const restoreElectron = setupElectronMock({ ipcMain });

  try {
    const StorageIpc = require(modulePath);
    restoreElectron();
    StorageIpc.init({ windowManager });

    const saveData = ipcMain.handlers.get('save-data');
    const mainEvent = { sender: mainSender };

    for (const invalidPayload of [null, undefined, 'corrupted', 42, true, []]) {
      const result = await saveData(mainEvent, 'petState', invalidPayload);
      assert.equal(result, false, `save-data must reject invalid petState payload: ${JSON.stringify(invalidPayload)}`);
    }

    assert.equal(storeSetCalls, 0, 'invalid petState payloads must not write to store');
    assert.deepEqual(storedValues.get('petState'), existingState);

    // Narrowed save-data write allowlist: settings keys remain readable via load-data but cannot be written via save-data
    storedValues.set('locale', 'zh');
    assert.equal(await ipcMain.handlers.get('load-data')(mainEvent, 'locale'), 'zh');
    for (const readOnlyKey of ['locale', 'autoLaunch', 'breakReminderSettings', 'lastPomodoroMinutes']) {
      assert.equal(await saveData(mainEvent, readOnlyKey, 'tampered'), false);
    }
    assert.equal(storedValues.get('locale'), 'zh');
  } finally {
    restoreElectron();
    StoreManager.initStore = originals.initStore;
    StoreManager.getStore = originals.getStore;
    delete require.cache[modulePath];
  }
});

test('StorageIpc works purely via injected deps without Electron or singleton mocks', async () => {
  const ipcMain = createIpcMain();
  const mainSender = { isDestroyed: () => false };
  const foreignSender = { isDestroyed: () => false };
  const windowManager = {
    mainWindow: {
      isDestroyed: () => false,
      webContents: mainSender,
    },
  };
  const storedValues = new Map();
  let autoLaunchPref = false;

  const modulePath = require.resolve('../src/main/services/StorageIpc');
  delete require.cache[modulePath];
  const StorageIpc = require(modulePath);

  try {
    StorageIpc.init({
      ipcMain,
      windowManager,
      getConfirmedSkinId: () => 'birds',
      StoreManager: {
        initStore: async () => {},
        getStore: () => ({
          get: (key) => storedValues.get(key),
          set: (key, value) => storedValues.set(key, value),
        }),
      },
      AutoLaunchService: {
        setAutoLaunchPreference: async (enabled) => {
          autoLaunchPref = Boolean(enabled);
          return { success: true, preference: autoLaunchPref, loginItem: { openAtLogin: autoLaunchPref } };
        },
        getAutoLaunchPreference: async () => ({
          success: true,
          preference: autoLaunchPref,
          loginItem: { openAtLogin: autoLaunchPref },
        }),
      },
    });

    const mainEvent = { sender: mainSender };
    const foreignEvent = { sender: foreignSender };

    assert.equal(await ipcMain.handlers.get('save-data')(foreignEvent, 'petState', { hunger: 1 }), false);
    assert.equal(await ipcMain.handlers.get('save-data')(mainEvent, 'petState', { skinId: 'preview', hunger: 66 }), true);
    assert.deepEqual(await ipcMain.handlers.get('load-data')(mainEvent, 'petState'), { skinId: 'birds', hunger: 66 });
    assert.equal(await ipcMain.handlers.get('load-data')(foreignEvent, 'petState'), null);

    assert.deepEqual(await ipcMain.handlers.get('set-auto-launch')(mainEvent, true), {
      success: true,
      preference: true,
      loginItem: { openAtLogin: true },
    });
    assert.deepEqual(await ipcMain.handlers.get('get-auto-launch')(mainEvent), {
      success: true,
      preference: true,
      loginItem: { openAtLogin: true },
    });
  } finally {
    delete require.cache[modulePath];
  }
});

test('StorageIpc blocks petState saves after load failure until a subsequent successful load', async () => {
  const ipcMain = createIpcMain();
  const mainSender = { isDestroyed: () => false };
  const foreignSender = { isDestroyed: () => false };
  const windowManager = {
    mainWindow: {
      isDestroyed: () => false,
      webContents: mainSender,
    },
  };
  const mainEvent = { sender: mainSender };
  const foreignEvent = { sender: foreignSender };

  const storedValues = new Map([['petState', { affection: 99, skinId: 'default' }]]);
  let storeAvailable = true;
  let shouldThrowOnGet = false;
  let setCalls = 0;

  const store = {
    get: (key) => {
      if (shouldThrowOnGet && key === 'petState') {
        throw new Error('corrupted store');
      }
      return storedValues.get(key);
    },
    set: (key, value) => {
      setCalls += 1;
      storedValues.set(key, value);
    },
  };

  const modulePath = require.resolve('../src/main/services/StorageIpc');
  delete require.cache[modulePath];
  const StorageIpc = require(modulePath);

  try {
    StorageIpc.init({
      ipcMain,
      windowManager,
      StoreManager: {
        initStore: async () => {},
        getStore: () => (storeAvailable ? store : null),
      },
    });

    const loadData = ipcMain.handlers.get('load-data');
    const saveData = ipcMain.handlers.get('save-data');

    // (d) Foreign-window failed load-data('petState') does NOT block main-window saves
    shouldThrowOnGet = true;
    assert.equal(await loadData(foreignEvent, 'petState'), null);
    shouldThrowOnGet = false;
    assert.equal(await saveData(mainEvent, 'petState', { affection: 99, skinId: 'default' }), true);
    assert.equal(setCalls, 1);

    // (a1) store.get('petState') throwing blocks subsequent saves without overwriting affection: 99
    shouldThrowOnGet = true;
    assert.equal(await loadData(mainEvent, 'petState'), null);
    shouldThrowOnGet = false;
    assert.equal(await saveData(mainEvent, 'petState', { affection: 1, skinId: 'default' }), false);
    assert.equal(storedValues.get('petState').affection, 99);
    assert.equal(setCalls, 1);

    // (c) A later successful load-data('petState') clears the latch and allows saving again
    assert.deepEqual(await loadData(mainEvent, 'petState'), { affection: 99, skinId: 'default' });
    assert.equal(await saveData(mainEvent, 'petState', { affection: 88, skinId: 'default' }), true);
    assert.equal(storedValues.get('petState').affection, 88);
    assert.equal(setCalls, 2);

    // (a2) !store on load-data('petState') also blocks subsequent saves without overwriting disk state
    storedValues.set('petState', { affection: 99, skinId: 'default' });
    storeAvailable = false;
    assert.equal(await loadData(mainEvent, 'petState'), null);
    storeAvailable = true;
    assert.equal(await saveData(mainEvent, 'petState', { affection: 2, skinId: 'default' }), false);
    assert.equal(storedValues.get('petState').affection, 99);
    assert.equal(setCalls, 2);

    // (b) First-run missing save (store.get returning undefined) returns undefined and allows save-data
    storedValues.delete('petState');
    assert.equal(await loadData(mainEvent, 'petState'), undefined);
    assert.equal(await saveData(mainEvent, 'petState', { affection: 50, skinId: 'default' }), true);
    assert.deepEqual(storedValues.get('petState'), { affection: 50, skinId: 'default' });
    assert.equal(setCalls, 3);
  } finally {
    delete require.cache[modulePath];
  }
});
