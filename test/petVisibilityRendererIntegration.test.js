const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const { MovementSystem } = require('../src/systems/MovementSystem');
const { WindowManager } = require('../src/main/windows/WindowManager');

function createRendererHarness() {
  let isUserPaused = false;
  let isVisible = true;
  let isPaused = false;
  let stageDisplay = '';

  const listeners = {
    'toggle-pause': [],
    'toggle-pet-visibility': [],
  };

  const electronAPI = {
    onTogglePause: (cb) => { listeners['toggle-pause'].push(cb); },
    onTogglePetVisibility: (cb) => { listeners['toggle-pet-visibility'].push(cb); },
  };

  const mainWindow = {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => false,
      send: (channel, ...args) => {
        if (listeners[channel]) {
          listeners[channel].forEach((cb) => cb(...args));
        }
      },
    },
  };

  const windowManager = new WindowManager();
  windowManager.mainWindow = mainWindow;
  const deps = {
    ipcMain: { handle: () => {} },
    windowManager,
    trayManager: { refreshTrayMenu: () => {} },
  };

  function updateEffectivePause() {
    isPaused = !isVisible || isUserPaused;
  }

  electronAPI.onTogglePause((paused) => {
    isUserPaused = Boolean(paused);
    updateEffectivePause();
  });

  electronAPI.onTogglePetVisibility((visible, state) => {
    stageDisplay = visible ? '' : 'none';
    isVisible = Boolean(visible);
    if (state && typeof state.isPaused === 'boolean') {
      isUserPaused = state.isPaused;
    }
    updateEffectivePause();
  });

  return {
    deps,
    electronAPI,
    getIsUserPaused: () => isUserPaused,
    getIsPaused: () => isPaused,
    getIsVisible: () => isVisible,
    getStageDisplay: () => stageDisplay,
  };
}

class TestPet {
  constructor() {
    this.state = 'idle';
    this.x = 100;
    this.y = 100;
    this.targetX = 100;
    this.targetY = 100;
    this.size = 64;
    this.direction = 'right';
    this.isDragging = false;
    this.idleTimer = 10000;
  }
  isBusy() {
    return false;
  }
}

function runMovementStep(harness, pet, movementSystem, deltaMs) {
  if (!harness.getIsPaused() && !pet.isDragging) {
    movementSystem.update(pet, deltaMs);
  }
}

test('R3: user pause is preserved across manual hide and show', () => {
  const harness = createRendererHarness();
  delete require.cache[require.resolve('../src/main/services/PetVisibilityService')];
  const service = require('../src/main/services/PetVisibilityService');
  service.init(harness.deps);

  const pet = new TestPet();
  const movement = new MovementSystem(1920, 1080);

  // User pauses
  service.setPaused(true);
  assert.equal(harness.getIsPaused(), true);
  assert.equal(service.getIsPaused(), true);

  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 10000, 'idleTimer must not decrease while paused');

  // Manual hide
  service.hidePetManually();
  assert.equal(harness.getIsPaused(), true);
  assert.equal(harness.getIsVisible(), false);
  assert.equal(harness.getStageDisplay(), 'none');
  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 10000);

  // Manual show
  service.showPetManually();
  assert.equal(harness.getIsVisible(), true);
  assert.equal(harness.getStageDisplay(), '');
  assert.equal(harness.getIsPaused(), true, 'effective pause must remain true after show');
  assert.equal(service.getIsPaused(), true, 'main service must report paused');

  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 10000, 'movement update must remain suppressed');
});

test('R3: user pause is preserved across meeting hide and show', () => {
  const harness = createRendererHarness();
  delete require.cache[require.resolve('../src/main/services/PetVisibilityService')];
  const service = require('../src/main/services/PetVisibilityService');
  service.init(harness.deps);

  const pet = new TestPet();
  const movement = new MovementSystem(1920, 1080);

  service.setPaused(true);
  assert.equal(harness.getIsPaused(), true);

  service.hidePetForMeeting();
  assert.equal(harness.getIsPaused(), true);
  assert.equal(harness.getIsVisible(), false);

  service.showPetAfterMeeting();
  assert.equal(harness.getIsVisible(), true);
  assert.equal(harness.getIsPaused(), true, 'must stay paused after meeting ends');

  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 10000);
});

