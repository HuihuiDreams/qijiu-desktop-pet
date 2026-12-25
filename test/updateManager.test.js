const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const test = require('node:test');

const {
  classifyUpdateError,
  createMacManualUpdateManager,
  createUpdateManager,
  isNewerVersion,
  verifyDownloadedPackageIntegrity,
} = require('../updateManager');

function tick(iterations = 10) {
  return new Promise((resolve) => {
    let count = 0;
    const step = () => {
      count += 1;
      if (count >= iterations) {
        resolve();
      } else {
        setImmediate(step);
      }
    };
    setImmediate(step);
  });
}

async function waitFor(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) {
      throw new Error('Timed out waiting for update handler completion');
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function createVerifiedDownloadInfo(metadata = {}) {
  const crypto = require('node:crypto');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-verified-update-'));
  const downloadedFile = path.join(tmpDir, 'installer.bin');
  const contents = 'verified-update-package';
  fs.writeFileSync(downloadedFile, contents);
  return {
    info: {
      ...metadata,
      downloadedFile,
      sha512: crypto.createHash('sha512').update(contents).digest('base64'),
    },
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

function createHarness(options = {}) {
  const updater = new EventEmitter();
  const messages = [];
  const logErrors = [];
  const progressEvents = [];
  const mainWindow = options.mainWindow || null;
  let refreshCount = 0;

  updater.checkForUpdates = options.checkForUpdates
    ? () => options.checkForUpdates(updater)
    : async () => {
        updater.checked = true;
      };
  updater.downloadUpdate = options.downloadUpdate
    ? () => options.downloadUpdate(updater)
    : async () => {
        updater.downloaded = true;
      };
  updater.quitAndInstall = (...args) => {
    updater.quitAndInstallArgs = args;
  };

  const manager = createUpdateManager({
    getAutoUpdater: () => updater,
    getLog: () => ({
      error: (...args) => logErrors.push(args),
    }),
  });

  const responses = [...(options.responses || [])];
  manager.initUpdateManager({
    app: options.app || { isPackaged: options.isPackaged ?? true },
    dialog: {
      showMessageBox: async (messageOptions) => {
        messages.push(messageOptions);
        return responses.shift() || { response: 0 };
      },
    },
    getMainWindow: () => mainWindow,
    refreshTrayMenu: () => {
      refreshCount += 1;
    },
    updateProgressUi: {
      showChecking: (payload) => progressEvents.push(['checking', payload]),
      showDownloading: (payload) => progressEvents.push(['downloading', payload]),
      setProgress: (percent) => progressEvents.push(['progress', percent]),
      close: () => progressEvents.push(['close']),
    },
    t: options.t,
  });

  return {
    manager,
    updater,
    messages,
    logErrors,
    progressEvents,
    getRefreshCount: () => refreshCount,
  };
}

test('init configures electron-updater for manual downloads', () => {
  const { updater } = createHarness();

  assert.equal(updater.autoDownload, false);
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.ok(updater.logger);
});

test('development mode shows a friendly message and does not check for updates', async () => {
  const { manager, updater, messages } = createHarness({ isPackaged: false });

  await manager.checkForUpdatesFromTray();

  assert.equal(updater.checked, undefined);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].title, 'updateDevTitle');
});

test('update-available asks before downloading', async () => {
  const { updater, messages, progressEvents } = createHarness({
    responses: [{ response: 0 }],
  });

  updater.emit('update-available', { version: '0.1.8' });
  await tick();

  assert.equal(messages[0].title, 'updateAvailTitle');
  assert.equal(updater.downloaded, true);
  assert.deepEqual(progressEvents, [
    ['close'],
    ['downloading', {
      title: 'Downloading Update',
      message: 'updateDownloadingMsg',
      percent: 0,
    }],
  ]);
});

test('update-available respects a user cancel', async () => {
  const { updater, messages } = createHarness({
    responses: [{ response: 1 }],
  });

  updater.emit('update-available', { version: '0.1.8' });
  await tick();

  assert.equal(messages[0].title, 'updateAvailTitle');
  assert.equal(updater.downloaded, undefined);
});

test('update-not-available shows the current version as latest', async () => {
  const { updater, messages } = createHarness({
    app: {
      isPackaged: true,
      getVersion: () => '0.1.8',
    },
  });

  updater.emit('update-not-available');
  await tick();

  assert.equal(messages[0].title, 'updateNotAvailTitle');
  assert.equal(messages[0].message, 'updateNotAvailMsg'.replace('{version}', '0.1.8'));
});

test('metadata not found while checking is treated as no update available', async () => {
  const { manager, messages, logErrors } = createHarness({
    app: {
      isPackaged: true,
      getVersion: () => '0.1.8',
    },
    checkForUpdates: async () => {
      throw Object.assign(new Error('Cannot find latest.yml, 404'), { statusCode: 404 });
    },
  });

  await manager.checkForUpdatesFromTray();

  assert.equal(logErrors.length, 0);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].title, 'updateNotAvailTitle');
  assert.equal(messages[0].message, 'updateNotAvailMsg'.replace('{version}', '0.1.8'));
  assert.equal(manager._getState().error, null);
});

