import type { AppSettings } from './types';

export type ProxyTargetKind = 'webhook' | 'bridge_action' | 'ollama_chat' | 'health_ping';

export interface ProxyValidationOptions {
  targetKind: ProxyTargetKind;
  allowedBridgeOrigin?: string | null;
  allowedOllamaOrigin?: string | null;
}

export interface ProxyValidationResult {
  ok: boolean;
  reason?: string;
  normalizedUrl?: string;
  origin?: string;
}

const READ_ONLY_HEALTH_PATHS = new Set<string>([
  '/api/v2/chatbot/health',
  '/api/tags',
  '/health',
]);

function normalizeOrigin(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h === 'metadata.google.internal' ||
    h === 'metadata' ||
    h === '0.0.0.0' ||
    h === '::' ||
    h === '::1' ||
    h === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }

  // IPv6 private / link-local / mapped IPv4
  if (h.includes(':')) {
    if (
      h.startsWith('fe80:') ||
      h.startsWith('fc') ||
      h.startsWith('fd') ||
      h.startsWith('::ffff:')
    ) {
      if (h.startsWith('::ffff:')) {
        const mapped = h.slice('::ffff:'.length);
        return isPrivateOrLoopbackHost(mapped);
      }
      return true;
    }
    return false;
  }

  // IPv4 dotted quad
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b, c, d] = ipv4Match.slice(1).map((n) => Number(n));
    if ([a, b, c, d].some((oct) => oct < 0 || oct > 255)) return true;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    return false;
  }

  // Decimal/octal/hex integer IP encodings (e.g. 2130706433 or 0x7f000001)
  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(h)) {
    return true;
  }

  return false;
}

export function isCloudMetadataHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    h === '169.254.169.254' ||
    h === 'metadata.google.internal' ||
    h === 'metadata' ||
    h.startsWith('169.254.') ||
    h.startsWith('fd00:ec2:') ||
    h === '::ffff:169.254.169.254'
  );
}

/**
 * Validates outbound destination URLs for `/api/proxy/http`.
 * - Always blocks non-http(s) protocols and cloud metadata endpoints.
 * - `webhook`: blocks ALL loopback/private/internal hosts.
 * - `bridge_action`: must match the configured `allowedBridgeOrigin`.
 * - `ollama_chat`: must match `allowedOllamaOrigin` (or local Ollama loopback).
 * - `health_ping`: strictly restricted to read-only health paths and configured origin.
 */
export function validateProxyDestination(
  rawUrl: string,
  options: ProxyValidationOptions,
): ProxyValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, reason: 'Thiếu địa chỉ URL đích.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Địa chỉ URL không hợp lệ.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Chỉ hỗ trợ giao thức HTTP hoặc HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Không cho phép nhúng thông tin xác thực trong URL.' };
  }

  if (isCloudMetadataHost(parsed.hostname)) {
    return { ok: false, reason: 'Chặn truy cập địa chỉ metadata nội bộ.' };
  }

  const origin = parsed.origin.toLowerCase();

  if (options.targetKind === 'webhook') {
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return {
        ok: false,
        reason: 'Webhook ngoài không được phép gọi vào địa chỉ nội bộ hoặc localhost.',
      };
    }
    return { ok: true, normalizedUrl: parsed.toString(), origin };
  }

  if (options.targetKind === 'bridge_action') {
    const allowedBridge = normalizeOrigin(options.allowedBridgeOrigin);
    if (!allowedBridge) {
      return { ok: false, reason: 'Chưa cấu hình địa chỉ gốc Bridge PC hợp lệ.' };
    }
    if (origin !== allowedBridge) {
      return {
        ok: false,
        reason: `Địa chỉ đích (${origin}) không khớp máy chủ Bridge PC đã cấu hình (${allowedBridge}).`,
      };
    }
    return { ok: true, normalizedUrl: parsed.toString(), origin };
  }

  if (options.targetKind === 'ollama_chat') {
    const allowedOllama = normalizeOrigin(options.allowedOllamaOrigin);
    if (!allowedOllama || origin !== allowedOllama) {
      return {
        ok: false,
        reason: 'Địa chỉ Ollama không khớp với máy chủ đã cấu hình.',
      };
    }
    return { ok: true, normalizedUrl: parsed.toString(), origin };
  }

  if (options.targetKind === 'health_ping') {
    if (!READ_ONLY_HEALTH_PATHS.has(parsed.pathname)) {
      return {
        ok: false,
        reason: 'Chỉ cho phép kiểm tra trạng thái trên các đường dẫn health chỉ đọc.',
      };
    }
    const allowedBridge = normalizeOrigin(options.allowedBridgeOrigin);
    const allowedOllama = normalizeOrigin(options.allowedOllamaOrigin);
    if (
      (allowedBridge && origin === allowedBridge) ||
      (allowedOllama && origin === allowedOllama)
    ) {
      return { ok: true, normalizedUrl: parsed.toString(), origin };
    }
    return {
      ok: false,
      reason: 'Kiểm tra trạng thái phải khớp địa chỉ Bridge PC hoặc Ollama đã cấu hình.',
    };
  }

  return { ok: false, reason: 'Phạm vi proxy không được hỗ trợ.' };
}

