const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const {
  createIpcFailure,
  createIpcSuccess,
  isAllowedSkinId,
} = require('../../../ipcContracts');
const { createAssetUrl, hasProtectedAsset, listAvailableSkinIds } = require('../../../protectedAssetLoader');
const { buildSkinGalleryItems } = require('../../../skinGallery');
const { isSenderMainWindow } = require('./IpcSenderAuthorization');

let deps = {};

function init(dependencies) {
  deps = dependencies;
  cachedAvailableSkins = null;
  cachedAvailableSkinsTimestamp = 0;

  ipcMain.handle('get-available-skins', (event) => {
    if (!isSenderMainWindow(event, deps.windowManager.mainWindow)) return [];
    return scanAvailableSkins();
  });

  ipcMain.handle('get-available-overlay-keys', (event, skinId) => {
    if (!isSenderMainWindow(event, deps.windowManager.mainWindow)) return [];
    return getAvailableOverlayKeys(skinId || confirmedSkinId);
  });

  ipcMain.handle('get-skin-gallery-items', (event) => {
    if (!isSkinSelectorRequest(event)) {
      return createIpcFailure('FORBIDDEN', 'Skin selector access denied');
    }
    return getSkinGalleryItems();
  });

  ipcMain.handle('set-current-skin', async (event, skinId) => {
    const { sendPomodoroState, trayManager } = deps;
    if (!isSenderMainWindow(event, deps.windowManager.mainWindow)) {
      return createIpcFailure('FORBIDDEN', 'Skin access denied');
    }
    if (!isAllowedSkinId(skinId, scanAvailableSkins())) {
      return createIpcFailure('VALIDATION_ERROR', 'Invalid skin id');
    }
    if (previewTargetSkinId) {
      return createIpcFailure('STALE_REQUEST', 'A skin preview is active');
    }
    try {
      confirmedSkinId = skinId;
      previewTargetSkinId = null;
      lastLoadedSkinId = skinId;
      lastLoadSuccess = true;
      sendPomodoroState();
      trayManager.refreshTrayMenu();
      deps.onSkinConfirmed?.(confirmedSkinId);
      return createIpcSuccess({ skinId });
    } catch (error) {
      console.error('Failed to set current skin:', error);
      return createIpcFailure('INTERNAL_ERROR', 'Failed to set current skin');
    }
  });

  ipcMain.handle('report-skin-loaded', async (event, skinId, result = {}) => {
    if (!isSenderMainWindow(event, deps.windowManager?.mainWindow)) {
      return createIpcFailure('FORBIDDEN', 'Skin report access denied');
    }
    const safeResult = result && typeof result === 'object' ? result : {};
    const success = safeResult.success !== false;
    recordSkinLoadResult(skinId, success, safeResult.error || null, safeResult.requestId);
    return createIpcSuccess({ skinId, success });
  });

  ipcMain.handle('preview-skin', async (event, skinId) => {
    const { skinSelectorWindowModule } = deps;
    if (!isSkinSelectorRequest(event)) {
      return createIpcFailure('FORBIDDEN', 'Skin selector access denied');
    }
    if (!isAllowedSkinId(skinId, scanAvailableSkins())) {
      return createIpcFailure('VALIDATION_ERROR', 'Invalid skin id');
    }

    try {
      selectSkin(skinId, { isPreview: true });
      return createIpcSuccess({ skinId });
    } catch (error) {
      console.error('Failed to preview skin:', error);
      return createIpcFailure('INTERNAL_ERROR', 'Failed to preview skin');
    }
  });

  ipcMain.handle('confirm-skin', async (event) => {
    const { skinSelectorWindowModule, sendPomodoroState, trayManager } = deps;
    if (!isSkinSelectorRequest(event)) {
      return createIpcFailure('FORBIDDEN', 'Skin selector access denied');
    }
    try {
      const targetSkinId = previewTargetSkinId || confirmedSkinId;
      const requestId = skinLoadRequestId;

      if (previewTargetSkinId) {
        if (lastLoadedSkinId !== targetSkinId || lastLoadedRequestId !== requestId) {
          const loadResult = await waitForSkinLoad(targetSkinId, requestId, 2500);
          if (!loadResult.success) {
            // 预览被新选择取代或被取消时不是加载失败，与下方的 STALE_REQUEST 语义保持一致
            const code = STALE_LOAD_ERRORS.has(loadResult.error) ? 'STALE_REQUEST' : 'LOAD_FAILED';
            return createIpcFailure(code, loadResult.error || 'Skin failed to load');
          }
        } else if (!lastLoadSuccess) {
          return createIpcFailure('LOAD_FAILED', lastLoadError || 'Skin failed to load');
        }

        if (requestId !== skinLoadRequestId || targetSkinId !== previewTargetSkinId || !isSkinSelectorRequest(event)) {
          return createIpcFailure('STALE_REQUEST', 'Skin preview changed');
        }

        if (deps.StoreManager) {
          const store = deps.StoreManager.getStore?.();
          if (!store || typeof store.get !== 'function' || typeof store.set !== 'function') {
            throw new Error('Store is unavailable');
          }
          const petState = store.get('petState');
          if (petState && typeof petState === 'object') {
            store.set('petState', { ...petState, skinId: targetSkinId });
          }
        }

        confirmedSkinId = targetSkinId;
        previewTargetSkinId = null;

        sendPomodoroState();
        trayManager.refreshTrayMenu();
        deps.onSkinConfirmed?.(confirmedSkinId);

        if (deps.windowManager?.mainWindow && !deps.windowManager.mainWindow.isDestroyed() && !deps.windowManager.mainWindow.webContents?.isDestroyed?.()) {
          deps.windowManager.mainWindow.webContents.send('switch-skin', confirmedSkinId, { isPreview: false, persist: true });
        }
      } else {
        previewTargetSkinId = null;
      }

      skinSelectorWindowModule.setSkinSelectorOriginalSkinId();
      hideSkinSelector();
      return createIpcSuccess({ skinId: confirmedSkinId });
    } catch (error) {
      console.error('Failed to confirm skin:', error);
      return createIpcFailure('INTERNAL_ERROR', 'Failed to confirm skin');
    }
  });

  ipcMain.handle('cancel-skin', (event) => {
    if (!isSkinSelectorRequest(event)) {
      return createIpcFailure('FORBIDDEN', 'Skin selector access denied');
    }
    cancelSkinPreview();
    return createIpcSuccess();
  });

  ipcMain.handle('close-skin-selector', (event) => {
    if (!isSkinSelectorRequest(event)) {
      return createIpcFailure('FORBIDDEN', 'Skin selector access denied');
    }
    cancelSkinPreview();
    return createIpcSuccess();
  });
}

