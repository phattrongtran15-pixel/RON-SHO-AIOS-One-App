import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Download,
  FileCode2,
  Flag,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  StepForward,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { createId, db, logAudit } from '../../core/db';
import { stripAiContentMarkers } from '../../core/logic';
import type { WorkspacePage } from '../../core/types';
import { SKILL_CATALOG } from '../../core/workspaceV3';
import {
  addHumanAnnotation,
  computeCapabilityUpliftComparison,
  createLearningSession,
  createReplayRun,
  evaluateReplayPreflight,
  executeNextReplayStep,
  exportSkillCandidateBundle,
  extractWorkflowFromRecording,
  generateSkillCandidateContract,
  type AnnotationKind,
  type ExportedSkillBundle,
  type ExtractedWorkflowStep,
  type LearningSessionRecord,
  type ReplayExecutionAdapter,
  type ReplayInputPayload,
  type ReplayRunState,
} from '../../core/teachTask';

interface TeachTaskStudioProps {
  activeProjectId: string | null;
  onJumpToWorkspace: (pageId?: string) => void;
  onNotify: (msg: string) => void;
}

const ANNOTATION_LABELS: Record<AnnotationKind, string> = {
  action: 'Thao tác (Action)',
  intent: 'Mục đích (Intent)',
  rule: 'Quy tắc (Rule)',
  decision: 'Quyết định (Decision)',
  assertion: 'Kiểm chứng (Assertion)',
  exception: 'Ngoại lệ (Exception)',
};

const STATUS_BADGE: Record<LearningSessionRecord['status'], { label: string; cls: string }> = {
  idle: { label: 'Chờ bắt đầu', cls: 'text-[var(--text-muted)]' },
  recording: { label: 'Đang ghi nhận thao tác', cls: 'text-red-500' },
  paused: { label: 'Đang tạm dừng ghi', cls: 'text-[var(--accent-rust)]' },
  stopped: { label: 'Đã dừng · Sẵn sàng trích xuất', cls: 'text-[var(--text-primary)]' },
  reviewing: { label: 'Đang duyệt & Kiểm thử', cls: 'text-[var(--accent-primary)]' },
};

const ORIGIN_STYLE: Record<ExtractedWorkflowStep['origin'], string> = {
  OBSERVED: 'text-[var(--accent-primary)]',
  INFERRED: 'text-[var(--accent-rust)]',
  UNKNOWN: 'text-red-500',
};

const RUN_STATUS_LABEL: Record<ReplayRunState['status'], string> = {
  idle: 'Chờ chạy',
  running: 'Đang chạy',
  paused_checkpoint: 'Tạm dừng tại Checkpoint',
  human_required: 'Cần con người tiếp quản (HUMAN_REQUIRED)',
  failed: 'Thất bại (Có thể khắc phục)',
  blocked: 'Bị chặn (BLOCKED)',
  completed: 'Đã thực thi (Chờ kiểm chứng)',
  verified: 'Đã kiểm chứng bằng chứng (VERIFIED)',
  cancelled: 'Đã hủy',
};

