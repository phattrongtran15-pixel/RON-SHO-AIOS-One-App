import type { WorkspacePage } from './types';
import type { SkillDefinition } from './workspaceV3';

/* -------------------------------------------------------------------------- */
/* RON-SHO v0.4 — Teach a Task & Capability Learning Core (Pure Logic)        */
/* -------------------------------------------------------------------------- */

export type RecordingStatus = 'idle' | 'recording' | 'paused' | 'stopped' | 'reviewing';

export type AnnotationKind =
  | 'action'
  | 'intent'
  | 'rule'
  | 'decision'
  | 'assertion'
  | 'exception';

export type RecordedActionType =
  | 'open_page'
  | 'create_document'
  | 'set_title'
  | 'set_content'
  | 'generate_checklist'
  | 'toggle_checklist_item'
  | 'save_document'
  | 'export_markdown'
  | 'verify_export'
  | 'switch_mode'
  | 'search'
  | 'confirm_or_reject';

export interface HumanAnnotation {
  id: string;
  eventId: string;
  kind: AnnotationKind;
  text: string;
  createdAt: number;
}

export interface ExperienceEvent {
  eventId: string;
  timestamp: number;
  sessionId: string;
  targetContext: string;
  actionType: RecordedActionType;
  semanticTarget: string;
  inputRef: string;
  beforeState: string;
  afterState: string;
  expectedEffect: string;
  actualObservedEffect: string;
  permissionScope: string;
  evidenceRef: string;
  redactedFields?: string[];
  annotations: HumanAnnotation[];
}

export type StepEpistemicOrigin = 'OBSERVED' | 'INFERRED' | 'UNKNOWN';

export interface ExtractedWorkflowStep {
  id: string;
  order: number;
  actionType: RecordedActionType;
  label: string;
  inputBinding: string | null;
  fixedLogic: string;
  decisionRule: string;
  expectedOutput: string;
  dependencyIds: string[];
  exceptionPolicy: string;
  origin: StepEpistemicOrigin;
  sourceEventIds: string[];
  enabled: boolean;
  checkpoint?: boolean;
  requiresHuman?: boolean;
}

export type SkillCandidateStatus = 'DRAFT' | 'EXECUTED' | 'VERIFIED' | 'ACCEPTED';

export type CapabilityReuseOption =
  | 'reuse_existing'
  | 'extend_existing'
  | 'compose_skills'
  | 'register_candidate'
  | 'convert_to_routine';

export interface SkillCandidateContract {
  id: string;
  status: SkillCandidateStatus;
  identity: {
    name: string;
    slug: string;
    category: string;
    version: string;
  };
  purpose: string;
  demandTrigger: string[];
  negativeTrigger: string[];
  inputSchema: {
    documentTitle: { type: 'string'; required: boolean; description: string };
    documentContent: { type: 'string'; required: boolean; description: string };
    checklist: { type: 'string[]'; required: boolean; description: string };
    checkItemIndex: { type: 'number'; required: boolean; description: string };
    targetPageId?: { type: 'string'; required: boolean; description: string };
  };
  preconditions: string[];
  requiredContext: string[];
  executionSteps: ExtractedWorkflowStep[];
  decisionRules: string[];
  toolsAndRuntimeBindings: string[];
  authorityScope: string;
  expectedOutput: string;
  verificationAssertions: string[];
  failureAndRecovery: string[];
  evidence: {
    recordingSessionId: string;
    observedEventCount: number;
    verifiedReplayRunIds: string[];
    notes: string[];
  };
  versionAndProvenance: {
    version: string;
    createdAt: number;
    updatedAt: number;
    source: 'human_demonstration_one_app';
    acceptedByHuman: boolean;
    acceptedAt: number | null;
    routineEnabled: boolean; // Always false until explicitly authorized
  };
  reuseRecommendation: CapabilityReuseOption;
  matchedExistingSkillId: string | null;
  reuseExplanation: string;
}

export interface ReplayInputPayload {
  documentTitle: string;
  documentContent: string;
  checklist: string[];
  checkItemIndex: number;
  targetPageId?: string;
  requireExistingTarget?: boolean;
  permissionGranted?: boolean;
  runtimeAvailable?: boolean;
}

export interface ReplayStepReceipt {
  stepId: string;
  stepOrder: number;
  actionType: RecordedActionType;
  label: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED_IDEMPOTENT' | 'HUMAN_REQUIRED' | 'BLOCKED';
  expected: string;
  actual: string;
  evidenceRef: string;
  timestamp: number;
  durationMs: number;
  blockerCategory?: string;
}

export interface HumanTakeoverPacket {
  workTitle: string;
  blockedStepId: string;
  blockedStepLabel: string;
  reason: string;
  userActionRequired: string;
  preservedStateSummary: string;
  resumeCondition: string;
}

export interface ReplayFailureDetail {
  stepId: string;
  stepLabel: string;
  blockerCategory:
    | 'missing_required_input'
    | 'target_not_found'
    | 'missing_permission'
    | 'invalid_state'
    | 'unavailable_runtime'
    | 'failed_verification'
    | 'retry_limit_exceeded';
  expected: string;
  actual: string;
  recoveryRoute: string;
  preservedAssetIds: string[];
}

export interface ReplayRunState {
  runId: string;
  learningSessionId: string;
  workflowVersion: number;
  mode: 'run_all' | 'step_by_step';
  status:
    | 'idle'
    | 'running'
    | 'paused_checkpoint'
    | 'human_required'
    | 'failed'
    | 'blocked'
    | 'completed'
    | 'verified'
    | 'cancelled';
  currentStepIndex: number;
  inputs: ReplayInputPayload;
  createdPageId: string | null;
  exportedMarkdown: string | null;
  completedStepIds: string[];
  retryCountByStep: Record<string, number>;
  stepReceipts: ReplayStepReceipt[];
  failureDetail: ReplayFailureDetail | null;
  humanTakeover: HumanTakeoverPacket | null;
  lastCheckpointAt: number | null;
  nextAction: string;
  startedAt: number;
  updatedAt: number;
  completedAt: number | null;
  metrics: {
    humanActions: number;
    executionTimeMs: number;
    manualInterventions: number;
    reworkCount: number;
    recoveredFromCheckpoint: boolean;
    verificationPassedCount: number;
    verificationTotalCount: number;
  };
}

export interface ManualBaselineMetrics {
  humanActions: number;
  executionTimeMs: number;
  successfulOutcomes: number;
  manualInterventions: number;
  reworkCount: number;
}

export interface LearningSessionRecord {
  id: string;
  name: string;
  purpose: string;
  actorTarget: string;
  desiredOutcome: string;
  permissionScope: string;
  completionCondition: string;
  status: RecordingStatus;
  events: ExperienceEvent[];
  extractedSteps: ExtractedWorkflowStep[];
  workflowVersion: number;
  skillCandidate: SkillCandidateContract | null;
  replayRuns: ReplayRunState[];
  manualBaseline: ManualBaselineMetrics;
  startedAt: number;
  updatedAt: number;
}

