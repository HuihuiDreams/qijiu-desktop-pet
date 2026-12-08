const { test } = require('node:test');
const assert = require('node:assert');
const { InteractionSystem } = require('../src/systems/InteractionSystem');

// 模拟 CONFIG
global.CONFIG = {
  INTERACTION_DISTANCE: 180,
  INTERACTION_COOLDOWN: 60000,
  INTERACTION_DURATION: 4000,
  PET_SIZE: 96,
  INTERACTIONS: {
    greet: { weight: 30, moodA: 1, moodB: 1, affection: 1, hungerA: 0, hungerB: 0, qiA: 0, qiB: 0, minAffection: 0 },
  }
};

// 简单的 Pet mock 类
class MockPet {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.size = 96;
    this.direction = 'right';
    this.state = 'idle';
    this.isDragging = false;
    this.stats = { affection: 50, hunger: 100, qi: 100, mood: 100 };
    this.idleTimer = 0;
  }
  
  isBusy() { return this.state === 'interacting'; }
  setState(state) { this.state = state; }
  modifyStat(key, delta) { this.stats[key] += delta; }
}

test('InteractionSystem - Anti-Overlap when triggered', (t) => {
  const system = new InteractionSystem();
  const petA = new MockPet();
  const petB = new MockPet();
  
  // 让两只宠物坐标完全一致（发生完全交叠）
  petA.x = 100;
  petA.y = 100;
  petB.x = 100;
  petB.y = 100;
  
  const interaction = system.update(petA, petB, 16);
  
  assert.ok(interaction !== null, 'Should trigger an interaction');
  
  // 验证防交叠机制
  const currentXDist = Math.abs(petA.x - petB.x);
  const minXDist = 96;
  
  assert.ok(currentXDist >= minXDist, `Pets should be pushed apart. Distance: ${currentXDist}`);
  
  // 验证他们仍然面对面
  if (petA.x < petB.x) {
    assert.strictEqual(petA.direction, 'right');
    assert.strictEqual(petB.direction, 'left');
  } else {
    assert.strictEqual(petA.direction, 'left');
    assert.strictEqual(petB.direction, 'right');
  }
});

test('InteractionSystem - cooldown and duration logic', () => {
  const system = new InteractionSystem();
  const petA = new MockPet();
  const petB = new MockPet();
  
  // Set interacting
  system.isInteracting = true;
  system.interactionTimer = 100;
  system.cooldownTimer = 0;
  
  // Update to decrease timer
  system.update(petA, petB, 200);
  
  assert.strictEqual(system.isInteracting, false);
  assert.strictEqual(system.currentInteraction, null);
  assert.strictEqual(petA.state, 'idle');
  assert.strictEqual(petA.idleTimer, 2000);
  assert.strictEqual(system.cooldownTimer, CONFIG.INTERACTION_COOLDOWN);
  
  // Decrease cooldown
  system.update(petA, petB, 10000);
  assert.strictEqual(system.cooldownTimer, CONFIG.INTERACTION_COOLDOWN - 10000);
});

test('InteractionSystem - pickInteraction fallback', () => {
  const system = new InteractionSystem();
  const orig = Math.random;
  Math.random = () => 1; // max roll
  const interaction = system.pickInteraction(100, new MockPet());
  assert.strictEqual(interaction.key, 'greet');
  Math.random = orig;
});

test('InteractionSystem - getPresentation shareFood overfeed', () => {
  const system = new InteractionSystem();
  const petA = new MockPet();
  const petB = new MockPet();
  petB.stats.hunger = 90;
  
  const interaction = {
    key: 'shareFood',
    hungerB: 20
  };
  
  global.window = {
    DIALOGUES: {
      throwup: {
        yueqi: ['test-y'],
        shenjiu: ['test-s']
      }
    }
  };
  
  const presentation = system.getPresentation(petA, petB, interaction);
  assert.strictEqual(presentation.overlayKey, 'throwup');
  assert.strictEqual(presentation.dialogue.yueqi, 'test-y');
  assert.strictEqual(presentation.dialogue.shenjiu, 'test-s');
  
  delete global.window;
});

