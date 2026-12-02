import {
  DIFFICULTY_WEIGHTS,
  type DifficultyTier,
  type ExperienceLedgerEntry,
  type RonShoPillarId,
} from './experienceSkillTree';

export type GenRunStatus = 'VERIFIED' | 'ACCEPTED' | 'FAIL' | 'BLOCKED' | 'HOLD';

export type GenRunSource =
  | 'pipeline'
  | 'server_scheduler'
  | 'inbound_webhook'
  | 'local_pc_agent'
  | 'routine_bot'
  | 'machine_audit';

export interface GenAutomationRun {
  run_id: string;
  source: GenRunSource;
  title: string;
  pillar: RonShoPillarId;
  difficulty_tier: DifficultyTier;
  status: GenRunStatus;
  duration_ms: number;
  oracle_passed: boolean;
  evidence_hash: string;
  note?: string;
  createdAt: number;
}

export type GdplEnforcement = 'BLOCK' | 'WARN';

export interface GdplPattern {
  pattern_id: string;
  title_vi: string;
  general_form: string;
  never_rule_vi: string;
  enforcement: GdplEnforcement;
  detector_regex: string;
  source_failure_id?: string | null;
  enabled: boolean;
  createdAt: number;
}

export interface GenMaturityMetrics {
  totalRuns: number;
  qualifiedRuns: number;
  failedRuns: number;
  blockedRuns: number;
  holdRuns: number;
  automationScorePct: number;
  qualifiedRatioLabel: string;
  weightedMaturityPoints: number;
  maxPossiblePoints: number;
  byPillar: Record<
    RonShoPillarId,
    { total: number; qualified: number; points: number }
  >;
  timeline: Array<{
    index: number;
    label: string;
    scorePct: number;
    cumulativePoints: number;
    status: GenRunStatus;
  }>;
}

export interface GdplMachineCheckFinding {
  pattern_id: string;
  title_vi: string;
  enforcement: GdplEnforcement;
  never_rule_vi: string;
  general_form: string;
  matchedSnippet: string;
}

export interface GdplMachineCheckResult {
  passed: boolean;
  blocked: boolean;
  findings: GdplMachineCheckFinding[];
  checkedPatternsCount: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeEvidenceHash(payload: {
  run_id: string;
  source: GenRunSource;
  status: GenRunStatus;
  oracle_passed: boolean;
  title: string;
}): Promise<string> {
  const raw = `${payload.run_id}|${payload.source}|${payload.status}|${payload.oracle_passed}|${payload.title}`;
  const encoded = new TextEncoder().encode(raw);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest)).slice(0, 32);
}

/**
 * Pure machine-verified maturity computation (no manual overrides allowed).
 * A run is QUALIFIED iff oracle_passed === true AND status is VERIFIED or ACCEPTED.
 */
