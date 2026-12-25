const assert = require('node:assert/strict');
const test = require('node:test');

const {
  collectMeetingUdpSnapshot,
  createMeetingDetector,
  getSafeChildProcessEnv,
  getSystemBinaryPath,
  _clearDarwinBinaryPathCacheForQA,
} = require('../meetingDetector');

function createExecFileStub(outputsByCommand) {
  return (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const key = [command, ...(args || [])].join(' ');
    const outputs = outputsByCommand[key];
    if (!outputs || outputs.length === 0) {
      cb(new Error(`unexpected command: ${key}`));
      return;
    }
    const next = outputs.shift();
    if (next instanceof Error) {
      cb(next);
      return;
    }
    cb(null, next, '');
  };
}

test('Windows snapshot counts UDP endpoints for current Teams PIDs only', async () => {
  const execFile = createExecFileStub({
    'tasklist /fo csv /nh': [
      [
        '"ms-teams.exe","8604","Console","1","10,000 K"',
        '"ms-teams.exe","27000","Console","1","20,000 K"',
        '"notepad.exe","1234","Console","1","5,000 K"',
      ].join('\r\n'),
    ],
    'netstat -ano -p udp': [
      [
        '  UDP    0.0.0.0:50000          *:*                                    27000',
        '  UDP    0.0.0.0:50001          *:*                                    27000',
        '  UDP    0.0.0.0:50002          *:*                                    27000',
        '  UDP    0.0.0.0:50003          *:*                                    27000',
        '  UDP    0.0.0.0:50004          *:*                                    27000',
        '  UDP    0.0.0.0:50005          *:*                                    27000',
        '  UDP    0.0.0.0:60000          *:*                                    1234',
      ].join('\r\n'),
    ],
  });

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'win32',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, true);
  assert.deepEqual(snapshot.detectedApps, ['Teams']);
  assert.deepEqual(
    snapshot.apps.find((app) => app.name === 'Teams').processes.map((processInfo) => processInfo.udpCount),
    [0, 6],
  );
});

test('Windows snapshot skips netstat when no known meeting process is running', async () => {
  const execFile = createExecFileStub({
    'tasklist /fo csv /nh': [
      '"notepad.exe","1234","Console","1","5,000 K"',
    ],
  });

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'win32',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, false);
  assert.deepEqual(snapshot.detectedApps, []);
  assert.deepEqual(snapshot.apps, []);
});

test('Windows snapshot treats known processes without enough UDP endpoints as inactive', async () => {
  const execFile = createExecFileStub({
    'tasklist /fo csv /nh': [
      '"Zoom.exe","8800","Console","1","10,000 K"',
    ],
    'netstat -ano -p udp': [
      [
        '  UDP    0.0.0.0:50000          *:*                                    8800',
        '  UDP    0.0.0.0:60000          *:*                                    1234',
      ].join('\r\n'),
    ],
  });

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'win32',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, false);
  assert.deepEqual(snapshot.detectedApps, []);
  assert.deepEqual(
    snapshot.apps.find((app) => app.name === 'Zoom').processes.map((processInfo) => processInfo.udpCount),
    [1],
  );
});

test('Windows snapshot falls back to PowerShell process lookup when tasklist is denied', async () => {
  const execFile = (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const key = [command, ...(args || [])].join(' ');
    if (key === 'tasklist /fo csv /nh') {
      cb(new Error('Command failed: tasklist /fo csv /nh'));
      return;
    }
    if (command === 'powershell.exe') {
      cb(null, [
        '"ImageName","PID"',
        '"ms-teams.exe","7712"',
      ].join('\r\n'), '');
      return;
    }
    if (key === 'netstat -ano -p udp') {
      cb(null, [
        '  UDP    0.0.0.0:50000          *:*                                    7712',
        '  UDP    0.0.0.0:50001          *:*                                    7712',
        '  UDP    0.0.0.0:50002          *:*                                    7712',
        '  UDP    0.0.0.0:50003          *:*                                    7712',
        '  UDP    0.0.0.0:50004          *:*                                    7712',
      ].join('\r\n'), '');
      return;
    }
    cb(new Error(`unexpected command: ${key}`));
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'win32',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, true);
  assert.deepEqual(snapshot.detectedApps, ['Teams']);
  assert.equal(snapshot.apps.find((app) => app.name === 'Teams').processes[0].pid, '7712');
});

