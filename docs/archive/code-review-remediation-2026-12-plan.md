# 2026-12 全库审核复核分阶段修复计划

> **状态**：Completed（macOS 与 Windows 实机验证已闭环，已归档）  
> **基线**：`main@7a23961`（v0.12.0，Electron `^45.4.1`）  
> **范围**：仅包含经对抗式复核后确认成立的 P1 / P2 / P3 事项；已驳回或需实测前置确认的事项列于文末，执行期间严禁触碰已驳回项。

---

## 执行与 Subagent 编排约定（Hydrogen Subagent 驱动）

1. **主控与执行分工**：
   - **主会话（Orchestrator）**：负责按 Phase 顺序派发任务、核对前后任务接口契约、审查每个 Subagent 产出的 diff（规范符合度 + 行为测试质量 + ADR 边界）、执行全量回归（`npm test`、`npm run check:adrs`、`node --test test/docLinks.test.js`）、勾选本计划 `- [x]`、同步 `CHANGELOG.md` / [docs/structure.md](../structure.md) / 相关 ADR，并按原子粒度提交。
   - **实现子代理（Implementer Subagent，`TypeName: "self"`, `Model: "flash_lite"` 即 Hydrogen）**：按单任务串行派发（避免共享工作区写冲突）。每个任务简报必须给出明确的文件路径、函数边界、输入输出契约与聚焦单测命令（`node --test test/<target>.test.js`），子代理内禁止再派生子代理，且不改无关文件。
   - **升级兜底策略**：若某跨模块/几何换算任务在 Hydrogen 子代理经过 2 轮修正仍未通过审查，第 3 轮升级为 `Model: "inherit"`（Carbon）或 `"pro"`（Neon）接手。
2. **原子闭环铁律（遵循 [AGENTS.md](../../AGENTS.md)）**：
   - 每次只推进 **1 个 Task**，必须先写/更行为测试（禁用脆弱源码正则断言，静态安全/工作流清单断言除外），实跑通过后再进入文档同步与原子提交。
   - `CHANGELOG.md` 新条目严格追加在 `## [Unreleased]` 对应分类（`Added` / `Changed` / `Fixed` / `Removed` / `Security`）末尾，绝不重复二级分类标题。
   - 本计划文件仅跟踪 `main` 整改进度，在 Phase 0 登记入 [scripts/sync-to-cp.js](../../scripts/sync-to-cp.js) 的 `MAIN_ONLY_WORKING_DOC_FILES`，避免跨分支自动同步冲突。
3. **跨平台验证分工**：
   - macOS 本机可闭环的单元测试、集成测试与 Electron 冒烟在本机完成后直接勾选代码与单测子项；
   - 依赖 Windows Win32 API、混合 DPI 虚拟桌面、DirectWrite 字体度量、NSIS/ASAR 或 Windows PowerShell 的项目统一标记 **【Windows 实机待验证 — W#】**，汇总于文末《Windows 实机与 CI 验证清单》，切到 Windows 机器实测通过后再勾选对应验证项。

---

## Phase 0：计划基线与 CP 同步隔离（`[skip-cp]`）

- [x] **Task 0.1：登记主分支专属修复计划路径**
  - **目标**：将 `docs/plan/code-review-remediation-2026-12-plan.md` 加入 [scripts/sync-to-cp.js](../../scripts/sync-to-cp.js) 的 `MAIN_ONLY_WORKING_DOC_FILES`，确保后续各阶段随提交勾选 `- [x]` 时，向 `cp/crowley-aziraphale` 挑拣通用修复不会因本计划文件产生冲突。
  - **涉及文件**：[scripts/sync-to-cp.js](../../scripts/sync-to-cp.js)、[test/syncToCp.test.js](../../test/syncToCp.test.js)、本计划文件、`CHANGELOG.md`
  - **验证命令**：`node --test test/syncToCp.test.js && node --test test/docLinks.test.js`
  - **提交说明**：附带 `[skip-cp]` 标记。

---

## Phase 1：P1 核心状态结算、跨端可用性与高频交互修复

- [x] **Task 1.1：修复系统休眠唤醒双倍离线衰减与 Dark Wake 隔夜问候漏弹**
  - **问题根因**：[BreakReminderController.js](../../src/main/services/BreakReminderController.js) 在全平台 `resume` 发送 `system-resumed`，与 [src/app.js](../../src/app.js) `gameLoop` 的 `deltaMs > 60000` 路径之间无去重（无论 `rAF` 还是异步 IPC 先到，Windows 唤醒都会对同一段睡眠执行两次 `handleOfflineReturn`）；此外 macOS 若在开盖前 5 分钟内发生过后台 Dark Wake，开盖时 `offlineMs <= DECAY_INTERVAL` 会跳过隔夜回归问候气泡。
  - **涉及文件**：[src/systems/OfflineReturnSystem.js](../../src/systems/OfflineReturnSystem.js)、[src/app.js](../../src/app.js)、[test/offlineReturnSystem.test.js](../../test/offlineReturnSystem.test.js)、[ADR-019](../decisions/ADR-019-handling-time-jumps-after-system-sleep.md)
  - **实现要点**：
    - [x] 在 `OfflineReturnSystem` 维护基于 `this.now()` 的离线衰减结算水位线（如 `lastOfflineSettledAt`），使 `handleSystemResume` 与 `gameLoop` 无论先后到达，对同一睡眠区间只结算一次属性衰减；同时在 `src/app.js` 的 `onSystemResume` 回调中同步刷新 `lastTime = performance.now()`。
    - [x] `handleSystemResume` 在 `offlineMs <= DECAY_INTERVAL` 但 `this.isDocumentVisible() && (this.now() - this.lastVisibleTime) >= 7200000` 时，仍补触发回归问候气泡并刷新 `lastVisibleTime`（不重复扣减已结算的衰减）。
    - [x] `test/offlineReturnSystem.test.js` 覆盖：① `rAF` 先于 `system-resumed` 不双扣；② `system-resumed` 先于 `rAF` 不双扣；③ 两次独立睡眠仍各自正常结算；④ Dark Wake 碎片唤醒后开盖仍弹出时辰回归问候。
  - **验证命令**：`node --test test/offlineReturnSystem.test.js`
  - [x] **【Windows 实机已验证 — W1】**：见文末验证清单 W1。

