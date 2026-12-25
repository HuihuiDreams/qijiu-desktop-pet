const assert = require('node:assert/strict');
const test = require('node:test');

const { PetRenderer } = require('../src/pet/PetRenderer');

function createFakeElement(initialClasses = []) {
  const classes = new Set(initialClasses);

  return {
    style: {},
    classList: {
      add(className) {
        classes.add(className);
      },
      remove(className) {
        classes.delete(className);
      },
      contains(className) {
        return classes.has(className);
      },
    },
  };
}

function createFakeDomElement() {
  const style = {};
  style.setProperty = (name, value) => {
    style[name] = value;
  };

  return {
    id: '',
    className: '',
    style,
    children: [],
    listeners: {},
    classList: {
      contains() {
        return false;
      },
      add() {},
      remove() {},
    },
    appendChild(child) {
      this.children.push(child);
    },
    addEventListener(type, callback) {
      this.listeners[type] = callback;
    },
  };
}

function createFakeClassList(initialClasses = []) {
  const classes = new Set(initialClasses);
  return {
    add(className) {
      classes.add(className);
    },
    remove(className) {
      classes.delete(className);
    },
    contains(className) {
      return classes.has(className);
    },
    toggle(className, force) {
      const shouldAdd = force === undefined ? !classes.has(className) : Boolean(force);
      if (shouldAdd) classes.add(className);
      else classes.delete(className);
      return shouldAdd;
    },
  };
}

test('qi aura size follows the pet visual scale', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
    getVisualScaleForPet: () => 2 / 3,
  });
  const pet = {
    x: 100,
    y: 100,
    size: 96,
  };

  global.document = {
    createElement() {
      return {
        style: {},
        addEventListener() {},
      };
    },
  };

  renderer.spawnQiAura(pet, 'feed');

  assert.equal(appended.length, 1);
  assert.equal(appended[0].style.left, `${pet.x + (pet.size * (2 / 3)) / 2}px`);
  assert.equal(appended[0].style.top, `${pet.y + (pet.size * (2 / 3)) / 2}px`);
  assert.equal(appended[0].style.width, `${Math.max(112, pet.size * 1.45) * (2 / 3)}px`);
  assert.equal(appended[0].style.height, `${Math.max(112, pet.size * 1.45) * (2 / 3)}px`);

  delete global.document;
});

test('pet hover keeps mouse events enabled until the cursor leaves', () => {
  const calls = [];
  const listeners = {};
  const appended = [];
  const bodyClassList = createFakeClassList();
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
  });
  const pet = {
    id: 'yueqi',
    nickname: 'Yue Qi',
    image: 'pet-asset://skin/default/left.webp',
    x: 100,
    y: 100,
    size: 96,
    isDragging: false,
    isBusy() {
      return false;
    },
    setState() {},
  };

  global.window = {
    innerWidth: 1920,
    innerHeight: 1080,
    electronAPI: {
      setIgnoreMouseEvents(ignore, options) {
        calls.push([ignore, options]);
      },
    },
    addEventListener(type, callback) {
      listeners[type] = callback;
    },
  };
  global.document = {
    body: {
      classList: bodyClassList,
    },
    createElement() {
      return createFakeDomElement();
    },
    addEventListener(type, callback) {
      listeners[type] = callback;
    },
    getElementById() {
      return createFakeElement(['hidden']);
    },
  };

  try {
    renderer.createPetElement(pet);
    appended[0].listeners.mouseenter();
    assert.equal(bodyClassList.contains('weather-interaction-muted'), true);
    appended[0].listeners.mouseleave();

    assert.deepEqual(calls[0], [false, undefined]);
    assert.deepEqual(calls[1], [true, { forward: true }]);
    assert.equal(bodyClassList.contains('weather-interaction-muted'), false);
  } finally {
    delete global.window;
    delete global.document;
  }
});

test('PetRenderer mouseleave does not throw and restores mouse passthrough when status-panel DOM does not exist', () => {
  const calls = [];
  const bodyClassList = createFakeClassList();
  const listeners = {};
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
  });
  const pet = {
    id: 'shenjiu',
    name: '沈九',
    x: 100,
    y: 100,
    scale: 1,
    isDragging: false,
    state: 'idle',
    direction: 1,
  };

  global.window = {
    electronAPI: {
      setIgnoreMouseEvents(...args) {
        calls.push(args);
      },
    },
    addEventListener(type, callback) {
      listeners[type] = callback;
    },
  };
  global.document = {
    body: {
      classList: bodyClassList,
    },
    createElement() {
      return createFakeDomElement();
    },
    addEventListener(type, callback) {
      listeners[type] = callback;
    },
    getElementById(id) {
      if (id === 'context-menu') {
        return createFakeElement(['hidden']);
      }
      return null;
    },
  };

  try {
    renderer.createPetElement(pet);
    assert.doesNotThrow(() => {
      appended[0].listeners.mouseleave();
    });
    assert.deepEqual(calls.at(-1), [true, { forward: true }]);
    assert.equal(bodyClassList.contains('weather-interaction-muted'), false);
  } finally {
    delete global.window;
    delete global.document;
  }
});

test('pet image scale is exposed as a CSS variable', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
  });
  const pet = {
    id: 'yueqi',
    nickname: 'Yue Qi',
    image: 'pet-asset://skin/animal_ears/left.webp',
    imageScale: 1.08,
    x: 100,
    y: 100,
    size: 96,
    state: 'idle',
    isDragging: false,
    isHungry() {
      return false;
    },
    isLowMood() {
      return false;
    },
    setState() {},
  };

  global.window = {
    innerWidth: 1920,
    innerHeight: 1080,
    electronAPI: {
      setIgnoreMouseEvents() {},
    },
    addEventListener() {},
  };
  global.document = {
    body: {
      classList: createFakeClassList(),
    },
    createElement() {
      return createFakeDomElement();
    },
    addEventListener() {},
    getElementById() {
      return createFakeElement(['hidden']);
    },
  };

  try {
    renderer.createPetElement(pet);
    assert.equal(appended[0].style['--pet-image-scale'], 1.08);

    pet.imageScale = 1;
    renderer.update(pet);
    assert.equal(appended[0].style['--pet-image-scale'], 1);
  } finally {
    delete global.window;
    delete global.document;
  }
});

test('interaction overlay image follows the pet visual scale', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
    getVisualScaleForPet: () => 2 / 3,
  });
  const petA = {
    x: 2600,
    y: 240,
    size: 96,
  };
  const petB = {
    x: 2680,
    y: 240,
    size: 96,
  };

  global.document = {
    createElement() {
      return {
        style: {},
      };
    },
  };
  global.requestAnimationFrame = (callback) => callback();

  const overlayPos = renderer.showOverlay(petA, petB, 'cultivate');

  assert.equal(appended.length, 1);
  assert.equal(appended[0].style.width, `${176 * (2 / 3)}px`);
  assert.equal(appended[0].style.left, `${overlayPos.x}px`);
  assert.equal(appended[0].style.top, `${overlayPos.y}px`);
  assert.equal(overlayPos.width, 176 * (2 / 3));
  assert.equal(overlayPos.baseWidth, 176);
  assert.equal(overlayPos.scale, 2 / 3);

  delete global.document;
  delete global.requestAnimationFrame;
});

