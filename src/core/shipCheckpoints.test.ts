import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShipCheckpointMatrix,
  detectActionablePlanOrChecklist,
  detectExternalEditConflict,
  isTransientAutomationError,
  mergeStreamModelParts,
  resolveOneApprovalInBatch,
  resolvePersonalizedGreeting,
  resolveTriggerTargetKind,
  sanitizeOrphanedAiMarkers,
  shouldCreateAutoVersion,
  summarizeShipCheckpoints,
  toggleChecklistItemSafely,
  type SessionApprovalBatch,
} from './shipCheckpoints';
import { validateProxyRedirectHop } from './securityPolicy';
import { DEFAULT_SETTINGS } from './db';

test('resolveTriggerTargetKind routes local Bridge PC URL to bridge_action instead of blocking as webhook', () => {
  const res = resolveTriggerTargetKind({
    url: 'http://localhost:8080/api/v2/chatbot/health',
    explicitTargetKind: 'auto',
    bridgeBaseUrl: 'http://localhost:8080',
  });
  assert.equal(res.targetKind, 'bridge_action');
  assert.equal(res.allowedBridgeOrigin, 'http://localhost:8080');

  const inferredLocal = resolveTriggerTargetKind({
    url: 'http://127.0.0.1:8080/api/v2/actions/run',
    explicitTargetKind: 'auto',
    bridgeBaseUrl: '',
  });
  assert.equal(inferredLocal.targetKind, 'bridge_action');
  assert.equal(inferredLocal.allowedBridgeOrigin, 'http://127.0.0.1:8080');

  const publicWebhook = resolveTriggerTargetKind({
    url: 'https://hooks.example.com/notify',
    explicitTargetKind: 'auto',
    bridgeBaseUrl: 'http://localhost:8080',
  });
  assert.equal(publicWebhook.targetKind, 'webhook');
  assert.equal(publicWebhook.allowedBridgeOrigin, null);
});

test('mergeStreamModelParts accumulates text and multiple functionCalls across stream chunks', () => {
  let parts: Array<Record<string, unknown>> = [];
  parts = mergeStreamModelParts(parts, [{ text: 'Đang kiểm tra ' }]);
  parts = mergeStreamModelParts(parts, [{ text: 'hệ thống...' }]);
  parts = mergeStreamModelParts(parts, [
    { functionCall: { id: 'fc1', name: 'call_bridge_pc', args: { endpoint: '/api/v2/chatbot/health' } } },
  ]);
  parts = mergeStreamModelParts(parts, [
    { functionCall: { id: 'fc2', name: 'call_http_webhook', args: { url: 'https://hooks.example.com/a' } } },
  ]);
  assert.equal(parts.length, 3);
  assert.equal(parts[0].text, 'Đang kiểm tra hệ thống...');
  assert.equal((parts[1].functionCall as { id: string }).id, 'fc1');
  assert.equal((parts[2].functionCall as { id: string }).id, 'fc2');
});

test('resolvePersonalizedGreeting never hardcodes personal name and uses signed-in displayName', () => {
  assert.equal(resolvePersonalizedGreeting(null), 'Xin chào, hôm nay mình xử lý gì?');
  assert.equal(resolvePersonalizedGreeting(''), 'Xin chào, hôm nay mình xử lý gì?');
  assert.equal(resolvePersonalizedGreeting('Minh Anh'), 'Chào Minh, hôm nay mình xử lý gì?');
  assert.ok(!resolvePersonalizedGreeting(undefined).includes('anh Ron'));
});

test('toggleChecklistItemSafely skips checklist syntax inside fenced code blocks', () => {
  const md = [
    '# Kế hoạch',
    '```markdown',
    '- [ ] Ví dụ trong khối mã',
    '```',
    '- [ ] Việc thật 1',
    '- [ ] Việc thật 2',
  ].join('\n');

  const toggled = toggleChecklistItemSafely(md, 0);
  assert.ok(toggled.includes('- [ ] Ví dụ trong khối mã'));
  assert.ok(toggled.includes('- [x] Việc thật 1'));
  assert.ok(toggled.includes('- [ ] Việc thật 2'));
});