/**
 * Resolves and validates a 3xx redirect Location header against the same proxy policy.
 * Ensures an allowed public webhook can never redirect to localhost, private networks,
 * or cloud metadata endpoints.
 */
export function validateProxyRedirectHop(
  currentUrl: string,
  locationHeader: string,
  options: ProxyValidationOptions,
): ProxyValidationResult {
  if (!locationHeader || !locationHeader.trim()) {
    return { ok: false, reason: 'Thiếu địa chỉ chuyển hướng (Location).' };
  }
  let resolved: URL;
  try {
    resolved = new URL(locationHeader.trim(), currentUrl);
  } catch {
    return { ok: false, reason: 'Địa chỉ chuyển hướng không hợp lệ.' };
  }
  return validateProxyDestination(resolved.toString(), options);
}

/**
 * Resolves an AI-proposed or user-supplied Bridge endpoint strictly against
 * the configured `bridgeBaseUrl`. Rejects absolute URLs, protocol-relative URLs,
 * and path-traversal attempts so Bridge tokens can never escape to another host.
 */
export function resolveSafeBridgeUrl(
  bridgeBaseUrl: string,
  endpoint: string,
): { ok: boolean; url?: string; origin?: string; error?: string } {
  const baseTrimmed = bridgeBaseUrl.trim();
  if (!baseTrimmed) {
    return { ok: false, error: 'Chưa cấu hình Bridge PC URL trong Cài đặt.' };
  }

  let baseParsed: URL;
  try {
    baseParsed = new URL(baseTrimmed);
  } catch {
    return { ok: false, error: 'Bridge PC URL trong Cài đặt không hợp lệ.' };
  }

  if (baseParsed.protocol !== 'http:' && baseParsed.protocol !== 'https:') {
    return { ok: false, error: 'Bridge PC URL chỉ hỗ trợ HTTP hoặc HTTPS.' };
  }

  const ep = (endpoint || '').trim();
  if (!ep) {
    return { ok: false, error: 'Thiếu đường dẫn endpoint cho Bridge PC.' };
  }

  if (
    /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(ep) ||
    ep.startsWith('//') ||
    ep.includes('\\') ||
    ep.includes('@')
  ) {
    return {
      ok: false,
      error: 'Endpoint Bridge PC chỉ chấp nhận đường dẫn tương đối (ví dụ: /api/v2/chatbot/health), không chấp nhận URL ngoài.',
    };
  }

  const normalizedPath = ep.startsWith('/') ? ep : `/${ep}`;
  const resolved = new URL(normalizedPath, baseParsed.origin);

  if (resolved.origin.toLowerCase() !== baseParsed.origin.toLowerCase()) {
    return {
      ok: false,
      error: 'Địa chỉ đích sau khi phân giải không khớp máy chủ Bridge PC đã cấu hình.',
    };
  }

  return {
    ok: true,
    url: resolved.toString(),
    origin: baseParsed.origin.toLowerCase(),
  };
}

/**
 * Verifies that `X-RON-BRIDGE-TOKEN` is only ever forwarded to the configured
 * Bridge PC origin. Returns `ok: false` if a token header is present for a
 * different or unconfigured origin.
 */
export function assertBridgeOriginLock(
  targetUrl: string,
  headers: Record<string, string>,
  expectedBridgeOrigin?: string | null,
): { ok: boolean; reason?: string } {
  const hasBridgeToken = Object.keys(headers).some(
    (k) => k.toLowerCase() === 'x-ron-bridge-token' && Boolean(headers[k]?.trim()),
  );
  if (!hasBridgeToken) return { ok: true };

  const expected = normalizeOrigin(expectedBridgeOrigin);
  if (!expected) {
    return {
      ok: false,
      reason: 'Không thể gửi khóa Bridge khi chưa xác định địa chỉ gốc Bridge PC hợp lệ.',
    };
  }

  let targetOrigin: string;
  try {
    targetOrigin = new URL(targetUrl).origin.toLowerCase();
  } catch {
    return { ok: false, reason: 'URL đích không hợp lệ.' };
  }

  if (targetOrigin !== expected) {
    return {
      ok: false,
      reason: 'Chặn gửi X-RON-BRIDGE-TOKEN sang máy chủ khác với Bridge PC đã cấu hình.',
    };
  }

  return { ok: true };
}

