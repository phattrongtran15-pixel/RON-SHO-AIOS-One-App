import React, { useState } from 'react';
import {
  BookmarkCheck,
  Cpu,
  FileCode2,
  GitBranch,
  Layers,
  Pause,
  Play,
  Radio,
} from 'lucide-react';
import type { ArtifactItem } from '../../core/types';
import type { BridgeWorkerJob } from '../../types/bridgeContract';

interface LiveParallelStudioPanelProps {
  sseConnected: boolean;
  bridgeConnected: boolean | null;
  workerJobs: BridgeWorkerJob[];
  liveArtifact: ArtifactItem | null;
  allArtifacts: ArtifactItem[];
  onSelectArtifact: (artifactId: string) => void;
  jobTitleInput: string;
  onJobTitleInputChange: (val: string) => void;
  onDispatchJob: (e: React.FormEvent) => void;
  onControlJob: (job: BridgeWorkerJob, action: 'pause' | 'resume' | 'checkpoint' | 'handoff') => void;
}

export const LiveParallelStudioPanel: React.FC<LiveParallelStudioPanelProps> = ({
  sseConnected,
  bridgeConnected,
  workerJobs,
  liveArtifact,
  allArtifacts,
  onSelectArtifact,
  jobTitleInput,
  onJobTitleInputChange,
  onDispatchJob,
  onControlJob,
}) => {
  const [rightTab, setRightTab] = useState<'canvas' | 'workers'>('canvas');

  const currentVersionObj =
    liveArtifact?.versions.find((v) => v.version === liveArtifact.currentVersion) ??
    liveArtifact?.versions[liveArtifact.versions.length - 1] ??
    null;

  const runningCount = workerJobs.filter(
    (j) => j.status === 'running' || j.status === 'queued',
  ).length;

  return (
    <aside
      data-testid="live-parallel-worker-panel"
      className="flex h-[340px] shrink-0 flex-col border-t border-white/10 bg-[#151515] lg:h-full lg:w-[48%] lg:max-w-[620px] lg:border-t-0 lg:border-l"
    >
      {/* Split Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-xs">
        <div className="inline-flex rounded-lg border border-white/10 bg-black/40 p-0.5">
          <button
            type="button"
            data-testid="live-studio-tab-canvas"
            onClick={() => setRightTab('canvas')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              rightTab === 'canvas'
                ? 'bg-white/15 text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>Live Artifact Canvas</span>
          </button>
          <button
            type="button"
            data-testid="live-studio-tab-workers"
            onClick={() => setRightTab('workers')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              rightTab === 'workers'
                ? 'bg-white/15 text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 text-sky-400" />
            <span>Workers ({workerJobs.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span
            className={`rounded px-1.5 py-0.5 font-semibold ${
              bridgeConnected === true
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {bridgeConnected === true ? 'LIVE_BRIDGE' : 'SANDBOX_MOCK'}
          </span>
          <span className="inline-flex items-center gap-1 text-neutral-400">
            <Radio className={`h-3 w-3 ${sseConnected ? 'text-emerald-400' : 'text-neutral-500'}`} />
            {sseConnected ? 'SSE Live' : 'Queue'}
          </span>
        </div>
      </div>

      {/* Non-blocking Voice/Parallel Dispatch Bar */}
      <form
        onSubmit={onDispatchJob}
        className="flex items-center gap-2 border-b border-white/10 bg-black/25 px-3.5 py-2.5"
      >
        <input
          type="text"
          data-testid="live-worker-job-input"
          value={jobTitleInput}
          onChange={(e) => onJobTitleInputChange(e.target.value)}
          placeholder="Đẩy lệnh sửa Dashboard, viết báo cáo, sửa code song song…"
          className="h-8 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-2.5 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400/60 focus:outline-none"
        />
        <button
          type="submit"
          data-testid="live-worker-dispatch-btn"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[11px] font-medium text-white hover:bg-emerald-500"
        >
          <Play className="h-3 w-3" />
          <span>Chạy song song</span>
        </button>
      </form>

      {/* Live Worker Progress Ribbon (always visible even while viewing Live Artifact Canvas) */}
      {workerJobs.length > 0 && (
        <div
          data-testid="live-worker-ribbon"
          className="flex items-center gap-2 overflow-x-auto border-b border-white/10 bg-white/[0.02] px-3.5 py-1.5 font-mono text-[10.5px]"
        >
          <span className="shrink-0 text-neutral-400">
            Đang chạy: <strong className="text-emerald-400">{runningCount}</strong>/{workerJobs.length}
          </span>
          {workerJobs.slice(0, 3).map((j) => (
            <button
              key={j.jobId}
              type="button"
              onClick={() => setRightTab('workers')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/10 bg-black/40 px-2 py-0.5 text-neutral-200 hover:bg-white/10"
            >
              <span className="max-w-[120px] truncate">{j.title}</span>
              <span className="text-emerald-400">{j.phase} {j.progressPct}%</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Right Pane Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3.5 text-xs">
        {rightTab === 'canvas' ? (
          <div data-testid="live-artifact-canvas-pane" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Layers className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <select
                  aria-label="Chọn Artifact hiển thị trực tiếp"
                  data-testid="live-artifact-selector"
                  value={liveArtifact?.id ?? ''}
                  onChange={(e) => onSelectArtifact(e.target.value)}
                  className="max-w-[230px] truncate rounded-md border border-white/15 bg-black/50 px-2 py-1 text-xs font-medium text-white focus:outline-none"
                >
                  {allArtifacts.length === 0 && <option value="">Chưa có Artifact nào</option>}
                  {allArtifacts.map((art) => (
                    <option key={art.id} value={art.id} className="bg-[#181818] text-white">
                      {art.title} (v{art.currentVersion})
                    </option>
                  ))}
                </select>
              </div>
              {liveArtifact && (
                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                  <span
                    data-testid="live-artifact-version-badge"
                    className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300"
                  >
                    v{liveArtifact.currentVersion}
                  </span>
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                    {liveArtifact.verificationState ?? 'UNKNOWN'}
                  </span>
                </div>
              )}
            </div>

            {liveArtifact && currentVersionObj ? (
              <div className="overflow-hidden rounded-xl border border-white/10 bg-black/50">
                <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 font-mono text-[10px] text-neutral-400">
                  <span>{liveArtifact.title}</span>
                  <span>{currentVersionObj.note || 'Bản nháp tự cập nhật song song'}</span>
                </div>
                <pre
                  data-testid="live-artifact-preview-content"
                  className="max-h-[380px] overflow-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-neutral-200"
                >
                  {currentVersionObj.content}
                </pre>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 p-5 text-center text-neutral-400">
                Nói hoặc nhập lệnh tạo/sửa sản phẩm (VD: <em>"Chỉnh Dashboard KPI"</em>) — hệ thống sẽ đẩy sang Async Worker Pool và cập nhật bản nháp Artifact trực tiếp tại đây mà không ngắt thoại.
              </div>
            )}
          </div>
        ) : (
          <div data-testid="live-workers-list-pane" className="space-y-2.5">
            {workerJobs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/15 p-4 text-neutral-400">
                Chưa có tác vụ nền nào trong phiên thoại này.
              </p>
            ) : (
              workerJobs.map((job) => (
                <div
                  key={job.jobId}
                  data-testid={`live-worker-job-${job.jobId}`}
                  className="space-y-2 rounded-xl border border-white/10 bg-black/40 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-white">{job.title}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-neutral-400">
                        {job.workerId} · {job.jobId} · {job.phase} · {job.progressPct}%
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-neutral-200">
                      {job.status}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-emerald-400 transition-all"
                      style={{ width: `${job.progressPct}%` }}
                    />
                  </div>
                  <div className="space-y-1 text-[11px] text-neutral-300">
                    {job.steps.map((st) => (
                      <div key={st.stepId} className="flex items-center justify-between gap-2">
                        <span className="truncate">{st.label}</span>
                        <span className="shrink-0 font-mono text-[10px] text-neutral-400">
                          {st.status === 'done'
                            ? `DONE${st.checkpointHash ? ` · ${st.checkpointHash.slice(0, 6)}` : ''}`
                            : st.status.toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onControlJob(job, job.status === 'paused' ? 'resume' : 'pause')
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-neutral-200 hover:bg-white/15"
                    >
                      {job.status === 'paused' ? (
                        <Play className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Pause className="h-3 w-3 text-amber-400" />
                      )}
                      <span>{job.status === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onControlJob(job, 'checkpoint')}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-neutral-200 hover:bg-white/15"
                    >
                      <BookmarkCheck className="h-3 w-3 text-sky-400" />
                      <span>Checkpoint</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`live-worker-handoff-${job.jobId}`}
                      onClick={() => onControlJob(job, 'handoff')}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-neutral-200 hover:bg-white/15"
                    >
                      <GitBranch className="h-3 w-3" />
                      <span>Handoff</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
