const assert = require('node:assert/strict');
const test = require('node:test');

global.CONFIG = {
  WALK_TARGET_MARGIN: 0,
  TASKBAR_HEIGHT: 0,
  MOVE_SPEED: 1,
};

const { MovementSystem } = require('../src/systems/MovementSystem');

test('walking direction is set before the first walking frame renders', () => {
  const movementSystem = new MovementSystem(400, 300);
  const pet = {
    x: 100,
    y: 100,
    size: 96,
    speed: 1,
    state: 'idle',
    direction: 'left',
    idleTimer: 0,
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  movementSystem.randomTarget = (targetPet) => {
    targetPet.targetX = 180;
    targetPet.targetY = 100;
  };

  movementSystem.update(pet, 16);

  assert.equal(pet.state, 'walking');
  assert.equal(pet.direction, 'right');
});

test('random targets stay inside one visible display area', () => {
  const movementSystem = new MovementSystem(3200, 1080, [
    { x: 0, y: 0, width: 1920, height: 1080 },
    { x: 1920, y: 300, width: 1280, height: 720 },
  ]);
  const pet = { size: 96 };

  for (let i = 0; i < 200; i += 1) {
    movementSystem.randomTarget(pet);
    const targetIsVisible = movementSystem.getWalkAreas().some((area) => (
      pet.targetX >= area.x
      && pet.targetY >= area.y
      && pet.targetX + pet.size <= area.x + area.width
      && pet.targetY + pet.size <= area.y + area.height
    ));

    assert.equal(targetIsVisible, true);
  }
});

test('walk area scale ratios survive normalization', () => {
  const movementSystem = new MovementSystem(3640, 1920, [
    { x: 0, y: 0, width: 2560, height: 1392, scaleRatio: 1 },
    { x: 2560, y: 0, width: 720, height: 1248, scaleRatio: 2 / 3 },
  ]);

  assert.deepEqual(movementSystem.getWalkAreas(), [
    { x: 0, y: 0, width: 2560, height: 1392, scaleRatio: 1 },
    { x: 2560, y: 0, width: 720, height: 1248, scaleRatio: 2 / 3 },
  ]);
});

test('walk area primary flag survives normalization', () => {
  const movementSystem = new MovementSystem(4480, 1440, [
    { x: 0, y: 0, width: 1920, height: 1040, scaleRatio: 1, isPrimary: true },
    { x: 1920, y: 0, width: 2560, height: 1400, scaleRatio: 1 },
  ]);

  assert.deepEqual(movementSystem.getWalkAreas(), [
    { x: 0, y: 0, width: 1920, height: 1040, scaleRatio: 1, isPrimary: true },
    { x: 1920, y: 0, width: 2560, height: 1400, scaleRatio: 1 },
  ]);
});

test('walking speed follows the current display scale ratio', () => {
  const movementSystem = new MovementSystem(3640, 1920, [
    { x: 0, y: 0, width: 2560, height: 1392, scaleRatio: 1 },
    { x: 2560, y: 0, width: 720, height: 1248, scaleRatio: 2 / 3 },
  ]);
  const pet = {
    x: 2600,
    y: 120,
    targetX: 2800,
    targetY: 120,
    targetArea: { x: 2560, y: 0, width: 720, height: 1248, scaleRatio: 2 / 3 },
    size: 96,
    speed: 12,
    direction: 'right',
  };

  movementSystem.moveTowardTarget(pet, 16.666);

  assert.equal(pet.x, 2608);
  assert.equal(pet.y, 120);
});

test('macOS edge migration triggers at the walk target margin near an adjacent display', () => {
  const pet = {
    x: 1824,
    y: 200,
    targetX: 1824,
    targetY: 200,
    size: 96,
    state: 'walking',
    direction: 'right',
    isDragging: false,
  };

  assert.equal(
    MovementSystem.getEdgeMigrationDirection(
      pet,
      1920,
      1080,
      { right: true },
      { edgeThreshold: 5, walkTargetMargin: 60 },
    ),
    'right',
  );
});

test('pets are clamped back to the nearest visible display area', () => {
  const movementSystem = new MovementSystem(3200, 1080, [
    { x: 0, y: 0, width: 1920, height: 1080 },
    { x: 1920, y: 300, width: 1280, height: 720 },
  ]);
  const pet = { x: 2500, y: 80, size: 96 };

  movementSystem.clampPetToWalkAreas(pet);

  assert.equal(pet.y >= 300, true);
  assert.equal(pet.x >= 1920, true);
  assert.equal(pet.x + pet.size <= 3200, true);
});

test('walking between separated displays bridges the invisible coordinate gap', () => {
  const movementSystem = new MovementSystem(4920, 1920, [
    { x: 0, y: 0, width: 2560, height: 1392 },
    { x: 3840, y: 0, width: 1080, height: 1872 },
  ]);
  const pet = {
    x: 2500,
    y: 120,
    targetX: 4100,
    targetY: 120,
    targetArea: { x: 3840, y: 0, width: 1080, height: 1872 },
    size: 96,
    speed: 100,
    direction: 'right',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.equal(pet.x, 3840);
  assert.equal(pet.y, 120);
  assert.equal(pet.direction, 'right');
});

test('movement clamps stale out-of-area targets back inside the visible display', () => {
  const movementSystem = new MovementSystem(3640, 1920, [
    { x: 0, y: 0, width: 2560, height: 1392 },
    { x: 2560, y: 0, width: 1080, height: 1872 },
  ]);
  const pet = {
    x: 3500,
    y: 120,
    targetX: 3800,
    targetY: 120,
    targetArea: { x: 2560, y: 0, width: 1080, height: 1872 },
    size: 96,
    speed: 10,
    direction: 'right',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.equal(pet.x + pet.size <= 3640, true);
  assert.equal(pet.y + pet.size <= 1872, true);
});

test('movement ignores cached target areas that no longer match current displays', () => {
  const movementSystem = new MovementSystem(3640, 1920, [
    { x: 0, y: 0, width: 2560, height: 1392 },
    { x: 2560, y: 0, width: 1080, height: 1392 },
  ]);
  const pet = {
    x: 3000,
    y: 1200,
    targetX: 3200,
    targetY: 1800,
    targetArea: { x: 2560, y: 0, width: 1080, height: 1872 },
    size: 96,
    speed: 100,
    direction: 'right',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.deepEqual(pet.targetArea, { x: 2560, y: 0, width: 1080, height: 1392, scaleRatio: 1 });
  assert.equal(pet.targetY + pet.size <= 1392, true);
  assert.equal(pet.y + pet.size <= 1392, true);
});

test('movement clamps cached targets to the right and bottom edges of a display', () => {
  const movementSystem = new MovementSystem(3640, 1920, [
    { x: 0, y: 0, width: 2560, height: 1392 },
    { x: 2560, y: 0, width: 1080, height: 1872 },
  ]);
  const pet = {
    x: 3500,
    y: 1810,
    targetX: 3700,
    targetY: 1900,
    targetArea: { x: 2560, y: 0, width: 1080, height: 1872 },
    size: 96,
    speed: 10,
    direction: 'right',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.equal(pet.targetX, 3544);
  assert.equal(pet.targetY, 1776);
  assert.equal(pet.x + pet.size <= 3640, true);
  assert.equal(pet.y + pet.size <= 1872, true);
});

test('walking from a secondary display back to the primary display is not clamped at the seam', () => {
  const movementSystem = new MovementSystem(3640, 1920, [
    { x: 0, y: 0, width: 2560, height: 1392 },
    { x: 2560, y: 0, width: 1080, height: 1872 },
  ]);
  const pet = {
    x: 2560,
    y: 120,
    targetX: 2400,
    targetY: 120,
    targetArea: { x: 0, y: 0, width: 2560, height: 1392 },
    size: 96,
    speed: 10,
    direction: 'left',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.equal(pet.x < 2560, true);
  assert.equal(pet.x + pet.size > 2560, true);
});

test('idle pets choose active window platforms when available', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  movementSystem.setActivePlatform({
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  });
  const pet = { size: 96 };

  const originalRandom = Math.random;
  Math.random = () => 0;

  try {
    movementSystem.randomTarget(pet);
  } finally {
    Math.random = originalRandom;
  }

  assert.deepEqual(pet.targetArea, {
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    scaleRatio: 1,
    source: 'active-window-top',
  });
  assert.equal(pet.targetX >= 120, true);
  assert.equal(pet.targetX + pet.size <= 920, true);
  assert.equal(pet.targetY, 4);
  assert.equal(pet.targetY + pet.size, 100);
});

test('idle pets already on active window platforms keep walking along the edge on the 70 percent roll', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  const platform = {
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  };
  movementSystem.setActivePlatform(platform);
  const pet = {
    x: 400,
    y: 4,
    targetArea: platform,
    size: 96,
  };

  const rolls = [0.69, 0.5, 0.5];
  const originalRandom = Math.random;
  Math.random = () => rolls.shift() ?? 0.5;

  try {
    movementSystem.randomTarget(pet);
  } finally {
    Math.random = originalRandom;
  }

  assert.equal(pet.targetArea.source, 'active-window-top');
  assert.equal(pet.targetX >= 120, true);
  assert.equal(pet.targetX + pet.size <= 920, true);
  assert.equal(pet.targetY, 4);
  assert.equal(pet.targetY + pet.size, 100);
});

test('idle pets sitting on an active window platform keep walking after the active sample expires', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  const platform = {
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  };
  movementSystem.setActivePlatform(platform);
  const pet = {
    x: 400,
    y: 4,
    targetArea: platform,
    size: 96,
    speed: 1,
  };
  movementSystem.setActivePlatform(null);

  const rolls = [0.69, 0.5, 0.5];
  const originalRandom = Math.random;
  Math.random = () => rolls.shift() ?? 0.5;

  try {
    movementSystem.randomTarget(pet);
  } finally {
    Math.random = originalRandom;
  }

  assert.equal(pet.targetArea.source, 'active-window-top');
  assert.equal(pet.targetX >= 120, true);
  assert.equal(pet.targetX + pet.size <= 920, true);
  assert.equal(pet.targetY, 4);
});

test('idle pets skip active window platforms when the 70 percent roll misses', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  movementSystem.setActivePlatform({
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  });
  const pet = { size: 96 };

  const rolls = [0.7, 0, 0, 0];
  const originalRandom = Math.random;
  Math.random = () => rolls.shift() ?? 0;

  try {
    movementSystem.randomTarget(pet);
  } finally {
    Math.random = originalRandom;
  }

  assert.equal(pet.targetArea.source, undefined);
  assert.equal(pet.targetY >= 0, true);
  assert.equal(pet.targetY + pet.size <= 1040, true);
  assert.notEqual(pet.targetY, 4);
});

test('active window platform arrivals land pets on the platform foot line', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  const platform = {
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  };
  movementSystem.setActivePlatform(platform);
  const pet = {
    x: 500,
    y: 300,
    targetX: 500,
    targetY: 4,
    targetArea: platform,
    size: 96,
    speed: 1000,
    direction: 'left',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.equal(pet.y, 4);
  assert.equal(pet.y + pet.size, 100);
});

test('near-screen-top active window platforms are ignored when pets cannot fit above them', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  movementSystem.setActivePlatform({
    x: 0,
    y: 0,
    width: 1920,
    height: 24,
    source: 'active-window-top',
  });
  const pet = { size: 96 };

  movementSystem.randomTarget(pet);

  assert.equal(pet.targetArea.source, undefined);
  assert.equal(pet.targetY >= 0, true);
  assert.equal(pet.targetY + pet.size <= 1040, true);
});

test('stale near-screen-top active window targets fall back to visible walk areas', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  const pet = {
    x: 600,
    y: 20,
    targetX: 600,
    targetY: -84,
    targetArea: {
      x: 0,
      y: 0,
      width: 1920,
      height: 24,
      source: 'active-window-top',
    },
    size: 96,
    speed: 10,
    direction: 'left',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.equal(pet.targetArea.source, undefined);
  assert.equal(pet.targetY >= 0, true);
  assert.equal(pet.y >= 0, true);
});

test('active platform removal falls back to display walk areas for new idle targets', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  movementSystem.setActivePlatform({
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  });
  movementSystem.setActivePlatform(null);
  const pet = { size: 96 };

  movementSystem.randomTarget(pet);

  assert.equal(pet.targetArea.source, undefined);
  assert.equal(pet.targetY + pet.size <= 1040, true);
});

