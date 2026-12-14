const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { setupElectronMock } = require('./helpers/mockElectron');
const { SkinManager } = require('../src/systems/SkinManager');
const { SkinSwitchController } = require('../src/systems/SkinSwitchController');
const { SpriteView } = require('../src/pet/SpriteView');

const handlers = {};
const restoreRequire = setupElectronMock({
  app: { getAppPath: () => path.join(__dirname, '..') },
  ipcMain: { handle: (channel, handler) => { handlers[channel] = handler; } },
});
const SkinService = require('../src/main/services/SkinService');
restoreRequire();

function createSkinLoadHarness(t, shouldFail) {
  const previousImage = global.Image;
  const imageRequests = [];
  global.Image = class FakeImage {
    set src(resource) {
      imageRequests.push(resource);
      queueMicrotask(() => {
        if (shouldFail(resource)) this.onerror?.(new Error('Image failed to load'));
        else this.onload?.();
      });
    }
  };
  t.after(() => {
    if (previousImage === undefined) delete global.Image;
    else global.Image = previousImage;
  });

  const stored = { petState: { skinId: 'default', score: 10 } };
  const renderWork = [];
  let controller;
  const mainWindow = {
    isDestroyed: () => false,
    webContents: {
      id: 1,
      isDestroyed: () => false,
      send: (channel, skinId, options) => {
        if (channel === 'switch-skin') {
          renderWork.push(controller.applySkinById(skinId, options));
        }
      },
    },
  };
  const selectorWindow = { isDestroyed: () => false, webContents: { id: 2 } };
  const selectorEvent = { sender: selectorWindow.webContents };
  const mainEvent = { sender: mainWindow.webContents };
  const skinManager = new SkinManager();
  skinManager.setAvailableSkins(['default', 'birds', 'animal_ears']);

  const createPet = (id) => ({
    id,
    updateSkin: function (skinPaths) {
      this.image = skinPaths.image;
      this.imageScale = skinPaths.imageScale;
      this.sprites = skinPaths.sprites;
    },
  });
  const skinTargets = {
    petA: createPet('yueqi'),
    petB: createPet('shenjiu'),
    spriteView: new SpriteView(),
    renderer: { setSkinPrefix(value) { this.skinPrefix = value; } },
  };
  controller = new SkinSwitchController({
    skinManager,
    skinTargets,
    electronAPI: {
      reportSkinLoaded: (skinId, result) => handlers['report-skin-loaded'](mainEvent, skinId, result),
      setCurrentSkin: (skinId) => handlers['set-current-skin'](mainEvent, skinId),
    },
    saveCurrentState: async () => {
      stored.petState = { ...stored.petState, skinId: skinManager.getCurrentSkin() };
    },
  });

  SkinService.setCurrentSkinId('default');
  SkinService.init({
    // Synthetic multi-skin fixture IDs retained to cover preview/confirm/rollback state machine
    availableSkins: ['default', 'birds', 'animal_ears', 'school_au'],
    windowManager: { mainWindow, skinSelectorWindow: selectorWindow },
    skinSelectorWindowModule: {
      setSkinSelectorOriginalSkinId: () => {},
      closeSkinSelectorWindow: () => {},
    },
    sendPomodoroState: () => {},
    trayManager: { refreshTrayMenu: () => {} },
    StoreManager: {
      getStore: () => ({
        get: (key) => stored[key],
        set: (key, value) => { stored[key] = value; },
      }),
    },
  });

  return {
    stored,
    imageRequests,
    skinManager,
    skinTargets,
    preview: async (skinId = 'birds') => {
      const result = await handlers['preview-skin'](selectorEvent, skinId);
      assert.equal(result.success, true);
      await renderWork.at(-1);
    },
    confirm: async () => {
      const result = await handlers['confirm-skin'](selectorEvent);
      await Promise.all(renderWork);
      return result;
    },
  };
}