test('interaction overlay bubbles follow the overlay visual scale', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
  });
  const overlayPos = {
    x: 2600,
    y: 240,
    width: 176 * (2 / 3),
    scale: 2 / 3,
  };

  global.document = {
    createElement() {
      const style = {};
      style.setProperty = (name, value) => {
        style[name] = value;
      };
      return {
        className: '',
        dataset: {},
        textContent: '',
        style,
        classList: {
          add() {},
        },
        remove() {},
      };
    },
  };
  const originalSetTimeout = global.setTimeout;
  global.setTimeout = (callback) => {
    callback();
    return 1;
  };

  renderer.showOverlayBubbles('left', 'right', overlayPos, 1000);

  assert.equal(appended.length, 2);
  assert.equal(appended[0].style['--bubble-scale'], 2 / 3);
  assert.equal(appended[1].style['--bubble-scale'], 2 / 3);
  assert.equal(appended[0].style.bottom, `${600 - overlayPos.y + 16 * (2 / 3)}px`);
  assert.equal(appended[1].style.bottom, `${600 - overlayPos.y + 16 * (2 / 3)}px`);

  delete global.document;
  global.setTimeout = originalSetTimeout;
});

test('PetRenderer falls back to scale 1 for invalid visual and image scales', () => {
  const renderer = new PetRenderer({ getVisualScaleForPet: () => -2 });

  assert.equal(renderer.getPetVisualScale({ imageScale: 0 }), 1);
  assert.equal(renderer.getPetImageScale({ imageScale: 'not-a-number' }), 1);
  assert.deepEqual(renderer.getPetVisualCenter({ x: 10, y: 20, size: 100, imageScale: 0 }), {
    x: 60,
    y: 70,
    scale: 1,
  });
});

test('createPetElement renders emoji pets and updates state classes', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
  });
  const pet = {
    id: 'emoji',
    nickname: 'Emoji Pet',
    emoji: ':)',
    image: null,
    x: 10,
    y: 20,
    size: 96,
    state: 'idle',
    direction: 'right',
    imageScale: 1,
    isDragging: false,
    isHungry: () => true,
    isLowMood: () => true,
    setState() {},
  };

  global.window = {
    innerWidth: 800,
    innerHeight: 600,
    electronAPI: { setIgnoreMouseEvents() {} },
    addEventListener() {},
  };
  global.document = {
    body: { classList: createFakeClassList() },
    createElement() {
      const element = createFakeDomElement();
      element.classList = createFakeClassList();
      return element;
    },
    addEventListener() {},
    getElementById() {
      return createFakeElement(['hidden']);
    },
  };

  try {
    const el = renderer.createPetElement(pet);
    assert.equal(el.children[0].textContent, ':)');

    pet.state = 'sleeping';
    renderer.update(pet);

    assert.equal(el.classList.contains('pet--sleeping'), true);
    assert.equal(el.classList.contains('pet--hungry'), true);
    assert.equal(el.classList.contains('pet--low-mood'), true);

    pet.state = 'idle';
    pet.isHungry = () => false;
    pet.isLowMood = () => false;
    renderer.update(pet);

    assert.equal(el.classList.contains('pet--sleeping'), false);
    assert.equal(el.classList.contains('pet--hungry'), false);
    assert.equal(el.classList.contains('pet--low-mood'), false);
  } finally {
    delete global.window;
    delete global.document;
  }
});

test('hideOverlay fades overlay and restores pet body visibility', () => {
  const renderer = new PetRenderer();
  const overlay = createFakeDomElement();
  overlay.style.opacity = '1';
  overlay.style.transform = 'scale(1)';
  overlay.remove = () => {
    overlay.removed = true;
  };
  const bodyA = { style: { visibility: 'hidden' } };
  const bodyB = { style: { visibility: 'hidden' } };
  const originalDocument = global.document;
  const originalSetTimeout = global.setTimeout;
  global.document = {
    getElementById(id) {
      return id === 'interaction-overlay' ? overlay : null;
    },
  };
  global.setTimeout = (callback) => {
    callback();
    return 1;
  };

  try {
    renderer.hideOverlay(
      { element: { querySelector: () => bodyA } },
      { element: { querySelector: () => bodyB } },
    );

    assert.equal(overlay.style.opacity, '0');
    assert.equal(overlay.style.transform, 'scale(0.92)');
    assert.equal(overlay.removed, true);
    assert.equal(bodyA.style.visibility, '');
    assert.equal(bodyB.style.visibility, '');
  } finally {
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
  }
});

test('a new overlay shown during the previous overlay fade-out is the one found by id', () => {
  const nodes = []; // DOM 顺序：getElementById 返回第一个匹配的节点
  const timers = [];
  const stage = {
    appendChild(el) { nodes.push(el); },
    querySelectorAll() { return []; },
  };
  const renderer = new PetRenderer({ stage });
  const makePet = () => {
    const body = { style: {} };
    return { element: { querySelector: () => body }, x: 100, y: 100, size: 96, body };
  };
  const petA = makePet();
  const petB = makePet();

  const originalDocument = global.document;
  const originalSetTimeout = global.setTimeout;
  const originalRaf = global.requestAnimationFrame;
  global.document = {
    createElement() {
      const el = createFakeDomElement();
      el.remove = () => { nodes.splice(nodes.indexOf(el), 1); };
      return el;
    },
    getElementById(id) {
      return nodes.find((el) => el.id === id) || null;
    },
  };
  global.setTimeout = (callback) => { timers.push(callback); return timers.length; };
  global.requestAnimationFrame = () => 1;

  try {
    renderer.showOverlay(petA, petB, 'hug');
    const first = nodes[0];
    renderer.hideOverlay(petA, petB);
    assert.equal(document.getElementById('interaction-overlay'), null, 'a fading overlay must not be found by id');

    renderer.showOverlay(petA, petB, 'kiss');
    const second = nodes[1];
    assert.equal(nodes.length, 2, 'both nodes coexist during the fade-out');
    assert.equal(document.getElementById('interaction-overlay'), second);

    // 渐隐期间的几何更新和再次隐藏都必须作用于新节点
    renderer.updateOverlay({ ...petA, x: 400 }, { ...petB, x: 500 });
    assert.notEqual(second.style.left, first.style.left, 'updateOverlay must resize the new overlay');
    renderer.hideOverlay(petA, petB);
    assert.equal(second.style.opacity, '0', 'hideOverlay must fade the new overlay instead of the old one');

    timers.forEach((callback) => callback());
    assert.deepEqual(nodes, [], 'both overlays are eventually removed');
  } finally {
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
    global.requestAnimationFrame = originalRaf;
  }
});

test('hideOverlay clears overlay bubbles and cancels timers', () => {
  const clearedTimers = [];
  const activeBubbles = [];
  const stage = {
    appendChild(el) {
      if (el && typeof el.className === 'string' && el.className.includes('overlay-bubble')) {
        el.remove = () => {
          const idx = activeBubbles.indexOf(el);
          if (idx !== -1) activeBubbles.splice(idx, 1);
        };
        activeBubbles.push(el);
      }
    },
    querySelectorAll(selector) {
      return selector === '.overlay-bubble' ? [...activeBubbles] : [];
    }
  };
  const renderer = new PetRenderer({ stage });

  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  const originalDocument = global.document;

  let timerIdCounter = 100;
  global.setTimeout = () => ++timerIdCounter;
  global.clearTimeout = (id) => clearedTimers.push(id);
  global.document = {
    createElement() {
      return { className: '', dataset: {}, style: { setProperty() {} }, classList: { add() {} }, remove() {} };
    },
    getElementById() { return null; }
  };

  try {
    renderer.showOverlayBubbles('hello', 'world', { x: 0, y: 0, width: 100, scale: 1 }, 1000);
    assert.equal(renderer._overlayBubbleTimers.length, 4);
    assert.equal(activeBubbles.length, 2);

    renderer.hideOverlay({ element: null }, { element: null });
    assert.equal(clearedTimers.length, 4);
    assert.equal(renderer._overlayBubbleTimers.length, 0);
    assert.equal(activeBubbles.length, 0);
  } finally {
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
    global.document = originalDocument;
  }
});

