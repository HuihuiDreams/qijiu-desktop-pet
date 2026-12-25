# 2026-12-24 全仓库代码审核分阶段修复计划（复核精简版）

> **状态**：In Progress — 待跨平台实机与打包验证闭环（Phase 0–3 共 11 个代码任务与 Checkpoint 1–2 已全部完成，余 M1–M3、W1–W4 实机/打包验证项待勾选后归档）
> **基线**：`main` @ `e9ec40e`（v0.12.2，Electron `^45.8.2`，Node `v22.22.3`；基线 `npm test` 1518 pass / 0 fail / 3 skipped）
> **范围**：仅纳入经 ADR、现有单测、Windows 实机性能基线及 `origin/cp/crowley-aziraphale` 分叉比对验证后确凿成立的高价值缺陷与加固项；已识别的反向修复陷阱与误报统一列于文末防回归备忘，执行期严禁触碰。

---

## 执行与 CP 同步防冲突铁律

1. **遵循 [AGENTS.md](../../AGENTS.md)**：每次只推进 **1 个 Task**，优先编写行为测试（mocks / fake timers / `FakeBrowserWindow`，禁用脆弱源码正则断言，静态安全/清单断言除外），实跑聚焦单测 + `npm test` + `npm run check:adrs` + `node --test test/docLinks.test.js`，同步勾选本计划 `- [x]`、更新 [CHANGELOG.md](../../CHANGELOG.md) / [docs/structure.md](../structure.md) / 相关 ADR，再做原子提交。
2. **CP 分支同步隔离（已核对 `git diff origin/cp/crowley-aziraphale HEAD`）**：
   - 本计划已登记于 [scripts/sync-to-cp.js](../../scripts/sync-to-cp.js) 的 `MAIN_ONLY_WORKING_DOC_FILES`（[ADR-049](../decisions/ADR-049-main-to-cp-auto-sync.md)）。
   - 通用提交严禁混入已在 `cp/crowley-aziraphale` 强分叉的文件或上下文行：[updateManager.js](../../updateManager.js) 第 599 行（仓库 URL）与第 609 行（`go-v` tag 正则）、[src/pomodoroWindow.js](../../src/pomodoroWindow.js)（好兆头为 `playAntiqueShopBellChime`）、[src/statusWindow.js](../../src/statusWindow.js)（265 行 tooltip 分叉）、[src/index.html](../../src/index.html) 第 9–10 行（紧邻 `<title>` 分叉）、`.github/workflows/*` 及 `src/assets/default/*`。触及上述分叉区的任务均已单独拆分并标记 `[skip-cp]`。

---

## Phase 0：计划基线与 CP 同步隔离（`[skip-cp]`）

- [x] **Task 0.1：创建修复计划并登记为主分支专属工作文档**
  - **涉及文件**：`docs/plan/code-review-remediation-2026-12-24-plan.md`、[scripts/sync-to-cp.js](../../scripts/sync-to-cp.js)、[test/syncToCp.test.js](../../test/syncToCp.test.js)、[CHANGELOG.md](../../CHANGELOG.md)
  - **验证命令**：`node --test test/syncToCp.test.js test/docLinks.test.js && npm run check:adrs`

---

## Phase 1：跨平台高优边界与输入穿透可靠性（4 个通用原子 Task，可自动同步 CP）

- [x] **Task 1.1：修复 macOS 混合 DPI 多屏行走区域与 Dock 平台越界泄漏**
  - **涉及文件**：[src/main/DisplayService.js](../../src/main/DisplayService.js)、`test/displayService.behavior.test.js`
  - **实现要点**：`process.platform === 'darwin'` 时仅向 `getWalkAreasRelativeToBounds` 与 `getTaskbarPlatformsRelativeToBounds` 传入当前屏幕 `[currentPetDisplay || windowDisplay].filter(Boolean)`，移除缩放后的包围盒事后过滤；补充 2× Retina 主屏 + 1× 外接副屏双向迁移行为单测。
  - **验证命令**：`node --test test/displayService.behavior.test.js test/displayBounds.test.js`
  - [ ] **【macOS 实机待验证 — M1】**：见文末验证清单 M1。

