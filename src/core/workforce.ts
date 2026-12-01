import type { AiRole, AppSettings } from './types';

/* -------------------------------------------------------------------------- */
/* RON-SHO v0.4 — One-App Workforce Experience (Pure Logic, Zero Duplication) */
/* Reuses existing AiRole (db.roles), Pipelines, Arena & Audit Logs           */
/* -------------------------------------------------------------------------- */

export type SpecialistLifecycle =
  | 'role_template'
  | 'configured_role'
  | 'bound_executor'
  | 'active_worker'
  | 'verified_performance';

export type RuntimeBindingKind =
  | 'prompt_role_only'
  | 'gemini_api'
  | 'bridge_pc'
  | 'ollama_local';

export interface SpecialistProfile {
  roleId: string; // Foreign key to existing db.roles (AiRole)
  job: string;
  antiJob: string;
  inputs: string[];
  outputs: string[];
  requiredSkills: string[];
  allowedTools: string[];
  authorityScope: string;
  expectedAcceptance: string;
  lifecycle: SpecialistLifecycle;
  runtimeBinding: RuntimeBindingKind;
  suspended: boolean;
  verifiedOutcomesCount: number;
  updatedAt: number;
}

export interface SpecialistMatchResult {
  matched: boolean;
  role: AiRole | null;
  profile: SpecialistProfile | null;
  score: number;
  rationale: string;
  gapSummary: string | null;
  runtimeReady: boolean;
}

export interface RecruiterProposal {
  id: string;
  demand: string;
  proposedName: string;
  description: string;
  systemPrompt: string;
  job: string;
  antiJob: string;
  inputs: string[];
  outputs: string[];
  requiredSkills: string[];
  allowedTools: string[];
  authorityScope: string;
  expectedAcceptance: string;
  lifecycle: 'role_template'; // Never claims bound_executor or active_worker before binding!
  gapReason: string;
  essentialQuestions: string[];
  createdAt: number;
}

export type WorkforceAssignmentStatus =
  | 'PENDING_APPROVAL'
  | 'ASSIGNED'
  | 'RUNNING'
  | 'BLOCKED'
  | 'NOT_RUN'
  | 'DONE'
  | 'VERIFIED'
  | 'HANDED_OFF'
  | 'REPLACED';