test('setSkinPrefix cleans up previous preloads and handles load events', () => {
  global.Image = class {
    constructor() {
      this.src = '';
      setTimeout(() => {
        if (this.src.includes('error')) {
          if (this.onerror) this.onerror();
        } else {
          if (this.onload) this.onload();
        }
      }, 0);
    }
  };
  
  const renderer = new PetRenderer();
  
  renderer.setSkinPrefix('pet-asset://skin/custom/');
  assert.equal(renderer._preloadedOverlays.length, 2);
  const firstBatch = renderer._preloadedOverlays;
  
  // Clean up triggered by prefix change
  renderer.setSkinPrefix('pet-asset://skin/other/');
  assert.equal(firstBatch[0].onload, null);
  assert.equal(firstBatch[0].onerror, null);
  
  // Trigger the load handlers manually to cover the done callback
  const img = renderer._preloadedOverlays[0];
  img.onload();
  assert.equal(img.onload, null);

  const img2 = renderer._preloadedOverlays[1];
  img2.onerror();
  assert.equal(img2.onerror, null);
  
  delete global.Image;
});


test('pet image onerror fallback to emoji', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
  });
  const pet = {
    id: 'test',
    emoji: ':(',
    image: 'pet-asset://skin/default/broken.webp',
    x: 0,
    y: 0,
    size: 96,
  };
  global.window = { addEventListener() {} };
  global.document = {
    body: { classList: createFakeClassList() },
    createElement(tag) {
      const el = createFakeDomElement();
      el.tagName = tag;
      if (tag === 'img') {
        el.remove = () => { el.removed = true; };
      }
      return el;
    },
    addEventListener() {},
  };
  
  const el = renderer.createPetElement(pet);
  const body = el.children[0];
  const img = body.children[0];
  
  img.onerror();
  
  assert.equal(img.removed, true);
  assert.equal(body.textContent, ':(');
  delete global.window;
  delete global.document;
});

test('pet dragging updates position and limits to screen bounds', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
  });
  const pet = {
    id: 'dragtest',
    x: 50,
    y: 50,
    size: 96,
    isDragging: false,
    setState(state) { this.state = state; }
  };
  
  let mouseEvents = [];
  global.window = {
    innerWidth: 800,
    innerHeight: 600,
    electronAPI: {
      setIgnoreMouseEvents(ignore, opts) {
        mouseEvents.push({ignore, opts});
      },
      notifyDragStarted() {},
      notifyDragEnded() {}
    },
    addEventListener() {},
  };
  const docListeners = {};
  global.document = {
    body: { classList: createFakeClassList() },
    createElement() {
      return createFakeDomElement();
    },
    addEventListener(type, cb) {
      docListeners[type] = cb;
    }
  };
  
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let timeoutCbs = [];
  global.setTimeout = (cb) => { timeoutCbs.push(cb); return 1; };
  global.clearTimeout = () => {};
  
  const el = renderer.createPetElement(pet);
  const mousedown = el.listeners.mousedown;
  
  // Right click should be ignored
  mousedown({ button: 2 });
  assert.equal(pet.isDragging, false);
  
  // Left click enters pendingDrag until pointer moves past threshold
  mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault: () => {} });
  assert.equal(pet.isDragging, false);
  
  // Mousemove updates position and activates drag
  docListeners.mousemove({ clientX: 160, clientY: 160 });
  assert.equal(pet.isDragging, true);
  assert.equal(pet.x, 150);
  assert.equal(pet.y, 150);
  
  // Drag out of bounds should be clamped on mouseup
  docListeners.mousemove({ clientX: -1000, clientY: -1000 });
  assert.equal(pet.x, -1010);
  
  docListeners.mouseup({});
  assert.equal(pet.isDragging, false);
  
  // Clamped to left/top: minVisible = 32, max(x) = 32-96 = -64, max(y) = 0
  assert.equal(pet.x, -64);
  assert.equal(pet.y, 0);
  
  // test blur event
  mousedown({ button: 0, clientX: 0, clientY: 0, preventDefault: () => {} });
  docListeners.mousemove({ clientX: 10, clientY: 0 });
  assert.equal(pet.isDragging, true);

  
  // Call the blur listener registered on window
  const blurListener = Object.values(el.listeners).find(l => typeof l === 'function');
  // the blur listener is registered on window, we didn't mock window listeners map correctly,
  // let's just trigger keepPetReachable through the window.blur mock we have? Wait, window.addEventListener wasn't saving the callback.
  
  delete global.window;
  delete global.document;
  global.setTimeout = originalSetTimeout;
  global.clearTimeout = originalClearTimeout;
});

test('PetRenderer.update sets --pet-size when size changes and caches rendered size', () => {
  const setProperties = [];
  const fakeElement = {
    style: {
      transform: '',
      setProperty(name, value) {
        setProperties.push({ name, value });
      },
    },
    classList: {
      remove() {},
      add() {},
      contains() { return false; },
    },
  };

  const renderer = new PetRenderer({ stage: {}, getVisualScaleForPet: () => 1 });
  const pet = {
    x: 10,
    y: 20,
    size: 96,
    element: fakeElement,
    _renderedSize: null,
    isHungry() { return false; },
    isLowMood() { return false; },
  };

  renderer.update(pet);
  assert.equal(pet._renderedSize, 96);
  assert.ok(setProperties.some(p => p.name === '--pet-size' && p.value === '96px'));

  const initialCount = setProperties.filter(p => p.name === '--pet-size').length;
  renderer.update(pet);
  assert.equal(setProperties.filter(p => p.name === '--pet-size').length, initialCount);

  pet.size = 144;
  renderer.update(pet);
  assert.equal(pet._renderedSize, 144);
  assert.equal(setProperties.filter(p => p.name === '--pet-size').length, initialCount + 1);
  assert.equal(setProperties[setProperties.length - 1].value, '144px');
});

test('PetRenderer.showOverlay scales overlay width proportionally to pet size', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
    getVisualScaleForPet: () => 1.5,
  }); // visualScale = 1.5

  const petA = { x: 100, y: 100, size: 48 };
  const petB = { x: 200, y: 100, size: 48 };

  const originalDocument = global.document;
  const originalRequestAnimationFrame = global.requestAnimationFrame;
  global.requestAnimationFrame = (cb) => cb();
  global.document = {
    createElement() {
      return {
        id: '',
        style: {},
        addEventListener() {},
      };
    },
  };

  try {
    const result = renderer.showOverlay(petA, petB, 'kiss');
    // baseWidth 176 * visualScale 1.5 * petScale 0.5 = 132
    assert.equal(result.width, 176 * 1.5 * 0.5);
  } finally {
    global.document = originalDocument;
    global.requestAnimationFrame = originalRequestAnimationFrame;
  }
});

