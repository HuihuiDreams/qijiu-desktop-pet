const assert = require('node:assert/strict');
const test = require('node:test');

const { extractBlockBody } = require('./helpers/appSource');

global.CONFIG = {
  INTERACTION_DISTANCE: 180,
  INTERACTION_COOLDOWN: 60000,
  INTERACTION_DURATION: 4000,
  PET_SIZE: 96,
  INTERACTIONS: {
    greet: { weight: 30, moodA: 1, moodB: 1, affection: 1, hungerA: 0, hungerB: 0, qiA: 0, qiB: 0, minAffection: 0 },
  },
};
const { InteractionSystem } = require('../src/systems/InteractionSystem');

class FakePet {
  constructor(x) {
    this.x = x;
    this.y = 500;
    this.targetX = x;
    this.targetY = 500;
    this.size = 96;
    this.direction = 'right';
    this.state = 'interacting';
    this.stateTimer = 4000;
    this.isDragging = false;
    this.idleTimer = 0;
    this.stats = { affection: 50, hunger: 100, qi: 100, mood: 100 };
  }
  isBusy() { return this.state !== 'idle'; }
  setState(state) { this.state = state; }
  modifyStat(key, delta) { this.stats[key] += delta; }
}

function createInteractingSystem(petA, petB) {
  const system = new InteractionSystem();
  system.isInteracting = true;
  system.interactionTimer = 2000;
  system.currentInteraction = { key: 'greet' };
  petA.setState('interacting');
  petB.setState('interacting');
  return system;
}

function createStageDeps(pets, overrides = {}) {
  const calls = { overlayCleared: 0, bubblesRemoved: 0, reminderDismissed: 0 };
  return {
    calls,
    deps: {
      pets,
      yueqi: pets[0],
      shenjiu: pets[1],
      interactionSystem: overrides.interactionSystem,
      breakReminderPresenter: 'breakReminderPresenter' in overrides
        ? overrides.breakReminderPresenter
        : { isActive: () => false, dismiss: () => { calls.reminderDismissed += 1; } },
      clearInteractionOverlay: () => { calls.overlayCleared += 1; },
      dialogBubble: { removeForPets: () => { calls.bubblesRemoved += 1; } },
      screensaverSystem: overrides.screensaverSystem || null,
      stageGeometry: overrides.stageGeometry,
      keepPetReachable: () => {},
    },
  };
}

const migratedBody = extractBlockBody('window.electronAPI.onWindowMigrated?.(');
const runWindowMigrated = new Function(
  'deps',
  'data',
  `const { breakReminderPresenter, clearInteractionOverlay, interactionSystem, dialogBubble, pets, screensaverSystem } = deps;\n${migratedBody}`,
);

const resetBody = extractBlockBody('window.electronAPI.onResetPositions(');
const runResetPositions = new Function(
  'deps',
  `const { breakReminderPresenter, clearInteractionOverlay, interactionSystem, dialogBubble, pets,
    screensaverSystem, stageGeometry, yueqi, shenjiu, keepPetReachable } = deps;\n${resetBody}`,
);

const petRendererOptionsBody = extractBlockBody('const renderer = new PetRenderer({');
const createCanStartDrag = new Function(
  'deps',
  `const { stage, keepPetReachable, getVisualScaleForPet, screensaverSystem, breakReminderPresenter, interactionSystem, interactionOverlayActive, window } = deps;
  return ({ ${petRendererOptionsBody} }).canStartDrag;`,
);

test('window migration mid-interaction does not restart the interaction on the next frame', () => {
  const pets = [new FakePet(100), new FakePet(160)];
  const interactionSystem = createInteractingSystem(...pets);
  const { deps, calls } = createStageDeps(pets, { interactionSystem });

  runWindowMigrated(deps, { offset: { x: 1920, y: 0 } });

  assert.equal(interactionSystem.isInteracting, false);
  assert.deepEqual(pets.map((pet) => [pet.x, pet.state, pet.stateTimer]), [[2020, 'idle', 0], [2080, 'idle', 0]]);
  assert.equal(calls.overlayCleared, 1);
  assert.equal(calls.bubblesRemoved, 1);

  // Both pets moved by the same offset, so they are still within interaction distance.
  const moodBefore = pets[0].stats.mood;
  assert.equal(interactionSystem.update(pets[0], pets[1], 16), null, 'no new interaction may start right after migration');
  assert.ok(interactionSystem.cooldownTimer > 0, 'the interrupted interaction must leave a cooldown');
  assert.equal(pets[0].stats.mood, moodBefore, 'interaction effects must not be applied a second time');
});

