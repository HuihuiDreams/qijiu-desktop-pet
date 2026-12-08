# 内部 JS 模块边界改进计划

> **状态**：Archived（已完成并归档）  
> **创建日期**：2026-12-08  
> **归档日期**：2026-12-09  
> **相关决策**：[ADR-032](../decisions/ADR-032-ipc-result-shape.md)、[ADR-042](../decisions/ADR-042-main-and-renderer-module-decomposition.md)

---

## 背景与目标

基于对主进程（[AppLifecycle.js](../../src/main/AppLifecycle.js) 编排的 `src/main/services/*` 与 `src/main/windows/*`）及渲染进程（[app.js](../../src/app.js) 装配的 `src/systems/*`、`src/pet/*`、`src/ui/*`）模块边界的审查，当前存在四类契约与耦合问题：

1. **IPC / 服务返回形状不统一**：同一服务内混用 `{ success, data }` / `{ success, error }`、裸数据 / `null` / `[]`、布尔值以及顶层附带 `snapshot` 的非标准错误对象。
2. **渲染层可变全局与实体 Monkey-Patching**：`onLocaleChange` 运行时重赋值 `window.__currentLocale`、`window.I18N_UI`、`window.DIALOGUES`（`window.t` 仅初始化时赋值一次），迫使各模块通过转发函数或裸读全局访问语言状态；同时通过右键打开菜单前与 `gameLoop` 消费 `pet.queuedAction` 两处直接改写 `contextMenu.nurtureSystem`，以及在 `Pet` 实例上挂载 `_showBubble` / `_spawnEffect` 传递 UI 能力。
3. **主进程裸 `BrowserWindow` 泄漏与硬编码依赖**：各服务重复手写 `isDestroyed()` + `webContents.send(...)` 判空；部分服务（如 `LocaleService` 与 `StorageIpc`）在顶层硬编码 `require('./StoreManager')` / `require('./AutoLaunchService')` 且未支持 `deps` 注入回退（叠加顶层 `require('electron')` 调用），导致难以脱离 `Module._load` mock 独立单测，而 `PomodoroService` 则直接注入整包兄弟模块。
4. **渲染层构造函数签名混用**：同时存在 `(deps = {})`、位置参数+可空回调、`(primaryDep, options)` 三种风格，且部分 UI 与系统模块直接读取 `window.electronAPI`。

本计划严格遵循 [ADR-042](../decisions/ADR-042-main-and-renderer-module-decomposition.md)（保持零构建步骤、`<script>` 标签加载与 `init(deps)` 架构）和 [ADR-032](../decisions/ADR-032-ipc-result-shape.md)（渐进收敛、不破坏既有宽接口），分四个独立可验证阶段实施。

---

## 执行约定

- 每完成一个 Task 即补齐或更新对应行为级单元测试（禁用脆弱源码正则断言；若既有用例通过源码正则或代码片段提取强绑定了旧实现，需同步迁移为行为断言或更新注入上下文），运行聚焦测试与 `npm test`。
- 遵循 `AGENTS.md`：每个 Phase 完成后独立做一次原子提交，同步勾选本计划复选框、更新 `CHANGELOG.md`（`## [Unreleased]`）与 [docs/structure.md](../structure.md)，避免多阶段合并为大提交。

---

## Phase 0：前置同步隔离

- [x] **Task 0.1：配置 `main` 分支工作文档同步隔离**
  - **实施要点**：
    - [x] 若在 `main` 分支按阶段推进且不希望将本工作计划文档同步到 `cp/crowley-aziraphale`，将 `docs/plan/internal-module-boundaries-plan.md` 加入 [scripts/sync-to-cp.js](../../scripts/sync-to-cp.js) 的 `MAIN_ONLY_WORKING_DOC_FILES`（或在首次提交本计划文件时于 commit message 中携带 `[skip-cp]`）。
  - **验证命令**：`node --test test/syncToCp.test.js`

---

## Phase 1：统一 IPC 与服务错误语义（[ADR-032](../decisions/ADR-032-ipc-result-shape.md) 对齐）

