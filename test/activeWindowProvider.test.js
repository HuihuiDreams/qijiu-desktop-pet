const assert = require('node:assert/strict');
const test = require('node:test');

const {
  createActiveWindowProvider,
  createMacActiveWindowProvider,
  createUnavailableActiveWindowProvider,
  createWindowsActiveWindowProvider,
  getSystemPowerShellPath,
  normalizeActiveWindowInfo,
} = require('../activeWindowProvider');

test('normalizes active window provider records', () => {
  const info = normalizeActiveWindowInfo({
    id: 123,
    title: 'Visual Studio Code',
    ownerName: 'Code',
    bounds: { x: 120, y: 80, width: 1400, height: 900 },
    isMinimized: false,
    isMaximized: false,
    isFullScreen: false,
  }, 1770000000000);

  assert.deepEqual(info, {
    active: true,
    sampledAt: 1770000000000,
    source: 'active-window',
    window: {
      id: '123',
      title: 'Visual Studio Code',
      ownerName: 'Code',
      bounds: { x: 120, y: 80, width: 1400, height: 900 },
      isMinimized: false,
      isMaximized: false,
      isFullScreen: false,
    },
  });
});

test('missing active window bounds become unavailable instead of throwing', () => {
  const info = normalizeActiveWindowInfo({ title: 'No bounds' }, 1770000000000);

  assert.equal(info.active, false);
  assert.equal(info.source, 'unavailable');
  assert.equal(info.reason, 'missing-bounds');
  assert.equal(info.window, null);
});

test('unavailable provider returns stable fallback shape', async () => {
  const provider = createUnavailableActiveWindowProvider('unsupported-platform');
  const info = await provider.getActiveWindowInfo();

  assert.equal(info.active, false);
  assert.equal(info.source, 'unavailable');
  assert.equal(info.reason, 'unsupported-platform');
  assert.equal(info.window, null);
  assert.equal(Number.isFinite(info.sampledAt), true);
});

test('provider selection creates specific implementations based on platform', async () => {
  const winProvider = createActiveWindowProvider('win32', {
    execFile: (_file, _args, _options, callback) => {
      callback(null, JSON.stringify({
        active: true,
        id: '1',
        title: 'Explorer',
        ownerName: 'explorer',
        bounds: { x: 0, y: 0, width: 800, height: 600 },
      }));
    },
  });
  const macProvider = createActiveWindowProvider('darwin', {
    execFile: (_file, _args, _options, callback) => {
      callback(null, 'PreventUserIdleDisplaySleep    0');
    }
  });
  const linuxProvider = createActiveWindowProvider('linux');

  assert.equal((await winProvider.getActiveWindowInfo()).active, true);
  assert.equal((await macProvider.getActiveWindowInfo()).active, true);
  assert.equal((await linuxProvider.getActiveWindowInfo()).reason, 'unsupported-platform');
});

test('Windows provider failure returns unavailable fallback', async () => {
  const provider = createWindowsActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(new Error('boom'), '', 'bad things');
    },
  });

  const info = await provider.getActiveWindowInfo();

  assert.equal(info.active, false);
  assert.equal(info.reason, 'provider-failed');
  assert.equal(info.details.message, 'boom');
  assert.equal(info.details.stderr, 'bad things');
});

test('Windows provider reuses persistent child process across multiple samples', async () => {
  const { EventEmitter } = require('events');
  const { PassThrough } = require('stream');

  let spawnCalls = 0;
  let receivedCommand = '';
  const mockChild = new EventEmitter();
  mockChild.stdin = new PassThrough();
  mockChild.stdout = new PassThrough();
  mockChild.stderr = new PassThrough();
  mockChild.killed = false;
  mockChild.exitCode = null;
  mockChild.kill = () => { mockChild.killed = true; };

  mockChild.stdin.on('data', (chunk) => {
    receivedCommand += chunk.toString();
    mockChild.stdout.write(JSON.stringify({
      active: true,
      id: '42',
      title: 'Persistent Window',
      ownerName: 'Worker',
      bounds: { x: 10, y: 20, width: 800, height: 600 },
    }) + '\n');
  });

  const provider = createWindowsActiveWindowProvider({
    spawn: (_file, _args, _options) => {
      spawnCalls++;
      return mockChild;
    },
  });

  const info1 = await provider.getActiveWindowInfo();
  const info2 = await provider.getActiveWindowInfo();

  assert.equal(spawnCalls, 1, 'powershell should only be spawned once');
  assert.equal(info1.active, true);
  assert.equal(info1.window.title, 'Persistent Window');
  assert.equal(info2.active, true);
  assert.equal(info2.window.id, '42');
  assert.match(receivedCommand, /sample/);

  provider.dispose();
  assert.equal(mockChild.killed, true, 'provider.dispose() should kill child process');
});

