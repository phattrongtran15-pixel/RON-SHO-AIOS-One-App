import React from 'react';
import { Cpu, FolderLock, Globe, Server, ShieldCheck, Terminal } from 'lucide-react';
import { isRunningOnStaticHost } from '../../core/aiGateway';
import type { AppSettings } from '../../core/types';

interface SystemControlDomainProps {
  settings: AppSettings;
  bridgeConnected: boolean | null;
  serverGeminiConfigured?: boolean;
  onOpenSettings: () => void;
  onReturnToWorkspace: () => void;
}

export const SystemControlDomain: React.FC<SystemControlDomainProps> = ({
  settings,
  bridgeConnected,
  serverGeminiConfigured = false,
  onOpenSettings,
  onReturnToWorkspace,
}) => {
  const staticHost = isRunningOnStaticHost();

  const bridgeStatusText = !settings.bridgeBaseUrl.trim()
    ? 'Chưa cấu hình'
    : bridgeConnected === true
      ? 'Đã kết nối · Khóa theo gốc Bridge'
      : bridgeConnected === false
        ? 'Không thể kết nối'
        : 'Chưa kiểm tra';

  const geminiStatusText = serverGeminiConfigured
    ? 'Máy chủ sẵn sàng (Server Key)'
    : settings.geminiApiKey.trim()
      ? 'Khóa cục bộ (BYOK trên trình duyệt)'
      : 'Chưa cấu hình khóa API';

  const ollamaStatusText = settings.ollamaBaseUrl.trim()
    ? `${settings.ollamaBaseUrl.trim()} · ${settings.ollamaModel || 'llama3.2'}`
    : 'Chưa cấu hình';

  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-8 sm:px-10">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Trạng thái Runtime & Kết nối
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Hiển thị trung thực các kết nối đang hoạt động và ranh giới bảo mật thực tế của ứng dụng.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
            >
              Cấu hình kết nối
            </button>
            <button
              type="button"
              onClick={onReturnToWorkspace}
              className="rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              Quay lại Workspace
            </button>
          </div>
        </div>

        {/* Honest Live Runtime Grid (zero placeholder cards) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Server className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
              <span>Môi trường vận hành</span>
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              {staticHost ? 'Static Frontend (GitHub Pages)' : 'Full-Stack Express Runtime'}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {staticHost
                ? 'Chạy trực tiếp trên trình duyệt (BYOK). Các tuyến proxy máy chủ /api/* không khả dụng ở bản tĩnh.'
                : 'Hỗ trợ đầy đủ proxy bảo vệ, biên nhận phê duyệt ký HMAC và WebSocket Gemini Live.'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Nguồn AI chính</span>
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              {settings.activeProvider === 'gemini'
                ? 'Gemini Cloud 24/7'
                : settings.activeProvider === 'bridge'
                  ? 'RON-SHO Bridge PC'
                  : 'Ollama Local'}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {geminiStatusText}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Terminal className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>RON-SHO Bridge PC</span>
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              {bridgeStatusText}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Token Bridge chỉ gửi đúng gốc máy chủ đã cấu hình và yêu cầu biên nhận phê duyệt.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Ollama Local</span>
            </div>
            <div className="mt-2 truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
              {ollamaStatusText}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Chạy suy luận cục bộ trên máy cá nhân khi bật chế độ nhà cung cấp Ollama.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <FolderLock className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Lưu trữ cục bộ & Sao lưu</span>
            </div>
            <div className="mt-2 font-mono text-sm font-semibold text-[var(--text-primary)]">
              IndexedDB (Dexie.js)
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Xuất sao lưu JSON tự động ẩn khóa API và Bridge token theo mặc định.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
              <span>Ranh giới thực thi an toàn</span>
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              Human Sovereignty Active
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Chặn địa chỉ nội bộ cho Webhook ngoài, cách ly xem trước HTML bằng CSP và tách biệt DONE / VERIFIED / ACCEPTED.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
