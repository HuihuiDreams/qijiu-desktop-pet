const assert = require('node:assert/strict');
const test = require('node:test');

const { TimeSystem } = require('../src/systems/TimeSystem');

function createPet(id) {
  return {
    id,
    x: 10,
    y: 20,
    stats: {
      affection: 1,
      hunger: 2,
      qi: 3,
      mood: 4,
    },
  };
}

test('TimeSystem.save stores the selected skinId with pet state', async () => {
  const saved = {};
  global.window = {
    electronAPI: {
      saveData: async (key, value) => {
        saved.key = key;
        saved.value = value;
      },
    },
  };

  const timeSystem = new TimeSystem();
  await timeSystem.save(createPet('yueqi'), createPet('shenjiu'), 'qban');

  assert.equal(saved.key, 'petState');
  assert.equal(saved.value.skinId, 'qban');
  assert.ok(saved.value.lastVisibleTime, 'should persist lastVisibleTime');
});

test('TimeSystem.save persists explicit lastVisibleTime', async () => {
  const saved = {};
  global.window = {
    electronAPI: {
      saveData: async (key, value) => {
        saved.key = key;
        saved.value = value;
        return true;
      },
    },
  };

  const ts = 1700000000000;
  const timeSystem = new TimeSystem();
  const result = await timeSystem.save(createPet('yueqi'), createPet('shenjiu'), 'default', ts);

  assert.equal(result, true);
  assert.equal(saved.value.lastVisibleTime, ts);
});

test('TimeSystem.save returns false and does not advance lastSaveTime if saveData fails', async () => {
  global.window = {
    electronAPI: {
      saveData: async () => false,
    },
  };

  const timeSystem = new TimeSystem();
  timeSystem.lastSaveTime = 1000;
  const result = await timeSystem.save(createPet('yueqi'), createPet('shenjiu'), 'default');

  assert.equal(result, false);
  assert.equal(timeSystem.lastSaveTime, 1000);
});

test('TimeSystem.load returns persisted skinId', async () => {
  const savedAt = Date.now() - 1000;
  global.window = {
    electronAPI: {
      loadData: async () => ({
        petA: { id: 'yueqi' },
        petB: { id: 'shenjiu' },
        skinId: 'qban',
        savedAt,
      }),
    },
  };

  const loaded = await new TimeSystem().load();

  assert.equal(loaded.skinId, 'qban');
  assert.equal(loaded.petAData.id, 'yueqi');
});

test('TimeSystem.load returns persisted lastVisibleTime', async () => {
  const ts = 1700000000000;
  global.window = {
    electronAPI: {
      loadData: async () => ({
        petA: { id: 'yueqi' },
        petB: { id: 'shenjiu' },
        savedAt: Date.now(),
        lastVisibleTime: ts,
      }),
    },
  };

  const loaded = await new TimeSystem().load();

  assert.equal(loaded.lastVisibleTime, ts);
});

test('TimeSystem.load falls back to default for legacy saves without skinId', async () => {
  global.window = {
    electronAPI: {
      loadData: async () => ({
        petA: { id: 'yueqi' },
        petB: { id: 'shenjiu' },
        savedAt: Date.now(),
      }),
    },
  };

  const loaded = await new TimeSystem().load();

  assert.equal(loaded.skinId, 'default');
  assert.equal(loaded.lastVisibleTime, undefined, 'legacy saves have no lastVisibleTime');
});

test('TimeSystem.deserializePet restores saved zero coordinates', () => {
  const pet = createPet('yueqi');
  const timeSystem = new TimeSystem();

  timeSystem.deserializePet(pet, {
    x: 0,
    y: 0,
    stats: {},
  });

  assert.equal(pet.x, 0);
  assert.equal(pet.y, 0);
});

test('TimeSystem.deserializePet keeps defaults for non-finite stats and clamps finite out-of-range stats', () => {
  const pet = createPet('yueqi');
  const timeSystem = new TimeSystem();

  timeSystem.deserializePet(pet, {
    stats: {
      affection: '50',
      hunger: null,
      qi: Number.NaN,
      mood: 0,
    },
  });

  assert.deepEqual(pet.stats, { affection: 1, hunger: 2, qi: 3, mood: 0 });

  timeSystem.deserializePet(pet, {
    stats: {
      affection: 150,
      hunger: -20,
      qi: Number.POSITIVE_INFINITY,
      mood: 45,
    },
  });

  assert.deepEqual(pet.stats, { affection: 100, hunger: 0, qi: 3, mood: 45 });
});

