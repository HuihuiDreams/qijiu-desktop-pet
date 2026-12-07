# ADR-041: 选肤窗口性能测评与长远扩展优化策略

## Status
Accepted

## Date
2026-07-10

## Context
使用 `performance-optimization` 技能对桌面宠物可视化选择皮肤窗口（Skin Selector Window）及切肤全链路进行了多层级测评与反模式诊断。

核心测量与现状说明：
1. **轻量与高响应速度**：选肤窗口在首次创建（`150ms ~ 350ms`）后采用 `hide()` 复用策略；配合 `pet-asset:` 协议层为 `webp` 图片附加的 `Cache-Control: public, max-age=31536000, immutable` 强缓存及 `loadProtectedAsset`（原名 `loadProtectedAssetAsync`，2026-08-03 `2df4351` 起更名）的 `inFlightLoads` 去重机制，再次呼唤选肤窗口的响应时间（INP/LCP）能够控制在 `16ms` 以内，对 `app.js` 的游戏主循环与交互帧率无卡顿影响。
2. **两类性能提升瓶颈识别**：
   - **当下即存在的冗余计算（与皮肤数量无关）**：卡片点击预览（`previewSkin` $\rightarrow$ `selectSkin` $\rightarrow$ `mainWindow` 渲染侧 `applySkinById` $\rightarrow$ 回发 `set-current-skin` IPC）不仅会在主进程连续向系统申请并重建原生托盘上下文菜单 `Menu.buildFromTemplate` **2 次**，还在试穿期每次点击都会执行主窗口的 `saveCurrentState()` 写盘存档。
   - **面向未来皮肤增多（10～30+ 套长列表）的扩展瓶颈**：卡片封面 `<img>` 标签缺失 `loading="lazy"` 与 `decoding="async"` 属性；隐藏状态下的 `skinSelectorWindow` 在遇到托盘切换多语言 (`locale-changed`) 时，仍会在后台接收数据并全量重建卡片 DOM；开发或未加密模式下每次扫描需在主线程执行多达 $4N$ 次同步 `fs.existsSync`。

## Decision
1. **维持当前生产逻辑稳定**：当下项目仅内置少量皮肤（如 `default`、`birds`、`animal_ears`、`school_au` 等），一屏即可完整展示，且实测中用户试穿与选肤流畅无感。对现有 IPC 与窗口生命周期保持稳定，不作盲目重构。
2. **记录并确认三项技术债务与长远优化策略（Backlog）**：
   - **优化点 A（卡片 DOM 异步与懒加载 —— 面向将来多皮肤长列表）**：未来当皮肤数量增加至需分页或滚动展示时，在 `skinSelectorWindow.js` 中创建 `<img class="skin-card-preview">` 元素时，显式设置 `preview.loading = 'lazy'`、`preview.decoding = 'async'` 以及固定的 `width = 144`、`height = 132` 属性，消除长画廊挂载瞬间同步解码大量图片所引发的首屏 Layout Janking。
   - **优化点 B（试穿预览链路解耦 —— 面向当下预览冗余）**：重构 `selectSkin(skinId)` 与主窗口 `applySkinById(skinId, options)` 的职责边界，将「临时试看预览 (`previewSkin`)」与「最终确定与应用 (`confirmSkin`)」严格分离。临时试看只需驱动主窗体换图和高亮当前卡片，**不再回发 `setCurrentSkin` IPC、不触发 `refreshTrayMenu()` 的 2 次菜单销毁重建、不执行 `saveCurrentState()` 硬盘存档**；待最终确定或窗口退出时，再统一执行持久化和托盘状态刷新。
   - **优化点 C（后台窗体多语言防抖更新）**：主进程响应 `locale-changed` 时，判断若 `skinSelectorWindow` 处于 `!isVisible()` 隐藏状态，只更新窗口语言标记，不发送 `skin-selector-data`，将画廊 DOM 的全量重构 (`replaceChildren`) 延后至用户下次 `win.show()` 真正唤起窗口时按需执行。

