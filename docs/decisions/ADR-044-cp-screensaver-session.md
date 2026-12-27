# ADR-044: CP 局部屏保采用独立的主进程会话

## Status

Accepted

## Date

2026-07-27

## Context

CP 局部屏保需要基于系统闲置时间在透明、非聚焦、鼠标穿透的宠物窗口中播放演出。现有久坐提醒也读取 `powerMonitor`，但它以连续活跃时长触发；天气层、宠物可见性、全屏抑制和睡眠恢复均各有独立状态与生命周期。

直接复用久坐提醒或由 renderer 监听输入会混淆业务语义，并且无法可靠地观察其他应用中的全局输入。睡眠/解锁与 renderer 重载也可能留下过期动画。

## Decision

### 1. 独立主进程会话

创建独立的 `ScreensaverController`，由主进程持有唯一会话状态和递增 `sessionId`：

- 单独轮询 `powerMonitor.getSystemIdleTime()`：
  - 正常待机期间轮询周期为 5 秒。
  - 屏保激活后轮询周期为 1 秒。
- 普通输入恢复会在下一次可用轮询中退出，但不将 OS 调度延迟承诺为硬实时。
- 每段连续闲置仅允许一个会话。
- Controller 的 `start()` / `stop()` / `dispose()` 严格脱钩并解绑全部 `powerMonitor`、`ipcMain` 与 store 监听器；`stop()` 会先停止轮询状态再取消活跃会话，避免取消路径重建计时器。

### 2. 资格守卫与分层校验

Controller 使用专用设置、IPC 通道和 `ScreensaverEligibilityGuard`，不读取或写入 `BreakReminderService` 的业务状态：

- Windows 活动窗口缓存每 2 秒刷新；Guard 在屏保模式下的 `sampledAt` / `timestamp` 有效期为 4 秒（`DEFAULT_MAX_CACHE_AGE_MS = 4000`，2026-12-01 前为 2 秒），约覆盖两个采样周期，使缓存在待机轮询中可用，同时避免每秒启动 PowerShell。
- 非法、过期、未知或显示器查询失败的数据一律拒绝。
- 活动窗口采样契约将「真正全屏」与「最大化」区分开：
  - PowerShell 通过 `MonitorFromWindow` / `GetMonitorInfo` 取前台窗口所属显示器完整 `rcMonitor`。
  - 仅当窗口非最大化且覆盖完整 monitor bounds 时，才标记 `isFullScreen: true`。
  - 常规最大化办公窗口（VS Code、Office 等）保持 `isMaximized: true`、`isFullScreen: false`。
- PowerShell 失败、无效矩形与非 Windows provider 仍返回既有 unavailable 形状，不泄漏额外窗口内容。

会话资格的再校验遵循「触发前严格、活跃中宽容」的分层语义：

- **待机触发前**（`evaluateTrigger`）：必须使用新鲜、可信数据才能放行。`stale_cache`、`unknown-state`、`provider-error`、`display-query-failed` 与界面感知禁用等瞬态原因一律拒绝触发。
- **已 active 期间的连续再校验**：只对确凿不适合信号作出反应。中途若主窗口销毁、宠物隐藏/暂停、或守卫返回 `fullscreen` / `fullscreen-rdp` / `presentation`（`fullscreen-rdp` 于 2026-11-26 Windows 全屏 RDP 改造中纳入，见 [ADR-018](./ADR-018-always-on-top-reliability.md)），Controller 立即取消会话。
- **活跃期瞬态原因**：`stale_cache` / `provider-error` / `unknown-state` / `display-query-failed` / `unsupported_platform` 仅反映活动窗口缓存的采样间隙（历史实现曾以 PowerShell 调用起始时间作为 `sampledAt`，见文末「2026-12-25」修订——现已改为在响应到达/结算时生成 `sampledAt`；但在 2 秒采样间隔与 4 秒 freshness 窗口下，采样耗时变长、超时或失败仍可能带来瞬态缓存间隙，历史 freshness 窗口为 2 秒时 1 秒活跃轮询周期内更极易越界），Controller 视为暂不可判断，延后至下一轮轮询再判，不打断 active 会话。

### 3. 与久坐提醒的仲裁