test('Windows snapshot returns inactive when process lookup commands are denied', async () => {
  let netstatCalled = false;
  const execFile = (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const key = [command, ...(args || [])].join(' ');
    if (key === 'tasklist /fo csv /nh') {
      cb(new Error('Command failed: tasklist /fo csv /nh'));
      return;
    }
    if (command === 'powershell.exe') {
      cb(new Error('Command failed: powershell.exe'));
      return;
    }
    if (key === 'netstat -ano -p udp') {
      netstatCalled = true;
    }
    cb(new Error(`unexpected command: ${key}`));
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'win32',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(netstatCalled, false);
  assert.deepEqual(snapshot, {
    platform: 'win32',
    isActive: false,
    isUnknown: true,
    detectedApps: [],
    apps: [],
  });
});

test('Windows snapshot marks UDP state unknown when netstat is denied', async () => {
  const execFile = createExecFileStub({
    'tasklist /fo csv /nh': [
      '"ms-teams.exe","7712","Console","1","10,000 K"',
    ],
    'netstat -ano -p udp': [
      new Error('Command failed: netstat -ano -p udp'),
    ],
  });

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'win32',
    execFile,
    udpThreshold: 5,
  });

  assert.deepEqual(snapshot, {
    platform: 'win32',
    isActive: false,
    isUnknown: true,
    detectedApps: [],
    apps: [
      {
        name: 'Teams',
        processNames: ['ms-teams.exe', 'Teams.exe'],
        active: false,
        processes: [
          {
            processName: 'ms-teams.exe',
            pid: '7712',
            udpCount: 0,
            udpEndpoints: [],
          },
        ],
      },
    ],
  });
});

test('meeting detector keeps current state when a snapshot is unknown', async () => {
  let now = 0;
  const starts = [];
  const ends = [];
  const errors = [];
  const samples = [
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: false, isUnknown: true, detectedApps: [], apps: [] },
    { isActive: false, detectedApps: [], apps: [] },
  ];

  const detector = createMeetingDetector({
    getSnapshot: async () => samples.shift(),
    now: () => now,
    startConfirmations: 2,
    endGraceMs: 15000,
    onMeetingStart: (payload) => starts.push(payload),
    onMeetingEnd: (payload) => ends.push(payload),
    onError: (error) => errors.push(error),
  });

  await detector.sampleOnce();
  now = 5000;
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(starts.length, 1);

  now = 20000;
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(errors.length, 0);
  assert.equal(ends.length, 0);

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, false);
  assert.equal(ends.length, 1);
});

test('macOS snapshot counts UDP endpoints from pgrep and lsof', async () => {
  const execFile = createExecFileStub({
    'pgrep -x zoom.us': ['4242\n'],
    'lsof -a -nP -i UDP -p 4242 -Fn': [
      [
        'n*:50000',
        'n*:50001',
        'n*:50002',
        'n*:50003',
        'n*:50004',
      ].join('\n'),
    ],
  });

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, true);
  assert.deepEqual(snapshot.detectedApps, ['Zoom']);
  assert.deepEqual(
    snapshot.apps.find((app) => app.name === 'Zoom').processes.map((processInfo) => processInfo.udpCount),
    [5],
  );
});

test('macOS snapshot enforces intersection (-a) so other process UDP and non-network files are excluded', async () => {
  const fakeSystemFiles = [
    { pid: '4242', protocol: 'FILE', name: '/Users/test/zoom.log' },
    { pid: '9999', protocol: 'UDP', name: '*:50000' },
    { pid: '9999', protocol: 'UDP', name: '*:50001' },
    { pid: '9999', protocol: 'UDP', name: '*:50002' },
    { pid: '9999', protocol: 'UDP', name: '*:50003' },
    { pid: '9999', protocol: 'UDP', name: '*:50004' },
    { pid: '9999', protocol: 'UDP', name: '*:50005' },
  ];

  const execFile = (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    if (command === 'pgrep' && args[0] === '-x' && args[1] === 'zoom.us') {
      cb(null, '4242\n', '');
      return;
    }
    if (command === 'lsof') {
      const hasAnd = args.includes('-a');
      const pIndex = args.indexOf('-p');
      const targetPid = pIndex !== -1 ? args[pIndex + 1] : null;
      const iIndex = args.indexOf('-i');
      const targetProto = iIndex !== -1 ? args[iIndex + 1] : null;

      let matched;
      if (hasAnd) {
        matched = fakeSystemFiles.filter((f) =>
          (!targetPid || f.pid === targetPid) &&
          (!targetProto || f.protocol === targetProto)
        );
      } else {
        matched = fakeSystemFiles.filter((f) =>
          (targetPid && f.pid === targetPid) ||
          (targetProto && f.protocol === targetProto)
        );
      }

      const output = matched.map((f) => `n${f.name}`).join('\n');
      cb(null, output, '');
      return;
    }
    const err = new Error(`unexpected command: ${command} ${args.join(' ')}`);
    if (command === 'pgrep') err.code = 1;
    cb(err);
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, false);
  assert.deepEqual(snapshot.detectedApps, []);
  assert.deepEqual(
    snapshot.apps.find((app) => app.name === 'Zoom').processes.map((processInfo) => processInfo.udpCount),
    [0],
  );
});

