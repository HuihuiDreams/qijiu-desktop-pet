# DeskPet 项目结构与架构说明

本文档记录当前 DeskPet / qijiu-desktop-pet 的主要目录、运行时结构和关键机制，方便后续维护、调试和交接。领域模型与权威术语请参考 [docs/GLOSSARY.md](./GLOSSARY.md)，更细的设计取舍请参考 [docs/decisions](./decisions/) 下的 ADR。

最后更新：2026-12-27

审查记录：[2026-10-06 全仓库代码审查复核报告](./archive/code-review-recheck-2026-10-06.md)，包含问题、修复状态、验证证据与测试范围。

角色迁移：[更换 CP 的迁移指南](./cp-migration-guide.md)，说明同仓库 CP 分支维护与通用功能同步，以及替换岳七与沈九为其他角色时的素材、文案、互动、存档与独立发布步骤。

## 1. 架构总览

DeskPet 是一个 Electron 桌面宠物应用。主进程负责窗口、系统托盘、持久化、更新、跨屏边界、番茄钟和 IPC；渲染进程负责宠物状态、移动、交互、动画、UI 和状态窗口渲染。

```mermaid
graph TB
    subgraph Main["Electron Main Process"]
        MainJs["main.js (Entry)"]
        MainJs --> AppLifecycle["src/main/AppLifecycle.js<br/>(薄编排层：仅引导 + init(deps) 接线)"]

        AppLifecycle -->|"init(deps)"| Services
        AppLifecycle --> WindowManager["src/main/windows/WindowManager.js"]
        AppLifecycle --> TrayManager["src/main/TrayManager.js"]

        subgraph Services["主进程服务/控制器 (init(deps) 模块)"]
            SkinService["SkinService"]
            LocaleService["LocaleService"]
            StorageIpc["StorageIpc"]
            DisplayService["DisplayService"]
            WindowAwarenessService["WindowAwarenessService"]
            PetVisibilityService["PetVisibilityService"]
            MeetingDetectorController["MeetingDetectorController"]
            PomodoroService["PomodoroService"]
            WeatherSyncController["WeatherSyncController"]
            BreakReminderController["BreakReminderController"]
            PetScaleService["PetScaleService"]
            SettingsService["SettingsService"]
            StartupCachePolicy["StartupCachePolicy"]
            FinalSaveService["FinalSaveService"]
            ScreensaverController["ScreensaverController"]
            InterruptionCoordinator["InterruptionCoordinator"]
            AutoLaunchService["AutoLaunchService"]
        end

        WindowManager --> PetWindow["windows/PetWindow.js → Transparent Pet BrowserWindow"]
        WindowManager --> StatusWindow["windows/StatusWindow.js → Status BrowserWindow"]
        WindowManager --> SkinSelectorWindow["windows/SkinSelectorWindow.js → Skin Selector BrowserWindow"]
        WindowManager --> PomodoroWindow["windows/PomodoroWindow.js → Pomodoro BrowserWindow"]
        WindowManager --> SettingsWindow["windows/SettingsWindow.js → Unified Settings BrowserWindow"]
        WindowManager --> UpdateProgressWindow["windows/UpdateProgressWindow.js → Update Progress BrowserWindow"]

        StorageIpc --> Store["electron-store (StoreManager)"]
        DisplayService --> Bounds["displayBounds.js"]
        DisplayService --> Fit["displayFit.js"]
        WindowAwarenessService --> ActiveWindow["activeWindowAwareness.js"]
        MeetingDetectorController --> MeetingDetector["meetingDetector.js"]
        WeatherSyncController --> WeatherSync["weatherSyncService.js"]
        BreakReminderController --> BreakSvc["breakReminderService.js / PresentationGuard.js"]
    end

    subgraph Renderer["Pet Renderer Process"]
        Index["src/index.html + index.css"] --> App["src/app.js (组合根)"]
        App --> Movement["MovementSystem"]
        App --> Nurture["NurtureSystem"]
        App --> Interaction["InteractionSystem"]
        App --> Time["TimeSystem"]
        App --> Awareness["WindowAwarenessSystem"]
        App --> WeatherAwareness["WeatherAwarenessSystem"]
        App --> Skin["SkinManager / SkinSwitchController"]
        App --> Pet["Pet / PetRenderer / SpriteView"]
        App --> UI["ContextMenu / StatusBar / DialogBubble / WeatherParticleLayer"]
        App --> Stage["StageGeometry (screenInfo/几何)"]
        App --> Ambient["AmbientDialogueSystem"]
        App --> BreakPresenter["BreakReminderPresenter"]
        App --> Offline["OfflineReturnSystem"]
        App --> Screensaver["ScreensaverSystem"]
        App --> I18N["i18nHelpers.js (Runtime i18n)"]
        Debug["src/debug.js"] --> App
    end

    subgraph Status["Status Renderer Process"]
        StatusHtml["src/status.html + status.css"] --> StatusJs["src/statusWindow.js"]
    end

    subgraph SkinSelector["Skin Selector Renderer Process"]
        SkinSelectorHtml["src/skin-selector.html + skin-selector.css"] --> SkinSelectorJs["src/skinSelectorWindow.js"]
    end

    subgraph Pomodoro["Pomodoro Renderer Process"]
        PomodoroHtml["src/pomodoro.html + pomodoro.css"] --> PomodoroJs["src/pomodoroWindow.js"]
    end

    subgraph Settings["Unified Settings Renderer Process"]
        SettingsHtml["src/settings.html + settings.css"] --> SettingsJs["src/settingsWindow.js"]
    end

    subgraph Update["Update Progress Renderer Process"]
        UpdateHtml["src/update-progress.html + update-progress.css"] --> UpdateJs["src/update-progress.js"]
    end

    IPC["IPC 通道（ipcMain / preload）"]

    Preload["preload.js"] --> Renderer
    StatusPreload["statusPreload.js"] --> Status
    PomodoroPreload["pomodoroPreload.js"] --> Pomodoro
    SkinSelectorPreload["skinSelectorPreload.js"] --> SkinSelector
    SettingsPreload["settingsPreload.js"] --> Settings
    UpdatePreload["updateProgressPreload.js"] --> Update
    IPC <--> Preload
```

## 2. 目录结构