test('window migration dismisses an active break reminder', () => {
  const pets = [new FakePet(100), new FakePet(400)];
  const interactionSystem = new InteractionSystem();
  const reminderCalls = [];
  const { deps } = createStageDeps(pets, {
    interactionSystem,
    breakReminderPresenter: {
      isActive: () => true,
      dismiss: () => reminderCalls.push('dismiss'),
    },
  });

  runWindowMigrated(deps, { offset: { x: -1440, y: 0 } });

  assert.deepEqual(reminderCalls, ['dismiss']);
});

test('window migration before the break reminder presenter exists does not throw', () => {
  const pets = [new FakePet(100), new FakePet(400)];
  const { deps } = createStageDeps(pets, {
    interactionSystem: new InteractionSystem(),
    breakReminderPresenter: null,
  });

  assert.doesNotThrow(() => runWindowMigrated(deps, { offset: { x: 0, y: 900 } }));
  assert.deepEqual(pets.map((pet) => pet.y), [1400, 1400]);
});

test('reset positions mid-interaction keeps a cooldown on a narrow walk area', () => {
  const pets = [new FakePet(100), new FakePet(160)];
  const interactionSystem = createInteractingSystem(...pets);
  // A 400px walk area puts the 0.3 / 0.7 reset positions 160px apart, inside the 180px trigger distance.
  const stageGeometry = { getResetPosition: (ratio) => ({ x: ratio * 400, y: 500 }) };
  const { deps, calls } = createStageDeps(pets, { interactionSystem, stageGeometry });

  runResetPositions(deps);

  assert.equal(calls.overlayCleared, 1);
  assert.deepEqual(pets.map((pet) => [pet.state, pet.stateTimer]), [['idle', 0], ['idle', 0]]);
  assert.equal(interactionSystem.update(pets[0], pets[1], 16), null);
  assert.ok(interactionSystem.cooldownTimer > 0);
});

test('window migration and reset positions cancel an active screensaver before moving pets', () => {
  const pets = [new FakePet(100), new FakePet(160)];
  const cancelled = [];
  let active = true;
  const screensaverSystem = {
    isActive: () => active,
    cancel: (reason) => {
      cancelled.push(reason);
      active = false;
      pets[0].x = 50;
      pets[1].x = 250;
    },
  };
  const stageGeometry = { getResetPosition: (ratio) => ({ x: ratio * 1000, y: 500 }) };
  const { deps } = createStageDeps(pets, {
    interactionSystem: new InteractionSystem(),
    screensaverSystem,
    stageGeometry,
  });

  runResetPositions(deps);
  assert.deepEqual(cancelled, ['reset']);
  assert.equal(pets[0].x, 300);
  assert.equal(pets[1].x, 700);

  active = true;
  runWindowMigrated(deps, { offset: { x: 100, y: 20 } });
  assert.deepEqual(cancelled, ['reset', 'window-migrated']);
  assert.equal(pets[0].x, 150);
  assert.equal(pets[1].x, 350);
});

test('canStartDrag blocks drag during active interaction or interaction overlay', () => {
  const baseDeps = {
    stage: {},
    keepPetReachable: () => {},
    getVisualScaleForPet: () => 1,
    screensaverSystem: { isActive: () => false },
    breakReminderPresenter: { isActive: () => false },
    interactionSystem: { isInteracting: false },
    interactionOverlayActive: false,
    window: { electronAPI: {} },
  };

  assert.equal(createCanStartDrag(baseDeps)(), true);
  assert.equal(createCanStartDrag({ ...baseDeps, interactionSystem: { isInteracting: true } })(), false);
  assert.equal(createCanStartDrag({ ...baseDeps, interactionOverlayActive: true })(), false);
  assert.equal(createCanStartDrag({ ...baseDeps, screensaverSystem: { isActive: () => true } })(), false);
  assert.equal(createCanStartDrag({ ...baseDeps, breakReminderPresenter: { isActive: () => true } })(), false);
});