- [x] **Task 1.1：扩展 `createIpcFailure` 支持可选 `details`，收敛 `SettingsService` 错误信封**
  - **问题根因**：[SettingsService.js](../../src/main/services/SettingsService.js) 中 `settings-set-window-awareness`、`settings-set-weather-enabled`、`settings-set-city-name`、`settings-set-break-reminder`、`settings-set-screensaver`、`settings-set-locale`、`settings-set-auto-launch` 在失败时使用 `{ ...createIpcFailure(...), snapshot }`，把 `snapshot` 放在顶层而非标准错误体内，导致同一服务内存在两套失败结构；同时 [src/settingsWindow.js](../../src/settingsWindow.js) 存在两处失败快照读取（`applyResultSnapshot(res)` 与 `handleCityConfirm()` 的 `else` 分支），其中 `handleCityConfirm()` 未复用 `applyResultSnapshot(res)`。
  - **涉及文件**：[ipcContracts.js](../../ipcContracts.js)、[SettingsService.js](../../src/main/services/SettingsService.js)、[src/settingsWindow.js](../../src/settingsWindow.js)、`test/ipcContracts.test.js`、`test/settingsService.test.js`、`test/settingsWindowRenderer.behavior.test.js`
  - **实施要点**：
    - [x] 在 [ipcContracts.js](../../ipcContracts.js) 为 `createIpcFailure(code, message, details)` 增加可选的 `details` 参数（仅在 `details !== undefined` 时写入 `error.details`，完全兼容现有两参调用）。
    - [x] 将 `SettingsService.js` 中附带 `snapshot` 的失败返回改为 `createIpcFailure(code, message, { snapshot })`。
    - [x] 在 [src/settingsWindow.js](../../src/settingsWindow.js) 中统一 `applyResultSnapshot(res)` 读取 `res?.data?.snapshot || res?.error?.details?.snapshot`，并让 `handleCityConfirm()` 的失败分支复用 `applyResultSnapshot(res)`（消除第二处遗漏的 `res?.snapshot` 独立读取）。
    - [x] 同步更新 `test/settingsService.test.js`（原断言顶层 `failed.snapshot`）与 `test/settingsWindowRenderer.behavior.test.js`（两处失败 stub 返回顶层 `snapshot` 改为 `error.details.snapshot`），并覆盖失败响应严格满足 `{ success: false, error: { code, message, details } }` 且无未知顶层字段。
  - **验证命令**：`node --test test/ipcContracts.test.js test/settingsService.test.js test/settingsWindowRenderer.behavior.test.js`

- [x] **Task 1.2：盘点并显式分层命令型 vs. 只读查询型 IPC 契约**
  - **问题根因**：`SkinService`、`LocaleService`、`StorageIpc` 对命令型 handler 分别返回 `{ success, data | error }`、`{ success, locale }`、布尔值或 `{ success, preference, loginItem }`；只读查询在未授权时分别返回 `null` 或 `[]`，其中 [SkinService.js](../../src/main/services/SkinService.js) 的 `get-skin-gallery-items` 更存在同一 handler 内“成功返回裸数组、未授权返回 `createIpcFailure('FORBIDDEN', ...)`”的混合形状（与同文件 `get-available-skins` / `get-available-overlay-keys` 未授权返回 `[]` 不一致）。
  - **涉及文件**：[docs/decisions/ADR-032-ipc-result-shape.md](../decisions/ADR-032-ipc-result-shape.md)、[LocaleService.js](../../src/main/services/LocaleService.js)、[SkinService.js](../../src/main/services/SkinService.js)、[StorageIpc.js](../../src/main/services/StorageIpc.js)、`test/skinService.test.js`、`test/storageIpcAuthorization.test.js`、`test/localeService.test.js` (NEW)
  - **实施要点**：
    - [x] 遵循 [ADR-032](../decisions/ADR-032-ipc-result-shape.md) 明确拍板：`save-data`、`load-data`、`set-auto-launch`、`get-auto-launch` 与 `set-locale` 均维持现有向后兼容形状，**本阶段不改变其返回值**（`test/e2e/font.spec.js` 强断言 `setLocale` 返回 `{ success: true, locale: 'ja' }`，且 `SettingsService` 直接消费 `LocaleService.changeLocale()` 的 `{ success: true, locale }`）。
    - [x] 在 [ADR-032](../decisions/ADR-032-ipc-result-shape.md) 中显式登记“命令写入型（统一 `{ success, data | error }`，既有宽接口除外）vs. 只读查询型（`get-*` / `load-data` 返回裸值/`null`/`[]`，并将 `get-skin-gallery-items` 成功裸数组 / 未授权 `FORBIDDEN` 的现状纳入契约说明）”。
    - [x] 新增 `test/localeService.test.js` 补齐 `LocaleService` 权限校验、持久化与多窗口广播的行为级测试。
  - **验证命令**：`node --test test/skinService.test.js test/storageIpcAuthorization.test.js test/localeService.test.js`