- [x] **Task 1.2：主渲染进程崩溃（`render-process-gone`）时立即恢复桌面点击穿透并停止 macOS 拖拽轮询**
  - **涉及文件**：[src/main/windows/PetWindow.js](../../src/main/windows/PetWindow.js)、`test/petWindow.test.js`、`test/displayService.behavior.test.js`
  - **实现要点**：在 `PetWindow.createWindow()` 监听 `windowManager.mainWindow.webContents.on('render-process-gone', ...)`，立即恢复 `setPetWindowMousePassthrough(true, { forward: true })` 并调用 `DisplayService.stopDragPoll()`，防止渲染进程崩溃后全屏 `screen-saver` 透明窗永久吞掉桌面鼠标输入；补充行为单测。
  - **验证命令**：`node --test test/petWindow.test.js test/mainMousePassthrough.test.js test/displayService.behavior.test.js`

- [x] **Task 1.3：`ContextMenu` 互动期直通「查看状态」及跨宠 100ms 穿透恢复防竞态与 `mousemove` 续期节流**
  - **涉及文件**：[src/ui/ContextMenu.js](../../src/ui/ContextMenu.js)、[src/pet/PetRenderer.js](../../src/pet/PetRenderer.js)、`test/contextMenuBehavior.test.js`、`test/petRenderer.test.js`
  - **实现要点**：
    - `ContextMenu.handleAction()` 仅在 `pet.state === 'interacting' && NURTURE_ACTIONS.has(action)` 时将动作排入 `pet.queuedAction`，使忙碌期仍保持启用的 `status` 立即打开/切换状态面板（仅改第 334–341 行通用区，避开第 218–320 行 CP 分叉区）。
    - `PetRenderer` 在实例级维护活跃/待定拖拽宠物集合，在 `restoreMousePassthroughIfIdle` 与 `mouseleave` 恢复穿透前检查 `!this._hasActiveDrag()` 与 `!document.querySelector?.('.pet:hover')`，消除松开宠物 A 后 100ms 内操作宠物 B 时的穿透闪断。
    - 将 `PetRenderer` 拖拽期与 `ContextMenu` 悬停期的 `mousemove` `setIgnoreMouseEvents(false, { leaseMs })` 租约续期分别节流至 ~200ms 与 ~2000ms（`activateDrag` / `show` / `mouseenter` 时立即发送并重置时间戳）。
  - **验证命令**：`node --test test/contextMenuBehavior.test.js test/petRenderer.test.js`

