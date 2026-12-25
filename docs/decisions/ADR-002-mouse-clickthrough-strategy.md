# ADR-002: 鼠标穿透与交互区域切换策略

## Status
Accepted

## Date
2026-04-28

## Context
桌面宠物应用创建了一个覆盖全屏的透明窗口。面临的核心矛盾是：
- 透明区域必须让鼠标事件穿透到桌面（用户能正常使用电脑）
- 角色本体、右键菜单、状态面板必须能接收鼠标事件

Electron 提供了 `BrowserWindow.setIgnoreMouseEvents(ignore, options)` API。`{ forward: true }` 选项允许在穿透模式下仍然接收 `mousemove` 事件，使得我们可以检测鼠标是否进入了角色区域。

## Decision
采用"动态切换"策略：

1. **默认状态**: `setIgnoreMouseEvents(true, { forward: true })` — 全窗口鼠标穿透
2. **鼠标进入角色/菜单/面板**: `setIgnoreMouseEvents(false)` — 解除穿透
3. **鼠标离开交互区域**: 恢复穿透（但需检查是否有菜单/面板打开）

关键守卫条件（在 `mouseleave` 中）：
```javascript
const menuOpen = !document.getElementById('context-menu').classList.contains('hidden');
const panelOpen = !document.getElementById('status-panel').classList.contains('hidden');
if (!pet.isDragging && !menuOpen && !panelOpen) {
  window.electronAPI.setIgnoreMouseEvents(true, { forward: true });
}
```

## Alternatives Considered
### 多窗口方案（每个角色一个小窗口）
- Pros: 天然不需要全屏穿透，每个窗口只包含角色
- Cons: 两个独立窗口之间无法做碰撞检测（不知道对方坐标），需要 IPC 通信
- Rejected: 增加架构复杂度，碰撞检测延迟不可控

### CSS `pointer-events` 方案（不切换 Electron API）
- Pros: 纯前端实现，不需要 IPC
- Cons: `pointer-events: none` 只能阻止网页内的事件传播，不能让事件穿透到桌面
- Rejected: 无法实现真正的桌面穿透

## Consequences
- 所有新增的可交互 UI 元素（菜单、面板、对话框）都必须在 `mouseenter` 时调用 `setIgnoreMouseEvents(false)`，在关闭/隐藏时恢复穿透
- `mouseleave` 守卫条件需要随 UI 元素增加而更新
- 拖曳期间必须锁定非穿透状态直到 `mouseup`
- **后续更新 (2026-06-30)**: 动态切换鼠标穿透的核心决策仍然有效，但早期 `mouseleave` 守卫示例不再覆盖全部实现细节。当前实现还包括 `leaseMs` 穿透租约、拖拽 watchdog、拖拽开始/结束通知、天气粒子交互静音，以及右键菜单等交互面的主动租约续期。新增交互元素仍应遵守默认穿透、交互期间解除穿透、关闭后恢复穿透的原则；具体边界以 `main.js` 的 `setMousePassthrough()`、`ipcContracts.js` 的鼠标穿透参数归一化、`PetRenderer.js` 和 `ContextMenu.js` 的当前实现为准。
- **后续更新 (2026-11-17)**: "关闭/隐藏时恢复穿透"有一个例外：关闭时指针仍停在宠物上（拖拽结束、按 ESC 关闭右键菜单），不会再触发宠物的 `mouseenter`，直接恢复穿透会让下一次点击落到下层应用。`PetRenderer` 的拖拽结束路径与 `ContextMenu.hide()` 在这种情况下都改为发送不带 `leaseMs` 的 `setIgnoreMouseEvents(false)`（同时取消未到期租约），由宠物的 `mouseleave` 负责恢复穿透。
- **后续更新 (2026-11-20)**: 移除 `ContextMenu` 中仅在 `.hidden` 状态下触发 `setIgnoreMouseEvents(true, { forward: true })` 的 `menuEl` `mouseleave` 监听器，防止菜单在指针仍停在宠物上方关闭时绕过 `hide()` 的 `.pet:hover` 守卫提前恢复穿透。
- **后续更新 (2026-12-24)**: 跨宠与续期补强。`PetRenderer` 在实例级维护活跃/待定拖拽宠物集合，拖拽结束的 100ms 延迟恢复与宠物 `mouseleave` 恢复穿透前，须确认没有其他宠物正在（或即将）拖拽，且文档中无其他 `.pet:hover`，避免松开宠物 A 后立即操作宠物 B 时穿透闪断。拖拽期 `mousemove` 的 `leaseMs: 1000` 续期节流至约 200ms，`ContextMenu` 悬停期的 `leaseMs: 10000` 续期节流至约 2000ms；开始拖拽、`show()`、`mouseenter` 仍立即发送。`_dragPets` 记录判定器并实时读取 `pet.isDragging || pendingDrag`，外部调试路径直接清零 `pet.isDragging` 时不会残留脏记录阻塞穿透恢复。
