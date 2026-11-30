import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  FileOutput,
  FileText,
  History,
  MessageSquare,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { formatViTime } from '../../core/logic';
import type {
  ArtifactItem,
  AuditLog,
  CapabilityCandidate,
  ExecutionVerificationState,
  MissionRecord,
  PipelineRun,
  Session,
  SlashCommand,
  WorkspacePage,
} from '../../core/types';
import {
  aggregateMissionWorkspace,
  getExperienceModeSpec,
  proposeCapabilityCandidate,
  SKILL_CATALOG,
} from '../../core/workspaceV3';

interface MissionExecutionPanelProps {
  mission: MissionRecord;
  activeSession?: Session | null;
  activePage?: WorkspacePage | null;
  activeSkillId?: string | null;
  pages?: WorkspacePage[];
  artifacts?: ArtifactItem[];
  auditLogs?: AuditLog[];
  pipelineRuns?: PipelineRun[];
  existingCommands?: SlashCommand[];
  onUpdateGoal?: (newTitle: string) => void;
  onLinkPage?: (pageId: string) => void;
  onSelectSkill?: (skillId: string | null) => void;
  onOpenSkillLibrary?: () => void;
  onFocusChat?: () => void;
  onVerifyStage: (stageId: string, evidenceNote: string) => void;
  onAcceptMission: (handoffNote: string) => void;
  onExportHandoff: (mission: MissionRecord) => void;
  onResetMission: () => void;
  onOpenLinkedPage?: (pageId: string) => void;
  onOpenLinkedArtifact?: (artifactId: string) => void;
  onResumeMissionContext?: (mission: MissionRecord) => void;
  onSaveCapabilityCandidate?: (candidate: CapabilityCandidate) => void;
  onClosePanel?: () => void;
}

const STATE_COLOR: Record<ExecutionVerificationState, string> = {
  PENDING: 'text-[var(--text-muted)]',
  IN_PROCESS: 'text-[var(--accent-rust)]',
  DONE: 'text-[var(--text-primary)]',
  VERIFIED: 'text-[var(--accent-primary)]',
  HOLD: 'text-amber-500',
  BLOCKED: 'text-red-500',
  UNKNOWN: 'text-[var(--text-muted)]',
};

const ARTIFACT_STATE_STYLE: Record<'ACCEPTED' | 'VERIFIED' | 'REWORK' | 'DRAFT', string> = {
  ACCEPTED: 'border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]',
  VERIFIED: 'border-[var(--accent-primary)]/25 bg-[var(--bg-elevated)] text-[var(--accent-primary)]',
  REWORK: 'border-[var(--accent-rust)]/30 bg-[var(--accent-rust)]/10 text-[var(--accent-rust)]',
  DRAFT: 'border-[var(--border-hairline)] bg-[var(--bg-chrome)] text-[var(--text-muted)]',
};

type HubTab = 'overview' | 'progress' | 'logs' | 'learning';