// 皮肤显示名多语言 key 映射表（文件夹名 → I18N.ui key）
const SKIN_NAME_KEYS = {
  'default': 'skinDefault',
};

// 皮肤选择器用：皮肤名（不含画师）
const SKIN_LABEL_KEYS = {
  'default': 'skinDefaultLabel',
};

// 皮肤选择器用：画师名
const SKIN_ARTIST_KEYS = {
  'default': 'skinDefaultArtist',
};

function getSkinGalleryDisplayName(skinId) {
  const key = SKIN_NAME_KEYS[skinId];
  return key && deps.trayManager?.trayT ? deps.trayManager.trayT(key) : skinId;
}

function getSkinLabel(skinId) {
  const key = SKIN_LABEL_KEYS[skinId];
  return key ? deps.trayManager.trayT(key) : skinId;
}

function getSkinArtistName(skinId) {
  const key = SKIN_ARTIST_KEYS[skinId];
  return key ? deps.trayManager.trayT(key) : '';
}

let confirmedSkinId = 'default'; // 当前已确认提交的皮肤 ID
let previewTargetSkinId = null; // 当前正在预览的皮肤 ID（未确认时为 null）
let lastLoadedSkinId = 'default';
let lastLoadSuccess = true;
let lastLoadError = null;
let skinLoadRequestId = 0;
let lastLoadedRequestId = null;
let pendingLoadResolvers = [];

// cancelPendingSkinLoads 用这两个原因结束仍在等待的加载
const STALE_LOAD_ERRORS = new Set(['CANCELLED', 'SUPERSEDED']);

function cancelPendingSkinLoads(error) {
  for (const item of pendingLoadResolvers) {
    clearTimeout(item.timer);
    item.resolve({ success: false, error });
  }
  pendingLoadResolvers = [];
}