export interface WorkforceAssignment {
  id: string;
  workId: string; // Marked SANDBOX unless issued by canonical authority
  demand: string;
  roleId: string;
  specialistName: string;
  status: WorkforceAssignmentStatus;
  receipt: {
    id: string;
    executor: string;
    timestamp: number;
    evidenceNote: string;
  } | null;
  outputSummary: string | null;
  artifactId: string | null;
  artifactVersion: number | null;
  checkpointStep: number;
  completedSideEffects: string[];
  failureReason: string | null;
  recoveryAction: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface WorkforceHandoff {
  id: string;
  assignmentId: string;
  fromRoleId: string;
  fromName: string;
  toRoleId: string;
  toName: string;
  sourceWorkId: string;
  sourceContext: string;
  artifactId: string | null;
  artifactVersion: number | null;
  remainingWork: string;
  recipientReadBack: string | null;
  confirmedAt: number | null;
  createdAt: number;
}

export interface WorkforceAudition {
  id: string;
  demandInput: string;
  frozenRubric: string[];
  budgetNote: string;
  leftRoleId: string;
  leftName: string;
  rightRoleId: string;
  rightName: string;
  leftOutput: string;
  rightOutput: string;
  verifierMode: 'INDEPENDENT_ACTOR' | 'SELF_CHECK_ONLY';
  evidenceNote: string;
  createdAt: number;
}

export type FailureAttributionKind =
  | 'worker_defect'
  | 'test_defect'
  | 'missing_context'
  | 'quota_provider'
  | 'permission_error'
  | 'orchestration_failure';

export type AuditorRecommendation = 'keep' | 'train' | 'reassign' | 'replace' | 'fix_infrastructure';

export interface AuditorEvaluation {
  id: string;
  assignmentId: string;
  roleId: string;
  attribution: FailureAttributionKind;
  penalizeWorker: boolean;
  recommendation: AuditorRecommendation;
  rationale: string;
  evidenceRef: string;
  createdAt: number;
}

export interface PendingWorkforceApproval {
  id: string;
  kind: 'recruit_candidate' | 'replace_worker' | 'suspend_assignment';
  title: string;
  summary: string;
  status: 'pending' | 'approved' | 'rejected';
  proposal?: RecruiterProposal;
  replacement?: {
    oldAssignmentId: string;
    oldRoleId: string;
    newRoleId: string;
    newSpecialistName: string;
    preservedArtifactId: string | null;
    preservedCheckpointStep: number;
    completedSideEffects: string[];
    reason: string;
  };
  createdAt: number;
  decidedAt?: number;
}

export interface WorkforceWorkspaceRecord {
  id: 'primary';
  profiles: Record<string, SpecialistProfile>;
  assignments: WorkforceAssignment[];
  handoffs: WorkforceHandoff[];
  auditions: WorkforceAudition[];
  evaluations: AuditorEvaluation[];
  pendingApprovals: PendingWorkforceApproval[];
  updatedAt: number;
}

export interface WorkforceRuntimeCheck {
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  bridgeConnected: boolean | null;
  isOnline: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function normVi(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export const LIFECYCLE_LABELS: Record<SpecialistLifecycle, string> = {
  role_template: 'Mẫu vai trò (Template)',
  configured_role: 'Vai trò đã cấu hình (Prompt Role)',
  bound_executor: 'Đã gắn bộ thực thi',
  active_worker: 'Đang thực thi',
  verified_performance: 'Đã kiểm chứng hiệu quả',
};

export function deriveDefaultProfileForRole(role: AiRole): SpecialistProfile {
  const text = normVi(`${role.name} ${role.description} ${role.systemPrompt}`);
  const isCritic = text.includes('phan bien') || text.includes('rui ro') || text.includes('gp-07');
  const isCoder = text.includes('code') || text.includes('ky su') || text.includes('dev');
  const isWriter = text.includes('viet') || text.includes('noi dung') || text.includes('tai lieu');

  return {
    roleId: role.id,
    job: role.description || `Thực hiện chuyên môn theo vai trò ${role.name}`,
    antiJob:
      'Không tự thực hiện hành động ngoài phạm vi được cấp quyền; không tự chấp nhận kết quả thay con người.',
    inputs: ['Yêu cầu công việc (Demand)', 'Ngữ cảnh trang tài liệu / nguồn Notebook liên quan'],
    outputs: [
      isCritic
        ? 'Báo cáo phản biện lỗ hổng logic & khuyến nghị khắc phục'
        : isCoder
          ? 'Mã nguồn / Artifact kèm kiểm tra rủi ro'
          : isWriter
            ? 'Tài liệu Markdown cấu trúc rõ ràng'
            : 'Phân tích & đầu ra thực thi theo đúng mục tiêu',
    ],
    requiredSkills: isCritic
      ? ['[05] Kiểm định QA & Phản biện GP-07']
      : isCoder
        ? ['[03] Sáng tạo Tài liệu & Artifact']
        : ['[01] Định tuyến Nhu cầu & Khởi tạo'],
    allowedTools: ['Đọc ngữ cảnh trang cục bộ', 'Tạo bản nháp tài liệu / Artifact (chờ duyệt)'],
    authorityScope: 'Phạm vi sandbox cục bộ — mọi hành động ra ngoài yêu cầu biên nhận phê duyệt',
    expectedAcceptance: 'Con người đối chiếu đầu ra thực tế với tiêu chí nhiệm vụ trước khi ACCEPT',
    lifecycle: 'configured_role',
    runtimeBinding: 'prompt_role_only',
    suspended: false,
    verifiedOutcomesCount: 0,
    updatedAt: role.createdAt,
  };
}

export function isRuntimeReadyForWorkforce(runtime: WorkforceRuntimeCheck): {
  ready: boolean;
  reason?: string;
  recoveryAction?: string;
  executorLabel: string;
} {
  if (runtime.settings.activeProvider === 'gemini') {
    if (!runtime.isOnline) {
      return {
        ready: false,
        reason: 'Trình duyệt đang ngoại tuyến nên không thể gọi Gemini Cloud.',
        recoveryAction: 'Khôi phục kết nối mạng hoặc chuyển sang nhà cung cấp Ollama Local trong Cài đặt.',
        executorLabel: 'Gemini Cloud (Offline)',
      };
    }
    const hasKey =
      runtime.serverGeminiConfigured || Boolean(runtime.settings.geminiApiKey.trim());
    if (!hasKey) {
      return {
        ready: false,
        reason: 'Chưa cấu hình Gemini API Key (máy chủ và BYOK đều trống).',
        recoveryAction: 'Mở Cài đặt -> nhập Gemini API Key để kích hoạt thực thi thật.',
        executorLabel: 'Gemini Cloud (Chưa cấu hình)',
      };
    }
    return { ready: true, executorLabel: 'Gemini Cloud Gateway' };
  }

  if (runtime.settings.activeProvider === 'bridge') {
    if (!runtime.settings.bridgeBaseUrl.trim() || runtime.bridgeConnected !== true) {
      return {
        ready: false,
        reason: 'RON-SHO Bridge PC chưa kết nối hoặc chưa cấu hình URL hợp lệ.',
        recoveryAction: 'Mở Cài đặt -> kiểm tra kết nối RON-SHO Bridge PC trước khi phân công.',
        executorLabel: 'RON-SHO Bridge PC (Chưa kết nối)',
      };
    }
    return { ready: true, executorLabel: 'RON-SHO Bridge PC' };
  }

  if (!runtime.settings.ollamaBaseUrl.trim()) {
    return {
      ready: false,
      reason: 'Chưa cấu hình địa chỉ máy chủ Ollama Local.',
      recoveryAction: 'Mở Cài đặt -> nhập URL Ollama Local (mặc định http://localhost:11434).',
      executorLabel: 'Ollama Local (Chưa cấu hình)',
    };
  }
  return { ready: true, executorLabel: `Ollama (${runtime.settings.ollamaModel || 'llama3.2'})` };
}

/* -------------------------------------------------------------------------- */
/* A01: Match Eligible Existing Specialist Before Recruiting                  */
/* -------------------------------------------------------------------------- */

const VI_STOP_WORDS = new Set([
  'cho',
  'cua',
  'cac',
  'voi',
  'theo',
  'mot',
  'nhung',
  'trong',
  'nay',
  'hay',
  'can',
  'lam',
  'giup',
  'toi',
  'cung',
  'nhu',
  'khi',
  'vao',
  'tu',
  'va',
]);

export function matchSpecialistForDemand(
  demand: string,
  roles: AiRole[],
  profiles: Record<string, SpecialistProfile>,
  runtime: WorkforceRuntimeCheck,
): SpecialistMatchResult {
  const tokens = Array.from(
    new Set(
      normVi(demand)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !VI_STOP_WORDS.has(t)),
    ),
  );
  const rt = isRuntimeReadyForWorkforce(runtime);

  let best: { role: AiRole; profile: SpecialistProfile; score: number; hits: string[] } | null =
    null;

  for (const role of roles) {
    const profile = profiles[role.id] ?? deriveDefaultProfileForRole(role);
    if (profile.suspended) continue;

    const haystackWords = new Set(
      normVi(
        `${role.name} ${role.description} ${role.systemPrompt} ${profile.job} ${profile.requiredSkills.join(' ')}`,
      )
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !VI_STOP_WORDS.has(w)),
    );
    const hits = tokens.filter((t) => haystackWords.has(t));
    let score = hits.length * 15;
    if (hits.length > 0 && profile.verifiedOutcomesCount > 0) score += 12;
    if (hits.length > 0 && profile.lifecycle === 'verified_performance') score += 10;

    if (!best || score > best.score) {
      best = { role, profile, score, hits };
    }
  }

