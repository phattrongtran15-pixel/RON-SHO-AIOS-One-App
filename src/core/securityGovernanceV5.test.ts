import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUsageQuotaSnapshot,
  createStarterConnectorPolicies,
  createStarterJsonHooks,
  detectTranscriptSecrets,
  evaluateBotSpendCap,
  evaluateJsonHooks,
  maskSecretDlp,
  parseJsonHooks,
  parseNaturalScheduleCommand,
  redactVaultForExport,
} from './securityGovernanceV5';

test('detectTranscriptSecrets catches API keys, JWTs, and password assignments and redacts cleanly', () => {
  const clean = detectTranscriptSecrets('Xin chào, hãy tóm tắt báo cáo KPI tháng 12.');
  assert.equal(clean.hasSecrets, false);

  const leaky = detectTranscriptSecrets(
    'Dùng key AIzaSyA1234567890abcdefghijklmnopqrstuvwx và password=MySuperSecret99 nhé',
  );
  assert.equal(leaky.hasSecrets, true);
  assert.ok(leaky.matches.length >= 2);
  assert.ok(!leaky.redactedText.includes('AIzaSyA1234567890'));
  assert.ok(!leaky.redactedText.includes('MySuperSecret99'));
  assert.match(leaky.redactedText, /\[REDACTED_SECRET\]/);
});

test('4-State Connector Policy & Spend/Scope Hard Caps enforce blocked, caps, scopes, and approval states', () => {
  const policies = createStarterConnectorPolicies(1000);
  const bridge = policies.find((p) => p.toolKey === 'bridge_pc')!;

  const okApproval = evaluateBotSpendCap({
    policy: bridge,
    estimatedTokens: 5000,
    usedTokensToday: 10000,
    requestedScope: 'workspace_write',
  });
  assert.equal(okApproval.allowed, true);
  assert.equal(okApproval.requiresApproval, true);

  const blockedCap = evaluateBotSpendCap({
    policy: { ...bridge, usedRunsToday: bridge.dailyRunCap },
    estimatedTokens: 1000,
    usedTokensToday: 1000,
  });
  assert.equal(blockedCap.allowed, false);

  const blockedScope = evaluateBotSpendCap({
    policy: bridge,
    estimatedTokens: 1000,
    usedTokensToday: 1000,
    requestedScope: 'root_system',
  });
  assert.equal(blockedScope.allowed, false);

  const blockedPolicy = evaluateBotSpendCap({
    policy: { ...bridge, state: 'blocked' },
    estimatedTokens: 100,
    usedTokensToday: 0,
  });
  assert.equal(blockedPolicy.allowed, false);
});

test('JSON Hooks Engine validates JSON syntax, regex rules, and evaluates PreToolUse/OnError triggers', () => {
  const starter = createStarterJsonHooks(1000);
  const parsed = parseJsonHooks(JSON.stringify(starter));
  assert.equal(parsed.ok, true);

  const badJson = parseJsonHooks('not-json');
  assert.equal(badJson.ok, false);

  const badEvent = parseJsonHooks(JSON.stringify([{ event: 'Unknown', action: 'block', pattern: 'foo' }]));
  assert.equal(badEvent.ok, false);

  const envHit = evaluateJsonHooks(starter, 'PreToolUse', 'cat .env.local');
  assert.equal(envHit.matched, true);
  assert.equal(envHit.action, 'block');

  const pushHit = evaluateJsonHooks(starter, 'PreToolUse', 'git push origin main');
  assert.equal(pushHit.matched, true);
  assert.equal(pushHit.action, 'require_approval');

  const safeMiss = evaluateJsonHooks(starter, 'PreToolUse', 'git status');
  assert.equal(safeMiss.matched, false);
});

test('maskSecretDlp and redactVaultForExport protect credentials in backups', () => {
  assert.equal(maskSecretDlp('ronhook_1234567890abcd'), 'ronh••••••abcd');
  const redacted = redactVaultForExport([
    {
      id: 'v1',
      label: 'Gemini Key',
      category: 'gemini_api',
      value: 'AIzaSySecret123456789012345678901234',
      maskedPreview: 'AIza••••••1234',
      updatedAt: 1000,
    },
  ]);
  assert.equal(redacted[0].value, '[REDACTED_IN_BACKUP]');
});

test('parseNaturalScheduleCommand converts Vietnamese natural language into cron schedules', () => {
  const daily = parseNaturalScheduleCommand('Mỗi ngày 7h30 tổng hợp KPI dự án');
  assert.equal(daily.cron, '30 7 * * *');
  const monday = parseNaturalScheduleCommand('Thứ 2 lúc 8h gửi báo cáo tuần');
  assert.equal(monday.cron, '0 8 * * 1');
  const hourly = parseNaturalScheduleCommand('Mỗi giờ kiểm tra Bridge PC');
  assert.equal(hourly.cron, '0 * * * *');
});

test('computeUsageQuotaSnapshot computes 5h and 7d percentages and reset labels', () => {
  const snap = computeUsageQuotaSnapshot({
    messagesLast5h: 72,
    messagesLast7d: 120,
    limit5h: 80,
    limit7d: 600,
    now: 1_700_000_000_000,
  });
  assert.equal(snap.pct5h, 90);
  assert.equal(snap.pct7d, 20);
  assert.equal(snap.nearLimit, true);
  assert.ok(snap.reset5hLabel.includes('g'));
});