const gameLoopBody = extractBlockBody('function gameLoop(currentTime) {');
const GAME_LOOP_STATE = ['rafId', 'lastTime', 'migrationCooldown', 'interactionOverlayActive', 'statusUpdateTimer'];
const GAME_LOOP_DEPS = [
  'isVisible', 'isPaused', 'breakReminderPresenter', 'offlineReturnSystem', 'screensaverSystem',
  'nurtureSystemA', 'nurtureSystemB', 'yueqi', 'shenjiu', 'timeSystem', 'weatherParticleLayer',
  'weatherAwarenessSystem', 'syncBodyWeatherDataset', 'movementSystem', 'getSurfacePlatforms', 'window',
  'stageGeometry', 'MovementSystem', 'pets', 'interactionSystem', 'InteractionSystem', 'getVisualScaleForPet',
  'renderer', 'getVisualScaleForPoint', 'getDialogues', 'dialogBubble', 'getWeatherEffectScale', 'contextMenu',
  'ambientDialogueSystem', 'spriteView', 'statusBar', 'scheduleGameLoop', 'console',
];
const runGameLoop = new Function(
  'scope',
  'currentTime',
  `let { ${GAME_LOOP_STATE.join(', ')} } = scope.state;
   const { ${GAME_LOOP_DEPS.join(', ')} } = scope;
   try {
     ${gameLoopBody}
   } finally {
     Object.assign(scope.state, { ${GAME_LOOP_STATE.join(', ')} });
   }`,
);

function createGameLoopScope({ screensaverActive = false } = {}) {
  const calls = [];
  const errors = [];
  const record = (name) => (...args) => { calls.push([name, ...args]); };
  const yueqi = { id: 'yueqi', state: 'idle' };
  const shenjiu = { id: 'shenjiu', state: 'idle' };
  const scope = {
    state: { rafId: 1, lastTime: 0, migrationCooldown: 0, interactionOverlayActive: false, statusUpdateTimer: 0 },
    isVisible: true,
    isPaused: false,
    breakReminderPresenter: { isActive: () => false },
    offlineReturnSystem: { handleOfflineReturn: record('offline'), saveCurrentState: async () => {} },
    screensaverSystem: { isActive: () => screensaverActive, update: record('screensaver') },
    nurtureSystemA: { update: (pet, ms) => calls.push(['nurture', pet.id, ms]) },
    nurtureSystemB: { update: (pet, ms) => calls.push(['nurture', pet.id, ms]) },
    yueqi,
    shenjiu,
    timeSystem: { update: (ms) => { calls.push(['time', ms]); return false; } },
    weatherParticleLayer: { clear: () => {}, sync: () => {} },
    weatherAwarenessSystem: {
      updateLocalTimePhase: () => {},
      getCurrentState: () => ({ timePhase: 'day', weatherKind: 'clear' }),
    },
    syncBodyWeatherDataset: () => {},
    movementSystem: {
      setSurfacePlatforms: () => {},
      update: (pet, ms) => calls.push(['movement', pet.id, ms]),
    },
    getSurfacePlatforms: () => [],
    window: { electronAPI: {} },
    stageGeometry: { screenInfo: {} },
    MovementSystem: { getEdgeMigrationDirection: () => null },
    pets: [yueqi, shenjiu],
    interactionSystem: { isInteracting: false, update: () => null },
    InteractionSystem: { getMinimumInteractionXDistance: () => 96 },
    getVisualScaleForPet: () => 1,
    renderer: { update: () => {}, hideOverlay: () => {} },
    getVisualScaleForPoint: () => 1,
    getDialogues: () => ({}),
    dialogBubble: { removeForPets: () => {} },
    getWeatherEffectScale: () => 1,
    contextMenu: {},
    ambientDialogueSystem: { update: record('ambient') },
    spriteView: { update: (pet, ms) => calls.push(['sprite', pet.id, ms]) },
    statusBar: { update: () => {} },
    scheduleGameLoop: () => {},
    console: { error: (...args) => errors.push(args) },
  };
  return { scope, calls, errors };
}

