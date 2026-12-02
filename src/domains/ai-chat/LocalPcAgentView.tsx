import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  FolderGit2,
  GitCompare,
  History,
  ListChecks,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  executeHttpViaProxy,
  issueServerApprovalReceipt,
  pingBridgeHealth,
} from '../../core/aiGateway';
import { createId, db, logAudit } from '../../core/db';
import {
  captureLocalAgentCheckpoint,
  evaluateLocalCommandPolicy,
  rewindLocalAgentTask,
  type LocalAgentTask,
  type LocalAgentTaskStatus,
  type LocalApprovalPolicy,
  type LocalSandboxMode,
  type PreToolUseEvaluation,
} from '../../core/localPcAgent';
import type { AppSettings, Project } from '../../core/types';
import { computeLineDiff } from '../../core/workspaceV3';

interface LocalPcAgentViewProps {
  settings: AppSettings;
  projects: Project[];
  activeProjectId: string | null;
  onOpenBridgeSettings: () => void;
  onNotify: (msg: string) => void;
}

const SANDBOX_OPTIONS: Array<{ id: LocalSandboxMode; label: string; hint: string }> = [
  { id: 'read_only', label: 'Chỉ đọc (Read-only)', hint: 'Chặn toàn bộ lệnh ghi/sửa tệp' },
  { id: 'workspace_write', label: 'Ghi trong Workspace', hint: 'Ghi an toàn trong thư mục dự án' },
  { id: 'full_access_supervised', label: 'Toàn quyền giám sát', hint: 'Lệnh nguy hiểm luôn hỏi tay + HMAC' },
];

const APPROVAL_OPTIONS: Array<{ id: LocalApprovalPolicy; label: string; hint: string }> = [
  { id: 'ask_every_command', label: 'Hỏi mọi lệnh', hint: 'Phê duyệt tay + HMAC trước mỗi lệnh' },
  { id: 'auto_read_only', label: 'Tự duyệt lệnh đọc', hint: 'Tự chạy lệnh đọc, hỏi tay khi ghi' },
  { id: 'bounded_auto', label: 'Tự động có giới hạn', hint: 'Tự chạy đọc/ghi an toàn (PreToolUse chặn lệnh phá hủy)' },
];

const STATUS_META: Record<LocalAgentTaskStatus, { label: string; tone: string }> = {
  planning: { label: 'Lập kế hoạch', tone: 'text-[var(--text-secondary)]' },
  awaiting_approval: { label: 'Chờ duyệt', tone: 'text-amber-400' },
  running: { label: 'Đang chạy', tone: 'text-[var(--accent-primary)]' },
  completed: { label: 'Hoàn tất', tone: 'text-emerald-400' },
  error: { label: 'Lỗi', tone: 'text-red-400' },
};