test('manual update check opens a visible checking progress window', async () => {
  const { manager, progressEvents } = createHarness();

  await manager.checkForUpdatesFromTray();

  assert.equal(progressEvents[0][0], 'checking');
  assert.equal(progressEvents[0][1].title, 'Checking for Updates');
});

test('manual update check requires initialization', async () => {
  const manager = createUpdateManager({
    getAutoUpdater: () => new EventEmitter(),
    getLog: () => ({ error() {} }),
  });

  await assert.rejects(
    () => manager.checkForUpdatesFromTray(),
    /Update manager is not initialized/,
  );
});

test('manual update check reports an in-progress checking state', async () => {
  const { manager, updater, messages } = createHarness();

  updater.emit('checking-for-update');
  await manager.checkForUpdatesFromTray();

  assert.equal(messages[0].title, 'updateInProgressTitle');
  assert.equal(messages[0].message, 'updateCheckingMsg');
  assert.equal(manager.getUpdateMenuState().enabled, false);
});

test('manual update check reports an in-progress downloading state', async () => {
  const { manager, updater, messages } = createHarness();

  updater.emit('download-progress', { percent: 10 });
  await manager.checkForUpdatesFromTray();

  assert.equal(messages[0].title, 'updateInProgressTitle');
  assert.equal(messages[0].message, 'updateDownloadingMsg');
  assert.equal(manager.getUpdateMenuState().enabled, false);
});

test('metadata not found only shows the latest-version message once', async () => {
  const notFoundError = Object.assign(new Error('Cannot find latest.yml, 404'), { statusCode: 404 });
  const { manager, messages, logErrors } = createHarness({
    app: {
      isPackaged: true,
      getVersion: () => '0.1.8',
    },
    checkForUpdates: async (updater) => {
      updater.emit('error', notFoundError);
      throw notFoundError;
    },
  });

  await manager.checkForUpdatesFromTray();
  await tick();

  assert.equal(logErrors.length, 0);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].title, 'updateNotAvailTitle');
});

test('check failure emitted and rethrown by electron-updater shows one error dialog', async () => {
  const networkError = Object.assign(new Error('net::ERR_INTERNET_DISCONNECTED'), { code: 'ENOTFOUND' });
  const { manager, messages, logErrors } = createHarness({
    checkForUpdates: async (updater) => {
      updater.emit('error', networkError);
      throw networkError;
    },
  });

  await manager.checkForUpdatesFromTray();
  await tick();

  assert.equal(logErrors.length, 1);
  assert.equal(messages.filter((message) => message.title === 'updateErrTitle').length, 1);
  assert.equal(manager._getState().error, 'updateErrNetwork');
});

test('download failure emitted and rethrown by electron-updater shows one error dialog', async () => {
  const downloadError = Object.assign(new Error('Cannot download installer'), { code: 'ECONNRESET' });
  const { updater, messages, logErrors } = createHarness({
    responses: [{ response: 0 }],
    downloadUpdate: async (instance) => {
      instance.emit('error', downloadError);
      throw downloadError;
    },
  });

  updater.emit('update-available', { version: '0.1.9' });
  await tick();
  await tick();

  assert.equal(logErrors.length, 1);
  assert.equal(messages.filter((message) => message.title === 'updateErrTitle').length, 1);
});

test('distinct update errors are each reported', async () => {
  const { updater, messages } = createHarness();

  updater.emit('error', new Error('first failure'));
  await tick();
  updater.emit('error', new Error('second failure'));
  await tick();

  assert.equal(messages.filter((message) => message.title === 'updateErrTitle').length, 2);
});

test('update-downloaded asks before quit and install', async () => {
  const verifiedDownload = createVerifiedDownloadInfo({ version: '0.1.8' });
  const { updater, messages, progressEvents } = createHarness({
    responses: [{ response: 0 }],
  });

  try {
    updater.emit('update-downloaded', verifiedDownload.info);
    await waitFor(() => messages.length === 1 && updater.quitAndInstallArgs);

    assert.equal(messages[0].title, 'updateReadyTitle');
    assert.deepEqual(updater.quitAndInstallArgs, [false, true]);
    assert.equal(progressEvents[0][0], 'close');
  } finally {
    verifiedDownload.cleanup();
  }
});

test('update-downloaded respects a user cancel', async () => {
  const verifiedDownload = createVerifiedDownloadInfo({ releaseName: '0.1.8' });
  const { updater, messages } = createHarness({
    responses: [{ response: 1 }],
  });

  try {
    updater.emit('update-downloaded', verifiedDownload.info);
    await waitFor(() => messages.length === 1);

    assert.equal(messages[0].message, 'updateReadyMsg'.replace('{version}', '0.1.8'));
    assert.equal(updater.quitAndInstallArgs, undefined);
  } finally {
    verifiedDownload.cleanup();
  }
});

