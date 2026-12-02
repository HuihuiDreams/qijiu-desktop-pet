# ADR-019: 处理系统休眠后的时间跳跃 (Handling Time Jumps After System Sleep)

## Status
Accepted

## Date
2026-05-10

## Context
用户反馈在电脑进入睡眠/休眠模式（Sleep Mode）很长时间后唤醒，发现桌宠的属性数值没有变化，且没有触发预期的“离线归来”欢迎对白。尽管应用在休眠期间一直保持开启状态，但时间流逝的影响未能正确体现。

### 问题分析
1. **循环暂停**：在浏览器/Electron 环境中，当电脑进入休眠时，`requestAnimationFrame` 会被挂起，游戏主循环停止运行。
2. **时间跳跃（仅 Windows）**：在 Windows 上，当电脑唤醒时，`performance.now()` 会返回当前时间，导致唤醒后的第一帧 `deltaMs` 变得极其巨大（可能是数小时）。
3. **时间冻结（macOS 特有）**：在 macOS 上，`performance.now()` 在睡眠期间会**冻结**，唤醒后从暂停值继续，而非跳跃到当前墙钟时间。因此 `deltaMs` 只是一个正常帧间隔（~16ms），**无法检测到休眠发生**。
4. **逻辑失效**：
   - 现有的 `NurtureSystem.update` 使用 `if` 判断而非 `while` 循环处理衰减，导致无论跳跃多久，单帧内只执行一次衰减。
   - 欢迎对白逻辑原本只写在 `app.js` 的初始化（Load）阶段，未考虑到应用不关闭直接从休眠中唤醒的情况。
   - 巨大的 `deltaMs` 直接传递给物理/运动系统会导致物体瞬间位移过大（暴走）。

## Decision
采用**双轨策略**，分别针对 Windows 和 macOS 的不同行为：

### 路径 A：帧间隔跳跃检测（主要覆盖 Windows）
1. **睡眠唤醒检测**：在 `app.js` 的 `gameLoop` 中增加逻辑，若 `deltaMs > 60000`（1分钟），判定为经历了系统休眠或挂起。
2. **即时离线结算**：在检测到跳跃时，立即调用 `applyOfflineDecay(offlineMs)` 模拟离线时长结算属性。
3. **触发动态欢迎语**：在休眠唤醒后，根据跳跃时长（每 2 小时为一个时辰）动态触发"你走了几个时辰"的欢迎对白。
4. **时间压制 (Time Capping)**：结算完跳跃时间后，强行将该帧的 `deltaMs` 重置为 `16ms`（约 1 帧），确保后续的运动系统和动画系统不会因巨大的时间差而崩溃。
5. **即时保存**：唤醒后立即执行 `timeSystem.save()`，确保离线结算后的数值被持久化。
6. **累加器鲁棒性**：在 `TimeSystem.update` 中使用取模运算 (`%=`) 处理 `saveAccumulator`，防止在极端时间跳跃下残留巨大值导致连续帧强制存档。

### 路径 B：powerMonitor 事件驱动（主要覆盖 macOS）
1. **suspend 事件**：主进程在 `powerMonitor.on('suspend')` 中记录 `Date.now()` 墙钟时间戳，并通知渲染进程立即存档。
2. **resume 事件**：主进程在 `powerMonitor.on('resume')` 中用 `Date.now() - suspendTimestamp` 计算真实睡眠时长，通过 IPC `system-resumed` 消息发送给渲染进程。
3. **渲染进程处理**：收到 `system-resumed` 后，与路径 A 相同地执行 `applyOfflineDecay`、触发欢迎对白、即时保存。

两条路径互不干扰——在 macOS 上 `deltaMs` 永远不会超过 60000，所以路径 A 不触发；在 Windows 上路径 B 同样有效但路径 A 已先行处理。

## Alternatives Considered
### 只让 `NurtureSystem.update` 用 `while` 消化巨大 `deltaMs`
- 优点：改动集中在数值系统内，能让饥饿、灵力和心情按时间补算。
- 缺点：运动、动画、欢迎对白和保存逻辑仍会收到异常大的单帧时间差，无法完整解决唤醒后的表现问题。且在 macOS 上 deltaMs 根本不会跳跃，此方案同样无效。
- 结论：拒绝。休眠唤醒是跨系统事件，需要在 game loop 边界统一识别和压制。