```text
qijiu-desktop-pet/
|-- .agents/skills/desktop-pet-maintenance/SKILL.md  # 项目级维护与验证技能
|-- .agents/skills/skin-asset-pipeline/SKILL.md      # 皮肤素材处理与图片转换流水线技能
|-- .agents/skills/release-and-packaging/SKILL.md    # 发布打包与签名合规流水线技能
|-- .github/dependabot.yml              # Dependabot 依赖更新配置：每周一检测 npm 与 github-actions 依赖（按组提 PR，不含 npm 专属 versioning-strategy），无自动合并
|-- .github/workflows/                 # GitHub Actions 自动化工作流
|   ├─ build-installer.yml             # Windows NSIS & macOS DMG/ZIP 安装包构建与草稿发布（固定串行组、零 npm ci 元数据校验与自动 Release Notes、tag 解引用防呆、标准 SHA256SUMS）
|   ├─ ci.yml                          # main 推送与全路径 PR 轻量 CI（check-syntax、check:adrs、npm test、npm audit）
|   ├─ release-preflight.yml           # 发布前置检查（超时/并发控制、本地 tag 检查、单元/集成测试、7 个无托盘 E2E 与失败 artifact、audit、包内容与元数据验证）
|   └─ sync-to-cp.yml                  # main → cp/crowley-aziraphale 自动 cherry-pick 同步流水线
├─ .gitattributes / .gitignore         # 跨平台 LF 换行约定与本地临时/构建/密钥忽略规则
├─ .vscode/settings.json               # VS Code 编辑器工作区配置
├─ main.js                              # Electron 主进程极简入口：仅包含单实例锁与 QA 目录配置，调用 AppLifecycle.init()
├─ src/main/AppLifecycle.js             # 主进程薄编排层（约 350 行）：顶部特权 scheme/Chromium 内存参数/应用菜单禁用引导代码 + 7 个职责清晰的静态方法拆分 whenReady 逻辑 + class AppLifecycle.init() 按依赖顺序调用各模块 init(deps)；零 ipcMain 调用、零业务函数；模块级可变状态仅有 `screensaverController`、`interruptionCoordinator` 两个，由 `initScreensaverSystem()` 赋值；`before-quit` 停止会议检测、久坐提醒（`BreakReminderController.stopBreakReminder()`）、天气同步（`WeatherSyncController.stopWeatherSync()`）与番茄钟 ticker，销毁屏保控制器并调用 `TrayManager.destroyTray()` 销毁托盘图标；`whenReady` 初始化失败时记录错误并调用 `app.quit()`
├─ src/main/DisplayService.js           # 多屏几何服务 init(deps) 模块：虚拟桌面边界、屏幕信息广播、窗口锁定/适配/跨屏迁移、拖拽轮询、活动窗口 bounds/displays 查询（与 displayFitScheduler 同归本模块以消除循环依赖）
├─ src/main/TrayManager.js              # 系统托盘管理：精简托盘菜单（实时行为控制、状态/静修/选肤/统一设置入口、更新与退出）
├─ src/main/windows/WindowManager.js    # 窗口实例中心：统一持有和管理所有 BrowserWindow (主窗口、状态窗、番茄钟、选肤窗、统一设置窗、更新进度窗)，并提供 isWindowAlive(windowOrKey) 与 sendToWindow(windowOrKey, channel, ...args) 安全推送 helper（同时导出 WindowManager 类供测试隔离实例化）
├─ src/main/windows/PetWindow.js        # 主宠物透明窗口 init(deps) 模块：createWindow/置顶守卫/鼠标穿透/二次启动唤回，deps 注入 app/StoreManager（调试参数与启动缓存清理）及 DisplayService/WindowAwarenessService/PetVisibilityService/MeetingDetectorController/WeatherSyncController；did-finish-load/closed 是全应用集成点；主窗口 `closed` 时一并关闭状态、番茄钟、选肤、统一设置与更新进度窗口；持有 Windows 全屏 RDP 抑制状态（由 `onActiveWindowChanged` 采样驱动，`no-active-window` / `ignored-window` / `null-foreground` 可释放抑制，`getPetSubWindows()` 统一涵盖状态、番茄钟、选肤、统一设置与更新进度窗口，任一桌宠子窗口持有焦点时解除；导出 `isFullscreenRdpSuppressed` / `isHiddenForFullscreenRdp` / `forgetFullscreenRdpRestore` 供久坐提醒、屏保、托盘、状态窗与设置窗使用）
├─ src/main/services/FinalSaveService.js # 退出前最终保存协议：requestRendererFinalSave/installFinalSaveBeforeClose，向渲染进程请求最后一次保存并等待 ack 或超时后放行窗口关闭；`allowClose` / `finalSaveInProgress` 在 `installFinalSaveBeforeClose()` 内按窗口闭包隔离，ack 只接受目标 `webContents` 发出且 requestId 匹配的回执，窗口 `closed` 或 `render-process-gone` 时立即按失败结算，不再等满 2.5 秒超时
├─ src/main/windows/StatusWindow.js     # 独立状态窗口 init(deps) 模块：创建/显示/永久 pop-up-menu 置顶（低于主宠 screen-saver 层）与跨 Space 支持/打开、聚焦及 Windows 下移动/点击时重申主窗置顶/隐藏/更新/尺寸调整 + 对应 IPC，内部持有 lastStatusWindowData
├─ src/main/windows/SkinSelectorWindow.js # 选肤画廊窗口 init(deps) 模块：默认 800×520 并按 display.workArea 安全夹紧初始宽高与位置、普通层级与 180ms 置顶脉冲、预览/确认/取消会话状态机与关闭防重入回滚
├─ src/main/windows/PomodoroWindow.js   # 番茄钟窗口 init(deps) 模块：在光标所在显示器 workArea 居中创建 336×360 窗口，注册 `pomodoro-open-window`（仅主窗口）及 `pomodoro-get-state` / `pomodoro-start` / `pomodoro-stop` / `pomodoro-close-window` / `pomodoro-set-always-on-top`（仅番茄钟窗口）IPC；默认 `screen-saver` 级置顶并经 `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })` 跨 Space 显示，可切换为普通层级；会话状态由 PomodoroService 持有
├─ src/main/windows/SettingsWindow.js   # 统一设置窗口 init(deps) 模块：创建/显示 520×456 3-Tab 窗口/workArea 夹紧/聚焦期间保持 pop-up-menu 置顶（低于主宠 screen-saver 层，并重申主窗置顶）并在 blur/minimize/hide 或未聚焦 180ms 后回落/Tab 切换/关闭时刷盘未提交体型预览；`AppLifecycle.js` 暴露 `app.openSettingsForQA(initialTab?)` 供 E2E 绕过托盘直接唤起
├─ src/main/windows/UpdateProgressWindow.js # 更新进度窗口 init(deps) 模块：`show: false` 先补发最新载荷再显示（加载期间的重复显示请求只更新载荷）、移除 `parent` 脱离透明主窗束缚并自行设置 `pop-up-menu` 置顶、跨 Space 显示（`skipTransformProcessType: true`）、macOS 守卫式 `app.focus({ steal: true })` 与 `skipTaskbar`、经 `subWindowBounds.js` 在光标屏 `workArea` 居中夹紧（[ADR-025](./decisions/ADR-025-visible-update-progress-and-local-update-testing.md)），并已纳入 `PetWindow.getPetSubWindows()` 与 Windows 全屏 RDP 抑制守卫及 `keepPetWindowOnTop()` 层级重申（[ADR-018](./decisions/ADR-018-always-on-top-reliability.md)），由 updateManager 的 updateProgressUi 接线调用；`closed` 事件只清理仍指向自己的窗口引用
├─ src/main/windows/subWindowBounds.js # 共享子窗口几何 helper：按光标所在显示器 `workArea` 安全夹紧宽高与居中坐标（供 StatusWindow / PomodoroWindow / SettingsWindow / SkinSelectorWindow / UpdateProgressWindow 共用）；`clampBoundsToWorkArea()` 也用于状态面板按内容 resize 后重新夹紧
├─ src/main/services/SkinService.js     # 皮肤服务 init(deps) 模块：可用皮肤扫描与缓存、画廊数据、已确认与试穿皮肤状态分离、启动时 `restoreConfirmedSkinFromStore()` 用 store 中已保存的 `petState.skinId` 同步已确认皮肤（避免首次 `save-data` 把皮肤写回 `default`）、选肤器请求鉴权与加载仲裁、番茄钟素材解析、全部 9 个皮肤 IPC handler（确认换肤通知 `onSkinConfirmed`）
├─ src/main/services/LocaleService.js   # 语言服务 init(deps) 模块：当前语言状态、启动时加载/自动检测、`changeLocale(lang)` 持久化及跨窗口 `locale-changed` 广播（含主窗口、状态窗、番茄钟、选肤窗、设置窗）
├─ src/main/services/WindowAwarenessService.js # 活动窗口感知服务 init(deps) 模块：Windows 2 秒 / macOS 30 秒缓存采样器生命周期、win32 下注入 screen.screenToDipRect(null, rect) 将原生物理矩形一次性归一化为 DIP、开关状态、`isSupported()`、powerMonitor 挂起/恢复调度、get-active-window-info IPC（挂起期间拒绝重启采样器，返回 `suspended`/`disabled`）；Windows 关闭行走感知后 getNativePayload() 供 RDP 守卫读取原始采样，getLastPayload() 及 renderer 仍接收 disabled；powerMonitor `suspend` / `resume` 维护 `isSuspended`，挂起期间 getLastPayload() 返回 `undefined`，非挂起且关闭窗口感知时直接返回 `disabled` 载荷、不依赖采样器是否存在（macOS 休眠唤醒后不重建采样器时同样成立）；采样器经 deps 注入的 `getActiveWindowScaleFactor`（DisplayService 提供）读取主窗口基准缩放因子，用于把活动窗口顶边平台换算为主窗口 CSS 坐标
├─ src/main/services/PetVisibilityService.js # 桌宠可见性状态机 init(deps) 模块：manual/meeting/pomodoro 三来源合并与优先级仲裁、走动暂停状态、get-pet-visibility-state IPC；不直接引入 Electron 模块，electron 能力全部经 deps 注入，可被 node --test 直接单测
├─ src/main/services/PetScaleService.js      # 桌宠体型大小服务 init(deps) 模块：50%~150% 缩放持久化存储 (petScalePercent)、实时拖动预览/`confirm(percent)`/`flushPreview()` 状态机、get-pet-scale IPC 与 pet-scale-changed 广播
├─ src/main/services/MeetingDetectorController.js # 会议检测控制器 init(deps) 模块：meetingDetector 生命周期，deps 提供 PetVisibilityService 的 hidePetForMeeting/showPetAfterMeeting 回调
├─ src/main/services/PomodoroService.js # 番茄钟服务 init(deps) 模块：分钟数存取、皮肤素材缓存、tick 定时器（运行中剩余分钟数变化与完成时刷新托盘菜单）、启停会话、状态快照与推送，优先通过显式能力回调（getCurrentSkinId/resolvePomodoroAsset/enterPomodoroPetFocus/restorePomodoroPetFocus/isPomodoroAlwaysOnTop/refreshTrayMenu/initStore/getStore）与 windowManager 解耦
├─ src/main/services/WeatherSyncController.js # 天气同步控制器 init(deps) 模块：设置存取、单次链式周期与降级短退避（10 分钟）同步调度、城市异步查询（`setCityName`）与最新开关仲裁（城市结算合并内存中尚未落盘的开关和刷新间隔）、store.onDidChange 订阅（带自写 `isSavingWeatherSettings` 重入守卫）；勿与根目录 weatherSyncService.js（网络请求/清洗）混淆
├─ src/main/services/BreakReminderController.js # 久坐提醒控制器 init(deps) 模块：breakReminderService 生命周期、PresentationGuard 接线（复用 WindowAwarenessService 已归一化为 DIP 的前台窗口坐标；Windows 全屏 RDP 隐藏主窗口期间以 `fullscreen-rdp` 推迟提醒）、powerMonitor 四个事件、break-reminder-dismissed IPC，导出开关/间隔状态存取、`updateBreakReminderSettings` 与 `stopBreakReminder()`；提醒发出后启动 30 秒租约看门狗（`REMINDER_LEASE_WATCHDOG_MS`），期间未收到 `break-reminder-dismissed` 时到期释放打扰租约并调用 `onDismissed()`，关闭久坐提醒时立即释放租约
├─ src/main/services/SettingsService.js # 统一设置主进程聚合控制器 init(deps) 模块：快照聚合 (`getSnapshot()`)、全 `settings-*` IPC 注册、逐条 `isSenderWindow(settingsWindow)` 鉴权、参数校验、store 监听与 `settings-updated` 推送（同一 tick 内多源触发经 microtask 合并为一次最新快照；快照平台能力仅保留嵌套字段 `windowAwareness.supported` / `autoLaunch.pendingApproval`）
├─ src/main/services/InterruptionCoordinator.js # 原子仲裁久坐提醒 ('break-reminder') 与 CP 屏保 ('screensaver') 的互斥租约
├─ src/main/services/PresentationGuard.js # 统一前置打扰守卫，按模式（`break-reminder` / `screensaver`）判断能否打扰：采样返回 `disabled`（未启用窗口感知）时放行；无 `window` 且 `active === false`、`reason` 属于 `no-active-window`/`ignored-window`（确凿空桌面或仅聚焦桌宠）时按同样的新鲜度规则放行（屏保模式须满足缓存年龄上限，否则 `stale_cache`），而 `null-foreground` 及缺失/非法状态保持 `unknown-state` fail-closed；`isFullScreen` 为真时以 `fullscreen` 拒绝；非最大化窗口覆盖显示器时以 `presentation` 拒绝（屏保比对完整 `display.bounds`，久坐提醒优先比对 `display.workArea`，容差 8px），直接使用 WindowAwarenessService 已归一化为 DIP 的 window.bounds（适配混合 DPI 多屏且不再重复除以 scaleFactor）；最大化的普通办公窗口允许触发。仅屏保模式校验采样缓存年龄（Windows ≤4s、macOS ≤60s，兼容 sampledAt/timestamp 与 Number.isFinite 校验，超时为 `stale_cache`）；采样缺失或 provider 异常时返回 `unknown-state` / `provider-error`，但 macOS 久坐提醒此时放行。macOS 采样来自 `pmset -g assertions`，`PreventUserIdleDisplaySleep` 断言视为全屏；Linux 等其他平台屏保返回 `unsupported_platform`、久坐提醒放行。Windows 全屏 RDP 的 `fullscreen-rdp` 推迟/拦截不在守卫内，由 BreakReminderController 与 AppLifecycle 的屏保 `eligibilityGuard` 在外层包装
├─ src/main/services/ScreensaverController.js # CP 屏保主进程控制器与会话状态机管理 (inactive -> eligible -> active(sessionId) -> inactive / blocked；渲染进程发出 `screensaver-finished` 时经 finishSession 回到 inactive)、双频轮询、系统 lock/suspend 生命周期、start/stop/dispose 监听器解绑与 1s 轮询中主窗口/可见性/Guard 状态中途校验（Windows 全屏 RDP 隐藏主窗口期间经 `AppLifecycle` 包装的 `eligibilityGuard` 返回 `fullscreen-rdp` 拦截触发并纳入 `DEFINITIVE_ELIGIBILITY_LOSS_REASONS` 中途取消）；触发等待档位由共享 screensaverAllowedMinutes.js 白名单 [1,3,5,10,15,30] 校验，旧持久化值 60 在首次读取时迁移为 30 并回写 store
├─ src/main/services/screensaverAllowedMinutes.js # CP 屏保触发等待档位的唯一来源 [1,3,5,10,15,30] 分钟与 60→30 旧值迁移规则，供 ScreensaverController 与 SettingsService 共用
├─ src/main/services/StartupCachePolicy.js # 启动缓存清理策略：隔离开发模式、手动强制清理与版本升级判断纯函数（ADR-043）
├─ src/main/services/StorageIpc.js      # 存储 IPC 模块：electron-store 读写白名单与隔离（save-data 仅允许以普通对象写入 petState 并强制钳制 petState.skinId 为已确认皮肤以防试穿泄漏；load-data 允许按白名单读取配置）、set/get-auto-launch
├─ src/main/services/AutoLaunchService.js # 开机自启服务：基于 electron.app.setLoginItemSettings 的状态读写（含 macOS 待批准状态 `getAutoLaunchState()`）与统一结果包装；Windows 任务管理器禁用（Run 键存在但 `executableWillLaunchAtLogin` 为假）时以系统选择为准，偏好改为关闭且启动时不再重新登记
├─ src/main/services/StoreManager.js    # electron-store 统一初始化与单例管理器
├─ src/main/services/IpcSenderAuthorization.js # IPC 调用方安全鉴权：严格校验 event.sender 是否匹配目标 BrowserWindow，防止跨窗口或伪造调用
├─ src/main/constants.js                # 跨模块共享的 electron-store key 常量（LOCALE_KEY、BREAK_REMINDER_STORE_KEY、POMODORO_LAST_MINUTES_KEY、SCREENSAVER_STORE_KEY、PET_SCALE_STORE_KEY）

├─ preload.js                           # contextBridge 暴露主窗口专用 window.electronAPI，隔离渲染进程和主进程（不包含已迁入 statusPreload.js / pomodoroPreload.js 的子窗口专属方法）
├─ statusPreload.js                     # 状态窗最小 preload：语言、状态数据、尺寸调整与关闭
├─ pomodoroPreload.js                   # 番茄钟最小 preload：语言、会话状态与自身窗口控制
├─ settingsPreload.js                   # 统一设置窗专用最小 preload：经 `window.electronAPI` 暴露的语义化窄接口（快照读取/订阅、体型预览确认与复位、外观/陪伴/系统设置保存、唤起选肤窗、关闭及焦点恢复订阅），不暴露存档、自启、语言、换肤等主窗口能力（由 `test/settingsWindow.test.js` 的 `FORBIDDEN_SUBWINDOW_APIS` 清单断言）
├─ skinSelectorPreload.js               # 选肤窗专用最小 preload：画廊数据、预览/确定/取消、关闭与语言订阅
├─ skinGallery.js                        # 皮肤画廊纯数据构建：封面优先级(kiss.webp优先)、名称与画师字段解耦和当前项标记
├─ updateProgressPreload.js             # 更新进度窗口专用最小 preload，只暴露进度订阅 IPC
├─ protectedAssetLoader.js            # 受保护皮肤资源加载：manifest 校验、AES-256-GCM 解密、SHA-256 完整性校验与 LRU 缓存
├─ protectedAssetProtocol.js          # `pet-asset://` 协议处理器，异步加载受保护皮肤资源（见下方「受保护皮肤资产」）
├─ updateManager.js                     # GitHub Releases / electron-updater 更新检查、下载进度、错误分级和 macOS 手动更新流程
├─ displayBounds.js                     # 多显示器虚拟桌面边界和可行走区域计算，纯逻辑模块
├─ displayFit.js                        # 显示器变化事件合并、窗口 bounds 适配和 min/max 约束桥接
├─ activeWindowProvider.js              # 活动窗口采样 provider 合同：在响应到达/结算时生成 `sampledAt`；macOS 由 `createMacActiveWindowProvider` 读取 `pmset -g assertions`，以 `PreventUserIdleDisplaySleep` 断言上报 `isFullScreen`（不含窗口 bounds）；其他非 Windows 平台返回不可用兜底；Windows 前台窗口读取实现（Windows 下常驻 PowerShell 子进程与 stdin/stdout 循环采样，通过 SetThreadDpiAwarenessContext(PER_MONITOR_AWARE_V2) 统一输出物理像素并避免重复 Add-Type 编译开销；过滤 DWM cloaked 窗口、副屏任务栏/IME/提示浮层，使用 QueryFullProcessImageName 读取进程名并回退 Get-Process，并将 BBarWindowClass 连接栏、GA_ROOTOWNER/同 PID 辅助窗口及前景句柄瞬时为空且 Z-order 顶层为全屏 RDP 的情形解析回全屏 RDP 窗口；前景句柄为空的非 RDP 回退区分标记为 `null-foreground`；监听子进程及输入流错误，清理后由后续采样重启；回调按进程身份隔离，忽略旧进程的延迟事件与输出）
├─ activeWindowAwareness.js             # 活动窗口 bounds（win32 经 screenToDipRect 单次归一化为 DIP）到渲染进程 surface platform payload 的转换、去重与续期；`sampleOnce()` 复用在途 `inFlightSample` Promise，`stop()` 无条件释放 provider 并清理 `inFlightSample`；传入 `windowScaleFactor` 时按所属显示器 `scaleRatio` 把平台从 DIP 换算为主窗口 CSS 坐标（混合 DPI），`window.bounds` 仍为纯 DIP 供 PresentationGuard 使用
├─ ipcContracts.js                      # IPC 输入归一化、校验和统一结果对象 helper
├─ breakReminderService.js              # 久坐提醒主进程计时服务：空闲采样、连续活跃时间累计、提醒触发
├─ meetingDetector.js                   # 会议自动隐藏检测：已知会议进程 + UDP 端点数量轮询与防抖状态机
├─ weatherSyncService.js                # 天气感知与时空同步服务主进程：网络请求、缓存、节流和降级
├─ package.json                         # npm 脚本、Electron Builder 配置、依赖声明
├─ playwright.config.js               # Playwright 配置：E2E 目录 test/e2e，串行运行 Electron 用例，CI 下附加 html 报告（open: never）
├─ package-lock.json                    # npm 锁文件
├─ AGENTS.md / .geminirules             # 各 Agent 工具读取的项目指令（Codex、Gemini；本地 CLAUDE.md 被 gitignore，不入库）
├─ CHANGELOG.md                         # 版本变更记录
├─ README.md / readme*.txt              # 用户说明与中英日说明文本，包含体型预览/保存、书法装饰与静修完成音效及演出
├─ push.sh / push.ps1                    # 推送前验证与 Git 推送辅助脚本
├─ build/
│  └─ installer.nsh                     # Windows NSIS 安装器定制脚本
├─ scripts/                             # 项目自动化脚本：npm 命令、打包发布钩子和维护检查
│  ├─ afterPack.js                      # Electron Builder 打包后处理
│  ├─ check_adrs.js                     # ADR 格式检查脚本（`npm run check:adrs`；有 ADR 缺少必需章节时退出码为 1，`test/check_adrs.test.js` 对全部 ADR 做同样的检查）
│  ├─ check-syntax.js                   # 零依赖全仓 JS 语法预检脚本（扫描根目录及 src/scripts/tools/test 下 .js 并执行 `node --check`，由 `ci.yml` 调用）
│  ├─ convert_images.js                 # 图片转换维护脚本
│  ├─ protect-assets.js                 # 皮肤资源加密维护脚本
│  ├─ release-metadata.js               # 零依赖发布元数据校验（SemVer / package.json / package-lock.json / CHANGELOG，支持 `--tag-prefix`）、Release Notes 提取与标准 `SHA256SUMS` 生成脚本
│  ├─ run-tests.js                      # 单元、行为与集成测试统一运行入口 (npm test)
│  ├─ run-integration-tests.js          # 跨模块集成测试独立运行入口 (npm run test:integration)
│  ├─ sync-to-cp.js                     # 沿 main 第一父提交评估并同步完整合并结果，安装目标锁文件依赖并测试；支持纯锁文件冲突自动重生成，`docs/**/*.md`、`AGENTS.md`、`.geminirules` 冲突保留目标分支版本（若仅余 `CHANGELOG.md` 则整条跳过而不写入日志），其余冲突停止批次并从锚点重试（ADR-049）
│  ├─ set-win-icon.ps1                  # Windows 图标处理脚本
│  ├─ verify-macos-executable.js        # 可复用 macOS `.app` 包名、`CFBundleExecutable`、可执行权限与旧执行文件残留校验脚本（支持自定义 `--app-name` / `--legacy-name`）
│  ├─ verify-package-contents.js        # 打包后扫描 app.asar 是否混入禁止路径（如 .agents、.claude、.kiro、.vscode、.skillopt-sleep、AGENTS.md、backups、dist-update-test、output、playwright-report、security-scans、test-results、__pycache__、.env*、证书/私钥文件）或皮肤目录明文 WebP（`src/assets/<skin>/**/*.webp`），`npm run verify:package` 调用
│  └─ verify-signatures.ps1             # 签名/可执行文件校验
├─ src/
│  ├─ index.html                        # 主宠物窗口 HTML
│  ├─ index.css                         # 主窗口样式、全局主题令牌（含相对颜色、--btn-primary-* 共享 CTA 令牌、--focus-ring-color 与 --window-* 独立子窗壳层尺度令牌）、动画和 UI 布局
│  ├─ effects.css                       # 天气与粒子动效独立样式（含 prefers-reduced-motion 对天气层及互动光环/飘字的降级回退）
│  ├─ screensaver.css                   # CP 屏保渲染视觉层：叠加图、暖光与心形粒子动画及减少动态效果回退
│  ├─ context-menu.css                  # 右键菜单样式；固定布局悬浮（左侧玉色光条展开，无横向 translate3d 防右端裁切）、减动效覆盖；中/日文书法标题保留仅视觉隐藏的文字姓名供读屏访问
│  ├─ dialog-bubble.css                 # 对话气泡样式；通过局部 --bubble-accent 令牌区分岳七紫玉与沈九灵玉配色
│  ├─ stat-bar.css                      # 状态进度条独立样式组件（使用 color-mix 从基准属性令牌派生渐变），供状态窗口（status.html）使用
│  ├─ app.js                            # 渲染进程组合根：初始化、game loop、保存、皮肤切换、状态同步；渲染进程巨石文件拆分（ADR-042 Phase R1 起）逐步收敛为薄编排层
│  ├─ i18nHelpers.js                    # 渲染进程 i18n 纯函数辅助：getI18nDictionaries/getCurrentLocale/translateUi/getI18nUi/getDialogues/applyI18n，locale → zh → fallback 回退链，无可变状态
│  ├─ debug.js                          # 开发调试入口：测试交互、屏幕信息等；仅当 `window.electronAPI.debugToolsEnabled` 为真时定义控制台辅助函数。该开关由 `PetWindow` 在未打包运行时通过 `additionalArguments` 下发、`preload.js` 读取；`app.js` 挂载的 `window.__DEBUG_*` 数据对象不受影响，打包版性能基线（`tools/performance`）依赖它们
│  ├─ status.html                       # 独立状态窗口 HTML
│  ├─ status.css                        # 独立状态窗口样式，复用 index.css 的 .xianxia-panel 基类与 --window-* 壳层令牌，包含居中定位、入场动画 panelSlideIn、悬停交互与减动效过渡禁用；书法标题保留可读屏的文字姓名
│  ├─ statusWindow.js                   # 独立状态窗口渲染、BODY_PADDING=16 自适应尺寸测量和 i18n 更新
│  ├─ pomodoro.html                     # 独立番茄钟窗口 HTML
│  ├─ pomodoro.css                      # 番茄钟窗口差异样式，复用 .xianxia-panel 基类、--window-* 壳层令牌与设计令牌（隐藏数字输入框原生微调箭头、呼吸动画仅驱动 transform/opacity 静态阴影），包含表盘“七九”暗金底心（三语深浅一致，含减弱动态模式及进度条/按钮过渡禁用）与静修圆满落印/灵气波纹动效
│  ├─ pomodoroWindow.js                 # 番茄钟窗口渲染、输入、置顶切换、完成态与 Web Audio 铜磬敲钟仪式
│  ├─ settings.html                     # 统一设置窗口 HTML（520×456，3 标签页），使用严格 CSP
│  ├─ settings.css                      # 统一设置窗口样式，复用 .xianxia-panel 基类、--window-* 壳层令牌与设计令牌，包含开关、分段控件（[aria-disabled="true"] 禁用态降噪）、--scale-fill 双色滑块轨道（终点与拇指中心对齐，边框由 --color-jade 派生）、140ms 标签页切换轻入场（settingsTabIn）、水墨滚动条、左右下角「岳清源 / 沈清秋」竖排书法底纹（打开时落笔遮罩扫出，不拦截输入）与减动效覆盖
│  ├─ settingsWindow.js                 # 统一设置窗口渲染、Roving tabindex、滑块实时预览/提交（updateScaleDisplay() 同步与拇指中心对齐的 --scale-fill，拖动期间不接受快照回写）、按控件串行的设置提交与 IPC 失败回读快照、城市异步校验与状态同步
│  ├─ skin-selector.html                # 皮肤画廊独立窗口 HTML，严格 CSP 允许 pet-asset 图片
│  ├─ skin-selector.css                 # 皮肤画廊网格与修仙面板差异样式，复用 --window-* 壳层令牌，包含 skinSelectorPanelIn 面板弹入过渡、:empty 状态栏脱离文档流隐藏（保留 live-region 无障碍树节点）、径向光晕与水墨托影卡片预览底衬、离屏卡片 content-visibility 延迟渲染与减动效覆盖
│  ├─ settings-calligraphy.css          # 选肤与统一设置窗口共用的金色书法标题样式；保留三语标题；此文件不含竖排书法底纹（选肤窗口只用「七九」印，设置窗口底纹见 settings.css），装饰不拦截输入
│  ├─ skinSelectorWindow.js             # 皮肤画廊渲染、实时预览与确定/取消流程、画师名次级展示、键盘关闭与 i18n 更新
│  ├─ update-progress.html              # 更新进度窗口 HTML，使用严格 CSP 和外部资源
│  ├─ update-progress.css               # 更新进度窗口样式
│  ├─ update-progress.js                # 更新进度窗口渲染，通过 textContent 和样式属性更新进度
│  ├─ data/
│  │  ├─ config.js                      # 全局配置：数值、移动、交互、状态等
│  │  ├─ dialogues.js                   # 对话与交互文本
│  │  └─ i18n.js                        # zh / en / ja 多语言字典
│  ├─ pet/
│  │  ├─ Pet.js                         # 宠物实体状态：位置、方向、数值、动作状态；applyScale 接收当前显示器 scaleRatio，按视觉尺寸差锚定脚底并同步移动目标
│  │  ├─ PetRenderer.js                 # 宠物 DOM 渲染、交互事件绑定、拖拽入口（4px 起拖阈值与 `activateDrag()` 二次 `canStartDrag` 守卫、激活后抑制紧随的 `click`，轻点不打断当前动作，见 ADR-004；实例级 `_dragPets` 判定表实时读取各宠物拖拽/待定状态，保证跨宠恢复穿透前无其他拖拽/`.pet:hover`，拖拽期 `leaseMs` 续期节流约 200ms）；仅接受 `(deps = {})` 构造注入 `stage`/`keepPetReachable`/`getVisualScaleForPet`/`canStartDrag`/`electronAPI`；体型预览/回滚时复用现有互动叠加图和气泡更新几何位置，保留动画与气泡到期时间
│  │  └─ SpriteView.js                  # 基于状态的图片帧播放、预加载和切换稳定性处理
│  ├─ systems/
│  │  ├─ AmbientDialogueSystem.js       # 闲聊/状态警告/深夜梦话节奏调度：update(deltaMs) 每帧推进两个计时器（app.js 拆分 Phase R3）
│  │  ├─ InteractionSystem.js           # 双人距离检测、CP 互动、冷却、互动效果（支持注入 { getVisualScaleForPet, getDialogues }）
│  │  ├─ MovementSystem.js              # 移动目标、跨屏行走区域、边界 clamp 和暂停控制；按目标区域 DPI 的视觉尺寸计算平台高度、边界与跨屏落点
│  │  ├─ NurtureSystem.js               # 饥饿、灵力、心情、好感等养成数值变化
│  │  ├─ OfflineReturnSystem.js         # 离线回归结算统一入口：属性衰减/时辰计算/回归气泡/存档，涵盖系统睡眠唤醒与存档加载三条路径（app.js 拆分 Phase R4，注入 now()/isDocumentVisible()/isScreensaverActive() 便于测试）；回归气泡经 scheduleReturnBubbles() 的 1.5s/3s 两条 setTimeout 在触发前重检屏保状态（屏保打断时保留 pendingReturnBubble 并递增 returnBubbleSequenceId 使旧回调失效，全部触发成功即释放），屏保结束（onScreensaverEnd → flushPendingReturnBubble）补发暂存气泡（并在补发前清除残留被抓包气泡以防叠加）；saveCurrentState()（自动保存/退出保存）在保存前刷新 lastVisibleTime，防止长时间使用后退出重开时时辰计算基于陈旧时间戳导致误报；handleOfflineReturn() 用墙钟水位线 `lastOfflineSettledAt` 对 `system-resumed` IPC 与游戏循环 `deltaMs > 60000` 两条唤醒路径去重，同一次睡眠只结算未覆盖的时长（[ADR-019](./decisions/ADR-019-handling-time-jumps-after-system-sleep.md)）；末段唤醒不足 `DECAY_INTERVAL`（如 macOS Dark Wake 之后开盖）但距上次可见已满 1 个时辰且文档可见时，仍补发回归问候并存档刷新 lastVisibleTime
│  │  ├─ PomodoroSystem.js              # 轻量番茄钟倒计时状态机，基于 endAt 推导剩余时间；虽位于 `src/systems/`，只由主进程 `PomodoroService` 加载，任何 renderer 页面都不引入
│  │  ├─ ScreensaverSystem.js           # CP 屏保渲染进程状态机与控制系统 (inactive | entering | performing | caught | runningBack)，复用 StageGeometry 的久坐提醒双宠居中布局并按其跨度扩展氛围层、支持注入 `getDialogues()` 读取被抓包气泡文案；连招采用固定顺序 shareFood → hug → kiss 过滤后循环播放：可用 Overlay >=2 时持续循环至用户输入或静默取消，零或一个时停在中心 idle_waiting；普通输入进入一次性 caught 展示至少 800ms CSS 文本 ! 并回位，caught/runningBack 对重复 input stop 幂等；提示与场景共同应用 DPI 缩放，支持皮肤 Overlay keys 校验跳过、runningBack 目标点 walkArea 夹紧与安全复位；CP 屏保 Overlay 使用 transform: translate(-50%, -50%) 将图片中心对齐场景中点，不依赖素材 intrinsic 宽高比；场景空间检查按体型与目标显示器倍率后的基准宽高适配并保留宽高各 40px 留白，场景缩放不足 0.65 时取消屏保；reset() 末尾触发 onScreensaverEnd（离线回归气泡的补发事件钩子，替代游戏循环 rAF 边沿检测）
│  │  ├─ SkinManager.js                 # 皮肤扫描结果应用、路径注入、回退逻辑；`applySkin()` 用单调递增的 `_applySequence` 与可选 `shouldCommit` 回调抑制被新请求取代的离屏预加载，被取代时返回 `superseded: true` 且不提交到宠物/精灵视图
│  │  ├─ SkinSwitchController.js        # 皮肤切换编排：串行加载与最新待执行请求队列、过时加载回写抑制、default 回退、清除互动覆盖层、回写主进程当前皮肤并触发持久化（app.js 拆分 Phase R2）
│  │  ├─ StageGeometry.js               # 屏幕/可行走区域几何状态持有者：screenInfo 归一化、与移动系统共用显示器归属的视觉缩放查询、支持 DPI 视觉尺寸的双宠居中布局（未传 visualScale 时回退目标区域 scaleRatio）、菜单定位边界、宠物越界修正（app.js 拆分 Phase R2）
│  │  ├─ TimeSystem.js                  # 时间流逝、离线衰减、周期保存（支持 `(deps = {})` 注入 `electronAPI`，保留 `window.electronAPI` 默认回退）
│  │  ├─ WeatherAwarenessSystem.js      # 接收并应用主进程下发的天气和时段抽象 payload
│  │  └─ WindowAwarenessSystem.js       # 缓存活动窗口平台，供移动系统 O(1) 读取
│  ├─ ui/
│  │  ├─ BreakReminderPresenter.js      # 久坐提醒展示编排：取消进行中的自发互动、瞬移面对面并同步 targetX/targetY、暂停移动、按时序显示气泡、20秒自动消失，暴露 isActive()（app.js 拆分 Phase R3）
│  │  ├─ ContextMenu.js                 # 渲染进程右键菜单：支持 `(deps = {})` 注入 `getNurtureSystem`/`showBubble`/`spawnEffect`/`onStatusClick`/`getMenuBoundsForPet`/`getVisualScaleForPoint`/`t`/`electronAPI`；互动期仅排队养成动作、「查看状态」直通，悬停租约续期节流约 2s
│  │  ├─ DialogBubble.js                # 对话气泡（支持 `(deps = {})` 注入 `getDialogues` 访问器，未注入时回退全局 `DIALOGUES`）
│  │  ├─ StatusBar.js                   # 主窗口内嵌状态条（支持 `(deps = {})` 注入 `electronAPI`，保留 `window.electronAPI` 默认回退）
│  │  ├─ WeatherParticleLayer.js        # 局部天气粒子数量限制与节点管理：输入不变时复用节点，配置变化时清除并重建，隐藏或禁用时清理；容器尺寸与 --weather-effect-scale 同步融合显示器 DPI 与宠物体型缩放倍率（50%~150%）
│  │  └─ ScreensaverParticleLayer.js      # CP 屏保爱心氛围粒子与暖光氛围层（每次 mount 清除并重建节点，最多 12 个爱心粒子，跟随场景与目标显示器 DPI 组合缩放，节点上限 <= 20，支持 reduced-motion，CSS keyframe 纯 transform/opacity 动画）
│  ├─ utils/
│  │  └─ windowI18n.js                  # 子窗口共用的 i18n 样板：刷新 `window.t` 与 `data-i18n*`，同步 `data-tooltip` / `aria-label`
│  └─ assets/
│     ├─ icon.ico / icon.icns / icon.png / iconTemplate.png / iconTemplate@2x.png # 应用图标与托盘图标资源（`iconTemplate*.png` 为仓库保留模板文件，不打入 `app.asar`）
│     ├─ calligraphy-*.webp             # 水墨书法题签、纵向暗纹与闲章（中日文 UI 微装饰）
│     ├─ fonts/                         # `index.css` 的 `@font-face` 字体子集（MaShanZheng、ShipporiMincho、YujiSyuku、Charm、CormorantGaramond，woff2）及各自 OFL 许可证
│     ├─ default/                       # 默认皮肤：基础动作、互动动作、双角色行走帧
│     ├─ birds/                         # birds 皮肤：同一资源契约下的替换皮肤
│     ├─ animal_ears/                   # animal_ears 皮肤：兽耳角色皮肤
│     └─ school_au/                     # school_au 皮肤：校园 AU 角色皮肤
├─ test/
│  ├─ *.test.js                         # Node.js test runner：单元与行为测试 (npm test)，含 DisplayService 多屏/迁移/拖拽轮询/鉴权行为单测（displayService.behavior.test.js）等
│  ├─ integration/                      # 跨模块/IPC 轻量级集成测试套件 (npm run test:integration)；通过模拟 IPC 调度、窗口事件记录与 StoreManager 内存存储，验证多窗口状态机、安全拦截与持久化闭环
│  │  ├─ harness/createIntegrationHarness.js # 集成测试统一环境装配（内存 Store、模拟 WebContents、窗口生命周期与 ipcMain 拦截调度）
│  │  ├─ harness.integration.test.js    # 环境装配器契约测试（内存 Store、窗口与 webContents 销毁联动、直接/间接 IPC sender 适配）
│  │  ├─ petScale.integration.test.js   # 体型缩放端到端集成测试（授权校验、设置读取、拖动预览广播、确认持久化、恢复默认与关窗刷盘）
│  │  ├─ skinLifecycle.integration.test.js # 选肤器端到端集成测试（真实窗口双向装配、换肤预览、加载汇报、确认落盘、取消安全回滚与鉴权拦截）
│  │  └─ storage.integration.test.js    # 存储 IPC 白名单、持久化读写与 skinId 强制归一化安全集成测试
│  ├─ e2e/                              # Playwright Electron E2E（共享隔离 userData 的 `helpers/electron.js`：`launchApp`/`closeApp`）：`startup.spec.js`（启动）、`contextMenu.spec.js`（右键菜单）、`breakReminder.spec.js`（久坐提醒）、`skinSelector.spec.js`（选肤画廊三语）、`pomodoroWindow.spec.js`（静修窗口三语）、`settingsWindow.spec.js`（统一设置窗口三语）、`ipcIsolation.spec.js`（子窗 preload 隔离）及 `font.spec.js`（日/英字体配置与英文字体加载验证，可由 `test:font` 独立运行）
│  ├─ helpers/                          # 测试辅助：sourceCorpus.js（统一的主进程源码读取入口）、appSource.js（从无法 require 的 `src/app.js` 中取出真实代码块，供行为测试配合假对象运行）、mockElectron.js（拦截 require('electron') 的替身）、workflowScripts.js（按步骤提取 GitHub Actions 脚本并以共用版本输入用例实际执行，Windows 上经 `WSLENV` 透传变量并转换文件路径，供 `releasePreflightWorkflow.test.js` 与 `buildInstallerWorkflow.test.js` 使用）
│  ├─ test_font.html                    # 手工验证 `html[lang]` 覆盖 CSS 字体变量的静态页面（`07a5927` 引入），不被任何自动化测试引用
│  └─ 覆盖范围：多屏、移动、养成、皮肤、i18n、更新、状态保存、安全和打包校验
├─ tools/                               # 手动运行的本地工具：调试校准和素材处理，不属于打包自动流程
│  ├─ crop_sprite.py                    # 精灵图裁切工具
│  ├─ measure-electron-performance.js   # Electron 性能采样 CLI：参数校验、JSON 输出及 dev/packaged 入口
│  ├─ measure-meeting-udp.js            # 会议应用 UDP 端点观测脚本，用于校准检测阈值
│  ├─ playwright-electron-smoke.js      # Playwright 启动 Electron 的冒烟检查（隔离临时 userData，`npm run qa:electron:smoke`）
│  ├─ performance/
│  │  ├─ electronRunner.js              # Playwright Electron 启动、隔离 profile、环境/进程采样和场景汇总
│  │  ├─ measureStartup.js               # dev 启动探针运行器：隔离重复启动并汇总 clearCache/load 代理指标
│  │  ├─ measureStartupCache.js          # 启动缓存场景的热启动序列（预热一次后重复 5 次采样）
│  │  ├─ metrics.js                     # 帧、Long Task 与分进程 CPU/内存的确定性统计函数
│  │  ├─ probeUtils.js                   # 轮询等待启动探针完成（waitForCompleteProbe）
│  │  ├─ recomputeBaseline.js            # 从原始 runs 独立复算重复样本与天气 CPU 增量
│  │  ├─ scenarios.js                    # 空闲/行走/天气场景驱动及 renderer rAF/Long Task 采样
│  │  ├─ startupProbeMain.js             # 在真实 main.js 前安装无侵入启动计时探针
│  │  └─ validateBaseline.js             # 正式基线协议、组合完整性和进程指标校验
│  ├─ run_trim.py                       # 批量按动画分组切除透明边距脚本；测试及转换备用路径在 Windows 调用 python，macOS/Linux 调用 python3，避免 WindowsApps 商店别名（见 skin-pipeline-guide.md）
│  └─ trim_sprites.py                   # 精灵图透明边裁剪工具
└─ docs/
   ├─ structure.md                      # 本文档
   ├─ GLOSSARY.md                       # 领域词汇表：统一修仙养成、CP 互动、空间感知与伴工情境等领域核心概念与术语规范
   ├─ cp-migration-guide.md             # 更换 CP：角色、素材、对白、互动与独立发布迁移指南
   ├─ performance/                      # Electron 性能采样说明与基线报告（仅追踪 README.md 与基线 Markdown 报告，原始 JSON 被 gitignore）
   ├─ git-workflow.md                   # 统一的 Git 提交、推送与发布流程
   ├─ release-code-signing.md           # 代码签名说明
   ├─ skin-pipeline-guide.md            # 皮肤素材处理标准流程（PNG 转 WebP、透明通道与画幅归一化）
   ├─ security_best_practices_report.md # 安全最佳实践审查报告
   ├─ skin_assets_requirements.*        # 皮肤资源命名和尺寸要求
   ├─ decisions/                        # 架构决策记录 ADR
   ├─ plan/                             # 功能规划和任务拆分
   └─ archive/                          # 已归档计划、交接、历史 review、故障排查记录（troubleshooting.txt）和本地更新测试配置