test('update-available uses no-version copy when metadata has no version', async () => {
  const { updater, messages } = createHarness({
    responses: [{ response: 1 }],
  });

  updater.emit('update-available', {});
  await tick();

  assert.equal(messages[0].message, 'updateAvailMsgNoVer');
});

test('download-progress updates the main window progress when available', async () => {
  const progressValues = [];
  const { updater, progressEvents } = createHarness({
    mainWindow: {
      isDestroyed: () => false,
      setProgressBar: (value) => progressValues.push(value),
    },
  });

  updater.emit('download-progress', { percent: 42 });
  await tick();

  assert.deepEqual(progressValues, [0.42]);
  assert.deepEqual(progressEvents, [['progress', 42]]);
});

test('download-progress skips destroyed main windows but still updates progress UI', async () => {
  const progressValues = [];
  const { updater, progressEvents } = createHarness({
    mainWindow: {
      isDestroyed: () => true,
      setProgressBar: (value) => progressValues.push(value),
    },
  });

  updater.emit('download-progress', { percent: 65 });
  await tick();

  assert.deepEqual(progressValues, []);
  assert.deepEqual(progressEvents, [['progress', 65]]);
});

test('error event records log details and exposes a user-safe message', async () => {
  const { manager, updater, messages, logErrors } = createHarness();

  updater.emit('error', { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' });
  await tick();

  assert.equal(logErrors.length, 1);
  assert.equal(messages[0].title, 'updateErrTitle');
  assert.equal(
    manager._getState().error,
    'updateErrNetwork',
  );
});

test('error event classifies nested updater network failures', async () => {
  const { manager, updater, messages, logErrors } = createHarness();
  const error = new Error('更新请求失败');
  error.cause = new Error('net::ERR_INTERNET_DISCONNECTED');

  updater.emit('error', error);
  await tick();

  assert.equal(logErrors.length, 1);
  assert.equal(
    messages[0].message,
    'updateErrNetwork',
  );
  assert.match(messages[0].detail, /更新请求失败/);
  assert.equal(
    manager._getState().error,
    'updateErrNetwork',
  );
});

test('download failures show a specific reason and keep full logs', async () => {
  const downloadError = new Error('Cannot download installer');
  downloadError.response = { statusCode: 404 };
  const { manager, updater, messages, logErrors } = createHarness({
    responses: [{ response: 0 }],
    downloadUpdate: async () => {
      throw downloadError;
    },
  });

  updater.emit('update-available', { version: '0.1.9' });
  await tick();
  await tick();

  assert.equal(logErrors.length, 1);
  assert.equal(messages.at(-1).title, 'updateErrTitle');
  assert.equal(messages.at(-1).message, 'updateErrServer');
  assert.equal(messages.at(-1).detail, 'updateErrDetailPrefixCannot download installer');
  assert.equal(manager._getState().error, 'updateErrServer');
});

test('classifyUpdateError covers common updater failures', () => {
  assert.equal(
    classifyUpdateError({ statusCode: 404 }),
    'updateErrServer',
  );
  assert.equal(
    classifyUpdateError({ code: 'ECONNRESET' }),
    'updateErrDownload',
  );
  assert.equal(
    classifyUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED')),
    'updateErrNetwork',
  );
  assert.equal(
    classifyUpdateError({ cause: { code: 'ETIMEDOUT' } }),
    'updateErrDownload',
  );
  assert.equal(
    classifyUpdateError(new Error('boom')),
    'updateErrGeneric',
  );
});

test('update manager applies injected translations and version interpolation', async () => {
  const translations = {
    updateNotAvailTitle: 'Up to date',
    updateNotAvailMsg: 'Version {version} is current.',
    updateBtnOk: 'OK',
  };
  const { updater, messages } = createHarness({
    app: {
      isPackaged: true,
      getVersion: () => '0.2.7',
    },
    t: (key) => translations[key] || key,
  });

  updater.emit('update-not-available');
  await tick();

  assert.equal(messages[0].title, 'Up to date');
  assert.equal(messages[0].message, 'Version 0.2.7 is current.');
  assert.deepEqual(messages[0].buttons, ['OK']);
});

test('update manager applies injected translations to error detail prefixes', async () => {
  const translations = {
    updateErrTitle: 'Update failed',
    updateErrServer: 'Server unavailable.',
    updateErrDetailPrefix: 'Reason: ',
    updateBtnOk: 'OK',
  };
  const { updater, messages } = createHarness({
    t: (key) => translations[key] || key,
  });

  updater.emit('error', Object.assign(new Error('Cannot download installer'), { statusCode: 404 }));
  await tick();

  assert.equal(messages[0].title, 'Update failed');
  assert.equal(messages[0].message, 'Server unavailable.');
  assert.equal(messages[0].detail, 'Reason: Cannot download installer');
  assert.deepEqual(messages[0].buttons, ['OK']);
});

test('verifyDownloadedPackageIntegrity verifies base64 and hex sha512 (SBP-001)', async () => {
  const os = require('node:os');
  const path = require('node:path');
  const fs = require('node:fs');
  const crypto = require('node:crypto');

  const tmpFile = path.join(os.tmpdir(), 'deskpet-test-update.bin');
  fs.writeFileSync(tmpFile, 'deskpet-secure-update-content');
  const hashBase64 = crypto.createHash('sha512').update('deskpet-secure-update-content').digest('base64');
  const hashHex = crypto.createHash('sha512').update('deskpet-secure-update-content').digest('hex');
  const badHash = 'badhash';

  assert.equal(await verifyDownloadedPackageIntegrity({ downloadedFile: tmpFile, sha512: hashBase64 }), true);
  assert.equal(await verifyDownloadedPackageIntegrity({ downloadedFile: tmpFile, sha512: hashHex }), true);
  assert.equal(await verifyDownloadedPackageIntegrity({ downloadedFile: tmpFile, sha512: badHash }), false);

  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
});

test('verifyDownloadedPackageIntegrity streams multi-chunk files and verifies integrity', async () => {
  const os = require('node:os');
  const path = require('node:path');
  const fs = require('node:fs');
  const crypto = require('node:crypto');

  const tmpFile = path.join(os.tmpdir(), 'deskpet-test-multichunk.bin');
  // 128KB payload spanning multiple 64KB stream chunks
  const chunkData = Buffer.alloc(128 * 1024, 'a');
  fs.writeFileSync(tmpFile, chunkData);
  const hashBase64 = crypto.createHash('sha512').update(chunkData).digest('base64');
  const hashHex = crypto.createHash('sha512').update(chunkData).digest('hex');

  try {
    assert.equal(await verifyDownloadedPackageIntegrity({ downloadedFile: tmpFile, sha512: hashBase64 }), true);
    assert.equal(await verifyDownloadedPackageIntegrity({ downloadedFile: tmpFile, sha512: hashHex }), true);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('verifyDownloadedPackageIntegrity fails closed for missing or unreadable metadata', async () => {
  const path = require('node:path');
  const os = require('node:os');

  assert.equal(await verifyDownloadedPackageIntegrity(null), false);
  assert.equal(await verifyDownloadedPackageIntegrity({}), false);
  assert.equal(await verifyDownloadedPackageIntegrity({ downloadedFile: 'installer.exe' }), false);
  assert.equal(await verifyDownloadedPackageIntegrity({ downloadedFile: 'installer.exe', sha512: 123 }), false);
  assert.equal(await verifyDownloadedPackageIntegrity({ sha512: 'abc' }), false);
  assert.equal(await verifyDownloadedPackageIntegrity({
    downloadedFile: path.join(os.tmpdir(), 'deskpet-update-does-not-exist.bin'),
    sha512: 'abc',
  }), false);
});

test('update-downloaded refuses a package when checksum metadata is missing', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-update-no-hash-'));
  const tmpFile = path.join(tmpDir, 'installer.bin');
  fs.writeFileSync(tmpFile, 'unverified-update');

  try {
    const { updater, manager, messages, logErrors } = createHarness();
    updater.emit('update-downloaded', { downloadedFile: tmpFile });
    await waitFor(() => messages.length === 1);

    assert.equal(manager.getUpdateMenuState().error, 'integrity-check-failed');
    assert.equal(updater.quitAndInstallArgs, undefined);
    assert.equal(messages[0].type, 'error');
    assert.equal(messages[0].title, 'updateErrTitle');
    assert.equal(messages[0].message, 'updateErrIntegrity');
    assert.equal(logErrors.length, 1, 'the refusal must be written to the update log');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('update-downloaded intercepts corrupted package integrity (SBP-001)', async () => {
  const os = require('node:os');
  const path = require('node:path');
  const fs = require('node:fs');

  const tmpFile = path.join(os.tmpdir(), 'deskpet-corrupt-update.bin');
  fs.writeFileSync(tmpFile, 'deskpet-corrupt-content');

  const { updater, manager, messages, logErrors, progressEvents } = createHarness();
  updater.emit('update-downloaded', { version: '0.12.0', downloadedFile: tmpFile, sha512: 'invalid-hash' });
  await waitFor(() => messages.length === 1);

  assert.equal(manager.getUpdateMenuState().error, 'integrity-check-failed');
  assert.equal(updater.quitAndInstallArgs, undefined, 'a corrupted package must never be installed');
  assert.equal(messages[0].type, 'error');
  assert.equal(messages[0].title, 'updateErrTitle');
  assert.equal(messages[0].message, 'updateErrIntegrity');
  assert.deepEqual(messages[0].buttons, ['updateBtnOk']);
  assert.equal(logErrors.length, 1);
  assert.match(String(logErrors[0][1]?.message), /integrity verification \(version: 0\.12\.0\)/);
  assert.deepEqual(progressEvents.at(-1), ['close'], 'the progress window must be closed before the error dialog');

  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
});

test('verifyDownloadedPackageIntegrity logs the read failure instead of swallowing it', async () => {
  const path = require('node:path');
  const os = require('node:os');
  const logged = [];
  const log = { error: (...args) => logged.push(args) };

  const result = await verifyDownloadedPackageIntegrity({
    downloadedFile: path.join(os.tmpdir(), 'deskpet-update-missing-file.bin'),
    sha512: 'abc',
  }, { log });

  assert.equal(result, false);
  assert.equal(logged.length, 1);
  assert.equal(logged[0][1]?.code, 'ENOENT');
});

test('mac manual update opens the release page when a newer version is accepted', async () => {
  const originalFetch = global.fetch;
  const originalLoad = Module._load;
  const messages = [];
  const progressEvents = [];
  const openedUrls = [];

  global.fetch = async () => ({
    ok: true,
    async json() {
      return { tag_name: 'v0.2.0' };
    },
  });
  Module._load = function(request) {
    if (request === 'electron') {
      return {
        shell: {
          openExternal(url) {
            openedUrls.push(url);
          },
        },
      };
    }
    return originalLoad.apply(this, arguments);
  };

  try {
    const manager = createMacManualUpdateManager();
    manager.initUpdateManager({
      app: {
        isPackaged: true,
        getVersion: () => '0.1.0',
      },
      dialog: {
        showMessageBox: async (options) => {
          messages.push(options);
          return { response: 0 };
        },
      },
      updateProgressUi: {
        showChecking: (payload) => progressEvents.push(['checking', payload]),
        close: () => progressEvents.push(['close']),
      },
      t: (key) => ({
        updateMacManualTitle: 'Manual update',
        updateMacManualMsg: 'Download and replace the app.',
        updateMacManualBtn: 'Open releases',
        updateMacManualCurrentVersion: 'Current version: {version}',
        updateMacManualLatestVersion: 'Latest version: {version}',
        updateBtnLater: 'Later',
      })[key] || key,
    });

    await manager.checkForUpdatesFromTray();

    assert.equal(messages[0].title, 'Manual update');
    assert.equal(
      messages[0].message,
      'Current version: 0.1.0\nLatest version: 0.2.0\n\nDownload and replace the app.',
      'version labels must come from the injected translations, not hard-coded Chinese',
    );
    assert.match(messages[0].message, /0\.1\.0/);
    assert.match(messages[0].message, /0\.2\.0/);
    assert.deepEqual(openedUrls, ['https://github.com/HuihuiDreams/good-omens-desktop-pet/releases/latest']);
    assert.deepEqual(progressEvents.map(([name]) => name), ['checking', 'close']);
  } finally {
    global.fetch = originalFetch;
    Module._load = originalLoad;
  }
});

test('mac manual update version labels exist in every locale with a version placeholder', () => {
  const { I18N } = require('../src/data/i18n');

  for (const locale of ['zh', 'en', 'ja']) {
    for (const key of ['updateMacManualCurrentVersion', 'updateMacManualLatestVersion']) {
      assert.match(I18N[locale].ui[key], /\{version\}/, `${locale}.ui.${key} must contain {version}`);
    }
  }
});

test('mac manual update reports current version when no newer release exists', async () => {
  const originalFetch = global.fetch;
  const messages = [];

  global.fetch = async () => ({
    ok: true,
    async json() {
      return { tag_name: 'v0.1.0' };
    },
  });

  try {
    const manager = createMacManualUpdateManager();
    manager.initUpdateManager({
      app: {
        isPackaged: true,
        getVersion: () => '0.1.0',
      },
      dialog: {
        showMessageBox: async (options) => {
          messages.push(options);
          return { response: 0 };
        },
      },
      t: (key) => ({
        updateNotAvailTitle: 'Up to date',
        updateNotAvailMsg: 'Version {version} is current.',
        updateBtnOk: 'OK',
      })[key] || key,
    });

    await manager.checkForUpdatesFromTray();

    assert.equal(messages[0].title, 'Up to date');
    assert.equal(messages[0].message, 'Version 0.1.0 is current.');
    assert.deepEqual(messages[0].buttons, ['OK']);
  } finally {
    global.fetch = originalFetch;
  }
});

test('mac manual update surfaces fetch errors and closes progress', async () => {
  const originalFetch = global.fetch;
  const messages = [];
  const progressEvents = [];

  global.fetch = async () => ({
    ok: false,
    status: 503,
  });

  try {
    const manager = createMacManualUpdateManager();
    manager.initUpdateManager({
      app: {
        isPackaged: true,
        getVersion: () => '0.1.0',
      },
      dialog: {
        showMessageBox: async (options) => {
          messages.push(options);
          return { response: 0 };
        },
      },
      updateProgressUi: {
        showChecking: (payload) => progressEvents.push(['checking', payload]),
        close: () => progressEvents.push(['close']),
      },
      t: (key) => ({
        updateErrTitle: 'Update failed',
        updateErrServer: 'Server unavailable.',
        updateErrGeneric: 'Could not check for updates.',
        updateErrDetailPrefix: 'Reason: ',
        updateBtnOk: 'OK',
      })[key] || key,
    });

    await manager.checkForUpdatesFromTray();

    assert.equal(messages[0].title, 'Update failed');
    assert.equal(messages[0].message, 'Could not check for updates.');
    assert.match(messages[0].detail, /GitHub API error: 503/);
    assert.equal(manager.getUpdateMenuState().checking, false);
    assert.deepEqual(progressEvents.map(([name]) => name), ['checking', 'close']);
  } finally {
    global.fetch = originalFetch;
  }
});

test('mac manual update aborts timed-out requests and allows retrying', async () => {
  const messages = [];
  const progressEvents = [];
  let attempts = 0;
  let aborts = 0;
  const manager = createUpdateManager({
    isMac: true,
    macCheckTimeoutMs: 10,
    fetchImpl: (_url, { signal }) => {
      attempts += 1;
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          aborts += 1;
          const error = new Error('The update request was aborted.');
          error.name = 'AbortError';
          reject(error);
        }, { once: true });
      });
    },
  });
  manager.initUpdateManager({
    app: {
      isPackaged: true,
      getVersion: () => '0.1.0',
    },
    dialog: {
      showMessageBox: async (options) => {
        messages.push(options);
        return { response: 0 };
      },
    },
    refreshTrayMenu: () => {},
    updateProgressUi: {
      showChecking: (payload) => progressEvents.push(['checking', payload]),
      close: () => progressEvents.push(['close']),
    },
    t: (key) => ({
      updateErrTitle: 'Update failed',
      updateErrDownload: 'Download timed out.',
      updateErrDetailPrefix: 'Reason: ',
      updateBtnOk: 'OK',
    })[key] || key,
  });

  await manager.checkForUpdatesFromTray();

  assert.equal(attempts, 1);
  assert.equal(aborts, 1);
  assert.equal(manager.getUpdateMenuState().checking, false);
  assert.equal(manager.getUpdateMenuState().enabled, true);
  assert.equal(manager.getUpdateMenuState().error, 'Download timed out.');
  assert.equal(messages[0].message, 'Download timed out.');
  assert.deepEqual(progressEvents.map(([name]) => name), ['checking', 'close']);

  await manager.checkForUpdatesFromTray();

  assert.equal(attempts, 2);
  assert.equal(aborts, 2);
  assert.equal(manager.getUpdateMenuState().checking, false);
  assert.deepEqual(progressEvents.map(([name]) => name), [
    'checking',
    'close',
    'checking',
    'close',
  ]);
});

test('mac manual update clears its timeout after a normal response', async () => {
  let requestSignal = null;
  const manager = createUpdateManager({
    isMac: true,
    macCheckTimeoutMs: 20,
    fetchImpl: async (_url, { signal }) => {
      requestSignal = signal;
      return {
        ok: true,
        async json() {
          return { tag_name: 'v0.1.0' };
        },
      };
    },
  });
  manager.initUpdateManager({
    app: {
      isPackaged: true,
      getVersion: () => '0.1.0',
    },
    dialog: {
      showMessageBox: () => new Promise((resolve) => {
        setTimeout(() => resolve({ response: 0 }), 30);
      }),
    },
  });

  await manager.checkForUpdatesFromTray();

  assert.ok(requestSignal);
  assert.equal(requestSignal.aborted, false);
});

test('mac manual update supports injected getShell option', async () => {
  const openedUrls = [];
  const manager = createUpdateManager({
    isMac: true,
    getShell: () => ({
      openExternal: (url) => openedUrls.push(url),
    }),
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return { tag_name: 'v2.0.0' };
      },
    }),
  });

  manager.initUpdateManager({
    app: {
      isPackaged: true,
      getVersion: () => '1.0.0',
    },
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
    },
    t: (k) => k,
  });

  await manager.checkForUpdatesFromTray();
  assert.deepEqual(openedUrls, ['https://github.com/HuihuiDreams/good-omens-desktop-pet/releases/latest']);
});

