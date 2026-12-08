const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test.afterEach(() => {
  delete global.window;
  delete global.document;
  delete global.I18N;
  delete global.DIALOGUES;
});

test('dialogues init falls back without throwing when I18N is absent', () => {
  const context = {
    window: {},
  };
  vm.createContext(context);

  vm.runInContext(readSource('src/data/dialogues.js'), context);
  assert.doesNotThrow(() => vm.runInContext("initDialogues('en')", context));
  assert.ok(Array.isArray(context.window.DIALOGUES.greet.yueqi));
  assert.equal(context.window.DIALOGUES.greet.yueqi[0], '小九，你也在这里。');
  assert.ok(Array.isArray(context.window.DIALOGUES.weather_windy.yueqi));
  assert.ok(Array.isArray(context.window.DIALOGUES.weather_thunderstorm.shenjiu));
});

test('I18nHelpers.translateUi falls back locale -> zh -> key without throwing when I18N is undeclared', () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  delete global.I18N;
  const { I18nHelpers } = require('../src/i18nHelpers');

  // I18N 全局未声明时：getI18nDictionaries 安全返回 null，translateUi 回退到 key 本身
  assert.equal(I18nHelpers.getI18nDictionaries(), null);
  assert.doesNotThrow(() => I18nHelpers.translateUi('greet', 'en'));
  assert.equal(I18nHelpers.translateUi('greet', 'en'), 'greet');
  assert.deepEqual(I18nHelpers.getI18nUi('en'), {});
});

test('I18nHelpers.translateUi resolves locale dictionary before falling back to zh, then key', () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  global.I18N = {
    zh: { ui: { greet: '你好', zhOnly: '仅中文文案' } },
    en: { ui: { greet: 'Hello' } },
  };
  const { I18nHelpers } = require('../src/i18nHelpers');

  // 1. locale 字典命中
  assert.equal(I18nHelpers.translateUi('greet', 'en'), 'Hello');
  // 2. locale 字典缺失该 key，回退到 zh 字典
  assert.equal(I18nHelpers.translateUi('zhOnly', 'en'), '仅中文文案');
  // 3. zh 字典也没有该 key，回退到 key 本身
  assert.equal(I18nHelpers.translateUi('missingEverywhere', 'en'), 'missingEverywhere');
  // getI18nUi 遵循同样的 locale -> zh 回退顺序
  assert.deepEqual(I18nHelpers.getI18nUi('en'), { greet: 'Hello' });
  assert.deepEqual(I18nHelpers.getI18nUi('ja'), { greet: '你好', zhOnly: '仅中文文案' });

  delete global.I18N;
});

test("applyI18n returns immediately without error when window.t is falsy", () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  const { I18nHelpers } = require('../src/i18nHelpers');
  global.window = { t: null };
  assert.doesNotThrow(() => I18nHelpers.applyI18n());
  delete global.window;
});

test("applyI18n updates DOM elements with [data-i18n], sets html lang and data-locale", () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  const { I18nHelpers } = require('../src/i18nHelpers');
  
  const fakeElement = { dataset: { i18n: 'greet' }, textContent: '' };
  const fakeHtmlElement = { setAttribute(k, v) { this[k] = v; } };
  
  global.window = { 
    t: (key) => key === 'greet' ? 'Hello' : key,
    __currentLocale: 'en'
  };
  global.document = {
    querySelectorAll: (selector) => {
      if (selector === '[data-i18n]') return [fakeElement];
      return [];
    },
    documentElement: fakeHtmlElement
  };

  I18nHelpers.applyI18n();

  assert.equal(fakeElement.textContent, 'Hello');
  assert.equal(fakeHtmlElement.lang, 'en');
  assert.equal(fakeHtmlElement['data-locale'], 'en');

  delete global.window;
  delete global.document;
});

test("applyI18n falls back to 'zh' as locale when window.__currentLocale is undefined", () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  const { I18nHelpers } = require('../src/i18nHelpers');
  
  const fakeHtmlElement = { setAttribute(k, v) { this[k] = v; } };
  
  global.window = { t: () => '' }; // window.__currentLocale is undefined
  global.document = {
    querySelectorAll: () => [],
    documentElement: fakeHtmlElement
  };

  I18nHelpers.applyI18n();

  assert.equal(fakeHtmlElement.lang, 'zh');
  assert.equal(fakeHtmlElement['data-locale'], 'zh');

  delete global.window;
  delete global.document;
});

test("translateUi uses window.__currentLocale as default when locale parameter is omitted", () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  const { I18nHelpers } = require('../src/i18nHelpers');
  
  global.window = { __currentLocale: 'en' };
  global.I18N = {
    en: { ui: { greet: 'Hello Default' } },
    zh: { ui: { greet: '你好' } }
  };

  assert.equal(I18nHelpers.translateUi('greet'), 'Hello Default');

  delete global.window;
  delete global.I18N;
});

test("getI18nUi returns {} when I18N exists but contains neither the requested locale nor zh", () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  const { I18nHelpers } = require('../src/i18nHelpers');
  
  global.I18N = { ja: { ui: { hello: 'こんにちは' } } };

  assert.deepEqual(I18nHelpers.getI18nUi('en'), {});

  delete global.I18N;
});

