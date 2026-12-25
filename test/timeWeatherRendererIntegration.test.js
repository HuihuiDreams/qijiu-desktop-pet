const test = require('node:test');
const assert = require('node:assert');
const { SpriteView } = require('../src/pet/SpriteView.js');
const { MovementSystem } = require('../src/systems/MovementSystem.js');
const { InteractionSystem } = require('../src/systems/InteractionSystem.js');
const WeatherAwarenessSystem = require('../src/systems/WeatherAwarenessSystem.js');
const { DialogBubble } = require('../src/ui/DialogBubble.js');

// Mock Pet
class MockPet {
  constructor(id) {
    this.id = id;
    this.state = 'idle';
    this.timePhase = 'day';
    this.direction = 'left';
    this.stats = { affection: 50, hunger: 80, qi: 80, mood: 80 };
    this.x = 100;
    this.y = 100;
    this.size = 100;
    this.targetX = 100;
    this.targetY = 100;
    this.idleTimer = 0;
  }
  isHungry() { return this.stats.hunger < 25; }
  isLowQi() { return this.stats.qi < 20; }
  isLowMood() { return this.stats.mood < 25; }
  isBusy() { return ['eating', 'sleeping', 'meditating', 'interacting'].includes(this.state); }
  setState(state) { this.state = state; }
  modifyStat(statName, value) {}
}

global.CONFIG = {
  IDLE_DURATION_MIN: 1000,
  IDLE_DURATION_MAX: 2000,
  INTERACTION_DISTANCE: 180,
  INTERACTIONS: {
    greet: { weight: 100, moodA: 1, moodB: 1, affection: 1, minAffection: 0 }
  }
};

