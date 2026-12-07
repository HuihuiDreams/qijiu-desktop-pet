# ADR-025: 更新进度弹窗与本地打包更新测试

## Status
Accepted

## Date
2026-05-22

## Context
有用户反馈点击“检查更新”之后看起来没有反应。实际更新检查已经触发，但即时状态只体现在托盘菜单文案里。用户点击菜单项后通常会关闭托盘菜单，因此很容易错过“正在检查更新”的状态反馈。

下载阶段也有类似问题：用户确认下载新版本后，下载状态主要显示在托盘菜单和任务栏进度里。当前桌宠主窗口是透明桌面窗口，任务栏进度不一定明显或可靠，因此需要一个更直观的屏幕内反馈。

同时，自动更新必须在打包态验证。开发态被 `app.isPackaged` 明确拦截，`npm run dev` 不能覆盖 `electron-updater` 的真实检查、下载和安装流程。但为了日常验证，又不希望每次都发布真实 GitHub Release。

## Decision
新增一个由主进程管理的轻量更新进度窗口，并让 `updateManager.js` 通过注入式 `updateProgressUi` 适配器驱动它。

更新流程调整为：

1. 用户手动检查更新后，立即显示“正在检查更新”的独立窗口，并使用不确定进度条。
2. 发现新版本时，先关闭检查窗口，再显示原有“是否下载”的确认弹窗。
3. 用户确认下载后，重新显示进度窗口，切换为带百分比的下载进度条。
4. 收到 `download-progress` 事件时，同时更新进度窗口和原有主窗口进度。
5. 无可用更新、更新失败或下载完成时，先关闭进度窗口，再显示原有结果弹窗。

进度窗口在 `main.js` 中实现，使用一个加载 `data:` URL 的小型 `BrowserWindow`。窗口启用 `contextIsolation` 和 `sandbox`，禁用 Node 集成，并在生成 HTML 前转义动态文本。这样可以把 UI 细节留在主进程，同时让 `updateManager.js` 只依赖可注入接口，继续保持单元测试友好。

为了在不发布 GitHub Release 的情况下测试 packaged 更新流程，新增两个 electron-builder 测试配置：

- `docs/archive/electron-builder.update-test-old.yml`：构建当前版本的测试旧包。
- `docs/archive/electron-builder.update-test-new.yml`：通过 `extraMetadata.version` 构建一个伪装的新版本。

两个测试配置都使用独立的 `appId`、`productName`、`extraMetadata.name` 和安装包文件名，避免和正式安装版、正式更新缓存相互污染。测试更新源使用 generic provider，并指向 `http://localhost:8765/`。

`dist-update-test/` 是一次性测试构建输出，因此加入 `.gitignore`。

## Alternatives Considered
### 继续只使用托盘菜单状态
- 优点：实现最简单，不新增窗口。
- 缺点：用户已经明确错过了托盘里的状态变化；菜单点击后会关闭，无法解决“没反应”的感知问题。
- 结论：拒绝。问题本身就是缺少可见反馈。

### 只使用系统原生弹窗
- 优点：实现简单，用户熟悉。
- 缺点：Electron `dialog.showMessageBox` 无法显示真正的下载进度条；下载过程中用阻塞式“正在下载”弹窗也不适合长耗时操作。
- 结论：拒绝。它无法提供用户预期的进度体验。

### 把进度 UI 放到 renderer 主窗口里
- 优点：可以复用前端样式。
- 缺点：更新是主进程职责；桌宠窗口可能被隐藏、透明、点击穿透或不适合作为更新状态载体。这样还会增加 IPC 表面积。
- 结论：拒绝。由主进程拥有独立进度窗口更简单、更稳定。

### 用草稿或私有 GitHub Release 测试
- 优点：更接近正式发布环境。
- 缺点：流程慢，需要上传发布资产，并且有误暴露测试版本或干扰真实用户的风险。
- 结论：不作为日常验证方式。正式发布前仍可用 GitHub Release 做最终验证，但本地 generic provider 更适合作为快速测试路径。

## Consequences
- 用户点击“检查更新”后会立即看到屏幕内反馈。
- 下载进度在托盘菜单关闭后仍然清晰可见。
- `updateManager.js` 通过注入式 `updateProgressUi` 保持可测试，不直接依赖 Electron 窗口实现。
- 主进程新增一个小型 `BrowserWindow`，因此生命周期清理变得重要。当前实现会在无更新、发现更新、失败和下载完成路径关闭该窗口。
- 本地更新验证需要构建并安装测试包，但不需要发布真实 Release。
- 某些 Windows 环境中，`127.0.0.1:8765` 可能被本机软件占用或拦截。本机测试中 `127.0.0.1` 返回 `ERR_EMPTY_RESPONSE`，因此测试配置使用 `localhost:8765`。
- **后续更新 (2026-06-09)**: 本 ADR 中“更新进度窗口使用 `data:` URL 和生成 HTML”的实现方案已被后续安全加固取代。当前进度窗口由 `main.js` 加载本地 `src/update-progress.html`，配合 `src/update-progress.css`、`src/update-progress.js` 和 `updateProgressPreload.js`，通过 IPC 接收进度 payload，不再使用 `data:text/html`、内联脚本或 `webContents.executeJavaScript()`。这次替代记录在 [ADR-014](./ADR-014-electron-security-hardening.md) 与 [ADR-029](./ADR-029-security-audit-and-local-hardening.md) 的补充段落中。本 ADR 的“可见更新进度”和“本地 packaged 更新测试”目标仍然有效。