- [x] **Task 1.2：修复 macOS 关闭窗口感知后休眠唤醒导致 CP 屏保永久不可触发**
  - **问题根因**：macOS 下 `windowAwarenessEnabled === false` 时，`suspend` 将 `activeWindowSampler` 置空，`resume` 不重建采样器，导致 `WindowAwarenessService.getLastPayload()` 从 `{ reason: 'disabled' }` 变为 `undefined`，`PresentationGuard` 在屏保模式下永久返回 `unknown-state`。
  - **涉及文件**：[src/main/services/WindowAwarenessService.js](../../src/main/services/WindowAwarenessService.js)、[test/windowAwarenessService.test.js](../../test/windowAwarenessService.test.js)、[test/presentationGuardWiring.test.js](../../test/presentationGuardWiring.test.js)
  - **实现要点**：
    - [x] `WindowAwarenessService.getLastPayload()` 在 `!windowAwarenessEnabled` 时直接返回 `unavailableActiveWindowPayload('disabled')`，不依赖 `activeWindowSampler` 是否存在。
    - [x] 补充行为测试：模拟 `darwin` + 关闭窗口感知经历 `suspend` → `resume` 后，屏保 `eligibilityGuard.canInterrupt()` 仍返回 `{ canInterrupt: true, reason: null }`。
  - **验证命令**：`node --test test/windowAwarenessService.test.js test/presentationGuardWiring.test.js`

- [x] **Task 1.3：左键拖拽增加 4px 位移阈值并清理被打断动作的 `stateTimer`**
  - **问题根因**：[src/pet/PetRenderer.js](../../src/pet/PetRenderer.js) 左键 `mousedown` 无位移阈值即设 `isDragging = true`、`setState('idle')`、`notifyDragStarted()`，原地轻点看对话会立刻打断 30s 打坐回灵或 20s 睡眠，且残留的 `pet.stateTimer` 会在之后行走中途把状态拽回 `'idle'`。
  - **涉及文件**：[src/pet/PetRenderer.js](../../src/pet/PetRenderer.js)、[src/app.js](../../src/app.js)、[test/petRenderer.test.js](../../test/petRenderer.test.js)、[ADR-004](../decisions/ADR-004-drag-implementation.md)
  - **实现要点**：
    - [x] `mousedown` 仅记录按下起点与 `pendingDrag`（若处于屏保或久坐提醒激活期则忽略）；`mousemove` 位移 `Math.hypot(dx, dy) >= 4` 时才真正进入拖拽态、清零 `pet.stateTimer = 0`、切换 `'idle'` 并发送 `notifyDragStarted()` 与 `leaseMs: 1000` 穿透租约。
    - [x] 未达阈值的原地点击在 `mouseup`/`blur` 时仅清理 `pendingDrag`，保持原有动作状态与 `:hover` 不穿透行为不变。
    - [x] `test/petRenderer.test.js` 覆盖：<4px 单击不中断 `meditating` 及 `stateTimer`；>=4px 拖动中断定时动作并清零 `stateTimer`；松手 `:hover` 穿透守卫与 1.2s watchdog 不退化。
  - **验证命令**：`node --test test/petRenderer.test.js test/mainMousePassthrough.test.js`
  - [x] **【Windows 实机已验证 — W2】**：见文末验证清单 W2。