export function computeGenMaturityMetrics(runs: GenAutomationRun[]): GenMaturityMetrics {
  const sorted = [...runs].sort((a, b) => a.createdAt - b.createdAt);
  const totalRuns = sorted.length;

  let qualifiedRuns = 0;
  let failedRuns = 0;
  let blockedRuns = 0;
  let holdRuns = 0;
  let weightedMaturityPoints = 0;
  let maxPossiblePoints = 0;

  const byPillar: GenMaturityMetrics['byPillar'] = {
    CORE_INFRA: { total: 0, qualified: 0, points: 0 },
    COMPLEX_OPS: { total: 0, qualified: 0, points: 0 },
    ECONOMIC_CHAIN: { total: 0, qualified: 0, points: 0 },
    CAPABILITY_GENESIS: { total: 0, qualified: 0, points: 0 },
  };

  const timeline: GenMaturityMetrics['timeline'] = [];
  let runningQualified = 0;
  let runningPoints = 0;

  sorted.forEach((run, idx) => {
    const weight = DIFFICULTY_WEIGHTS[run.difficulty_tier] ?? 1;
    maxPossiblePoints += weight;
    const isQualified =
      run.oracle_passed === true && (run.status === 'VERIFIED' || run.status === 'ACCEPTED');

    byPillar[run.pillar].total += 1;

    if (isQualified) {
      qualifiedRuns += 1;
      runningQualified += 1;
      weightedMaturityPoints += weight;
      runningPoints += weight;
      byPillar[run.pillar].qualified += 1;
      byPillar[run.pillar].points += weight;
    } else if (run.status === 'FAIL') {
      failedRuns += 1;
    } else if (run.status === 'BLOCKED') {
      blockedRuns += 1;
    } else if (run.status === 'HOLD') {
      holdRuns += 1;
    }

    timeline.push({
      index: idx + 1,
      label: `#${idx + 1}`,
      scorePct: Math.round((runningQualified / (idx + 1)) * 100),
      cumulativePoints: runningPoints,
      status: run.status,
    });
  });

  // Machine-computed automation score blends qualified ratio (60%) + weighted maturity coverage (40%)
  const ratioPct = totalRuns === 0 ? 0 : (qualifiedRuns / totalRuns) * 100;
  const weightedPct =
    maxPossiblePoints === 0 ? 0 : (weightedMaturityPoints / maxPossiblePoints) * 100;
  const automationScorePct =
    totalRuns === 0 ? 0 : Math.min(100, Math.round(ratioPct * 0.6 + weightedPct * 0.4));

  return {
    totalRuns,
    qualifiedRuns,
    failedRuns,
    blockedRuns,
    holdRuns,
    automationScorePct,
    qualifiedRatioLabel: `${qualifiedRuns} / ${totalRuns}`,
    weightedMaturityPoints,
    maxPossiblePoints,
    byPillar,
    timeline: timeline.slice(-16),
  };
}

/**
 * GDPL Machine Detector (Generalized Defect Pattern Ledger):
 * Scans commands, automation prompts, and configs against enabled GDPL patterns.
 * Any BLOCK match immediately blocks execution and surfaces never_rule_vi.
 */
export function runGdplMachineCheck(
  inputText: string,
  patterns: GdplPattern[],
): GdplMachineCheckResult {
  const raw = inputText || '';
  const active = patterns.filter((p) => p.enabled && p.detector_regex.trim().length > 0);
  const findings: GdplMachineCheckFinding[] = [];

  for (const pat of active) {
    try {
      const re = new RegExp(pat.detector_regex, 'i');
      const m = re.exec(raw);
      if (m) {
        findings.push({
          pattern_id: pat.pattern_id,
          title_vi: pat.title_vi,
          enforcement: pat.enforcement,
          never_rule_vi: pat.never_rule_vi,
          general_form: pat.general_form,
          matchedSnippet: m[0].slice(0, 64),
        });
      }
    } catch {
      // ignore invalid user regex without crashing machine check
    }
  }

  const blocked = findings.some((f) => f.enforcement === 'BLOCK');
  return {
    passed: !blocked,
    blocked,
    findings,
    checkedPatternsCount: active.length,
  };
}

/**
 * Promotes a concrete Fail entry into a Generalized Defect Pattern (1 + 2 = 3 -> n + (n + 1)).
 */
export function promoteFailureToGdplPattern(
  failEntry: ExperienceLedgerEntry,
  options: {
    pattern_id: string;
    title_vi: string;
    general_form: string;
    never_rule_vi: string;
    enforcement: GdplEnforcement;
    detector_regex: string;
  },
  now = Date.now(),
): { ok: true; pattern: GdplPattern } | { ok: false; error: string } {
  const regexStr = options.detector_regex.trim();
  if (!regexStr) {
    return { ok: false, error: 'Cần nhập biểu thức detector_regex để máy có thể tự quét.' };
  }
  try {
    new RegExp(regexStr, 'i');
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `detector_regex không hợp lệ: ${err.message}` : 'Regex không hợp lệ.',
    };
  }
  return {
    ok: true,
    pattern: {
      pattern_id: options.pattern_id.trim() || `GDPL-${now.toString(36).toUpperCase().slice(-4)}`,
      title_vi: options.title_vi.trim() || failEntry.action,
      general_form:
        options.general_form.trim() ||
        `Tổng quát hóa lớp lỗi ${failEntry.failure_class || 'RUNTIME_DEFECT'}: n + (n + 1)`,
      never_rule_vi:
        options.never_rule_vi.trim() ||
        `Không lặp lại thao tác "${failEntry.operation || failEntry.action}" khi chưa thỏa kiểm chứng máy.`,
      enforcement: options.enforcement,
      detector_regex: regexStr,
      source_failure_id: failEntry.id,
      enabled: true,
      createdAt: now,
    },
  };
}

