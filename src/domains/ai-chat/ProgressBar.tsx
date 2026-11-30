import React, { useEffect, useState } from 'react';
import { computeDocumentReadingProgress } from '../../core/workspaceV3';

interface ProgressBarProps {
  /** Optional internal scrollable container inside DocumentCanvas */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** Recalculate reading progress whenever page, mode, or document length changes */
  recalcKey?: string;
  /** Optional callback to mirror the current percentage into parent metadata */
  onProgressChange?: (pct: number) => void;
}

/**
 * Reading ProgressBar positioned directly beneath the DocumentCanvas topbar.
 * Calculates reading percentage using window.scrollY & document.body.scrollHeight
 * (and seamlessly tracks the DocumentCanvas scroll container when nested in the workspace shell).
 */
export const ProgressBar: React.FC<ProgressBarProps> = ({
  scrollContainerRef,
  recalcKey,
  onProgressChange,
}) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const calculate = () => {
      rafId = 0;
      const container = scrollContainerRef?.current ?? null;
      const pct = computeDocumentReadingProgress({
        windowScrollY: window.scrollY,
        bodyScrollHeight: document.body.scrollHeight,
        windowInnerHeight: window.innerHeight,
        containerScrollTop: container?.scrollTop,
        containerScrollHeight: container?.scrollHeight,
        containerClientHeight: container?.clientHeight,
      });
      setProgress(pct);
      onProgressChange?.(pct);
    };

    const handleScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(calculate);
      }
    };

    calculate();
    const container = scrollContainerRef?.current ?? null;
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    container?.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      container?.removeEventListener('scroll', handleScroll);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [scrollContainerRef, recalcKey, onProgressChange]);

  return (
    <div
      data-testid="doc-reading-progress-wrap"
      className="flex shrink-0 items-center gap-2 border-b border-[var(--border-hairline)]/50 bg-[var(--bg-canvas)] px-3 py-0.5 md:px-4"
    >
      <div
        role="progressbar"
        data-testid="doc-reading-progress"
        aria-label="Tiến độ đọc tài liệu"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        title={`Đã đọc ${progress}% tài liệu`}
        className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-[var(--border-hairline)]/70"
      >
        <div
          className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-150 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>
      <span
        data-testid="doc-reading-progress-pct"
        className="shrink-0 font-mono text-[10px] font-medium text-[var(--text-muted)] tabular-nums"
      >
        {progress}%
      </span>
    </div>
  );
};
