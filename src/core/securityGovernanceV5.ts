export type ConnectorPolicyState =
  | 'always_allow'
  | 'auto_review'
  | 'needs_approval'
  | 'blocked';

export interface ToolConnectorPolicy {
  id: string;
  toolKey: 'bridge_pc' | 'outbound_webhook' | 'google_workspace' | 'web_search' | 'local_terminal';
  label: string;
  description: string;
  state: ConnectorPolicyState;
  dailyTokenCap: number;
  dailyRunCap: number;
  usedRunsToday: number;
  allowedScopes: string[];
  updatedAt: number;
}

export type McpScope = 'local_only' | 'cloud_only' | 'local_and_cloud';

export interface McpConnectorRecord {
  id: string;
  name: string;
  provider: 'ronsho_bridge' | 'notion' | 'notebooklm' | 'obsidian' | 'github' | 'custom';
  endpoint: string;
  scope: McpScope;
  enabled: boolean;
  status: 'unverified' | 'connected' | 'offline';
  lastCheckedAt?: number;
  note?: string;
}

export interface VaultSecretItem {
  id: string;
  label: string;
  category: 'gemini_api' | 'bridge_token' | 'webhook_secret' | 'mcp_token' | 'custom';
  value: string;
  maskedPreview: string;
  updatedAt: number;
}

export type JsonHookEvent = 'PreToolUse' | 'PostToolUse' | 'OnError';

export interface JsonHookRule {
  id: string;
  name: string;
  event: JsonHookEvent;
  pattern: string;
  action: 'block' | 'require_approval' | 'notify' | 'allow';
  message: string;
  enabled: boolean;
  updatedAt: number;
}

export interface SecretDetectionMatch {
  kind: string;
  maskedSnippet: string;
}

export interface SecretGuardResult {
  hasSecrets: boolean;
  matches: SecretDetectionMatch[];
  redactedText: string;
}

export function maskSecretDlp(secret: string): string {
  const s = (secret || '').trim();
  if (!s) return '••••••••';
  if (s.length <= 8) return `${s.slice(0, 2)}••••`;
  return `${s.slice(0, 4)}••••••${s.slice(-4)}`;
}

export function redactVaultForExport(items: VaultSecretItem[]): VaultSecretItem[] {
  return items.map((item) => ({
    ...item,
    value: '[REDACTED_IN_BACKUP]',
    maskedPreview: item.maskedPreview || maskSecretDlp(item.value),
  }));
}

const SECRET_PATTERNS: ReadonlyArray<{ kind: string; re: RegExp }> = [
  { kind: 'Google / Gemini API Key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { kind: 'OpenAI / Secret API Key', re: /\bsk-(?:proj-)?[0-9A-Za-z_-]{20,}\b/g },
  { kind: 'GitHub Personal Access Token', re: /\bgh[pousr]_[0-9A-Za-z]{24,}\b/g },
  { kind: 'JWT / Bearer Token', re: /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/g },
  { kind: 'Private Key Block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  {
    kind: 'Mật khẩu / Secret gán trực tiếp',
    re: /\b(?:password|passwd|mat_khau|mật\s*khẩu|api_key|bridge_token|webhook_secret)\s*[:=]\s*["']?([^\s"']{6,})["']?/gi,
  },
];

/**
 * Transcript Secret Guard (#55):
 * Detects accidental paste of API keys, JWTs, private keys, or passwords in chat
 * before sending to any AI provider.
 */
export function detectTranscriptSecrets(text: string): SecretGuardResult {
  const raw = text || '';
  const matches: SecretDetectionMatch[] = [];
  let redacted = raw;

  for (const spec of SECRET_PATTERNS) {
    const regex = new RegExp(spec.re.source, spec.re.flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(raw)) !== null) {
      const token = m[1] || m[0];
      matches.push({
        kind: spec.kind,
        maskedSnippet: maskSecretDlp(token),
      });
    }
    redacted = redacted.replace(new RegExp(spec.re.source, spec.re.flags), (...args) => {
      const full = String(args[0] ?? '');
      const g1 = typeof args[1] === 'string' ? args[1] : null;
      return g1 ? full.replace(g1, '[REDACTED_SECRET]') : '[REDACTED_SECRET]';
    });
  }

  return {
    hasSecrets: matches.length > 0,
    matches,
    redactedText: redacted,
  };
}