- [x] **Task 1.4：窗口感知采样时间戳修正、在途并发复用/休眠隔离与空桌面守卫精确放行**
  - **涉及文件**：[activeWindowProvider.js](../../activeWindowProvider.js)、[activeWindowAwareness.js](../../activeWindowAwareness.js)、[src/main/services/WindowAwarenessService.js](../../src/main/services/WindowAwarenessService.js)、[src/main/services/PresentationGuard.js](../../src/main/services/PresentationGuard.js)、[src/main/windows/PetWindow.js](../../src/main/windows/PetWindow.js)、`test/activeWindowProvider.test.js`、`test/activeWindowAwareness.test.js`、`test/windowAwarenessService.test.js`、`test/presentationGuard.test.js`、`test/petWindow.test.js`
  - **实现要点**：
    - `activeWindowProvider.js` 在收到 stdout / `rl.on('line')` 响应时才生成 `Date.now()` 作为 `sampledAt`，消除 Windows PowerShell 冷启动（最长 15s）或高负载下鲜活样本因携带调用前时间戳一返回即被判 `stale_cache` 的问题。
    - `activeWindowAwareness.sampleOnce()` 复用在途 `inFlightSample` Promise（避免启动期 `get-active-window-info` 拿到 `null`），`stop()` 无条件调用 `provider.dispose?.()`；`WindowAwarenessService` 在 `isSuspended === true` 时拒绝由 `get-active-window-info` 重启采样器。
    - 在 `activeWindowProvider.js` 将 `GetForegroundWindow() == 0` 非全屏 RDP 回退的 `reason` 区分标记为 `'null-foreground'`（`PetWindow.js` 释放全屏 RDP 抑制同时兼容 `'no-active-window' | 'ignored-window' | 'null-foreground'`），而 `$fgHandle != 0` 遍历完 Z-order 无第三方窗口保持 `'no-active-window'` / `'ignored-window'`；`PresentationGuard` 仅对 `'no-active-window'`（确凿空桌面）与 `'ignored-window'`（仅聚焦桌宠）在通过 `maxCacheAgeMs` 新鲜度校验后放行，对 `'null-foreground'` 及无 `reason` 的无效状态继续严守 `unknown-state` fail-closed（遵循 [ADR-044](../decisions/ADR-044-cp-screensaver-session.md)）。
  - **验证命令**：`node --test test/activeWindowProvider.test.js test/activeWindowAwareness.test.js test/windowAwarenessService.test.js test/presentationGuard.test.js test/presentationGuardWiring.test.js test/petWindow.test.js`
  - [ ] **【Windows 实机待验证 — W1】**：见文末验证清单 W1。

### Checkpoint 1
- [x] `npm test && npm run check:adrs && node --test test/docLinks.test.js` 全部通过。

---

## Phase 2：主进程服务、更新器与渲染状态机稳健性（5 个原子 Task，严控 CP 分叉边界）

- [x] **Task 2.1：`updateManager.js` 错误分类防 `:404:` 堆栈误判、macOS 代理/日志对齐与下载分片托盘去重**
  - **涉及文件**：[updateManager.js](../../updateManager.js)、`test/updateManager.test.js`
  - **实现要点**：
    - `collectErrorSignals` 分离 `messages` 与 `stacks`，`isNotFoundError` 仅匹配 `statuses` 与 `messages`（杜绝堆栈行号 `:404:` 被误判为 HTTP 404 并在检查期静默报“已是最新”）。
    - macOS 分支同步初始化 `log = getLog()`（`logError` 兜底 `console.error`），`shell?.openExternal?.(...)` 链入 `Promise.resolve(...).catch(logError)`；在上方辅助函数中优先使用 `electron.net?.fetch`（回退 `globalThis.fetch`）并统一附加 `Accept: 'application/vnd.github+json'` 与 `'User-Agent'` 请求头（**严禁改动第 599 行仓库 URL 字面量与第 609 行 `tag_name.replace` 上下文，避免触发 CP 分支挑拣冲突**；仅在 `getUpdateVersion` / `isNewerVersion` 入口确保非字符串防御）。
    - `download-progress` 仅在 `state.checking || !state.downloading || state.error !== null` 时调用 `setState`，避免下载期间按分片高频重建原生托盘菜单。
  - **验证命令**：`node --test test/updateManager.test.js`
  - [ ] **【Windows/macOS 实机待验证 — W2 / M2】**：见文末验证清单 W2 / M2。

