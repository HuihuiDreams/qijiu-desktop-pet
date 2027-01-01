'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  normalizeReleaseVersion,
  extractChangelogSection,
  validateReleaseMetadata,
  writeSha256Sums,
} = require('../scripts/release-metadata');
const {
  DEFAULT_OPTIONS,
  verifyMacosExecutable,
} = require('../scripts/verify-macos-executable');

const RELEASE_METADATA_CLI = path.join(__dirname, '..', 'scripts', 'release-metadata.js');
const VERIFY_MACOS_CLI = path.join(__dirname, '..', 'scripts', 'verify-macos-executable.js');

// Keep test arrays self-contained (do NOT import workflowScripts.js, which differs on CP branch).
const DEFAULT_VALID_VERSIONS = [
  ['1.0.0', '1.0.0'],
  ['v1.0.0', '1.0.0'],
  ['  v1.2.3  ', '1.2.3'],
  ['\t 1.2.3\t ', '1.2.3'],
];

const DEFAULT_INVALID_VERSIONS = [
  'vv1.0.0',
  'v 1.0.0',
  '1. 0.0',
  'v1.0.0-beta.1',
  'v1.0.0+build.1',
  'go-v1.0.0',
  '   ',
  '',
];

const GO_VALID_VERSIONS = [
  ['1.0.0', '1.0.0'],
  ['v1.0.0', '1.0.0'],
  ['go-v1.0.0', '1.0.0'],
  ['  go-v1.2.3  ', '1.2.3'],
  ['\t v1.2.3\t ', '1.2.3'],
];

const GO_INVALID_VERSIONS = [
  'go-vv1.0.0',
  'vgo-v1.0.0',
  'go-vgo-v1.0.0',
  'go-v 1.0.0',
  'go-1.0.0',
  '1. 0.0',
  'v1.0.0-beta.1',
  'go-v1.0.0+build.1',
  '   ',
  '',
];

function createTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeReleaseFixtures(dir, {
  pkgVersion = '1.2.3',
  lockVersion = '1.2.3',
  lockRootVersion = '1.2.3',
  changelog = '## [Unreleased]\n\n### Added\n- pending\n\n## [1.2.3] - 2026-12-29\n\n### Fixed\n- bug fix\n\n## [1.2.2] - 2026-12-20\n\n### Changed\n- older\n',
} = {}) {
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: pkgVersion }), 'utf8');
  fs.writeFileSync(
    path.join(dir, 'package-lock.json'),
    JSON.stringify({ name: 'demo', version: lockVersion, packages: { '': { version: lockRootVersion } } }),
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), changelog, 'utf8');
}

function writeFakeMacApp(distRoot, {
  macDirName = 'mac-arm64',
  appName = DEFAULT_OPTIONS.appName,
  plistExecutable = DEFAULT_OPTIONS.expectedExecutable,
  execName = DEFAULT_OPTIONS.expectedExecutable,
  executableMode = 0o755,
  includeLegacyName = null,
} = {}) {
  const appPath = path.join(distRoot, macDirName, appName);
  const macOsDir = path.join(appPath, 'Contents', 'MacOS');
  fs.mkdirSync(macOsDir, { recursive: true });
  if (execName) {
    const execPath = path.join(macOsDir, execName);
    fs.writeFileSync(execPath, '#!/bin/sh\n', 'utf8');
    fs.chmodSync(execPath, executableMode);
  }
  if (includeLegacyName) {
    const legacyPath = path.join(macOsDir, includeLegacyName);
    fs.writeFileSync(legacyPath, 'legacy', 'utf8');
    fs.chmodSync(legacyPath, 0o755);
  }
  const plist = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0"><dict>',
    '<key>CFBundleExecutable</key>',
    `<string>${plistExecutable}</string>`,
    '</dict></plist>',
  ].join('\n');
  fs.writeFileSync(path.join(appPath, 'Contents', 'Info.plist'), plist, 'utf8');
  return appPath;
}