- [x] **Task 1.4：修复混合 DPI 副屏右键菜单向上弹出错位与活动窗口顶边平台 `scaleRatio` 换算**
  - **问题根因**：
    1. [src/ui/ContextMenu.js](../../src/ui/ContextMenu.js) 在 `opensAbove && visualScale !== 1` 时混用 `top: posY` 与 `transform-origin: bottom left`，产生 `H*(s - 1)` 纵向偏移，且 `@starting-style` `0.92` 初始缩放使首帧测量偏小 ~8%；退场动画期间 `mouseenter` 缺少 `isOpen()` 守卫。
    2. [displayBounds.js](../../displayBounds.js) 的 `getActiveWindowPlatformRelativeToBounds` 未像 `walkAreas`/`taskbarPlatforms` 那样将副屏 DIP 按 `scaleRatio` 换算为主窗口 CSS 坐标，导致混合 DPI 副屏窗口平台错位并可在副屏右缘诱发 `MovementSystem.randomTarget()` 的 `range === null` 异常。
  - **涉及文件**：[src/ui/ContextMenu.js](../../src/ui/ContextMenu.js)、[src/context-menu.css](../../src/context-menu.css)、[displayBounds.js](../../displayBounds.js)、[activeWindowAwareness.js](../../activeWindowAwareness.js)、[src/main/services/WindowAwarenessService.js](../../src/main/services/WindowAwarenessService.js)、[src/systems/MovementSystem.js](../../src/systems/MovementSystem.js)、[test/contextMenuPosition.test.js](../../test/contextMenuPosition.test.js)、[test/contextMenuBehavior.test.js](../../test/contextMenuBehavior.test.js)、[test/displayBounds.test.js](../../test/displayBounds.test.js)、[test/activeWindowAwareness.test.js](../../test/activeWindowAwareness.test.js)、[test/movementSystem.test.js](../../test/movementSystem.test.js)、[ADR-022](../decisions/ADR-022-multi-display-support-boundary.md)、[ADR-030](../decisions/ADR-030-window-awareness.md)
  - **实现要点**：
    - [x] `ContextMenu`：`measureMenuSize(visualScale)` 优先使用未受动画缩放影响的 `offsetWidth * visualScale` / `offsetHeight * visualScale`；统一使用 `transform-origin: top left`；`mouseenter` 增加 `if (!this.isOpen()) return;` 与 `window.electronAPI?.` 可选链，`.context-menu.hidden` 补 `pointer-events: none`。
    - [x] `displayBounds.getActiveWindowPlatformRelativeToBounds`：支持传入 `windowScaleFactor`（由主进程按当前主窗基准缩放因子提供），定位所属显示器后按 `scaleRatio` 换算相对主窗的平台 `x`/`y`/`width` 并携带 `scaleRatio`（保持 `info.window.bounds` 仍为纯 DIP 供 `PresentationGuard` 使用）；`MovementSystem.randomTarget()` 补 `|| this.getReachableTargetRange(area, pet, 0)` 与 `if (!range) return;` 防御兜底。
    - [x] 单测覆盖 `visualScale = 1.5` 与 `0.67` 下 `opensAbove` 视觉上下界对齐、混合 DPI 副屏活动窗口平台坐标换算，以及越界窄平台下 `randomTarget()` 不抛错。
  - **验证命令**：`node --test test/contextMenuPosition.test.js test/contextMenuBehavior.test.js test/displayBounds.test.js test/activeWindowAwareness.test.js test/movementSystem.test.js`
  - [x] **【Windows 实机已验证 — W3】**：见文末验证清单 W3。

### Checkpoint 1（Phase 1 完成门禁）
- [x] `npm test && npm run check:adrs && node --test test/docLinks.test.js` 全部通过，4 个 Task 均已独立提交并同步文档。

---

## Phase 2：渲染层对话/互动逻辑与视觉平滑修复

- [x] **Task 2.1：修复夜间睡眠闲聊误触发、联动梦话可见性守卫及夜间互动冷却/缩放间距**
  - **涉及文件**：[src/systems/AmbientDialogueSystem.js](../../src/systems/AmbientDialogueSystem.js)、[src/systems/InteractionSystem.js](../../src/systems/InteractionSystem.js)、[src/app.js](../../src/app.js)、[test/timeWeatherRendererIntegration.test.js](../../test/timeWeatherRendererIntegration.test.js)、[test/interactionSystem.test.js](../../test/interactionSystem.test.js)
  - **实现要点**：
    - [x] `AmbientDialogueSystem.js`：移除第 138 行外层多余的 `&& Math.random() < 0.5`，确保 `night && state === 'idle'` 宠物只走 50% 梦话 / 50% 安静，不落入白天 `showIdleChatter`；联动梦话 2.5s 延迟回调改用注入的 `canShowAmbientBubble()` 谓词（检查 `isVisible && !isPaused && !screensaverSystem.isActive() && !breakReminderPresenter.isActive()`）。
    - [x] `InteractionSystem.js`：夜间 50% 概率跳过时设置冷却退避（避免 60Hz 下一帧重掷失效）；互动距离判定与 `getMinimumInteractionXDistance` 乘入宠物当前显示器的 `visualScale`。
  - **验证命令**：`node --test test/interactionSystem.test.js test/timeWeatherRendererIntegration.test.js`

- [x] **Task 2.2：换肤离屏预加载原子切换与天气粒子层免重建优化**
  - **涉及文件**：[src/systems/SkinManager.js](../../src/systems/SkinManager.js)、[src/pet/SpriteView.js](../../src/pet/SpriteView.js)、[src/ui/WeatherParticleLayer.js](../../src/ui/WeatherParticleLayer.js)、[test/skinManager.test.js](../../test/skinManager.test.js)、[test/skinLoadFailure.behavior.test.js](../../test/skinLoadFailure.behavior.test.js)、[test/weatherParticleStability.test.js](../../test/weatherParticleStability.test.js)
  - **实现要点**：
    - [x] `SkinManager.applySkin()` 先离屏预加载并校验新皮肤资源，全部成功后再原子更新 `Pet`/`PetRenderer`/`SpriteView` 状态，避免慢加载闪烁或坏皮肤先闪回退 emoji。
    - [x] `WeatherParticleLayer.sync()` 的 `unchangedInputs` 移除 `scaleRatio` 与 `isInteracting`（交由 `positionGroups()` 动态调整），且仅在 `isInteracting` 为真时查询 `#interaction-overlay`。
  - **验证命令**：`node --test test/skinManager.test.js test/skinLoadFailure.behavior.test.js test/weatherParticleStability.test.js`

