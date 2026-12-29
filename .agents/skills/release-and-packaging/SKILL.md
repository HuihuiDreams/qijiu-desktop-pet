---
name: release-and-packaging
description: >-
  Build, verify, sign, and release DeskPet desktop application packages for Windows and macOS.
  Use when building NSIS installers, DMGs, or ZIP packages, auditing ASAR package contents,
  verifying code signatures, preparing releases, or triggering and debugging GitHub Actions release workflows.
---

# DeskPet 发布打包与签名合规流水线 (Release and Packaging Pipeline)

本技能定义了《DeskPet 岳七&沈九修仙桌宠》从本地预检、安装包构建、ASAR 内容安全审计，到云端 GitHub Actions 双平台交叉验证与正式发布的完整端到端标准作业流程（SOP）。

---

## 架构原则与安全防线

1. **ASAR 产物内容隔离（防代码与敏感配置泄露）**
   - 最终打包的 `app.asar` 必须经过 [`scripts/verify-package-contents.js`](../../../scripts/verify-package-contents.js) 严密审计：禁止包含 `.agents/`、`.codex/`、`.claude/`、`.kiro/`、`.skillopt-sleep/`、`.vscode/`、`.geminirules`、`AGENTS.md`、`CLAUDE.md`、`backups/`、`dist-update-test/`、`output/`、`playwright.config.js`、`playwright-report/`、`security-scans/`、`test-results/`、`__pycache__/`、`.env*`、`*.log`、证书/私钥文件（`*.pfx`、`*.p12`、`*.key`、`*.pem`、`*.cer`、`*.crt`、`*.der`）及皮肤目录下的明文 WebP/PNG（`src/assets/<skin>/**/*.webp`、`src/assets/<skin>/**/*.png`；`src/assets/` 根目录的书法水印 WebP 与 `icon.png` 按设计明文打包），同时要求包含 `protected-assets/manifest.json`。
   - 仅仓库保留的托盘模板图标（`src/assets/iconTemplate*.png`）不在 `verify-package-contents.js` 扫描范围内，而是由 `package.json` 的 `build.files` 主动排除。
2. **受保护皮肤资产机制**
   - 打包前必须运行 `npm run protect:assets` 生成 `protected-assets/` 密文；`package.json` 中的 `build.files` 会主动排除 `src/assets/*/**/*.webp`、`src/assets/*/**/*.png` 与 `src/assets/iconTemplate*.png`（详见 [ADR-040](../../../docs/decisions/ADR-040-encrypted-skin-assets.md)）。
3. **macOS 二进制执行文件名 ASCII 规范化**
   - 在 [`scripts/afterPack.js`](../../../scripts/afterPack.js) 中，打包后自动将 `Contents/MacOS/七九爱宠` 重命名为 `Contents/MacOS/DeskPet`，更新 `Info.plist` 的 `CFBundleExecutable` 并执行 ad-hoc 重新签名（`codesign --force --deep --sign -`），杜绝中文执行文件名引发的更新异常及 ARM64 启动崩溃（详见 [ADR-026](../../../docs/decisions/ADR-026-macos-manual-update-executable-name.md)）。
4. **Windows 代码签名与 PowerShell 安全边界**
   - 打包脚本调用 PowerShell（如 `scripts/set-win-icon.ps1`）必须通过 `resolveWindowsPowerShellPath` 从 `SystemRoot` 解析绝对路径，杜绝路径劫持（详见 [ADR-020](../../../docs/decisions/ADR-020-windows-release-and-code-signing.md) 与 [ADR-029](../../../docs/decisions/ADR-029-security-audit-and-local-hardening.md)）。
5. **本地预检 vs 云端 CI 的互补防线**
   - **本地技能**：执行快速自测（Fail-Fast），在提交前拦截测试失败、CHANGELOG 未更新、ASAR 违规文件等本地可查问题（推送脚本不校验 CHANGELOG 内部格式，标题与分类位置须人工或 Agent 自行核对）。
   - **云端 Preflight**：提供 Windows 与 macOS 真实虚拟机的并发交叉验证、Secrets 证书探测以及自动版本号同步。

---

## 阶段一：本地发布前自测 SOP (Local Preflight)

在提交代码或发起发版之前，必须在本地完成以下检查：

### 1. 全量自动化测试与三语 Readme 校验
```bash
npm test
```
同时确认根目录存在三语说明文件：`readme_zh.txt`、`readme_en.txt`、`readme_ja.txt`。

