# ADR-004: 拖曳实现方案

## Status
Accepted

## Date
2026-04-28

## Context
初始版本中，宠物角色无法被用户拖曳移动。原因是 `PetRenderer.js` 只实现了 `mouseenter`/`mouseleave` 切换鼠标穿透，但完全缺少拖曳相关的事件处理链。

拖曳在桌面宠物应用中的特殊难点：
1. 透明窗口全局穿透模式下，`mousemove` 和 `mouseup` 事件可能在鼠标移出角色元素后丢失
2. 拖曳期间移动系统不能覆盖用户设定的位置
3. 拖曳结束后需要恢复鼠标穿透状态

## Decision
在 `PetRenderer.createPetElement()` 中实现完整的拖曳链：

1. `mousedown`（在角色元素上）：
   - 设置 `pet.isDragging = true`
   - 记录鼠标与角色左上角的偏移量
   - 锁定 `setIgnoreMouseEvents(false)` 防止穿透
   - 将角色状态切换为 `idle` 并暂停走动

2. `mousemove`（绑定在 `document` 上，而非角色元素上）：
   - 仅当 `pet.isDragging` 时更新 `pet.x` / `pet.y`
   - 绑定在 `document` 上确保鼠标移出角色范围后仍能追踪

3. `mouseup`（绑定在 `document` 上）：
   - 设置 `pet.isDragging = false`
   - 延迟 100ms 后恢复 `setIgnoreMouseEvents(true, { forward: true })`
   - 重置 `pet.idleTimer` 使角色在放下后稍作停留再开始走动

同时在 `MovementSystem.update()` 顶部增加守卫：
```javascript
if (pet.isDragging || pet.isBusy()) return;
```

## Alternatives Considered
### HTML5 Drag and Drop API
- Pros: 浏览器原生支持
- Cons: 会显示拖曳幽灵图像，触发 `dragstart` 后原元素不可控，不适合实时位置更新
- Rejected: 需要的是实时位置跟随，不是文件拖放语义

### 使用 CSS `transform` 而非 `left`/`top`
- Pros: GPU 加速，理论性能更好
- Cons: 碰撞检测依赖 `pet.x`/`pet.y` 数值，用 `transform` 需要额外解析
- Rejected: `left`/`top` 在当前规模下性能足够，且代码更直观

## Consequences
- `Pet` 类新增 `isDragging` 属性
- 每个角色在 `document` 上注册了 `mousemove` 和 `mouseup` 监听器（共 4 个）
- 未来如果角色数量增加，需要考虑事件监听器的管理和清理

## 后续更新 (2026-11-13)

拖拽结束（`mouseup` 延迟 100ms、watchdog 超时、窗口 `blur`）恢复穿透前，`PetRenderer.js` 增加两项判断：指针是否仍在宠物元素上（`el.matches(':hover')`），以及右键菜单是否打开。任一成立就保持可交互，交给 `mouseleave` 恢复穿透。原因是拖拽时宠物跟随指针，松手时指针几乎总在宠物上，`mouseenter` 不会再次触发，无条件恢复会让下一次点击落到下层应用。

保持可交互时，仅"返回"并不够：拖拽期间 `mousedown`/`mousemove` 持续下发的 `setIgnoreMouseEvents(false, { leaseMs: 1000 })` 会在主进程启动 1000ms 定时器（`PetWindow.setPetWindowMousePassthrough`），到期把窗口改回穿透，只有再次调用才会清掉。因此指针仍在宠物上时，`restoreMousePassthroughIfIdle()` 会再发送一次不带 `leaseMs` 的 `setIgnoreMouseEvents(false)` 取消该租约；菜单已打开时不发送，避免取消 `ContextMenu` 自己的 10 秒租约。详见 [审核复核 H2](../archive/code-review-audit-verification-2026-11-13.md) 与 [ADR-002](./ADR-002-mouse-clickthrough-strategy.md)。

## 后续更新 (2026-12-01)

为避免用户原地左键轻点宠物（查看对话气泡或关闭久坐提醒）时被误判为拖拽并立即打断 30 秒打坐回灵或 20 秒休息动作，`PetRenderer` 为左键拖拽引入 `4px` 指针位移阈值（`DRAG_THRESHOLD_PX = 4`）：`mousedown` 仅记录按下起点与 `pendingDrag`（屏保或久坐提醒激活期间通过 `canStartDrag` 直接忽略），待 `mousemove` 位移达到 `4px` 后才真正置 `pet.isDragging = true`、清零被打断定时动作的 `pet.stateTimer = 0`、切换 `idle` 并通知 `notifyDragStarted()`。

阈值带来的配套约定：
- **轻点仍有回应**：`src/app.js` 的左键 `click` 不再要求宠物空闲。打坐、休息、进食中的宠物被轻点时保持原动作并回一句话（深夜为梦话，否则为闲聊）；双人互动（`interacting`）与被摸头（`patted`）时已有专属气泡，不再叠加。此前 `mousedown` 先把宠物切回 `idle`，轻点总能出气泡，引入阈值后不能因此变成“点了没反应”。
- **按下期间保持可交互**：`pendingDrag` 期间 `mouseleave` 不恢复点击穿透，否则宠物在按住的指针下走开后，后续 `mousemove` 会落到下层窗口而无法起拖；松手后由 `finishDrag()` 的待定分支在 100ms 后按 `:hover` 决定是否恢复穿透，保证覆盖整个桌面的透明窗口不会继续拦截点击。
- **起拖时重算偏移**：越过阈值前 `MovementSystem` 仍在运行，`activateDrag()` 按宠物当前位置重算 `dragOffsetX/Y`，避免一开始拖拽就跳回按下时的位置。
- **二次校验与拖后防误触气泡（2026-12-02）**：`activateDrag()` 跨过 `4px` 阈值时再次检查 `canStartDrag(pet)`，避免 `mousedown` 后才触发的屏保或久坐提醒被随后拖动打断；真正激活过拖拽并松手时抑制紧随其后的同次 `click` 事件，避免拖动定位后顺手多弹一句对话（由 `mouseup` 后短定时器与下一次 `mousedown` 复位，确保异常中断后的新一次轻点不受影响）。