test('idle pets can choose taskbar platforms when no active window platform is available', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  movementSystem.setSurfacePlatforms([
    {
      x: 0,
      y: 1016,
      width: 1920,
      height: 48,
      source: 'taskbar-edge',
    },
  ]);
  const pet = { size: 96 };
  const originalRandom = Math.random;
  Math.random = () => 0;

  try {
    movementSystem.randomTarget(pet);
  } finally {
    Math.random = originalRandom;
  }

  assert.equal(pet.targetArea.source, 'taskbar-edge');
  assert.equal(pet.targetX >= 0, true);
  assert.equal(pet.targetX + pet.size <= 1920, true);
  assert.equal(pet.targetY, 944);
  assert.equal(pet.targetY + pet.size, 1040);
});

test('interaction separation survives taskbar edge clamping', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  const taskbarPlatform = {
    x: 0,
    y: 1016,
    width: 1920,
    height: 48,
    source: 'taskbar-edge',
  };
  movementSystem.setSurfacePlatforms([taskbarPlatform]);

  const petA = {
    x: 48,
    y: 944,
    targetArea: taskbarPlatform,
    size: 96,
  };
  const petB = {
    x: 0,
    y: 944,
    targetArea: taskbarPlatform,
    size: 96,
  };

  const separated = movementSystem.separatePetsWithinWalkAreas(petA, petB, 96);

  assert.equal(separated, true);
  assert.equal(Math.abs(petA.x - petB.x), 96);
  assert.equal(petA.y, 944);
  assert.equal(petB.y, 944);
  assert.equal(petA.x >= 0, true);
  assert.equal(petB.x >= 0, true);
  assert.equal(petA.x + petA.size <= 1920, true);
  assert.equal(petB.x + petB.size <= 1920, true);
});

