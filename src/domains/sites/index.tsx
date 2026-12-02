import React from 'react';
import { Globe, Layers, LayoutGrid, PlusCircle } from 'lucide-react';

interface SitesDomainProps {
  onReturnToWorkspace: () => void;
}

const SITE_SLOTS = [
  {
    title: 'Trang cá nhân & Portfolio',
    desc: 'Khu vực gắn kết dự án web cá nhân, ghi chú công khai hoặc trang giới thiệu sản phẩm.',
    icon: Globe,
  },
  {
    title: 'Ứng dụng nội bộ & Công cụ nhỏ',
    desc: 'Gắn các micro-app, trang công cụ hoặc giao diện quản trị dự án trực tiếp vào RON-SHO.',
    icon: LayoutGrid,
  },
  {
    title: 'Tài nguyên mở rộng (Extensions)',
    desc: 'Cấu trúc cắm-chạy (plug-in) chia sẻ chung kho Dexie IndexedDB và AI Gateway.',
    icon: Layers,
  },
];

export const SitesDomain: React.FC<SitesDomainProps> = ({ onReturnToWorkspace }) => {
  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-8 sm:px-10">
      <div className="mx-auto w-full max-w-4xl space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Sites & Dự án mở rộng
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Không gian mô-đun dành sẵn để gắn các trang web và ứng dụng vệ tinh của người dùng.
            </p>
          </div>
          <button
            type="button"
            onClick={onReturnToWorkspace}
            className="rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
          >
            Quay lại Workspace
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {SITE_SLOTS.map((slot) => {
            const Icon = slot.icon;
            return (
              <div
                key={slot.title}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5"
              >
                <div>
                  <Icon
                    className="h-4 w-4 text-[var(--text-secondary)]"
                    strokeWidth={1.75}
                  />
                  <h2 className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                    {slot.title}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {slot.desc}
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <PlusCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Chưa gắn mô-đun</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
