const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { normalizeReleaseVersion } = require('../scripts/release-metadata');
const {
  loadWorkflow,
  extractStepRunBlock,
  buildBashEnv,
  bashForwardsEnv,
} = require('./helpers/workflowScripts');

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

// loadWorkflow 会去掉注释行：注释里会提到 contents: write，断言只看实际配置
const { header, jobs } = loadWorkflow('release-preflight.yml');

test('release preflight defaults to a read-only token so pull_request jobs cannot write', () => {
  assert.match(header, /^permissions:\n {2}contents: read$/m);
  assert.doesNotMatch(header, /contents:\s*write/);
});

test('release preflight configures event-aware concurrency and job timeouts', () => {
  assert.match(
    header,
    /^concurrency:\n {2}group: release-preflight-\$\{\{ github\.event_name \}\}-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/m,
  );
  assert.match(jobs['sync-version'], /timeout-minutes:\s*10/);
  assert.match(jobs.preflight, /timeout-minutes:\s*25/);
  assert.match(jobs['preflight-mac'], /timeout-minutes:\s*25/);
});

test('only the workflow_dispatch version sync job can write repository contents', () => {
  const writers = Object.entries(jobs).filter(([, body]) => /contents:\s*write/.test(body)).map(([name]) => name);
  assert.deepEqual(writers, ['sync-version']);
  assert.match(jobs['sync-version'], /if: github\.event_name == 'workflow_dispatch'/);
  assert.doesNotMatch(jobs['sync-version'], /persist-credentials:\s*false/, 'sync-version needs credentials to push');
});

test('preflight isolates checkout credentials and fetches tags for local tag verification', () => {
  assert.match(jobs.preflight, /uses:\s*actions\/checkout@v6[\s\S]*?fetch-tags:\s*true/);
  assert.match(jobs.preflight, /uses:\s*actions\/checkout@v6[\s\S]*?persist-credentials:\s*false/);
  assert.match(jobs['preflight-mac'], /uses:\s*actions\/checkout@v6[\s\S]*?persist-credentials:\s*false/);
});

test('git push happens only in the sync-version job', () => {
  for (const [name, body] of Object.entries(jobs)) {
    if (name === 'sync-version') {
      assert.match(body, /^\s+git push$/m);
    } else {
      assert.doesNotMatch(body, /git push/, `${name} must not push`);
      assert.doesNotMatch(body, /git commit/, `${name} must not commit`);
    }
  }
});

test('the Windows preflight job waits for sync-version but still runs for pull requests', () => {
  assert.match(jobs.preflight, /needs: sync-version/);
  assert.match(
    jobs.preflight,
    /if: always\(\) && \(needs\.sync-version\.result == 'success' \|\| needs\.sync-version\.result == 'skipped'\)/,
  );
  assert.match(jobs.preflight, /ref: \$\{\{ github\.event_name == 'workflow_dispatch' && github\.ref \|\| '' \}\}/);
});

test('the macOS preflight job waits for sync-version and checks out the synced commit like Windows', () => {
  assert.match(jobs['preflight-mac'], /needs: sync-version/);
  assert.match(
    jobs['preflight-mac'],
    /if: always\(\) && \(needs\.sync-version\.result == 'success' \|\| needs\.sync-version\.result == 'skipped'\)/,
  );
  assert.match(jobs['preflight-mac'], /ref: \$\{\{ github\.event_name == 'workflow_dispatch' && github\.ref \|\| '' \}\}/);
});

test('the Windows and macOS preflight jobs both run npm test (which includes integration tests) without duplicate test:integration', () => {
  assert.match(jobs.preflight, /run: npm test/);
  assert.match(jobs['preflight-mac'], /run: npm test/);
  assert.equal(jobs.preflight.includes('npm run test:integration'), false);
  assert.equal(jobs['preflight-mac'].includes('npm run test:integration'), false);
});