  if (best && best.score >= 30) {
    return {
      matched: true,
      role: best.role,
      profile: best.profile,
      score: best.score,
      rationale: `Khớp chuyên môn hiện hữu "${best.role.name}" (từ khóa khớp: ${best.hits.slice(0, 4).join(', ')}${best.profile.verifiedOutcomesCount > 0 ? ` · ${best.profile.verifiedOutcomesCount} kết quả đã kiểm chứng` : ''}). Tái sử dụng nhân sự sẵn có, không tuyển thừa.`,
      gapSummary: null,
      runtimeReady: rt.ready,
    };
  }

  return {
    matched: false,
    role: null,
    profile: null,
    score: best?.score ?? 0,
    rationale: 'Không tìm thấy chuyên gia hiện hữu phù hợp trực tiếp với yêu cầu này.',
    gapSummary: `Thiếu nhân sự chuyên biệt cho yêu cầu: "${demand.trim()}". Có thể đề xuất Recruiter tạo bản nháp ứng viên với quyền tối thiểu.`,
    runtimeReady: rt.ready,
  };
}

/* -------------------------------------------------------------------------- */
/* A02 / A03: Recruiter Least-Privilege Proposal (Requires Human Approval)    */
/* -------------------------------------------------------------------------- */

export function draftRecruiterProposal(params: {
  demand: string;
  gapReason: string;
  now?: number;
}): RecruiterProposal {
  const now = params.now ?? Date.now();
  const cleanDemand = params.demand.trim();
  const shortTopic = cleanDemand.slice(0, 42);

  return {
    id: `recruit_${now}`,
    demand: cleanDemand,
    proposedName: `Chuyên gia ${shortTopic}`,
    description: `Xử lý chuyên sâu phạm vi: ${cleanDemand}`,
    systemPrompt: `Bạn đảm nhiệm đúng vai trò chuyên gia cho mục tiêu: ${cleanDemand}. Luôn nêu rõ giả định, bằng chứng và giới hạn. Không vượt phạm vi quyền được giao.`,
    job: `Thực hiện và kiểm tra chất lượng công việc trong phạm vi: ${cleanDemand}`,
    antiJob:
      'Không tự gọi dịch vụ trả phí, không sửa dữ liệu ngoài tài liệu được chỉ định, không tự đánh dấu ACCEPTED thay con người.',
    inputs: ['Mục tiêu cụ thể & tiêu chí đầu ra', 'Tài liệu / nguồn liên quan trong Workspace'],
    outputs: ['Bản nháp kết quả hoặc Artifact kèm bằng chứng kiểm tra'],
    requiredSkills: ['Phân tích chuyên sâu đúng miền nhiệm vụ', 'Kiểm tra chất lượng trước bàn giao'],
    allowedTools: ['Đọc ngữ cảnh cục bộ', 'Đề xuất chỉnh sửa tài liệu có hoàn tác (Undo)'],
    authorityScope: 'Quyền tối thiểu (Least-privilege sandbox) — chưa gắn bộ thực thi tự động',
    expectedAcceptance: 'Con người duyệt bản nháp, đối chiếu tiêu chí và xác nhận ACCEPT',
    lifecycle: 'role_template',
    gapReason: params.gapReason,
    essentialQuestions: [
      'Đầu ra cuối cùng cần lưu thành trang tài liệu Markdown hay Artifact kiểm thử?',
      'Có giới hạn tài liệu hoặc nguồn dữ liệu nào bắt buộc phải bám sát không?',
    ],
    createdAt: now,
  };
}

/* -------------------------------------------------------------------------- */
/* A04 / A09: Fail-Right Preflight Before Assignment Dispatch                 */
/* -------------------------------------------------------------------------- */

export function preflightWorkforceDispatch(
  role: AiRole | null,
  profile: SpecialistProfile | null,
  runtime: WorkforceRuntimeCheck,
): { ok: true; executorLabel: string } | { ok: false; status: 'BLOCKED' | 'NOT_RUN'; reason: string; recoveryAction: string } {
  if (!role || !profile) {
    return {
      ok: false,
      status: 'BLOCKED',
      reason: 'Chưa chọn chuyên gia hợp lệ để phân công.',
      recoveryAction: 'Chọn một vai trò từ Đội AI hoặc duyệt ứng viên mới trước khi giao việc.',
    };
  }
  if (profile.suspended) {
    return {
      ok: false,
      status: 'BLOCKED',
      reason: `Vai trò "${role.name}" đang ở trạng thái tạm ngưng (Suspended).`,
      recoveryAction: 'Kích hoạt lại vai trò hoặc phân công sang chuyên gia khác.',
    };
  }
  const rt = isRuntimeReadyForWorkforce(runtime);
  if (!rt.ready) {
    return {
      ok: false,
      status: 'NOT_RUN',
      reason: rt.reason || 'Runtime thực thi không khả dụng.',
      recoveryAction: rt.recoveryAction || 'Kiểm tra cấu hình nhà cung cấp AI trong Cài đặt.',
    };
  }
  return { ok: true, executorLabel: rt.executorLabel };
}

/* -------------------------------------------------------------------------- */
/* A07: Auditor Failure Attribution (Infra Fault != Worker Incompetence)      */
/* -------------------------------------------------------------------------- */

export function attributeExecutionFailure(params: {
  assignmentId: string;
  roleId: string;
  errorMessage: string;
  missingContext?: boolean;
  now?: number;
}): AuditorEvaluation {
  const now = params.now ?? Date.now();
  const raw = params.errorMessage.toLowerCase();

  let attribution: FailureAttributionKind = 'worker_defect';
  let penalizeWorker = true;
  let recommendation: AuditorRecommendation = 'train';
  let rationale = 'Lỗi xuất phát từ chất lượng lập luận/đầu ra của vai trò trên đúng ngữ cảnh được cấp.';

  if (
    raw.includes('failed to fetch') ||
    raw.includes('network') ||
    raw.includes('offline') ||
    raw.includes('quota') ||
    raw.includes('429') ||
    raw.includes('api key') ||
    raw.includes('not_run') ||
    raw.includes('timeout') ||
    raw.includes('econnrefused')
  ) {
    attribution = 'quota_provider';
    penalizeWorker = false;
    recommendation = 'fix_infrastructure';
    rationale =
      'Lỗi thuộc hạ tầng / mạng / hạn mức nhà cung cấp AI. KHÔNG đánh giá kém năng lực chuyên gia.';
  } else if (
    raw.includes('403') ||
    raw.includes('permission') ||
    raw.includes('approval_required') ||
    raw.includes('quyen') ||
    raw.includes('forbidden')
  ) {
    attribution = 'permission_error';
    penalizeWorker = false;
    recommendation = 'fix_infrastructure';
    rationale = 'Lỗi do thiếu quyền hoặc thiếu biên nhận phê duyệt. KHÔNG phạt chuyên gia.';
  } else if (params.missingContext || raw.includes('thieu ngu canh') || raw.includes('missing context')) {
    attribution = 'missing_context';
    penalizeWorker = false;
    recommendation = 'keep';
    rationale = 'Thiếu tài liệu ngữ cảnh đầu vào. Cần bổ sung nguồn vào Context Basket thay vì thay chuyên gia.';
  } else if (raw.includes('pipeline') || raw.includes('orchestr') || raw.includes('checkpoint')) {
    attribution = 'orchestration_failure';
    penalizeWorker = false;
    recommendation = 'fix_infrastructure';
    rationale = 'Lỗi điều phối quy trình/checkpoint. KHÔNG đánh giá lỗi năng lực chuyên gia.';
  }

  return {
    id: `aud_${now}`,
    assignmentId: params.assignmentId,
    roleId: params.roleId,
    attribution,
    penalizeWorker,
    recommendation,
    rationale,
    evidenceRef: `err:${params.errorMessage.slice(0, 80)}`,
    createdAt: now,
  };
}

/* -------------------------------------------------------------------------- */
/* A05 & A08: Structured Handoff & Safe Replacement With Checkpoint Continuity*/
/* -------------------------------------------------------------------------- */

export function buildSpecialistHandoff(params: {
  assignment: WorkforceAssignment;
  fromRole: AiRole;
  toRole: AiRole;
  sourceContext: string;
  remainingWork: string;
  now?: number;
}): WorkforceHandoff {
  const now = params.now ?? Date.now();
  return {
    id: `hoff_${now}`,
    assignmentId: params.assignment.id,
    fromRoleId: params.fromRole.id,
    fromName: params.fromRole.name,
    toRoleId: params.toRole.id,
    toName: params.toRole.name,
    sourceWorkId: params.assignment.workId,
    sourceContext: params.sourceContext.trim() || params.assignment.demand,
    artifactId: params.assignment.artifactId,
    artifactVersion: params.assignment.artifactVersion,
    remainingWork: params.remainingWork.trim() || 'Tiếp nhận checkpoint và hoàn tất bước kế tiếp.',
    recipientReadBack: null,
    confirmedAt: null,
    createdAt: now,
  };
}

export function buildReplacementApproval(params: {
  oldAssignment: WorkforceAssignment;
  newRole: AiRole;
  reason: string;
  now?: number;
}): PendingWorkforceApproval {
  const now = params.now ?? Date.now();
  return {
    id: `appr_repl_${now}`,
    kind: 'replace_worker',
    title: `Thay phân công: ${params.oldAssignment.specialistName} → ${params.newRole.name}`,
    summary: `Tạm ngưng phân công cũ (KHÔNG xóa tài khoản, tài sản hay lịch sử), chuyển giao checkpoint #${params.oldAssignment.checkpointStep} cùng ${params.oldAssignment.completedSideEffects.length} tác vụ đã hoàn tất sang "${params.newRole.name}".`,
    status: 'pending',
    replacement: {
      oldAssignmentId: params.oldAssignment.id,
      oldRoleId: params.oldAssignment.roleId,
      newRoleId: params.newRole.id,
      newSpecialistName: params.newRole.name,
      preservedArtifactId: params.oldAssignment.artifactId,
      preservedCheckpointStep: params.oldAssignment.checkpointStep,
      completedSideEffects: [...params.oldAssignment.completedSideEffects],
      reason: params.reason.trim() || 'Cần chuyên gia phù hợp hơn theo bằng chứng đánh giá.',
    },
    createdAt: now,
  };
}

export function createInitialWorkforceState(now = Date.now()): WorkforceWorkspaceRecord {
  return {
    id: 'primary',
    profiles: {},
    assignments: [],
    handoffs: [],
    auditions: [],
    evaluations: [],
    pendingApprovals: [],
    updatedAt: now,
  };
}