新增 `InterruptionCoordinator` 对久坐提醒与屏保进行原子仲裁，确保两者互斥持有「打扰租约」，避免互相污染业务状态。

### 4. 渲染器状态机

渲染器只接受带 `sessionId` 的命令，并以独立状态机控制画面，状态包括：

`inactive | entering | performing | caught | runningBack`

renderer 重载一律取消而不回放。

**后续更新 (2026-11-17)**：preload 不缓冲 `screensaver-start`，渲染层订阅屏保事件后才会发送 `screensaver-ready`。`evaluateTrigger` 现在要求最近一次通过鉴权的 `screensaver-ready` 来自当前主窗口的 `webContents`，否则保持 `blocked`、不领取打扰租约，避免主进程会话 active 而渲染层从未播放。已知限制：同一 `webContents` 重载期间仍视为就绪，此时到达的会话由重载后的 `screensaver-ready` 以 `renderer_reload` 取消。

### 5. 场景布局与视觉层

- 选择场景显示器时，基于两只宠物的视觉中点，在 `StageGeometry.walkAreas` 中定位对应显示器。
- 调用久坐提醒共用的 `StageGeometry.getCenteredPairLayout()` 计算对应 `walkArea` 的中心与双宠站位。
- CP 屏保传入该显示器的 DPI 比例，使布局按宠物缩放后的视觉尺寸保持中心对称。
- 粉色氛围层按共享布局跨度扩展；Overlay 与氛围层共同应用该显示器的 DPI 比例。
- 屏保视觉层独立于天气粒子层；所有动画保持鼠标穿透、非聚焦，并遵循 `prefers-reduced-motion` 降级：隐藏爱心粒子、停用暖光动画，仅保留静态暖光。

### 6. 被抓包与回位

普通输入后 Controller 立即释放屏保租约并回到待机轮询，渲染器随后完成「被抓包 → 回位」并发送匹配的 `screensaver-finished` 确认：

- 普通输入时，双宠头顶各自弹出 `DIALOGUES.screensaverCaught` 对话气泡（文案由 `i18n.js` 提供，支持 zh / en / ja）。
- 宠物进入 `caught` 停顿 800ms（气泡本身有效期 4000ms），再按目标显示器 DPI 定位后回位（`runningBack`）。
- 若渲染器在 active 阶段自行安全结束，该确认也会释放租约。

### 7. 闲置期间连招循环

- 连招播完后在中心等待用户输入。
- 已校验的可用 Overlay 不少于两个时，每轮按固定顺序 `shareFood → hug → kiss` 过滤后循环播放。
- 最后一个 Overlay 清理、idle 间隔结束后重置 `comboIndex` 并开始下一轮，不重新发起素材校验。
- 仅有零或一个可用 Overlay 时，安全停在中心 `idle_waiting` 等待用户输入，不播放或循环单个互动。

### 8. 退出、取消与幂等保证

- 同一 `sessionId` 的重复 stop / cancel 或迟到 IPC 不会重复显示感叹号、对话或回位动画。
- `caught` / `runningBack` 状态收到的重复 `input` stop 直接忽略；静默 cancel 仍可立即重置。
- 锁屏、睡眠、全屏/演示、隐藏、暂停、禁用与已 settle 的屏幕变化都取消会话并立即恢复入场坐标。
- 仅普通输入恢复会播放「被抓包」退出演出。

### 9. 触发等待档位

- 触发等待档位收紧为白名单：`1 / 3 / 5 / 10 / 15 / 30` 分钟（默认 3 分钟）。
- `screensaverAllowedMinutes.js` 作为 `ScreensaverController` 与 `SettingsService` 的唯一来源（不再经由 `TrayManager` 维护）。
- 历史持久化值 `60` 在首次读取时迁移为 `30` 并回写 store；其他非白名单值回退默认。
- 「高甜屏保」开关与触发等待档位已按 [ADR-050](./ADR-050-unified-settings-window.md) 从托盘子菜单迁入统一设置窗口（`SettingsWindow`）的「陪伴与守护」标签页，由 `SettingsService` 统一校验并下发 `allowedThresholds` 渲染六个等待时间分段选项，不再写入单独的电源时间提示项。
- 「Windows 关屏/睡眠时间须晚于所选等待时间、应用不读取或修改电源策略」的说明写入三语 README 的「CP 高甜屏保」一节，避免占用设置界面空间。

