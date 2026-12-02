export type LocalSandboxMode = 'read_only' | 'workspace_write' | 'full_access_supervised';
export type LocalApprovalPolicy = 'ask_every_command' | 'auto_read_only' | 'bounded_auto';
export type LocalAgentTaskStatus =
  | 'planning'
  | 'awaiting_approval'
  | 'running'
  | 'paused'
  | 'completed'
  | 'error';

export type LocalCommandIntent = 'read' | 'write' | 'network' | 'destructive';

export interface PreToolUseEvaluation {
  command: string;
  intent: LocalCommandIntent;
  decision: 'block' | 'require_approval' | 'auto_allow';
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  reason: string;
  blockedByPreToolUse: boolean;
  requiresHmacReceipt: boolean;
}

export interface LocalAgentPlanStep {
  id: string;
  title: string;
  command: string;
  status: 'pending' | 'awaiting_approval' | 'running' | 'completed' | 'blocked' | 'failed';
  evaluation?: PreToolUseEvaluation;
  hmacReceiptId?: string;
}

export interface LocalAgentTerminalLine {
  id: string;
  stream: 'cmd' | 'stdout' | 'stderr' | 'guard' | 'system';
  text: string;
  timestamp: number;
}

export interface LocalAgentFileDiff {
  path: string;
  beforeContent: string;
  afterContent: string;
  updatedAt: number;
}

export interface LocalAgentCheckpoint {
  id: string;
  label: string;
  status: LocalAgentTaskStatus;
  planSteps: LocalAgentPlanStep[];
  fileDiffs: LocalAgentFileDiff[];
  terminalCount: number;
  createdAt: number;
}

export interface LocalAgentSubagent {
  id: string;
  name: string;
  goal: string;
  branchOrScope: string;
  status: 'queued' | 'running' | 'completed' | 'merged' | 'error';
  outputSummary: string;
  updatedAt: number;
}

export interface BatchedApprovalItem {
  id: string;
  command: string;
  reason: string;
  riskLevel: PreToolUseEvaluation['riskLevel'];
  stepId?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
}

export interface ManualInputGateState {
  active: boolean;
  prompt: string;
  kind: '2fa_login' | 'missing_info' | 'sensitive_confirm';
  submittedValue?: string;
  requestedAt: number;
}

export interface LocalAgentTask {
  id: string;
  title: string;
  projectId: string | null;
  workingDirectory: string;
  additionalFolders?: string[];
  gitWorktreeBranch?: string;
  status: LocalAgentTaskStatus;
  sandboxMode: LocalSandboxMode;
  approvalPolicy: LocalApprovalPolicy;
  planSteps: LocalAgentPlanStep[];
  terminalLog: LocalAgentTerminalLine[];
  fileDiffs: LocalAgentFileDiff[];
  checkpoints: LocalAgentCheckpoint[];
  subagents?: LocalAgentSubagent[];
  batchedApprovals?: BatchedApprovalItem[];
  humanTakeoverActive?: boolean;
  manualInputGate?: ManualInputGateState | null;
  lastError?: string | null;
  createdAt: number;
  updatedAt: number;
}

const DESTRUCTIVE_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\brm\s+-[a-z]*r[a-z]*f\b|\brm\s+-[a-z]*f[a-z]*r\b/i, label: 'rm -rf (xóa đệ quy cưỡng bức)' },
  { re: /\brm\s+-rf\s+\/(\s|$)/i, label: 'Xóa thư mục gốc hệ thống' },
  { re: /\bdel\s+\/f\s+\/s\s+\/q\b|\brd\s+\/s\s+\/q\b/i, label: 'Lệnh xóa đệ quy Windows' },
  { re: /\b(mkfs|format\s+[a-z]:|diskpart|dd\s+if=)\b/i, label: 'Định dạng / ghi đè phân vùng đĩa' },
  { re: /\b(shutdown|reboot|halt|poweroff)\b/i, label: 'Tắt hoặc khởi động lại máy' },
  { re: /\bgit\s+push\s+.*(--force|-f)\b|\bgit\s+reset\s+--hard\b/i, label: 'Ghi đè lịch sử Git phá hủy' },
  { re: /\b(curl|wget)\b[^|]*\|\s*(sh|bash|zsh|powershell|pwsh)\b/i, label: 'Chạy script tải trực tiếp từ mạng (pipe to shell)' },
  { re: /\bpowershell\b.*(-enc|-encodedcommand)\b/i, label: 'PowerShell mã hóa ẩn lệnh' },
  { re: /\b(drop\s+table|drop\s+database|truncate\s+table)\b/i, label: 'Xóa bảng / cơ sở dữ liệu' },
  { re: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, label: 'Fork bomb hệ thống' },
];

