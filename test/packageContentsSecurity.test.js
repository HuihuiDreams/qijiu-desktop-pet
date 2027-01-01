const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const asar = require('@electron/asar');

const packageJson = require('../package.json');
const {
  findForbiddenEntries,
  findMissingRequiredEntries,
  verifyPackageContents,
} = require('../scripts/verify-package-contents');

const REQUIRED_PACKAGE_EXCLUSIONS = [
  '!.codex/**',
  '!.agents/**',
  '!.claude/**',
  '!.geminirules',
  '!AGENTS.md',
  '!CLAUDE.md',
  '!claude.md',
  '!playwright.config.js',
  '!backups/**', // 本地未跟踪的明文皮肤备份；electron-builder 不读取 .gitignore
  // 本机 IDE / Agent 工作目录与 Playwright 输出，同样被 .gitignore 忽略但会被 electron-builder 打包
  '!.kiro/**',
  '!.skillopt-sleep/**',
  '!.vscode/**',
  '!security-scans/**',
  '!test-results/**',
  '!playwright-report/**',
  // 本机环境变量、签名证书/私钥、日志与临时产物同样被 .gitignore 忽略但不能进入安装包
  '!**/.env',
  '!**/.env.*',
  '!**/*.log',
  '!**/*.pfx',
  '!**/*.p12',
  '!**/*.key',
  '!**/*.pem',
  '!**/*.cer',
  '!**/*.crt',
  '!**/*.der',
  '!dist-update-test/**',
  '!output/**',
  '!**/__pycache__/**',
  '!src/assets/*/**/*.webp',
  '!src/assets/*/**/*.png',
];

test('electron-builder excludes internal agent files from app.asar', () => {
  for (const exclusion of REQUIRED_PACKAGE_EXCLUSIONS) {
    assert.ok(
      packageJson.build.files.includes(exclusion),
      `missing electron-builder exclusion: ${exclusion}`,
    );
  }
});

test('package content verifier recognizes internal paths on every platform', () => {
  assert.deepEqual(
    findForbiddenEntries([
      '\\.codex\\tmp-worktree\\notes.md',
      '/.agents/skills/private.md',
      '/.claude/settings.local.json',
      '/.geminirules',
      '/AGENTS.md',
      '/CLAUDE.md',
      '/backups/assets/default_qijiu/left.webp',
      '/.kiro/steering/product.md',
      '/.skillopt-sleep/antigravity_tasks.json',
      '\\.vscode\\settings.json',
      '/security-scans/threat_model.md',
      '/test-results/.last-run.json',
      '/playwright-report/index.html',
      '/.env',
      '/.env.local',
      '/config/.env.production',
      '/windows-code-signing.pfx',
      '/build/cert.p12',
      '/private.key',
      '/certs/ca.pem',
      '/cert.cer',
      '/cert.crt',
      '/cert.der',
      '/dist-update-test/app.asar',
      '/output/report.txt',
      '/tools/__pycache__/crop.pyc',
      '/src/assets/default/yueqi/idle.webp',
      '/src/assets/school_au/shenjiu/walk_left_01.WEBP',
      '/src/assets/birds/raw.png',
      '/playwright.config.js',
      '/debug-run.log',
      '/src/assets/icon.png',
      '/src/data/keyboard.js',
      '/src/assets/calligraphy-qj.webp',
      '/protected-assets/default/yueqi/idle.dat',
      '/src/app.js',
    ]),
    [
      '.codex/tmp-worktree/notes.md',
      '.agents/skills/private.md',
      '.claude/settings.local.json',
      '.geminirules',
      'AGENTS.md',
      'CLAUDE.md',
      'backups/assets/default_qijiu/left.webp',
      '.kiro/steering/product.md',
      '.skillopt-sleep/antigravity_tasks.json',
      '.vscode/settings.json',
      'security-scans/threat_model.md',
      'test-results/.last-run.json',
      'playwright-report/index.html',
      '.env',
      '.env.local',
      'config/.env.production',
      'windows-code-signing.pfx',
      'build/cert.p12',
      'private.key',
      'certs/ca.pem',
      'cert.cer',
      'cert.crt',
      'cert.der',
      'dist-update-test/app.asar',
      'output/report.txt',
      'tools/__pycache__/crop.pyc',
      'src/assets/default/yueqi/idle.webp',
      'src/assets/school_au/shenjiu/walk_left_01.WEBP',
      'src/assets/birds/raw.png',
      'playwright.config.js',
      'debug-run.log',
    ],
  );
  assert.deepEqual(
    findMissingRequiredEntries(['/src/app.js', '/package.json']),
    ['protected-assets/manifest.json'],
  );
  assert.deepEqual(
    findMissingRequiredEntries(['/src/app.js', '/protected-assets/manifest.json']),
    [],
  );
});

test('package content verifier fails when no app.asar exists', () => {
  const emptyDist = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-empty-dist-'));
  try {
    assert.throws(
      () => verifyPackageContents(emptyDist),
      /No app\.asar files found/,
    );
  } finally {
    fs.rmSync(emptyDist, { recursive: true, force: true });
  }
});

test('package content verifier ignores app.asar directories and verifies nested app.asar files', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-dist-glob-'));
  try {
    const dirOnlyDist = path.join(tmpRoot, 'dir-only');
    fs.mkdirSync(path.join(dirOnlyDist, 'win-unpacked', 'resources', 'app.asar'), { recursive: true });
    assert.throws(
      () => verifyPackageContents(dirOnlyDist),
      /No app\.asar files found/,
    );

    const srcDir = path.join(tmpRoot, 'src-app');
    fs.mkdirSync(path.join(srcDir, 'protected-assets'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'protected-assets', 'manifest.json'), '{}');
    fs.writeFileSync(path.join(srcDir, 'package.json'), '{"name":"fixture"}');

    const validDist = path.join(tmpRoot, 'valid');
    const nestedAsar = path.join(validDist, 'mac-arm64', 'App.app', 'Contents', 'Resources', 'app.asar');
    fs.mkdirSync(path.dirname(nestedAsar), { recursive: true });
    await asar.createPackage(srcDir, nestedAsar);

    assert.deepEqual(verifyPackageContents(validDist), [path.resolve(nestedAsar)]);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('electron-builder leaves the unused tray template icons out of app.asar', () => {
  // 托盘图标由 TrayManager.createTrayIconBuffer 在代码中生成，运行时不读取这两个文件。
  // 不断言源文件是否存在：它们属于各角色分支的专属素材，不同分支上不一定有。
  assert.ok(packageJson.build.files.includes('!src/assets/iconTemplate*.png'));

  const runtimeSources = ['src/main/TrayManager.js', 'main.js']
    .map((file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8'))
    .join('\n');
  assert.ok(!runtimeSources.includes('iconTemplate'), 'runtime code must not load the template icon files');
});
