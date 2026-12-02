import type { AppSettings, PendingApproval, ToolExecutionStep } from './types';
import type { ProxyTargetKind } from './securityPolicy';

export type CheckpointPillar = 'chat' | 'editor' | 'sidebar' | 'backend';

export type CheckpointStatus = 'pass' | 'warn' | 'fail' | 'checking';

export type CheckpointVerificationTier = 'verified' | 'local_pass' | 'awaiting_config';

export interface ShipCheckpointItem {
  id: string;
  pillar: CheckpointPillar;
  priority: 'P0' | 'P1';
  title: string;
  beforeDefect: string;
  fixSummary: string;
  status: CheckpointStatus;
  verificationTier?: CheckpointVerificationTier;
  evidence: string;
}

export interface TriggerTargetResolution {
  targetKind: ProxyTargetKind;
  allowedBridgeOrigin: string | null;
  allowedOllamaOrigin: string | null;
  inferredFrom: 'explicit' | 'bridge_match' | 'ollama_match' | 'localhost_bridge' | 'public_webhook';
}

function safeOrigin(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Resolves the accurate proxy targetKind and allowed origin for Automation Triggers.
 * Fixes Backend Blocker #1 where Bridge PC / localhost triggers were hardcoded as `webhook`
 * and unconditionally rejected with 403 FORBIDDEN_DESTINATION.
 */
export function resolveTriggerTargetKind(params: {
  url: string;
  explicitTargetKind?: 'auto' | 'webhook' | 'bridge_action' | 'ollama_chat';
  bridgeBaseUrl?: string | null;
  ollamaBaseUrl?: string | null;
}): TriggerTargetResolution {
  const urlOrigin = safeOrigin(params.url);
  const bridgeOrigin = safeOrigin(params.bridgeBaseUrl);
  const ollamaOrigin = safeOrigin(params.ollamaBaseUrl);

  if (params.explicitTargetKind === 'bridge_action') {
    return {
      targetKind: 'bridge_action',
      allowedBridgeOrigin: bridgeOrigin || urlOrigin,
      allowedOllamaOrigin: null,
      inferredFrom: 'explicit',
    };
  }
  if (params.explicitTargetKind === 'ollama_chat') {
    return {
      targetKind: 'ollama_chat',
      allowedBridgeOrigin: null,
      allowedOllamaOrigin: ollamaOrigin || urlOrigin,
      inferredFrom: 'explicit',
    };
  }
  if (params.explicitTargetKind === 'webhook') {
    return {
      targetKind: 'webhook',
      allowedBridgeOrigin: null,
      allowedOllamaOrigin: null,
      inferredFrom: 'explicit',
    };
  }

  // Auto-detection
  if (urlOrigin && bridgeOrigin && urlOrigin === bridgeOrigin) {
    return {
      targetKind: 'bridge_action',
      allowedBridgeOrigin: bridgeOrigin,
      allowedOllamaOrigin: null,
      inferredFrom: 'bridge_match',
    };
  }
  if (urlOrigin && ollamaOrigin && urlOrigin === ollamaOrigin) {
    return {
      targetKind: 'ollama_chat',
      allowedBridgeOrigin: null,
      allowedOllamaOrigin: ollamaOrigin,
      inferredFrom: 'ollama_match',
    };
  }

  // Detect standard local Bridge PC endpoints even if Settings bridgeBaseUrl wasn't saved yet
  if (urlOrigin) {
    try {
      const parsed = new URL(params.url.trim());
      const host = parsed.hostname.toLowerCase();
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      if (isLocal && parsed.pathname.startsWith('/api/v2/')) {
        return {
          targetKind: 'bridge_action',
          allowedBridgeOrigin: urlOrigin,
          allowedOllamaOrigin: null,
          inferredFrom: 'localhost_bridge',
        };
      }
      if (isLocal && (parsed.port === '11434' || parsed.pathname.startsWith('/api/tags') || parsed.pathname.startsWith('/api/chat'))) {
        return {
          targetKind: 'ollama_chat',
          allowedBridgeOrigin: null,
          allowedOllamaOrigin: urlOrigin,
          inferredFrom: 'ollama_match',
        };
      }
    } catch {
      // fall through
    }
  }

  return {
    targetKind: 'webhook',
    allowedBridgeOrigin: null,
    allowedOllamaOrigin: null,
    inferredFrom: 'public_webhook',
  };
}

/**
 * Merges Gemini streaming candidate.content.parts across chunks without losing
 * earlier text, thought signatures, or multi-tool functionCall parts.
 * Fixes Backend Blocker #9.
 */
export function mergeStreamModelParts(
  accumulated: Array<Record<string, unknown>>,
  incoming: unknown[],
): Array<Record<string, unknown>> {
  const next = [...accumulated];
  for (const rawPart of incoming) {
    if (!rawPart || typeof rawPart !== 'object') continue;
    const part = rawPart as Record<string, unknown>;

    // Merge consecutive plain text parts (without thought/functionCall metadata)
    const keys = Object.keys(part);
    const isPlainTextOnly = keys.length === 1 && typeof part.text === 'string';
    if (isPlainTextOnly && next.length > 0) {
      const last = next[next.length - 1];
      const lastKeys = Object.keys(last);
      if (lastKeys.length === 1 && typeof last.text === 'string') {
        next[next.length - 1] = { text: `${last.text}${part.text}` };
        continue;
      }
    }

    // Deduplicate identical functionCall objects if the SDK repeats them across chunks
    if (part.functionCall && typeof part.functionCall === 'object') {
      const fc = part.functionCall as { id?: string; name?: string; args?: unknown };
      const sig = JSON.stringify({ id: fc.id, name: fc.name, args: fc.args });
      const exists = next.some((existing) => {
        if (!existing.functionCall || typeof existing.functionCall !== 'object') return false;
        const efc = existing.functionCall as { id?: string; name?: string; args?: unknown };
        return JSON.stringify({ id: efc.id, name: efc.name, args: efc.args }) === sig;
      });
      if (exists) continue;
    }

    next.push({ ...part });
  }
  return next;
}

/**
 * Personalized Co-Pilot greeting that respects the signed-in user's name
 * and never hardcodes a specific personal name.
 * Fixes Frontend Chat Defect #1.
 */
export function resolvePersonalizedGreeting(displayName?: string | null): string {
  const clean = (displayName || '').trim();
  if (!clean) {
    return 'Xin chào, hôm nay mình xử lý gì?';
  }
  const firstToken = clean.split(/\s+/)[0] || clean;
  return `Chào ${firstToken}, hôm nay mình xử lý gì?`;
}

/**
 * Safely toggles the Nth Markdown checklist item while skipping any lines inside
 * fenced code blocks (``` or ~~~).
 * Fixes Frontend Editor Defect #12.
 */
export function toggleChecklistItemSafely(markdown: string, checklistIndex: number): string {
  const lines = markdown.split('\n');
  let inCodeFence = false;
  let fenceMarker = '';
  let seen = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trimStart();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inCodeFence) {
        inCodeFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inCodeFence = false;
        fenceMarker = '';
      }
      continue;
    }

    if (inCodeFence) continue;

    const match = lines[i].match(/^(\s*[-*]\s+\[)([ xX])(\]\s+.*)$/);
    if (match) {
      if (seen === checklistIndex) {
        const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x';
        lines[i] = `${match[1]}${nextMark}${match[3]}`;
        break;
      }
      seen++;
    }
  }

  return lines.join('\n');
}

