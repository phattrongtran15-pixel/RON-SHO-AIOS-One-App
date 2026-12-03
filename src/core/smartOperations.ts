export interface AutoFallbackConfig {
  enabled: boolean;
  preferredFallbackModel: string;
  retryDelaySec: number;
  simulate503NextTurn: boolean;
}

export const AUTO_FALLBACK_STORAGE_KEY = 'ronsho_auto_fallback_config_v1';

export const DEFAULT_AUTO_FALLBACK_CONFIG: AutoFallbackConfig = {
  enabled: true,
  preferredFallbackModel: 'gemini-2.5-flash',
  retryDelaySec: 4,
  simulate503NextTurn: false,
};

export const FALLBACK_MODEL_CHAIN: Array<{ id: string; label: string; isLocalFallback?: boolean }> = [
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
  { id: 'local_fallback', label: 'Chế độ Local Fallback (Ollama / Offline)', isLocalFallback: true },
];

export type FriendlyErrorKind = 'overloaded_503' | 'rate_limit_429' | 'timeout' | 'network' | 'generic';

export interface FriendlyApiError {
  kind: FriendlyErrorKind;
  codeLabel: string;
  headline: string;
  detail: string;
  retryDelaySec: number;
  canAutoRetry: boolean;
  fallbackModelId: string;
  fallbackModelLabel: string;
  isLocalFallback: boolean;
  originalPrompt: string;
  occurredAt: number;
}

export function loadAutoFallbackConfig(): AutoFallbackConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_AUTO_FALLBACK_CONFIG };
  try {
    const raw = window.localStorage.getItem(AUTO_FALLBACK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTO_FALLBACK_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AutoFallbackConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_AUTO_FALLBACK_CONFIG.enabled,
      preferredFallbackModel:
        typeof parsed.preferredFallbackModel === 'string' && parsed.preferredFallbackModel.trim()
          ? parsed.preferredFallbackModel
          : DEFAULT_AUTO_FALLBACK_CONFIG.preferredFallbackModel,
      retryDelaySec:
        typeof parsed.retryDelaySec === 'number' && parsed.retryDelaySec >= 1 && parsed.retryDelaySec <= 30
          ? Math.round(parsed.retryDelaySec)
          : DEFAULT_AUTO_FALLBACK_CONFIG.retryDelaySec,
      simulate503NextTurn: Boolean(parsed.simulate503NextTurn),
    };
  } catch {
    return { ...DEFAULT_AUTO_FALLBACK_CONFIG };
  }
}

export function saveAutoFallbackConfig(config: AutoFallbackConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_FALLBACK_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}

export function pickFallbackModel(
  currentModel: string,
  config: AutoFallbackConfig = DEFAULT_AUTO_FALLBACK_CONFIG,
): { modelId: string; label: string; isLocalFallback: boolean } {
  const normalizedCurrent = (currentModel || '').trim().toLowerCase();
  const preferred = config.preferredFallbackModel?.trim();

  if (preferred && preferred.toLowerCase() !== normalizedCurrent) {
    const found = FALLBACK_MODEL_CHAIN.find((m) => m.id === preferred);
    return {
      modelId: preferred,
      label: found?.label ?? preferred,
      isLocalFallback: Boolean(found?.isLocalFallback || preferred === 'local_fallback'),
    };
  }

  const idx = FALLBACK_MODEL_CHAIN.findIndex((m) => m.id.toLowerCase() === normalizedCurrent);
  if (idx >= 0 && idx + 1 < FALLBACK_MODEL_CHAIN.length) {
    const next = FALLBACK_MODEL_CHAIN[idx + 1];
    return {
      modelId: next.id,
      label: next.label,
      isLocalFallback: Boolean(next.isLocalFallback),
    };
  }

  const fastDefault = FALLBACK_MODEL_CHAIN.find(
    (m) => m.id !== normalizedCurrent && !m.isLocalFallback,
  );
  if (fastDefault) {
    return { modelId: fastDefault.id, label: fastDefault.label, isLocalFallback: false };
  }

  return {
    modelId: 'local_fallback',
    label: 'Chế độ Local Fallback (Ollama / Offline)',
    isLocalFallback: true,
  };
}

/**
 * Wraps raw provider errors (including raw JSON strings like {"error":{"code":503,"status":"UNAVAILABLE"}})
 * into a clean, human-readable 1-2 line status object. Never leaks raw JSON payloads to chat UI.
 */