- [x] **Task 2.2：天气离线内存缓存 TTL 过期、Electron `net` 中途断开快失败与会议检测重载/macOS 探测加固**
  - **涉及文件**：[src/main/services/WeatherSyncController.js](../../src/main/services/WeatherSyncController.js)、[weatherSyncService.js](../../weatherSyncService.js)、[src/main/services/MeetingDetectorController.js](../../src/main/services/MeetingDetectorController.js)、[meetingDetector.js](../../meetingDetector.js)、`test/weatherSyncController.behavior.test.js`、`test/weatherSyncService.test.js`、`test/mainMeetingDetector.test.js`、`test/meetingDetector.test.js`
  - **实现要点**：
    - `WeatherSyncController` 在运行期重试中同步校验内存 `cachedPayload` 的 `WEATHER_SYNC_LAST_PAYLOAD_TTL_MS`（2 小时），过期后清空并允许下发 `fallback`；`weatherSyncService.requestJsonWithElectronNet` 监听 `res.on('aborted')` 立即 reject。
    - `MeetingDetectorController.startMeetingDetector()` 在检测器已运行时幂等返回，防止主窗重载重置 `isInMeeting` 导致 `meetingHidden` 永久卡死；`meetingDetector.js` 在 macOS 将 `error?.code !== 1`（含退出码 `> 1`、`ENOENT`、`killed`/`signal`）统一标记为 `isUnknown: true`（**保持 `pgrep -x <processName>` 现有参数格式不变**，仅在 `test/meetingDetector.test.js` 为模拟“进程不存在”的 stub Error 补 `code: 1`）。
  - **验证命令**：`node --test test/weatherSyncController.behavior.test.js test/weatherSyncService.test.js test/mainMeetingDetector.test.js test/meetingDetector.test.js`

- [x] **Task 2.3：`app.js` 启动显隐 IPC 缓冲、久坐/暂停期天气粒子清理与屏保/提醒 `stateTimer` 接管清理**
  - **涉及文件**：[src/app.js](../../src/app.js)、[src/systems/ScreensaverSystem.js](../../src/systems/ScreensaverSystem.js)、[src/ui/BreakReminderPresenter.js](../../src/ui/BreakReminderPresenter.js)、`test/petVisibilityRendererIntegration.test.js`、`test/screensaverSystem.test.js`、`test/breakReminderPresenter.test.js`、`test/timeWeatherRendererIntegration.test.js`
  - **实现要点**：
    - 在 `src/app.js` `main()` 顶部缓冲 `onTogglePetVisibility` 实时推送（若实时推送已到达，不让晚返回的初始 `getPetVisibilityState()` 旧快照倒覆写）。
    - 久坐提醒激活或暂停期间清理/同步 `weatherParticleLayer`（消除久坐提醒瞬移双宠后天气粒子云悬空留在原处 20s 的问题及 `visible: !isPaused` 死条件）。
    - `ScreensaverSystem` 与 `BreakReminderPresenter` 接管宠物时清零 `pet.stateTimer = 0`，防止打坐/休息残留计时在 `runningBack` 或提醒结束后把行走状态强切回 `'idle'`。
  - **验证命令**：`node --test test/petVisibilityRendererIntegration.test.js test/screensaverSystem.test.js test/breakReminderPresenter.test.js test/timeWeatherRendererIntegration.test.js`

- [x] **Task 2.4：换肤异步确认闭环、`WindowAwarenessSystem` 严格数值校验、番茄钟单次快照与状态窗隐藏重开工作区夹紧**
  - **涉及文件**：[src/systems/SkinSwitchController.js](../../src/systems/SkinSwitchController.js)、[src/systems/WindowAwarenessSystem.js](../../src/systems/WindowAwarenessSystem.js)、[src/main/services/PomodoroService.js](../../src/main/services/PomodoroService.js)、[src/main/windows/StatusWindow.js](../../src/main/windows/StatusWindow.js)、`test/skinSwitchController.test.js`、`test/windowAwarenessSystem.test.js`、`test/pomodoroService.test.js`、`test/statusWindowBounds.test.js`
  - **实现要点**：
    - `SkinSwitchController` 对 `this.electronAPI.setCurrentSkin(nextSkinId)` 增加 `await`（若返回 `STALE_REQUEST` 则跳过 `saveCurrentState()`），并在本地 `availableSkinIds` 未命中目标皮肤时先尝试一次 `refreshAvailableSkins()`，仍未命中且处于预览请求时按原 `currentSkinId` 上报失败而非误报 `'default'` 成功。
    - `WindowAwarenessSystem` 对 `x`/`y`/`sampledAt` 改用 `typeof v === 'number' && Number.isFinite(v)`（消除 `Number(null) -> 0` 强转导致立即过期），`start()` 开头先调用 `this.stop()` 防重复订阅泄漏。
    - `PomodoroService.startPomodoroTicker()` 将单次计算的 `snapshot` 传入 `sendPomodoroState(snapshot)`；`StatusWindow.openStatusWindow()` 复用已隐藏窗口前将 bounds 夹紧至当前有效显示器 `workArea`。
  - **验证命令**：`node --test test/skinSwitchController.test.js test/windowAwarenessSystem.test.js test/pomodoroService.test.js test/statusWindowBounds.test.js`
  - [ ] **【Windows/macOS 实机待验证 — W3】**：见文末验证清单 W3。