### 2. 版本号与 CHANGELOG.md 对齐
- 确定本次发布版本号（严格遵守 SemVer，如 `0.11.3`）。
- 检查 `package.json` 中的 `"version": "0.11.3"`。
- 在 `CHANGELOG.md` 中，将本次发布的改动从 `## [Unreleased]` 整理归档到正式小节：
  ```markdown
  ## [0.11.3] - YYYY-MM-DD
  
  ### Added
  - ...
  ### Changed
  - ...
  ### Fixed
  - ...
  ```
  > **注意**：每个分类标题（`Added`, `Changed`, `Fixed` 等）在同一版本下**严禁重复出现**。

### 3. 刷新受保护皮肤资产
```bash
npm run protect:assets
```
确保 `protected-assets/manifest.json` 与 `.dat` 密文为最新状态。

### 4. 本地快速冒烟打包 (Smoke Package)
在本地生成免安装目录包，验证打包配置无语法错误：

```bash
# macOS 本地打包
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --dir --publish never

# Windows 本地打包 (PowerShell)
$env:CSC_IDENTITY_AUTO_DISCOVERY='false'
npx electron-builder --win --dir --config.win.signAndEditExecutable=false --publish never
```

### 5. 审计 ASAR 产物合规性
```bash
npm run verify:package
```
验证解包产物中无内部 Agent / IDE 目录、无本地临时产物、无 `.env*` 或证书私钥、无皮肤目录明文 WebP。

### 6. (Windows 本地可选) 验证代码签名
若配置了本地 Windows Authenticode 证书（详见 [`docs/release-code-signing.md`](../../../docs/release-code-signing.md)）：
```powershell
npm run verify:signatures
```

### 7. 提交并推送到仓库
使用项目安全提交脚本：
```bash
# macOS / Linux
./push.sh 'chore(release): prepare v0.11.3

Synchronize version metadata and release notes before running Release Preflight.'

# Windows PowerShell
$commitMessage = @'
chore(release): prepare v0.11.3

Synchronize version metadata and release notes before running Release Preflight.
'@
.\push.ps1 -commitMessage $commitMessage
```

---

## 阶段二：云端双平台终检守卫 (Release Preflight)

代码推送到 `main` 后，在正式构建安装包前，触发 GitHub Actions 的 Preflight 工作流进行 Windows + macOS 跨平台终检。

### 触发方式
* **网页端**：
  1. 进入 GitHub 仓库 -> **Actions** -> 选择 **Release Preflight**。
  2. 点击 **Run workflow**。
  3. 在 `Release version to validate` 输入框中填入版本号（例如 `0.11.3`）。
* **GitHub CLI (`gh`)**：
  ```bash
  gh workflow run release-preflight.yml -f version="0.11.3"
  ```

### Preflight 自动执行的校验
1. **版本与元数据**：通过 `scripts/release-metadata.js --check-lockfile` 验证 SemVer 格式、`package.json` / `package-lock.json` 版本一致以及 `CHANGELOG.md` 是否存在非空的 `## [0.11.3]` 小节；若 `package.json` 版本不一致，由独立的只在手动触发时运行的 `sync-version` 作业（唯一持有 `contents: write` 的作业，超时 10 分钟）提交并推回仓库，Windows 预检作业随后检出最新提交（`fetch-tags: true` + `persist-credentials: false`）复验元数据并用 `git tag --list` 做本地 tag 存在性检查。
2. **签名机密探测**：检测 `WIN_CSC_LINK` 与 `WIN_CSC_KEY_PASSWORD`，确认是否具备已签名构建条件。
3. **Windows 虚拟机 (`windows-latest`，超时 25 分钟)**：执行 `npm ci`、`npm test`（已包含 `test/integration/`）、`npm run test:e2e:ci`（7 个无托盘核心 Electron E2E；失败时自动上传 `preflight-e2e-artifacts-windows`）、`npm audit --omit=dev --audit-level=high`、`npm run protect:assets`、构建 Windows smoke package 并运行 `npm run verify:package`。
4. **macOS 虚拟机 (`macos-latest`，超时 25 分钟)**：执行 `npm ci`、`npm test`（已包含 `test/integration/`）、`npm run test:e2e:ci`（同上 7 个无托盘 E2E；失败时自动上传 `preflight-e2e-artifacts-macos`）、`npm audit --omit=dev --audit-level=high`、`npm run protect:assets`、构建 macOS smoke package、运行 `npm run verify:package`，并通过 `node scripts/verify-macos-executable.js` 严格核验 `七九爱宠.app` 内的 `DeskPet` 可执行文件名与 plist 元数据。