for (const resource of [
  'left.webp',
  'right.webp',
  'yueqi/walk_left01.webp',
  'shenjiu/walk_right01.webp',
]) {
  test(`confirm-skin rejects when required birds resource ${resource} fails to load`, async (t) => {
    const failedUrl = `pet-asset://skin/birds/${resource}`;
    const harness = createSkinLoadHarness(t, (url) => url === failedUrl);

    await harness.preview('animal_ears');
    const previousPaths = harness.skinManager.buildPaths('animal_ears');
    await harness.preview();
    const result = await harness.confirm();

    assert.equal(harness.skinManager.getCurrentSkin(), 'animal_ears');
    for (const key of ['petA', 'petB']) {
      const pet = harness.skinTargets[key];
      assert.equal(pet.image, previousPaths[key].image);
      assert.equal(pet.imageScale, previousPaths[key].imageScale);
      assert.deepEqual(pet.sprites, previousPaths[key].sprites);
      assert.equal(pet._sv_lastResource, null);
      assert.equal(pet._sv_frameIndex, 0);
    }
    assert.deepEqual(harness.skinTargets.spriteView.imageMap, previousPaths.imageMap);
    assert.equal(harness.skinTargets.renderer.skinPrefix, previousPaths.overlayPrefix);

    assert.ok(harness.imageRequests.includes(failedUrl), 'the failing resource must have been requested');
    assert.equal(result.success, false, 'a failed required image must prevent confirmation');
    assert.equal(result.error.code, 'LOAD_FAILED');
    assert.equal(SkinService.getConfirmedSkinId(), 'default');
    assert.deepEqual(harness.stored.petState, { skinId: 'default', score: 10 });

    await harness.preview('default');
    assert.equal(harness.skinManager.getCurrentSkin(), 'default');
    assert.equal((await harness.confirm()).success, true);
  });
}

test('confirm-skin accepts birds when only optional cultivate action images fail to load', async (t) => {
  const harness = createSkinLoadHarness(t, (url) => url.endsWith('_cultivate.webp'));

  await harness.preview();
  assert.equal(SkinService.getConfirmedSkinId(), 'default', 'preview must not commit the skin');
  assert.equal(harness.stored.petState.skinId, 'default');
  const result = await harness.confirm();

  assert.ok(harness.imageRequests.some((url) => url.endsWith('_cultivate.webp')));
  assert.equal(result.success, true, 'optional action images must not block confirmation');
  assert.equal(SkinService.getConfirmedSkinId(), 'birds');
  assert.deepEqual(harness.stored.petState, { skinId: 'birds', score: 10 });
});

test('confirm-skin checks failed loading when preview returns to the confirmed skin', async (t) => {
  const harness = createSkinLoadHarness(t, (url) => url === 'pet-asset://skin/default/left.webp');

  await harness.preview();
  await harness.preview('default');
  const result = await harness.confirm();

  assert.equal(result.success, false);
  assert.equal(result.error.code, 'LOAD_FAILED');
  assert.equal(SkinService.getConfirmedSkinId(), 'default');
  assert.deepEqual(harness.stored.petState, { skinId: 'default', score: 10 });
});

test('initial SpriteView attachment keeps startup available when default images fail', async (t) => {
  const previousImage = global.Image;
  global.Image = class FakeImage {
    set src(resource) { queueMicrotask(() => this.onerror?.()); }
  };
  t.after(() => { global.Image = previousImage; });
  const pet = { id: 'yueqi', image: 'pet-asset://skin/default/left.webp', sprites: {} };

  await assert.doesNotReject(new SpriteView().attach(pet));
});

test('previewing failing birds skin does not mutate live DOM or trigger rollback Image requests', async (t) => {
  const previousImage = global.Image;
  const previousDocument = global.document;
  const imageRequests = [];
  const pendingImages = [];

  global.Image = class DeferredImage {
    set src(resource) {
      this._src = resource;
      imageRequests.push(resource);
      pendingImages.push(this);
    }
    get src() {
      return this._src;
    }
  };

  const liveImg = {
    className: 'pet-image',
    alt: '',
    _src: '',
    set src(value) { this._src = value; },
    get src() { return this._src; },
    getAttribute(name) { return name === 'src' ? this._src : null; },
    remove() {
      const idx = body.children.indexOf(liveImg);
      if (idx >= 0) body.children.splice(idx, 1);
    },
  };
  const body = {
    textContent: '',
    children: [liveImg],
    appendChild(child) { this.children.push(child); },
    querySelector(selector) { return selector === '.pet-image' ? this.children[0] || null : null; },
  };
  global.document = {
    createElement() { return liveImg; },
  };
  t.after(() => {
    if (previousImage === undefined) delete global.Image;
    else global.Image = previousImage;
    if (previousDocument === undefined) delete global.document;
    else global.document = previousDocument;
  });

  const skinManager = new SkinManager();
  skinManager.setAvailableSkins(['default', 'animal_ears', 'birds']);
  const spriteView = new SpriteView();
  const renderer = { skinPrefix: 'pet-asset://skin/default/', setSkinPrefix(v) { this.skinPrefix = v; } };
  const createPet = (id) => ({
    id,
    emoji: id === 'yueqi' ? '🗡️' : '🪭',
    image: `pet-asset://skin/default/${id === 'yueqi' ? 'left' : 'right'}.webp`,
    sprites: {},
    isHungry: () => false,
    updateSkin(skinPaths) {
      this.image = skinPaths.image;
      this.imageScale = skinPaths.imageScale;
      this.sprites = skinPaths.sprites;
    },
  });
  const petA = createPet('yueqi');
  const petB = createPet('shenjiu');
  petA.element = { querySelector: (sel) => (sel === '.pet-body' ? body : null) };

  const settleImages = (failUrl = null) => {
    while (pendingImages.length > 0) {
      const img = pendingImages.shift();
      if (failUrl && img.src === failUrl) img.onerror?.(new Error('fail'));
      else img.onload?.();
    }
  };

  const applyAnimalEars = skinManager.applySkin('animal_ears', { petA, petB, spriteView, renderer });
  settleImages();
  await applyAnimalEars;
  spriteView.update(petA, 16);
  assert.equal(liveImg.src, 'pet-asset://skin/animal_ears/left.webp');

  imageRequests.length = 0;
  const applyBirds = skinManager.applySkin('birds', { petA, petB, spriteView, renderer });
  spriteView.update(petA, 16);

  // Mid-flight: live DOM and skin state remain on animal_ears, with no emoji fallback flash.
  assert.equal(liveImg.src, 'pet-asset://skin/animal_ears/left.webp');
  assert.equal(petA.image, 'pet-asset://skin/animal_ears/left.webp');
  assert.equal(renderer.skinPrefix, 'pet-asset://skin/animal_ears/');
  assert.equal(body.children.length, 1);
  assert.equal(body.textContent, '');

  const requestsForBirds = [...imageRequests];
  assert.ok(requestsForBirds.every((url) => url.startsWith('pet-asset://skin/birds/')));

  settleImages('pet-asset://skin/birds/left.webp');
  await assert.rejects(applyBirds, /Failed to load required skin images/);

  // No rollback Image() requests should have been issued for animal_ears.
  assert.deepEqual(imageRequests, requestsForBirds);
  spriteView.update(petA, 16);
  assert.equal(liveImg.src, 'pet-asset://skin/animal_ears/left.webp');
  assert.equal(body.children.length, 1);
  assert.equal(body.textContent, '');
});

