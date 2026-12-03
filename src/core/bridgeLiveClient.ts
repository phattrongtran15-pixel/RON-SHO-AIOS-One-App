import type { GenAutomationRun } from './genAutomationLedger';

async function callHttpViaProxy(params: Parameters<typeof import('./aiGateway').executeHttpViaProxy>[0]) {
  const { executeHttpViaProxy } = await import('./aiGateway');
  return executeHttpViaProxy(params);
}
import type {
  AmbientFeedItem,
  AmbientSourcePlatform,
  BridgeAmbientFeedResponse,
  BridgeAmbientToggleResponse,
  BridgeConnectionSnapshot,
  BridgeDataOrigin,
  BridgeJobDispatchRequest,
  BridgeJobKind,
  BridgePresetOption,
  BridgeSkillRecord,
  BridgeTraceRecord,
  BridgeWorkerJob,
  BridgeWorkerStep,
  DotProactiveCard,
  WorkerExecutionPhase,
} from '../types/bridgeContract';

export const BRIDGE_PRESETS: readonly BridgePresetOption[] = [
  {
    id: 'local_8001',
    label: 'Local PC (127.0.0.1:8001)',
    baseUrl: 'http://127.0.0.1:8001',
    description: 'Kết nối trực tiếp RON-AIOS-Bridge-8001 trên cùng máy tính',
  },
  {
    id: 'tailscale_https',
    label: 'Tailscale HTTPS (ronaios)',
    baseUrl: 'https://ronaios.tailf358c7.ts.net',
    description: 'Kết nối từ xa qua đường hầm Tailscale HTTPS an toàn',
  },
] as const;

export function normalizeBridgeBaseUrl(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return trimmed;
}

export function classifyBridgeDataOrigin(params: {
  bridgeConfigured: boolean;
  bridgeConnected: boolean | null;
  fallbackMode: 'static' | 'sandbox';
}): { dataOrigin: BridgeDataOrigin; statusBadge: 'LIVE_BRIDGE' | 'BRIDGE_OFFLINE' | 'SANDBOX_MOCK' } {
  if (params.bridgeConfigured && params.bridgeConnected === true) {
    return { dataOrigin: 'LIVE_BRIDGE', statusBadge: 'LIVE_BRIDGE' };
  }
  return params.fallbackMode === 'static'
    ? { dataOrigin: 'STATIC_DECLARATION', statusBadge: 'BRIDGE_OFFLINE' }
    : { dataOrigin: 'SANDBOX_MOCK', statusBadge: 'BRIDGE_OFFLINE' };
}

function buildBridgeHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const cleanToken = (token || '').trim();
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
    headers['X-RON-BRIDGE-TOKEN'] = cleanToken;
  }
  return headers;
}

/**
 * Ping Bridge PC /health first, then fallback to /api/v2/chatbot/health.
 * Honest GP-02 reporting: never claims connected if unconfigured or unreachable.
 */
export async function pingBridgeLive(
  rawBaseUrl: string,
  token: string,
): Promise<BridgeConnectionSnapshot> {
  const baseUrl = normalizeBridgeBaseUrl(rawBaseUrl);
  if (!baseUrl) {
    return {
      bridgeConfigured: false,
      connected: false,
      baseUrl: '',
      statusBadge: 'BRIDGE_OFFLINE',
      dataOrigin: 'STATIC_DECLARATION',
      latencyMs: 0,
      lastSyncedAt: null,
      error: 'Chưa cấu hình URL Bridge PC.',
    };
  }

  const headers = buildBridgeHeaders(token);
  const paths = ['/health', '/api/v2/chatbot/health'];
  let lastError = 'Không thể kết nối Bridge PC.';
  let lastLatency = 0;

  for (const path of paths) {
    const res = await callHttpViaProxy({
      url: `${baseUrl}${path}`,
      method: 'GET',
      headers,
      targetKind: 'health_ping',
      allowedBridgeOrigin: baseUrl,
    });
    lastLatency = res.durationMs;
    if (res.ok) {
      let version: string | undefined;
      try {
        const parsed = JSON.parse(res.body) as { version?: string };
        version = parsed.version;
      } catch {
        // non-JSON 200 ok
      }
      return {
        bridgeConfigured: true,
        connected: true,
        baseUrl,
        statusBadge: 'LIVE_BRIDGE',
        dataOrigin: 'LIVE_BRIDGE',
        latencyMs: res.durationMs,
        lastSyncedAt: Date.now(),
        version,
      };
    }
    lastError = res.error || `HTTP ${res.status} ${res.statusText}`;
    if (res.status === 0 || res.status === 403 || res.status === 504) {
      break;
    }
  }

  return {
    bridgeConfigured: true,
    connected: false,
    baseUrl,
    statusBadge: 'BRIDGE_OFFLINE',
    dataOrigin: 'STATIC_DECLARATION',
    latencyMs: lastLatency,
    lastSyncedAt: Date.now(),
    error: lastError,
  };
}