---

## Phase 2：收口 `WindowManager` 窗口发送能力与主进程 `deps` 边界

- [x] **Task 2.1：在 `WindowManager` 封装安全推送 helper，消除跨服务 `BrowserWindow` 细节泄漏**
  - **问题根因**：[PetVisibilityService.js](../../src/main/services/PetVisibilityService.js)、[LocaleService.js](../../src/main/services/LocaleService.js)、[PetScaleService.js](../../src/main/services/PetScaleService.js)、[PomodoroService.js](../../src/main/services/PomodoroService.js)、[SettingsService.js](../../src/main/services/SettingsService.js) 等模块均直接访问 `BrowserWindow` 实例并重复编写 `win && !win.isDestroyed() && !win.webContents?.isDestroyed?.()` 后调用 `win.webContents.send(...)`。
  - **涉及文件**：[WindowManager.js](../../src/main/windows/WindowManager.js)、[PetVisibilityService.js](../../src/main/services/PetVisibilityService.js)、[LocaleService.js](../../src/main/services/LocaleService.js)、[PetScaleService.js](../../src/main/services/PetScaleService.js)、[PomodoroService.js](../../src/main/services/PomodoroService.js)、[SettingsService.js](../../src/main/services/SettingsService.js)、`test/windowManager.test.js` (NEW)、`test/petVisibilityService.behavior.test.js`、`test/petScaleService.behavior.test.js`、`test/settingsService.test.js`、`test/pomodoroService.test.js`、`test/petVisibilityDiagnostics.test.js`
  - **实施要点**：
    - [x] 在 [WindowManager.js](../../src/main/windows/WindowManager.js) 新增 `isWindowAlive(win)` 与 `sendToWindow(windowOrKey, channel, ...args)`（支持按窗口 key 如 `'main'` / `'settings'` 或直接传入 `BrowserWindow` 实例，返回 `boolean` 表示是否实际发送）；在保留默认单例导出兼容的同时额外导出 `WindowManager` 类（`module.exports.WindowManager = WindowManager`），供 `test/windowManager.test.js` 隔离实例化。
    - [x] 首批替换上述 5 个核心服务中的内联判空与 `webContents.send` 调用，并同步更新对应 4 个服务测试中的 `windowManager` mock（改用 `new WindowManager()` 实例或提供 `sendToWindow`，避免在业务服务内保留双轨兜底判空逻辑）。
    - [x] 同步更新 [test/petVisibilityDiagnostics.test.js](../../test/petVisibilityDiagnostics.test.js)（该测试当前通过源码正则硬编码断言 `mainWindow.webContents.send('toggle-pet-visibility', ...)`，迁移后必挂）。
    - [x] 登记主进程其余直接调用 `webContents.send` 的模块（[SkinService.js](../../src/main/services/SkinService.js)、[BreakReminderController.js](../../src/main/services/BreakReminderController.js)、[WeatherSyncController.js](../../src/main/services/WeatherSyncController.js)、[WindowAwarenessService.js](../../src/main/services/WindowAwarenessService.js)、[ScreensaverController.js](../../src/main/services/ScreensaverController.js)、[FinalSaveService.js](../../src/main/services/FinalSaveService.js)、[DisplayService.js](../../src/main/DisplayService.js)、[TrayManager.js](../../src/main/TrayManager.js)）作为后续渐进收口清单；若后续迁移 `SkinService.js`，需同步更新 `test/skinSelectorIntegration.test.js` 中的源码正则断言。
    - [x] 补充行为测试：覆盖窗口为 `null`、已销毁、`webContents` 已销毁及正常发送场景。
  - **验证命令**：`node --test test/windowManager.test.js test/petVisibilityService.behavior.test.js test/petScaleService.behavior.test.js test/settingsService.test.js test/pomodoroService.test.js test/petVisibilityDiagnostics.test.js`

