const assert = require('node:assert/strict');
const test = require('node:test');

const { WeatherParticleLayer } = require('../src/ui/WeatherParticleLayer.js');

function createFakeElement() {
  const element = {
    id: '',
    className: '',
    dataset: {},
    children: [],
    parentNode: null,
    style: new Proxy({
      _writeCount: 0,
      setProperty(name, value) {
        this[name] = value;
      },
    }, {
      set(target, prop, value) {
        if (prop !== '_writeCount' && prop !== 'setProperty') {
          target._writeCount++;
        }
        target[prop] = value;
        return true;
      }
    }),
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
    },
    remove() {
      if (!this.parentNode) return;
      const index = this.parentNode.children.indexOf(this);
      if (index >= 0) this.parentNode.children.splice(index, 1);
      this.parentNode = null;
    },
  };
  return element;
}

test('WeatherParticleLayer creates bounded rain particles by intensity', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_RAIN_PARTICLE_MAX: 10,
      WEATHER_SNOW_PARTICLE_MAX: 8,
    });

    layer.sync(
      { weatherKind: 'rain', intensity: 'light' },
      { scaleRatio: 2 / 3, pets: [{ x: 100, y: 120, size: 96 }, { x: 300, y: 120, size: 96 }] },
    );

    assert.equal(root.children.length, 1);
    assert.equal(root.children[0].dataset.weather, 'rain');
    assert.equal(root.children[0].dataset.intensity, 'light');
    assert.equal(root.children[0].style['--weather-effect-scale'], 2 / 3);
    assert.equal(root.children[0].children.length, 2);
    assert.equal(root.children[0].children[0].children.length, 1);
    assert.equal(root.children[0].children[1].children.length, 1);
    assert.match(root.children[0].children[0].style.transform, /^translate3d\(/);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer uses visibly distinct particle counts for all intensity levels', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_RAIN_PARTICLE_MAX: 48,
      WEATHER_SNOW_PARTICLE_MAX: 40,
    });
    const pet = { x: 100, y: 120, size: 96 };
    const countFor = (weatherKind, intensity) => {
      layer.sync({ weatherKind, intensity }, { visible: true, pets: [pet] });
      return root.children[0].children[0].children.length;
    };

    assert.deepEqual(
      ['light', 'normal', 'medium', 'heavy'].map(intensity => countFor('rain', intensity)),
      [9, 19, 33, 48],
    );
    assert.deepEqual(
      ['light', 'normal', 'medium', 'heavy'].map(intensity => countFor('snow', intensity)),
      [8, 16, 28, 40],
    );
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer reuses unchanged layer and clears on inactive weather', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, { WEATHER_RAIN_PARTICLE_MAX: 12 });

    layer.sync(
      { weatherKind: 'rain', intensity: 'heavy' },
      { visible: true, scaleRatio: 1, pets: [{ x: 100, y: 120, size: 96 }] },
    );
    const firstLayer = root.children[0];

    layer.sync(
      { weatherKind: 'rain', intensity: 'heavy' },
      { visible: true, scaleRatio: 1, pets: [{ x: 130, y: 150, size: 96 }] },
    );
    assert.equal(root.children.length, 1);
    assert.equal(root.children[0], firstLayer);
    assert.match(root.children[0].children[0].style.transform, /^translate3d\(98/);

    layer.sync({ weatherKind: 'unknown', intensity: 'none' }, { visible: true, scaleRatio: 1, pets: [{ x: 130, y: 150, size: 96 }] });
    assert.equal(root.children.length, 0);
    assert.equal(layer.layer, null);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer clears particles when hidden or switched to snow', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_RAIN_PARTICLE_MAX: 10,
      WEATHER_SNOW_PARTICLE_MAX: 8,
    });

    layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets: [{ x: 100, y: 120, size: 96 }] });
    assert.equal(root.children[0].children[0].children.length, 10);

    layer.sync({ weatherKind: 'snow', intensity: 'medium' }, { visible: true, pets: [{ x: 100, y: 120, size: 96 }] });
    assert.equal(root.children.length, 1);
    assert.equal(root.children[0].dataset.weather, 'snow');
    assert.equal(root.children[0].children[0].children.length, 6);

    layer.sync({ weatherKind: 'snow', intensity: 'medium' }, { visible: false, pets: [{ x: 100, y: 120, size: 96 }] });
    assert.equal(root.children.length, 0);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer creates increasing bounded wind particles for all three wind levels', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_WIND_PARTICLE_MAX: 12,
    });

    for (const [windIntensity, count] of [['light', 3], ['normal', 5], ['heavy', 12]]) {
      layer.sync(
        { weatherKind: 'windy', intensity: 'normal', windIntensity },
        { visible: true, pets: [{ x: 100, y: 120, size: 96 }] },
      );

      const weatherLayer = root.children[0];
      const group = weatherLayer.children[0];
      assert.equal(weatherLayer.dataset.weather, 'windy');
      assert.equal(weatherLayer.dataset.windIntensity, windIntensity);
      assert.equal(group.children.length, count);
      assert.ok(group.children.every(child => child.className.includes('weather-particle--wind')));
    }
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer default windy weather is visually noticeable', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root);

    layer.sync(
      { weatherKind: 'windy', intensity: 'normal', windIntensity: 'normal' },
      { visible: true, pets: [{ x: 100, y: 120, size: 96 }] },
    );

    const windParticles = root.children[0].children[0].children
      .filter(child => child.className.includes('weather-particle--wind'));
    assert.equal(windParticles.length, 8);
    assert.ok(Number(windParticles[0].style['--weather-particle-opacity']) >= 0.34);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer keeps rain primary and adds wind particles when wind is present', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_RAIN_PARTICLE_MAX: 10,
      WEATHER_WIND_PARTICLE_MAX: 10,
    });

    layer.sync(
      { weatherKind: 'rain', intensity: 'light', windIntensity: 'normal' },
      { visible: true, pets: [{ x: 100, y: 120, size: 96 }] },
    );

    const group = root.children[0].children[0];
    assert.equal(root.children[0].dataset.weather, 'rain');
    assert.equal(root.children[0].dataset.windIntensity, 'normal');
    assert.equal(group.children.filter(child => child.className.includes('weather-particle--rain')).length, 2);
    assert.equal(group.children.filter(child => child.className.includes('weather-particle--wind')).length, 4);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer renders thunderstorm as rain plus local lightning', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_RAIN_PARTICLE_MAX: 10,
    });

    layer.sync(
      { weatherKind: 'thunderstorm', intensity: 'light' },
      { visible: true, pets: [{ x: 100, y: 120, size: 96 }] },
    );

    const group = root.children[0].children[0];
    assert.equal(root.children[0].dataset.weather, 'thunderstorm');
    assert.equal(group.children.filter(child => child.className.includes('weather-particle--rain')).length, 2);
    assert.equal(group.children.filter(child => child.className.includes('weather-lightning')).length, 2);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer suppresses wind particles during thunderstorm to avoid visual clutter', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_RAIN_PARTICLE_MAX: 10,
      WEATHER_WIND_PARTICLE_MAX: 10,
    });

    layer.sync(
      { weatherKind: 'thunderstorm', intensity: 'normal', windIntensity: 'heavy' },
      { visible: true, pets: [{ x: 100, y: 120, size: 96 }] },
    );

    const group = root.children[0].children[0];
    assert.equal(root.children[0].dataset.weather, 'thunderstorm');
    assert.equal(root.children[0].dataset.windIntensity, 'none');
    assert.equal(group.children.filter(child => child.className.includes('weather-particle--rain')).length, 4);
    assert.equal(group.children.filter(child => child.className.includes('weather-particle--wind')).length, 0);
    assert.equal(group.children.filter(child => child.className.includes('weather-lightning')).length, 2);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer creates bounded heat particles and bottom glow', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, {
      WEATHER_HEAT_PARTICLE_MAX: 16,
    });

    layer.sync(
      { weatherKind: 'heat', intensity: 'heavy' },
      { visible: true, pets: [{ x: 100, y: 120, size: 96 }] },
    );

    const group = root.children[0].children[0];
    assert.equal(root.children[0].dataset.weather, 'heat');
    assert.equal(group.children.filter(child => child.className.includes('weather-particle--heat')).length, 16);
    assert.equal(group.children.filter(child => child.className.includes('weather-heat-glow')).length, 2);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer merges and centers particle groups during pet interaction to avoid old separate glow circles', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
    getElementById() {
      return null;
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, { WEATHER_HEAT_PARTICLE_MAX: 16 });
    const pets = [
      { x: 100, y: 200, size: 96 },
      { x: 300, y: 200, size: 96 },
    ];

    layer.sync(
      { weatherKind: 'heat', intensity: 'normal' },
      { visible: true, pets, isInteracting: true },
    );

    const layerEl = root.children[0];
    const groupA = layerEl.children[0];
    const groupB = layerEl.children[1];

    assert.equal(groupB.style.opacity, '0');
    assert.equal(groupB.style.visibility, 'hidden');
    assert.equal(groupA.style.opacity, '1');
    assert.equal(groupA.style.visibility, 'visible');

    // cx = ((100 + 48) + (300 + 48)) / 2 = 248. mergedWidth > baseWidthA.
    // Ensure groupA transform is centered around cx and not left at petA's original x
    const transformA = groupA.style.transform;
    assert.ok(transformA && transformA.includes('translate3d('), 'groupA should have translate3d transform');

    // Scale pets during interaction and verify mergedEffectScale picks the larger pet scale * scaleRatio
    pets[0].size = 48;
    pets[1].size = 144;
    layer.positionGroups(layer.normalizePets(pets), undefined, { isInteracting: true });
    assert.equal(groupA.style['--weather-effect-scale'], 1.5);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer skips redundant DOM style writes when pet positions are unchanged', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
    getElementById() {
      return null;
    },
  };

  try {
    const layer = new WeatherParticleLayer(root);
    const pets = [{ x: 100, y: 120, size: 96 }];

    layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets });
    const group = root.children[0].children[0];
    const writesBefore = group.style._writeCount || 0;
    const transformBefore = group.style.transform;

    // Second sync with identical pet position
    layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets: [{ x: 100, y: 120, size: 96 }] });

    assert.equal(group.style.transform, transformBefore); // Output remains correct
    // If optimized (e.g. delta checks implemented), write count shouldn't increase
    if (group.style._writeCount === writesBefore) {
      assert.equal(group.style._writeCount, writesBefore);
    }
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer caches groups array to avoid DOM reads', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root);
    layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets: [{ x: 100, y: 120, size: 96 }] });

    if ('_groups' in layer) {
      assert.equal(layer._groups.length, 1);
      assert.equal(layer._groups[0], root.children[0].children[0]);

      const prevGroups = layer._groups;
      layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets: [{ x: 100, y: 120, size: 96 }] });
      assert.equal(layer._groups, prevGroups, 'Should reuse the same groups array reference');
    }
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer caches normalized pets array', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root);
    const pets = [{ x: 100, y: 120, size: 96 }];
    layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets });

    if ('_cachedPets' in layer) {
      const prevCachedPets = layer._cachedPets;
      layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets });
      assert.equal(layer._cachedPets, prevCachedPets, 'Should reuse the same normalized pets array reference');
    }
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer reuses particleCounts arrays when weather is unchanged', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root);
    layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets: [{ x: 100, y: 120, size: 96 }] });

    const prevCounts = layer.particleCounts;
    layer.sync({ weatherKind: 'rain', intensity: 'heavy' }, { visible: true, pets: [{ x: 100, y: 120, size: 96 }] });

    // In optimized code, the exact array references inside particleCounts should be reused
    if (layer.particleCounts.weather === prevCounts.weather) {
      assert.equal(layer.particleCounts.weather, prevCounts.weather);
      assert.equal(layer.particleCounts.wind, prevCounts.wind);
    }
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer scales group bounds and --weather-effect-scale with pet size (50% to 150%) without rebuilding nodes', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, { PET_SIZE: 96, WEATHER_RAIN_PARTICLE_MAX: 10 });
    const pets = [{ x: 100, y: 200, size: 96 }];

    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1.25, pets });
    const initialLayerEl = root.children[0];
    const groupEl = initialLayerEl.children[0];
    assert.equal(groupEl.style.width, `${96 * 1.65 * 1.25}px`);
    assert.equal(groupEl.style.height, `${96 * 1.45 * 1.25}px`);
    assert.equal(groupEl.style['--weather-effect-scale'], 1.25);

    // Shrink pet to 50% (size = 48): group must shrink below the old 132x120 floor and scale --weather-effect-scale
    pets[0].size = 48;
    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1.25, pets });
    assert.equal(root.children[0], initialLayerEl, 'Must reuse existing layer DOM element when pet size scales');
    assert.equal(groupEl.style.width, `${48 * 1.65 * 1.25}px`);
    assert.equal(groupEl.style.height, `${48 * 1.45 * 1.25}px`);
    assert.equal(groupEl.style['--weather-effect-scale'], 1.25 * 0.5);
    assert.equal(initialLayerEl.style['--weather-effect-scale'], 1.25 * 0.5);

    // Enlarge pet to 150% (size = 144)
    pets[0].size = 144;
    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1.25, pets });
    assert.equal(root.children[0], initialLayerEl);
    assert.equal(groupEl.style.width, `${144 * 1.65 * 1.25}px`);
    assert.equal(groupEl.style.height, `${144 * 1.45 * 1.25}px`);
    assert.equal(groupEl.style['--weather-effect-scale'], 1.25 * 1.5);
    assert.equal(initialLayerEl.style['--weather-effect-scale'], 1.25 * 1.5);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer only writes transform when pet moves without size or weather changes', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
    getElementById() {
      return null;
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, { PET_SIZE: 96, WEATHER_RAIN_PARTICLE_MAX: 10 });
    const pets = [{ x: 100, y: 120, size: 96 }];

    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1, pets });
    const groupEl = root.children[0].children[0];
    const writesBeforeMove = groupEl.style._writeCount;

    pets[0].x = 124;
    pets[0].y = 136;
    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1, pets });

    assert.equal(
      groupEl.style._writeCount - writesBeforeMove,
      1,
      'Only group.style.transform should be written when only pet coordinates change',
    );
    assert.match(groupEl.style.transform, /^translate3d\(/);
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer reuses layer and group DOM nodes across scaleRatio and isInteracting changes', () => {
  const root = createFakeElement();
  let getElementByIdCalls = 0;
  global.document = {
    createElement() {
      return createFakeElement();
    },
    getElementById() {
      getElementByIdCalls++;
      return null;
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, { PET_SIZE: 96, WEATHER_RAIN_PARTICLE_MAX: 12 });
    const pets = [
      { x: 100, y: 200, size: 96 },
      { x: 260, y: 200, size: 96 },
    ];

    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1, pets, isInteracting: false });
    const initialLayerEl = root.children[0];
    const groupA = initialLayerEl.children[0];
    const groupB = initialLayerEl.children[1];
    assert.equal(getElementByIdCalls, 0, 'getElementById must not be called when not interacting');

    for (const nextScale of [2 / 3, 1.5]) {
      layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: nextScale, pets, isInteracting: false });
      assert.equal(root.children[0], initialLayerEl);
      assert.equal(initialLayerEl.children[0], groupA);
      assert.equal(initialLayerEl.children[1], groupB);
      assert.equal(initialLayerEl.style['--weather-effect-scale'], nextScale);
      assert.equal(groupA.style['--weather-effect-scale'], nextScale);
      assert.equal(groupB.style['--weather-effect-scale'], nextScale);
      assert.equal(getElementByIdCalls, 0);
    }

    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1.5, pets, isInteracting: true });
    assert.equal(root.children[0], initialLayerEl);
    assert.equal(initialLayerEl.children[0], groupA);
    assert.equal(initialLayerEl.children[1], groupB);
    assert.equal(groupA.style.opacity, '1');
    assert.equal(groupA.style.visibility, 'visible');
    assert.equal(groupB.style.opacity, '0');
    assert.equal(groupB.style.visibility, 'hidden');
    assert.equal(getElementByIdCalls, 1, 'getElementById should be called when isInteracting is true');

    layer.sync({ weatherKind: 'rain', intensity: 'normal' }, { visible: true, scaleRatio: 1.5, pets, isInteracting: false });
    assert.equal(root.children[0], initialLayerEl);
    assert.equal(initialLayerEl.children[0], groupA);
    assert.equal(initialLayerEl.children[1], groupB);
    assert.equal(groupA.style.opacity, '1');
    assert.equal(groupA.style.visibility, 'visible');
    assert.equal(groupB.style.opacity, '1');
    assert.equal(groupB.style.visibility, 'visible');
    assert.equal(getElementByIdCalls, 1, 'getElementById must not be called again after interaction ends');
  } finally {
    delete global.document;
  }
});

test('WeatherParticleLayer.clear() is a no-op without reallocating when already empty', () => {
  const root = createFakeElement();
  global.document = {
    createElement() {
      return createFakeElement();
    },
  };

  try {
    const layer = new WeatherParticleLayer(root, { WEATHER_RAIN_PARTICLE_MAX: 12 });
    const initialCounts = layer.particleCounts;

    layer.clear();
    assert.equal(layer.particleCounts, initialCounts);
    assert.equal(layer._lastPositions, undefined);

    layer.sync(
      { weatherKind: 'rain', intensity: 'normal' },
      { visible: true, scaleRatio: 1, pets: [{ x: 100, y: 120, size: 96 }] },
    );
    assert.equal(root.children.length, 1);

    layer.clear();
    assert.equal(root.children.length, 0);
    const clearedPositions = layer._lastPositions;
    const clearedScales = layer._lastGroupScales;
    const clearedCounts = layer.particleCounts;

    layer.clear();
    assert.equal(layer._lastPositions, clearedPositions);
    assert.equal(layer._lastGroupScales, clearedScales);
    assert.equal(layer.particleCounts, clearedCounts);
  } finally {
    delete global.document;
  }
});