test('normalizeReleaseVersion handles default v prefix and rejects invalid inputs', () => {
  for (const [input, expected] of DEFAULT_VALID_VERSIONS) {
    assert.equal(normalizeReleaseVersion(input), expected);
  }
  for (const invalid of DEFAULT_INVALID_VERSIONS) {
    assert.throws(() => normalizeReleaseVersion(invalid), /SemVer/);
  }
  assert.throws(() => normalizeReleaseVersion(null), /SemVer/);
});

test('normalizeReleaseVersion supports custom go-v prefix with at most one strip', () => {
  for (const [input, expected] of GO_VALID_VERSIONS) {
    assert.equal(normalizeReleaseVersion(input, { tagPrefix: 'go-v' }), expected);
  }
  for (const invalid of GO_INVALID_VERSIONS) {
    assert.throws(() => normalizeReleaseVersion(invalid, { tagPrefix: 'go-v' }), /SemVer/);
  }
});

test('extractChangelogSection extracts exact section boundaries and rejects false matches', () => {
  const sample = [
    '## [Unreleased]',
    '',
    '### Added',
    '- See ## [1.2.3] in body text only',
    '',
    '## [1.2.30] - 2026-12-30',
    '',
    '### Added',
    '- wrong version prefix',
    '',
    '## [1.2.3] - 2026-12-29',
    '',
    '### Fixed',
    '- first item',
    '- second item',
    '',
    '## [1.2.2] - 2026-12-20',
    '',
    '### Changed',
    '- older item',
    '',
  ].join('\n');

  assert.equal(
    extractChangelogSection(sample, 'v1.2.3'),
    '### Fixed\n- first item\n- second item',
  );
  assert.throws(() => extractChangelogSection('See ## [2.0.0] in prose\n', '2.0.0'), /missing/);
  assert.throws(() => extractChangelogSection('## [2.0.0] - 2026-12-29\n\n\n## [1.0.0]\n- x\n', '2.0.0'), /empty/);
});

test('extractChangelogSection supports go-v and plain headings when tagPrefix is go-v', () => {
  const withPrefix = '## [go-v1.0.0] - 2026-12-29\n\n### Added\n- prefixed\n';
  const withoutPrefix = '## [1.0.0] - 2026-12-29\n\n### Added\n- plain\n';
  assert.equal(extractChangelogSection(withPrefix, 'go-v1.0.0', { tagPrefix: 'go-v' }), '### Added\n- prefixed');
  assert.equal(extractChangelogSection(withoutPrefix, '1.0.0', { tagPrefix: 'go-v' }), '### Added\n- plain');
});

test('validateReleaseMetadata checks package.json, package-lock.json, and CHANGELOG.md', (t) => {
  const validDir = createTempDir(t, 'release-meta-ok-');
  writeReleaseFixtures(validDir);
  const ok = validateReleaseMetadata({ version: 'v1.2.3', rootDir: validDir });
  assert.equal(ok.version, '1.2.3');
  assert.equal(ok.tag, 'v1.2.3');
  assert.equal(ok.notes, '### Fixed\n- bug fix');

  const pkgMismatch = createTempDir(t, 'release-meta-pkg-');
  writeReleaseFixtures(pkgMismatch, { pkgVersion: '1.2.2' });
  assert.throws(() => validateReleaseMetadata({ version: '1.2.3', rootDir: pkgMismatch }), /package\.json version/);

  const lockTopMismatch = createTempDir(t, 'release-meta-lock-top-');
  writeReleaseFixtures(lockTopMismatch, { lockVersion: '1.2.2' });
  assert.throws(() => validateReleaseMetadata({ version: '1.2.3', rootDir: lockTopMismatch }), /package-lock\.json version/);

  const lockRootMismatch = createTempDir(t, 'release-meta-lock-root-');
  writeReleaseFixtures(lockRootMismatch, { lockRootVersion: '1.2.2' });
  assert.throws(() => validateReleaseMetadata({ version: '1.2.3', rootDir: lockRootMismatch }), /packages\[''\]\.version/);

  const missingChangelog = createTempDir(t, 'release-meta-log-');
  writeReleaseFixtures(missingChangelog, { changelog: '## [Unreleased]\n\n## [1.2.2] - 2026-12-20\n- old\n' });
  assert.throws(() => validateReleaseMetadata({ version: '1.2.3', rootDir: missingChangelog }), /missing/);

  const proseOnly = createTempDir(t, 'release-meta-prose-');
  writeReleaseFixtures(proseOnly, { changelog: '## [Unreleased]\n\nNote: see ## [1.2.3] later.\n' });
  assert.throws(() => validateReleaseMetadata({ version: '1.2.3', rootDir: proseOnly }), /missing/);
});