test('macOS snapshot activates when target process UDP endpoints reach threshold with intersection', async () => {
  const fakeSystemFiles = [
    { pid: '4242', protocol: 'FILE', name: '/Users/test/zoom.log' },
    { pid: '4242', protocol: 'UDP', name: '*:50000' },
    { pid: '4242', protocol: 'UDP', name: '*:50001' },
    { pid: '4242', protocol: 'UDP', name: '*:50002' },
    { pid: '4242', protocol: 'UDP', name: '*:50003' },
    { pid: '4242', protocol: 'UDP', name: '*:50004' },
    { pid: '9999', protocol: 'UDP', name: '*:60000' },
  ];

  const execFile = (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    if (command === 'pgrep' && args[0] === '-x' && args[1] === 'zoom.us') {
      cb(null, '4242\n', '');
      return;
    }
    if (command === 'lsof') {
      const hasAnd = args.includes('-a');
      const pIndex = args.indexOf('-p');
      const targetPid = pIndex !== -1 ? args[pIndex + 1] : null;
      const iIndex = args.indexOf('-i');
      const targetProto = iIndex !== -1 ? args[iIndex + 1] : null;

      let matched;
      if (hasAnd) {
        matched = fakeSystemFiles.filter((f) =>
          (!targetPid || f.pid === targetPid) &&
          (!targetProto || f.protocol === targetProto)
        );
      } else {
        matched = fakeSystemFiles.filter((f) =>
          (targetPid && f.pid === targetPid) ||
          (targetProto && f.protocol === targetProto)
        );
      }

      const output = matched.map((f) => `n${f.name}`).join('\n');
      cb(null, output, '');
      return;
    }
    const err = new Error(`unexpected command: ${command} ${args.join(' ')}`);
    if (command === 'pgrep') err.code = 1;
    cb(err);
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, true);
  assert.deepEqual(snapshot.detectedApps, ['Zoom']);
  assert.deepEqual(
    snapshot.apps.find((app) => app.name === 'Zoom').processes.map((processInfo) => processInfo.udpCount),
    [5],
  );
});

test('unsupported platforms return an inactive snapshot without executing commands', async () => {
  let execCalled = false;
  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'linux',
    execFile: () => {
      execCalled = true;
    },
  });

  assert.equal(execCalled, false);
  assert.deepEqual(snapshot, {
    platform: 'linux',
    isActive: false,
    detectedApps: [],
    apps: [],
  });
});

test('meeting detector starts after two hits and ends after the grace window', async () => {
  let now = 0;
  const starts = [];
  const ends = [];
  const samples = [
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: false, detectedApps: [], apps: [] },
    { isActive: false, detectedApps: [], apps: [] },
  ];

  const detector = createMeetingDetector({
    getSnapshot: async () => samples.shift(),
    now: () => now,
    startConfirmations: 2,
    endGraceMs: 15000,
    onMeetingStart: (payload) => starts.push(payload),
    onMeetingEnd: (payload) => ends.push(payload),
  });

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, false);
  assert.equal(starts.length, 0);

  now = 5000;
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(starts.length, 1);
  assert.deepEqual(starts[0].detectedApps, ['Teams']);

  now = 10000;
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(ends.length, 0);

  now = 20000;
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, false);
  assert.equal(ends.length, 1);
});

