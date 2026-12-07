# ADR-012: 渲染层性能优化与防抖

## Status
Accepted

## Date
2026-05-01

## Context
随着游戏的运行，我们发现桌宠应用占用了大量的 CPU 资源，并伴随较高的内存波动。分析后发现，在游戏的主循环（每秒 60 帧）中存在大量的低效 DOM 操作：
1. 宠物的移动通过修改 `style.left` 和 `style.top` 实现，导致浏览器频繁触发极其昂贵的“布局重排”（Layout Thrashing）。
2. `PetRenderer.js` 中无论状态是否改变，每帧都在频繁操作元素的 `classList`。
3. `StatusBar.js` 每次数据更新时，都使用 `innerHTML` 销毁并重建整个状态面板的 DOM 树，产生巨大的垃圾回收 (GC) 压力。

由于 Electron 本质上是 Chromium，DOM 操作的开销会直接转化为内存和 CPU 的高负载。

## Decision
我们决定对渲染层及主进程进行多维度的性能与内存重构：

**渲染层优化：**
1. **硬件加速移动**：将宠物的坐标移动从 `left`/`top` 改为使用 `transform: translate3d(x, y, 0px)`，这会将渲染推给 GPU，完全消除由于移动产生的布局重排。
2. **状态缓存 (Dirty Check)**：在 `PetRenderer` 引入 `_renderedState` 和 `_renderedDirection` 等内部缓存变量。只有当逻辑层的状态实际发生变化时，才触碰 DOM API（如 `classList.add`/`remove`）。
3. **静态 DOM 与增量更新**：重写 `StatusBar`，初始化时一次性建立好 DOM 结构并保留对需要变更的节点（进度条宽度、数值文本）的引用。更新时仅精确修改这些节点的 `style.width` 和 `textContent`，彻底弃用 `innerHTML` 更新模式。

**主进程内存优化：**
1. **禁用站点隔离 (Site Isolation)**：纯本地应用不需要跨站隔离，禁用后可大幅减少多进程的基础内存开销。
2. **限制 V8 堆内存**：通过 `--max-old-space-size=128` 强制 V8 积极回收垃圾内存。
3. **禁用冗余功能**：关闭 `HardwareMediaKeyHandling` 等不需要的 Chromium 特性。

## Alternatives Considered
- **迁移到更底层的渲染引擎 (如 PixiJS/WebGL)**: 虽然性能上限更高，但会增加大量引入成本和重写负担。优先尝试通过 DOM 优化解决。

## Consequences
- **大幅降低 CPU 负载**：避免了无意义的重排和重绘。
- **减少内存抖动与整体占用**：避免了每帧创建新 DOM 节点带来的 GC 峰值，主进程的内存限制有效压低了闲置内存的水位。
- **维护成本微增**：`StatusBar` 的代码结构比直接拼字符串更复杂（需要维护节点引用），但在高频 UI 更新的场景下这是必须付出的代价。
- **后续更新 (2026-06-30)**: 本 ADR 中“`StatusBar` 初始化静态 DOM 并增量更新节点”的决策描述适用于当时的内嵌状态面板。当前架构中，`src/ui/StatusBar.js` 只负责把宠物状态快照发送给独立状态窗口（且内置快照哈希缓存跳过未变化帧，仅在数值变化时发 IPC）；实际 DOM 渲染由 `src/statusWindow.js` 完成（最初每次变化用 `replaceChildren()` 重建，[ADR-048](./ADR-048-modern-web-standards-adoption.md) 起在结构不变时改为 `updatePetStatsBlock()` 就地更新，仅首次加载、列表变动或语言切换时调用 `replaceChildren()`）。状态窗口的尺寸反馈与稳定性约束以后续 [ADR-027](./ADR-027-status-window-width-growth-fix.md)、[ADR-048](./ADR-048-modern-web-standards-adoption.md) 和 `docs/structure.md` 为准。`PetRenderer` 的 `transform` 移动、状态 dirty check 和主进程内存优化（其中“禁用站点隔离”一项已在安全加固中恢复，`AppLifecycle.js` 移除 `disable-site-isolation-trials`）仍是当前有效指导。
- **后续更新 (2026-07-23)**: 天气粒子层 (`WeatherParticleLayer`) 的渲染优化也延续了本 ADR 提倡的缓存与防抖（Dirty Check）原则。通过缓存 `normalizePets` 和 DOM `_groups` 引用，并引入位置 delta 检查跳过无用 DOM style 写入（规避 Layout Thrashing）；同时在 CSS 层面剥离了开销高昂的 GPU 合成属性（`mask-image`、`clip-path` 动画和 `drop-shadow`），改用 `opacity` 淡入淡出以消除重光栅化成本。
- **后续更新 (2026-10-17)**: 推进了全面的运行时与渲染帧内降耗优化：1) 在 `PetRenderer.update` 中对 `transform` 与 `--pet-image-scale` 补充了基于 `_renderedX`、`_renderedY`、`_renderedVisualScale` 与 `_renderedImageScale` 的 Dirty Check，彻底消除静止状态下的每帧冗余 DOM 样式改写；2) 在 `WeatherAwarenessSystem.getCurrentState` 与 `MovementSystem.setSurfacePlatforms` 中引入入参/状态快照复用缓存，消除 60/120FPS 渲染循环内的冗余对象创建与数组规整 GC 开销；3) 桌宠隐藏态（`!isVisible`）下主动挂起 `requestAnimationFrame` 并在恢复显示时重置 `lastTime` 唤醒循环，实现后台空转 0 开销；4) 在主进程 `meetingDetector` 中对 macOS 下的系统二进制路径探测增加模块级缓存，并将多会议应用探测由串行优化为 `Promise.all` 并行采集，降低轮询系统调用延迟与阻塞。
- **后续更新 (2026-11-22)**: 针对行走态与天气叠加场景继续消除每帧冗余开销：1) `MovementSystem` 增加 `getWalkAreas()` / `getMovementAreas()` 结果缓存（按区域引用/长度/舞台尺寸/任务栏高度失活）、`findMatchingWalkArea()` 单表面平台归一化缓存，以及零临时数组分配的 `getReachableTargetRange()` 与 `getNearestPositionInWalkAreas()` 单次遍历；2) `WeatherParticleLayer._applyGroupStyle()` 拆分为按属性粒度的 Dirty Check，宠物行走期间仅修改 `transform`，避免每帧重复写入 `width`、`height` 等触发布局重算的样式；3) `src/app.js` 缓存 `document.body.dataset.weather` / `timePhase`，跳过渲染循环内每帧跨 Blink 边界的 `DOMStringMap` 读取。
- **后续更新 (2026-12-01)**: `WeatherParticleLayer.sync()` 判断是否重建粒子层时不再比较缩放比例与互动状态（`cfb7bf4`）。只有粒子层尚未创建，或天气类型、降水强度、风力强度、宠物数量变化时，才清除并重建粒子 DOM；显示器缩放与互动状态改由每帧调用的 `positionGroups()` 处理：按 Dirty Check 写入粒子层与各粒子组的 `--weather-effect-scale`，互动期间让第一组粒子覆盖两只宠物所在区域并隐藏第二组，互动结束后恢复各自跟随，且只在互动期间查询 `#interaction-overlay`。宠物跨屏或互动开始、结束时不再整层重建粒子节点。