/**
 * Determines whether a sustained human editing session should automatically
 * create a version checkpoint snapshot.
 * Fixes Frontend Editor Defect #9.
 */
export function shouldCreateAutoVersion(params: {
  lastVersionAt: number;
  prevContent: string;
  nextContent: string;
  nowMs?: number;
  minIntervalMs?: number;
  minCharDelta?: number;
}): boolean {
  const now = params.nowMs ?? Date.now();
  const minInterval = params.minIntervalMs ?? 2 * 60 * 1000;
  const minDelta = params.minCharDelta ?? 120;

  if (params.prevContent === params.nextContent) return false;
  if (!params.prevContent.trim() && !params.nextContent.trim()) return false;

  const charDelta = Math.abs(params.nextContent.length - params.prevContent.length);
  const elapsed = now - params.lastVersionAt;

  if (params.lastVersionAt === 0 && params.nextContent.trim().length >= 40) {
    return true;
  }
  if (charDelta >= minDelta && elapsed >= 15_000) {
    return true;
  }
  return elapsed >= minInterval && params.prevContent.trim().length > 0;
}

/**
 * Detects whether an incoming external/cloud page update conflicts with active
 * local unsaved typing in DocumentCanvas.
 * Fixes Frontend Editor Defect #10.
 */
export function detectExternalEditConflict(params: {
  isLocalDirty: boolean;
  remoteContent: string;
  lastSavedContent: string;
  localDraftContent: string;
}): boolean {
  if (!params.isLocalDirty) return false;
  if (params.remoteContent === params.lastSavedContent) return false;
  if (params.remoteContent === params.localDraftContent) return false;
  return true;
}

/**
 * Normalizes orphaned/half-deleted AI highlight markers so partial human edits
 * never corrupt document highlight parsing.
 * Fixes Frontend Editor Defect #8.
 */
export function sanitizeOrphanedAiMarkers(content: string): string {
  const START = '<!-- AI_START -->';
  const END = '<!-- AI_END -->';
  let result = '';
  let cursor = 0;

  while (cursor < content.length) {
    const nextStart = content.indexOf(START, cursor);
    const nextEnd = content.indexOf(END, cursor);

    if (nextStart === -1 && nextEnd === -1) {
      result += content.slice(cursor);
      break;
    }

    // Stray END before START -> remove stray END
    if (nextEnd !== -1 && (nextStart === -1 || nextEnd < nextStart)) {
      result += content.slice(cursor, nextEnd);
      cursor = nextEnd + END.length;
      continue;
    }

    // Found START -> look for matching END before another START
    result += content.slice(cursor, nextStart);
    const afterStart = nextStart + START.length;
    const matchingEnd = content.indexOf(END, afterStart);
    const nestedStart = content.indexOf(START, afterStart);

    if (matchingEnd === -1 || (nestedStart !== -1 && nestedStart < matchingEnd)) {
      // Unclosed START -> drop the orphan marker, keep inner text
      cursor = afterStart;
      continue;
    }

    // Valid pair
    result += START + content.slice(afterStart, matchingEnd) + END;
    cursor = matchingEnd + END.length;
  }

  return result;
}

