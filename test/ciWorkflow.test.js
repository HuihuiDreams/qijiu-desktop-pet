'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { collectJsFiles, checkSyntax } = require('../scripts/check-syntax');
const { loadWorkflow } = require('./helpers/workflowScripts');

const { header, jobs } = loadWorkflow('ci.yml');

test('ci.yml runs read-only lightweight checks on main pushes and all-path PRs', () => {
  assert.match(header, /^permissions:\n {2}contents: read$/m);
  assert.doesNotMatch(header, /contents:\s*write/);
  assert.match(header, /^on:\n {2}push:\n {4}branches:\n {6}- main\n {2}pull_request:\n {4}branches:\n {6}- main$/m);
  assert.doesNotMatch(header, /^\s+paths:/m, 'ci.yml must not filter out docs/skills PRs');
  assert.match(header, /^concurrency:\n {2}group: ci-\$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/m);

  assert.deepEqual(Object.keys(jobs), ['verify']);
  const verify = jobs.verify;
  assert.doesNotMatch(verify, /contents:\s*write/);
  assert.match(verify, /runs-on:\s*ubuntu-latest/);
  assert.match(verify, /timeout-minutes:\s*10/);
  assert.match(verify, /uses:\s*actions\/checkout@v6[\s\S]*?persist-credentials:\s*false/);
  assert.match(verify, /uses:\s*actions\/setup-node@v6[\s\S]*?node-version:\s*22[\s\S]*?cache:\s*npm/);

  const commands = [
    'run: npm ci',
    'run: node scripts/check-syntax.js',
    'run: npm run check:adrs',
    'run: npm test',
    'run: npm audit --omit=dev --audit-level=high',
  ];
  let prev = -1;
  for (const cmd of commands) {
    const idx = verify.indexOf(cmd);
    assert.ok(idx > prev, `Expected "${cmd}" in verify job in order`);
    prev = idx;
  }
});

test('collectJsFiles skips hidden and build/output directories', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-syntax-collect-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const create = (rel) => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, 'const ok = 1;\n', 'utf8');
  };

  create('root.js');
  create('src/app.js');
  create('scripts/tool.js');
  create('tools/helper.js');
  create('test/e2e/sample.spec.js');
  create('src/.hidden/skip.js');
  create('src/node_modules/pkg/index.js');
  create('dist/app.js');
  create('playwright-report/report.js');
  create('test-results/res.js');
  create('backups/old.js');
  create('.agents/internal.js');
  create('other/ignored.js');
  create('src/notes.md');

  const collected = collectJsFiles(root).map((p) => path.relative(root, p).replace(/\\/g, '/'));
  assert.deepEqual(collected, [
    'root.js',
    'scripts/tool.js',
    'src/app.js',
    'test/e2e/sample.spec.js',
    'tools/helper.js',
  ]);
});

test('checkSyntax passes valid JS and reports syntax errors', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-syntax-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const goodFile = path.join(root, 'good.js');
  const badFile = path.join(root, 'bad.js');
  fs.writeFileSync(goodFile, 'function hello() { return 42; }\n', 'utf8');
  fs.writeFileSync(badFile, 'function broken( {\n', 'utf8');

  const okRes = checkSyntax([goodFile]);
  assert.equal(okRes.checked, 1);
  assert.deepEqual(okRes.failures, []);

  const failRes = checkSyntax([goodFile, badFile]);
  assert.equal(failRes.checked, 2);
  assert.equal(failRes.failures.length, 1);
  assert.equal(failRes.failures[0].file, badFile);
  assert.match(failRes.failures[0].error, /SyntaxError/);
});
