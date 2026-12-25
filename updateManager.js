const DEFAULT_UPDATE_STATE = Object.freeze({
  checking: false,
  updateAvailable: false,
  downloading: false,
  downloaded: false,
  latestVersion: null,
  error: null,
});

const DEFAULT_MAC_CHECK_TIMEOUT_MS = 15_000;

// 下载的安装包未通过本地 SHA-512 校验时写入 state.error 的稳定标识
const INTEGRITY_CHECK_FAILED = 'integrity-check-failed';

// macOS 下没有 Apple Developer 证书时，Squirrel.Mac 会因 ad-hoc 签名
// 不满足代码要求而报错。此标志用于在 macOS 上跳过 electron-updater，
// 改为引导用户到 GitHub Releases 页面手动下载。


// GitHub Releases 页面地址（手动更新时在浏览器打开）
const GITHUB_RELEASES_URL = 'https://github.com/HuihuiDreams/good-omens-desktop-pet/releases/latest';

function loadDefaultAutoUpdater() {
  return require('electron-updater').autoUpdater;
}

function loadDefaultLog() {
  try {
    return require('electron-log/main');
  } catch (_error) {
    return require('electron-log');
  }
}

function loadDefaultShell() {
  try {
    return require('electron').shell;
  } catch (_error) {
    return null;
  }
}

const GITHUB_API_HEADERS = Object.freeze({
  Accept: 'application/vnd.github+json',
  'User-Agent': 'DeskPet-Updater',
});

function loadDefaultFetch() {
  try {
    const { net } = require('electron');
    if (typeof net?.fetch === 'function') {
      return (...args) => net.fetch(...args);
    }
  } catch (_error) {
    // 非 Electron 环境或 net.fetch 不可用时回退到 globalThis.fetch
  }
  return (...args) => globalThis.fetch(...args);
}

function cloneState(state) {
  return { ...state };
}

function getUpdateVersion(info) {
  if (typeof info?.version === 'string' && info.version) return info.version;
  if (typeof info?.releaseName === 'string' && info.releaseName) return info.releaseName;
  return null;
}

function parseSemver(versionStr) {
  if (typeof versionStr !== 'string') return null;
  const clean = versionStr.trim().replace(/^[vV]/, '').split('+')[0].trim();
  if (!clean) return null;
  const [coreStr, ...preParts] = clean.split('-');
  if (!coreStr) return null;
  const prerelease = preParts.length > 0 ? preParts.join('-') : null;
  const core = coreStr.split('.').map((p) => {
    const n = Number(p);
    return Number.isFinite(n) ? n : 0;
  });
  return { core, prerelease };
}

function comparePrerelease(preA, preB) {
  const partsA = preA.split('.');
  const partsB = preB.split('.');
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const a = partsA[i];
    const b = partsB[i];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    if (a === b) continue;
    const numA = /^\d+$/.test(a) ? Number(a) : null;
    const numB = /^\d+$/.test(b) ? Number(b) : null;
    if (numA !== null && numB !== null) {
      return numA - numB;
    }
    if (numA !== null && numB === null) {
      return -1;
    }
    if (numA === null && numB !== null) {
      return 1;
    }
    return a < b ? -1 : 1;
  }
  return 0;
}

function isNewerVersion(latest, current) {
  if (typeof latest !== 'string' || typeof current !== 'string' || !latest || !current) return false;
  const l = parseSemver(latest);
  const c = parseSemver(current);
  if (!l || !c) return false;

  for (let i = 0; i < Math.max(l.core.length, c.core.length); i++) {
    const lp = l.core[i] || 0;
    const cp = c.core[i] || 0;
    if (lp > cp) return true;
    if (lp < cp) return false;
  }

  // Core 相同，比较预发布版本（SemVer 规则：正式版 > 预发布版）
  if (!l.prerelease && c.prerelease) return true;
  if (l.prerelease && !c.prerelease) return false;
  if (l.prerelease && c.prerelease) {
    return comparePrerelease(l.prerelease, c.prerelease) > 0;
  }
  return false;
}

