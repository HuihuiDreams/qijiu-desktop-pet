const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('pomodoro window files exist and use strict local assets', () => {
  const html = readSource('src/pomodoro.html');

  assert.match(html, /pomodoro\.css/);
  assert.match(html, /pomodoroWindow\.js/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /style-src 'self'/);
  assert.equal(html.includes('unsafe-inline'), false);
});

test('pomodoro window exposes the expected UI states and controls', () => {
  const html = readSource('src/pomodoro.html');

  for (const id of [
    'pomodoro-panel',
    'pomodoro-pin',
    'pomodoro-close',
    'pomodoro-setup',
    'pomodoro-running',
    'pomodoro-completed',
    'pomodoro-minutes',
    'pomodoro-start',
    'pomodoro-stop',
    'pomodoro-finish',
    'pomodoro-running-cultivate',
    'pomodoro-complete-kiss',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} should exist`);
  }

  assert.equal(html.includes('id="pomodoro-running-yueqi"'), false);
  assert.equal(html.includes('id="pomodoro-running-shenjiu"'), false);
  assert.equal(html.includes('id="pomodoro-complete-yueqi"'), false);
  assert.equal(html.includes('id="pomodoro-complete-shenjiu"'), false);
  assert.equal(html.includes('<figcaption'), false);
});

test('pomodoro reuses the shared panel design class and tokens', () => {
  const html = readSource('src/pomodoro.html');
  const indexCss = readSource('src/index.css');
  const css = readSource('src/pomodoro.css');

  assert.match(html, /class="[^"]*xianxia-panel[^"]*"/);
  assert.match(indexCss, /\.xianxia-panel/);
  assert.match(indexCss, /var\(--panel-bg\)/);
  assert.match(indexCss, /var\(--panel-border\)/);
  assert.match(indexCss, /var\(--panel-shadow\)/);
  assert.match(css, /\.pomodoro-panel/);
});

test('pomodoro CSS keeps the English title compact in the small window', () => {
  const css = readSource('src/pomodoro.css');

  assert.match(css, /html\[lang="en"\] \.pomodoro-titlebar>span/);
  assert.match(css, /white-space:\s*nowrap/);
  assert.match(css, /text-overflow:\s*ellipsis/);
});

test('pomodoro renderer uses safe DOM APIs for dynamic text and images', () => {
  const source = readSource('src/pomodoroWindow.js');

  assert.equal(source.includes('innerHTML'), false);
  assert.match(source, /textContent/);
  assert.match(source, /setPetImage/);
  assert.match(source, /pet-asset:\/\/skin\/default\/cultivate\.webp/);
  assert.match(source, /pet-asset:\/\/skin\/default\/kiss\.webp/);
});

test('pomodoro pin button updates optimistically while IPC confirms the window level', () => {
  const source = readSource('src/pomodoroWindow.js');

  assert.match(source, /const nextIsAlwaysOnTop = !currentState\.isAlwaysOnTop/);
  assert.match(source, /renderState\(\{ isAlwaysOnTop: nextIsAlwaysOnTop \}\)/);
  assert.match(source, /pinBtn\.disabled = true/);
  assert.match(source, /setPomodoroAlwaysOnTop(?:\?\.)?\(nextIsAlwaysOnTop\)/);
  assert.match(source, /function isIpcFailure\(result\)/);
  assert.match(source, /if \(isIpcFailure\(result\)\)/);
  assert.match(source, /renderState\(\{ isAlwaysOnTop: !nextIsAlwaysOnTop \}\)/);
  assert.match(source, /pinBtn\.disabled = false/);
});

test('pomodoro tooltip HTML structure uses Popover API and removes static title attributes', () => {
  const html = readSource('src/pomodoro.html');

  // #pomodoro-tooltip has popover="manual" and role="tooltip"
  assert.match(html, /id="pomodoro-tooltip"[^>]*popover="manual"/);
  assert.match(html, /id="pomodoro-tooltip"[^>]*role="tooltip"/);

  // The 4 action buttons have no static title attributes
  for (const buttonId of [
    'pomodoro-pin',
    'pomodoro-close',
    'pomodoro-decrease',
    'pomodoro-increase',
  ]) {
    const buttonTagMatch = html.match(new RegExp(`<button[^>]*id="${buttonId}"[^>]*>`));
    assert.ok(buttonTagMatch, `${buttonId} button tag should exist`);
    const buttonTag = buttonTagMatch[0];
    assert.equal(/\stitle="/.test(buttonTag), false, `${buttonId} must not contain static title attribute`);
    assert.match(buttonTag, /data-custom-tooltip/, `${buttonId} should declare data-custom-tooltip`);
  }
});

test('pomodoro tooltip CSS implements Anchor Positioning and discrete entry/exit transitions', () => {
  const css = readSource('src/pomodoro.css');

  assert.match(css, /position:\s*fixed;/);
  assert.match(css, /position-anchor:\s*--pomodoro-tooltip-anchor;/);
  assert.match(css, /position-area:\s*block-end;/);
  assert.match(css, /position-try-fallbacks:\s*flip-block;/);
  assert.match(css, /inset:\s*auto;/);
  assert.match(css, /margin:\s*6px\s*0;/);
  assert.match(css, /\.pomodoro-tooltip:popover-open/);
  assert.match(css, /@starting-style\s*\{/);
  assert.match(css, /transition-property:\s*[^;]*opacity[^;]*transform[^;]*display[^;]*overlay/);
  assert.match(css, /transition-behavior:\s*allow-discrete;/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/);
});

test('pomodoro renderer eliminates getBoundingClientRect and offsetHeight layout thrashing', () => {
  const source = readSource('src/pomodoroWindow.js');

  assert.equal(source.includes('getBoundingClientRect'), false, 'must not call getBoundingClientRect');
  assert.equal(source.includes('offsetHeight'), false, 'must not read offsetHeight');
  assert.equal(source.includes('isUpperHalf'), false, 'must not compute isUpperHalf');
  assert.match(source, /--pomodoro-tooltip-anchor/);
  assert.match(source, /showPopover/);
  assert.match(source, /hidePopover/);
});

test('windowI18n syncs dataset.tooltip and omits native title for custom tooltips', () => {
  const { WindowI18n } = require('../src/utils/windowI18n.js');
  const elements = [
    {
      dataset: { i18nTitle: 'testCustom', customTooltip: 'true' },
      attributes: { 'data-custom-tooltip': '' },
      hasAttribute(name) { return name in this.attributes; },
      setAttribute(name, val) { this.attributes[name] = val; },
      removeAttribute(name) { delete this.attributes[name]; delete this[name]; },
    },
    {
      dataset: { i18nTitle: 'testStandard' },
      attributes: {},
      hasAttribute(name) { return name in this.attributes; },
      setAttribute(name, val) { this.attributes[name] = val; },
      removeAttribute(name) { delete this.attributes[name]; delete this[name]; },
    },
  ];

  const originalWindow = global.window;
  const originalDoc = global.document;
  const originalI18N = global.I18N;

  try {
    global.I18N = {
      zh: {
        ui: {
          testCustom: 'translated_testCustom',
          testStandard: 'translated_testStandard',
        },
      },
    };
    global.window = {};
    global.document = {
      querySelectorAll(selector) {
        if (selector === '[data-i18n-title]') return elements;
        return [];
      },
    };

    WindowI18n.init();
    global.window.updateI18nElements();

    // Custom tooltip element
    assert.equal(elements[0].dataset.tooltip, 'translated_testCustom');
    assert.equal(elements[0].attributes['aria-label'], 'translated_testCustom');
    assert.equal(elements[0].title, undefined, 'Custom tooltip element must not have title attribute');

    // Standard tooltip element
    assert.equal(elements[1].dataset.tooltip, 'translated_testStandard');
    assert.equal(elements[1].attributes['aria-label'], 'translated_testStandard');
    assert.equal(elements[1].title, 'translated_testStandard', 'Standard element must retain title');
  } finally {
    global.window = originalWindow;
    global.document = originalDoc;
    global.I18N = originalI18N;
  }
});

test('pomodoro tooltip interactions: anchorName, Popover API show/hide, and Escape dismissal', async () => {
  const vm = require('node:vm');
  const elements = new Map();

  function makeEl(id, cls = '') {
    const listeners = {};
    return {
      id,
      className: cls,
      style: {},
      dataset: {},
      attributes: {},
      getAttribute(name) { return this.attributes[name] ?? this.dataset[name.replace('data-', '')]; },
      setAttribute(name, val) { this.attributes[name] = val; this[name] = val; },
      removeAttribute(name) { delete this.attributes[name]; delete this[name]; },
      addEventListener(evt, fn) { listeners[evt] = fn; },
      listeners,
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    };
  }

  const tooltip = makeEl('pomodoro-tooltip', 'pomodoro-tooltip');
  tooltip.popoverOpen = false;
  tooltip.showPopover = function() { tooltip.popoverOpen = true; };
  tooltip.hidePopover = function() { tooltip.popoverOpen = false; };
  tooltip.matches = function(sel) { return sel === ':popover-open' ? tooltip.popoverOpen : false; };

  const pin = makeEl('pomodoro-pin', 'pomodoro-icon-button');
  pin.dataset.tooltip = '取消置顶';
  pin.setAttribute('data-custom-tooltip', '');

  const close = makeEl('pomodoro-close', 'pomodoro-icon-button');
  close.dataset.tooltip = '关闭';
  close.setAttribute('data-custom-tooltip', '');

  const dec = makeEl('pomodoro-decrease', 'pomodoro-step-button');
  dec.dataset.tooltip = '减少';
  dec.setAttribute('data-custom-tooltip', '');

  const inc = makeEl('pomodoro-increase', 'pomodoro-step-button');
  inc.dataset.tooltip = '增加';
  inc.setAttribute('data-custom-tooltip', '');

  const allBtns = [pin, close, dec, inc];
  let keydownListener;

  const doc = {
    getElementById(id) {
      if (id === 'pomodoro-tooltip') return tooltip;
      if (id === 'pomodoro-pin') return pin;
      if (id === 'pomodoro-close') return close;
      if (id === 'pomodoro-decrease') return dec;
      if (id === 'pomodoro-increase') return inc;
      return makeEl(id);
    },
    querySelector() { return makeEl('mock-query'); },
    querySelectorAll(sel) {
      if (sel.includes('pomodoro-icon-button')) return allBtns;
      return [];
    },
    addEventListener(evt, fn) {
      if (evt === 'keydown') keydownListener = fn;
    },
  };

  const win = {
    electronAPI: {
      onPomodoroState() {},
    },
    AudioContext: function() {
      return {
        createGain() { return { gain: { setValueAtTime() {} }, connect() {} }; },
        currentTime: 0,
        close() {},
        resume() { return Promise.resolve(); },
      };
    },
  };

  const context = {
    document: doc,
    window: win,
    WindowI18n: { init() {} },
    setTimeout,
    clearTimeout,
    console,
  };

  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/pomodoroWindow.js'), 'utf8'), context);

  // 1. Mouseenter sets anchorName and opens popover with correct content
  pin.listeners.mouseenter();
  assert.equal(pin.style.anchorName, '--pomodoro-tooltip-anchor');
  assert.equal(tooltip.popoverOpen, true);
  assert.equal(tooltip.textContent, '取消置顶');

  // 2. Escape closes tooltip and removes anchorName
  keydownListener({ key: 'Escape' });
  assert.equal(tooltip.popoverOpen, false);
  assert.equal(pin.style.anchorName, '');

  // 3. Focusin shows tooltip on stepper button
  dec.listeners.focusin();
  assert.equal(dec.style.anchorName, '--pomodoro-tooltip-anchor');
  assert.equal(tooltip.popoverOpen, true);
  assert.equal(tooltip.textContent, '减少');

  // 4. Focusout hides tooltip immediately
  dec.listeners.focusout();
  assert.equal(tooltip.popoverOpen, false);
  assert.equal(dec.style.anchorName, '');

  // 5. Hovering button, then moving pointer into tooltip keeps it open (WCAG 1.4.13 Hoverable)
  inc.listeners.mouseenter();
  assert.equal(tooltip.popoverOpen, true);
  inc.listeners.mouseleave(); // triggers 100ms hide timer
  tooltip.listeners.mouseenter(); // cancels hide timer
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(tooltip.popoverOpen, true, 'Tooltip should stay open while mouse is inside it');

  // Leaving tooltip hides it
  tooltip.listeners.mouseleave();
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(tooltip.popoverOpen, false);

  // Preserve positioning until the exit transition has actually finished.
  let finishExit;
  tooltip.getAnimations = () => [{ finished: new Promise((resolve) => { finishExit = resolve; }) }];
  pin.listeners.mouseenter();
  keydownListener({ key: 'Escape' });
  assert.equal(tooltip.popoverOpen, false);
  assert.equal(pin.style.anchorName, '--pomodoro-tooltip-anchor', 'fading tooltip must retain its anchor');
  finishExit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(pin.style.anchorName, '');

  // An old exit completion must not clear a later exit's anchor, even for the same button.
  pin.listeners.mouseenter();
  pin.listeners.focusout();
  const finishOldExit = finishExit;
  pin.listeners.mouseenter();
  pin.listeners.focusout();
  const finishNewExit = finishExit;
  finishOldExit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(pin.style.anchorName, '--pomodoro-tooltip-anchor');
  finishNewExit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(pin.style.anchorName, '');

  // Switching buttons invalidates the old cleanup and ignores stale focusout events.
  pin.listeners.mouseenter();
  pin.listeners.focusout();
  const finishPinExit = finishExit;
  dec.listeners.mouseenter();
  pin.listeners.focusout();
  finishPinExit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tooltip.popoverOpen, true);
  assert.equal(dec.style.anchorName, '--pomodoro-tooltip-anchor');
  dec.listeners.focusout();
  finishExit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(dec.style.anchorName, '');
});


function loadPomodoroWindowForMinutes() {
  const vm = require('node:vm');
  const elements = new Map();
  function makeEl(id) {
    const listeners = {};
    return {
      id,
      value: '',
      style: {},
      dataset: {},
      attributes: {},
      listeners,
      getAttribute(name) { return this.attributes[name]; },
      setAttribute(name, val) { this.attributes[name] = val; },
      removeAttribute(name) { delete this.attributes[name]; },
      addEventListener(evt, fn) { listeners[evt] = fn; },
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    };
  }
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  let stateListener = null;
  const startCalls = [];
  const context = {
    document: {
      getElementById: getEl,
      querySelector: (selector) => getEl(`query:${selector}`),
      querySelectorAll: () => [],
      addEventListener() {},
    },
    window: {
      electronAPI: {
        onPomodoroState(callback) { stateListener = callback; },
        startPomodoro: async (minutes) => {
          startCalls.push(minutes);
          return { success: true, data: { status: 'running', durationMinutes: minutes, remainingMs: minutes * 60000 } };
        },
        setPomodoroAlwaysOnTop: async (enabled) => ({ success: true, data: { isAlwaysOnTop: enabled } }),
      },
    },
    WindowI18n: { init() {} },
    t: (key) => key,
    setTimeout,
    clearTimeout,
    console,
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/pomodoroWindow.js'), 'utf8'), context);
  return {
    input: getEl('pomodoro-minutes'),
    increaseBtn: getEl('pomodoro-increase'),
    decreaseBtn: getEl('pomodoro-decrease'),
    startBtn: getEl('pomodoro-start'),
    pinBtn: getEl('pomodoro-pin'),
    pushState: (state) => stateListener(state),
    startCalls,
  };
}

test('pomodoro idle state pushes do not overwrite minutes the user has edited', async () => {
  const win = loadPomodoroWindowForMinutes();

  win.pushState({ status: 'idle', lastPomodoroMinutes: 25 });
  assert.equal(win.input.value, '25');

  win.input.value = '40';
  win.input.listeners.input();
  // 换肤推送与置顶切换都会重新渲染空闲态
  win.pushState({ status: 'idle', lastPomodoroMinutes: 25, skinId: 'other' });
  await win.pinBtn.listeners.click();
  assert.equal(win.input.value, '40');

  await win.startBtn.listeners.click();
  assert.deepEqual(win.startCalls, [40]);

  // 会话结束回到空闲态后，重新以上次时长回填
  win.pushState({ status: 'idle', lastPomodoroMinutes: 40 });
  assert.equal(win.input.value, '40');
  win.pushState({ status: 'idle', lastPomodoroMinutes: 30 });
  assert.equal(win.input.value, '30');
});

test('pomodoro typed minutes are clamped to the same 1-240 range as the step buttons', async () => {
  const win = loadPomodoroWindowForMinutes();

  win.input.value = '999';
  await win.startBtn.listeners.click();
  win.pushState({ status: 'idle' });
  win.input.value = '0';
  await win.startBtn.listeners.click();

  assert.deepEqual(win.startCalls, [240, 1]);

  // 空输入不按 Number("") === 0 夹紧成 1：步进从 25 起算，启动交给主进程回退默认/上次时长
  win.pushState({ status: 'idle' });
  win.input.value = '';
  win.increaseBtn.listeners.click();
  assert.equal(win.input.value, '30');

  win.input.value = '   ';
  await win.startBtn.listeners.click();
  assert.equal(Number.isNaN(win.startCalls[2]), true);
});

test('PomodoroWindow clamps and centers initial bounds on small cursor-display workArea', () => {
  const POMODORO_WINDOW_PATH = require.resolve('../src/main/windows/PomodoroWindow');
  const originalLoad = Module._load;
  delete require.cache[POMODORO_WINDOW_PATH];

  const windowManager = { pomodoroWindow: null, mainWindow: null };
  let queriedCursor = null;

  class FakeBrowserWindow {
    constructor(options) {
      this.options = options;
      this.webContents = {
        on: () => {},
        setWindowOpenHandler: () => {},
        send: () => {},
      };
    }
    on() {}
    loadFile() {}
    isDestroyed() { return false; }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
  }

  Module._load = function mockLoader(request, parent, isMain) {
    if (parent?.filename === POMODORO_WINDOW_PATH) {
      if (request === 'electron') {
        return {
          app: { focus: () => {} },
          BrowserWindow: FakeBrowserWindow,
          screen: {
            getCursorScreenPoint: () => ({ x: 1650, y: 120 }),
            getDisplayNearestPoint: (pt) => {
              queriedCursor = pt;
              return { workArea: { x: 1600, y: 40, width: 300, height: 420 } };
            },
          },
          ipcMain: { handle: () => {}, on: () => {} },
        };
      }
      if (request === './WindowManager') return windowManager;
      if (request === '../services/IpcSenderAuthorization') {
        return { isSenderMainWindow: () => true, isSenderWindow: () => true };
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const PomodoroWindow = require(POMODORO_WINDOW_PATH);
    PomodoroWindow.init({
      sendPomodoroState: () => {},
      stopPomodoroSession: () => {},
      getPomodoroSnapshot: () => ({}),
    });

    const bounds = PomodoroWindow.getInitialPomodoroWindowBounds();
    assert.deepEqual(queriedCursor, { x: 1650, y: 120 });
    assert.deepEqual(bounds, {
      width: 300,
      height: 360,
      x: 1600,
      y: 70,
    });

    const win = PomodoroWindow.createPomodoroWindow();
    assert.equal(win.options.width, 300);
    assert.equal(win.options.height, 360);
    assert.equal(win.options.x, 1600);
    assert.equal(win.options.y, 70);
    assert.equal(win.options.show, false);
    assert.equal(win.options.webPreferences.backgroundThrottling, false);
    assert.equal(win.options.webPreferences.autoplayPolicy, 'no-user-gesture-required');
  } finally {
    Module._load = originalLoad;
    delete require.cache[POMODORO_WINDOW_PATH];
  }
});

test('PomodoroService.sendPomodoroState skips send when webContents is destroyed', () => {
  const { WindowManager } = require('../src/main/windows/WindowManager');
  const POMODORO_SERVICE_PATH = require.resolve('../src/main/services/PomodoroService');
  delete require.cache[POMODORO_SERVICE_PATH];
  const PomodoroService = require(POMODORO_SERVICE_PATH);

  let sendCalls = 0;
  const windowManager = new WindowManager();
  windowManager.pomodoroWindow = {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => true,
      send: () => { sendCalls += 1; },
    },
  };
  PomodoroService.init({
    windowManager,
    resolvePomodoroAsset: () => '',
    getCurrentSkinId: () => 'default',
    isPomodoroAlwaysOnTop: () => true,
    getStore: () => null,
  });

  assert.doesNotThrow(() => PomodoroService.sendPomodoroState());
  assert.equal(sendCalls, 0);
  delete require.cache[POMODORO_SERVICE_PATH];
});

test('pomodoro renderer hides tooltip on state transition and handles IPC errors without unhandled rejections', async () => {
  const vm = require('node:vm');
  const elements = new Map();
  let popoverOpen = false;
  let hidePopoverCalls = 0;

  function makeEl(id) {
    if (elements.has(id)) return elements.get(id);
    const classes = new Set();
    const attrs = new Map();
    const listeners = {};
    const el = {
      id,
      value: '25',
      textContent: '',
      dataset: {},
      style: { anchorName: '--pomodoro-tooltip-anchor' },
      classList: {
        toggle: (cls, force) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
        contains: (cls) => classes.has(cls),
      },
      listeners,
      addEventListener: (event, fn) => { listeners[event] = fn; },
      setAttribute: (k, v) => attrs.set(String(k), String(v)),
      getAttribute: (k) => attrs.get(String(k)) ?? null,
      removeAttribute: (k) => attrs.delete(String(k)),
      matches: (sel) => sel === ':popover-open' && popoverOpen,
      showPopover: () => { popoverOpen = true; },
      hidePopover: () => {
        popoverOpen = false;
        hidePopoverCalls += 1;
      },
      getAnimations: () => [],
      scrollIntoView: () => {},
    };
    elements.set(id, el);
    return el;
  }

  let localeInitCb = null;
  let stopResult = { success: false, error: 'IPC_ERROR' };
  const consoleErrors = [];
  const context = {
    document: {
      getElementById: (id) => makeEl(id),
      querySelector: (sel) => makeEl(`query:${sel}`),
      querySelectorAll: () => [makeEl('pomodoro-pin')],
      addEventListener: () => {},
    },
    window: {
      electronAPI: {
        onPomodoroState: () => {},
        getPomodoroState: async () => ({ success: false, error: 'DENIED' }),
        startPomodoro: async () => { throw new Error('start failed'); },
        stopPomodoro: async () => stopResult,
        setPomodoroAlwaysOnTop: async () => ({ success: true, data: { isAlwaysOnTop: true } }),
      },
    },
    WindowI18n: { init: (cb) => { localeInitCb = cb; } },
    t: (k) => k,
    setTimeout,
    clearTimeout,
    console: { ...console, error: (...args) => consoleErrors.push(args.map(String).join(' ')) },
  };

  vm.runInNewContext(readSource('src/pomodoroWindow.js'), context);
  const startBtn = elements.get('pomodoro-start');
  const stopBtn = elements.get('pomodoro-stop');
  const pinBtn = elements.get('pomodoro-pin');

  // Show tooltip on pin button, then transition state setup -> running via direct stop/push?
  // First trigger failed refreshState & rejected startPomodoro (must not throw)
  await localeInitCb();
  await startBtn.listeners.click();
  await stopBtn.listeners.click();
  assert.equal(consoleErrors.length, 1);
  assert.match(consoleErrors[0], /Failed to start pomodoro/);

  // Simulate open tooltip before status changes from running -> setup
  pinBtn.dataset.tooltip = 'Pin';
  pinBtn.listeners.mouseenter();
  stopResult = { success: true, data: { status: 'running', durationMinutes: 25, remainingMs: 1500000 } };
  await stopBtn.listeners.click();
  stopResult = { success: true, data: { status: 'idle', lastPomodoroMinutes: 25 } };
  await stopBtn.listeners.click();
  assert.ok(hidePopoverCalls >= 1, 'state transitions must dismiss stale tooltips');
});

function createPomodoroAudioSandbox({ initialState = 'suspended', resumeTime = 0.25 } = {}) {
  const vm = require('node:vm');
  const elements = new Map();
  const audioInstances = [];
  const stateListeners = [];
  const scheduledTimeouts = [];

  function makeEl(id) {
    if (elements.has(id)) return elements.get(id);
    const classes = new Set();
    const attrs = new Map();
    const listeners = {};
    const el = {
      id,
      value: '25',
      textContent: '',
      dataset: {},
      style: {},
      offsetWidth: 100,
      classList: {
        add: (cls) => classes.add(cls),
        remove: (cls) => classes.delete(cls),
        toggle: (cls, force) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
        contains: (cls) => classes.has(cls),
      },
      listeners,
      addEventListener: (event, fn) => { listeners[event] = fn; },
      setAttribute: (k, v) => attrs.set(String(k), String(v)),
      getAttribute: (k) => attrs.get(String(k)) ?? null,
      removeAttribute: (k) => attrs.delete(String(k)),
      matches: () => false,
      getAnimations: () => [],
    };
    elements.set(id, el);
    return el;
  }

  class FakeAudioContext {
    constructor() {
      this.state = initialState;
      this.currentTime = 0;
      this.destination = { id: 'dest' };
      this.events = [];
      this.oscillators = [];
      this.gains = [];
      this._pendingResume = null;
      audioInstances.push(this);
    }

    resume() {
      this.events.push('resume:start');
      return new Promise((resolve) => {
        this._pendingResume = () => {
          this.state = 'running';
          this.currentTime = resumeTime;
          this.events.push('resume:resolved');
          resolve();
        };
      });
    }

    suspend() {
      this.state = 'suspended';
      this.events.push('suspend');
      return Promise.resolve();
    }

    close() {
      this.state = 'closed';
      this.events.push('close');
      return Promise.resolve();
    }

    createGain() {
      const gainEvents = [];
      const node = {
        gain: {
          setValueAtTime: (val, t) => gainEvents.push(['set', val, t]),
          exponentialRampToValueAtTime: (val, t) => gainEvents.push(['ramp', val, t]),
        },
        connect: () => {},
        events: gainEvents,
      };
      this.gains.push(node);
      return node;
    }

    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: { setValueAtTime: () => {} },
        connect: () => {},
        startCalls: [],
        stopCalls: [],
        start: (t) => {
          osc.startCalls.push(t);
          this.events.push(`osc:start:${t}`);
        },
        stop: (t) => {
          osc.stopCalls.push(t);
        },
      };
      this.oscillators.push(osc);
      return osc;
    }
  }

  const win = {
    AudioContext: FakeAudioContext,
    electronAPI: {
      onPomodoroState: (cb) => { stateListeners.push(cb); },
      startPomodoro: async () => ({
        success: true,
        data: { status: 'running', durationMinutes: 25, remainingMs: 1500000, progress: 0 },
      }),
    },
  };

  const context = {
    document: {
      getElementById: (id) => makeEl(id),
      querySelector: (sel) => makeEl(`query:${sel}`),
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    window: win,
    WindowI18n: { init: () => {} },
    t: (k) => k,
    setTimeout: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      scheduledTimeouts.push(entry);
      return entry;
    },
    clearTimeout: (entry) => {
      if (entry) entry.cleared = true;
    },
    console,
    module: { exports: {} },
  };
  context.exports = context.module.exports;

  vm.runInNewContext(readSource('src/pomodoroWindow.js'), context);
  return {
    elements,
    audioInstances,
    stateListeners,
    scheduledTimeouts,
    exports: context.module.exports,
  };
}

test('playMeditationChime waits for suspended AudioContext.resume() before scheduling oscillators', async () => {
  const { audioInstances, scheduledTimeouts, exports } = createPomodoroAudioSandbox({
    initialState: 'suspended',
    resumeTime: 0.25,
  });

  exports.playMeditationChime();
  assert.equal(audioInstances.length, 1);
  const ctx = audioInstances[0];

  assert.equal(ctx.oscillators.length, 0);
  // resume 完成前先登记 10000ms 安全兜底定时器，不提前启动 3800ms 截断计时
  const safetyTimers = scheduledTimeouts.filter((t) => t.ms === 10000 && !t.cleared);
  assert.equal(safetyTimers.length, 1);
  assert.equal(scheduledTimeouts.filter((t) => t.ms === 3800 && !t.cleared).length, 0);

  ctx._pendingResume();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(safetyTimers[0].cleared, true, 'strike() must clear the initial safety timer');
  const closeTimers = scheduledTimeouts.filter((t) => t.ms === 3800 && !t.cleared);
  assert.equal(closeTimers.length, 1, 'strike() must arm the 3800ms close timer only after resume()');
  assert.equal(ctx.oscillators.length, 4);
  for (const osc of ctx.oscillators) {
    assert.ok(osc.startCalls[0] >= 0.29 - 1e-6, `oscillator must start after resumed currentTime + buffer, got ${osc.startCalls[0]}`);
  }
  closeTimers[0].fn();
  assert.equal(ctx.state, 'closed');
});

test('playMeditationChime closes AudioContext when resume() rejects', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const sandbox = createPomodoroAudioSandbox({ initialState: 'suspended' });
    const OrigCtx = sandbox.exports ? null : null;
    void OrigCtx;
    // Test via custom sandbox with rejecting resume
    const events = [];
    const scheduledTimeouts = [];
    const vm = require('node:vm');
    const makeEl = (id) => ({
      id,
      value: '25',
      textContent: '',
      style: {},
      dataset: {},
      attributes: {},
      listeners: {},
      classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
      addEventListener(type, fn) { this.listeners[type] = fn; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] ?? null; },
      removeAttribute(k) { delete this.attributes[k]; },
    });
    let createdCtx;
    let rejectResume;
    class RejectingAudioContext {
      constructor() {
        this.state = 'suspended';
        this.currentTime = 0;
        createdCtx = this;
      }
      resume() { return new Promise((_res, rej) => { rejectResume = rej; }); }
      close() { this.state = 'closed'; events.push('closed'); }
    }
    const ctxObj = {
      document: {
        getElementById: (id) => makeEl(id),
        querySelector: (sel) => makeEl(sel),
        querySelectorAll: () => [],
        addEventListener: () => {},
      },
      window: {
        AudioContext: RejectingAudioContext,
        electronAPI: { onPomodoroState: () => {} },
      },
      WindowI18n: { init: () => {} },
      t: (k) => k,
      setTimeout: (fn, ms) => {
        const entry = { fn, ms, cleared: false };
        scheduledTimeouts.push(entry);
        return entry;
      },
      clearTimeout: (entry) => { if (entry) entry.cleared = true; },
      console: { warn: () => {}, error: () => {} },
      module: { exports: {} },
    };
    ctxObj.exports = ctxObj.module.exports;
    vm.runInNewContext(readSource('src/pomodoroWindow.js'), ctxObj);

    ctxObj.module.exports.playMeditationChime();
    assert.equal(scheduledTimeouts[0].ms, 10000);
    rejectResume(new Error('audio device unavailable'));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(scheduledTimeouts[0].cleared, true);
    assert.equal(createdCtx.state, 'closed');
    assert.deepEqual(events, ['closed']);
  } finally {
    console.warn = originalWarn;
  }
});

test('renderPinState updates dataset.i18nTitle and stale refreshState does not overwrite newer pushed state', async () => {
  const vm = require('node:vm');
  let resolveGetState;
  let onStateCb;
  const elements = new Map();
  const ensureEl = (id) => {
    if (!elements.has(id)) {
      const attrs = new Map();
      elements.set(id, {
        id,
        value: '25',
        textContent: '',
        style: {},
        dataset: { i18nTitle: 'pomodoroUnpin' },
        listeners: {},
        classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
        addEventListener(type, fn) { this.listeners[type] = fn; },
        setAttribute(k, v) { attrs.set(String(k), String(v)); },
        getAttribute(k) { return attrs.get(String(k)) ?? null; },
        removeAttribute(k) { attrs.delete(String(k)); },
      });
    }
    return elements.get(id);
  };

  const ctxObj = {
    document: {
      getElementById: (id) => ensureEl(id),
      querySelector: (sel) => ensureEl(sel),
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    window: {
      electronAPI: {
        onPomodoroState: (cb) => { onStateCb = cb; },
        getPomodoroState: () => new Promise((resolve) => { resolveGetState = resolve; }),
      },
    },
    WindowI18n: { init: (cb) => { cb?.(); } },
    t: (k) => k,
    setTimeout,
    clearTimeout,
    console,
    module: { exports: {} },
  };
  ctxObj.exports = ctxObj.module.exports;
  vm.runInNewContext(readSource('src/pomodoroWindow.js'), ctxObj);

  const pinBtn = ensureEl('pomodoro-pin');
  const timerEl = ensureEl('pomodoro-timer');

  // Push newer running state while initial refreshState() is still pending
  onStateCb({ status: 'running', durationMinutes: 25, remainingMs: 1200000, progress: 0.2, isAlwaysOnTop: false });
  assert.equal(pinBtn.dataset.i18nTitle, 'pomodoroPin');
  assert.equal(timerEl.textContent, '20:00');

  // Stale refreshState() resolves afterwards -> must be ignored
  resolveGetState({ success: true, data: { status: 'idle', durationMinutes: 45, remainingMs: 2700000, progress: 0, isAlwaysOnTop: true } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(timerEl.textContent, '20:00');
  assert.equal(pinBtn.dataset.i18nTitle, 'pomodoroPin');
});

test('playMeditationChime schedules immediately when AudioContext is already running', () => {
  const { audioInstances, exports } = createPomodoroAudioSandbox({ initialState: 'running' });

  exports.playMeditationChime();

  assert.equal(audioInstances.length, 1);
  assert.equal(audioInstances[0].oscillators.length, 4);
  assert.ok(!audioInstances[0].events.includes('resume:start'));
});

test('clicking pomodoro-start no longer creates an AudioContext; completion plays the chime', async () => {
  const { elements, audioInstances, stateListeners, scheduledTimeouts } = createPomodoroAudioSandbox({
    initialState: 'suspended',
    resumeTime: 0.5,
  });

  await elements.get('pomodoro-start').listeners.click();
  assert.equal(audioInstances.length, 0, 'start click must not prime a long-lived AudioContext');

  stateListeners[0]({ status: 'completed', durationMinutes: 25, remainingMs: 0, progress: 1 });
  const ceremonyTimer = scheduledTimeouts.find((t) => t.ms === 220 && !t.cleared);
  assert.ok(ceremonyTimer, 'completion must schedule the 220ms ceremony chime timer');
  ceremonyTimer.fn();

  assert.equal(audioInstances.length, 1);
  audioInstances[0]._pendingResume();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(audioInstances[0].oscillators.length, 4);
});

test('leaving completed status or firing pagehide cancels the pending 220ms ceremony chime', () => {
  const vm = require('node:vm');
  const { audioInstances, stateListeners, scheduledTimeouts } = createPomodoroAudioSandbox({
    initialState: 'running',
  });

  stateListeners[0]({ status: 'completed', durationMinutes: 25, remainingMs: 0, progress: 1 });
  const firstTimer = scheduledTimeouts.find((t) => t.ms === 220);
  assert.ok(firstTimer);
  assert.equal(firstTimer.cleared, false);

  // Switch back to running before 220ms elapses -> timer cleared and callback guarded
  stateListeners[0]({ status: 'running', durationMinutes: 25, remainingMs: 1000, progress: 0.9 });
  assert.equal(firstTimer.cleared, true);
  firstTimer.fn();
  assert.equal(audioInstances.length, 0, 'chime must not play after leaving completed status');

  // Verify pagehide cancels an active pending timer
  const winListeners = {};
  const elements = new Map();
  const makeEl = (id) => {
    if (!elements.has(id)) {
      const attrs = new Map();
      elements.set(id, {
        id,
        value: '25',
        textContent: '',
        style: {},
        dataset: {},
        listeners: {},
        classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
        addEventListener(type, fn) { this.listeners[type] = fn; },
        setAttribute(k, v) { attrs.set(String(k), String(v)); },
        getAttribute(k) { return attrs.get(String(k)) ?? null; },
        removeAttribute(k) { attrs.delete(String(k)); },
      });
    }
    return elements.get(id);
  };
  let onStateCb;
  const pagehideTimers = [];
  const pagehideAudios = [];
  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      pagehideAudios.push(this);
    }
  }
  const ctxObj = {
    document: {
      getElementById: (id) => makeEl(id),
      querySelector: (sel) => makeEl(`query:${sel}`),
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    window: {
      AudioContext: FakeAudioContext,
      addEventListener: (type, fn) => { winListeners[type] = fn; },
      electronAPI: { onPomodoroState: (cb) => { onStateCb = cb; } },
    },
    WindowI18n: { init: () => {} },
    t: (k) => k,
    setTimeout: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      pagehideTimers.push(entry);
      return entry;
    },
    clearTimeout: (entry) => { if (entry) entry.cleared = true; },
    console,
    module: { exports: {} },
  };
  ctxObj.exports = ctxObj.module.exports;
  vm.runInNewContext(readSource('src/pomodoroWindow.js'), ctxObj);

  onStateCb({ status: 'completed', durationMinutes: 25, remainingMs: 0, progress: 1 });
  const pending = pagehideTimers.find((t) => t.ms === 220);
  assert.ok(pending);
  assert.equal(pending.cleared, false);
  assert.equal(typeof winListeners.pagehide, 'function');

  winListeners.pagehide();
  assert.equal(pending.cleared, true);
  assert.equal(pagehideAudios.length, 0);
});
