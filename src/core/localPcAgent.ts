export type LocalSandboxMode = 'read_only' | 'workspace_write' | 'full_access_supervised';
export type LocalApprovalPolicy = 'ask_every_command' | 'auto_read_only' | 'bounded_auto';
export type LocalAgentTaskStatus =
  | 'planning'
  | 'awaiting_approval'
  | 'running'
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

export interface LocalAgentTask {
  id: string;
  title: string;
  projectId: string | null;
  workingDirectory: string;
  status: LocalAgentTaskStatus;
  sandboxMode: LocalSandboxMode;
  approvalPolicy: LocalApprovalPolicy;
  planSteps: LocalAgentPlanStep[];
  terminalLog: LocalAgentTerminalLine[];
  fileDiffs: LocalAgentFileDiff[];
  checkpoints: LocalAgentCheckpoint[];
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