test('meeting detector does not emit duplicate starts while still inside the grace window', async () => {
  let now = 0;
  const starts = [];
  const samples = [
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: false, detectedApps: [], apps: [] },
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: true, detectedApps: ['Teams'], apps: [] },
  ];

  const detector = createMeetingDetector({
    getSnapshot: async () => samples.shift(),
    now: () => now,
    startConfirmations: 2,
    endGraceMs: 15000,
    onMeetingStart: (payload) => starts.push(payload),
  });

  await detector.sampleOnce();
  now = 5000;
  await detector.sampleOnce();
  now = 10000;
  await detector.sampleOnce();
  now = 12000;
  await detector.sampleOnce();
  now = 17000;
  await detector.sampleOnce();

  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(starts.length, 1);
});

test('meeting detector keeps current state when a scan fails', async () => {
  let now = 0;
  const starts = [];
  const ends = [];
  const errors = [];
  const samples = [
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    { isActive: true, detectedApps: ['Teams'], apps: [] },
    new Error('scan timed out'),
    { isActive: false, detectedApps: [], apps: [] },
  ];

  const detector = createMeetingDetector({
    getSnapshot: async () => {
      const next = samples.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    now: () => now,
    startConfirmations: 2,
    endGraceMs: 15000,
    onMeetingStart: (payload) => starts.push(payload),
    onMeetingEnd: (payload) => ends.push(payload),
    onError: (error) => errors.push(error),
  });

  await detector.sampleOnce();
  now = 5000;
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(starts.length, 1);

  now = 20000;
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(errors.length, 1);
  assert.equal(ends.length, 0);

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, false);
  assert.equal(ends.length, 1);
});

test('getSystemBinaryPath resolves absolute paths to protect against PATH hijacking (TH-03)', () => {
  if (process.platform === 'win32') {
    const p1 = getSystemBinaryPath('tasklist');
    assert.match(p1, /System32[/\\]tasklist\.exe$/i);
    const p2 = getSystemBinaryPath('powershell.exe');
    assert.match(p2, /WindowsPowerShell[/\\]v1\.0[/\\]powershell\.exe$/i);
  } else if (process.platform === 'darwin') {
    const p1 = getSystemBinaryPath('pgrep');
    assert.match(p1, /^[/\\](usr[/\\]bin|bin)[/\\]pgrep$/);
  }
});

test('getSafeChildProcessEnv returns restricted PATH whitelist (SBP-003)', () => {
  const env = getSafeChildProcessEnv();
  if (process.platform === 'win32') {
    assert.match(env.PATH, /System32/i);
    assert.match(env.Path, /System32/i);
  } else {
    assert.equal(env.PATH, '/usr/bin:/bin:/usr/sbin');
  }
});

test('macOS snapshot treats process as having 0 UDP endpoints if lsof fails', async () => {
  const execFile = (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const key = [command, ...(args || [])].join(' ');
    if (key === 'pgrep -x zoom.us') {
      cb(null, '4242\n', '');
      return;
    }
    if (command === 'lsof') {
      cb(new Error('lsof failed'));
      return;
    }
    const err = new Error(`unexpected command: ${key}`);
    if (command === 'pgrep') err.code = 1;
    cb(err);
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(snapshot.isActive, false);
  assert.deepEqual(
    snapshot.apps.find((app) => app.name === 'Zoom').processes.map((processInfo) => processInfo.udpCount),
    [0],
  );
});

test('meeting detector start and stop control polling interval', async () => {
  let intervalCb = null;
  let cleared = false;
  
  const detector = createMeetingDetector({
    getSnapshot: async () => ({ isActive: false }),
    setIntervalImpl: (cb) => {
      intervalCb = cb;
      return 123;
    },
    clearIntervalImpl: (id) => {
      if (id === 123) cleared = true;
    }
  });

  detector.start();
  detector.start(); // second start does nothing
  assert.ok(intervalCb !== null);
  
  // manually trigger interval
  intervalCb();
  
  detector.stop();
  detector.stop(); // second stop does nothing
  assert.equal(cleared, true);
});

test('macOS getSystemBinaryPath caches binary path checks', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
  const fs = require('fs');
  const originalExistsSync = fs.existsSync;
  let existsSyncCallCount = 0;

  _clearDarwinBinaryPathCacheForQA();
  try {
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    fs.existsSync = (p) => {
      existsSyncCallCount++;
      return true;
    };

    const firstPgrep = getSystemBinaryPath('pgrep');
    const secondPgrep = getSystemBinaryPath('pgrep');
    assert.equal(firstPgrep, '/usr/bin/pgrep');
    assert.equal(secondPgrep, '/usr/bin/pgrep');
    assert.equal(existsSyncCallCount, 1, 'fs.existsSync should only be called once for cached pgrep');

    const firstLsof = getSystemBinaryPath('lsof');
    const secondLsof = getSystemBinaryPath('lsof');
    assert.equal(firstLsof, '/usr/sbin/lsof');
    assert.equal(secondLsof, '/usr/sbin/lsof');
    assert.equal(existsSyncCallCount, 2, 'fs.existsSync should only be called once for cached lsof');
  } finally {
    _clearDarwinBinaryPathCacheForQA();
    Object.defineProperty(process, 'platform', originalPlatform);
    fs.existsSync = originalExistsSync;
  }
});