- [x] **Task 2.3：重置位置/跨屏迁移清理、帧卡顿步长钳制、`ScreensaverSystem` 夹紧与 `WindowI18n` 竞态保护**
  - **涉及文件**：[src/app.js](../../src/app.js)、[src/systems/NurtureSystem.js](../../src/systems/NurtureSystem.js)、[src/systems/ScreensaverSystem.js](../../src/systems/ScreensaverSystem.js)、[src/utils/windowI18n.js](../../src/utils/windowI18n.js)、[test/screensaverSystem.test.js](../../test/screensaverSystem.test.js)、[test/i18nFallback.test.js](../../test/i18nFallback.test.js)
  - **实现要点**：
    - [x] `src/app.js`：`onResetPositions` 与 `onWindowMigrated` 清理进行中的自发互动、覆盖层与 `pet.stateTimer = 0`（`onResetPositions` 同步收起激活中的久坐提醒）；对 `100ms–60000ms` 的非休眠帧卡顿将运动/动画模拟步长夹紧在 `<= 100ms`，且 `NurtureSystem` 打坐灵力恢复按 `Math.min(deltaMs, prevStateTimer)` 计算。
    - [x] `ScreensaverSystem.clampTargetToWalkArea`：校验 `Number.isFinite` 并按实际 `walkAreas` 与宠物视觉尺寸夹紧，移除不存在的 `stageGeometry.clampToWalkAreas` 分支。
    - [x] `WindowI18n.init()`：增加 `hasLiveLocaleUpdate` 标记防止初始慢速 `getLocale()` 覆盖已收到的 `onLocaleChange`，补 `.catch(() => {})`。
  - **验证命令**：`node --test test/screensaverSystem.test.js test/i18nFallback.test.js test/nurtureBalance.test.js`

### Checkpoint 2（Phase 2 完成门禁）
- [x] `npm test && npm run check:adrs && node --test test/docLinks.test.js` 全部通过。

---

## Phase 3：主进程服务、子窗口一致性与生命周期加固

- [x] **Task 3.1：`meetingDetector`、`activeWindowAwareness` 与 `activeWindowProvider` 跨平台稳健性**
  - **涉及文件**：[meetingDetector.js](../../meetingDetector.js)、[activeWindowAwareness.js](../../activeWindowAwareness.js)、[activeWindowProvider.js](../../activeWindowProvider.js)、[test/meetingDetector.test.js](../../test/meetingDetector.test.js)、[test/activeWindowAwareness.test.js](../../test/activeWindowAwareness.test.js)
  - **实现要点**：
    - [x] `meetingDetector.js`：`runExecFile` 补 `windowsHide: true`；修正 macOS Webex 进程匹配（规避 `pgrep -x` 19 字符上限）；macOS `lsof` 被超时终止时标记 `isUnknown: true`；`stop()` 后拦截在途 `sampleOnce()` 回调并防墙钟回拨负差值。
    - [x] `activeWindowAwareness.js`：`stop()` 后拦截在途 `sampleOnce()` 不再 emit `'disposed'`。
    - [x] `activeWindowProvider.js`：Windows 常驻 PowerShell 子进程首帧就绪前采用更宽松的冷启动超时（`15000ms`），收到首个有效响应后恢复常规 `5000ms` 超时。
  - **验证命令**：`node --test test/meetingDetector.test.js test/activeWindowAwareness.test.js`
  - [x] **【Windows 实机已验证 — W4】**：见文末验证清单 W4。

- [x] **Task 3.2：子窗口 `show: false`、`workArea` 初始边界夹紧、主窗关闭顺序与 `safeSend` 保护**
  - **涉及文件**：[src/main/windows/StatusWindow.js](../../src/main/windows/StatusWindow.js)、[src/main/windows/PomodoroWindow.js](../../src/main/windows/PomodoroWindow.js)、[src/main/windows/UpdateProgressWindow.js](../../src/main/windows/UpdateProgressWindow.js)、[src/main/windows/SettingsWindow.js](../../src/main/windows/SettingsWindow.js)、[src/main/windows/SkinSelectorWindow.js](../../src/main/windows/SkinSelectorWindow.js)、[src/main/windows/PetWindow.js](../../src/main/windows/PetWindow.js)、[src/main/DisplayService.js](../../src/main/DisplayService.js)、[src/main/TrayManager.js](../../src/main/TrayManager.js)、对应窗口单测
  - **实现要点**：
    - [x] `StatusWindow` 补 `show: false`；抽取共享的光标屏 `workArea` 居中与尺寸夹紧 helper，统一应用于 `StatusWindow`、`PomodoroWindow`、`SettingsWindow`、`SkinSelectorWindow` 与 `UpdateProgressWindow`（`UpdateProgressWindow` 移除 `parent: mainWindow` 并补 `show: false`）。
    - [x] `DisplayService.migrateWindowToDisplay()` 按 `id` 重新从 `screen.getAllDisplays()` 校验目标屏并在迁移后调用 `trayManager?.refreshTrayMenu?.()`。
    - [x] `PetWindow` `closed` 先置 `windowManager.mainWindow = null`，且先关 `settingsWindow` 再关 `skinSelectorWindow`；补齐各模块 `webContents.send()` 前的 `!win.webContents.isDestroyed()` 守卫。
  - **验证命令**：`node --test test/statusWindowRegression.test.js test/pomodoroWindow.test.js test/updateProgressWindow.behavior.test.js test/petWindow.test.js test/settingsWindow.test.js test/skinSelectorWindow.behavior.test.js`
  - [x] **【Windows 实机已验证 — W5】**：见文末验证清单 W5。

