const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

test('push.ps1 parses in Windows PowerShell', { skip: process.platform !== 'win32' }, () => {
  const parserScript = [
    '$errors = $null',
    "$null = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path 'push.ps1'), [ref]$null, [ref]$errors)",
    'if ($errors.Count -gt 0) { $errors | Format-List | Out-String | Write-Error; exit 1 }',
  ].join('; ');
  const result = spawnSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-Command', parserScript,
  ], {
    cwd: ROOT,
    encoding: 'utf8',
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
});

const fs = require('node:fs');
const os = require('node:os');

function git(cwd, args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

function createScratchRepo() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-push-script-'));
  git(repo, ['init', '-q', '-b', 'main']);
  git(repo, ['config', 'user.name', 'Push Script Test']);
  git(repo, ['config', 'user.email', 'push-script@example.invalid']);
  git(repo, ['config', 'commit.gpgsign', 'false']);
  fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), '# Changelog\n');
  git(repo, ['add', 'CHANGELOG.md']);
  git(repo, ['commit', '-q', '-m', 'chore: initial']);
  fs.appendFileSync(path.join(repo, 'CHANGELOG.md'), '\n## [Unreleased]\n- change\n');
  return repo;
}

// push.sh opens CHANGELOG.md in an editor when it blocks; stub the openers so tests never launch an app.
let editorStubDir = null;
function getEditorStubDir() {
  if (editorStubDir) return editorStubDir;
  editorStubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-push-open-stub-'));
  for (const name of ['open', 'xdg-open']) {
    fs.writeFileSync(path.join(editorStubDir, name), '#!/bin/sh\necho "$0 $*" >> "$(dirname "$0")/calls.log"\nexit 0\n', { mode: 0o755 });
  }
  return editorStubDir;
}
test.after(() => {
  if (editorStubDir) fs.rmSync(editorStubDir, { recursive: true, force: true });
});

function runPushScript(repo) {
  const stubDir = getEditorStubDir();
  return spawnSync('bash', [path.join(ROOT, 'push.sh'), 'test: push script'], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, SKIP_SYNC_CHECK: '1', PATH: `${stubDir}${path.delimiter}${process.env.PATH}` },
  });
}

