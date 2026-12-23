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

test('settings.css uses Good Omens Soho bookshop palette without Qijiu celadon literals and renders scale in Roman serif numerals', () => {
  const css = readSource('src/settings.css');

  const forbiddenQijiuLiterals = [
    /110\s*,\s*198\s*,\s*160/,
    /61\s*,\s*139\s*,\s*107/,
    /232\s*,\s*244\s*,\s*239/,
    /84\s*,\s*106\s*,\s*123/,
    /30\s*,\s*42\s*,\s*54/,
    /#6ec6a0/i,
    /#3d8b6b/i,
    /#e8f4ef/i,
  ];
  for (const pattern of forbiddenQijiuLiterals) {
    assert.doesNotMatch(css, pattern, `settings.css must not retain Qijiu color ${pattern}`);
  }

  const scaleValueRule = extractRule(css, '.settings-scale-value');
  assert.match(scaleValueRule, /font-family:\s*['"]Cinzel['"]/);
  assert.doesNotMatch(scaleValueRule, /--font-display/);
});

function parseCssColor(token) {
  const hex = token.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1];
    return [0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16));
  }
  const [r, g, b, a = 1] = token.match(/^rgba?\(([^)]+)\)$/)[1].split(',').map(Number);
  // 半透明色标按最不利的纯白底合成（子窗口面板底色接近白色，白底时白字对比度最低）
  return [r, g, b].map((c) => c * a + 255 * (1 - a));
}

function contrastRatio(a, b) {
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((c) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('CTA buttons keep the Good Omens gold-to-crimson gradients and reach WCAG AA 4.5:1 at every stop', () => {
  const settingsGradient = 'linear-gradient(135deg, #7d1b22 0%, #92262b 46%, #966c1b 100%)';
  const settingsHoverGradient = 'linear-gradient(135deg, #8c2028 0%, #a12c31 44%, #956d1e 100%)';
  const goldCrimsonGradient = 'linear-gradient(135deg, rgba(137, 108, 27, 0.95), rgba(143, 29, 36, 0.85))';
  const cases = [
    { file: 'src/settings.css', selector: '.settings-action-button', text: '#fffaf0', gradient: settingsGradient },
    { file: 'src/settings.css', selector: '.settings-action-button:hover', text: '#fffaf0', gradient: settingsHoverGradient },
    { file: 'src/settings.css', selector: '.city-confirm-button', text: '#fffaf0', gradient: settingsGradient },
    { file: 'src/settings.css', selector: '.city-confirm-button:hover:not(:disabled)', text: '#fffaf0', gradient: settingsHoverGradient },
    { file: 'src/skin-selector.css', selector: '.skin-selector-btn-confirm', text: '#fff', gradient: goldCrimsonGradient },
    { file: 'src/pomodoro.css', selector: '.pomodoro-primary-button', text: '#fff', gradient: goldCrimsonGradient },
  ];

  for (const { file, selector, text, gradient } of cases) {
    const rule = extractRule(readSource(file), selector);
    assert.ok(rule.includes(`background: ${gradient};`), `${file} ${selector} background`);
    if (!selector.includes(':')) {
      assert.match(rule, new RegExp(`\\bcolor:\\s*${text};`), `${file} ${selector} text color`);
    }
    const stops = gradient.match(/#[0-9a-f]{6}|rgba\([^)]+\)/gi);
    for (const stop of stops) {
      const ratio = contrastRatio(parseCssColor(text), parseCssColor(stop));
      assert.ok(ratio >= 4.5, `${file} ${selector}: ${text} on ${stop} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test('sub-window ARIA semantics and the ripple animation follow best practices', () => {
  const pomodoroCss = readSource('src/pomodoro.css');
  const rippleKeyframes = pomodoroCss.slice(pomodoroCss.indexOf('@keyframes pomodoroRippleExpand'));
  const rippleBody = rippleKeyframes.slice(0, rippleKeyframes.indexOf('\n}\n') + 3);
  assert.doesNotMatch(rippleBody, /\b(width|height|border-width)\s*:/);
  assert.match(rippleBody, /transform:/);
  assert.match(rippleBody, /opacity:/);

  assert.equal(readSource('src/pomodoro.html').includes('aria-live="polite"'), false);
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

test('pomodoro avoids animated drop-shadow in the infinite breath loop and uses tabular lining serif numerals', () => {
  const pomodoroCss = readSource('src/pomodoro.css');
  const breathStart = pomodoroCss.indexOf('@keyframes pomodoroMeditationBreath');
  assert.ok(breathStart >= 0, '@keyframes pomodoroMeditationBreath must exist');
  const breathBody = pomodoroCss.slice(breathStart, pomodoroCss.indexOf('\n}\n', breathStart) + 3);
  assert.doesNotMatch(breathBody, /\bfilter\s*:/);
  assert.match(breathBody, /transform:/);
  assert.match(breathBody, /opacity:/);

  for (const selector of ['.pomodoro-timer', '.pomodoro-minutes-input']) {
    const rule = extractRule(pomodoroCss, selector);
    assert.match(rule, /font-family:\s*var\(--font-numeric\);/);
    assert.match(rule, /font-variant-numeric:\s*tabular-nums lining-nums;/);
  }
  assert.doesNotMatch(pomodoroCss, /JetBrains Mono|Geist Mono/);
  assert.match(readSource('src/index.css'), /--font-numeric:\s*'Cormorant Garamond'/);
});

test('all four sub-window stylesheets consume shared chrome tokens, focus-ring token, and BODY_PADDING 16', () => {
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
    if (file === 'src/settings.css') {
      assert.match(css, /--settings-focus-ring:\s*var\(--focus-ring-color\);/);
    } else {
      assert.match(css, /:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--focus-ring-color\);/s, `${file} focus ring`);
    }
  }

  assert.match(readSource('src/statusWindow.js'), /const BODY_PADDING = 16;/);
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
  assert.match(extractRule(settingsCss, '.settings-scale-value'), /font-variant-numeric:\s*tabular-nums lining-nums;/);
  assert.match(extractRule(settingsCss, '.settings-slider'), /var\(--scale-fill,\s*50%\)/);
  assert.match(settingsCss, /\.settings-suboption\[aria-disabled="true"\]\s+\.settings-segment-button\[aria-pressed="true"\]/);
});

test('English settings tabs and section headings match the display font without faux bold', () => {
  const settingsCss = readSource('src/settings.css');
  const enTabRule = extractRule(
    settingsCss,
    'html[lang="en"] .settings-tab,\nhtml[data-locale="en"] .settings-tab,\nhtml[lang="en"] .settings-tab[aria-selected="true"],\nhtml[data-locale="en"] .settings-tab[aria-selected="true"]',
  );
  const enSectionTitleRule = extractRule(
    settingsCss,
    'html[lang="en"] .settings-section-title,\nhtml[data-locale="en"] .settings-section-title',
  );

  assert.match(enTabRule, /font-family:\s*var\(--font-display\);/);
  assert.match(enTabRule, /font-size:\s*15px;/);
  assert.match(enTabRule, /font-weight:\s*400;/);
  assert.match(enTabRule, /letter-spacing:\s*0\.3px;/);
  assert.match(enTabRule, /line-height:\s*1\.2;/);

  assert.match(enSectionTitleRule, /font-family:\s*var\(--font-display\);/);
  assert.match(enSectionTitleRule, /font-size:\s*16px;/);
  assert.match(enSectionTitleRule, /font-weight:\s*400;/);
  assert.match(enSectionTitleRule, /letter-spacing:\s*0\.3px;/);
  assert.match(enSectionTitleRule, /line-height:\s*1\.25;/);
});
