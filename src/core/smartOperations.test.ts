import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProactiveAutomationSuggestions,
  classifyFriendlyApiError,
  DEFAULT_AUTO_FALLBACK_CONFIG,
  pickFallbackModel,
  repairVoiceTranscriptWithMemory,
} from './smartOperations';
import {
  createInitialDotActivities,
  createRecurringReviewActivity,
  createSimulatedRiskHighlight,
  filterDotActivities,
  formatCallDuration,
  getUserDeviceStatusMeta,
} from './dotOperations';

test('classifyFriendlyApiError strips raw 503 JSON and returns friendly 4s countdown + fallback model', () => {
  const rawJsonErr = new Error(
    '{"error":{"code":503,"message":"The model is overloaded. Please try again later.","status":"UNAVAILABLE"}}',
  );
  const res = classifyFriendlyApiError(
    rawJsonErr,
    'gemini-2.5-pro',
    'Hãy dựng KPI dashboard Artifact',
    DEFAULT_AUTO_FALLBACK_CONFIG,
  );
  assert.equal(res.kind, 'overloaded_503');
  assert.equal(res.retryDelaySec, 4);
  assert.equal(res.canAutoRetry, true);
  assert.equal(res.fallbackModelId, 'gemini-2.5-flash');
  assert.equal(res.originalPrompt, 'Hãy dựng KPI dashboard Artifact');
  assert.equal(res.headline.includes('{'), false);
  assert.equal(res.detail.includes('UNAVAILABLE'), false);
});

test('pickFallbackModel advances down chain when preferred fallback equals current model', () => {
  const next = pickFallbackModel('gemini-2.5-flash', {
    ...DEFAULT_AUTO_FALLBACK_CONFIG,
    preferredFallbackModel: 'gemini-2.5-flash',
  });
  assert.equal(next.modelId, 'gemini-2.5-flash-lite');
  assert.equal(next.isLocalFallback, false);
});

test('buildProactiveAutomationSuggestions strictly outputs 2 high-value categories with readiness boundary', () => {
  const suggestions = buildProactiveAutomationSuggestions({
    bridgeConnected: false,
    artifactsCount: 4,
    activeWorkerCount: 1,
    staleArtifactsCount: 2,
  });
  assert.equal(suggestions.length, 2);
  assert.deepEqual(
    suggestions.map((s) => s.category),
    ['fact_verification', 'recurring_schedule'],
  );
  assert.ok(suggestions[0].shortLine.includes('2 Artifact'));
  assert.ok(suggestions[0].readinessBoundary.includes('GP-07'));
  assert.ok(suggestions[1].scheduleLabel);
});

test('repairVoiceTranscriptWithMemory repairs Vietnamese phonetic distortions for RON-SHO glossary', () => {
  const res = repairVoiceTranscriptWithMemory(
    'kiểm tra rôn sô theo gờ pê 07 và tạo ác ti phắc kết nối bờ rít 8001 với guốc cơ pun và em xi pi',
    ['DiskSentinel'],
  );
  assert.equal(res.changed, true);
  assert.ok(res.repairedText.includes('RON-SHO'));
  assert.ok(res.repairedText.includes('GP-07'));
  assert.ok(res.repairedText.includes('Artifact'));
  assert.ok(res.repairedText.includes('Bridge 8001'));
  assert.ok(res.repairedText.includes('Worker Pool'));
  assert.ok(res.repairedText.includes('MCP'));
  assert.ok(res.appliedFixes.length >= 6);
});

test('dotOperations creates honest GP-02/GP-07 highlights reflecting Offline device state', () => {
  const { highlight, activity } = createSimulatedRiskHighlight('offline', 0);
  assert.ok(highlight.recommendationBold.length > 10);
  assert.ok(highlight.transparentLimits.includes('Offline'));
  assert.ok(highlight.gp07SafetyStatement.includes('GP-07'));
  assert.equal(activity.status, 'completed');
  assert.ok(activity.note.includes('offline'));

  const all = createInitialDotActivities();
  const needsInfoOnly = filterDotActivities(all, 'needs_info');
  assert.equal(needsInfoOnly.length, 1);
  assert.equal(needsInfoOnly[0].status, 'needs_info');
});

test('createRecurringReviewActivity enforces all 3 Signal-over-Noise gates and formatCallDuration formats MM:SS', () => {
  const { activity, policy } = createRecurringReviewActivity(
    'Rà soát log bảo mật sáng thứ Hai',
    'Thứ Hai · 08:30 VN',
  );
  assert.equal(activity.group, 'recurring');
  assert.equal(activity.status, 'monitoring');
  assert.equal(policy.onlyNotifyOnNewEvidenceOrBlocker, true);
  assert.equal(policy.readOnlyStructuralMode, true);
  assert.equal(policy.requireHumanApprovalBeforeWrite, true);
  assert.equal(formatCallDuration(100), '01:40');
  assert.equal(formatCallDuration(164), '02:44');
  assert.equal(getUserDeviceStatusMeta('offline').shortTag, 'OFFLINE');
});
