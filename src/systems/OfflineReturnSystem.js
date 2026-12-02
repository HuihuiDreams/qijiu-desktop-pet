/**
 * OfflineReturnSystem — 离线回归结算的统一入口，以及围绕它的挂起/恢复/存档编排。
 *
 * 系统睡眠唤醒（主进程 powerMonitor 在 Windows 与 macOS 上都会发送 system-resumed IPC）、存档加载、
 * 游戏循环内 deltaMs > 60000 的时间跳跃，三条路径最终都收敛到 handleOfflineReturn()：
 * 属性衰减 → 时辰计算 → 回归气泡 → 即时存档。同一次睡眠可能先后触发唤醒 IPC 与时间跳跃两条路径，
 * 由墙钟水位线 lastOfflineSettledAt 去重，属性衰减只结算一次。
 *
 * deps：
 *   - getPets(): 返回 [yueqi, shenjiu]（顺序固定，与 app.js 创建顺序一致）
 *   - nurtureSystemA / nurtureSystemB: 分别对应 yueqi / shenjiu 的 NurtureSystem 实例
 *   - timeSystem: TimeSystem 实例（save/deserializePet）
 *   - skinManager: SkinManager 实例（读取当前皮肤 ID 用于存档）
 *   - dialogBubble: DialogBubble 实例（回归气泡）
 *   - getI18nUi(): () => window.I18N_UI，实时读取当前语言 UI 字典（语言切换时会被整体重新赋值，
 *     不能在构造时快照）
 *   - CONFIG: 全局配置对象（DECAY_INTERVAL）
 *   - now(): 可注入的墙钟时钟，默认 Date.now，测试时替换为受控时钟
 *   - isDocumentVisible(): 可注入的可见性查询，默认 document.visibilityState === 'visible'
 *   - initialLastVisibleTime: 初始的“用户上次可见”时间戳，默认 now()
 */

const RETURN_BUBBLE_DURATION_MS = 4000;   // 回归气泡展示时长

class OfflineReturnSystem {
  constructor(deps = {}) {
    this.getPets = deps.getPets;
    this.nurtureSystemA = deps.nurtureSystemA;
    this.nurtureSystemB = deps.nurtureSystemB;
    this.timeSystem = deps.timeSystem;
    this.skinManager = deps.skinManager;
    this.dialogBubble = deps.dialogBubble;
    this.getI18nUi = typeof deps.getI18nUi === 'function' ? deps.getI18nUi : () => null;
    this.CONFIG = deps.CONFIG;
    this.now = typeof deps.now === 'function' ? deps.now : () => Date.now();
    this.isDocumentVisible = typeof deps.isDocumentVisible === 'function'
      ? deps.isDocumentVisible
      : () => document.visibilityState === 'visible';

    // 用户上次可见时的墙钟时间（跨 Dark Wake 不重置）
    this.lastVisibleTime = Number.isFinite(deps.initialLastVisibleTime)
      ? deps.initialLastVisibleTime
      : this.now();

    this.isScreensaverActive = typeof deps.isScreensaverActive === 'function'
      ? deps.isScreensaverActive
      : () => false;
    this.pendingReturnBubble = null;
    this.returnBubbleSequenceId = 0;
    this.lastOfflineSettledAt = null;
  }

  /**
   * 保存两只宠物当前状态 + 当前皮肤 + lastVisibleTime。
   * 保存前刷新 lastVisibleTime（文档可见时），确保时辰计算不基于陈旧时间戳。
   */
  saveCurrentState() {
    if (this.isDocumentVisible()) {
      this.lastVisibleTime = this.now();
    }
    const [yueqi, shenjiu] = this.getPets();
    return this.timeSystem.save(yueqi, shenjiu, this.skinManager.getCurrentSkin(), this.lastVisibleTime)
      .then((result) => {
        // save() 写盘失败时返回 false 而不是 reject，调用方的 .catch 捕不到。
        if (result === false) {
          console.error('Failed to persist pet state: storage write returned false');
        }
        return result;
      });
  }

  _saveOfflineReturnState() {
    // saveCurrentState 内部刷新 lastVisibleTime（用户在场时）；这里不等待结果，需自行兜住 rejection。
    this.saveCurrentState().catch((error) => {
      console.error('Offline return save failed:', error);
    });
  }

