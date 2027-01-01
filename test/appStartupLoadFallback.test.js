const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const { TimeSystem } = require('../src/systems/TimeSystem');
const { OfflineReturnSystem } = require('../src/systems/OfflineReturnSystem');

test('app.js startup catches timeSystem.load() rejection, keeps loadFailed latch, and still launches loop and quit save hook', async () => {
  const appSource = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
  const startMarker = 'await skinSwitchController.refreshAvailableSkins();';
  const endMarker = '// 暴露给 window 以供 debug.js 使用';
  const startIndex = appSource.indexOf(startMarker);
  const endIndex = appSource.indexOf(endMarker);

  assert.ok(startIndex >= 0, 'startup load marker must exist in src/app.js');
  assert.ok(endIndex > startIndex, 'debug exposure marker must follow startup load block in src/app.js');

  const startupSnippet = appSource.slice(startIndex, endIndex);

  const loadError = new Error('IPC load failed');
  let saveDataCalls = 0;
  let saveBeforeQuitCallback = null;
  let keepPetReachableCalls = 0;
  let refreshAvailableSkinsCalls = 0;
  let scheduleGameLoopCalls = 0;
  const appliedSkins = [];
  const consoleErrors = [];

  const yueqi = { id: 'yueqi', x: 100, y: 200, stats: { affection: 50, hunger: 60, qi: 70, mood: 80 } };
  const shenjiu = { id: 'shenjiu', x: 300, y: 200, stats: { affection: 40, hunger: 50, qi: 60, mood: 70 } };
  const pets = [yueqi, shenjiu];

  const fakeElectronAPI = {
    loadData: async (key) => {
      assert.equal(key, 'petState');
      throw loadError;
    },
    saveData: async () => {
      saveDataCalls += 1;
      return true;
    },
    onSaveBeforeQuit: (cb) => {
      saveBeforeQuitCallback = cb;
    },
  };

  const timeSystem = new TimeSystem({ electronAPI: fakeElectronAPI });
  const skinManager = { getCurrentSkin: () => 'default' };
  const offlineReturnSystem = new OfflineReturnSystem({
    getPets: () => pets,
    nurtureSystemA: { applyOfflineDecay: () => {} },
    nurtureSystemB: { applyOfflineDecay: () => {} },
    timeSystem,
    skinManager,
    dialogBubble: { show: () => {}, removeForPets: () => {} },
    getI18nUi: () => null,
    CONFIG: { DECAY_INTERVAL: 60000, MAX_OFFLINE_MS: 7 * 24 * 60 * 60 * 1000 },
    isDocumentVisible: () => true,
  });

  const skinSwitchController = {
    refreshAvailableSkins: async () => {
      refreshAvailableSkinsCalls += 1;
    },
    applySkinById: async (skinId, options) => {
      appliedSkins.push({ skinId, options });
    },
  };

  const fakeConsole = {
    error: (...args) => consoleErrors.push(args),
    log: () => {},
  };

  const runStartup = new Function(
    'window',
    'console',
    'performance',
    'pets',
    'keepPetReachable',
    'timeSystem',
    'offlineReturnSystem',
    'skinSwitchController',
    'scheduleGameLoop',
    `let isLoopStarted = false;
     let lastTime = 0;
     return (async () => {
       ${startupSnippet}
       return { isLoopStarted, lastTime };
     })();`,
  );

  const result = await runStartup(
    { electronAPI: fakeElectronAPI },
    fakeConsole,
    { now: () => 1234 },
    pets,
    () => { keepPetReachableCalls += 1; },
    timeSystem,
    offlineReturnSystem,
    skinSwitchController,
    () => { scheduleGameLoopCalls += 1; },
  );

  assert.equal(refreshAvailableSkinsCalls, 1);
  assert.equal(consoleErrors.length, 1);
  assert.equal(consoleErrors[0][0], 'Failed to load pet state:');
  assert.equal(consoleErrors[0][1], loadError);

  assert.equal(keepPetReachableCalls, 0, 'keepPetReachable should not run when savedState is null');
  assert.deepEqual(yueqi.stats, { affection: 50, hunger: 60, qi: 70, mood: 80 });
  assert.deepEqual(shenjiu.stats, { affection: 40, hunger: 50, qi: 60, mood: 70 });
  assert.equal(yueqi.x, 100);
  assert.equal(shenjiu.x, 300);

  assert.deepEqual(appliedSkins, [{ skinId: 'default', options: { persist: false } }]);
  assert.equal(result.isLoopStarted, true);
  assert.equal(scheduleGameLoopCalls, 1);
  assert.equal(typeof saveBeforeQuitCallback, 'function', 'onSaveBeforeQuit must register a callback');

  assert.equal(timeSystem.loadFailed, true, 'timeSystem.loadFailed latch must stay true');
  const origConsoleError = console.error;
  console.error = () => {};
  try {
    assert.equal(await saveBeforeQuitCallback(), false, 'quit save must be blocked after load failure');
  } finally {
    console.error = origConsoleError;
  }
  assert.equal(await timeSystem.save(yueqi, shenjiu, 'default'), false, 'direct save must return false after load failure');
  assert.equal(saveDataCalls, 0, 'saveData must never be called after load failure');
});