### 完全忽略超过阈值的 `deltaMs`
- 优点：可以避免桌宠瞬间位移过大，运动系统最稳定。
- 缺点：会丢失休眠期间的养成时间，用户仍看不到离线衰减和欢迎对白。
- 结论：拒绝。稳定性不能以牺牲养成时间一致性为代价。

### 依赖应用重启时的离线结算
- 优点：复用已有启动流程，不需要处理运行中休眠。
- 缺点：用户只睡眠/唤醒电脑但不退出应用时不会触发该流程，正是本问题的复现路径。
- 结论：拒绝。运行中唤醒必须和关闭后重启保持一致的时间体验。

### 仅依赖 powerMonitor 事件（不保留路径 A）
- 优点：统一为单一路径，代码更简洁。
- 缺点：路径 A 已稳定运行并已覆盖 Windows 场景。若 powerMonitor 事件在某些极端条件下漏发（例如快速休眠/唤醒），路径 A 仍能兜底。
- 结论：拒绝。保留双轨以提升覆盖鲁棒性。

## Consequences
- **优点**：完美解决了所有平台（Windows 和 macOS）上电脑不关机、只进入休眠模式下的养成体验断档问题，使"离线衰减"和"欢迎对白"在所有场景下表现一致。
- **性能**：由于使用了专门的离线结算函数，即使跳跃时间很长，计算也是瞬间完成的，不会造成掉帧。
- **稳定性**：通过 `deltaMs` 压制，避免了系统唤醒后桌宠瞬间"飞走"的潜在 Bug。
- **后续更新 (2026-11-17)**：`OfflineReturnSystem.handleOfflineReturn` 统一把衰减时长夹到 `CONFIG.MAX_OFFLINE_MS`（7 天，与 `TimeSystem.getOfflineTime` 的存档封顶一致）。此前只有存档加载路径封顶，唤醒的墙钟差值与游戏循环帧间隔在系统时钟大幅前跳时不受限。
- **后续更新 (2026-12-01)**：修复双轨策略在 `performance.now()` 跨睡眠持续计时的平台（如 Windows Modern Standby）上因路径 A（`gameLoop` `deltaMs > 60000`）与路径 B（全平台发送的 `system-resumed` IPC）同时触发而重复结算同一段睡眠衰减的问题。`OfflineReturnSystem` 新增墙钟水位线 `lastOfflineSettledAt`，无论两条路径谁先到达，重叠睡眠区间只结算一次未覆盖时长，且 `src/app.js` 在 `onSystemResume` 回调中同步刷新 `lastTime = performance.now()`；同时 `handleSystemResume` 在末段 `offlineMs <= DECAY_INTERVAL`（如 macOS 开盖前 5 分钟内刚经历过后台 Dark Wake 结算）但用户恢复可见且累计离开满 2 小时时，仍补触发回归问候气泡并刷新 `lastVisibleTime`。
- **后续更新 (2026-12-01，非休眠长帧钳制)**：路径 A 只处理 `deltaMs > 60000` 的睡眠跳跃，100ms–60000ms 的非休眠长帧此前原样传给运动、屏保与精灵帧系统，`MovementSystem.moveTowardTarget()` 按 `deltaMs / 16.666` 放大步长，宠物会在一帧内走出很远。`src/app.js` 的 `gameLoop` 现计算 `motionDeltaMs = Math.min(deltaMs, 100)`，只传给 `MovementSystem.update()`、`ScreensaverSystem.update()` 与 `SpriteView.update()`；`NurtureSystem`、`TimeSystem`（自动存档）、`InteractionSystem`、`AmbientDialogueSystem`、跨屏迁移冷却与状态面板刷新计时仍使用真实 `deltaMs`，养成数值和各类计时器不因钳制变慢。`deltaMs > 60000` 时仍先按路径 A 结算并把 `deltaMs` 重置为 16ms，所以钳制实际只在 100ms < `deltaMs` ≤ 60000ms 时生效。同时 `NurtureSystem.update()` 的充能的奇迹能量恢复改按 `Math.min(deltaMs, prevStateTimer)` 计算：长帧跨过充能结束时，只按剩余的充能时长恢复奇迹能量，不再按整帧时长多加。