function formatMs(ms: number): string {
  if (!ms || ms <= 0) return '0s';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export const TeachTaskStudio: React.FC<TeachTaskStudioProps> = ({
  activeProjectId,
  onJumpToWorkspace,
  onNotify,
}) => {
  const sessions = useLiveQuery(
    () => db.learning_sessions.orderBy('updatedAt').reverse().toArray(),
    [],
  ) ?? [];

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create session form
  const [formName, setFormName] = useState('Quy trình tạo báo cáo & checklist tuần');
  const [formPurpose, setFormPurpose] = useState(
    'Chuyển thao tác tạo tài liệu, thêm checklist, lưu phiên bản và xuất Markdown thành kỹ năng có thể tái sử dụng.',
  );
  const [formTarget, setFormTarget] = useState('Document Workspace cục bộ (RON-SHO One-App)');
  const [formOutcome, setFormOutcome] = useState(
    'Tài liệu mới có tiêu đề, nội dung, checklist đã đánh dấu [x], lưu phiên bản và xuất Markdown xác thực.',
  );
  const [formScope, setFormScope] = useState(
    'Chỉ ghi thao tác trong Document Workspace cục bộ; tự động che mật khẩu/OTP/API key.',
  );
  const [formCondition, setFormCondition] = useState(
    'Tệp Markdown xuất ra khớp 100% tiêu đề, nội dung, mục checklist và không ghi đè tài liệu gốc.',
  );

  // Annotation inputs
  const [annotationEventId, setAnnotationEventId] = useState('');
  const [annotationKind, setAnnotationKind] = useState<AnnotationKind>('rule');
  const [annotationText, setAnnotationText] = useState('');

  // Replay form inputs
  const [replayTitle, setReplayTitle] = useState('Kế hoạch kiểm thử Sprint B');
  const [replayContent, setReplayContent] = useState(
    '## Mục tiêu Sprint B\n\nKiểm chứng khả năng chạy lại quy trình trên bộ dữ liệu mới mà không làm thay đổi tài liệu gốc.',
  );
  const [replayChecklistRaw, setReplayChecklistRaw] = useState(
    'Rà soát phạm vi công việc\nKiểm thử kịch bản thiếu đầu vào\nXuất báo cáo Markdown đối chiếu',
  );
  const [replayCheckIndex, setReplayCheckIndex] = useState(0);
  const [replayRequireTarget, setReplayRequireTarget] = useState(false);
  const [replayTargetPageId, setReplayTargetPageId] = useState('');
  const [replayPermissionGranted, setReplayPermissionGranted] = useState(true);
  const [replayPauseAtCheckpoint, setReplayPauseAtCheckpoint] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);

  // Export preview tab
  const [previewFile, setPreviewFile] = useState<keyof ExportedSkillBundle>('SKILL.md');

  useEffect(() => {
    if (!selectedSessionId && sessions.length > 0) {
      setSelectedSessionId(sessions[0].id);
    } else if (selectedSessionId && !sessions.some((s) => s.id === selectedSessionId)) {
      setSelectedSessionId(sessions[0]?.id ?? null);
    }
  }, [sessions, selectedSessionId]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId],
  );

  const latestRun = useMemo(() => {
    if (!activeSession || activeSession.replayRuns.length === 0) return null;
    return activeSession.replayRuns[activeSession.replayRuns.length - 1];
  }, [activeSession]);

  const uplift = useMemo(
    () => (activeSession ? computeCapabilityUpliftComparison(activeSession) : null),
    [activeSession],
  );

  const exportedBundle = useMemo(() => {
    if (!activeSession || !activeSession.skillCandidate) return null;
    return exportSkillCandidateBundle(activeSession, activeSession.skillCandidate);
  }, [activeSession]);

  // Real Document Workspace Adapter bound to live IndexedDB (db.pages)
  const buildWorkspaceAdapter = (): ReplayExecutionAdapter => ({
    getPageById: async (pageId: string) => db.pages.get(pageId),
    createPage: async (title: string, content: string) => {
      const now = Date.now();
      const page: WorkspacePage = {
        id: createId('page'),
        projectId: activeProjectId ?? 'proj_ops_dec',
        title,
        content,
        tags: ['Teach-Replay'],
        pinned: false,
        highPriority: false,
        versions: [
          {
            version: 1,
            title,
            content,
            note: 'Khởi tạo từ Teach a Task Replay',
            createdAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      await db.pages.put(page);
      return page;
    },
    updatePage: async (pageId: string, patch: Partial<WorkspacePage>) => {
      await db.pages.update(pageId, patch);
      const updated = await db.pages.get(pageId);
      if (!updated) throw new Error(`Không đọc lại được trang ${pageId} sau khi cập nhật.`);
      return updated;
    },
    exportMarkdown: async (page: WorkspacePage) => {
      const cleanBody = stripAiContentMarkers(page.content);
      return `# ${page.title}\n\n${cleanBody}`;
    },
  });

  const handleStartNewSession = async (e: React.FormEvent) => {
    e.preventDefault();
    // Pause any other currently recording session so only 1 recorder is live
    for (const s of sessions) {
      if (s.status === 'recording') {
        await db.learning_sessions.update(s.id, { status: 'paused', updatedAt: Date.now() });
      }
    }
    const created = createLearningSession({
      id: createId('learn'),
      name: formName,
      purpose: formPurpose,
      actorTarget: formTarget,
      desiredOutcome: formOutcome,
      permissionScope: formScope,
      completionCondition: formCondition,
    });
    await db.learning_sessions.put(created);
    await logAudit({
      action: `teach_task:start:${created.id}`,
      target: created.actorTarget,
      decision: 'approved',
      detail: `Bắt đầu ghi nhận phiên dạy việc "${created.name}"`,
    });
    setSelectedSessionId(created.id);
    setShowCreateForm(false);
    onNotify(`Đã bật ghi nhận "${created.name}". Mở Tài liệu để thực hiện thao tác mẫu.`);
  };

  const updateSessionStatus = async (status: LearningSessionRecord['status']) => {
    if (!activeSession) return;
    if (status === 'recording') {
      for (const s of sessions) {
        if (s.id !== activeSession.id && s.status === 'recording') {
          await db.learning_sessions.update(s.id, { status: 'paused', updatedAt: Date.now() });
        }
      }
    }
    await db.learning_sessions.update(activeSession.id, {
      status,
      updatedAt: Date.now(),
    });
  };

  const handleStopAndExtract = async () => {
    if (!activeSession) return;
    const steps = extractWorkflowFromRecording(activeSession);
    const nextVersion = activeSession.workflowVersion + 1;
    const updatedBase: LearningSessionRecord = {
      ...activeSession,
      status: 'reviewing',
      extractedSteps: steps,
      workflowVersion: nextVersion,
      updatedAt: Date.now(),
    };
    const candidate = generateSkillCandidateContract(updatedBase, SKILL_CATALOG);
    const finalSession: LearningSessionRecord = {
      ...updatedBase,
      skillCandidate: candidate,
    };
    await db.learning_sessions.put(finalSession);
    await logAudit({
      action: `teach_task:extract:${activeSession.id}`,
      target: candidate.id,
      decision: 'approved',
      detail: `Trích xuất ${steps.length} bước quy trình và tạo Skill Candidate DRAFT (${candidate.id})`,
    });
    onNotify(`Đã trích xuất ${steps.length} bước quy trình và tạo ứng viên kỹ năng ở trạng thái DRAFT.`);
  };

  const handleAddAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !annotationText.trim()) return;
    const targetEv =
      annotationEventId || activeSession.events[activeSession.events.length - 1]?.eventId || '';
    if (!targetEv) {
      onNotify('Chưa có sự kiện nào được ghi nhận để gắn chú thích.');
      return;
    }
    const updated = addHumanAnnotation(activeSession, targetEv, annotationKind, annotationText);
    await db.learning_sessions.put(updated);
    setAnnotationText('');
    onNotify(`Đã lưu chú thích ${ANNOTATION_LABELS[annotationKind]}.`);
  };

  const handleUpdateStep = async (stepId: string, patch: Partial<ExtractedWorkflowStep>) => {
    if (!activeSession) return;
    const nextSteps = activeSession.extractedSteps.map((s) =>
      s.id === stepId ? { ...s, ...patch } : s,
    );
    const updatedBase: LearningSessionRecord = {
      ...activeSession,
      extractedSteps: nextSteps,
      workflowVersion: activeSession.workflowVersion + 1,
      updatedAt: Date.now(),
    };
    const candidate = generateSkillCandidateContract(updatedBase, SKILL_CATALOG);
    await db.learning_sessions.put({ ...updatedBase, skillCandidate: candidate });
  };

  const buildReplayInputs = (): ReplayInputPayload => ({
    documentTitle: replayTitle,
    documentContent: replayContent,
    checklist: replayChecklistRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
    checkItemIndex: Number.isFinite(replayCheckIndex) ? replayCheckIndex : 0,
    targetPageId: replayTargetPageId.trim() || undefined,
    requireExistingTarget: replayRequireTarget,
    permissionGranted: replayPermissionGranted,
    runtimeAvailable: true,
  });

  const persistRunIntoSession = async (
    session: LearningSessionRecord,
    run: ReplayRunState,
  ): Promise<LearningSessionRecord> => {
    const exists = session.replayRuns.some((r) => r.runId === run.runId);
    const nextRuns = exists
      ? session.replayRuns.map((r) => (r.runId === run.runId ? run : r))
      : [...session.replayRuns, run];
    let nextCandidate = session.skillCandidate;
    if (nextCandidate) {
      const verifiedIds = nextRuns.filter((r) => r.status === 'verified').map((r) => r.runId);
      const nextStatus =
        nextCandidate.status === 'ACCEPTED'
          ? 'ACCEPTED'
          : verifiedIds.length > 0
            ? 'VERIFIED'
            : run.status === 'completed'
              ? 'EXECUTED'
              : nextCandidate.status;
      nextCandidate = {
        ...nextCandidate,
        status: nextStatus,
        evidence: {
          ...nextCandidate.evidence,
          verifiedReplayRunIds: verifiedIds,
        },
        versionAndProvenance: {
          ...nextCandidate.versionAndProvenance,
          updatedAt: Date.now(),
        },
      };
    }
    const nextSession: LearningSessionRecord = {
      ...session,
      replayRuns: nextRuns,
      skillCandidate: nextCandidate,
      updatedAt: Date.now(),
    };
    await db.learning_sessions.put(nextSession);
    return nextSession;
  };

  const handleStartReplay = async (mode: 'run_all' | 'step_by_step') => {
    if (!activeSession || isReplaying) return;
    setIsReplaying(true);
    try {
      const inputs = buildReplayInputs();
      const existingPages = await db.pages.toArray();
      const pageIds = new Set(existingPages.map((p) => p.id));
      const preflight = evaluateReplayPreflight(activeSession.extractedSteps, inputs, pageIds);

      const initialRun = createReplayRun({
        runId: createId('replay'),
        session: activeSession,
        inputs,
        mode,
      });

      if (!preflight.ok) {
        const failedRun: ReplayRunState = {
          ...initialRun,
          status: 'blocked',
          failureDetail: preflight.failure,
          nextAction: `Preflight chặn an toàn: ${preflight.failure.actual}`,
          updatedAt: Date.now(),
        };
        await persistRunIntoSession(activeSession, failedRun);
        await logAudit({
          action: `teach_task:replay_blocked:${failedRun.runId}`,
          target: preflight.failure.blockerCategory,
          decision: 'denied',
          detail: `${preflight.failure.expected} | Thực tế: ${preflight.failure.actual}`,
        });
        onNotify(`Preflight dừng an toàn: ${preflight.failure.actual}`);
        return;
      }

      const adapter = buildWorkspaceAdapter();
      let currentRun = initialRun;
      let currentSession = await persistRunIntoSession(activeSession, currentRun);

      if (mode === 'step_by_step') {
        currentRun = await executeNextReplayStep(
          currentRun,
          activeSession.extractedSteps,
          adapter,
          { pauseOnCheckpoint: replayPauseAtCheckpoint },
        );
        await persistRunIntoSession(currentSession, currentRun);
        onNotify(`Đã chạy bước ${currentRun.stepReceipts.length}: ${RUN_STATUS_LABEL[currentRun.status]}`);
      } else {
        while (currentRun.status === 'running') {
          currentRun = await executeNextReplayStep(
            currentRun,
            activeSession.extractedSteps,
            adapter,
            { pauseOnCheckpoint: replayPauseAtCheckpoint },
          );
          currentSession = await persistRunIntoSession(currentSession, currentRun);
        }
        await logAudit({
          action: `teach_task:replay:${currentRun.runId}`,
          target: currentRun.createdPageId ?? 'none',
          decision: currentRun.status === 'verified' ? 'approved' : 'denied',
          detail: `Replay ${currentRun.status} — ${currentRun.nextAction}`,
        });
        onNotify(`Replay kết thúc: ${RUN_STATUS_LABEL[currentRun.status]}`);
      }
    } finally {
      setIsReplaying(false);
    }
  };

  const handleResumeRun = async (runToResume: ReplayRunState, confirmHumanStepId?: string) => {
    if (!activeSession || isReplaying) return;
    setIsReplaying(true);
    try {
      const adapter = buildWorkspaceAdapter();
      let currentRun: ReplayRunState = {
        ...runToResume,
        status: 'running',
        metrics: {
          ...runToResume.metrics,
          recoveredFromCheckpoint:
            runToResume.status === 'paused_checkpoint' ||
            runToResume.metrics.recoveredFromCheckpoint,
        },
      };
      let currentSession = await persistRunIntoSession(activeSession, currentRun);

      // Execute one step or all remaining steps based on original mode
      if (currentRun.mode === 'step_by_step') {
        currentRun = await executeNextReplayStep(
          currentRun,
          activeSession.extractedSteps,
          adapter,
          {
            pauseOnCheckpoint: false,
            humanConfirmedStepId: confirmHumanStepId,
          },
        );
        await persistRunIntoSession(currentSession, currentRun);
      } else {
        let firstStep = true;
        while (currentRun.status === 'running') {
          currentRun = await executeNextReplayStep(
            currentRun,
            activeSession.extractedSteps,
            adapter,
            {
              pauseOnCheckpoint: false,
              humanConfirmedStepId: firstStep ? confirmHumanStepId : undefined,
            },
          );
          firstStep = false;
          currentSession = await persistRunIntoSession(currentSession, currentRun);
        }
      }

      await logAudit({
        action: `teach_task:resume:${currentRun.runId}`,
        target: currentRun.createdPageId ?? 'none',
        decision: currentRun.status === 'verified' ? 'approved' : 'denied',
        detail: `Tiếp tục từ checkpoint -> ${currentRun.status}`,
      });
      onNotify(`Tiếp tục Replay: ${RUN_STATUS_LABEL[currentRun.status]}`);
    } finally {
      setIsReplaying(false);
    }
  };

  const handleCancelRun = async (runToCancel: ReplayRunState) => {
    if (!activeSession) return;
    const cancelled: ReplayRunState = {
      ...runToCancel,
      status: 'cancelled',
      nextAction: 'Đã hủy bởi người dùng; tài liệu đã tạo được giữ nguyên an toàn.',
      updatedAt: Date.now(),
    };
    await persistRunIntoSession(activeSession, cancelled);
    onNotify('Đã hủy phiên Replay. Dữ liệu đã tạo vẫn được bảo toàn.');
  };

  const handleAcceptSkillCandidate = async () => {
    if (!activeSession || !activeSession.skillCandidate) return;
    const verifiedCount = activeSession.replayRuns.filter((r) => r.status === 'verified').length;
    if (verifiedCount === 0) {
      onNotify('Cần ít nhất 1 lượt Replay đạt trạng thái VERIFIED trước khi con người Chấp nhận (ACCEPT).');
      return;
    }
    const now = Date.now();
    const acceptedCandidate = {
      ...activeSession.skillCandidate,
      status: 'ACCEPTED' as const,
      versionAndProvenance: {
        ...activeSession.skillCandidate.versionAndProvenance,
        acceptedByHuman: true,
        acceptedAt: now,
        updatedAt: now,
        routineEnabled: false,
      },
    };
    await db.learning_sessions.update(activeSession.id, {
      skillCandidate: acceptedCandidate,
      updatedAt: now,
    });
    await logAudit({
      action: `teach_task:accept_skill:${acceptedCandidate.id}`,
      target: acceptedCandidate.identity.name,
      decision: 'approved',
      detail: `Con người đã duyệt ACCEPT ứng viên kỹ năng sau ${verifiedCount} lượt Replay VERIFIED (routineEnabled: false).`,
    });
    onNotify(`Đã chấp nhận kỹ năng "${acceptedCandidate.identity.name}" (Routine vẫn tắt mặc định).`);
  };

  const handleDownloadArtifact = (filename: keyof ExportedSkillBundle) => {
    if (!exportedBundle) return;
    const content = exportedBundle[filename];
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Đã tải tệp ${filename}.`);
  };

  const handleDeleteSession = async (id: string) => {
    await db.learning_sessions.delete(id);
    onNotify('Đã xóa phiên học khỏi kho lưu trữ cục bộ.');
  };

  const applyNegativePreset = (preset: 'missing_title' | 'missing_target' | 'missing_permission') => {
    if (preset === 'missing_title') {
      setReplayTitle('');
      setReplayRequireTarget(false);
      setReplayPermissionGranted(true);
      onNotify('Đã nạp kịch bản Negative Test: Thiếu tiêu đề bắt buộc.');
    } else if (preset === 'missing_target') {
      setReplayTitle('Kiểm thử target không tồn tại');
      setReplayRequireTarget(true);
      setReplayTargetPageId('page_khong_ton_tai_404');
      setReplayPermissionGranted(true);
      onNotify('Đã nạp kịch bản Negative Test: Tài liệu mục tiêu không tồn tại.');
    } else {
      setReplayTitle('Kiểm thử thiếu quyền ghi');
      setReplayRequireTarget(false);
      setReplayPermissionGranted(false);
      onNotify('Đã nạp kịch bản Negative Test: Chưa cấp quyền ghi.');
    }
  };

  return (
    <section data-testid="teach-task-studio" className="mt-6 space-y-6">
      {/* Top Action & Governance Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--accent-rust)]">
            <span>Learning by Demonstration · v0.4</span>
            <span>·</span>
            <span>Draft → Verified → Human Accept</span>
          </div>
          <p className="max-w-3xl text-xs leading-relaxed text-[var(--text-secondary)]">
            Ghi nhận thao tác thật trên Document Workspace, trích xuất quy trình tách bạch{' '}
            <strong className="text-[var(--text-primary)]">OBSERVED / INFERRED</strong>, chạy Replay trên bộ dữ liệu mới và kiểm chứng đọc lại trước khi con người phê duyệt. Không tự ghi mật khẩu/token và không tự bật Routine.
          </p>
        </div>

        <button
          type="button"
          data-testid="teach-new-session-btn"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Dạy AI một công việc</span>
        </button>
      </div>

      {/* Learning Session Setup Form */}
      {showCreateForm && (
        <form
          data-testid="teach-create-form"
          onSubmit={(e) => void handleStartNewSession(e)}
          className="space-y-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-lg font-semibold text-[var(--text-primary)]">
              Khởi tạo phiên Dạy AI (Learning Session)
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Đóng
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Tên công việc
              </span>
              <input
                type="text"
                required
                data-testid="teach-input-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Đối tượng thực hiện
              </span>
              <input
                type="text"
                value={formTarget}
                onChange={(e) => setFormTarget(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Mục đích
              </span>
              <textarea
                rows={2}
                value={formPurpose}
                onChange={(e) => setFormPurpose(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Kết quả mong muốn
              </span>
              <textarea
                rows={2}
                value={formOutcome}
                onChange={(e) => setFormOutcome(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Phạm vi được phép ghi nhận
              </span>
              <input
                type="text"
                value={formScope}
                onChange={(e) => setFormScope(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Điều kiện hoàn thành
              </span>
              <input
                type="text"
                value={formCondition}
                onChange={(e) => setFormCondition(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <Shield className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
              Bộ lọc bảo mật tự động che mật khẩu, OTP, Bearer Token và API Key.
            </span>
            <button
              type="submit"
              data-testid="teach-start-recording-btn"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Bắt đầu ghi nhận (Record)</span>
            </button>
          </div>
        </form>
      )}

      {/* Session Selector Bar */}
      {sessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-8 text-center">
          <Sparkles className="mx-auto h-6 w-6 text-[var(--accent-rust)]" strokeWidth={1.75} />
          <h3 className="mt-3 font-editorial text-lg font-semibold text-[var(--text-primary)]">
            Chưa có phiên dạy việc nào được ghi nhận
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
            Nhấn <strong>Dạy AI một công việc</strong> để khởi tạo phiên ghi nhận, sau đó thực hiện thao tác tạo tài liệu, thêm checklist, lưu phiên bản và xuất Markdown ngay trong Document Workspace.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Saved Learning Sessions List */}
          <div className="flex flex-wrap items-center gap-2">
            {sessions.map((s) => {
              const isSelected = s.id === activeSession?.id;
              return (
                <div
                  key={s.id}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSessionId(s.id)}
                    className="flex items-center gap-2 text-left"
                  >
                    <span className="font-medium">{s.name}</span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                      {s.events.length} sk · {s.replayRuns.length} run
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa phiên ${s.name}`}
                    onClick={() => void handleDeleteSession(s.id)}
                    className="text-[var(--text-muted)] hover:text-red-500"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                </div>
              );
            })}
          </div>

          {activeSession && (
            <>
              {/* Active Session Recorder Control Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-editorial text-lg font-semibold text-[var(--text-primary)]">
                      {activeSession.name}
                    </h2>
                    <span
                      data-testid="teach-session-status"
                      className={`font-mono text-[11px] font-semibold ${STATUS_BADGE[activeSession.status].cls}`}
                    >
                      · {STATUS_BADGE[activeSession.status].label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Phạm vi: {activeSession.permissionScope}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeSession.status !== 'recording' ? (
                    <button
                      type="button"
                      data-testid="teach-resume-record-btn"
                      onClick={() => void updateSessionStatus('recording')}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5 text-red-500" strokeWidth={1.75} />
                      <span>{activeSession.status === 'paused' ? 'Tiếp tục ghi' : 'Ghi thêm'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="teach-pause-record-btn"
                      onClick={() => void updateSessionStatus('paused')}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--accent-rust)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Tạm dừng</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="teach-jump-workspace-btn"
                    onClick={() => onJumpToWorkspace()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Mở Tài liệu để thao tác</span>
                  </button>

                  <button
                    type="button"
                    data-testid="teach-stop-extract-btn"
                    disabled={activeSession.events.length === 0}
                    onClick={() => void handleStopAndExtract()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] disabled:opacity-40 whitespace-nowrap"
                  >
                    <Square className="h-3 w-3" strokeWidth={1.75} />
                    <span>Dừng & Trích xuất Workflow</span>
                  </button>
                </div>
              </div>

              {/* 3-COLUMN LEARNING REVIEW STUDIO */}
              <div
                data-testid="learning-review-studio"
                className="grid grid-cols-1 gap-4 xl:grid-cols-12"
              >
                {/* LEFT COLUMN: Recorded Experience + Human Annotations */}
                <div className="flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] xl:col-span-4">
                  <div className="border-b border-[var(--border-hairline)] px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        1. Trải nghiệm đã ghi ({activeSession.events.length})
                      </span>
                      <span className="font-mono text-[10px] text-[var(--accent-primary)]">
                        T11 Redact ON
                      </span>
                    </div>
                  </div>

                  {/* Quick Human Annotation Composer */}
                  <form
                    onSubmit={(e) => void handleAddAnnotation(e)}
                    className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/50 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Loại chú thích"
                        value={annotationKind}
                        onChange={(e) => setAnnotationKind(e.target.value as AnnotationKind)}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                      >
                        {(Object.keys(ANNOTATION_LABELS) as AnnotationKind[]).map((k) => (
                          <option key={k} value={k}>
                            {ANNOTATION_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Chọn sự kiện cần gắn chú thích"
                        value={annotationEventId}
                        onChange={(e) => setAnnotationEventId(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                      >
                        <option value="">Sự kiện mới nhất</option>
                        {activeSession.events.map((ev, idx) => (
                          <option key={ev.eventId} value={ev.eventId}>
                            #{idx + 1} · {ev.actionType}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        data-testid="teach-annotation-input"
                        value={annotationText}
                        onChange={(e) => setAnnotationText(e.target.value)}
                        placeholder="Gắn quy tắc, quyết định hoặc điều kiện kiểm chứng…"
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        data-testid="teach-annotation-submit"
                        disabled={!annotationText.trim() || activeSession.events.length === 0}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 whitespace-nowrap"
                      >
                        Gắn
                      </button>
                    </div>
                  </form>

                  {/* Timeline List */}
                  <div className="max-h-[540px] divide-y divide-[var(--border-hairline)] overflow-y-auto">
                    {activeSession.events.length === 0 ? (
                      <div className="p-4 text-xs text-[var(--text-muted)]">
                        Chưa có thao tác nào được ghi. Hãy nhấn <strong>Mở Tài liệu để thao tác</strong> và tạo trang, đặt tiêu đề, thêm checklist, lưu phiên bản hoặc xuất Markdown.
                      </div>
                    ) : (
                      activeSession.events.map((ev, idx) => (
                        <div key={ev.eventId} className="space-y-1.5 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              #{idx + 1} · {ev.actionType}
                            </span>
                            <span className="text-[var(--text-muted)]">{ev.evidenceRef}</span>
                          </div>
                          <div className="text-[11px] font-medium text-[var(--text-primary)]">
                            {ev.semanticTarget}
                          </div>
                          <div className="grid grid-cols-1 gap-1 text-[11px] text-[var(--text-secondary)]">
                            <div>
                              <span className="text-[var(--text-muted)]">Trước:</span> {ev.beforeState}
                            </div>
                            <div>
                              <span className="text-[var(--text-muted)]">Sau:</span> {ev.afterState}
                            </div>
                          </div>
                          {ev.redactedFields && ev.redactedFields.length > 0 && (
                            <div className="flex items-center gap-1 font-mono text-[10px] text-[var(--accent-rust)]">
                              <ShieldAlert className="h-3 w-3" strokeWidth={1.75} />
                              <span>Đã ẩn dữ liệu nhạy cảm: {ev.redactedFields.join(', ')}</span>
                            </div>
                          )}
                          {ev.annotations.length > 0 && (
                            <div className="space-y-1 border-l-2 border-[var(--accent-primary)] pl-2 pt-1">
                              {ev.annotations.map((ann) => (
                                <div key={ann.id} className="text-[11px]">
                                  <span className="font-mono text-[10px] uppercase text-[var(--accent-primary)]">
                                    [{ann.kind}]
                                  </span>{' '}
                                  <span className="text-[var(--text-primary)]">{ann.text}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* CENTER COLUMN: Extracted Workflow Steps */}
                <div className="flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] xl:col-span-4">
                  <div className="border-b border-[var(--border-hairline)] px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        2. Quy trình trích xuất ({activeSession.extractedSteps.length})
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        v{activeSession.workflowVersion}
                      </span>
                    </div>
                  </div>

                  <div className="max-h-[610px] divide-y divide-[var(--border-hairline)] overflow-y-auto">
                    {activeSession.extractedSteps.length === 0 ? (
                      <div className="p-4 text-xs text-[var(--text-muted)]">
                        Nhấn <strong>Dừng & Trích xuất Workflow</strong> sau khi ghi nhận thao tác để hệ thống tách logic cố định, tham số hóa đầu vào và gán nhãn OBSERVED / INFERRED.
                      </div>
                    ) : (
                      activeSession.extractedSteps.map((step) => (
                        <div
                          key={step.id}
                          data-testid={`workflow-step-${step.actionType}`}
                          className={`space-y-2 p-3 text-xs ${step.enabled ? '' : 'opacity-50'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  Bước {step.order}
                                </span>
                                <span>·</span>
                                <span className={`font-semibold ${ORIGIN_STYLE[step.origin]}`}>
                                  {step.origin}
                                </span>
                                {step.inputBinding && (
                                  <>
                                    <span>·</span>
                                    <span className="text-[var(--text-secondary)]">
                                      ← {step.inputBinding}
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="mt-0.5 font-medium text-[var(--text-primary)]">
                                {step.label}
                              </div>
                            </div>

                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--text-muted)]">
                              <input
                                type="checkbox"
                                checked={step.enabled}
                                onChange={(e) =>
                                  void handleUpdateStep(step.id, { enabled: e.target.checked })
                                }
                                className="accent-[var(--accent-primary)]"
                              />
                              <span>Bật</span>
                            </label>
                          </div>

                          <div className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                            <div>
                              <span className="text-[var(--text-muted)]">Kỳ vọng:</span>{' '}
                              {step.expectedOutput}
                            </div>
                            <div>
                              <span className="text-[var(--text-muted)]">Quy tắc:</span>{' '}
                              {step.decisionRule}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                              <input
                                type="checkbox"
                                data-testid={`step-checkpoint-${step.actionType}`}
                                checked={Boolean(step.checkpoint)}
                                onChange={(e) =>
                                  void handleUpdateStep(step.id, { checkpoint: e.target.checked })
                                }
                                className="accent-[var(--accent-rust)]"
                              />
                              <Flag className="h-3 w-3 text-[var(--accent-rust)]" strokeWidth={1.75} />
                              <span>Checkpoint</span>
                            </label>

                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                              <input
                                type="checkbox"
                                data-testid={`step-human-${step.actionType}`}
                                checked={Boolean(step.requiresHuman)}
                                onChange={(e) =>
                                  void handleUpdateStep(step.id, { requiresHuman: e.target.checked })
                                }
                                className="accent-[var(--accent-primary)]"
                              />
                              <UserCheck className="h-3 w-3 text-[var(--accent-primary)]" strokeWidth={1.75} />
                              <span>Cần con người xác nhận</span>
                            </label>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN: Skill Candidate Intelligence + Replay Runner + Uplift */}
                <div className="flex flex-col space-y-4 xl:col-span-4">
                  {/* Skill Candidate Contract & Acceptance Gate */}
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        3. Ứng viên Kỹ năng (Skill Candidate)
                      </span>
                      {activeSession.skillCandidate && (
                        <span
                          data-testid="skill-candidate-status"
                          className={`font-mono text-[11px] font-semibold ${
                            activeSession.skillCandidate.status === 'ACCEPTED'
                              ? 'text-[var(--accent-primary)]'
                              : activeSession.skillCandidate.status === 'VERIFIED'
                                ? 'text-[var(--accent-primary)]'
                                : 'text-[var(--accent-rust)]'
                          }`}
                        >
                          {activeSession.skillCandidate.status}
                        </span>
                      )}
                    </div>

                    {!activeSession.skillCandidate ? (
                      <p className="mt-3 text-xs text-[var(--text-muted)]">
                        Chưa tạo hợp đồng 16 mục. Trích xuất quy trình ở bước 2 để sinh Skill Candidate ở trạng thái DRAFT.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3 text-xs">
                        <div className="space-y-1">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {activeSession.skillCandidate.identity.name}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--text-muted)]">
                            {activeSession.skillCandidate.id} · v{activeSession.skillCandidate.identity.version} · Routine: TẮT mặc định
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            <strong>Reuse Before Build:</strong>{' '}
                            {activeSession.skillCandidate.reuseExplanation}
                          </p>
                        </div>

                        {/* Human Acceptance Gate */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            Lượt Replay VERIFIED:{' '}
                            <strong className="font-mono text-[var(--text-primary)] tabular-nums">
                              {activeSession.skillCandidate.evidence.verifiedReplayRunIds.length}
                            </strong>
                          </div>
                          <button
                            type="button"
                            data-testid="teach-accept-skill-btn"
                            disabled={
                              activeSession.skillCandidate.status === 'ACCEPTED' ||
                              activeSession.skillCandidate.evidence.verifiedReplayRunIds.length === 0
                            }
                            onClick={() => void handleAcceptSkillCandidate()}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 text-[11px] font-semibold text-[var(--btn-primary-fg)] disabled:opacity-40 whitespace-nowrap"
                          >
                            <Check className="h-3 w-3" strokeWidth={1.75} />
                            <span>
                              {activeSession.skillCandidate.status === 'ACCEPTED'
                                ? 'Đã chấp nhận (ACCEPTED)'
                                : 'Con người Chấp nhận (ACCEPT)'}
                            </span>
                          </button>
                        </div>

                        {/* 6 Exportable Files */}
                        {exportedBundle && (
                          <div className="space-y-2 border-t border-[var(--border-hairline)] pt-2.5">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                                6 tệp chuẩn (Export)
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDownloadArtifact(previewFile)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                              >
                                <Download className="h-3 w-3" strokeWidth={1.75} />
                                <span>Tải {previewFile}</span>
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(Object.keys(exportedBundle) as Array<keyof ExportedSkillBundle>).map(
                                (fname) => (
                                  <button
                                    key={fname}
                                    type="button"
                                    onClick={() => setPreviewFile(fname)}
                                    className={`rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                                      previewFile === fname
                                        ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                                        : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {fname}
                                  </button>
                                ),
                              )}
                            </div>
                            <pre className="max-h-32 overflow-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
                              {exportedBundle[previewFile]}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* REAL REPLAY RUNNER */}
                  <div
                    data-testid="teach-replay-runner"
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Chạy lại trên dữ liệu mới (Real Replay)
                      </span>
                      <Layers className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
                    </div>

                    {/* Negative test quick presets */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="font-mono uppercase text-[var(--text-muted)]">
                        Kiểm thử lỗi (C):
                      </span>
                      <button
                        type="button"
                        data-testid="neg-preset-title"
                        onClick={() => applyNegativePreset('missing_title')}
                        className="rounded border border-[var(--border-hairline)] px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        Thiếu tiêu đề
                      </button>
                      <button
                        type="button"
                        data-testid="neg-preset-target"
                        onClick={() => applyNegativePreset('missing_target')}
                        className="rounded border border-[var(--border-hairline)] px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        Sai Target
                      </button>
                      <button
                        type="button"
                        data-testid="neg-preset-perm"
                        onClick={() => applyNegativePreset('missing_permission')}
                        className="rounded border border-[var(--border-hairline)] px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        Thiếu quyền
                      </button>
                    </div>

                    <div className="space-y-2 text-xs">
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          input.documentTitle
                        </span>
                        <input
                          type="text"
                          data-testid="replay-input-title"
                          value={replayTitle}
                          onChange={(e) => setReplayTitle(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          input.documentContent
                        </span>
                        <textarea
                          rows={2}
                          data-testid="replay-input-content"
                          value={replayContent}
                          onChange={(e) => setReplayContent(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          input.checklist (mỗi dòng 1 mục)
                        </span>
                        <textarea
                          rows={2}
                          data-testid="replay-input-checklist"
                          value={replayChecklistRaw}
                          onChange={(e) => setReplayChecklistRaw(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                        />
                      </label>

                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                          <span>Mục tick #</span>
                          <input
                            type="number"
                            min={0}
                            value={replayCheckIndex}
                            onChange={(e) => setReplayCheckIndex(Number(e.target.value))}
                            className="w-12 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-xs text-[var(--text-primary)]"
                          />
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                          <input
                            type="checkbox"
                            data-testid="replay-pause-checkpoint-toggle"
                            checked={replayPauseAtCheckpoint}
                            onChange={(e) => setReplayPauseAtCheckpoint(e.target.checked)}
                          />
                          <span>Dừng tại Checkpoint</span>
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                          <input
                            type="checkbox"
                            checked={replayPermissionGranted}
                            onChange={(e) => setReplayPermissionGranted(e.target.checked)}
                          />
                          <span>Cấp quyền ghi</span>
                        </label>
                      </div>

                      {replayRequireTarget && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={replayTargetPageId}
                            onChange={(e) => setReplayTargetPageId(e.target.value)}
                            placeholder="targetPageId..."
                            className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setReplayRequireTarget(false)}
                            className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            Bỏ target
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="replay-run-all-btn"
                        disabled={isReplaying || activeSession.extractedSteps.length === 0}
                        onClick={() => void handleStartReplay('run_all')}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] disabled:opacity-40 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Run All</span>
                      </button>
                      <button
                        type="button"
                        data-testid="replay-step-btn"
                        disabled={isReplaying || activeSession.extractedSteps.length === 0}
                        onClick={() => void handleStartReplay('step_by_step')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 whitespace-nowrap"
                      >
                        <StepForward className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Từng bước</span>
                      </button>
                    </div>

                    {/* Latest Replay Run Evidence & Checkpoint Recovery */}
                    {latestRun && (
                      <div
                        data-testid="latest-replay-run"
                        className="space-y-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            data-testid="latest-replay-status"
                            className={`font-mono text-[11px] font-semibold ${
                              latestRun.status === 'verified'
                                ? 'text-[var(--accent-primary)]'
                                : latestRun.status === 'blocked' || latestRun.status === 'failed'
                                  ? 'text-red-500'
                                  : 'text-[var(--accent-rust)]'
                            }`}
                          >
                            {RUN_STATUS_LABEL[latestRun.status]}
                          </span>
                          {latestRun.createdPageId && (
                            <button
                              type="button"
                              data-testid="replay-open-created-page"
                              onClick={() => onJumpToWorkspace(latestRun.createdPageId ?? undefined)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                            >
                              <FileCode2 className="h-3 w-3" strokeWidth={1.75} />
                              <span>Mở tài liệu ({latestRun.createdPageId})</span>
                            </button>
                          )}
                        </div>

                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {latestRun.nextAction}
                        </p>

                        {/* Failure Detail (Fail-Right) */}
                        {latestRun.failureDetail && (
                          <div
                            data-testid="replay-failure-detail"
                            className="space-y-1 rounded-lg border border-red-500/30 bg-red-500/5 p-2.5 text-[11px]"
                          >
                            <div className="flex items-center gap-1.5 font-semibold text-red-500">
                              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>
                                Lỗi: {latestRun.failureDetail.blockerCategory} ({latestRun.failureDetail.stepLabel})
                              </span>
                            </div>
                            <div className="text-[var(--text-secondary)]">
                              <strong>Kỳ vọng:</strong> {latestRun.failureDetail.expected}
                            </div>
                            <div className="text-[var(--text-secondary)]">
                              <strong>Thực tế:</strong> {latestRun.failureDetail.actual}
                            </div>
                            <div className="text-[var(--text-primary)]">
                              <strong>Khắc phục:</strong> {latestRun.failureDetail.recoveryRoute}
                            </div>
                          </div>
                        )}

                        {/* Human Takeover Packet */}
                        {latestRun.humanTakeover && latestRun.status === 'human_required' && (
                          <div
                            data-testid="replay-human-takeover"
                            className="space-y-1.5 rounded-lg border border-[var(--accent-rust)]/40 bg-[var(--accent-rust)]/5 p-2.5 text-[11px]"
                          >
                            <div className="font-semibold text-[var(--accent-rust)]">
                              Human Takeover: {latestRun.humanTakeover.blockedStepLabel}
                            </div>
                            <div className="text-[var(--text-secondary)]">
                              {latestRun.humanTakeover.userActionRequired}
                            </div>
                            <div className="text-[var(--text-muted)]">
                              {latestRun.humanTakeover.preservedStateSummary}
                            </div>
                            <button
                              type="button"
                              data-testid="replay-confirm-human-btn"
                              onClick={() =>
                                void handleResumeRun(
                                  latestRun,
                                  latestRun.humanTakeover?.blockedStepId,
                                )
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 text-[11px] font-semibold text-[var(--btn-primary-fg)]"
                            >
                              <UserCheck className="h-3 w-3" strokeWidth={1.75} />
                              <span>Xác nhận & Tiếp tục</span>
                            </button>
                          </div>
                        )}

                        {/* Resume / Cancel Controls for Checkpoint or Step-by-step */}
                        {(latestRun.status === 'paused_checkpoint' ||
                          latestRun.status === 'running' ||
                          latestRun.status === 'failed') && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              data-testid="replay-resume-btn"
                              onClick={() => void handleResumeRun(latestRun)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 text-[11px] font-semibold text-[var(--btn-primary-fg)]"
                            >
                              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                              <span>Tiếp tục từ Checkpoint (Idempotent)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCancelRun(latestRun)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 text-[11px] text-[var(--text-muted)] hover:text-red-500"
                            >
                              <XCircle className="h-3 w-3" strokeWidth={1.75} />
                              <span>Hủy</span>
                            </button>
                          </div>
                        )}

                        {/* Step Receipts */}
                        {latestRun.stepReceipts.length > 0 && (
                          <div className="max-h-44 space-y-1 overflow-y-auto border-t border-[var(--border-hairline)] pt-2">
                            {latestRun.stepReceipts.map((r, i) => (
                              <div
                                key={`${r.stepId}_${i}`}
                                className="flex items-start justify-between gap-2 text-[11px]"
                              >
                                <div className="min-w-0">
                                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                    #{r.stepOrder}
                                  </span>{' '}
                                  <span className="font-medium text-[var(--text-primary)]">
                                    {r.label}
                                  </span>
                                  <div className="truncate text-[10px] text-[var(--text-secondary)]">
                                    {r.actual}
                                  </div>
                                </div>
                                <span
                                  className={`shrink-0 font-mono text-[10px] font-semibold ${
                                    r.status === 'PASSED' || r.status === 'SKIPPED_IDEMPOTENT'
                                      ? 'text-[var(--accent-primary)]'
                                      : r.status === 'FAILED' || r.status === 'BLOCKED'
                                        ? 'text-red-500'
                                        : 'text-[var(--accent-rust)]'
                                  }`}
                                >
                                  {r.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* BEFORE / AFTER CAPABILITY UPLIFT COMPARISON */}
              {uplift && (
                <div
                  data-testid="capability-uplift-card"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} />
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Đo lường nâng cấp năng lực (Trước vs Sau khi dạy)
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      Chỉ số thực tế từ ghi nhận & Replay (không suy đoán)
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">Thao tác tay</div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                        {uplift.manualHumanActions} → {uplift.replayAvgHumanActions || '—'}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">Thời gian</div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                        {formatMs(uplift.manualTimeMs)} →{' '}
                        {uplift.replayAvgTimeMs ? formatMs(uplift.replayAvgTimeMs) : '—'}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">Replay thành công</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-[var(--accent-primary)] tabular-nums">
                        {uplift.successfulOutcomes}/{uplift.totalReplayRuns}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">Phục hồi Checkpoint</div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                        {uplift.recoverySuccessCount}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">Làm lại / Can thiệp</div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                        {uplift.reworkCount} / {uplift.manualInterventions}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">Tỷ lệ Verified</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-[var(--accent-primary)] tabular-nums">
                        {uplift.verificationCoveragePct}%
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