test('macOS snapshot probes meeting apps in parallel and preserves order', async () => {
  let activeInFlightProbes = 0;
  let maxConcurrentProbes = 0;

  const execFile = (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const key = [command, ...(args || [])].join(' ');

    activeInFlightProbes++;
    if (activeInFlightProbes > maxConcurrentProbes) {
      maxConcurrentProbes = activeInFlightProbes;
    }

    setTimeout(() => {
      activeInFlightProbes--;
      if (key === 'pgrep -x Teams') {
        cb(null, '1001\n', '');
      } else if (key === 'pgrep -x zoom.us') {
        cb(null, '1002\n', '');
      } else if (key.startsWith('lsof -a -nP -i UDP -p 1001')) {
        cb(null, 'n*:50000\nn*:50001\nn*:50002\nn*:50003\nn*:50004\n', '');
      } else if (key.startsWith('lsof -a -nP -i UDP -p 1002')) {
        cb(null, 'n*:50010\n', '');
      } else {
        cb(Object.assign(new Error('Process not running'), { code: 1 }));
      }
    }, 10);
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(maxConcurrentProbes > 1, true, 'Probing should happen concurrently across apps');
  assert.equal(snapshot.isActive, true);
  assert.deepEqual(snapshot.detectedApps, ['Teams']);
  assert.deepEqual(snapshot.apps.map(a => a.name), ['Teams', 'Zoom']);
});

test('macOS snapshot probes multiple PIDs of the same app in parallel via lsof', async () => {
  let activeInFlightLsof = 0;
  let maxConcurrentLsof = 0;

  const execFile = (command, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const key = [command, ...(args || [])].join(' ');

    if (key === 'pgrep -x zoom.us') {
      cb(null, '2001\n2002\n2003\n', '');
      return;
    }

    if (key.startsWith('lsof -a -nP -i UDP -p')) {
      activeInFlightLsof++;
      if (activeInFlightLsof > maxConcurrentLsof) {
        maxConcurrentLsof = activeInFlightLsof;
      }
      setTimeout(() => {
        activeInFlightLsof--;
        if (key.includes('-p 2002')) {
          cb(null, 'n*:50000\nn*:50001\nn*:50002\nn*:50003\nn*:50004\n', '');
        } else {
          cb(null, '', '');
        }
      }, 10);
      return;
    }

    cb(Object.assign(new Error('Process not running'), { code: 1 }));
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    meetingApps: [{ name: 'Zoom', darwin: ['zoom.us'] }],
    udpThreshold: 5,
  });

  assert.equal(maxConcurrentLsof, 3, 'All PIDs of the process should run lsof concurrently');
  assert.equal(snapshot.isActive, true);
  assert.deepEqual(snapshot.detectedApps, ['Zoom']);
  const zoomApp = snapshot.apps.find((app) => app.name === 'Zoom');
  assert.deepEqual(
    zoomApp.processes.map((p) => p.pid),
    ['2001', '2002', '2003'],
  );
  assert.deepEqual(
    zoomApp.processes.map((p) => p.udpCount),
    [0, 5, 0],
  );
});

test('runExecFile passes windowsHide: true for Windows commands including PowerShell fallback', async () => {
  const seenOptions = [];
  const execFile = (command, args, options, callback) => {
    seenOptions.push({ command, args, options });
    if (command === 'tasklist') {
      callback(new Error('tasklist denied'));
      return;
    }
    if (command === 'powershell.exe') {
      callback(null, '"ImageName","PID"\r\n"ms-teams.exe","4100"', '');
      return;
    }
    if (command === 'netstat') {
      callback(null, '', '');
      return;
    }
    callback(new Error(`unexpected command: ${command}`));
  };

  await collectMeetingUdpSnapshot({
    platform: 'win32',
    execFile,
  });

  assert.equal(seenOptions.length, 3);
  for (const call of seenOptions) {
    assert.equal(call.options.windowsHide, true, `${call.command} should receive windowsHide: true`);
  }
});

