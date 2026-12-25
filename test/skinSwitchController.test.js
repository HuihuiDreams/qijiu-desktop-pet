const assert = require('node:assert/strict');
const test = require('node:test');

const { SkinSwitchController } = require('../src/systems/SkinSwitchController');

function makeSkinManagerStub(availableIds = ['default', 'birds']) {
  const applyCalls = [];
  return {
    applyCalls,
    getAvailableSkins: () => availableIds.map((id) => ({ id, displayName: id })),
    applySkin: async (skinId, targets) => {
      applyCalls.push({ skinId, targets });
      return { skinId };
    },
  };
}

function makeElectronApiStub(skinIds = ['default', 'birds']) {
  const setCurrentSkinCalls = [];
  return {
    setCurrentSkinCalls,
    getAvailableSkins: async () => skinIds,
    setCurrentSkin: (skinId) => setCurrentSkinCalls.push(skinId),
  };
}

test('applySkinById falls back to default for an unknown skin id', async () => {
  const skinManager = makeSkinManagerStub(['default', 'birds']);
  const electronAPI = makeElectronApiStub();
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: { petA: {}, petB: {} },
    electronAPI,
    saveCurrentState: async () => {},
  });

  await controller.applySkinById('does-not-exist');

  assert.equal(skinManager.applyCalls.length, 1);
  assert.equal(skinManager.applyCalls[0].skinId, 'default');
  assert.deepEqual(electronAPI.setCurrentSkinCalls, ['default']);
});

test('applySkinById executes latest pending request when a switch is in flight (slow B -> cancel A)', async () => {
  const skinManager = makeSkinManagerStub();
  let resolveApplyB;
  let applyBCalled = false;
  let applyDefaultCalled = false;

  skinManager.applySkin = (skinId) => new Promise((resolve) => {
    if (skinId === 'birds') {
      applyBCalled = true;
      resolveApplyB = () => resolve({ skinId });
    } else {
      applyDefaultCalled = true;
      resolve({ skinId });
    }
  });

  const electronAPI = makeElectronApiStub();
  const saveCalls = [];
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => saveCalls.push(electronAPI.setCurrentSkinCalls[electronAPI.setCurrentSkinCalls.length - 1]),
  });

  const callB = controller.applySkinById('birds');
  assert.equal(controller.isSwitching(), true);
  assert.equal(applyBCalled, true);

  // User cancels back to default while B is still loading
  const callDefault = controller.applySkinById('default');
  assert.equal(controller.isSwitching(), true);

  // Now B finishes loading
  resolveApplyB();
  await callB;
  await callDefault;

  assert.equal(applyDefaultCalled, true, 'rollback to default must be executed');
  assert.equal(controller.isSwitching(), false);
  // Final state in electronAPI and saveCalls must be 'default'
  assert.equal(electronAPI.setCurrentSkinCalls[electronAPI.setCurrentSkinCalls.length - 1], 'default');
  // B was superseded, so it should not have written 'birds' or final save must be 'default'
  assert.deepEqual(electronAPI.setCurrentSkinCalls, ['default']);
  assert.deepEqual(saveCalls, ['default']);
});

test('applySkinById replaces intermediate pending request with newest request (B -> C -> cancel A)', async () => {
  const skinManager = makeSkinManagerStub(['default', 'birds', 'animal_ears']);
  let resolveApplyB;
  const appliedSequence = [];

  skinManager.applySkin = (skinId) => new Promise((resolve) => {
    appliedSequence.push(skinId);
    if (skinId === 'birds') {
      resolveApplyB = () => resolve({ skinId });
    } else {
      resolve({ skinId });
    }
  });

  const electronAPI = makeElectronApiStub(['default', 'birds', 'animal_ears']);
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => {},
  });

  const callB = controller.applySkinById('birds');
  // While B is loading, user clicks C, then quickly cancels to A (default)
  const callC = controller.applySkinById('animal_ears');
  const callA = controller.applySkinById('default');

  resolveApplyB();
  const resB = await callB;
  const resC = await callC;
  const resA = await callA;

  // C was superseded by A, so it was not applied
  assert.equal(resC.superseded, true);
  assert.deepEqual(appliedSequence, ['birds', 'default']);
  assert.deepEqual(electronAPI.setCurrentSkinCalls, ['default']);
  assert.equal(controller.isSwitching(), false);
});