test('Windows persistent provider auto-restarts child process after exit', async () => {
  const { EventEmitter } = require('events');
  const { PassThrough } = require('stream');

  let spawnCalls = 0;
  function createChild() {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.killed = false;
    child.exitCode = null;
    child.kill = () => { child.killed = true; };
    child.stdin.on('data', () => {
      child.stdout.write(JSON.stringify({
        active: true,
        id: '100',
        title: 'App',
        ownerName: 'app',
        bounds: { x: 0, y: 0, width: 500, height: 400 },
      }) + '\n');
    });
    return child;
  }

  let currentChild = createChild();
  const provider = createWindowsActiveWindowProvider({
    spawn: () => {
      spawnCalls++;
      return currentChild;
    },
  });

  const first = await provider.getActiveWindowInfo();
  assert.equal(first.active, true);
  assert.equal(spawnCalls, 1);

  currentChild.emit('exit', 1, null);

  currentChild = createChild();
  const second = await provider.getActiveWindowInfo();
  assert.equal(second.active, true);
  assert.equal(spawnCalls, 2);

  provider.dispose();
});

test('Windows persistent provider times out if child does not respond', async () => {
  const { EventEmitter } = require('events');
  const { PassThrough } = require('stream');

  const mockChild = new EventEmitter();
  mockChild.stdin = new PassThrough();
  mockChild.stdout = new PassThrough();
  mockChild.stderr = new PassThrough();
  mockChild.killed = false;
  mockChild.exitCode = null;
  mockChild.kill = () => { mockChild.killed = true; };

  const provider = createWindowsActiveWindowProvider({
    timeoutMs: 50,
    spawn: () => mockChild,
  });

  const info = await provider.getActiveWindowInfo();
  assert.equal(info.active, false);
  assert.equal(info.reason, 'timeout');
  assert.equal(mockChild.killed, true);

  provider.dispose();
});

test('Windows persistent provider handles parse error gracefully', async () => {
  const { EventEmitter } = require('events');
  const { PassThrough } = require('stream');

  const mockChild = new EventEmitter();
  mockChild.stdin = new PassThrough();
  mockChild.stdout = new PassThrough();
  mockChild.stderr = new PassThrough();
  mockChild.killed = false;
  mockChild.exitCode = null;
  mockChild.kill = () => { mockChild.killed = true; };

  mockChild.stdin.on('data', () => {
    mockChild.stdout.write('not-json\n');
  });

  const provider = createWindowsActiveWindowProvider({
    spawn: () => mockChild,
  });

  const info = await provider.getActiveWindowInfo();
  assert.equal(info.active, false);
  assert.equal(info.reason, 'parse-failed');
  assert.equal(mockChild.killed, true, 'child should be killed on parse error to avoid desync');

  provider.dispose();
});