test('TimeSystem.getOfflineTime validates timestamps and caps at 7 days', () => {
  const timeSystem = new TimeSystem();
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

  // Invalid inputs
  assert.equal(timeSystem.getOfflineTime(undefined), 0);
  assert.equal(timeSystem.getOfflineTime(null), 0);
  assert.equal(timeSystem.getOfflineTime('bad'), 0);
  assert.equal(timeSystem.getOfflineTime(NaN), 0);
  assert.equal(timeSystem.getOfflineTime(-100), 0);
  assert.equal(timeSystem.getOfflineTime(Date.now() + 5000), 0);

  // Ancient timestamp (savedAt = 1) capped at 7 days
  assert.equal(timeSystem.getOfflineTime(1), SEVEN_DAYS_MS);

  // Normal recent duration
  const oneHourAgo = Date.now() - 3600000;
  const elapsed = timeSystem.getOfflineTime(oneHourAgo);
  assert.ok(Math.abs(elapsed - 3600000) < 50);
});

test('TimeSystem persists and loads via injected deps.electronAPI without global window', async () => {
  const originalWindow = global.window;
  delete global.window;

  const store = {};
  const injectedApi = {
    async saveData(key, value) {
      store[key] = value;
      return true;
    },
    async loadData(key) {
      return store[key] || null;
    },
  };

  try {
    const timeSystem = new TimeSystem({ electronAPI: injectedApi });
    const saved = await timeSystem.save(createPet('yueqi'), createPet('shenjiu'), 'birds', 1700000000000);
    assert.equal(saved, true);

    const loaded = await timeSystem.load();
    assert.equal(loaded.skinId, 'birds');
    assert.equal(loaded.lastVisibleTime, 1700000000000);
    assert.equal(loaded.petAData.id, 'yueqi');

    const detached = new TimeSystem();
    // 未接线 electronAPI 属于装配错误，应显式抛出而不是静默丢档
    await assert.rejects(detached.save(createPet('yueqi'), createPet('shenjiu')), TypeError);
    await assert.rejects(detached.load(), TypeError);
  } finally {
    global.window = originalWindow;
  }
});

test('TimeSystem distinguishes load failure (null / rejection) from missing first-run save (undefined)', async () => {
  // (a) loadData returning null makes load() return null and blocks subsequent save()
  let saveCalls = 0;
  const nullApi = {
    async loadData() {
      return null;
    },
    async saveData() {
      saveCalls += 1;
      return true;
    },
  };
  const nullTs = new TimeSystem({ electronAPI: nullApi });
  nullTs.lastSaveTime = 1234;
  assert.equal(await nullTs.load(), null);
  assert.equal(nullTs.loadFailed, true);
  assert.equal(await nullTs.save(createPet('yueqi'), createPet('shenjiu'), 'default'), false);
  assert.equal(saveCalls, 0);
  assert.equal(nullTs.lastSaveTime, 1234);

  // (b) loadData returning undefined clears loadFailed and allows subsequent save()
  let undefinedSaveCalls = 0;
  const undefinedApi = {
    async loadData() {
      return undefined;
    },
    async saveData() {
      undefinedSaveCalls += 1;
      return true;
    },
  };
  const undefinedTs = new TimeSystem({ electronAPI: undefinedApi });
  undefinedTs.loadFailed = true;
  assert.equal(await undefinedTs.load(), null);
  assert.equal(undefinedTs.loadFailed, false);
  assert.equal(await undefinedTs.save(createPet('yueqi'), createPet('shenjiu'), 'default'), true);
  assert.equal(undefinedSaveCalls, 1);

  // (c) loadData rejecting (non-missing-API error) sets loadFailed and blocks subsequent save()
  let rejectSaveCalls = 0;
  const loadError = new Error('IPC read failed');
  const rejectApi = {
    async loadData() {
      throw loadError;
    },
    async saveData() {
      rejectSaveCalls += 1;
      return true;
    },
  };
  const rejectTs = new TimeSystem({ electronAPI: rejectApi });
  rejectTs.lastSaveTime = 5678;
  await assert.rejects(() => rejectTs.load(), (err) => err === loadError);
  assert.equal(rejectTs.loadFailed, true);
  assert.equal(await rejectTs.save(createPet('yueqi'), createPet('shenjiu'), 'default'), false);
  assert.equal(rejectSaveCalls, 0);
  assert.equal(rejectTs.lastSaveTime, 5678);

  // (d) detached TimeSystem without electronAPI still rejects with TypeError
  const originalWindow = global.window;
  delete global.window;
  try {
    const detached = new TimeSystem();
    await assert.rejects(() => detached.load(), TypeError);
    assert.equal(detached.loadFailed, false);
  } finally {
    global.window = originalWindow;
  }
});