- [x] **Task 2.5：CP 分叉子窗口渲染脚本独立修复（`statusWindow.js` 破图防死循环 + `pomodoroWindow.js` 颂钵定时器清理，`[skip-cp]`）**
  - **涉及文件**：[src/statusWindow.js](../../src/statusWindow.js)、[src/pomodoroWindow.js](../../src/pomodoroWindow.js)、`test/statusWindowRegression.test.js`、`test/pomodoroWindow.test.js`
  - **实现要点**：
    - `src/statusWindow.js` 在宠物块记录 `dataset.imageSrc = pet.image || ''` 并以此判定 `structureMatches`，消除 `icon.onerror` 移除 `<img>` 后每秒全量重建 DOM 与重发 `resizeStatusWindow` 的死循环。
    - `src/pomodoroWindow.js` 追踪 220ms `ceremonyChimeTimer`，在重新排程、状态离开 `completed` 或 `pagehide` 时取消定时器，并在回调内校验 `currentState.status === 'completed'`。
    - 因两文件在 `cp/crowley-aziraphale` 均存在大段定制分叉，本任务独立提交并标记 `[skip-cp]`（必要时可按需向好兆头分支做等价手工同步）。
  - **验证命令**：`node --test test/statusWindowRegression.test.js test/pomodoroWindow.test.js`

### Checkpoint 2
- [x] `npm test && npm run check:adrs && node --test test/docLinks.test.js && npm run qa:electron:smoke` 全部通过。

---

## Phase 3：安全纵深、CI 预检路径与冗余旧帧清理（2 个原子 Task）

- [x] **Task 3.1：同步权限检查拦截、IPC 参数边界加固、权限矩阵测试补登与受保护资产零拷贝响应**
  - **涉及文件**：[src/main/AppLifecycle.js](../../src/main/AppLifecycle.js)、[ipcContracts.js](../../ipcContracts.js)、[protectedAssetProtocol.js](../../protectedAssetProtocol.js)、`test/appLifecycle.behavior.test.js`、`test/ipcContracts.test.js`、`test/ipcPermissionMatrix.test.js`、`test/protectedAssetProtocol.test.js`
  - **实现要点**：
    - `AppLifecycle.initPlatformSecurity()` 补充 `session.defaultSession?.setPermissionCheckHandler?.(() => false)`（保持既有初始化顺序不变）。
    - `ipcContracts.js` 的 `normalizePomodoroMinutes`（先 `Math.floor` 再判 `> 0`，拒绝布尔值）与 `normalizeMousePassthroughRequest`（`leaseMs` 拒绝布尔值）收紧边界。
    - `test/ipcPermissionMatrix.test.js` 补登已实现发件人校验的 `set-ignore-mouse-events`、`screensaver-ready`、`screensaver-finished`。
    - `protectedAssetProtocol.createAssetResponse` 改用零拷贝视图 `new Uint8Array(asset.data.buffer, asset.data.byteOffset, asset.data.byteLength)`（仅改第 27–35 行无分叉区）。
  - **验证命令**：`node --test test/appLifecycle.behavior.test.js test/ipcContracts.test.js test/ipcPermissionMatrix.test.js test/protectedAssetProtocol.test.js`

