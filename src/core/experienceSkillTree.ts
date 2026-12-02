import type { KnowledgeQueueItem } from './customAgentsSeries';

export type RonShoPillarId =
  | 'CORE_INFRA'
  | 'COMPLEX_OPS'
  | 'ECONOMIC_CHAIN'
  | 'CAPABILITY_GENESIS';

export type DifficultyTier = 'D1' | 'D2' | 'D3' | 'D4' | 'D5';

export type SkillAutonomyLevel = 1 | 2 | 3 | 4 | 5;

export const DIFFICULTY_WEIGHTS: Readonly<Record<DifficultyTier, number>> = {
  D1: 1,
  D2: 2,
  D3: 5,
  D4: 10,
  D5: 20,
};

export const PILLAR_METADATA: Readonly<
  Record<RonShoPillarId, { id: RonShoPillarId; labelVi: string; shortDesc: string }>
> = {
  CORE_INFRA: {
    id: 'CORE_INFRA',
    labelVi: 'Hạ tầng Lõi (CORE_INFRA)',
    shortDesc: 'Bảo mật, Dexie/Cloud Sync, Bridge PC, Sandbox & độ ổn định vận hành.',
  },
  COMPLEX_OPS: {
    id: 'COMPLEX_OPS',
    labelVi: 'Vận hành Đa bước (COMPLEX_OPS)',
    shortDesc: 'Điều phối Multi-Bot, /swarm, Pipeline, Tài liệu & Automation.',
  },
  ECONOMIC_CHAIN: {
    id: 'ECONOMIC_CHAIN',
    labelVi: 'Chuỗi Giá trị & KPI (ECONOMIC_CHAIN)',
    shortDesc: 'Phân tích tài chính/KPI, Series Nội dung, đề xuất đối tác & tối ưu ROI.',
  },
  CAPABILITY_GENESIS: {
    id: 'CAPABILITY_GENESIS',
    labelVi: 'Kiến tạo Năng lực (CAPABILITY_GENESIS)',
    shortDesc: 'Tự học từ Chủ nhân, sinh kỹ năng mới, tự kiểm chứng và tự tiến hóa.',
  },
};

export const AUTONOMY_LEVEL_LABELS: Readonly<Record<SkillAutonomyLevel, string>> = {
  1: 'L1 · Hỏi mới làm',
  2: 'L2 · Cần hỗ trợ',
  3: 'L3 · Độc lập có duyệt',
  4: 'L4 · Vận hành thực tế',
  5: 'L5 · Tiền-AGI / Kiến tạo',
};

export interface ExperienceLedgerEntry {
  id: string;
  kind: 'fail' | 'win';
  signature: string;
  pillar: RonShoPillarId;
  difficulty_tier: DifficultyTier;
  skill_id: string;
  action: string;
  // Fail-specific fields
  failure_class?: string;
  operation?: string;
  error?: string;
  fix_level?: 1 | 2 | 3;
  root_cause?: string;
  // Win-specific fields
  speed_gain?: string;
  proven_success_path?: string;
  verification_oracle?: string;
  evidence_ref?: string;
  createdAt: number;
}

export interface SkillTreeNode {
  id: string;
  skill_id: string;
  title: string;
  pillar: RonShoPillarId;
  difficulty_tier: DifficultyTier;
  description: string;
  level: SkillAutonomyLevel;
  wins: number;
  fails: number;
  weightedPoints: number;
  nextLevelCriteria: string;
  updatedAt: number;
}