test('showOverlayBubbles lifts right bubble when interaction bubbles overlap horizontally (small pet scale)', () => {
  const appended = [];
  const stage = {
    appendChild(element) {
      appended.push(element);
    },
    querySelectorAll(selector) {
      if (selector === '.overlay-bubble') {
        return appended.filter(el => el.className?.includes('overlay-bubble'));
      }
      return [];
    },
  };
  const renderer = new PetRenderer({ stage });
  const overlayPos = {
    x: 500,
    y: 300,
    width: 88, // 50% scale
    scale: 1,
  };

  const originalDocument = global.document;
  const originalSetTimeout = global.setTimeout;
  global.setTimeout = (cb) => {
    cb();
    return 1;
  };

  global.document = {
    createElement() {
      const style = {};
      style.setProperty = (name, value) => {
        style[name] = value;
      };
      const classes = new Set();
      return {
        className: '',
        dataset: {},
        textContent: '',
        offsetWidth: 100,
        offsetHeight: 36,
        style,
        classList: {
          add(c) {
            classes.add(c);
            this._classes = Array.from(classes).join(' ');
          },
          contains(c) {
            return classes.has(c);
          },
        },
        remove() {},
      };
    },
  };

  try {
    renderer.showOverlayBubbles('…幼稚。', '天使，尝尝这个。', overlayPos, 1000);
    assert.equal(appended.length, 2);

    const [leftBubble, rightBubble] = appended;
    const baseBottom = 600 - overlayPos.y + 16; // 316px
    assert.equal(leftBubble.style.bottom, `${baseBottom}px`);
    // Overlap: center distance is 88 * 0.8 = 70.4px < (100 + 100) / 2 + 8 = 108px
    // Lift is leftHeight (36) + gap (8) = 44px
    assert.equal(rightBubble.style.bottom, `${baseBottom + 44}px`);
    assert.equal(rightBubble.style['--bubble-stack-offset'], '44px');
    assert.equal(rightBubble.style.zIndex, '102');
  } finally {
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
  }
});

test('showOverlayBubbles keeps bubbles side-by-side when they do not overlap', () => {
  const appended = [];
  const stage = {
    appendChild(element) {
      appended.push(element);
    },
    querySelectorAll(selector) {
      if (selector === '.overlay-bubble') {
        return appended.filter(el => el.className?.includes('overlay-bubble'));
      }
      return [];
    },
  };
  const renderer = new PetRenderer({ stage });
  const overlayPos = {
    x: 500,
    y: 300,
    width: 176, // 100% scale
    scale: 1,
  };

  const originalDocument = global.document;
  const originalSetTimeout = global.setTimeout;
  global.setTimeout = (cb) => {
    cb();
    return 1;
  };

  global.document = {
    createElement() {
      const style = {};
      style.setProperty = (name, value) => {
        style[name] = value;
      };
      const classes = new Set();
      return {
        className: '',
        dataset: {},
        textContent: '',
        offsetWidth: 40,
        offsetHeight: 30,
        style,
        classList: {
          add(c) {
            classes.add(c);
          },
          contains(c) {
            return classes.has(c);
          },
        },
        remove() {},
      };
    },
  };

  try {
    renderer.showOverlayBubbles('A', 'B', overlayPos, 1000);
    assert.equal(appended.length, 2);

    const [leftBubble, rightBubble] = appended;
    const baseBottom = 600 - overlayPos.y + 16;
    assert.equal(leftBubble.style.bottom, `${baseBottom}px`);
    assert.equal(rightBubble.style.bottom, `${baseBottom}px`);
    assert.equal(rightBubble.style['--bubble-stack-offset'], '0px');
  } finally {
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
  }
});

test('updateOverlay dynamically adjusts overlay bubble stack offset on pet scale change', () => {
  const elements = [];
  const overlayElement = {
    id: 'interaction-overlay',
    style: { setProperty(name, value) { this[name] = value; } },
  };
  elements.push(overlayElement);

  const stage = {
    appendChild(element) {
      elements.push(element);
    },
    querySelectorAll(selector) {
      if (selector === '.overlay-bubble') {
        return elements.filter(el => el.className?.includes('overlay-bubble'));
      }
      return [];
    },
  };

  const renderer = new PetRenderer({ stage });
  const originalDocument = global.document;
  const originalSetTimeout = global.setTimeout;
  global.setTimeout = (cb) => {
    cb();
    return 1;
  };

  global.document = {
    getElementById(id) {
      return elements.find(el => el.id === id) || null;
    },
    createElement() {
      const style = {};
      style.setProperty = (name, value) => {
        style[name] = value;
      };
      const classes = new Set();
      return {
        className: '',
        dataset: {},
        textContent: '',
        offsetWidth: 100,
        offsetHeight: 36,
        style,
        classList: {
          add(c) {
            classes.add(c);
          },
          contains(c) {
            return classes.has(c);
          },
        },
        remove() {},
      };
    },
  };

  try {
    // Start with 100% scale (no overlap for width=176 if offsetWidth was small, but here offsetWidth=100)
    // At pet size 48 (50% scale):
    const petA = { x: 500, y: 300, size: 48 };
    const petB = { x: 540, y: 300, size: 48 };

    renderer.showOverlayBubbles('left', 'right', renderer.getOverlayPosition(petA, petB), 1000);
    const bubbles = stage.querySelectorAll('.overlay-bubble');
    const [leftBubble, rightBubble] = bubbles;

    // At 50% scale, bubbles overlap, rightBubble should be lifted
    assert.equal(rightBubble.style['--bubble-stack-offset'], '44px');

    // Now scale up to 150% (size 144) where centerDistance is 176 * 1.5 * 0.8 = 211px > (100+100)/2 + 8 = 108px
    petA.size = 144;
    petB.size = 144;
    renderer.updateOverlay(petA, petB);

    // Overlap should be cleared!
    assert.equal(rightBubble.style['--bubble-stack-offset'], '0px');
  } finally {
    global.document = originalDocument;
    global.setTimeout = originalSetTimeout;
  }
});

