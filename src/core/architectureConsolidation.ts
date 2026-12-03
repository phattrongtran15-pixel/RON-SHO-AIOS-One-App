export type SpecNodeTier = 'human' | 'orchestrator' | 'tier' | 'worker' | 'artifact';
export type SpecNodeHealth = 'live' | 'sandbox' | 'offline';

export interface LivingSpecNode {
  id: string;
  label: string;
  subtitle: string;
  tier: SpecNodeTier;
  x: number;
  y: number;
  health: SpecNodeHealth;
  originLabel: 'LIVE_BRIDGE' | 'SANDBOX' | 'LOCAL_CORE' | 'BRIDGE_OFFLINE';
  roleDescription: string;
  activePulse: boolean;
  demoActionLabel: string;
}

export interface LivingSpecEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  active: boolean;
  health: SpecNodeHealth;
}

export interface LivingSpecsGraph {
  nodes: LivingSpecNode[];
  edges: LivingSpecEdge[];
  summary: {
    liveCount: number;
    sandboxCount: number;
    offlineCount: number;
    activeFlowCount: number;
  };
}

/**
 * Pure deterministic builder for the Living Specs Tree SVG Node Graph.
 * Reads real runtime state (GP-02 honest: distinguishes LIVE_BRIDGE vs SANDBOX vs OFFLINE).
 */