test('sanitizeOrphanedAiMarkers removes half-deleted markers without losing prose', () => {
  const broken1 = 'Đoạn mở đầu <!-- AI_START --> nội dung AI chưa đóng';
  assert.equal(sanitizeOrphanedAiMarkers(broken1), 'Đoạn mở đầu  nội dung AI chưa đóng');

  const broken2 = 'Văn bản <!-- AI_END --> dư thẻ đóng';
  assert.equal(sanitizeOrphanedAiMarkers(broken2), 'Văn bản  dư thẻ đóng');

  const intact = 'Trước <!-- AI_START -->Đoạn chuẩn<!-- AI_END --> Sau';
  assert.equal(sanitizeOrphanedAiMarkers(intact), intact);
});

test('shouldCreateAutoVersion triggers on sustained time or large edit delta', () => {
  assert.equal(
    shouldCreateAutoVersion({
      lastVersionAt: 0,
      prevContent: 'Ban đầu',
      nextContent: 'Nội dung mới dài hơn 40 ký tự để đảm bảo tạo mốc tự động đầu tiên.',
      nowMs: 10000,
    }),
    true,
  );
  assert.equal(
    shouldCreateAutoVersion({
      lastVersionAt: 10000,
      prevContent: 'abc',
      nextContent: 'abcd',
      nowMs: 15000,
    }),
    false,
  );
  assert.equal(
    shouldCreateAutoVersion({
      lastVersionAt: 10000,
      prevContent: 'abc',
      nextContent: 'abc ' + 'x'.repeat(150),
      nowMs: 30000,
    }),
    true,
  );
});

test('detectExternalEditConflict only flags genuine divergence during dirty local typing', () => {
  assert.equal(
    detectExternalEditConflict({
      isLocalDirty: true,
      remoteContent: 'Bản AI mới viết',
      lastSavedContent: 'Bản gốc',
      localDraftContent: 'Bản tôi đang gõ',
    }),
    true,
  );
  assert.equal(
    detectExternalEditConflict({
      isLocalDirty: false,
      remoteContent: 'Bản AI mới viết',
      lastSavedContent: 'Bản gốc',
      localDraftContent: 'Bản gốc',
    }),
    false,
  );
});

test('resolveOneApprovalInBatch preserves remaining multi-tool approvals until all resolve', () => {
  const initialBatch: SessionApprovalBatch = {
    proposals: [
      { id: 'p1', callId: 'c1', toolName: 'call_bridge_pc', target: 'http://localhost:8080/a', method: 'GET', params: {}, reason: 'Step 1' },
      { id: 'p2', callId: 'c2', toolName: 'call_http_webhook', target: 'https://hooks.example.com/b', method: 'POST', params: {}, reason: 'Step 2' },
    ],
    resolvedResponses: [],
    modelParts: [{ text: 'calling 2 tools' }],
    steps: [
      { id: 'p1', name: 'call_bridge_pc', label: 'Bridge', status: 'pending_approval', target: 'http://localhost:8080/a', params: {}, timestamp: 1 },
      { id: 'p2', name: 'call_http_webhook', label: 'Webhook', status: 'pending_approval', target: 'https://hooks.example.com/b', params: {}, timestamp: 1 },
    ],
  };

  const afterFirst = resolveOneApprovalInBatch(
    initialBatch,
    'p1',
    { functionResponse: { id: 'c1', name: 'call_bridge_pc', response: { ok: true } } },
    { ...initialBatch.steps[0], status: 'completed' },
  );
  assert.equal(afterFirst.readyToContinue, false);
  assert.equal(afterFirst.nextBatch?.proposals.length, 1);
  assert.equal(afterFirst.nextBatch?.proposals[0].id, 'p2');

  const afterSecond = resolveOneApprovalInBatch(
    afterFirst.nextBatch!,
    'p2',
    { functionResponse: { id: 'c2', name: 'call_http_webhook', response: { ok: true } } },
    { ...initialBatch.steps[1], status: 'completed' },
  );
  assert.equal(afterSecond.readyToContinue, true);
  assert.equal(afterSecond.nextBatch, null);
  assert.equal(afterSecond.allResponses.length, 2);
});