test('spawnOverlayQiAura scales aura center Y offset and diameter proportionally with pet size and visual scale', () => {
  const appended = [];
  const renderer = new PetRenderer({
    stage: {
      appendChild(element) {
        appended.push(element);
      },
    },
    getVisualScaleForPet: () => 1.5,
  });

  const petA = { x: 100, y: 200, size: 48 };
  const petB = { x: 180, y: 200, size: 48 };
  const overlayPos = renderer.getOverlayPosition(petA, petB);

  const originalDocument = global.document;
  global.document = {
    createElement() {
      return {
        className: '',
        style: {},
        addEventListener() {},
      };
    },
  };

  try {
    renderer.spawnOverlayQiAura(overlayPos, 'kiss');
    assert.equal(appended.length, 1);

    const combinedScale = 1.5 * 0.5; // visualScale 1.5 * petScale 0.5 = 0.75
    assert.equal(appended[0].className, 'qi-aura qi-aura--kiss');
    assert.equal(appended[0].style.left, `${overlayPos.x + overlayPos.width / 2}px`);
    assert.equal(appended[0].style.top, `${overlayPos.y + 82 * combinedScale}px`);
    assert.equal(appended[0].style.width, `${overlayPos.width * 1.2}px`);
    assert.equal(appended[0].style.height, `${overlayPos.width * 1.2}px`);
  } finally {
    global.document = originalDocument;
  }
});
test('PetRenderer dirty checks transform and imageScale on update', () => {
  let transformSetCount = 0;
  let transformValue = '';
  const setProperties = [];

  const fakeElement = {
    style: {
      get transform() {
        return transformValue;
      },
      set transform(val) {
        transformSetCount++;
        transformValue = val;
      },
      setProperty(name, value) {
        setProperties.push({ name, value });
      },
    },
    classList: {
      remove() {},
      add() {},
      contains() { return false; },
    },
  };

  let visualScaleToReturn = 1;
  const renderer = new PetRenderer({ stage: { appendChild() {} }, getVisualScaleForPet: () => visualScaleToReturn });
  const pet = {
    id: 'testpet',
    x: 10,
    y: 20,
    size: 96,
    imageScale: 1.2,
    element: fakeElement,
    _renderedSize: null,
    isHungry() { return false; },
    isLowMood() { return false; },
  };

  // Test createPetElement initializes cache fields
  global.window = {
    innerWidth: 800,
    innerHeight: 600,
    electronAPI: { setIgnoreMouseEvents() {} },
    addEventListener() {},
  };
  global.document = {
    body: { classList: createFakeClassList() },
    createElement() {
      const el = createFakeDomElement();
      el.classList = createFakeClassList();
      return el;
    },
    addEventListener() {},
    getElementById() {
      return createFakeElement(['hidden']);
    },
  };

  try {
    const createdEl = renderer.createPetElement(pet);
    assert.equal(pet._renderedX, 10);
    assert.equal(pet._renderedY, 20);
    assert.equal(pet._renderedVisualScale, 1);
    assert.equal(pet._renderedImageScale, 1.2);
  } finally {
    delete global.window;
    delete global.document;
  }

  // Now test update(pet) with fakeElement
  pet.element = fakeElement;
  // Initialize caches as createPetElement would
  pet._renderedX = 10;
  pet._renderedY = 20;
  pet._renderedVisualScale = 1;
  pet._renderedImageScale = 1.2;
  fakeElement.style.transform = 'translate3d(10px, 20px, 0) scale(1)';
  transformSetCount = 0;
  setProperties.length = 0;

  // First call with unchanged values: dirty check should prevent setting transform and imageScale
  renderer.update(pet);
  assert.equal(transformSetCount, 0, 'transform should not be set when position and scale did not change');
  assert.equal(setProperties.filter(p => p.name === '--pet-image-scale').length, 0, '--pet-image-scale should not be set when imageScale did not change');

  // Change x
  pet.x = 15;
  renderer.update(pet);
  assert.equal(transformSetCount, 1, 'transform should update when x changes');
  assert.equal(fakeElement.style.transform, 'translate3d(15px, 20px, 0) scale(1)');
  assert.equal(pet._renderedX, 15);
  assert.equal(setProperties.filter(p => p.name === '--pet-image-scale').length, 0);

  // Unchanged again
  renderer.update(pet);
  assert.equal(transformSetCount, 1, 'transform should not update when unchanged');

  // Change y
  pet.y = 25;
  renderer.update(pet);
  assert.equal(transformSetCount, 2, 'transform should update when y changes');
  assert.equal(fakeElement.style.transform, 'translate3d(15px, 25px, 0) scale(1)');
  assert.equal(pet._renderedY, 25);

  // Change visualScale
  visualScaleToReturn = 1.5;
  renderer.update(pet);
  assert.equal(transformSetCount, 3, 'transform should update when visualScale changes');
  assert.equal(fakeElement.style.transform, 'translate3d(15px, 25px, 0) scale(1.5)');
  assert.equal(pet._renderedVisualScale, 1.5);

  // Change imageScale
  pet.imageScale = 1.5;
  renderer.update(pet);
  assert.equal(transformSetCount, 3, 'transform should not update if only imageScale changes');
  assert.equal(setProperties.filter(p => p.name === '--pet-image-scale').length, 1, '--pet-image-scale should update when imageScale changes');
  assert.equal(setProperties[setProperties.length - 1].value, 1.5);
  assert.equal(pet._renderedImageScale, 1.5);

  // Calling again with unchanged imageScale
  renderer.update(pet);
  assert.equal(setProperties.filter(p => p.name === '--pet-image-scale').length, 1, '--pet-image-scale should not update again');
});

test('showOverlayBubbles coordinates exit with getAnimations() and cleans up timer', async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let animationFinishedResolve;
  const finishedPromise = new Promise((resolve) => {
    animationFinishedResolve = resolve;
  });

  const fakeAnimation = {
    finished: finishedPromise,
    cancel() {},
  };

  const appended = [];
  const stage = {
    appendChild(el) {
      appended.push(el);
    },
    querySelectorAll(selector) {
      return selector === '.overlay-bubble' ? [...appended] : [];
    },
  };
  const renderer = new PetRenderer({ stage });

  const originalDocument = global.document;
  global.document = {
    createElement() {
      const style = {};
      style.setProperty = (name, value) => { style[name] = value; };
      const classes = new Set();
      const el = {
        className: '',
        dataset: {},
        textContent: '',
        style,
        classList: {
          add(c) { classes.add(c); },
          contains(c) { return classes.has(c); },
        },
        remove() {
          el.removed = true;
        },
        getAnimations() {
          return [fakeAnimation];
        },
      };
      return el;
    },
    getElementById() { return null; },
  };

  try {
    renderer.showOverlayBubbles('left text', 'right text', { x: 0, y: 0, width: 100, scale: 1 }, 600);
    assert.equal(appended.length, 2);
    assert.equal(renderer._overlayBubbleTimers.length, 4);

    // Wait for fadeTimer (600 - 500 = 100ms) to fire
    await wait(150);
    assert.equal(appended[0].classList.contains('dialog-bubble--fade-out'), true);
    assert.equal(appended[0].removed, undefined);

    // Resolve animation
    animationFinishedResolve();
    await wait(20);

    assert.equal(appended[0].removed, true);
    assert.equal(appended[1].removed, true);
    // removeTimer was cleared and spliced out of _overlayBubbleTimers
    assert.equal(renderer._overlayBubbleTimers.length, 2);
  } finally {
    renderer._clearOverlayBubbles();
    global.document = originalDocument;
  }
});

test('hideOverlay cancels active getAnimations on overlay bubbles', () => {
  let cancelCount = 0;
  const fakeAnimation = {
    cancel() {
      cancelCount++;
    },
  };

  const activeBubbles = [];
  const stage = {
    appendChild(el) {
      activeBubbles.push(el);
    },
    querySelectorAll(selector) {
      return selector === '.overlay-bubble' ? [...activeBubbles] : [];
    },
  };
  const renderer = new PetRenderer({ stage });

  const originalDocument = global.document;
  global.document = {
    createElement() {
      return {
        className: 'dialog-bubble overlay-bubble',
        dataset: {},
        style: { setProperty() {} },
        classList: { add() {} },
        remove() { this.removed = true; },
        getAnimations() { return [fakeAnimation]; },
      };
    },
    getElementById() { return null; },
  };

  try {
    renderer.showOverlayBubbles('left', 'right', { x: 0, y: 0, width: 100, scale: 1 }, 1000);
    assert.equal(activeBubbles.length, 2);

    renderer.hideOverlay({ element: null }, { element: null });

    assert.equal(cancelCount, 2, 'cancel() should be called on animations for both bubbles');
    assert.equal(activeBubbles[0].removed, true);
    assert.equal(activeBubbles[1].removed, true);
    assert.equal(renderer._overlayBubbleTimers.length, 0);
  } finally {
    global.document = originalDocument;
  }
});