- [x] **Task 3.2：主窗 CSP 收紧、CI `release-preflight.yml` 根目录 `.js` 监听、默认皮肤冗余旧帧清理与文档归档（`[skip-cp]`）**
  - **涉及文件**：[src/index.html](../../src/index.html)、[.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml)、`src/assets/default/shenjiu/walk01.webp`–`walk04.webp`、`src/assets/default/yueqi/walk01.webp`–`walk04.webp`、`protected-assets/*`、`test/cspHardening.test.js`、`test/releasePreflightWorkflow.test.js`、`test/protectedAssetsBuild.test.js`、[docs/security_best_practices_report.md](../security_best_practices_report.md)、[docs/structure.md](../structure.md)、本计划归档与 [scripts/sync-to-cp.js](../../scripts/sync-to-cp.js) / [test/syncToCp.test.js](../../test/syncToCp.test.js)
  - **实现要点**：
    - `src/index.html` 第 9 行 CSP 将 `style-src 'self' 'unsafe-inline'` 收紧为 `style-src 'self'`（因紧邻第 10 行 `<title>` 分叉，归入本 `[skip-cp]` 提交），并通过 `qa:electron:smoke` / `test:e2e:ci` 实测确认零 CSP 报错。
    - `.github/workflows/release-preflight.yml` 的 `pull_request.paths` 用 `'*.js'` 覆盖根目录全部 16 个核心模块与子窗口 preload，同步补充 `test/releasePreflightWorkflow.test.js` 断言。
    - 删除 `src/assets/default/{shenjiu,yueqi}/walk01.webp`–`walk04.webp` 8 个无任何生产引用的旧无方向行走帧（约 359 KB），将 `test/protectedAssetsBuild.test.js` 路径样例更新为 `walk_left01.webp` 并重跑 `npm run protect:assets`。
    - 更新 `docs/security_best_practices_report.md`（Electron 版本号 `^45.8.2` 及 `SBP-003` 状态）与 `docs/structure.md`「最后更新」日期；待实机验证项闭环后将本计划归档至 `docs/archive/code-review-remediation-2026-12-24-plan.md` 并补登 `MAIN_ONLY_WORKING_DOC_FILES` 归档路径。
  - **验证命令**：`npm run protect:assets && npm test && npm run check:adrs && node --test test/docLinks.test.js && npm run sync:cp -- --dry-run`
  - [ ] **【E2E 实测待验证 — M3】**：macOS `npm run qa:electron:smoke` 与 `npm run test:e2e:ci` 已于 `8b973af` 通过；待补 Windows E2E 及动画/粒子/气泡/右键菜单 CSP 人工复核后勾选（见文末验证清单 M3）。
  - [ ] **【打包验证待验证 — W4】**：见文末验证清单 W4。

---

## 跨平台实机验证清单

| 编号 | 关联任务 | 所需环境 | 实机验证步骤与预期结果 |
|---|---|---|---|
| **M1** | Task 1.1 | macOS Retina 主屏 + 1× 外接屏 | 将桌宠在主屏与外接副屏之间双向切换，检查 `window.__DEBUG_SCREEN()`：确认副屏不含主屏幽灵行走区与 Dock 平台，桌宠不会走出可视边缘或异常放大 2×。 |
| **M2** | Task 2.1 | macOS 打包版 / 系统代理环境 | 触发托盘「检查更新」，确认经 `electron.net.fetch` 走系统代理与钥匙串证书，且网络或 API 异常会写入 `electron-log`。 |
| **M3** | Task 3.2 | macOS / Windows Electron E2E | 运行 `npm run qa:electron:smoke` 与 `npm run test:e2e:ci`，确认主窗收紧 `style-src 'self'` 后动画、粒子、气泡与右键菜单零 CSP 报错。 |
| **W1** | Task 1.4 | Windows 11 实机 | 开启「界面感知」与「高甜屏保 / 久坐提醒」：① 冷启动应用确认窗口感知一次就绪且休眠期不误重启 PowerShell；② 在无第三方窗口的干净桌面或仅聚焦桌宠静置超过触发时间，确认屏保与久坐提醒正常触发，而 `null-foreground` 仍按 fail-closed 拦截。 |
| **W2** | Task 2.1 | Windows 11 安装版 | 模拟/执行更新下载过程，确认下载分片期间托盘菜单不抖动、不频繁重建，且各类网络/超时异常分类准确（无堆栈行号 `:404:` 误判）。 |
| **W3** | Task 2.4 | Windows 11 / macOS 双屏 | 在副屏打开状态面板 → 通过托盘隐藏 → 断开副屏 → 重新打开状态面板，确认窗口自动夹紧/居中回到主屏可见工作区。 |
| **W4** | Task 3.2 | Windows / macOS 打包环境 | 执行 `npm run protect:assets` → `npx electron-builder --win --dir` / `--mac --dir` → `npm run verify:package`，确认无旧 `.dat` 残留且 `app.asar` 校验通过。 |