test('mac manual update recognizes go-v prefixed release tags', async () => {
  const openedUrls = [];
  const manager = createUpdateManager({
    isMac: true,
    getShell: () => ({
      openExternal: (url) => openedUrls.push(url),
    }),
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return { tag_name: 'go-v2.0.0' };
      },
    }),
  });

  manager.initUpdateManager({
    app: {
      isPackaged: true,
      getVersion: () => '1.0.0',
    },
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
    },
    t: (k) => k,
  });

  await manager.checkForUpdatesFromTray();
  assert.deepEqual(openedUrls, ['https://github.com/HuihuiDreams/good-omens-desktop-pet/releases/latest']);
});

test('isNewerVersion compares semver versions with prefix and pre-release support', () => {
  // Standard numerical comparisons
  assert.equal(isNewerVersion('0.11.3', '0.11.2'), true);
  assert.equal(isNewerVersion('0.11.2', '0.11.3'), false);
  assert.equal(isNewerVersion('0.11.2', '0.11.2'), false);
  assert.equal(isNewerVersion('1.0.0', '0.99.99'), true);

  // Stripping 'v' or 'V'
  assert.equal(isNewerVersion('v0.11.3', '0.11.2'), true);
  assert.equal(isNewerVersion('V0.11.3', 'v0.11.2'), true);
  assert.equal(isNewerVersion('v0.11.2', 'v0.11.2'), false);

  // Prerelease with newer core version
  assert.equal(isNewerVersion('0.11.3-beta.1', '0.11.2'), true);
  assert.equal(isNewerVersion('v0.11.3-alpha.1', '0.11.2'), true);
  assert.equal(isNewerVersion('0.11.2-beta.1', '0.11.3'), false);

  // Release vs prerelease with identical core
  assert.equal(isNewerVersion('0.11.2', '0.11.2-beta.1'), true, 'official release is newer than pre-release');
  assert.equal(isNewerVersion('0.11.2-beta.1', '0.11.2'), false, 'pre-release is older than official release');

  // Prerelease vs prerelease with identical core
  assert.equal(isNewerVersion('0.11.3-beta.2', '0.11.3-beta.1'), true);
  assert.equal(isNewerVersion('0.11.3-beta.1', '0.11.3-beta.2'), false);
  assert.equal(isNewerVersion('0.11.3-beta.10', '0.11.3-beta.2'), true, 'numeric segment comparison: 10 > 2');
  assert.equal(isNewerVersion('0.11.3-rc.1', '0.11.3-beta.9'), true, 'lexical segment comparison: rc > beta');
  assert.equal(isNewerVersion('0.11.3-alpha1', '0.11.3-alpha-1'), true, 'alphanumeric identifiers use ASCII order (- < 1)');
  assert.equal(isNewerVersion('0.11.3-beta.1', '0.11.3-beta.1'), false);

  // Build metadata (+build) must be ignored per SemVer 2.0.0 item 10
  assert.equal(isNewerVersion('0.11.3-beta.2+build.1', '0.11.3-beta.10'), false);
  assert.equal(isNewerVersion('0.11.3-beta.10', '0.11.3-beta.2+build.1'), true);
  assert.equal(isNewerVersion('0.11.3', '0.11.3+build.1'), false);
  assert.equal(isNewerVersion('0.11.3+build.1', '0.11.3'), false);
  assert.equal(isNewerVersion('0.11.4+20261112', '0.11.3+20261111'), true);

  // Bad inputs
  assert.equal(isNewerVersion('', '0.11.2'), false);
  assert.equal(isNewerVersion('0.11.3', null), false);
  assert.equal(isNewerVersion(null, '0.11.2'), false);
});

