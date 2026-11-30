import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  FileOutput,
  FileText,
  History,
  Layers,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { formatViTime } from '../../core/logic';
import type {
  ArtifactItem,
  CapabilityCandidate,
  ExecutionVerificationState,
  MissionRecord,
  SlashCommand,
  WorkspacePage,
} from '../../core/types';
import { getExperienceModeSpec, proposeCapabilityCandidate } from '../../core/workspaceV3';

interface MissionExecutionPanelProps {
  mission: MissionRecord;
  pages?: WorkspacePage[];
  artifacts?: ArtifactItem[];
  existingCommands?: SlashCommand[];
  onVerifyStage: (stageId: string, evidenceNote: string) => void;
  onAcceptMission: (handoffNote: string) => void;
  onExportHandoff: (mission: MissionRecord) => void;
  onResetMission: () => void;
  onOpenLinkedPage?: (pageId: string) => void;
  onOpenLinkedArtifact?: (artifactId: string) => void;
  onResumeMissionContext?: (mission: MissionRecord) => void;
  onSaveCapabilityCandidate?: (candidate: CapabilityCandidate) => void;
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

type HubTab = 'progress' | 'assets' | 'learning';

export const MissionExecutionPanel: React.FC<MissionExecutionPanelProps> = ({
  mission,
  pages = [],
  artifacts = [],
  existingCommands = [],
  onVerifyStage,
  onAcceptMission,
  onExportHandoff,
  onResetMission,
  onOpenLinkedPage,
  onOpenLinkedArtifact,
  onResumeMissionContext,
  onSaveCapabilityCandidate,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<HubTab>('progress');
  const [evidenceInput, setEvidenceInput] = useState('');
  const [handoffNote, setHandoffNote] = useState(mission.handoffNote || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Learning Loop state
  const [candidateDraft, setCandidateDraft] = useState<CapabilityCandidate | null>(
    mission.capabilityCandidate ?? null,
  );
  const [learningMsg, setLearningMsg] = useState<string | null>(null);

  const modeSpec = getExperienceModeSpec(mission.mode);
  const execStage = mission.stages.find((s) => s.id === 'stage_execute');
  const verifyStage = mission.stages.find((s) => s.id === 'stage_verify');
  const canAccept =
    !mission.acceptedByHuman &&
    mission.state !== 'BLOCKED' &&
    execStage != null &&
    (execStage.state === 'DONE' || execStage.state === 'VERIFIED');

  const linkedPages = (mission.linkedPageIds ?? [])
    .map((id) => pages.find((p) => p.id === id))
    .filter((p): p is WorkspacePage => Boolean(p));

  const linkedArtifacts = (mission.linkedArtifactIds ?? [])
    .map((id) => artifacts.find((a) => a.id === id))
    .filter((a): a is ArtifactItem => Boolean(a));

  const receipts = mission.executionReceipts ?? [];
  const linkedCount =
    linkedPages.length +
    linkedArtifacts.length +
    (mission.linkedSourceNames?.length ?? 0) +
    receipts.length;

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
      {/* Compact Outcome Hub Header */}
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
        </div>
      </div>

      {/* Collapsible Outcome Hub Body */}
      {expanded && (
        <div
          data-testid="mission-execution-body"
          className="border-t border-[var(--border-hairline)]"
        >
          {/* 3 Compact Hub Tabs */}
          <div className="flex items-center gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-3 py-1 text-[11px]">
            <button
              type="button"
              data-testid="mission-tab-progress"
              onClick={() => setActiveTab('progress')}
              className={`rounded-md px-2 py-1 font-medium transition-colors ${
                activeTab === 'progress'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Tiến trình
            </button>
            <button
              type="button"
              data-testid="mission-tab-assets"
              onClick={() => setActiveTab('assets')}
              className={`rounded-md px-2 py-1 font-medium transition-colors ${
                activeTab === 'assets'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Tài sản & Bằng chứng ({linkedCount})
            </button>
            <button
              type="button"
              data-testid="mission-tab-learning"
              onClick={() => setActiveTab('learning')}
              className={`rounded-md px-2 py-1 font-medium transition-colors ${
                activeTab === 'learning'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Học hỏi
            </button>
          </div>

          {/* TAB 1: PROGRESS & GOVERNANCE */}
          {activeTab === 'progress' && (
            <div className="max-h-60 space-y-2.5 overflow-y-auto px-3 py-2.5 text-xs">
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

          {/* TAB 2: LINKED ASSETS & REAL EXECUTION RECEIPTS */}
          {activeTab === 'assets' && (
            <div
              data-testid="mission-assets-tab"
              className="max-h-60 space-y-2.5 overflow-y-auto px-3 py-2.5 text-xs"
            >
              {/* Linked Pages */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <FileText className="h-3 w-3" strokeWidth={1.75} />
                  <span>Trang tài liệu liên kết ({linkedPages.length})</span>
                </div>
                {linkedPages.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">Chưa liên kết trang tài liệu nào.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedPages.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenLinkedPage?.(p.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <FileText className="h-3 w-3 text-[var(--accent-primary)]" strokeWidth={1.75} />
                        <span className="max-w-[180px] truncate">{p.title || 'Trang chưa đặt tên'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Linked Artifacts */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Code2 className="h-3 w-3" strokeWidth={1.75} />
                  <span>Artifact liên kết ({linkedArtifacts.length})</span>
                </div>
                {linkedArtifacts.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">Chưa có Artifact nào được tạo trong nhiệm vụ này.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedArtifacts.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => onOpenLinkedArtifact?.(art.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Code2 className="h-3 w-3 text-[var(--accent-rust)]" strokeWidth={1.75} />
                        <span className="max-w-[160px] truncate">{art.title}</span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          v{art.currentVersion}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Sources used */}
              {(mission.linkedSourceNames?.length ?? 0) > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <BookOpen className="h-3 w-3" strokeWidth={1.75} />
                    <span>Nguồn đã sử dụng ({mission.linkedSourceNames?.length})</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {mission.linkedSourceNames?.join(', ')}
                  </p>
                </div>
              )}

              {/* Execution Receipts */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Layers className="h-3 w-3" strokeWidth={1.75} />
                  <span>Biên nhận thực thi thật ({receipts.length})</span>
                </div>
                {receipts.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Chưa có biên nhận gọi công cụ hoặc thực thi nào trong nhiệm vụ này.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {receipts.slice(0, 8).map((r) => (
                      <div
                        key={r.id}
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium text-[var(--text-primary)]">
                            {r.action}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                            {r.status.toUpperCase()} · {formatViTime(r.timestamp)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                          {r.executor}: {r.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: CAPABILITY LEARNING LOOP */}
          {activeTab === 'learning' && (
            <div
              data-testid="mission-learning-tab"
              className="max-h-60 space-y-2.5 overflow-y-auto px-3 py-2.5 text-xs"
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
