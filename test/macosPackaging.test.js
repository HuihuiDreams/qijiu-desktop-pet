const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

test('macOS packaging rewrites the internal executable to an ASCII name', () => {
  const afterPackSource = fs.readFileSync(path.join(ROOT, 'scripts', 'afterPack.js'), 'utf8');

  assert.match(afterPackSource, /MAC_EXECUTABLE_NAME = 'DeskPet'/);
  assert.match(afterPackSource, /CFBundleExecutable/);
  assert.match(afterPackSource, /fs\.renameSync\(originalExecutablePath, asciiExecutablePath\)/);
  assert.match(afterPackSource, /\/usr\/bin\/codesign/);
  assert.match(afterPackSource, /['"]--deep['"]/,
    'codesign must use --deep flag to sign nested unsigned frameworks in cross-arch builds');
});

test('macOS release workflows enforce English wrapper app and ASCII executable names', () => {
  const { DEFAULT_OPTIONS } = require('../scripts/verify-macos-executable');
  assert.equal(DEFAULT_OPTIONS.expectedExecutable, 'DeskPet');

  const workflowFiles = [
    '.github/workflows/build-installer.yml',
    '.github/workflows/release-preflight.yml',
  ];

  for (const workflowFile of workflowFiles) {
    const workflowSource = fs.readFileSync(path.join(ROOT, workflowFile), 'utf8');

    assert.ok(
      workflowSource.includes('node scripts/verify-macos-executable.js --app-name GoodOmensDeskPet.app --legacy-name GoodOmensDeskPet'),
      workflowFile,
    );
  }
});

test('macOS manual update text tells users to quit before replacing the app', () => {
  const i18nSource = fs.readFileSync(path.join(ROOT, 'src', 'data', 'i18n.js'), 'utf8');

  assert.match(i18nSource, /退出当前应用/);
  assert.match(i18nSource, /Quit the current app/);
  assert.match(i18nSource, /現在のアプリを完全に終了/);
});

test('build-installer workflow creates draft release once upstream and omits dead source archive deletion', () => {
  const workflowPath = path.join(ROOT, '.github', 'workflows', 'build-installer.yml');
  const workflowSource = fs.readFileSync(workflowPath, 'utf8');

  assert.ok(!workflowSource.includes('Remove auto-generated source code archives'));
  assert.ok(!workflowSource.includes('delete-asset'));
  assert.equal((workflowSource.match(/gh release create/g) || []).length, 1);
  assert.ok(workflowSource.includes('Ensure draft GitHub Release exists'));
});

test('rewriteMacExecutableName renames executable, updates CFBundleExecutable, and deep-signs bundle', (t) => {
  const Module = require('node:module');
  const os = require('node:os');
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-afterpack-mac-'));
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

  const productFilename = 'GoodOmensDeskPet';
  const appOutDir = path.join(tempRoot, 'mac-arm64');
  const appPath = path.join(appOutDir, `${productFilename}.app`);
  const macOsDir = path.join(appPath, 'Contents', 'MacOS');
  const plistPath = path.join(appPath, 'Contents', 'Info.plist');
  fs.mkdirSync(macOsDir, { recursive: true });
  fs.writeFileSync(path.join(macOsDir, productFilename), 'binary');
  fs.writeFileSync(plistPath, '<plist/>');

  const spawnCalls = [];
  const afterPackPath = require.resolve('../scripts/afterPack');
  const originalLoad = Module._load;
  delete require.cache[afterPackPath];

  Module._load = function mockLoader(request, parent, isMain) {
    if (request === 'child_process') {
      return {
        spawnSync: (cmd, args, opts) => {
          spawnCalls.push({ cmd, args, opts });
          return { status: 0, stdout: '', stderr: '' };
        },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const { MAC_EXECUTABLE_NAME, rewriteMacExecutableName } = require('../scripts/afterPack');
    rewriteMacExecutableName({
      electronPlatformName: 'darwin',
      appOutDir,
      packager: { appInfo: { productFilename } },
    });

    assert.equal(fs.existsSync(path.join(macOsDir, productFilename)), false);
    assert.equal(fs.existsSync(path.join(macOsDir, MAC_EXECUTABLE_NAME)), true);
    assert.equal(spawnCalls.length, 2);
    assert.deepEqual(spawnCalls[0].cmd, '/usr/bin/plutil');
    assert.deepEqual(spawnCalls[0].args, ['-replace', 'CFBundleExecutable', '-string', MAC_EXECUTABLE_NAME, plistPath]);
    assert.deepEqual(spawnCalls[1].cmd, '/usr/bin/codesign');
    assert.deepEqual(spawnCalls[1].args, ['--force', '--deep', '--sign', '-', appPath]);
  } finally {
    Module._load = originalLoad;
    delete require.cache[afterPackPath];
  }
});