---

## 复核后明确剔除的误报、反向修复陷阱与低收益项（防回归备忘）

1. **`MovementSystem.findCurrentSurfacePlatform()` 严格过滤 `this.surfacePlatforms`**：违背 [ADR-030](../decisions/ADR-030-window-awareness.md) 瞬态采样缺失后沿缓存目标继续自然边缘行走的设计，且会击穿 `test/movementSystem.test.js:330`。
2. **`PresentationGuard` 无条件放行原 `no-active-window`**：`Win+D` 有最小化窗口时本就返回 `isMinimized: true` 正常放行；而原 `GetForegroundWindow() == 0`（UAC 安全桌面、锁屏切换、焦点瞬态为空的全屏演示）也返回 `no-active-window`，盲目放行会违反 [ADR-044](../decisions/ADR-044-cp-screensaver-session.md) fail-closed 原则（Task 1.4 已改为将 `$fgHandle == 0` 拆为 `'null-foreground'` 继续拦截）。
3. **`AutoLaunchService.getAutoLaunchState()` 移除 `store.set('autoLaunch', false)`**：该写回是 `dcacc2c` 修复 Windows 任务管理器运行期禁用自启后重启回弹的核心保障，由 `test/autoLaunchService.test.js:365` 锁定，且单次写回后 `preference` 即为 `false` 不会循环。
4. **`AppLifecycle` 将 `initSubWindowsAndIpc()` 移至 `initPetWindow()` 之前**：三步处于同一同步 tick，跨进程 `loadFile()` 不存在同 tick 竞态，且 `test/appLifecycle.behavior.test.js:158-161` 锁定了现有顺序。
5. **`meetingDetector.js` 修改 macOS `pgrep -x` 参数为正则转义 / `--`**：击穿既有命令桩且历史上改 `pgrep` 正则曾引发 macOS 实机回归（`1aed0ba`），Task 2.2 仅修复 `error?.code !== 1` 的 `isUnknown` 判定。
6. **`skinSelectorWindow` 引入 `previewRequestSeq` 并发状态机**：全仓 `sendSkinSelectorData` 在窗口开启期间仅传 `resetSelection: false`，生产路径不可达。
7. **替换 `heat` 天气粒子 `filter: blur()` 与 7 个 CSS 文件大规模 RGB 令牌化**：实机基线（[2026-07-23-windows-baseline.md](../performance/2026-07-23-windows-baseline.md)）显示 `heat` CPU P50 仅 `2.466%`、0 掉帧；全部 7 个 CSS 文件在 `cp/crowley-aziraphale` 早已高度分叉，主分支无显示错误，大改样式表徒增回归与 `[skip-cp]` 负担。
8. **删除被回归测试锁定的设计令牌与契约代码**（`--color-gold-glow` 等令牌、`.menu-item.disabled` 独立规则块、`@keyframes workPulse`、`.interaction-effect`、`StorageIpc` 旧 `auto-launch` 通道）：均被现有单测或 `ipcIsolation.spec.js` 显式锁定。