/* -------------------------------------------------------------------------- */
/* 1. T11 Credential & Secret Sanitizer (Zero Credential Recording)           */
/* -------------------------------------------------------------------------- */

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'google_api_key', regex: /\bAIza[0-9A-Za-z\-_]{20,}\b/g },
  { label: 'openai_or_sk_key', regex: /\bsk-[0-9A-Za-z\-_]{16,}\b/g },
  { label: 'github_token', regex: /\b(ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{20,}\b/g },
  { label: 'bearer_token', regex: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi },
  { label: 'jwt_token', regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  {
    label: 'credential_assignment',
    regex: /\b(password|passwd|pwd|otp|api[_-]?key|secret|bridge[_-]?token|access[_-]?token)\s*[:=]\s*[^\s,;]+/gi,
  },
];

export function sanitizeSensitiveText(text: string): {
  sanitized: string;
  redactedFields: string[];
} {
  let out = text;
  const redacted: string[] = [];

  for (const { label, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(out)) {
      redacted.push(label);
      regex.lastIndex = 0;
      out = out.replace(regex, `[REDACTED:${label}]`);
    }
  }

  return {
    sanitized: out,
    redactedFields: Array.from(new Set(redacted)),
  };
}

export function createLearningSession(params: {
  id: string;
  name: string;
  purpose: string;
  actorTarget?: string;
  desiredOutcome: string;
  permissionScope?: string;
  completionCondition: string;
  now?: number;
}): LearningSessionRecord {
  const now = params.now ?? Date.now();
  return {
    id: params.id,
    name: params.name.trim() || 'Quy trình tài liệu mới',
    purpose: params.purpose.trim() || 'Học quy trình tạo, cập nhật và kiểm chứng tài liệu Markdown',
    actorTarget: params.actorTarget?.trim() || 'Document Workspace cục bộ (RON-SHO One-App)',
    desiredOutcome:
      params.desiredOutcome.trim() ||
      'Tài liệu mới được tạo, điền nội dung, checklist, lưu phiên bản và xuất Markdown xác thực',
    permissionScope:
      params.permissionScope?.trim() ||
      'Chỉ ghi thao tác nghiệp vụ trong Document Workspace cục bộ (chặn credential & thao tác ngoài ứng dụng)',
    completionCondition:
      params.completionCondition.trim() ||
      'Tệp Markdown xuất ra tồn tại, đọc lại khớp tiêu đề, nội dung và trạng thái checklist',
    status: 'recording',
    events: [],
    extractedSteps: [],
    workflowVersion: 0,
    skillCandidate: null,
    replayRuns: [],
    manualBaseline: {
      humanActions: 0,
      executionTimeMs: 0,
      successfulOutcomes: 0,
      manualInterventions: 0,
      reworkCount: 0,
    },
    startedAt: now,
    updatedAt: now,
  };
}

export function recordExperienceEvent(
  session: LearningSessionRecord,
  input: Omit<ExperienceEvent, 'eventId' | 'timestamp' | 'sessionId' | 'annotations' | 'redactedFields'> & {
    eventId?: string;
    timestamp?: number;
  },
): LearningSessionRecord {
  if (session.status !== 'recording') return session;

  const ts = input.timestamp ?? Date.now();
  const sTarget = sanitizeSensitiveText(input.semanticTarget);
  const sInput = sanitizeSensitiveText(input.inputRef);
  const sBefore = sanitizeSensitiveText(input.beforeState);
  const sAfter = sanitizeSensitiveText(input.afterState);
  const sExpected = sanitizeSensitiveText(input.expectedEffect);
  const sActual = sanitizeSensitiveText(input.actualObservedEffect);

  const redactedFields = Array.from(
    new Set([
      ...sTarget.redactedFields,
      ...sInput.redactedFields,
      ...sBefore.redactedFields,
      ...sAfter.redactedFields,
      ...sExpected.redactedFields,
      ...sActual.redactedFields,
    ]),
  );

  const event: ExperienceEvent = {
    eventId: input.eventId ?? `evt_${ts}_${session.events.length + 1}`,
    timestamp: ts,
    sessionId: session.id,
    targetContext: input.targetContext,
    actionType: input.actionType,
    semanticTarget: sTarget.sanitized,
    inputRef: sInput.sanitized,
    beforeState: sBefore.sanitized,
    afterState: sAfter.sanitized,
    expectedEffect: sExpected.sanitized,
    actualObservedEffect: sActual.sanitized,
    permissionScope: input.permissionScope || session.permissionScope,
    evidenceRef: input.evidenceRef,
    redactedFields: redactedFields.length > 0 ? redactedFields : undefined,
    annotations: [],
  };

  const nextEvents = [...session.events, event];
  const durationMs =
    nextEvents.length >= 2
      ? Math.max(1000, nextEvents[nextEvents.length - 1].timestamp - nextEvents[0].timestamp)
      : Math.max(1000, ts - session.startedAt);

  return {
    ...session,
    events: nextEvents,
    manualBaseline: {
      ...session.manualBaseline,
      humanActions: nextEvents.length,
      executionTimeMs: durationMs,
      successfulOutcomes:
        event.actionType === 'verify_export' || event.actionType === 'export_markdown' ? 1 : session.manualBaseline.successfulOutcomes,
    },
    updatedAt: ts,
  };
}

export function addHumanAnnotation(
  session: LearningSessionRecord,
  eventId: string,
  kind: AnnotationKind,
  text: string,
  now = Date.now(),
): LearningSessionRecord {
  const clean = sanitizeSensitiveText(text.trim()).sanitized;
  if (!clean) return session;

  const targetId =
    eventId || session.events[session.events.length - 1]?.eventId || '';
  if (!targetId) return session;

  const annotation: HumanAnnotation = {
    id: `ann_${now}_${Math.random().toString(36).slice(2, 6)}`,
    eventId: targetId,
    kind,
    text: clean,
    createdAt: now,
  };

  return {
    ...session,
    events: session.events.map((ev) =>
      ev.eventId === targetId
        ? { ...ev, annotations: [...ev.annotations, annotation] }
        : ev,
    ),
    updatedAt: now,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. T03 / T04 Workflow Extractor (Fixed Logic vs Parameterized Inputs)      */
/* -------------------------------------------------------------------------- */

const ACTION_TEMPLATE_META: Record<
  RecordedActionType,
  {
    label: string;
    inputBinding: string | null;
    fixedLogic: string;
    expectedOutput: string;
    exceptionPolicy: string;
    checkpoint?: boolean;
  }
> = {
  create_document: {
    label: 'Tạo tài liệu mới cách ly',
    inputBinding: 'input.documentTitle',
    fixedLogic: 'Khởi tạo trang mới trong Document Workspace cục bộ (không ghi đè tài liệu cũ)',
    expectedOutput: 'Trang mới có Page ID hợp lệ trong IndexedDB',
    exceptionPolicy: 'Dừng ngay nếu không thể tạo trang hoặc thiếu quyền lưu cục bộ',
  },
  set_title: {
    label: 'Đặt tiêu đề tài liệu',
    inputBinding: 'input.documentTitle',
    fixedLogic: 'Gán tiêu đề trang từ tham số input.documentTitle (bắt buộc không rỗng)',
    expectedOutput: 'Tiêu đề tài liệu đọc lại khớp chính xác input.documentTitle',
    exceptionPolicy: 'Chặn thực thi nếu input.documentTitle rỗng hoặc target không tồn tại',
  },
  set_content: {
    label: 'Nhập nội dung chính',
    inputBinding: 'input.documentContent',
    fixedLogic: 'Ghi nội dung Markdown chính từ input.documentContent',
    expectedOutput: 'Nội dung trang chứa đầy đủ đoạn văn bản input.documentContent',
    exceptionPolicy: 'Dừng an toàn và giữ nguyên trang nếu input.documentContent rỗng',
  },
  generate_checklist: {
    label: 'Tạo danh sách kiểm tra (Checklist)',
    inputBinding: 'input.checklist',
    fixedLogic: 'Chèn danh sách checkbox Markdown (- [ ] ...) từ mảng input.checklist',
    expectedOutput: 'Đủ số mục checklist theo input.checklist trong nội dung trang',
    exceptionPolicy: 'Dừng trước khi ghi nếu input.checklist rỗng',
    checkpoint: true,
  },
  toggle_checklist_item: {
    label: 'Hoàn thành mục checklist được chỉ định',
    inputBinding: 'input.checkItemIndex',
    fixedLogic: 'Chuyển trạng thái mục checklist theo chỉ số input.checkItemIndex từ [ ] sang [x]',
    expectedOutput: 'Mục checklist tại chỉ số chỉ định có trạng thái [x]',
    exceptionPolicy: 'Dừng nếu chỉ số input.checkItemIndex vượt phạm vi danh sách',
  },
  save_document: {
    label: 'Lưu phiên bản tài liệu (Revision Snapshot)',
    inputBinding: null,
    fixedLogic: 'Lưu bản ghi phiên bản vào page.versions trong IndexedDB',
    expectedOutput: 'Tăng số bản lưu phiên bản và đọc lại thành công từ IndexedDB',
    exceptionPolicy: 'Ghi nhận lỗi lưu trữ, không tiến hành xuất tệp',
  },
  export_markdown: {
    label: 'Xuất tệp Markdown (.md)',
    inputBinding: null,
    fixedLogic: 'Kết xuất tiêu đề H1 + nội dung Markdown hoàn chỉnh thành sản phẩm bàn giao',
    expectedOutput: 'Chuỗi tệp Markdown đầy đủ, khác rỗng, khớp tài liệu đã lưu',
    exceptionPolicy: 'Dừng nếu tài liệu chưa được lưu hoặc nội dung xuất rỗng',
  },
  verify_export: {
    label: 'Kiểm chứng nội dung tệp xuất (Read-back)',
    inputBinding: null,
    fixedLogic: 'Đọc lại nội dung Markdown đã xuất và đối chiếu tiêu đề, nội dung, checklist [x]',
    expectedOutput: 'Tất cả kiểm tra đối chiếu Expected vs Actual đều PASS',
    exceptionPolicy: 'Báo FAILED VERIFICATION nếu thiếu tiêu đề, nội dung hoặc trạng thái checklist',
  },
  open_page: {
    label: 'Mở tài liệu mục tiêu',
    inputBinding: 'input.targetPageId',
    fixedLogic: 'Xác minh trang tồn tại và mở trong Document Canvas',
    expectedOutput: 'Trang mục tiêu mở thành công',
    exceptionPolicy: 'Dừng nếu targetPageId không tồn tại (không tạo dữ liệu giả)',
  },
  switch_mode: {
    label: 'Chuyển chế độ làm việc',
    inputBinding: null,
    fixedLogic: 'Chuyển sang chế độ đọc/soạn thảo phù hợp',
    expectedOutput: 'Chế độ làm việc được cập nhật',
    exceptionPolicy: 'Bỏ qua an toàn nếu đang ở đúng chế độ',
  },
  search: {
    label: 'Tìm kiếm ngữ cảnh tài liệu',
    inputBinding: null,
    fixedLogic: 'Tra cứu trong phạm vi tài liệu được phép',
    expectedOutput: 'Danh sách kết quả khớp truy vấn',
    exceptionPolicy: 'Báo không tìm thấy, không tự suy đoán',
  },
  confirm_or_reject: {
    label: 'Cổng xác nhận của con người (Human Gate)',
    inputBinding: null,
    fixedLogic: 'Tạm dừng tại bước cần người dùng kiểm tra và xác nhận',
    expectedOutput: 'Quyết định xác nhận hợp lệ từ con người',
    exceptionPolicy: 'Chuyển HUMAN_REQUIRED cho tới khi người dùng xử lý xong',
  },
};

export function extractWorkflowFromRecording(
  session: LearningSessionRecord,
): ExtractedWorkflowStep[] {
  // Collapse consecutive duplicate edits of the same actionType (e.g., multiple typing updates to title/content)
  const grouped: Array<{ actionType: RecordedActionType; events: ExperienceEvent[] }> = [];
  for (const ev of session.events) {
    const last = grouped[grouped.length - 1];
    if (
      last &&
      last.actionType === ev.actionType &&
      (ev.actionType === 'set_title' ||
        ev.actionType === 'set_content' ||
        ev.actionType === 'generate_checklist')
    ) {
      last.events.push(ev);
    } else {
      grouped.push({ actionType: ev.actionType, events: [ev] });
    }
  }

  const steps: ExtractedWorkflowStep[] = grouped.map((grp, idx) => {
    const meta = ACTION_TEMPLATE_META[grp.actionType];
    const annotations = grp.events.flatMap((e) => e.annotations);
    const decisionNote = annotations
      .filter((a) => a.kind === 'decision' || a.kind === 'rule')
      .map((a) => a.text)
      .join(' · ');
    const exceptionNote = annotations
      .filter((a) => a.kind === 'exception')
      .map((a) => a.text)
      .join(' · ');
    const assertionNote = annotations
      .filter((a) => a.kind === 'assertion')
      .map((a) => a.text)
      .join(' · ');

    const prevId = idx > 0 ? `wf_step_${idx}` : null;
    return {
      id: `wf_step_${idx + 1}`,
      order: idx + 1,
      actionType: grp.actionType,
      label: meta.label,
      inputBinding: meta.inputBinding,
      fixedLogic: meta.fixedLogic,
      decisionRule: decisionNote || 'Thực thi khi bước tiên quyết đạt PASS và đủ tham số đầu vào',
      expectedOutput: assertionNote || meta.expectedOutput,
      dependencyIds: prevId ? [prevId] : [],
      exceptionPolicy: exceptionNote || meta.exceptionPolicy,
      origin: 'OBSERVED',
      sourceEventIds: grp.events.map((e) => e.eventId),
      enabled: true,
      checkpoint: meta.checkpoint,
      requiresHuman: grp.actionType === 'confirm_or_reject',
    };
  });

  // If user exported markdown but did not explicitly record verify_export, infer a mandatory read-back verification step (marked INFERRED!)
  const hasExport = steps.some((s) => s.actionType === 'export_markdown');
  const hasVerify = steps.some((s) => s.actionType === 'verify_export');
  if (hasExport && !hasVerify) {
    const prevId = steps[steps.length - 1]?.id;
    const meta = ACTION_TEMPLATE_META.verify_export;
    steps.push({
      id: `wf_step_${steps.length + 1}`,
      order: steps.length + 1,
      actionType: 'verify_export',
      label: meta.label,
      inputBinding: null,
      fixedLogic: meta.fixedLogic,
      decisionRule: 'Suy luận tự động để bảo đảm sản phẩm xuất ra đọc lại được (cần người duyệt)',
      expectedOutput: meta.expectedOutput,
      dependencyIds: prevId ? [prevId] : [],
      exceptionPolicy: meta.exceptionPolicy,
      origin: 'INFERRED',
      sourceEventIds: [],
      enabled: true,
    });
  }

  return steps;
}

/* -------------------------------------------------------------------------- */
/* 3. Skill Candidate Generator (Full 16-Field Contract + 6 Export Files)     */
/* -------------------------------------------------------------------------- */

function slugifyVi(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'taught-task';
}

export function generateSkillCandidateContract(
  session: LearningSessionRecord,
  existingSkills: SkillDefinition[],
  now = Date.now(),
): SkillCandidateContract {
  const activeSteps = session.extractedSteps.filter((s) => s.enabled);
  const allAnnotations = session.events.flatMap((e) => e.annotations);
  const rules = allAnnotations
    .filter((a) => a.kind === 'rule' || a.kind === 'decision')
    .map((a) => `[${a.kind.toUpperCase()}] ${a.text}`);
  const assertions = allAnnotations
    .filter((a) => a.kind === 'assertion')
    .map((a) => a.text);

  // Reuse Before Build check against existing Skill Catalog 01-07
  const hasDocWrite = activeSteps.some(
    (s) =>
      s.actionType === 'create_document' ||
      s.actionType === 'set_content' ||
      s.actionType === 'export_markdown',
  );
  const matchedExisting = hasDocWrite
    ? existingSkills.find((s) => s.id === 'skill_doc_synthesis') ?? null
    : null;

  const verifiedRuns = session.replayRuns
    .filter((r) => r.status === 'verified')
    .map((r) => r.runId);

  const reuseRecommendation: CapabilityReuseOption = matchedExisting
    ? 'extend_existing'
    : 'register_candidate';

  const reuseExplanation = matchedExisting
    ? `Trùng khớp một phần với kỹ năng sẵn có [${matchedExisting.groupId}] ${matchedExisting.name}. Đề xuất mở rộng (extend_existing) thay vì tạo kho kỹ năng trùng lặp.`
    : 'Chưa có kỹ năng chuẩn tương đương trong danh mục 01–07. Lưu ở trạng thái DRAFT để kiểm thử thêm.';

  return {
    id: session.skillCandidate?.id ?? `cand_skill_${slugifyVi(session.name)}`,
    status: session.skillCandidate?.status ?? 'DRAFT',
    identity: {
      name: session.name,
      slug: slugifyVi(session.name),
      category: '03 — Sáng tạo Tài liệu & Tài sản (Learned Candidate)',
      version: `0.4.${Math.max(1, session.workflowVersion)}`,
    },
    purpose: session.purpose,
    demandTrigger: [
      `Khi người dùng cần thực hiện quy trình "${session.name}" với bộ dữ liệu đầu vào mới`,
      'Khi cần tạo tài liệu có tiêu đề, nội dung, checklist và kiểm chứng tệp Markdown xuất ra',
    ],
    negativeTrigger: [
      'Không chạy khi thiếu dữ liệu đầu vào bắt buộc (tiêu đề/nội dung/checklist)',
      'Không ghi đè lên tài liệu mẫu ban đầu của người dùng',
      'Không chạy các thao tác ngoài Document Workspace khi chưa có runtime được cấp quyền',
    ],
    inputSchema: {
      documentTitle: {
        type: 'string',
        required: activeSteps.some((s) => s.inputBinding === 'input.documentTitle'),
        description: 'Tiêu đề tài liệu mới cần tạo',
      },
      documentContent: {
        type: 'string',
        required: activeSteps.some((s) => s.inputBinding === 'input.documentContent'),
        description: 'Nội dung Markdown chính của tài liệu',
      },
      checklist: {
        type: 'string[]',
        required: activeSteps.some((s) => s.inputBinding === 'input.checklist'),
        description: 'Danh sách các mục kiểm tra cần chèn vào tài liệu',
      },
      checkItemIndex: {
        type: 'number',
        required: activeSteps.some((s) => s.inputBinding === 'input.checkItemIndex'),
        description: 'Chỉ số (bắt đầu từ 0) của mục checklist cần đánh dấu hoàn thành',
      },
      targetPageId: {
        type: 'string',
        required: false,
        description: 'Tùy chọn: ID trang mục tiêu khi chạy kiểm thử target cụ thể',
      },
    },
    preconditions: [
      'IndexedDB cục bộ (Document Workspace) sẵn sàng đọc/ghi',
      'Đủ các tham số đầu vào bắt buộc theo Input Schema',
      'Phạm vi quyền nằm trong Document Workspace cục bộ',
    ],
    requiredContext: [session.actorTarget, 'Danh sách trang tài liệu hiện hữu để chống ghi đè nhầm'],
    executionSteps: activeSteps,
    decisionRules:
      rules.length > 0
        ? rules
        : [
            'Mỗi lần chạy tạo trang mới cách ly, không sửa nhầm tài liệu của phiên dạy gốc',
            'Tạm dừng ở checkpoint khi bật chế độ kiểm soát từng bước hoặc gặp bước cần con người',
          ],
    toolsAndRuntimeBindings: [
      'Document Workspace Adapter (db.pages — Local IndexedDB)',
      'Markdown Exporter & Read-back Verifier',
      'Audit Log Recorder (db.audit_logs)',
    ],
    authorityScope: session.permissionScope,
    expectedOutput: session.desiredOutcome,
    verificationAssertions:
      assertions.length > 0
        ? assertions
        : [
            session.completionCondition,
            'Tài liệu mới có Page ID khác tài liệu gốc và đọc lại khớp 100% tiêu đề + nội dung + checklist [x]',
          ],
    failureAndRecovery: [
      'Thiếu input bắt buộc hoặc target không tồn tại -> dừng trước thao tác ghi, không tạo trang rác',
      'Lỗi lặp lại cùng bước tối đa 2 lần -> chuyển trạng thái HOLD/BLOCKED',
      'Tạm dừng tại checkpoint & tải lại ứng dụng -> khôi phục đúng bước kế tiếp, bỏ qua bước đã hoàn tất (idempotent)',
    ],
    evidence: {
      recordingSessionId: session.id,
      observedEventCount: session.events.length,
      verifiedReplayRunIds: verifiedRuns,
      notes: [
        'Một lần ghi nhận duy nhất chưa đủ chứng minh tổng quát hóa; cần Replay với dữ liệu khác + Negative Test + Recovery Test.',
      ],
    },
    versionAndProvenance: {
      version: `0.4.${Math.max(1, session.workflowVersion)}`,
      createdAt: session.skillCandidate?.versionAndProvenance.createdAt ?? now,
      updatedAt: now,
      source: 'human_demonstration_one_app',
      acceptedByHuman: session.skillCandidate?.versionAndProvenance.acceptedByHuman ?? false,
      acceptedAt: session.skillCandidate?.versionAndProvenance.acceptedAt ?? null,
      routineEnabled: false,
    },
    reuseRecommendation,
    matchedExistingSkillId: matchedExisting?.id ?? null,
    reuseExplanation,
  };
}

export interface ExportedSkillBundle {
  'SKILL.md': string;
  'WORKFLOW.json': string;
  'INPUT_SCHEMA.json': string;
  'TEST_SPEC.json': string;
  'EVIDENCE.json': string;
  'HANDOFF.md': string;
}

export function exportSkillCandidateBundle(
  session: LearningSessionRecord,
  candidate: SkillCandidateContract,
): ExportedSkillBundle {
  const skillMd = [
    `# SKILL CANDIDATE: ${candidate.identity.name}`,
    '',
    `- **ID:** \`${candidate.id}\``,
    `- **Status:** \`${candidate.status}\` (Accepted by Human: ${candidate.versionAndProvenance.acceptedByHuman ? 'YES' : 'NO'})`,
    `- **Version:** ${candidate.identity.version}`,
    `- **Authority Scope:** ${candidate.authorityScope}`,
    `- **Reuse Guidance:** ${candidate.reuseRecommendation} — ${candidate.reuseExplanation}`,
    '',
    '## Purpose',
    candidate.purpose,
    '',
    '## Execution Steps',
    ...candidate.executionSteps.map(
      (s) =>
        `${s.order}. **[${s.origin}] ${s.label}** (\`${s.actionType}\`${s.inputBinding ? ` ← \`${s.inputBinding}\`` : ''}) — ${s.expectedOutput}`,
    ),
    '',
    '## Verification Assertions',
    ...candidate.verificationAssertions.map((a) => `- ${a}`),
    '',
    '## Failure & Recovery',
    ...candidate.failureAndRecovery.map((f) => `- ${f}`),
  ].join('\n');

  const handoffMd = [
    `# HANDOFF — ${candidate.identity.name} (${candidate.status})`,
    '',
    `- **Learning Session:** \`${session.id}\``,
    `- **Observed Events:** ${session.events.length}`,
    `- **Replay Runs:** ${session.replayRuns.length} (Verified: ${candidate.evidence.verifiedReplayRunIds.length})`,
    `- **Routine Auto-Enabled:** NO (requires explicit human approval)`,
    '',
    '## Next Action',
    candidate.status === 'ACCEPTED'
      ? 'Ứng viên kỹ năng đã được con người chấp nhận trong sandbox; có thể tiếp tục tái sử dụng hoặc lập lịch thủ công khi sẵn sàng.'
      : 'Chạy đủ Replay B (dữ liệu khác), Negative Test C và Recovery Test D trước khi con người nhấn Chấp nhận (ACCEPT).',
  ].join('\n');

  return {
    'SKILL.md': skillMd,
    'WORKFLOW.json': JSON.stringify(
      {
        workflowVersion: session.workflowVersion,
        steps: candidate.executionSteps,
        decisionRules: candidate.decisionRules,
      },
      null,
      2,
    ),
    'INPUT_SCHEMA.json': JSON.stringify(candidate.inputSchema, null, 2),
    'TEST_SPEC.json': JSON.stringify(
      {
        preconditions: candidate.preconditions,
        verificationAssertions: candidate.verificationAssertions,
        negativeCases: [
          'missing_required_input (empty documentTitle or checklist)',
          'target_not_found (non-existent targetPageId)',
          'missing_permission (permissionGranted = false)',
        ],
        recoveryCases: ['pause_at_checkpoint_reload_resume_idempotent'],
      },
      null,
      2,
    ),
    'EVIDENCE.json': JSON.stringify(
      {
        recordingSessionId: session.id,
        events: session.events,
        replayRuns: session.replayRuns,
      },
      null,
      2,
    ),
    'HANDOFF.md': handoffMd,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Real Replay Engine — Preflight, Step Execution, Fail-Right & Recovery   */
/* -------------------------------------------------------------------------- */

export interface ReplayExecutionAdapter {
  getPageById: (pageId: string) => Promise<WorkspacePage | undefined>;
  createPage: (title: string, content: string) => Promise<WorkspacePage>;
  updatePage: (pageId: string, patch: Partial<WorkspacePage>) => Promise<WorkspacePage>;
  exportMarkdown: (page: WorkspacePage) => Promise<string>;
}

export function evaluateReplayPreflight(
  steps: ExtractedWorkflowStep[],
  inputs: ReplayInputPayload,
  existingPageIds?: Set<string>,
): { ok: true } | { ok: false; failure: ReplayFailureDetail } {
  const activeSteps = steps.filter((s) => s.enabled);
  if (activeSteps.length === 0) {
    return {
      ok: false,
      failure: {
        stepId: 'preflight',
        stepLabel: 'Kiểm tra trước khi chạy (Preflight)',
        blockerCategory: 'invalid_state',
        expected: 'Có ít nhất 1 bước workflow hợp lệ được bật',
        actual: 'Danh sách bước thực thi đang trống',
        recoveryRoute: 'Ghi nhận lại thao tác hoặc bật ít nhất 1 bước trong Learning Review Studio.',
        preservedAssetIds: [],
      },
    };
  }

  if (inputs.permissionGranted === false) {
    return {
      ok: false,
      failure: {
        stepId: 'preflight',
        stepLabel: 'Kiểm tra quyền thực thi',
        blockerCategory: 'missing_permission',
        expected: 'Quyền ghi trong Document Workspace được cấp phép',
        actual: 'Người dùng chưa cấp quyền thực thi cho phiên Replay này',
        recoveryRoute: 'Cấp quyền phạm vi Document Workspace cục bộ rồi thử lại.',
        preservedAssetIds: [],
      },
    };
  }

  if (inputs.runtimeAvailable === false) {
    return {
      ok: false,
      failure: {
        stepId: 'preflight',
        stepLabel: 'Kiểm tra Runtime',
        blockerCategory: 'unavailable_runtime',
        expected: 'Document Workspace IndexedDB sẵn sàng',
        actual: 'Runtime mục tiêu hiện không khả dụng',
        recoveryRoute: 'Khôi phục kết nối runtime trước khi chạy lại.',
        preservedAssetIds: [],
      },
    };
  }

  const needsTitle = activeSteps.some((s) => s.inputBinding === 'input.documentTitle');
  if (needsTitle && !inputs.documentTitle.trim()) {
    return {
      ok: false,
      failure: {
        stepId: 'preflight',
        stepLabel: 'Kiểm tra tham số đầu vào bắt buộc',
        blockerCategory: 'missing_required_input',
        expected: 'input.documentTitle phải khác rỗng',
        actual: 'input.documentTitle đang bị bỏ trống',
        recoveryRoute: 'Nhập tiêu đề tài liệu hợp lệ cho phiên Replay rồi chạy lại.',
        preservedAssetIds: [],
      },
    };
  }

  const needsContent = activeSteps.some((s) => s.inputBinding === 'input.documentContent');
  if (needsContent && !inputs.documentContent.trim()) {
    return {
      ok: false,
      failure: {
        stepId: 'preflight',
        stepLabel: 'Kiểm tra tham số nội dung bắt buộc',
        blockerCategory: 'missing_required_input',
        expected: 'input.documentContent phải khác rỗng',
        actual: 'input.documentContent đang bị bỏ trống',
        recoveryRoute: 'Nhập nội dung tài liệu trước khi thực thi.',
        preservedAssetIds: [],
      },
    };
  }

  const needsChecklist = activeSteps.some((s) => s.inputBinding === 'input.checklist');
  const cleanChecklist = inputs.checklist.map((i) => i.trim()).filter(Boolean);
  if (needsChecklist && cleanChecklist.length === 0) {
    return {
      ok: false,
      failure: {
        stepId: 'preflight',
        stepLabel: 'Kiểm tra danh sách checklist',
        blockerCategory: 'missing_required_input',
        expected: 'input.checklist cần ít nhất 1 mục hợp lệ',
        actual: 'input.checklist rỗng (0 mục)',
        recoveryRoute: 'Thêm ít nhất 1 mục checklist trước khi chạy lại.',
        preservedAssetIds: [],
      },
    };
  }

  if (inputs.requireExistingTarget) {
    const tid = (inputs.targetPageId || '').trim();
    if (!tid || (existingPageIds && !existingPageIds.has(tid))) {
      return {
        ok: false,
        failure: {
          stepId: 'preflight',
          stepLabel: 'Kiểm tra tài liệu mục tiêu (Target)',
          blockerCategory: 'target_not_found',
          expected: `Tài liệu mục tiêu "${tid || '(trống)'}" tồn tại trong Document Workspace`,
          actual: `Không tìm thấy trang có mã "${tid || '(trống)'}"`,
          recoveryRoute: 'Chọn đúng tài liệu tồn tại hoặc tắt tùy chọn ghi đè target cố định.',
          preservedAssetIds: [],
        },
      };
    }
  }

  return { ok: true };
}

export function createReplayRun(params: {
  runId: string;
  session: LearningSessionRecord;
  inputs: ReplayInputPayload;
  mode: 'run_all' | 'step_by_step';
  now?: number;
}): ReplayRunState {
  const now = params.now ?? Date.now();
  return {
    runId: params.runId,
    learningSessionId: params.session.id,
    workflowVersion: params.session.workflowVersion,
    mode: params.mode,
    status: 'running',
    currentStepIndex: 0,
    inputs: {
      ...params.inputs,
      checklist: params.inputs.checklist.map((c) => c.trim()).filter(Boolean),
    },
    createdPageId: null,
    exportedMarkdown: null,
    completedStepIds: [],
    retryCountByStep: {},
    stepReceipts: [],
    failureDetail: null,
    humanTakeover: null,
    lastCheckpointAt: null,
    nextAction: 'Thực thi bước 1 của quy trình',
    startedAt: now,
    updatedAt: now,
    completedAt: null,
    metrics: {
      humanActions: 1,
      executionTimeMs: 0,
      manualInterventions: 0,
      reworkCount: 0,
      recoveredFromCheckpoint: false,
      verificationPassedCount: 0,
      verificationTotalCount: 0,
    },
  };
}

export async function executeNextReplayStep(
  run: ReplayRunState,
  steps: ExtractedWorkflowStep[],
  adapter: ReplayExecutionAdapter,
  options?: {
    pauseOnCheckpoint?: boolean;
    humanConfirmedStepId?: string;
    now?: number;
  },
): Promise<ReplayRunState> {
  const now = options?.now ?? Date.now();
  const activeSteps = steps.filter((s) => s.enabled);

  if (run.currentStepIndex >= activeSteps.length) {
    const hasVerifyPass = run.stepReceipts.some(
      (r) => r.actionType === 'verify_export' && r.status === 'PASSED',
    );
    return {
      ...run,
      status: hasVerifyPass ? 'verified' : 'completed',
      completedAt: run.completedAt ?? now,
      updatedAt: now,
      nextAction: hasVerifyPass
        ? 'Đã kiểm chứng bằng chứng đọc lại (VERIFIED) — chờ con người Chấp nhận (ACCEPT)'
        : 'Hoàn tất thực thi — cần kiểm chứng đầu ra trước khi chấp nhận',
      metrics: {
        ...run.metrics,
        executionTimeMs: Math.max(1, now - run.startedAt),
      },
    };
  }

  const step = activeSteps[run.currentStepIndex];

  // 1. Idempotency Guard (T09): Never re-execute a step with existing verified completion evidence!
  if (run.completedStepIds.includes(step.id)) {
    const skippedReceipt: ReplayStepReceipt = {
      stepId: step.id,
      stepOrder: step.order,
      actionType: step.actionType,
      label: step.label,
      status: 'SKIPPED_IDEMPOTENT',
      expected: 'Không lặp lại thao tác đã có bằng chứng hoàn tất',
      actual: `Bỏ qua an toàn bước "${step.label}" (đã hoàn thành trước checkpoint)`,
      evidenceRef: run.createdPageId ? `page:${run.createdPageId}` : 'checkpoint',
      timestamp: now,
      durationMs: 0,
    };
    return {
      ...run,
      currentStepIndex: run.currentStepIndex + 1,
      stepReceipts: [...run.stepReceipts, skippedReceipt],
      updatedAt: now,
      nextAction: `Tiếp tục từ bước ${run.currentStepIndex + 2}`,
    };
  }

  // 2. Retry Limit Guard (max 2 retries per step for same failure)
  const prevRetries = run.retryCountByStep[step.id] ?? 0;
  if (prevRetries >= 2) {
    return {
      ...run,
      status: 'blocked',
      failureDetail: {
        stepId: step.id,
        stepLabel: step.label,
        blockerCategory: 'retry_limit_exceeded',
        expected: 'Bước thành công trong tối đa 2 lần thử lại',
        actual: `Đã vượt giới hạn thử lại (${prevRetries}/2) tại bước "${step.label}"`,
        recoveryRoute: 'Dừng tự động (BLOCKED). Cần con người kiểm tra nguyên nhân gốc trước khi chạy phiên mới.',
        preservedAssetIds: run.createdPageId ? [run.createdPageId] : [],
      },
      updatedAt: now,
      nextAction: 'BLOCKED — Cần can thiệp từ con người',
    };
  }

  // 3. Human Takeover Gate
  if (step.requiresHuman && options?.humanConfirmedStepId !== step.id) {
    const receipt: ReplayStepReceipt = {
      stepId: step.id,
      stepOrder: step.order,
      actionType: step.actionType,
      label: step.label,
      status: 'HUMAN_REQUIRED',
      expected: 'Con người kiểm tra và xác nhận bước bị chặn',
      actual: 'Đã dừng tại cổng Human Takeover để chờ xác nhận',
      evidenceRef: run.createdPageId ? `page:${run.createdPageId}` : 'pending',
      timestamp: now,
      durationMs: 0,
    };
    return {
      ...run,
      status: 'human_required',
      stepReceipts: [...run.stepReceipts, receipt],
      humanTakeover: {
        workTitle: run.inputs.documentTitle || 'Phiên Replay',
        blockedStepId: step.id,
        blockedStepLabel: step.label,
        reason: step.decisionRule || 'Bước này yêu cầu con người xác nhận trước khi tiếp tục',
        userActionRequired: 'Kiểm tra tài liệu hiện tại và nhấn "Xác nhận & Tiếp tục" sau khi hoàn tất',
        preservedStateSummary: run.createdPageId
          ? `Đã bảo toàn trang tài liệu ${run.createdPageId} cùng ${run.completedStepIds.length} bước hoàn tất.`
          : `Đã bảo toàn ${run.completedStepIds.length} bước hoàn tất.`,
        resumeCondition: 'Hệ thống sẽ đọc lại trạng thái trang từ IndexedDB trước khi tiếp tục bước kế tiếp',
      },
      lastCheckpointAt: now,
      updatedAt: now,
      nextAction: `Chờ con người xử lý bước "${step.label}"`,
      metrics: {
        ...run.metrics,
        manualInterventions: run.metrics.manualInterventions + 1,
      },
    };
  }

  // 4. Execute Real Action via Document Workspace Adapter
  const stepStart = Date.now();
  try {
    let nextPageId = run.createdPageId;
    let nextExport = run.exportedMarkdown;
    let actual = '';
    let evidenceRef = '';

    if (step.actionType === 'create_document') {
      const created = await adapter.createPage(run.inputs.documentTitle.trim(), '');
      nextPageId = created.id;
      actual = `Đã tạo trang mới "${created.title}" (ID: ${created.id})`;
      evidenceRef = `page:${created.id}`;
    } else if (step.actionType === 'open_page') {
      const targetId = run.inputs.targetPageId?.trim() || nextPageId;
      if (!targetId) throw new Error('Thiếu mã trang mục tiêu (targetPageId).');
      const found = await adapter.getPageById(targetId);
      if (!found) throw new Error(`Không tìm thấy trang mục tiêu "${targetId}".`);
      nextPageId = found.id;
      actual = `Đã mở trang "${found.title}" (${found.id})`;
      evidenceRef = `page:${found.id}`;
    } else if (step.actionType === 'set_title') {
      if (!nextPageId) {
        const created = await adapter.createPage(run.inputs.documentTitle.trim(), '');
        nextPageId = created.id;
      }
      const updated = await adapter.updatePage(nextPageId, {
        title: run.inputs.documentTitle.trim(),
        updatedAt: now,
      });
      actual = `Đã đặt tiêu đề "${updated.title}"`;
      evidenceRef = `page:${updated.id}`;
    } else if (step.actionType === 'set_content') {
      if (!nextPageId) throw new Error('Chưa có trang tài liệu để ghi nội dung.');
      const updated = await adapter.updatePage(nextPageId, {
        content: run.inputs.documentContent.trim(),
        updatedAt: now,
      });
      actual = `Đã nhập ${updated.content.length} ký tự nội dung chính`;
      evidenceRef = `page:${updated.id}`;
    } else if (step.actionType === 'generate_checklist') {
      if (!nextPageId) throw new Error('Chưa có trang tài liệu để tạo checklist.');
      const page = await adapter.getPageById(nextPageId);
      if (!page) throw new Error(`Không tìm thấy trang ${nextPageId} trong IndexedDB.`);
      const listLines = run.inputs.checklist.map((item) => `- [ ] ${item}`).join('\n');
      const nextContent = `${page.content.trimEnd()}\n\n## Danh sách kiểm tra\n\n${listLines}\n`;
      await adapter.updatePage(nextPageId, { content: nextContent, updatedAt: now });
      actual = `Đã chèn ${run.inputs.checklist.length} mục checklist mới`;
      evidenceRef = `page:${nextPageId}`;
    } else if (step.actionType === 'toggle_checklist_item') {
      if (!nextPageId) throw new Error('Chưa có trang tài liệu để cập nhật checklist.');
      const page = await adapter.getPageById(nextPageId);
      if (!page) throw new Error(`Không tìm thấy trang ${nextPageId} trong IndexedDB.`);
      const lines = page.content.split('\n');
      const checkboxIndices: number[] = [];
      lines.forEach((line, i) => {
        if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) checkboxIndices.push(i);
      });
      const idx = Math.max(0, run.inputs.checkItemIndex);
      if (idx >= checkboxIndices.length) {
        throw new Error(
          `Chỉ số checklist #${idx + 1} vượt quá số mục hiện có (${checkboxIndices.length}).`,
        );
      }
      const targetLineIdx = checkboxIndices[idx];
      lines[targetLineIdx] = lines[targetLineIdx].replace(/\[ \]/, '[x]');
      await adapter.updatePage(nextPageId, { content: lines.join('\n'), updatedAt: now });
      actual = `Đã đánh dấu hoàn thành mục checklist #${idx + 1}: ${lines[targetLineIdx].trim()}`;
      evidenceRef = `page:${nextPageId}`;
    } else if (step.actionType === 'save_document') {
      if (!nextPageId) throw new Error('Chưa có trang tài liệu để lưu phiên bản.');
      const page = await adapter.getPageById(nextPageId);
      if (!page) throw new Error(`Không tìm thấy trang ${nextPageId} trong IndexedDB.`);
      const nextVer = (page.versions?.length ?? 0) + 1;
      const versions = [
        ...(page.versions ?? []),
        {
          version: nextVer,
          title: page.title,
          content: page.content,
          note: `Replay ${run.runId}`,
          createdAt: now,
        },
      ];
      await adapter.updatePage(nextPageId, { versions, updatedAt: now });
      actual = `Đã lưu phiên bản v${nextVer} vào IndexedDB`;
      evidenceRef = `page:${nextPageId}@v${nextVer}`;
    } else if (step.actionType === 'export_markdown') {
      if (!nextPageId) throw new Error('Chưa có trang tài liệu để xuất Markdown.');
      const page = await adapter.getPageById(nextPageId);
      if (!page) throw new Error(`Không tìm thấy trang ${nextPageId} trong IndexedDB.`);
      nextExport = await adapter.exportMarkdown(page);
      if (!nextExport.trim()) throw new Error('Nội dung Markdown xuất ra rỗng.');
      actual = `Đã xuất tệp Markdown (${nextExport.length} ký tự)`;
      evidenceRef = `export:${nextPageId}.md`;
    } else if (step.actionType === 'verify_export') {
      if (!nextPageId) throw new Error('Không có trang tài liệu để đối chiếu kiểm chứng.');
      const page = await adapter.getPageById(nextPageId);
      if (!page) throw new Error(`Read-back thất bại: trang ${nextPageId} không tồn tại.`);
      const md = nextExport ?? (await adapter.exportMarkdown(page));
      nextExport = md;
      const checks: Array<{ ok: boolean; label: string }> = [
        {
          ok: md.includes(run.inputs.documentTitle.trim()),
          label: `Tiêu đề "${run.inputs.documentTitle.trim()}"`,
        },
        {
          ok:
            !run.inputs.documentContent.trim() ||
            md.includes(run.inputs.documentContent.trim()),
          label: 'Nội dung chính khớp input',
        },
        {
          ok:
            run.inputs.checklist.length === 0 ||
            run.inputs.checklist.every((item) => md.includes(item)),
          label: `Đủ ${run.inputs.checklist.length} mục checklist`,
        },
        {
          ok:
            !activeSteps.some((s) => s.actionType === 'toggle_checklist_item') ||
            /-\s+\[x\]/i.test(md),
          label: 'Có mục checklist đã đánh dấu [x]',
        },
      ];
      const failedChecks = checks.filter((c) => !c.ok);
      if (failedChecks.length > 0) {
        throw new Error(
          `Kiểm chứng thất bại: ${failedChecks.map((c) => c.label).join(', ')}`,
        );
      }
      actual = `Read-back PASS (${checks.length}/${checks.length} tiêu chí khớp thực tế)`;
      evidenceRef = `verified:${nextPageId}.md`;
    } else {
      actual = `Đã xác nhận thực thi bước "${step.label}"`;
      evidenceRef = nextPageId ? `page:${nextPageId}` : `step:${step.id}`;
    }

    const receipt: ReplayStepReceipt = {
      stepId: step.id,
      stepOrder: step.order,
      actionType: step.actionType,
      label: step.label,
      status: 'PASSED',
      expected: step.expectedOutput,
      actual,
      evidenceRef,
      timestamp: now,
      durationMs: Math.max(1, Date.now() - stepStart),
    };

    const nextCompletedIds = Array.from(new Set([...run.completedStepIds, step.id]));
    const nextIndex = run.currentStepIndex + 1;
    const isLast = nextIndex >= activeSteps.length;
    const shouldPauseAtCheckpoint =
      !isLast && Boolean(options?.pauseOnCheckpoint) && Boolean(step.checkpoint);

    const verificationInc = step.actionType === 'verify_export' ? 1 : 0;

    return {
      ...run,
      currentStepIndex: nextIndex,
      createdPageId: nextPageId,
      exportedMarkdown: nextExport,
      completedStepIds: nextCompletedIds,
      stepReceipts: [...run.stepReceipts, receipt],
      humanTakeover: null,
      failureDetail: null,
      lastCheckpointAt: shouldPauseAtCheckpoint ? now : run.lastCheckpointAt,
      status: isLast
        ? step.actionType === 'verify_export' ||
          run.stepReceipts.some((r) => r.actionType === 'verify_export' && r.status === 'PASSED')
          ? 'verified'
          : 'completed'
        : shouldPauseAtCheckpoint
          ? 'paused_checkpoint'
          : 'running',
      completedAt: isLast ? now : null,
      updatedAt: now,
      nextAction: isLast
        ? 'Hoàn tất & có bằng chứng đọc lại — sẵn sàng để con người Chấp nhận (ACCEPT)'
        : shouldPauseAtCheckpoint
          ? `Đã dừng an toàn tại checkpoint sau bước ${step.order}. Có thể tải lại trang và nhấn Tiếp tục.`
          : `Bước tiếp theo: ${activeSteps[nextIndex]?.label ?? ''}`,
      metrics: {
        ...run.metrics,
        executionTimeMs: Math.max(1, now - run.startedAt),
        verificationPassedCount: run.metrics.verificationPassedCount + verificationInc,
        verificationTotalCount: run.metrics.verificationTotalCount + verificationInc,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Lỗi thực thi không xác định.';
    const nextRetry = (run.retryCountByStep[step.id] ?? 0) + 1;
    const isVerificationErr = step.actionType === 'verify_export';
    const receipt: ReplayStepReceipt = {
      stepId: step.id,
      stepOrder: step.order,
      actionType: step.actionType,
      label: step.label,
      status: 'FAILED',
      expected: step.expectedOutput,
      actual: msg,
      evidenceRef: run.createdPageId ? `page:${run.createdPageId}` : 'none',
      timestamp: now,
      durationMs: Math.max(1, Date.now() - stepStart),
      blockerCategory: isVerificationErr ? 'failed_verification' : 'invalid_state',
    };
    return {
      ...run,
      status: nextRetry >= 2 ? 'blocked' : 'failed',
      retryCountByStep: { ...run.retryCountByStep, [step.id]: nextRetry },
      stepReceipts: [...run.stepReceipts, receipt],
      failureDetail: {
        stepId: step.id,
        stepLabel: step.label,
        blockerCategory: isVerificationErr ? 'failed_verification' : 'invalid_state',
        expected: step.expectedOutput,
        actual: msg,
        recoveryRoute:
          nextRetry >= 2
            ? 'Đã đạt giới hạn thử lại (2/2) -> chuyển BLOCKED. Kiểm tra dữ liệu đầu vào trước khi tạo lượt chạy mới.'
            : 'Khắc phục điều kiện lỗi rồi nhấn Tiếp tục từ bước bị dừng (dữ liệu đã tạo được bảo toàn).',
        preservedAssetIds: run.createdPageId ? [run.createdPageId] : [],
      },
      lastCheckpointAt: now,
      updatedAt: now,
      nextAction: `Dừng tại bước ${step.order}: ${msg}`,
      metrics: {
        ...run.metrics,
        executionTimeMs: Math.max(1, now - run.startedAt),
        reworkCount: run.metrics.reworkCount + 1,
      },
    };
  }
}

/* -------------------------------------------------------------------------- */
/* 5. Before / After Capability Uplift Measurement (Real Observed Data Only)  */
/* -------------------------------------------------------------------------- */

export interface CapabilityUpliftReport {
  manualHumanActions: number;
  replayAvgHumanActions: number;
  manualTimeMs: number;
  replayAvgTimeMs: number;
  successfulOutcomes: number;
  totalReplayRuns: number;
  manualInterventions: number;
  reworkCount: number;
  recoverySuccessCount: number;
  reuseSuccessCount: number;
  verificationCoveragePct: number;
}

export function computeCapabilityUpliftComparison(
  session: LearningSessionRecord,
): CapabilityUpliftReport {
  const runs = session.replayRuns;
  const completedOrVerified = runs.filter(
    (r) => r.status === 'completed' || r.status === 'verified',
  );
  const verifiedRuns = runs.filter((r) => r.status === 'verified');
  const recoveredRuns = runs.filter(
    (r) => r.metrics.recoveredFromCheckpoint && (r.status === 'completed' || r.status === 'verified'),
  );

  const avgReplayActions =
    completedOrVerified.length > 0
      ? Math.round(
          (completedOrVerified.reduce((s, r) => s + r.metrics.humanActions, 0) /
            completedOrVerified.length) *
            10,
        ) / 10
      : 0;

  const avgReplayTimeMs =
    completedOrVerified.length > 0
      ? Math.round(
          completedOrVerified.reduce((s, r) => s + r.metrics.executionTimeMs, 0) /
            completedOrVerified.length,
        )
      : 0;

  return {
    manualHumanActions: session.manualBaseline.humanActions,
    replayAvgHumanActions: avgReplayActions,
    manualTimeMs: session.manualBaseline.executionTimeMs,
    replayAvgTimeMs: avgReplayTimeMs,
    successfulOutcomes: completedOrVerified.length,
    totalReplayRuns: runs.length,
    manualInterventions: runs.reduce((s, r) => s + r.metrics.manualInterventions, 0),
    reworkCount: runs.reduce((s, r) => s + r.metrics.reworkCount, 0),
    recoverySuccessCount: recoveredRuns.length,
    reuseSuccessCount: completedOrVerified.length,
    verificationCoveragePct:
      completedOrVerified.length > 0
        ? Math.round((verifiedRuns.length / completedOrVerified.length) * 100)
        : 0,
  };
}
