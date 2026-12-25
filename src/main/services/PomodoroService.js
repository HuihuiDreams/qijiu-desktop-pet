/**
 * src/main/services/PomodoroService.js
 * 番茄钟会话状态机：分钟数存取、皮肤素材缓存、tick 定时器、启停会话、
 * 状态快照与推送。init(deps) 模式，通过显式能力回调注入跨模块依赖。
 *
 * @typedef {object} PomodoroServiceDeps
 * @property {() => string} getCurrentSkinId
 * @property {(skinId: string, filename: string) => string} resolvePomodoroAsset
 * @property {() => void} enterPomodoroPetFocus
 * @property {() => void} restorePomodoroPetFocus
 * @property {() => boolean} isPomodoroAlwaysOnTop
 * @property {() => void} refreshTrayMenu
 * @property {() => Promise<void>} initStore
 * @property {() => object|null} getStore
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

/** @param {PomodoroServiceDeps} dependencies */
function init(dependencies = {}) {
  deps = { ...dependencies };
}

function getStoredPomodoroMinutes() {
  const store = deps.getStore();
  if (!store) return normalizePomodoroMinutes(null);
  return normalizePomodoroMinutes(store.get(POMODORO_LAST_MINUTES_KEY));
}

function savePomodoroMinutes(minutes) {
  const store = deps.getStore();
  if (!store) return;
  store.set(POMODORO_LAST_MINUTES_KEY, normalizePomodoroMinutes(minutes));
}

function getPomodoroAssets() {
  const { resolvePomodoroAsset } = deps;
  const currentSkinId = deps.getCurrentSkinId();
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
    isAlwaysOnTop: deps.isPomodoroAlwaysOnTop(),
    skinId: deps.getCurrentSkinId(),
    assets: getPomodoroAssets(),
  };
}

function sendPomodoroState(snapshot) {
  const { windowManager } = deps;
  if (!windowManager?.isWindowAlive('pomodoro')) return;
  windowManager.sendToWindow('pomodoro', 'pomodoro-state', snapshot || getPomodoroSnapshot());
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
    sendPomodoroState(snapshot);
    if (snapshot.status === 'completed') {
      stopPomodoroTicker();
      deps.restorePomodoroPetFocus();
      deps.refreshTrayMenu();
      return;
    }
    const currentMinutes = getRunningTrayMinutes(snapshot);
    if (currentMinutes !== null && currentMinutes !== lastTrayRemainingMinutes) {
      lastTrayRemainingMinutes = currentMinutes;
      deps.refreshTrayMenu();
    }
  }, 1000);
}

async function startPomodoroSession(minutes) {
  await deps.initStore();
  const normalizedMinutes = normalizePomodoroMinutes(minutes, getStoredPomodoroMinutes());
  savePomodoroMinutes(normalizedMinutes);
  const snapshot = pomodoroSystem.start(normalizedMinutes);
  deps.enterPomodoroPetFocus();
  startPomodoroTicker();
  deps.refreshTrayMenu();
  sendPomodoroState();
  return snapshot;
}

function stopPomodoroSession() {
  stopPomodoroTicker();
  const snapshot = pomodoroSystem.stop();
  deps.restorePomodoroPetFocus();
  deps.refreshTrayMenu();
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