const READ_ONLY_PREFIXES = [
  'ls',
  'dir',
  'pwd',
  'cd',
  'cat',
  'type',
  'head',
  'tail',
  'wc',
  'grep',
  'rg',
  'find',
  'tree',
  'whoami',
  'hostname',
  'uname',
  'node -v',
  'npm -v',
  'pnpm -v',
  'python --version',
  'git status',
  'git diff',
  'git log',
  'git branch',
  'git show',
];

const NETWORK_PREFIXES = ['curl', 'wget', 'fetch', 'ssh', 'scp', 'rsync', 'npm publish'];

export function classifyLocalCommandIntent(command: string): {
  intent: LocalCommandIntent;
  matchedDestructiveLabel?: string;
} {
  const trimmed = (command || '').trim();
  if (!trimmed) return { intent: 'read' };

  for (const rule of DESTRUCTIVE_PATTERNS) {
    if (rule.re.test(trimmed)) {
      return { intent: 'destructive', matchedDestructiveLabel: rule.label };
    }
  }

  // Shell redirection (> / >>) or chaining into write ops makes it write
  if (/(^|[^2])>>?\s*\S/.test(trimmed)) {
    return { intent: 'write' };
  }

  const lower = trimmed.toLowerCase();
  if (NETWORK_PREFIXES.some((p) => lower === p || lower.startsWith(`${p} `))) {
    return { intent: 'network' };
  }

  // Compound commands with && or ; — check each sub-command; if all are read-only, classify as read
  const parts = trimmed
    .split(/&&|\|\||;/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  const allRead =
    parts.length > 0 &&
    parts.every((part) =>
      READ_ONLY_PREFIXES.some((prefix) => part === prefix || part.startsWith(`${prefix} `)),
    );

  if (allRead) {
    return { intent: 'read' };
  }

  return { intent: 'write' };
}

/**
 * Independent 2-knob safety evaluation (Antigravity 2.0 & Codex standard):
 * Knob 1: SandboxMode (read_only | workspace_write | full_access_supervised)
 * Knob 2: ApprovalPolicy (ask_every_command | auto_read_only | bounded_auto)
 * + PreToolUse Guard blocking destructive commands before execution.
 */
export function evaluateLocalCommandPolicy(
  command: string,
  sandboxMode: LocalSandboxMode,
  approvalPolicy: LocalApprovalPolicy,
): PreToolUseEvaluation {
  const trimmed = (command || '').trim();
  const { intent, matchedDestructiveLabel } = classifyLocalCommandIntent(trimmed);

  // 1. PreToolUse Guard: Destructive commands
  if (intent === 'destructive') {
    if (sandboxMode === 'full_access_supervised') {
      return {
        command: trimmed,
        intent,
        decision: 'require_approval',
        riskLevel: 'critical',
        reason: `PreToolUse cảnh báo mức nguy hiểm cao (${matchedDestructiveLabel ?? 'lệnh phá hủy'}). Chế độ Toàn quyền có giám sát bắt buộc phê duyệt tay + biên nhận HMAC.`,
        blockedByPreToolUse: false,
        requiresHmacReceipt: true,
      };
    }
    return {
      command: trimmed,
      intent,
      decision: 'block',
      riskLevel: 'critical',
      reason: `PreToolUse Guard đã chặn lệnh phá hủy (${matchedDestructiveLabel ?? 'lệnh nguy hiểm'}) trong phạm vi Sandbox "${sandboxMode}".`,
      blockedByPreToolUse: true,
      requiresHmacReceipt: false,
    };
  }

  // 2. Sandbox boundary check: Read-only blocks any write or network mutation
  if (sandboxMode === 'read_only' && (intent === 'write' || intent === 'network')) {
    return {
      command: trimmed,
      intent,
      decision: 'block',
      riskLevel: 'high',
      reason: 'Phạm vi Sandbox đang ở chế độ Chỉ đọc (Read-only): chặn mọi lệnh ghi tệp hoặc thực thi thay đổi.',
      blockedByPreToolUse: true,
      requiresHmacReceipt: false,
    };
  }

  // 3. Approval Policy evaluation (Knob 2)
  if (approvalPolicy === 'ask_every_command') {
    return {
      command: trimmed,
      intent,
      decision: 'require_approval',
      riskLevel: intent === 'read' ? 'low' : 'medium',
      reason: 'Chính sách "Hỏi trước mọi lệnh" yêu cầu xác nhận thủ công và cấp biên nhận HMAC trước khi chạy trên Bridge PC.',
      blockedByPreToolUse: false,
      requiresHmacReceipt: true,
    };
  }

  if (approvalPolicy === 'auto_read_only') {
    if (intent === 'read') {
      return {
        command: trimmed,
        intent,
        decision: 'auto_allow',
        riskLevel: 'low',
        reason: 'Lệnh chỉ đọc an toàn — tự động duyệt theo chính sách "Tự duyệt lệnh đọc".',
        blockedByPreToolUse: false,
        requiresHmacReceipt: false,
      };
    }
    return {
      command: trimmed,
      intent,
      decision: 'require_approval',
      riskLevel: intent === 'network' ? 'high' : 'medium',
      reason: 'Lệnh có ghi/thay đổi trạng thái — yêu cầu phê duyệt tay + biên nhận HMAC.',
      blockedByPreToolUse: false,
      requiresHmacReceipt: true,
    };
  }

  // bounded_auto: allows safe read & bounded workspace_write (non-network, non-destructive)
  if (intent === 'network') {
    return {
      command: trimmed,
      intent,
      decision: 'require_approval',
      riskLevel: 'high',
      reason: 'Lệnh kết nối mạng ngoài nằm ngoài giới hạn Tự động có giới hạn — yêu cầu phê duyệt tay + HMAC.',
      blockedByPreToolUse: false,
      requiresHmacReceipt: true,
    };
  }

  return {
    command: trimmed,
    intent,
    decision: 'auto_allow',
    riskLevel: intent === 'read' ? 'low' : 'medium',
    reason: 'Trong giới hạn an toàn của chính sách "Tự động có giới hạn" (đã qua PreToolUse Guard).',
    blockedByPreToolUse: false,
    requiresHmacReceipt: false,
  };
}

export function captureLocalAgentCheckpoint(
  task: LocalAgentTask,
  label: string,
  now = Date.now(),
): LocalAgentTask {
  const checkpoint: LocalAgentCheckpoint = {
    id: `chk_pc_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    status: task.status,
    planSteps: task.planSteps.map((s) => ({ ...s })),
    fileDiffs: task.fileDiffs.map((d) => ({ ...d })),
    terminalCount: task.terminalLog.length,
    createdAt: now,
  };
  return {
    ...task,
    checkpoints: [checkpoint, ...task.checkpoints].slice(0, 15),
    updatedAt: now,
  };
}

export function rewindLocalAgentTask(
  task: LocalAgentTask,
  checkpointId: string,
  now = Date.now(),
): LocalAgentTask | null {
  const cp = task.checkpoints.find((c) => c.id === checkpointId);
  if (!cp) return null;

  return {
    ...task,
    status: cp.status,
    planSteps: cp.planSteps.map((s) => ({ ...s })),
    fileDiffs: cp.fileDiffs.map((d) => ({ ...d })),
    terminalLog: [
      ...task.terminalLog.slice(0, cp.terminalCount),
      {
        id: `term_rewind_${now.toString(36)}`,
        stream: 'system',
        text: `[REWIND] Đã quay lại Checkpoint "${cp.label}" thành công.`,
        timestamp: now,
      },
    ],
    lastError: null,
    updatedAt: now,
  };
}

export interface BulkTaskActionResult {
  task: LocalAgentTask;
  changed: boolean;
  approvedSteps?: number;
  blockedSteps?: number;
}

export function applyBulkApproveToTask(
  task: LocalAgentTask,
  now = Date.now(),
): BulkTaskActionResult {
  if (task.status === 'completed') {
    return { task, changed: false, approvedSteps: 0, blockedSteps: 0 };
  }

  const withCheckpoint = captureLocalAgentCheckpoint(
    task,
    'Trước khi phê duyệt hàng loạt',
    now,
  );

  let approvedSteps = 0;
  let blockedSteps = 0;
  let eligibleSteps = 0;

  const nextSteps = withCheckpoint.planSteps.map((step) => {
    if (step.status === 'completed') return step;
    const evaluation = evaluateLocalCommandPolicy(
      step.command,
      withCheckpoint.sandboxMode,
      withCheckpoint.approvalPolicy,
    );
    if (evaluation.decision === 'block') {
      blockedSteps += 1;
      return { ...step, status: 'blocked' as const, evaluation };
    }
    eligibleSteps += 1;
    if (step.status === 'awaiting_approval' || step.status === 'failed' || step.status === 'pending') {
      approvedSteps += 1;
      return { ...step, status: 'pending' as const, evaluation };
    }
    return step;
  });

  const allBlocked = blockedSteps > 0 && eligibleSteps === 0;
  const nextStatus: LocalAgentTaskStatus = allBlocked ? 'error' : 'running';

  const logEntries: LocalAgentTerminalLine[] = [
    {
      id: `term_bulk_approve_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      stream: allBlocked ? 'guard' : 'system',
      text: allBlocked
        ? `[BULK APPROVE BLOCKED] PreToolUse Guard chặn toàn bộ ${blockedSteps} bước không hợp lệ trong phạm vi Sandbox "${withCheckpoint.sandboxMode}".`
        : `[BULK APPROVE] Đã phê duyệt tác vụ (${approvedSteps} bước sẵn sàng${blockedSteps > 0 ? `, ${blockedSteps} bước vẫn bị PreToolUse chặn` : ''}).`,
      timestamp: now,
    },
  ];

  return {
    changed: true,
    approvedSteps,
    blockedSteps,
    task: {
      ...withCheckpoint,
      status: nextStatus,
      planSteps: nextSteps,
      terminalLog: [...withCheckpoint.terminalLog, ...logEntries].slice(-120),
      lastError: allBlocked
        ? `PreToolUse Guard đã chặn ${blockedSteps} lệnh không hợp lệ.`
        : null,
      updatedAt: now,
    },
  };
}