test('R3: user pause is preserved across pomodoro focus and restore', () => {
  const harness = createRendererHarness();
  delete require.cache[require.resolve('../src/main/services/PetVisibilityService')];
  const service = require('../src/main/services/PetVisibilityService');
  service.init(harness.deps);

  const pet = new TestPet();
  const movement = new MovementSystem(1920, 1080);

  service.setPaused(true);
  assert.equal(harness.getIsPaused(), true);

  service.enterPomodoroPetFocus();
  assert.equal(harness.getIsPaused(), true);
  assert.equal(harness.getIsVisible(), false);

  service.restorePomodoroPetFocus();
  assert.equal(harness.getIsVisible(), true);
  assert.equal(harness.getIsPaused(), true, 'must stay paused after pomodoro restores');

  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 10000);
});

test('R3: unpaused pet resumes moving after hide/show lifecycle', () => {
  const harness = createRendererHarness();
  delete require.cache[require.resolve('../src/main/services/PetVisibilityService')];
  const service = require('../src/main/services/PetVisibilityService');
  service.init(harness.deps);

  const pet = new TestPet();
  const movement = new MovementSystem(1920, 1080);

  assert.equal(harness.getIsPaused(), false);
  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 9750, 'unpaused pet updates movement');

  // Hide manually
  service.hidePetManually();
  assert.equal(harness.getIsPaused(), true, 'effective pause is true while hidden');
  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 9750, 'movement suppressed while hidden');

  // Show manually
  service.showPetManually();
  assert.equal(harness.getIsPaused(), false, 'effective pause returns to false');
  runMovementStep(harness, pet, movement, 250);
  assert.equal(pet.idleTimer, 9500, 'movement resumes after show');
});

test('R3: src/app.js implements effective pause calculation and avoids isPaused = !visible', () => {
  const appSource = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
  assert.ok(!appSource.includes('isPaused = !visible;'), 'app.js must not unconditionally overwrite isPaused with !visible');
  assert.match(appSource, /isUserPaused/, 'app.js must track user pause choice');
});

test('R4: src/app.js suspends gameLoop requestAnimationFrame when hidden and resumes when visible', () => {
  const appSource = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
  assert.ok(appSource.includes('scheduleGameLoop'), 'app.js must define or use scheduleGameLoop');
  assert.ok(appSource.includes('cancelAnimationFrame'), 'app.js must cancel active RAF when hiding');
  assert.match(appSource, /if\s*\(!isVisible\)\s*{\s*return;?\s*}/, 'gameLoop must return early when isVisible is false');

  // Verify lifecycle logic via isolated simulation
  let rafId = null;
  let isVisible = true;
  let rafCallCount = 0;
  let cancelCallCount = 0;
  let lastTime = 0;
  let updateCount = 0;

  function fakeRaf(cb) {
    rafCallCount++;
    return rafCallCount;
  }
  function fakeCancelRaf(id) {
    cancelCallCount++;
  }

  function scheduleGameLoop() {
    if (rafId === null && isVisible) {
      rafId = fakeRaf(gameLoop);
    }
  }

  function gameLoop(currentTime) {
    rafId = null;
    if (!isVisible) {
      return;
    }
    updateCount++;
    scheduleGameLoop();
  }

  // 1. Initial schedule while visible
  scheduleGameLoop();
  assert.equal(rafCallCount, 1);
  assert.notEqual(rafId, null);

  // 2. Hide pet: cancels active RAF and sets rafId to null
  isVisible = false;
  if (rafId !== null) {
    fakeCancelRaf(rafId);
    rafId = null;
  }
  assert.equal(cancelCallCount, 1);
  assert.equal(rafId, null);

  // Calling scheduleGameLoop while hidden should NOT schedule RAF
  scheduleGameLoop();
  assert.equal(rafCallCount, 1, 'No RAF scheduled while hidden');

  // If a stale frame executes while hidden, it returns early and does not schedule next frame
  gameLoop(100);
  assert.equal(updateCount, 0, 'No updates run while hidden');
  assert.equal(rafCallCount, 1, 'gameLoop must not request next frame while hidden');

  // 3. Show pet: resets lastTime and resumes scheduleGameLoop
  isVisible = true;
  scheduleGameLoop();
  assert.equal(rafCallCount, 2, 'RAF resumed on show');
  assert.notEqual(rafId, null);

  // Duplicate calls to scheduleGameLoop do not create concurrent loops
  scheduleGameLoop();
  assert.equal(rafCallCount, 2, 'Duplicate schedule call must not schedule another RAF');
});

