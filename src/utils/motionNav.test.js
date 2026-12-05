import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getConnectedPanelRadiusState,
  measureElementRelativeBox,
  normalizeSegmentedIndex,
  shouldShowSegmentedDivider,
} from './motionNav.js';

test('shouldShowSegmentedDivider hides dividers adjacent to active or hovered options', () => {
  // 4-item group (indices 0, 1, 2, 3) -> divider indices are 1 (0|1), 2 (1|2), 3 (2|3)
  // Active = 0, no hover -> divider 1 hidden (adjacent to 0), dividers 2 & 3 visible
  assert.equal(shouldShowSegmentedDivider(0, 0, -1), false);
  assert.equal(shouldShowSegmentedDivider(1, 0, -1), false);
  assert.equal(shouldShowSegmentedDivider(2, 0, -1), true);
  assert.equal(shouldShowSegmentedDivider(3, 0, -1), true);

  // Active = 0, Hovered = 2 -> divider 1 hidden (active 0), divider 2 & 3 hidden (adjacent to hovered 2)
  assert.equal(shouldShowSegmentedDivider(1, 0, 2), false);
  assert.equal(shouldShowSegmentedDivider(2, 0, 2), false);
  assert.equal(shouldShowSegmentedDivider(3, 0, 2), false);

  // Active = 1, Hovered = 3 -> divider 1 & 2 hidden (active 1), divider 3 hidden (adjacent to hovered 3)
  assert.equal(shouldShowSegmentedDivider(1, 1, 3), false);
  assert.equal(shouldShowSegmentedDivider(2, 1, 3), false);
  assert.equal(shouldShowSegmentedDivider(3, 1, 3), false);

  // Active = 3, no hover -> divider 1 & 2 visible, divider 3 hidden
  assert.equal(shouldShowSegmentedDivider(1, 3, -1), true);
  assert.equal(shouldShowSegmentedDivider(2, 3, -1), true);
  assert.equal(shouldShowSegmentedDivider(3, 3, -1), false);
});

test('getConnectedPanelRadiusState hides left fillet and squares panel top-left on first tab', () => {
  assert.deepEqual(getConnectedPanelRadiusState(0), {
    isFirstActive: true,
    showLeftFillet: false,
    showRightFillet: true,
    panelTopLeftSquare: true,
  });

  assert.deepEqual(getConnectedPanelRadiusState(1), {
    isFirstActive: false,
    showLeftFillet: true,
    showRightFillet: true,
    panelTopLeftSquare: false,
  });

  assert.deepEqual(getConnectedPanelRadiusState(4), {
    isFirstActive: false,
    showLeftFillet: true,
    showRightFillet: true,
    panelTopLeftSquare: false,
  });

  assert.deepEqual(getConnectedPanelRadiusState(-1), {
    isFirstActive: false,
    showLeftFillet: false,
    showRightFillet: false,
    panelTopLeftSquare: false,
  });
});

test('normalizeSegmentedIndex and measureElementRelativeBox handle valid and missing inputs', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(normalizeSegmentedIndex(items, 'b'), 1);
  assert.equal(normalizeSegmentedIndex(items, 'missing'), -1);
  assert.equal(normalizeSegmentedIndex([], 'a'), -1);

  assert.equal(measureElementRelativeBox(null), null);
  assert.equal(
    measureElementRelativeBox({ offsetLeft: 10, offsetTop: 4, offsetWidth: 0, offsetHeight: 32 }),
    null
  );
  assert.deepEqual(
    measureElementRelativeBox({ offsetLeft: 48, offsetTop: 4, offsetWidth: 84, offsetHeight: 36 }),
    { left: 48, top: 4, width: 84, height: 36 }
  );

  const container = { id: 'track' };
  const nestedWrapper = {
    offsetLeft: 72,
    offsetTop: 4,
    clientLeft: 0,
    clientTop: 0,
    offsetParent: container,
  };
  const nestedBtn = {
    offsetLeft: 0,
    offsetTop: 0,
    offsetWidth: 68,
    offsetHeight: 36,
    offsetParent: nestedWrapper,
  };
  assert.deepEqual(measureElementRelativeBox(nestedBtn, container), {
    left: 72,
    top: 4,
    width: 68,
    height: 36,
  });
});