test('InteractionSystem - pickPairedDialogue returns a whole pair with the same weight as one solo line', () => {
  const pool = {
    yueqi: ['solo-y1', 'solo-y2', 'solo-y3'],
    shenjiu: ['solo-s1', 'solo-s2', 'solo-s3'],
    pairs: [{ yueqi: 'pair-y', shenjiu: 'pair-s' }],
  };
  const orig = Math.random;
  try {
    // 3 句单句 + 1 组配对：roll * 4 < 1 时抽中配对
    Math.random = () => 0.24;
    assert.deepStrictEqual(InteractionSystem.pickPairedDialogue(pool), { yueqi: 'pair-y', shenjiu: 'pair-s' });

    Math.random = () => 0.25;
    assert.strictEqual(InteractionSystem.pickPairedDialogue(pool), null);
  } finally {
    Math.random = orig;
  }

  assert.strictEqual(InteractionSystem.pickPairedDialogue({ yueqi: ['a'], shenjiu: ['b'] }), null);
  assert.strictEqual(InteractionSystem.pickPairedDialogue({ yueqi: ['a'], shenjiu: ['b'], pairs: [] }), null);
  assert.strictEqual(InteractionSystem.pickPairedDialogue(null), null);
});

test('InteractionSystem - getPresentation shareFood returns the paired dialogue when the pair is drawn', () => {
  const system = new InteractionSystem();
  const petA = new MockPet();
  const petB = new MockPet();
  petB.stats.hunger = 50;
  global.window = {
    DIALOGUES: {
      shareFood: {
        yueqi: ['solo-y'],
        shenjiu: ['solo-s'],
        pairs: [{ yueqi: 'pair-y', shenjiu: 'pair-s' }],
      },
    },
  };
  const orig = Math.random;
  try {
    Math.random = () => 0;
    const presentation = system.getPresentation(petA, petB, { key: 'shareFood', hungerB: 20 });
    assert.strictEqual(presentation.overlayKey, 'shareFood');
    assert.deepStrictEqual(presentation.dialogue, { yueqi: 'pair-y', shenjiu: 'pair-s' });

    Math.random = () => 0.99;
    assert.strictEqual(system.getPresentation(petA, petB, { key: 'shareFood', hungerB: 20 }).dialogue, null);
  } finally {
    Math.random = orig;
    delete global.window;
  }
});

test('InteractionSystem - cancel clears interaction state cleanly', () => {
  const system = new InteractionSystem();
  system.isInteracting = true;
  system.interactionTimer = 2000;
  system.currentInteraction = { key: 'greet' };
  system.cooldownTimer = 5000;

  system.cancel();

  assert.strictEqual(system.isInteracting, false);
  assert.strictEqual(system.interactionTimer, 0);
  assert.strictEqual(system.currentInteraction, null);
  assert.strictEqual(system.cooldownTimer, 0);
});

test('InteractionSystem - night skip arms cooldown only when in range and blocks immediate retries', () => {
  const originalRandom = Math.random;
  try {
    const system = new InteractionSystem();
    const petA = new MockPet();
    const petB = new MockPet();
    petA.timePhase = 'night';
    petB.timePhase = 'night';

    // Distant pets at night must NOT arm cooldownTimer
    petA.x = 0;
    petB.x = 500;
    Math.random = () => 0.1;
    assert.strictEqual(system.update(petA, petB, 16), null);
    assert.strictEqual(system.cooldownTimer, 0);

    // Move pets within interaction range; night skip arms cooldownTimer
    petB.x = 100;
    assert.strictEqual(system.update(petA, petB, 16), null);
    assert.strictEqual(system.cooldownTimer, CONFIG.INTERACTION_COOLDOWN * 0.5);

    // Consecutive 16ms frame with Math.random() = 0.9 stays blocked while cooldownTimer > 0
    Math.random = () => 0.9;
    assert.strictEqual(system.update(petA, petB, 16), null);
    assert.strictEqual(system.isInteracting, false);

    // Once cooldownTimer elapses, interaction triggers normally
    const result = system.update(petA, petB, system.cooldownTimer);
    assert.ok(result !== null);
    assert.strictEqual(result.key, 'greet');
  } finally {
    Math.random = originalRandom;
  }
});