test('applySkinById resolves a queued deferred request with superseded shape when replaced mid-preload', async () => {
  const skinManager = makeSkinManagerStub(['default', 'birds', 'animal_ears']);
  let resolveApplyDefault;
  let resolveApplyBirds;

  skinManager.applySkin = (skinId, _targets, options) => new Promise((resolve) => {
    if (skinId === 'default') {
      resolveApplyDefault = () => resolve({
        skinId,
        superseded: options?.shouldCommit ? !options.shouldCommit() : false,
      });
    } else if (skinId === 'birds') {
      resolveApplyBirds = () => resolve({
        skinId,
        superseded: options?.shouldCommit ? !options.shouldCommit() : false,
      });
    } else {
      resolve({ skinId });
    }
  });

  const electronAPI = makeElectronApiStub(['default', 'birds', 'animal_ears']);
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => {},
  });

  const callA = controller.applySkinById('default');
  const callB = controller.applySkinById('birds');

  // Settle A so queued B begins executing applySkin('birds')
  resolveApplyDefault();
  await new Promise((resolve) => setImmediate(resolve));

  // While queued B is mid-preload, enqueue C to supersede B
  const callC = controller.applySkinById('animal_ears');
  resolveApplyBirds();

  const [, resB, resC] = await Promise.all([callA, callB, callC]);
  assert.deepEqual(resB, {
    success: false,
    superseded: true,
    skinId: null,
    error: null,
  });
  assert.deepEqual(resC, {
    success: true,
    skinId: 'animal_ears',
    error: null,
  });
  assert.deepEqual(electronAPI.setCurrentSkinCalls, ['animal_ears']);
});

test('applySkinById recovers and executes pending request even if current switch throws an error', async () => {
  const skinManager = makeSkinManagerStub();
  let rejectApplyB;
  let applyDefaultCalled = false;

  skinManager.applySkin = (skinId) => new Promise((resolve, reject) => {
    if (skinId === 'birds') {
      rejectApplyB = () => reject(new Error('failed to load birds image'));
    } else {
      applyDefaultCalled = true;
      resolve({ skinId });
    }
  });

  const electronAPI = makeElectronApiStub();
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => {},
  });

  const callB = controller.applySkinById('birds');
  const callDefault = controller.applySkinById('default');

  rejectApplyB();
  await callB;
  await callDefault;

  assert.equal(applyDefaultCalled, true, 'pending default must execute even after B failed');
  assert.equal(controller.isSwitching(), false);
  assert.deepEqual(electronAPI.setCurrentSkinCalls, ['default']);
});

test('applySkinById skips saveCurrentState when persist is false, but still applies and reports the skin', async () => {
  const skinManager = makeSkinManagerStub();
  const electronAPI = makeElectronApiStub();
  const saveCalls = [];
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => saveCalls.push(Date.now()),
  });

  await controller.applySkinById('birds', { persist: false });

  assert.equal(saveCalls.length, 0);
  assert.deepEqual(electronAPI.setCurrentSkinCalls, ['birds']);
});

test('applySkinById calls saveCurrentState by default (persist not specified)', async () => {
  const skinManager = makeSkinManagerStub();
  const electronAPI = makeElectronApiStub();
  const saveCalls = [];
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => saveCalls.push(true),
  });

  await controller.applySkinById('birds');

  assert.equal(saveCalls.length, 1);
});

test('applySkinById clears any active interaction overlay before switching', async () => {
  const skinManager = makeSkinManagerStub();
  const electronAPI = makeElectronApiStub();
  let overlayCleared = false;
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => {},
    clearInteractionOverlay: () => { overlayCleared = true; },
  });

  await controller.applySkinById('birds');

  assert.equal(overlayCleared, true);
});