- [x] **Task 2.2：收敛过宽 `deps` 注入并统一主进程服务的 DI 回退模式**
  - **问题根因**：[AppLifecycle.js](../../src/main/AppLifecycle.js) 向 [PomodoroService.js](../../src/main/services/PomodoroService.js) 注入了整包兄弟模块；同时 [LocaleService.js](../../src/main/services/LocaleService.js) 与 [StorageIpc.js](../../src/main/services/StorageIpc.js) 在模块顶层硬编码 `require('./StoreManager')`、`require('./AutoLaunchService')` 并直接读取顶层 `ipcMain` / `app.getLocale()`，导致测试必须依赖 `Module._load` / `setupElectronMock` 打桩。
  - **涉及文件**：[AppLifecycle.js](../../src/main/AppLifecycle.js)、[LocaleService.js](../../src/main/services/LocaleService.js)、[StorageIpc.js](../../src/main/services/StorageIpc.js)、[PomodoroService.js](../../src/main/services/PomodoroService.js)、[SettingsService.js](../../src/main/services/SettingsService.js)、`test/storageIpcAuthorization.test.js`、`test/localeService.test.js`、`test/pomodoroService.test.js`
  - **实施要点**：
    - [x] 为 `LocaleService` 补充 `deps.ipcMain` / `deps.StoreManager` / `deps.app` 注入回退，为 `StorageIpc` 补充 `deps.ipcMain` / `deps.StoreManager` / `deps.AutoLaunchService` 注入回退，使新增或迁移的测试可免 `Module._load` / `setupElectronMock` 直接单测。
    - [x] 遵守安全门禁约束：`test/ipcPermissionMatrix.test.js` 要求 `'<channel>'` 在源码首次出现后的 420 字符内必须匹配 `isSender(MainWindow|Window|AnyWindow)(`，重构时严禁将 channel 数组或清理列表置于 `ipc.handle(...)` 注册之前。
    - [x] 将 `PomodoroService` 对外部服务的方法调用收窄为显式能力接口（如 `resolvePomodoroAsset`、`getCurrentSkinId`、`enterPomodoroPetFocus`、`restorePomodoroPetFocus`、`isPomodoroAlwaysOnTop` 等，保留旧模块字段兼容回退）。`SettingsService` 保持现有按子域分组的窄对象注入（不额外引入多层 `settingsAdapters` 包装），仅通过 JSDoc 明确各依赖的方法契约。
  - **验证命令**：`node --test test/ipcPermissionMatrix.test.js test/localeService.test.js test/storageIpcAuthorization.test.js test/pomodoroService.test.js test/settingsService.test.js && npm test`

---

## Phase 3：消除渲染层可变全局与实体 Monkey-Patching

- [x] **Task 3.1：移除 `Pet` 实例 UI 钩子与 `ContextMenu` 可变字段篡改，并一次性收敛 `ContextMenu` 为 `(deps = {})` 构造约定**
  - **问题根因**：[app.js](../../src/app.js) 在运行中向 `yueqi` / `shenjiu` 挂载 `_showBubble` 与 `_spawnEffect` 私有风格方法供 [ContextMenu.js](../../src/ui/ContextMenu.js) 调用，同时在**两处**直接改写 `contextMenu.nurtureSystem`（右键打开菜单前与 `gameLoop` 消费 `pet.queuedAction` 时），并在构造后再回填 `contextMenu.getMenuBoundsForPet` 与 `contextMenu.onStatusClick`；此外 `ContextMenu` 直接读取 `window.electronAPI` 与位置参数签名，与现代模块约定不一致。
  - **涉及文件**：[src/app.js](../../src/app.js)、[src/ui/ContextMenu.js](../../src/ui/ContextMenu.js)、`test/contextMenuBehavior.test.js`、`test/contextMenuPosition.test.js`、`test/appStageHandlers.behavior.test.js`
  - **实施要点**：
    - [x] 直接在本 Task 中将 `ContextMenu` 一次性收敛为兼容式 `(deps = {})` 构造函数，显式注入 `getNurtureSystem(pet)`（唯一可行方案，覆盖右键与 `gameLoop` `queuedAction` 两条路径）、`showBubble(pet, text)`、`spawnEffect(pet, emoji, tone)`、`onStatusClick()`、`getMenuBoundsForPet(pet)`、`getVisualScaleForPoint(x, y)`、`t`、`electronAPI`。
    - [x] 精确区分新旧构造签名，避免把旧位置参数测试 `new ContextMenu({})` / `new ContextMenu({ feed() {}, rest() {} })` 误判为 `deps`：仅当 `arguments.length === 1`、首参为非空普通对象、**不含** `feed`/`meditate`/`headPat`/`rest` 方法且包含至少一个 `deps` 专属键（`nurtureSystem`、`getNurtureSystem`、`showBubble`、`spawnEffect`、`onStatusClick`、`getMenuBoundsForPet`、`getVisualScaleForPoint`、`t`、`electronAPI`）时按 `deps` 解析；否则按旧位置参数 `(nurtureSystem, getVisualScaleForPoint, getMenuBoundsForPet)` 解析。
    - [x] 移除 [app.js](../../src/app.js) 中对 `yueqi._showBubble` / `_spawnEffect` / `shenjiu._showBubble` / `_spawnEffect` 的赋值、两处 `contextMenu.nurtureSystem = ns` 篡改以及 `contextMenu.getMenuBoundsForPet` / `contextMenu.onStatusClick` 事后回填，改为构造时直接传入 `deps` 对象，并移除 `ContextMenu.js` 内对 `pet._showBubble` / `pet._spawnEffect` 的隐式依赖。
    - [x] 同步更新 `test/contextMenuBehavior.test.js` 为 `deps` 对象传参并覆盖喂食、打坐、摸头、休息、饿肚子提示及 `queuedAction` 路径，同时确保 `test/appStageHandlers.behavior.test.js` 的 `gameLoop` scope 兼容更新。
  - **验证命令**：`node --test test/contextMenuBehavior.test.js test/contextMenuPosition.test.js test/appStageHandlers.behavior.test.js`