function deltasFor(calls, name) {
  return calls.filter((call) => call[0] === name).map((call) => call[call.length - 1]);
}

test('game loop clamps motion and sprite steps to 100ms during a non-sleep stall', () => {
  const { scope, calls, errors } = createGameLoopScope();
  scope.state.lastTime = 1000;

  runGameLoop(scope, 6000);

  assert.deepEqual(errors, []);
  assert.deepEqual(deltasFor(calls, 'movement'), [100, 100]);
  assert.deepEqual(deltasFor(calls, 'sprite'), [100, 100]);
  assert.deepEqual(deltasFor(calls, 'nurture'), [5000, 5000], 'stat timers keep real elapsed time');
  assert.deepEqual(deltasFor(calls, 'time'), [5000]);
  assert.deepEqual(deltasFor(calls, 'offline'), []);
  assert.equal(scope.state.lastTime, 6000);
});

test('game loop clamps screensaver motion during a stall', () => {
  const { scope, calls, errors } = createGameLoopScope({ screensaverActive: true });
  scope.state.lastTime = 1000;

  runGameLoop(scope, 3000);

  assert.deepEqual(errors, []);
  assert.deepEqual(deltasFor(calls, 'screensaver'), [100]);
  assert.deepEqual(deltasFor(calls, 'movement'), []);
});

test('game loop hands sleep-sized gaps to offline return and steps one normal frame', () => {
  const { scope, calls, errors } = createGameLoopScope();
  scope.state.lastTime = 1000;

  runGameLoop(scope, 71000);

  assert.deepEqual(errors, []);
  assert.deepEqual(deltasFor(calls, 'offline'), [70000]);
  assert.deepEqual(deltasFor(calls, 'movement'), [16, 16]);
  assert.deepEqual(deltasFor(calls, 'nurture'), [16, 16]);
});

test('game loop executes queuedAction via contextMenu.handleAction without mutating contextMenu.nurtureSystem', () => {
  const { scope, errors } = createGameLoopScope();
  scope.state.lastTime = 1000;
  scope.shenjiu.queuedAction = 'feed';
  const handled = [];
  scope.contextMenu = {
    nurtureSystem: null,
    handleAction(action, pet) {
      handled.push([action, pet.id]);
    },
  };

  runGameLoop(scope, 1016);

  assert.deepEqual(errors, []);
  assert.deepEqual(handled, [['feed', 'shenjiu']]);
  assert.equal(scope.shenjiu.queuedAction, null);
  assert.equal(scope.contextMenu.nurtureSystem, null);
});

test('game loop overlay interaction reads dialogue pool via getDialogues() accessor', () => {
  const { scope, errors } = createGameLoopScope();
  scope.state.lastTime = 1000;
  let currentLocale = 'zh';
  const pools = {
    zh: { hug: { yueqi: ['小九，抱一下'], shenjiu: ['……'] } },
    en: { hug: { yueqi: ['Xiao Jiu, hug'], shenjiu: ['...'] } },
  };
  const overlayBubbles = [];
  scope.getDialogues = () => pools[currentLocale];
  scope.interactionSystem = {
    isInteracting: true,
    update: () => ({ key: 'hug', overlayKey: 'hug' }),
  };
  scope.movementSystem = {
    ...scope.movementSystem,
    clampPetToWalkAreas: () => {},
    separatePetsWithinWalkAreas: () => {},
  };
  scope.renderer = {
    update: () => {},
    hideOverlay: () => {},
    showOverlay: () => ({ x: 100, y: 100 }),
    spawnOverlayQiAura: () => {},
    showOverlayBubbles: (shenjiuText, yueqiText) => overlayBubbles.push({ shenjiuText, yueqiText }),
  };

  currentLocale = 'en';
  runGameLoop(scope, 1016);

  assert.deepEqual(errors, []);
  assert.deepEqual(overlayBubbles, [{ shenjiuText: '...', yueqiText: 'Xiao Jiu, hug' }]);
});