test('SkinSwitchController discards a superseded preview before committing to live pets when the next preview fails', async (t) => {
  const previousImage = global.Image;
  const pendingImages = [];
  global.Image = class DeferredImage {
    set src(resource) {
      this._src = resource;
      pendingImages.push(this);
    }
    get src() { return this._src; }
  };
  t.after(() => {
    if (previousImage === undefined) delete global.Image;
    else global.Image = previousImage;
  });

  const skinManager = new SkinManager();
  skinManager.setAvailableSkins(['default', 'animal_ears', 'birds']);
  const spriteView = new SpriteView();
  const renderer = { skinPrefix: 'pet-asset://skin/default/', setSkinPrefix(v) { this.skinPrefix = v; } };
  const createPet = (id) => ({
    id,
    image: `pet-asset://skin/default/${id === 'yueqi' ? 'left' : 'right'}.webp`,
    sprites: {},
    updateSkin(skinPaths) {
      this.image = skinPaths.image;
      this.imageScale = skinPaths.imageScale;
      this.sprites = skinPaths.sprites;
    },
  });
  const petA = createPet('yueqi');
  const petB = createPet('shenjiu');
  const reports = [];
  const controller = new SkinSwitchController({
    skinManager,
    skinTargets: { petA, petB, spriteView, renderer },
    electronAPI: {
      setCurrentSkin: () => {},
      reportSkinLoaded: (skinId, result) => reports.push({ skinId, result }),
    },
    saveCurrentState: async () => {},
  });

  // Start previewing animal_ears (Skin B)
  const firstPromise = controller.applySkinById('animal_ears', { isPreview: true, requestId: 1 });
  const skinBImages = pendingImages.splice(0);

  // Before Skin B finishes loading, user switches to broken Skin C (birds)
  const secondPromise = controller.applySkinById('birds', { isPreview: true, requestId: 2 });

  // Skin B finishes preloading -> must NOT commit to live pets or currentSkinId
  skinBImages.forEach((img) => img.onload?.());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(skinManager.getCurrentSkin(), 'default');
  assert.equal(petA.image, 'pet-asset://skin/default/left.webp');

  // Skin C fails preload
  const skinCImages = pendingImages.splice(0);
  assert.ok(skinCImages.length > 0, 'queued Skin C preload should now be active');
  skinCImages.forEach((img) => {
    if (img.src.endsWith('left.webp')) img.onerror?.(new Error('missing birds left'));
    else img.onload?.();
  });
  await Promise.all([firstPromise, secondPromise]);

  assert.equal(skinManager.getCurrentSkin(), 'default', 'live skinManager must stay on default');
  assert.equal(petA.image, 'pet-asset://skin/default/left.webp', 'live pet must not be mutated to superseded Skin B');
  assert.equal(renderer.skinPrefix, 'pet-asset://skin/default/');
  assert.equal(reports.at(-1)?.skinId, 'birds');
  assert.equal(reports.at(-1)?.result?.success, false);
});
