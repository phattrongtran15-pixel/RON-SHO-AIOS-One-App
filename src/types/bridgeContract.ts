/**
 * RON-SHO AIOS Bridge PC (RON-AIOS-Bridge-8001) — Strict TypeScript Contract
 * Shared contract between One-App Frontend/Express Proxy and Bridge 8001 Backend.
 * Enforces GP-02 (honest data origin) & GP-07 (never self-assert VERIFIED/ACCEPTED).
 */

export type BridgeDataOrigin = 'LIVE_BRIDGE' | 'STATIC_DECLARATION' | 'SANDBOX_MOCK';

export type BridgeStatusBadge = 'LIVE_BRIDGE' | 'BRIDGE_OFFLINE' | 'SANDBOX_MOCK';

export interface BridgePresetOption {
  id: 'local_8001' | 'tailscale_https';
  label: string;
  baseUrl: string;
  description: string;
}

export interface BridgeConnectionSnapshot {
  bridgeConfigured: boolean;
  connected: boolean;
  baseUrl: string;
  statusBadge: 'LIVE_BRIDGE' | 'BRIDGE_OFFLINE';
  dataOrigin: 'LIVE_BRIDGE' | 'STATIC_DECLARATION';
  latencyMs: number;
  lastSyncedAt: number | null;
  version?: string;
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* 1. Bridge Health, Traces & Skills Introspection                            */
/* -------------------------------------------------------------------------- */

/** GET /health (or fallback /api/v2/chatbot/health) */
export interface BridgeHealthResponse {
  ok: boolean;
  status: 'healthy' | 'degraded' | 'offline';
  service?: string;
  version?: string;
  uptimeSec?: number;
  workerPoolActive?: number;
  ambientDaemonActive?: boolean;
  timestamp: string;
}

/** GET /traces/recent */
export interface BridgeTraceRecord {
  traceId: string;
  workId?: string;
  action: string;
  executor: string;
  status: 'completed' | 'running' | 'failed' | 'blocked';
  durationMs: number;
  summary: string;
  timestamp: number;
}

export interface BridgeTracesRecentResponse {
  ok: boolean;
  dataOrigin: BridgeDataOrigin;
  traces: BridgeTraceRecord[];
  syncedAt: number;
}

/** GET /api/skills */
export interface BridgeSkillRecord {
  id: string;
  name: string;
  category: string;
  purpose: string;
  status: 'live' | 'degraded' | 'offline';
  invocationHint: string;
  permissionScope: string;
}

export interface BridgeSkillsResponse {
  ok: boolean;
  dataOrigin: BridgeDataOrigin;
  skills: BridgeSkillRecord[];
  syncedAt: number;
}

/* -------------------------------------------------------------------------- */
/* 2. Async Multi-Thread Worker Pool & SSE Stream                             */
/* -------------------------------------------------------------------------- */

export type WorkerExecutionPhase = 'Plan' | 'Execute' | 'Rewind';

export type BridgeJobKind = 'mcp_tool' | 'code_analysis' | 'artifact_build' | 'live_voice_task';

/** POST /jobs/dispatch */
export interface BridgeJobDispatchRequest {
  workId?: string;
  title: string;
  kind: BridgeJobKind;
  prompt?: string;
  artifactId?: string;
  workerHint?: string;
  stepLabels?: string[];
}

export interface BridgeWorkerStep {
  stepId: string;
  label: string;
  phase: WorkerExecutionPhase;
  status: 'pending' | 'running' | 'done' | 'failed';
  checkpointHash?: string;
  log?: string;
  completedAt?: number;
}

export interface BridgeWorkerJob {
  jobId: string;
  workId: string;
  title: string;
  kind: BridgeJobKind;
  workerId: string;
  phase: WorkerExecutionPhase;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed';
  progressPct: number;
  steps: BridgeWorkerStep[];
  logs: string[];
  handoffCount: number;
  checkpointCount: number;
  lastCheckpointHash?: string;
  artifactId?: string;
  artifactDraftContent?: string;
  dataOrigin: BridgeDataOrigin;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}

export interface BridgeJobDispatchResponse {
  ok: boolean;
  job_id: string;
  job: BridgeWorkerJob;
  dataOrigin: BridgeDataOrigin;
}

/** GET /jobs/stream (Server-Sent Events) */
export interface BridgeJobStreamEvent {
  type: 'snapshot' | 'job_created' | 'job_progress' | 'job_paused' | 'job_checkpoint' | 'job_handoff';
  jobs?: BridgeWorkerJob[];
  job?: BridgeWorkerJob;
  timestamp: number;
}

/** POST /jobs/:job_id/pause | /checkpoint | /handoff */
export interface BridgeJobControlRequest {
  action: 'pause' | 'resume' | 'checkpoint' | 'handoff';
  nextWorkerId?: string;
  note?: string;
  reason?: string;
}

export interface BridgeJobControlResponse {
  ok: boolean;
  job: BridgeWorkerJob;
  dataOrigin: BridgeDataOrigin;
}

/* -------------------------------------------------------------------------- */
/* 3. Humantiny 20s Ambient Memory & Root-Cause Trace                         */
/* -------------------------------------------------------------------------- */

export type AmbientSourcePlatform = 'vscode' | 'browser' | 'terminal' | 'bridge_pc' | 'meeting';

export interface AmbientFeedItem {
  id: string;
  capturedAt: number;
  platform: AmbientSourcePlatform;
  appTitle: string;
  phashDiffPct: number;
  ocrSummary: string;
  rootCauseTags: string[];
  sourceRef: string;
  dataOrigin: BridgeDataOrigin;
  rawImageExpired: boolean;
}

/** GET /ambient/feed */
export interface BridgeAmbientFeedResponse {
  ok: boolean;
  enabled: boolean;
  intervalSec: number;
  phashThresholdPct: number;
  dataOrigin: BridgeDataOrigin;
  statusBadge: BridgeStatusBadge;
  syncedAt: number;
  items: AmbientFeedItem[];
}

/** POST /ambient/toggle */
export interface BridgeAmbientToggleRequest {
  enabled: boolean;
  intervalSec?: number;
  phashThresholdPct?: number;
}

export interface BridgeAmbientToggleResponse {
  ok: boolean;
  enabled: boolean;
  dataOrigin: BridgeDataOrigin;
  statusBadge: BridgeStatusBadge;
  updatedAt: number;
}

/* -------------------------------------------------------------------------- */
/* 4. Dot (Sherry) Lifecycle & Proactive Loop                                 */
/* -------------------------------------------------------------------------- */

export type DotLifecycleAction = 'rename' | 'pause' | 'resume' | 'restart' | 'delete';

export interface DotProactiveCard {
  id: string;
  kind: 'reminder' | 'issue_proposal' | 'upgrade_demand';
  title: string;
  summary: string;
  evidenceSource: string;
  dataOrigin: BridgeDataOrigin;
  requiresRonApproval: true;
  status: 'pending_ron_approval' | 'approved' | 'dismissed';
  createdAt: number;
}