test('validateProxyRedirectHop allows public HTTPS redirect (e.g. Google Apps Script) and blocks redirect to private IP', () => {
  const okRedirect = validateProxyRedirectHop(
    'https://script.google.com/macros/s/abc/exec',
    'https://script.googleusercontent.com/macros/echo?user_content_key=123',
    { targetKind: 'webhook' },
  );
  assert.equal(okRedirect.ok, true);

  const blockedRedirect = validateProxyRedirectHop(
    'https://hooks.example.com/start',
    'http://169.254.169.254/latest/meta-data/',
    { targetKind: 'webhook' },
  );
  assert.equal(blockedRedirect.ok, false);
});

test('isTransientAutomationError detects retryable errors and rejects permanent validation errors', () => {
  assert.equal(isTransientAutomationError('HTTP 429 Too Many Requests'), true);
  assert.equal(isTransientAutomationError('Quá thời gian chờ phản hồi'), true);
  assert.equal(isTransientAutomationError('Headers JSON không hợp lệ'), false);
});

test('buildShipCheckpointMatrix produces all 30 checkpoints (18 Frontend + 12 Backend)', () => {
  const matrix = buildShipCheckpointMatrix({
    settings: DEFAULT_SETTINGS,
    serverGeminiConfigured: true,
    authSignedIn: true,
    authDisplayName: 'Phát',
    backendHealth: {
      ok: true,
      checkedAt: new Date().toISOString(),
      serverGeminiConfigured: true,
      approvalKeyMode: 'derived_consistent',
      rateLimitEnabled: true,
      authGuardEnabled: true,
      proxyTimeoutMs: 45000,
      proxyMaxRedirects: 3,
      proxyMaxBodyChars: 250000,
      dnsRebindingGuard: true,
      sseCloseAbortGuard: true,
      streamPartsMergeEnabled: true,
      liveHeartbeatMs: 25000,
      liveMaxConnections: 20,
      videoStreamingEnabled: true,
      jsonErrorHandlerEnabled: true,
      automationSchedulerActive: true,
      activeAutomationJobs: 1,
      recentBackgroundRuns: 2,
    },
    liveProbeResults: {
      bridgeApprovalOk: true,
      privateWebhookBlocked: true,
      automationJobsReachable: true,
    },
  });

  const summary = summarizeShipCheckpoints(matrix);
  assert.equal(summary.total, 30);
  assert.equal(summary.byPillar.chat.total, 6);
  assert.equal(summary.byPillar.editor.total, 6);
  assert.equal(summary.byPillar.sidebar.total, 6);
  assert.equal(summary.byPillar.backend.total, 12);
  assert.equal(summary.passed, 30);
  assert.equal(summary.verifiedCount, 13);
  assert.equal(summary.awaitingConfigCount, 0);
  assert.equal(summary.shipReady, true);
});

test('GP-07 honesty: unconfigured Gemini key and signed-out Firestore never report shipReady', () => {
  const matrix = buildShipCheckpointMatrix({
    settings: { ...DEFAULT_SETTINGS, geminiApiKey: '' },
    serverGeminiConfigured: false,
    authSignedIn: false,
    authDisplayName: null,
    backendHealth: null,
    liveProbeResults: undefined,
  });

  const summary = summarizeShipCheckpoints(matrix);
  assert.equal(summary.total, 30);
  assert.equal(summary.shipReady, false);
  assert.ok(summary.awaitingConfigCount >= 2);
  assert.equal(summary.verifiedCount, 0);
  assert.equal(matrix.find((c) => c.id === 'FE-CHAT-02')?.verificationTier, 'awaiting_config');
  assert.equal(matrix.find((c) => c.id === 'FE-SIDE-06')?.verificationTier, 'awaiting_config');
});

test('detectActionablePlanOrChecklist detects multi-step plans/checklists and ignores short chat', () => {
  assert.equal(
    detectActionablePlanOrChecklist('Chào bạn, tôi có thể giúp gì hôm nay?'),
    false,
  );
  assert.equal(
    detectActionablePlanOrChecklist(
      'Kế hoạch triển khai:\n- [ ] Kiểm tra API bảo mật\n- [ ] Cập nhật giao diện Mobile',
    ),
    true,
  );
  assert.equal(
    detectActionablePlanOrChecklist(
      '1. Khởi tạo dự án\n2. Cấu hình Firestore\n3. Chạy kiểm thử UAT',
    ),
    true,
  );
});