test('active window platforms are preferred over taskbar platforms', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  movementSystem.setSurfacePlatforms([
    {
      x: 0,
      y: 1016,
      width: 1920,
      height: 48,
      source: 'taskbar-edge',
    },
    {
      x: 120,
      y: 76,
      width: 800,
      height: 48,
      source: 'active-window-top',
    },
  ]);
  const pet = { size: 96 };

  const originalRandom = Math.random;
  Math.random = () => 0;

  try {
    movementSystem.randomTarget(pet);
  } finally {
    Math.random = originalRandom;
  }

  assert.equal(pet.targetArea.source, 'active-window-top');
  assert.equal(pet.targetY, 4);
});

test('walking pets keep their cached active window target when the active window changes', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040 },
  ]);
  const oldPlatform = {
    x: 120,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  };
  const pet = {
    x: 100,
    y: 40,
    targetX: 500,
    targetY: 52,
    targetArea: oldPlatform,
    size: 96,
    speed: 10,
    direction: 'right',
  };

  movementSystem.setActivePlatform({
    x: 1000,
    y: 76,
    width: 700,
    height: 48,
    source: 'active-window-top',
  });
  movementSystem.moveTowardTarget(pet, 16);

  assert.deepEqual(pet.targetArea, oldPlatform);
  assert.equal(pet.x > 100, true);
  assert.equal(pet.x < 1000, true);
});

test('MovementSystem.setSurfacePlatforms dirty checks platform inputs and preserves array reference', () => {
  const movementSystem = new MovementSystem(1920, 1080);
  const platformsInput = [
    { x: 0, y: 1000, width: 1920, height: 40, scaleRatio: 1, source: 'taskbar-edge', isPrimary: true },
    { x: 200, y: 300, width: 800, height: 30, scaleRatio: 1, source: 'active-window-top' },
  ];

  movementSystem.setSurfacePlatforms(platformsInput);
  const firstResult = movementSystem.surfacePlatforms;
  assert.equal(firstResult.length, 2);
  assert.equal(movementSystem.activePlatform.source, 'active-window-top');

  // Call again with new array containing identical property values
  const sameContentPlatforms = [
    { x: 0, y: 1000, width: 1920, height: 40, scaleRatio: 1, source: 'taskbar-edge', isPrimary: true },
    { x: 200, y: 300, width: 800, height: 30, scaleRatio: 1, source: 'active-window-top' },
  ];
  movementSystem.setSurfacePlatforms(sameContentPlatforms);
  assert.strictEqual(movementSystem.surfacePlatforms, firstResult, 'surfacePlatforms array reference should be preserved when inputs are identical');

  // Change a coordinate
  const modifiedPlatforms = [
    { x: 0, y: 1000, width: 1920, height: 40, scaleRatio: 1, source: 'taskbar-edge', isPrimary: true },
    { x: 250, y: 300, width: 800, height: 30, scaleRatio: 1, source: 'active-window-top' },
  ];
  movementSystem.setSurfacePlatforms(modifiedPlatforms);
  assert.notStrictEqual(movementSystem.surfacePlatforms, firstResult, 'surfacePlatforms should update when coordinate changes');
  assert.equal(movementSystem.activePlatform.x, 250);

  // Clear platforms
  movementSystem.setSurfacePlatforms([]);
  assert.equal(movementSystem.surfacePlatforms.length, 0);
  assert.equal(movementSystem.activePlatform, null);
});