### 10. 平台策略

支持 Windows 和 macOS：
- Windows 依赖 PowerShell 和 Win32 API 检测活动窗口。
- macOS 使用 `pmset -g assertions` 检测 `PreventUserIdleDisplaySleep`。此方法与媒体播放状态强绑定：暂停的全屏视频会解除断言（允许触发），而某些非全屏的视频会议（如 Zoom/Meet）可能保持断言（阻止触发）。这是 macOS 端非侵入式检测的一种权衡。

## Alternatives Considered

### 复用 BreakReminderService

- 优点：少一个轮询器。
- 缺点：活跃时间与闲置时间的触发/重置语义相反，提醒展示状态也不能表达屏保会话。
- 结论：拒绝。

### 在 renderer 中监听键盘和鼠标

- 优点：理论上可快速响应。
- 缺点：透明窗口默认鼠标穿透且不可聚焦，无法可靠接收其他应用的输入；若关闭穿透会妨碍用户。
- 结论：拒绝。

### 将屏保作为全屏独立 BrowserWindow

- 优点：视觉实现较直接。
- 缺点：容易遮挡工作内容、打断输入与 Space/多屏逻辑，也违背局部低干扰目标。
- 结论：拒绝。

## Consequences

- 增加一个低频主进程轮询器和一套可测试的会话协议，但避免与久坐提醒和可见性状态互相污染。
- 「立即退出」调整为下一次可观测 idle 轮询的目标；首次输入继续透传，真实延迟以主机性能样本验收。
- macOS 利用 `pmset` 实现了非侵入式的全屏和演示检测，补齐了 macOS 端的触发守卫。
- 实现时必须同步更新 `docs/structure.md`、`CHANGELOG.md`、测试和本 ADR 的状态。
- 屏保 Overlay 图片以 `transform: translate(-50%, -50%)` 将其中心对齐场景视觉中点，配合 `width: baseWidth * visualScale, height: auto`，确保素材 intrinsic 宽高比不必与 `320×200` 一致也能正确居中。

## Amendments

### 2026-07-28: 活跃会话期瞬态失败容忍策略

**问题**

活跃 CP 屏保会话在用户未操作的情况下，仅播放一轮 `shareFood` 并进入约 1 秒 `idle_pause` 后便被瞬间取消，宠物瞬移回原位。

**根因**

`ScreensaverController` 进入 `active` 后改为 1 秒轮询，并在此轮询中重查 `ScreensaverEligibilityGuard`。Windows 活动窗口采样器的 `sampledAt` 取自 PowerShell 调用起始时间（`activeWindowProvider.js` 各采样函数开头的 `const sampledAt = Date.now()`），叠加 2 秒采样间隔（`ACTIVE_WINDOW_SAMPLE_INTERVAL_MS = 2000`）与 2 秒信任窗口（当时 `DEFAULT_MAX_CACHE_AGE_MS = 2000`，2026-12-01 起放宽为 `4000`，见下方修订）后，缓存极易在 1 秒轮询边界内越过 2 秒阈值，返回 `stale_cache` / `provider-error` / `unknown-state` 等瞬态拒绝。

`poll()` 中 active 分支「守卫返回不可中断即立即 `cancelSession`」的逻辑把这些瞬态采样间隙误当作资格变化，发送 `screensaver-cancel` 触发渲染器 `reset()`，导致演出被撕毁。

**修订**

引入「触发前严格、活跃中宽容」的分层资格语义：

- `evaluateTrigger`（待机触发前）路径仍一律要求新鲜、可信数据才能放行，瞬态原因照常拒绝。
- `active` 期间的连续再校验路径只在守卫返回 `fullscreen` / `presentation` 这类确凿不适合信号时取消会话（2026-11-26 Windows 全屏 RDP 改造起同步纳入 `fullscreen-rdp`，见 [ADR-018](./ADR-018-always-on-top-reliability.md)）。
- `stale_cache` / `provider-error` / `unknown-state` / `display-query-failed` / `unsupported_platform` 视为暂不可判断，延后到下一轮轮询再判，避免因采样间隙撕毁一个本就验证过、用户也未操作的演出。

