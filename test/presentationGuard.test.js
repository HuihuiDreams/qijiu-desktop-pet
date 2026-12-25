const assert = require('node:assert/strict');
const test = require('node:test');

const { createPresentationGuard, coversBounds } = require("../src/main/services/PresentationGuard");

// ═══════════════════════════════════════════════════════════════════
//  macOS: relies on active window provider (like Windows)
// ═══════════════════════════════════════════════════════════════════

test('macOS: canInterrupt when window is not fullscreen (pmset isPrevented = false)', () => {
  const guard = createPresentationGuard({
    platform: 'darwin',
    getActiveWindowInfo: () => ({
      active: true,
      window: {
        bounds: { x: 0, y: 0, width: 0, height: 0 },
        isFullScreen: false,
        isMaximized: false,
      },
    }),
  });
  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, true);
  assert.equal(result.reason, null);
});

test('macOS: defers when isFullScreen is true (pmset isPrevented = true)', () => {
  const guard = createPresentationGuard({
    platform: 'darwin',
    getActiveWindowInfo: () => ({
      active: true,
      window: {
        bounds: { x: 0, y: 0, width: 0, height: 0 },
        isFullScreen: true,
        isMaximized: false,
      },
    }),
  });
  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, false);
  assert.equal(result.reason, 'fullscreen');
});

test('macOS: defers when provider unavailable', () => {
  const guard = createPresentationGuard({
    platform: 'darwin',
    getActiveWindowInfo: null,
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, true);
  assert.equal(result.reason, null);
});

test('macOS screensaver mode: allows cache freshness up to 60s for 30s sampling intervals', () => {
  const now = 100000;
  const guardFresh = createPresentationGuard({
    platform: 'darwin',
    now: () => now,
    getActiveWindowInfo: () => ({
      active: true,
      sampledAt: now - 35000, // 35s old, within 60s
      window: { bounds: { x: 0, y: 0, width: 0, height: 0 }, isFullScreen: false },
    }),
  }, { mode: 'screensaver' });

  assert.deepEqual(guardFresh.canInterrupt(), { canInterrupt: true, reason: null });

  const guardStale = createPresentationGuard({
    platform: 'darwin',
    now: () => now,
    getActiveWindowInfo: () => ({
      active: true,
      sampledAt: now - 65000, // 65s old (> 60s)
      window: { bounds: { x: 0, y: 0, width: 0, height: 0 }, isFullScreen: false },
    }),
  }, { mode: 'screensaver' });

  assert.deepEqual(guardStale.canInterrupt(), { canInterrupt: false, reason: 'stale_cache' });
});

// ═══════════════════════════════════════════════════════════════════
//  Linux / unsupported: always canInterrupt
// ═══════════════════════════════════════════════════════════════════

test('Linux: always returns canInterrupt = true', () => {
  const guard = createPresentationGuard({ platform: 'linux' });
  assert.equal(guard.canInterrupt().canInterrupt, true);
});

// ═══════════════════════════════════════════════════════════════════
//  Windows: fullscreen detection
// ═══════════════════════════════════════════════════════════════════

test('Windows: canInterrupt when window is not fullscreen', () => {
  const guard = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => ({
      active: true,
      window: {
        bounds: { x: 100, y: 100, width: 800, height: 600 },
        isFullScreen: false,
        isMaximized: false,
      },
    }),
    getDisplays: () => [{
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    }],
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, true);
  assert.equal(result.reason, null);
});

test('Windows: defers when isFullScreen is true', () => {
  const guard = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => ({
      active: true,
      window: {
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        isFullScreen: true,
        isMaximized: false,
      },
    }),
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, false);
  assert.equal(result.reason, 'fullscreen');
});

test('Windows: defers when window covers entire workArea (presentation)', () => {
  const guard = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => ({
      active: true,
      window: {
        bounds: { x: 0, y: 0, width: 1920, height: 1040 },
        isFullScreen: false,
        isMaximized: false,
      },
    }),
    getDisplays: () => [{
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    }],
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, false);
  assert.equal(result.reason, 'presentation');
});

test('Windows: defers when provider unavailable', () => {
  const guard = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: null,
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, false);
  assert.equal(result.reason, 'provider-error');
});

test('Windows: defers when window info is inactive', () => {
  const guard = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => ({ active: false, window: null }),
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, false);
  assert.equal(result.reason, 'unknown-state');
});

test('Windows: allows interrupt when active window awareness is disabled', () => {
  const guard = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => ({
      active: false,
      source: 'unavailable',
      reason: 'disabled',
      window: null,
    }),
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, true);
  assert.equal(result.reason, null);
});