export interface LiveBridgeIntrospectionResult {
  connected: boolean;
  dataOrigin: 'LIVE_BRIDGE' | 'STATIC_DECLARATION';
  statusBadge: 'LIVE_BRIDGE' | 'BRIDGE_OFFLINE';
  syncedAt: number;
  skills: BridgeSkillRecord[];
  traces: BridgeTraceRecord[];
  warning?: string;
}

/**
 * Pull live skills & recent traces from Bridge (/health, /traces/recent, /api/skills).
 * Strictly obeys GP-02: falls back honestly with STATIC_DECLARATION + warning if offline.
 */
export async function fetchLiveBridgeIntrospection(
  rawBaseUrl: string,
  token: string,
): Promise<LiveBridgeIntrospectionResult> {
  const baseUrl = normalizeBridgeBaseUrl(rawBaseUrl);
  const now = Date.now();
  if (!baseUrl) {
    return {
      connected: false,
      dataOrigin: 'STATIC_DECLARATION',
      statusBadge: 'BRIDGE_OFFLINE',
      syncedAt: now,
      skills: [],
      traces: [],
      warning: 'BRIDGE_OFFLINE: Chưa cấu hình URL RON-AIOS-Bridge-8001 — đang hiển thị khai báo tĩnh (STATIC_DECLARATION).',
    };
  }

  const health = await pingBridgeLive(baseUrl, token);
  if (!health.connected) {
    return {
      connected: false,
      dataOrigin: 'STATIC_DECLARATION',
      statusBadge: 'BRIDGE_OFFLINE',
      syncedAt: now,
      skills: [],
      traces: [],
      warning: `BRIDGE_OFFLINE (${health.error || 'mất kết nối'}) — rơi về khai báo tĩnh (STATIC_DECLARATION), không giả lập dữ liệu Bridge.`,
    };
  }

  const headers = buildBridgeHeaders(token);
  const [skillsRes, tracesRes] = await Promise.all([
    callHttpViaProxy({
      url: `${baseUrl}/api/skills`,
      method: 'GET',
      headers,
      targetKind: 'health_ping',
      allowedBridgeOrigin: baseUrl,
    }),
    callHttpViaProxy({
      url: `${baseUrl}/traces/recent`,
      method: 'GET',
      headers,
      targetKind: 'health_ping',
      allowedBridgeOrigin: baseUrl,
    }),
  ]);

  let skills: BridgeSkillRecord[] = [];
  let traces: BridgeTraceRecord[] = [];
  try {
    if (skillsRes.ok) {
      const parsed = JSON.parse(skillsRes.body) as { skills?: BridgeSkillRecord[] };
      if (Array.isArray(parsed.skills)) skills = parsed.skills;
    }
  } catch {
    // ignore
  }
  try {
    if (tracesRes.ok) {
      const parsed = JSON.parse(tracesRes.body) as { traces?: BridgeTraceRecord[] };
      if (Array.isArray(parsed.traces)) traces = parsed.traces;
    }
  } catch {
    // ignore
  }

  return {
    connected: true,
    dataOrigin: 'LIVE_BRIDGE',
    statusBadge: 'LIVE_BRIDGE',
    syncedAt: Date.now(),
    skills,
    traces,
  };
}