function recordSkinLoadResult(skinId, success, error = null, requestId) {
  if (previewTargetSkinId && (requestId !== skinLoadRequestId || skinId !== previewTargetSkinId)) return;
  lastLoadedSkinId = skinId;
  lastLoadedRequestId = requestId;
  lastLoadSuccess = success;
  lastLoadError = error;

  const remaining = [];
  for (const item of pendingLoadResolvers) {
    if (item.skinId === skinId && item.requestId === requestId) {
      if (item.timer) clearTimeout(item.timer);
      item.resolve({ success, error });
    } else {
      remaining.push(item);
    }
  }
  pendingLoadResolvers = remaining;
}

function waitForSkinLoad(targetSkinId, requestId, timeoutMs = 2500) {
  if (lastLoadedSkinId === targetSkinId && lastLoadedRequestId === requestId) {
    return Promise.resolve({ success: lastLoadSuccess, error: lastLoadError });
  }
  return new Promise((resolve) => {
    let timer = null;
    let entry = null;
    timer = setTimeout(() => {
      pendingLoadResolvers = pendingLoadResolvers.filter(p => p !== entry);
      resolve({ success: false, error: 'TIMEOUT' });
    }, timeoutMs);
    entry = { skinId: targetSkinId, requestId, resolve, timer };
    pendingLoadResolvers.push(entry);
  });
}

/**
 * 返回可用皮肤 ID 列表。
 * 优先从加密 manifest 读取；manifest 缺失时 fallback 到 src/assets/ 目录扫描，
 * 但只保留已在 SKIN_NAME_KEYS 白名单中注册的皮肤 ID，
 * 防止 fonts 等非皮肤子目录被误识别为皮肤。
 */
let cachedAvailableSkins = null;
let cachedAvailableSkinsTimestamp = 0;
const SKINS_CACHE_TTL_MS = 2000;
let qaExtraSkinId = null;

function setQaExtraSkinId(skinId) {
  qaExtraSkinId = skinId || null;
  cachedAvailableSkins = null;
  cachedAvailableSkinsTimestamp = 0;
  if (skinId) {
    process.env.DESKPET_QA_EXTRA_SKIN_ID = skinId;
  } else {
    delete process.env.DESKPET_QA_EXTRA_SKIN_ID;
  }
}

function getProtectedAssetOptions() {
  return {
    resourcesPath: process.resourcesPath,
    appPath: typeof app?.getAppPath === 'function' ? app.getAppPath() : null,
  };
}

function scanAvailableSkins(forceRefresh = false) {
  if (Array.isArray(deps.availableSkins) && deps.availableSkins.length > 0) {
    const injected = [...deps.availableSkins];
    if (qaExtraSkinId && !injected.includes(qaExtraSkinId)) {
      injected.push(qaExtraSkinId);
    }
    return injected;
  }
  if (!forceRefresh && cachedAvailableSkins && Date.now() - cachedAvailableSkinsTimestamp < SKINS_CACHE_TTL_MS) {
    return cachedAvailableSkins;
  }
  try {
    const knownSkinIds = new Set(Object.keys(SKIN_NAME_KEYS));
    const protectedSkinIds = listAvailableSkinIds(getProtectedAssetOptions())
      .filter(id => knownSkinIds.has(id));
    if (protectedSkinIds.length > 0) {
      cachedAvailableSkins = protectedSkinIds.sort(sortSkinIds);
      if (qaExtraSkinId && !cachedAvailableSkins.includes(qaExtraSkinId)) {
        cachedAvailableSkins = [...cachedAvailableSkins, qaExtraSkinId];
      }
      cachedAvailableSkinsTimestamp = Date.now();
      return cachedAvailableSkins;
    }

    const assetsDir = path.join(__dirname, '..', '..', '..', 'src', 'assets');
    const entries = fs.readdirSync(assetsDir, { withFileTypes: true });
    cachedAvailableSkins = entries.filter(dirent => {
      if (!dirent.isDirectory()) return false;
      const entry = path.basename(dirent.name); // Sanitize to prevent traversal
      if (!knownSkinIds.has(entry)) return false; // 只允许白名单内的皮肤 ID
      try {
        const fullPath = path.join(assetsDir, entry);
        if (!fullPath.startsWith(assetsDir)) return false;
        return fs.statSync(fullPath).isDirectory();
      } catch {
        return false;
      }
    }).map(dirent => dirent.name).sort(sortSkinIds);
    if (qaExtraSkinId && !cachedAvailableSkins.includes(qaExtraSkinId)) {
      cachedAvailableSkins = [...cachedAvailableSkins, qaExtraSkinId];
    }
    cachedAvailableSkinsTimestamp = Date.now();
    return cachedAvailableSkins;
  } catch (error) {
    console.error('Failed to scan skins:', error);
    const fallback = ['default'];
    if (qaExtraSkinId && !fallback.includes(qaExtraSkinId)) {
      fallback.push(qaExtraSkinId);
    }
    return fallback;
  }
}