test('WindowI18n.init ignores slow initial getLocale() after onLocaleChange has fired', async () => {
  delete require.cache[require.resolve('../src/utils/windowI18n')];
  const { WindowI18n } = require('../src/utils/windowI18n');

  let resolveGetLocale;
  let onLocaleChangeCb;
  const attrs = {};
  global.I18N = {
    zh: { ui: { title: '中文' } },
    ja: { ui: { title: '日本語' } },
  };
  global.document = {
    documentElement: {
      lang: '',
      setAttribute(k, v) { attrs[k] = v; },
    },
    querySelectorAll: () => [],
  };
  global.window = {
    electronAPI: {
      getLocale: () => new Promise((resolve) => { resolveGetLocale = resolve; }),
      onLocaleChange: (cb) => { onLocaleChangeCb = cb; },
    },
  };

  try {
    const customCalls = [];
    WindowI18n.init((locale) => customCalls.push(locale));

    // Live locale change arrives before initial getLocale() resolves
    onLocaleChangeCb('ja');
    assert.equal(WindowI18n.currentLocale, 'ja');
    assert.equal(attrs['data-locale'], 'ja');

    // Stale getLocale() resolves later with 'zh' — must NOT overwrite 'ja'
    resolveGetLocale('zh');
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(WindowI18n.currentLocale, 'ja');
    assert.equal(global.document.documentElement.lang, 'ja');
    assert.equal(attrs['data-locale'], 'ja');
    assert.deepEqual(customCalls, ['ja']);
  } finally {
    WindowI18n.currentLocale = 'zh';
  }
});

test('WindowI18n.init catches rejected getLocale() promise cleanly', async () => {
  delete require.cache[require.resolve('../src/utils/windowI18n')];
  const { WindowI18n } = require('../src/utils/windowI18n');

  let unhandled = false;
  const onUnhandled = () => { unhandled = true; };
  process.once('unhandledRejection', onUnhandled);

  global.document = {
    documentElement: { lang: '', setAttribute() {} },
    querySelectorAll: () => [],
  };
  global.window = {
    electronAPI: {
      getLocale: () => Promise.reject(new Error('ipc disposed')),
      onLocaleChange: () => {},
    },
  };

  try {
    WindowI18n.init();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, false);
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
    WindowI18n.currentLocale = 'zh';
  }
});

test('I18nHelpers.getDialogues follows I18N[locale] -> I18N.zh -> global DIALOGUES -> window.DIALOGUES -> null and updates live', () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  const { I18nHelpers } = require('../src/i18nHelpers');

  assert.equal(I18nHelpers.getDialogues(), null);

  global.window = { __currentLocale: 'en', DIALOGUES: { idle: { yueqi: ['win-fallback'] } } };
  assert.deepEqual(I18nHelpers.getDialogues(), { idle: { yueqi: ['win-fallback'] } });

  global.DIALOGUES = { idle: { yueqi: ['global-fallback'] } };
  assert.deepEqual(I18nHelpers.getDialogues(), { idle: { yueqi: ['global-fallback'] } });

  global.I18N = {
    zh: { ui: { greet: '你好' }, dialogues: { idle: { yueqi: ['中文闲聊'] } } },
    en: { ui: { greet: 'Hello' }, dialogues: { idle: { yueqi: ['English idle'] } } },
    ja: { ui: { greet: 'こんにちは' }, dialogues: { idle: { yueqi: ['日本語の雑談'] } } },
  };

  assert.deepEqual(I18nHelpers.getDialogues(), { idle: { yueqi: ['English idle'] } });

  global.window.__currentLocale = 'ja';
  assert.deepEqual(I18nHelpers.getDialogues(), { idle: { yueqi: ['日本語の雑談'] } });

  global.window.__currentLocale = 'fr';
  assert.deepEqual(I18nHelpers.getDialogues(), { idle: { yueqi: ['中文闲聊'] } });
});

test('single-arg translateUi wrapper tracks live window.__currentLocale switches and prevents fallback arg from overriding locale', () => {
  delete require.cache[require.resolve('../src/i18nHelpers')];
  const { I18nHelpers } = require('../src/i18nHelpers');

  global.window = { __currentLocale: 'zh' };
  global.I18N = {
    zh: { ui: { bubbleRestTooHungry: '太饿了，无法休息…' } },
    en: { ui: { bubbleRestTooHungry: 'Too hungry to rest...' } },
    ja: { ui: { bubbleRestTooHungry: 'お腹が空きすぎて休めない…' } },
  };

  const translateUi = (key) => I18nHelpers.translateUi(key);
  assert.equal(translateUi('bubbleRestTooHungry', 'en-fallback-ignored'), '太饿了，无法休息…');

  global.window.__currentLocale = 'en';
  assert.equal(translateUi('bubbleRestTooHungry', 'zh-fallback-ignored'), 'Too hungry to rest...');

  global.window.__currentLocale = 'ja';
  assert.equal(translateUi('bubbleRestTooHungry'), 'お腹が空きすぎて休めない…');

  // Explicit 2-arg call to translateUi itself still overrides locale
  assert.equal(I18nHelpers.translateUi('bubbleRestTooHungry', 'en'), 'Too hungry to rest...');
});
