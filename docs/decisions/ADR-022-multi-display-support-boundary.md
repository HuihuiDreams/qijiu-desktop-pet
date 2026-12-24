# ADR-022: 多显示器支持边界

## Status
Accepted

## Date
2026-05-12

## Context
桌宠应用使用一个透明的 Electron 窗口作为移动舞台。多显示器支持需要同时解决两个层面的问题：

- 主窗口必须覆盖完整的虚拟桌面，让小人可以被拖曳或自动行走到副屏。
- 移动系统必须避开不可见坐标空洞、任务栏占用区域、以及显示器右边和下边的外侧边缘。
- 在 Windows 混合 DPI 布局中，Electron `screen.getAllDisplays()` 返回的是 DIP 坐标，并且每个显示器都有自己的 `scaleFactor`。

用户实际观察到的布局里，主屏 `scaleFactor` 为 `1.5`，副屏 `scaleFactor` 为 `1`。这类布局下，如果直接把 Electron 的 `bounds` / `workArea` 当成 renderer 里的 CSS 坐标，会出现一串相关问题：

- 小人可以走到副屏，但会从副屏右边缘或下边缘继续走到看不见的位置。
- 小人走到副屏后，视觉大小发生变化。
- 自定义右键菜单在副屏上的视觉大小也发生变化。
- 喂食、修炼等灵力效果的大小和位置需要跟随小人的视觉缩放，否则会出现尺寸正确但中心偏移的问题。

这些问题不是单纯的移动 clamp 问题，而是三套坐标概念混在一起造成的：

- Electron 显示器 `bounds` / `workArea` 的 DIP 坐标。
- 一个跨多屏透明窗口内的 renderer CSS 坐标。
- 不同显示器缩放比例下的物理视觉大小。

## Decision
采用一条统一的多显示器坐标和视觉缩放管线：

1. 主 Electron 窗口在 Windows 上继续通过 `getVirtualDisplayBounds(screen.getAllDisplays())` 覆盖完整虚拟桌面；macOS 主窗口仅覆盖当前宠物所在屏幕，几何计算范围见下方“后续更新”。
2. 主窗口在适配显示器变化时同步设置 `minimumSize`、`maximumSize` 和 `bounds`，避免透明窗口被 Windows 或 Electron 自动收缩回主屏。
3. `displayBounds.js` 负责从每个显示器的 `workArea` 生成可行走区域，并先裁剪到该显示器的 `bounds` 内。
4. `getWalkAreasRelativeToBounds(displays, windowBounds, windowScaleFactor)` 将每个显示器工作区转换成主窗口内的相对坐标。
5. `windowScaleFactor` 取自主窗口左上角附近的显示器；当前单透明窗口模型以这个显示器作为 renderer 坐标基准。
6. 每个 `walkArea` 附带 `scaleRatio`：

   ```text
   display.scaleFactor / windowScaleFactor
   ```

7. `MovementSystem.normalizeWalkAreas()` 必须保留 `scaleRatio`，不能只保留 `{ x, y, width, height }`。
8. 移动系统基于这些标准化后的 `walkAreas` 做随机目标选择、旧目标修复、跨屏桥接、以及右/下边缘 clamp。
9. 渲染层使用同一份 `scaleRatio` 保持物理视觉大小一致：
   - `PetRenderer` 根据小人所在显示器缩放小人 DOM。
   - `ContextMenu` 根据右键位置所在显示器缩放自定义菜单。
   - 灵力光环和粒子效果根据小人或互动中心所在显示器缩放。
   - `InteractionSystem` 通过 `StageGeometry.getVisualScaleForPet()` 取每只小人所在显示器的 `visualScale`：互动触发距离为 `CONFIG.INTERACTION_DISTANCE` 乘两只小人 `visualScale` 的平均值，防交叠间距 `getMinimumInteractionXDistance()` 取两只小人 `size * visualScale` 的较大值（2026-12-01，`ee89b88`）。
10. 因为小人 DOM 使用 `transform-origin: top left`，灵力效果定位必须使用缩放后的视觉中心，而不是未缩放逻辑中心：

   ```text
   pet.x + (pet.size * visualScale) / 2
   pet.y + (pet.size * visualScale) / 2
   ```

