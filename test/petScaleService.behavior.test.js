const assert = require('node:assert/strict');
const test = require('node:test');
const { WindowManager } = require('../src/main/windows/WindowManager');

// Simple fake ipcMain and fake BrowserWindow for testing
function createFakeIpcMain() {
  const handlers = new Map();
  return {
    handlers,
    handle(channel, handler) {
      handlers.set(channel, handler);
    },
    trigger(channel, event, ...args) {
      const handler = handlers.get(channel);
      if (!handler) throw new Error(`No handler registered for ${channel}`);
      return handler(event, ...args);
    },
  };
}

function createFakeWindow() {
  const sentMessages = [];
  return {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => false,
      send: (channel, ...args) => {
        sentMessages.push({ channel, args });
      },
    },
    sentMessages,
  };
}

function createWindowManager(mainWindow) {
  const wm = new WindowManager();
  wm.mainWindow = mainWindow;
  return wm;
}

function createFakeStore(initialData = {}) {
  const data = new Map(Object.entries(initialData));
  return {
    get: (key) => data.get(key),
    set: (key, val) => data.set(key, val),
    has: (key) => data.has(key),
    data,
  };
}

test('PetScaleService initializes with fallback 100 when store is empty or invalid', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const fakeStore = createFakeStore({ petScalePercent: 'invalid' });
  const fakeWindow = createFakeWindow();
  const fakeIpc = createFakeIpcMain();

  const service = createPetScaleService({
    ipcMain: fakeIpc,
    windowManager: createWindowManager(fakeWindow),
    StoreManager: { getStore: () => fakeStore },
  });

  assert.equal(service.getCommittedPercent(), 100);
});

test('PetScaleService initializes with valid persisted store value', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const fakeStore = createFakeStore({ petScalePercent: 125 });
  const fakeWindow = createFakeWindow();
  const fakeIpc = createFakeIpcMain();

  const service = createPetScaleService({
    ipcMain: fakeIpc,
    windowManager: createWindowManager(fakeWindow),
    StoreManager: { getStore: () => fakeStore },
  });

  assert.equal(service.getCommittedPercent(), 125);
});

test('PetScaleService.preview broadcasts but does not write to store', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const fakeStore = createFakeStore({ petScalePercent: 100 });
  const fakeWindow = createFakeWindow();
  const fakeIpc = createFakeIpcMain();

  const service = createPetScaleService({
    ipcMain: fakeIpc,
    windowManager: createWindowManager(fakeWindow),
    StoreManager: { getStore: () => fakeStore },
  });

  service.preview(120);

  assert.equal(service.getPreviewPercent(), 120);
  assert.equal(service.getCommittedPercent(), 100);
  assert.equal(fakeStore.get('petScalePercent'), 100);
  assert.deepEqual(fakeWindow.sentMessages[0], {
    channel: 'pet-scale-changed',
    args: [120],
  });
});

test('PetScaleService.confirm persists to store and confirms value', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const fakeStore = createFakeStore({ petScalePercent: 100 });
  const fakeWindow = createFakeWindow();
  const fakeIpc = createFakeIpcMain();

  const service = createPetScaleService({
    ipcMain: fakeIpc,
    windowManager: createWindowManager(fakeWindow),
    StoreManager: { getStore: () => fakeStore },
  });

  service.preview(125);
  service.confirm();

  assert.equal(service.getCommittedPercent(), 125);
  assert.equal(service.getPreviewPercent(), 125);
  assert.equal(fakeStore.get('petScalePercent'), 125);
});


test('PetScaleService get-pet-scale IPC handler authorizes sender', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const fakeStore = createFakeStore({ petScalePercent: 110 });
  const mainWindow = createFakeWindow();
  const otherWindow = createFakeWindow();
  const fakeIpc = createFakeIpcMain();

  createPetScaleService({
    ipcMain: fakeIpc,
    windowManager: createWindowManager(mainWindow),
    StoreManager: { getStore: () => fakeStore },
  });

  // Allowed sender (mainWindow)
  const allowedResult = fakeIpc.trigger('get-pet-scale', { sender: mainWindow.webContents });
  assert.equal(allowedResult, 110);

  // Rejected sender (otherWindow)
  const rejectedResult = fakeIpc.trigger('get-pet-scale', { sender: otherWindow.webContents });
  assert.equal(rejectedResult, null);
});

test('PetScaleService.confirm rolls back preview and keeps committed scale when store.set throws', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const data = new Map([['petScalePercent', 100]]);
  let shouldThrow = true;
  const fakeStore = {
    get: (key) => data.get(key),
    set: (key, val) => {
      if (shouldThrow) throw new Error('disk full');
      data.set(key, val);
    },
  };
  const fakeWindow = createFakeWindow();
  const fakeIpc = createFakeIpcMain();
  const scaleChanges = [];

  const service = createPetScaleService({
    ipcMain: fakeIpc,
    windowManager: createWindowManager(fakeWindow),
    StoreManager: { getStore: () => fakeStore },
    onScaleChanged: (p) => scaleChanges.push(p),
  });

  service.preview(125);
  assert.throws(() => service.confirm(), /disk full/);
  assert.equal(service.getCommittedPercent(), 100);
  assert.equal(service.getPreviewPercent(), 100);
  assert.equal(data.get('petScalePercent'), 100);
  assert.deepEqual(fakeWindow.sentMessages, [
    { channel: 'pet-scale-changed', args: [125] },
    { channel: 'pet-scale-changed', args: [100] },
  ]);
  assert.deepEqual(scaleChanges, []);

  // Recovery retry commits cleanly
  shouldThrow = false;
  assert.equal(service.confirm(130), 130);
  assert.equal(service.getCommittedPercent(), 130);
  assert.equal(data.get('petScalePercent'), 130);
  assert.deepEqual(scaleChanges, [130]);
});

