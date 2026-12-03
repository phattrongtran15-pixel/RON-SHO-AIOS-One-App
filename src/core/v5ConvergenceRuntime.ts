import type { AppArchitectureManifest } from './appManifest';
import type { McpConnectorRecord } from './securityGovernanceV5';

/* -------------------------------------------------------------------------- */
/* Tầng B: Async Multi-Thread Worker Pool & Plan-Execute-Rewind Recovery      */
/* -------------------------------------------------------------------------- */

export type AsyncJobStatus = 'queued' | 'running' | 'paused' | 'completed' | 'failed';

export interface AsyncJobStep {
  stepId: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  checkpointHash?: string;
  output?: string;
  completedAt?: number;
}

export interface AsyncWorkerJob {
  jobId: string;
  workId: string;
  title: string;
  workerId: string;
  status: AsyncJobStatus;
  steps: AsyncJobStep[];
  progressPct: number;
  handoffCount: number;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}

export function createAsyncWorkerJob(params: {
  jobId: string;
  workId: string;
  title: string;
  workerId: string;
  stepLabels: string[];
  now?: number;
}): AsyncWorkerJob {
  const now = params.now ?? Date.now();
  const labels = params.stepLabels.length > 0 ? params.stepLabels : ['Khởi tạo', 'Thực thi', 'Kiểm chứng'];
  return {
    jobId: params.jobId,
    workId: params.workId,
    title: params.title,
    workerId: params.workerId,
    status: 'queued',
    steps: labels.map((label, idx) => ({
      stepId: `step_${idx + 1}`,
      label,
      status: 'pending',
    })),
    progressPct: 0,
    handoffCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function completeWorkerStepWithCheckpoint(
  job: AsyncWorkerJob,
  stepId: string,
  checkpointHash: string,
  output: string,
  now = Date.now(),
): AsyncWorkerJob {
  const steps: AsyncJobStep[] = job.steps.map((s) =>
    s.stepId === stepId
      ? { ...s, status: 'done', checkpointHash, output, completedAt: now }
      : s,
  );
  const doneCount = steps.filter((s) => s.status === 'done').length;
  const progressPct = Math.round((doneCount / Math.max(1, steps.length)) * 100);
  const allDone = doneCount === steps.length;
  return {
    ...job,
    steps,
    progressPct,
    status: allDone ? 'completed' : 'running',
    updatedAt: now,
  };
}

/**
 * Execution Recovery (Plan-Execute-Rewind):
 * Transfers ownership of an interrupted/quota-exhausted job to a replacement worker
 * without resetting any previously checkpointed steps.
 */
export function handoffWorkerJobFromCheckpoint(
  job: AsyncWorkerJob,
  nextWorkerId: string,
  reason: string,
  now = Date.now(),
): AsyncWorkerJob {
  const nextSteps: AsyncJobStep[] = job.steps.map((s) =>
    s.status === 'done' && s.checkpointHash ? s : { ...s, status: 'pending' },
  );
  const doneCount = nextSteps.filter((s) => s.status === 'done').length;
  return {
    ...job,
    workerId: nextWorkerId,
    status: doneCount === nextSteps.length ? 'completed' : 'running',
    steps: nextSteps,
    progressPct: Math.round((doneCount / Math.max(1, nextSteps.length)) * 100),
    handoffCount: job.handoffCount + 1,
    lastError: reason,
    updatedAt: now,
  };
}

/* -------------------------------------------------------------------------- */
/* Tầng C: Dot (Sherry) Lifecycle & Ambient Memory pHash Diff (>15% Gate)     */
/* -------------------------------------------------------------------------- */

export type DotLifecycleState = 'active' | 'paused' | 'deleted';

export interface AmbientMemoryConfig {
  enabled: boolean;
  intervalSec: number;
  phashThresholdPct: number;
  rawImageTtlMinutes: number;
  fts5EntriesCount: number;
  lastScanAt: number | null;
}

export const AMBIENT_CONFIG_STORAGE_KEY = 'ronsho_ambient_memory_config_v1';

export function getDefaultAmbientMemoryConfig(): AmbientMemoryConfig {
  return {
    enabled: false,
    intervalSec: 20,
    phashThresholdPct: 15,
    rawImageTtlMinutes: 10,
    fts5EntriesCount: 0,
    lastScanAt: null,
  };
}

/**
 * Computes normalized Hamming distance percentage (0-100) between two equal-length hex pHashes.
 */
export function computePerceptualHashDiffPct(hexA: string, hexB: string): number {
  const a = (hexA || '').trim().toLowerCase();
  const b = (hexB || '').trim().toLowerCase();
  if (!a || !b || a.length !== b.length) return 100;
  let diffBits = 0;
  const totalBits = a.length * 4;
  for (let i = 0; i < a.length; i += 1) {
    const va = Number.parseInt(a[i], 16);
    const vb = Number.parseInt(b[i], 16);
    if (Number.isNaN(va) || Number.isNaN(vb)) return 100;
    let xor = va ^ vb;
    while (xor > 0) {
      diffBits += xor & 1;
      xor >>= 1;
    }
  }
  return Math.round((diffBits / Math.max(1, totalBits)) * 1000) / 10;
}

/**
 * Ambient Memory Daemon gate: triggers OCR/FTS5 extraction ONLY when pHash diff > 15%.
 */
export function shouldTriggerAmbientExtraction(
  prevPhashHex: string | null,
  nextPhashHex: string,
  thresholdPct = 15,
): { trigger: boolean; diffPct: number } {
  if (!prevPhashHex) return { trigger: true, diffPct: 100 };
  const diffPct = computePerceptualHashDiffPct(prevPhashHex, nextPhashHex);
  return { trigger: diffPct > thresholdPct, diffPct };
}

export interface LocalAmbientFtsEntry {
  id: string;
  channel: string;
  phashHex: string;
  diffPct: number;
  text: string;
  origin: 'LIVE_BRIDGE' | 'SANDBOX_MOCK';
  createdAt: number;
  expiresAt: number;
}

/**
 * Bounded ring-buffer + TTL pruner for Ambient Memory local FTS entries.
 * Prevents unbounded localStorage/RAM growth during 24/7 capture loops.
 */
export function upsertBoundedAmbientEntry(
  entries: readonly LocalAmbientFtsEntry[],
  next: LocalAmbientFtsEntry,
  options?: { maxEntries?: number; now?: number },
): LocalAmbientFtsEntry[] {
  const now = options?.now ?? Date.now();
  const maxEntries = Math.max(1, Math.min(500, options?.maxEntries ?? 200));
  const pruned = entries.filter((e) => e.expiresAt > now && e.id !== next.id);
  return [next, ...pruned].slice(0, maxEntries);
}

/**
 * Deterministic Zero-AI local FTS search across stored Ambient Memory entries.
 */
export function searchLocalAmbientIndex(
  entries: readonly LocalAmbientFtsEntry[],
  query: string,
  now = Date.now(),
): LocalAmbientFtsEntry[] {
  const active = entries.filter((e) => e.expiresAt > now);
  const clean = (query || '').trim().toLowerCase();
  if (!clean) return active;
  const terms = clean.split(/\s+/).filter(Boolean);
  return active.filter((e) => {
    const hay = `${e.channel} ${e.text} ${e.origin}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

/* -------------------------------------------------------------------------- */
/* Tầng D: Sensory Hub (Audio VAD + Visual Stream + Privacy Kill Switch)      */
/* -------------------------------------------------------------------------- */

export type VisualChannelMode = 'off' | 'webcam' | 'mobile_webrtc' | 'smart_glasses_rtsp';

export interface SensoryEventLog {
  id: string;
  channel: 'audio_vad' | 'visual_stream';
  summary: string;
  accepted: boolean;
  reason: string;
  createdAt: number;
}

export interface SensoryHubState {
  killSwitchActive: boolean;
  audioVadEnabled: boolean;
  vadThresholdDb: number;
  visualChannelMode: VisualChannelMode;
  visualWebhookEndpoint: string;
  events: SensoryEventLog[];
}

export function createDefaultSensoryHubState(): SensoryHubState {
  return {
    killSwitchActive: false,
    audioVadEnabled: false,
    vadThresholdDb: -38,
    visualChannelMode: 'off',
    visualWebhookEndpoint: '/api/v2/sensory/visual',
    events: [],
  };
}

/**
 * VAD (Voice Activity Detection) frame gate:
 * Immediately blocks all ingestion when Privacy Kill Switch is active,
 * and filters out silence frames below vadThresholdDb so zero ambient noise is persisted.
 */
export function evaluateSensoryAudioFrame(params: {
  rmsDb: number;
  vadThresholdDb: number;
  killSwitchActive: boolean;
}): { accepted: boolean; reason: string } {
  if (params.killSwitchActive) {
    return { accepted: false, reason: 'KILL_SWITCH_ACTIVE: Mọi giác quan đang ngắt quyền riêng tư.' };
  }
  if (params.rmsDb < params.vadThresholdDb) {
    return {
      accepted: false,
      reason: `VAD_SILENCE (${params.rmsDb} dB < ngưỡng ${params.vadThresholdDb} dB) — bỏ qua không lưu.`,
    };
  }
  return {
    accepted: true,
    reason: `VAD_SPEECH_DETECTED (${params.rmsDb} dB >= ${params.vadThresholdDb} dB).`,
  };
}

/* -------------------------------------------------------------------------- */
/* Tầng E: Meta-Cognition Loop, Capability Atlas (GP-09), Evolution Ledger    */
/* -------------------------------------------------------------------------- */

export interface MetaCognitionTicket {
  id: string;
  kind: 'issue_ticket' | 'upgrade_demand';
  title: string;
  detail: string;
  evidenceMetric: string;
  quarantineDays?: number;
  status: 'pending_ron_approval' | 'approved' | 'dismissed';
  createdAt: number;
}

export interface CapabilityAtlasEntry {
  id: string;
  name: string;
  category: 'core_block' | 'mcp_connector' | 'skill' | 'runtime_api';
  purpose: string;
  status: 'live' | 'degraded' | 'offline';
  invocationHint: string;
  permissionScope: string;
}

export interface AutoEvolutionEntry {
  id: string;
  workId: string;
  version: string;
  completedWorksDelta: number;
  upgradeCountDelta: number;
  changeSha256: string;
  outcome: 'PASS' | 'FAIL' | 'HOLD';
  executor: string;
  summary: string;
  createdAt: number;
}

export function buildLiveCapabilityAtlas(params: {
  manifest: AppArchitectureManifest;
  bridgeConnected: boolean | null;
  mcpConnectors: McpConnectorRecord[];
  skillCount: number;
}): CapabilityAtlasEntry[] {
  const entries: CapabilityAtlasEntry[] = [];

  for (const mod of params.manifest.frontendModules ?? []) {
    entries.push({
      id: `mod_${mod.id}`,
      name: mod.name,
      category: 'core_block',
      purpose: mod.summary,
      status: 'live',
      invocationHint: `${mod.group} · ${mod.id}`,
      permissionScope: 'owner/workspace',
    });
  }

  entries.push({
    id: 'bridge_8001',
    name: 'RON-SHO Bridge PC & Async Worker Pool',
    category: 'runtime_api',
    purpose: 'Thực thi lệnh PC có PreToolUse Guard, Worker Pool đa tiến trình & SSE Stream',
    status: params.bridgeConnected ? 'live' : 'offline',
    invocationHint: 'POST /api/v2/jobs · GET /api/v2/jobs/stream',
    permissionScope: 'HMAC + Sandbox Policy',
  });

  entries.push({
    id: 'sensory_api',
    name: 'Sensory Ingestion Hub (Audio VAD + Visual)',
    category: 'runtime_api',
    purpose: 'Đầu vào hợp nhất cho âm thanh lọc VAD và luồng ảnh/video (Điện thoại / Smart Glasses)',
    status: 'live',
    invocationHint: 'POST /api/v2/sensory/audio · POST /api/v2/sensory/visual',
    permissionScope: 'Kill Switch Protected',
  });

  entries.push({
    id: 'skills_catalog',
    name: `Danh mục Kỹ năng RON-SHO (${params.skillCount} Skills)`,
    category: 'skill',
    purpose: 'Cây kỹ năng 4 trụ cột tiến hóa L1–L5 và nạp ngữ cảnh theo nhu cầu',
    status: 'live',
    invocationHint: 'Thư viện Kỹ năng / Spec Skill Tree',
    permissionScope: 'least-privilege',
  });

  for (const conn of params.mcpConnectors) {
    entries.push({
      id: `mcp_${conn.id}`,
      name: conn.name,
      category: 'mcp_connector',
      purpose: conn.note || `Cổng kết nối MCP (${conn.provider})`,
      status: !conn.enabled ? 'offline' : conn.status === 'connected' ? 'live' : 'degraded',
      invocationHint: conn.endpoint || 'Chưa cấu hình endpoint',
      permissionScope: conn.scope,
    });
  }

  return entries;
}

export function runMetaCognitionAnalysis(params: {
  staleArtifactsCount: number;
  failedRunsCount: number;
  offlineConnectorsCount: number;
  totalSessionsCount: number;
  now?: number;
}): MetaCognitionTicket[] {
  const now = params.now ?? Date.now();
  const tickets: MetaCognitionTicket[] = [];

  if (params.staleArtifactsCount > 0) {
    tickets.push({
      id: 'meta_stale_artifacts',
      kind: 'issue_ticket',
      title: `Có ${params.staleArtifactsCount} Artifact bị lệch nguồn (STALE_NEEDS_RECHECK)`,
      detail: 'Tài liệu nguồn gốc đã đổi hash SHA-256. Đề xuất rà soát hoặc cô lập bản cũ 7 ngày chờ anh Ron duyệt.',
      evidenceMetric: `${params.staleArtifactsCount} artifacts stale`,
      quarantineDays: 7,
      status: 'pending_ron_approval',
      createdAt: now,
    });
  }

  if (params.offlineConnectorsCount > 0) {
    tickets.push({
      id: 'meta_idle_connectors',
      kind: 'issue_ticket',
      title: `Cô lập 7 ngày ${params.offlineConnectorsCount} cổng MCP không hoạt động`,
      detail: 'Phát hiện connector đang tắt hoặc offline kéo dài. Không tự xóa cứng — đề xuất cô lập 7 ngày trình anh Ron phê duyệt.',
      evidenceMetric: `${params.offlineConnectorsCount} connectors offline`,
      quarantineDays: 7,
      status: 'pending_ron_approval',
      createdAt: now,
    });
  }

  if (params.failedRunsCount > 0) {
    tickets.push({
      id: 'meta_upgrade_retry',
      kind: 'upgrade_demand',
      title: 'Demand nâng cấp: Tự động chuyển Worker Recovery khi lỗi lặp lại',
      detail: `Phát hiện ${params.failedRunsCount} lượt tự động hóa FAIL/BLOCKED. Đề xuất gắn mẫu lỗi vào GDPL và bật checkpoint handoff.`,
      evidenceMetric: `${params.failedRunsCount} failed runs`,
      status: 'pending_ron_approval',
      createdAt: now,
    });
  }

  if (tickets.length === 0) {
    tickets.push({
      id: 'meta_demand_healthy',
      kind: 'upgrade_demand',
      title: 'Hệ thống ổn định — Đề xuất tối ưu hóa luồng tri thức định kỳ',
      detail: `Đã quan sát ${params.totalSessionsCount} phiên làm việc sạch, 0 tài nguyên lỗi cần cô lập.`,
      evidenceMetric: `${params.totalSessionsCount} sessions observed`,
      status: 'pending_ron_approval',
      createdAt: now,
    });
  }

  return tickets;
}