export const REDACTED_CREDENTIAL_MARKER = '__REDACTED__';

/**
 * Redacts sensitive local credentials before exporting workspace backups.
 */
export function sanitizeBackupSettings(
  settingsList: AppSettings[],
  includeSecrets = false,
): AppSettings[] {
  if (includeSecrets) return settingsList.map((s) => ({ ...s }));
  return settingsList.map((s) => ({
    ...s,
    geminiApiKey: s.geminiApiKey ? REDACTED_CREDENTIAL_MARKER : '',
    bridgeToken: s.bridgeToken ? REDACTED_CREDENTIAL_MARKER : '',
  }));
}

/**
 * Preserves existing local API keys and Bridge tokens when restoring a redacted
 * backup file so users don't lose local credentials or accidentally store
 * placeholder strings as real keys.
 */
export function mergeImportedSettings(
  imported: AppSettings,
  existingLocal?: AppSettings | null,
): AppSettings {
  const isRedactedKey =
    imported.geminiApiKey === REDACTED_CREDENTIAL_MARKER || !imported.geminiApiKey;
  const isRedactedToken =
    imported.bridgeToken === REDACTED_CREDENTIAL_MARKER || !imported.bridgeToken;

  return {
    ...imported,
    geminiApiKey: isRedactedKey ? (existingLocal?.geminiApiKey ?? '') : imported.geminiApiKey,
    bridgeToken: isRedactedToken ? (existingLocal?.bridgeToken ?? '') : imported.bridgeToken,
  };
}

export const ARTIFACT_PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none';";

/**
 * Wraps untrusted HTML artifact content with a strict Content-Security-Policy
 * blocking outbound network calls (`connect-src 'none'`), nested frames, and
 * form submissions inside the sandboxed preview iframe.
 */
export function buildSandboxedArtifactHtml(content: string): string {
  const cspTag = `<meta http-equiv="Content-Security-Policy" content="${ARTIFACT_PREVIEW_CSP}" />`;
  const trimmed = content.trim();
  const hasDocumentShell = /<!doctype\s+html|<html[\s>]/i.test(trimmed);

  if (hasDocumentShell) {
    if (/<head[\s>]/i.test(trimmed)) {
      return trimmed.replace(/<head([^>]*)>/i, `<head$1>\n  ${cspTag}`);
    }
    if (/<html([^>]*)>/i.test(trimmed)) {
      return trimmed.replace(/<html([^>]*)>/i, `<html$1>\n<head>\n  <meta charset="utf-8" />\n  ${cspTag}\n</head>`);
    }
    return `<!doctype html><html><head><meta charset="utf-8" />${cspTag}</head><body>${trimmed}</body></html>`;
  }

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  ${cspTag}
  <style>body{font-family:Inter,system-ui,sans-serif;margin:0;padding:16px;background:#ffffff;color:#111827;}</style>
</head>
<body>${content}</body>
</html>`;
}

/**
 * Masks an inbound webhook secret before listing jobs so plaintext secrets
 * are only ever returned once at creation time.
 */
export function maskHookSecret(secret: string): string {
  const trimmed = (secret || '').trim();
  if (!trimmed) return 'ronhook_****';
  const prefix = trimmed.startsWith('ronhook_') ? 'ronhook_' : trimmed.slice(0, Math.min(4, trimmed.length));
  const suffix = trimmed.length > prefix.length + 4 ? trimmed.slice(-4) : '';
  return `${prefix}****${suffix ? `...${suffix}` : '...'}`;
}

/**
 * Enforces strict single-owner access control for server-side automation jobs.
 * Never allows unauthenticated or cross-owner callers to read, run, update, or delete another owner's job.
 */
export function canAccessAutomationJob(
  jobOwnerKey: string | null | undefined,
  callerKey: string | null | undefined,
): boolean {
  const owner = (jobOwnerKey || '').trim();
  const caller = (callerKey || '').trim();
  if (!owner || !caller) return false;
  return owner === caller;
}

/**
 * Returns a copy of a server automation job with `hookSecret` safely masked for list/run responses.
 */
export function sanitizeAutomationJobForList<T extends { hookSecret: string }>(job: T): T {
  return {
    ...job,
    hookSecret: maskHookSecret(job.hookSecret),
  };
}