```

## 3. 运行时关键机制

### 3.1 主进程职责

`main.js` 仅是极简系统层入口：完成 `app.requestSingleInstanceLock()` 单实例锁与 QA userData 目录配置后调用 `AppLifecycle.init(app)`。`src/main/AppLifecycle.js` 收敛为薄编排层，在 `app.whenReady()` 内按依赖顺序对各 `init(deps)` 模块接线；下述具体职责由对应的服务/窗口/控制器模块承担（详见第 2 节目录树与 [ADR-042](./decisions/ADR-042-main-and-renderer-module-decomposition.md)）：

- 创建透明、无边框、可置顶的主宠物窗口（`windows/PetWindow.js`，含点击穿透与置顶守卫）。
- Windows 前台 `mstsc` / `msrdc` 全屏时，复用窗口感知采样撤销宠物置顶并临时隐藏原生窗口及可见置顶子窗口，守卫与重复启动均不得重新抬升；退出全屏、最小化、切回本地应用或任一桌宠子窗口获得焦点（采样会跳过桌宠自身前台窗口并落到其下的 RDP）后用 `showInactive()` 恢复仍存在的窗口（抑制期间经托盘关闭的状态面板会移出恢复列表，托盘把因 RDP 临时隐藏的面板视为已打开），保留 renderer 的手动/会议/番茄钟隐藏状态。暂时采样失败或进程名瞬时为空维持保护，采样侧同步将连接栏 `BBarWindowClass`、同 PID 辅助/无标题栏全屏窗口及前景瞬时为 `NULL` 且顶层为全屏 RDP 的情形归并至全屏 RDP 窗口；窗口感知行走关闭及休眠恢复后仍保留采样，未改变 macOS 全屏 Space 策略（[ADR-018](./decisions/ADR-018-always-on-top-reliability.md)、[ADR-030](./decisions/ADR-030-window-awareness.md)）。
- 创建独立状态窗口，并通过 IPC 接收渲染进程上报的数据（`windows/StatusWindow.js`）。
- 创建独立番茄钟窗口，管理倒计时生命周期、置顶切换、上次时长偏好和桌面宠物的临时隐藏/恢复（`windows/PomodoroWindow.js` + `services/PomodoroService.js`）。
- 创建统一设置窗口，提供“外观 / 陪伴 / 系统”三标签页集中配置体型、选肤快捷跳转、界面感知、天气同步及城市地名解析（Geocoding）、久坐提醒及间隔、高甜屏保及等待、三语切换与开机自启（`windows/SettingsWindow.js` + `services/SettingsService.js`，见 [ADR-050](./decisions/ADR-050-unified-settings-window.md)）。
- 维护精简后的系统托盘菜单，保留实时控制（显示/隐藏、暂停/恢复走动、重置位置、多屏切换）、状态/专注/选肤入口、`⚙️ 设置…`、检查更新与退出（`TrayManager.js`，其 `init(deps)` 的回调实现分散在各服务模块）。
- 使用 `electron-store` 保存宠物状态、当前皮肤、语言、位置、开机启动偏好等数据（`services/StoreManager.js` + `services/StorageIpc.js`，key 常量集中于 `src/main/constants.js`）。
- 计算多显示器虚拟桌面范围与每块屏幕的可行走区域，并合并显示器指标突发事件、桥接 min/max 尺寸约束（`DisplayService.js`，底层复用 `displayBounds.js`/`displayFit.js`）；macOS 主窗仅覆盖当前宠物所在屏幕，`walkAreas` / `taskbarPlatforms` 仅基于该屏计算（避免混合 DPI 缩放后其他屏幕的幽灵行走区与 Dock 平台泄漏），`displays` / `adjacentDisplays` 仍覆盖全部屏幕。
- 管理点击穿透：默认让窗口不阻挡桌面操作，在宠物、菜单或状态条悬停时恢复鼠标事件（`windows/PetWindow.js`）。
- 监听 `powerMonitor` 睡眠/唤醒事件，向渲染进程同步真实时间差（`services/BreakReminderController.js`，用于修复 macOS 睡眠期间时间冻结的问题）。
- 低频检测已知会议应用，在检测到 Teams 等会议活动时自动隐藏桌宠、会议结束后恢复（`services/MeetingDetectorController.js` + `services/PetVisibilityService.js`，底层复用 `meetingDetector.js`）；桌宠可见性由 `PetVisibilityService` 按 `manual > meeting > pomodoro` 优先级统一仲裁，各隐藏来源相互独立。
- 在退出前请求渲染进程做最后一次状态保存，降低异常退出造成的数据丢失（`services/FinalSaveService.js`）。

### 3.2 渲染进程职责

`src/app.js` 收敛为组合根，编排宠物运行逻辑（几何、皮肤切换、久坐提醒展示、闲聊/梦话、离线回归等逻辑已分别拆入 `systems/StageGeometry.js`、`systems/SkinSwitchController.js`、`ui/BreakReminderPresenter.js`、`systems/AmbientDialogueSystem.js`、`systems/OfflineReturnSystem.js`，见 [ADR-042](./decisions/ADR-042-main-and-renderer-module-decomposition.md)）：

- 初始化两个宠物实体、渲染器、移动系统、养成系统、交互系统、时间系统和皮肤系统。
- 通过 `requestAnimationFrame` 驱动 game loop。
- 每帧按顺序处理移动、养成、互动、DOM 更新和 SpriteView 动画帧。
- 在游戏循环处理异常大的 `deltaMs` 或收到主进程的唤醒 IPC 时结算离线衰减，并限制物理 `deltaMs` 避免碰撞/飞出屏幕。
- 处理主进程广播的屏幕信息、语言变化、皮肤变化、显示/隐藏等事件。
- 定期保存状态，并在退出前执行 final save。
- 渲染层模块边界约定：新增或改造的渲染层模块统一采用 `(deps = {})` 构造约定，由组合根 `src/app.js` 显式注入 `electronAPI` 与稳定访问器（`translateUi`、`getI18nUi`、`getDialogues` 等），仅保留 `window.electronAPI` / 全局 `DIALOGUES` 默认回退以兼容 fake-DOM 单测，构造函数一律只接受 deps 对象（不再支持旧位置参数），禁止跨模块直接改写宠物实例或兄弟 UI 模块的内部字段（[ADR-042](./decisions/ADR-042-main-and-renderer-module-decomposition.md)）。

天气 IPC 订阅在异步语言初始化前建立；若 `WeatherSyncController` 的首次 `weather-update` 早于 `WeatherAwarenessSystem` 创建，`app.js` 会暂存该 payload 并在系统就绪后立即应用，避免首次天气粒子状态丢失。

`WeatherParticleLayer` 只在天气类型、降水强度、风力强度或宠物数量变化时清除并重建粒子层，其余时间复用已有 DOM 节点；显示器缩放与互动状态不触发重建，由每帧调用的 `positionGroups()` 更新粒子组位置、尺寸与 `--weather-effect-scale`（互动期间第一组粒子覆盖两只宠物、第二组隐藏），并按属性跳过未变化的样式写入（宠物行走时只更新 `transform`）；隐藏、禁用、开启减少动态效果或没有有效宠物时清理节点（[ADR-012](./decisions/ADR-012-render-performance-optimization.md)）。`ScreensaverParticleLayer` 每次 `mount()` 清除并重建节点，最多生成 12 个爱心粒子，通过 CSS keyframe 动画控制 `opacity` 与 `transform`，减弱动态效果开启时不生成爱心粒子。两者均未实现预分配对象池。

天气网络请求通过 Electron 的系统代理与证书信任链发送；为兼容 Windows 上经 Zscaler 检查的较慢首个响应，`weatherSyncService.js` 的超时为 10 秒，超过该时间才降级为无天气粒子的安全状态。
`WeatherSyncController` 会按城市坐标短期保存最近一次成功的天气 payload；桌宠重启时先回放匹配的缓存再后台刷新，若首个请求在企业代理或瞬时超时下暂时降级，会保留已回放的效果而不清空；首次运行尚无缓存时，控制器会在冷启动请求降级后清除失败缓存并自动重试一次，以适配 Zscaler 首次握手慢、后续连接快速的行为。无论冷启动还是周期刷新，只要最终请求返回降级（包括保留旧缓存的情况），控制器都会改用 `FALLBACK_TTL_MS`（10 分钟）短周期 `setTimeout` 重试并在到期时重置服务层失败缓存，而非等满 `refreshIntervalMinutes`（60 分钟），待恢复成功后再切回正常刷新周期。

### 3.3 宠物实体与渲染

宠物相关代码分为三层：

- `Pet.js`：保存宠物状态，包括坐标、方向、当前动作、养成数值、拖拽/暂停等运行时状态。
- `PetRenderer.js`：创建和更新 DOM，处理拖拽、点击、菜单触发、状态条挂载和渲染层事件。
- `SpriteView.js`：根据宠物状态选择图片资源，预加载关键帧，并稳定处理帧切换，避免状态变化时出现空白或错帧。

### 3.4 移动与多显示器

多屏支持由主进程和渲染进程协作完成：

- `DisplayService.js` 读取 Electron `screen` 信息并设置主窗口覆盖虚拟桌面。
- `displayBounds.js` 将各显示器 `workArea` 转为相对主窗口的 `walkAreas`；`StageGeometry` 使用其中的主屏标记计算托盘重置位置，确保 Windows 多屏环境回到主屏中部。
- `displayFit.js` 将 `display-added`、`display-removed` 和 `display-metrics-changed` 的短时间连发合并为一次窗口适配，避免 macOS 数位板驱动等场景下出现多次可见 resize。
- `MovementSystem` 根据 `walkAreas` 选择目标点、跨屏移动、边界修正和不可达区域回退（[ADR-022](./decisions/ADR-022-multi-display-support-boundary.md)）。目标范围与完整边界判定使用候选显示器的 `pet.size * scaleRatio`；平台在每个候选 `walkArea` 内按该屏 DPI 计算脚底高度和可达交集，不依赖活动窗口平台携带 DPI。`_getSeamLayout()` 按布局缓存可达范围、首尾严密相接且具备共享横轴可达通道 `[corridorMin, corridorMax]` 的水平/垂直相邻接缝（`_getAxisSeamCorridor()`，排除重叠区间与纯对角接触）以及多屏最短路 `nextHopMatrix`（随 `_ensureAreaCaches()` 失效重建）；跨屏行走时 `_resolveCrossDisplayStep()` 与 `_applySeamGate()` 就地更新 `_navState` 实现帧内零对象与零闭包分配（[ADR-012](./decisions/ADR-012-render-performance-optimization.md)），引导斜向或三屏串联及表面平台跨屏路径对齐接缝出入口公共通道，并在合法跨接缝期间（`canStraddleAdjacentWalkAreas()`）将坐标钳制于 `[seamMin, seamMax] × [corridorMin, corridorMax]` 而跳过单屏裁剪，消除不等高/不等宽屏幕不可见空洞越界与最近点裁剪反向弹回循环（分离显示器仍由 `bridgeToTargetArea()` 桥接目标可达范围）；位置步进、桥接或裁剪完成后（及 `idle → walking` 起走结合接缝首跳 `step.x - pet.x` 时）统一由 `_syncPetDirection()` 按实际水平位移同步 `direction`（纯垂直位移保留原朝向），保持缩放、取消回滚及后续行走的几何约束一致。
- `StageGeometry.getVisualScaleForPet()` 委托 `MovementSystem.getMovementScaleForPet()` 共用显示器归属：优先匹配能容纳完整视觉边界的 `walkArea`；脱离单屏完整边界后无条件匹配活跃接缝并将归属限制在接缝两侧屏幕内（避免 `< 1` 分数倍率下未缩放中心越界误回退默认 `1.0` 或邻屏比例），非接缝过渡时回退原逻辑中心判定，且在跨越相连混合 DPI 接缝而较大倍率会使视觉边界超出公共通道或邻屏末端时限制为接缝较小倍率 `activeSeam.minScale`。
- 当显示器布局、缩放或窗口位置变化时，主进程重新发送屏幕信息，渲染进程调用可达性修正逻辑把宠物拉回有效区域。

### 3.5 Surface Awareness

Surface Awareness 的窗口平台设计背景记录在 [ADR-030](./decisions/ADR-030-window-awareness.md)。

- `activeWindowProvider.js` 定义主进程的活动窗口采样接口。Windows 通过启用 `PER_MONITOR_AWARE_V2` 线程 DPI 上下文的 PowerShell/User32 辅助逻辑统一读取物理像素级前台窗口与显示器矩形；macOS 由 `createMacActiveWindowProvider` 运行 `pmset -g assertions`（仅在开启窗口感知时启用，`WindowAwarenessService` 每 30 秒采样一次），存在 `PreventUserIdleDisplaySleep` 断言（全屏视频、演示等）时上报 `isFullScreen: true`，不读取窗口 bounds；其他平台返回不可用兜底。
- `activeWindowAwareness.js` 在 `win32` 采样时通过 `WindowAwarenessService` 注入的 `screen.screenToDipRect(null, rect)` 将物理像素 bounds 一次性转为 DIP，再由 `displayBounds.getActiveWindowPlatformRelativeToBounds()` 按所属显示器的 `scaleRatio`（`display.scaleFactor / windowScaleFactor`，`windowScaleFactor` 来自 `DisplayService.getActiveWindowScaleFactor()`）把平台矩形从 DIP 换算为主窗口 CSS 坐标并附带 `scaleRatio`（混合 DPI 下与 `walkAreas` 一致），同时将 DIP 坐标的 `window.bounds` 保留在共享 `lastPayload` 中供 `PresentationGuard` 直接比较，并在 IPC 发送前去重；主进程会按采样间隔刷新未变化 payload 的 `sampledAt`，避免 renderer 侧平台 TTL 在窗口长期不变时过期。
- `displayBounds.js` 负责平台几何换算，并和多显示器 walk area 换算保持在同一边界模块中；它还会从 `display.bounds` 和 `display.workArea` 推导底部横向任务栏平台。
- `preload.js` 只向渲染进程暴露安全的 `getActiveWindowInfo()` 和 `onActiveWindowInfo(callback)` API。
- `src/systems/WindowAwarenessSystem.js` 在渲染进程缓存最新 IPC payload，并为 game loop 提供 O(1) 的 `getCurrentPlatform()` 读取。
- `DisplayService.js` 通过 `screen-info` 将 `taskbarPlatforms` 发送给渲染进程（支持 Windows 和 macOS 底部 Dock），不经过活动窗口采样轮询。主进程在 `did-finish-load` 时就会发送首个 `screen-info`，而 preload 不缓冲事件，所以 `src/app.js` 在第一个 `await` 之前订阅 `onScreenInfo` 并缓存最新值，待 `StageGeometry` 与 `MovementSystem` 就绪后回放一次，之后的更新直接应用。`onSaveBeforeQuit` 不提前订阅：状态尚未加载时保存会用默认值覆盖存档，退出保存超时（2.5 秒）后放弃更安全。
- `MovementSystem` 通过 `setSurfacePlatforms()` 接收活动窗口平台和任务栏平台，只在 idle 宠物选择新目标时使用可达平台；窗口平台优先，任务栏平台低频出现。宠物走上活动窗口顶部或任务栏平台后，有较高概率（默认 70%）在下一次 idle 选点时继续沿着当前边缘行走。不可用、禁用、过期、最小化、最大化、全屏，以及平台附近宠物放不下的情况，都会回退到普通显示器 walk area。

### 3.6 养成系统

`NurtureSystem` 负责宠物的数值变化。当前核心数值包括：

- 好感：影响互动解锁和互动效果。
- 饥饿：随时间下降，喂食、互动和异常状态会改变它。
- 灵力：随时间下降，可通过修炼或互动恢复。
- 心情：受饥饿、灵力、交互和主动照顾影响。

`TimeSystem` 负责时间差计算和离线衰减。应用重启后会根据上次保存时间计算离线变化，并将结果应用到宠物数值；存档中的属性值只接受有限数值并钳制到 `0–100`，否则保留默认值。`OfflineReturnSystem.handleOfflineReturn` 是唤醒、存档加载与游戏循环时间跳跃三条路径的统一入口，衰减时长统一封顶 `CONFIG.MAX_OFFLINE_MS`（7 天）。

### 3.7 双人互动

`InteractionSystem` 每帧检测两个宠物的距离。距离进入互动阈值后，根据好感、冷却时间和当前动作状态触发互动。

主要特点：

- 拖拽中不触发互动，避免误判。
- 互动动作会锁定双方动作状态，避免移动系统立即覆盖。
- 互动有全局冷却，防止短时间重复触发。跨屏迁移与重置位置用 `interrupt()` 打断互动：正在互动时补满一个冷却，否则保留剩余冷却，不会像 `cancel()` 那样清零。
- 互动触发距离为 `CONFIG.INTERACTION_DISTANCE` 乘两只宠物所在显示器 `visualScale` 的平均值，防交叠间距 `getMinimumInteractionXDistance()` 取两只宠物 `size * visualScale` 的较大值（[ADR-022](./decisions/ADR-022-multi-display-support-boundary.md)）。夜间进入触发距离后有 50% 概率跳过本次互动，跳过时设置半程冷却（`INTERACTION_COOLDOWN * 0.5`），避免 60Hz 下下一帧立即重掷。
- 对话气泡由 `DialogBubble` 渲染，文本来自 `dialogues.js` 和 i18n 字典；普通气泡限制长英文宽度、允许换行，具备顶部视口碰撞感知与自动向下翻转（`.dialog-bubble--flipped`），并在与现有普通气泡重叠时向外（朝上时向上，朝下时向下）错开。碰撞检测包含另一宠物相反朝向的气泡，通过 `getPlacementRect()` 排除气泡入退场动画变换，并依父级显示缩放换算布局与堆叠偏移；缺少布局度量的假 DOM 回退到 `getBoundingClientRect()`（[ADR-024](./decisions/ADR-024-i18n-multilingual-support.md)）。

### 3.8 皮肤系统

皮肤目录遵循同一资源契约：

```text
src/assets/{skinId}/
├─ left.webp / right.webp
├─ left_sleep.webp / right_sleep.webp
├─ left_hungry.webp / right_hungry.webp
├─ left_eat.webp / right_eat.webp
├─ left_cultivate.webp / right_cultivate.webp
├─ left_pat.webp / right_pat.webp
├─ kiss.webp / hug.webp / cultivate.webp / shareFood.webp / throwup.webp
├─ yueqi/
│  └─ walk_left01.webp ... walk_right04.webp
└─ shenjiu/
   └─ walk_left01.webp ... walk_right04.webp
