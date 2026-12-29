const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  VALID_VERSION_INPUTS,
  INVALID_VERSION_INPUTS,
  loadWorkflow,
  extractStepRunBlock,
  buildBashEnv,
  bashForwardsEnv,
} = require('./helpers/workflowScripts');

const { header, jobs } = loadWorkflow('build-installer.yml');
const resolveScript = extractStepRunBlock(jobs['create-release-tag'], 'Resolve release tag');

test('build-installer.yml enforces least-privilege permissions, fixed concurrency, and job timeouts', () => {
  assert.match(header, /^permissions:\n {2}contents: read$/m);
  assert.doesNotMatch(header, /contents:\s*write/);
  assert.match(header, /^concurrency:\n {2}group: build-installers\n {2}cancel-in-progress: false$/m);

  const writers = Object.entries(jobs).filter(([, body]) => /contents:\s*write/.test(body)).map(([name]) => name);
  assert.deepEqual(writers, ['create-release-tag'], 'only create-release-tag may write contents to the source repo');

  assert.match(jobs['create-release-tag'], /timeout-minutes:\s*10/);
  assert.match(jobs['build-windows-installer'], /timeout-minutes:\s*35/);
  assert.match(jobs['build-macos-installer'], /timeout-minutes:\s*35/);
});

test('create-release-tag validates metadata on both triggers without npm ci, dereferences tags via FETCH_HEAD, and writes draft release notes', () => {
  const tagJob = jobs['create-release-tag'];
  assert.match(tagJob, /- name: Checkout repository\n {8}uses: actions\/checkout@v6\n {8}with:\n {10}fetch-depth: 0/);
  assert.equal(tagJob.includes('npm ci'), false, 'create-release-tag holds contents: write and must not run npm ci');
  assert.match(tagJob, /uses:\s*actions\/setup-node@v6[\s\S]*?node-version:\s*22/);
  assert.match(
    tagJob,
    /node scripts\/release-metadata\.js[\s\S]*?--tag-prefix go-v[\s\S]*?--version "\$\{RELEASE_TAG\}"[\s\S]*?--check-lockfile[\s\S]*?--write-notes "\$\{RUNNER_TEMP\}\/release-notes\.md"/,
  );

  const createTagScript = extractStepRunBlock(tagJob, 'Create and push tag');
  assert.match(createTagScript, /git fetch origin "refs\/tags\/\$\{TAG\}"/);
  assert.match(createTagScript, /git rev-parse "FETCH_HEAD\^\{commit\}"/);
  assert.match(createTagScript, /if \[ "\$\{REMOTE_COMMIT_SHA\}" != "\$\{HEAD_SHA\}" \]; then[\s\S]*?exit 1/);

  const draftScript = extractStepRunBlock(tagJob, 'Ensure draft GitHub Release exists');
  assert.match(tagJob, /REPO_NAME: \$\{\{ env\.RELEASE_REPO \}\}/);
  assert.match(tagJob, /GH_TOKEN: \$\{\{ secrets\.RELEASES_TOKEN \}\}/);
  assert.match(draftScript, /gh release create "\$TAG" --draft --repo "\$REPO" --title "\$TAG" --notes-file "\$\{RUNNER_TEMP\}\/release-notes\.md"/);

  for (const name of ['build-windows-installer', 'build-macos-installer']) {
    assert.equal(jobs[name].includes('gh release create'), false, `${name} must only upload to the draft release created upstream`);
    assert.equal(jobs[name].includes('contents: write'), false, `${name} uploads via RELEASES_TOKEN and must stay read-only`);
  }
});

test('Windows and macOS jobs check out the tag directly, run npm test before build, publish SHA256SUMS, and reuse macOS verification script', () => {
  for (const name of ['build-windows-installer', 'build-macos-installer']) {
    const job = jobs[name];
    assert.match(job, /ref: \$\{\{ needs\.create-release-tag\.outputs\.tag \}\}/);
    assert.match(job, /persist-credentials: false/);
    assert.equal(job.includes('git fetch origin'), false, `${name} must check out the tag directly instead of unauthenticated git fetch`);

    const install = job.indexOf('run: npm ci');
    const unit = job.indexOf('run: npm test');
    const build = job.indexOf('npx electron-builder');
    assert.ok(install >= 0 && unit > install && build > unit, `${name}: npm test must run between npm ci and electron-builder`);
  }

  const winJob = jobs['build-windows-installer'];
  assert.match(winJob, /node scripts\/release-metadata\.js --write-sha256 dist\/SHA256SUMS-windows\.txt @assets/);
  assert.match(winJob, /\$_\.Name -eq 'SHA256SUMS-windows\.txt'/);
  assert.match(winJob, /path: \|[\s\S]*?dist\/SHA256SUMS-windows\.txt/);

  const macJob = jobs['build-macos-installer'];
  assert.match(
    macJob,
    /run: node scripts\/verify-macos-executable\.js --app-name GoodOmensDeskPet\.app --legacy-name GoodOmensDeskPet/,
  );
  assert.match(macJob, /node scripts\/release-metadata\.js --write-sha256 dist\/SHA256SUMS-macos\.txt "\$\{assets\[@\]\}"/);
  const macUploadScript = extractStepRunBlock(macJob, 'Upload validated macOS release assets');
  const emptyCheckIdx = macUploadScript.indexOf('if [ "${#assets[@]}" -eq 0 ]; then');
  const shaAppendIdx = macUploadScript.indexOf('assets+=(dist/SHA256SUMS-macos.txt)');
  assert.ok(emptyCheckIdx >= 0 && shaAppendIdx > emptyCheckIdx, 'macOS asset empty check must run before appending SHA256SUMS-macos.txt');
  assert.match(macUploadScript, /if \[ ! -f dist\/SHA256SUMS-macos\.txt \]; then[\s\S]*?exit 1/);
  assert.match(macJob, /path: \|[\s\S]*?dist\/\*\.blockmap[\s\S]*?dist\/SHA256SUMS-macos\.txt/);
});

