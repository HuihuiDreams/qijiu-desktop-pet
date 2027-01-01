# Changelog

本文件记录 DeskPet（岳七 & 沈九修仙桌宠）的所有重要变更。
格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/)。

## [Unreleased]

### Fixed

- **渲染层启动容错捕获 `timeSystem.load()` 异常 (`Catch timeSystem.load Failure During Renderer Startup`)**：在 `src/app.js` 的 `main()` 启动加载段以 `try/catch` 包裹 `await timeSystem.load()`（失败时记录 `console.error('Failed to load pet state:', err)` 并保留 `savedState = null`），确保 `offlineReturnSystem.applyLoadedState(null)`、`skinSwitchController.applySkinById('default', { persist: false })`、主循环启动与 `onSaveBeforeQuit` 注册不受中断，同时保持 `timeSystem.loadFailed = true` 阻断后续 `save()` 覆写磁盘存档；新增源码切片行为测试 `test/appStartupLoadFallback.test.js`。
- **语言与体型缩放持久化补齐空 store 守卫 (`Guard Unavailable Store in LocaleService & PetScaleService`)**：`LocaleService.changeLocale()` 在 `storeManager.initStore()` 后若 `getStore()` 为空或缺少 `set` 方法，则记录 `console.error` 并返回 `{ success: false }`，不修改 `currentLocale` 或触发托盘/窗口/回调副作用；`PetScaleService.createPetScaleService()` 初始化改用局部 `initialStore`，在 `confirm()` 中每次动态读取 `StoreManager.getStore()` / `store`，对已配置持久化但 store 不可用/不可写时回滚预览并抛出 `Error('Store is unavailable')`（`flushPreview()` 安全吞错回滚，保留无 store 最小单测兼容）；补充 `test/localeService.test.js` 与 `test/petScaleService.behavior.test.js` 行为测试。
- **久坐提醒与换肤确认补齐空 store 守卫 (`Guard Unavailable Store in BreakReminderController & SkinService`)**：`BreakReminderController.updateBreakReminderSettings()` 在已注入 `deps.StoreManager` 但 `getStore()` 为空或缺少 `set` 时记录 `console.error` 并返回 `{ success: false, errorCode: 'INTERNAL_ERROR', settings: <旧值> }` 且不改内存态、服务、租约、托盘或回调；`SkinService` 的 `confirm-skin` 预览确认分支在已注入 `deps.StoreManager` 但 `getStore()` 为空或缺少 `get`/`set` 时抛错并返回 `INTERNAL_ERROR`，保留预览态、`originalSkinId`、托盘、番茄钟与窗口状态不变（均保留未注入 `deps.StoreManager` 时的既有单测兼容）；补充 `test/settingsService.test.js` 与 `test/skinService.test.js` 行为测试（含恢复 store 后重试确认成功）。
- **CI 预检校验已有本地发布 tag 是否指向 `HEAD` (`Verify Existing Local Release Tag Points to HEAD in Preflight`)**：在 `.github/workflows/release-preflight.yml` 的 `Validate release metadata` 步骤中，仅于 `$existingTag` 非空分支内执行 `git rev-parse "$tag^{commit}"` 与 `git rev-parse HEAD`（先判 `$LASTEXITCODE` 与空值后再 `.Trim()`，避免新 tag 缺失时残留 `$LASTEXITCODE=1` 或空值异常），若已有 tag 指向旧提交则报错阻断，一致时提示可复用；更新 `test/releasePreflightWorkflow.test.js` 分支作用域断言与 4 场景 `pwsh` 行为测试（缺失、lightweight 指向 HEAD、annotated 指向 HEAD、指向旧 commit 报错）。
- **`release-metadata.js` 拒绝同时传入 `--write-notes` 与 `--no-changelog` (`Reject Conflicting --write-notes and --no-changelog Flags`)**：在 `scripts/release-metadata.js` 的 `parseCliArgs()` 末尾以 `options.writeNotesPath !== undefined && !options.requireChangelog` 校验互斥（避免 `--write-notes ""` 绕过），抛出明确错误并退出码为 `1`；补充 `test/releaseHelpers.test.js` CLI 行为测试（断言冲突报错且未创建目标文件）。
- **CI 预检 `git rev-parse` 显式限定 `refs/tags/` 命名空间 (`Qualify refs/tags Namespace in Preflight Tag Check`)**：在 `.github/workflows/release-preflight.yml` 中将 `git rev-parse "$tag^{commit}"` 改为 `git rev-parse --verify "refs/tags/$tag^{commit}"`，避免存在同名分支时产生 refname 歧义（与 `build-installer.yml` 保持一致）；并在 `test/releasePreflightWorkflow.test.js` 的 `pwsh` 行为测试中补增旧提交同名分支 `v1.0.0` 验证无歧义解析。
- **`release-metadata.js` 拒绝空串或纯空白 `--write-notes` 参数 (`Reject Empty or Whitespace --write-notes Value`)**：在 `scripts/release-metadata.js` 的 `parseCliArgs()` 中（互斥检查之后）补充 `options.writeNotesPath !== undefined && options.writeNotesPath.trim() === ''` 校验，避免默认模式下 `if (parsed.writeNotesPath)` 对空串静默跳过写入；补充 `test/releaseHelpers.test.js` CLI 行为测试。

### Security

- **升级 `package-lock.json` 中的 `js-yaml` 修复高危漏洞以通过 CI 安全审计 (`Bump js-yaml to 4.3.3 to Resolve GHSA-2xrw-5p2q-h55j`)**：保持 `package.json` 及其他依赖锁定不变，仅将 `package-lock.json` 中 `node_modules/js-yaml` 从 `4.3.2` 升至 `4.3.3`，修复 `Uncontrolled Resource Consumption`（`GHSA-2xrw-5p2q-h55j`），使 CI `npm audit --omit=dev --audit-level=high` 恢复通过。

## [0.12.3] - 2026-12-31

### Added

- **2026-12-24 全仓库代码审核分阶段修复计划 (`2026-12-24 Code Review Remediation Plan`)**：新增 [docs/plan/code-review-remediation-2026-12-24-plan.md](docs/plan/code-review-remediation-2026-12-24-plan.md)（Phase 0–3 复核精简版与跨平台实机验证清单），并将其登记入 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`（补充 `test/syncToCp.test.js` 断言），避免后续按原子提交勾选修复进度时在 `cp/crowley-aziraphale` 产生挑拣冲突（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **CI/CD 审核分批修复计划 (`CI/CD Improvement Fix Plan`)**：新增并已完成归档 [docs/archive/ci-cd-improvement-fix-plan.md](docs/archive/ci-cd-improvement-fix-plan.md)（Batch 1–9 全部完成并验证，含已确认的 `#1` 选 A、`#6c` 选 A、`#9a` 暂缓、`#9b` 排除决策），并将其新旧路径均登记入 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`（补充 `test/syncToCp.test.js` 断言），避免后续重放历史提交或在 `cp/crowley-aziraphale` 产生挑拣冲突（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **零依赖发布辅助脚本与 macOS 包校验脚本 (`Release Metadata, SHA256SUMS & macOS Executable Helpers`)**：新增 `scripts/release-metadata.js`（支持 `--tag-prefix`、校验 `package.json`/`package-lock.json`/`CHANGELOG.md`、提取 Release Notes 及生成标准 `sha256sum -c` 兼容的 `SHA256SUMS`）与 `scripts/verify-macos-executable.js`（支持自定义 `--app-name`/`--legacy-name`，并校验每个 `dist/mac*` 目录均包含目标 `.app` 产物），补充 `test/releaseHelpers.test.js` 自包含测试（详见 [CI/CD 修复计划 Batch 1](docs/archive/ci-cd-improvement-fix-plan.md)）。
- **主干直推轻量 CI 与全仓 JS 语法门禁 (`Main-Push Lightweight CI & Full-Repo JS Syntax Check`)**：新增 `scripts/check-syntax.js`（零依赖扫描根目录及 `src/`、`scripts/`、`tools/`、`test/` 下 `.js` 并执行 `node --check`）与只读 `.github/workflows/ci.yml`（监听 `push: main` 与全路径 `pull_request: main`，依次执行语法检查、`check:adrs`、`npm test` 与 `npm audit --omit=dev --audit-level=high`），补充 `test/ciWorkflow.test.js`（详见 [CI/CD 修复计划 Batch 2](docs/archive/ci-cd-improvement-fix-plan.md)）。

### Changed

- **Windows 托盘菜单支持左键与右键弹出 (`Windows Tray Menu Left-Click Support`)**：在 `src/main/TrayManager.js` 的 `createTray()` 中保留原生 `setContextMenu()` 挂载，仅在 `process.platform === 'win32'` 时监听 `click` 事件，捕获当前 `currentTray` 实例并在 `tray === currentTray && !currentTray.isDestroyed?.()` 时调用无参 `currentTray.popUpContextMenu()`，使 Windows 任务栏托盘图标左键单击与右键单击均弹出同一菜单（不影响 macOS 原生行为及 E2E 中的 `getTray().popUpContextMenu()` 调用）；补充 `test/trayManager.test.js` 行为断言并同步更新 `docs/structure.md`。
- **英文设置窗口导航标签与小标题统一使用展示字体 (`English Settings Tabs & Section Titles Use Charm Display Font`)**：在 `src/settings.css` 中为英文版顶部标签（`.settings-tab` 及其 `[aria-selected="true"]` 选中态）与卡片小标题（`.settings-section-title`）统一应用与窗口大标题 `Settings` 一致的 `var(--font-display)`（`Charm`），字重均为 `400`（避免只有常规字重的 `Charm` 触发合成粗体糊边），标签字号 `15px` / 字距 `0.3px` / 行高 `1.2`、小标题字号 `16px` / 字距 `0.3px` / 行高 `1.25`，与 `18px` 大标题及 `Cormorant Garamond` `20px` 百分比数值保持协调；保持 `zh`/`ja` 与卡片内次级微标签原有字体层级不变；补充 `test/subWindowCssRegression.test.js` 回归断言，并通过真实 Electron 三语 `settingsWindow.spec.js` 无溢出验证。
- **中文设置窗口补全马善政子集字形并统一导航标签与小标题字体 (`Chinese Settings Tabs & Section Titles Use Ma Shan Zheng`)**：从官方 Google Fonts `Ma Shan Zheng`（OFL，`Version 2.003`）使用 `pyftsubset` 保留 `src/assets/fonts/MaShanZheng-Subset.woff2` 原有 1107 个字形并补入缺失的 `观`、`陪`、`伴`、`甜` 4 字（共 1111 字，`449,524` → `452,212` 字节，维持离线 `font-src 'self'` 零远程请求）；在 `src/settings.css` 中为中文版 `.settings-tab`（含选中态）与 `.settings-section-title` 统一应用 `var(--font-display)`（`font-weight: 400`、字距 `1px`，字号分别为 `15px` / `16px`），避免同词混用回退字体与合成伪粗体；同步更新 `test/subWindowCssRegression.test.js` 并通过真实 Electron 三语 `settingsWindow.spec.js` 无溢出验证。
- **日文设置窗口补全佑字宿子集字形并收敛三语统一展示字体规则 (`Japanese Settings Tabs & Section Titles Use Yuji Syuku`)**：从官方 Google Fonts `Yuji Syuku`（OFL，`Version 3.002`）使用 `pyftsubset` 保留 `src/assets/fonts/YujiSyuku-Subset.woff2` 原有 359 个字形并补入缺失的 `外`、`観`、`作`、`守`、`シ`、`ム`、`大`、`々` 8 字（共 367 字，`227,964` → `232,272` 字节，维持离线 `font-src 'self'` 零远程请求）；随着 `zh`/`en`/`ja` 三语全部统一，将 `src/settings.css` 的展示字体规则直接收敛至 `.settings-tab`（移除选中态 `font-weight: 700` 以防合成伪粗体）与 `.settings-section-title`（`font-weight: 400`、`letter-spacing: 1px`），仅保留英文 `letter-spacing: 0.3px` 覆写；同步更新 `test/subWindowCssRegression.test.js` 并通过真实 Electron 三语 `settingsWindow.spec.js` 无溢出验证。
- **修复字体子集元数据、补齐 OFL 许可证并归位设置样式覆写规则 (`Restore Yuji Syuku Font Metadata, Add Missing OFL Licenses & Relocate Settings Overrides`)**：从基线 `1616628` 恢复 `src/assets/fonts/YujiSyuku-Subset.woff2` 在 `pyftsubset` 重切时丢失的 `name` 表 ID `8`/`9`/`11`/`13`/`14` 元数据（`232,272` → `232,808` 字节，367 字形与字宽保持不变）；从 `cp/crowley-aziraphale` 补齐主分支历史遗留缺失的 `src/assets/fonts/MaShanZheng-OFL.txt` 与 `src/assets/fonts/ShipporiMincho-OFL.txt`（对齐 `docs/structure.md` 说明）；将 `src/settings.css` 中英文 `.settings-tab` 与 `.settings-section-title` 的 `letter-spacing: 0.3px` 覆写移至各自基础规则旁并同步更新 `test/subWindowCssRegression.test.js`、`test/indexCss.test.js`；另补充记录 `MaShanZheng-Subset.woff2` 升至 `Version 2.003` 时附带新增的 `GSUB` `fwid` 特性（`glyf` 表 `1108` → `1181`）与空格字宽变化（`202` → `212`）。
- **主窗 CSP 收紧、CI 预检覆盖根目录 JS 与默认皮肤旧行走帧清理 (`Main CSP Hardening, Preflight Root JS Trigger & Legacy Walk Frames Cleanup`)**：`src/index.html` 将 `style-src 'self' 'unsafe-inline'` 收紧为 `style-src 'self'`（全部 6 个 HTML 入口统一禁用 `'unsafe-inline'`，由 `test/cspHardening.test.js` 守护）；`.github/workflows/release-preflight.yml` 的 `pull_request.paths` 以 `'*.js'` 覆盖全部根目录模块与子窗口 preload（补充 `test/releasePreflightWorkflow.test.js` 断言）；移除 `src/assets/default/{shenjiu,yueqi}/walk01.webp`–`walk04.webp` 共 8 个无引用的旧无方向行走帧（更新 `test/protectedAssetsBuild.test.js` 并重跑 `npm run protect:assets` 清理旧 `.dat`）；同步更新 `docs/security_best_practices_report.md`（Electron `^45.8.2`、同步权限拦截说明与 `SBP-003` 状态）、[ADR-014](docs/decisions/ADR-014-electron-security-hardening.md) 与 `docs/structure.md`（标记 `[skip-cp]`；详见 [修复计划 Task 3.2](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **Release Preflight 与 Build Installers 加固并接入共享脚本 (`Harden Release Preflight & Build Installers Workflows`)**：`release-preflight.yml` 新增按事件区分的 `concurrency`、job 超时（`sync-version` 10m / 双平台 25m）、`preflight` `fetch-tags: true` + `persist-credentials: false` 与本地 `git tag --list` 检查（避免新 tag 缺失时 `git rev-parse` 残留 `$LASTEXITCODE=1` 导致 `pwsh` 失败）、E2E 失败 artifact 上传，并复用 `release-metadata.js` 与 `verify-macos-executable.js`；`build-installer.yml` 新增固定串行并发组 `build-installers`、job 超时（10m / 35m / 35m），`create-release-tag`（零 `npm ci`）在手动与 `v*` tag 推送下统一校验 `package.json`/`package-lock.json`/`CHANGELOG.md` 并提取 Release Notes、手动复用远端 tag 前 `git fetch` + `FETCH_HEAD^{commit}` 解引用比对 `HEAD`、统一创建草稿 Release，双平台生成并上传标准 `SHA256SUMS-windows.txt` / `SHA256SUMS-macos.txt`（macOS 上传前先判空资产并校验校验和文件存在，artifact 补齐 `dist/*.blockmap`）并同步更新 `test/releasePreflightWorkflow.test.js`、`test/buildInstallerWorkflow.test.js`、`test/macosPackaging.test.js`（详见 [CI/CD 修复计划 Batch 3–4](docs/archive/ci-cd-improvement-fix-plan.md)）。
- **Playwright CI HTML 报告、失败窗口截图采集与无托盘 E2E CI 扩面 (`Playwright CI HTML Report, Failure Screenshots & Tray-Free E2E Expansion`)**：`playwright.config.js` 在 `process.env.CI` 时启用 `html` 报告（`open: 'never'`）；`test/e2e/helpers/electron.js` 的 `closeApp()` 在用例失败时自动截取并附加所有未关闭 Electron 窗口截图（设 `timeout: 5000` 防止渲染进程卡死拖满 teardown），`test/e2e/font.spec.js` 清理改为 `test.afterEach()` 以确保失败态被采集（标记 `[skip-cp]`）；`test/e2e/contextMenu.spec.js` 改为显式 `waitForSelector('#pet-stage .pet')` 并移除静默早退；`package.json` 的 `test:e2e:ci` 扩面至全部 7 个无托盘 spec（新增 `pomodoroWindow`、`contextMenu`、`breakReminder`，`skinSelector.spec.js` 因原生托盘依赖仍排除；真实 Electron 23/23 通过），并标记 `[skip-cp]`（详见 [CI/CD 修复计划 Batch 6](docs/archive/ci-cd-improvement-fix-plan.md)）。
- **Dependabot 增补 `github-actions` 生态与 CI/CD 文档收口 (`Dependabot github-actions Ecosystem & Docs Sync`)**：`.github/dependabot.yml` 新增每周一按组更新的 `github-actions` 配置（`chore(ci)` 前缀，不含 npm 专属 `versioning-strategy`）并补充 `test/dependabotConfig.test.js` 断言；同步更新 `docs/structure.md`、`docs/git-workflow.md`、`.agents/skills/release-and-packaging/SKILL.md` 及 `AGENTS.md`/`.geminirules`/本地 `CLAUDE.md`/`.kiro/steering/architecture.md`（详见 [CI/CD 修复计划 Batch 7–8](docs/archive/ci-cd-improvement-fix-plan.md)）。
- **合并 `tools/trim_sprites.py` 到 `tools/run_trim.py` 并清理死代码 (`Fold trim_sprites.py Into run_trim.py`)**：将 `trim_and_normalize()` 内联进 `tools/run_trim.py`（移除未使用的 `remove_white_bg()`、`BG_THRESHOLD` 与已过期的 `QiJiu Desktop (updated)/SQQ` 默认分组路径，延迟至函数内导入 `PIL.Image` 以支持无 Pillow 环境参数校验，并补充 `if __name__ == "__main__":` 保护），删除 `tools/trim_sprites.py`；将 `test/skinAssetPipeline.test.js` 改为真实执行 `run_trim.py` 的 CLI 目录校验与模块导入行为测试，同步更新 `docs/skin-pipeline-guide.md` 与 `docs/structure.md`。
- **移除 `meetingDetector.js` 重复的 `parsePowerShellProcessCsv()` (`Reuse parseTasklistCsv for PowerShell Process CSV`)**：删除与 `parseTasklistCsv()` 等价的 `parsePowerShellProcessCsv()`（表头行已由 `/^\d+$/.test(processInfo.pid)` 过滤），PowerShell 分支直接复用 `parseTasklistCsv(stdout)`（既有 `test/meetingDetector.test.js` 已覆盖 `"ImageName","PID"` 表头输入）。
- **合并 `src/app.js` 启动态与实时推送的桌宠显隐逻辑 (`Unify Pet Visibility Application in app.js`)**：抽取共享辅助函数 `applyPetVisibility(visible, state, { onlyOnChange })` 统一舞台显隐、暂停态、`weatherParticleLayer.clear()`、`cancelAnimationFrame` 与帧恢复调度（并将 `weatherParticleLayer` 声明前置以防御后续在初始化间插入 `await` 触发 TDZ），同步更新 `test/petVisibilityRendererIntegration.test.js` 直接切片执行该真实辅助函数。
- **精简 `ScreensaverController.js` 重复的系统事件处理与解绑 (`Deduplicate ScreensaverController Pause/Wake & Listener Teardown`)**：将 `lock()`/`suspend()` 合并为 `handleSystemPause(reason)`、将 `unlock()`/`resume()` 合并为 `handleSystemWake()`，并以循环统一 `powerMonitor` 的 `removeListener`/`off` 解绑（保留全部现有导出与 `MIN_IDLE_MINUTES`/`MAX_IDLE_MINUTES`）。
- **依赖版本例行升级 (`Dependabot Dependency Updates for 0.12.3`)**：升级 `@playwright/test`（`^1.66.0 -> ^1.66.1`，#28）、`electron`（`^45.7.0 -> ^45.8.2`，#30）与 `glob`（`^15.0.3 -> ^15.0.8 -> ^15.0.11`，#29 / #31；本版随后已移除 `glob` 直接依赖，改用 Node 22 原生 `fs.globSync`）。

### Fixed

- **macOS 混合 DPI 多屏行走区域与 Dock 平台越界泄漏修复 (`macOS Mixed-DPI Walk Area & Dock Platform Leak Fix`)**：`src/main/DisplayService.js` 的 `sendScreenInfo()` 在 macOS 上仅向 `getWalkAreasRelativeToBounds` 与 `getTaskbarPlatformsRelativeToBounds` 传入当前宠物所在屏幕（`currentPetDisplay`，缺省取窗口所在屏幕），移除缩放后的包围盒事后过滤，消除 2× Retina 主屏 + 1× 外接屏切换时其他屏幕的幽灵行走区与 Dock 平台泄漏；`displays` / `adjacentDisplays` 载荷仍覆盖全部屏幕，Windows 行为不变；补充 `test/displayService.behavior.test.js` 混合 DPI 双向迁移与 win32 回归行为单测，并同步 `test/mainWindowAwareness.test.js` 与 `docs/structure.md`（[ADR-022](docs/decisions/ADR-022-multi-display-support-boundary.md)）。
- **主渲染进程崩溃时立即恢复桌面点击穿透并停止拖拽轮询 (`Pet Window render-process-gone Click-Through Recovery`)**：`src/main/windows/PetWindow.js` 的 `createWindow()` 监听 `webContents` 的 `render-process-gone` 事件，立即调用 `setPetWindowMousePassthrough(true, { forward: true })`（同时取消待触发的 `leaseMs` 租约计时器）并调用 `DisplayService.stopDragPoll()`，防止渲染进程崩溃后全屏 `screen-saver` 透明窗永久吞掉桌面鼠标输入；补充 `test/petWindow.test.js` 行为断言（详见 [修复计划 Task 1.2](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **右键菜单忙碌期直通「查看状态」、跨宠穿透恢复防竞态与租约续期节流 (`ContextMenu Status While Interacting, Cross-Pet Passthrough Race & Lease Throttle`)**：`src/ui/ContextMenu.js` 的 `handleAction()` 仅在宠物 `interacting` 且动作属于养成动作（`feed`/`meditate`/`pet`/`rest`）时写入 `queuedAction`，忙碌期仍启用的「查看状态」立即打开状态面板；`src/pet/PetRenderer.js` 在实例级维护活跃/待定拖拽宠物集合，`restoreMousePassthroughIfIdle` 与 `mouseleave` 恢复穿透前检查是否存在其他宠物的拖拽或 `.pet:hover`，消除松开宠物 A 后 100ms 内操作宠物 B 时的穿透闪断；拖拽期与菜单悬停期 `mousemove` 的 `setIgnoreMouseEvents(false, { leaseMs })` 租约续期分别节流至约 200ms 与 2000ms（`activateDrag` / `show` / `mouseenter` 立即发送）；补充 `test/contextMenuBehavior.test.js` 与 `test/petRenderer.test.js` 行为单测（[ADR-002](docs/decisions/ADR-002-mouse-clickthrough-strategy.md)；详见 [修复计划 Task 1.3](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **开发调试重置拖拽状态后不再残留穿透阻塞 (`Stale Drag Tracking Passthrough Fix`)**：`src/pet/PetRenderer.js` 的 `_dragPets` 由记录宠物的 `Set` 改为按宠物实时读取 `pet.isDragging || pendingDrag` 的判定 `Map`，当 `src/debug.js` 等路径直接清零 `pet.isDragging` 时不再残留活跃拖拽记录阻塞 `mouseleave` / 延迟恢复点击穿透；补充 `test/petRenderer.test.js` 回归测试并同步 [ADR-002](docs/decisions/ADR-002-mouse-clickthrough-strategy.md)。
- **窗口感知采样时间戳修正、在途并发复用/休眠隔离与空桌面守卫精确放行 (`Window Sample Arrival Timestamp, In-Flight Reuse, Suspend Guard & Empty-Desktop Allowlist`)**：`activeWindowProvider.js` 改为在响应到达/结算时生成 `sampledAt`（避免 Windows PowerShell 冷启动或高负载下新样本返回即被判 `stale_cache`），并将 `GetForegroundWindow() == 0` 的非全屏 RDP 回退单独标记为 `null-foreground`；`activeWindowAwareness.js` 的 `sampleOnce()` 复用在途 `inFlightSample` Promise（避免启动期 `get-active-window-info` 返回 `null`），`stop()` 无条件调用 `provider.dispose?.()` 并清理 `inFlightSample`；`src/main/services/WindowAwarenessService.js` 在 `isSuspended` 为真时拒绝由 `get-active-window-info` 重启采样器（返回 `suspended`/`disabled`）；`src/main/services/PresentationGuard.js` 仅在无 `window` 且原因属于 `no-active-window`/`ignored-window` 时放行（屏保模式仍校验缓存新鲜度），对 `null-foreground` 与缺失/非法状态保持 `unknown-state` fail-closed；`src/main/windows/PetWindow.js` 释放全屏 RDP 抑制兼容 `no-active-window`/`ignored-window`/`null-foreground`（排除 `timeout`/`provider-failed`）；补充相关行为单测并同步 [ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)、[ADR-030](docs/decisions/ADR-030-window-awareness.md)、[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md) 与 `docs/structure.md`（详见 [修复计划 Task 1.4](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **更新器错误分类防 `:404:` 堆栈误判、macOS 代理/日志对齐与下载分片托盘去重 (`Updater Error Stack Isolation, macOS Fetch/Log Alignment & Progress Dedupe`)**：`updateManager.js` 的 `collectErrorSignals()` 将 `error.stack` 拆入 `stacks`，`isNotFoundError()` 与 `classifyUpdateError()` 仅匹配 `statuses` 与 `messages`（杜绝堆栈行号 `:404:` 在检查期被误判为“已是最新”），`getReadableErrorDetail()` 在 `messages` 为空时仍回退至 `stacks`；macOS 分支同步初始化 `log = getLog()`（`logError` 无 logger 时回退 `console.error`），`shell.openExternal()` 经 `Promise.resolve().then(...).catch(logError)` 接住同步与异步异常，默认 `fetch` 优先使用 `electron.net.fetch` 并统一附加 `Accept: application/vnd.github+json` 与 `User-Agent: DeskPet-Updater`；`getUpdateVersion()` / `isNewerVersion()` 防御非字符串输入；`download-progress` 仅在状态变更时调用 `setState()` 以避免按分片高频重建托盘菜单；补充 `test/updateManager.test.js` 行为单测（详见 [修复计划 Task 2.1](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **天气离线内存缓存 TTL 过期、Electron `net` 中途断开快失败与会议检测重载/macOS 探测加固 (`Weather Cache TTL Revalidation, Net Abort Fast-Fail & Meeting Detector Hardening`)**：`src/main/services/WeatherSyncController.js` 在收到 `fallback` 时重新经 `getStoredWeatherPayload()` 校验 2 小时 TTL，过期后清空内存缓存并下发 `fallback`；`weatherSyncService.js` 的 `requestJsonWithElectronNet()` 监听响应 `aborted` 事件立即 reject；`src/main/services/MeetingDetectorController.js` 的 `startMeetingDetector()` 在检测器已运行时幂等返回，避免主窗重载重置 `isInMeeting` 导致 `meetingHidden` 卡死；`meetingDetector.js` 在 macOS 将 `pgrep` 退出码 `!== 1` 的所有错误（含退出码 `> 1`、`ENOENT`、超时/信号）统一标为 `isUnknown: true`；补充相关行为单测并同步 [ADR-035](docs/decisions/ADR-035-meeting-auto-hide.md) 与 `docs/structure.md`（详见 [修复计划 Task 2.2](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **启动期显隐推送缓冲、暂停/久坐提醒天气粒子清理与接管期 `stateTimer` 清零 (`Startup Visibility Buffering, Paused Weather Particle Clear & Takeover stateTimer Reset`)**：`src/app.js` 在启动 `await` 前提前注册唯一 `onTogglePetVisibility` 缓冲实时推送并在接管后回放，跳过晚返回的 `getPetVisibilityState()` 旧快照避免倒覆写；`gameLoop` 在暂停或久坐提醒激活的 `else` 分支调用 `weatherParticleLayer.clear()`，并简化常规分支中的 `visible: true` 死条件及 `__DEBUG_WEATHER.set()` 显隐判定；`src/systems/ScreensaverSystem.js` 与 `src/ui/BreakReminderPresenter.js` 接管宠物时清零 `pet.stateTimer`，防止残留计时器打断屏保/提醒状态；补充 `test/petVisibilityRendererIntegration.test.js`、`test/timeWeatherRendererIntegration.test.js`、`test/screensaverSystem.test.js` 与 `test/breakReminderPresenter.test.js` 行为单测（详见 [修复计划 Task 2.3](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **换肤异步确认闭环、窗口感知严格数值校验、番茄钟单次快照与状态窗重开夹紧 (`Skin Commit Await, Strict Window Awareness Numbers, Single Pomodoro Tick Snapshot & Status Bounds Clamp`)**：`src/systems/SkinSwitchController.js` 在本地皮肤列表未命中时刷新一次列表（与 CP 分支写法对齐），刷新后仍未命中且为预览请求时按原 `skinId` 上报失败而不误切 `'default'`，同时 `await setCurrentSkin()` 并在返回 `STALE_REQUEST` 时跳过 `saveCurrentState()`，在 `await` 恢复后复查 `pendingRequest`（若已被新请求取代则标记 `superseded` 并跳过落盘与上报）；`src/systems/WindowAwarenessSystem.js` 对 `x`/`y`/`sampledAt` 严格校验 `typeof === 'number' && Number.isFinite` 杜绝 `Number(null) -> 0` 强转，并在 `start()` 开头先调 `stop()` 防重复订阅；`src/main/services/PomodoroService.js` 的 `startPomodoroTicker()` 复用单次构建的 `snapshot` 调用 `sendPomodoroState(snapshot)`；`src/main/windows/StatusWindow.js` 的 `openStatusWindow()` 在显示已隐藏窗口前将 `bounds` 夹紧回有效显示器 `workArea`；补充相关行为单测（窗口夹紧单测独立置于 `test/statusWindowBounds.test.js` 以避免与 CP 分支 `test/statusWindowRegression.test.js` 末尾冲突；详见 [修复计划 Task 2.4](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **状态窗破图防重建死循环与番茄钟颂钵定时器清理 (`Status Icon Rebuild Loop Fix & Pomodoro Ceremony Chime Cleanup`)**：`src/statusWindow.js` 在宠物块记录并在就地更新时同步 `dataset.imageSrc`，`structureMatches` 兼容 `hasIcon === Boolean(pet.image) || (Boolean(pet.image) && sameImageSrc)`，既消除 `icon.onerror` 移除 `<img>` 回退 emoji 后每秒全量重建 DOM 与重发 `resizeStatusWindow` 的死循环，又保留正常换肤的就地 `icon.src` 更新；`src/pomodoroWindow.js` 追踪并清理 220ms `ceremonyChimeTimer`（重新排程、离开 `completed` 状态及 `pagehide` 卸载时取消），回调内校验 `currentState?.status === 'completed'`；补充 `test/statusWindowRegression.test.js` 与 `test/pomodoroWindow.test.js` 行为单测（CP 分支已强分叉，独立提交并标记 `[skip-cp]`；详见 [修复计划 Task 2.5](docs/plan/code-review-remediation-2026-12-24-plan.md)）。
- **鼠标租约续期节流改用单调时钟并防回拨停摆 (`Monotonic Clock & Backward-Jump Guard for Mouse Lease Throttling`)**：`src/pet/PetRenderer.js` 与 `src/ui/ContextMenu.js` 的 `mousemove` 租约续期节流改用 `performance.now()`（无 `performance.now` 时回退 `Date.now()`），初始时间戳改为 `-Infinity` 并补充 `now >= lastLeaseAt` 守卫，防止系统时间 NTP 或手动回拨导致续期停摆；补充 `test/petRenderer.test.js` 与 `test/contextMenuBehavior.test.js` 回归测试，并在 `test/petVisibilityRendererIntegration.test.js` 补齐源码切片索引边界断言（[ADR-002](docs/decisions/ADR-002-mouse-clickthrough-strategy.md)）。
- **修复窗口采样同步抛错 TDZ 死锁、换肤提交失败透传与天气粒子空状态早退 (`Fix Sampler Sync Throw TDZ, Skin Commit Failure Handling & Empty Weather Layer Clear`)**：`activeWindowAwareness.js` 的 `sampleOnce()` 改用 `inFlightToken` 与 `settled` 标记替代在异步 IIFE `finally` 中引用 `run`，消除 provider 同步抛错时的 TDZ `ReferenceError` 及 rejected Promise 永久缓存问题（不引入额外微任务，保留同步调用语义）；`src/systems/SkinSwitchController.js` 在 `setCurrentSkin()` 返回非 `STALE_REQUEST` 的 `success === false` 时跳过 `saveCurrentState()` 并上报 `{ success: false }`（若 `await` 期间被新请求取代则标记 `superseded`，保持 `STALE_REQUEST` 既有上报行为不变）；`src/ui/WeatherParticleLayer.js` 的 `clear()` 在已为空状态时提前返回，避免暂停/久坐提醒/屏保期每帧重复分配空容器；同步拆开 [修复计划](docs/plan/code-review-remediation-2026-12-24-plan.md) 中的 `M3` / `W4` 复选框并补注 `8b973af` 的 macOS `qa:electron:smoke` 与 `test:e2e:ci` 实测状态。
- **全仓库文档与代码一致性校准 (`Docs-Code Consistency Alignment Across Readmes, Guides, Skills, ADRs & Plans`)**：统一校准 `README.md`、三语随包说明（`readme_zh.txt` / `readme_en.txt` / `readme_ja.txt`）与 `docs/GLOSSARY.md` 中关于打坐光晕配色、饥饿静态光晕、深夜双人梦境触发条件、番茄钟自动恢复与 1–240 分钟输入回退、皮肤可选动作降级及会议恢复时长的描述并清理 `readme_zh.txt` 残留 Markdown 粗体与三语称呼不一致；更新 `docs/structure.md` 相对颜色语法覆盖范围，修正 `docs/skin-pipeline-guide.md` 与 `.agents/skills/skin-asset-pipeline/SKILL.md` 中的 `set-current-skin` / `preview-skin` 校验通道名及 `assetDimensions.test.js` `skinDirs` 提示，校准 `.agents/skills/release-and-packaging/SKILL.md`、`docs/git-workflow.md`、`docs/cp-migration-guide.md`、`docs/security_best_practices_report.md` 行号与 `docs/performance/` 说明（并移除历史基线报告 `docs/performance/2026-07-23-windows-baseline.md` 中 8 条已 gitignore 的 `raw/*.json` 死链）；同步修订 [ADR-013](docs/decisions/ADR-013-devtools-memory-optimization.md)、[ADR-015](docs/decisions/ADR-015-code-quality-optimizations.md)、[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)、[ADR-026](docs/decisions/ADR-026-macos-manual-update-executable-name.md)、[ADR-028](docs/decisions/ADR-028-coalesce-display-metrics-window-fit.md)、[ADR-033](docs/decisions/ADR-033-frontend-ui-engineering-and-color-swap.md)、[ADR-034](docs/decisions/ADR-034-ui-performance-and-visual-upgrades.md)、[ADR-037](docs/decisions/ADR-037-lightweight-pomodoro-companion.md)、[ADR-038](docs/decisions/ADR-038-weather-sync.md)、[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md)、[ADR-046](docs/decisions/ADR-046-electron-mock-testing-strategy.md) 与 [ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)，对齐 `docs/plan/hub-feature-plan.md` 与 `docs/plan/zongmen-task-todo-plan.md` 中的现行符号与 `StorageIpc` 白名单约束，并修正 `AGENTS.md`、`.geminirules` 及本地 `.kiro/steering/` 中已过时的 CSS 示例、preload 全局名、IPC 分布与子窗 UI/CSS 改动后直接运行 Playwright E2E 校验的统一说明。
- **存档读取失败防覆盖 (`Guard Against Overwriting Save After petState Load Failure`)**：`src/main/services/StorageIpc.js` 在 `init()` 作用域内维护 `petStateLoadFailed` 锁存，仅在通过主窗口鉴权与白名单校验后，于 `!store` 或 `initStore()` / `store.get('petState')` 抛错时置为 `true`，正常读取（含首次无档 `undefined`）时复位为 `false` 并保留原始返回值；锁存期间拦截 `save-data('petState', ...)` 返回 `false` 防止覆写磁盘进度。`src/systems/TimeSystem.js` 同步区分 `null`（读失败，置 `this.loadFailed = true`）与 `undefined`（首次无档，置 `false`），在 `loadData('petState')` reject（非未接线 `TypeError`）时同样锁存 `loadFailed = true` 并继续抛出，`save()` 在 `loadFailed` 期间直接返回 `false`；补充 `test/storageIpcAuthorization.test.js` 与 `test/timeSystem.test.js` 行为测试。
- **换肤确认先落盘再提交内存态与广播 (`Persist Skin Confirmation Before Committing State`)**：`src/main/services/SkinService.js` 的 `confirm-skin` 处理器在预览确认分支通过校验后先执行 `store.set('petState', { ...petState, skinId: targetSkinId })`，仅在写盘未抛错后才更新 `confirmedSkinId` / `previewTargetSkinId` 并触发番茄钟同步、托盘刷新、`onSkinConfirmed`、`switch-skin` 与关窗，避免写盘失败后二次确认误报成功；补充 `test/skinService.test.js` 失败保留预览与恢复重试成功行为测试。
- **久坐提醒配置先持久化再更新运行态并透传错误码 (`Persist Break Reminder Settings Atomically`)**：`src/main/services/BreakReminderController.js` 的 `updateBreakReminderSettings()` 先在 `try/catch` 中执行 `store.set(BREAK_REMINDER_STORE_KEY, nextSettings)`，写盘失败时返回 `{ success: false, errorCode: 'INTERNAL_ERROR', settings: <旧值> }` 且不改内存态、运行定时器、租约或通知托盘/设置窗；`src/main/services/SettingsService.js` 的 `settings-set-break-reminder` 透传 `result?.errorCode || 'VALIDATION_ERROR'` 并附带未污染的 `error.details.snapshot`；补充 `test/settingsService.test.js` 行为测试。
- **推送脚本 CP 同步预检隔离覆写环境变量与拉取失败即阻断 (`Isolate Push Preflight Env Vars & Fail Fast on --verify Fetch Error`)**：`push.sh` 与 `push.ps1` 在调用 `npm run sync:cp -- --verify` 前清空 `INPUT_COMMITS`、`AFTER_SHA`、`BEFORE_SHA` 与 `TARGET_BRANCH`（`push.ps1` 在 `try/finally` 中恢复原值）；`scripts/sync-to-cp.js` 在 `verifyOnly` 模式下遇到 `git fetch` 失败时直接抛错退出（非 `--verify` 模式保留 `console.warn` 回退）；补充 `test/syncToCp.test.js` 与 `test/pushScript.test.js` 行为与结构测试。
- **桌宠缩放与语言设置先落盘再更新运行态并回传错误快照 (`Persist Pet Scale & Locale Settings Atomically`)**：`src/main/services/PetScaleService.js` 的 `confirm()` 改为先调用 `store.set(PET_SCALE_STORE_KEY, target)`，写盘失败时保留 `localCommitted`、若处于预览态则清理预览并广播回滚至已提交值后抛出，`flushPreview()` 捕获写盘异常并回退至已提交值以防止关窗流程中断；`src/main/services/SettingsService.js` 的 `settings-commit-pet-scale` 与 `settings-reset-pet-scale` 捕获异常并返回 `INTERNAL_ERROR` 及未污染的 `error.details.snapshot`；`src/main/services/LocaleService.js` 的 `changeLocale()` 改为在 `initStore()` 与 `store.set(LOCALE_KEY, lang)` 成功后才更新 `currentLocale` 并广播/刷新托盘，写盘失败时返回 `{ success: false }`（由 `SettingsService` 返回 `INTERNAL_ERROR` 与旧快照）；补充 `test/petScaleService.behavior.test.js`、`test/localeService.test.js` 与 `test/settingsService.test.js` 行为测试。
- **排除 `playwright-report/` 进入 Git 与打包产物 (`Exclude playwright-report From Git & app.asar`)**：在 `.gitignore`、`package.json` 的 `build.files`（`!playwright-report/**`）与 `scripts/verify-package-contents.js` 的 `FORBIDDEN_TOP_LEVEL_PATHS` 中双向封堵 `playwright-report/`，防止 CI HTML 报告污染 `app.asar` 与阻断推送脚本；同步更新 `test/packageContentsSecurity.test.js`（详见 [CI/CD 修复计划 Batch 5](docs/archive/ci-cd-improvement-fix-plan.md)）。

### Removed

- **移除冗余的 `glob` 直接开发依赖 (`Replace Direct glob Dependency With Node fs.globSync`)**：将 `scripts/verify-package-contents.js` 与 `test/cspHardening.test.js` 的两处 `glob` 调用迁移为 Node 22 原生 `fs.globSync`（`verifyPackageContents` 通过 `withFileTypes: true` 与 `isFile()` 过滤目录并 `path.resolve` 输出绝对路径），卸载 `package.json` 中的直接依赖 `glob` 并更新 `package-lock.json`；补充 `test/packageContentsSecurity.test.js` 对嵌套 `app.asar` 文件与同名目录过滤的行为测试。
- **删除过时的 `tools/crop_sprite.py` 脚本 (`Remove Obsolete crop_sprite.py`)**：删除硬编码已不存在路径（`tools/sprite_sheet.png`、`src/assets/shenjiu/walk01.png`）且零引用的早期精灵裁切脚本，并同步更新 `docs/structure.md`。
- **删除已失效的 `measureStartupCache.js` 并内联 `probeUtils.js` (`Remove Broken measureStartupCache.js & Inline probeUtils.js`)**：删除导入不存在符号 `assertCompleteProbe` 的历史 A/B 探针脚本 `tools/performance/measureStartupCache.js`，将其唯一共享辅助函数 `waitForCompleteProbe()` 内联回 `tools/performance/measureStartup.js`（保留导出，移除未使用的 `allowMissingClearCacheMs` 分支）并删除 `tools/performance/probeUtils.js`；同步更新 `docs/performance/README.md` 与 `docs/structure.md`。
- **删除遗留的手工字体测试页 `test/test_font.html` (`Remove Obsolete Manual test_font.html`)**：删除零引用、已被 `test/e2e/font.spec.js` 与 `test/japaneseFont.test.js` 覆盖的静态页面，并同步更新 `docs/structure.md`。
- **移除未使用的同步函数 `loadDevelopmentSourceAsset` (`Remove Unused Sync loadDevelopmentSourceAsset`)**：删除 `protectedAssetProtocol.js` 中生产零调用的同步读取版本（运行时仅使用 `loadDevelopmentSourceAssetAsync`），并将 `test/protectedAssetProtocol.test.js` 中对应有效文件读取测试迁移至异步版本。
- **移除死 IPC `set-auto-launch` / `get-auto-launch` 与 `getAutoLaunchPreference()` (`Remove Dead Auto-Launch IPC`)**：统一设置窗已改用 `settings-set-auto-launch`，渲染层零调用旧主窗接口；从 `src/main/services/StorageIpc.js`、`src/main/services/AutoLaunchService.js` 与 `preload.js` 中删除旧通道与桥接方法，收窄主窗 preload 暴露面，并同步更新 `test/ipcPermissionMatrix.test.js`、`test/storageIpcAuthorization.test.js`、`docs/structure.md` 与 [ADR-032](docs/decisions/ADR-032-ipc-result-shape.md)。

### Security

- **同步权限检查拦截、IPC 参数边界加固、权限矩阵补登与受保护资产零拷贝响应 (`Sync Permission Check Deny, IPC Bounds, Permission Matrix & Zero-Copy Asset Response`)**：`src/main/AppLifecycle.js` 的 `initPlatformSecurity()` 补充 `session.defaultSession?.setPermissionCheckHandler?.(() => false)`；`ipcContracts.js` 的 `normalizeMousePassthroughRequest()` 拒绝布尔 `leaseMs`，`normalizePomodoroMinutes()` 拒绝布尔 `value`/`fallback` 且先 `Math.floor` 再校验 `> 0`；`test/ipcPermissionMatrix.test.js` 补登 `set-ignore-mouse-events`、`screensaver-ready` 与 `screensaver-finished` 发件人鉴权校验（支持解析命名回调定义）；`protectedAssetProtocol.js` 的 `createAssetResponse()` 改用保留 `byteOffset`/`byteLength` 的零拷贝 `Uint8Array` 视图；补充相关行为单测并同步 [ADR-014](docs/decisions/ADR-014-electron-security-hardening.md)（详见 [修复计划 Task 3.1](docs/plan/code-review-remediation-2026-12-24-plan.md)）。

## [0.12.2] - 2026-12-21

### Added

- **内部 JS 模块边界改进计划 (`Internal JS Module Boundaries Plan`)**：新增 [docs/archive/internal-module-boundaries-plan.md](docs/archive/internal-module-boundaries-plan.md)，规划按四个独立阶段渐进收敛 IPC 失败信封与查询/命令契约（[ADR-032](docs/decisions/ADR-032-ipc-result-shape.md)）、`WindowManager` 安全窗口推送与主进程服务 DI 边界、渲染层可变全局与实体 Monkey-Patching 清理，以及渲染层 `(deps = {})` 构造与 `electronAPI` 注入约定（[ADR-042](docs/decisions/ADR-042-main-and-renderer-module-decomposition.md)）。

### Changed

- **设置窗口滚动条与调试脚本采用现代标准写法 (`Modern Web Guidance Legacy Scan Cleanup`)**：依据 Modern Web Guidance `legacy-scan` 结果，`src/settings.css` 中 `.settings-tabpanel` 的 `::-webkit-scrollbar*` 四条厂商前缀规则改为标准 `scrollbar-width: thin` 与 `scrollbar-color`（置于 `@supports (scrollbar-color: auto)` 内；滚动条略宽于原 5px，且不再有悬停加深效果）；`src/debug.js` 的 `areas.slice().sort(...)` 改为 `areas.toSorted(...)`。`pomodoro.html` 与 `update-progress.html` 的自定义 `role="progressbar"` 经核实属真实命中，但涉及自定义填充、光效与不确定态动画，暂未改为 `<progress>`。见 [ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)。
- **内部模块边界改进计划登记为主分支专属工作文档 (`Register Internal Module Boundaries Plan As Main-Only Working Doc`)**：将 `docs/plan/internal-module-boundaries-plan.md` 加入 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`（并补充 `test/syncToCp.test.js` 断言），避免后续按阶段勾选复选框时在 `cp/crowley-aziraphale` 产生挑拣冲突（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **设置服务失败快照收敛至 `error.details` 与 IPC 查询/命令分层对齐 (`Settings IPC Error Details & Query/Command Contract Layering`)**：扩展 `ipcContracts.js` 的 `createIpcFailure(code, message, details)` 支持可选 `error.details` 字段，并将 `SettingsService.js` 全部失败响应中原先置于顶层的 `snapshot` 统一收拢为 `createIpcFailure(code, message, { snapshot })`；同步收敛 `src/settingsWindow.js` 的 `applyResultSnapshot()` 与 `handleCityConfirm()` 失败分支统一读取 `res?.data?.snapshot || res?.error?.details?.snapshot`。在 [ADR-032](docs/decisions/ADR-032-ipc-result-shape.md) 与 `docs/structure.md` 中明确命令写入型与只读查询型（含既有兼容接口 `set-locale` 及 `get-skin-gallery-items` 特例）的契约分层，并新增 `test/localeService.test.js` 补齐 `LocaleService` 行为测试及更新 `ipcContracts.test.js`、`settingsService.test.js`、`settingsWindowRenderer.behavior.test.js`。
- **WindowManager 安全窗口推送与主进程服务 DI 边界收敛 (`WindowManager Send Helpers & Main-Process DI Narrowing`)**：在 `src/main/windows/WindowManager.js` 新增 `isWindowAlive(windowOrKey)` 与 `sendToWindow(windowOrKey, channel, ...args)`（并导出 `WindowManager` 类供单测隔离实例化），替换 `PetVisibilityService`、`LocaleService`、`PetScaleService`、`PomodoroService` 与 `SettingsService` 中的内联销毁判空与裸 `webContents.send` 调用；为 `LocaleService`（`ipcMain`/`StoreManager`/`app`）与 `StorageIpc`（`ipcMain`/`StoreManager`/`AutoLaunchService`）补齐依赖注入回退以支持免 Electron/模块打桩单测；收窄 `AppLifecycle.js` 注入给 `PomodoroService` 的跨模块能力回调（`PomodoroService` 仅接收显式回调，不再保留旧整包模块回退）并为 `SettingsService.init` 补充子域方法契约 JSDoc；新增 `test/windowManager.test.js` 并同步更新相关单元测试、集成测试与 `docs/structure.md`（[ADR-042](docs/decisions/ADR-042-main-and-renderer-module-decomposition.md)）。
- **渲染层实体 Monkey-Patching 清理与稳定 i18n/对话池访问器收口 (`Renderer Monkey-Patching Removal & Stable i18n/Dialogue Accessors`)**：移除 `src/app.js` 向 `Pet` 实例挂载 `_showBubble` / `_spawnEffect` 钩子与两处 `contextMenu.nurtureSystem` 可变篡改，将 `src/ui/ContextMenu.js` 收敛为仅接受 deps 对象的 `(deps = {})` 构造（注入 `getNurtureSystem`、`showBubble`、`spawnEffect`、`onStatusClick`、`getMenuBoundsForPet`、`getVisualScaleForPoint`、`t` 与 `electronAPI`）；在 `src/i18nHelpers.js` 新增 `getCurrentLocale()` 与 `getDialogues()`，并在 `src/app.js` 通过单参稳定包装 `translateUi`、`getI18nUi` 与 `getDialogues` 注入 `ContextMenu`、`DialogBubble`、`InteractionSystem`、`ScreensaverSystem`、`AmbientDialogueSystem`、`OfflineReturnSystem` 与 `BreakReminderPresenter`（未注入时仅回退全局 `DIALOGUES` / `window.t`），同步更新全部相关行为测试与 `docs/structure.md`（[ADR-042](docs/decisions/ADR-042-main-and-renderer-module-decomposition.md)）。
- **渲染层剩余模块 `(deps = {})` 构造收敛与 `electronAPI` 注入边界 (`Renderer Deps Constructors & electronAPI Injection Boundary`)**：将 `src/pet/PetRenderer.js`、`src/ui/StatusBar.js` 与 `src/systems/TimeSystem.js` 收敛为仅接受 deps 对象的 `(deps = {})` 构造并支持显式注入 `electronAPI`（保留 `window.electronAPI` 默认回退；未接线 `electronAPI` 时 `TimeSystem` 显式抛错而非静默丢档），将 `src/app.js` 中的实例化切换为传入 `deps` 对象；在 `docs/structure.md` 记录新增或改造渲染层模块统一采用 `(deps = {})` + `electronAPI` 注入的边界约定，并在 `test/petRenderer.test.js`、`test/statusBarUpdateOptimization.test.js`、`test/timeSystem.test.js` 补充行为单测（[ADR-042](docs/decisions/ADR-042-main-and-renderer-module-decomposition.md)）。
- **内部模块边界改进计划完成并归档 (`Archive Completed Internal Module Boundaries Plan`)**：完成 Phase 1–4 全部改造及真实 Electron 冒烟（`qa:electron:smoke`）与核心 E2E（`test:e2e:ci`、`contextMenu.spec.js`）验证，勾选全部清单并将计划归档至 [docs/archive/internal-module-boundaries-plan.md](docs/archive/internal-module-boundaries-plan.md)（[ADR-042](docs/decisions/ADR-042-main-and-renderer-module-decomposition.md)）。
- **内部模块边界重构评审问题收敛 (`Internal Module Boundaries Review Fixes`)**：`PomodoroService` 移除旧整包依赖回退与 7 个包装函数，仅接收显式能力回调；`PetRenderer`、`ContextMenu`、`InteractionSystem` 构造函数收敛为仅接受 `deps` 对象并迁移相关测试，去除 `arguments.length` / 键名探测式签名识别；`DialogBubble`、`InteractionSystem`、`ScreensaverSystem` 的对话池回退链精简为注入访问器 → 全局 `DIALOGUES`；`TimeSystem.save()/load()` 在 `electronAPI` 未接线时显式抛错而非静默丢档，`ContextMenu.handleAction` 缺少养成系统时 `console.warn` 后忽略；番茄钟提示音由全局 `autoplay-policy` 命令行开关改为仅限番茄钟窗口的 `webPreferences.autoplayPolicy`，并移除点击手势内预解锁并长期持有 `AudioContext` 的逻辑（[ADR-037](docs/decisions/ADR-037-lightweight-pomodoro-companion.md)、[ADR-042](docs/decisions/ADR-042-main-and-renderer-module-decomposition.md)）。
- **基于 SkillOpt 迭代完善 AGENTS.md 与 desktop-pet-maintenance 技能 (`AGENTS.md & Desktop-Pet Skill Refined via SkillOpt`)**：结合 11/18–12/09 真实会话回顾完成 SkillOpt 训练集反思与盲测验证，更新 `AGENTS.md`（明确特性分支以 `origin/main...HEAD` 审核、实验性改动隔离分支、CP 主题配色覆写与硬编码色值区分、`sync:cp` 高冲突文件拆分与 `[skip-cp]` 边界、子窗 CSS/UI 改动须补跑真实 Electron 三语 E2E，以及计划归档前勾选清单、`scripts/sync-to-cp.js` `MAIN_ONLY_WORKING_DOC_FILES` 与 `docs/structure.md`/`CHANGELOG.md` 过时垫片清理）与 [.agents/skills/desktop-pet-maintenance/SKILL.md](.agents/skills/desktop-pet-maintenance/SKILL.md)（补充 `MovementSystem.js` 跨屏接缝走廊与零分配约束、根目录 `activeWindowProvider.js` → `WindowAwarenessService.js` → `PetWindow.js` Windows 全屏 RDP 抑制链路，以及小版本发布与 `Release Preflight` → `Build Installers` 既有工作流顺序）。
- **同步 `.geminirules` 规范并修正 `AGENTS.md` 干跑命令参数 (`Sync .geminirules With AGENTS.md & Fix sync:cp Dry-Run Flag`)**：将 `AGENTS.md` 中的 SkillOpt 迭代规则（实验分支隔离、`origin/main...HEAD` 审核、CP 主题配色覆写与硬编码色值区分、`sync:cp` 冲突拆分与 `[skip-cp]` 边界、子窗三语 Electron E2E 验证，以及计划归档前勾选、`MAIN_ONLY_WORKING_DOC_FILES` 与过时垫片清理）同步写入 `.geminirules`，并将 `AGENTS.md` 中的 `npm run sync:cp` (`--dry-run`) 写法修正为 `npm run sync:cp -- --dry-run`（防止 `--dry-run` 参数被 `npm` 吞掉）。
- **移除冗余的 `playwright` 直接依赖并升级 `@playwright/test` 至 `^1.66.0` (`Deduplicate Playwright DevDependency & Bump @playwright/test to ^1.66.0`)**：将 `test/e2e/helpers/electron.js`、`tools/playwright-electron-smoke.js` 与 `tools/performance/` 下 3 个采样脚本的 `require('playwright')` 统一改为 `require('@playwright/test')`（直接复用其重新导出的 `_electron`），从 `package.json` 移除冗余的直接依赖 `playwright` 并将 `@playwright/test` 升级至 `^1.66.0`（彻底避免 Dependabot 分组更新只改 `@playwright/test` range 而遗留旧 `playwright` range 导致 CI 反复失败）；同步更新 `test/dependabotConfig.test.js`（改为校验无重复 `playwright` 直接声明且 `package-lock.json` 解析版本一致）与 `test/playwrightElectronSmoke.test.js`。
- **补强 Playwright 依赖防回归断言 (`Tighten Playwright Dependency Guard in dependabotConfig Test`)**：在 `test/dependabotConfig.test.js` 中补充断言，确保 `package.json` 的运行时 `dependencies` 未声明 `playwright`，且 `package-lock.json` 中 `node_modules/playwright-core` 的解析版本与 `node_modules/@playwright/test` 完全一致。
- **前端设计 P0 样式与动效优化 (`Frontend Design P0 Token, Pomodoro & Reduced-Motion Fixes`)**：`src/pomodoro.css` 隐藏时长数字输入框原生 WebKit 微调箭头、移除 `@keyframes pomodoroMeditationBreath` 长驻循环动画中的动态 `filter: drop-shadow` 重绘（回归 [ADR-034](docs/decisions/ADR-034-ui-performance-and-visual-upgrades.md) 静态阴影原则），并将 `.pomodoro-progress-fill` 硬编码绿渐变改为 `var(--color-jade-deep)` → `var(--color-jade)`；`src/stat-bar.css` 改用现代 CSS `color-mix(in srgb, var(--color-*) ...)` 从基准属性 Token 派生四条状态条渐变以支持跨主题联动（[ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)）；`src/index.css` 将 `--color-yueqi-glow` 升级为相对颜色语法并抽离 `--btn-primary-bg` / `--btn-primary-border` 供 `settings.css`、`pomodoro.css`、`skin-selector.css` 主操作按钮复用；同时在 `src/effects.css`、`src/skin-selector.css`、`src/settings.css` 补全 `prefers-reduced-motion: reduce` 对互动光环/飘字、选肤卡片悬浮位移与滑块拇指过渡的降级覆盖（继续保留 `src/index.css` 中桌宠常驻动画的既有策略），并同步更新 `test/indexCss.test.js`、`test/statBarCss.test.js`、`test/subWindowCssRegression.test.js` 与 `test/skinSelectorWindow.behavior.test.js`。
- **独立子窗壳层尺度统一、设置/选肤交互与右键防裁切优化 (`Unified Sub-Window Chrome Tokens, Settings/Selector Polish & Context Menu Hover Fix`)**：在 `src/index.css` 抽离 `--window-shell-padding`、`--window-title-size`、`--window-icon-btn-size`、`--window-icon-btn-radius`、`--window-icon-size` 统一 `settings.css`、`skin-selector.css`、`pomodoro.css` 与 `status.css` 的壳层留白、标题字号及图标按钮尺度（`src/statusWindow.js` 同步将 `BODY_PADDING` 调整为 `16`）；`src/settingsWindow.js` 与 `src/settings.css` 为体型滑块同步写入 `--scale-fill` 呈现「玉金已填充 + 淡墨底轨」双色轨道，弱化 `[aria-disabled="true"]` 容器下已选分段按钮边框与圆点彩度，并为 `.settings-tabpanel:not([hidden])` 补充 140ms 轻入场动画（含 `prefers-reduced-motion` 降级）；`src/skin-selector.css` 为 `.skin-selector-status` 补充 `:empty { display: none; }` 回收空占位、补齐 `skinSelectorPanelIn` 弹入过渡，并将 `.skin-card-preview` 改为柔和径向光晕与底部水墨托影增强浅色皮肤对比；`src/context-menu.css` 移除 `.menu-item:hover` 与 `:active` 的横向平移以消除长文案右端裁切，并清理重复的 `button.menu-item` 声明；同步更新 `test/indexCss.test.js`、`test/subWindowCssRegression.test.js`、`test/settingsWindowRenderer.behavior.test.js`、`test/reducedMotionCss.test.js`、`test/contextMenuCss.test.js`、`docs/structure.md`、[ADR-033](docs/decisions/ADR-033-frontend-ui-engineering-and-color-swap.md)、[ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md) 与 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md)。
- **跨语言排版与古典等宽数字升级 (`Cross-Language Typography & Tabular Lining Numerals`)**：新增随包本地化 OFL 字体子集 `src/assets/fonts/Charm-Subset.woff2`（`Charm-OFL.txt`，19.5 KB）与变体字重 `src/assets/fonts/CormorantGaramond-Subset.woff2`（`CormorantGaramond-OFL.txt`，36.9 KB），并在 `src/index.css` 注册 `@font-face`：为 `html[lang="en"], html[data-locale="en"]` 覆盖 `--font-display: 'Charm'`（摆脱 `Ma Shan Zheng` 拉丁字形的宽粗违和感并微调英文标题字距，同步更新 `pomodoro.css`、`settings.css`、`skin-selector.css`、`status.css`）；在 `--font-body` 补充 `'Songti SC', 'STSong', 'Hiragino Sans GB'` 改善 macOS 中文宋体回退；新增 `--font-numeric: 'Cormorant Garamond', ...`，将 `src/pomodoro.css`（倒计时与分钟输入框）、`src/stat-bar.css`（属性数值）与 `src/settings.css`（体型百分比）统一切换为古典衬线 + `font-variant-numeric: tabular-nums lining-nums`，消除缺失 `JetBrains Mono`/`Geist Mono` 时回退到代码感等宽字体或拖动滑块产生微抖的问题；同步更新 `test/indexCss.test.js`、`test/statBarCss.test.js`、`test/subWindowCssRegression.test.js`、`test/e2e/font.spec.js`、`docs/structure.md` 与 [ADR-016](docs/decisions/ADR-016-frontend-visual-redesign.md)。
- **对话气泡双主角紫玉/灵玉局部色彩编码 (`Yueqi vs Shenjiu Dialog Bubble Accent Token Override`)**：`src/dialog-bubble.css` 在 `.dialog-bubble` 抽离局部 `--bubble-accent: var(--color-jade)` 自定义属性，并用现代 CSS 相对颜色语法（`rgb(from var(--bubble-accent) r g b / 0.28)`，[ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)）与 `3px` 左竖线绑定 `--bubble-accent`，同时 `PetRenderer.showOverlayBubbles()` 为覆盖层气泡标记 `dataset.pet`（`'shenjiu'` / `'yueqi'`），使 `.pet--yueqi .dialog-bubble, .dialog-bubble[data-pet="yueqi"]` 覆盖为 `var(--color-yueqi)`（不增加组件分支），双宠日常叠放及亲吻/拥抱/双修等覆盖层互动气泡均可一眼区分岳七紫玉与沈九灵玉；同步在 `test/dialogBubble.test.js` 与 `test/petRenderer.test.js` 补充规则与行为断言。
- **字体 E2E 覆盖范围说明校准 (`Font E2E Coverage Description`)**：将 `docs/structure.md` 对 `test/e2e/font.spec.js` 的说明修正为日/英字体配置与英文字体加载验证，避免误称该用例显式覆盖中文排版或数字等宽行为。
- **覆盖层气泡数据集守卫简化 (`Overlay Bubble Dataset Guard Simplification`)**：删除 `PetRenderer.showOverlayBubbles()` 中冗余的 `el.dataset` 判空，保留 `petId` 存在时设置气泡宠物标记的行为。

- **设置滑块边框纳入颜色令牌 (`Settings Slider Border Uses Theme Token`)**：将 `src/settings.css` 中 `.settings-slider` 的硬编码 jade RGBA 边框改为从 `--color-jade` 派生的相对颜色，并补充回归断言与结构文档说明（[ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)）。

- **设置滑块填充终点对齐拇指 (`Settings Slider Fill Aligns with Thumb`)**：按 range thumb 的可移动轨道计算 `--scale-fill`，使填充边缘在非默认值时对齐拇指中心；补充渲染行为边界断言与真实 Electron 几何 E2E 验证，并更新 [ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md) 与 `docs/structure.md`。

- **对话气泡测试结尾空行清理 (`Dialog Bubble Test Trailing Blank Lines Cleanup`)**：移除 `test/dialogBubble.test.js` 文件末尾多余空行。

- **统计条测试结尾空行清理 (`Stat Bar Test Trailing Blank Lines Cleanup`)**：移除 `test/statBarCss.test.js` 文件末尾多余空行。
- **2026-12 全库审核复核分阶段修复计划完成并归档 (`Archive Completed 2026-12 Code Review Remediation Plan`)**：完成 Windows 实机与打包验证（W1–W9），勾选全部复选框并将计划归档至 [docs/archive/code-review-remediation-2026-12-plan.md](docs/archive/code-review-remediation-2026-12-plan.md)，同步更新 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`、`test/syncToCp.test.js` 与 [ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)。
- **子窗主按钮阴影/文字与焦点环令牌化及滑块 E2E 真实命中校验 (`Tokenize CTA Shadows/Focus Rings & Real Range Hit-Test E2E`)**：在 `src/index.css` 抽离 `--btn-primary-text`、`--btn-primary-shadow`、`--btn-primary-shadow-hover` 与基于 `--color-jade` 相对颜色的 `--focus-ring-color`，收敛 `settings.css`、`skin-selector.css`、`pomodoro.css` 与 `status.css` 中残留的硬编码翡翠绿阴影和 `:focus-visible` 焦点环（[ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)）；并将 `test/e2e/settingsWindow.spec.js` 的滑块填充对齐用例改为通过 Chromium 真实点击 `<input type="range">` 轨道命中值来验证，消除与 JS 偏移公式的代数自证。
- **依赖版本例行升级 (`Dependabot Dependency Updates for 0.12.2`)**：升级 `electron`（`^45.6.1 -> ^45.7.0`，#26）与 `glob`（`^15.0.0 -> ^15.0.3`，#27）；`playwright` 去重与 `@playwright/test` 升级（`^1.65.2 -> ^1.66.0`）见上方条目。

### Fixed

- **技能与更新日志相对路径断链修复及链接测试扩展 (`Broken Relative Links Fixed & docLinks Test Expanded`)**：为 [.agents/skills/release-and-packaging/SKILL.md](.agents/skills/release-and-packaging/SKILL.md)（7 处）与 [.agents/skills/skin-asset-pipeline/SKILL.md](.agents/skills/skin-asset-pipeline/SKILL.md)（1 处）中指向仓库根目录的相对链接补全 `../../../` 前缀；将 `CHANGELOG.md` 历史版本中 4 处仍指向旧 ``docs/plan/`` 路径的已归档计划链接（`time-weather-sync-plan.md`、`cangqiong-pomodoro-plan.md`、`meeting-auto-hide-plan.md`）修正为 `docs/archive/` 路径；同时扩展 `test/docLinks.test.js` 覆盖 `README.md`、`CHANGELOG.md` 与 `.agents/skills/*/SKILL.md` 的相对链接校验，并将 `test/releasePackagingSkill.test.js` 与 `test/skinAssetPipeline.test.js` 中的技能链接解析基准由 `repoRoot` 修正为 `path.dirname(skillPath)`，防止断链回流。
- **发布文档、安全报告基线、ADR-048 修订与未启动规划对齐 (`Release Docs, Security Report Baseline, ADR-048 Amendments & Proposed Plans Aligned`)**：移除 [docs/git-workflow.md](docs/git-workflow.md) 中已下线的自动源码链接删除步骤说明；修正 [.agents/skills/release-and-packaging/SKILL.md](.agents/skills/release-and-packaging/SKILL.md) 中推送脚本不校验 CHANGELOG 内部格式的描述，并为本地冒烟构建与 `push.sh`/`push.ps1` 示例补齐 `CSC_IDENTITY_AUTO_DISCOVERY=false`、`--publish never` 与带原因正文的原子提交格式；更正 [.agents/skills/skin-asset-pipeline/SKILL.md](.agents/skills/skin-asset-pipeline/SKILL.md) 中的角色简称笔误（`岳清` → `岳七`）；将 [docs/security_best_practices_report.md](docs/security_best_practices_report.md) 的 Electron 版本号更新为 `^45.6.1`；为 [ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md) 补充 `Amendments` 记录 `src/settings.css` 相对颜色（4 处）、标准 `scrollbar-width`/`scrollbar-color` 与 `src/debug.js` `toSorted()` 清理（`7a6a31a`）；并将 `docs/plan/` 下 4 份未开始的 `Proposed` 规划（`hub-feature-plan.md`、`keyboard-activity-awareness-plan.md`、`outlook-teams-calendar-reminder-plan.md`、`zongmen-task-todo-plan.md`）同步对齐 [ADR-042](docs/decisions/ADR-042-main-and-renderer-module-decomposition.md) 与 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 边界。
- **番茄钟闭关完成提示音未响修复 (`Pomodoro Completion Chime Audio Resume & Anti-Throttling`)**：修复 `src/pomodoroWindow.js` 的 `playMeditationChime()` 在 IPC 触发的定时器中冷启动 `AudioContext`、未等待 `ctx.resume()` 完成即按 `currentTime = 0` 排程振荡器导致声音被自动播放策略拦截或起音被 CoreAudio 唤醒截断的问题；改为在 `playMeditationChime()` 中先等待 `ctx.resume()` 完成后再排程振荡器（预留 40ms 唤醒缓冲并提升输出增益至 0.36）；同时在 `src/main/windows/PomodoroWindow.js` 的 `webPreferences` 设置 `backgroundThrottling: false` 与仅限该窗口的 `autoplayPolicy: 'no-user-gesture-required'`（不使用全局 `autoplay-policy` 开关，也不再在点击手势内预解锁并长期持有 `AudioContext`）；补充 `test/pomodoroWindow.test.js` 回归测试并同步 [ADR-037](docs/decisions/ADR-037-lightweight-pomodoro-companion.md)。
- **文档与 CP 同步清单对齐 (`PetRenderer Docs & Archived Plan Sync Path Alignment`)**：删除 `docs/structure.md` 与 `CHANGELOG.md` 中已移除的 `PetRenderer` 旧四位置参数及 fake-DOM `stage` 兼容描述，统一对齐纯 `(deps = {})` 构造约定；并将 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`、`test/syncToCp.test.js` 断言与 [ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md) 中的计划路径更新为已归档路径 `docs/archive/internal-module-boundaries-plan.md`。
- **会议检测、天气同步与主进程服务边界加固 (`Meeting pgrep Timeout, Weather Cache/Stop Races, FinalSave Send & WindowManager Hardening`)**：`meetingDetector.js` 在 macOS `pgrep` 超时（`killed` / `signal`）时标记 `isUnknown: true` 而非当作进程不存在；`weatherSyncService.js` 在写入成功缓存前校验请求控制器仍未中止且未被新请求取代，写入失败兜底缓存前校验其仍为当前活跃请求（保留超时兜底缓存并防止重置或旧请求污染），`WeatherSyncController.stopWeatherSync()` 同步递增地理编码请求代数以作废在途更新；`FinalSaveService` 对 `targetWebContents.send` 增加 `try/catch` 兜底；`WindowManager.resolveWindow()` 改用 `Object.hasOwn` 防止原型链键名命中；并清理 `DisplayService.js` 中一处冗余解构，补齐对应行为与定时器清理测试。
- **选肤器 IPC 鉴权统一与冗余解构清理 (`SkinService Selector Sender Authorization via isSenderWindow`)**：`SkinService.js` 改用共享 `isSenderWindow` 并补全选肤器 5 个通道的权限矩阵与 `webContents` 销毁校验，同时清理一处冗余解构并更新对应单测与行为测试。
- **更新进度窗、选肤关窗聚焦、设置快照竞态与子窗口边界修复 (`UpdateProgressWindow Z-Order/RDP Guard, SkinSelector Close Focus, subWindowBounds & Settings Snapshot Race`)**：`UpdateProgressWindow` 接入 `isFullscreenRdpSuppressed` 在 Windows 全屏 RDP 期间未持焦时跳过 `keepPetWindowOnTop()` 重申以避免自隐，同时保持手动检查更新正常显现、在显示/聚焦/拖动/点击后重申 `keepPetWindowOnTop()`、先发最新载荷再显示窗口，并清理 `AppLifecycle` 对 `PomodoroWindow` 的未用 `getPomodoroSystem` 传参；`SkinSelectorWindow.closed` 在主窗口已销毁退场时不再向正在异步关闭的设置窗口回焦；`subWindowBounds.isFiniteRect()` 拒绝零/负宽高并新增 `test/subWindowBounds.test.js`；`src/settingsWindow.js` 拆分纯渲染 `renderSnapshot()` 避免 `WindowI18n` 同语言回调递增 `snapshotVersion` 误丢在途 `loadSnapshot()`。
- **静修窗进度条无障碍名称、颂钵防截断计时与状态竞态修复 (`Pomodoro Progressbar A11y, Post-Resume Chime Timer, Pin i18n Title & Refresh Guard`)**：`src/pomodoro.html` 为静修进度条补全 `aria-labelledby="pomodoro-title"`，`src/pomodoroWindow.js` 将颂钵关闭定时器延至 `ctx.resume()` 完成并排程振荡器后计时（`resume()` 挂起或失败时由兜底/拒绝清理释放 `AudioContext`）、同步更新 `pinBtn.dataset.i18nTitle` 并为 `refreshState()` 补充版本校验，同时将 `test/subWindowCssRegression.test.js` 收敛为 `extractRule()` 单规则块匹配。
- **渲染层离屏皮肤防取代、屏保重置/拖拽守卫与细节清理 (`Skin Preload Superseded Guard, Screensaver Reset/Drag Guards & Renderer Cleanups`)**：`SkinManager.applySkin` 增加单调序号 `_applySequence` 与 `shouldCommit` 校验，`SkinSwitchController` 传入 `!this.pendingRequest` 守卫并统一以 `{ success: false, superseded: true, skinId: null, error: null }` 结算被取代的排队请求，防止被新切换或损坏皮肤取代的旧预加载污染活体宠物与 `currentSkinId`；`src/app.js` 在 `onResetPositions` 与 `onWindowMigrated` 改写坐标前先取消活动中的 `screensaverSystem`，在左键点击宠物时屏蔽屏保期气泡，并在 `canStartDrag` 中屏蔽自发互动与互动覆盖层（同时将 `interactionOverlayActive` 声明前置到 `PetRenderer` 之前以维持零 TDZ 风险）；`OfflineReturnSystem.handleOfflineReturn()` 改为按 `elapsedSinceLast <= DECAY_INTERVAL` 判重，使首次结算后发生的 1–5 分钟卡顿跳变与首次前同样计入 `decayAccumulator`；`AmbientDialogueSystem` 2.5s 联动梦话回复改在定时器内重读 `getDialogues()`、`BreakReminderPresenter` 优先复用 `interactionSystem.interrupt()`、`src/debug.js` 安全读取 `I18nHelpers.getDialogues()`，并移除 `WeatherParticleLayer` 冗余别名变量。
- **发布工作流标签检出、安全报告与发布 Runbook 对齐 (`Build Installer Tag Checkout, Security Report SBP-002 & Release Runbook Alignment`)**：`.github/workflows/build-installer.yml` 的 Windows 与 macOS 构建作业改为直接向 `actions/checkout@v6` 传入 `ref: ${{ needs.create-release-tag.outputs.tag }}` 并移除 `persist-credentials: false` 之后的无凭据 `git fetch origin` 步骤（同步更新 `test/buildInstallerWorkflow.test.js`）；同步 `docs/security_best_practices_report.md` 中 `SBP-002` 引用的 `StorageIpc.js` 行号（`33-61`）与 DI 后代码片段；更新 [.agents/skills/release-and-packaging/SKILL.md](.agents/skills/release-and-packaging/SKILL.md) 打包校验报错说明；并在 `## [0.12.1]` 补录该版本包含的 6 项 Dependabot 依赖升级记录。
- **归档计划同步清单路径与结构文档对齐 (`Archived Plan Sync Path & structure.md Alignment`)**：`scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES` 补登已于 2026-11-17 归档的 `docs/archive/audit-verification-remediation-plan.md`（保留 `docs/plan/` 旧路径以重放归档前的历史提交），并在 `test/syncToCp.test.js` 增加归档路径的 main-only 分类断言；[docs/structure.md](docs/structure.md) 补充 `SkinManager.applySkin()` 的 `_applySequence`/`shouldCommit` 过时预加载抑制描述并刷新「最后更新」日期。
- **子窗空态实时播报区域脱离文档流隐藏而非移出无障碍树 (`Accessible Out-of-Flow Empty Live Regions`)**：将 `src/skin-selector.css`（`.skin-selector-status:empty`）与 `src/settings.css`（`.city-status:empty, .settings-inline-status:empty`）中的 `display: none;` 替换为脱离文档流的视觉隐藏（`position: absolute; top: 0; left: 0; width: 1px; height: 1px; min-height: 0; padding: 0; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;`），避免读屏器漏播同帧更新的 `role="status"` / `aria-live` 提示且不产生 flex `gap` 空占位；同步更新 `test/subWindowCssRegression.test.js`、`docs/structure.md` 与 [ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)。
- **补齐番茄钟与状态窗减弱动态过渡禁用 (`Pomodoro & Status Reduced-Motion Transition Resets`)**：在 `src/pomodoro.css` 既有首个 `@media (prefers-reduced-motion: reduce)` 块中补齐 `.pomodoro-progress-fill`、`.pomodoro-primary-button`、`.pomodoro-ghost-button`、`.pomodoro-icon-button`、`.pomodoro-step-button` 的 `transition: none` 与 `.pomodoro-primary-button:hover` 的 `transform: none`；在 `src/status.css` 补齐 `.status-close`、`.pet-status-block` 的 `transition: none`；同步更新 `test/reducedMotionCss.test.js`、`docs/structure.md` 与 [ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)。
- **工作区审核遗留细节收口 (`Review Follow-ups: City Input Focus Token, Ghost Button Test & Finite Animation Wait`)**：将 `src/settings.css` 中 `.city-input:focus` 残留的硬编码 `rgba(110, 198, 160, 0.4)` 阴影改为 `rgb(from var(--color-jade) r g b / 0.4)` 并补充 `test/subWindowCssRegression.test.js` 断言（[ADR-048](docs/decisions/ADR-048-modern-web-standards-adoption.md)）；在 `test/reducedMotionCss.test.js` 补齐 `.pomodoro-ghost-button` 断言；在 `test/e2e/settingsWindow.spec.js` 等待 `document.getAnimations()` 时过滤无限循环动画以防挂起；刷新 [docs/structure.md](docs/structure.md) 的「最后更新」日期至 `2026-12-20`。

## [0.12.1] - 2026-12-07

### Added

- **设置服务 IPC 注册与清理一致性源码断言 (`SettingsService IPC Handle/Clear Sync Assertion`)**：在 `test/settingsService.test.js` 中新增源码扫描断言，确保 `SettingsService.js` 内所有 `ipc.handle('settings-*')` 通道均同步列于 `clearIpcHandlers()` 且清理函数保持在 `init()` 之后（避免破坏 `ipcPermissionMatrix.test.js` 的首现位置鉴权前缀扫描）。
- **番茄钟服务行为测试 (`PomodoroService Behavior Tests`)**：新增 `test/pomodoroService.test.js`，用 `mock.timers` 覆盖 `PomodoroService` 的 ticker 生命周期（完成后自停、恢复宠物焦点并刷新托盘，重复启动不产生两个 ticker，停止后不再推送 `pomodoro-state`）、分钟数归一化落盘与番茄钟窗口销毁时跳过推送；此前该模块在 `appLifecycle.behavior.test.js` 中被整体 mock，没有任何直接测试。同步更新 `docs/structure.md` 测试清单。
- **设置窗口双人书法水墨底纹 (`Settings Paired Calligraphy Watermark`)**：统一设置窗口由两只桌宠共用，因此在内容区左右下角分立「岳清源」「沈清秋」竖排书法（复用右键菜单素材），以 CSS `mask` 着深墨色（`--color-ink`）、透明度 0.15（中/英/日三语深浅一致，不在英文模式下变淡），固定于 `.settings-body` 下层，卡片滚动时底纹不动，且不拦截点击；打开窗口时两名依次以自上而下的「落笔」遮罩扫出（约 0.9 秒，沈清秋延后 0.24 秒），`prefers-reduced-motion` 下直接显示。规则仅写入 `settings.css`，选肤窗口共用的 `settings-calligraphy.css` 仍只保留「七九」印；补充 `test/calligraphyDecoration.test.js` 断言并同步 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 与 `docs/structure.md`。

### Changed

- **文档与用户说明对齐托盘菜单及统一设置结构 (`README & User Readme Feature Order Aligned With Tray & Settings`)**：重排 `README.md`、`readme_zh.txt`、`readme_en.txt`、`readme_ja.txt` 的功能章节顺序，按托盘菜单（苍穹静修 → 选择皮肤与显示）及统一设置「外观与交互 → 陪伴与守护 → 系统偏好」顺序（界面感知 → 天气感知与时空同步 → 久坐提醒 → CP 高甜屏保 → 会议自动隐藏 → 更新说明 → 养成数值）组织；并同步更新 `README.md` 中过时的托盘菜单列表与设置入口描述为 `⚙️ 设置…` 三标签页路径。
- **Release Preflight 双平台接入核心 Electron E2E (`Core Electron E2E in Windows & macOS Release Preflight`)**：新增 `npm run test:e2e:ci` 运行无原生托盘弹窗/焦点抢占依赖的核心 E2E 用例（`startup.spec.js`、`settingsWindow.spec.js`、`ipcIsolation.spec.js`、`font.spec.js`），并接入 `.github/workflows/release-preflight.yml` 的 Windows 与 macOS 预检作业；同步更新 `test/releasePreflightWorkflow.test.js`、`docs/git-workflow.md` 与 `docs/structure.md`（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。
- **安装包构建前强制运行单元与集成测试 (`Build Installers Runs Tests Before Packaging`)**：`.github/workflows/build-installer.yml` 的 Windows 与 macOS 构建作业原先在 `npm ci` 后直接打包上传草稿 Release，手动触发或推送 tag 时可以从未通过预检的提交产出安装包；现两个作业在 `npm ci` 后、`electron-builder` 前运行 `npm test` 与 `npm run test:integration`（与 `release-preflight.yml` 对齐），任一失败即中止构建，并新增 `test/buildInstallerWorkflow.test.js` 步骤顺序断言、同步更新 `docs/git-workflow.md`。
- **推送脚本只暂存已跟踪文件 (`Push Scripts Stage Tracked Changes Only`)**：`push.sh` 与 `push.ps1` 原先用 `git add .` 暂存工作区一切文件，本机未跟踪的草稿或杂项文件会随提交推上公共仓库；现改为 `git add -u`，工作区存在未暂存的未跟踪文件时列出文件并停止，新增文件需先显式 `git add <路径>`；补充 `test/pushScript.test.js` 并同步 `docs/git-workflow.md`。
- **基于 SkillOpt 迭代完善 AGENTS.md 开发规范 (`AGENTS.md Rules Refined via SkillOpt`)**：更新 `AGENTS.md`，补充外部审核/计划核查时的分支、基线、实测与误报排查要求，同步 `.agents/skills/` 本地技能清单与 `read_file` 引用，明确优先编写行为测试及文档/ADR 校验命令，并补全子窗口跨端叠层、三语 Electron 无溢出验证及 `push.sh` / `[skip-cp]` 文档同步约定。
- **Release Preflight PowerShell 版本校验测试改为单进程批量执行 (`Batched PowerShell Version Check in Preflight Tests`)**：`test/releasePreflightWorkflow.test.js` 此前为每个合法/非法版本输入各启动一次 `pwsh`（每次约 0.5 秒），这一条用例约 7 秒；现在一个 PowerShell 进程内逐个执行 `Validate release metadata` 片段并以 JSON 回报每个输入的结果（片段 `throw` 仍视为拒绝），本机降至约 1.5 秒。已用去掉 `.Trim()`、去掉 `throw`、贪婪剥离 `v` 前缀三种改坏的工作流确认测试仍会失败。仅影响测试。
- **行走与天气粒子帧内降耗 (`Walking & Weather Particle Frame Optimization`)**：`MovementSystem` 缓存 `getWalkAreas()` / `getMovementAreas()` 与单表面平台归一化结果，`getReachableTargetRange()` 与 `getNearestPositionInWalkAreas()` 改为单次遍历、不再分配临时数组；`setSurfacePlatforms()` 继续逐项比对输入快照，同一数组被原地修改时仍会刷新平台；`WeatherParticleLayer._applyGroupStyle()` 改为按属性 Dirty Check，宠物行走时只更新 `transform`；`src/app.js` 缓存已写入的 `document.body.dataset.weather` / `timePhase`（[ADR-012](docs/decisions/ADR-012-render-performance-optimization.md)）。
- **`sync-to-cp` 批量读取提交信息 (`Batched sync-to-cp Git Queries`)**：`scripts/sync-to-cp.js` 用一次 `git log` 读取全部候选提交的标题、正文、作者、父提交与变更文件，用一次 `git log --grep` 收集目标分支已有的 `(cherry picked from commit <sha>)` 标记，只在需要 AI 复核时才拉取完整 diff，并删除不再使用的 `isCommitAlreadyOnBranch`。变更文件列表关闭重命名识别（`--no-renames`），改名提交同时检查新旧路径，避免把 `src/data/dialogues.js` 等专属文件改名后误同步；合并提交只列第一父提交带入的文件，与实际执行的 `cherry-pick -m 1` 一致，不再因主分支在分叉后改过的专属文件而被误跳过。`test/syncToCp.test.js` 改用 `git fast-import` 批量生成积压提交，并新增改名、合并、挑拣标记与同标题提交的 dry-run 回归测试；本机该测试文件耗时从约 25 秒降至约 16 秒（含新增用例）（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **桌宠与右键菜单显示在状态及设置窗口之上 (`Keep Pets and Context Menu Above Status & Settings Windows`)**：将 `StatusWindow`（常驻）与 `SettingsWindow`（聚焦期）的置顶层级从 `screen-saver` 调整为 `pop-up-menu`（保持高于常规/全屏应用与 Dock/任务栏），`PetWindow.keepPetWindowOnTop()` 停止在主窗口 `moveTop()` 后将状态与设置窗口重新抬升到主窗口之上（同时在 `getPetSubWindows()` 中保留二者以维持 Windows 全屏 RDP 避让，并在主窗 `closed` 时继续联动关闭它们，以及维持置顶番茄钟与选肤脉冲窗既有的焦点顺序）；同时在 `StatusWindow` 与 `SettingsWindow` 打开、聚焦、显示、恢复，以及 Windows 下拖动结束（`moved`）与鼠标/触控点击（`input-event`，仅 `mouseDown` / `touchStart`）时回调 `keepPetWindowOnTop()`（macOS 上 `moved` 是 `move` 的别名、拖动时逐帧触发，且窗口层级已保证顺序，因此不在 macOS 回调），确保跨 macOS/Windows 桌宠与 `#context-menu` 始终显示在状态和设置窗口上方且不抢占键盘焦点；单测补充 macOS 不回调、以及 `mouseMove` 等其他输入类型不回调的反向断言；[ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 记录本次取代 `754e14a` 聚焦期 `screen-saver` 方案所接受的点击取舍（桌宠重叠区域与右键菜单打开期间点击归主窗）；同步更新对应单测、行为测试、E2E 用例、`docs/structure.md`、[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md) 与 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md)。
- **登记 2026-12 审查修复计划为主分支专属工作文档 (`Register 2026-12 Remediation Plan As Main-Only Working Doc`)**：新增 [docs/archive/code-review-remediation-2026-12-plan.md](docs/archive/code-review-remediation-2026-12-plan.md) 分阶段修复与 Windows 实机验证清单，并将其加入 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`（补充 `test/syncToCp.test.js` 断言），避免后续按原子提交勾选整改进度时在 `cp/crowley-aziraphale` 产生樱桃挑拣冲突（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **Windows 屏保活动窗口缓存有效期放宽至 4 秒 (`Windows Screensaver Cache Freshness Raised to 4000ms`)**：`PresentationGuard` 在 Windows 屏保模式下的采样缓存年龄上限 `DEFAULT_MAX_CACHE_AGE_MS` 从 `2000ms` 放宽至 `4000ms`。活动窗口采样间隔仍为 `2000ms`，而 `sampledAt` 取自每次 PowerShell 采样的开始时间，2 秒上限会在下一次采样结果返回前就判定为 `stale_cache`；4 秒约覆盖两个采样周期。macOS 仍为 `60000ms`，久坐提醒模式不校验缓存年龄。补充 `test/presentationGuard.test.js` 3500ms 缓存年龄放行用例（[ADR-030](docs/decisions/ADR-030-window-awareness.md)、[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md)）。
- **依赖版本例行升级 (`Dependabot Dependency Updates for 0.12.1`)**：升级 `electron`（`^45.4.1 -> ^45.6.1`）、`@electron/asar`（`^4.3.2 -> ^4.3.4`）、`glob`（`^14.0.6 -> ^15.0.0`）以及 `playwright` / `@playwright/test`（`^1.65.0 -> ^1.65.2`）。

### Fixed

- **macOS 待批准自启动开关无法关闭修复 (`macOS Pending-Approval Auto-Launch Toggle Off`)**：修复 macOS 登录项处于 `requires-approval`（`enabled: false, preference: true, pendingApproval: true`）时，`src/settingsWindow.js` 仅按 `enabled` 渲染 `aria-checked="false"`，导致点击开关执行 `!isSwitchOn()` 始终送出 `true` 而无法撤销偏好的问题；开关展示改为 `enabled || pendingApproval`（不影响 Windows 任务管理器禁用时保持关闭态的判断），点击即可正常取消待批准请求，补充渲染与服务层回归测试。
- **统一设置窗口宽高按工作区安全夹紧 (`SettingsWindow Dimensions Clamped to WorkArea`)**：修复 `SettingsWindow.getInitialSettingsWindowBounds()` 仅夹紧 `x`/`y` 坐标而保持固定 `520×456` 尺寸、在高 DPI 或小尺寸工作区下窗口底部超出工作区且不触发 `.settings-tabpanel` 内部滚动的问题；现同步按 `display.workArea` 夹紧初始宽高并同步更新 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 与 `test/settingsWindow.test.js`。
- **设置页档位列表由快照驱动及 IPC 幂等清理 (`Settings Allowed-Lists Snapshot Sync & Idempotent IPC Init`)**：`src/settingsWindow.js` 改为根据快照中的 `breakReminder.allowedIntervals` 与 `screensaver.allowedThresholds` 动态对齐分段按钮（避免与 `src/settings.html` 静态列表漂移）；`SettingsService.init()` 注册 `settings-*` handler 前先调用 `removeHandler()`，防止重复初始化时触发 Electron 二次注册异常；补充对应测试。
- **选肤弹窗 E2E 初始化与状态清理竞态修复 (`Skin Selector E2E Locale Init & Status Preservation`)**：`src/skinSelectorWindow.js` 的 `renderGallery` 仅在 `resetSelection: true` 时清空 `#skin-selector-status`，避免异步 `WindowI18n.init` 或语言刷新重建卡片时误清错误提示；`test/e2e/skinSelector.spec.js` 在交互前显式等待 `data-locale` 与卡片就绪、并在最小化前等待 180ms 置顶脉冲回落。
- **CP 同步锁文件重生成静默丢升级修复 (`Prevent Silent Dependency Downgrade During CP Sync Lockfile Regeneration`)**：收紧 `scripts/sync-to-cp.js` 的 `canRegenerateLockfileConflict` 准入条件，要求提交确实修改了 `package.json` 的依赖声明字段（不再放行仅改 `scripts` 等非依赖字段的提交）；并在执行 `npm install --package-lock-only --ignore-scripts` 后通过 `findDroppedLockfileUpgrades` 核对来源 `package-lock.json` 中新增或升级的依赖版本是否保留在重生成结果中，若被既有锁版本留旧或缺失则回滚并阻塞同步，同步更新 `test/syncToCp.test.js`、`docs/git-workflow.md` 与 [ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)。
- **统一设置窗口聚焦期被桌宠覆盖层压住修复 (`SettingsWindow Kept Above Pet Overlay While Focused`)**：修复 `SettingsWindow` 在 180ms 置顶脉冲结束后无条件调用 `setAlwaysOnTop(false)` 退回普通窗口层级，导致持续处于 `screen-saver` 级的透明主窗口压在设置对话框上方并截走重叠区域点击的问题；改为在窗口聚焦期间持续保持 `screen-saver` 级以纳入 `PetWindow.keepPetWindowOnTop()` 子窗重排，在 `blur`、`minimize`、`hide` 时立即回落普通层级（未实际取得焦点时仍按 180ms 兜底回落），并更新 `settingsWindow.test.js`、`subWindowActivation.test.js`、`settingsWindow.spec.js`、[ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 与 `docs/structure.md`。该聚焦期 `screen-saver` 方案随后已被 `Changed` 中「桌宠与右键菜单显示在状态及设置窗口之上」改为 `pop-up-menu` 级。
- **统一设置城市状态插值特殊替换符修复 (`Literal City Interpolation in Settings Status`)**：修复 `src/settingsWindow.js` 中 `renderCityStatus()` 使用 `text.replace('{city}', city)` 字符串替换语义导致城市文本中的 `$&` / `$'` 等替换标记被展开的问题，改为函数式替换 `() => cityStatusState.city` 并补充回归测试。
- **离线检查更新重复弹出错误框修复 (`Deduplicated Updater Error Dialogs`)**：`electron-updater` 在检查或下载更新失败时会先 `emit('error')` 再 reject 同一个错误对象，`updateManager.js` 的事件回调与调用方 `catch` 各执行一次 `handleError`，导致断网检查更新时叠出两个相同的错误框并重复记录日志；`handleError` 现按错误对象身份去重（与既有 404 闩锁并存），补充检查失败、下载失败与不同错误分别提示的回归测试，并同步更新 `docs/structure.md`。
- **右键菜单关闭后点击穿透到下层应用修复 (`Context Menu Hide Keeps Hovered Pet Interactive`)**：`ContextMenu.hide()` 原先无条件恢复 `setIgnoreMouseEvents(true, { forward: true })`，按 ESC 关闭菜单时指针往往仍停在宠物上，宠物的 `mouseenter` 不会再次触发，下一次点击会穿透到宠物下方的应用；现在指针仍悬停在宠物上时改发不带 `leaseMs` 的 `setIgnoreMouseEvents(false)`（同时取消菜单的 10 秒租约）并保留天气交互静音，交给宠物 `mouseleave` 恢复穿透，与拖拽结束路径的 `:hover` 守卫一致；补充回归测试并更新 [ADR-002](docs/decisions/ADR-002-mouse-clickthrough-strategy.md)。
- **屏保在渲染层启动窗口期触发时的暂时性死区异常修复 (`Interaction Overlay Flag Declared Before Screensaver Subscription`)**：`src/app.js` 中 `clearInteractionOverlay` 读写的 `let interactionOverlayActive` 原先声明在 `screensaverSystem.init()` 注册屏保 IPC 订阅与 `await spriteView.attach()` 精灵图预加载之后；渲染层重载等场景下，若 `screensaver-start` 恰好在这段窗口期到达，`ScreensaverSystem.onStart` 会抛 `ReferenceError` 并跳过宠物居中、粒子层挂载、互动取消与起始位置记录，屏保以残缺状态演出直至用户输入结束。现将声明移到 `clearInteractionOverlay` 定义之前，并新增 `test/interactionOverlayFlagOrder.test.js` 源码顺序断言。
- **代码审查复核顺手修复 (`Code Review Follow-up Hardening`)**：`TimeSystem.deserializePet` 只接受有限数值的属性存档值并钳制到 `0–100`，避免字符串、损坏或越界值让 `modifyStat` 拼接字符串、得到 `NaN` 或短暂越界展示（[ADR-006](docs/decisions/ADR-006-state-persistence-and-offline-decay.md)）；`OfflineReturnSystem.handleOfflineReturn` 统一把衰减时长夹到新增的 `CONFIG.MAX_OFFLINE_MS`（7 天），覆盖唤醒与游戏循环两条此前不封顶的路径（[ADR-019](docs/decisions/ADR-019-handling-time-jumps-after-system-sleep.md)）；唤醒结算与睡前存档两处不等待的 `saveCurrentState()` 补 `.catch`，不再产生未处理的 rejection；`WeatherAwarenessSystem` 在系统时钟回拨后立即重算昼夜时段，不再被 10 秒节流挡到追平回拨量；选肤窗口按 `dataset.skinId` 查找卡片，skinId 含引号或反斜杠时不再因选择器 `SyntaxError` 让 `previewInFlight` 卡死；番茄钟手输时长按 1–240 夹紧（空输入返回 `NaN` 交由主进程回退默认/上次时长而非按 `0` 夹紧成 `1`），空闲态下用户改过的时长不再被换肤、置顶等状态推送覆盖；状态、选肤、更新进度与番茄钟窗口的顶层 preload 订阅改用可选链（并将 `src/settingsWindow.js` 一并纳入子窗口订阅守卫扫描），preload 回归时窗口降级而非整页初始化中断；`ScreensaverController` 在当前主窗口发来 `screensaver-ready` 前不再发送 `screensaver-start`，避免主进程会话 active 而渲染层从未播放（[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md)）。各项均补充回归测试，详见 `docs/archive/code-review-remediation-2026-11-17-plan.md`。
- **归档文档遗留断链修复 (`Broken Links to Archived Audit Report`)**：修复 `docs/security_best_practices_report.md`、`ADR-004`、`ADR-025`、`ADR-031` 与 `CHANGELOG.md` 中仍指向 `docs/code-review-audit-verification-2026-11-13.md` 的失效链接，改为指向归档路径 `docs/archive/code-review-audit-verification-2026-11-13.md`，并在 `test/docLinks.test.js` 补充该归档文档的 `CHANGELOG.md` 链接断言。
- **天气拉取失败保留旧缓存时按 10 分钟短周期重试 (`Weather Sync Short Fallback Retry Cadence`)**：`WeatherSyncController.startWeatherSync()` 原先固定按 `refreshIntervalMinutes`（60 分钟）运行 `setInterval`，当启动或周期刷新遇瞬时超时返回 `fallback: true` 并保留 `weatherSyncLastPayload` 旧缓存时，界面会继续停留在旧天气长达一小时直至下轮定时器触发；现改为按单次结果链式调度 `setTimeout`，只要请求最终返回 `fallback: true` 即按 `FALLBACK_TTL_MS`（10 分钟）短周期重试并在到期时清空服务层失败缓存，恢复成功后切回原本的正常刷新周期，同步更新 `test/weatherSyncController.behavior.test.js`、`docs/structure.md` 与 [ADR-038](docs/decisions/ADR-038-weather-sync.md)。
- **天气同步设置自写 `store.onDidChange` 重入修复 (`WeatherSyncController Self-Write Re-Entrancy Guard`)**：`WeatherSyncController.saveWeatherSyncSettings()` 调用 `store.set('weatherSyncSettings', ...)` 时在真实 `conf` 中会同步触发 `store.onDidChange`，导致重入 `updateWeatherSyncSettings()`、重复写盘并中止首次在途天气请求；现新增 `isSavingWeatherSettings`（`try/finally`）守卫跳过自写回调，同时保留外部配置变更触发，并在 `test/weatherSyncController.behavior.test.js` 模拟真实 `conf` 同步事件语义补充验证（[ADR-038](docs/decisions/ADR-038-weather-sync.md)）。
- **番茄钟托盘菜单运行中剩余分钟同步刷新修复 (`Pomodoro Tray Countdown Minute Refresh`)**：`PomodoroService.startPomodoroTicker()` 原先仅在 `completed` 时调用 `trayManager.refreshTrayMenu()`，导致多分钟会话期间托盘菜单显示的剩余分钟数一直停留在初始值；现记录 `lastTrayRemainingMinutes` 并在运行中向上取整分钟数变化时即时刷新托盘（停止时重置），补充 3 分钟会话分钟边界测试（[ADR-037](docs/decisions/ADR-037-lightweight-pomodoro-companion.md)）。
- **混合 DPI 久坐提醒间距缩放、互动取消与目标坐标同步 (`Mixed-DPI Break Reminder Scale, Interaction Cancel & Target Sync`)**：`StageGeometry.getCenteredPairLayout()` 在未传入 `options.visualScale` 时改为优先回退目标区域 `area.scaleRatio`（再回退 `1`），消除混合 DPI 主屏上久坐提醒双宠间距未随屏幕缩放的问题；`BreakReminderPresenter.handleTriggered()` 注入并调用 `interactionSystem?.cancel?.()` 终止进行中的自发互动并同步 `pet.targetX` / `pet.targetY`，同时补回被 `cancel()` 清零的互动冷却（被打断的互动恢复完整 `INTERACTION_COOLDOWN`，未互动时保留剩余冷却），避免提醒结束后面对面的宠物立刻再次互动，补充回归测试（[ADR-031](docs/decisions/ADR-031-break-reminder.md)）。
- **右键菜单隐藏态冗余 `mouseleave` 绕过穿透守卫修复 (`ContextMenu Redundant Hidden Mouseleave Removal`)**：移除 `ContextMenu` 中仅在 `.hidden` 状态下发送 `setIgnoreMouseEvents(true, { forward: true })` 的 `menuEl` `mouseleave` 监听器，防止菜单在指针仍悬停于宠物上方关闭时绕过 `hide()` 的 `.pet:hover` 守卫提前恢复点击穿透；同步更新 `test/contextMenuBehavior.test.js`（[ADR-002](docs/decisions/ADR-002-mouse-clickthrough-strategy.md)）。
- **选肤窗口初始尺寸与位置按工作区夹紧 (`SkinSelectorWindow Bounds Clamped to WorkArea`)**：`SkinSelectorWindow.getInitialSkinSelectorWindowBounds()` 新增与 `SettingsWindow` 一致的 `display.workArea` 宽高与坐标夹紧逻辑（默认 `800×520`，保留 `180ms` 置顶脉冲回落与普通窗口生命周期不变）并导出该函数，避免小尺寸或高 DPI 工作区下选肤窗口溢出屏幕边界；补充行为测试并同步 `docs/structure.md`（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- **`StorageIpc` 拒绝非普通对象 `petState` 存档写入 (`StorageIpc Plain-Object Validation for petState`)**：`StorageIpc` 的 `save-data` 处理器在持久化 `petState` 前新增类型校验，拒绝 `null`、原始类型或数组载荷（保持 `ALLOWED_STORE_KEYS` 白名单不变），防止异常参数覆盖既有宠物存档，补充 `test/storageIpcAuthorization.test.js` 回归测试（[ADR-014](docs/decisions/ADR-014-electron-security-hardening.md)）。
- **Windows 全屏远程桌面嵌套操作时桌宠反复闪现修复 (`Stabilized Windows Fullscreen RDP Pet Suppression Across Connection Bars & Nested Sessions`)**：修复嵌套远程桌面或触发顶部连接栏时桌宠在全屏画面上反复出现又消失的问题；`activeWindowProvider.js` 现过滤 DWM cloaked、副屏任务栏、输入法与提示浮层，使用 `QueryFullProcessImageName`（附 `Get-Process` 回退）读取进程名，将 `BBarWindowClass` 连接栏、`GA_ROOTOWNER` 所有者链与同 PID 辅助/无标题栏覆盖显示器窗口解析回对应的全屏 `mstsc`/`msrdc` 窗口，并在 `GetForegroundWindow()` 瞬时返回 `NULL` 且 Z-order 最顶层非忽略窗口确为全屏 RDP 时继续保持全屏标识；`PetWindow.syncFullscreenRdpSuppression()` 在已抑制期间遇到空 `ownerName` 采样时维持既有保护并在已取消置顶时跳过重复 `setAlwaysOnTop(false)` 调用，补充回归测试并同步更新 `docs/structure.md`、[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md) 与 [ADR-030](docs/decisions/ADR-030-window-awareness.md)。
- **`docs/structure.md` 与代码对齐 (`Structure Doc Aligned With Code`)**：按当前仓库文件核对并修正 `docs/structure.md`。目录树补列已跟踪但漏列的文件（受保护资源加载、`playwright.config.js`、`screensaver.css`、`windowI18n.js`、字体子集、打包校验与 Electron 冒烟脚本、测试辅助等），删除不存在的 `docs/source-assets/` 并将 `troubleshooting.txt` 归入 `docs/archive/`。过时描述同步修正：久坐提醒设置位于统一设置窗口（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）、`AppLifecycle.js` 的模块级变量与行数、`loadProtectedAsset` 函数名与屏保状态流转，并补全架构图中未定义的 `Update` 与 `IPC` 节点。本次只改文档，不涉及代码行为。
- **安全审查报告与当前代码对齐 (`Security Report Aligned With Current Code`)**：`docs/security_best_practices_report.md` 删除已移除的城市设置与体型窗口引用，窗口数量更新为 6 个并加入统一设置窗口（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）；按当前代码修正各发现的行号、子窗口 CSP 清单、`ALLOWED_STORE_KEYS` 中 `breakReminderSettings` 的取值、Electron 版本（`^45.3.1`）以及 `connect-src` 的实际约束；威胁模型引用改指向已跟踪的 `docs/archive/qijiu-desktop-pet-threat-model.md`（与被 gitignore 的本地 `security-scans/threat_model.md` 内容一致）；SBP-002 补记 `save-data` 对 `petState` 类型检查的部分修复（`8c9c837`）。
- **用户说明、CP 迁移指南、ADR 与技能文档对齐当前实现 (`User Readmes, CP Migration Guide, ADRs & Skills Aligned With Current Code`)**：将 `README.md`、`readme_zh.txt`、`readme_en.txt`、`readme_ja.txt` 与 [ADR-038](docs/decisions/ADR-038-weather-sync.md) 中炎热（`heat`）天气门槛从 `≥35°C` 更正为 `≥33°C`（与 `WeatherAwarenessSystem.temperatureToBand` 一致），在四份用户文档补记统一设置窗口左右下角「岳清源」「沈清秋」竖排书法水墨底纹，并在 `README.md` 命令表补齐 `test:integration`、`test:e2e:ci`、`qa:electron:smoke` 与 `check:adrs`；更新 [docs/cp-migration-guide.md](docs/cp-migration-guide.md) 至当前基线，补充 `main → cp` 自动同步与 `--verify` 预检机制（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）、统一设置窗口及 `calligraphy-yqy.webp` / `calligraphy-sqq.webp` / `calligraphy-qj.webp` 资源检查、`run_trim.py` / `convert_images.js` CLI 参数说明及 `protect-assets.js` 自动清理孤立 `.dat` 的现行行为；将 [ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md) 第 9 节与 `src/main/services/screensaverAllowedMinutes.js` 注释中的屏保默认等待时间（`3 分钟`）及共享方（`SettingsService`）与 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 对齐，并更新 [docs/plan/feature-ideas-plan.md](docs/plan/feature-ideas-plan.md) 的城市设置窗口演进注记；同步修正 `.agents/skills/release-and-packaging/SKILL.md`（补齐 `test:e2e:ci` 与打包前测试门禁）、`.agents/skills/skin-asset-pipeline/SKILL.md`（选肤器托盘/设置入口）及 `.geminirules`（与 `AGENTS.md` 对齐）。
- **发布工作流版本输入解析对齐 (`Release Workflow Version Input Parity`)**：`.github/workflows/release-preflight.yml` 的 `sync-version` 作业此前删除输入中的全部空白，而下游 `Validate release metadata` 只用 `.Trim()` 裁剪首尾空白，`1. 0.0` 这类含内部空格的输入会先被同步并推送版本提交、再在预检中失败；现改为只裁剪首尾空白。`.github/workflows/build-installer.yml` 此前在 8 个步骤里各自解析版本且不裁剪空白，预检能通过的带首尾空格输入在这里会失败；现由 `create-release-tag` 的 `Resolve release tag` 步骤统一解析一次（裁剪首尾空白、单次剥离 `v` 前缀、校验 `X.Y.Z`，输入为空时回退到推送的 tag 名），以作业输出 `tag` 交给 Windows/macOS 构建 Job，tag 推送时 `create-release-tag` 也会运行以完成校验。新增 `test/helpers/workflowScripts.js` 按步骤提取脚本，用同一组合法/非法输入实际执行两个工作流的 bash 与 PowerShell 片段（Windows 上经 `WSLENV` 透传变量并转换文件路径），同步更新 [docs/git-workflow.md](docs/git-workflow.md) 与 [docs/structure.md](docs/structure.md)。
- **主分支文档与审查遗留问题对齐 (`Main Docs Review Follow-up`)**：把 `docs/structure.md` 与安全审查报告两条更新日志移回 `Fixed` 中与提交顺序一致的位置（新条目只追加在分类末尾）；[ADR-038](docs/decisions/ADR-038-weather-sync.md) 恢复 2026-07-10 记录当时的 `≥35℃`，另以 2026-11-22 修订注明阈值自 2026-08-26（`e864fb4`）起为 `≥33℃`；`readme_en.txt` 统一设置窗口水印写作 "Yue Qingyuan (岳清源)"；`docs/structure.md` 删除未入库的 `CLAUDE.md`，并把 `screensaver.css` 描述改为实际内容（同步修正 `src/screensaver.css` 头部注释）；`docs/security_best_practices_report.md` 的 SBP-002 修复建议改用实际键名 `breakReminderSettings`，`getSystemBinaryPath()` 行号更正为 `meetingDetector.js:61-70`；`.geminirules` 的 IPC 处理位置、子窗口 E2E 命令与 `pet-asset:` CSP 条件与 `AGENTS.md` 对齐。本次只改文档与注释，不涉及代码行为。
- **ADR-040 / ADR-041 受保护资源加载函数名更正 (`ADR-040/041 loadProtectedAsset Name`)**：[ADR-040](docs/decisions/ADR-040-encrypted-skin-assets.md) 与 [ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md) 仍引用已不存在的 `loadProtectedAssetAsync`；2026-08-03（`2df4351`）删除同步版本后异步实现已更名为 `loadProtectedAsset`（`protectedAssetLoader.js`），两处改为当前函数名并注明原名与更名提交。本次只改文档，不涉及代码行为。
- **Build Installers 手动触发不再把 ref 名当作版本 (`Build Installers Manual Run Ignores ref_name`)**：`Resolve release tag` 此前用 `${INPUT_VERSION:-${REF_NAME}}` 取版本，不区分触发方式；经 API 或 `gh workflow run -f version=` 传入空字符串手动触发时，在分支上报错显示 `got 'main'` 而不是 `got ''`，在 `vX.Y.Z` tag（或同名分支）上运行时则会把 ref 名当作版本接受。现新增 `EVENT_NAME: ${{ github.event_name }}`，`workflow_dispatch` 只读 `inputs.version`，其余触发（`v*` tag 推送）只读 `github.ref_name`，与 `Release Preflight` 只读输入版本的行为一致。`test/buildInstallerWorkflow.test.js` 的用例显式传入触发事件，并新增"在 `v1.2.3` ref 上手动触发且输入为空时拒绝并报告 `got ''`"的用例（已用恢复旧回退写法的工作流确认该用例失败）；同步更新 [docs/git-workflow.md](docs/git-workflow.md)。
- **多屏跨接缝斜向弹回、不等高宽越界与移动朝向同步修复 (`Cross-Display Seam Corridor Navigation & Actual-Displacement Direction Sync`)**：修复 `MovementSystem.moveTowardTarget()` 在混合 DPI（含 `< 1` 分数倍率）或不等高/不等宽相邻显示器斜向跨屏过渡时，宠物越过接缝期间落入单屏可达范围之外、或沿高度/宽度较大一侧斜向移入邻屏外不可见空洞后被 `clampPetToWalkAreas()` 欧氏最近点裁剪反向弹回原屏并引发死循环及单帧朝向翻转的问题；新增 `_getAxisSeamCorridor()`、`_isStraddlingAxisSeam()` 与 `canStraddleAdjacentWalkAreas()`，仅对首尾严密相接（排除重叠区间与纯对角接触）且具备共享横轴可达通道 `[corridorMin, corridorMax]` 的水平/垂直 `walkAreas` 建立接缝通道（不耦合 `targetArea`，同时支持三屏串联行走与 `active-window-top` / `taskbar-edge` 表面平台）；新增随 `_ensureAreaCaches()` 失效重建的 `_getSeamLayout()`（缓存可达范围、相邻接缝与多屏最短路 `nextHopMatrix`）以及就地更新 `_navState`、帧内零对象与零闭包分配的 `_resolveCrossDisplayStep()` / `_applySeamGate()`，引导斜向与多跳跨屏行走先对齐接缝出入口公共通道再平滑越过接缝，并在跨越期间将坐标钳制于 `[seamMin, seamMax] × [corridorMin, corridorMax]`（同时 `getMovementScaleForPet()` 在脱离单屏完整边界后无条件匹配活跃接缝并将归属屏限制在接缝两侧屏幕内，避免 `< 1` 分数倍率下未缩放中心越界误回退 `1.0` 倍率，且在较大倍率会使视觉边界超出公共通道或邻屏末端时限制为 `activeSeam.minScale`），保留分离显示器的 `bridgeToTargetArea()` 空洞桥接（[ADR-012](docs/decisions/ADR-012-render-performance-optimization.md)、[ADR-022](docs/decisions/ADR-022-multi-display-support-boundary.md)）。同时将 `moveTowardTarget()` 各分支与 `update()` 中 `idle → walking` 的朝向更新统一到 `_syncPetDirection()`：移动帧在位置步进、桥接与边界裁剪完成后按实际水平位移 `pet.x - prevX` 更新 `pet.direction`，起走帧优先按跨屏接缝首跳路径点 `step.x - pet.x`（同屏或无接缝绕行时按 `pet.targetX - pet.x`）定朝向，消除绕行公共通道时的首帧反向翻转，水平零位移时保留原朝向而不再强制设为 `'left'`；补充 `test/movementSystem.test.js` 行为回归测试并同步 [docs/structure.md](docs/structure.md) 与 [ADR-022](docs/decisions/ADR-022-multi-display-support-boundary.md)。
- **多屏下全屏远程桌面期间从托盘打开的子窗口被立即隐藏修复 (`Focused Sub-Window Releases Fullscreen RDP Suppression`)**：一块屏幕全屏运行 `mstsc` / `msrdc`、在另一块屏幕从托盘打开设置或番茄钟时，窗口闪现后即被隐藏（设置窗口在 `show` 时经 `keepPetWindowOnTop()` 当场隐藏，番茄钟在下一次采样时隐藏），直到用户切到其它本地应用才恢复。原因是 Windows 采样遇到桌宠自身进程的前台窗口时会沿 Z-order 落到其下的全屏 RDP，仍上报 RDP 在前台。`PetWindow.syncFullscreenRdpSuppression()` 现在在任一桌宠子窗口持有焦点时解除抑制，与切到其它本地应用的行为一致；子窗口失焦回到 RDP 会话后，由下一次采样或置顶守卫恢复抑制。补充 `test/petWindow.test.js` 行为测试，并同步更新 `docs/structure.md` 与 [ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)。
- **全屏远程桌面期间状态面板托盘开关错乱与退出后复活修复 (`Status Panel Tray Toggle Stays Consistent During Fullscreen RDP`)**：全屏 RDP 临时隐藏状态面板后，托盘按 `isVisible()` 显示「显示状态面板」，而 renderer 的 `StatusBar` 仍认为面板已打开，点击实际会关闭面板；面板却仍在 RDP 恢复列表中，退出 RDP 后被 `showInactive()` 重新显示，且因 renderer 已视为关闭而不再刷新数值。`PetWindow` 新增 `isHiddenForFullscreenRdp()` 与 `forgetFullscreenRdpRestore()`：托盘把因 RDP 临时隐藏的面板视为已打开，`StatusWindow.hideStatusWindow()` 在隐藏前把面板移出恢复列表。补充 `test/petWindow.test.js`、`test/subWindowActivation.test.js`、`test/trayManager.test.js` 与 `test/appLifecycle.behavior.test.js` 行为测试，并同步更新 `docs/structure.md` 与 [ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)。
- **关闭窗口感知行走后全屏远程桌面期间久坐提醒被吞修复 (`Break Reminder Deferred While Fullscreen RDP Hides the Pet`)**：关闭窗口感知行走时，久坐提醒读取的采样为 `disabled`，`PresentationGuard` 直接放行，提醒被发往已因全屏 RDP 原生隐藏的主窗口，20 秒后自动消失，用户看不到，计时也随之重置。`BreakReminderController` 现在在 `PetWindow.isFullscreenRdpSuppressed()` 为真时按 `fullscreen-rdp` 推迟提醒，沿用既有的 60 秒重试，退出 RDP 后再提示，与开启窗口感知行走时按 `fullscreen` 推迟的行为一致。补充 `test/presentationGuardWiring.test.js`、`test/petWindow.test.js` 与 `test/appLifecycle.behavior.test.js` 行为测试，并同步更新 `docs/structure.md`、[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md) 与 [ADR-030](docs/decisions/ADR-030-window-awareness.md)。
- **全屏远程桌面期间子窗口聚焦顺序、CP 屏保拦截与恢复重入加固 (`Fullscreen RDP Sub-Window Focus Ordering, Screensaver Guard & Restore Re-Entrancy`)**：修复全屏 RDP 抑制期间从托盘打开或再次唤起 `SettingsWindow` / `StatusWindow` 时，`show` / `restore` 监听器或 `pulseSettingsWindowTop()` 在 `win.focus()` 之前回调 `PetWindow.keepPetWindowOnTop()`，因 `isFocused()` 尚为 `false` 而将刚置顶的子窗口当场隐藏的问题（现于打开激活阶段先完成 `restore()` / `show()` / `focus()` 再统一置顶并重申主窗层级）；同步在 `AppLifecycle.initScreensaverSystem()` 的 `eligibilityGuard` 接入 `PetWindow.isFullscreenRdpSuppressed()`（并将 `fullscreen-rdp` 纳入 `ScreensaverController` 的 `DEFINITIVE_ELIGIBILITY_LOSS_REASONS`），避免关闭窗口感知行走后全屏 RDP 期间屏保向不可见主窗口触发并占用中断租约；同时在 `PetWindow.syncFullscreenRdpSuppression()` 恢复窗口前提前清零 `restorePetWindowAfterRdp`，消除子窗口 `showInactive()` 同步重入 `keepPetWindowOnTop()` 时的隐式提前恢复。补充 `test/settingsWindow.test.js`、`test/subWindowActivation.test.js`、`test/petWindow.test.js`、`test/presentationGuardWiring.test.js` 与 `test/screensaverController.test.js` 行为回归测试，并同步更新 `docs/structure.md`、[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md) 与 [ADR-030](docs/decisions/ADR-030-window-awareness.md)。
- **Agent 与贡献者指引对齐当前代码与脚本 (`Agent & Contributor Guidance Aligned With Code`)**：`AGENTS.md`、`.geminirules` 原先建议「尽早运行 `./push.sh` 发现 CHANGELOG 格式错误」，但推送脚本只检查 `CHANGELOG.md` 是否被修改，随后即 `git add -u`、提交并推送 `origin main`；现改为说明脚本不校验格式、不能当预检试跑、只在 `main` 使用。同步更正：主进程职责由 `src/main/AppLifecycle.js` 与 `src/main/windows/`、`src/main/services/` 等模块承担（`main.js` 只是入口）；新增皮肤需登记 `SkinService.js` 的 `SKIN_NAME_KEYS` / `SKIN_LABEL_KEYS` / `SKIN_ARTIST_KEYS` 与三语词条（`skinGallery.js`、`protectedAssetLoader.js` 无逐皮肤条目）；`isPreview` 预览确认流程位于 `SkinService.js` 与 `SkinSwitchController`；`firstFiniteNumber` 位于主进程 `weatherSyncService.js`；QA 入口补列 `app.openSettingsForQA`；三语溢出循环在 `test/e2e/skinSelector.spec.js`，不属于 `test:e2e:ci`；`npm test` 已包含集成测试；仅加载 `pet-asset://` 图片的页面需在 CSP 放行 `pet-asset:`；CHANGELOG 新条目追加到分类末尾。`.agents/skills/desktop-pet-maintenance/SKILL.md` 更正 macOS 构建仅 ad-hoc 签名、无公证检查，以及 `secrets.GITHUB_TOKEN` 保留点语法；`.agents/skills/skin-asset-pipeline/SKILL.md` 补充皮肤 ID 登记步骤并注明直接 `npx electron-builder` 不触发 `prebuild`；`docs/release-code-signing.md` 本地签名构建前补 `npm run protect:assets`；`docs/git-workflow.md` 删除过时的 `[WIP]` 模板说明并注明 `--verify` 只在临时 worktree 运行测试；`docs/cp-migration-guide.md` 注明 `main` 的推送脚本固定推送 `origin main`，新 CP 分支需改推 `HEAD`（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。本次只改文档，不涉及代码行为。
- **`docs/structure.md` 打扰守卫与模块清单对齐代码 (`Structure Doc Presentation Guard & Module Inventory Aligned`)**：原文称 macOS 久坐提醒「始终放行、不做全屏检测」、屏保「始终返回 `unsupported_platform`」、`activeWindowProvider.js` 在 macOS 返回不可用兜底；实际 macOS 在开启窗口感知时每 30 秒读取 `pmset -g assertions`，`PreventUserIdleDisplaySleep` 断言会让久坐提醒按 `fullscreen` 推迟、屏保按 60 秒缓存上限完整校验，`unsupported_platform` 只出现在 Linux 等其他平台。同步更正 `PresentationGuard` 的模式差异（仅屏保校验缓存年龄；屏保比对 `display.bounds`、久坐提醒优先比对 `display.workArea`）、久坐提醒在全屏 RDP 期间的 `fullscreen-rdp` 推迟、托盘只打开选肤窗而 `switch-skin` 由 `SkinService` 发送、`PomodoroSystem` 只由主进程加载、`FORBIDDEN_SUBWINDOW_APIS` 仅为测试清单；补列 `PomodoroWindow.js`、`PET_SCALE_STORE_KEY`、`PetWindow` 的全屏 RDP 抑制导出、架构图中的 `ScreensaverController` / `InterruptionCoordinator` / `AutoLaunchService` / `ScreensaverSystem` 与 `test/test_font.html`（[ADR-030](docs/decisions/ADR-030-window-awareness.md)、[ADR-031](docs/decisions/ADR-031-break-reminder.md)）。本次只改文档，不涉及代码行为。
- **ADR 状态与修订对齐当前实现 (`ADR Statuses & Amendments Aligned With Code`)**：[ADR-039](docs/decisions/ADR-039-city-setting-ui-window.md) 状态改为 `Superseded by ADR-050` 并补记独立城市窗口及其 preload 接口已移除；[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md) 注明第 4 节独立体型窗口由 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 取代，并更正已删除的 `test/petScaleWindowRenderer.behavior.test.js` 引用；[ADR-031](docs/decisions/ADR-031-break-reminder.md) 补记全屏 RDP 期间的 `fullscreen-rdp` 推迟、macOS `PreventUserIdleDisplaySleep` 断言推迟、设置入口迁至统一设置窗口及当前模块位置；[ADR-046](docs/decisions/ADR-046-electron-mock-testing-strategy.md) 更正 `mockElectron.js` 只导出 `setupElectronMock()`、并无集中的 `MockApp` / `MockTray` / `MockWebContents`；[ADR-030](docs/decisions/ADR-030-window-awareness.md) 说明 22000ms 平台 TTL 是 10000ms 采样时代的取值；[ADR-035](docs/decisions/ADR-035-meeting-auto-hide.md) 注明 `meetingHidden` 现位于 `PetVisibilityService.js`；[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md) 去掉过时行号并注明 `challengerStep3_1.test.js` 已删除；`docs/decisions/README.md` 同步 ADR-039 状态。本次只改文档，不涉及代码行为。
- **计划文档、更新日志格式与安全报告版本对齐 (`Plans, Changelog Format & Security Report Version Aligned`)**：`docs/plan/feature-ideas-plan.md` 取消勾选并无实现的「配件锚点是否稳定」，将「皮肤 / 配件系统」改为皮肤已实现、配件未实现，并把已归档的番茄钟、窗口感知与时空同步规范路径改指 `docs/archive/`；`docs/plan/unified-settings-window-plan.md` 的设置窗层级描述更新为当前 `pop-up-menu` 方案并补记 R10；`hub-feature-plan.md` 与 `zongmen-task-todo-plan.md` 补充状态头；本节「统一设置窗口聚焦期被桌宠覆盖层压住修复」条目注明其 `screen-saver` 方案已被 `Changed` 中的 `pop-up-menu` 调整取代（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）；`[0.1.0]` 合并重复的三个 `### Added`，`[0.2.3]` 的非标准 `### Known Issues` 改为版本下的已知问题说明；`docs/security_best_practices_report.md` 的 Electron 版本更新为 `^45.4.1`。本次只改文档，不涉及代码行为。
- **用户说明、术语表与皮肤管线指南对齐当前行为 (`User Readmes, Glossary & Skin Pipeline Guide Aligned With Code`)**：`README.md` 与 `readme_zh.txt` / `readme_en.txt` / `readme_ja.txt` 的时段说明补齐代码中的五个时段（含 20:00 起的夜晚）；饥饿状态、饥饿表情与抱怨气泡改为与 `Pet.isHungry()` 一致的饱腹 `< 25`，`< 30` 只加速心境下降；托盘图标位置区分 Windows（任务栏绿色「79」）与 macOS（菜单栏模板图标）；补记右键菜单「📊 查看状态」、状态面板托盘项的显示/隐藏切换以及静修隐藏桌宠期间暂停走动与隐藏桌宠不可用；屏保被抓包台词改为每只从三句中随机挑选；会议自动隐藏注明 Zoom、Webex、Slack、Discord（Windows 与 macOS）同样检测但阈值未逐一实测。`README.md` 对调写反的灵力 / 心境图标，命令表补齐 `test:all`、`protect:assets`、`qa:electron:performance` 与 `sync:cp`；`readme_ja.txt` 选肤按钮名更正为「決定」「戻る」，zh / ja 托盘皮肤名改为当前「鸟塑七九」等标签，en / ja 补记休息的恢复量，zh 补记「已损坏」提示。`docs/GLOSSARY.md` 删除代码中不存在的时辰光照色调与抓包惊叹号描述；`docs/skin-pipeline-guide.md` 说明新增皮肤须登记 `SkinService.js` 白名单与三语词条、已有受保护清单时须重新运行 `npm run protect:assets`，并注明直接调用 `npx electron-builder` 不会触发 `prebuild`，同时更正标题笔误。本次只改文档，不涉及代码行为。
- **CP 同步不再因 `AGENTS.md` / `.geminirules` 冲突卡住队列 (`Agent Guidance Conflicts Do Not Block CP Sync`)**：好兆头分支的 `AGENTS.md` 与 `.geminirules` 按自身脚本写法有意分叉（没有 `sync:cp`、`test:e2e:ci` 与 `test/docLinks.test.js`），`82d4ff9` 改到同样几行后在 cherry-pick 时冲突，`Sync Main to Good Omens Branch` 失败，后续提交也全部停住。`sync-to-cp.js` 现在对这两个文件的冲突与 `docs/**/*.md` 一样保留目标分支版本并在报告中列出，其余文件冲突仍然阻塞；`syncToCp.test.js` 补集成测试，同步更新 `docs/git-workflow.md` 与 `docs/structure.md`（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **CP 同步在全部文档冲突跳过后不再生成纯日志空壳提交 (`Skip CHANGELOG-Only CP Sync Commits After Skipping Doc Conflicts`)**：当同步提交中的全部非日志改动均因 `docs/**/*.md`、`AGENTS.md` 或 `.geminirules` 冲突被保留为目标分支版本时，旧逻辑仍会智能合并并提交 `CHANGELOG.md`（例如好兆头分支 `190c0a2` 仅写入 1 行日志却未实际同步 `docs/structure.md`）。`scripts/sync-to-cp.js` 现在会在跳过文档冲突后检查 `git diff --cached --name-only`，若只剩 `CHANGELOG.md` 或已无任何改动，则回退并整条跳过且不写入 `CHANGELOG.md`；补充 `test/syncToCp.test.js` 集成测试，并同步更新 `docs/git-workflow.md`、`docs/structure.md` 与 [ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)。
- **全屏 RDP 下 Windows 聚焦异步或被前台锁拦截时不误藏设置与状态子窗 (`Skip Unfocused Sub-Window Top Re-Assertion Under Fullscreen RDP`)**：`AppLifecycle.initSubWindowsAndIpc()` 向 `SettingsWindow` 与 `StatusWindow` 注入 `isFullscreenRdpSuppressed`，当处于全屏 RDP 抑制且子窗口尚未实际持焦（`!win.isFocused()`）时，`keepPetAboveSettingsWindow()` / `keepPetAboveStatusWindow()` 跳过 `keepPetWindowOnTop()` 回调，避免 Win32 异步聚焦期间刚显示的窗口被 `syncFullscreenRdpSuppression()` 立即隐藏；180ms 未持焦回落普通层级但保持可见，待后续 `focus` 事件到达再解除 RDP 抑制并置顶，同步补充 `test/settingsWindow.test.js`、`test/subWindowActivation.test.js` 与 `test/appLifecycle.behavior.test.js` 回归测试并更新 [ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md) 与 [ADR-030](docs/decisions/ADR-030-window-awareness.md)。
- **系统休眠唤醒双倍离线衰减去重与 Dark Wake 隔夜问候补发修复 (`Deduplicate Sleep-Wake Offline Decay & Preserve Dark Wake Return Greeting`)**：修复 `BreakReminderController` 在全平台发送 `system-resumed` IPC 与 `src/app.js` 游戏循环 `deltaMs > 60000` 在睡眠唤醒后先后触发 `OfflineReturnSystem.handleOfflineReturn()` 导致同一段睡眠被双倍扣减属性的问题；`OfflineReturnSystem` 新增墙钟水位线 `lastOfflineSettledAt` 对重叠睡眠区间去重，`src/app.js` 在 `onSystemResume` 中同步刷新 `lastTime = performance.now()`，并在末段唤醒短于 `DECAY_INTERVAL`（如 macOS 开盖前 5 分钟内发生过后台 Dark Wake 结算）但累计离开已满 1 个时辰且用户恢复可见时补触发回归问候气泡并刷新 `lastVisibleTime`，补充 `test/offlineReturnSystem.test.js` 回归测试并同步更新 [ADR-019](docs/decisions/ADR-019-handling-time-jumps-after-system-sleep.md)。
- **macOS 关闭窗口感知后休眠唤醒阻断 CP 屏保修复 (`macOS Disabled Window Awareness Preserved Across Sleep/Wake`)**：修复 macOS 下 `windowAwarenessEnabled === false` 时，`powerMonitor` `suspend` 清空 `activeWindowSampler` 而 `resume` 不重建采样器，导致唤醒后 `WindowAwarenessService.getLastPayload()` 一直返回 `undefined`、使 `PresentationGuard` 在屏保模式下永久以 `unknown-state` 拒绝触发的问题；现维护 `isSuspended` 生命周期标记，非挂起态下关闭窗口感知时直接返回 `disabled` 载荷且不拉起无用的 `pmset` 采样器，补充 `test/windowAwarenessService.test.js` 回归测试并同步更新 [ADR-030](docs/decisions/ADR-030-window-awareness.md)。
- **左键原地单击误触发拖拽打断打坐/休息与 `stateTimer` 残留修复 (`4px Drag Threshold & Interrupted stateTimer Cleanup`)**：修复 `PetRenderer` 在左键 `mousedown` 时无位移阈值即立即置 `pet.isDragging = true`、`setState('idle')` 并发送 `notifyDragStarted()`，导致原地轻点宠物看对话气泡时会打断 30 秒打坐回灵或 20 秒睡眠，且未清理的 `pet.stateTimer` 随后在行走中途把宠物重置回 `idle` 的问题；现增加 `4px` 起拖位移阈值并在屏保或久坐提醒激活期屏蔽起拖，真正激活拖拽时同步清零 `pet.stateTimer = 0` 并按宠物当前位置重算拖拽偏移（按下期间宠物仍可能在走动）；左键轻点忙碌中的宠物时不再要求其空闲，打坐、休息、进食时保持原动作并回一句话（深夜为梦话），双人互动与被摸头时不叠加气泡；补充 `test/petRenderer.test.js`（含轻点后恢复点击穿透）与 `test/appPetClick.behavior.test.js` 行为测试并更新 [ADR-004](docs/decisions/ADR-004-drag-implementation.md)。
- **混合 DPI 副屏右键菜单向上弹出错位与活动窗口顶边平台 `scaleRatio` 换算修复 (`Mixed-DPI Context Menu Upper Placement & Active-Window Platform Scaling`)**：修复 `ContextMenu` 在 `opensAbove && visualScale !== 1` 时混用 `top: posY` 与 `transform-origin: bottom left` 导致菜单纵向偏移 `H*(s - 1)`，以及 `@starting-style` `0.92` 初始缩放让 `getBoundingClientRect()` 首帧测量偏小的问题（现优先采用 `offsetWidth * visualScale` / `offsetHeight * visualScale` 并固定 `transform-origin: top left`，同时为 `mouseenter` 增加 `isOpen()` 守卫、为 `.context-menu.hidden` 补 `pointer-events: none`）；同步修复 `displayBounds.getActiveWindowPlatformRelativeToBounds()` 未按所属显示器 `scaleRatio` 将副屏活动窗口顶边平台换算为主窗口 CSS 坐标的问题（经 `DisplayService.getActiveWindowScaleFactor()`、`WindowAwarenessService`、`activeWindowAwareness.js` 与 `WindowAwarenessSystem` 全链路透传 `windowScaleFactor` / `scaleRatio`，保持 `window.bounds` 仍为纯 DIP 供 `PresentationGuard` 使用），并在 `MovementSystem.randomTarget()` 补 `margin = 0` 回退与空范围守卫，补充回归测试（含 `DisplayService.getActiveWindowScaleFactor()`、`AppLifecycle` 依赖注入与 `WindowAwarenessService` 输出 `platform.scaleRatio` 的主进程接线测试）并更新 [ADR-022](docs/decisions/ADR-022-multi-display-support-boundary.md) 与 [ADR-030](docs/decisions/ADR-030-window-awareness.md)。
- **深夜睡眠闲聊误触发、联动梦话可见性守卫及夜间互动退避/混合 DPI 间距修复 (`Night Sleep Silence, Linked Dream Guard & Scaled Interaction Spacing`)**：修复 `AmbientDialogueSystem.update()` 在 `night && state === 'idle'` 时因双重 `Math.random() < 0.5` 判定让 50% 分支落入白天普通闲聊 `showIdleChatter()` 的问题，并为沈九发起 2.5 秒后触发的岳七联动梦话注入 `canShowAmbientBubble()` 守卫（覆盖桌宠隐藏、暂停、屏保与久坐提醒激活态）；同步修复 `InteractionSystem.update()` 在夜间 50% 概率跳过时未设冷却退避导致 60Hz 下一帧立即重掷失效的问题（移入靠近判定内并设置半程冷却退避），并在中心距离判定、触发阈值与防交叠间距 `getMinimumInteractionXDistance()` 中统一乘入宠物所在显示器的 `visualScale`（[ADR-022](docs/decisions/ADR-022-multi-display-support-boundary.md)），补充 `test/ambientDialogueSystem.test.js`、`test/interactionSystem.test.js`、`test/timeWeatherRendererIntegration.test.js` 回归测试；`src/app.js` 将可见性守卫提为具名函数 `canShowAmbientBubble()`，由 `test/appAmbientBubbleGate.behavior.test.js` 校验四个条件与注入。
- **换肤离屏预加载原子切换与天气粒子层免重建优化 (`Atomic Off-DOM Skin Preload & Weather Particle DOM Reuse`)**：重构 `SkinManager.applySkin()` 与 `SpriteView.preloadCandidateSkin()` / `commitPreloadedSkin()`，改为先在离屏 `Image` 完整预加载并校验新皮肤必需帧、全部成功后再原子更新 `Pet`/`PetRenderer`/`SpriteView` 状态，消除慢速解密期间的帧闪烁以及损坏皮肤先在实时 DOM 触发 `onerror` 闪回退 emoji 的问题（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）；同步从 `WeatherParticleLayer.sync()` 的 `unchangedInputs` 中移除 `scaleRatio` 与 `isInteracting`（交由 `positionGroups()` 动态缩放/合并复用现有粒子节点）并仅在互动态查询 `#interaction-overlay`（[ADR-012](docs/decisions/ADR-012-render-performance-optimization.md)），补充 `test/skinManager.test.js`、`test/skinLoadFailure.behavior.test.js`、`test/weatherParticleLayer.test.js` 与 `test/weatherParticleStability.test.js` 回归测试。
- **重置位置/跨屏迁移清理、非休眠帧卡顿钳制、屏保回位边界夹紧与 `WindowI18n` 竞态修复 (`Position Reset/Migration Cleanup, Stall Clamping, Screensaver Bounds & WindowI18n Race Guard`)**：`src/app.js` 在 `onResetPositions` 与 `onWindowMigrated` 中统一清理进行中的自发互动、覆盖层、气泡与 `pet.stateTimer`（两者都会收起激活中的久坐提醒；打断互动改用新增的 `InteractionSystem.interrupt()` 保留冷却，避免两只宠物迁移后仍然靠近、下一帧立刻重新互动并再次结算属性；`onResetPositions` 同时对齐 `targetX`/`targetY`），对 `100ms–60000ms` 非休眠帧卡顿将移动/屏保/精灵帧步长钳制在 `<= 100ms`（[ADR-019](docs/decisions/ADR-019-handling-time-jumps-after-system-sleep.md)），并在 `NurtureSystem.update()` 将打坐尾帧灵力恢复上限夹紧为剩余 `stateTimer`；同步重写 `ScreensaverSystem.clampTargetToWalkArea()` 校验 `Number.isFinite` 并按实际 `walkAreas` 与宠物视觉尺寸（`pet.size * scaleRatio`）夹紧回位坐标、移除不存在的 `stageGeometry.clampToWalkAreas` 死分支（[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md)）；在 `WindowI18n.init()` 增加 `hasLiveLocaleUpdate` 守卫防止慢速初始 `getLocale()` 覆盖已到达的 `onLocaleChange` 推送并补 `.catch(() => {})`，补充 `test/nurtureBalance.test.js`、`test/screensaverSystem.test.js`、`test/screensaverOverlay.test.js`、`test/i18nFallback.test.js` 回归测试，并新增 `test/appStageHandlers.behavior.test.js`（借助 `test/helpers/appSource.js` 从 `src/app.js` 取出真实的迁移、重置与游戏循环代码，配合假对象运行）。
- **会议检测与窗口感知子进程隐窗、超时分类、停止代际拦截与冷启动超时加固 (`Meeting Detector & Window Awareness Subprocess Hardening`)**：`meetingDetector.js` 在 `runExecFile()` 中补齐 `windowsHide: true`（防止 Windows 打包版轮询 `tasklist`/`netstat`/回退 PowerShell 闪现黑框），补充 macOS `'Webex'` 进程名（与 `'Cisco Webex Meetings'` 一起用 `pgrep -x` 精确匹配，并按 PID 去重），将 macOS `lsof` 被超时信号终止标记为 `isUnknown: true` 以避免瞬时超时误判会议结束，同时在 `createMeetingDetector` 增加 `stop()` 代际拦截与系统墙钟回拨钳制（[ADR-035](docs/decisions/ADR-035-meeting-auto-hide.md)）；`activeWindowAwareness.js` 在 `stop()` 时递增代际以阻断在途采样在 `dispose()` 后误推 `'disposed'` 载荷；`activeWindowProvider.js` 为 Windows 常驻 PowerShell 子进程在收到首个有效输出前提供 `15000ms` 冷启动编译超时、就绪后恢复 `5000ms` 常规超时（[ADR-030](docs/decisions/ADR-030-window-awareness.md)），补充 `test/meetingDetector.test.js`、`test/activeWindowAwareness.test.js` 与 `test/activeWindowProvider.test.js` 回归测试。
- **子窗口 `show: false`、光标屏 `workArea` 边界夹紧、跨屏迁移复核与主窗关闭顺序修复 (`Sub-Window workArea Clamping, Migration Refresh & Teardown Order`)**：抽取共享 `src/main/windows/subWindowBounds.js` 将光标所在显示器 `workArea` 居中与尺寸夹紧统一应用于 `StatusWindow`、`PomodoroWindow`、`SettingsWindow`、`SkinSelectorWindow` 与 `UpdateProgressWindow`（状态面板按内容 resize 时也用 `clampBoundsToWorkArea()` 按所在显示器工作区重新夹紧，避免 360×360 最小尺寸在小屏高缩放下压到任务栏下）；`StatusWindow` 与 `UpdateProgressWindow` 补齐 `show: false` 防创建首帧白闪（后者移除 `parent: mainWindow` 并于 `did-finish-load` 显示，加载期间的重复显示请求不再提前 `show()`；脱离父窗口后自行设置 `pop-up-menu` 置顶、跨 Space 显示、macOS 守卫式 `app.focus({ steal: true })` 与 `skipTaskbar`，见 [ADR-025](docs/decisions/ADR-025-visible-update-progress-and-local-update-testing.md)）；`DisplayService.migrateWindowToDisplay()` 从实时 `screen.getAllDisplays()` 按 `id` 复核目标屏并在迁移后刷新托盘菜单；`PetWindow` `closed` 提前清空 `windowManager.mainWindow = null` 并先关 `settingsWindow` 再关 `skinSelectorWindow`（防止销毁期间误触发焦点回传）；为主进程全部 `.webContents.send()` 调用补齐 `!win.webContents?.isDestroyed?.()` 守卫，补充对应行为测试并同步 `docs/structure.md`。
- **自启动实时同步、久坐提醒看门狗与 `FinalSaveService`/退出清理加固 (`Live Auto-Launch Sync, Break Reminder Watchdog & Quit Cleanup`)**：`AutoLaunchService.getAutoLaunchState()` 改为按实时 `loginItem` 重算并同步 `enabled`（解决系统设置批准或任务管理器禁用后设置页开关状态滞后）；Windows 上发现 Run 键存在但已在任务管理器中禁用时，把存储的偏好改为 `false`，启动同步也不再按旧偏好重新登记（`setLoginItemSettings()` 的 `enabled` 默认为 `true`，否则每次启动都会把用户的禁用改回启用）；`breakReminderService` 在 `onLockOrSuspend`、`onUnlockOrResume` 及禁用时复位 `reminderShown = false` 且在 `deferTimer` 重试前复核系统空闲状态，`BreakReminderController` 新增 30 秒租约看门狗、关闭开关释放租约及 `stopBreakReminder()`（同步更新 [ADR-031](docs/decisions/ADR-031-break-reminder.md)）；`FinalSaveService` 将 `allowClose`/`finalSaveInProgress` 改为每窗口闭包隔离并在 `closed` 或 `render-process-gone` 时立即结算；`AppLifecycle` 在 `whenReady` 失败时调用 `app.quit()`，并在 `before-quit` 补停久坐提醒与天气同步控制器、调用 `TrayManager.destroyTray()` 销毁原生托盘图标，补充对应服务与生命周期测试（`FinalSaveService` 关闭即结算用例改用模拟定时器，去掉监听后会立即失败，而不是等 2.5 秒超时后照样通过）。
- **更新检查防重入与皮肤/天气/番茄钟边界容错 (`Update Dialog Re-Entrancy, Skin Asset Fault Tolerance & Timer Clock-Skew Guards`)**：`updateManager` 记录在途弹窗 Promise 阻止托盘重复点击叠窗，并在 `autoUpdater.checkForUpdates()` 返回空值且仍处于检查态时复位 `checking: false` 与关闭进度 UI；`SkinService` 统一向 `hasSkinAsset()` 与 `resolvePomodoroAsset()` 传入 `appPath`、为 `resolvePomodoroAsset()` 增加 `try/catch` 兜底回退 `default` 皮肤，并在 `report-skin-loaded` 防护 `result === null`；`WeatherSyncController.scheduleNext()` 在所有定时唤醒前统一绕过服务层缓存，`weatherSyncService.fetchWeather()` 增加 `ageMs >= 0 && ageMs < ttlMs` 防止系统时间回拨误命中缓存（[ADR-038](docs/decisions/ADR-038-weather-sync.md)）；`PomodoroSystem.getSnapshot()` 对已完成会话锁定返回终态并将运行中剩余时长钳制在 `durationMs` 以内，补充对应单元测试。
- **子窗口 CTA 对比度、ARIA 语义、减少动态效果与异步竞态修复 (`Sub-Window CTA Contrast, ARIA Semantics, Reduced Motion & Async Races`)**：将设置、选肤与静修窗口 4 处主按钮文字颜色调整为深墨绿 `#162a22` 以满足 WCAG AA 对比度（保留原有青金渐变背景）；移除 `pomodoro.html` 与 `skin-selector.html` 主容器上的 `aria-live="polite"` 避免整页频闪播报；`update-progress` 为进度条补充 `aria-labelledby="title"` 并在 `checking` 态移除 `aria-valuenow` 与百分比文本；为 `src/index.css` 与 `src/update-progress.css` 补充 `@media (prefers-reduced-motion: reduce)`，将 `pomodoroRippleExpand` 改为纯 `transform` 与 `opacity` 合成动画，并让 `WeatherParticleLayer.sync()` 在系统开启减少动态效果时短路跳过粒子构建（[ADR-012](docs/decisions/ADR-012-render-performance-optimization.md)）；`pomodoroWindow.js` 增加 `showState()` 状态切换隐藏提示气泡及 IPC 失败/异常保护，`settingsWindow.js` 引入 `snapshotVersion` 与 `lastAppliedLocale` 防止陈旧快照覆盖且消除启动双次拉取，补充对应单测。
- **统一设置与静修窗口三语 (`zh`/`en`/`ja`) 真实 Electron 布局溢出校验 (`Trilingual Settings & Pomodoro E2E Layout Verification`)**：消除 `test/e2e/settingsWindow.spec.js` 中未聚焦时对 `alwaysOnTop` 断言的静默跳过并补充三语三标签页横/纵向零溢出校验，新增 `test/e2e/pomodoroWindow.spec.js` 遍历 `zh`/`en`/`ja` 实测 `setup`/`running`/`completed` 三态视口裁切与滚动溢出（macOS 实测 20/20 用例全部零溢出通过），并同步 `docs/structure.md`。
- **测试盲区补齐、E2E 恒真断言修复与测试残留清理 (`DisplayService & afterPack Behavioral Tests, BreakReminder E2E Assert & Test Hygiene`)**：新增 `test/displayService.behavior.test.js` 覆盖 `DisplayService` 虚拟桌面边界、macOS 跨屏实时校验迁移、拖拽轮询生命周期与 IPC sender 鉴权；在 `test/macosPackaging.test.js` 用临时 `.app` 目录与模拟 `spawnSync` 实测 `rewriteMacExecutableName()`；为 `src/app.js` 的 `window.__DEBUG_BREAK_REMINDER` 暴露只读 `isActive()` 并修复 `test/e2e/breakReminder.spec.js` 的恒真兜底断言；`test/skinAssetPipeline.test.js` 改用 `python -B -c "import ast..."` 避免向仓库生成 `tools/__pycache__`，并在 `test/protectedAssetsBuild.test.js` 补充 `t.after()` 临时目录清理（同步 `docs/structure.md`）。
- **天气同步设置归一化边界校验 (`Weather Sync Settings Normalization Bounds`)**：`weatherSyncService.normalizeSettings()` 只接受合法地理范围内的经纬度（`lat` `[-90, 90]`、`lon` `[-180, 180]`，越界置为 `null`）；刷新周期新增上限 `MAX_REFRESH_INTERVAL_MINUTES = 1440`，夹紧到 `[30, 1440]` 分钟；刷新周期只接受有限数字，此前 `Number()` 会把空串、`null`、`false` 转成 `0` 再夹到 30 分钟，现在非数字值（包括数字字符串）一律回退默认 `60`。补充 `test/weatherSyncService.test.js` 回归测试（[ADR-038](docs/decisions/ADR-038-weather-sync.md)）。
- **拖拽起拖二次守卫、拖后点击抑制与更新进度窗 RDP 协同 (`Drag Activation Guard, Post-Drag Click Suppression & Update Progress RDP Handling`)**：`PetRenderer` 在跨过 `4px` 起拖阈值的 `activateDrag()` 中再次校验 `canStartDrag(pet)`，防止按下后才触发的屏保或久坐提醒被拖拽打断，并在真正激活拖拽后抑制松手紧随的同次 `click` 避免拖动放手顺带弹出气泡（[ADR-004](docs/decisions/ADR-004-drag-implementation.md)）；`PetWindow.getPetSubWindows()` 纳入 `windowManager.updateProgressWindow`，使无父窗口的 `pop-up-menu` 更新进度窗在 Windows 全屏 RDP 期间同样参与隐藏/恢复与持焦解除抑制（[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)），补充对应回归测试。
- **全库文档、ADR 与技能清单二次对齐 (`Docs, ADRs & Release Skill Alignment`)**：修正 [docs/security_best_practices_report.md](docs/security_best_practices_report.md) 偏移行号与端点位置；将 [ADR-032](docs/decisions/ADR-032-ipc-result-shape.md)、[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)、[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md) 与 [docs/performance/README.md](docs/performance/README.md) 中的已归档 `docs/plan/` 引用更新至 `docs/archive/`（并更正 [ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md) 皮肤示例 ID 与 [docs/plan/keyboard-activity-awareness-plan.md](docs/plan/keyboard-activity-awareness-plan.md) 冲突的 ADR 占位编号）；为 [ADR-012](docs/decisions/ADR-012-render-performance-optimization.md)、[ADR-013](docs/decisions/ADR-013-devtools-memory-optimization.md)、[ADR-016](docs/decisions/ADR-016-frontend-visual-redesign.md)、[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)、[ADR-024](docs/decisions/ADR-024-i18n-multilingual-support.md)、[ADR-025](docs/decisions/ADR-025-visible-update-progress-and-local-update-testing.md)、[ADR-034](docs/decisions/ADR-034-ui-performance-and-visual-upgrades.md)、[ADR-038](docs/decisions/ADR-038-weather-sync.md) 与 [ADR-040](docs/decisions/ADR-040-encrypted-skin-assets.md) 补齐当前实现演进注释；同步 [docs/structure.md](docs/structure.md) 至 `312d0c5`（补齐 `updateProgressWindow` 全屏 RDP 协同、`PetRenderer` 拖拽二次校验与点击抑制、目录树遗漏文件及 `settings.css` 相对颜色语法）并更新 [docs/plan/feature-ideas-plan.md](docs/plan/feature-ideas-plan.md)、[docs/archive/code-review-remediation-2026-12-plan.md](docs/archive/code-review-remediation-2026-12-plan.md) 与 `.agents/skills/release-and-packaging/SKILL.md` 的打包排除/交付物清单。本次只改文档与技能，不涉及代码行为。

### Removed

- **移除未被引用的天气刷新、超时与退避常量 (`Remove Unused Weather Config Constants`)**：`CONFIG.WEATHER_MIN_REFRESH_MINUTES`（30 分钟）、`CONFIG.WEATHER_TIMEOUT_MS`（4000ms）与 `CONFIG.WEATHER_BACKOFF_MS`（20 分钟）从未被生产代码使用，真实的请求超时（10 秒）、失败退避（10 分钟）与最短刷新间隔（30 分钟）由 `weatherSyncService.js` 的 `WEATHER_FETCH_TIMEOUT_MS`、`FALLBACK_TTL_MS` 与 `MIN_REFRESH_INTERVAL_MINUTES` 决定，保留它们会误导读者；现从 `src/data/config.js` 与 `test/config.test.js` 移除，并在 [ADR-038](docs/decisions/ADR-038-weather-sync.md) 追加修订说明实际生效的常量。
- **移除名不副实的安装包前置检查 (`Remove verify:installer`)**：`scripts/verify-installer.js` 只检查开发目录中 `package.json`、`main.js`、`preload.js`、`build/installer.nsh`、`scripts/afterPack.js` 五个文件是否存在，从不检查安装包，却在 `Release Preflight` 中以「Verify installer prerequisites」名义运行，给出虚假信心；这些文件缺失时 `electron-builder` 本身就会失败。现删除该脚本、`verify:installer` npm 脚本与预检步骤，同步 `README.md`、`docs/git-workflow.md`、`docs/structure.md`、`docs/cp-migration-guide.md` 与两份 `.agents/skills` 技能说明；真正的包内容检查仍由构建后的 `verify:package` 负责。
- **移除主窗口 `preload.js` 中 9 个子窗口专属死方法 (`Remove 9 Dead Sub-Window Methods From Main preload.js`)**：状态窗与番茄钟已使用各自专用最小 preload（`statusPreload.js`、`pomodoroPreload.js`），主进程亦通过 sender 鉴权拒绝主窗口调用这些子窗口接口；现从主窗口 `preload.js` 移除 `closeStatusWindow`、`resizeStatusWindow`、`onStatusWindowData`、`getPomodoroState`、`startPomodoro`、`stopPomodoro`、`closePomodoroWindow`、`setPomodoroAlwaysOnTop` 与 `onPomodoroState`（保留 `openPomodoroWindow` 与状态窗显隐、语言、自启等主窗口 API），同步更新 `test/preloadSubscriptions.test.js` 与 `docs/structure.md`（[ADR-014](docs/decisions/ADR-014-electron-security-hardening.md)、[ADR-037](docs/decisions/ADR-037-lightweight-pomodoro-companion.md)）。
- **清理 P3 死代码、门控调试天气入口并同步安全/结构文档 (`Clean Up P3 Dead Code, Gate debugTriggerWeather & Sync Security/Structure Docs`)**：移除 `ScreensaverController` 不可达的 `exiting` 状态分支（维持 `stopSession()` 同步释放中断租约）、`SkinService` 与 `SkinSelectorWindow` 未使用的 `skinSelectorSelectionInProgress` 状态导出、`src/app.js` 未使用的 `getWalkAreaForPoint` 及 `src/index.html` 多余加载的 `stat-bar.css`，以及换肤离屏预加载与天气粒子层免重建改动后不再被调用或读取的 `SpriteView._collectPetResources()`、`WeatherParticleLayer` 的 `isInteracting` 字段和测试里残留的 `setSkinSelectorSelectionInProgress` mock；将 `window.debugTriggerWeather` 迁入 `src/debug.js` 的 `debugToolsEnabled` 门控块内并复用 `window.__DEBUG_DIALOG`；`src/data/dialogues.js` 的中文兜底词条新增 `throwup`（岳七 2 句、沈九 3 句）与 `dream`（`lowAffection` / `highAffection` / `linked`），并将 `idle.yueqi` 第 2 句「今日天气不错。」改为「该去批阅公文了。」、`shareFood.yueqi` 第 3 句「清秋，尝尝这个灵果。」改为「清秋，尝尝这个。」，与 `src/data/i18n.js` 中文词条一致；同步更新 `docs/structure.md` 与 `docs/security_best_practices_report.md`（更新行号与 SBP-002 状态）。

### Security

- **本机 IDE / Agent 工作目录不再进入安装包 (`Local IDE & Agent Directories Excluded From Package`)**：electron-builder 不读取 `.gitignore`，本机 2026-11-18 的 macOS 构建 `app.asar` 中实际混入了 `.kiro/`（Kiro steering 规则）、`.skillopt-sleep/`（Agent 任务记录）、`.vscode/` 与 Playwright 输出 `test-results/`，而 `verify:package` 只检查 `.codex` / `.agents` / `.claude` 等少数目录，未能拦截；同时 `release-and-packaging` 技能声称该检查会拦截 `security-scans/` 与明文 WebP，实际并不检查。现 `package.json` 的 `build.files` 新增 `!.kiro/**`、`!.skillopt-sleep/**`、`!.vscode/**`、`!test-results/**`，`scripts/verify-package-contents.js` 的禁止路径补齐上述目录与 `security-scans`，并拒绝皮肤目录下的明文 WebP（`src/assets/<skin>/**/*.webp`，根目录书法水印 WebP 按设计明文打包，[ADR-040](docs/decisions/ADR-040-encrypted-skin-assets.md)）；补充 `test/packageContentsSecurity.test.js`，以 `electron-builder --mac --dir --arm64` 重新构建确认 `app.asar` 已不含这些目录且校验通过，并同步 `docs/structure.md` 与 `.agents/skills/release-and-packaging/SKILL.md`。
- **补齐环境变量、签名证书与本地临时目录的打包排除与校验 (`Exclude Local Env Files, Certificates & Temp Outputs From Package`)**：补齐 `.gitignore` 中其余未列入 `package.json` `build.files` 的本地敏感与临时项（`.env` / `.env.*`、代码签名证书与私钥 `*.pfx`/`*.p12`/`*.key`/`*.pem`/`*.cer`/`*.crt`/`*.der`、`dist-update-test/`、`output/` 与 `__pycache__/`），同步在 `scripts/verify-package-contents.js` 拦截上述路径及扩展名并修正校验报错/成功提示文案以涵盖非 Agent 禁止文件与皮肤明文 WebP，补充 `test/packageContentsSecurity.test.js` 覆盖（含 `src/data/keyboard.js` 等正常代码不被误伤的负向样本）并更新 `docs/structure.md` 与 `.agents/skills/release-and-packaging/SKILL.md`。
- **发布工作流权限收敛与推送脚本分支保护 (`Workflow Least-Privilege Permissions & Push Script Branch Guard`)**：将 `.github/workflows/build-installer.yml` 顶层默认权限收窄为 `contents: read` 并将 `contents: write` 仅授予所需作业，在 Windows/macOS 构建 checkout 关闭凭据持久化（`persist-credentials: false`）、补全 Windows `readme*.txt` 上传 `--repo` 参数、移除无效的自动源码归档删除步骤，并在 `build-installer.yml` 与 `release-preflight.yml` 中移除与 `npm test` 重复的 `npm run test:integration`；同步为 `push.sh` 与 `push.ps1` 补充 `main` 分支入口校验、严格锚定根目录 `CHANGELOG.md` 变更检测及 PowerShell 标准输入提交传递（`push.ps1` 先把 `$OutputEncoding` 设为无 BOM 的 UTF-8，避免 Windows PowerShell 5.1 把中文提交信息写成 `?`），更新工作流单测（`push.sh` 测试替换 `open`/`xdg-open`，不再在本机打开编辑器）、`docs/git-workflow.md` 与 release skill。
- **写入白名单收窄与安装包完整性防御加固 (`Save Allowlist Narrowing & Package Integrity Hardening`)**：将 `StorageIpc` 的 `save-data` 写入白名单收窄为仅 `petState`（新增 `ALLOWED_SAVE_STORE_KEYS`，`load-data` 读取范围不变，见 [ADR-014](docs/decisions/ADR-014-electron-security-hardening.md)）；`package.json` 的 `build.files` 补充排除深层皮肤目录 WebP/PNG、`*.log`、`claude.md` 与 `playwright.config.js` 并在 `verify-package-contents.js` 增加 `protected-assets/manifest.json` 正向存在性校验，同时在 `protect-assets.js` 增加 `VALID_ASSET_ID` 合法性与 `.dat` 输出文件名冲突校验，并清理 `build/installer.nsh` 中无效的顶层 `RequestExecutionLevel admin` 以保留单用户无提权安装，补充对应单元测试。

## [0.12.0] - 2026-11-16

### Added

- **统一设置窗口主进程窗口基座与聚合服务 (`Unified Settings Window Main Base & SettingsService`)**：新增沙盒化统一设置窗口 `SettingsWindow`（`520×456`、工作区边界夹紧、`180ms` `screen-saver` 置顶脉冲、关窗未落盘体型预览兜底刷盘，并纳入 `PetWindow` 子窗层级排序与连带关闭链）、最小权限语义化 `settingsPreload.js` 及聚合控制器 `SettingsService`（全 `settings-*` 通道绑定 `isSenderWindow(settingsWindow)` 鉴权与边界校验）；同时扩展 `PetScaleService.confirm(percent)` / `flushPreview()`、`AutoLaunchService.getAutoLaunchState()`、`BreakReminderController.updateBreakReminderSettings()`、`WeatherSyncController.setCityName()`、`LocaleService.changeLocale()` 与 `SkinService` 确认态通知，并由 `SkinSelectorWindow` 维护 `returnFocusToSettings` 标识隔离设置窗唤起与托盘唤起的焦点回传（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。
- **统一设置窗口三语界面与无障碍交互 (`Unified Settings Window UI/UX & Trilingual I18N`)**：新增 `src/settings.html`、`src/settings.css` 与 `src/settingsWindow.js` 并在 `src/data/i18n.js` 补全中/英/日三语设置词典；采用免滚动玉简卡片与内联当前城市徽章、单行 CSS Grid 等分分段键帽布局，实现顶部 3 标签页 Roving `tabindex` 键盘漫游、`role="switch"` 与非纯色分段控件、体型滑块 `input` 实时预览与 `change` 即时落盘、未设城市开启天气同步自动聚焦引导、子档位原生 `disabled` 联动、IME 组合态 `Esc` 守卫、严格 CSP 与零 `innerHTML` 安全渲染及减动效降级覆盖（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。

### Changed

- **已完成实施计划归档 (`Completed Plans Archived`)**：将已完成的 `docs/plan/audit-remediation-plan.md` 与 `docs/plan/windows-fullscreen-rdp-plan.md` 归档至 `docs/archive/`。
- **皮肤服务无效素材根目录配置清理 (`SkinService Ineffective appRoot Cleanup`)**：移除 `SkinService.js` 中三处向受保护素材加载器传入的 `appRoot: __dirname`（`src/main/services/protected-assets` 并不存在，加载器本就会回退到仓库根目录、`resourcesPath` 与 `appPath` 下的 `protected-assets`），不改变开发与打包环境的素材查找结果；加载器中 `manifestNotFound` 负缓存按既有测试约定保持到显式清理，不做修改（[审核复核 L4](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **更新进度窗口检查中动画改用 transform (`Update Progress Sweep Animation Uses Transform`)**：`update-progress.css` 的 `@keyframes sweep` 原先逐帧修改 `left` 触发布局，改为 `transform: translateX()`（百分比按检查中 38% 的填充宽度换算为约 -105% / 79% / 263%，对应原来相对进度条的 -40% / 30% / 100%），并为 `.checking .fill` 显式设置 `left: 0`；补充样式回归测试（[审核复核 L10](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **死代码清理：宠物朝向缓存与选肤窗口未使用的 sender 校验 (`Dead Code Cleanup: Rendered Direction Cache & Unused Skin Selector Sender Check`)**：删除 `PetRenderer.update()` 中只更新 `_renderedDirection` 缓存字段、不产生任何效果的判断块及其初始化；删除 `SkinSelectorWindow.js` 中既无调用方也未导出的 `isValidSkinSelectorSender`，选肤窗口的 sender 校验仍由 `SkinService.isSkinSelectorRequest` 承担；无行为变化（[审核复核 L15–L16](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **未使用的托盘模板图标不再进入安装包 (`Unused Tray Template Icons Excluded From Package`)**：托盘图标由 `TrayManager.createTrayIconBuffer` 在代码中生成，运行时从不读取 `src/assets/iconTemplate.png` 与 `iconTemplate@2x.png`，但它们仍被打进 `app.asar`；`package.json` 的 `build.files` 新增 `!src/assets/iconTemplate*.png`，源文件保留在仓库中（颜色配置测试与 CP 同步白名单仍引用）；已在 macOS 上实际打包确认 `app.asar` 不再包含它们（[审核复核 L17](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **调试控制台辅助函数改由主进程开关启用 (`Debug Console Helpers Gated By Main-Process Flag`)**：`src/debug.js` 原先只靠页面路径是否包含 `/app.asar/` 判断是否启用控制台辅助函数；现在 `PetWindow` 仅在未打包运行时通过 `additionalArguments` 下发 `--deskpet-debug-tools`，`preload.js` 据此暴露 `electronAPI.debugToolsEnabled`，`debug.js` 以它为准，不再依赖路径约定（`asar: false` 等非常规打包也不会误启用）；`app.js` 挂载的 `window.__DEBUG_*` 数据对象保持不变，因为打包版性能基线（`tools/performance`）依赖它们；已在 macOS 开发模式与 `electron-builder --dir` 打包版实机验证（[审核复核 L18](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **Windows Release Preflight 接入集成测试 (`Windows Release Preflight Runs Integration Tests`)**：在 Windows 本机验证 `npm run test:integration`（19 个用例通过）后，在 `.github/workflows/release-preflight.yml` 的 Windows `preflight` 作业中新增 `npm run test:integration` 步骤，使两端预检检查对齐，并同步更新 `test/releasePreflightWorkflow.test.js`、`docs/git-workflow.md` 与发布技能说明；完整 CI 实跑仍待在 GitHub Actions 触发观察（[审核复核 M6](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **托盘菜单精简与设置入口收敛 (`Streamlined Tray Menu & Unified Settings Entry`)**：将调整大小、界面感知、天气同步及城市设置、久坐提醒及提醒间隔、高甜屏保及触发等待、界面语言与开机自动启动 7 项配置从系统托盘菜单迁入统一设置窗口，在 `TrayManager.js` 仅保留实时控制、状态面板、专注窗口、选肤入口、`⚙️ 设置…`、更新与生命周期项；并迁移受影响的单测与集成测试套件至 `SettingsWindow` / `SettingsService` 契约（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。

### Fixed

- **macOS 待批准自启动意图保留 (`macOS Pending Approval Auto-Launch Intent Preservation`)**：修复 `AutoLaunchService.setAutoLaunchPreference(true)` 在 macOS 返回 `status: 'requires-approval'` 时误走失败回滚分支、保留旧存储偏好 `false` 却未撤销系统注册的问题；显式识别 `requires-approval` 待批准状态并持久化用户开启偏好（`autoLaunch: true`、`pendingApproval: true`），同时保持运行期 `isAutoLaunchEnabled()` 为 `false` 直至用户在系统设置中批准，避免批准后下次启动 `syncAutoLaunchPreference()` 按 `false` 撤销注册；补充完整生命周期回归测试。
- **更新检查 SemVer 构建元数据剥离 (`SemVer Build Metadata Stripping in Update Check`)**：修复 `updateManager.js` 中 `parseSemver` 未先剥离 `+build` 构建元数据导致 `0.11.3-beta.2+build.1` 被误判为比 `0.11.3-beta.10` 更新、以及 `0.11.3` 被误判为比 `0.11.3+build.1` 更新的问题；严格遵循 SemVer 2.0.0 第 10 条规范在比较前忽略 `+` 及其后构建元数据，并补充对应回归测试。
- **启动阶段已保存皮肤被写回默认值修复 (`Saved Skin Overwritten By Early Save-Data`)**：修复主进程 `confirmedSkinId` 启动时固定为 `default`、渲染进程在 `applySkinById` 之前因离线结算触发 `save-data` 时，`StorageIpc` 用 `default` 覆盖已保存 `petState.skinId` 并落盘，导致此时崩溃或被强制结束会永久丢失所选皮肤的问题；`SkinService` 新增 `restoreConfirmedSkinFromStore()`，在 `AppLifecycle.initCoreServices()` 于 store 就绪后立即用可用皮肤列表校验并同步已保存皮肤（校验失败保持 `default`），补充启动首次 `save-data` 回归测试（[审核复核 H1](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **拖拽结束后下一次点击穿透到下层应用修复 (`Click-Through After Drag End`)**：修复 `PetRenderer` 在拖拽结束（`mouseup` 延迟 100ms、watchdog 超时、窗口 `blur`）时无条件恢复鼠标穿透，而松手时指针仍停在宠物上、`mouseenter` 不会再次触发，导致紧接着的单击或右键落到宠物下方应用的问题；恢复前新增指针是否仍在宠物上（`:hover`）与右键菜单是否打开的判断，任一成立则保持可交互并交给 `mouseleave` 恢复穿透；补充 fake-DOM 回归测试（[ADR-004](docs/decisions/ADR-004-drag-implementation.md)、[审核复核 H2](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **首个屏幕信息事件丢失修复 (`Early Screen-Info Event Loss`)**：修复主进程在 `did-finish-load` 时发送的首个 `screen-info` 可能早于渲染进程订阅（`onScreenInfo` 原先在 `await getLocale()` 之后才注册，preload 不缓冲事件）而丢失，导致 `StageGeometry` 一直使用 `window.innerWidth/innerHeight`、缺少 `walkAreas` 与任务栏平台，直到显示器配置变化才恢复的问题；`src/app.js` 改为在第一个 `await` 之前订阅并缓存最新值，待 `StageGeometry` 与 `MovementSystem` 就绪后回放一次；`onSaveBeforeQuit` 保持原位，避免状态未加载时保存默认值覆盖存档；新增 `test/screenInfoRendererSubscription.test.js`（[审核复核 M1](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **更新包完整性校验失败无提示修复 (`Update Integrity Check Failure Feedback`)**：修复下载的更新包未通过 SHA-512 校验时只静默设置 `integrity-check-failed` 并关闭进度窗口，用户看到下载完成后什么都没发生、日志里也没有记录的问题；校验失败现在写入更新日志，并弹出新增的多语言 `updateErrIntegrity` 错误对话框（中/英/日），同时 `verifyDownloadedPackageIntegrity` 的文件读取异常不再被吞掉而是记录到日志；仍然拒绝安装且不调用 `quitAndInstall`（[ADR-025](docs/decisions/ADR-025-visible-update-progress-and-local-update-testing.md)、[审核复核 M2](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **macOS 手动更新弹窗版本标签多语言修复 (`macOS Manual Update Dialog Version Labels i18n`)**：修复 `updateManager.js` 中 macOS 手动更新弹窗的「当前版本 / 最新版本」两行硬编码中文，英文和日文用户也会看到中文标签的问题；新增带 `{version}` 占位符的 `updateMacManualCurrentVersion` 与 `updateMacManualLatestVersion` 文案（中/英/日），弹窗标题、正文、按钮与版本行现在全部走 i18n（[审核复核 M8](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **更新进度窗口加载期进度回退与引用误清空修复 (`Update Progress Window Payload Race & Stale Reference`)**：修复 `UpdateProgressWindow` 在页面加载期间发出的进度消息因监听器未注册而丢失、加载完成后又被窗口创建时的初始载荷覆盖，导致进度条短暂回退到「检查中」或 0% 的问题；现在始终记录最新载荷并在 `did-finish-load` 时补发；同时修复 `close()` 立即清空引用后，旧窗口迟到的 `closed` 事件会把新窗口引用一并置空的问题，`closed` 回调仅清理仍指向自己的引用；新增 `test/updateProgressWindow.behavior.test.js`（[审核复核 M3](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **主窗口关闭时子窗口残留修复 (`Orphan Sub-Windows After Main Window Closed`)**：修复 `PetWindow` 的 `closed` 回调关闭了状态、番茄钟、城市设置和换肤窗口，却遗漏没有 `parent` 的体型调节窗口与更新进度窗口，导致不退出应用而关闭主窗口时这两个窗口残留、`window-all-closed` 不触发的问题；体型调节窗口通过自身 `close` 监听器回滚未确认的预览；补充对应回归测试（[审核复核 M4](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **互动覆盖层渐隐期间重复 ID 修复 (`Duplicate Interaction Overlay ID During Fade-Out`)**：修复 `PetRenderer.hideOverlay` 渐隐的 400ms 内旧 `#interaction-overlay` 仍保留 `id`，此时若再次显示覆盖层会出现两个同 ID 节点，`getElementById` 一直返回即将被移除的旧节点，导致 `updateOverlay` 改的是旧节点尺寸、再次 `hideOverlay` 拿到旧节点而新覆盖层残留在屏幕上、天气层读取的透明度也来自旧节点的问题；现在渐隐开始前先释放旧节点的 `id`，保留原有渐隐动画；补充渐隐期间切换覆盖层的回归测试（[审核复核 M5](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **Windows 发布构建 draft release 创建竞态兜底 (`Windows Draft Release Creation Race Fallback`)**：`build-installer.yml` 的 Windows 与 macOS 作业在 tag push 时并行运行，都会尝试创建同一个 draft release，macOS 已用 `|| gh release view` 兜底而 Windows 没有，导致两端行为不一致且日志里出现误导性错误；Windows 上传步骤现在在 `gh release create` 失败后再执行一次 `gh release view`，两者都失败才抛错；新增 `test/buildInstallerWorkflow.test.js` 静态断言，实际 pwsh 行为待在 Windows runner 上观察确认（[审核复核 M7](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **番茄钟专注进出时对已销毁主窗口发送消息修复 (`Pomodoro Focus Toggle-Pause Destroyed Window Guard`)**：修复 `PetVisibilityService.enterPomodoroPetFocus` 与 `restorePomodoroPetFocus` 向主窗口发送 `toggle-pause` 前只判断引用是否存在、没有检查 `isDestroyed()`，主窗口 `closed` 到引用置空之间的极短窗口内可能抛出 `Object has been destroyed` 的问题，与同文件其余发送点的写法保持一致；补充回归测试（[审核复核 L1](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **皮肤确认被取消或取代时错误码修正 (`Skin Confirm Stale Request Error Code`)**：修复 `confirm-skin` 在等待皮肤加载期间预览被新选择取代（`SUPERSEDED`）或被取消（`CANCELLED`）时返回 `LOAD_FAILED`，与同一处理器后续检查返回的 `STALE_REQUEST` 语义不一致的问题；现在这两种情况统一返回 `STALE_REQUEST`，真正的加载失败与超时仍为 `LOAD_FAILED`；补充取消与取代场景的错误码断言（[审核复核 L2](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **托盘久坐提醒设置保留空闲重置时长 (`Tray Break Reminder Preserves idleResetMinutes`)**：修复托盘菜单切换久坐提醒开关与间隔时，每次都用硬编码 `idleResetMinutes: 5` 覆盖服务当前值并写入存档的问题；`TrayManager` 现在以服务当前设置为基础，只改写开关与间隔，其余字段沿用原值；补充托盘回归测试（[审核复核 L5](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **久坐提醒关闭后延后重试与时钟回拨边界修复 (`Break Reminder Defer Timer & Clock Rollback Guards`)**：修复 `breakReminderService.updateSettings` 在提醒被关闭时不清理等待重试的 `deferTimer`、`reminderPending` 要等 60 秒后的回调才复位的问题，关闭时现在立即取消并复位；同时给采样间隔 `rawElapsed` 增加 `Math.max(0, …)`，系统时钟回拨时按 0 累计而不是扣减已累计的活跃时长；补充对应回归测试（[ADR-031](docs/decisions/ADR-031-break-reminder.md)、[审核复核 L6](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **天气同步服务数值校验与响应体积上限加固 (`Weather Sync Finite Coordinates & Response Size Cap`)**：`weatherSyncService.js` 的存档经纬度改用 `Number.isFinite` 校验，不再放行 `Infinity`；删除内容为空的 `schemaVersion` 分支；Electron net 与 HTTPS 回退两条请求路径新增 `MAX_RESPONSE_BYTES`（256 KiB）响应体积上限，超限即中止请求并拒绝；HTTPS 回退路径补上 `res.on('error')`，流错误不再悬挂 Promise；`docs/security_best_practices_report.md` 中 SBP-004 标记为已解决（[审核复核 L7](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **番茄钟提示框字体可读性修复 (`Pomodoro Tooltip Body Font`)**：修复 `pomodoro.css` 中提示框 `.pomodoro-tooltip` 在 11px 小字号下使用书法体 `--font-display`，低 DPI 屏上笔画粘连、可读性差的问题，改用正文字体 `--font-body`；新增 `test/subWindowCssRegression.test.js` 约束字体与变量来源（[审核复核 L9](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **受保护素材重新生成时清理残留密文 (`Protected Assets Stale .dat Cleanup`)**：修复 `scripts/protect-assets.js` 重新加密时不清理上一轮遗留的 `.dat` 文件，源皮肤素材被删除或改名后，孤儿密文虽不在 manifest 中、运行时不会加载，却仍会被打进安装包的问题；生成完 manifest 后现在会删除输出目录中不在 manifest 里的 `.dat`，其它文件不受影响；补充回归测试（[审核复核 L11](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **推送脚本失败退出码修复 (`Push Script Failure Exit Codes`)**：修复 `push.sh` 在 `git commit` 失败时 `exit $?` 实际返回 `echo` 的状态（0）、以及推送失败后脚本仍以 0 退出，导致外层工具无法发现失败的问题，两种失败现在都以非零退出；`push.ps1` 同样补上推送失败的 `exit 1`；新增在临时 Git 仓库里实际运行 `push.sh` 的回归测试（[审核复核 L12](docs/archive/code-review-audit-verification-2026-11-13.md)、[docs/git-workflow.md](docs/git-workflow.md)）。
- **ADR 格式检查退出码与脚本入口修复 (`ADR Check Exit Code & npm Script`)**：修复 `scripts/check_adrs.js` 发现 ADR 缺少必需章节时仍以退出码 0 结束的问题，现在返回 1；新增 `npm run check:adrs`；补齐 `ADR-049` 缺失的 `Alternatives Considered` 章节（内容取自其已有的 Context 与 Decision 理由）；`test/check_adrs.test.js` 新增对全部 ADR 的检查与 CLI 退出码测试，`npm test` 会拦截今后的格式缺失（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)、[审核复核 L13](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **文档失效链接修复 (`Dead Documentation Links After Archiving`)**：修复 `docs/structure.md`、`docs/decisions/ADR-031-break-reminder.md` 与 `CHANGELOG.md` 中指向已归档到 `docs/archive/` 的 2026-10-06 代码审查复核报告（以及同批归档的审查报告、复核修复计划）的失效链接；新增 `test/docLinks.test.js` 检查 `docs/` 下维护中文档的相对链接（[审核复核 L14](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **拖拽租约到期后窗口重新穿透修复 (`Drag Lease Expiry Re-Enables Click-Through`)**：修复拖拽结束后指针仍停在宠物上时，`restoreMousePassthroughIfIdle()` 只返回、没有取消 `mousedown`/`mousemove` 下发的 `leaseMs: 1000` 主进程租约，约 1 秒后窗口仍被改回点击穿透、期间的单击落到下层应用的问题；`:hover` 分支现在额外发送不带 `leaseMs` 的 `setIgnoreMouseEvents(false)` 取消租约，菜单已打开时不发送以免取消 `ContextMenu` 自己的租约；同时 `mouseleave` 的菜单判断改用 `isContextMenuOpen()`，菜单元素不存在时不再被误判为已打开；补充渲染进程与主进程（`petWindow.test.js` 租约取消/到期）测试（[ADR-004](docs/decisions/ADR-004-drag-implementation.md)、[ADR-002](docs/decisions/ADR-002-mouse-clickthrough-strategy.md)）。
- **macOS 预检作业与版本同步作业的顺序修复 (`macOS Preflight Waits For sync-version`)**：修复 `release-preflight.yml` 的 `preflight-mac` 缺少 `needs: sync-version`、对应 `if` 条件与 `workflow_dispatch` 时的 checkout `ref`，手动触发时与 `sync-version` 并行并在旧提交上校验、`sync-version` 失败后仍继续运行的问题；配置与 Windows 预检作业对齐，`releasePreflightWorkflow.test.js` 增加对称断言（[审核复核 M6](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **同步预检不再因 main 专属工作文档冲突中断 (`Main-Only Working Docs Dropped From CP Sync`)**：修复 `docs/plan/audit-verification-remediation-plan.md` 在目标分支不存在，而同时修改它的 workflow 提交被整体跳过后，后续提交在 `cp/crowley-aziraphale` 上因该文件上下文不匹配而冲突、中断 `--verify` 预检的问题；`sync-to-cp.js` 新增 `MAIN_ONLY_WORKING_DOC_FILES`，与同步基建文件一样在 cherry-pick 时丢弃，只改动它们的提交判定为不适用；`syncToCp.test.js` 补启发式与 cherry-pick 隔离测试（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **同步预检不再因文档冲突阻塞代码同步 (`Doc Conflicts Do Not Block CP Code Sync`)**：修复 `docs/git-workflow.md` 等在两个分支上有意分叉的文档，在 `cp/crowley-aziraphale` 上与提交的改动冲突时，整个批次被回滚并中断 `--verify` 预检的问题；`sync-to-cp.js` 现在对 `docs/**/*.md` 的冲突保留目标分支版本、代码部分照常同步，并在报告说明中列出被跳过的文档，非文档文件的冲突仍然阻塞；`syncToCp.test.js` 补集成测试（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **Windows 混合 DPI 前台窗口坐标口径统一 (`Unified Windows Mixed-DPI Foreground Window Coordinates`)**：在 Windows 11 150% 主屏与 100% 副屏混合 DPI 环境下实测确认，原 `activeWindowProvider.js` 常驻 `powershell.exe` 处于 `DPI_AWARENESS_UNAWARE`，导致主屏 `GetWindowRect` 返回系统虚拟化坐标（使 `PresentationGuard` 二次缩放）而副屏返回物理偏移坐标（使窗口顶部行走平台错失副屏范围）；现于采样脚本中启用 `SetThreadDpiAwarenessContext(PER_MONITOR_AWARE_V2)` 统一输出真实物理像素，由 `WindowAwarenessService` / `activeWindowAwareness` 在主进程采样时仅执行一次 `screen.screenToDipRect(null, rect)` 转为 Electron DIP 供渲染进程平台与 `PresentationGuard` 共享，并移除 `PresentationGuard`、`AppLifecycle` 与 `BreakReminderController` 中的重复转换；更新 `activeWindowProvider`、`activeWindowAwareness`、`windowAwarenessService`、`presentationGuard` 与 `presentationGuardWiring` 回归测试并完成混合 DPI 实机验证（[ADR-030](docs/decisions/ADR-030-window-awareness.md)、[审核复核 H3](docs/archive/code-review-audit-verification-2026-11-13.md)）。
- **WindowAwarenessService 采样转换测试补充平台 Mock (`WindowAwarenessService DIP Test Platform Mock`)**：修复 `test/windowAwarenessService.test.js` 中 `WindowAwarenessService converts raw bounds to DIP once for both PresentationGuard and surface platform` 用例未将 `process.platform` 模拟为 `'win32'`（并在 `finally` 中恢复）的问题；由于 `WindowAwarenessService.setWindowAwarenessEnabled()` 仅在 Windows/macOS 上生效，缺少平台 mock 会导致该用例在 GitHub Actions Linux (`ubuntu-latest`) 环境中提前返回、`screenToDipRect` 调用次数为 `0` 而中断 `cp/crowley-aziraphale` 自动同步。
- **CP 同步流水线纯锁文件冲突自动重生成 (`Auto-Regenerate Sole package-lock.json Conflict in CP Sync`)**：修复 `main` 与 `cp/crowley-aziraphale` 传递依赖锁版本分叉时（如 Dependabot `#16` `@electron/asar` 4.3.2 更新），`package.json` 合并无冲突但 `package-lock.json` 冲突导致整个自动同步队列（连带 `#15`、`#14`）卡死的问题；`scripts/sync-to-cp.js` 现在当提交修改了 `package.json` 且仅 `package-lock.json` 存在非文档冲突时，先还原目标分支既有锁文件基线与好兆头包身份，执行 `npm install --package-lock-only --ignore-scripts` 就地更新锁文件后交由 `npm ci` 与 `npm test` 门禁验证；未改动 `package.json` 的纯锁文件冲突或伴随其他文件冲突仍保持阻断回滚，补充对应回归测试（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **统一设置窗口文档与三语 readme 与实现对齐 (`Unified Settings Docs Alignment`)**：修正 [ADR-050](docs/decisions/ADR-050-unified-settings-window.md) 与三语 readme 中把「界面感知」开关写在「陪伴」页的错误（实际位于「外观与交互」页）、readme 中与界面真实文案不符的标签页名称（中文「外观与交互 / 陪伴与守护 / 系统偏好」、日文「外観・動作 / 見守り・天気 / システム」）、ADR-050 与 `docs/structure.md` 中 `settingsAPI` 的错误命名（实际经 `window.electronAPI` 暴露）以及城市按钮文案“保存”（实际为“确认”）。
- **统一设置窗口点击错误兜底、串行提交与滑块拖动保护 (`Settings Renderer Error Handling, Serialized Updates & Slider Drag Guard`)**：`src/settingsWindow.js` 的开关、分段按钮、体型提交与复位、开机自启统一经 `runSetting` 按控件串行执行（连点按点击顺序依次生效且不丢操作，开关状态在执行时才读取），IPC 抛错或失败且无快照时回读主进程快照并输出日志，不再产生未处理的 Promise 拒绝，`scale-reset` 失败时回滚乐观显示的 `100%`；体型滑块拖动期间忽略 `settings-updated` / 响应快照回写，标记由 `pointerdown` 置位并在 `pointerup` / `pointercancel` / `blur` / `change` 清除，避免拖走再拖回原值时浏览器不触发 `change` 而卡死；补充对应 fake-DOM 回归测试（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。
- **设置更新推送合并、快照去冗余与设置窗 QA 入口 (`Settings Update Coalescing, Snapshot De-duplication & Settings QA Hook`)**：`SettingsService.notifySettingsUpdated()` 经 `queueMicrotask` 将同一 tick 内由 `store.onDidChange`、服务回调与 IPC handler 多处触发的 `settings-updated` 合并为推送一次最新快照；移除快照顶层重复的 `windowAwarenessSupported` / `autoLaunchPendingApproval`，统一读取 `windowAwareness.supported` / `autoLaunch.pendingApproval`；在 `AppLifecycle.js` 新增 `app.openSettingsForQA(initialTab?)`，与 `app.openSkinSelectorForQA` 并列供 E2E 绕过托盘直接唤起设置窗，不新增 renderer IPC 绕过（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。
- **统一设置窗口城市失败焦点恢复、自启提示清理、无障碍与 E2E 覆盖补齐 (`Settings City Error Focus, Auto-Launch Status Cleanup, A11y & E2E Coverage`)**：修复 `src/settingsWindow.js` 中 `handleCityConfirm` 在 `cityInputEl` 仍处于 `disabled` 时早于 `finally` 解除禁用调用 `focus()` 导致城市解析失败或抛错后输入框焦点丢失的问题；将开机自启开关状态清理迁入 `runSetting` 串行任务并在成功非待批准路径显式清错，避免连点先败后成时残留错误提示；移除 `src/settings.html` `<main>` 上的冗余 `aria-live="polite"` 并为 `#auto-launch-switch` 补齐 `aria-describedby="auto-launch-hint"`；同步修正 `readme_zh.txt` / `readme_en.txt`、`docs/structure.md`、`CHANGELOG.md` 顺序与过期说明及注释/测试清理，并补充 `settingsWindowRenderer.behavior.test.js`、`settingsWindow.test.js`、`test/e2e/ipcIsolation.spec.js` 与 `test/e2e/settingsWindow.spec.js` 回归与实机 E2E 覆盖（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。

### Removed

- **历史性能复测清单与本地原始采样 JSON 清理 (`Legacy Performance Retest Checklist & Raw JSON Cleanup`)**：移除已归档的 `docs/performance/task3-retest-checklist.md`（及本机留存的未追踪 `docs/performance/raw/`、`docs/performance/task3-post-optimization.json` 原始采样数据），`docs/performance/` 仅保留采样指南 `README.md` 与 `2026-07-23-windows-baseline.md` 基线报告。
- **下线废弃独立城市与体型子窗口及残留死通道 (`Remove Deprecated CitySettingWindow, PetScaleWindow & Dead Preload APIs`)**：移除 `CitySettingWindow`、`PetScaleWindow` 及其对应的 10 个窗口/preload/前端文件、不再使用的 `get-city-settings` / `set-city-name` / `close-city-setting-window` / `pet-scale-*` 独立窗 IPC，以及主窗口 `preload.js` 中未曾使用的 3 个旧城市设置死方法（`getCitySettings`、`setCityName`、`closeCitySettingWindow`）；保留主窗口 `get-pet-scale` / `pet-scale-changed` 兼容契约。
- **托盘精简后的无调用方方法与孤立词条清理 (`Orphaned Tray-Era APIs & i18n Keys Cleanup`)**：移除生产代码已无调用方的 `WeatherSyncController.getCitySettings`、`PetScaleService.hasPendingPreview` / `cancel`、`SkinSelectorWindow.setReturnFocusToSettings` / `getReturnFocusToSettings`、`BreakReminderController.setBreakReminderEnabled` / `setBreakReminderIntervalMinutes`、`LocaleService.setCurrentLocale`；删除 `src/data/i18n.js` 三语中的 24 个孤立词条（`trayPetScale`、`petScaleTitle` / `Current` / `Confirm` / `Cancel`、`trayLanguage`、`trayAutoLaunch*`、`trayWindowAwareness*`、`trayBreakReminder*`、`trayScreensaver*`、`trayWeatherSync*`、`citySettingTitle`、`langZh` / `langEn` / `langJa`），其中顺带去除了旧英文词条 `Disable Sweat Screensaver` 的拼写错误；同步调整 `i18n.test.js`、`citySettingI18n.test.js` 及相关服务单测，保留仍被设置页使用的 `citySettingConfirm` 等城市词条（[ADR-050](docs/decisions/ADR-050-unified-settings-window.md)）。

### Security

- **Release Preflight 工作流令牌权限收紧 (`Release Preflight Least-Privilege Token`)**：将 `.github/workflows/release-preflight.yml` 顶层权限由 `contents: write` 降为 `contents: read`，避免同仓库分支的 `pull_request` 在执行 `npm ci`、`npm test` 与构建脚本时持有可写令牌；原先在 Windows 预检作业内的版本号同步与 `git push` 拆为仅 `workflow_dispatch` 触发的 `sync-version` 作业（唯一声明 `contents: write`），Windows 预检作业改为 `needs: sync-version` 并在手动触发时检出分支最新提交后再次确认版本一致；macOS 预检作业新增 `npm run test:integration`；新增 `test/releasePreflightWorkflow.test.js` 静态断言权限边界（[审核复核 M6](docs/archive/code-review-audit-verification-2026-11-13.md)、[docs/git-workflow.md](docs/git-workflow.md)）。
- **本地未跟踪备份目录不再进入安装包 (`Local backups/ Excluded From Package`)**：electron-builder 不读取 `.gitignore`，本机打包时被忽略的 `backups/`（含明文 `.webp` 皮肤备份）会进入 `app.asar`；`package.json` 的 `build.files` 新增 `!backups/**`，`scripts/verify-package-contents.js` 的禁止路径新增 `backups`，打包后检查会拦截；补充 `packageContentsSecurity` 测试（[审核复核 L17](docs/archive/code-review-audit-verification-2026-11-13.md)）。

## [0.11.3] - 2026-11-11

### Added

- **推送脚本集成好兆头分支同步预检守卫 (`Push Scripts Good Omens Sync Preflight`)**：在 `./push.sh` 与 `push.ps1` 中集成自动同步前置检查，于 `main` 分支提交后、推送到远端前自动执行 `npm run sync:cp` 进行干跑校验；若改动在目标分支存在代码冲突或测试失败，自动执行 `git reset HEAD~1` 回退本地提交并提供 `[skip-cp]` 规避指引，支持通过 `SKIP_SYNC_CHECK=1` 紧急放行，从源头杜绝破坏性提交推向远端触发 Action 报错（详见 [ADR-049](./docs/decisions/ADR-049-main-to-cp-auto-sync.md) 与 [docs/git-workflow.md](./docs/git-workflow.md)）。
- **Dependabot 依赖项自动化检测配置 (`Dependabot npm Updates`)**：新增 `.github/dependabot.yml`，配置每周一定时检测项目根目录 npm 依赖更新并开启 Pull Request（上限 10 个未合 PR），并将 `playwright` 与 `@playwright/*` 纳入同一更新分组（`groups.playwright`）以防版本范围漂移；保持默认的人工审查机制，不配置任何自动通过或自动合并，联动现有 CI 流水线运行单元测试与安全审计，确保依赖变更完全由人工把关与决定合并。
- **领域词汇表建立 (`Domain Glossary`)**：新增 [docs/GLOSSARY.md](./docs/GLOSSARY.md)，系统化审查并沉淀了 DeskPet 的核心领域模型。包含角色与实体、修仙养成与状态、养成互动与行为、双人情景与互动、空间感知与桌面物理、专注与伴工情境、时空感知与天候、换装与资产表现共 8 大核心聚类的权威术语定义与防混淆规范（`_Avoid_` 规则），为后续功能演进与跨角色迁移建立无二义性的领域通用语言（Ubiquitous Language）。
- **专属技能：皮肤素材流水线 (`skin-asset-pipeline`)**：在 `.agents/skills/skin-asset-pipeline/` 中沉淀项目专有的皮肤素材与图片处理技能，规范化 PNG 原图至 256x256 WebP 的裁剪归一化、Alpha 通道保护、脚部基准对齐、资源加密与多语言同步 SOP；升级 `scripts/convert_images.js` 与 `tools/run_trim.py` 支持指定目标皮肤目录参数，并补充对应自动化验证测试。
- **专属技能：跨平台发布打包与签名合规流水线 (`release-and-packaging`)**：在 `.agents/skills/release-and-packaging/` 中沉淀发布打包技能，系统固化本地环境校验（`verify:installer`）、受保护皮肤预加密（`protect:assets`）、本地快速冒烟打包、ASAR 解包安全审计（`verify:package`）、macOS `DeskPet` ASCII 执行名规范化与 ad-hoc 签名、Windows 签名核验（`verify:signatures`）及云端 GitHub Actions（`release-preflight` 与 `build-installer`）的完整协同 SOP 与排错指南；补充自动化测试套件。
- **子窗口面板动画减动效覆盖 (`Prefers-Reduced-Motion Coverage`)**：为城市设置（`city-setting.css`）、体型调节（`pet-scale.css`）、番茄钟（`pomodoro.css`）与状态面板（`status.css`）补齐 `@media (prefers-reduced-motion: reduce)` 无障碍降级规则，关闭面板入场弹跳与搜索脉冲动效；严格保留宠物常驻动画与一次性互动特效（详见 [ADR-048](./docs/decisions/ADR-048-modern-web-standards-adoption.md)），新增 `test/reducedMotionCss.test.js` 自动化测试。
- **对话气泡视口边缘感知与向下翻转 (`Dialog Bubble Viewport Edge Flipping`)**：在 `DialogBubble.js` 与 `dialog-bubble.css` 中增加顶部碰撞检测与 `.dialog-bubble--flipped` 样式。当宠物靠近屏幕上边缘或工作区顶端时，气泡自动向下翻转展示并将水墨小尾巴（`::after`）从底侧反转至顶侧；双宠互动重叠避让算法（`avoidPersonalBubbleOverlap`）支持朝下气泡的向下偏移堆叠，并在常规气泡向上抬升会越过顶部安全边界时自动转为向下翻转，彻底根除顶部台词被裁剪的问题；补齐减动效（`prefers-reduced-motion`）与 `@starting-style` 状态。
- **主分支向好兆头分支自动评估与同步流水线 (`Main-to-CP Auto-Sync Workflow`)**：新增 `.github/workflows/sync-to-cp.yml`、`scripts/sync-to-cp.js` 与 `npm run sync:cp`（默认 dry-run）。`main` 有新推送时，在隔离的临时 `git worktree` 中以启发式规则 + GitHub Models（临时 `GITHUB_TOKEN`，仅 AI 否决、不覆盖启发式拒绝）评估提交，自动拦截皮肤目录、专属台词与 workflow 文件改动，智能合并 `CHANGELOG.md` `## [Unreleased]` 条目、还原好兆头 `package.json` 身份字段，通过 `npm test` 门禁后推送至 `cp/crowley-aziraphale`；checkout 使用 `persist-credentials: false`，子进程不可读取 Token。改写 / 删除已有日志 bullet 的提交不同步 CHANGELOG（避免重复），积压按从旧到新取前 50 条，Windows 本地 `--push` 兼容 `npm.cmd`。详见 [ADR-049](./docs/decisions/ADR-049-main-to-cp-auto-sync.md) 与 [docs/git-workflow.md](./docs/git-workflow.md)，附 `test/syncToCp.test.js`。

### Changed

- **macOS 窗口感知与打扰守卫采样节拍减负 (`macOS Window Awareness pmset Sampling Throttle`)**：由于 macOS 不支持窗口边缘行走物理交互、仅将防休眠断言用于放映与屏保防打扰，在 `WindowAwarenessService.js` 中将 macOS 采样间隔由 2 秒放宽至 30 秒（子进程创建削减 93%），并在 `PresentationGuard.js` 中适配 60 秒有效缓存窗口，显著降低 MacBook 上高频反复拉起 `pmset` 子进程带来的 CPU 与电量损耗（代价是全屏检测最坏增加约 30 秒延迟）；补充相关单元测试。
- **macOS 会议检测 UDP 探测并行化 (`macOS Meeting Detection UDP Endpoint Probing Parallelization`)**：在 `meetingDetector.js` 的 `collectMacProcessInfo` 中将基于 `lsof` 的多 PID UDP 状态探测由 `for...of` 串行等待重构为 `Promise.all` 并行采集，将单个会议应用拥有多个子进程时的网络端点检测耗时从线性累加（$O(\sum t)$）优化至并发上限（$O(\max t)$），避免因冷启动或超时拖慢 5 秒轮询节拍导致桌宠延迟退避隐藏；补充多 PID 并行探测与进程顺序保持回归测试（[ADR-035](./docs/decisions/ADR-035-meeting-auto-hide.md)）。
- **核心运行时与依赖大版本基线升级 (`Runtime & Dependency Major Upgrades: Electron 45, electron-store 12 & asar 4`)**：
  - **核心引擎升级**：Electron 由 42.2.0 升级至 45.2.1（内置 Chromium 基线由 148 提升至 156），开发依赖 `@electron/asar` 由 3.4.1 升级至 4.3.1，`glob` 由 13.0.6 升级至 14.0.3，生产依赖 `electron-store` 由 10.1.0 升级至 12.0.0。
  - **系统要求变更（Breaking Change）**：将 `package.json` 中的 macOS 最低系统要求（`mac.minimumSystemVersion`）提升至 `13.0`（Ventura），全语言 Readme 同步更新；不再支持 macOS 12 Monterey，严格对齐 Electron 44+ 官方运行时要求（详见 [ADR-026](./docs/decisions/ADR-026-macos-manual-update-executable-name.md)）。
  - **Node.js 环境基线**：在 `package.json` 显式声明 `"engines": { "node": ">=22.12.0" }`，以对齐 `@electron/asar@4` 的 ESM `require()` 语法规范与 `conf@16` 运行时约束；GitHub Actions CI 同步指定 Node.js 22。
  - **架构限定**：在 Windows 构建目标（`win.target`）中显式限定 64 位架构（`"arch": ["x64"]`），规避 Electron 44+ 弃用 32 位（`ia32`）的打包隐患（详见 [ADR-020](./docs/decisions/ADR-020-windows-release-and-code-signing.md)）。
- **Agent 协作与文档同步纪律加固 (`Agent Workflow & Plan Sync Rules`)**：基于 Microsoft SkillOpt 挖掘 Antigravity 历史会话经验，在 `AGENTS.md` 与 `.geminirules` 中固化四项执行规则：实施计划时必须实时勾选 `docs/plan/*.md`、架构及配置变更全量同步至 `docs/structure.md` 与 ADR、规避 CHANGELOG 重复标题以保通过 `./push.sh` 预检、多阶段任务严格推行“一阶段一验证一原子 Commit”以保可回滚性。
- **城市设置与体型调节窗口无障碍语义与键盘交互升级 (`A11y & Keyboard Navigation for City & Scale Windows`)**：将城市设置与体型调节标题升级为语义化 `<h1>`，CSS 配置 `font: inherit` 保持水墨字号不变；城市输入框补齐多语言 `aria-label` 与 `aria-describedby="city-status"`，并通过 `src/citySettingWindow.js` 联动 `aria-invalid` 状态与非加载态 `Escape` 键快速退出；体型滑块移除硬编码中文 `aria-label` 改用 `aria-labelledby` 关联「当前体型：」标签，动态同步 `aria-valuetext` 并于窗口就绪后自动聚焦滑块，支持方向键微调（详见 [ADR-048](./docs/decisions/ADR-048-modern-web-standards-adoption.md)）。
- **状态面板与换肤画廊无障碍键盘漫游与焦点管理升级 (`Status Window & Skin Gallery Keyboard Roaming & Focus Recovery`)**：状态窗口标题升级为语义化 `<h1>` 并接入 `Escape` 键快速关闭；换肤画廊实现智能焦点策略（首次接收画廊数据自动聚焦当前选中卡片，多语言重建时精确恢复至原卡片），支持 `ArrowLeft` / `ArrowRight`（首尾循环）与 `Home` / `End` 键盘漫游；预览加载锁定期为目标卡片动态挂载 `.skin-card--loading` 水墨呼吸反馈（含减动效降级）并禁用确认操作，加载完成后原子恢复按钮并把焦点平滑还给目标卡片（详见 [ADR-048](./docs/decisions/ADR-048-modern-web-standards-adoption.md)）。
- **子窗口关闭按钮与主次操作按钮视觉规范统一 (`Sub-window Close Button & Action Buttons Design System`)**：统一 `src/status.html` 关闭按钮为与其他子窗口一致的矢量 SVG 线条图标；将状态窗口与皮肤画廊（`status.css`、`skin-selector.css`）关闭按钮悬停态由朱砂红统合为灵玉绿（`var(--color-jade-mist)` / `var(--color-jade-deep)`）；将换肤画廊「确定」与「取消」按钮视觉层级对齐全局设计系统，提供灵玉-仙金渐变主按钮、`:disabled` 清晰禁用反馈与半透明次按钮；为状态窗与换肤窗口各交互按钮补齐全局统一的 `:focus-visible` 焦点环（详见 [ADR-048](./docs/decisions/ADR-048-modern-web-standards-adoption.md)）。
- **修仙状态面板事件增量就地更新与 IPC 降频优化 (`Status Panel In-place Incremental Updates & IPC Throttling`)**：在 `StatusBar.js` 中增加快照比对缓存，数值未变化时自动跳过向主进程的无意义 IPC 通信；在 `statusWindow.js` 中引入轻量就地 DOM 差量更新机制（`updatePetStatsBlock`），当宠物列表与头像模式结构不变时直接更新头像 `src`、度量条 `.style.width`、`aria-valuenow` 与数值文本，消除每秒 `replaceChildren` 导致的 DOM 重建与文本失焦；仅在首屏加载、宠物列表/头像模式变动或语言切换时才触发窗口 `resizeStatusWindow`，消除每秒重复测量与窗口重排性能开销。

- 更新开发者 README：明确 Node.js 22.12.0+ 要求、`npm ci` 锁定安装及 Electron 二进制准备步骤，补充 Windows 目录读取权限与 PowerShell 命令排障说明（[ADR-020](./docs/decisions/ADR-020-windows-release-and-code-signing.md)）。

### Fixed

- **更新检查预发布版本与前缀解析修复 (`Pre-release & Prefix SemVer Comparison Fix`)**：在 `updateManager.js` 中重写 `isNewerVersion`，支持自动剥离 `v` 前缀并解析 `-beta.x` / `-rc.x` 等语义化预发布标签；修复带有 `-beta` 的新版本被错误切分为 `NaN -> 0` 导致被误判为旧版本的缺陷，补齐完整的预发布与数字段比较单元测试。
- **开机自启设置状态核验与失败回滚 (`Auto Launch Setting Verification & Failure Rollback`)**：在 `AutoLaunchService.js` 中将开机自启动生效判定与操作系统真实登录项状态对齐（Windows 使用 `executableWillLaunchAtLogin` 识别任务管理器已禁用启动项的情况，macOS 使用 `status` 识别 `requires-approval`，缺失时回退 `openAtLogin`）；当系统策略阻止或 API 抛错时，自动回滚内存偏好与持久化存储并返回 `success: false`，修复托盘菜单在注册失败时依然虚假显示“已开启”的问题；补充专项单元测试套件。
- **离线时间戳校验与防卡死封顶 (`Offline Timestamp Validation & Freeze Prevention`)**：在 `TimeSystem.getOfflineTime()` 与 `NurtureSystem.applyOfflineDecay()` 中增加数值有限性校验与 7 天最大时长封顶（604,800,000 ms），杜绝远古或秒级时间戳导致启动时空转数百万次引发主线程卡顿，并防止非法非数字时间戳造成 `NaN` 累加器污染导致属性衰减永久停摆；补充边界单元测试。
- **退出与自动保存写盘失败判定修复 (`Save Before Quit & Auto Save Failure Detection`)**：在 `TimeSystem.save()` 中检查 `saveData` 的布尔返回值并在写盘失败时返回 `false`，修复 `preload.js` 中 `onSaveBeforeQuit` 无论写盘成功与否均向主进程上报 `success: true` 导致应用静默退出丢失存档的隐患；在 `src/app.js` 定期保存中补充 `.catch` 避免未处理的 Promise rejection，并在 `OfflineReturnSystem.saveCurrentState()` 中记录解析为 `false` 的写盘失败（覆盖自动保存、系统挂起、离线结算与退出保存的共享路径）；补充相关单元测试。
- **推送脚本更新日志模板格式修复 (`Push Script Changelog Template Fix`)**：修复 `push.sh` 与 `push.ps1` 在检测到缺少 CHANGELOG 时向用户提示错误的 `## [WIP] - 日期` 格式的问题，统一更正为符合流水线与规范的 `## [Unreleased]` 及标准分类大写标题（`Added`/`Changed`/`Fixed`），防止开发者被误导撰写非标准标题导致改动在 `sync-to-cp` 智能合并阶段被静默丢弃。
- 修复 CP 自动同步的 Git 失败日志可能包含编码后认证令牌的问题，改为仅向 Git 子进程传递认证配置（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **主分支向好兆头分支自动同步防超时死锁与去重脱敏修复 (`CP Auto-Sync Deadlock, Deduplication & Sanitization Fixes`)**：
  - **防止超时丢批次与死循环**：在 `scripts/sync-to-cp.js` 中将推送机制由批次结束总推送重构为单提交验证通过后立即推送（`push per verified commit`）。当大 PR 批量处理耗时触发 GitHub Actions 15 分钟超时时，已验证提交已持久化在远端分支，下一次触发自动断点续传，彻底消除重复挑拣同一批次超时导致的死锁。
  - **移除标题相同去重逻辑**：删除 `isCommitAlreadyOnBranch` 中对提交标题的粗粒度检索，杜绝因常见标题（如 `fix: typo`）误吞新修复提交；由已有的 `(cherry picked from commit <sha>)` 标记与补丁空 diff 机制完成严谨去重。
  - **AI 复核失败显式留痕**：当触发 AI 复核且调用失败（如 GitHub Models HTTP 500 或超时）时，在执行摘要报告中明确标记 `适用 (启发式；AI 复核失败: <reason>)`，保留安全审计追溯痕迹。
  - **CHANGELOG 智能合并品牌脱敏**：在并入好兆头分支日志前，自动应用 `QIJIU_EXCLUSIVE_CONTENT_PATTERNS` 过滤掉提及原版角色设定（岳七、沈九、苍穹静修等）的日志条目，防止原版专属文案泄漏至好兆头分支（详见 [ADR-049](./docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **自启动服务 macOS 弃用选项清理 (`macOS Login Item Settings Deprecation Cleanup`)**：在 `src/main/services/AutoLaunchService.js` 中移除已在 Electron 44+ 中彻底废弃的 `openAsHidden: true` 参数（macOS Ventura 及以上已转由系统后台任务与通知统一调度），消除运行时控制台告警并保持静默自启动逻辑稳健。
- 修复性能基线工具按进程类型汇总时，`toString`、`valueOf`、`hasOwnProperty` 等继承属性名导致统计崩溃的问题；跨采样点聚合字典改为无原型对象，保留特殊键过滤与返回格式。
- **子窗口焦点管理时序与键盘事件健壮性加固 (`Sub-window Focus Lifecycle & Keyboard Guards`)**：修复换肤画廊中当数据提前到达并聚焦卡片时 `requestAnimationFrame` 误将焦点抢占至关闭按钮的时序竞争；补齐画廊列表为空或未命中选中项时兜底将焦点导向关闭按钮的逻辑；在卡片预览加载期间严格拦截方向键与 `Escape` 防止卡片禁用时产生失焦与状态紊乱；通过 `loadingSkinId` 保持预览期间多语言切换时的加载态与禁用态延续；为体型调节与状态窗补充事件可选链保护，并为状态窗关闭按钮补齐多语言提示。
- **换肤画廊多语言初始化与加载期按钮状态修复 (`Skin Selector Locale Initialization & Loading Button State Guards`)**：修复 `WindowI18n.init` 异步获取语言回调在 IPC 画廊数据到达前执行导致误消耗首屏焦点标记（`isFirstDataReceived`）的问题，确保真实数据到达后焦点正确定位至当前皮肤卡片；修复卡片预览加载期间取消与关闭按钮仍保持启用导致无响应点击的问题，在 `setLoading` 中联动禁用 `cancelBtn` 与 `closeBtn`，并在 `skin-selector.css` 中补全 `:disabled` 禁用样式与 `:hover:not(:disabled)` 伪类防护。

- 修复 Windows 皮肤管线测试和图片转换备用路径硬编码 `python3`、误调用 WindowsApps 商店重定向别名导致启动失败的问题；Windows 改用 `python`，macOS/Linux 保留 `python3`，并补充跨平台备用路径测试及明确的解释器启动错误信息。
- 修复不同高度宠物的朝下气泡忽略朝上气泡而导致对白重叠的问题，按排除入场动画变换的最终布局检测并向下错开，依父级显示缩放换算偏移，补充混合朝向及不同 DPI 回归测试与手动复核步骤（[ADR-024](./docs/decisions/ADR-024-i18n-multilingual-support.md)）。
- **macOS 托盘菜单独立子窗口唤起与层级穿透修复 (`Sub-window Activation & Stacking Fix on macOS`)**：修复在 Electron 45 / macOS 13+ 严格窗口层级约束下，从托盘菜单打开换肤画廊、体型调节与状态面板时窗口被压在全屏宠物主窗口（`screen-saver` 顶层 1000）下方或无法跨 Space 桌面显示的问题；统一为换肤（`SkinSelectorWindow`）与体型（`PetScaleWindow`）窗口补齐 `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` 与 180ms `pulseTop` 瞬间置顶提升，将修仙状态窗口（`StatusWindow`）层级提升至 `screen-saver`，并在所有子窗口展示时增加 `app.focus({ steal: true })`，确保常驻托盘模式下由外部第三方前台应用点击时可可靠抢占焦点并置顶弹窗。
- 修复 Windows 架构误配在 `build.win.arch` 导致 Windows 与 macOS 打包均被 schema 校验阻断的问题；将 `arch` 移入 `win.target` 的 NSIS 目标对象，并补充 electron-builder 完整配置校验回归测试（[ADR-020](./docs/decisions/ADR-020-windows-release-and-code-signing.md)）。
- 修复 macOS 下调用 `setVisibleOnAllWorkspaces` 时隐式触发 UIElement 进程类型切换导致 Dock 栏和窗口瞬间闪烁的问题；在各窗口调用处补充 `skipTransformProcessType: true`，为 `app.focus({ steal: true })` 增加窗口未聚焦前置守卫，并重构为包含 180ms 定时器回落与跨桌面选项的真实行为回归测试。
- **子窗口置顶守卫协同与番茄钟取消置顶防闪烁加固 (`Sub-window Z-Order Coordination & Unpin Flicker Fix`)**：修复 `PetWindow.keepPetWindowOnTop()` 每 3 秒置顶轮询无条件将 `mainWindow` 提到同级 `screen-saver` 子窗口（如 `StatusWindow`、置顶态 `PomodoroWindow` 及脉冲期的子窗口）之上的覆盖问题，在 `mainWindow.moveTop()` 后顺次重新抬升可见的置顶子窗口；为 `PomodoroWindow.applyPomodoroWindowPinState()` 取消置顶分支补齐 `setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true })`，消除取消置顶时的 macOS Dock 闪烁；为 `PomodoroWindow` 与 `CitySettingWindow` 创建时补齐 `show: false`，将 `CitySettingWindow` 的 `restore` 事件回调统一为 `pulseCitySettingWindowTop()`，并补充跨平台（`darwin` / `win32`）焦点抢占与置顶顺序回归测试。
- 修复 CP 自动同步在代码冲突或测试失败后仍推进后续提交，导致失败项被同步锚点跨过的问题；失败时停止批次并在下次运行重试（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- 修复 CP 自动同步测试复用 main 依赖的问题，改为按目标分支锁文件在临时工作树安装依赖（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- 修复多个置顶子窗口被定时守卫按固定顺序重排的问题，保留最近操作窗口的层级（[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)）。
- 修复 CP 自动同步遗漏合并提交中冲突解决内容的问题，按 main 第一父提交评估并同步完整合并结果，保留被合并提交的跳过指令（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- 修复首次置顶检查之前快速切换窗口时焦点顺序可能丢失的问题，通过应用级焦点事件即时记录（[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)）。
- 修复 Windows 全屏 RDP 被桌宠定时置顶遮挡的问题：前台 `mstsc` / `msrdc` 全屏期间临时隐藏宠物窗口和可见置顶子窗口并停止抬升，离开全屏及会话断开/无前台窗口（`no-active-window`）时无焦点抢占地恢复；窗口感知行走关闭及休眠恢复后仍保留防遮挡保护，同时维持休息提醒和屏保原有的关闭语义（[ADR-018](docs/decisions/ADR-018-always-on-top-reliability.md)、[ADR-030](docs/decisions/ADR-030-window-awareness.md)）。
- **Dependabot 分组版本号强制递增与标签对齐 (`Dependabot Versioning Strategy & Label Alignment`)**：在 `.github/dependabot.yml` 中显式指定 `versioning-strategy: "increase"`，防止 Dependabot 在同一更新分组（如 `playwright` 与 `@playwright/*`）中因宽松范围匹配仅递增部分依赖声明而产生 `package.json` 版本漂移；在 GitHub 仓库中补齐 `dependencies` 与 `npm` 标签，消除 PR 报告中关于标签缺失的告警；补充 `test/dependabotConfig.test.js` 对应配置断言。
- **好兆头分支同步启发式规则与 Cherry-Pick 基建文件冲突隔离 (`CP Auto-Sync Infrastructure Whitelist & Conflict Isolation`)**：在 `scripts/sync-to-cp.js` 中将主分支专属基建（`scripts/sync-to-cp.js`、`test/syncToCp.test.js`、`docs/decisions/ADR-049-main-to-cp-auto-sync.md` 及 `.github/workflows/sync-to-cp.yml`）统一收拢为 `MAIN_ONLY_SYNC_INFRA_FILES` 白名单；在 `classifyCommitHeuristic` 中排除基建变更，并在 `syncCommitsToCp` 执行 `cherry-pick` 时自动剥离重置目标分支不存在的同步基建冲突与文件变更，避免主分支混合提交（如依赖配置升级与同步逻辑优化）在目标分支引发 modify/delete 代码冲突中断；补充 `test/syncToCp.test.js` 启发式规则与 cherry-pick 隔离自动化回归测试（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。
- **推送预检守卫真机验证、环境变量隔离与大积压覆盖加固 (`Push Sync Preflight Verification, Env Isolation & Backlog Coverage`)**：修复推送脚本在默认 dry-run 模式下仅进行元数据静态判定、无法真实拦截代码冲突与测试失败的问题，新增 `--verify` 专用模式在临时 worktree 中完整模拟 cherry-pick 与单元测试；修复环境中的 `SYNC_PUSH=true` 污染导致预检阶段误向远端提前推送分支的问题，通过 `resolveSyncCliOptions` 强制屏蔽并在 `push.sh` 与 `push.ps1` 中执行环境变量沙箱还原；修复待评估提交积压超过 50 条时因限制前 50 条回溯而漏检未推送提交与 `HEAD` 的隐患，在 `--verify` 模式下确保 `origin/main..HEAD` 与 `HEAD` 均被强制纳入预检覆盖（[ADR-049](docs/decisions/ADR-049-main-to-cp-auto-sync.md)）。

### Removed

- **废弃换肤 IPC 通道清理 (`Skin Selector Dead select-skin IPC Channel Removal`)**：移除 `src/main/services/SkinService.js` 中无任何调用方的 `select-skin` IPC 处理器与 `skinSelectorPreload.js` 对应暴露方法，收窄 IPC 暴露面并确保换肤严格受限于「预览→确认/取消」状态机；保留主进程内部 `SkinService.selectSkin()` 供托盘与回滚复用，并同步清理测试中的陈旧断言。
- **清理废弃 ADR 检查临时脚本 (`Clean Up Deprecated Scratch ADR Scripts`)**：彻底移除硬编码开发者本机绝对路径的临时脚本 `tools/scratch_check_adrs.js` 与 `tools/scratch_check_adrs.py`，消除死代码并同步更新 `docs/structure.md` 目录树，统一以受测试保障的 `scripts/check_adrs.js` 开展 ADR 规范校验。
- **主窗口废弃内嵌 `#status-panel` 孤儿 DOM 与重复样式清理 (`Legacy Embedded Status Panel Cleanup`)**：彻底移除 `src/index.html` 中遗留的 `<div id="status-panel">` 孤儿 DOM 节点及其所有子元素；将曾作用于独立状态窗口但滞留在 `src/index.css` 的面板定位（`top: 50%`、`left: 50%`、`transform: translate(-50%, -50%)`、`z-index: 10000`）、入场动画（`animation: panelSlideIn` 及 `@keyframes panelSlideIn`）、悬停边框与头像阴影等规则完整回迁至 `src/status.css`，并从 `src/index.css` 中干净剥离 `.status-panel`、`.status-panel-header`、`.status-close`、`.pet-status-*` 等冗余选择器；同时在 `src/ui/ContextMenu.js` 的 `hide()` 中解耦内嵌状态面板检查直接恢复鼠标点击穿透，在 `src/pet/PetRenderer.js` 的 `mouseleave` 事件中移除未判空的 `#status-panel` 查询，杜绝 DOM 移除引发的 `TypeError` 崩溃风险。

### Security

- **移除 `disable-site-isolation-trials` 恢复 Chromium 站点隔离基线 (`SBP-001`)**：从 `src/main/AppLifecycle.js` 的 `configureChromiumMemoryBudget()` 中移除 `app.commandLine.appendSwitch('disable-site-isolation-trials')`，恢复 Chromium 默认站点隔离（Site Isolation）跨源进程安全边界，并在 `test/mainMemoryBudget.test.js` 中增加防回退断言。
- 将 `electron-store → conf → ajv` 及构建工具共享的间接依赖 `fast-uri` 从 3.1.7 升级至兼容补丁版 3.1.9，修复 URI 主机名规范化、scheme 解析及相对引用转义等上游安全问题；同时将开发环境传递依赖 `undici`（`@electron/get` 依赖）从 7.29.0 升级至 7.30.2 以消除 `GHSA-w293-vg96-wgc3` 等上游高危安全通告，并在 `test/dependencyUriSecurity.test.js` 中补充 URI 回归、正常 schema 引用解析及锁文件版本防回退测试，同步更新 `docs/security_best_practices_report.md` 状态标记（[ADR-029](./docs/decisions/ADR-029-security-audit-and-local-hardening.md)）。

## [0.11.2] - 2026-10-23

### Added

- **架构决策记录 ADR-048 归档与现代 Web 标准基线**：新增 [ADR-048](./docs/decisions/ADR-048-modern-web-standards-adoption.md)《桌面渲染层现代 Web 标准采纳》，正式归档在 Electron 42+（现代 Chromium 运行时基线）环境下采纳 Popover API、CSS Anchor Positioning、Relative Color Syntax、`content-visibility` 及 `@starting-style` 的架构依据、零外部 Polyfill 策略与 Node 假 DOM 渐进回退规范；并在 `AGENTS.md` 与 `docs/structure.md` 中补齐浏览器支持与现代 Web 标准策略。

### Changed

- **番茄钟悬浮提示现代化升级**：将“苍穹静修”番茄钟窗口的按钮 Tooltip 从老旧的 JS 几何回流测量重构为原生 Popover Top Layer 与 CSS Anchor Positioning（锚点定位），消除 `getBoundingClientRect()` 与 `offsetHeight` 强制同步回流，实现水墨提示框出入场 `@starting-style` 离散过渡及无障碍 `Escape` 键一键收起（WCAG 1.4.13 合规）。
- **优化皮肤选择器画廊渲染性能**：仅对首屏视口下方（第 7 张及之后）的卡片应用 `content-visibility: auto` 与 `contain-intrinsic-size: auto none auto 182px` 延迟离屏渲染，防止首屏加载回流及列表滚动跳变，并将卡片悬浮样式收窄为 `.skin-card:hover:not(:disabled)` 防止加载锁定期误触发浮动动效。
- **全局色彩体系现代化**：采用 CSS 相对颜色语法（Relative Color Syntax `rgb(from var(...) r g b / alpha)`）由基准玉色、仙金、丹砂与墨色变量自动派生半透明色彩与发光阴影，消除硬编码 RGB 重复定义并保留设计师精调实色 Token。
- **对话气泡现代化动效与退场协调 (`Dialog Bubble Transitions & Starting-Style`)**：使用现代 CSS `@starting-style` 规范实现对话气泡挂载时的原生声明式入场动效，通过 `.dialog-bubble--fade-out` 过渡与 `getAnimations()` Web Animations 承诺协调退场时机；在 Node 桩测试环境中保留兜底定时器兼容性；对话气泡与双宠互动覆盖层气泡在销毁时同步清理定时器并取消运行中动效，彻底杜绝幽灵定时器泄露与快速连续触发冲突；全面支持 `@media (prefers-reduced-motion: reduce)` 减弱动态效果无障碍降级。
- **宠物右键互动菜单升级原生 Top Layer Popover**：将宠物右键互动菜单升级为原生 Top Layer Popover（`popover="manual"`）与语义化 `<button type="button">` 按钮组，移除 `z-index: 9999`，引入 `@starting-style` 与离散过渡动效；忙碌状态采用 `aria-disabled="true"` 标记并拦截点击，支持键盘 `Escape` 键关闭与减弱动效偏好，保持主窗口透明点击穿透协调。
- **状态面板度量条无障碍语义与动效偏好合规升级**：为 `src/statusWindow.js` 中的 `.stat-bar` 容器赋予标准 `role="meter"`、`aria-valuemin="0"`、`aria-valuemax="100"`、`aria-valuenow` 属性，并分配唯一 ID 通过 `aria-labelledby` 与同行标签精准关联；在 `src/stat-bar.css` 中补充 `@media (prefers-reduced-motion: reduce)` 规则关闭宽度过渡，同时 100% 保持水墨流光高光（`.stat-bar-fill::after`）与弹簧物理回弹动效。
- 精简屏保测试：删除与 `screensaverController.test.js`、`screensaverOverlay.test.js` 大量重复的 `challengeStep1`、`challengerStep3_1`、`screensaverEmpiricalVerification` 三个验收历史测试文件，仅将独有用例（锁屏/挂起风暴、设置禁用回退轮询间隔、主窗口销毁、未激活时 `screensaver-ready` 空操作、重复 start/stop、延迟帧推进、`reset(true)` 保留抓包气泡）并入上述两个文件；同时去除不测试真实代码的游戏循环模拟用例。
- 天气缓存改为按经纬度校验命中，并移除 `processSettingsChange` 中无生产调用方的 `_oldLat/_oldLon` 判断：此前每次设置变更都会无条件清空缓存，现在仅坐标变化或地理编码成功时才会重新请求。
- 将刮风效果调整为按平均风速触发的轻风、普通风、强风三档，起点分别为 3.4、5.5、8 米/秒；继续忽略阵风，并在雷暴时隐藏风粒子。

### Fixed

- **Windows 活动窗口感知常驻进程优化与挂起休眠调度 (`Windows Active Window Awareness Persistent Process`)**：修复 Windows 平台下 `activeWindowProvider` 每 2 秒通过 `execFile` 冷启动一次 `powershell.exe` 并重新编译 C# P/Invoke 代码（`Add-Type`）造成的 200ms~500ms 瞬时 CPU 脉冲与磁盘 I/O 开销。现在改用单例常驻的 PowerShell 子进程与标准输入输出循环采样，C# 类型仅在启动时编译一次，单次采样耗时降至 1ms 以内；同时在 `WindowAwarenessService` 中联动系统 `powerMonitor` 的 `suspend` 与 `resume` 事件，在系统睡眠挂起时主动停止采样并回收子进程，系统唤醒后自动恢复采样（详见 [ADR-030](./docs/decisions/ADR-030-window-awareness.md)）。

- 修复 Windows 活动窗口采样在 PowerShell 输入管道异步触发 `EPIPE` 等错误时产生主进程未捕获异常的问题；流错误统一返回不可用状态并清理进程，下次采样可重新启动。
- 修复 Windows 活动窗口采样超时重启后，旧 PowerShell 的延迟退出或流错误误清理新进程的问题；所有进程及流回调均核对所属进程，旧输出不再污染新采样与错误信息。
- 修复番茄钟按钮提示框退场时因过早移除定位锚点而跳至窗口左上角的问题；退场动画结束后再清理锚点，快速重显或切换按钮时忽略过期清理与失焦事件（[ADR-048](./docs/decisions/ADR-048-modern-web-standards-adoption.md)）。

### Removed

- 移除无调用方的 `WindowManager.getAllWindows()`。

### Security

- **加固 GitHub Actions 发布工作流环境变量与输入校验**：在 `.github/workflows/build-installer.yml` 与 `release-preflight.yml` 中，将所有 `inputs.version`、`github.ref_name` 与 `github.repository` 通过步骤级 `env` 环境变量传递，杜绝在 Bash 与 PowerShell 脚本内直接内联 `${{ ... }}` 表达式引发的脚本注入风险；对传入的版本号与 Tag 进行严格 SemVer 格式正则校验。
- **打包配置排除本地开发配置目录**：在 `package.json` 的 `build.files` 中将 `!.claude/**` 显式列入打包排除项，并在 `scripts/verify-package-contents.js` 的 `FORBIDDEN_TOP_LEVEL_PATHS` 中加入 `.claude` 检查，防止本地打包时将本地开发者配置（如 `.claude/settings.local.json`）误打入分发安装包中。
- **防范性能基线工具原型污染**：在 `tools/performance/metrics.js` 的 `summarizeProcessSamples` 中，将样本分类聚合字典初始化为无原型的 `Object.create(null)`，并跳过 `__proto__`、`constructor`、`prototype` 等特殊属性键，防止解析外部基线 JSON 样本时污染 Node.js 进程的 `Object.prototype`。

## [0.11.1] - 2026-10-21

### Added

- 新增书法微装饰与水墨暗纹系统：将岳清源、沈清秋（竖排）与岳七、沈九（横排）的书法作品融入右键菜单（`ContextMenu`）与修仙状态面板（`StatusWindow`）；中/日文模式下展示横排书法标题名牌，英文模式下保持标准西文标题同时共享极淡的水墨背景暗纹（`岳清源` / `沈清秋`）与右下角“七九”泥金闲章，提升文化沉浸感且不干扰西文可读性；新增针对书法素材与多语言隔离的自动化测试套件（`test/calligraphyDecoration.test.js`）。
- 在番茄钟静修窗口（`PomodoroWindow`）计时盘中心融入“七九”暗金行草底心与静修表盘环：倒计时运行态下，表盘圆心全语种淡显 4s 冥想吐纳呼吸感的暗金“七九”书法图腾，且支持 `prefers-reduced-motion` 动效降级保护。
- 新增番茄钟静修圆满「七九」暗金盖印与灵气波纹落定仪式：静修倒计时结束时，在界面正中落下“七九”暗金印章并触发冲击波纹与双重淡金色灵气扩散动效；基于纯原生 Web Audio API 动态合成空灵悠远的铜磬敲钟共鸣音频（`playMeditationChime`），无需外部音频文件与网络请求且严格契约 CSP 安全策略；动画落定后平滑转为高雅的水墨闲章水印衬托双人立绘，且完善支持 `prefers-reduced-motion` 动效降级保护。

- 将书法微装饰延伸到换皮肤、设置城市与调整大小窗口：标题旁共用“七九”泥金文字，保留三语功能标题，不添加竖排书法底纹，装饰不拦截点击或拖动。

### Changed

- 托盘说明文案 `trayDesc` 由原 `statusFooter`（“Make QiJiu Great Again!”）改为复用 `trayTitle`，随 `statusFooter` 字典键移除而同步调整。
- 重构 `src/main/services/PetScaleService.js` 消除内部双套状态机实现：模块级 `init()` 与导出方法统一委托给 `createPetScaleService()` 实例，使单元测试与生产运行共享完全一致的状态与 IPC 逻辑。
- 调整 `spawnOverlayQiAura()` 签名由传入预计算 DPI 缩放值改为接收 `(x, y) => scale` 查询回调，由光环锚点在 `PetRenderer` 内部溯源显示器 DPI 倍率；同步移除 `src/app.js` 中对 `INTERACTION_OVERLAY_AURA_TOP_OFFSET` / `INTERACTION_OVERLAY_BASE_WIDTH` 光环几何常量的重复实现，避免常量变更后查询点与真实光环圆心漂移。
- 将 `test/integration/*.test.js` 纳入 `scripts/run-tests.js` 默认收集范围，使 `npm test` 统一执行单元、行为与跨模块集成测试套件，同时保留 `npm run test:integration` 作为集成测试独立快速运行入口。
- 优化桌宠体型调节窗口状态同步与 IPC 暴露面：`src/petScaleWindow.js` 的恢复默认操作改为读取主进程下发的 `settings.defaultPercent`；`PetScaleWindow.js` 的 `pet-scale-get-settings` 返回当前活动预览值 `PetScaleService.getPreviewPercent()` 以保证预览期间重读设置与主界面状态一致；移除未使用的冗余 `close-pet-scale-window` IPC 通道与 preload 暴露项（窗口关闭统一收敛至 `pet-scale-cancel` / `pet-scale-confirm`）。
- 同步更新 `docs/decisions/README.md` 架构决策目录，补齐 `ADR-047`（桌宠体型大小缩放与渲染架构方案）索引条目。
- 实施运行时与渲染性能全面优化：在 `PetRenderer.update` 中对位移（`x, y, visualScale`）与图片缩放（`imageScale`）增加 dirty check，避免静止帧重复改写 DOM `transform` 与 CSS 变量；在 `WeatherAwarenessSystem.getCurrentState` 与 `MovementSystem.setSurfacePlatforms` 中引入状态快照与入参对比缓存，消除主循环中的高频对象分配与数组规整 GC 开销；桌宠隐藏态（`!isVisible`）下主动挂起 `requestAnimationFrame` 并在显示时重置 `lastTime` 恢复循环，消除后台 RAF 空转；在 `meetingDetector` 中对 macOS 系统二进制路径探测增加模块级缓存并将多会议应用探测由串行改为 `Promise.all` 并行采集（[ADR-012](docs/decisions/ADR-012-render-performance-optimization.md)）。
- 优化托盘菜单交互可用状态：在托盘菜单中联动久坐提醒与高甜屏保的开启状态，当关闭久坐提醒时将“⏰ 提醒间隔”子菜单项置灰禁用（`enabled: false`），当关闭高甜屏保时将“💕 屏保触发等待”子菜单项置灰禁用，仅在对应功能开启后才允许展开与调整间隔或等待时长。

- 统一番茄钟表盘“七九”底心在中、英、日文模式下的深浅，移除英文专用透明度覆盖；普通呼吸动画与减弱动态模式均使用相同透明度。
- 将根目录 `output/` 加入 Git 忽略规则，避免本地验证截图等生成文件进入版本控制。
- 对齐主 README 与中、英、日三语用户说明：补充苍穹静修完成时的铜磬声、盖印波纹与减少动态效果支持，修正静修阶段的双人立绘描述，并补齐体型调节的范围、预览与保存流程及书法装饰说明。

### Fixed

- 修复双人覆盖层互动（亲吻、拥抱、双修、喂食）触发时的伴生灵气光环（`qi-aura`）未随桌宠体型缩放的问题：在 `PetRenderer` 中新增 `spawnOverlayQiAura()`，使光环圆心纵向偏移（`82 * combinedScale`）与光环直径（`overlayPos.width * 1.2`）同步计入用户体型比例与显示器 DPI 倍率，消除小体型下光环尺寸过大及向下偏离人物中心的视觉错位（[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。
- 修复桌宠体型缩放（50%~150%）后局部天气粒子效果比例失调的问题：`WeatherParticleLayer` 将宠物体型倍率（`pet.size / CONFIG.PET_SIZE`）与显示器 DPI `scaleRatio` 合并写入 `--weather-effect-scale`，移除容器 `132×120` 固定最小下限以允许 50% 小体型时等比收缩，并在 `src/effects.css` 中将雨雪下落、风痕漂移与高温阳炎升腾的关键帧位移距离同 `--weather-effect-scale` 联动，避免 50% 体型下粒子与范围过大及 150% 体型下粒子在半空提前消失；同时在拖动滑块预览体型时实时同步更新活跃天气粒子组且不重建 DOM 节点（[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。
- 修复高温天气底座光晕宽度重复乘以体型与显示器 DPI 倍率的问题：百分比宽度仅随已缩放的粒子容器变化，避免小体型下过窄、放大后过宽并被裁切；保留像素尺寸与动画位移的等比缩放。
- 修复番茄钟静修窗口在系统开启减弱动态效果（`prefers-reduced-motion`）且处于英文环境时动效降级失效的问题：为表盘底心呼吸动效与落印仪式补齐 `!important` 与显式多语言选择器权重，确保英文模式下表盘底心静止且落印仪式平滑淡显而非高空砸落；同时为 `ContextMenu` 的宠物动态样式类移除补充动态 ID 清理与状态面板 null 守卫，增强非预设 CP 扩展下的类名清理健壮性。

- 修复右键菜单与修仙状态面板在中/日文模式下无法通过读屏软件读取角色姓名的问题：文字姓名改为仅视觉隐藏，保留完整姓名与昵称供辅助技术访问。

### Removed

- 移除修仙状态面板右下角的英文标语“Make QiJiu Great Again!”及关联多语言字典键 `statusFooter`，精简页脚视觉层级并使状态面板底边专注于水墨与泥金微印。

## [0.11.0] - 2026-10-15

### Added

- 新增全代码库五维质量与架构深度审查报告（[`docs/code-review-report-2026-10-06.md`](docs/archive/code-review-report-2026-10-06.md)），涵盖正确性、简洁性、架构设计、安全加固及性能效率的完整审计评估与评级（A+）。
- 新增[全仓库代码审查复核报告](docs/archive/code-review-recheck-2026-10-06.md)，记录七项问题及修复状态、复现证据、测试结果及平台与依赖审计限制。
- 新增[代码审查复核修复计划](docs/archive/code-review-fix-plan-2026-10-06.md)，按 R2、R3、R4、R5、R7、R6 明确独立修复、行为测试、中文变更记录、文档同步及分平台验收要求。
- 新增[更换 CP 的迁移指南](docs/cp-migration-guide.md)，说明将岳七与沈九替换为其他角色时的名称、三语对白、皮肤素材、互动规则、内部标识、存档隔离、独立发布与验收回滚步骤，补充同仓库分支维护、通用功能同步及逐步提取角色配置的建议，并同步项目结构索引。
- 新增桌宠体型大小缩放支持（50%~150%），基于逻辑尺寸 `pet.size` 与脚底底边中点锚定算法（[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）；主进程通过 `PetScaleService` 管理持久化配置 `petScalePercent` 与实时拖动预览/确认状态机，渲染进程启动自动恢复并在变更时同步约束可行走区域。
- 新增托盘菜单“📏 调整大小…”入口与独立体型调节子窗口（`src/pet-scale.html`、`src/pet-scale.css`、`src/petScaleWindow.js`），提供 50%~150% 滑块拖动实时预览、恢复默认（100%）、确认持久化保存与取消/ESC/关闭安全回滚的原生交互体验，并完成中/英/日三语字典国际化与权限矩阵安全加固。
- 建立跨模块/IPC 轻量级集成测试体系（Integration Test）：新增测试套件目录 `test/integration/`、环境装配器 `createIntegrationHarness.js` 与独立运行脚本 `scripts/run-integration-tests.js`（支持命令参数与用例过滤），并在 `package.json` 中配置 `npm run test:integration` 与 `npm run test:all`。首期覆盖环境装配契约（harness）、桌宠体型缩放（`PetScaleService` ↔ `PetScaleWindow` ↔ IPC ↔ `StoreManager`）、存储安全白名单（`StorageIpc` ↔ 持久化读写 ↔ `skinId` 强制归一化）以及选肤器预览/确认/取消状态机（`SkinService` ↔ `SkinSelectorWindow` ↔ IPC 广播）全链路集成测试，填补单元测试与 Playwright E2E 之间的中层集成测试空白。

### Changed

- 优化桌宠大小调节窗口（`PetScaleWindow`）布局与视觉层级：窗口初始高度由 240px 微调至 260px，面板启用弹性伸缩并拓宽内边距（`16px 22px 20px`），彻底消除右下角操作按钮（取消/确定）与底部内嵌装饰线/角花的重叠踩线问题；滑块刻度数值（50%、100%、150%）字体由 11px 提升至 13px 半粗体，配合等宽数字与精致胶囊轨道边框，显著增强跨 DPI 屏幕下的可读性与呼吸感。
- 优化 `BreakReminderPresenter.js` 的定时器清理逻辑，在 `dismiss()` 时主动回收 300ms/800ms 气泡延时回调，提升自动化测试环境的稳定性（由于内部已有状态防御，原未清理的计时器在生产环境中属 False Positive，不会引发实际 Bug）。
- 同步修正 `docs/structure.md` 中主进程服务目录树与架构图，反映重构收拢后的统一 `PresentationGuard.js` 打扰守卫，移除已失效的旧文件引用，并补全 `AutoLaunchService.js`、`StoreManager.js` 与 `IpcSenderAuthorization.js` 的模块说明。
- 规范化 `updateManager.js` 中的外部链接打开依赖：提取 `loadDefaultShell()` 并为 `createUpdateManager` 支持 `options.getShell` 依赖注入，消除了 macOS 手动更新分支内的内联 `require('electron')`，保持统一的模块化加载风格并补全隔离单测。
- 在 `src/main/services/StorageIpc.js` 中补充 `ALLOWED_STORE_KEYS` 白名单安全注释，显式说明屏保与天气配置由主进程独占管理的设计意图与权限边界。
- 更新桌宠维护技能，按当前拆分架构明确主进程与渲染模块归属，修正测试目录，补齐选肤预览确认、跨屏窗口稳定后通知、分平台打包验证及项目推送流程。
- 同步四份 README 的选肤说明，明确试穿不保存、失焦与最小化保留试穿、取消或主动关闭恢复原皮肤，以及必要素材加载失败后的恢复与保存限制；修正两人平均好感的互动门槛和开发、打包验证命令说明，补充端到端测试与包内容检查入口。
- 将 Git 提交与发布流程统一到 `docs/git-workflow.md`，删除重复的 `docs/release-workflow.md` 并同步文档引用；按实际脚本说明全量暂存、内部路径检查与测试职责，补齐资源保护和构建后包内容验证，明确既有 tag 复用、草稿手动发布、macOS ad-hoc 签名及更新验收流程。

### Fixed

- 修复选肤器窗口（`SkinSelectorWindow`）在换肤确认关闭时仍触发 `cancelSkinSelection` 回滚广播的缺陷：为 `cancelSkinSelection` 补齐 `originalSkinId == null` 守卫，避免皮肤持久化确认并清除 `originalSkinId` 后，窗口关闭仍向渲染进程广播无 `persist` 标识的冗余 `switch-skin` 回滚事件。
- 修正全代码库审查报告中的粒子对象池描述，按实际实现说明粒子数量限制、天气节点复用和屏保节点重建，并移除未经测量验证的垃圾回收收益断言；同步更新 `docs/structure.md` 的粒子层目录说明与运行时机制。
- 修复审查问题 R1：屏保与久坐提醒的 Windows 坐标转换接线补齐 `screen.screenToDipRect(null, rect)` 首参，避免原生 API 抛错造成屏保误拒绝或提醒跳过演示窗口保护；新增两条生产接线回归测试（[ADR-031](docs/decisions/ADR-031-break-reminder.md)、[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md)）。
- 修复审查问题 R2：macOS 会议检测中为 `lsof` 命令行参数补齐 `-a` 选项（`lsof -a -nP -i UDP -p <pid> -Fn`），将目标 PID 与 UDP 协议条件约束为交集（AND），避免原默认并集（OR）逻辑将目标进程普通文件或其他进程的 UDP 端点误计入阈值，从而防止非通话状态误隐藏桌宠；补充区分并集与交集的命令 fake 自动化回归测试（[ADR-035](docs/decisions/ADR-035-meeting-auto-hide.md)）。
- 修复审查问题 R3：分离渲染进程用户暂停意图（`isUserPaused`）与可见性有效暂停（`isPaused = !isVisible || isUserPaused`），并在主进程 `getPetVisibilityState` 中透传 `isPaused` 状态与对齐番茄钟专注进入时序；消除手动显示、会议结束或番茄钟结束时因无条件 `isPaused = !visible` 冲掉用户暂停选择的缺陷；新增渲染端消费与移动系统抑制的集成回归测试（[ADR-011](docs/decisions/ADR-011-hide-show-pet-functionality.md)、[ADR-037](docs/decisions/ADR-037-lightweight-pomodoro-companion.md)）。
- 修复审查问题 R4：在 `SkinSwitchController.js` 中将并发切换直接丢弃重构为串行加载并保留最新待执行请求，丢弃过时在途请求对主进程状态与存档的回写，并在异常时安全收敛；新增慢加载期间取消回滚、连续选择覆盖以及加载失败恢复的自动化测试（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复审查问题 R5：选肤器试穿预览与正式确认解耦，实现预览不提交、确认后保存闭环。试穿预览通知显式携带 `{ isPreview: true }`，渲染侧切肤不再反向触发 `setCurrentSkin`，主进程跳过托盘原生菜单重建与番茄钟同步；主进程分别维护已确认皮肤与预览目标，并在 `StorageIpc` 的 `save-data` 边界对 `petState.skinId` 执行强制钳制，杜绝预览期间自动保存（每分钟）、离线衰减保存与退出保存泄漏未确认的试穿皮肤；点击确定时对加载状态作仲裁（在途加载等待收敛，加载失败不予提交）并正式写盘持久化与同步托盘/番茄钟，取消或关窗可靠回滚原皮肤（[ADR-006](docs/decisions/ADR-006-state-persistence-and-offline-decay.md)、[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复审查问题 R6：在 `WeatherSyncController.js` 中为城市查询引入 `weatherSyncCityRequestId` 请求仲裁并在完成时重新读取最新配置，丢弃过时在途城市结果；消除在城市地理编码期间通过托盘关闭天气同步时，旧查询完成无条件按发起前快照覆盖写盘导致同步被意外“复活”的竞态漏洞；同时确保多城市连续提交或关窗重开逆序到达时始终以最新提交城市为准；新增在途开关切换与乱序城市结算的自动化行为测试（[ADR-038](docs/decisions/ADR-038-weather-sync.md)）。
- 修复审查问题 R7：主进程 `AppLifecycle.initTray` 中透传 `sendSkinSelectorData` 参数，并在 `SkinSelectorWindow.sendSkinSelectorData` 中合并传入选项，使托盘切换语言时下发的 `{ resetSelection: false }` 不被丢弃；选肤器窗口接收语言变更刷新展示时可靠保留当前试穿中的临时选中卡片与高亮状态，避免界面被错误重置为已保存皮肤；补全托盘生命周期与窗口选项透传的自动化回归测试（[ADR-024](docs/decisions/ADR-024-i18n-multilingual-support.md)、[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复选肤窗口外侧黑色阴影边框回归问题：为 `SkinSelectorWindow.js` 中 `BrowserWindow` 实例补齐 `hasShadow: false` 与 `resizable: false`，与其他透明子窗口（`CitySettingWindow`、`PomodoroWindow`、`StatusWindow`）规范对齐，彻底消除 macOS 下透明无边框窗口默认系统投影被合成器渲染为外侧一圈黑色边框/矩形框的视觉瑕疵。
- 修复皮肤加载失败仍可确认的问题：主动换肤时必要立绘与走动帧加载失败会向主进程报告并拒绝保存，回选已确认皮肤也检查本次加载；启动及可选动作图片保留降级行为，选肤器显示确认失败提示并允许取消或重新选择（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复试穿期间重复打开选肤器导致卡片重置、确认结果与界面不一致的问题：已有选肤会话保留原皮肤和预览高亮，只刷新画廊数据（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复同一皮肤重复试穿时复用旧加载结果的问题：每次预览生成独立请求编号，加载回报与确认等待绑定当前请求；切换、取消或关窗使旧确认失效，防止旧结果提交皮肤或关闭新会话（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复城市查询覆盖仍在地理编码中的天气开启操作：城市结算合并控制器内存中的最新开关与刷新间隔，避免旧存档将新开启意图写回关闭；覆盖两种查询完成顺序（[ADR-038](docs/decisions/ADR-038-weather-sync.md)）。
- 修复省略皮肤编号查询互动叠加层时引用已删除变量导致的 `ReferenceError`：查询默认使用主进程已确认皮肤，补充省略参数与空字符串的回归测试。
- 修复选肤器切换工作窗口或打开 Windows 托盘隐藏图标区后消失的问题：取消失焦自动关闭，窗口采用普通层级并允许最小化，再次打开恢复同一试穿会话；删除焦点计时器与托盘保护接线，恢复系统原生托盘菜单，仅确定、取消或主动关闭结束选肤，系统关闭窗口也安全回滚试穿；补充回归与真实 Electron 测试（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复必要皮肤素材加载失败后渲染端仍使用失败皮肤的问题：恢复上一套成功应用的立绘、走动帧、图片比例、状态图片与叠加层路径，并重置动画缓存；确认继续拒绝失败请求，补充实际渲染状态与后续换肤恢复的回归断言（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)）。
- 修复桌宠体型调节窗口失焦后消失的问题：对齐选肤窗口（[ADR-041](docs/decisions/ADR-041-skin-selector-performance-and-scaling.md)、[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）的普通窗口生命周期模型，移除导致失焦后窗口被系统隐藏的 `setVisibleOnAllWorkspaces` 与置顶脉冲，改为普通层级（`alwaysOnTop: false`）并支持最小化（`minimizable: true`）；切换工作窗口或点击桌面时保持窗口与实时预览，仅在点击右上角关闭按钮（X）、取消、确定、ESC 或原生关窗时结束并安全回滚未确认的体型修改。
- 修复混合 DPI 显示器上调整体型导致脚底漂移的问题：按每只宠物当前屏幕的 `scaleRatio` 计算视觉尺寸差，同步修正位置与移动目标；移动系统的边界、平台高度与跨屏落点统一使用所在屏幕的视觉尺寸，避免预览被额外夹紧、取消后位置偏移或脱离平台，补充真实移动与几何系统的缩放及回滚回归测试（[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。
- 修复双人互动期间调节体型时叠加图不实时缩放的问题：预览及取消回滚同步更新现有互动图和气泡位置，保留气泡字号、台词与原到期时间，避免重播动画（[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。
- 修复体型调节窗口聚焦“取消”“关闭”或“恢复默认”按钮后按 Enter 会先误保存的问题：按钮交由原生键盘激活，仅非按钮区域使用 Enter 确认，同时避免“确定”重复提交并保留 Esc 取消（[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。
- 修复缩减桌宠体型后双人互动对话气泡重叠的问题：在 `PetRenderer` 中为覆盖层互动（喂食、拥抱、亲吻、双修等）新增动态碰撞检测与垂直错落避让算法（`adjustOverlayBubblesOverlap`）；当体型缩小时两人头部水平间距变窄导致气泡水平重合，将发起方（岳七）的气泡垂直抬升并设定 8px 安全间距与更高层级，确保台词阅读顺序自然且互不遮挡，在体型放大或文字简短无冲突时自动恢复对称平排，并在体型实时调节过程中动态响应（[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。
- 修复缩减桌宠体型后局部屏保双人互动图不缩放导致比例失调的问题：在 `ScreensaverSystem.js`（`showScreensaverOverlay`）中补齐 `petScale` 体型缩放比例因子接线，消除原写死按全场景基准宽（320px）渲染导致的视觉反差（单人走入为 48px，双人互动瞬间突变为 320px 巨大立绘）；使局部屏保连招中的双人互动图与单人行走尺寸保持等比收放（50%~150%）。空间检查同步计入体型和显示器倍率，避免放大体型后互动图在窄屏越界；场景最多缩至 65%，空间仍不足时取消屏保（[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md)、[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。
- 修复缩减桌宠体型后局部屏保粉红背景光晕未等比缩小的问题：在 `ScreensaverSystem.js`（`computeSceneBounds`）中将场景粒子的基准宽高底线（`BASE_WIDTH` / `BASE_HEIGHT`）与 `petScale` 联动，消除 50% 体型时被 320px 硬编码底线截断导致光晕停留在 66.7% 的问题，实现无论放大还是缩小，粉红背景暖光晕与爱心粒子层均与桌宠及互动立绘保持严格等比例收放（[ADR-044](docs/decisions/ADR-044-cp-screensaver-session.md)、[ADR-047](docs/decisions/ADR-047-pet-scale-setting.md)）。

## [0.10.5] - 2026-09-15

### Added

- 建立 Playwright E2E 测试体系：新增 `playwright.config.js`（串行执行、40s 超时、独立 userData 隔离），`test/e2e/helpers/electron.js` 封装 `launchApp`/`closeApp`，以及四个 spec 文件（`startup.spec.js`、`skinSelector.spec.js`、`contextMenu.spec.js`、`breakReminder.spec.js`），共覆盖 16 个端到端测试场景。通过 `npm run test:e2e` 独立触发，不影响 `npm test` 的 Node 单测执行速度。

### Changed

- 简化 E2E 测试中的 Electron 路径解析：移除多余的跨平台路径拼接逻辑，直接使用 `require('electron')` 导出，提高代码整洁度。
- 优化更新安装包完整性校验为非阻塞流式 I/O：`updateManager.js` 中的 `verifyDownloadedPackageIntegrity` 弃用同步 `fs.readFileSync`，改为基于 Node.js 原生 `fs.createReadStream` 与 `stream/promises.pipeline` 的异步流式分块计算，单次 `hash.digest()` 同时匹配 Base64 与 Hex 摘要，消除大安装包（70MB~120MB）完整性校验对主进程事件循环的短暂阻塞（[ADR-025](docs/decisions/ADR-025-visible-update-progress-and-local-update-testing.md)）。
- 规范化全量 46 篇架构决策记录 (ADR)：依据 ADR 标准模板统一修正 Status 枚举值、规范各章节顺序（`Decision` → `Alternatives Considered` → `Consequences`）、统一中文括号标题，并将非标准补充段落归整为 `## Amendments` 或折入 `Consequences`；同时在 `docs/structure.md` 中补齐全部 ADR-001 至 ADR-046 完整索引，并新增 `docs/decisions/README.md` 索引目录。

### Fixed

- 修复 `afterPack` 中重命名 macOS 可执行文件后未重新签名导致 Apple Silicon 上启动崩溃（Permission Denied 1100）的问题；在无证书构建模式下使用 `--deep` 对整个 `.app` Bundle 执行递归 ad-hoc 签名，避免 x64 架构下嵌套未签名框架（`ReactiveObjC.framework` 等）导致 `codesign` 报 `code object is not signed at all` 并在 CI 中中断打包。
- 修复 macOS 环境下运行 Playwright E2E 测试结束时频繁弹出的“Electron 意外退出”崩溃弹窗问题；在 `closeApp` 辅助函数中加入 `app.quit()` 优雅退出逻辑，避免被 Playwright 强制终止导致系统拦截报错。
- 为 `LocaleService.js` 和 `TrayManager.js` 中 `mainWindow` 的 5 处 `webContents.send` / `openDevTools` 调用补充 `!mainWindow.isDestroyed()` 防御性校验，与子窗口已有的守卫保持一致，消除窗口销毁竞态下的潜在崩溃。
- 移除 `citySettingWindow.js` 和 `pomodoroWindow.js` 中与 `WindowI18n.init` 重复的 `getLocale().then()` 调用，避免首帧双重回调（`loadCurrentCity` / `refreshState` 被执行两次）。
- 为 macOS 手动更新的 GitHub Releases 请求增加 15 秒超时；超时会按下载错误收尾、关闭进度窗并恢复托盘检查入口，避免网络挂起后无法重试。
- 将日语字体 Playwright 用例移入统一的 `test/e2e` 测试目录并修正 `test:font` 命令；用例改用隔离的 Electron/userData 启动器和真实 `setLocale('ja')` 通知链，移除失效的 `setSetting`、手工 `lang` 篡改与固定延迟，同时以 `finally` 保证清理。
- 修复更新下载完成后的测试同步：流式 SHA-512 校验改为异步 I/O 后，测试改为等待实际的弹窗或完整性校验状态，避免固定次数事件循环轮询在文件读取尚未完成时产生误报。

### Removed

- 清理 `citySettingWindow.js`、`pomodoroWindow.js`、`statusWindow.js` 中遗留的未使用变量 `let currentLocale` 及 `statusWindow.js` 中孤立的常量 `TITLEBAR_AND_PANEL_PADDING`。

### Security

- 收紧安装包内容边界：electron-builder 显式排除 `.codex/`、`.agents/`、`.geminirules`、`AGENTS.md` 与 `CLAUDE.md`，并在 Windows、macOS 预检及正式构建后扫描 `app.asar`，阻止内部 Agent 规则或临时工作区进入发行包。
- 按窗口最小权限收紧 renderer IPC：状态窗、番茄钟和城市设置窗改用专用 preload，所有存档、自动启动、语言、皮肤、窗口与设置通道在主进程校验实时 `event.sender`，伪造、缺失或已销毁窗口请求均在产生副作用前拒绝，同时保留 `app.openSkinSelectorForQA` 冒烟入口。
- 将下载更新包的 SHA-512 校验改为 fail-closed：缺少下载路径或校验值、元数据类型错误、文件不可读及摘要不匹配时一律阻止安装并记录 `integrity-check-failed`，仅合法 Base64/Hex 摘要可进入安装确认。
- 修复依赖项安全漏洞：升级 `fast-uri`（至 3.1.7）与 `js-yaml`（至 4.3.2），消除 NPM 审计中的高危安全告警（GHSA-5jgf-p345-68v8、GHSA-2883-xcg3-v3hh），确保发布前安全审计（`npm audit --omit=dev --audit-level=high`）合规通过。

## [0.10.4] - 2026-08-28

### Added

- 新增 `overcast`（阴天）天气类型（映射 WMO 天气码 3），将“多云”与“阴天”的台词在表现上进行区分：
  - `weather_cloudy` 现对应 WMO 码 1、2 等少云/多云状态，使用全新的轻快台词。
  - `weather_overcast` 对应全覆盖阴天，继承原先较为沉郁压抑的台词。
  - 该改动已在中、英、日三语语言包中同步支持，粒子表现保持无雨雪状态。

### Changed

- 完善架构决策记录 (ADR)：恢复了因重构意外删除的 `ADR-043`（按需启动缓存清理），新增 `ADR-046` 记录主进程测试的 Electron Mock 拦截策略，并在 `ADR-030` 中补充了 macOS 平台使用 `pmset` 屏幕休眠断言以模拟全屏窗口防御屏保的技术细节。
- 在主 README (`README.md`) 及三语说明文档 (`readme_zh.txt`, `readme_en.txt`, `readme_ja.txt`) 中补充 Windows 平台系统运行要求：明确指出需要 Windows 10 / 11（64 位），并说明因底层基于现代 Electron 架构，不支持 Windows 7 / 8 / 8.1 等旧版本操作系统，也不支持 32 位系统。
- 将非降水天气的 `heat` 高温效果触发门槛从 35°C 调整为 33°C；温度达到 33°C 时即显示高温粒子与专属天气台词。

### Fixed

- 修复 `pomodoroWindow.js` 中语言切换回调引用未定义函数 `renderConfig(lastConfig)` 导致的运行时 `ReferenceError`，改为正确调用 `refreshState()`。
- 清理 `pomodoroWindow.js`、`citySettingWindow.js`、`statusWindow.js`、`skinSelectorWindow.js` 中与 `WindowI18n.init` 重复的手写 `getLocale()` + `onLocaleChange` 订阅，消除双重执行；语言状态统一由 `WindowI18n` 管理，并移除选肤窗口迁移后遗留的未使用局部变量。
- 修复 `WindowI18n.init`（`src/utils/windowI18n.js`）仅检查 `window.electronAPI` 导致选肤窗口中静默失效的问题；现在自动降级检测 `window.skinSelectorAPI`，使选肤窗口的语言切换生效。
- 将 `SkinManager.getAvailableOverlayKeys` 中的内联 `CANDIDATE_KEYS` 提炼为类静态常量 `SkinManager.OVERLAY_CANDIDATE_KEYS`，并添加注释说明需与 `SkinService.js` 保持同步。
- 修复系统睡眠唤醒或托盘隐藏期间 `deltaMs` 钳制逻辑仅在 `!isPaused` 门内生效的问题（`src/app.js`）：`spriteView.update` 与 `statusUpdateTimer` 在门外消费了未钳制的原始值，导致单帧动画跳变与状态面板伪刷新；现将钳制移至所有消费前无条件执行。
- 修复 `breakReminderService` 采样时 `elapsed` 未设上限的问题：App Nap 或系统睡眠唤醒后单次 `elapsed` 可超过采样间隔数十倍，导致久坐提醒比设定时间提前触发；现将 `elapsed` 钳制在 `sampleIntervalMs × 10` 以内。
- 修复 `StageGeometry.applyScreenInfo()` 对 `width`/`height` 缺少 `Number.isFinite` 校验的问题：显示器热插拔时若主进程下发 `NaN`/`undefined`，宠物坐标会全部变为 `NaN` 导致角色消失；现在非法值时保留上一次有效尺寸。
- 修复 Windows 混合 DPI 多屏下 `PresentationGuard` 将虚拟桌面全局物理坐标直接除以单个 `display.scaleFactor` 的问题：副屏上覆盖完整工作区的无边框演示窗口会漏判，导致休息提醒或屏保错误打断演示。现在由 Electron `screen.screenToDipRect()` 按窗口所在显示器转换完整矩形后再比较 DIP 坐标。
- 修复 macOS 开盖唤醒时屏保「被发现了」气泡与回归问候「你走了 X 个时辰」气泡叠加显示的时序问题：屏保经 `screensaver-stop(input)` 退出时 `reset(true)` 保留了 caught 气泡（4000ms），紧接着 `flushPendingReturnBubble()` 调度的 1500ms 回归气泡会在 caught 气泡尚未消失时弹出；现在 `flushPendingReturnBubble()` 在调度前先清除残留气泡。

## [0.10.3] - 2026-08-14

### Fixed

- 修复 GitHub Actions 安装包构建工作流 (`build-installer.yml`) 中 Windows 与 macOS 构件发布时的竞态冲突：Windows 任务打包时改用 `--publish never` 并通过 `gh release upload --clobber` 统一上传安装包（与 macOS 逻辑对齐），且首次创建 Release 时统一带上 `--draft` 参数，解决 `electron-builder` 在 release 已被先行创建发布时放弃上传 `.exe` 安装包的问题，并确保后续构建产物均以 草稿 (Draft) 状态保存。

## [0.10.2] - 2026-08-14

### Fixed

- 将测试运行产物 `test-results/` 加入 Git 忽略，避免本地测试状态文件被提交。
- 修复了 macOS 开盖唤醒后，离线回归气泡（“你走了 X 个时辰”）与 CP 屏保退场动画可能同时出现的时序竞态问题；现在回归气泡会等待屏保安全退出后再自然弹出，同时宠物离线衰减仍能实时生效。
- 补齐 DI 重构配套的 `TrayManager`/`PetWindow` 单元测试 mock：为 `webContents` 补上 `isDestroyed()`（`isSenderMainWindow` 鉴权路径需要），并为托盘番茄钟标签断言补充 `trayPomodoroRunning`/`trayPomodoroCompleted`/`trayMinuteUnit` 三个 I18N 键，修正新测试中与真实降级路径不一致的断言，全量测试恢复通过。
- 加固屏保与回归气泡的时序协调：回归气泡序列在展示前重新检查屏保状态（屏保重新触发时重新暂存而非直接展示），序列在途期间保留暂存数据，屏保开始清掉展示中气泡时整组重置为未展示、屏保结束后补发，确保任何屏保时序下都不漏消息；flush 改为由 `ScreensaverSystem.reset()` 事件驱动触发，不再依赖游戏循环的 rAF 边沿检测（窗口隐藏时暂存气泡也能在屏保结束后及时补发）。详见 [评审加固文档](./docs/archive/screensaver-return-bubble-race-fix-plan.md)。
- 修复屏保短暂打断回归气泡序列后，原有定时器仍会与补发序列重叠、导致沈九台词重复的问题；现在用序列编号使旧回调失效，并在两条气泡都成功触发后才释放暂存数据。
- 修复 `test/trayManager.test.js` 中 5 个测试因 Electron mock 初始化时序问题失败的问题：`TrayManager.js` 在模块加载时通过解构 `const { app } = require('electron')` 一次性捕获 `app` 引用，而原测试在 `beforeEach` 中重新赋值 `mockApp` 变量，导致 `TrayManager` 内部持有 `undefined`（`app.getVersion()` 崩溃）或旧对象引用（`isPackaged` 修改不生效，`trayDevTools` 菜单项缺失）。修复方式：在 `require('../src/main/TrayManager')` 之前提前初始化 mock 对象，并将 `beforeEach` 改为就地 mutate 各属性而非重新赋值变量，测试全部恢复通过（pass 877 / fail 0）。
- 天气同步在城市或开关设置发生重叠更新时，只保留最新一次启动创建的轮询；每次网络请求独立持有其超时与取消控制器，旧请求完成后不会干扰新请求。

- 修复天气同步首条结果在渲染器异步启动期间可能丢失的问题：渲染器现在优先订阅并暂存 `weather-update`，天气系统创建后立即应用暂存 payload，确保东京雷暴等首次同步结果能正常显示局部雨滴与闪电粒子。
- 修复 Windows 经 Zscaler 代理访问 Open-Meteo 时，首个天气响应可能超过原 4 秒限制而被错误降级的问题：天气请求超时延长至 10 秒，继续使用 Electron/系统代理与证书信任链，不绕过 TLS 校验；同时避免将降级 payload 的空温度误判为 0℃。
- 修复 Windows 经 Zscaler 网络重启桌宠后天气粒子暂时消失的问题：同一城市会短期保存最近一次成功的天气结果，启动时立即回放该结果并在后台刷新；若已有缓存，首次请求暂时降级时不再清空已显示的天气效果；若尚无缓存且 Zscaler 冷启动导致首次请求超时，则清除失败缓存并自动重试一次，无需重新设置城市。

### Changed

- 简化离线回归气泡的暂存逻辑：删除 `shown` 状态追踪与 `RETURN_BUBBLE_SEQUENCE_MS` 展示窗口计时器，同时移除 `ScreensaverSystem` 的 `onScreensaverStart` 注入钩子与 `OfflineReturnSystem.handleScreensaverStart()`；现在两条回归气泡的 `setTimeout` 在触发时各自重检屏保状态，被打断即把剩余内容重新暂存、屏保结束后补发，全部触发成功即释放暂存（`scheduleReturnBubbles()` 保留为两条定时器的共享实现）。已知边界：屏保在末条气泡已触发后才开始（用户回归后 3-7 秒内再次闲置）时，展示中的气泡被清除且不再补发，属可接受的极窄窗口。
- 补充并大幅提升主进程核心服务模块（`TrayManager.js`, `PetWindow.js`, `SkinService.js`）的单元测试覆盖率，均提升至 80%~100%，包括完整的状态机流转、IPC 消息发送校验及界面行为验证。同时利用 `Module.prototype.require` 拦截技术在 Node.js 中安全地 Mock 了 `electron` 环境，保持生产代码的原味与整洁。
- 补齐 `WeatherSyncController`、`SkinSelectorWindow`、`i18nHelpers`、`AmbientDialogueSystem` 四个模块的单元测试覆盖（共新增 32 个用例），覆盖此前未测试的 IPC handler、blur-close 状态机、DOM 操作分支及时段闲聊等缺失分支。
- 重构测试文件：提取 `test/helpers/mockElectron.js` 集中管理 `Module.prototype.require` 补丁并配合 `test.after()` 即时还原，消除各测试文件由于 Node.js 测试并发执行导致的副作用污染隐患；重构 `weatherSyncController.behavior.test.js`，提取共用的 Timer Stub helper，消除近 20 行重复代码，提升测试整洁度。
- 简化 `OfflineReturnSystem` 中 `lastVisibleTime` 的刷新逻辑：删除 `handleOfflineReturn`/`handleSystemSuspend` 中的冗余直接赋值及一次性的 `refreshLastVisibleTime()` 方法，统一内联进 `saveCurrentState()`，在每次保存前刷新（文档不可见时不刷新），确保时辰计算不基于陈旧时间戳。
- 调整“日常手账（Hub）”实施计划的 AI 日记安全边界：不再允许将第三方 API Key 注入客户端安装包，改为已认证的服务端代理，并明确 Hub IPC 的 sender 鉴权、输入校验、奖励 allowlist 与服务端限流要求；详见 [ADR-045](./docs/decisions/ADR-045-ai-diary-credential-boundary.md)。
- - 主 README 与三语 README 的 CP 高甜屏保说明改为分段与列表排版，补充演出流程、控制方式及 Windows 电源设置注意事项，提升可读性。

## [0.10.1] - 2026-08-04

### Added

- **macOS CP 屏保支持 (`macOS CP Screensaver Support`)**：实现了 `createMacActiveWindowProvider`，利用 macOS 原生 `pmset -g assertions` 检测 `PreventUserIdleDisplaySleep` 休眠断言，向 macOS 用户开放了 CP 高甜屏保。注：此非侵入式检测方案与媒体播放状态强绑定，暂停的全屏视频会解除断言（允许屏保触发），而部分非全屏视频会议（如 Zoom/Meet）可能会保持断言（阻止触发）。

### Changed

- 完善多语文档，明确指出在隐藏桌宠状态下，专属屏保及久坐提醒将停止触发，反映底层的全局静默逻辑。
- 整理 `0.10.0` 的 `Fixed` 与 `Changed` 条目顺序；同步更新 `README.md`、`readme_zh.txt`、`readme_en.txt`、`readme_ja.txt`，补齐并对齐 CP 高甜屏保的托盘开关与等待时间菜单文案；在 `desktop-pet-maintenance` 维护技能中明确 Changelog 规则：`Unreleased` 条目统一追加至分类末尾，已发布版本按实现/提交时间从早到晚排序，补录时重排整个受影响分类。
- 优化 CP 屏保视觉层质感，将光晕升级为多色阶渐变，并为爱心粒子引入 S 型摇曳上浮动画；同步在 CSS 中增加 `contain: strict;` 及 `will-change: transform, opacity;` 提升 GPU 渲染性能。
- 将 `src/main/AppLifecycle.js` 中约 200 行的 `app.whenReady()` 挂载回调拆分为 7 个职责清晰的静态方法（`initPlatformSecurity`、`initCoreServices`、`initScreensaverSystem`、`initFeatureServices`、`initPetWindow`、`initTray`、`initSubWindowsAndIpc`），严格保持现有模块初始化顺序与行为不变，并将 `session`、`powerMonitor`、`screen` 模块导入提升至文件顶部。详见 [ADR-042](./docs/decisions/ADR-042-main-and-renderer-module-decomposition.md)。
- 将 `scratch/**` 加入 `package.json` 的打包排除列表，减小正式包体积。
- 清理了代码库中过期的测试脚本（`check_lang2.py` 等）、重复的测试用例、冗余的多智能体通信记录（`.agents`, `.codex`）以及无用的历史归档（`scratch/old_main.js`），大幅精简了项目结构。
- 优化了 `package.json` 依赖配置，移除了已被删除的路径排除规则，并将仅供测试使用的 `glob` 包移动至 `devDependencies`。
- 清理了 `src/debug.js`，移除了无法触及的测试函数，并增加了沙箱校验以防止污染生产环境全局作用域。
- 删除了各个类中废弃或未使用的死代码 API：`PetRenderer.spawnEffect`、`WindowManager.hasWindow`、`WeatherParticleLayer.hasParticleCounts`、`SkinManager.SKIN_NAMES`。
- 移除了 `src/app.js` 中重复初始化的 `onLocaleChange` 语言切换事件监听器，精简了入口逻辑。
- 简化了素材加载器与渲染精灵同步：废弃同步 `SpriteView.attach`，全面统一为异步的 `attach(pet)`（原 `reattach`）；删除了 `protectedAssetLoader.js` 中遗留的同步方法，提升了素材预加载期间的资源管理及一致性。
- `release-preflight.yml` 的 macOS 校验 job 补充 `npm audit` 安全审计步骤（与 Windows job 对齐），防止仅平台相关的依赖树漏洞在发布前被漏检。

### Fixed

- 修复系统启用“减少动态效果”时 CP 屏保暖光仍持续渐变的问题；现隐藏爱心粒子并保留静态暖光，避免用户仍看到循环动效。
- 修复“禁用界面感知”的设定未保存到设置文件的问题；现在重启应用后能正确保持界面的感知开关状态。
- 修复 `PetWindow.js` 中未清理 `screen` 模块全局事件监听器的问题，避免了在窗口重新创建时发生内存泄漏。
- 收紧了 `src/status.html` 的安全策略（CSP），移除了 `style-src` 中的 `unsafe-inline`，以符合安全规范。
- 清理了 `src/main/windows/CitySettingWindow.js` 中冗余的 `city-setting-close` IPC 处理逻辑，统一收敛为前端使用的 `close-city-setting-window`。
- 修复了前台关闭“状态面板”窗口时，因 `preload.js` 发送事件名错误导致的无法彻底销毁窗口问题，现已对齐 `status-close-window`。
- 修正 `docs/structure.md` 中关于 `.agents/` 目录的提交规则表述：`.agents/skills/` 内的项目维护技能随仓库提交，其余开发辅助产物仍禁止入库。

## [0.10.0] - 2026-07-29

### Added

- **CP 局部屏保 Step 4 爱心氛围粒子层与视觉集成 (`CP Screensaver Heart Particle Layer & Visual Integration`)**：实现 `ScreensaverParticleLayer` 屏保爱心氛围粒子与暖光背景层，独立创建 DOM 容器 `.screensaver-particle-root`，设置 `pointer-events: none` 且严禁分配或碰撞 `weather-particle-layer` 等全局 ID；严格遵循节点上限 <= 20 约束（1 根节点 + 1 暖光背景 + 最多 12 爱心粒子 = 14 个节点）；动画 100% 移交 CSS keyframe（`opacity` 与 `transform`），严禁使用 `filter` / `backdrop-filter` / `box-shadow` keyframe 动画或 JS 逐帧 style 轮询；完美兼容 `prefers-reduced-motion: reduce`（减弱动态效果时 0 爱心粒子节点，仅保留暖光渐变）；实现 `clear()` / `destroy()` 完全销毁 DOM 与引用；将其无缝挂载至 `ScreensaverSystem` 的生命周期（`onStart` 挂载，`reset` / `cancel` / `onStop` / `dispose` 销毁），并在 `src/index.html` 中引入脚本。新增 `test/screensaverParticleLayer.test.js` 单元测试，全套测试 756 pass 0 fail。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- **CP 局部屏保 Step 3 CP 叠加层与动画流程 (`CP Screensaver Overlay Layer & Animation Flow`)**：扩展 `ScreensaverSystem` 实现屏保演出动画流程与 CP 互动叠加层；场景显示器基于两宠物视觉中点在 `StageGeometry.walkAreas` 中选择（落在间隙时回退至岳七所在显示器），扣除边距后在 `0.65–1.0` 间计算场景缩放（空间不足 < 0.65 时自动取消会话）；在 `SkinService` 与 `SkinManager` 中提供 `getAvailableOverlayKeys` 校验皮肤可用叠加层资源，自动跳过缺失素材；屏保 Overlay 元素统一携带 `data-screensaver-session-id` 属性与 `.screensaver-overlay-image` 类，严禁使用或碰撞全局 `interaction-overlay` ID；在被抓包状态（`onStop({ reason: 'input' })`）下展示 CSS 文本 `!` 提示（`.screensaver-caught-text`，非 emoji）；在 `runningBack` 状态下将目标点（`startPositions`）夹紧至当前有效 `walkArea` 后插值位移；在 `reset()` 中安全清除定时器、DOM 节点并调用 `interactionSystem.cancel()`，重置宠物为 `idle` 状态同时严格保留未执行的 `queuedAction`。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- **CP 局部屏保 Step 2 IPC 契约与渲染器状态机 (`CP Screensaver IPC Protocol & Renderer State Machine`)**：在 `preload.js` 中暴露安全 IPC 订阅接口（`onScreensaverStart` / `onScreensaverStop` / `onScreensaverCancel`）与 `notifyScreensaverReady` / `notifyScreensaverFinished` 确认通知，订阅函数均返回 `subscribeIpc` 清理句柄；在 `ScreensaverController` 中接入 `screensaver-ready`（主进程 active/exiting 收到时自动发送 `renderer_reload` 原因取消）与 sender 鉴权的 `screensaver-finished` 校验；实现 `ScreensaverSystem` 渲染进程状态机（`inactive | entering | performing | caught | runningBack`）、安全复位 `reset()` 与 `cancel(reason)`，且不修改 `PetVisibilityService.isPaused`；在 `InteractionSystem` 中新增无副作用的 `cancel()` 清除互动状态；在 `src/app.js` 帧循环中引入具名 gate，在屏保活跃时跳过移动、日常互动、环境闲聊与天气视觉粒子，同时保留属性衰减、时间更新、自动保存与基础渲染。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- **CP 局部屏保 Step 1 主进程核心服务与会话仲裁 (`CP Screensaver Core Services & Arbitration`)**：新增 `InterruptionCoordinator` 原子仲裁久坐提醒与屏保互斥租约，实现 `ScreensaverEligibilityGuard` 进行 Windows 活动窗口/全屏/演示前台打扰守卫（兼容 `sampledAt`/`timestamp` 与 `Number.isFinite` 校验，macOS 显式返回 `unsupported_platform`），并新增 `ScreensaverController` 主进程控制器，提供基于单调递增 `sessionId` 的屏保会话状态机、双频闲置轮询（5 秒待机 / 1 秒 active）、系统 lock/suspend 生命周期管理、`start`/`stop`/`dispose` 监听器防泄漏解绑与 1s 轮询中主窗口/可见性/Guard 状态中途重查与取消机制。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- **局部高甜屏保架构设计契约 (`CP Screensaver Architecture Plan`)**：确立了 CP 局部屏保实施计划与多端防御性设计决策。采用基于递增 `sessionId` 的独立主进程会话，并引入 `InterruptionCoordinator` 原子租约仲裁，严格隔离既有久坐提醒服务。明确了纯 CSS 特效的零新增美术资产约束与严格的硬件加速性能基线，为后续按部就班的代码落地提供了清晰、安全的指引。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md) 及规范说明。

### Fixed

- 修复活动窗口缓存原先每 10 秒刷新、却被 CP 屏保以 2 秒时效校验而持续拒绝触发的问题；现改为每 2 秒刷新，保持全屏/演示保护的严格时效要求且避免高频 PowerShell 轮询。
- 修复渲染器演出完成后主进程仍保持屏保租约的问题；完成确认现会结束会话并恢复久坐提醒的仲裁能力。
- 修复显示器信息查询异常或返回无效结果时屏保仍可能打断演示的问题；无法验证演示状态时现会保守拒绝触发。
- 修复活跃屏保调用 `stop()` 时取消路径可能遗留轮询计时器的问题，避免后续重复轮询。
- 修复屏保连招在异步素材校验完成前就开始播放，导致缺失素材闪现或漏播有效动作的问题；现在会等待校验结果后再启动连招，并使用渲染舞台所属的文档创建覆盖层。
- 清理屏保渲染状态机中不可达的 `cancelled` 状态，并将主进程锁屏、休眠等内部电源事件处理器收回私有闭包，避免暴露无用接口。
- 修复性能基线复算 CLI 测试在受限环境中嵌套启动 Node 进程遭拒的问题；现通过与命令行共用的 JSON 格式化入口验证输出内容。
- 修复 CP 屏保连招播完后自动回原位的问题；现在会停留在中心场景，只有检测到用户输入时才显示 `!` 并执行回位动画。
- 修复 CP 屏保因锁屏、全屏等原因静默取消后宠物可能滞留在中心场景的问题；现在会立即恢复入场前坐标。
- 修复 CP 屏保自行维护 idle 双人站位、与久坐提醒中心布局重复且容易漂移的问题；现统一复用 `StageGeometry.getCenteredPairLayout()` 的主屏/指定 `walkArea` 中心与双宠站位公式，CP 屏保按目标显示器 DPI 后的宠物视觉尺寸计算坐标，粉色氛围层按共享布局跨度扩展，并让 Overlay 与粒子层同步应用目标显示器的 DPI 缩放。
- 修复 CP 屏保在普通输入后创建的 `!` 仅展示约 100ms、首个延迟帧还可能直接跳过回位的问题；现在会先保留一次绘制机会，再展示 800ms，并按目标显示器 DPI 对齐提示位置与字号。
- 修复 CP 屏保 Overlay 在素材 intrinsic 宽高比与场景基准 `320×200` 不一致时垂直居中对齐错误的问题。`ScreensaverSystem.showScreensaverOverlay()` 现在使用 `left/top` 直接置于场景中点并配合 `transform: translate(-50%, -50%)` 让图片中心对齐中点，`height: auto` 保持素材原始比例，避免像 `hug.webp`/`kiss.webp` 这类非 16:10 资源被错误地锚定在场景上方。新增回归测试覆盖 transform 居中行为。
- 修复 CP 屏保被「抓包」时头顶只有屏幕中心一个红色 `!` 文本节点、与角色无任何关联的问题。现改为通过 `DialogBubble.show` 在两只宠物头顶各自弹出对话框气泡：沈九说 `被发现了❗️ / …啧。 / …你怎么总挑这时候回来。`，岳七说 `好羞…😳 / 咳咳… / 嘿嘿😳`；文案接入 `i18n.js` 的 `screensaverCaught` 字典（zh / en / ja 三语全覆盖）。同步移除 `screensaver.css` 中孤立的 `.screensaver-caught-text` 样式与 `@keyframes screensaver-caught-pop`，并更新 `ScreensaverSystem` 与 `challengerStep3_1.test.js` / `screensaverOverlay.test.js` 中相关断言。回退链路仍受 `caught` / `runningBack` 的幂等保证约束。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- 修复运行 `npm run qa:electron:performance` 时抛出 `Error: Cannot find module 'playwright'` 的问题。因 `node_modules` 中缺失 `playwright` 依赖，通过运行 `npm install` 完整安装缺失的 `devDependencies`，并经 `npm run qa:electron:performance` 和 `npm test`（804 pass 0 fail）验证性能采样与单元测试均正常运行。
- 修复皮肤选择器在皮肤数量超过一行时名称与艺术家名被截断、无法滚动查看的 UI 问题。根因：窗口固定高度 400px 不足以容纳两行皮肤卡片（每行约 180px），gallery 区域剩余空间不到一行高度，第二行卡片被 footer 完全遮挡；`.skin-gallery` 虽已设置 `overflow-y: auto` 但因窗口过矮实际无法触发。修复方式：将窗口高度从 400px 调整为 520px（可完整展示两行）；同时将 gallery `padding-bottom` 从 4px 增至 8px，防止最后一行底部被 footer 阴影视觉截断；皮肤套数超过两行时 `overflow-y: auto` 自动生效，无需额外改动，806 tests pass 0 fail。
- 修复皮肤选择器显示 5 套皮肤（应为 4 套）的问题。根因：`scanAvailableSkins()` 在无加密 manifest 时 fallback 扫描 `src/assets/` 所有子目录，`fonts/` 字体目录也是子目录，被误当作第五套皮肤；该"皮肤"无真实图片资源，点击后只显示 emoji 占位。修复方式：在 fallback 扫描时增加白名单过滤（`SKIN_NAME_KEYS` 中已注册的 ID），排除未知子目录；测试同步更新，新增回归用例断言 `fonts` 不出现在皮肤列表中，806 tests pass 0 fail。
- 修复 CP 屏保「被抓包」对话气泡在宠物回到原位后立即消失的问题（根因：`reset()` 在 `runningBack` 结束时无条件调用 `dialogBubble.removeForPets()`，强制清除仅 1.3 秒的气泡）。修复分两步：① 解耦状态机冻结计时器与气泡显示时长——新增 `CAUGHT_BUBBLE_DURATION_MS = 4000ms`（原 `CAUGHT_INDICATOR_DURATION_MS = 800ms` 仅控制宠物冻结静止时长，不变），使气泡时长与其他功能一致；② 为 `reset()` 新增可选参数 `preserveBubbles = false`，`runningBack` 自然结束时以 `reset(true)` 跳过 `removeForPets`，气泡交由自身计时器自然超时消失；锁屏、全屏等静默取消路径仍调用 `reset()` 不传参，正常清除气泡。新增回归测试 `CHALLENGE 7`，805 tests pass 0 fail。
- 修复活跃 CP 屏保会话在用户未操作的情况下，仅播放一轮 `shareFood → idle` 后就被瞬间取消、宠物跳回原位的问题。根因：`ScreensaverController` 进入 `active` 状态后以 1 秒轮询重查 `ScreensaverEligibilityGuard`，但 Windows 活动窗口采样器 `sampledAt` 取自 PowerShell 调用起始时间，叠加 2 秒采样间隔与 2 秒信任窗口时缓存极易越过 2s 边界而返回 `stale_cache`/`provider-error`/`unknown-state` 等瞬态拒绝，从而误发 `screensaver-cancel`。现仅对真正决定不允许打扰的 `fullscreen` / `presentation` 才取消会话；瞬态原因视为采样间隙，留待下一轮轮询再判断。新增回归测试 `transient eligibility loss mid-session (stale_cache) does not cancel an active session`。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- 修复 `screensaverAllowedMinutes.js` 缺失文件末尾换行符的问题；新增 `coversBounds` 重命名自 `coversWorkArea`，更准确反映其比较完整显示器边界而非仅工作区的实际用途。
- 修复 CP 屏保连招播完后停留在中心不再循环的问题；当已校验的可用 Overlay 不少于两个时，每轮按固定顺序 `shareFood → hug → kiss` 过滤后循环播放，直至用户恢复输入或会话静默取消，仅当零或一个可用 Overlay 时停在中心 `idle_waiting` 等待输入。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- 修复同一 `sessionId` 的重复 stop 或迟到 IPC 可能让 CP 屏保重复显示“被发现”感叹号或回位动画的问题；`caught` / `runningBack` 状态现在忽略重复的 `input` stop，确保感叹号与回位各至多发生一次。
- 修复 Windows 活动窗口采样将“覆盖工作区的最大化办公窗口”误判为演示的问题；PowerShell 现通过 `MonitorFromWindow` / `GetMonitorInfo` 取前台窗口所属显示器完整 `rcMonitor`，仅在窗口非最大化且覆盖完整 monitor bounds 时标记 `isFullScreen: true`，使最大化 VS Code / Office 等不再被标记全屏，而 PPT 放映、浏览器 F11 等真正全屏窗口维持拒绝。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- 修复 `ScreensaverEligibilityGuard` 将“覆盖工作区的最大化办公窗口”误判为 `presentation` 并拒绝 CP 屏保触发的问题；守卫现基于 `isFullScreen` 与完整 `display.bounds` 拒绝真正全屏，仅非最大化窗口覆盖完整显示器边界时才视作无边框演示，最大化 VS Code / Office 等普通窗口返回 `canInterrupt: true`。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。

### Changed

- 收紧 CP 屏保触发等待档位为 `1 / 3 / 5 / 10 / 15 / 30` 分钟（默认仍为 5），新增 `screensaverAllowedMinutes.js` 作为 `ScreensaverController` 与 `TrayManager` 的唯一来源；旧持久化值 `60` 在首次读取时自动迁移为 `30` 并回写 store，其他非白名单值回退默认 5 分钟。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- 托盘屏保触发等待子菜单改由共享白名单渲染六个 radio 项；「Windows 关屏/睡眠时间须晚于所选等待时间、应用不读取或修改电源策略」的说明写入三语 README 的「CP 高甜屏保」一节，不再占用托盘菜单空间。详见 [ADR-044](./docs/decisions/ADR-044-cp-screensaver-session.md)。
- 将 CP 屏保触发等待默认阈值从 5 分钟调整为 3 分钟；同步更新 `ScreensaverController` 默认设置、`TrayManager` 与 `AppLifecycle` 的 fallback 值、相关单元测试，以及三语 README 的默认说明。
- 同步更新 `README.md`、`readme_zh.txt`、`readme_en.txt`、`readme_ja.txt` 中「CP 高甜屏保」说明：用户回来时改为双宠头顶对话气泡（岳七「好羞…😳」等 / 沈九「被发现了❗️」等），不再描述头顶「!」。
- 更新托盘菜单中屏保选项的多语言文案：英文更新为 `Disable/Enable Sweat Screensaver` 及 `Screensaver Wait Time`；日语取消片假名改用「甘々待機画面」，且避免「待機画面の待機時間」词语重复，触发等待时间简炼为 `💕 待機時間`（`💕 甘々待機画面を無効化` / `💕 甘々待機画面を有効化` / `💕 待機時間`）；同步更新 `readme_en.txt` 与 `readme_ja.txt` 中的托盘菜单对照说明。

## [0.9.4] - 2026-07-26

### Added

- **Windows 性能基线与量化分流 (`Windows Performance Baseline & Triage`)**：新增 dev/packaged、默认 GPU/`--disable-gpu` 的六场景正式原始样本、三次五分钟空闲样本、强风序列控制复现和无侵入启动缓存探针，并提供协议校验与独立复算工具；基线报告以私有内存为主、工作集为辅，使用同批空闲对照修正跨时段 CPU 波动，对天气 CPU、启动缓存、透明窗口内存和空闲续航逐项给出量化分流。
- **Electron 可复现性能采样工具 (`Electron Reproducible Performance Sampler`)**：新增隔离 userData 的 `npm run qa:electron:performance` 命令，可确定性采集空闲、行走、重雨、强风、高温和雷暴场景的帧间隔、Long Task、DOM/粒子数及 Electron 分进程 CPU、私有内存和工作集；支持真实 GPU/`--disable-gpu`、dev/packaged、显式刷新率、电源模式标签、可复用测试 profile 和 JSON 输出，并按场景保留原始样本及汇总结果，为后续只针对已证实瓶颈的优化提供统一基线。

### Fixed

- **测试脚本 Windows 与 POSIX 跨平台适配 (`Cross-Platform Test Runner Script`)**：新增 `scripts/run-tests.js` 统一筛选 `test/*.test.js` 文件并驱动 `node --test` 执行，解决 POSIX (bash) 与 Windows (PowerShell/cmd) 之间对 Glob 通配符展开机制的不同导致的 CI `Could not find *.test.js` 问题。
- **启动缓存清理异常捕获与环境变量检查修复 (`PetWindow Startup Cache & Env Check Fix`)**：修复了在主窗口 `clearCache` 失败时因直接使用 `.finally()` 而意外记录新缓存版本号的问题，现在仅在成功清理时（`.then()`）持久化版本号并安全捕获异常；修复了环境变量 `DESKTOP_PET_SIMULATE_PACKAGED` 的宽松 truthy 检查，防止将 `'0'` 等字符串误判为开启状态。
- **天气粒子计数的类型结构修正 (`Weather Particle Counts Type Consistency`)**：修复了 `WeatherParticleLayer` 清理方法 `clear()` 中错误地将 `this.particleCounts` 重置为 `[]` 的类型不一致问题，现已恢复为 `{ weather: [], wind: [] }` 结构。
- **基线报告 GPU 缺失校验兼容保障 (`Baseline Report GPU Validation Test`)**：针对 `validateBaseline.js` 中因无头环境或 CI 环境缺失 GPU 属性而保留的 `gpu: null` 宽容校验策略，补充了专门的回归测试以保障其兼容行为。
- 将启动缓存清理条件提取为可测试的策略模块，覆盖开发态、手动清理、首次启动、版本升级与热启动分支，避免 Electron 集成测试残留进程导致测试套件卡住。
- 移除误提交的 `recent_commit.patch` 临时补丁文件，避免无关文件进入发布包。
- **Electron QA 启动环境兼容 (`Electron QA Launch Environment Compatibility`)**：Electron 冒烟测试与性能采样启动器会从子进程环境中移除 `ELECTRON_RUN_AS_NODE`，并使用一致的 `--disable-dev-shm-usage`、`--no-sandbox` QA 子进程参数，避免在 Codex 等将 Electron 模块作为 Node 运行的宿主环境中继承该变量或因 Windows 受限子进程环境导致桌面应用启动即退出；这些参数不会进入正式发布应用。
- **测试依赖与运行器修复 (`Test Dependency & Runner Fix`)**：补充 `@playwright/test` 开发依赖，并修复无效的 `glob` 安装；`npm test` 现仅执行 Node.js `*.test.js` 文件，字体端到端检查改由独立的 `npm run test:font` 使用 Playwright 执行，避免不同测试运行器互相误加载。
- **macOS 选肤窗口焦点交接修复 (`macOS Skin Selector Focus Handoff Fix`)**：选肤窗口的所有正常关闭路径统一经 `closeSkinSelectorWindow()` 处理；关闭期间会忽略由自身 `.close()` 触发的 `blur`，待 `closed` 后再复位状态。针对 macOS 在窗口切换时短暂返回无焦点窗口的事件顺序，失焦关闭会等待应用级 `browser-window-focus` 完成交接，并以 `app.isActive()` 兜底判断应用是否仍在前台：切换至番茄钟、修仙状态、城市设置等 DeskPet 窗口或关闭这些窗口时保持选肤窗及其预览状态；仅焦点确实离开应用时才取消预览并关闭。
- **日语字体不生效问题修复 (`Japanese Font Loading Fix`)**：修复了在日语环境下切换字体时，因为主窗口 `index.html` 对 `index.css?v=3` 进行了本地缓存，导致新加入的字体覆盖样式未能被正确读取的问题。同时强化了 CSS 多语言选择器，通过为主窗口和各悬浮子窗口统一注入 `data-locale="ja"` 属性，配合 `html[data-locale="ja"]` 选择器，彻底规避了 Chromium 引擎在动态修改 `lang` 属性时可能偶发的 `:lang()` 伪类样式不重绘 Bug。

### Changed

- **探针等待公共逻辑提取 (`Startup Probe Utils Extraction`)**：重构并提取了 `measureStartup.js` 和 `measureStartupCache.js` 中重复定义的 `waitForCompleteProbe` 逻辑至独立的 `tools/performance/probeUtils.js` 模块，通过参数化保留了各自对空缓存探针的独特处理策略。
- **性能测试采样 JSON 存储规则与 Git 索引优化 (`Performance Benchmark JSON Ignored in Git`)**：在 [.gitignore](file:///Users/huihui/Documents/qijiu-desktop-pet/.gitignore) 中添加了对 `docs/performance/raw/` 及 `docs/performance/*.json` 的忽略规则，并清除了现有原始采样 JSON 文件的 Git 索引追踪（本地物理文件保留），避免每次性能测试生成的大体积逐帧采样 JSON 对 Git 仓库与提交 Diff 造成污染。
- **启动缓存策略优化 (`Startup Cache Strategy Optimization`)**：优化了宠物窗体无条件清理缓存的旧有逻辑。现在启动时，仅在应用版本号 (`app.getVersion()`) 发生变更、进入开发模式 (`!app.isPackaged`)，或带有指定的 `--clear-cache` 命令行参数启动时，才会执行完整的 `session.clearCache()` 操作。这一优化显著提升了常规热启动场景下的性能，热启动中位数耗时降低约 39ms (提升 20%)，满足了性能优化目标。详见 [ADR-043](./docs/decisions/ADR-043-conditional-startup-cache-clearing.md)。
- **日语展示字体改为 Yuji Syuku (`Japanese Calligraphic Display Font`)**：日语界面的标题和交互展示文字改用带有传统书写笔势的 **Yuji Syuku**，正文继续使用 Shippori Mincho 以保持小字号清晰；字体按当前日语文案切片为本地 WOFF2，并随资源附带 SIL Open Font License 1.1 与版权声明，确保可安全随 Electron 安装包再分发。
- **马善政字体按需切片与全局内嵌 (`Ma Shan Zheng Font Subsetting & Embedding`)**：为保证各悬浮窗（如状态、番茄钟、城市设置、选肤等）标题的“水墨青玉书法”视觉体验在不同系统环境下的一致性，首次引入本地 `.woff2` 字体内嵌。通过编写定制脚本提取项目中真实使用的 1213 个独立中英文字符（闭集），将 5.6MB 的原版 `MaShanZheng-Regular.ttf` 极度压缩为仅 439KB 的切片版 WebFont，兼顾了开箱即用的视觉保真度与轻量化性能目标。
- **日文专属 Shippori Mincho 字体引入 (`Japanese Shippori Mincho Font Override`)**：由于“马善政”等中文书法字库普遍缺失日文假名，直接混排会导致 fallback 到系统字体而产生强烈的割裂感。现引入了带有古典墨晕质感的复古明朝体 **Shippori Mincho (しっぽり明朝)**。通过重新扫描所有包含平假名和片假名的本地化文本，提取并切片压缩，生成了仅 189KB 的专属日语字库，并通过 `:root:lang(ja)` CSS 选择器确保仅在日文环境下生效。
- **水墨青玉玻璃 UI 视觉精修 (`Xianxia Jade Glass Visual Refinement`)**：在不改变任何核心业务逻辑和 IPC 契约的前提下，对全局面板设计令牌与各子窗口 CSS 进行品质升华。`--panel-bg` 升级为双弥散渐变（青玉灵光 + 仙金隐光），`--panel-shadow` 增加多层内阴影（顶部亮白云光 + 底部青玉沉淀 + 内壁温润玉光），优化了标题阴影样式使其更加素雅；右键菜单悬浮态从 `padding-left` 改为 GPU 合成的 `translate3d` 硬件加速滑动并增加灵玉发光指示条，按压态优化为柔和弹性收缩；状态条进度槽加深凹槽质感、灵气光泽提亮；选肤卡片增加悬浮抬升与选中态青玉高光边框；城市输入框聚焦态增加青玉环形发光；番茄钟主按钮增加悬浮上浮与玉石发光，步进按钮增加按压收缩感。所有新增动效 100% 使用 `transform`/`opacity` GPU 合成属性，零新增 DOM 节点，零性能开销。
- **天气粒子层性能优化 (`Weather Particle Layer Performance Optimization`)**：针对基线采样证实的天气场景 CPU 超标（强风 CPU 增幅 +4.7pp），从 GPU 合成和 JS 脚本两个维度优化。CSS 方面移除风粒子的 `mask-image`、`filter: drop-shadow()` 和 `clip-path` 逐帧插值，改用 `opacity` + `transform` 组合实现进出场过渡，消除每帧 GPU 离屏面分配和重光栅化。JS 方面缓存 `normalizePets` 结果和 `layer.children` 引用、延迟 `distributeCount` 数组分配到状态确实变化后、新增位置 delta 检查避免无变化帧的冗余 DOM style 写入。风粒子视觉从硬边裁切改为柔和透明淡入淡出，其余天气场景不受影响。

### Security

- **渲染器内容安全策略加固 (`Renderer Content-Security-Policy Hardening`)**：为配合本地字体的加载，审查并加固了所有 `src/*.html` 文件的 `Content-Security-Policy`。在保持 `default-src 'none'` 拦截默认网络请求的前提下，通过显式声明 `font-src 'self'` 安全放行了同源本地字体资产，避免了因 CSP 拦截导致的隐式降级回退。
- **依赖漏洞修复 (`Dependency Vulnerability Fixes`)**：更新了 `electron-updater` 与 `brace-expansion`（由 `npm audit fix` 自动解决），修复了 `builder-util-runtime` 的跨源重定向凭据泄漏漏洞及 `brace-expansion` 的指数级时间膨胀 DoS 漏洞，消除了 GitHub Actions `Security audit` 步骤拦截的两个高危安全预警。

## [0.9.3] - 2026-07-21

### Added

- **巨石拆分回归行为测试补强 (`Monolith Refactor Regression Coverage`)**：为主进程巨石拆分后的关键路径新增黑盒行为测试，覆盖 `AppLifecycle` 的启动接线与退出清理、`FinalSaveService` 的最终保存 ACK/超时/重复关闭协议、`WeatherSyncController` 的异步设置竞争与禁用分支，以及 `MeetingDetectorController` 的会议隐藏回调与检测器重启清理；测试以注入替身驱动真实模块入口，不再依赖源码字符串位置。

### Fixed

- **Windows 多屏托盘重置位置修复**：重置坐标现在以主显示器对应的可行走区域为基准，不再按覆盖整个虚拟桌面的透明窗口比例计算；副屏位于主屏左侧、上侧或采用混合 DPI 时，两只角色都会回到主屏中部附近。
- **Windows 会议检测器进程查询误判修复 (`Meeting Detector Process Lookup Fix`)**：修复了在 Windows 平台下，由于系统繁忙导致会议进程查询命令（`tasklist` 或 `powershell`）超时或失败时，检测器会误判会议已结束，从而导致桌面宠物在 Teams 等会议中途突然解除隐藏的 Bug。现在命令失败时会正确返回未知状态 (`isUnknown: true`)，维持既有的隐藏状态，同时避免后台产生过多错误日志。

### Changed

- **刮风效果判定规则修改**：修改了刮风和起大风的判定条件。移除了对阵风 (Wind Gusts) 的依赖，现在的判定只受平均风速 (Wind Speed) 影响。平均风速 >= 19.8 km/h 才会触发刮风，>= 28.8 km/h 触发大风。
- **构建忽略规则更新**：将 `.claude/` 文件夹添加到了 `.gitignore` 中。

### Security

- **主窗口鼠标穿透 IPC 越权修复 (`Mouse Passthrough IPC Sender Authorization Fix`)**：修复了 `set-ignore-mouse-events` IPC 处理器缺乏发件方校验的问题（安全发现 `RAW-IPC-MOUSE-PASSTHROUGH`）。新增 `IpcSenderAuthorization.js` 专门负责纯辅助鉴权，强制要求调用该敏感 IPC 的发件方必须是 `mainWindow.webContents`。未授权渲染进程的篡改请求将被直接拒绝（静默 fail-closed），且不会扰乱既有的临时鼠标穿透租约恢复定时器；同时不影响主进程的冒烟测试 QA 入口。
- **构建脚本可信路径修复 (`Build Script Trusted Path Fix`)**：修复了 Windows 下的 `afterPack` 打包后置脚本中使用裸命令 `powershell.exe` 调用系统工具可能导致的环境变量注入风险（安全发现 `NAKED-EXEC-POWERSHELL`）。现在脚本会依次读取 `SystemRoot` 或 `windir` 环境变量，构造绝对路径后（例如 `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`）再执行，并配有可在非 Windows 环境下稳定模拟测试的确定性路径解析单元测试，没有可信路径回退时将主动报错，阻断不可信的构建流程。
- **依赖漏洞修复 (`Dependency Vulnerability Fixes`)**：更新了 `brace-expansion` (修复指数级时间膨胀导致的 DoS 漏洞) 和 `js-yaml` (修复二次时间复杂度导致的 CPU 耗尽漏洞) 等依赖项版本，解决了 GitHub Actions 的 Release Preflight 中 `npm audit` 拦截的两个高危安全预警。

## [0.9.2] - 2026-07-20

### Added

- **深夜梦话与双人联动机制 (`Sleep Dream Dialogues`)**：在深夜时段（00:00 - 04:59）的闲聊系统中加入了专属“梦话”池。现在宠物在深夜睡眠时有概率说梦话，好感度达到 80 以上时会触发更亲昵的专属梦话；当沈九触发特定梦话且岳七在场时，会通过异步延迟 (`setTimeout`) 触发岳七的梦中回应，实现双向梦境联动。

### Changed

- **app.js 渲染进程拆分 · Phase R4（收尾）：OfflineReturnSystem，app.js 收敛为组合根 (`Renderer Decomposition Phase R4`)**：新建 `src/systems/OfflineReturnSystem.js`（全局 class），承接离线回归结算统一入口 `handleOfflineReturn`（属性衰减 → 时辰计算 → 回归气泡 → 即时存档）、`saveCurrentState` 组合、macOS 睡眠/唤醒处理（`handleSystemSuspend`/`handleSystemResume`）、以及存档加载后的状态恢复（`applyLoadedState`：`lastVisibleTime` 恢复、`deserializePet`、超过 `CONFIG.DECAY_INTERVAL` 时结算离线衰减）。`lastVisibleTime` 状态整体迁入该类。为便于对“距离上次可见的真实时长 → 时辰数”这一核心数学做确定性单测，注入了可替换的 `now()` 时钟与 `isDocumentVisible()` 查询（默认分别为 `Date.now`/`document.visibilityState`）。app.js 现在只保留 `onSystemSuspend`/`onSystemResume`/`onSaveBeforeQuit` 三行委托订阅，gameLoop 内的巨大 `deltaMs` 时间跳变分支与自动保存均改为调用 `offlineReturnSystem.handleOfflineReturn()`/`offlineReturnSystem.saveCurrentState()`；存档加载流程简化为 `applyLoadedState(savedState)` + 条件性 `pets.forEach(keepPetReachable)`，`window.__DEBUG_*` 调试钩子按计划全部原地保留在 app.js。新增 `test/offlineReturnSystem.test.js`（17 条行为测试，覆盖时辰结算数学、用户在场/离场分支、i18n 回归文案回退链、挂起/恢复、存档加载三条路径）；`test/finalSaveBeforeQuit.test.js` 的 `renderer registers saveCurrentState` 用例更新为断言新的委托订阅写法与 `OfflineReturnSystem.saveCurrentState()` 的存在。`test/petVisibilityDiagnostics.test.js` 无需改动（`__DEBUG_VISIBILITY` 逻辑未搬迁）。至此渲染进程拆分 Phase R1–R4 全部完成，`src/app.js` 从 906 行收敛至 578 行的组合根：只做系统实例化 + IPC 订阅 + 精简后的 `gameLoop`；根据计划，gameLoop 内的天气/移动/养成/交互更新与渲染调用有意保留在 app.js 未进一步拆分（`InteractionPresenter` 抽取评估为收益递减，予以保留）。`<script>` 标签新增 `systems/OfflineReturnSystem.js`，插入在既有系统脚本之后、`app.js` 之前；app.js 引用版本号按约定升至 `?v=7`。IPC 通道名、store key、payload 结构、离线衰减与时辰计算数学、定时器间隔均未改变，`npm test`（601 用例全绿）与 `npm run qa:electron:smoke` 均通过。
- **app.js 渲染进程拆分 · Phase R3：BreakReminderPresenter + AmbientDialogueSystem (`Renderer Decomposition Phase R3`)**：新建 `src/ui/BreakReminderPresenter.js`（全局 class），承接久坐提醒展示全套——瞬移双人到主显示器 walkArea 中心并面对面站定、暂停移动、按 300ms/800ms 错峰显示气泡、20 秒自动消失（`dismiss()`）、点击消失，暴露 `isActive()` 供 app.js 的点击处理与 gameLoop 判断。新建 `src/systems/AmbientDialogueSystem.js`，承接深夜梦话（`showNightDream`，含沈九→岳七的联动梦话延迟回应）与游戏循环内原本内联的状态警告/随机闲聊双计时器，收敛为单一 `update(deltaMs)` 入口。两个新类的 `DIALOGUES` 依赖均以 `getDialogues: () => DIALOGUES` 实时访问器形式注入（而非构造时快照），因为 `initDialogues()` 会在语言切换时整体重新赋值 `window.DIALOGUES`，快照会导致切换语言后台词停留在旧语言；`window.t` 同理以 `t: (key) => window.t(key)` 转发函数注入。新增 `StageGeometry.getWalkAreas()`（提取自原先重复出现的 `movementSystem ? movementSystem.getWalkAreas() : screenInfo.walkAreas` 三元表达式），供 `BreakReminderPresenter` 复用。app.js 消灭 `breakReminderActive`/`breakReminderDismissTimer`/`chatterTimer`/`statWarningTimer`/`showNightDream`/`dismissBreakReminder`/`handleBreakReminderTriggered` 七处闭包状态与函数，`window.__DEBUG_BREAK_REMINDER.trigger` 与 gameLoop 中的暂停判断均改为委托 `breakReminderPresenter`；皮肤切换与久坐提醒共用的“清除互动覆盖层”逻辑收敛为具名函数 `clearInteractionOverlay()`（原先在 `SkinSwitchController` 构造参数里内联的等价箭头函数改为引用该具名函数，行为不变）。新增 `test/breakReminderPresenter.test.js`（11 条行为测试，覆盖暂停/并发触发防抖/主显示器定位/回退坐标/错峰气泡/20秒自动消失/点击消失）与 `test/ambientDialogueSystem.test.js`（10 条行为测试，覆盖计时器播种/状态警告候选筛选/时段闲聊分支/深夜梦话回退与联动回应）；`test/breakReminder.integration.test.js` 的 `appSource` 按计划改为 app.js + `BreakReminderPresenter.js` 拼接读取，字符串断言同步更新为新的方法名（`handleTriggered`/`dismiss`/`breakReminderPresenter.isActive()`）。`<script>` 标签新增 `ui/BreakReminderPresenter.js`、`systems/AmbientDialogueSystem.js`，均插入在既有系统/UI 脚本之后、`app.js` 之前；app.js 引用版本号按约定升至 `?v=6`。IPC 通道名、payload 结构、久坐提醒展示节奏（300ms/800ms/20000ms）、闲聊/状态警告触发概率与时间窗口均未改变，`npm test`（584 用例全绿）通过。
- **app.js 渲染进程拆分 · Phase R2：StageGeometry + SkinSwitchController (`Renderer Decomposition Phase R2`)**：新建 `src/systems/StageGeometry.js`（全局 class，deps 注入 `getMovementSystem()`/`getPets()`），承接 `screenInfo` 状态持有与全部几何查询——`applyScreenInfo`（原 `onScreenInfo` 回调体，含 `taskbarPlatforms`/`walkAreas`/`displays` 归一化与宠物越界修正）、`getWalkAreaForPoint`、`getVisualScaleForPoint`/`getVisualScaleForPet`、`getWeatherEffectScale`、`getMenuBoundsForPet`、`keepPetReachable`。app.js 现在只保留 `window.electronAPI.onScreenInfo((info) => stageGeometry.applyScreenInfo(info))` 一行订阅并委托，原先分散的 `screenWidth`/`screenHeight`/`screenInfo` 三个可变闭包变量全部消灭，统一读写 `stageGeometry.width`/`stageGeometry.height`/`stageGeometry.screenInfo`。新建 `src/systems/SkinSwitchController.js`，承接皮肤切换编排全套——并发切换防抖（`skinSwitchInProgress`）、未知皮肤 ID 回退 default、切换前清除互动覆盖层（`clearInteractionOverlay` 回调）、`skinManager.applySkin` 调用、`electronAPI.setCurrentSkin` 回写与 `saveCurrentState` 持久化回调；app.js 内的 `refreshAvailableSkins`/`applySkinById` 全部改为调用 `skinSwitchController.refreshAvailableSkins()`/`skinSwitchController.applySkinById()`。两个新文件均遵循 ADR-042 的“全局 class + 底部双导出守卫”模式，`<script>` 标签插入在 `ui/WeatherParticleLayer.js` 之后、`app.js` 之前；app.js 引用版本号按约定升至 `?v=5`。新增 `test/stageGeometry.test.js`（10 条几何计算行为测试）与 `test/skinSwitchController.test.js`（8 条皮肤切换行为测试）。`test/skinRendererIntegration.test.js`、`test/windowAwarenessRendererIntegration.test.js` 按计划更新为读取新文件源码（保留脚本加载顺序断言）。IPC 通道名、payload 结构与皮肤切换/多屏几何行为均未改变，`npm test`（564 用例全绿）通过。
- **app.js 渲染进程拆分 · Phase R1：i18n helpers (`Renderer Decomposition Phase R1`)**：遵循 ADR-042 记录的渲染进程“全局 class/对象 + 底部双导出守卫”拆分模式，新建 `src/i18nHelpers.js`（全局 `I18nHelpers` 对象，`<script>` 标签插入在 `data/dialogues.js` 之后、`app.js` 之前），承接 `getI18nDictionaries`/`translateUi`/`getI18nUi`/`applyI18n` 四个纯函数（locale → zh → key 回退链与 `[data-i18n]` DOM 应用逻辑）。`src/app.js` 现在只保留 `window.t`/`window.I18N_UI` 的接线与 `updateI18nRefs`，两处 `onLocaleChange` 监听器均改为调用 `I18nHelpers.*`。`test/i18nFallback.test.js` 按计划转为行为测试：直接 `require('../src/i18nHelpers')` 并在 `global.I18N` 上打桩，断言回退链的三个层级（locale 命中 / 回退 zh / 回退 key），删除了原先对 `app.js` 源码字符串的断言。IPC、store key、i18n 回退语义与所有既有行为均未改变，`npm test`（新增 2 条行为测试）全绿。app.js 引用版本号按约定升至 `?v=4`。
- **AppLifecycle 巨石拆分 · Phase 8（收尾）：PetWindow + FinalSaveService，AppLifecycle 收敛为薄编排层 (`AppLifecycle Decomposition Phase 8`)**：新建 `src/main/windows/PetWindow.js`（`init(deps)` 模式，deps 注入 `DisplayService`、`WindowAwarenessService`、`PetVisibilityService`、`MeetingDetectorController`、`WeatherSyncController`；`windowManager`/`citySettingWindowModule` 沿用既有窗口模块直接引入的约定），承接主宠物透明窗口的 `createWindow`、置顶守卫（`keepPetWindowOnTop`/`startKeepOnTopWatcher`）、鼠标穿透（`setPetWindowMousePassthrough` + `set-ignore-mouse-events` IPC）与二次启动唤回（`showExistingInstance`）。新建 `src/main/services/FinalSaveService.js`，承接退出前最终保存协议全套（`requestRendererFinalSave`/`installFinalSaveBeforeClose`/`FINAL_SAVE_TIMEOUT_MS` 及 `allowMainWindowClose`/`finalSaveInProgress`/`finalSaveRequestId` 状态）。`WeatherSyncController.init()` 末尾补充一次同步的持久化设置加载（`weatherSyncSettings = getStoredWeatherSyncSettings()`），使早于渲染进程加载完成的托盘/城市设置读取也能反映持久化偏好，弥合了 Phase 7 遗留的过渡期 bootstrap 变量在 `createWindow()` 随本阶段下沉后失去归属的缺口；`PetWindow.js` 的 `did-finish-load` 处理器相应改为读取 `WeatherSyncController.getWeatherSyncSettings()` 的实时值触发首次同步，而非传递一份可能过期的启动期快照。**AppLifecycle.js 终态收敛至 252 行**：仅保留顶部 `require`、`protocol.registerSchemesAsPrivileged`、`configureChromiumMemoryBudget`、`disableApplicationMenu`、`app.openSkinSelectorForQA` QA 钩子，以及 `class AppLifecycle.init()` 中 `second-instance`/`before-quit`/`window-all-closed` 三个应用级事件与 `whenReady` 内按依赖顺序对各模块 `init(deps)` 的编排调用——内部零 `ipcMain` 调用、零业务函数、零模块级可变状态。`trayManager.init` 的 36 个回调依赖对象形状保持冻结，仅将背后实现重新指向各下沉模块。因 `createWindow()`（及其 `did-finish-load` 处理器）整体迁移至 `PetWindow.js`，`test/weatherSyncStartup.test.js`、`test/mainMeetingDetector.test.js` 中两处依赖“同文件内先后位置”的字符串断言按新的跨文件架构重写为等价的行为不变式（前者验证 `WeatherSyncController.init()` 早于窗口创建、真正的天气同步仅在 `did-finish-load` 内触发；后者验证会议检测器启动调用仍处于 `did-finish-load` 处理器体内）；`test/finalSaveBeforeQuit.test.js` 的 `read()` 目标追加 `FinalSaveService.js`/`PetWindow.js`。消灭了 `AppLifecycle.js` 中 `keepOnTopTimer`、`mousePassthroughResetTimer`、`allowMainWindowClose`、`finalSaveInProgress`、`finalSaveRequestId`、`weatherSyncSettings`（过渡期变量）六个模块级全局状态，以及历史遗留的 `AUTO_LAUNCH_KEY`/`DEFAULT_AUTO_LAUNCH`/`LOGIN_ITEM_NAME`/`fs` 等死代码。IPC 通道名、store key、payload 结构、定时器间隔与置顶/穿透/退出保存行为均未改变，`npm test`（543 用例全绿）与 `npm run qa:electron:smoke` 均通过。至此 AppLifecycle.js 巨石拆分 Phase 1–8 全部完成。
- **AppLifecycle 巨石拆分 · Phase 7：WeatherSyncController + BreakReminderController (`AppLifecycle Decomposition Phase 7`)**：新建 `src/main/services/WeatherSyncController.js`（`init(deps)` 模式，依赖 `windowManager`、`trayManager`、`StoreManager`；勿与根目录已有的 `weatherSyncService.js` 网络请求/清洗服务混淆），承接天气同步设置存取（`getStoredWeatherSyncSettings`/`saveWeatherSyncSettings`）、周期同步定时器（`startWeatherSync`）、设置变更编排（`updateWeatherSyncSettings`）、`store.onDidChange(weatherSyncSettings)` 订阅，以及 `get-city-settings`/`set-city-name` 两个城市设置 IPC；`close-city-setting-window` handler 按 `StatusWindow` 既有模式并入 `src/main/windows/CitySettingWindow.js` 的 `init()`。新建 `src/main/services/BreakReminderController.js`（`init(deps)` 模式，依赖 `ipcMain`、`StoreManager`、`PetVisibilityService`、`WindowAwarenessService`、`windowManager`），承接久坐提醒服务生命周期、`presentationGuard` 接线、`powerMonitor` 的 `lock-screen`/`suspend`/`unlock-screen`/`resume` 四个事件（含 macOS 睡眠时间戳记录与 `system-suspended`/`system-resumed` 广播）、`break-reminder-dismissed` IPC，并导出 `BREAK_REMINDER_TRAY_INTERVALS` 常量及开关/间隔/service 的存取器。`trayManager.init` 依赖对象中 6 个久坐提醒回调与 3 个天气同步回调全部重指向两个新模块，deps 对象形状保持冻结。`AppLifecycle.js` 中仅保留一个过渡期的 `weatherSyncSettings` 局部变量（用于 `whenReady` 初次加载赋值与 `createWindow()` 的 `did-finish-load` 首帧 bootstrap 调用两处字面量调用点，兼容 `test/weatherSyncStartup.test.js` 的源码位置断言），计划在 Phase 8 `createWindow()` 一并下沉至 `PetWindow.js` 时彻底消灭。消灭了 `AppLifecycle.js` 中 `breakReminderService`、`breakReminderEnabled`、`breakReminderIntervalMinutes`、`suspendTimestamp`、`weatherSyncIntervalTimer`、`weatherSyncSettingsUpdateId` 六个模块级全局状态。同步更新了两处测试：`test/breakReminder.integration.test.js` 中 `require('../../breakReminderService')`/`require('../../presentationGuard')` 的相对路径断言因文件下沉多一级目录改为 `require('../../../...')`；`test/citySettingTray.test.js` 的 `set-city-name` handler 体提取逻辑从要求 `\n});` 位于列 0 改为容忍任意缩进（改用正则查找最近的闭合块），因为该 handler 现在嵌套在 `WeatherSyncController.init()` 内部而非模块顶层。IPC 通道名、store key、payload 结构、久坐提醒间隔选项与天气同步行为均未改变，`npm test` 与 `npm run qa:electron:smoke` 均通过。
- **AppLifecycle 巨石拆分 · Phase 6：PomodoroService (`AppLifecycle Decomposition Phase 6`)**：新建 `src/main/services/PomodoroService.js`（`init(deps)` 模式，依赖 `SkinService`、`PetVisibilityService`、`pomodoroWindowModule`、`windowManager`、`trayManager`、`StoreManager`），承接番茄钟会话状态机全套——`pomodoroSystem`/`pomodoroTickTimer`/`cachedPomodoroAssets`/`cachedPomodoroAssetsSkinId` 四个模块级状态、`getStoredPomodoroMinutes`/`savePomodoroMinutes`/`getPomodoroAssets`/`getPomodoroSnapshot`/`sendPomodoroState`/`startPomodoroTicker`/`stopPomodoroTicker`/`startPomodoroSession`/`stopPomodoroSession`，并导出 `getPomodoroSystem()`。`getPomodoroAssets` 内延续 Phase 2 引入的局部 `const currentSkinId = ...` 别名手法，保持 `resolvePomodoroAsset(currentSkinId, 'left_cultivate.webp')` 等既有调用形态不变，兼容 `test/pomodoroTray.test.js` 的字面量字符串断言。`trayManager.init` 的 `getPomodoroSnapshot` 与 `SkinService.init`/`pomodoroWindowModule.init` 的 `sendPomodoroState`/`getPomodoroSystem`/`startPomodoroSession`/`stopPomodoroSession`/`getPomodoroSnapshot` 均重指向新模块，deps 对象形状保持冻结。消灭了 `AppLifecycle.js` 中 `pomodoroSystem`、`pomodoroTickTimer`、`cachedPomodoroAssets`、`cachedPomodoroAssetsSkinId` 四个模块级全局状态。IPC 通道名、payload 结构、番茄钟 tick 间隔与专注隐藏/恢复行为均未改变，`npm test` 全绿。
- **AppLifecycle 巨石拆分 · Phase 5：PetVisibilityService + MeetingDetectorController (`AppLifecycle Decomposition Phase 5`)**：新建 `src/main/services/PetVisibilityService.js`，承接桌宠可见性状态机全套——`petHidden`/`meetingHidden`/`pomodoroPetHidden`/`isPaused`/`pomodoroFocusSnapshot` 五个状态、`isPetCurrentlyHidden`/`getPetVisibilityState`/`sendPetVisibility`/`showPetManually`/`hidePetManually`/`hidePetForMeeting`/`showPetAfterMeeting`/`enterPomodoroPetFocus`/`restorePomodoroPetFocus`/`setPaused`（吸收原先由 `AppLifecycle` 传给 `trayManager` 的 `setIsPaused` 闭包）以及 `get-pet-visibility-state` IPC，严格保持隐藏原因优先级 `manual > meeting > pomodoro` 与既有 payload 字段不变。该模块刻意不直接引入 Electron 模块——`ipcMain`、`windowManager`、`trayManager` 全部经注入的 `deps` 触达，使其成为首个可被 `node --test` 直接加载做行为级单测的主进程状态模块；新增 `test/petVisibilityService.behavior.test.js`（13 个用例），用 stub deps 覆盖 manual/meeting/pomodoro 三来源并存时的优先级仲裁、逐一解除后的状态流转，以及番茄钟专注进入/恢复时对暂停状态快照的正确回放。新建 `src/main/services/MeetingDetectorController.js`，承接 `meetingDetector` 生命周期（`startMeetingDetector`/`stopMeetingDetector`），deps 注入 `PetVisibilityService` 的 `hidePetForMeeting`/`showPetAfterMeeting` 作为会议开始/结束回调。`trayManager.init` 依赖对象中 `getIsPaused`、`getPomodoroPetHidden`、`setIsPaused`、`isPetCurrentlyHidden`、`showPetManually`、`hidePetManually` 六个回调重指向新模块，deps 对象形状保持冻结。消灭了 `AppLifecycle.js` 中 `petHidden`、`meetingHidden`、`isPaused`、`pomodoroFocusSnapshot`、`pomodoroPetHidden`、`meetingDetector` 六个模块级全局状态。IPC 通道名、payload 结构与可见性/暂停/会议检测行为均未改变；`test/mainMeetingDetector.test.js` 中对 `require('../../meetingDetector')` 的字面路径断言随文件下沉至 `services/` 目录相应更新为三级相对路径，`npm test` 全绿。
- **AppLifecycle 巨石拆分 · Phase 4：DisplayService + WindowAwarenessService (`AppLifecycle Decomposition Phase 4`)**：新建 `src/main/DisplayService.js`（`init(deps)` 模式，依赖 `windowManager`、`trayManager`），承接多屏几何全套——虚拟桌面边界计算、屏幕信息广播（`sendScreenInfo`）、宠物窗口锁定/适配（`lockPetWindowToBounds`/`fitWindowToAllDisplays`）、跨屏迁移（`migrateWindowToDisplay`）、拖拽跨屏轮询（`startDragPoll`/`stopDragPoll`），以及 `request-window-migration`/`drag-started`/`drag-ended` 三个 IPC；同时把 `getActiveWindowDisplays`、`getActiveWindowMainBounds` 一并收进本模块，消除了它们与 `displayFitScheduler` 之间原有的跨模块循环依赖。新建 `src/main/services/WindowAwarenessService.js`，承接活动窗口采样器生命周期、窗口感知开关状态及 `get-active-window-info` IPC，通过注入的 `getActiveWindowDisplays`/`getActiveWindowMainBounds`（由 `DisplayService` 提供）驱动采样，并导出 `getLastPayload()`/`isEnabled()` 供 `presentationGuard` 与托盘菜单查询。`trayManager.init` 依赖对象中 `getCurrentPetDisplay`、`migrateWindowToDisplay`、`getWindowAwarenessEnabled`、`setWindowAwarenessEnabled` 四个回调重指向新模块，deps 对象形状保持冻结。消灭了 `AppLifecycle.js` 中 `currentPetDisplay`、`dragPollTimer`、`lastDisplaysState`、`displayFitScheduler`、`activeWindowSampler`、`windowAwarenessEnabled` 六个模块级全局状态。IPC 通道名、payload 结构、多屏适配与窗口感知采样行为均未改变；`test/mainWindowAwareness.test.js` 中两条对 `require('../../activeWindowProvider')`/`require('../../activeWindowAwareness')` 的字面路径断言随文件下沉至 `services/` 目录相应更新为三级相对路径，`npm test` 全绿。
- **AppLifecycle 巨石拆分 · Phase 3：LocaleService + StorageIpc (`AppLifecycle Decomposition Phase 3`)**：新增 `src/main/services/LocaleService.js`（`init(deps)` 模式，依赖 `windowManager`、`skinSelectorWindowModule`、`trayManager`），承接当前语言状态、启动时的持久化语言加载与自动检测、`get-locale`/`set-locale` IPC 及跨窗口 `locale-changed` 广播；新增 `src/main/services/StorageIpc.js`，承接 electron-store key 安全白名单及 `save-data`/`load-data`/`set-auto-launch`/`get-auto-launch` IPC；新增 `src/main/constants.js` 集中管理 `LOCALE_KEY`、`BREAK_REMINDER_STORE_KEY`、`POMODORO_LAST_MINUTES_KEY` 等跨模块共享的 store key 常量。同时彻底删除 `AppLifecycle.js` 中的 `store` 模块级全局变量，所有读写点改为按需调用 `StoreManager.getStore()`。IPC 通道名、payload 结构与语言切换/存储行为保持不变，`npm test` 与 `npm run qa:electron:smoke` 均通过。
- **AppLifecycle 巨石拆分 · Phase 2：SkinService (`AppLifecycle Decomposition Phase 2`)**：新增 `src/main/services/SkinService.js`（`init(deps)` 模式，依赖 `windowManager`、`skinSelectorWindowModule`、`trayManager`、`sendPomodoroState` 访问器），承接皮肤显示名/画师名多语言映射、可用皮肤扫描与 TTL 缓存、皮肤画廊数据构建、选肤器请求鉴权与预览/取消流程、番茄钟素材皮肤解析，以及全部 8 个皮肤相关 IPC handler（`get-available-skins`、`get-skin-gallery-items`、`set-current-skin`、`select-skin`、`preview-skin`、`confirm-skin`、`cancel-skin`、`close-skin-selector`）。消灭了 `AppLifecycle.js` 中的 `currentSkinId` 及皮肤扫描缓存两个模块级全局状态；`app.openSkinSelectorForQA` 这一 Playwright 冒烟测试钩子继续保留在 `AppLifecycle` 引导层并补充说明注释。IPC 通道名、payload 结构与选肤行为保持不变，`npm test` 与 `npm run qa:electron:smoke` 均通过。
- **AppLifecycle 巨石拆分 · Phase 1：叶子窗口下沉 (`AppLifecycle Decomposition Phase 1`)**：遵循 ADR-042 记录的 `init(deps)` 依赖注入模式，将更新进度窗口（显示/进度更新/关闭）从 `AppLifecycle.js` 抽取为独立的 `src/main/windows/UpdateProgressWindow.js`，`updateManager` 的 `updateProgressUi` 接线改为调用该模块；同时把状态窗口桥接层（`lastStatusWindowData` 状态、`show/update/hide/resize` 四个函数及对应的 `ipcMain.on` 监听）并入既有的 `src/main/windows/StatusWindow.js`，原先由 `AppLifecycle` 注入的 `sendStatusWindowData` 依赖收敛为模块内部函数。IPC 通道名、payload 结构、窗口尺寸与置顶行为均未改变，`npm test` 全绿。
- **统一主进程测试源码 corpus，为巨石文件拆分铺路 (`Source Corpus Test Helper`, ADR-042)**：新增 `test/helpers/sourceCorpus.js`，提供 `readMainProcessSource()`（递归拼接 `main.js` 与 `src/main/` 下全部 `.js` 文件，按路径确定性排序）与 `read(relativePath)` 两个统一入口，并将 `mainMeetingDetector`、`mainMemoryBudget`、`mainMousePassthrough`、`mainApplicationMenu`、`mainWindowAwareness`、`windowAwarenessControls`、`petVisibilityDiagnostics`、`weatherSyncStartup`、`breakReminder.integration`、`playwrightElectronSmoke`、`citySettingTray`、`pomodoroTray`、`skinTray` 等 13 个原先手写拼接 `main.js + AppLifecycle.js + TrayManager.js` 做字符串/正则断言的测试统一改用该 helper（顺带消灭了 `citySettingTray`/`pomodoroTray` 中重复读取 `TrayManager.js` 的历史遗留问题）。此举使这些测试与被断言逻辑的具体文件位置解耦，为后续按 ADR-042 记录的 `init(deps)` 模块模式分阶段拆分 `AppLifecycle.js` 与 `src/app.js` 两个巨石文件扫清测试层面的阻力。本次为纯测试基础设施调整，零生产代码变更，`npm test` 全绿。
- **测试覆盖率全面提升 (`Test Coverage Hardening`)**：遵循 TDD 规范，为 `PetRenderer.js`、`InteractionSystem.js`、`protectedAssetProtocol.js`、`activeWindowAwareness.js`、`meetingDetector.js` 及 `check_adrs.js` 补充了大量的边缘场景和异常处理单元测试，修复了多处未覆盖的防御性编程死角与 Mock 漏洞。目前项目所有源文件代码测试行覆盖率均已达到 90% 以上，进一步保障了重构与后续迭代的稳定性。
- **替换托盘菜单恢复走动 Emoji**：将托盘菜单中“恢复走动”的黄头发小人 Emoji (`🚶`) 替换为代表亚洲人特征的黑头发小人 Emoji (`🚶🏻‍♂️`)，以更契合修仙主题与角色设定。
- **主进程架构重构与模块化 (`Main Process Modularization`)**：对 `main.js` 进行了深度的结构性拆分，将其核心逻辑抽取至独立的专责模块中。提取出 `WindowManager` (负责所有子窗口的生命周期)、`TrayManager` (管理系统托盘及国际化菜单)、`IpcRouter` (集中注册和调度所有 IPC 事件)，以及 `StoreManager`、`AutoLaunchService`，并将应用生命周期 (如 `app.whenReady`) 收敛至全新的 `AppLifecycle` 模块。重构后，`main.js` 代码行数由 2500 行左右精简至 30 行以内，彻底消除了早期的意大利面条式代码结构，极大提升了代码可读性与后续维护的扩展能力。（注：模块拆分过程中引入了多处功能回归——番茄钟 IPC 契约、状态窗口、选肤失焦回退、退出保存、托盘提醒间隔等——已在下方 `Fixed` 中逐项修复并补充回归测试。）
- **极简高密版 Agent 规范与专属维护技能更新 (`High-Density Guidelines Pruning`)**：遵循“注意力中转衰减 (`Lost in the Middle`)”与“上下文窗口大小不等于注意力预算 (`Context Window ≠ Attention Budget`)”核心原则，对 `AGENTS.md` 和 `.agents/skills/desktop-pet-maintenance/SKILL.md` 进行了分层收敛与高密压缩重构。剔除冗长的叙事说明与非本质流水账，用精简口令严格固化三大底层防线：在主进程选肤鉴权收紧时明确定位并保留 `app.openSkinSelectorForQA` 原生入口以防 E2E 冒烟测试死锁；在解析天气接口和地理编码数值时强制使用 `firstFiniteNumber` 防止空值被 `Number()` 误转为零；针对 `pet-asset://` 加密资源协议要求二级窗体同步复查 CSP `img-src`；同时将 `retention-days: 7` 与 `# noinspection` 等 CI 细节收敛至专属技能，使全局规范保持高轻量与高抗回归能力。

### Fixed

- **番茄钟窗口 IPC Payload 解析与响应封装修复 (`Pomodoro IPC Payload Fix`)**：修复了重构后 `PomodoroWindow.js` 中对 `pomodoro-start` 参数解构错误（将 `minutes` 错误解构为 `{ workDuration, breakDuration }`）以及异步调用 `startPomodoroSession` 的缺失，同时统一了其 IPC 响应的数据封装结构 `deps.createIpcSuccess(deps.getPomodoroSnapshot())`。
- **选肤窗口失焦回退丢失及遗留死代码通道修复 (`Skin Selector Blur & Dead IPC Fix`)**：修复了 `SkinSelectorWindow.js` 中丢失的 `on('blur')` 窗口事件导致点击窗外不再回退原皮肤的 bug；补充了窗口打开时的数据重置调用 `sendSkinSelectorData({ isInitialLoad: false })`；并清理了重构残留的与 `AppLifecycle.js` 完全脱节的无效 IPC 通道注册。
- **废弃路由节点文件清理 (`Dead IpcRouter Cleanup`)**：清理了重构后被遗忘的 `src/main/IpcRouter.js` 空壳文件，并修复了 `AppLifecycle.js` 中漏注 `ipcMain.on('save-before-quit-complete')` 导致的退出强行卡顿 2.5 秒（`Timed out waiting for renderer final save`）的严重缺陷。
- **托盘菜单助手方法导出修复 (`Tray Helper Export Fix`)**：修复了 `AppLifecycle.js` 调用更新进度 `setUpdateProgress` 时，由于 `TrayManager.js` 漏导出 `trayText` 助手方法而引发的潜在错误。
- **启动延迟与定时提醒硬编码剔除 (`Startup Delay & Constant Fix`)**：去除了 `app.whenReady` 中的无厘头 500ms 强制 `setTimeout(createWindow, 500)` 延迟调用；并将 `AppLifecycle.js` 里硬编码的久坐提醒时间枚举恢复为从配置获取的 `BREAK_REMINDER_TRAY_INTERVALS` 常量。
- **暂停走动 `applyPauseState` ReferenceError 修复 (`Pause State Reference Fix`)**：修复了在托盘菜单点击“暂停走动”时，由于重构删除了旧版的 `applyPauseState` 函数而抛出的 `ReferenceError` 异常；改为直接通过 IPC 向渲染进程发送 `toggle-pause` 指令。
- **选肤窗口 `getSkinGalleryItems` 重复键与 ReferenceError 崩溃 (`Skin Gallery Duplicate Keys & ReferenceError`)**：修复了重构后在 `src/main/AppLifecycle.js` 的 `getSkinGalleryItems()` 函数中存在对象字面量重复键（`skinIds`、`currentSkinId`）以及引用已不存在模块级变量 `skinSelectorOriginalSkinId` 导致的运行时 `ReferenceError` 崩溃。该漏洞在打开选肤窗口触发 `get-skin-gallery-items` IPC 时立刻崩溃。
- **移除 `AppLifecycle` 中残留的 `setPomodoroAlwaysOnTop` 死代码 (`Dead Code Cleanup`)**：移除了 `src/main/AppLifecycle.js` 中从未被调用/导出的 `setPomodoroAlwaysOnTop` 及 `applyPomodoroWindowPinState` 函数，其中包含对函数返回值赋值的无效语句（严格模式下 `ReferenceError`）。番茄钟置顶状态的实际 IPC 处理已由 `src/main/windows/PomodoroWindow.js` 正确接管。
- **窗口模块依赖注入补全 (`Window Module Dependency Wiring`)**：补全了两处随上述修复暴露的依赖缺失——`statusWindowModule.init` 未传入 `refreshTrayMenu`（状态窗口关闭时 `deps.refreshTrayMenu()` 抛 `TypeError`），`pomodoroWindowModule.init` 未传入 `initStore`（打开番茄钟窗口时 `deps.initStore()` 抛 `TypeError` 致窗口打不开）。并新增 `test/statusWindowRegression.test.js` 及番茄钟 IPC 契约、退出保存监听、久坐提醒间隔的回归断言以固化上述修复。
- **状态窗口 `createStatusWindow` 引用缺失及尺寸异常修复 (`Status Window Reference & Dimensions Fix`)**：修复了 `src/main/AppLifecycle.js` 中 `showStatusWindow` 直接调用裸函数 `createStatusWindow()` 导致的 `ReferenceError`，改为使用 `statusWindowModule.openStatusWindow()`；并修复了 `StatusWindow.js` 被错误截断至 160x180 的窗口尺寸（恢复为 400x460）以及丢失的 `status-window-closed` 关闭事件回传。
- **选肤窗口 macOS SIGSEGV 崩溃修复 (`Skin Selector macOS SIGSEGV Crash`)**：修复了在 macOS 上打开选肤窗口时因 `BrowserWindow` 配置与原生交互冲突导致的段错误 (`SIGSEGV`)。具体措施：移除窗口创建后立即调用 `setAlwaysOnTop`/`setVisibleOnAllWorkspaces`（已由构造器 `alwaysOnTop: true` 覆盖，且 `visibleOnFullScreen` 同步调用在 macOS 上已知会触发 SIGSEGV）；规范化窗口属性（移除 `hasShadow: false`、`skipTaskbar: true`、`resizable: false` 等易与 macOS 窗口管理器冲突的标记）；将皮肤数据发送从即时 + `did-finish-load` 双发改为仅在 `did-finish-load` 后发送，避免在渲染进程就绪前操作 `webContents`。
- **深夜梦话触发条件修复 (`Night Dream Dialogue Trigger Fix`)**：修复了在深夜时段中，即使宠物在走动（非睡眠状态）或者被玩家主动左键点击时，也会不符合常理地弹出梦话的逻辑错误。现在梦话机制已被独立提取，并严格限制仅在宠物处于 `idle` 状态（即视觉上表现为睡眠状态 😴）时触发，否则正确回退为常规闲聊。
- **macOS 修仙状态窗口关闭按钮点击穿透修复 (`Status Window macOS Hit Test`)**：修复在 macOS 环境下，修仙状态独立面板右上角关闭按钮（`.status-close`）因处在可拖拽区域 (`-webkit-app-region: drag`) 的 Flex 容器内，导致点击事件被原生系统拦截失效的问题。通过为 `app-region: no-drag` 元素显式添加 `position: relative` 和 `z-index: 10` 创建独立层叠上下文，并配合禁用文本选中，恢复其在 macOS 下的正常点击响应能力。
- **依赖与传参冗余清理 (`Dependency & Argument Redundancy Cleanup`)**：清理了 `AppLifecycle.js` 中重复导入的 `require('../data/i18n')`，以及在初始化托盘管理器时多余的 `I18N` 参数传递，保证模块职责单一。
- **暂停事件双发修正 (`Pause Toggle Duplicate Fix`)**：去除了 `TrayManager.js` 中越权直接使用 `windowManager.mainWindow.webContents.send` 派发 `toggle-pause` 的代码，统一由生命周期回调函数 `deps.setIsPaused` 处理，避免事件双发。
- **AST 静态分析测试套件适配 (`AST Static Analysis Test Suite Fixes`)**：修复了在删除废弃路由文件 `IpcRouter.js` 并移除 `app.whenReady` 中的 `setTimeout` 硬编码后，部分依赖 `mainSource.indexOf` 源码扫描的单元测试 (`mainApplicationMenu.test.js`, `weatherSyncStartup.test.js` 等) 发生的失败，确保了持续集成链路 100% 通过。
- **临时脚本目录清理 (`Scratch Script Cleanup`)**：彻底清理了重构期间由于使用多次 Codemod 工具而残留在 `scratch/` 目录中的 56 个无用一次性代码替换脚本，仅保留了具有参考价值的 `old_main.js`。

## [0.9.1] - 2026-07-16

### Added

- 增加可版本控制的项目维护技能，统一约束发版、自动更新、窗口显示、IPC、皮肤管线和回归验证流程。

### Changed

- **GitHub Actions Artifact 保留周期优化 (`Actions Quota Optimization`)**：为 `.github/workflows/build-installer.yml` 中的 Windows 与 macOS `actions/upload-artifact` 构建产物上传步骤配置 `retention-days: 7`，将 Workflow Artifact 默认 90 天保留时长缩短至 7 天，避免大体积二进制构建包长期累积占用 GitHub Storage 存储空间与额度。
- **Agent 指令与开发规范自演进 (`SkillOpt Iteration`)**：利用 SkillOpt 机制对历史交互日志进行高频任务和报错模式挖掘，对 `AGENTS.md` 和 `.geminirules` 进行了全面优化更新：新增“多步骤重构与连锁回归测试验证”的强强制约束闭环 (`Goal-Driven Protocol`)；补充了 macOS Dark Wake 休眠唤醒时间突增校验、macOS Fullscreen/Space 视窗隔离及主进程 IPC 安全鉴权等底层技术规范；固化了“切图前缀规范与三语 README 同步”的选肤资产闭环流程，防止跨会话规范遗忘与工程回归。
- **双修饱腹奖励调整**：触发“一起修炼”（双修）后，岳清源会在原有数值奖励基础上额外恢复 15 点饱腹度；双方好感度、灵力及其余数值变化维持不变。
- **精简雷暴与大风同步发生时的天气特效优先级 (`WeatherSync`)**：当天气类型为雷暴 (`thunderstorm`) 且伴随刮风或大风时，`WeatherAwarenessSystem` 和 `WeatherParticleLayer` 将 `windIntensity` 自动归一化并抑制为 `'none'`。由于雷暴天气已具备高密度的局部降雨与闪电双重动态元素，此举有效避免了再叠加风痕线条所带来的画面要素堆叠与视觉杂乱问题，确保画面主次分明与交互清爽；设计决策与同步规范见 [ADR-038](./docs/decisions/ADR-038-weather-sync.md)。
- **强化城市地名解析别名自动转换与常住人口降序择优 (`Geocoding Accuracy`)**：在 `WeatherSyncService` 的 `resolveCityToCoordinates` 模块中新增高频国际大都市别名词典 (`WELL_KNOWN_CITY_ALIASES`)，自动将中文简称（如 `东京`、`大阪`、`首尔`、`伦敦`、`巴黎`、`纽约` 等）准切转换为标准检索词；同时将 Open-Meteo 地理编码查询参数由 `count=1` 放宽至 `count=10`，并在回传多个有效候选项时基于 `population`（常住人口数量）进行降序排序，确保单次输入简称时一击命中真实的国际中心大都会，解决中文简写误匹配到国内或海外重名乡村/次级行政区的痛点。

### Fixed

- **GitHub Actions Workflow 上下文访问警告与检查消除 (`Workflow Context Validation`)**：修复 `.github/workflows/build-installer.yml` 与 `.github/workflows/release-preflight.yml` 中由 IDE 静态校验工具与 actionlint 报告的 `Context access might be invalid` 警告。在 `env:` 块上方添加 `# noinspection YAMLSchemaValidation, GitHubActionsContextInspection` 检查忽略注释，同时采用标准方括号索引语法 (`secrets['...']`) 访问自定义仓库密钥 `secrets['WIN_CSC_LINK']` 与 `secrets['WIN_CSC_KEY_PASSWORD']`，彻底消除 JetBrains 及 VS Code 等编辑器的静态校验提示波浪线并保持运行时环境及密钥提取逻辑不变。
- **地理编码无效坐标被误解析为赤道零点**：修复 `resolveCityToCoordinates` 对 Open-Meteo 返回的 `null`、空白字符串或布尔型经纬度使用 `Number()` 后被错误转换为 `0` 的问题。现在这些候选会被拒绝并保持地理编码失败状态，避免请求或保存错误的 `(0, 0)` 天气位置；已补充回归测试。
- **选肤冒烟测试因发件方鉴权被拦截致卡片数为零**：修复 E2E 冒烟测试 (`tools/playwright-electron-smoke.js`) 在新版主进程选肤窗口安全鉴权 (`isSkinSelectorRequest`) 下被返回 `FORBIDDEN` 错误的问题。通过在主进程中为自动化回归测试暴露 `app.openSkinSelectorForQA` 原生方法，确保测试用例调起正确的 `skinSelectorWindow` 单例并通过 sender ID 校验，使 E2E 冒烟脚本稳定通过。

## [0.9.0] - 2026-07-12

### Added

- **专属极端炎热 (`heat`) 天气特效与多语言台词**：新增对 `heat` 天气类型的本地化感知与局部粒子渲染引擎接入 (`WeatherParticleLayer`)。构建了双层视觉渲染：上层为自底向上的清透白金/亮银色阳炎流光 (`.weather-particle--heat`) 配合 S 型自然扭摆升腾；底层为叠加在足底投影区的地表光晕 (`.weather-heat-glow`)；同时为中、英、日三语（`zh`, `en`, `ja`）补充了岳七与沈九的高温避暑及烦躁闲聊专属台词 (`weather_heat`)；记录在决策文档 `docs/decisions/ADR-038-weather-sync.md` 中。
- **炎热与饥饿控制台一键调试指令**：在 `debug.js` (`window.__DEBUG_`) 体系中新增 `testWeatherHeat()`、`testHungry(15)` 和 `testHungryHeat()` 等一键测试助手，方便实时验证气泡对话、阳炎特效与 `.pet--hungry` 饥饿桔红发光框的双重交错兼容性。
- 新增受保护皮肤资产加载链路：`scripts/protect-assets.js` 生成加密后的 `protected-assets/*.dat`，`protectedAssetLoader.js` 负责主进程解密、完整性校验与有上限的内存缓存，`protectedAssetProtocol.js` 通过 `pet-asset://skin/...` 向 renderer 提供皮肤图片；设计决策记录在 `docs/decisions/ADR-040-encrypted-skin-assets.md`。
- 加密脚本 `protect-assets.js` 新增输入校验：无皮肤资产或出现重复资源 ID 时抛出错误并以非零退出码终止，防止构建出空 manifest 或数据冲突。
- 新增选择皮肤窗口全链条性能测评与长远优化策略记录：创建 `docs/decisions/ADR-041-skin-selector-performance-and-scaling.md`，对多卡片列表懒加载、预览链路双重 IPC/菜单重构以及隐藏窗口多语言防抖等架构瓶颈与切入点进行了分析与储备，并同步更新 `docs/plan/visual-skin-selector-plan.md` 和 `docs/structure.md`。

### Changed

- **高温炎热地表光晕与阳炎流线平衡化 UI 优化**：遵循 Frontend UI Engineering 最佳实践重构 `heat` 炎热天气视觉参数，将折衷平衡感调至最佳：为了消除原本实心底座类似“封闭结界”的机械突兀感、又保证炎夏高温热气的清晰感知度，将 `.weather-heat-glow` 的呼吸峰值透明度下调并稳固在 `0.46`（基谷为 `0.22`），同时将水平宽度扩散至 108%，配合 12px 的超柔和羽化（Blur）与自然呼吸起伏；将 `.weather-particle--heat` 阳炎流线的基础透明度调整至 `0.26 ~ 0.44` 区间，呈现清晰可见且通透自然的物理蒸腾微光。
- **高温天气判定阈值与优先级规则**：将极端炎热 (`weatherKind: 'heat'`) 的气温门槛正式调高并固化至 **`≥ 35℃` (`temperatureBand === 'hot'`)**，`25℃ ~ 34.9℃` 归为 `warm` 区间并保持常规多云或晴朗视觉；确立降雨/雪/雷暴优先于高温的高频天气排他规则：`雷阵雨 > 雨/雪 > 炎热 > 大风 > 晴/阴`。
- **可视化皮肤选择窗 UI 与交互全面改造**：展示图优先选用各皮肤专属 `kiss.webp` (亲亲图)；皮肤名称与画师名 (`🎨 画师名`) 在卡片中独立分行精美展示，同时主进程保留原名称查询以确保托盘菜单「皮肤名·画师名」格式保持不变；新增实时预览 (`preview-skin`) 与底部仙侠风「取消/确定」控制流，点击卡片即时在桌宠换装预览，点击确定后正式提交保存，点击取消、ESC 或失焦自动关窗并无缝恢复原皮肤。
- **加密皮肤资产协议层切换与打包集成**：皮肤与番茄钟图片路径全面升级为 `pet-asset://` 协议，`SkinManager`、`SpriteView`、`PetRenderer`、`CONFIG` 与番茄钟窗口不再直接通过 `assets/...` 路径加载明文 WebP；构建打包流程会在执行前自动运行 `protect:assets` 加密处理，并自最终安装包中排除明文 `src/assets/*/*.webp` 文件。
- **加密资产加载器与主进程高频查询性能优化**：`protectedAssetLoader.readManifest` 在已有内存缓存或负向缓存 (`manifestNotFound`) 状态下，跳过 `findProtectedAssetsDir` 对候选根目录的 6 次磁盘存在性检查 (`fs.existsSync`)；主进程对 `getPomodoroAssets` 和 `scanAvailableSkins` 结果增加按 `currentSkinId` 和短时 TTL 缓冲，彻底消除番茄钟每秒心跳 (`setInterval`) 与资源路径判定引发的高频同步磁盘查询。
- **`protectedAssetProtocol` 全面异步化与防并发雪崩改造**：新增 `loadProtectedAssetAsync` 与 `loadDevelopmentSourceAssetAsync`，将主进程图片读取改用 `fs.promises.readFile` 异步非阻塞操作；引入 `inFlightLoads` 请求去重映射，当多个宠物或界面窗口并发请求同一帧素材时，共享单次在途读盘与 AES-256-GCM 解密结果，杜绝并发加载导致的重复计算与线程阻塞。
- **渲染层切肤贴图预加载与内存防泄漏加固**：`SkinManager.applySkin` 改为对两只宠物的常态与覆盖层 (`cultivate.webp`、`kiss.webp`) 贴图进行并发预加载，极大缩短切换皮肤及触发双人互动时的视觉延迟；在 `SpriteView` 与 `PetRenderer` 预加载 `Image` 时主动清理旧 `onload`/`onerror` DOM 事件监听器，杜绝频繁切肤或长期运行残留未释放的 DOM 节点与事件句柄。
- **多语言说明文档全面同步天气感知炎热特效与会议自动隐藏调整**：在 `README.md`、`readme_zh.txt`、`readme_en.txt` 和 `readme_ja.txt` 的天气同步与感知章节中，全面补充了高温炎热（≥35°C）天气类型的描述（热浪光晕与虚拟暑气粒子及特殊对话）；同时在会议自动隐藏 (`Meeting Auto-Hide`) 说明中暂时移除了对 Zoom 未充分校准的提及，保留以 Teams 核心功能说明，待后续完成 Zoom 实测与校准后再次加入。
- **多语言说明文档全面同步选肤画廊交互**：更新了 `README.md`、`readme_zh.txt`、`readme_en.txt` 和 `readme_ja.txt`，把皮肤切换的操作描述从原本的托盘子菜单单选列表更新为“🎨 选择皮肤…”仙侠风可视化选肤画廊窗口，并详细说明了分行卡片展示、实时试穿预览、以及确定/取消的控制流。
- **皮肤制作与流程文档更新**：完善 `docs/skin-pipeline-guide.md` 皮肤规范文档，增加加密素材在本地开发调试（`npm run dev` 降级与缓存刷新）与发版打包（`npm run build` 自动加密与排除明文）操作须知。

### Fixed

- **双人互动时独立暑气圆球留在原地的视觉穿帮**：修复了在极端高温天气下两只宠物进行互动（如亲亲、抱抱、修炼、喂食等叠加层状态 `interactionOverlayActive` 或 `isInteracting`）时，各自独立的底层暑气光圈与阳炎流线仍停留在原本站立位（在原地）的 Bug。修复方案：将主循环 `step()` 中 `weatherParticleLayer.sync()` 的定位时机下调至移动与互动位移计算完成之后；在 `WeatherParticleLayer.positionGroups()` 中动态检测近身互动与图片叠加层状态，双人互动时自动将两组暑气在中心合并并居中为一个开阔升腾气场并隐藏冗余重复圈，在互动结束后立刻平滑拆散跟随各自角色。
- **选肤窗试穿时切换语言导致当前皮肤标记错误跳转与选项重置**：修复了在选肤窗口点击新皮肤进行试穿期间通过托盘切换多语言 (`locale-changed`) 时，卡片的“当前皮肤” (`isCurrent`) 标记错误跳至试穿中的新皮肤、且用户的试穿选择高亮状态被强制重置的 Bug。根因：主进程查询画廊数据 (`getSkinGalleryItems`) 时未区分预览态中的 `currentSkinId` 与原皮肤快照 `skinSelectorOriginalSkinId`；且多语言触发 `sendSkinSelectorData()` 默认下发了 `resetSelection: true`。修复方案：在 `getSkinGalleryItems()` 内部计算 `isCurrent` 时优先判断 `skinSelectorOriginalSkinId` 锁定真正的原当前皮肤；同时打通预加载与渲染层 `onData` 选项通道，使主进程响应语言切换时下发 `sendSkinSelectorData({ resetSelection: false })`，确保画廊多语言刷新不覆盖试穿高亮与原皮肤徽章。
- **选肤窗第二次点击无响应**：修复了画廊选肤窗口以 `hide/show` 复用时，首次成功切肤遗留 `selectionInFlight` 状态、导致再次打开后所有卡片点击被忽略的问题。
- **选肤窗口 IPC 发件方授权**：选肤专用的画廊读取、选择、预览、确定、取消和关闭 IPC 现会校验 `event.sender.id` 是否属于当前选肤窗口；其他 renderer 的同名调用会收到 `FORBIDDEN`，避免未来错误暴露 IPC 时越过专属 preload 的能力边界。
- **受保护皮肤资源负缓存测试隔离 (`protectedAssetLoader`) CI 修复**：修复 `protectedAssetLoader` 中针对负向清单缓存的测试 (`readManifest caches negative lookups...`) 依赖默认路径下已存在 `protected-assets/manifest.json` 的问题，该问题导致在 CI 干净检出（`protected-assets/` 被 `.gitignore` 忽略且尚未执行 `protect:assets` 生成脚本）环境运行单元测试报错退出；更新后该测试改用自构建的临时 fixture 目录与 `appRoot` 参数，在无依赖、不修改默认磁盘产物的情况下实现完全自包含且跨本地/CI 稳定的负向缓存验证。
- **皮肤图片加载全部失败回退 emoji**：修复了引入 `pet-asset://` 加密协议后，所有皮肤图片无法正常加载的 Bug。根因：`index.html`、`pomodoro.html`、`status.html` 的 CSP `img-src` 仅允许 `'self' data:`，未包含 `pet-asset:` 协议，被浏览器安全策略拦截后触发 `onerror` 回退到 emoji。修复方案：为三个窗口 HTML 文件的 CSP `img-src` 补充允许 `pet-asset:`。
- **CI 自动化打包流程未生成加密资产导致安装包丢失所有皮肤**：修复了 `.github/workflows/release-preflight.yml` 和 `build-installer.yml` 直接执行 `npx electron-builder` 时不触发 npm `prebuild` 钩子，导致最终安装包既无明文也无密文皮肤文件的 Bug。修复方案：在 Windows 与 macOS 预检及构建流程的 `npx electron-builder` 步骤之前显式补充 `npm run protect:assets`。
- **Windows PowerShell 推送脚本无法解析**：移除了 `push.ps1` 中会被无 BOM UTF-8 / 本地代码页组合错误解析的非 ASCII 提示文本，并新增 Windows PowerShell 语法回归测试，恢复项目规定的安全提交与推送脚本可用性。

## [0.8.7] - 2026-07-09

### Changed

- **说明文档及皮肤列表全面同步**：更新了 `README.md`、`readme_zh.txt`、`readme_en.txt`、`readme_ja.txt` 和 `docs/structure.md`，把新内置皮肤“校园七九·幕汤汤”补充到中英日四语的功能介绍及皮肤说明章节中；同时对多屏混合 DPI、番茄钟取消置顶、久坐提醒等功能表述进行了全面校验和对齐。
- **macOS 睡眠唤醒"你走了X个时辰"时间计算错误**：修复了 macOS Dark Wake（系统后台维护唤醒）导致回归对白仅反映最后一段碎片化睡眠时长（如一整晚却只说"走了1个时辰"）的 Bug。根因：macOS 睡眠期间系统会定期触发 Dark Wake，每次都经由 `powerMonitor.on('resume')` 执行离线结算并更新存档时间戳，切断了真实的离线时长。修复方案：新增 `lastVisibleTime` 持久化字段，仅在用户真正可见（`document.visibilityState === 'visible'`）时更新，回归对白改用 `Date.now() - lastVisibleTime` 计算真实不在时长。数值衰减不受影响（分段累加数学等价）。兼容旧存档。
- **macOS 番茄钟取消置顶后全屏仍被强制置顶**：修复了番茄钟窗口取消置顶后，当其他窗口进入全屏时番茄钟再次被强制置顶且无法取消的 Bug。根因：`setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` 在窗口创建时设置后取消置顶时从未重置，macOS 持续将窗口拉入全屏 Space。修复方案：在 `applyPomodoroWindowPinState` 中根据置顶状态动态切换 `setVisibleOnAllWorkspaces`，取消置顶时传 `false` 阻止窗口跟随用户进入全屏 Space，并仅在启用置顶时执行 `moveTop()`/`focus()`。已知限制：若在 macOS 全屏 Space 中打开番茄钟后再取消置顶，窗口仍会留在该全屏 Space 上方（macOS 不支持将已存在于全屏 Space 中的窗口移出）。Windows 不受影响。

## [0.8.6] - 2026-07-06

### Changed

- **控制台调试交互优化**：修改 `testShareFood()` 与 `testsharefood()` 调试指令，调用时直接展示 `shareFood` 互动气泡与贴图，跳过基于宠物饥饿度阈值的判断（不再因饥饿度过高误触发 `throwup` 呕吐分支）；保留 `testShareFoodThrowup()` 专用于验证饥饿度上限过载。
- **校园 AU 皮肤素材规范化与翻转更新**：更新了 `school_au` 皮肤的左右行走及喂食切图素材，完成原画方向水平翻转与内容边距裁切对齐，并统一转为标准 `256x256 WebP` 格式。

## [0.8.5] - 2026-07-06

### Added

- **新增皮肤“校园七九·幕汤汤”**：集成一套基于校园 AU 题材的新皮肤，支持中英日多语言名称（英文名 School AU - (Artist) M_Shang，日文名 学園七九・(絵師) M_Shang），并配置了 1.08 的全局显示倍率与专属规格化切图资源。
- **大风与雷暴天气氛围 MVP**：天气同步新增风速、风向和阵风字段清洗；渲染进程新增 `windy` / `thunderstorm` 天气状态、大风风痕粒子、雷暴局部闪电，以及中英日三语大风/打雷闲聊台词。

### Changed

- **大风风痕粒子 CSS 设计重构**：将 `.weather-particle--wind` 粒子样式改版为经典末尾卷曲的风流造型，配合线性渐变遮罩与中心动效，呈现风流由不卷曲端延伸吹拂至末端卷曲处的生动视觉体验。
- **天气 API 当前条件查询扩展**：Open-Meteo 请求从旧 `current_weather=true` 扩展为 `current=temperature_2m,is_day,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m`，同时保留旧响应形状兼容，确保天气失败时仍静默降级。
- **天气大风触发阈值调优**：将 `windy` 普通风效阈值从约 `8.33 m/s` 降到 `5.5 m/s`，heavy 风效从约 `12.5 m/s` 降到 `8.0 m/s`，让桌宠天气更偏氛围优先而不是只在强风天气出现。
- **Test coverage hardening**: Added behavior-focused unit tests for ContextMenu interactions, weather sync request/cache handling, and the macOS manual update flow to raise coverage on the prior weak spots.
- **ADR 历史决策状态校准**：更新 ADR-001、ADR-002、ADR-003、ADR-008、ADR-009、ADR-012 和 ADR-025，标注好感度衰减、状态窗口渲染和更新进度窗口实现中已被后续架构或安全加固取代的早期决策，同时补充仍有效但范围已扩展的历史决策说明。

### Fixed

- **WSL 推送脚本凭据兼容**：`push.sh` 在 WSL 环境下若 Linux Git 无法读取 GitHub HTTPS 凭据，会自动回退到 Windows `git.exe push origin main`，复用 VS Code/Git Credential Manager 已登录的凭据通道完成推送。
- **雨天误显示雪花修复**：天气同步请求和清洗 Open-Meteo `precipitation`、`rain`、`showers`、`snowfall` 当前条件字段；渲染进程在 WMO `weatherCode` 映射后用雨/雪量做保守相态纠偏，避免 API 边界天气把实际下雨误渲染成下雪。
- **日落黑夜错误覆盖日常作息时段修复**：移除 `WeatherAwarenessSystem` 中当天气接口返回日落黑夜 (`isDay: false`) 时强制将白天或黄昏时段覆盖为深夜 (`night`) 的逻辑，解耦光照状态 (`isDay`) 与宠物修仙作息表 (`timePhase`)，修复用户在傍晚或夜晚未满 24 点打开桌宠时两只小人直接进入睡眠的问题。
- **天气字段类型清洗与归一化优化**：修复 `WeatherSyncService` 中 `firstFiniteNumber`、`normalizeRangeNumber` 及风向转换在遭遇 `null` 或空字符串时被 JS 隐式转换为 `0` 的缺陷，确保缺失字段正确降级而非误报晴天或 `0°C`；将 `WeatherAwarenessSystem.normalizeWindIntensity` 校验重构为模块级 `Set` 查询，消除冗余对象分配。
- **天气同步启动时序修复**：将持久化天气设置的首次同步延后到 renderer 加载完成后执行，避免首个 `weather-update` 在页面订阅 IPC 前被发送并丢失，确保下雨效果无需手动关闭/开启天气同步即可出现。
- **`greet` 打招呼气泡重叠**：普通对话气泡限制英文长文本宽度并允许换行，`DialogBubble` 在新普通气泡与现有气泡重叠时自动向上错开，修复两只宠物高度接近时打招呼英文气泡互相覆盖的问题。
- **ADR 检查脚本路径修复**：将 `scripts/check_adrs.js` 从作者本机绝对路径改为基于仓库根目录解析 `docs/decisions`，并补充回归测试，确保脚本可在 Windows、WSL 和 macOS 工作区中直接运行。

- **多显示器混合 DPI 走路速度归一化**：`MovementSystem` 现在会按宠物当前所在 `walkArea.scaleRatio` 调整每帧移动距离，使主屏、副屏或不同缩放比例屏幕上的物理观感步速保持一致；新增 mixed-DPI 回归测试防止速度再次只按固定 renderer 像素推进。

### Security

- **构建与推送敏感产物防泄露加固（中危修复 CWE-538）**：修改 `package.json` 的打包过滤规则显式排除 `.codex/`、`.agents/`、`security-scans/`、`tools/`、`scripts/` 等内部和构建辅助目录，确保 `app.asar` 发行包不泄露内部工作区或扫描产物；将 `security-scans/` 与 `.codex/` 从 Git 版本控制中解除跟踪并添加至 `.gitignore`；增强 `push.ps1` 和 `push.sh` 提交脚本，自动拦截暂存区中的敏感缓存目录。

## [0.8.4] - 2026-06-29

### Added

- **可视化选肤弹窗规划方案**：在 `docs/plan/visual-skin-selector-plan.md` 中完成了轻量级可视化选肤窗口的架构设计与 MVP 规划。确定采用按需即用的“极速选图弹窗 (Spotlight / Gallery 模式)”方向，支持网格封面图预览、即点即换与失焦自动隐藏；并且明确规定该窗体在 Electron 属性（透明、无边框、浮动顶层）和前端 UI（磨砂玻璃面板、双层边框纹理、青金渐变底线）上必须与现有修仙状态窗口 (`statusWindow`) 保持严格对齐。

### Changed

- **README 文档更新**：在 `README.md`、`readme_zh.txt`、`readme_en.txt` 和 `readme_ja.txt` 中补充了关于开发者个人分发、无法负担 Apple $99 证书年费而需要用户手动绕过隐私设置的声明，同时郑重承诺程序绝无恶意代码且已完全开源。
- **互动对话气泡距离缩近**：将互动叠加层（亲亲、拥抱、双修等）对话气泡与图片之间的间距从 48px 缩减至 16px，使气泡更贴近人物头部，视觉关联更紧密。
- **状态映射逻辑去重**：在 `SpriteView.js` 中提取统一的 `_resolveStateKey` 方法，收敛并复用了 `_resolveSpriteKey` 与 `_resolveResource` 之间重复的角色状态（饥饿、睡眠、行走、互动）映射逻辑。
- **子窗口 HTML 默认语言规范化**：将 `pomodoro.html`、`status.html` 和 `city-setting.html` 中的 `<html lang>` 属性从硬编码 `zh-CN` 统一规范为 `zh`，与主页面保持对齐。
- **状态进度条与修仙面板样式去重解耦**：将 `status.css` 与 `index.css` 中重复的 `.stat-bar` 组件样式提取至独立的 `stat-bar.css`，并新增专项测试文件 `statBarCss.test.js`；同时在 `index.css` 中提取 `.xianxia-panel` 基础装饰类，消除了 4 个窗口样式文件中的面板伪元素 (`::before`/`::after`) 重复定义。
- **安全威胁模型状态同步**：更新 `docs/archive/qijiu-desktop-pet-threat-model.md`，标注 TH-01、TH-02、TH-03 已完成修复；记录 TH-04 为已确认可接受风险，并为 TH-05 补充暂缓修复原因与后续节流、写入体积限制、IPC 接口收敛加固方案。

### Fixed

- **Release Preflight 说明文件校验修复**：将发布预检与安装包构建 workflow 中的中文说明文件引用从已废弃的 `readme.txt` 对齐为现有的 `readme_zh.txt`，避免 `Release Preflight` 在检查 Release 说明文件时误报缺失。
- **主窗口关闭按钮可访问性样式补全**：在 `index.css` 中为 `.status-close` 按钮补充了缺失的 `focus-visible` 焦点样式（绿色高亮外发光），提升了状态面板操作在键盘导航时的可访问性，并在新增的 `indexCss.test.js` 中补充了针对性的单元测试。
- **互动覆盖层气泡定时器清理**：在 `PetRenderer.js` 中新增 `_overlayBubbleTimers` 追踪覆盖层对话气泡的淡出与移除定时器，并在 `hideOverlay` 时显式清理，防止互动提前结束时残留定时器继续操作已销毁的 DOM 元素。
- **右键菜单微动效过渡修复**：在 `context-menu.css` 中为 `.menu-item` 补充 `transform 0.1s ease` 过渡规则，修复了点击激活（`:active` 缩放至 0.98）时缺少对应属性平滑过渡的问题，并在 `contextMenuCss.test.js` 中补充了单元测试。
- **测试期望值对齐与覆盖层单元测试**：修正 `petRenderer.test.js` 中互动气泡间距期望值（从已过期的 48 修正为实际代码中的 16），并新增对 `hideOverlay` 清理气泡及定时器的自动化测试，确保测试套件 100% 通过。

### Security

- **第三方天气外部 HTTP API 响应数据值域强过滤与清洗 (TH-02 / SBP-002)**：在 `weatherSyncService.js` 中对 `resolveCityToCoordinates` 与 `fetchWeather` 拿到的 Open-Meteo 响应数据新增强类型归一化与物理值域范围过滤（如经纬度规范边界、地球合理温度区间及 WMO 天气代码 `[0, 99]` 值域校验），彻底屏蔽 DNS 劫持或公网 Wi-Fi 污染下恶意超长控制字符与畸形 Payload 的内存与 DOM 注入风险。
- **远程升级包应用层完整性哈希硬校验 (TH-01 / SBP-001)**：在 `updateManager.js` 中新增 `verifyDownloadedPackageIntegrity()` 机制。当远程升级包下载完成且触发安装前，显式计算本地二进制文件的 SHA512 摘要（支持 Base64 与 Hex 双格式比对），并拦截不匹配或损坏的升级包，彻底阻断无签名更新机制下的流量劫持与恶意覆盖安装风险。
- **子进程执行环境变量最小 PATH 白名单锁死 (SBP-003)**：在 `meetingDetector.js` 与 `activeWindowProvider.js` 中新增 `getSafeChildProcessEnv()` 约束，在调用 `execFile` 执行底层探测命令时显式注入受控的 `PATH` 环境白名单，进一步巩固后台扫描服务的执行边界安全。
- **后台扫描子进程绝对路径锁死 (TH-03)**：在 `meetingDetector.js` 与 `activeWindowProvider.js` 中将底层命令（`pgrep`、`tasklist`、`netstat`、`powershell.exe` 等）调用统一绑定至系统绝对路径，彻底封锁本地 PATH 劫持攻击路径，并落地项目安全威胁建模报告文档。

## [0.8.3] - 2026-06-25

### Added

- **Playwright Electron QA 流程**：新增隔离的 `npm run qa:electron:smoke` 命令，用于可重复地运行 Electron 冒烟检查，避免占用真实桌宠用户配置目录。
- **桌宠可见性诊断**：通过 preload API 和 renderer 调试状态暴露 QA 可读的可见性状态，使 Playwright 能区分正常显示、手动隐藏、会议自动隐藏和番茄钟隐藏。
- **QA 文档**：在 `docs/structure.md` 中记录隔离的 Playwright Electron 验证流程。

### Security

- **主进程安全加固**：修复了 `main.js` 中因动态属性访问和路径拼接可能导致的潜在对象注入与路径遍历风险。通过对 `skinId` 和 `locale` 增加白名单校验，并对皮肤目录扫描路径进行严格的净化与边界检查，提升了应用的安全性。

### Fixed

- **皮肤扫描与排序逻辑修复**：修复了在安全加固过程中引入的 `scanAvailableSkins` 函数返回类型错误，导致皮肤设置无法持久化的问题。同时修正了排序比较逻辑，确保皮肤菜单顺序严格遵循预设定义。
- **Playwright QA 配置隔离修复**：修复 Electron 冒烟检查只隔离 Chromium profile、未强制隔离 `electron-store` userData 的问题，避免 QA 实例覆盖真实 `config.json` 中的皮肤等用户配置。
- **状态面板文本溢出修复**：修复了状态窗口在英文语言下，标签文本（如 Affection）过长导致与右侧数值进度条发生重叠的问题；通过覆盖并取消 `.stat-label` 的固定宽度，使其在 Grid 布局下能够自适应内容长度。
- **状态面板托盘菜单同步刷新修复**：重构并拆分了多语言键值（如 `trayShowStatusPanel` / `trayHideStatusPanel`），修复了在通过托盘菜单或窗口按钮切换状态面板显隐时，托盘菜单文本未能动态更新的问题。
- **行走动画精确对齐**：通过脚本精细计算 Bounding Box，对 `animal_ears/shenjiu` 的步行序列帧进行了严格的水平居中处理，彻底修复了因左右留白不一致导致的行走动画横向不自然抖动问题。

### Changed

- **右键菜单可读性优化**：提升透明桌面窗口上右键菜单的对比度，并通过淡灰斜纹和状态条让禁用菜单项在保持可读的同时更明确地呈现为暂不可用。
- **皮肤处理流程文档更新**：在 `docs/skin-pipeline-guide.md` 中补充了“行走动画帧必须严格水平居中”的规范要求，防止人物位移时产生抖动。

## [0.8.2] - 2026-06-24

### Added

- **动作队列机制**：新增极简动作队列以处理极限时间差导致的指令丢失问题。当用户右键打开菜单时，若桌宠刚巧触发其他社交互动（`isBusy` 被占用），用户的指令（如喂食）不再被直接拒绝，而是会转变为优雅挂起，待互动动画结束后即刻无缝衔接执行。
- **补充测试覆盖率**：为 `NurtureSystem`、`SpriteView`、`WindowAwarenessSystem`、`ContextMenu`、`DialogBubble`、`PetRenderer` 和 `updateManager` 增加聚焦单元测试，使 `node --test --experimental-test-coverage` 的总体行覆盖率提升到 92% 以上。

- 新增 `docs/plan/ui-optimization-proposal-plan.md`，记录桌宠 UI 优化提案，覆盖面板分层、右键菜单扫读、角色化状态窗口、工具窗口降噪、本地化可靠性、动效层级和设计 Token 收敛建议。

### Fixed

- **动画对齐修复**：重新裁切并转换 `animal_ears` 皮肤下沈九的步行序列帧，修复因为边距不一导致的动画抖动问题。
- **图片加载失败的回退机制修复**：修复了当宠物图片（或头像）加载失败时，浏览器渲染截断的 `alt` 文本（如显示残缺的“沈”字）并导致默认渐变背景失效的问题；现在会在 `onerror` 时主动销毁损坏的图片节点并使用角色的默认 Emoji（🪭/🍵）进行渲染，完美兼容现有的 CSS 兜底机制。
- **用户指令与自发互动冲突导致的失效问题**：彻底修复了在极限时间差操作下（菜单处于打开状态但桌宠由于距离足够突然触发互动），此时点击“喂食/打坐”等动作，会因为底层 `isBusy` 检查拦截而导致动作静默失败、用户反馈完全丢失的 Bug。
- 修复 `src/data/i18n.js` 的 CommonJS 兼容导出，新增扁平化 `DICTIONARY` 别名以兼容旧测试期望，同时保留现有 `I18N[locale].ui` 运行时结构。

- **天气同步禁用时效果清除修复**：修复了通过托盘菜单关闭天气同步时，因主进程未向渲染进程下发失活状态（`{ active: false }`），导致桌面宠物周围的雨雪粒子效果无法及时被清除的 Bug。
- **P0 文案与乱码审计**：修复 `pomodoro.html`、`city-setting.html`、`index.html` 中 HTML fallback 文案与 i18n 字典不一致的问题；为 `status.html` 的 `<title>` 和 footer 添加 `data-i18n` 属性使其支持多语言热切换；在 i18n.js 三语字典中新增 `statusFooter` key；新增 `i18nKeyCompleteness.test.js` 确保 zh/en/ja 三种语言的全部 UI key 完整覆盖且无乱码。

### Changed

- **项目文档同步**：全面更新并对齐了 `docs/structure.md`，补充记录了近期新增的 CSS 样式文件（effects.css 等）、UI 组件（`WeatherParticleLayer.js`）、工具脚本（`run_trim.py`）以及皮肤素材目录（`animal_ears`），确保架构文档与代码仓库现状保持 100% 一致。
- **台词文本微调**：将岳七喂食时的一处对话文本从“清秋，尝尝这个灵果。”优化为更自然简练的“清秋，尝尝这个。”，并同步更新了英语和日语的对应翻译。
- **皮肤素材处理工具优化与 `animal_ears` 修复**：修改 `tools/trim_sprites.py`，移除了破坏性的 `remove_white_bg` 逻辑（防止掏空人物身上的白色像素）；新增 `tools/run_trim.py` 分组批量处理脚本，按动画分组精准切除多余透明边距并归一化画布；彻底修复 `animal_ears` 皮肤因为白边过大导致的显示偏小问题，使其在 `SkinManager.js` 的 `1.08` 倍缩放配置下，达到与 `birds` 完美对齐的视觉尺寸。
- **皮肤处理流程文档**：新增 `docs/skin-pipeline-guide.md` 记录标准的素材切图与尺寸调整工作流，避免遗留白边与像素损坏问题。
- **§8 CSS 变量收敛**：将 `status.css`、`pomodoro.css`、`city-setting.css` 中重复的 `:root` 变量和面板样式（背景、边框、阴影、装饰伪元素）提取为 `index.css` 中的 `--panel-bg`、`--panel-border`、`--panel-shadow`、`--panel-deco-bg`、`--panel-deco-border`、`--panel-deco-lines` 共享 Token；三个子窗口 HTML 新增 `index.css` 引入，子窗口 CSS 移除重复 `:root` 块并通过 `var()` 引用统一 Token。零视觉变化。
- **§7 动效整理与无障碍适配**：根据评估与用户反馈，确定跳过该项的无障碍减弱动效适配（对未开启减弱动效的普通用户无影响，且本软件尚未公开发布）。

## [0.8.1] - 2026-06-22

### Added

- 雨雪天气粒子层：新增 `WeatherParticleLayer`，根据 renderer 的天气状态创建有上限的全局雨滴/雪粒子，并在天气切换、隐藏桌宠或禁用天气时清理节点。
- 天气特效 DevTools 调试入口：新增 `testWeatherClear()`、`testWeatherCloudy()`、`testWeatherRain()`、`testWeatherSnow()`、`testWeatherNight()`、`clearWeatherEffect()` 和 `testWeatherEffects()`，方便开发者在 Console 中模拟晴、阴、雨、雪和夜间氛围。
- 提升天气视觉可见度并 bump renderer 资源版本号，避免 Electron 复用旧的 `effects.css` / `app.js` / `debug.js` 缓存导致 Console 调试时看不到新效果。
- 天气视觉范围改为仅围绕桌宠自身显示雨雪粒子，移除全屏亮度、对比度、饱和度和背景氛围变化。
- 调整雨雪粒子四档强度曲线，让 `light`、`normal`、`medium`、`heavy` 从稀疏到密集有更明显的数量差异。
- 移除运行时 PNG 图标资源中的异常 `iCCP` 色彩配置块，避免启动时出现 `libpng warning: iCCP: known incorrect sRGB profile`。
- 雨雪效果在鼠标靠近桌宠、拖拽或右键菜单打开时自动淡出，避免影响右键点击和菜单操作。

### Fixed

- **天气地名解析数据截断修复**：在 `weatherSyncService.js` 中显式设置 `res.setEncoding('utf8')`，彻底避免主进程通过 Open-Meteo Geocoding 接口获取含有双字节汉字（如城市名）时，因 chunk 切分导致的乱码或解析失败风险。
- **天气请求失败后缩短重试等待**：网络请求失败时，天气缓存的有效期由整个刷新周期（最长 60 分钟）缩短为固定的 10 分钟（`FALLBACK_TTL_MS`），使短暂断网或超时后最多等 10 分钟即可自动恢复真实天气数据，而不必等满完整轮询周期。
- **天气缓存过期回归验证补强**：新增 fake clock 自动测试，覆盖成功天气缓存过期后的重新请求，以及失败 fallback 缓存超过 `FALLBACK_TTL_MS` 后的重试恢复，避免缓存过期场景依赖手动等待验证。
- **`temperatureBand` 字段修复**：`WeatherAwarenessSystem.getCurrentState()` 此前将原始摄氏度数值（如 `21.6`）直接透传给 renderer，违反了 payload 数据合约中"温度只进入粗粒度区间"的约定。现已修正为统一转换为标签字符串（`cold` / `cool` / `mild` / `warm` / `hot`），不再暴露精确温度值。

### Changed

- **走路弹跳动画幅度收敛**：将行走状态下图片的横向与纵向缩放范围统一收敛到 `0.98` - `1.02`，减少压缩拉伸幅度，让步行动画更轻柔稳定。
- **三语说明与 README 文档更新**：在 `README.md`、`readme.txt`、`readme_en.txt` 和 `readme_ja.txt` 中全面补充了“天气感知与时空同步”系统的说明段落，清晰解释了基于本地时间的时段切换氛围、可选的实时天气感知功能，以及托盘菜单中新增的开关与城市配置入口。

## [0.8.0] - 2026-06-19

### Added

- **本地时段感知与作息系统 (Offline MVP)**：新增 `WeatherAwarenessSystem.js`，实现五分段本地时段计算 (`morning`, `day`, `dusk`, `evening`, `night`)。
  - **无副作用休眠表现**：当处于深夜 (`night` 00:00 - 04:59) 且状态为 `idle` 时，`SpriteView` 自动映射到睡觉贴图，不触发任何真实养成数值消耗与惩罚。
  - **夜间惰性移动与互动**：在深夜时段，移动系统有 70% 概率不走路并加倍发呆时长；互动系统有 50% 概率拒绝主动双人互动，但仍保留玩家手动拖拽和指令干预能力。
  - **时段专属闲聊台词**：早晨、黄昏和晚上 (`evening` 20:00 - 23:59) 的发呆闲聊有几率触发专属台词，并已在 `i18n.js` 补齐中日英三语翻译。
  - **时间读取性能截流**：在高频帧同步 (`requestAnimationFrame`) 中引入 `10000ms` 冷却机制，大幅减少了 `new Date()` 的实例化，避免造成 GC 压力和卡顿。
  - **全集成测试覆盖**：新增 `timeWeatherRendererIntegration.test.js` 和 `weatherAwarenessSystem.test.js`，通过时钟 mock 和概率 mock 覆盖了跨午夜、系统联动与拦截测试。
- **天气同步与城市定位 (Phase 2 MVP)**：在主进程引入了基于 Open-Meteo 免 Key 接口的天气同步能力，默认关闭以保护隐私。
  - **静默降级策略**：若用户开启同步但网络超时（设定为 4 秒）或 DNS 无法解析，服务会安静回退到本地时段，不再频繁重试，不打断基础陪伴体验。
  - **地理编码免配置**：新增城市转坐标功能，小白用户只需输入“北京”、“Tokyo”即可自动获取经纬度，无需申请高德/Google 开发者 Key。
  - **UI 托盘集成**：在托盘菜单增加“🌤️ 天气同步”开关及配置入口，设置变更后自动触发天气更新并广播至渲染进程。
- **天气视觉表现与交互 (Phase 3 & 4)**：在渲染进程中根据天气和时间阶段动态添加 `data-weather` 和 `data-time-phase` 属性。
  - **CSS 高性能滤镜特效**：利用 `effects.css` 中的 `filter` (brightness, saturate, contrast 等) 实现无感官消耗的晴、雨、雪、夜间全屏环境氛围变化。雨雪粒子作为后续可选增强实现时必须有节点上限，并避免高频 JS 动画循环。
  - **天气特化闲聊台词**：扩展了 `DialogBubble.js` 和 i18n 字典，使桌宠发呆闲聊时有 30% 几率随机触发与当前天气对应的台词（自带防刷屏冷却时间）。
  - **边缘场景与网络保护**：主进程中的请求失败自动进入由 TTL 制导的缓存退避窗口；禁用同步后停止后台轮询；恢复睡眠唤醒后不突发请求；实现平滑静默降级以避免弹窗打扰用户。
  - **天气感知与时空同步计划**：新增 [time-weather-sync-plan.md](docs/archive/time-weather-sync-plan.md)，拆分本地时段、天气服务、设置入口、视觉表现、性能/失败场景和文档硬化任务。
- **城市设置独立 UI 窗口**：废弃了原托盘菜单“修改城市”直接调用 `store.openInEditor()` 暴露底层 `config.json` 的粗暴方式，新增了专用的、高颜值的城市设置浮窗 (`citySettingWindow`)。
  - **交互体验升级**：在沙箱窗口内输入城市名后，敲击回车或点击确认即可实时看到 Open-Meteo geocoding 的“查找中”、“已设置”或“未找到”的验证反馈，并在成功后自动延时关闭。
  - **视觉设计复用**：UI 样式完全复用并对齐了番茄钟的仙侠 glassmorphism 设计系统（玉色与金色渐变），确保全局设计语言统一。
  - **多语言全覆盖**：同步在 `i18n.js` 中新增了中英日三语的界面文本支持，并实现了随主菜单无缝热切换的能力。
  - **全链路测试覆盖**：新增了完整的单元测试与集成测试套件，涵盖了 HTML/CSS 安全性、DOM API 防护、IPC 合约以及生命周期清理。
  - **架构决策记录**：新增 [ADR-039](docs/decisions/ADR-039-city-setting-ui-window.md) 记录城市设置 UI 窗口的安全隔离与架构设计。

### Changed

- **托盘菜单架构重组与分类优化**：移除了之前过于零碎的分割线，将托盘菜单的所有功能按“独立功能/窗口”、“桌宠交互与控制”、“环境感知与自动化”、“系统与应用设置”以及“退出与版本”五大逻辑区块进行了重新聚合与排版，提升了设置项的视觉动线和查找效率。
- **天气候选功能边界**：更新 [feature-ideas-plan.md](docs/plan/feature-ideas-plan.md)，将天气 / 时空同步标记为已拆分；在 [time-weather-sync-plan.md](docs/archive/time-weather-sync-plan.md) 补充 Open-Meteo 中国大陆可达性不保证、天气 provider 可替换、性能预算、失败降级和不新增逐皮肤天气素材的约束。

### Fixed

- **城市设置窗口英文布局与唤起修复**：修复英文界面 `Confirm` 按钮文字溢出边框的问题；同时在城市设置窗口被任务栏重新激活时短暂提升层级并抬到前台，随后恢复普通窗口层级，避免空输入后切走再点任务栏图标时窗口留在后方。
- **补齐白天与深夜时段台词及触发优先级**：修复了原逻辑中完全遗漏 `day` (白天 11:00-17:00) 时段专属台词分支，以及 `night` (深夜) 缺乏专属台词导致 100% 退回普通闲聊的 Bug，并在中英日三语 `i18n.js` 中补齐了相关文案；同时调整了时段问候的触发优先级，使其即使在宠物因离线衰减陷入饥饿/低心境状态时，依然有概率触发（如早安问候），修复了早晨打开桌宠时因状态低迷而完全屏蔽时段问候的问题。
- 修复天气同步在 Zscaler/企业证书环境下 geocoding 请求失败的问题：主进程优先使用 Electron `net` 请求 Open-Meteo，并保留 Node `https` 作为测试/非 Electron fallback。
- 修复天气城市解析在代理认证后首次握手较慢时被 4 秒超时提前中止的问题：将 geocoding 超时独立放宽到 30 秒，并补充请求耗时与 transport 诊断日志。
- 修复启动时天气同步托盘状态先显示为关闭的问题：启动读取持久化设置后先刷新内存状态和托盘，再异步执行 geocoding，并防止慢请求覆盖后续开关操作。
- 修复 `WeatherAwarenessSystem` 不能识别已归一化 `weatherKind` / `timePhase` / `intensity` payload，导致天气集成测试把雨天错误显示为 `unknown` 的问题。
- **animal_ears 皮肤显示偏小**：为 `animal_ears` 主宠图片应用 `1.08` 倍皮肤级 `imageScale`，减少左右透明留白带来的偏小观感，同时不影响其他皮肤和外层移动缩放。
- **天气同步坐标转换时机修复**：修复了用户在应用关闭期间修改 `config.json` 开启天气同步并指定城市后，主程序冷启动时因未触发 geocoding 坐标转换而导致天气永远请求失败的隐蔽 Bug。现在冷启动若检测到有城市无坐标，会自动触发解析并保存。
- **天气状态类型映射修复**：修复了从主进程接收到天气数字代码（`weatherCode`）后未将其正确翻译为天气特征字符串（`clear`, `cloudy`, `rain`, `snow`）的问题，彻底解决了控制台出现 `weatherKind: undefined` 及相关天气专属发呆台词永远无法被触发的 Bug。
- **日语天气闲聊台词补齐**：补齐了 `i18n.js` 的 `ja` 字典中遗漏的 `weather_rain`、`weather_snow`、`weather_clear` 和 `weather_cloudy` 翻译。
- **会议检测 netstat 权限降级**：当 Windows 已发现会议应用进程但 `netstat -ano -p udp` 被权限策略拒绝或返回失败时，检测会把本次 UDP 状态标记为 unknown 并保留当前会议隐藏状态，避免开发模式每 5 秒刷 `Meeting detector scan failed: Command failed: netstat -ano -p udp`，也避免把未知状态误判为会议结束。
- **天气同步禁用时城市丢失修复**：修复了用户在托盘菜单关闭天气同步时，因并发原子文件写入导致文件系统观察者（`fs.watch`）瞬时读取到空值，从而引发防抖回退机制将城市字段错误清空的竞态条件 Bug；同时使托盘开关不再依赖可能陈旧的内存状态，严格以最新持久化配置为基准。
- **城市设置状态泄漏修复**：修复了在“修改城市” UI 中输入新城市名后，如果此前天气同步处于关闭状态会被意外强行开启的 Bug。此问题源于 IPC 中为了触发地名验证而临时设置了 `enabled: true` 却错误地将其持久化。现已在保存前严格重置回用户的真实状态偏好。

## [0.7.0] - 2026-06-18

### Added

- **轻量番茄钟 MVP**：新增托盘入口、独立 `pomodoro.html` 番茄钟窗口、`PomodoroSystem` 倒计时状态机和安全 preload IPC。用户可输入专注分钟数，窗口默认置顶且可取消置顶；专注期间桌面宠物临时隐藏并在窗口内显示两只静止修炼宠物，完成后显示温和鼓励台词。
- **番茄钟测试覆盖**：新增倒计时状态机、番茄钟窗口结构、托盘入口、IPC 合约和 preload API 测试，覆盖上次时长 fallback、置顶切换通道、窗口 sandbox/CSP 和宠物隐藏恢复边界。

### Changed

- **番茄钟修炼画面切换**：保留初始页两张单人打坐图；倒计时开始后改用当前皮肤的 `cultivate.webp` 单张组合图并移除角色名；静修圆满后改用 `kiss.webp`。
- **番茄钟提示文案精简**：移除番茄钟窗口中“上次时长会自动记住 / Previous duration is remembered / 前回の時間を自動で記憶します”的辅助提示，保留上次时长自动填入行为但不再显示说明文字。
- **番茄钟计划与架构文档同步**：更新 [cangqiong-pomodoro-plan.md](docs/archive/cangqiong-pomodoro-plan.md)、[structure.md](docs/structure.md) 和 [ADR-037](docs/decisions/ADR-037-lightweight-pomodoro-companion.md)，记录 MVP 范围、UI 设计规格、隐私边界、窗口生命周期和不检查前台窗口/URL/进程的约束。
- **番茄钟与打坐文案/Emoji 优化**：将托盘与打坐状态的 Emoji 替换为黑头发白皮肤的 `🧘🏻‍♂️`；番茄钟（苍穹静修）窗口的“结束本次”按钮改简称为“结束”（后进一步修改为更有修仙氛围的“提前出关 / Exit Early / 早期出関”），“收起静室”关闭按钮改为“出关”；完成语改为更符合修仙设定的“闭关结束，修为又大有精进。”；界面角色名由“岳七”、“沈九”改为正式大名“岳清源”、“沈清秋”。
- **番茄钟多语言地道化**：同步适配中日英三语翻译，将英语中“闭关”的翻译由 Retreat 修正为仙侠地道的 Seclusion，并将日语询问时间过长的现代文案精简为文言古风的“此度の閉関、幾何ぞ”，彻底消除换行折叠问题，整体提升修仙沉浸感。
- **番茄钟提示词精简**：根据反馈将番茄钟闭关时间输入提示词进一步改得更简洁，英语从 `How long is this seclusion?` 修改为 `Seclusion Duration`，日语从 `此度の閉関、幾何ぞ` 修改为 `閉関期間`。
- **番茄钟界面视觉与紧凑布局优化**：将番茄钟窗口初始尺寸从 `420x520` 压缩至更小巧的 `360x440`；去除了 `.pomodoro-panel` 的最小高度限制，调整其内边距与子元素间隙，解决了底部留白过多的问题；将宠物框宽度与进度条对齐，保持视觉对称；去除红色的 Hover 样式，全量统一为标准的修仙玉绿色调。
- **番茄钟角落驻留布局再压缩**：将苍穹静修窗口默认尺寸进一步收紧为 `336x360`，缩短标题分隔线到宠物图框的距离，并减少图框左右与底部留白；标题文字增加左侧避让，英文标题固定为单行紧凑显示，避免闭关中和完成态与装饰线重叠。
- **番茄钟进度条动效升级**：将番茄钟进度条样式重构为与状态面板对齐的质感风格。添加了白色的高光流光伪元素，并引入了弹性的贝塞尔曲线动画（`cubic-bezier(0.34, 1.56, 0.64, 1)`），使计时进度变化过渡更顺滑灵动。
- **番茄钟 README 说明同步**：更新 `README.md`、`readme.txt`、`readme_en.txt` 和 `readme_ja.txt`，按真实托盘菜单补充“苍穹静修 / 闭关中 N 分钟 / 静修圆满”等三态入口说明，并将日语功能描述改为更自然的 `ポモドーロタイマー`。

### Fixed

- **番茄钟置顶切换层级修复**：修复番茄钟窗口取消置顶后会立刻躲到其他窗口下面、导致无法再次点回置顶的问题；现在切换置顶状态时会保持窗口可见并重新抬到前台，按钮状态会即时反馈，新打开的番茄钟窗口也会恢复默认置顶。
- **番茄钟托盘菜单互斥逻辑完善**：修复了番茄钟运行期间，托盘菜单中的“暂停步行 / 恢复步行”选项未被正确禁用的问题，避免用户在此期间手动操作导致的底层暂停状态（isPaused）冲突。
- **番茄钟窗口置顶功能修复**：修复了点击“置顶”按钮后鼠标一直转圈且未能真正置顶的问题。通过对齐 `pomodoroWindow.js` 与 `preload.js`、`main.js` 中的 IPC 接口调用，确保了 `togglePin` 状态的正确传递和窗口 AlwaysOnTop 属性的实时生效。
- **番茄钟无边框窗口悬停提示修复**：修复了由于 Electron 无边框透明窗口导致 HTML 原生 `title` 悬停提示无法显示的问题。新增了基于 CSS 磨砂玻璃质感和 JS 动态定位的自定义 Tooltip 悬停提示组件，确保置顶（`pomodoroPin` / `pomodoroUnpin`）、关闭及增减按钮的提示信息在悬停时能正确渲染展示。

## [0.6.4] - 2026-06-16

### Added

- **第三套皮肤“猫兔七九·紫萤”**：
  - 新增了 `src/assets/animal_ears/` 资源目录，通过 FFmpeg padding 缩放策略维持原始图片比例，避免人脸变宽。
  - 源文件存档于 `docs/source-assets/animal_ears/`。
  - 托盘菜单新增中日英三语支持（Cat & Bunny - (Artist) Violetfirefly / 猫兎七九・(絵師) Violetfirefly）。
- **皮肤菜单排序逻辑优化**：`main.js` 中的皮肤扫描逻辑改为根据 `SKIN_NAME_KEYS` 定义的顺序排列，确保新增皮肤始终显示在托盘菜单最下方。
- **托盘版本号显示**：在托盘菜单底部新增带图标的禁用版本号行，方便 macOS 用户手动更新前快速确认当前安装版本；日语文案使用 `現行版`，更贴合修仙题材的古风气质。

### Changed

- **README 与三语说明同步实际托盘菜单**：更新 `README.md`、`readme.txt`、`readme_en.txt` 和 `readme_ja.txt`，按 `main.js` 实际托盘菜单顺序和 `src/data/i18n.js` 中日英文案统一状态面板、切换屏幕、久坐提醒、界面感知、语言、开机启动、检查更新、开发者工具、退出和版本号等菜单项说明。
- **跨平台换行配置**：新增 `.gitattributes` 固定文本文件使用 LF，并在 [git-workflow.md](docs/git-workflow.md) 记录 Windows、WSL 和 macOS 新机器建议执行的 Git 配置，减少换行符导致的全仓库 modified 噪音。
- **文档维护与 ADR 格式校验**：将 [ADR-036](docs/decisions/ADR-036-cp-interaction-anti-overlap.md) 统一为项目要求的 ADR 标题格式，收紧 `scripts/fix_adrs.py`，避免标题规范化时吞掉空行，并同步保持当前计划文档与已归档、已验证工作一致。
- **会议自动隐藏测试与计划同步**：补充 `test/meetingDetector.test.js` 自动测试，覆盖 Windows 未达 UDP 阈值、macOS `pgrep`/`lsof` 路径、非支持平台 fallback，以及扫描失败时保持当前会议状态；同步更新 [meeting-auto-hide-plan.md](docs/archive/meeting-auto-hide-plan.md)，勾选已由自动测试和文档检查证明的任务，保留真实会议、EDR、CPU 和 macOS 权限等手动 QA 项。
- **macOS 低心境透明度调整**：在 macOS 上由于 Electron 透明窗口与系统混合渲染的差异，低心境下的半透明角色可能显得过于透明难辨。现已在 `preload.js` 中暴露 `platform` 并由 `app.js` 为 `document.body` 附加平台类，单独针对 macOS 调整了 `moodFade` 动画的 `opacity` 范围（从 `0.8 - 0.5` 优化至 `0.85 - 0.6`），防止其过高透明度，实现更和谐的视觉还原。
- **macOS 未签名发布流程加固**：调整 Build Installers workflow 的 macOS 发布顺序，先本地构建未签名 DMG/ZIP 并校验 `七九爱宠.app` 外层中文应用名、`DeskPet` 包内可执行文件名和 `CFBundleExecutable`，校验通过后才上传 Release 资产，避免坏包在检查前进入 GitHub Release。

### Fixed

- 修复宠物位于任务栏附近时右键菜单会被任务栏遮挡的问题；菜单现在会限制在当前可行走区域内，并在底部边缘宠物的右上方以更紧凑的间距展开。
- 规范化 `animal_ears` 源图和运行时精灵图边框，使 Cat & Bunny Qijiu 不再比 default 和 birds 皮肤明显偏小。
- 转义 Electron 托盘菜单标签中的字面量 `&`，使英文皮肤名如 `Cat & Bunny` 能正确显示 `&` 字符。
- **会议检测进程查询降级**：当 Windows 环境同时拒绝 `tasklist /fo csv /nh` 和 PowerShell `Get-Process` fallback 时，会议检测现在会保守返回 inactive 并跳过 `netstat`，避免每 5 秒刷 `Meeting detector scan failed: Command failed: tasklist /fo csv /nh`。
- macOS: 禁用 Electron 默认应用菜单，避免系统菜单栏显示不适用的 File/Edit/View/Window 菜单项，同时保留应用自己的托盘菜单和渲染进程自定义菜单。
- **任务栏打招呼防交叠**：修复任务栏/Dock 边缘平台上打招呼或 CP 互动时，边界夹取把两只桌宠重新压回重叠的问题。现在夹取后会保持至少一个宠物宽度的水平间距。详见 [ADR-036](docs/decisions/ADR-036-cp-interaction-anti-overlap.md)。

## [0.6.3] - 2026-06-09

### Added

- **Outlook/Teams 日程提醒规划**：新增 [outlook-teams-calendar-reminder-plan.md](docs/plan/outlook-teams-calendar-reminder-plan.md)，记录基于 Microsoft Graph 读取 Outlook 日程、识别 Teams 会议链接并由桌宠触发低打扰提醒的 MVP 方向；明确主进程认证与 Graph 调用边界、最小权限策略、轮询优先于 webhook 的取舍、任务拆分、风险和 Not Doing 范围。
- **会议自动隐藏 MVP**：新增 `meetingDetector.js` 和 `tools/measure-meeting-udp.js`，主进程会低频检测已知会议应用进程及 UDP 端点数量；当前 Windows Teams 实测阈值为单进程 UDP `>= 5` 且连续 2 次命中时自动隐藏桌宠，低于阈值持续 15 秒后恢复。手动隐藏状态与会议自动隐藏状态分离，用户手动隐藏的桌宠不会在会议结束后被自动显示。新增 [ADR-035](docs/decisions/ADR-035-meeting-auto-hide.md) 记录隐私边界和检测取舍。

### Changed

- **好感度自然衰减机制**：增加了好感度随时间自然消耗的逻辑，设定为每 2 小时下降 1 点（每天下降 12 点）。该衰减同样适用离线结算，增加桌面宠物的真实陪伴感，长线离线后好感可能会清零，但正常的互动（如摸头）可以轻松恢复。
- **Spec-driven plan alignment**: Updated the active `docs/plan/` implementation plans with `Objective`, `Commands`, `Project Structure`, `Code Style`, `Boundaries`, `Success Criteria`, and `Testing Strategy` sections so future implementation work can follow the spec-driven workflow consistently.
- **宗门任务经济系统计划补强**：更新 [zongmen-task-todo-plan.md](docs/plan/zongmen-task-todo-plan.md)，明确 MVP 暂不实现商店 UI，但先定义灵石产出边界、未来消费方向、价格尺度、经济健康指标和 `rewardVersion` 等存档字段，避免只开放奖励获取导致后续通货膨胀。
- **Electron 安全加固**：主宠物窗口、状态窗口和更新进度窗口均显式启用 renderer `sandbox`；更新进度窗口从 `data:` HTML、内联脚本和 `executeJavaScript` 改为本地 HTML/CSS/JS 加最小 preload IPC 通道，保持可见下载进度的同时收紧 CSP。

### Fixed

- **会议检测 tasklist 权限降级**：修复 Windows 环境中 `tasklist /fo csv /nh` 返回 `Access denied` 时，会议自动隐藏检测每 5 秒刷 `Meeting detector scan failed` 的问题。现在会回退到 `powershell.exe Get-Process` 仅查询已知会议应用进程，再继续用 `netstat` 统计 UDP 端点。
- **界面感知窗口边缘续走**：修复活动窗口长时间不变化时 renderer 侧窗口平台 TTL 过期，导致宠物坐到窗口上边缘后很少继续沿边缘走的问题。主进程现在会对未变化的活动窗口 payload 做低频续期，移动系统也会在宠物已经站在活动窗口上边缘时按驻留概率继续沿当前边缘选点。
- **分享食物低饱腹保护**：修复岳七饱腹低于 5 时仍可能触发“分享食物”并继续投喂沈九的问题。现在分食会先检查岳七是否足够支付 5 点饱腹成本；不足时跳过该互动，双方数值和状态保持不变。
- **CP 互动身体交叠修复**：修复了桌宠在触发互动（如打招呼）时如果恰好处于同一坐标（例如被拖拽到一起，或冷却结束时刚好重合）会导致身体图像严重交叠的 Bug。现在互动触发瞬间会动态计算两者水平距离，过近时会智能拉开并重新确保相对朝向，同时限制在屏幕边界内。新增 `ADR-036` 并添加了相关单元测试。

## [0.6.2] - 2026-06-08

### Added

- **UI 性能与视觉还原升级**：新增及更新了 [ADR-034](docs/decisions/ADR-034-ui-performance-and-visual-upgrades.md) 记录。恢复了 `filter: drop-shadow()` 以实现严格贴合小人边缘的精致发光效果；为彻底解决其带来的 CPU 占用飙升问题，去除了发光层的缩放及透明度动画，采用 0 占用的完全静态渲染。同时修复了饥饿/打坐状态下角色变透明的 Bug，确保“身体变半透明”的视觉反馈严格保留给“心境低落”这一设定。另外增加了右键菜单和面板按钮的物理按下触感（Active State），升级了状态面板的玻璃边缘折射质感，并修复了状态条数值跳变导致的微弱抖动（改用等宽字体与回弹动画曲线）。

### Changed

- **休息玩法区分调整**：将右键“休息”从单纯恢复 30 点灵力，调整为恢复 10 点灵力和 15 点心境，并继续消耗 10 点饱腹度，让休息更偏向安抚低心境，和打坐修炼的纯灵力恢复形成区别。
- **AI 智能体研发规范升级**：在 `.geminirules` 和 `AGENTS.md` 的核心原则中强制增加 "Use Skills First"，要求 Agent 在执行代码或文档任务前必须主动加载相应的技能指南。
- **文档规范性修复**：修复了 `ADR-034` 的格式，补充了缺失的 `Alternatives Considered`（替代方案考虑）章节，以严格遵守 `documentation-and-adrs` 技能标准。
- **文档规范性重构**：批量将所有 34 个 ADR 文件的中文标题段落重构为标准的纯英文格式（如 `## Status`、`## Date` 等），同时手动修复了 `ADR-021`、`ADR-027` 和 `ADR-031` 中缺失的必需章节。
- **CSS 规范性修复**：修复了 IDE 报告的多个 CSS Linter 警告（为 Safari 补全 `-webkit-user-select` 前缀，修正了 `backdrop-filter` 顺序，并为 Electron 私有属性补充标准 fallback）。
- **测试配置归一化与文档同步**：将本地打包更新测试配置归档至 `docs/archive/` 目录，并同步更新了 [structure.md](docs/structure.md) 和 [ADR-025](docs/decisions/ADR-025-visible-update-progress-and-local-update-testing.md)。
- **README.md 文档样式统一**：补全了 README.md 中部分三级标题和系统托盘功能列表缺失的 emoji 图标，使其与多语言配置（i18n.js）保持一致。
- **渲染器代码重构**：提取 `app.js` 离线衰减重复逻辑至 `handleOfflineReturn` 统一处理；为 `index.css` 补充设计 tokens；并将全局样式拆分为基于组件的 `context-menu.css`、`dialog-bubble.css` 和 `effects.css`。
- **角色专属颜色互换与语义修正**：将沈九和岳七的专属主题色互换（沈九使用 Jade 灵玉绿，岳七使用 Purple 紫玉色），并全量重命名了 `index.css` 中的 CSS 变量（如 `--color-shenjiu` 等），确保语义完全对齐。
- **前端工程化决策记录**：新增 [ADR-033](docs/decisions/ADR-033-frontend-ui-engineering-and-color-swap.md)，记录了基于组件的 CSS 拆分、Design Tokens 的引入以及角色主题色的互换策略。

### Removed

- **本地打包更新测试配置**：从项目根目录移除了 `electron-builder.update-test-new.yml` 和 `electron-builder.update-test-old.yml`（已移动归档）。

### Fixed

- **彻底修复长时间休眠后小人神秘消失的 Bug**：修复了在 macOS 或强力休眠环境下，因底层高精度计时器时钟回拨或跳跃导致 `deltaMs` 为负数或 0，进而在计算移动向量时引发 `0/0` 导致坐标变成 `NaN` 的严重 Bug。通过在 `app.js` 的 `gameLoop` 中强力拦截 `<=0` 和 `NaN` 的时间跳跃，并在 `MovementSystem.js` 距离计算中增加 `dist === 0` 的零距离除数保护，彻底杜绝了因底层时钟异常引起的坐标崩溃与渲染消失问题。

## [0.6.1] - 2026-06-04

### Added

- **IPC 返回契约决策记录**：新增 [ADR-032](docs/decisions/ADR-032-ipc-result-shape.md)，记录新增和迁移后的 IPC handler 优先使用 `{ success, data }` / `{ success, error }` 结果对象，以及既有广覆盖接口渐进迁移的兼容策略。
- **键盘活动感知计划**：新增 [keyboard-activity-awareness-plan.md](docs/plan/keyboard-activity-awareness-plan.md)，规划仅基于键盘活动节奏影响宠物行为的实现路径，明确不引入用户皮肤导入功能，并记录主进程活动观察、preload 安全订阅、renderer 行为系统、移动/互动降噪、隐私边界与 MVP 切分。

### Fixed

- **Codex 临时目录误提交修复**：从 Git 索引移除误提交为 gitlink 的 `.codex/tmp-baebae-pet`，恢复 `git submodule status` 正常执行，并在 `.gitignore` 中新增 `.codex/tmp-*/` 防止临时工作目录再次入库。
- **IPC 边界加固**：在渲染进程输入触达主进程行为前，校验鼠标穿透、macOS 显示器迁移、状态窗口尺寸和皮肤切换等 IPC 参数。
- **编码检查说明**：确认 README、package、preload 和 changelog 文本均以 UTF-8 正常存储；PowerShell 可能因控制台编码显示乱码，后续不要仅凭终端显示结果重写项目文本。
- **macOS 睡眠模式数值不衰减**：修复了 Mac 进入睡眠模式后桌宠属性（饥饿/灵力/心境）不衰减的 Bug。根因：macOS 的 `performance.now()` 在睡眠期间冻结，导致游戏循环的 `deltaMs > 60000` 检测永远不触发。修复方案：利用 Electron `powerMonitor` 的 `suspend`/`resume` 事件，在主进程记录 `Date.now()` 墙钟时间戳，唤醒后通过 IPC 通知渲染进程用真实时间差结算离线衰减。与原有的 Windows 帧间隔检测路径共存，互不干扰。更新 [ADR-019](docs/decisions/ADR-019-handling-time-jumps-after-system-sleep.md) 补充双轨策略说明。

### Changed

- **IPC 返回契约统一起步**：新增统一 IPC 成功/失败结果 helper，并将 `set-current-skin` 迁移为 `ipcMain.handle` / `ipcRenderer.invoke`，成功返回 `{ success: true, data: { skinId } }`，校验和内部错误返回结构化 `error`；`saveData`、`loadData` 等广覆盖接口保持既有兼容形状。
- **Preload 订阅清理函数**：所有暴露的 `window.electronAPI.on*` 订阅现在都通过共享 preload helper 返回 cleanup 函数。
- **安全决策记录补充**：在 [ADR-014](docs/decisions/ADR-014-electron-security-hardening.md) 中补充 IPC 边界输入校验和 preload 订阅生命周期约束。
- **Release 移除源码归档**：在 Build Installers workflow 的 Windows 和 macOS 两个 job 中各新增一步，使用 `gh release delete-asset` 自动删除 GitHub 为每个 Release 自动附加的 `Source code (zip)` 和 `Source code (tar.gz)` 归档，使发布产物仅包含安装包和说明文件。

## [0.6.0] - 2026-06-02

### Added

- **久坐提醒 MVP**：新增 `breakReminderService.js` 和 `presentationGuard.js`，实现基于 `powerMonitor.getSystemIdleTime()` 的低频采样久坐提醒。默认每 60 分钟提醒一次，空闲 5 分钟自动重置。macOS 不做全屏检测，Windows 全屏/演示模式下延后 60 秒重试。
  - 托盘菜单新增开关和间隔选择（30/45/60/90/120 分钟），配置通过 `electron-store` 持久化。
  - 提醒触发时两个小人瞬移到主显示器中心面对面，显示随机对话气泡（中/英/日各 5 句×2 角色），20 秒后自动消失或点击小人提前关闭。
  - 新增 `testBreakReminder()` 调试入口。
  - 新增 [ADR-031](docs/decisions/ADR-031-break-reminder.md) 记录设计决策。
  - 新增 41 项自动化测试覆盖计时、空闲重置、演示延后、配置归一化和跨层集成。

### Changed

- **久坐提醒文档补充**：在 `readme.txt`、`readme_en.txt` 和 `readme_ja.txt` 中补充久坐提醒功能和托盘控制说明，包括提醒间隔选项、隐藏时不补弹以及空闲重置行为。
- **久坐提醒三语文案统一**：对齐三种语言中的久坐提醒标签和对话文案，使其与当前 i18n 用词保持一致。
- **初始发呆时间配置化**：启动时岳七和沈九的初始发呆计时器现在统一使用 `CONFIG.IDLE_DURATION_MIN/MAX`，不再分别使用两套硬编码随机范围。
- **文档规范补齐**：补齐 `ADR-010` 历史编号保留记录，为 `ADR-019` 增加备选方案说明，并同步 `docs/structure.md` 中的窗口感知架构索引。
- **托盘菜单与文档优化**：将 macOS 专属的“切换屏幕”选项调整至托盘菜单上半部分（“重置位置”下方）；为 `README.md` 补齐了“久坐提醒”与“界面感知”功能的详细说明，并统一了 `readme.txt` 中托盘菜单项的排版格式。

### Fixed

- **macOS 多显示器热拔插与跨屏迁移修正**：修复了在桌宠运行期间插入外接显示器时，因 macOS/Electron 偶尔漏报或延迟触发 `display-added` 事件，导致主程序未能及时识别新屏幕的问题。通过在“活动窗口感知”循环中加入降级轮询检测（Fallback Polling），确保热插拔后托盘菜单能正确恢复“切换屏幕”选项，并使桌宠在走到新屏幕边界时能够正确触发跨屏迁移，不再走入未渲染的虚无区域。
- **macOS 多显示器迁移修正**：让边缘自动迁移把 `WALK_TARGET_MARGIN` 计入触发范围，避免宠物正常行走时永远到不了 5px 边缘阈值；补充相邻显示器选择回归测试，并移除多屏适配路径的调试日志。
- **恢复 macOS 多显示器支持**：修复了因代码合并丢失的 macOS 多显示器单屏迁移功能。恢复了通过拖拽至屏幕边缘跨屏，以及通过托盘菜单“切换屏幕”选项在不同显示器间迁移桌宠的能力，并解决了因原实现中坐标偏移导致的闪回问题。
- **久坐提醒状态恢复修正**：避免提醒投递失败后服务一直等待 renderer 关闭回执，并允许界面感知关闭时继续触发久坐提醒。
- **久坐提醒主显示器定位修正**：通过 `screen-info` 的 `walkAreas` 传递主显示器标记，使提醒位置使用 `screen.getPrimaryDisplay()` 对应的 walkArea，不再按面积最大的显示器区域推断。
- **安全性修复**：修复 `main.js` 中的潜在路径遍历漏洞（增强 `scanAvailableSkins` 的路径校验）与 XSS 跨站脚本风险（将更新进度窗口的动态数据流从 HTML 字符串插值重构为完全静态 HTML 加安全的 `executeJavaScript` 调用）。

## [0.5.1] - 2026-05-29

### Changed

- **三语用户说明更新**：在 `readme.txt`、`readme_en.txt` 和 `readme_ja.txt` 中补充界面感知/Realm Awareness/境界に乗る的托盘菜单入口与行为说明，明确桌宠会感知活动窗口、任务栏或 Dock 的边缘。
- **CP 互动心境收益对等调整**：将所有 CP 互动中七哥（岳七）的心境收益统一调整为与小九（沈九）相同：分享食物 `+3`，一起修炼 `+5`，亲亲 `+10`，拥抱 `+8`，打招呼 `+1` 不变。

## [0.5.0] - 2026-05-29

### Added

- **窗口感知 MVP**：新增主进程活动窗口 provider、面向渲染进程的安全 IPC 订阅、渲染进程 `WindowAwarenessSystem`，以及移动目标接入，使 idle 状态下的桌宠可以走到 Windows 当前活动窗口顶部边缘。
- **任务栏/Dock 平台走动**：从显示器 `bounds/workArea` 推导底部横向任务栏平台，并通过 `screen-info` 传给渲染进程，使桌宠在没有窗口平台优先目标时可以低频走到任务栏上边缘停留；解除 `win32` 限制，**正式支持 macOS 底部 Dock 平台感知**；DevTools 新增 `debugTaskbarPlatforms()` 和 `testTaskbarAwareness()` 调试入口。
- **表面感知托盘开关**：Windows 和 macOS 的托盘菜单均提供该开关（在 macOS 上，因活动窗口感知仍处于兜底不可用状态，该开关实际用于控制是否在 Dock 上行走）；Linux 等其他平台显示不可用兜底文案；DevTools 新增 `debugWindowAwareness()` 调试入口。
- **窗口感知架构记录**：新增 [ADR-030](docs/decisions/ADR-030-window-awareness.md)，记录 provider 边界、fallback 行为和 macOS 后续支持范围。
- **修仙状态面板彩蛋**：在状态面板右下角新增了一行不显眼的白色加粗半透明英文水印“Make QiJiu Great Again!”，提升了趣味性。

### Changed

- **移动目标选择**：`MovementSystem` 现在可通过 `setSurfacePlatforms()` 接收活动窗口平台和任务栏平台；窗口平台优先，任务栏/Dock 平台低频出现。
- **任务栏与活动窗口边缘驻留**：小宠物如果走到了任务栏/Dock 或活动窗口上边缘停下，在重新选择移动目标时会有 70% 的概率继续沿着当前边缘左右溜达，而不是立刻跳回到普通桌面。
- **表面感知降级回退**：窗口感知数据过期、不可用、最小化、最大化、全屏或被关闭时，仍无缝回退到现有显示器 walk area 行为。
- **托盘菜单分组优化**：将“窗口感知”功能开关移动至下方，与语言、自动启动等统一归为“软件功能”组。
- **本地化文案优化**：将日语的“窗口感知（ウィンドウ感知）”功能名优化为更有桌宠氛围的“ウィンドウに乗る”；明确了三国语言中更新弹窗里的“重启”文案为“重启桌宠/应用”，消除了用户误认为是系统重启的顾虑。
- **表面感知文案修仙化**：将中日英三语的“窗口感知”托盘文案统一修改为更具修仙代入感的“界面/境界感知”（中文：界面感知，英文：Realm Awareness，日文：境界に乗る），避免在修仙游戏世界观中出现“UI”或“Window”等出戏的现代词汇。
- **状态面板自适应排版**：将修仙状态面板底层的属性排版从固定宽度的 Flexbox 重构为 CSS Grid，并将状态标签列设为 `max-content`。这彻底解决了在中文和日文环境下（因标签字数较少）状态条左侧留白过多、显得短小的问题，使得任何语言下彩色状态条都能无缝撑满剩余空间并完美对齐。
- **窗口感知验收与文档规范**：在 `docs/plan/window-awareness-plan.md` 中核对了所有自动化测试与手动验证项；并将 `ADR-030-window-awareness.md` 翻译为中文，统一项目文档语言规范。

### Fixed

- **窗口感知内存压力**：将 Windows 活动窗口采样频率从 `3000ms` 降低到 `10000ms`，并将 renderer 侧窗口平台 TTL 延长到 `22000ms`，减少反复启动 PowerShell/User32 provider 的成本，同时让平台缓存稳定覆盖两个采样周期。
- **窗口顶部平台循环**：当桌宠无法完整站在活动窗口顶部可见区域内时，跳过该窗口顶部平台；并将靠近屏幕顶部的过期窗口平台目标重新定向回普通可行走区域。
- **窗口感知探测**：Windows 活动窗口采样现在会跳过本应用自己的前台窗口，并沿 z-order 继续查找后方窗口，使 DevTools 中执行探测时也能找到底下的外部窗口。
- **活动窗口上的桌宠输入**：鼠标停留在桌宠身上时不再让交互租约自动过期，避免拖拽和右键菜单点击穿透到下方的非最大化活动窗口。
- **窗口顶部目标概率**：修正活动窗口平台目标选择，使 `70%` 的窗口顶部概率和实际坐标范围一致，未命中时不再偷偷继续使用窗口顶部平台。
- **窗口平台缓存 TTL**：将 renderer 侧窗口平台 TTL 提高到 `22000ms`，覆盖主进程 `10000ms` 采样间隔，避免 `main.platform` 有值但 `renderer.platform` 周期性变成 `null`，导致宠物很少采用窗口顶部目标。
- **状态面板底部裁剪修复**：将状态窗口向主进程发送动态高度调整的测量基准从内部的 `contentEl.scrollHeight` 修正为整块面板的 `panel.scrollHeight`，修复了面板新增底部元素后导致计算高度不足，从而在 `overflow: hidden` 限制下把圆角和底部文字“一刀切”的问题。
- **测试稳定性修复**：在 `movementSystem.test.js` 中通过 mock `Math.random` 修复了偶发的窗口感知行走目标越界测试失败问题，保证 CI 自动化测试的绝对确定性。

## [0.4.3] - 2026-05-27

### Added

- **macOS 托盘切换屏幕菜单**：多显示器环境下新增“切换屏幕”托盘子菜单，可手动将桌宠移动到指定屏幕，并标记当前所在屏幕。
- **显示器窗口适配辅助模块**：新增 `displayFit.js`，用于合并 Electron 显示器变化事件、判断窗口 bounds 是否已匹配目标值，并在重新设置窗口大小前桥接 min/max 尺寸约束。

### Changed

- **macOS 手动更新机制优化**：在无证书环境下，点击“检查更新”时，现在会先通过 GitHub API 获取最新版本，并在弹窗中清晰对比当前版本号与最新版本号。如果没有新版本，会提示“已是最新版本”。此外，在检查更新期间，托盘菜单会显示为“正在检查更新...”。
- **CP 互动心境收益调整**：调整自动互动的双方心境收益分布；一起修炼为岳七 `+8`、沈九 `+5`，亲吻为岳七 `+2`、沈九 `+10`，拥抱为岳七 `+2`、沈九 `+8`。
- **多显示器 ADR 更新**：补充 `ADR-022` 中托盘切换屏幕和显示器热插拔刷新等设计边界。
- **项目结构文档更新**：补充 `displayFit.js`、显示器事件合并机制、测试覆盖和 `ADR-028` 索引。

### Security

- **依赖安全审计与修复**：运行全量 `npm audit` 和生产依赖 `npm audit --omit=dev`，修复 dev 依赖链中的 `tmp <0.2.6` high 漏洞；复核后全量与生产依赖审计均为 `0 vulnerabilities`。见 [ADR-029](docs/decisions/ADR-029-security-audit-and-local-hardening.md)。
- **DOM 注入面硬化**：将 `PetRenderer` 的动态宠物节点渲染从 `innerHTML` 改为 `document.createElement` / `textContent`，并新增测试防止回退到动态 HTML 拼接。
- **脚本命令注入面硬化**：将 `scripts/convert_images.js` 中的 `ffmpeg` 调用从 shell 字符串改为 `spawnSync` 参数数组，避免带特殊字符的文件路径影响命令解析。
- **本地密钥忽略规则补齐**：在 `.gitignore` 中补充 `.env.local`、`.env.*.local` 和 `*.key`，降低本地配置或私钥误提交风险。

### Fixed

- **Electron 开发启动环境修复**：修复依赖同步后 `node_modules/electron/dist/electron.exe` 缺失导致 `npm run dev` 报 `Electron failed to install correctly` 的问题，重新安装 Electron 42.2.0 二进制并验证 `electron --version` 返回 `v42.2.0`。
- **macOS 数位板连接后窗口和桌宠图片多次 resize**：修复连接数位画图板后，Electron 连续触发 `display-added` / `display-removed` / `display-metrics-changed` 导致主透明窗口和宠物视觉比例短时间多次变化的问题。现在显示器变化事件会先合并等待 `250ms`，只应用最后一次窗口适配；设置新 bounds 前会临时放宽 min/max 约束，完成后再锁回目标尺寸，避免 macOS/Electron 在旧约束和新 bounds 之间来回校正。见 [ADR-028](docs/decisions/ADR-028-coalesce-display-metrics-window-fit.md)。
- **macOS 显示器热插拔菜单刷新**：显示器新增、移除或参数变化时同步刷新托盘菜单，避免“切换屏幕”列表继续使用过期的显示器信息。
- **Windows 升级安装后桌面重复快捷方式**：修复通过安装包覆盖升级后，桌面出现两个快捷方式的问题。根因：NSIS `oneClick: false` 模式下升级安装时，安装程序会无条件创建快捷方式，若用户在历史版本中将快捷方式从开始菜单拖到桌面，或者旧版安装产生了多余的 `.lnk` 文件，则新安装的快捷方式与旧文件同时存在。修复方案：在 `build/installer.nsh` 的 `customInstall` 宏中主动清理桌面和开始菜单下的旧 `DeskPet.lnk`（历史曾用名，当前不适用），并记录此问题供后续深入排查。
- **Windows 修仙状态窗口宽度自动增大**：修复状态窗口在 Windows 上打开后宽度持续增大的问题。根因是一个渲染→调整→渲染的反馈循环：`getBoundingClientRect()` 读到的宽度随父容器变化，每次 `setContentSize()` 后窗口变宽，`width: 100%` 的 panel 跟着变宽，导致下次测到的值更大，如此循环。修复方案：将 `.status-panel` 改为 `width: max-content`（panel 由内容驱动而非父容器），并改用 `panel.scrollWidth`（内容固有宽度，不随窗口变化）测量宽度，彻底打断反馈循环；同时保留 `min-width: 320px` / `max-width: 480px` 兜底，适应不同系统字体和 DPI 缩放。见 [ADR-027](docs/decisions/ADR-027-status-window-width-growth-fix.md)。

## [0.4.2] - 2026-05-26

### Added

- **macOS 多显示器单屏迁移模式**：macOS 下桌宠主窗口改为覆盖当前显示器，并支持走到屏幕边缘或拖拽到相邻屏幕时迁移窗口，让桌宠在多屏环境中切换显示器时更稳定。
- **多显示器相邻屏幕识别测试**：为相邻显示器查找逻辑补充右侧、左侧、负坐标、小间隙、无重叠和非法输入等回归测试。

### Changed

- **项目结构文档更新**：重写 `docs/structure.md`，补齐当前目录树、主进程/渲染进程职责、皮肤、多语言、更新、多屏、测试覆盖和 ADR 索引说明。
- **多显示器 ADR 更新**：补充 `ADR-022` 中 macOS 单屏窗口迁移模式、相邻屏幕识别、拖拽跨屏迁移等设计边界。
- **性能优化**：移除 `PetRenderer` 中冗余的 `pet--flipped` DOM 类操作，减少无意义的重绘。
- **发布脚本兼容性**：改进 `push.sh` 脚本，增加 Linux (`xdg-open`) 和 Windows (`start`) 跨平台打开 CHANGELOG.md 的兼容支持。
- **图片转换脚本鲁棒性**：提高 `convert_images.js` 对 `.png` 大小写的兼容，并使用精确的正则表达式替换避免误伤文件路径。
- **文档中文化与内容更新**：将发布代码签名说明、代码审查报告、多显示器调试交接文档以及项目结构等相关文档翻译并更新为中文。

### Fixed

- **macOS unsigned installer workflow**: Stop running unconditional `codesign --verify` on unsigned macOS build outputs, so x64 and arm64 unsigned packages no longer fail metadata validation after packaging.
- **macOS 手动更新启动兼容性**：打包时保留外层 `七九爱宠.app` 名称，但将包内 `CFBundleExecutable` 改为 ASCII 的 `DeskPet`，避免覆盖安装后 Finder / LaunchServices 找不到中文可执行文件而表现为 Dock 图标跳动后无法加载；同时更新手动更新提示，要求用户先退出旧版本再替换应用。
- **macOS 系统版本说明校正**：显式声明安装包最低支持 macOS 12.0，与 Electron 42 生成的 `LSMinimumSystemVersion` 保持一致，避免 macOS 11 用户误以为当前包可运行。
- **macOS 发布流程保护**：在 Release Preflight 和 Build Installers 两个 GitHub Actions workflow 中增加 macOS 可执行文件元数据校验，防止 `CFBundleExecutable` 回退到中文文件名后仍被发布。

## [0.4.1] - 2026-05-25

### Added

- 新增 DevTools Console 调试入口 `testGreet()`，可手动触发问候互动。
- **第二套皮肤“鸟塑七九・凉拌仓鼠”**：
  - 新增了 `src/assets/birds/` 资源目录，图片均已转换为 256px WebP 格式。
  - 在 `src/data/i18n.js` 中增加了中/英/日多语言皮肤名称支持。

### Changed

- **皮肤菜单排序逻辑优化**：`main.js` 中的皮肤扫描逻辑会强制确保 `default` 皮肤始终排在托盘菜单的第一位。

### Fixed

- **固定角色朝向资源，移除图片镜像翻转**
  - 移除 `.pet--flipped` 对角色图片的 `scaleX(-1)` 镜像效果，避免任何状态下出现左右翻转。
  - 互动问候时改用对应方向行走素材的第二帧作为静态朝向图，确保两人面对面且不依赖图片翻转。
- **macOS 更新机制优化（无证书适配）**：
  - 修复了 macOS 无 Apple Developer 证书（Ad-hoc 自签名）时，因新旧版本代码签名不匹配触发 Squirrel.Mac 校验报错（`Did not pass validation: コードは指定されたコード要件を満たしていません`）导致更新流程阻断的问题。
  - 重构了 macOS 下的更新管理器逻辑，新增 `createMacManualUpdateManager` 专用于无证书环境。当用户在 macOS 平台点击“检查更新”时，绕过 Squirrel 自动更新，改为弹窗引导并使用浏览器打开 GitHub Releases 页面供用户下载最新 DMG 覆盖安装。
  - 在 `src/data/i18n.js` 中补充了中、英、日三种语言对应的 macOS 手动更新引导文案及按钮文本（`updateMacManualTitle` / `updateMacManualMsg` / `updateMacManualBtn`）。

## [0.4.0] - 2026-05-24

### Added

- **macOS 原生支持**：
  - 在 macOS 运行时自动隐藏 Dock 图标 (`app.dock.hide()`)。
  - 支持 macOS 菜单栏托盘图标的原生单色模板图像 (`setTemplateImage(true)`)。
  - 实现 macOS 下完整的自动启动设置适配 (`openAsHidden`)。
  - 为 macOS 桌面端添加高分辨率的 `src/assets/icon.icns` 图标。
  - 在 `package.json` 中配置了多架构打包目标（针对 `x64` 和 `arm64` 的 `dmg` + `zip`）。
  - 在 GitHub Actions 中添加了 macOS 安装包构建任务 (`build-macos-installer`)，以在发布 Release 时自动与 Windows 版本一同发布。
  - 在 Release Preflight 工作流中添加了 macOS 冒烟包校验 (`preflight-mac`)。
  - 在 `README.md`、`readme.txt`、`readme_en.txt` 和 `readme_ja.txt` 中添加了详细的多语言 macOS 下载、安装及绕过 Gatekeeper（安全隐私限制）的说明。
- 新增 `docs/decisions/ADR-025-visible-update-progress-and-local-update-testing.md`，用于记录可视化更新进度窗口以及本地打包更新测试的设计决策。
- 新增 `electron-builder.update-test-old.yml` 和 `electron-builder.update-test-new.yml`，用于在不发布 GitHub Release 的情况下进行本地更新程序验证。

### Changed

- 重构 `createTray`，使其在 macOS 下使用模板图像自动反色，同时在 Windows 下保留编程式位图绘制。
- 在“检查更新”后立即显示专属进度窗口；在确认下载后，将其复用为基于百分比的下载进度窗口。
- 通过注入 `updateProgressUi` 适配器，将 `updateManager.js` 与主进程进度窗口解耦，同时保留现有的结果对话框和托盘状态。
- 忽略 `dist-update-test/` 下的一次性本地更新测试输出。
- 新增 `docs/plan/window-awareness-plan.md`，记录窗口感知（window-awareness）特性的实现计划。

## [0.3.1] - 2026-05-22

### Changed

- 将默认桌宠运行时图片资源从 PNG 切换为 256px WebP，并保留全套预加载策略以降低状态切换闪烁风险。
- 调整发布打包配置，排除 docs、test、.github 和 dist，避免全分辨率备份素材进入安装包。
- 扩展 Release Preflight 触发路径，让 src 资源和渲染代码变化也会自动触发发布预检。

### Fixed

- 保留 SpriteView 图片加载失败时的 emoji fallback，避免回退内容变成文字占位。
- 为默认 WebP 资源尺寸增加纯 Node 测试，避免 GitHub Actions 依赖 Python/Pillow 环境。

## [0.3.0] - 2026-05-21

### Added

- **多语言支持 (i18n) 架构**：新增 `src/data/i18n.js` 作为统一的多语言字典，支持中文 (zh)、英文 (en) 和日文 (ja)。
- **语言运行时热切换**：主进程增加向所有窗口广播 `locale-changed` 机制，右键菜单和系统托盘均能实时切换主窗口和状态面板语言。
- **状态面板缓存重绘**：状态窗口监听 `locale-changed` 并使用 `lastRenderData` 立即更新现有属性面板上的多语言数值。
- **多语言发布说明**：新增 `readme_en.txt` 和 `readme_ja.txt`，对齐 `i18n.js` 的英日界面词与 emoji，并让发布工作流校验、上传三种语言的说明文件。

### Changed

- **气泡重叠与换行策略**：单人对话框气泡保持 `nowrap` 风格，双人互动气泡限制 `max-width: 130px`、启用 `pre-wrap` 向上增长，防止英文等长句重叠。
- **状态栏对齐美化**：状态面板属性标签宽由 `72px` 增加至 `85px`，增加 `white-space: nowrap`，防止英文属性名（如 `Affection`）换行，使 UI 更加美观对齐。
- **全局多语言适配**：清理并重构 `debug.js`、`updateManager.js` 中的硬编码中文，改用统一的翻译字典接口。

### Fixed

- **托盘语言覆盖**：皮肤名称和托盘悬浮提示改为跟随当前语言切换。
- **i18n 兜底安全性**：修复 `I18N` 全局缺失时兜底路径仍可能抛出 `ReferenceError` 的问题。
- **更新弹窗测试覆盖**：补充真实翻译函数注入后的版本插值和错误详情前缀回归测试。

## [0.2.6] - 2026-05-20

### Added

- **代码规范规则集**：根据 Karpathy 编程指南定制了适用于本项目的 `.geminirules` 开发规范规则文件。
- **发布前文档校验**：在 Release Preflight 工作流中新增对 `readme.txt` 存在性的自动校验步骤，防止漏发说明文档。

### Changed

- **Release 文档自动发布**：在 Build Windows Installer 工作流中增加了通过 GitHub CLI 自动向 GitHub Release 上传 `readme.txt` 的步骤，并同步将其打包进 Actions 构建 Artifacts。
- **皮肤素材需求文档更新**：更新了 `docs/skin_assets_requirements.csv` 和 `.xlsx`，补充了沈九吃太撑互动的 `throwup.png` 资源需求及双人定位说明。

### Fixed

- **依赖安全漏洞修补**：通过 `npm audit fix` 升级了项目依赖库，修复了 Electron 等 13 个已知的安全漏洞。
- **IPC 数据存储键校验**：在主进程数据持久化接口中增加了白名单校验，限制可读写的存储键值，增强了进程间通信的数据安全性。

## [0.2.5] - 2026-05-19

### Added

- `shareFood` 互动新增吃太撑分支：当沈九饱腹 `+10` 后超过 100 时，互动图改为 `throwup.png`。
- 调试入口新增 `testsharefood()` 小写别名和 `testShareFoodThrowup()`，方便在 Console 里直接验证吃太撑分支。
- 新增 `docs/plan/cangqiong-pomodoro-plan.md`，记录“苍穹山派”番茄钟实施计划，包含非工作软件定义、前台窗口识别、触发阈值和测试场景。
- 新增 `docs/plan/zongmen-task-todo-plan.md`，记录“宗门任务”待办事项实施计划，包含灵石/好感度奖励区分、任务系统数据模型、状态窗口 UI 和持久化方案。

### Changed

- 吃太撑分支的互动对白固定为岳七“小九你怎么了？”、沈九“呕~~”。
- 重写 `readme.txt` 为更面向普通用户的说明，保留养成数值、互动阈值和原有 emoji，并改为带 BOM 的 UTF-8 编码以减少中文 Windows 打开乱码。

## [0.2.4] - 2026-05-18

### Added

- **多显示器调试交接文档**：新增 `docs/plan/multi-display-debug-handoff.md`，记录跨屏移动相关改动、当前遗留问题、用户显示器布局线索和后续排查建议，便于后续 agent 接手。
- **多显示器边界决策记录更新**：重写 `docs/decisions/ADR-022-multi-display-support-boundary.md`，记录混合 DPI 坐标转换、`walkAreas.scaleRatio`、视觉缩放和调试入口的最终方案。

### Changed

- **系统托盘菜单分组**：用分割线区分桌宠功能和软件功能，并将“开发者工具”限制为开发态显示，安装包版本不再展示该入口。
- **互动覆盖层缩放常量命名**：将互动覆盖图宽度、顶部偏移和气泡间距提取为命名常量，并补充 `scaleRatio` 缩放注释，减少后续维护误判。
- **多显示器窗口覆盖逻辑调整**：主桌宠窗口允许大于单屏并在创建及显示器变化时重新设置虚拟桌面 bounds，解决开发态拖曳到主屏边缘被无形墙挡住的问题。
- **桌宠移动边界逻辑调整**：`MovementSystem` 改为基于真实显示器 `workArea` 列表选择目标点，并支持跨显示器接缝及显示器间坐标空洞的移动桥接。
- **混合 DPI 坐标管线调整**：`displayBounds.js` 将 Electron 显示器 DIP 坐标转换为主窗口内 renderer 坐标，并为每个 `walkArea` 附带 `scaleRatio`，供移动系统和视觉层共用。
- **多屏视觉缩放统一**：桌宠本体、右键菜单、灵力光晕和粒子效果会根据所在显示器缩放比例自动调整，并使用缩放后的视觉中心对齐。
- 更新 `docs/skin_assets_requirements.csv`，补充双人互动时的画面占位说明（沈九需在左边），并转存为带有 BOM 的 UTF-8 格式以修复 Excel 乱码问题。
- **系统架构文档全面更新**：更新 `docs/structure.md`，同步了多显示器坐标管线、独立状态窗口架构、SpriteView 预加载优化以及调试工具 `debug.js` 的最新描述。
- **架构图语法修复**：修正了 `structure.md` 中 Mermaid 图表的语法错误，确保多级子图在渲染引擎中正常显示。

### Fixed

- **副屏互动覆盖层缩放**：修复亲亲、拥抱、一起修炼、分食物等双人互动覆盖图、对话框大小和字体在副屏上仍按主屏比例显示的问题。
- **跨屏拖曳和回程移动**：修复主窗口未正确覆盖副屏导致桌宠坐标跑出主屏后不可见、以及桌宠从副屏走回主屏时被接缝边界夹住的问题。
- **副屏右/下边缘越界**：修复混合 DPI 多显示器布局下，桌宠在副屏右边缘或下边缘继续走入不可见区域的问题。
- **副屏视觉大小漂移**：修复桌宠走到副屏后角色本体、右键菜单和灵力效果视觉大小不一致的问题。
- **灵力效果中心偏移**：修复喂食、修炼等光晕和粒子效果缩放后不再对准小人视觉中心的问题。
- **多显示器移动回归测试**：新增覆盖随机目标落点、可见区域夹取、显示器间空洞桥接、旧目标越界夹取、副屏返回主屏接缝移动、`scaleRatio` 保留和灵力效果视觉缩放的测试。

## [0.2.3] - 2026-05-14

### Added

- **皮肤系统框架 (Skin System)**：新增 `SkinManager` 模块，为桌宠提供多套皮肤支持。
- **动态资源加载**：重构 `SpriteView` 和 `PetRenderer`，支持运行时通过 `applySkin` 异步预加载并无缝切换角色贴图，消除切换时的闪烁。
- **系统托盘集成**：托盘菜单新增「🎨 切换皮肤」子菜单，并支持通过 IPC 动态扫描 `src/assets/` 目录下的可用皮肤文件夹。
- **皮肤偏好持久化**：`TimeSystem` 存档新增 `skinId` 字段，启动时自动恢复上次选择的皮肤；旧存档缺少该字段时回退到 `default`。
- 新增针对 `SkinManager`、主进程集成、渲染进程接线与 `TimeSystem` 皮肤存档的大量单元测试。

### Changed

- 调整养成数值平衡：自动互动冷却从 20 秒提高到 1 分钟，灵力/心境自然消耗提高到每 5 分钟 -2；单人打坐改为每秒恢复 1 点灵力，“一起修炼”按单人完整打坐收益的 1.5 倍四舍五入计算，分享食物恢复值回到上一版。
- **资源目录结构重构**：将所有原散落在 `src/assets/` 下的角色图片归档至 `src/assets/default/` 目录，奠定基于文件夹约定的皮肤管理规范。
- 更新系统结构文档与素材需求 CSV，明确 `src/assets/{skinId}/` 的皮肤文件夹约定、渲染注入流程和图标不随皮肤切换的边界。
- 整理计划文档状态，将已完成的安装包与自动更新计划归档至 `docs/archive/`，并更新根目录结构文档中 `docs/plan` 与 `docs/archive` 的职责说明。

### Fixed

- 修复更新失败弹窗只显示笼统失败文案的问题；现在会识别嵌套网络错误、404 和下载中断，并在 GitHub 更新源不可达时给出更准确的原因摘要。
- 修复开发态托盘菜单中重复显示两个“检查更新”入口的问题；安装态共用同一菜单模板，也会只保留一个更新入口。

> 发布时已知问题：**副屏不可见区域仍待排查**：桌宠已可拖曳到副屏并从副屏走回主屏，但仍可能走入副屏上视觉不可见的位置。后续需结合运行时坐标、`walkAreas`、`display.scaleFactor` 和实际皮肤可见尺寸继续定位。

## [0.2.2] - 2026-05-13

### Added

- 新增对话气泡替换与多宠物气泡清理的回归测试。
- 新增交互灵气汇聚动效，在进食、打坐、抚摸、休息和双人互动时显示轻量光晕反馈。

### Fixed

- 修复旧对话气泡的定时器误删同一宠物新气泡的问题。
- 修复通过 IPC 修改开机启动设置后，托盘开机启动文案没有同步刷新的问题。
- 修复从待机切换到行走时残留 `.pet--flipped` 类，导致 SpriteView 方向行走帧被二次翻转的问题。
- 修复开发态运行时可能把 Electron 开发可执行文件注册为 Windows 开机启动项的问题。
- 修复角色从静止切换到行走时首轮帧图加载和方向延迟导致的短暂闪烁。

### Changed

- 调整托盘更新与开机启动菜单文案，让状态表达更清晰。
- 更新应用图标资源，替换 `icon.png` 与 `icon.ico`。
- **角色默认朝向与互动转身逻辑**：
  - 为岳七（左侧）和沈九（右侧）设定了符合美术立绘设定的默认侧脸朝向。
  - 优化了两人互动时的身体朝向逻辑：当触发互动时（如打招呼），系统会根据两人的相对坐标使他们自动“面对面”。
  - 引入了基于 `.pet--flipped` 的 CSS `scaleX(-1)` 翻转机制，精细化处理朝向。此翻转仅应用于发呆、互动等静态表现，不会干扰行走状态已有的原生四帧动画，彻底解决了朝向生硬的问题。

## [0.2.1] - 2026-05-12

### Fixed

- **数位笔/触控体验修复**：
  - 修复了数位笔长按无法稳定唤出右键菜单的问题。通过在 CSS 中为 `.pet` 和 `.context-menu` 添加 `touch-action: none`，禁用了浏览器对触控手势（如平移、滚动）的默认拦截，使笔尖长按右键能稳定触发。
  - 修复了使用数位笔点击菜单选项时偶尔无效（吃事件）的 bug。将 `ContextMenu.js` 的选项监听器由 `click` 变更为 `pointerdown` 并使用 `e.currentTarget` 获取正确元素，消除了笔尖微小抖动导致的事件取消问题，提升了响应可靠性。

## [0.2.0] - 2026-05-12

### Added

- **全新角色皮肤上线**：全面更换了岳七与沈九的角色美术资产，包含单人待机、行走、以及各类特殊互动状态下的高精细度皮肤。
- **多显示器全覆盖支持**：主窗口现在自动计算并覆盖所有显示器的虚拟桌面区域 (`getVirtualDisplayBounds`)，确保桌宠可以在多屏之间无障碍穿梭。
- **独立状态面板窗口**：重构了状态面板实现方式。现在状态面板拥有独立的、非透明的 Electron 窗口 (`src/status.html`)，支持跨显示器拖拽，彻底解决了原先 DOM 遮罩层无法超出主窗口边界的问题。
- **UI/UX 改进计划**：新增 `docs/plan/ui-ux-improvement-plan.md`，规划了“水墨仙侠”美学提升路径。
- **点击穿透租约机制**：在主进程引入 `setPetWindowMousePassthrough`，支持带超时的交互激活，提升了在复杂 UI 交互下的鼠标穿透/拦截切换的稳定性。
- **多显示器边界计算工具**：新增 `displayBounds.js` 及其测试，用于辅助计算多屏布局下的可用工作区。

### Fixed

- **互动图像尺寸优化**：将双人互动覆盖层图像尺寸从 220px 缩减至 176px（原尺寸的 80%），使其与单人图像比例更和谐，并同步调整了垂直显示位置。
- **状态条视觉对齐修复**：修复了状态面板中进度条视觉上始终显示为满格的 Bug。
- **默认状态初始化**：在 CSS 中将状态条初始宽度设为 0，消除了数据加载前的视觉瑕疵。

### Changed

- **架构解耦**：`src/ui/StatusBar.js` 演变为通信代理，负责将渲染进程的宠物数据快照同步至独立的状态面板窗口。
- **窗口管理优化**：主窗口现在会监听显示器插拔及分辨率变化事件 (`display-metrics-changed`) 并自动调整大小。

## [0.1.8] - 2026-05-11

### Added

- **托盘手动检查更新**：新增 `updateManager.js` 与托盘菜单入口，打包版本可通过 GitHub Releases 检查并下载更新。
- **发布决策记录**：新增 `docs/decisions/ADR-020-windows-release-and-code-signing.md`，记录 Windows Release、手动 tag 发布修正与代码签名策略。
- **Windows 可选代码签名发布流程**：GitHub Actions 可在存在签名密钥时生成签名安装包；没有 `WIN_CSC_*` secrets 时会继续生成未签名安装包，适合小范围分发。
- **签名验证脚本**：新增 `scripts/verify-signatures.ps1` 和 `npm run verify:signatures`，用于检查安装包的 Authenticode 签名状态。
- **更新管理器测试**：新增 `node:test` 覆盖更新检查、下载确认、安装确认、进度条和常见失败提示。

### Changed

- **Windows 可执行文件签名**：默认关闭 `build.win.signAndEditExecutable`，避免小范围发布被付费证书阻塞；CI 在检测到签名 secrets 时可临时启用签名。
- **NSIS 安装环境初始化**：安装脚本在自定义安装阶段设置输出目录并请求管理员权限，降低中文路径或受限环境下插件目录初始化失败的概率。
- **证书文件保护**：`.gitignore` 新增证书和私钥文件类型，降低误提交签名材料的风险。

## [0.1.7] - 2026-05-11

### Changed

- **GitHub Actions 兼容性维护**：将安装包 workflow 使用的官方 actions 升级到 Node.js 24 runtime 兼容版本，避免 GitHub Actions 的 Node.js 20 deprecation warning。
- **Release workflow 修正**：修复手动执行安装包 workflow 时只创建 tag、构建发布 job 被跳过的问题；手动运行现在会在同一次 workflow 中创建/复用 tag 并继续构建发布。
- **文档路径清理**：将归档 walkthrough 和结构文档中的本机绝对路径替换为仓库相对路径，减少环境绑定。

## [0.1.6] - 2026-05-10

### Added

- **后续功能扩展规划**：新增 `docs/plan/feature-ideas-plan.md`，从生产力工具、环境感知与沉浸感、以及皮肤图鉴收集三个维度规划了桌宠未来的长线功能。

### Changed

- **系统架构图档更新**：更新 `docs/structure.md`，在架构图及渲染链条中补充了已重构上线的 `SpriteView` 组件，移除了已废弃的 `PetAnimations.js` 相关描述，并更新了后续拓展方向。

### Fixed

- **睡眠模式时间跳跃处理**：修复了电脑休眠唤醒后 `deltaMs` 巨大导致数值不更新、对话不触发以及物理系统潜在崩溃的 Bug。
  - 引入了睡眠唤醒自动检测与即时离线结算机制。
  - 保留未满一个衰减周期的离线时间余量，避免 60 秒到 5 分钟之间的挂起时间被吞掉。
  - 增加了唤醒后的“离线时长”对白提示。
  - 优化了 `TimeSystem` 累加器逻辑，增强了极端时间跨度下的稳定性。
- **架构决策记录**：新增 ADR-019 详细记录了睡眠模式的时间处理策略。

## [0.1.5] - 2026-05-09

### Added

- **`.geminiignore`**：新增 Antigravity AI 工作区索引忽略规则文件，排除 `node_modules/`（8650+ 文件）、`dist/`、`build/` 及各类二进制资产（`.png`、`.exe`、`.asar` 等），修复工作区激活时 AI 助手因索引超时而无法响应的问题。

## [0.1.4] - 2026-05-08

### Added

- **安装包验证脚本**：新增 `scripts/verify-installer.js`，可通过 `npm run verify:installer` 在构建后自动检查安装包完整性与关键文件存在性。
- **NSIS 自定义安装脚本**：新增 `build/installer.nsh`，用于在安装过程中注入自定义 NSIS 指令（如额外快捷方式、注册表写入等）。
- **AI 工作区上下文文件**：新增 `GEMINI.md`，为 Antigravity AI 助手提供项目结构与开发规范的上下文，确保工作区被正确识别与响应。
- **macOS 支持规划文档**：将 `plan/macos-support-plan.md` 迁移至 `docs/plan/macos-support-plan.md`，与现有规划文档目录结构对齐。

### Changed

- **`package.json`**：新增 `verify:installer` npm 脚本；NSIS 配置中新增 `include: "build/installer.nsh"` 钩子，打包时自动引入自定义安装脚本。
- **`.gitignore`**：将 `build/` 整体忽略规则细化为 `build/*` + `!build/installer.nsh`，使 `installer.nsh` 能被 Git 追踪，同时继续忽略构建产物。

## [0.1.3] - 2026-05-07

### Added

- **macOS 支持规划**：新增 `plan/macos-support-plan.md`，详细分析了将项目从 Windows 迁移至 macOS 所需的代码改动、打包配置及开发者分发成本。

### Removed

- **废弃动画代码清理**：彻底删除了已过时的 `src/pet/PetAnimations.js` 文件，代码库已完全由 `SpriteView` 系统接管。
- **冗余脚本加载**：从 `src/index.html` 中移除了 `PetAnimations.js` 的加载标签，优化了首屏加载性能。

### Changed

- **动画重构计划结项**：同步更新 `docs/plan/spriteview-animation-plan.md`，将 Phase 1 至 Phase 5 所有任务标记为已完成，正式结束 SpriteView 系统的重构工作。

## [0.1.2] - 2026-05-07

### Added

- **窗口始终置顶可靠性增强**：新增 `keepOnTopWatcher` 机制，在 `main.js` 中以 3 秒为周期定期调用 `setAlwaysOnTop` + `moveTop`，防止在全屏游戏、视频播放或系统弹窗切换后宠物窗口被压到底层。
  - 新增全局计时器 `keepOnTopTimer`，在应用关闭时正确销毁，避免内存泄漏。
  - 在 `did-finish-load`、`show`、`restore`、`blur` 等关键窗口事件上额外触发置顶刷新，确保各场景下均有效。
- **窗口全工作区可见**：调用 `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`，使宠物窗口在多桌面和全屏应用场景下均可见（主要对 macOS 有效，Windows 同样保留该调用以备后用）。
- 新增架构决策记录：
  - ADR-018: 窗口始终置顶可靠性增强策略

### Changed

- **产品名称全面汉化**：`package.json` 中 `productName`、NSIS 快捷方式名 `shortcutName` 和卸载显示名 `uninstallDisplayName` 均从 `DeskPet` 更改为 `七九爱宠`，生成的安装包文件名与桌面快捷方式现在将显示中文名称。
- **窗口设置为不可聚焦**：`createWindow` 中新增 `focusable: false`，防止宠物窗口意外抢占键盘焦点，影响用户在其他应用中的操作。
- **更新应用图标**：替换 `src/assets/icon.ico` 和 `src/assets/icon.png` 为新版图标资产（`.ico` 文件由 41KB 增至 66KB，包含更多尺寸；`.png` 文件由 2.4MB 压缩至 515KB）。
- **打包后脚本**：`package.json` 新增 `afterPack` 钩子，指向 `scripts/afterPack.js`，打包完成后自动通过 PowerShell 脚本 `set-win-icon.ps1` 将图标资源写入 `.exe` 文件资源段，确保安装包图标与任务栏/文件管理器中显示一致。

## [0.1.1] - 2026-05-06

### Added

- **Windows 安装包与开机自启动**：补全 NSIS 安装器配置，生成可安装的 `setup.exe`，并新增托盘菜单中的“🚀 开机自动启动”开关。
- 新增 GitHub Actions workflow，可手动或通过版本 tag 构建 Windows 安装包并上传构建产物。
- **SpriteView 动画系统重构**：新增 `SpriteView.js` 统一管理角色的身体视图，正式支持基于多张图片的多帧序列动画。
  - 在 `config.js` 中新增了 `sprites` 配置对象，无缝兼容现有单帧图片与多帧序列。
  - 为岳七 (岳清源) 和沈九 (沈清秋) 双方接入了 4 帧行走动画，移动时拥有了更流畅的步态。
  - 引入了按需脏标记 (Dirty-flag) 机制和内部帧计时器 (`fps`)，确保动画循环性能。
- 新增架构决策记录：
  - ADR-017: 引入 SpriteView 重构多帧动画系统

### Fixed

- 修复安装包版本仍停留在 `0.1.0` 的问题，重新生成 `DeskPet Setup 0.1.1.exe`。
- 恢复托盘菜单标题和 Emoji 文案，避免安装后显示为简化文案或乱码。
- 修复状态面板无法关闭和无法拖拽的严重 Bug：此前通过右键菜单打开状态面板时，菜单关闭操作错误地恢复了全屏鼠标穿透，导致面板内所有点击操作（如关闭按钮）均穿透到桌面失效。重构了 `ContextMenu.js` 和 `StatusBar.js` 的穿透状态守卫逻辑。
- 为状态面板实现了基于 DOM 的自定义拖拽逻辑（`StatusBar.js`），支持拖拽标题栏移动状态面板位置，替代了会导致全屏透明窗口被拖拽的 `-webkit-app-region: drag` CSS 属性。
- 修复 Windows 11 下托盘菜单中 Emoji（`▶️`）显示为黑色文本三角的问题：替换为全彩专用的 `🚶` (步行者) Emoji。

### Changed

- 托盘菜单细节优化：
  - 首行名称更改为“岳清源x沈清秋 桌面爱宠”。
  - 移除“暂停走动”选项的 `checkbox` 原生类型，改为通过文字（`🚶 恢复走动` / `⏸️ 暂停走动`）动态切换。这解决了 Windows 原生托盘菜单由于复选框预留占位导致的文字无法左对齐的问题。
- 更新规划文档 `docs/plan/spriteview-animation-plan.md`，增加对于实现上下垂直行走的扩展规划与代码影响分析。
- **取消程序水平翻转机制**：为了避免由于图片翻转导致的传统服饰“左衽”问题，移除了 `index.css` 中基于 `scaleX(-1)` 的翻转逻辑。
- **拆分左右行走序列帧**：在 `SpriteView.js` 与 `config.js` 中将原本统一的 `walking` 状态拆分为 `walkingLeft` 和 `walkingRight`。
- **优化素材需求文档**：
  - 在 `docs/skin_assets_requirements.csv` 中补充了独立序列帧需求，并细化了角色互动状态的名称（如“小九撒娇”、“七哥关怀”）。
  - 为 CSV 文件添加了 UTF-8 BOM 编码，解决了在 Windows Excel 中打开出现乱码的问题。

## [0.1.0] - 2026-05-01

### Added

- 完整集成了岳七和沈九的状态/互动专属图片资源，正式取代原先的 Emoji 占位符：
  - 新增 `left_eat.png` / `right_eat.png` 并绑定至右键“喂食”动作。
  - 新增 `left_pat.png` / `right_pat.png` 并绑定至右键“关怀/撒娇”动作。
  - 新增 `left_cultivate.png` / `left_hungry.png` / `left_sleep.png` 以补全岳七的各种状态表现。
- 扩充了宠物状态机，新增 `patted` (被抚摸) 状态，抚摸时角色不再四处走动，并停留 3 秒专门展示互动反馈图片。
- 新增 `docs/skin_assets_requirements.csv`，详细整理了所有默认单人图、特殊状态帧与双人合体帧的美术需求与尺寸建议。
- 新增架构决策记录：
  - ADR-016: 前端视觉重构与水墨仙侠美学 (Frontend Visual Redesign)

### Changed

- **前端视觉重构 (Frontend UI Redesign)**：基于 `frontend-design` 技能原则，对界面进行了“水墨仙侠”风格的全面升级 (ADR-016)：
  - **排版 (Typography)**：引入书法体（马善政/站酷快乐体/楷体）作为标题显示，搭配优雅宋体作为正文，并且完全使用本地字体加载（遵守 CSP 安全策略）。
  - **色彩与材质 (Color & Theme)**：确立了灵玉、仙金、丹砂、墨韵四种核心色调。状态面板与右键菜单升级为“翡翠玉牌”质感的毛玻璃效果 (Glassmorphism)。
  - **动效升级 (Motion)**：全局动画引入更具弹性的 `cubic-bezier` 缓动曲线。行走动画新增 squash & stretch 的有机变形。优化了状态条流动渐变与微光扫过效果。
  - **粒子与反馈 (Interaction Effects)**：互动触发时的单调 Emoji 飘浮升级为 3 个具有交错延迟、随机偏移和缩放的粒子群，并修正了 z-index 避免遮挡气泡文字。双人互动覆盖层增加了平滑的弹性缩放进出效果。
- **主进程内存深度优化 (Memory Optimization)**：在 `main.js` 中禁用了 `site-isolation-trials` 和冗余多媒体按键特性，并将 V8 引擎的最大堆内存限制为 128MB，大幅降低闲置内存水位 (ADR-012)。
- **数值调整**：降低角色行走速度 `MOVE_SPEED` 从 2.0 至 1.2，使走动表现更悠闲。

## [0.0.13] - 2026-05-01

### Added

- 新增/重构规划文档：
  - `docs/plan/installer-plan.md`: 安装包与自动启动功能规划
  - `docs/plan/spriteview-animation-plan.md`: SpriteView 精灵视图系统功能规划（由原 ADR-010 演进重构而来）

## [0.0.12] - 2026-05-01

### Added

- 新增架构决策记录：
  - ADR-014: Electron 安全加固 (Security Hardening)
  - ADR-015: 代码质量与性能优化 (Code Quality Optimizations)

### Changed

- **安全性优化 (Security Hardening)**：基于最新的 Electron 33 安全指南，在 `main.js` 中拦截了所有权限请求，禁用了页面导航与新窗口生成，并在 `index.html` 中加入了严格的内容安全策略 (CSP) (ADR-014)。
- **代码正确性修复 (Correctness)**：修复了 `MovementSystem.js` 中移动速度与显示器帧率绑定的致命 Bug，现在移动距离会根据 `deltaMs` 进行动态归一化，确保在 60Hz 和 144Hz 屏幕上速度一致 (ADR-015)。
- **渲染层极致优化 (Performance)**：清理了 `PetAnimations.js` 中的高频 DOM 访问，引入基于内存变量 (`_renderedImageSrc`) 的 Dirty Check 机制，消除了主循环每帧中极其昂贵的 `querySelector` 调用 (ADR-015)。

## [0.0.11] - 2026-05-01

### Added

- 新增架构决策记录：
  - ADR-012: 渲染层性能优化与防抖 (Layout Thrashing & DOM 优化)
  - ADR-013: 移除自动挂载 DevTools 以优化基础内存占用

### Changed

- 内存优化：移除了 `main.js` 中随应用启动自动打开 DevTools 的逻辑，释放了 Chromium 维护调试上下文所占用的近 100MB 内存。保留托盘菜单中的按需开启入口 (ADR-013)。
- 移除了 `app.js` 中的部分遗留调试日志输出。

## [0.0.10] - 2026-05-01

### Changed

- 性能优化 (Performance Optimization)：
  - **消除布局重排**：在 `PetRenderer.js` 中使用 `transform: translate3d` 代替 `left`/`top` 控制宠物移动，利用 GPU 硬件加速，大幅减少高频触发的布局重排 (Layout Thrashing) 所带来的 CPU 及内存开销。
  - **减少 DOM 突变**：在 `PetRenderer.js` 中增加状态缓存 (`_renderedState`, `_renderedDirection` 等)，仅在状态实际改变时操作 DOM 类的增删，降低频繁的垃圾回收 (GC) 压力。
  - **按需更新 UI**：重构 `StatusBar.js`，将原本每次更新都会全量覆写 `innerHTML` 的逻辑改为：初始化时构建静态 DOM 树，后续按需精确修改数值 (`textContent`) 和进度条宽度 (`style.width`)，避免 DOM 重建分配开销。

## [0.0.9] - 2026-05-01

### Added

- 增加托盘菜单“隐藏/显示桌宠”功能：用户现在可以随时隐藏屏幕上的桌宠。隐藏期间游戏逻辑会自动暂停，停止数值消耗和资源占用。
- 新增架构决策记录：
  - ADR-011: 增加隐藏/显示桌宠及游戏逻辑暂停机制

## [0.0.8] - 2026-04-30

### Fixed

- 修复饥饿/灵力低/心境低时角色对话气泡不出现的 bug：原逻辑依赖单一 `chatterTimer`（每 20-60 秒随机挑一只宠物），若恰好选到状态正常的那只，低状态宠物永远无法触发警告对话。将状态警告单独拆出，新增 `statWarningTimer`（每 10-18 秒扫描**双方**宠物），确保任一宠物处于低状态时必然触发对应的 `hungry` / `lowQi` / `lowMood` 对话
- 普通 `chatterTimer` 闲聊现在增加前置条件：仅在宠物**所有属性正常时**才触发 `idle` 闲聊，避免与状态警告冲突

## [0.0.7] - 2026-04-30

### Added

- 引入新的美术资产：`left.png`, `right.png`, 和互动专用的 `kiss.png`
- 增加 `debug.js` 调试脚本，可在 DevTools 中直接调用 `testKiss()` 预览互动效果
- 新增架构决策记录：
  - ADR-009: 采用全局覆盖层实现特殊互动（Kiss）

### Changed

- 特殊互动（Kiss）实现重构：触发时不再显示文字 Emoji，而是隐藏单体角色图片，并在两只宠物中间生成一张跨越双人的 `kiss.png` 图片覆盖层 (ADR-009)
- UI 减法：去除了角色底部显示的文字名字（“岳七”、“沈九”），使视觉表现更专注于图片资产

## [0.0.6] - 2026-04-29

### Added

- 完整版 `README.md`，包含核心数值解析、游玩小贴士及快速开始指南
- 架构结构说明文档 `docs/structure.md`，包含 Mermaid 图和核心机制梳理
- 自动 Push 工作流脚本 `push.ps1`，拦截未更新 CHANGELOG 的提交
- Git 工作流规范文档 `docs/git-workflow.md`
- 新增三篇核心架构决策记录：
  - ADR-006: 状态持久化与离线收益/衰减机制
  - ADR-007: 动态交互菜单名称设计
  - ADR-008: Git 提交强制验证工作流
- 在 `src/data/config.js` 增加详细中文注释，方便二次开发

### Changed

- 初始好感度从 50 调整为 0
- 拥抱门槛从 70 降至 50，亲亲门槛从 50 提升至 70
- “打招呼” (greet) 互动现在也会增加 1 点好感度
- 动态右键交互菜单：对沈九操作时显示“🤚 七哥关怀”，对岳七操作时显示“🤚 小九撒娇” (ADR-007)
- 右键“关怀/撒娇”对应的角色气泡台词更新为符合人设的文案

## [0.0.5] - 2026-04-28

### Fixed

- 修复拖曳过程中意外触发互动的问题：拖曳角色叠在一起时互动会被消耗掉，松手后进入冷却导致无法再次触发。增加 `isDragging` 守卫条件，拖曳期间不检测碰撞

### Changed

- 互动触发距离从 130px → 180px：自然相遇更容易触发
- 互动冷却时间从 60s → 20s：互动频率更合理
- 角色走动速度从 1.5 → 2.0 px/帧：探索更积极，相遇概率更高

## [0.0.4] - 2026-04-28

### Fixed

- 修复 CP 互动触发后全局冻结的严重 bug：`data/dialogues.js` 未在 `index.html` 中引入，导致互动代码访问 `DIALOGUES.effects` 时抛出 `ReferenceError`，异常未被捕获导致 `requestAnimationFrame` 链断裂，游戏循环永久停止 (ADR-005)
- 修复右键菜单"摸头"无反馈的问题：`headPat()` 正确修改了数值但无任何视觉输出（气泡/特效），用户无法感知操作生效。为所有右键菜单动作（喂食、修炼、摸头、休息）添加了对话气泡 + 浮动 emoji 特效

### Added

- 游戏循环 `try/catch` 防护：即使某一帧出错也不会中断整个循环
- `Pet._spawnEffect` 回调：允许 UI 组件（如右键菜单）触发浮动特效 emoji

## [0.0.3] - 2026-04-28

### Fixed

- 修复右键菜单无法点击的问题：鼠标从角色移到菜单时 `mouseleave` 触发了鼠标穿透，导致菜单虽然可见但无法接收点击事件。在 `PetRenderer` 的 `mouseleave` 中增加了菜单/面板开启状态守卫，并在 `ContextMenu` 和 `StatusBar` 上挂载了 `mouseenter` 事件保持非穿透状态 (ADR-002)
- 修复状态面板同样的穿透问题

### Changed

- `ContextMenu.hide()` 和 `StatusBar.hide()` 现在会主动恢复鼠标穿透状态

## [0.0.2] - 2026-04-28

### Added

- 角色拖曳功能：左键按住角色可以拖动到屏幕任意位置 (ADR-004)
- `Pet.isDragging` 属性，用于拖曳期间阻止移动系统覆盖位置
- `MovementSystem.update()` 增加 `isDragging` 守卫条件

### Fixed

- 修复 `PetAnimations is not defined` 错误：`index.html` 中缺少 `PetAnimations.js` 的 `<script>` 标签
- 修复 `Cannot access 'movementSystem' before initialization` 错误：`app.js` 中系统初始化顺序在 IPC 监听器注册之后，导致 `onScreenInfo` 回调提前触发时访问了未初始化的变量。将系统初始化移至 IPC 注册之前

## [0.0.1] - 2026-04-28

### Added

- 项目初始化：Electron 33+ 透明无边框全屏窗口 (ADR-001)
- 鼠标穿透机制：`setIgnoreMouseEvents` 动态切换 (ADR-002)
- 系统托盘图标 + 右键菜单（显示状态、暂停走动、重置位置、开发者工具、退出）
- 双角色系统：岳清源（岳七）🗡️ 和 沈清秋（沈九）🪭
- 随机走动系统：角色在屏幕范围内随机移动，idle 3-8 秒后选择新目标
- 修仙风格养成数值：好感度、饱腹度、灵力、心境 (ADR-003)
- 数值自然衰减：写实节奏，每 5 分钟检查一次
- 右键菜单交互：喂食、打坐修炼、摸头、休息、查看状态
- 左键摸头：点击角色触发好感度 +3 和角色对白
- CP 互动系统：角色距离 < 130px 时随机触发打招呼/分食物/一起修炼/亲亲/拥抱
- 互动权重和好感度门槛：亲亲需要好感 > 50，拥抱需要好感 > 70
- 角色对白系统：每种互动有岳七和沈九各自的台词池
- 闲聊系统：角色在独处时随机冒出对话气泡
- 低数值警告：饥饿/灵力/心境过低时角色会主动抱怨
- 状态面板：显示双方的四维数值进度条
- 数据持久化：通过 `electron-store` 自动保存/恢复状态
- 离线衰减：启动时计算离线时长并批量扣减数值
- 回归问候："你走了X个时辰…" / "…哼，终于回来了。"
- CSS 动画：走路弹跳、睡觉呼吸、修炼发光、互动跳跃、对话气泡淡入淡出
- 仙侠主题 UI：翡翠绿配色、毛玻璃效果、ZCOOL KuaiLe 字体