```

`services/SkinService.js` 扫描 `src/assets/` 下的皮肤目录并分别维护已确认皮肤与预览目标；托盘菜单只负责打开选肤窗，`switch-skin` 事件由 `SkinService` 在选肤窗预览、确认与取消时发往主窗口；`SkinManager`/`SkinSwitchController` 在渲染进程内应用皮肤路径并更新 `Pet`、`PetRenderer` 和 `SpriteView`；`SkinSwitchController` 维护串行切换队列，在慢加载或连续预览时丢弃过时请求的回写并保留最新待执行请求，且在试穿预览（`isPreview: true`）期间不回写 `setCurrentSkin` 也不触发写盘；主进程在 `StorageIpc.js` 的 `save-data` 边界对 `petState.skinId` 执行强制钳制，杜绝每分钟自动保存、离线衰减与退出保存泄漏未确认的试穿皮肤；确认提交时对加载状态作仲裁并完成正式持久化与托盘/番茄钟同步，取消操作可靠回滚至原皮肤。

`SkinManager` 换肤时启用 `SpriteView.attach` 的 `validateRequired` 校验，区分必要立绘/走动帧与可选状态动作图片：必要资源加载失败时先恢复上一套成功应用的宠物立绘、走动帧、图片比例、状态图片和叠加层路径，并通过默认挂载重置动画缓存；`SkinManager.currentSkinId` 仅在加载成功后更新。原加载错误继续传递至 `SkinSwitchController` 和主进程，确认失败时保持已确认皮肤及存档不变；回选已确认皮肤也校验本次预览结果，可选动作图片缺失继续降级。应用初次挂载默认图片仍允许降级，避免图片损坏阻断启动。选肤器使用现有多语言错误提示显示确认失败。

重复打开仍在进行的选肤会话时，`SkinSelectorWindow` 保留会话原皮肤，并以 `resetSelection: false` 刷新画廊，避免覆盖渲染端当前预览高亮；新会话才初始化原皮肤与卡片选择。

每次试穿由主进程生成独立 `requestId`，通过 `switch-skin` 选项下发并由 `report-skin-loaded` 结果回传；仅当前预览请求的结果可解锁确认。换肤或取消会清理旧等待，确认在提交前再次检查请求与发件窗口，避免同一皮肤的旧回报或已取消会话覆盖新选择。预览期间拒绝迟到的 `set-current-skin` 回写。

选肤器采用普通窗口层级（不置顶、允许最小化），不监听 `blur` 自动关闭，也不依赖托盘活动计时器。切换工作窗口、打开 Windows 托盘隐藏图标区或桌宠菜单时保留窗口及试穿状态；再次通过托盘打开会恢复已最小化的同一窗口并保留高亮。`TrayManager` 使用系统原生 `setContextMenu()` 挂载菜单（Windows 上另行监听 `click` 调用 `popUpContextMenu()`，使左键与右键均可打开同一菜单）。确定提交，取消或主动关闭回滚；原生窗口 `close` 事件与程序关闭共享防重入状态，确保系统关闭窗口也撤销未确认预览。

`get-available-overlay-keys` 未传皮肤编号或传空字符串时，默认查询主进程已确认皮肤的互动素材，避免临时试穿状态影响默认查询。

### 3.9 多语言系统

多语言由 `src/data/i18n.js` 统一维护，目前包含中文、英文和日文。

- 主进程维护当前语言，并把托盘菜单、tooltip、更新弹窗等文本翻译到对应语言。
- 渲染进程通过 `window.t()` 和 `data-i18n` 刷新主窗口 UI。
- 独立状态窗口保存 `lastRenderData`，语言变化时可用当前状态重新渲染。
- 独立番茄钟窗口使用 `data-i18n` 和 `data-i18n-title` 刷新标题、按钮、完成台词和置顶按钮说明。
- `preload.js` 暴露 `getLocale`、`setLocale` 和 `onLocaleChange` 等 IPC API。
- 日语排版在 `src/index.css` 中区分展示与正文：本地切片的 `Yuji Syuku` 用于 `--font-display`，保留 `Shippori Mincho` 用于 `--font-body`，使仙侠题字有行书笔势而不牺牲小字号可读性。`src/assets/fonts/YujiSyuku-OFL.txt` 随字体资源保存 SIL Open Font License 1.1 及版权声明。
- 英文展示与跨语言数字排版同样采用本地切片 OFL 字体：`html[lang="en"], html[data-locale="en"]` 将 `--font-display` 覆盖为 `Charm`（`Charm-Subset.woff2` / `Charm-OFL.txt`）；`--font-numeric` 绑定 `Cormorant Garamond`（`CormorantGaramond-Subset.woff2` / `CormorantGaramond-OFL.txt`）并配合 `tabular-nums lining-nums`，为番茄钟、状态数值与设置缩放百分比提供零抖动的古典衬线数字；`--font-body` 补充 `Songti SC`、`STSong` 与 `Hiragino Sans GB` 以改善 macOS 中文回退观感。

### 3.10 更新系统

`updateManager.js` 封装更新流程：

- 下载完成后必须同时取得本地安装包路径和 SHA-512 元数据，并在安装确认前完成 Base64 或 Hex 摘要比对；任何缺失、不可读或不匹配情况都按 `integrity-check-failed` 终止，同时写入更新日志并弹出错误提示（`updateErrIntegrity`），成功下载本身不等于可信更新。

- Windows 主要走 `electron-updater` 和 GitHub Releases。
- macOS 包含手动更新提示和可执行文件名处理；默认优先经 `electron.net.fetch`（不可用时回退 `globalThis.fetch`）请求 GitHub Releases 并统一附加 `Accept` 与 `User-Agent` 请求头，使用 `AbortController` 固定在 15 秒后中止，所有成功与失败路径都会清理定时器，超时后恢复托盘入口以允许重试，同时初始化 `electron-log` 并捕获 `shell.openExternal` 异常。
- 支持检查中、下载中、下载完成、无更新、错误等状态；`download-progress` 仅在进入下载状态或清除错误时刷新托盘菜单，避免按分片高频重建。
- 主进程会展示可见的更新进度窗口，并通过 `updateProgressPreload.js` 的最小 IPC 通道同步进度和托盘菜单状态。
- 404 或 release 元数据缺失（仅匹配 `statuses` 与 `messages`，忽略 `stack` 中的行号如 `:404:`）会被归类为"已是最新/暂无更新"一类的可理解提示，而不是直接暴露底层错误。
- `electron-updater` 在检查或下载失败时会先 `emit('error')` 再 reject 同一个错误对象；`handleError` 按错误对象身份去重，同一次失败只记一次日志、只弹一次错误框。

### 3.11 久坐提醒

`breakReminderService.js` 负责久坐提醒的核心计时逻辑：

- 使用 `powerMonitor.getSystemIdleTime()` 低频采样（默认每 30 秒），不监听键盘/鼠标事件。
- 当连续活跃时间达到配置间隔（默认 60 分钟）时触发提醒。
- 用户空闲超过 `idleResetMinutes`（默认 5 分钟）时自动重置计时器。
- 系统锁屏/挂起/恢复事件也会重置计时器。
- 提醒触发前经过 `PresentationGuard`（`break-reminder` 模式）检查，命中则延后 60 秒重试：
  - 未开启窗口感知时采样为 `disabled`，守卫放行；但 Windows 全屏 RDP 原生隐藏主窗口期间，`BreakReminderController` 先以 `fullscreen-rdp` 推迟，避免提醒发往不可见窗口。
  - macOS：开启窗口感知时每 30 秒读取 `pmset -g assertions`，存在 `PreventUserIdleDisplaySleep` 断言（全屏视频、演示等）时按 `fullscreen` 推迟；provider 不可用或尚无采样时放行（不请求辅助功能权限）。
  - Windows：检查前台窗口是否全屏；非最大化窗口覆盖显示器工作区（`display.workArea`）时视为演示窗口。活动窗口采样已在 `WindowAwarenessService` 中以 `screen.screenToDipRect(null, rect)` 将物理矩形一次性归一化为 DIP（首参 `null` 让 Electron 按窗口所在显示器换算），`PresentationGuard` 直接使用统一后的 DIP 坐标进行比较，不再对同一矩形二次缩放或转换。
  - 不保存窗口标题、进程名或 URL。
- 渲染进程收到提醒后：两个小人瞬移到主显示器中心面对面站立，显示随机对话气泡，20 秒后自动消失或点击小人提前关闭。
- 配置通过 `electron-store` 持久化，统一设置窗口的「陪伴与守护」标签页提供开关和间隔（30/45/60/90/120 分钟）选择。

### 3.12 会议自动隐藏

`meetingDetector.js` 负责主进程侧会议状态检测，设计背景记录在 [ADR-035](./decisions/ADR-035-meeting-auto-hide.md)。

- Windows 优先使用 `tasklist /fo csv /nh` 获取当前已知会议应用 PID；若 `tasklist` 被权限策略拒绝，则回退到 `powershell.exe Get-Process` 仅查询已知会议应用进程名。随后用 `netstat -ano -p udp` 统计当次 PID 的 UDP 端点数量；若 `netstat` 被权限策略拒绝或返回失败，则将本次 UDP 状态标记为 unknown，让状态机保留当前会议隐藏状态并避免轮询日志刷屏。PID 只用于当次采样关联，不写死。
- macOS 使用 `pgrep -x` 和 `lsof -a -nP -i UDP -p <pid> -Fn` 做同类检测（显式指定 `-a` 确保目标 PID 与 UDP 协议条件按交集匹配，排除非网络文件与其他进程 UDP 端点）；`pgrep` 退出码非 `1`（含 `> 1`、`ENOENT`、超时/信号）统一标为 `isUnknown: true`，且 `MeetingDetectorController.startMeetingDetector()` 在检测器已运行时幂等返回。
- 默认每 5 秒采样一次。当前 Windows Teams 实测基线为未开会 `0, 2`，会议/共享中 `0, 6`，MVP 阈值为任一同名进程 UDP `>= 5`，连续 2 次命中后判定会议中。
- 低于阈值持续 15 秒后判定会议结束，避免短暂网络波动导致桌宠闪现。
- `services/PetVisibilityService.js` 使用独立的 `meetingHidden` 状态标记，与手动 `petHidden` 分离。用户通过托盘手动显示桌宠时会清除会议自动隐藏状态；用户手动隐藏的桌宠不会在会议结束后被自动显示。渲染端通过 `isPaused = !isVisible || isUserPaused` 计算有效暂停，会议开始/结束仅切换可见性，不覆盖用户主动设置的暂停走动状态。
- 检测边界仅限进程名和 UDP 端点数量，不读取会议标题、窗口标题、浏览器 URL、音视频内容或屏幕内容。
- `tools/measure-meeting-udp.js` 可用于后续校准不同 Teams 版本的阈值。

### 3.13 轻量番茄钟

轻量番茄钟是本地陪伴型倒计时功能，不是监督型专注检测。设计计划记录在 [cangqiong-pomodoro-plan.md](./archive/cangqiong-pomodoro-plan.md)。

- `src/systems/PomodoroSystem.js` 是纯倒计时状态机（只由主进程 `PomodoroService` 加载），使用 `startedAt`、`durationMs` 和 `endAt` 推导 `remainingMs` 与 `progress`，避免依赖 interval 累计。
- `windows/PomodoroWindow.js` 拥有番茄钟窗口生命周期、`services/PomodoroService.js` 拥有会话状态机：托盘入口打开/聚焦窗口，IPC 负责开始、停止、关闭、读取状态和切换置顶。
- 窗口使用 `src/pomodoro.html`、`src/pomodoro.css` 和 `src/pomodoroWindow.js`，视觉上复用状态窗口和右键菜单的玉色玻璃系统。
- 分钟输入默认使用 `electron-store` 中的 `lastPomodoroMinutes`，首次使用或非法输入时回退到 25 分钟，并将单次时长限制在安全范围内。
- 专注开始时，主进程记录 `pomodoroFocusSnapshot.wasPaused`，设置独立的 `pomodoroPetHidden` 覆盖态，隐藏桌面宠物并暂停移动；完成、手动停止或关闭窗口后恢复到专注前的隐藏/暂停状态，渲染端有效暂停计算保证专注前已暂停的小人不会被恢复显示误唤醒。
- 番茄钟窗口的生命周期管理（包括窗口状态 IPC 响应与专属置顶状态 `alwaysOnTop`）完全独立封装在 `src/main/windows/PomodoroWindow.js` 中。
- 番茄钟窗口内的宠物不是主窗口 DOM 迁移，而是根据当前皮肤显示素材：初始页使用 `left_cultivate.webp` / `right_cultivate.webp`，倒计时页使用 `cultivate.webp`，完成页使用 `kiss.webp`，缺失时回退到 `assets/default/`。
- 置顶状态只影响番茄钟窗口；主透明桌宠窗口仍沿用自己的置顶守卫策略。
- 隐私边界：番茄钟不检查前台窗口、不读取窗口标题、不读取浏览器 URL、不扫描进程、不记录用户使用的软件或网页。

### 3.14 天气感知与时空同步

`weatherSyncService.js` 与 `WeatherAwarenessSystem.js` 构成了桌宠的天气与本地时段感知系统，设计约束记录在 [ADR-038](./decisions/ADR-038-weather-sync.md)。

- **本地时段感知**：无需网络，根据本地系统时间计算五个阶段（`morning`, `day`, `dusk`, `evening`, `night`）。
- **无打扰休眠**：处于 `night`（00:00 - 04:59）且状态为 `idle` 时，宠物自动切换至睡觉动作，不触发消耗与养成惩罚；大幅降低夜间主动双人互动概率。
- **天气与地理服务**：默认关闭以保护隐私；开启后基于 Open-Meteo 免 Key 接口，通过 `weatherSyncService.js` 发起。在城市地名解析 (Geocoding) 时内置 `WELL_KNOWN_CITY_ALIASES` 词典预转国际大都市中英简称，并采用 `count=10` 多候选结合 `population` (常住人口) 降序择优；获取天气数据后在主进程清洗温度、WMO 天气代码、降水、雨量、阵雨、降雪、风速、风向和阵风字段。
- **城市设置与统一设置 UI**：由沙盒化统一设置窗口（`settingsWindow`）“陪伴”标签页承担城市输入与即时/预编辑校验；用户输入后由主进程 `SettingsService` + `WeatherSyncController` 发起地名解析（Geocoding）并回传状态反馈，避免直接暴露底层 `config.json`；窗口在打开、恢复或聚焦期间保持 `pop-up-menu` 置顶以防止外部常规或全屏应用遮挡，同时位于 `screen-saver` 级主桌宠窗口之下，在失焦（`blur`）、最小化或隐藏时立即回落普通层级（若唤醒后未实际持焦则在 180ms 后回落；窗口形态由 [ADR-039](./decisions/ADR-039-city-setting-ui-window.md) 演进整合至 [ADR-050](./decisions/ADR-050-unified-settings-window.md)）。
- **局部天气渲染**：渲染进程收到天气特征（如 `rain`, `snow`, `clear`, `windy`, `thunderstorm`, `heat`）和时段后，通过 `data-weather` 和 `data-time-phase` 保留状态语义；雨雪、大风、雷暴和高温使用 `WeatherParticleLayer` 在桌宠附近创建有上限的局部粒子组，粒子容器尺寸、单体大小及关键帧位移距离通过 `--weather-effect-scale` 同步融合显示器 DPI 倍率与宠物体型比例（`pet.size / CONFIG.PET_SIZE`，50%~150% 实时跟随且不重建 DOM 节点）。雷暴表现为雨粒子叠加低频局部闪电（当主天气为 `thunderstorm` 时，系统与粒子层将 `windIntensity` 自动归一化为 `'none'`，不再叠加刮风风痕，避免画面要素过多变得杂乱），大风仅在非雷暴状态下表现为风痕粒子；非降水天气达到 33°C 时归一化为炎热 (`heat`)，表现为自底向上升腾的清透白银阳炎折射流线与底座 (`top: 94%~100%`) 真实呼吸热辐射场，同时配合中英日三语 `weather_heat` 专属对话台词。动画交给 CSS `transform`，切换、隐藏或禁用时立即清理。天气效果不改变整屏亮度、对比度或饱和度。
- **高温光晕缩放**：底座光晕宽度使用相对粒子容器的 108% / 92%，容器已包含体型与 DPI 倍率，百分比宽度不再乘 `--weather-effect-scale`；像素高度、模糊半径和动画位移继续按该变量缩放。
- **刮风强度分档**：`WeatherAwarenessSystem` 仅依据平均风速判断，低于 3.4 米/秒无风粒子；达到 3.4、5.5、8 米/秒时分别使用 `light`、`normal`、`heavy` 三档。Open-Meteo 输入单位为 km/h，对应阈值 12.24、19.8、28.8；阵风不参与分档，雷暴继续隐藏风粒子。
- **静默降级策略**：遇到网络不通、DNS 无法解析或接口限流时，服务安静保留有效短期缓存或回退到纯本地时段模式；请求失败自动进入 `FALLBACK_TTL_MS`（10 分钟）短周期退避重试（不再等满 60 分钟刷新周期），恢复后切回正常周期；恢复休眠后不突发请求，绝不用错误弹窗打断用户的陪伴体验。
- **并发边界**：设置变更可重叠触发首次拉取，但仅最新一次同步启动能下发结果和建立周期轮询；每个请求的超时与取消控制器均为局部资源，旧请求结算不会清理或中止后续请求。

### 3.15 安全边界

当前安全边界以 Electron 推荐模式为基础：

- 渲染进程通过 `preload.js` 暴露的有限 API 访问主进程能力。
- 所有 renderer 发起的存档、自动启动、语言、皮肤、窗口控制与设置 IPC 都通过 `IpcSenderAuthorization.js` 绑定到仍存活的窗口 `webContents`。主桌宠窗口拥有全局能力；状态窗、番茄钟与统一设置窗（`settingsPreload.js` 不暴露存档、自启、语言、换肤等主窗口能力，由 `test/settingsWindow.test.js` 的 `FORBIDDEN_SUBWINDOW_APIS` 清单断言）分别使用专用最小 preload，只能读取语言并操作自身业务；伪造、缺失或已销毁 sender 在输入校验和状态变更前即被拒绝。
- 选肤窗不复用通用 `preload.js`；`skinSelectorPreload.js` 仅提供画廊数据、实时预览(`previewSkin`)、确定(`confirmSkin`)、取消(`cancelSkin`)、关闭和必要的语言订阅。主进程除校验皮肤 ID、维护预览期间的原皮肤快照并构造 `pet-asset:` 预览 URL 外，还会将所有选肤专属 IPC 的 `event.sender.id` 绑定到当前选肤窗口；其他 renderer 收到结构化 `FORBIDDEN` 结果。`SkinSelectorWindow.getInitialSkinSelectorWindowBounds()` 按 `display.workArea` 夹紧默认 `800×520` 初始宽高并居中钳制坐标，防止小尺寸或高 DPI 工作区下窗口溢出屏幕；`SkinSelectorWindow.closeSkinSelectorWindow()` 与原生 `close` 事件通过同一防重入状态处理取消回滚，并仅在 `closed` 后复位关闭状态；失焦不结束试穿会话。窗口配置 `minimizable: true` 并支持跨 Space 显示（`setVisibleOnAllWorkspaces` 带 `skipTransformProcessType: true`），唤起与聚焦时执行 180ms `screen-saver` 脉冲置顶以可靠浮出，超时后回落到普通层级避免持续遮挡；被其他窗口遮挡或最小化后可以继续选择，再次打开恢复原会话；保留 `hasShadow: false` 与 `resizable: false`，避免透明无边框窗口的阴影黑边。当通过统一设置窗口切换界面语言时，主进程透传 `{ resetSelection: false }`，使画廊刷新文案时可靠保留用户当前的试穿选中态。渲染层不接触文件系统路径（性能测评与多皮肤扩展优化储备见 `docs/decisions/ADR-041-skin-selector-performance-and-scaling.md`）。
- 主窗口、状态窗口、番茄钟窗口、统一设置窗口和更新进度窗口均启用 renderer `sandbox`，并不直接使用 Node 全局能力；状态窗口配置为永久 `pop-up-menu` 置顶层级并支持跨 Space 展示，聚焦期间的统一设置窗口同样使用 `pop-up-menu` 级，两者均位于 `screen-saver` 级主宠物窗口之下（打开、聚焦及 Windows 下拖动结束/点击时重申主窗置顶），使桌宠与右键菜单始终显示在它们上方；应用级焦点事件即时记录高于宠物的置顶子窗口（番茄钟、选肤脉冲窗）顺序，主窗口 `keepPetWindowOnTop()` 在抬升自身后按最近焦点顺序重新抬升这类可见置顶子窗口（[ADR-018](./decisions/ADR-018-always-on-top-reliability.md)）；番茄钟窗口切换置顶与取消置顶均携带 `skipTransformProcessType: true` 防止 macOS Dock 闪烁。
- HTML 注入相关逻辑有测试覆盖，全部 6 个 HTML 入口（含 `src/index.html`）统一强制 `style-src 'self'`（由 `test/cspHardening.test.js` 守护）；更新进度窗口使用本地文件、严格 CSP、最小 preload IPC 和 `textContent` 渲染动态文案。
- IPC 通道不再集中在单一文件，而是由各 `init(deps)` 服务/窗口模块在自身 `init()` 内就近注册（`ipcMain.handle`/`ipcMain.on`），职责边界清晰、便于按模块审计。
- 新增或迁移后的 `ipcMain.handle` 优先使用 `ipcContracts.js` 中的 `{ success, data }` / `{ success, error }`（支持可选 `error.details` 承载如失败快照等结构化上下文，禁止在顶层拼接非标准字段）结果 helper；既有广覆盖接口（如 `save-data`、`set-auto-launch`、`set-locale`）在调用方完成兼容迁移前保持原返回形状，只读查询型（`get-*` / `load-data` / `settings-get-snapshot`）返回裸值或 `null`/`[]`（详见 [ADR-032](./decisions/ADR-032-ipc-result-shape.md)）。

### 3.16 现代 Web 标准与渲染层技术规范

DeskPet 依托 Electron 45+（Chromium 156+ 运行时基线），在各渲染窗口全面落地现代 Web 原生标准规范，淘汰老旧 Hack 与强制回流逻辑，严格执行**零外部 Polyfill（Zero External Polyfill）**原则：

- **Popover API 与 Top Layer 原生顶层提升**：
  番茄钟悬浮提示（`#pomodoro-tooltip`）与主窗口右键互动菜单（`#context-menu`）均升级为原生 `popover="manual"`，由浏览器提升至顶级 Top Layer 渲染，彻底淘汰 `z-index: 9999` 恶性竞争与层叠上下文穿透异常；通过 `:popover-open`、`@starting-style` 与 `transition-behavior: allow-discrete` 实现平滑的水墨出入场离散过渡；与 `PetRenderer.js` 严格联动保持 `.hidden` 类同步，并绑定 `Escape` 键快速收起，严密捍卫桌面透明点击穿透（`setIgnoreMouseEvents`）协调机制。