test('startup onTogglePetVisibility push is buffered, replayed, and not overwritten by late initial snapshot', async () => {
  const appSource = fs.readFileSync(require.resolve('../src/app.js'), 'utf8');
  const localeAwaitIndex = appSource.indexOf('await window.electronAPI.getLocale()');
  const subIndex = appSource.indexOf('window.electronAPI.onTogglePetVisibility(');
  assert.ok(subIndex >= 0 && subIndex < localeAwaitIndex, 'must subscribe before startup awaits');
  assert.equal(
    appSource.split('window.electronAPI.onTogglePetVisibility(').length - 1,
    1,
    'onTogglePetVisibility must be subscribed exactly once',
  );

  const bufferStart = appSource.indexOf('let latestPetVisibilityEvent = null;');
  const bufferEnd = appSource.indexOf('// 同理，主进程在 did-finish-load');
  assert.ok(bufferStart >= 0 && bufferEnd > bufferStart, 'visibility buffer snippet boundaries must match src/app.js');
  const bufferSnippet = appSource.slice(bufferStart, bufferEnd);

  const helperStart = appSource.indexOf('const applyPetVisibility = (');
  const snapshotStart = appSource.indexOf('window.electronAPI.getPetVisibilityState()');
  const snapshotEnd = appSource.indexOf('// 系统就绪后接管 screen-info 更新');
  assert.ok(helperStart >= 0 && snapshotStart > helperStart, 'applyPetVisibility helper boundaries must match src/app.js');
  assert.ok(snapshotStart >= 0 && snapshotEnd > snapshotStart, 'initial visibility snapshot boundaries must match src/app.js');
  const helperSnippet = appSource.slice(helperStart, snapshotStart);
  const snapshotSnippet = appSource.slice(snapshotStart, snapshotEnd);

  const handlerStart = appSource.indexOf('applyPetVisibilityEvent = (visible, state) => {');
  const handlerEnd = appSource.indexOf('window.electronAPI.onSwitchSkin(');
  assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, 'visibility handler boundaries must match src/app.js');
  const handlerSnippet = appSource.slice(handlerStart, handlerEnd);

  function createVisibilityHarness(options = {}) {
    let listener = null;
    let resolveInitial = null;
    const stage = { style: { display: '' } };
    const debugHistory = [];
    const counters = { clearCalls: 0, cancelCalls: 0, scheduleCalls: 0 };
    const weatherParticleLayer = Object.hasOwn(options, 'weatherParticleLayer')
      ? options.weatherParticleLayer
      : { clear: () => { counters.clearCalls += 1; } };
    const initialRafId = Object.hasOwn(options, 'initialRafId') ? options.initialRafId : null;
    const run = new Function(
      'window',
      'document',
      'stage',
      'setDebugVisibility',
      'cancelAnimationFrame',
      'performance',
      'renderer',
      'spriteView',
      'weatherParticleLayer',
      'scheduleGameLoop',
      `let isUserPaused = false;
       let isVisible = true;
       let isPaused = false;
       let rafId = ${JSON.stringify(initialRafId)};
       let lastTime = 0;
       let yueqi = null;
       let shenjiu = null;
       const updateEffectivePause = () => { isPaused = !isVisible || isUserPaused; };
       ${bufferSnippet}
       ${helperSnippet}
       return {
         fetchInitial() { ${snapshotSnippet} },
         installHandler() { ${handlerSnippet} },
         getState: () => ({ isVisible, isUserPaused, isPaused, display: stage.style.display }),
       };`,
    );
    const harness = run(
      {
        electronAPI: {
          onTogglePetVisibility: (cb) => { listener = cb; },
          getPetVisibilityState: () => new Promise((resolve) => { resolveInitial = resolve; }),
        },
      },
      { getElementById: () => stage },
      stage,
      (visible, state) => debugHistory.push({ visible, state }),
      () => { counters.cancelCalls += 1; },
      { now: () => 100 },
      { update: () => {} },
      { update: () => {} },
      weatherParticleLayer,
      () => { counters.scheduleCalls += 1; },
    );
    return {
      harness,
      emit: (visible, state) => listener(visible, state),
      resolveInitial: (state) => resolveInitial(state),
      debugHistory,
      counters,
    };
  }

  // Case 1: early push arrives during startup await, then late initial snapshot resolves
  const early = createVisibilityHarness();
  early.harness.fetchInitial();
  early.emit(false, { visible: false, isPaused: true, reason: 'manual' });
  early.harness.installHandler();
  assert.deepEqual(early.harness.getState(), { isVisible: false, isUserPaused: true, isPaused: true, display: 'none' });
  assert.equal(early.counters.clearCalls, 1, 'hiding must clear weather particles');

  early.resolveInitial({ visible: true, isPaused: false, reason: 'visible' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    early.harness.getState(),
    { isVisible: false, isUserPaused: true, isPaused: true, display: 'none' },
    'late initial snapshot must not overwrite buffered realtime visibility event',
  );
  assert.equal(early.debugHistory.length, 1);

  // Case 2: no early push -> initial snapshot applies normally, later push updates directly
  const normal = createVisibilityHarness();
  normal.harness.fetchInitial();
  normal.harness.installHandler();
  normal.resolveInitial({ visible: false, isPaused: true, reason: 'meeting' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(normal.harness.getState(), { isVisible: false, isUserPaused: true, isPaused: true, display: 'none' });
  assert.equal(normal.counters.clearCalls, 1, 'initial hidden snapshot must clear weather particles');

  normal.emit(true, { visible: true, isPaused: false, reason: 'visible' });
  assert.deepEqual(normal.harness.getState(), { isVisible: true, isUserPaused: false, isPaused: false, display: '' });
  assert.equal(normal.counters.scheduleCalls, 1, 'showing must resume game loop');

  // Case 3: onlyOnChange skips cancel/schedule/clear when visible stays true, while syncing pause state
  const unchanged = createVisibilityHarness({ initialRafId: 42 });
  unchanged.harness.fetchInitial();
  unchanged.harness.installHandler();
  unchanged.resolveInitial({ visible: true, isPaused: true, reason: 'visible' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unchanged.harness.getState(), { isVisible: true, isUserPaused: true, isPaused: true, display: '' });
  assert.equal(unchanged.counters.cancelCalls, 0);
  assert.equal(unchanged.counters.scheduleCalls, 0);
  assert.equal(unchanged.counters.clearCalls, 0);

  // Case 4: hiding before weatherParticleLayer is created (null) does not throw
  const earlyNullLayer = createVisibilityHarness({ weatherParticleLayer: null, initialRafId: 7 });
  earlyNullLayer.harness.fetchInitial();
  earlyNullLayer.harness.installHandler();
  earlyNullLayer.resolveInitial({ visible: false, isPaused: true, reason: 'manual' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(earlyNullLayer.harness.getState(), { isVisible: false, isUserPaused: true, isPaused: true, display: 'none' });
  assert.equal(earlyNullLayer.counters.cancelCalls, 1);
});