11. 暴露 `window.__DEBUG_SCREEN()` 作为运行时调试入口，返回原始显示器信息、`windowScaleFactor`、`devicePixelRatio`、窗口尺寸、以及移动系统实际使用的 `walkAreas`。

### 实现备注

- `main.js` 通过 `screen-info` 向 renderer 发送 `width`、`height`、`walkAreas`、`windowScaleFactor` 和原始显示器诊断信息。
- `main.js` 在 `display-added`、`display-removed` 和 `display-metrics-changed` 后重新适配窗口和屏幕信息。
- `displayBounds.js` 负责显示器边界转换，保证这部分逻辑可以脱离 Electron 做单元测试。
- `MovementSystem` 在 `normalizeWalkAreas()` 中保留 `scaleRatio`，因为 UI 视觉缩放依赖和移动系统一致的显示器区域判断。
- `PetRenderer` 使用 `transform-origin: top left` 缩放小人，因此所有基于小人中心的效果都必须使用缩放后的视觉中心。
- `ContextMenu` 使用 CSS 变量 `--display-scale`，让菜单常态和 reveal 动画保持同一视觉比例；`measureMenuSize(visualScale)` 优先读取不受 `@starting-style` `0.92` 初始缩放影响的 `offsetWidth * visualScale` / `offsetHeight * visualScale`，且始终固定 `transform-origin: top left`（避免 `opensAbove` 在 `visualScale !== 1` 时混用 `bottom left` 产生纵向偏移）。
- `displayBounds.getActiveWindowPlatformRelativeToBounds()` 在传入 `windowScaleFactor` 时与 `walkAreas` / `taskbarPlatforms` 一致地将所属显示器的活动窗口顶边平台换算为主窗口 CSS 坐标并携带 `scaleRatio`（同时保持 `window.bounds` 仍为纯 DIP 供 `PresentationGuard` 使用，见 [ADR-030](./ADR-030-window-awareness.md)）。
- **后续更新 (2026-12-24)**：macOS 主窗口仅覆盖当前宠物所在屏幕（`currentPetDisplay`，缺省取窗口所在屏幕）。`DisplayService.sendScreenInfo()` 在 macOS 上仅向 `getWalkAreasRelativeToBounds()` 与 `getTaskbarPlatformsRelativeToBounds()` 传入该屏，并移除缩放后的包围盒事后过滤，避免 2× Retina 主屏 + 1× 外接屏双向迁移时其他屏幕的幽灵行走区与 Dock 平台泄漏；`displays` / `adjacentDisplays` 载荷仍覆盖全部屏幕，Windows 仍按全部显示器计算。

## Alternatives Considered
### 直接把 Electron DIP 坐标当作 renderer CSS 坐标

- 优点：实现简单，在所有显示器缩放一致时看起来可用。
- 缺点：混合 DPI 环境下会算错副屏宽高和可见边界，也会导致视觉尺寸不一致。
- 结论：拒绝。该方案正是副屏右/下边缘越界和视觉大小变化的根因。

### 只在 `MovementSystem` 内加强 clamp

- 优点：改动范围小，移动系统内部即可处理部分旧目标和越界目标。
- 缺点：如果源头的显示器坐标已经错了，移动系统只能在错误边界内 clamp，无法修复视觉缩放。
- 结论：拒绝作为完整方案。保留移动系统防线，但必须配合主进程坐标转换。

### 每个显示器创建一个透明窗口

- 优点：每个窗口可以天然使用所在显示器的缩放和边界。
- 缺点：拖拽跨屏、窗口置顶、点击穿透、状态保存、跨屏行走和互动都会显著复杂化。
- 结论：暂不采用。当前单窗口模型在显式坐标转换后更简单、更可控。

### 使用物理像素坐标重建整套移动系统

- 优点：概念上能绕开 Electron DIP 与 CSS 坐标的部分歧义。
- 缺点：renderer 事件、DOM 定位、CSS transform 和 Electron IPC 仍会回到 CSS 坐标；需要在更多边界上来回转换，错误面更大。
- 结论：拒绝。移动和渲染都继续使用 renderer 坐标，只在主进程显示器边界输入处做一次显式转换。