export function evaluateBotSpendCap(params: {
  policy: ToolConnectorPolicy;
  estimatedTokens: number;
  usedTokensToday: number;
  requestedScope?: string;
}): { allowed: boolean; reason: string; requiresApproval: boolean } {
  const { policy, estimatedTokens, usedTokensToday, requestedScope } = params;

  if (policy.state === 'blocked') {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Công cụ "${policy.label}" đang ở trạng thái Blocked theo 4-State Policy Matrix.`,
    };
  }

  if (policy.dailyRunCap > 0 && policy.usedRunsToday >= policy.dailyRunCap) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Đã chạm trần cứng ${policy.dailyRunCap} lượt chạy/ngày cho "${policy.label}".`,
    };
  }

  if (policy.dailyTokenCap > 0 && usedTokensToday + estimatedTokens > policy.dailyTokenCap) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Vượt trần cứng ${policy.dailyTokenCap.toLocaleString('vi-VN')} token/ngày cho "${policy.label}".`,
    };
  }

  if (
    requestedScope &&
    policy.allowedScopes.length > 0 &&
    !policy.allowedScopes.includes('*') &&
    !policy.allowedScopes.includes(requestedScope)
  ) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Phạm vi "${requestedScope}" nằm ngoài Scope Hard Cap của "${policy.label}".`,
    };
  }

  if (policy.state === 'needs_approval') {
    return {
      allowed: true,
      requiresApproval: true,
      reason: `Công cụ "${policy.label}" yêu cầu phê duyệt tay trước khi chạy.`,
    };
  }

  if (policy.state === 'auto_review') {
    return {
      allowed: true,
      requiresApproval: false,
      reason: `Công cụ "${policy.label}" chạy qua bộ kiểm duyệt tự động (Auto-Review GP-07).`,
    };
  }

  return {
    allowed: true,
    requiresApproval: false,
    reason: `Công cụ "${policy.label}" được phép chạy trực tiếp (Always Allow).`,
  };
}