/* -------------------------------------------------------------------------- */
/* Pure Async Worker Job Orchestrator State Machine (Testable via node:test)  */
/* -------------------------------------------------------------------------- */

const PHASE_BY_INDEX: WorkerExecutionPhase[] = ['Plan', 'Execute', 'Rewind'];

export function createOrchestratedWorkerJob(params: {
  jobId: string;
  workId?: string;
  title: string;
  kind?: BridgeJobKind;
  workerId?: string;
  stepLabels?: string[];
  artifactId?: string;
  dataOrigin?: BridgeDataOrigin;
  now?: number;
}): BridgeWorkerJob {
  const now = params.now ?? Date.now();
  const labels =
    params.stepLabels && params.stepLabels.length > 0
      ? params.stepLabels
      : ['Lập kế hoạch thực thi (Plan)', 'Thực thi tác vụ & dựng bản nháp (Execute)', 'Chốt checkpoint & kiểm đối chiếu (Rewind)'];
  const steps: BridgeWorkerStep[] = labels.map((label, idx) => ({
    stepId: `step_${idx + 1}`,
    label,
    phase: PHASE_BY_INDEX[Math.min(idx, PHASE_BY_INDEX.length - 1)],
    status: idx === 0 ? 'running' : 'pending',
  }));
  return {
    jobId: params.jobId,
    workId: params.workId || `W-${params.jobId.slice(-4).toUpperCase()}`,
    title: params.title.trim() || 'Tác vụ Worker song song',
    kind: params.kind ?? 'artifact_build',
    workerId: params.workerId || 'worker_pool_1',
    phase: 'Plan',
    status: 'running',
    progressPct: 0,
    steps,
    logs: [`[${new Date(now).toLocaleTimeString('vi-VN')}] Khởi tạo ${params.jobId} (${params.kind ?? 'artifact_build'})`],
    handoffCount: 0,
    checkpointCount: 0,
    artifactId: params.artifactId,
    dataOrigin: params.dataOrigin ?? 'SANDBOX_MOCK',
    createdAt: now,
    updatedAt: now,
  };
}

export function advanceOrchestratedJobStep(
  job: BridgeWorkerJob,
  stepId: string,
  checkpointHash: string,
  logNote: string,
  artifactDraftContent?: string,
  now = Date.now(),
): BridgeWorkerJob {
  let nextPhase: WorkerExecutionPhase = job.phase;
  const steps: BridgeWorkerStep[] = job.steps.map((st, idx) => {
    if (st.stepId === stepId) {
      return { ...st, status: 'done', checkpointHash, log: logNote, completedAt: now };
    }
    const prevStep = job.steps[idx - 1];
    if (prevStep && prevStep.stepId === stepId && st.status === 'pending') {
      nextPhase = st.phase;
      return { ...st, status: 'running' };
    }
    return st;
  });

  const doneCount = steps.filter((s) => s.status === 'done').length;
  const progressPct = Math.round((doneCount / Math.max(1, steps.length)) * 100);
  const allDone = doneCount === steps.length;
  return {
    ...job,
    steps,
    phase: allDone ? 'Rewind' : nextPhase,
    progressPct,
    status: allDone ? 'completed' : 'running',
    checkpointCount: job.checkpointCount + 1,
    lastCheckpointHash: checkpointHash,
    artifactDraftContent: artifactDraftContent ?? job.artifactDraftContent,
    logs: [...job.logs, `[${new Date(now).toLocaleTimeString('vi-VN')}] ${logNote}`].slice(-12),
    updatedAt: now,
  };
}