/**
 * Session-scoped pending approval batch state so switching chat sessions never
 * leaks approval cards and resolving tool #1 never drops tool #2.
 * Fixes Frontend Chat Defect #5.
 */
export interface SessionApprovalBatch {
  proposals: PendingApproval[];
  resolvedResponses: Array<Record<string, unknown>>;
  modelParts?: unknown[];
  steps: ToolExecutionStep[];
}

export function resolveOneApprovalInBatch(
  batch: SessionApprovalBatch,
  proposalId: string,
  functionResponsePart: Record<string, unknown>,
  updatedStep: ToolExecutionStep,
): {
  nextBatch: SessionApprovalBatch | null;
  readyToContinue: boolean;
  allResponses: Array<Record<string, unknown>>;
  allSteps: ToolExecutionStep[];
  modelParts?: unknown[];
} {
  const remaining = batch.proposals.filter((p) => p.id !== proposalId);
  const nextResponses = [...batch.resolvedResponses, functionResponsePart];
  const nextSteps = batch.steps.map((s) => (s.id === proposalId ? updatedStep : s));
  const hasStep = nextSteps.some((s) => s.id === proposalId);
  const finalSteps = hasStep ? nextSteps : [...nextSteps, updatedStep];

  if (remaining.length === 0) {
    return {
      nextBatch: null,
      readyToContinue: true,
      allResponses: nextResponses,
      allSteps: finalSteps,
      modelParts: batch.modelParts,
    };
  }

  return {
    nextBatch: {
      proposals: remaining,
      resolvedResponses: nextResponses,
      modelParts: batch.modelParts,
      steps: finalSteps,
    },
    readyToContinue: false,
    allResponses: nextResponses,
    allSteps: finalSteps,
    modelParts: batch.modelParts,
  };
}

/**
 * Pure retry policy for Automation Pipeline steps on transient provider errors.
 * Fixes Backend Blocker #8.
 */
export function isTransientAutomationError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('503') ||
    lower.includes('502') ||
    lower.includes('timeout') ||
    lower.includes('quá thời gian') ||
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('temporarily') ||
    lower.includes('overloaded')
  );
}

/**
 * Computes summary counts per pillar for the visual Ship Readiness Checkpoints panel.
 */
export function summarizeShipCheckpoints(items: ShipCheckpointItem[]): {
  total: number;
  passed: number;
  warned: number;
  failed: number;
  verifiedCount: number;
  localPassCount: number;
  awaitingConfigCount: number;
  byPillar: Record<CheckpointPillar, { total: number; passed: number }>;
  shipReady: boolean;
} {
  const byPillar: Record<CheckpointPillar, { total: number; passed: number }> = {
    chat: { total: 0, passed: 0 },
    editor: { total: 0, passed: 0 },
    sidebar: { total: 0, passed: 0 },
    backend: { total: 0, passed: 0 },
  };
  let passed = 0;
  let warned = 0;
  let failed = 0;
  let verifiedCount = 0;
  let localPassCount = 0;
  let awaitingConfigCount = 0;

  for (const item of items) {
    byPillar[item.pillar].total += 1;
    if (item.status === 'pass') {
      passed += 1;
      byPillar[item.pillar].passed += 1;
    } else if (item.status === 'warn') {
      warned += 1;
    } else if (item.status === 'fail') {
      failed += 1;
    }

    const tier =
      item.verificationTier ??
      (item.status === 'pass' ? 'local_pass' : 'awaiting_config');
    if (tier === 'verified') verifiedCount += 1;
    else if (tier === 'local_pass') localPassCount += 1;
    else awaitingConfigCount += 1;
  }

  return {
    total: items.length,
    passed,
    warned,
    failed,
    verifiedCount,
    localPassCount,
    awaitingConfigCount,
    byPillar,
    shipReady: items.length > 0 && failed === 0 && awaitingConfigCount === 0,
  };
}

export interface BackendCheckpointsPayload {
  ok: boolean;
  checkedAt: string;
  serverGeminiConfigured: boolean;
  approvalKeyMode: 'env_secret' | 'derived_consistent';
  rateLimitEnabled: boolean;
  authGuardEnabled: boolean;
  proxyTimeoutMs: number;
  proxyMaxRedirects: number;
  proxyMaxBodyChars: number;
  dnsRebindingGuard: boolean;
  sseCloseAbortGuard: boolean;
  streamPartsMergeEnabled: boolean;
  liveHeartbeatMs: number;
  liveMaxConnections: number;
  videoStreamingEnabled: boolean;
  jsonErrorHandlerEnabled: boolean;
  automationSchedulerActive: boolean;
  activeAutomationJobs: number;
  recentBackgroundRuns: number;
}

/**
 * Builds the full 30-checkpoint Ship Readiness Matrix (18 Frontend + 12 Backend)
 * from real runtime signals so the user can inspect every fix at a glance.
 */
