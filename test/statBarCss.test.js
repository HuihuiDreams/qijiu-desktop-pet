const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const statBarCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'stat-bar.css'), 'utf8');
const indexCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.css'), 'utf8');
const statusCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'status.css'), 'utf8');

test('stat-bar.css centralizes shared status bar styling', () => {
  assert.match(statBarCss, /\.stat-bar\s*\{/);
  assert.match(statBarCss, /\.stat-bar-fill\s*\{/);
  assert.match(statBarCss, /\.stat-bar-fill::after\s*\{/);
  assert.match(statBarCss, /\.stat-bar-fill--affection\s*\{/);
  assert.match(statBarCss, /\.stat-bar-fill--hunger\s*\{/);
  assert.match(statBarCss, /\.stat-bar-fill--qi\s*\{/);
  assert.match(statBarCss, /\.stat-bar-fill--mood\s*\{/);
  assert.match(statBarCss, /\.stat-value\s*\{/);
});

test('status.css and index.css do not duplicate .stat-bar container styling', () => {
  assert.doesNotMatch(statusCss, /\.stat-bar\s*\{[^}]*background:/);
  assert.doesNotMatch(indexCss, /\.stat-bar\s*\{[^}]*background:/);
});

test('stat-bar.css preserves spring transition and ink shimmer while adding reduced-motion query', () => {
  assert.match(statBarCss, /transition:\s*width\s+0\.6s\s+cubic-bezier\(0\.34,\s*1\.56,\s*0\.64,\s*1\);/);
  assert.match(statBarCss, /\.stat-bar-fill::after\s*\{[^}]*linear-gradient/);
  assert.match(statBarCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.stat-bar-fill\s*\{[\s\S]*?transition:\s*none;?[\s\S]*?\}/);
});

test('stat-bar.css derives fill gradients from theme stat tokens instead of hardcoded hex stops', () => {
  for (const stat of ['affection', 'hunger', 'qi', 'mood']) {
    const rule = statBarCss.match(new RegExp(`\\.stat-bar-fill--${stat}\\s*\\{[^}]+\\}`))?.[0] || '';
    assert.ok(rule, `.stat-bar-fill--${stat} rule must exist`);
    assert.match(rule, new RegExp(`color-mix\\(in srgb,\\s*var\\(--color-${stat}\\)`));
  }
});

test('stat-bar.css .stat-value uses classical tabular lining numerals without monospace fallback', () => {
  const rule = statBarCss.match(/\.stat-value\s*\{[^}]+\}/s)?.[0] || '';
  assert.match(rule, /font-family:\s*var\(--font-numeric\);/);
  assert.match(rule, /font-variant-numeric:\s*tabular-nums lining-nums;/);
  assert.doesNotMatch(statBarCss, /JetBrains Mono|Geist Mono/);
});


