import React, { useEffect, useState } from 'react';
import {
  BookmarkCheck,
  Clock,
  Cpu,
  GitBranch,
  Pause,
  Play,
  Plus,
  Radio,
  X,
} from 'lucide-react';
import {
  applyJobControlTransition,
  dispatchWorkerJob,
} from '../core/bridgeLiveClient';
import type {
  BridgeJobKind,
  BridgeWorkerJob,
  BridgeJobStreamEvent,
} from '../types/bridgeContract';

interface ParallelWorkerDrawerProps {
  open: boolean;
  onClose: () => void;
  bridgeBaseUrl: string;
  bridgeToken: string;
  bridgeConnected: boolean | null;
  onJobCountChange?: (activeCount: number, totalCount: number) => void;
  onNotify?: (msg: string) => void;
}

const JOB_KIND_LABELS: Record<BridgeJobKind, string> = {
  mcp_tool: 'Tool MCP',
  code_analysis: 'Phân tích Code',
  artifact_build: 'Dựng / Sửa Artifact',
  live_voice_task: 'Lệnh Live Voice',
};

function formatElapsedSec(createdAt: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - createdAt) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export const ParallelWorkerDrawer: React.FC<ParallelWorkerDrawerProps> = ({
  open,
  onClose,
  bridgeBaseUrl,
  bridgeToken,
  bridgeConnected,
  onJobCountChange,
  onNotify,
}) => {
  const [jobs, setJobs] = useState<BridgeWorkerJob[]>([]);
  const [sseLive, setSseLive] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [kind, setKind] = useState<BridgeJobKind>('artifact_build');
  const [dispatching, setDispatching] = useState(false);
  const [busyJobIds, setBusyJobIds] = useState<Record<string, boolean>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Subscribe to SSE /api/v2/jobs/stream with exponential backoff reconnect + snapshot re-sync
  useEffect(() => {
    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let retryMs = 1500;
    let disposed = false;

    const syncSnapshot = async () => {
      try {
        const res = await fetch('/api/v2/jobs');
        if (!res.ok || disposed) return;
        const data = (await res.json()) as { jobs?: BridgeWorkerJob[] };
        if (Array.isArray(data.jobs)) {
          setJobs(data.jobs.slice(0, 30));
        }
      } catch {
        // offline local queue mode
      }
    };

    const connect = () => {
      if (disposed) return;
      try {
        es = new EventSource('/api/v2/jobs/stream');
        es.onopen = () => {
          if (disposed) return;
          retryMs = 1500;
          setSseLive(true);
        };
        es.onmessage = (ev) => {
          if (disposed) return;
          try {
            const payload = JSON.parse(ev.data) as BridgeJobStreamEvent;
            if (payload.type === 'snapshot' && Array.isArray(payload.jobs)) {
              setJobs(payload.jobs.slice(0, 30));
            } else if (payload.job) {
              const incoming = payload.job;
              setJobs((prev) => {
                const exists = prev.some((j) => j.jobId === incoming.jobId);
                return exists
                  ? prev.map((j) => (j.jobId === incoming.jobId ? incoming : j))
                  : [incoming, ...prev].slice(0, 30);
              });
            }
          } catch {
            // ignore malformed SSE chunk
          }
        };
        es.onerror = () => {
          if (disposed) return;
          setSseLive(false);
          es?.close();
          es = null;
          if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
          const delay = retryMs;
          retryMs = Math.min(12000, retryMs * 2);
          reconnectTimer = window.setTimeout(() => {
            void syncSnapshot();
            connect();
          }, delay);
        };
      } catch {
        setSseLive(false);
      }
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      es?.close();
    };
  }, []);

  useEffect(() => {
    const activeCount = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;
    onJobCountChange?.(activeCount, jobs.length);
  }, [jobs, onJobCountChange]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dispatching) return;
    const cleanTitle = titleInput.trim() || `Chạy ${JOB_KIND_LABELS[kind]} song song`;
    setDispatching(true);
    setTitleInput('');
    try {
      const created = await dispatchWorkerJob(
        {
          title: cleanTitle,
          kind,
          stepLabels: [
            'Lập kế hoạch & kiểm ngữ cảnh (Plan)',
            `Thực thi ${JOB_KIND_LABELS[kind]} (Execute)`,
            'Chốt Checkpoint & kiểm đối chiếu (Rewind)',
          ],
        },
        { baseUrl: bridgeBaseUrl, token: bridgeToken, connected: bridgeConnected },
      );
      setJobs((prev) => [created, ...prev.filter((j) => j.jobId !== created.jobId)]);
      onNotify?.(
        `Đã đẩy tác vụ "${created.title}" (${created.jobId}) xuống Worker Pool [${created.dataOrigin}].`,
      );
    } finally {
      setDispatching(false);
    }
  };

  const handleControl = async (
    job: BridgeWorkerJob,
    action: 'pause' | 'resume' | 'checkpoint' | 'handoff',
  ) => {
    if (busyJobIds[job.jobId]) return;
    setBusyJobIds((prev) => ({ ...prev, [job.jobId]: true }));
    const endpoint =
      action === 'pause' || action === 'resume'
        ? `/api/v2/jobs/${encodeURIComponent(job.jobId)}/pause`
        : action === 'checkpoint'
          ? `/api/v2/jobs/${encodeURIComponent(job.jobId)}/checkpoint`
          : `/api/v2/jobs/${encodeURIComponent(job.jobId)}/handoff`;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          nextWorkerId: `worker_recovery_${job.handoffCount + 2}`,
          reason: 'Chuyển giao Worker dự phòng (Rewind/Resume từ checkpoint)',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { job?: BridgeWorkerJob };
        if (data.job) {
          setJobs((prev) => prev.map((j) => (j.jobId === data.job!.jobId ? data.job! : j)));
          onNotify?.(
            action === 'pause'
              ? `Đã tạm dừng ${job.jobId}.`
              : action === 'resume'
                ? `Đã tiếp tục ${job.jobId}.`
                : action === 'checkpoint'
                  ? `Đã lưu Checkpoint cho ${job.jobId}.`
                  : `Đã chuyển giao ${job.jobId} sang ${data.job.workerId}.`,
          );
          return;
        }
      }
      const localUpdated = applyJobControlTransition(job, action);
      setJobs((prev) => prev.map((j) => (j.jobId === localUpdated.jobId ? localUpdated : j)));
    } catch {
      // fallback to pure local transition
      const localUpdated = applyJobControlTransition(job, action);
      setJobs((prev) => prev.map((j) => (j.jobId === localUpdated.jobId ? localUpdated : j)));
    } finally {
      setBusyJobIds((prev) => {
        const next = { ...prev };
        delete next[job.jobId];
        return next;
      });
    }
  };

  if (!open) return null;

  const isLiveBridge = Boolean(bridgeBaseUrl.trim()) && bridgeConnected === true;

  return (
    <aside
      data-testid="parallel-worker-drawer"
      aria-label="Ngăn tiến trình ngầm Async Worker Pool"
      className="fixed top-0 right-0 bottom-0 z-40 flex w-full max-w-[400px] flex-col border-l border-[var(--border-strong)] bg-[var(--bg-canvas)] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              Parallel Worker Drawer
            </h2>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <span
              data-testid="worker-drawer-origin-badge"
              className={`rounded px-1.5 py-0.5 font-semibold ${
                isLiveBridge
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              {isLiveBridge ? 'LIVE_BRIDGE' : 'BRIDGE_OFFLINE · SANDBOX_MOCK'}
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <Radio className={`h-3 w-3 ${sseLive ? 'text-emerald-400' : 'text-neutral-500'}`} />
              {sseLive ? 'SSE Live' : 'Local Queue'}
            </span>
          </div>
        </div>
        <button
          type="button"
          data-testid="close-worker-drawer-btn"
          onClick={onClose}
          aria-label="Đóng ngăn tiến trình ngầm"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Non-blocking Dispatch Form */}
      <form
        onSubmit={(e) => void handleDispatch(e)}
        className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="worker-job-kind-select"
            className="text-[11px] font-medium text-[var(--text-secondary)]"
          >
            Loại tác vụ nền (không khóa chat chính)
          </label>
          <select
            id="worker-job-kind-select"
            data-testid="worker-drawer-kind-select"
            value={kind}
            onChange={(e) => setKind(e.target.value as BridgeJobKind)}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)] focus:outline-none"
          >
            {Object.entries(JOB_KIND_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            data-testid="worker-drawer-title-input"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="VD: Phân tích repo, chạy MCP tool, sửa Artifact…"
            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <button
            type="submit"
            data-testid="worker-drawer-dispatch-btn"
            disabled={dispatching}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Dispatch</span>
          </button>
        </div>
      </form>

      {/* Concurrent Worker List */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
        {jobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-5 text-center text-xs text-[var(--text-muted)]">
            Chưa có worker chạy ngầm nào. Bấm <strong>Dispatch</strong> để đẩy tác vụ MCP / Code / Artifact song song mà không chặn khung chat chính.
          </div>
        ) : (
          jobs.map((job) => {
            const elapsed = formatElapsedSec(job.createdAt, nowTick);
            return (
              <div
                key={job.jobId}
                data-testid={`worker-card-${job.jobId}`}
                className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[var(--text-primary)]">
                      {job.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                      <span>{job.workerId}</span>
                      <span>·</span>
                      <span>{job.jobId}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="h-2.5 w-2.5" />
                        {elapsed}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      job.status === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : job.status === 'paused'
                          ? 'bg-amber-500/15 text-amber-400'
                          : job.status === 'failed'
                            ? 'bg-red-500/15 text-red-400'
                            : 'bg-sky-500/15 text-sky-400'
                    }`}
                  >
                    {job.status}
                  </span>
                </div>

                {/* Phase Progression: Plan -> Execute -> Rewind */}
                <div className="flex items-center gap-1 font-mono text-[10px]">
                  {(['Plan', 'Execute', 'Rewind'] as const).map((phase) => {
                    const active = job.phase === phase;
                    return (
                      <span
                        key={phase}
                        className={`rounded px-1.5 py-0.5 ${
                          active
                            ? 'bg-[var(--accent-primary)]/20 font-semibold text-[var(--accent-primary)]'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                        }`}
                      >
                        {phase}
                      </span>
                    );
                  })}
                  <span className="ml-auto font-mono text-[10px] text-[var(--text-secondary)]">
                    {job.progressPct}% · {job.checkpointCount} chk
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                  <div
                    className="h-full bg-[var(--accent-primary)] transition-all"
                    style={{ width: `${job.progressPct}%` }}
                  />
                </div>

                {/* Concise Logs */}
                {job.logs.length > 0 && (
                  <div className="max-h-20 space-y-0.5 overflow-y-auto rounded-lg bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
                    {job.logs.slice(-3).map((line, i) => (
                      <div key={i} className="truncate">
                        {line}
                      </div>
                    ))}
                  </div>
                )}

                {/* Controls: Pause/Resume · Save Checkpoint · Rewind/Handoff */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    data-testid={`worker-pause-btn-${job.jobId}`}
                    disabled={Boolean(busyJobIds[job.jobId])}
                    onClick={() =>
                      void handleControl(job, job.status === 'paused' ? 'resume' : 'pause')
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  >
                    {job.status === 'paused' ? (
                      <>
                        <Play className="h-3 w-3 text-emerald-400" />
                        <span>Tiếp tục</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3 w-3 text-amber-400" />
                        <span>Tạm dừng</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid={`worker-checkpoint-btn-${job.jobId}`}
                    disabled={Boolean(busyJobIds[job.jobId])}
                    onClick={() => void handleControl(job, 'checkpoint')}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  >
                    <BookmarkCheck className="h-3 w-3 text-sky-400" />
                    <span>Lưu Checkpoint</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`worker-handoff-btn-${job.jobId}`}
                    disabled={Boolean(busyJobIds[job.jobId])}
                    onClick={() => void handleControl(job, 'handoff')}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  >
                    <GitBranch className="h-3 w-3 text-[var(--accent-primary)]" />
                    <span>Chuyển Worker</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
