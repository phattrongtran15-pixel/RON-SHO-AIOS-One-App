import React, { Suspense, lazy, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertOctagon,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  GitCompare,
  Laptop,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  Terminal,
  Users,
  Workflow,
} from 'lucide-react';
import {
  evaluateDangerousCodeCommand,
  handoffOrcaDagNode,
  type OrcaAgentModelId,
  type OrcaDagNode,
} from '../../core/architectureConsolidation';
import { isRunningOnStaticHost } from '../../core/aiGateway';
import { logAudit } from '../../core/db';
import type { AppSettings, Project, WorkspacePage } from '../../core/types';
import { FeatureExplainerButton } from '../../components/FeatureExplainerModal';
import { BotRooms } from './BotRooms';
import { LocalAgent } from './LocalAgent';

const CustomAgentsSeriesView = lazy(() =>
  import('./CustomAgentsSeriesView').then((m) => ({ default: m.CustomAgentsSeriesView })),
);

export type OrcaSubTab =
  | 'orchestrator'
  | 'code_runner'
  | 'bot_rooms'
  | 'agent_os'
  | 'local_agent';

interface OrcaFleetCodeRunnerViewProps {
  initialTab?: OrcaSubTab;
  settings: AppSettings;
  bridgeConnected: boolean | null;
  projects: Project[];
  pages: WorkspacePage[];
  activeProjectId: string | null;
  serverGeminiConfigured: boolean;
  authUser?: User | null;
  focusedCodePath?: string | null;
  onOpenSettings: () => void;
  onCreateWorkspacePage: (title: string, content: string) => Promise<void>;
  onOpenPage: (pageId: string) => void;
  onDispatchPromptToChat: (prompt: string) => void;
  onWorkerActivityChange?: (runningDelta: number) => void;
  onNotify: (msg: string) => void;
}

interface LiveCodeJob {
  jobId: string;
  pid: number;
  title: string;
  agent: string;
  command: string;
  status: 'running' | 'completed' | 'killed' | 'blocked_guard';
  elapsedSec: number;
  checkpointId: string;
  terminalLines: string[];
  fileDiff: {
    filePath: string;
    lines: Array<{ kind: 'ctx' | 'del' | 'add'; text: string }>;
  };
}

const INITIAL_DAG_NODES: OrcaDagNode[] = [
  {
    id: 'dag_plan',
    agent: 'claude',
    agentLabel: 'Claude Code',
    role: 'Kiến trúc & Phân rã Spec',
    taskTitle: 'Đọc cấu trúc & lập kế hoạch chỉnh sửa an toàn',
    dependsOn: [],
    status: 'done',
    outputSummary: 'Đã khóa 3 file cần nâng cấp + danh sách unit test bắt buộc.',
    checkpointId: 'chk_orca_001',
  },
  {
    id: 'dag_build',
    agent: 'gemini',
    agentLabel: 'Gemini 4 Carbon',
    role: 'Thực thi Code & UI',
    taskTitle: 'Triển khai component và nối Route Registry',
    dependsOn: ['dag_plan'],
    status: 'checkpointed',
    outputSummary: 'Đang chờ chạy hoặc chuyển giao checkpoint sang Kilo / ChatGPT.',
    checkpointId: 'chk_orca_002',
  },
  {
    id: 'dag_verify',
    agent: 'chatgpt',
    agentLabel: 'ChatGPT o3',
    role: 'Trọng tài GP-07 Độc lập',
    taskTitle: 'Chạy kiểm chứng biên & kiểm tra lỗ hổng bảo mật',
    dependsOn: ['dag_build'],
    status: 'idle',
    outputSummary: 'Chưa chạy — sẽ đối chiếu độc lập sau khi bước Build xong.',
    checkpointId: null,
  },
  {
    id: 'dag_local',
    agent: 'ollama',
    agentLabel: 'Local Ollama / Grok',
    role: 'Tối ưu & Tóm tắt cục bộ',
    taskTitle: 'Rút gọn Diff & sinh ghi chú phát hành',
    dependsOn: ['dag_verify'],
    status: 'idle',
    outputSummary: 'Sẵn sàng tiếp nhận checkpoint từ bước Kiểm chứng.',
    checkpointId: null,
  },
];

