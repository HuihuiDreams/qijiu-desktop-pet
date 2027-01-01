const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');

const FORBIDDEN_TOP_LEVEL_PATHS = [
  '.codex',
  '.agents',
  '.claude',
  '.geminirules',
  '.kiro',
  '.skillopt-sleep',
  '.vscode',
  'agents.md',
  'claude.md',
  'backups',
  'dist-update-test',
  'output',
  'playwright.config.js',
  'playwright-report',
  'security-scans',
  'test-results',
];

const REQUIRED_PACKAGE_ENTRIES = [
  'protected-assets/manifest.json',
];

// 皮肤目录下的明文 WebP / PNG 只能以 protected-assets/ 密文形式发布（ADR-040）；
// src/assets/ 根目录下的书法水印等共享 WebP 与 icon.png 不受此限制。
const PLAINTEXT_SKIN_WEBP_PATTERN = /^src\/assets\/[^/]+\/.+\.webp$/i;
const RAW_SKIN_PNG_PATTERN = /^src\/assets\/[^/]+\/.+\.png$/i;

// 本机环境变量文件、代码签名证书/私钥、日志文件与 Python 字节码缓存同样不得进入安装包。
const FORBIDDEN_SECRET_OR_TEMP_PATTERNS = [
  /(?:^|\/)\.env(?:\.[^/]+)?$/i,
  /\.(?:pfx|p12|key|pem|cer|crt|der|log)$/i,
  /(?:^|\/)__pycache__(?:\/|$)/i,
];

function normalizeAsarEntry(entry) {
  return String(entry).replace(/\\/g, '/').replace(/^\/+/, '');
}

function findForbiddenEntries(entries) {
  return entries
    .map(normalizeAsarEntry)
    .filter((entry) => {
      const [topLevel] = entry.toLowerCase().split('/');
      return FORBIDDEN_TOP_LEVEL_PATHS.includes(topLevel)
        || PLAINTEXT_SKIN_WEBP_PATTERN.test(entry)
        || RAW_SKIN_PNG_PATTERN.test(entry)
        || FORBIDDEN_SECRET_OR_TEMP_PATTERNS.some((pattern) => pattern.test(entry));
    });
}

function findMissingRequiredEntries(entries) {
  const normalized = new Set(entries.map(normalizeAsarEntry));
  return REQUIRED_PACKAGE_ENTRIES.filter((requiredEntry) => !normalized.has(requiredEntry));
}

function verifyPackageContents(distRoot = path.join(__dirname, '..', 'dist')) {
  const resolvedDistRoot = path.resolve(distRoot);
  const asarFiles = fs.existsSync(resolvedDistRoot)
    ? fs.globSync('**/app.asar', { cwd: resolvedDistRoot, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.resolve(entry.parentPath, entry.name))
    : [];

  if (asarFiles.length === 0) {
    throw new Error(`No app.asar files found under ${distRoot}`);
  }

  const violations = [];
  const missingViolations = [];
  for (const asarFile of asarFiles) {
    const entries = asar.listPackage(asarFile);
    const forbiddenEntries = findForbiddenEntries(entries);
    for (const entry of forbiddenEntries) {
      violations.push(`${asarFile}: ${entry}`);
    }
    const missingEntries = findMissingRequiredEntries(entries);
    for (const missingEntry of missingEntries) {
      missingViolations.push(`${asarFile}: ${missingEntry}`);
    }
  }

  if (violations.length > 0) {
    throw new Error(`Forbidden files or plaintext skin WebP found in packaged app:\n${violations.join('\n')}`);
  }

  if (missingViolations.length > 0) {
    throw new Error(`Missing required protected-assets manifest in packaged app:\n${missingViolations.join('\n')}`);
  }

  return asarFiles;
}

if (require.main === module) {
  try {
    const verifiedFiles = verifyPackageContents();
    console.log(`Verified ${verifiedFiles.length} app.asar file(s): no forbidden files or plaintext skin WebP found.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  findForbiddenEntries,
  findMissingRequiredEntries,
  verifyPackageContents,
};