- **CSS 锚点定位 (Anchor Positioning)**：
  提示框收起时保留当前按钮锚点，等待 `getAnimations()` 返回的退场动画结束后再清理，避免仍在 Top Layer 的提示框跳至窗口左上角；每次显示或收起递增版本，过期动画完成回调不能移除新提示框的锚点。无动画 API 或无活跃动画时立即清理，旧按钮的失焦事件不关闭新按钮的提示框。
  番茄钟静修窗口基于 CSS Anchor Positioning（`position-anchor: --pomodoro-tooltip-anchor`、`position-area: block-end`、`position-try-fallbacks: flip-block`）接管 Tooltip 的空间感知与自动翻转，彻底消灭 `getBoundingClientRect()` 与 `offsetHeight` 引发的同步强制布局回流（Layout Thrashing）；移除 HTML 静态 `title` 属性，通过 `windowI18n.js` 将文案映射至 `data-tooltip` 与 `aria-label`，避免系统黄色默认提示冲突，完全满足 WCAG 1.4.13 标准。
- **CSS 相对颜色语法 (Relative Color Syntax)**：
  `src/index.css`、`src/settings.css` 及 `src/pomodoro.css`、`src/skin-selector.css`、`src/context-menu.css`、`src/dialog-bubble.css` 等子窗与组件样式中的设计令牌及衍生样式采用 `rgb(from var(--color-*) r g b / <alpha>)` 规范，从基准玉色、仙金、丹砂与墨色动态派生半透明色彩与发光阴影，消除硬编码 RGB 重复定义并保留设计师精调实色 Token。
