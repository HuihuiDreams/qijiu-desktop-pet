#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;
const HASH_CHUNK_SIZE = 1024 * 1024;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes a release version input by trimming surrounding whitespace,
 * stripping at most one matching tag prefix (longest first), and asserting
 * strict `X.Y.Z` SemVer without prerelease or build metadata.
 *
 * @param {string} raw
 * @param {{ tagPrefix?: string }} [options]
 * @returns {string}
 */
function normalizeReleaseVersion(raw, { tagPrefix = 'v' } = {}) {
  if (typeof raw !== 'string') {
    throw new Error(`Version must be SemVer without prerelease/build metadata, got '${raw}'.`);
  }

  let version = raw.trim();
  const candidates = tagPrefix === 'v'
    ? ['v']
    : [...new Set([tagPrefix, 'v'])].filter(Boolean).sort((a, b) => b.length - a.length);

  for (const prefix of candidates) {
    if (version.startsWith(prefix)) {
      version = version.slice(prefix.length);
      break;
    }
  }

  if (!SEMVER_PATTERN.test(version)) {
    throw new Error(`Version must be SemVer without prerelease/build metadata, got '${raw}'.`);
  }

  return version;
}

/**
 * Extracts the release notes body for `version` from CHANGELOG markdown.
 * Matches only level-2 headings starting at column 0 (`## [<version>]` or
 * `## [<tagPrefix><version>]` when `tagPrefix !== 'v'`) followed by whitespace or EOL.
 *
 * @param {string} changelogText
 * @param {string} version
 * @param {{ tagPrefix?: string }} [options]
 * @returns {string}
 */
function extractChangelogSection(changelogText, version, { tagPrefix = 'v' } = {}) {
  const normalized = normalizeReleaseVersion(version, { tagPrefix });
  const headingLabels = tagPrefix === 'v'
    ? [normalized]
    : [`${tagPrefix}${normalized}`, normalized];
  const headingRegex = new RegExp(
    `^## \\[(?:${headingLabels.map(escapeRegExp).join('|')})\\](?:$|\\s)`,
  );

  const lines = String(changelogText || '').replace(/\r\n/g, '\n').split('\n');
  const startIndex = lines.findIndex((line) => headingRegex.test(line));
  if (startIndex < 0) {
    const expected = headingLabels.map((label) => `'## [${label}]'`).join(' or ');
    throw new Error(`CHANGELOG.md is missing a ${expected} release section.`);
  }

  let endIndex = lines.length;
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    if (/^## \[/.test(lines[i])) {
      endIndex = i;
      break;
    }
  }

  const bodyLines = lines.slice(startIndex + 1, endIndex);
  while (bodyLines.length > 0 && bodyLines[0].trim() === '') {
    bodyLines.shift();
  }
  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1].trim() === '') {
    bodyLines.pop();
  }

  if (bodyLines.length === 0) {
    throw new Error(`CHANGELOG.md release section for '${normalized}' is empty.`);
  }

  return bodyLines.join('\n');
}

function readJsonFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} is missing at ${filePath}.`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/**
 * Validates release version alignment across `package.json`, optional
 * `package-lock.json`, and optional `CHANGELOG.md`.
 *
 * @param {{
 *   version: string,
 *   rootDir?: string,
 *   tagPrefix?: string,
 *   checkLockfile?: boolean,
 *   requireChangelog?: boolean,
 * }} options
 * @returns {{ version: string, tag: string, notes: string }}
 */
function validateReleaseMetadata({
  version,
  rootDir = path.resolve(__dirname, '..'),
  tagPrefix = 'v',
  checkLockfile = true,
  requireChangelog = true,
} = {}) {
  const normalizedVersion = normalizeReleaseVersion(version, { tagPrefix });
  const pkg = readJsonFile(path.join(rootDir, 'package.json'), 'package.json');
  if (pkg.version !== normalizedVersion) {
    throw new Error(
      `package.json version '${pkg.version}' does not match the requested version '${normalizedVersion}'.`,
    );
  }

  if (checkLockfile) {
    const lock = readJsonFile(path.join(rootDir, 'package-lock.json'), 'package-lock.json');
    if (lock.version !== normalizedVersion) {
      throw new Error(
        `package-lock.json version '${lock.version}' does not match the requested version '${normalizedVersion}'.`,
      );
    }
    const rootPkgVersion = lock.packages?.['']?.version;
    if (rootPkgVersion !== normalizedVersion) {
      throw new Error(
        `package-lock.json packages[''].version '${rootPkgVersion}' does not match the requested version '${normalizedVersion}'.`,
      );
    }
  }

  let notes = '';
  if (requireChangelog) {
    const changelogPath = path.join(rootDir, 'CHANGELOG.md');
    if (!fs.existsSync(changelogPath)) {
      throw new Error(`CHANGELOG.md is missing at ${changelogPath}.`);
    }
    const changelogText = fs.readFileSync(changelogPath, 'utf8');
    notes = extractChangelogSection(changelogText, normalizedVersion, { tagPrefix });
  }

  return {
    version: normalizedVersion,
    tag: `${tagPrefix}${normalizedVersion}`,
    notes,
  };
}

function hashFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(HASH_CHUNK_SIZE);
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(bytesRead === buffer.length ? buffer : buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

/**
 * Writes a standard `sha256sum -c` / `shasum -a 256 -c` compatible file:
 * `<lowercase_hex>  <basename>\n` sorted by basename (UTF-8 without BOM, LF).
 *
 * @param {string} outputPath
 * @param {string[]} filePaths
 * @returns {Array<{ basename: string, sha256: string }>}
 */
function writeSha256Sums(outputPath, filePaths) {
  if (typeof outputPath !== 'string' || outputPath.trim() === '') {
    throw new Error('SHA256SUMS output path must be a non-empty string.');
  }
  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    throw new Error('At least one file path is required to generate SHA256SUMS.');
  }

  const seenBasenames = new Set();
  const entries = [];

  for (const filePath of filePaths) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Cannot compute SHA-256 for missing file: ${filePath}`);
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      throw new Error(`Cannot compute SHA-256 for non-file path: ${filePath}`);
    }
    const basename = path.basename(filePath);
    if (seenBasenames.has(basename)) {
      throw new Error(`Duplicate basename in SHA256SUMS input list: ${basename}`);
    }
    seenBasenames.add(basename);
    entries.push({ basename, sha256: hashFileSha256(filePath) });
  }

  entries.sort((a, b) => (a.basename < b.basename ? -1 : a.basename > b.basename ? 1 : 0));

  const outputDir = path.dirname(outputPath);
  if (outputDir && outputDir !== '.') {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  const content = `${entries.map((entry) => `${entry.sha256}  ${entry.basename}`).join('\n')}\n`;
  fs.writeFileSync(outputPath, content, { encoding: 'utf8' });

  return entries;
}