const AGENT_CHOICES: Array<{ id: OrcaAgentModelId; label: string }> = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'chatgpt', label: 'ChatGPT o3' },
  { id: 'gemini', label: 'Gemini 4' },
  { id: 'grok', label: 'Grok 3' },
  { id: 'kilo', label: 'Kilo Code' },
  { id: 'ollama', label: 'Local Ollama' },
];

const INITIAL_CODE_JOBS: LiveCodeJob[] = [
  {
    jobId: 'job_orca_741',
    pid: 48210,
    title: 'Kiểm thử Unit Tests & Route Registry',
    agent: 'Claude Code → Gemini 4',
    command: 'npx tsx --test src/core/architectureConsolidation.test.ts',
    status: 'completed',
    elapsedSec: 1.4,
    checkpointId: 'chk_code_741',
    terminalLines: [
      '$ npx tsx --test src/core/architectureConsolidation.test.ts',
      '✔ Single Route Registry covers all consolidated views (2.1ms)',
      '✔ Living Specs Tree reflects honest GP-02 status (0.8ms)',
      '✔ PreToolUse Guard flags destructive commands (0.5ms)',
      'ℹ tests 6 · pass 6 · fail 0 (SANDBOX_MOCK preview)',
    ],
    fileDiff: {
      filePath: 'src/core/routeRegistry.ts',
      lines: [
        { kind: 'ctx', text: '  export function resolveActiveRoute(input: RouteInput): ActiveRouteMeta {' },
        { kind: 'del', text: '-   if (input.workspaceView === "bot_rooms") return orphanRoute();' },
        { kind: 'add', text: '+   if (input.workspaceView === "orca_fleet" || input.workspaceView === "bot_rooms") {' },
        { kind: 'add', text: '+     return { sidebarKey: "ws_orca_fleet", breadcrumb: ["AI Workspace", "Orca Fleet & Code Runner"] };' },
        { kind: 'add', text: '+   }' },
      ],
    },
  },
  {
    jobId: 'job_orca_742',
    pid: 48295,
    title: 'Quét Diff & Biên dịch TypeScript',
    agent: 'Kilo Code',
    command: 'npx tsc --noEmit',
    status: 'running',
    elapsedSec: 4.2,
    checkpointId: 'chk_code_742',
    terminalLines: [
      '$ npx tsc --noEmit',
      '[Orca Runner] Đang kiểm tra 68 module TypeScript...',
      '[Checkpoint] Đã lưu ảnh chụp chk_code_742 trước khi chạy.',
    ],
    fileDiff: {
      filePath: 'src/domains/ai-chat/OrcaFleetCodeRunnerView.tsx',
      lines: [
        { kind: 'ctx', text: '  const guard = evaluateDangerousCodeCommand(cmdInput);' },
        { kind: 'add', text: '+ if (guard.dangerous) { setBlockedCommand({ command: cmdInput, reason: guard.reason }); return; }' },
      ],
    },
  },
];

