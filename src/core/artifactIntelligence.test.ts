import test from 'node:test';
import assert from 'node:assert/strict';
import type { ArtifactItem } from './types';
import {
  applyArtifactSectionPatch,
  buildExecutionPlanSteps,
  createExecutionCheckpoint,
  evolveArtifactVersion,
  findCheckpointForRewind,
  grantArtifactVersionConsent,
  pushCheckpoint,
  requiresPermissionReconsent,
} from './artifactIntelligence';

function makeSampleArtifact(overrides: Partial<ArtifactItem> = {}): ArtifactItem {
  return {
    id: 'art_test_1',
    sessionId: 'sess_1',
    messageId: 'msg_1',
    projectId: 'proj_1',
    title: 'KPI Dashboard',
    kind: 'markdown',
    artifactCategory: 'document',
    language: 'markdown',
    versions: [
      {
        version: 1,
        content: '# Báo cáo\n\n## Mục tiêu\nMục tiêu cũ\n\n## Rủi ro\nRủi ro ban đầu',
        note: 'v1',
        createdAt: 1000,
      },
    ],
    currentVersion: 1,
    requiredPermissions: ['bridge:read_files'],
    consentedVersion: 1,
    updatedAt: 1000,
    ...overrides,
  };
}

test('Version-Scoped Re-consent (B03/B09): v1 consent does NOT carry over to v2', () => {
  const v1 = makeSampleArtifact();
  assert.equal(requiresPermissionReconsent(v1), false);

  // Evolve v1 -> v2
  const v2 = evolveArtifactVersion(v1, '# Báo cáo v2\nNội dung mới', 'Nâng cấp v2');
  assert.equal(v2.currentVersion, 2);
  assert.equal(v2.parentVersion, 1);
  assert.equal(v2.versions.length, 2);
  // Consent remains scoped to v1, so v2 MUST re-consent!
  assert.equal(v2.consentedVersion, 1);
  assert.equal(requiresPermissionReconsent(v2), true);

  // Grant consent explicitly for v2
  const v2Consented = grantArtifactVersionConsent(v2);
  assert.equal(v2Consented.consentedVersion, 2);
  assert.equal(requiresPermissionReconsent(v2Consented), false);
});

test('Artifact without requiredPermissions never triggers re-consent gate', () => {
  const art = makeSampleArtifact({ requiredPermissions: [], consentedVersion: null });
  assert.equal(requiresPermissionReconsent(art), false);

  const v2 = evolveArtifactVersion(art, 'Updated content', 'v2');
  assert.equal(requiresPermissionReconsent(v2), false);
});

test('applyArtifactSectionPatch replaces only the targeted markdown section and preserves siblings', () => {
  const source = '# Báo cáo\n\n## Mục tiêu\nMục tiêu cũ\n\n## Rủi ro\nRủi ro ban đầu';
  const result = applyArtifactSectionPatch(source, 'Mục tiêu', 'Mục tiêu mới Q1/2027 đã chốt.');

  assert.equal(result.matched, true);
  assert.equal(result.replacedHeading, 'Mục tiêu');
  assert.match(result.updatedContent, /## Mục tiêu\n\nMục tiêu mới Q1\/2027 đã chốt\./);
  assert.match(result.updatedContent, /## Rủi ro\nRủi ro ban đầu/);
  assert.doesNotMatch(result.updatedContent, /Mục tiêu cũ/);
});

test('applyArtifactSectionPatch supports exact snippet replacement for HTML/code artifacts', () => {
  const html = '<div><h1>Old Title</h1><p>Keep me</p></div>';
  const res = applyArtifactSectionPatch(html, '<h1>Old Title</h1>', '<h1>New Title v2</h1>');

  assert.equal(res.matched, true);
  assert.equal(res.updatedContent, '<div><h1>New Title v2</h1><p>Keep me</p></div>');
});

test('Plan-Execute-Rewind creates bounded checkpoints and restores exact snapshots', () => {
  const cp1 = createExecutionCheckpoint({
    id: 'cp_1',
    targetKind: 'page',
    targetId: 'page_1',
    label: 'Trước khi AI cập nhật tiêu đề',
    titleSnapshot: 'Tiêu đề cũ',
    contentSnapshot: 'Nội dung bản 1',
    now: 1000,
  });
  const cp2 = createExecutionCheckpoint({
    id: 'cp_2',
    targetKind: 'page',
    targetId: 'page_1',
    label: 'Trước khi AI chèn bảng KPI',
    titleSnapshot: 'Tiêu đề mới',
    contentSnapshot: 'Nội dung bản 2',
    now: 2000,
  });

  const list = pushCheckpoint(pushCheckpoint([], cp1, 5), cp2, 5);
  assert.equal(list.length, 2);
  assert.equal(findCheckpointForRewind(list)?.id, 'cp_2');
  assert.equal(findCheckpointForRewind(list, 'cp_1')?.contentSnapshot, 'Nội dung bản 1');

  const plan = buildExecutionPlanSteps('Lập báo cáo KPI quý 1', true);
  assert.equal(plan.length, 3);
  assert.equal(plan[0].status, 'planned');
});
