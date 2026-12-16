const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { DialogBubble } = require('../src/ui/DialogBubble');

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createFakeElement(rect = null) {
  const classes = new Set();
  const style = {};
  style.setProperty = (name, value) => {
    style[name] = value;
  };
  const element = {
    children: [],
    style,
    classList: {
      add(className) {
        classes.add(className);
      },
      contains(className) {
        return classes.has(className);
      },
    },
    appendChild(child) {
      child.parentElement = element;
      element.children.push(child);
    },
    remove() {
      element.removed = true;
    },
  };
  if (rect) {
    element.getBoundingClientRect = () => rect;
  }
  return element;
}

function withFakeDocument(run, createElement = createFakeElement) {
  const originalDocument = global.document;
  global.document = {
    createElement() {
      const element = createElement();
      element.remove = function remove() {
        element.removed = true;
        if (element.parentElement) {
          element.parentElement.children = element.parentElement.children.filter((child) => child !== element);
        }
      };
      return element;
    },
  };

  try {
    return run();
  } finally {
    global.document = originalDocument;
  }
}

test('personal dialog bubbles wrap long English text', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'dialog-bubble.css'), 'utf8');
  const rule = css.match(/\.dialog-bubble\s*\{[^}]+\}/s)?.[0] || '';

  assert.match(rule, /width:\s*max-content/);
  assert.match(rule, /max-width:\s*min\(/);
  assert.match(rule, /white-space:\s*pre-wrap/);
  assert.match(rule, /overflow-wrap:\s*break-word/);
});

test('showInteraction lifts overlapping greet bubbles', () => {
  const bubbleRects = [
    { left: 100, right: 260, top: 100, bottom: 150 },
    { left: 170, right: 330, top: 110, bottom: 160 },
  ];

  withFakeDocument(() => {
    const originalDialogues = global.DIALOGUES;
    const originalConfig = global.CONFIG;
    const originalRandom = Math.random;
    global.DIALOGUES = {
      greet: {
        yueqi: ['Xiao-Jiu, are you also here?'],
        shenjiu: ['Hmph. Why are you everywhere?'],
      },
    };
    global.CONFIG = { INTERACTION_DURATION: 4000 };
    Math.random = () => 0;

    const dialogBubble = new DialogBubble();
    const yueqi = { id: 'yueqi', element: createFakeElement() };
    const shenjiu = { id: 'shenjiu', element: createFakeElement() };

    try {
      dialogBubble.showInteraction(yueqi, shenjiu, 'greet');
    } finally {
      global.DIALOGUES = originalDialogues;
      global.CONFIG = originalConfig;
      Math.random = originalRandom;
    }

    const secondBubble = dialogBubble.activeBubbles.get('shenjiu');
    assert.equal(secondBubble.style['--bubble-stack-offset'], '68px');
  }, () => createFakeElement(bubbleRects.shift()));
});

test('stale bubble timers do not remove a newer bubble for the same pet', async () => {
  await withFakeDocument(async () => {
    const dialogBubble = new DialogBubble();
    const pet = { id: 'yueqi', element: createFakeElement() };

    dialogBubble.show(pet, 'old bubble', 20);
    const oldBubble = dialogBubble.activeBubbles.get(pet.id);

    dialogBubble.show(pet, 'new bubble', 1000);
    const newBubble = dialogBubble.activeBubbles.get(pet.id);

    await wait(30);

    assert.equal(oldBubble.removed, true);
    assert.equal(dialogBubble.activeBubbles.get(pet.id), newBubble);
    assert.equal(newBubble.removed, undefined);
  });
});

test('removeForPets hides personal bubbles for both pets before interaction bubbles render', () => {
  withFakeDocument(() => {
    const dialogBubble = new DialogBubble();
    const yueqi = { id: 'yueqi', element: createFakeElement() };
    const shenjiu = { id: 'shenjiu', element: createFakeElement() };

    dialogBubble.show(yueqi, 'personal yueqi', 1000);
    dialogBubble.show(shenjiu, 'personal shenjiu', 1000);

    dialogBubble.removeForPets([yueqi, shenjiu]);

    assert.equal(dialogBubble.activeBubbles.has('yueqi'), false);
    assert.equal(dialogBubble.activeBubbles.has('shenjiu'), false);
    assert.equal(yueqi.element.children.length, 0);
    assert.equal(shenjiu.element.children.length, 0);
  });
});

