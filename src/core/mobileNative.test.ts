import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MOBILE_MORE_ORDER,
  MAX_MOBILE_PINNED_TABS,
  MOBILE_MORE_CATALOG,
  MOBILE_SETTINGS_SECTIONS,
  extractCompanionNameCandidate,
  filterMobileMoreItems,
  filterMobileSettingsSections,
  moveMobileMoreItemByStep,
  normalizeMobileMoreOrder,
  normalizeMobilePinnedTabs,
  reorderMobileMoreItems,
  toggleMobilePinnedTab,
} from './mobileNative';

test('MOBILE_MORE_CATALOG defines exact 8 tiles for 2x4 More grid', () => {
  assert.equal(MOBILE_MORE_CATALOG.length, 8);
  assert.equal(DEFAULT_MOBILE_MORE_ORDER.length, 8);
});

test('toggleMobilePinnedTab enforces max 2 pinned slots and unpinning', () => {
  const r1 = toggleMobilePinnedTab([], 'local_agent');
  assert.deepEqual(r1.next, ['local_agent']);
  assert.equal(r1.action, 'pinned');

  const r2 = toggleMobilePinnedTab(r1.next, 'artifacts');
  assert.deepEqual(r2.next, ['local_agent', 'artifacts']);
  assert.equal(r2.action, 'pinned');
  assert.equal(r2.next.length, MAX_MOBILE_PINNED_TABS);

  // Pinning a 3rd replaces the oldest slot to preserve max 2
  const r3 = toggleMobilePinnedTab(r2.next, 'studio');
  assert.deepEqual(r3.next, ['artifacts', 'studio']);
  assert.equal(r3.action, 'replaced_oldest');

  // Unpinning removes cleanly
  const r4 = toggleMobilePinnedTab(r3.next, 'artifacts');
  assert.deepEqual(r4.next, ['studio']);
  assert.equal(r4.action, 'unpinned');
});

test('normalizeMobilePinnedTabs strips invalid or duplicate IDs', () => {
  const cleaned = normalizeMobilePinnedTabs(['artifacts', 'unknown_id', 'artifacts', 'studio', 'projects']);
  assert.deepEqual(cleaned, ['artifacts', 'studio']);
});

test('reorderMobileMoreItems and moveMobileMoreItemByStep keep all 8 items intact', () => {
  const reordered = reorderMobileMoreItems(DEFAULT_MOBILE_MORE_ORDER, 'system_control', 'artifacts');
  assert.equal(reordered[0], 'system_control');
  assert.equal(reordered[1], 'artifacts');
  assert.equal(reordered.length, 8);

  const moved = moveMobileMoreItemByStep(DEFAULT_MOBILE_MORE_ORDER, 'artifacts', 2);
  assert.equal(moved[2], 'artifacts');
  assert.equal(moved.length, 8);

  const normalized = normalizeMobileMoreOrder(['plugins', 'invalid_item']);
  assert.equal(normalized[0], 'plugins');
  assert.equal(normalized.length, 8);
});

test('filterMobileMoreItems matches Vietnamese labels and keywords', () => {
  const res = filterMobileMoreItems(DEFAULT_MOBILE_MORE_ORDER, 'mcp');
  assert.equal(res.length, 1);
  assert.equal(res[0].id, 'plugins');
});

test('extractCompanionNameCandidate parses natural Vietnamese naming phrases and short names', () => {
  assert.equal(extractCompanionNameCandidate('Gọi em là Dot nhé'), 'Dot nhé');
  assert.equal(extractCompanionNameCandidate('Đặt tên là "Nova"'), 'Nova');
  assert.equal(extractCompanionNameCandidate('Mina'), 'Mina');
  assert.equal(extractCompanionNameCandidate(''), null);
});

test('MOBILE_SETTINGS_SECTIONS has 10 native groups and search filters accurately', () => {
  assert.equal(MOBILE_SETTINGS_SECTIONS.length, 10);
  const pinResults = filterMobileSettingsSections('pin');
  assert.ok(pinResults.some((s) => s.id === 'security_auth'));
  const gpResults = filterMobileSettingsSections('gp-07');
  assert.equal(gpResults[0]?.id, 'safety_gp07');
});