test('MovementSystem caches getWalkAreas and getMovementAreas until screen or surface platforms change', () => {
  const movementSystem = new MovementSystem(1920, 1080);

  const initialWalkAreas = movementSystem.getWalkAreas();
  const initialMovementAreas = movementSystem.getMovementAreas();
  const initialExcludedAreas = movementSystem.getMovementAreas({ excludeActiveWindowPlatform: true });

  assert.strictEqual(movementSystem.getWalkAreas(), initialWalkAreas);
  assert.strictEqual(movementSystem.getMovementAreas(), initialMovementAreas);
  assert.strictEqual(movementSystem.getMovementAreas({ excludeActiveWindowPlatform: true }), initialExcludedAreas);

  movementSystem.setSurfacePlatforms([
    { x: 0, y: 1000, width: 1920, height: 40, source: 'taskbar-edge', isPrimary: true },
    { x: 200, y: 300, width: 800, height: 30, source: 'active-window-top' },
  ]);

  const withSurfaceMovement = movementSystem.getMovementAreas();
  const withSurfaceExcluded = movementSystem.getMovementAreas({ excludeActiveWindowPlatform: true });
  assert.notStrictEqual(withSurfaceMovement, initialMovementAreas);
  assert.equal(withSurfaceMovement.length, 3);
  assert.equal(withSurfaceExcluded.length, 2);
  assert.strictEqual(movementSystem.getMovementAreas(), withSurfaceMovement);
  assert.strictEqual(movementSystem.getMovementAreas({ excludeActiveWindowPlatform: true }), withSurfaceExcluded);

  movementSystem.setScreenSize(2560, 1440, [
    { x: 0, y: 0, width: 2560, height: 1400, scaleRatio: 1, isPrimary: true },
  ]);
  const updatedWalkAreas = movementSystem.getWalkAreas();
  assert.notStrictEqual(updatedWalkAreas, initialWalkAreas);
  assert.notStrictEqual(movementSystem.getMovementAreas(), withSurfaceMovement);
  assert.strictEqual(movementSystem.getWalkAreas(), updatedWalkAreas);
});

test('MovementSystem.setSurfacePlatforms detects in-place changes to the same input array', () => {
  const movementSystem = new MovementSystem(1920, 1080);
  const platforms = [{ x: 200, y: 300, width: 800, height: 30, source: 'active-window-top' }];

  movementSystem.setSurfacePlatforms(platforms);
  const cachedMovementAreas = movementSystem.getMovementAreas();

  platforms[0].x = 600;
  movementSystem.setSurfacePlatforms(platforms);

  assert.equal(movementSystem.activePlatform.x, 600);
  assert.notStrictEqual(movementSystem.getMovementAreas(), cachedMovementAreas);
  assert.equal(movementSystem.getMovementAreas()[0].x, 600);
});

test('walking across an adjacent higher-DPI left display seam does not snap back right while facing left', () => {
  const movementSystem = new MovementSystem(4480, 1440, [
    { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 1.5, isPrimary: true },
    { x: 2560, y: 0, width: 1920, height: 1080, scaleRatio: 1 },
  ]);
  const pet = {
    x: 2570,
    y: 500,
    targetX: 2300,
    targetY: 500,
    targetArea: { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 1.5, isPrimary: true },
    size: 96,
    speed: 1.2,
    state: 'walking',
    direction: 'left',
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  for (let i = 0; i < 400 && pet.state === 'walking'; i += 1) {
    const prevX = pet.x;
    movementSystem.update(pet, 16.666);
    assert.ok(pet.x <= prevX, `expected westward step at frame ${i}, got ${prevX} -> ${pet.x}`);
    if (pet.state === 'walking') {
      assert.equal(pet.direction, 'left');
    }
  }

  assert.equal(pet.state, 'idle');
  assert.equal(pet.x, 2300);
});

test('walking across an adjacent lower-DPI left display seam does not snap back left while facing right', () => {
  const movementSystem = new MovementSystem(4480, 1440, [
    { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 2 / 3 },
    { x: 2560, y: 0, width: 1920, height: 1080, scaleRatio: 1, isPrimary: true },
  ]);
  const pet = {
    x: 2490,
    y: 500,
    targetX: 2700,
    targetY: 500,
    targetArea: { x: 2560, y: 0, width: 1920, height: 1080, scaleRatio: 1, isPrimary: true },
    size: 96,
    speed: 1.2,
    state: 'walking',
    direction: 'right',
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  for (let i = 0; i < 400 && pet.state === 'walking'; i += 1) {
    const prevX = pet.x;
    movementSystem.update(pet, 16.666);
    assert.ok(pet.x >= prevX, `expected eastward step at frame ${i}, got ${prevX} -> ${pet.x}`);
    if (pet.state === 'walking') {
      assert.equal(pet.direction, 'right');
    }
  }

  assert.equal(pet.state, 'idle');
  assert.equal(pet.x, 2700);
});

test('vertical movement preserves right facing direction instead of forcing left when dx is zero', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 0, y: 0, width: 1920, height: 1040, scaleRatio: 1 },
  ]);
  const pet = {
    x: 500,
    y: 300,
    targetX: 500,
    targetY: 100,
    size: 96,
    speed: 10,
    state: 'idle',
    direction: 'right',
    idleTimer: 0,
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  movementSystem.randomTarget = (targetPet) => {
    targetPet.targetX = 500;
    targetPet.targetY = 100;
  };

  movementSystem.update(pet, 16);
  assert.equal(pet.state, 'walking');
  assert.equal(pet.direction, 'right');

  movementSystem.update(pet, 16);
  assert.equal(pet.x, 500);
  assert.equal(pet.direction, 'right');
});