test('remove clears scheduled bubble timers', () => {
  withFakeDocument(() => {
    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    let nextTimerId = 1;
    const clearedTimers = [];

    global.setTimeout = () => nextTimerId++;
    global.clearTimeout = (timerId) => clearedTimers.push(timerId);

    try {
      const dialogBubble = new DialogBubble();
      const pet = { id: 'yueqi', element: createFakeElement() };

      dialogBubble.show(pet, 'temporary bubble', 1000);
      assert.equal(dialogBubble.activeBubbleTimers.has(pet.id), true);

      dialogBubble.remove(pet.id);

      assert.deepEqual(clearedTimers, [1, 2]);
      assert.equal(dialogBubble.activeBubbleTimers.has(pet.id), false);
      assert.equal(dialogBubble.activeBubbles.has(pet.id), false);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });
});

test('show removes an existing bubble and safely returns when the pet has no element', () => {
  withFakeDocument(() => {
    const dialogBubble = new DialogBubble();
    const pet = { id: 'yueqi', element: createFakeElement() };

    dialogBubble.show(pet, 'visible', 1000);
    const firstBubble = dialogBubble.activeBubbles.get(pet.id);

    pet.element = null;
    dialogBubble.show(pet, 'hidden', 1000);

    assert.equal(firstBubble.removed, true);
    assert.equal(dialogBubble.activeBubbles.has(pet.id), false);
  });
});

test('show applies horizontal offset when rendering interaction bubbles', () => {
  withFakeDocument(() => {
    const dialogBubble = new DialogBubble();
    const pet = { id: 'yueqi', element: createFakeElement() };

    dialogBubble.show(pet, 'offset bubble', 1000, 24);

    const bubble = dialogBubble.activeBubbles.get(pet.id);
    assert.equal(bubble.textContent, 'offset bubble');
    assert.equal(bubble.style.left, 'calc(50% + 24px)');
  });
});

test('showIdleChatter prefers weather chatter when the weather roll succeeds', () => {
  withFakeDocument(() => {
    const originalDialogues = global.DIALOGUES;
    const originalRandom = Math.random;
    global.DIALOGUES = {
      idle: { yueqi: ['idle text'] },
      weather_rain: { yueqi: ['rain text'] },
    };
    Math.random = () => 0;

    try {
      const dialogBubble = new DialogBubble();
      const pet = { id: 'yueqi', weatherKind: 'rain', element: createFakeElement() };

      dialogBubble.showIdleChatter(pet);

      assert.equal(dialogBubble.activeBubbles.get(pet.id).textContent, 'rain text');
    } finally {
      global.DIALOGUES = originalDialogues;
      Math.random = originalRandom;
    }
  });
});

test('showIdleChatter can use wind, thunderstorm, and heat weather chatter', () => {
  withFakeDocument(() => {
    const originalDialogues = global.DIALOGUES;
    const originalRandom = Math.random;
    global.DIALOGUES = {
      idle: { yueqi: ['idle text'], shenjiu: ['idle shenjiu'] },
      weather_windy: { yueqi: ['wind text'] },
      weather_thunderstorm: { shenjiu: ['thunder text'] },
      weather_heat: { yueqi: ['heat yueqi'], shenjiu: ['heat shenjiu'] },
    };
    Math.random = () => 0;

    try {
      const dialogBubble = new DialogBubble();
      const yueqi = { id: 'yueqi', weatherKind: 'windy', element: createFakeElement() };
      const shenjiu = { id: 'shenjiu', weatherKind: 'thunderstorm', element: createFakeElement() };
      const yueqiHeat = { id: 'yueqi', weatherKind: 'heat', element: createFakeElement() };

      dialogBubble.showIdleChatter(yueqi);
      dialogBubble.showIdleChatter(shenjiu);
      assert.equal(dialogBubble.activeBubbles.get(yueqi.id).textContent, 'wind text');
      assert.equal(dialogBubble.activeBubbles.get(shenjiu.id).textContent, 'thunder text');

      dialogBubble.showIdleChatter(yueqiHeat);
      assert.equal(dialogBubble.activeBubbles.get(yueqiHeat.id).textContent, 'heat yueqi');
    } finally {
      global.DIALOGUES = originalDialogues;
      Math.random = originalRandom;
    }
  });
});

test('showStatWarning renders the first matching low-stat warning', () => {
  withFakeDocument(() => {
    const originalDialogues = global.DIALOGUES;
    const originalRandom = Math.random;
    global.DIALOGUES = {
      hungry: { yueqi: ['hungry text'] },
      lowQi: { yueqi: ['low qi text'] },
      lowMood: { yueqi: ['low mood text'] },
    };
    Math.random = () => 0;

    try {
      const dialogBubble = new DialogBubble();
      const pet = {
        id: 'yueqi',
        element: createFakeElement(),
        isHungry: () => false,
        isLowQi: () => true,
        isLowMood: () => true,
      };

      dialogBubble.showStatWarning(pet);

      assert.equal(dialogBubble.activeBubbles.get(pet.id).textContent, 'low qi text');
    } finally {
      global.DIALOGUES = originalDialogues;
      Math.random = originalRandom;
    }
  });
});

test('showInteraction centers close interaction bubbles around the shared overlay', () => {
  withFakeDocument(() => {
    const originalDialogues = global.DIALOGUES;
    const originalConfig = global.CONFIG;
    const originalRandom = Math.random;
    global.DIALOGUES = {
      hug: {
        yueqi: ['yueqi hug'],
        shenjiu: ['shenjiu hug'],
      },
    };
    global.CONFIG = { INTERACTION_DURATION: 4000 };
    Math.random = () => 0;

    try {
      const dialogBubble = new DialogBubble();
      const yueqi = { id: 'yueqi', x: 100, size: 96, element: createFakeElement() };
      const shenjiu = { id: 'shenjiu', x: 260, size: 96, element: createFakeElement() };

      dialogBubble.showInteraction(yueqi, shenjiu, 'hug');

      assert.equal(dialogBubble.activeBubbles.get('yueqi').textContent, 'yueqi hug');
      assert.equal(dialogBubble.activeBubbles.get('shenjiu').textContent, 'shenjiu hug');
      assert.equal(dialogBubble.activeBubbles.get('yueqi').style.left, 'calc(50% + 35px)');
      assert.equal(dialogBubble.activeBubbles.get('shenjiu').style.left, 'calc(50% + -35px)');
    } finally {
      global.DIALOGUES = originalDialogues;
      global.CONFIG = originalConfig;
      Math.random = originalRandom;
    }
  });
});

test('dialog-bubble.css defines @starting-style, fade-out state, and prefers-reduced-motion', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'dialog-bubble.css'), 'utf8');

  // Verify @starting-style block
  assert.match(css, /@starting-style\s*\{[^}]*\.dialog-bubble\s*\{[^}]*opacity:\s*0/s);
  assert.match(css, /@starting-style\s*\{[^}]*\.dialog-bubble\s*\{[^}]*transform:\s*translateX\(-50%\)\s*translateY\(8px\)\s*scale\(0\.9\)/s);

  // Verify .dialog-bubble--fade-out exit state
  const fadeOutRule = css.match(/\.dialog-bubble--fade-out\s*\{[^}]+\}/s)?.[0] || '';
  assert.match(fadeOutRule, /opacity:\s*0/);
  assert.match(fadeOutRule, /transform:\s*translateX\(-50%\)\s*translateY\(-10px\)\s*scale\(0\.9\)/);
  assert.match(fadeOutRule, /transition:\s*opacity\s+0\.5s/);

  // Verify prefers-reduced-motion media query
  const reducedMotionRule = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(reducedMotionRule.length > 0, 'reduced motion rule should exist');
  assert.match(reducedMotionRule, /transform:\s*translateX\(-50%\);/);
});