## Alternatives Considered
- **立即可行性改造（立刻改写预览期 IPC 和菜单重构）**：虽然可以立刻减少菜单 `buildFromTemplate` 的次数，但需要改动前端持久化契约和已有的数十个单元及集成测试预期，当前实际体验完全足够流畅，延后到下一期 UI 架构升级或多皮肤包上线前实施风险最小。
- **每次关闭窗口时直接 `destroy()` 释放内存**：虽然可彻底节约隐藏渲染进程占用的 `30MB ~ 60MB` 物理内存，但用户后续点开选肤窗都要重新申请原生窗口与启动 Blink 渲染引擎，`150ms ~ 350ms` 的等待将导致交互不够爽快，最终决定继续采用现有 `hide()` / `show()` 复用设计。

## Consequences
- 为 `docs/archive/visual-skin-selector-plan.md`（原 `docs/plan/visual-skin-selector-plan.md`）与 `docs/structure.md` 建立了清晰的切肤与画廊窗口性能基准记录与演进指引。
- 明确区分了“当下局部冗余”与“未来长列表瓶颈”，避免了在需求或物料尚未变庞大前过早优化（Premature Optimization）带来的代码复杂性。
- 保留了 `createSkinSelectorWindow()` 的后台隐藏常驻策略，确认 `30MB ~ 60MB RSS` 内存代价换取 `<16ms` 瞬时呼出速度是针对当前跨平台桌面应用的正确工程权衡。

## Amendments

### 2026-10-06: 慢加载取消与连续预览串行收敛 (R4)
在 `SkinSwitchController.js` 中将原先并发切换直接忽略（`if (this.skinSwitchInProgress) return;`）重构为串行加载并保留最新待执行请求模型。慢加载期间收到的后续请求（如取消回滚或选择新皮肤）暂存为单一最新请求并替换中间请求；在途加载完成后若检测到已有新请求，则跳过对主进程与持久化状态的回写，直接执行最新待执行请求，确保最终状态可靠收敛，避免加载中取消丢失回滚。

### 2026-10-06: 试穿预览解耦与确认持久化闭环 (R5)
将选肤器试穿预览 (`previewSkin`) 与确认生效 (`confirmSkin`) 的职责边界与 IPC 契约解耦：
1. 试穿预览通知显式携带 `{ isPreview: true }` 选项，主进程仅向桌宠主窗口派发换装事件，不再由渲染侧回发 `setCurrentSkin`，不触发托盘原生上下文菜单的反复销毁重建 (`buildFromTemplate`)，亦不修改番茄钟伴侣素材。
2. 渲染端 `SkinSwitchController` 在试穿模式下不调用 `setCurrentSkin`，不触发 `saveCurrentState()` 本地磁盘写盘，并在加载完成或异常时向主进程回报加载结果（`report-skin-loaded`）。
3. 主进程分别维护已确认皮肤（`confirmedSkinId`）与预览目标（`previewTargetSkinId`），并在 `StorageIpc` 的 `save-data` 边界对 `petState.skinId` 作主进程最终钳制，彻底防止每分钟自动保存、离线衰减与退出保存泄漏未确认的试穿皮肤。
4. 确认提交（`confirm-skin`）对在途慢加载执行等待仲裁（加载失败拒绝提交），确认成功后正式写盘、更新托盘与番茄钟；取消或关窗时安全回滚原皮肤。

### 2026-10-06: 托盘语言切换保留试穿高亮 (R7)
修正主进程组合根 `AppLifecycle.initTray` 中的无参注入包装，完整透传托盘切语言时触发的 `sendSkinSelectorData({ resetSelection: false })`，并在 `SkinSelectorWindow` 内部合并参数，确保在选肤器试穿期间用户切换托盘语言时，选肤界面的选中高亮卡片不会被重置为已确认皮肤。

### 2026-10-07: 必要素材加载失败阻止确认
`SkinManager` 换肤时启用 `SpriteView.attach` 的 `validateRequired` 校验，预加载完成不再等同于全部必要素材可用：宠物立绘与走动帧的 `onerror` 会使加载失败，主进程拒绝确认并保留原存档。回选已确认皮肤也须校验本次预览结果。初次挂载默认图片及可选状态动作图片缺失仍允许现有降级，避免图片损坏阻断启动或不完整的可选动作阻止整套皮肤使用。确认返回失败时，选肤器显示既有多语言错误提示并保留选择窗口供用户取消或换装。