- [x] **Task 3.2：将渲染层 `window.__currentLocale` / `window.I18N_UI` / `DIALOGUES` 切换收拢为稳定访问器**
  - **问题根因**：[app.js](../../src/app.js) 在初始化与 `onLocaleChange` 时重赋值全局 `window.__currentLocale`、`window.I18N_UI` 与 `window.DIALOGUES`（`window.t` 仅初始化时赋值一次），迫使 [AmbientDialogueSystem.js](../../src/systems/AmbientDialogueSystem.js)、[OfflineReturnSystem.js](../../src/systems/OfflineReturnSystem.js)、[BreakReminderPresenter.js](../../src/ui/BreakReminderPresenter.js) 通过转发函数绕开快照过期；同时 [DialogBubble.js](../../src/ui/DialogBubble.js)、[ScreensaverSystem.js](../../src/systems/ScreensaverSystem.js)、[InteractionSystem.js](../../src/systems/InteractionSystem.js) 与 [app.js](../../src/app.js) 的覆盖层气泡逻辑仍裸读全局 `DIALOGUES` / `window.DIALOGUES`，且 [ContextMenu.js](../../src/ui/ContextMenu.js) 隐式读取 `window.t()`。
  - **涉及文件**：[src/i18nHelpers.js](../../src/i18nHelpers.js)、[src/app.js](../../src/app.js)、[src/systems/AmbientDialogueSystem.js](../../src/systems/AmbientDialogueSystem.js)、[src/systems/OfflineReturnSystem.js](../../src/systems/OfflineReturnSystem.js)、[src/ui/BreakReminderPresenter.js](../../src/ui/BreakReminderPresenter.js)、[src/ui/DialogBubble.js](../../src/ui/DialogBubble.js)、[src/systems/ScreensaverSystem.js](../../src/systems/ScreensaverSystem.js)、[src/systems/InteractionSystem.js](../../src/systems/InteractionSystem.js)、[src/ui/ContextMenu.js](../../src/ui/ContextMenu.js)、`test/i18nFallback.test.js`、`test/ambientDialogueSystem.test.js`、`test/offlineReturnSystem.test.js`、`test/appAmbientBubbleGate.behavior.test.js`、`test/appStageHandlers.behavior.test.js`、`test/breakReminderPresenter.test.js`、`test/contextMenuBehavior.test.js`
  - **实施要点**：
    - [x] 在 [src/i18nHelpers.js](../../src/i18nHelpers.js) 提供稳定不变的访问器引用：`I18nHelpers.translateUi`、`I18nHelpers.getI18nUi` 以及统一的对话池访问入口 `I18nHelpers.getDialogues()`（兼容回退到全局 `DIALOGUES`）。
    - [x] 注意参数签名陷阱：`I18nHelpers.translateUi(key, locale = window.__currentLocale)` 接受第二参数 `locale`；注入给需要 `t(key, fallback)` 或可能多参调用的模块时，必须传入单参包装 `(key) => I18nHelpers.translateUi(key)`（或在内部显式处理 fallback），严禁直接裸传 `I18nHelpers.translateUi` 导致 fallback 字符串误覆盖 `locale`。
    - [x] 在 `app.js` 初始化各系统时通过 `deps` 注入稳定访问器（`t`、`getI18nUi`、`getDialogues`），并将 `DialogBubble`、`ScreensaverSystem`、`InteractionSystem` 对全局 `DIALOGUES` 的裸读收敛为优先走注入的 `getDialogues()`（保留 `I18nHelpers.getDialogues()` / `DIALOGUES` 兼容回退）并保留 `window.t` 只读别名；同步更新通过 `extractBlockBody` 提取 `app.js` 片段的 `test/appAmbientBubbleGate.behavior.test.js` 与 `test/appStageHandlers.behavior.test.js` 中的 `scope`。
  - **验证命令**：`node --test test/i18nFallback.test.js test/ambientDialogueSystem.test.js test/offlineReturnSystem.test.js test/appAmbientBubbleGate.behavior.test.js test/appStageHandlers.behavior.test.js test/breakReminderPresenter.test.js test/contextMenuBehavior.test.js`