test('dialog bubble coordinates exit with getAnimations() finished promise', async () => {
  await withFakeDocument(async () => {
    let animationFinishedResolve;
    const finishedPromise = new Promise((resolve) => {
      animationFinishedResolve = resolve;
    });

    const fakeAnimation = {
      finished: finishedPromise,
      cancelCalled: false,
      cancel() {
        this.cancelCalled = true;
      },
    };

    const dialogBubble = new DialogBubble();
    const pet = { id: 'yueqi', element: createFakeElement() };

    dialogBubble.show(pet, 'animated exit bubble', 600);
    const bubble = dialogBubble.activeBubbles.get(pet.id);
    bubble.getAnimations = () => [fakeAnimation];

    // Wait for fadeTimer (600 - 500 = 100ms) to fire
    await wait(150);

    assert.equal(bubble.classList.contains('dialog-bubble--fade-out'), true);
    assert.equal(bubble.removed, undefined, 'bubble should still be mounted while animation is running');

    // Finish animation
    animationFinishedResolve();
    await wait(20);

    assert.equal(bubble.removed, true, 'bubble should be removed upon animation finished');
    assert.equal(dialogBubble.activeBubbles.has(pet.id), false);
    assert.equal(dialogBubble.activeBubbleTimers.has(pet.id), false);
  });
});