test('build installers parses the version input in exactly one step and shares the tag as a job output', () => {
  const parsers = Object.entries(jobs).filter(([, body]) => body.includes('inputs.version')).map(([name]) => name);
  assert.deepEqual(parsers, ['create-release-tag']);
  assert.equal(jobs['create-release-tag'].split('inputs.version').length - 1, 1, 'only the resolve step may read inputs.version');
  assert.match(jobs['create-release-tag'], /outputs:\n {6}tag: \$\{\{ steps\.resolve-tag\.outputs\.tag \}\}/);
  // tag 推送时也要运行 create-release-tag，否则构建 job 拿不到解析后的 tag
  assert.doesNotMatch(jobs['create-release-tag'], /^ {4}if:/m);
  for (const name of ['build-windows-installer', 'build-macos-installer']) {
    assert.match(jobs[name], /needs: create-release-tag/);
    assert.match(jobs[name], /if: needs\.create-release-tag\.result == 'success'/);
    assert.match(jobs[name], /RELEASE_TAG: \$\{\{ needs\.create-release-tag\.outputs\.tag \}\}/, `${name} must use the resolved tag`);
  }
});

test('on Windows the bash env forwards GITHUB_OUTPUT to WSL as a translated path', (t) => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  const originalWslEnv = process.env.WSLENV;
  t.after(() => {
    Object.defineProperty(process, 'platform', platform);
    if (originalWslEnv === undefined) delete process.env.WSLENV;
    else process.env.WSLENV = originalWslEnv;
  });
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  delete process.env.WSLENV;

  const env = buildBashEnv({ INPUT_VERSION: '1.0.0', GITHUB_OUTPUT: 'C:\\Temp\\github_output' }, ['GITHUB_OUTPUT']);
  assert.equal(env.WSLENV, 'INPUT_VERSION/u:GITHUB_OUTPUT/up');

  process.env.WSLENV = 'EXISTING/u';
  assert.equal(buildBashEnv({ REF_NAME: 'go-v1.0.0' }).WSLENV, 'EXISTING/u:REF_NAME/u');
});

function runResolve(t, vars) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-installer-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outputFile = path.join(dir, 'github_output');
  fs.writeFileSync(outputFile, '');
  const res = spawnSync('bash', ['-c', resolveScript], {
    env: buildBashEnv({ ...vars, GITHUB_OUTPUT: outputFile }, ['GITHUB_OUTPUT']),
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, output: fs.readFileSync(outputFile, 'utf8') };
}

test('Resolve release tag accepts the same manual inputs as Release Preflight', (t) => {
  if (!bashForwardsEnv()) {
    t.skip('bash with env forwarding is not available on this host');
    return;
  }

  // 手动触发时 github.ref_name 是分支名，不能被当作版本回退
  const REF_NAME = 'cp/crowley-aziraphale';
  for (const [input, expected] of VALID_VERSION_INPUTS) {
    const res = runResolve(t, { EVENT_NAME: 'workflow_dispatch', INPUT_VERSION: input, REF_NAME });
    assert.equal(res.status, 0, `Expected '${input}' to succeed, got stderr: ${res.stderr}`);
    assert.equal(res.output, `tag=go-v${expected}\n`);
  }

  for (const invalidInput of INVALID_VERSION_INPUTS) {
    const res = runResolve(t, { EVENT_NAME: 'workflow_dispatch', INPUT_VERSION: invalidInput, REF_NAME });
    assert.notEqual(res.status, 0, `Expected '${invalidInput}' to be rejected`);
    assert.equal(res.output, '', `Rejected '${invalidInput}' must not write a tag output`);
  }
});

test('Resolve release tag rejects an empty manual input even when run on a go-v tag ref', (t) => {
  if (!bashForwardsEnv()) {
    t.skip('bash with env forwarding is not available on this host');
    return;
  }

  // gh workflow run --ref go-v1.2.3 -f version= 时 ref_name 恰好是合法 tag，也不能被当作输入版本
  for (const refName of ['cp/crowley-aziraphale', 'go-v1.2.3']) {
    const res = runResolve(t, { EVENT_NAME: 'workflow_dispatch', INPUT_VERSION: '', REF_NAME: refName });
    assert.notEqual(res.status, 0, `Expected empty input on '${refName}' to be rejected`);
    assert.equal(res.output, '');
    assert.match(res.stdout, /got ''\./, 'the error must report the empty input, not the ref name');
  }
});

test('Resolve release tag uses the pushed go-v tag on a tag push', (t) => {
  if (!bashForwardsEnv()) {
    t.skip('bash with env forwarding is not available on this host');
    return;
  }

  const pushed = runResolve(t, { EVENT_NAME: 'push', INPUT_VERSION: '', REF_NAME: 'go-v1.2.3' });
  assert.equal(pushed.status, 0, pushed.stderr);
  assert.equal(pushed.output, 'tag=go-v1.2.3\n');

  for (const refName of ['go-v1.2.3-rc.1', 'go-vfoo']) {
    const res = runResolve(t, { EVENT_NAME: 'push', INPUT_VERSION: '', REF_NAME: refName });
    assert.notEqual(res.status, 0, `Expected pushed tag '${refName}' to be rejected`);
    assert.equal(res.output, '');
  }
});