function sortSkinIds(a, b) {
  const keys = Object.keys(SKIN_NAME_KEYS);
  const indexA = keys.indexOf(a);
  const indexB = keys.indexOf(b);
  if (indexA !== -1 && indexB !== -1) return indexA - indexB;
  if (indexA !== -1) return -1;
  if (indexB !== -1) return 1;
  return a.localeCompare(b);
}

function hasSkinAsset(skinId, filename) {
  if (qaExtraSkinId && skinId === qaExtraSkinId) {
    return hasSkinAsset('default', filename);
  }
  const assetId = `skin/${skinId}/${filename}`;
  try {
    if (hasProtectedAsset(assetId, getProtectedAssetOptions())) {
      return true;
    }
  } catch (error) {
    console.warn(`Failed to inspect protected skin asset ${assetId}:`, error);
  }

  return fs.existsSync(path.join(__dirname, '..', '..', '..', 'src', 'assets', skinId, filename));
}

function getSkinGalleryItems() {
  const { skinSelectorWindowModule } = deps;
  const currentSkinId = confirmedSkinId;
  const activeSkinId = skinSelectorWindowModule.getSkinSelectorOriginalSkinId() != null ? skinSelectorWindowModule.getSkinSelectorOriginalSkinId() : currentSkinId;
  return buildSkinGalleryItems({
    skinIds: scanAvailableSkins(),
    currentSkinId: activeSkinId,
    getDisplayName: getSkinGalleryDisplayName,
    getSkinLabel,
    getArtistName: getSkinArtistName,
    assetExists: hasSkinAsset,
    createAssetUrl,
  });
}

function selectSkin(skinId) {
  const options = arguments[1] || {};
  const { windowManager, sendPomodoroState, trayManager } = deps;
  const isPreview = options.isPreview === true;
  cancelPendingSkinLoads('SUPERSEDED');
  const requestId = ++skinLoadRequestId;

  if (isPreview) {
    previewTargetSkinId = skinId;
    lastLoadedSkinId = null;
    lastLoadedRequestId = null;
    lastLoadSuccess = false;
    lastLoadError = null;
    if (typeof deps.cancelScreensaverSession === 'function') {
      deps.cancelScreensaverSession('skin-changed');
    }
    if (windowManager?.mainWindow && !windowManager.mainWindow.isDestroyed() && !windowManager.mainWindow.webContents?.isDestroyed?.()) {
      windowManager.mainWindow.webContents.send('switch-skin', skinId, { isPreview: true, requestId });
    }
  } else {
    confirmedSkinId = skinId;
    previewTargetSkinId = null;
    lastLoadedSkinId = skinId;
    lastLoadSuccess = true;
    if (typeof deps.cancelScreensaverSession === 'function') {
      deps.cancelScreensaverSession('skin-changed');
    }
    if (windowManager?.mainWindow && !windowManager.mainWindow.isDestroyed() && !windowManager.mainWindow.webContents?.isDestroyed?.()) {
      windowManager.mainWindow.webContents.send('switch-skin', skinId, { isPreview: false });
    }
    if (typeof sendPomodoroState === 'function') {
      sendPomodoroState();
    }
    if (trayManager?.refreshTrayMenu) {
      trayManager.refreshTrayMenu();
    }
    deps.onSkinConfirmed?.(confirmedSkinId);
  }
  return { skinId };
}

function isSkinSelectorRequest(event) {
  const { windowManager } = deps;
  return Boolean(
    windowManager?.skinSelectorWindow
    && !windowManager.skinSelectorWindow.isDestroyed()
    && event?.sender?.id === windowManager.skinSelectorWindow.webContents.id,
  );
}