- **`content-visibility: auto` 与占位尺寸保护**：
  皮肤画廊（`src/skin-selector.css`）严格遵循 `defer-rendering-heavy-content` 指南，仅对首屏视口（前 6 张卡片）以外的离屏卡片应用 `.skin-card:nth-child(n + 7) { content-visibility: auto; contain-intrinsic-size: auto none auto 182px; }`，保障首屏 FCP/LCP 不劣化并杜绝列表滚动跳变（CLS）；悬浮样式限定为 `:not(:disabled)` 避免加载锁定时卡片浮动。
- **`@starting-style` 与动画退场协调及减动效覆盖 (Prefers-Reduced-Motion)**：
  对话气泡（`DialogBubble.js`、`src/dialog-bubble.css`）使用 `@starting-style` 实现挂载即刻渐入过渡，退场通过 `getAnimations()` 协同 Web Animations 承诺在动效结束后清理节点；支持 `@media (prefers-reduced-motion: reduce)` 减动效降级；在立即销毁与快速重触发时同步清理计时器与取消活跃动画，彻底杜绝幽灵定时器。各独立子窗口（统一设置、番茄钟、状态窗）全面覆盖 `@media (prefers-reduced-motion: reduce)` 关闭面板弹入与循环脉冲动画，同时锁定保留宠物角色核心常驻动画（`walkBounce`、`sleepBreath` 等）不受影响。
