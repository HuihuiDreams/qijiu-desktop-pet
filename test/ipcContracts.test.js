const assert = require('node:assert/strict');
const test = require('node:test');

const {
  createIpcFailure,
  createIpcSuccess,
  isAllowedSkinId,
  normalizeMousePassthroughRequest,
  normalizePomodoroMinutes,
  normalizeStatusWindowSize,
  normalizeWindowMigrationDirection,
} = require('../ipcContracts');

test('createIpcSuccess wraps data in the unified IPC result shape', () => {
  assert.deepEqual(createIpcSuccess({ skinId: 'default' }), {
    success: true,
    data: { skinId: 'default' },
  });
});

test('createIpcFailure wraps errors in the unified IPC result shape', () => {
  const failure = createIpcFailure('VALIDATION_ERROR', 'Invalid skin id');
  assert.deepEqual(failure, {
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Invalid skin id',
    },
  });
  assert.deepEqual(Object.keys(failure.error), ['code', 'message']);
});

test('createIpcFailure attaches optional details inside error without polluting top-level keys', () => {
  const snapshot = { locale: 'zh' };
  const failure = createIpcFailure('VALIDATION_ERROR', 'Invalid input', { snapshot });
  assert.deepEqual(failure, {
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Invalid input',
      details: { snapshot },
    },
  });
  assert.deepEqual(Object.keys(failure), ['success', 'error']);
});

test('normalizeMousePassthroughRequest rejects non-boolean ignore values', () => {
  assert.equal(normalizeMousePassthroughRequest('true', { forward: true }), null);
  assert.equal(normalizeMousePassthroughRequest(1, { forward: true }), null);
});

test('normalizeMousePassthroughRequest keeps only supported Electron options', () => {
  assert.deepEqual(
    normalizeMousePassthroughRequest(true, {
      forward: true,
      leaseMs: 500,
      unsupported: 'value',
    }),
    {
      ignore: true,
      options: {
        forward: true,
        leaseMs: 500,
      },
    },
  );
});

test('normalizeMousePassthroughRequest clamps long leases', () => {
  assert.deepEqual(
    normalizeMousePassthroughRequest(false, { leaseMs: 120000 }),
    {
      ignore: false,
      options: {
        leaseMs: 30000,
      },
    },
  );
});

test('normalizeMousePassthroughRequest ignores boolean leaseMs values', () => {
  assert.deepEqual(
    normalizeMousePassthroughRequest(false, { leaseMs: true }),
    {
      ignore: false,
      options: {},
    },
  );
  assert.deepEqual(
    normalizeMousePassthroughRequest(false, { leaseMs: false }),
    {
      ignore: false,
      options: {},
    },
  );
});

test('normalizeWindowMigrationDirection accepts only known directions', () => {
  assert.equal(normalizeWindowMigrationDirection('left'), 'left');
  assert.equal(normalizeWindowMigrationDirection('bottom'), 'bottom');
  assert.equal(normalizeWindowMigrationDirection('../left'), null);
  assert.equal(normalizeWindowMigrationDirection(null), null);
});

test('normalizeStatusWindowSize clamps renderer-provided size', () => {
  assert.deepEqual(normalizeStatusWindowSize({ width: 100, height: 900 }), {
    width: 360,
    height: 720,
  });
  assert.deepEqual(normalizeStatusWindowSize({ width: 480.2, height: 500.1 }), {
    width: 481,
    height: 501,
  });
});

test('isAllowedSkinId accepts only scanned skin IDs', () => {
  assert.equal(isAllowedSkinId('default', ['default', 'birds']), true);
  assert.equal(isAllowedSkinId('missing', ['default', 'birds']), false);
  assert.equal(isAllowedSkinId('../default', ['default', 'birds']), false);
  assert.equal(isAllowedSkinId('default', null), false);
});

test('normalizePomodoroMinutes accepts finite whole-minute input', () => {
  assert.equal(normalizePomodoroMinutes('30'), 30);
  assert.equal(normalizePomodoroMinutes(45.8), 45);
});

test('normalizePomodoroMinutes falls back for unsafe input', () => {
  assert.equal(normalizePomodoroMinutes('abc'), 25);
  assert.equal(normalizePomodoroMinutes(0), 25);
  assert.equal(normalizePomodoroMinutes(-5), 25);
  assert.equal(normalizePomodoroMinutes(true), 25);
  assert.equal(normalizePomodoroMinutes(false), 25);
  assert.equal(normalizePomodoroMinutes(0.5), 25);
  assert.equal(normalizePomodoroMinutes('abc', 0.5), 25);
  assert.equal(normalizePomodoroMinutes('abc', true), 25);
  assert.equal(normalizePomodoroMinutes('abc', 15.9), 15);
});

test('normalizePomodoroMinutes clamps very long sessions', () => {
  assert.equal(normalizePomodoroMinutes(999), 240);
});

test('normalizePetScalePercent falls back to 100 for non-number input', () => {
  const { normalizePetScalePercent } = require('../ipcContracts');
  assert.equal(normalizePetScalePercent(undefined), 100);
  assert.equal(normalizePetScalePercent(null), 100);
  assert.equal(normalizePetScalePercent(Number.NaN), 100);
  assert.equal(normalizePetScalePercent('abc'), 100);
  assert.equal(normalizePetScalePercent('120'), 100);
});

test('normalizePetScalePercent clamps to the 50-150 range', () => {
  const { normalizePetScalePercent } = require('../ipcContracts');
  assert.equal(normalizePetScalePercent(10), 50);
  assert.equal(normalizePetScalePercent(999), 150);
  assert.equal(normalizePetScalePercent(Infinity), 100);
});

test('normalizePetScalePercent rounds to the nearest 5 percent step', () => {
  const { normalizePetScalePercent } = require('../ipcContracts');
  assert.equal(normalizePetScalePercent(73), 75);
  assert.equal(normalizePetScalePercent(72.4), 70);
  assert.equal(normalizePetScalePercent(120), 120);
});

