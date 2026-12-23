const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const indexCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.css'), 'utf8');
const statusCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'status.css'), 'utf8');

test('status.css includes focus-visible styling for .status-close button', () => {
  const statusCloseFocusRule = statusCss.match(/\.status-close:focus-visible\s*\{[^}]+\}/s)?.[0] || '';
  
  assert.match(statusCloseFocusRule, /outline:\s*2px solid/);
  assert.match(statusCloseFocusRule, /outline-offset:\s*2px/);
});

test('index.css does not include legacy status-panel rules', () => {
  assert.doesNotMatch(indexCss, /\.status-panel\b/);
  assert.doesNotMatch(indexCss, /\.status-panel-header\b/);
  assert.doesNotMatch(indexCss, /\.status-close\b/);
  assert.doesNotMatch(indexCss, /\.pet-status-/);
  assert.doesNotMatch(indexCss, /\.status-pet-icon\b/);
  assert.doesNotMatch(indexCss, /panelSlideIn/);
});


test('xianxia-panel centralizes panel decoration across windows', () => {
  assert.match(indexCss, /\.xianxia-panel\s*\{/);
  assert.match(indexCss, /\.xianxia-panel::before,\s*\.xianxia-panel::after\s*\{/);
  assert.match(indexCss, /\.xianxia-panel::before\s*\{/);
  assert.match(indexCss, /\.xianxia-panel::after\s*\{/);

  const pomodoroCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'pomodoro.css'), 'utf8');
  const settingsCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'settings.css'), 'utf8');

  // Ensure individual panel styles no longer define ::before / ::after decorations
  assert.doesNotMatch(statusCss, /\.status-panel::before/);
  assert.doesNotMatch(pomodoroCss, /\.pomodoro-panel::before/);
  assert.doesNotMatch(settingsCss, /\.settings-panel::before/);
});

test('index.css uses var(--pet-size, 96px) for .pet-body dimensions and font-size', () => {
  const petBodyRule = indexCss.match(/(?:^|\n)\.pet-body\s*\{[^}]+\}/)?.[0] || '';
  assert.match(petBodyRule, /width:\s*var\(--pet-size,\s*96px\);/);
  assert.match(petBodyRule, /height:\s*var\(--pet-size,\s*96px\);/);
  assert.match(petBodyRule, /font-size:\s*calc\(var\(--pet-size,\s*96px\)\s*\/\s*2\);/);
});

test('index.css modernizes alpha color tokens using CSS Relative Color syntax', () => {
  // Jade derived tokens
  assert.match(indexCss, /--color-jade-glow:\s*rgb\(from\s+var\(--color-jade\)\s+r\s+g\s+b\s*\/\s*0\.45\);/);
  assert.match(indexCss, /--color-jade-mist:\s*rgb\(from\s+var\(--color-jade\)\s+r\s+g\s+b\s*\/\s*0\.15\);/);

  // Gold derived tokens
  assert.match(indexCss, /--color-gold-glow:\s*rgb\(from\s+var\(--color-gold\)\s+r\s+g\s+b\s*\/\s*0\.45\);/);

  // Crimson derived tokens
  assert.match(indexCss, /--color-crimson-soft:\s*rgb\(from\s+var\(--color-crimson\)\s+r\s+g\s+b\s*\/\s*0\.2\);/);

  // Ink derived tokens
  assert.match(indexCss, /--color-ink-faint:\s*rgb\(from\s+var\(--color-ink\)\s+r\s+g\s+b\s*\/\s*0\.08\);/);

  // Glow shadow tokens
  assert.match(indexCss, /--shadow-glow-jade:\s*0\s+0\s+12px\s+rgb\(from\s+var\(--color-jade\)\s+r\s+g\s+b\s*\/\s*0\.45\);/);
  assert.match(indexCss, /--shadow-glow-gold:\s*0\s+0\s+12px\s+rgb\(from\s+var\(--color-gold\)\s+r\s+g\s+b\s*\/\s*0\.45\);/);

  // Yueqi glow and primary CTA derived tokens
  assert.match(indexCss, /--color-yueqi-glow:\s*rgb\(from\s+var\(--color-yueqi\)\s+r\s+g\s+b\s*\/\s*0\.3\);/);
  assert.match(indexCss, /--btn-primary-bg:\s*linear-gradient\(135deg,\s*rgb\(from\s+var\(--color-jade\)\s+r\s+g\s+b\s*\/\s*0\.92\),\s*rgb\(from\s+var\(--color-gold\)\s+r\s+g\s+b\s*\/\s*0\.62\)\);/);
  assert.match(indexCss, /--btn-primary-border:\s*1px\s+solid\s+rgb\(from\s+var\(--color-jade-deep\)\s+r\s+g\s+b\s*\/\s*0\.34\);/);
  assert.match(indexCss, /--btn-primary-text:\s*#162a22;/);
  assert.match(indexCss, /--btn-primary-shadow:\s*0\s+4px\s+10px\s+rgb\(from\s+var\(--color-jade-deep\)\s+r\s+g\s+b\s*\/\s*0\.18\)/);
  assert.match(indexCss, /--btn-primary-shadow-hover:\s*0\s+6px\s+14px\s+rgb\(from\s+var\(--color-jade-deep\)\s+r\s+g\s+b\s*\/\s*0\.25\)/);

  // Solid tokens remain untouched
  assert.match(indexCss, /--color-jade-deep:\s*#3d8b6b;/);
  assert.match(indexCss, /--color-shenjiu-light:\s*#b8e4d0;/);
  assert.match(indexCss, /--color-shenjiu-dark:\s*#4a9e7a;/);
  assert.match(indexCss, /--color-ink-light:\s*#546a7b;/);
});

test('index.css bundles Charm & Cormorant Garamond OFL fonts and refines en/zh typography', () => {
  const fontDir = path.join(__dirname, '..', 'src', 'assets', 'fonts');
  for (const file of ['Charm-Subset.woff2', 'CormorantGaramond-Subset.woff2']) {
    assert.ok(fs.statSync(path.join(fontDir, file)).size > 0, `${file} should be bundled`);
  }
  for (const license of ['Charm-OFL.txt', 'CormorantGaramond-OFL.txt', 'MaShanZheng-OFL.txt', 'ShipporiMincho-OFL.txt']) {
    const content = fs.readFileSync(path.join(fontDir, license), 'utf8');
    assert.match(content, /SIL Open Font License, Version 1\.1/);
  }

  assert.match(indexCss, /font-family:\s*'Charm';/);
  assert.match(indexCss, /font-family:\s*'Cormorant Garamond';/);
  assert.match(indexCss, /--font-body:\s*'Noto Serif SC',\s*'Songti SC',\s*'STSong',\s*'Hiragino Sans GB'/);
  assert.match(indexCss, /--font-numeric:\s*'Cormorant Garamond'/);
  assert.match(indexCss, /html\[lang="en"\],\s*html\[data-locale="en"\]\s*\{[^}]*--font-display:\s*'Charm'/s);
});


test('index.css defines shared sub-window chrome dimension and focus-ring tokens', () => {
  assert.match(indexCss, /--window-shell-padding:\s*8px;/);
  assert.match(indexCss, /--window-title-size:\s*18px;/);
  assert.match(indexCss, /--window-icon-btn-size:\s*28px;/);
  assert.match(indexCss, /--window-icon-btn-radius:\s*8px;/);
  assert.match(indexCss, /--window-icon-size:\s*16px;/);
  assert.match(indexCss, /--focus-ring-color:\s*rgb\(from\s+var\(--color-jade\)\s+r\s+g\s+b\s*\/\s*0\.75\);/);
});


