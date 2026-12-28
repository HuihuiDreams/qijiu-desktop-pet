/**
 * TimeSystem — 时间系统，管理状态的保存/加载以及离线时间带来的属性衰减计算。
 */
class TimeSystem {
  constructor(deps = {}) {
    this.electronAPI = deps?.electronAPI ?? null;
    this.lastSaveTime = Date.now();
    this.saveInterval = 60000; // 每 60 秒自动保存一次
    this.saveAccumulator = 0;
    this.loadFailed = false;
  }

  _getElectronAPI() {
    return this.electronAPI ?? (typeof window !== 'undefined' ? window.electronAPI : null);
  }

  /**
   * 更新循环 — 定期执行自动保存。
   */
  update(deltaMs) {
    this.saveAccumulator += deltaMs;
    if (this.saveAccumulator >= this.saveInterval) {
      // 修复睡眠唤醒 bug: 将 '-=' 改为 '%='。如果遭遇极大的时间跳跃，
      // 取模可以避免 accumulator 残留巨大值，从而防止未来多个帧被连续强制触发存档。
      this.saveAccumulator %= this.saveInterval;
      return true; // 返回 true 表示需要触发保存
    }
    return false;
  }

  /**
   * 序列化宠物状态以便保存。
   */
  serializePet(pet) {
    return {
      id: pet.id,
      x: Math.round(pet.x),
      y: Math.round(pet.y),
      stats: { ...pet.stats },
      timestamp: Date.now()
    };
  }

  /**
   * 从已保存的数据中恢复宠物状态。
   */
  deserializePet(pet, data) {
    if (!data) return;
    pet.x = Number.isFinite(data.x) ? data.x : pet.x;
    pet.y = Number.isFinite(data.y) ? data.y : pet.y;
    if (data.stats) {
      // 只接受有限数值：字符串或损坏值进来后 modifyStat 会拼接或得到 NaN，clampStat 夹不住，
      // 衰减与饥饿判定随之失效。null 也要拒绝，避免 Number(null) 变成 0。
      for (const key of ['affection', 'hunger', 'qi', 'mood']) {
        const value = data.stats[key];
        if (typeof value === 'number' && Number.isFinite(value)) {
          pet.stats[key] = Math.max(0, Math.min(100, value));
        }
      }
    }
  }

  /**
   * 计算应用离线了多长时间。
   */
  getOfflineTime(savedTimestamp) {
    if (typeof savedTimestamp !== 'number' || !Number.isFinite(savedTimestamp) || savedTimestamp <= 0) {
      return 0;
    }
    const elapsed = Date.now() - savedTimestamp;
    if (elapsed <= 0) return 0;
    // 封顶 7 天（约 2016 个结算周期），防止秒级时间戳或远古数据在启动时引起数百万次空转卡死
    const MAX_OFFLINE_MS = 7 * 24 * 60 * 60 * 1000;
    return Math.min(elapsed, MAX_OFFLINE_MS);
  }

  /**
   * 保存两只宠物的状态。
   */
  async save(petA, petB, skinId = 'default', lastVisibleTime) {
    if (this.loadFailed === true) {
      return false;
    }
    const data = {
      petA: this.serializePet(petA),
      petB: this.serializePet(petB),
      skinId,
      savedAt: Date.now(),
      lastVisibleTime: lastVisibleTime ?? Date.now()
    };
    const result = await this._getElectronAPI().saveData('petState', data);
    if (result === false) {
      return false;
    }
    this.lastSaveTime = Date.now();
    return true;
  }

  /**
   * 加载保存的状态。返回 { petAData, petBData, offlineMs } 或者 null。
   */
  async load() {
    const api = this._getElectronAPI();
    let data;
    try {
      data = await api.loadData('petState');
    } catch (error) {
      if (api && typeof api.loadData === 'function') {
        this.loadFailed = true;
      }
      throw error;
    }
    if (data === null) {
      this.loadFailed = true;
      return null;
    }
    if (data === undefined) {
      this.loadFailed = false;
      return null;
    }
    if (!data) return null;
    this.loadFailed = false;
    return {
      petAData: data.petA,
      petBData: data.petB,
      skinId: data.skinId || 'default',
      offlineMs: this.getOfflineTime(data.savedAt),
      lastVisibleTime: data.lastVisibleTime
    };
  }
}

if (typeof module !== 'undefined') {
  module.exports = { TimeSystem };
}
