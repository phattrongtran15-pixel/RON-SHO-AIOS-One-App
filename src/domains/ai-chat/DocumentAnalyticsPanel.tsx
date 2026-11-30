import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  History,
  PanelRightOpen,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatViDateTime,
  formatViRelativeTime,
  type DocumentAnalytics,
} from '../../core/logic';
import type { WorkspacePage } from '../../core/types';

interface DocumentAnalyticsPanelProps {
  page: WorkspacePage;
  analytics: DocumentAnalytics;
  onClose: () => void;
  onSaveRevision: () => void;
  onRestoreVersion: (versionNumber: number) => void;
}

interface DocumentAnalyticsInlineProps {
  page: WorkspacePage;
  analytics: DocumentAnalytics;
  onOpenPanel: () => void;
  onSaveRevision: () => void;
  onRestoreVersion: (versionNumber: number) => void;
}

export const DocumentAnalyticsInline: React.FC<DocumentAnalyticsInlineProps> = ({
  page,
  analytics,
  onOpenPanel,
  onSaveRevision,
  onRestoreVersion,
}) => {
  const [expanded, setExpanded] = useState(true);
  const recentRevisions = analytics.revisions.slice(0, 3);
  const latestRevision = analytics.revisions[0] ?? null;

  return (
    <section
      data-testid="document-analytics-inline"
      aria-label="Analytics tài liệu"
      className="mt-12 border-t border-[var(--border-hairline)] pt-6"
    >
      {/* Header Row (uses non-heading elements so TableOfContents H1-H3 scanner stays pure) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 rounded-[8px] py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:text-[var(--text-secondary)]"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
          )}
          <BarChart3 className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
          <span>Analytics</span>
          <span className="font-normal text-[var(--text-muted)] tabular-nums">
            · {analytics.wordCount.toLocaleString('vi-VN')} từ · {analytics.readingTimeLabel}
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="inline-analytics-save-btn"
            onClick={onSaveRevision}
            className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <Save className="h-3 w-3" strokeWidth={1.75} />
            <span>Lưu mốc</span>
          </button>
          <button
            type="button"
            data-testid="inline-analytics-open-panel-btn"
            onClick={onOpenPanel}
            className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            <PanelRightOpen className="h-3 w-3" strokeWidth={1.75} />
            <span>Chi tiết</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3.5 space-y-3.5">
          {/* 3 Core Analytics Metrics */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div
              data-testid="inline-analytics-reading-time"
              className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/65 px-3.5 py-3"
            >
              <div
                title="Thời gian đọc ước tính"
                className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]"
              >
                <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Thời gian đọc</span>
              </div>
              <div className="mt-1.5 text-base font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {analytics.readingTimeLabel}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                Ước tính ~200 từ/phút
              </div>
            </div>

            <div
              data-testid="inline-analytics-word-count"
              className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/65 px-3.5 py-3"
            >
              <div
                title="Tổng số lượng từ"
                className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Tổng số lượng từ</span>
              </div>
              <div className="mt-1.5 text-base font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {analytics.wordCount.toLocaleString('vi-VN')} từ
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                {analytics.characterCount.toLocaleString('vi-VN')} ký tự · {analytics.headingCount} tiêu đề
              </div>
            </div>

            <div
              data-testid="inline-analytics-revisions-summary"
              className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/65 px-3.5 py-3"
            >
              <div
                title="Lịch sử sửa đổi"
                className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]"
              >
                <History className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Lịch sử sửa đổi</span>
              </div>
              <div className="mt-1.5 text-base font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {analytics.revisionCount} phiên bản
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                {latestRevision
                  ? `Mới nhất: v${latestRevision.version} · ${formatViRelativeTime(page.updatedAt)}`
                  : `Cập nhật ${formatViRelativeTime(page.updatedAt)}`}
              </div>
            </div>
          </div>

          {/* Recent Saved Revisions List */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/45 p-3">
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-muted)]">
              <span>Các lần sửa đổi gần nhất</span>
              {analytics.revisionCount > 3 && (
                <button
                  type="button"
                  onClick={onOpenPanel}
                  className="text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[var(--text-primary)] hover:underline"
                >
                  Xem tất cả ({analytics.revisionCount})
                </button>
              )}
            </div>

            {recentRevisions.length === 0 ? (
              <p className="py-1.5 text-xs text-[var(--text-muted)]">
                Chưa có phiên bản nào được lưu. Nhấn <strong>Lưu mốc</strong> để ghi lại lịch sử sửa đổi của trang này.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {recentRevisions.map((rev) => {
                  const deltaText =
                    rev.wordDelta > 0
                      ? `+${rev.wordDelta} từ`
                      : rev.wordDelta < 0
                        ? `${rev.wordDelta} từ`
                        : '0 thay đổi';
                  return (
                    <div
                      key={rev.version}
                      data-testid="inline-analytics-revision-item"
                      className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                          v{rev.version}
                        </span>
                        <span className="truncate text-[var(--text-secondary)]">{rev.note}</span>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          · {rev.wordCount.toLocaleString('vi-VN')} từ ({deltaText})
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {formatViDateTime(rev.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRestoreVersion(rev.version)}
                          className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] px-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                          <span>Khôi phục</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export const DocumentAnalyticsPanel: React.FC<DocumentAnalyticsPanelProps> = ({
  page,
  analytics,
  onClose,
  onSaveRevision,
  onRestoreVersion,
}) => {
  return (
    <aside
      data-testid="document-analytics-panel"
      role="region"
      aria-label="Analytics tài liệu"
      className="absolute right-0 top-[44px] bottom-0 z-20 flex w-80 max-w-full flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
      style={{ boxShadow: 'var(--shadow-popover)' }}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">Analytics</div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Tiến độ & lịch sử trang hiện tại
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="close-analytics-panel"
          onClick={onClose}
          aria-label="Đóng Analytics"
          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-7 md:w-7 md:min-h-0 md:min-w-0"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {/* Core Metrics Grid: Reading Time, Word Count, Revisions */}
        <section aria-label="Chỉ số tài liệu">
          <div className="grid grid-cols-2 gap-2">
            <div
              data-testid="analytics-reading-time"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Thời gian đọc</span>
              </div>
              <div className="mt-1.5 text-lg font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {analytics.readingTimeLabel}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                ~200 từ / phút
              </div>
            </div>

            <div
              data-testid="analytics-word-count"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Số lượng từ</span>
              </div>
              <div className="mt-1.5 text-lg font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {analytics.wordCount.toLocaleString('vi-VN')}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                {analytics.characterCount.toLocaleString('vi-VN')} ký tự
              </div>
            </div>
          </div>

          {/* Secondary Structure Breakdown */}
          <div className="mt-2 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2">
              <div className="text-[10px] text-[var(--text-muted)]">Tiêu đề</div>
              <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {analytics.headingCount}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2">
              <div className="text-[10px] text-[var(--text-muted)]">Đoạn văn</div>
              <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {analytics.paragraphCount}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2">
              <div className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                <Sparkles className="h-2.5 w-2.5" strokeWidth={1.75} />
                <span>Đoạn AI</span>
              </div>
              <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {analytics.aiSegmentsCount}
              </div>
            </div>
          </div>
        </section>

        {/* Checklist Progress (when page contains tasks) */}
        {analytics.checklistTotal > 0 && (
          <section
            data-testid="analytics-checklist-progress"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                <CheckSquare className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <span>Tiến độ đầu việc</span>
              </span>
              <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                {analytics.checklistCompleted}/{analytics.checklistTotal} ({analytics.checklistProgressPct}%)
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-active)]">
              <div
                className="h-full rounded-full bg-[var(--btn-primary-bg)] transition-[width] duration-200"
                style={{ width: `${analytics.checklistProgressPct}%` }}
              />
            </div>
          </section>
        )}

        {/* Activity Summary */}
        <section className="flex items-center justify-between gap-2 border-y border-[var(--border-hairline)] py-2.5 text-[11px] text-[var(--text-muted)] tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Tạo lúc {formatViDateTime(page.createdAt)}</span>
          </span>
          <span className="shrink-0 text-[var(--text-secondary)]">
            {formatViRelativeTime(page.updatedAt)}
          </span>
        </section>

        {/* Revision History Section */}
        <section aria-label="Lịch sử sửa đổi">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <History className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
              <span>Lịch sử sửa đổi</span>
              <span
                data-testid="analytics-revision-count"
                className="font-mono text-[11px] font-normal text-[var(--text-muted)] tabular-nums"
              >
                ({analytics.revisionCount})
              </span>
            </div>
            <button
              type="button"
              data-testid="analytics-save-revision-btn"
              onClick={onSaveRevision}
              className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
            >
              <Save className="h-3 w-3" strokeWidth={1.75} />
              <span>Lưu mốc</span>
            </button>
          </div>

          {analytics.revisions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] px-3 py-6 text-center text-xs leading-relaxed text-[var(--text-muted)]">
              Chưa có mốc sửa đổi nào được lưu. Nhấn <strong>Lưu mốc</strong> để ghi nhận tiến độ hiện tại.
            </div>
          ) : (
            <div data-testid="analytics-revision-list" className="space-y-2">
              {analytics.revisions.map((rev) => {
                const deltaText =
                  rev.wordDelta > 0
                    ? `+${rev.wordDelta} từ`
                    : rev.wordDelta < 0
                      ? `${rev.wordDelta} từ`
                      : '0 thay đổi';
                return (
                  <div
                    key={rev.version}
                    data-testid="analytics-revision-item"
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                          v{rev.version}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          {rev.wordCount.toLocaleString('vi-VN')} từ · {deltaText}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRestoreVersion(rev.version)}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                        <span>Khôi phục</span>
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{rev.note}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                      {formatViDateTime(rev.createdAt)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
