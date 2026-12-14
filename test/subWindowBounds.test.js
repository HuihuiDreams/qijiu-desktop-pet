'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  clampBoundLength,
  clampBoundsToWorkArea,
  getInitialSubWindowBounds,
  isFiniteRect,
} = require('../src/main/windows/subWindowBounds');

test('isFiniteRect validates finite coordinates and positive dimensions', () => {
  assert.equal(isFiniteRect({ x: -1920, y: 0, width: 1920, height: 1080 }), true);
  assert.equal(isFiniteRect({ x: 0, y: 0, width: 0, height: 100 }), false);
  assert.equal(isFiniteRect({ x: 0, y: 0, width: 100, height: -10 }), false);
  assert.equal(isFiniteRect({ x: Number.NaN, y: 0, width: 100, height: 100 }), false);
  assert.equal(isFiniteRect(null), false);
});

test('clampBoundLength shrinks oversized bounds without enlarging valid ones', () => {
  assert.equal(clampBoundLength(520, 400.8), 400);
  assert.equal(clampBoundLength(520, 900), 520);
  assert.equal(clampBoundLength(520, 0), 520);
});

test('clampBoundsToWorkArea keeps bounds inside negative multi-display workArea', () => {
  const workArea = { x: -1920, y: -100, width: 1280, height: 720 };

  assert.deepEqual(
    clampBoundsToWorkArea({ x: -2000, y: -200, width: 1400, height: 800 }, workArea),
    { x: -1920, y: -100, width: 1280, height: 720 },
  );

  assert.deepEqual(
    clampBoundsToWorkArea({ x: -700, y: 500, width: 400, height: 300 }, workArea),
    { x: -1040, y: 320, width: 400, height: 300 },
  );
});

test('getInitialSubWindowBounds centers on cursor workArea and degrades gracefully on invalid inputs', () => {
  const centered = getInitialSubWindowBounds({
    getCursorScreenPoint: () => ({ x: -1500, y: 200 }),
    getDisplayNearestPoint: () => ({
      workArea: { x: -1920, y: 0, width: 800, height: 600 },
    }),
  }, 520, 456);
  assert.deepEqual(centered, { width: 520, height: 456, x: -1780, y: 72 });

  // Missing screen methods fall back to preferred dimensions
  assert.deepEqual(getInitialSubWindowBounds({}, 520, 456), { width: 520, height: 456 });

  // Zero-sized or non-finite workArea falls back to preferred dimensions
  assert.deepEqual(
    getInitialSubWindowBounds({
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
      getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 0, height: 600 } }),
    }, 520, 456),
    { width: 520, height: 456 },
  );
});
