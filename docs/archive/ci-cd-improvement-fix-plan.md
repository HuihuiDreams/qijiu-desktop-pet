# CI/CD 审核分批修复计划

> **状态**：Done & Archived — Batch 1–9 全部完成并验证，于 2026-12-30 归档至 `docs/archive/ci-cd-improvement-fix-plan.md`
> **基线**：`main` @ `c26b3a4`（v0.12.2，2026-12-29）
> **覆盖统计**：原始 9 条（含 4 处子项，共 13 个细项）→ 纳入修复 9 项（`#1` 核心、`#2`、`#3`、`#4`、`#5`、`#6a`、`#6b`、`#7`、`#8`） / 合并去重 0 项 / 已拍板选项与暂缓或排除 4 项（`#1` 延伸选 A、`#6c` 选 A、`#9a` 暂缓、`#9b` 排除）
> **分级说明**：`[高]/[中]/[低]` 仅用于排优先级与取舍，不作为分组依据。
> **并行与文档约束**：仓库有 [AGENTS.md](../../AGENTS.md) 规则文件。**并行执行 Batch 1–7 时，各批暂不修改 `CHANGELOG.md` 与 `docs/`，由 Batch 8 统一收口**（避免多会话同时改共享文档冲突）；若改用单会话串行按 `./push.sh` 原子提交，则在每批提交前自行补写 `CHANGELOG.md`。除触碰 `.github/workflows/*` 的提交会被 `sync-to-cp.js` 按 `workflow-files` 自动跳过外，**Batch 6** 中修改 `package.json` `scripts["test:e2e:ci"]` 的提交因 `cp/crowley-aziraphale` 分支尚无该行，必须与通用文件拆分提交并附加 `[skip-cp]`（避免 `sync:cp -- --verify` 产生 cherry-pick 冲突）。本计划已登记入 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`（[ADR-049](../decisions/ADR-049-main-to-cp-auto-sync.md)），后续勾选进度不会在 `cp/crowley-aziraphale` 产生挑拣冲突。

## 执行进度清单

- [x] Batch 1：底层通用脚本（发布元数据校验、Changelog 提取、标准 `SHA256SUMS` 与 macOS 包校验）
- [x] Batch 2：主干直推轻量 CI 与零依赖全仓 JS 语法门禁
- [x] Batch 3：Release Preflight 超时/并发加固、凭据隔离与本地 Tag 检查、E2E 失败产物与脚本复用
- [x] Batch 4：Build Installers 固定串行并发保护、Tag 解引用防呆、Draft 收口、自动 Release Notes 与标准校验和
- [x] Batch 5：`playwright-report/` 打包隔离防线与 `.gitignore` 收口
- [x] Batch 6：Playwright CI HTML 报告、Electron 失败窗口截图采集与无托盘 E2E CI 扩面
- [x] Batch 7：Dependabot 增补 `github-actions` 生态
- [x] Batch 8：`main` 规范文档、`docs/structure.md` 与 `CHANGELOG.md` 收口
- [x] Batch 9：`cp/crowley-aziraphale` 分支工作流最小权限、E2E 脚本与测试加固对齐

## 执行总览

| Batch | 模块 / 主题 | 最高等级 | 修改文件 | 前置依赖 | 可并行 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Batch 1 | 底层通用脚本：发布元数据校验（兼容 `--tag-prefix`）、Changelog 提取、标准 `SHA256SUMS` 与 macOS 包校验（`#3`, `#6a`, `#7` 底层） | `[高]` | `scripts/release-metadata.js`（新建）、`scripts/verify-macos-executable.js`（新建）、`test/releaseHelpers.test.js`（新建） | 无 | 可与 Batch 2、5、6、7 并行（需先于 Batch 3、4） |
| Batch 2 | 主干直推轻量 CI 与零依赖全仓 JS 语法门禁（`#1`, `#8`） | `[高]` | `scripts/check-syntax.js`（新建）、`.github/workflows/ci.yml`（新建）、`test/ciWorkflow.test.js`（新建） | 无 | 可与 Batch 1、3、4、5、6、7 并行 |
| Batch 3 | Release Preflight 超时/并发加固、凭据隔离与本地 Tag 检查、E2E 失败产物与脚本复用（`#2`, `#4`, `#7`） | `[高]` | `.github/workflows/release-preflight.yml`、`test/releasePreflightWorkflow.test.js`、`test/macosPackaging.test.js` | Batch 1 | 可与 Batch 2、5、6、7 并行（需先于 Batch 4） |
| Batch 4 | Build Installers 固定串行并发保护、Tag 解引用防呆、Draft 收口、自动 Release Notes 与标准校验和（`#2`, `#3`, `#6a`, `#7`） | `[高]` | `.github/workflows/build-installer.yml`、`test/buildInstallerWorkflow.test.js` | Batch 1、Batch 3 | 可与 Batch 2、5、6、7 并行 |
| Batch 5 | `playwright-report/` 打包隔离防线与 `.gitignore` 收口（`#4` 前置安全防线） | `[高]` | `.gitignore`、`scripts/verify-package-contents.js`、`test/packageContentsSecurity.test.js`、`package.json`（仅 `build.files`） | 无 | 可与 Batch 1、2、3、4、7 并行（需先于 Batch 6） |
| Batch 6 | Playwright CI HTML 报告、Electron 失败窗口截图采集与无托盘 E2E CI 扩面（`#4`） | `[中]` | `playwright.config.js`、`test/e2e/helpers/electron.js`、`test/e2e/contextMenu.spec.js`、`package.json`（仅 `scripts["test:e2e:ci"]`） | Batch 5 | 可与 Batch 1、2、3、4、7 并行 |
| Batch 7 | Dependabot 增补 `github-actions` 生态（`#6b`） | `[中]` | `.github/dependabot.yml`、`test/dependabotConfig.test.js` | 无 | 可与 Batch 1–6 全部并行 |
| Batch 8 | `main` 规范文档、`docs/structure.md` 与 `CHANGELOG.md` 收口（全批次文档同步） | `[中]` | `CHANGELOG.md`、`docs/structure.md`、`docs/git-workflow.md`、`.agents/skills/release-and-packaging/SKILL.md`（若 Batch 6 落地，同步更新 `AGENTS.md`、`.geminirules`、`CLAUDE.md` 与 `.kiro/steering/architecture.md` 中 `test:e2e:ci` 列表） | Batch 1–7 | 否（`main` 收尾执行） |
| Batch 9 | `cp/crowley-aziraphale` 分支工作流最小权限、E2E 脚本与测试加固对齐（`#5`） | `[中]` | 分支 `cp/crowley-aziraphale`：`.github/workflows/release-preflight.yml`、`.github/workflows/build-installer.yml`、`package.json`、`test/macosPackaging.test.js`、`test/releasePreflightWorkflow.test.js`、`test/buildInstallerWorkflow.test.js` | Batch 1–8 合入 `main` | 否（独立切分支执行） |

> 并行批次全部合并后，需在 `main` 执行一次全量验证：`npm test && npm run check:adrs && npm run test:e2e:ci && npm run sync:cp -- --verify`。

---

