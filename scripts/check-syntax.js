#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const TARGET_DIRS = ['src', 'scripts', 'tools', 'test'];
const EXCLUDED_NAMES = new Set([
  'node_modules',
  'dist',
  'dist-update-test',
  'protected-assets',
  'backups',
  'test-results',
  'playwright-report',
  'output',
  'security-scans',
]);

function shouldSkipName(name) {
  return name.startsWith('.') || EXCLUDED_NAMES.has(name);
}

function walkJsFiles(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (shouldSkipName(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(fullPath, out);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(fullPath);
    }
  }
}

/**
 * Collects root-level `*.js` files and recursive `*.js` files under
 * `src/`, `scripts/`, `tools/`, and `test/`, skipping hidden and build/output dirs.
 *
 * @param {string} [rootDir]
 * @returns {string[]} Sorted absolute file paths
 */
function collectJsFiles(rootDir = path.resolve(__dirname, '..')) {
  const files = [];
  if (fs.existsSync(rootDir)) {
    for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
      if (shouldSkipName(entry.name)) continue;
      if (entry.isFile() && entry.name.endsWith('.js')) {
        files.push(path.join(rootDir, entry.name));
      }
    }
    for (const relDir of TARGET_DIRS) {
      const targetDir = path.join(rootDir, relDir);
      if (fs.existsSync(targetDir) && fs.statSync(targetDir).isDirectory()) {
        walkJsFiles(targetDir, files);
      }
    }
  }
  return files.sort();
}

/**
 * Runs `node --check` on each file and returns all failures.
 *
 * @param {string[]} files
 * @returns {{ checked: number, failures: Array<{ file: string, error: string }> }}
 */
function checkSyntax(files) {
  const failures = [];
  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], {
      encoding: 'utf8',
    });
    if (result.error) {
      failures.push({ file, error: result.error.message });
    } else if (result.status !== 0) {
      const detail = (result.stderr || result.stdout || `exit code ${result.status}`).trim();
      failures.push({ file, error: detail });
    }
  }
  return { checked: files.length, failures };
}

if (require.main === module) {
  const rootDir = path.resolve(__dirname, '..');
  const files = collectJsFiles(rootDir);
  const { checked, failures } = checkSyntax(files);
  if (failures.length > 0) {
    for (const failure of failures) {
      const rel = path.relative(rootDir, failure.file);
      console.error(`Syntax check failed: ${rel}\n${failure.error}`);
    }
    console.error(`Syntax check failed for ${failures.length} of ${checked} file(s).`);
    process.exitCode = 1;
  } else {
    console.log(`Syntax check passed for ${checked} JavaScript file(s).`);
  }
}

module.exports = {
  collectJsFiles,
  checkSyntax,
};