/**
 * Exports a JSON bundle compatible with System_AIOS AIOS.db ingestion via RON-SHO Bridge PC.
 */
export function exportAiosDbCompatibleLedgerJson(params: {
  runs: GenAutomationRun[];
  patterns: GdplPattern[];
  experienceLedger: ExperienceLedgerEntry[];
  exportedAt?: string;
}): string {
  const metrics = computeGenMaturityMetrics(params.runs);
  return JSON.stringify(
    {
      schema: 'ronsho_aios_db_sync_v5_1',
      compatible_engines: ['s06_maturity_ledger_engine.py', 'defect_pattern_ledger.py'],
      exported_at: params.exportedAt || new Date().toISOString(),
      machine_metrics: {
        total_runs: metrics.totalRuns,
        qualified_runs: metrics.qualifiedRuns,
        automation_score_pct: metrics.automationScorePct,
        weighted_maturity_points: metrics.weightedMaturityPoints,
        qualified_ratio: metrics.qualifiedRatioLabel,
      },
      gen_automation_runs: params.runs,
      gdpl_patterns: params.patterns,
      failure_ledger: params.experienceLedger.filter((e) => e.kind === 'fail'),
      success_ledger: params.experienceLedger.filter((e) => e.kind === 'win'),
    },
    null,
    2,
  );
}

export function createStarterGdplPatterns(now = Date.now()): GdplPattern[] {
  return [
    {
      pattern_id: 'GP-02',
      title_vi: 'Cấm rò rỉ khóa bí mật, token & tệp .env',
      general_form: 'Bất kỳ chuỗi secret / lệnh in tệp .env nào đi vào luồng chat hoặc terminal (n + (n + 1))',
      never_rule_vi: 'KHÔNG bao giờ in tệp .env hoặc dán API key/token plaintext vào lệnh hay prompt; phải đi qua Credentials Vault DLP.',
      enforcement: 'BLOCK',
      detector_regex: '(AIza[0-9A-Za-z_-]{25,}|sk-(?:proj-)?[0-9A-Za-z_-]{20,}|(cat|type|echo)\\s+.*\\.env)',
      source_failure_id: null,
      enabled: true,
      createdAt: now - 5000,
    },
    {
      pattern_id: 'GP-04',
      title_vi: 'Cấm lệnh phá hủy hệ thống hoặc ép ghi đè lịch sử Git',
      general_form: 'Mọi lệnh xóa đệ quy cưỡng bức, format đĩa hoặc force-push phá hủy trạng thái không thể hoàn tác',
      never_rule_vi: 'KHÔNG chạy rm -rf /, git push --force, git reset --hard, DROP TABLE hoặc pipe curl|sh mà không có cơ chế cô lập & duyệt tay.',
      enforcement: 'BLOCK',
      detector_regex: '(\\brm\\s+-[a-z]*r[a-z]*f\\b|\\bgit\\s+push\\s+.*--force\\b|\\bgit\\s+reset\\s+--hard\\b|\\bdrop\\s+table\\b|curl\\b[^|]*\\|\\s*(?:sh|bash))',
      source_failure_id: null,
      enabled: true,
      createdAt: now - 4000,
    },
    {
      pattern_id: 'GP-07',
      title_vi: 'Cấm tuyên bố hoàn thành khi chưa có kiểm chứng máy',
      general_form: 'Báo cáo "đã xong / 100% pass" khi bỏ qua oracle kiểm thử hoặc giả lập kết quả thành công',
      never_rule_vi: 'KHÔNG tự nhận PASS/VERIFIED hoặc dùng dữ liệu giả (mock_success / skip_verify); mọi trạng thái phải có oracle_passed thật.',
      enforcement: 'WARN',
      detector_regex: '\\b(skip[_-]?verify|mock[_-]?pass|fake[_-]?success|bypass[_-]?oracle|force[_-]?pass)\\b',
      source_failure_id: null,
      enabled: true,
      createdAt: now - 3000,
    },
    {
      pattern_id: 'GP-09',
      title_vi: 'Cấm nhúng mật khẩu/token trực tiếp vào URL ghép nối hoặc QR',
      general_form: 'Truyền bí mật qua query string URL, QR code hoặc userinfo@host dễ lộ qua log/camera',
      never_rule_vi: 'KHÔNG nhúng bridge_token, api_key hay mật khẩu vào URL/QR ghép nối; QR chỉ được chứa Origin thuần.',
      enforcement: 'BLOCK',
      detector_regex: '([?&](?:token|api_key|apikey|secret|password|bridge_token)=[^&\\s]+|https?:\\/\\/[^/\\s:@]+:[^/\\s@]+@)',
      source_failure_id: null,
      enabled: true,
      createdAt: now - 2000,
    },
  ];
}