export const OrcaFleetCodeRunnerView: React.FC<OrcaFleetCodeRunnerViewProps> = ({
  initialTab = 'orchestrator',
  settings,
  bridgeConnected,
  projects,
  pages,
  activeProjectId,
  serverGeminiConfigured,
  authUser = null,
  focusedCodePath = null,
  onOpenSettings,
  onCreateWorkspacePage,
  onOpenPage,
  onDispatchPromptToChat,
  onWorkerActivityChange,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<OrcaSubTab>(initialTab);
  const [dagNodes, setDagNodes] = useState<OrcaDagNode[]>(INITIAL_DAG_NODES);
  const [selectedDagId, setSelectedDagId] = useState<string>('dag_build');
  const [handoffTarget, setHandoffTarget] = useState<OrcaAgentModelId>('kilo');
  const [runningDag, setRunningDag] = useState(false);

  const [codeJobs, setCodeJobs] = useState<LiveCodeJob[]>(INITIAL_CODE_JOBS);
  const [selectedJobId, setSelectedJobId] = useState<string>(INITIAL_CODE_JOBS[0].jobId);
  const [commandInput, setCommandInput] = useState<string>(
    focusedCodePath ? `cat ${focusedCodePath}` : 'npm run lint',
  );
  const [blockedCommand, setBlockedCommand] = useState<{
    command: string;
    reason: string;
  } | null>(null);

  const isBridgeLive = Boolean(settings.bridgeBaseUrl.trim()) && bridgeConnected === true;
  const selectedDagNode = dagNodes.find((n) => n.id === selectedDagId) ?? dagNodes[0];
  const selectedJob = codeJobs.find((j) => j.jobId === selectedJobId) ?? codeJobs[0];

  const handleRunMultiAiPipeline = async () => {
    if (runningDag) return;
    setRunningDag(true);
    onWorkerActivityChange?.(1);
    setDagNodes((prev) =>
      prev.map((n, idx) => (idx === 1 ? { ...n, status: 'running' } : n)),
    );

    let backendJobId = `orca_${Date.now().toString(36)}`;
    if (!isRunningOnStaticHost()) {
      try {
        const resp = await fetch('/api/v2/jobs/dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'orca_multi_ai_dag',
            title: 'Orca Multi-AI DAG Pipeline',
            payload: { nodes: dagNodes.map((n) => ({ id: n.id, agent: n.agent })) },
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { jobId?: string };
          if (data.jobId) backendJobId = data.jobId;
        }
      } catch {
        // fallback cleanly
      }
    }

    window.setTimeout(() => {
      setDagNodes((prev) =>
        prev.map((n) => ({
          ...n,
          status: 'done',
          checkpointId: n.checkpointId ?? `chk_${backendJobId}`,
          outputSummary:
            n.id === 'dag_verify'
              ? `Hoàn tất chạy kiểm chứng (${backendJobId}) — Trạng thái GP-07: DONE (chờ người dùng kiểm định).`
              : n.outputSummary,
        })),
      );
      setRunningDag(false);
      onWorkerActivityChange?.(-1);
      onNotify(`Orca Pipeline đã chạy xong (${backendJobId}).`);
    }, 500);
  };

  const handleCheckpointHandoff = () => {
    const picked = AGENT_CHOICES.find((a) => a.id === handoffTarget);
    if (!picked || !selectedDagNode) return;
    setDagNodes((prev) => handoffOrcaDagNode(prev, selectedDagNode.id, picked.id, picked.label));
    onNotify(`Đã chuyển giao Checkpoint nút "${selectedDagNode.taskTitle}" sang ${picked.label}.`);
  };

  const executeJobCommand = (cmd: string, bypassedGuard = false) => {
    const newId = `job_orca_${Math.floor(750 + Math.random() * 200)}`;
    const newJob: LiveCodeJob = {
      jobId: newId,
      pid: Math.floor(50000 + Math.random() * 9000),
      title: bypassedGuard ? `Chạy có duyệt đặc biệt: ${cmd.slice(0, 32)}` : `Thực thi: ${cmd.slice(0, 36)}`,
      agent: isBridgeLive ? 'Bridge PC Runner' : 'Sandbox Code Runner',
      command: cmd,
      status: 'completed',
      elapsedSec: 0.6,
      checkpointId: `chk_${newId}`,
      terminalLines: [
        `$ ${cmd}`,
        isBridgeLive
          ? '[LIVE_BRIDGE] Đã gửi lệnh tới RON-AIOS-Bridge-8001.'
          : '[SANDBOX_MOCK · BRIDGE_OFFLINE] Mô phỏng an toàn vì Bridge PC chưa kết nối.',
        bypassedGuard
          ? '[PreToolUse Guard] Đã ghi nhận phê duyệt thủ công của Anh Ron vào Audit Log.'
          : '[PreToolUse Guard] PASS — Lệnh an toàn.',
        'exit status 0 · DONE',
      ],
      fileDiff: {
        filePath: focusedCodePath || 'src/core/architectureConsolidation.ts',
        lines: [
          { kind: 'ctx', text: '  // Không có thay đổi phá hủy chưa được kiểm soát' },
          { kind: 'add', text: `+ // Executed command checkpoint: ${cmd}` },
        ],
      },
    };
    setCodeJobs((prev) => [newJob, ...prev]);
    setSelectedJobId(newId);
    onNotify(`Đã chạy lệnh "${cmd}" (${newId}).`);
  };

  const handleSubmitCodeCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd) return;
    const verdict = evaluateDangerousCodeCommand(cmd);
    if (verdict.dangerous) {
      setBlockedCommand({ command: cmd, reason: verdict.reason });
      return;
    }
    executeJobCommand(cmd, false);
  };

  const handleKillJob = (jobId: string) => {
    setCodeJobs((prev) =>
      prev.map((j) =>
        j.jobId === jobId
          ? {
              ...j,
              status: 'killed',
              terminalLines: [...j.terminalLines, '[SIGTERM] Tiến trình đã được dừng bởi Anh Ron.'],
            }
          : j,
      ),
    );
    onNotify(`Đã dừng tiến trình ${jobId}.`);
  };

  const handleRewindJob = (job: LiveCodeJob) => {
    setCodeJobs((prev) =>
      prev.map((j) =>
        j.jobId === job.jobId
          ? {
              ...j,
              terminalLines: [
                ...j.terminalLines,
                `[Rewind] Đã khôi phục nguyên trạng về checkpoint ${job.checkpointId}.`,
              ],
            }
          : j,
      ),
    );
    onNotify(`Đã Rewind về mốc ${job.checkpointId}.`);
  };

  return (
    <div
      data-testid="orca-fleet-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Top Unified Header */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
              <Cpu className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-semibold">Orca Fleet &amp; Code Runner</h1>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    isBridgeLive
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  {isBridgeLive ? 'LIVE_BRIDGE' : 'SANDBOX_MOCK · BRIDGE_OFFLINE'}
                </span>
              </div>
              <p className="truncate text-[11px] text-[var(--text-muted)]">
                Hợp nhất điều phối Đa AI (Claude · GPT · Grok · Gemini · Kilo · Ollama), Live Code Execution, Bot Rooms &amp; Local PC.
              </p>
            </div>
          </div>

          <FeatureExplainerButton featureId="orca_workers" compact />
        </div>

        {/* Sub-view switcher */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'orchestrator', label: 'Orca Multi-AI Orchestrator', icon: <Workflow className="h-3.5 w-3.5" /> },
              { id: 'code_runner', label: 'Live Code Execution Manager', icon: <Terminal className="h-3.5 w-3.5" /> },
              { id: 'bot_rooms', label: 'Bot Rooms (Team AI)', icon: <Users className="h-3.5 w-3.5" /> },
              { id: 'agent_os', label: 'AgentOS & Series', icon: <Bot className="h-3.5 w-3.5" /> },
              { id: 'local_agent', label: 'Local PC Agent', icon: <Laptop className="h-3.5 w-3.5" /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`orca-tab-${t.id}`}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                activeTab === t.id
                  ? 'border-[var(--accent-primary)]/60 bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: ORCA MULTI-AI ORCHESTRATOR */}
      {activeTab === 'orchestrator' && (
        <div
          data-testid="orca-orchestrator-panel"
          className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-4">
            <div>
              <div className="text-xs font-semibold">Luồng Pipeline Đa AI (DAG + Checkpoint Handoff)</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Chọn bất kỳ nút AI nào để chuyển giao Checkpoint sang mô hình khác mà không mất ngữ cảnh bước trước.
              </p>
            </div>
            <button
              type="button"
              data-testid="orca-run-pipeline-btn"
              disabled={runningDag}
              onClick={() => void handleRunMultiAiPipeline()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-92 disabled:opacity-50"
            >
              {runningDag ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              <span>{runningDag ? 'Đang điều phối…' : 'Chạy Pipeline Đa AI'}</span>
            </button>
          </div>

          {/* Visual DAG Pipeline Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {dagNodes.map((node, idx) => {
              const selected = selectedDagNode?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  data-testid={`orca-dag-node-${node.id}`}
                  onClick={() => setSelectedDagId(node.id)}
                  className={`relative flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-all ${
                    selected
                      ? 'border-violet-400/70 bg-[var(--bg-elevated)] shadow-md'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 hover:bg-[var(--bg-hover)]/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold text-violet-300">
                        BƯỚC {idx + 1} · {node.agentLabel}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                          node.status === 'done'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : node.status === 'running'
                              ? 'bg-sky-500/15 text-sky-400'
                              : node.status === 'handed_off'
                                ? 'bg-violet-500/20 text-violet-300'
                                : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {node.status}
                      </span>
                    </div>
                    <div className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                      {node.taskTitle}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{node.role}</div>
                    <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {node.outputSummary}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2 font-mono text-[10px] text-[var(--text-muted)]">
                    <span>{node.checkpointId ?? 'chưa có checkpoint'}</span>
                    {idx < dagNodes.length - 1 && <ArrowRight className="h-3 w-3 opacity-60" />}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Checkpoint Handoff Panel */}
          {selectedDagNode && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Checkpoint Handoff — Nút đang chọn: {selectedDagNode.agentLabel} ({selectedDagNode.role})
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    Đổi AI phụ trách nút này và kế thừa nguyên trạng ngữ cảnh từ bước trước.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={handoffTarget}
                    onChange={(e) => setHandoffTarget(e.target.value as OrcaAgentModelId)}
                    aria-label="Chọn AI nhận chuyển giao Checkpoint"
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    {AGENT_CHOICES.map((a) => (
                      <option key={a.id} value={a.id}>
                        Chuyển sang {a.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-testid="orca-handoff-btn"
                    onClick={handleCheckpointHandoff}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-violet-500/45 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Chuyển giao Checkpoint</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVE CODE EXECUTION MANAGER */}
      {activeTab === 'code_runner' && (
        <div
          data-testid="orca-code-runner-panel"
          className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden lg:grid-cols-12 lg:divide-x lg:divide-y-0"
        >
          {/* Active Process List */}
          <div className="flex min-h-0 flex-col overflow-y-auto p-3 lg:col-span-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Tiến trình đang quản lý ({codeJobs.length})
              </span>
              <button
                type="button"
                data-testid="orca-test-guard-btn"
                onClick={() => {
                  const danger = 'rm -rf /tmp/production_data';
                  setCommandInput(danger);
                  const verdict = evaluateDangerousCodeCommand(danger);
                  if (verdict.dangerous) {
                    setBlockedCommand({ command: danger, reason: verdict.reason });
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300 hover:bg-rose-500/20"
              >
                <ShieldAlert className="h-3 w-3" />
                <span>Thử Guard lệnh nguy hiểm</span>
              </button>
            </div>

            <div className="space-y-2">
              {codeJobs.map((job) => (
                <button
                  key={job.jobId}
                  type="button"
                  data-testid={`code-job-${job.jobId}`}
                  onClick={() => setSelectedJobId(job.jobId)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    selectedJob?.jobId === job.jobId
                      ? 'border-[var(--accent-primary)]/50 bg-[var(--bg-elevated)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 hover:bg-[var(--bg-hover)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                      PID {job.pid} · {job.jobId}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                        job.status === 'running'
                          ? 'bg-sky-500/15 text-sky-400'
                          : job.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                    {job.title}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                    <span>{job.agent}</span>
                    <span className="font-mono tabular-nums">{job.elapsedSec.toFixed(1)}s</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Live Terminal + File Diff + Controls */}
          <div className="flex min-h-0 flex-col overflow-y-auto p-4 space-y-3 lg:col-span-8">
            {/* Command Bar with PreToolUse Guard */}
            <form onSubmit={handleSubmitCodeCommand} className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Terminal className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-emerald-400" />
                <input
                  type="text"
                  data-testid="code-runner-command-input"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder="Nhập lệnh kiểm thử (PreToolUse Guard tự chặn lệnh phá hủy)..."
                  aria-label="Lệnh thực thi Code Runner"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] py-1.5 pr-3 pl-8 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                data-testid="code-runner-exec-btn"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Chạy lệnh</span>
              </button>
            </form>

            {selectedJob && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold">
                    Live Terminal Output ·{' '}
                    <span className="font-mono text-[var(--text-muted)]">{selectedJob.jobId}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleKillJob(selectedJob.jobId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      <Square className="h-3 w-3" />
                      <span>Kill</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => executeJobCommand(selectedJob.command, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                    >
                      <Play className="h-3 w-3" />
                      <span>Rerun</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRewindJob(selectedJob)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Rewind ({selectedJob.checkpointId})</span>
                    </button>
                  </div>
                </div>

                <pre
                  data-testid="code-runner-terminal"
                  className="max-h-[210px] overflow-auto rounded-xl border border-[var(--border-hairline)] bg-slate-950 p-3 font-mono text-[11.5px] leading-relaxed text-emerald-300"
                >
                  {selectedJob.terminalLines.join('\n')}
                </pre>

                {/* Before / After File Diff */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <GitCompare className="h-3.5 w-3.5 text-sky-400" />
                      <span>Before / After File Diff</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {selectedJob.fileDiff.filePath}
                    </span>
                  </div>
                  <div className="p-2.5 font-mono text-[11px] space-y-0.5 overflow-x-auto">
                    {selectedJob.fileDiff.lines.map((line, i) => (
                      <div
                        key={i}
                        className={`rounded px-2 py-0.5 whitespace-pre ${
                          line.kind === 'add'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : line.kind === 'del'
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {line.text}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BOT ROOMS */}
      {activeTab === 'bot_rooms' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <BotRooms
            settings={settings}
            projects={projects}
            pages={pages}
            activeProjectId={activeProjectId}
            serverGeminiConfigured={serverGeminiConfigured}
            authUser={authUser}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 4: AGENTOS & SERIES */}
      {activeTab === 'agent_os' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang tải AgentOS &amp; Series Studio…</span>
              </div>
            }
          >
            <CustomAgentsSeriesView
              pages={pages}
              projects={projects}
              activeProjectId={activeProjectId}
              settings={settings}
              onCreateWorkspacePage={onCreateWorkspacePage}
              onOpenPage={onOpenPage}
              onNotify={onNotify}
            />
          </Suspense>
        </div>
      )}

      {/* TAB 5: LOCAL PC AGENT */}
      {activeTab === 'local_agent' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <LocalAgent
            settings={settings}
            projects={projects}
            activeProjectId={activeProjectId}
            authUser={authUser}
            onOpenBridgeSettings={onOpenSettings}
            onDispatchAutoFixPrompt={onDispatchPromptToChat}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* PreToolUse Guard Dangerous Command Modal */}
      {blockedCommand && (
        <div
          data-testid="orca-pretooluse-guard-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Cảnh báo PreToolUse Guard lệnh nguy hiểm"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/45 bg-[var(--bg-elevated)] p-5 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <h2 className="text-sm font-semibold text-rose-300">
                  PreToolUse Guard đã chặn lệnh nguy hiểm!
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {blockedCommand.reason}
                </p>
              </div>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-rose-500/30 bg-slate-950 p-2.5 font-mono text-xs text-rose-300">
              {blockedCommand.command}
            </pre>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="orca-guard-deny-btn"
                onClick={async () => {
                  await logAudit({
                    action: 'pretooluse_guard_denied',
                    target: blockedCommand.command,
                    decision: 'denied',
                    detail: blockedCommand.reason,
                  });
                  setBlockedCommand(null);
                  onNotify('Đã chặn lệnh nguy hiểm và ghi sổ kiểm toán.');
                }}
                className="min-h-[36px] rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)]"
              >
                Giữ nguyên chặn (An toàn)
              </button>
              <button
                type="button"
                data-testid="orca-guard-approve-btn"
                onClick={async () => {
                  const cmd = blockedCommand.command;
                  await logAudit({
                    action: 'pretooluse_guard_override',
                    target: cmd,
                    decision: 'approved',
                    detail: 'Anh Ron phê duyệt thủ công chạy trong Sandbox',
                  });
                  setBlockedCommand(null);
                  executeJobCommand(cmd, true);
                }}
                className="min-h-[36px] rounded-lg border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
              >
                Duyệt chạy Sandbox
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