export function classifyFriendlyApiError(
  rawError: unknown,
  currentModel: string,
  originalPrompt: string,
  config: AutoFallbackConfig = DEFAULT_AUTO_FALLBACK_CONFIG,
): FriendlyApiError {
  const rawMessage =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : JSON.stringify(rawError ?? '');
  const lower = rawMessage.toLowerCase();
  const fallback = pickFallbackModel(currentModel, config);
  const retryDelaySec = config.retryDelaySec || 4;

  let kind: FriendlyErrorKind = 'generic';
  let codeLabel = 'API_ERROR';
  let headline = 'Máy chủ AI tạm gián đoạn phản hồi';
  let detail = 'Prompt gốc và ngữ cảnh Artifact của bạn vẫn được giữ nguyên vẹn.';

  if (
    /\b503\b/.test(lower) ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('service_unavailable')
  ) {
    kind = 'overloaded_503';
    codeLabel = '503 · QUÁ TẢI';
    headline = 'Model chính đang quá tải tạm thời (503)';
    detail = `Tự thử lại sau ${retryDelaySec}s hoặc chuyển ngay sang ${fallback.label} — giữ nguyên prompt gốc.`;
  } else if (
    /\b429\b/.test(lower) ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  ) {
    kind = 'rate_limit_429';
    codeLabel = '429 · HẠN MỨC';
    headline = 'Đã chạm giới hạn tốc độ yêu cầu (429)';
    detail = `Tự thử lại sau ${retryDelaySec}s hoặc chuyển nhanh sang ${fallback.label}.`;
  } else if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout') ||
    lower.includes('deadline_exceeded')
  ) {
    kind = 'timeout';
    codeLabel = 'TIMEOUT';
    headline = 'Kết nối tới máy chủ AI quá thời gian chờ';
    detail = `Tự thử lại sau ${retryDelaySec}s hoặc đổi sang ${fallback.label} để phản hồi nhanh hơn.`;
  } else if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('offline') ||
    lower.includes('econnrefused')
  ) {
    kind = 'network';
    codeLabel = 'MẠNG';
    headline = 'Đường truyền tới cổng AI tạm gián đoạn';
    detail = 'Kiểm tra kết nối mạng rồi bấm Thử lại ngay hoặc chuyển sang Local Fallback.';
  }

  return {
    kind,
    codeLabel,
    headline,
    detail,
    retryDelaySec,
    canAutoRetry: kind === 'overloaded_503' || kind === 'rate_limit_429' || kind === 'timeout',
    fallbackModelId: fallback.modelId,
    fallbackModelLabel: fallback.label,
    isLocalFallback: fallback.isLocalFallback,
    originalPrompt,
    occurredAt: Date.now(),
  };
}

// ============================================================================
// 2. PROACTIVE AUTOMATION PILL (STRICTLY 2 HIGH-VALUE CATEGORIES)
// ============================================================================

export type ProactiveAutomationCategory = 'fact_verification' | 'recurring_schedule';

export interface ProactiveAutomationSuggestion {
  id: string;
  category: ProactiveAutomationCategory;
  categoryLabel: string;
  shortLine: string;
  objective: string;
  sourcesToVerify: string[];
  outputStandard: string;
  readinessBoundary: string;
  promptText: string;
  scheduleLabel?: string;
}

export interface ProactiveAutomationSignalInput {
  bridgeConnected: boolean | null;
  artifactsCount: number;
  activeWorkerCount: number;
  staleArtifactsCount?: number;
}

