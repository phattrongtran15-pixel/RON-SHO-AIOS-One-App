import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSidebarWidth,
  clampSidebarWidthForViewport,
  DEFAULT_SIDEBAR_SECTION_ORDER,
  DEFAULT_SIDEBAR_TOOL_ORDER,
  getMaxSidebarWidthForViewport,
  isDefaultSidebarLayout,
  moveItemInList,
  moveSidebarSectionByOffset,
  normalizeOrderedIds,
  normalizeSidebarOrder,
  parseStoredIdList,
  parseStoredSidebarOrder,
  parseStoredSidebarWidth,
  reorderListById,
  reorderSidebarSections,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from './sidebarLayout';

test('clampSidebarWidth enforces 210–380px bounds and rounds fractional values', () => {
  assert.equal(clampSidebarWidth(120), SIDEBAR_MIN_WIDTH);
  assert.equal(clampSidebarWidth(210), 210);
  assert.equal(clampSidebarWidth(285.6), 286);
  assert.equal(clampSidebarWidth(500), SIDEBAR_MAX_WIDTH);
  assert.equal(clampSidebarWidth(Number.NaN), SIDEBAR_DEFAULT_WIDTH);
  assert.equal(clampSidebarWidth(Number.POSITIVE_INFINITY), SIDEBAR_DEFAULT_WIDTH);
});

test('parseStoredSidebarWidth handles missing, invalid, and out-of-range values safely', () => {
  assert.equal(parseStoredSidebarWidth(null), SIDEBAR_DEFAULT_WIDTH);
  assert.equal(parseStoredSidebarWidth(''), SIDEBAR_DEFAULT_WIDTH);
  assert.equal(parseStoredSidebarWidth('abc'), SIDEBAR_DEFAULT_WIDTH);
  assert.equal(parseStoredSidebarWidth('150'), SIDEBAR_MIN_WIDTH);
  assert.equal(parseStoredSidebarWidth('320'), 320);
  assert.equal(parseStoredSidebarWidth('999'), SIDEBAR_MAX_WIDTH);
});

test('normalizeSidebarOrder enforces exact 5-group standard and migrates legacy keys', () => {
  const normalized = normalizeSidebarOrder([
    'pins',
    'invalid_section',
    'pin',
    'projects',
    'tools',
  ]);
  assert.deepEqual(normalized, [
    'pin',
    'projects',
    'ai_workspace',
    'favorites',
    'system_control',
  ]);
  assert.equal(DEFAULT_SIDEBAR_SECTION_ORDER.length, 5);
  assert.deepEqual(parseStoredSidebarOrder('not-json'), [...DEFAULT_SIDEBAR_SECTION_ORDER]);
});

test('reorderSidebarSections moves source group to target index without mutating input', () => {
  const original = [...DEFAULT_SIDEBAR_SECTION_ORDER];
  const movedUp = reorderSidebarSections(original, 'projects', 'favorites');
  assert.deepEqual(movedUp, [
    'pin',
    'projects',
    'favorites',
    'ai_workspace',
    'system_control',
  ]);
  assert.deepEqual(original, [...DEFAULT_SIDEBAR_SECTION_ORDER]);

  const movedDown = reorderSidebarSections(movedUp, 'pin', 'ai_workspace');
  assert.deepEqual(movedDown, [
    'projects',
    'favorites',
    'ai_workspace',
    'pin',
    'system_control',
  ]);
});

test('moveSidebarSectionByOffset shifts sections cleanly and respects boundaries', () => {
  const base = [...DEFAULT_SIDEBAR_SECTION_ORDER];
  assert.deepEqual(moveSidebarSectionByOffset(base, 'pin', -1), base);
  assert.deepEqual(moveSidebarSectionByOffset(base, 'projects', 1), base);

  const up = moveSidebarSectionByOffset(base, 'favorites', -1);
  assert.deepEqual(up.slice(0, 2), ['favorites', 'pin']);

  const down = moveSidebarSectionByOffset(base, 'system_control', 1);
  assert.deepEqual(down.slice(-2), ['projects', 'system_control']);
});

test('intra-group ordering helpers reorder tools, projects, and pins safely', () => {
  const normalized = normalizeOrderedIds(['office', 'unknown', 'studio'], DEFAULT_SIDEBAR_TOOL_ORDER);
  assert.deepEqual(normalized, ['office', 'studio', 'live_voice', 'skills', 'workforce', 'teach_ai']);

  const reordered = reorderListById(normalized, 'teach_ai', 'studio');
  assert.equal(reordered[1], 'teach_ai');

  const shifted = moveItemInList(reordered, 'office', 1);
  assert.equal(shifted[1], 'office');

  assert.deepEqual(parseStoredIdList('bad-json', ['a', 'b']), ['a', 'b']);
});

test('isDefaultSidebarLayout detects customized width or section order', () => {
  assert.equal(isDefaultSidebarLayout(SIDEBAR_DEFAULT_WIDTH, DEFAULT_SIDEBAR_SECTION_ORDER), true);
  assert.equal(isDefaultSidebarLayout(310, DEFAULT_SIDEBAR_SECTION_ORDER), false);
  assert.equal(
    isDefaultSidebarLayout(
      SIDEBAR_DEFAULT_WIDTH,
      reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'projects', 'pin'),
    ),
    false,
  );
});

test('clampSidebarWidthForViewport protects 1024px-1200px intermediate screens from sidebar overflow', () => {
  assert.equal(getMaxSidebarWidthForViewport(1024), 266);
  assert.equal(getMaxSidebarWidthForViewport(1200), 300);
  assert.equal(getMaxSidebarWidthForViewport(1440), SIDEBAR_MAX_WIDTH);

  // Stored 380px wide-screen width is safely clamped down on 1024px and 1200px screens
  assert.equal(clampSidebarWidthForViewport(380, 1024), 266);
  assert.equal(clampSidebarWidthForViewport(380, 1200), 300);
  assert.equal(clampSidebarWidthForViewport(380, 1440), 380);
  assert.equal(clampSidebarWidthForViewport(140, 1024), SIDEBAR_MIN_WIDTH);
});