test('macOS Webex detection matches both Webex and long Cisco Webex Meetings and deduplicates PIDs', async () => {
  const pgrepCalls = [];
  const lsofCalls = [];
  const execFile = (command, args, _options, callback) => {
    if (command === 'pgrep') {
      pgrepCalls.push(args);
      if (args[0] === '-x' && args[1] === 'Webex') {
        callback(null, '3001\n', '');
        return;
      }
      if (args[0] === '-x' && args[1] === 'Cisco Webex Meetings') {
        callback(null, '3001\n3002\n', '');
        return;
      }
      callback(Object.assign(new Error('not running'), { code: 1 }));
      return;
    }
    if (command === 'lsof') {
      const pid = args[args.indexOf('-p') + 1];
      lsofCalls.push(pid);
      if (pid === '3002') {
        callback(null, 'n*:50000\nn*:50001\nn*:50002\nn*:50003\nn*:50004\n', '');
      } else {
        callback(null, '', '');
      }
      return;
    }
    callback(new Error(`unexpected command: ${command}`));
  };

  const snapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });

  assert.equal(
    pgrepCalls.some((args) => args[0] === '-x' && args[1] === 'Webex'),
    true,
  );
  assert.equal(
    pgrepCalls.some((args) => args[0] === '-x' && args[1] === 'Cisco Webex Meetings'),
    true,
  );
  assert.equal(pgrepCalls.some((args) => args[0] !== '-x'), false, 'macOS pgrep should only use exact-name matching');
  assert.deepEqual(lsofCalls, ['3001', '3002'], 'duplicate PID across processNames should only be queried once');
  assert.equal(snapshot.isActive, true);
  assert.deepEqual(snapshot.detectedApps, ['Webex']);
  const webexApp = snapshot.apps.find((app) => app.name === 'Webex');
  assert.deepEqual(webexApp.processes.map((p) => p.pid), ['3001', '3002']);
});

test('macOS pgrep accepts every argument list the detector sends', { skip: process.platform !== 'darwin' }, async () => {
  const { spawnSync } = require('node:child_process');
  const pgrepCalls = [];
  const execFile = (command, args, _options, callback) => {
    if (command === 'pgrep') pgrepCalls.push(args);
    callback(Object.assign(new Error('not running'), { code: 1 }));
  };
  await collectMeetingUdpSnapshot({ platform: 'darwin', execFile });
  assert.ok(pgrepCalls.length > 0);
  for (const args of pgrepCalls) {
    const result = spawnSync(getSystemBinaryPath('pgrep'), args, { encoding: 'utf8' });
    // pgrep exits 0 (match) or 1 (no match); 2 means the arguments are invalid.
    assert.notEqual(result.status, 2, `pgrep ${args.join(' ')} failed: ${result.stderr}`);
  }
});

test('macOS lsof timeout marks snapshot isUnknown and preserves an active meeting', async () => {
  let lsofTimedOut = false;
  const execFile = (command, args, _options, callback) => {
    if (command === 'pgrep' && args[0] === '-x' && args[1] === 'zoom.us') {
      callback(null, '4242\n', '');
      return;
    }
    if (command === 'lsof') {
      if (lsofTimedOut) {
        const timeoutErr = new Error('lsof timed out');
        timeoutErr.killed = true;
        callback(timeoutErr);
      } else {
        callback(null, 'n*:50000\nn*:50001\nn*:50002\nn*:50003\nn*:50004\n', '');
      }
      return;
    }
    callback(Object.assign(new Error('not running'), { code: 1 }));
  };

  let now = 0;
  const ends = [];
  const detector = createMeetingDetector({
    platform: 'darwin',
    execFile,
    now: () => now,
    startConfirmations: 1,
    endGraceMs: 15000,
    onMeetingEnd: (payload) => ends.push(payload),
  });

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);

  lsofTimedOut = true;
  now = 20000;
  const timedOutSnapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });
  assert.equal(timedOutSnapshot.isActive, false);
  assert.equal(timedOutSnapshot.isUnknown, true);
  assert.equal('timedOut' in timedOutSnapshot.apps[0].processes[0], false);

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(ends.length, 0);
});