function parseCliArgs(argv) {
  if (argv[0] === '--write-sha256') {
    if (argv.length < 3) {
      throw new Error('Usage: release-metadata.js --write-sha256 <outputPath> <file1> [file2 ...]');
    }
    return {
      mode: 'sha256',
      outputPath: argv[1],
      filePaths: argv.slice(2),
    };
  }

  const options = {
    mode: 'metadata',
    version: undefined,
    tagPrefix: 'v',
    rootDir: path.resolve(__dirname, '..'),
    writeNotesPath: undefined,
    checkLockfile: true,
    requireChangelog: true,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--version') {
      if (i + 1 >= argv.length) {
        throw new Error('Missing value for --version.');
      }
      options.version = argv[i + 1];
      i += 1;
    } else if (arg === '--tag-prefix') {
      if (i + 1 >= argv.length) {
        throw new Error('Missing value for --tag-prefix.');
      }
      options.tagPrefix = argv[i + 1];
      i += 1;
    } else if (arg === '--root') {
      if (i + 1 >= argv.length) {
        throw new Error('Missing value for --root.');
      }
      options.rootDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--write-notes') {
      if (i + 1 >= argv.length) {
        throw new Error('Missing value for --write-notes.');
      }
      options.writeNotesPath = argv[i + 1];
      i += 1;
    } else if (arg === '--check-lockfile') {
      options.checkLockfile = true;
    } else if (arg === '--no-check-lockfile') {
      options.checkLockfile = false;
    } else if (arg === '--no-changelog') {
      options.requireChangelog = false;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.version === undefined) {
    throw new Error('Missing required argument: --version <version> (or --write-sha256 <outPath> <files...>).');
  }

  if (options.writeNotesPath !== undefined && !options.requireChangelog) {
    throw new Error('Cannot combine --write-notes with --no-changelog.');
  }

  if (options.writeNotesPath !== undefined && options.writeNotesPath.trim() === '') {
    throw new Error('Missing value for --write-notes.');
  }

  return options;
}

function runCli(argv = process.argv.slice(2)) {
  const parsed = parseCliArgs(argv);

  if (parsed.mode === 'sha256') {
    const entries = writeSha256Sums(parsed.outputPath, parsed.filePaths);
    console.log(`Wrote ${entries.length} SHA-256 checksum(s) to ${parsed.outputPath}.`);
    return;
  }

  const result = validateReleaseMetadata({
    version: parsed.version,
    rootDir: parsed.rootDir,
    tagPrefix: parsed.tagPrefix,
    checkLockfile: parsed.checkLockfile,
    requireChangelog: parsed.requireChangelog,
  });

  if (parsed.writeNotesPath) {
    const notesDir = path.dirname(parsed.writeNotesPath);
    if (notesDir && notesDir !== '.') {
      fs.mkdirSync(notesDir, { recursive: true });
    }
    fs.writeFileSync(parsed.writeNotesPath, `${result.notes}\n`, { encoding: 'utf8' });
    console.log(`Validated release metadata for ${result.tag} and wrote notes to ${parsed.writeNotesPath}.`);
    return;
  }

  console.log(`Validated release metadata for ${result.tag}.`);
}

if (require.main === module) {
  try {
    runCli();
  } catch (error) {
    console.error(String(error?.message || error).replace(/[\r\n]+/g, ' ').trim());
    process.exitCode = 1;
  }
}

module.exports = {
  normalizeReleaseVersion,
  extractChangelogSection,
  validateReleaseMetadata,
  writeSha256Sums,
};
