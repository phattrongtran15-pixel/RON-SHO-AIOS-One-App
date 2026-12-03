import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Rocket, X } from 'lucide-react';

interface QuickStartChecklistCardProps {
  bridgeStepDone: boolean;
  artifactStepDone: boolean;
  workerStepDone: boolean;
  specsTreeVisited: boolean;
  onJumpBridge: () => void;
  onJumpArtifact: () => void;
  onJumpWorker: () => void;
  onJumpSpecsTree: () => void;
}

const DISMISS_KEY = 'ronsho_quickstart_dismissed_v1';

export const QuickStartChecklistCard: React.FC<QuickStartChecklistCardProps> = ({
  bridgeStepDone,
  artifactStepDone,
  workerStepDone,
  specsTreeVisited,
  onJumpBridge,
  onJumpArtifact,
  onJumpWorker,
  onJumpSpecsTree,
}) => {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [collapsed, setCollapsed] = useState(false);

  if (dismissed) return null;

  const steps = [
    {
      id: 'bridge',
      label: '1. Kết nối Bridge / Sandbox',
      done: bridgeStepDone,
      onClick: onJumpBridge,
    },
    {
      id: 'artifact',
      label: '2. Tạo Artifact đầu tiên',
      done: artifactStepDone,
      onClick: onJumpArtifact,
    },
    {
      id: 'worker',
      label: '3. Thử Worker chạy ngầm',
      done: workerStepDone,
      onClick: onJumpWorker,
    },
    {
      id: 'specs',
      label: '4. Xem Cây Phả Hệ Sống',
      done: specsTreeVisited,
      onClick: onJumpSpecsTree,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div
      data-testid="quickstart-checklist-card"
      className="mx-2 mb-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/85 p-2.5 text-xs"
    >
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium text-[var(--text-primary)]"
        >
          <Rocket className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
          <span className="truncate text-[11.5px]">Khởi động nhanh ({doneCount}/4)</span>
          {collapsed ? (
            <ChevronUp className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setDismissed(true);
            try {
              localStorage.setItem(DISMISS_KEY, '1');
            } catch {
              // ignore
            }
          }}
          aria-label="Đóng khung Khởi động nhanh"
          className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3 w-3" />
        </button>
      </div>

      {!collapsed && (
        <div className="mt-2 space-y-1">
          {steps.map((step) => (
            <button
              key={step.id}
              type="button"
              data-testid={`quickstart-step-${step.id}`}
              onClick={step.onClick}
              className="flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
            >
              {step.done ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              )}
              <span
                className={`truncate ${
                  step.done ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text-secondary)]'
                }`}
              >
                {step.label}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
