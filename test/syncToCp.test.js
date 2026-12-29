const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  createSanitizedChildEnv,
  runGit,
  filterDiffByFilePredicate,
  parseAddedChangelogSections,
  mergeChangelogEntries,
  classifyCommitHeuristic,
  evaluateCommitWithAi,
  extractPackageIdentity,
  applyPackageIdentity,
  applyPackageLockIdentity,
  formatSyncSummaryMarkdown,
  resolveCommitsToEvaluate,
  resolveSyncCliOptions,
  syncCommitsToCp,
  MAIN_ONLY_SYNC_INFRA_FILES,
  MAIN_ONLY_WORKING_DOC_FILES,
} = require('../scripts/sync-to-cp.js');

const repoRoot = path.resolve(__dirname, '..');

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Author',
      GIT_AUTHOR_EMAIL: 'author@example.com',
      GIT_COMMITTER_NAME: 'Test Committer',
      GIT_COMMITTER_EMAIL: 'committer@example.com',
    },
  }).trim();
}

function commitEmptyBatch(cwd, count, messageFn) {
  const branch = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const headSha = git(cwd, ['rev-parse', 'HEAD']);
  const treeSha = git(cwd, ['rev-parse', 'HEAD^{tree}']);
  const stream = [];
  for (let i = 0; i < count; i += 1) {
    const msg = `${messageFn(i)}\n`;
    stream.push(
      `commit refs/heads/${branch}`,
      `mark :${i + 1}`,
      `author Test Author <author@example.com> ${1700000000 + i} +0000`,
      `committer Test Committer <committer@example.com> ${1700000000 + i} +0000`,
      `data ${Buffer.byteLength(msg)}`,
      msg,
      i === 0 ? `from ${headSha}` : `from :${i}`,
      `M 040000 ${treeSha} ""`,
      ''
    );
  }
  execFileSync('git', ['fast-import', '--quiet'], {
    cwd,
    input: stream.join('\n'),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

test('authenticated git keeps credentials out of command failures', () => {
    const token = 'fake-test-token';
    const encoded = Buffer.from(`x-access-token:${token}`).toString('base64');
    const env = { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'test.existing', GIT_CONFIG_VALUE_0: 'preserved' };
    assert.equal(runGit(['config', '--get', 'test.existing'], { cwd: repoRoot, env, authToken: token }), 'preserved');
    assert.equal(runGit(['config', '--get', 'http.https://github.com/.extraheader'], { cwd: repoRoot, env, authToken: token }), `AUTHORIZATION: basic ${encoded}`);
    assert.throws(() => runGit(['--invalid-option'], { cwd: repoRoot, env, authToken: token }), (error) => {
      assert.doesNotMatch(String(error), new RegExp(`${token}|${encoded}`));
      if (error.cmd) assert.doesNotMatch(error.cmd, new RegExp(`${token}|${encoded}`));
      return true;
    });
});

test('syncs the resolved merge result relative to the main branch', async () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-cp-merge-'));
  const repo = path.join(tmpBase, 'local');
  try {
    git(tmpBase, ['init', '--bare', path.join(tmpBase, 'remote.git')]);
    git(tmpBase, ['init', repo]);
    git(repo, ['remote', 'add', 'origin', path.join(tmpBase, 'remote.git')]);
    fs.writeFileSync(path.join(repo, 'shared.js'), 'base\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'base']);
    git(repo, ['branch', '-M', 'main']);
    git(repo, ['checkout', '-b', 'feature']);
    fs.writeFileSync(path.join(repo, 'shared.js'), 'feature\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'feature change']);
    git(repo, ['checkout', 'main']);
    fs.writeFileSync(path.join(repo, 'shared.js'), 'main\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'main change']);
    const before = git(repo, ['rev-parse', 'HEAD']);
    git(repo, ['push', 'origin', 'main:cp/crowley-aziraphale']);
    assert.throws(() => git(repo, ['merge', '--no-ff', 'feature', '-m', 'merge feature']));
    fs.writeFileSync(path.join(repo, 'shared.js'), 'resolved merge\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'merge feature']);
    const merge = git(repo, ['rev-parse', 'HEAD']);
    git(repo, ['fetch', 'origin']);

    assert.deepEqual(resolveCommitsToEvaluate({ cwd: repo, targetRef: 'origin/cp/crowley-aziraphale', beforeSha: before, afterSha: merge }), [merge]);
    const result = await syncCommitsToCp({
      repoRoot: repo, beforeSha: before, afterSha: merge, dryRun: false,
      installRunner: () => {}, testRunner: () => {},
    });
    assert.equal(result.syncedCount, 1);
    git(repo, ['fetch', 'origin']);
    assert.equal(git(repo, ['show', 'origin/cp/crowley-aziraphale:shared.js']), 'resolved merge');

    git(repo, ['checkout', '-b', 'private-feature']);
    fs.writeFileSync(path.join(repo, 'private.js'), 'private\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'private feature [skip-cp]']);
    git(repo, ['checkout', 'main']);
    git(repo, ['merge', '--no-ff', 'private-feature', '-m', 'merge private feature']);
    const privateMerge = git(repo, ['rev-parse', 'HEAD']);
    const skipped = await syncCommitsToCp({
      repoRoot: repo, beforeSha: merge, afterSha: privateMerge, dryRun: false,
      installRunner: () => {}, testRunner: () => {},
    });
    assert.equal(skipped.syncedCount, 0);
    assert.match(skipped.results[0].verdict, /explicit-skip/);
    assert.throws(() => git(repo, ['show', 'origin/cp/crowley-aziraphale:private.js']));
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('dry run classifies renames, merges, and already-synced commits from batched metadata', async () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-cp-metadata-'));
  const repo = path.join(tmpBase, 'local');
  try {
    git(tmpBase, ['init', '--bare', path.join(tmpBase, 'remote.git')]);
    git(tmpBase, ['init', repo]);
    git(repo, ['remote', 'add', 'origin', path.join(tmpBase, 'remote.git')]);
    fs.mkdirSync(path.join(repo, 'src', 'data'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'src', 'assets', 'skin'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'src', 'data', 'dialogues.js'), 'module.exports = ["line one", "line two"];\n');
    fs.writeFileSync(path.join(repo, 'src', 'assets', 'skin', 'walk_left.webp'), 'base sprite\n');
    fs.writeFileSync(path.join(repo, 'shared.js'), 'base\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'base']);
    git(repo, ['branch', '-M', 'main']);
    git(repo, ['push', 'origin', 'main:cp/crowley-aziraphale']);

    // A rename keeps the CP-exclusive source path in the file list
    git(repo, ['mv', 'src/data/dialogues.js', 'src/data/lines.js']);
    git(repo, ['commit', '-m', 'refactor: move dialogue data']);
    const renameSha = git(repo, ['rev-parse', 'HEAD']);

    // A merge is judged by what it brings into main, not by main-side changes since the fork
    git(repo, ['checkout', '-b', 'feature']);
    fs.writeFileSync(path.join(repo, 'feature.js'), 'feature\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'feat: add feature module']);
    git(repo, ['checkout', 'main']);
    fs.writeFileSync(path.join(repo, 'src', 'assets', 'skin', 'walk_left.webp'), 'main sprite\n');
    git(repo, ['commit', '-am', 'art: redraw sprite']);
    git(repo, ['merge', '--no-ff', 'feature', '-m', 'merge feature']);
    const mergeSha = git(repo, ['rev-parse', 'HEAD']);

    // Only the cherry-pick marker counts as already synced; a repeated subject does not
    fs.writeFileSync(path.join(repo, 'shared.js'), 'first fix\n');
    git(repo, ['commit', '-am', 'fix: common typo']);
    const syncedSha = git(repo, ['rev-parse', 'HEAD']);
    fs.writeFileSync(path.join(repo, 'shared.js'), 'second fix\n');
    git(repo, ['commit', '-am', 'fix: common typo']);
    const repeatedSubjectSha = git(repo, ['rev-parse', 'HEAD']);

    git(repo, ['fetch', 'origin']);
    git(repo, ['checkout', '-b', 'cp-local', 'origin/cp/crowley-aziraphale']);
    fs.writeFileSync(path.join(repo, 'shared.js'), 'first fix\n');
    git(repo, ['commit', '-am', `fix: common typo\n\n(cherry picked from commit ${syncedSha})`]);
    git(repo, ['push', 'origin', 'cp-local:cp/crowley-aziraphale']);
    git(repo, ['checkout', 'main']);

    const { results } = await syncCommitsToCp({
      repoRoot: repo,
      manualCommitsArg: [renameSha, mergeSha, syncedSha, repeatedSubjectSha].join(','),
      dryRun: true,
      env: {},
    });
    const bySha = new Map(results.map((result) => [result.sha, result]));

    assert.match(bySha.get(renameSha).verdict, /cp-exclusive-files/);
    assert.match(bySha.get(renameSha).reason, /src\/data\/dialogues\.js/);
    assert.equal(bySha.get(mergeSha).status, '🔍 Dry-Run 通过');
    assert.equal(bySha.get(syncedSha).verdict, '已存在');
    assert.equal(bySha.get(repeatedSubjectSha).status, '🔍 Dry-Run 通过');
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('Sync Main to Good Omens workflow and script suite', async (t) => {
  await t.test('.github/workflows/sync-to-cp.yml exists and is properly configured', () => {
    const workflowPath = path.join(repoRoot, '.github', 'workflows', 'sync-to-cp.yml');
    assert.ok(fs.existsSync(workflowPath), '.github/workflows/sync-to-cp.yml must exist');

    const content = fs.readFileSync(workflowPath, 'utf8');
    assert.match(content, /on:\s*[\r\n]+\s*push:\s*[\r\n]+\s*branches:\s*[\r\n]+\s*-\s*main/, 'Must trigger on push to main');
    assert.match(content, /workflow_dispatch:/, 'Must support manual workflow_dispatch');
    assert.match(content, /permissions:\s*[\r\n]+\s*contents:\s*write\s*[\r\n]+\s*models:\s*read/, 'Must declare contents: write and models: read permissions for GitHub Models');
    assert.match(content, /concurrency:\s*[\r\n]+\s*group:\s*sync-to-cp-crowley-aziraphale/, 'Must serialize runs with concurrency group');
    assert.match(content, /timeout-minutes:\s*\d+/, 'Must configure job timeout-minutes');
    assert.match(content, /TARGET_BRANCH:\s*cp\/crowley-aziraphale/, 'Must target cp/crowley-aziraphale');
    assert.match(content, /SYNC_PUSH:\s*\$\{\{\s*!inputs\.dry_run\s*\}\}/, 'Must explicitly enable SYNC_PUSH in CI when not dry_run');
    assert.match(content, /GITHUB_TOKEN:\s*\$\{\{\s*secrets\.GITHUB_TOKEN\s*\}\}/, 'Must pass ephemeral GITHUB_TOKEN for GitHub Models');
    assert.match(content, /persist-credentials:\s*false/, 'Must not persist checkout credentials where npm scripts can read them');
    assert.match(content, /node\s+scripts\/sync-to-cp\.js/, 'Must invoke scripts/sync-to-cp.js');
  });

  await t.test('parseAddedChangelogSections extracts bullets even when ## [Unreleased] exceeds 100 lines', () => {
    const fillerLines = Array.from(
      { length: 110 },
      (_, idx) => ` - Existing feature line ${idx + 1}`
    );
    const longDiff = [
      'diff --git a/CHANGELOG.md b/CHANGELOG.md',
      '--- a/CHANGELOG.md',
      '+++ b/CHANGELOG.md',
      '@@ -1,130 +1,135 @@',
      ' # Changelog',
      ' ',
      ' ## [Unreleased]',
      ' ',
      ' ### Added',
      ...fillerLines,
      '+- **新增自动同步流水线 (`CP Auto-Sync Workflow`)**：支持从 main 自动同步通用提交。',
      ' ',
      ' ### Fixed',
      ' - Existing fix B',
      '+- 修复子窗口置顶闪烁问题：',
      '+  - 补充 `skipTransformProcessType: true`',
      '+  - 增加回归测试',
      ' ',
      ' ## [0.11.2] - 2026-10-23',
      ' ### Fixed',
      '+- Old release line that should not be treated as Unreleased',
    ].join('\n');

    const parsed = parseAddedChangelogSections(longDiff);
    assert.deepEqual(Object.keys(parsed), ['Added', 'Fixed']);
    assert.equal(parsed.Added.length, 1);
    assert.match(parsed.Added[0], /CP Auto-Sync Workflow/);
    assert.equal(parsed.Fixed.length, 1);
    assert.match(parsed.Fixed[0], /skipTransformProcessType: true/);
  });

  await t.test('mergeChangelogEntries merges into existing sections without duplicating headings', () => {
    const targetChangelog = [
      '# Changelog',
      '',
      '## [Unreleased]',
      '',
      '### Added',
      '- **好兆头经典夜莺羁绊台词接入**：新增夜莺对白。',
      '',
      '### Fixed',
      '- 修复旧书店番茄钟动画。',
      '',
      '## [go-v1.0.0] - 2026-11-04',
      '',
      '### Added',
      '- 初始发布。',
    ].join('\n');

    const addedSections = {
      Fixed: ['- **子窗口置顶守卫协同**：修复 `keepPetWindowOnTop()` 覆盖问题。'],
      Security: ['- 升级 `undici` 至 7.30.2 修复上游安全通告。'],
    };

    const result = mergeChangelogEntries(targetChangelog, addedSections);
    assert.equal(result.modified, true);

    const fixedHeadings = result.content
      .split('\n')
      .filter((line) => line.trim() === '### Fixed');
    assert.equal(fixedHeadings.length, 1, 'Must never create duplicate ### Fixed headings');

    assert.match(result.content, /好兆头经典夜莺羁绊台词接入/);
    assert.match(result.content, /子窗口置顶守卫协同/);
    assert.match(result.content, /### Security[\r\n]+- 升级 `undici` 至 7\.30\.2/);

    const secondRun = mergeChangelogEntries(result.content, addedSections);
    assert.equal(secondRun.modified, false);
  });

  await t.test('classifyCommitHeuristic distinguishes universal fixes, future skins, and workflow self-commit', () => {
    const universalFix = classifyCommitHeuristic({
      subject: 'fix: coordinate sub-window z-order with keepPetWindowOnTop and prevent unpin flicker',
      body: '',
      files: ['src/main/windows/PetWindow.js', 'test/subWindowActivation.test.js', 'CHANGELOG.md'],
      codeDiff: '+  windowManager.getStatusWindow()?.moveTop();\n',
    });
    assert.equal(universalFix.applicable, true);
    assert.equal(universalFix.needsAiReview, false);

    // Regression for Issue 1: Workflow's own commit touches package.json (sensitive file) AND test/syncToCp.test.js
    // containing QiJiu branding fixtures (`com.deskpet.yueqi-shenjiu`, `七九爱宠`). Must NOT be false-positived!
    const multiFileSelfDiff = [
      'diff --git a/package.json b/package.json',
      '--- a/package.json',
      '+++ b/package.json',
      '@@ -18,3 +18,4 @@',
      '     "verify:signatures": "powershell -File scripts/verify-signatures.ps1",',
      '+    "sync:cp": "node scripts/sync-to-cp.js"',
      'diff --git a/test/syncToCp.test.js b/test/syncToCp.test.js',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/test/syncToCp.test.js',
      '@@ -0,0 +1,5 @@',
      '+const sample = {',
      '+  appId: "com.deskpet.yueqi-shenjiu",',
      '+  productName: "七九爱宠",',
      '+  description: "岳清源 & 沈清秋 桌面爱宠",',
      '+};',
    ].join('\n');

    const workflowSelfCommit = classifyCommitHeuristic({
      subject: 'feat(ci): add main-to-cp auto-sync workflow and script',
      body: '',
      files: [
        'scripts/sync-to-cp.js',
        'test/syncToCp.test.js',
        'package.json',
        'docs/git-workflow.md',
        'docs/structure.md',
        'CHANGELOG.md',
      ],
      codeDiff: multiFileSelfDiff,
    });
    assert.equal(
      workflowSelfCommit.applicable,
      true,
      'Workflow self-commit with package.json + test fixtures must be classified as applicable'
    );

    const explicitSkip = classifyCommitHeuristic({
      subject: 'docs: update qijiu release notes [skip-cp]',
      body: '',
      files: ['README.md', 'CHANGELOG.md'],
      codeDiff: '+some note',
    });
    assert.equal(explicitSkip.applicable, false);
    assert.equal(explicitSkip.category, 'explicit-skip');

    // Wildcard skin folder detection: both existing and any future skin directory under src/assets/<skinId>/
    const futureSkinAsset = classifyCommitHeuristic({
      subject: 'feat(skin): add new wedding_au skin sprites',
      body: '',
      files: ['src/assets/wedding_au/kiss.webp', 'CHANGELOG.md'],
      codeDiff: '',
    });
    assert.equal(futureSkinAsset.applicable, false);
    assert.equal(futureSkinAsset.category, 'cp-exclusive-files');

    // Shared font assets under src/assets/fonts/ should not be blocked as a skin directory
    const fontAsset = classifyCommitHeuristic({
      subject: 'feat(font): add shared subset font',
      body: '',
      files: ['src/assets/fonts/SharedFont.woff2', 'CHANGELOG.md'],
      codeDiff: '',
    });
    assert.equal(fontAsset.applicable, true);

    const cpBrandingInI18n = classifyCommitHeuristic({
      subject: 'feat(i18n): update tray title for QiJiu',
      body: '',
      files: ['src/data/i18n.js', 'CHANGELOG.md'],
      sensitiveDiff: '+  trayTitle: "七九爱宠 - 苍穹静修"',
    });
    assert.equal(cpBrandingInI18n.applicable, false);
    assert.equal(cpBrandingInI18n.category, 'cp-branding-diff');
    assert.equal(cpBrandingInI18n.needsAiReview, false);

    const workflowChange = classifyCommitHeuristic({
      subject: 'ci: bump actions',
      files: ['.github/workflows/release.yml'],
    });
    assert.equal(workflowChange.applicable, false);
    assert.equal(workflowChange.category, 'workflow-files');

    const syncInfraOnly = classifyCommitHeuristic({
      subject: 'fix: improve CP branch auto-sync script',
      files: ['scripts/sync-to-cp.js', 'test/syncToCp.test.js', 'CHANGELOG.md'],
    });
    assert.equal(syncInfraOnly.applicable, false);
    assert.equal(syncInfraOnly.category, 'sync-infrastructure');

    const syncWorkflowOnly = classifyCommitHeuristic({
      subject: 'ci: update sync workflow trigger',
      files: ['.github/workflows/sync-to-cp.yml', 'docs/decisions/ADR-049-main-to-cp-auto-sync.md'],
    });
    assert.equal(syncWorkflowOnly.applicable, false);
    assert.equal(syncWorkflowOnly.category, 'sync-infrastructure');

    const workingDocOnly = classifyCommitHeuristic({
      subject: 'docs: record remediation status',
      files: ['docs/plan/audit-verification-remediation-plan.md', 'CHANGELOG.md'],
    });
    assert.equal(workingDocOnly.applicable, false);
    assert.equal(workingDocOnly.category, 'sync-infrastructure');

    const archivedWorkingDocOnly = classifyCommitHeuristic({
      subject: 'docs: update archived remediation plan',
      files: ['docs/archive/audit-verification-remediation-plan.md', 'CHANGELOG.md'],
    });
    assert.equal(archivedWorkingDocOnly.applicable, false);
    assert.equal(archivedWorkingDocOnly.category, 'sync-infrastructure');

    assert.equal(
      MAIN_ONLY_WORKING_DOC_FILES.has('docs/plan/code-review-remediation-2026-12-plan.md'),
      true
    );
    assert.equal(
      MAIN_ONLY_WORKING_DOC_FILES.has('docs/archive/code-review-remediation-2026-12-plan.md'),
      true
    );
    const codeReviewPlanOnly = classifyCommitHeuristic({
      subject: 'docs: update remediation plan',
      body: '',
      files: ['docs/archive/code-review-remediation-2026-12-plan.md', 'CHANGELOG.md'],
    });
    assert.equal(codeReviewPlanOnly.applicable, false);
    assert.equal(codeReviewPlanOnly.category, 'sync-infrastructure');

    assert.equal(
      MAIN_ONLY_WORKING_DOC_FILES.has('docs/archive/internal-module-boundaries-plan.md'),
      true
    );
    const boundariesPlanOnly = classifyCommitHeuristic({
      subject: 'docs: update internal module boundaries plan',
      body: '',
      files: ['docs/archive/internal-module-boundaries-plan.md', 'CHANGELOG.md'],
    });
    assert.equal(boundariesPlanOnly.applicable, false);
    assert.equal(boundariesPlanOnly.category, 'sync-infrastructure');

    assert.equal(
      MAIN_ONLY_WORKING_DOC_FILES.has('docs/plan/code-review-remediation-2026-12-24-plan.md'),
      true
    );
    const review20261224PlanOnly = classifyCommitHeuristic({
      subject: 'docs: update 2026-12-24 remediation plan',
      body: '',
      files: ['docs/plan/code-review-remediation-2026-12-24-plan.md', 'CHANGELOG.md'],
    });
    assert.equal(review20261224PlanOnly.applicable, false);
    assert.equal(review20261224PlanOnly.category, 'sync-infrastructure');

    assert.equal(
      MAIN_ONLY_WORKING_DOC_FILES.has('docs/plan/ci-cd-improvement-fix-plan.md'),
      true
    );
    assert.equal(
      MAIN_ONLY_WORKING_DOC_FILES.has('docs/archive/ci-cd-improvement-fix-plan.md'),
      true
    );
    const ciCdPlanOnly = classifyCommitHeuristic({
      subject: 'docs: update CI/CD improvement fix plan',
      body: '',
      files: ['docs/plan/ci-cd-improvement-fix-plan.md', 'CHANGELOG.md'],
    });
    assert.equal(ciCdPlanOnly.applicable, false);
    assert.equal(ciCdPlanOnly.category, 'sync-infrastructure');
    const ciCdArchiveOnly = classifyCommitHeuristic({
      subject: 'docs: archive CI/CD improvement fix plan',
      body: '',
      files: ['docs/archive/ci-cd-improvement-fix-plan.md', 'CHANGELOG.md'],
    });
    assert.equal(ciCdArchiveOnly.applicable, false);
    assert.equal(ciCdArchiveOnly.category, 'sync-infrastructure');
  });

  await t.test('createSanitizedChildEnv strips sensitive tokens from child process environments', () => {
    const dirtyEnv = {
      PATH: '/usr/bin',
      NODE_ENV: 'test',
      GITHUB_TOKEN: 'ghs_secret_ephemeral_token',
      GH_TOKEN: 'ghp_secret',
    };
    const sanitized = createSanitizedChildEnv(dirtyEnv);
    assert.equal(sanitized.PATH, '/usr/bin');
    assert.equal(sanitized.GITHUB_TOKEN, undefined);
    assert.equal(sanitized.GH_TOKEN, undefined);
  });

  await t.test('evaluateCommitWithAi supports GitHub Models via GITHUB_TOKEN only', async () => {
    const noKeyResult = await evaluateCommitWithAi({
      subject: 'fix: window bounds',
      files: ['src/main/DisplayService.js'],
      env: {},
    });
    assert.equal(noKeyResult.evaluated, false);

    let ghUrl = '';
    let ghHeaders = {};
    let ghBody = null;
    const githubModelsResult = await evaluateCommitWithAi({
      subject: 'fix(ui): dialog bubble top flip',
      files: ['src/ui/DialogBubble.js'],
      codeDiff: '+ if (pet.y < 65) flip = true;',
      env: { GITHUB_TOKEN: 'ghs_ephemeral_token' },
      fetchImpl: async (url, opts) => {
        ghUrl = url;
        ghHeaders = opts.headers;
        ghBody = JSON.parse(opts.body);
        return {
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    applicable: true,
                    reason: '通用气泡翻转修复\n第二行也会被合成为单行',
                  }),
                },
              },
            ],
          }),
        };
      },
    });
    assert.equal(githubModelsResult.evaluated, true);
    assert.equal(githubModelsResult.applicable, true);
    assert.equal(githubModelsResult.model, 'openai/gpt-4o-mini');
    assert.equal(ghUrl, 'https://models.github.ai/inference/chat/completions');
    assert.equal(ghHeaders.Authorization, 'Bearer ghs_ephemeral_token');
    assert.match(ghBody.messages[1].content, /<untrusted_commit_data>/, 'Must wrap untrusted commit content in isolation tags');
    assert.doesNotMatch(githubModelsResult.reason, /\n/, 'Must sanitize newlines in AI reason');
  });

  await t.test('package.json and package-lock.json identity helpers preserve Good Omens metadata', () => {
    const cpPkgSample = JSON.stringify(
      {
        name: 'good-omens-desktop-pet',
        version: '1.0.0',
        description: 'Good Omens Desktop Pet',
        dependencies: { 'electron-store': '^12.0.0' },
        build: {
          appId: 'com.deskpet.good-omens',
          productName: 'GoodOmensDeskPet',
          artifactName: 'good-omens-pet-setup-${version}.${ext}',
          mac: { artifactName: 'good-omens-pet-setup-${version}-${arch}.${ext}' },
          nsis: { shortcutName: '好兆头桌宠', uninstallDisplayName: '好兆头桌宠' },
          publish: [{ provider: 'github', owner: 'HuihuiDreams', repo: 'good-omens-desktop-pet' }],
        },
      },
      null,
      2
    );

    const mainUpdatedPkgSample = JSON.stringify(
      {
        name: 'desktop-pet',
        version: '0.11.2',
        description: '岳清源 & 沈清秋 桌面爱宠',
        dependencies: { 'electron-store': '^12.0.1' },
        build: {
          appId: 'com.deskpet.yueqi-shenjiu',
          productName: '七九爱宠',
          artifactName: 'desktop-pet-setup-${version}.${ext}',
          mac: { artifactName: 'desktop-pet-setup-${version}-${arch}.${ext}' },
          nsis: { shortcutName: '七九爱宠', uninstallDisplayName: '七九爱宠' },
          publish: [{ provider: 'github', owner: 'HuihuiDreams', repo: 'qijiu-desktop-pet' }],
        },
      },
      null,
      2
    );

    const cpIdentity = extractPackageIdentity(cpPkgSample);
    const restoredPkg = JSON.parse(applyPackageIdentity(mainUpdatedPkgSample, cpIdentity));

    assert.equal(restoredPkg.name, 'good-omens-desktop-pet');
    assert.equal(restoredPkg.version, '1.0.0');
    assert.equal(restoredPkg.dependencies['electron-store'], '^12.0.1');
    assert.equal(restoredPkg.build.appId, 'com.deskpet.good-omens');
    assert.equal(restoredPkg.build.productName, 'GoodOmensDeskPet');
    assert.equal(restoredPkg.build.publish[0].repo, 'good-omens-desktop-pet');

    const lockSample = JSON.stringify(
      {
        name: 'desktop-pet',
        version: '0.11.2',
        lockfileVersion: 3,
        packages: {
          '': {
            name: 'desktop-pet',
            version: '0.11.2',
          },
        },
      },
      null,
      2
    );
    const restoredLock = JSON.parse(applyPackageLockIdentity(lockSample, cpIdentity));
    assert.equal(restoredLock.name, 'good-omens-desktop-pet');
    assert.equal(restoredLock.version, '1.0.0');
    assert.equal(restoredLock.packages[''].name, 'good-omens-desktop-pet');
    assert.equal(restoredLock.packages[''].version, '1.0.0');
  });

  await t.test('git orchestration integration: CHANGELOG conflict merge, code conflict rollback, dep identity preservation, and missed-run recovery', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-to-cp-integ-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const localRepo = path.join(tmpBase, 'local');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', localRepo]);
      git(localRepo, ['remote', 'add', 'origin', bareRemote]);

      // Base commit shared by main and cp/crowley-aziraphale
      fs.mkdirSync(path.join(localRepo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(localRepo, 'src', 'app.js'), 'const a = 1;\nconst b = 2;\n');
      fs.writeFileSync(
        path.join(localRepo, 'package.json'),
        `${JSON.stringify(
          {
            name: 'desktop-pet',
            version: '0.11.2',
            description: 'QiJiu Pet',
            dependencies: { 'electron-log': '^5.4.3' },
            build: {
              appId: 'com.deskpet.yueqi-shenjiu',
              productName: '七九爱宠',
              artifactName: 'desktop-pet-${version}.${ext}',
            },
          },
          null,
          2
        )}\n`
      );
      fs.writeFileSync(
        path.join(localRepo, 'package-lock.json'),
        `${JSON.stringify(
          {
            name: 'desktop-pet',
            version: '0.11.2',
            lockfileVersion: 3,
            packages: {
              '': {
                name: 'desktop-pet',
                version: '0.11.2',
                dependencies: { 'electron-log': '^5.4.3' },
              },
            },
          },
          null,
          2
        )}\n`
      );
      fs.writeFileSync(
        path.join(localRepo, 'CHANGELOG.md'),
        [
          '# Changelog',
          '',
          '## [Unreleased]',
          '',
          '### Fixed',
          '- Base fix.',
          '',
          '## [0.11.2] - 2026-10-23',
          '### Added',
          '- Old release.',
          '',
        ].join('\n')
      );
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'chore: initial base']);
      git(localRepo, ['branch', '-M', 'main']);
      git(localRepo, ['push', '-u', 'origin', 'main']);

      // Create cp/crowley-aziraphale with diverged CHANGELOG.md, package identity, and line 1 of src/app.js
      git(localRepo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      fs.writeFileSync(path.join(localRepo, 'src', 'app.js'), 'const a = 999; // CP custom line 1\nconst b = 2;\n');
      fs.writeFileSync(
        path.join(localRepo, 'package.json'),
        `${JSON.stringify(
          {
            name: 'good-omens-desktop-pet',
            version: '1.0.0',
            description: 'Good Omens Pet',
            dependencies: { 'electron-log': '^5.4.3' },
            build: {
              appId: 'com.deskpet.good-omens',
              productName: 'GoodOmensDeskPet',
              artifactName: 'good-omens-${version}.${ext}',
            },
          },
          null,
          2
        )}\n`
      );
      fs.writeFileSync(
        path.join(localRepo, 'package-lock.json'),
        `${JSON.stringify(
          {
            name: 'good-omens-desktop-pet',
            version: '1.0.0',
            lockfileVersion: 3,
            packages: {
              '': {
                name: 'good-omens-desktop-pet',
                version: '1.0.0',
                dependencies: { 'electron-log': '^5.4.3' },
              },
            },
          },
          null,
          2
        )}\n`
      );
      fs.writeFileSync(
        path.join(localRepo, 'CHANGELOG.md'),
        [
          '# Changelog',
          '',
          '## [Unreleased]',
          '',
          '### Fixed',
          '- Good Omens exclusive feather fix.',
          '',
          '## [go-v1.0.0] - 2026-11-04',
          '### Added',
          '- Good Omens launch.',
          '',
        ].join('\n')
      );
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'feat: good omens baseline']);
      git(localRepo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);

      // Switch back to main and create 4 commits:
      // Commit 1: Universal feature adding src/feature.js + CHANGELOG entry (already synced to anchor findLastSyncedMainCommit)
      git(localRepo, ['checkout', 'main']);
      fs.writeFileSync(path.join(localRepo, 'src', 'feature.js'), 'module.exports = "v1";\n');
      fs.writeFileSync(
        path.join(localRepo, 'CHANGELOG.md'),
        [
          '# Changelog',
          '',
          '## [Unreleased]',
          '',
          '### Fixed',
          '- Base fix.',
          '- Synced anchor fix.',
          '',
          '## [0.11.2] - 2026-10-23',
          '### Added',
          '- Old release.',
          '',
        ].join('\n')
      );
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'fix: anchor commit']);
      const anchorSha = git(localRepo, ['rev-parse', 'HEAD']);

      // Sync Commit 1 first so cp/crowley-aziraphale has a `(cherry picked from commit <anchorSha>)` marker
      const sourceModules = path.join(localRepo, 'node_modules');
      fs.mkdirSync(sourceModules);
      fs.writeFileSync(path.join(sourceModules, 'identity'), 'main');
      let installedFromTarget = false;
      const firstSync = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: anchorSha,
        dryRun: false,
        testRunner: (cwd) => {
          assert.equal(fs.readFileSync(path.join(cwd, 'node_modules', 'identity'), 'utf8'), 'good-omens-desktop-pet');
        },
        installRunner: (cwd) => {
          installedFromTarget = true;
          assert.equal(fs.existsSync(path.join(cwd, 'node_modules')), false);
          const name = JSON.parse(fs.readFileSync(path.join(cwd, 'package-lock.json'), 'utf8')).name;
          fs.mkdirSync(path.join(cwd, 'node_modules'));
          fs.writeFileSync(path.join(cwd, 'node_modules', 'identity'), name);
        },
      });
      assert.equal(installedFromTarget, true, 'A code-only commit must install the target lockfile before tests');
      fs.rmSync(sourceModules, { recursive: true, force: true });
      assert.equal(firstSync.syncedCount, 1);
      assert.equal(git(localRepo, ['rev-parse', '--abbrev-ref', 'HEAD']), 'main', 'Main working tree must stay on main');

      // Now create 3 new commits on main:
      // Commit 2 (missed in beforeSha..afterSha window, recovered via findLastSyncedMainCommit):
      // Bumps dependency in package.json & package-lock.json + adds CHANGELOG entry (causes CHANGELOG conflict on CP)
      fs.writeFileSync(
        path.join(localRepo, 'package.json'),
        `${JSON.stringify(
          {
            name: 'desktop-pet',
            version: '0.11.2',
            description: 'QiJiu Pet',
            dependencies: { 'electron-log': '^5.4.4' },
            build: {
              appId: 'com.deskpet.yueqi-shenjiu',
              productName: '七九爱宠',
              artifactName: 'desktop-pet-${version}.${ext}',
            },
          },
          null,
          2
        )}\n`
      );
      fs.writeFileSync(
        path.join(localRepo, 'package-lock.json'),
        `${JSON.stringify(
          {
            name: 'desktop-pet',
            version: '0.11.2',
            lockfileVersion: 3,
            packages: {
              '': {
                name: 'desktop-pet',
                version: '0.11.2',
                dependencies: { 'electron-log': '^5.4.4' },
              },
            },
          },
          null,
          2
        )}\n`
      );
      fs.writeFileSync(
        path.join(localRepo, 'CHANGELOG.md'),
        [
          '# Changelog',
          '',
          '## [Unreleased]',
          '',
          '### Fixed',
          '- Base fix.',
          '- Synced anchor fix.',
          '- Bump electron-log to 5.4.4.',
          '',
          '## [0.11.2] - 2026-10-23',
          '### Added',
          '- Old release.',
          '',
        ].join('\n')
      );
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'chore(deps): bump electron-log to 5.4.4']);
      const depCommitSha = git(localRepo, ['rev-parse', 'HEAD']);

      // Commit 3: Modifies line 1 of src/app.js -> causes non-CHANGELOG code conflict on cp/crowley-aziraphale
      fs.writeFileSync(path.join(localRepo, 'src', 'app.js'), 'const a = 42; // main conflicting change\nconst b = 2;\n');
      git(localRepo, ['add', 'src/app.js']);
      git(localRepo, ['commit', '-m', 'fix: conflicting change on app.js']);
      const conflictCommitSha = git(localRepo, ['rev-parse', 'HEAD']);

      // Commit 4: Clean universal utility addition
      fs.writeFileSync(path.join(localRepo, 'src', 'util.js'), 'exports.sum = (x, y) => x + y;\n');
      git(localRepo, ['add', 'src/util.js']);
      git(localRepo, ['commit', '-m', 'feat: add math util']);
      const cleanUtilSha = git(localRepo, ['rev-parse', 'HEAD']);
      git(localRepo, ['push', 'origin', 'main']);

      // Pass beforeSha = conflictCommitSha (simulating that depCommitSha's run was cancelled by concurrency),
      // and verify findLastSyncedMainCommit automatically recovers depCommitSha!
      const batchSync = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        beforeSha: conflictCommitSha,
        afterSha: cleanUtilSha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });

      assert.equal(batchSync.results.length, 2, 'A conflict must stop the batch before later commits');
      assert.equal(batchSync.results[0].sha, depCommitSha);
      assert.match(batchSync.results[0].status, /✅ 已同步/);
      assert.equal(batchSync.results[1].sha, conflictCommitSha);
      assert.equal(batchSync.results[1].status, '⚠️ 代码冲突跳过');
      const retry = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        beforeSha: cleanUtilSha,
        afterSha: cleanUtilSha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });
      assert.equal(retry.results.length, 1);
      assert.equal(retry.results[0].sha, conflictCommitSha, 'The failed commit must be retried on the next run');

      // Verify remote cp/crowley-aziraphale state
      git(localRepo, ['fetch', 'origin', 'cp/crowley-aziraphale']);
      const cpPkgAfter = JSON.parse(git(localRepo, ['show', 'origin/cp/crowley-aziraphale:package.json']));
      assert.equal(cpPkgAfter.name, 'good-omens-desktop-pet', 'Must preserve CP package name');
      assert.equal(cpPkgAfter.version, '1.0.0', 'Must preserve CP version');
      assert.equal(cpPkgAfter.build.appId, 'com.deskpet.good-omens', 'Must preserve CP appId');
      assert.equal(cpPkgAfter.dependencies['electron-log'], '^5.4.4', 'Must sync updated dependency version');

      const cpLockAfter = JSON.parse(git(localRepo, ['show', 'origin/cp/crowley-aziraphale:package-lock.json']));
      assert.equal(cpLockAfter.name, 'good-omens-desktop-pet');
      assert.equal(cpLockAfter.packages[''].name, 'good-omens-desktop-pet');
      assert.equal(cpLockAfter.packages[''].dependencies['electron-log'], '^5.4.4');

      const cpChangelogAfter = git(localRepo, ['show', 'origin/cp/crowley-aziraphale:CHANGELOG.md']);
      assert.match(cpChangelogAfter, /Good Omens exclusive feather fix\./);
      assert.match(cpChangelogAfter, /Synced anchor fix\./);
      assert.match(cpChangelogAfter, /Bump electron-log to 5\.4\.4\./);

      assert.throws(() => git(localRepo, ['show', 'origin/cp/crowley-aziraphale:src/util.js']));
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('git orchestration regressions: rewritten bullets, test-failure rollback, branding veto, and 51-commit backlog', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-to-cp-regress-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const repo = path.join(tmpBase, 'local');
    const cpRef = 'origin/cp/crowley-aziraphale';
    const changelog = (bullet) =>
      ['# Changelog', '', '## [Unreleased]', '', '### Fixed', bullet, '', '## [0.1.0] - 2026-01-01', '### Added', '- Old.', ''].join('\n');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', repo]);
      git(repo, ['remote', 'add', 'origin', bareRemote]);
      fs.mkdirSync(path.join(repo, 'src', 'data'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), changelog('- Synced bullet text.'));
      fs.writeFileSync(path.join(repo, 'src', 'data', 'i18n.js'), 'module.exports = {};\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'chore: base']);
      git(repo, ['branch', '-M', 'main']);
      git(repo, ['push', '-u', 'origin', 'main']);
      git(repo, ['push', 'origin', 'main:cp/crowley-aziraphale']);
      const baseSha = git(repo, ['rev-parse', 'HEAD']);

      // 1. Rewriting an existing bullet must not duplicate it on CP
      fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), changelog('- Synced bullet text corrected.'));
      fs.writeFileSync(path.join(repo, 'src', 'x.js'), 'exports.x = 1;\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'fix: rewrite bullet and add x']);
      const rewriteSha = git(repo, ['rev-parse', 'HEAD']);
      assert.deepEqual(resolveCommitsToEvaluate({
        cwd: repo, targetRef: cpRef, beforeSha: rewriteSha, afterSha: rewriteSha,
      }), [rewriteSha], 'Without a sync marker, retry from the shared ancestor');
      assert.deepEqual(resolveCommitsToEvaluate({
        cwd: repo, targetRef: cpRef, afterSha: rewriteSha,
      }), [rewriteSha], 'Manual runs without beforeSha must also recover from the shared ancestor');
      const rewriteRun = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: rewriteSha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });
      assert.equal(rewriteRun.syncedCount, 1);
      git(repo, ['fetch', 'origin']);
      const cpChangelog = git(repo, ['show', `${cpRef}:CHANGELOG.md`]);
      assert.equal(cpChangelog.match(/Synced bullet text/g).length, 1, 'Rewritten bullet must not be duplicated');
      assert.doesNotMatch(cpChangelog, /corrected/);
      assert.match(git(repo, ['show', `${cpRef}:src/x.js`]), /exports\.x/);

      // 2. Failing tests roll the commit back and nothing is pushed
      fs.writeFileSync(path.join(repo, 'src', 'y.js'), 'exports.y = 1;\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat: add y']);
      const failingRun = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: git(repo, ['rev-parse', 'HEAD']),
        dryRun: false,
        testRunner: () => {
          throw new Error('tests failed');
        },
        installRunner: () => {},
      });
      assert.equal(failingRun.syncedCount, 0);
      assert.equal(failingRun.results[0].status, '❌ 测试未通过已回滚');
      git(repo, ['fetch', 'origin']);
      assert.throws(() => git(repo, ['show', `${cpRef}:src/y.js`]));

      // 3. A heuristic branding rejection cannot be overridden by an approving AI verdict
      fs.writeFileSync(path.join(repo, 'src', 'data', 'i18n.js'), 'module.exports = { title: "七九爱宠" };\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat(i18n): qijiu title']);
      let aiCalls = 0;
      const brandingRun = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: git(repo, ['rev-parse', 'HEAD']),
        dryRun: true,
        env: { GITHUB_TOKEN: 'ghs_test' },
        fetchImpl: async () => {
          aiCalls += 1;
          return { ok: true, json: async () => ({ choices: [{ message: { content: '{"applicable":true,"reason":"ok"}' } }] }) };
        },
      });
      assert.match(brandingRun.results[0].verdict, /不适用 \(cp-branding-diff\)/);
      assert.equal(aiCalls, 0, 'AI must not be consulted for heuristic rejections');
      assert.match(brandingRun.summaryMarkdown, /自动同步报告/);

      // 4. A backlog above the cap keeps the OLDEST commits
      commitEmptyBatch(repo, 51, (i) => `chore: backlog ${i}`);
      const backlogHead = git(repo, ['rev-parse', 'HEAD']);
      const warn = console.warn;
      console.warn = () => {};
      let list;
      try {
        list = resolveCommitsToEvaluate({
          cwd: repo,
          targetRef: 'origin/does-not-exist',
          beforeSha: baseSha,
          afterSha: backlogHead,
        });
      } finally {
        console.warn = warn;
      }
      const oldestFirst = git(repo, ['rev-list', '--reverse', '--no-merges', `${baseSha}..${backlogHead}`]).split('\n');
      assert.equal(list.length, 50);
      assert.deepEqual(list, oldestFirst.slice(0, 50));
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('sync improvements: visible AI failure, brand filtered changelog, per-commit push', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-sync-improvements-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const repo = path.join(tmpBase, 'local');
    const cpRef = 'origin/cp/crowley-aziraphale';

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', repo]);
      git(repo, ['remote', 'add', 'origin', bareRemote]);
      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });

      const basePkg = {
        name: 'desktop-pet',
        version: '0.11.2',
        dependencies: {},
      };
      const baseCpPkg = {
        name: 'good-omens-desktop-pet',
        version: '1.0.0',
        dependencies: {},
      };
      const baseChangelog = [
        '# Changelog',
        '',
        '## [Unreleased]',
        '',
        '### Fixed',
        '- Base line.',
        '',
        '## [0.1.0] - 2026-01-01',
        '### Added',
        '- Initial.',
        '',
      ].join('\n');

      fs.writeFileSync(path.join(repo, 'package.json'), `${JSON.stringify(basePkg, null, 2)}\n`);
      fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), baseChangelog);
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'fix: common typo']);
      git(repo, ['branch', '-M', 'main']);
      git(repo, ['push', '-u', 'origin', 'main']);

      // Setup CP branch with good-omens identity
      git(repo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      fs.writeFileSync(path.join(repo, 'package.json'), `${JSON.stringify(baseCpPkg, null, 2)}\n`);
      git(repo, ['add', 'package.json']);
      git(repo, ['commit', '-m', 'chore: cp setup']);
      git(repo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);

      git(repo, ['checkout', 'main']);

      // 1. Verify AI failure transparency in verdictLabel
      fs.writeFileSync(
        path.join(repo, 'package.json'),
        `${JSON.stringify({ ...basePkg, dependencies: { 'new-dep': '1.0.0' } }, null, 2)}\n`
      );
      git(repo, ['add', 'package.json']);
      git(repo, ['commit', '-m', 'feat: update dep requiring AI check']);
      const sensitiveSha = git(repo, ['rev-parse', 'HEAD']);

      const aiFailureDryRun = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: sensitiveSha,
        dryRun: true,
        env: { GITHUB_TOKEN: 'ghs_test' },
        fetchImpl: async () => ({
          ok: false,
          status: 500,
        }),
      });
      assert.equal(aiFailureDryRun.results.length, 1);
      assert.equal(aiFailureDryRun.results[0].status, '🔍 Dry-Run 通过');
      assert.match(
        aiFailureDryRun.results[0].verdict,
        /适用 \(启发式；AI 复核失败: GitHub Models HTTP 500\)/
      );
      assert.match(aiFailureDryRun.summaryMarkdown, /GitHub Models HTTP 500/);

      // 2. Verify CHANGELOG QiJiu branding filtering and per-commit immediate push
      fs.writeFileSync(path.join(repo, 'src', 'tool1.js'), 'module.exports = 1;\n');
      fs.writeFileSync(
        path.join(repo, 'CHANGELOG.md'),
        [
          '# Changelog',
          '',
          '## [Unreleased]',
          '',
          '### Fixed',
          '- Base line.',
          '- 修复岳七在沈九附近时的移动卡顿',
          '- 修复通用窗口几何位置计算错误',
          '',
          '## [0.1.0] - 2026-01-01',
          '### Added',
          '- Initial.',
          '',
        ].join('\n')
      );
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'fix: common typo']); // Same subject as base commit, must NOT be skipped!
      const commit1Sha = git(repo, ['rev-parse', 'HEAD']);

      fs.writeFileSync(path.join(repo, 'src', 'tool2.js'), 'module.exports = 2;\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat: tool 2 which fails tests']);
      const commit2Sha = git(repo, ['rev-parse', 'HEAD']);
      fs.writeFileSync(path.join(repo, 'src', 'tool3.js'), 'module.exports = 3;\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat: tool 3']);
      const commit3Sha = git(repo, ['rev-parse', 'HEAD']);

      const multiSyncRun = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: `${commit1Sha},${commit2Sha},${commit3Sha}`,
        dryRun: false,
        testRunner: (cwd) => {
          const hasTool2 = fs.existsSync(path.join(cwd, 'src', 'tool2.js'));
          if (hasTool2) {
            throw new Error('Test failed on tool 2');
          }
        },
        installRunner: () => {},
      });

      assert.equal(multiSyncRun.syncedCount, 1);
      assert.equal(multiSyncRun.results.length, 2);
      assert.match(multiSyncRun.results[0].status, /✅ 已同步/);
      assert.equal(multiSyncRun.results[1].status, '❌ 测试未通过已回滚');

      // Fetch remote and verify commit 1 was pushed immediately despite commit 2 failing!
      git(repo, ['fetch', 'origin']);
      assert.match(
        git(repo, ['show', `${cpRef}:src/tool1.js`]),
        /module\.exports = 1/,
        'Commit 1 must be pushed to remote immediately'
      );
      assert.throws(
        () => git(repo, ['show', `${cpRef}:src/tool2.js`]),
        'Commit 2 must not be present on remote'
      );
      assert.throws(() => git(repo, ['show', `${cpRef}:src/tool3.js`]));

      // Verify remote CP CHANGELOG contains the universal fix and excludes QiJiu brand bullet
      const remoteCpChangelog = git(repo, ['show', `${cpRef}:CHANGELOG.md`]);
      assert.match(
        remoteCpChangelog,
        /修复通用窗口几何位置计算错误/,
        'Universal bullet must be merged'
      );
      assert.doesNotMatch(
        remoteCpChangelog,
        /岳七|沈九/,
        'QiJiu brand names must be filtered out from CP CHANGELOG'
      );
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('discards main-only sync infrastructure files during cherry-pick without conflict', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-infra-integ-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const localRepo = path.join(tmpBase, 'local');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', localRepo]);
      git(localRepo, ['remote', 'add', 'origin', bareRemote]);

      // Base commit
      fs.mkdirSync(path.join(localRepo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 1 };\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'chore: base']);
      git(localRepo, ['branch', '-M', 'main']);
      git(localRepo, ['push', '-u', 'origin', 'main']);

      // Target CP branch without any sync infra files
      git(localRepo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      git(localRepo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);

      // On main, commit changes to shared.js AND add/modify sync infra files
      git(localRepo, ['checkout', 'main']);
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 2 };\n');
      fs.mkdirSync(path.join(localRepo, 'scripts'), { recursive: true });
      fs.writeFileSync(path.join(localRepo, 'scripts', 'sync-to-cp.js'), '// sync bot script\n');
      fs.mkdirSync(path.join(localRepo, 'test'), { recursive: true });
      fs.writeFileSync(path.join(localRepo, 'test', 'syncToCp.test.js'), '// sync test\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'feat: update shared and sync infra']);
      const mixedCommitSha = git(localRepo, ['rev-parse', 'HEAD']);
      git(localRepo, ['push', 'origin', 'main']);

      const syncResult = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: mixedCommitSha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });

      assert.equal(syncResult.syncedCount, 1);
      assert.match(syncResult.results[0].status, /✅ 已同步/);

      // Verify on remote CP branch that shared.js is updated, but sync infra files were never created!
      git(localRepo, ['fetch', 'origin']);
      const cpRef = 'origin/cp/crowley-aziraphale';
      assert.match(
        git(localRepo, ['show', `${cpRef}:src/shared.js`]),
        /module\.exports = { v: 2 };/
      );
      assert.throws(
        () => git(localRepo, ['show', `${cpRef}:scripts/sync-to-cp.js`]),
        /does not exist|exists on disk, but not in/
      );
      assert.throws(
        () => git(localRepo, ['show', `${cpRef}:test/syncToCp.test.js`]),
        /does not exist|exists on disk, but not in/
      );
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('discards main-only working documents so later commits do not conflict on them', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-workdoc-integ-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const localRepo = path.join(tmpBase, 'local');
    const planPath = path.join(localRepo, 'docs', 'plan', 'audit-verification-remediation-plan.md');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', localRepo]);
      git(localRepo, ['remote', 'add', 'origin', bareRemote]);

      fs.mkdirSync(path.join(localRepo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 1 };\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'chore: base']);
      git(localRepo, ['branch', '-M', 'main']);
      git(localRepo, ['push', '-u', 'origin', 'main']);

      // CP branch has no copy of the plan document
      git(localRepo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      git(localRepo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);
      git(localRepo, ['checkout', 'main']);

      // First main commit creates the plan document, the second edits it alongside a shared change
      fs.mkdirSync(path.dirname(planPath), { recursive: true });
      fs.writeFileSync(planPath, '- [ ] task\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'docs: add remediation plan']);
      fs.writeFileSync(planPath, '- [x] task\n');
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 2 };\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'fix: update shared and tick the plan']);
      const editSha = git(localRepo, ['rev-parse', 'HEAD']);
      git(localRepo, ['push', 'origin', 'main']);

      const syncResult = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: editSha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });

      assert.equal(syncResult.syncedCount, 1);
      assert.match(syncResult.results[0].status, /✅ 已同步/);

      git(localRepo, ['fetch', 'origin']);
      const cpRef = 'origin/cp/crowley-aziraphale';
      assert.match(git(localRepo, ['show', `${cpRef}:src/shared.js`]), /v: 2/);
      assert.throws(
        () => git(localRepo, ['show', `${cpRef}:docs/plan/audit-verification-remediation-plan.md`]),
        /does not exist|exists on disk, but not in/
      );
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('keeps the target branch version of a conflicting doc and still syncs the code', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-docconflict-integ-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const localRepo = path.join(tmpBase, 'local');
    const docPath = path.join(localRepo, 'docs', 'guide.md');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', localRepo]);
      git(localRepo, ['remote', 'add', 'origin', bareRemote]);

      fs.mkdirSync(path.join(localRepo, 'src'), { recursive: true });
      fs.mkdirSync(path.dirname(docPath), { recursive: true });
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 1 };\n');
      fs.writeFileSync(docPath, 'step 1: shared text\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'chore: base']);
      git(localRepo, ['branch', '-M', 'main']);
      git(localRepo, ['push', '-u', 'origin', 'main']);

      // The CP branch words the same line differently, so main's edit conflicts there
      git(localRepo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      fs.writeFileSync(docPath, 'step 1: cp specific text\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'docs: cp wording']);
      git(localRepo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);

      git(localRepo, ['checkout', 'main']);
      fs.writeFileSync(docPath, 'step 1: shared text, now longer\n');
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 2 };\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'fix: update shared and the guide']);
      const sha = git(localRepo, ['rev-parse', 'HEAD']);
      git(localRepo, ['push', 'origin', 'main']);

      const syncResult = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: sha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });

      assert.equal(syncResult.syncedCount, 1);
      assert.match(syncResult.results[0].status, /✅ 已同步/);
      assert.match(syncResult.results[0].reason, /文档冲突已跳过.*docs\/guide\.md/);

      git(localRepo, ['fetch', 'origin']);
      const cpRef = 'origin/cp/crowley-aziraphale';
      assert.match(git(localRepo, ['show', `${cpRef}:src/shared.js`]), /v: 2/);
      assert.match(git(localRepo, ['show', `${cpRef}:docs/guide.md`]), /cp specific text/);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('keeps the target branch version of conflicting AGENTS.md and .geminirules', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-agentdoc-integ-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const localRepo = path.join(tmpBase, 'local');
    const agentFiles = ['AGENTS.md', '.geminirules'];

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', localRepo]);
      git(localRepo, ['remote', 'add', 'origin', bareRemote]);

      fs.mkdirSync(path.join(localRepo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 1 };\n');
      for (const file of agentFiles) fs.writeFileSync(path.join(localRepo, file), 'push: run sync:cp --verify\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'chore: base']);
      git(localRepo, ['branch', '-M', 'main']);
      git(localRepo, ['push', '-u', 'origin', 'main']);

      // The CP branch has no sync script, so its agent guidance words the same line differently
      git(localRepo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      for (const file of agentFiles) fs.writeFileSync(path.join(localRepo, file), 'push: sync:cp is main only\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'docs: cp agent guidance']);
      git(localRepo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);

      git(localRepo, ['checkout', 'main']);
      for (const file of agentFiles) fs.writeFileSync(path.join(localRepo, file), 'push: run sync:cp --verify, then push origin main\n');
      fs.writeFileSync(path.join(localRepo, 'src', 'shared.js'), 'module.exports = { v: 2 };\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'fix: update shared and the agent guidance']);
      const sha = git(localRepo, ['rev-parse', 'HEAD']);
      git(localRepo, ['push', 'origin', 'main']);

      const syncResult = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: sha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });

      assert.equal(syncResult.syncedCount, 1);
      assert.ok(!syncResult.results[0].blocked);
      assert.match(syncResult.results[0].status, /✅ 已同步/);
      assert.match(syncResult.results[0].reason, /文档冲突已跳过.*\.geminirules/);
      assert.match(syncResult.results[0].reason, /文档冲突已跳过.*AGENTS\.md/);

      git(localRepo, ['fetch', 'origin']);
      const cpRef = 'origin/cp/crowley-aziraphale';
      assert.match(git(localRepo, ['show', `${cpRef}:src/shared.js`]), /v: 2/);
      for (const file of agentFiles) {
        assert.equal(git(localRepo, ['show', `${cpRef}:${file}`]), 'push: sync:cp is main only');
      }
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('skips committing CHANGELOG-only patch when all non-changelog changes are skipped doc conflicts', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-doconly-integ-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const localRepo = path.join(tmpBase, 'local');
    const structurePath = path.join(localRepo, 'docs', 'structure.md');
    const changelogPath = path.join(localRepo, 'CHANGELOG.md');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', localRepo]);
      git(localRepo, ['remote', 'add', 'origin', bareRemote]);

      fs.mkdirSync(path.dirname(structurePath), { recursive: true });
      fs.writeFileSync(structurePath, 'guard: shared text\n');
      fs.writeFileSync(changelogPath, '## [Unreleased]\n\n### Fixed\n- old entry\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'chore: base']);
      git(localRepo, ['branch', '-M', 'main']);
      git(localRepo, ['push', '-u', 'origin', 'main']);

      git(localRepo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      fs.writeFileSync(structurePath, 'guard: cp specific text\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'docs: cp structure']);
      const cpPreSyncSha = git(localRepo, ['rev-parse', 'HEAD']);
      git(localRepo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);

      git(localRepo, ['checkout', 'main']);
      fs.writeFileSync(structurePath, 'guard: main updated text\n');
      fs.writeFileSync(changelogPath, '## [Unreleased]\n\n### Fixed\n- old entry\n- new doc entry\n');
      git(localRepo, ['add', '.']);
      git(localRepo, ['commit', '-m', 'docs: update structure and changelog']);
      const sha = git(localRepo, ['rev-parse', 'HEAD']);
      git(localRepo, ['push', 'origin', 'main']);

      const syncResult = await syncCommitsToCp({
        repoRoot: localRepo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: sha,
        dryRun: false,
        testRunner: () => {},
        installRunner: () => {},
      });

      assert.equal(syncResult.syncedCount, 0);
      assert.ok(!syncResult.results[0].blocked);
      assert.equal(syncResult.results[0].status, '⏭️ 跳过');
      assert.match(syncResult.results[0].reason, /文档冲突已跳过.*docs\/structure\.md/);
      assert.match(syncResult.results[0].reason, /未写入 CHANGELOG\.md/);

      git(localRepo, ['fetch', 'origin']);
      const cpRef = 'origin/cp/crowley-aziraphale';
      assert.equal(git(localRepo, ['rev-parse', cpRef]), cpPreSyncSha);
      assert.equal(git(localRepo, ['show', `${cpRef}:docs/structure.md`]), 'guard: cp specific text');
      assert.doesNotMatch(git(localRepo, ['show', `${cpRef}:CHANGELOG.md`]), /new doc entry/);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('resolveSyncCliOptions enforces verifyOnly and protects against SYNC_PUSH env leakage', () => {
    // Defaults to dry-run
    assert.deepEqual(resolveSyncCliOptions([], {}), {
      dryRun: true,
      verifyOnly: false,
      explicitPush: false,
      explicitDryRun: false,
    });

    // Explicit --push and SYNC_PUSH=true
    assert.deepEqual(resolveSyncCliOptions(['--push'], {}), {
      dryRun: false,
      verifyOnly: false,
      explicitPush: true,
      explicitDryRun: false,
    });
    assert.deepEqual(resolveSyncCliOptions([], { SYNC_PUSH: 'true' }), {
      dryRun: false,
      verifyOnly: false,
      explicitPush: true,
      explicitDryRun: false,
    });

    // Explicit --dry-run
    assert.deepEqual(resolveSyncCliOptions(['--dry-run'], {}), {
      dryRun: true,
      verifyOnly: false,
      explicitPush: false,
      explicitDryRun: true,
    });

    const warnings = [];
    const origWarn = console.warn;
    console.warn = (msg) => warnings.push(msg);
    try {
      // --verify CLI arg forces verifyOnly: true, dryRun: false, explicitPush: false, even if SYNC_PUSH=true
      assert.deepEqual(resolveSyncCliOptions(['--verify'], { SYNC_PUSH: 'true' }), {
        dryRun: false,
        verifyOnly: true,
        explicitPush: false,
        explicitDryRun: false,
      });
      assert.equal(warnings.includes('--push ignored in --verify mode'), true);

      // Both --verify and --push CLI flags
      warnings.length = 0;
      assert.deepEqual(resolveSyncCliOptions(['--verify', '--push'], {}), {
        dryRun: false,
        verifyOnly: true,
        explicitPush: false,
        explicitDryRun: false,
      });
      assert.equal(warnings.includes('--push ignored in --verify mode'), true);

      // SYNC_VERIFY=true env forces verifyOnly: true even with SYNC_PUSH=true or --push
      warnings.length = 0;
      assert.deepEqual(resolveSyncCliOptions(['--push'], { SYNC_VERIFY: 'true', SYNC_PUSH: 'true' }), {
        dryRun: false,
        verifyOnly: true,
        explicitPush: false,
        explicitDryRun: false,
      });
      assert.equal(warnings.includes('--push ignored in --verify mode'), true);
    } finally {
      console.warn = origWarn;
    }
  });

  await t.test('push.sh and push.ps1 contain --verify flag and SYNC_PUSH isolation safeguard', () => {
    const pushSh = fs.readFileSync(path.join(repoRoot, 'push.sh'), 'utf8');
    const pushPs1 = fs.readFileSync(path.join(repoRoot, 'push.ps1'), 'utf8');

    assert.match(pushSh, /npm run sync:cp -- --verify/);
    assert.match(pushSh, /INPUT_COMMITS=""\s+AFTER_SHA=""\s+BEFORE_SHA=""\s+TARGET_BRANCH=""\s+SYNC_PUSH=false npm run sync:cp -- --verify/);
    assert.match(pushSh, /SYNC_PUSH=false npm run sync:cp -- --verify/);

    assert.match(pushPs1, /npm run sync:cp -- --verify/);
    assert.match(pushPs1, /\$env:SYNC_PUSH\s*=\s*"false"/);
    assert.match(pushPs1, /try\s*\{[\s\S]*\$env:SYNC_PUSH\s*=\s*"false"[\s\S]*\}\s*finally\s*\{[\s\S]*\$env:SYNC_PUSH\s*=\s*\$origSyncPush/);
    for (const [envName, origVar] of [
      ['INPUT_COMMITS', 'origInputCommits'],
      ['AFTER_SHA', 'origAfterSha'],
      ['BEFORE_SHA', 'origBeforeSha'],
      ['TARGET_BRANCH', 'origTargetBranch'],
    ]) {
      assert.match(pushPs1, new RegExp(`\\$${origVar}\\s*=\\s*\\$env:${envName}`));
      assert.match(pushPs1, new RegExp(`try\\s*\\{[\\s\\S]*\\$env:${envName}\\s*=\\s*""[\\s\\S]*\\}\\s*finally\\s*\\{[\\s\\S]*\\$env:${envName}\\s*=\\s*\\$${origVar}`));
    }
  });

  await t.test('syncCommitsToCp fails fast on git fetch error during verifyOnly and warns during dryRun', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-fetch-fail-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const repo = path.join(tmpBase, 'local');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', repo]);
      git(repo, ['remote', 'add', 'origin', bareRemote]);

      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'src', 'app.js'), 'module.exports = 1;\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'chore: base']);
      git(repo, ['branch', '-M', 'main']);
      git(repo, ['push', '-u', 'origin', 'main']);
      git(repo, ['push', 'origin', 'main:cp/crowley-aziraphale']);
      git(repo, ['fetch', 'origin', 'cp/crowley-aziraphale']);

      // Make a new commit on main, then delete the bare remote so git fetch fails while local ref stays stale
      fs.writeFileSync(path.join(repo, 'src', 'app.js'), 'module.exports = 2;\n');
      git(repo, ['add', 'src/app.js']);
      git(repo, ['commit', '-m', 'feat: update app']);
      const headSha = git(repo, ['rev-parse', 'HEAD']);
      fs.rmSync(bareRemote, { recursive: true, force: true });

      await assert.rejects(
        () => syncCommitsToCp({
          repoRoot: repo,
          targetBranch: 'cp/crowley-aziraphale',
          manualCommitsArg: headSha,
          verifyOnly: true,
          testRunner: () => {},
          installRunner: () => {},
        }),
        /Failed to fetch origin\/cp\/crowley-aziraphale during --verify/
      );

      const warnings = [];
      const origWarn = console.warn;
      console.warn = (msg) => warnings.push(String(msg));
      let dryRunResult;
      try {
        dryRunResult = await syncCommitsToCp({
          repoRoot: repo,
          targetBranch: 'cp/crowley-aziraphale',
          manualCommitsArg: headSha,
          dryRun: true,
          verifyOnly: false,
          env: {},
        });
      } finally {
        console.warn = origWarn;
      }

      assert.equal(warnings.some((w) => w.includes('Warning fetching origin/cp/crowley-aziraphale')), true);
      assert.equal(dryRunResult.results.length, 1);
      assert.equal(dryRunResult.results[0].status, '🔍 Dry-Run 通过');
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('verifyOnly: true executes cherry-pick and tests in isolated worktree without pushing to remote', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-verify-only-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const repo = path.join(tmpBase, 'local');
    const cpRef = 'origin/cp/crowley-aziraphale';

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', repo]);
      git(repo, ['remote', 'add', 'origin', bareRemote]);

      // Base commit
      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'src', 'calc.js'), 'module.exports = { add: (a, b) => a + b };\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'chore: base']);
      git(repo, ['branch', '-M', 'main']);
      git(repo, ['push', '-u', 'origin', 'main']);
      git(repo, ['push', 'origin', 'main:cp/crowley-aziraphale']);

      // 1. Clean commit: verifyOnly passes, calls testRunner, sets '✅ 预检通过', does NOT push (syncedCount === 0)
      fs.writeFileSync(path.join(repo, 'src', 'calc.js'), 'module.exports = { add: (a, b) => a + b, sub: (a, b) => a - b };\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat(calc): add sub method']);
      const cleanSha = git(repo, ['rev-parse', 'HEAD']);

      let testRan = false;
      const cleanVerify = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: cleanSha,
        verifyOnly: true,
        testRunner: (dir) => {
          testRan = true;
          assert.match(fs.readFileSync(path.join(dir, 'src', 'calc.js'), 'utf8'), /sub: \(a, b\)/);
        },
        installRunner: () => {},
      });

      assert.equal(testRan, true);
      assert.equal(cleanVerify.syncedCount, 0);
      assert.equal(cleanVerify.results[0].status, '✅ 预检通过');
      assert.equal(Boolean(cleanVerify.results[0].blocked), false);

      // Verify remote origin/cp/crowley-aziraphale was NOT modified!
      git(repo, ['fetch', 'origin']);
      assert.doesNotMatch(git(repo, ['show', `${cpRef}:src/calc.js`]), /sub: \(a, b\)/);

      // 2. Commit causes code conflict on CP branch -> blocked: true, status: ⚠️ 代码冲突跳过
      const cpClone = path.join(tmpBase, 'cp-clone');
      git(tmpBase, ['clone', bareRemote, cpClone]);
      git(cpClone, ['checkout', 'cp/crowley-aziraphale']);
      fs.writeFileSync(path.join(cpClone, 'src', 'calc.js'), 'module.exports = { cpConflict: true };\n');
      git(cpClone, ['add', '.']);
      git(cpClone, ['commit', '-m', 'chore(cp): modify calc on CP branch']);
      git(cpClone, ['push', 'origin', 'cp/crowley-aziraphale']);

      fs.writeFileSync(path.join(repo, 'src', 'calc.js'), 'module.exports = { mainConflict: true };\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat: conflict commit on main']);
      const conflictSha = git(repo, ['rev-parse', 'HEAD']);

      const conflictVerify = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: conflictSha,
        verifyOnly: true,
        testRunner: () => {},
        installRunner: () => {},
      });
      assert.equal(conflictVerify.syncedCount, 0);
      assert.equal(conflictVerify.results[0].blocked, true);
      assert.equal(conflictVerify.results[0].status, '⚠️ 代码冲突跳过');

      // 3. Clean commit, but testRunner throws -> blocked: true, status: ❌ 测试未通过已回滚
      fs.writeFileSync(path.join(repo, 'src', 'new-feature.js'), 'module.exports = "feature";\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat: new feature failing tests']);
      const testFailSha = git(repo, ['rev-parse', 'HEAD']);

      const testFailVerify = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: testFailSha,
        verifyOnly: true,
        testRunner: () => {
          throw new Error('Unit tests failed on CP branch');
        },
        installRunner: () => {},
      });
      assert.equal(testFailVerify.syncedCount, 0);
      assert.equal(testFailVerify.results[0].blocked, true);
      assert.equal(testFailVerify.results[0].status, '❌ 测试未通过已回滚');
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('backlog > 50 commits covers HEAD and unpushed commits with ensureAfterSha and verifyOnly', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-backlog-verify-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const repo = path.join(tmpBase, 'local');

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', repo]);
      git(repo, ['remote', 'add', 'origin', bareRemote]);

      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'src', 'util.js'), 'module.exports = { v: 0 };\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'chore: initial base']);
      git(repo, ['branch', '-M', 'main']);
      git(repo, ['push', '-u', 'origin', 'main']);
      git(repo, ['push', 'origin', 'main:cp/crowley-aziraphale']);
      const baseSha = git(repo, ['rev-parse', 'HEAD']);

      // Create 54 backlog commits already on origin/main (e.g. skipped by [skip-cp] so anchor never moved)
      commitEmptyBatch(repo, 54, (i) => `chore: backlog commit ${i + 1} [skip-cp]`);
      git(repo, ['push', 'origin', 'main']);

      // 55th commit (local unpushed HEAD) modifies util.js
      fs.writeFileSync(path.join(repo, 'src', 'util.js'), 'module.exports = { v: 55 };\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat: commit 55 on main (HEAD)']);
      const headSha = git(repo, ['rev-parse', 'HEAD']);

      const warn = console.warn;
      console.warn = () => {};
      try {
        // Without ensureAfterSha, only first 50 commits evaluated; headSha is omitted
        const defaultList = resolveCommitsToEvaluate({
          cwd: repo,
          targetRef: 'origin/cp/crowley-aziraphale',
          beforeSha: baseSha,
          afterSha: headSha,
          ensureAfterSha: false,
        });
        assert.equal(defaultList.length, 50);
        assert.equal(defaultList.includes(headSha), false);

        // With ensureAfterSha: true, first 50 backlog commits PLUS unpushed headSha are included (51 total)
        const ensuredList = resolveCommitsToEvaluate({
          cwd: repo,
          targetRef: 'origin/cp/crowley-aziraphale',
          beforeSha: baseSha,
          afterSha: headSha,
          ensureAfterSha: true,
          remoteName: 'origin',
        });
        assert.equal(ensuredList.length, 51);
        assert.equal(ensuredList.at(-1), headSha);

        // Run syncCommitsToCp with verifyOnly: true:
        // When commit 55 fails testRunner, verifyOnly successfully intercepts and flags blocked: true!
        const verifyRun = await syncCommitsToCp({
          repoRoot: repo,
          targetBranch: 'cp/crowley-aziraphale',
          beforeSha: baseSha,
          afterSha: headSha,
          verifyOnly: true,
          testRunner: (dir) => {
            const content = fs.readFileSync(path.join(dir, 'src', 'util.js'), 'utf8');
            if (content.includes('v: 55')) {
              throw new Error('HEAD commit 55 broke the build on CP!');
            }
          },
          installRunner: () => {},
        });

        assert.equal(verifyRun.syncedCount, 0);
        assert.equal(verifyRun.results.some((r) => r.sha === headSha && r.blocked), true);
        const headResult = verifyRun.results.find((r) => r.sha === headSha);
        assert.equal(headResult.status, '❌ 测试未通过已回滚');

        // Verify cap on massive unpushed backlog (120 commits all unpushed relative to origin/main)
        // Ensure result length <= MAX_LOOKBACK_COMMITS * 2 (100) and contains both head 50 and tail 50
        const massiveRemote = path.join(tmpBase, 'massive-remote.git');
        const massiveBase = path.join(tmpBase, 'massive-local');
        git(tmpBase, ['init', '--bare', massiveRemote]);
        git(tmpBase, ['init', massiveBase]);
        git(massiveBase, ['remote', 'add', 'origin', massiveRemote]);
        fs.mkdirSync(path.join(massiveBase, 'src'), { recursive: true });
        fs.writeFileSync(path.join(massiveBase, 'src', 'massive.js'), 'module.exports = 0;\n');
        git(massiveBase, ['add', '.']);
        git(massiveBase, ['commit', '-m', 'chore: massive base']);
        git(massiveBase, ['branch', '-M', 'main']);
        git(massiveBase, ['push', '-u', 'origin', 'main']);
        git(massiveBase, ['push', 'origin', 'main:cp/crowley-aziraphale']);
        const massiveBaseSha = git(massiveBase, ['rev-parse', 'HEAD']);

        commitEmptyBatch(massiveBase, 119, (i) => `chore: massive unpushed ${i + 1} [skip-cp]`);
        fs.writeFileSync(path.join(massiveBase, 'src', 'massive.js'), 'module.exports = 120;\n');
        git(massiveBase, ['add', '.']);
        git(massiveBase, ['commit', '-m', 'feat: massive commit 120 (HEAD)']);
        const massiveHeadSha = git(massiveBase, ['rev-parse', 'HEAD']);

        const massiveList = resolveCommitsToEvaluate({
          cwd: massiveBase,
          targetRef: 'origin/cp/crowley-aziraphale',
          beforeSha: massiveBaseSha,
          afterSha: massiveHeadSha,
          ensureAfterSha: true,
          remoteName: 'origin',
        });

        assert.equal(massiveList.length <= 100, true);
        assert.equal(massiveList.length, 100);
        assert.equal(massiveList.includes(massiveHeadSha), true);
        assert.equal(massiveList.at(-1), massiveHeadSha);

        const fullList = git(massiveBase, [
          'rev-list',
          '--reverse',
          '--first-parent',
          `${massiveBaseSha}..${massiveHeadSha}`,
        ])
          .split('\n')
          .filter(Boolean);
        const head50 = fullList.slice(0, 50);
        const tail50 = fullList.slice(-50);
        for (const sha of head50) {
          assert.equal(massiveList.includes(sha), true);
        }
        for (const sha of tail50) {
          assert.equal(massiveList.includes(sha), true);
        }
      } finally {
        console.warn = warn;
      }
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('regenerates package-lock.json when it is the sole conflict and package.json updated cleanly, with safety guards', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-lockfile-regen-'));
    const bareRemote = path.join(tmpBase, 'remote.git');
    const repo = path.join(tmpBase, 'local');
    const cpRef = 'origin/cp/crowley-aziraphale';

    const makePkg = (identity, asarVer, extra = {}) =>
      `${JSON.stringify(
        {
          name: identity.name,
          version: identity.version,
          devDependencies: { '@electron/asar': asarVer },
          ...extra,
        },
        null,
        2
      )}\n`;

    const makeLock = (identity, asarPkgVer, nestedPkgName, nestedPkgVer, extraPackages = {}) =>
      `${JSON.stringify(
        {
          name: identity.name,
          version: identity.version,
          lockfileVersion: 3,
          packages: {
            '': {
              name: identity.name,
              version: identity.version,
              devDependencies: { '@electron/asar': `^${asarPkgVer}` },
            },
            'node_modules/@electron/asar': {
              version: asarPkgVer,
            },
            [`node_modules/@electron/asar/node_modules/${nestedPkgName}`]: {
              version: nestedPkgVer,
            },
            ...extraPackages,
          },
        },
        null,
        2
      )}\n`;

    const mainId = { name: 'desktop-pet', version: '0.11.3' };
    const cpId = { name: 'good-omens-desktop-pet', version: '1.0.0' };

    try {
      git(tmpBase, ['init', '--bare', bareRemote]);
      git(tmpBase, ['init', repo]);
      git(repo, ['remote', 'add', 'origin', bareRemote]);

      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'src', 'shared.js'), 'module.exports = 1;\n');
      fs.writeFileSync(path.join(repo, 'package.json'), makePkg(mainId, '^4.3.1'));
      fs.writeFileSync(path.join(repo, 'package-lock.json'), makeLock(mainId, '4.3.1', 'glob', '13.0.6'));
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'chore: base']);
      git(repo, ['branch', '-M', 'main']);
      git(repo, ['push', '-u', 'origin', 'main']);

      // Diverge cp/crowley-aziraphale package-lock.json nested dependency (13.0.7 vs 13.0.6) & src/shared.js
      git(repo, ['checkout', '-b', 'cp/crowley-aziraphale']);
      fs.writeFileSync(path.join(repo, 'package.json'), makePkg(cpId, '^4.3.1'));
      fs.writeFileSync(path.join(repo, 'package-lock.json'), makeLock(cpId, '4.3.1', 'glob', '13.0.7'));
      fs.writeFileSync(path.join(repo, 'src', 'shared.js'), 'module.exports = 999;\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'chore: cp diverged lockfile']);
      git(repo, ['push', '-u', 'origin', 'cp/crowley-aziraphale']);

      // 1. On main, bump @electron/asar in package.json + replace nested glob with minimatch in package-lock.json
      git(repo, ['checkout', 'main']);
      fs.writeFileSync(path.join(repo, 'package.json'), makePkg(mainId, '^4.3.2'));
      fs.writeFileSync(path.join(repo, 'package-lock.json'), makeLock(mainId, '4.3.2', 'minimatch', '11.0.8'));
      git(repo, ['add', 'package.json', 'package-lock.json']);
      git(repo, ['commit', '-m', 'chore(deps): bump @electron/asar from 4.3.1 to 4.3.2']);
      const asarBumpSha = git(repo, ['rev-parse', 'HEAD']);

      // 1a. If lockfileUpdater throws, rollback and mark blocked
      let regenFailedAttempts = 0;
      const failedRegen = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: asarBumpSha,
        dryRun: false,
        lockfileUpdater: () => {
          regenFailedAttempts += 1;
          throw new Error('npm registry unreachable');
        },
        installRunner: () => {},
        testRunner: () => {},
      });
      assert.equal(regenFailedAttempts, 1);
      assert.equal(failedRegen.syncedCount, 0);
      assert.equal(failedRegen.results[0].blocked, true);
      assert.equal(failedRegen.results[0].status, '⚠️ 代码冲突跳过');
      assert.match(failedRegen.results[0].reason, /自动重生成锁文件失败: npm registry unreachable/);

      // 1b. Successful lockfile regeneration preserves CP identity and updates lockfile
      let regenCalls = 0;
      let installedAfterRegen = false;
      let testedAfterRegen = false;
      const successRegen = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: asarBumpSha,
        dryRun: false,
        lockfileUpdater: (cwd) => {
          regenCalls += 1;
          const pkg = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
          assert.equal(pkg.name, cpId.name, 'package.json must have CP identity before lockfile regeneration');
          assert.equal(pkg.devDependencies['@electron/asar'], '^4.3.2');
          const baseLock = JSON.parse(fs.readFileSync(path.join(cwd, 'package-lock.json'), 'utf8'));
          assert.equal(
            baseLock.packages['node_modules/@electron/asar/node_modules/glob'].version,
            '13.0.7',
            'Valid checkpoint lockfile must be restored before running npm'
          );
          fs.writeFileSync(path.join(cwd, 'package-lock.json'), makeLock(cpId, '4.3.2', 'minimatch', '11.0.8'));
        },
        installRunner: () => {
          installedAfterRegen = true;
        },
        testRunner: () => {
          testedAfterRegen = true;
        },
      });
      assert.equal(regenCalls, 1);
      assert.equal(installedAfterRegen, true);
      assert.equal(testedAfterRegen, true);
      assert.equal(successRegen.syncedCount, 1);
      assert.equal(successRegen.results[0].status, '✅ 已同步 (重生成锁文件)');
      assert.match(successRegen.results[0].reason, /锁文件冲突已自动重生成: package-lock\.json/);

      git(repo, ['fetch', 'origin']);
      const cpPkg = JSON.parse(git(repo, ['show', `${cpRef}:package.json`]));
      const cpLock = JSON.parse(git(repo, ['show', `${cpRef}:package-lock.json`]));
      assert.equal(cpPkg.name, cpId.name);
      assert.equal(cpPkg.devDependencies['@electron/asar'], '^4.3.2');
      assert.equal(cpLock.name, cpId.name);
      assert.equal(cpLock.packages['node_modules/@electron/asar'].version, '4.3.2');

      // 2. Lockfile-only commit (package.json untouched) must NOT silently regenerate/drop transitive bumps
      // Make cp's lockfile differ from main on a transitive node before main modifies that exact block
      git(repo, ['checkout', 'cp/crowley-aziraphale']);
      git(repo, ['reset', '--hard', cpRef]);
      fs.writeFileSync(path.join(repo, 'package-lock.json'), makeLock(cpId, '4.3.2', 'minimatch', '11.0.7'));
      git(repo, ['add', 'package-lock.json']);
      git(repo, ['commit', '-m', 'chore: cp transitive minimatch 11.0.7']);
      const cpHeadWithDivergedMin = git(repo, ['rev-parse', 'HEAD']);
      git(repo, ['push', 'origin', 'cp/crowley-aziraphale']);

      git(repo, ['checkout', 'main']);
      fs.writeFileSync(path.join(repo, 'package-lock.json'), makeLock(mainId, '4.3.2', 'minimatch', '11.0.9'));
      git(repo, ['add', 'package-lock.json']);
      git(repo, ['commit', '-m', 'chore(deps): bump transitive minimatch without touching package.json']);
      const lockOnlySha = git(repo, ['rev-parse', 'HEAD']);

      let lockOnlyRegenCalls = 0;
      const lockOnlyResult = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: lockOnlySha,
        dryRun: false,
        lockfileUpdater: () => {
          lockOnlyRegenCalls += 1;
        },
        installRunner: () => {},
        testRunner: () => {},
      });
      assert.equal(lockOnlyRegenCalls, 0, 'Must not regenerate when package.json was not modified');
      assert.equal(lockOnlyResult.results[0].blocked, true);
      assert.equal(lockOnlyResult.results[0].status, '⚠️ 代码冲突跳过');
      git(repo, ['fetch', 'origin']);
      assert.equal(git(repo, ['rev-parse', cpRef]), cpHeadWithDivergedMin);

      // 3. Commit with BOTH package-lock.json conflict AND src/shared.js conflict must NOT regenerate
      fs.writeFileSync(path.join(repo, 'package.json'), makePkg(mainId, '^4.3.3'));
      fs.writeFileSync(path.join(repo, 'package-lock.json'), makeLock(mainId, '4.3.3', 'minimatch', '11.0.10'));
      fs.writeFileSync(path.join(repo, 'src', 'shared.js'), 'module.exports = 2;\n');
      git(repo, ['add', '.']);
      git(repo, ['commit', '-m', 'feat: bump asar and edit shared.js']);
      const multiConflictSha = git(repo, ['rev-parse', 'HEAD']);

      let multiConflictRegenCalls = 0;
      const multiConflictResult = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: multiConflictSha,
        dryRun: false,
        lockfileUpdater: () => {
          multiConflictRegenCalls += 1;
        },
        installRunner: () => {},
        testRunner: () => {},
      });
      assert.equal(multiConflictRegenCalls, 0, 'Must not regenerate when another file also conflicts');
      assert.equal(multiConflictResult.results[0].blocked, true);
      assert.match(multiConflictResult.results[0].reason, /package-lock\.json/);
      assert.match(multiConflictResult.results[0].reason, /src\/shared\.js/);

      // 4. Non-dependency package.json edit (e.g. scripts) + lockfile conflict must NOT regenerate
      git(repo, ['checkout', 'main']);
      git(repo, ['reset', '--hard', asarBumpSha]);
      fs.writeFileSync(
        path.join(repo, 'package.json'),
        makePkg(mainId, '^4.3.2', { scripts: { test: 'node --test' } })
      );
      fs.writeFileSync(
        path.join(repo, 'package-lock.json'),
        makeLock(mainId, '4.3.2', 'minimatch', '11.0.8', {
          'node_modules/minimist': { version: '1.2.8' },
        })
      );
      git(repo, ['add', 'package.json', 'package-lock.json']);
      git(repo, ['commit', '-m', 'chore: add test script and bump minimist to 1.2.8']);
      const scriptPlusMinimistSha = git(repo, ['rev-parse', 'HEAD']);

      // Ensure CP has minimist 1.2.7 so package-lock.json conflicts cleanly on cherry-pick
      git(repo, ['checkout', 'cp/crowley-aziraphale']);
      git(repo, ['reset', '--hard', cpHeadWithDivergedMin]);
      fs.writeFileSync(
        path.join(repo, 'package-lock.json'),
        makeLock(cpId, '4.3.2', 'minimatch', '11.0.7', {
          'node_modules/minimist': { version: '1.2.7' },
        })
      );
      git(repo, ['add', 'package-lock.json']);
      git(repo, ['commit', '-m', 'chore: cp minimist 1.2.7']);
      const cpHeadWithMinimist127 = git(repo, ['rev-parse', 'HEAD']);
      git(repo, ['push', 'origin', 'cp/crowley-aziraphale']);

      git(repo, ['checkout', 'main']);
      let scriptOnlyRegenCalls = 0;
      const scriptOnlyResult = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: scriptPlusMinimistSha,
        dryRun: false,
        lockfileUpdater: () => {
          scriptOnlyRegenCalls += 1;
        },
        installRunner: () => {},
        testRunner: () => {},
      });
      assert.equal(scriptOnlyRegenCalls, 0, 'Must not regenerate when package.json only changed non-dependency fields');
      assert.equal(scriptOnlyResult.results[0].blocked, true);
      assert.equal(scriptOnlyResult.results[0].status, '⚠️ 代码冲突跳过');
      git(repo, ['fetch', 'origin']);
      assert.equal(git(repo, ['rev-parse', cpRef]), cpHeadWithMinimist127);

      // 5. Dependency change in package.json + source lockfile bumps minimist 1.2.6 -> 1.2.8:
      // CP already has minimist 1.2.7 (triggering a 3-way lockfile conflict); if lockfileUpdater keeps
      // 1.2.7 instead of 1.2.8, sync & --verify MUST block and rollback
      git(repo, ['checkout', 'main']);
      git(repo, ['reset', '--hard', asarBumpSha]);
      fs.writeFileSync(
        path.join(repo, 'package-lock.json'),
        makeLock(mainId, '4.3.2', 'minimatch', '11.0.8', {
          'node_modules/minimist': { version: '1.2.6' },
        })
      );
      git(repo, ['add', 'package-lock.json']);
      git(repo, ['commit', '-m', 'chore: baseline minimist 1.2.6']);

      fs.writeFileSync(path.join(repo, 'package.json'), makePkg(mainId, '^4.3.4'));
      fs.writeFileSync(
        path.join(repo, 'package-lock.json'),
        makeLock(mainId, '4.3.4', 'minimatch', '11.0.8', {
          'node_modules/minimist': { version: '1.2.8' },
        })
      );
      git(repo, ['add', 'package.json', 'package-lock.json']);
      git(repo, ['commit', '-m', 'chore(deps): bump asar 4.3.4 and minimist 1.2.8']);
      const droppedUpgradeSha = git(repo, ['rev-parse', 'HEAD']);

      let droppedInstallCalls = 0;
      let droppedTestCalls = 0;
      const droppedUpgradeVerify = await syncCommitsToCp({
        repoRoot: repo,
        targetBranch: 'cp/crowley-aziraphale',
        manualCommitsArg: droppedUpgradeSha,
        verifyOnly: true,
        lockfileUpdater: (cwd) => {
          // Simulate npm keeping satisfied transitive minimist@1.2.7 from CP's lockfile
          fs.writeFileSync(
            path.join(cwd, 'package-lock.json'),
            makeLock(cpId, '4.3.4', 'minimatch', '11.0.8', {
              'node_modules/minimist': { version: '1.2.7' },
            })
          );
        },
        installRunner: () => {
          droppedInstallCalls += 1;
        },
        testRunner: () => {
          droppedTestCalls += 1;
        },
      });
      assert.equal(droppedUpgradeVerify.results[0].blocked, true);
      assert.equal(droppedUpgradeVerify.results[0].status, '⚠️ 代码冲突跳过');
      assert.match(droppedUpgradeVerify.results[0].reason, /未保留来源锁文件中的依赖升级/);
      assert.match(droppedUpgradeVerify.results[0].reason, /minimist/);
      assert.equal(droppedInstallCalls, 0, 'Must abort before install/test when upgrade is dropped');
      assert.equal(droppedTestCalls, 0, 'Must abort before install/test when upgrade is dropped');
      git(repo, ['fetch', 'origin']);
      assert.equal(git(repo, ['rev-parse', cpRef]), cpHeadWithMinimist127);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  await t.test('findDroppedLockfileUpgrades validates hoisting, stale nested majors, and malformed lockfiles', () => {
    const { findDroppedLockfileUpgrades } = require('../scripts/sync-to-cp');

    const baseBefore = {
      packages: {
        '': { name: 'desktop-pet', version: '0.12.0' },
        'node_modules/@electron/asar': { version: '4.3.1' },
        'node_modules/minimist': { version: '1.2.7' },
        'node_modules/glob': { version: '14.0.6' },
        'node_modules/@electron/asar/node_modules/glob': { version: '13.0.6' },
      },
    };
    const baseAfter = {
      packages: {
        '': { name: 'desktop-pet', version: '0.12.0' },
        'node_modules/@electron/asar': { version: '4.3.2' },
        'node_modules/@electron/asar/node_modules/minimatch': { version: '11.0.8' },
        'node_modules/minimist': { version: '1.2.8' },
        'node_modules/glob': { version: '14.0.6' },
        'node_modules/@electron/asar/node_modules/glob': { version: '13.0.7' },
      },
    };

    // Valid regeneration: nested minimatch hoisted to root and patch-bumped to 11.0.9, all bumps preserved
    assert.deepEqual(
      findDroppedLockfileUpgrades({
        sourceBeforeLock: baseBefore,
        sourceAfterLock: baseAfter,
        regeneratedLock: {
          packages: {
            '': { name: 'good-omens-desktop-pet', version: '1.0.0' },
            'node_modules/@electron/asar': { version: '4.3.2' },
            'node_modules/minimatch': { version: '11.0.9' },
            'node_modules/minimist': { version: '1.2.8' },
            'node_modules/glob': { version: '14.0.6' },
            'node_modules/@electron/asar/node_modules/glob': { version: '13.0.7' },
          },
        },
      }),
      []
    );

    // Nested glob@13.0.6 stayed stale even though root glob@14.0.6 exists; root minimist also stayed 1.2.7
    const staleIssues = findDroppedLockfileUpgrades({
      sourceBeforeLock: baseBefore,
      sourceAfterLock: baseAfter,
      regeneratedLock: {
        packages: {
          '': { name: 'good-omens-desktop-pet', version: '1.0.0' },
          'node_modules/@electron/asar': { version: '4.3.2' },
          'node_modules/minimatch': { version: '11.0.8' },
          'node_modules/minimist': { version: '1.2.7' },
          'node_modules/glob': { version: '14.0.6' },
          'node_modules/@electron/asar/node_modules/glob': { version: '13.0.6' },
        },
      },
    });
    assert.equal(staleIssues.length, 2);
    assert.ok(staleIssues.some((msg) => msg.includes('node_modules/minimist')));
    assert.ok(staleIssues.some((msg) => msg.includes('node_modules/@electron/asar/node_modules/glob')));

    // Nested minimist on CP still at 1.2.7 when main upgraded hoisted node_modules/minimist to 1.2.8
    const nestedStaleIssues = findDroppedLockfileUpgrades({
      sourceBeforeLock: baseBefore,
      sourceAfterLock: baseAfter,
      regeneratedLock: {
        packages: {
          '': { name: 'good-omens-desktop-pet', version: '1.0.0' },
          'node_modules/@electron/asar': { version: '4.3.2' },
          'node_modules/minimatch': { version: '11.0.8' },
          'node_modules/foo/node_modules/minimist': { version: '1.2.7' },
          'node_modules/glob': { version: '14.0.6' },
          'node_modules/@electron/asar/node_modules/glob': { version: '13.0.7' },
        },
      },
    });
    assert.equal(nestedStaleIssues.length, 1);
    assert.match(nestedStaleIssues[0], /node_modules\/minimist/);

    // Lockfile missing packages map fails closed
    assert.equal(
      findDroppedLockfileUpgrades({
        sourceBeforeLock: baseBefore,
        sourceAfterLock: baseAfter,
        regeneratedLock: { lockfileVersion: 1 },
      }).length,
      1
    );
  });

  await t.test('hasPackageJsonDependencyChange ignores scripts/key-order edits and detects overrides changes', () => {
    const { hasPackageJsonDependencyChange } = require('../scripts/sync-to-cp');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-pkg-dep-change-'));
    try {
      git(tmpDir, ['init']);
      git(tmpDir, ['config', 'user.name', 'Test']);
      git(tmpDir, ['config', 'user.email', 'test@example.com']);

      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'demo',
          version: '1.0.0',
          dependencies: { a: '1.0.0', b: '2.0.0' },
        }, null, 2)
      );
      git(tmpDir, ['add', 'package.json']);
      git(tmpDir, ['commit', '-m', 'init']);
      const rootSha = git(tmpDir, ['rev-parse', 'HEAD']);
      assert.equal(hasPackageJsonDependencyChange(tmpDir, rootSha), false, 'root commit has no parent');

      // Reorder dependency keys + edit scripts only -> false
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'demo',
          version: '1.0.0',
          scripts: { lint: 'eslint .' },
          dependencies: { b: '2.0.0', a: '1.0.0' },
        }, null, 2)
      );
      git(tmpDir, ['add', 'package.json']);
      git(tmpDir, ['commit', '-m', 'chore: scripts and reorder keys']);
      const reorderSha = git(tmpDir, ['rev-parse', 'HEAD']);
      assert.equal(hasPackageJsonDependencyChange(tmpDir, reorderSha), false);

      // Add overrides -> true
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'demo',
          version: '1.0.0',
          scripts: { lint: 'eslint .' },
          dependencies: { b: '2.0.0', a: '1.0.0' },
          overrides: { minimist: '1.2.8' },
        }, null, 2)
      );
      git(tmpDir, ['add', 'package.json']);
      git(tmpDir, ['commit', '-m', 'chore(deps): add minimist override']);
      const overrideSha = git(tmpDir, ['rev-parse', 'HEAD']);
      assert.equal(hasPackageJsonDependencyChange(tmpDir, overrideSha), true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