export function applyJobControlTransition(
  job: BridgeWorkerJob,
  action: 'pause' | 'resume' | 'checkpoint' | 'handoff',
  options?: { nextWorkerId?: string; note?: string; now?: number },
): BridgeWorkerJob {
  const now = options?.now ?? Date.now();
  const stamp = new Date(now).toLocaleTimeString('vi-VN');

  if (action === 'pause') {
    return {
      ...job,
      status: 'paused',
      logs: [...job.logs, `[${stamp}] Đã tạm dừng worker ${job.workerId}.`].slice(-12),
      updatedAt: now,
    };
  }

  if (action === 'resume') {
    const hasPending = job.steps.some((s) => s.status !== 'done');
    return {
      ...job,
      status: hasPending ? 'running' : 'completed',
      logs: [...job.logs, `[${stamp}] Tiếp tục thực thi trên ${job.workerId}.`].slice(-12),
      updatedAt: now,
    };
  }

  if (action === 'checkpoint') {
    const hash = `chk_${now.toString(36)}_${job.checkpointCount + 1}`;
    return {
      ...job,
      checkpointCount: job.checkpointCount + 1,
      lastCheckpointHash: hash,
      logs: [
        ...job.logs,
        `[${stamp}] Lưu Checkpoint ${hash}${options?.note ? ` (${options.note})` : ''}.`,
      ].slice(-12),
      updatedAt: now,
    };
  }

  // Rewind & Handoff to replacement worker preserving completed checkpointed steps
  const nextWorkerId = options?.nextWorkerId || `worker_recovery_${job.handoffCount + 2}`;
  const preservedSteps: BridgeWorkerStep[] = job.steps.map((st) =>
    st.status === 'done' && st.checkpointHash ? st : { ...st, status: 'pending' },
  );
  const firstPendingIdx = preservedSteps.findIndex((s) => s.status === 'pending');
  if (firstPendingIdx >= 0) {
    preservedSteps[firstPendingIdx] = { ...preservedSteps[firstPendingIdx], status: 'running' };
  }
  const doneCount = preservedSteps.filter((s) => s.status === 'done').length;
  return {
    ...job,
    workerId: nextWorkerId,
    phase: 'Rewind',
    status: firstPendingIdx >= 0 ? 'running' : 'completed',
    steps: preservedSteps,
    progressPct: Math.round((doneCount / Math.max(1, preservedSteps.length)) * 100),
    handoffCount: job.handoffCount + 1,
    lastError: options?.note || 'Chuyển giao Checkpoint Recovery sang worker dự phòng',
    logs: [
      ...job.logs,
      `[${stamp}] Rewind/Handoff → ${nextWorkerId} (giữ nguyên ${doneCount} bước đã checkpoint).`,
    ].slice(-12),
    updatedAt: now,
  };
}

export async function dispatchWorkerJob(
  req: BridgeJobDispatchRequest,
  bridge: { baseUrl: string; token: string; connected: boolean | null },
): Promise<BridgeWorkerJob> {
  const cleanBase = normalizeBridgeBaseUrl(bridge.baseUrl);
  if (cleanBase && bridge.connected === true) {
    const res = await callHttpViaProxy({
      url: `${cleanBase}/jobs/dispatch`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...buildBridgeHeaders(bridge.token) },
      body: JSON.stringify(req),
      targetKind: 'bridge_action',
      allowedBridgeOrigin: cleanBase,
    });
    if (res.ok) {
      try {
        const parsed = JSON.parse(res.body) as { job?: BridgeWorkerJob; job_id?: string };
        if (parsed.job) return { ...parsed.job, dataOrigin: 'LIVE_BRIDGE' };
      } catch {
        // fallback below
      }
    }
  }

  // Fallback to One-App Express local worker pool (honestly tagged SANDBOX_MOCK per GP-02)
  try {
    const resp = await fetch('/api/v2/jobs/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { job?: BridgeWorkerJob };
      if (data.job) return { ...data.job, dataOrigin: 'SANDBOX_MOCK' };
    }
  } catch {
    // static browser fallback
  }

  return createOrchestratedWorkerJob({
    jobId: `job_${Date.now().toString(36)}`,
    workId: req.workId,
    title: req.title,
    kind: req.kind,
    workerId: req.workerHint || 'worker_sandbox_1',
    stepLabels: req.stepLabels,
    artifactId: req.artifactId,
    dataOrigin: 'SANDBOX_MOCK',
  });
}

