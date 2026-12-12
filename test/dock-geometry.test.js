const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  chooseNearestEdge,
  computeDockRect,
  computeHandleRect,
  computeEdgeHoverBand,
  clampAlongEdge,
  pointInRect,
} = require('../lib/window/dock-geometry.js');

// Work area taken from a real environment (non-zero x/y due to top bar and left dock).
const workArea = { x: 57, y: 32, width: 1479, height: 928 };
const windowSize = { width: 350, height: 520 };

test('chooseNearestEdge: detects all four edges', () => {
  assert.equal(chooseNearestEdge({ x: 100, y: 200, ...windowSize }, workArea).edge, 'left');
  assert.equal(chooseNearestEdge({ x: 1186, y: 200, ...windowSize }, workArea).edge, 'right');
  assert.equal(chooseNearestEdge({ x: 400, y: 40, ...windowSize }, workArea).edge, 'top');
  assert.equal(chooseNearestEdge({ x: 400, y: 400, ...windowSize }, workArea).edge, 'bottom');
});

test('chooseNearestEdge: tie order is left -> right -> top -> bottom', () => {
  assert.equal(chooseNearestEdge({ x: 57, y: 32, ...windowSize }, workArea).edge, 'left');
});

test('computeDockRect: docks to each edge', () => {
  assert.deepEqual(computeDockRect('left', workArea, windowSize, 200), {
    x: 57,
    y: 200,
    width: 350,
    height: 520,
  });
  assert.deepEqual(computeDockRect('right', workArea, windowSize, 200), {
    x: 1186,
    y: 200,
    width: 350,
    height: 520,
  });
  assert.deepEqual(computeDockRect('top', workArea, windowSize, 400), {
    x: 400,
    y: 32,
    width: 350,
    height: 520,
  });
  assert.deepEqual(computeDockRect('bottom', workArea, windowSize, 400), {
    x: 400,
    y: 440,
    width: 350,
    height: 520,
  });
});

test('computeDockRect: clamps out-of-range offsets to the work area', () => {
  assert.equal(computeDockRect('left', workArea, windowSize, -1000).y, 32);
  assert.equal(computeDockRect('left', workArea, windowSize, 99999).y, 440);
  assert.equal(computeDockRect('right', workArea, windowSize, -1000).y, 32);
  assert.equal(computeDockRect('bottom', workArea, windowSize, -1000).x, 57);
  assert.equal(computeDockRect('bottom', workArea, windowSize, 99999).x, 1186);
});

test('computeHandleRect: follows the edge with a fixed thickness', () => {
  assert.deepEqual(computeHandleRect('left', workArea, windowSize, 200, 6), {
    x: 57,
    y: 200,
    width: 6,
    height: 520,
  });
  assert.deepEqual(computeHandleRect('right', workArea, windowSize, 200, 6), {
    x: 1530,
    y: 200,
    width: 6,
    height: 520,
  });
  assert.deepEqual(computeHandleRect('top', workArea, windowSize, 400, 6), {
    x: 400,
    y: 32,
    width: 350,
    height: 6,
  });
  assert.deepEqual(computeHandleRect('bottom', workArea, windowSize, 400, 6), {
    x: 400,
    y: 954,
    width: 350,
    height: 6,
  });
});

test('computeHandleRect: handle length never exceeds the work area', () => {
  const tallSize = { width: 350, height: 2000 };
  const verticalHandle = computeHandleRect('left', workArea, tallSize, 0, 6);
  assert.equal(verticalHandle.height, 928);
  assert.equal(verticalHandle.y, 32);

  const wideSize = { width: 2000, height: 520 };
  const horizontalHandle = computeHandleRect('top', workArea, wideSize, 0, 6);
  assert.equal(horizontalHandle.width, 1479);
  assert.equal(horizontalHandle.x, 57);
});

test('computeDockRect: supports secondary displays with negative origins', () => {
  const secondary = { x: -1920, y: 0, width: 1920, height: 1080 };
  assert.deepEqual(computeDockRect('left', secondary, windowSize, 100), {
    x: -1920,
    y: 100,
    width: 350,
    height: 520,
  });
  assert.deepEqual(computeDockRect('right', secondary, windowSize, 100), {
    x: -350,
    y: 100,
    width: 350,
    height: 520,
  });
  assert.deepEqual(computeHandleRect('left', secondary, windowSize, 100, 6), {
    x: -1920,
    y: 100,
    width: 6,
    height: 520,
  });
});

test('computeEdgeHoverBand: covers the whole work-area edge', () => {
  assert.deepEqual(computeEdgeHoverBand('left', workArea), {
    x: 57,
    y: 32,
    width: 16,
    height: 928,
  });
  assert.deepEqual(computeEdgeHoverBand('right', workArea), {
    x: 1520,
    y: 32,
    width: 16,
    height: 928,
  });
  assert.deepEqual(computeEdgeHoverBand('top', workArea), {
    x: 57,
    y: 32,
    width: 1479,
    height: 16,
  });
  assert.deepEqual(computeEdgeHoverBand('bottom', workArea), {
    x: 57,
    y: 944,
    width: 1479,
    height: 16,
  });
});

test('top collapse bar: uses a larger thickness', () => {
  assert.deepEqual(computeHandleRect('top', workArea, windowSize, 400, 30), {
    x: 400,
    y: 32,
    width: 350,
    height: 30,
  });
  assert.deepEqual(computeEdgeHoverBand('top', workArea, 30), {
    x: 57,
    y: 32,
    width: 1479,
    height: 30,
  });
});

test('edge hover band: matches far from the handle along the same edge', () => {
  const rightBand = computeEdgeHoverBand('right', workArea);
  assert.equal(pointInRect({ x: 1525, y: 900 }, rightBand), true);
  assert.equal(pointInRect({ x: 1400, y: 900 }, rightBand), false);
  const leftBand = computeEdgeHoverBand('left', workArea);
  assert.equal(pointInRect({ x: 60, y: 40 }, leftBand), true);
  assert.equal(pointInRect({ x: 50, y: 40 }, leftBand), false);
});

test('clampAlongEdge: handles boundaries and oversized objects', () => {
  assert.equal(clampAlongEdge(100, 200, 50, -50), 100);
  assert.equal(clampAlongEdge(100, 200, 50, 999), 250);
  assert.equal(clampAlongEdge(100, 200, 300, 150), 100);
});

test('pointInRect: includes boundaries and supports tolerance', () => {
  const rect = { x: 10, y: 20, width: 100, height: 50 };
  assert.equal(pointInRect({ x: 10, y: 20 }, rect), true);
  assert.equal(pointInRect({ x: 110, y: 70 }, rect), true);
  assert.equal(pointInRect({ x: 9, y: 20 }, rect), false);
  assert.equal(pointInRect({ x: 111, y: 70 }, rect), false);
  assert.equal(pointInRect({ x: 9, y: 20 }, rect, 1), true);
  assert.equal(pointInRect({ x: 111, y: 70 }, rect, 1), true);
});