---

## Phase 4：统一渲染层模块构造签名与 `electronAPI` 注入约定

- [x] **Task 4.1：收敛 `PetRenderer` 等剩余渲染模块构造签名并明确 `electronAPI` 注入边界**
  - **问题根因**：`StageGeometry`、`SkinSwitchController`、`AmbientDialogueSystem` 与（Task 3.1 改造后的）`ContextMenu` 已采用 `(deps = {})` 构造约定，而 [PetRenderer.js](../../src/pet/PetRenderer.js) 仍使用四位置参数且内部 8 处直接读取 `window.electronAPI`；此外 [StatusBar.js](../../src/ui/StatusBar.js)（4 处）与 [TimeSystem.js](../../src/systems/TimeSystem.js)（2 处）也直接读取 `window.electronAPI`。
  - **涉及文件**：[src/pet/PetRenderer.js](../../src/pet/PetRenderer.js)、[src/ui/StatusBar.js](../../src/ui/StatusBar.js)、[src/systems/TimeSystem.js](../../src/systems/TimeSystem.js)、[src/app.js](../../src/app.js)、[docs/structure.md](../structure.md)、`test/petRenderer.test.js`、`test/statusBarUpdateOptimization.test.js`、`test/timeSystem.test.js`
  - **实施要点**：
    - [x] 为 `PetRenderer` 增加 `(deps = {})` 构造支持并注入 `electronAPI`（默认回退 `window.electronAPI`）。因 `test/petRenderer.test.js` 传入的 `stage` 是 fake-DOM 普通对象 `{ appendChild() {} }`，兼容判定规则必须精确为：仅当 `arguments.length === 1`、首参为非空普通对象且 `'stage' in first && typeof first.appendChild !== 'function'` 时按 `deps` 解析；否则按旧位置参数 `(stage, keepPetReachable, getVisualScaleForPet, canStartDrag)` 解析。随后将 [app.js](../../src/app.js) 切换为传入 `deps` 对象。
    - [x] 为 `StatusBar` 与 `TimeSystem` 补充可选 `(deps = {})` 构造与 `electronAPI` 注入（保留无参构造和 `window.electronAPI` 默认回退，零破坏迁移），消弭渲染层 `window.electronAPI` 直连盲区。
    - [x] 在 [docs/structure.md](../structure.md) 记录“新增或改造渲染层模块统一采用 `(deps = {})` 构造 + 注入 `electronAPI`”的边界约定。
  - **验证命令**：`node --test test/petRenderer.test.js test/statusBarUpdateOptimization.test.js test/timeSystem.test.js && npm test`

---

## 全量回归门禁（每阶段结束必跑）

- [x] `npm test`（含 `test/integration/`）全部通过
- [x] `npm run check:adrs` 通过
- [x] `node --test test/docLinks.test.js` 通过
- [x] 对应阶段的 `CHANGELOG.md`（`## [Unreleased]`）与 [docs/structure.md](../structure.md) 同步更新完成，并按 Phase 创建原子提交

### 真实 Electron 手工回归清单（相关阶段完成后建议抽检）

- [x] **Phase 1**：设置页输入非法数值或无效城市名触发失败回滚时，表单与开关回退至主进程权威状态且错误提示正确显示。
- [x] **Phase 2**：番茄钟专注隐藏/恢复宠物的状态切换与走动恢复正常；托盘切换语言/缩放后设置窗口与主窗口实时同步。
- [x] **Phase 3**：右键菜单喂食/打坐/抚摸/休息（含太饿提示与双人互动中的 `queuedAction` 排队执行）正常弹出气泡与特效；运行中切换 `zh`/`en`/`ja` 后菜单、闲聊与气泡文案即时更新。
- [x] **Phase 4**：宠物拖拽（含拖出边界钳位）、菜单关闭后指针悬停保留交互与移出后恢复点击穿透均与改动前一致。
