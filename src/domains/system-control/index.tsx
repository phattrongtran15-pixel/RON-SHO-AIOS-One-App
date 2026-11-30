import React from 'react';
import { Activity, Cpu, FolderLock, HardDrive, Shield, Terminal } from 'lucide-react';
import type { AppSettings } from '../../core/types';

interface SystemControlDomainProps {
  settings: AppSettings;
  bridgeConnected: boolean | null;
  onOpenSettings: () => void;
  onReturnToWorkspace: () => void;
}

const RESERVED_MODULES = [
  {
    title: 'Điều phối Bridge PC',
    desc: 'Kênh kết nối an toàn với máy trạm cá nhân qua token xác thực và cơ chế phê duyệt thủ công.',
    icon: Terminal,
  },
  {
    title: 'Giám sát tác vụ cục bộ',
    desc: 'Theo dõi trạng thái dịch vụ Ollama, tiến trình nền và hàng đợi đồng bộ dữ liệu.',
    icon: Activity,
  },
  {
    title: 'Chính sách bảo mật & Quyền hạn',
    desc: 'Kiểm soát ranh giới Dữ liệu và Thẩm quyền, nhật ký kiểm toán mọi lệnh gọi ngoài.',
    icon: Shield,
  },
  {
    title: 'Lưu trữ & Sao lưu cục bộ',
    desc: 'Quản lý dung lượng IndexedDB, lập lịch xuất bản sao lưu định kỳ.',
    icon: HardDrive,
  },
];

export const SystemControlDomain: React.FC<SystemControlDomainProps> = ({
  settings,
  bridgeConnected,
  onOpenSettings,
  onReturnToWorkspace,
}) => {
  const bridgeStatusText = !settings.bridgeBaseUrl.trim()
    ? 'Chưa cấu hình'
    : bridgeConnected === true
      ? 'Đã kết nối'
      : bridgeConnected === false
        ? 'Không thể kết nối'
        : 'Chưa kiểm tra';

  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-8 sm:px-10">
      <div className="mx-auto w-full max-w-4xl space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              System Control
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Khung mô-đun mở rộng dành riêng cho các tiện ích điều khiển hệ thống của anh Ron.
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

        {/* Honest connection summary row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Terminal className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>RON-SHO Bridge PC</span>
            </div>
            <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              {bridgeStatusText}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <FolderLock className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Kho dữ liệu</span>
            </div>
            <div className="mt-2 font-mono text-sm font-semibold text-[var(--text-primary)]">
              IndexedDB cục bộ
            </div>
          </div>
        </div>

        {/* Modular Plug-in Slots */}
        <div className="space-y-3">
          <h2 className="text-xs font-medium text-[var(--text-muted)]">
            Khe cắm mô-đun hệ thống (sẵn sàng tích hợp)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {RESERVED_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.title}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className="h-4 w-4 text-[var(--text-secondary)]"
                      strokeWidth={1.75}
                    />
                    <h3 className="text-sm font-medium text-[var(--text-primary)]">
                      {mod.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {mod.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
