const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildActiveWindowPayload,
  createActiveWindowSampler,
} = require('../activeWindowAwareness');

function activeInfo(bounds, id = '1', sampledAt = 1770000000000) {
  return {
    active: true,
    sampledAt,
    source: 'active-window',
    window: {
      id,
      title: 'Code',
      ownerName: 'Code',
      bounds,
      isMinimized: false,
      isMaximized: false,
      isFullScreen: false,
    },
  };
}

const displays = [
  {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1040 },
  },
];

test('active window payload includes a renderer-relative platform', () => {
  const payload = buildActiveWindowPayload(
    activeInfo({ x: 100, y: 100, width: 800, height: 600 }),
    { x: 0, y: 0, width: 1920, height: 1080 },
    displays,
  );

  assert.equal(payload.active, true);
  assert.deepEqual(payload.platform, {
    x: 100,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  });
});

test('unavailable active window payload carries null platform', () => {
  const payload = buildActiveWindowPayload(
    { active: false, sampledAt: 1770000000000, source: 'unavailable', reason: 'unsupported-platform', window: null },
    { x: 0, y: 0, width: 1920, height: 1080 },
    displays,
  );

  assert.equal(payload.active, false);
  assert.equal(payload.platform, null);
  assert.equal(payload.reason, 'unsupported-platform');
});

test('active window sampler only emits when relevant fields change', async () => {
  const records = [
    activeInfo({ x: 100, y: 100, width: 800, height: 600 }, '1'),
    activeInfo({ x: 100, y: 100, width: 800, height: 600 }, '1'),
    activeInfo({ x: 120, y: 100, width: 800, height: 600 }, '1'),
  ];
  const emitted = [];
  const sampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() {
        return records.shift();
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    onChange: (payload) => emitted.push(payload),
  });

  await sampler.sampleOnce();
  await sampler.sampleOnce();
  await sampler.sampleOnce();

  assert.equal(emitted.length, 2);
  assert.equal(emitted[0].platform.x, 100);
  assert.equal(emitted[1].platform.x, 120);
});

test('active window sampler can refresh unchanged payloads before renderer TTL expires', async () => {
  const records = [
    activeInfo({ x: 100, y: 100, width: 800, height: 600 }, '1', 1000),
    activeInfo({ x: 100, y: 100, width: 800, height: 600 }, '1', 5000),
    activeInfo({ x: 100, y: 100, width: 800, height: 600 }, '1', 11000),
  ];
  const emitted = [];
  const sampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() {
        return records.shift();
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    onChange: (payload) => emitted.push(payload),
    refreshUnchangedIntervalMs: 10000,
  });

  await sampler.sampleOnce();
  await sampler.sampleOnce();
  await sampler.sampleOnce();

  assert.equal(emitted.length, 2);
  assert.equal(emitted[0].sampledAt, 1000);
  assert.equal(emitted[1].sampledAt, 11000);
  assert.equal(emitted[1].platform.x, 100);
});

test('active window payload key handles inactive payload', () => {
  const { activeWindowPayloadKey } = require('../activeWindowAwareness');
  const key = activeWindowPayloadKey({ active: false, source: 'test-source', reason: 'test-reason' });
  assert.equal(key, 'inactive:test-source:test-reason');
});

test('active window sampler catches provider errors and emits fallback', async () => {
  const emitted = [];
  const sampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() {
        throw new Error('Provider failed');
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    onChange: (payload) => emitted.push(payload),
  });

  await sampler.sampleOnce();
  
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].active, false);
  assert.equal(emitted[0].reason, 'provider-failed');
});

test('active window sampler can start, stop and return last payload', async () => {
  let intervalCb = null;
  let cleared = false;
  
  const sampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() {
        return activeInfo({ x: 0, y: 0, width: 800, height: 600 });
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    setIntervalImpl: (cb) => {
      intervalCb = cb;
      return 123;
    },
    clearIntervalImpl: (id) => {
      if (id === 123) cleared = true;
    }
  });

  // initial last payload is fallback
  const initial = sampler.getLastPayload();
  assert.equal(initial.active, false);
  assert.equal(initial.reason, 'not-sampled');

  sampler.start();
  sampler.start(); // second start does nothing
  assert.ok(intervalCb !== null);
  
  // manually trigger interval
  intervalCb();
  
  // stop clears interval
  sampler.stop();
  sampler.stop(); // second stop does nothing
  assert.equal(cleared, true);
});

test('active window sampler disposes provider on stop', () => {
  let disposed = false;
  const sampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() { return { active: false }; },
      dispose() { disposed = true; },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    setIntervalImpl: () => 1,
    clearIntervalImpl: () => {},
  });

  sampler.start();
  sampler.stop();
  assert.equal(disposed, true);
});