test('applySkinById swallows errors from skinManager.applySkin and resets the in-flight flag', async () => {
  const skinManager = makeSkinManagerStub();
  skinManager.applySkin = async () => { throw new Error('boom'); };
  const electronAPI = makeElectronApiStub();
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => {},
  });

  await assert.doesNotReject(() => controller.applySkinById('birds'));
  assert.equal(controller.isSwitching(), false);
});

test('refreshAvailableSkins forwards the skin id list from electronAPI into SkinManager', async () => {
  const skinManager = makeSkinManagerStub();
  const setAvailableCalls = [];
  skinManager.setAvailableSkins = (ids) => setAvailableCalls.push(ids);
  const electronAPI = makeElectronApiStub(['default', 'animal_ears']);
  const controller = new SkinSwitchController({ skinManager, electronAPI });

  await controller.refreshAvailableSkins();

  assert.deepEqual(setAvailableCalls, [['default', 'animal_ears']]);
});

test('refreshAvailableSkins does not touch SkinManager when electronAPI rejects', async () => {
  const skinManager = makeSkinManagerStub();
  const setAvailableCalls = [];
  skinManager.setAvailableSkins = (ids) => setAvailableCalls.push(ids);
  const electronAPI = { getAvailableSkins: async () => { throw new Error('offline'); } };
  const controller = new SkinSwitchController({ skinManager, electronAPI });

  await assert.doesNotReject(() => controller.refreshAvailableSkins());
  assert.deepEqual(setAvailableCalls, []);
});

test('applySkinById with isPreview: true does not setCurrentSkin or saveCurrentState and reports skin loaded', async () => {
  const skinManager = makeSkinManagerStub();
  const electronAPI = makeElectronApiStub();
  const reportSkinLoadedCalls = [];
  electronAPI.reportSkinLoaded = (skinId, res) => reportSkinLoadedCalls.push({ skinId, res });
  let saveCalled = false;

  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => { saveCalled = true; },
  });

  await controller.applySkinById('birds', { isPreview: true, requestId: 17 });

  assert.equal(skinManager.applyCalls.length, 1);
  assert.equal(skinManager.applyCalls[0].skinId, 'birds');
  assert.deepEqual(electronAPI.setCurrentSkinCalls, [], 'must not call setCurrentSkin on preview');
  assert.equal(saveCalled, false, 'must not saveCurrentState on preview');
  assert.deepEqual(reportSkinLoadedCalls, [{ skinId: 'birds', res: { success: true, requestId: 17 } }]);
});

test('applySkinById reports error to reportSkinLoaded when applySkin fails', async () => {
  const skinManager = makeSkinManagerStub();
  skinManager.applySkin = async () => { throw new Error('failed to load sprite'); };
  const electronAPI = makeElectronApiStub();
  const reportSkinLoadedCalls = [];
  electronAPI.reportSkinLoaded = (skinId, res) => reportSkinLoadedCalls.push({ skinId, res });

  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => {},
  });

  await controller.applySkinById('birds', { isPreview: true, requestId: 18 });

  assert.equal(reportSkinLoadedCalls.length, 1);
  assert.equal(reportSkinLoadedCalls[0].skinId, 'birds');
  assert.equal(reportSkinLoadedCalls[0].res.success, false);
  assert.equal(reportSkinLoadedCalls[0].res.error, 'failed to load sprite');
  assert.equal(reportSkinLoadedCalls[0].res.requestId, 18);
});

test('applySkinById refreshes available skins once when target id is missing locally', async () => {
  let available = ['default'];
  const skinManager = {
    applyCalls: [],
    getAvailableSkins: () => available.map((id) => ({ id, displayName: id })),
    setAvailableSkins: (ids) => { available = ids; },
    applySkin: async (skinId) => {
      skinManager.applyCalls.push(skinId);
      return { skinId };
    },
  };
  let getAvailableCalls = 0;
  const electronAPI = {
    setCurrentSkinCalls: [],
    getAvailableSkins: async () => {
      getAvailableCalls += 1;
      return ['default', 'new_skin'];
    },
    setCurrentSkin: async (skinId) => {
      electronAPI.setCurrentSkinCalls.push(skinId);
      return { success: true, data: { skinId } };
    },
  };
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => {},
  });

  await controller.applySkinById('new_skin');

  assert.equal(getAvailableCalls, 1);
  assert.deepEqual(skinManager.applyCalls, ['new_skin']);
  assert.deepEqual(electronAPI.setCurrentSkinCalls, ['new_skin']);
});