export function buildProactiveAutomationSuggestions(
  signals: ProactiveAutomationSignalInput,
): ProactiveAutomationSuggestion[] {
  const bridgeNote =
    signals.bridgeConnected === true
      ? 'Bridge PC 8001 (LIVE_BRIDGE)'
      : 'Manifest cục bộ & trạng thái Sandbox (BRIDGE_OFFLINE)';

  const items: ProactiveAutomationSuggestion[] = [
    {
      id: 'auto_verify_e2e_bottlenecks',
      category: 'fact_verification',
      categoryLabel: 'Kiểm chứng sự thật',
      shortLine:
        signals.staleArtifactsCount && signals.staleArtifactsCount > 0
          ? `Rà soát ${signals.staleArtifactsCount} Artifact lệch nguồn & kiểm chứng điểm nghẽn E2E`
          : 'Kiểm chứng trạng thái thật của tác vụ, Artifact & cổng Bridge E2E',
      objective:
        'Đối chiếu toàn bộ trạng thái thực tế của Kho Artifact, Worker Pool và kết nối Bridge PC để chỉ ra điểm nghẽn thật đang mở.',
      sourcesToVerify: [
        bridgeNote,
        `Kho Artifact hiện có (${signals.artifactsCount} bản)`,
        `Worker Pool chạy ngầm (${signals.activeWorkerCount} tác vụ đang mở)`,
      ],
      outputStandard:
        'Bảng phân loại từng hạng mục kèm bằng chứng đọc được, đường dẫn cụ thể và tối đa 3 hành động ưu tiên không phá hủy.',
      readinessBoundary:
        'Phân biệt rành mạch giữa kết quả đã công bố trên tài liệu/UI với mức sẵn sàng tích hợp thực tế (chỉ chốt tối đa DONE theo GP-07, không tự ACCEPT).',
      promptText:
        'Hãy thực hiện kiểm chứng End-to-End trạng thái thật của hệ thống RON-SHO hiện tại: rà soát điểm nghẽn mở, đối chiếu Kho Artifact, kiểm tra trạng thái Bridge PC và phân biệt rõ phần đã chứng minh được với phần chưa thể xác minh (GP-02/GP-07).',
    },
    {
      id: 'auto_recurring_weekly_audit',
      category: 'recurring_schedule',
      categoryLabel: 'Tự động hóa lặp lại',
      shortLine:
        'Lịch rà soát Thứ Tư 09:00 VN: tổng hợp báo cáo kỹ thuật & đối chiếu mục tiêu quý',
      objective:
        'Thiết lập tác vụ định kỳ hàng tuần tổng hợp tiến độ kỹ thuật, đối chiếu mục tiêu quý và chỉ báo khi có bằng chứng mới hoặc blocker mở.',
      sourcesToVerify: [
        'Sổ tay Gen & Evolution Ledger cục bộ',
        'Danh mục Dự án & Artifact phiên bản mới nhất',
        'Cấu hình kiểm soát an toàn & lịch chạy định kỳ',
      ],
      outputStandard:
        'Báo cáo gọn 1 trang: (1) Thay đổi có bằng chứng mới, (2) Điểm nghẽn cần anh Ron quyết định, (3) Đề xuất đo lường được ở chế độ chỉ-đọc.',
      readinessBoundary:
        'Chế độ mặc định Read-only: chỉ tổng hợp và trình duyệt, tuyệt đối không tự ghi repo, không chạm production và không tự xác nhận hoàn tất.',
      promptText:
        '/schedule Mỗi thứ Tư lúc 09:00 giờ Việt Nam: tổng hợp báo cáo kỹ thuật, đối chiếu tiến độ mục tiêu quý từ Kho Artifact & Evolution Ledger; chỉ báo khi có bằng chứng mới hoặc blocker đang mở (chế độ chỉ-đọc, chờ duyệt GP-07).',
      scheduleLabel: 'Mỗi Thứ Tư · 09:00 VN',
    },
  ];

  return items;
}

// ============================================================================
// 3. VOICE CHAT 2-TIER CONTEXT-AWARE REPAIR ENGINE
// ============================================================================

export interface VoiceRepairFix {
  from: string;
  to: string;
}

export interface VoiceRepairResult {
  originalText: string;
  repairedText: string;
  changed: boolean;
  appliedFixes: VoiceRepairFix[];
}

interface PhoneticRule {
  pattern: RegExp;
  replacement: string;
}

export const RONSHO_DOMAIN_GLOSSARY: string[] = [
  'RON-SHO',
  'AIOS',
  'GP-07',
  'GP-02',
  'GP-04',
  'Artifact',
  'Bridge 8001',
  'Worker Pool',
  'Dot & Ambient',
  'AgentOS',
  'Local PC Agent',
  'MCP',
  'SQLite WAL',
  'Orca Fleet',
  'Humantiny',
  'Sherry',
  'Strict Grounding',
  'PreToolUse Guard',
];