test('checkForUpdatesFromTray ignores re-entry while an update dialog is still open', async () => {
  let dialogCount = 0;
  let fetchCount = 0;
  let resolveDialog = null;

  const manager = createUpdateManager({
    isMac: true,
    fetchImpl: async () => {
      fetchCount += 1;
      return {
        ok: true,
        async json() {
          return { tag_name: 'v2.0.0' };
        },
      };
    },
  });

  manager.initUpdateManager({
    app: {
      isPackaged: true,
      getVersion: () => '1.0.0',
    },
    dialog: {
      showMessageBox: () => {
        dialogCount += 1;
        return new Promise((resolve) => {
          resolveDialog = resolve;
        });
      },
    },
    t: (k) => k,
  });

  const firstRun = manager.checkForUpdatesFromTray();
  // Yield until fetchImpl resolves and showMessageBox is opened
  for (let i = 0; i < 5 && !resolveDialog; i += 1) {
    await new Promise((r) => setImmediate(r));
  }
  assert.equal(dialogCount, 1);

  await manager.checkForUpdatesFromTray();
  assert.equal(dialogCount, 1, 'second tray click must not stack another dialog while dialog is open');
  assert.equal(fetchCount, 1);

  resolveDialog({ response: 1 });
  await firstRun;
});

test('checkForUpdatesFromTray resets checking state and closes progress UI when autoUpdater returns null', async () => {
  const progressValues = [];
  let progressUiClosed = 0;
  let showCheckingCalls = 0;

  const manager = createUpdateManager({
    isMac: false,
    getAutoUpdater: () => ({
      autoDownload: true,
      autoInstallOnAppQuit: true,
      on() {},
      async checkForUpdates() {
        return null;
      },
    }),
    getLog: () => ({ error() {} }),
  });

  manager.initUpdateManager({
    app: {
      isPackaged: true,
      getVersion: () => '1.0.0',
    },
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
    },
    getMainWindow: () => ({
      isDestroyed: () => false,
      setProgressBar: (value) => progressValues.push(value),
    }),
    updateProgressUi: {
      showChecking: () => { showCheckingCalls += 1; },
      close: () => { progressUiClosed += 1; },
    },
  });

  await manager.checkForUpdatesFromTray();

  assert.equal(showCheckingCalls, 1);
  assert.equal(manager._getState().checking, false);
  assert.deepEqual(progressValues, [-1]);
  assert.equal(progressUiClosed, 1);
});