---

## 阶段三：云端正式构建与发布 (Build Installers)

当 Release Preflight 变成绿色成功状态后，触发正式安装包构建。

### 触发方式
* **网页端**：
  1. 进入 GitHub 仓库 -> **Actions** -> 选择 **Build Installers**。
  2. 点击 **Run workflow**。
  3. 输入确认的版本号（如 `0.11.3`）。
* **GitHub CLI (`gh`)**：
  ```bash
  gh workflow run build-installer.yml -f version="0.11.3"
  ```

### 产物与交付
1. **串行并发、元数据校验、Tag 解引用与草稿创建**：全工作流归入固定串行并发组 `build-installers`（`cancel-in-progress: false`）；`create-release-tag`（超时 10 分钟，不执行 `npm ci`）在手动触发和 `v*` tag 推送两种事件下均通过 `scripts/release-metadata.js` 校验 `package.json`、`package-lock.json` 与 `CHANGELOG.md` 并提取 Release Notes；手动复用远端既有 tag 前先 `git fetch` 并用 `FETCH_HEAD^{commit}` 解引用核对等于 `HEAD`，最后统一创建草稿 Release（`--notes-file`）。
2. **打包前测试门禁**：Windows 与 macOS 安装包作业（超时各 35 分钟）在 `npm ci` 之后、`electron-builder` 打包之前，都会执行 `npm test`（已包含 `test/integration/`），失败即中止构建。
3. **Windows 交付物**：
   - `desktop-pet-setup-0.11.3.exe` (NSIS 安装程序，含对应 `.blockmap`)
   - `latest.yml` (自动更新元数据)
   - `SHA256SUMS-windows.txt` (标准 `sha256sum -c` 兼容校验和)
   - `UNSIGNED-RELEASE.txt` (未配置 Windows 代码签名 secrets 时的未签名构建说明)
   - `readme_zh.txt`、`readme_en.txt`、`readme_ja.txt` (随包三语说明文档)
4. **macOS 交付物**：
   - `desktop-pet-setup-0.11.3-x64.dmg` / `.zip`（含对应 `.blockmap`）
   - `desktop-pet-setup-0.11.3-arm64.dmg` / `.zip`（含对应 `.blockmap`）
   - `latest-mac.yml` (自动更新元数据)
   - `SHA256SUMS-macos.txt` (标准 `sha256sum -c` 兼容校验和)
5. **GitHub Release**：产物将自动上传至上游 `create-release-tag` 创建的 GitHub Release 草稿（workflow artifact 同步包含 `dist/*.blockmap` 与 `SHA256SUMS-*.txt`）。

---

## 常见故障排查 Runbook

| 现象 / 报错 | 原因分析 | 解决措施 |
| :--- | :--- | :--- |
| `Forbidden files or plaintext skin WebP found in packaged app` | 打包产物中混入了 `.agents`、`claude.md`、`*.log`、原始皮肤 PNG 或未加密皮肤 WebP | 检查 `package.json` 的 `build.files` 排除项，并运行 `npm run verify:package` 定位具体违规文件 |
| `Missing required protected-assets manifest in packaged app` | `app.asar` 中缺少 `protected-assets/manifest.json` | 打包前先运行 `npm run protect:assets`，确认 `protected-assets/` 已生成并被包含进 `build.files` |
| `Expected CFBundleExecutable to be DeskPet, got: 七九爱宠` | macOS 打包后未完成可执行文件重命名 | 检查 `scripts/afterPack.js` 是否被 `package.json` 的 `afterPack` 正确挂载，并确认 `plutil` 执行权限 |
| macOS 启动闪退 `Permission Denied (1100)` | 修改 `Info.plist` 后未重新进行 ad-hoc 签名 | 确保 `scripts/afterPack.js` 中包含 `codesign --force --deep --sign -` 逻辑 |
| `CHANGELOG.md is missing a '## [x.y.z]' release section` | Preflight 无法在更新日志中找到对应版本段落 | 检查 `CHANGELOG.md` 标题格式，必须为 `## [0.11.3]`，且不要有多余的前缀或空格 |
| `Cannot resolve trusted Windows PowerShell path` | Windows 宿主环境缺失 `SystemRoot` 环境变量 | 确保运行环境为合法的 Windows 宿主，检查系统环境变量 `SystemRoot` 是否指向 `C:\Windows` |