test('applySkinById preview reports failure with original skin id when target stays missing after refresh', async () => {
  const skinManager = makeSkinManagerStub(['default']);
  skinManager.setAvailableSkins = () => {};
  const reportSkinLoadedCalls = [];
  let saveCalled = false;
  const electronAPI = {
    setCurrentSkinCalls: [],
    getAvailableSkins: async () => ['default'],
    setCurrentSkin: async (skinId) => electronAPI.setCurrentSkinCalls.push(skinId),
    reportSkinLoaded: (skinId, res) => reportSkinLoadedCalls.push({ skinId, res }),
  };
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => { saveCalled = true; },
  });

  await controller.applySkinById('missing_skin', { isPreview: true, requestId: 99 });

  assert.equal(skinManager.applyCalls.length, 0, 'preview must not fall back to default for unknown skin');
  assert.deepEqual(electronAPI.setCurrentSkinCalls, []);
  assert.equal(saveCalled, false);
  assert.equal(reportSkinLoadedCalls.length, 1);
  assert.equal(reportSkinLoadedCalls[0].skinId, 'missing_skin');
  assert.equal(reportSkinLoadedCalls[0].res.success, false);
  assert.equal(reportSkinLoadedCalls[0].res.requestId, 99);
});

test('applySkinById awaits setCurrentSkin and skips saveCurrentState on STALE_REQUEST', async () => {
  const skinManager = makeSkinManagerStub(['default', 'birds']);
  const events = [];
  let resolveSetSkin;
  const electronAPI = {
    getAvailableSkins: async () => ['default', 'birds'],
    setCurrentSkin: (skinId) => {
      events.push(`set:${skinId}`);
      return new Promise((resolve) => { resolveSetSkin = resolve; });
    },
    reportSkinLoaded: async (skinId, res) => {
      events.push(`report:${skinId}:${res.success}`);
    },
  };
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => { events.push('save'); },
  });

  const pending = controller.applySkinById('birds');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ['set:birds'], 'must await setCurrentSkin before saving or reporting');

  resolveSetSkin({ success: false, error: { code: 'STALE_REQUEST', message: 'A skin preview is active' } });
  await pending;

  assert.deepEqual(events, ['set:birds', 'report:birds:true'], 'STALE_REQUEST must skip saveCurrentState');
});

test('applySkinById marks queued switch as superseded when a newer request arrives during setCurrentSkin await', async () => {
  const skinManager = makeSkinManagerStub(['default', 'birds', 'animal_ears']);
  const events = [];
  let resolveDefaultApply;
  let resolveSetBirds;
  skinManager.applySkin = (skinId) => new Promise((resolve) => {
    events.push(`apply:${skinId}`);
    if (skinId === 'default') {
      resolveDefaultApply = () => resolve({ skinId });
    } else {
      resolve({ skinId });
    }
  });
  const electronAPI = {
    getAvailableSkins: async () => ['default', 'birds', 'animal_ears'],
    setCurrentSkin: (skinId) => {
      events.push(`set:${skinId}`);
      if (skinId === 'birds') {
        return new Promise((resolve) => { resolveSetBirds = resolve; });
      }
      return Promise.resolve({ success: true, data: { skinId } });
    },
    reportSkinLoaded: async (skinId, res) => {
      events.push(`report:${skinId}:${res.success}`);
    },
  };
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI,
    saveCurrentState: async () => { events.push('save'); },
  });

  const callDefault = controller.applySkinById('default');
  const callBirds = controller.applySkinById('birds');

  // Settle default so queued birds (with currentDeferred set) runs and pauses at setCurrentSkin
  resolveDefaultApply();
  while (!resolveSetBirds) {
    await new Promise((resolve) => setImmediate(resolve));
  }

  // New switch arrives while birds is awaiting setCurrentSkin
  const callAnimalEars = controller.applySkinById('animal_ears');
  resolveSetBirds({ success: true, data: { skinId: 'birds' } });

  const [, resBirds, resAnimalEars] = await Promise.all([callDefault, callBirds, callAnimalEars]);
  assert.deepEqual(resBirds, {
    success: false,
    superseded: true,
    skinId: null,
    error: null,
  });
  assert.deepEqual(resAnimalEars, {
    success: true,
    skinId: 'animal_ears',
    error: null,
  });
  assert.deepEqual(events, [
    'apply:default',
    'apply:birds',
    'set:birds',
    'apply:animal_ears',
    'set:animal_ears',
    'save',
    'report:animal_ears:true',
  ]);
});