test('remove(petId) cancels running animations and cleans up synchronously', () => {
  withFakeDocument(() => {
    let cancelCalled = false;
    const fakeAnimation = {
      finished: new Promise(() => {}),
      cancel() {
        cancelCalled = true;
      },
    };

    const dialogBubble = new DialogBubble();
    const pet = { id: 'yueqi', element: createFakeElement() };

    dialogBubble.show(pet, 'cancel test bubble', 1000);
    const bubble = dialogBubble.activeBubbles.get(pet.id);
    bubble.getAnimations = () => [fakeAnimation];

    dialogBubble.remove(pet.id);

    assert.equal(cancelCalled, true, 'active animations should be cancelled');
    assert.equal(bubble.removed, true, 'bubble should be removed synchronously');
    assert.equal(dialogBubble.activeBubbles.has(pet.id), false);
    assert.equal(dialogBubble.activeBubbleTimers.has(pet.id), false);
  });
});

test('rapid re-triggering cleans up previous bubble and timers cleanly', async () => {
  await withFakeDocument(async () => {
    const dialogBubble = new DialogBubble();
    const pet = { id: 'yueqi', element: createFakeElement() };

    dialogBubble.show(pet, 'bubble 1', 1000);
    const bubble1 = dialogBubble.activeBubbles.get(pet.id);

    dialogBubble.show(pet, 'bubble 2', 1000);
    const bubble2 = dialogBubble.activeBubbles.get(pet.id);

    dialogBubble.show(pet, 'bubble 3', 1000);
    const bubble3 = dialogBubble.activeBubbles.get(pet.id);

    assert.equal(bubble1.removed, true);
    assert.equal(bubble2.removed, true);
    assert.equal(bubble3.removed, undefined);
    assert.equal(dialogBubble.activeBubbles.get(pet.id), bubble3);

    dialogBubble.remove(pet.id);
    assert.equal(bubble3.removed, true);
    assert.equal(dialogBubble.activeBubbles.has(pet.id), false);
    assert.equal(dialogBubble.activeBubbleTimers.has(pet.id), false);
  });
});

test('dialog-bubble.css defines flipped downwards state, arrow inversion, and motion reduction', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'dialog-bubble.css'), 'utf8');

  assert.match(css, /\.dialog-bubble--flipped\s*\{[^}]*top:\s*calc\(100%\s*\+\s*10px/);
  assert.match(css, /\.dialog-bubble--flipped::after\s*\{[^}]*bottom:\s*100%/);
  assert.match(css, /\.dialog-bubble--flipped::after\s*\{[^}]*border-bottom-color:\s*var\(--color-cloud\)/);
  assert.match(css, /@starting-style\s*\{[\s\S]*\.dialog-bubble\.dialog-bubble--flipped/);
});

test('DialogBubble.shouldFlipDownwards detects top clipping correctly', () => {
  // 1. When bubble.getBoundingClientRect().top < minTopGap
  const bubbleNearTop = { getBoundingClientRect: () => ({ top: 4, height: 40, width: 100 }) };
  assert.equal(DialogBubble.shouldFlipDownwards(null, bubbleNearTop), true);

  const bubbleSafe = { getBoundingClientRect: () => ({ top: 120, height: 40, width: 100 }) };
  assert.equal(DialogBubble.shouldFlipDownwards(null, bubbleSafe), false);

  // 2. When pet.element.getBoundingClientRect().top < 65
  const petElementNearTop = { element: { getBoundingClientRect: () => ({ top: 30, height: 96 }) } };
  assert.equal(DialogBubble.shouldFlipDownwards(petElementNearTop, null), true);

  // 3. When pet.y < 65
  assert.equal(DialogBubble.shouldFlipDownwards({ y: 20 }, null), true);
  assert.equal(DialogBubble.shouldFlipDownwards({ y: 200 }, null), false);
});

