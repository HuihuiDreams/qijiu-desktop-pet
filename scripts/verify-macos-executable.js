#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_OPTIONS = Object.freeze({
  appName: '七九爱宠.app',
  expectedExecutable: 'DeskPet',
  legacyExecutableName: '七九爱宠',
});

function readPlistExecutable(plistPath) {
  if (process.platform === 'darwin') {
    const result = spawnSync('plutil', ['-extract', 'CFBundleExecutable', 'raw', '-o', '-', plistPath], {
      encoding: 'utf8',
    });
    if (result.error) {
      throw new Error(`Failed to invoke plutil for ${plistPath}: ${result.error.message}`);
    }
    if (result.status !== 0) {
      const detail = (result.stderr || result.stdout || '').trim();
      throw new Error(`Failed to read CFBundleExecutable from ${plistPath}: ${detail}`);
    }
    return result.stdout.trim();
  }

  const content = fs.readFileSync(plistPath, 'utf8');
  const match = content.match(/<key>\s*CFBundleExecutable\s*<\/key>\s*<string>([^<]*)<\/string>/);
  if (!match) {
    throw new Error(`CFBundleExecutable not found in ${plistPath}`);
  }
  return match[1].trim();
}

function findAppsUpToDepth2(distRoot) {
  const found = [];
  if (!fs.existsSync(distRoot)) return found;
  for (const entry of fs.readdirSync(distRoot, { withFileTypes: true })) {
    const first = path.join(distRoot, entry.name);
    if (entry.name.endsWith('.app')) {
      found.push(first);
      continue;
    }
    if (entry.isDirectory()) {
      for (const child of fs.readdirSync(first, { withFileTypes: true })) {
        if (child.name.endsWith('.app')) {
          found.push(path.join(first, child.name));
        }
      }
    }
  }
  return found;
}

/**
 * Verifies packaged macOS `.app` bundles under `distRoot/mac*` match the
 * expected wrapper name, `CFBundleExecutable`, executable permissions, and
 * absence of any legacy product-named executable.
 *
 * @param {{
 *   distRoot?: string,
 *   appName?: string,
 *   expectedExecutable?: string,
 *   legacyExecutableName?: string,
 *   readBundleExecutable?: (plistPath: string) => string,
 * }} [options]
 * @returns {string[]} Verified `.app` bundle paths
 */
function verifyMacosExecutable({
  distRoot = path.resolve(__dirname, '..', 'dist'),
  appName = DEFAULT_OPTIONS.appName,
  expectedExecutable = DEFAULT_OPTIONS.expectedExecutable,
  legacyExecutableName = DEFAULT_OPTIONS.legacyExecutableName,
  readBundleExecutable = readPlistExecutable,
} = {}) {
  const matchedApps = [];
  const missingDirs = [];
  if (fs.existsSync(distRoot)) {
    const macDirs = fs.readdirSync(distRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('mac'))
      .map((entry) => path.join(distRoot, entry.name))
      .sort();

    for (const macDir of macDirs) {
      const candidate = path.join(macDir, appName);
      if (fs.existsSync(candidate)) {
        matchedApps.push(candidate);
      } else {
        missingDirs.push(macDir);
      }
    }
  }

  if (matchedApps.length === 0 || missingDirs.length > 0) {
    const discovered = findAppsUpToDepth2(distRoot);
    const hint = discovered.length > 0 ? ` Found: ${discovered.join(', ')}` : '';
    if (missingDirs.length > 0) {
      throw new Error(`Expected packaged macOS app named ${appName} in every mac* dir; missing in: ${missingDirs.join(', ')}.${hint}`);
    }
    throw new Error(`Expected packaged macOS app named ${appName} under ${distRoot}/mac*/.${hint}`);
  }

  for (const appPath of matchedApps) {
    const actualAppName = path.basename(appPath);
    if (actualAppName !== appName) {
      throw new Error(`Expected outer macOS app name to be ${appName}, got: ${actualAppName}`);
    }

    const plistPath = path.join(appPath, 'Contents', 'Info.plist');
    const executable = readBundleExecutable(plistPath);
    if (executable !== expectedExecutable) {
      throw new Error(`Expected CFBundleExecutable to be ${expectedExecutable}, got: ${executable}`);
    }

    const macOsDir = path.join(appPath, 'Contents', 'MacOS');
    const executablePath = path.join(macOsDir, expectedExecutable);
    if (!fs.existsSync(executablePath) || !fs.statSync(executablePath).isFile()) {
      throw new Error(`Missing executable: ${executablePath}`);
    }
    if (process.platform !== 'win32') {
      try {
        fs.accessSync(executablePath, fs.constants.X_OK);
      } catch {
        throw new Error(`Executable is not runnable: ${executablePath}`);
      }
    }

    if (legacyExecutableName && legacyExecutableName !== expectedExecutable) {
      const legacyPath = path.join(macOsDir, legacyExecutableName);
      if (fs.existsSync(legacyPath)) {
        throw new Error(`Unexpected legacy macOS executable remains in package: ${legacyPath}`);
      }
    }
  }

  return matchedApps;
}

function parseCliArgs(argv) {
  const options = {
    distRoot: path.resolve(__dirname, '..', 'dist'),
    appName: DEFAULT_OPTIONS.appName,
    expectedExecutable: DEFAULT_OPTIONS.expectedExecutable,
    legacyExecutableName: DEFAULT_OPTIONS.legacyExecutableName,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dist') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --dist.');
      options.distRoot = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--app-name') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --app-name.');
      options.appName = argv[i + 1];
      i += 1;
    } else if (arg === '--executable') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --executable.');
      options.expectedExecutable = argv[i + 1];
      i += 1;
    } else if (arg === '--legacy-name') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --legacy-name.');
      options.legacyExecutableName = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

if (require.main === module) {
  try {
    const verifiedApps = verifyMacosExecutable(parseCliArgs(process.argv.slice(2)));
    for (const app of verifiedApps) {
      console.log(`Validated macOS executable metadata for ${app}`);
    }
  } catch (error) {
    console.error(String(error?.message || error).replace(/[\r\n]+/g, ' ').trim());
    process.exitCode = 1;
  }
}

module.exports = {
  DEFAULT_OPTIONS,
  readPlistExecutable,
  verifyMacosExecutable,
};
