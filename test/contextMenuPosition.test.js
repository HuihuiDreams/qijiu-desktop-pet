const assert = require('node:assert/strict');
const test = require('node:test');

const { ContextMenu } = require('../src/ui/ContextMenu.js');

test('context menu opens to the pet upper right when the click would overflow bottom', () => {
  const position = ContextMenu.resolvePosition({
    pet: { x: 200, y: 500, size: 96 },
    clickX: 220,
    clickY: 575,
    menuWidth: 170,
    menuHeight: 240,
    viewportWidth: 800,
    viewportHeight: 600,
    visualScale: 1,
  });

  assert.equal(position.opensAbove, true);
  assert.equal(position.x, 300);
  assert.equal(position.y, 256);
  assert.ok(position.y + 240 <= 590);
});

test('context menu clamps the upper-right placement back inside the right edge', () => {
  const position = ContextMenu.resolvePosition({
    pet: { x: 740, y: 500, size: 96 },
    clickX: 760,
    clickY: 575,
    menuWidth: 170,
    menuHeight: 240,
    viewportWidth: 800,
    viewportHeight: 600,
    visualScale: 1,
  });

  assert.equal(position.opensAbove, true);
  assert.equal(position.x, 620);
  assert.equal(position.y, 256);
  assert.ok(position.x + 170 <= 790);
});

test('context menu keeps normal click placement when there is enough bottom space', () => {
  const position = ContextMenu.resolvePosition({
    pet: { x: 200, y: 180, size: 96 },
    clickX: 230,
    clickY: 240,
    menuWidth: 170,
    menuHeight: 220,
    viewportWidth: 800,
    viewportHeight: 600,
    visualScale: 1,
  });

  assert.equal(position.opensAbove, false);
  assert.equal(position.x, 230);
  assert.equal(position.y, 240);
});

test('context menu uses walk area bottom instead of the full window bottom', () => {
  const position = ContextMenu.resolvePosition({
    pet: { x: 200, y: 250, size: 96 },
    clickX: 220,
    clickY: 330,
    menuWidth: 170,
    menuHeight: 220,
    viewportWidth: 800,
    viewportHeight: 600,
    bounds: { x: 0, y: 0, width: 800, height: 360 },
    visualScale: 1,
  });

  assert.equal(position.opensAbove, true);
  assert.equal(position.x, 300);
  assert.equal(position.y, 26);
  assert.ok(position.y + 220 <= 350);
});

test('context menu clamps inside non-zero display walk area bounds', () => {
  const position = ContextMenu.resolvePosition({
    pet: { x: 960, y: 250, size: 96 },
    clickX: 980,
    clickY: 330,
    menuWidth: 170,
    menuHeight: 220,
    viewportWidth: 1600,
    viewportHeight: 600,
    bounds: { x: 800, y: 0, width: 800, height: 360 },
    visualScale: 1,
  });

  assert.equal(position.opensAbove, true);
  assert.equal(position.x, 1060);
  assert.equal(position.y, 26);
  assert.ok(position.x >= 810);
  assert.ok(position.x + 170 <= 1590);
});

test('context menu scales pet size and aligns scaled height above pet at 1.5x and 2/3x', () => {
  const highDpi = ContextMenu.resolvePosition({
    pet: { x: 300, y: 700, size: 96 },
    clickX: 350,
    clickY: 820,
    menuWidth: 180 * 1.5,
    menuHeight: 240 * 1.5,
    viewportWidth: 1600,
    viewportHeight: 900,
    visualScale: 1.5,
  });
  assert.equal(highDpi.opensAbove, true);
  assert.equal(highDpi.x, 300 + 96 * 1.5 + 4);
  assert.equal(highDpi.y, 700 - 240 * 1.5 - 4);

  const lowDpi = ContextMenu.resolvePosition({
    pet: { x: 1800, y: 780, size: 96 },
    clickX: 1830,
    clickY: 840,
    menuWidth: 180 * (2 / 3),
    menuHeight: 240 * (2 / 3),
    viewportWidth: 2800,
    viewportHeight: 900,
    bounds: { x: 1600, y: 0, width: 1200, height: 900 },
    visualScale: 2 / 3,
  });
  assert.equal(lowDpi.opensAbove, true);
  assert.equal(lowDpi.x, 1800 + 96 * (2 / 3) + 4);
  assert.equal(lowDpi.y, 780 - 240 * (2 / 3) - 4);
});