test('DialogBubble.show flips bubble downwards and avoids overlap downwards when near top edge', () => {
  withFakeDocument(() => {
    const dialogBubble = new DialogBubble();
    const petA = { id: 'yueqi', y: 30, element: createFakeElement() };
    const petB = { id: 'shenjiu', y: 30, element: createFakeElement() };

    dialogBubble.show(petA, 'Yueqi at top');
    const bubbleA = dialogBubble.activeBubbles.get('yueqi');
    assert.equal(bubbleA.classList.contains('dialog-bubble--flipped'), true);

    // Provide getBoundingClientRect for both so avoidPersonalBubbleOverlap calculates downward stack offset
    bubbleA.getBoundingClientRect = () => ({ left: 100, right: 220, top: 126, bottom: 166 });

    dialogBubble.show(petB, 'Shenjiu at top');
    const bubbleB = dialogBubble.activeBubbles.get('shenjiu');
    assert.equal(bubbleB.classList.contains('dialog-bubble--flipped'), true);

    bubbleB.getBoundingClientRect = () => ({ left: 140, right: 260, top: 126, bottom: 166 });
    dialogBubble.avoidPersonalBubbleOverlap('shenjiu', bubbleB);

    assert.ok(bubbleB.style['--bubble-stack-offset']);
    const offset = parseInt(bubbleB.style['--bubble-stack-offset'], 10);
    assert.ok(offset > 0, 'overlap should push flipped bubble downwards');
  });
});

test('avoidPersonalBubbleOverlap flips second bubble downwards when upward lift would clip top edge', () => {
  const rects = [
    { left: 100, right: 220, top: 20, bottom: 60 },
    { left: 120, right: 240, top: 20, bottom: 60 },
  ];

  withFakeDocument(() => {
    const dialogBubble = new DialogBubble();
    const petA = { id: 'yueqi', y: 75, element: createFakeElement() };
    const petB = { id: 'shenjiu', y: 75, element: createFakeElement() };

    dialogBubble.show(petA, 'First bubble');
    const bubbleA = dialogBubble.activeBubbles.get('yueqi');
    assert.equal(bubbleA.classList.contains('dialog-bubble--flipped'), false);

    dialogBubble.show(petB, 'Second bubble');
    const bubbleB = dialogBubble.activeBubbles.get('shenjiu');
    assert.equal(bubbleB.classList.contains('dialog-bubble--flipped'), true);
    assert.equal(bubbleB.style['--bubble-stack-offset'], undefined);
  }, () => {
    const rect = rects.shift();
    const bubble = createFakeElement(rect);
    bubble.getBoundingClientRect = () => bubble.classList.contains('dialog-bubble--flipped')
      ? { ...rect, top: 181, bottom: 221 }
      : rect;
    return bubble;
  });
});

test('a downward-facing bubble clears an overlapping upward-facing bubble at a different pet height', () => {
  const rects = [
    { left: 100, right: 280, top: 130, bottom: 200, height: 70 },
    { left: 120, right: 300, top: -70, bottom: 0, height: 70 },
  ];

  withFakeDocument(() => {
    const dialogBubble = new DialogBubble();
    const lowerPet = { id: 'yueqi', element: createFakeElement() };
    const upperPet = { id: 'shenjiu', element: createFakeElement() };

    try {
      dialogBubble.show(lowerPet, 'Bubble above the lower pet');
      dialogBubble.show(upperPet, 'Bubble below the upper pet');

      const lowerBubble = dialogBubble.activeBubbles.get(lowerPet.id);
      const upperBubble = dialogBubble.activeBubbles.get(upperPet.id);
      assert.equal(lowerBubble.classList.contains('dialog-bubble--flipped'), false);
      assert.equal(upperBubble.classList.contains('dialog-bubble--flipped'), true);
      const lowerRect = lowerBubble.getBoundingClientRect();
      const upperRect = upperBubble.getBoundingClientRect();
      assert.equal(DialogBubble.rectsOverlap(lowerRect, upperRect), false);
      assert.ok(upperRect.top >= lowerRect.bottom + 8, 'keep the gap after downward stacking');
    } finally {
      dialogBubble.removeForPets([lowerPet, upperPet]);
    }
  }, () => {
    const rect = rects.shift();
    const bubble = createFakeElement();
    bubble.getBoundingClientRect = () => {
      if (!bubble.classList.contains('dialog-bubble--flipped')) return rect;
      const offset = parseFloat(bubble.style['--bubble-stack-offset']) || 0;
      return { ...rect, top: 116 + offset, bottom: 186 + offset };
    };
    return bubble;
  });
});

