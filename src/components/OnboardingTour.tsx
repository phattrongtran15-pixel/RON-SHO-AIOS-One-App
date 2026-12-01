import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Cloud,
  Command,
  PanelLeft,
  Sparkles,
  X,
} from 'lucide-react';

export const ONBOARDING_STORAGE_KEY = 'ron_sho_onboarding_v1_done';

export interface OnboardingStep {
  id: string;
  target: 'sidebar' | 'palette' | 'copilot' | 'cloud';
  title: string;
  subtitle: string;
  description: string;
  tip: string;
  icon: React.ReactNode;
}

const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    id: 'sidebar',
    target: 'sidebar',
    title: 'Thanh bên & Không gian làm việc',
    subtitle: 'Bước 1 / 4 · Điều hướng gọn nhẹ',
    description:
      'Mở rộng mục Workspace để truy cập toàn bộ dự án, trang tài liệu, Studio Media, Thư viện Kỹ năng và Google Workspace / Office (Drive, Sheets, Slides, Excel, Word).',
    tip: 'Bạn có thể ghim bất kỳ trang hoặc công cụ nào vào mục Pin để mở trong 1 chạm.',
    icon: <PanelLeft className="h-4 w-4" strokeWidth={1.75} />,
  },
  {
    id: 'palette',
    target: 'palette',
    title: 'Command Palette (Ctrl + K)',
    subtitle: 'Bước 2 / 4 · Tìm kiếm & lệnh tức thì',
    description:
      'Nhấn Ctrl+K (hoặc Cmd+K trên Mac) từ bất kỳ đâu để tìm tài liệu theo nội dung hoặc thẻ #tag, lọc trang High-Priority, đổi mô hình AI hoặc đặt câu hỏi trực tiếp cho Co-Pilot.',
    tip: 'Mọi phím tắt và thao tác nhanh đều tập trung tại một thanh tìm kiếm duy nhất.',
    icon: <Command className="h-4 w-4" strokeWidth={1.75} />,
  },
  {
    id: 'copilot',
    target: 'copilot',
    title: 'AI Chat Co-Pilot & Gemini Live Voice',
    subtitle: 'Bước 3 / 4 · Cộng tác trực tiếp trên tài liệu',
    description:
      'AI Co-Pilot đọc đúng ngữ cảnh trang đang mở để biên tập, chèn sơ đồ hoặc rẽ nhánh (Fork) cuộc hội thoại. Nhấn nút Live Voice để đối thoại giọng nói thời gian thực qua Gemini Live API.',
    tip: 'Có thể tải tệp PDF, Word (.docx), Excel (.xlsx), CSV hoặc hình ảnh trực tiếp vào khung soạn thảo.',
    icon: <AudioLines className="h-4 w-4" strokeWidth={1.75} />,
  },
  {
    id: 'cloud',
    target: 'cloud',
    title: 'Đồng bộ Firestore & Chia sẻ một chạm',
    subtitle: 'Bước 4 / 4 · Sẵn sàng đa thiết bị',
    description:
      'Đăng nhập bằng Google trong Cài đặt để đồng bộ an toàn các dự án, tài liệu và hội thoại lên Cloud Firestore, đồng thời sao chép liên kết chia sẻ ứng dụng ngay khi cần.',
    tip: 'Bạn luôn có thể xem lại hướng dẫn này bất kỳ lúc nào qua Ctrl+K → "Xem lại hướng dẫn".',
    icon: <Cloud className="h-4 w-4" strokeWidth={1.75} />,
  },
];

export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // ignore storage restrictions
  }
}

interface OnboardingTourProps {
  open: boolean;
  onComplete: () => void;
  onHighlightTarget?: (target: OnboardingStep['target'] | null) => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  open,
  onComplete,
  onHighlightTarget,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  const step = ONBOARDING_STEPS[stepIndex] ?? ONBOARDING_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === ONBOARDING_STEPS.length - 1;

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      onHighlightTarget?.(null);
      setTargetRect(null);
      return;
    }

    onHighlightTarget?.(step.target);

    const updateRect = () => {
      const el = document.querySelector(`[data-tour-target="${step.target}"]`);
      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setTargetRect(rect);
          return;
        }
      }
      setTargetRect(null);
    };

    updateRect();
    const raf = requestAnimationFrame(updateRect);
    window.addEventListener('resize', updateRect);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateRect);
    };
  }, [open, step.target, onHighlightTarget]);

  const finishTour = () => {
    markOnboardingCompleted();
    onHighlightTarget?.(null);
    onComplete();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishTour();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) finishTour();
        else setStepIndex((i) => Math.min(ONBOARDING_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isLast]);

  if (!open) return null;

  return (
    <div
      data-testid="onboarding-tour-overlay"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 backdrop-blur-[1.5px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn làm quen không gian làm việc RON-SHO"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) finishTour();
      }}
    >
      {/* Non-blocking highlight ring around the active feature target */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-40 rounded-xl border-2 border-emerald-400/90 transition-all duration-200"
          style={{
            top: Math.max(4, targetRect.top - 4),
            left: Math.max(4, targetRect.left - 4),
            width: Math.min(window.innerWidth - 8, targetRect.width + 8),
            height: Math.min(window.innerHeight - 8, targetRect.height + 8),
            boxShadow: '0 0 0 4px rgba(16, 185, 129, 0.16)',
          }}
        />
      )}

      {/* Minimal editorial tour card */}
      <div
        className="relative z-50 w-full max-w-[440px] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
        style={{ boxShadow: 'var(--shadow-popover)' }}
      >
        {/* Subtle progress bar */}
        <div className="h-1 w-full bg-[var(--bg-hover)]">
          <div
            className="h-full bg-[var(--btn-primary-bg)] transition-all duration-200"
            style={{
              width: `${((stepIndex + 1) / ONBOARDING_STEPS.length) * 100}%`,
            }}
          />
        </div>

        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-active)] text-[var(--text-primary)]">
                {step.icon}
              </span>
              <div>
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  {step.subtitle}
                </div>
                <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {step.title}
                </h2>
              </div>
            </div>

            <button
              type="button"
              data-testid="onboarding-dismiss-btn"
              onClick={finishTour}
              aria-label="Đóng hướng dẫn"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <p className="mt-3.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
            {step.description}
          </p>

          <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" strokeWidth={1.75} />
            <span>{step.tip}</span>
          </div>

          {/* Step dots + actions */}
          <div className="mt-5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" aria-label="Tiến độ các bước">
              {ONBOARDING_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  aria-label={`Chuyển đến bước ${idx + 1}: ${s.title}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === stepIndex
                      ? 'w-5 bg-[var(--btn-primary-bg)]'
                      : 'w-1.5 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="onboarding-skip-btn"
                onClick={finishTour}
                className="h-8 rounded-[8px] px-2.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                Bỏ qua
              </button>

              {!isFirst && (
                <button
                  type="button"
                  data-testid="onboarding-prev-btn"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Trước</span>
                </button>
              )}

              <button
                type="button"
                data-testid="onboarding-next-btn"
                onClick={() => {
                  if (isLast) finishTour();
                  else setStepIndex((i) => Math.min(ONBOARDING_STEPS.length - 1, i + 1));
                }}
                className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
              >
                <span>{isLast ? 'Bắt đầu làm việc' : 'Tiếp theo'}</span>
                {!isLast && <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