export function parseJsonHooks(
  jsonText: string,
): { ok: true; rules: JsonHookRule[] } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed)) {
      return { ok: false, error: 'JSON Hooks phải là một mảng ([ ... ]) các đối tượng luật.' };
    }
    const rules: JsonHookRule[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const item = parsed[i] as Record<string, unknown>;
      if (!item || typeof item !== 'object') {
        return { ok: false, error: `Phần tử #${i + 1} không phải đối tượng hợp lệ.` };
      }
      const event = item.event;
      if (event !== 'PreToolUse' && event !== 'PostToolUse' && event !== 'OnError') {
        return {
          ok: false,
          error: `Luật #${i + 1}: "event" phải là PreToolUse, PostToolUse hoặc OnError.`,
        };
      }
      const action = item.action;
      if (
        action !== 'block' &&
        action !== 'require_approval' &&
        action !== 'notify' &&
        action !== 'allow'
      ) {
        return {
          ok: false,
          error: `Luật #${i + 1}: "action" phải là block, require_approval, notify hoặc allow.`,
        };
      }
      const pattern = typeof item.pattern === 'string' ? item.pattern.trim() : '';
      if (!pattern) {
        return { ok: false, error: `Luật #${i + 1}: thiếu biểu thức "pattern".` };
      }
      // Validate regex compiles cleanly
      new RegExp(pattern, 'i');
      rules.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `hook_${i + 1}`,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `Hook #${i + 1}`,
        event,
        pattern,
        action,
        message:
          typeof item.message === 'string' && item.message.trim()
            ? item.message.trim()
            : `Khớp luật JSON Hook "${pattern}"`,
        enabled: item.enabled !== false,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      });
    }
    return { ok: true, rules };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Lỗi cú pháp JSON/RegExp: ${err.message}` : 'JSON không hợp lệ.',
    };
  }
}

export function evaluateJsonHooks(
  rules: JsonHookRule[],
  event: JsonHookEvent,
  payloadText: string,
): { matched: boolean; rule: JsonHookRule | null; action: JsonHookRule['action'] | null; message: string | null } {
  for (const rule of rules) {
    if (!rule.enabled || rule.event !== event) continue;
    try {
      const re = new RegExp(rule.pattern, 'i');
      if (re.test(payloadText)) {
        return {
          matched: true,
          rule,
          action: rule.action,
          message: rule.message,
        };
      }
    } catch {
      // ignore invalid regex at runtime
    }
  }
  return { matched: false, rule: null, action: null, message: null };
}

export function computeUsageQuotaSnapshot(params: {
  messagesLast5h: number;
  messagesLast7d: number;
  limit5h?: number;
  limit7d?: number;
  now?: number;
}): {
  pct5h: number;
  pct7d: number;
  reset5hLabel: string;
  reset7dLabel: string;
  nearLimit: boolean;
} {
  const limit5h = params.limit5h ?? 80;
  const limit7d = params.limit7d ?? 600;
  const now = params.now ?? Date.now();
  const pct5h = Math.min(100, Math.round((params.messagesLast5h / Math.max(1, limit5h)) * 100));
  const pct7d = Math.min(100, Math.round((params.messagesLast7d / Math.max(1, limit7d)) * 100));

  const window5hMs = 5 * 60 * 60 * 1000;
  const rem5hMin = Math.max(1, Math.ceil((window5hMs - (now % window5hMs)) / 60_000));
  const h5 = Math.floor(rem5hMin / 60);
  const m5 = rem5hMin % 60;

  const window7dMs = 7 * 24 * 60 * 60 * 1000;
  const rem7dHours = Math.max(1, Math.ceil((window7dMs - (now % window7dMs)) / 3_600_000));
  const d7 = Math.floor(rem7dHours / 24);
  const h7 = rem7dHours % 24;

  return {
    pct5h,
    pct7d,
    reset5hLabel: `${h5}g ${m5}p`,
    reset7dLabel: `${d7} ngày ${h7}g`,
    nearLimit: pct5h >= 85 || pct7d >= 85,
  };
}

/**
 * Natural-language /schedule parser (Antigravity 2.0 "Create Automation with a Prompt")
 */
export function parseNaturalScheduleCommand(rawPrompt: string): {
  name: string;
  cron: string;
  humanCadence: string;
  taskPrompt: string;
} {
  const text = rawPrompt.trim();
  const lower = text.toLowerCase();

  let hour = 7;
  let minute = 0;
  const timeMatch = lower.match(/(\d{1,2})\s*(?:h|giờ|:)\s*(\d{1,2})?/);
  if (timeMatch) {
    hour = Math.min(23, Math.max(0, Number(timeMatch[1])));
    minute = timeMatch[2] ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
  }

  let cron = `${minute} ${hour} * * *`;
  let humanCadence = `Mỗi ngày lúc ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  if (/mỗi giờ|hàng giờ|every hour/i.test(lower)) {
    cron = '0 * * * *';
    humanCadence = 'Mỗi giờ một lần';
  } else if (/thứ 2|thứ hai|monday/i.test(lower)) {
    cron = `${minute} ${hour} * * 1`;
    humanCadence = `Thứ Hai hàng tuần lúc ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  } else if (/thứ 6|thứ sáu|friday|cuối tuần/i.test(lower)) {
    cron = `${minute} ${hour} * * 5`;
    humanCadence = `Thứ Sáu hàng tuần lúc ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  } else if (/mỗi 30 phút|30 phút/i.test(lower)) {
    cron = '*/30 * * * *';
    humanCadence = 'Mỗi 30 phút';
  }

  const name = text.length > 52 ? `${text.slice(0, 49)}...` : text || 'Lịch tự động từ Chat';
  return {
    name,
    cron,
    humanCadence,
    taskPrompt: text,
  };
}

export function createStarterConnectorPolicies(now = Date.now()): ToolConnectorPolicy[] {
  return [
    {
      id: 'pol_bridge_pc',
      toolKey: 'bridge_pc',
      label: 'RON-SHO Bridge PC',
      description: 'Thực thi lệnh cục bộ và đọc diff tệp qua /api/v2/* Bridge PC.',
      state: 'needs_approval',
      dailyTokenCap: 150_000,
      dailyRunCap: 60,
      usedRunsToday: 0,
      allowedScopes: ['workspace_write', 'read_only'],
      updatedAt: now,
    },
    {
      id: 'pol_outbound_webhook',
      toolKey: 'outbound_webhook',
      label: 'Outbound Webhook',
      description: 'Gửi HTTP POST từ quy trình tự động hóa tới dịch vụ bên ngoài.',
      state: 'needs_approval',
      dailyTokenCap: 80_000,
      dailyRunCap: 40,
      usedRunsToday: 0,
      allowedScopes: ['https_only'],
      updatedAt: now,
    },
    {
      id: 'pol_google_workspace',
      toolKey: 'google_workspace',
      label: 'Google Workspace (Docs · Sheets · Gmail)',
      description: 'Đọc/ghi Google Drive, Docs, Sheets và soạn thư qua OAuth của người dùng.',
      state: 'auto_review',
      dailyTokenCap: 200_000,
      dailyRunCap: 100,
      usedRunsToday: 0,
      allowedScopes: ['read', 'draft_write'],
      updatedAt: now,
    },
    {
      id: 'pol_web_search',
      toolKey: 'web_search',
      label: 'Web Search Grounding',
      description: 'Tra cứu thông tin công khai thời gian thực kèm nguồn trích dẫn.',
      state: 'always_allow',
      dailyTokenCap: 300_000,
      dailyRunCap: 200,
      usedRunsToday: 0,
      allowedScopes: ['*'],
      updatedAt: now,
    },
    {
      id: 'pol_local_terminal',
      toolKey: 'local_terminal',
      label: 'Local Terminal Execution',
      description: 'Chạy shell command thông qua PreToolUse Guard + JSON Hooks + HMAC.',
      state: 'needs_approval',
      dailyTokenCap: 120_000,
      dailyRunCap: 50,
      usedRunsToday: 0,
      allowedScopes: ['workspace_write'],
      updatedAt: now,
    },
  ];
}

