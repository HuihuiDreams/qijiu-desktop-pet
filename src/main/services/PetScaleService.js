/**
 * src/main/services/PetScaleService.js
 * 桌宠体型大小服务：持久化存储、实时预览、预览/确认状态机与 IPC 通信。
 */
const { ipcMain: electronIpcMain } = require('electron');
const { PET_SCALE_STORE_KEY } = require('../constants');
const { normalizePetScalePercent, PET_SCALE_DEFAULT_PERCENT } = require('../../../ipcContracts');
const { isSenderMainWindow } = require('./IpcSenderAuthorization');

function createPetScaleService(dependencies = {}, options = {}) {
  const serviceDeps = { ...dependencies };
  let localCommitted = PET_SCALE_DEFAULT_PERCENT;
  let localPreview = null;

  const initialStore = serviceDeps.StoreManager?.getStore?.() || serviceDeps.store;
  if (initialStore && typeof initialStore.get === 'function') {
    localCommitted = normalizePetScalePercent(initialStore.get(PET_SCALE_STORE_KEY));
  }

  const broadcast = (percent) => {
    serviceDeps.windowManager?.sendToWindow('main', 'pet-scale-changed', percent);
  };

  if (options.registerIpc !== false) {
    const ipc = serviceDeps.ipcMain || electronIpcMain;
    if (ipc && typeof ipc.handle === 'function') {
      ipc.handle('get-pet-scale', (event) => {
        if (!isSenderMainWindow(event, serviceDeps.windowManager?.mainWindow)) {
          return null;
        }
        return localCommitted;
      });
    }
  }

  const confirm = (percent) => {
    const target = percent !== undefined
      ? normalizePetScalePercent(percent)
      : (localPreview ?? localCommitted);
    const hadPreview = localPreview !== null;
    const hasPersistence = Boolean(serviceDeps.StoreManager || serviceDeps.store);
    const store = serviceDeps.StoreManager?.getStore?.() || serviceDeps.store;
    if (hasPersistence) {
      if (!store || typeof store.set !== 'function') {
        if (hadPreview) {
          localPreview = null;
          broadcast(localCommitted);
        }
        throw new Error('Store is unavailable');
      }
      try {
        store.set(PET_SCALE_STORE_KEY, target);
      } catch (error) {
        if (hadPreview) {
          localPreview = null;
          broadcast(localCommitted);
        }
        throw error;
      }
    }
    localCommitted = target;
    localPreview = null;
    broadcast(localCommitted);
    serviceDeps.onScaleChanged?.(localCommitted);
    return localCommitted;
  };

  return {
    getCommittedPercent: () => localCommitted,
    getPreviewPercent: () => localPreview ?? localCommitted,
    preview: (percent) => {
      const normalized = normalizePetScalePercent(percent);
      localPreview = normalized;
      broadcast(normalized);
      return normalized;
    },
    confirm,
    flushPreview: () => {
      if (localPreview === null) return localCommitted;
      try {
        return confirm();
      } catch (error) {
        console.error('Failed to flush pet scale preview:', error);
        return localCommitted;
      }
    },
  };
}

let activeService = createPetScaleService({}, { registerIpc: false });

function init(dependencies = {}) {
  activeService = createPetScaleService(dependencies);
  return activeService;
}

module.exports = {
  init,
  createPetScaleService,
  getCommittedPercent: () => activeService.getCommittedPercent(),
  getPreviewPercent: () => activeService.getPreviewPercent(),
  preview: (percent) => activeService.preview(percent),
  confirm: (percent) => activeService.confirm(percent),
  flushPreview: () => activeService.flushPreview(),
};