- [x] **Task 3.3：自启动状态实时同步、久坐提醒看门狗、`FinalSaveService` 闭包化与退出清理**
  - **涉及文件**：[src/main/services/AutoLaunchService.js](../../src/main/services/AutoLaunchService.js)、[breakReminderService.js](../../breakReminderService.js)、[src/main/services/BreakReminderController.js](../../src/main/services/BreakReminderController.js)、[src/main/services/FinalSaveService.js](../../src/main/services/FinalSaveService.js)、[src/main/AppLifecycle.js](../../src/main/AppLifecycle.js)、[src/main/TrayManager.js](../../src/main/TrayManager.js)、对应服务单测
  - **实现要点**：
    - [x] `AutoLaunchService.getAutoLaunchState()` 用实时 `loginItem` 状态计算并回写 `enabled`（解决系统设置批准或任务管理器禁用后设置界面状态滞后的问题）。
    - [x] `breakReminderService` 在 `onLockOrSuspend`/`onUnlockOrResume` 中复位 `reminderShown = false` 且 `deferTimer` 重试前复核系统空闲状态；`BreakReminderController` 增加 30s 安全超时与关闭开关时的租约释放。
    - [x] `FinalSaveService` 将 `allowClose`/`finalSaveInProgress` 改为每窗口闭包隔离，捕获 `targetWebContents`，监听 `closed`/`render-process-gone` 立即结算；`AppLifecycle` 在 `whenReady` 失败时调用 `app.quit()`，`before-quit` 补停 `BreakReminderController`/`WeatherSyncController` 并销毁托盘。
  - **验证命令**：`node --test test/autoLaunchService.test.js test/breakReminderService.test.js test/finalSaveService.behavior.test.js test/appLifecycle.behavior.test.js test/trayManager.test.js`
  - [x] **【Windows 实机已验证 — W6】**：见文末验证清单 W6。

- [x] **Task 3.4：`updateManager` 弹窗防重入/空返回复位、`SkinService` 容错与天气定时刷新防抖动命中缓存**
  - **涉及文件**：[updateManager.js](../../updateManager.js)、[src/main/services/SkinService.js](../../src/main/services/SkinService.js)、[weatherSyncService.js](../../weatherSyncService.js)、[src/main/services/WeatherSyncController.js](../../src/main/services/WeatherSyncController.js)、[src/systems/PomodoroSystem.js](../../src/systems/PomodoroSystem.js)、对应单测
  - **实现要点**：
    - [x] `updateManager.js`：弹窗显示期间互斥阻止托盘重复检查；`autoUpdater.checkForUpdates()` 返回 `null` 时复位 `checking: false` 并关闭进度窗。
    - [x] `SkinService.js`：`hasSkinAsset`/`resolvePomodoroAsset` 统一传入 `appPath` 并为 `resolvePomodoroAsset` 包裹 `try/catch`（防损坏 `manifest.json` 破坏托盘菜单构建），`report-skin-loaded` 防 `result === null`。
    - [x] `WeatherSyncController` 周期刷新显式强制绕过内存缓存，`weatherSyncService` 校验 `age >= 0 && age < ttlMs`；`PomodoroSystem.getSnapshot()` 已完成会话固定返回 `remainingMs: 0, progress: 1`，运行中钳制 `remainingMs <= durationMs`。
  - **验证命令**：`node --test test/updateManager.test.js test/skinService.test.js test/weatherSyncService.test.js test/weatherSyncController.behavior.test.js test/pomodoroSystem.test.js`

### Checkpoint 3（Phase 3 完成门禁）
- [x] `npm test && npm run check:adrs && node --test test/docLinks.test.js` 全部通过。

---

## Phase 4：子窗口可访问性、对比度与多语种布局验证

- [x] **Task 4.1：主按钮对比度提升、ARIA 语义修正、子窗异步防竞态与 `prefers-reduced-motion` 补齐**
  - **涉及文件**：[src/settings.css](../../src/settings.css)、[src/skin-selector.css](../../src/skin-selector.css)、[src/pomodoro.css](../../src/pomodoro.css)、[src/index.css](../../src/index.css)、[src/update-progress.css](../../src/update-progress.css)、[src/ui/WeatherParticleLayer.js](../../src/ui/WeatherParticleLayer.js)、[src/pomodoro.html](../../src/pomodoro.html)、[src/skin-selector.html](../../src/skin-selector.html)、[src/update-progress.html](../../src/update-progress.html)、[src/update-progress.js](../../src/update-progress.js)、[src/pomodoroWindow.js](../../src/pomodoroWindow.js)、[src/settingsWindow.js](../../src/settingsWindow.js)、对应单测
  - **实现要点**：
    - [x] 提升设置、选肤、静修 4 处主 CTA 按钮文字与背景对比度至 WCAG AA（`>= 4.5:1`）。
    - [x] 移除 `pomodoro.html` 与 `skin-selector.html` `<main>` 上的 `aria-live="polite"`；`update-progress` 在 `checking` 模式省略 `aria-valuenow` 并为进度条补充可访问标签。
    - [x] `index.css`、`update-progress.css` 补 `@media (prefers-reduced-motion: reduce)`，`WeatherParticleLayer` 在开启减少动态效果时短路跳过隐藏 DOM 构建；`pomodoroRippleExpand` 改为仅动画化 `transform` 与 `opacity`。
    - [x] `pomodoroWindow.js` 补齐启停/刷新的 `try/catch`、`isIpcFailure` 检查与 `showState()` 内 `hideTooltip()`；`settingsWindow.js` 引入 `snapshotVersion` 防止陈旧 `loadSnapshot()` 回写并消除启动双次拉取。
  - **验证命令**：`node --test test/reducedMotionCss.test.js test/subWindowCssRegression.test.js test/pomodoroWindow.test.js test/settingsWindowRenderer.behavior.test.js`