- **无障碍语义化 (ARIA) 与按钮语义**：
  状态进度条容器保留原生 `<div>` 以保证水墨流光高光伪元素与弹簧回弹物理过渡，原地赋予 `role="meter"`、`aria-valuenow` 与基于唯一 ID 的 `aria-labelledby`；右键菜单项升级为原生 `<button type="button">`，忙碌状态使用 `aria-disabled="true"` 保持可聚焦性与读屏可访问性。统一设置与状态窗口标题采用语义化 `<h1>`，设置窗口顶部标签采用 Roving `tabindex` 键盘漫游，开关使用 `role="switch"` + `aria-checked`，分段按钮使用非纯色 `aria-pressed` 高亮，城市输入框接入 `aria-describedby` 与动态 `aria-invalid` 反馈，体型滑块使用 `aria-labelledby` 指向标签并同步 `aria-valuetext`；换肤画廊具备智能首次卡片聚焦与多语言重建焦点恢复，支持卡片间 `ArrowLeft`/`ArrowRight`/`Home`/`End` 线性键盘漫游与预览加载态焦点保护。
- **状态面板事件驱动就地更新与 IPC 降频**：
  `src/ui/StatusBar.js` 维护快照哈希缓存，仅在宠物数值实际变动时向主进程发送 IPC 更新，彻底消除静止状态下的 1 秒轮询开销；`src/statusWindow.js` 引入就地 DOM 差量更新机制（`updatePetStatsBlock`），当宠物列表结构未发生改变时，直接更新对应进度条的 `.style.width`、`aria-valuenow` 与文本数值，完全消除每秒 `replaceChildren()` 导致的 DOM 销毁与文本选区丢失，且仅在首屏加载、列表变动或语言切换时才触发窗口 `resizeStatusWindow`，消除每秒重复测量与窗口重排性能开销。
- **子窗口关闭按钮与操作按钮视觉设计系统规范**：
  各子窗口（`status.html`、`settings.html`、`pomodoro.html`、`skin-selector.html`）统一采用 24x24 矢量 SVG 线条关闭按钮，悬停态统合为灵玉绿水墨微光反馈（`var(--color-jade-mist)` / `var(--color-jade-deep)`）；确定与取消按钮统一为灵玉-仙金渐变主按钮与半透明次按钮层级，各可交互按钮均配置全局统一的 `:focus-visible` 焦点环。
- **主窗口与独立状态窗口 DOM 及样式解耦**：
  主窗口（`src/index.html`）彻底移除废弃的内嵌 `#status-panel` 孤儿 DOM 节点与查询依赖（`ContextMenu.js`、`PetRenderer.js` 直接恢复鼠标点击穿透而不再轮询该面板）；原滞留在 `src/index.css` 的面板定位、动画及状态条辅助样式完整内聚至 `src/status.css`，保持主窗口轻量渲染与状态窗口样式自治。
- **零外部 Polyfill 与 Node 桩测试兼容**：
  严格维持免 Polyfill / 免外部依赖架构，所有现代浏览器特有 API 调用均配合可选链（`?.`）或类型守卫（`typeof ... === 'function'`）及兜底逻辑，保证 Node.js fake-DOM 单测套件极速、稳定运行。详见 [ADR-048](./decisions/ADR-048-modern-web-standards-adoption.md)。

## 4. 测试与验证

项目使用 Node.js 内置 test runner：

```bash
npm test
```

Playwright/Electron E2E 与字体检查使用独立运行器，避免被 Node.js test runner 误加载（`test:e2e:ci` 运行无原生弹窗依赖的核心 E2E 子集并接入 `Release Preflight`）：

```bash
npm run test:font
npm run test:e2e:ci
```

### 4.1 单元测试

单元测试直接验证纯函数、状态机或可脱离 Electron 运行的模块；依赖以简单 fake/stub 隔离，重点断言确定性的输入、输出和状态转换。例如多屏几何、移动/养成数值、番茄钟、离线回归结算、皮肤切换和天气数据归一化。

### 4.2 黑盒行为测试

黑盒行为测试通过依赖注入或模块替身驱动**真实模块入口**，只断言外部可观察结果（IPC 消息、回调、副作用状态、资源清理和生命周期），不依赖函数位于哪个文件或源码字符串是否存在。这类测试用于守护巨石文件拆分后的接线契约：

- `test/appLifecycle.behavior.test.js`：服务启动接线、宠物窗口创建时机，以及二次启动/退出生命周期。
- `test/finalSaveService.behavior.test.js`：最终保存 ACK 的 sender/requestId 校验、超时清理、重复关闭抑制和已销毁窗口降级。
- `test/weatherSyncController.behavior.test.js`：持久化设置读取、重启天气缓存回放、无缓存冷启动自动重试、在途城市查询与开关仲裁、乱序城市请求丢弃、异步设置竞争、天气消息下发和禁用分支。
- `test/meetingDetectorController.behavior.test.js`：会议开始/结束回调转发、检测器替换和不支持平台门控。
- `test/trayManager.test.js`：托盘菜单结构、各菜单项交互、Windows 左键点击弹出与实例/销毁守卫、语言切换与番茄钟托盘标签状态流转（依赖 `getPomodoroSnapshot()` 驱动 running/completed/idle 三种标签）。
- `test/petWindow.test.js`：宠物窗口 IPC 注册、`set-ignore-mouse-events` 发件方鉴权与鼠标穿透开关归一化。
- `test/skinService.test.js`：皮肤扫描/缓存、当前皮肤状态、选肤器请求鉴权与番茄钟素材解析。
- `test/localeService.test.js`：`LocaleService` 的五窗口读取鉴权、语言切换鉴权/持久化/多窗口广播与 OS 语言回退（纯 DI 注入，无需 Electron/Store mock）。
- `test/windowManager.test.js`：`WindowManager.isWindowAlive()` / `sendToWindow()` 在 null、未注册 key、已销毁窗口（避免触碰 `webContents` getter）、已销毁 `webContents` 与正常推送下的行为测试。
- `test/pomodoroService.test.js`：番茄钟 ticker 生命周期（完成后自停并恢复宠物焦点、运行中剩余分钟数跨分钟变更与完成时刷新托盘，重复启动只保留一个 ticker，停止后不再推送）、显式能力回调注入、分钟数归一化落盘与番茄钟窗口销毁时跳过推送。

### 4.3 其他自动化覆盖

现有测试重点覆盖：

- `displayBounds.js` 多屏边界和可行走区域计算。
- `displayFit.js` 显示器事件合并、窗口 bounds 相等判断和 resize 约束桥接。
- `MovementSystem` 移动、暂停、边界和目标选择。
- `NurtureSystem` 和 `TimeSystem` 数值衰减、保存和离线变化。
- `SkinManager`、托盘皮肤扫描和渲染集成。
- `skinGallery.js` 的封面回退和画廊元数据契约，以及选肤窗 IPC 发件窗口授权、托盘入口和专用 preload。
- `PetRenderer`、`DialogBubble`、i18n fallback 和 HTML 注入防护。
- `updateManager.js` 更新状态、错误分类和菜单状态。
- `breakReminderService.js` 计时、空闲重置、延后和配置归一化。
- `src/main/services/PresentationGuard.js` 跨平台全屏检测和打扰守卫边界。
- `meetingDetector.js` 会议进程 UDP 端点解析、防抖开始/结束和重复事件抑制。
- `PomodoroSystem`、番茄钟窗口结构、preload API、托盘入口和宠物隐藏/恢复边界。
- `ipcContracts.js` IPC 参数归一化、皮肤 ID 白名单和统一结果对象；`protectedAssetLoader` 的正向/负向 manifest 缓存，其中负向缓存测试会隔离默认受保护资源清单的存在状态。
- 打包相关的 macOS、安装器、签名和内存预算约束。
- `test/helpers/sourceCorpus.js` 提供统一的主进程测试源码读取入口：`readMainProcessSource()` 递归拼接 `main.js` 与 `src/main/` 下全部 `.js` 文件（按路径确定性排序），`read(relativePath)` 读取仓库根下的单个文件。所有原先手写 `main.js + AppLifecycle.js + TrayManager.js` 做字符串/正则断言的主进程测试统一改用该 helper，使断言与被断言逻辑的具体文件位置解耦，后续 `AppLifecycle.js`/`src/app.js` 巨石文件拆分（见 ADR-042）搬迁代码时无需逐个更新这些测试的文件路径。