test('the Windows and macOS preflight jobs both run the core Electron E2E suite and upload failure artifacts', () => {
  for (const [name, expectedArtifact] of [
    ['preflight', 'preflight-e2e-artifacts-windows'],
    ['preflight-mac', 'preflight-e2e-artifacts-macos'],
  ]) {
    const job = jobs[name];
    assert.match(job, /run: npm run test:e2e:ci/);
    assert.match(job, new RegExp(`if: failure\\(\\)[\\s\\S]*?uses: actions/upload-artifact@v6[\\s\\S]*?name: ${expectedArtifact}`));
    assert.match(job, /test-results\//);
    assert.match(job, /playwright-report\//);
    assert.match(job, /if-no-files-found:\s*ignore/);
    assert.match(job, /retention-days:\s*7/);
  }
});

test('preflight delegates release metadata and macOS executable validation to shared scripts', () => {
  const metaScript = extractStepRunBlock(jobs.preflight, 'Validate release metadata');
  assert.match(metaScript, /node scripts\/release-metadata\.js --version "\$env:INPUT_VERSION" --check-lockfile/);
  assert.match(metaScript, /\$existingTag = git tag --list "\$tag"/);
  assert.match(metaScript, /if \(\$LASTEXITCODE -ne 0\)/);
  assert.match(metaScript, /\[string\]::IsNullOrWhiteSpace\(\$existingTag\)/);
  assert.equal(metaScript.includes('git ls-remote'), false, 'preflight must check fetched local tags after persist-credentials: false');
  const existingBranchMarker = 'if (-not [string]::IsNullOrWhiteSpace($existingTag)) {';
  const elseMarker = '} else {';
  const branchStart = metaScript.indexOf(existingBranchMarker);
  const branchEnd = metaScript.indexOf(elseMarker, branchStart);
  assert.ok(branchStart >= 0 && branchEnd > branchStart, 'existingTag branch boundaries must exist');
  const existingBranch = metaScript.slice(branchStart + existingBranchMarker.length, branchEnd);
  const outsideBranch = metaScript.slice(0, branchStart) + metaScript.slice(branchEnd);
  assert.equal(outsideBranch.includes('git rev-parse'), false, 'git rev-parse must only run inside the non-empty $existingTag branch');
  assert.match(existingBranch, /\$tagCommit = git rev-parse --verify "refs\/tags\/\$tag\^\{commit\}"/);
  const tagExitCheckIdx = existingBranch.indexOf('if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($tagCommit))');
  const tagTrimIdx = existingBranch.indexOf('$tagCommit = $tagCommit.Trim()');
  assert.ok(tagExitCheckIdx >= 0 && tagTrimIdx > tagExitCheckIdx, 'must verify $LASTEXITCODE before trimming $tagCommit');
  assert.match(existingBranch, /\$headCommit = git rev-parse HEAD/);
  const headExitCheckIdx = existingBranch.indexOf('if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($headCommit))');
  const headTrimIdx = existingBranch.indexOf('$headCommit = $headCommit.Trim()');
  assert.ok(headExitCheckIdx >= 0 && headTrimIdx > headExitCheckIdx, 'must verify $LASTEXITCODE before trimming $headCommit');
  assert.match(existingBranch, /if \(\$tagCommit -ne \$headCommit\)/);
  assert.match(jobs['preflight-mac'], /run: node scripts\/verify-macos-executable\.js/);
});

function encodePowerShellCommand(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function findPowerShellExecutable() {
  const candidates = process.platform === 'win32' ? ['pwsh', 'powershell.exe'] : ['pwsh'];
  const probe = encodePowerShellCommand('[Console]::Write("ok")');
  for (const exe of candidates) {
    const res = spawnSync(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', probe], {
      encoding: 'utf8',
    });
    if (!res.error && res.status === 0 && res.stdout === 'ok') {
      return exe;
    }
  }
  return null;
}

test('Validate release metadata tag-check snippet handles missing, HEAD, annotated, and stale tags under Actions pwsh semantics', (t) => {
  const psExe = findPowerShellExecutable();
  if (!psExe) {
    t.skip('PowerShell (pwsh / powershell.exe) is not available on this host');
    return;
  }

  const metaScript = extractStepRunBlock(jobs.preflight, 'Validate release metadata');
  const start = metaScript.indexOf('$tag = "v$version"');
  assert.ok(start >= 0, 'tag-check snippet must start at $tag = "v$version"');
  const snippet = metaScript.slice(start);

  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-preflight-tag-'));
  t.after(() => fs.rmSync(repoDir, { recursive: true, force: true }));
  const runGit = (args) => {
    const res = spawnSync('git', args, { cwd: repoDir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  };
  runGit(['init']);
  runGit(['config', 'user.email', 'test@example.com']);
  runGit(['config', 'user.name', 'Test User']);
  fs.writeFileSync(path.join(repoDir, 'README.md'), 'first\n', 'utf8');
  runGit(['add', 'README.md']);
  runGit(['commit', '-m', 'init']);
  runGit(['tag', 'v0.9.0']);
  runGit(['branch', 'v1.0.0']);

  fs.writeFileSync(path.join(repoDir, 'README.md'), 'second\n', 'utf8');
  runGit(['add', 'README.md']);
  runGit(['commit', '-m', 'second']);
  runGit(['tag', 'v1.0.0']);
  runGit(['tag', '-a', 'v1.0.1', '-m', 'Release v1.0.1']);

  const actionsTrailer = 'if ((Test-Path -LiteralPath variable:\\LASTEXITCODE)) { exit $LASTEXITCODE }';
  for (const [version, expectedPattern] of [
    ['9.9.9', /does not exist yet/],
    ['1.0.0', /already exists locally at HEAD/],
    ['1.0.1', /already exists locally at HEAD/],
  ]) {
    const fullScript = `$ErrorActionPreference = 'Stop'\n$version = '${version}'\n${snippet}\n${actionsTrailer}`;
    const res = spawnSync(psExe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePowerShellCommand(fullScript)], {
      cwd: repoDir,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `Expected exit 0 for version ${version}, got ${res.status}: ${res.stderr}`);
    assert.match(res.stdout, expectedPattern);
  }

  const staleScript = `$ErrorActionPreference = 'Stop'\n$version = '0.9.0'\n${snippet}\n${actionsTrailer}`;
  const staleRes = spawnSync(psExe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePowerShellCommand(staleScript)], {
    cwd: repoDir,
    encoding: 'utf8',
  });
  assert.notEqual(staleRes.status, 0, 'Expected non-zero exit when existing tag points to an older commit');
  assert.match(`${staleRes.stdout}\n${staleRes.stderr}`, /already exists locally at .* but HEAD is/);
});

test('pull_request path filters cover all root-level JavaScript modules', () => {
  assert.match(header, /^\s+- '\*\.js'$/m);
});

test('sync-version bash snippet matches release-metadata normalizeReleaseVersion rules', (t) => {
  const syncScript = extractStepRunBlock(jobs['sync-version'], 'Sync package versions with the requested release');
  const cutoff = syncScript.indexOf('\nPACKAGE_VERSION=');
  assert.ok(cutoff > 0, 'sync-version script must validate the input before reading package.json');
  const snippet = `${syncScript.slice(0, cutoff)}\nprintf '%s' "\${VERSION}"`;

  if (!bashForwardsEnv()) {
    t.skip('bash with INPUT_VERSION env forwarding is not available on this host');
    return;
  }

  for (const [input, expected] of DEFAULT_VALID_VERSIONS) {
    assert.equal(normalizeReleaseVersion(input), expected);
    const res = spawnSync('bash', ['-c', snippet], {
      env: buildBashEnv({ INPUT_VERSION: input }),
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `Expected '${input}' to succeed, got stderr: ${res.stderr}`);
    assert.equal(res.stdout, expected);
  }

  for (const invalidInput of DEFAULT_INVALID_VERSIONS) {
    assert.throws(() => normalizeReleaseVersion(invalidInput), /SemVer/);
    const res = spawnSync('bash', ['-c', snippet], {
      env: buildBashEnv({ INPUT_VERSION: invalidInput }),
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0, `Expected '${invalidInput}' to be rejected`);
  }
});
