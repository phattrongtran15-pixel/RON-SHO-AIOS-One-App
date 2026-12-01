import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    let message = 'Đã xảy ra lỗi không mong muốn trong giao diện.';
    if (error instanceof Error) {
      try {
        const parsed = JSON.parse(error.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error && parsed.operationType) {
          message = `Lỗi đồng bộ dữ liệu (${parsed.operationType}${parsed.path ? ` · ${parsed.path}` : ''}): ${parsed.error}`;
        } else {
          message = error.message;
        }
      } catch {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown) {
    console.error('RON-SHO ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen w-screen items-center justify-center bg-[var(--bg-canvas)] px-4 text-[var(--text-primary)]">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6">
          <div className="flex items-center gap-2.5 text-amber-500">
            <AlertTriangle className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            <h1 className="text-base font-semibold text-[var(--text-primary)]">
              Đã tạm dừng để bảo vệ dữ liệu
            </h1>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {this.state.message}
          </p>
          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Thử tiếp tục</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      </div>
    );
  }
}