for (const scale of [1, 2 / 3, 1.5]) {
  test(`bubble placement remains clear after the entry transform finishes at scale ${scale}`, () => {
    const system = new DialogBubble();
    const other = createFakeElement({ left: 100 * scale, right: 280 * scale, top: 130 * scale, bottom: 200 * scale });
    const bubble = createFakeElement({ left: 167 * scale, right: 329 * scale, top: 127.5 * scale, bottom: 190.5 * scale });
    bubble.classList.add('dialog-bubble--flipped');
    bubble.offsetParent = {
      offsetWidth: 96, offsetHeight: 96,
      getBoundingClientRect: () => ({ left: 200 * scale, top: 0, width: 96 * scale, height: 96 * scale }),
    };
    Object.assign(bubble, { offsetWidth: 180, offsetHeight: 70, offsetLeft: 48, offsetTop: 116 });
    system.activeBubbles.set('yueqi', other);
    system.activeBubbles.set('shenjiu', bubble);

    system.avoidPersonalBubbleOverlap('shenjiu', bubble);

    const offset = parseFloat(bubble.style['--bubble-stack-offset']) || 0;
    const finalRect = { left: 158 * scale, right: 338 * scale, top: (116 + offset) * scale, bottom: (186 + offset) * scale };
    assert.equal(DialogBubble.rectsOverlap(other.getBoundingClientRect(), finalRect), false);
    assert.ok(finalRect.top >= other.getBoundingClientRect().bottom + 8);
  });
}

test('DialogBubble uses injected getDialogues() and reflects dynamic locale changes without global DIALOGUES', () => {
  withFakeDocument(() => {
    const originalDialogues = global.DIALOGUES;
    const originalConfig = global.CONFIG;
    delete global.DIALOGUES;
    global.CONFIG = { INTERACTION_DURATION: 4000 };

    let currentLocale = 'zh';
    const pools = {
      zh: {
        idle: { yueqi: ['中文闲聊'] },
        hungry: { yueqi: ['饿了'] },
        greet: { yueqi: ['你好'], shenjiu: ['嗯'] },
      },
      en: {
        idle: { yueqi: ['English chatter'] },
        hungry: { yueqi: ['Hungry'] },
        greet: { yueqi: ['Hello'], shenjiu: ['Hmph'] },
      },
    };

    try {
      const dialogBubble = new DialogBubble({ getDialogues: () => pools[currentLocale] });
      const yueqi = {
        id: 'yueqi',
        x: 100,
        size: 96,
        element: createFakeElement(),
        isHungry: () => true,
        isLowQi: () => false,
        isLowMood: () => false,
      };
      const shenjiu = { id: 'shenjiu', x: 260, size: 96, element: createFakeElement() };

      dialogBubble.showIdleChatter(yueqi);
      assert.equal(dialogBubble.activeBubbles.get('yueqi').textContent, '中文闲聊');

      currentLocale = 'en';
      dialogBubble.showIdleChatter(yueqi);
      assert.equal(dialogBubble.activeBubbles.get('yueqi').textContent, 'English chatter');

      dialogBubble.showStatWarning(yueqi);
      assert.equal(dialogBubble.activeBubbles.get('yueqi').textContent, 'Hungry');

      dialogBubble.showInteraction(yueqi, shenjiu, 'greet');
      assert.equal(dialogBubble.activeBubbles.get('yueqi').textContent, 'Hello');
      assert.equal(dialogBubble.activeBubbles.get('shenjiu').textContent, 'Hmph');
    } finally {
      global.DIALOGUES = originalDialogues;
      global.CONFIG = originalConfig;
    }
  });
});

test('dialog-bubble.css scopes Yueqi purple-jade accent via --bubble-accent override', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'dialog-bubble.css'), 'utf8');
  const baseRule = css.match(/\.dialog-bubble\s*\{[^}]+\}/s)?.[0] || '';
  const yueqiRule = css.match(/\.pet--yueqi\s+\.dialog-bubble,\s*\.dialog-bubble\[data-pet="yueqi"\]\s*\{[^}]+\}/s)?.[0] || '';

  assert.match(baseRule, /--bubble-accent:\s*var\(--color-jade\);/);
  assert.match(baseRule, /border:\s*1px\s+solid\s+rgb\(from\s+var\(--bubble-accent\)\s+r\s+g\s+b\s*\/\s*0\.28\);/);
  assert.match(baseRule, /border-left:\s*calc\(3px\s*\*\s*var\(--bubble-scale\)\)\s+solid\s+var\(--bubble-accent\);/);
  assert.match(yueqiRule, /--bubble-accent:\s*var\(--color-yueqi\);/);
});