test('buildActiveWindowPayload normalizes physical bounds via screenToDipRect once across mixed DPI displays', () => {
  const mixedDisplays = [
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
  const virtualBounds = { x: 0, y: 0, width: 3640, height: 1920 };
  const calls = [];

  // 150% primary window: physical {150, 150, 1200, 900} -> DIP {100, 100, 800, 600}
  const primaryPayload = buildActiveWindowPayload(
    activeInfo({ x: 150, y: 150, width: 1200, height: 900 }),
    virtualBounds,
    mixedDisplays,
    {
      screenToDipRect(rect) {
        calls.push(rect);
        return {
          x: Math.round(rect.x / 1.5),
          y: Math.round(rect.y / 1.5),
          width: Math.round(rect.width / 1.5),
          height: Math.round(rect.height / 1.5),
        };
      },
    },
  );
  assert.deepEqual(primaryPayload.window.bounds, { x: 100, y: 100, width: 800, height: 600 });
  assert.deepEqual(primaryPayload.platform, {
    x: 100,
    y: 76,
    width: 800,
    height: 48,
    source: 'active-window-top',
  });
  assert.equal(calls.length, 1);

  // 100% secondary display behind 150% primary: physical x=3940 -> DIP x=2660
  const secondaryPayload = buildActiveWindowPayload(
    activeInfo({ x: 3940, y: 100, width: 600, height: 500 }),
    virtualBounds,
    mixedDisplays,
    {
      screenToDipRect(rect) {
        assert.deepEqual(rect, { x: 3940, y: 100, width: 600, height: 500 });
        return { x: 2660, y: 100, width: 600, height: 500 };
      },
    },
  );
  assert.deepEqual(secondaryPayload.window.bounds, { x: 2660, y: 100, width: 600, height: 500 });
  assert.deepEqual(secondaryPayload.platform, {
    x: 2660,
    y: 76,
    width: 600,
    height: 48,
    source: 'active-window-top',
  });
});

test('createActiveWindowSampler applies screenToDipRect once per sample and degrades safely if conversion throws', async () => {
  let shouldThrow = false;
  let conversionCount = 0;
  const sampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() {
        return activeInfo({ x: 150, y: 150, width: 1200, height: 900 });
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 2560, height: 1440 }),
    getDisplays: () => [{
      bounds: { x: 0, y: 0, width: 2560, height: 1440 },
      workArea: { x: 0, y: 0, width: 2560, height: 1392 },
      scaleFactor: 1.5,
    }],
    screenToDipRect: () => {
      conversionCount += 1;
      if (shouldThrow) throw new Error('screen unavailable');
      return { x: 100, y: 100, width: 800, height: 600 };
    },
  });

  const converted = await sampler.sampleOnce();
  assert.equal(conversionCount, 1);
  assert.deepEqual(converted.window.bounds, { x: 100, y: 100, width: 800, height: 600 });
  assert.equal(converted.platform.x, 100);

  shouldThrow = true;
  const fallback = await sampler.sampleOnce();
  assert.deepEqual(fallback.window.bounds, { x: 150, y: 150, width: 1200, height: 900 });
});

test('createActiveWindowSampler forwards getWindowScaleFactor and keeps payload.window.bounds in pure DIP', async () => {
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
  let currentScaleFactor = 1.5;
  let currentDisplays = mixedPrimary150;
  let currentWindowBounds = { x: 0, y: 0, width: 3640, height: 1920 };
  let currentActiveDipBounds = { x: 2660, y: 100, width: 600, height: 500 };
  const emitted = [];

  const sampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() {
        return activeInfo(currentActiveDipBounds, '1', 1000);
      },
    },
    getWindowBounds: () => currentWindowBounds,
    getDisplays: () => currentDisplays,
    getWindowScaleFactor: () => currentScaleFactor,
    onChange: (payload) => emitted.push(payload),
  });

  const payloadA = await sampler.sampleOnce();
  assert.deepEqual(payloadA.window.bounds, { x: 2660, y: 100, width: 600, height: 500 });
  assert.ok(Math.abs(payloadA.platform.scaleRatio - 2 / 3) < 1e-9);
  assert.ok(Math.abs(payloadA.platform.width - 400) < 1e-9);
  assert.equal(emitted.length, 1);

  currentScaleFactor = 1;
  currentDisplays = mixedPrimary100;
  currentWindowBounds = { x: 0, y: 0, width: 4480, height: 1440 };
  currentActiveDipBounds = { x: 2120, y: 100, width: 800, height: 600 };

  const payloadB = await sampler.sampleOnce();
  assert.deepEqual(payloadB.window.bounds, { x: 2120, y: 100, width: 800, height: 600 });
  assert.deepEqual(payloadB.platform, {
    x: 2220,
    y: 126,
    width: 1200,
    height: 48,
    scaleRatio: 1.5,
    source: 'active-window-top',
  });
  assert.equal(emitted.length, 2);
});