test('macOS pgrep timeout marks snapshot isUnknown and preserves an active meeting', async () => {
  let pgrepTimedOut = false;
  const execFile = (command, args, _options, callback) => {
    if (command === 'pgrep' && args[0] === '-x' && args[1] === 'zoom.us') {
      if (pgrepTimedOut) {
        const timeoutErr = new Error('pgrep timed out');
        timeoutErr.killed = true;
        timeoutErr.signal = 'SIGTERM';
        callback(timeoutErr);
      } else {
        callback(null, '4242\n', '');
      }
      return;
    }
    if (command === 'lsof') {
      callback(null, 'n*:50000\nn*:50001\nn*:50002\nn*:50003\nn*:50004\n', '');
      return;
    }
    const absentErr = new Error('not running');
    absentErr.code = 1;
    callback(absentErr);
  };

  let now = 0;
  const ends = [];
  const detector = createMeetingDetector({
    platform: 'darwin',
    execFile,
    now: () => now,
    startConfirmations: 1,
    endGraceMs: 15000,
    onMeetingEnd: (payload) => ends.push(payload),
  });

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);

  pgrepTimedOut = true;
  now = 20000;
  const timedOutSnapshot = await collectMeetingUdpSnapshot({
    platform: 'darwin',
    execFile,
    udpThreshold: 5,
  });
  assert.equal(timedOutSnapshot.isActive, false);
  assert.equal(timedOutSnapshot.isUnknown, true);
  assert.deepEqual(timedOutSnapshot.apps, []);

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(ends.length, 0);
});

test('meeting detector stop() cancels in-flight sampleOnce() resolution and rejection', async () => {
  let resolvePendingSnapshot;
  let rejectPendingSnapshot;
  let callIndex = 0;
  const starts = [];
  const errors = [];

  const detector = createMeetingDetector({
    startConfirmations: 1,
    onMeetingStart: (payload) => starts.push(payload),
    onError: (err) => errors.push(err),
    getSnapshot: () => new Promise((resolve, reject) => {
      callIndex += 1;
      if (callIndex === 1) {
        resolvePendingSnapshot = resolve;
      } else {
        rejectPendingSnapshot = reject;
      }
    }),
  });

  const firstSample = detector.sampleOnce();
  detector.stop();
  resolvePendingSnapshot({ isActive: true, detectedApps: ['Teams'], apps: [] });
  const stateAfterResolve = await firstSample;

  assert.equal(stateAfterResolve.isInMeeting, false);
  assert.equal(starts.length, 0);

  const secondSample = detector.sampleOnce();
  detector.stop();
  rejectPendingSnapshot(new Error('late error'));
  const stateAfterReject = await secondSample;

  assert.equal(stateAfterReject.isInMeeting, false);
  assert.equal(errors.length, 0);
});

test('meeting detector clamps lastMeetingDetectedAt on backward wall-clock jump so meetings still end', async () => {
  let now = 100000;
  let active = true;
  const ends = [];

  const detector = createMeetingDetector({
    getSnapshot: async () => ({
      isActive: active,
      detectedApps: active ? ['Teams'] : [],
      apps: [],
    }),
    now: () => now,
    startConfirmations: 1,
    endGraceMs: 15000,
    onMeetingEnd: (payload) => ends.push(payload),
  });

  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);

  active = false;
  now = 50000; // wall clock jumped backward by 50s
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, true);
  assert.equal(detector.getState().lastMeetingDetectedAt, 50000);
  assert.equal(ends.length, 0);

  now = 65000; // endGraceMs elapsed from clamped timestamp
  await detector.sampleOnce();
  assert.equal(detector.getState().isInMeeting, false);
  assert.equal(ends.length, 1);
});

for (const [label, errorProps] of [
  ['exit code 2', { code: 2 }],
  ['ENOENT', { code: 'ENOENT' }],
]) {
  test(`macOS pgrep ${label} marks snapshot isUnknown`, async () => {
    const execFile = (_command, _args, _options, callback) => {
      callback(Object.assign(new Error(`pgrep failed (${label})`), errorProps));
    };

    const snapshot = await collectMeetingUdpSnapshot({
      platform: 'darwin',
      execFile,
      meetingApps: [{ name: 'Zoom', darwin: ['zoom.us'] }],
      udpThreshold: 5,
    });

    assert.equal(snapshot.isActive, false);
    assert.equal(snapshot.isUnknown, true);
    assert.deepEqual(snapshot.apps, []);
  });
}