const PHONETIC_REPAIR_RULES: PhoneticRule[] = [
  { pattern: /(?<![\p{L}\p{N}_])(rôn\s*sô|rôn\s*sâu|ron\s*so|ron\s*show|rôn\s*xô)(?![\p{L}\p{N}_])/giu, replacement: 'RON-SHO' },
  { pattern: /(?<![\p{L}\p{N}_])(ai\s*ô\s*ét|ây\s*ai\s*ô\s*ét|ai\s+os)(?![\p{L}\p{N}_])/giu, replacement: 'AIOS' },
  { pattern: /(?<![\p{L}\p{N}_])(gờ\s*pê\s*0?7|gờ\s*pê\s*không\s*bảy|gp\s*07|gp\s*7|ji\s*pi\s*0?7)(?![\p{L}\p{N}_])/giu, replacement: 'GP-07' },
  { pattern: /(?<![\p{L}\p{N}_])(gờ\s*pê\s*0?2|gờ\s*pê\s*không\s*hai|gp\s*02|gp\s*2)(?![\p{L}\p{N}_])/giu, replacement: 'GP-02' },
  { pattern: /(?<![\p{L}\p{N}_])(gờ\s*pê\s*0?4|gờ\s*pê\s*không\s*bốn|gp\s*04|gp\s*4)(?![\p{L}\p{N}_])/giu, replacement: 'GP-04' },
  { pattern: /(?<![\p{L}\p{N}_])(ác\s*ti\s*phắc|ạt\s*ti\s*phắc|at\s*ti\s*phắc|ắc\s*ti\s*phắc|a\s*ti\s*phắc|art\s*i\s*fact)(?![\p{L}\p{N}_])/giu, replacement: 'Artifact' },
  { pattern: /(?<![\p{L}\p{N}_])(bờ\s*rít\s*8001|brít\s*8001|bridge\s*tám\s*ngàn\s*lẻ\s*một|cầu\s*nối\s*8001)(?![\p{L}\p{N}_])/giu, replacement: 'Bridge 8001' },
  { pattern: /(?<![\p{L}\p{N}_])(guốc\s*cơ\s*pun|wốc\s*cơ\s*pun|worker\s*bun|uốc\s*cơ\s*pun)(?![\p{L}\p{N}_])/giu, replacement: 'Worker Pool' },
  { pattern: /(?<![\p{L}\p{N}_])(đót\s*và\s*am\s*bi\s*ần|đót\s*am\s*bi\s*ần|dot\s+ambient)(?![\p{L}\p{N}_])/giu, replacement: 'Dot & Ambient' },
  { pattern: /(?<![\p{L}\p{N}_])(ây\s*giừn\s*ô\s*ét|ây\s*dần\s*ô\s*ét|agent\s+os)(?![\p{L}\p{N}_])/giu, replacement: 'AgentOS' },
  { pattern: /(?<![\p{L}\p{N}_])(lô\s*cồ\s*pi\s*xi\s*ây\s*giừn|local\s*pc\s*ây\s*giừn)(?![\p{L}\p{N}_])/giu, replacement: 'Local PC Agent' },
  { pattern: /(?<![\p{L}\p{N}_])(em\s*xi\s*pi|mờ\s*xê\s*pê)(?![\p{L}\p{N}_])/giu, replacement: 'MCP' },
  { pattern: /(?<![\p{L}\p{N}_])(ét\s*quy\s*eo\s*lai\s*won|sqlite\s*won|s\s*q\s*l\s*i\s*t\s*e\s*w\s*a\s*l)(?![\p{L}\p{N}_])/giu, replacement: 'SQLite WAL' },
  { pattern: /(?<![\p{L}\p{N}_])(ô\s*ca\s*phờ\s*lít|orca\s*phờ\s*lít)(?![\p{L}\p{N}_])/giu, replacement: 'Orca Fleet' },
  { pattern: /(?<![\p{L}\p{N}_])(sê\s*ri|se\s*ry)(?![\p{L}\p{N}_])/giu, replacement: 'Sherry' },
  { pattern: /(?<![\p{L}\p{N}_])(hưu\s*mân\s*tai\s*ni|human\s*tiny)(?![\p{L}\p{N}_])/giu, replacement: 'Humantiny' },
];

export function repairVoiceTranscriptWithMemory(
  rawText: string,
  recentMemoryTerms: string[] = [],
): VoiceRepairResult {
  const originalText = rawText.trim();
  if (!originalText) {
    return { originalText: '', repairedText: '', changed: false, appliedFixes: [] };
  }

  let working = originalText;
  const appliedFixes: VoiceRepairFix[] = [];

  for (const rule of PHONETIC_REPAIR_RULES) {
    working = working.replace(rule.pattern, (matched) => {
      if (matched !== rule.replacement) {
        appliedFixes.push({ from: matched, to: rule.replacement });
      }
      return rule.replacement;
    });
  }

  // Case-normalize exact glossary and recent session memory terms
  const canonicalTerms = Array.from(new Set([...RONSHO_DOMAIN_GLOSSARY, ...recentMemoryTerms])).filter(
    (t) => t.trim().length >= 3,
  );

  for (const term of canonicalTerms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'giu');
    working = working.replace(regex, (matched) => {
      if (matched !== term) {
        appliedFixes.push({ from: matched, to: term });
      }
      return term;
    });
  }

  // Tidy repeated spaces and ensure clean sentence spacing
  working = working.replace(/\s{2,}/g, ' ').trim();

  return {
    originalText,
    repairedText: working,
    changed: working !== originalText,
    appliedFixes,
  };
}