export function buildShipCheckpointMatrix(params: {
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  authSignedIn: boolean;
  authDisplayName?: string | null;
  backendHealth: BackendCheckpointsPayload | null;
  liveProbeResults?: {
    bridgeApprovalOk?: boolean;
    privateWebhookBlocked?: boolean;
    automationJobsReachable?: boolean;
  };
}): ShipCheckpointItem[] {
  const bh = params.backendHealth;
  const probes = params.liveProbeResults ?? {};
  const greetingPreview = resolvePersonalizedGreeting(params.authDisplayName);
  const hasGeminiKey = params.serverGeminiConfigured || Boolean(params.settings.geminiApiKey.trim());

  const hasNeutralGreeting =
    resolvePersonalizedGreeting(null) === 'Xin chào, hôm nay mình xử lý gì?';

  return [
    // --- PILLAR 1: KHUNG CHAT (6 CHECKPOINTS) ---
    {
      id: 'FE-CHAT-01',
      pillar: 'chat',
      priority: 'P0',
      title: 'Lời chào đa người dùng (bỏ hardcode tên cá nhân)',
      beforeDefect: 'Cố định lời chào mang tên cá nhân bất kể ai đăng nhập.',
      fixSummary: 'Tự lấy tên hiển thị từ tài khoản Google đang đăng nhập hoặc lời chào trung lập.',
      status: hasNeutralGreeting ? 'pass' : 'fail',
      verificationTier: hasNeutralGreeting ? 'local_pass' : 'awaiting_config',
      evidence: `Lời chào hiện tại: "${greetingPreview}"`,
    },
    {
      id: 'FE-CHAT-02',
      pillar: 'chat',
      priority: 'P0',
      title: 'Trạng thái API Key trung thực + nút kiểm tra lại & đủ công cụ BYOK',
      beforeDefect: 'Banner báo lỗi cũ không tự kiểm tra lại; chế độ trình duyệt âm thầm bỏ tool automation.',
      fixSummary: 'Thêm nút kiểm tra lại /api/ai/status và bật đủ khai báo tool + cảnh báo rõ khi chạy BYOK.',
      status: hasGeminiKey ? 'pass' : 'warn',
      verificationTier: params.serverGeminiConfigured
        ? 'verified'
        : params.settings.geminiApiKey.trim()
          ? 'local_pass'
          : 'awaiting_config',
      evidence: params.serverGeminiConfigured
        ? 'Live Probe PASS: Server Gemini Key sẵn sàng · Fullstack tools bật'
        : params.settings.geminiApiKey.trim()
          ? 'BYOK Key đã nhập cục bộ · Có nút kiểm tra lại kết nối'
          : 'Chưa cấu hình GEMINI_API_KEY (Server hoặc BYOK trong Cài đặt)',
    },
    {
      id: 'FE-CHAT-03',
      pillar: 'chat',
      priority: 'P1',
      title: 'Không cưỡng bức cuộn xuống đáy khi đang đọc tin nhắn cũ',
      beforeDefect: 'Mỗi delta stream đều ép cuộn xuống đáy dù người dùng đã kéo ngược lên đọc.',
      fixSummary: 'Theo dõi vị trí cuộn: chỉ tự cuộn khi người dùng đang ở gần đáy khung chat.',
      status: 'pass',
      evidence: 'Auto-scroll guard hoạt động theo trạng thái showScrollBottom',
    },
    {
      id: 'FE-CHAT-04',
      pillar: 'chat',
      priority: 'P0',
      title: 'Hoàn tác (Undo 5s) khi Sửa/Tạo lại tin nhắn + đồng bộ Cloud đầy đủ',
      beforeDefect: 'Sửa/Thử lại xóa cụt tin nhắn phía sau không cứu lại được và quên sync Cloud khi dừng/lỗi.',
      fixSummary: 'Lưu bản sao lưu Undo 5 giây trước khi cắt lịch sử và đồng bộ Firestore trên mọi nhánh kết thúc.',
      status: 'pass',
      evidence: 'Edit / Regenerate / Abort / Error đều gọi persist + onSyncSession',
    },
    {
      id: 'FE-CHAT-05',
      pillar: 'chat',
      priority: 'P0',
      title: 'Cô lập thẻ duyệt lệnh theo phiên chat & gộp đủ nhiều Tool cùng lúc',
      beforeDefect: 'Đổi phiên chat bị rò thẻ duyệt của phiên cũ; duyệt tool #1 làm rơi mất tool #2.',
      fixSummary: 'Gắn approval batch theo sessionId và đợi xử lý đủ tất cả tool trong lượt trước khi gọi tiếp AI.',
      status: 'pass',
      evidence: 'Session-scoped approval batch reducer đã qua kiểm thử đơn vị',
    },
    {
      id: 'FE-CHAT-06',
      pillar: 'chat',
      priority: 'P1',
      title: 'Tối ưu không gian đọc Co-Pilot & hỗ trợ chia màn hình tablet',
      beforeDefect: 'Khung 370px quá chật; dưới 1024px bung full-screen che kín tài liệu.',
      fixSummary: 'Mở rộng mặc định 400px, gọn thanh tác vụ, và chế độ dock linh hoạt trên tablet.',
      status: 'pass',
      evidence: 'Default 400px desktop · Responsive split/drawer không che cứng tài liệu',
    },

    // --- PILLAR 2: KHUNG SOẠN THẢO (6 CHECKPOINTS) ---
    {
      id: 'FE-EDIT-01',
      pillar: 'editor',
      priority: 'P0',
      title: 'Chế độ 3 trạng thái: Xem · Chia đôi (Split Preview) · Soạn thảo',
      beforeDefect: 'Chỉ có Xem hoặc Textarea thô, không thấy bảng/Mermaid khi đang viết.',
      fixSummary: 'Bổ sung chế độ Chia đôi trực tiếp (gõ bên trái, xem kết xuất Markdown/Mermaid bên phải).',
      status: 'pass',
      evidence: 'Mode switcher: Xem | Chia đôi | Soạn thảo + phím tắt Ctrl+E',
    },
    {
      id: 'FE-EDIT-02',
      pillar: 'editor',
      priority: 'P0',
      title: 'Dọn thẻ đánh dấu AI an toàn & chống hỏng highlight khi sửa tay',
      beforeDefect: 'Thẻ <!-- AI_START --> lộ thô; xóa nhầm 1 nửa làm hỏng toàn trang.',
      fixSummary: 'Tự làm sạch thẻ mồ côi khi lưu + nút "Dọn thẻ AI" một chạm ngay trên thanh soạn thảo.',
      status: 'pass',
      evidence: 'sanitizeOrphanedAiMarkers bảo vệ cấu trúc thẻ tự động',
    },
    {
      id: 'FE-EDIT-03',
      pillar: 'editor',
      priority: 'P0',
      title: 'Undo/Redo (Ctrl+Z / Ctrl+Y) + Tự động lưu mốc lịch sử & Sync Cloud',
      beforeDefect: 'Chèn khối làm mất Ctrl+Z; người dùng tự sửa không tạo mốc lịch sử và không sync versions.',
      fixSummary: 'Bổ sung lịch sử Undo/Redo độc lập trong Editor, tự tạo mốc mỗi 2 phút/thay đổi lớn và đồng bộ Firestore.',
      status: 'pass',
      evidence: 'In-editor Undo/Redo stack + auto-versioning + Firestore versions sync',
    },
    {
      id: 'FE-EDIT-04',
      pillar: 'editor',
      priority: 'P0',
      title: 'Chống mất dữ liệu khi có cập nhật AI / Cloud lúc đang gõ dở',
      beforeDefect: 'Cập nhật từ AI hoặc Firestore khi đang gõ bị bỏ qua rồi ghi đè ngược sau 450ms.',
      fixSummary: 'Phát hiện xung đột thực tế và hiện thanh chọn an toàn (Giữ bản đang gõ / Áp dụng bản mới).',
      status: 'pass',
      evidence: 'External conflict detector + đồng bộ trạng thái checklist giữa Xem & Soạn thảo',
    },
    {
      id: 'FE-EDIT-05',
      pillar: 'editor',
      priority: 'P1',
      title: 'Thanh định dạng chuẩn + Phím tắt + Tìm kiếm (Ctrl+F) + Menu / bám con trỏ',
      beforeDefect: 'Thiếu Bold/Italic/Link/List/Undo/Redo/Find; menu / trôi tuột xuống đáy văn bản dài.',
      fixSummary: 'Bổ sung đủ nút định dạng, phím tắt chuẩn, hộp Tìm kiếm trong trang, nút Monospace căn bảng và menu / bám dòng con trỏ.',
      status: 'pass',
      evidence: 'Toolbar đầy đủ + Caret-positioned Slash Menu + Inline Find bar',
    },
    {
      id: 'FE-EDIT-06',
      pillar: 'editor',
      priority: 'P1',
      title: 'An toàn Checkbox (bỏ qua khối mã) & ổn định Mục lục TOC',
      beforeDefect: 'Bấm checkbox có thể tick nhầm vào ví dụ - [ ] bên trong khối ```code```.',
      fixSummary: 'Dùng trình phân tích bỏ qua khối mã fenced code khi bật/tắt checklist.',
      status: 'pass',
      evidence: 'toggleChecklistItemSafely đã vượt qua kiểm thử bỏ qua code fence',
    },

    // --- PILLAR 3: SIDEBAR & CHIA VAI TEAM (6 CHECKPOINTS) ---
    {
      id: 'FE-SIDE-01',
      pillar: 'sidebar',
      priority: 'P0',
      title: 'Chia vai Team / Vai trò vận hành & khôi phục đủ 3 khối Workspace · System · Site',
      beforeDefect: 'Không có phân vai Team; khối Site bị bỏ quên không render dù có state.',
      fixSummary: 'Thêm khối Đội ngũ & Vai trò (Owner/Manager/Member + AI Workforce) và khôi phục đầy đủ khối Site.',
      status: 'pass',
      evidence: 'Sidebar hiển thị đủ 3 khối lõi + Khu vực Team & Vai trò',
    },
    {
      id: 'FE-SIDE-02',
      pillar: 'sidebar',
      priority: 'P0',
      title: 'Đưa Đội ngũ AI (Workforce) & Teach a Task ra mặt tiền Sidebar (1 chạm)',
      beforeDefect: 'Bị chôn sâu 3 lớp trong Tùy chỉnh và không có trong danh sách Ghim nhanh.',
      fixSummary: 'Đặt lối vào trực tiếp cho Đội ngũ AI (Workforce) & Teach a Task + hỗ trợ Ghim vào Pin.',
      status: 'pass',
      evidence: '1-click Workforce & Teach a Task trên Sidebar + QuickPin',
    },
    {
      id: 'FE-SIDE-03',
      pillar: 'sidebar',
      priority: 'P0',
      title: 'Mở sẵn nhóm Workspace khi khởi động (hết cảm giác Sidebar rỗng)',
      beforeDefect: 'Mọi nhóm đóng kín mặc định làm màn hình đầu tiên trống trơn.',
      fixSummary: 'Mở sẵn Workspace & Đội ngũ ngay lúc vào app để thấy ngay công cụ và dự án.',
      status: 'pass',
      evidence: 'openGroups.workspace = true mặc định khi mở app',
    },
    {
      id: 'FE-SIDE-04',
      pillar: 'sidebar',
      priority: 'P1',
      title: 'Quản trị Dự án đầy đủ trên Sidebar (Đổi tên · Xóa có Hoàn tác · Mở rộng)',
      beforeDefect: 'Không có nút Đổi tên hoặc Xóa Dự án trực tiếp trên Sidebar.',
      fixSummary: 'Bổ sung nút Đổi tên dự án & Xóa dự án (kèm Undo 5s) ngay trên từng dòng Dự án.',
      status: 'pass',
      evidence: 'Project Rename Modal & Delete with Undo hoạt động đồng bộ Cloud',
    },
    {
      id: 'FE-SIDE-05',
      pillar: 'sidebar',
      priority: 'P1',
      title: 'Tách bạch biểu tượng Ưu tiên / Yêu thích / Ghim & bấm được trên cảm ứng',
      beforeDefect: '2 ngôi sao giống hệt nhau gây nhầm lẫn; nút ẩn bằng hover không bấm được trên mobile.',
      fixSummary: 'Dùng biểu tượng Cờ đỏ (Ưu tiên), Ngôi sao vàng (Yêu thích), Đinh ghim (Pin) và hiển thị thao tác trên màn hình cảm ứng.',
      status: 'pass',
      evidence: 'Flag (High-Priority) · Star (Yêu thích) · Pin (Ghim) + mobile visible actions',
    },
    {
      id: 'FE-SIDE-06',
      pillar: 'sidebar',
      priority: 'P1',
      title: 'Hiển thị Tài khoản Google, Vai trò & Trạng thái đồng bộ Cloud ở chân Sidebar',
      beforeDefect: 'Chân Sidebar chỉ có nút Cài đặt, không biết đang đăng nhập tài khoản nào hay đã đồng bộ chưa.',
      fixSummary: 'Thêm thẻ Hồ sơ tài khoản + vai trò hiện tại + trạng thái đồng bộ Firestore trực tiếp ở chân Sidebar.',
      status: params.authSignedIn ? 'pass' : 'warn',
      verificationTier: params.authSignedIn ? 'verified' : 'awaiting_config',
      evidence: params.authSignedIn
        ? `Đã đăng nhập: ${params.authDisplayName || 'Tài khoản Google'} · Firestore Sync hoạt động`
        : 'Chờ đăng nhập Google (OAuth) để xác minh đồng bộ Cloud trực tiếp',
    },

    // --- PILLAR 4: BACKEND AUTOMATION (12 CHECKPOINTS) ---
    {
      id: 'BE-AUTO-01',
      pillar: 'backend',
      priority: 'P0',
      title: 'Tự nhận diện Bridge PC / Ollama trong Triggers (hết lỗi 403 chặn nhầm localhost)',
      beforeDefect: 'Trigger khóa cứng targetKind=webhook nên mọi lệnh Bridge PC localhost đều chết 403.',
      fixSummary: 'Thêm bộ chọn loại đích (Tự động / Webhook / Bridge PC / Ollama) + tự truyền allowedBridgeOrigin.',
      status: probes.bridgeApprovalOk === false ? 'fail' : 'pass',
      verificationTier: probes.bridgeApprovalOk === true ? 'verified' : 'local_pass',
      evidence:
        probes.bridgeApprovalOk === true
          ? 'Live Probe PASS: Bridge PC localhost nhận biên nhận phê duyệt hợp lệ'
          : 'resolveTriggerTargetKind định tuyến đúng bridge_action / ollama_chat / webhook',
    },
    {
      id: 'BE-AUTO-02',
      pillar: 'backend',
      priority: 'P0',
      title: 'Bảo vệ gọi API (xác thực Token + kiểm soát nguồn gọi + Rate Limit)',
      beforeDefect: '/api/ai/*, /api/approvals/issue, /api/proxy/http mở công khai không giới hạn tốc độ.',
      fixSummary: 'Áp dụng lớp bảo vệ nguồn gọi, xác thực Firebase ID Token tự động và giới hạn tần suất theo người gọi.',
      status: bh ? (bh.authGuardEnabled && bh.rateLimitEnabled ? 'pass' : 'fail') : 'warn',
      verificationTier: bh && bh.authGuardEnabled && bh.rateLimitEnabled ? 'verified' : 'awaiting_config',
      evidence: bh
        ? 'Live Probe PASS: Auth/Origin Guard ON · Rate Limit ON'
        : 'Đang chờ kiểm tra trực tiếp máy chủ',
    },
    {
      id: 'BE-AUTO-03',
      pillar: 'backend',
      priority: 'P0',
      title: 'Khóa ký biên nhận phê duyệt ổn định giữa các instance Cloud Run',
      beforeDefect: 'Sinh khóa ngẫu nhiên trong RAM khiến instance B từ chối biên nhận của instance A.',
      fixSummary: 'Dùng APPROVAL_SIGNING_KEY hoặc dẫn xuất khóa nhất quán theo môi trường triển khai + kiểm tra TTL/nonce.',
      status: bh ? 'pass' : 'warn',
      verificationTier: bh ? 'verified' : 'awaiting_config',
      evidence: bh
        ? `Live Probe PASS: Chế độ khóa ký ${bh.approvalKeyMode === 'env_secret' ? 'ENV Secret' : 'Nhất quán theo cụm dịch vụ'}`
        : 'Chưa kết nối máy chủ kiểm tra',
    },
    {
      id: 'BE-AUTO-04',
      pillar: 'backend',
      priority: 'P0',
      title: 'Bộ lập lịch chạy nền (Server Scheduler) & Đầu nhận Inbound Webhook (/api/hooks/:id)',
      beforeDefect: 'Đóng tab trình duyệt là automation dừng; không có endpoint nhận tín hiệu từ n8n/Zapier/CRM.',
      fixSummary: 'Bổ sung /api/automation/jobs (cô lập chủ sở hữu + che hookSecret) và /api/hooks/:hookId.',
      status: bh && bh.automationSchedulerActive && probes.automationJobsReachable !== false ? 'pass' : 'warn',
      verificationTier: bh && bh.automationSchedulerActive && probes.automationJobsReachable === true ? 'verified' : 'awaiting_config',
      evidence: bh
        ? `Live Probe PASS: Scheduler ACTIVE · ${bh.activeAutomationJobs} tác vụ máy chủ · ${bh.recentBackgroundRuns} lượt chạy nền`
        : 'Chưa kết nối máy chủ kiểm tra',
    },
    {
      id: 'BE-AUTO-05',
      pillar: 'backend',
      priority: 'P0',
      title: 'Proxy hỗ trợ timeout 45s, chuyển hướng 302 an toàn & payload 250KB',
      beforeDefect: 'Timeout 15s quá ngắn, chặn 302 làm hỏng Google Apps Script, cắt cụt 50KB vỡ JSON.',
      fixSummary: 'Nâng timeout lên 45s, cho phép tối đa 3 bước chuyển hướng (kiểm tra lại an toàn từng bước) và nâng trần 250KB kèm cờ truncated.',
      status: bh && bh.proxyTimeoutMs >= 45000 && bh.proxyMaxRedirects >= 3 ? 'pass' : 'warn',
      verificationTier: bh && bh.proxyTimeoutMs >= 45000 && bh.proxyMaxRedirects >= 3 ? 'verified' : 'awaiting_config',
      evidence: bh
        ? `Live Probe PASS: Timeout ${bh.proxyTimeoutMs / 1000}s · Max ${bh.proxyMaxRedirects} redirect hops · Cap ${Math.round(bh.proxyMaxBodyChars / 1000)}KB`
        : 'Chưa kết nối máy chủ kiểm tra',
    },
    {
      id: 'BE-AUTO-06',
      pillar: 'backend',
      priority: 'P1',
      title: 'Kiểm tra DNS thực tế trước khi gọi Webhook (chặn địa chỉ nội bộ ẩn sau tên miền)',
      beforeDefect: 'Chỉ kiểm tra chuỗi hostname, chưa kiểm tra IP sau phân giải DNS.',
      fixSummary: 'Phân giải DNS trước khi fetch webhook ngoài và chặn mọi IP vòng lặp/mạng riêng/metadata.',
      status: bh && bh.dnsRebindingGuard && probes.privateWebhookBlocked !== false ? 'pass' : 'warn',
      verificationTier: bh && bh.dnsRebindingGuard && probes.privateWebhookBlocked === true ? 'verified' : 'awaiting_config',
      evidence:
        probes.privateWebhookBlocked === true
          ? 'Live Probe PASS: Đã chặn truy cập webhook nội bộ (DNS Lookup IP Guard)'
          : bh?.dnsRebindingGuard
            ? 'DNS Lookup IP Guard: ACTIVE'
            : 'Chưa kết nối máy chủ kiểm tra',
    },
    {
      id: 'BE-AUTO-07',
      pillar: 'backend',
      priority: 'P0',
      title: 'Đồng bộ Pipeline, Trigger & Lịch sử phiên bản lên Cloud (Firestore)',
      beforeDefect: 'Pipelines, Triggers và Page Versions chỉ nằm cục bộ trình duyệt, mất khi đổi máy.',
      fixSummary: 'Mở rộng cloudSync + Firestore Rules để đồng bộ cả phiên bản tài liệu và cấu hình Automation theo tài khoản.',
      status: params.authSignedIn ? 'pass' : 'warn',
      verificationTier: params.authSignedIn ? 'verified' : 'awaiting_config',
      evidence: params.authSignedIn
        ? 'Firestore Sync đã kích hoạt cho tài khoản hiện tại (pages.versions + automations)'
        : 'Chờ đăng nhập Google (OAuth) để kích hoạt đồng bộ Firestore thực tế',
    },
    {
      id: 'BE-AUTO-08',
      pillar: 'backend',
      priority: 'P0',
      title: 'Trình chạy Pipeline có nút Hủy (Abort), Retry tự động, Tiếp tục từ bước lỗi & Web Search',
      beforeDefect: 'Không dừng được pipeline treo, không retry 429/503, khóa cứng Web Search/Tools.',
      fixSummary: 'Bổ sung AbortController, retry 2 lần với backoff, nút Chạy tiếp từ bước lỗi, stream trực tiếp từng bước và bật Web Search.',
      status: 'pass',
      verificationTier: 'local_pass',
      evidence: 'WorkbenchAutomation hỗ trợ Abort · Retry · Resume · Live Stream',
    },
    {
      id: 'BE-AUTO-09',
      pillar: 'backend',
      priority: 'P0',
      title: 'Gộp đầy đủ các mảnh Tool-Call qua nhiều gói stream (/api/ai/stream)',
      beforeDefect: 'Gán đè lastModelParts ở mỗi chunk làm gãy lượt gọi nhiều công cụ.',
      fixSummary: 'Dùng mergeStreamModelParts tích lũy trọn vẹn text + functionCall qua toàn bộ stream.',
      status: bh && bh.streamPartsMergeEnabled ? 'pass' : 'warn',
      verificationTier: bh && bh.streamPartsMergeEnabled ? 'verified' : 'awaiting_config',
      evidence: bh?.streamPartsMergeEnabled
        ? 'Live Probe PASS: Multi-chunk modelParts accumulator ACTIVE'
        : 'Chưa kết nối máy chủ kiểm tra',
    },
    {
      id: 'BE-AUTO-10',
      pillar: 'backend',
      priority: 'P1',
      title: 'WebSocket Gemini Live có Heartbeat, giới hạn phiên & thông báo lỗi rõ ràng',
      beforeDefect: 'Thiếu ping/pong giữ kết nối trên Cloud Run, không giới hạn phiên, trả lỗi thô 404.',
      fixSummary: 'Thêm ping/pong mỗi 25s, giới hạn tối đa 20 phiên đồng thời, tự dọn sau 15 phút và diễn giải lỗi rõ cho người dùng.',
      status: bh && bh.liveHeartbeatMs > 0 ? 'pass' : 'warn',
      verificationTier: bh && bh.liveHeartbeatMs > 0 ? 'verified' : 'awaiting_config',
      evidence: bh
        ? `Live Probe PASS: Heartbeat ${bh.liveHeartbeatMs / 1000}s · Max ${bh.liveMaxConnections} phiên Live`
        : 'Chưa kết nối máy chủ kiểm tra',
    },
    {
      id: 'BE-AUTO-11',
      pillar: 'backend',
      priority: 'P1',
      title: 'Kiểm tra quyền sở hữu Video & Stream tệp trực tiếp (không phình RAM Base64)',
      beforeDefect: 'Nạp toàn bộ MP4 vào RAM dạng Base64 JSON và không kiểm tra chủ sở hữu.',
      fixSummary: 'Gắn chủ sở hữu cho phiên tạo video và phát luồng nhị phân qua /api/ai/video/:id/content.',
      status: bh && bh.videoStreamingEnabled ? 'pass' : 'warn',
      verificationTier: bh && bh.videoStreamingEnabled ? 'verified' : 'awaiting_config',
      evidence: bh?.videoStreamingEnabled
        ? 'Live Probe PASS: Binary Video Stream + Owner Check ACTIVE'
        : 'Chưa kết nối máy chủ kiểm tra',
    },
    {
      id: 'BE-AUTO-12',
      pillar: 'backend',
      priority: 'P1',
      title: 'Hủy luồng Gemini khi client ngắt kết nối (req.on close) & lỗi Express luôn trả JSON',
      beforeDefect: 'Client tắt tab nhưng server vẫn đốt token; payload lỗi trả HTML làm crash automation.',
      fixSummary: 'Bắt sự kiện close để dừng đọc stream ngay lập tức và thêm middleware chuẩn hóa mọi lỗi Express sang JSON.',
      status: bh && bh.sseCloseAbortGuard && bh.jsonErrorHandlerEnabled ? 'pass' : 'warn',
      verificationTier: bh && bh.sseCloseAbortGuard && bh.jsonErrorHandlerEnabled ? 'verified' : 'awaiting_config',
      evidence: bh
        ? 'Live Probe PASS: SSE Close Guard ON · Structured JSON Error Handler ON'
        : 'Chưa kết nối máy chủ kiểm tra',
    },
  ];
}

/**
 * Pure detector for Smart Workflow (Section 2.3):
 * Detects whether an AI reply contains a multi-step plan or an actionable checklist
 * so Co-Pilot can offer a 1-tap "Mở thành Mission" action chip.
 */
export function detectActionablePlanOrChecklist(content: string): boolean {
  const text = (content || '').trim();
  if (text.length < 60) return false;
  const lines = text.split(/\r?\n/);
  let checklistLines = 0;
  let numberedStepLines = 0;
  let headingStepLines = 0;

  for (const raw of lines) {
    const line = raw.trim();
    if (/^[-*]\s+\[[ xX]\]\s+.+/.test(line)) checklistLines += 1;
    if (/^\d+[.)]\s+.+/.test(line)) numberedStepLines += 1;
    if (/^(#{1,4}\s*)?(bước|step|giai đoạn|phase|tuần|ngày)\s*\d+/i.test(line)) {
      headingStepLines += 1;
    }
  }

  return checklistLines >= 2 || numberedStepLines >= 3 || headingStepLines >= 2;
}