export function buildLivingSpecsGraph(params: {
  bridgeConnected: boolean | null;
  bridgeConfigured: boolean;
  activeWorkerCount: number;
  artifactsCount: number;
  verifiedArtifactsCount: number;
  skillsCount: number;
  sensoryKillSwitch: boolean;
  activeDemoNodeId?: string | null;
}): LivingSpecsGraph {
  const isBridgeLive = params.bridgeConfigured && params.bridgeConnected === true;
  const workerActive = params.activeWorkerCount > 0 || Boolean(params.activeDemoNodeId);
  const demoId = params.activeDemoNodeId ?? null;

  const nodes: LivingSpecNode[] = [
    {
      id: 'human_ron',
      label: 'Anh Ron',
      subtitle: 'Human Sovereign · GP-07',
      tier: 'human',
      x: 420,
      y: 44,
      health: 'live',
      originLabel: 'LOCAL_CORE',
      roleDescription:
        'Chủ quyền tối cao: phê duyệt phạm vi quét AI Explorer, ký Chấp nhận (ACCEPTED) Artifact và kiểm soát Privacy Kill Switch.',
      activePulse: true,
      demoActionLabel: 'Mô phỏng lệnh chỉ huy',
    },
    {
      id: 'dot_orchestrator',
      label: 'Dot (Sherry)',
      subtitle: 'Proactive Orchestrator',
      tier: 'orchestrator',
      x: 420,
      y: 146,
      health: isBridgeLive ? 'live' : 'sandbox',
      originLabel: isBridgeLive ? 'LIVE_BRIDGE' : 'SANDBOX',
      roleDescription:
        'Trợ lý chủ động phân rã ý định thành kế hoạch, điều phối Orca Fleet & các Tầng lõi A–E, chỉ đề xuất không tự xóa phá hủy.',
      activePulse: workerActive || demoId === 'dot_orchestrator',
      demoActionLabel: 'Chạy luồng điều phối Dot',
    },
    {
      id: 'tier_a_authority',
      label: 'Tầng A · Authority',
      subtitle: 'GP-07 Gate & Grounding',
      tier: 'tier',
      x: 100,
      y: 266,
      health: 'live',
      originLabel: 'LOCAL_CORE',
      roleDescription:
        'Khóa xác minh SHA-256 + chữ ký signatureHex độc lập, chống tự duyệt (builder ≠ verifier) và Strict Grounding cắt nhiễu.',
      activePulse: demoId === 'tier_a_authority' || demoId === 'human_ron',
      demoActionLabel: 'Kiểm thử Gate SHA-256',
    },
    {
      id: 'tier_b_workers',
      label: 'Tầng B · Async Pool',
      subtitle: `${params.activeWorkerCount} Worker đang chạy`,
      tier: 'tier',
      x: 260,
      y: 266,
      health: isBridgeLive ? 'live' : 'sandbox',
      originLabel: isBridgeLive ? 'LIVE_BRIDGE' : 'SANDBOX',
      roleDescription:
        'Hồ Worker đa tiến trình chạy ngầm qua SSE, hỗ trợ Plan → Execute → Rewind, Checkpoint Handoff và chống spam double-click.',
      activePulse: workerActive || demoId === 'tier_b_workers',
      demoActionLabel: 'Bắn Worker Demo',
    },
    {
      id: 'tier_c_ambient',
      label: 'Tầng C · Ambient',
      subtitle: 'Humantiny 20s · pHash',
      tier: 'tier',
      x: 420,
      y: 266,
      health: isBridgeLive ? 'live' : 'sandbox',
      originLabel: isBridgeLive ? 'LIVE_BRIDGE' : 'SANDBOX',
      roleDescription:
        'Theo dõi biến thiên khung hình pHash >15%, lưu vòng đệm FTS cục bộ tối đa 200 mục có TTL để truy vết ngữ cảnh tức thời.',
      activePulse: demoId === 'tier_c_ambient' || demoId === 'dot_orchestrator',
      demoActionLabel: 'Quét pHash >15% thử',
    },
    {
      id: 'tier_d_sensory',
      label: 'Tầng D · Sensory',
      subtitle: params.sensoryKillSwitch ? 'KILL SWITCH BẬT' : 'Audio VAD + Visual',
      tier: 'tier',
      x: 580,
      y: 266,
      health: params.sensoryKillSwitch ? 'offline' : isBridgeLive ? 'live' : 'sandbox',
      originLabel: params.sensoryKillSwitch
        ? 'BRIDGE_OFFLINE'
        : isBridgeLive
          ? 'LIVE_BRIDGE'
          : 'SANDBOX',
      roleDescription:
        'Kênh giác quan hợp nhất lọc im lặng Audio VAD theo ngưỡng dB, luồng Camera/Glasses và nút Ngắt Khẩn Cấp bảo vệ riêng tư.',
      activePulse: !params.sensoryKillSwitch && demoId === 'tier_d_sensory',
      demoActionLabel: 'Kiểm tra lọc VAD',
    },
    {
      id: 'tier_e_atlas',
      label: 'Tầng E · Atlas',
      subtitle: 'Bridge PC & Meta-Loop',
      tier: 'tier',
      x: 740,
      y: 266,
      health: isBridgeLive ? 'live' : 'offline',
      originLabel: isBridgeLive ? 'LIVE_BRIDGE' : 'BRIDGE_OFFLINE',
      roleDescription:
        'Tự soi năng lực hệ thống, đồng bộ Bridge 8001 (/health, /api/skills, /traces/recent) và sinh phiếu tự nhận thức Meta-Cognition.',
      activePulse: isBridgeLive || demoId === 'tier_e_atlas',
      demoActionLabel: 'Ping Bridge / Atlas',
    },
    {
      id: 'skills_orca',
      label: 'Skills & Orca Fleet',
      subtitle: `${params.skillsCount} Skills · Multi-AI DAG`,
      tier: 'worker',
      x: 260,
      y: 386,
      health: isBridgeLive ? 'live' : 'sandbox',
      originLabel: isBridgeLive ? 'LIVE_BRIDGE' : 'SANDBOX',
      roleDescription:
        'Điều phối Claude, GPT, Grok, Gemini, Kilo & Ollama song song cùng Live Code Execution Manager (Terminal + Diff + PreToolUse Guard).',
      activePulse: workerActive || demoId === 'skills_orca' || demoId === 'tier_b_workers',
      demoActionLabel: 'Chạy thử Orca DAG',
    },
    {
      id: 'artifacts_vault',
      label: 'Artifacts Vault',
      subtitle: `${params.artifactsCount} bản (${params.verifiedArtifactsCount} đã ký)`,
      tier: 'artifact',
      x: 580,
      y: 386,
      health: params.artifactsCount > 0 ? 'live' : 'sandbox',
      originLabel: 'LOCAL_CORE',
      roleDescription:
        'Kho sản phẩm sống (Dashboard, Tài liệu, Code, Biểu đồ Data Analysis) chạy trong HTML Sandbox CSP và chỉ mở ACCEPTED sau ký GP-07.',
      activePulse:
        params.artifactsCount > 0 &&
        (workerActive || demoId === 'artifacts_vault' || demoId === 'tier_a_authority'),
      demoActionLabel: 'Kiểm tra Kho Artifact',
    },
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const rawEdges: Array<{ id: string; from: string; to: string; label: string }> = [
    { id: 'e_human_dot', from: 'human_ron', to: 'dot_orchestrator', label: 'Ý định & Duyệt' },
    { id: 'e_dot_a', from: 'dot_orchestrator', to: 'tier_a_authority', label: 'Khóa GP-07' },
    { id: 'e_dot_b', from: 'dot_orchestrator', to: 'tier_b_workers', label: 'Phân việc SSE' },
    { id: 'e_dot_c', from: 'dot_orchestrator', to: 'tier_c_ambient', label: 'Ngữ cảnh 20s' },
    { id: 'e_dot_d', from: 'dot_orchestrator', to: 'tier_d_sensory', label: 'Âm thanh/Ảnh' },
    { id: 'e_dot_e', from: 'dot_orchestrator', to: 'tier_e_atlas', label: 'Tự soi Bridge' },
    { id: 'e_b_orca', from: 'tier_b_workers', to: 'skills_orca', label: 'Multi-AI DAG' },
    { id: 'e_e_orca', from: 'tier_e_atlas', to: 'skills_orca', label: 'Kỹ năng & Tool' },
    { id: 'e_orca_art', from: 'skills_orca', to: 'artifacts_vault', label: 'Xuất sản phẩm' },
    { id: 'e_a_art', from: 'tier_a_authority', to: 'artifacts_vault', label: 'Ký SHA-256' },
  ];

  const edges: LivingSpecEdge[] = rawEdges.map((e) => {
    const src = nodeMap.get(e.from);
    const dst = nodeMap.get(e.to);
    const active = Boolean(
      demoId === e.from ||
        demoId === e.to ||
        (src?.activePulse && dst?.activePulse),
    );
    const health: SpecNodeHealth =
      dst?.health === 'offline' || src?.health === 'offline'
        ? 'offline'
        : dst?.health === 'live' && src?.health === 'live'
          ? 'live'
          : 'sandbox';
    return { ...e, active, health };
  });

  return {
    nodes,
    edges,
    summary: {
      liveCount: nodes.filter((n) => n.health === 'live').length,
      sandboxCount: nodes.filter((n) => n.health === 'sandbox').length,
      offlineCount: nodes.filter((n) => n.health === 'offline').length,
      activeFlowCount: edges.filter((e) => e.active).length,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Pillar 1: Deterministic Zero-AI Data Analysis Parser (CSV / JSON / TSV)    */
/* -------------------------------------------------------------------------- */

export interface ParsedDataAnalysisResult {
  format: 'csv' | 'json';
  rowCount: number;
  columns: string[];
  rows: Array<Record<string, string | number>>;
  numericColumns: Array<{
    column: string;
    min: number;
    max: number;
    avg: number;
    sum: number;
  }>;
  chartSeries: Array<{ label: string; value: number }>;
  chartMetricName: string;
  error?: string;
}

export function parseStructuredDataset(rawText: string, fileName = 'dataset.csv'): ParsedDataAnalysisResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return {
      format: 'csv',
      rowCount: 0,
      columns: [],
      rows: [],
      numericColumns: [],
      chartSeries: [],
      chartMetricName: '',
      error: 'Dữ liệu trống — hãy dán nội dung CSV/JSON hoặc nạp tệp.',
    };
  }

  let rows: Array<Record<string, string | number>> = [];
  let format: 'csv' | 'json' = 'csv';

  if (trimmed.startsWith('[') || trimmed.startsWith('{') || fileName.toLowerCase().endsWith('.json')) {
    format = 'json';
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.data)
          ? parsed.data
          : Array.isArray(parsed?.rows)
            ? parsed.rows
            : [parsed];
      rows = arr
        .filter((r: unknown) => r && typeof r === 'object')
        .slice(0, 500)
        .map((r: Record<string, unknown>) => {
          const clean: Record<string, string | number> = {};
          for (const [k, v] of Object.entries(r)) {
            if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
            else if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) clean[k] = Number(v);
            else clean[k] = String(v ?? '');
          }
          return clean;
        });
    } catch {
      return {
        format: 'json',
        rowCount: 0,
        columns: [],
        rows: [],
        numericColumns: [],
        chartSeries: [],
        chartMetricName: '',
        error: 'JSON không hợp lệ — kiểm tra lại cú pháp dấu ngoặc/dấu phẩy.',
      };
    }
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      return {
        format: 'csv',
        rowCount: 0,
        columns: [],
        rows: [],
        numericColumns: [],
        chartSeries: [],
        chartMetricName: '',
        error: 'CSV cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu.',
      };
    }
    const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
    const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ''));
    rows = lines.slice(1, 501).map((line) => {
      const cells = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
      const obj: Record<string, string | number> = {};
      headers.forEach((h, i) => {
        const rawVal = cells[i] ?? '';
        const num = Number(rawVal);
        obj[h || `col_${i + 1}`] = rawVal !== '' && Number.isFinite(num) ? num : rawVal;
      });
      return obj;
    });
  }

  const columns = Array.from(
    rows.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>()),
  );

  const numericColumns = columns
    .map((col) => {
      const nums = rows
        .map((r) => r[col])
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (nums.length === 0) return null;
      const sum = nums.reduce((acc, n) => acc + n, 0);
      return {
        column: col,
        min: Math.min(...nums),
        max: Math.max(...nums),
        avg: Math.round((sum / nums.length) * 100) / 100,
        sum: Math.round(sum * 100) / 100,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const labelCol = columns.find((c) => !numericColumns.some((n) => n.column === c)) ?? columns[0] ?? 'Row';
  const primaryMetric = numericColumns[0]?.column ?? '';
  const chartSeries = primaryMetric
    ? rows.slice(0, 12).map((r, idx) => ({
        label: String(r[labelCol] ?? `#${idx + 1}`).slice(0, 16),
        value: typeof r[primaryMetric] === 'number' ? (r[primaryMetric] as number) : 0,
      }))
    : [];

  return {
    format,
    rowCount: rows.length,
    columns,
    rows,
    numericColumns,
    chartSeries,
    chartMetricName: primaryMetric,
  };
}

/* -------------------------------------------------------------------------- */
/* Pillar 3: AI Explorer Approval Gate State Machine (GP-02 Honest)           */
/* -------------------------------------------------------------------------- */

export type ExplorerSourceType = 'local_pc' | 'google_drive' | 'github';
export type ExplorerAccessMode = 'read_only' | 'read_write';

export interface ExplorerResourceNode {
  id: string;
  source: ExplorerSourceType;
  name: string;
  path: string;
  kind: 'folder' | 'file';
  sizeLabel: string;
  previewContent?: string;
  children?: ExplorerResourceNode[];
  dataOrigin: 'LIVE_BRIDGE' | 'SANDBOX_MOCK';
}

export interface ExplorerScanApprovalRequest {
  nodeId: string;
  source: ExplorerSourceType;
  path: string;
  mode: ExplorerAccessMode;
  requestedAt: number;
}

export function validateExplorerApproval(
  req: ExplorerScanApprovalRequest | null,
  approved: boolean,
): { allowed: boolean; reason: string } {
  if (!req || !req.path.trim()) {
    return { allowed: false, reason: 'Thiếu đường dẫn phạm vi cần quét.' };
  }
  if (!approved) {
    return { allowed: false, reason: 'Người dùng (Ron) chưa xác nhận trên Cổng duyệt phạm vi.' };
  }
  return {
    allowed: true,
    reason: `Đã phê duyệt quét ${req.source} (${req.mode}) tại ${req.path}.`,
  };
}

/* -------------------------------------------------------------------------- */
/* Pillar 4: Orca Multi-AI Orchestrator & PreToolUse Code Runner Guard        */
/* -------------------------------------------------------------------------- */

export type OrcaAgentModelId = 'claude' | 'chatgpt' | 'grok' | 'gemini' | 'kilo' | 'ollama';

export interface OrcaDagNode {
  id: string;
  agent: OrcaAgentModelId;
  agentLabel: string;
  role: string;
  taskTitle: string;
  dependsOn: string[];
  status: 'idle' | 'running' | 'checkpointed' | 'done' | 'handed_off';
  outputSummary: string;
  checkpointId: string | null;
}

export function evaluateDangerousCodeCommand(command: string): {
  dangerous: boolean;
  severity: 'safe' | 'high';
  reason: string;
} {
  const cmd = (command || '').trim();
  const dangerousPatterns: Array<{ re: RegExp; reason: string }> = [
    { re: /\brm\s+-rf\b|\bdel\s+\/f|\bRemove-Item\s+.*-Recurse/i, reason: 'Lệnh xóa đệ quy có rủi ro mất dữ liệu' },
    { re: /\bgit\s+push\s+--force|\bgit\s+reset\s+--hard/i, reason: 'Lệnh ghi đè lịch sử Git không thể hoàn tác' },
    { re: /\bdrop\s+table|\btruncate\s+table|\bdelete\s+from\b/i, reason: 'Lệnh phá hủy cấu trúc/dữ liệu cơ sở dữ liệu' },
    { re: /\bcurl\b.*\|\s*(?:sh|bash)|\bpowershell\b.*-enc/i, reason: 'Lệnh tải và thực thi mã từ xa không kiểm chứng' },
    { re: /\bchmod\s+777\b|\bsudo\b/i, reason: 'Lệnh leo thang đặc quyền hệ thống' },
  ];
  for (const p of dangerousPatterns) {
    if (p.re.test(cmd)) {
      return { dangerous: true, severity: 'high', reason: p.reason };
    }
  }
  return { dangerous: false, severity: 'safe', reason: 'Lệnh an toàn trong phạm vi hộp cát.' };
}

export function handoffOrcaDagNode(
  nodes: OrcaDagNode[],
  nodeId: string,
  targetAgent: OrcaAgentModelId,
  targetLabel: string,
): OrcaDagNode[] {
  const stamp = Date.now().toString(36);
  return nodes.map((n) =>
    n.id === nodeId
      ? {
          ...n,
          agent: targetAgent,
          agentLabel: targetLabel,
          status: 'handed_off',
          checkpointId: `chk_orca_${stamp}`,
          outputSummary: `Đã chuyển giao từ checkpoint sang ${targetLabel} (giữ nguyên ngữ cảnh bước trước).`,
        }
      : n,
  );
}
