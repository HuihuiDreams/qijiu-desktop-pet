const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '..');

test('skin-asset-pipeline skill exists with valid frontmatter', () => {
  const skillPath = path.join(repoRoot, '.agents', 'skills', 'skin-asset-pipeline', 'SKILL.md');
  assert.ok(fs.existsSync(skillPath), 'SKILL.md must exist in .agents/skills/skin-asset-pipeline/');

  const content = fs.readFileSync(skillPath, 'utf8');
  assert.match(content, /^---\r?\nname:\s*skin-asset-pipeline\r?\n/m, 'Must declare name: skin-asset-pipeline in frontmatter');
  assert.match(content, /description:\s*>-?\s*\n\s+.+/m, 'Must declare a description in frontmatter');
  assert.ok(content.includes('DeskPet 皮肤素材处理流水线'), 'Must contain Chinese documentation header');
  assert.ok(content.includes('256x256'), 'Must document 256x256 WebP invariant');
  assert.ok(content.includes('protect:assets'), 'Must document asset encryption step');
  assert.doesNotMatch(content, /file:\/\/|\/Users\//, 'Must not contain machine-specific absolute paths');

  const links = [...content.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((m) => m[1]);
  assert.ok(links.length > 0, 'Must contain repository relative links');
  for (const link of links) {
    if (!link.startsWith('http://') && !link.startsWith('https://')) {
      const targetPath = path.resolve(path.dirname(skillPath), link.split('#')[0]);
      assert.ok(fs.existsSync(targetPath), `Linked path must exist in repo: ${link}`);
    }
  }
});

test('scripts/convert_images.js syntax is valid and rejects non-existent cli target directory', () => {
  const scriptPath = path.join(repoRoot, 'scripts', 'convert_images.js');
  assert.ok(fs.existsSync(scriptPath));

  const check = spawnSync(process.execPath, ['--check', scriptPath]);
  assert.equal(check.status, 0, `Syntax check failed: ${check.stderr?.toString()}`);

  const invalidRun = spawnSync(process.execPath, [scriptPath, 'src/assets/__non_existent_skin__'], { encoding: 'utf8' });
  assert.equal(invalidRun.status, 1, 'Should exit with non-zero code when CLI target directory does not exist');
  assert.match(invalidRun.stderr, /Target skin directory does not exist/);
});

test('tools/run_trim.py syntax is valid and rejects non-existent target directory arguments', () => {
  const trimScriptPath = path.join(repoRoot, 'tools', 'run_trim.py');
  assert.ok(fs.existsSync(trimScriptPath));

  const pythonCommand = process.platform === 'win32' ? 'python' : 'python3';
  const check = spawnSync(pythonCommand, [
    '-B',
    '-c',
    'import ast, pathlib, sys; ast.parse(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"), filename=sys.argv[1])',
    trimScriptPath,
  ]);
  assert.equal(check.status, 0, `Python syntax check failed (${pythonCommand}): ${check.error?.message || check.stderr?.toString()}`);

  const invalidRun = spawnSync(pythonCommand, ['-B', trimScriptPath, 'src/assets/__non_existent_skin__'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(invalidRun.status, 1, 'Should exit with non-zero code when CLI target directory does not exist');
  assert.match(invalidRun.stderr, /Target skin directory does not exist/);

  const importCheck = spawnSync(pythonCommand, [
    '-B',
    '-c',
    'import importlib.util, sys; spec = importlib.util.spec_from_file_location("run_trim", sys.argv[1]); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); assert callable(mod.trim_and_normalize); assert callable(mod.run_groups_and_remaining); assert "trim_sprites" not in sys.modules',
    trimScriptPath,
  ], { encoding: 'utf8' });
  assert.equal(importCheck.status, 0, `Module import check failed: ${importCheck.error?.message || importCheck.stderr}`);
  assert.equal(fs.existsSync(path.join(repoRoot, 'tools', 'trim_sprites.py')), false, 'tools/trim_sprites.py should be removed');
});

test('image conversion falls back to the platform Python command when ffmpeg is unavailable', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'scripts', 'convert_images.js'), 'utf8');
  for (const platform of ['win32', 'darwin', 'linux']) {
    const commands = [];
    vm.runInNewContext(source, {
      require(name) {
        if (name === 'child_process') return {
          spawnSync(command) {
            commands.push(command);
            return command === 'ffmpeg' ? { error: new Error('ffmpeg unavailable') } : { status: 0 };
          },
        };
        if (name === 'fs') return {
          existsSync: () => true,
          statSync: (filename) => ({ isDirectory: () => !filename.endsWith('.png') }),
          readdirSync: () => ['sprite.png'],
        };
        if (name === 'path') return path;
        throw new Error(`Unexpected dependency: ${name}`);
      },
      process: { platform, argv: ['node', 'convert_images.js', 'fixture'] },
      console: { log() {}, error(message) { throw new Error(message); } },
    });
    assert.deepEqual(commands, ['ffmpeg', platform === 'win32' ? 'python' : 'python3']);
  }
});