test('Windows: defers when provider throws', () => {
  const guard = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => { throw new Error('fail'); },
  });

  const result = guard.canInterrupt();
  assert.equal(result.canInterrupt, false);
  assert.equal(result.reason, 'provider-error');
});

// ═══════════════════════════════════════════════════════════════════
//  coversBounds utility
// ═══════════════════════════════════════════════════════════════════

test('coversBounds: exact match returns true', () => {
  assert.equal(
    coversBounds(
      { x: 0, y: 0, width: 1920, height: 1040 },
      { x: 0, y: 0, width: 1920, height: 1040 },
    ),
    true,
  );
});

test('coversBounds: slightly larger window returns true', () => {
  assert.equal(
    coversBounds(
      { x: -5, y: -5, width: 1930, height: 1050 },
      { x: 0, y: 0, width: 1920, height: 1040 },
    ),
    true,
  );
});

test('coversBounds: small window returns false', () => {
  assert.equal(
    coversBounds(
      { x: 100, y: 100, width: 800, height: 600 },
      { x: 0, y: 0, width: 1920, height: 1040 },
    ),
    false,
  );
});

test('coversBounds: null bounds returns false', () => {
  assert.equal(coversBounds(null, { x: 0, y: 0, width: 100, height: 100 }), false);
  assert.equal(coversBounds({ x: 0, y: 0, width: 100, height: 100 }, null), false);
});

test('coversBounds: invalid dimensions returns false', () => {
  assert.equal(
    coversBounds(
      { x: 0, y: 0, width: 0, height: 0 },
      { x: 0, y: 0, width: 1920, height: 1040 },
    ),
    false,
  );
});

// ═══════════════════════════════════════════════════════════════════
//  coversBounds — scaleFactor (DPI conversion)
// ═══════════════════════════════════════════════════════════════════

test('coversBounds: 125% DPI — physical px window covering 1536×864 screen correctly maps to 1920×1080 display DIP', () => {
  // scaleFactor=1.25: physical window 1920×1080 → DIP 1536×864, display DIP also 1536×864
  assert.equal(
    coversBounds(
      { x: 0, y: 0, width: 1920, height: 1080 }, // physical pixels from GetWindowRect
      { x: 0, y: 0, width: 1536, height: 864 },   // display workArea in DIP
      1.25,
    ),
    true,
  );
});

test('coversBounds: 150% DPI — physical px window covering 2880×1800 maps to 1920×1200 DIP display', () => {
  assert.equal(
    coversBounds(
      { x: 0, y: 0, width: 2880, height: 1800 },
      { x: 0, y: 0, width: 1920, height: 1200 },
      1.5,
    ),
    true,
  );
});

test('coversBounds: 150% DPI — small physical-px window must not be misread as full-screen', () => {
  // A 1920×1080 physical window on a 150% DPI display = 1280×720 DIP, which does NOT cover a 1920×1200 DIP display
  assert.equal(
    coversBounds(
      { x: 0, y: 0, width: 1920, height: 1080 },
      { x: 0, y: 0, width: 1920, height: 1200 },
      1.5,
    ),
    false,
  );
});

test('coversBounds: scaleFactor=1 (100% DPI) behaves identically to no-scaleFactor call', () => {
  const bounds = { x: 0, y: 0, width: 1920, height: 1040 };
  const target = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.equal(coversBounds(bounds, target, 1), coversBounds(bounds, target));
});



test('Windows: detects a presentation window on a mixed-DPI secondary display using DIP bounds without dividing twice', () => {
  const primaryDisplay = {
    bounds: { x: 0, y: 0, width: 2560, height: 1440 },
    workArea: { x: 0, y: 0, width: 2560, height: 1392 },
    scaleFactor: 1.5,
  };
  const secondaryDisplay = {
    bounds: { x: 2560, y: 0, width: 1080, height: 1920 },
    workArea: { x: 2560, y: 0, width: 1080, height: 1872 },
    scaleFactor: 1,
  };

  // WindowAwarenessService already normalizes win32 bounds to Electron DIP.
  const guardOn150Primary = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => ({
      active: true,
      window: {
        bounds: { x: 0, y: 0, width: 2560, height: 1440 },
        isFullScreen: false,
        isMaximized: false,
      },
    }),
    getDisplays: () => [primaryDisplay, secondaryDisplay],
  });
  assert.deepEqual(guardOn150Primary.canInterrupt(), { canInterrupt: false, reason: 'presentation' });

  const guardOnSecondary = createPresentationGuard({
    platform: 'win32',
    getActiveWindowInfo: () => ({
      active: true,
      window: {
        bounds: { x: 2560, y: 0, width: 1080, height: 1920 },
        isFullScreen: false,
        isMaximized: false,
      },
    }),
    getDisplays: () => [primaryDisplay, secondaryDisplay],
  });
  assert.deepEqual(guardOnSecondary.canInterrupt(), { canInterrupt: false, reason: 'presentation' });
});