function collectErrorSignals(error, seen = new Set()) {
  if (!error || seen.has(error)) {
    return { codes: [], statuses: [], messages: [], stacks: [] };
  }

  if (typeof error !== 'object') {
    return { codes: [], statuses: [], messages: [String(error)], stacks: [] };
  }

  seen.add(error);

  const signals = {
    codes: [],
    statuses: [],
    messages: [],
    stacks: [],
  };

  const append = (key, value) => {
    if (value === null || value === undefined || value === '') return;
    if (key === 'codes') signals.codes.push(String(value).toUpperCase());
    if (key === 'statuses') {
      const status = Number(value);
      if (Number.isFinite(status)) signals.statuses.push(status);
    }
    if (key === 'messages') signals.messages.push(String(value));
    if (key === 'stacks') signals.stacks.push(String(value));
  };

  append('codes', error.code);
  append('codes', error.errno);
  append('codes', error.name);
  append('statuses', error.statusCode);
  append('statuses', error.status);
  append('statuses', error.response?.statusCode);
  append('statuses', error.response?.status);
  append('messages', error.message);
  append('stacks', error.stack);

  const nestedErrors = [
    error.cause,
    error.error,
    error.originalError,
    error.response?.error,
    error.response?.body,
  ];

  if (Array.isArray(error.errors)) {
    nestedErrors.push(...error.errors);
  }

  nestedErrors.forEach((nestedError) => {
    const nestedSignals = collectErrorSignals(nestedError, seen);
    signals.codes.push(...nestedSignals.codes);
    signals.statuses.push(...nestedSignals.statuses);
    signals.messages.push(...nestedSignals.messages);
    signals.stacks.push(...nestedSignals.stacks);
  });

  return signals;
}

function isNotFoundError(error) {
  const signals = collectErrorSignals(error);
  const messageText = signals.messages.join('\n');
  return signals.statuses.includes(404) || /\b404\b/.test(messageText);
}

function classifyUpdateError(error, t = (k => k)) {
  const signals = collectErrorSignals(error);
  const codes = new Set(signals.codes);
  const messageText = signals.messages.join('\n');
  const messageTextUpper = messageText.toUpperCase();
  const hasCode = (...values) => values.some((value) => codes.has(value));

  if (
    hasCode('ENOTFOUND', 'ENETUNREACH', 'EAI_AGAIN') ||
    messageTextUpper.includes('ERR_INTERNET_DISCONNECTED') ||
    messageTextUpper.includes('ERR_NAME_NOT_RESOLVED') ||
    messageTextUpper.includes('GETADDRINFO ENOTFOUND')
  ) {
    return t('updateErrNetwork');
  }

  if (isNotFoundError(error)) {
    return t('updateErrServer');
  }

  if (
    hasCode('ECONNRESET', 'ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ECONNABORTED', 'EPIPE', 'ABORTERROR') ||
    messageTextUpper.includes('ERR_CONNECTION_RESET') ||
    messageTextUpper.includes('ERR_TIMED_OUT') ||
    messageTextUpper.includes('SOCKET HANG UP') ||
    messageTextUpper.includes('ABORTED')
  ) {
    return t('updateErrDownload');
  }

  return t('updateErrGeneric');
}

function getReadableErrorDetail(error, t = (k => k)) {
  const signals = collectErrorSignals(error);
  const [message] = [...signals.messages, ...signals.stacks]
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  return message ? `${t('updateErrDetailPrefix')}${message}` : t('updateErrUnknownDetail');
}

function getTranslatedText(t, key, fallback) {
  const value = t(key);
  return value === key ? fallback : value;
}

// Based on OWASP guidance: Verify software and data integrity before execution (SBP-001 / TH-01)
async function verifyDownloadedPackageIntegrity(info, { log = null } = {}) {
  if (!info || typeof info.downloadedFile !== 'string' || !info.downloadedFile.trim()) return false;
  const expectedSha512 = info.sha512 || info.files?.[0]?.sha512;
  if (typeof expectedSha512 !== 'string' || !expectedSha512.trim()) return false;
  try {
    const fs = require('fs');
    const crypto = require('crypto');
    const { pipeline } = require('stream/promises');
    const hash = crypto.createHash('sha512');
    const stream = fs.createReadStream(info.downloadedFile);
    await pipeline(stream, hash);
    const actualBuffer = hash.digest();
    const actualHash = actualBuffer.toString('base64');
    const actualHex = actualBuffer.toString('hex');
    const normalizedExpectedHash = expectedSha512.trim();
    return actualHash === normalizedExpectedHash || actualHex === normalizedExpectedHash.toLowerCase();
  } catch (err) {
    log?.error?.('Update package integrity check could not read the downloaded file:', err);
    return false;
  }
}