test('push.sh exits non-zero when git commit fails', { skip: process.platform === 'win32' }, () => {
  const repo = createScratchRepo();
  try {
    const hookPath = path.join(repo, '.git', 'hooks', 'pre-commit');
    fs.writeFileSync(hookPath, '#!/bin/sh\necho "rejected by test hook" >&2\nexit 1\n', { mode: 0o755 });

    const result = runPushScript(repo);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /Commit 失败/);
    assert.equal(git(repo, ['rev-list', '--count', 'HEAD']).trim(), '1', 'no commit may be created');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('push.sh exits non-zero when the push fails', { skip: process.platform === 'win32' }, () => {
  const repo = createScratchRepo();
  try {
    // 没有配置 origin，推送必然失败
    const result = runPushScript(repo);

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /Push 失败/);
    assert.equal(git(repo, ['rev-list', '--count', 'HEAD']).trim(), '2', 'the local commit is kept');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('push.ps1 reports a failed push through its exit code', () => {
  const source = fs.readFileSync(path.join(ROOT, 'push.ps1'), 'utf8');
  assert.match(
    source,
    /Write-Host "Push failed\. Check network connectivity or Git conflicts\." -ForegroundColor Red\s*\n\s*exit 1/,
  );
});

test('push.sh refuses to run while unstaged untracked files exist', { skip: process.platform === 'win32' }, () => {
  const repo = createScratchRepo();
  try {
    fs.writeFileSync(path.join(repo, 'scratch-notes.txt'), 'local draft\n');
    const result = runPushScript(repo);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /未跟踪文件/);
    assert.match(result.stdout, /scratch-notes\.txt/);
    assert.equal(git(repo, ['rev-list', '--count', 'HEAD']).trim(), '1', 'no commit may be created');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('push.sh commits tracked changes and explicitly staged new files only', { skip: process.platform === 'win32' }, () => {
  const repo = createScratchRepo();
  try {
    fs.writeFileSync(path.join(repo, 'new-feature.js'), 'module.exports = 1;\n');
    git(repo, ['add', 'new-feature.js']);
    // 没有配置 origin，推送会失败，但本地提交已经生成
    runPushScript(repo);
    const committed = git(repo, ['show', '--name-only', '--format=', 'HEAD']).trim().split('\n').sort();
    assert.deepEqual(committed, ['CHANGELOG.md', 'new-feature.js']);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('push.sh clears sync override env vars and forces SYNC_PUSH=false during --verify', { skip: process.platform === 'win32' }, () => {
  const repo = createScratchRepo();
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-push-npm-stub-'));
  const logFile = path.join(stubDir, 'npm.log');
  try {
    fs.writeFileSync(
      path.join(stubDir, 'npm'),
      [
        '#!/bin/sh',
        'printf \'ARGS=%s\\n\' "$*" > "$NPM_STUB_LOG"',
        'printf \'SYNC_PUSH=<%s>\\n\' "$SYNC_PUSH" >> "$NPM_STUB_LOG"',
        'printf \'INPUT_COMMITS=<%s>\\n\' "$INPUT_COMMITS" >> "$NPM_STUB_LOG"',
        'printf \'AFTER_SHA=<%s>\\n\' "$AFTER_SHA" >> "$NPM_STUB_LOG"',
        'printf \'BEFORE_SHA=<%s>\\n\' "$BEFORE_SHA" >> "$NPM_STUB_LOG"',
        'printf \'TARGET_BRANCH=<%s>\\n\' "$TARGET_BRANCH" >> "$NPM_STUB_LOG"',
        'exit 1',
      ].join('\n') + '\n',
      { mode: 0o755 }
    );

    const env = {
      ...process.env,
      PATH: `${stubDir}${path.delimiter}${getEditorStubDir()}${path.delimiter}${process.env.PATH}`,
      NPM_STUB_LOG: logFile,
      INPUT_COMMITS: 'abc',
      AFTER_SHA: 'def',
      BEFORE_SHA: 'ghi',
      TARGET_BRANCH: 'other',
      SYNC_PUSH: 'true',
    };
    delete env.SKIP_SYNC_CHECK;

    const result = spawnSync('bash', [path.join(ROOT, 'push.sh'), 'test: verify env'], {
      cwd: repo,
      encoding: 'utf8',
      env,
    });

    assert.equal(result.status, 1, result.stdout + result.stderr);
    const recorded = fs.readFileSync(logFile, 'utf8');
    assert.match(recorded, /^ARGS=run sync:cp -- --verify$/m);
    assert.match(recorded, /^SYNC_PUSH=<false>$/m);
    assert.match(recorded, /^INPUT_COMMITS=<>$/m);
    assert.match(recorded, /^AFTER_SHA=<>$/m);
    assert.match(recorded, /^BEFORE_SHA=<>$/m);
    assert.match(recorded, /^TARGET_BRANCH=<>$/m);
    assert.equal(git(repo, ['rev-list', '--count', 'HEAD']).trim(), '1', 'failed preflight should roll back local commit');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(stubDir, { recursive: true, force: true });
  }
});

test('push.ps1 stages tracked changes only and blocks on untracked files', () => {
  const source = fs.readFileSync(path.join(ROOT, 'push.ps1'), 'utf8');
  assert.doesNotMatch(source, /^git add \.$/m);
  assert.match(source, /\$untrackedFiles = git ls-files --others --exclude-standard\s*\n\s*if \(\$untrackedFiles\) \{[\s\S]*?exit 1\s*\n\s*\}\s*\ngit add -u/);
  assert.match(source, /\$currentBranch -ne "main"/);
  assert.match(source, /\(\?m\)\^\.\. CHANGELOG\\\.md\$/);
  assert.match(source, /\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)\s*\n\$commitMessage \| git commit -F -/);
  for (const [envName, origVar] of [
    ['INPUT_COMMITS', 'origInputCommits'],
    ['AFTER_SHA', 'origAfterSha'],
    ['BEFORE_SHA', 'origBeforeSha'],
    ['TARGET_BRANCH', 'origTargetBranch'],
  ]) {
    assert.match(source, new RegExp(`\\$${origVar}\\s*=\\s*\\$env:${envName}`));
    assert.match(source, new RegExp(`try\\s*\\{[\\s\\S]*\\$env:${envName}\\s*=\\s*""[\\s\\S]*\\}\\s*finally\\s*\\{[\\s\\S]*\\$env:${envName}\\s*=\\s*\\$${origVar}`));
  }
});

test('push.ps1 keeps Chinese text and quotes in the commit message', { skip: process.platform !== 'win32' }, () => {
  const repo = createScratchRepo();
  const message = 'fix: 修复 "quoted" 提交信息';
  try {
    // No origin is configured, so the push fails after the local commit is created.
    spawnSync('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', path.join(ROOT, 'push.ps1'),
      message,
    ], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, SKIP_SYNC_CHECK: '1' },
    });
    assert.equal(git(repo, ['rev-list', '--count', 'HEAD']).trim(), '2', 'push.ps1 should create the local commit');
    assert.equal(git(repo, ['log', '-1', '--format=%B']).trim(), message);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('push.sh rejects non-main branches and anchored-rejects partial CHANGELOG filenames', { skip: process.platform === 'win32' }, () => {
  const repoNonMain = createScratchRepo();
  const repoPartialChangelog = createScratchRepo();
  try {
    git(repoNonMain, ['checkout', '-q', '-b', 'feature/test']);
    const nonMainRes = runPushScript(repoNonMain);
    assert.equal(nonMainRes.status, 1);
    assert.match(nonMainRes.stdout, /只能在 main 分支运行/);

    git(repoPartialChangelog, ['checkout', '-q', '--', 'CHANGELOG.md']);
    fs.mkdirSync(path.join(repoPartialChangelog, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(repoPartialChangelog, 'docs', 'CHANGELOG.md.bak'), 'fake\n');
    git(repoPartialChangelog, ['add', 'docs/CHANGELOG.md.bak']);
    const partialRes = runPushScript(repoPartialChangelog);
    assert.equal(partialRes.status, 1);
    assert.match(partialRes.stdout, /CHANGELOG\.md 尚未更新/);
    const openerCalls = fs.readFileSync(path.join(getEditorStubDir(), 'calls.log'), 'utf8');
    assert.match(openerCalls, /open CHANGELOG\.md/, 'the blocked run should reach the stubbed opener, not a real editor');
  } finally {
    fs.rmSync(repoNonMain, { recursive: true, force: true });
    fs.rmSync(repoPartialChangelog, { recursive: true, force: true });
  }
});