### 2026-10-07: 重复打开保留选肤会话
同一选肤会话重复打开窗口时不重置原皮肤和试穿状态，并以 `resetSelection: false` 刷新卡片文案。界面高亮继续对应预览目标，取消仍恢复会话最初的皮肤；新建会话才初始化选择。

### 2026-10-07: 加载回报绑定预览请求
不能仅凭皮肤 ID 复用历史加载结果。主进程为每次预览生成 `requestId` 并清空旧加载状态，渲染端在成功及失败回报中透传该编号；只接受当前目标与编号均匹配的预览回报。换肤或取消立即终止旧确认等待，提交前再次验证请求仍有效且窗口仍匹配，防止旧确认在新会话中恢复后写盘或关闭窗口。预览期间拒绝迟到的非预览当前皮肤回写，保留主进程对已确认状态的控制。

### 2026-10-07: 托盘交互后的失焦收尾
托盘菜单接管焦点时取消失焦关闭，但菜单关闭或仅点击托盘后重新安排一次宽限期后的焦点检查。窗口已经失焦，不依赖再次发生 `blur` 才执行回滚。焦点返回应用或菜单再次展开会取消检查，关窗也清理计时器与焦点监听器。

### 2026-10-07: 普通窗口生命周期替代失焦关闭
用户要求选肤器在切换工作窗口、打开 Windows 隐藏图标区后仍保持会话。此前的失焦回滚策略（包括上节的延时检查）不再适用；隐藏图标区属于系统界面，也无法靠桌宠自身的托盘菜单事件完整保护。删除 `blur` 关闭、焦点监听器与托盘活动接线，并恢复系统原生 `Tray.setContextMenu()`，不再需要临时的 `Menu.popup()` 保护方案。

窗口改为不置顶且允许最小化，再次打开恢复同一窗口和试穿高亮。确定提交，取消、关闭按钮或系统关闭窗口才回滚；原生 `close` 事件与程序关闭共享防重入标记，避免漏回滚或重复回滚。此前有关“焦点离开应用后关闭”的约定由本节替代。验证覆盖无人接管焦点时的持续试穿、其他工作窗口获得焦点、原生托盘菜单、最小化恢复，以及取消和系统关闭的回滚。

### 2026-10-07: 加载失败恢复渲染状态
必要图片校验失败不能只阻止确认和写盘。`SkinManager.applySkin` 保留上一套成功应用的皮肤路径，加载失败后恢复两宠立绘、走动帧、图片比例、状态图片及互动叠加层前缀，再以默认挂载策略重置动画缓存并重新抛出原加载错误。当前皮肤编号只在成功加载后更新，避免渲染状态停留在失败皮肤；若上一套也是未确认的成功试穿，则恢复该试穿，取消仍由主进程恢复会话最初的已确认皮肤。回归测试覆盖两宠立绘和走动帧失败、非默认图片比例恢复，以及失败后的再次成功换肤。

### 2026-11-20: 初始窗口尺寸与位置按工作区安全夹紧
`SkinSelectorWindow.getInitialSkinSelectorWindowBounds()` 对齐 `SettingsWindow`，将默认 `800×520` 窗口宽高与居中 `x`/`y` 坐标按 `display.workArea` 夹紧，避免高 DPI 或小尺寸工作区下选肤窗口超出屏幕边界；普通窗口层级及 `180ms` 置顶脉冲回落机制保持不变。

### 2026-12-01: 离屏候选预加载与原子提交替代先改后回滚
进一步将 `SkinManager.applySkin()` 从“先写入新路径再在 `catch` 回滚”演进为 `SpriteView.preloadCandidateSkin()` 离屏预加载校验 + `commitPreloadedSkin()` 原子切换：在 `pet-asset://` 异步解密/加载期间不修改 `Pet`、`SpriteView.imageMap` 与 `PetRenderer.skinPrefix`，从而彻底消除慢加载期间实时 DOM `<img src>` 的半途闪烁，以及必要素材损坏时实时 DOM 先触发 `onerror` 闪回退 emoji 再回滚的问题。