export const LocalPcAgentView: React.FC<LocalPcAgentViewProps> = ({
  settings,
  projects,
  activeProjectId,
  onOpenBridgeSettings,
  onNotify,
}) => {
  const tasks =
    useLiveQuery(() => db.local_agent_tasks.orderBy('updatedAt').reverse().toArray(), []) ?? [];

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'plan' | 'terminal' | 'diff' | 'rewind'>('plan');
  const [creatingTask, setCreatingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDir, setNewTaskDir] = useState('C:\\Users\\Ron\\Projects\\RON-SHO-AIOS-One-App');
  const [newTaskProjectId, setNewTaskProjectId] = useState<string>(activeProjectId ?? '');
  const [newStepCmd, setNewStepCmd] = useState('');

  // Honest Bridge PC live connection state
  const [bridgeStatus, setBridgeStatus] = useState<{
    checked: boolean;
    connected: boolean;
    message: string;
    latencyMs?: number;
  }>({
    checked: false,
    connected: false,
    message: settings.bridgeBaseUrl.trim()
      ? 'Chưa kiểm tra kết nối phiên này. Bấm "Kiểm tra sức khỏe" để đo /api/v2/chatbot/health.'
      : 'Chưa cấu hình URL RON-SHO Bridge PC trong Cài đặt.',
  });
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  // Command bar + PreToolUse evaluation
  const [cmdInput, setCmdInput] = useState('');
  const [lastPreToolAlert, setLastPreToolAlert] = useState<PreToolUseEvaluation | null>(null);
  const [pendingCmdApproval, setPendingCmdApproval] = useState<{
    command: string;
    stepId?: string;
    evaluation: PreToolUseEvaluation;
  } | null>(null);
  const [executingCmd, setExecutingCmd] = useState(false);

  const activeTask: LocalAgentTask | null = useMemo(() => {
    if (selectedTaskId) {
      const hit = tasks.find((t) => t.id === selectedTaskId);
      if (hit) return hit;
    }
    return tasks[0] ?? null;
  }, [tasks, selectedTaskId]);

  const handleCheckBridgeHealth = async () => {
    setCheckingBridge(true);
    try {
      const res = await pingBridgeHealth(settings.bridgeBaseUrl, settings.bridgeToken);
      setBridgeStatus({
        checked: true,
        connected: res.connected,
        message: res.message,
        latencyMs: res.latencyMs,
      });
      onNotify(
        res.connected
          ? `Bridge PC đang hoạt động (${res.latencyMs}ms).`
          : `Bridge PC chưa sẵn sàng: ${res.message}`,
      );
    } finally {
      setCheckingBridge(false);
    }
  };

  const handleCreateTask = async () => {
    const title = newTaskTitle.trim();
    if (!title) {
      onNotify('Vui lòng nhập tên tác vụ PC.');
      return;
    }
    const now = Date.now();
    const base: LocalAgentTask = {
      id: createId('local_task'),
      title,
      projectId: newTaskProjectId || null,
      workingDirectory: newTaskDir.trim() || 'C:\\Users\\Ron\\Workspace',
      status: 'planning',
      sandboxMode: 'workspace_write',
      approvalPolicy: 'auto_read_only',
      planSteps: [
        {
          id: createId('pc_step'),
          title: 'Kiểm tra thư mục & nhánh Git',
          command: 'git status',
          status: 'pending',
        },
      ],
      terminalLog: [
        {
          id: createId('term'),
          stream: 'system',
          text: `Khởi tạo thread PC Agent tại ${newTaskDir.trim() || 'workspace'} (chưa chạy lệnh).`,
          timestamp: now,
        },
      ],
      fileDiffs: [],
      checkpoints: [],
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    const withCp = captureLocalAgentCheckpoint(base, 'Mốc khởi tạo ban đầu', now);
    await db.local_agent_tasks.put(withCp);
    setSelectedTaskId(withCp.id);
    setCreatingTask(false);
    setNewTaskTitle('');
    onNotify(`Đã tạo tác vụ PC "${withCp.title}".`);
  };

  const handleDeleteTask = async (task: LocalAgentTask) => {
    await db.local_agent_tasks.delete(task.id);
    if (selectedTaskId === task.id) setSelectedTaskId(null);
    onNotify(`Đã xóa tác vụ "${task.title}".`);
  };

  const handleUpdateKnobs = async (patch: {
    sandboxMode?: LocalSandboxMode;
    approvalPolicy?: LocalApprovalPolicy;
  }) => {
    if (!activeTask) return;
    await db.local_agent_tasks.update(activeTask.id, {
      ...patch,
      updatedAt: Date.now(),
    });
    setLastPreToolAlert(null);
    setPendingCmdApproval(null);
  };

  const handleAddPlanStep = async () => {
    if (!activeTask || !newStepCmd.trim()) return;
    const cmd = newStepCmd.trim();
    const nextSteps = [
      ...activeTask.planSteps,
      {
        id: createId('pc_step'),
        title: `Thực thi: ${cmd}`,
        command: cmd,
        status: 'pending' as const,
      },
    ];
    await db.local_agent_tasks.update(activeTask.id, {
      planSteps: nextSteps,
      updatedAt: Date.now(),
    });
    setNewStepCmd('');
  };

  const executeGuardedCommand = async (params: {
    command: string;
    stepId?: string;
    humanApproved?: boolean;
  }) => {
    if (!activeTask) return;
    const command = params.command.trim();
    if (!command) return;

    const evaluation = evaluateLocalCommandPolicy(
      command,
      activeTask.sandboxMode,
      activeTask.approvalPolicy,
    );

    // 1. PreToolUse HARD BLOCK
    if (evaluation.decision === 'block') {
      setLastPreToolAlert(evaluation);
      setPendingCmdApproval(null);
      const nextLog = [
        ...activeTask.terminalLog,
        {
          id: createId('term'),
          stream: 'guard' as const,
          text: `[PRETOOLUSE BLOCKED] ${command} — ${evaluation.reason}`,
          timestamp: Date.now(),
        },
      ];
      const nextSteps = params.stepId
        ? activeTask.planSteps.map((s) =>
            s.id === params.stepId ? { ...s, status: 'blocked' as const, evaluation } : s,
          )
        : activeTask.planSteps;

      await db.local_agent_tasks.update(activeTask.id, {
        status: 'error',
        planSteps: nextSteps,
        terminalLog: nextLog,
        lastError: evaluation.reason,
        updatedAt: Date.now(),
      });
      await logAudit({
        action: 'local_pc_pretool_block',
        target: command,
        decision: 'denied',
        detail: evaluation.reason,
      });
      onNotify('PreToolUse Guard đã chặn lệnh không an toàn.');
      return;
    }

    // 2. Requires Human Approval + HMAC Receipt
    if (evaluation.decision === 'require_approval' && !params.humanApproved) {
      setLastPreToolAlert(null);
      setPendingCmdApproval({ command, stepId: params.stepId, evaluation });
      const nextSteps = params.stepId
        ? activeTask.planSteps.map((s) =>
            s.id === params.stepId
              ? { ...s, status: 'awaiting_approval' as const, evaluation }
              : s,
          )
        : activeTask.planSteps;
      await db.local_agent_tasks.update(activeTask.id, {
        status: 'awaiting_approval',
        planSteps: nextSteps,
        updatedAt: Date.now(),
      });
      return;
    }

    // 3. Honest Bridge PC Execution (NEVER fake success if Bridge PC is disconnected!)
    setExecutingCmd(true);
    setPendingCmdApproval(null);
    setLastPreToolAlert(null);
    const now = Date.now();
    const withCheckpoint = captureLocalAgentCheckpoint(
      activeTask,
      `Trước khi chạy: ${command.slice(0, 36)}`,
      now,
    );

    const cleanBase = settings.bridgeBaseUrl.trim().replace(/\/+$/, '');
    if (!cleanBase) {
      const honestErr =
        'Chưa cấu hình URL RON-SHO Bridge PC — không thể thực thi lệnh cục bộ (không giả lập kết quả).';
      await db.local_agent_tasks.update(activeTask.id, {
        ...withCheckpoint,
        status: 'error',
        lastError: honestErr,
        terminalLog: [
          ...withCheckpoint.terminalLog,
          { id: createId('term'), stream: 'cmd', text: `$ ${command}`, timestamp: now },
          { id: createId('term'), stream: 'stderr', text: `[BRIDGE OFFLINE] ${honestErr}`, timestamp: now + 1 },
        ],
        updatedAt: now + 1,
      });
      setExecutingCmd(false);
      onNotify('Bridge PC chưa cấu hình — mở Cài đặt để kết nối.');
      return;
    }

    try {
      const targetUrl = `${cleanBase}/api/v2/agent/exec`;
      let receipt: string | undefined;

      // Mint real single-use HMAC receipt on Express server.ts
      const receiptRes = await issueServerApprovalReceipt({
        url: targetUrl,
        method: 'POST',
        targetKind: 'bridge_action',
        allowedBridgeOrigin: cleanBase,
      });
      if (!receiptRes.ok || !receiptRes.receipt) {
        throw new Error(receiptRes.error || 'Không thể cấp biên nhận phê duyệt HMAC từ máy chủ.');
      }
      receipt = receiptRes.receipt;

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (settings.bridgeToken.trim()) {
        headers['X-RON-BRIDGE-TOKEN'] = settings.bridgeToken.trim();
      }

      const proxyRes = await executeHttpViaProxy({
        url: targetUrl,
        method: 'POST',
        headers,
        body: JSON.stringify({
          command,
          cwd: activeTask.workingDirectory,
          sandboxMode: activeTask.sandboxMode,
          approvalPolicy: activeTask.approvalPolicy,
        }),
        targetKind: 'bridge_action',
        allowedBridgeOrigin: cleanBase,
        approvalReceipt: receipt,
      });

      if (!proxyRes.ok) {
        throw new Error(
          proxyRes.error || `Bridge PC trả mã lỗi HTTP ${proxyRes.status} (${proxyRes.statusText}).`,
        );
      }

      const nextSteps = params.stepId
        ? withCheckpoint.planSteps.map((s) =>
            s.id === params.stepId
              ? { ...s, status: 'completed' as const, evaluation, hmacReceiptId: receipt?.slice(0, 12) }
              : s,
          )
        : withCheckpoint.planSteps;

      await db.local_agent_tasks.update(activeTask.id, {
        ...withCheckpoint,
        status: 'completed',
        planSteps: nextSteps,
        lastError: null,
        terminalLog: [
          ...withCheckpoint.terminalLog,
          { id: createId('term'), stream: 'cmd', text: `$ ${command}`, timestamp: now },
          {
            id: createId('term'),
            stream: 'stdout',
            text: proxyRes.body || '(Lệnh hoàn tất trên Bridge PC)',
            timestamp: Date.now(),
          },
        ],
        updatedAt: Date.now(),
      });
      await logAudit({
        action: 'local_pc_command_executed',
        target: command,
        decision: 'executed',
        detail: `Sandbox=${activeTask.sandboxMode} · Policy=${activeTask.approvalPolicy} · HMAC verified`,
      });
      onNotify('Đã thực thi lệnh trên Bridge PC thành công.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối Bridge PC.';
      const nextSteps = params.stepId
        ? withCheckpoint.planSteps.map((s) =>
            s.id === params.stepId ? { ...s, status: 'failed' as const, evaluation } : s,
          )
        : withCheckpoint.planSteps;
      await db.local_agent_tasks.update(activeTask.id, {
        ...withCheckpoint,
        status: 'error',
        planSteps: nextSteps,
        lastError: msg,
        terminalLog: [
          ...withCheckpoint.terminalLog,
          { id: createId('term'), stream: 'cmd', text: `$ ${command}`, timestamp: now },
          { id: createId('term'), stream: 'stderr', text: `[LỖI THỰC THI] ${msg}`, timestamp: Date.now() },
        ],
        updatedAt: Date.now(),
      });
      onNotify(`Bridge PC báo lỗi: ${msg}`);
    } finally {
      setExecutingCmd(false);
    }
  };

  const handleManualCheckpoint = async () => {
    if (!activeTask) return;
    const updated = captureLocalAgentCheckpoint(
      activeTask,
      `Checkpoint thủ công (${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })})`,
    );
    await db.local_agent_tasks.put(updated);
    onNotify('Đã lưu Checkpoint trạng thái tác vụ PC.');
  };

  const handleRewind = async (checkpointId: string) => {
    if (!activeTask) return;
    const rewound = rewindLocalAgentTask(activeTask, checkpointId);
    if (!rewound) return;
    await db.local_agent_tasks.put(rewound);
    setLastPreToolAlert(null);
    setPendingCmdApproval(null);
    onNotify('Đã Rewind tác vụ về Checkpoint đã chọn.');
  };

  return (
    <div
      data-testid="local-pc-agent-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Honest Bridge PC Health Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              bridgeStatus.connected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[12.5px] font-medium">
              <span>RON-SHO Bridge PC</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {settings.bridgeBaseUrl.trim() || 'Chưa cấu hình URL'}
              </span>
            </div>
            <p className="truncate text-[11px] text-[var(--text-muted)]">{bridgeStatus.message}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="local-agent-health-btn"
            disabled={checkingBridge}
            onClick={() => void handleCheckBridgeHealth()}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
          >
            {checkingBridge ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>Kiểm tra sức khỏe</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSetupGuide((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <span>Hướng dẫn kết nối</span>
          </button>
          <button
            type="button"
            onClick={onOpenBridgeSettings}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent-primary)] px-3 text-[12px] font-medium text-white hover:opacity-90"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Cấu hình Bridge</span>
          </button>
        </div>
      </div>

      {showSetupGuide && (
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-3 text-[12px] text-[var(--text-secondary)]">
          <div className="font-semibold text-[var(--text-primary)]">
            Kết nối RON-SHO Bridge PC thật (không mô phỏng):
          </div>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
            <li>
              Khởi động dịch vụ RON-SHO Bridge trên máy tính cục bộ (mặc định lắng nghe{' '}
              <code className="font-mono text-[11px]">http://localhost:8080/api/v2/chatbot/health</code>).
            </li>
            <li>
              Bấm <strong>Cấu hình Bridge</strong> để nhập URL và mã xác thực{' '}
              <code className="font-mono text-[11px]">X-RON-BRIDGE-TOKEN</code>.
            </li>
            <li>
              Bấm <strong>Kiểm tra sức khỏe</strong> để xác thực kết nối thật — mọi lệnh ghi đều đi qua PreToolUse Guard và biên nhận HMAC 1 lần của máy chủ.
            </li>
          </ol>
        </div>
      )}

      {/* Main Split: Left Parallel Threads Rail + Right Command Center */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* Parallel PC Agent Threads Rail */}
        <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] lg:w-[295px] lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-[13.5px] font-semibold">Tác vụ PC song song</h2>
              <p className="truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                {tasks.length} luồng điều khiển theo Dự án
              </p>
            </div>
            <button
              type="button"
              data-testid="create-local-task-btn"
              onClick={() => setCreatingTask((v) => !v)}
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] bg-[var(--accent-primary)] px-2.5 text-[12px] font-medium text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>Tác vụ mới</span>
            </button>
          </div>

          {creatingTask && (
            <div className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
              <input
                type="text"
                data-testid="new-local-task-title"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Tên tác vụ PC (VD: Chạy test & build bản phát hành)..."
                className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12.5px]"
              />
              <input
                type="text"
                value={newTaskDir}
                onChange={(e) => setNewTaskDir(e.target.value)}
                placeholder="Thư mục làm việc trên PC..."
                className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11.5px]"
              />
              <select
                value={newTaskProjectId}
                onChange={(e) => setNewTaskProjectId(e.target.value)}
                className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
              >
                <option value="">Độc lập</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    Dự án: {p.name}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingTask(false)}
                  className="rounded-[7px] px-2.5 py-1 text-[12px] text-[var(--text-muted)]"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  data-testid="confirm-create-local-task-btn"
                  onClick={() => void handleCreateTask()}
                  className="rounded-[7px] bg-[var(--accent-primary)] px-3 py-1 text-[12px] font-medium text-white"
                >
                  Tạo luồng
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {tasks.map((task) => {
              const active = activeTask?.id === task.id;
              const statusInfo = STATUS_META[task.status];
              const projName = projects.find((p) => p.id === task.projectId)?.name;
              return (
                <div
                  key={task.id}
                  data-testid={`local-task-item-${task.id}`}
                  className={`group flex items-start justify-between gap-2 rounded-[9px] px-2.5 py-2.5 transition-colors ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTaskId(task.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                      {task.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                      <span className={`font-medium ${statusInfo.tone}`}>{statusInfo.label}</span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="truncate text-[var(--text-muted)]">
                        {projName ?? 'Độc lập'}
                      </span>
                    </div>
                    <div className="mt-1 truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                      {task.workingDirectory}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteTask(task)}
                    aria-label={`Xóa tác vụ ${task.title}`}
                    className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-red-400 group-hover:flex"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Command Center */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {!activeTask ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-[var(--text-muted)]">
              <Terminal className="h-8 w-8" />
              <p className="mt-3 text-[13.5px]">Chọn hoặc tạo một tác vụ PC để bắt đầu.</p>
            </div>
          ) : (
            <>
              {/* Task Header + 2 Independent Safety Knobs (Antigravity 2.0 / Codex) */}
              <div className="space-y-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-[15px] font-semibold">{activeTask.title}</h3>
                      <span className={`text-[11.5px] font-medium ${STATUS_META[activeTask.status].tone}`}>
                        · {STATUS_META[activeTask.status].label}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                      <FolderGit2 className="h-3 w-3 shrink-0" />
                      <span className="truncate">{activeTask.workingDirectory}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleManualCheckpoint()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>Lưu Checkpoint</span>
                  </button>
                </div>

                {/* 2 Independent Safety Knobs */}
                <div
                  data-testid="local-agent-safety-knobs"
                  className="grid grid-cols-1 gap-3 xl:grid-cols-2"
                >
                  {/* Knob 1: Sandbox Mode */}
                  <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <Shield className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                      <span>Núm 1 · Phạm vi Sandbox</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {SANDBOX_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`sandbox-knob-${opt.id}`}
                          title={opt.hint}
                          onClick={() => void handleUpdateKnobs({ sandboxMode: opt.id })}
                          className={`rounded-[7px] px-2 py-1.5 text-center text-[11.5px] font-medium transition-colors ${
                            activeTask.sandboxMode === opt.id
                              ? 'bg-[var(--accent-primary)] text-white'
                              : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Knob 2: Approval Policy */}
                  <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Núm 2 · Chính sách phê duyệt (PreToolUse + HMAC)</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {APPROVAL_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`approval-knob-${opt.id}`}
                          title={opt.hint}
                          onClick={() => void handleUpdateKnobs({ approvalPolicy: opt.id })}
                          className={`rounded-[7px] px-2 py-1.5 text-center text-[11.5px] font-medium transition-colors ${
                            activeTask.approvalPolicy === opt.id
                              ? 'bg-[var(--accent-primary)] text-white'
                              : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 4 Command Center Tabs */}
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {(
                    [
                      { id: 'plan', label: 'Kế hoạch (Plan)', icon: <ListChecks className="h-3.5 w-3.5" /> },
                      {
                        id: 'terminal',
                        label: `Terminal / Nhật ký (${activeTask.terminalLog.length})`,
                        icon: <Terminal className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'diff',
                        label: `Thay đổi tệp (${activeTask.fileDiffs.length})`,
                        icon: <GitCompare className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'rewind',
                        label: `Rewind (${activeTask.checkpoints.length})`,
                        icon: <RotateCcw className="h-3.5 w-3.5" />,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`local-agent-tab-${tab.id}`}
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors ${
                        activeTab === tab.id
                          ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* PreToolUse Block Banner / Human Approval Card */}
              {lastPreToolAlert && (
                <div
                  data-testid="local-agent-pretool-alert"
                  className="mx-5 mt-3 flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-[12px] text-red-400"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      PreToolUse Guard đã chặn lệnh trước khi thực thi
                    </div>
                    <div className="mt-0.5 font-mono text-[11.5px]">{lastPreToolAlert.command}</div>
                    <div className="mt-1 text-[11.5px] opacity-90">{lastPreToolAlert.reason}</div>
                  </div>
                </div>
              )}

              {pendingCmdApproval && (
                <div
                  data-testid="local-agent-approval-card"
                  className="mx-5 mt-3 space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-[12px]"
                >
                  <div className="flex items-center gap-2 font-semibold text-amber-400">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Yêu cầu phê duyệt tay + Biên nhận HMAC</span>
                  </div>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--code-bg)] px-3 py-1.5 font-mono text-[12px]">
                    $ {pendingCmdApproval.command}
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)]">
                    {pendingCmdApproval.evaluation.reason}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={executingCmd}
                      onClick={() =>
                        void executeGuardedCommand({
                          command: pendingCmdApproval.command,
                          stepId: pendingCmdApproval.stepId,
                          humanApproved: true,
                        })
                      }
                      className="rounded-[8px] bg-[var(--accent-primary)] px-3 py-1.5 text-[12px] font-medium text-white"
                    >
                      Phê duyệt &amp; Chạy qua Bridge PC
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingCmdApproval(null)}
                      className="rounded-[8px] border border-[var(--border-hairline)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]"
                    >
                      Từ chối
                    </button>
                  </div>
                </div>
              )}

              {/* Tab Body */}
              <div className="flex-1 overflow-y-auto p-5">
                {activeTab === 'plan' && (
                  <div className="mx-auto max-w-3xl space-y-3">
                    {activeTask.planSteps.map((step, idx) => {
                      const previewEval = evaluateLocalCommandPolicy(
                        step.command,
                        activeTask.sandboxMode,
                        activeTask.approvalPolicy,
                      );
                      return (
                        <div
                          key={step.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-[13px] font-medium">
                              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                0{idx + 1}.
                              </span>
                              <span>{step.title}</span>
                              {step.status === 'completed' && (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                              )}
                            </div>
                            <div className="mt-1 font-mono text-[11.5px] text-[var(--text-secondary)]">
                              $ {step.command}
                            </div>
                            <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                              {previewEval.decision === 'block'
                                ? 'Bị chặn bởi Sandbox / PreToolUse'
                                : previewEval.decision === 'require_approval'
                                  ? 'Cần phê duyệt tay + HMAC'
                                  : 'Đủ điều kiện tự duyệt'}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={executingCmd}
                            onClick={() =>
                              void executeGuardedCommand({
                                command: step.command,
                                stepId: step.id,
                              })
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)] disabled:opacity-40"
                          >
                            <Play className="h-3 w-3" />
                            <span>Chạy bước</span>
                          </button>
                        </div>
                      );
                    })}

                    <div className="flex gap-2 pt-2">
                      <input
                        type="text"
                        value={newStepCmd}
                        onChange={(e) => setNewStepCmd(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddPlanStep();
                          }
                        }}
                        placeholder="Thêm lệnh vào kế hoạch (VD: npm run build)..."
                        className="min-w-0 flex-1 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-[12px]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddPlanStep()}
                        className="rounded-[9px] border border-[var(--border-hairline)] px-3.5 py-2 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                      >
                        + Thêm bước
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'terminal' && (
                  <div className="mx-auto flex max-w-3xl flex-col gap-3">
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)] p-3.5 font-mono text-[12px] leading-relaxed">
                      {activeTask.terminalLog.map((line) => (
                        <div
                          key={line.id}
                          className={`whitespace-pre-wrap break-words py-0.5 ${
                            line.stream === 'guard' || line.stream === 'stderr'
                              ? 'text-red-400'
                              : line.stream === 'cmd'
                                ? 'font-semibold text-[var(--accent-primary)]'
                                : line.stream === 'system'
                                  ? 'text-[var(--text-muted)]'
                                  : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {line.text}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === 'diff' && (
                  <div className="mx-auto max-w-3xl space-y-4">
                    {activeTask.fileDiffs.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-8 text-center text-[12.5px] text-[var(--text-muted)]">
                        Chưa có thay đổi tệp nào được ghi nhận trên luồng này.
                      </div>
                    ) : (
                      activeTask.fileDiffs.map((fd) => {
                        const diff = computeLineDiff(fd.beforeContent, fd.afterContent);
                        return (
                          <div
                            key={fd.path}
                            className="overflow-hidden rounded-xl border border-[var(--border-hairline)]"
                          >
                            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 font-mono text-[12px]">
                              <span>{fd.path}</span>
                              <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                                +{diff.addedCount} / -{diff.removedCount}
                              </span>
                            </div>
                            <div className="bg-[var(--code-bg)] font-mono text-[12px]">
                              {diff.entries.map((entry, idx) => (
                                <div
                                  key={idx}
                                  className={`flex gap-3 px-3 py-0.5 whitespace-pre-wrap break-all ${
                                    entry.type === 'added'
                                      ? 'bg-emerald-500/12 text-emerald-400'
                                      : entry.type === 'removed'
                                        ? 'bg-red-500/12 text-red-400'
                                        : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  <span className="w-4 shrink-0 select-none opacity-65">
                                    {entry.type === 'added'
                                      ? '+'
                                      : entry.type === 'removed'
                                        ? '-'
                                        : ' '}
                                  </span>
                                  <span className="flex-1">{entry.text || ' '}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {activeTab === 'rewind' && (
                  <div className="mx-auto max-w-3xl space-y-2.5">
                    {activeTask.checkpoints.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-8 text-center text-[12.5px] text-[var(--text-muted)]">
                        Chưa có Checkpoint nào.
                      </div>
                    ) : (
                      activeTask.checkpoints.map((cp) => (
                        <div
                          key={cp.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 px-4 py-3"
                        >
                          <div>
                            <div className="text-[13px] font-medium">{cp.label}</div>
                            <div className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                              {new Date(cp.createdAt).toLocaleString('vi-VN')} ·{' '}
                              {cp.planSteps.length} bước · {cp.fileDiffs.length} tệp diff
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid="local-agent-rewind-btn"
                            onClick={() => void handleRewind(cp.id)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Rewind về mốc này</span>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Guarded Command Input Bar (Always accessible at bottom) */}
              <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-5 py-3">
                <div className="mx-auto flex max-w-3xl gap-2">
                  <input
                    type="text"
                    data-testid="local-agent-cmd-input"
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const toRun = cmdInput.trim();
                        if (toRun) {
                          setCmdInput('');
                          void executeGuardedCommand({ command: toRun });
                        }
                      }
                    }}
                    placeholder="Nhập lệnh kiểm tra qua PreToolUse Guard & Bridge PC (VD: git status hoặc thử rm -rf /)..."
                    className="min-w-0 flex-1 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-[12.5px] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    data-testid="local-agent-cmd-submit"
                    disabled={executingCmd || !cmdInput.trim()}
                    onClick={() => {
                      const toRun = cmdInput.trim();
                      if (toRun) {
                        setCmdInput('');
                        void executeGuardedCommand({ command: toRun });
                      }
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--accent-primary)] px-3.5 text-[12px] font-medium text-white disabled:opacity-40"
                  >
                    {executingCmd ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Terminal className="h-3.5 w-3.5" />
                    )}
                    <span>Chạy lệnh</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