### 验证

- `npm test` 已通过，覆盖了检查中 UI、开始下载、下载进度更新和进度窗口关闭。
- 已手动验证本地 packaged 更新流程：
  - `npm run build -- --config docs/archive/electron-builder.update-test-old.yml`
  - `npm run build -- --config docs/archive/electron-builder.update-test-new.yml`
  - 在 `dist-update-test/feed` 中运行 `py -m http.server 8765`
  - 安装 `dist-update-test/old/qijiu-update-test-setup-0.3.1.exe`
  - 触发检查更新，并下载伪新版本 `0.3.2`

## Amendments

### 补充：下载完整性校验默认拒绝 (2026-09-01)

更新包的本地 SHA-512 校验采用 fail-closed 语义：只有下载路径存在、校验元数据为非空字符串、文件可读且 Base64 或 Hex 摘要匹配时，才能进入安装确认。缺少 `downloadedFile`、`sha512`（含 `files[0].sha512` 回退）、文件读取失败或摘要不匹配时统一设置 `integrity-check-failed` 并停止安装。

2026-11-13 补充：校验失败时除了设置 `integrity-check-failed`，还会写入更新日志（文件读取异常另记一条，包含原始错误），并弹出带 `updateErrIntegrity` 文案的错误对话框，避免用户看到下载完成后没有任何反馈。详见 [审核复核 M2](../archive/code-review-audit-verification-2026-11-13.md)。

这避免把 electron-updater 的“下载完成”事件误当成应用层完整性证明；相应单测覆盖合法双格式摘要、缺失元数据、不可读文件、损坏包以及不调用 `quitAndInstall` 的负向路径。

### 补充：macOS 手动更新检查超时 (2026-09-01)

macOS 手动检查 GitHub Releases 时创建独立 `AbortController`，请求最长等待 15 秒，并在 `finally` 清理定时器。超时与主动中止按下载/网络错误处理，统一复位 `checking`、关闭进度窗口并刷新托盘，使用户可以立即重试。

`createUpdateManager` 仅为测试提供 `fetchImpl` 和 `macCheckTimeoutMs` 注入点，生产默认调用及 IPC 契约不变。单元测试覆盖永久挂起请求、超时后的再次检查、正常响应、HTTP 错误和成功路径的定时器清理。

### 补充：流式异步非阻塞完整性校验 (2026-09-09)

针对体积约 70MB~120MB 的安装包，`verifyDownloadedPackageIntegrity` 弃用同步 `fs.readFileSync`，重构为基于 Node.js 原生 `fs.createReadStream` 与 `node:stream/promises` 的 `pipeline(stream, hash)` 异步流式计算。

- **非阻塞事件循环**：哈希计算过程由底层 libuv 分块流式读取与流式 Transform 驱动，彻底避免在大包校验期间阻塞 Electron 主进程事件循环。
- **单次计算双格式比对**：通过 `const digestBuffer = hash.digest()` 一次性获取 Buffer 结果，分别调用 `digestBuffer.toString('base64')` 与 `digestBuffer.toString('hex')` 进行双格式匹配，无需为 Base64/Hex 构建多个 Hash 实例或重复读取流。
- **防御一致性 (Fail-Closed)**：保持输入校验前置失败以及文件不存在、流读取失败时的安全拒绝机制。


### 补充：进度窗不再挂在透明主窗下 (2026-12-02)
进度窗原先以 `parent: mainWindow` 创建。主窗是覆盖整个虚拟桌面的透明置顶窗口，子窗口的定位与层级都跟着它走，因此改为独立窗口：在光标所在显示器的 `workArea` 内居中，`show: false` 创建并在 `did-finish-load` 后才显示（加载期间的重复显示请求只更新最新载荷，避免首帧白闪）。

脱离父窗口后，原来随父窗口继承的行为改由进度窗自己设置，与状态面板等子窗口一致：
- `setAlwaysOnTop(true, 'pop-up-menu')`：高于普通应用窗口，低于 `screen-saver` 级的宠物主窗，长时间下载时不会被其他窗口盖住。
- `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })` 与 macOS 上未聚焦时的 `app.focus({ steal: true })`：在全屏应用的 Space 里从托盘检查更新时，进度窗出现在当前 Space 并来到前台。
- `skipTaskbar: true`：与作为子窗口时一样，不在 Windows 任务栏单独显示按钮。
- `PetWindow.getPetSubWindows()` 同步纳入 `windowManager.updateProgressWindow`（2026-12-02 补充），使独立的更新进度窗在 Windows 全屏 RDP 期间同样参与置顶抑制、隐藏与恢复，并在持焦时解除抑制（[ADR-018](./ADR-018-always-on-top-reliability.md)）。