/* -------------------------------------------------------------------------- */
/* Humantiny 20s Ambient Memory Feed & Proactive Dot Loop (GP-02 Honest)      */
/* -------------------------------------------------------------------------- */

export function buildSandboxAmbientFeed(now = Date.now()): AmbientFeedItem[] {
  return [
    {
      id: 'amb_sandbox_1',
      capturedAt: now - 3 * 60_000,
      platform: 'vscode',
      appTitle: 'VS Code · RON-SHO-AIOS-One-App / vite.config.ts',
      phashDiffPct: 24.6,
      ocrSummary: 'Kiểm tra chunk vendor Rollup và cấu hình Build production xanh 0 lỗi.',
      rootCauseTags: ['vite', 'build', 'rollup', 'chunking'],
      sourceRef: 'sandbox://vscode/vite.config.ts',
      dataOrigin: 'SANDBOX_MOCK',
      rawImageExpired: true,
    },
    {
      id: 'amb_sandbox_2',
      capturedAt: now - 14 * 60_000,
      platform: 'terminal',
      appTitle: 'PowerShell · RON-AIOS-Bridge-8001',
      phashDiffPct: 31.2,
      ocrSummary: 'Cảnh báo cổng 8001 chưa mở Tailscale tunnel hoặc chưa có Bearer Token hợp lệ.',
      rootCauseTags: ['bridge', '8001', 'tailscale', 'healthcheck'],
      sourceRef: 'sandbox://terminal/bridge-8001',
      dataOrigin: 'SANDBOX_MOCK',
      rawImageExpired: true,
    },
    {
      id: 'amb_sandbox_3',
      capturedAt: now - 42 * 60_000,
      platform: 'browser',
      appTitle: 'Chrome · Gemini Notebook 3-Column & GP-07 Spec',
      phashDiffPct: 19.4,
      ocrSummary: 'Đối chiếu quy chuẩn GP-07: Verifier độc lập phải ký SHA-256 trước khi Chấp nhận.',
      rootCauseTags: ['gp-07', 'artifact', 'citation', 'notebook'],
      sourceRef: 'sandbox://browser/gp07-spec',
      dataOrigin: 'SANDBOX_MOCK',
      rawImageExpired: true,
    },
  ];
}

export async function fetchAmbientFeedHonest(params: {
  baseUrl: string;
  token: string;
  bridgeConnected: boolean | null;
  enabled: boolean;
}): Promise<BridgeAmbientFeedResponse> {
  const cleanBase = normalizeBridgeBaseUrl(params.baseUrl);
  const now = Date.now();
  if (cleanBase && params.bridgeConnected === true) {
    const res = await callHttpViaProxy({
      url: `${cleanBase}/ambient/feed`,
      method: 'GET',
      headers: buildBridgeHeaders(params.token),
      targetKind: 'health_ping',
      allowedBridgeOrigin: cleanBase,
    });
    if (res.ok) {
      try {
        const parsed = JSON.parse(res.body) as Partial<BridgeAmbientFeedResponse>;
        if (Array.isArray(parsed.items)) {
          return {
            ok: true,
            enabled: parsed.enabled ?? params.enabled,
            intervalSec: parsed.intervalSec ?? 20,
            phashThresholdPct: parsed.phashThresholdPct ?? 15,
            dataOrigin: 'LIVE_BRIDGE',
            statusBadge: 'LIVE_BRIDGE',
            syncedAt: now,
            items: parsed.items.map((it) => ({ ...it, dataOrigin: 'LIVE_BRIDGE' })),
          };
        }
      } catch {
        // fall through to honest offline fallback
      }
    }
  }

  return {
    ok: true,
    enabled: params.enabled,
    intervalSec: 20,
    phashThresholdPct: 15,
    dataOrigin: 'SANDBOX_MOCK',
    statusBadge: 'BRIDGE_OFFLINE',
    syncedAt: now,
    items: buildSandboxAmbientFeed(now),
  };
}