  /**
   * 距离用户上次可见至少 2 小时且文档当前可见时，生成并调度回归问候气泡。
   * 返回 true 表示触发了问候（含屏保暂存），调用方需同步存档刷新 lastVisibleTime。
   */
  _presentReturnGreetingIfDue(currentNow = this.now()) {
    // 用“距离用户上次可见”的真实时长计算小时，而不是本次碎片化的 offlineMs。
    // 这避免了 macOS Dark Wake 将完整睡眠切割成碎片导致对白少报。
    const realAwayMs = currentNow - this.lastVisibleTime;
    const shichensAway = Math.floor(realAwayMs / 7200000); // 7200000ms = 2小时 = 1时辰
    const hoursAway = Math.floor(realAwayMs / 3600000);
    if (shichensAway < 1 || !this.isDocumentVisible()) {
      return false;
    }

    const [yueqi, shenjiu] = this.getPets();
    const i18nUi = this.getI18nUi();
    const returnMsgYueqi = i18nUi?.returnYueqi
      ? (typeof i18nUi.returnYueqi === 'function'
        ? i18nUi.returnYueqi(hoursAway)
        : i18nUi.returnYueqi)
      : `你走了${hoursAway}个小时…`;
    const returnMsgShenjiu = i18nUi?.returnShenjiu ?? '…哼，终于回来了。';

    const pending = {
      yueqi,
      shenjiu,
      returnMsgYueqi,
      returnMsgShenjiu,
    };
    this.pendingReturnBubble = pending;
    if (!this.isScreensaverActive()) {
      this.scheduleReturnBubbles(pending);
    }
    return true;
  }

  /**
   * 离线回归结算（统一入口）。
   * 系统唤醒、保存恢复、游戏循环时间跳跃均复用此函数。
   * 负责：去重/夹紧 → 属性衰减 → 时辰计算 → 回归气泡 → 即时存档。
   */
  handleOfflineReturn(offlineMs) {
    const currentNow = this.now();
    let effectiveOfflineMs = offlineMs;

    if (this.lastOfflineSettledAt !== null) {
      const elapsedSinceLast = currentNow - this.lastOfflineSettledAt;
      if (elapsedSinceLast >= 0) {
        effectiveOfflineMs = Math.min(offlineMs, elapsedSinceLast);
        if (effectiveOfflineMs <= (this.CONFIG?.DECAY_INTERVAL ?? 0)) {
          // 同一次睡眠周期的重叠触发：跳过重复衰减，仅在 Dark Wake 后刚恢复可见时补发问候并存档。
          if (this._presentReturnGreetingIfDue(currentNow)) {
            this._saveOfflineReturnState();
          }
          return;
        }
      }
    }

    const [yueqi, shenjiu] = this.getPets();
    // 唤醒的墙钟差值与游戏循环的帧间隔都没经过存档加载路径的 7 天封顶，这里统一夹紧，
    // 防止系统时钟大幅前跳时衰减循环空转。
    const maxOfflineMs = this.CONFIG?.MAX_OFFLINE_MS;
    const decayMs = Number.isFinite(maxOfflineMs)
      ? Math.min(effectiveOfflineMs, maxOfflineMs)
      : effectiveOfflineMs;
    this.nurtureSystemA.applyOfflineDecay(yueqi, decayMs);
    this.nurtureSystemB.applyOfflineDecay(shenjiu, decayMs);

    this.lastOfflineSettledAt = currentNow;
    this._presentReturnGreetingIfDue(currentNow);
    this._saveOfflineReturnState();
  }

