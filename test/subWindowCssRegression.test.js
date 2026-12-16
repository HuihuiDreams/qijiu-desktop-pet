const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function extractRule(css, selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} rule must exist`);
  // 去掉注释，注释里可以提到被替换掉的变量名
  return css.slice(start, css.indexOf('}', start) + 1).replace(/\/\*[\s\S]*?\*\//g, '');
}

test('pomodoro tooltip uses the body font instead of the calligraphy display font at 11px', () => {
  const css = readSource('src/pomodoro.css');
  const rule = extractRule(css, '.pomodoro-tooltip');

  assert.match(rule, /font-family:\s*var\(--font-body\)/);
  assert.doesNotMatch(rule, /--font-display/);
  assert.match(rule, /font-size:\s*11px/);
});

test('pomodoro page loads index.css so --font-body is defined', () => {
  const html = readSource('src/pomodoro.html');
  assert.match(html, /<link rel="stylesheet" href="index\.css">/);
  assert.match(readSource('src/index.css'), /--font-body:/);
});

test('update progress sweep animates transform instead of layout-affecting left', () => {
  const css = readSource('src/update-progress.css');
  const keyframes = css.slice(css.indexOf('@keyframes sweep'));
  const body = keyframes.slice(0, keyframes.indexOf('\n}\n') + 3);

  assert.match(body, /transform:\s*translateX\(/);
  assert.doesNotMatch(body, /\bleft\s*:/);
  assert.match(extractRule(css, '.checking .fill'), /left:\s*0/);
});

test('update progress checking state keeps the fill width the sweep keyframes were derived from', () => {
  // translateX 的百分比相对填充自身宽度，换算依据是 38%
  assert.match(readSource('src/update-progress.js'), /mode === 'checking' \? '38%'/);
});

test('CTA confirm/action buttons use dark ink ink-on-jade contrast (#162a22 >= 4.5:1) and sub-window ARIA follows best practices', () => {
  const settingsCss = readSource('src/settings.css');
  assert.match(extractRule(settingsCss, '.settings-action-button'), /color:\s*#162a22;/);
  assert.match(extractRule(settingsCss, '.city-confirm-button'), /color:\s*#162a22;/);
  assert.match(extractRule(readSource('src/skin-selector.css'), '.skin-selector-btn-confirm'), /color:\s*#162a22;/);
  assert.match(extractRule(readSource('src/pomodoro.css'), '.pomodoro-primary-button'), /color:\s*#162a22;/);

  const pomodoroCss = readSource('src/pomodoro.css');
  const rippleKeyframes = pomodoroCss.slice(pomodoroCss.indexOf('@keyframes pomodoroRippleExpand'));
  const rippleBody = rippleKeyframes.slice(0, rippleKeyframes.indexOf('\n}\n') + 3);
  assert.doesNotMatch(rippleBody, /\b(width|height|border-width)\s*:/);
  assert.match(rippleBody, /transform:/);
  assert.match(rippleBody, /opacity:/);

  const pomodoroHtml = readSource('src/pomodoro.html');
  assert.equal(pomodoroHtml.includes('aria-live="polite"'), false);
  assert.match(pomodoroHtml, /id="pomodoro-title"/);
  assert.match(pomodoroHtml, /role="progressbar"\s+aria-labelledby="pomodoro-title"/);
  assert.equal(readSource('src/skin-selector.html').includes('aria-live="polite"'), false);

  const updateHtml = readSource('src/update-progress.html');
  assert.match(updateHtml, /role="progressbar"\s+aria-labelledby="title"/);

  const vm = require('node:vm');
  const barAttrs = new Map([['aria-valuenow', '50']]);
  let onProgressCb = null;
  const elements = {
    wrap: { className: '' },
    title: { textContent: '' },
    message: { textContent: '' },
    fill: { style: { width: '' } },
    bar: {
      setAttribute: (k, v) => barAttrs.set(k, String(v)),
      removeAttribute: (k) => barAttrs.delete(k),
    },
    meta: { textContent: '' },
  };
  vm.runInNewContext(readSource('src/update-progress.js'), {
    document: {
      querySelector: (sel) => (sel === '.wrap' ? elements.wrap : sel === '.bar' ? elements.bar : null),
      getElementById: (id) => elements[id] || null,
    },
    window: {
      updateProgressAPI: { onProgress: (cb) => { onProgressCb = cb; } },
    },
  });

  onProgressCb({ mode: 'checking', title: 'Checking', message: 'Please wait', percent: 0 });
  assert.equal(barAttrs.has('aria-valuenow'), false);
  assert.equal(elements.meta.textContent, '');
  assert.equal(elements.fill.style.width, '38%');

  onProgressCb({ mode: 'downloading', title: 'Downloading', message: 'Halfway', percent: 42.6 });
  assert.equal(barAttrs.get('aria-valuenow'), '43');
  assert.equal(elements.meta.textContent, '43%');
  assert.equal(elements.fill.style.width, '42.6%');
});

test('pomodoro hides native number spinners and effects/skin-selector cover reduced motion', () => {
  const pomodoroCss = readSource('src/pomodoro.css');
  assert.match(pomodoroCss, /\.pomodoro-minutes-input::-webkit-inner-spin-button,\s*\.pomodoro-minutes-input::-webkit-outer-spin-button\s*\{[^}]*-webkit-appearance:\s*none;/s);

  const effectsCss = readSource('src/effects.css');
  const effectsReduced = effectsCss.slice(effectsCss.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(effectsReduced, /\.qi-aura\s*\{[^}]*animation:\s*qiAuraFadeReduced/s);
  assert.match(effectsReduced, /\.interaction-effect\s*\{[^}]*animation:\s*floatFadeReduced/s);

  const skinCss = readSource('src/skin-selector.css');
  const skinReduced = skinCss.slice(skinCss.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(skinReduced, /\.skin-card,\s*\.skin-selector-btn,\s*\.skin-selector-close\s*\{[^}]*transition:\s*none;/s);
  assert.match(skinReduced, /\.skin-card:hover:not\(:disabled\),\s*\.skin-card:focus-visible\s*\{[^}]*transform:\s*none;/s);
});