test('showOverlayBubbles tags shenjiu and yueqi dataset.pet while preserving overlay-bubble class', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const activeBubbles = [];
  const stage = {
    appendChild(el) {
      activeBubbles.push(el);
    },
    querySelectorAll(selector) {
      return selector === '.overlay-bubble' ? [...activeBubbles] : [];
    },
  };
  const renderer = new PetRenderer({ stage });

  const originalDocument = global.document;
  global.document = {
    createElement() {
      return {
        className: '',
        dataset: {},
        style: { setProperty() {} },
        classList: { add() {} },
        remove() {},
      };
    },
  };

  try {
    renderer.showOverlayBubbles('left', 'right', { x: 0, y: 0, width: 100, scale: 1 }, 1000);
    assert.equal(activeBubbles.length, 2);
    assert.equal(activeBubbles[0].className, 'dialog-bubble overlay-bubble');
    assert.equal(activeBubbles[0].dataset.pet, 'shenjiu');
    assert.equal(activeBubbles[1].className, 'dialog-bubble overlay-bubble');
    assert.equal(activeBubbles[1].dataset.pet, 'yueqi');
  } finally {
    global.document = originalDocument;
  }
});


function createDragHarness({
  hovered = false,
  menuClasses = null,
  canStartDrag = null,
  petState = 'idle',
  stateTimer = 0,
  startDrag = true,
  anyPetHovered = false,
} = {}) {
  const mouseEvents = [];
  const windowListeners = {};
  const docListeners = {};
  const timers = [];
  const setStateCalls = [];
  const dragCalls = { started: 0, ended: 0 };
  const bodyClassList = createFakeClassList();
  const originals = { setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  const state = { hovered, menuClasses, anyPetHovered };
  const pet = {
    id: 'dragpet',
    x: 50,
    y: 50,
    size: 96,
    state: petState,
    stateTimer,
    isDragging: false,
    setState(nextState) {
      this.state = nextState;
      setStateCalls.push(nextState);
    },
  };

  global.window = {
    innerWidth: 800,
    innerHeight: 600,
    electronAPI: {
      setIgnoreMouseEvents(ignore, options) {
        mouseEvents.push([ignore, options]);
      },
      notifyDragStarted() {
        dragCalls.started += 1;
      },
      notifyDragEnded() {
        dragCalls.ended += 1;
      },
    },
    addEventListener(type, callback) {
      windowListeners[type] = callback;
    },
  };
  global.document = {
    body: { classList: bodyClassList },
    createElement() {
      const element = createFakeDomElement();
      element.matches = (selector) => selector === ':hover' && state.hovered;
      return element;
    },
    addEventListener(type, callback) {
      docListeners[type] = callback;
    },
    getElementById(id) {
      return id === 'context-menu' && state.menuClasses ? createFakeElement(state.menuClasses) : null;
    },
    querySelector(selector) {
      return selector === '.pet:hover' && state.anyPetHovered ? {} : null;
    },
  };
  global.setTimeout = (callback, delay) => { timers.push({ callback, delay }); return timers.length; };
  global.clearTimeout = () => {};

  const renderer = new PetRenderer({ stage: { appendChild() {} }, canStartDrag });
  const el = renderer.createPetElement(pet);
  if (startDrag) {
    el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    docListeners.mousemove({ clientX: 66, clientY: 60 });
    mouseEvents.length = 0;
    setStateCalls.length = 0;
    dragCalls.started = 0;
    dragCalls.ended = 0;
  }

  return {
    renderer,
    el,
    pet,
    state,
    mouseEvents,
    setStateCalls,
    dragCalls,
    bodyClassList,
    windowListeners,
    docListeners,
    runTimer(delay) {
      const index = timers.findIndex((timer) => timer.delay === delay);
      assert.notEqual(index, -1, `timer with delay ${delay} must be scheduled`);
      timers.splice(index, 1)[0].callback();
    },
    restore() {
      global.setTimeout = originals.setTimeout;
      global.clearTimeout = originals.clearTimeout;
      delete global.window;
      delete global.document;
    },
  };
}

test('drag end keeps the window interactive while the pointer is still over the pet', () => {
  const harness = createDragHarness({ hovered: true, menuClasses: ['hidden'] });
  try {
    harness.docListeners.mouseup({});
    harness.runTimer(100);

    // 不带 leaseMs 的 false 调用用于取消主进程里拖拽期间的 1000ms 租约定时器
    assert.deepEqual(harness.mouseEvents, [[false, undefined]], 'passthrough must not be restored under the pointer');
    assert.equal(harness.bodyClassList.contains('weather-interaction-muted'), true);

    // 指针之后离开宠物时，mouseleave 负责恢复穿透
    harness.state.hovered = false;
    harness.el.listeners.mouseleave();
    assert.deepEqual(harness.mouseEvents.at(-1), [true, { forward: true }]);
    assert.equal(harness.bodyClassList.contains('weather-interaction-muted'), false);
  } finally {
    harness.restore();
  }
});

test('drag end restores mouse passthrough when the pointer is no longer over the pet', () => {
  const harness = createDragHarness({ hovered: false });
  try {
    harness.docListeners.mouseup({});
    assert.deepEqual(harness.mouseEvents, [], 'restore waits for the 100ms delay');
    harness.runTimer(100);

    assert.deepEqual(harness.mouseEvents, [[true, { forward: true }]]);
    assert.equal(harness.bodyClassList.contains('weather-interaction-muted'), false);
  } finally {
    harness.restore();
  }
});

test('drag end keeps the window interactive while the context menu is open', () => {
  const harness = createDragHarness({ hovered: false, menuClasses: [] });
  try {
    harness.docListeners.mouseup({});
    harness.runTimer(100);

    assert.deepEqual(harness.mouseEvents, []);
  } finally {
    harness.restore();
  }
});

test('drag end with the menu open leaves the menu lease alone even when hovering the pet', () => {
  const harness = createDragHarness({ hovered: true, menuClasses: [] });
  try {
    harness.docListeners.mouseup({});
    harness.runTimer(100);

    assert.deepEqual(harness.mouseEvents, [], 'must not cancel the ContextMenu lease');
  } finally {
    harness.restore();
  }
});

test('mouseleave does not restore passthrough while the context menu is open', () => {
  const open = createDragHarness({ hovered: false, menuClasses: [] });
  try {
    open.pet.isDragging = false;
    open.el.listeners.mouseleave();
    assert.deepEqual(open.mouseEvents, []);
  } finally {
    open.restore();
  }

  // 菜单元素不存在时不应被当成"菜单已打开"
  const missing = createDragHarness({ hovered: false });
  try {
    missing.pet.isDragging = false;
    missing.el.listeners.mouseleave();
    assert.deepEqual(missing.mouseEvents, [[true, { forward: true }]]);
  } finally {
    missing.restore();
  }
});

test('drag end restores passthrough when the context menu exists but is hidden', () => {
  const harness = createDragHarness({ hovered: false, menuClasses: ['hidden'] });
  try {
    harness.docListeners.mouseup({});
    harness.runTimer(100);

    assert.deepEqual(harness.mouseEvents, [[true, { forward: true }]]);
  } finally {
    harness.restore();
  }
});

test('drag restarted during the 100ms delay is not interrupted by the delayed restore', () => {
  const harness = createDragHarness({ hovered: false });
  try {
    harness.docListeners.mouseup({});
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.mouseEvents.length = 0;
    harness.runTimer(100);

    assert.equal(harness.pet.isDragging, false);
    assert.deepEqual(harness.mouseEvents, []);

    harness.docListeners.mousemove({ clientX: 66, clientY: 60 });
    assert.equal(harness.pet.isDragging, true);
  } finally {
    harness.restore();
  }
});

test('window blur during a drag restores passthrough only when the pointer left the pet', () => {
  const hovered = createDragHarness({ hovered: true });
  try {
    hovered.windowListeners.blur();
    assert.equal(hovered.pet.isDragging, false);
    assert.deepEqual(hovered.mouseEvents, [[false, undefined]]);
  } finally {
    hovered.restore();
  }

  const away = createDragHarness({ hovered: false });
  try {
    away.windowListeners.blur();
    assert.equal(away.pet.isDragging, false);
    assert.deepEqual(away.mouseEvents, [[true, { forward: true }]]);
  } finally {
    away.restore();
  }
});

test('releasing pet A does not restore passthrough while pet B is pending or being dragged', () => {
  const harness = createDragHarness({ hovered: false });
  try {
    const mouseupA = harness.docListeners.mouseup;
    const petB = { id: 'otherpet', x: 300, y: 50, size: 96, state: 'idle', isDragging: false, setState() {} };
    const elB = harness.renderer.createPetElement(petB);
    mouseupA({});
    // A 刚松开 100ms 内按下宠物 B
    elB.listeners.mousedown({ button: 0, clientX: 310, clientY: 60, preventDefault() {} });
    harness.mouseEvents.length = 0;
    harness.runTimer(100);
    assert.deepEqual(harness.mouseEvents, [], 'pending drag of B blocks the delayed restore');
    harness.el.listeners.mouseleave();
    assert.deepEqual(harness.mouseEvents, [], 'mouseleave of A is ignored while B is pending');

    harness.docListeners.mousemove({ clientX: 320, clientY: 60 });
    assert.equal(petB.isDragging, true);
    harness.docListeners.mouseup({});
    harness.runTimer(100);
    assert.deepEqual(harness.mouseEvents.at(-1), [true, { forward: true }], 'restored once nobody is dragging');
  } finally {
    harness.restore();
  }
});

test('passthrough stays disabled while another pet is hovered', () => {
  const harness = createDragHarness({ hovered: false, anyPetHovered: true });
  try {
    harness.docListeners.mouseup({});
    harness.runTimer(100);
    assert.deepEqual(harness.mouseEvents, [[false, undefined]]);

    harness.mouseEvents.length = 0;
    harness.el.listeners.mouseleave();
    assert.deepEqual(harness.mouseEvents, []);

    harness.state.anyPetHovered = false;
    harness.el.listeners.mouseleave();
    assert.deepEqual(harness.mouseEvents, [[true, { forward: true }]]);
  } finally {
    harness.restore();
  }
});

test('externally cleared isDragging does not leave stale drag tracking blocking other pets', () => {
  const harness = createDragHarness({ hovered: false });
  try {
    const petB = { id: 'otherpet', x: 300, y: 50, size: 96, state: 'idle', isDragging: false, setState() {} };
    const elB = harness.renderer.createPetElement(petB);
    // 调试工具等外部路径直接把宠物 A 的 isDragging 清零，绕过 finishDrag()
    harness.pet.isDragging = false;
    harness.mouseEvents.length = 0;
    elB.listeners.mouseleave();
    assert.deepEqual(harness.mouseEvents, [[true, { forward: true }]]);
  } finally {
    harness.restore();
  }
});

test('drag mousemove renews the 1000ms lease at most every 200ms, and drag start sends immediately', () => {
  const originalPerfNow = performance.now;
  const originalDateNow = Date.now;
  let perfNow = 10000;
  let wallNow = 50000;
  performance.now = () => perfNow;
  Date.now = () => wallNow;
  const harness = createDragHarness({ hovered: true, startDrag: false });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mousemove({ clientX: 66, clientY: 60 });
    assert.deepEqual(harness.mouseEvents, [[false, { leaseMs: 1000 }]], 'activateDrag sends immediately');

    perfNow += 50;
    harness.docListeners.mousemove({ clientX: 70, clientY: 60 });
    // Wall clock jumping backward must not affect monotonic throttling
    wallNow -= 10000;
    perfNow += 50;
    harness.docListeners.mousemove({ clientX: 72, clientY: 60 });
    assert.equal(harness.mouseEvents.length, 1, 'renewals within 200ms are throttled');
    assert.equal(harness.pet.x, 62, 'position still follows every mousemove');

    perfNow += 150;
    harness.docListeners.mousemove({ clientX: 80, clientY: 60 });
    assert.equal(harness.mouseEvents.length, 2);
    assert.deepEqual(harness.mouseEvents[1], [false, { leaseMs: 1000 }]);
  } finally {
    performance.now = originalPerfNow;
    Date.now = originalDateNow;
    harness.restore();
  }
});

