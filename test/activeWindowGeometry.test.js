const assert = require('node:assert/strict');
const test = require('node:test');

const {
  getActiveWindowPlatformRelativeToBounds,
} = require('../displayBounds');

const desktopBounds = { x: -1600, y: -120, width: 5120, height: 2280 };
const displays = [
  {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1040 },
  },
  {
    bounds: { x: -1600, y: -120, width: 1600, height: 900 },
    workArea: { x: -1600, y: -120, width: 1600, height: 900 },
  },
];

function activeWindow(bounds, flags = {}) {
  return {
    active: true,
    sampledAt: 1770000000000,
    source: 'active-window',
    window: {
      id: '1',
      title: 'Code',
      ownerName: 'Code',
      bounds,
      isMinimized: Boolean(flags.isMinimized),
      isMaximized: Boolean(flags.isMaximized),
      isFullScreen: Boolean(flags.isFullScreen),
    },
  };
}

test('active window platform is converted into pet window coordinates', () => {
  assert.deepEqual(
    getActiveWindowPlatformRelativeToBounds(
      activeWindow({ x: 120, y: 80, width: 1400, height: 900 }),
      desktopBounds,
      displays,
    ),
    { x: 1720, y: 176, width: 1400, height: 48, source: 'active-window-top' },
  );
});

test('active window platform clips to the owning display work area', () => {
  assert.deepEqual(
    getActiveWindowPlatformRelativeToBounds(
      activeWindow({ x: -1500, y: -100, width: 1700, height: 700 }),
      desktopBounds,
      displays,
    ),
    { x: 100, y: 0, width: 1500, height: 44, source: 'active-window-top' },
  );
});

test('maximized or minimized windows do not produce active platforms', () => {
  assert.equal(
    getActiveWindowPlatformRelativeToBounds(
      activeWindow({ x: 0, y: 0, width: 1920, height: 1040 }, { isMaximized: true }),
      desktopBounds,
      displays,
    ),
    null,
  );
  assert.equal(
    getActiveWindowPlatformRelativeToBounds(
      activeWindow({ x: 0, y: 0, width: 1920, height: 1040 }, { isMinimized: true }),
      desktopBounds,
      displays,
    ),
    null,
  );
});

test('invalid or too small active window platforms are ignored', () => {
  assert.equal(getActiveWindowPlatformRelativeToBounds(null, desktopBounds, displays), null);
  assert.equal(
    getActiveWindowPlatformRelativeToBounds(
      activeWindow({ x: 10, y: 10, width: 60, height: 300 }),
      desktopBounds,
      displays,
    ),
    null,
  );
});

test('active window platform scales secondary display geometry by scaleRatio when windowScaleFactor is provided', () => {
  const mixedPrimary150 = [
    {
      bounds: { x: 0, y: 0, width: 2560, height: 1440 },
      workArea: { x: 0, y: 0, width: 2560, height: 1392 },
      scaleFactor: 1.5,
    },
    {
      bounds: { x: 2560, y: 0, width: 1080, height: 1920 },
      workArea: { x: 2560, y: 0, width: 1080, height: 1872 },
      scaleFactor: 1,
    },
  ];
  const virtualBoundsA = { x: 0, y: 0, width: 3640, height: 1920 };
  const platformA = getActiveWindowPlatformRelativeToBounds(
    activeWindow({ x: 2660, y: 100, width: 600, height: 500 }),
    virtualBoundsA,
    mixedPrimary150,
    { windowScaleFactor: 1.5 },
  );
  assert.ok(platformA);
  assert.ok(Math.abs(platformA.x - (2560 + 100 * (2 / 3))) < 1e-9);
  assert.ok(Math.abs(platformA.y - (100 * (2 / 3) - 24)) < 1e-9);
  assert.ok(Math.abs(platformA.width - 400) < 1e-9);
  assert.equal(platformA.height, 48);
  assert.ok(Math.abs(platformA.scaleRatio - 2 / 3) < 1e-9);
  assert.equal(platformA.source, 'active-window-top');

  const mixedPrimary100 = [
    {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
      scaleFactor: 1,
    },
    {
      bounds: { x: 1920, y: 0, width: 2560, height: 1440 },
      workArea: { x: 1920, y: 0, width: 2560, height: 1392 },
      scaleFactor: 1.5,
    },
  ];
  const virtualBoundsB = { x: 0, y: 0, width: 4480, height: 1440 };
  const platformB = getActiveWindowPlatformRelativeToBounds(
    activeWindow({ x: 2120, y: 100, width: 800, height: 600 }),
    virtualBoundsB,
    mixedPrimary100,
    { windowScaleFactor: 1 },
  );
  assert.deepEqual(platformB, {
    x: 2220,
    y: 126,
    width: 1200,
    height: 48,
    scaleRatio: 1.5,
    source: 'active-window-top',
  });
});
