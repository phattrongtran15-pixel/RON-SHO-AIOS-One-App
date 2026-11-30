import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileText,
  Globe,
  Layers,
  Paperclip,
  ShieldAlert,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { formatViTime } from '../../core/logic';
import { computeContextProvenance, type SkillDefinition } from '../../core/workspaceV3';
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
}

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
}) => {
  const [expanded, setExpanded] = useState(false);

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
    ],
  );

  const totalItems = provenance.entries.length + attachments.length;

  return (
    <div
      data-testid="context-basket"
      className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70"
    >
      {/* Compact Header Row */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
        <button
          type="button"
          data-testid="context-basket-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          )}
          <span className="shrink-0 whitespace-nowrap font-medium text-[var(--text-primary)]">
            Ngữ cảnh gửi AI
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
            ({totalItems})
          </span>
          {provenance.totalIncludedChars > 0 && !(showOperatorMeta && activeMission) && (
            <span className="hidden shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)] tabular-nums sm:inline">
              · {provenance.totalIncludedChars.toLocaleString('vi-VN')} ký tự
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

        <div className="flex shrink-0 items-center gap-2">
          {showOperatorMeta && activeMission && (
            <span
              className="font-mono text-[10px] text-[var(--accent-rust)] tabular-nums"
              title={`Work ID đang theo dõi: ${activeMission.workId}`}
            >
              {activeMission.workId}
            </span>
          )}
          {activePage && (
            <button
              type="button"
              data-testid="context-toggle-active-page"
              onClick={() => onToggleIncludeActivePage(!includeActivePage)}
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                includeActivePage
                  ? 'text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]'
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

      {/* Expanded Provenance Inspection */}
      {expanded && (
        <div
          data-testid="context-basket-body"
          className="max-h-56 space-y-2 overflow-y-auto border-t border-[var(--border-hairline)] bg-[var(--bg-chrome)]/40 px-3 py-2.5 text-xs"
        >
          <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
            <span>Nguồn gốc, phạm vi quyền & ngân sách ngữ cảnh gửi cho AI</span>
            <span className="font-mono tabular-nums">
              Tổng: {provenance.totalIncludedChars.toLocaleString('vi-VN')} ký tự
            </span>
          </div>

          {provenance.entries.map((entry) => {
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
                        : Target;

            return (
              <div
                key={entry.id}
                data-testid={`provenance-item-${entry.sourceKind}`}
                className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2"
              >
                <div className="flex min-w-0 items-start gap-2">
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
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {entry.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {entry.sourceOrigin}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                      <span>Quyền: {entry.permissionScope}</span>
                      {entry.updatedAt ? <span>· Cập nhật {formatViTime(entry.updatedAt)}</span> : null}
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

          {/* Draft Attachments */}
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
                <span className="truncate text-[var(--text-primary)]">{att.name}</span>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  ({Math.max(1, Math.round(att.size / 1024))} KB)
                </span>
              </div>
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                aria-label={`Gỡ tệp đính kèm ${att.name}`}
                className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          ))}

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