function revertSkinPreview(originalSkinId) {
  cancelPendingSkinLoads('CANCELLED');
  ++skinLoadRequestId;

  const targetId = originalSkinId || confirmedSkinId;
  confirmedSkinId = targetId;
  previewTargetSkinId = null;
  lastLoadedSkinId = confirmedSkinId;
  lastLoadSuccess = true;

  if (deps.windowManager?.mainWindow && !deps.windowManager.mainWindow.isDestroyed() && !deps.windowManager.mainWindow.webContents?.isDestroyed?.()) {
    deps.windowManager.mainWindow.webContents.send('switch-skin', confirmedSkinId, { isPreview: false });
  }
}

function cancelSkinPreview() {
  const { skinSelectorWindowModule } = deps;
  const originalSkinId = skinSelectorWindowModule?.getSkinSelectorOriginalSkinId?.();
  revertSkinPreview(originalSkinId);
  skinSelectorWindowModule?.setSkinSelectorOriginalSkinId?.();
  hideSkinSelector();
}

function hideSkinSelector() {
  deps.skinSelectorWindowModule?.closeSkinSelectorWindow?.();
}

/**
 * 番茄钟场景下解析皮肤素材 URL，皮肤非法或素材缺失时回退到 default。
 */
function resolvePomodoroAsset(skinId, filename) {
  const safeSkinId = isAllowedSkinId(skinId, scanAvailableSkins()) ? skinId : 'default';
  const protectedAssetId = `skin/${safeSkinId}/${filename}`;
  try {
    if (hasProtectedAsset(protectedAssetId, getProtectedAssetOptions())) {
      return createAssetUrl(protectedAssetId);
    }

    const candidatePath = path.join(__dirname, '..', '..', '..', 'src', 'assets', safeSkinId, filename);
    if (fs.existsSync(candidatePath)) {
      return createAssetUrl(protectedAssetId);
    }
  } catch (error) {
    console.warn(`Failed to resolve pomodoro asset ${protectedAssetId}:`, error);
  }
  return createAssetUrl(`skin/default/${filename}`);
}

function getAvailableOverlayKeys(skinId) {
  const CANDIDATE_KEYS = ['hug', 'shareFood', 'kiss', 'throwup', 'cultivate'];
  const safeSkinId = isAllowedSkinId(skinId, scanAvailableSkins()) ? skinId : 'default';
  return CANDIDATE_KEYS.filter((key) => hasSkinAsset(safeSkinId, `${key}.webp`));
}

function setCurrentSkinId(skinId) {
  cancelPendingSkinLoads('CANCELLED');
  ++skinLoadRequestId;
  confirmedSkinId = skinId;
  previewTargetSkinId = null;
  lastLoadedSkinId = skinId;
  lastLoadSuccess = true;
}

/**
 * 启动时用 store 中已保存的 petState.skinId 同步主进程的 confirmedSkinId。
 * 渲染进程在 applySkinById 之前就可能触发 save-data（如离线结算），
 * 而 StorageIpc 会用 confirmedSkinId 覆盖落盘的 skinId，
 * 不同步会把已保存的皮肤写回 'default'。保存值不可用时保持当前值。
 */
function restoreConfirmedSkinFromStore(store) {
  const savedSkinId = store?.get?.('petState')?.skinId;
  if (!isAllowedSkinId(savedSkinId, scanAvailableSkins())) return confirmedSkinId;
  setCurrentSkinId(savedSkinId);
  return confirmedSkinId;
}

module.exports = {
  init,
  scanAvailableSkins,
  getSkinGalleryItems,
  selectSkin,
  isSkinSelectorRequest,
  revertSkinPreview,
  cancelSkinPreview,
  hideSkinSelector,
  resolvePomodoroAsset,
  getAvailableOverlayKeys,
  setQaExtraSkinId,
  hasSkinAsset,
  getCurrentSkinId: () => confirmedSkinId,
  getConfirmedSkinId: () => confirmedSkinId,
  getPreviewSkinId: () => previewTargetSkinId,
  getSkinDisplayName: (skinId = confirmedSkinId) => getSkinGalleryDisplayName(skinId),
  setCurrentSkinId,
  restoreConfirmedSkinFromStore,
};
