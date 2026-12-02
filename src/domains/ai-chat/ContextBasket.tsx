import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Globe,
  Layers,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  computeContextProvenance,
  type ProvenanceConfidenceLevel,
  type SkillDefinition,
} from '../../core/workspaceV3';
import type {
  Attachment,
  ContextBlock,
  MissionRecord,
  SourceDoc,
  WorkspacePage,
} from '../../core/types';

interface ContextBasketProps {
  activePage: WorkspacePage | null;
  includeActivePage: boolean;
  onToggleIncludeActivePage: (include: boolean) => void;
  activeSkill: SkillDefinition | null;
  onClearActiveSkill: () => void;
  activeContexts: ContextBlock[];
  onRemoveContext: (contextId: string) => void;
  enabledSources: SourceDoc[];
  strictSourcesOnly: boolean;
  webSearchEnabled?: boolean;
  showOperatorMeta?: boolean;
  onOpenNotebook: () => void;
  attachments: Attachment[];
  onRemoveAttachment: (attachmentId: string) => void;
  activeMission: MissionRecord | null;
  masterInstructionsEnabled?: boolean;
  masterInstructionsTokens?: number;
  onToggleMasterInstructions?: () => void;
  onOpenPersonalization?: () => void;
}

const CONFIDENCE_STYLE: Record<ProvenanceConfidenceLevel, string> = {
  high: 'border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]',
  medium: 'border-[var(--accent-rust)]/30 bg-[var(--accent-rust)]/10 text-[var(--accent-rust)]',
  low: 'border-red-500/30 bg-red-500/10 text-red-500',
};

const CONFIDENCE_TEXT_COLOR: Record<ProvenanceConfidenceLevel, string> = {
  high: 'text-[var(--accent-primary)]',
  medium: 'text-[var(--accent-rust)]',
  low: 'text-red-500',
};