test('InteractionSystem - visualScale scales getDistance, trigger threshold, and anti-overlap distance', () => {
  // 0.67 scale shrinks trigger threshold (180 * 0.67 = 120.6) and anti-overlap (96 * 0.67 = 64.32)
  const smallSystem = new InteractionSystem({ getVisualScaleForPet: () => 0.67 });
  const smallA = new MockPet();
  const smallB = new MockPet();
  smallA.x = 0;
  smallB.x = 130; // < 180 unscaled, but >= 120.6 scaled
  assert.strictEqual(smallSystem.update(smallA, smallB, 16), null);

  smallB.x = 0; // overlap
  const smallInteraction = smallSystem.update(smallA, smallB, 16);
  assert.ok(smallInteraction !== null);
  const expectedSmallMinX = 96 * 0.67;
  assert.ok(Math.abs(Math.abs(smallA.x - smallB.x) - expectedSmallMinX) < 1e-6);
  assert.ok(
    Math.abs(
      InteractionSystem.getMinimumInteractionXDistance(smallA, smallB, () => 0.67) - expectedSmallMinX,
    ) < 1e-6,
  );

  // 1.5 scale expands trigger threshold (180 * 1.5 = 270) and anti-overlap (96 * 1.5 = 144)
  const largeSystem = new InteractionSystem({ getVisualScaleForPet: () => 1.5 });
  const largeA = new MockPet();
  const largeB = new MockPet();
  largeA.x = 0;
  largeB.x = 220; // > 180 unscaled, but < 270 scaled
  const largeInteraction = largeSystem.update(largeA, largeB, 16);
  assert.ok(largeInteraction !== null);
  assert.strictEqual(
    InteractionSystem.getMinimumInteractionXDistance(largeA, largeB, () => 1.5),
    96 * 1.5,
  );

  // Mixed scales (0.67 vs 1.5): getDistance uses each pet's own visual center
  const mixedScaleFn = (pet) => (pet === largeA ? 0.67 : 1.5);
  const mixedSystem = new InteractionSystem({ getVisualScaleForPet: mixedScaleFn });
  largeA.state = 'idle';
  largeB.state = 'idle';
  largeA.x = 0;
  largeA.y = 0;
  largeB.x = 100;
  largeB.y = 0;
  const expectedCenterDist = Math.hypot(
    (100 + (96 * 1.5) / 2) - (0 + (96 * 0.67) / 2),
    (0 + (96 * 1.5) / 2) - (0 + (96 * 0.67) / 2),
  );
  assert.ok(Math.abs(mixedSystem.getDistance(largeA, largeB) - expectedCenterDist) < 1e-6);
  assert.strictEqual(
    InteractionSystem.getMinimumInteractionXDistance(largeA, largeB, mixedScaleFn),
    96 * 1.5,
  );
});

test('InteractionSystem.interrupt() keeps a cooldown instead of clearing it', () => {
  const system = new InteractionSystem();
  system.isInteracting = true;
  system.interactionTimer = 1500;
  system.currentInteraction = { key: 'greet' };
  system.interrupt();
  assert.strictEqual(system.isInteracting, false);
  assert.strictEqual(system.currentInteraction, null);
  assert.strictEqual(system.cooldownTimer, CONFIG.INTERACTION_COOLDOWN, 'an interrupted interaction starts a full cooldown');

  system.cooldownTimer = 1234;
  system.interrupt();
  assert.strictEqual(system.cooldownTimer, 1234, 'an idle system keeps its remaining cooldown');
});

test('InteractionSystem - accepts deps object with getVisualScaleForPet and getDialogues without global window', () => {
  const originalWindow = global.window;
  delete global.window;
  try {
    let locale = 'zh';
    const dialoguesByLocale = {
      zh: { throwup: { yueqi: ['中文关心'], shenjiu: ['中文呕吐'] } },
      ja: { throwup: { yueqi: ['日本語心配'], shenjiu: ['日本語吐き気'] } },
    };
    const system = new InteractionSystem({
      getVisualScaleForPet: () => 1.5,
      getDialogues: () => dialoguesByLocale[locale],
    });
    const petA = new MockPet();
    const petB = new MockPet();
    petB.stats.hunger = 95;

    assert.strictEqual(system.getDistance(petA, petB), 0);
    assert.deepStrictEqual(
      system.getPresentation(petA, petB, { key: 'shareFood', hungerB: 10 }),
      { overlayKey: 'throwup', dialogue: { yueqi: '中文关心', shenjiu: '中文呕吐' } },
    );

    locale = 'ja';
    assert.deepStrictEqual(
      system.getPresentation(petA, petB, { key: 'shareFood', hungerB: 10 }),
      { overlayKey: 'throwup', dialogue: { yueqi: '日本語心配', shenjiu: '日本語吐き気' } },
    );
  } finally {
    global.window = originalWindow;
  }
});
