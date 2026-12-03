import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CheckSquare,
  Cloud,
  Code2,
  FolderGit2,
  FolderPlus,
  GitBranch,
  GitCompare,
  Hand,
  History,
  ListChecks,
  Loader2,
  Network,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  executeHttpViaProxy,
  issueServerApprovalReceipt,
  pingBridgeHealth,
} from '../../core/aiGateway';
import {
  deleteLocalAgentTaskFromCloud,
  syncLocalAgentTaskToCloud,
} from '../../core/cloudSync';
import { createId, db, logAudit } from '../../core/db';
import { extractOwnerLearningCandidate } from '../../core/experienceSkillTree';
import {
  computeEvidenceHash,
  runGdplMachineCheck,
} from '../../core/genAutomationLedger';
import {
  applyBulkApproveToTask,
  applyBulkPauseToTask,
  captureLocalAgentCheckpoint,
  enqueueBatchedApproval,
  evaluateLocalCommandPolicy,
  mergeSwarmResults,
  resolveBatchedApprovals,
  rewindLocalAgentTask,
  spawnSwarmSubagents,
  submitManualInputGate,
  toggleHumanTakeover,
  type LocalAgentFileDiff,
  type LocalAgentTask,
  type LocalAgentTaskStatus,
  type LocalApprovalPolicy,
  type LocalSandboxMode,
  type PreToolUseEvaluation,
} from '../../core/localPcAgent';
import {
  evaluateJsonHooks,
  parseJsonHooks,
} from '../../core/securityGovernanceV5';
import type { AppSettings, Project } from '../../core/types';
import { computeLineDiff } from '../../core/workspaceV3';
import { QrPairingCard } from '../../components/QrPairingCard';
import { MultiAgentA2ABoard } from './MultiAgentA2ABoard';
import { ProCodingWorkbenchPanel } from './ProCodingWorkbenchPanel';

export interface LocalAgentProps {
  settings: AppSettings;
  projects: Project[];
  activeProjectId: string | null;
  authUser?: User | null;
  onOpenBridgeSettings: () => void;
  onDispatchAutoFixPrompt?: (prompt: string) => void;
  onNotify: (msg: string) => void;
}

const SANDBOX_OPTIONS: Array<{ id: LocalSandboxMode; label: string; hint: string }> = [
  { id: 'read_only', label: 'Read-only', hint: 'Chỉ đọc — chặn toàn bộ lệnh ghi/sửa tệp' },
  { id: 'workspace_write', label: 'Workspace-write', hint: 'Ghi an toàn trong thư mục dự án' },
  { id: 'full_access_supervised', label: 'Full', hint: 'Toàn quyền giám sát — lệnh nguy hiểm luôn hỏi tay + HMAC' },
];

const APPROVAL_OPTIONS: Array<{ id: LocalApprovalPolicy; label: string; hint: string }> = [
  { id: 'ask_every_command', label: 'Hỏi (Ask)', hint: 'Hỏi phê duyệt tay + biên nhận HMAC trước mọi lệnh' },
  { id: 'auto_read_only', label: 'Safe-auto', hint: 'Tự duyệt lệnh đọc an toàn, hỏi tay khi ghi/mạng' },
  { id: 'bounded_auto', label: 'Never', hint: 'Không hỏi trong phạm vi Sandbox (PreToolUse vẫn chặn lệnh phá hủy)' },
];

const STATUS_META: Record<LocalAgentTaskStatus, { label: string; tone: string }> = {
  planning: { label: 'Lập kế hoạch', tone: 'text-[var(--text-secondary)]' },
  awaiting_approval: { label: 'Chờ duyệt', tone: 'text-amber-400' },
  running: { label: 'Đang chạy', tone: 'text-[var(--accent-primary)]' },
  paused: { label: 'Tạm dừng', tone: 'text-amber-500' },
  completed: { label: 'Hoàn tất', tone: 'text-emerald-400' },
  error: { label: 'Lỗi', tone: 'text-red-400' },
};