export const ContextBasket: React.FC<ContextBasketProps> = ({
  activePage,
  includeActivePage,
  onToggleIncludeActivePage,
  activeSkill,
  onClearActiveSkill,
  activeContexts,
  onRemoveContext,
  enabledSources,
  strictSourcesOnly,
  webSearchEnabled = false,
  showOperatorMeta = false,
  onOpenNotebook,
  attachments,
  onRemoveAttachment,
  activeMission,
  masterInstructionsEnabled = false,
  masterInstructionsTokens = 0,
  onToggleMasterInstructions,
  onOpenPersonalization,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false);

  const provenance = useMemo(
    () =>
      computeContextProvenance({
        activePage,
        includeActivePage,
        strictSourcesOnly,
        enabledSources,
        activeContexts,
        webSearchEnabled,
        activeSkillId: activeSkill?.id ?? null,
        mission: activeMission,
        attachments,
      }),
    [
      activePage,
      includeActivePage,
      strictSourcesOnly,
      enabledSources,
      activeContexts,
      webSearchEnabled,
      activeSkill,
      activeMission,
      attachments,
    ],
  );

  const totalItems = provenance.entries.length;
  const needsReviewCount = provenance.mediumCount + provenance.lowCount;
  const visibleEntries = onlyNeedsReview
    ? provenance.entries.filter((e) => e.confidenceLevel !== 'high')
    : provenance.entries;

  return (
    <div
      data-testid="context-basket"
      className="border-b border-[var(--border-hairline)] bg-transparent"
    >
      {/* Ultra-Quiet Single-Line Provenance Trigger (Expands on Click) */}
      <div className="flex items-center justify-between gap-2 px-3 py-1 text-[11px]">
        <button
          type="button"
          data-testid="context-basket-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
        >
          {expanded ? (
            <ChevronDown className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          ) : (
            <ChevronRight className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          )}
          <span className="shrink-0 whitespace-nowrap font-medium text-[var(--text-secondary)]">
            Ngữ cảnh
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono text-[10px] tabular-nums">
            ({totalItems})
          </span>
          {totalItems > 0 && !(showOperatorMeta && activeMission) && (
            <span
              data-testid="context-overall-confidence"
              title={`Độ tin cậy ngữ cảnh trung bình: ${provenance.overallConfidenceLabel} (${provenance.overallConfidenceScore}%)`}
              className={`hidden shrink-0 items-center gap-1 whitespace-nowrap font-mono text-[10px] tabular-nums sm:inline-flex ${CONFIDENCE_TEXT_COLOR[provenance.overallConfidenceLevel]}`}
            >
              <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>{provenance.overallConfidenceScore}%</span>
            </span>
          )}
          {provenance.anyTruncated && (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-mono text-[10px] text-[var(--accent-rust)]"
              title="Một số tài liệu dài hơn ngân sách ngữ cảnh sẽ được trích đoạn thông minh theo câu hỏi"
            >
              <AlertCircle className="h-3 w-3" strokeWidth={1.75} />
              <span>Cắt lọc</span>
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {showOperatorMeta && activeMission && (
            <span
              className="whitespace-nowrap font-mono text-[10px] text-[var(--accent-rust)] tabular-nums"
              title={`Work ID đang theo dõi: ${activeMission.workId}`}
            >
              {activeMission.workId}
            </span>
          )}
          {onToggleMasterInstructions && (
            <button
              type="button"
              data-testid="context-toggle-master-instructions"
              onClick={onToggleMasterInstructions}
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                masterInstructionsEnabled
                  ? 'text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]'
                  : 'text-[var(--text-muted)] line-through hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title={
                masterInstructionsEnabled
                  ? `Đang nạp Chỉ thị nền RON-SHO.md (~${masterInstructionsTokens} tokens) — nhấn để tắt tạm nhằm tiết kiệm token`
                  : 'Chỉ thị nền RON-SHO.md đang tắt — nhấn để bật nạp tự động vào System Instruction'
              }
            >
              RON-SHO.md {masterInstructionsEnabled ? `~${masterInstructionsTokens}t` : 'Tắt'}
            </button>
          )}
          {activePage && (
            <button
              type="button"
              data-testid="context-toggle-active-page"
              onClick={() => onToggleIncludeActivePage(!includeActivePage)}
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                includeActivePage
                  ? 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] line-through hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title={
                includeActivePage
                  ? 'Nhấn để tách trang hiện tại khỏi ngữ cảnh gửi AI'
                  : 'Nhấn để cấp lại trang hiện tại vào ngữ cảnh AI'
              }
            >
              {includeActivePage ? 'Đọc trang' : 'Bỏ trang'}
            </button>
          )}
        </div>
      </div>

      {/* Expanded Provenance Verification Inspector */}
      {expanded && (
        <div
          data-testid="context-basket-body"
          className="max-h-64 space-y-2 overflow-y-auto border-t border-[var(--border-hairline)] bg-[var(--bg-chrome)]/40 px-3 py-2.5 text-xs"
        >
          {/* Provenance Summary & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-[var(--text-muted)]">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
              <span className="font-medium text-[var(--text-secondary)]">
                Xác minh nguồn gốc phản hồi AI
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono tabular-nums">
              {totalItems > 0 && (
                <span className={`font-semibold ${CONFIDENCE_TEXT_COLOR[provenance.overallConfidenceLevel]}`}>
                  Tin cậy: {provenance.overallConfidenceLabel} ({provenance.overallConfidenceScore}%)
                </span>
              )}
              <span>· {provenance.totalIncludedChars.toLocaleString('vi-VN')} ký tự</span>
            </div>
          </div>

          {onToggleMasterInstructions && (
            <div
              data-testid="context-master-instructions-card"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>Chỉ thị nền (RON-SHO.md) &amp; Tính cách AI</span>
                  <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    ~{masterInstructionsTokens} tokens
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                  {masterInstructionsEnabled
                    ? 'Đang tự động nạp Hồ sơ Chủ nhân, Tri thức RON-SHO.md và Phong cách AI vào System Instruction.'
                    : 'Đang tạm tắt để tiết kiệm ngân sách token cho phiên này.'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {onOpenPersonalization && (
                  <button
                    type="button"
                    data-testid="context-open-personalization"
                    onClick={onOpenPersonalization}
                    className="rounded px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    Chỉnh sửa
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleMasterInstructions}
                  className="rounded border border-[var(--border-hairline)] px-2 py-1 text-[10px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  {masterInstructionsEnabled ? 'Tắt tạm' : 'Bật lại'}
                </button>
              </div>
            </div>
          )}

          {needsReviewCount > 0 && (
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-[var(--text-muted)]">
                {provenance.highCount} cao · {provenance.mediumCount} trung bình · {provenance.lowCount} thấp
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setOnlyNeedsReview(false)}
                  className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                    !onlyNeedsReview
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Tất cả ({totalItems})
                </button>
                <button
                  type="button"
                  data-testid="context-filter-review"
                  onClick={() => setOnlyNeedsReview(true)}
                  className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                    onlyNeedsReview
                      ? 'bg-[var(--accent-rust)]/15 text-[var(--accent-rust)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Cần kiểm tra ({needsReviewCount})
                </button>
              </div>
            </div>
          )}

          {/* Provenance Items List */}
          {visibleEntries.map((entry) => {
            const Icon =
              entry.sourceKind === 'active_page'
                ? FileText
                : entry.sourceKind === 'notebook_source'
                  ? BookOpen
                  : entry.sourceKind === 'knowledge_block'
                    ? Layers
                    : entry.sourceKind === 'web_search'
                      ? Globe
                      : entry.sourceKind === 'active_skill'
                        ? Sparkles
                        : entry.sourceKind === 'attachment'
                          ? Paperclip
                          : Target;

            return (
              <div
                key={entry.id}
                data-testid={`provenance-item-${entry.sourceKind}`}
                className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <Icon
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      entry.sourceKind === 'active_page'
                        ? 'text-[var(--accent-primary)]'
                        : entry.sourceKind === 'active_skill'
                          ? 'text-[var(--accent-rust)]'
                          : 'text-[var(--text-secondary)]'
                    }`}
                    strokeWidth={1.75}
                  />
                  <div className="min-w-0 flex-1">
                    {/* Title + Confidence Badge */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {entry.label}
                      </span>
                      <span
                        data-testid={`provenance-confidence-${entry.sourceKind}`}
                        title={entry.confidenceReason}
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${CONFIDENCE_STYLE[entry.confidenceLevel]}`}
                      >
                        Độ tin cậy: {entry.confidenceLabel} {entry.confidenceScore}%
                      </span>
                    </div>

                    {/* Explicit Provenance Row: Source + Last Sync Time */}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-[var(--text-secondary)]">
                      <span data-testid={`provenance-source-${entry.sourceKind}`}>
                        <span className="text-[var(--text-muted)]">Nguồn:</span>{' '}
                        <span className="font-mono">{entry.sourceOrigin}</span>
                      </span>
                      <span
                        data-testid={`provenance-sync-${entry.sourceKind}`}
                        className="inline-flex items-center gap-1 tabular-nums"
                      >
                        <Clock className="h-2.5 w-2.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
                        <span className="text-[var(--text-muted)]">Đồng bộ:</span>{' '}
                        <span>{entry.lastSyncLabel}</span>
                      </span>
                    </div>

                    {/* Confidence Rationale + Budget/Permission */}
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                      <span>{entry.confidenceReason}</span>
                      {entry.totalChars > 0 && (
                        <span
                          className={
                            entry.truncated
                              ? 'font-mono font-medium text-[var(--accent-rust)]'
                              : 'font-mono'
                          }
                        >
                          · {entry.budgetNote}
                        </span>
                      )}
                    </div>

                    {entry.sourceKind === 'knowledge_block' && (
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                        <ShieldAlert className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                        <span>Bộ nhớ tham khảo ≠ Thẩm quyền thực thi</span>
                      </div>
                    )}
                  </div>
                </div>

                {entry.sourceKind === 'active_page' && (
                  <button
                    type="button"
                    onClick={() => onToggleIncludeActivePage(false)}
                    className="shrink-0 rounded px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    Tách
                  </button>
                )}
                {entry.sourceKind === 'active_skill' && (
                  <button
                    type="button"
                    onClick={onClearActiveSkill}
                    aria-label="Gỡ kỹ năng đang kích hoạt"
                    className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
                {entry.sourceKind === 'knowledge_block' && (
                  <button
                    type="button"
                    onClick={() => onRemoveContext(entry.id.replace(/^ctx:/, ''))}
                    aria-label={`Gỡ tri thức nền ${entry.label}`}
                    className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
                {entry.sourceKind === 'notebook_source' && (
                  <button
                    type="button"
                    onClick={onOpenNotebook}
                    className="shrink-0 rounded px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    Nguồn
                  </button>
                )}
                {entry.sourceKind === 'attachment' && (
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(entry.id.replace(/^att:/, ''))}
                    aria-label={`Gỡ tệp đính kèm ${entry.label}`}
                    className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            );
          })}

          {/* Detached active page hint */}
          {activePage && !includeActivePage && !strictSourcesOnly && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--border-hairline)] px-2.5 py-1.5 text-[11px] text-[var(--text-muted)]">
              <span>Trang "{activePage.title || 'Trang hiện tại'}" đang tạm tách khỏi ngữ cảnh AI.</span>
              <button
                type="button"
                onClick={() => onToggleIncludeActivePage(true)}
                className="shrink-0 font-medium text-[var(--accent-primary)] hover:underline"
              >
                Bật lại
              </button>
            </div>
          )}

          {totalItems === 0 && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Chưa có mục ngữ cảnh nào được gắn vào phiên này. Mọi câu hỏi sẽ chạy độc lập.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