export async function toggleAmbientOnBridge(params: {
  baseUrl: string;
  token: string;
  bridgeConnected: boolean | null;
  enabled: boolean;
}): Promise<BridgeAmbientToggleResponse> {
  const cleanBase = normalizeBridgeBaseUrl(params.baseUrl);
  const now = Date.now();
  if (cleanBase && params.bridgeConnected === true) {
    const res = await callHttpViaProxy({
      url: `${cleanBase}/ambient/toggle`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...buildBridgeHeaders(params.token) },
      body: JSON.stringify({ enabled: params.enabled, intervalSec: 20, phashThresholdPct: 15 }),
      targetKind: 'bridge_action',
      allowedBridgeOrigin: cleanBase,
    });
    if (res.ok) {
      return {
        ok: true,
        enabled: params.enabled,
        dataOrigin: 'LIVE_BRIDGE',
        statusBadge: 'LIVE_BRIDGE',
        updatedAt: now,
      };
    }
  }

  return {
    ok: true,
    enabled: params.enabled,
    dataOrigin: 'SANDBOX_MOCK',
    statusBadge: 'BRIDGE_OFFLINE',
    updatedAt: now,
  };
}

export function filterAmbientFeedItems(
  items: AmbientFeedItem[],
  options: { query: string; platform: AmbientSourcePlatform | 'all'; timeWindow: '1h' | '24h' | 'all'; now?: number },
): AmbientFeedItem[] {
  const now = options.now ?? Date.now();
  const q = options.query.trim().toLowerCase();
  const cutoffMs =
    options.timeWindow === '1h'
      ? now - 60 * 60_000
      : options.timeWindow === '24h'
        ? now - 24 * 60 * 60_000
        : 0;

  return items.filter((item) => {
    if (options.platform !== 'all' && item.platform !== options.platform) return false;
    if (cutoffMs > 0 && item.capturedAt < cutoffMs) return false;
    if (!q) return true;
    const haystack = [item.appTitle, item.ocrSummary, item.sourceRef, ...item.rootCauseTags]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function buildDotProactiveCards(params: {
  ambientItems: AmbientFeedItem[];
  evolutionRuns: GenAutomationRun[];
  staleArtifactCount: number;
  dataOrigin: BridgeDataOrigin;
  now?: number;
}): DotProactiveCard[] {
  const now = params.now ?? Date.now();
  const cards: DotProactiveCard[] = [];

  const failedRuns = params.evolutionRuns.filter((r) => r.status === 'FAIL' || r.status === 'BLOCKED');
  if (failedRuns.length > 0 || params.staleArtifactCount > 0) {
    cards.push({
      id: 'dot_issue_cleanup',
      kind: 'issue_proposal',
      title: `Đề xuất Issue cô lập (${failedRuns.length} lỗi tồn đọng · ${params.staleArtifactCount} Artifact lệch nguồn)`,
      summary:
        'Đối chiếu Ambient Feed + Evolution Ledger thấy hạng mục lỗi/lệch hash. Đề xuất cô lập 7 ngày trình anh Ron duyệt (không tự xóa phá hủy).',
      evidenceSource: failedRuns[0]?.title || 'Artifact Freshness Watch',
      dataOrigin: params.dataOrigin,
      requiresRonApproval: true,
      status: 'pending_ron_approval',
      createdAt: now,
    });
  }

  const bridgeAlert = params.ambientItems.find((i) =>
    i.rootCauseTags.some((t) => t.includes('bridge') || t.includes('8001')),
  );
  if (bridgeAlert) {
    cards.push({
      id: 'dot_demand_bridge',
      kind: 'upgrade_demand',
      title: 'Gợi ý Demand: Tự động đồng bộ Bridge 8001 & Tailscale Healthcheck',
      summary: `Truy vết Ambient (${bridgeAlert.appTitle}): ${bridgeAlert.ocrSummary}`,
      evidenceSource: bridgeAlert.sourceRef,
      dataOrigin: bridgeAlert.dataOrigin,
      requiresRonApproval: true,
      status: 'pending_ron_approval',
      createdAt: now,
    });
  }

  cards.push({
    id: 'dot_reminder_focus',
    kind: 'reminder',
    title: 'Nhắc việc chủ động: Rà soát Artifact chờ Verifier độc lập GP-07',
    summary: `Hiện có ${params.evolutionRuns.length} chu kỳ trong Evolution Ledger và ${params.ambientItems.length} điểm ngữ cảnh Ambient sẵn sàng truy vết.`,
    evidenceSource: 'Evolution Ledger + Humantiny Ambient',
    dataOrigin: params.dataOrigin,
    requiresRonApproval: true,
    status: 'pending_ron_approval',
    createdAt: now,
  });

  return cards;
}

/* -------------------------------------------------------------------------- */
/* Phase 3: Parallel Live Studio Intent & Evolution Ledger Builder (GP-07)    */
/* -------------------------------------------------------------------------- */

const ARTIFACT_INTENT_REGEX =
  /(chỉnh|sửa|tạo|viết|dựng|cập nhật|dashboard|báo cáo|code|artifact|biểu đồ|bảng|trang|tài liệu)/i;

export function detectLiveArtifactCommand(transcript: string): {
  isArtifactCommand: boolean;
  kind: BridgeJobKind;
  suggestedTitle: string;
  ackReply: string;
} {
  const clean = transcript.trim();
  if (!clean || !ARTIFACT_INTENT_REGEX.test(clean)) {
    return {
      isArtifactCommand: false,
      kind: 'live_voice_task',
      suggestedTitle: clean,
      ackReply: '',
    };
  }
  const kind: BridgeJobKind = /(code|lỗi|bug|script|api)/i.test(clean)
    ? 'code_analysis'
    : 'artifact_build';
  const suggestedTitle = clean.length > 68 ? `${clean.slice(0, 65)}…` : clean;
  return {
    isArtifactCommand: true,
    kind,
    suggestedTitle,
    ackReply: `Đã nhận lệnh "${suggestedTitle}" — em vừa đẩy sang Async Worker Pool chạy ngầm và cập nhật Live Artifact Canvas, anh cứ tiếp tục trao đổi nhé.`,
  };
}

/**
 * Builds an honest GP-07 Evolution Ledger entry when a Parallel Live Studio call ends.
 * Never self-marks VERIFIED or ACCEPTED — defaults to HOLD pending independent verification.
 */
export function buildLiveSessionEvolutionRun(params: {
  runId: string;
  turnsCount: number;
  jobsCount: number;
  artifactTitles: string[];
  durationMs: number;
  evidenceHash: string;
  now?: number;
}): GenAutomationRun {
  const now = params.now ?? Date.now();
  const artifactSummary =
    params.artifactTitles.length > 0
      ? ` · Artifacts: ${params.artifactTitles.slice(0, 3).join(', ')}`
      : '';
  return {
    run_id: params.runId,
    source: 'routine_bot',
    title: `Live Voice Studio (${params.turnsCount} lượt thoại · ${params.jobsCount} worker jobs)`,
    pillar: 'CORE_INFRA',
    difficulty_tier: params.jobsCount > 0 ? 'D3' : 'D2',
    status: 'HOLD',
    duration_ms: Math.max(500, params.durationMs),
    oracle_passed: false,
    evidence_hash: params.evidenceHash,
    note: `Tự động lưu tóm tắt phiên thoại song song${artifactSummary}. Trạng thái HOLD chờ kiểm định độc lập GP-07.`,
    createdAt: now,
  };
}