export const DEFAULT_MCP_CONNECTORS: ReadonlyArray<McpConnectorRecord> = [
  {
    id: 'mcp_ronsho_bridge',
    name: 'RON-SHO MCP Bridge',
    provider: 'ronsho_bridge',
    endpoint: 'http://localhost:8080/api/v2/mcp',
    scope: 'local_only',
    enabled: true,
    status: 'unverified',
    note: 'Cầu nối mặc định đọc tệp & chạy lệnh cục bộ trên máy tính của bạn.',
  },
  {
    id: 'mcp_notion',
    name: 'Notion Workspace MCP',
    provider: 'notion',
    endpoint: 'https://mcp.notion.com/mcp',
    scope: 'cloud_only',
    enabled: false,
    status: 'unverified',
    note: 'Đồng bộ trang tài liệu & cơ sở dữ liệu Notion 3.0.',
  },
  {
    id: 'mcp_notebooklm',
    name: 'NotebookLM Sources MCP',
    provider: 'notebooklm',
    endpoint: 'http://localhost:8788/mcp',
    scope: 'local_and_cloud',
    enabled: false,
    status: 'unverified',
    note: 'Tra cứu kho nguồn nghiên cứu chuyên sâu không bịa nguồn.',
  },
  {
    id: 'mcp_obsidian',
    name: 'Obsidian Local Vault MCP',
    provider: 'obsidian',
    endpoint: 'http://127.0.0.1:27124/mcp',
    scope: 'local_only',
    enabled: false,
    status: 'unverified',
    note: 'Đọc/ghi ghi chú Markdown trong kho Obsidian cục bộ.',
  },
  {
    id: 'mcp_github',
    name: 'GitHub Repository MCP',
    provider: 'github',
    endpoint: 'https://api.githubcopilot.com/mcp/',
    scope: 'cloud_only',
    enabled: false,
    status: 'unverified',
    note: 'Đọc PR, Issue, Diff và đồng bộ mã nguồn GitHub.',
  },
];

export function createStarterJsonHooks(now = Date.now()): JsonHookRule[] {
  return [
    {
      id: 'hook_block_env_leak',
      name: 'Chặn xuất tệp .env ra terminal',
      event: 'PreToolUse',
      pattern: '(cat|type|echo)\\s+.*\\.env',
      action: 'block',
      message: 'JSON Hook chặn đọc/in trực tiếp tệp .env để bảo vệ khóa bí mật.',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'hook_approve_deploy',
      name: 'Yêu cầu duyệt khi push / deploy',
      event: 'PreToolUse',
      pattern: '\\b(git\\s+push|npm\\s+publish|firebase\\s+deploy)\\b',
      action: 'require_approval',
      message: 'Lệnh phát hành (push/deploy) bắt buộc xác nhận tay + biên nhận HMAC.',
      enabled: true,
      updatedAt: now,
    },
    {
      id: 'hook_onerror_alert',
      name: 'Cảnh báo khi lệnh trả mã lỗi',
      event: 'OnError',
      pattern: 'ECONNREFUSED|timeout|HTTP 5\\d\\d',
      action: 'notify',
      message: 'Phát hiện lỗi kết nối hạ tầng — tự giữ nguyên checkpoint để Rewind an toàn.',
      enabled: true,
      updatedAt: now,
    },
  ];
}