### 只修移动边界，不修视觉缩放

- 优点：变更更小。
- 缺点：小人、右键菜单、灵力效果在副屏上的视觉大小不一致，影响核心体验。
- 结论：拒绝。桌宠的核心体验依赖跨屏后仍然看起来像同一个小人。

## Consequences
- `walkAreas` 现在是富对象，至少包含 `{ x, y, width, height, scaleRatio }`。
- 后续任何围绕小人定位的视觉元素，都应复用同一套显示器 scale 逻辑，不应直接写 `pet.x + pet.size / 2`。
- 跨屏自动行走区分分离屏幕空洞与相连屏幕接缝：分离显示器之间继续通过 `bridgeToTargetArea()` 跨越不可见坐标空洞；首尾严密相接（排除重叠区间与纯对角接触）且存在共享横轴可达通道 `[corridorMin, corridorMax]` 的水平/垂直 `walkAreas` 由 `_getAxisSeamCorridor()` 识别，并由 `_getSeamLayout()` 按布局缓存接缝与多屏最短路 `nextHopMatrix`（随 `_ensureAreaCaches()` 失效重建，配合就地更新 `_navState` 的 `_resolveCrossDisplayStep()` / `_applySeamGate()` 保持帧内零对象与零闭包分配，见 [ADR-012](./ADR-012-render-performance-optimization.md)）。斜向或串联多跳跨屏（含三屏链路及 `active-window-top` / `taskbar-edge` 表面平台，见 [ADR-030](./ADR-030-window-awareness.md) 与 [docs/structure.md](../structure.md)）先对齐接缝出入口公共通道再越过接缝，合法跨接缝期间（`canStraddleAdjacentWalkAreas()`）将坐标钳制在 `[seamMin, seamMax] × [corridorMin, corridorMax]` 而不回退单屏 `clampPetToWalkAreas()`（同时 `getMovementScaleForPet()` 在脱离单屏完整边界后无条件匹配活跃接缝并将候选屏限制在接缝两侧屏幕内，防止 `< 1` 分数倍率下未缩放中心越界误回退 `1.0`，且在较大倍率会超出公共通道或邻屏末端时限制为 `activeSeam.minScale`），避免不等高/不等宽屏幕越入不可见空洞或被欧氏最近点反向弹回死循环；同屏移动和到达目标后仍必须 clamp 回可见工作区，且 `moveTowardTarget()` 与 `idle → walking` 统一由 `_syncPetDirection()` 按实际步进水平位移（起走存在跨屏接缝首跳时按 `step.x - pet.x`，否则按 `pet.targetX - pet.x`）更新 `pet.direction`，水平零位移保留原朝向。
- 拖拽释放、重置位置、读取存档和屏幕信息变化后，都应调用同一套可达性修正，避免遗留坐标停在不可见区域。
- 单元测试需要覆盖：
  - 虚拟桌面边界计算。
  - `workArea` 裁剪到 `bounds`。
  - 混合 DPI 下的 `scaleRatio` 转换。
  - `MovementSystem` 标准化后仍保留 `scaleRatio`。
  - 旧目标修复和副屏右/下边缘 clamp。
  - 灵力光环大小和视觉中心对齐。
- 现场排查多屏问题时，优先在 DevTools 中查看：

  ```js
  window.__DEBUG_SCREEN()
  window.__DEBUG_PETS.yueqi
  window.__DEBUG_PETS.shenjiu
  ```

### 已知边界

- 当前模型仍以一个跨屏透明窗口承载所有宠物和 UI。它依赖 Electron 在目标 Windows 布局下允许 `enableLargerThanScreen` 和固定窗口 bounds 生效。
- `scaleRatio` 解决的是混合 DPI 下的视觉比例和可见区域换算，不代表每个显示器都有独立 renderer 或独立 `devicePixelRatio`。
- 如果现场仍出现副屏不可见区域，需要优先比较 `window.__DEBUG_SCREEN()` 中的 `displays`、`walkAreas`、`movementWalkAreas` 与宠物坐标，而不是先改随机移动逻辑。