test('release-metadata CLI validates metadata and writes notes file without BOM', (t) => {
  const dir = createTempDir(t, 'release-meta-cli-');
  writeReleaseFixtures(dir, {
    pkgVersion: '1.0.0',
    lockVersion: '1.0.0',
    lockRootVersion: '1.0.0',
    changelog: '## [go-v1.0.0] - 2026-12-29\r\n\r\n### Added\r\n- good omens\r\n\r\n## [0.9.0]\r\n- prev\r\n',
  });
  const notesPath = path.join(dir, 'nested', 'release-notes.md');

  const ok = spawnSync(
    process.execPath,
    [RELEASE_METADATA_CLI, '--version', 'go-v1.0.0', '--tag-prefix', 'go-v', '--root', dir, '--check-lockfile', '--write-notes', notesPath],
    { encoding: 'utf8' },
  );
  assert.equal(ok.status, 0, ok.stderr);
  const rawNotes = fs.readFileSync(notesPath);
  assert.notEqual(rawNotes[0], 0xef, 'notes must not start with UTF-8 BOM');
  assert.equal(rawNotes.toString('utf8'), '### Added\n- good omens\n');

  const emptyVersion = spawnSync(
    process.execPath,
    [RELEASE_METADATA_CLI, '--version', '', '--root', dir, '--check-lockfile'],
    { encoding: 'utf8' },
  );
  assert.equal(emptyVersion.status, 1);
  assert.match(emptyVersion.stderr, /SemVer/);
});

test('release-metadata CLI rejects combining --write-notes with --no-changelog without creating the file', (t) => {
  const dir = createTempDir(t, 'release-meta-conflict-');
  writeReleaseFixtures(dir, {
    pkgVersion: '1.2.3',
    lockVersion: '1.2.3',
    lockRootVersion: '1.2.3',
  });
  const notesPath = path.join(dir, 'should-not-exist.md');

  for (const writeNotesArg of [notesPath, '']) {
    const res = spawnSync(
      process.execPath,
      [RELEASE_METADATA_CLI, '--version', '1.2.3', '--root', dir, '--no-changelog', '--write-notes', writeNotesArg],
      { encoding: 'utf8' },
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Cannot combine --write-notes with --no-changelog\./);
  }
  assert.equal(fs.existsSync(notesPath), false);
});

test('release-metadata CLI rejects empty or whitespace --write-notes value in default mode', (t) => {
  const dir = createTempDir(t, 'release-meta-empty-notes-');
  writeReleaseFixtures(dir, {
    pkgVersion: '1.2.3',
    lockVersion: '1.2.3',
    lockRootVersion: '1.2.3',
  });

  for (const emptyArg of ['', '   ']) {
    const res = spawnSync(
      process.execPath,
      [RELEASE_METADATA_CLI, '--version', '1.2.3', '--root', dir, '--write-notes', emptyArg],
      { encoding: 'utf8' },
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Missing value for --write-notes\./);
  }
});

