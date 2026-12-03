import React, { useEffect, useRef, useState } from 'react';
import type { FriendlyApiError } from '../../core/smartOperations';

interface FriendlyErrorRetryCardProps {
  errorInfo: FriendlyApiError;
  autoRetryEnabled: boolean;
  onRetryNow: () => void;
  onSwitchFallback: () => void;
  onDismiss: () => void;
}

export const FriendlyErrorRetryCard: React.FC<FriendlyErrorRetryCardProps> = ({
  errorInfo,
  autoRetryEnabled,
  onRetryNow,
  onSwitchFallback,
  onDismiss,
}) => {
  const [countdown, setCountdown] = useState<number>(
    autoRetryEnabled && errorInfo.canAutoRetry ? errorInfo.retryDelaySec : 0,
  );
  const [paused, setPaused] = useState<boolean>(!autoRetryEnabled || !errorInfo.canAutoRetry);
  const onRetryRef = useRef(onRetryNow);
  const onFallbackRef = useRef(onSwitchFallback);
  onRetryRef.current = onRetryNow;
  onFallbackRef.current = onSwitchFallback;

  useEffect(() => {
    setCountdown(autoRetryEnabled && errorInfo.canAutoRetry ? errorInfo.retryDelaySec : 0);
    setPaused(!autoRetryEnabled || !errorInfo.canAutoRetry);
  }, [errorInfo.occurredAt, errorInfo.retryDelaySec, errorInfo.canAutoRetry, autoRetryEnabled]);

  useEffect(() => {
    if (paused || countdown <= 0) return;
    const timer = window.setTimeout(() => {
      if (countdown <= 1) {
        setCountdown(0);
        setPaused(true);
        if (errorInfo.kind === 'overloaded_503' || errorInfo.kind === 'rate_limit_429') {
          onFallbackRef.current();
        } else {
          onRetryRef.current();
        }
      } else {
        setCountdown((prev) => prev - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [paused, countdown, errorInfo.kind]);

  return (
    <div
      data-testid="friendly-api-error-card"
      role="alert"
      className="mx-auto w-full max-w-3xl rounded-xl border border-rose-500/40 bg-[#251317] px-3.5 py-2.5 text-xs text-rose-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-rose-400/40 bg-rose-950/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-rose-200">
              {errorInfo.codeLabel}
            </span>
            <span className="font-semibold text-rose-50">{errorInfo.headline}</span>
            {!paused && countdown > 0 && (
              <span
                data-testid="friendly-error-countdown"
                className="font-mono text-[11px] font-medium text-amber-300 tabular-nums"
              >
                Tự chuyển / thử lại sau {countdown}s
              </span>
            )}
          </div>
          <p className="truncate text-[11.5px] text-rose-200/85">{errorInfo.detail}</p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="friendly-error-retry-btn"
            onClick={() => {
              setPaused(true);
              onRetryNow();
            }}
            className="min-h-[30px] rounded-lg border border-rose-300/35 bg-rose-950/60 px-2.5 py-1 text-[11.5px] font-medium text-rose-50 transition-colors hover:bg-rose-900/70"
          >
            Thử lại ngay
          </button>
          <button
            type="button"
            data-testid="friendly-error-fallback-btn"
            onClick={() => {
              setPaused(true);
              onSwitchFallback();
            }}
            className="min-h-[30px] rounded-lg bg-rose-100 px-2.5 py-1 text-[11.5px] font-semibold text-rose-950 transition-opacity hover:opacity-90"
          >
            Chuyển sang model dự phòng
          </button>
          <button
            type="button"
            data-testid="friendly-error-dismiss-btn"
            onClick={() => {
              setPaused(true);
              onDismiss();
            }}
            aria-label="Đóng thông báo lỗi"
            className="min-h-[30px] rounded-lg px-2 py-1 text-[11px] text-rose-200/75 hover:bg-rose-900/40 hover:text-rose-50"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
