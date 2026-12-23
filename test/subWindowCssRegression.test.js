const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function extractRule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)${escaped}\\s*\\{`, 'g');
  let match;
  while ((match = re.exec(css)) !== null) {
    const start = match.index + (match[0].startsWith('\n') ? 1 : 0);
    if (css.slice(0, start).trimEnd().endsWith(',')) continue;
    // 去掉注释，注释里可以提到被替换掉的变量名
    return css.slice(start, css.indexOf('}', start) + 1).replace(/\/\*[\s\S]*?\*\//g, '');
  }
  assert.fail(`${selector} rule must exist`);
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

test('CTA confirm/action buttons use dark ink ink-on-jade contrast (#162a22 >= 4.5:1) via shared tokens and sub-window ARIA follows best practices', () => {
  const indexCss = readSource('src/index.css');
  assert.match(indexCss, /--btn-primary-text:\s*#162a22;/);

  const settingsCss = readSource('src/settings.css');
  const skinSelectorCss = readSource('src/skin-selector.css');
  const pomodoroCss = readSource('src/pomodoro.css');
  const statusCss = readSource('src/status.css');
  for (const [css, selector] of [
    [settingsCss, '.settings-action-button'],
    [settingsCss, '.city-confirm-button'],
    [skinSelectorCss, '.skin-selector-btn-confirm'],
    [pomodoroCss, '.pomodoro-primary-button'],
  ]) {
    const rule = extractRule(css, selector);
    assert.match(rule, /color:\s*var\(--btn-primary-text\);/);
    assert.match(rule, /background:\s*var\(--btn-primary-bg\);/);
    assert.match(rule, /border:\s*var\(--btn-primary-border\);/);
    if (selector === '.pomodoro-primary-button') {
      assert.match(rule, /rgb\(from var\(--color-jade-deep\)/);
    } else {
      assert.match(rule, /box-shadow:\s*var\(--btn-primary-shadow\);/);
    }
  }

  for (const [css, label] of [
    [settingsCss, 'settings.css'],
    [skinSelectorCss, 'skin-selector.css'],
    [pomodoroCss, 'pomodoro.css'],
    [statusCss, 'status.css'],
  ]) {
    assert.match(css, /:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--focus-ring-color\);/s, `${label} focus ring`);
  }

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

test('pomodoro avoids animated drop-shadow in infinite breath loop, uses jade tokens for progress fill, and settings covers slider thumb reduced motion', () => {
  const pomodoroCss = readSource('src/pomodoro.css');
  const breathStart = pomodoroCss.indexOf('@keyframes pomodoroMeditationBreath');
  assert.ok(breathStart >= 0, '@keyframes pomodoroMeditationBreath must exist');
  const breathBody = pomodoroCss.slice(breathStart, pomodoroCss.indexOf('\n}\n', breathStart) + 3);
  assert.doesNotMatch(breathBody, /\bfilter\s*:/);
  assert.match(breathBody, /transform:/);
  assert.match(breathBody, /opacity:/);

  const fillRule = extractRule(pomodoroCss, '.pomodoro-progress-fill');
  assert.match(fillRule, /linear-gradient\(90deg,\s*var\(--color-jade-deep\),\s*var\(--color-jade\)\)/);

  const settingsCss = readSource('src/settings.css');
  const settingsReduced = settingsCss.slice(settingsCss.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(settingsReduced, /\.settings-slider::-webkit-slider-thumb/);
});

test('pomodoro and settings numeric readouts use tabular-nums lining-nums serif tokens without monospace fallbacks', () => {
  const pomodoroCss = readSource('src/pomodoro.css');
  const settingsCss = readSource('src/settings.css');

  for (const [css, selector] of [
    [pomodoroCss, '.pomodoro-timer'],
    [pomodoroCss, '.pomodoro-minutes-input'],
    [settingsCss, '.settings-scale-value'],
  ]) {
    const rule = extractRule(css, selector);
    assert.match(rule, /font-family:\s*var\(--font-numeric\);/);
    assert.match(rule, /font-variant-numeric:\s*tabular-nums lining-nums;/);
  }

  assert.doesNotMatch(pomodoroCss, /JetBrains Mono|Geist Mono/);
  assert.doesNotMatch(settingsCss, /JetBrains Mono|Geist Mono/);
});


test('all four sub-window stylesheets consume shared chrome tokens and statusWindow aligns BODY_PADDING', () => {
  const configs = [
    {
      file: 'src/settings.css',
      titleSelector: '.settings-titlebar',
      btnSelector: '.settings-close-button',
      iconSelector: '.settings-close-icon',
    },
    {
      file: 'src/skin-selector.css',
      titleSelector: '.skin-selector-titlebar',
      btnSelector: '.skin-selector-close',
      iconSelector: '.skin-selector-close svg',
    },
    {
      file: 'src/pomodoro.css',
      titleSelector: '.pomodoro-titlebar',
      btnSelector: '.pomodoro-icon-button',
      iconSelector: '.pomodoro-icon',
    },
    {
      file: 'src/status.css',
      titleSelector: '.status-titlebar',
      btnSelector: '.status-close',
      iconSelector: '.status-close svg',
    },
  ];

  for (const { file, titleSelector, btnSelector, iconSelector } of configs) {
    const css = readSource(file);
    assert.match(extractRule(css, 'body'), /padding:\s*var\(--window-shell-padding\);/, `${file} body`);
    assert.match(extractRule(css, titleSelector), /font-size:\s*var\(--window-title-size\);/, `${file} title`);
    assert.match(extractRule(css, btnSelector), /width:\s*var\(--window-icon-btn-size\);/, `${file} btn width`);
    assert.match(extractRule(css, btnSelector), /height:\s*var\(--window-icon-btn-size\);/, `${file} btn height`);
    if (file === 'src/pomodoro.css') {
      assert.match(extractRule(css, '.pomodoro-icon-button,\n.pomodoro-step-button'), /border-radius:\s*var\(--window-icon-btn-radius\);/);
    } else {
      assert.match(extractRule(css, btnSelector), /border-radius:\s*var\(--window-icon-btn-radius\);/, `${file} btn radius`);
    }
    assert.match(extractRule(css, iconSelector), /width:\s*var\(--window-icon-size\);/, `${file} icon width`);
    assert.match(extractRule(css, iconSelector), /height:\s*var\(--window-icon-size\);/, `${file} icon height`);
  }

  assert.match(readSource('src/statusWindow.js'), /const BODY_PADDING = 16;/);
});

test('settings slider border and city input focus shadow derive alpha colors from the jade token', () => {
  const settingsCss = readSource('src/settings.css');
  const sliderRule = extractRule(settingsCss, '.settings-slider');

  assert.match(sliderRule, /border:\s*1px solid rgb\(from var\(--color-jade\) r g b \/ 0\.45\)/);
  assert.doesNotMatch(sliderRule, /rgba\(110,\s*198,\s*160,\s*0\.45\)/);

  const cityInputFocusRule = extractRule(settingsCss, '.city-input:focus');
  assert.match(cityInputFocusRule, /0 0 0 2px rgb\(from var\(--color-jade\) r g b \/ 0\.4\)/);
  assert.doesNotMatch(cityInputFocusRule, /rgba\(110,\s*198,\s*160,\s*0\.4\)/);
});

test('sub-window live-region status elements collapse out-of-flow on :empty and skin-selector animates entrance', () => {
  const skinCss = readSource('src/skin-selector.css');
  const skinEmptyRule = extractRule(skinCss, '.skin-selector-status:empty');
  assert.doesNotMatch(skinEmptyRule, /display:\s*none/);
  assert.match(skinEmptyRule, /position:\s*absolute;/);
  assert.match(skinEmptyRule, /clip-path:\s*inset\(50%\);/);
  assert.match(skinEmptyRule, /min-height:\s*0;/);

  const settingsCss = readSource('src/settings.css');
  const settingsEmptyRule = extractRule(settingsCss, '.city-status:empty,\n.settings-inline-status:empty');
  assert.doesNotMatch(settingsEmptyRule, /display:\s*none/);
  assert.match(settingsEmptyRule, /position:\s*absolute;/);
  assert.match(settingsEmptyRule, /clip-path:\s*inset\(50%\);/);
  assert.match(settingsEmptyRule, /min-height:\s*0;/);

  assert.match(extractRule(skinCss, '.skin-selector-panel'), /animation:\s*skinSelectorPanelIn\s+0\.34s/);
  assert.match(skinCss, /@keyframes skinSelectorPanelIn\s*\{/);
  const previewRule = extractRule(skinCss, '.skin-card-preview');
  assert.match(previewRule, /radial-gradient\(ellipse\s+56%\s+12%\s+at\s+50%\s+90%/);
  assert.match(previewRule, /radial-gradient\(circle\s+at\s+50%\s+46%/);
});

test('English and Chinese settings tabs and section headings match the display font without faux bold', () => {
  const settingsCss = readSource('src/settings.css');
  const sharedTabRule = extractRule(
    settingsCss,
    'html[lang="en"] .settings-tab,\nhtml[data-locale="en"] .settings-tab,\nhtml[lang="en"] .settings-tab[aria-selected="true"],\nhtml[data-locale="en"] .settings-tab[aria-selected="true"],\nhtml[lang="zh"] .settings-tab,\nhtml[data-locale="zh"] .settings-tab,\nhtml[lang="zh"] .settings-tab[aria-selected="true"],\nhtml[data-locale="zh"] .settings-tab[aria-selected="true"]',
  );
  const zhTabRule = extractRule(
    settingsCss,
    'html[lang="zh"] .settings-tab,\nhtml[data-locale="zh"] .settings-tab,\nhtml[lang="zh"] .settings-tab[aria-selected="true"],\nhtml[data-locale="zh"] .settings-tab[aria-selected="true"]',
  );
  const sharedSectionTitleRule = extractRule(
    settingsCss,
    'html[lang="en"] .settings-section-title,\nhtml[data-locale="en"] .settings-section-title,\nhtml[lang="zh"] .settings-section-title,\nhtml[data-locale="zh"] .settings-section-title',
  );
  const zhSectionTitleRule = extractRule(
    settingsCss,
    'html[lang="zh"] .settings-section-title,\nhtml[data-locale="zh"] .settings-section-title',
  );

  assert.match(sharedTabRule, /font-family:\s*var\(--font-display\);/);
  assert.match(sharedTabRule, /font-size:\s*15px;/);
  assert.match(sharedTabRule, /font-weight:\s*400;/);
  assert.match(sharedTabRule, /letter-spacing:\s*0\.3px;/);
  assert.match(sharedTabRule, /line-height:\s*1\.2;/);
  assert.match(zhTabRule, /letter-spacing:\s*1px;/);

  assert.match(sharedSectionTitleRule, /font-family:\s*var\(--font-display\);/);
  assert.match(sharedSectionTitleRule, /font-size:\s*16px;/);
  assert.match(sharedSectionTitleRule, /font-weight:\s*400;/);
  assert.match(sharedSectionTitleRule, /letter-spacing:\s*0\.3px;/);
  assert.match(sharedSectionTitleRule, /line-height:\s*1\.25;/);
  assert.match(zhSectionTitleRule, /letter-spacing:\s*1px;/);
});