- [x] **Task 4.2：`SettingsWindow` 与 `PomodoroWindow` 三语（`zh`/`en`/`ja`）Electron 真实溢出测量与按需微调**
  - **涉及文件**：[test/e2e/settingsWindow.spec.js](../../test/e2e/settingsWindow.spec.js)、新增或扩展静修窗口三语溢出 E2E 用例、按实测结果必要时微调 [src/pomodoro.css](../../src/pomodoro.css) / [src/main/windows/PomodoroWindow.js](../../src/main/windows/PomodoroWindow.js)
  - **实现要点**：
    - [x] 在真实 Electron 中遍历 `zh`/`en`/`ja` 实测 `SettingsWindow` 三标签页及 `PomodoroWindow`（`setup`/`running`/`completed` 三态）是否存在裁切或非预期横向/纵向溢出，修复 `settingsWindow.spec.js` 未聚焦静默跳过断言，并仅在实测存在溢出时做最小样式/高度调整。
  - **验证命令**：本机执行对应 Playwright Electron E2E spec。
  - [x] **【Windows 实机已验证 — W7】**：见文末验证清单 W7（Windows 实机 `settingsWindow.spec.js` 6/6、`skinSelector.spec.js` 12/12、`pomodoroWindow.spec.js` 3/3 通过）。

### Checkpoint 4（Phase 4 完成门禁）
- [x] `npm test && npm run check:adrs && node --test test/docLinks.test.js` 全部通过。

---

## Phase 5：测试盲区补齐、CI/脚本加固与 P3 卫生收口

- [x] **Task 5.1：补齐 `DisplayService` 与 `afterPack` 行为单测、修复 E2E 恒真断言与测试残留文件**
  - **涉及文件**：新增 `test/displayService.behavior.test.js`、[test/macosPackaging.test.js](../../test/macosPackaging.test.js)、[src/app.js](../../src/app.js)、[test/e2e/breakReminder.spec.js](../../test/e2e/breakReminder.spec.js)、[test/skinAssetPipeline.test.js](../../test/skinAssetPipeline.test.js)、[test/protectedAssetsBuild.test.js](../../test/protectedAssetsBuild.test.js)
  - **实现要点**：
    - [x] 新增 `test/displayService.behavior.test.js` 覆盖虚拟桌面锁定、macOS 跨屏迁移、拖拽轮询生命周期与 IPC sender 鉴权。
    - [x] 在 `test/macosPackaging.test.js` 用临时 `.app` 目录 + mock `spawnSync` 实调 `rewriteMacExecutableName`。
    - [x] `__DEBUG_BREAK_REMINDER` 暴露只读 `isActive()`，将 `breakReminder.spec.js` 的 `._isActive?.() ?? true` 恒真断言改为真实状态断言。
    - [x] `skinAssetPipeline.test.js` 改用不写仓库 `.pyc` 的语法校验（消除 `tools/__pycache__` 工作区污染）；`protectedAssetsBuild.test.js` 在 `t.after()` 清理临时目录。
  - **验证命令**：`npm test`（确认运行后 `tools/__pycache__` 不再生成）

- [x] **Task 5.2：CI 工作流凭据隔离与 `push.sh` / `push.ps1` 分支保护（`[skip-cp]`）**
  - **涉及文件**：[.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml)、[.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml)、[push.sh](../../push.sh)、[push.ps1](../../push.ps1)、[test/buildInstallerWorkflow.test.js](../../test/buildInstallerWorkflow.test.js)、[test/pushScript.test.js](../../test/pushScript.test.js)、[docs/git-workflow.md](../git-workflow.md)
  - **实现要点**：
    - [x] `build-installer.yml` 顶层权限改为 `contents: read`、按 Job 最小化授权，构建作业 checkout 设置 `persist-credentials: false`，移除无效的自动源码包删除死步骤、补齐 `gh release upload` 的 `--repo`，并去掉与 `npm test` 重复的 `npm run test:integration` 调用（同步 `release-preflight.yml`）。
    - [x] `push.sh` 与 `push.ps1` 入口处校验当前分支必须为 `main`；锚定 `CHANGELOG.md` 修改状态检查；`push.ps1` 使用 `$commitMessage | git commit -F -` 传递提交信息。
  - **验证命令**：`node --test test/buildInstallerWorkflow.test.js test/releasePreflightWorkflow.test.js test/pushScript.test.js`
  - [x] **【Windows / CI 已验证 — W8】**：Windows 本机 `node --test test/pushScript.test.js` 已通过（4/4 `push.ps1` 用例通过），其余见文末验证清单 W8。