test('active window sampler stop() suppresses in-flight disposed emit', async () => {
  let pendingResolve = null;
  const emitted = [];
  const sampler = createActiveWindowSampler({
    provider: {
      getActiveWindowInfo() {
        return new Promise((resolve) => {
          pendingResolve = resolve;
        });
      },
      dispose() {
        pendingResolve?.({
          active: false,
          sampledAt: 1770000000100,
          source: 'unavailable',
          reason: 'disposed',
          window: null,
        });
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    onChange: (payload) => emitted.push(payload),
    setIntervalImpl: () => 1,
    clearIntervalImpl: () => {},
  });

  sampler.start();
  await Promise.resolve();
  sampler.stop();
  await Promise.resolve();

  assert.equal(emitted.length, 0);
  assert.equal(sampler.getLastPayload().reason, 'not-sampled');
});

test('active window sampler stop() without start() suppresses in-flight sampleOnce()', async () => {
  let resolveSample = null;
  const emitted = [];
  const sampler = createActiveWindowSampler({
    provider: {
      getActiveWindowInfo() {
        return new Promise((resolve) => {
          resolveSample = resolve;
        });
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    onChange: (payload) => emitted.push(payload),
  });

  const inFlight = sampler.sampleOnce();
  sampler.stop();
  resolveSample(activeInfo({ x: 100, y: 100, width: 800, height: 600 }));
  const result = await inFlight;

  assert.equal(emitted.length, 0);
  assert.equal(result.reason, 'not-sampled');
  assert.equal(sampler.getLastPayload().reason, 'not-sampled');
});

test('active window sampler reuses in-flight sampleOnce promise and starts fresh after settlement', async () => {
  const resolvers = [];
  let calls = 0;
  const sampler = createActiveWindowSampler({
    provider: {
      getActiveWindowInfo() {
        calls += 1;
        return new Promise((resolve) => {
          resolvers.push(resolve);
        });
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
  });

  const p1 = sampler.sampleOnce();
  const p2 = sampler.sampleOnce();
  assert.equal(p1, p2);
  assert.equal(calls, 1);

  resolvers[0](activeInfo({ x: 50, y: 60, width: 800, height: 600 }, 'first'));
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.active, true);
  assert.equal(r1.window.id, 'first');
  assert.deepEqual(r2, r1);

  const p3 = sampler.sampleOnce();
  assert.equal(calls, 2);
  resolvers[1](activeInfo({ x: 80, y: 60, width: 800, height: 600 }, 'second'));
  const r3 = await p3;
  assert.equal(r3.window.id, 'second');
});

test('active window sampler stop() unconditionally disposes provider and clears in-flight promise', async () => {
  let disposed = 0;
  const resolvers = [];
  const sampler = createActiveWindowSampler({
    provider: {
      getActiveWindowInfo() {
        return new Promise((resolve) => {
          resolvers.push(resolve);
        });
      },
      dispose() {
        disposed += 1;
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
  });

  const cancelled = sampler.sampleOnce();
  sampler.stop();
  assert.equal(disposed, 1, 'dispose() must run even when start() was never called');

  const afterStop = sampler.sampleOnce();
  assert.notEqual(afterStop, cancelled, 'stop() must clear inFlightSample so later callers do not await cancelled promise');
  resolvers[0](activeInfo({ x: 10, y: 10, width: 800, height: 600 }, 'stale'));
  resolvers[1](activeInfo({ x: 20, y: 20, width: 800, height: 600 }, 'fresh'));
  assert.equal((await cancelled).reason, 'not-sampled');
  assert.equal((await afterStop).window.id, 'fresh');

  let stopped = 0;
  const stopOnlySampler = createActiveWindowSampler({
    provider: {
      async getActiveWindowInfo() { return { active: false }; },
      stop() { stopped += 1; },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
  });
  stopOnlySampler.stop();
  assert.equal(stopped, 1, 'stop() fallback must run when dispose() is absent');
});

test('active window sampler handles synchronous provider throw without TDZ or stuck cache', async () => {
  let calls = 0;
  const emitted = [];
  const sampler = createActiveWindowSampler({
    provider: {
      getActiveWindowInfo() {
        calls += 1;
        if (calls === 1) throw new Error('sync boom');
        return Promise.resolve(activeInfo({ x: 40, y: 50, width: 800, height: 600 }, 'recovered'));
      },
    },
    getWindowBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    getDisplays: () => displays,
    onChange: (payload) => emitted.push(payload),
  });

  const first = await sampler.sampleOnce();
  assert.equal(first.active, false);
  assert.equal(first.reason, 'provider-failed');
  assert.equal(calls, 1);

  const second = await sampler.sampleOnce();
  assert.equal(second.active, true);
  assert.equal(second.window.id, 'recovered');
  assert.equal(calls, 2);
  assert.equal(emitted.length, 2);
});