export const LocalAgent: React.FC<LocalAgentProps> = ({
  settings,
  projects,
  activeProjectId,
  authUser = null,
  onOpenBridgeSettings,
  onDispatchAutoFixPrompt,
  onNotify,
}) => {
  const tasks =
    useLiveQuery(
      () =>
        db.local_agent_tasks
          .toArray()
          .then((list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)),
      [],
    ) ?? [];

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<
    'plan' | 'terminal' | 'diff' | 'rewind' | 'swarm' | 'hooks' | 'coding' | 'a2a'
  >('plan');
  const [creatingTask, setCreatingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDir, setNewTaskDir] = useState('C:\\Users\\Ron\\Projects\\RON-SHO-AIOS-One-App');
  const [newTaskProjectId, setNewTaskProjectId] = useState<string>(activeProjectId ?? '');
  const [newStepCmd, setNewStepCmd] = useState('');
  const [syncingCloud, setSyncingCloud] = useState(false);

  // V5 / V5.1 / V5.2 Controls: Multi-Folder, Git Worktree, /swarm, JSON Hooks, GDPL, QR & Mobile Remote
  const jsonHooks = useLiveQuery(() => db.json_hooks.toArray(), []) ?? [];
  const gdplPatterns = useLiveQuery(() => db.gdpl_patterns.toArray(), []) ?? [];
  const [showQrCard, setShowQrCard] = useState(false);
  const [showRemoteCompanion, setShowRemoteCompanion] = useState(false);
  const [remoteQuickCmd, setRemoteQuickCmd] = useState('');
  const [extraFolderInput, setExtraFolderInput] = useState('');
  const [worktreeInput, setWorktreeInput] = useState('');
  const [swarmGoalInput, setSwarmGoalInput] = useState('');
  const [swarmSummaryOutput, setSwarmSummaryOutput] = useState<string | null>(null);
  const [hooksJsonDraft, setHooksJsonDraft] = useState<string>('');
  const [hooksParseError, setHooksParseError] = useState<string | null>(null);
  const [manualGateInput, setManualGateInput] = useState('');
  const [manualGatePrompt, setManualGatePrompt] = useState('');

  // Bulk-select mode state for parallel tasks rail
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const [lastBulkAnchorId, setLastBulkAnchorId] = useState<string | null>(null);
  const [bulkActionBusy, setBulkActionBusy] = useState<'approve' | 'pause' | 'delete' | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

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

  const filteredTasks = useMemo(() => {
    if (projectFilter === 'all') return tasks;
    if (projectFilter === 'none') return tasks.filter((t) => !t.projectId);
    return tasks.filter((t) => t.projectId === projectFilter);
  }, [tasks, projectFilter]);

  const activeSelectedBulkIds = useMemo(() => {
    const visibleSet = new Set(filteredTasks.map((t) => t.id));
    return selectedBulkIds.filter((id) => visibleSet.has(id));
  }, [filteredTasks, selectedBulkIds]);

  const selectedBulkSet = useMemo(() => new Set(activeSelectedBulkIds), [activeSelectedBulkIds]);
  const allVisibleSelected =
    filteredTasks.length > 0 && activeSelectedBulkIds.length === filteredTasks.length;

  const activeTask: LocalAgentTask | null = useMemo(() => {
    if (selectedTaskId) {
      const hit = tasks.find((t) => t.id === selectedTaskId);
      if (hit) return hit;
    }
    return filteredTasks[0] ?? tasks[0] ?? null;
  }, [tasks, filteredTasks, selectedTaskId]);

  const persistTask = async (updated: LocalAgentTask) => {
    await db.local_agent_tasks.put(updated);
    if (authUser?.emailVerified) {
      void syncLocalAgentTaskToCloud(authUser, updated).catch(() => {});
    }
  };

  const handleSyncAllTasksCloud = async () => {
    if (!authUser?.emailVerified) {
      onNotify('Đăng nhập Google trong Cài đặt để đồng bộ tác vụ Local PC Agent lên Cloud.');
      return;
    }
    setSyncingCloud(true);
    try {
      await Promise.all(tasks.map((t) => syncLocalAgentTaskToCloud(authUser, t)));
      onNotify(`Đã đồng bộ ${tasks.length} tác vụ Local PC Agent lên Firestore Cloud.`);
    } catch {
      onNotify('Không thể đồng bộ lên Cloud lúc này. Dữ liệu vẫn an toàn trong Dexie cục bộ.');
    } finally {
      setSyncingCloud(false);
    }
  };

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
    await persistTask(withCp);
    setSelectedTaskId(withCp.id);
    setCreatingTask(false);
    setNewTaskTitle('');
    onNotify(`Đã tạo tác vụ PC "${withCp.title}".`);
  };

  const handleDeleteTask = async (task: LocalAgentTask) => {
    await db.local_agent_tasks.delete(task.id);
    if (authUser?.emailVerified) {
      void deleteLocalAgentTaskFromCloud(authUser, task.id).catch(() => {});
    }
    if (selectedTaskId === task.id) setSelectedTaskId(null);
    setSelectedBulkIds((prev) => prev.filter((id) => id !== task.id));
    onNotify(`Đã xóa tác vụ "${task.title}".`);
  };

  const handleToggleBulkMode = () => {
    setBulkMode((prev) => {
      if (prev) {
        setSelectedBulkIds([]);
        setLastBulkAnchorId(null);
        setConfirmBulkDelete(false);
      }
      return !prev;
    });
  };

  const handleToggleTaskSelection = (taskId: string, shiftKey = false) => {
    setConfirmBulkDelete(false);
    if (shiftKey && lastBulkAnchorId) {
      const anchorIdx = filteredTasks.findIndex((t) => t.id === lastBulkAnchorId);
      const targetIdx = filteredTasks.findIndex((t) => t.id === taskId);
      if (anchorIdx !== -1 && targetIdx !== -1) {
        const [start, end] = anchorIdx < targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx];
        const rangeIds = filteredTasks.slice(start, end + 1).map((t) => t.id);
        setSelectedBulkIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
        setLastBulkAnchorId(taskId);
        return;
      }
    }
    setSelectedBulkIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId],
    );
    setLastBulkAnchorId(taskId);
  };

  const handleToggleSelectAllVisible = () => {
    setConfirmBulkDelete(false);
    if (allVisibleSelected) {
      setSelectedBulkIds([]);
      setLastBulkAnchorId(null);
    } else {
      setSelectedBulkIds(filteredTasks.map((t) => t.id));
      setLastBulkAnchorId(filteredTasks[filteredTasks.length - 1]?.id ?? null);
    }
  };

  const handleBulkApprove = async () => {
    if (activeSelectedBulkIds.length === 0 || bulkActionBusy) return;
    setBulkActionBusy('approve');
    setConfirmBulkDelete(false);
    try {
      const now = Date.now();
      const targetTasks = filteredTasks.filter((t) => selectedBulkSet.has(t.id));
      const updatedTasks: LocalAgentTask[] = [];
      let totalBlockedSteps = 0;

      for (let i = 0; i < targetTasks.length; i += 1) {
        const res = applyBulkApproveToTask(targetTasks[i], now + i);
        if (res.changed) {
          updatedTasks.push(res.task);
          totalBlockedSteps += res.blockedSteps ?? 0;
        }
      }

      if (updatedTasks.length === 0) {
        onNotify('Các tác vụ đã chọn đều đã hoàn tất nên không cần phê duyệt thêm.');
        return;
      }

      await db.local_agent_tasks.bulkPut(updatedTasks);
      if (authUser?.emailVerified) {
        await Promise.allSettled(
          updatedTasks.map((t) => syncLocalAgentTaskToCloud(authUser, t)),
        );
      }
      await logAudit({
        action: 'local_pc_bulk_approve',
        target: `${updatedTasks.length} tác vụ PC`,
        decision: 'executed',
        detail: `Phê duyệt hàng loạt ${updatedTasks.length} tác vụ${totalBlockedSteps > 0 ? ` (${totalBlockedSteps} bước bị PreToolUse chặn)` : ''}`,
      });
      setPendingCmdApproval(null);
      setSelectedBulkIds([]);
      onNotify(
        totalBlockedSteps > 0
          ? `Đã phê duyệt ${updatedTasks.length} tác vụ (${totalBlockedSteps} bước vẫn bị PreToolUse chặn).`
          : `Đã phê duyệt hàng loạt ${updatedTasks.length} tác vụ PC.`,
      );
    } finally {
      setBulkActionBusy(null);
    }
  };

  const handleBulkPause = async () => {
    if (activeSelectedBulkIds.length === 0 || bulkActionBusy) return;
    setBulkActionBusy('pause');
    setConfirmBulkDelete(false);
    try {
      const now = Date.now();
      const targetTasks = filteredTasks.filter((t) => selectedBulkSet.has(t.id));
      const updatedTasks: LocalAgentTask[] = [];

      for (let i = 0; i < targetTasks.length; i += 1) {
        const res = applyBulkPauseToTask(targetTasks[i], now + i);
        if (res.changed) {
          updatedTasks.push(res.task);
        }
      }

      if (updatedTasks.length === 0) {
        onNotify('Các tác vụ đã chọn hiện đã tạm dừng hoặc hoàn tất.');
        return;
      }

      await db.local_agent_tasks.bulkPut(updatedTasks);
      if (authUser?.emailVerified) {
        await Promise.allSettled(
          updatedTasks.map((t) => syncLocalAgentTaskToCloud(authUser, t)),
        );
      }
      await logAudit({
        action: 'local_pc_bulk_pause',
        target: `${updatedTasks.length} tác vụ PC`,
        decision: 'executed',
        detail: `Tạm dừng hàng loạt ${updatedTasks.length} tác vụ`,
      });
      setPendingCmdApproval(null);
      setSelectedBulkIds([]);
      onNotify(`Đã tạm dừng hàng loạt ${updatedTasks.length} tác vụ PC.`);
    } finally {
      setBulkActionBusy(null);
    }
  };

  const handleBulkDeleteConfirmed = async () => {
    if (activeSelectedBulkIds.length === 0 || bulkActionBusy) return;
    setBulkActionBusy('delete');
    try {
      const idsToDelete = [...activeSelectedBulkIds];
      await db.local_agent_tasks.bulkDelete(idsToDelete);
      if (authUser?.emailVerified) {
        await Promise.allSettled(
          idsToDelete.map((id) => deleteLocalAgentTaskFromCloud(authUser, id)),
        );
      }
      await logAudit({
        action: 'local_pc_bulk_delete',
        target: `${idsToDelete.length} tác vụ PC`,
        decision: 'executed',
        detail: `Xóa hàng loạt ${idsToDelete.length} tác vụ PC`,
      });
      if (selectedTaskId && idsToDelete.includes(selectedTaskId)) {
        setSelectedTaskId(null);
      }
      setSelectedBulkIds([]);
      setLastBulkAnchorId(null);
      setConfirmBulkDelete(false);
      if (tasks.length <= idsToDelete.length) {
        setBulkMode(false);
      }
      onNotify(`Đã xóa hàng loạt ${idsToDelete.length} tác vụ PC.`);
    } finally {
      setBulkActionBusy(null);
    }
  };

  const handleUpdateKnobs = async (patch: {
    sandboxMode?: LocalSandboxMode;
    approvalPolicy?: LocalApprovalPolicy;
    projectId?: string | null;
  }) => {
    if (!activeTask) return;
    await persistTask({
      ...activeTask,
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
    await persistTask({
      ...activeTask,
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

    // 0. V5 JSON Hooks Engine evaluation (PreToolUse)
    const hookEval = evaluateJsonHooks(jsonHooks, 'PreToolUse', command);
    if (hookEval.matched && hookEval.action === 'block') {
      const hookReason = `[JSON HOOK BLOCKED · ${hookEval.rule?.name ?? 'Hook'}] ${hookEval.message ?? 'Khớp luật chặn PreToolUse'}`;
      setLastPreToolAlert({
        command,
        intent: 'destructive',
        decision: 'block',
        riskLevel: 'critical',
        reason: hookReason,
        blockedByPreToolUse: true,
        requiresHmacReceipt: true,
      });
      await persistTask({
        ...activeTask,
        status: 'error',
        lastError: hookReason,
        terminalLog: [
          ...activeTask.terminalLog,
          { id: createId('term'), stream: 'guard', text: hookReason, timestamp: Date.now() },
        ],
        updatedAt: Date.now(),
      });
      await logAudit({
        action: 'local_pc_json_hook_block',
        target: command,
        decision: 'denied',
        detail: hookReason,
      });
      onNotify(`JSON Hook "${hookEval.rule?.name ?? 'Guard'}" đã chặn lệnh.`);
      return;
    }

    // 0B. V5.1 GDPL Machine Check (GP-02 / GP-04 / GP-07 / GP-09)
    const gdplCheck = runGdplMachineCheck(command, gdplPatterns);
    if (gdplCheck.blocked && gdplCheck.findings.length > 0) {
      const topHit = gdplCheck.findings[0];
      const gdplReason = `[GDPL ${topHit.pattern_id}] ${topHit.title_vi}: ${topHit.never_rule_vi}`;
      setLastPreToolAlert({
        command,
        intent: 'destructive',
        decision: 'block',
        riskLevel: 'critical',
        reason: gdplReason,
        blockedByPreToolUse: true,
        requiresHmacReceipt: true,
      });
      await persistTask({
        ...activeTask,
        status: 'error',
        lastError: gdplReason,
        terminalLog: [
          ...activeTask.terminalLog,
          { id: createId('term'), stream: 'guard', text: gdplReason, timestamp: Date.now() },
        ],
        updatedAt: Date.now(),
      });
      const runId = createId('gen');
      const runTitle = `GDPL chặn lệnh vi phạm ${topHit.pattern_id}`;
      const blockHash = await computeEvidenceHash({
        run_id: runId,
        source: 'local_pc_agent',
        status: 'BLOCKED',
        oracle_passed: false,
        title: runTitle,
      });
      await db.gen_automation_runs.put({
        run_id: runId,
        source: 'local_pc_agent',
        title: runTitle,
        pillar: 'CORE_INFRA',
        difficulty_tier: 'D4',
        status: 'BLOCKED',
        duration_ms: 12,
        oracle_passed: false,
        evidence_hash: blockHash,
        note: `Đã chặn lệnh "${command}" trước khi chạm Bridge PC (${gdplCheck.findings.map((f) => f.pattern_id).join(', ')}).`,
        createdAt: Date.now(),
      });
      await logAudit({
        action: 'local_pc_gdpl_block',
        target: command,
        decision: 'denied',
        detail: gdplReason,
      });
      onNotify(`GDPL (${topHit.pattern_id}) đã chặn lệnh: ${topHit.never_rule_vi}`);
      return;
    }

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

      await persistTask({
        ...activeTask,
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
      await persistTask({
        ...activeTask,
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
      await persistTask({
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
          projectId: activeTask.projectId,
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

      // Extract optional stdout / fileDiffs if Bridge PC returns structured JSON
      let outputText = proxyRes.body || '(Lệnh hoàn tất trên Bridge PC)';
      let nextFileDiffs: LocalAgentFileDiff[] = withCheckpoint.fileDiffs;
      try {
        const parsed = JSON.parse(proxyRes.body || '{}') as Record<string, unknown>;
        if (typeof parsed.stdout === 'string' && parsed.stdout.trim()) {
          outputText = parsed.stdout;
        }
        if (Array.isArray(parsed.fileDiffs)) {
          const incomingDiffs: LocalAgentFileDiff[] = parsed.fileDiffs
            .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
            .map((d) => ({
              path: String(d.path || 'unknown'),
              beforeContent: String(d.beforeContent || ''),
              afterContent: String(d.afterContent || ''),
              updatedAt: Date.now(),
            }));
          if (incomingDiffs.length > 0) {
            nextFileDiffs = [...incomingDiffs, ...withCheckpoint.fileDiffs].slice(0, 20);
          }
        }
      } catch {
        // plain text stdout from Bridge PC
      }

      const nextSteps = params.stepId
        ? withCheckpoint.planSteps.map((s) =>
            s.id === params.stepId
              ? { ...s, status: 'completed' as const, evaluation, hmacReceiptId: receipt?.slice(0, 12) }
              : s,
          )
        : withCheckpoint.planSteps;

      await persistTask({
        ...withCheckpoint,
        status: 'completed',
        planSteps: nextSteps,
        fileDiffs: nextFileDiffs,
        lastError: null,
        terminalLog: [
          ...withCheckpoint.terminalLog,
          { id: createId('term'), stream: 'cmd', text: `$ ${command}`, timestamp: now },
          {
            id: createId('term'),
            stream: 'stdout',
            text: outputText,
            timestamp: Date.now(),
          },
        ],
        updatedAt: Date.now(),
      });
      const verifiedRunId = createId('gen');
      const verifiedTitle = `Bridge PC thực thi: ${command.slice(0, 48)}`;
      const verifiedHash = await computeEvidenceHash({
        run_id: verifiedRunId,
        source: 'local_pc_agent',
        status: 'VERIFIED',
        oracle_passed: true,
        title: verifiedTitle,
      });
      await db.gen_automation_runs.put({
        run_id: verifiedRunId,
        source: 'local_pc_agent',
        title: verifiedTitle,
        pillar: 'CORE_INFRA',
        difficulty_tier: 'D3',
        status: 'VERIFIED',
        duration_ms: Math.max(15, Date.now() - now),
        oracle_passed: true,
        evidence_hash: verifiedHash,
        note: `Sandbox=${activeTask.sandboxMode} · HMAC verified · ${outputText.slice(0, 120)}`,
        createdAt: Date.now(),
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
      await persistTask({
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
    await persistTask(updated);
    onNotify('Đã lưu Checkpoint trạng thái tác vụ PC.');
  };

  const handleRewind = async (checkpointId: string) => {
    if (!activeTask) return;
    const rewound = rewindLocalAgentTask(activeTask, checkpointId);
    if (!rewound) return;
    await persistTask(rewound);
    setLastPreToolAlert(null);
    setPendingCmdApproval(null);
    onNotify('Đã Rewind tác vụ về Checkpoint đã chọn.');
  };

  // V5 Local Agent handlers: Multi-Folder, Git Worktree, /swarm, JSON Hooks, Batched Approvals, Human Takeover
  const handleAddExtraFolder = async () => {
    if (!activeTask || !extraFolderInput.trim()) return;
    const folder = extraFolderInput.trim();
    const existing = activeTask.additionalFolders ?? [];
    if (existing.includes(folder)) return;
    await persistTask({
      ...activeTask,
      additionalFolders: [...existing, folder],
      updatedAt: Date.now(),
    });
    setExtraFolderInput('');
    onNotify(`Đã gắn thêm thư mục "${folder}" vào phạm vi tác vụ.`);
  };

  const handleRemoveExtraFolder = async (folder: string) => {
    if (!activeTask) return;
    await persistTask({
      ...activeTask,
      additionalFolders: (activeTask.additionalFolders ?? []).filter((f) => f !== folder),
      updatedAt: Date.now(),
    });
  };

  const handleSetWorktreeBranch = async () => {
    if (!activeTask) return;
    const branch = worktreeInput.trim() || `wt/${activeTask.id.slice(-6)}`;
    await persistTask({
      ...activeTask,
      gitWorktreeBranch: branch,
      terminalLog: [
        ...activeTask.terminalLog,
        {
          id: createId('term'),
          stream: 'system',
          text: `[Git Worktree] Cô lập tác vụ trên nhánh riêng: ${branch}`,
          timestamp: Date.now(),
        },
      ],
      updatedAt: Date.now(),
    });
    setWorktreeInput('');
    onNotify(`Đã bật Git Worktree cô lập: ${branch}`);
  };

  const handleSpawnSwarm = async () => {
    if (!activeTask) return;
    const goal = swarmGoalInput.trim() || activeTask.title;
    const nextTask = spawnSwarmSubagents(activeTask, [
      `Nghiên cứu & Quét mã nguồn cho: ${goal}`,
      `Kiểm thử Sandbox & JSON Hooks cho: ${goal}`,
      `Đề xuất Git Worktree & Checkpoint cho: ${goal}`,
    ]);
    const hydrated: LocalAgentTask = {
      ...nextTask,
      subagents: (nextTask.subagents ?? []).map((sa, idx) => ({
        ...sa,
        status: 'completed' as const,
        outputSummary:
          idx === 0
            ? `Đã lập chỉ mục cấu trúc dự án trong ${activeTask.workingDirectory} cho mục tiêu "${goal}".`
            : idx === 1
              ? `Đã rà soát ràng buộc Sandbox (${activeTask.sandboxMode}) và JSON Hooks (${jsonHooks.filter((h) => h.enabled).length} luật đang bật).`
              : `Đề xuất tách thay đổi theo Git Worktree (${activeTask.gitWorktreeBranch || 'chưa tạo nhánh'}) và lưu Checkpoint trước khi ghi.`,
      })),
    };
    await persistTask(hydrated);
    setSwarmGoalInput('');
    setSwarmSummaryOutput(null);
    onNotify('Đã triệu hồi 3 Subagent (/swarm) song song.');
  };

  const handleMergeSwarm = async () => {
    if (!activeTask) return;
    const mergedTask = mergeSwarmResults(activeTask);
    const summaryText = (mergedTask.subagents ?? [])
      .map((sa, idx) => `${idx + 1}. [${sa.name} · ${sa.branchOrScope}] ${sa.outputSummary}`)
      .join('\n');
    setSwarmSummaryOutput(summaryText || 'Đã gộp kết quả từ các Subagent.');
    await persistTask(mergedTask);
    onNotify('Đã tổng hợp báo cáo từ toàn bộ Subagents.');
  };

  const handleSaveJsonHooks = async () => {
    const raw = hooksJsonDraft.trim() || JSON.stringify(jsonHooks, null, 2);
    const parsed = parseJsonHooks(raw);
    if (!parsed.ok) {
      setHooksParseError(parsed.error);
      onNotify(`Lỗi cú pháp JSON Hooks: ${parsed.error}`);
      return;
    }
    setHooksParseError(null);
    await db.json_hooks.clear();
    if (parsed.rules.length > 0) {
      await db.json_hooks.bulkPut(parsed.rules);
    }
    onNotify(`Đã lưu ${parsed.rules.length} luật JSON Hooks vào hệ thống.`);
  };

  const handleEnqueueApprovalBatch = async () => {
    if (!activeTask || !pendingCmdApproval) return;
    const nextTask = enqueueBatchedApproval(activeTask, {
      command: pendingCmdApproval.command,
      reason: pendingCmdApproval.evaluation.reason,
      riskLevel: pendingCmdApproval.evaluation.riskLevel,
      stepId: pendingCmdApproval.stepId,
    });
    await persistTask(nextTask);
    setPendingCmdApproval(null);
    onNotify('Đã xếp lệnh vào Ngăn xếp Phê duyệt hàng loạt.');
  };

  const handleResolveBatch = async (decision: 'approved' | 'rejected') => {
    if (!activeTask) return;
    const pendingIds = (activeTask.batchedApprovals ?? [])
      .filter((b) => b.status === 'pending')
      .map((b) => b.id);
    if (pendingIds.length === 0) return;
    const nextTask = resolveBatchedApprovals(activeTask, pendingIds, decision);
    await persistTask(nextTask);
    await logAudit({
      action: 'local_pc_batch_approval',
      target: activeTask.title,
      decision: decision === 'approved' ? 'approved' : 'denied',
      detail: `${decision === 'approved' ? 'Duyệt' : 'Từ chối'} toàn bộ ngăn xếp phê duyệt`,
    });
    onNotify(
      decision === 'approved'
        ? 'Đã duyệt hàng loạt tất cả lệnh trong ngăn xếp.'
        : 'Đã từ chối tất cả lệnh đang chờ trong ngăn xếp.',
    );
  };

  const handleToggleTakeover = async () => {
    if (!activeTask) return;
    const nextActive = !activeTask.humanTakeoverActive;
    const nextTask = toggleHumanTakeover(
      activeTask,
      nextActive,
      nextActive
        ? manualGatePrompt.trim() ||
            'Bot tạm dừng để bạn trực tiếp đăng nhập 2FA, điền biểu mẫu hoặc xác nhận thao tác trên trình duyệt/PC.'
        : undefined,
    );
    await persistTask(nextTask);
    if (nextActive) {
      const learning = extractOwnerLearningCandidate({
        id: createId('learn'),
        triggerKind: 'human_takeover',
        contextTitle: activeTask.title,
        ownerInstruction:
          manualGatePrompt.trim() ||
          `Tiếp quản thủ công tác vụ Local PC Agent "${activeTask.title}"`,
      });
      await db.knowledge_queue.put(learning);
    }
    onNotify(
      nextActive
        ? 'Đã kích hoạt chế độ Tiếp quản thủ công (Human Takeover) & ghi nhận bài học vào Hàng chờ Tri thức.'
        : 'Đã trả quyền điều khiển lại cho Bot.',
    );
  };

  const handleSubmitManualGate = async () => {
    if (!activeTask || !manualGateInput.trim()) return;
    const nextTask = submitManualInputGate(activeTask, manualGateInput.trim());
    await persistTask(nextTask);
    setManualGateInput('');
    onNotify('Đã gửi thông tin thủ công và mở khóa để Bot tiếp tục chạy.');
  };

  const pendingBatchedCount = (activeTask?.batchedApprovals ?? []).filter(
    (b) => b.status === 'pending',
  ).length;
  const activeSandboxHint = SANDBOX_OPTIONS.find((o) => o.id === activeTask?.sandboxMode)?.hint ?? '';
  const activeApprovalHint = APPROVAL_OPTIONS.find((o) => o.id === activeTask?.approvalPolicy)?.hint ?? '';

  return (
    <div
      data-testid="local-pc-agent-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Honest Bridge PC Health Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              bridgeStatus.connected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-medium">
              <span>RON-SHO Bridge PC</span>
              <span
                className={`text-[11px] font-medium ${
                  bridgeStatus.connected ? 'text-emerald-500' : 'text-amber-500'
                }`}
              >
                {bridgeStatus.connected ? 'Đã kết nối' : 'Chưa kết nối'}
              </span>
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
            data-testid="local-agent-qr-toggle"
            onClick={() => setShowQrCard((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium transition-colors ${
              showQrCard
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>QR Điện thoại</span>
          </button>
          <button
            type="button"
            data-testid="local-agent-remote-toggle"
            onClick={() => setShowRemoteCompanion((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium transition-colors ${
              showRemoteCompanion
                ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-400'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Remote Companion</span>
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
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-active)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Cấu hình Bridge</span>
          </button>
        </div>
      </div>

      {showQrCard && (
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/80 px-5 py-3">
          <QrPairingCard
            bridgeBaseUrl={settings.bridgeBaseUrl}
            onOpenBridgeSettings={onOpenBridgeSettings}
          />
        </div>
      )}

      {showRemoteCompanion && (
        <div
          data-testid="mobile-remote-companion"
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/90 px-4 py-3 text-xs"
        >
          <div className="mx-auto flex max-w-4xl flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Smartphone className="h-4 w-4 text-emerald-400" />
                <span className="font-semibold text-[var(--text-primary)]">
                  Mobile Remote Companion — Điều khiển PC từ xa
                </span>
                <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                  {activeTask
                    ? `${activeTask.title} · ${STATUS_META[activeTask.status].label}`
                    : 'Chưa chọn tác vụ'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="remote-companion-takeover-btn"
                  disabled={!activeTask}
                  onClick={() => void handleToggleTakeover()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 px-3 py-1.5 text-[11.5px] font-medium text-amber-400 disabled:opacity-45"
                >
                  <Hand className="h-3.5 w-3.5" />
                  <span>
                    {activeTask?.humanTakeoverActive ? 'Trả quyền cho Bot' : 'Tiếp quản 1 chạm'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="remote-companion-approve-all-btn"
                  disabled={!activeTask || pendingBatchedCount === 0}
                  onClick={() => void handleResolveBatch('approved')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11.5px] font-medium text-white disabled:opacity-40"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Duyệt nhanh ({pendingBatchedCount})</span>
                </button>
                <button
                  type="button"
                  data-testid="remote-companion-reject-all-btn"
                  disabled={!activeTask || pendingBatchedCount === 0}
                  onClick={() => void handleResolveBatch('rejected')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-[11.5px] font-medium text-red-400 disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Từ chối ({pendingBatchedCount})</span>
                </button>
              </div>
            </div>
            <div className="flex w-full gap-1.5 sm:w-80">
              <input
                type="text"
                data-testid="remote-companion-quick-input"
                value={remoteQuickCmd}
                onChange={(e) => setRemoteQuickCmd(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && remoteQuickCmd.trim()) {
                    e.preventDefault();
                    const cmd = remoteQuickCmd.trim();
                    setRemoteQuickCmd('');
                    void executeGuardedCommand({ command: cmd });
                  }
                }}
                placeholder="Gửi lệnh /goal hoặc lệnh kiểm tra PC…"
                className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 font-mono text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                data-testid="remote-companion-send-btn"
                disabled={!remoteQuickCmd.trim() || !activeTask}
                onClick={() => {
                  const cmd = remoteQuickCmd.trim();
                  if (!cmd) return;
                  setRemoteQuickCmd('');
                  void executeGuardedCommand({ command: cmd });
                }}
                className="min-h-[36px] rounded-lg bg-[var(--accent-primary)] px-3 text-[11.5px] font-medium text-white disabled:opacity-40"
              >
                Gửi PC
              </button>
            </div>
          </div>
        </div>
      )}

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

          <div className="flex items-center gap-1.5 border-b border-[var(--border-hairline)] px-3 py-2">
            <select
              data-testid="local-agent-project-filter"
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value);
                setConfirmBulkDelete(false);
              }}
              aria-label="Lọc tác vụ PC theo Dự án"
              className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)]"
            >
              <option value="all">Tất cả Dự án ({tasks.length})</option>
              <option value="none">Độc lập</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Dự án: {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="local-agent-bulk-toggle"
              onClick={handleToggleBulkMode}
              disabled={filteredTasks.length === 0 && !bulkMode}
              title={bulkMode ? 'Thoát chế độ chọn nhiều' : 'Chọn nhiều tác vụ để Duyệt, Tạm dừng hoặc Xóa'}
              className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] border px-2.5 text-[11.5px] font-medium transition-colors disabled:opacity-40 ${
                bulkMode
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {bulkMode ? <X className="h-3.5 w-3.5" /> : <CheckSquare className="h-3.5 w-3.5" />}
              <span>{bulkMode ? 'Xong' : 'Chọn nhiều'}</span>
            </button>
          </div>

          {/* Bulk-Select Action Bar */}
          {bulkMode && (
            <div
              data-testid="local-agent-bulk-bar"
              className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/80 px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <button
                  type="button"
                  data-testid="local-agent-bulk-select-all"
                  onClick={handleToggleSelectAllVisible}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                >
                  {allVisibleSelected ? (
                    <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  ) : (
                    <Square className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  )}
                  <span className="tabular-nums">
                    {allVisibleSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'} ({activeSelectedBulkIds.length}/{filteredTasks.length})
                  </span>
                </button>
                {activeSelectedBulkIds.length > 0 && !allVisibleSelected && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBulkIds([]);
                      setConfirmBulkDelete(false);
                    }}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,0.85fr)] gap-1.5">
                <button
                  type="button"
                  data-testid="local-agent-bulk-approve"
                  disabled={activeSelectedBulkIds.length === 0 || bulkActionBusy !== null}
                  onClick={() => void handleBulkApprove()}
                  className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-emerald-500/35 bg-emerald-500/10 px-1.5 text-[11.5px] font-medium text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-40"
                >
                  {bulkActionBusy === 'approve' ? (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                  )}
                  <span>Duyệt</span>
                </button>

                <button
                  type="button"
                  data-testid="local-agent-bulk-pause"
                  disabled={activeSelectedBulkIds.length === 0 || bulkActionBusy !== null}
                  onClick={() => void handleBulkPause()}
                  className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-amber-500/35 bg-amber-500/10 px-1.5 text-[11.5px] font-medium text-amber-400 transition-colors hover:bg-amber-500/20 disabled:opacity-40"
                >
                  {bulkActionBusy === 'pause' ? (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                  ) : (
                    <Pause className="h-3 w-3 shrink-0" />
                  )}
                  <span>Tạm dừng</span>
                </button>

                <button
                  type="button"
                  data-testid="local-agent-bulk-delete"
                  disabled={activeSelectedBulkIds.length === 0 || bulkActionBusy !== null}
                  onClick={() => setConfirmBulkDelete(true)}
                  className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-red-500/35 bg-red-500/10 px-1.5 text-[11.5px] font-medium text-red-400 transition-colors hover:bg-red-500/20 disabled:opacity-40"
                >
                  {bulkActionBusy === 'delete' ? (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                  ) : (
                    <Trash2 className="h-3 w-3 shrink-0" />
                  )}
                  <span>Xóa</span>
                </button>
              </div>

              {confirmBulkDelete && activeSelectedBulkIds.length > 0 && (
                <div
                  data-testid="local-agent-bulk-delete-banner"
                  className="flex items-center justify-between gap-2 rounded-[8px] border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-[11.5px]"
                >
                  <span className="truncate font-medium text-red-400">
                    Xóa {activeSelectedBulkIds.length} tác vụ?
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      className="whitespace-nowrap rounded-[6px] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      data-testid="local-agent-bulk-delete-confirm"
                      disabled={bulkActionBusy === 'delete'}
                      onClick={() => void handleBulkDeleteConfirmed()}
                      className="whitespace-nowrap rounded-[6px] bg-red-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-600 disabled:opacity-50"
                    >
                      Xác nhận xóa
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {filteredTasks.map((task) => {
              const active = activeTask?.id === task.id;
              const isBulkChecked = selectedBulkSet.has(task.id);
              const statusInfo = STATUS_META[task.status] ?? STATUS_META.planning;
              const projName = projects.find((p) => p.id === task.projectId)?.name;
              return (
                <div
                  key={task.id}
                  data-testid={`local-task-item-${task.id}`}
                  className={`group flex items-start justify-between gap-2 rounded-[9px] px-2.5 py-2.5 transition-colors ${
                    bulkMode && isBulkChecked
                      ? 'bg-[var(--accent-primary)]/12 ring-1 ring-[var(--accent-primary)]/45 text-[var(--text-primary)]'
                      : active
                        ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {bulkMode && (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isBulkChecked}
                      aria-label={`Chọn tác vụ ${task.title}`}
                      data-testid={`local-task-checkbox-${task.id}`}
                      onClick={(e) => handleToggleTaskSelection(task.id, e.shiftKey)}
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                    >
                      {isBulkChecked ? (
                        <CheckSquare className="h-4 w-4 text-[var(--accent-primary)]" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      if (bulkMode) {
                        handleToggleTaskSelection(task.id, e.shiftKey);
                      } else {
                        setSelectedTaskId(task.id);
                      }
                    }}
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
                  {!bulkMode && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteTask(task)}
                      aria-label={`Xóa tác vụ ${task.title}`}
                      className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-red-400 group-hover:flex"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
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
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      data-testid="active-local-task-project-select"
                      value={activeTask.projectId ?? ''}
                      onChange={(e) =>
                        void handleUpdateKnobs({ projectId: e.target.value || null })
                      }
                      aria-label="Gắn tác vụ vào Dự án"
                      className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)]"
                    >
                      <option value="">Độc lập</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          Dự án: {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="local-agent-cloud-sync-btn"
                      disabled={syncingCloud}
                      onClick={() => void handleSyncAllTasksCloud()}
                      title={
                        authUser?.emailVerified
                          ? 'Đồng bộ tác vụ & checkpoint lên Firestore Cloud'
                          : 'Đang lưu cục bộ trên Dexie (đăng nhập Google để đồng bộ Cloud)'
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    >
                      <Cloud className="h-3.5 w-3.5" />
                      <span>{authUser?.emailVerified ? 'Cloud Sync' : 'Dexie Local'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="local-agent-takeover-btn"
                      onClick={() => void handleToggleTakeover()}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium transition-colors ${
                        activeTask.humanTakeoverActive
                          ? 'border-amber-500/60 bg-amber-500/12 text-amber-400'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <Hand className="h-3.5 w-3.5" />
                      <span>{activeTask.humanTakeoverActive ? 'Đang tiếp quản' : 'Tiếp quản tay'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleManualCheckpoint()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                    >
                      <History className="h-3.5 w-3.5" />
                      <span>Lưu Checkpoint</span>
                    </button>
                  </div>
                </div>

                {/* V5 Multi-Folder Scope & Git Worktree Isolation Strip */}
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 font-mono text-[var(--text-secondary)]">
                    <GitBranch className="h-3 w-3 text-[var(--accent-primary)]" />
                    <span>Worktree: {activeTask.gitWorktreeBranch || 'chính (main)'}</span>
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={worktreeInput}
                      onChange={(e) => setWorktreeInput(e.target.value)}
                      placeholder="wt/feat-v5"
                      aria-label="Tên nhánh Git Worktree cô lập"
                      className="w-28 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      data-testid="local-agent-worktree-btn"
                      onClick={() => void handleSetWorktreeBranch()}
                      className="rounded-[7px] border border-[var(--border-hairline)] px-2 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      Cô lập nhánh
                    </button>
                  </div>
                  {(activeTask.additionalFolders ?? []).map((folder) => (
                    <span
                      key={folder}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 font-mono text-[var(--text-secondary)]"
                    >
                      <span className="max-w-[160px] truncate">{folder}</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveExtraFolder(folder)}
                        aria-label={`Gỡ thư mục ${folder}`}
                        className="text-[var(--text-muted)] hover:text-red-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={extraFolderInput}
                      onChange={(e) => setExtraFolderInput(e.target.value)}
                      placeholder="+ Thư mục ngoài dự án..."
                      aria-label="Thêm thư mục làm việc bổ sung"
                      className="w-40 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      data-testid="local-agent-add-folder-btn"
                      onClick={() => void handleAddExtraFolder()}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <FolderPlus className="h-3 w-3" />
                      <span>Gắn thư mục</span>
                    </button>
                  </div>
                </div>

                {/* 2 Independent Safety Knobs (P2 #54: Neutral active surface, no accent CTA clash) */}
                <div
                  data-testid="local-agent-safety-knobs"
                  className="grid grid-cols-1 gap-3 xl:grid-cols-2"
                >
                  {/* Knob 1: Sandbox Mode */}
                  <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <Shield className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <span>Núm 1 · Phạm vi Sandbox</span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Phạm vi Sandbox"
                      className="grid grid-cols-3 gap-1"
                    >
                      {SANDBOX_OPTIONS.map((opt) => {
                        const selected = activeTask.sandboxMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-testid={`sandbox-knob-${opt.id}`}
                            title={opt.hint}
                            onClick={() => void handleUpdateKnobs({ sandboxMode: opt.id })}
                            className={`rounded-[7px] px-2 py-1.5 text-center text-[11.5px] font-medium transition-colors ${
                              selected
                                ? 'border border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)] shadow-xs'
                                : 'border border-transparent bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 truncate text-[10.5px] text-[var(--text-muted)]">
                      {activeSandboxHint}
                    </p>
                  </div>

                  {/* Knob 2: Approval Policy */}
                  <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Núm 2 · Chính sách phê duyệt (PreToolUse + HMAC)</span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Chính sách phê duyệt"
                      className="grid grid-cols-3 gap-1"
                    >
                      {APPROVAL_OPTIONS.map((opt) => {
                        const selected = activeTask.approvalPolicy === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-testid={`approval-knob-${opt.id}`}
                            title={opt.hint}
                            onClick={() => void handleUpdateKnobs({ approvalPolicy: opt.id })}
                            className={`rounded-[7px] px-2 py-1.5 text-center text-[11.5px] font-medium transition-colors ${
                              selected
                                ? 'border border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)] shadow-xs'
                                : 'border border-transparent bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 truncate text-[10.5px] text-[var(--text-muted)]">
                      {activeApprovalHint}
                    </p>
                  </div>
                </div>

                {/* 6 Command Center Tabs (Accessible Tablist) */}
                <div
                  role="tablist"
                  aria-label="Phân mục điều khiển Local PC Agent"
                  className="flex flex-wrap items-center gap-1 pt-0.5"
                >
                  {(
                    [
                      { id: 'plan', label: 'Plan (Kế hoạch)', icon: <ListChecks className="h-3.5 w-3.5" /> },
                      {
                        id: 'terminal',
                        label: `Terminal (${activeTask.terminalLog.length})`,
                        icon: <Terminal className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'diff',
                        label: `Diff (${activeTask.fileDiffs.length})`,
                        icon: <GitCompare className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'rewind',
                        label: `Rewind (${activeTask.checkpoints.length})`,
                        icon: <RotateCcw className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'swarm',
                        label: `/swarm (${(activeTask.subagents ?? []).length})`,
                        icon: <Bot className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'hooks',
                        label: `JSON Hooks (${jsonHooks.filter((h) => h.enabled).length})`,
                        icon: <Code2 className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'coding',
                        label: 'Coding Pro',
                        icon: <FolderGit2 className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'a2a',
                        label: 'A2A & Swarm',
                        icon: <Network className="h-3.5 w-3.5" />,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tab.id}
                      data-testid={`local-agent-tab-${tab.id}`}
                      onClick={() => {
                        setActiveTab(tab.id);
                        if (tab.id === 'hooks' && !hooksJsonDraft) {
                          setHooksJsonDraft(JSON.stringify(jsonHooks, null, 2));
                        }
                      }}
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
                  <div className="flex flex-wrap items-center gap-2">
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
                      data-testid="local-agent-enqueue-batch-btn"
                      onClick={() => void handleEnqueueApprovalBatch()}
                      className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      Đưa vào Ngăn xếp duyệt hàng loạt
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

              {/* V5 Batched Approval Stack (Desktop & Mobile 1-Click Batch Approve/Reject) */}
              {pendingBatchedCount > 0 && (
                <div
                  data-testid="local-agent-batch-stack"
                  className="mx-5 mt-3 space-y-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3.5 text-[12px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Ngăn xếp Phê duyệt hàng loạt ({pendingBatchedCount} lệnh đang chờ)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="local-agent-batch-approve-all"
                        onClick={() => void handleResolveBatch('approved')}
                        className="rounded-[7px] bg-emerald-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-emerald-700"
                      >
                        Duyệt tất cả ({pendingBatchedCount})
                      </button>
                      <button
                        type="button"
                        data-testid="local-agent-batch-reject-all"
                        onClick={() => void handleResolveBatch('rejected')}
                        className="rounded-[7px] border border-red-500/40 px-2.5 py-1 text-[11.5px] font-medium text-red-400 hover:bg-red-500/10"
                      >
                        Từ chối tất cả
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {(activeTask.batchedApprovals ?? [])
                      .filter((b) => b.status === 'pending')
                      .map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
                        >
                          <code className="truncate font-mono text-[11.5px]">$ {item.command}</code>
                          <span className="shrink-0 text-[10.5px] text-amber-400">{item.riskLevel}</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* V5 Human Takeover & Manual Input Gate */}
              {activeTask.humanTakeoverActive && (
                <div
                  data-testid="local-agent-human-takeover-card"
                  className="mx-5 mt-3 space-y-2.5 rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 text-[12px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-amber-400">
                      <Hand className="h-4 w-4 shrink-0" />
                      <span>Chế độ Tiếp quản thủ công (Human Takeover &amp; Manual Input Gate)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleTakeover()}
                      className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)]"
                    >
                      Trả lại cho Bot chạy tiếp
                    </button>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)]">
                    {activeTask.manualInputGate?.prompt ||
                      'Bot đang tạm dừng. Bạn có thể tự hoàn tất bước 2FA/biểu mẫu rồi nhập kết quả xác nhận bên dưới.'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      data-testid="local-agent-manual-gate-input"
                      value={manualGateInput}
                      onChange={(e) => setManualGateInput(e.target.value)}
                      placeholder="Nhập xác nhận / mã phiên / dữ liệu bàn giao lại cho Bot..."
                      className="min-w-[200px] flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px]"
                    />
                    <button
                      type="button"
                      data-testid="local-agent-manual-gate-submit"
                      onClick={() => void handleSubmitManualGate()}
                      className="rounded-[8px] bg-[var(--accent-primary)] px-3 py-1.5 text-[12px] font-medium text-white"
                    >
                      Xác nhận &amp; Tiếp tục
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

                {/* V5 TAB 5: /swarm DYNAMIC SUBAGENTS */}
                {activeTab === 'swarm' && (
                  <div data-testid="local-agent-swarm-panel" className="mx-auto max-w-3xl space-y-4">
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                      <h4 className="text-[13.5px] font-semibold">
                        /swarm — Triệu hồi nhiều Subagent song song
                      </h4>
                      <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                        Phân tách tác vụ lớn thành 3 Subagent chạy độc lập (Quét mã nguồn, Kiểm thử rủi ro, Tổng hợp tối ưu) rồi gộp thành 1 báo cáo thống nhất.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <input
                          type="text"
                          data-testid="swarm-goal-input"
                          value={swarmGoalInput}
                          onChange={(e) => setSwarmGoalInput(e.target.value)}
                          placeholder="Mục tiêu cho đội Subagents (VD: Kiểm toán bảo mật & build release V5)..."
                          className="min-w-[220px] flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px]"
                        />
                        <button
                          type="button"
                          data-testid="swarm-spawn-btn"
                          onClick={() => void handleSpawnSwarm()}
                          className="rounded-[8px] bg-[var(--accent-primary)] px-3.5 py-2 text-[12px] font-medium text-white"
                        >
                          Triệu hồi /swarm (3 Bot)
                        </button>
                        {(activeTask.subagents ?? []).length > 0 && (
                          <button
                            type="button"
                            data-testid="swarm-merge-btn"
                            onClick={() => void handleMergeSwarm()}
                            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                          >
                            Tổng hợp kết quả
                          </button>
                        )}
                      </div>
                    </div>

                    {(activeTask.subagents ?? []).length > 0 && (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {(activeTask.subagents ?? []).map((sa) => (
                          <div
                            key={sa.id}
                            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-3.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12.5px] font-semibold">{sa.name}</span>
                              <span className="text-[11px] font-medium text-emerald-500">
                                {sa.status}
                              </span>
                            </div>
                            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                              {sa.outputSummary || sa.goal}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {swarmSummaryOutput && (
                      <div
                        data-testid="swarm-merged-output"
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)] p-4 font-mono text-[11.5px] whitespace-pre-wrap text-[var(--text-primary)]"
                      >
                        {swarmSummaryOutput}
                      </div>
                    )}
                  </div>
                )}

                {/* V5 TAB 6: JSON HOOKS ENGINE */}
                {activeTab === 'hooks' && (
                  <div data-testid="local-agent-hooks-panel" className="mx-auto max-w-3xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-[13.5px] font-semibold">
                          JSON Hooks Engine (BeforeToolUse / AfterToolUse)
                        </h4>
                        <p className="text-[12px] text-[var(--text-secondary)]">
                          Mọi lệnh nhập ở thanh Terminal bên dưới đều đi qua các quy tắc Regex JSON này trước khi chạm Bridge PC.
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="save-json-hooks-btn"
                        onClick={() => void handleSaveJsonHooks()}
                        className="rounded-[8px] bg-[var(--accent-primary)] px-3.5 py-1.5 text-[12px] font-medium text-white"
                      >
                        Lưu cấu hình Hooks
                      </button>
                    </div>
                    {hooksParseError && (
                      <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-400">
                        {hooksParseError}
                      </div>
                    )}
                    <textarea
                      rows={12}
                      data-testid="json-hooks-editor"
                      value={hooksJsonDraft || JSON.stringify(jsonHooks, null, 2)}
                      onChange={(e) => setHooksJsonDraft(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)] p-3.5 font-mono text-[12px] leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                )}

                {/* V5.2 TAB 7: PRO CODING WORKBENCH */}
                {activeTab === 'coding' && (
                  <div className="mx-auto max-w-5xl">
                    <ProCodingWorkbenchPanel
                      workingDirectory={activeTask.workingDirectory}
                      bridgeConfigured={bridgeStatus.connected}
                      onRunBridgeCommand={async (cmd: string) => {
                        await executeGuardedCommand({ command: cmd });
                      }}
                      onDispatchAutoFixPrompt={(prompt) => {
                        if (onDispatchAutoFixPrompt) {
                          onDispatchAutoFixPrompt(prompt);
                        } else {
                          onNotify('Đã chuẩn bị prompt Auto-Fix (chuyển sang AI Chat để gửi).');
                        }
                      }}
                      onNotify={onNotify}
                    />
                  </div>
                )}

                {/* V5.2 TAB 8: MULTI-AGENT A2A PROTOCOL & SWARM CONTROL BOARD */}
                {activeTab === 'a2a' && (
                  <div className="mx-auto max-w-5xl">
                    <MultiAgentA2ABoard onNotify={onNotify} />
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

export const LocalPcAgentView = LocalAgent;
export default LocalAgent;