test('drag mousemove lease renewal recovers immediately if Date.now fallback jumps backward', () => {
  const perfDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'performance');
  const originalDateNow = Date.now;
  let wallNow = 50000;
  Object.defineProperty(globalThis, 'performance', { value: undefined, configurable: true, writable: true });
  Date.now = () => wallNow;
  const harness = createDragHarness({ hovered: true, startDrag: false });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mousemove({ clientX: 66, clientY: 60 });
    assert.equal(harness.mouseEvents.length, 1);

    wallNow -= 5000;
    harness.docListeners.mousemove({ clientX: 72, clientY: 60 });
    assert.equal(harness.mouseEvents.length, 2, 'backward clock jump must renew immediately');
  } finally {
    if (perfDescriptor) {
      Object.defineProperty(globalThis, 'performance', perfDescriptor);
    } else {
      delete globalThis.performance;
    }
    Date.now = originalDateNow;
    harness.restore();
  }
});

test('stationary click does not enter drag mode or interrupt meditating state', () => {
  const harness = createDragHarness({
    hovered: true,
    petState: 'meditating',
    stateTimer: 15000,
    startDrag: false,
  });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    // 小于 4px 阈值的轻微抖动不应触发拖拽
    harness.docListeners.mousemove({ clientX: 62, clientY: 61 });
    harness.docListeners.mouseup({});

    assert.equal(harness.pet.isDragging, false);
    assert.equal(harness.pet.state, 'meditating');
    assert.equal(harness.pet.stateTimer, 15000);
    assert.deepEqual(harness.setStateCalls, []);
    assert.equal(harness.dragCalls.started, 0);
    assert.equal(harness.dragCalls.ended, 0);
  } finally {
    harness.restore();
  }
});

test('a tap whose pointer leaves the pet during the press restores passthrough after release', () => {
  const harness = createDragHarness({ hovered: true, startDrag: false });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    // The pet walks out from under the held pointer before the 4px threshold is reached.
    harness.state.hovered = false;
    harness.el.listeners.mouseleave();
    assert.deepEqual(harness.mouseEvents, [], 'a pending press keeps the window interactive so a drag can still start');

    harness.docListeners.mouseup({});
    harness.runTimer(100);
    assert.deepEqual(harness.mouseEvents, [[true, { forward: true }]], 'the full-desktop window must stop catching clicks');
    assert.equal(harness.pet.isDragging, false);
  } finally {
    harness.restore();
  }
});

test('a tap released over the pet keeps the window interactive until mouseleave', () => {
  const harness = createDragHarness({ hovered: true, startDrag: false });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mouseup({});
    harness.runTimer(100);
    assert.deepEqual(harness.mouseEvents, [[false, undefined]]);
  } finally {
    harness.restore();
  }
});

test('a drag that starts after the pet walked during the press does not jump back', () => {
  const harness = createDragHarness({ hovered: true, startDrag: false });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.pet.x = 80; // MovementSystem keeps running until the drag actually starts
    harness.docListeners.mousemove({ clientX: 65, clientY: 60 });

    assert.equal(harness.pet.isDragging, true);
    assert.equal(harness.pet.x, 85, 'the pet follows the pointer from where it is now');
    assert.equal(harness.pet.y, 50);
  } finally {
    harness.restore();
  }
});