- [x] **Task 5.3a：P3 运行时与打包防御收口**
  - **涉及文件**：[src/main/services/PresentationGuard.js](../../src/main/services/PresentationGuard.js)、[src/main/services/StorageIpc.js](../../src/main/services/StorageIpc.js)、[weatherSyncService.js](../../weatherSyncService.js)、[package.json](../../package.json)、[scripts/verify-package-contents.js](../../scripts/verify-package-contents.js)、[scripts/protect-assets.js](../../scripts/protect-assets.js)、[build/installer.nsh](../../build/installer.nsh)、对应单测
  - **实现要点**：
    - [x] `PresentationGuard` Windows `DEFAULT_MAX_CACHE_AGE_MS` 放宽至 `4000ms`；`weatherSyncService.normalizeSettings()` 增加 `refreshIntervalMinutes <= 1440` 上界、非数字回退默认 `60` 及 `lat`/`lon` 合法范围校验；`StorageIpc` 收窄 `save-data` 可写白名单（同步调整依赖旧写入口的测试）。
    - [x] `package.json` `build.files` 与 `verify-package-contents.js` 补齐深层皮肤资源、`*.png` 皮肤源图、`*.log`、`claude.md`、`playwright.config.js` 排除及 `protected-assets/manifest.json` 正向存在性校验；`protect-assets.js` 增加 `VALID_ASSET_ID` 与输出 `.dat` 重名冲突校验；删除 `build/installer.nsh` 被覆盖失效的顶层 `RequestExecutionLevel admin` 并对齐注释。
  - **验证命令**：`npm test`
  - [x] **【Windows 实机已验证 — W9】**：见文末验证清单 W9（`protect:assets` → `electron-builder --win --dir` → `verify:package` 通过）。

- [x] **Task 5.3b：P3 死代码清理与文档同步**
  - **涉及文件**：[src/main/services/ScreensaverController.js](../../src/main/services/ScreensaverController.js)、[src/main/services/SkinService.js](../../src/main/services/SkinService.js)、[src/main/windows/SkinSelectorWindow.js](../../src/main/windows/SkinSelectorWindow.js)、[src/app.js](../../src/app.js)、[src/index.html](../../src/index.html)、[src/data/dialogues.js](../../src/data/dialogues.js)、[docs/structure.md](../structure.md)、[docs/security_best_practices_report.md](../security_best_practices_report.md)
  - **实现要点**：
    - [x] 清理 `ScreensaverController` 不可达的 `exiting` 分支、`SkinService` + `SkinSelectorWindow` 未使用的 `skinSelectorSelectionInProgress`、`src/app.js` 未门控的 `window.debugTriggerWeather` 与未使用的 `getWalkAreaForPoint`、`src/index.html` 多余加载的 `stat-bar.css`；同步 `src/data/dialogues.js` 中文兜底词条。
    - [x] 更正 [docs/structure.md](../structure.md) 第 677 行新增皮肤登记说明（指向 `SkinService.js` + `src/data/i18n.js` + `npm run protect:assets`）及 [docs/security_best_practices_report.md](../security_best_practices_report.md) 偏移行号与 SBP-002 状态。
  - **验证命令**：`npm test && npm run check:adrs && node --test test/docLinks.test.js`

---

## Phase 6：推送前复审跟进（审核 `678ea86..8146a9e` 后发现的问题）

- [x] **Task 6.1：macOS Webex 进程匹配回到 `pgrep -x`**（修正 `1aed0ba`）：`pgrep -f` 用 POSIX 正则，`(?:`、`\s` 让 `pgrep` 退出码 2 并被当作“进程不存在”；macOS `pgrep -x` 可以匹配 `Cisco Webex Meetings`。验证：`node --test test/meetingDetector.test.js`（新增用真实 `pgrep` 校验参数的 macOS 用例）。
- [x] **Task 6.2：`push.ps1` 以 UTF-8 传递提交信息、`pushScript` 测试不再打开编辑器、release skill 去掉已删除的 `test:integration` 步骤**（修正 `dc1dab5`，`[skip-cp]`）。
- [x] **Task 6.3：跨屏迁移与重置位置保留互动冷却，迁移时收起久坐提醒，并补 `src/app.js` 行为测试**（修正 `4181220`）。
- [x] **Task 6.4：状态面板按内容 resize 后重新夹紧到当前工作区**（修正 `fad6798`）。
- [x] **Task 6.5：更新进度窗补齐 macOS 空间可见性与聚焦，页面加载完成前不显示**（修正 `fad6798`）。
- [x] **Task 6.6：Windows 任务管理器禁用自启动后，启动时不再改回启用**（修正 `dcacc2c`）。
- [x] **Task 6.7：轻点忙碌中的宠物显示气泡但不打断动作，补轻点后恢复鼠标穿透的测试**（修正 `f9209f3`）。
- [x] **Task 6.8：补测试缺口**：`FinalSaveService` 关闭即结算用假定时器、主进程 `windowScaleFactor` 传递、`canShowAmbientBubble()` 接线。
- [x] **Task 6.9：文档对齐**：CHANGELOG 分类、ADR-014/019/022/025/030/031/038/044、`docs/structure.md`、`AGENTS.md`、安全报告行号、`OfflineReturnSystem` 过期注释。
- [x] **Task 6.10：清理死代码**：`SpriteView._collectPetResources()`、`WeatherParticleLayer` 未读取的 `isInteracting`、测试里残留的 `setSkinSelectorSelectionInProgress` mock。
- [x] **Task 6.11：在本地 worktree 把通用提交手动移植到 `cp/crowley-aziraphale`**（自动同步会在 `404bf83` 的代码冲突处停止；不推送，等确认）。

---

## Windows 实机与 CI 验证清单（集中记录）

切换至 Windows 机器或触发 GitHub Actions 时，按本表逐项验证并回填勾选：