test('PetScaleService.confirm without preview does not broadcast on store.set failure', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const data = new Map([['petScalePercent', 100]]);
  const fakeStore = {
    get: (key) => data.get(key),
    set: () => { throw new Error('read-only fs'); },
  };
  const fakeWindow = createFakeWindow();
  const scaleChanges = [];

  const service = createPetScaleService({
    windowManager: createWindowManager(fakeWindow),
    StoreManager: { getStore: () => fakeStore },
    onScaleChanged: (p) => scaleChanges.push(p),
  }, { registerIpc: false });

  assert.throws(() => service.confirm(140), /read-only fs/);
  assert.equal(service.getCommittedPercent(), 100);
  assert.equal(service.getPreviewPercent(), 100);
  assert.equal(data.get('petScalePercent'), 100);
  assert.deepEqual(fakeWindow.sentMessages, []);
  assert.deepEqual(scaleChanges, []);
});

test('PetScaleService.flushPreview swallows store.set failure and reverts live preview', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const data = new Map([['petScalePercent', 100]]);
  const fakeStore = {
    get: (key) => data.get(key),
    set: () => { throw new Error('permission denied'); },
  };
  const fakeWindow = createFakeWindow();
  const scaleChanges = [];
  const origError = console.error;
  console.error = () => {};

  try {
    const service = createPetScaleService({
      windowManager: createWindowManager(fakeWindow),
      StoreManager: { getStore: () => fakeStore },
      onScaleChanged: (p) => scaleChanges.push(p),
    }, { registerIpc: false });

    service.preview(120);
    assert.equal(service.flushPreview(), 100);
    assert.equal(service.getCommittedPercent(), 100);
    assert.equal(service.getPreviewPercent(), 100);
    assert.equal(data.get('petScalePercent'), 100);
    assert.deepEqual(fakeWindow.sentMessages, [
      { channel: 'pet-scale-changed', args: [120] },
      { channel: 'pet-scale-changed', args: [100] },
    ]);
    assert.deepEqual(scaleChanges, []);
  } finally {
    console.error = origError;
  }
});

test('PetScaleService rejects unavailable or non-writable store, rolls back preview, and recovers dynamically', () => {
  const { createPetScaleService } = require('../src/main/services/PetScaleService');
  const origError = console.error;
  console.error = () => {};

  try {
    for (const badStore of [null, {}]) {
      let currentStore = badStore;
      const fakeWindow = createFakeWindow();
      const scaleChanges = [];
      const service = createPetScaleService({
        windowManager: createWindowManager(fakeWindow),
        StoreManager: { getStore: () => currentStore },
        onScaleChanged: (p) => scaleChanges.push(p),
      }, { registerIpc: false });

      service.preview(125);
      assert.throws(() => service.confirm(), /Store is unavailable/);
      assert.equal(service.getCommittedPercent(), 100);
      assert.equal(service.getPreviewPercent(), 100);
      assert.deepEqual(fakeWindow.sentMessages, [
        { channel: 'pet-scale-changed', args: [125] },
        { channel: 'pet-scale-changed', args: [100] },
      ]);
      assert.deepEqual(scaleChanges, []);

      fakeWindow.sentMessages.length = 0;
      service.preview(120);
      assert.equal(service.flushPreview(), 100);
      assert.equal(service.getCommittedPercent(), 100);
      assert.equal(service.getPreviewPercent(), 100);
      assert.deepEqual(fakeWindow.sentMessages, [
        { channel: 'pet-scale-changed', args: [120] },
        { channel: 'pet-scale-changed', args: [100] },
      ]);
      assert.deepEqual(scaleChanges, []);

      // Dynamic recovery once StoreManager.getStore() returns a writable store
      const recoveredStore = createFakeStore({ petScalePercent: 100 });
      currentStore = recoveredStore;
      assert.equal(service.confirm(130), 130);
      assert.equal(service.getCommittedPercent(), 130);
      assert.equal(recoveredStore.get('petScalePercent'), 130);
      assert.deepEqual(scaleChanges, [130]);
    }

    // Minimal unit-test mode without StoreManager/store remains in-memory compatible
    const minimalService = createPetScaleService({}, { registerIpc: false });
    assert.equal(minimalService.confirm(115), 115);
    assert.equal(minimalService.getCommittedPercent(), 115);
  } finally {
    console.error = origError;
  }
});