export interface SkillLevelEvaluation {
  level: SkillAutonomyLevel;
  label: string;
  wins: number;
  fails: number;
  winRatePct: number;
  weightedPoints: number;
  nextLevelCriteria: string;
  progressToNextPct: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes deterministic SHA-256 signature for Fail/Win deduplication & ledger integrity.
 */
export async function computeExperienceSignature(parts: {
  kind: 'fail' | 'win';
  skill_id: string;
  action: string;
  detail: string;
}): Promise<string> {
  const normalized = [
    parts.kind,
    parts.skill_id.trim().toLowerCase(),
    parts.action.trim().toLowerCase(),
    parts.detail.trim().toLowerCase(),
  ].join('|');
  const encoded = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function createFailLedgerEntry(
  params: {
    id: string;
    pillar: RonShoPillarId;
    difficulty_tier: DifficultyTier;
    skill_id: string;
    failure_class: string;
    operation: string;
    action: string;
    error: string;
    fix_level: 1 | 2 | 3;
    root_cause: string;
  },
  now = Date.now(),
): Promise<ExperienceLedgerEntry> {
  const signature = await computeExperienceSignature({
    kind: 'fail',
    skill_id: params.skill_id,
    action: params.action,
    detail: `${params.failure_class}:${params.operation}:${params.error}`,
  });
  return {
    id: params.id,
    kind: 'fail',
    signature,
    pillar: params.pillar,
    difficulty_tier: params.difficulty_tier,
    skill_id: params.skill_id,
    failure_class: params.failure_class.trim(),
    operation: params.operation.trim(),
    action: params.action.trim(),
    error: params.error.trim(),
    fix_level: params.fix_level,
    root_cause: params.root_cause.trim(),
    createdAt: now,
  };
}

export async function createWinLedgerEntry(
  params: {
    id: string;
    pillar: RonShoPillarId;
    difficulty_tier: DifficultyTier;
    skill_id: string;
    action: string;
    speed_gain: string;
    proven_success_path: string;
    verification_oracle: string;
    evidence_ref: string;
  },
  now = Date.now(),
): Promise<ExperienceLedgerEntry> {
  const signature = await computeExperienceSignature({
    kind: 'win',
    skill_id: params.skill_id,
    action: params.action,
    detail: `${params.proven_success_path}:${params.verification_oracle}`,
  });
  return {
    id: params.id,
    kind: 'win',
    signature,
    pillar: params.pillar,
    difficulty_tier: params.difficulty_tier,
    skill_id: params.skill_id,
    action: params.action.trim(),
    speed_gain: params.speed_gain.trim(),
    proven_success_path: params.proven_success_path.trim(),
    verification_oracle: params.verification_oracle.trim(),
    evidence_ref: params.evidence_ref.trim(),
    createdAt: now,
  };
}

/**
 * Owner-Experience Learning:
 * Converts owner's direct edit, inline comment ("Add Comment"), or Human Takeover
 * into a structured Knowledge Approval Queue candidate so the AI adapts to owner's standards.
 */
export function extractOwnerLearningCandidate(
  params: {
    id: string;
    agentId?: string;
    agentName?: string;
    triggerKind: 'direct_edit' | 'inline_comment' | 'human_takeover';
    contextTitle: string;
    ownerInstruction: string;
    excerpt?: string;
  },
  now = Date.now(),
): KnowledgeQueueItem {
  const cleanInst = params.ownerInstruction.trim();
  const prefix =
    params.triggerKind === 'inline_comment'
      ? `[Bài học từ Chủ nhân · Ghi chú sửa "${params.contextTitle}"]`
      : params.triggerKind === 'human_takeover'
        ? `[Bài học từ Chủ nhân · Human Takeover "${params.contextTitle}"]`
        : `[Bài học từ Chủ nhân · Chỉnh sửa trực tiếp "${params.contextTitle}"]`;

  const excerptNote = params.excerpt?.trim()
    ? ` (Đoạn mẫu: "${params.excerpt.trim().slice(0, 72)}")`
    : '';

  return {
    id: params.id,
    agentId: params.agentId || 'agent_architect',
    agentName: params.agentName || 'Kiến trúc sư RON-SHO',
    source: 'auto_extract',
    ruleText: `${prefix} ${cleanInst}${excerptNote}`,
    tier: params.triggerKind === 'human_takeover' ? 'episodic' : 'core_identity',
    status: 'pending',
    createdAt: now,
  };
}

/**
 * Machine-evaluated Spec Skill Tree autonomy progression (L1 -> L5).
 * Requires verified Win evidence with weighted difficulty points and healthy Win/Fail ratio.
 */
export function evaluateSkillNodeLevel(
  node: Pick<SkillTreeNode, 'skill_id' | 'difficulty_tier'>,
  ledger: ExperienceLedgerEntry[],
): SkillLevelEvaluation {
  const related = ledger.filter((e) => e.skill_id === node.skill_id);
  const winsEntries = related.filter((e) => e.kind === 'win');
  const failsEntries = related.filter((e) => e.kind === 'fail');

  const wins = winsEntries.length;
  const fails = failsEntries.length;
  const total = wins + fails;
  const winRatePct = total === 0 ? 0 : Math.round((wins / total) * 100);

  // Only verified wins with an oracle/evidence contribute weighted maturity points
  const verifiedWins = winsEntries.filter(
    (w) => Boolean(w.verification_oracle?.trim()) && Boolean(w.evidence_ref?.trim()),
  );
  const weightedPoints = verifiedWins.reduce(
    (acc, w) => acc + (DIFFICULTY_WEIGHTS[w.difficulty_tier] ?? DIFFICULTY_WEIGHTS[node.difficulty_tier]),
    0,
  );
  const hasHighDifficultyWin = verifiedWins.some(
    (w) => w.difficulty_tier === 'D4' || w.difficulty_tier === 'D5',
  );

  let level: SkillAutonomyLevel = 1;
  let nextLevelCriteria = 'Cần ≥ 1 lượt Win có bằng chứng kiểm chứng để lên L2.';
  let progressToNextPct = 0;

  if (verifiedWins.length >= 6 && weightedPoints >= 45 && winRatePct >= 85 && hasHighDifficultyWin) {
    level = 5;
    nextLevelCriteria = 'Đã đạt đỉnh L5 Tiền-AGI / Kiến tạo · Tiếp tục duy trì tỷ lệ Win ≥ 85%.';
    progressToNextPct = 100;
  } else if (verifiedWins.length >= 4 && weightedPoints >= 20 && winRatePct >= 75) {
    level = 4;
    nextLevelCriteria = `Cần ≥ 6 Win kiểm chứng (hiện ${verifiedWins.length}/6), ≥ 45 điểm trọng số (${weightedPoints}/45), Win ≥ 85% và ≥ 1 Win mức D4–D5 để lên L5.`;
    progressToNextPct = Math.min(99, Math.round((weightedPoints / 45) * 100));
  } else if (verifiedWins.length >= 2 && weightedPoints >= 8 && winRatePct >= 65) {
    level = 3;
    nextLevelCriteria = `Cần ≥ 4 Win kiểm chứng (hiện ${verifiedWins.length}/4), ≥ 20 điểm trọng số (${weightedPoints}/20) và Win ≥ 75% để lên L4.`;
    progressToNextPct = Math.min(99, Math.round((weightedPoints / 20) * 100));
  } else if (verifiedWins.length >= 1 && weightedPoints >= 2) {
    level = 2;
    nextLevelCriteria = `Cần ≥ 2 Win kiểm chứng (hiện ${verifiedWins.length}/2), ≥ 8 điểm trọng số (${weightedPoints}/8) và Win ≥ 65% để lên L3.`;
    progressToNextPct = Math.min(99, Math.round((weightedPoints / 8) * 100));
  } else {
    level = 1;
    progressToNextPct = Math.min(95, Math.round((weightedPoints / 2) * 100));
  }

  return {
    level,
    label: AUTONOMY_LEVEL_LABELS[level],
    wins,
    fails,
    winRatePct,
    weightedPoints,
    nextLevelCriteria,
    progressToNextPct,
  };
}

export function hydrateSkillTreeWithLedger(
  nodes: SkillTreeNode[],
  ledger: ExperienceLedgerEntry[],
  now = Date.now(),
): SkillTreeNode[] {
  return nodes.map((node) => {
    const ev = evaluateSkillNodeLevel(node, ledger);
    return {
      ...node,
      level: ev.level,
      wins: ev.wins,
      fails: ev.fails,
      weightedPoints: ev.weightedPoints,
      nextLevelCriteria: ev.nextLevelCriteria,
      updatedAt: now,
    };
  });
}

export function createStarterSkillTreeNodes(now = Date.now()): SkillTreeNode[] {
  return [
    {
      id: 'st_core_bridge_guard',
      skill_id: 'bridge_guard_exec',
      title: 'Thực thi Bridge PC an toàn (PreToolUse + HMAC)',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D3',
      description: 'Kiểm soát lệnh cục bộ theo 2 núm Sandbox/Approval, JSON Hooks và Checkpoint Rewind.',
      level: 3,
      wins: 2,
      fails: 0,
      weightedPoints: 10,
      nextLevelCriteria: 'Cần ≥ 4 Win kiểm chứng và ≥ 20 điểm trọng số để lên L4.',
      updatedAt: now,
    },
    {
      id: 'st_core_dlp_vault',
      skill_id: 'secret_dlp_vault',
      title: 'Phòng chống rò rỉ bí mật (Transcript Guard & Vault DLP)',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D4',
      description: 'Tự động phát hiện API key/JWT/mật khẩu trong chat, đẩy vào Vault và che khi sao lưu.',
      level: 3,
      wins: 2,
      fails: 0,
      weightedPoints: 20,
      nextLevelCriteria: 'Cần ≥ 4 Win kiểm chứng để lên L4.',
      updatedAt: now,
    },
    {
      id: 'st_ops_foreman_swarm',
      skill_id: 'multi_bot_foreman',
      title: 'Điều phối Đội Bot & /swarm Subagents',
      pillar: 'COMPLEX_OPS',
      difficulty_tier: 'D4',
      description: 'Tách nhiệm vụ song song cho ≤ 3 Bot chuyên môn, phản biện chéo và tổng hợp báo cáo.',
      level: 2,
      wins: 1,
      fails: 0,
      weightedPoints: 10,
      nextLevelCriteria: 'Cần ≥ 2 Win kiểm chứng để lên L3.',
      updatedAt: now,
    },
    {
      id: 'st_ops_meeting_transform',
      skill_id: 'meeting_notes_ops',
      title: 'Biến đổi Biên bản Họp → Việc làm & Tài liệu',
      pillar: 'COMPLEX_OPS',
      difficulty_tier: 'D2',
      description: 'Áp dụng 12 mẫu biến đổi biên bản, trích xuất Quick-Drop Task Inbox đúng hạn và ưu tiên.',
      level: 2,
      wins: 1,
      fails: 0,
      weightedPoints: 2,
      nextLevelCriteria: 'Cần ≥ 2 Win kiểm chứng và ≥ 8 điểm trọng số để lên L3.',
      updatedAt: now,
    },
    {
      id: 'st_econ_series_continuity',
      skill_id: 'series_campaign_studio',
      title: 'Sản xuất Series Nội dung Đa tập & Giữ mạch Voice DNA',
      pillar: 'ECONOMIC_CHAIN',
      difficulty_tier: 'D3',
      description: 'Kiểm tra nhất quán sự kiện giữa các tập, sinh Auto-Brief tập kế tiếp và Repurpose đa kênh.',
      level: 2,
      wins: 1,
      fails: 0,
      weightedPoints: 5,
      nextLevelCriteria: 'Cần ≥ 2 Win kiểm chứng và ≥ 8 điểm trọng số để lên L3.',
      updatedAt: now,
    },
    {
      id: 'st_econ_kpi_decision',
      skill_id: 'gp07_kpi_audit',
      title: 'Phản biện Quyết định KPI & Ngân sách theo GP-07',
      pillar: 'ECONOMIC_CHAIN',
      difficulty_tier: 'D4',
      description: 'Đánh giá ma trận rủi ro, đối chiếu mục tiêu Quý bằng Focus Filter trước khi chốt phương án.',
      level: 1,
      wins: 0,
      fails: 0,
      weightedPoints: 0,
      nextLevelCriteria: 'Cần ≥ 1 Win có bằng chứng kiểm chứng để lên L2.',
      updatedAt: now,
    },
    {
      id: 'st_gen_owner_learning',
      skill_id: 'owner_experience_loop',
      title: 'Học từ Kinh nghiệm Chủ nhân & Nâng cấp GDPL',
      pillar: 'CAPABILITY_GENESIS',
      difficulty_tier: 'D5',
      description: 'Trích xuất bài học từ sửa tay, ghi chú sửa và Human Takeover; nâng lỗi Fail thành luật GDPL.',
      level: 2,
      wins: 1,
      fails: 0,
      weightedPoints: 20,
      nextLevelCriteria: 'Cần ≥ 2 Win kiểm chứng để lên L3.',
      updatedAt: now,
    },
  ];
}

export function createStarterExperienceLedger(now = Date.now()): ExperienceLedgerEntry[] {
  return [
    {
      id: 'exp_win_bridge_1',
      kind: 'win',
      signature: 'seed_win_bridge_guard_01',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D3',
      skill_id: 'bridge_guard_exec',
      action: 'Chặn lệnh phá hủy rm -rf và tạo Checkpoint Rewind trước thao tác ghi',
      speed_gain: 'Nhanh hơn 3.2x so với kiểm tra thủ công',
      proven_success_path: 'PreToolUse Guard -> JSON Hooks -> Checkpoint -> HMAC Receipt',
      verification_oracle: 'src/core/localPcAgent.test.ts PASS',
      evidence_ref: 'unit-test:localPcAgent',
      createdAt: now - 3_600_000 * 6,
    },
    {
      id: 'exp_win_dlp_1',
      kind: 'win',
      signature: 'seed_win_dlp_vault_01',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D4',
      skill_id: 'secret_dlp_vault',
      action: 'Chặn dán API key vào khung chat và chuyển tự động vào Credentials Vault',
      speed_gain: '0 giây rò rỉ dữ liệu',
      proven_success_path: 'detectTranscriptSecrets -> Vault Put -> Redact Draft',
      verification_oracle: 'src/core/securityGovernanceV5.test.ts PASS',
      evidence_ref: 'unit-test:securityGovernanceV5',
      createdAt: now - 3_600_000 * 5,
    },
    {
      id: 'exp_win_swarm_1',
      kind: 'win',
      signature: 'seed_win_swarm_01',
      pillar: 'COMPLEX_OPS',
      difficulty_tier: 'D4',
      skill_id: 'multi_bot_foreman',
      action: 'Khởi chạy 3 Subagent song song trong Git Worktree và gộp kết quả sạch',
      speed_gain: 'Tiết kiệm ~25 phút rà soát chéo',
      proven_success_path: 'spawnSwarmSubagents -> worktree isolate -> mergeSwarmResults',
      verification_oracle: 'Playwright Chromium V5 /swarm PASS',
      evidence_ref: 'e2e:local-pc-swarm',
      createdAt: now - 3_600_000 * 4,
    },
    {
      id: 'exp_win_series_1',
      kind: 'win',
      signature: 'seed_win_series_01',
      pillar: 'ECONOMIC_CHAIN',
      difficulty_tier: 'D3',
      skill_id: 'series_campaign_studio',
      action: 'Phát hiện mâu thuẫn dữ kiện giữa Tập 1 và Tập 3 bằng Continuity Check',
      speed_gain: 'Tự động phát hiện < 50ms',
      proven_success_path: 'checkSeriesContinuity -> compare keyFacts & hardGuardrails',
      verification_oracle: 'src/core/customAgentsSeries.test.ts PASS',
      evidence_ref: 'unit-test:customAgentsSeries',
      createdAt: now - 3_600_000 * 3,
    },
    {
      id: 'exp_fail_sample_1',
      kind: 'fail',
      signature: 'seed_fail_debounce_race_01',
      pillar: 'CAPABILITY_GENESIS',
      difficulty_tier: 'D3',
      skill_id: 'owner_experience_loop',
      failure_class: 'STATE_SYNC_RACE',
      operation: 'ChatComposer.secretGuardSaveVault',
      action: 'Che bí mật sau khi await IndexedDB bị bộ hẹn giờ nháp 280ms ghi đè',
      error: 'localDraft bị hoàn nguyên chuỗi gốc sau khi lưu Vault',
      fix_level: 2,
      root_cause: 'Cập nhật UI state sau lệnh await thay vì hủy timer và cập nhật đồng bộ trước',
      createdAt: now - 3_600_000 * 2,
    },
    {
      id: 'exp_win_owner_1',
      kind: 'win',
      signature: 'seed_win_owner_loop_01',
      pillar: 'CAPABILITY_GENESIS',
      difficulty_tier: 'D5',
      skill_id: 'owner_experience_loop',
      action: 'Áp dụng bài học từ kiểm chứng thực tế để xử lý triệt để race condition draft',
      speed_gain: 'Xử lý tức thì < 1ms',
      proven_success_path: 'Sync setLocalDraft -> cancel persistTimer -> async Vault Put',
      verification_oracle: 'Playwright Chromium V5 Secret Guard Assertion PASS',
      evidence_ref: 'e2e:secret-guard-redacted',
      createdAt: now - 3_600_000,
    },
  ];
}