  /**
   * 调度一组回归气泡（1.5s/3s 依次弹出），每次触发前重新检查屏保状态：
   * 屏保在展示期间又开始时（onStart 的 removeForPets 会清掉 DOM 气泡），
   * 剩余内容重新暂存，待屏保结束后由 flushPendingReturnBubble() 补发。
   * 同一序列的两个回调都成功展示（屏保未打断）时释放暂存。
   * // ponytail: 若屏保在末条气泡已触发（3s）后才开始，气泡会被 removeForPets 清掉且无法补发，
   * 仅影响用户回归后 3-7s 内再次进入屏保的极窄窗口（macOS 空闲超时通常远大于此），可接受；
   * 若需补上，恢复 ScreensaverSystem 的 onStart 钩子即可。
   */
  scheduleReturnBubbles(pending) {
    const sequenceId = ++this.returnBubbleSequenceId;
    let shownCount = 0;
    const fire = (pet, msg) => {
      if (sequenceId !== this.returnBubbleSequenceId || this.pendingReturnBubble !== pending) {
        return;
      }
      if (this.isScreensaverActive()) {
        this.returnBubbleSequenceId++; // 让同组尚未触发的旧回调失效，等待屏保结束后重排。
        return;
      }
      this.dialogBubble.show(pet, msg, RETURN_BUBBLE_DURATION_MS);
      shownCount++;
      if (shownCount === 2) {
        this.pendingReturnBubble = null; // 全部触发完成且未被打断，释放暂存
      }
    };
    setTimeout(() => fire(pending.yueqi, pending.returnMsgYueqi), 1500);
    setTimeout(() => fire(pending.shenjiu, pending.returnMsgShenjiu), 3000);
  }

  /**
   * 屏保结束（ScreensaverSystem.reset()）后调用：弹出暂存的回归气泡。
   * 无暂存气泡时是无操作。
   */
  flushPendingReturnBubble() {
    const pending = this.pendingReturnBubble;
    if (!pending) return;
    // 清除屏保退场残留的「被发现了」气泡，避免与回归问候气泡叠加。
    // reset(true) 会 preserveBubbles（让 caught 气泡自然消失），但 caught 气泡的
    // 4000ms 时长尚未结束时 flush 就会调度 1500ms 后的回归气泡，造成两组气泡重叠。
    const pets = this.getPets();
    if (this.dialogBubble && typeof this.dialogBubble.removeForPets === 'function'
        && Array.isArray(pets) && pets.length > 0) {
      this.dialogBubble.removeForPets(pets);
    }
    this.returnBubbleSequenceId++;
    this.scheduleReturnBubbles(pending);
  }

  // === 系统睡眠/唤醒处理（system-suspended / system-resumed IPC）===
  // 主进程在 Windows 与 macOS 上都会在 powerMonitor resume 时发送 system-resumed，offlineMs 为
  // Date.now() 墙钟差值。macOS 下 performance.now() 在睡眠期间通常冻结（见 ADR-019），主要靠这条路径结算；
  // performance.now() 跨睡眠继续计时时（如 Windows Modern Standby），游戏循环的 deltaMs > 60000 路径
  // 也会对同一次睡眠触发。两条路径谁先到都可以，handleOfflineReturn() 按 lastOfflineSettledAt
  // 只结算未覆盖的时长；末段唤醒不足 DECAY_INTERVAL（如 Dark Wake 之后）时只补发到期的回归问候。

  handleSystemSuspend() {
    // 睡前即时存档，saveCurrentState 内部刷新 lastVisibleTime（文档可见时）
    this.saveCurrentState().catch((error) => {
      console.error('Save before system suspend failed:', error);
    });
  }

  handleSystemResume(data) {
    const offlineMs = data?.offlineMs ?? 0;
    if (offlineMs > this.CONFIG.DECAY_INTERVAL) {
      this.handleOfflineReturn(offlineMs);
      return;
    }
    if (this._presentReturnGreetingIfDue(this.now())) {
      this._saveOfflineReturnState();
    }
  }

  /**
   * 应用从存档加载的状态：恢复 lastVisibleTime、反序列化宠物数值，
   * 离线时长超过衰减阈值时结算离线回归。savedState 为空时是无操作。
   */
  applyLoadedState(savedState) {
    if (!savedState) return;
    this.lastVisibleTime = savedState.lastVisibleTime ?? this.now();
    const [yueqi, shenjiu] = this.getPets();
    this.timeSystem.deserializePet(yueqi, savedState.petAData);
    this.timeSystem.deserializePet(shenjiu, savedState.petBData);

    // 应用离线衰减计算
    if (savedState.offlineMs > this.CONFIG.DECAY_INTERVAL) {
      this.handleOfflineReturn(savedState.offlineMs);
    }
  }
}

if (typeof module !== 'undefined') {
  module.exports = { OfflineReturnSystem };
}