export function applyBulkPauseToTask(
  task: LocalAgentTask,
  now = Date.now(),
): BulkTaskActionResult {
  if (task.status === 'paused' || task.status === 'completed') {
    return { task, changed: false };
  }

  const withCheckpoint = captureLocalAgentCheckpoint(
    task,
    'Trước khi tạm dừng hàng loạt',
    now,
  );

  const nextSteps = withCheckpoint.planSteps.map((step) =>
    step.status === 'running' ? { ...step, status: 'pending' as const } : step,
  );

  return {
    changed: true,
    task: {
      ...withCheckpoint,
      status: 'paused',
      planSteps: nextSteps,
      terminalLog: [
        ...withCheckpoint.terminalLog,
        {
          id: `term_bulk_pause_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          stream: 'system' as const,
          text: '[BULK PAUSE] Đã tạm dừng tác vụ theo thao tác hàng loạt.',
          timestamp: now,
        },
      ].slice(-120),
      updatedAt: now,
    },
  };
}

export function createStarterLocalAgentTasks(now = Date.now()): LocalAgentTask[] {
  const initialPlan: LocalAgentPlanStep[] = [
    {
      id: 'pc_step_1',
      title: 'Kiểm tra trạng thái kho Git & nhánh hiện tại',
      command: 'git status',
      status: 'pending',
    },
    {
      id: 'pc_step_2',
      title: 'Chạy kiểm tra kiểu TypeScript trước khi build',
      command: 'npm run lint',
      status: 'pending',
    },
    {
      id: 'pc_step_3',
      title: 'Chạy bộ unit test lõi trên máy cục bộ',
      command: 'npx tsx --test src/core/*.test.ts',
      status: 'pending',
    },
  ];

  const baseTask: LocalAgentTask = {
    id: 'local_task_ronsho_verify',
    title: 'Kiểm tra Build & Unit Tests dự án RON-SHO',
    projectId: 'proj_ronsho_build',
    workingDirectory: 'C:\\Users\\Ron\\Projects\\RON-SHO-AIOS-One-App',
    status: 'planning',
    sandboxMode: 'workspace_write',
    approvalPolicy: 'auto_read_only',
    planSteps: initialPlan,
    terminalLog: [
      {
        id: 'term_seed_1',
        stream: 'system',
        text: 'Sẵn sàng kết nối RON-SHO Bridge PC (/api/v2/*). Mọi lệnh ghi đều đi qua PreToolUse Guard và biên nhận phê duyệt HMAC.',
        timestamp: now - 2000,
      },
    ],
    fileDiffs: [
      {
        path: 'src/core/appManifest.ts',
        beforeContent: "version: '3.0.0-ai-first',\narchitecturePattern: 'AI-First Workspace'",
        afterContent: "version: '4.0.0-v4-unified',\narchitecturePattern: 'AI-First + Multi-Bot + Local PC Agent'",
        updatedAt: now - 1500,
      },
    ],
    checkpoints: [],
    lastError: null,
    createdAt: now - 2000,
    updatedAt: now - 1500,
  };

  return [captureLocalAgentCheckpoint(baseTask, 'Mốc khởi tạo ban đầu (v0)', now - 1400)];
}

export function spawnSwarmSubagents(
  task: LocalAgentTask,
  goals: string[],
  now = Date.now(),
): LocalAgentTask {
  const cleanGoals = goals.map((g) => g.trim()).filter(Boolean);
  if (cleanGoals.length === 0) return task;
  const existing = task.subagents ?? [];
  const created: LocalAgentSubagent[] = cleanGoals.map((goal, idx) => ({
    id: `sub_${now.toString(36)}_${idx}`,
    name: `Subagent #${existing.length + idx + 1}`,
    goal,
    branchOrScope: `swarm/${task.id.slice(-6)}-s${existing.length + idx + 1}`,
    status: 'completed',
    outputSummary: `Đã cô lập ngữ cảnh & hoàn tất phân tích cho: "${goal}". Sẵn sàng gộp vào nhánh chính.`,
    updatedAt: now + idx,
  }));
  return {
    ...task,
    subagents: [...existing, ...created],
    terminalLog: [
      ...task.terminalLog,
      {
        id: `term_swarm_${now.toString(36)}`,
        stream: 'system' as const,
        text: `[/SWARM] Đã khởi chạy ${created.length} Subagent song song trong worktree cô lập.`,
        timestamp: now,
      },
    ].slice(-120),
    updatedAt: now,
  };
}

export function mergeSwarmResults(task: LocalAgentTask, now = Date.now()): LocalAgentTask {
  const subs = task.subagents ?? [];
  const ready = subs.filter((s) => s.status === 'completed');
  if (ready.length === 0) return task;
  return {
    ...task,
    subagents: subs.map((s) =>
      s.status === 'completed' ? { ...s, status: 'merged' as const, updatedAt: now } : s,
    ),
    terminalLog: [
      ...task.terminalLog,
      {
        id: `term_swarm_merge_${now.toString(36)}`,
        stream: 'stdout' as const,
        text: `[/SWARM MERGE] Đã gộp kết quả từ ${ready.length} Subagent vào luồng "${task.title}".`,
        timestamp: now,
      },
    ].slice(-120),
    updatedAt: now,
  };
}

export function enqueueBatchedApproval(
  task: LocalAgentTask,
  item: Omit<BatchedApprovalItem, 'id' | 'status' | 'createdAt'>,
  now = Date.now(),
): LocalAgentTask {
  const existing = task.batchedApprovals ?? [];
  const next: BatchedApprovalItem = {
    ...item,
    id: `bapp_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    status: 'pending',
    createdAt: now,
  };
  return {
    ...task,
    status: 'awaiting_approval',
    batchedApprovals: [next, ...existing].slice(0, 30),
    updatedAt: now,
  };
}

export function resolveBatchedApprovals(
  task: LocalAgentTask,
  ids: string[],
  decision: 'approved' | 'rejected',
  now = Date.now(),
): LocalAgentTask {
  const targetSet = new Set(ids);
  const updated = (task.batchedApprovals ?? []).map((b) =>
    targetSet.has(b.id) && b.status === 'pending' ? { ...b, status: decision } : b,
  );
  const stillPending = updated.some((b) => b.status === 'pending');
  return {
    ...task,
    status: stillPending ? 'awaiting_approval' : decision === 'approved' ? 'running' : 'paused',
    batchedApprovals: updated,
    terminalLog: [
      ...task.terminalLog,
      {
        id: `term_batch_${now.toString(36)}`,
        stream: 'system' as const,
        text: `[BATCHED APPROVAL] Đã ${decision === 'approved' ? 'phê duyệt' : 'từ chối'} ${ids.length} lệnh trong chồng thẻ chờ duyệt.`,
        timestamp: now,
      },
    ].slice(-120),
    updatedAt: now,
  };
}

export function toggleHumanTakeover(
  task: LocalAgentTask,
  active: boolean,
  reason = 'Đăng nhập / 2FA / thao tác nhạy cảm',
  now = Date.now(),
): LocalAgentTask {
  return {
    ...task,
    humanTakeoverActive: active,
    status: active ? 'paused' : 'running',
    manualInputGate: active
      ? { active: true, prompt: reason, kind: '2fa_login', requestedAt: now }
      : null,
    terminalLog: [
      ...task.terminalLog,
      {
        id: `term_takeover_${now.toString(36)}`,
        stream: 'system' as const,
        text: active
          ? `[HUMAN TAKEOVER] Người dùng đã tiếp quản thủ công (${reason}). Bot tạm dừng chờ bàn giao lại.`
          : '[HUMAN TAKEOVER] Đã trả quyền điều khiển lại cho Bot chạy tiếp.',
        timestamp: now,
      },
    ].slice(-120),
    updatedAt: now,
  };
}

export function submitManualInputGate(
  task: LocalAgentTask,
  value: string,
  now = Date.now(),
): LocalAgentTask {
  return {
    ...task,
    humanTakeoverActive: false,
    status: 'running',
    manualInputGate: null,
    terminalLog: [
      ...task.terminalLog,
      {
        id: `term_gate_${now.toString(36)}`,
        stream: 'system' as const,
        text: `[MANUAL INPUT GATE] Người dùng đã bổ sung dữ liệu (${value.trim().length} ký tự) — Bot tiếp tục thực thi.`,
        timestamp: now,
      },
    ].slice(-120),
    updatedAt: now,
  };
}