test('Windows persistent provider handles asynchronous stdin errors and recovers', () => {
  const { spawnSync } = require('node:child_process');
  // Isolate the process so an unhandled stream error proves the crash regression.
  const result = spawnSync(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const { EventEmitter } = require('node:events');
    const { PassThrough, Writable } = require('node:stream');
    const { createWindowsActiveWindowProvider } = require(${JSON.stringify(require.resolve('../activeWindowProvider'))});
    let spawnCalls = 0;
    const provider = createWindowsActiveWindowProvider({
      timeoutMs: 100,
      spawn() {
        const child = new EventEmitter();
        child.stdout = new PassThrough();
        child.stderr = new PassThrough();
        child.killed = false;
        child.exitCode = null;
        child.kill = () => { child.killed = true; };
        if (++spawnCalls === 1) {
          child.stdin = new Writable({
            write(_chunk, _encoding, callback) {
              queueMicrotask(() => callback(Object.assign(new Error('pipe closed'), { code: 'EPIPE' })));
            },
          });
        } else {
          child.stdin = new PassThrough();
          child.stdin.on('data', () => {
            child.stdout.write(JSON.stringify({
              active: true, id: '42', bounds: { x: 0, y: 0, width: 800, height: 600 },
            }) + '\\n');
          });
        }
        return child;
      },
    });
    (async () => {
      try {
        const failed = await provider.getActiveWindowInfo();
        assert.equal(failed.reason, 'provider-failed');
        assert.equal(failed.details.stderr, 'pipe closed');
        assert.equal((await provider.getActiveWindowInfo()).active, true);
        assert.equal(spawnCalls, 2);
      } finally {
        provider.dispose();
      }
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `], { encoding: 'utf8', timeout: 5000 });

  assert.equal(result.status, 0, result.stderr || result.error?.message);
});

test('Windows persistent provider ignores old process events after a timeout restart', async (t) => {
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');

  for (const event of ['exit', 'error', 'stdin-error', 'stderr']) {
    await t.test(event, async () => {
      const children = [];
      const provider = createWindowsActiveWindowProvider({
        timeoutMs: 30,
        spawn() {
          const child = new EventEmitter();
          child.stdin = new PassThrough();
          child.stdout = new PassThrough();
          child.stderr = new PassThrough();
          child.exitCode = null;
          child.killed = false;
          child.kill = () => { child.killed = true; };
          children.push(child);
          return child;
        },
      });

      try {
        assert.equal((await provider.getActiveWindowInfo()).reason, 'timeout');
        const pending = provider.getActiveWindowInfo();
        const [oldChild, currentChild] = children;
        if (event === 'exit') oldChild.emit('exit', 1);
        if (event === 'error') oldChild.emit('error', new Error('old process failed'));
        if (event === 'stdin-error') oldChild.stdin.emit('error', new Error('old pipe failed'));
        if (event === 'stderr') oldChild.stderr.write('old process stderr');

        assert.equal(currentChild.killed, false, 'old events must not kill the replacement');
        if (event === 'stderr') {
          currentChild.emit('error', new Error('current process failed'));
          assert.equal((await pending).details.stderr, 'current process failed');
        } else {
          currentChild.stdout.write(JSON.stringify({
            active: true, id: 'new', bounds: { x: 0, y: 0, width: 800, height: 600 },
          }) + '\n');
          assert.equal((await pending).window.id, 'new');
        }
      } finally {
        provider.dispose();
      }
    });
  }
});

test('Windows provider can skip the app window and continue down z-order', async () => {
  let script = '';
  const provider = createWindowsActiveWindowProvider({
    currentPid: 1234,
    execFile: (_file, args, _options, callback) => {
      script = args[args.length - 1];
      callback(null, JSON.stringify({
        active: false,
        reason: 'ignored-window',
      }));
    },
  });

  await provider.getActiveWindowInfo();

  assert.match(script, /GetWindow\(IntPtr hWnd, uint uCmd\)/);
  assert.match(script, /\$GW_HWNDNEXT = 2/);
  assert.match(script, /\$sawIgnoredWindow = \$false/);
  assert.match(script, /\$handle = \[NativeWindow\]::GetWindow\(\$handle, \$GW_HWNDNEXT\)/);
});

test('Windows provider script samples true full-screen signal via monitor bounds', async () => {
  let script = '';
  const provider = createWindowsActiveWindowProvider({
    currentPid: 1234,
    execFile: (_file, args, _options, callback) => {
      script = args[args.length - 1];
      callback(null, JSON.stringify({
        active: true,
        id: '5',
        title: 'PowerPoint Slide Show',
        ownerName: 'POWERPNT',
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        isMaximized: false,
        isFullScreen: true,
      }));
    },
  });

  const info = await provider.getActiveWindowInfo();

  assert.match(script, /MonitorFromWindow/);
  assert.match(script, /GetMonitorInfo/);
  assert.match(script, /SetThreadDpiAwarenessContext\(IntPtr dpiContext\)/);
  assert.match(script, /\$DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = \[IntPtr\]\(-4\)/);
  assert.match(script, /\$isFullScreen = \(-not \$isMaximized\) -and \$coversMonitor/);
  assert.equal(info.window.isFullScreen, true);
  assert.equal(info.window.isMaximized, false);
});

test('Windows provider reports maximized office window as not full-screen', async () => {
  const provider = createWindowsActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(null, JSON.stringify({
        active: true,
        id: '7',
        title: 'Visual Studio Code',
        ownerName: 'Code',
        bounds: { x: 0, y: 0, width: 1920, height: 1040 },
        isMinimized: false,
        isMaximized: true,
        isFullScreen: false,
      }));
    },
  });

  const info = await provider.getActiveWindowInfo();

  assert.equal(info.window.isMaximized, true);
  assert.equal(info.window.isFullScreen, false);
});

test('Windows provider surfaces a connection-bar sample resolved to the fullscreen RDP window', async () => {
  const provider = createWindowsActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(null, JSON.stringify({
        active: true,
        id: '4242',
        title: 'remote - Remote Desktop Connection',
        ownerName: 'mstsc',
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        isMinimized: false,
        isMaximized: true,
        isFullScreen: true,
      }));
    },
  });

  const info = await provider.getActiveWindowInfo();

  assert.equal(info.active, true);
  assert.equal(info.window.ownerName, 'mstsc');
  assert.equal(info.window.isFullScreen, true);
  assert.equal(info.window.isMinimized, false);
});

test('Windows provider reports a transient empty-owner sample without throwing', async () => {
  const provider = createWindowsActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(null, JSON.stringify({
        active: true,
        id: '9',
        ownerName: null,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      }));
    },
  });

  const info = await provider.getActiveWindowInfo();

  assert.equal(info.active, true);
  assert.equal(info.window.ownerName, '');
  assert.equal(info.window.isFullScreen, false);
});

// The PowerShell logic cannot execute off Windows, so these are intentional static
// invariants guarding the most failure-prone constructs; real behavior needs a manual
// Windows RDP check (nested session + connection bar).
test('Windows provider script keeps RDP detection invariants', async () => {
  let script = '';
  const provider = createWindowsActiveWindowProvider({
    execFile: (_file, args, _options, callback) => {
      script = args[args.length - 1];
      callback(null, JSON.stringify({ active: false, reason: 'no-active-window' }));
    },
  });

  await provider.getActiveWindowInfo();

  assert.match(script, /BBarWindowClass/);
  assert.match(script, /\$DWMWA_CLOAKED = \[uint32\]14/);
  assert.match(script, /\$MAX_WINDOW_WALK = 512/);
  assert.match(script, /\^\(mstsc\|msrdc\)\(\?:\\\.exe\)\?\$/);
  assert.match(script, /Get-Process -Id \$pidValue/);
  const zeroFgMatch = script.match(/if \(\$fgHandle -eq \[IntPtr\]::Zero\) \{([\s\S]*?)^\s{2}\}/m);
  assert.ok(zeroFgMatch, 'expected null foreground handle branch');
  assert.match(zeroFgMatch[1], /reason = "null-foreground"/);
  assert.doesNotMatch(zeroFgMatch[1], /reason = "no-active-window"/);
  assert.match(script, /\$reason = "no-active-window"/);
  assert.match(script, /if \(\$sawIgnoredWindow\) \{ \$reason = "ignored-window" \}/);
  for (const header of script.match(/^function\s+[^\r\n]+/gm) || []) {
    assert.doesNotMatch(header, /\[(?:RECT|MONITORINFO)\]/);
  }
});

test('Windows provider parse failure still returns unavailable', async () => {
  const provider = createWindowsActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(null, 'not-json');
    },
  });

  const info = await provider.getActiveWindowInfo();

  assert.equal(info.active, false);
  assert.equal(info.source, 'unavailable');
  assert.equal(info.reason, 'parse-failed');
  assert.equal(info.window, null);
});

test('getSystemPowerShellPath resolves absolute path on win32 (TH-03)', () => {
  const p = getSystemPowerShellPath();
  if (process.platform === 'win32') {
    assert.match(p, /WindowsPowerShell[/\\]v1\.0[/\\]powershell\.exe$/i);
  } else {
    assert.equal(p, 'powershell.exe');
  }
});

test('mac provider uses pmset and parses prevented sleep', async () => {
  const provider = createMacActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(null, 'PreventUserIdleDisplaySleep    1');
    },
  });

  const info = await provider.getActiveWindowInfo();
  assert.equal(info.active, true);
  assert.equal(info.source, 'pmset-assertions');
  assert.equal(info.window.isFullScreen, true);
});

test('mac provider uses pmset and parses no prevented sleep', async () => {
  const provider = createMacActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(null, 'PreventUserIdleDisplaySleep    0');
    },
  });

  const info = await provider.getActiveWindowInfo();
  assert.equal(info.active, true);
  assert.equal(info.source, 'pmset-assertions');
  assert.equal(info.window.isFullScreen, false);
});

test('mac provider returns unavailable fallback on pmset failure', async () => {
  const provider = createMacActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => {
      callback(new Error('pmset missing'), '', 'not found');
    },
  });

  const info = await provider.getActiveWindowInfo();
  assert.equal(info.active, false);
  assert.equal(info.reason, 'provider-failed');
});

test('Windows persistent provider uses 15000ms cold-start timeout, 5000ms warm timeout, and resets on respawn', async (t) => {
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');

  t.mock.timers.enable({ apis: ['setTimeout'] });

  const children = [];
  const provider = createWindowsActiveWindowProvider({
    spawn() {
      const child = new EventEmitter();
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.killed = false;
      child.exitCode = null;
      child.kill = () => { child.killed = true; };
      children.push(child);
      return child;
    },
  });

  try {
    // 1. Cold start: survives past 5000ms, receives valid line at 10000ms (< 15000ms).
    const firstPromise = provider.getActiveWindowInfo();
    t.mock.timers.tick(6000);
    assert.equal(children[0].killed, false, 'cold start should not time out at warm 5000ms');

    children[0].stdout.write(JSON.stringify({
      active: true,
      id: '1',
      title: 'Warm',
      ownerName: 'Code',
      bounds: { x: 0, y: 0, width: 800, height: 600 },
    }) + '\n');
    const firstInfo = await firstPromise;
    assert.equal(firstInfo.active, true);

    // 2. Warm child: times out at 5000ms.
    const secondPromise = provider.getActiveWindowInfo();
    t.mock.timers.tick(5000);
    const secondInfo = await secondPromise;
    assert.equal(secondInfo.reason, 'timeout');
    assert.equal(children[0].killed, true);

    // 3. Respawned child: resets back to 15000ms cold-start timeout.
    const thirdPromise = provider.getActiveWindowInfo();
    t.mock.timers.tick(6000);
    assert.equal(children[1].killed, false, 'respawned child should reset to 15000ms startup timeout');
    t.mock.timers.tick(9000);
    const thirdInfo = await thirdPromise;
    assert.equal(thirdInfo.reason, 'timeout');
    assert.equal(children[1].killed, true);
  } finally {
    provider.dispose();
  }
});

test('providers stamp sampledAt on response arrival instead of request start', async (t) => {
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');

  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10_000 });

  // 1. Windows persistent provider (response + timeout)
  const children = [];
  const persistentProvider = createWindowsActiveWindowProvider({
    spawn() {
      const child = new EventEmitter();
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.killed = false;
      child.exitCode = null;
      child.kill = () => { child.killed = true; };
      children.push(child);
      return child;
    },
  });

  try {
    const firstPromise = persistentProvider.getActiveWindowInfo();
    t.mock.timers.tick(8_000);
    children[0].stdout.write(JSON.stringify({
      active: true,
      id: '1',
      title: 'Cold Start',
      ownerName: 'Code',
      bounds: { x: 0, y: 0, width: 800, height: 600 },
    }) + '\n');
    const firstInfo = await firstPromise;
    assert.equal(firstInfo.active, true);
    assert.equal(firstInfo.sampledAt, 18_000);

    const timeoutPromise = persistentProvider.getActiveWindowInfo();
    t.mock.timers.tick(5_000);
    const timeoutInfo = await timeoutPromise;
    assert.equal(timeoutInfo.reason, 'timeout');
    assert.equal(timeoutInfo.sampledAt, 23_000);
  } finally {
    persistentProvider.dispose();
  }

  // 2. Windows one-shot provider
  let oneShotCallback = null;
  const oneShotProvider = createWindowsActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => { oneShotCallback = callback; },
  });
  const oneShotPromise = oneShotProvider.getActiveWindowInfo();
  t.mock.timers.tick(3_000);
  oneShotCallback(null, JSON.stringify({
    active: true,
    id: '2',
    title: 'OneShot',
    ownerName: 'Code',
    bounds: { x: 0, y: 0, width: 800, height: 600 },
  }));
  const oneShotInfo = await oneShotPromise;
  assert.equal(oneShotInfo.sampledAt, 26_000);

  // 3. macOS provider
  let macCallback = null;
  const macProvider = createMacActiveWindowProvider({
    execFile: (_file, _args, _options, callback) => { macCallback = callback; },
  });
  const macPromise = macProvider.getActiveWindowInfo();
  t.mock.timers.tick(2_000);
  macCallback(null, 'PreventUserIdleDisplaySleep    0');
  const macInfo = await macPromise;
  assert.equal(macInfo.sampledAt, 28_000);
});