### 4.4 Playwright Electron QA

修改 Electron 窗口、渲染入口或桌面交互行为前后，优先运行隔离的冒烟检查：

```bash
npm run qa:electron:smoke
```

该命令通过 Playwright 启动 Electron，并同时使用临时 `--user-data-dir` 和 `DESKTOP_PET_USER_DATA_DIR`，确保 Chromium profile 与 `electron-store` 使用的应用 userData 都被隔离。启动器会移除宿主环境中的 `ELECTRON_RUN_AS_NODE`，保证 Electron 以桌面应用模式运行。它会确认主渲染进程和选肤页都已就绪，校验选肤页专用 preload、内置皮肤卡数量与当前皮肤标记，并在退出后清理临时 profile。自动化 QA 应使用该命令而不直接复用真实用户 profile，避免 profile lock、`DevToolsActivePort` 权限问题或真实 `config.json` 被测试实例覆盖。针对透明窗口右键菜单等视觉检查，先运行冒烟命令确认基础启动正常，再通过 Playwright 捕获目标窗口，检查对比度、裁切、间距和控制台错误。

建立或复测性能基线时使用独立命令：

```bash
npm run qa:electron:performance -- --scenarios idle,walking,rain,wind,heat,thunderstorm --power-mode balanced --output docs/performance/sample.json
```

性能命令复用已有 renderer 调试入口确定性切换宠物和天气状态，不新增特权 IPC。默认
使用新建临时 profile 并在退出后清理；传入 `--profile <path>` 时会跨启动复用该专用
测试 profile，且工具不会自动删除显式目录。使用 `--executable <path>` 可采集 packaged
应用，`--disable-gpu` 数据必须与真实 GPU 数据分开报告。完整参数、输出结构和测量纪律
见 `docs/performance/README.md`。

`tools/performance/metrics.js` 的进程类型聚合在单个采样点与跨采样点两层均使用无原型字典，避免 `toString` 等继承属性名导致统计崩溃；继续跳过 `__proto__`、`constructor`、`prototype`，返回的 `byType` 保持普通对象格式。

## 5. 架构决策索引

全部 ADR 文件及规范见 [docs/decisions/README.md](./decisions/README.md)。完整决策列表：

- [ADR-001](./decisions/ADR-001-use-electron-framework.md)：使用 Electron 框架。
- [ADR-002](./decisions/ADR-002-mouse-clickthrough-strategy.md)：鼠标点击穿透策略。
- [ADR-003](./decisions/ADR-003-xianxia-nurture-system.md)：修仙风格养成数值体系设计。
- [ADR-004](./decisions/ADR-004-drag-implementation.md)：拖拽实现。
- [ADR-005](./decisions/ADR-005-gameloop-crash-protection.md)：game loop 崩溃保护。
- [ADR-006](./decisions/ADR-006-state-persistence-and-offline-decay.md)：状态持久化和离线衰减。
- [ADR-007](./decisions/ADR-007-dynamic-interaction-menu-text.md)：动态交互菜单名称设计。
- [ADR-008](./decisions/ADR-008-git-push-validation-workflow.md)：Git 提交强制验证工作流。
- [ADR-009](./decisions/ADR-009-kiss-interaction-overlay.md)：采用全局覆盖层实现特殊互动。
- [ADR-010](./decisions/ADR-010-reserve-historical-adr-number.md)：保留历史 ADR 编号空缺。
- [ADR-011](./decisions/ADR-011-hide-show-pet-functionality.md)：增加隐藏/显示桌宠及游戏逻辑暂停机制。
- [ADR-012](./decisions/ADR-012-render-performance-optimization.md)：渲染性能优化。
- [ADR-013](./decisions/ADR-013-devtools-memory-optimization.md)：移除自动挂载 DevTools 以优化基础内存占用。
- [ADR-014](./decisions/ADR-014-electron-security-hardening.md)：Electron 安全加固。
- [ADR-015](./decisions/ADR-015-code-quality-optimizations.md)：代码质量与性能优化。
- [ADR-016](./decisions/ADR-016-frontend-visual-redesign.md)：前端视觉重构与水墨仙侠美学。
- [ADR-017](./decisions/ADR-017-migrate-to-spriteview.md)：迁移到 SpriteView。
- [ADR-018](./decisions/ADR-018-always-on-top-reliability.md)：窗口始终置顶可靠性增强策略。
- [ADR-019](./decisions/ADR-019-handling-time-jumps-after-system-sleep.md)：系统睡眠后的时间跳变处理。
- [ADR-020](./decisions/ADR-020-windows-release-and-code-signing.md)：Windows 发布与签名。
- [ADR-021](./decisions/ADR-021-single-instance-launch-lock.md)：单实例启动锁。
- [ADR-022](./decisions/ADR-022-multi-display-support-boundary.md)：多显示器边界。
- [ADR-023](./decisions/ADR-023-stabilize-sprite-frame-transition.md)：精灵帧切换稳定性。
- [ADR-024](./decisions/ADR-024-i18n-multilingual-support.md)：多语言支持。
- [ADR-025](./decisions/ADR-025-visible-update-progress-and-local-update-testing.md)：可见更新进度和本地更新测试。
- [ADR-026](./decisions/ADR-026-macos-manual-update-executable-name.md)：macOS 手动更新可执行文件名。
- [ADR-027](./decisions/ADR-027-status-window-width-growth-fix.md)：状态窗口宽度增长修复。
- [ADR-028](./decisions/ADR-028-coalesce-display-metrics-window-fit.md)：合并显示器指标事件后再适配桌宠窗口。
- [ADR-029](./decisions/ADR-029-security-audit-and-local-hardening.md)：安全审计与本地硬化。
- [ADR-030](./decisions/ADR-030-window-awareness.md)：窗口感知平台采样。
- [ADR-031](./decisions/ADR-031-break-reminder.md)：久坐提醒设计。
- [ADR-032](./decisions/ADR-032-ipc-result-shape.md)：IPC 返回形状统一。
- [ADR-033](./decisions/ADR-033-frontend-ui-engineering-and-color-swap.md)：前端组件化、Design Tokens 与角色主题色互换。
- [ADR-034](./decisions/ADR-034-ui-performance-and-visual-upgrades.md)：UI 性能优化与高级视觉升级。
- [ADR-035](./decisions/ADR-035-meeting-auto-hide.md)：会议自动隐藏检测。
- [ADR-036](./decisions/ADR-036-cp-interaction-anti-overlap.md)：CP 互动防交叠机制。
- [ADR-037](./decisions/ADR-037-lightweight-pomodoro-companion.md)：轻量番茄钟陪伴模式。
- [ADR-038](./decisions/ADR-038-weather-sync.md)：天气感知与时空同步系统架构与隐私边界。
- [ADR-039](./decisions/ADR-039-city-setting-ui-window.md)：城市设置 UI 独立窗口与配置隔离（窗口形态已由 ADR-050 整合）。
- [ADR-040](./decisions/ADR-040-encrypted-skin-assets.md)：加密皮肤资产与 `pet-asset://` 协议。
- [ADR-041](./decisions/ADR-041-skin-selector-performance-and-scaling.md)：选肤器性能与多皮肤扩展。
- [ADR-042](./decisions/ADR-042-main-and-renderer-module-decomposition.md)：主进程与渲染进程巨石文件模块化拆分（`init(deps)` DI 模块 / 全局 class + 双导出守卫 / 统一测试 corpus）。
- [ADR-043](./decisions/ADR-043-conditional-startup-cache-clearing.md)：按需启动缓存清理（加速热启动）。
- [ADR-044](./decisions/ADR-044-cp-screensaver-session.md)：CP 局部屏保采用独立的主进程会话。
- [ADR-045](./decisions/ADR-045-ai-diary-credential-boundary.md)：AI 日记的第三方凭据仅保存在已认证的服务端代理，Hub IPC 保持主进程授权与输入校验边界。
- [ADR-046](./decisions/ADR-046-electron-mock-testing-strategy.md)：主进程测试的 Electron Mock 拦截策略。
- [ADR-047](./decisions/ADR-047-pet-scale-setting.md)：桌宠体型缩放调节与脚底中点锚定（50%~150% 缩放、脚底锚定与拖动实时预览；窗口形态已由 ADR-050 整合）。
- [ADR-048](./decisions/ADR-048-modern-web-standards-adoption.md)：桌面渲染层现代 Web 标准采纳（Popover API、CSS 锚点定位、相对颜色语法、`content-visibility` 离屏优化、`@starting-style` 离散过渡及 ARIA meter 语义化）。
- [ADR-049](./decisions/ADR-049-main-to-cp-auto-sync.md)：主分支向好兆头分支自动同步。
- [ADR-050](./decisions/ADR-050-unified-settings-window.md)：统一设置窗口与托盘菜单精简（3 Tab 架构、托盘入口收敛、即时自动保存与城市异步校验混合模型、最小权限 preload 与旧独立设置窗下线）。

## 6. 维护提示

- 遵循 `AGENTS.md` 与 `.geminirules` 的工程规范：多步骤重构或修复任务 (`/goal`) 必须遵循“改一题 -> 跑回归 -> 更新对应文档”的闭环验证链路，禁止无测试批量攒改。
- 新增或调整跨系统平台行为（如窗口置顶、多桌面切换、休眠唤醒时间计算等）时，务必考虑 macOS Space 隔离与 Dark Wake 时间突增校验逻辑。
- 新增跨模块行为时，优先更新对应 ADR 或在 `docs/plan/` 留下计划。
- 新增或更新皮肤时，严格遵守 `docs/skin-pipeline-guide.md`，同步登记 `src/main/services/SkinService.js`（`SKIN_NAME_KEYS` / `SKIN_LABEL_KEYS` / `SKIN_ARTIST_KEYS`）、`src/data/i18n.js` 三语词条、按需调整 `SkinManager.SKIN_IMAGE_SCALES`，重新运行 `npm run protect:assets` 并同步更新中/英/日三语 README。
- 新增 IPC 时，同步检查 `preload.js` 暴露面、主进程 handler 权限校验和测试覆盖。
- 修改 game loop、移动、多屏或保存逻辑后，至少运行 `npm test`。
- 修改发布、更新或打包逻辑后，构建后额外运行 `npm run verify:package` 和需要的平台签名校验。
- 开发环境要求 Node.js 22.12.0+；运行 `npm ci` 后执行 `npx --no-install install-electron` 准备二进制，再启动应用或测试。Windows Electron 目录读取权限与 PowerShell 排障见 [README](../README.md)（[ADR-020](./decisions/ADR-020-windows-release-and-code-signing.md)）。
- `fast-uri` 经 `electron-store → conf → ajv` 进入生产依赖树，并与构建工具共享；锁文件采用 `fast-uri@3.1.9` 与 `undici@7.30.2` 安全补丁，`test/dependencyUriSecurity.test.js` 覆盖 Ajv URI 解析器的主机名规范化、纯路径 suffix 转义、正常 schema 引用兼容性及锁文件补丁版本防回退断言（[ADR-029](./decisions/ADR-029-security-audit-and-local-hardening.md)）。
- Windows NSIS 架构配置在 `package.json` 的 `build.win.target` 对象内（`[{ "target": "nsis", "arch": ["x64"] }]`）；`build.win.arch` 不是合法字段，且会阻断双平台构建。`test/platformCompatibility.test.js` 使用 electron-builder 自带验证器检查完整构建配置（[ADR-020](./decisions/ADR-020-windows-release-and-code-signing.md)）。
- `.codex/tmp-*` 与 `.agents/`（`skills/` 除外，其为项目维护技能，随仓库提交）及 `security-scans/` 属于开发辅助与扫描临时产物，禁止作为源码提交。
- electron-builder 不读取 `.gitignore`，因此 `build.files` 还显式排除 `.codex/`、`.agents/`、`.claude/`、`.kiro/`、`.skillopt-sleep/`、`.vscode/`、`.geminirules`、`AGENTS.md`、`CLAUDE.md`、`claude.md`、`playwright.config.js`、`backups/`、`dist-update-test/`、`output/`、`security-scans/`、`test-results/`、`__pycache__/`、`.env*`、`*.log`、皮肤目录原始 `.png`/明文 `.webp` 与证书/私钥文件（`*.pfx`/`*.p12`/`*.key`/`*.pem`/`*.cer`/`*.crt`/`*.der`）；Windows 和 macOS 构建完成后由 `npm run verify:package` 扫描全部 `app.asar`，若上述禁止文件、皮肤目录明文 WebP/PNG 残留、缺少 `protected-assets/manifest.json` 或没有生成可验证的包则立即失败。

## 受保护皮肤资产

- `scripts/protect-assets.js` 从 `src/assets/{skinId}/**/*.webp` 生成 `protected-assets/manifest.json` 和加密后的 `protected-assets/*.dat`，重新生成时会清理 manifest 之外的残留 `.dat`，避免已删除或改名的素材仍被打进安装包。
- `protectedAssetLoader.js` 校验 `skin/{skinId}/...webp` manifest 资源 ID，在主进程中解密 AES-256-GCM 数据，并校验 size 与 SHA-256 完整性。
- `protectedAssetLoader.js` 对已解密资源使用有大小上限的内存 LRU 缓存，并对 manifest 结果及缺失检查 (`manifestNotFound`) 实施全内存缓冲，避免运行期或番茄钟心跳触发重复读盘和解密。
- `protectedAssetProtocol.js` 注册 Electron 异步 `pet-asset://skin/...` 协议处理器，调用 `protectedAssetLoader.js` 的异步 `loadProtectedAsset`（`fs.promises.readFile` 读盘，在途请求 `inFlightLoads` 去重同在该文件），支持 `SkinManager`、`SpriteView`、`PetRenderer` 与番茄钟窗口无阻塞高效加载运行时皮肤图片。渲染进程切换皮肤时并发预加载两宠与双修/亲亲覆盖层贴图，并严格清理 `Image` 预加载对象的 DOM 事件监听器以防内存残留。
- renderer 运行时代码应使用 `pet-asset://skin/...` URL 加载皮肤 WebP，不能直接使用 Node 文件系统 API。源素材仍保留在 `src/assets/` 便于编辑；打包产物排除明文皮肤 WebP，并包含 `protected-assets/`；运行时不读取的托盘模板图标 `src/assets/iconTemplate*.png`（托盘图标由 `TrayManager.createTrayIconBuffer` 在代码中生成）同样不进入 `app.asar`，源文件保留在仓库中。
- 架构决策见 `docs/decisions/ADR-040-encrypted-skin-assets.md`。