function createUpdateManager(options = {}) {
  const isMac = options.isMac ?? false;
  const getAutoUpdater = options.getAutoUpdater || loadDefaultAutoUpdater;
  const getLog = options.getLog || loadDefaultLog;
  const getShell = options.getShell || loadDefaultShell;
  const rawFetch = options.fetchImpl || loadDefaultFetch();
  const fetchImpl = (url, init = {}) => rawFetch(url, {
    ...init,
    headers: { ...GITHUB_API_HEADERS, ...(init.headers || {}) },
  });
  const macCheckTimeoutMs = Number.isFinite(options.macCheckTimeoutMs) && options.macCheckTimeoutMs > 0
    ? options.macCheckTimeoutMs
    : DEFAULT_MAC_CHECK_TIMEOUT_MS;

  let autoUpdater = null;
  let log = null;
  let app = null;
  let dialog = null;
  let getMainWindow = () => null;
  let refreshTrayMenu = () => {};
  let updateProgressUi = {
    showChecking: () => {},
    showDownloading: () => {},
    setProgress: () => {},
    close: () => {},
  };
  let t = (k) => k;
  let initialized = false;
  let checkNotFoundHandled = false;
  let activeDialogPromise = null;
  // electron-updater 失败时既 emit('error') 又 reject 同一个错误对象，
  // 事件回调和调用方 catch 会各调一次 handleError，按对象身份去重。
  let lastHandledError = null;
  let state = cloneState(DEFAULT_UPDATE_STATE);

  function setState(patch) {
    state = { ...state, ...patch };
    refreshTrayMenu();
  }

  function logError(error) {
    if (log?.error) {
      log.error('Update error:', error);
    } else {
      console.error('Update error:', error);
    }
  }

  function showMessageBox(options) {
    if (!dialog?.showMessageBox) return Promise.resolve({ response: 0 });
    const pending = Promise.resolve(dialog.showMessageBox(options));
    activeDialogPromise = pending;
    return pending.finally(() => {
      if (activeDialogPromise === pending) {
        activeDialogPromise = null;
      }
    });
  }

  function setMainWindowProgress(value) {
    const mainWindow = getMainWindow();
    if (!mainWindow || mainWindow.isDestroyed?.()) return;
    if (typeof mainWindow.setProgressBar === 'function') {
      mainWindow.setProgressBar(value);
    }
  }

  function showCheckingProgress() {
    updateProgressUi.showChecking?.({
      title: getTranslatedText(t, 'updateCheckingTitle', 'Checking for Updates'),
      message: t('updateCheckingMsg'),
    });
  }

  function showDownloadingProgress(percent = 0) {
    updateProgressUi.showDownloading?.({
      title: getTranslatedText(t, 'updateDownloadingTitle', 'Downloading Update'),
      message: t('updateDownloadingMsg'),
      percent,
    });
  }

  function setDownloadProgress(percent) {
    updateProgressUi.setProgress?.(percent);
  }

  function closeProgressUi() {
    updateProgressUi.close?.();
  }

  function getCurrentVersion() {
    try {
      return app?.getVersion?.() || null;
    } catch (_error) {
      return null;
    }
  }

  function getNoUpdateMessage(info) {
    const version = getCurrentVersion() || getUpdateVersion(info);
    return version 
      ? t('updateNotAvailMsg').replace('{version}', version) 
      : t('updateNotAvailMsgNoVer');
  }

  function getUpdateMenuState() {
    if (state.checking) {
      return { ...cloneState(state), label: getTranslatedText(t, 'trayUpdateChecking', '📦 正在检查更新...'), enabled: false };
    }

    if (state.downloading) {
      return { ...cloneState(state), label: getTranslatedText(t, 'trayUpdateDownloading', '📦 正在下载更新...'), enabled: false };
    }

    return { ...cloneState(state), label: getTranslatedText(t, 'trayUpdateCheck', '📦 检查更新'), enabled: true };
  }

  async function handleError(error) {
    if (error && typeof error === 'object') {
      if (error === lastHandledError) return;
      lastHandledError = error;
    }
    if (isNotFoundError(error) && checkNotFoundHandled) {
      return;
    }

    if (state.checking && isNotFoundError(error)) {
      checkNotFoundHandled = true;
      await handleUpdateNotAvailable();
      return;
    }

    logError(error);
    const message = classifyUpdateError(error, t);
    setState({
      checking: false,
      downloading: false,
      error: message,
    });
    setMainWindowProgress(-1);
    closeProgressUi();
    await showMessageBox({
      type: 'error',
      title: t('updateErrTitle'),
      message,
      detail: getReadableErrorDetail(error, t),
      buttons: [t('updateBtnOk')],
      noLink: true,
    });
  }

  async function handleUpdateAvailable(info) {
    const latestVersion = getUpdateVersion(info);
    setState({
      checking: false,
      updateAvailable: true,
      latestVersion,
      error: null,
    });
    closeProgressUi();

    const versionText = latestVersion ? latestVersion : '';
    
    // For macOS, redirect to browser
    if (isMac) {
      const currentVersion = getCurrentVersion();
      const manualTitle = getTranslatedText(t, 'updateMacManualTitle', '发现新版本');
      
      let manualMsg = getTranslatedText(t, 'updateMacManualMsg', '请先从托盘菜单完全退出当前应用，再下载最新 DMG 并拖入 Applications 覆盖安装。');
      // macOS 分支只在 isNewerVersion(latest, current) 为真后进入，两个版本号必然都存在
      const currentLine = getTranslatedText(t, 'updateMacManualCurrentVersion', '当前版本：{version}').replace('{version}', currentVersion);
      const latestLine = getTranslatedText(t, 'updateMacManualLatestVersion', '最新版本：{version}').replace('{version}', latestVersion);
      manualMsg = `${currentLine}\n${latestLine}\n\n${manualMsg}`;

      const manualBtn = getTranslatedText(t, 'updateMacManualBtn', '前往下载页面');
      const laterBtn = getTranslatedText(t, 'updateBtnLater', '稍后');

      const result = await showMessageBox({
        type: 'info',
        title: manualTitle,
        message: manualMsg,
        buttons: [manualBtn, laterBtn],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });

      if (result.response === 0) {
        const shell = getShell();
        Promise.resolve()
          .then(() => shell?.openExternal?.(GITHUB_RELEASES_URL))
          .catch(logError);
      }
      return;
    }

    // Windows auto download
    const result = await showMessageBox({
      type: 'info',
      title: t('updateAvailTitle'),
      message: versionText 
        ? t('updateAvailMsg').replace('{version}', versionText)
        : t('updateAvailMsgNoVer'),
      buttons: [t('updateBtnDownload'), t('updateBtnLater')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });

    if (result.response !== 0) return;

    setState({ downloading: true, error: null });
    showDownloadingProgress(0);
    try {
      await autoUpdater.downloadUpdate();
    } catch (error) {
      await handleError(error);
    }
  }

  async function handleUpdateNotAvailable(info) {
    setState({
      checking: false,
      updateAvailable: false,
      downloading: false,
      downloaded: false,
      latestVersion: null,
      error: null,
    });
    setMainWindowProgress(-1);
    closeProgressUi();

    await showMessageBox({
      type: 'info',
      title: t('updateNotAvailTitle'),
      message: getNoUpdateMessage(info),
      buttons: [t('updateBtnOk')],
      noLink: true,
    });
  }

  async function handleUpdateDownloaded(info) {
    if (isMac) return; // Mac doesn't reach here

    // Based on OWASP guidance: Verify software and data integrity before execution (SBP-001 / TH-01)
    if (!(await verifyDownloadedPackageIntegrity(info, { log }))) {
      logError(new Error(`Update package failed integrity verification (version: ${getUpdateVersion(info) || 'unknown'})`));
      setState({
        checking: false,
        downloading: false,
        downloaded: false,
        error: INTEGRITY_CHECK_FAILED,
      });
      setMainWindowProgress(-1);
      closeProgressUi();
      await showMessageBox({
        type: 'error',
        title: t('updateErrTitle'),
        message: t('updateErrIntegrity'),
        buttons: [t('updateBtnOk')],
        noLink: true,
      });
      return;
    }

    const latestVersion = getUpdateVersion(info) || state.latestVersion;
    setState({
      checking: false,
      downloading: false,
      downloaded: true,
      latestVersion,
      error: null,
    });
    setMainWindowProgress(-1);
    closeProgressUi();

    const versionText = latestVersion ? latestVersion : '';
    const result = await showMessageBox({
      type: 'question',
      title: t('updateReadyTitle'),
      message: versionText
        ? t('updateReadyMsg').replace('{version}', versionText)
        : t('updateReadyMsgNoVer'),
      buttons: [t('updateBtnInstall'), t('updateBtnLater')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });

    if (result.response === 0) {
      autoUpdater.quitAndInstall(false, true);
    }
  }

  function registerUpdateEvents() {
    if (isMac) return;

    autoUpdater.on('checking-for-update', () => {
      setState({
        checking: true,
        updateAvailable: false,
        downloading: false,
        downloaded: false,
        latestVersion: null,
        error: null,
      });
      showCheckingProgress();
    });

    autoUpdater.on('update-available', (info) => {
      void handleUpdateAvailable(info);
    });

    autoUpdater.on('update-not-available', (info) => {
      void handleUpdateNotAvailable(info);
    });

    autoUpdater.on('download-progress', (progress) => {
      if (state.checking || !state.downloading || state.error !== null) {
        setState({ checking: false, downloading: true, error: null });
      }
      if (typeof progress?.percent === 'number') {
        setMainWindowProgress(progress.percent / 100);
        setDownloadProgress(progress.percent);
      }
    });

    autoUpdater.on('update-downloaded', (info) => {
      void handleUpdateDownloaded(info);
    });

    autoUpdater.on('error', (error) => {
      void handleError(error);
    });
  }

  function initUpdateManager(config) {
    app = config.app;
    dialog = config.dialog;
    getMainWindow = config.getMainWindow || getMainWindow;
    refreshTrayMenu = config.refreshTrayMenu || refreshTrayMenu;
    updateProgressUi = { ...updateProgressUi, ...(config.updateProgressUi || {}) };
    if (config.t) t = config.t;

    if (initialized) return;

    log = getLog();

    if (!isMac) {
      autoUpdater = getAutoUpdater();
      autoUpdater.logger = log;
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = false;
      registerUpdateEvents();
    }
    
    initialized = true;
  }

  async function checkMacManualUpdates() {
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), macCheckTimeoutMs);
    try {
      let data;
      try {
        const response = await fetchImpl(
          'https://api.github.com/repos/HuihuiDreams/good-omens-desktop-pet/releases/latest',
          { signal: abortController.signal },
        );
        if (!response.ok) {
          throw new Error(`GitHub API error: ${response.status}`);
        }
        data = await response.json();
      } finally {
        clearTimeout(timeoutId);
      }
      const latestVersion = data.tag_name ? data.tag_name.replace(/^(?:go-)?v/, '') : null;
      const currentVersion = getCurrentVersion();

      if (latestVersion && isNewerVersion(latestVersion, currentVersion)) {
        await handleUpdateAvailable({ version: latestVersion });
      } else {
        await handleUpdateNotAvailable({ version: latestVersion || currentVersion });
      }
    } catch (error) {
      await handleError(error);
    }
  }

  async function checkForUpdatesFromTray() {
    if (!initialized) {
      throw new Error('Update manager is not initialized.');
    }
    if (activeDialogPromise) {
      return;
    }

    if (state.checking || state.downloading) {
      await showMessageBox({
        type: 'info',
        title: t('updateInProgressTitle'),
        message: state.checking ? t('updateCheckingMsg') : t('updateDownloadingMsg'),
        buttons: [t('updateBtnOk')],
        noLink: true,
      });
      return;
    }

    if (!app?.isPackaged) {
      await showMessageBox({
        type: 'info',
        title: t('updateDevTitle'),
        message: t('updateDevMsg'),
        buttons: [t('updateBtnOk')],
        noLink: true,
      });
      return;
    }

    setState({
      checking: true,
      updateAvailable: false,
      downloading: false,
      downloaded: false,
      latestVersion: null,
      error: null,
    });
    showCheckingProgress();
    checkNotFoundHandled = false;

    if (isMac) {
      await checkMacManualUpdates();
    } else {
      try {
        const checkResult = await autoUpdater.checkForUpdates();
        if (!checkResult && state.checking) {
          setState({ checking: false });
          setMainWindowProgress(-1);
          closeProgressUi();
        }
      } catch (error) {
        await handleError(error);
      }
    }
  }

  return {
    initUpdateManager,
    checkForUpdatesFromTray,
    getUpdateMenuState,
    classifyUpdateError,
    _getState: () => cloneState(state),
  };
}

const defaultUpdateManager = createUpdateManager({ isMac: process.platform === "darwin" });

module.exports = {
  initUpdateManager: defaultUpdateManager.initUpdateManager,
  checkForUpdatesFromTray: defaultUpdateManager.checkForUpdatesFromTray,
  getUpdateMenuState: defaultUpdateManager.getUpdateMenuState,
  classifyUpdateError,
  isNewerVersion,
  createUpdateManager,
  createMacManualUpdateManager: (options = {}) => createUpdateManager({ isMac: true, ...options }), // Backwards compatibility if needed
  verifyDownloadedPackageIntegrity,
};