test('classifyUpdateError ignores :404: line numbers in error stacks', () => {
  const err = new Error('Unexpected failure reading response');
  err.stack = 'Error: Unexpected failure reading response\n    at parse (/app/updateManager.js:404:12)';
  assert.equal(classifyUpdateError(err), 'updateErrGeneric');
});

test('checking error with :404: only in stack is reported as an error instead of latest version', async () => {
  const stackOnly404 = new Error('Socket parser crashed');
  stackOnly404.stack = 'Error: Socket parser crashed\n    at readChunk (/app/updater.js:404:7)';
  const { manager, messages, logErrors } = createHarness({
    app: { isPackaged: true, getVersion: () => '0.12.2' },
    checkForUpdates: async () => {
      throw stackOnly404;
    },
  });

  await manager.checkForUpdatesFromTray();

  assert.equal(logErrors.length, 1);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].title, 'updateErrTitle');
  assert.equal(messages[0].message, 'updateErrGeneric');
  assert.equal(manager._getState().error, 'updateErrGeneric');
});

test('getReadableErrorDetail falls back to stack when error message is empty', async () => {
  const { updater, messages } = createHarness();
  const emptyMessageErr = new Error('');
  emptyMessageErr.stack = 'Error\n    at fail (/app/updater.js:12:3)';

  updater.emit('error', emptyMessageErr);
  await tick();

  assert.match(messages[0].detail, /fail \(\/app\/updater\.js:12:3\)/);
});

