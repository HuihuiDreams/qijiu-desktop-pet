const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('settings.css provides reduced-motion coverage for panel entrance, tab transition, transitions, and pulse search', () => {
  const css = readSource('src/settings.css');
  assert.match(
    css,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.settings-panel,[\s\S]*?\.settings-tabpanel:not\(\[hidden\]\)[\s\S]*?animation:\s*none;?[\s\S]*?\}/
  );
  assert.match(
    css,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.city-status--searching[\s\S]*?animation:\s*none;?[\s\S]*?\}/
  );
});

test('pomodoro.css provides reduced-motion coverage for pomodoro panel entrance without duplicate blocks', () => {
  const css = readSource('src/pomodoro.css');
  const blocks = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)/g) || [];
  assert.equal(blocks.length, 3, 'pomodoro.css should have exactly 3 reduced-motion blocks (dial/panel, stamp ceremony, tooltip)');
  const firstReduced = css.slice(
    css.indexOf('@media (prefers-reduced-motion: reduce)'),
    css.indexOf('.pomodoro-timer'),
  );
  assert.match(
    firstReduced,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.pomodoro-panel\s*\{[\s\S]*?animation:\s*none;?[\s\S]*?\.pomodoro-dial-emblem/
  );
  assert.match(
    firstReduced,
    /\.pomodoro-progress-fill,[\s\S]*?\.pomodoro-primary-button,[\s\S]*?\.pomodoro-ghost-button,[\s\S]*?\.pomodoro-icon-button,[\s\S]*?\.pomodoro-step-button\s*\{[\s\S]*?transition:\s*none;/
  );
  assert.match(firstReduced, /\.pomodoro-primary-button:hover\s*\{[\s\S]*?transform:\s*none;/);
});

test('status.css provides reduced-motion coverage for status panel entrance and interactive transitions', () => {
  const css = readSource('src/status.css');
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(
    reduced,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.status-panel\s*\{[\s\S]*?animation:\s*none;?[\s\S]*?\}/
  );
  assert.match(reduced, /\.status-close,\s*\.pet-status-block\s*\{[\s\S]*?transition:\s*none;/);
});

test('skin-selector.css provides reduced-motion coverage for panel entrance and card loading feedback', () => {
  const css = readSource('src/skin-selector.css');
  assert.match(
    css,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.skin-selector-panel,[\s\S]*?\.skin-card--loading\s*\{[\s\S]*?animation:\s*none;?[\s\S]*?\}/
  );
});

test('index.css preserves pet resident animations under reduced motion (locks intentional decision)', () => {
  const css = readSource('src/index.css');
  assert.doesNotMatch(
    css,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.pet-body/
  );
  assert.match(css, /@keyframes walkBounce/);
  assert.match(css, /@keyframes sleepBreath/);
  assert.match(css, /@keyframes workPulse/);
  assert.match(css, /@keyframes interactJoy/);
  assert.match(css, /@keyframes moodFade/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.pet-image[\s\S]*?transition:\s*none;?/);
});

test('update-progress.css provides reduced-motion coverage for sweep animation and fill transition', () => {
  const css = readSource('src/update-progress.css');
  assert.match(
    css,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.checking\s+\.fill[\s\S]*?animation:\s*none;?[\s\S]*?\}/,
  );
});
