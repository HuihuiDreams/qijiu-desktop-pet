/**
 * src/main/services/PomodoroService.js
 * 番茄钟会话状态机：分钟数存取、皮肤素材缓存、tick 定时器、启停会话、
 * 状态快照与推送。init(deps) 模式，优先接收显式能力回调（兼容旧整包服务对象回退）。
 *
 * @typedef {object} PomodoroServiceDeps
 * @property {() => string} [getCurrentSkinId]
 * @property {(skinId: string, filename: string) => string} [resolvePomodoroAsset]
 * @property {() => void} [enterPomodoroPetFocus]
 * @property {() => void} [restorePomodoroPetFocus]
 * @property {() => boolean} [isPomodoroAlwaysOnTop]
 * @property {() => void} [refreshTrayMenu]
 * @property {() => Promise<void>} [initStore]
 * @property {() => object|null} [getStore]
 * @property {object} windowManager
 */
const { normalizePomodoroMinutes } = require('../../../ipcContracts');
const { PomodoroSystem } = require('../../../src/systems/PomodoroSystem');
const { POMODORO_LAST_MINUTES_KEY } = require('../constants');

let deps = {};
let pomodoroSystem = new PomodoroSystem();
let pomodoroTickTimer = null;
let lastTrayRemainingMinutes = null;
let cachedPomodoroAssets = null;
let cachedPomodoroAssetsSkinId = null;

function getRunningTrayMinutes(snapshot) {
  return snapshot?.status === 'running'
    ? Math.max(1, Math.ceil(snapshot.remainingMs / 60000))
    : null;
}

function getStoreInstance() {
  if (typeof deps.getStore === 'function') return deps.getStore();
  return deps.StoreManager?.getStore?.();
}

function initStoreInstance() {
  if (typeof deps.initStore === 'function') return deps.initStore();
  return deps.StoreManager?.initStore?.();
}

function resolveCurrentSkinId() {
  if (typeof deps.getCurrentSkinId === 'function') return deps.getCurrentSkinId();
  return deps.SkinService?.getCurrentSkinId?.();
}

function resolveAssetUrl(skinId, filename) {
  if (typeof deps.resolvePomodoroAsset === 'function') {
    return deps.resolvePomodoroAsset(skinId, filename);
  }
  return deps.SkinService?.resolvePomodoroAsset?.(skinId, filename);
}

function isAlwaysOnTop() {
  if (typeof deps.isPomodoroAlwaysOnTop === 'function') return deps.isPomodoroAlwaysOnTop();
  return deps.pomodoroWindowModule?.isPomodoroAlwaysOnTop?.();
}

function enterPetFocus() {
  if (typeof deps.enterPomodoroPetFocus === 'function') {
    deps.enterPomodoroPetFocus();
    return;
  }
  deps.PetVisibilityService?.enterPomodoroPetFocus?.();
}

function restorePetFocus() {
  if (typeof deps.restorePomodoroPetFocus === 'function') {
    deps.restorePomodoroPetFocus();
    return;
  }
  deps.PetVisibilityService?.restorePomodoroPetFocus?.();
}

function refreshTray() {
  if (typeof deps.refreshTrayMenu === 'function') {
    deps.refreshTrayMenu();
    return;
  }
  deps.trayManager?.refreshTrayMenu?.();
}

/** @param {PomodoroServiceDeps} dependencies */
function init(dependencies = {}) {
  deps = { ...dependencies };
}

function getStoredPomodoroMinutes() {
  const store = getStoreInstance();
  if (!store) return normalizePomodoroMinutes(null);
  return normalizePomodoroMinutes(store.get(POMODORO_LAST_MINUTES_KEY));
}

function savePomodoroMinutes(minutes) {
  const store = getStoreInstance();
  if (!store) return;
  store.set(POMODORO_LAST_MINUTES_KEY, normalizePomodoroMinutes(minutes));
}

function getPomodoroAssets() {
  const resolvePomodoroAsset = resolveAssetUrl;
  const currentSkinId = resolveCurrentSkinId();
  if (cachedPomodoroAssets && cachedPomodoroAssetsSkinId === currentSkinId) {
    return cachedPomodoroAssets;
  }
  const assets = {
    yueqi: resolvePomodoroAsset(currentSkinId, 'left_cultivate.webp'),
    shenjiu: resolvePomodoroAsset(currentSkinId, 'right_cultivate.webp'),
    cultivate: resolvePomodoroAsset(currentSkinId, 'cultivate.webp'),
    kiss: resolvePomodoroAsset(currentSkinId, 'kiss.webp'),
  };
  cachedPomodoroAssets = assets;
  cachedPomodoroAssetsSkinId = currentSkinId;
  return assets;
}

function getPomodoroSnapshot(now) {
  const snapshot = pomodoroSystem.getSnapshot(now);
  return {
    ...snapshot,
    lastPomodoroMinutes: snapshot.durationMinutes || getStoredPomodoroMinutes(),
    isAlwaysOnTop: isAlwaysOnTop(),
    skinId: resolveCurrentSkinId(),
    assets: getPomodoroAssets(),
  };
}

function sendPomodoroState() {
  const { windowManager } = deps;
  if (!windowManager?.isWindowAlive('pomodoro')) return;
  windowManager.sendToWindow('pomodoro', 'pomodoro-state', getPomodoroSnapshot());
}

function stopPomodoroTicker() {
  if (pomodoroTickTimer) {
    clearInterval(pomodoroTickTimer);
    pomodoroTickTimer = null;
  }
  lastTrayRemainingMinutes = null;
}

function startPomodoroTicker() {
  stopPomodoroTicker();
  lastTrayRemainingMinutes = getRunningTrayMinutes(pomodoroSystem.getSnapshot());
  pomodoroTickTimer = setInterval(() => {
    const snapshot = getPomodoroSnapshot();
    sendPomodoroState();
    if (snapshot.status === 'completed') {
      stopPomodoroTicker();
      restorePetFocus();
      refreshTray();
      return;
    }
    const currentMinutes = getRunningTrayMinutes(snapshot);
    if (currentMinutes !== null && currentMinutes !== lastTrayRemainingMinutes) {
      lastTrayRemainingMinutes = currentMinutes;
      refreshTray();
    }
  }, 1000);
}

async function startPomodoroSession(minutes) {
  await initStoreInstance();
  const normalizedMinutes = normalizePomodoroMinutes(minutes, getStoredPomodoroMinutes());
  savePomodoroMinutes(normalizedMinutes);
  const snapshot = pomodoroSystem.start(normalizedMinutes);
  enterPetFocus();
  startPomodoroTicker();
  refreshTray();
  sendPomodoroState();
  return snapshot;
}

function stopPomodoroSession() {
  stopPomodoroTicker();
  const snapshot = pomodoroSystem.stop();
  restorePetFocus();
  refreshTray();
  sendPomodoroState();
  return snapshot;
}

module.exports = {
  init,
  getStoredPomodoroMinutes,
  savePomodoroMinutes,
  getPomodoroAssets,
  getPomodoroSnapshot,
  sendPomodoroState,
  startPomodoroTicker,
  stopPomodoroTicker,
  startPomodoroSession,
  stopPomodoroSession,
  getPomodoroSystem: () => pomodoroSystem,
};
