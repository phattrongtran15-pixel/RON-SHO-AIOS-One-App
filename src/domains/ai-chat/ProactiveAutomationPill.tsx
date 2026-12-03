import React, { useMemo, useState } from 'react';
import {
  buildProactiveAutomationSuggestions,
  type ProactiveAutomationSuggestion,
} from '../../core/smartOperations';

interface ProactiveAutomationPillProps {
  bridgeConnected: boolean | null;
  artifactsCount: number;
  activeWorkerCount: number;
  staleArtifactsCount?: number;
  onFillPrompt: (prompt: string) => void;
  onRunNow: (prompt: string) => void;
  onScheduleRecurring: (suggestion: ProactiveAutomationSuggestion) => void;
}

export const ProactiveAutomationPill: React.FC<ProactiveAutomationPillProps> = ({
  bridgeConnected,
  artifactsCount,
  activeWorkerCount,
  staleArtifactsCount = 0,
  onFillPrompt,
  onRunNow,
  onScheduleRecurring,
}) => {
  const suggestions = useMemo(
    () =>
      buildProactiveAutomationSuggestions({
        bridgeConnected,
        artifactsCount,
        activeWorkerCount,
        staleArtifactsCount,
      }),
    [bridgeConnected, artifactsCount, activeWorkerCount, staleArtifactsCount],
  );

  const [dismissed, setDismissed] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [hovered, setHovered] = useState(false);

  if (dismissed || suggestions.length === 0) return null;

  const current = suggestions[activeIdx % suggestions.length];

  return (
    <div
      data-testid="proactive-automation-pill-wrapper"
      className="relative mt-2 w-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setHovered(false);
        }
      }}
    >
      {/* Hover-expanded High-Contrast Brief Popover (pb-2 hover bridge prevents mouse-leave gap) */}
      {hovered && (
        <div className="absolute right-0 bottom-full left-0 z-30 pb-2">
          <div
            data-testid="proactive-automation-brief"
            role="region"
            aria-label="Đề bài gợi ý tự động hóa từ Trợ lý Dot & Ambient"
            className="rounded-xl border border-[var(--border-strong)] bg-[#11141b] p-4 text-xs text-[var(--text-primary)] shadow-2xl"
          >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
            <div className="flex items-center gap-2">
              <span className="rounded border border-sky-400/35 bg-sky-950/60 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                {current.categoryLabel}
              </span>
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Tín hiệu từ Trợ lý Dot &amp; Ambient
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {suggestions.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                    idx === activeIdx % suggestions.length
                      ? 'bg-white/15 text-white'
                      : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                  }`}
                >
                  {s.category === 'fact_verification' ? 'Kiểm chứng E2E' : 'Lịch định kỳ'}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 space-y-2.5 leading-relaxed">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Mục tiêu
              </div>
              <p className="mt-0.5 text-[12px] text-[var(--text-primary)]">{current.objective}</p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Nguồn cần kiểm chứng
                </div>
                <ul className="mt-1 space-y-0.5 text-[11.5px] text-[var(--text-secondary)]">
                  {current.sourcesToVerify.map((src) => (
                    <li key={src}>• {src}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Tiêu chuẩn đầu ra
                </div>
                <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">
                  {current.outputStandard}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-2 text-[11px] text-amber-200">
              <span className="font-semibold">Ranh giới công bố &amp; sẵn sàng tích hợp: </span>
              {current.readinessBoundary}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5">
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
              {current.scheduleLabel ? `Chu kỳ đề xuất: ${current.scheduleLabel}` : 'Tác vụ kiểm chứng 1 lần (One-off E2E)'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="proactive-pill-fill-btn"
                onClick={() => {
                  onFillPrompt(current.promptText);
                  setHovered(false);
                }}
                className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Điền vào ô chat
              </button>
              <button
                type="button"
                data-testid="proactive-pill-schedule-btn"
                onClick={() => {
                  onScheduleRecurring(current);
                  setHovered(false);
                }}
                className="rounded-lg border border-sky-500/40 bg-sky-950/50 px-2.5 py-1 text-[11.5px] font-medium text-sky-200 hover:bg-sky-900/60"
              >
                Đưa vào lịch lặp
              </button>
              <button
                type="button"
                data-testid="proactive-pill-run-btn"
                onClick={() => {
                  onRunNow(current.promptText);
                  setHovered(false);
                }}
                className="rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1 text-[11.5px] font-semibold text-[var(--btn-primary-fg)] hover:opacity-90"
              >
                Chạy ngay
              </button>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Default Compact Single-Line Pill */}
      <div
        data-testid="proactive-automation-pill"
        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/80 px-3 py-1.5 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
      >
        <button
          type="button"
          data-testid="proactive-automation-pill-trigger"
          onClick={() => onFillPrompt(current.promptText)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left focus:outline-none"
        >
          <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wide text-sky-400">
            {current.category === 'fact_verification' ? 'DOT · KIỂM CHỨNG' : 'DOT · LỊCH LẶP'}
          </span>
          <span className="truncate text-[var(--text-primary)]">{current.shortLine}</span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="proactive-pill-cycle-btn"
            onClick={() => setActiveIdx((i) => (i + 1) % suggestions.length)}
            title="Chuyển nhóm gợi ý (Kiểm chứng / Lịch lặp)"
            className="rounded px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {(activeIdx % suggestions.length) + 1}/{suggestions.length}
          </button>
          <button
            type="button"
            data-testid="proactive-pill-dismiss-btn"
            onClick={() => setDismissed(true)}
            aria-label="Ẩn thanh gợi ý tự động hóa"
            className="rounded px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            X
          </button>
        </div>
      </div>
    </div>
  );
};