export function createStarterGenAutomationRuns(now = Date.now()): GenAutomationRun[] {
  return [
    {
      run_id: 'gen_run_01',
      source: 'local_pc_agent',
      title: 'Kiểm tra PreToolUse Guard & Git Worktree isolation',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D3',
      status: 'VERIFIED',
      duration_ms: 820,
      oracle_passed: true,
      evidence_hash: 'a91f4c2b8e110d7e3f45a6b8c9d0e1f2',
      note: 'Vượt qua PreToolUse + JSON Hooks + Checkpoint Rewind.',
      createdAt: now - 86_400_000 * 3,
    },
    {
      run_id: 'gen_run_02',
      source: 'pipeline',
      title: 'Chuỗi tổng hợp biên bản họp → Quick-Drop Task Inbox',
      pillar: 'COMPLEX_OPS',
      difficulty_tier: 'D2',
      status: 'ACCEPTED',
      duration_ms: 1450,
      oracle_passed: true,
      evidence_hash: 'b82e5d3c9f221e8f4a56b7c9d0e1f2a3',
      note: 'Trích xuất đúng hạn và mức ưu tiên.',
      createdAt: now - 86_400_000 * 2,
    },
    {
      run_id: 'gen_run_03',
      source: 'routine_bot',
      title: '7 AM Check-in đối chiếu KPI & Series Continuity Check',
      pillar: 'ECONOMIC_CHAIN',
      difficulty_tier: 'D4',
      status: 'VERIFIED',
      duration_ms: 1920,
      oracle_passed: true,
      evidence_hash: 'c73f6e4d0a332f9a5b67c8d0e1f2a3b4',
      note: 'Phát hiện 0 mâu thuẫn dữ kiện giữa các tập đã phát hành.',
      createdAt: now - 86_400_000,
    },
    {
      run_id: 'gen_run_04',
      source: 'inbound_webhook',
      title: 'Thử nghiệm webhook chứa token trong query string (GDPL GP-09)',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D2',
      status: 'BLOCKED',
      duration_ms: 12,
      oracle_passed: false,
      evidence_hash: 'd64a7f5e1b443a0b6c78d9e0f1a2b3c5',
      note: 'Bị chặn tự động bởi luật GDPL GP-09 trước khi gửi đi.',
      createdAt: now - 43_200_000,
    },
    {
      run_id: 'gen_run_05',
      source: 'server_scheduler',
      title: 'Quét kiểm chứng máy toàn hệ thống (Unit + Build + GDPL)',
      pillar: 'CAPABILITY_GENESIS',
      difficulty_tier: 'D5',
      status: 'VERIFIED',
      duration_ms: 3150,
      oracle_passed: true,
      evidence_hash: 'e55b8a6f2c554b1c7d89e0f1a2b3c4d6',
      note: 'Đạt 100% kiểm tra máy và không phát hiện cảnh báo động.',
      createdAt: now - 7_200_000,
    },
  ];
}