test('mac manual update initializes log, sends GitHub API headers, and logs openExternal rejection', async () => {
  const logged = [];
  const receivedHeaders = [];
  let getLogCalls = 0;

  const manager = createUpdateManager({
    isMac: true,
    getLog: () => {
      getLogCalls += 1;
      return { error: (...args) => logged.push(args) };
    },
    getShell: () => ({
      openExternal: () => Promise.reject(new Error('cannot open browser')),
    }),
    fetchImpl: async (_url, init) => {
      receivedHeaders.push(init?.headers || {});
      return {
        ok: true,
        async json() {
          return { tag_name: 'v9.9.9' };
        },
      };
    },
  });

  manager.initUpdateManager({
    app: { isPackaged: true, getVersion: () => '1.0.0' },
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    t: (k) => k,
  });

  await manager.checkForUpdatesFromTray();
  await tick();

  assert.equal(getLogCalls, 1);
  assert.equal(receivedHeaders[0].Accept, 'application/vnd.github+json');
  assert.ok(receivedHeaders[0]['User-Agent']);
  assert.equal(logged.length, 1);
  assert.match(String(logged[0][1]?.message), /cannot open browser/);
});

test('download-progress only refreshes tray menu when transitioning into downloading', async () => {
  const { updater, getRefreshCount, progressEvents } = createHarness();

  updater.emit('checking-for-update');
  const refreshesAfterChecking = getRefreshCount();
  progressEvents.length = 0;

  updater.emit('download-progress', { percent: 10 });
  updater.emit('download-progress', { percent: 25 });
  updater.emit('download-progress', { percent: 60 });
  await tick();

  assert.equal(getRefreshCount() - refreshesAfterChecking, 1);
  assert.deepEqual(progressEvents, [
    ['progress', 10],
    ['progress', 25],
    ['progress', 60],
  ]);
});

test('isNewerVersion and getUpdateVersion defend against non-string versions', async () => {
  assert.equal(isNewerVersion(123, '0.1.0'), false);
  assert.equal(isNewerVersion('0.2.0', { version: '0.1.0' }), false);

  const { updater, messages } = createHarness({
    responses: [{ response: 1 }],
  });

  updater.emit('update-available', { version: 42, releaseName: 99 });
  await tick();
  assert.equal(messages[0].message, 'updateAvailMsgNoVer');
});