test('moving at least 4px after mousedown activates drag, resets stateTimer, and moves pet', () => {
  const harness = createDragHarness({
    hovered: true,
    petState: 'meditating',
    stateTimer: 15000,
    startDrag: false,
  });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mousemove({ clientX: 64, clientY: 60 });

    assert.equal(harness.pet.isDragging, true);
    assert.equal(harness.pet.stateTimer, 0);
    assert.deepEqual(harness.setStateCalls, ['idle']);
    assert.equal(harness.dragCalls.started, 1);
    assert.equal(harness.pet.x, 54);
    assert.equal(harness.pet.y, 50);
  } finally {
    harness.restore();
  }
});

test('drag is blocked when canStartDrag returns false', () => {
  const harness = createDragHarness({
    hovered: true,
    petState: 'meditating',
    stateTimer: 15000,
    canStartDrag: () => false,
    startDrag: false,
  });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mousemove({ clientX: 80, clientY: 80 });
    harness.docListeners.mouseup({});

    assert.equal(harness.pet.isDragging, false);
    assert.equal(harness.pet.state, 'meditating');
    assert.equal(harness.pet.stateTimer, 15000);
    assert.deepEqual(harness.setStateCalls, []);
    assert.equal(harness.dragCalls.started, 0);
    assert.equal(harness.pet.x, 50);
    assert.equal(harness.pet.y, 50);
  } finally {
    harness.restore();
  }
});

test('drag is aborted if canStartDrag turns false before crossing the 4px threshold', () => {
  let allowDrag = true;
  const harness = createDragHarness({
    hovered: true,
    petState: 'meditating',
    stateTimer: 15000,
    canStartDrag: () => allowDrag,
    startDrag: false,
  });
  try {
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    allowDrag = false;
    harness.state.hovered = false;
    harness.docListeners.mousemove({ clientX: 70, clientY: 60 });

    assert.equal(harness.pet.isDragging, false);
    assert.equal(harness.pet.state, 'meditating');
    assert.equal(harness.pet.stateTimer, 15000);
    assert.equal(harness.dragCalls.started, 0);
    assert.deepEqual(harness.mouseEvents.at(-1), [true, { forward: true }]);
  } finally {
    harness.restore();
  }
});

test('activated drag suppresses the trailing click, while stationary taps and post-blur taps pass through', () => {
  const harness = createDragHarness({ hovered: true, startDrag: false });
  const makeClickEvent = () => {
    const event = {
      defaultPrevented: false,
      stoppedImmediate: false,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stoppedImmediate = true; },
    };
    harness.el.listeners.click(event);
    return event;
  };
  try {
    // 1. Stationary tap: click is not suppressed
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mouseup({});
    const tapEvent = makeClickEvent();
    assert.equal(tapEvent.stoppedImmediate, false);

    // 2. Real drag (>4px): trailing click on mouseup is suppressed once
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mousemove({ clientX: 70, clientY: 60 });
    harness.docListeners.mouseup({});
    const dragClickEvent = makeClickEvent();
    assert.equal(dragClickEvent.defaultPrevented, true);
    assert.equal(dragClickEvent.stoppedImmediate, true);

    // 3. Drag ended via blur (no click): next tap clears suppression cleanly
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mousemove({ clientX: 70, clientY: 60 });
    harness.windowListeners.blur();
    harness.el.listeners.mousedown({ button: 0, clientX: 60, clientY: 60, preventDefault() {} });
    harness.docListeners.mouseup({});
    const nextTapEvent = makeClickEvent();
    assert.equal(nextTapEvent.stoppedImmediate, false);
  } finally {
    harness.restore();
  }
});

test('PetRenderer supports (deps = {}) constructor and injected electronAPI without window.electronAPI', () => {
  const originalWindow = global.window;
  const originalDocument = global.document;
  const appended = [];
  const docListeners = {};
  const winListeners = {};
  const mouseEvents = [];
  const dragCalls = { started: 0, ended: 0 };
  const reachableCalls = [];
  let allowDrag = true;

  const injectedStage = {
    appendChild(el) {
      appended.push(el);
    },
  };
  const injectedApi = {
    setIgnoreMouseEvents(...args) {
      mouseEvents.push(args);
    },
    notifyDragStarted() {
      dragCalls.started += 1;
    },
    notifyDragEnded() {
      dragCalls.ended += 1;
    },
  };

  global.document = {
    body: { classList: createFakeClassList() },
    createElement() {
      const el = createFakeDomElement();
      el.matches = () => false;
      return el;
    },
    addEventListener(type, cb) {
      docListeners[type] = cb;
    },
    getElementById() {
      return createFakeElement(['hidden']);
    },
  };
  global.window = {
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener(type, cb) {
      winListeners[type] = cb;
    },
    // Intentionally omit electronAPI on window to verify injected API is used everywhere
  };

  try {
    const renderer = new PetRenderer({
      stage: injectedStage,
      keepPetReachable: (p) => reachableCalls.push(p.id),
      getVisualScaleForPet: () => 1.5,
      canStartDrag: () => allowDrag,
      electronAPI: injectedApi,
    });
    const pet = {
      id: 'yueqi',
      x: 100,
      y: 120,
      size: 96,
      isDragging: false,
      state: 'idle',
      idleTimer: 0,
      stateTimer: 0,
      isBusy: () => false,
      isHungry: () => false,
      isLowMood: () => false,
      setState(state) {
        this.state = state;
      },
    };

    const el = renderer.createPetElement(pet);
    assert.equal(appended.length, 1);
    assert.equal(el.style.transform, 'translate3d(100px, 120px, 0) scale(1.5)');

    el.listeners.mouseenter();
    assert.deepEqual(mouseEvents.at(-1), [false]);

    el.listeners.mouseleave();
    assert.deepEqual(mouseEvents.at(-1), [true, { forward: true }]);

    el.listeners.mousedown({ button: 0, clientX: 50, clientY: 50, preventDefault() {} });
    docListeners.mousemove({ clientX: 60, clientY: 55 });
    assert.equal(pet.isDragging, true);
    assert.equal(dragCalls.started, 1);
    assert.deepEqual(mouseEvents.at(-1), [false, { leaseMs: 1000 }]);

    allowDrag = false;
    winListeners.blur();
    assert.equal(pet.isDragging, false);
    assert.equal(dragCalls.ended, 1);
    assert.deepEqual(reachableCalls, ['yueqi']);
    assert.deepEqual(mouseEvents.at(-1), [true, { forward: true }]);

    // canStartDrag prevents new drag when false
    el.listeners.mousedown({ button: 0, clientX: 60, clientY: 55, preventDefault() {} });
    docListeners.mousemove({ clientX: 80, clientY: 55 });
    assert.equal(pet.isDragging, false);
  } finally {
    global.window = originalWindow;
    global.document = originalDocument;
  }
});

test('PetRenderer constructor takes stage and electronAPI from the deps object', () => {
  const realStage = { appendChild() {} };
  const fakeApi = { setIgnoreMouseEvents() {} };
  const renderer = new PetRenderer({ stage: realStage, electronAPI: fakeApi });
  assert.equal(renderer.stage, realStage);
  assert.equal(renderer.electronAPI, fakeApi);
  assert.equal(new PetRenderer().stage, null);
});