**实现要点**

- 新增 `DEFINITIVE_ELIGIBILITY_LOSS_REASONS = new Set(['fullscreen', 'presentation'])`（2026-11-26 Windows 全屏 RDP 改造起已扩展为 `new Set(['fullscreen', 'fullscreen-rdp', 'presentation'])`）。
- 新增回归测试 `transient eligibility loss mid-session (stale_cache) does not cancel an active session`（已验证修复前 fail、修复后 pass；当时全套测试 804 tests / 803 pass / 0 fail）。
- `Decision` 段落中对 active 分支「中途失效立即取消」与瞬态原因「语义保持不变」的描述已同步更新。

### 2026-07-28: 被抓包提示改为双宠对话气泡

**问题**

CP 屏保「被抓包」提示原先只有屏幕中央一个红色 `!` 文本节点，与角色没有任何视觉关联。

**修订**

复用既有 `DialogBubble.show`，在两只宠物头顶分别弹出对话气泡。

**实现要点**

- 新增 `DIALOGUES.screensaverCaught.{yueqi, shenjiu}` 三语词条（zh / en / ja）。
- 气泡显示时长为 4000ms（与其他气泡保持一致），虽然 `caught` 状态仅为 800ms，但在 `flushPendingReturnBubble()` 时会强制清理残留气泡以免与回归问候重叠。
- 移除 `screensaver.css` 中孤立的 `.screensaver-caught-text` 样式与 `@keyframes screensaver-caught-pop` 动画。
- `ScreensaverSystem.showCaughtIndicator` 重命名为 `showCaughtBubbles`，通过注入的 `dialogBubble` 渲染。
- `Decision` 段落中「普通输入时，`!` 会先保留一次绘制机会、展示 800ms，并按目标显示器 DPI 定位后再回位」同步更新为「双宠头顶气泡，文案来自 i18n，展示 4000ms 后随回归气泡清理或自然消失，宠物在 800ms 停顿后开始回位」。
- 相关单元测试（`challengerStep3_1.test.js` / `screensaverOverlay.test.js`）已改为断言 `dialogBubble.show` 调用而非 CSS 节点（`challengerStep3_1.test.js` 后于 `07231bb` 精简屏保测试时删除）。

### 2026-07-29: 屏保视觉与性能优化

**修订**

引入了更丰富的多色阶暖光背景和具备 S 型摇曳感的心形粒子轨迹。通过在 CSS 中对动画元素显式声明 `will-change: transform, opacity;` 和对根节点添加 `contain: strict;`，在提升视觉高级感的同时，严格保障了渲染性能的零损耗。

### 2026-10-06：修复 Windows 屏保坐标转换接线（R1）

`AppLifecycle.initScreensaverSystem()` 注入的坐标适配器改为 `screen.screenToDipRect(null, rect)`，与久坐提醒保持一致。原单参数调用会使普通窗口的几何检查抛错，并以 `display-query-failed` 拒绝屏保触发。首参 `null` 让 Electron 按矩形所在显示器换算。