export const MissionExecutionPanel: React.FC<MissionExecutionPanelProps> = ({
  mission,
  activeSession = null,
  activePage = null,
  activeSkillId = null,
  pages = [],
  artifacts = [],
  auditLogs = [],
  pipelineRuns = [],
  existingCommands = [],
  onUpdateGoal,
  onLinkPage,
  onSelectSkill,
  onOpenSkillLibrary,
  onFocusChat,
  onVerifyStage,
  onAcceptMission,
  onExportHandoff,
  onResetMission,
  onOpenLinkedPage,
  onOpenLinkedArtifact,
  onResumeMissionContext,
  onSaveCapabilityCandidate,
  onClosePanel,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(mission.title);
  const [skillPickerOpen, setSkillPickerOpen] = useState(false);
  const [evidenceInput, setEvidenceInput] = useState('');
  const [handoffNote, setHandoffNote] = useState(mission.handoffNote || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Learning Loop state
  const [candidateDraft, setCandidateDraft] = useState<CapabilityCandidate | null>(
    mission.capabilityCandidate ?? null,
  );
  const [learningMsg, setLearningMsg] = useState<string | null>(null);

  const aggregation = useMemo(
    () =>
      aggregateMissionWorkspace({
        mission,
        activeSession,
        activePage,
        pages,
        artifacts,
        activeSkillId,
        auditLogs,
        pipelineRuns,
      }),
    [mission, activeSession, activePage, pages, artifacts, activeSkillId, auditLogs, pipelineRuns],
  );

  const modeSpec = getExperienceModeSpec(mission.mode);
  const execStage = mission.stages.find((s) => s.id === 'stage_execute');
  const verifyStage = mission.stages.find((s) => s.id === 'stage_verify');
  const canAccept =
    !mission.acceptedByHuman &&
    mission.state !== 'BLOCKED' &&
    execStage != null &&
    (execStage.state === 'DONE' || execStage.state === 'VERIFIED');

  const handleSaveGoal = () => {
    const trimmed = goalDraft.trim();
    if (trimmed && trimmed !== mission.title && onUpdateGoal) {
      onUpdateGoal(trimmed);
    }
    setEditingGoal(false);
  };

  const handleVerify = () => {
    const note =
      evidenceInput.trim() ||
      'Con người đã đối chiếu phản hồi/tài liệu thực tế với mục tiêu phiên.';
    onVerifyStage('stage_verify', note);
    setEvidenceInput('');
    setErrorMsg(null);
  };

  const handleAccept = () => {
    if (!canAccept) {
      setErrorMsg(
        'Chỉ được Chấp nhận (ACCEPT) khi bước thực thi có kết quả thật (DONE hoặc VERIFIED) và không bị BLOCKED.',
      );
      return;
    }
    setErrorMsg(null);
    onAcceptMission(handoffNote);
  };

  const handleProposeCandidate = () => {
    const result = proposeCapabilityCandidate({
      mission,
      existingCommands,
    });
    if (!result.ok || !result.candidate) {
      setLearningMsg(result.error || 'Chưa đủ bằng chứng thực thi để đề xuất năng lực.');
      return;
    }
    setCandidateDraft(result.candidate);
    setLearningMsg(null);
  };

  const handleSaveCandidate = () => {
    if (!candidateDraft || !onSaveCapabilityCandidate) return;
    onSaveCapabilityCandidate(candidateDraft);
    setLearningMsg(
      `Đã lưu "${candidateDraft.trigger}" ở trạng thái CANDIDATE (chưa VERIFIED/ACCEPTED).`,
    );
  };

  return (
    <div
      data-testid="mission-execution-panel"
      className="border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]/50"
    >
      {/* Compact Mission Execution Header */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex min-w-0 items-center gap-1.5 text-left"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          )}
          <Target className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
          <span
            data-testid="mission-work-id"
            className="whitespace-nowrap font-mono text-[11px] font-semibold text-[var(--text-primary)] tabular-nums"
          >
            {mission.workId}
          </span>
          <span className="whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)]">
            {modeSpec.code}
          </span>
          <span className={`whitespace-nowrap font-mono text-[10px] font-semibold ${STATE_COLOR[mission.state]}`}>
            {mission.state}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {onResumeMissionContext && (
            <button
              type="button"
              data-testid="mission-resume-btn"
              onClick={() => onResumeMissionContext(mission)}
              title="Khôi phục đúng trang tài liệu, kỹ năng và chế độ của nhiệm vụ này"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <History className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>Tiếp nối</span>
            </button>
          )}
          {mission.acceptedByHuman ? (
            <span
              data-testid="mission-accepted-badge"
              className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[10px] font-semibold text-[var(--accent-primary)]"
            >
              <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              ACCEPTED
            </span>
          ) : (
            <span className="whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)]">
              Chờ duyệt
            </span>
          )}
          {onClosePanel && (
            <button
              type="button"
              onClick={onClosePanel}
              aria-label="Đóng Mission Execution Panel"
              title="Đóng bảng Mission Execution Panel"
              className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Mission Execution Body */}
      {expanded && (
        <div
          data-testid="mission-execution-body"
          className="border-t border-[var(--border-hairline)]"
        >
          {/* Editable Work Goal Row */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/40 px-3 py-1.5">
            {editingGoal ? (
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <input
                  type="text"
                  data-testid="mission-goal-input"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveGoal();
                    if (e.key === 'Escape') {
                      setGoalDraft(mission.title);
                      setEditingGoal(false);
                    }
                  }}
                  autoFocus
                  aria-label="Mục tiêu công việc của nhiệm vụ"
                  className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="mission-goal-save"
                  onClick={handleSaveGoal}
                  className="rounded p-1 text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                  aria-label="Lưu mục tiêu"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                    Mục tiêu:{' '}
                  </span>
                  <span
                    data-testid="mission-goal-title"
                    className="text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    {mission.title}
                  </span>
                </div>
                {onUpdateGoal && (
                  <button
                    type="button"
                    data-testid="mission-goal-edit"
                    onClick={() => {
                      setGoalDraft(mission.title);
                      setEditingGoal(true);
                    }}
                    title="Chỉnh sửa mục tiêu công việc"
                    aria-label="Chỉnh sửa mục tiêu công việc"
                    className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Pencil className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                )}
              </>
            )}
          </div>

          {/* 4 Compact Mission Execution Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-3 py-1 text-[11px]">
            <button
              type="button"
              data-testid="mission-tab-overview"
              onClick={() => setActiveTab('overview')}
              className={`whitespace-nowrap rounded-md px-2 py-1 font-medium transition-colors ${
                activeTab === 'overview'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Tổng quan
            </button>
            <button
              type="button"
              data-testid="mission-tab-progress"
              onClick={() => setActiveTab('progress')}
              className={`whitespace-nowrap rounded-md px-2 py-1 font-medium transition-colors ${
                activeTab === 'progress'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Tiến trình
            </button>
            <button
              type="button"
              data-testid="mission-tab-logs"
              onClick={() => setActiveTab('logs')}
              className={`whitespace-nowrap rounded-md px-2 py-1 font-medium transition-colors ${
                activeTab === 'logs'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Nhật ký ({aggregation.executionLogs.length})
            </button>
            <button
              type="button"
              data-testid="mission-tab-learning"
              onClick={() => setActiveTab('learning')}
              className={`whitespace-nowrap rounded-md px-2 py-1 font-medium transition-colors ${
                activeTab === 'learning'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Học hỏi
            </button>
          </div>

          {/* TAB 1: AGGREGATED WORKSPACE OVERVIEW (Chat · Docs · Skills · Artifacts) */}
          {activeTab === 'overview' && (
            <div
              data-testid="mission-overview-tab"
              className="max-h-64 space-y-2.5 overflow-y-auto px-3 py-2.5 text-xs"
            >
              {/* 1. Active Chat Summary */}
              <div
                data-testid="mission-agg-chat"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <MessageSquare className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
                    <span>Hội thoại đang chạy</span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    {aggregation.chatSummary.messageCount} tin nhắn · {aggregation.chatSummary.model}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                    {aggregation.chatSummary.title}
                  </span>
                  {onFocusChat && (
                    <button
                      type="button"
                      onClick={onFocusChat}
                      className="shrink-0 whitespace-nowrap text-[10px] font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      Tiếp tục chat
                    </button>
                  )}
                </div>
                {aggregation.chatSummary.lastMessageSnippet && (
                  <p className="mt-1 line-clamp-2 text-[10px] text-[var(--text-secondary)]">
                    {aggregation.chatSummary.lastMessageSnippet}
                  </p>
                )}
              </div>

              {/* 2. Relevant Documents (Linked + Suggested) */}
              <div data-testid="mission-agg-docs" className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3 w-3" strokeWidth={1.75} />
                    Tài liệu liên quan ({aggregation.linkedDocuments.length})
                  </span>
                  {(mission.linkedSourceNames?.length ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono font-normal normal-case">
                      <BookOpen className="h-2.5 w-2.5" strokeWidth={1.75} />
                      {mission.linkedSourceNames?.length} nguồn
                    </span>
                  )}
                </div>
                {aggregation.linkedDocuments.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {aggregation.linkedDocuments.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenLinkedPage?.(p.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <FileText className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
                        <span className="max-w-[165px] truncate">{p.title || 'Trang chưa đặt tên'}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Chưa gắn trang tài liệu nào vào mục tiêu này.
                  </p>
                )}

                {aggregation.suggestedDocuments.length > 0 && onLinkPage && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[10px] text-[var(--text-muted)]">Gợi ý gắn:</span>
                    {aggregation.suggestedDocuments.slice(0, 3).map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        data-testid={`mission-link-doc-${doc.id}`}
                        onClick={() => onLinkPage(doc.id)}
                        className="inline-flex items-center gap-1 rounded border border-dashed border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Plus className="h-2.5 w-2.5 shrink-0" strokeWidth={2} />
                        <span className="max-w-[130px] truncate">{doc.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. Selected Skills */}
              <div data-testid="mission-agg-skills" className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                    Kỹ năng đã chọn ({aggregation.selectedSkills.length})
                  </span>
                  <div className="flex items-center gap-2 normal-case">
                    {onSelectSkill && (
                      <button
                        type="button"
                        data-testid="mission-pick-skill-toggle"
                        onClick={() => setSkillPickerOpen((v) => !v)}
                        className="font-medium text-[var(--accent-primary)] hover:underline"
                      >
                        {skillPickerOpen ? 'Đóng chọn' : '+ Chọn nhanh'}
                      </button>
                    )}
                    {onOpenSkillLibrary && (
                      <button
                        type="button"
                        onClick={onOpenSkillLibrary}
                        className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Thư viện
                      </button>
                    )}
                  </div>
                </div>

                {aggregation.selectedSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {aggregation.selectedSkills.map((sk) => (
                      <span
                        key={sk.id}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-rust)]/30 bg-[var(--accent-rust)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)]"
                      >
                        <span className="font-mono font-semibold text-[var(--accent-rust)]">
                          [{sk.groupId}]
                        </span>
                        <span className="max-w-[160px] truncate">{sk.name}</span>
                        {onSelectSkill && activeSkillId === sk.id && (
                          <button
                            type="button"
                            onClick={() => onSelectSkill(null)}
                            aria-label={`Gỡ kỹ năng ${sk.name}`}
                            className="ml-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-2.5 w-2.5" strokeWidth={2} />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Chưa kích hoạt kỹ năng chuyên biệt (đang dùng chế độ chuẩn).
                  </p>
                )}

                {skillPickerOpen && onSelectSkill && (
                  <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1.5">
                    {SKILL_CATALOG.map((sk) => (
                      <button
                        key={sk.id}
                        type="button"
                        data-testid={`mission-quick-skill-${sk.id}`}
                        onClick={() => {
                          onSelectSkill(sk.id);
                          setSkillPickerOpen(false);
                        }}
                        className="rounded px-1.5 py-0.5 text-left text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <span className="font-mono font-semibold text-[var(--accent-rust)]">
                          [{sk.groupId}]
                        </span>{' '}
                        {sk.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Artifact States */}
              <div data-testid="mission-agg-artifacts" className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Code2 className="h-3 w-3" strokeWidth={1.75} />
                    Trạng thái Artifact ({aggregation.artifactStates.length})
                  </span>
                </div>

                {aggregation.artifactStates.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Chưa có Artifact nào được tạo trong mục tiêu này.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {aggregation.artifactStates.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        data-testid={`mission-artifact-${art.id}`}
                        onClick={() => onOpenLinkedArtifact?.(art.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <Code2 className="h-3 w-3 shrink-0 text-[var(--accent-rust)]" strokeWidth={1.75} />
                            <span className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                              {art.title}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                              v{art.currentVersion}
                            </span>
                          </div>
                          {art.reworkNote && (
                            <p className="mt-0.5 truncate text-[10px] text-[var(--accent-rust)]">
                              Làm lại: {art.reworkNote}
                            </p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${ARTIFACT_STATE_STYLE[art.state]}`}
                        >
                          {art.stateLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PROGRESS & HUMAN GOVERNANCE */}
          {activeTab === 'progress' && (
            <div className="max-h-64 space-y-2.5 overflow-y-auto px-3 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[var(--text-muted)]">
                <span>
                  Chủ quyền: <span className="font-mono text-[var(--text-secondary)]">DONE ≠ VERIFIED ≠ ACCEPTED</span>
                </span>
                {mission.nextAction && (
                  <span className="truncate text-[var(--text-secondary)]">
                    Tiếp theo: {mission.nextAction}
                  </span>
                )}
              </div>

              {mission.blocker && (
                <div className="flex items-start gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-600 dark:text-red-300">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>Điểm nghẽn: {mission.blocker}</span>
                </div>
              )}

              {/* Stages List */}
              <div className="space-y-1.5">
                {mission.stages.map((st, idx) => (
                  <div
                    key={st.id}
                    data-testid={`mission-stage-${st.id}`}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-primary)]">
                        {idx + 1}. {st.label}
                      </span>
                      <span className={`font-mono text-[10px] font-semibold ${STATE_COLOR[st.state]}`}>
                        {st.state}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{st.expectedOutcome}</p>
                    {st.executor && (
                      <p className="mt-1 font-mono text-[10px] text-[var(--text-secondary)]">
                        Bộ thực thi: {st.executor}
                      </p>
                    )}
                    {st.evidence && (
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                        Bằng chứng: {st.evidence}
                      </p>
                    )}
                    {st.blocker && (
                      <p className="mt-1 flex items-start gap-1 text-[11px] text-red-500">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={1.75} />
                        <span>Điểm nghẽn: {st.blocker}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Verification Evidence Input */}
              {verifyStage && verifyStage.state !== 'VERIFIED' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={evidenceInput}
                    onChange={(e) => setEvidenceInput(e.target.value)}
                    placeholder="Ghi chú kiểm chứng bằng chứng thực tế…"
                    aria-label="Ghi chú kiểm chứng bằng chứng"
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                  <button
                    type="button"
                    data-testid="mission-verify-btn"
                    onClick={handleVerify}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
                    <span>Xác minh</span>
                  </button>
                </div>
              )}

              {/* Optional Handoff Note */}
              <div>
                <input
                  type="text"
                  value={handoffNote}
                  onChange={(e) => setHandoffNote(e.target.value)}
                  placeholder="Ghi chú bàn giao (Handoff) cho phiên tiếp theo…"
                  aria-label="Ghi chú bàn giao nhiệm vụ"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>

              {errorMsg && <p className="text-[11px] text-red-500">{errorMsg}</p>}

              {/* Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="mission-accept-btn"
                    onClick={handleAccept}
                    disabled={!canAccept}
                    title={
                      mission.acceptedByHuman
                        ? 'Nhiệm vụ này đã được con người chấp nhận'
                        : canAccept
                          ? 'Xác nhận chấp nhận kết quả nhiệm vụ'
                          : 'Cần có kết quả thực thi thật (DONE hoặc VERIFIED) trước khi chấp nhận'
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{mission.acceptedByHuman ? 'Đã chấp nhận' : 'Chấp nhận (ACCEPT)'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="mission-handoff-btn"
                    onClick={() => onExportHandoff(mission)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                  >
                    <FileOutput className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Xuất bàn giao</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onResetMission}
                  className="rounded px-1.5 py-1 text-[11px] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  Tạo Work ID mới
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: UNIFIED REAL EXECUTION LOGS */}
          {activeTab === 'logs' && (
            <div
              data-testid="mission-logs-tab"
              className="max-h-64 space-y-2 overflow-y-auto px-3 py-2.5 text-xs"
            >
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                  <Activity className="h-3 w-3 text-[var(--accent-primary)]" strokeWidth={1.75} />
                  Nhật ký thực thi thực tế (Biên nhận · Công cụ · Kiểm toán · Pipeline)
                </span>
                <span className="font-mono tabular-nums">{aggregation.executionLogs.length} mục</span>
              </div>

              {aggregation.executionLogs.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[var(--border-hairline)] px-3 py-2.5 text-[11px] text-[var(--text-muted)]">
                  Chưa ghi nhận lượt chạy công cụ, kiểm toán hoặc pipeline nào cho mục tiêu này.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {aggregation.executionLogs.map((log) => (
                    <div
                      key={log.id}
                      data-testid="mission-execution-log-item"
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="shrink-0 rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-[var(--text-secondary)]">
                            {log.originLabel}
                          </span>
                          <span className="truncate font-mono font-medium text-[var(--text-primary)]">
                            {log.action}
                          </span>
                        </div>
                        <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          {log.status} · {formatViTime(log.timestamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                        {log.executor}: {log.summary}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CAPABILITY LEARNING LOOP */}
          {activeTab === 'learning' && (
            <div
              data-testid="mission-learning-tab"
              className="max-h-64 space-y-2.5 overflow-y-auto px-3 py-2.5 text-xs"
            >
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Đúc kết quy trình đã có bằng chứng thực thi thành lệnh tắt tái sử dụng (<span className="font-mono">/command</span>). Hệ thống luôn đối chiếu danh mục kỹ năng & lệnh sẵn có trước và chỉ lưu ở trạng thái <span className="font-mono font-semibold text-[var(--accent-rust)]">CANDIDATE</span>.
              </p>

              {!candidateDraft ? (
                <button
                  type="button"
                  data-testid="mission-propose-capability-btn"
                  onClick={handleProposeCandidate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-rust)]" strokeWidth={1.75} />
                  <span>Đề xuất năng lực tái sử dụng (CANDIDATE)</span>
                </button>
              ) : (
                <div
                  data-testid="capability-candidate-card"
                  className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                      {candidateDraft.trigger} · {candidateDraft.label}
                    </span>
                    <span className="rounded bg-[var(--accent-rust)]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-rust)]">
                      {candidateDraft.status}
                    </span>
                  </div>

                  {candidateDraft.duplicateOf && (
                    <div className="flex items-start gap-1.5 rounded bg-amber-500/10 px-2 py-1 text-[10px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={1.75} />
                      <span>Phát hiện trùng lặp tiềm năng với {candidateDraft.duplicateOf}. Cân nhắc tái sử dụng thay vì tạo mới.</span>
                    </div>
                  )}

                  <pre className="whitespace-pre-wrap rounded bg-[var(--code-bg)] p-2 font-mono text-[10px] text-[var(--text-secondary)]">
                    {candidateDraft.template}
                  </pre>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="mission-save-candidate-btn"
                      onClick={handleSaveCandidate}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--btn-primary-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
                    >
                      <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                      <span>Lưu CANDIDATE vào Lệnh tắt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCandidateDraft(null)}
                      className="rounded-md px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              )}

              {learningMsg && (
                <p
                  data-testid="mission-learning-status"
                  className="text-[11px] font-medium text-[var(--accent-primary)]"
                >
                  {learningMsg}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