test('direction reflects actual horizontal displacement when arrival clamping moves a pet rightward', () => {
  const movementSystem = new MovementSystem(1920, 1080, [
    { x: 200, y: 0, width: 1720, height: 1040, scaleRatio: 1 },
  ]);
  const pet = {
    x: 100,
    y: 495,
    targetX: 100,
    targetY: 500,
    size: 96,
    speed: 10,
    state: 'walking',
    direction: 'left',
  };

  movementSystem.moveTowardTarget(pet, 16);

  assert.equal(pet.x, 200);
  assert.equal(pet.direction, 'right');
});

test('walking across an adjacent higher-DPI top display seam does not snap back downward', () => {
  const movementSystem = new MovementSystem(1920, 2160, [
    { x: 0, y: 0, width: 1920, height: 1080, scaleRatio: 1.5, isPrimary: true },
    { x: 0, y: 1080, width: 1920, height: 1080, scaleRatio: 1 },
  ]);
  const pet = {
    x: 500,
    y: 1090,
    targetX: 500,
    targetY: 900,
    targetArea: { x: 0, y: 0, width: 1920, height: 1080, scaleRatio: 1.5, isPrimary: true },
    size: 96,
    speed: 1.2,
    state: 'walking',
    direction: 'left',
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  for (let i = 0; i < 400 && pet.state === 'walking'; i += 1) {
    const prevY = pet.y;
    movementSystem.update(pet, 16.666);
    assert.ok(pet.y <= prevY, `expected northward step at frame ${i}, got ${prevY} -> ${pet.y}`);
  }

  assert.equal(pet.state, 'idle');
  assert.equal(pet.y, 900);
});

test('diagonal walk from shorter secondary display to taller higher-DPI primary display never snaps back or protrudes into void', () => {
  const walkAreas = [
    { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 1.5, isPrimary: true },
    { x: 2560, y: 0, width: 1920, height: 1080, scaleRatio: 1 },
  ];
  const movementSystem = new MovementSystem(4480, 1440, walkAreas);
  const pet = {
    x: 2580,
    y: 964,
    targetX: 2100,
    targetY: 1276,
    targetArea: walkAreas[0],
    size: 96,
    speed: 1.2,
    state: 'walking',
    direction: 'left',
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  for (let i = 0; i < 600 && pet.state === 'walking'; i += 1) {
    const prevX = pet.x;
    movementSystem.update(pet, 16.666);
    assert.ok(pet.x <= prevX, `expected non-increasing x at frame ${i}, got ${prevX} -> ${pet.x}`);
    assert.equal(pet.direction, 'left', `expected left direction at frame ${i}`);
    if (pet.x + 96 > 2560) {
      assert.ok(
        pet.y + 96 <= 1080 + 1e-7,
        `expected pet to stay above y=1080 while overlapping right display at frame ${i}, got (${pet.x}, ${pet.y})`,
      );
    }
    const visualSize = pet.size * movementSystem.getMovementScaleForPet(pet);
    if (pet.x + visualSize > 2560 + 1e-7) {
      assert.ok(pet.y + visualSize <= 1080 + 1e-7);
    }
  }

  assert.equal(pet.state, 'idle');
  assert.equal(pet.x, 2100);
  assert.equal(pet.y, 1276);
  assert.equal(pet.direction, 'left');
});

test('diagonal walks from taller primary display to shorter secondary display slide into corridor without x snap-back', () => {
  const cases = [
    {
      label: '1.5x -> 1.0x',
      walkAreas: [
        { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 1.5, isPrimary: true },
        { x: 2560, y: 0, width: 1920, height: 1080, scaleRatio: 1 },
      ],
      startX: 2400,
      startY: 1200,
      targetX: 2700,
      targetY: 964,
    },
    {
      label: '1.0x -> 1.0x',
      walkAreas: [
        { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 1, isPrimary: true },
        { x: 2560, y: 0, width: 1920, height: 1080, scaleRatio: 1 },
      ],
      startX: 2464,
      startY: 1040,
      targetX: 2700,
      targetY: 984,
    },
  ];

  for (const scenario of cases) {
    const movementSystem = new MovementSystem(4480, 1440, scenario.walkAreas);
    const pet = {
      x: scenario.startX,
      y: scenario.startY,
      targetX: scenario.targetX,
      targetY: scenario.targetY,
      targetArea: scenario.walkAreas[1],
      size: 96,
      speed: 1.2,
      state: 'walking',
      direction: 'right',
      isDragging: false,
      isBusy: () => false,
      setState(newState) {
        this.state = newState;
      },
    };

    for (let i = 0; i < 600 && pet.state === 'walking'; i += 1) {
      const prevX = pet.x;
      movementSystem.update(pet, 16.666);
      assert.ok(
        pet.x >= prevX - 1e-9,
        `${scenario.label}: expected non-decreasing x at frame ${i}, got ${prevX} -> ${pet.x}`,
      );
      assert.equal(pet.direction, 'right', `${scenario.label}: expected right direction at frame ${i}`);
      const visualSize = pet.size * movementSystem.getMovementScaleForPet(pet);
      if (pet.x + visualSize > 2560 + 1e-7) {
        assert.ok(
          pet.y + visualSize <= 1080 + 1e-7,
          `${scenario.label}: expected pet to stay out of void below right display at frame ${i}`,
        );
      }
    }

    assert.equal(pet.state, 'idle', `${scenario.label}: expected arrival at idle`);
    assert.equal(pet.x, scenario.targetX);
    assert.equal(pet.y, scenario.targetY);
    assert.equal(pet.direction, 'right');
  }
});

test('diagonal walks across vertical unequal-width mixed-DPI display seams transition cleanly in both directions', () => {
  const walkAreas = [
    { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 1.5, isPrimary: true },
    { x: 0, y: 1440, width: 1920, height: 1080, scaleRatio: 1 },
  ];

  // Top (wider, 1.5x) -> Bottom (narrower, 1.0x)
  {
    const movementSystem = new MovementSystem(2560, 2520, walkAreas);
    const pet = {
      x: 2200,
      y: 1260,
      targetX: 1600,
      targetY: 1700,
      targetArea: walkAreas[1],
      size: 96,
      speed: 1.5,
      state: 'walking',
      direction: 'left',
      isDragging: false,
      isBusy: () => false,
      setState(newState) {
        this.state = newState;
      },
    };

    for (let i = 0; i < 800 && pet.state === 'walking'; i += 1) {
      const prevX = pet.x;
      const prevY = pet.y;
      movementSystem.update(pet, 16.666);
      assert.ok(pet.y >= prevY - 1e-9, `top->bottom expected non-decreasing y at frame ${i}`);
      assert.ok(pet.x <= prevX + 1e-9, `top->bottom expected non-increasing x at frame ${i}`);
      assert.equal(pet.direction, 'left');
      const visualSize = pet.size * movementSystem.getMovementScaleForPet(pet);
      if (pet.y + visualSize > 1440 + 1e-7) {
        assert.ok(pet.x + visualSize <= 1920 + 1e-7);
      }
    }

    assert.equal(pet.state, 'idle');
    assert.equal(pet.x, 1600);
    assert.equal(pet.y, 1700);
  }

  // Bottom (narrower, 1.0x) -> Top (wider, 1.5x)
  {
    const movementSystem = new MovementSystem(2560, 2520, walkAreas);
    const pet = {
      x: 1800,
      y: 1500,
      targetX: 2300,
      targetY: 900,
      targetArea: walkAreas[0],
      size: 96,
      speed: 1.5,
      state: 'walking',
      direction: 'right',
      isDragging: false,
      isBusy: () => false,
      setState(newState) {
        this.state = newState;
      },
    };

    for (let i = 0; i < 800 && pet.state === 'walking'; i += 1) {
      const prevX = pet.x;
      const prevY = pet.y;
      movementSystem.update(pet, 16.666);
      assert.ok(pet.y <= prevY + 1e-9, `bottom->top expected non-increasing y at frame ${i}`);
      assert.ok(pet.x >= prevX - 1e-9, `bottom->top expected non-decreasing x at frame ${i}`);
      assert.equal(pet.direction, 'right');
      const visualSize = pet.size * movementSystem.getMovementScaleForPet(pet);
      if (pet.y + visualSize > 1440 + 1e-7) {
        assert.ok(pet.x + visualSize <= 1920 + 1e-7);
      }
    }

    assert.equal(pet.state, 'idle');
    assert.equal(pet.x, 2300);
    assert.equal(pet.y, 900);
  }
});

test('cross-display mixed-DPI walks reach active-window-top and taskbar-edge platforms without seam snap-back', () => {
  const walkAreas = [
    { x: 0, y: 0, width: 2560, height: 1440, scaleRatio: 1.5, isPrimary: true },
    { x: 2560, y: 0, width: 1920, height: 1080, scaleRatio: 1 },
  ];
  const activePlatform = {
    x: 2800,
    y: 300,
    width: 700,
    height: 48,
    source: 'active-window-top',
  };
  const taskbarPlatform = {
    x: 2560,
    y: 1056,
    width: 1920,
    height: 48,
    source: 'taskbar-edge',
  };
  const movementSystem = new MovementSystem(4480, 1440, walkAreas);
  movementSystem.setSurfacePlatforms([taskbarPlatform, activePlatform]);

  for (const platform of [activePlatform, taskbarPlatform]) {
    const range = movementSystem.getReachableTargetRange(platform, { size: 96 }, 0);
    const pet = {
      x: 2380,
      y: 1180,
      targetX: range.minX + 120,
      targetY: range.minY,
      targetArea: platform,
      size: 96,
      speed: 1.8,
      state: 'walking',
      direction: 'right',
      isDragging: false,
      isBusy: () => false,
      setState(newState) {
        this.state = newState;
      },
    };

    for (let i = 0; i < 800 && pet.state === 'walking'; i += 1) {
      const prevX = pet.x;
      movementSystem.update(pet, 16.666);
      assert.ok(pet.x >= prevX - 1e-9, `${platform.source}: expected eastward progress at frame ${i}`);
      assert.equal(pet.direction, 'right');
    }

    assert.equal(pet.state, 'idle');
    assert.equal(pet.x, range.minX + 120);
    assert.equal(pet.y, range.minY);
  }
});

test('3-display chained mixed-DPI walk crosses both seams cleanly and separated displays still bridge gaps', () => {
  const chainedAreas = [
    { x: 0, y: 0, width: 1200, height: 1440, scaleRatio: 1.5, isPrimary: true },
    { x: 1200, y: 0, width: 1200, height: 1080, scaleRatio: 1 },
    { x: 2400, y: 0, width: 1200, height: 1440, scaleRatio: 2 / 3 },
  ];
  const chainedSystem = new MovementSystem(3600, 1440, chainedAreas);
  const chainedPet = {
    x: 900,
    y: 1200,
    targetX: 2800,
    targetY: 1200,
    targetArea: chainedAreas[2],
    size: 96,
    speed: 2,
    state: 'walking',
    direction: 'right',
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  for (let i = 0; i < 1500 && chainedPet.state === 'walking'; i += 1) {
    const prevX = chainedPet.x;
    chainedSystem.update(chainedPet, 16.666);
    assert.ok(chainedPet.x >= prevX - 1e-9, `expected non-decreasing x at frame ${i}`);
    assert.equal(chainedPet.direction, 'right');
    const visualSize = chainedPet.size * chainedSystem.getMovementScaleForPet(chainedPet);
    const cornersInside = [
      [chainedPet.x, chainedPet.y],
      [chainedPet.x + visualSize, chainedPet.y],
      [chainedPet.x, chainedPet.y + visualSize],
      [chainedPet.x + visualSize, chainedPet.y + visualSize],
    ].every(([px, py]) => chainedAreas.some((area) => (
      px >= area.x - 1e-6
      && px <= area.x + area.width + 1e-6
      && py >= area.y - 1e-6
      && py <= area.y + area.height + 1e-6
    )));
    assert.equal(cornersInside, true, `expected pet visual bounds inside union of displays at frame ${i}`);
  }

  assert.equal(chainedPet.state, 'idle');
  assert.equal(chainedPet.x, 2800);
  assert.equal(chainedPet.y, 1200);

  // Separated-display gap bridging regression at normal walking speed
  const separatedAreas = [
    { x: 0, y: 0, width: 1920, height: 1080, scaleRatio: 1.5, isPrimary: true },
    { x: 2400, y: 200, width: 1920, height: 1080, scaleRatio: 1 },
  ];
  const separatedSystem = new MovementSystem(4320, 1280, separatedAreas);
  const separatedPet = {
    x: 1700,
    y: 400,
    targetX: 2600,
    targetY: 500,
    targetArea: separatedAreas[1],
    size: 96,
    speed: 2,
    state: 'walking',
    direction: 'right',
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  for (let i = 0; i < 600 && separatedPet.state === 'walking'; i += 1) {
    separatedSystem.update(separatedPet, 16.666);
    assert.equal(separatedPet.direction, 'right');
    assert.equal(
      separatedPet.x <= 1920 - 144 + 1e-7 || separatedPet.x >= 2400 - 1e-7,
      true,
      `expected pet not to linger in coordinate gap at frame ${i}: x=${separatedPet.x}`,
    );
  }

  assert.equal(separatedPet.state, 'idle');
  assert.equal(separatedPet.x, 2600);
  assert.equal(separatedPet.y, 500);
});

test('_isStraddlingAxisSeam requires end-to-start seam adjacency and a valid shared cross corridor', () => {
  const movementSystem = new MovementSystem(4480, 2160);
  const xAxis = MovementSystem.SEAM_STRADDLE_AXES[0];

  // Overlapping x intervals must not count as a touching seam
  const overlapA = { x: 0, y: 0, width: 2000, height: 1080, scaleRatio: 1 };
  const overlapB = { x: 1800, y: 0, width: 2000, height: 1080, scaleRatio: 1 };
  assert.equal(
    movementSystem._isStraddlingAxisSeam(
      { x: 1850, y: 300, size: 96 },
      overlapA,
      movementSystem.getReachableTargetRange(overlapA, { size: 96 }, 0),
      overlapB,
      movementSystem.getReachableTargetRange(overlapB, { size: 96 }, 0),
      96,
      xAxis,
    ),
    false,
  );

  // Corner-only contact (0px cross overlap) must not count as a valid corridor
  const cornerA = { x: 0, y: 0, width: 1920, height: 1080, scaleRatio: 1 };
  const cornerB = { x: 1920, y: 1080, width: 1920, height: 1080, scaleRatio: 1 };
  assert.equal(
    movementSystem._isStraddlingAxisSeam(
      { x: 1872, y: 1032, size: 96 },
      cornerA,
      movementSystem.getReachableTargetRange(cornerA, { size: 96 }, 0),
      cornerB,
      movementSystem.getReachableTargetRange(cornerB, { size: 96 }, 0),
      96,
      xAxis,
    ),
    false,
  );
});

test('fractional sub-1x DPI seam transitions keep valid display scale and canStraddleAdjacentWalkAreas state without void protrusion', () => {
  const scenarios = [
    {
      label: '1x + 1/3x',
      width: 2920,
      height: 1080,
      walkAreas: [
        { x: 0, y: 0, width: 1920, height: 1080, scaleRatio: 1, isPrimary: true },
        { x: 1920, y: 0, width: 1000, height: 600, scaleRatio: 1 / 3 },
      ],
      allowedScales: [1, 1 / 3],
      startX: 1700,
      startY: 900,
      targetX: 1930,
      targetY: 568,
      speed: 1.5,
      seamSample: { x: 1872, y: 568, size: 96 },
      voidSample: { x: 1872, y: 580, size: 96 },
    },
    {
      label: '2/3x + 1/3x',
      width: 2100,
      height: 800,
      walkAreas: [
        { x: 0, y: 0, width: 1200, height: 800, scaleRatio: 2 / 3, isPrimary: true },
        { x: 1200, y: 0, width: 900, height: 600, scaleRatio: 1 / 3 },
      ],
      allowedScales: [2 / 3, 1 / 3],
      startX: 1100,
      startY: 700,
      targetX: 1210,
      targetY: 568,
      speed: 1.2,
      seamSample: { x: 1160, y: 568, size: 96 },
      voidSample: { x: 1160, y: 580, size: 96 },
    },
  ];

  for (const scenario of scenarios) {
    const movementSystem = new MovementSystem(scenario.width, scenario.height, scenario.walkAreas);
    assert.equal(movementSystem.canStraddleAdjacentWalkAreas(scenario.seamSample), true);
    assert.equal(movementSystem.canStraddleAdjacentWalkAreas(scenario.voidSample), false);

    const pet = {
      x: scenario.startX,
      y: scenario.startY,
      targetX: scenario.targetX,
      targetY: scenario.targetY,
      targetArea: scenario.walkAreas[1],
      size: 96,
      speed: scenario.speed,
      state: 'walking',
      direction: 'right',
      isDragging: false,
      isBusy: () => false,
      setState(newState) {
        this.state = newState;
      },
    };

    for (let i = 0; i < 800 && pet.state === 'walking'; i += 1) {
      movementSystem.update(pet, 16.666);
      const scale = movementSystem.getMovementScaleForPet(pet);
      assert.ok(
        scenario.allowedScales.some((allowed) => Math.abs(scale - allowed) <= 1e-9),
        `${scenario.label}: unexpected scale ${scale} at frame ${i} (${pet.x}, ${pet.y})`,
      );
      const visualSize = pet.size * scale;
      const cornersInside = [
        [pet.x, pet.y],
        [pet.x + visualSize, pet.y],
        [pet.x, pet.y + visualSize],
        [pet.x + visualSize, pet.y + visualSize],
      ].every(([px, py]) => scenario.walkAreas.some((area) => (
        px >= area.x - 1e-6
        && px <= area.x + area.width + 1e-6
        && py >= area.y - 1e-6
        && py <= area.y + area.height + 1e-6
      )));
      assert.equal(
        cornersInside,
        true,
        `${scenario.label}: visual bounds protruded outside walkAreas at frame ${i} (${pet.x}, ${pet.y}) scale=${scale}`,
      );
    }

    assert.equal(pet.state, 'idle');
    assert.equal(pet.x, scenario.targetX);
    assert.equal(pet.y, scenario.targetY);
  }
});

test('idle to walking sets initial direction from the first seam detour waypoint instead of flipping on frame 1', () => {
  const walkAreas = [
    { x: 0, y: 0, width: 1600, height: 900, scaleRatio: 2 / 3, isPrimary: true },
    { x: 200, y: 900, width: 1000, height: 800, scaleRatio: 1.5 },
    { x: 0, y: 1700, width: 1600, height: 900, scaleRatio: 2 },
  ];
  const movementSystem = new MovementSystem(1600, 2600, walkAreas);
  const pet = {
    x: 1312,
    y: 2035,
    size: 144,
    speed: 12,
    state: 'idle',
    direction: 'right',
    idleTimer: 0,
    isDragging: false,
    isBusy: () => false,
    setState(newState) {
      this.state = newState;
    },
  };

  movementSystem.randomTarget = (targetPet) => {
    targetPet.targetArea = walkAreas[0];
    targetPet.targetX = 1504;
    targetPet.targetY = 804;
  };

  // Frame 0: idle -> walking must already face left toward the middle corridor [200, 984]
  movementSystem.update(pet, 16.666);
  assert.equal(pet.state, 'walking');
  assert.equal(pet.direction, 'left');

  // Frame 1: continues moving left without a 1-frame direction flip
  movementSystem.update(pet, 16.666);
  assert.ok(pet.x < 1312);
  assert.equal(pet.direction, 'left');

  for (let i = 0; i < 600 && pet.state === 'walking'; i += 1) {
    movementSystem.update(pet, 16.666);
  }

  assert.equal(pet.state, 'idle');
  assert.equal(pet.x, 1504);
  assert.equal(pet.y, 804);
});

test('randomTarget falls back to margin 0 or returns safely when reachable target range is unavailable', () => {
  // Case 1: pet on an active-window platform where margin shrinks range to null, but margin = 0 succeeds
  const narrowWalkAreas = [{ x: 0, y: 0, width: 120, height: 900, scaleRatio: 1 }];
  const overlappingPlatform = { x: 0, y: 200, width: 300, height: 48, source: 'active-window-top' };
  const movementA = new MovementSystem(120, 900, narrowWalkAreas);
  movementA.setSurfacePlatforms([overlappingPlatform]);

  const petA = {
    x: 10,
    y: 200 + 24 - 96,
    targetX: 10,
    targetY: 200 + 24 - 96,
    targetArea: overlappingPlatform,
    size: 96,
  };

  assert.equal(movementA.getReachableTargetRange(overlappingPlatform, petA, 60), null);
  assert.ok(movementA.getReachableTargetRange(overlappingPlatform, petA, 0));

  const originalRandom = Math.random;
  Math.random = () => 0;
  try {
    assert.doesNotThrow(() => movementA.randomTarget(petA));
  } finally {
    Math.random = originalRandom;
  }
  assert.deepEqual(petA.targetArea, movementA.activePlatform);
  assert.equal(petA.targetX, 0);
  assert.equal(petA.targetY, 128);

  // Case 2: completely unreachable surface platform (both margin and margin = 0 are null) safely no-ops
  const unreachablePlatform = { x: 0, y: 10, width: 300, height: 48, source: 'active-window-top' };
  const movementB = new MovementSystem(1200, 900, [{ x: 0, y: 0, width: 1200, height: 900, scaleRatio: 1 }]);
  movementB.pickWalkArea = () => unreachablePlatform;
  const petB = {
    x: 100,
    y: 500,
    targetX: 12,
    targetY: 14,
    size: 96,
  };
  assert.equal(movementB.getReachableTargetRange(unreachablePlatform, petB, 0), null);
  assert.doesNotThrow(() => movementB.randomTarget(petB));
  assert.equal(petB.targetX, 12);
  assert.equal(petB.targetY, 14);
});