`test/presentationGuardWiring.test.js` 补充屏保生产接线回归，覆盖普通窗口放行、演示窗口拒绝及全屏前置拒绝；提醒侧同步修订见 [ADR-031](./ADR-031-break-reminder.md#amendments)。

### 2026-10-15：局部屏保立绘与粉红背景联动桌宠体型缩放

**问题**

在引入桌宠体型自由调节功能（[ADR-047](./ADR-047-pet-scale-setting.md)）后，局部屏保触发时的双人互动 Overlay（如 `shareFood`、`hug`、`kiss`）原先直接按场景基准宽度（`BASE_WIDTH = 320`）硬编码渲染，导致桌宠调小（如 50% 体型、48px）时，屏保双人图瞬间膨胀为 320px 巨大立绘，视觉断层严重。同时，背后的粉红光晕计算受 `Math.max(BASE_WIDTH, pairWidth * 1.25)` 截断阻断，在 50% 缩放下被 320px 固死保底卡在 448px（66.7%），未能等比缩小至 336px。

**修订**

- 在 `ScreensaverSystem.js`（`showScreensaverOverlay`）中计算 `overlayWidth` 时接入 `petScale`，使立绘随体型等比收放（50%~150%）。
- 在 `computeSceneBounds` 中将粒子层基准宽高的最小底线从硬编码常量升级为 `BASE_WIDTH * petScale` 与 `BASE_HEIGHT * petScale`，彻底消除截断阻断，实现无论放大还是缩小，粉红暖光晕与爱心粒子层均与桌宠及互动立绘保持严格等比例联动。
- 空间适配按 `BASE_WIDTH/BASE_HEIGHT * petScale * displayScale` 计算，再应用场景缩放，宽高各保留合计 40px 留白；沿用 0.65～1 的场景缩放范围，需要缩至 0.65 以下时返回 `null` 并取消屏保，避免放大体型或混合 DPI 下仍按未缩放基准放行。`test/screensaverOverlay.test.js` 覆盖默认与较小体型、窄屏与低高度、混合 DPI、0.65 边界及空间不足拒绝，并检查实际生成的 Overlay 宽度与水平边界。

### 2026-12-01：Windows 缓存有效期放宽至 4 秒与回位坐标夹紧

**缓存有效期**

`PresentationGuard` 的 Windows 屏保模式缓存年龄上限 `DEFAULT_MAX_CACHE_AGE_MS` 由 `2000` 放宽为 `4000`（`777c67a`），采样间隔仍为 `ACTIVE_WINDOW_SAMPLE_INTERVAL_MS = 2000`。`sampledAt` 取自 PowerShell 调用起始时间，2 秒上限在下一次采样结果返回前的这段时间会判定 `stale_cache`；4 秒约覆盖两个采样周期。macOS 仍为 60000ms。第 2 节已同步更新，上方 2026-07-28 修订保留当时的 2 秒描述。

**回位坐标夹紧**

`ScreensaverSystem.clampTargetToWalkArea()`（`initRunningBack()` 计算回位目标时调用）重写为（`4181220`）：

- 只使用 `x` / `y` 为有限数、`width` / `height` 为正有限数的 `walkAreas`（优先 `stageGeometry.getWalkAreas()`，否则读 `screenInfo.walkAreas`）。
- 按宠物视觉尺寸 `pet.size * area.scaleRatio` 夹紧（`pet.size` 无效时取 96，`scaleRatio` 无效时取 1），宠物右下边缘不越出所在区域。
- 目标落在某个区域内时只在该区域内夹紧，否则取各区域夹紧结果中欧氏距离最近的点。
- 目标 `x` / `y` 不是有限数时，回到主区域（无 `isPrimary` 时取第一个区域）中心并夹紧，没有可用区域时返回 `{ x: 100, y: 100 }`；目标有效但没有可用区域时原样返回。
- 删除了调用不存在的 `stageGeometry.clampToWalkAreas` 的分支，以及区域外目标只按第一个区域、固定 100px 夹紧的旧回退。

### 2026-12-25：采样到达时间戳、`null-foreground` 拆分与确凿空桌面放行

- `activeWindowProvider.js` 改为在收到 stdout / `execFile` 回调或超时/清理结算时生成 `sampledAt`，消除 Windows PowerShell 冷启动（最长 15s）或高负载下新样本一返回即被判 `stale_cache` 的问题；`activeWindowAwareness.sampleOnce()` 复用在途 `inFlightSample` Promise，`stop()` 无条件调用 `provider.dispose?.()`，且 `WindowAwarenessService` 在 `isSuspended` 期间拒绝由 `get-active-window-info` 重启采样器。
- Windows provider 将 `GetForegroundWindow() == 0` 的非全屏 RDP 回退单独标记为 `null-foreground`（与 Z-order 遍历完无第三方窗口的 `no-active-window` / `ignored-window` 区分）。`PetWindow` 释放全屏 RDP 抑制同时兼容三者（仍排除 `timeout` / `provider-failed`）；`PresentationGuard` 仅在无 `window` 且原因属于 `no-active-window` / `ignored-window` 时放行（屏保模式仍须通过缓存年龄上限校验，否则返回 `stale_cache`），对 `null-foreground` 及缺失或非法状态继续严守 `unknown-state` fail-closed。