| 编号 | 关联任务 | 所需环境 | 实机验证步骤与预期结果 |
|---|---|---|---|
| **W1** | Task 1.1 | Windows 11 实机（含 Modern Standby） | `npm run dev` 启动桌宠并打开状态面板记录当前四维数值；让电脑进入睡眠 ≥6 分钟后唤醒。预期：饱腹/灵力/心境只按睡眠时长结算 **1 次**（无双倍扣减），隔夜（≥2 小时）唤醒时回归气泡正常弹出 1 组。 |
| **W2** | Task 1.3 | Windows 11 已解锁桌面 | 右键让宠物进入「打坐」或「休息」，在其身上左键**原地轻点**一次：确认动作不中断且宠物回了一句话；再按住拖动 >4px 到记事本上方松手，**鼠标不动**立即单击/右键宠物：确认触发对话/菜单且点击未穿透到下层记事本，移出鼠标后桌面恢复可点。 |
| **W3** | Task 1.4 | Windows 11 混合 DPI 双屏（如 150% 主屏 + 100% 副屏） | ① 将宠物拖至副屏底边附近右键：确认菜单紧贴宠物右上方展开，无悬空、无遮挡宠物、无越界裁切；② 在副屏打开非最大化记事本（含贴近副屏右边缘位置），打开 DevTools 查看 `window.__DEBUG_SCREEN()` 并观察宠物跳上记事本标题栏上沿位置准确、控制台无 `TypeError`。 |
| **W4** | Task 3.1 | Windows 11 打包版（`dist\win-unpacked\七九爱宠.exe`） | ① 开启「会议自动隐藏」静置观察 1–2 分钟：确认每 5s 轮询期间桌面与任务栏**绝无命令行黑框闪现**，开启/退出 Teams 或 Zoom 通话能正常自动隐藏与恢复；② 重启电脑或高负载下启动应用，确认窗口感知 PowerShell 常驻进程冷启动一次成功、无反复超时重启。 |
| **W5** | Task 3.2 | Windows 11 双屏 + 小分辨率/高缩放 + 全屏 RDP | ① 在 175%/200% 高缩放屏打开状态面板与静修窗口，确认标题栏、关闭按钮和面板底部都完整落在工作区内（状态面板首帧按内容 resize 后底部不压到任务栏下）；② 双屏下触发「检查更新」，确认进度窗居中在鼠标所在屏幕而非横跨双屏接缝、打开时没有白屏闪烁、长时间下载时不被其他窗口盖住且任务栏没有单独按钮；③ 全屏 `mstsc` 远程桌面下从副屏托盘唤起状态/设置/静修窗口再退出应用，确认无闪退、无误隐藏、退出无焦点闪烁。 |
| **W6** | Task 3.3 | Windows 11 打包版 | ① 在统一设置页开启「开机自启动」，打开 Windows 任务管理器「启动应用」将其改为禁用，再重新打开统一设置页：确认自启动开关实时显示为关闭；退出并重新启动应用后，确认任务管理器里该项仍为禁用、设置页仍显示关闭；② 正常从托盘退出应用，确认系统托盘区图标立即消失、无残留幽灵图标。 |
| **W7** | Task 4.2 | Windows 11 实机（Electron + Playwright） | 运行 `npx playwright test settingsWindow.spec.js skinSelector.spec.js pomodoroWindow.spec.js`，确认在 Windows DirectWrite 字体渲染下 `zh` / `en` / `ja` 均无滚动溢出或按钮裁切。 |
| **W8** | Task 5.2 | Windows PowerShell + GitHub Actions | ① Windows 本机运行 `node --test test/pushScript.test.js`，确认原在 macOS 跳过的 `push.ps1` 解析、非 `main` 分支拦截与双引号提交信息用例全部通过；② 下次触发 `Release Preflight` 与 `Build Installers` 工作流时确认权限与上传步骤正常通过。 |
| **W9** | Task 5.3a | Windows 11 打包环境 | 执行 `npm run protect:assets` → `npx electron-builder --win --dir --config.win.signAndEditExecutable=false` → `npm run verify:package`，确认 `app.asar` 通过禁止项与 `protected-assets/manifest.json` 正向完整性检查。 |

---

## 复核后明确不采纳 / 暂不改动的事项（防回归备忘）

1. **`ScreensaverController.stopSession()` 同步释放租约**：符合 [ADR-044](../decisions/ADR-044-cp-screensaver-session.md) 第 6 节设计契约及 [test/screensaverController.test.js](../../test/screensaverController.test.js) 锁定断言，**严禁改为等待渲染层 `screensaver-finished` 后才释放租约**（Task 5.3b 仅清理不可达的 `exiting` 死分支）。
2. **`DisplayService.sendScreenInfo()` 的 `windowScaleFactor` 取值方式**：符合 [ADR-022](../decisions/ADR-022-multi-display-support-boundary.md) 第 5 条约定；在 Windows 非对称混合 DPI 实机通过 `window.__DEBUG_SCREEN()` 发现 `devicePixelRatio !== windowScaleFactor` 的实证前，**禁止盲目改为 `screen.getDisplayMatching(bounds)`**。
3. **`build/installer.nsh` 管理员提权**：不将 `RequestExecutionLevel admin` 移入宏强制提权，以保留当前单用户免管理员安装与 `electron-updater` 静默更新兼容性（Task 5.3a 仅移除被覆盖的无效顶层行并更新注释）。
4. **`protectedAssetLoader.js` 的 `manifestNotFound` 粘滞负缓存**：保留既有单测锁定的设计约定，仅在 Task 3.4 统一 `SkinService` 的 `appPath` 传参并补 `resolvePomodoroAsset` `try/catch`。