test('Time Weather Renderer Integration', async (t) => {
  await t.test('SpriteView: renders sleeping sprite during night when idle', () => {
    const sv = new SpriteView();
    const pet = new MockPet('yueqi');

    // Day time + Idle -> Normal Idle
    pet.timePhase = 'day';
    pet.state = 'idle';
    assert.strictEqual(sv._resolveStateKey(pet), 'idle');
    assert.strictEqual(sv._resolveResource(pet).type, 'emoji'); // default fallback if no image

    // Night time + Idle -> Sleeping
    pet.timePhase = 'night';
    assert.strictEqual(sv._resolveStateKey(pet), 'sleeping');
    assert.strictEqual(sv._resolveResource(pet).src, 'pet-asset://skin/default/left_sleep.webp');

    // Evening + Idle -> Normal Idle
    pet.timePhase = 'evening';
    assert.strictEqual(sv._resolveStateKey(pet), 'idle');

    // Night time + Walking -> Walking (Sleeping should not override active states)
    pet.timePhase = 'night';
    pet.state = 'walking';
    assert.strictEqual(sv._resolveStateKey(pet), 'walkingLeft');
  });

  await t.test('MovementSystem: lowers movement frequency during night', () => {
    const ms = new MovementSystem(1920, 1080);
    const pet = new MockPet('yueqi');
    
    // We mock random to always trigger the 70% threshold
    const originalRandom = Math.random;
    
    // Test: night time falls into the 70% chance to sleep more
    Math.random = () => 0.1; 
    pet.timePhase = 'night';
    pet.state = 'idle';
    pet.idleTimer = 0;
    ms.update(pet, 16);
    assert.strictEqual(pet.state, 'idle', 'Pet should stay idle during night when random < 0.7');
    assert.ok(pet.idleTimer > 0, 'Idle timer should be extended');

    // Test: evening time should walk
    pet.timePhase = 'evening';
    pet.state = 'idle';
    pet.idleTimer = 0;
    ms.update(pet, 16);
    assert.strictEqual(pet.state, 'walking', 'Pet should start walking during evening');

    Math.random = originalRandom;
  });

  await t.test('InteractionSystem: lowers interaction frequency during night', () => {
    const is = new InteractionSystem();
    const petA = new MockPet('yueqi');
    const petB = new MockPet('shenjiu');

    // Set close enough to interact
    petA.x = 100;
    petB.x = 100;

    const originalRandom = Math.random;

    // Test: night time falls into 50% chance to skip interaction and arms cooldown backoff
    Math.random = () => 0.1;
    petA.timePhase = 'night';
    let result = is.update(petA, petB, 16);
    assert.strictEqual(result, null, 'Should skip interaction at night when random < 0.5');
    assert.ok(is.cooldownTimer > 0, 'Night skip should arm cooldownTimer');

    // Second 16ms night frame even with random = 0.9 stays blocked by backoff
    Math.random = () => 0.9;
    result = is.update(petA, petB, 16);
    assert.strictEqual(result, null, 'Night skip backoff should block immediate retry');

    // Clear cooldown before testing evening interaction
    is.cooldownTimer = 0;

    // Test: evening time does not skip
    petA.timePhase = 'evening';
    result = is.update(petA, petB, 16);
    assert.ok(result !== null, 'Should trigger interaction during evening');
    assert.strictEqual(result.key, 'greet');

    Math.random = originalRandom;
  });

  await t.test('WeatherAwarenessSystem: payload sets and clears correctly', () => {
    const config = {};
    const was = new WeatherAwarenessSystem(config);

    // default
    assert.strictEqual(was.getCurrentState().weatherKind, 'unknown');

    // apply valid payload
    was.setWeatherPayload({ active: true, stale: false, timePhase: 'night', weatherKind: 'rain', intensity: 'heavy' });
    let state = was.getCurrentState();
    assert.strictEqual(state.weatherKind, 'rain');
    assert.strictEqual(state.timePhase, 'night');
    assert.strictEqual(state.intensity, 'heavy');

    was.setWeatherPayload({ active: true, stale: false, weatherCode: 0, windSpeed: 20, windGusts: 0 });
    state = was.getCurrentState();
    assert.strictEqual(state.weatherKind, 'windy');
    assert.strictEqual(state.windIntensity, 'normal');

    was.setWeatherPayload({ active: true, stale: false, weatherKind: 'rain', windIntensity: 'heavy' });
    state = was.getCurrentState();
    assert.strictEqual(state.weatherKind, 'rain');
    assert.strictEqual(state.windIntensity, 'heavy');

    // clear payload
    was.setWeatherPayload({ active: false });
    state = was.getCurrentState();
    assert.strictEqual(state.weatherKind, 'unknown');
    // timePhase should fallback to local (which will be morning/day/etc depending on Date, but default is "day" if not initialized)
  });

  await t.test('DialogBubble: shows weather chatter', () => {
    // Setup globals
    global.DIALOGUES = {
      idle: { yueqi: ['idle yueqi'], shenjiu: ['idle shenjiu'] },
      weather_rain: { yueqi: ['rain yueqi'] }
    };
    global.CONFIG = { INTERACTION_DURATION: 3000 };

    // Need a dummy document and element
    global.document = {
      createElement: (tag) => {
        return {
          className: '',
          textContent: '',
          style: {},
          classList: { add: () => {} },
          appendChild: () => {},
          remove: () => {}
        };
      }
    };

    const db = new DialogBubble();
    const pet = new MockPet('yueqi');
    pet.element = global.document.createElement('div');
    pet.weatherKind = 'rain';

    const originalRandom = Math.random;
    
    // Test: 30% chance triggers weather dialogue
    Math.random = () => 0.1; // < 0.3
    db.showIdleChatter(pet);
    const bubbleText = db.activeBubbles.get('yueqi')?.textContent;
    assert.strictEqual(bubbleText, 'rain yueqi', 'Should show rain dialogue when random < 0.3');

    // Reset
    db.remove('yueqi');

    // Test: normal fallback if > 0.3
    Math.random = () => 0.5; // > 0.3
    db.showIdleChatter(pet);
    const bubbleText2 = db.activeBubbles.get('yueqi')?.textContent;
    assert.strictEqual(bubbleText2, 'idle yueqi', 'Should fallback to normal idle when random > 0.3');

    Math.random = originalRandom;
  });

  await t.test('gameLoop clears weatherParticleLayer when break reminder is active or paused', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const appSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
    const marker = 'function gameLoop(currentTime) {';
    const start = appSource.indexOf(marker);
    assert.ok(start >= 0, 'gameLoop must exist in src/app.js');
    const bodyStart = start + marker.length;
    let depth = 1;
    let i = bodyStart;
    while (i < appSource.length && depth > 0) {
      if (appSource[i] === '{') depth += 1;
      else if (appSource[i] === '}') depth -= 1;
      i += 1;
    }
    const gameLoopBody = appSource.slice(bodyStart, i - 1);
    const stateKeys = ['rafId', 'lastTime', 'migrationCooldown', 'interactionOverlayActive', 'statusUpdateTimer'];
    const depKeys = [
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
      `let { ${stateKeys.join(', ')} } = scope.state;
       const { ${depKeys.join(', ')} } = scope;
       try { ${gameLoopBody} } finally { Object.assign(scope.state, { ${stateKeys.join(', ')} }); }`,
    );

    const events = [];
    const yueqi = new MockPet('yueqi');
    const shenjiu = new MockPet('shenjiu');
    const scope = {
      state: { rafId: 1, lastTime: 0, migrationCooldown: 0, interactionOverlayActive: false, statusUpdateTimer: 0 },
      isVisible: true,
      isPaused: false,
      breakReminderPresenter: { isActive: () => false },
      offlineReturnSystem: { handleOfflineReturn: () => {}, saveCurrentState: async () => {} },
      screensaverSystem: { isActive: () => false, update: () => {} },
      nurtureSystemA: { update: () => {} },
      nurtureSystemB: { update: () => {} },
      yueqi,
      shenjiu,
      timeSystem: { update: () => false },
      weatherParticleLayer: {
        sync: (_state, opts) => events.push(['sync', opts.visible]),
        clear: () => events.push(['clear']),
      },
      weatherAwarenessSystem: {
        updateLocalTimePhase: () => {},
        getCurrentState: () => ({ timePhase: 'day', weatherKind: 'rain' }),
      },
      syncBodyWeatherDataset: () => {},
      movementSystem: { setSurfacePlatforms: () => {}, update: () => {} },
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
      ambientDialogueSystem: { update: () => {} },
      spriteView: { update: () => {} },
      statusBar: { update: () => {} },
      scheduleGameLoop: () => {},
      console: { error: (err) => { throw err; } },
    };

    // Active normal frame syncs particles with visible: true
    runGameLoop(scope, 16);
    assert.deepStrictEqual(events, [['sync', true]]);

    // Break reminder active clears weather particles
    events.length = 0;
    scope.breakReminderPresenter = { isActive: () => true };
    runGameLoop(scope, 32);
    assert.deepStrictEqual(events, [['clear']]);

    // Paused clears weather particles
    events.length = 0;
    scope.breakReminderPresenter = { isActive: () => false };
    scope.isPaused = true;
    runGameLoop(scope, 48);
    assert.deepStrictEqual(events, [['clear']]);
  });
});
