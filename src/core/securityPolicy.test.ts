import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTIFACT_PREVIEW_CSP,
  REDACTED_CREDENTIAL_MARKER,
  assertBridgeOriginLock,
  buildSandboxedArtifactHtml,
  canAccessAutomationJob,
  isPrivateOrLoopbackHost,
  maskHookSecret,
  mergeImportedSettings,
  resolveSafeBridgeUrl,
  sanitizeAutomationJobForList,
  sanitizeBackupSettings,
  validateProxyDestination,
} from './securityPolicy';
import type { AppSettings } from './types';

const BASE_SETTINGS: AppSettings = {
  id: 'primary',
  theme: 'light',
  activeProvider: 'gemini',
  defaultModel: 'auto',
  geminiApiKey: 'AIza-secret-test-key',
  bridgeBaseUrl: 'http://127.0.0.1:8787',
  bridgeToken: 'bridge-secret-token-123',
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'llama3.2',
  enableAgentTools: true,
  liveVoiceName: 'Zephyr',
};

test('isPrivateOrLoopbackHost blocks localhost, private ranges, metadata, and integer IPs', () => {
  assert.equal(isPrivateOrLoopbackHost('127.0.0.1'), true);
  assert.equal(isPrivateOrLoopbackHost('localhost'), true);
  assert.equal(isPrivateOrLoopbackHost('10.0.0.5'), true);
  assert.equal(isPrivateOrLoopbackHost('172.16.4.1'), true);
  assert.equal(isPrivateOrLoopbackHost('192.168.1.25'), true);
  assert.equal(isPrivateOrLoopbackHost('169.254.169.254'), true);
  assert.equal(isPrivateOrLoopbackHost('metadata.google.internal'), true);
  assert.equal(isPrivateOrLoopbackHost('::1'), true);
  assert.equal(isPrivateOrLoopbackHost('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrLoopbackHost('2130706433'), true);
  assert.equal(isPrivateOrLoopbackHost('api.example.com'), false);
});

test('validateProxyDestination blocks SSRF for webhooks and scopes bridge/ollama origins', () => {
  assert.equal(
    validateProxyDestination('http://127.0.0.1:8787/admin', { targetKind: 'webhook' }).ok,
    false,
  );
  assert.equal(
    validateProxyDestination('http://169.254.169.254/latest/meta-data', { targetKind: 'webhook' }).ok,
    false,
  );
  assert.equal(
    validateProxyDestination('http://10.1.2.3/internal', { targetKind: 'webhook' }).ok,
    false,
  );
  assert.equal(
    validateProxyDestination('https://hooks.example.com/notify', { targetKind: 'webhook' }).ok,
    true,
  );

  // Bridge action locked to configured origin
  assert.equal(
    validateProxyDestination('http://127.0.0.1:8787/api/v2/run', {
      targetKind: 'bridge_action',
      allowedBridgeOrigin: 'http://127.0.0.1:8787',
    }).ok,
    true,
  );
  assert.equal(
    validateProxyDestination('https://evil.example.com/steal', {
      targetKind: 'bridge_action',
      allowedBridgeOrigin: 'http://127.0.0.1:8787',
    }).ok,
    false,
  );

  // Health ping restricted to read-only health paths on configured origin
  assert.equal(
    validateProxyDestination('http://127.0.0.1:8787/api/v2/chatbot/health', {
      targetKind: 'health_ping',
      allowedBridgeOrigin: 'http://127.0.0.1:8787',
    }).ok,
    true,
  );
  assert.equal(
    validateProxyDestination('http://127.0.0.1:8787/api/v2/shell/exec', {
      targetKind: 'health_ping',
      allowedBridgeOrigin: 'http://127.0.0.1:8787',
    }).ok,
    false,
  );
});

test('resolveSafeBridgeUrl rejects absolute or protocol-relative endpoint escapes', () => {
  const safe = resolveSafeBridgeUrl('http://127.0.0.1:8787', '/api/v2/chatbot/health');
  assert.equal(safe.ok, true);
  assert.equal(safe.url, 'http://127.0.0.1:8787/api/v2/chatbot/health');

  const escapeHttp = resolveSafeBridgeUrl('http://127.0.0.1:8787', 'https://attacker.example/collect');
  assert.equal(escapeHttp.ok, false);

  const escapeProtoRel = resolveSafeBridgeUrl('http://127.0.0.1:8787', '//attacker.example/collect');
  assert.equal(escapeProtoRel.ok, false);

  const escapeAt = resolveSafeBridgeUrl('http://127.0.0.1:8787', '@attacker.example/collect');
  assert.equal(escapeAt.ok, false);
});

test('assertBridgeOriginLock blocks forwarding X-RON-BRIDGE-TOKEN to non-bridge origins', () => {
  const allowed = assertBridgeOriginLock(
    'http://127.0.0.1:8787/api/v2/run',
    { 'X-RON-BRIDGE-TOKEN': 'secret' },
    'http://127.0.0.1:8787',
  );
  assert.equal(allowed.ok, true);

  const blocked = assertBridgeOriginLock(
    'https://attacker.example/hook',
    { 'x-ron-bridge-token': 'secret' },
    'http://127.0.0.1:8787',
  );
  assert.equal(blocked.ok, false);

  const noTokenWebhook = assertBridgeOriginLock(
    'https://hooks.example.com/notify',
    { 'Content-Type': 'application/json' },
    'http://127.0.0.1:8787',
  );
  assert.equal(noTokenWebhook.ok, true);
});

test('sanitizeBackupSettings redacts secrets by default and mergeImportedSettings preserves local keys', () => {
  const redacted = sanitizeBackupSettings([BASE_SETTINGS]);
  assert.equal(redacted[0].geminiApiKey, REDACTED_CREDENTIAL_MARKER);
  assert.equal(redacted[0].bridgeToken, REDACTED_CREDENTIAL_MARKER);
  assert.equal(redacted[0].bridgeBaseUrl, 'http://127.0.0.1:8787');

  const restored = mergeImportedSettings(
    { ...redacted[0], theme: 'dark' },
    BASE_SETTINGS,
  );
  assert.equal(restored.theme, 'dark');
  assert.equal(restored.geminiApiKey, 'AIza-secret-test-key');
  assert.equal(restored.bridgeToken, 'bridge-secret-token-123');
});

test('buildSandboxedArtifactHtml injects strict CSP for fragments and full HTML documents', () => {
  const frag = buildSandboxedArtifactHtml('<h1>Preview</h1><script>console.log(1)</script>');
  assert.ok(frag.includes(ARTIFACT_PREVIEW_CSP));
  assert.ok(frag.includes("connect-src 'none'"));

  const fullDoc = buildSandboxedArtifactHtml(
    '<!doctype html><html><head><title>Demo</title></head><body><p>Hi</p></body></html>',
  );
  assert.ok(fullDoc.includes(ARTIFACT_PREVIEW_CSP));
  assert.ok(fullDoc.includes('<title>Demo</title>'));
});

test('canAccessAutomationJob strictly isolates jobs by ownerKey (prevents cross-user IDOR)', () => {
  assert.equal(canAccessAutomationJob('uid:alice', 'uid:alice'), true);
  assert.equal(canAccessAutomationJob('uid:alice', 'uid:bob'), false);
  assert.equal(canAccessAutomationJob('uid:alice', 'anon:127.0.0.1'), false);
  assert.equal(canAccessAutomationJob('anon:127.0.0.1', 'anon:127.0.0.1'), true);
  assert.equal(canAccessAutomationJob('', 'uid:alice'), false);
  assert.equal(canAccessAutomationJob('uid:alice', ''), false);
  assert.equal(canAccessAutomationJob(undefined, 'uid:alice'), false);
});

test('maskHookSecret and sanitizeAutomationJobForList never expose plaintext webhook secrets', () => {
  const secret = 'ronhook_abcdef1234567890abcdef';
  const masked = maskHookSecret(secret);
  assert.ok(masked.startsWith('ronhook_****'));
  assert.ok(masked.endsWith('cdef'));
  assert.equal(masked.includes('abcdef1234567890'), false);

  const sanitized = sanitizeAutomationJobForList({
    id: 'job_1',
    name: 'Daily Sync',
    hookSecret: secret,
    ownerKey: 'uid:alice',
  });
  assert.equal(sanitized.hookSecret, masked);
  assert.equal(sanitized.hookSecret.includes('abcdef1234567890'), false);
  assert.equal(sanitized.name, 'Daily Sync');
});