test('PresentationGuard does not store any window content', () => {
  // The guard source should not reference title/ownerName/url storage
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/services/PresentationGuard.js'), 'utf8');
  assert.ok(!src.includes('title'), 'should not reference window title');
  assert.ok(!src.includes('ownerName'), 'should not reference owner name');
  assert.ok(!src.includes('url'), 'should not reference URL');
  assert.ok(!src.includes('processName'), 'should not reference process name');
});

test('PresentationGuard Windows screensaver mode tolerates 3500ms cache age within 4000ms ceiling', () => {
  const now = 50_000;
  const guard = createPresentationGuard({
    platform: 'win32',
    now: () => now,
    getActiveWindowInfo: () => ({
      active: true,
      window: { bounds: { x: 0, y: 0, width: 800, height: 600 }, isFullScreen: false, isMaximized: false },
      sampledAt: now - 3500,
    }),
    getDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }],
  }, { mode: 'screensaver' });

  assert.deepEqual(guard.canInterrupt(), { canInterrupt: true, reason: null });
});

test('Windows: empty-desktop reasons allow fresh samples in both modes while null-foreground and malformed states fail closed', () => {
  const now = 50_000;

  for (const reason of ['no-active-window', 'ignored-window']) {
    // screensaver mode: fresh allowed, stale/future/missing timestamp rejected
    const ssFresh = createPresentationGuard({
      platform: 'win32',
      now: () => now,
      getActiveWindowInfo: () => ({ active: false, reason, window: null, sampledAt: now - 1000 }),
    }, { mode: 'screensaver' });
    assert.deepEqual(ssFresh.canInterrupt(), { canInterrupt: true, reason: null });

    const ssStale = createPresentationGuard({
      platform: 'win32',
      now: () => now,
      getActiveWindowInfo: () => ({ active: false, reason, window: null, sampledAt: now - 4500 }),
    }, { mode: 'screensaver' });
    assert.deepEqual(ssStale.canInterrupt(), { canInterrupt: false, reason: 'stale_cache' });

    const ssFuture = createPresentationGuard({
      platform: 'win32',
      now: () => now,
      getActiveWindowInfo: () => ({ active: false, reason, window: null, sampledAt: now + 100 }),
    }, { mode: 'screensaver' });
    assert.deepEqual(ssFuture.canInterrupt(), { canInterrupt: false, reason: 'stale_cache' });

    const ssNoTs = createPresentationGuard({
      platform: 'win32',
      now: () => now,
      getActiveWindowInfo: () => ({ active: false, reason, window: null }),
    }, { mode: 'screensaver' });
    assert.deepEqual(ssNoTs.canInterrupt(), { canInterrupt: false, reason: 'stale_cache' });

    // break-reminder mode: allowed even without sampledAt
    const brNoTs = createPresentationGuard({
      platform: 'win32',
      now: () => now,
      getActiveWindowInfo: () => ({ active: false, reason, window: null }),
    }, { mode: 'break-reminder' });
    assert.deepEqual(brNoTs.canInterrupt(), { canInterrupt: true, reason: null });
  }

  const failClosedPayloads = [
    { active: false, reason: 'null-foreground', window: null, sampledAt: now },
    { active: false, window: null, sampledAt: now },
    { active: false, reason: 'provider-failed', window: null, sampledAt: now },
    { active: false, reason: 'suspended', window: null, sampledAt: now },
    { active: false, reason: 'no-active-window', window: { isFullScreen: true }, sampledAt: now },
  ];
  for (const mode of ['screensaver', 'break-reminder']) {
    for (const payload of failClosedPayloads) {
      const guard = createPresentationGuard({
        platform: 'win32',
        now: () => now,
        getActiveWindowInfo: () => payload,
      }, { mode });
      assert.deepEqual(
        guard.canInterrupt(),
        { canInterrupt: false, reason: 'unknown-state' },
        `expected fail-closed for mode=${mode}, payload=${JSON.stringify(payload)}`,
      );
    }
  }
});