## Batch 1：底层通用脚本（发布元数据校验、Changelog 提取、标准 `SHA256SUMS` 与 macOS 包校验）

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`；动手前先用 3~5 行列出修改计划并核对不越界；仅新增/修改「修改文件」中列出的 3 个文件，禁止顺手改动 workflow、`test/macosPackaging.test.js` 或 `CHANGELOG.md`（待下游 Batch 接入）。行号仅供参考，以符号名与逻辑为准；若发现脚本职责冲突、已有同类脚本或需扩大修改范围，**请停下并说明选项，不要硬改**。

- **前置依赖与契约**：无前置依赖。本批完成后需为 Batch 3、Batch 4 与 Batch 9 提供两个零外部依赖的 Node CLI/模块脚本契约：
  1. `scripts/release-metadata.js`：导出 `normalizeReleaseVersion(raw, { tagPrefix = 'v' })`、`validateReleaseMetadata({ version, rootDir, tagPrefix = 'v', checkLockfile = true, requireChangelog = true })`、`extractChangelogSection(changelogText, version, { tagPrefix = 'v' })`、`writeSha256Sums(outputPath, filePaths)`；CLI 支持：
     - 元数据模式：`node scripts/release-metadata.js --version <ver> [--tag-prefix <prefix>] [--write-notes <path>] [--check-lockfile]`
     - 校验和模式：`node scripts/release-metadata.js --write-sha256 <outPath> <file1> [file2 ...]`
  2. `scripts/verify-macos-executable.js`：导出 `verifyMacosExecutable({ distRoot, appName, expectedExecutable, legacyExecutableName })`；CLI 支持 `node scripts/verify-macos-executable.js [--dist dist] [--app-name 七九爱宠.app] [--executable DeskPet] [--legacy-name 七九爱宠]`。
- **修改文件**：`scripts/release-metadata.js`（新建）、`scripts/verify-macos-executable.js`（新建）、`test/releaseHelpers.test.js`（新建）
- **只读上下文（READ FIRST）**：
  - [test/helpers/workflowScripts.js](../../test/helpers/workflowScripts.js)（参考 `VALID_VERSION_INPUTS` / `INVALID_VERSION_INPUTS` 的用例风格；**注意**：`cp/crowley-aziraphale` 分支同名文件包含 `go-v1.0.0`，单测禁止直接引入耦合，见下方说明）
  - [scripts/verify-package-contents.js](../../scripts/verify-package-contents.js)（CLI + 模块导出风格）
  - [CHANGELOG.md](../../CHANGELOG.md#L1-L60)（确认版本标题格式 `## [x.y.z] - YYYY-MM-DD`）
  - [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L220-L264)（当前 macOS 可执行文件校验逻辑）