test('applySkinById skips saveCurrentState and reports failure on non-STALE_REQUEST setCurrentSkin error', async () => {
  const skinManager = makeSkinManagerStub(['default', 'birds']);
  const events = [];
  const originalError = console.error;
  console.error = () => {};
  try {
    const controller = new SkinSwitchController({
      skinManager,
      skinTargets: {},
      electronAPI: {
        getAvailableSkins: async () => ['default', 'birds'],
        setCurrentSkin: async (skinId) => {
          events.push(`set:${skinId}`);
          return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid skin id' } };
        },
        reportSkinLoaded: async (skinId, res) => {
          events.push(`report:${skinId}:${res.success}:${res.error || ''}`);
        },
      },
      saveCurrentState: async () => { events.push('save'); },
    });

    await controller.applySkinById('birds');
    assert.deepEqual(events, [
      'set:birds',
      'report:birds:false:Invalid skin id',
    ]);
  } finally {
    console.error = originalError;
  }
});

test('applySkinById marks queued switch as superseded when a newer request arrives during failing setCurrentSkin', async () => {
  const skinManager = makeSkinManagerStub(['default', 'birds', 'animal_ears']);
  const events = [];
  let resolveDefaultApply;
  let resolveSetBirds;
  skinManager.applySkin = (skinId) => new Promise((resolve) => {
    events.push(`apply:${skinId}`);
    if (skinId === 'default') {
      resolveDefaultApply = () => resolve({ skinId });
    } else {
      resolve({ skinId });
    }
  });
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: {},
    electronAPI: {
      getAvailableSkins: async () => ['default', 'birds', 'animal_ears'],
      setCurrentSkin: (skinId) => {
        events.push(`set:${skinId}`);
        if (skinId === 'birds') {
          return new Promise((resolve) => { resolveSetBirds = resolve; });
        }
        return Promise.resolve({ success: true, data: { skinId } });
      },
      reportSkinLoaded: async (skinId, res) => {
        events.push(`report:${skinId}:${res.success}`);
      },
    },
    saveCurrentState: async () => { events.push('save'); },
  });

  const callDefault = controller.applySkinById('default');
  const callBirds = controller.applySkinById('birds');
  resolveDefaultApply();
  while (!resolveSetBirds) {
    await new Promise((resolve) => setImmediate(resolve));
  }

  const callAnimalEars = controller.applySkinById('animal_ears');
  resolveSetBirds({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Boom' } });

  const [, resBirds, resAnimalEars] = await Promise.all([callDefault, callBirds, callAnimalEars]);
  assert.deepEqual(resBirds, {
    success: false,
    superseded: true,
    skinId: null,
    error: null,
  });
  assert.deepEqual(resAnimalEars, {
    success: true,
    skinId: 'animal_ears',
    error: null,
  });
  assert.deepEqual(events, [
    'apply:default',
    'apply:birds',
    'set:birds',
    'apply:animal_ears',
    'set:animal_ears',
    'save',
    'report:animal_ears:true',
  ]);
});