test('writeSha256Sums emits sorted standard LF output without BOM and rejects bad inputs', (t) => {
  const dir = createTempDir(t, 'release-sha256-');
  const fileB = path.join(dir, 'z-asset.exe');
  const fileA = path.join(dir, 'a-asset.yml');
  fs.writeFileSync(fileB, 'installer-bytes', 'utf8');
  fs.writeFileSync(fileA, 'latest-yml-bytes', 'utf8');

  const shaA = crypto.createHash('sha256').update('latest-yml-bytes').digest('hex');
  const shaB = crypto.createHash('sha256').update('installer-bytes').digest('hex');
  const outPath = path.join(dir, 'out', 'SHA256SUMS.txt');

  const res = spawnSync(
    process.execPath,
    [RELEASE_METADATA_CLI, '--write-sha256', outPath, fileB, fileA],
    { encoding: 'utf8' },
  );
  assert.equal(res.status, 0, res.stderr);

  const raw = fs.readFileSync(outPath);
  assert.notEqual(raw[0], 0xef, 'SHA256SUMS must not contain UTF-8 BOM');
  assert.equal(raw.toString('utf8'), `${shaA}  a-asset.yml\n${shaB}  z-asset.exe\n`);

  assert.throws(() => writeSha256Sums(outPath, []), /At least one file/);
  assert.throws(() => writeSha256Sums(outPath, [path.join(dir, 'missing.bin')]), /missing file/);
  assert.throws(() => writeSha256Sums(outPath, [dir]), /non-file/);
  assert.throws(() => writeSha256Sums(outPath, [fileA, fileA]), /Duplicate basename/);
});

test('verifyMacosExecutable validates bundle metadata, permissions, and legacy executable removal', (t) => {
  const distOk = createTempDir(t, 'verify-mac-ok-');
  const appPath = writeFakeMacApp(distOk);
  assert.deepEqual(verifyMacosExecutable({ distRoot: distOk }), [appPath]);

  const distMissing = createTempDir(t, 'verify-mac-missing-');
  fs.mkdirSync(path.join(distMissing, 'mac-arm64', 'Wrong.app'), { recursive: true });
  assert.throws(() => verifyMacosExecutable({ distRoot: distMissing }), /Wrong\.app/);

  const distPartial = createTempDir(t, 'verify-mac-partial-');
  writeFakeMacApp(distPartial, { macDirName: 'mac-arm64' });
  fs.mkdirSync(path.join(distPartial, 'mac-x64', 'Wrong.app'), { recursive: true });
  assert.throws(
    () => verifyMacosExecutable({ distRoot: distPartial }),
    /missing in:.*mac-x64.*Wrong\.app/,
  );

  const distBadPlist = createTempDir(t, 'verify-mac-plist-');
  writeFakeMacApp(distBadPlist, { plistExecutable: 'WrongExec' });
  assert.throws(() => verifyMacosExecutable({ distRoot: distBadPlist }), /CFBundleExecutable.*WrongExec/);

  const distLegacy = createTempDir(t, 'verify-mac-legacy-');
  writeFakeMacApp(distLegacy, { includeLegacyName: DEFAULT_OPTIONS.legacyExecutableName });
  assert.throws(() => verifyMacosExecutable({ distRoot: distLegacy }), /legacy macOS executable/);

  if (process.platform !== 'win32') {
    const distNoExec = createTempDir(t, 'verify-mac-noexec-');
    writeFakeMacApp(distNoExec, { executableMode: 0o644 });
    assert.throws(() => verifyMacosExecutable({ distRoot: distNoExec }), /not runnable/);
  }

  const distCustom = createTempDir(t, 'verify-mac-custom-');
  writeFakeMacApp(distCustom, {
    appName: 'GoodOmensDeskPet.app',
    plistExecutable: 'DeskPet',
    execName: 'DeskPet',
  });
  const cliOk = spawnSync(
    process.execPath,
    [VERIFY_MACOS_CLI, '--dist', distCustom, '--app-name', 'GoodOmensDeskPet.app', '--legacy-name', 'GoodOmensDeskPet'],
    { encoding: 'utf8' },
  );
  assert.equal(cliOk.status, 0, cliOk.stderr);

  writeFakeMacApp(distCustom, {
    macDirName: 'mac-x64',
    appName: 'GoodOmensDeskPet.app',
    plistExecutable: 'DeskPet',
    execName: 'DeskPet',
    includeLegacyName: 'GoodOmensDeskPet',
  });
  const cliFail = spawnSync(
    process.execPath,
    [VERIFY_MACOS_CLI, '--dist', distCustom, '--app-name', 'GoodOmensDeskPet.app', '--legacy-name', 'GoodOmensDeskPet'],
    { encoding: 'utf8' },
  );
  assert.equal(cliFail.status, 1);
  assert.match(cliFail.stderr, /GoodOmensDeskPet/);
});