- **参考范例（PATTERN TO FOLLOW）**：[scripts/verify-package-contents.js](../../scripts/verify-package-contents.js#L93-L110)（`if (require.main === module)` 入口 + 纯函数导出 + 非零退出码）

### 1. 新增跨平台发布元数据校验、Changelog 提取与标准 `SHA256SUMS` 生成脚本 `[高]`（原编号 `#3`, `#6a` 底层）
- **精确位置**：新建 `scripts/release-metadata.js`（对标 [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L105-L141) 与 [.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml#L35-L78) 的分散校验逻辑）
- **问题与风险**：当前版本校验分散在 bash 与 PowerShell 内联脚本中，且不检查 `package-lock.json` 顶层版本一致、无法兼容 `cp/crowley-aziraphale` 的 `go-v` 前缀、无法从 `CHANGELOG.md` 提取对应版本段作为 Release Notes，也缺乏跨平台标准 `SHA256SUMS` 文件生成工具。
- **明确修改方向**：
  - `normalizeReleaseVersion(raw, { tagPrefix = 'v' } = {})`：
    - 裁剪首尾空白；
    - 当 `tagPrefix === 'v'`（默认）时，单次剥离 `'v'` 前缀；
    - 当传入自定义 `tagPrefix`（如 `'go-v'`）时，按长到短顺序**最多单次**剥离 `tagPrefix` 或 `'v'`（拒绝 `go-vv1.0.0`、`vgo-v1.0.0`、`go-vgo-v1.0.0`、`go-1.0.0` 等非法组合）；
    - 最终严格匹配 `/^\d+\.\d+\.\d+$/`。
  - `validateReleaseMetadata({ version, rootDir, tagPrefix = 'v', checkLockfile = true, requireChangelog = true })`：
    - 校验 `package.json` 的 `version === normalizedVersion`；
    - `checkLockfile` 为真时校验 `package-lock.json` 顶层 `version` 与 `packages['']?.version` 均等于 `normalizedVersion`；
    - `requireChangelog` 为真时校验 `CHANGELOG.md` 存在以 `## [<version>]` 或（当 `tagPrefix !== 'v'` 时）`## [<tagPrefix><version>]` 开头、其后紧跟空白或行尾的二级标题（拒绝仅出现于正文引用中的假匹配）且该节内容非空。
  - `extractChangelogSection(changelogText, version, { tagPrefix = 'v' } = {})`：匹配上述对应二级标题，提取下一行到下一个 `^## \[` 标题（或 EOF）之间的正文并去首尾多余空行；若传入 `--write-notes <path>` 则以 UTF-8 无 BOM 写入目标文件（自动创建父目录）。
  - `writeSha256Sums(outputPath, filePaths)`（及 CLI `--write-sha256 <outPath> <file1> [file2 ...]`）：使用 `node:crypto` 流式或缓冲计算 SHA-256，按标准 `sha256sum -c` / `shasum -a 256 -c` 兼容格式输出 `<lowercase_hex>  <path.basename(file)>\n`（两个空格分隔、按 basename 字典序稳定排序、UTF-8 无 BOM、LF 换行；自动创建父目录；输入列表为空或任一文件不存在/非普通文件时抛错并以退出码 `1` 退出）。
  - 所有失败场景输出清晰单行错误到 `stderr` 并以退出码 `1` 退出；严禁引入额外 npm 依赖。
- **关联影响与验证**：不修改现有文件；在 `test/releaseHelpers.test.js` 中使用 `fs.mkdtempSync` 临时目录及**自包含的字面量正反例数组**（**严禁**直接 `require('./helpers/workflowScripts')` 把 `VALID_VERSION_INPUTS` 喂给无参默认 `normalizeReleaseVersion()`，因为 `cp/crowley-aziraphale` 分支的 `workflowScripts.js` 含有 `'go-v1.0.0'`，会导致 `sync:cp -- --verify` 在 CP worktree 跑单测时失败）分别覆盖默认 `v` 前缀模式、`--tag-prefix go-v` 模式（含 `## [go-v1.0.0]` 与 `## [1.0.0]` 双标题）、lockfile 错配、缺失 CHANGELOG 版本段、多版本提取边界，以及 `writeSha256Sums` 标准输出格式与空列表/缺失文件报错。执行：`node --test test/releaseHelpers.test.js`。

### 2. 抽离可复用的 macOS 可执行文件元数据校验脚本 `[低]`（原编号 `#7` 底层）
- **精确位置**：新建 `scripts/verify-macos-executable.js`（统一 [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L220-L264) 与 [.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml#L261-L304) 两处重复的 45 行 bash 脚本）
- **问题与风险**：两份 workflow 复制粘贴了完全相同的 `plutil` 校验脚本，后续修改易遗漏且无法在跨平台单测中直接测试逻辑分支；支持 `--app-name` 后也可复用于 `cp/crowley-aziraphale` 分支（`GoodOmensDeskPet.app`）。
- **明确修改方向**：
  - 扫描 `distRoot` 下所有 `mac*` 目录中的 `<appName>`（未找到任何匹配 `.app` 时抛错并列出 `distRoot` 下已有 `.app`）。
  - 通过 `readBundleExecutable`（默认在 macOS 调用 `plutil -extract CFBundleExecutable raw -o - <plist>`，支持测试注入 mock 读取器或解析 XML plist 回退）校验 `CFBundleExecutable === expectedExecutable`（默认 `DeskPet`）。
  - 校验 `<app>/Contents/MacOS/<expectedExecutable>` 存在且具可执行权限（POSIX 下检查 `fs.constants.X_OK`）；校验 `<app>/Contents/MacOS/<legacyExecutableName>`（默认 `七九爱宠`）不存在。
- **关联影响与验证**：在 `test/releaseHelpers.test.js` 中构造临时 `dist/mac-arm64/七九爱宠.app/Contents/MacOS/DeskPet` 假目录验证通过、缺失 `.app`、错误 `CFBundleExecutable`、残留旧可执行文件、以及自定义 `--app-name GoodOmensDeskPet.app --legacy-name GoodOmensDeskPet` 场景。执行：`node --test test/releaseHelpers.test.js`。

**本批汇总验证**：`node --test test/releaseHelpers.test.js && npm test`
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 2：主干直推轻量 CI 与零依赖全仓 JS 语法门禁

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`；动手前先用 3~5 行列出修改计划并核对不越界；仅新建/修改「修改文件」中列出的 3 个文件，禁止修改 `package.json`、现有 workflow 或 `CHANGELOG.md`（并行批次合并后再由 Batch 8 同步文档）。本批因包含 `.github/workflows/ci.yml`，`sync-to-cp.js` 会按 `workflow-files` 自动跳过整批提交（符合预期）。行号仅供参考，以符号名与逻辑为准；若发现与现有工作流存在冲突或需扩大修改范围，**请停下并说明选项，不要硬改**。

- **前置依赖与契约**：无前置依赖（独立新增文件，可与 Batch 1/3/4/5/6/7 并行）。
- **修改文件**：`scripts/check-syntax.js`（新建）、`.github/workflows/ci.yml`（新建）、`test/ciWorkflow.test.js`（新建）
- **只读上下文（READ FIRST）**：
  - [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L1-L35)（权限与 Node 版本配置习惯）
  - [.github/workflows/sync-to-cp.yml](../../.github/workflows/sync-to-cp.yml#L18-L35)（`concurrency`、`timeout-minutes`、`persist-credentials: false` 写法）
  - [test/dependabotConfig.test.js](../../test/dependabotConfig.test.js#L63-L81)（会扫描全部 `.github/workflows/*.yml` 确保无 auto-merge 步骤）
  - [test/helpers/workflowScripts.js](../../test/helpers/workflowScripts.js)（`loadWorkflow` 辅助函数）
- **参考范例（PATTERN TO FOLLOW）**：[test/releasePreflightWorkflow.test.js](../../test/releasePreflightWorkflow.test.js#L1-L35)（使用 `loadWorkflow` 断言最小权限与关键步骤）

### 1. 新增零依赖全仓 JS 语法预检脚本 `[低]`（原编号 `#8`）
- **精确位置**：新建 `scripts/check-syntax.js`
- **问题与风险**：项目无 ESLint/TypeScript，若某文件未被单测 `require`（例如渲染层独立入口、运维脚本或 Ubuntu `ci.yml` 不执行的 `test/e2e/**/*.js`），其中的语法错误在 `npm test` 中可能漏网。
- **明确修改方向**：
  - 扫描仓库根目录 `*.js` 以及 `src/`、`scripts/`、`tools/`、`test/` 下递归所有 `.js` 文件（排除 `node_modules`、`dist`、`dist-update-test`、`protected-assets`、`backups`、`test-results`、`playwright-report`、`output`、`security-scans` 及任何以 `.` 开头的隐藏目录）。
  - 对每个文件调用 `spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })`；汇总所有失败文件及 `stderr` 后以非零退出码退出；全部通过时打印检查文件数并退出 `0`。
  - 导出 `collectJsFiles(rootDir)` 与 `checkSyntax(files)` 供单测调用。
- **关联影响与验证**：在本地运行 `node scripts/check-syntax.js` 确认当前仓库全部 `.js`（含 `test/e2e/`）零语法错误通过；在 `test/ciWorkflow.test.js` 覆盖语法合法与故意写入语法错误的临时文件场景，以及排除隐藏/构建目录的行为。

### 2. 新增 `main` 推送与全路径 PR 轻量 CI 工作流 `[高]`（原编号 `#1`）
- **精确位置**：新建 `.github/workflows/ci.yml`（补齐 [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L3-L21) 不监听 `push: main` 且 PR 路径忽略 `docs/**` / `.agents/skills/**` 的缺口）
- **问题与风险**：日常通过 `./push.sh` 直推 `main` 时无任何主分支 CI（`sync-to-cp.yml` 只测 CP 分支且会跳过 `[skip-cp]` 提交）；纯文档 PR 也不会触发 `test/docLinks.test.js` 与 `check:adrs`。
- **明确修改方向**：
  - 触发器：`push: branches: [main]` 与 `pull_request: branches: [main]`（不加狭隘 `paths` 过滤，确保文档断链与 ADR 结构必检）。
  - 顶层 `permissions: contents: read`（全局只读，绝不声明 write）。
  - `concurrency`：`group: ci-${{ github.workflow }}-${{ github.ref }}`，`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`（PR 新推送取消旧运行，`main` 推送不取消）。
  - 单作业 `verify`：`runs-on: ubuntu-latest`、`timeout-minutes: 10`、`actions/checkout@v6`（`persist-credentials: false`）、`actions/setup-node@v6`（`node-version: 22`, `cache: npm`），依次执行：
    1. `npm ci`
    2. `node scripts/check-syntax.js`
    3. `npm run check:adrs`
    4. `npm test`
    5. `npm audit --omit=dev --audit-level=high`
- **关联影响与验证**：在 `test/ciWorkflow.test.js` 使用 `loadWorkflow('ci.yml')` 验证顶层只读权限、`push` + `pull_request` 触发、`concurrency`、`timeout-minutes`、`persist-credentials: false` 及上述 5 步检查均存在。执行：`node scripts/check-syntax.js && node --test test/ciWorkflow.test.js test/dependabotConfig.test.js`。

**本批汇总验证**：`node scripts/check-syntax.js && node --test test/ciWorkflow.test.js test/dependabotConfig.test.js && npm test`
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 3：Release Preflight 超时/并发加固、凭据隔离与本地 Tag 检查、E2E 失败产物与脚本复用

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`；动手前先用 3~5 行列出修改计划并核对不越界；仅修改「修改文件」中列出的 3 个文件，禁止修改 `playwright.config.js`、`package.json`、`build-installer.yml` 或 `CHANGELOG.md`。行号仅供参考，以符号名与逻辑为准；若发现 Batch 1 脚本尚未合入或接口与契约不符，**请停下汇报，不要硬改**。

- **前置依赖与契约**：已完成 Batch 1（仓库中已存在 `scripts/release-metadata.js` 支持 `--version <ver> --check-lockfile`，且存在 `scripts/verify-macos-executable.js` 支持默认参数校验 `七九爱宠.app` / `DeskPet` / `七九爱宠`）。
- **修改文件**：`.github/workflows/release-preflight.yml`、`test/releasePreflightWorkflow.test.js`、`test/macosPackaging.test.js`
- **只读上下文（READ FIRST）**：
  - `scripts/release-metadata.js`（Batch 1 产出）
  - `scripts/verify-macos-executable.js`（Batch 1 产出）
  - [test/macosPackaging.test.js](../../test/macosPackaging.test.js#L18-L31)（硬编码扫描两份 workflow 内联变量名，需本批同步更新）
  - [.github/workflows/sync-to-cp.yml](../../.github/workflows/sync-to-cp.yml#L22-L29)（`concurrency` 与 `timeout-minutes` 写法）
  - [test/helpers/workflowScripts.js](../../test/helpers/workflowScripts.js)

### 1. 为所有 Job 补齐 `timeout-minutes`、按事件区分的 `concurrency` 与凭据隔离 `[高]`（原编号 `#2` Preflight 部分）
- **精确位置**：[.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L24-L185) → 顶层与 `sync-version`、`preflight`、`preflight-mac` 三个 job
- **问题与风险**：缺少超时与并发控制，Electron E2E 挂起会空转默认 360 分钟（macOS 配额损耗严重），PR 连续 push 会并行浪费双平台 runner；若对 `preflight` 设为 `persist-credentials: false` 后仍执行裸 `git ls-remote`，会因无凭据失败并在 PowerShell 中静默返回空串。
- **明确修改方向**：
  - 顶层添加 `concurrency`：`group: release-preflight-${{ github.event_name }}-${{ github.ref }}`，`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`（**关键边界**：`workflow_dispatch` 必须为 `false`，防止打断 `sync-version` 的 `git push`）。
  - 为 `sync-version` 加 `timeout-minutes: 10`，为 `preflight` 和 `preflight-mac` 各加 `timeout-minutes: 25`。
  - 在 `preflight` 的 `actions/checkout@v6` 中补充 `persist-credentials: false`，并显式设置 `fetch-depth: 0` 与 **`fetch-tags: true`**（确保本地已含全部 tag 供后续本地校验）；在 `preflight-mac` 的 `actions/checkout@v6` 中补充 `persist-credentials: false`。**不可**对 `sync-version` 设 `persist-credentials: false`（它需要 `git push`）。
- **关联影响与验证**：在 `test/releasePreflightWorkflow.test.js` 增加 `concurrency`（PR 可取消、dispatch 不可取消）、三个 job 的 `timeout-minutes`、`preflight` 启用 `fetch-tags: true` + `persist-credentials: false` 及 `sync-version` 未禁用凭据的断言。

### 2. 为 Windows / macOS E2E 步骤增加失败排障 Artifact 上传 `[中]`（原编号 `#4` Artifact 部分）
- **精确位置**：[.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L163-L165)（Windows）与 [L206-L208](../../.github/workflows/release-preflight.yml#L206-L208)（macOS）
- **问题与风险**：云端 Windows/macOS E2E 失败时无任何报告、截图或 trace 留存，只能靠纯文本日志排查窗口/布局问题。
- **明确修改方向**：
  - 紧接 `Run core Electron E2E tests` 步骤后，双平台均增加 `if: failure()` 的 `actions/upload-artifact@v6` 步骤：
    - Windows artifact 名：`preflight-e2e-artifacts-windows`
    - macOS artifact 名：`preflight-e2e-artifacts-macos`
    - `path` 包含 `test-results/` 与 `playwright-report/`，`if-no-files-found: ignore`，`retention-days: 7`。
- **关联影响与验证**：不依赖 Batch 6 是否已合并（`if-no-files-found: ignore` 保证兼容）；Batch 6 启用 HTML 报告与失败窗口截图后自动生效。在 `test/releasePreflightWorkflow.test.js` 断言两平台均存在 `if: failure()` 的 E2E artifact 上传步骤。

### 3. 复用 Batch 1 校验脚本、改用本地 Tag 校验并更新 `test/macosPackaging.test.js` `[低]`（原编号 `#3`, `#7` Preflight 部分）
- **精确位置**：
  - [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L105-L141)（`Validate release metadata`）
  - [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml#L220-L264)（`Validate macOS executable metadata`）
  - [test/macosPackaging.test.js](../../test/macosPackaging.test.js#L18-L31)
- **问题与风险**：macOS 元数据校验在两份 workflow 重复维护 45 行 bash，且 `Validate release metadata` 未校验 `package-lock.json` 版本一致；另外 `test/macosPackaging.test.js` 硬编码扫描 workflow 内联变量名，直接替换脚本会导致 `npm test` 失败。
- **明确修改方向**：
  - 在 `Validate release metadata` 中调用 `node scripts/release-metadata.js --version "$env:INPUT_VERSION" --check-lockfile`（失败时 `if ($LASTEXITCODE -ne 0) { throw "Release metadata validation failed." }`），校验 `package.json`、`package-lock.json` 与 `CHANGELOG.md`。
  - **废除**无凭据会失败的 `git ls-remote --tags origin "refs/tags/$tag"`，改用本地已拉取 tag 校验（**注意**：勿用 `git rev-parse` 直接探测不存在的 tag，否则 `$LASTEXITCODE=1` 会导致 `shell: pwsh` 步骤失败）：
    ```powershell
    $existingTag = git tag --list "$tag"
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to inspect local git tags for $tag."
    }
    if (-not [string]::IsNullOrWhiteSpace($existingTag)) {
      Write-Host "Tag $tag already exists locally and can be reused by the release workflow."
    } else {
      Write-Host "Tag $tag does not exist yet. Build Installers will create it."
    }
    ```
  - 同步更新 `test/releasePreflightWorkflow.test.js`：替代旧的 PowerShell 片段提取测试，断言 `Validate release metadata` 调用 `scripts/release-metadata.js --version` 与 `--check-lockfile` 且不再调用 `git ls-remote`，同时验证 `sync-version` bash 规范化规则与 `release-metadata.js` 的默认 `normalizeReleaseVersion()` 在自包含正反例上结果一致。
  - 将 `preflight-mac` 的 `Validate macOS executable metadata` 步骤替换为 `run: node scripts/verify-macos-executable.js`。
  - 更新 `test/macosPackaging.test.js`（L18–L31）：允许 `release-preflight.yml` 与 `build-installer.yml` 使用 `node scripts/verify-macos-executable.js`（在 Batch 4 合入前对尚未迁移的 workflow 兼容旧三变量断言），同时直接校验 `scripts/verify-macos-executable.js` 的默认参数或行为针对 `七九爱宠.app` / `DeskPet` / `七九爱宠`。
- **关联影响与验证**：执行 `node --test test/releasePreflightWorkflow.test.js test/releaseHelpers.test.js test/macosPackaging.test.js`。

**本批汇总验证**：`node --test test/releasePreflightWorkflow.test.js test/releaseHelpers.test.js test/macosPackaging.test.js && npm test`
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 4：Build Installers 固定串行并发保护、Tag 解引用防呆、Draft 收口、自动 Release Notes 与标准校验和

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`；动手前先用 3~5 行列出修改计划并核对不越界；仅修改「修改文件」中列出的 2 个文件，禁止修改 `release-preflight.yml`、`test/macosPackaging.test.js` 或 `CHANGELOG.md`。行号仅供参考，以符号名与逻辑为准；若发现 Batch 1/Batch 3 脚本或测试尚未合入或接口与契约不符，**请停下汇报，不要硬改**。

- **前置依赖与契约**：
  - 已完成 Batch 1（存在 `scripts/release-metadata.js` 支持 `--version <ver> --check-lockfile --write-notes <path>` 与 `--write-sha256 <outPath> <file1> ...`，且存在 `scripts/verify-macos-executable.js`）。
  - 已完成 Batch 3（`test/macosPackaging.test.js` 已放行 `node scripts/verify-macos-executable.js` 调用）。
- **修改文件**：`.github/workflows/build-installer.yml`、`test/buildInstallerWorkflow.test.js`
- **只读上下文（READ FIRST）**：
  - `scripts/release-metadata.js`（Batch 1 产出）
  - `scripts/verify-macos-executable.js`（Batch 1 产出）
  - [test/helpers/workflowScripts.js](../../test/helpers/workflowScripts.js)

### 1. 补齐 `timeout-minutes` 与仓库级固定串行 `concurrency` `[高]`（原编号 `#2` Build 部分）
- **精确位置**：[.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml#L14-L235) → 顶层与 3 个 job
- **问题与风险**：缺少超时与并发保护，打包卡死将默认挂 360 分钟；若按原始 `inputs.version` 拼 group，手动输入 `0.12.3` 与 `v0.12.3`（或 tag push `v0.12.3`）仍会落入不同并发组覆盖同一 Release 资产。
- **明确修改方向**：
  - 顶层添加固定串行 `concurrency`：`group: build-installers`，`cancel-in-progress: false`。
  - `create-release-tag` 加 `timeout-minutes: 10`，`build-windows-installer` 与 `build-macos-installer` 各加 `timeout-minutes: 35`。
- **关联影响与验证**：在 `test/buildInstallerWorkflow.test.js` 断言固定 `group: build-installers`（`cancel-in-progress: false`）及 3 个 job 均声明 `timeout-minutes`。

### 2. 修复 `push: tags: 'v*'` 版本错配漏洞与 annotated/lightweight 旧 tag 解引用防呆 `[高]`（原编号 `#3`）
- **精确位置**：[.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml#L51-L86) → `create-release-tag` job
- **问题与风险**：`Checkout repository` 与 `package.json` 版本核对仅在 `workflow_dispatch` 执行，直接推 `v*` tag 时不会校验 tag 与 `package.json`/`package-lock.json`/`CHANGELOG.md` 一致；手动触发若远端 tag 已指向旧 commit（包括 annotated tag 对象与目标 commit 不同）也会静默构建旧代码。
- **明确修改方向**：
  - 去掉 `Checkout repository` 的 `if: github.event_name == 'workflow_dispatch'`，改为两种触发均检出代码（`fetch-depth: 0`）；并新增 `actions/setup-node@v6`（`node-version: 22`）。**安全边界：严禁在持有 `contents: write` 的 `create-release-tag` 中执行 `npm ci`**（直接用 Node 22 运行零依赖的 `scripts/release-metadata.js`）。
  - 在两种触发下统一运行：
    `node scripts/release-metadata.js --version "${RELEASE_TAG}" --check-lockfile --write-notes "${RUNNER_TEMP}/release-notes.md"`
    强制校验 `package.json`、`package-lock.json` 与 `CHANGELOG.md` 均匹配目标版本。
  - 在 `Create and push tag`（仅 `workflow_dispatch`）中，当 `git ls-remote --tags origin "refs/tags/${TAG}"` 非空时，**必须先拉取 tag 再解引用比对 commit**（无通配符的 `ls-remote` 不会返回 `^{}` 行）：
    ```bash
    git fetch origin "refs/tags/${TAG}"
    REMOTE_COMMIT_SHA="$(git rev-parse "FETCH_HEAD^{commit}")"
    if [ "${REMOTE_COMMIT_SHA}" != "${HEAD_SHA}" ]; then
      echo "Remote tag ${TAG} points to ${REMOTE_COMMIT_SHA}, but HEAD is ${HEAD_SHA}."
      exit 1
    fi
    ```
- **关联影响与验证**：更新 `test/buildInstallerWorkflow.test.js`，断言 `create-release-tag` 对两种事件均运行 `release-metadata.js`、不包含 `npm ci`，以及旧 tag 复用前使用 `git fetch` + `^{commit}` 解引用比对并在不一致时 `exit 1`。

### 3. 收口 Draft Release 创建、自动填入 Release Notes、产出标准校验和并复用 macOS 脚本 `[中]`（原编号 `#6a`, `#7` Build 部分）
- **精确位置**：
  - [.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml#L168-L215)（Windows 上传与 artifact）
  - [.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml#L261-L345)（macOS 校验、上传与 artifact）
- **问题与风险**：Draft Release 在双平台并行竞争创建且写死 `--notes "Release $tag"`；未提供兼容 `sha256sum -c` 的标准校验和文件；macOS 重复了 45 行 bash 校验且 workflow artifact 漏掉 `dist/*.blockmap`。
- **明确修改方向**：
  - 在 `create-release-tag` 末尾统一增加 `Ensure draft GitHub Release exists` 步骤（`env.GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`、`REPO_NAME: ${{ github.repository }}`）：若 Release 不存在则 `gh release create "$TAG" --draft --repo "$REPO" --title "$TAG" --notes-file "${RUNNER_TEMP}/release-notes.md"`；若已存在则不覆盖既有发布状态。Windows 与 macOS job 只需直接 `gh release upload`，移除双平台竞争创建代码。
  - 校验和步骤（统一复用 Batch 1 的 `node scripts/release-metadata.js --write-sha256`，输出标准 `<lowercase_sha256>  <basename>\n` UTF-8 无 BOM LF 格式）：
    - Windows 在 `verify:package`、`verify:signatures` / `Record unsigned release note` 之后，收集 `dist/*.exe`、`dist/*.blockmap`、`dist/latest.yml` 及如存在的 `dist/UNSIGNED-RELEASE.txt`，调用 `node scripts/release-metadata.js --write-sha256 dist/SHA256SUMS-windows.txt @assets`；并在 `Upload Windows release assets` 的 `$assets` 过滤条件及 `actions/upload-artifact@v6` 的 `path` 中显式纳入 `dist/SHA256SUMS-windows.txt`（避免被白名单漏传）。
    - macOS 在 `verify:package` 与 `Validate macOS executable metadata` 之后，收集 `dist/*.dmg`、`dist/*.zip`、`dist/*.blockmap` 及如存在的 `dist/latest-mac.yml`，调用 `node scripts/release-metadata.js --write-sha256 dist/SHA256SUMS-macos.txt "${assets[@]}"`；并将 `dist/SHA256SUMS-macos.txt` 显式纳入 `gh release upload` 数组及 `actions/upload-artifact@v6` 的 `path`（同时补齐 `dist/*.blockmap`）。
  - macOS 的 `Validate macOS executable metadata` 改为 `run: node scripts/verify-macos-executable.js`。
- **关联影响与验证**：**重点注意**：[test/buildInstallerWorkflow.test.js](../../test/buildInstallerWorkflow.test.js#L21-L40) 原有一条断言双平台各自 `gh release create --draft` 竞争回退的测试，收口到 `create-release-tag` 后需更新为断言 `create-release-tag` 使用 `--notes-file` 统一建草稿且双平台仅执行 `gh release upload`（并验证 `SHA256SUMS-*.txt` 同时进入 Release 上传列表与 workflow artifact）。执行：`node --test test/buildInstallerWorkflow.test.js test/releaseHelpers.test.js test/macosPackaging.test.js`。

**本批汇总验证**：`node --test test/buildInstallerWorkflow.test.js test/releaseHelpers.test.js test/macosPackaging.test.js && npm test`
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 5：`playwright-report/` 打包隔离防线与 `.gitignore` 收口

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`；动手前先用 3~5 行列出修改计划并核对不越界；仅修改「修改文件」中列出的 4 个文件，**严禁**在本批修改 `package.json` 的 `scripts["test:e2e:ci"]`（避免破坏与 `cp/crowley-aziraphale` 的 `sync:cp` 无冲突同步，也避免与 Batch 6 冲突），也禁止修改 `playwright.config.js` 或 `CHANGELOG.md`。行号仅供参考，以符号名与逻辑为准；若发现需扩大修改范围，**请停下汇报，不要硬改**。

- **前置依赖与契约**：无前置依赖（必须先于 Batch 6 启用 CI HTML reporter；可与 Batch 1、2、3、4、7 并行）。
- **修改文件**：`.gitignore`、`scripts/verify-package-contents.js`、`test/packageContentsSecurity.test.js`、`package.json`（仅在 `build.files` 中新增 `"!playwright-report/**"`）
- **只读上下文（READ FIRST）**：
  - [.gitignore](../../.gitignore#L33-L39)
  - [package.json](../../package.json#L40-L85)（`build.files` 排除规则，与 `cp/crowley-aziraphale` 该段上下文一致）
  - [scripts/verify-package-contents.js](../../scripts/verify-package-contents.js#L5-L22)（`FORBIDDEN_TOP_LEVEL_PATHS`）
  - [test/packageContentsSecurity.test.js](../../test/packageContentsSecurity.test.js#L13-L130)

### 1. 双向封堵 `playwright-report/` 进入 `app.asar` 与 Git 工作区 `[高]`（原编号 `#4` 前置安全防线）
- **精确位置**：
  - [.gitignore](../../.gitignore#L34) → `test-results/` 下方
  - [package.json](../../package.json#L57) → `build.files` 中 `"!test-results/**"` 下方
  - [scripts/verify-package-contents.js](../../scripts/verify-package-contents.js#L20) → `FORBIDDEN_TOP_LEVEL_PATHS`
  - [test/packageContentsSecurity.test.js](../../test/packageContentsSecurity.test.js#L27) → `REQUIRED_PACKAGE_EXCLUSIONS` 及 `findForbiddenEntries` 用例
- **问题与风险**：`Release Preflight` 在同一 job 内先跑 `CI=true` 的 `npm run test:e2e:ci`（HTML reporter 即使全绿也会在根目录生成 `playwright-report/`），紧接着跑 `npx electron-builder`（不读取 `.gitignore`）与 `npm run verify:package`。当前仅排除了 `test-results/**`，未排除 `playwright-report/`，会导致静态报告网页被打进 `app.asar`，且本地残留目录会阻断 `./push.sh` 未跟踪文件检查。
- **明确修改方向**：
  - `.gitignore` 新增 `playwright-report/`；
  - `package.json` 的 `build.files` 新增 `"!playwright-report/**"`；
  - `scripts/verify-package-contents.js` 的 `FORBIDDEN_TOP_LEVEL_PATHS` 新增 `'playwright-report'`；
  - `test/packageContentsSecurity.test.js` 在 `REQUIRED_PACKAGE_EXCLUSIONS` 与 `findForbiddenEntries` 测试样本/期望数组中同步补入 `'!playwright-report/**'` 与 `'/playwright-report/index.html'` → `'playwright-report/index.html'`。
- **关联影响与验证**：本批全部文件在 `main` 与 `cp/crowley-aziraphale` 上均无分叉冲突，可干净同步至 CP 分支。执行：`node --test test/packageContentsSecurity.test.js test/releasePackagingSkill.test.js`。

**本批汇总验证**：`node --test test/packageContentsSecurity.test.js test/releasePackagingSkill.test.js && npm test`
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 6：Playwright CI HTML 报告、Electron 失败窗口截图采集与无托盘 E2E CI 扩面

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`；动手前先用 3~5 行列出修改计划并核对不越界；仅修改「修改文件」中列出的 4 个文件，禁止修改 `.github/workflows/`、`build.files` 或 `CHANGELOG.md`。**重要同步提示**：若使用 `./push.sh` 单会话串行提交，`playwright.config.js` + `test/e2e/helpers/electron.js` + `test/e2e/contextMenu.spec.js` 可作为通用提交同步至 CP 分支，而修改 `package.json` `scripts["test:e2e:ci"]` 的提交**必须单独提交并附加 `[skip-cp]`**（因 `cp/crowley-aziraphale` 分支 `package.json` 尚无 `test:e2e:ci` 行，待 Batch 9 补齐）。行号仅供参考，以符号名与逻辑为准；若实跑新增 E2E 用例发现稳定失败或依赖系统托盘，**请停下汇报具体失败用例，不要硬塞进 `test:e2e:ci`**。

- **前置依赖与契约**：已完成 Batch 5（`playwright-report/` 已被 `.gitignore`、`package.json` `build.files` 与 `scripts/verify-package-contents.js` 排除，确保启用 CI HTML 报告后不会污染 `app.asar`）。
- **修改文件**：`playwright.config.js`、`test/e2e/helpers/electron.js`、`test/e2e/contextMenu.spec.js`、`package.json`（仅修改 `scripts["test:e2e:ci"]`）
- **只读上下文（READ FIRST）**：
  - [playwright.config.js](../../playwright.config.js)
  - [test/e2e/helpers/electron.js](../../test/e2e/helpers/electron.js)
  - [package.json](../../package.json#L1-L25)
  - [test/e2e/pomodoroWindow.spec.js](../../test/e2e/pomodoroWindow.spec.js)
  - [test/e2e/contextMenu.spec.js](../../test/e2e/contextMenu.spec.js)
  - [test/e2e/breakReminder.spec.js](../../test/e2e/breakReminder.spec.js)
  - [test/e2e/skinSelector.spec.js](../../test/e2e/skinSelector.spec.js#L202-L240)（确认其依赖 `Tray.popUpContextMenu()`，**不要**加入 `test:e2e:ci`）

### 1. 开启 CI HTML 报告、采集手动 Electron 失败窗口截图、加固 `contextMenu.spec.js` 并扩面 `test:e2e:ci` `[中]`（原编号 `#4`）
- **精确位置**：
  - [playwright.config.js](../../playwright.config.js#L4-L13)
  - [test/e2e/helpers/electron.js](../../test/e2e/helpers/electron.js#L46-L65) → `closeApp()`
  - [test/e2e/contextMenu.spec.js](../../test/e2e/contextMenu.spec.js#L34-L72)
  - [package.json](../../package.json#L14) → `scripts["test:e2e:ci"]`
- **问题与风险**：当前仅输出 `list` 文本日志，且所有 E2E 用例均为手动 `_electron.launch()`（内置 `use.screenshot` / `use.trace` 不生效），CI 失败缺乏界面截图与 HTML 报告；`contextMenu.spec.js` 依赖固定 `waitForTimeout(1000)` 且缺失 `.pet` 时静默早退，冷启动慢的 runner 上易偶发失败；3 个不依赖系统托盘的 E2E（含三语 `pomodoroWindow.spec.js`）尚未进入 CI 门禁。
- **明确修改方向**：
  - `playwright.config.js`：`reporter` 在 `process.env.CI` 时启用 `[['list'], ['html', { open: 'never' }]]`（本地保留 `[['list']]` 不增加噪音）。
  - `test/e2e/helpers/electron.js`：在 `closeApp(electronApp, userDataDir)` 执行 `app.quit()` 之前，通过 `require('@playwright/test').test.info()`（外层 `try/catch` 兼容非 runner 调用）检测 `testInfo && testInfo.status !== testInfo.expectedStatus`；若失败则遍历 `electronApp.windows()`，对每个未关闭窗口执行 `win.screenshot({ path: testInfo.outputPath(\`failure-window-\${index}.png\`) })` 并调用 `testInfo.attach(...)`（单窗口截图异常独立 `try/catch` 忽略，不阻断 `app.quit()` 与临时目录清理；不改变现有 `*.spec.js` 对 `closeApp` 的调用签名）。
  - `test/e2e/contextMenu.spec.js`：在两个派发 `contextmenu` 事件的用例中，先执行 `await appWindow.waitForSelector('#pet-stage .pet', { state: 'attached', timeout: 10000 })`，移除 `if (!petEl) return;` 静默早退逻辑，避免冷启动慢时假失败。
  - `package.json`：将 `test:e2e:ci` 扩展为：
    `playwright test startup.spec.js settingsWindow.spec.js ipcIsolation.spec.js font.spec.js pomodoroWindow.spec.js contextMenu.spec.js breakReminder.spec.js`
  - **不要**纳入 `skinSelector.spec.js`（其第 227 行调用原生 `Tray.popUpContextMenu()`），也**不要**删改 `test:all`。
- **关联影响与验证**：在本机有图形桌面时直接执行 `npm run test:e2e:ci` 实测全部 7 个 spec 通过且无超时；若在无头环境无法启动 Electron，须在汇报中显式注明待有图形桌面验证。

**本批汇总验证**：`npm test && npm run test:e2e:ci`（无图形界面时改报 `npm test` 结果并标注 E2E 待实机运行）
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 7：Dependabot 增补 `github-actions` 生态

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`；动手前核对不越界；仅修改「修改文件」中列出的 2 个文件，禁止修改任何 workflow 或 `CHANGELOG.md`。行号仅供参考，以符号名与逻辑为准；若发现需扩大修改范围，**请停下汇报，不要硬改**。

- **前置依赖与契约**：无前置依赖（可与 Batch 1–6 全部并行）。
- **修改文件**：`.github/dependabot.yml`、`test/dependabotConfig.test.js`
- **只读上下文（READ FIRST）**：
  - [.github/dependabot.yml](../../.github/dependabot.yml)
  - [test/dependabotConfig.test.js](../../test/dependabotConfig.test.js)

### 1. 增加 `github-actions` 每周依赖更新配置 `[中]`（原编号 `#6b`）
- **精确位置**：[.github/dependabot.yml](../../.github/dependabot.yml#L4-L33) → `updates` 列表
- **问题与风险**：当前仅追踪 `npm`，GitHub Actions（`actions/checkout`、`actions/setup-node`、`actions/upload-artifact`）的新版安全修复与 Node runtime 升级需要人工留意。
- **明确修改方向**：
  - 在 `updates` 中追加 `package-ecosystem: "github-actions"`、`directory: "/"`，沿用 `npm` 相同的 `weekly` / `monday` / `09:00` / `Asia/Shanghai` 周期、`open-pull-requests-limit: 5`、`labels: ["dependencies", "github-actions"]`、`commit-message: { prefix: "chore(ci)" }`，并按 `groups: { actions: { patterns: ["*"] } }` 合并为一个 PR 避免 PR 疲劳。
  - **防呆约束**：**严禁**将 `npm` 块的 `versioning-strategy: "increase"` 复制到 `github-actions` 块（GitHub Dependabot schema 不支持 `github-actions` 生态的该字段，会导致配置校验报错）。
  - 配合已确认决策 `#6c`（选项 A），工作流继续保持官方主版本标签（如 `@v6`），不改为 commit SHA 固定。
  - 在 `test/dependabotConfig.test.js` 新增测试断言 `github-actions` 配置块存在且包含 `weekly`、分组、`chore(ci)` 前缀，且**不含** `versioning-strategy`，不破坏原有 `npm` 断言。
- **关联影响与验证**：执行 `node --test test/dependabotConfig.test.js`。

**本批汇总验证**：`node --test test/dependabotConfig.test.js && npm test`
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 8：`main` 规范文档、`docs/structure.md` 与 `CHANGELOG.md` 收口

> **给新会话的指令**：请先遵循仓库根目录的 `AGENTS.md`（尤其是 `CHANGELOG.md` 严禁重复分类标题、`docLinks` 与 `check:adrs` 规则）；动手前先检查 `git diff` 确认 Batch 1–7 实际落地了哪些项，只记录已落地变更，禁止凭空记录未合入项。行号仅供参考，若发现某前置 Batch 未落地或与预期不符，**请按实际代码同步并在汇报中注明**。

- **前置依赖与契约**：已完成 Batch 1–7 中已采纳的所有批次并合入 `main`。
- **修改文件**：`CHANGELOG.md`、`docs/structure.md`、`docs/git-workflow.md`、`.agents/skills/release-and-packaging/SKILL.md`（若 Batch 6 已合入，额外同步 `AGENTS.md`、`.geminirules`、`CLAUDE.md` 与本地 `.kiro/steering/architecture.md` 中 `test:e2e:ci` 所含 spec 列表）
- **只读上下文（READ FIRST）**：
  - `git status` 与各 workflow 实际内容（含新建的 `.github/workflows/ci.yml`）
  - [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml)
  - [.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml)
  - [docs/structure.md](../structure.md#L118-L200)（`.github/` 与 `scripts/` 目录树）
  - [test/releasePackagingSkill.test.js](../../test/releasePackagingSkill.test.js)
  - [test/docLinks.test.js](../../test/docLinks.test.js)

### 1. 同步 CI/CD 文档、目录树、发版技能说明与 `CHANGELOG.md` `[中]`（全批次收口）
- **精确位置**：
  - [docs/structure.md](../structure.md#L119-L124) 与 [L187-L198](../structure.md#L187-L198)
  - [docs/git-workflow.md](../git-workflow.md#L170-L275)（发布流程、Preflight、Build Installers 章节）
  - [.agents/skills/release-and-packaging/SKILL.md](../../.agents/skills/release-and-packaging/SKILL.md#L15-L25)（ASAR 禁止清单）与 [L105-L156](../../.agents/skills/release-and-packaging/SKILL.md#L105-L156)（阶段二、阶段三产物说明）
  - [CHANGELOG.md](../../CHANGELOG.md#L6-L35)（`## [Unreleased]` 下对应分类末尾，**禁止重复分类标题**）
- **问题与风险**：工作流行为与脚本结构变更后，若不更新 Runbook、目录树与文档，后续发版或 Agent 维护会参考过期流程（例如仍以为 `Build Installers` 推 tag 不检版本号、未产出 `SHA256SUMS` 或 `verify-package-contents.js` 未拦 `playwright-report/`）。
- **明确修改方向**：
  - 在 `docs/structure.md` 中更新 `.github/dependabot.yml`（含 `github-actions` 生态）、新增 `.github/workflows/ci.yml`、`scripts/check-syntax.js`、`scripts/release-metadata.js`、`scripts/verify-macos-executable.js` 条目，并在 `scripts/verify-package-contents.js` 描述中补入 `playwright-report`。
  - 在 `docs/git-workflow.md` 与 `release-and-packaging/SKILL.md` 中补齐：`ci.yml` 主干推送门禁、超时/并发策略（含 `build-installers` 固定串行组）、`release-preflight.yml` 本地 tag 检查、`build-installer.yml` 统一在 `create-release-tag`（零 `npm ci`）校验版本/锁文件/CHANGELOG 并自动填入 Release Notes、新增标准 `SHA256SUMS-*.txt` 资产、ASAR 禁止清单补入 `playwright-report/`、以及扩展后的 `test:e2e:ci` 范围。
  - 若 Batch 6 已合入，同步更新 `AGENTS.md`（约 L77）、`.geminirules`（约 L41）、`CLAUDE.md`（约 L57）与本地 `.kiro/steering/architecture.md`（约 L22）中关于 `test:e2e:ci` 仅包含 `settingsWindow.spec.js`（共 4 个 spec）的说明。
  - 在 `CHANGELOG.md` 的 `## [Unreleased]` 对应分类末尾追加中文条目。
  - **归档提醒**：待 Batch 9 也完成后，勾选本计划全部 `- [x]` 并归档至 `docs/archive/ci-cd-improvement-fix-plan.md` 时，须同步在 `scripts/sync-to-cp.js` 的 `MAIN_ONLY_WORKING_DOC_FILES`（及 `test/syncToCp.test.js`）**保留旧路径 `docs/plan/ci-cd-improvement-fix-plan.md` 并追加 `docs/archive/ci-cd-improvement-fix-plan.md`**（遵循 [ADR-049](../decisions/ADR-049-main-to-cp-auto-sync.md) 历史提交重放约定）。
- **关联影响与验证**：执行 `npm run check:adrs && node --test test/docLinks.test.js test/releasePackagingSkill.test.js && npm test && npm run sync:cp -- --verify`。

**本批汇总验证**：`npm run check:adrs && node --test test/docLinks.test.js test/releasePackagingSkill.test.js && npm test && npm run sync:cp -- --verify`
**完成后请汇报**：改动文件列表 + 实际执行的验证命令与结果（失败仅贴关键报错行与位置，勿粘全量日志）+ 遗留风险。

---

## Batch 9：`cp/crowley-aziraphale` 分支工作流最小权限、E2E 脚本与测试加固对齐

> **给新会话的指令**：**本批必须在 `cp/crowley-aziraphale` 分支执行（不要在 `main` 上执行，也不要使用仅限 `main` 的 `./push.sh`）**。先检查 `git branch --show-current` 确认为 `cp/crowley-aziraphale`，动手前先用 3~5 行列出修改计划并对照该分支特有配置（`go-v*` tag、`GoodOmensDeskPet.app`、`RELEASE_REPO: HuihuiDreams/good-omens-desktop-pet`、`secrets.RELEASES_TOKEN`）确认绝不破坏分支差异；如发现前置通用脚本尚未同步到该分支，**请停下汇报，不要硬改**。

- **前置依赖与契约**：Batch 1–8 已在 `main` 完成，且 Batch 1 的通用脚本（`scripts/release-metadata.js`［支持 `--tag-prefix go-v` 与 `--write-sha256`］、`scripts/verify-macos-executable.js`）以及 Batch 5 的 `"!playwright-report/**"` 排除项已通过 `sync-to-cp` 或 cherry-pick 同步到 `cp/crowley-aziraphale`（若尚未同步，先停下确认是否手动 cherry-pick）。
- **修改文件**：`.github/workflows/release-preflight.yml`、`.github/workflows/build-installer.yml`、`package.json`、`test/macosPackaging.test.js`、`test/releasePreflightWorkflow.test.js`、`test/buildInstallerWorkflow.test.js`
- **只读上下文（READ FIRST）**：
  - `git diff main origin/cp/crowley-aziraphale -- .github/workflows/`
  - `main` 上的 [.github/workflows/release-preflight.yml](../../.github/workflows/release-preflight.yml) 与 [.github/workflows/build-installer.yml](../../.github/workflows/build-installer.yml)

### 1. 将 `main` 累积的 CI 安全、最小权限与测试加固同步至好兆头分支 `[中]`（原编号 `#5`）
- **精确位置**：`cp/crowley-aziraphale` 分支的上述 6 个文件
- **问题与风险**：因 `sync-to-cp.js` 有意跳过 `.github/workflows/*`，当前 `cp/crowley-aziraphale` 滞后于 `main` 多项加固：`build-installer.yml` 仍是顶层 `contents: write`、缺 `persist-credentials: false`、构建前未跑 `npm test`、缺锁文件/CHANGELOG 校验与 `SHA256SUMS`；`package.json` 缺少 `test:e2e:ci` 脚本；`release-preflight.yml` 重复跑 `npm run test:integration`、`pull_request.paths` 仍是旧的 3 个根文件而非 `*.js`，也缺少超时/并发与新防呆检查。
- **明确修改方向**：
  - **严格保留 CP 专属配置**：`go-v*` tag 触发与前缀剥离、`GoodOmensDeskPet.app` / `GoodOmensDeskPet`、`RELEASE_REPO: HuihuiDreams/good-omens-desktop-pet`、`secrets.RELEASES_TOKEN`、以及 `## [go-v$version]` / `## [$version]` 双标题兼容。
  - `build-installer.yml`：
    - **最小权限边界**：顶层权限收窄为 `permissions: contents: read`，**仅 `create-release-tag` 声明 `permissions: contents: write`**（用于向源仓推送 `go-v*` tag）；`build-windows-installer` 与 `build-macos-installer` 通过 `secrets.RELEASES_TOKEN` 向外部发布仓上传资产，**保持只读 `contents: read`**（不要照搬 `main` 给构建 job 加 `contents: write`）。
    - 顶层加固定串行 `concurrency: { group: build-installers, cancel-in-progress: false }`，3 个 job 补齐 `timeout-minutes`（10 / 35 / 35）。
    - `create-release-tag` 两种触发均检出代码并用 Node 22（**禁止 `npm ci`**）运行 `node scripts/release-metadata.js --tag-prefix go-v --version "${RELEASE_TAG}" --check-lockfile --write-notes "${RUNNER_TEMP}/release-notes.md"`，补齐远端旧 tag `git fetch origin "refs/tags/${TAG}"` + `FETCH_HEAD^{commit}` 解引用防呆，并将 CP 分支**已有的** `Ensure draft GitHub Release exists` 步骤的 `--notes "Release $TAG"` 改为 `--notes-file "${RUNNER_TEMP}/release-notes.md"`。
    - 双平台 checkout 改为 `ref: ${{ needs.create-release-tag.outputs.tag }}` + `persist-credentials: false`，构建前补 `npm test`，构建后生成并上传标准 `dist/SHA256SUMS-windows.txt` / `dist/SHA256SUMS-macos.txt`（macOS 上传前先判空再追加校验和），macOS 改调 `node scripts/verify-macos-executable.js --app-name GoodOmensDeskPet.app --legacy-name GoodOmensDeskPet` 且 artifact 补齐 `dist/*.blockmap`。
  - `package.json`：补齐与 `main` 一致的 7 个无托盘 spec `scripts["test:e2e:ci"]`（并确认 `"!playwright-report/**"` 已存在）。
  - `release-preflight.yml`：`pull_request.paths` 改为 `'*.js'`，补齐 `concurrency`、`timeout-minutes`、`preflight` `fetch-tags: true` + `persist-credentials: false` 与本地 `git tag --list "$tag"` 检查（检查 `$LASTEXITCODE -ne 0` 并移除裸 `git ls-remote` 与会残留非零退出码的 `git rev-parse`），移除重复 `npm run test:integration`，接入 `npm run test:e2e:ci` 与失败 artifact 上传，复用 `node scripts/release-metadata.js --tag-prefix go-v --version "$env:INPUT_VERSION" --check-lockfile` 与 `node scripts/verify-macos-executable.js --app-name GoodOmensDeskPet.app --legacy-name GoodOmensDeskPet`。
  - 同步更新 `test/macosPackaging.test.js`、`test/releasePreflightWorkflow.test.js` 与 `test/buildInstallerWorkflow.test.js`（断言仅 `create-release-tag` 持有源仓 `contents: write`、构建 job 为只读、`--tag-prefix go-v` 与 `GoodOmensDeskPet.app` 均受检）。
- **关联影响与验证**：在 `cp/crowley-aziraphale` 分支运行 `npm test`，并核对 `git diff` 确认所有 CP 专属标识无误后按该分支常规 `git commit` 提交。

**本批汇总验证**：`git branch --show-current && npm test`
**完成后请汇报**：改动文件列表 + 保留的 CP 专属差异清单 + 实际执行的验证命令与结果 + 遗留风险。

---

## 已确认决策 / 暂缓与排除

- **`#1`（延伸）`[中]` `push: main` 仅运行轻量 Ubuntu 门禁** — **已确认采纳选项 A**：
  - `push: main` 仅在 `ubuntu-latest` 运行 `check-syntax` + `check:adrs` + `npm test` + `npm audit --omit=dev --audit-level=high`（见 Batch 2）；Windows + macOS 真机 E2E 与 smoke build 继续由 `Release Preflight` 在 PR 与发版前执行，避免每次小提交消耗高倍 macOS 分钟配额。
- **`#6c` `[中]` GitHub Actions 版本引用策略** — **已确认采纳选项 A**：
  - 保持官方 `actions/*@v6` 主版本标签，配合 Batch 7 在 `.github/dependabot.yml` 启用 `github-actions` 每周更新，不锁定完整 commit SHA。
- **`#9a` `[低]` 为 `electron-builder` / Electron 下载目录增加 `actions/cache`** — **已确认暂缓**：
  - 当前缺少真实 CI 耗时基线数据；待观察流水线接近或超过 10 分钟时再评估引入构建缓存。
- **`#9b` `[低]` 清理 `package.json` 中的 `test:all` 重复执行集成测试** — **已确认排除**：
  - 核实 [README.md](../../README.md#L244) 已显式记录 `test:all` 的现有行为且无任何 workflow 调用它，保留原状以维持既有脚本兼容。
